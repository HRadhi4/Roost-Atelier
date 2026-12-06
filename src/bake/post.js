// The last part of the light bake, done in a worker so the page never stalls on it: bounced light shared between
// close points, the fine grid's gaps filled and softened, the room averages, and the small file written.
import { LMW } from "./prepare.js";
export const TEXW = 2048;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export const LOG_LO = -22, LOG_HI = 8, CM = 63;
export function encode(meta, data /* Float32 n*L*3 */) {
  const { n, L } = meta, R = Math.ceil(n / TEXW), P = TEXW * R * L, planes = new Uint8Array(P * 3);
  for (let l = 0; l < L; l++) for (let k = 0; k < n; k++) {
    const i = (k * L + l) * 3, r = Math.max(0, data[i]), g = Math.max(0, data[i + 1]), b = Math.max(0, data[i + 2]), S = r + g + b;
    if (!(S > 2 ** LOG_LO)) continue;
    const o = (Math.floor(k / TEXW) + l * R) * TEXW + (k % TEXW);
    planes[o] = Math.max(1, Math.min(255, Math.round(((Math.log2(S) - LOG_LO) / (LOG_HI - LOG_LO)) * 255)));
    planes[P + o] = Math.round((r / S) * CM); planes[2 * P + o] = Math.round((g / S) * CM);
  }
  const head = new TextEncoder().encode(JSON.stringify({ ...meta, W: TEXW, R })), out = new Uint8Array(8 + head.length + planes.length);
  out.set([82, 65, 66, 50]); new DataView(out.buffer).setUint32(4, head.length, true); out.set(head, 8); out.set(planes, 8 + head.length);
  return out.buffer;
}
// a light 1-2-1 blur over each fine grid: takes the grain out of soft shadows (like a renderer's denoiser)
// without washing them out (it reaches 10 cm either way)
export function blurGrid(F, L, prep) {
  if (!prep.faces) return;
  const S = L * 3;
  for (const f of prep.faces) {
    const tmp = new Float32Array(f.w * f.h * S);
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
        const o = (j * f.w + i) * S, k = ((f.oy + j) * LMW + f.ox + i) * S;
        const ia = Math.max(0, i - dx), ja = Math.max(0, j - dy), ib = Math.min(f.w - 1, i + dx), jb = Math.min(f.h - 1, j + dy);
        const a = ((f.oy + ja) * LMW + f.ox + ia) * S, b = ((f.oy + jb) * LMW + f.ox + ib) * S;
        for (let c = 0; c < S; c++) tmp[o + c] = (F[a + c] + 2 * F[k + c] + F[b + c]) / 4;
      }
      for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) { const o = (j * f.w + i) * S, k = ((f.oy + j) * LMW + f.ox + i) * S; for (let c = 0; c < S; c++) F[k + c] = tmp[o + c]; }
    }
  }
}
// The fine grid's spare edge and its points stuck inside walls take the light of their good neighbours, so the
// smooth blend on screen never pulls in a dark or empty value at an edge or where walls meet.
export function fillGrid(F, L, prep, bad) {
  if (!prep.faces) return;
  const S = L * 3, ok = new Uint8Array(prep.n);
  for (let k = 0; k < prep.n; k++) ok[k] = prep.valid?.[k] && !(k >= prep.lmStart && bad[k]) ? 1 : 0;
  for (const f of prep.faces) {
    for (let pass = 0; pass < 6; pass++) {
      const fill = [];
      for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
        const k = (f.oy + j) * LMW + f.ox + i; if (ok[k]) continue;
        const nb = []; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= f.w || y >= f.h) continue; const q = (f.oy + y) * LMW + f.ox + x; if (ok[q]) nb.push(q); }
        if (nb.length) fill.push([k, nb]);
      }
      if (!fill.length) break;
      for (const [k, nb] of fill) { for (let c = 0; c < S; c++) { let v = 0; for (const q of nb) v += F[q * S + c]; F[k * S + c] = v / nb.length; } }
      for (const [k] of fill) ok[k] = 1;
    }
  }
}
// points close together on the same kind of surface share their bounced light (removes speckle and blotches).
// Points are grouped into small cells (by place and by which way the surface faces); each point then takes a
// distance-weighted mix of the nearby cells. This costs the same for any size of home.
export function neighbours(prep, cell = 0.22, sig = 0.08) {
  // light is only shared within one room: a floor or a wall face never borrows light from the room behind the wall
  const { n, pos, nrm, room } = prep, map = new Map(), cellOf = new Int32Array(n), cx = [], cy = [], cz = [], cc = [], keys = [];
  const bin = (k) => { const x = nrm[k * 3], y = nrm[k * 3 + 1], z = nrm[k * 3 + 2]; return y > 0.7 ? 8 : y < -0.7 ? 9 : ((Math.round(Math.atan2(z, x) / (Math.PI / 4)) % 8) + 8) % 8; };
  for (let k = 0; k < n; k++) {
    if (prep.valid && !prep.valid[k]) { cellOf[k] = -1; continue; }
    const gx = Math.floor(pos[k * 3] / cell), gy = Math.floor(pos[k * 3 + 1] / cell), gz = Math.floor(pos[k * 3 + 2] / cell), b = bin(k) * 64 + ((room?.[k] ?? -1) + 1), key = `${gx},${gy},${gz},${b}`;
    let c = map.get(key); if (c === undefined) { c = cc.length; map.set(key, c); cx.push(0); cy.push(0); cz.push(0); cc.push(0); keys.push([gx, gy, gz, b]); }
    cellOf[k] = c; cx[c] += pos[k * 3]; cy[c] += pos[k * 3 + 1]; cz[c] += pos[k * 3 + 2]; cc[c]++;
  }
  for (let c = 0; c < cc.length; c++) { cx[c] /= cc[c]; cy[c] /= cc[c]; cz[c] /= cc[c]; }
  // the nearby cells of each cell (same facing)
  const near = keys.map(([gx, gy, gz, b]) => { const out = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) { const q = map.get(`${gx + i},${gy + j},${gz + l},${b}`); if (q !== undefined) out.push(q); } return out; });
  const start = new Int32Array(n + 1), list = [], wts = [];
  for (let k = 0; k < n; k++) {
    start[k] = list.length; if (cellOf[k] < 0) continue; const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
    for (const q of near[cellOf[k]]) { const dd = (cx[q] - x) ** 2 + (cy[q] - y) ** 2 + (cz[q] - z) ** 2; list.push(q); wts.push(cc[q] * Math.exp(-dd / sig)); }
  }
  start[n] = list.length;
  return { start, list: Int32Array.from(list), wts: Float32Array.from(wts), cellOf, cells: cc.length, cc };
}
export function smooth(G, { start, list, wts, cellOf, cells, cc }, L) {
  const n = start.length - 1, S = L * 3, mean = new Float32Array(cells * S), out = new Float32Array(G.length);
  for (let k = 0; k < n; k++) { if (cellOf[k] < 0) continue; const o = cellOf[k] * S, g = k * S; for (let c = 0; c < S; c++) mean[o + c] += G[g + c]; }
  for (let q = 0; q < cells; q++) { const o = q * S, f = 1 / cc[q]; for (let c = 0; c < S; c++) mean[o + c] *= f; }
  for (let k = 0; k < n; k++) {
    let ws = 0; const o = k * S;
    for (let j = start[k]; j < start[k + 1]; j++) { const q = list[j] * S, w = wts[j]; ws += w; for (let c = 0; c < S; c++) out[o + c] += mean[q + c] * w; }
    if (ws > 0) for (let c = 0; c < S; c++) out[o + c] /= ws; else for (let c = 0; c < S; c++) out[o + c] = G[o + c];
  }
  return out;
}
// average brightness of each layer in each room, used to set the camera exposure like a real camera
export function stats(prep, E, L) {
  const R = prep.rooms.length, cnt = new Float32Array(R + 1), m = new Float32Array((R + 1) * L);
  for (let k = 0; k < prep.n; k++) {
    if (prep.valid && !prep.valid[k]) continue;
    const r = prep.room[k] + 1; cnt[r]++; cnt[0]++;
    for (let l = 0; l < L; l++) { const i = (k * L + l) * 3, v = lum(E[i], E[i + 1], E[i + 2]); m[r * L + l] += v; m[l] += v; }
  }
  for (let r = 0; r <= R; r++) for (let l = 0; l < L; l++) m[r * L + l] /= cnt[r] || 1;
  return { mean: Array.from(m, (v) => +v.toPrecision(4)) };
}


// both the old (RAB1, RGBE bytes as stored) and the small (RAB2) light files open
export function decode(buf) {
  const u = new Uint8Array(buf); if (u[0] !== 82 || u[1] !== 65 || u[2] !== 66 || (u[3] !== 49 && u[3] !== 50)) return null;
  const hl = new DataView(buf).getUint32(4, true), meta = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + hl)));
  if (u[3] === 49) return { meta, bytes: u.subarray(8 + hl) };
  const P = meta.W * meta.R * meta.L, pl = u.subarray(8 + hl);
  if (pl.length < P * 3) return null;
  const bytes = new Uint8Array(P * 4), lut = new Float64Array(256);
  for (let y = 1; y < 256; y++) lut[y] = 2 ** (LOG_LO + (y / 255) * (LOG_HI - LOG_LO));
  for (let o = 0; o < P; o++) {
    const y = pl[o]; if (!y) continue;
    const S = lut[y], fr = pl[P + o] / CM, fg = pl[2 * P + o] / CM, r = fr * S, g = fg * S, b = Math.max(0, 1 - fr - fg) * S, m = Math.max(r, g, b);
    if (!(m > 1e-12)) continue;
    const e = Math.ceil(Math.log2(m)), sc = 255 / 2 ** e, q = o * 4;
    bytes[q] = Math.min(255, Math.round(r * sc)); bytes[q + 1] = Math.min(255, Math.round(g * sc)); bytes[q + 2] = Math.min(255, Math.round(b * sc)); bytes[q + 3] = Math.max(1, Math.min(255, e + 136));
  }
  return { meta, bytes };
}

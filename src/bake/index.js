// Baked light: the home is lit once in the background (on the strongest device that opens it), the result
// is kept on the Home Assistant server, and from then on every lamp, window and the sun are mixed live.
// Switching, dimming or recolouring a lamp, opening a curtain or the sun moving never needs a new bake.
import * as THREE from "three";
import { prepare, bakeHash, BAKE_VERSION, LMW } from "./prepare.js";
import { pomPatch } from "../materials.js";

const MAXL = 64, TEXW = 2048, RAYS = 96, PASSES = 3;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// ---------------------------------------------------------------- the sun's path today
export function sunKeys(lat = 26, date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 0), N = Math.floor((date - start) / 864e5);
  const dec = (23.44 * Math.PI / 180) * Math.sin((2 * Math.PI * (284 + N)) / 365), phi = (lat * Math.PI) / 180, keys = [];
  for (let h = -90; h <= 90; h += 22.5) {
    const H = (h * Math.PI) / 180, se = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H), el = (Math.asin(se) * 180) / Math.PI;
    if (el < 3) continue;
    const az = ((Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) * 180) / Math.PI + 180 + 360) % 360;
    keys.push({ az: Math.round(az * 10) / 10, el: Math.round(el * 10) / 10 });
  }
  return keys;
}
export function sunDir(az, el, northDeg = 0) {
  const a = (az * Math.PI) / 180 + (northDeg * Math.PI) / 180, e = (el * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

// ---------------------------------------------------------------- shared shader pieces
const U = { bakeMix: { value: null }, bakeRoomTex: { value: null }, bakeTex: { value: null }, bakeW: { value: Array.from({ length: MAXL }, () => new THREE.Vector3()) }, bakeLayers: { value: 0 }, bakeRows: { value: 1 }, bakeWidth: { value: TEXW }, bakeRoomGain: { value: new Array(33).fill(1) }, bakeKind: { value: new Array(MAXL).fill(0) }, bakeLampCap: { value: 1e9 }, bakeFill: { value: new THREE.Vector3() } };
let PATCHED_BEGIN = null;
function patchedBegin() {
  if (PATCHED_BEGIN) return PATCHED_BEGIN;
  let B = THREE.ShaderChunk.lights_fragment_begin;
  const call = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
  // lamps (point and spot): their light on surfaces comes from the bake; they only add their shine (reflections) live
  for (const key of ["NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )", "NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )"]) {
    const i0 = B.indexOf(key), i1 = B.indexOf(call, i0);
    if (i0 >= 0 && i1 >= 0) B = B.slice(0, i1) + `{ vec3 bakedKeep = reflectedLight.directDiffuse; ${call} reflectedLight.directDiffuse = bakedKeep; }` + B.slice(i1 + call.length);
  }
  PATCHED_BEGIN = B;
  return PATCHED_BEGIN;
}
// Mixing: every light point's stored layers (lamps, windows, sky, sun) are added up on the graphics chip
// into one light picture whenever something changes (a lamp, a curtain, the time of day). Surfaces then read
// one value from it, smoothly blended between neighbouring points.
let MIX = null;
function mixer() {
  if (MIX) return MIX;
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: U, depthTest: false, depthWrite: false,
    vertexShader: "void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
    fragmentShader: `precision highp float; precision highp sampler2DArray;
uniform sampler2DArray bakeTex; uniform sampler2D bakeRoomTex; uniform vec3 bakeW[${MAXL}]; uniform int bakeLayers; uniform float bakeRoomGain[33]; uniform float bakeKind[${MAXL}]; uniform float bakeLampCap; uniform vec3 bakeFill;
out vec4 outColor;
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy ); vec3 e = vec3( 0.0 ), lamp = vec3( 0.0 ), accent = vec3( 0.0 );
  for ( int l = 0; l < ${MAXL}; l ++ ) { if ( l >= bakeLayers ) break; if ( bakeW[ l ].x + bakeW[ l ].y + bakeW[ l ].z <= 0.0 ) continue; vec4 t = texelFetch( bakeTex, ivec3( p, l ), 0 ); if ( t.a > 0.0 ) { vec3 v = t.rgb * exp2( t.a * 255.0 - 136.0 ) * bakeW[ l ]; if ( bakeKind[ l ] > 1.5 ) accent += v; else if ( bakeKind[ l ] > 0.5 ) lamp += v; else e += v; } }
  // lamps add a soft pool and their colour, never a glare: their light is eased off as it gets strong
  float lumL = dot( lamp, vec3( 0.2126, 0.7152, 0.0722 ) ); lamp *= bakeLampCap / ( bakeLampCap + lumL );
  // focus lights stay focus lights: a much higher ceiling, so the painting really stands out
  float lumA = dot( accent, vec3( 0.2126, 0.7152, 0.0722 ) ), capA = bakeLampCap * 5.0; accent *= capA / ( capA + lumA );
  int room = int( texelFetch( bakeRoomTex, p, 0 ).r * 255.0 + 0.5 );
  outColor = vec4( ( e + lamp + accent ) * bakeRoomGain[ room ] + bakeFill, 1.0 );
}`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  MIX = { scene, cam: new THREE.Camera() };
  return MIX;
}
// keyed weakly: materials made for one rebuild are forgotten with it
const bakedCache = new WeakMap();
// a material whose textures changed (a real texture arrived): its baked copy follows
const ownCopies = new WeakMap();
export function refreshBaked(m) {
  for (const b of [bakedCache.get(m), ...(ownCopies.get(m) || [])]) {
    if (!b) continue;
    for (const k of ["map", "normalMap", "roughnessMap"]) b[k] = m[k];
    b.userData.pom = m.userData.pom;
    b.color?.copy(m.color); b.roughness = m.roughness; b.normalScale?.copy(m.normalScale); b.needsUpdate = true;
  }
}
function bakedMaterial(m, own) {
  if (!own && bakedCache.has(m)) return bakedCache.get(m);
  const b = m.clone(); b.userData.pom = m.userData.pom; // (a copy would turn the relief picture into plain data)
  if (own) { if (!ownCopies.has(m)) ownCopies.set(m, new Set()); ownCopies.get(m).add(b); }
  b.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
attribute float bakeId; attribute vec2 lmUV;
uniform highp sampler2D bakeMix; uniform int bakeWidth;
varying vec3 vBaked; varying vec2 vLm;`).replace("#include <begin_vertex>", `#include <begin_vertex>
  // big flat surfaces read their light per pixel from the fine light picture; everything else per corner
  if (lmUV.y >= 0.5) { vLm = lmUV; vBaked = vec3(0.0); }
  else { vLm = vec2(-1.0); int bid = int(bakeId + 0.5); vBaked = texelFetch(bakeMix, ivec2(bid % bakeWidth, bid / bakeWidth), 0).rgb; }`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform highp sampler2D bakeMix; varying vec3 vBaked; varying vec2 vLm;")
      .replace("#include <lights_fragment_begin>", b.userData.noSun ? patchedBegin().replaceAll("( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )", "0") : patchedBegin())
      .replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\niblIrradiance = vLm.y >= 0.5 ? texture( bakeMix, vLm / vec2( textureSize( bakeMix, 0 ) ) ).rgb : vBaked;");
    pomPatch(sh, b);
  };
  b.customProgramCacheKey = () => `roost-baked${b.userData.pom ? "-pom" : ""}${b.userData.noSun ? "-nosun" : ""}`;
  if (!own) { bakedCache.set(m, b); if (m.userData?.shared) b.userData.sharedBaked = true; }
  return b;
}

// ---------------------------------------------------------------- file format
// The stored light, made small for the trip to every screen ("RAB2"): per pixel one byte of
// brightness on a log scale (2^-22 … 2^8: within about 4% at worst, 1% on average) and two
// bytes of colour share (6 bits each). Kept as three separate planes so gzip finds the repeats.
// About a third of the old size; the screen turns it back into the same RGBE texture as before.
const LOG_LO = -22, LOG_HI = 8, CM = 63;
function encode(meta, data /* Float32 n*L*3 */) {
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
export { encode };

// ---------------------------------------------------------------- running the bake
function workerUrl() { return new URL(`./bake-worker.js?v=${__VERSION__}`, import.meta.url); }
export async function runBake(prep, { sunDirs, onProgress, signal }) {
  const { n, pos, nrm, alb, index, lights, windows, rep, vpos } = prep, L = lights.length + windows.length + 1 + sunDirs.length;
  const cores = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)), W = Math.max(1, Math.min(cores, Math.ceil(n / 4000)));
  const ranges = Array.from({ length: W }, (_, i) => [Math.floor((n * i) / W), Math.floor((n * (i + 1)) / W)]);
  const workers = ranges.map(() => new Worker(workerUrl(), { type: "module" }));
  const kill = () => workers.forEach((w) => w.terminate());
  signal?.addEventListener("abort", kill);
  const ask = (w, msg, want) => new Promise((res, rej) => {
    const on = (ev) => { if (ev.data.cmd === "error") { w.removeEventListener("message", on); rej(new Error(ev.data.error)); } else if (ev.data.cmd === want) { w.removeEventListener("message", on); res(ev.data); } };
    w.addEventListener("message", on); w.addEventListener("error", (e) => rej(new Error(e.message || "worker failed")), { once: true }); if (msg) w.postMessage(msg);
  });
  // smooth progress: direct light is the first 25%, tracing the bounces the next 45%, mixing the last 30%
  const prog = workers.map(() => [0, 0]);
  workers.forEach((w, i) => w.addEventListener("message", (ev) => { if (ev.data.cmd !== "progress") return; prog[i][ev.data.phase] = ev.data.f; const avg = (k) => prog.reduce((s, p) => s + p[k], 0) / W; onProgress?.(Math.min(0.69, 0.25 * avg(0) + 0.45 * avg(1))); }));
  const D = new Float32Array(n * L * 3);
  let done = 0; const step = (k) => { done += k; onProgress?.(Math.min(0.99, done)); };
  const bad = new Uint8Array(n);
  await Promise.all(workers.map(async (w, i) => {
    const traced = ask(w, null, "traced");
    const r = await ask(w, { cmd: "init", pos, nrm, alb, index, lights, windows, sunDirs, range: ranges[i], rays: RAYS, lmRays: 48, lmStart: prep.lmStart ?? n, rep, vpos }, "direct");
    D.set(r.D, ranges[i][0] * L * 3);
    const t = await traced; bad.set(t.bad, ranges[i][0]);
  }));
  if (signal?.aborted) throw new Error("cancelled");
  done = 0.7; onProgress?.(0.7);
  const nb = neighbours(prep);
  { const near = neighbours(prep, 0.16, 0.035), Ds = smooth(D, near, L), soft = lights.length + windows.length + 1;
    // (only the light points at the corners of shapes; the fine grid keeps its sharp shadows)
    const lim = Math.min(n, prep.lmStart ?? n);
    for (let k = 0; k < lim; k++) for (let l = 0; l < soft; l++) { const i = (k * L + l) * 3; D[i] = Ds[i]; D[i + 1] = Ds[i + 1]; D[i + 2] = Ds[i + 2]; } }
  let E = D, G = null;
  for (let p = 0; p < PASSES; p++) {
    G = new Float32Array(n * L * 3);
    await Promise.all(workers.map(async (w, i) => { const r = await ask(w, { cmd: "pass", E }, "pass"); G.set(r.G, ranges[i][0] * L * 3); }));
    G = smooth(G, nb, L);
    E = new Float32Array(n * L * 3); for (let i = 0; i < E.length; i++) E[i] = D[i] + G[i];
    step(0.3 / PASSES);
  }
  kill();
  // sun layers keep only the bounce (in walk-through the sun itself is drawn live with sharp shadows);
  // the sun's direct light is kept as extra layers for the overview, where walls are cut and ceilings hidden
  const sOff = lights.length + windows.length + 1, K = L - sOff, L2 = L + K, F = new Float32Array(n * L2 * 3);
  for (let k = 0; k < n; k++) for (let l = 0; l < L; l++) {
    const i = (k * L + l) * 3, o = (k * L2 + l) * 3;
    if (l < sOff) { F[o] = E[i]; F[o + 1] = E[i + 1]; F[o + 2] = E[i + 2]; }
    else { F[o] = G[i]; F[o + 1] = G[i + 1]; F[o + 2] = G[i + 2]; const d = (k * L2 + l + K) * 3; F[d] = D[i]; F[d + 1] = D[i + 1]; F[d + 2] = D[i + 2]; }
  }
  fillGrid(F, L2, prep, bad);
  blurGrid(F, L2, prep);
  return { E: F, L: L2, sOff };
}
// a light 1-2-1 blur over each fine grid: takes the grain out of soft shadows (like a renderer's denoiser)
// without washing them out (it reaches 10 cm either way)
function blurGrid(F, L, prep) {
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
function fillGrid(F, L, prep, bad) {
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
function neighbours(prep, cell = 0.22, sig = 0.08) {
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
function smooth(G, { start, list, wts, cellOf, cells, cc }, L) {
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
function stats(prep, E, L) {
  const R = prep.rooms.length, cnt = new Float32Array(R + 1), m = new Float32Array((R + 1) * L);
  for (let k = 0; k < prep.n; k++) {
    if (prep.valid && !prep.valid[k]) continue;
    const r = prep.room[k] + 1; cnt[r]++; cnt[0]++;
    for (let l = 0; l < L; l++) { const i = (k * L + l) * 3, v = lum(E[i], E[i + 1], E[i + 2]); m[r * L + l] += v; m[l] += v; }
  }
  for (let r = 0; r <= R; r++) for (let l = 0; l < L; l++) m[r * L + l] /= cnt[r] || 1;
  return { mean: Array.from(m, (v) => +v.toPrecision(4)) };
}

const inside = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };
// ---------------------------------------------------------------- the manager on each engine
export class BakeManager {
  constructor(engine) { this.e = engine; this.state = "none"; this.U = U; this._own = new Map(); }
  key() { const e = this.e; return `${e.plan?.id || "local"}_${e.floorIndex || 0}`; }
  hashNow() {
    const e = this.e, d = new Date();
    return bakeHash(e.floor, { month: `${d.getFullYear()}-${d.getMonth()}`, lat: Math.round(e.location?.lat ?? 26), north: e.plan?.north || 0 });
  }
  // called after the home was (re)built
  async onBuilt() {
    const e = this.e; if (e.opts.bake === false) return;
    const hash = this.hashNow();
    this.live = null; this.prep = null;
    if (this.data && this.data.meta.hash === hash) return this.apply(this.data);
    clearTimeout(this._t); this.abort?.abort();
    const token = (this._token = Symbol());
    let stored = null;
    try { stored = await e.opts.store?.load(this.key()); } catch { /* offline */ }
    if (token !== this._token) return;
    const parsed = stored && decode(stored);
    if (parsed && parsed.meta.hash === hash && parsed.meta.version === BAKE_VERSION) { this.data = parsed; return this.apply(parsed); }
    if (e.opts.canBake === false) { this.setState("waiting"); return; }
    // wait until the home has stopped changing for a moment
    this.setState("queued");
    this._t = setTimeout(() => this.bake(hash, token), e.opts.editing ? 2500 : 800);
  }
  async bake(hash, token) {
    const e = this.e;
    try {
      this.abort = new AbortController();
      const prep = prepare(e), keys = sunKeys(e.location?.lat ?? 26, midMonth()), north = e.plan?.north || 0;
      this.setState("baking", 0);
      const t0 = performance.now();
      const { E, L, sOff } = await runBake(prep, { sunDirs: keys.map((k) => sunDir(k.az, k.el, north)), signal: this.abort.signal, onProgress: (p) => this.setState("baking", p) });
      if (token !== this._token) return;
      const layers = [...prep.lights.map((l) => ({ t: "light", id: l.id })), ...prep.windows.map((w) => ({ t: "window", id: w.id })), { t: "sky" }, ...keys.map((k) => ({ t: "sun", az: k.az, el: k.el })), ...keys.map((k) => ({ t: "sundir", az: k.az, el: k.el }))];
      const meta = { version: BAKE_VERSION, hash, n: prep.n, verts: prep.verts, L, layers, rooms: prep.rooms, stats: stats(prep, E, L), seconds: Math.round((performance.now() - t0) / 100) / 10, at: new Date().toISOString() };
      const buf = encode(meta, E);
      this.data = decode(buf);
      this.apply(this.data, prep);
      e.opts.store?.save(this.key(), buf).catch?.(() => {});
    } catch (err) {
      if (String(err?.message) !== "cancelled") { console.warn("Roost Atelier light bake:", err); this.setState("failed"); }
    }
  }
  setState(s, p) { this.state = s; this.e.emit("bake", { state: s, progress: p ?? (s === "ready" ? 1 : 0) }); }
  apply(parsed, prep) {
    const e = this.e;
    prep ||= prepare(e);
    if (prep.n !== parsed.meta.n || (parsed.meta.verts && prep.verts !== parsed.meta.verts)) {
      // bake again here (never fetch the same file again in a loop)
      console.warn("Roost Atelier: stored light doesn't match this home, baking again");
      this.data = null;
      if (this.e.opts.canBake === false) { this.setState("waiting"); return; }
      clearTimeout(this._t); const token = (this._token = Symbol()); this.setState("queued");
      this._t = setTimeout(() => this.bake(this.hashNow(), token), 300);
      return;
    }
    this.prep = prep;
    const { meta, bytes } = parsed;
    if (this.tex?.image?.data !== bytes) {
      this.tex?.dispose();
      this.tex = new THREE.DataArrayTexture(bytes, meta.W, meta.R, meta.L);
      this.tex.format = THREE.RGBAFormat; this.tex.type = THREE.UnsignedByteType;
      this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true;
      // which room each light point is in (for each room's own brightness)
      const rb = new Uint8Array(meta.W * meta.R * 4); for (let k = 0; k < prep.n; k++) rb[k * 4] = prep.room[k] + 1;
      this.roomTex?.dispose(); this.roomTex = new THREE.DataTexture(rb, meta.W, meta.R, THREE.RGBAFormat, THREE.UnsignedByteType);
      this.roomTex.minFilter = this.roomTex.magFilter = THREE.NearestFilter; this.roomTex.generateMipmaps = false; this.roomTex.needsUpdate = true;
      this.mixRT?.dispose();
      this.mixRT = new THREE.WebGLRenderTarget(meta.W, meta.R, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false });
    }
    U.bakeTex.value = this.tex; U.bakeRoomTex.value = this.roomTex; U.bakeMix.value = this.mixRT.texture; U.bakeLayers.value = meta.L; U.bakeRows.value = meta.R; U.bakeWidth.value = meta.W;
    this.mixDirty = true;
    for (const r of prep.recv) {
      if (!r.mesh.userData.liveMaterial) r.mesh.userData.liveMaterial = r.mesh.material;
      const mats = r.mesh.userData.liveMaterial;
      // each room's floor gets its own material, so it can carry that room's own reflections
      const own = r.mesh.name === "floor" && !!r.mesh.userData.room;
      if (own) {
        // one material per room, reused every time the light is applied (it used to pile up)
        const key = `${r.mesh.userData.room}|${mats.uuid}`;
        let mm = this._own.get(key); if (!mm) { mm = bakedMaterial(mats, true); mm.userData.keep = true; this._own.set(key, mm); }
        mm._used = true; r.mesh.material = mm;
      } else if (inside(r.mesh, e.ceilings)) {
        // ceilings face down: the sun never reaches them straight (only by bouncing, which is stored)
        const one = (x) => { const key = `ceil|${x.uuid}`; let mm = this._own.get(key); if (!mm) { mm = bakedMaterial(x, true); mm.userData.noSun = true; mm.userData.keep = true; this._own.set(key, mm); } mm._used = true; return mm; };
        r.mesh.material = Array.isArray(mats) ? mats.map(one) : one(mats);
      } else r.mesh.material = Array.isArray(mats) ? mats.map((x) => bakedMaterial(x)) : bakedMaterial(mats, false);
    }
    for (const [k, mm] of this._own) { if (!mm._used) { mm.envMap = null; mm.dispose(); this._own.delete(k); } else mm._used = false; }
    this.layerIndex = meta.layers;
    this.active = true; e.baked = true;
    e.applySkins?.();
    e.onBaked?.();
    this.setState("ready");
  }
  // how strongly each layer shines right now (light states, sky, sun, curtains, weather)
  update(w) {
    if (!this.active) return;
    const meta = this.data.meta, out = U.bakeW.value, L = meta.L, mean = meta.stats.mean, row = ((w.room ?? -1) + 1) * L;
    const K = meta.layers.filter((l) => l.t === "sun").length, sunStart = L - 2 * K, dirStart = L - K;
    let Eexp = 0, Ebase = 0;
    meta.layers.forEach((ly, l) => {
      let c = [0, 0, 0], meter = 1;
      if (ly.t === "light") c = w.lights[ly.id] || c;
      else if (ly.t === "window") c = w.sky.map((v) => v * (w.windows[ly.id] ?? 1));
      else if (ly.t === "sky") c = w.sky;
      else if (ly.t === "sun" || ly.t === "sundir") {
        const k = w.sunKeyW?.[ly.t === "sun" ? l - sunStart : l - dirStart] || 0;
        // direct sun from the bake only in the overview; in walk-through it is drawn live
        const on = ly.t === "sun" || w.cut;
        c = on ? w.sun.map((v) => v * k * w.curtainAvg) : c;
        // like an interior photographer: expose for the room, let the sun patches glow
        if (ly.t === "sundir") meter = 0.12;
      }
      out[l].set(c[0], c[1], c[2]);
      const add = meter * lum(c[0], c[1], c[2]) * (mean[row + l] ?? mean[l] ?? 0); Eexp += add; if (ly.t !== "light") Ebase += add;
      // in walk-through the live sun still lights the room: count it when setting the exposure
      if (ly.t === "sundir" && !w.cut) { const add = meter * lum(...w.sun) * (w.sunKeyW?.[l - dirStart] || 0) * w.curtainAvg * (mean[row + l] ?? mean[l] ?? 0); Eexp += add; Ebase += add; }
    });
    for (let i = 0; i < 33; i++) U.bakeRoomGain.value[i] = w.roomGain?.[i] ?? 1;
    this.Eavg = Eexp; this.Ebase = Ebase;
    meta.layers.forEach((ly, l) => (U.bakeKind.value[l] = ly.t === "light" ? (w.accents?.has(ly.id) ? 2 : 1) : 0));
    // mix again only when a weight really changed
    const sig = out.slice(0, L).map((v) => `${v.x.toPrecision(4)},${v.y.toPrecision(4)},${v.z.toPrecision(4)}`).join("|") + `|${U.bakeLampCap.value}|${U.bakeFill.value.x.toPrecision(4)}|${U.bakeRoomGain.value.join(",")}|${U.bakeKind.value.slice(0, L).join("")}`;
    if (sig !== this._mixSig) { this._mixSig = sig; this.mixDirty = true; }
  }
  // the light picture for this moment (called just before drawing)
  mix(renderer) {
    if (!this.active || !this.mixDirty || !this.mixRT) return;
    this.mixDirty = false;
    const m = mixer(), prev = renderer.getRenderTarget(), cp = renderer.clippingPlanes, ac = renderer.autoClear;
    renderer.clippingPlanes = []; renderer.autoClear = true; renderer.setRenderTarget(this.mixRT); renderer.render(m.scene, m.cam);
    renderer.setRenderTarget(prev); renderer.clippingPlanes = cp; renderer.autoClear = ac;
  }
  sunKeyWeights(az, el) {
    const keys = this.data?.meta.layers.filter((l) => l.t === "sun") || [];
    if (el <= 0 || !keys.length) return keys.map(() => 0);
    const ang = keys.map((k) => { const a = sunDir(k.az, k.el), b = sunDir(az, el); return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))); });
    const order = ang.map((a, i) => [a, i]).sort((x, y) => x[0] - y[0]), wts = keys.map(() => 0);
    const [a0, i0] = order[0], [a1, i1] = order[1] || order[0];
    if (i0 === i1 || a0 + a1 < 1e-6) wts[i0] = 1; else { wts[i0] = a1 / (a0 + a1); wts[i1] = a0 / (a0 + a1); }
    return wts;
  }
  // a real (scanned) model standing in for a simple piece: each of its points takes the stored light of the
  // nearest point of the simple piece underneath, which is what the bake measured
  // A real piece takes its light from the simple piece it stands in for. Its shape differs (cushions, gaps, legs),
  // so each point looks round itself for simple-piece points facing the same way and takes the best lit of them:
  // a point never picks up the dark of a crevice or of the inside of the simple shape.
  applySkin(skin, proxy) {
    const pts = [], nrm = [], ids = [], rooms = [], v = new THREE.Vector3(), nv = new THREE.Vector3(), nm = new THREE.Matrix3();
    proxy.updateMatrixWorld(true);
    proxy.traverse((m) => {
      if (!m.isMesh || m.userData.skin || !m.geometry.attributes.bakeId) return;
      const P = m.geometry.attributes.position, N = m.geometry.attributes.normal, B = m.geometry.attributes.bakeId, R = m.geometry.attributes.bakeRoom;
      nm.getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); pts.push(v.x, v.y, v.z);
        if (N) { nv.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nrm.push(nv.x, nv.y, nv.z); } else nrm.push(0, 1, 0);
        ids.push(B.getX(i)); rooms.push(R ? R.getX(i) : 0);
      }
    });
    if (!ids.length) return false;
    // how much light each stored point gets in all (every layer added up)
    const meta = this.data?.meta, by = this.data?.bytes, WR = meta ? meta.W * meta.R : 0, lit = new Map();
    const bright = (id) => {
      if (!by) return 1; if (lit.has(id)) return lit.get(id);
      let t = 0; for (let l = 0; l < meta.L; l++) { const q = (l * WR + id) * 4; if (by[q + 3]) t += Math.max(by[q], by[q + 1], by[q + 2]) * 2 ** (by[q + 3] - 136); }
      lit.set(id, t); return t;
    };
    const C = 0.12, key = (x, y, z) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`, grid = new Map();
    for (let i = 0; i < ids.length; i++) { const k = key(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
    const pick = (x, y, z, nx, ny, nz) => {
      const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C);
      let best = -1, bs = -1, near = -1, nd = Infinity;
      for (let r = 0; r < 12; r++) {
        for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) {
          if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue;
          const lst = grid.get(`${cx + a},${cy + b},${cz + c}`); if (!lst) continue;
          for (const i of lst) {
            const d = Math.sqrt((pts[i * 3] - x) ** 2 + (pts[i * 3 + 1] - y) ** 2 + (pts[i * 3 + 2] - z) ** 2);
            if (d < nd) { nd = d; near = i; }
            const dot = nrm[i * 3] * nx + nrm[i * 3 + 1] * ny + nrm[i * 3 + 2] * nz; if (dot < 0.25 || d > 0.3) continue;
            const sc = bright(ids[i]) * dot * (1 - d / 0.35);
            if (sc > bs) { bs = sc; best = i; }
          }
        }
        // once a close point is found, look one ring further for a better lit one facing the same way, then stop
        if (near >= 0 && r >= 2) break;
      }
      return best >= 0 ? best : Math.max(0, near);
    };
    skin.updateMatrixWorld(true);
    skin.traverse((o) => {
      if (!o.isMesh) return;
      const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, bid = new Float32Array(P.count), brm = new Float32Array(P.count);
      nm.getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        if (N) nv.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); else nv.set(0, 1, 0);
        const j = pick(v.x, v.y, v.z, nv.x, nv.y, nv.z); bid[i] = ids[j]; brm[i] = rooms[j];
      }
      o.geometry.setAttribute("bakeId", new THREE.BufferAttribute(bid, 1)); o.geometry.setAttribute("bakeRoom", new THREE.BufferAttribute(brm, 1));
      if (!o.userData.liveMaterial) o.userData.liveMaterial = o.material;
      const mats = o.userData.liveMaterial; o.material = Array.isArray(mats) ? mats.map((x) => bakedMaterial(x)) : bakedMaterial(mats, false);
    });
    return true;
  }
  restoreLive() {
    for (const r of this.prep?.recv || []) if (r.mesh.userData.liveMaterial) r.mesh.material = r.mesh.userData.liveMaterial;
    this.e.items?.traverse((o) => { if (o.isMesh && o.userData.skin && o.userData.liveMaterial) o.material = o.userData.liveMaterial; });
    this.active = false; this.e.baked = false;
  }
  dispose() {
    for (const mm of this._own.values()) { mm.envMap = null; mm.dispose(); } this._own.clear(); this.tex?.dispose(); this.abort?.abort(); clearTimeout(this._t); this.tex?.dispose(); }
}
function midMonth() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 15); }

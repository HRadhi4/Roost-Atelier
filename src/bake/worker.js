// The light bake, run in the background. For every surface point it works out:
//  - direct light from each lamp (with soft shadows) and from the sun at several times of day,
//  - light from the sky through each window,
//  - light bouncing off walls, floors and furniture (several bounces).
// Each lamp, window and sun position is kept as its own layer, so they can be mixed later instantly.
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { neighbours, smooth, fillGrid, blurGrid, stats, encode, decode } from "./post.js";
import { LMW } from "./prepare.js";

let S = null; // state for this worker
let P = null; // state of the finishing worker

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const ray = new THREE.Ray(), o = new THREE.Vector3(), d = new THREE.Vector3();

function init(m) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(m.vpos, 3));
  geo.setIndex(new THREE.BufferAttribute(m.index, 1));
  const bvh = m.index.length ? new MeshBVH(geo, { targetLeafSize: 8 }) : null;
  S = { ...m, geo, bvh, idx: geo.index.array };
  S.L = m.lights.length + m.windows.length + 1 + m.sunDirs.length;
  S.lOff = 0; S.wOff = m.lights.length; S.skyOff = m.lights.length + m.windows.length; S.sOff = S.skyOff + 1;
}
function blocked(px, py, pz, dx, dy, dz, far) {
  if (!S.bvh) return false;
  ray.origin.set(px, py, pz); ray.direction.set(dx, dy, dz);
  return !!S.bvh.raycastFirst(ray, THREE.DoubleSide, 0, far);
}
// emission of a lamp towards a direction (dy = vertical part of the direction from the lamp), per lumen
// how much light an emitter sends toward a direction (cosA: angle between its aim and that direction)
function emission(E, cosA) {
  if (E.cone) { const c = Math.cos(E.cone); if (cosA < c) return 0; const k = Math.min(1, (cosA - c) / Math.max(0.05, (1 - c) * 0.7)), t = k * k * (3 - 2 * k); return t / (2 * Math.PI * (1 - c)); }
  const down = E.down ?? 1, lam = Math.max(0, cosA) / Math.PI, omni = 1 / (4 * Math.PI);
  return down * lam + (1 - down) * omni;
}

const DOWN = [0, -1, 0];
function direct([v0, v1]) {
  const { pos, nrm, lights, sunDirs, L } = S, D = new Float32Array((v1 - v0) * L * 3), r = rng(v0 * 7 + 3);
  for (let v = v0; v < v1; v++) {
    if ((v - v0) % 1500 === 0) postMessage({ cmd: "progress", phase: 0, f: (v - v0) / (v1 - v0) });
    const px = pos[v * 3], py = pos[v * 3 + 1], pz = pos[v * 3 + 2], nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
    if (nx === 0 && ny === 0 && nz === 0) continue; // a spare place in the light picture: nothing to measure
    const ox = px + nx * 0.01, oy = py + ny * 0.01, oz = pz + nz * 0.01, base = (v - v0) * L * 3;
    // the fine light grid has no neighbours to share with, so it takes more samples (cleaner soft shadows)
    const SAMPLES = v >= S.lmStart ? 24 : 8;
    lights.forEach((Lt, li) => {
      const cx = Lt.p[0] - px, cy = Lt.p[1] - py, cz = Lt.p[2] - pz, dist = Math.hypot(cx, cy, cz);
      if (dist > 14 + Lt.span || cx * nx + cy * ny + cz * nz <= -(Lt.r * 2 + Lt.span)) return;
      // a lamp can have several emitters (track heads, points along a strip); each gets its share of samples
      const em = Lt.em, n = em.length, S = Math.max(SAMPLES, n * 2), per = S / n;
      let e = 0;
      for (let s = 0; s < S; s++) {
        const E = em[s % n];
        // a point on the emitter (soft shadows come from its size; strips are spread along their length)
        const a = 2 * Math.PI * r(), rr = E.r * Math.sqrt(r()), sl = E.u ? (r() * 2 - 1) * E.hl : 0;
        const lx = E.p[0] + Math.cos(a) * rr + (E.u ? E.u[0] * sl : 0), ly = E.p[1] + (r() - 0.5) * E.r * 0.5, lz = E.p[2] + Math.sin(a) * rr + (E.u ? E.u[2] * sl : 0);
        let dx = lx - ox, dy = ly - oy, dz = lz - oz; const dd = Math.hypot(dx, dy, dz); if (dd < 0.02) continue;
        dx /= dd; dy /= dd; dz /= dd;
        const cos = dx * nx + dy * ny + dz * nz; if (cos <= 0) continue;
        const dir = E.dir || DOWN, em2 = emission(E, -(dir[0] * dx + dir[1] * dy + dir[2] * dz)); if (!em2) continue;
        if (blocked(ox, oy, oz, dx, dy, dz, dd - 0.03)) continue;
        e += ((E.w ?? 1) * em2 * cos) / Math.max(dd * dd, 0.04);
      }
      e /= per; if (e) { const k = base + li * 3; D[k] = D[k + 1] = D[k + 2] = e; }
    });
    // sky through each window, measured directly like a soft area light (no speckle)
    S.windows.forEach((w, wi) => {
      const nx2 = w.n[0], nz2 = w.n[2], ux = w.u[0], uz = w.u[2], A = 4 * w.hw * w.hh, WS = v >= S.lmStart ? 7 : 5;
      let e = 0;
      for (let i = 0; i < WS; i++) for (let j = 0; j < WS; j++) {
        const a = ((i + r()) / WS) * 2 - 1, b = ((j + r()) / WS) * 2 - 1;
        const qx = w.c[0] + ux * a * w.hw, qy = w.c[1] + b * w.hh, qz = w.c[2] + uz * a * w.hw;
        let dx = qx - ox, dy = qy - oy, dz = qz - oz; const dd = Math.hypot(dx, dy, dz); if (dd < 0.05) continue;
        dx /= dd; dy /= dd; dz /= dd;
        const cr = dx * nx + dy * ny + dz * nz; if (cr <= 0) continue;
        const cw = Math.abs(dx * nx2 + dz * nz2); if (cw < 1e-3) continue;
        // the window opening has some depth: stop just short of its middle
        if (blocked(ox, oy, oz, dx, dy, dz, Math.max(0.01, dd - 0.15))) continue;
        e += (dy < -0.05 ? 0.3 : 1) * cr * cw * A / (dd * dd * WS * WS);
      }
      if (e) { const k = base + (S.wOff + wi) * 3; D[k] = D[k + 1] = D[k + 2] = e; }
    });
    // sunlight (per lux), only where the sun can reach through a window
    sunDirs.forEach((sd, si) => {
      const cos = sd[0] * nx + sd[1] * ny + sd[2] * nz; if (cos <= 0) return;
      if (blocked(ox, oy, oz, sd[0], sd[1], sd[2], 60)) return;
      const k = base + (S.sOff + si) * 3; D[k] = D[k + 1] = D[k + 2] = cos;
    });
  }
  return D;
}

// windows: which window (if any) a ray that left the house passed through
function windowOf(px, py, pz, dx, dy, dz) {
  let best = -1, bt = 1e9;
  S.windows.forEach((w, i) => {
    const den = dx * w.n[0] + dy * w.n[1] + dz * w.n[2]; if (Math.abs(den) < 1e-4) return;
    const t = ((w.c[0] - px) * w.n[0] + (w.c[1] - py) * w.n[1] + (w.c[2] - pz) * w.n[2]) / den; if (t <= 0 || t > bt) return;
    const hx = px + dx * t - w.c[0], hy = py + dy * t - w.c[1], hz = pz + dz * t - w.c[2];
    if (Math.abs(hx * w.u[0] + hz * w.u[2]) <= w.hw + 0.12 && Math.abs(hy) <= w.hh + 0.12) { best = i; bt = t; }
  });
  return best;
}

// shoot rays around each point once and remember what they hit; the bounces reuse them
function trace([v0, v1]) {
  const { pos, nrm, L } = S, r = rng(v0 * 13 + 11), n = v1 - v0;
  // rays per point: the corners of the shapes (which every other point borrows light from) get the most; the fine
  // grid a quarter as many (its neighbours share the work); spare places none
  const cnt = new Int32Array(n), off = new Int32Array(n + 1);
  for (let v = v0; v < v1; v++) { const z = nrm[v * 3] === 0 && nrm[v * 3 + 1] === 0 && nrm[v * 3 + 2] === 0; cnt[v - v0] = z ? 0 : v >= S.lmStart ? S.lmRays : S.rays; off[v - v0 + 1] = off[v - v0] + cnt[v - v0]; }
  const total = off[n], hitA = new Int32Array(total).fill(-1), hitB = new Int32Array(total), hitC = new Int32Array(total), hitU = new Float32Array(total * 2);
  const Esc = new Float32Array(n * L * 3), bad = new Uint8Array(n);
  const ground = S.sunDirs.map((sd) => (0.22 / Math.PI) * Math.max(0, sd[1]));
  const t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
  for (let v = v0; v < v1; v++) {
    if ((v - v0) % 1500 === 0) postMessage({ cmd: "progress", phase: 1, f: (v - v0) / (v1 - v0) });
    const px = pos[v * 3], py = pos[v * 3 + 1], pz = pos[v * 3 + 2], nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
    if (nx === 0 && ny === 0 && nz === 0) continue;
    let back = 0;
    // a frame around the normal for cosine-weighted directions
    t1.set(Math.abs(nx) > 0.9 ? 0 : 1, Math.abs(nx) > 0.9 ? 1 : 0, 0).cross(d.set(nx, ny, nz)).normalize(); t2.copy(d).cross(t1);
    const ox = px + nx * 0.01, oy = py + ny * 0.01, oz = pz + nz * 0.01, rays = cnt[v - v0];
    for (let k = 0; k < rays; k++) {
      // stratified cosine-weighted direction
      const sq = Math.ceil(Math.sqrt(rays)), u1 = ((k % sq) + r()) / sq, u2 = (Math.floor(k / sq) + r()) / sq;
      const rr = Math.sqrt(Math.min(1, u1)), ph = 2 * Math.PI * u2, a = rr * Math.cos(ph), b = rr * Math.sin(ph), c = Math.sqrt(Math.max(0, 1 - a * a - b * b));
      const dx = t1.x * a + t2.x * b + nx * c, dy = t1.y * a + t2.y * b + ny * c, dz = t1.z * a + t2.z * b + nz * c;
      const slot = off[v - v0] + k;
      let hit = null;
      if (S.bvh) { ray.origin.set(ox, oy, oz); ray.direction.set(dx, dy, dz); hit = S.bvh.raycastFirst(ray, THREE.DoubleSide, 0, 80); }
      if (hit) {
        if (hit.face.normal.x * dx + hit.face.normal.y * dy + hit.face.normal.z * dz < 0) {
          // on a floor, a ceiling or a wall: the light of that very spot, from the fine picture
          const V = S.lmv, ia = hit.face.a * 2, ib = hit.face.b * 2, ic = hit.face.c * 2;
          if (V && V[ia + 1] >= 0.5 && V[ib + 1] >= 0.5 && V[ic + 1] >= 0.5) {
            const q = hit.barycoord; hitA[slot] = Math.floor(V[ia + 1] * q.x + V[ib + 1] * q.y + V[ic + 1] * q.z) * LMW + Math.floor(V[ia] * q.x + V[ib] * q.y + V[ic] * q.z); hitU[slot * 2] = -9; continue;
          }
          hitA[slot] = hit.face.a; hitB[slot] = hit.face.b; hitC[slot] = hit.face.c; hitU[slot * 2] = hit.barycoord.y; hitU[slot * 2 + 1] = hit.barycoord.z;
        } else { hitA[slot] = -2; back++; } // hit the back of something: no light
        continue;
      }
      // left the house: sky light through a window, or open sky (balconies, gardens)
      hitA[slot] = -3;
      const w = windowOf(ox, oy, oz, dx, dy, dz), base = (v - v0) * L * 3;
      // through a window: already measured directly; open sky (balconies, gardens) is counted here
      if (w < 0) { const layer = S.skyOff, wt = (Math.PI / rays) * (dy < 0 ? 0.3 : 1); Esc[base + layer * 3] += wt; Esc[base + layer * 3 + 1] += wt; Esc[base + layer * 3 + 2] += wt; }
      // the ground outside, lit by the sun, shines back up through low windows
      if (dy < 0) ground.forEach((g, si) => { const q = base + (S.sOff + si) * 3; const add = (Math.PI / rays) * g; Esc[q] += add; Esc[q + 1] += add; Esc[q + 2] += add; });
    }
    // a point of the fine grid that sits inside a wall (where walls meet) sees only the backs of things:
    // its light is filled in from its neighbours afterwards
    if (back > rays * 0.35) bad[v - v0] = 1;
  }
  S.hits = { v0, v1, hitA, hitB, hitC, hitU, Esc, cnt, off };
  return bad;
}

// one bounce: light arriving at each point = sky + what the hit surfaces reflect
function pass(E) {
  const { v0, v1, hitA, hitB, hitC, hitU, Esc, cnt, off } = S.hits, { L, alb } = S, n = v1 - v0, G = Esc.slice();
  for (let v = 0; v < n; v++) {
    const base = v * L * 3, rays = cnt[v];
    for (let k = 0; k < rays; k++) {
      const slot = off[v] + k, a = hitA[slot]; if (a < 0) continue;
      if (hitU[slot * 2] < -5) {
        const A = a * L * 3, ar = alb[a * 3] / rays, ag = alb[a * 3 + 1] / rays, ab = alb[a * 3 + 2] / rays;
        for (let j = 0; j < L * 3; j += 3) { G[base + j] += ar * E[A + j]; G[base + j + 1] += ag * E[A + j + 1]; G[base + j + 2] += ab * E[A + j + 2]; }
        continue;
      }
      const b = hitB[slot], c = hitC[slot], wb = hitU[slot * 2], wc = hitU[slot * 2 + 1], wa = 1 - wb - wc;
      const pa = S.rep[a], pb = S.rep[b], pcc = S.rep[c];
      const ar = (alb[pa * 3] * wa + alb[pb * 3] * wb + alb[pcc * 3] * wc) / rays, ag = (alb[pa * 3 + 1] * wa + alb[pb * 3 + 1] * wb + alb[pcc * 3 + 1] * wc) / rays, ab = (alb[pa * 3 + 2] * wa + alb[pb * 3 + 2] * wb + alb[pcc * 3 + 2] * wc) / rays;
      const A = pa * L * 3, B = pb * L * 3, C = pcc * L * 3;
      for (let l = 0; l < L; l++) {
        const j = l * 3;
        const er = E[A + j] * wa + E[B + j] * wb + E[C + j] * wc, eg = E[A + j + 1] * wa + E[B + j + 1] * wb + E[C + j + 1] * wc, eb = E[A + j + 2] * wa + E[B + j + 2] * wb + E[C + j + 2] * wc;
        if (er === 0 && eg === 0 && eb === 0) continue;
        G[base + j] += ar * er; G[base + j + 1] += ag * eg; G[base + j + 2] += ab * eb;
      }
    }
  }
  return G;
}

self.onmessage = (ev) => {
  const m = ev.data;
  try {
    if (m.cmd === "init") { init(m); const D = direct(m.range); postMessage({ cmd: "direct", D }, [D.buffer]); const bad = trace(m.range); postMessage({ cmd: "traced", bad }, [bad.buffer]); }
    // the finishing worker: it keeps the light itself, so the page only passes it along
    else if (m.cmd === "post-init") { P = { prep: m.prep, L: m.L, soft: m.soft, nb: neighbours(m.prep) }; postMessage({ cmd: "post-init" }); }
    else if (m.cmd === "post-D") {
      const { prep, L, soft } = P, D = m.D, near = neighbours(prep, 0.16, 0.035), Ds = smooth(D, near, L);
      // (only the light points at the corners of shapes; the fine grid keeps its sharp shadows)
      const lim = Math.min(prep.n, prep.lmStart ?? prep.n);
      for (let k = 0; k < lim; k++) for (let l = 0; l < soft; l++) { const i = (k * L + l) * 3; D[i] = Ds[i]; D[i + 1] = Ds[i + 1]; D[i + 2] = Ds[i + 2]; }
      P.D = D; const E = D.slice(); fillGrid(E, L, prep, prep.bad); postMessage({ cmd: "post-D", E }, [E.buffer]);
    }
    else if (m.cmd === "post-G") {
      const G = smooth(m.G, P.nb, P.L), D = P.D, E = new Float32Array(D.length);
      for (let i = 0; i < E.length; i++) E[i] = D[i] + G[i];
      P.G = G; P.E = E; const out = E.slice(); fillGrid(out, P.L, P.prep, P.prep.bad); postMessage({ cmd: "post-G", E: out }, [out.buffer]);
    }
    else if (m.cmd === "post-final") {
      // sun layers keep only the bounce (in walk-through the sun itself is drawn live with sharp shadows);
      // the sun's direct light is kept as extra layers for the overview, where walls are cut and ceilings hidden
      const { prep, L } = P, { D, G, E } = P, n = prep.n, sOff = m.sOff, K = L - sOff, L2 = L + K, F = new Float32Array(n * L2 * 3);
      for (let k = 0; k < n; k++) for (let l = 0; l < L; l++) {
        const i = (k * L + l) * 3, o = (k * L2 + l) * 3;
        if (l < sOff) { F[o] = E[i]; F[o + 1] = E[i + 1]; F[o + 2] = E[i + 2]; }
        else { F[o] = G[i]; F[o + 1] = G[i + 1]; F[o + 2] = G[i + 2]; const d = (k * L2 + l + K) * 3; F[d] = D[i]; F[d + 1] = D[i + 1]; F[d + 2] = D[i + 2]; }
      }
      P.D = P.G = P.E = null;
      fillGrid(F, L2, prep, m.bad);
      blurGrid(F, L2, prep);
      const meta = { ...m.meta, L: L2, stats: stats(prep, F, L2) };
      const buf = encode(meta, F), parsed = decode(buf), keep = buf.slice(0);
      postMessage({ cmd: "post-final", buf: keep, meta: parsed.meta, bytes: parsed.bytes, L: L2 }, [keep, parsed.bytes.buffer]);
    }
    else if (m.cmd === "pass") { const G = pass(m.E); postMessage({ cmd: "pass", G }, [G.buffer]); }
  } catch (err) { postMessage({ cmd: "error", error: String(err?.stack || err) }); }
};

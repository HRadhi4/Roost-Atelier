// What hangs in front of a window: real cloth in folds that bunch up as they are drawn, the rod or track it runs on,
// the box above it, and blinds that roll, fold or tilt. Every shape is worked out from how far it is open, so the same
// cloth gathers into deep folds when it is pushed aside instead of being squeezed flat.
import * as THREE from "three";
import { solid, metal, wood, fabric } from "./materials.js";
import { curtainCloth, DROPS } from "./openings.js";

export const CURTAIN_KINDS = [["", "Two curtains"], ["left", "One, gathers on the left"], ["right", "One, gathers on the right"]];
export const CURTAIN_LOOKS = [["", "Pinch pleats"], ["wave", "Soft waves"], ["banded", "Ripple folds with a band"]];
export const CURTAIN_HANGS = [["", "Automatic"], ["rings", "Rod with rings"], ["eyelets", "Rod through eyelets"], ["track", "Track with gliders"], ["motor", "Motorised track"]];
export const CURTAIN_RODS = [["", "Black"], ["steel", "Brushed steel"], ["brass", "Brass"], ["copper", "Copper"], ["white", "White"], ["wood", "Wood"]];
export const CURTAIN_TOPS = [["", "None"], ["gypsum", "Gypsum box"], ["cornice", "Gypsum box with cornice"], ["light", "Gypsum box with hidden light"], ["fabric", "Fabric pelmet"], ["wood", "Wooden pelmet"]];
export const CURTAIN_LENGTHS = [["", "To the floor"], ["pool", "Resting on the floor"], ["sill", "Just below the window"]];
const PITCH = [0.27, 0.215, 0.17, 0.14, 0.115, 0.095], FULL = 1.75;
const fold1 = (t, s) => Math.sin(t * 3.1 + s) * 0.5 + Math.sin(t * 7.3 + s * 2.1) * 0.3 + Math.sin(t * 15.7 + s * 0.7) * 0.2;
const own = (m) => { const c = m.clone(); c.userData = { ...m.userData, shared: false, sharedBaked: false }; return c; };
const rodMat = (k) => own(k === "wood" ? wood("oak") : k === "white" ? solid("#F2F0EB", { rough: 0.35, clear: 0.4 }) : metal({ steel: "#B9BDC2", brass: "#C9A35A", copper: "#B87350" }[k] || "#1E1F23", k === "steel" ? 0.35 : 0.28));
const add = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
const round = (w, h, d, r) => { const s = new THREE.Shape(), x = w / 2 - r, y = h / 2 - r; s.absarc(x, y, r, 0, Math.PI / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5); s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2); const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 4 }); g.translate(0, 0, -d / 2); return g; };

// One curtain: a grid of cloth whose folds are found again for every width it is drawn to.
// side: which edge stays put (-1 left, 1 right); W: the width it covers when closed; H: its length
function panel(look, side, W, H, mats, { folds = 3, band = 0, wavy = false, seed = 1, extra = 0, z0 = 0 }) {
  const n = Math.max(3, Math.round(W / PITCH[Math.max(0, Math.min(5, folds - 1))])), L0 = (FULL * W) / n, per = 14, nx = n * per, ny = band ? 14 : 18, nb = band ? 6 : 0, rows = ny + 1 + (band ? nb + 1 : 0);
  const pos = new Float32Array((nx + 1) * rows * 3), uv = new Float32Array((nx + 1) * rows * 2), I = [], B = [];
  const quad = (list, r) => { for (let i = 0; i < nx; i++) { const a = r * (nx + 1) + i, b = a + nx + 1; list.push(a, b, a + 1, a + 1, b, b + 1); } };
  for (let r = 0; r < ny; r++) quad(I, r); for (let r = 0; r < nb; r++) quad(B, ny + 1 + r);
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(pos.length), 3)); geo.setIndex([...I, ...B]);
  if (B.length) { geo.addGroup(0, I.length, 0); geo.addGroup(I.length, B.length, 1); }
  const m = new THREE.Mesh(geo, B.length ? mats : mats[0]); m.castShadow = !mats[0].transparent; m.receiveShadow = true; m.userData.side = side; m.frustumCulled = false;
  const tops = Array.from({ length: n + 1 }, () => ({ x: 0, z: 0 }));
  const set = (open) => {
    const w = W - open * (W - Math.min(W * 0.45, n * 0.06)), c = w / n, A = Math.min(0.068, c * 0.85, Math.max(0.006, (c / (2 * Math.PI)) * Math.sqrt(Math.max(0, 2 * ((L0 / c) ** 2 - 1))) * 0.8));
    for (let r = 0; r < rows; r++) {
      const inBand = r > ny, k = inBand ? (r - ny - 1) / nb : r / ny;
      for (let i = 0; i <= nx; i++) {
        const u = i / nx, f = u * n + (look === "wave" || look === "banded" ? 0 : 0.17 * Math.sin(u * n * 2.1 + seed * 1.3) * Math.min(1, u * 8, (1 - u) * 8)), a = f * Math.PI * 2;
        const edge = H - band * (1 + (wavy ? 0.16 * Math.sin(f * Math.PI * 2 / 3 + seed) : 0)), hem = H + (wavy ? 0.012 * Math.sin(a) : 0) + 0.004 * fold1(u * 5, seed);
        const d = inBand ? edge + (hem - edge) * k : (band ? edge : hem) * (band ? k : k ** 1.15), v = d / H;
        // how deep the folds are at this height: pinch pleats are nipped in just under the heading, waves run straight down
        const deep = look === "wave" || look === "banded" ? 0.9 + 0.1 * v : 0.5 - 0.22 * Math.exp(-(((d - 0.09) / 0.05) ** 2)) + 0.5 * (1 - Math.exp(-d / 0.3));
        const wild = look === "wave" || look === "banded" ? 0.12 : 0.5, big = 1 + wild * 0.45 * Math.sin(f * 1.9 + seed * 2.3) * Math.min(1, v * 2.2), lean = wild * 0.55 * Math.sin(f * 1.3 + v * 1.4 + seed) * v;
        let s = Math.sin(a + lean); if (look !== "wave" && look !== "banded") s = Math.sign(s) * Math.abs(s) ** 0.82;
        const p = (r * (nx + 1) + i) * 3, sway = 0.012 * v * fold1(u * 2 + v * 0.7, seed + 5);
        // folds turn back on themselves when the cloth is pushed together
        const turn = Math.min(0.15, 0.13 * (A / c)) * c * Math.sin(2 * (a + lean)) * deep;
        let y = H - d - extra, z = z0 + s * A * deep * big + sway;
        if (extra && y < 0.05) { const o = 0.05 - y; y = Math.max(0.004 + 0.012 * k * (1 + s), 0.05 - o * 0.8); z += o * (0.55 + 0.3 * fold1(u * 6, seed)); }
        pos[p] = side < 0 ? -W / 2 + w * u + turn : W / 2 - w * (1 - u) + turn; pos[p + 1] = y; pos[p + 2] = z;
        const q = (r * (nx + 1) + i) * 2; uv[q] = u * W * FULL; uv[q + 1] = d;
        if (r === 0 && i % per === 0) { tops[i / per].x = pos[p]; tops[i / per].z = z; }
      }
    }
    for (const k of ["position", "uv"]) geo.attributes[k].needsUpdate = true; geo.computeVertexNormals(); geo.attributes.normal.needsUpdate = true; geo.boundingSphere = null; geo.boundingBox = null;
  };
  return { m, set, tops, n };
}
// a turned knob at the end of a rod
const finial = () => new THREE.LatheGeometry([[0, 0], [0.013, 0], [0.013, 0.012], [0.02, 0.016], [0.02, 0.022], [0.013, 0.028], [0.024, 0.045], [0.027, 0.06], [0.022, 0.075], [0.01, 0.084], [0, 0.086]].map(([x, y]) => new THREE.Vector2(x, y)), 28);

// the box above a curtain, against the ceiling (gypsum) or on the wall (cloth or wood)
function topBox(g, dv, W, y, H, face, glow) {
  const top = dv.ctop; if (!top) return;
  const col = own(solid(dv.ctopCol || "#F7F5F1", { rough: 0.9 })), dep = 0.24, z1 = face + dep, box = (w, h, d, m, x, yy, z) => add(g, new THREE.BoxGeometry(w, h, d), m, x, yy, z);
  if (top === "gypsum" || top === "cornice" || top === "light") {
    const y0 = Math.min(y - 0.06, H - 0.14), h = H - y0 - 0.002;
    box(W, h, 0.025, col, 0, y0 + h / 2, z1 - 0.0125); for (const s of [-1, 1]) box(0.025, h, dep - 0.026, col, s * (W / 2 - 0.0125), y0 + h / 2, face + (dep - 0.026) / 2);
    if (top === "cornice") {
      // a stepped, curved moulding under the ceiling and a small bead at the foot of the box
      const cv = new THREE.Shape(); cv.moveTo(0, 0); cv.lineTo(0.012, 0); cv.lineTo(0.012, 0.012); cv.quadraticCurveTo(0.018, 0.05, 0.055, 0.058); cv.lineTo(0.055, 0.07); cv.lineTo(0, 0.07); cv.lineTo(0, 0);
      const e = new THREE.ExtrudeGeometry(cv, { depth: W + 0.05, bevelEnabled: false, curveSegments: 10 }); e.rotateY(-Math.PI / 2); e.translate((W + 0.05) / 2, 0, 0); const m = add(g, e, col, 0, H - 0.073, z1 - 0.001); m.name = "cornice";
      const b = add(g, new THREE.CylinderGeometry(0.009, 0.009, W, 12), col, 0, y0 + 0.012, z1); b.rotation.z = Math.PI / 2;
    }
    if (top === "light") { const m = own(solid("#FFF3DC", { emissive: "#FFD9A0", emissiveIntensity: 1.4 })); m.userData.keep = false; box(W - 0.08, 0.01, 0.018, m, 0, y0 + 0.05, z1 - 0.045); glow.push(m); }
    return;
  }
  const v = dv.ctopFab || (top === "wood" ? "wood:oak" : dv.cloth || "#E6DCCB"), h = top === "fabric" ? 0.34 : 0.2, y1 = Math.min(H - 0.01, y + 0.1), mat = own(v.startsWith("wood:") ? wood(v.slice(5)) : top === "wood" ? wood("oak") : curtainCloth("", v)), scal = dv.ctopShape === "scallop";
  mat.side = THREE.DoubleSide;
  // the front, straight or scalloped along its foot, with its two returns to the wall
  const n = Math.max(3, Math.round(W / 0.34)), s = new THREE.Shape(); s.moveTo(-W / 2, h); s.lineTo(W / 2, h); s.lineTo(W / 2, 0);
  if (scal) for (let i = 0; i < n; i++) { const a = W / 2 - (i * W) / n, b = a - W / n; s.quadraticCurveTo((a + b) / 2, -0.11, b, 0); } else s.lineTo(-W / 2, 0); s.lineTo(-W / 2, h);
  const fr = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 10 }); add(g, fr, mat, 0, y1 - h, z1 - 0.017);
  for (const q of [-1, 1]) box(0.018, h, dep - 0.02, mat, q * (W / 2 - 0.009), y1 - h / 2, face + (dep - 0.02) / 2); box(W, 0.018, dep - 0.02, mat, 0, y1 - 0.009, face + (dep - 0.02) / 2);
  if (top === "wood") { const b = add(g, new THREE.CylinderGeometry(0.011, 0.011, W + 0.012, 12), mat, 0, y1 - 0.012, z1); b.rotation.z = Math.PI / 2; if (!scal) { const c = add(g, new THREE.CylinderGeometry(0.008, 0.008, W + 0.008, 12), mat, 0, y1 - h + 0.012, z1); c.rotation.z = Math.PI / 2; } }
  else { const pipe = own(mat); pipe.color.multiplyScalar(0.8); const pts = []; for (let i = 0; i <= n * 8; i++) { const u = i / (n * 8), k = (u * n) % 1, x = -W / 2 + u * W; pts.push(new THREE.Vector3(x, scal ? -0.22 * k * (1 - k) : 0, 0)); } add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 12, 0.005, 6), pipe, 0, y1 - h, z1 + 0.002); }
}

// a blind drawn up from its rail: set(open, tilt)
function blind(g, dv, style, W, drop, mat, rail) {
  const panels = [], R = own(solid(dv.crod === "" || !dv.crod ? "#E9E7E2" : "#1E1F23", { rough: 0.4, clear: 0.3 })); if (dv.crod) Object.assign(R, { color: rail.color.clone(), metalness: rail.metalness, roughness: rail.roughness });
  const bead = (x, L) => { const n = Math.floor(L / 0.012), I = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0028, 8, 6), R, n * 2), M = new THREE.Matrix4(); for (let i = 0; i < n; i++) for (const s of [0, 1]) I.setMatrixAt(i * 2 + s, M.makeTranslation(x + s * 0.018, -0.02 - i * 0.012, 0.03)); I.frustumCulled = false; g.add(I); };
  if (style === "roller") {
    const geo = new THREE.PlaneGeometry(W, 1, 24, 1), sheet = add(g, geo, mat, 0, 0, 0.004), uv = geo.attributes.uv; geo.translate(0, -0.5, 0); const u0 = uv.array.slice();
    const roll = add(g, new THREE.CylinderGeometry(0.03, 0.03, W, 32), mat, 0, 0, -0.026); roll.rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) { add(g, round(0.07, 0.085, 0.006, 0.012).rotateY(Math.PI / 2), R, s * (W / 2 + 0.008), 0.002, -0.022); }
    const hem = add(g, round(W, 0.026, 0.012, 0.005), R, 0, -drop, 0.004); bead(W / 2 + 0.016, Math.min(0.9, drop * 0.7)); panels.push(sheet, hem);
    return { panels, set: (o) => { const L = Math.max(0.06, drop * (1 - o * 0.95)); sheet.scale.y = L; for (let i = 0; i < uv.count; i++) uv.setXY(i, u0[i * 2] * W, (1 - u0[i * 2 + 1]) * L); uv.needsUpdate = true; hem.position.y = -L - 0.008; const q = Math.sqrt(0.02 ** 2 + ((drop - L) * 0.0009) / Math.PI) / 0.03; roll.scale.set(q, 1, q); sheet.position.z = -0.026 + 0.03 * q; hem.position.z = sheet.position.z; } };
  }
  if (style === "roman") {
    // one length of cloth with dowels behind it: each fold drops forward in a soft loop as it is drawn up
    const n = Math.max(3, Math.round(drop / 0.3)), per = 12, nx = 10, h = drop / n, geo = new THREE.PlaneGeometry(W, drop, nx, n * per), p = geo.attributes.position, uv = geo.attributes.uv, sheet = add(g, geo, mat, 0, 0, 0); sheet.frustumCulled = false;
    add(g, round(W, 0.04, 0.05, 0.006), R, 0, 0.018, -0.01); bead(W / 2 + 0.01, Math.min(0.9, drop * 0.7)); panels.push(sheet);
    return { panels, set: (o) => {
      const k = 1 - o * 0.82, ch = h * k, out = Math.min(0.12, Math.sqrt(Math.max(0, h * h - ch * ch)) * 0.42);
      for (let j = 0; j <= n * per; j++) { const i = Math.min(n - 1, Math.floor(j / per)), t = j / per - i, b = Math.sin(Math.PI * t) ** 0.85, y = -(i + t) * ch - out * 0.9 * b * t, z = 0.012 + (out * (0.75 + (0.25 * i) / n) + 0.006) * b; for (let q = 0; q <= nx; q++) { const c = j * (nx + 1) + q, x = (q / nx - 0.5) * W; p.setXYZ(c, x, y - 0.004 * out * 20 * Math.cos((q / nx - 0.5) * Math.PI), z); uv.setXY(c, x, (j / (n * per)) * drop); } }
      p.needsUpdate = uv.needsUpdate = true; geo.computeVertexNormals(); geo.boundingSphere = geo.boundingBox = null;
    } };
  }
  const wd = !!mat.userData.wood; if (wd && !dv.crod) for (const k of ["color", "map", "roughness"]) R[k] = mat[k];
  // slats: gently curved, carried by ladder cords, with a head rail, a foot rail and a wand that turns them
  const pitch = wd ? 0.048 : 0.036, sw = wd ? 0.05 : 0.04, n = Math.max(6, Math.round(drop / pitch)), prof = new THREE.Shape(), a = 0.0035;
  prof.moveTo(-sw / 2, 0); prof.quadraticCurveTo(0, a * 2, sw / 2, 0); prof.lineTo(sw / 2, (wd ? 0.003 : 0.0012)); prof.quadraticCurveTo(0, a * 2 + (wd ? 0.003 : 0.0012), -sw / 2, (wd ? 0.003 : 0.0012)); prof.lineTo(-sw / 2, 0);
  const sg = new THREE.ExtrudeGeometry(prof, { depth: W, bevelEnabled: false, curveSegments: 6 }); sg.rotateY(Math.PI / 2); sg.translate(-W / 2, 0, 0);
  const S = new THREE.InstancedMesh(sg, mat, n); S.castShadow = S.receiveShadow = true; S.frustumCulled = false; g.add(S); panels.push(S);
  add(g, round(W + 0.01, 0.05, 0.056, 0.005), R, 0, 0.012, 0); const foot = add(g, round(W, 0.016, sw, 0.005), wd ? mat : R, 0, 0, 0); panels.push(foot);
  const cords = [], cm = own(solid(wd ? "#CDB48F" : "#E4E1DA", { rough: 0.9 })), nc = Math.max(2, Math.round(W / 0.7)); for (let i = 0; i < nc; i++) for (const s of [-1, 1]) { const c = add(g, new THREE.CylinderGeometry(0.0013, 0.0013, 1, 6).translate(0, -0.5, 0), cm, -W / 2 + 0.12 + (i * (W - 0.24)) / (nc - 1), 0, s * sw * 0.52); cords.push(c); }
  add(g, new THREE.CylinderGeometry(0.004, 0.004, Math.min(0.8, drop * 0.6), 6), cm, -W / 2 + 0.05, -Math.min(0.8, drop * 0.6) / 2 - 0.01, 0.04);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  return { panels, set: (o, tilt) => {
    // the foot rail rises and picks the slats up one after another; the rest hang turned (closed when it is down)
    const L = drop - o * (drop - n * 0.005 - 0.05), ang = tilt != null ? (0.5 - tilt) * 2.5 : 1.12 * (1 - Math.min(1, o * 3)) + 0.12;
    for (let i = 0; i < n; i++) { const hang = (i + 1) * (drop / n), stack = L - (n - 1 - i) * 0.005, y = Math.min(hang, stack), flat = hang > stack ? 0 : ang; S.setMatrixAt(i, M.compose(P.set(0, -y, 0), Q.setFromEuler(E.set(flat, 0, 0)), one)); }
    S.instanceMatrix.needsUpdate = true; S.boundingSphere = null; foot.position.y = -L - 0.016; for (const c of cords) c.scale.y = L;
  } };
}

// the whole thing for one window. Everything is placed with the wall's middle at z = 0 and the room at +z.
// op: the opening, t: the wall's thickness, H: the ceiling height
export function makeCurtain(dv, op, t, H, sway) {
  const g = new THREE.Group(); g.name = "curtain"; const style = dv.cstyle || "", face = t / 2, topY = op.sill + op.height, rail = rodMat(dv.crod || ""), glow = [], panels = [], sets = [];
  const mat = curtainCloth(style === "double" ? "" : style, dv.cloth || dv.color); mat.onBeforeCompile = mat.onBeforeCompile || (() => {});
  let width;
  if (DROPS.has(style)) {
    width = op.width + 0.14; const y = Math.min(H - 0.07, topY + 0.1), drop = Math.min(y - 0.02, op.height + 0.1 + (op.sill < 0.3 ? op.sill - 0.02 : 0.08)), b = new THREE.Group(); b.position.set(0, y, face + 0.075); g.add(b);
    for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.03, 0.03, 0.05), rail, s * (width / 2 - 0.12), y + 0.02, face + 0.025);
    const B = blind(b, dv, style, width, drop, mat, rail); panels.push(...B.panels); sets.push(B.set); topBox(g, dv, width + 0.16, y, H, face, glow);
  } else {
    width = op.width + 0.44; const look = dv.clook || "", hang = dv.chang || (look === "wave" ? "eyelets" : look === "banded" || dv.ctop ? "track" : "rings"), onTrack = hang === "track" || hang === "motor";
    const inBox = ["gypsum", "cornice", "light"].includes(dv.ctop), y = onTrack ? (H - topY < 0.9 ? H - 0.012 : topY + 0.3) : Math.min(H - 0.07, topY + 0.22), zc = face + 0.105, dbl = style === "double", z = dbl ? face + 0.15 : zc;
    const head = onTrack ? y - 0.03 : hang === "eyelets" ? y + 0.035 : y - 0.035, foot = dv.clen === "sill" && op.sill > 0.35 ? op.sill - 0.16 : dv.clen === "pool" ? 0 : 0.012, len = head - foot, extra = dv.clen === "pool" ? 0.1 : 0, L = len + extra;
    const one = dv.ckind === "left" || dv.ckind === "right", bandH = look === "banded" ? (L * (dv.cbandH || 22)) / 100 : 0, bandM = bandH ? curtainCloth(style, dv.cband || "#9A958C") : null;
    const air = { cA: { value: 0.35 }, cH: { value: L } }; for (const m of [mat, bandM]) if (m) sway?.(m, air);
    const hangs = [];
    const hangCloth = (mats, zz, seed, moves) => { for (const s of one ? [dv.ckind === "left" ? -1 : 1] : [-1, 1]) {
      const W = one ? width : width / 2, c = panel(look, s, W, L, mats, { folds: dv.cfolds || 3, band: moves ? bandH : 0, wavy: !!dv.cwavy, seed: seed + s, extra });
      c.m.position.set(one ? 0 : (s * width) / 4, foot, zz); c.m.renderOrder = moves ? 0 : -1; g.add(c.m);
      // what carries it: rings on the rod, metal eyelets in the cloth, or gliders in the track
      const k = c.n, items = []; for (let i = 0; i <= (hang === "eyelets" ? k * 2 - 1 : k); i++) { const it = onTrack ? add(g, new THREE.BoxGeometry(0.006, 0.022, 0.01), rail) : add(g, new THREE.TorusGeometry(hang === "eyelets" ? 0.024 : 0.021, hang === "eyelets" ? 0.0045 : 0.0026, 10, 28), rail); it.userData.i = i; items.push(it); }
      const set = (o) => { c.set(moves ? o : 0); const w = c.tops, px = c.m.position.x; for (const it of items) { const i = it.userData.i;
        if (onTrack) it.position.set(px + w[i].x, head + 0.006, zz + w[i].z * 0.4);
        else if (hang === "eyelets") { const f = i / 2 + 0.25, a = Math.min(k - 1, Math.floor(f)), q = f - a; it.position.set(px + w[a].x + (w[a + 1].x - w[a].x) * q, y, zz); it.rotation.y = Math.PI / 2 + (i % 2 ? 0.45 : -0.45); }
        else { it.position.set(px + w[i].x, y - 0.007, zz); it.rotation.y = Math.PI / 2 - 0.18; } } };
      if (moves) { panels.push(c.m); hangs.push(set); } else set(0);
    } };
    hangCloth([mat, bandM], z, 1, true); if (dbl) hangCloth([curtainCloth("sheer")], face + 0.05, 9, false);
    sets.push((o) => hangs.forEach((f) => f(o)));
    const rods = dbl ? [z, face + 0.05] : [z];
    for (const zz of rods) {
      if (onTrack) { add(g, round(width + 0.06, 0.018, 0.024, 0.004), rail, 0, y - 0.009, zz); if (y < H - 0.03) for (const s of [-1, 0, 1]) add(g, new THREE.BoxGeometry(0.02, 0.014, zz - face), rail, s * width * 0.42, y + 0.006, face + (zz - face) / 2); }
      else {
        const r = zz === z ? 0.0135 : 0.008, bar = add(g, new THREE.CylinderGeometry(r, r, width + 0.1, 24), rail, 0, y, zz); bar.rotation.z = Math.PI / 2;
        for (const s of [-1, 1]) {
          if (zz === z) { const f = add(g, finial(), rail, s * (width / 2 + 0.05), y, zz); f.rotation.z = -s * Math.PI / 2; }
          const bx = s * (width / 2 + 0.028), arm = add(g, new THREE.CylinderGeometry(0.006, 0.006, zz - face, 12), rail, bx, y - 0.016, face + (zz - face) / 2); arm.rotation.x = Math.PI / 2;
          const cup = add(g, new THREE.TorusGeometry(0.016, 0.004, 8, 20, Math.PI), rail, bx, y, zz); cup.rotation.set(0, Math.PI / 2, 0); cup.rotation.z = Math.PI; const pl = add(g, new THREE.CylinderGeometry(0.02, 0.022, 0.008, 24), rail, bx, y - 0.016, face + 0.004); pl.rotation.x = Math.PI / 2;
        }
      }
    }
    if (hang === "motor") { const s = dv.cmotor === "left" ? -1 : 1, x = s * (width / 2 + 0.005), wh = own(solid("#EDEBE6", { rough: 0.35, clear: 0.4 })); add(g, round(0.056, 0.034, 0.045, 0.008), wh, x + s * 0.008, y - 0.019, z); add(g, round(0.044, 0.26, 0.04, 0.012), wh, x, y - 0.165, z); const led = add(g, new THREE.CylinderGeometry(0.002, 0.002, 0.002, 10), own(solid("#0B2A18", { emissive: "#4FD1A5", emissiveIntensity: 1 })), x, y - 0.27, z + 0.0205); led.rotation.x = Math.PI / 2; }
    topBox(g, dv, inBox ? width + 0.3 : width + 0.22, Math.min(y, inBox ? head - 0.02 : y), H, face, glow);
    g.userData.air = air;
  }
  g.traverse((o) => { if (o.isMesh) { o.userData.cuttable = true; o.userData.noBake = true; for (const m of [].concat(o.material)) m.userData.shared = false; } });
  const set = (o, tilt) => sets.forEach((f) => f(Math.max(0, Math.min(1, o)), tilt)); set(1);
  return { g, panels, width, air: g.userData.air, set };
}

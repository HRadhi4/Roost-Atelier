// The furniture library. Every piece is built from soft rounded shapes and real finishes, at its real size in metres.
// Origin: centre of the footprint on the floor. Front faces +z (towards the room); the back sits at -z.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import * as M from "./materials.js";
import { glass, ownMaterial } from "./materials.js";
import { buildStairs } from "./stairs.js";

// ---------------------------------------------------------------- the parts of a piece
// While a piece is built, every material it asks for belongs to a named part (the comforter, the sheet, the worktop…),
// so each part can be given its own colour or material: item.parts = { sheet: "#C9D6E2", color: "stripe|#2F3E5C|#F2EDE3",
// top: "stone:black", wood: "wood:walnut", metal: "metal:#C9A35A" }.
let cur = null;
const LINKED = { color: 1, color2: 1, head: 1, sheet: 1, wood: 1, metal: 1 }, FITS = { wood: ["wood"], metal: ["metal"] };
export function finishOf(v, type = "fabric", extra = {}) {
  v = String(v);
  if (v.startsWith("own:")) return ownMaterial(v.slice(4));
  if (v.startsWith("wood:")) return M.wood(v.slice(5));
  if (v.startsWith("metal:")) return M.metal(v.slice(6), extra.rough ?? 0.3);
  if (v.startsWith("stone:")) return M.stoneTop(v.slice(6));
  if (v.includes("|")) { const [p, a, b] = v.split("|"); return M.fabric(a, p, b); }
  return type === "fabric" ? M.fabric(v) : type === "pile" ? M.pileCloth(v) : type === "metal" ? M.metal(v, extra.rough ?? 0.3) : type === "stone" ? M.stoneTop(v) : M.solid(v, { rough: extra.rough ?? 0.45, clear: extra.clear ?? 0.2 });
}
function slot(type, arg, extra, make) {
  if (!cur) return make();
  const { it } = cur; let f = cur.tag; cur.tag = null;
  if (!f && cur.flag && (FITS[cur.flag] ? FITS[cur.flag].includes(type) : type !== "wood" && type !== "metal")) f = cur.flag;
  if (f === cur.flag) cur.flag = null;
  const id = f || (arg && arg === it.color ? "color" : `${type}:${arg ?? ""}`), v = it.parts?.[id];
  const m = v ? finishOf(v, type, extra) : type === "wood" && it.wood ? M.wood(it.wood) : type === "metal" && it.metal ? M.metal(it.metal, extra?.rough ?? 0.3) : it.mat && (type === "fabric" || type === "pile") ? ownMaterial(it.mat) : make();
  if (!cur.slots.has(m)) cur.slots.set(m, { id, type, base: /^#/.test(arg || "") ? arg : undefined }); return m;
}
const tag = (id) => { if (cur) { cur.tag = id; cur.flag = null; } };
const like = (o, x) => { const r = Object.create(o); for (const k in x) Object.defineProperty(r, k, { value: x[k], writable: true, enumerable: true }); return r; };
const fabric = (c, ...a) => slot("fabric", c, {}, () => M.fabric(c, ...a)), pileCloth = (c) => slot("pile", c, {}, () => M.pileCloth(c));
const wood = (k = "oak", c) => slot("wood", k, {}, () => M.wood(k, c)), metal = (c, r) => slot("metal", c, { rough: r }, () => M.metal(c, r));
const solid = (c, q = {}) => (q.transmission || q.emissive || q.opacity < 1 || (q.metal === 1 && q.rough <= 0.05) ? M.solid(c, q) : slot(q.metal === 1 ? "metal" : "paint", c, q, () => M.solid(c, q)));
const brass = () => slot("metal", "brass", { rough: 0.25 }, () => M.brass()), chrome = () => slot("metal", "chrome", { rough: 0.12 }, () => M.chrome()), steel = (c, b) => slot("metal", `steel${c}`, { rough: 0.35 }, () => M.steel(c, b));
const porcelain = () => slot("paint", "porcelain", { rough: 0.12, clear: 0.6 }, () => M.porcelain()), stoneTop = () => slot("stone", "top", {}, () => M.stoneTop()), tileWall = () => slot("paint", "tiles", { rough: 0.2, clear: 0.6 }, () => M.tileWall());

const geoCache = new Map();
function rbox(w, h, d, r) {
  r = Math.max(0.001, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${r.toFixed(3)}`;
  if (!geoCache.has(k)) {
    // texture coordinates in metres (seen straight on from each side), so real wood grain and fabric weave are
    // the same size on a stool and on a wardrobe
    const g = new RoundedBoxGeometry(w, h, d, 3, r), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i), p.getZ(i)); else if (ax >= az) uv.setXY(i, p.getZ(i), p.getY(i)); else uv.setXY(i, p.getX(i), p.getY(i)); }
    uv.needsUpdate = true;
    // large flat faces get points in between, so light and shade run smoothly over them
    geoCache.set(k, Math.max(w, h, d) > 0.45 ? mergeVertices(new TessellateModifier(0.24, 6).modify(g)) : g);
  }
  return geoCache.get(k);
}
function mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m; }
// the same shape with its texture moved to where it sits in the piece: doors, drawers and panels side by side
// carry one continuous run of grain (like a real veneered front) instead of each repeating the same patch
function placed(geo, x, y, z) {
  if (!x && !y && !z) return geo;
  const g = geo.clone(), n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); if (ay >= ax && ay >= az) uv.setXY(i, uv.getX(i) + x, uv.getY(i) + z); else if (ax >= az) uv.setXY(i, uv.getX(i) + z, uv.getY(i) + y); else uv.setXY(i, uv.getX(i) + x, uv.getY(i) + y); }
  return g;
}
// a rounded box resting with its bottom at y
const B = (g, w, h, d, r, mat, x = 0, y = 0, z = 0) => { const m = mesh(placed(rbox(w, h, d, r), x, y + h / 2, z), mat, x, y + h / 2, z); g.add(m); return m; };
// a soft, filled cushion: rounded all round, its top and bottom domed and its sides gently bowed out, the way a
// stuffed cushion, mattress or pillow sits (puff: how much fuller it is in the middle than at its edges, in metres)
const softCache = new Map();
function soft(w, h, d, r, puff) {
  r = Math.max(0.002, Math.min(r, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002));
  const k = [w, h, d, r, puff].map((v) => v.toFixed(3)).join("|");
  if (!softCache.has(k)) {
    const g = new RoundedBoxGeometry(w, h, d, 6, r), p = g.attributes.position, uv = g.attributes.uv, n0 = g.attributes.normal;
    // it fills out along its thinnest side (up for a seat cushion or a mattress, forwards for a back cushion or a pillow)
    const half = [w / 2, h / 2, d / 2], A = half.indexOf(Math.min(...half)), [Bx, Cx] = [0, 1, 2].filter((a) => a !== A);
    for (let i = 0; i < p.count; i++) {
      const v = [p.getX(i), p.getY(i), p.getZ(i)], o = v.slice();
      const t = Math.min(1, Math.abs(o[A]) / half[A]), ub = Math.min(1, Math.abs(o[Bx]) / half[Bx]), uc = Math.min(1, Math.abs(o[Cx]) / half[Cx]);
      const side = 1 - t * t;
      v[A] += Math.sign(o[A]) * puff * (1 - ub * ub) * (1 - uc * uc) * t;
      v[Bx] += Math.sign(o[Bx]) * puff * 0.6 * side * (1 - uc * uc) * ub;
      v[Cx] += Math.sign(o[Cx]) * puff * 0.6 * side * (1 - ub * ub) * uc;
      p.setXYZ(i, v[0], v[1], v[2]);
      const x = o[0], y = o[1], z = o[2], ax = Math.abs(n0.getX(i)), ay = Math.abs(n0.getY(i)), az = Math.abs(n0.getZ(i));
      if (ay >= ax && ay >= az) uv.setXY(i, x, z); else if (ax >= az) uv.setXY(i, z, y); else uv.setXY(i, x, y);
    }
    // smooth normals across the face seams too (each face of the box has its own copy of the edge points)
    const acc = new Map(), key = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    g.computeVertexNormals();
    const n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { const kk = key(i), a = acc.get(kk) || acc.set(kk, [0, 0, 0]).get(kk); a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); }
    for (let i = 0; i < p.count; i++) { const a = acc.get(key(i)), l = Math.hypot(...a) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
    softCache.set(k, g);
  }
  return softCache.get(k);
}
const S = (g, w, h, d, r, puff, mat, x = 0, y = 0, z = 0) => { const m = mesh(soft(w, h, d, r, puff), mat, x, y + h / 2, z); g.add(m); return m; };
const C = (g, rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 24) => { const m = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y + h / 2, z); g.add(m); return m; };
const legs = (g, w, d, h, inset, mat, r = 0.018) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) C(g, r, r * 0.8, h, mat, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), 10); };

// ---------------------------------------------------------------- builders: (o) => Group, o = { w, d, h, color, wood, metal }
// a cushion colour that sits well with the sofa's own (lighter on a dark sofa, deeper on a light one)
function accent(color) { const c = new THREE.Color(color || "#B9B4AC"), l = c.getHSL({}).l; return "#" + c.clone().offsetHSL(0, -0.05, l > 0.55 ? -0.22 : 0.18).getHexString(); }
function sofa(o, arms = true) {
  const g = new THREE.Group(), f = fabric(o.color), w = o.w, d = o.d, leg = 0.1;
  legs(g, w - 0.14, d - 0.14, leg, 0.06, wood("walnut"), 0.016);
  B(g, w, 0.2, d, 0.04, f, 0, leg, 0);
  const arm = arms ? 0.17 : 0, seatW = w - arm * 2 - 0.02, n = Math.max(1, Math.round(seatW / 0.8)), cw = seatW / n;
  // the back frame and its tilted, filled back cushions
  B(g, w, 0.5, 0.18, 0.06, f, 0, leg + 0.18, -d / 2 + 0.09);
  for (let i = 0; i < n; i++) {
    S(g, cw - 0.012, 0.15, d - 0.27, 0.05, 0.04, f, -seatW / 2 + (i + 0.5) * cw, leg + 0.19, 0.075);
    const c = S(g, cw - 0.03, 0.4, 0.12, 0.05, 0.06, f, -seatW / 2 + (i + 0.5) * cw, leg + 0.3, -d / 2 + 0.25); c.rotation.x = -0.16;
  }
  if (arms) for (const sg of [-1, 1]) S(g, arm, 0.42, d, 0.07, 0.012, f, sg * (w / 2 - arm / 2), leg + 0.16, 0);
  // two scatter cushions in the corners
  if (w > 1.3) { const tone = accent(o.color); tag("cushions"); const ac = fabric(tone); for (const sg of [-1, 1]) { const p = S(g, 0.44, 0.42, 0.1, 0.045, 0.085, ac, sg * (seatW / 2 - 0.26), leg + 0.36, -d / 2 + 0.38); p.rotation.set(-0.3, sg * -0.25, sg * 0.06); } }
  return g;
}
function sofaL(o) {
  // the whole corner sofa stays inside its footprint: o.d is the chaise length, the back sofa is 0.95 deep
  const D = 0.95, ch = Math.max(D + 0.3, o.d), g = new THREE.Group(), f = fabric(o.color);
  const back = sofa(like(o, { d: D }), true); back.position.z = -ch / 2 + D / 2; g.add(back);
  // chaise on the right, running from the back to the front of the footprint
  const c = new THREE.Group();
  B(c, 0.9, 0.2, ch, 0.04, f, 0, 0.1, 0); S(c, 0.7, 0.15, ch - 0.1, 0.05, 0.04, f, -0.09, 0.29, 0.02); S(c, 0.17, 0.42, ch, 0.07, 0.012, f, 0.365, 0.26, 0);
  legs(c, 0.8, ch - 0.1, 0.1, 0.06, wood("walnut"));
  c.position.set(o.w / 2 - 0.45, 0, 0);
  g.add(c);
  return g;
}
function armchair(o) {
  const g = new THREE.Group(), f = fabric(o.color);
  for (const s of [-1, 1]) for (const z of [-1, 1]) { const l = C(g, 0.02, 0.014, 0.18, wood("walnut"), s * 0.3, 0, z * 0.3, 10); l.rotation.z = s * 0.12; }
  B(g, 0.8, 0.2, 0.8, 0.06, f, 0, 0.16, 0); B(g, 0.6, 0.14, 0.6, 0.06, f, 0, 0.36, 0.06);
  const back = B(g, 0.8, 0.5, 0.18, 0.08, f, 0, 0.36, -0.3); back.rotation.x = -0.15;
  for (const s of [-1, 1]) B(g, 0.12, 0.26, 0.74, 0.06, f, s * 0.34, 0.36, 0.02);
  return g;
}
function coffeeTable(o) {
  const g = new THREE.Group(), round = o.round;
  if (round) { C(g, o.w / 2, o.w / 2, 0.04, solid("#EDEAE4", { rough: 0.25, clear: 0.4 }), 0, 0.36, 0, 48); C(g, 0.12, 0.16, 0.36, metal("#1B1B1F"), 0, 0, 0); return g; }
  B(g, o.w, 0.05, o.d, 0.015, wood(o.wood || "walnut"), 0, 0.35, 0);
  B(g, o.w - 0.1, 0.03, o.d - 0.1, 0.01, wood(o.wood || "walnut"), 0, 0.08, 0);
  legs(g, o.w, o.d, 0.35, 0.05, metal("#1B1B1F"), 0.012);
  B(g, 0.22, 0.05, 0.16, 0.01, solid("#3E5A7A", { rough: 0.6 }), -0.2, 0.4, 0.05); C(g, 0.05, 0.04, 0.12, solid("#E8E2D6", { rough: 0.3, clear: 0.5 }), 0.25, 0.4, -0.05);
  return g;
}
function sideTable(o) { const g = new THREE.Group(); C(g, o.w / 2, o.w / 2, 0.03, wood(o.wood || "oak"), 0, o.h - 0.03, 0, 32); C(g, 0.015, 0.015, o.h - 0.03, metal("#1B1B1F"), 0, 0, 0); C(g, 0.16, 0.18, 0.02, metal("#1B1B1F"), 0, 0, 0); return g; }
function tvUnit(o) {
  const g = new THREE.Group(), wd = wood(o.wood || "walnut");
  B(g, o.w, o.h - 0.1, o.d, 0.01, wd, 0, 0.1, 0);
  for (let i = 0; i < 3; i++) B(g, o.w / 3 - 0.02, o.h - 0.16, 0.01, 0.003, wood(o.wood || "walnut", "#d9d2c8"), -o.w / 3 + i * (o.w / 3), 0.13, o.d / 2);
  legs(g, o.w, o.d, 0.1, 0.06, metal("#1B1B1F"), 0.012);
  return g;
}
function tv(o) {
  const g = new THREE.Group();
  B(g, o.w, o.h, 0.04, 0.008, solid("#0B0B0E", { rough: 0.25, metal: 0.3 }), 0, 0, 0);
  const scr = mesh(new THREE.PlaneGeometry(o.w - 0.03, o.h - 0.03), solid("#05060A", { rough: 0.08, clear: 1 }), 0, o.h / 2, 0.021);
  scr.name = "screen"; g.add(scr);
  return g;
}
function rug(o) {
  // a thick soft pile with rounded edges, a darker woven border, and a fringe at both ends
  const g = new THREE.Group(), col = o.color || "#B9AE9C", f = pileCloth(col), edge = (tag("edge"), fabric)(new THREE.Color(col).multiplyScalar(0.72).getStyle());
  if (o.opt?.shape === "round") {
    const disc = (r2, h, m, y) => { const c = mesh(new THREE.CylinderGeometry(r2, r2 + 0.004, h, 72), m, 0, y + h / 2, 0); c.scale.z = o.d / o.w; c.castShadow = false; const uv = c.geometry.attributes.uv, ps = c.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i), ps.getZ(i) * (o.d / o.w)); g.add(c); };
    disc(o.w / 2, 0.01, edge, 0); disc(o.w / 2 - 0.06, 0.02, f, 0.004); return g;
  }
  const base = B(g, o.w, 0.008, o.d, 0.003, edge, 0, 0, 0); base.castShadow = false;
  const pile = S(g, o.w - 0.12, 0.022, o.d - 0.12, 0.01, 0.006, f, 0, 0.004, 0); pile.castShadow = false;
  if (o.opt?.shape === "plain") return g; tag("fringe"); const n = Math.max(6, Math.round(o.w / 0.05)), fr = fabric("#E9E2D2");
  for (const sz of [-1, 1]) for (let i = 0; i < n; i++) { const t = mesh(new THREE.BoxGeometry(0.012, 0.004, 0.05), fr, -o.w / 2 + (i + 0.5) * (o.w / n), 0.003, sz * (o.d / 2 + 0.022)); t.castShadow = false; g.add(t); }
  return g;
}
function floorLamp(o) {
  const g = new THREE.Group();
  C(g, 0.15, 0.16, 0.02, metal("#1B1B1F"), 0, 0, 0); C(g, 0.012, 0.012, 1.35, brass(), 0, 0.02, 0, 8);
  const shade = C(g, 0.16, 0.22, 0.3, solid("#F3EBDD", { rough: 0.9, emissive: "#FFD9A0", emissiveIntensity: 0, side: THREE.DoubleSide }), 0, 1.3, 0, 32);
  shade.material = shade.material.clone(); shade.name = "glow";
  return g;
}
function pendant(o) {
  const g = new THREE.Group(), h = o.drop || 0.75;
  C(g, 0.004, 0.004, h, metal("#1B1B1F"), 0, -h, 0, 6);
  if (o.style === "basket") {
    // a woven rattan or seagrass shade: an egg of light woven bands with the bulb glowing through the gaps
    const weave = solid("#A9784A", { rough: 0.9, side: THREE.DoubleSide }), H2 = 0.42, R = 0.2;
    for (let i = 0; i < 9; i++) { const y = -h - 0.02 - (i + 0.5) * (H2 / 9), r = R * Math.sin(Math.PI * (0.12 + 0.76 * (i + 0.5) / 9)); const band = mesh(new THREE.TorusGeometry(r, 0.012, 6, 32), weave, 0, y, 0); band.rotation.x = Math.PI / 2; g.add(band); }
    const bulb = mesh(new THREE.SphereGeometry(0.05, 16, 12), solid("#FFF3DC", { emissive: "#FFD9A0", emissiveIntensity: 0 }), 0, -h - 0.2, 0);
    bulb.material = bulb.material.clone(); bulb.name = "glow"; g.add(bulb);
    return g;
  }
  if (o.style === "bulb") {
    // a bare filament bulb on its cord: the glass itself glows warm
    const cap = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 12), metal("#B08D57"), 0, -h - 0.02, 0); g.add(cap);
    const bulb = mesh(new THREE.SphereGeometry(0.065, 20, 16), solid("#FFE7B8", { emissive: "#FFC07A", emissiveIntensity: 0, rough: 0.1 }), 0, -h - 0.1, 0);
    bulb.scale.y = 1.25; bulb.material = bulb.material.clone(); bulb.name = "glow"; g.add(bulb);
    return g;
  }
  if (o.style === "glass") {
    // a clear or opal glass globe with the bulb glowing inside
    const globe = mesh(new THREE.SphereGeometry(0.15, 32, 20), solid("#F4F1EA", { rough: 0.15, emissive: "#FFD9A0", emissiveIntensity: 0, opacity: 0.85 }), 0, -h - 0.15, 0);
    globe.material = globe.material.clone(); globe.name = "glow"; g.add(globe);
    return g;
  }
  const shade = mesh(new THREE.SphereGeometry(0.22, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), solid("#1D1E22", { rough: 0.35, metal: 0.6, side: THREE.DoubleSide }), 0, -h, 0);
  g.add(shade);
  const bulb = mesh(new THREE.SphereGeometry(0.06, 16, 12), solid("#FFF3DC", { emissive: "#FFD9A0", emissiveIntensity: 0 }), 0, -h - 0.02, 0);
  bulb.material = bulb.material.clone(); bulb.name = "glow"; g.add(bulb);
  return g;
}
function chandelier(o = {}) {
  const g = new THREE.Group();
  if (o.style === "candle") {
    // black iron arms curving up to candle bulbs, hung on a chain
    const iron = metal("#1B1B1F", 0.5), glow = solid("#FFF3DC", { emissive: "#FFD9A0", emissiveIntensity: 0 }).clone();
    C(g, 0.06, 0.06, 0.02, iron, 0, -0.02, 0, 24); C(g, 0.006, 0.006, 0.5, iron, 0, -0.52, 0, 6); C(g, 0.05, 0.035, 0.06, iron, 0, -0.58, 0, 16);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, arm = new THREE.Group(); arm.rotation.y = a; g.add(arm);
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.56, 0), new THREE.Vector3(0.3, -0.72, 0), new THREE.Vector3(0.36, -0.5, 0));
      const tube = mesh(new THREE.TubeGeometry(curve, 16, 0.008, 6), iron); arm.add(tube);
      const cup = mesh(new THREE.CylinderGeometry(0.035, 0.02, 0.012, 16), iron, 0.36, -0.5, 0); arm.add(cup);
      const can = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 10), iron, 0.36, -0.45, 0); arm.add(can);
      const b = mesh(new THREE.SphereGeometry(0.02, 12, 8), glow, 0.36, -0.39, 0); b.scale.y = 1.6; b.name = "glow"; arm.add(b);
    }
    return g;
  }
  C(g, 0.006, 0.006, 0.6, brass(), 0, -0.6, 0, 6);
  const ring = mesh(new THREE.TorusGeometry(0.42, 0.015, 8, 48), brass(), 0, -0.65, 0); ring.rotation.x = Math.PI / 2; g.add(ring);
  const glow = solid("#FFF3DC", { emissive: "#FFD9A0", emissiveIntensity: 0 }).clone();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const b = mesh(new THREE.SphereGeometry(0.05, 12, 8), glow, Math.cos(a) * 0.42, -0.6, Math.sin(a) * 0.42); b.name = "glow"; g.add(b); }
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; const c = mesh(new THREE.OctahedronGeometry(0.025), glass(), Math.cos(a) * 0.36, -0.75 - (i % 3) * 0.05, Math.sin(a) * 0.36); g.add(c); }
  return g;
}
function diningTable(o) {
  const g = new THREE.Group();
  B(g, o.w, 0.05, o.d, 0.012, wood(o.wood || "oak"), 0, 0.7, 0);
  for (const s of [-1, 1]) { B(g, 0.06, 0.66, o.d - 0.2, 0.01, wood(o.wood || "oak"), s * (o.w / 2 - 0.15), 0.04, 0); B(g, 0.12, 0.04, o.d - 0.12, 0.01, wood(o.wood || "oak"), s * (o.w / 2 - 0.15), 0, 0); }
  return g;
}
function diningChair(o) {
  const g = new THREE.Group(), wd = wood(o.wood || "oak"), f = fabric(o.color || "#D8CFC0");
  legs(g, 0.42, 0.44, 0.44, 0.03, wd, 0.016);
  B(g, 0.46, 0.06, 0.46, 0.03, f, 0, 0.44, 0);
  const back = B(g, 0.42, 0.34, 0.04, 0.02, wd, 0, 0.52, -0.21); back.rotation.x = -0.1;
  return g;
}
function barStool(o) { const g = new THREE.Group(); C(g, 0.18, 0.17, 0.06, fabric(o.color || "#45464C"), 0, 0.68, 0, 24); C(g, 0.02, 0.02, 0.68, metal("#1B1B1F"), 0, 0, 0, 8); C(g, 0.2, 0.2, 0.02, metal("#1B1B1F"), 0, 0, 0); const r = mesh(new THREE.TorusGeometry(0.15, 0.008, 6, 24), metal("#1B1B1F"), 0, 0.28, 0); r.rotation.x = Math.PI / 2; g.add(r); return g; }
// cloth helpers: soft folds that run where cloth really folds, never a flat sheet
const fold1 = (t, s) => Math.sin(t * 3.1 + s) * 0.5 + Math.sin(t * 7.3 + s * 2.1) * 0.3 + Math.sin(t * 15.7 + s * 0.7) * 0.2;
// a comforter lying over a bed: quilted top, soft shoulders, sides and foot that hang in folds with an uneven hem
function duvet(w, len, top, drop, foot, seed = 1) {
  const nx = 84, nz = Math.max(10, Math.round(len * 34)) + (foot ? 14 : 0), half = w / 2 + 0.03, side = drop, R = 0.07, W = half * 2 + side * 2, L = len + (foot ? drop : 0);
  const P = [], U = [], I = [];
  const bend = (s, lim) => { const o = s - (lim - R); if (o <= 0) return [s, 0]; const a = Math.min(Math.PI / 2, o / R), r = Math.max(0, o - (R * Math.PI) / 2); return [lim - R + Math.sin(a) * R, (1 - Math.cos(a)) * R + r]; };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const u = (i / nx - 0.5) * W, v = (j / nz) * L, sg = Math.sign(u) || 1, [ax, dx] = bend(Math.abs(u), half), [bz, dz] = foot ? bend(v, len + 0.05) : [v, 0];
    const hang = Math.max(dx, dz), hx = Math.min(1, dx / 0.22), hz = Math.min(1, dz / 0.22);
    let x = sg * ax, y = top - hang, z = bz;
    const flat = (1 - hx) * (1 - hz);
    y += flat * (0.014 * fold1(u * 1.7 + v * 1.1, seed) + 0.009 * fold1(v * 2.6 - u * 1.3, seed + 2) + 0.012 * Math.cos((u / half) * 1.4));
    x += sg * hx * (0.03 * fold1(v * 3.4, seed + sg) + 0.03 + 0.02 * hx); z += hz * (0.03 * fold1(u * 3.6, seed + 4) + 0.03);
    y += Math.max(hx, hz) * 0.022 * fold1((hx > hz ? v : u) * 1.3, seed + 6);
    P.push(x, Math.max(0.12, y), z); U.push(u, v);
  }
  const N = nx + 1; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * N + i; I.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// a real pillow: full in the middle, thin seams, pinched corners, creases running in from them
export function pillow(w, d, h, seed) {
  const n = 26, P = [], U = [], I = [];
  for (const s of [1, -1]) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 - 1, b = (j / n) * 2 - 1, ea = 1 - Math.abs(a) ** 2.6, eb = 1 - Math.abs(b) ** 2.6, fat = Math.max(0, ea * eb) ** 0.42, c = Math.abs(a * b);
    const pull = 1 - 0.07 * (1 - a * a) * b * b - 0.07 * (1 - b * b) * a * a;
    const cr = 0.007 * Math.sin((a * 5 + b * 3) * 2 + seed) * (1 - fat * 0.6) + 0.006 * fold1(a * 1.6 - b * 1.1, seed) * fat;
    P.push((a * w * pull) / 2, s * (fat * h) / 2 + (fat > 0 ? cr * Math.min(1, fat * 3) : 0) - (s > 0 ? 0.02 * (1 - c) * Math.exp(-(a * a + b * b) * 3) : 0), (b * d * pull) / 2); U.push((a * w) / 2, (b * d) / 2);
  }
  const N = n + 1; for (const q of [0, N * N]) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = q + j * N + i; q ? I.push(a, a + 1, a + N, a + 1, a + N + 1, a + N) : I.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// A made bed, the way a showroom makes it: a deep headboard, plump pillows standing against it with the sleeping
// pillows lying in front, the sheet showing at the head, and a thick comforter that covers the rest, hangs down both
// sides and the foot past the mattress, with its top turned back in a soft roll.
function bed(o) {
  const g = new THREE.Group(), q = o.opt || {}, wd = wood(o.wood || "oak"), f = fabric(o.color || "#8C9198"), frame = q.head === "wood" || q.head === "slats" ? wd : fabric(o.head || "#5D5F66"), sheet = fabric(o.sheet || "#ECE6D8"); tag("pillows"); const white = fabric("#F7F5F2");
  const w = o.w, d = o.d, top = Math.max(0.95, o.h), HW = w + 0.14, HH = top - 0.08, hz = -d / 2 + 0.05;
  legs(g, w, d, 0.1, 0.07, wd, 0.015);
  // the frame, and the headboard in the style that was chosen
  B(g, w + 0.08, 0.2, d, 0.025, frame, 0, 0.1, 0);
  if (q.head === "channel") { const n = Math.max(5, Math.round(HW / 0.17)); for (let i = 0; i < n; i++) S(g, HW / n - 0.004, HH, 0.12, 0.045, 0.02, frame, -HW / 2 + (i + 0.5) * (HW / n), 0.08, hz); }
  else if (q.head === "wood") B(g, HW, HH, 0.05, 0.012, wd, 0, 0.08, hz);
  else if (q.head === "slats") { for (const s of [-1, 1]) B(g, 0.06, HH, 0.05, 0.01, wd, s * (HW / 2 - 0.03), 0.08, hz); for (const y of [0.42, HH + 0.02]) B(g, HW - 0.12, 0.06, 0.04, 0.008, wd, 0, y, hz); const n = Math.max(5, Math.round(HW / 0.12)); for (let i = 1; i < n; i++) B(g, 0.03, HH - 0.42, 0.02, 0.005, wd, -HW / 2 + (i * HW) / n, 0.45, hz); }
  else if (q.head !== "none") S(g, HW, HH, 0.1, 0.04, 0.02, frame, 0, 0.08, hz);
  // mattress with its sheet
  S(g, w - 0.02, 0.24, d - 0.14, 0.06, 0.015, sheet, 0, 0.3, 0.05);
  const mTop = 0.54, z0 = -d / 2 + Math.min(0.82, d * 0.38);
  if (q.bedding === "tucked") { // pulled tight over the mattress and tucked in all round
    S(g, w, 0.25, d / 2 - z0 - 0.03, 0.06, 0.018, f, 0, 0.305, (z0 + d / 2 - 0.03) / 2); B(g, w + 0.006, 0.05, 0.26, 0.022, sheet, 0, mTop - 0.02, z0 + 0.1);
  } else {
    g.add(mesh(duvet(w, d / 2 - z0, mTop + 0.05, 0.36, 0.1), f, 0, 0, z0));
    g.add(mesh(duvet(w + 0.02, 0.3, mTop + 0.085, 0.3, 0, 7), sheet, 0, 0, z0 - 0.02));
  }
  if (q.throw) { tag("throw"); const th = fabric("#B98A6A"); g.add(mesh(duvet(w + 0.03, 0.55, mTop + (q.bedding === "tucked" ? 0.05 : 0.105), 0.34, 0, 3), th, 0, 0, d / 2 - 0.78)); }
  const n = w > 1.3 ? 2 : 1, pw = Math.min(0.74, w / n - 0.05);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n);
    const back = mesh(pillow(pw, 0.5, 0.2, i + 1), white, x, mTop + 0.21, -d / 2 + 0.2); back.rotation.x = 1.12; g.add(back);
    const lie = mesh(pillow(pw - 0.06, 0.44, 0.19, i + 5), i % 2 ? sheet : white, x + (i ? -0.02 : 0.02), mTop + 0.07, -d / 2 + 0.52); lie.rotation.set(0.22, i ? 0.05 : -0.04, 0); g.add(lie);
  }
  return g;
}
function nightstand(o) {
  // two framed drawers with bar handles on slim legs, a top that overhangs, and a lamp with a turned base and a linen shade
  const g = new THREE.Group(), wd = wood(o.wood || "walnut"), z = o.d / 2, h = o.h || 0.54, y0 = 0.13, bh = h - y0 - 0.022;
  legs(g, o.w - 0.03, o.d - 0.03, y0, 0.035, metal("#1B1B1F"), 0.009); B(g, o.w - 0.012, bh, o.d - 0.02, 0.004, wd, 0, y0, -0.01); B(g, o.w + 0.012, 0.022, o.d + 0.01, 0.006, wd, 0, h - 0.022, 0);
  for (let i = 0; i < 2; i++) front(g, o.w - 0.024, bh / 2 - 0.006, wd, 0, y0 + 0.004 + i * (bh / 2), z - 0.014, { handle: "h", frame: 0.028 });
  const lx = o.w * 0.16, lz = -o.d * 0.12, base = [[0, 0], [0.055, 0], [0.058, 0.008], [0.03, 0.02], [0.022, 0.05], [0.05, 0.1], [0.055, 0.14], [0.035, 0.19], [0.012, 0.215], [0.01, 0.24], [0, 0.24]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(mesh(new THREE.LatheGeometry(base, 40), solid("#C9B79C", { rough: 0.35, clear: 0.6 }), lx, h, lz));
  const lamp = mesh(new THREE.CylinderGeometry(0.085, 0.12, 0.17, 48, 1, true), solid("#F3EBDD", { rough: 0.9, emissive: "#FFD9A0", emissiveIntensity: 0, side: THREE.DoubleSide }).clone(), lx, h + 0.31, lz); lamp.name = "glow"; g.add(lamp);
  return g;
}
function wardrobe(o) {
  // a plinth, tall framed doors with bar handles over two drawers, and a slim cornice on top
  const g = new THREE.Group(), wd = wood(o.wood || "white"), hm = o.metal ? metal(o.metal, 0.35) : brass(), z = o.d / 2;
  B(g, o.w - 0.04, 0.07, o.d - 0.07, 0.004, wd, 0, 0, -0.02); B(g, o.w, o.h - 0.11, o.d - 0.02, 0.005, wd, 0, 0.07, -0.01); B(g, o.w + 0.03, 0.035, o.d + 0.03, 0.01, wd, 0, o.h - 0.035, 0.005);
  const n = Math.max(2, Math.round(o.w / 0.48)), dw = o.w / n, y0 = 0.08, dr = 0.4, dh = o.h - 0.125 - y0 - dr;
  for (let i = 0; i < n; i++) front(g, dw - 0.005, dh, wd, -o.w / 2 + (i + 0.5) * dw, y0 + dr, z, { side: i % 2 ? -1 : 1, hm, frame: 0.065, handle: "mid" });
  const m = Math.max(1, Math.round(o.w / 0.95)), rw = o.w / m; for (let i = 0; i < m; i++) for (let k = 0; k < 2; k++) front(g, rw - 0.005, dr / 2 - 0.005, wd, -o.w / 2 + (i + 0.5) * rw, y0 + k * (dr / 2), z, { handle: "h", hm, frame: 0.045 });
  return g;
}
function dresser(o) {
  // a chest of drawers: a top that overhangs, drawer fronts with a shadow gap between them and two knobs each
  const g = new THREE.Group(), wd = wood(o.wood || "walnut"), fr = wood(o.wood || "walnut", "#d3cabe"), kn = metal("#2A2622", 0.4);
  legs(g, o.w, o.d, 0.1, 0.05, wd, 0.012);
  B(g, o.w, o.h - 0.13, o.d, 0.01, wd, 0, 0.1, 0); B(g, o.w + 0.03, 0.03, o.d + 0.02, 0.008, wd, 0, o.h - 0.03, 0.005);
  const rows = o.h > 1 ? 4 : 3, rh = (o.h - 0.17) / rows, z = o.d / 2;
  for (let i = 0; i < rows; i++) {
    const cols = i === rows - 1 && o.w > 0.9 ? 2 : 1, cw = (o.w - 0.03) / cols;
    for (let c = 0; c < cols; c++) {
      const x = -o.w / 2 + 0.015 + (c + 0.5) * cw, y = 0.115 + i * rh;
      B(g, cw - 0.012, rh - 0.014, 0.018, 0.004, fr, x, y, z + 0.008);
      for (const sx of cw > 0.5 ? [-1, 1] : [0]) { const k = mesh(new THREE.SphereGeometry(0.014, 12, 8), kn, x + sx * cw * 0.27, y + rh / 2, z + 0.03); g.add(k); }
    }
  }
  return g;
}
function desk(o) { const g = new THREE.Group(); B(g, o.w, 0.04, o.d, 0.01, wood(o.wood || "oak"), 0, 0.72, 0); for (const s of [-1, 1]) { B(g, 0.04, 0.72, 0.04, 0.005, metal("#1B1B1F"), s * (o.w / 2 - 0.04), 0, o.d / 2 - 0.05); B(g, 0.04, 0.72, 0.04, 0.005, metal("#1B1B1F"), s * (o.w / 2 - 0.04), 0, -o.d / 2 + 0.05); } B(g, 0.55, 0.32, 0.02, 0.008, solid("#0B0B0E", { rough: 0.3 }), 0, 0.84, -o.d / 2 + 0.12); C(g, 0.02, 0.04, 0.12, metal("#1B1B1F"), 0, 0.76, -o.d / 2 + 0.12, 8); return g; }
function officeChair(o) { const g = new THREE.Group(), f = fabric(o.color || "#45464C"); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const l = B(g, 0.03, 0.03, 0.3, 0.01, metal("#1B1B1F"), Math.sin(a) * 0.15, 0.04, Math.cos(a) * 0.15); l.rotation.y = a; } C(g, 0.02, 0.025, 0.4, chrome(), 0, 0.06, 0, 10); B(g, 0.5, 0.08, 0.48, 0.03, f, 0, 0.46, 0); const b = B(g, 0.46, 0.5, 0.05, 0.03, f, 0, 0.58, -0.24); b.rotation.x = -0.12; return g; }
function bookshelf(o) {
  const g = new THREE.Group(), wd = wood(o.wood || "oak");
  for (const s of [-1, 1]) B(g, 0.025, o.h, o.d, 0.005, wd, s * (o.w / 2 - 0.0125), 0, 0);
  const n = 5; for (let i = 0; i <= n; i++) B(g, o.w, 0.025, o.d, 0.005, wd, 0, i * (o.h - 0.025) / n, 0);
  // the same books every time for the same shelf (seeded by its id), as simple blocks
  let seed = [...String(o.id || "shelf")].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 7;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const cols = ["#7A3B3B", "#3E5A7A", "#D8CFC0", "#4D6B4F", "#C9A040", "#2F2F35"].map((c) => solid(c, { rough: 0.7 }));
  for (let i = 0; i < n; i++) {
    let x = -o.w / 2 + 0.04;
    while (x < o.w / 2 - 0.08) {
      const bw = 0.025 + rnd() * 0.03, bh = 0.18 + rnd() * 0.1;
      g.add(mesh(new THREE.BoxGeometry(bw, bh, o.d - 0.06), cols[(rnd() * cols.length) | 0], x + bw / 2, i * (o.h - 0.025) / n + 0.025 + bh / 2, 0));
      x += bw + 0.003; if (rnd() < 0.08) x += 0.12;
    }
  }
  return g;
}
function plant(o) {
  const g = new THREE.Group(), s = o.h / 1.2;
  C(g, 0.2 * s, 0.15 * s, 0.38 * s, solid(o.pot || "#D8CFC2", { rough: 0.75 }), 0, 0, 0, 24);
  C(g, 0.19 * s, 0.19 * s, 0.01, solid("#3B2A1E", { rough: 1 }), 0, 0.37 * s, 0, 24);
  const leaf = solid("#3E7A44", { rough: 0.55, side: THREE.DoubleSide }), dark = solid("#2C5E35", { rough: 0.55, side: THREE.DoubleSide });
  const lg = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI, 0, Math.PI); lg.scale(0.07, 0.003, 0.17);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996, up = 0.4 + (i / 26) * 0.75, r = 0.05 + Math.sin(i * 1.7) * 0.03;
    const stem = C(g, 0.004, 0.004, up * s - 0.35 * s, solid("#4F6B3A"), Math.cos(a) * r * s, 0.37 * s, Math.sin(a) * r * s, 5);
    stem.rotation.z = Math.cos(a) * 0.25; stem.rotation.x = -Math.sin(a) * 0.25;
    const l = mesh(lg, i % 3 ? leaf : dark, Math.cos(a) * (r + 0.12) * s, up * s, Math.sin(a) * (r + 0.12) * s);
    l.rotation.y = -a + Math.PI / 2; l.rotation.x = 0.6 + (i % 4) * 0.12; l.scale.setScalar(s * (0.8 + (i % 5) * 0.08));
    g.add(l);
  }
  return g;
}
function tree(o) { const g = new THREE.Group(); C(g, 0.08, 0.12, 1.4, wood("#5A4030"), 0, 0, 0, 10); const leaf = solid("#3F6E37", { rough: 0.8 }); for (let i = 0; i < 7; i++) { const a = i * 0.9, r = i ? 0.55 : 0; const m = mesh(new THREE.IcosahedronGeometry(0.7 - (i ? 0.2 : 0), 1), leaf, Math.cos(a) * r, 1.9 + (i % 3) * 0.25, Math.sin(a) * r); g.add(m); } return g; }
// a framed cabinet front (a sunk panel in a slim frame) with a bar handle on two little posts
function front(g, w, h, mat, x, y, z, { handle = "v", side = 1, hm = null, frame = 0.055 } = {}) {
  const q = cur?.it.opt || {}; if (q.grip === "none") handle = null; if (!hm) { tag("handles"); hm = brass(); }
  B(g, w, h, 0.014, 0.002, mat, x, y, z);
  if (q.front === "fluted" && w > 0.1) { const n = Math.max(3, Math.round(w / 0.04)); for (let i = 0; i < n; i++) B(g, w / n - 0.008, h, 0.01, 0.004, mat, x - w / 2 + (i + 0.5) * (w / n), y, z + 0.01); }
  else if (q.front !== "flat" && w > 0.2 && h > 0.2) {
    for (const s of [-1, 1]) B(g, frame, h, 0.008, 0.002, mat, x + s * (w / 2 - frame / 2), y, z + 0.01);
    for (const yy of [y, y + h - frame]) B(g, w - frame * 2, frame, 0.008, 0.002, mat, x, yy, z + 0.01);
  }
  if (!handle) return;
  const L = handle === "h" ? Math.min(0.22, w * 0.45) : Math.min(0.2, h * 0.4), hx = handle === "h" ? x : x + side * (w / 2 - frame / 2), hy = handle === "h" ? y + h - (h > 0.2 ? frame / 2 : h / 2) : handle === "low" ? y + 0.06 + L / 2 : handle === "mid" ? y + h * 0.42 : y + h - 0.06 - L / 2;
  const bar = mesh(new THREE.CylinderGeometry(0.006, 0.006, L, 10), hm, hx, hy, z + 0.044); if (handle === "h") bar.rotation.z = Math.PI / 2; g.add(bar);
  for (const s of [-1, 1]) { const p = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.034, 8), hm, hx + (handle === "h" ? s * L * 0.36 : 0), hy + (handle === "h" ? 0 : s * L * 0.36), z + 0.027); p.rotation.x = Math.PI / 2; g.add(p); }
}
// a swan-neck kitchen tap with its lever
function swanTap(g, x, y, z, m = chrome()) {
  C(g, 0.024, 0.026, 0.02, m, x, y, z, 20); const stem = C(g, 0.012, 0.014, 0.25, m, x, y + 0.02, z, 14); stem.name = "tap";
  const arc = mesh(new THREE.TorusGeometry(0.085, 0.011, 12, 28, Math.PI), m, x, y + 0.27, z + 0.085); arc.rotation.y = Math.PI / 2; g.add(arc);
  C(g, 0.013, 0.011, 0.07, m, x, y + 0.2, z + 0.17, 14); const lv = B(g, 0.07, 0.01, 0.014, 0.004, m, x + 0.045, y + 0.07, z); lv.rotation.z = 0.35;
}
// a glass hob: four rings, a thin steel edge and its touch marks
function hobGlass(g, x, y, z, w = 0.58, d = 0.5) {
  B(g, w + 0.008, 0.006, d + 0.008, 0.003, metal("#8C9098", 0.3), x, y, z); B(g, w, 0.009, d, 0.003, solid("#0B0B0E", { rough: 0.08, clear: 1 }), x, y, z);
  const ink = solid("#5E6068", { rough: 0.4 });
  for (const [dx, dz, r] of [[-0.15, -0.11, 0.09], [0.15, -0.11, 0.075], [-0.15, 0.1, 0.075], [0.15, 0.1, 0.09]]) for (const k of [1, 0.55]) { const ring = mesh(new THREE.RingGeometry(r * k - 0.0025, r * k, 40), ink, x + dx * (w / 0.58), y + 0.0098, z + dz); ring.rotation.x = -Math.PI / 2; ring.castShadow = false; g.add(ring); }
  for (let i = 0; i < 5; i++) B(g, 0.012, 0.0006, 0.012, 0.0002, ink, x - 0.06 + i * 0.03, y + 0.0092, z + d / 2 - 0.03);
}
function kitchenBase(o) {
  const g = new THREE.Group(), cab = solid(o.color || "#3D4A5C", { rough: 0.42, clear: 0.25 }), top = marbleTop(), sinkM = steel("#CDD0D5", false), z = o.d / 2;
  B(g, o.w - 0.02, 0.1, o.d - 0.1, 0.004, solid("#1B1B1F"), 0, 0, -0.04);
  const n = Math.max(1, Math.round(o.w / 0.6)), uw = o.w / n, full = (o.w > 1.6 && !o.noSink) || !!o.sinkOnly, sx = o.sinkOnly ? 0 : o.w / 4, hx = -o.w / 4;
  // the carcass stops below the bowl of the sink; the sides, back and fronts go all the way up
  B(g, o.w, 0.56, o.d - 0.03, 0.004, cab, 0, 0.1, -0.015); for (const s of [-1, 1]) B(g, 0.018, 0.78, o.d - 0.03, 0.002, cab, s * (o.w / 2 - 0.009), 0.1, -0.015); B(g, o.w, 0.3, 0.018, 0.002, cab, 0, 0.58, -z + 0.01); B(g, o.w - 0.02, 0.05, 0.02, 0.002, cab, 0, 0.825, z - 0.05);
  for (let i = 0; i < n; i++) {
    const x = -o.w / 2 + (i + 0.5) * uw, w = uw - 0.005;
    if (i % 3 === 0 && n > 1) { let y = 0.105; for (const h of [0.3, 0.27, 0.185]) { front(g, w, h - 0.004, cab, x, y, z - 0.012, { handle: "h" }); y += h; } }
    else if (uw > 0.5) for (const s of [-1, 1]) front(g, w / 2 - 0.002, 0.751, cab, x + s * uw / 4, 0.105, z - 0.012, { side: -s });
    else front(g, w, 0.751, cab, x, 0.105, z - 0.012, { side: i % 2 ? -1 : 1 });
  }
  // the worktop, cut out round the sink
  const T = 0.03, ty = 0.88, W = o.w + 0.02, D = o.d + 0.03;
  if (full) {
    const bw = Math.min(0.5, o.w - 0.1), bd = 0.38, bz = 0.02, x0 = -W / 2, x1 = W / 2, z0 = -D / 2 + 0.005, z1 = D / 2 + 0.005;
    B(g, sx - bw / 2 - x0, T, D, 0.004, top, (x0 + sx - bw / 2) / 2, ty, 0.005); B(g, x1 - sx - bw / 2, T, D, 0.004, top, (x1 + sx + bw / 2) / 2, ty, 0.005);
    B(g, bw + 0.004, T, bz - bd / 2 - z0, 0.003, top, sx, ty, (z0 + bz - bd / 2) / 2); B(g, bw + 0.004, T, z1 - bz - bd / 2, 0.003, top, sx, ty, (z1 + bz + bd / 2) / 2);
    B(g, bw, 0.008, bd, 0.003, sinkM, sx, 0.7, bz); for (const s of [-1, 1]) { B(g, 0.008, 0.18, bd, 0.003, sinkM, sx + s * bw / 2, 0.7, bz); B(g, bw, 0.18, 0.008, 0.003, sinkM, sx, 0.7, bz + s * bd / 2); }
    C(g, 0.035, 0.035, 0.004, chrome(), sx, 0.708, bz, 24); swanTap(g, sx, ty + T, -0.215 * (o.d / 0.6)); if (!o.sinkOnly) hobGlass(g, hx, ty + T, 0.01);
  } else B(g, W, T, D, 0.004, top, 0, ty, 0.005);
  if (!o.noWall) {
    // tiles between the worktop and the wall cabinets, a lit underside, framed doors and an extractor over the hob
    B(g, o.w, 0.59, 0.01, 0.002, tileWall(), 0, 0.91, -z + 0.006);
    const wm = solid(o.color2 || "#EDEAE4", { rough: 0.4, clear: 0.25 }), uz = -z + 0.165, m = Math.max(1, Math.round(o.w / 0.5)), dw = o.w / m;
    B(g, o.w, 0.7, 0.33, 0.004, wm, 0, 1.5, uz); for (let i = 0; i < m; i++) front(g, dw - 0.005, 0.692, wm, -o.w / 2 + (i + 0.5) * dw, 1.504, uz + 0.172, { handle: "low", side: i % 2 ? -1 : 1 });
    B(g, o.w + 0.03, 0.03, 0.37, 0.008, wm, 0, 2.2, uz + 0.015);
    if (full) { B(g, 0.58, 0.022, 0.4, 0.004, sinkM, hx, 1.476, uz + 0.04); B(g, 0.46, 0.004, 0.22, 0.001, solid("#4A4D54", { rough: 0.5, metal: 0.6 }), hx, 1.473, uz + 0.02); }
    const strip = B(g, o.w - 0.04, 0.01, 0.02, 0.003, solid("#FFF3DC", { emissive: "#FFD9A0", emissiveIntensity: 0 }), 0, 1.488, -z + 0.05); strip.material = strip.material.clone(); strip.name = "glow";
  }
  return g;
}
const marbleTop = () => stoneTop();
function island(o) {
  // stone that folds down both ends, drawers on the cook's side and a fluted wood front where the stools stand
  const g = new THREE.Group(), cab = solid(o.color || "#3D4A5C", { rough: 0.42, clear: 0.25 }), wd = wood(o.wood || "walnut"), top = marbleTop(), W = o.w + 0.04, D = o.d + 0.04, bd = o.d - 0.26, bz = -0.1;
  B(g, W, 0.04, D, 0.005, top, 0, 0.88, 0); for (const s of [-1, 1]) B(g, 0.04, 0.88, D, 0.005, top, s * (W / 2 - 0.02), 0, 0);
  B(g, o.w - 0.06, 0.08, bd - 0.06, 0.003, solid("#1B1B1F"), 0, 0, bz); B(g, o.w - 0.05, 0.79, bd, 0.004, cab, 0, 0.085, bz);
  const n = Math.max(2, Math.round((o.w - 0.05) / 0.6)), uw = (o.w - 0.05) / n, zb = bz - bd / 2 - 0.008, back = new THREE.Group(); back.rotation.y = Math.PI; back.position.z = zb; g.add(back);
  for (let i = 0; i < n; i++) { let y = 0.09; for (const h of [0.32, 0.27, 0.185]) { front(back, uw - 0.005, h - 0.004, cab, -(o.w - 0.05) / 2 + (i + 0.5) * uw, y, 0, { handle: "h" }); y += h; } }
  const k = Math.round((o.w - 0.06) / 0.035); for (let i = 0; i < k; i++) B(g, 0.024, 0.785, 0.018, 0.006, wd, -(o.w - 0.06) / 2 + (i + 0.5) * ((o.w - 0.06) / k), 0.088, bz + bd / 2 + 0.008);
  return g;
}
function fridge(o) {
  // two tall doors over two drawers, dark seams between them, long bar handles and a water dispenser
  const g = new THREE.Group(), st = steel("#A6A9AF"), side = solid("#8B8E94", { rough: 0.4, metal: 0.5 }), dark = solid("#1B1B1F", { rough: 0.5 }), hm = metal("#D5D8DC", 0.2), z = o.d / 2, up = o.h * 0.4;
  B(g, o.w, o.h - 0.03, o.d - 0.07, 0.006, side, 0, 0.03, -0.035); B(g, o.w - 0.02, 0.06, o.d - 0.1, 0.003, dark, 0, 0, -0.03); B(g, o.w - 0.012, o.h - 0.1, 0.012, 0.002, dark, 0, 0.07, z - 0.066);
  for (const s of [-1, 1]) { B(g, o.w / 2 - 0.004, o.h - up - 0.012, 0.055, 0.012, st, s * o.w / 4, up + 0.006, z - 0.032); const h = mesh(new THREE.CylinderGeometry(0.009, 0.009, o.h * 0.42, 14), hm, s * 0.045, up + (o.h - up) * 0.48, z + 0.035); g.add(h); for (const q of [-1, 1]) B(g, 0.012, 0.014, 0.036, 0.004, hm, s * 0.045, up + (o.h - up) * 0.48 + q * o.h * 0.19, z + 0.014); B(g, 0.05, 0.016, 0.05, 0.004, dark, s * (o.w / 2 - 0.05), o.h - 0.006, z - 0.05); }
  const dh = (up - 0.075) / 2; for (let i = 0; i < 2; i++) { const y = 0.07 + i * (dh + 0.004); B(g, o.w - 0.004, dh, 0.055, 0.012, st, 0, y, z - 0.032); const h = mesh(new THREE.CylinderGeometry(0.009, 0.009, o.w * 0.72, 14), hm, 0, y + dh - 0.05, z + 0.035); h.rotation.z = Math.PI / 2; g.add(h); for (const q of [-1, 1]) B(g, 0.014, 0.012, 0.036, 0.004, hm, q * o.w * 0.32, y + dh - 0.056, z + 0.014); }
  const wx = -o.w / 4 - 0.01, wy = up + (o.h - up) * 0.36; B(g, 0.17, 0.3, 0.008, 0.004, solid("#26282E", { rough: 0.15, clear: 0.8 }), wx, wy, z - 0.004); B(g, 0.13, 0.15, 0.004, 0.002, solid("#0E0F12", { rough: 0.6 }), wx, wy + 0.02, z + 0.001); B(g, 0.11, 0.008, 0.02, 0.002, hm, wx, wy + 0.018, z + 0.006); B(g, 0.03, 0.03, 0.014, 0.003, hm, wx, wy + 0.15, z + 0.004);
  return g;
}
function washer(o) {
  const g = new THREE.Group(), b = solid(o.color || "#F4F4F2", { rough: 0.3, clear: 0.5 }), dark = solid("#22252C", { rough: 0.12, clear: 0.9 }), ch = chrome();
  for (const x of [-1, 1]) for (const z of [-1, 1]) C(g, 0.02, 0.024, 0.02, solid("#1B1B1F"), x * 0.25, 0, z * 0.24, 12);
  B(g, 0.6, 0.83, 0.57, 0.012, b, 0, 0.02, -0.01); B(g, 0.596, 0.125, 0.012, 0.004, b, 0, 0.72, 0.279); B(g, 0.592, 0.006, 0.006, 0.001, solid("#8E9096"), 0, 0.712, 0.277); B(g, 0.12, 0.006, 0.006, 0.001, solid("#8E9096"), 0.2, 0.118, 0.277);
  B(g, 0.17, 0.085, 0.01, 0.006, b, -0.2, 0.74, 0.287); B(g, 0.15, 0.05, 0.006, 0.003, dark, 0.19, 0.757, 0.286);
  const dial = C(g, 0.032, 0.034, 0.02, ch, 0, 0.782, 0.29, 32); dial.rotation.x = Math.PI / 2;
  const at = (geo, m, z) => { const q = mesh(geo, m, 0, 0.41, z); g.add(q); return q; };
  at(new THREE.TorusGeometry(0.192, 0.026, 16, 56), ch, 0.285); at(new THREE.TorusGeometry(0.158, 0.014, 12, 48), solid("#2B2E35", { rough: 0.5 }), 0.297);
  const bowl = at(new THREE.SphereGeometry(0.152, 36, 12, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0.276); bowl.rotation.x = Math.PI / 2; bowl.scale.y = 0.28;
  // the wash behind the glass (it tumbles while the machine runs)
  { const d = new THREE.Group(); d.name = "spin"; d.position.set(0, 0.41, 0.3); g.add(d); for (let i = 0; i < 5; i++) { const q = mesh(new THREE.SphereGeometry(0.045, 14, 10), M.solid(["#7E93B8", "#C7A2A2", "#D9D2C0", "#8FA08A", "#E9E4DA"][i], { rough: 0.9 }), Math.cos(i * 1.257) * 0.085, Math.sin(i * 1.257) * 0.085, 0.012); q.scale.set(1.1, 0.75, 0.25); q.rotation.z = i * 1.257 + 0.6; d.add(q); } }
  B(g, 0.02, 0.09, 0.016, 0.005, ch, 0.196, 0.365, 0.312); return g;
}
function bathtub(o) {
  const g = new THREE.Group(), w = o.w, d = o.d;
  const shape = new THREE.Shape(); const r = 0.25;
  shape.moveTo(-w / 2 + r, -d / 2); shape.lineTo(w / 2 - r, -d / 2); shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r); shape.lineTo(w / 2, d / 2 - r); shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2); shape.lineTo(-w / 2 + r, d / 2); shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r); shape.lineTo(-w / 2, -d / 2 + r); shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  const hole = new THREE.Path(); const iw = w - 0.16, id = d - 0.16, ir = 0.2;
  hole.moveTo(-iw / 2 + ir, -id / 2); hole.lineTo(iw / 2 - ir, -id / 2); hole.quadraticCurveTo(iw / 2, -id / 2, iw / 2, -id / 2 + ir); hole.lineTo(iw / 2, id / 2 - ir); hole.quadraticCurveTo(iw / 2, id / 2, iw / 2 - ir, id / 2); hole.lineTo(-iw / 2 + ir, id / 2); hole.quadraticCurveTo(-iw / 2, id / 2, -iw / 2, id / 2 - ir); hole.lineTo(-iw / 2, -id / 2 + ir); hole.quadraticCurveTo(-iw / 2, -id / 2, -iw / 2 + ir, -id / 2);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: o.h, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3 }); geo.rotateX(-Math.PI / 2);
  g.add(mesh(geo, porcelain(), 0, 0, 0));
  B(g, iw, 0.02, id, 0.08, porcelain(), 0, 0.08, 0);
  const water = mesh(new THREE.PlaneGeometry(iw - 0.02, id - 0.02), solid("#BFD9E6", { rough: 0.02, transmission: 0.6, opacity: 0.6 }), 0, o.h * 0.65, 0); water.rotation.x = -Math.PI / 2; water.name = "water"; water.visible = false; g.add(water);
  // a deck mixer with two levers and a spout over the water, the drain and the overflow
  const ch = chrome(); C(g, 0.016, 0.02, 0.1, ch, 0, o.h, -d / 2 + 0.045, 14);
  const sp = mesh(new THREE.TorusGeometry(0.055, 0.011, 10, 18, Math.PI), ch, 0, o.h + 0.1, -d / 2 + 0.1); sp.rotation.y = Math.PI / 2; g.add(sp);
  for (const sx of [-1, 1]) { C(g, 0.014, 0.016, 0.05, ch, sx * 0.09, o.h, -d / 2 + 0.045, 12); B(g, 0.05, 0.01, 0.014, 0.004, ch, sx * 0.105, o.h + 0.05, -d / 2 + 0.045); }
  C(g, 0.025, 0.025, 0.004, ch, w / 2 - 0.3, 0.1, 0, 16);
  const ov = C(g, 0.03, 0.03, 0.008, ch, w / 2 - 0.09, o.h * 0.72, 0, 16); ov.rotation.z = Math.PI / 2;
  return g;
}
function shower(o) {
  // a low tray with its drain, a glass panel in a slim black frame, a rain head on an arm, a hand shower on its hose
  const g = new THREE.Group(), p = porcelain(), gl = glass(), ch = chrome(), bl = metal("#1B1B1F", 0.35), z = o.d / 2, w = o.w, x = w / 2 - 0.24, zb = -z + 0.03, H = 2.0;
  B(g, w, 0.045, o.d, 0.012, p, 0, 0, 0); for (const s of [-1, 1]) { B(g, w, 0.02, 0.035, 0.006, p, 0, 0.04, s * (z - 0.0175)); B(g, 0.035, 0.02, o.d, 0.006, p, s * (w / 2 - 0.0175), 0.04, 0); } C(g, 0.05, 0.05, 0.004, ch, 0, 0.046, 0, 28);
  const fw = w * 0.56, fx = -w / 2 + fw / 2; g.add(mesh(new THREE.BoxGeometry(fw - 0.02, H - 0.08, 0.008), gl, fx, 0.06 + H / 2, z - 0.02));
  for (const s of [-1, 1]) B(g, 0.018, H - 0.05, 0.022, 0.003, bl, fx + s * (fw / 2 - 0.009), 0.06, z - 0.02); for (const y of [0.06, H]) B(g, fw, 0.018, 0.022, 0.003, bl, fx, y, z - 0.02); B(g, fw - 0.03, 0.01, 0.012, 0.002, bl, fx, 1.0, z - 0.02);
  const brace = B(g, 0.014, 0.014, o.d - 0.03, 0.003, bl, -w / 2 + fw - 0.01, H + 0.004, 0); brace.name = "";
  C(g, 0.011, 0.011, 1.15, ch, x, 0.98, zb, 14); const arm = mesh(new THREE.TorusGeometry(0.05, 0.011, 10, 14, Math.PI / 2), ch, x, 2.13, zb + 0.05); arm.rotation.y = Math.PI / 2; g.add(arm);
  const ar = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.2, 12), ch, x, 2.18, zb + 0.15); ar.rotation.x = Math.PI / 2; g.add(ar); C(g, 0.012, 0.012, 0.05, ch, x, 2.13, zb + 0.25, 12); C(g, 0.125, 0.12, 0.012, ch, x, 2.118, zb + 0.25, 44);
  const mix = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 18), ch, x, 1.0, zb + 0.03); mix.rotation.z = Math.PI / 2; g.add(mix); for (const s of [-1, 1]) { const k = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.045, 18), ch, x + s * 0.15, 1.0, zb + 0.03); k.rotation.z = Math.PI / 2; g.add(k); }
  const hs = C(g, 0.045, 0.03, 0.02, ch, x + 0.01, 1.56, zb + 0.085, 24); hs.rotation.x = 1.1; const hd = C(g, 0.011, 0.012, 0.16, ch, x + 0.01, 1.4, zb + 0.045, 12); hd.rotation.x = 0.25;
  const hose = new THREE.CatmullRomCurve3([[x + 0.01, 1.41, zb + 0.03], [x + 0.07, 1.05, zb + 0.08], [x + 0.13, 0.72, zb + 0.07], [x + 0.07, 0.62, zb + 0.05], [x, 0.98, zb + 0.03]].map((q) => new THREE.Vector3(...q))); g.add(mesh(new THREE.TubeGeometry(hose, 36, 0.007, 8), ch));
  return g;
}
function toilet(o) {
  // a close-coupled toilet: an oval bowl that narrows to its foot, a rim, a seat with its lid down, and a cistern
  const g = new THREE.Group(), p = porcelain(), seatM = solid("#FBFBFA", { rough: 0.25, clear: 0.6 }), V = (x, y) => new THREE.Vector2(x, y);
  const lathe = (pts, sx, sz, x, y, z, mat = p) => { const m = mesh(new THREE.LatheGeometry(pts, 40), mat, x, y, z); m.scale.set(sx, 1, sz); g.add(m); return m; };
  // the foot and the bowl (wider at the top, longer front to back)
  lathe([V(0, 0), V(0.115, 0), V(0.12, 0.02), V(0.1, 0.1), V(0.105, 0.2), V(0.15, 0.3), V(0.185, 0.37), V(0.19, 0.395), V(0.17, 0.4), V(0.15, 0.39), V(0.12, 0.3), V(0.05, 0.22), V(0, 0.21)], 1, 1.32, 0, 0, 0.07);
  // water in the bowl
  const wtr = mesh(new THREE.CircleGeometry(0.075, 28), solid("#CFE3EA", { rough: 0.05, clear: 1 }), 0, 0.235, 0.09); wtr.rotation.x = -Math.PI / 2; wtr.scale.set(1, 1.3, 1); g.add(wtr);
  // the seat (a ring) and the closed lid over it
  const seat = mesh(new THREE.TorusGeometry(0.15, 0.028, 12, 44), seatM, 0, 0.412, 0.07); seat.rotation.x = Math.PI / 2; seat.scale.set(1.12, 1.42, 0.45); g.add(seat);
  lathe([V(0, 0.018), V(0.12, 0.018), V(0.17, 0.012), V(0.182, 0.004), V(0.18, 0), V(0, 0)], 1.02, 1.3, 0, 0.428, 0.07, seatM);
  // hinges, and the block that joins bowl and cistern
  for (const sx of [-1, 1]) C(g, 0.012, 0.012, 0.03, chrome(), sx * 0.075, 0.415, -0.165, 12);
  B(g, 0.3, 0.4, 0.14, 0.05, p, 0, 0, -0.2);
  // the cistern, a little wider at the top, with its lid and the flush button
  B(g, 0.37, 0.36, 0.17, 0.035, p, 0, 0.4, -0.235);
  B(g, 0.39, 0.035, 0.19, 0.016, p, 0, 0.755, -0.235);
  C(g, 0.026, 0.026, 0.008, chrome(), 0, 0.79, -0.235, 24); C(g, 0.011, 0.011, 0.004, chrome(), -0.008, 0.798, -0.235, 16);
  // the two floor fixings
  for (const sx of [-1, 1]) C(g, 0.009, 0.009, 0.012, chrome(), sx * 0.1, 0.03, 0.02, 10).rotation.z = Math.PI / 2;
  return g;
}
function basin(o) {
  // a vanity: cabinet with two doors and bar handles on a recessed plinth, a stone top, a sunk oval bowl with its
  // drain, a mixer tap with a curved spout, and a mirror above
  const g = new THREE.Group(), wd = wood(o.wood || "walnut"), ch = chrome(), p = porcelain(), z = o.d / 2;
  B(g, o.w - 0.06, 0.1, o.d - 0.08, 0.004, solid("#2B2B2E", { rough: 0.6 }), 0, 0, -0.02); B(g, o.w, 0.68, o.d, 0.008, wd, 0, 0.1, 0);
  for (const sx of [-1, 1]) front(g, o.w / 2 - 0.006, 0.655, wd, sx * o.w / 4, 0.112, z + 0.008, { side: -sx, hm: ch });
  B(g, o.w + 0.02, 0.03, o.d + 0.02, 0.008, marbleTop(), 0, 0.78, 0.005);
  const bowl = mesh(new THREE.LatheGeometry([[0.0, 0.0], [0.02, 0.0], [0.12, 0.02], [0.17, 0.07], [0.185, 0.1], [0.2, 0.105], [0.2, 0.115], [0.18, 0.115]].map(([x, y]) => new THREE.Vector2(x, y)), 36), p, 0, 0.745, 0.03); bowl.scale.set(Math.min(1.25, (o.w - 0.16) / 0.4), 1, Math.min(1, (o.d - 0.14) / 0.4)); g.add(bowl);
  C(g, 0.02, 0.02, 0.004, ch, 0, 0.748, 0.03, 16);
  // the tap: body, a spout that arcs over the bowl, and a lever
  C(g, 0.018, 0.022, 0.1, ch, 0, 0.81, -z + 0.07, 16);
  const spout = mesh(new THREE.TorusGeometry(0.06, 0.011, 10, 20, Math.PI), ch, 0, 0.91, -z + 0.13); spout.rotation.y = Math.PI / 2; g.add(spout);
  B(g, 0.014, 0.012, 0.07, 0.005, ch, 0, 0.915, -z + 0.05);
  B(g, o.w * 0.8, 0.7, 0.02, 0.01, solid("#D8E4EA", { rough: 0.02, metal: 1 }), 0, 1.15, -z + 0.01);
  return g;
}
function mirror(o) { const g = new THREE.Group(); B(g, o.w, o.h, 0.03, 0.01, brass(), 0, 0, 0); B(g, o.w - 0.05, o.h - 0.05, 0.01, 0.005, solid("#D8E4EA", { rough: 0.02, metal: 1 }), 0, 0.025, 0.015); return g; }
function bench(o) { const g = new THREE.Group(); B(g, o.w, 0.05, o.d, 0.01, wood(o.wood || "oak"), 0, 0.4, 0); for (const s of [-1, 1]) B(g, 0.05, 0.4, o.d - 0.04, 0.01, wood(o.wood || "oak"), s * (o.w / 2 - 0.08), 0, 0); return g; }
function ottoman(o) { const g = new THREE.Group(); C(g, o.w / 2, o.w / 2, 0.42, fabric(o.color || "#C9A040"), 0, 0, 0, 32); return g; }
function consoleT(o) { const g = new THREE.Group(); B(g, o.w, 0.03, o.d, 0.008, wood(o.wood || "walnut"), 0, 0.78, 0); legs(g, o.w, o.d, 0.78, 0.03, brass(), 0.01); const vase = C(g, 0.07, 0.05, 0.3, solid("#C6B79F", { rough: 0.3, clear: 0.6 }), o.w / 3, 0.81, 0, 24); vase.name = "vase"; return g; }
function cabinet(o) { return dresser(like(o, { h: o.h || 0.8 })); }
function majlis(o) {
  const g = new THREE.Group(), f = fabric(o.color || "#8E2F2F"), back = fabric(o.color2 || "#C9A040");
  S(g, o.w, 0.18, o.d, 0.05, 0.025, f, 0, 0, 0);
  S(g, o.w, 0.42, 0.2, 0.07, 0.03, back, 0, 0.18, -o.d / 2 + 0.1);
  const n = Math.max(1, Math.round(o.w / 0.9));
  for (let i = 0; i < n; i++) { const c = S(g, 0.5, 0.36, 0.06, 0.03, 0.07, fabric("#E8D9B8"), -o.w / 2 + (i + 0.5) * (o.w / n), 0.2, -o.d / 2 + 0.27); c.rotation.x = -0.15; }
  for (const s of [-1, 1]) { const r = mesh(new THREE.CylinderGeometry(0.12, 0.12, o.d - 0.1, 20), back, s * (o.w / 2 - 0.12), 0.3, 0.02); r.rotation.x = Math.PI / 2; r.castShadow = true; g.add(r); }
  return g;
}
// A split air conditioner: a rounded body with a smooth front panel, the slotted air intake on top, a dark outlet
// along the bottom with two vanes (the outer one, "louver", swings open when it runs), and a small display.
function acSplit(o) {
  const g = new THREE.Group(), w = o.w, h = o.h, d = o.d;
  const body = solid("#F4F5F8", { rough: 0.32, clear: 0.5 }), panel = solid("#FBFBFD", { rough: 0.22, clear: 0.7 }), dark = solid("#23252B", { rough: 0.6 }), trim = solid("#D9DCE3", { rough: 0.35 });
  // the body: a curved side profile (rounded shoulder, a face that tucks in over the outlet)
  const S2 = new THREE.Shape(); S2.moveTo(-d / 2, 0.02); S2.lineTo(-d / 2, h - 0.01); S2.quadraticCurveTo(-d / 2, h, -d / 2 + 0.01, h); S2.lineTo(d / 2 - 0.075, h); S2.quadraticCurveTo(d / 2 - 0.008, h, d / 2 - 0.008, h - 0.08); S2.lineTo(d / 2 - 0.008, h * 0.34); S2.quadraticCurveTo(d / 2 - 0.012, h * 0.1, d / 2 - 0.1, 0.004); S2.lineTo(-d / 2 + 0.02, 0); S2.closePath();
  const bg = new THREE.ExtrudeGeometry(S2, { depth: w - 0.02, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.01, bevelSegments: 3, curveSegments: 14 }); bg.translate(0, 0, -(w - 0.02) / 2); bg.rotateY(-Math.PI / 2); g.add(mesh(bg, body));
  B(g, w - 0.03, h * 0.66, 0.03, 0.014, panel, 0, h * 0.3, d / 2 - 0.004);
  B(g, w - 0.03, 0.006, 0.012, 0.002, trim, 0, h * 0.285, d / 2 + 0.008);
  // the intake on top: a dark recess under a row of slats
  B(g, w - 0.14, 0.012, d * 0.5, 0.004, dark, 0, h - 0.008, -0.01);
  for (let i = 0; i < 7; i++) B(g, w - 0.14, 0.008, 0.008, 0.002, body, 0, h - 0.004, -0.01 - d * 0.22 + (i * d * 0.44) / 6);
  // the outlet: a dark slot along the bottom front
  B(g, w - 0.12, 0.05, 0.1, 0.01, dark, 0, 0.012, d / 2 - 0.07);
  // an inner vane, and the outer flap on its hinge (it lies shut over the slot when the unit is off)
  const vane = B(g, w - 0.16, 0.006, 0.05, 0.002, trim, 0, 0.04, d / 2 - 0.06); vane.rotation.x = 0.5;
  const hinge = new THREE.Group(); hinge.name = "louver"; hinge.position.set(0, 0.075, d / 2 - 0.012);
  const flap = mesh(rbox(w - 0.1, 0.012, 0.095, 0.005), panel, 0, -0.006, 0.045); flap.rotation.x = 1.05; flap.position.set(0, -0.04, 0.022); hinge.add(flap); g.add(hinge);
  // the display: a soft light behind the panel, lit while it runs
  const led = B(g, 0.07, 0.022, 0.004, 0.002, solid("#7FD4FF", { emissive: "#38BDF8", emissiveIntensity: 0 }), w / 2 - 0.16, h * 0.42, d / 2 + 0.012); led.material = led.material.clone(); led.name = "glow";
  // end caps
  for (const sx of [-1, 1]) B(g, 0.012, h - 0.06, d - 0.05, 0.004, trim, sx * (w / 2 - 0.004), 0.03, -0.005);
  return g;
}
function ceilingFan() { const g = new THREE.Group(); C(g, 0.01, 0.01, 0.3, metal("#1B1B1F"), 0, -0.3, 0, 8); C(g, 0.09, 0.09, 0.12, metal("#1B1B1F"), 0, -0.42, 0, 24); const blades = new THREE.Group(); blades.name = "spin"; blades.position.y = -0.38; for (let i = 0; i < 5; i++) { const b = mesh(rbox(0.6, 0.012, 0.13, 0.005), wood("walnut"), 0.36, 0, 0); const p = new THREE.Group(); p.rotation.y = (i / 5) * Math.PI * 2; p.add(b); blades.add(p); } g.add(blades); return g; }
function spots(o) { const g = new THREE.Group(); const glow = solid("#FFF3DC", { emissive: "#FFD9A0", emissiveIntensity: 0 }).clone(); const n = 4; for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.7; C(g, 0.045, 0.045, 0.012, solid("#EDEDED", { rough: 0.3 }), x, -0.012, 0, 20); const l = mesh(new THREE.CircleGeometry(0.03, 20), glow, x, -0.0125, 0); l.rotation.x = Math.PI / 2; l.name = "glow"; g.add(l); } return g; }
function flush(o) { const g = new THREE.Group(); const m = mesh(new THREE.SphereGeometry(0.22, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), solid("#FFF8EC", { rough: 0.6, emissive: "#FFD9A0", emissiveIntensity: 0 }).clone(), 0, 0, 0); m.scale.y = 0.35; m.name = "glow"; g.add(m); return g; }
function speaker() { const g = new THREE.Group(); C(g, 0.06, 0.06, 0.2, fabric("#45464C"), 0, 0, 0, 24); return g; }
// A robot vacuum: a low disc with a bumper, its laser turret, a lid line and a small light
function vacuum() {
  const g = new THREE.Group(), shell = solid("#1E2026", { rough: 0.28, clear: 0.6 }), ring = solid("#2C2F38", { rough: 0.5 }), cap = solid("#3A3D46", { rough: 0.35, clear: 0.4 });
  C(g, 0.172, 0.176, 0.07, ring, 0, 0, 0, 40);
  C(g, 0.165, 0.168, 0.018, shell, 0, 0.07, 0, 40);
  C(g, 0.05, 0.052, 0.022, cap, 0, 0.088, -0.055, 24);
  C(g, 0.036, 0.036, 0.004, shell, 0, 0.11, -0.055, 24);
  const led = C(g, 0.012, 0.012, 0.003, solid("#5FBF77", { emissive: "#5FBF77", emissiveIntensity: 0.6 }), 0, 0.088, 0.09, 16); led.name = "glow";
  return g;
}
function person(o) {
  // a calm, faceless figure with arms and legs that swing as it walks
  const g = new THREE.Group(), c = solid(o.color || "#6D4BFF", { rough: 0.75 }), tr = solid("#33363F", { rough: 0.85 }), sk = solid("#D9B896", { rough: 0.6 }), sh = solid("#EDEAE3", { rough: 0.6 });
  const V = (x, y) => new THREE.Vector2(x, y), torso = mesh(new THREE.LatheGeometry([V(0, 0.86), V(0.135, 0.87), V(0.142, 0.95), V(0.13, 1.06), V(0.15, 1.22), V(0.168, 1.34), V(0.15, 1.42), V(0.07, 1.47), V(0.05, 1.5), V(0, 1.5)], 36), c); torso.scale.z = 0.68; g.add(torso);
  C(g, 0.042, 0.048, 0.09, sk, 0, 1.47, 0, 20); const head = mesh(new THREE.SphereGeometry(0.105, 32, 24), sk, 0, 1.655, 0.008); head.scale.set(0.86, 1.13, 0.98); g.add(head); const hair = mesh(new THREE.SphereGeometry(0.112, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), solid("#2B211B", { rough: 0.9 }), 0, 1.665, -0.008); hair.scale.set(0.87, 1.12, 1); hair.rotation.x = -0.32; g.add(hair);
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.name = s < 0 ? "legL" : "legR"; leg.position.set(s * 0.075, 0.89, 0); g.add(leg); leg.add(mesh(new THREE.CylinderGeometry(0.076, 0.05, 0.84, 20), tr, 0, -0.41, 0)); const ft = mesh(rbox(0.085, 0.07, 0.24, 0.03), sh, 0, -0.855, 0.045); leg.add(ft);
    const arm = new THREE.Group(); arm.name = s < 0 ? "armL" : "armR"; arm.position.set(s * 0.178, 1.38, 0); arm.rotation.z = s * 0.07; g.add(arm); arm.add(mesh(new THREE.CapsuleGeometry(0.041, 0.42, 8, 18), c, 0, -0.24, 0)); arm.add(mesh(new THREE.SphereGeometry(0.043, 20, 14), sk, 0, -0.53, 0));
  }
  return g;
}

// ---------------------------------------------------------------- pieces seen in real homes (kitchens, bathrooms, dressing rooms)
const mirrorGlass = () => solid("#D8E4EA", { rough: 0.02, metal: 1 });
// a bathroom mirror with a frosted LED band glowing around the edge
function mirrorLed(o) {
  const g = new THREE.Group();
  B(g, o.w, o.h, 0.025, 0.06, mirrorGlass(), 0, 0, 0);
  const band = solid("#F4F8FF", { rough: 0.6, emissive: "#EAF2FF", emissiveIntensity: 0 }).clone();
  for (const [w, h, x, y] of [[o.w - 0.12, 0.02, 0, 0.05], [o.w - 0.12, 0.02, 0, o.h - 0.07], [0.02, o.h - 0.12, -o.w / 2 + 0.06, 0.06], [0.02, o.h - 0.12, o.w / 2 - 0.06, 0.06]]) { const m = B(g, w, h, 0.004, 0.002, band, x, y, 0.0125); m.name = "glow"; }
  return g;
}
function mirrorRound(o) { const g = new THREE.Group(), r = Math.min(o.w, o.h) / 2; const ring = mesh(new THREE.TorusGeometry(r - 0.02, 0.02, 10, 64), metal("#1B1B1F", 0.5), 0, r, 0.02); g.add(ring); const gl = mesh(new THREE.CircleGeometry(r - 0.025, 64), mirrorGlass(), 0, r, 0.018); g.add(gl); return g; }
// a tall mirror in a chunky wooden frame, leaning back against the wall
function floorMirror(o) {
  const g = new THREE.Group(), lean = new THREE.Group(), wd = wood(o.wood || "oak"), f = 0.08;
  B(lean, o.w, f, 0.04, 0.005, wd, 0, 0, 0); B(lean, o.w, f, 0.04, 0.005, wd, 0, o.h - f, 0);
  for (const s of [-1, 1]) B(lean, f, o.h, 0.04, 0.005, wd, s * (o.w / 2 - f / 2), 0, 0);
  B(lean, o.w - 2 * f, o.h - 2 * f, 0.01, 0.002, mirrorGlass(), 0, f, -0.005);
  lean.rotation.x = -0.1; lean.position.z = o.d / 2 - 0.04; g.add(lean); return g;
}
// a ceramic basin hung on the wall, no cabinet under it
function basinWall(o) { const g = new THREE.Group(), p = porcelain(); B(g, o.w, 0.2, o.d, 0.05, p, 0, 0.66, 0); B(g, o.w * 0.55, 0.42, o.d * 0.4, 0.06, p, 0, 0.3, -o.d / 2 + o.d * 0.2); C(g, o.w / 2 - 0.08, o.w / 2 - 0.12, 0.02, solid("#E9ECEF", { rough: 0.2, clear: 0.8 }), 0, 0.845, 0.03, 32); C(g, 0.012, 0.012, 0.18, chrome(), 0, 0.86, -o.d / 2 + 0.06, 8); return g; }
function towelRail(o) { const g = new THREE.Group(); const bar = mesh(new THREE.CylinderGeometry(0.011, 0.011, o.w, 10), chrome(), 0, 0.03, 0.04); bar.rotation.z = Math.PI / 2; g.add(bar); for (const s of [-1, 1]) B(g, 0.025, 0.05, 0.06, 0.008, chrome(), s * (o.w / 2), 0, 0); return g; }
// the small square fan high on a bathroom or kitchen wall
function exhaustFan(o) { const g = new THREE.Group(), w = solid("#F3F2EE", { rough: 0.4 }); B(g, o.w, o.h, 0.04, 0.008, w, 0, 0, 0); for (let i = 0; i < 6; i++) B(g, o.w - 0.06, 0.006, 0.01, 0.002, solid("#D8D6D0", { rough: 0.5 }), 0, 0.03 + i * ((o.h - 0.06) / 6), 0.022); return g; }
// kitchen: cabinets on the wall, tall cabinets, a tower with two built-in ovens, a hob with an oven under it, a sink and a hood
const cabMat = (o) => solid(o.color || "#B9AEA2", { rough: 0.55, clear: 0.15 });
function doors(g, o, y0, h, n, mat, z) { const w = o.w / n; for (let i = 0; i < n; i++) front(g, w - 0.005, h - 0.006, mat, -o.w / 2 + (i + 0.5) * w, y0 + 0.003, z - 0.007, { hm: metal("#1B1B1F", 0.4), handle: y0 > 1 ? "low" : "v", side: n > 1 ? (i % 2 ? -1 : 1) : 1 }); }
function wallCabinet(o) { const g = new THREE.Group(), m = cabMat({ color: o.color || "#6E6C6A" }); B(g, o.w, o.h, o.d - 0.018, 0.005, m, 0, 0, -0.009); doors(g, o, 0, o.h, Math.max(1, Math.round(o.w / 0.5)), m, o.d / 2 - 0.009); return g; }
function tallCabinet(o) { const g = new THREE.Group(), m = cabMat(o); B(g, o.w, 0.1, o.d - 0.06, 0.005, metal("#B9BCC2", 0.4), 0, 0, -0.03); B(g, o.w, o.h - 0.1, o.d - 0.018, 0.005, m, 0, 0.1, -0.009); const n = Math.max(1, Math.round(o.w / 0.6)); doors(g, o, 0.1, (o.h - 0.1) * 0.55, n, m, o.d / 2 - 0.009); doors(g, o, 0.1 + (o.h - 0.1) * 0.55, (o.h - 0.1) * 0.45, n, m, o.d / 2 - 0.009); return g; }
function ovenFront(g, w, y, h, z) { const st = steel("#C3C6CB", false); B(g, w, h, 0.02, 0.004, st, 0, y, z); B(g, w - 0.1, h * 0.55, 0.004, 0.002, solid("#0B0B0E", { rough: 0.08, clear: 1 }), 0, y + h * 0.15, z + 0.011); B(g, w - 0.12, 0.016, 0.03, 0.006, chrome(), 0, y + h * 0.78, z + 0.025); }
function ovenTower(o) { const g = tallCabinet(o); ovenFront(g, Math.min(0.58, o.w - 0.02), 0.82, 0.58, o.d / 2 + 0.002); ovenFront(g, Math.min(0.58, o.w - 0.02), 1.42, 0.45, o.d / 2 + 0.002); return g; }
function cooker(o) { const g = kitchenBase(like(o, { noWall: true, noSink: true })); ovenFront(g, Math.min(0.58, o.w - 0.02), 0.16, 0.6, o.d / 2 + 0.018); hobGlass(g, 0, 0.91, 0.01, Math.min(0.72, o.w - 0.05), 0.5); return g; }
function kitchenSink(o) { return kitchenBase(like(o, { noWall: true, noSink: false, sinkOnly: true })); }
function hood(o) { const g = new THREE.Group(); B(g, o.w, o.h, o.d, 0.006, solid("#E9E9E6", { rough: 0.3, clear: 0.5 }), 0, 0, 0); B(g, o.w - 0.02, 0.02, 0.03, 0.004, metal("#C3C6CB", 0.25), 0, 0, o.d / 2 - 0.01); return g; }
// a low lounge chair: a rattan or bamboo frame with a round back and a thick white cushion
function loungeChair(o) {
  const g = new THREE.Group(), cane = solid(o.wood ? "#9A6B3F" : "#B07E4A", { rough: 0.75 }), f = fabric(o.color || "#F2EFE8");
  B(g, o.w, 0.3, o.d, 0.04, cane, 0, 0, 0);
  B(g, o.w - 0.06, 0.12, o.d - 0.1, 0.05, f, 0, 0.3, 0.03);
  const back = mesh(new THREE.CylinderGeometry(o.w / 2, o.w / 2, 0.06, 32, 1, false, -Math.PI / 2, Math.PI), cane, 0, 0.32, -o.d / 2 + 0.05); back.rotation.x = Math.PI / 2 - 0.2; back.castShadow = true; g.add(back);
  B(g, o.w - 0.14, 0.42, 0.14, 0.06, f, 0, 0.38, -o.d / 2 + 0.16).rotation.x = -0.2;
  return g;
}
// a TV standing on its own feet (on a unit or a table)
function tvFeet(o) { const g = tv(o); for (const s of [-1, 1]) { const f = B(g, 0.02, 0.012, 0.22, 0.004, metal("#1B1B1F", 0.4), s * (o.w / 2 - 0.12), -0.07, 0.04); f.rotation.z = s * 0.4; } g.children.forEach((c) => (c.position.y += 0.07)); return g; }
// the grid of thin mouldings on a feature wall (behind a bed, in a dining room)
function wallPanels(o) {
  const g = new THREE.Group(), m = solid(o.color || "#ECEAE4", { rough: 0.7 }), cols = Math.max(1, Math.round(o.w / 0.75)), rows = Math.max(1, Math.round(o.h / 0.85)), t = 0.06;
  for (let i = 0; i <= cols; i++) B(g, t, o.h, o.d, 0.004, m, -o.w / 2 + (i * o.w) / cols, 0, 0);
  for (let j = 0; j <= rows; j++) B(g, o.w, t, o.d, 0.004, m, 0, Math.min(o.h - t, (j * o.h) / rows), 0);
  return g;
}

// ---------------------------------------------------------------- more pieces, after the range of a big furniture store
const white = () => solid("#F2F0EC", { rough: 0.55 });
function boxUnit(g, o, mat, { doors = 2, legsH = 0, gap = 0.004 } = {}) {
  if (legsH) legs(g, o.w, o.d, legsH, 0.05, metal("#1B1B1F"), 0.012);
  B(g, o.w, o.h - legsH, o.d, 0.01, mat, 0, legsH, 0);
  for (let i = 0; i < doors; i++) B(g, o.w / doors - gap * 2, o.h - legsH - 0.03, 0.008, 0.003, mat, -o.w / 2 + (i + 0.5) * (o.w / doors), legsH + 0.015, o.d / 2);
  return g;
}
function sideboard(o) { return boxUnit(new THREE.Group(), o, wood(o.wood || "oak"), { doors: 3, legsH: 0.12 }); }
function shoeCabinet(o) { const g = boxUnit(new THREE.Group(), o, white(), { doors: 2 }); for (let i = 0; i < 2; i++) B(g, 0.08, 0.015, 0.02, 0.005, metal("#8E9096", 0.3), -o.w / 4 + i * (o.w / 2), o.h - 0.08, o.d / 2 + 0.012); return g; }
function displayCabinet(o) {
  const g = new THREE.Group(), fr = wood(o.wood || "walnut"), gl = glass();
  B(g, o.w, 0.04, o.d, 0.005, fr, 0, 0, 0); B(g, o.w, 0.03, o.d, 0.005, fr, 0, o.h - 0.03, 0);
  for (const s of [-1, 1]) B(g, 0.03, o.h, o.d, 0.004, fr, s * (o.w / 2 - 0.015), 0, 0);
  B(g, o.w, o.h, 0.01, 0.002, fr, 0, 0, -o.d / 2 + 0.005);
  for (let k = 1; k < 4; k++) B(g, o.w - 0.06, 0.012, o.d - 0.04, 0.003, gl, 0, (k * o.h) / 4, 0);
  const p = mesh(new THREE.BoxGeometry(o.w - 0.06, o.h - 0.08, 0.006), gl, 0, o.h / 2, o.d / 2); p.userData.glass = true; g.add(p);
  for (let k = 1; k < 4; k++) C(g, 0.04, 0.05, 0.12, solid("#B8674A", { rough: 0.4 }), -0.1 + 0.1 * k, (k * o.h) / 4 + 0.012, 0, 16);
  return g;
}
function cubeShelf(o) {
  const g = new THREE.Group(), m = white(), cols = Math.max(1, Math.round(o.w / 0.39)), rows = Math.max(1, Math.round(o.h / 0.39)), t = 0.025;
  for (let i = 0; i <= cols; i++) B(g, t, o.h, o.d, 0.004, m, -o.w / 2 + (i * o.w) / cols, 0, 0);
  for (let j = 0; j <= rows; j++) B(g, o.w, t, o.d, 0.004, m, 0, Math.min(o.h - t, (j * o.h) / rows), 0);
  // a few boxes and books in the cubes
  const fill = [fabric("#C9B79C"), solid("#3E5A7A", { rough: 0.6 }), fabric("#8FA08A")];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if ((i + j) % 2 === 0) B(g, o.w / cols - 0.06, o.h / rows - 0.08, o.d - 0.06, 0.02, fill[(i + j * 2) % 3], -o.w / 2 + (i + 0.5) * (o.w / cols), (j * o.h) / rows + t, 0);
  return g;
}
function wallShelf(o) { const g = new THREE.Group(); B(g, o.w, 0.025, o.d, 0.004, wood(o.wood || "oak"), 0, 0, 0); for (let k = 0; k < 4; k++) B(g, 0.03, 0.2, 0.15, 0.004, solid(["#3E5A7A", "#B8674A", "#E8E2D6", "#45464C"][k], { rough: 0.6 }), -o.w / 3 + k * 0.04, 0.025, 0); C(g, 0.05, 0.04, 0.14, solid("#E8E2D6", { rough: 0.3, clear: 0.5 }), o.w / 4, 0.025, 0, 16); return g; }
function coatRack(o) { const g = new THREE.Group(), m = metal("#1B1B1F"); C(g, 0.02, 0.02, o.h, m, 0, 0, 0, 10); C(g, 0.2, 0.22, 0.02, m, 0, 0, 0, 24); for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2, h = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 6), m, Math.cos(a) * 0.07, o.h - 0.15, Math.sin(a) * 0.07); h.rotation.z = Math.cos(a) * 0.9; h.rotation.x = -Math.sin(a) * 0.9; g.add(h); } B(g, 0.32, 0.6, 0.12, 0.05, fabric("#B8674A"), 0.12, o.h - 0.9, 0); return g; }
function clothesRail(o) { const g = new THREE.Group(), m = metal("#1B1B1F"); for (const s of [-1, 1]) C(g, 0.014, 0.014, o.h, m, s * (o.w / 2 - 0.02), 0, 0, 8); const bar = mesh(new THREE.CylinderGeometry(0.012, 0.012, o.w, 8), m, 0, o.h - 0.02, 0); bar.rotation.z = Math.PI / 2; g.add(bar); B(g, o.w - 0.04, 0.02, o.d, 0.004, wood("oak"), 0, 0.2, 0); const cl = [fabric("#D8CFC0"), fabric("#2F3E5C"), fabric("#8E8C92"), fabric("#B8674A")]; for (let k = 0; k < 5; k++) B(g, 0.05, 0.85, 0.42, 0.02, cl[k % 4], -o.w / 3 + (k * o.w) / 7, o.h - 0.95, 0); return g; }
function roomDivider(o) { const g = new THREE.Group(), n = Math.max(2, Math.round(o.w / 0.45)), m = solid("#C9B79C", { rough: 0.9 }); for (let i = 0; i < n; i++) { const p = B(g, o.w / n - 0.02, o.h, 0.025, 0.006, m, -o.w / 2 + (i + 0.5) * (o.w / n), 0, 0); p.rotation.y = (i % 2 ? 1 : -1) * 0.25; } return g; }
function trolley(o) { const g = new THREE.Group(), m = metal("#3E5A7A", 0.45); for (const y of [0.1, 0.38, 0.66]) B(g, o.w, 0.06, o.d, 0.015, m, 0, y, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { C(g, 0.008, 0.008, 0.7, m, sx * (o.w / 2 - 0.02), 0.04, sz * (o.d / 2 - 0.02), 6); C(g, 0.025, 0.025, 0.02, solid("#1B1B1F"), sx * (o.w / 2 - 0.03), 0, sz * (o.d / 2 - 0.03), 10); } return g; }
function bunkBed(o) {
  const g = new THREE.Group(), fr = wood(o.wood || "white"), mat = fabric("#F2EFE8"), sheet = fabric("#8FA08A");
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(g, 0.05, o.h, 0.05, 0.008, fr, sx * (o.w / 2 - 0.025), 0, sz * (o.d / 2 - 0.025));
  for (const y of [0.25, 1.25]) { B(g, o.w, 0.06, o.d, 0.01, fr, 0, y, 0); B(g, o.w - 0.08, 0.14, o.d - 0.08, 0.04, mat, 0, y + 0.06, 0); B(g, o.w - 0.1, 0.03, o.d * 0.6, 0.02, sheet, 0, y + 0.2, 0.15); B(g, 0.45, 0.1, 0.3, 0.05, mat, 0, y + 0.2, -o.d / 2 + 0.25); }
  for (const sz of [-1, 1]) B(g, o.w, 0.05, 0.03, 0.006, fr, 0, o.h - 0.1, sz * (o.d / 2 - 0.02));
  for (let k = 0; k < 5; k++) B(g, 0.03, 0.03, 0.4, 0.005, fr, o.w / 2 - 0.02, 0.35 + k * 0.25, o.d / 2 - 0.3);
  return g;
}
function cot(o) { const g = new THREE.Group(), fr = wood("white"); for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(g, 0.04, o.h, 0.04, 0.006, fr, sx * (o.w / 2 - 0.02), 0, sz * (o.d / 2 - 0.02)); B(g, o.w - 0.06, 0.12, o.d - 0.06, 0.03, fabric("#F2EFE8"), 0, 0.3, 0); for (const sz of [-1, 1]) for (let k = 0; k < 10; k++) C(g, 0.008, 0.008, o.h - 0.3, fr, -o.w / 2 + 0.06 + (k * (o.w - 0.12)) / 9, 0.3, sz * (o.d / 2 - 0.02), 6); return g; }
function dayBed(o) { const g = new THREE.Group(), fr = wood(o.wood || "oak"), f = fabric(o.color || "#D8CFC0"); B(g, o.w, 0.35, o.d, 0.02, fr, 0, 0, 0); S(g, o.w - 0.06, 0.14, o.d - 0.06, 0.05, 0.02, f, 0, 0.35, 0); B(g, o.w, 0.5, 0.06, 0.02, fr, 0, 0.35, -o.d / 2 + 0.03); for (const s of [-1, 1]) B(g, 0.06, 0.4, o.d, 0.02, fr, s * (o.w / 2 - 0.03), 0.35, 0); for (let k = 0; k < 3; k++) S(g, 0.55, 0.38, 0.06, 0.03, 0.07, f, -o.w / 3 + (k * o.w) / 3, 0.48, -o.d / 2 + 0.16); return g; }
function chaiseLongue(o) { const g = new THREE.Group(), f = fabric(o.color); legs(g, o.w - 0.1, o.d - 0.1, 0.12, 0.05, wood("walnut")); S(g, o.w, 0.2, o.d, 0.06, 0.025, f, 0, 0.12, 0); const back = S(g, o.w, 0.5, 0.2, 0.09, 0.03, f, 0, 0.3, -o.d / 2 + 0.1); back.rotation.x = -0.35; B(g, 0.18, 0.28, o.d * 0.45, 0.06, f, -o.w / 2 + 0.09, 0.3, -o.d * 0.25); return g; }
function diningRound(o) { const g = new THREE.Group(); C(g, o.w / 2, o.w / 2, 0.035, wood(o.wood || "oak"), 0, o.h - 0.035, 0, 48); C(g, 0.06, 0.06, o.h - 0.1, wood(o.wood || "oak"), 0, 0.06, 0, 16); C(g, 0.3, 0.32, 0.06, wood(o.wood || "oak"), 0, 0, 0, 32); return g; }
function barTable(o) { const g = new THREE.Group(); C(g, o.w / 2, o.w / 2, 0.03, solid("#2B2D33", { rough: 0.4 }), 0, o.h - 0.03, 0, 40); C(g, 0.03, 0.03, o.h - 0.03, metal("#1B1B1F"), 0, 0, 0, 10); C(g, 0.24, 0.26, 0.02, metal("#1B1B1F"), 0, 0, 0, 32); return g; }
function dressingTable(o) { const g = new THREE.Group(), wd = white(); legs(g, o.w, o.d, 0.72, 0.04, wood("oak"), 0.016); B(g, o.w, 0.12, o.d, 0.01, wd, 0, 0.62, 0); const mir = mesh(new THREE.CircleGeometry(0.32, 40), solid("#DDE6EE", { rough: 0.02, metal: 1 }), 0, 1.08, -o.d / 2 + 0.06); g.add(mir); const ring = mesh(new THREE.TorusGeometry(0.33, 0.012, 8, 48), brass(), 0, 1.08, -o.d / 2 + 0.06); g.add(ring); B(g, 0.2, 0.02, 0.1, 0.005, brass(), 0, 0.74, -o.d / 2 + 0.07); return g; }
function drawerUnit(o) { const g = new THREE.Group(), m = white(), n = Math.max(2, Math.round(o.h / 0.18)); B(g, o.w, o.h - 0.05, o.d, 0.01, m, 0, 0.05, 0); for (let i = 0; i < n; i++) { const y = 0.06 + (i * (o.h - 0.07)) / n; B(g, o.w - 0.02, (o.h - 0.07) / n - 0.008, 0.01, 0.003, m, 0, y, o.d / 2); B(g, 0.1, 0.012, 0.02, 0.004, metal("#8E9096", 0.3), 0, y + (o.h - 0.07) / n / 2, o.d / 2 + 0.012); } for (const sx of [-1, 1]) for (const sz of [-1, 1]) C(g, 0.02, 0.02, 0.04, solid("#1B1B1F"), sx * (o.w / 2 - 0.05), 0, sz * (o.d / 2 - 0.05), 10); return g; }
function dishwasher(o) { const g = new THREE.Group(); B(g, o.w, o.h, o.d, 0.01, solid("#E7E8EA", { rough: 0.25, metal: 0.6 }), 0, 0, 0); B(g, o.w - 0.04, 0.03, 0.02, 0.006, metal("#2B2D33"), 0, o.h - 0.1, o.d / 2 + 0.01); return g; }
function microwave(o) { const g = new THREE.Group(); B(g, o.w, o.h, o.d, 0.02, solid("#1B1B1F", { rough: 0.3 }), 0, 0, 0); const d = mesh(new THREE.PlaneGeometry(o.w * 0.62, o.h * 0.7), solid("#0B0B0E", { rough: 0.05, clear: 1 }), -o.w * 0.12, o.h / 2, o.d / 2 + 0.001); g.add(d); return g; }
function dryer(o) { const g = new THREE.Group(); B(g, o.w, o.h, o.d, 0.02, white(), 0, 0, 0); const d = mesh(new THREE.TorusGeometry(0.17, 0.03, 12, 40), chrome(), 0, o.h * 0.5, o.d / 2); g.add(d); const gl = mesh(new THREE.CircleGeometry(0.15, 32), solid("#2B2D33", { rough: 0.1 }), 0, o.h * 0.5, o.d / 2 + 0.001); g.add(gl); B(g, o.w - 0.08, 0.08, 0.01, 0.004, solid("#D8D6D2", { rough: 0.4 }), 0, o.h - 0.1, o.d / 2); return g; }
function dryingRack(o) { const g = new THREE.Group(), m = metal("#E6E8EB", 0.3); for (const s of [-1, 1]) { const l = mesh(new THREE.BoxGeometry(0.02, o.h * 1.1, 0.02), m, s * (o.w / 2 - 0.05), o.h / 2, 0); l.rotation.z = s * 0.25; g.add(l); } for (let k = 0; k < 8; k++) { const b = mesh(new THREE.CylinderGeometry(0.004, 0.004, o.d, 6), m, -o.w / 2 + 0.1 + (k * (o.w - 0.2)) / 7, o.h, 0); b.rotation.x = Math.PI / 2; g.add(b); } B(g, 0.4, 0.01, 0.5, 0.004, fabric("#C9D6E2"), -0.1, o.h - 0.25, 0).rotation.z = 0.05; return g; }
function laundryBasket(o) { const g = new THREE.Group(); C(g, o.w / 2, o.w / 2 * 0.9, o.h, solid("#B89A70", { rough: 0.9 }), 0, 0, 0, 20); C(g, o.w / 2 - 0.02, o.w / 2 - 0.02, 0.02, fabric("#E9E4DA"), 0, o.h - 0.05, 0, 20); return g; }
function bathShelf(o) { const g = new THREE.Group(), m = wood(o.wood || "oak"); for (const sx of [-1, 1]) B(g, 0.03, o.h, o.d, 0.004, m, sx * (o.w / 2 - 0.015), 0, 0); for (let k = 0; k < 4; k++) B(g, o.w, 0.02, o.d, 0.004, m, 0, 0.05 + (k * (o.h - 0.1)) / 3, 0); for (let k = 0; k < 3; k++) B(g, o.w - 0.1, 0.06, o.d - 0.06, 0.02, fabric(["#F2EFE8", "#C9D6E2", "#D8CFC0"][k]), 0, 0.07 + (k * (o.h - 0.1)) / 3, 0); return g; }
function sunLounger(o) { const g = new THREE.Group(), fr = wood("oak"), f = fabric(o.color || "#F2EFE8"); legs(g, o.w, o.d - 0.1, 0.25, 0.05, fr, 0.025); B(g, o.w, 0.04, o.d, 0.01, fr, 0, 0.25, 0); B(g, o.w - 0.04, 0.07, o.d * 0.65, 0.03, f, 0, 0.29, o.d * 0.17); const back = B(g, o.w - 0.04, 0.07, o.d * 0.35, 0.03, f, 0, 0.3, -o.d * 0.32); back.rotation.x = 0.7; back.position.y = 0.42; return g; }
function parasol(o) { const g = new THREE.Group(); C(g, 0.025, 0.025, o.h, wood("oak"), 0, 0, 0, 10); C(g, 0.25, 0.28, 0.06, solid("#45464C", { rough: 0.8 }), 0, 0, 0, 24); const top = mesh(new THREE.ConeGeometry(o.w / 2, 0.45, 8, 1, true), fabric("#EEE6D8"), 0, o.h - 0.15, 0); top.material = top.material.clone(); top.material.side = THREE.DoubleSide; g.add(top); return g; }
function outdoorSofa(o) { const g = new THREE.Group(), fr = solid("#5A5550", { rough: 0.85 }), f = fabric("#E9E4DA"); B(g, o.w, 0.4, o.d, 0.03, fr, 0, 0, 0); B(g, o.w, 0.45, 0.12, 0.03, fr, 0, 0.4, -o.d / 2 + 0.06); for (const s of [-1, 1]) B(g, 0.12, 0.25, o.d, 0.03, fr, s * (o.w / 2 - 0.06), 0.4, 0); S(g, o.w - 0.26, 0.13, o.d - 0.16, 0.05, 0.025, f, 0, 0.4, 0.04); S(g, o.w - 0.3, 0.35, 0.13, 0.1, 0.04, f, 0, 0.52, -o.d / 2 + 0.2); return g; }
function planter(o) { const g = new THREE.Group(); B(g, o.w, o.h, o.d, 0.02, solid("#45464C", { rough: 0.85 }), 0, 0, 0); for (let k = 0; k < Math.max(2, Math.round(o.w / 0.35)); k++) { const p = mesh(new THREE.IcosahedronGeometry(0.2, 1), solid("#5F7A45", { rough: 0.85 }), -o.w / 2 + 0.2 + k * 0.35, o.h + 0.12, 0); p.scale.y = 0.8; g.add(p); } return g; }
function bbq(o) { const g = new THREE.Group(), m = metal("#2B2D33", 0.5); legs(g, o.w, o.d, 0.75, 0.04, m, 0.015); B(g, o.w, 0.25, o.d, 0.04, m, 0, 0.75, 0); const lid = mesh(new THREE.CylinderGeometry(o.d / 2, o.d / 2, o.w * 0.9, 20, 1, false, 0, Math.PI), m, 0, 1.0, 0); lid.rotation.z = Math.PI / 2; g.add(lid); return g; }
function wallArt(o) {
  // a moulded frame, a white mount, and a calm landscape: sky, hills and a low sun
  const g = new THREE.Group(), fr = wood(o.wood || "walnut"), t = 0.035, col = o.color || "#D9AFA3";
  for (const sx of [-1, 1]) B(g, t, o.h, 0.03, 0.006, fr, sx * (o.w / 2 - t / 2), 0, 0.005);
  for (const y of [0, o.h - t]) B(g, o.w - t * 2, t, 0.03, 0.006, fr, 0, y, 0.005);
  g.add(mesh(new THREE.PlaneGeometry(o.w - t * 2, o.h - t * 2), solid("#F6F3EC", { rough: 0.95 }), 0, o.h / 2, 0.008));
  const pw = o.w - t * 2 - 0.1, ph = o.h - t * 2 - 0.1;
  g.add(mesh(new THREE.PlaneGeometry(pw, ph), solid(col, { rough: 0.9 }), 0, o.h / 2, 0.01));
  g.add(mesh(new THREE.CircleGeometry(Math.min(pw, ph) * 0.14, 32), solid("#F2D9A6", { rough: 0.9 }), pw * 0.15, o.h / 2 + ph * 0.18, 0.011));
  const hill = (k, c, zz) => { const sh = new THREE.Shape(); sh.moveTo(-pw / 2, -ph / 2); sh.lineTo(-pw / 2, -ph * k); sh.quadraticCurveTo(-pw * 0.15, ph * (0.12 - k), pw * 0.1, -ph * (k + 0.06)); sh.quadraticCurveTo(pw * 0.3, -ph * (k + 0.16), pw / 2, -ph * (k - 0.02)); sh.lineTo(pw / 2, -ph / 2); g.add(mesh(new THREE.ShapeGeometry(sh), solid(c, { rough: 0.95 }), 0, o.h / 2, zz)); };
  hill(0.05, "#8C9A84", 0.012); hill(0.24, "#5E6E5C", 0.013);
  return g;
}
function vase(o) { const g = new THREE.Group(), pts = [[0, 0], [o.w * 0.35, 0], [o.w * 0.5, o.h * 0.35], [o.w * 0.25, o.h * 0.8], [o.w * 0.28, o.h], [o.w * 0.24, o.h]].map(([x, y]) => new THREE.Vector2(x, y)); g.add(mesh(new THREE.LatheGeometry(pts, 24), solid(o.color || "#B8674A", { rough: 0.5, clear: 0.3 }))); for (let k = 0; k < 3; k++) { const st = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.5, 4), solid("#5F7A45"), (k - 1) * 0.04, o.h + 0.22, 0); st.rotation.z = (k - 1) * 0.25; g.add(st); } return g; }
// a fireplace against the wall: a mantel with pilasters, a dark firebox with logs and a soft ember glow, a hearth
function fireplace(o) {
  const g = new THREE.Group(), st = wood(o.wood || "white"), dark = solid("#151414", { rough: 0.9 }), z = o.d / 2;
  B(g, o.w + 0.2, 0.04, o.d + 0.25, 0.008, marbleTop(), 0, 0, 0.1);
  for (const sx of [-1, 1]) { B(g, 0.2, o.h - 0.14, o.d, 0.01, st, sx * (o.w / 2 - 0.1), 0.04, 0); B(g, 0.24, 0.06, o.d + 0.03, 0.008, st, sx * (o.w / 2 - 0.1), 0.04, 0.01); }
  B(g, o.w, 0.26, o.d, 0.01, st, 0, o.h - 0.36, 0); B(g, o.w + 0.14, 0.05, o.d + 0.1, 0.012, st, 0, o.h - 0.05, 0.03); B(g, o.w + 0.06, 0.05, o.d + 0.05, 0.01, st, 0, o.h - 0.1, 0.015);
  B(g, o.w - 0.4, o.h - 0.4, o.d - 0.06, 0.004, dark, 0, 0.04, -0.03);
  const ember = B(g, o.w - 0.5, 0.03, 0.12, 0.01, solid("#3A1408", { rough: 0.8, emissive: "#FF6A1F", emissiveIntensity: 1.6 }), 0, 0.05, z - 0.14); ember.castShadow = false;
  for (let i = 0; i < 3; i++) { const l = C(g, 0.035, 0.04, o.w - 0.6, solid("#4A3323", { rough: 0.95 }), 0, 0.08 + (i === 2 ? 0.065 : 0), z - 0.18 + (i === 2 ? 0.04 : i * 0.085), 10); l.rotation.z = Math.PI / 2; l.rotation.y = (i - 1) * 0.12; }
  return g;
}
// a panel radiator under a window: fluted front, two valves and the pipes to the floor
function radiator(o) {
  const g = new THREE.Group(), w = solid("#F4F3F0", { rough: 0.4, clear: 0.3 }), ch = chrome();
  B(g, o.w, o.h - 0.14, 0.05, 0.01, w, 0, 0.14, 0.03);
  const n = Math.max(6, Math.round(o.w / 0.05));
  for (let i = 0; i < n; i++) B(g, o.w / n - 0.014, o.h - 0.2, 0.02, 0.008, w, -o.w / 2 + (i + 0.5) * (o.w / n), 0.17, 0.06);
  B(g, o.w + 0.01, 0.02, 0.085, 0.006, w, 0, o.h - 0.015, 0.035);
  for (const sx of [-1, 1]) { C(g, 0.01, 0.01, 0.16, ch, sx * (o.w / 2 - 0.05), 0, 0.03, 8); C(g, 0.018, 0.018, 0.035, ch, sx * (o.w / 2 - 0.05), 0.15, 0.03, 12); }
  return g;
}
// a UK double socket and a light switch: a white plate on the wall
function wallSocket(o) {
  const g = new THREE.Group(), w = solid("#FAFAF8", { rough: 0.35 }), dk = solid("#2A2A2C", { rough: 0.6 });
  B(g, o.w, o.h, 0.012, 0.005, w, 0, 0, 0.006);
  for (const sx of [-1, 1]) { const x = sx * o.w / 4; B(g, 0.006, 0.014, 0.002, 0, dk, x, o.h * 0.5, 0.012); for (const s2 of [-1, 1]) B(g, 0.012, 0.005, 0.002, 0, dk, x + s2 * 0.012, o.h * 0.3, 0.012); B(g, 0.016, 0.022, 0.006, 0.002, w, x, o.h * 0.72, 0.012); }
  return g;
}
function lightSwitch(o) {
  const g = new THREE.Group(), w = solid("#FAFAF8", { rough: 0.35 });
  B(g, o.w, o.h, 0.012, 0.005, w, 0, 0, 0.006); const r = B(g, o.w * 0.3, o.h * 0.42, 0.01, 0.003, w, 0, o.h * 0.29, 0.012); r.rotation.x = 0.12;
  return g;
}
// a fabric blind gathered in soft folds at the top of a window, on its rod
function romanBlind(o) {
  const g = new THREE.Group(), f = fabric(o.color || "#8E8A7C");
  const rod = C(g, 0.012, 0.012, o.w + 0.16, metal("#2A2622", 0.4), 0, o.h - 0.02, 0.05, 10); rod.rotation.z = Math.PI / 2; rod.position.y = o.h - 0.02;
  // a flat fall of cloth, with three soft folds gathered at its bottom edge
  B(g, o.w, o.h * 0.55, 0.012, 0.004, f, 0, o.h * 0.45, 0.04);
  for (let i = 0; i < 3; i++) S(g, o.w + 0.01, o.h * 0.17, 0.045 - i * 0.006, 0.02, 0.012, f, 0, i * o.h * 0.15, 0.045);
  return g;
}
// a ceiling fan with a light under it: five blades, the motor, and a glowing glass bowl
function fanLight(o) {
  const g = new THREE.Group(), m = metal("#3A2E26", 0.5), bl = wood(o.wood || "walnut");
  C(g, 0.06, 0.06, 0.03, m, 0, -0.03, 0, 20); C(g, 0.015, 0.015, 0.16, m, 0, -0.19, 0, 10); C(g, 0.1, 0.085, 0.1, m, 0, -0.29, 0, 24);
  const r = o.w / 2;
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, b = B(g, r - 0.12, 0.012, 0.13, 0.005, bl, 0, -0.25, 0); b.geometry.translate((r - 0.12) / 2 + 0.1, 0, 0); b.rotation.y = a; b.rotation.x = 0.1; b.position.set(0, -0.245, 0); }
  const bowl = mesh(new THREE.SphereGeometry(0.11, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), solid("#FFF3DC", { rough: 0.5, emissive: "#FFD9A0", emissiveIntensity: 1.2 }), 0, -0.29, 0); bowl.name = "glow"; g.add(bowl);
  return g;
}
function wallClock(o) { const g = new THREE.Group(); const f = mesh(new THREE.CylinderGeometry(o.w / 2, o.w / 2, 0.04, 40), white(), 0, 0, 0.02); f.rotation.x = Math.PI / 2; f.position.y = o.h / 2; g.add(f); const r = mesh(new THREE.TorusGeometry(o.w / 2, 0.012, 8, 40), metal("#1B1B1F"), 0, o.h / 2, 0.04); g.add(r); for (const [l, a] of [[o.w * 0.3, 0.4], [o.w * 0.4, 2.2]]) { const hnd = mesh(new THREE.BoxGeometry(0.008, l, 0.004), metal("#1B1B1F"), 0, o.h / 2, 0.045); hnd.geometry.translate(0, l / 2, 0); hnd.rotation.z = a; g.add(hnd); } return g; }
function toyStorage(o) { const g = new THREE.Group(), m = wood("white"); B(g, o.w, o.h, o.d, 0.01, m, 0, 0, 0); const cols = ["#E86FB0", "#4E8CFF", "#F5B041", "#5FBF77", "#FF7A59", "#8B6CFF"], n = 3; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) B(g, o.w / n - 0.04, o.h / 2 - 0.06, 0.02, 0.01, solid(cols[(i + j * 3) % 6], { rough: 0.6 }), -o.w / 2 + (i + 0.5) * (o.w / n), 0.03 + (j * o.h) / 2, o.d / 2); return g; }
function kidsTable(o) { const g = new THREE.Group(); B(g, o.w, 0.03, o.d, 0.01, white(), 0, o.h - 0.03, 0); legs(g, o.w, o.d, o.h - 0.03, 0.04, wood("oak"), 0.02); return g; }
function stool(o) { const g = new THREE.Group(); C(g, o.w / 2, o.w / 2, 0.03, wood(o.wood || "oak"), 0, o.h - 0.03, 0, 28); for (let k = 0; k < 3; k++) { const a = (k * Math.PI * 2) / 3, l = mesh(new THREE.CylinderGeometry(0.014, 0.012, o.h, 8), wood(o.wood || "oak"), Math.cos(a) * o.w * 0.3, (o.h - 0.03) / 2, Math.sin(a) * o.w * 0.3); l.rotation.z = Math.cos(a) * 0.08; l.rotation.x = -Math.sin(a) * 0.08; g.add(l); } return g; }

// ---------------------------------------------------------------- more everyday pieces (the range of a big Bahrain furniture store)
const black = () => metal("#1B1B1F");
function sofaBed(o) { const g = sofa(like(o, { color: o.color || "#7E8A94" })); B(g, o.w - 0.3, 0.03, 0.02, 0.008, fabric("#5F6A73"), 0, 0.42, o.d / 2 - 0.01); return g; }
function recliner(o) {
  const g = new THREE.Group(), f = fabric(o.color || "#6B5A4E");
  B(g, o.w, 0.42, o.d * 0.8, 0.06, f, 0, 0.08, -o.d * 0.1);
  const back = B(g, o.w - 0.16, 0.6, 0.18, 0.07, f, 0, 0.42, -o.d / 2 + 0.12); back.rotation.x = -0.18;
  for (const s of [-1, 1]) B(g, 0.14, 0.62, o.d * 0.8, 0.05, f, s * (o.w / 2 - 0.07), 0.08, -o.d * 0.1);
  const rest = B(g, o.w - 0.2, 0.08, 0.32, 0.03, f, 0, 0.3, o.d / 2 - 0.16); rest.rotation.x = 0.15;
  B(g, o.w - 0.06, 0.08, o.d * 0.75, 0.01, black(), 0, 0, -o.d * 0.1);
  return g;
}
function nestingTables(o) {
  const g = new THREE.Group(), top = wood(o.wood || "walnut"), m = black();
  for (const [r, h, x, z] of [[o.w * 0.3, o.h, -o.w * 0.18, 0], [o.w * 0.22, o.h - 0.08, o.w * 0.25, o.d * 0.12]]) {
    C(g, r, r, 0.025, top, x, h - 0.025, z, 32);
    for (let k = 0; k < 3; k++) { const a = (k * Math.PI * 2) / 3; C(g, 0.008, 0.008, h - 0.025, m, x + Math.cos(a) * r * 0.8, 0, z + Math.sin(a) * r * 0.8, 6); }
  }
  return g;
}
function floorCushion(o) { const g = new THREE.Group(); B(g, o.w, o.h, o.d, 0.05, fabric(o.color || "#B8674A"), 0, 0, 0); B(g, o.w * 0.5, 0.012, 0.012, 0.004, fabric("#8C4A33"), 0, o.h, 0); return g; }
function prayerMat(o) {
  const g = new THREE.Group(), m = B(g, o.w, 0.01, o.d, 0.003, fabric(o.color || "#2F5A4A"), 0, 0, 0); m.castShadow = false;
  const edge = B(g, o.w - 0.06, 0.003, o.d - 0.06, 0.002, fabric("#C9A040"), 0, 0.01, 0); edge.castShadow = false;
  const inner = B(g, o.w - 0.1, 0.004, o.d - 0.1, 0.002, fabric(o.color || "#2F5A4A"), 0, 0.011, 0); inner.castShadow = false;
  const arch = mesh(new THREE.CircleGeometry(o.w * 0.28, 24, 0, Math.PI), fabric("#C9A040"), 0, 0.017, -o.d / 2 + 0.2); arch.rotation.x = -Math.PI / 2; arch.castShadow = false; g.add(arch);
  return g;
}
function petBed(o) {
  const g = new THREE.Group(), f = fabric(o.color || "#9A8F84");
  const ring = mesh(new THREE.TorusGeometry(o.w / 2 - 0.07, 0.07, 12, 32), f, 0, 0.08, 0); ring.rotation.x = Math.PI / 2; g.add(ring);
  C(g, o.w / 2 - 0.06, o.w / 2 - 0.06, 0.06, fabric("#D9D2C8"), 0, 0, 0, 32);
  return g;
}
function tableLamp(o) {
  const g = new THREE.Group();
  C(g, 0.08, 0.1, 0.2, solid(o.color || "#C6B79F", { rough: 0.35, clear: 0.4 }), 0, 0, 0, 24); C(g, 0.006, 0.006, 0.12, brass(), 0, 0.2, 0, 8);
  const shade = C(g, 0.11, 0.15, 0.2, solid("#F3EBDD", { rough: 0.9, emissive: "#FFD9A0", emissiveIntensity: 0, side: THREE.DoubleSide }), 0, 0.3, 0, 32);
  shade.material = shade.material.clone(); shade.name = "glow";
  return g;
}
function wallLamp(o) {
  const g = new THREE.Group();
  B(g, 0.1, 0.16, 0.02, 0.005, brass(), 0, 0, -o.d / 2 + 0.01);
  const arm = mesh(new THREE.CylinderGeometry(0.006, 0.006, o.d - 0.08, 8), brass(), 0, 0.08, -0.02); arm.rotation.x = Math.PI / 2; g.add(arm);
  const shade = C(g, 0.07, 0.1, 0.15, solid("#F3EBDD", { rough: 0.9, emissive: "#FFD9A0", emissiveIntensity: 0, side: THREE.DoubleSide }), 0, 0.02, o.d / 2 - 0.1, 24);
  shade.material = shade.material.clone(); shade.name = "glow";
  return g;
}
function diningBench(o) { const g = new THREE.Group(), wd = wood(o.wood || "oak"); B(g, o.w, 0.04, o.d, 0.008, wd, 0, o.h - 0.04, 0); for (const s of [-1, 1]) B(g, 0.04, o.h - 0.04, o.d - 0.06, 0.005, wd, s * (o.w / 2 - 0.1), 0, 0); B(g, o.w - 0.24, 0.04, 0.03, 0.004, wd, 0, 0.12, 0); return g; }
function highChair(o) {
  const g = new THREE.Group(), wd = wood(o.wood || "white"), m = black();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) C(g, 0.014, 0.014, 0.72, m, sx * 0.16, 0, sz * 0.15, 8);
  B(g, 0.38, 0.03, 0.36, 0.01, wd, 0, 0.72, 0); B(g, 0.38, 0.32, 0.03, 0.01, wd, 0, 0.75, -0.165);
  for (const s of [-1, 1]) B(g, 0.03, 0.16, 0.34, 0.01, wd, s * 0.175, 0.75, 0);
  B(g, 0.46, 0.02, 0.2, 0.01, solid("#F2F0EC", { rough: 0.4 }), 0, 0.9, 0.17);
  return g;
}
function openShelves(o) { const g = new THREE.Group(), wd = wood(o.wood || "oak"); for (let i = 0; i < 2; i++) { B(g, o.w, 0.025, o.d, 0.004, wd, 0, i * 0.35, 0); for (let k = 0; k < 4; k++) C(g, 0.045, 0.04, 0.1, solid(["#F2F0EC", "#3E5A7A", "#C6B79F", "#F2F0EC"][k], { rough: 0.4 }), -o.w / 2.6 + k * (o.w / 4.2), i * 0.35 + 0.025, 0, 16); } for (const s of [-1, 1]) B(g, 0.02, 0.06, o.d - 0.02, 0.004, black(), s * (o.w / 2 - 0.08), -0.06, 0); return g; }
function waterDispenser(o) {
  const g = new THREE.Group();
  B(g, o.w, 0.95, o.d, 0.03, white(), 0, 0, 0);
  B(g, o.w - 0.1, 0.18, 0.02, 0.01, solid("#2B2D33", { rough: 0.4 }), 0, 0.55, o.d / 2);
  for (const s of [-1, 1]) B(g, 0.03, 0.04, 0.03, 0.006, solid(s < 0 ? "#3B82F6" : "#E5484D", { rough: 0.4 }), s * 0.07, 0.7, o.d / 2 + 0.01);
  C(g, 0.13, 0.13, 0.36, solid("#BFDFF5", { rough: 0.05, transmission: 0.6, opacity: 0.85 }), 0, 0.95, 0, 28);
  return g;
}
function coffeeMachine(o) {
  const g = new THREE.Group(), body = solid(o.color || "#2B2D33", { rough: 0.35, metal: 0.3 });
  B(g, o.w, o.h, o.d, 0.02, body, 0, 0, 0);
  B(g, o.w - 0.06, 0.04, o.d * 0.5, 0.006, metal("#A9A9AE", 0.3), 0, 0.02, o.d * 0.2);
  C(g, 0.035, 0.03, 0.08, white(), 0, 0.06, o.d * 0.25, 16);
  B(g, o.w * 0.5, 0.04, 0.01, 0.005, solid("#9fdcff", { emissive: "#38BDF8", emissiveIntensity: 0.4 }), 0, o.h - 0.08, o.d / 2);
  return g;
}
function filingCabinet(o) { const g = new THREE.Group(), m = solid(o.color || "#D9D6D0", { rough: 0.5, metal: 0.3 }); B(g, o.w, o.h, o.d, 0.01, m, 0, 0, 0); const n = 3; for (let i = 0; i < n; i++) { B(g, o.w - 0.04, o.h / n - 0.03, 0.01, 0.004, m, 0, 0.02 + i * (o.h / n), o.d / 2); B(g, 0.12, 0.015, 0.02, 0.004, black(), 0, (i + 0.65) * (o.h / n), o.d / 2 + 0.01); } return g; }
function cornerDesk(o) {
  const g = new THREE.Group(), top = wood(o.wood || "oak"), m = black();
  B(g, o.w, 0.035, 0.65, 0.008, top, 0, 0.72, -o.d / 2 + 0.325);
  B(g, 0.65, 0.035, o.d - 0.65, 0.008, top, -o.w / 2 + 0.325, 0.72, 0.325);
  for (const [x, z] of [[o.w / 2 - 0.05, -o.d / 2 + 0.05], [o.w / 2 - 0.05, -o.d / 2 + 0.6], [-o.w / 2 + 0.05, o.d / 2 - 0.05], [-o.w / 2 + 0.6, o.d / 2 - 0.05], [-o.w / 2 + 0.05, -o.d / 2 + 0.05]]) B(g, 0.04, 0.72, 0.04, 0.005, m, x, 0, z);
  return g;
}
function monitor(o) {
  const g = new THREE.Group(), m = black();
  B(g, 0.22, 0.015, 0.16, 0.005, m, 0, 0, 0); B(g, 0.04, 0.16, 0.025, 0.005, m, 0, 0.015, -0.03);
  B(g, o.w, o.h - 0.15, 0.025, 0.006, m, 0, 0.14, -0.02);
  const scr = mesh(new THREE.PlaneGeometry(o.w - 0.02, o.h - 0.17), solid("#0E1424", { rough: 0.2 }), 0, 0.14 + (o.h - 0.15) / 2, -0.007); g.add(scr);
  return g;
}
function storageBench(o) { const g = new THREE.Group(), wd = wood(o.wood || "white"); B(g, o.w, o.h - 0.05, o.d, 0.01, wd, 0, 0, 0); B(g, o.w, 0.06, o.d, 0.025, fabric(o.color || "#8E8C92"), 0, o.h - 0.06, 0); const n = Math.max(2, Math.round(o.w / 0.4)); for (let i = 0; i < n; i++) B(g, o.w / n - 0.04, o.h - 0.17, 0.01, 0.004, wood(o.wood || "white", "#d9d2c8"), -o.w / 2 + (i + 0.5) * (o.w / n), 0.05, o.d / 2); return g; }
function wallHooks(o) { const g = new THREE.Group(), wd = wood(o.wood || "oak"); B(g, o.w, o.h, 0.02, 0.005, wd, 0, 0, -o.d / 2 + 0.01); const n = Math.max(3, Math.round(o.w / 0.15)); for (let i = 0; i < n; i++) { const h = mesh(new THREE.CylinderGeometry(0.008, 0.008, o.d - 0.02, 8), black(), -o.w / 2 + (i + 0.5) * (o.w / n), o.h / 2, 0.01); h.rotation.x = Math.PI / 2 - 0.3; g.add(h); } return g; }
function ironingBoard(o) {
  const g = new THREE.Group(), m = metal("#A9A9AE", 0.3);
  const shape = new THREE.Shape(); shape.moveTo(-o.w / 2, -o.d / 2); shape.lineTo(o.w / 2 - 0.25, -o.d / 2); shape.quadraticCurveTo(o.w / 2, 0, o.w / 2 - 0.25, o.d / 2); shape.lineTo(-o.w / 2, o.d / 2); shape.lineTo(-o.w / 2, -o.d / 2);
  const top = mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: false }), fabric(o.color || "#7FA7C9"), 0, o.h, 0); top.rotation.x = Math.PI / 2; g.add(top);
  for (const s of [-1, 1]) { const l = B(g, 0.02, o.h * 1.15, 0.02, 0.004, m, 0, 0, 0); l.rotation.z = s * 0.45; l.position.set(s * 0.05, o.h / 2, 0); }
  return g;
}
function mirrorCabinet(o) { const g = new THREE.Group(); B(g, o.w, o.h, o.d, 0.01, white(), 0, 0, 0); for (const s of [-1, 1]) B(g, o.w / 2 - 0.015, o.h - 0.03, 0.006, 0.003, solid("#D8E4EA", { rough: 0.02, metal: 1 }), s * (o.w / 4), 0.015, o.d / 2 + 0.001); return g; }
function treadmill(o) {
  const g = new THREE.Group(), m = solid("#2B2D33", { rough: 0.5 }), belt = solid("#1B1B1F", { rough: 0.9 });
  B(g, o.w, 0.16, o.d, 0.04, m, 0, 0, 0); B(g, o.w - 0.14, 0.012, o.d - 0.3, 0.004, belt, 0, 0.16, 0.05);
  for (const s of [-1, 1]) { const p = B(g, 0.05, 1.15, 0.05, 0.01, m, s * (o.w / 2 - 0.04), 0.1, -o.d / 2 + 0.12); p.rotation.x = -0.12; }
  B(g, o.w, 0.12, 0.25, 0.03, m, 0, 1.2, -o.d / 2 + 0.05);
  B(g, 0.3, 0.12, 0.01, 0.005, solid("#0E1424", { rough: 0.2, emissive: "#38BDF8", emissiveIntensity: 0.25 }), 0, 1.22, -o.d / 2 + 0.18);
  return g;
}
function exerciseBike(o) {
  const g = new THREE.Group(), m = solid("#2B2D33", { rough: 0.5 }), zb = -o.d / 2 + 0.12, zf = o.d / 2 - 0.12;
  // two feet on the floor, a low spine joining them, the seat post at the back and the handlebar column at the front
  B(g, 0.5, 0.05, 0.08, 0.02, m, 0, 0, zb); B(g, 0.5, 0.05, 0.08, 0.02, m, 0, 0, zf);
  B(g, 0.07, 0.07, o.d - 0.24, 0.02, m, 0, 0.05, 0);
  B(g, 0.06, 0.8, 0.06, 0.02, m, 0, 0.1, zb + 0.18);
  B(g, 0.06, 1.0, 0.06, 0.02, m, 0, 0.1, zf - 0.12);
  const wheel = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 28), metal("#A9A9AE", 0.3), 0, 0.34, zf - 0.32); wheel.rotation.z = Math.PI / 2; g.add(wheel);
  B(g, 0.22, 0.06, 0.3, 0.03, fabric("#1B1B1F"), 0, 0.9, zb + 0.18);
  B(g, 0.42, 0.04, 0.04, 0.02, m, 0, 1.1, zf - 0.12);
  return g;
}
function weightBench(o) {
  const g = new THREE.Group(), m = black(), f = fabric(o.color || "#1B1B1F");
  B(g, o.w, 0.08, o.d, 0.02, f, 0, 0.42, 0);
  for (const z of [-o.d / 2 + 0.12, o.d / 2 - 0.12]) { B(g, 0.05, 0.42, 0.05, 0.01, m, 0, 0, z); B(g, o.w + 0.16, 0.04, 0.05, 0.01, m, 0, 0, z); }
  return g;
}
function gardenSwing(o) {
  const g = new THREE.Group(), fr = solid("#45464C", { rough: 0.8 }), f = fabric(o.color || "#E9E4DA");
  for (const s of [-1, 1]) for (const z of [-1, 1]) { const l = B(g, 0.05, o.h, 0.05, 0.01, fr, s * (o.w / 2 - 0.05), 0, z * 0.45); l.rotation.x = -z * 0.2; l.position.z = z * 0.3; }
  B(g, o.w, 0.05, 0.05, 0.01, fr, 0, o.h - 0.05, 0);
  B(g, o.w - 0.4, 0.12, 0.55, 0.03, f, 0, 0.45, 0); B(g, o.w - 0.4, 0.5, 0.1, 0.03, f, 0, 0.55, -0.25);
  for (const s of [-1, 1]) C(g, 0.006, 0.006, o.h - 0.6, black(), s * (o.w / 2 - 0.25), 0.55, 0, 6);
  return g;
}
function outdoorDining(o) {
  const g = new THREE.Group(), fr = solid("#5A5550", { rough: 0.85 }), top = wood("ash");
  B(g, o.w * 0.55, 0.03, o.d * 0.5, 0.008, top, 0, 0.72, 0); legs(g, o.w * 0.55, o.d * 0.5, 0.72, 0.04, fr, 0.02);
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
    const x = sx * o.w * 0.14, z = sz * (o.d / 2 - 0.22);
    B(g, 0.42, 0.05, 0.42, 0.01, fr, x, 0.42, z); B(g, 0.42, 0.42, 0.04, 0.01, fr, x, 0.47, z + sz * 0.19);
    for (const lx of [-1, 1]) for (const lz of [-1, 1]) C(g, 0.014, 0.012, 0.42, fr, x + lx * 0.18, 0, z + lz * 0.18, 8);
  }
  return g;
}

// kind: [name, category, builder, default w, d, h, mount ("floor" | "wall" | "ceiling"), default elevation]
// ---------------------------------------------------------------- the building itself, and joinery made to fit a wall
// a structural column, floor to ceiling (o.h is set to the room's height when placed), square or round
function column(o) {
  const g = new THREE.Group(), m = solid(o.color || "#ECE8E0", { rough: 0.9 });
  if (o.round) C(g, o.w / 2, o.w / 2, o.h, m, 0, 0, 0, 40); else B(g, o.w, o.h, o.d, 0.004, m, 0, 0, 0);
  return g;
}
// a beam under the ceiling: o.w long, o.d wide, o.h deep; hangs down from the ceiling
function beam(o) { const g = new THREE.Group(); B(g, o.w, o.h, o.d, 0.004, solid(o.color || "#F2EFE9", { rough: 0.9 }), 0, -o.h, 0); return g; }
// a built-in wardrobe, wall to wall and floor to ceiling, with a top filler and a plinth
function fittedWardrobe(o) {
  const g = new THREE.Group(), wd = o.wood ? wood(o.wood) : solid(o.color || "#ECE8E0", { rough: 0.45, clear: 0.2 }), n = Math.max(2, Math.round(o.w / 0.5)), plinth = 0.08, top = 0.06;
  B(g, o.w, plinth, o.d - 0.05, 0.003, solid("#2A2A2E", { rough: 0.6 }), 0, 0, -0.025);
  B(g, o.w, o.h - plinth, o.d - 0.02, 0.003, wd, 0, plinth, -0.01);
  const dh = o.h - plinth - top - 0.01;
  for (let i = 0; i < n; i++) {
    const x = -o.w / 2 + (i + 0.5) * (o.w / n);
    B(g, o.w / n - 0.006, dh, 0.018, 0.002, wd, x, plinth + 0.005, o.d / 2 - 0.009);
    B(g, 0.012, Math.min(0.9, dh * 0.4), 0.02, 0.004, o.metal ? metal(o.metal) : metal("#1B1B1F"), x + (i % 2 ? -1 : 1) * (o.w / n / 2 - 0.05), plinth + dh * 0.35, o.d / 2 + 0.006);
  }
  return g;
}
// a TV wall: a panelled back as wide as the wall, a floating cabinet and a lit shelf
function tvWall(o) {
  const g = new THREE.Group(), back = o.wood ? wood(o.wood) : wood("walnut"), cab = solid(o.color || "#ECE8E0", { rough: 0.4, clear: 0.3 });
  const ph = Math.min(o.h, 2.6), slats = Math.max(4, Math.round(o.w / 0.09));
  for (let i = 0; i < slats; i++) B(g, o.w / slats - 0.012, ph, 0.025, 0.003, back, -o.w / 2 + (i + 0.5) * (o.w / slats), 0, -o.d / 2 + 0.0125);
  B(g, Math.min(o.w - 0.2, 2.4), 0.36, o.d - 0.05, 0.006, cab, 0, 0.22, 0.02);
  B(g, Math.min(o.w - 0.4, 1.8), 0.025, 0.25, 0.004, back, 0, 1.75, -o.d / 2 + 0.15);
  B(g, Math.min(o.w - 0.4, 1.8) - 0.04, 0.008, 0.01, 0.002, solid("#FFF3DC", { emissive: "#FFD9A0", emissiveIntensity: 1.6 }), 0, 1.742, -o.d / 2 + 0.25);
  return g;
}

export const LIBRARY = {
  column: ["Column", "Building", column, 0.4, 0.4, 2.8, "floor"],
  round_column: ["Round column", "Building", (o) => column(like(o, { round: true })), 0.4, 0.4, 2.8, "floor"],
  beam: ["Beam", "Building", beam, 3.0, 0.25, 0.4, "ceiling"],
  fitted_wardrobe: ["Built-in wardrobe", "Bedroom", fittedWardrobe, 2.4, 0.62, 2.8, "floor"],
  tv_wall: ["TV wall", "Living", tvWall, 3.0, 0.45, 2.6, "floor"],
  sideboard: ["Sideboard", "Living", sideboard, 1.6, 0.45, 0.8, "floor"],
  display_cabinet: ["Glass cabinet", "Living", displayCabinet, 0.8, 0.4, 1.9, "floor"],
  cube_shelf: ["Cube shelf", "Living", cubeShelf, 1.47, 0.39, 1.47, "floor"],
  wall_shelf: ["Wall shelf", "Living", wallShelf, 0.8, 0.22, 0.3, "wall", 1.5],
  chaise: ["Chaise longue", "Living", chaiseLongue, 0.75, 1.6, 0.8, "floor"],
  stool: ["Stool", "Living", stool, 0.38, 0.38, 0.45, "floor"],
  room_divider: ["Room divider", "Living", roomDivider, 1.6, 0.3, 1.75, "floor"],
  dining_round: ["Round dining table", "Dining", diningRound, 1.1, 1.1, 0.75, "floor"],
  bar_table: ["Bar table", "Dining", barTable, 0.7, 0.7, 1.05, "floor"],
  trolley: ["Trolley", "Dining", trolley, 0.45, 0.35, 0.78, "floor"],
  bunk_bed: ["Bunk bed", "Bedroom", bunkBed, 1.0, 2.0, 1.6, "floor"],
  cot: ["Baby cot", "Bedroom", cot, 0.66, 1.26, 0.9, "floor"],
  day_bed: ["Day bed", "Bedroom", dayBed, 0.9, 2.0, 0.85, "floor"],
  dressing_table: ["Dressing table", "Bedroom", dressingTable, 1.0, 0.45, 0.75, "floor"],
  clothes_rail: ["Clothes rail", "Bedroom", clothesRail, 1.2, 0.5, 1.75, "floor"],
  toy_storage: ["Toy storage", "Bedroom", toyStorage, 0.9, 0.35, 0.65, "floor"],
  kids_table: ["Children's table", "Bedroom", kidsTable, 0.8, 0.55, 0.48, "floor"],
  drawer_unit: ["Drawer unit", "Office", drawerUnit, 0.42, 0.5, 0.6, "floor"],
  shoe_cabinet: ["Shoe cabinet", "Hall", shoeCabinet, 0.8, 0.3, 1.0, "floor"],
  coat_rack: ["Coat stand", "Hall", coatRack, 0.45, 0.45, 1.8, "floor"],
  dishwasher: ["Dishwasher", "Kitchen", dishwasher, 0.6, 0.6, 0.86, "floor"],
  microwave: ["Microwave", "Kitchen", microwave, 0.5, 0.38, 0.3, "wall", 0.92],
  dryer: ["Tumble dryer", "Laundry", dryer, 0.6, 0.6, 0.85, "floor"],
  drying_rack: ["Drying rack", "Laundry", dryingRack, 1.1, 0.55, 0.95, "floor"],
  laundry_basket: ["Laundry basket", "Laundry", laundryBasket, 0.45, 0.45, 0.6, "floor"],
  bath_shelf: ["Bathroom shelf", "Bathroom", bathShelf, 0.6, 0.3, 1.4, "floor"],
  sun_lounger: ["Sun lounger", "Outdoor", sunLounger, 0.7, 1.95, 0.5, "floor"],
  parasol: ["Parasol", "Outdoor", parasol, 2.5, 2.5, 2.4, "floor"],
  outdoor_sofa: ["Outdoor sofa", "Outdoor", outdoorSofa, 1.9, 0.85, 0.75, "floor"],
  planter: ["Planter", "Outdoor", planter, 1.0, 0.4, 0.45, "floor"],
  bbq: ["Barbecue", "Outdoor", bbq, 1.1, 0.55, 1.1, "floor"],
  wall_art: ["Picture", "Decor", wallArt, 0.7, 0.03, 0.9, "wall", 1.2],
  fireplace: ["Fireplace", "Living", fireplace, 1.4, 0.35, 1.2, "floor"],
  radiator: ["Radiator", "Building", radiator, 1.0, 0.1, 0.6, "floor"],
  wall_socket: ["Wall socket", "Building", wallSocket, 0.146, 0.02, 0.086, "wall", 0.3],
  light_switch: ["Light switch", "Building", lightSwitch, 0.086, 0.02, 0.086, "wall", 1.2],
  roman_blind: ["Fabric blind", "Decor", romanBlind, 1.3, 0.1, 0.55, "wall", 1.75],
  fan_light: ["Ceiling fan with light", "Lights", fanLight, 1.3, 1.3, 0.4, "ceiling"],
  vase: ["Vase", "Decor", vase, 0.25, 0.25, 0.4, "floor"],
  wall_clock: ["Wall clock", "Decor", wallClock, 0.4, 0.05, 0.4, "wall", 1.8],
  stairs: ["Stairs", "Building", buildStairs, 1.0, 3.6, 2.8, "floor"],
  sofa: ["Sofa", "Living", (o) => sofa(o), 2.2, 0.95, 0.8, "floor"],
  classic_sofa: ["Classic buttoned sofa", "Living", (o) => sofa(o), 1.81, 0.82, 0.72, "floor"],
  carved_sofa: ["Carved palace sofa", "Living", (o) => sofa(o), 2.73, 0.92, 1.12, "floor"],
  classic_armchair: ["Classic armchair", "Living", armchair, 0.85, 0.77, 1.06, "floor"],
  classic_chair: ["Carved chair", "Living", armchair, 0.67, 0.66, 1.06, "floor"],
  steel_shelves: ["Steel and wood shelves", "Living", cubeShelf, 1.1, 0.5, 2.1, "floor"],
  shelf_drawers: ["Shelves with drawers", "Living", cubeShelf, 1.14, 0.49, 1.88, "floor"],
  classic_nightstand: ["Classic bedside table", "Bedroom", nightstand, 0.57, 0.42, 0.7, "floor"],
  sofa_l: ["Corner sofa", "Living", sofaL, 2.8, 1.6, 0.8, "floor"],
  armchair: ["Armchair", "Living", armchair, 0.8, 0.9, 0.9, "floor"],
  coffee_table: ["Coffee table", "Living", coffeeTable, 1.2, 0.65, 0.4, "floor"],
  coffee_round: ["Round coffee table", "Living", (o) => coffeeTable(like(o, { round: true })), 0.9, 0.9, 0.4, "floor"],
  side_table: ["Side table", "Living", sideTable, 0.45, 0.45, 0.55, "floor"],
  tv_unit: ["TV unit", "Living", tvUnit, 2.0, 0.42, 0.5, "floor"],
  tv: ["TV on the wall", "Living", tv, 1.45, 0.06, 0.84, "wall", 1.05],
  rug: ["Rug", "Living", rug, 2.4, 1.7, 0.01, "floor"],
  ottoman: ["Pouf", "Living", ottoman, 0.5, 0.5, 0.42, "floor"],
  bookshelf: ["Bookshelf", "Living", bookshelf, 0.9, 0.35, 1.9, "floor"],
  console: ["Console", "Living", consoleT, 1.2, 0.35, 0.8, "floor"],
  majlis_seat: ["Majlis seating", "Living", majlis, 4.0, 0.8, 0.6, "floor"],
  bench: ["Bench", "Living", bench, 1.4, 0.4, 0.45, "floor"],
  dining_table: ["Dining table", "Dining", diningTable, 1.8, 0.9, 0.75, "floor"],
  dining_chair: ["Dining chair", "Dining", diningChair, 0.46, 0.56, 0.95, "floor"],
  bar_stool: ["Bar stool", "Dining", barStool, 0.45, 0.52, 0.94, "floor"],
  bed_double: ["Double bed", "Bedroom", (o) => bed(o), 1.8, 2.2, 1.35, "floor"],
  bed_single: ["Single bed", "Bedroom", (o) => bed(o), 1.1, 2.1, 1.25, "floor"],
  nightstand: ["Bedside table", "Bedroom", nightstand, 0.5, 0.4, 0.54, "floor"],
  wardrobe: ["Wardrobe", "Bedroom", wardrobe, 1.8, 0.6, 2.2, "floor"],
  dresser: ["Chest of drawers", "Bedroom", dresser, 1.2, 0.5, 0.85, "floor"],
  desk: ["Desk", "Office", desk, 1.4, 0.7, 0.76, "floor"],
  office_chair: ["Office chair", "Office", officeChair, 0.58, 0.65, 0.95, "floor"],
  kitchen_base: ["Kitchen counter", "Kitchen", kitchenBase, 2.4, 0.62, 0.91, "floor"],
  kitchen_island: ["Kitchen island", "Kitchen", island, 2.0, 1.0, 0.92, "floor"],
  fridge: ["Fridge", "Kitchen", fridge, 0.9, 0.72, 1.85, "floor"],
  washing_machine: ["Washing machine", "Laundry", washer, 0.6, 0.6, 0.85, "floor"],
  bathtub: ["Bathtub", "Bathroom", bathtub, 1.7, 0.8, 0.55, "floor"],
  shower: ["Shower", "Bathroom", shower, 1.0, 1.0, 2.0, "floor"],
  toilet: ["Toilet", "Bathroom", toilet, 0.4, 0.65, 0.82, "floor"],
  basin: ["Basin and vanity", "Bathroom", basin, 0.8, 0.5, 0.85, "floor"],
  mirror: ["Mirror", "Bathroom", mirror, 0.8, 0.03, 1.0, "wall", 1.0],
  wall_cabinet: ["Wall cabinets", "Kitchen", wallCabinet, 1.2, 0.35, 0.7, "wall", 1.45],
  tall_cabinet: ["Tall cabinet", "Kitchen", tallCabinet, 0.6, 0.6, 2.3, "floor"],
  oven_tower: ["Oven tower", "Kitchen", ovenTower, 0.6, 0.6, 2.3, "floor"],
  cooker: ["Hob and oven", "Kitchen", cooker, 0.9, 0.62, 0.91, "floor"],
  kitchen_sink: ["Sink cabinet", "Kitchen", kitchenSink, 1.0, 0.62, 0.91, "floor"],
  hood: ["Cooker hood", "Kitchen", hood, 0.9, 0.3, 0.06, "wall", 1.55],
  basin_wall: ["Wall basin", "Bathroom", basinWall, 0.55, 0.45, 0.86, "floor"],
  mirror_led: ["LED mirror", "Bathroom", mirrorLed, 0.6, 0.03, 0.8, "wall", 1.1],
  towel_rail: ["Towel rail", "Bathroom", towelRail, 0.6, 0.08, 0.06, "wall", 1.2],
  exhaust_fan: ["Extractor fan", "Bathroom", exhaustFan, 0.22, 0.04, 0.22, "wall", 2.1],
  lounge_chair: ["Lounge chair", "Living", loungeChair, 0.85, 0.95, 0.95, "floor"],
  tv_stand: ["TV on its feet", "Living", tvFeet, 1.45, 0.25, 0.84, "wall", 0.5],
  wall_panels: ["Wall panelling", "Decor", wallPanels, 3.0, 0.02, 2.6, "wall", 0],
  mirror_round: ["Round mirror", "Decor", mirrorRound, 0.9, 0.03, 0.9, "wall", 0.9],
  floor_mirror: ["Leaning mirror", "Decor", floorMirror, 0.8, 0.3, 1.9, "floor"],
  plant: ["Plant", "Decor", plant, 0.6, 0.6, 1.3, "floor"],
  plant_small: ["Small plant", "Decor", (o) => plant(like(o, { h: 0.6 })), 0.35, 0.35, 0.6, "floor"],
  tree: ["Tree", "Outdoor", tree, 1.8, 1.8, 3.0, "floor"],
  floor_lamp: ["Floor lamp", "Lights", floorLamp, 0.4, 0.4, 1.6, "floor"],
  pendant_lamp: ["Pendant lamp", "Lights", pendant, 0.45, 0.45, 0.8, "ceiling"],
  chandelier: ["Chandelier", "Lights", chandelier, 1.0, 1.0, 0.9, "ceiling"],
  sofa_bed: ["Sofa bed", "Living", sofaBed, 2.0, 0.95, 0.85, "floor"],
  recliner: ["Recliner", "Living", recliner, 0.85, 0.95, 1.0, "floor"],
  nesting_tables: ["Nesting tables", "Living", nestingTables, 0.9, 0.55, 0.5, "floor"],
  floor_cushion: ["Floor cushion", "Living", floorCushion, 0.6, 0.6, 0.12, "floor"],
  prayer_mat: ["Prayer mat", "Living", prayerMat, 0.7, 1.15, 0.01, "floor"],
  pet_bed: ["Pet bed", "Living", petBed, 0.7, 0.7, 0.2, "floor"],
  table_lamp: ["Table lamp", "Lights", tableLamp, 0.3, 0.3, 0.5, "floor"],
  wall_lamp: ["Wall lamp", "Lights", wallLamp, 0.2, 0.25, 0.25, "wall", 1.7],
  dining_bench: ["Dining bench", "Dining", diningBench, 1.4, 0.38, 0.46, "floor"],
  high_chair: ["High chair", "Dining", highChair, 0.55, 0.6, 1.0, "floor"],
  open_shelves: ["Open kitchen shelves", "Kitchen", openShelves, 1.2, 0.25, 0.5, "wall", 1.45],
  water_dispenser: ["Water dispenser", "Kitchen", waterDispenser, 0.32, 0.32, 1.3, "floor"],
  coffee_machine: ["Coffee machine", "Kitchen", coffeeMachine, 0.25, 0.4, 0.36, "wall", 0.91],
  filing_cabinet: ["Filing cabinet", "Office", filingCabinet, 0.45, 0.6, 1.0, "floor"],
  corner_desk: ["Corner desk", "Office", cornerDesk, 1.6, 1.6, 0.76, "floor"],
  monitor: ["Computer screen", "Office", monitor, 0.62, 0.22, 0.5, "wall", 0.76],
  storage_bench: ["Storage bench", "Hall", storageBench, 0.9, 0.4, 0.5, "floor"],
  wall_hooks: ["Wall hooks", "Hall", wallHooks, 0.6, 0.12, 0.1, "wall", 1.6],
  ironing_board: ["Ironing board", "Laundry", ironingBoard, 1.25, 0.38, 0.85, "floor"],
  mirror_cabinet: ["Mirror cabinet", "Bathroom", mirrorCabinet, 0.6, 0.15, 0.7, "wall", 1.2],
  treadmill: ["Treadmill", "Fitness", treadmill, 0.8, 1.8, 1.35, "floor"],
  exercise_bike: ["Exercise bike", "Fitness", exerciseBike, 0.55, 1.0, 1.25, "floor"],
  weight_bench: ["Weight bench", "Fitness", weightBench, 0.3, 1.2, 0.5, "floor"],
  garden_swing: ["Garden swing", "Outdoor", gardenSwing, 1.8, 1.3, 1.9, "floor"],
  outdoor_dining: ["Outdoor table set", "Outdoor", outdoorDining, 1.6, 1.6, 0.9, "floor"],
};
// what devices look like
export const DEVICE_LOOKS = {
  pendant: pendant, chandelier: chandelier, spots: spots, flush: flush, floor: floorLamp,
  ac: (o) => acSplit({ w: 0.95, d: 0.24, h: 0.3, ...o }), fan: ceilingFan, speaker, vacuum, person,
};
export const CATEGORIES = ["Building", "Living", "Dining", "Bedroom", "Office", "Hall", "Kitchen", "Laundry", "Bathroom", "Fitness", "Decor", "Lights", "Outdoor"];

export function dims(it) {
  const L = LIBRARY[it.kind]; if (!L) return { w: 0.5, d: 0.5, h: 0.5 };
  return { w: it.w || L[3], d: it.d || L[4], h: it.h || L[5], mount: it.mount || L[6], z: it.z ?? L[7] ?? 0 };
}
export function build(it, seen) {
  const L = LIBRARY[it.kind]; if (!L) return new THREE.Group();
  const d = dims(it), o = { ...it, ...d }, was = cur; cur = { it, slots: new Map(), flag: null, tag: null };
  for (const k in LINKED) { const v = o[k]; Object.defineProperty(o, k, { get() { if (cur) cur.flag = k; return v; }, enumerable: true, configurable: true }); }
  let g; try { g = L[2](o); if (seen) for (const [m, q] of cur.slots) seen.set(m, q); } finally { cur = was; }
  g.userData.item = it.id;
  if (it.kind === "stairs") finish(g, it);
  return g;
}
// a piece's own finishes: its wood, its metal (legs, handles, frames) and your own material on its fabric
function finish(g, it) {
  if (!it.wood && !it.metal && !it.mat) return;
  const own = it.mat ? ownMaterial(it.mat) : null;
  g.traverse((o) => {
    if (!o.isMesh) return;
    const swap = (m) => {
      if (!m) return m;
      if (it.wood && m.userData?.wood) return wood(it.wood);
      if (it.metal && m.metalness === 1 && !m.emissive?.getHex?.()) return metal(it.metal, m.roughness);
      if (own && m.sheen > 0) return own;
      return m;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
}

// shapes and styles a piece can be made in: kind -> [[key, title, [[value, name]…]]…] (kept in item.opt)
const HEADS = ["head", "Headboard", [["", "Padded"], ["channel", "Padded channels"], ["wood", "Wood"], ["slats", "Wooden slats"], ["none", "None"]]], BEDDING = ["bedding", "Bedding", [["", "Comforter"], ["tucked", "Tucked in"]]], THROW = ["throw", "Throw at the foot", [["", "None"], ["1", "With a throw"]]];
const FRONTS = ["front", "Cabinet doors", [["", "Framed"], ["flat", "Flat"], ["fluted", "Fluted"]]], GRIPS = ["grip", "Handles", [["", "Bar"], ["none", "None"]]];
export const OPTIONS = {
  bed_double: [HEADS, BEDDING, THROW], bed_single: [HEADS, BEDDING, THROW],
  rug: [["shape", "Shape", [["", "With a fringe"], ["plain", "Straight edge"], ["round", "Round"]]]],
  ...Object.fromEntries(["kitchen_base", "kitchen_island", "kitchen_sink", "wardrobe", "nightstand", "basin"].map((k) => [k, [FRONTS, GRIPS]])),
};
// the parts of a piece that can have their own colour, biggest first: [{ id, type, name }]
const PART_NAMES = {
  bed: { color: "Comforter", sheet: "Sheet", pillows: "Pillows", head: "Headboard and frame", wood: "Legs", throw: "Throw at the foot" },
  bunk_bed: { "fabric:#F2EFE8": "Mattress and pillows", "fabric:#8FA08A": "Comforter", wood: "Frame" },
  seat: { color: "Fabric", cushions: "Cushions", wood: "Legs", "wood:walnut": "Legs" },
  kitchen: { color: "Lower cabinets", color2: "Upper cabinets", "stone:top": "Worktop", "paint:tiles": "Wall tiles", wood: "Wooden front" },
  rug: { color: "Rug", edge: "Edge", fringe: "Fringe" }, majlis_seat: { color: "Seat", color2: "Back and arms", "fabric:#E8D9B8": "Cushions" },
};
const FAMILY = { bed_double: "bed", bed_single: "bed", kitchen_base: "kitchen", kitchen_island: "kitchen", cooker: "kitchen", kitchen_sink: "kitchen" };
const TYPE_NAMES = { fabric: "Fabric", pile: "Fabric", wood: "Wood", metal: "Metal", paint: "Body", stone: "Stone" };
export function partsOf(it) {
  const seen = new Map(), g = build(it, seen), area = new Map(), b = new THREE.Box3(), s = new THREE.Vector3(); g.updateMatrixWorld(true);
  g.traverse((o) => { if (!o.isMesh) return; b.setFromObject(o).getSize(s); const a = s.x * s.y + s.y * s.z + s.x * s.z; for (const m of [].concat(o.material)) { const q = seen.get(m); if (q) { const e = area.get(q.id) || { ...q, a: 0 }; e.a += a; area.set(q.id, e); } } });
  const all = [...area.values()], sum = all.reduce((x, e) => x + e.a, 0) || 1, names = { ...(PART_NAMES[it.kind] || PART_NAMES[FAMILY[it.kind]] || PART_NAMES.seat) }, used = {};
  const main = PART_NAMES[it.kind] || FAMILY[it.kind], keep = all.filter((e) => e.id === "handles" || names[e.id] || it.parts?.[e.id] || LINKED[e.id] || e.a / sum > 0.05).sort((x, y) => y.a - x.a).filter((e, i, l) => e.id === "handles" || names[e.id] || it.parts?.[e.id] || LINKED[e.id] || !(l.length > 1 && e.type === "paint" && /#[0-3][0-9A-F][0-3][0-9A-F][0-3]/.test(e.id))).slice(0, 6);
  return keep.map((e) => { let name = e.id === "handles" ? "Handles" : (e.type === "fabric" || main || !LINKED[e.id] ? names[e.id] : null) || TYPE_NAMES[e.type]; if (name === "Legs" && e.a / sum > 0.35) name = "Wood"; if (name === "Body" && used.Body) name = "Detail"; const n = (used[name] = (used[name] || 0) + 1); return { id: e.id, type: e.type, name, n, base: e.base }; });
}

// Real scanned plants and trees (Poly Haven, CC0), shipped with the integration as small files.
// Loaded only when they are needed, once per screen, then copied for every tree or pot that uses them.
import * as THREE from "three";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

export const MODEL_BASE = { url: new URL("../models/", import.meta.url).href };
// name: [file, its own height in metres before scaling]
export const MODELS = {
  oak: "tree_small_02", olive: "island_tree_02",
  potted: "potted_plant_01", potted2: "potted_plant_02", calathea: "calathea_orbifolia_01", pachira: "pachira_aquatica_01", succulent: "potted_plant_04",
};
// real furniture standing in for the simple pieces: [file, turn in degrees so its front faces the piece's front]
// plants are always the scanned ones
export const SKINS = { plant: ["potted", "pachira", "potted2"], plant_small: ["calathea", "succulent", "potted2"], tree: ["pachira"] };
export const FURNITURE = {
  armchair: ["modern_arm_chair_01", 0], lounge_chair: ["mid_century_lounge_chair", 0], dining_chair: ["dining_chair_02", 0],
  ottoman: ["Ottoman_01", 0], coffee_table: ["modern_coffee_table_01", 90], coffee_round: ["coffee_table_round_01", 0],
  side_table: ["side_table_01", 0], dining_round: ["round_wooden_table_01", 0], dining_table: ["wooden_table_02", 0],
  sideboard: ["modern_wooden_cabinet", 0], tv_unit: ["modern_wooden_cabinet", 0], cube_shelf: ["wooden_display_shelves_01", -90],
  outdoor_dining: ["outdoor_table_chair_set_01", 0],
  // real products scanned by Amazon (Amazon Berkeley Objects, CC BY 4.0)
  classic_sofa: ["sofa_02", 0], carved_sofa: ["sofa_03", 0], classic_armchair: ["ArmChair_01", 0], classic_chair: ["GreenChair_01", 0], steel_shelves: ["steel_frame_shelves_01", 0], shelf_drawers: ["drawer_cabinet", 0], classic_nightstand: ["ClassicNightstand_01", 0], wall_clock: ["wall_clock", 0], vase: ["ceramic_vase_02", 0],
  sofa: ["abo_B07QFP4ZN5", 0], sofa_l: ["abo_B07BWK59ND", 0],
  dresser: ["abo_B075YZ16V7", 0], bar_stool: ["abo_B07TXPXV12", 0],
  office_chair: ["abo_B082BLFMRC", 0], desk: ["abo_B07B7DL32P", 0],
};
const cache = new Map();
let loaderP = null;
function loader() {
  loaderP ||= Promise.all([import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js")]).then(([{ GLTFLoader }, { MeshoptDecoder }]) => {
    const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); return l;
  });
  return loaderP;
}
// the model, standing on the floor at the middle; geometry and materials are shared by every copy
export function loadModel(key) {
  const file = MODELS[key] || key;
  if (!cache.has(file)) cache.set(file, (async () => {
    try {
      const l = await loader(), gltf = await l.loadAsync(`${MODEL_BASE.url}${file}.glb`), s = gltf.scene;
      s.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(s), c = box.getCenter(new THREE.Vector3());
      const root = new THREE.Group(); s.position.set(-c.x, -box.min.y, -c.z); root.add(s);
      s.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true; o.geometry.userData.kept = true;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          m.userData.shared = true;
          // leaves are cut-outs: sharp edges, both sides, no sorting problems
          // (soft-edged leaves made for blending keep most of their edge: a low cut-off)
          if (m.transparent) { m.transparent = false; m.alphaTest = 0.18; m.depthWrite = true; }
          if (m.alphaTest > 0) m.side = THREE.DoubleSide;
          if (m.map) m.map.anisotropy = 4;
        }
      });
      root.userData.size = box.getSize(new THREE.Vector3());
      return root;
    } catch (e) { console.warn("Roost Atelier: model not loaded", file, e?.message || e); return null; }
  })());
  return cache.get(file);
}
// a copy at a given height (and, if asked, its own geometry so it can carry its own stored light)
export async function modelCopy(key, height, { ownGeometry = false, materials } = {}) {
  const m = await loadModel(key); if (!m) return null;
  const c = m.clone(true), k = height / (m.userData.size.y || 1);
  c.scale.setScalar(k); c.userData.size = m.userData.size.clone().multiplyScalar(k);
  c.traverse((o) => {
    if (!o.isMesh) return;
    if (ownGeometry) { o.geometry = o.geometry.clone(); delete o.geometry.userData.kept; }
    if (materials) o.material = Array.isArray(o.material) ? o.material.map(materials) : materials(o.material);
  });
  return c;
}
// a real piece made exactly w × d × h (front towards +z), with its own geometry. Only the middle of the piece is
// stretched: the outer edges (legs, arms, frames, a table top's thickness) keep their real size, so a longer
// table gets a longer top, not fatter legs.
// a tall unit wider than the real one is made of several real units side by side (a wide wardrobe gets more doors,
// not wider ones)
export async function fitPiece(F, w, d, h) {
  const [file, yaw, opt = {}] = F;
  if (opt.tile) {
    const m = await loadModel(file); if (!m) return null;
    const sz = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()), mw = yaw % 180 ? sz.z : sz.x, n = Math.max(1, Math.round(w / mw));
    if (n > 1) {
      const g = new THREE.Group();
      for (let i = 0; i < n; i++) { const p = await fitModel(file, yaw, w / n - 0.004, d, h); if (!p) return null; p.position.x = -w / 2 + (i + 0.5) * (w / n); g.add(p); }
      return g;
    }
  }
  return fitModel(file, yaw, w, d, h);
}
function finer(geo) {
  const P = geo.attributes.position, I = geo.index, n = (I ? I.count : P.count) / 3; if (n > 9000) return geo;
  const at = (i) => (I ? I.getX(i) : i), len = (i, j) => Math.hypot(P.getX(i) - P.getX(j), P.getY(i) - P.getY(j), P.getZ(i) - P.getZ(j));
  let long = 0; for (let t = 0; t < n; t++) { const a = at(t * 3), b = at(t * 3 + 1), c = at(t * 3 + 2); if (Math.max(len(a, b), len(b, c), len(c, a)) > 0.3) long++; }
  if (!long) return geo;
  const out = mergeVertices(new TessellateModifier(0.18, 7).modify(geo)); out.computeBoundingBox(); out.computeBoundingSphere(); return out;
}
export async function fitModel(file, yaw, w, d, h) {
  const m = await loadModel(file); if (!m) return null;
  m.updateMatrixWorld(true);
  const turn = new THREE.Matrix4().makeRotationY((yaw * Math.PI) / 180), parts = [];
  const box = new THREE.Box3();
  m.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone(); delete geo.userData.kept;
    // the files store points as compact whole numbers: turned back into plain numbers before they are moved
    for (const k of ["position", "normal"]) {
      const a = geo.attributes[k]; if (!a || (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && !a.normalized)) continue;
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
      geo.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
    }
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(turn, o.matrixWorld));
    geo.computeBoundingBox(); box.union(geo.boundingBox); parts.push([geo, o.material]);
  });
  const lo = box.min, size = box.getSize(new THREE.Vector3()), want = [w, h, d], has = [size.x, size.y, size.z];
  // per axis: how much is kept at each end (a fifth of the piece, at most 18 cm; tall pieces keep less of their height)
  const keep = has.map((s, a) => Math.min(s * (a === 1 ? 0.12 : 0.2), 0.18, want[a] * 0.45));
  const map = (v, a) => {
    const t = v - lo.getComponent(a), S = has[a], W = want[a], k = keep[a];
    if (S < 1e-4) return W / 2;
    if (W <= S || k <= 0) return (t * W) / S; // smaller than the real one: shrink evenly
    if (t <= k) return t; if (t >= S - k) return W - (S - t);
    return k + ((t - k) * (W - 2 * k)) / (S - 2 * k);
  };
  const g = new THREE.Group();
  for (const [geo, mat] of parts) {
    const P = geo.attributes.position, N = geo.attributes.normal;
    const s = has.map((S, a) => { const W = want[a], k = keep[a]; return W <= S || k <= 0 ? W / S : (W - 2 * k) / (S - 2 * k); });
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      // the stretch changes the slope of surfaces in the middle part: their normals are bent to match
      if (N) {
        const f = [x, y, z].map((v, a) => { const t = v - lo.getComponent(a); return t > keep[a] && t < has[a] - keep[a] ? s[a] : (want[a] <= has[a] ? s[a] : 1); });
        const nx = N.getX(i) / f[0], ny = N.getY(i) / f[1], nz = N.getZ(i) / f[2], l = Math.hypot(nx, ny, nz) || 1;
        N.setXYZ(i, nx / l, ny / l, nz / l);
      }
      P.setXYZ(i, map(x, 0) - w / 2, map(y, 1), map(z, 2) - d / 2);
    }
    if (geo.attributes.tangent) geo.deleteAttribute("tangent");
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(finer(geo), mat); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
  }
  return g;
}

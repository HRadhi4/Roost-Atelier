// Real scanned plants and trees (Poly Haven, CC0), shipped with the integration as small files.
// Loaded only when they are needed, once per screen, then copied for every tree or pot that uses them.
import * as THREE from "three";

export const MODEL_BASE = { url: new URL("../models/", import.meta.url).href };
// name: [file, its own height in metres before scaling]
export const MODELS = {
  oak: "tree_small_02", olive: "island_tree_02",
  potted: "potted_plant_01", potted2: "potted_plant_02", calathea: "calathea_orbifolia_01", pachira: "pachira_aquatica_01", succulent: "potted_plant_04",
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

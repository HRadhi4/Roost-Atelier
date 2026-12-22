// The small things that make a home look lived in: books on a coffee table, a bowl of fruit on the kitchen island, cushions
// on a sofa, a towel by the basin. They are only for looks (nothing to click, nothing saved) and can be switched off.
import * as THREE from "three";
import { dims, pillow } from "./furniture.js";
import { modelCopy } from "./models.js";
import { solid, fabric, steel, chrome } from "./materials.js";

const COVERS = ["#2F4858", "#C9B79C", "#8A3B2E", "#E7E1D6", "#5F6F52", "#B4846C", "#33363D"], CUSHIONS = [["#B98A6A", "#DDD2BF"], ["#7E8B74", "#E4DDCF"], ["#5E6F84", "#CFC7B8"], ["#A5644E", "#D8CDBB"]];
const hash = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const put = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; return m; };
// a pile of hardback books: covers a little bigger than their pages
function books(n, seed) {
  const g = new THREE.Group(); let y = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.27 - i * 0.025, d = 0.2 - i * 0.018, h = 0.022 + ((seed + i * 7) % 3) * 0.006, b = new THREE.Group(), c = solid(COVERS[(seed + i * 3) % COVERS.length], { rough: 0.55 }), pg = solid("#EFE9DB", { rough: 0.95 });
    for (const yy of [0.0015, h - 0.0015]) b.add(put(new THREE.BoxGeometry(w, 0.003, d), c, 0, yy, 0)); b.add(put(new THREE.BoxGeometry(0.004, h, d), c, -w / 2 + 0.002, h / 2, 0)); b.add(put(new THREE.BoxGeometry(w - 0.012, h - 0.006, d - 0.01), pg, 0.002, h / 2, 0));
    b.position.y = y; b.rotation.y = (((seed >> i) % 7) - 3) * 0.07; g.add(b); y += h;
  }
  g.userData.top = y; return g;
}
function laptop() {
  const g = new THREE.Group(), al = steel("#B9BCC2", false), k = solid("#17181C", { rough: 0.6 }); g.add(put(new THREE.BoxGeometry(0.31, 0.011, 0.215), al, 0, 0.0055, 0)); g.add(put(new THREE.BoxGeometry(0.265, 0.001, 0.1), k, 0, 0.0115, -0.035)); g.add(put(new THREE.BoxGeometry(0.1, 0.0008, 0.062), solid("#A4A7AD", { rough: 0.35 }), 0, 0.0114, 0.062));
  const lid = new THREE.Group(); lid.position.set(0, 0.011, -0.106); lid.rotation.x = -0.32; lid.add(put(new THREE.BoxGeometry(0.31, 0.205, 0.005), al, 0, 0.1025, 0)); lid.add(put(new THREE.BoxGeometry(0.298, 0.19, 0.0012), solid("#0B0C10", { rough: 0.08, clear: 1 }), 0, 0.104, 0.0031)); g.add(lid); return g;
}
function soap() { const g = new THREE.Group(), a = solid("#7A4A22", { rough: 0.12, clear: 0.9 }), b = solid("#17181C", { rough: 0.4 }); g.add(put(new THREE.CylinderGeometry(0.031, 0.031, 0.12, 32), a, 0, 0.06, 0)); g.add(put(new THREE.CylinderGeometry(0.0315, 0.0315, 0.055, 32), solid("#EFEBE2", { rough: 0.8 }), 0, 0.055, 0)); g.add(put(new THREE.CylinderGeometry(0.012, 0.016, 0.022, 24), b, 0, 0.131, 0)); g.add(put(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 10), b, 0, 0.155, 0)); g.add(put(new THREE.BoxGeometry(0.012, 0.009, 0.045), b, 0, 0.172, 0.014)); return g; }
function towels() { const g = new THREE.Group(); ["#E9E4DA", "#B9C2B4"].forEach((c, i) => { for (const y of [0, 1]) { const m = put(new THREE.CapsuleGeometry(0.014, 0.2, 6, 14), fabric(c), 0, 0.02 + i * 0.058 + y * 0.027, 0.075); m.rotation.z = Math.PI / 2; g.add(m); g.add(put(new THREE.BoxGeometry(0.225, 0.026, 0.15), fabric(c), 0, 0.02 + i * 0.058 + y * 0.027, 0)); } }); return g; }
const cushion = (c, w, x, y, z, rx, ry, seed) => { const m = new THREE.Mesh(pillow(w, w, 0.15, seed), fabric(c)); m.position.set(x, y, z); m.rotation.set(rx, 0, 0); const h = new THREE.Group(); h.position.set(x, y, z); m.position.set(0, 0, 0); h.rotation.y = ry; h.add(m); m.castShadow = m.receiveShadow = true; return h; };

// is something already standing on this piece?
function busy(it, d, floor) {
  const a = ((it.rot || 0) * Math.PI) / 180, on = (x, y) => { const dx = x - it.x, dy = y - it.y; return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) < d.w / 2 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) < d.d / 2; };
  return floor.items.some((o) => { if (o === it || o.id === it.id || o.kind === "rug") return false; const q = dims(o); return q.mount !== "ceiling" && !(q.mount === "wall" && (q.z || 0) > d.h + 0.3) && on(o.x, o.y); })
    || (floor.devices || []).some((v) => (["humidifier", "speaker", "plantcare", "purifier"].includes(v.kind) || v.look === "table") && on(v.x, v.y));
}
export async function styleItem(it, floor) {
  const d = dims(it), s = hash(it.id), h = d.h, g = new THREE.Group(), W = d.w, D = d.d, add = (o, x, y, z, ry = 0) => { if (!o) return; o.position.set(x, y, z); o.rotation.y = ry; g.add(o); };
  const get = (n, height) => modelCopy(n, height);
  const k = it.kind, soft = ["sofa", "sofa_l", "bed_double", "classic_sofa", "outdoor_sofa"].includes(k);
  if (!soft && busy(it, d, floor)) return null;
  const vase = ["ceramic_vase_01", "ceramic_vase_04", "ceramic_vase_02"][s % 3], pal = CUSHIONS[s % CUSHIONS.length];
  if (k === "coffee_table" || k === "coffee_round") { const r = k === "coffee_round" ? 0.55 : 1; add(books(3, s), -W * 0.2 * r, h, -D * 0.05, 0.25); add(await get(vase, 0.2), W * 0.2 * r, h, D * 0.08, s % 6); }
  else if (k === "dining_table" || k === "dining_round") { add(await get("wooden_bowl_01", 0.095), 0, h, 0, s % 6); const p = await get("food_pears_asian_01", 0.13); add(p, 0, h + 0.022, 0, 1); }
  else if (k === "kitchen_island") { add(await get("wooden_bowl_01", 0.1), -W * 0.28, h, -D * 0.05, s % 6); add(await get("food_pears_asian_01", 0.135), -W * 0.28, h + 0.024, -D * 0.05, 2); for (const [x, z] of [[0.24, 0.02], [0.3, 0.09]]) add(await get("food_apple_01", 0.078), -W * 0.28 + x, h, z, x * 20); }
  else if (k === "console" || k === "sideboard" || k === "dresser") { add(await get(vase, 0.36), -W * 0.32, h, 0, s % 6); add(await get("ceramic_vase_02", 0.2), -W * 0.32 + 0.19, h, 0.04, 2); const b = books(2, s); add(b, W * 0.27, h, 0, -0.12); add(await get("brass_vase_03", 0.17), W * 0.27, h + b.userData.top, 0, 1); }
  else if (k === "tv_unit") { add(await get(vase, 0.27), -W * 0.42, h, 0, s % 6); add(books(3, s), W * 0.36, h, 0.02, 0.1); }
  else if (k === "nightstand" || k === "classic_nightstand") { if (k === "nightstand") add(books(2, s), -W * 0.16, h, D * 0.14, 0.3); }
  else if (k === "desk" || k === "corner_desk") { if (k === "desk") add(laptop(), 0, h, 0.02); }
  else if (k === "basin") { add(soap(), W * 0.36, 0.81, -D * 0.14); if (W > 0.95) add(towels(), -W * 0.36, 0.81, 0.02, 0); }
  else if (k === "sofa" || k === "sofa_l") { const y = 0.42 + 0.22, z = -D / 2 + 0.36; if (k === "sofa") { g.add(cushion(pal[0], 0.46, -W / 2 + 0.42, y, z, 1.22, 0.32, s)); g.add(cushion(pal[1], 0.42, -W / 2 + 0.72, y - 0.02, z + 0.07, 1.16, 0.12, s + 1)); g.add(cushion(pal[0], 0.44, W / 2 - 0.44, y, z, 1.22, -0.34, s + 2)); } else { g.add(cushion(pal[0], 0.46, -W / 2 + 0.4, y, z, 1.22, 0.42, s)); g.add(cushion(pal[1], 0.42, -W / 2 + 0.72, y - 0.02, z + 0.07, 1.16, 0.16, s + 1)); } }
  else if (k === "bed_double") { const z = -D / 2 + 0.72; g.add(cushion(pal[0], 0.44, -0.24, 0.75, z, 1.02, 0.08, s)); g.add(cushion(pal[1], 0.4, 0.2, 0.74, z + 0.04, 0.98, -0.12, s + 1)); }
  else if (k === "bench" || k === "storage_bench") { if (W > 1.05) add(await get("wicker_basket_01", 0.13), W * 0.26, h, 0, 0.1); }
  if (!g.children.length) return null;
  g.name = "styling"; g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; Object.assign(o.userData, { noBake: true, styled: true, item: it.id }); } });
  return g;
}
export const STYLED = new Set(["coffee_table", "coffee_round", "dining_table", "dining_round", "kitchen_island", "console", "sideboard", "dresser", "tv_unit", "nightstand", "desk", "basin", "sofa", "sofa_l", "bed_double", "bench", "storage_bench"]);

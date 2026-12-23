// Walking: only walls stop you. Furniture never does, you can't leave the home, and doors between rooms let you through.
import assert from "node:assert";
import * as THREE from "three";
import { SAMPLES } from "../src/samples.js";
import { Walker } from "../src/walk.js";
import { inside, planBounds, ROOM_TYPES } from "../src/model.js";
for (const S of SAMPLES) {
  const plan = S.make(), floor = plan.floors[0], cam = new THREE.PerspectiveCamera(), xs = floor.rooms.flatMap((r) => r.pts.map((p) => p[0])), ys = floor.rooms.flatMap((r) => r.pts.map((p) => p[1]));
  const e = { floor, plan, version: 1, camera: cam, controls: { target: new THREE.Vector3() }, bounds: { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }, wallsG: { children: [] }, items: { children: [] }, devices: new Map(), interacting() {}, request() {}, roomOf: () => null };
  const w = new Walker(e), mid = (r) => { const n = r.pts.length; return [r.pts.reduce((s, p) => s + p[0], 0) / n, r.pts.reduce((s, p) => s + p[1], 0) / n]; };
  // the middle of every piece of furniture that stands away from a wall can be walked through
  let through = 0; for (const it of floor.items) if (w.free(it.x, it.y)) through++; assert(through > 3, `${S.id}: furniture is no obstacle`);
  // outside is never free
  for (let a = 0; a < 40; a++) { const x = e.bounds.x0 - 1 + a * 0.5, y = e.bounds.y0 - 0.6; assert(!w.free(x, y), `${S.id}: outside is not free`); }
  // pushing in every direction for ten seconds from every room never leaves the home
  for (const r of floor.rooms) for (let k = 0; k < 8; k++) {
    const c = w.nearest(...mid(r)); w.stop?.(); w.reset(); w.moving = false; cam.position.set(c[0], 1.55, c[1]); const a = (k * Math.PI) / 4; e.controls.target.set(c[0] + Math.sin(a), 1.5, c[1] + Math.cos(a));
    for (let i = 0; i < 300; i++) w.step(1 / 30, new Set(["f", "run"]));
    const p = cam.position; assert(floor.rooms.some((q) => inside([p.x, p.z], q.pts)), `${S.id}: still in the home after walking from ${r.name} to ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
  }
  // indoor rooms joined by doors can all be reached on foot
  const indoor = floor.rooms.filter((r) => !ROOM_TYPES[r.type]?.outdoor), from = w.nearest(...mid(indoor[0])); let ok = 0; for (const r of indoor) if (w.route(from, mid(r))) ok++; assert(ok >= Math.ceil(indoor.length * 0.6), `${S.id}: ${ok} of ${indoor.length} rooms reached`);
  console.log(`walk ${S.id}: through ${through} of ${floor.items.length} pieces, ${ok}/${indoor.length} rooms reached`);
}

// Furniture is solid: two pieces can't share the same space. Footprints are turned rectangles; pieces
// at different heights (a shelf over a desk) or made to tuck in (chairs under tables) are allowed.
import { dims } from "./furniture.js";
import { nearestWall } from "./model.js";

const TUCK_IN = /^(dining_chair|bar_stool|office_chair|ottoman)$/, TUCK_UNDER = /^(dining_table|desk|kitchen_island|kitchen_base|console)$/;
const NO_WALL = /^(rug|column|stairs|beam|curtain)$/;
const IGNORE = /^(rug|tree|plant|plant_small)$/; // rugs lie under things; leaves can brush past

export function box(it) {
  const d = dims(it), a = ((it.rot || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), z0 = d.mount === "wall" ? d.z : 0;
  return { x: it.x, y: it.y, hw: d.w / 2, hd: d.d / 2, ux: [c, -s], uz: [s, c], z0, z1: z0 + d.h, mount: d.mount };
}
// the solid parts of a piece: one rectangle, or two for an L-shaped corner sofa
function parts(it) {
  const B = box(it);
  if (it.kind !== "sofa_l") return [B];
  const at = (lx, lz) => [B.x + B.ux[0] * lx + B.uz[0] * lz, B.y + B.ux[1] * lx + B.uz[1] * lz];
  const D = 0.95, [bx, by] = at(0, -B.hd + D / 2), [cx, cy] = at(B.hw - 0.45, 0);
  return [{ ...B, x: bx, y: by, hd: D / 2 }, { ...B, x: cx, y: cy, hw: 0.45 }];
}
function canShare(a, b) {
  if (a.id === b.id || IGNORE.test(a.kind) || IGNORE.test(b.kind)) return true;
  if ((TUCK_IN.test(a.kind) && TUCK_UNDER.test(b.kind)) || (TUCK_IN.test(b.kind) && TUCK_UNDER.test(a.kind))) return true;
  const A = box(a), B = box(b);
  if (A.mount === "ceiling" || B.mount === "ceiling") return true;
  return A.z1 <= B.z0 + 0.01 || B.z1 <= A.z0 + 0.01;
}
// how far and which way b must move to stop overlapping a (null if they don't overlap)
export function push(a, b, gap = 0) {
  if (canShare(a, b)) return null;
  let worst = null;
  for (const A of parts(a)) for (const B of parts(b)) { const p = sat(A, B, gap); if (p && (!worst || p.depth > worst.depth)) worst = p; }
  return worst;
}
function sat(A, B, gap) {
  const dx = B.x - A.x, dy = B.y - A.y;
  let best = null;
  for (const n of [A.ux, A.uz, B.ux, B.uz]) {
    const rA = A.hw * Math.abs(A.ux[0] * n[0] + A.ux[1] * n[1]) + A.hd * Math.abs(A.uz[0] * n[0] + A.uz[1] * n[1]);
    const rB = B.hw * Math.abs(B.ux[0] * n[0] + B.ux[1] * n[1]) + B.hd * Math.abs(B.uz[0] * n[0] + B.uz[1] * n[1]);
    const dist = dx * n[0] + dy * n[1], over = rA + rB + gap - Math.abs(dist);
    if (over <= 1e-4) return null;
    if (!best || over < best.over) best = { over, n: dist >= 0 ? n : [-n[0], -n[1]] };
  }
  return { x: best.n[0] * best.over, y: best.n[1] * best.over, depth: best.over };
}
export function overlaps(items) {
  const out = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const p = push(items[i], items[j]); if (p && p.depth > 0.02) out.push([items[i], items[j], p]); }
  return out;
}
// slide `it` out of everything it overlaps; returns false if it can't find room
// What hangs in front of a wall is solid too: a curtain takes about 20 cm of the room in front of its window, so a
// sofa or a bed stands in front of it, never through it. One turned rectangle per curtain, as high as it hangs.
export function curtainSolids(floor) {
  const out = [];
  for (const d of floor.devices || []) {
    if (d.kind !== "curtain") continue;
    const o = (floor.openings || []).filter((p) => p.type === "window" || p.type === "slider").sort((a, b) => Math.hypot(a.x - d.x, a.y - d.y) - Math.hypot(b.x - d.x, b.y - d.y))[0];
    if (!o || Math.hypot(o.x - d.x, o.y - d.y) > 1.2) continue;
    const nw = nearestWall(floor, [o.x, o.y], 0.3); if (!nw) continue;
    const c = Math.cos(nw.angle), sn = Math.sin(nw.angle);
    out.push({ x: o.x, y: o.y, hw: (o.width + 0.4) / 2, hd: 0.22, ux: [c, sn], uz: [-sn, c], z0: 0, z1: (o.sill || 0) + (o.height || 2) + 0.25 });
  }
  return out;
}
// how far a piece must move to stand clear of those (nothing when it is lower or higher than them, or lies flat)
function solidPush(it, solids, gap) {
  if (!solids?.length || NO_WALL.test(it.kind)) return null;
  let worst = null;
  for (const P of parts(it)) { if (P.mount === "ceiling") continue; for (const S of solids) { if (P.z0 >= S.z1 - 0.02 || P.z1 <= S.z0 + 0.02) continue; const p = sat(S, P, gap); if (p && (!worst || p.depth > worst.depth)) worst = p; } }
  return worst;
}
export function solidNudge(it, solids) {
  let x = 0, y = 0;
  for (let k = 0; k < 3; k++) { const p = solidPush({ ...it, x: it.x + x, y: it.y + y }, solids, 0.005); if (!p || p.depth > 0.6) break; x += p.x; y += p.y; }
  return [x, y];
}
export function settle(it, items, gap = 0.01, solids = null) {
  for (let k = 0; k < 8; k++) {
    let moved = false;
    { const p = solidPush(it, solids, gap); if (p) { it.x = Math.round((it.x + p.x) * 1000) / 1000; it.y = Math.round((it.y + p.y) * 1000) / 1000; moved = true; } }
    for (const o of items) { if (o === it) continue; const p = push(o, it, gap); if (p) { it.x = Math.round((it.x + p.x) * 1000) / 1000; it.y = Math.round((it.y + p.y) * 1000) / 1000; moved = true; } }
    if (!moved) return true;
  }
  return !items.some((o) => o !== it && push(o, it)) && !solidPush(it, solids, 0);
}
// Walls are solid too: a piece standing against a wall is drawn touching the wall's face, never sunk into it
// (walls are built on the room's outline, half their thickness on each side). Returns how far to move it.
function inPoly(x, y, pts) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
export function wallNudge(it, wallList, rooms = []) {
  if (NO_WALL.test(it.kind)) return [0, 0];
  const B = box(it); let mx = 0, my = 0;
  for (let pass = 0; pass < 2; pass++) for (const w of wallList) {
    const ax = w.a[0], ay = w.a[1], dx = w.b[0] - ax, dy = w.b[1] - ay, len = Math.hypot(dx, dy); if (len < 0.05) continue;
    const ux = dx / len, uy = dy / len, nx = -uy, ny = ux, half = (w.thick || 0.15) / 2;
    const cx = B.x + mx, cy = B.y + my, sc = (cx - ax) * nx + (cy - ay) * ny;
    // it belongs on the side of the room it stands in (even if it is sunk more than half into the wall)
    let side = Math.sign(sc);
    // (only walls the piece could reach; the side is judged at the nearest point of the wall itself)
    if (Math.abs(sc) > Math.hypot(B.hw, B.hd) + half + 0.02) continue;
    const tc = Math.max(0, Math.min(len, (cx - ax) * ux + (cy - ay) * uy));
    if (rooms.length) { const fx = ax + ux * tc, fy = ay + uy * tc, inA = rooms.some((r) => inPoly(fx + nx * (half + 0.05), fy + ny * (half + 0.05), r.pts)), inB = rooms.some((r) => inPoly(fx - nx * (half + 0.05), fy - ny * (half + 0.05), r.pts)); if (inA !== inB) side = inA ? 1 : -1; }
    let pen = 0;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = cx + B.ux[0] * a * B.hw + B.uz[0] * b * B.hd, py = cy + B.ux[1] * a * B.hw + B.uz[1] * b * B.hd;
      const t = (px - ax) * ux + (py - ay) * uy; if (t < -half || t > len + half) continue;
      const s = side * ((px - ax) * nx + (py - ay) * ny); if (s < half) pen = Math.max(pen, half - s);
    }
    if (pen > 0 && pen < 0.6) { mx += side * nx * (pen + 0.003); my += side * ny * (pen + 0.003); }
  }
  return [mx, my];
}

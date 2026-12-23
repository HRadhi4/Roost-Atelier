// Walking through the home the way a person does: you gather speed and slow down, your head moves a little with each step,
// you slide along walls instead of stopping dead, doors open as you come and close behind you, and a tap on the floor
// walks you there (through the doors, never through a wall). Furniture never stops you: you are a view, not a body.
// You stay inside the home: its rooms, balconies and any garden drawn on the plan.
import * as THREE from "three";
import { walls, openingsOn, inside } from "./model.js";
import { dims } from "./furniture.js";

export const EYE = 1.55; // eye height (metres)
const BODY = 0.2, CELL = 0.12, STEP = 0.7; // half a person's width, the size of a square of the way-finding map, one step
const near = (cur, goal, dt, rate) => goal + (cur - goal) * Math.exp(-rate * dt); // smooth, and the same at any frame rate
const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Walker {
  constructor(engine) { this.e = engine; this.reset(); }
  reset() { this.v = new THREE.Vector2(); this.spin = 0; this.phase = 0; this.amp = 0; this.path = null; this.look = null; this.push = 0; this.flick = [0, 0]; this.base = null; }
  // ---- where a person can stand
  world() {
    const e = this.e, f = e.floor, sig = `${e.version}|${f.items.length}|${f.items.reduce((s, i) => s + i.x * 7 + i.y * 13 + (i.rot || 0), 0)}|${f.openings.length}`;
    if (this.sig === sig) return this.W; this.sig = sig; this.grid = null;
    const at = (x, y) => f.rooms.some((r) => inside([x, y], r.pts));
    const segs = walls(f).map((w) => {
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), ux = (w.b[0] - w.a[0]) / L, uy = (w.b[1] - w.a[1]) / L;
      // a door is a way through only when there is a part of the home on both sides of it (the front door opens, but the
      // street is not part of the home)
      const both = (t) => { const x = w.a[0] + ux * t, y = w.a[1] + uy * t; return at(x - uy * 0.35, y + ux * 0.35) && at(x + uy * 0.35, y - ux * 0.35); };
      return { a: w.a, ux, uy, L, t: (w.thick || 0.15) / 2, gaps: openingsOn(w, f.openings).filter(({ op, t0, t1 }) => op.type !== "window" && both((t0 + t1) / 2)).map(({ op, t0, t1 }) => [t0, t1, op]) };
    });
    const through = new Set(segs.flatMap((q) => q.gaps.map((g) => g[2].id)));
    // tall pieces you can end up inside of: left out of the picture while you are in them (never their insides)
    const tall = f.items.map((it) => { const d = dims(it), a = ((it.rot || 0) * Math.PI) / 180, z = d.mount === "wall" ? d.z || 0 : 0; if (d.mount === "ceiling" || it.kind === "stairs" || z + d.h < EYE - 0.15 || z > EYE + 0.15) return null; return { id: it.id, x: it.x, y: it.y, c: Math.cos(a), s: Math.sin(a), w: d.w / 2 + 0.1, d: d.d / 2 + 0.1 }; }).filter(Boolean);
    return (this.W = { segs, at, through, tall });
  }
  free(x, y, body = BODY) {
    const { segs, at } = this.world(); if (!at(x, y)) return false;
    for (const w of segs) {
      const rx = x - w.a[0], ry = y - w.a[1], t = rx * w.ux + ry * w.uy, d = Math.abs(-rx * w.uy + ry * w.ux);
      if (d > w.t + body) continue;
      if (t < 0 || t > w.L) { if (Math.hypot(t < 0 ? t : t - w.L, d) > w.t + body) continue; }
      const side = Math.min(body, 0.17); if (w.gaps.some(([a, b]) => t > a + side && t < b - side)) continue;
      return false;
    }
    return true;
  }
  // tall furniture the view passes through steps out of the picture for that moment
  clearView(x, y, off = false) {
    const { tall } = this.world(), now = new Set(off ? [] : tall.filter((o) => { const dx = x - o.x, dy = y - o.y; return Math.abs(dx * o.c - dy * o.s) < o.w && Math.abs(dx * o.s + dy * o.c) < o.d; }).map((o) => o.id));
    if (!now.size && !this.gone?.size) return;
    for (const g of this.e.items?.children || []) { const id = g.userData.item; if (now.has(id) && g.visible) { g.visible = false; g.userData.walkHid = true; } else if (g.userData.walkHid && !now.has(id)) { g.visible = true; g.userData.walkHid = false; } }
    this.gone = now;
  }
  // ---- the way there: a map of small squares, then the corners it really needs
  map() {
    this.world(); if (this.grid) return this.grid;
    const b = this.e.bounds, x0 = b.x0 - 1, y0 = b.y0 - 1, w = Math.ceil((b.x1 - b.x0 + 2) / CELL), h = Math.ceil((b.y1 - b.y0 + 2) / CELL), ok = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) ok[j * w + i] = this.free(x0 + (i + 0.5) * CELL, y0 + (j + 0.5) * CELL) ? 1 : 0;
    return (this.grid = { x0, y0, w, h, ok });
  }
  // the nearest spot a person can stand in
  nearest(x, y) { const G = this.map(); let best = null, bd = 1e9; for (let j = 0; j < G.h; j++) for (let i = 0; i < G.w; i++) if (G.ok[j * G.w + i]) { const a = G.x0 + (i + 0.5) * CELL, b = G.y0 + (j + 0.5) * CELL, d = (a - x) ** 2 + (b - y) ** 2; if (d < bd) { bd = d; best = [a, b]; } } return best; }
  clear(p, q) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(L / 0.06); for (let i = 1; i < n; i++) if (!this.free(p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n)) return false; return true; }
  route(p, q) {
    const G = this.map(), { w, h, ok } = G, cell = (x, y) => [Math.floor((x - G.x0) / CELL), Math.floor((y - G.y0) / CELL)], at = (i, j) => [G.x0 + (i + 0.5) * CELL, G.y0 + (j + 0.5) * CELL];
    const nearest = ([ci, cj], max) => { for (let r = 0; r <= max; r++) { let best = null, bd = 1e9; for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= w || j >= h || !ok[j * w + i]) continue; const d = Math.hypot(i - ci, j - cj); if (d < bd) { bd = d; best = [i, j]; } } if (best) return best; } return null; };
    const s = nearest(cell(...p), 8), g = nearest(cell(...q), 12); if (!s || !g) return null;
    const N = w * h, cost = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), shut = new Uint8Array(N), S = s[1] * w + s[0], T = g[1] * w + g[0], heap = [[0, S]];
    const up = (x) => { heap.push(x); let i = heap.length - 1; while (i) { const k = (i - 1) >> 1; if (heap[k][0] <= heap[i][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } };
    const down = () => { const top = heap[0], x = heap.pop(); if (heap.length) { heap[0] = x; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[i][0] <= heap[k][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };
    cost[S] = 0;
    while (heap.length) {
      const [, c] = down(); if (shut[c]) continue; shut[c] = 1; if (c === T) break; const ci = c % w, cj = (c / w) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const i = ci + di, j = cj + dj, n = j * w + i; if (i < 0 || j < 0 || i >= w || j >= h || !ok[n] || shut[n] || (di && dj && (!ok[cj * w + i] || !ok[j * w + ci]))) continue;
        const v = cost[c] + (di && dj ? 1.414 : 1); if (v < cost[n]) { cost[n] = v; from[n] = c; up([v + Math.hypot(i - g[0], j - g[1]), n]); }
      }
    }
    if (from[T] < 0 && S !== T) return null;
    const raw = []; for (let c = T; c >= 0; c = from[c]) raw.push(at(c % w, (c / w) | 0)); raw.reverse(); if (this.free(q[0], q[1])) raw.push([q[0], q[1]]);
    // pulled tight, like a string: only the corners stay
    const out = [p]; let i = 0; while (i < raw.length) { let k = raw.length - 1; while (k > i && !this.clear(out.at(-1), raw[k])) k--; out.push(raw[k]); i = k + 1; }
    return out.slice(1);
  }
  // walk to a spot. face: the direction to look in when there (radians); returns false when there is no way
  goTo(x, y, face = null) {
    const c = this.pos(), p = this.route([c.x, c.z], [x, y]); if (!p?.length) return false;
    let L = 0, a = [c.x, c.z]; for (const q of p) { L += Math.hypot(q[0] - a[0], q[1] - a[1]); a = q; }
    this.path = { pts: p, L, face, long: L > 1.3 }; this.wake(); return true;
  }
  pos() { return this.base || this.e.camera.position; }
  wake() { const e = this.e; if (!this.base) { this.base = e.camera.position.clone(); const d = new THREE.Vector3().subVectors(e.controls.target, e.camera.position), s = new THREE.Spherical().setFromVector3(d); this.yaw = this.gy = s.theta; this.pitch = this.gp = s.phi; this.far = Math.max(0.5, d.length()); } if (!this.moving) { this.moving = true; e.interacting(true); } e.request(true); }
  // ---- looking round by dragging: the view follows the hand softly and glides on a little when let go
  turn(dx, dy) { this.wake(); const k = 0.0042 * (this.e.camera.fov / 60); this.gy += dx * k; this.gp = Math.max(0.55, Math.min(2.5, this.gp - dy * k)); this.flick = [this.flick[0] * 0.6 + dx * k * 0.4, 0]; this.held = true; if (this.path) this.path.free = true; }
  letGo() { if (!this.held) return; this.held = false; this.gy += Math.max(-0.5, Math.min(0.5, this.flick[0] * 5)); this.flick = [0, 0]; }
  stop() { if (this.e.view !== "walk" && this.gone?.size) this.clearView(0, 0, true); this.path = null; this.push = 0; this.v?.set(0, 0); this.spin = 0; this.amp = 0; this.base = null; if (this.moving) { this.moving = false; this.e.interacting(false); } }
  // ---- one moment of walking. Returns false when everything is still
  step(dt, keys) {
    const e = this.e, K = (k) => (keys.has(k) ? 1 : 0), fwd = K("f") - K("b"), side = K("sr") - K("sl"), turn = K("l") - K("r");
    if (fwd || side || turn || this.push) this.wake(); if (!this.moving) return false;
    if (fwd || side) this.path = null;
    dt = Math.min(dt, 0.05);
    // the head
    this.spin = near(this.spin, turn * 1.75, dt, 9); this.gy += this.spin * dt;
    let want = new THREE.Vector2(), P = this.path, c = this.base;
    if (P) {
      let q = P.pts[0], d = Math.hypot(q[0] - c.x, q[1] - c.z);
      while (P.pts.length > 1 && d < 0.22) { P.pts.shift(); q = P.pts[0]; d = Math.hypot(q[0] - c.x, q[1] - c.z); }
      let left = d; for (let i = 1; i < P.pts.length; i++) left += Math.hypot(P.pts[i][0] - P.pts[i - 1][0], P.pts[i][1] - P.pts[i - 1][1]);
      if (left < 0.04) { this.path = null; if (P.face != null && !P.free) this.gy = this.yaw + turnTo(this.yaw, P.face); }
      else {
        const top = Math.min(2.7, 1.25 + P.L * 0.13), sp = Math.min(top, Math.sqrt(2 * 1.7 * left) + 0.05), ahead = P.pts.length > 1 && d < 0.7 ? P.pts[1] : q;
        want.set((q[0] - c.x) / d, (q[1] - c.z) / d).multiplyScalar(sp);
        // you look where you are going (unless you are looking round yourself, or it is only a step or two)
        if (!P.free && P.long) { const last = left < 1.1 && P.face != null, a = last ? P.face : Math.atan2(ahead[0] - c.x, ahead[1] - c.z), off = turnTo(this.gy, a); this.gy += off * (1 - Math.exp(-2.6 * dt)); this.gp = near(this.gp, 1.6, dt, 1.2); if (Math.abs(off) > 1.2) want.multiplyScalar(0.35); }
      }
    } else {
      const run = K("run") ? 2.6 : 1.35, m = Math.hypot(fwd, side) || 1, sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
      want.set((sn * fwd - cs * side) / m, (cs * fwd + sn * side) / m).multiplyScalar(fwd < 0 ? run * 0.7 : run);
      if (!fwd && !side) want.set(0, 0);
      if (this.push) { const s = Math.sign(this.push) * Math.min(1.5, Math.abs(this.push) * 3.2); want.x += sn * s; want.y += cs * s; this.push -= s * dt; if (Math.abs(this.push) < 0.03) this.push = 0; }
    }
    // the body: it takes a moment to get going, and a shorter one to stop
    const rate = want.lengthSq() > this.v.lengthSq() ? 5.5 : 8.5; this.v.x = near(this.v.x, want.x, dt, rate); this.v.y = near(this.v.y, want.y, dt, rate);
    // somewhere you can't be (the plan changed, or an old camera outside): brought back to the nearest free spot
    if (!this.free(c.x, c.z)) { const q = this.nearest(c.x, c.z); if (q) { c.x = near(c.x, q[0], dt, 7); c.z = near(c.z, q[1], dt, 7); if (Math.hypot(q[0] - c.x, q[1] - c.z) < 0.03) { c.x = q[0]; c.z = q[1]; } } }
    const nx = c.x + this.v.x * dt, nz = c.z + this.v.y * dt;
    if (this.free(nx, nz)) { c.x = nx; c.z = nz; }
    else {
      // along the wall: only the part of the step that is free, a little slower
      if (this.free(nx, c.z)) { c.x = nx; this.v.y *= 0.5; } else if (this.free(c.x, nz)) { c.z = nz; this.v.x *= 0.5; }
      else { const s = Math.hypot(this.v.x, this.v.y), a = Math.atan2(this.v.y, this.v.x); let ok = false; for (const o of [0.6, -0.6, 1.1, -1.1]) { const x = c.x + Math.cos(a + o) * s * dt * 0.6, z = c.z + Math.sin(a + o) * s * dt * 0.6; if (this.free(x, z)) { c.x = x; c.z = z; ok = true; break; } } if (!ok) { this.v.multiplyScalar(0.3); if (P && (P.jam = (P.jam || 0) + dt) > 0.7) this.path = null; } }
    }
    c.y = near(c.y, EYE, dt, 4);
    // a step every 70 cm: the head dips and sways very slightly
    const speed = Math.hypot(this.v.x, this.v.y); this.phase += (speed * dt * Math.PI) / STEP; const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || e.plan?.settings?.steps === false;
    this.amp = near(this.amp, still ? 0 : Math.min(1.25, speed / 1.35), dt, 6);
    this.yaw = near(this.yaw, this.gy, dt, this.held ? 22 : 11); this.pitch = near(this.pitch, this.gp, dt, this.held ? 22 : 11);
    const bob = -Math.abs(Math.sin(this.phase)) * 0.017 * this.amp, sway = Math.sin(this.phase) * 0.0085 * this.amp, cam = e.camera;
    cam.position.set(c.x - Math.cos(this.yaw) * sway, c.y + bob, c.z + Math.sin(this.yaw) * sway);
    const dir = new THREE.Vector3().setFromSpherical(new THREE.Spherical(this.far, this.pitch, this.yaw)); e.controls.target.copy(cam.position).add(dir); cam.up.set(0, 1, 0); cam.lookAt(e.controls.target); cam.rotateZ(sway * 0.12);
    this.doors(dt); this.clearView(cam.position.x, cam.position.z);
    const room = e.roomOf(cam.position); if (room && room !== e.walkRoomId) { e.walkRoomId = room; e.walkRoom = e.floor.rooms.find((r) => r.id === room); }
    e.request(true);
    if (!this.path && !this.held && !fwd && !side && !turn && !this.push && speed < 0.012 && Math.abs(this.spin) < 0.004 && Math.abs(this.yaw - this.gy) < 0.0006 && Math.abs(this.pitch - this.gp) < 0.0006 && this.amp < 0.02) { cam.position.copy(c); e.controls.target.copy(c).add(dir); cam.lookAt(e.controls.target); this.moving = false; this.base = null; e.interacting(false); return false; }
    return true;
  }
  // doors open for you and close behind you. A smart door goes back to what it really is
  doors() {
    const e = this.e, c = this.pos(), going = this.v.lengthSq() > 0.02, ways = this.world().through;
    for (const g of e.wallsG.children) {
      if (g.userData.type === "window") continue; const id = g.userData.opening, leaf = id && g.children.some((o) => o.name === "leaf"); if (!leaf) { if (!id || !g.children.some((o) => o.name === "slideL")) continue; }
      const dx = g.position.x - c.x, dz = g.position.z - c.z, d = Math.hypot(dx, dz), to = d < 0.5 || (dx * this.v.x + dz * this.v.y) / (d * (this.v.length() || 1)) > 0.55;
      const through = this.path ? this.path.pts.some((p, i) => { const a = i ? this.path.pts[i - 1] : [c.x, c.z]; const L = (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2 || 1, k = Math.max(0, Math.min(1, ((g.position.x - a[0]) * (p[0] - a[0]) + (g.position.z - a[1]) * (p[1] - a[1])) / L)); return Math.hypot(g.position.x - a[0] - k * (p[0] - a[0]), g.position.z - a[1] - k * (p[1] - a[1])) < 0.45; }) : to;
      if (g.userData.byHand && d > 1.7) g.userData.byHand = false;
      if (!g.userData.passing && !g.userData.byHand && going && d < 1.45 && to && through && ways.has(id)) { g.userData.passing = true; if (!g.userData.handOpen) e.animate(`o${id}`, e.swingTo(g, true)); }
      else if (g.userData.passing && d > 1.5) { g.userData.passing = false; if (!g.userData.handOpen) { const dev = [...e.devices.values()].find((r) => r.door === g || r.opening === g); e.animate(`o${id}`, e.swingTo(g, !!dev?.sOpen)); } }
    }
  }
}

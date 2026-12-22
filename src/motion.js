// How things move: with weight. Nothing jumps from one state to the next, nothing stops dead.
// a damped spring: a little life at the end of a movement. o keeps its speed between frames
export function spring(o, key, cur, goal, dt, stiff = 26, damp = 8.2) {
  const V = (o._sp ||= {}); let v = V[key] || 0;
  for (let left = Math.min(dt, 3); left > 1e-6; left -= 1 / 90) { const h = Math.min(left, 1 / 90); v += ((goal - cur) * stiff - v * damp) * h; cur += v * h; }
  if (Math.abs(goal - cur) < 0.0012 && Math.abs(v) < 0.006) { V[key] = 0; return goal; } V[key] = v; return cur;
}
// a motor: gathers speed, runs evenly, slows down before the end
export function motor(o, key, cur, goal, dt, speed, accel) {
  const V = (o._mo ||= {}); let v = V[key] || 0;
  for (let left = Math.min(dt, 3); left > 1e-6; left -= 1 / 60) { const h = Math.min(left, 1 / 60), d = goal - cur, want = Math.sign(d) * Math.min(speed, Math.sqrt(2 * accel * Math.abs(d)) + accel * 0.01); v += Math.max(-accel * h * 1.6, Math.min(accel * h * 1.6, want - v)); const st = v * h; if (Math.abs(d) <= Math.abs(st) || Math.abs(d) < 0.0005) { V[key] = 0; return goal; } cur += st; }
  V[key] = v; return cur;
}
// moves a value towards another, quickly at first (light, colour, smoke)
export const near = (cur, goal, dt, rate) => { const v = goal + (cur - goal) * Math.exp(-rate * dt); return Math.abs(v - goal) < 0.004 ? goal : v; };

// one moment of a door, window or sliding door on its way to open or closed. True when it has arrived.
// A door's handle is pressed first, then the leaf comes free; when it closes the latch clicks in.
export function swingStep(g, open, dt) {
  let done = true;
  g.traverse((o) => {
    if (o.name !== "leaf" && o.name !== "sash") return;
    const U = o.userData, sg = U.side * U.swing, tgt = (open ? (o.name === "leaf" ? 1.4 : 1.1) : 0) * sg, lever = o.getObjectByName("lever"), r = Math.abs(o.rotation.y);
    if (lever) {
      const want = open && r < 0.3 ? 0.62 : !open && r < 0.12 && r > 0.012 ? 0.4 : 0, LU = lever.userData; LU.a = spring(LU, "a", LU.a || 0, want, dt, open && r < 0.3 ? 260 : 120, open && r < 0.3 ? 26 : 13); lever.rotation.z = LU.a * U.side; if (LU.a !== want || want) done = false;
      if (open && r < 0.004 && LU.a < 0.42) { done = false; return; }
    }
    let nx = spring(U, "r", o.rotation.y, tgt, dt, open ? 11 : 13, open ? 5.4 : 6.2);
    if (!open && nx * sg < 0) { nx = 0; U._sp.r = 0; } // the frame stops it
    o.rotation.y = nx; if (Math.abs(tgt - nx) > 0.001) done = false;
  });
  const slide = g.getObjectByName("slideL");
  if (slide) { const base = (slide.userData.x0 ??= slide.position.x), n = g.children.filter((c) => c.name === "slideR").length + 1, tgt = base + (open ? (g.userData.width || 1.6) * (n > 2 ? 0.95 / n : 0.45) : 0); slide.position.x = spring(slide.userData, "x", slide.position.x, tgt, dt, 7, 5); if (Math.abs(tgt - slide.position.x) > 0.001) done = false; }
  return done;
}
// smoke, water, beams and rings come and go softly. f is the group that holds them
export function showFx(f, on, dt) {
  const U = f.userData; U.a = on ? near(U.a ?? 0, 1, dt, 5) : near(U.a ?? 1, 0, dt, 4); f.visible = U.a > 0;
  if (!on) for (const s of U.steps || []) s(dt); // what is in the air drifts on while it fades
  f.traverse((o) => { const m = o.material; if (!m || !m.transparent || m.userData.stepped) return; m.userData.op ??= m.opacity; m.opacity = m.userData.op * U.a; });
  return U.a !== (on ? 1 : 0);
}
// a person who arrives or leaves fades in or out
export function ghost(root) {
  if (root.userData.ghost) return root.userData.ghost; const own = new Map();
  root.traverse((o) => { if (!o.isMesh) return; if (!own.has(o.material)) { const m = o.material.clone(); m.userData.shared = false; own.set(o.material, m); } o.material = own.get(o.material); });
  const list = [...own.values()]; let a = root.visible ? 1 : 0;
  return (root.userData.ghost = (on, dt) => { a = near(a, on ? 1 : 0, dt, 5); root.visible = a > 0; const see = a < 1; for (const m of list) { if (m.transparent !== see) { m.transparent = see; m.needsUpdate = true; } m.opacity = a; } return a !== (on ? 1 : 0); });
}

// Every other Home Assistant device: a real object for each, standing where it stands at home, that shows its state the
// way the real one does (a leak spreads on the floor, a smoke alarm flashes, a mower mows, a meter shows its number).
// Each one: its size and place, its model, what its state means, and what moves.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { solid, metal, chrome, glass, wood } from "./materials.js";
import { spring, motor, near } from "./motion.js";

const mk = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; };
const box = (g, w, h, d, r, mat, x = 0, y = 0, z = 0) => { const m = mk(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), mat, x, y, z); g.add(m); return m; };
const cyl = (g, r1, r2, h, mat, x = 0, y = 0, z = 0, seg = 28) => { const m = mk(new THREE.CylinderGeometry(r1, r2, h, seg), mat, x, y, z); g.add(m); return m; };
const tube = (g, pts, r, mat) => { const m = mk(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, r, 10), mat); g.add(m); return m; };
const white = () => solid("#F4F4F2", { rough: 0.35, clear: 0.3 }), dark = () => solid("#1F2127", { rough: 0.35, clear: 0.4 }), black = () => solid("#121317", { rough: 0.15, clear: 0.9 }), grey = () => solid("#8E9299", { rough: 0.45, metal: 0.4 });
// a part that can shine: the engine keeps it as bright on screen as asked, by day and by night (see AtelierEngine.shine)
const lamp = (color = "#7FD4FF") => { const m = new THREE.MeshStandardMaterial({ color: "#26282E", emissive: color, emissiveIntensity: 0, roughness: 0.4 }); return m; };
const fx = (g) => { const f = new THREE.Group(); f.name = "fx"; g.add(f); return f; };
const noTouch = (o) => { o.raycast = () => {}; o.castShadow = o.receiveShadow = false; o.frustumCulled = false; return o; };

// a small screen or display: draw(ctx, w, h) paints it
function screen(g, w, h, x, y, z, px = 256) {
  const c = document.createElement("canvas"); c.width = px; c.height = Math.round((px * h) / w);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ color: "#0A0B0E", emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0, roughness: 0.25 });
  const s = mk(new THREE.PlaneGeometry(w, h), m, x, y, z); s.name = "display"; s.castShadow = false; g.add(s);
  s.userData.paint = (fn) => { const k = c.getContext("2d"); k.clearRect(0, 0, c.width, c.height); fn(k, c.width, c.height); tex.needsUpdate = true; };
  return s;
}
const FONT = "'Space Grotesk', Inter, 'Segoe UI', sans-serif";
// text as big as fits
function fit(k, text, x, y, w, size, color = "#fff", weight = 600) { k.fillStyle = color; k.textAlign = "center"; k.textBaseline = "middle"; let s = size; do { k.font = `${weight} ${s}px ${FONT}`; s -= 2; } while (k.measureText(text).width > w && s > 8); k.fillText(text, x, y); }
// soft round dots that drift: smoke, mist, spray, air
let dotTex = null;
function dot() { if (dotTex) return dotTex; const c = document.createElement("canvas"); c.width = c.height = 64; const k = c.getContext("2d"), a = k.createRadialGradient(32, 32, 0, 32, 32, 32); a.addColorStop(0, "rgba(255,255,255,1)"); a.addColorStop(0.4, "rgba(255,255,255,.45)"); a.addColorStop(1, "rgba(255,255,255,0)"); k.fillStyle = a; k.fillRect(0, 0, 64, 64); dotTex = new THREE.CanvasTexture(c); return dotTex; }
function puffs(f, n, { color = "#ffffff", size = 0.2, opacity = 0.3, path, speed = 0.4 }) {
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const p = noTouch(new THREE.Points(geo, new THREE.PointsMaterial({ color, map: dot(), size, transparent: true, opacity, depthWrite: false }))); f.add(p);
  const seeds = Array.from({ length: n }, (_, i) => [i / n, Math.random(), Math.random()]); let t = 0;
  const step = (dt) => { t += dt * speed; seeds.forEach((s, i) => { const q = path((s[0] + t) % 1, s[1], s[2], i); pos[i * 3] = q[0]; pos[i * 3 + 1] = q[1]; pos[i * 3 + 2] = q[2]; }); geo.attributes.position.needsUpdate = true; p.material.opacity = opacity * (f.userData.a ?? 1); };
  p.material.userData.stepped = true; (f.userData.steps ||= []).push(step); step(0); return { p, step };
}
// rings that spread on a surface: somebody moved, a button was pressed
function ripple(f, color, r, y = 0.012, flat = true, n = 3) {
  const list = Array.from({ length: n }, () => { const m = noTouch(new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }))); if (flat) m.rotation.x = -Math.PI / 2; m.position.y = y; f.add(m); return m; });
  let t = 0; const step = (dt) => { t += dt * 0.45; list.forEach((m, i) => { const k = (t + i / n) % 1; m.scale.setScalar(0.05 + k * r); m.material.opacity = 0.75 * (1 - k) ** 1.5 * (f.userData.a ?? 1); }); };
  for (const m of list) m.material.userData.stepped = true; (f.userData.steps ||= []).push(step); return { list, step };
}

// a family car: one smooth body over a glass cabin, four wheels that turn, lamps front and back
function car(color) {
  const root = new THREE.Group(), g = new THREE.Group(); g.name = "body"; root.add(g);
  const paint = solid(color, { rough: 0.28, metal: 0.35, clear: 1 }), gl = solid("#12161D", { rough: 0.05, clear: 1 }), blk = solid("#17181C", { rough: 0.7 }), al = metal("#C9CCD1", 0.25), W = 0.9;
  // side outline, nose at -z; rounded across by narrowing it towards the edges
  const hull = (pts, w, mat, inset = 0.07, curve = 0.055) => { const sh = new THREE.Shape(new THREE.SplineCurve(pts.map(([z, y]) => new THREE.Vector2(z, y))).getPoints(90)); const geo = new THREE.ExtrudeGeometry(sh, { depth: w * 2 - inset * 2, bevelEnabled: true, bevelThickness: inset, bevelSize: curve, bevelOffset: -curve, bevelSegments: 6, curveSegments: 12 }); geo.translate(0, 0, -w + inset); geo.rotateY(-Math.PI / 2); const m = mk(geo, mat); g.add(m); return m; };
  hull([[-2.2, 0.32], [-2.24, 0.55], [-2.12, 0.74], [-1.6, 0.86], [-0.95, 0.95], [0.2, 0.99], [1.5, 1.0], [2.05, 0.96], [2.2, 0.8], [2.22, 0.5], [2.12, 0.3], [1.2, 0.24], [-1.2, 0.24], [-2.05, 0.26], [-2.2, 0.32]], W, paint);
  hull([[-1.05, 0.92], [-0.55, 1.22], [-0.1, 1.42], [0.5, 1.49], [1.2, 1.43], [1.75, 1.18], [2.02, 0.94], [1, 0.9], [-0.4, 0.9], [-1.05, 0.92]], 0.76, gl, 0.13, 0.1);
  hull([[-0.12, 1.425], [0.5, 1.497], [1.2, 1.437], [1.5, 1.31], [1.2, 1.4], [0.5, 1.455], [-0.12, 1.4]], 0.7, paint, 0.1, 0.012);
  for (const sx of [-1, 1]) {
    for (const z of [-1.36, 1.36]) {
      const arch = mk(new THREE.CylinderGeometry(0.385, 0.385, 0.06, 40), blk, sx * (W - 0.018), 0.36, z); arch.rotation.z = Math.PI / 2; g.add(arch);
      const w = new THREE.Group(); w.name = "wheel"; w.position.set(sx * (W - 0.08), 0.335, z); g.add(w); const ty = mk(new THREE.TorusGeometry(0.262, 0.075, 18, 48), blk); ty.rotation.y = Math.PI / 2; ty.scale.z = 1.35; w.add(ty); const rim = mk(new THREE.CylinderGeometry(0.21, 0.21, 0.1, 40), metal("#4A4D54", 0.4)); rim.rotation.z = Math.PI / 2; w.add(rim); for (let i = 0; i < 10; i++) { const sp = box(w, 0.02, 0.19, 0.03, 0.006, al, sx * 0.055, 0, 0); sp.geometry = sp.geometry.clone().translate(0, 0.1, 0); sp.rotation.x = (i * Math.PI) / 5; }
    }
    box(g, 0.05, 0.1, 0.17, 0.04, paint, sx * (W + 0.02), 1.0, -0.55); box(g, 0.012, 0.03, 0.2, 0.006, al, sx * (W + 0.004), 0.86, 0.1); box(g, 0.012, 0.03, 0.2, 0.006, al, sx * (W + 0.004), 0.87, 1.0);
    for (const z of [-0.42, 0.55]) box(g, 0.006, 0.52, 0.006, 0.002, blk, sx * (W + 0.0005), 0.66, z);
    const hl = mk(new RoundedBoxGeometry(0.4, 0.055, 0.09, 3, 0.02), lamp("#F4F8FF"), sx * 0.58, 0.7, -2.13); hl.name = "lights"; hl.rotation.y = sx * -0.16; g.add(hl);
    const tl = mk(new RoundedBoxGeometry(0.5, 0.045, 0.06, 3, 0.015), lamp("#FF3B3B"), sx * 0.5, 0.83, 2.17); tl.name = "led"; g.add(tl);
  }
  box(g, 1.15, 0.13, 0.04, 0.03, blk, 0, 0.42, -2.21); box(g, 0.46, 0.1, 0.012, 0.004, solid("#F2F2F0", { rough: 0.5 }), 0, 0.55, 2.225); g.position.set(0, 0, 0); return root;
}
// ---------------------------------------------------------------- what a state means
const DEAD = ["unavailable", "unknown", "", null, undefined], isDead = (st) => !st || DEAD.includes(st.state);
const num = (st) => { const v = parseFloat(st?.state); return Number.isFinite(v) ? v : null; };
const onOff = (yes, no) => (st) => (st ? { on: st.state === "on", label: st.state === "on" ? yes : no } : { on: false, label: "" });
const short = (v) => (v == null ? "" : Math.abs(v) >= 1000 ? `${Math.round(v)}` : `${Math.round(v * 10) / 10}`);
const reading = (st) => { if (isDead(st)) return { on: false, label: "", value: null, unit: "" }; const v = num(st), u = st.attributes?.unit_of_measurement || ""; return { on: true, label: `${v == null ? st.state : short(v)}${u ? " " + u : ""}`, value: v, text: v == null ? st.state : short(v), unit: u, dc: st.attributes?.device_class || "" }; };
// good, fair or poor, for the readings that have a healthy range
const RANGE = { temperature: [18, 26, 15, 30], humidity: [35, 60, 25, 70], carbon_dioxide: [0, 900, 0, 1400], pm25: [0, 15, 0, 35], pm10: [0, 45, 0, 100], aqi: [0, 50, 0, 100], volatile_organic_compounds: [0, 300, 0, 1000], volatile_organic_compounds_parts: [0, 220, 0, 660], battery: [30, 101, 15, 101], sound_pressure: [0, 50, 0, 70], moisture: [30, 75, 18, 90] };
export function health(dc, v) { const r = RANGE[dc]; if (!r || v == null) return "#8B6CFF"; return v >= r[0] && v <= r[1] ? "#4FD1A5" : v >= r[2] && v <= r[3] ? "#F5B041" : "#FF6B6B"; }
const SIGN = { temperature: "°", humidity: "%", carbon_dioxide: "CO₂", illuminance: "lx", power: "W", energy: "kWh" };

// ---------------------------------------------------------------- the devices
// mount: wall (z = height of its middle), ceiling, floor or opening (a window or door); s: size on the plan [w, d]
export const THINGS = {
  thermostat: {
    name: "Thermostat", icon: "dev:thermostat", domains: ["climate", "sensor"], mount: "wall", z: 1.45, group: "air", col: "#FF8A5B",
    make() { const g = new THREE.Group(); const b = cyl(g, 0.052, 0.055, 0.022, metal("#C9CCD1", 0.25), 0, 0, 0.012, 56); b.rotation.x = Math.PI / 2; const s = screen(g, 0.086, 0.086, 0, 0, 0.0245); s.geometry.dispose(); s.geometry = new THREE.CircleGeometry(0.043, 56); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; if (st.entity_id?.startsWith("sensor.") || st.attributes?.unit_of_measurement) return reading(st); const a = st.attributes || {}, act = a.hvac_action || st.state; return { on: st.state !== "off", label: a.temperature != null ? `${a.temperature}°` : a.current_temperature != null ? `${a.current_temperature}°` : st.state === "off" ? "Off" : "On", set: a.temperature, now: a.current_temperature, act }; },
    run(rec, s) {
      const col = /heat/.test(s.act || "") ? "#FF8A3D" : /cool/.test(s.act || "") ? "#4EA8FF" : "#8E93A8", v = s.set ?? s.now ?? s.value ?? 22;
      rec.obj.getObjectByName("display").userData.paint((k, w, h) => { const c = w / 2; for (let i = 0; i <= 44; i++) { const a = Math.PI * 0.75 + (i / 44) * Math.PI * 1.5, lit = i / 44 <= (v - 10) / 22; k.strokeStyle = lit && s.on ? col : "#33363F"; k.lineWidth = 4; k.beginPath(); k.moveTo(c + Math.cos(a) * w * 0.4, c + Math.sin(a) * w * 0.4); k.lineTo(c + Math.cos(a) * w * 0.465, c + Math.sin(a) * w * 0.465); k.stroke(); } fit(k, `${short(v)}°`, c, h * 0.5, w * 0.6, 84); if (s.now != null && s.set != null) fit(k, `${short(s.now)}°`, c, h * 0.75, w * 0.3, 26, "#9AA0B4", 500); });
      rec.shine("display", s.on ? 0.95 : 0.45);
    }, pretend: [{ state: "heat", attributes: { temperature: 23, current_temperature: 21, hvac_action: "heating" } }, { state: "off", attributes: { current_temperature: 21 } }],
  },
  heater: {
    name: "Radiator or heater", icon: "dev:heater", domains: ["climate", "switch", "valve", "number"], mount: "wall", z: 0.42, group: "air", col: "#FF8A5B",
    make() { const g = new THREE.Group(), w = white(); for (let i = 0; i < 10; i++) { box(g, 0.066, 0.56, 0.045, 0.018, w, -0.36 + i * 0.08, 0, 0.1); box(g, 0.05, 0.54, 0.03, 0.012, w, -0.36 + i * 0.08, 0, 0.05); } for (const y of [-0.24, 0.24]) { const p = cyl(g, 0.016, 0.016, 0.84, w, 0, y, 0.075, 14); p.rotation.z = Math.PI / 2; } const v = cyl(g, 0.022, 0.026, 0.07, white(), 0.45, -0.24, 0.075, 22); v.rotation.z = -Math.PI / 2; const c = cyl(g, 0.009, 0.009, 0.18, chrome(), 0.42, -0.33, 0.075, 12); c.castShadow = false; const l = mk(new THREE.BoxGeometry(0.004, 0.012, 0.02), lamp("#FF7A2E"), 0.487, -0.24, 0.075); l.name = "led"; g.add(l); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const a = st.attributes || {}, on = a.hvac_action ? /heat/.test(a.hvac_action) : ["heat", "on", "auto", "heat_cool", "open"].includes(st.state); return { on, label: on ? (a.temperature != null ? `${a.temperature}°` : "On") : "Off" }; },
    run(rec, s) { const f = (rec.fx ||= fx(rec.obj)); rec.warm ||= puffs(f, 26, { color: "#FFB27A", size: 0.22, opacity: 0.09, speed: 0.22, path: (t, a, b) => [(a - 0.5) * 0.8 + Math.sin(t * 6 + b * 6) * 0.05, 0.28 + t * 1.1, 0.12 + b * 0.12 + t * 0.1] }); f.visible = s.on; rec.shine("led", s.on ? 1.6 : 0); return s.on && ((dt) => { rec.warm.step(dt); return rec.fx.visible; }); },
    pretend: [{ state: "heat", attributes: { temperature: 22, hvac_action: "heating" } }, { state: "off", attributes: {} }],
  },
  purifier: {
    name: "Air purifier", icon: "dev:purifier", domains: ["fan", "switch"], mount: "floor", s: [0.26, 0.26], group: "air", col: "#4FD1A5",
    make() { const g = new THREE.Group(); cyl(g, 0.125, 0.13, 0.5, white(), 0, 0.27, 0, 56); cyl(g, 0.12, 0.12, 0.02, dark(), 0, 0.01, 0, 40); for (let i = 0; i < 9; i++) cyl(g, 0.1312, 0.1312, 0.006, grey(), 0, 0.06 + i * 0.022, 0, 56); const r = mk(new THREE.TorusGeometry(0.1, 0.006, 10, 64), lamp("#4FD1A5"), 0, 0.522, 0); r.rotation.x = Math.PI / 2; r.name = "led"; g.add(r); cyl(g, 0.088, 0.088, 0.01, dark(), 0, 0.519, 0, 48); for (let i = 0; i < 12; i++) { const b = box(g, 0.075, 0.003, 0.006, 0.001, grey(), Math.cos(i * 0.5236) * 0.045, 0.527, Math.sin(i * 0.5236) * 0.045); b.rotation.y = -i * 0.5236; } return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const a = st.attributes || {}, on = st.state === "on"; return { on, label: on ? (a.percentage != null ? `${a.percentage}%` : a.preset_mode || "On") : "Off", speed: (a.percentage ?? 60) / 100 }; },
    run(rec, s) { const f = (rec.fx ||= fx(rec.obj)); rec.air2 ||= puffs(f, 40, { color: "#CFEFFF", size: 0.09, opacity: 0.22, speed: 0.5, path: (t, a, b) => { const an = a * 6.283 + t * 1.6, r = 0.07 + t * t * 0.55; return [Math.cos(an) * r, 0.54 + Math.sin(t * Math.PI * 0.62) * 0.75, Math.sin(an) * r]; } }); f.visible = s.on; rec.shine("led", s.on ? 1.5 : 0); return s.on && ((dt) => { rec.air2.step(dt * (0.4 + (s.speed || 0.6))); return rec.fx.visible; }); },
    pretend: [{ state: "on", attributes: { percentage: 60 } }, { state: "off", attributes: {} }],
  },
  humidifier: {
    name: "Humidifier or diffuser", icon: "dev:humidifier", domains: ["humidifier", "fan", "switch"], mount: "table", z: 0, s: [0.2, 0.2], group: "air", col: "#7FD6FF",
    make() { const g = new THREE.Group(), pts = [[0, 0], [0.075, 0], [0.09, 0.03], [0.095, 0.1], [0.08, 0.18], [0.045, 0.24], [0.022, 0.265], [0.02, 0.27], [0, 0.27]].map((p) => new THREE.Vector2(...p)); g.add(mk(new THREE.LatheGeometry(pts, 48), solid("#ECEAE4", { rough: 0.55 }))); const r = mk(new THREE.TorusGeometry(0.0905, 0.004, 8, 60), lamp("#7FD4FF"), 0, 0.035, 0); r.rotation.x = Math.PI / 2; r.name = "led"; g.add(r); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const on = st.state === "on", h = st.attributes?.humidity; return { on, label: on ? (h != null ? `${h}%` : "On") : "Off" }; },
    run(rec, s) { const f = (rec.fx ||= fx(rec.obj)); rec.mist ||= puffs(f, 46, { color: "#F2FAFF", size: 0.16, opacity: 0.2, speed: 0.3, path: (t, a, b) => [Math.sin(t * 5 + a * 6) * 0.05 * t + t * t * (b - 0.35) * 0.45, 0.28 + t * 0.62 - t * t * 0.16, Math.cos(t * 4 + b * 6) * 0.05 * t + t * t * (a - 0.5) * 0.35] }); f.visible = s.on; rec.shine("led", s.on ? 1.3 : 0); return s.on && ((dt) => { rec.mist.step(dt); return rec.fx.visible; }); },
    pretend: [{ state: "on", attributes: { humidity: 50 } }, { state: "off", attributes: {} }],
  },
  boiler: {
    name: "Water heater", icon: "dev:boiler", domains: ["water_heater", "climate", "switch"], mount: "wall", z: 1.75, group: "water", col: "#FF8A5B",
    make() { const g = new THREE.Group(), w = white(); cyl(g, 0.21, 0.21, 0.6, w, 0, 0, 0.23, 56); for (const s of [-1, 1]) { const c = mk(new THREE.SphereGeometry(0.21, 48, 14, 0, Math.PI * 2, 0, Math.PI / 2), w, 0, s * 0.3, 0.23); c.scale.y = 0.3 * s; c.material = w; g.add(c); } box(g, 0.3, 0.05, 0.03, 0.005, grey(), 0, 0.2, 0.012); const ch = chrome(); for (const x of [-0.08, 0.08]) { cyl(g, 0.009, 0.009, 0.22, ch, x, -0.44, 0.23, 12); cyl(g, 0.014, 0.014, 0.03, solid(x < 0 ? "#3B7DD8" : "#D84B3B", { rough: 0.4 }), x, -0.375, 0.23, 14); } screen(g, 0.1, 0.05, 0, -0.18, 0.4405); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const a = st.attributes || {}, t = a.current_temperature ?? a.temperature, on = !["off", "idle"].includes(st.state); return { on, label: t != null ? `${t}°` : on ? "On" : "Off", now: t }; },
    run(rec, s) { rec.obj.getObjectByName("display").userData.paint((k, w, h) => { fit(k, s.now != null ? `${short(s.now)}°` : s.on ? "ON" : "OFF", w / 2, h / 2 + 4, w * 0.8, 96, s.on ? "#FFB27A" : "#7C8194"); }); rec.shine("display", s.on ? 1 : 0.4); },
    pretend: [{ state: "eco", attributes: { current_temperature: 58 } }, { state: "off", attributes: { current_temperature: 34 } }],
  },
  motion: {
    name: "Motion sensor", icon: "dev:motion", domains: ["binary_sensor", "event"], dc: ["motion", "occupancy", "presence", "moving", "vibration", "sound"], mount: "wall", z: 2.15, group: "safe", col: "#E86FB0",
    make() { const g = new THREE.Group(); box(g, 0.062, 0.1, 0.03, 0.014, white(), 0, 0, 0.015); const d = mk(new THREE.SphereGeometry(0.024, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2), solid("#E8E9EC", { rough: 0.25, clear: 0.5 }), 0, -0.012, 0.028); d.rotation.x = Math.PI / 2; g.add(d); for (let i = -2; i <= 2; i++) box(g, 0.0012, 0.04, 0.001, 0.0005, solid("#C4C7CE", { rough: 0.4 }), i * 0.008, -0.012, 0.0505 - Math.abs(i) * 0.0028); const l = mk(new THREE.CircleGeometry(0.0035, 14), lamp("#FF5A5A"), 0, 0.034, 0.0305); l.name = "led"; g.add(l); return g; },
    state: onOff("Motion", "Clear"),
    run(rec, s, e) { if (!rec.fx) { rec.fx = fx(rec.obj); rec.rip = ripple(rec.fx, "#E86FB0", 1.1); const inner = new THREE.Group(); while (rec.fx.children.length) inner.add(rec.fx.children[0]); inner.position.set(0, -(rec.obj.position.y) + 0.02, 1.7); rec.fx.add(inner); } rec.fx.visible = s.on; rec.shine("led", s.on ? 2 : 0); return s.on && ((dt) => { rec.rip.step(dt); return rec.fx.visible; }); },
    pretend: [{ state: "on", attributes: {} }, { state: "off", attributes: {} }],
  },
  contact: {
    name: "Window or door sensor", icon: "dev:contact", domains: ["binary_sensor", "cover"], dc: ["window", "opening", "door", "garage_door", "tamper"], mount: "opening", z: 1.95, group: "safe", col: "#FF7A59",
    make() { const g = new THREE.Group(); box(g, 0.024, 0.07, 0.016, 0.005, white(), -0.02, 0, 0.012); box(g, 0.012, 0.042, 0.014, 0.004, white(), 0.006, 0, 0.011); const l = mk(new THREE.CircleGeometry(0.003, 12), lamp("#FF7A59"), -0.02, 0.022, 0.0205); l.name = "led"; g.add(l); return g; },
    state(st) { if (!st) return { open: false, label: "" }; const open = ["on", "open", "opening"].includes(st.state); return { open, on: open, label: open ? "Open" : "Closed" }; },
    run(rec, s, e) { rec.shine("led", s.open ? 2 : 0); if (!rec.opening) return; return e.swingTo(rec.opening, s.open); },
    pretend: [{ state: "on", attributes: {} }, { state: "off", attributes: {} }],
  },
  smoke: {
    name: "Smoke or gas alarm", icon: "dev:smoke", domains: ["binary_sensor", "sensor"], dc: ["smoke", "gas", "carbon_monoxide", "heat", "safety", "problem"], mount: "ceiling", group: "safe", col: "#FF6B6B",
    make() { const g = new THREE.Group(), w = white(); cyl(g, 0.055, 0.06, 0.014, w, 0, -0.007, 0, 48); cyl(g, 0.048, 0.055, 0.022, w, 0, -0.024, 0, 48); for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283, b = box(g, 0.003, 0.012, 0.004, 0.001, dark(), Math.cos(a) * 0.0525, -0.024, Math.sin(a) * 0.0525); b.rotation.y = -a; } cyl(g, 0.012, 0.012, 0.004, grey(), 0, -0.037, 0, 24); const l = mk(new THREE.CircleGeometry(0.0045, 14), lamp("#FF3B3B"), 0.026, -0.0355, 0); l.rotation.x = Math.PI / 2; l.name = "led"; g.add(l); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; if (num(st) != null) return { ...reading(st), on: false }; const on = st.state === "on"; return { on, alert: on, label: on ? "Alarm" : "Clear" }; },
    run(rec, s) { if (!rec.fx) { rec.fx = fx(rec.obj); rec.smk = puffs(rec.fx, 60, { color: "#8A8D96", size: 0.6, opacity: 0.26, speed: 0.16, path: (t, a, b) => { const an = a * 6.283 + t, r = 0.1 + t * 1.1; return [Math.cos(an) * r, -0.12 - b * 0.35 - t * 0.12, Math.sin(an) * r]; } }); } rec.fx.visible = s.on; rec.alarmLight("#FF3B3B", s.on); rec.shine("led", s.on ? 3 : 0.0); let t = 0; return s.on && ((dt) => { t += dt; const p = t % 0.9 < 0.45 ? 1 : 0.1; rec.smk.step(dt); rec.shine("led", 3 * p); rec.pulse(p); return rec.fx.visible; }); },
    pretend: [{ state: "on", attributes: {} }, { state: "off", attributes: {} }],
  },
  leak: {
    name: "Water leak sensor", icon: "dev:leak", domains: ["binary_sensor"], dc: ["moisture", "problem", "cold"], mount: "floor", s: [0.08, 0.08], group: "safe", col: "#4EA8FF",
    make() { const g = new THREE.Group(); cyl(g, 0.033, 0.036, 0.018, white(), 0, 0.011, 0, 44); const r = mk(new THREE.TorusGeometry(0.024, 0.0014, 8, 44), lamp("#4EA8FF"), 0, 0.0203, 0); r.rotation.x = Math.PI / 2; r.name = "led"; g.add(r); return g; },
    state: onOff("Leak", "Dry"),
    run(rec, s) {
      if (!rec.fx) { rec.fx = fx(rec.obj); const sh = new THREE.Shape(), n = 40; for (let i = 0; i <= n; i++) { const a = (i / n) * 6.283, r = 1 + 0.16 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 5 + 2) + 0.05 * Math.sin(a * 9); i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } const m = noTouch(new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshPhysicalMaterial({ color: "#5FA8DC", roughness: 0.03, transparent: true, opacity: 0.45, clearcoat: 1, depthWrite: false }))); m.rotation.x = -Math.PI / 2; m.position.y = 0.004; m.receiveShadow = true; rec.fx.add(m); rec.pool = m; rec.k = 0; rec.rip = ripple(rec.fx, "#BFE3FF", 0.5, 0.007); }
      rec.shine("led", s.on ? 2.2 : 0); return (dt) => { rec.k += ((s.on ? 1 : 0) - rec.k) * Math.min(1, dt * 0.9); rec.pool.scale.setScalar(Math.max(0.001, rec.k * 0.62)); rec.fx.visible = rec.k > 0.02; if (s.on) rec.rip.step(dt); return s.on ? true : rec.k > 0.02; };
    },
    pretend: [{ state: "on", attributes: {} }, { state: "off", attributes: {} }],
  },
  camera: {
    name: "Camera", icon: "dev:camera", domains: ["camera", "binary_sensor", "switch"], mount: "wall", z: 2.4, group: "safe", col: "#8B6CFF",
    make() { const g = new THREE.Group(), w = white(); const p = cyl(g, 0.036, 0.036, 0.012, w, 0, 0, 0.006, 36); p.rotation.x = Math.PI / 2; const arm = cyl(g, 0.009, 0.009, 0.07, w, 0, -0.01, 0.045, 14); arm.rotation.x = Math.PI / 2 - 0.25; const h = new THREE.Group(); h.position.set(0, -0.03, 0.12); h.rotation.x = 0.32; h.name = "head"; g.add(h); const b = cyl(h, 0.032, 0.032, 0.12, w, 0, 0, 0, 40); b.rotation.x = Math.PI / 2; const f = cyl(h, 0.029, 0.031, 0.006, black(), 0, 0, 0.062, 40); f.rotation.x = Math.PI / 2; const ln = mk(new THREE.SphereGeometry(0.012, 24, 14), solid("#1C2A44", { rough: 0.02, clear: 1 }), 0, 0, 0.06); h.add(ln); const vis = box(h, 0.07, 0.004, 0.13, 0.002, w, 0, 0.036, 0.012); vis.castShadow = true; for (let i = 0; i < 6; i++) h.add(mk(new THREE.CircleGeometry(0.0022, 10), dark(), Math.cos(i * 1.047) * 0.021, Math.sin(i * 1.047) * 0.021, 0.0655)); const l = mk(new THREE.CircleGeometry(0.003, 12), lamp("#FF3B3B"), 0, -0.0245, 0.0656); l.name = "led"; h.add(l); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const on = !["off", "idle", "standby"].includes(st.state) || st.attributes?.motion_detection === true; return { on, label: { recording: "Recording", streaming: "Live", idle: "Ready", on: "On", off: "Off" }[st.state] || st.state }; },
    run(rec, s) { if (!rec.fx) { rec.fx = fx(rec.obj); const L = 3.2, c = noTouch(new THREE.Mesh(new THREE.ConeGeometry(L * 0.62, L, 4, 1, true), new THREE.MeshBasicMaterial({ color: "#8B6CFF", transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide }))); c.geometry.rotateY(Math.PI / 4); c.geometry.translate(0, -L / 2, 0); c.geometry.rotateX(-Math.PI / 2); c.scale.y = 0.62; c.rotation.x = 0.42; c.position.set(0, -0.05, 0.18); rec.fx.add(c); } rec.fx.visible = s.on; rec.shine("led", s.on ? 2.4 : 0); let t = 0; return s.on && ((dt) => { t += dt; rec.shine("led", t % 1.6 < 1.1 ? 2.4 : 0.2); return rec.fx.visible; }); },
    pretend: [{ state: "recording", attributes: {} }, { state: "idle", attributes: {} }],
  },
  doorbell: {
    name: "Doorbell", icon: "dev:doorbell", domains: ["event", "binary_sensor", "camera", "button"], mount: "wall", z: 1.4, group: "safe", col: "#F5B041",
    make() { const g = new THREE.Group(); box(g, 0.05, 0.14, 0.024, 0.012, dark(), 0, 0, 0.012); const ln = mk(new THREE.SphereGeometry(0.011, 24, 14), solid("#1C2A44", { rough: 0.02, clear: 1 }), 0, 0.04, 0.02); g.add(ln); const b = cyl(g, 0.0135, 0.0135, 0.005, metal("#C9CCD1", 0.25), 0, -0.035, 0.0255, 36); b.rotation.x = Math.PI / 2; const r = mk(new THREE.TorusGeometry(0.0165, 0.0018, 8, 48), lamp("#7FD4FF"), 0, -0.035, 0.0255); r.name = "led"; g.add(r); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; let on = ["on", "ringing", "ring"].includes(st.state); if (!on && /^\d{4}-/.test(st.state)) on = Date.now() - Date.parse(st.state) < 30000; return { on, label: on ? "Ringing" : "Ready" }; },
    run(rec, s) { if (!rec.fx) { rec.fx = fx(rec.obj); rec.rip = ripple(rec.fx, "#F5B041", 0.32, -0.035, false); for (const m of rec.rip.list) m.position.z = 0.03; } rec.fx.visible = s.on; rec.shine("led", s.on ? 2.6 : 0.9); return s.on && ((dt) => { rec.rip.step(dt * 1.8); return rec.fx.visible; }); },
    pretend: [{ state: "on", attributes: {} }, { state: "off", attributes: {} }],
  },
  alarm: {
    name: "Alarm keypad", icon: "dev:alarm", domains: ["alarm_control_panel"], mount: "wall", z: 1.45, group: "safe", col: "#FF6B6B",
    make() { const g = new THREE.Group(); box(g, 0.13, 0.18, 0.02, 0.012, white(), 0, 0, 0.01); screen(g, 0.108, 0.05, 0, 0.055, 0.0215); for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) box(g, 0.028, 0.018, 0.005, 0.004, solid("#DDE0E6", { rough: 0.5 }), (c - 1) * 0.036, 0.013 - r * 0.0245, 0.0215); const l = mk(new THREE.BoxGeometry(0.108, 0.003, 0.003), lamp("#4FD1A5"), 0, 0.0865, 0.0205); l.name = "led"; g.add(l); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const label = { disarmed: "Disarmed", armed_home: "Armed home", armed_away: "Armed away", armed_night: "Armed night", armed_vacation: "Armed away", armed_custom_bypass: "Armed home", arming: "Arming", pending: "Arming", triggered: "Alarm" }[st.state] || st.state; return { on: st.state !== "disarmed", alert: st.state === "triggered", armed: /^armed/.test(st.state), label }; },
    run(rec, s, e) { const col = s.alert ? "#FF3B3B" : s.armed ? "#FF8A5B" : s.on ? "#F5B041" : "#4FD1A5"; rec.obj.getObjectByName("display").userData.paint((k, w, h) => { k.fillStyle = "#0E1016"; k.fillRect(0, 0, w, h); k.strokeStyle = col; k.lineWidth = 7; k.beginPath(); const x = 46, y = h / 2; k.moveTo(x, y - 34); k.lineTo(x + 26, y - 22); k.lineTo(x + 26, y + 4); k.quadraticCurveTo(x + 24, y + 26, x, y + 36); k.quadraticCurveTo(x - 24, y + 26, x - 26, y + 4); k.lineTo(x - 26, y - 22); k.closePath(); k.stroke(); fit(k, e.word(s.label || "Disarmed"), w * 0.64, y + 2, w * 0.58, 44, "#fff"); }); rec.shine("display", 1); rec.tint("led", col); rec.shine("led", 1.8); rec.alarmLight("#FF3B3B", s.alert); let t = 0; return s.alert && ((dt) => { t += dt; const p = t % 0.8 < 0.4 ? 1 : 0.08; rec.shine("led", 3 * p); rec.pulse(p); return rec.alarming; }); },
    pretend: [{ state: "armed_away", attributes: {} }, { state: "triggered", attributes: {} }, { state: "disarmed", attributes: {} }],
  },
  siren: {
    name: "Siren", icon: "dev:siren", domains: ["siren", "switch"], mount: "wall", z: 2.3, group: "safe", col: "#FF6B6B",
    make() { const g = new THREE.Group(); box(g, 0.15, 0.17, 0.05, 0.02, white(), 0, -0.02, 0.025); for (let i = 0; i < 6; i++) box(g, 0.08, 0.004, 0.003, 0.001, dark(), 0, -0.04 - i * 0.009, 0.051); const d = mk(new THREE.CapsuleGeometry(0.022, 0.07, 8, 24), lamp("#FF3B3B"), 0, 0.03, 0.045); d.rotation.z = Math.PI / 2; d.scale.z = 0.6; d.name = "led"; d.material.color.set("#7A1D1D"); g.add(d); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const on = st.state === "on"; return { on, alert: on, label: on ? "Alarm" : "Off" }; },
    run(rec, s) { rec.alarmLight("#FF3B3B", s.on); rec.shine("led", s.on ? 3 : 0.0); let t = 0; return s.on && ((dt) => { t += dt * 6; const p = 0.5 + 0.5 * Math.sin(t); rec.shine("led", 0.2 + 3 * p); rec.pulse(p); return rec.alarming; }); },
    pretend: [{ state: "on", attributes: {} }, { state: "off", attributes: {} }],
  },
  socket: {
    name: "Smart socket", icon: "dev:socket", domains: ["switch", "input_boolean", "light"], mount: "wall", z: 0.35, group: "power", col: "#FFC46B",
    make() { const g = new THREE.Group(), w = white(), d = dark(); box(g, 0.086, 0.086, 0.01, 0.006, w, 0, 0, 0.005); box(g, 0.0065, 0.012, 0.003, 0.001, d, 0, 0.012, 0.0095); for (const x of [-0.011, 0.011]) box(g, 0.0085, 0.006, 0.003, 0.001, d, x, -0.01, 0.0095); const sw = box(g, 0.012, 0.022, 0.006, 0.002, w, 0.028, 0.022, 0.0115); sw.name = "rock"; const l = mk(new THREE.CircleGeometry(0.0024, 12), lamp("#FF8A3D"), 0.028, 0.036, 0.0106); l.name = "led"; g.add(l); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const on = st.state === "on", p = st.attributes?.current_power_w ?? st.attributes?.power; return { on, label: on ? (p != null ? `${short(+p)} W` : "On") : "Off" }; },
    run(rec, s) { rec.shine("led", s.on ? 2.4 : 0); const r = rec.obj.getObjectByName("rock"), g = s.on ? 0.18 : -0.18; return r && ((dt) => { r.rotation.x = spring(r.userData, "x", r.rotation.x, g, dt, 620, 26); return r.rotation.x !== g; }); },
    pretend: [{ state: "on", attributes: {} }, { state: "off", attributes: {} }],
  },
  button: {
    name: "Scene button", icon: "dev:button", domains: ["scene", "script", "button", "input_button", "automation", "input_boolean", "event", "switch", "input_select", "select"], mount: "wall", z: 1.15, group: "power", col: "#8B6CFF",
    make() { const g = new THREE.Group(), w = white(); box(g, 0.086, 0.086, 0.009, 0.007, w, 0, 0, 0.0045); for (const x of [-1, 1]) for (const y of [-1, 1]) { box(g, 0.036, 0.036, 0.005, 0.004, solid("#EDEEF1", { rough: 0.45 }), x * 0.0195, y * 0.0195, 0.0105); const l = mk(new THREE.BoxGeometry(0.012, 0.0014, 0.001), lamp("#8B6CFF"), x * 0.0195, y * 0.0195 - 0.012, 0.0132); l.name = "led"; g.add(l); } return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const recent = /^\d{4}-/.test(st.state) && Date.now() - Date.parse(st.state) < 4000, on = st.state === "on" || recent; return { on, label: on ? "On" : /^\d{4}-|off|unknown/.test(st.state) ? "Ready" : st.state }; },
    run(rec, s) { if (!rec.fx) { rec.fx = fx(rec.obj); rec.rip = ripple(rec.fx, "#8B6CFF", 0.22, 0, false); for (const m of rec.rip.list) m.position.z = 0.016; } rec.shine("led", s.on ? 2.2 : 0.6); rec.fx.visible = s.on; let t = 0; return s.on && ((dt) => { t += dt; rec.rip.step(dt * 2.4); if (t > 3) rec.fx.visible = false; return rec.fx.visible; }); },
    pretend: [{ state: "on", attributes: {} }, { state: "off", attributes: {} }],
  },
  power: {
    name: "Energy meter", icon: "dev:power", domains: ["sensor"], dc: ["power", "energy", "current", "voltage", "gas", "water", "apparent_power", "monetary"], mount: "wall", z: 1.55, group: "power", col: "#FFC46B",
    make() { const g = new THREE.Group(); box(g, 0.18, 0.24, 0.07, 0.012, solid("#E4E6EA", { rough: 0.45 }), 0, 0, 0.035); box(g, 0.15, 0.1, 0.006, 0.004, dark(), 0, 0.045, 0.071); screen(g, 0.136, 0.082, 0, 0.045, 0.0745); const d = cyl(g, 0.045, 0.045, 0.0035, metal("#C9CCD1", 0.25), 0, -0.04, 0.05, 48); const w = new THREE.Group(); w.name = "spin"; w.position.set(0, -0.04, 0.05); d.position.set(0, 0, 0); w.add(d); w.add(mk(new THREE.BoxGeometry(0.012, 0.0037, 0.004), solid("#D84B3B", { rough: 0.4 }), 0.0435, 0, 0)); g.add(w); box(g, 0.11, 0.022, 0.004, 0.002, dark(), 0, -0.04, 0.0705); for (const x of [-0.05, 0, 0.05]) cyl(g, 0.009, 0.009, 0.05, grey(), x, -0.14, 0.035, 14); return g; },
    state: reading,
    run(rec, s, e) { rec.obj.getObjectByName("display").userData.paint((k, w, h) => { fit(k, s.text || "–", w / 2, h * 0.42, w * 0.9, 88, "#CFF5E4"); fit(k, s.unit || "", w / 2, h * 0.8, w * 0.8, 30, "#7FBFA6", 500); }); rec.shine("display", s.on ? 1 : 0.35); const sp = rec.obj.getObjectByName("spin"), v = /^k?W$/.test(s.unit || "") ? Math.min(6, Math.sqrt(Math.max(0, s.value * (s.unit === "kW" ? 1000 : 1))) / 12) : 0; const key = rec.key; return v > 0.02 && ((dt) => { sp.rotation.y += dt * v; return rec.key === key; }); },
    pretend: [{ state: "1240", attributes: { unit_of_measurement: "W", device_class: "power" } }, { state: "180", attributes: { unit_of_measurement: "W", device_class: "power" } }],
  },
  solar: {
    name: "Solar panels", icon: "dev:solar", domains: ["sensor", "switch"], dc: ["power", "energy"], mount: "floor", s: [3.1, 1.7], group: "power", col: "#F5B041",
    make() { const g = new THREE.Group(), al = metal("#B9BCC2", 0.35), cell = solid("#14223F", { rough: 0.08, clear: 1 }), ln = solid("#8FA3C4", { rough: 0.4 }); const t = new THREE.Group(); t.position.set(0, 0.62, 0); t.rotation.x = 0.42; g.add(t); for (let i = -1; i <= 1; i++) { box(t, 1.0, 0.035, 1.65, 0.006, al, i * 1.03, 0, 0); const c = box(t, 0.96, 0.004, 1.61, 0.001, cell, i * 1.03, 0.0185, 0); c.name = i === 0 ? "cells" : ""; for (let k = 1; k < 6; k++) box(t, 0.0025, 0.001, 1.6, 0.0004, ln, i * 1.03 - 0.48 + k * 0.16, 0.021, 0); for (let k = 1; k < 10; k++) box(t, 0.95, 0.001, 0.0025, 0.0004, ln, i * 1.03, 0.021, -0.8 + k * 0.161); } for (const x of [-1.3, 0, 1.3]) { cyl(g, 0.02, 0.02, 0.98, al, x, 0.47, -0.62, 12); cyl(g, 0.02, 0.02, 0.3, al, x, 0.14, 0.66, 12); } return g; },
    state(st) { const r = reading(st); return { ...r, on: (r.value || 0) > 5 || st?.state === "on" }; },
    run(rec, s) { if (!rec.fx) { rec.fx = fx(rec.obj); rec.flow = puffs(rec.fx, 26, { color: "#FFD777", size: 0.07, opacity: 0.85, speed: 0.35, path: (t, a) => { const x = -1.5 + a * 3; return [x * (1 - t), 0.72 + (1 - t) * 0.35 * Math.sin(a * 9) - t * 0.65, -0.55 + t * 1.5]; } }); } rec.fx.visible = s.on; return s.on && ((dt) => { rec.flow.step(dt * (0.5 + Math.min(2, (s.value || 800) / 1500))); return rec.fx.visible; }); },
    pretend: [{ state: "3200", attributes: { unit_of_measurement: "W" } }, { state: "0", attributes: { unit_of_measurement: "W" } }],
  },
  car: {
    name: "Car", icon: "dev:car", domains: ["device_tracker", "binary_sensor", "sensor", "person", "input_boolean"], dc: ["battery", "presence", "occupancy", "plug", "battery_charging"], mount: "floor", s: [1.85, 4.5], group: "power", col: "#8B6CFF",
    make(dv) { return car(dv.color || "#3A4256"); },
    state(st) { if (!st) return { on: true, label: "" }; if (isDead(st)) return { on: false, label: "" }; const v = num(st), a = st.attributes || {}, bat = v != null && a.unit_of_measurement === "%" ? v : a.battery_level; const on = v != null ? true : ["home", "on", "charging"].includes(st.state); return { on, level: bat ?? null, label: bat != null ? `${Math.round(bat)}%` : on ? "Home" : "Away" }; },
    // it drives in when it comes home and drives off when it leaves
    run(rec, s, e) { const b = rec.obj.getObjectByName("body"), far = 7; if (rec.k == null || e._instant) { rec.k = s.on ? 0 : 1; b.position.z = rec.k * far; b.visible = s.on; } b.visible = true; const wheels = []; b.traverse((o) => { if (o.name === "wheel") wheels.push(o); }); rec.shine("led", s.on ? 0.5 : 0); const put = () => { b.position.z = rec.k * far; b.visible = rec.k < 0.995; for (const w of wheels) w.rotation.x = (rec.k * far) / 0.34; rec.shine("lights", rec.k > 0.01 && rec.k < 0.99 ? 2.4 : 0); }; put(); return (dt) => { rec.k = motor(rec, "k", rec.k, s.on ? 0 : 1, dt, 0.34, 0.16); put(); e.shadowsDirty = true; return rec.k !== (s.on ? 0 : 1); }; },
    pretend: [{ state: "not_home", attributes: {} }, { state: "home", attributes: { battery_level: 76 } }],
  },
  battery: {
    name: "Home battery", icon: "dev:battery", domains: ["sensor"], dc: ["battery", "energy", "energy_storage", "power"], mount: "wall", z: 0.95, group: "power", col: "#4FD1A5",
    make() { const g = new THREE.Group(); box(g, 0.75, 1.1, 0.16, 0.03, white(), 0, 0, 0.08); box(g, 0.7, 1.05, 0.004, 0.001, solid("#EDEEF0", { rough: 0.25, clear: 0.6 }), 0, 0, 0.161); const bar = box(g, 0.012, 0.8, 0.004, 0.002, dark(), 0.3, 0, 0.1635); bar.name = "slot"; const l = mk(new THREE.BoxGeometry(0.0105, 1, 0.004), lamp("#4FD1A5"), 0.3, 0, 0.1655); l.name = "led"; g.add(l); return g; },
    state(st) { const r = reading(st); return { ...r, level: r.unit === "%" && r.value != null ? Math.max(0, Math.min(100, r.value)) : r.on ? 70 : 0 }; },
    run(rec, s) { const l = rec.obj.getObjectByName("led"); rec.k ??= 0; const put = () => { const h = Math.max(0.01, (rec.k / 100) * 0.79); l.scale.y = h; l.position.y = -0.395 + h / 2; }; put(); rec.tint("led", health("battery", s.level)); rec.shine("led", s.on ? 1.8 : 0); return (dt) => { rec.k = near(rec.k, s.level, dt, 2.2); put(); return rec.k !== s.level; }; },
    pretend: [{ state: "82", attributes: { unit_of_measurement: "%", device_class: "battery" } }, { state: "18", attributes: { unit_of_measurement: "%", device_class: "battery" } }],
  },
  charger: {
    name: "Car charger", icon: "dev:charger", domains: ["switch", "sensor", "binary_sensor", "select"], dc: ["power", "battery_charging", "plug", "enum", "energy", "current"], mount: "wall", z: 1.2, group: "power", col: "#4FD1A5",
    make() { const g = new THREE.Group(); box(g, 0.2, 0.32, 0.11, 0.04, white(), 0, 0, 0.06); box(g, 0.15, 0.24, 0.008, 0.02, black(), 0, 0.01, 0.114); const l = mk(new THREE.CapsuleGeometry(0.004, 0.17, 6, 12), lamp("#4FD1A5"), 0, 0.01, 0.119); l.name = "led"; g.add(l); const rub = solid("#17181C", { rough: 0.7 }); tube(g, [[0.03, -0.16, 0.06], [0.05, -0.36, 0.09], [0.16, -0.55, 0.12], [0.27, -0.4, 0.11], [0.24, -0.1, 0.09], [0.16, 0.02, 0.09]], 0.011, rub); const p = cyl(g, 0.022, 0.026, 0.09, rub, 0.135, 0.04, 0.09, 20); p.rotation.z = 0.9; return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const v = num(st), on = v != null ? v > 0.02 : ["on", "charging", "Charging"].includes(st.state); return { on, label: v != null ? reading(st).label : on ? "Charging" : "Ready" }; },
    run(rec, s) { rec.shine("led", s.on ? 2 : 0.5); let t = 0; return s.on && ((dt) => { t += dt * 2.2; rec.shine("led", 1.3 + Math.sin(t) * 1.1); return rec.s === s; }); },
    pretend: [{ state: "charging", attributes: {} }, { state: "off", attributes: {} }],
  },
  garage: {
    name: "Garage door or gate", icon: "dev:garage", domains: ["cover", "binary_sensor", "switch", "lock"], dc: ["garage", "gate", "garage_door", "shutter", "door", "opening"], mount: "floor", s: [2.6, 0.2], group: "power", col: "#4E8CFF",
    make(dv) { const g = new THREE.Group(), W = dv.len || 2.6, H = 2.15, fr = solid("#D9DBDF", { rough: 0.5, metal: 0.3 }), pn = solid(dv.color || "#8B9099", { rough: 0.45, metal: 0.35 }); for (const s of [-1, 1]) box(g, 0.09, H + 0.1, 0.12, 0.006, fr, s * (W / 2 + 0.03), H / 2 + 0.05, 0); box(g, W + 0.15, 0.16, 0.14, 0.006, fr, 0, H + 0.12, 0); const d = new THREE.Group(); d.name = "panels"; g.add(d); const n = 5, h = H / n; for (let i = 0; i < n; i++) { const q = new THREE.Group(); q.userData.i = i; q.userData.h = h; d.add(q); box(q, W, h - 0.006, 0.04, 0.006, pn, 0, h / 2, 0); for (let k = 0; k < Math.round(W / 0.62); k++) { const m = Math.round(W / 0.62), pw = W / m; box(q, pw - 0.1, h - 0.13, 0.012, 0.004, pn, -W / 2 + (k + 0.5) * pw, h / 2, 0.02); if (i === n - 1) box(q, pw - 0.16, h - 0.2, 0.004, 0.002, black(), -W / 2 + (k + 0.5) * pw, h / 2, 0.027); } } return g; },
    state(st) { if (!st) return { open: 0, on: false, label: "" }; const p = st.attributes?.current_position, open = p != null ? p / 100 : ["open", "opening", "on", "unlocked"].includes(st.state) ? 1 : 0; return { open, on: open > 0.02, label: { opening: "Opening", closing: "Closing" }[st.state] || (open > 0.98 ? "Open" : open < 0.02 ? "Closed" : `${Math.round(open * 100)}%`) }; },
    run(rec, s, e) { rec.k ??= s.open; const ps = rec.obj.getObjectByName("panels").children, H = 2.15, put = () => { for (const q of ps) { const y = q.userData.i * q.userData.h + rec.k * H; if (y >= H - 0.001) { q.position.set(0, H + 0.02, -0.06 - (y - H) - q.userData.h); q.rotation.x = Math.PI / 2; } else { q.position.set(0, y, 0); q.rotation.x = 0; if (y + q.userData.h > H) { const o = (y + q.userData.h - H) / q.userData.h; q.rotation.x = -o * Math.PI * 0.45; } } } }; put(); return (dt) => { rec.k = motor(rec, "k", rec.k, s.open, dt, 0.32, 0.3); put(); e.shadowsDirty = true; return rec.k !== s.open; }; },
    pretend: [{ state: "open", attributes: {} }, { state: "closed", attributes: {} }],
  },
  valve: {
    name: "Water valve", icon: "dev:valve", domains: ["valve", "switch"], mount: "wall", z: 0.6, group: "water", col: "#4EA8FF",
    make() { const g = new THREE.Group(), cu = metal("#B8794A", 0.3), br = metal("#C9A35A", 0.3); const p = cyl(g, 0.012, 0.012, 0.6, cu, 0, 0, 0.06, 18); p.rotation.z = Math.PI / 2; const b = cyl(g, 0.022, 0.022, 0.07, br, 0, 0, 0.06, 8); b.rotation.z = Math.PI / 2; cyl(g, 0.008, 0.008, 0.04, br, 0, 0.03, 0.06, 14); box(g, 0.07, 0.05, 0.06, 0.01, white(), 0, 0.075, 0.06); const h = new THREE.Group(); h.name = "handle"; h.position.set(0, 0.103, 0.06); box(h, 0.085, 0.008, 0.014, 0.003, solid("#D84B3B", { rough: 0.4 }), 0, 0, 0); g.add(h); const l = mk(new THREE.CircleGeometry(0.004, 14), lamp("#4EA8FF"), 0.02, 0.085, 0.0905); l.name = "led"; g.add(l); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const on = ["open", "opening", "on"].includes(st.state); return { on, label: on ? "Open" : "Closed" }; },
    run(rec, s) { const h = rec.obj.getObjectByName("handle"), goal = s.on ? 0 : Math.PI / 2; rec.shine("led", s.on ? 2 : 0); if (!rec.fx) { rec.fx = fx(rec.obj); rec.flow = puffs(rec.fx, 16, { color: "#8CCBFF", size: 0.03, opacity: 0.9, speed: 0.7, path: (t) => [-0.3 + t * 0.6, 0, 0.076] }); } rec.fx.visible = s.on; return (dt) => { h.rotation.y = spring(h.userData, "y", h.rotation.y, goal, dt, 60, 11); if (s.on) rec.flow.step(dt); return s.on ? rec.fx.visible : Math.abs(goal - h.rotation.y) > 0.01; }; },
    pretend: [{ state: "open", attributes: {} }, { state: "closed", attributes: {} }],
  },
  sprinkler: {
    name: "Garden sprinkler", icon: "dev:sprinkler", domains: ["switch", "valve", "binary_sensor"], mount: "floor", s: [0.12, 0.12], group: "water", col: "#4EA8FF",
    make() { const g = new THREE.Group(); cyl(g, 0.03, 0.034, 0.08, dark(), 0, 0.04, 0, 24); const h = new THREE.Group(); h.name = "spin"; h.position.y = 0.1; g.add(h); cyl(h, 0.018, 0.022, 0.05, solid("#2F6FB5", { rough: 0.4 }), 0, 0, 0, 20); for (const s of [-1, 1]) { const n = cyl(h, 0.005, 0.007, 0.05, grey(), s * 0.025, 0.01, 0, 12); n.rotation.z = -s * 1.0; } return g; },
    state: onOff("Watering", "Off"),
    run(rec, s) { if (!rec.fx) { rec.fx = fx(rec.obj); rec.spr = puffs(rec.fx, 420, { color: "#EAF6FF", size: 0.075, opacity: 0.8, speed: 0.75, path: (t, a, b, i) => { const an = (i % 2 ? Math.PI : 0) + (a - 0.5) * 0.35 - t * 0.9, r = t * (1.6 + b * 1.1); return [Math.cos(an) * r, 0.13 + t * 2.3 - t * t * 2.42, Math.sin(an) * r]; } }); } rec.fx.visible = s.on; const h = rec.obj.getObjectByName("spin"); return (dt) => { rec.w = near(rec.w || 0, s.on ? 2.2 : 0, dt, 1.6); h.rotation.y += dt * rec.w; rec.fx.rotation.y = h.rotation.y; if (s.on) rec.spr.step(dt); return s.on ? rec.fx.visible : rec.w > 0; }; },
    pretend: [{ state: "on", attributes: {} }, { state: "off", attributes: {} }],
  },
  tank: {
    name: "Water tank", icon: "dev:tank", domains: ["sensor", "binary_sensor"], dc: ["volume_storage", "volume", "water", "distance", "moisture", "battery"], mount: "floor", s: [1.1, 1.1], group: "water", col: "#4EA8FF",
    make() { const g = new THREE.Group(), b = solid("#E8EAED", { rough: 0.55 }); cyl(g, 0.52, 0.52, 1.2, b, 0, 0.62, 0, 64); for (let i = 0; i < 5; i++) { const r = mk(new THREE.TorusGeometry(0.52, 0.018, 10, 72), b, 0, 0.14 + i * 0.24, 0); r.rotation.x = Math.PI / 2; g.add(r); } const t = mk(new THREE.SphereGeometry(0.52, 56, 16, 0, Math.PI * 2, 0, Math.PI / 2), b, 0, 1.22, 0); t.scale.y = 0.32; g.add(t); cyl(g, 0.17, 0.18, 0.06, dark(), 0, 1.4, 0, 36); const sl = box(g, 0.075, 1.02, 0.02, 0.01, black(), 0, 0.62, 0.525); sl.castShadow = false; const w = mk(new THREE.BoxGeometry(0.05, 1, 0.012), lamp("#3E9BFF"), 0, 0.62, 0.534); w.name = "led"; w.material.color.set("#1D5FA8"); g.add(w); cyl(g, 0.02, 0.02, 0.2, grey(), 0.3, 0.05, 0.46, 14); return g; },
    state(st) { const r = reading(st), low = st?.state === "on" && r.value == null; return { ...r, level: r.unit === "%" && r.value != null ? Math.max(0, Math.min(100, r.value)) : low ? 8 : 60 }; },
    run(rec, s) { const l = rec.obj.getObjectByName("led"); rec.k ??= s.level; rec.shine("led", 1.1); rec.tint("led", s.level < 15 ? "#FF6B6B" : "#3E9BFF"); let t = 0; const put = () => { const h = Math.max(0.01, (rec.k / 100) * 0.98); l.scale.y = h; l.position.y = 0.13 + h / 2; }; put(); return (dt) => { t += dt; rec.k += (s.level - rec.k) * Math.min(1, dt * 2); put(); return Math.abs(s.level - rec.k) > 0.1; }; },
    pretend: [{ state: "84", attributes: { unit_of_measurement: "%" } }, { state: "12", attributes: { unit_of_measurement: "%" } }],
  },
  plantcare: {
    name: "Plant sensor", icon: "dev:plantcare", domains: ["sensor", "plant", "binary_sensor"], dc: ["moisture", "humidity", "conductivity", "problem"], mount: "floor", s: [0.3, 0.3], group: "water", col: "#4FD1A5",
    make() { const g = new THREE.Group(), pot = [[0, 0], [0.095, 0], [0.105, 0.02], [0.13, 0.22], [0.14, 0.23], [0.138, 0.25], [0.12, 0.25], [0.115, 0.2], [0, 0.2]].map((p) => new THREE.Vector2(...p)); g.add(mk(new THREE.LatheGeometry(pot, 48), solid("#C98B63", { rough: 0.8 }))); const so = cyl(g, 0.115, 0.115, 0.01, solid("#3E2F24", { rough: 1 }), 0, 0.215, 0, 36); so.castShadow = false; const lf = solid("#4F7F45", { rough: 0.55 }), l0 = new THREE.SphereGeometry(1, 16, 10); const top = new THREE.Group(); top.name = "leaves"; top.position.y = 0.21; g.add(top); for (let i = 0; i < 15; i++) { const a = i * 2.4, t = 0.5 + (i % 5) * 0.13, st = new THREE.Group(); st.rotation.set(0, a, 0); const arm = new THREE.Group(); arm.rotation.z = -t; st.add(arm); const sm = mk(new THREE.CylinderGeometry(0.003, 0.004, 0.2 + (i % 3) * 0.05, 6), lf, 0, 0.1, 0); arm.add(sm); const q = mk(l0, lf, 0, 0.23 + (i % 3) * 0.05, 0); q.scale.set(0.045, 0.075, 0.008); q.rotation.y = 1.2; arm.add(q); top.add(st); } box(g, 0.022, 0.09, 0.008, 0.004, white(), 0.075, 0.27, 0.03); const l = mk(new THREE.CircleGeometry(0.004, 12), lamp("#4FD1A5"), 0.075, 0.3, 0.0345); l.name = "led"; g.add(l); return g; },
    state(st) { const r = reading(st); if (st && r.value == null) return { on: st.state === "on" || st.state === "problem", level: st.state === "on" || st.state === "problem" ? 10 : 50, label: st.state === "on" || st.state === "problem" ? "Needs water" : "Good" }; return { ...r, level: r.value ?? 50 }; },
    run(rec, s) { const top = rec.obj.getObjectByName("leaves"), dry = Math.max(0, Math.min(1, (28 - s.level) / 22)); rec.tint("led", health("moisture", s.level)); rec.shine("led", 2); rec.k ??= dry; const put = () => top.children.forEach((c, i) => { c.children[0].rotation.z = -(0.5 + (i % 5) * 0.13) - rec.k * 0.75; }); put(); return (dt) => { rec.k += (dry - rec.k) * Math.min(1, dt * 1.5); put(); return Math.abs(dry - rec.k) > 0.005; }; },
    pretend: [{ state: "46", attributes: { unit_of_measurement: "%", device_class: "moisture" } }, { state: "9", attributes: { unit_of_measurement: "%", device_class: "moisture" } }],
  },
  mower: {
    name: "Robot mower", icon: "dev:mower", domains: ["lawn_mower", "vacuum", "switch"], mount: "floor", s: [0.45, 0.6], group: "out", col: "#5FBF77",
    make() { const g = new THREE.Group(), b = solid("#2B2E35", { rough: 0.4, clear: 0.4 }), a = solid("#5FBF77", { rough: 0.4 }); const s = mk(new THREE.SphereGeometry(0.3, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), b, 0, 0.08, 0); s.scale.set(0.72, 0.5, 1); g.add(s); box(g, 0.42, 0.06, 0.58, 0.03, b, 0, 0.075, 0); box(g, 0.1, 0.02, 0.3, 0.008, a, 0, 0.225, -0.04); for (const x of [-1, 1]) { const w = cyl(g, 0.1, 0.1, 0.05, solid("#17181C", { rough: 0.85 }), x * 0.21, 0.1, -0.16, 28); w.rotation.z = Math.PI / 2; const q = cyl(g, 0.04, 0.04, 0.03, dark(), x * 0.13, 0.04, 0.22, 18); q.rotation.z = Math.PI / 2; } const l = mk(new THREE.BoxGeometry(0.12, 0.008, 0.004), lamp("#7FE0A0"), 0, 0.1, 0.292); l.name = "led"; g.add(l); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const on = ["mowing", "on", "cleaning"].includes(st.state); return { on, label: { mowing: "Mowing", docked: "Docked", returning: "Going home", paused: "Paused", error: "Problem" }[st.state] || (on ? "Mowing" : "Off") }; },
    run(rec, s, e) { rec.shine("led", s.on ? 2 : 0.3); return e.roam(rec, s.on, 0.35, true); },
    pretend: [{ state: "mowing", attributes: {} }, { state: "docked", attributes: {} }],
  },
  projector: {
    name: "Projector", icon: "dev:projector", domains: ["media_player", "switch", "remote"], mount: "ceiling", group: "play", col: "#8B6CFF",
    make(dv) { const g = new THREE.Group(); cyl(g, 0.012, 0.012, 0.22, grey(), 0, -0.11, 0, 14); cyl(g, 0.05, 0.05, 0.01, white(), 0, -0.005, 0, 28); box(g, 0.34, 0.11, 0.26, 0.03, white(), 0, -0.275, 0); const l = cyl(g, 0.036, 0.036, 0.03, black(), 0.08, -0.275, 0.135, 32); l.rotation.x = Math.PI / 2; const q = mk(new THREE.SphereGeometry(0.03, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), lamp("#DDE9FF"), 0.08, -0.275, 0.146); q.rotation.x = Math.PI / 2; q.scale.y = 0.4; q.name = "led"; g.add(q); for (let i = 0; i < 6; i++) box(g, 0.1, 0.004, 0.002, 0.001, dark(), -0.09, -0.245 - i * 0.012, 0.131); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const on = !["off", "standby", "idle"].includes(st.state); return { on, label: on ? "On" : "Off" }; },
    run(rec, s, e) {
      if (!rec.fx) { rec.fx = fx(rec.obj); const D = rec.dv.throw || 2.8, W = Math.min(2.4, D * 0.78), H = (W * 9) / 16, y = -0.95; const scr = mk(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ color: "#111", emissive: "#fff", emissiveMap: e.tvTexture(), roughness: 0.9 }), 0, y, D); scr.rotation.y = Math.PI; scr.name = "picture"; rec.fx.add(noTouch(scr)); const p = [[-W / 2, y - H / 2], [W / 2, y - H / 2], [W / 2, y + H / 2], [-W / 2, y + H / 2]], v = []; for (let i = 0; i < 4; i++) { const a = p[i], b = p[(i + 1) % 4]; v.push(0.08, -0.275, 0.16, a[0], a[1], D, b[0], b[1], D); } const bg = new THREE.BufferGeometry(); bg.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); rec.fx.add(noTouch(new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: "#C9DAFF", transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false })))); }
      rec.fx.visible = s.on; rec.shine("led", s.on ? 3 : 0); rec.lamp ??= 0; rec.shine("picture", s.on ? rec.lamp : 0); if (!s.on) rec.lamp = 0; return s.on && ((dt) => { if (rec.lamp < 0.85) { rec.lamp = Math.min(0.85, rec.lamp + dt * 0.6); rec.shine("picture", rec.lamp); } e._tvT = (e._tvT || 0) + dt * 0.3; e.paintTv(e._tvT); return rec.fx.visible; });
    },
    pretend: [{ state: "playing", attributes: {} }, { state: "off", attributes: {} }],
  },
  appliance: {
    name: "Washer or other appliance", icon: "dev:appliance", domains: ["sensor", "binary_sensor", "switch", "select", "event", "media_player"], mount: "floor", s: [0.6, 0.6], join: ["washing_machine", "tumble_dryer", "dishwasher", "oven_tower", "microwave", "fridge", "coffee_machine", "cooker", "kitchen_cooker", "dryer"], group: "power", col: "#7FD6FF",
    make(dv) { const g = new THREE.Group(); if (dv.item) return g; const b = white(); box(g, 0.6, 0.85, 0.6, 0.02, b, 0, 0.425, 0); box(g, 0.17, 0.05, 0.006, 0.003, black(), 0.17, 0.77, 0.301); const r = mk(new THREE.TorusGeometry(0.18, 0.024, 16, 56), chrome(), 0, 0.4, 0.302); g.add(r); const d = new THREE.Group(); d.name = "spin"; d.position.set(0, 0.4, 0.3); g.add(d); const c = mk(new THREE.CircleGeometry(0.16, 48), solid("#2B3445", { rough: 0.3, metal: 0.5 })); d.add(c); for (let i = 0; i < 3; i++) { const q = box(d, 0.03, 0.12, 0.012, 0.005, solid(["#7E93B8", "#C7A2A2", "#D9D2C0"][i], { rough: 0.9 }), Math.cos(i * 2.094) * 0.08, Math.sin(i * 2.094) * 0.08, 0.004); q.rotation.z = i * 2.094; } const gl = mk(new THREE.SphereGeometry(0.16, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass(), 0, 0.4, 0.3); gl.rotation.x = Math.PI / 2; gl.scale.y = 0.28; g.add(gl); const l = mk(new THREE.BoxGeometry(0.05, 0.012, 0.002), lamp("#7FD4FF"), 0.17, 0.77, 0.3055); l.name = "led"; g.add(l); return g; },
    state(st) { if (isDead(st)) return { on: false, label: "" }; const v = num(st), w = String(st.state).toLowerCase(), on = v != null ? v > 5 : /^(on|run|running|wash|rinse|spin|dry|cooling|heating|active|brewing|cooking|in_use|inuse|playing|main)/.test(w); return { on, label: v != null ? reading(st).label : on ? "Running" : /finish|end|done|complete/.test(w) ? "Finished" : "Off" }; },
    run(rec, s) { rec.shine("led", s.on ? 2 : 0.15); const sp = rec.obj.getObjectByName("spin") || rec.link?.getObjectByName("spin"); let t = 0; return sp && ((dt) => { t += dt; /* the drum tumbles one way, rests, then the other way */ const go = s.on ? 6 * Math.max(-1, Math.min(1, 2.2 * Math.sin(t * 0.7 + 0.6))) : 0; rec.w = near(rec.w || 0, go, dt, 1.8); sp.rotation.z -= dt * rec.w; return s.on ? rec.s === s : Math.abs(rec.w) > 0.01; }); },
    pretend: [{ state: "running", attributes: {} }, { state: "off", attributes: {} }],
  },
  display: {
    name: "Reading on the wall", icon: "dev:display", domains: ["sensor", "number", "input_number", "weather", "binary_sensor", "counter", "timer"], mount: "wall", z: 1.55, group: "air", col: "#8B6CFF",
    make() { const g = new THREE.Group(); box(g, 0.1, 0.1, 0.016, 0.014, white(), 0, 0, 0.008); screen(g, 0.084, 0.084, 0, 0, 0.0175); return g; },
    state(st) { if (st?.attributes?.temperature != null && num(st) == null) return { on: true, label: `${st.attributes.temperature}°`, text: `${short(st.attributes.temperature)}`, unit: "°", value: st.attributes.temperature, dc: "temperature" }; return reading(st); },
    run(rec, s, e) { const c = health(s.dc, s.value), pct = s.dc === "temperature" ? (s.value - 5) / 35 : s.unit === "%" ? s.value / 100 : s.dc === "carbon_dioxide" ? s.value / 2000 : null; rec.obj.getObjectByName("display").userData.paint((k, w, h) => { k.fillStyle = "#12141B"; k.fillRect(0, 0, w, h); if (pct != null) { k.lineCap = "round"; k.lineWidth = 16; k.strokeStyle = "#2A2D38"; k.beginPath(); k.arc(w / 2, h / 2, w * 0.41, Math.PI * 0.75, Math.PI * 2.25); k.stroke(); k.strokeStyle = c; k.beginPath(); k.arc(w / 2, h / 2, w * 0.41, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * Math.max(0.02, Math.min(1, pct)))); k.stroke(); } fit(k, s.text || "–", w / 2, h * 0.47, w * 0.62, 92); fit(k, s.unit || SIGN[s.dc] || "", w / 2, h * 0.74, w * 0.4, 32, c, 600); }); rec.shine("display", s.on ? 0.95 : 0.3); },
    pretend: [{ state: "23.4", attributes: { unit_of_measurement: "°C", device_class: "temperature" } }, { state: "61", attributes: { unit_of_measurement: "%", device_class: "humidity" } }, { state: "1180", attributes: { unit_of_measurement: "ppm", device_class: "carbon_dioxide" } }],
  },
};
export const THING_GROUPS = [["Climate and air", "air"], ["Safety", "safe"], ["Power and switches", "power"], ["Water", "water"], ["Cinema", "play"], ["Outdoor", "out"]];

// which device an entity is, from what Home Assistant says it is
export function thingFor(domain, dc = "") {
  const byDomain = { camera: "camera", siren: "siren", alarm_control_panel: "alarm", humidifier: "humidifier", water_heater: "boiler", valve: "valve", lawn_mower: "mower", scene: "button", script: "button", button: "button", input_button: "button", automation: "button", input_select: "button", select: "button", plant: "plantcare", number: "display", input_number: "display", weather: "display", counter: "display", timer: "display", input_boolean: "button", remote: "projector" }[domain];
  if (byDomain) return byDomain;
  if (domain === "event") return dc === "doorbell" ? "doorbell" : dc === "motion" ? "motion" : "button";
  if (domain === "cover") return ["garage", "gate"].includes(dc) ? "garage" : null;
  if (domain === "binary_sensor") return { motion: "motion", occupancy: "motion", presence: "motion", moving: "motion", vibration: "motion", sound: "motion", window: "contact", opening: "contact", door: "contact", garage_door: "garage", smoke: "smoke", gas: "smoke", carbon_monoxide: "smoke", heat: "smoke", safety: "smoke", moisture: "leak", battery_charging: "charger", plug: "socket", power: "socket", running: "appliance" }[dc] || null;
  if (domain === "sensor") return { power: "power", energy: "power", current: "power", voltage: "power", apparent_power: "power", water: "power", gas: "power", energy_storage: "battery", volume_storage: "tank", moisture: "plantcare" }[dc] || "display";
  return null;
}

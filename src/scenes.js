// Light scenes: one press sets every lamp of a room, or of the whole home. The ready-made ones look at what each lamp is
// (a ceiling light, a reading lamp, a strip behind the TV, a garden light) and where it stands; your own scenes remember
// exactly how the lamps were when you saved them. Nothing here touches the screen or Home Assistant: it only works out
// what each lamp should do, so it can be tested on its own.
import { inside, ROOM_TYPES } from "./model.js";

// b: brightness 1..100, k: warmth in kelvin, c: a colour [r, g, b], off: switched off
const off = { off: true }, w = (b, k) => ({ b, k }), c = (b, ...rgb) => ({ b, c: rgb });
export const SCENES = [
  { id: "reading", name: "Reading", icon: "mdi:book-open-variant", orb: ["#FFE1B0", "#FFC27A"] },
  { id: "work", name: "Work", icon: "mdi:desk-lamp", orb: ["#FFFFFF", "#DCE8FF"] },
  { id: "movie", name: "Movie", icon: "mdi:movie-open-outline", orb: ["#4338FF", "#FF7A45"] },
  { id: "evening", name: "Evening", icon: "mdi:weather-sunset", orb: ["#FFB566", "#F0852E"] },
  { id: "dinner", name: "Dinner", icon: "mdi:silverware-fork-knife", orb: ["#FFCF8A", "#C2542B"] },
  { id: "bright", name: "Bright", icon: "mdi:white-balance-sunny", orb: ["#FFFFFF", "#FFF1CF"] },
  { id: "relax", name: "Relax", icon: "mdi:sofa-outline", orb: ["#FF9E7A", "#B0508C"] },
  { id: "game", name: "Games", icon: "mdi:gamepad-variant-outline", orb: ["#00D5FF", "#B026FF"] },
  { id: "party", name: "Party", icon: "mdi:party-popper", orb: ["#FF3D9A", "#FFB300"] },
  { id: "aurora", name: "Northern lights", icon: "mdi:creation", orb: ["#2EE6A8", "#3B6BFF"] },
  { id: "night", name: "Good night", icon: "mdi:weather-night", orb: ["#3A3F78", "#151832"] },
  { id: "off", name: "All off", icon: "mdi:lightbulb-off-outline", orb: ["#4A4E66", "#23263A"] },
];
export const FIRST = ["bright", "evening", "movie", "dinner", "night"];

// what a lamp is, in the words the scenes use
export function lampRole(d, room) {
  const look = d.look || "flush", st = d.style || ""; if (!room || ROOM_TYPES[room.type]?.outdoor || ["bollard", "flood"].includes(look)) return "garden";
  if (["tvhalo", "mirrorhalo", "bedglow", "shelf", "cove", "ringcove", "neon", "skirting", "toekick", "cabinet", "curtainlight", "handrail"].includes(st) || look === "step") return "accent";
  if (look === "table" || look === "floor" || st === "reading") return "lamp"; if (["pendant", "chandelier"].includes(look)) return "hang"; if (["wall", "track", "focus", "uplight"].includes(look) || st === "washer") return "mood"; return "ceiling";
}
const TABLE = {
  //          ceiling        hang           lamp           mood           accent                 garden
  reading: [w(28, 2700), w(45, 2700), w(100, 3000), w(30, 2700), w(30, 2700), w(35, 2700)],
  work: [w(100, 4500), w(100, 4000), w(90, 4500), w(70, 4000), w(50, 4000), w(30, 3000)],
  movie: [off, off, w(12, 2200), off, c(45, 70, 60, 255), w(20, 2700)],
  evening: [w(22, 2400), w(55, 2500), w(60, 2400), w(45, 2400), w(55, 2400), w(70, 2700)],
  dinner: [w(18, 2300), w(75, 2500), w(35, 2300), w(40, 2300), w(45, 2300), w(55, 2700)],
  bright: [w(100, 4000), w(100, 3500), w(100, 3500), w(100, 3500), w(100, 3500), w(80, 3000)],
  relax: [off, w(25, 2200), w(40, 2200), c(45, 255, 120, 80), c(55, 230, 80, 140), w(40, 2700)],
  game: [off, c(35, 90, 60, 255), c(45, 0, 200, 255), c(55, 170, 40, 255), c(80, 0, 210, 255), c(25, 60, 90, 255)],
  party: [c(45, 255, 60, 150), c(70, 255, 170, 0), c(70, 160, 40, 255), c(80, 0, 190, 255), c(100, 255, 40, 120), c(70, 255, 120, 0)],
  aurora: [c(14, 40, 90, 255), c(30, 40, 220, 170), c(35, 40, 230, 160), c(45, 60, 110, 255), c(70, 30, 240, 170), c(30, 40, 160, 255)],
  night: [off, off, off, off, off, w(15, 2200)],
  off: [off, off, off, off, off, off],
};
const ROLES = ["ceiling", "hang", "lamp", "mood", "accent", "garden"];
// some rooms are used differently: you still need to see in a kitchen or a bathroom, and the TV room is the one that goes dark
const ROOM = { movie: { kitchen: w(12, 2400), bath: w(15, 2400), hall: w(12, 2200), corridor: w(12, 2200) }, night: { hall: w(6, 2200), corridor: w(6, 2200), bath: w(5, 2200) }, dinner: { kitchen: w(60, 3000), dining: w(80, 2600) } };

// every lamp of the plan with its room; only: a room's id, to set just that one
export function lampsOf(floor, only) {
  const out = []; for (const d of floor?.devices || []) { if ((d.kind || (/^light\./.test(d.entity || "") ? "light" : "")) !== "light") continue; const room = floor.rooms.find((r) => inside([d.x, d.y], r.pts)); if (only && room?.id !== only) continue; out.push({ d, room, role: lampRole(d, room) }); } return out;
}
// what a scene does to each lamp: { deviceId: { off } | { b, k } | { b, c } }
export function sceneLights(scene, floor, only) {
  const res = {}; if (!scene) return res;
  if (scene.lights) { const have = new Set(lampsOf(floor, only || scene.room).map((l) => l.d.id)); for (const [id, v] of Object.entries(scene.lights)) if (have.has(id)) res[id] = v; return res; }
  const row = TABLE[scene.id]; if (!row) return res;
  for (const l of lampsOf(floor, only)) { const r = l.role === "ceiling" || l.role === "hang" ? ROOM[scene.id]?.[l.room?.type] : null; res[l.d.id] = r || row[ROLES.indexOf(l.role)]; } return res;
}
// the lamps as they are now, to keep as a scene of your own
export function captureLights(floor, states, pretends, only) {
  const res = {}; for (const { d } of lampsOf(floor, only)) { const st = states?.[d.entity] || pretends?.get?.(d.id); if (!st || !["on", "off"].includes(st.state)) continue; const a = st.attributes || {}; if (st.state === "off") { res[d.id] = off; continue; } const v = { b: Math.max(1, Math.round((a.brightness ?? 255) / 2.55)) }; if (a.rgb_color && a.color_mode && !/color_temp|brightness|onoff|white/.test(a.color_mode)) v.c = a.rgb_color.map(Math.round); else if (a.color_temp_kelvin) v.k = a.color_temp_kelvin; res[d.id] = v; } return res;
}
// a made-up Home Assistant state, for lamps with no working entity
export const pretendState = (v) => (v.off ? { state: "off", attributes: {} } : { state: "on", attributes: { brightness: Math.round((v.b ?? 100) * 2.55), ...(v.c ? { rgb_color: v.c, color_mode: "rgb" } : v.k ? { color_temp_kelvin: v.k, color_mode: "color_temp" } : {}) } });
// a colour temperature as a colour, for lamps that only take colours, and a colour as the nearest white for those that only take whites
const kToRgb = (k) => { const t = k / 100, cl = (v) => Math.max(0, Math.min(255, Math.round(v))); return t <= 66 ? [255, cl(99.47 * Math.log(t) - 161.12), t <= 19 ? 0 : cl(138.52 * Math.log(t - 10) - 305.04)] : [cl(329.7 * (t - 60) ** -0.1332), cl(288.12 * (t - 60) ** -0.0755), 255]; };
// the calls to make, as few as possible: lamps that do the same thing go together
export function sceneCalls(want, floor, states, secs = 1) {
  const groups = new Map(), add = (dom, svc, data, id) => { const k = `${dom}.${svc}|${JSON.stringify(data)}`; (groups.get(k) || groups.set(k, { dom, svc, data, ids: [] }).get(k)).ids.push(id); };
  for (const d of floor.devices) {
    const v = want[d.id], st = states?.[d.entity]; if (!v || !st || st.state === "unavailable") continue; const dom = d.entity.split(".")[0], a = st.attributes || {}, modes = a.supported_color_modes || [], fade = (a.supported_features & 32) && secs ? { transition: secs } : {};
    if (dom !== "light") { if (["switch", "input_boolean", "fan"].includes(dom)) add("homeassistant", v.off ? "turn_off" : "turn_on", {}, d.entity); continue; }
    if (v.off) { if (st.state !== "off") add("light", "turn_off", fade, d.entity); continue; }
    const data = { ...fade }; if (modes.some((m) => m !== "onoff")) data.brightness_pct = v.b ?? 100; const col = modes.some((m) => /^(rgb|rgbw|rgbww|hs|xy)$/.test(m)), ct = modes.includes("color_temp");
    if (v.c && col) data.rgb_color = v.c; else if (v.k || v.c) { const k = v.k || 2700; if (ct) data.color_temp_kelvin = Math.max(a.min_color_temp_kelvin || 2000, Math.min(a.max_color_temp_kelvin || 6500, k)); else if (col) data.rgb_color = kToRgb(k); }
    add("light", "turn_on", data, d.entity);
  }
  return [...groups.values()].map((g) => [g.dom, g.svc, { ...g.data, entity_id: g.ids.length === 1 ? g.ids[0] : g.ids }]);
}
// does the home look like this scene now? (for the mark on its button)
export function sceneIs(want, floor, states, pretends, isOn) {
  let n = 0, ok = 0; for (const d of floor?.devices || []) { const v = want[d.id]; if (!v) continue; const st = states?.[d.entity] || pretends?.get?.(d.id) || (!d.entity && isOn ? { state: isOn(d.id) ? "on" : "off", attributes: { brightness: 255 } } : null); if (!st || st.state === "unavailable") continue; n++; const on = st.state === "on", a = st.attributes || {}; if (v.off ? !on : on && (a.brightness == null || Math.abs(a.brightness / 2.55 - (v.b ?? 100)) < 5)) ok++; } return n > 0 && ok === n;
}
// how many lamps are on, in one room or in all of them
export function litCount(floor, isOn, only) { const l = lampsOf(floor, only); return [l.filter((x) => isOn(x.d.id)).length, l.length]; }

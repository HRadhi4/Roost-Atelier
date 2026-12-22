// The live map: every room coloured by what its sensors say (temperature, humidity, air, movement, power, open doors).
// Readings come from the devices placed in the room and from every sensor of the Home Assistant area with its name.
import { inside, centroid } from "./model.js";
import { nameFit } from "./autoplace.js";

const dead = (s) => !s || ["unavailable", "unknown", ""].includes(s.state), num = (s) => { const v = parseFloat(s?.state); return Number.isFinite(v) ? v : null; };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// colour stops: [value, colour]
const ramp = (stops) => (v) => { if (v <= stops[0][0]) return hex(stops[0][1]); for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) return mix(hex(stops[i - 1][1]), hex(stops[i][1]), (v - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0])); return hex(stops.at(-1)[1]); };
const toC = (v, u) => (u === "°F" ? ((v - 32) * 5) / 9 : v);

export const LAYERS = {
  temperature: { name: "Temperature", icon: "mdi:thermometer", stops: [[14, "#3B6BFF"], [19, "#2EC4B6"], [23, "#5FBF77"], [26, "#F5B041"], [31, "#E5484D"]], unit: "°", dc: ["temperature"] },
  humidity: { name: "Humidity", icon: "mdi:water-percent", stops: [[20, "#D9A066"], [40, "#5FBF77"], [55, "#2EC4B6"], [70, "#4E8CFF"], [90, "#5B3BFF"]], unit: "%", dc: ["humidity"] },
  air: { name: "Air (CO₂)", icon: "mdi:molecule-co2", stops: [[450, "#5FBF77"], [900, "#C9C24A"], [1200, "#F5B041"], [1800, "#E5484D"]], unit: " ppm", dc: ["carbon_dioxide"] },
  motion: { name: "Movement", icon: "mdi:motion-sensor", stops: [[0, "#5B3BFF"], [0.6, "#B45BFF"], [1, "#FF6FB5"]], dc: ["motion", "occupancy", "presence", "moving"], yes: true },
  power: { name: "Power use", icon: "mdi:flash", stops: [[5, "#2EC4B6"], [150, "#C9C24A"], [800, "#F5B041"], [2500, "#E5484D"]], unit: " W", dc: ["power"] },
  open: { name: "Open doors and windows", icon: "mdi:door-open", stops: [[0, "#5FBF77"], [1, "#FF7A59"]], dc: ["door", "window", "opening", "garage_door"], yes: true },
};
for (const L of Object.values(LAYERS)) L.color = ramp(L.stops);

// the Home Assistant area of every room: chosen by hand, or the one with the best fitting name
export function roomAreas(hass, floor) {
  const out = new Map(), left = Object.entries(hass?.areas || {});
  for (const r of floor.rooms) if (r.area && hass?.areas?.[r.area]) out.set(r.id, r.area);
  const pairs = []; for (const r of floor.rooms) if (!out.has(r.id) && r.area !== "") for (const [id, a] of left) { const f = nameFit(a.name, r.name); if (f > 0.4) pairs.push([f, r.id, id]); }
  const used = new Set(out.values()); for (const [, r, a] of pairs.sort((x, y) => y[0] - x[0])) if (!out.has(r) && !used.has(a)) { out.set(r, a); used.add(a); }
  return out;
}
// every sensor of a layer, by room: [{ id, x, y }] (x, y only when it is placed on the plan)
export function layerSensors(hass, floor, key) {
  const L = LAYERS[key], S = hass?.states || {}, areas = roomAreas(hass, floor), byArea = new Map([...areas].map(([r, a]) => [a, r])), out = new Map(floor.rooms.map((r) => [r.id, []])), seen = new Set();
  const fits = (id, s) => { const dc = s?.attributes?.device_class, dom = id.split(".")[0]; return L.yes ? dom === "binary_sensor" && L.dc.includes(dc) : (dom === "sensor" && (L.dc.includes(dc) || (key === "temperature" && !dc && /^°[CF]$/.test(s.attributes?.unit_of_measurement || "")))) || (key === "temperature" && dom === "climate" && s.attributes?.current_temperature != null) || (key === "humidity" && dom === "climate" && s.attributes?.current_humidity != null); };
  for (const d of floor.devices || []) { const s = S[d.entity]; if (key === "power" && ["power", "solar", "battery"].includes(d.kind)) { seen.add(d.entity); continue; } /* the main meter and the panels are not a room's use */ if (!d.entity || seen.has(d.entity) || !fits(d.entity, s)) continue; const r = floor.rooms.find((q) => inside([d.x, d.y], q.pts)) || floor.rooms.map((q) => [q, Math.min(...q.pts.map((p, i) => { const n = q.pts[(i + 1) % q.pts.length], l2 = (n[0] - p[0]) ** 2 + (n[1] - p[1]) ** 2 || 1, k = Math.max(0, Math.min(1, ((d.x - p[0]) * (n[0] - p[0]) + (d.y - p[1]) * (n[1] - p[1])) / l2)); return Math.hypot(d.x - p[0] - k * (n[0] - p[0]), d.y - p[1] - k * (n[1] - p[1])); }))]).sort((a, b) => a[1] - b[1]).filter(([, q]) => q < 0.4)[0]?.[0]; if (r) { seen.add(d.entity); out.get(r.id).push({ id: d.entity, x: d.x, y: d.y }); } }
  for (const [id, e] of Object.entries(hass?.entities || {})) {
    if (seen.has(id) || e.hidden || e.entity_category || !fits(id, S[id])) continue;
    const r = byArea.get(e.area_id || hass.devices?.[e.device_id]?.area_id); if (r) out.get(r).push({ id });
  }
  return out;
}
const ago = (ms, t) => (ms < 60e3 ? t("now") : `${Math.round(ms / 60e3)} ${t("min")}`);
// what each room shows: [{ room, points: [[x, y, value]], value, text, a }]; a: how strong the colour is
export function readLayer(hass, floor, key, t = (x) => x, now = Date.now()) {
  const L = LAYERS[key], S = hass?.states || {}, out = [];
  for (const [rid, list] of layerSensors(hass, floor, key)) {
    const room = floor.rooms.find((r) => r.id === rid), c = centroid(room.pts), live = list.filter((q) => !dead(S[q.id]) || L.yes && S[q.id]); if (!live.length) continue;
    if (key === "motion") {
      let best = 0, since = Infinity, on = false; for (const q of live) { const s = S[q.id], d = now - Date.parse(s.last_changed || 0); if (s.state === "on") { best = 1; since = 0; on = true; } else if (d >= 0 && d < 30 * 60e3 && s.state === "off") { best = Math.max(best, 0.12 + 0.75 * Math.exp(-d / (9 * 60e3))); since = Math.min(since, d); } }
      out.push({ room, points: live.filter((q) => q.x != null && S[q.id].state === "on").map((q) => [q.x, q.y, best]), value: best, a: best, text: on ? t("now") : since < Infinity ? ago(since, t) : t("quiet"), dim: !best }); continue;
    }
    if (key === "open") { const n = live.filter((q) => S[q.id].state === "on").length; out.push({ room, points: [], value: n ? 1 : 0, a: n ? 1 : 0.35, text: n ? `${n} ${t("open")}` : t("Closed"), dim: !n }); continue; }
    const val = (q) => { const s = S[q.id]; if (q.id.startsWith("climate.")) return key === "humidity" ? +s.attributes.current_humidity : toC(+s.attributes.current_temperature, hass.config?.unit_system?.temperature); const v = num(s), u = s.attributes?.unit_of_measurement; return v == null ? null : key === "temperature" ? toC(v, u) : key === "power" && u === "kW" ? v * 1000 : v; };
    const vs = live.map((q) => [q, val(q)]).filter(([, v]) => v != null && Number.isFinite(v)); if (!vs.length) continue;
    const value = key === "power" ? vs.reduce((a, [, v]) => a + Math.max(0, v), 0) : vs.reduce((a, [, v]) => a + v, 0) / vs.length, F = key === "temperature" && hass.config?.unit_system?.temperature === "°F";
    const shown = F ? (value * 9) / 5 + 32 : value;
    out.push({ room, points: key === "power" ? [] : vs.filter(([q]) => q.x != null).map(([q, v]) => [q.x, q.y, v]), value, a: key === "power" && value < 5 ? 0.3 : 1, dim: key === "power" && value < 5, text: key === "power" && value >= 1000 ? `${(value / 1000).toFixed(1)} kW` : `${key === "temperature" ? shown.toFixed(1) : Math.round(shown)}${L.unit}`, c });
  }
  return out;
}
export const layerHas = (hass, floor) => Object.keys(LAYERS).filter((k) => [...layerSensors(hass, floor, k).values()].some((l) => l.length));

// paints one room: near a sensor its own value counts most, further away the room's average
export function paintRoom(cv, q, color, size = 56) {
  cv.width = cv.height = size; const k = cv.getContext("2d"), im = k.createImageData(size, size), b = q.room.pts.reduce((a, [x, y]) => [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)], [1e9, 1e9, -1e9, -1e9]);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = b[0] + ((i + 0.5) / size) * (b[2] - b[0]), y = b[1] + ((j + 0.5) / size) * (b[3] - b[1]); let w = 0.35, v = 0.35 * q.value;
    for (const [px, py, pv] of q.points) { const e = 1 / (0.25 + (x - px) ** 2 + (y - py) ** 2); w += e; v += e * pv; }
    const c = color(v / w), n = (j * size + i) * 4; im.data[n] = c[0]; im.data[n + 1] = c[1]; im.data[n + 2] = c[2]; im.data[n + 3] = 255;
  }
  k.putImageData(im, 0, 0); return b;
}

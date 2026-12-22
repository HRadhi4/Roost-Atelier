// A home made from Home Assistant's areas: every area has its room, nothing overlaps, every opening sits on a wall.
import assert from "node:assert/strict";
import { planFromAreas } from "../src/fromareas.js";
import { validate, area, inside, walls, openingsOn } from "../src/model.js";
import { roomAreas, readLayer } from "../src/layers.js";
const names = ["Living Room", "Kitchen", "Master Bedroom", "Kids Room", "Bathroom", "Hallway", "Entrance", "Office", "Garden", "مجلس"];
const hass = { areas: Object.fromEntries(names.map((n, i) => [`a${i}`, { name: n, floor_id: i < 6 ? "g" : i === 7 ? "u" : i === 9 ? "u" : null }])), floors: { g: { name: "Ground", level: 0 }, u: { name: "Up", level: 1 } }, states: {}, entities: {} };
const p = planFromAreas(hass); assert.equal(p.floors.length, 2); assert.equal(p.floors.flatMap((f) => f.rooms).length, names.length); validate(p);
for (const f of p.floors) {
  for (const r of f.rooms) for (const q of f.rooms) if (r !== q) { const xs = r.pts.map((a) => a[0]), ys = r.pts.map((a) => a[1]), c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; assert(!inside(c, q.pts), `${r.name} overlaps ${q.name}`); }
  const on = new Set(walls(f).flatMap((w) => openingsOn(w, f.openings).map((o) => o.op.id))); assert.equal(on.size, f.openings.length, "an opening is not on a wall");
  assert(f.rooms.every((r) => area(r.pts) > 2)); assert.equal(roomAreas(hass, f).size, f.rooms.length);
}
// one area only, and no areas at all
assert.equal(planFromAreas({ areas: { a: { name: "Studio" } } }).floors[0].rooms.length, 1); assert.equal(planFromAreas({}).floors.length, 1);
// °F homes are read right
const f = p.floors[0], r = f.rooms[0]; hass.entities["sensor.t"] = { area_id: r.area }; hass.states["sensor.t"] = { state: "77", attributes: { device_class: "temperature", unit_of_measurement: "°F" } }; hass.config = { unit_system: { temperature: "°F" } };
const got = readLayer(hass, f, "temperature")[0]; assert.equal(Math.round(got.value), 25); assert.equal(got.text, "77.0°");
console.log("from areas: all passed");

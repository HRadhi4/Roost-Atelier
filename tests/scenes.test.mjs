import test from "node:test";
import assert from "node:assert/strict";
import { SCENES, sceneLights, sceneCalls, captureLights, sceneIs, lampRole, litCount, pretendState } from "../src/scenes.js";

const sq = (x, y) => [[x, y], [x + 4, y], [x + 4, y + 4], [x, y + 4]];
const floor = { rooms: [{ id: "a", type: "living", pts: sq(0, 0) }, { id: "k", type: "kitchen", pts: sq(4, 0) }], devices: [
  { id: "1", kind: "light", look: "flush", x: 1, y: 1, entity: "light.a" }, { id: "2", kind: "light", look: "floor", x: 2, y: 2, entity: "light.b" }, { id: "3", kind: "light", look: "linear", style: "tvhalo", x: 3, y: 1, entity: "light.c" },
  { id: "4", kind: "light", look: "flush", x: 6, y: 1, entity: "switch.k" }, { id: "5", kind: "light", look: "bollard", x: 20, y: 20, entity: "light.g" }, { id: "6", kind: "tv", x: 1, y: 1, entity: "media_player.t" }] };
const rgb = { supported_color_modes: ["color_temp", "rgb"], min_color_temp_kelvin: 2500, max_color_temp_kelvin: 6000 };
const states = { "light.a": { state: "on", attributes: { ...rgb, brightness: 128, color_mode: "color_temp", color_temp_kelvin: 3000 } }, "light.b": { state: "off", attributes: rgb }, "light.c": { state: "on", attributes: { supported_color_modes: ["rgb"], brightness: 255, color_mode: "rgb", rgb_color: [10, 20, 30] } }, "switch.k": { state: "on", attributes: {} }, "light.g": { state: "off", attributes: { supported_color_modes: ["brightness"], supported_features: 32 } } };

test("every ready-made scene says what every lamp does, and touches nothing else", () => { for (const s of SCENES) { const w = sceneLights(s, floor); assert.deepEqual(Object.keys(w).sort(), ["1", "2", "3", "4", "5"], s.id); } });
test("a scene for one room leaves the others alone", () => assert.deepEqual(Object.keys(sceneLights(SCENES[2], floor, "a")).sort(), ["1", "2", "3"]));
test("a lamp's part is known from what it is and where it stands", () => { assert.equal(lampRole(floor.devices[2], floor.rooms[0]), "accent"); assert.equal(lampRole(floor.devices[1], floor.rooms[0]), "lamp"); assert.equal(lampRole(floor.devices[0], null), "garden"); });
test("only what a lamp can do is asked of it", () => {
  const calls = sceneCalls(sceneLights(SCENES.find((s) => s.id === "movie"), floor), floor, states), of = (e) => calls.find((c) => [].concat(c[2].entity_id).includes(e));
  assert.equal(of("light.a")[1], "turn_off"); assert.deepEqual(of("light.c")[2].rgb_color, [70, 60, 255]); assert.equal(of("light.b")[2].color_temp_kelvin, 2500); assert.deepEqual(of("switch.k")[2], { entity_id: "switch.k" }); assert.equal(of("light.g")[2].rgb_color, undefined); assert.equal(of("light.g")[2].transition, 1); assert.equal(of("media_player.t"), undefined);
});
test("lamps that do the same go in one call; those off already are left", () => { const c = sceneCalls(sceneLights(SCENES.find((s) => s.id === "off"), floor), floor, states); assert.equal(c.length, 2); assert.deepEqual(c[0][2].entity_id, ["light.a", "light.c"]); });
test("a scene of your own comes back exactly as it was", () => { const lights = captureLights(floor, states), s = { id: "x", lights }; assert.deepEqual(lights["1"], { b: 50, k: 3000 }); assert.deepEqual(lights["3"], { b: 100, c: [10, 20, 30] }); assert.deepEqual(lights["2"], { off: true }); assert.ok(sceneIs(sceneLights(s, floor), floor, states)); assert.ok(!sceneIs(sceneLights(SCENES[1], floor), floor, states)); });
test("a lamp with no entity counts too, so two scenes are never both marked", () => { const f = { ...floor, devices: [{ id: "z", kind: "light", look: "flush", x: 1, y: 1, entity: "" }] }, on = () => true, is = (id) => sceneIs(sceneLights(SCENES.find((s) => s.id === id), f), f, {}, null, on); assert.ok(is("bright")); assert.ok(!is("movie")); assert.ok(!is("night")); });
test("lamps with no entity are shown as the scene says", () => { assert.equal(pretendState({ off: true }).state, "off"); assert.equal(pretendState({ b: 50, k: 2700 }).attributes.brightness, 127); });
test("how many are on", () => assert.deepEqual(litCount(floor, (id) => id === "1"), [1, 5]));

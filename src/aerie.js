// Roost Aerie: the living home as one dashboard card. An aerie is a nest on a high place: you look over the whole home,
// fly down to a room with a tap, and press the real things in it to work them. Everything about how it looks and answers
// can be chosen in the card's own editor, and each card can be different.
import { t, langFor } from "./i18n.js";
import { TABS, PLACES } from "./dock.js";
import { SCENES } from "./scenes.js";
import { FINISH } from "./grade.js";

const LOOKS = [["real", "Real"], ["story", "Drawn"], ["pixel", "Pixel art"], ["lines", "Lines"], ["plan", "Floor plan"]];
const SKINS = [["glass", "Glass"], ["solid", "Solid"], ["bare", "No background"]], TONES = [["dark", "Dark"], ["light", "Light"], ["sky", "Follows the sky"]], PRESS = [["halo", "A ring round it"], ["card", "A card beside it"], ["toggle", "Switches it at once"]], SCENE_LOOKS = [["buttons", "Buttons"], ["tiles", "Colour tiles"], ["dots", "Dots"], ["words", "Words only"]], BUTTONS = [["rooms", "Only inside a room"], ["all", "Always"], ["off", "Never"]], TIMES = [["", "As the home is set"], ["now", "Now"], ["sunrise", "Sunrise"], ["noon", "Noon"], ["golden", "Golden hour"], ["sunset", "Sunset"], ["blue", "Blue hour"], ["night", "Night"]];
export const AERIE = { height: 560, look: "real", place: "bottom", skin: "glass", tone: "dark", press: "halo", scene_look: "buttons", buttons: "rooms", labels: true, tap_rooms: true, dock: true, outline: true, size: 1, round: 24, clear: 0.14, scroll: "page", shade: 0.62, turn: 0, sound: 0 };

// what the dock reads, from the card's settings; anything left out falls back to the home's own choices
export function uiOf(c) {
  const accent = Array.isArray(c.accent) ? `#${c.accent.map((v) => Number(v).toString(16).padStart(2, "0")).join("")}` : c.accent;
  const o = { place: c.place, skin: c.skin, tone: c.tone, press: c.press, sceneLook: c.scene_look, buttons: c.buttons, labels: c.labels, tapRooms: c.tap_rooms, dock: c.dock, accent, size: c.size, round: c.round, glass: c.clear != null ? 1 - c.clear : undefined, tabs: c.tabs?.length ? c.tabs : undefined, list: c.scenes?.length ? c.scenes : undefined };
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));
}
export const fxOf = (c) => ({ focus: c.shade, turn: c.turn, sound: c.sound, hover: c.outline === false ? 0 : 1 });

export function defineAerie(Base, { listPlans, fire }) {
  class RoostAerie extends Base {
    static getStubConfig() { return { height: 560 }; }
    static getConfigElement() { return document.createElement("roost-aerie-card-editor"); }
    setConfig(c) { super.setConfig({ ...AERIE, ...c, toolbar: true, hotspots: c.buttons !== "off", tap: "controls" }); this.dress(); }
    viewOptions() { return { ui: uiOf(this._config) }; }
    // a change in the editor shows at once, without building the home again
    dress() { const v = this._view, c = this._config; if (!v) return; v.ui = uiOf(c); v.keepTouch = c.scroll === "home"; v.scrollGuard(); v.engine.fxOver = fxOf(c); v.engine.finishOver = c.finish || null; v.engine.setTime(c.time || null); v.dock._dh = null; v.dock.draw(); v.engine.updateHot(); v.engine.request(true); }
    ready() { this.dress(); if (this._config.room) this._view.dock.enter(this._config.room, false); }
  }
  class RoostAerieEditor extends HTMLElement {
    setConfig(c) { this._config = c; this.draw(); }
    set hass(h) { const first = !this._hass; this._hass = h; if (first) { langFor(h, this._config?.language); listPlans(h).then((p) => { this._plans = p; this.draw(); }).catch(() => {}); } if (this.form) this.form.hass = h; }
    draw() {
      if (!this._config || !this._hass) return; if (!this.form) { this.form = document.createElement("ha-form"); this.appendChild(this.form); this.form.addEventListener("value-changed", (e) => { const c = { ...e.detail.value }; for (const [k, v] of Object.entries(AERIE)) if (c[k] === v && this._config[k] === undefined) delete c[k]; fire(this, "config-changed", { config: c }); }); this.form.computeLabel = (s) => s.label || s.title || ""; }
      const drop = (l) => ({ select: { mode: "dropdown", options: l.map(([value, n]) => ({ value, label: t(n) })) } }), many = (l) => ({ select: { multiple: true, mode: "list", options: l.map(([value, n]) => ({ value, label: t(n) })) } }), num = (min, max, step, unit) => ({ number: { min, max, step, mode: "slider", ...(unit ? { unit_of_measurement: unit } : {}) } }), yes = { boolean: {} };
      const f = (name, label, selector) => ({ name, label: t(label), selector }), group = (title, icon, schema) => ({ type: "expandable", title: t(title), icon, schema, flatten: true, name: "" });
      this.form.hass = this._hass; this.form.data = { ...AERIE, ...this._config };
      this.form.schema = [
        f("plan", "Home", drop([["", "First home"], ...(this._plans || []).map((p) => [p.id, p.name])])), f("look", "Look", drop(LOOKS)), f("height", "Height", num(320, 1200, 20, "px")),
        group("The dock", "mdi:dock-bottom", [f("dock", "Show the dock", yes), f("place", "Where it sits", drop(PLACES)), f("tabs", "What is on it", many(TABS.map(([k, n]) => [k, n]))), f("labels", "Words under the icons", yes), f("scenes", "Scenes to show", many(SCENES.map((s) => [s.id, s.name]))), f("scene_look", "How scenes look", drop(SCENE_LOOKS))]),
        group("Shape and colour", "mdi:palette-outline", [f("skin", "Material", drop(SKINS)), f("tone", "Light or dark", drop(TONES)), f("accent", "Highlight colour", { color_rgb: {} }), f("size", "Size", num(0.7, 1.6, 0.05, "×")), f("round", "Round corners", num(6, 34, 1, "px")), f("clear", "How see-through", num(0, 0.8, 0.02))]),
        group("Pressing things", "mdi:gesture-tap", [f("press", "A pressed device shows", drop(PRESS)), f("buttons", "Device buttons", drop(BUTTONS)), f("scroll", "A finger moving up or down on a phone", drop([["page", "Scrolls the page"], ["home", "Turns the home"]])), f("tap_rooms", "Tap a room to fly into it", yes), f("outline", "Outline and name of what you point at", yes), f("sound", "Soft sounds when you press", num(0, 1, 0.05))]),
        group("The view", "mdi:rotate-3d-variant", [f("time", "Time of day", drop(TIMES)), f("finish", "Look of the picture", drop([["", "As the home is set"], ...Object.entries(FINISH).map(([k, v]) => [k, v[0]])])), f("shade", "How dark the other rooms get", num(0, 0.9, 0.02)), f("turn", "Turns slowly when left alone", num(0, 3, 0.25)), f("floor", "Level", { number: { min: 0, max: 9, step: 1, mode: "box" } }), f("quality", "Quality", drop([["auto", "Auto"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]]))]),
      ];
    }
  }
  if (!customElements.get("roost-aerie-card")) customElements.define("roost-aerie-card", RoostAerie); if (!customElements.get("roost-aerie-card-editor")) customElements.define("roost-aerie-card-editor", RoostAerieEditor);
  window.customCards ||= []; if (!window.customCards.some((c) => c.type === "roost-aerie-card")) window.customCards.push({ type: "roost-aerie-card", name: "Roost Aerie", description: "Your living 3D home: fly into rooms, press the real things in them, set light scenes and drag the sun through its day.", preview: false, documentationURL: "https://github.com/HRadhi4/roost-atelier" });
}

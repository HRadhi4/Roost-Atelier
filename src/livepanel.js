// The settings of the living home, in three folded groups: what shows on the dashboard (rooms, scenes, time of day),
// how light and movement behave, and what stands in the garden. Everything can be switched off or turned up and down.
import { t } from "./i18n.js";
import { SCENES, FIRST, captureLights } from "./scenes.js";
import { PLOT_PARTS, PLACES_G } from "./garden.js";
import { FINISH } from "./grade.js";
import { TABS, PLACES } from "./dock.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const PC = (v) => `${Math.round(v * 100)}%`, SEC = (v) => (v ? `${v} s` : t("At once"));
// key, name, min, max, step, what an unset value means, how to write it
export const FX = [
  ["focus", "How dark the other rooms get", 0, 0.9, 0.05, 0.62, PC], ["sky", "How long the sun takes to move", 0, 8, 0.2, 2.6, SEC], ["fade", "How softly scenes change", 0, 5, 0.5, 1, SEC],
  ["beams", "Sunbeams through the windows", 0, 2, 0.1, 1, PC], ["air", "Air from the air conditioner", 0, 1.6, 0.1, 1, PC], ["rain", "Rain and snow outside", 0, 1.4, 0.1, 1, PC],
  ["turn", "Turns slowly when left alone", 0, 3, 0.25, 0, PC], ["sound", "Soft sounds when you press", 0, 1, 0.05, 0, PC],
];
const YES = [["hover", "Outline and name of what you point at", 1], ["wheel", "Mouse wheel over a lamp dims it", 1], ["pixelScene", "Pixel art: sky and island round the home", 1], ["pixelLife", "Pixel art: clouds and stars move", 1]];

export function livePanel(ed, el) {
  const st = ed.plan.settings, e = ed.view.engine, bar = st.bar || {}, fx = st.fx || {}, plot = st.plot || {}, own = st.scenes || [], list = bar.list || FIRST, open = (ed._liveOpen ||= {});
  const tog = (at, k, name, on) => `<div class="row between" style="flex-wrap:nowrap;gap:12px"><span>${t(name)}</span><button data-t="${at}.${k}" class="${on ? "on" : ""}" role="switch" aria-checked="${on}" aria-label="${t(name)}"><ra-icon icon="${on ? "mdi:check" : "mdi:close"}"></ra-icon></button></div>`;
  const pickOne = (k, name, l, d) => `<div class="field"><h3>${t(name)}</h3><div class="seg wrap">${l.map(([v, n]) => `<button data-one="${k}" data-v="${v}" class="${(bar[k] || d) === v ? "on" : ""}">${t(n)}</button>`).join("")}</div></div>`;
  const group = (id, icon, name, body) => `<details class="more" data-g="${id}" ${open[id] ? "open" : ""}><summary><ra-icon icon="${icon}"></ra-icon>${t(name)}</summary>${body}</details>`;
  el.innerHTML = group("dash", "mdi:view-dashboard-outline", "On the dashboard", `
      <p class="tip">${t("Press Try it to see it. The Roost Aerie card shows your home like this on a dashboard, and each card can be changed on its own.")}</p>
      ${pickOne("place", "Where the dock sits", PLACES, "bottom")}${pickOne("skin", "Material", [["glass", "Glass"], ["solid", "Solid"], ["bare", "No background"]], "glass")}${pickOne("tone", "Light or dark", [["dark", "Dark"], ["light", "Light"], ["sky", "Follows the sky"]], "dark")}${pickOne("press", "A pressed device shows", [["halo", "A ring round it"], ["card", "A card beside it"], ["toggle", "Switches it at once"]], "halo")}${pickOne("sceneLook", "How scenes look", [["buttons", "Buttons"], ["tiles", "Colour tiles"], ["dots", "Dots"], ["words", "Words only"]], "buttons")}
      <div class="field"><h3>${t("On the dock")}</h3><div class="chips">${TABS.map(([k, n]) => `<button data-tab="${k}" class="${(bar.tabs || TABS.map((x) => x[0])).includes(k) ? "on" : ""}">${t(n)}</button>`).join("")}</div></div>
      <div class="row between"><span>${t("Highlight colour")}</span><input type="color" data-accent value="${/^#[0-9a-f]{6}$/i.test(bar.accent || "") ? bar.accent : "#8b6cff"}"></div>
      ${[["size", "Size", 0.7, 1.6, 0.05, 1, PC], ["round", "Round corners", 6, 34, 1, 24, (v) => `${v} px`], ["glass", "How see-through", 0, 0.8, 0.02, 0.14, PC]].map(([k, n, a, b, s, d, say]) => [k, n, a, b, s, k === "glass" && bar.glass != null ? +(1 - bar.glass).toFixed(2) : +(bar[k] ?? d), say]).map(([k, n, a, b, s, v, say]) => `<label class="sl"><span>${t(n)}</span><b data-ob="${k}">${say(v)}</b><input type="range" data-bar="${k}" min="${a}" max="${b}" step="${s}" value="${v}"></label>`).join("")}
      ${tog("bar", "labels", "Words under the icons", bar.labels !== false)}${tog("bar", "tapRooms", "Tap a room to fly into it", bar.tapRooms !== false)}
      <div class="field"><h3>${t("Device buttons")}</h3><div class="seg wrap">${[["all", "Always"], ["rooms", "Only inside a room"]].map(([k, n]) => `<button data-btns="${k}" class="${(bar.buttons || "all") === k ? "on" : ""}">${t(n)}</button>`).join("")}</div></div>
      <div class="field"><h3>${t("Scenes to show")}</h3><div class="chips">${SCENES.map((s) => `<button data-sc="${s.id}" class="${list.includes(s.id) ? "on" : ""}">${t(s.name)}</button>`).join("")}</div></div>
      <div class="field"><h3>${t("Your own scenes")}</h3><p class="tip">${t("Set the lamps the way you like them, then keep them here as a scene.")}</p>
        ${own.map((s, i) => `<div class="row between"><input type="text" data-sn="${i}" value="${esc(s.name)}" aria-label="${t("Name")}"><span class="row"><button data-su="${i}" title="${t("Keep the lamps as they are now")}"><ra-icon icon="mdi:refresh"></ra-icon></button><button data-sd="${i}" title="${t("Delete")}"><ra-icon icon="mdi:delete-outline"></ra-icon></button></span></div>`).join("")}
        <div class="row"><input type="text" data-new placeholder="${esc(t("Name of the scene"))}"><button class="primary" data-add><ra-icon icon="mdi:plus"></ra-icon>${t("Keep")}</button></div></div>`)
    + group("look", "mdi:palette-outline", "Look of the picture", `<div class="seg wrap">${Object.entries(FINISH).map(([k, v]) => `<button data-fin="${k}" class="${(st.finish?.kind || "natural") === k ? "on" : ""}">${t(v[0])}</button>`).join("")}</div>
      ${[["warm", "Warmth"], ["contrast", "Contrast"], ["colour", "Colour strength"]].map(([k, n]) => `<label class="sl"><span>${t(n)}</span><b data-of="${k}">${PC(st.finish?.[k] || 0)}</b><input type="range" data-fi="${k}" min="-0.6" max="0.6" step="0.05" value="${st.finish?.[k] || 0}"></label>`).join("")}`)
    + group("move", "mdi:creation", "Light and movement", `${tog("st", "tall", "Tall walls at the back", st.tall !== false)}${YES.map(([k, n, d]) => tog("fx", k, n, (fx[k] ?? d) !== 0 && fx[k] !== false)).join("")}
      ${FX.map(([k, n, a, b, s, d, say]) => { const v = fx[k] === false ? 0 : Number(fx[k] ?? d); return `<label class="sl"><span>${t(n)}</span><b data-o="${k}">${say(v)}</b><input type="range" data-fx="${k}" min="${a}" max="${b}" step="${s}" value="${v}"></label>`; }).join("")}
      <label class="sl"><span>${t("Pixel art: size of the dots")}</span><b data-o="px">${PC(st.pixelSize || 1)}</b><input type="range" data-px min="0.6" max="2" step="0.1" value="${st.pixelSize || 1}"></label>
      <div class="row"><button data-reset><ra-icon icon="mdi:restore"></ra-icon>${t("Back to how it was")}</button></div>`)
    + group("plot", "mdi:tree-outline", "Garden", `<div class="seg wrap">${[["full", "Full garden"], ["simple", "Simple lawn"]].map(([k, n]) => `<button data-plot="${k}" class="${(plot.style || "full") === k ? "on" : ""}">${t(n)}</button>`).join("")}</div>
      ${plot.style === "simple" ? "" : `<div class="seg wrap">${Object.entries(PLACES_G).map(([k, n]) => `<button data-gk="${k}" class="${(plot.kind || "green") === k ? "on" : ""}">${t(n)}</button>`).join("")}</div>`}
      ${plot.style === "simple" ? "" : Object.entries(PLOT_PARTS).map(([k, n]) => tog("plot", k, n, plot[k] !== false)).join("")}
      <label class="sl"><span>${t("Garden lights")}</span><b data-o="gardenLamps">${PC(Number(fx.gardenLamps ?? 1))}</b><input type="range" data-fx="gardenLamps" min="0" max="2.5" step="0.1" value="${Number(fx.gardenLamps ?? 1)}"></label>`);
  const again = () => livePanel(ed, el), set = (fn, rebuild = false) => { ed.snapshot(); fn(); ed.changed(rebuild); e.request(true); ed.view.dock.draw(); };
  el.querySelectorAll("details").forEach((d) => d.addEventListener("toggle", () => (open[d.dataset.g] = d.open)));
  el.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => { const [at, k] = b.dataset.t.split("."), on = b.classList.contains("on"); set(() => { const o = at === "st" ? st : (st[at] ||= {}); if (on) o[k] = false; else delete o[k]; if (at === "st" || at === "fx") { e._tall = null; e.applyWalls(); e.fall(); } }, at === "plot"); again(); }));
  el.querySelectorAll("[data-one]").forEach((b) => (b.onclick = () => { set(() => ((st.bar ||= {})[b.dataset.one] = b.dataset.v)); again(); }));
  el.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { set(() => { const l = new Set(bar.tabs || TABS.map((x) => x[0])), k = b.dataset.tab; if (l.has(k)) l.delete(k); else l.add(k); (st.bar ||= {}).tabs = TABS.map((x) => x[0]).filter((q) => l.has(q)); }); again(); }));
  el.querySelector("[data-accent]").addEventListener("input", (q) => { (st.bar ||= {}).accent = q.target.value; ed.view.dock.draw(); }); el.querySelector("[data-accent]").addEventListener("change", () => ed.changed(false));
  el.querySelectorAll("[data-bar]").forEach((i) => { const k = i.dataset.bar; i.addEventListener("input", () => { (st.bar ||= {})[k] = k === "glass" ? +(1 - i.value).toFixed(2) : +i.value; el.querySelector(`[data-ob="${k}"]`).textContent = k === "round" ? `${i.value} px` : PC(+i.value); ed.view.dock.draw(); }); i.addEventListener("change", () => ed.changed(false)); });
  el.querySelectorAll("[data-btns]").forEach((b) => (b.onclick = () => { set(() => ((st.bar ||= {}).buttons = b.dataset.btns)); again(); }));
  el.querySelectorAll("[data-sc]").forEach((b) => (b.onclick = () => { set(() => { const l = new Set(list), k = b.dataset.sc; if (l.has(k)) l.delete(k); else l.add(k); (st.bar ||= {}).list = SCENES.map((s) => s.id).filter((q) => l.has(q)); }); again(); }));
  el.querySelectorAll("[data-sn]").forEach((i) => i.addEventListener("change", () => { if (i.value.trim()) set(() => (own[+i.dataset.sn].name = i.value.trim())); }));
  el.querySelectorAll("[data-sd]").forEach((b) => (b.onclick = () => { set(() => own.splice(+b.dataset.sd, 1)); again(); }));
  const lamps = () => captureLights(ed.floor, e.states, e.pretends), colour = (l) => { const c = Object.values(l).filter((v) => v.c).map((v) => v.c); return c.length ? [`rgb(${c[0].join(",")})`, `rgb(${c.at(-1).join(",")})`] : ["#FFE1B0", "#E8A24A"]; };
  el.querySelectorAll("[data-su]").forEach((b) => (b.onclick = () => { const l = lamps(); if (!Object.keys(l).length) return ed.toast(t("No lamps to remember yet")); set(() => Object.assign(own[+b.dataset.su], { lights: l, orb: colour(l) })); ed.toast(t("Saved")); again(); }));
  const add = () => { const n = el.querySelector("[data-new]"), l = lamps(); if (!Object.keys(l).length) return ed.toast(t("No lamps to remember yet")); set(() => (st.scenes ||= []).push({ id: `own${Date.now().toString(36)}`, name: n.value.trim() || `${t("Scene")} ${own.length + 1}`, lights: l, orb: colour(l) })); ed.toast(t("Saved")); again(); };
  el.querySelector("[data-add]").onclick = add; el.querySelector("[data-new]").addEventListener("keydown", (q) => { if (q.key === "Enter") add(); });
  el.querySelectorAll("[data-fx]").forEach((i) => {
    const k = i.dataset.fx, say = FX.find((f) => f[0] === k)?.[6] || PC; i.addEventListener("input", () => { el.querySelector(`[data-o="${k}"]`).textContent = say(+i.value); (st.fx ||= {})[k] = +i.value; e._fallKey = undefined; e.fall(); e.request(true); }); i.addEventListener("change", () => { ed.changed(false); if (k === "sound" || k === "gardenLamps") { ed.view.dock.draw(); e.fitSun(); } });
  });
  el.querySelector("[data-px]").addEventListener("input", (q) => { st.pixelSize = +q.target.value; el.querySelector('[data-o="px"]').textContent = PC(st.pixelSize); e.request(true); }); el.querySelector("[data-px]").addEventListener("change", () => ed.changed(false));
  el.querySelector("[data-reset]").onclick = () => { set(() => { delete st.fx; delete st.pixelSize; delete st.tall; e._tall = null; e.applyWalls(); e.fall(); }); again(); };
  el.querySelectorAll("[data-gk]").forEach((b) => (b.onclick = () => { set(() => ((st.plot ||= {}).kind = b.dataset.gk), true); again(); }));
  el.querySelectorAll("[data-fin]").forEach((b) => (b.onclick = () => { set(() => ((st.finish ||= {}).kind = b.dataset.fin)); again(); }));
  el.querySelectorAll("[data-fi]").forEach((i) => { i.addEventListener("input", () => { (st.finish ||= {})[i.dataset.fi] = +i.value; el.querySelector(`[data-of="${i.dataset.fi}"]`).textContent = PC(+i.value); e.request(true); }); i.addEventListener("change", () => ed.changed(false)); });
  el.querySelectorAll("[data-plot]").forEach((b) => (b.onclick = () => { set(() => { (st.plot ||= {}); if (b.dataset.plot === "simple") st.plot.style = "simple"; else delete st.plot.style; }, true); again(); }));
}

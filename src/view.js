// The live 3D home with tappable devices on top. Used by the dashboard card and by the Atelier itself.
import { LAYERS, readLayer, layerHas } from "./layers.js";
import { setTextureSource, setOwnMaterials } from "./materials.js";
import { AtelierEngine } from "./engine.js";
import { KINDS, THINGS, tapAction } from "./devices.js";
import { t, isRtl } from "./i18n.js";
import { CONTROLS_CSS, controlsHtml, bindControls, duo } from "./controls.js";
import { inside, ROOM_TYPES } from "./model.js";
import { LOOK_PICS } from "./looks.js";
import { RenderViewer, RENDER_CSS } from "./renderview.js";
import { Dock, DOCK_CSS } from "./dock.js";
import { play } from "./sounds.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// the ways a home can look, in the order they are offered
const LOOKS = [["real", "Real"], ["story", "Drawn"], ["pixel", "Pixel art"], ["lines", "Lines"], ["plan", "Floor plan"]];
const COLORS = { light: "#F5A623", ac: "#38BDF8", curtain: "#FF8F6B", tv: "#8B6CFF", door: "#FF8F6B", lock: "#34D399", fan: "#2BC4A8", person: "#F9A8D4", speaker: "#8B6CFF", vacuum: "#34D399", sensor: "#94A3B8", ...Object.fromEntries(Object.entries(THINGS).map(([k, T]) => [k, T.col])) };

export const VIEW_CSS = `
.pcover{position:absolute;inset:0;z-index:4;pointer-events:none}.pcover img{width:100%;height:100%;object-fit:cover;display:block}.pcover span{position:absolute;left:50%;top:14px;transform:translateX(-50%);padding:6px 12px;border-radius:12px;background:rgba(11,13,23,.7);color:#fff;font:500 12px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;white-space:nowrap}
.av{position:relative;width:100%;height:100%;overflow:hidden;border-radius:inherit;background:radial-gradient(120% 90% at 50% 10%,var(--av-sky1,#1a2050),var(--av-sky2,#0B0D17));transition:background .12s;container-type:inline-size}
.av.day{--av-sky1:#f4efe6;--av-sky2:#dfe6f2}
.av canvas{position:absolute;inset:0}
.av .hot{position:absolute;inset:0;pointer-events:none}
.av .hs{position:absolute;transform:translate(-50%,-50%);pointer-events:auto;display:flex;flex-direction:column;align-items:center;gap:3px;transition:opacity .12s;-webkit-tap-highlight-color:transparent}
.av .hs.hide{opacity:0;pointer-events:none}
.av .hs button{all:unset;cursor:pointer;width:36px;height:36px;border-radius:13px;display:grid;place-items:center;color:#fff;background:rgba(20,24,49,.78);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.16);box-shadow:0 4px 14px rgba(0,0,0,.25);transition:transform .12s,background .12s}
.av .hs button:active{transform:scale(.9)}
.av .hs.on button{background:linear-gradient(135deg,var(--c0),var(--c));border-color:transparent;box-shadow:0 8px 18px -6px var(--c)}
.av .hs ra-icon{--mdc-icon-size:18px}
.av .hs span{pointer-events:none;font:600 10px/1.2 Inter,var(--paper-font-body1_-_font-family,sans-serif);color:#fff;background:rgba(11,13,23,.55);padding:2px 6px;border-radius:8px;white-space:nowrap}
.av .hs span:empty{display:none}
.av .hs.stack button{width:40px;height:40px;background:rgba(109,75,255,.78);border-color:rgba(255,255,255,.3)}
.av .hs.stack.on button{background:linear-gradient(135deg,#E07B00,#F5A623)}
.av .bar{position:absolute;left:12px;right:12px;bottom:12px;display:flex;gap:8px;justify-content:center;pointer-events:none}
.av .bar .grp{display:flex;gap:4px;padding:4px;border-radius:16px;background:rgba(20,24,49,.62);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.1);pointer-events:auto}
.av .bar button{all:unset;cursor:pointer;height:36px;min-width:36px;padding:0 10px;border-radius:12px;display:flex;align-items:center;justify-content:center;gap:6px;color:#C9CEF0;font:600 12px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;transition:background .12s,color .12s}
.av .bar button.on{color:#fff;background:linear-gradient(135deg,#6D4BFF,#8B6CFF);box-shadow:0 0 14px rgba(109,75,255,.45)}
.av .bar ra-icon{--mdc-icon-size:18px}
.av .bar .lbl{display:none}
@container (min-width:560px){.av .bar .lbl{display:inline}}
/* narrow (a phone, or beside the plan): the name goes under its icon, so no button has to be guessed */
@container (max-width:559px){.av .bar{left:6px;right:6px;gap:6px}.av .bar .grp{gap:2px;padding:3px}.av .bar button{flex-direction:column;gap:2px;height:44px;min-width:42px;padding:0 5px;border-radius:12px}.av .bar .lbl{display:block;font-size:10px;line-height:1.1;text-align:center;max-width:58px}.av .secpop{bottom:70px}}
@container (max-width:429px){.av .bar{gap:4px;left:4px;right:4px}.av .bar .grp:first-child{flex:3}.av .bar .grp:last-child{flex:4}.av .bar button{flex:1;min-width:0;padding:0 1px}.av .bar .lbl{font-size:9.5px}}
.av .prog{position:absolute;top:12px;inset-inline-end:12px;display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:12px;background:rgba(20,24,49,.62);color:#fff;font:600 11px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;backdrop-filter:blur(10px);transition:opacity .2s}
.av .prog i{display:block;width:60px;height:4px;border-radius:2px;background:rgba(255,255,255,.2);overflow:hidden}
.av .prog i b{display:block;height:100%;background:linear-gradient(90deg,#6D4BFF,#8B6CFF);width:0}
.av .prog.hide{opacity:0}
.av .pop{position:absolute;z-index:6;width:min(284px,calc(100% - 24px));max-height:calc(100% - 24px);overflow:auto;overscroll-behavior:contain;padding:16px;border-radius:24px;background:linear-gradient(180deg,rgba(109,75,255,.12),transparent 60%),rgba(20,24,49,.92);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid #333A6B;box-shadow:0 18px 40px rgba(0,0,0,.4);box-sizing:border-box;scrollbar-width:none}
.av .pop.sheet{width:calc(100% - 24px);max-height:62%}.av .pop .hd .x{width:44px;padding:0;flex:none;margin-inline-start:2px}
.av .side{position:absolute;z-index:6;top:10px;bottom:62px;inset-inline-end:10px;width:min(320px,calc(100% - 20px));padding:14px;border-radius:22px;background:rgba(20,24,49,.9);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.12);box-shadow:0 18px 40px rgba(0,0,0,.4);overflow:auto;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;color:#EEF0FF;font:500 13px Inter,-apple-system,'Segoe UI',Roboto,sans-serif}
.av.docked .side{bottom:calc(92px*var(--dk-k,1))}.av.docked .secpop{bottom:calc(92px*var(--dk-k,1));max-height:calc(100% - 108px*var(--dk-k,1))}.av.low .side,.av.low .secpop{bottom:12px;max-height:calc(100% - 24px)}
.av .side .top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.av .side .top b{font:600 16px "Space Grotesk",Inter,-apple-system,'Segoe UI',Roboto,sans-serif}
.av .side .top button{all:unset;cursor:pointer;width:44px;height:44px;border-radius:15px;display:grid;place-items:center;background:rgba(255,255,255,.08)}
.av .side h4{all:unset;font:600 11px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;color:#9AA3D9;text-transform:uppercase;letter-spacing:.06em}
.av .side .card{padding:12px;border-radius:16px;background:rgba(255,255,255,.05)}
.av .side .card.pick{cursor:pointer}
.av .secpop{position:absolute;z-index:7;bottom:62px;left:50%;transform:translateX(-50%);width:min(300px,calc(100% - 24px));max-height:calc(100% - 80px);overflow:auto;padding:10px;border-radius:20px;background:rgba(20,24,49,.92);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.12);box-shadow:0 18px 40px rgba(0,0,0,.4);box-sizing:border-box;display:flex;flex-direction:column;gap:4px;color:#EEF0FF;font:500 13px Inter,-apple-system,'Segoe UI',Roboto,sans-serif}
.av .secpop h4{all:unset;padding:6px 8px 2px;font:600 11px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;color:#9AA3D9;text-transform:uppercase;letter-spacing:.06em}
.av .secpop button{all:unset;cursor:pointer;display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:12px;color:#EEF0FF;line-height:1.3;transition:background .12s}
.av .secpop button:hover{background:rgba(255,255,255,.07)}
.av .secpop button.on{background:rgba(109,75,255,.35)}
.av .secpop .rooms,.av .secpop .two{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:4px 4px 8px}
.av .secpop .looks,.rv .looks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:4px 4px 8px}
.av .secpop.strip{width:min(640px,calc(100% - 24px))}
.av .secpop.strip .looks{grid-template-columns:repeat(5,minmax(0,1fr))}
@container (max-width:560px){.av .secpop.strip .looks{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.av .secpop.strip .looks img{aspect-ratio:16/10}.av .secpop.strip .big small{display:none}}
.av .looks button{all:unset;cursor:pointer;box-sizing:border-box;display:flex;flex-direction:column;align-items:stretch;gap:0;padding:4px;border-radius:14px;background:rgba(255,255,255,.07);border:2px solid transparent;color:#EEF0FF;text-align:center;font:600 13px Inter,-apple-system,'Segoe UI',Roboto,sans-serif}
.av .looks button.on{border-color:#8B6CFF;background:rgba(109,75,255,.35)}
.av .looks img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px}
.av .looks span{padding:7px 4px 5px}
.av .secpop .big{background:linear-gradient(135deg,#6D4BFF,#8B6CFF)}.av .secpop .big:hover{background:#7C5CFF}.av .secpop .big small{color:#E3DCFF}
.av button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.av .chip{position:absolute;z-index:5;top:12px;left:50%;transform:translateX(-50%);max-width:calc(100% - 24px);display:flex;align-items:center;gap:2px;padding:4px;border-radius:16px;background:rgba(20,24,49,.82);border:1px solid rgba(255,255,255,.1);color:#fff;font:600 13px Inter,-apple-system,'Segoe UI',Roboto,sans-serif}
.av .chip b{font:600 14px "Space Grotesk",Inter,sans-serif;padding:0 8px;text-align:center}
.av .chip i{width:1px;height:20px;background:rgba(255,255,255,.18);margin:0 4px}
.av .chip button{all:unset;cursor:pointer;min-width:36px;height:36px;border-radius:12px;display:flex;align-items:center;justify-content:center;gap:6px;box-sizing:border-box}
.av .chip button:has(span){padding:0 12px;background:rgba(255,255,255,.12);white-space:nowrap}
.av .chip button:hover{background:rgba(255,255,255,.16)}.av .chip ra-icon{--mdc-icon-size:18px;flex:none}
.av[dir=rtl] .chip [data-c=prev] ra-icon,.av[dir=rtl] .chip [data-c=next] ra-icon{transform:scaleX(-1)}
@container (max-width:430px){.av .chip button:has(span){padding:0;background:none}.av .chip button span{display:none}}
.av .secpop .rooms button,.av .secpop .two button{padding:9px 10px;border-radius:12px;background:rgba(255,255,255,.07);font-size:13px}
.av .secpop .rooms button.on,.av .secpop .two button.on{background:#6D4BFF}
.av .secpop button span{flex:1;min-width:0;overflow-wrap:anywhere}
.av .secpop button small{display:block;color:#9AA3D9;font-size:11px}
.av .secpop ra-icon{--mdc-icon-size:20px;flex:none}
.av .secpop input{all:unset;flex:1;min-width:0;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.08);color:#fff}
.av .secpop .row{display:flex;gap:6px;align-items:center;padding:4px 2px}
.av .marks{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:3}
.av .mk{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;padding:6px 12px 7px;border-radius:14px;background:rgba(14,17,36,.78);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.14);color:#fff;white-space:nowrap;opacity:1;transition:opacity .12s}
.av .mk b{font:600 16px 'Space Grotesk',Inter,sans-serif;display:flex;align-items:center;gap:7px}.av .mk b i{width:9px;height:9px;border-radius:50%;background:var(--c)}
.av .mk small{font:500 11px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;color:#B9C0E8}
.av .mk.dim{opacity:.72}.av .mk.hide{display:none}
.av.map .hot{display:none}
.av .legend{position:absolute;z-index:4;top:12px;inset-inline-start:12px;max-width:calc(100% - 24px);padding:9px 13px;border-radius:14px;background:rgba(14,17,36,.78);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.14);color:#fff;font:600 13px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;display:flex;flex-direction:column;gap:7px}
.av .legend .rp{width:min(210px,60vw);height:8px;border-radius:4px}.av .legend .nm{display:flex;justify-content:space-between;font:500 11px Inter,sans-serif;color:#B9C0E8}
.av .cutlay{position:absolute;inset:0;z-index:5;cursor:crosshair;touch-action:none}
.av .cutlay .hint{position:absolute;top:12px;left:50%;transform:translateX(-50%);max-width:calc(100% - 24px);box-sizing:border-box;padding:8px 14px;border-radius:14px;background:rgba(20,24,49,.85);color:#fff;font:600 12px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center;display:flex;gap:10px;align-items:center}
.av .cutlay .hint button{all:unset;cursor:pointer;padding:4px 10px;border-radius:10px;background:rgba(255,255,255,.14)}
.av .cutlay i{position:absolute;border:2px dashed #8B6CFF;background:rgba(109,75,255,.14);border-radius:6px;pointer-events:none}
${CONTROLS_CSS}
${DOCK_CSS}
.av .empty{position:absolute;inset:0;display:grid;place-items:center;color:#9AA3D9;font:500 14px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center;padding:20px}
`;

export class AtelierView {
  constructor(host, { onMoreInfo, toolbar = true, hotspots = true, editing = false, view = "3d", photo = false, quality = "auto", canBake, store, tap = "controls", onSaveView, startView, box, look, ui = null } = {}) {
    // ui: the choices of this one card (where the dock sits, its shape and colours, how things answer a press)
    this.ui = ui; this.dockOn = !!ui;
    this.look0 = LOOKS.some(([k]) => k === look && k !== "real") ? look : null;
    this.onSaveView = onSaveView; this.startView = startView; this.box = box;
    this.host = host; this.onMoreInfo = onMoreInfo; this.tapMode = editing ? "toggle" : tap; this.editing = editing;
    host.innerHTML = `<div class="av" dir="${isRtl() ? "rtl" : "ltr"}"><div class="hot"></div><div class="prog hide"><span>${t("Making photo")}</span><i><b></b></i></div>${toolbar ? `<div class="bar"></div>` : ""}</div>`;
    this.root = host.firstElementChild; this.hotEl = this.root.querySelector(".hot");
    // the light is baked on a computer, not on phones or tablets; the result is shared through Home Assistant
    const strong = (navigator.hardwareConcurrency || 2) >= 4 && !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    this.engine = new AtelierEngine(this.root, { editing, view, hotspots, photo, quality, canBake: canBake ?? strong, store: store || { load: (k) => this.loadBake(k), save: (k, b) => this.saveBake(k, b) } });
    this.engine.on("bake", ({ state, progress }) => this.drawBake(state, progress));
    this.root.insertBefore(this.engine.renderer.domElement, this.hotEl);
    this.hsMap = new Map();
    this.engine.on("hotspots", (list) => this.drawHot(list));
    this.engine.on("marks", (l) => this.drawMarks(l));
    this.engine.on("built", () => { if (this.layer) this.refreshLayer(); });
    this.engine.on("sky", ({ day }) => this.root.classList.toggle("day", day > 0.3));
    this.engine.on("photo", ({ progress, wait }) => this.drawProgress(progress, wait));
    this.engine.on("tap", (hit) => this.tap(hit));
    this.engine.on("hold", (hit) => hit.device && this.more(hit.device));
    this.engine.on("section", () => this.drawBar());
    this.engine.on("built", () => { if (this.box && !this._boxed) { this._boxed = true; this.engine.cutRoom(...[].concat(this.box)); } if (this.look0) { const k = this.look0; this.look0 = null; this.engine.setLook(k); } });
    this.engine.on("built", () => { if (this.startView && !this._started) { this._started = true; const v = (this.plan?.settings?.views || []).find((x) => x.name === this.startView); if (v) this.engine.useView(v); } });
    this.engine.on("view", () => { this.scrollGuard(); this.drawBar(); if (this.openId) this.open(this.openId); });
    // a tap anywhere else closes the pop-up (the side panel stays until closed)
    // a press anywhere else closes what is open; the bar's own buttons see to that themselves (redrawing the bar under a
    // finger would swallow the press)
    this.root.addEventListener("pointerdown", (e) => {
      const p = e.composedPath(), inn = (el) => el && p.includes(el); if (this.dock.hEl && !inn(this.dock.hEl) && !p.some((n) => n.classList?.contains?.("hs"))) { this.closePanel(); this._shut = performance.now(); } if (this.popEl && !inn(this.popEl) && !p.some((n) => n.classList?.contains?.("hs"))) this.closePanel();
      if (inn(this.root.querySelector(".bar")) || inn(this.chEl)) return;
      if (this.secEl && !inn(this.secEl)) this.closeSection(); if (this.lyEl && !inn(this.lyEl)) this.closeLayers(); if (this.lkEl && !inn(this.lkEl)) this.closeLook();
    });
    this.toolbar = toolbar; this.photoOn = photo; this.dock = new Dock(this);
    this.drawBar();
    this.io = new IntersectionObserver(([e]) => this.engine.setVisible(e.isIntersecting)); this.io.observe(this.root);
    this.root.addEventListener("pointerdown", () => this.scrollGuard(), true);
  }
  set hass(h) {
    // real textures come from Home Assistant (downloaded there once)
    if (h && !this._texSet) { this._texSet = true; setOwnMaterials([], (file) => (this._hass || h).fetchWithAuth(`/api/roost_atelier/file/${file}`).then((r) => (r.ok ? r.blob() : null))); setTextureSource((id, kind) => (this._hass || h).fetchWithAuth(`/api/roost_atelier/texture/${id}/${kind}`).then((r) => (r.ok ? r.blob() : null))); this.engine.fileSource = (file) => (this._hass || h).fetchWithAuth(`/api/roost_atelier/file/${file}`).then((r) => (r.ok ? r.blob() : null)); this.engine.skySource = (name) => (this._hass || h).fetchWithAuth(`/api/roost_atelier/sky/${name}`).then((r) => (r.ok ? r.arrayBuffer() : null)); }
    this._hass = h;
    if (!this.plan) return;
    const ids = this.entities, states = {}; let changed = false;
    for (const id of ids) { states[id] = h.states[id]; if (states[id] !== this._last?.[id]) changed = true; }
    if (!this._loc && h.config) { this._loc = true; this.engine.location = { lat: h.config.latitude, lon: h.config.longitude }; }
    const wx = h.states[this.plan.settings?.weather || ""] || Object.values(h.states).find((s) => s.entity_id.startsWith("weather."));
    if (wx !== this._wx) { this._wx = wx; this.engine.setWeather(wx); }
    const sun = h.states["sun.sun"];
    if (sun !== this._sun) { this._sun = sun; this.engine.setSun(this.plan.settings?.sun === false ? null : sun); }
    if (this.layer && h.states !== this._lyS) { this._lyS = h.states; const n = Date.now(); clearTimeout(this._lyT); this._lyT = setTimeout(() => this.refreshLayer(), Math.max(0, 900 - (n - (this._lyN || 0)))); }
    if (changed) { this._last = states; this.engine.setStates(states); this.dock.changed(); if (this.openId) this.refreshPanel(); this.rv?.update(); }
  }
  setPlan(plan, floor = 0) {
    this.plan = plan;
    // a presence radar also needs the other people it can see (targets 1 to 3, left/right and ahead)
    const more = (d) => (d.kind === "radar" && /_target_1_x$/.test(d.entity || "") ? [1, 2, 3].flatMap((n) => ["x", "y"].map((k) => d.entity.replace(/_target_1_x$/, `_target_${n}_${k}`))) : [d.entity]);
    this.entities = [...new Set(plan.floors.flatMap((f) => f.devices.flatMap(more).filter(Boolean)))];
    setOwnMaterials(plan.materials || []);
    this.engine.setPlan(plan, floor);
    this._last = null; this._sun = undefined;
    if (this._hass) this.hass = this._hass;
  }
  drawBar() {
    if (!this.toolbar) return;
    const bar = this.root.querySelector(".bar"), v = this.engine.view || "3d";
    const views = [["3d", "mdi:cube-outline", "3D"], ["top", "mdi:floor-plan", "Top"], ["walk", "mdi:walk", "Walk"]];
    bar.innerHTML = `<div class="grp">${views.map(([k, i, l]) => `<button data-v="${k}" class="${v === k ? "on" : ""}" title="${t(l)}"><ra-icon icon="${i}"></ra-icon><span class="lbl">${t(l)}</span></button>`).join("")}</div>
      <div class="grp"><button data-s class="${(this.engine.section && !this.engine.wholeBox) || this.secEl ? "on" : ""}" title="${t("Rooms")}"><ra-icon icon="mdi:sofa-outline"></ra-icon><span class="lbl">${t("Rooms")}</span></button><button data-k class="${this.engine.homeLook !== "real" || this.lkEl ? "on" : ""}" title="${t("Look")}"><ra-icon icon="mdi:palette-outline"></ra-icon><span class="lbl">${t("Look")}</span></button><button data-l class="${this.layer || this.lyEl ? "on" : ""}" title="${t("Live map")}"><ra-icon icon="mdi:layers-triple-outline"></ra-icon><span class="lbl">${t("Live map")}</span></button><button data-p class="${this.rv ? "on" : ""}" title="${t("Renders")}"><ra-icon icon="mdi:movie-open-outline"></ra-icon><span class="lbl">${t("Renders")}</span></button></div>`;
    bar.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => { const e = this.engine; this.closeSection(); this.closeLayers(); this.closeLook(); e.userMoved = false; if (e.section && b.dataset.v === "3d" && e.view === "3d") return e.frameSection(); e.frame(b.dataset.v); if (b.dataset.v === "3d" && e.section) e.frameSection(); }));
    bar.querySelector("[data-p]").onclick = () => (this.rv ? this.rv.close() : this.openRenders());
    bar.querySelector("[data-l]").onclick = () => (this.lyEl ? this.closeLayers() : this.openLayers());
    bar.querySelector("[data-s]").onclick = () => (this.secEl ? this.closeSection() : this.openSection());
    bar.querySelector("[data-k]").onclick = () => (this.lkEl ? this.closeLook() : this.openLook());
    this.drawChip();
  }
  // ---------------------------------------------------------------- the live map: rooms coloured by their sensors
  closeLayers() { if (!this.lyEl) return; this.lyEl.remove(); this.lyEl = null; this.drawBar(); }
  openLayers() {
    this.closePanel(); this.closeSection(); this.closeLook(); this.lyEl?.remove(); const have = new Set(layerHas(this._hass, this.engine.floor)), el = document.createElement("div"); el.className = "secpop"; this.lyEl = el;
    el.innerHTML = `<h4>${t("Live map")}</h4>${Object.entries(LAYERS).filter(([k]) => have.has(k)).map(([k, L]) => `<button data-ly="${k}" class="${this.layer === k ? "on" : ""}"><ra-icon icon="${L.icon}"></ra-icon><span>${t(L.name)}</span></button>`).join("")}
      ${have.size ? "" : `<button disabled><ra-icon icon="mdi:information-outline"></ra-icon><span>${t("No room sensors found yet")}<small>${t("Give your sensors an area in Home Assistant with the same name as the room, or place them on the plan.")}</small></span></button>`}
      ${this.layer ? `<button data-ly=""><ra-icon icon="mdi:close"></ra-icon><span>${t("Turn off")}</span></button>` : ""}`;
    el.querySelectorAll("[data-ly]").forEach((b) => (b.onclick = () => { this.setLayer(b.dataset.ly === this.layer ? "" : b.dataset.ly); this.closeLayers(); }));
    this.root.appendChild(el); this.drawBar();
  }
  setLayer(key) {
    this.layer = LAYERS[key] ? key : null; this.root.classList.toggle("map", !!this.layer); this.legEl?.remove(); this.legEl = null; clearInterval(this._lyI);
    if (this.layer) { const L = LAYERS[key], a = L.stops[0][0], z = L.stops.at(-1)[0], F = key === "temperature" && this._hass?.config?.unit_system?.temperature === "°F", f = (v) => (key === "power" && v >= 1000 ? `${v / 1000} kW` : `${F ? Math.round(v * 1.8 + 32) : v}${L.unit || ""}`); const e = (this.legEl = document.createElement("div")); e.className = "legend";
      e.innerHTML = `<span>${t(L.name)}</span>${L.yes ? "" : `<div class="rp" style="background:linear-gradient(90deg,${L.stops.map(([v, c]) => `${c} ${Math.round(((v - a) / (z - a)) * 100)}%`)})"></div><div class="nm" dir="ltr"><span>${f(a)}</span><span>${f(z)}</span></div>`}`; this.root.appendChild(e); this._lyI = setInterval(() => this.refreshLayer(), 30000); }
    this.refreshLayer(); this.drawBar();
  }
  refreshLayer() { this._lyN = Date.now(); if (!this.engine?.floor) return; this.engine.setLayer(this.layer, this.layer ? readLayer(this._hass, this.engine.floor, this.layer, t) : []); if (!this.layer) this.drawMarks([]); }
  drawMarks(list) {
    if (!this.mkEl) { this.mkEl = document.createElement("div"); this.mkEl.className = "marks"; this.root.insertBefore(this.mkEl, this.hotEl.nextSibling); this.mkMap = new Map(); }
    const seen = new Set(); for (const m of list) { seen.add(m.id); let el = this.mkMap.get(m.id); if (!el) { el = document.createElement("div"); el.className = "mk"; el.innerHTML = "<b><i></i><span></span></b><small></small>"; this.mkEl.appendChild(el); this.mkMap.set(m.id, el); }
      const sp = el.querySelector("span"), sm = el.querySelector("small"), nm = t(m.name || ""); if (sp.textContent !== m.text) sp.textContent = m.text; if (sm.textContent !== nm) sm.textContent = nm; el.style.setProperty("--c", m.color); el.classList.toggle("dim", !!m.dim); el.classList.toggle("hide", !m.visible); el.style.left = `${m.x}px`; el.style.top = `${m.y}px`; }
    for (const [id, el] of this.mkMap) if (!seen.has(id)) { el.remove(); this.mkMap.delete(id); }
  }
  // ---------------------------------------------------------------- renders: finished pictures and walk-throughs
  openRenders() {
    if (!this._hass || !this.plan) return;
    // only someone who can change the home, on a computer (not a phone or tablet), starts a render
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    const canRender = !!this._hass.user?.is_admin && !coarse && !this.engine.lost;
    this.rv = new RenderViewer(this.root, { hass: () => this._hass, planId: this.plan.id, floor: this.engine.floorIndex || 0, engine: this.engine, canRender, onClose: () => { this.rv = null; this.drawBar(); } });
    this.drawBar();
  }
  // the pictures of every room's box for the dashboard card, with a window that shows them being made
  async makeBoxPictures() {
    if (this._boxBusy || !this._hass || !this.plan) return; this._boxBusy = true;
    const d = document.createElement("div"); d.className = "rv"; d.style.background = "transparent"; let look = ["story", "pixel"].includes(this.engine.homeLook) ? this.engine.homeLook : "real"; this.root.appendChild(d);
    const go = await new Promise((res) => {
      const draw = () => {
        d.innerHTML = `<style>${RENDER_CSS}</style><div class="dlg"><div class="card"><h3>${t("Pictures for my dashboard")}</h3><p>${t("Pick a look. You can make them again in another look any time.")}</p>${this.tiles(LOOKS.filter(([k]) => ["real", "story", "pixel"].includes(k)), look)}<div class="row"><button data-x>${t("Cancel")}</button><button data-go class="go">${t("Make the pictures")}</button></div></div></div>`;
        d.querySelectorAll("[data-look]").forEach((b) => (b.onclick = () => { look = b.dataset.look; draw(); }));
        d.querySelector("[data-x]").onclick = () => res(false); d.querySelector("[data-go]").onclick = () => res(true);
      }; draw();
    });
    if (!go) { d.remove(); this._boxBusy = false; return; }
    d.innerHTML = `<style>${RENDER_CSS}</style><div class="dlg"><div class="card"><h3>${t("Making room pictures")}</h3><p class="warn">${t("Please leave this screen open until it finishes.")}</p><div data-pv></div><div class="pbar"><b></b></div><p data-a></p><div class="row"><button data-x>${t("Cancel")}</button></div></div></div>`;
    const ac = new AbortController(); d.querySelector("[data-x]").onclick = () => ac.abort();
    try {
      const { makeBoxPictures } = await import("./boxpics.js");
      const n = await makeBoxPictures(this.engine, this._hass, this.plan.id, (u) => {
        const pv = d.querySelector("[data-pv]"); if (u.preview && !pv.firstChild) pv.appendChild(u.preview);
        d.querySelector(".pbar b").style.width = `${Math.round(u.f * 100)}%`; d.querySelector("[data-a]").textContent = t(u.room || "");
      }, ac.signal, look);
      d.querySelector(".card").innerHTML = `<h3>${t("Room pictures are ready")}</h3><p>${t("Add the Roost Atelier Rooms card to your dashboard to see them.")}</p><div class="row"><button data-x class="go">${t("Done")}</button></div>`;
      d.querySelector("[data-x]").onclick = () => d.remove(); this._boxMade = n;
    } catch (err) { d.remove(); if (String(err?.message) !== "cancelled") console.warn("Roost Atelier room pictures:", err); }
    this._boxBusy = false;
  }
  // ---------------------------------------------------------------- rooms: show one room, a part of the home, or all of it
  // while one room is shown, its name stays on top with the way to the next one, a turn, and the way back to the home
  drawChip() {
    const e = this.engine, on = !!e.section && !e.wholeBox && e.view !== "walk";
    if (!on) { this.chEl?.remove(); this.chEl = null; return; }
    if (!this.chEl) { this.chEl = document.createElement("div"); this.chEl.className = "chip"; this.root.appendChild(this.chEl); }
    const room = e.floor?.rooms.find((r) => r.id === e.boxRoom), b = (k, icon, label, words) => `<button data-c="${k}" title="${t(label)}" aria-label="${t(label)}"><ra-icon icon="${icon}"></ra-icon>${words ? `<span>${t(label)}</span>` : ""}</button>`;
    this.chEl.innerHTML = `${room ? b("prev", "mdi:chevron-left", "Previous room") : ""}<b>${esc(room ? t(room.name) : t("Part of the home"))}</b>${room ? b("next", "mdi:chevron-right", "Next room") : ""}<i></i>${b("turn", "mdi:rotate-right", "See it from the next corner")}${b("home", "mdi:home-outline", "Whole home", true)}`;
    this.chEl.querySelectorAll("[data-c]").forEach((x) => (x.onclick = () => {
      const k = x.dataset.c; if (k === "home") { e.showHome(); this.drawBar(); return; } if (k === "turn") return e.turnCorner();
      const list = this.roomList(), n = list.findIndex((r) => r.id === e.boxRoom); e.cutRoom(list[(n + (k === "next" ? 1 : -1) + list.length) % list.length].id); if (this.secEl) this.openSection(); this.drawBar();
    }));
  }
  roomList() { return (this.engine.floor?.rooms || []).filter((r) => r.pts?.length > 2 && !ROOM_TYPES[r.type]?.outdoor && !r.outdoor); }
  closeSection() { if (!this.secEl) return; this.secEl.remove(); this.secEl = null; this.drawBar(); }
  openSection() {
    this.closePanel(); this.closeLayers(); this.closeLook(); this.secEl?.remove();
    const e = this.engine, views = this.plan?.settings?.views || [], whole = !e.section || e.wholeBox;
    const el = document.createElement("div"); el.className = "secpop"; this.secEl = el;
    el.innerHTML = `<h4>${t("What do you want to see?")}</h4>
      <div class="rooms"><button data-a="whole" class="${whole ? "on" : ""}"><ra-icon icon="mdi:home-outline"></ra-icon><span>${t("Whole home")}</span></button>${this.roomList().map((r) => `<button data-room="${esc(r.id)}" class="${e.boxRoom === r.id ? "on" : ""}"><ra-icon icon="${ROOM_TYPES[r.type]?.icon || "mdi:sofa-outline"}"></ra-icon><span>${esc(t(r.name))}</span></button>`).join("")}</div>
      ${e.boxRoom ? `<h4>${t("Walls round the room")}</h4><div class="two"><button data-w="0" class="${e.twoWalls ? "" : "on"}"><ra-icon icon="mdi:cube-outline"></ra-icon><span>${t("All four")}</span></button><button data-w="1" class="${e.twoWalls ? "on" : ""}"><ra-icon icon="mdi:two-walls"></ra-icon><span>${t("Only the back two")}</span></button></div>` : ""}
      <button data-a="cut"><ra-icon icon="mdi:box-cut"></ra-icon><span>${t("Pick a part by hand")}<small>${t("Draw a box over it, for example two rooms together")}</small></span></button>
      ${views.length || this.onSaveView ? `<h4>${t("Saved views")}</h4>` : ""}
      ${views.map((v, i) => `<button data-view="${i}"><ra-icon icon="mdi:bookmark-view"></ra-icon><span>${esc(v.name)}</span></button>`).join("")}
      ${this.onSaveView ? `<div class="row"><input placeholder="${t("Name what you see now")}" maxlength="30"><button data-a="save" title="${t("Save this view")}"><ra-icon icon="mdi:content-save-outline"></ra-icon><span>${t("Save")}</span></button></div>` : ""}`;
    el.querySelectorAll("[data-room]").forEach((b) => (b.onclick = () => { e.cutRoom(b.dataset.room); this.closeSection(); }));
    el.querySelectorAll("[data-w]").forEach((b) => (b.onclick = () => { e.setTwoWalls(b.dataset.w === "1"); this.openSection(); }));
    el.querySelector('[data-a="cut"]').onclick = () => this.startCut();
    el.querySelector('[data-a="whole"]').onclick = () => { e.showHome(); this.closeSection(); };
    el.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => { e.useView(views[+b.dataset.view]); this.closeSection(); }));
    el.querySelector('[data-a="save"]')?.addEventListener("click", () => {
      const inp = el.querySelector("input"), name = inp.value.trim() || `${t("View")} ${views.length + 1}`;
      this.onSaveView({ ...e.viewState(), name }); this.openSection();
    });
    this.root.appendChild(el); this.drawBar();
  }
  // ---------------------------------------------------------------- look: how the home is drawn, picked from pictures
  closeLook() { if (!this.lkEl) return; this.lkEl.remove(); this.lkEl = null; this.drawBar(); }
  tiles(list, cur) { return `<div class="looks">${list.map(([k, n]) => `<button data-look="${k}" class="${k === cur ? "on" : ""}"><img alt="" src="${LOOK_PICS[k]}"><span>${t(n)}</span></button>`).join("")}</div>`; }
  openLook() {
    this.closePanel(); this.closeSection(); this.closeLayers(); this.lkEl?.remove();
    const e = this.engine, el = document.createElement("div"); el.className = "secpop strip"; this.lkEl = el;
    el.innerHTML = `<h4>${t("How should your home look?")}</h4>${this.tiles(LOOKS, e.homeLook)}
      ${this._hass?.user?.is_admin && !e.lost ? `<button data-a="boxpics" class="big"><ra-icon icon="mdi:image-multiple-outline"></ra-icon><span>${t("Make pictures for my dashboard")}<small>${t("One light picture of every room, with your lamps, for the Roost Atelier Rooms card")}</small></span></button>` : ""}`;
    el.querySelectorAll("[data-look]").forEach((b) => (b.onclick = () => { e.setLook(b.dataset.look); if (this.root.clientHeight < 700) this.closeLook(); else this.openLook(); }));
    el.querySelector('[data-a="boxpics"]')?.addEventListener("click", () => { this.closeLook(); this.makeBoxPictures(); });
    this.root.appendChild(el); this.drawBar();
  }
  // seen from above, the person drags a box; everything outside it is cut away
  startCut() {
    const e = this.engine, back = e.view === "top" ? null : e.view || "3d";
    this.closeSection(); e.setSection(null); e.frame("top");
    const lay = document.createElement("div"); lay.className = "cutlay";
    lay.innerHTML = `<div class="hint"><span>${t("Drag over the part of the home you want to see")}</span><button>${t("Cancel")}</button></div>`;
    const done = () => { lay.remove(); this.cutEl = null; };
    lay.querySelector("button").onclick = (ev) => { ev.stopPropagation(); done(); if (back) e.frame(back); };
    let a = null, box = null;
    lay.onpointerdown = (ev) => {
      if (ev.target.closest(".hint")) return;
      a = { x: ev.clientX, y: ev.clientY, p: e.floorPoint(ev.clientX, ev.clientY) }; if (!a.p) { a = null; return; }
      lay.setPointerCapture(ev.pointerId); box = document.createElement("i"); lay.appendChild(box);
    };
    lay.onpointermove = (ev) => {
      if (!a) return; const r = lay.getBoundingClientRect();
      Object.assign(box.style, { left: `${Math.min(a.x, ev.clientX) - r.left}px`, top: `${Math.min(a.y, ev.clientY) - r.top}px`, width: `${Math.abs(ev.clientX - a.x)}px`, height: `${Math.abs(ev.clientY - a.y)}px` });
    };
    lay.onpointerup = (ev) => {
      if (!a) return; const b = e.floorPoint(ev.clientX, ev.clientY), p = a.p; a = null;
      if (!b) { box?.remove(); return; }
      const s = { x0: Math.min(p[0], b[0]), x1: Math.max(p[0], b[0]), y0: Math.min(p[1], b[1]), y1: Math.max(p[1], b[1]) };
      if (s.x1 - s.x0 < 0.3 || s.y1 - s.y0 < 0.3) { box?.remove(); return; }
      done(); e.setSection(s); if (back) { e.frame(back, true); if (back !== "walk") e.frameSection(); } else e.frameSection();
    };
    this.root.appendChild(lay); this.cutEl = lay;
  }
  // stored light lives on the Home Assistant server, shared by every screen
  async loadBake(key) {
    if (!this._hass) return null;
    const r = await this._hass.fetchWithAuth(`/api/roost_atelier/bake/${key}`); if (!r.ok) return null;
    return r.arrayBuffer();
  }
  async saveBake(key, buf) {
    if (!this._hass?.user?.is_admin) return;
    // squeezed before it leaves this computer (a few MB less over a remote link)
    let body = buf;
    try { if (typeof CompressionStream === "function") body = await new Response(new Blob([buf]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer(); } catch { body = buf; }
    await this._hass.fetchWithAuth(`/api/roost_atelier/bake/${key}`, { method: "POST", body, headers: { "Content-Type": "application/octet-stream" } });
  }
  drawBake(state, p) {
    const el = this.root.querySelector(".prog");
    if (state === "baking") { el.classList.remove("hide"); el.querySelector("span").textContent = `${t("Lighting")} ${Math.round(p * 100)}%`; el.querySelector("b").style.width = `${p * 100}%`; this._baking = true; }
    else if (this._baking) { this._baking = false; el.classList.add("hide"); el.querySelector("span").textContent = t("Making photo"); }
  }
  drawProgress(p, wait) {
    const el = this.root.querySelector(".prog");
    if (p === -2) { this.photoOn = false; this.drawBar(); el.classList.remove("hide"); el.querySelector("span").textContent = t("Photo mode isn't available on this device"); el.querySelector("i").style.display = "none"; clearTimeout(this._pe); this._pe = setTimeout(() => { el.classList.add("hide"); el.querySelector("span").textContent = t("Making photo"); el.querySelector("i").style.display = ""; }, 5000); return; }
    el.querySelector("span").textContent = t(p >= 1 ? "Photo ready" : wait ? "Getting the photo ready. The first one can take a few minutes." : "Making photo");
    el.classList.toggle("hide", p < 0 || (p >= 1 && !this._showReady));
    el.querySelector("b").style.width = `${Math.max(0, p) * 100}%`;
  }
  drawHot(list) {
    const seen = new Set(), few = this.dock?.live && this.dock.cfg.buttons === "rooms";
    for (const h of list) {
      seen.add(h.id);
      let el = this.hsMap.get(h.id);
      if (!el) {
        el = document.createElement("div"); el.className = "hs";
        el.innerHTML = `<button aria-label=""><ra-icon></ra-icon></button><span></span>`;
        let held = false, timer;
        const btn = el.firstElementChild;
        // the press belongs to the button from the moment the finger lands (even if the button moves with the view),
        // and only a press that started on it switches the device: every press works, and works once
        let down = null;
        btn.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (e.button > 0) return; down = e.pointerId; try { btn.setPointerCapture(e.pointerId); } catch {} held = false; clearTimeout(timer); timer = setTimeout(() => { if (el._stack) return; held = true; this.more(el.dataset.id); }, 500); });
        btn.addEventListener("pointerup", (e) => { e.stopPropagation(); clearTimeout(timer); if (down !== e.pointerId) return; down = null; if (el._stack) { held = false; this.engine.zoomToward(el._stack); return; } if (!held) this.toggle(el.dataset.id); });
        btn.addEventListener("pointercancel", () => { clearTimeout(timer); down = null; });
        btn.addEventListener("click", (e) => e.stopPropagation());
        btn.addEventListener("contextmenu", (e) => e.preventDefault());
        btn.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch" && !el._stack) this.engine.select(el.dataset.id); }); btn.addEventListener("pointerleave", () => this.engine.select(this.openId));
        this.hotEl.appendChild(el); this.hsMap.set(h.id, el);
      }
      el.dataset.id = h.id; el._stack = h.stack ? h.pos : null; el.classList.toggle("stack", !!h.stack);
      if (h.stack) {
        el.classList.toggle("on", !!h.state.on); el.classList.toggle("hide", !h.visible || (few && !this.engine.focusId && (!this.engine.section || this.engine.wholeBox)));
        el.style.left = `${h.x}px`; el.style.top = `${h.y}px`;
        const ic = el.querySelector("ra-icon"); if (ic.getAttribute("icon") !== "mdi:magnify-plus-outline") ic.setAttribute("icon", "mdi:magnify-plus-outline");
        el.firstElementChild.setAttribute("aria-label", `${h.stack.length} ${t("devices")}`);
        const sp = el.querySelector("span"), txt = `${h.stack.length} ${t("devices")}`; if (sp.textContent !== txt) sp.textContent = txt;
        continue;
      }
      const on = h.state.on || h.state.open > 0.05 && h.kind === "curtain" || h.state.open === true;
      el.classList.toggle("on", !!on); el.classList.toggle("lead", !!this.engine.focusId); el.classList.toggle("hide", !h.visible || (few && !this.engine.focusId && (!this.engine.section || this.engine.wholeBox) && this.engine.view !== "walk"));
      { const c = COLORS[h.kind] || "#8B6CFF"; if (el._c !== c) { el._c = c; el.style.setProperty("--c", c); el.style.setProperty("--c0", duo(c)); } }
      el.style.left = `${h.x}px`; el.style.top = `${h.y}px`;
      const icon = h.kind === "curtain" ? (on ? "mdi:curtains" : "mdi:curtains-closed") : h.kind === "door" ? (on ? "mdi:door-open" : "mdi:door-closed") : h.kind === "lock" ? (h.state.locked ? "mdi:lock" : "mdi:lock-open-variant") : h.kind === "light" ? (on ? "mdi:lightbulb-on" : "mdi:lightbulb-outline") : KINDS[h.kind]?.icon || "mdi:circle";
      const ic = el.querySelector("ra-icon"); if (ic.getAttribute("icon") !== icon) ic.setAttribute("icon", icon);
      el.firstElementChild.setAttribute("aria-label", h.name || "");
      const lbl = h.entity && this._hass && !this._hass.states[h.entity] ? t("Device not found") : t(h.state.label || "");
      const sp = el.querySelector("span"); if (sp.textContent !== lbl) sp.textContent = lbl;
    }
    for (const [id, el] of this.hsMap) if (!seen.has(id)) { el.remove(); this.hsMap.delete(id); }
    if (this.dock.live) this.spread();
    if (this.popEl || this.dock.hEl) this.placePop();
  }
  // buttons of things close together step aside, so each can be read and pressed (their words sit over them on wide screens)
  spread() {
    const W = this.root.clientWidth, nar = this.root.classList.contains("nar"), S = W >= 1000 ? 46 : 36, X = S + 6, Y = nar ? X : S + 26, P = [];
    for (const el of this.hsMap.values()) if (!el.classList.contains("hide")) P.push({ el, x: parseFloat(el.style.left), y: parseFloat(el.style.top) });
    for (let n = 0; n < 8; n++) for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j]; let dx = (b.x - a.x) / X, dy = (b.y - a.y) / Y, d = Math.hypot(dx, dy); if (d >= 1) continue; if (d < 0.02) { dx = 1; dy = 0; d = 1; } const m = (1 - Math.min(d, 0.98)) / 2 / d; a.x -= dx * m * X; a.y -= dy * m * Y; b.x += dx * m * X; b.y += dy * m * Y; }
    for (const p of P) { p.el.style.left = `${Math.max(22, Math.min(W - 22, p.x))}px`; p.el.style.top = `${p.y}px`; }
  }
  dev(id) { return this.plan?.floors.flatMap((f) => f.devices).find((d) => d.id === id); }
  toggle(id) {
    const d = this.dev(id); if (!d) return;
    // in the Atelier, devices only switch while trying the home out; while editing a tap picks the device
    if (this.editing && !this.testing) { this.onDemo?.(d); return; }
    // a group: every device in it goes the same way as the one tapped
    const group = d.group ? (this.plan?.floors.flatMap((f) => f.devices) || []).filter((x) => x.group === d.group) : null;
    if (group && group.length > 1 && (this.dock.live ? this.dock.press === "toggle" : this.tapMode !== "controls")) {
      const want = !this.engine.isOn(id);
      for (const x of group) {
        if (!x.entity || (this._hass && !this._hass.states[x.entity])) { this.engine.pretend(x.id, want); continue; }
        const dom = x.entity.split(".")[0];
        if (dom === "cover") this._hass.callService("cover", want ? "open_cover" : "close_cover", { entity_id: x.entity });
        else if (dom === "lock") this._hass.callService("lock", want ? "unlock" : "lock", { entity_id: x.entity });
        else this._hass.callService("homeassistant", want ? "turn_on" : "turn_off", { entity_id: x.entity });
      }
      return;
    }
    // no working entity yet: it still switches on and off here, so the home can be tried out
    if (!d.entity || (this._hass && !this._hass.states[d.entity])) { play(this.engine.isOn(id) ? "off" : "on", this.dock.vol); if (this.dock.live && this.dock.press === "halo" && this.dock.dial(d)) return this.open(id); if (!this.engine.pretend(id)) this.onDemo?.(d); this.dock.changed(); return; }
    if ((this.tapMode === "controls" || this.testing) && !(this.dock.live && this.dock.press === "toggle")) return this.openId === id && this.popEl ? this.closePanel() : this.open(id, this.dock.live && this.dock.press === "card" ? "card" : undefined);
    const dom = d.entity.split(".")[0];
    if (dom === "lock" || dom === "alarm_control_panel" || dom === "sensor" || dom === "binary_sensor" || dom === "person" || dom === "device_tracker") return this.more(id);
    if (tapAction(this._hass, d.entity) === false) this.more(id);
  }
  more(id) { const d = this.dev(id); if (this.editing && !this.testing) { if (d) this.onDemo?.(d); return; } if (this.testing && (!d?.entity || !this._hass?.states[d.entity])) { this.engine.pretend(id); return; } if (d?.entity) this.onMoreInfo?.(d.entity); else this.onDemo?.(d); }
  tap(hit) {
    if (hit.device) return this.toggle(hit.device); const e = this.engine;
    // a tap on a room flies into it, a tap beside the home flies back out (a press that only closed something does neither)
    if (this.dock.live && e.view === "3d" && (!e.section || e.wholeBox || e.focusId) && this.dock.cfg.tapRooms !== false) { if (performance.now() - (this._shut || -1e9) < 400) return; const id = hit.room || (hit.item && e.roomOf(hit.point)); if (hit.outside) { if (e.focusId) this.dock.enter(null, false); return; } if (id && id !== e.focusId && this.dock.rooms().some((r) => r.id === id)) return this.dock.enter(id, !!this.dock.tab); }
    if (!hit.outside) this.onPick?.(hit);
  }
  iconOf(rec, s = {}) { const k = rec?.kind, on = s.on || s.open === true || s.open > 0.05; return k === "curtain" ? (on ? "mdi:curtains" : "mdi:curtains-closed") : k === "door" ? (on ? "mdi:door-open" : "mdi:door-closed") : k === "lock" ? (s.locked ? "mdi:lock" : "mdi:lock-open-variant") : k === "light" ? (on ? "mdi:lightbulb-on" : "mdi:lightbulb-outline") : KINDS[k]?.icon || "mdi:circle"; }
  // ---------------------------------------------------------------- the controls of a device
  // in the 3D and top views a small pop-up next to it; walking in a room, a side panel with everything in that room
  open(id, how) {
    const d = this.dev(id); if (!d) return; const live = this.dock.live;
    if (live && how !== "card" && this.dock.press === "halo") { const was = this.openId; this.closePanel(); if (was === id) return; if (this.dock.openHalo(id)) { this.openId = id; this.engine.select(id); this.dock.hint(null); play("open", this.dock.vol); this.engine.holdStill = true; return this.placePop(); } }
    if (!d.entity) return;
    this.openId = id; this.engine.select(id); this.dock.hint(null); play("open", this.dock.vol); this.engine.holdStill = true;
    if (this.engine.view === "walk") { this.popEl?.remove(); this.popEl = null; this.drawSide(); }
    else { this.sideEl?.remove(); this.sideEl = null; this.drawPop(); }
  }
  closePanel() { this.root.classList.remove("open"); this.dock.closeHalo(); this.popEl?.remove(); this.sideEl?.remove(); this.popEl = this.sideEl = null; if (this.openId) { this.openId = null; this.engine.select(null); this.engine.holdStill = !!this.dock.tab; } }
  refreshPanel() {
    const el = this.popEl || this.sideEl; if (!el || el.querySelector(".ctl[data-busy]")) return;
    if (this.popEl) this.drawPop(); else this.drawSide();
  }
  roomName(d) { const r = this.engine.floor?.rooms.find((q) => inside([d.x, d.y], q.pts)); return r ? t(r.name) : ""; }
  colour(d) { return COLORS[d.kind || "light"] || "#8B6CFF"; }
  drawPop() {
    const d = this.dev(this.openId); if (!d) return this.closePanel();
    if (!this.popEl) { this.popEl = document.createElement("div"); this.popEl.className = "pop"; this.root.appendChild(this.popEl); }
    const at = this.popEl.scrollTop; this.popEl.innerHTML = controlsHtml(this._hass, d.entity, d.name, this.colour(d), { where: this.roomName(d) });
    const x = document.createElement("button"); x.className = "x"; x.setAttribute("aria-label", t("Close")); x.innerHTML = `<ra-icon icon="mdi:close"></ra-icon>`; x.onclick = () => this.closePanel(); this.popEl.querySelector(".hd")?.appendChild(x); this.popEl.scrollTop = at;
    bindControls(this.popEl, () => this._hass, (e) => { this.closePanel(); this.onMoreInfo?.(e); });
    this.placePop();
  }
  // a phone with the dock along its bottom: what you open sits there too, in the place of the tray
  phone() { return this.root.classList.contains("nar") && this.dock.place === "bottom"; }
  footer() { return (this.dock.dk?.offsetHeight || 0) + (this.dock.el ? 12 : 4); }
  // a finger that moves up or down over the home scrolls the page, when there is a page to scroll; sideways turns the home
  // and two fingers zoom. Walking, or when the card is set to, every movement belongs to the home.
  scrollGuard() {
    const c = this.engine.renderer?.domElement; if (!c) return; let page = false;
    if (!this.editing && !this.keepTouch && this.engine.view !== "walk") for (let n = this.root; n && !page; n = n.assignedSlot || n.parentNode || n.host) { if (n === document) n = document.scrollingElement; if (n?.nodeType === 1 && n !== this.root && n.clientHeight && n.scrollHeight > n.clientHeight + 24) page = n === document.scrollingElement || /auto|scroll/.test(getComputedStyle(n).overflowY); if (n === document.scrollingElement) break; }
    c.style.touchAction = page ? "pan-y" : "none";
  }
  placePop() {
    if (this.root.classList.contains("low")) this.root.classList.add("open");
    const hs = this.hsMap.get(this.openId), ha = this.dock.hEl;
    if (ha) { const W = this.root.clientWidth, H = this.root.clientHeight, p = this.engine.midOf(this.openId) || [W / 2, H / 2], kk = parseFloat(this.root.style.getPropertyValue("--dk-k")) || 1, tx = ha.querySelector(".tx"), low = (ha.offsetHeight - 88) * kk, x = Math.max(108 * kk, Math.min(W - 108 * kk, p[0])); ha.style.left = `${x}px`;
      if (this.phone()) { this.root.classList.add("open"); const foot = this.footer() + 8, w = (W - 24) / kk, th = tx.offsetHeight, y = Math.max(112 * kk, Math.min(H - foot - th * kk - 104 * kk, p[1])); ha.style.top = `${y}px`; tx.style.width = `${w}px`; tx.style.transform = `translate(${((W / 2 - x) / kk).toFixed(1)}px,${((H - foot - th * kk - y) / kk + 88 - 150).toFixed(1)}px)`; return; }
      const half = (tx.offsetWidth / 2 + 10) * kk; tx.style.width = ""; tx.style.transform = `translateX(${((Math.max(half, Math.min(W - half, x)) - x) / kk).toFixed(1)}px)`; ha.style.top = `${Math.max(96 * kk, Math.min(H - low - (this.dock.place !== "bottom" ? 8 : (this.dock.el?.offsetHeight || 0) + 18), p[1]))}px`; }
    const el = this.popEl; if (!el) return; const sheet = this.phone(); el.classList.toggle("sheet", sheet); if (sheet) { this.root.classList.add("open"); el.style.left = "12px"; el.style.top = "auto"; el.style.bottom = `${this.footer() + 8}px`; return; } el.style.bottom = "";
    const W = this.root.clientWidth, H = this.root.clientHeight, w = el.offsetWidth, h = el.offsetHeight;
    const x = hs ? parseFloat(hs.style.left) : W / 2, y = hs ? parseFloat(hs.style.top) : H / 2;
    // beside it when there is room, so the thing itself stays in sight; on a phone above or under it
    const wide = W > 640, right = x + 46 + w < W - 12, left = wide ? (right ? x + 46 : x - w - 46) : Math.max(12, Math.min(W - w - 12, x - w / 2));
    const top = wide ? Math.max(60, Math.min(H - h - 76, y - h * 0.4)) : y - h - 28 > 8 ? y - h - 28 : Math.min(H - h - 8, y + 28);
    el.style.left = `${Math.max(12, Math.min(W - w - 12, left))}px`; el.style.top = `${Math.max(8, top)}px`;
  }
  drawSide() {
    const d = this.dev(this.openId); if (!d) return this.closePanel();
    const floor = this.plan.floors.find((f) => f.devices.includes(d)), room = floor?.rooms.find((r) => inside([d.x, d.y], r.pts));
    const others = (floor?.devices || []).filter((x) => x !== d && x.entity && this._hass?.states[x.entity] && (!room || inside([x.x, x.y], room.pts)))
      .filter((x, i, a) => a.findIndex((y) => y.entity === x.entity) === i && x.entity !== d.entity);
    if (!this.sideEl) { this.sideEl = document.createElement("div"); this.sideEl.className = "side"; this.root.appendChild(this.sideEl); }
    this.sideEl.innerHTML = `<div class="top"><b>${room?.name ? room.name.replace(/[<>&"]/g, "") : t("This room")}</b><button data-x aria-label="${t("Close")}"><ra-icon icon="mdi:close"></ra-icon></button></div>
      <div class="card">${controlsHtml(this._hass, d.entity, d.name, this.colour(d))}</div>
      ${others.length ? `<h4>${t("Also in this room")}</h4>${others.map((x) => `<div class="card pick" data-id="${esc(x.id)}">${controlsHtml(this._hass, x.entity, x.name, this.colour(x), { compact: true })}</div>`).join("")}` : ""}`;
    bindControls(this.sideEl, () => this._hass, (e) => this.onMoreInfo?.(e));
    this.sideEl.querySelector("[data-x]").onclick = () => this.closePanel();
    this.sideEl.querySelectorAll(".card.pick").forEach((c) => c.addEventListener("click", (e) => { if (e.target.closest("button")) return; this.openId = c.dataset.id; this.drawSide(); }));
  }
  dispose() { this.io.disconnect(); this.engine.dispose(); this.host.innerHTML = ""; }
}

// Roost Atelier: the dashboard card and the Atelier sidebar page. Heavy parts load only when needed.
import { langFor, t, isRtl } from "./i18n.js";
import "./icons.js";
import { defineAerie } from "./aerie.js";

const VERSION = __VERSION__;
const loadView = () => import("./view.js");
// on the Atelier's own page, start fetching the editor right away, while Home Assistant is still starting up
const loadEditor = () => (loadEditor.p ||= import("./editor.js"));
try { if (location.pathname.split("/")[1] === "roost-atelier") loadEditor().catch(() => { loadEditor.p = null; }); } catch (e) { /* not in a page */ }
const fire = (el, type, detail) => el.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));

export async function listPlans(hass) { return hass.connection.sendMessagePromise({ type: "roost_atelier/plans" }); }
export async function getPlan(hass, id) { return hass.connection.sendMessagePromise({ type: "roost_atelier/plan", plan_id: id }); }

class RoostAtelierCard extends HTMLElement {
  static getStubConfig() { return { plan: "", height: 420, view: "3d" }; }
  static getConfigElement() { return document.createElement("roost-atelier-card-editor"); }
  setConfig(c) {
    const old = this._config; this._config = { height: 420, view: "3d", toolbar: true, hotspots: true, photo: false, quality: "auto", language: "auto", ...c };
    const n = this._config; // (what was left out counts as its usual value, so opening the editor never builds the home again)
    if (this._view && old && (old.plan !== n.plan || old.toolbar !== n.toolbar || old.quality !== n.quality || old.view !== n.view || old.look !== n.look || old.room !== n.room || JSON.stringify(old.box) !== JSON.stringify(n.box) || old.floor !== n.floor || old.tap !== n.tap || old.hotspots !== n.hotspots || old.start_view !== n.start_view)) { this._view.dispose(); this._view = null; this._booted = false; this.boot(); }
    if (this.card) this.card.style.height = this.height();
  }
  height() { const h = this._config.height; return typeof h === "number" ? `${h}px` : h || "420px"; }
  getCardSize() { return Math.ceil((parseInt(this._config?.height) || 420) / 50); }
  getGridOptions() { return { columns: "full", rows: Math.ceil((parseInt(this._config?.height) || 420) / 56), min_rows: 4 }; }
  set hass(h) {
    const first = !this._hass; this._hass = h;
    if (first) langFor(h, this._config?.language);
    if (this._view) this._view.hass = h;
    if (first) this.boot();
  }
  connectedCallback() { clearTimeout(this._drop); this.boot(); this._view?.engine.setVisible(true); }
  disconnectedCallback() {
    this._view?.engine.setVisible(false);
    // left the page: give the graphics memory back after a minute (coming back sooner keeps it instant)
    clearTimeout(this._drop); this._drop = setTimeout(() => this.shutdown(), 60000);
  }
  shutdown() {
    this._unsub?.(); this._unsub = null;
    this._view?.dispose(); this._view = null; this._booted = false;
  }
  async boot() {
    if (this._booted || !this._hass || !this._config || !this.isConnected) return;
    this._booted = true;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    // the pictures of the home are shown by Roost Cards (Roost Home Tour); the Atelier only makes them
    const moved = this._config.view === "still" || this._config.view === "360";
    const { VIEW_CSS, AtelierView } = moved ? { VIEW_CSS: `.av{position:absolute;inset:0;display:grid;place-items:center;background:#0B0D17;padding:24px}.av .empty{color:#9AA3D9;font:500 14px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center;line-height:1.6}` } : await loadView();
    this.shadowRoot.innerHTML = `<style>${VIEW_CSS} ha-card{overflow:hidden;border-radius:var(--ha-card-border-radius,24px);position:relative}</style><ha-card></ha-card>`;
    this.card = this.shadowRoot.querySelector("ha-card"); this.card.style.height = this.height();
    let id = this._config.plan;
    try {
      if (!id) id = (await listPlans(this._hass))[0]?.id;
      if (!id) { this.card.innerHTML = `<div class="av"><div class="empty">${t("No homes yet")}<br>Atelier → ${t("New home")}</div></div>`; this._booted = false; return; }
      const plan = await getPlan(this._hass, id);
      if (moved) { this.card.innerHTML = `<div class="av"><div class="empty">${t("The pictures of your home are now shown by the Roost Home Tour card in Roost Cards.")}</div></div>`; this._booted = false; return; }
      this._view = new AtelierView(this.card, { ...(this.viewOptions?.() || {}), toolbar: this._config.toolbar, hotspots: this._config.hotspots, view: this._config.view, box: this._config.box, look: this._config.look, photo: this._config.photo, quality: this._config.quality, tap: this._config.tap || "controls", startView: this._config.start_view, onMoreInfo: (e) => fire(this, "hass-more-info", { entityId: e }) });
      this._view.setPlan(plan, this._config.floor || 0);
      this._view.hass = this._hass; this.ready?.();
      this._planId = id; this._updated = plan.updated; this._tries = 0;
      // the browser took the 3D away (too many open views or a driver hiccup): build it again
      this._view.engine.on("lost", () => setTimeout(() => { this.shutdown(); this.boot(); }, 1500));
      this._unsub?.();
      this._unsub = await this._hass.connection.subscribeMessage((m) => {
        if (m.plan_id !== this._planId || (m.updated && m.updated === this._updated)) return;
        // many saves in a row while someone edits: redraw once they pause
        clearTimeout(this._refresh);
        this._refresh = setTimeout(() => getPlan(this._hass, id).then((p) => { this._updated = p.updated; this._view?.setPlan(p, this._config.floor || 0); }), 1500);
      }, { type: "roost_atelier/subscribe" });
    } catch (err) {
      this.card.innerHTML = `<div class="av"><div class="empty">${t("Offline")}${window.__atelierDebug ? `<br><small style="font:11px monospace;opacity:.7">${String(err?.message || err).slice(0, 160)} · ${window.__atelierLost || ""}</small>` : ""}</div></div>`; this._booted = false;
      console.warn("Roost Atelier:", err);
      // the graphics chip was just reset (the browser gives 3D back after a moment): tried again a few times
      if ((this._tries = (this._tries || 0) + 1) <= 6) { clearTimeout(this._retry); this._retry = setTimeout(() => this.boot(), 3000 * this._tries); }
      return;
    }
  }
}

class RoostAtelierCardEditor extends HTMLElement {
  setConfig(c) { this._config = c; this.draw(); }
  set hass(h) { const first = !this._hass; this._hass = h; if (first) listPlans(h).then((p) => { this._plans = p; this.draw(); }).catch(() => {}); if (this.form) this.form.hass = h; }
  draw() {
    if (!this._config || !this._hass) return;
    if (!this.form) { this.form = document.createElement("ha-form"); this.appendChild(this.form); this.form.addEventListener("value-changed", (e) => fire(this, "config-changed", { config: e.detail.value })); this.form.computeLabel = (s) => s.label; }
    const plans = this._plans || [];
    this.form.hass = this._hass; this.form.data = this._config;
    this.form.schema = [
      { name: "plan", label: t("Home"), selector: { select: { mode: "dropdown", options: [{ value: "", label: "First home" }, ...plans.map((p) => ({ value: p.id, label: p.name }))] } } },
      { name: "floor", label: "Level (0 = ground)", selector: { number: { min: 0, max: 9, step: 1, mode: "box" } } },
      { name: "view", label: "View", selector: { select: { mode: "box", options: [{ value: "3d", label: t("3D") }, { value: "top", label: t("Top") }, { value: "walk", label: t("Walk") }] } } },
      { name: "look", label: t("Look"), selector: { select: { mode: "dropdown", options: [["real", "Real"], ["story", "Drawn"], ["pixel", "Pixel art"], ["lines", "Lines"], ["plan", "Floor plan"]].map(([value, l]) => ({ value, label: t(l) })) } } },
      { name: "start_view", label: t("Start on a saved view (its name)"), selector: { text: {} } },
      { name: "height", label: t("Height"), selector: { number: { min: 240, max: 1200, step: 20, mode: "slider", unit_of_measurement: "px" } } },
      { name: "toolbar", label: "Buttons along the bottom", selector: { boolean: {} } },
      { name: "hotspots", label: "Device buttons", selector: { boolean: {} } },
      { name: "tap", label: "Tapping a device", selector: { select: { mode: "box", options: [{ value: "controls", label: "Shows its controls" }, { value: "toggle", label: "Turns it on or off" }] } } },
      { name: "photo", label: t("Photo") + " (idle)", selector: { boolean: {} } },
      { name: "quality", label: t("Quality"), selector: { select: { mode: "dropdown", options: ["auto", "low", "medium", "high"].map((v) => ({ value: v, label: t(v[0].toUpperCase() + v.slice(1)) })) } } },
      { name: "language", label: "Language", selector: { select: { mode: "dropdown", options: [{ value: "auto", label: "Auto" }, { value: "en", label: "English" }, { value: "ar", label: "العربية" }, { value: "fr", label: "Français" }, { value: "es", label: "Español" }, { value: "ru", label: "Русский" }, { value: "zh", label: "简体中文" }] } } },
    ];
  }
}

class RoostAtelierPanel extends HTMLElement {
  set hass(h) { this._hass = h; if (this.editor) this.editor.hass = h; else this.boot(); }
  set narrow(n) { this._narrow = n; if (this.editor) this.editor.narrow = n; }
  set panel(p) { this._panel = p; }
  async boot() {
    if (this._booting || !this._hass) return; this._booting = true;
    langFor(this._hass);
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<div style="display:grid;place-items:center;height:100vh;color:#9AA3D9;font:500 14px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;background:#0B0D17">Atelier…</div>`;
    const { AtelierEditor } = await loadEditor().catch(() => { loadEditor.p = null; return loadEditor(); });
    this.editor = new AtelierEditor(this.shadowRoot, this, { rtl: isRtl() });
    this.editor.narrow = this._narrow; this.editor.hass = this._hass;
  }
  disconnectedCallback() { this.editor?.pause(true); }
  connectedCallback() { this.editor?.pause(false); }
}

if (!customElements.get("roost-atelier-card")) customElements.define("roost-atelier-card", RoostAtelierCard);
if (!customElements.get("roost-atelier-card-editor")) customElements.define("roost-atelier-card-editor", RoostAtelierCardEditor);
if (!customElements.get("roost-atelier-panel")) customElements.define("roost-atelier-panel", RoostAtelierPanel);
defineAerie(RoostAtelierCard, { listPlans, fire });
// The plain card is not in the card picker: the Atelier makes the home and its pictures, and Roost Cards shows them
// (Roost Home Tour). The card element stays so dashboards that already use the live 3D keep working.
console.info(`%c ROOST ATELIER %c ${VERSION} `, "background:#6D4BFF;color:#fff;border-radius:4px 0 0 4px;padding:2px 6px", "background:#141831;color:#fff;border-radius:0 4px 4px 0;padding:2px 6px");

// The renders window: finished pictures and walk-throughs, shown by day, at sunset or at night, with the lamps as
// they are in Home Assistant right now (or all on, or all off). Mixing the light layers takes a moment; nothing is
// traced here, so it is smooth on any screen. People who can change the home also start new renders from here.
import { t, isRtl } from "./i18n.js";
import { unpackRender, RenderJob, QUALITY, renderRate } from "./render.js";
import { ROOM_TYPES } from "./model.js";

export const RENDER_CSS = `
.rv{position:absolute;inset:0;z-index:30;background:#0B0D17;color:#EEF0FF;display:flex;flex-direction:column;font:500 13px Inter,-apple-system,'Segoe UI',Roboto,sans-serif}
.rv .top,.rv .foot{display:flex;align-items:center;gap:8px;padding:10px 12px;flex-wrap:wrap}
.rv .top .ttl{flex:1;min-width:0;font-size:15px;font-weight:600;overflow-wrap:anywhere}
.rv select{font:inherit;color:inherit;background:#1B1F33;border:1px solid #2E3450;border-radius:10px;padding:7px 10px;max-width:100%}
.rv button{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:12px;background:#1B1F33;transition:background .12s}
.rv button:hover{background:#262B46}.rv button.on{background:#6D4BFF;color:#fff}.rv button:focus-visible{outline:2px solid #8B6CFF}
.rv button[disabled]{opacity:.45;cursor:default}
.rv .stage{flex:1;min-height:0;position:relative;display:grid;place-items:center}
.rv .stage canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;display:block}
.rv .stage .cap{position:absolute;left:12px;bottom:10px;background:rgba(11,13,23,.7);padding:5px 10px;border-radius:10px}
.rv .stage .wait{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:20px;color:#AEB5E0}
.rv .stage .nav{position:absolute;top:50%;transform:translateY(-50%);background:rgba(11,13,23,.7)}
.rv .stage .nav.l{left:10px}.rv .stage .nav.r{right:10px}
.rv .grp{display:inline-flex;gap:4px;flex-wrap:wrap;background:#141829;padding:3px;border-radius:14px}
.rv .grp button{background:transparent}.rv .grp button.on{background:#6D4BFF}
.rv input[type=range]{flex:1;min-width:120px;accent-color:#8B6CFF}
.rv .sp{flex:1}
.rv .dlg{position:absolute;inset:0;z-index:2;background:rgba(5,6,12,.78);display:grid;place-items:center;padding:16px}
.rv .card{background:#141829;border:1px solid #2E3450;border-radius:18px;padding:18px;width:min(560px,100%);max-height:100%;overflow:auto;display:flex;flex-direction:column;gap:12px}
.rv .card h3{margin:0;font-size:17px}.rv .card p{margin:0;color:#AEB5E0;line-height:1.45}
.rv .card .rooms{display:flex;flex-wrap:wrap;gap:6px}
.rv .card .rooms label{display:inline-flex;align-items:center;gap:6px;background:#1B1F33;padding:6px 10px;border-radius:10px;cursor:pointer}
.rv .card .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.rv .card .warn{background:#2A2140;border:1px solid #6D4BFF;border-radius:12px;padding:10px 12px;color:#E4DCFF}
.rv .card canvas{position:static!important;inset:auto!important;width:100%!important;height:auto!important;aspect-ratio:16/10;object-fit:contain;border-radius:12px;background:#000;display:block}
.rv .pbar{height:8px;border-radius:6px;background:#262B46;overflow:hidden}.rv .pbar b{display:block;height:100%;width:0;background:#8B6CFF}
.rv .nums{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;color:#AEB5E0}
.rv .go{background:#6D4BFF;color:#fff}
`;

const CONDS = [["live", "mdi:clock-outline", "Live"], ["day", "mdi:white-balance-sunny", "Day"], ["golden", "mdi:weather-sunset", "Sunset"], ["night", "mdi:weather-night", "Night"]];
const LIGHTS = [["real", "mdi:lightbulb-group-outline", "Real lights"], ["on", "mdi:lightbulb-on", "All on"], ["off", "mdi:lightbulb-outline", "All off"]];
const fmt = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h} h ${m} min` : m ? `${m} min ${x} s` : `${x} s`; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ---------------------------------------------------------------- mixing the light layers (a small WebGL2 shader)
const VS = `#version 300 es
in vec2 p;out vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
// (one sampler per layer, written out: a shader may not pick a sampler from a list by a loop counter on every chip)
const FS = `#version 300 es
precision highp float;
${[...Array(16).keys()].map((i) => `uniform sampler2D t${i};`).join("")}
uniform vec3 w[16];uniform vec2 enc[16];uniform int n;uniform float ex;uniform int meter;
in vec2 v;out vec4 o;
vec3 dec(vec3 c,vec2 e){return e.x*(exp(c*log(1.+e.y/e.x))-1.);}
vec3 neutral(vec3 c){const float s=.8-.04,d=.15;float x=min(c.r,min(c.g,c.b));float f=x<.08?x-6.25*x*x:.04;c-=f;float p=max(c.r,max(c.g,c.b));if(p<s)return c;float d2=1.-s;float np=1.-d2*d2/(p+d2-s);c*=np/p;float g=1./(d*(p-np)+1.);return mix(vec3(np),c,g);}
void main(){vec3 s=vec3(0.);
${[...Array(16).keys()].map((i) => `if(n>${i})s+=w[${i}]*dec(texture(t${i},v).rgb,enc[${i}]);`).join("\n")}
if(meter==1){float l=dot(s,vec3(.2126,.7152,.0722));o=vec4(clamp(log2(l+1e-7)/40.+.5,0.,1.),0.,0.,1.);return;}
vec3 c=neutral(s*ex);c=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));o=vec4(clamp(c,0.,1.),1.);}`;
class Mixer {
  constructor(W, H) {
    this.c = document.createElement("canvas"); this.c.width = W; this.c.height = H;
    const gl = (this.gl = this.c.getContext("webgl2", { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false }));
    if (!gl) throw new Error("This screen can't show renders (no WebGL 2)");
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = (this.pr = gl.createProgram()); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.tex = []; for (let i = 0; i < 16; i++) { const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); this.tex.push(tx); }
    for (let i = 0; i < 16; i++) gl.uniform1i(gl.getUniformLocation(pr, `t${i}`), i);
    this.u = Object.fromEntries(["w", "enc", "n", "ex", "meter"].map((k) => [k, gl.getUniformLocation(pr, k)]));
    this.mpx = new Uint8Array(32 * 20 * 4);
  }
  layers(bitmaps) {
    const gl = this.gl; gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    bitmaps.forEach((bm, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bm); });
    this.n = bitmaps.length;
  }
  set(w, enc) { const gl = this.gl; const W = new Float32Array(48), E = new Float32Array(32); w.forEach((x, i) => W.set(x, i * 3)); enc.forEach((x, i) => E.set(x, i * 2)); gl.uniform3fv(this.u.w, W); gl.uniform2fv(this.u.enc, E); gl.uniform1i(this.u.n, this.n); }
  // how bright the mix is (the average of log light, like a camera's meter)
  meter() {
    const gl = this.gl; gl.uniform1i(this.u.meter, 1); gl.viewport(0, 0, 32, 20); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.readPixels(0, 0, 32, 20, gl.RGBA, gl.UNSIGNED_BYTE, this.mpx);
    let s = 0; for (let i = 0; i < this.mpx.length; i += 4) s += (this.mpx[i] / 255 - 0.5) * 40; return 2 ** (s / (32 * 20));
  }
  draw(ex) { const gl = this.gl; gl.uniform1i(this.u.meter, 0); gl.uniform1f(this.u.ex, ex); gl.viewport(0, 0, this.c.width, this.c.height); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); return this.c; }
  dispose() { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}

// ---------------------------------------------------------------- how much of each layer, for a time of day and the lamps
function sunElevation(hass) { const s = hass?.states?.["sun.sun"]; return s ? Number(s.attributes?.elevation ?? 30) : 30; }
function mixFor(meta, cond, lights, hass) {
  const L = meta.light, hasGolden = meta.layers.some((l) => l.id === "golden");
  const div = (a, b) => a.map((v, i) => v / Math.max(1e-4, b[i]));
  const at = (c) => {
    const lc = L[c], sky = div(lc.sky, L.day.sky).map((v) => (v * lc.L) / L.day.L);
    const sunD = c === "day" ? [1, 1, 1] : c === "golden" && !hasGolden ? div(lc.sun, L.day.sun).map((v) => (v * lc.E) / Math.max(1, L.day.E)) : [0, 0, 0];
    return { sky, sun: sunD, golden: c === "golden" && hasGolden ? [1, 1, 1] : [0, 0, 0], dusk: c === "day" ? 0 : c === "golden" ? 0.7 : 1, key: c === "night" ? 0.11 : c === "golden" ? 0.17 : 0.2 };
  };
  let m;
  if (cond !== "live") m = at(cond);
  else {
    // between the three looks, following the real sun
    const el = sunElevation(hass), lerp = (a, b, k) => ({ sky: a.sky.map((v, i) => v + (b.sky[i] - v) * k), sun: a.sun.map((v, i) => v + (b.sun[i] - v) * k), golden: a.golden.map((v, i) => v + (b.golden[i] - v) * k), dusk: a.dusk + (b.dusk - a.dusk) * k, key: a.key + (b.key - a.key) * k });
    m = el >= 14 ? at("day") : el >= 2 ? lerp(at("golden"), at("day"), (el - 2) / 12) : el >= -6 ? lerp(at("night"), at("golden"), (el + 6) / 8) : at("night");
  }
  const w = meta.layers.map((ly) => {
    if (ly.kind === "sky") return m.sky;
    if (ly.kind === "sun") return ly.time === "golden" ? m.golden : m.sun;
    // lamps: as they are in Home Assistant (dimmed lamps count less); lamps with no entity are on after dark
    if (lights === "on") return [1, 1, 1];
    if (lights === "off") return [0, 0, 0];
    const ents = ly.entities || [], ids = ly.lights || [];
    if (!ents.length) return [m.dusk, m.dusk, m.dusk];
    let s = 0; for (const id of ids) { const ent = meta.lights?.[id], st = ent && hass?.states?.[ent]; s += !ent || !st ? m.dusk : st.state === "on" ? (st.attributes?.brightness != null ? Math.max(0.08, st.attributes.brightness / 255) : 1) : 0; }
    const k = ids.length ? s / ids.length : 0; return [k, k, k];
  });
  return { w, key: m.key };
}
// the soft style keeps three finished looks per picture: the one for this light is shown as it is
function toonLook(cond, hass) { if (cond !== "live") return cond === "golden" ? 1 : cond === "night" ? 2 : 0; const el = sunElevation(hass); return el >= 12 ? 0 : el >= -4 ? 1 : 2; }
const condKey = (meta, cond, lights, hass) => meta.style === "toon" ? `toon${toonLook(cond, hass)}` : JSON.stringify(mixFor(meta, cond, lights, hass).w.map((x) => x.map((v) => v.toFixed(3))));

// ---------------------------------------------------------------- the window
// opts: { hass: () => hass, planId, floor, engine, canRender, onClose }
export class RenderViewer {
  constructor(host, opts) {
    this.o = opts; this.cond = "live"; this.lights = "real"; this.i = 0; this.playing = false;
    this.el = document.createElement("div"); this.el.className = "rv"; this.el.dir = isRtl() ? "rtl" : "ltr";
    this.el.innerHTML = `<style>${RENDER_CSS}</style><div class="top"><ra-icon icon="mdi:movie-open-outline"></ra-icon><div class="ttl">${t("Renders")}</div><select hidden></select>${opts.canRender ? `<button data-new><ra-icon icon="mdi:camera-iris"></ra-icon>${t("New render")}</button>` : ""}<button data-close title="${t("Close")}"><ra-icon icon="mdi:close"></ra-icon></button></div><div class="stage"></div><div class="foot"></div>`;
    host.appendChild(this.el);
    this.stage = this.el.querySelector(".stage"); this.foot = this.el.querySelector(".foot"); this.sel = this.el.querySelector("select");
    this.el.querySelector("[data-close]").onclick = () => this.close();
    this.el.querySelector("[data-new]")?.addEventListener("click", () => this.settings());
    this.sel.onchange = () => this.open(this.sel.value);
    this.list();
  }
  get hass() { return this.o.hass(); }
  async api(path, init) { const r = await this.hass.fetchWithAuth(`/api/roost_atelier/${path}`, init); if (!r.ok) throw new Error(`${r.status}`); return r; }
  wait(text) { this.stage.innerHTML = `<div class="wait">${esc(text)}</div>`; }
  async list(pick) {
    this.wait(t("Loading renders…"));
    let items = [];
    try { items = await (await this.api(`renders/${this.o.planId}`)).json(); } catch { items = []; }
    items = items.filter((x) => x.key.startsWith(`${this.o.planId}_${this.o.floor}_`)).sort((a, b) => b.updated - a.updated);
    this.items = items;
    if (!items.length) { this.sel.hidden = true; this.foot.innerHTML = ""; this.wait(this.o.canRender ? t("No renders yet. Make one with New render: it takes a few minutes on a computer, then every screen can show it.") : t("No renders yet. Someone who can change the home can make one on a computer.")); return; }
    this.sel.hidden = false;
    this.sel.innerHTML = items.map((x) => `<option value="${esc(x.key)}">${esc(new Date(x.updated * 1000).toLocaleString())} · ${(x.size / 1048576).toFixed(0)} MB</option>`).join("");
    this.sel.value = pick || items[0].key; this.open(this.sel.value);
  }
  async open(key) {
    this.stop(); this.cache = new Map();
    this.wait(t("Loading the render…"));
    try {
      const r = await this.api(`render/${key}`), { meta, images } = await unpackRender(await r.arrayBuffer());
      this.meta = meta; this.images = images; this.key = key; this.i = 0;
      this.el.querySelector(".ttl").textContent = `${t(meta.kind === "walk" ? "Walk-through" : "Pictures")} · ${t(meta.name)}`;
      this.sel.querySelectorAll("option").forEach((o) => { if (o.value === key) o.textContent = `${t(meta.kind === "walk" ? "Walk-through" : "Pictures")} · ${o.textContent.split(" · ").slice(-2).join(" · ")}`; });
      this.mixer?.dispose(); this.mixer = new Mixer(meta.W, meta.H);
      this.stage.innerHTML = `<canvas></canvas>${meta.kind === "stills" ? `<button class="nav l" data-prev><ra-icon icon="mdi:chevron-left"></ra-icon></button><button class="nav r" data-next><ra-icon icon="mdi:chevron-right"></ra-icon></button>` : ""}<div class="cap"></div>`;
      this.view = this.stage.querySelector("canvas"); this.view.width = meta.W; this.view.height = meta.H; this.ctx = this.view.getContext("2d");
      this.stage.querySelector("[data-prev]")?.addEventListener("click", () => this.go(-1));
      this.stage.querySelector("[data-next]")?.addEventListener("click", () => this.go(1));
      this.drawFoot(); await this.refresh(true);
    } catch (err) { this.wait(`${t("This render couldn't be opened")} (${err.message})`); }
  }
  drawFoot() {
    const m = this.meta;
    this.foot.innerHTML = `<div class="grp">${CONDS.map(([k, i, l]) => `<button data-c="${k}" class="${this.cond === k ? "on" : ""}"><ra-icon icon="${i}"></ra-icon>${t(l)}</button>`).join("")}</div>
      ${m.style === "toon" ? "" : `<div class="grp">${LIGHTS.map(([k, i, l]) => `<button data-l="${k}" class="${this.lights === k ? "on" : ""}"><ra-icon icon="${i}"></ra-icon>${t(l)}</button>`).join("")}</div>`}
      ${m.kind === "walk" ? `<button data-play><ra-icon icon="${this.playing ? "mdi:pause" : "mdi:play"}"></ra-icon>${t(this.playing ? "Pause" : "Play")}</button><input type="range" min="0" max="${m.shots.length - 1}" step="0.01" value="${this.pos || 0}">` : `<span class="sp"></span>`}
      ${this.o.canRender ? `<button data-del title="${t("Delete this render")}"><ra-icon icon="mdi:delete-outline"></ra-icon></button>` : ""}`;
    this.foot.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => { this.cond = b.dataset.c; this.drawFoot(); this.refresh(); }));
    this.foot.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => { this.lights = b.dataset.l; this.drawFoot(); this.refresh(); }));
    this.foot.querySelector("[data-play]")?.addEventListener("click", () => (this.playing ? this.stop() : this.play()));
    const rng = this.foot.querySelector("input[type=range]"); if (rng) rng.oninput = () => { this.stop(); this.pos = Number(rng.value); this.paint(); };
    this.foot.querySelector("[data-del]")?.addEventListener("click", () => this.confirmDelete());
  }
  // the layers of one picture, as images the graphics chip can read
  async bitmaps(i) {
    const n = this.meta.layers.length;
    return Promise.all(this.images.slice(i * n, i * n + n).map((b) => createImageBitmap(b)));
  }
  async compose(i) {
    if (this.meta.style === "toon") return createImageBitmap(this.images[i * this.meta.layers.length + toonLook(this.cond, this.hass)]);
    const m = this.meta, n = m.layers.length, { w, key } = mixFor(m, this.cond, this.lights, this.hass), bms = await this.bitmaps(i);
    this.mixer.layers(bms); bms.forEach((b) => b.close());
    this.mixer.set(w, m.enc.slice(i * n, i * n + n));
    // a walk-through keeps one exposure for the whole film (no flicker); a picture is exposed on its own
    const ex = this.ex ?? key / this.mixer.meter();
    return this.mixer.draw(ex);
  }
  async refresh(force) {
    const m = this.meta; if (!m) return;
    const ck = condKey(m, this.cond, this.lights, this.hass);
    if (!force && ck === this._ck) return; this._ck = ck;
    if (m.kind === "stills") { this.ex = undefined; this.ctx.drawImage(await this.compose(this.i), 0, 0); this.caption(); return; }
    // a walk-through: every picture is mixed once for this light, then the film plays from those, without any lag
    const tok = (this._tok = (this._tok || 0) + 1), was = this.playing; this.stop();
    if (!this.cache.has(ck)) {
      const n = m.shots.length, frames = new Array(n);
      // one exposure from a few pictures along the way
      this.ex = undefined; let s = 0, k = 0;
      if (m.style !== "toon") for (const f of [0.2, 0.5, 0.8]) { const i = Math.round(f * (n - 1)); const { key } = mixFor(m, this.cond, this.lights, this.hass); const bms = await this.bitmaps(i); this.mixer.layers(bms); bms.forEach((b) => b.close()); this.mixer.set(mixFor(m, this.cond, this.lights, this.hass).w, m.enc.slice(i * m.layers.length, (i + 1) * m.layers.length)); s += Math.log(key / this.mixer.meter()); k++; }
      if (k) this.ex = Math.exp(s / k);
      for (let i = 0; i < n; i++) {
        if (tok !== this._tok) return;
        this.capText(`${t("Getting the film ready")} ${Math.round((i / n) * 100)}%`);
        frames[i] = await createImageBitmap(await this.compose(i));
      }
      for (const [k2, old] of this.cache) { if (this.cache.size < 2) break; old.forEach((b) => b.close()); this.cache.delete(k2); }
      this.cache.set(ck, frames);
    }
    if (tok !== this._tok) return;
    this.frames = this.cache.get(ck); this.paint(); if (was || force) this.play();
  }
  capText(s) { const c = this.stage.querySelector(".cap"); if (c) c.textContent = s; }
  caption() { const m = this.meta; this.capText(m.kind === "stills" ? `${t(m.shots[this.i].name)} · ${this.i + 1} / ${m.shots.length}` : t(m.shots[Math.round(this.pos || 0)]?.name || "")); }
  go(d) { const n = this.meta.shots.length; this.i = (this.i + d + n) % n; this.refresh(true); }
  // the film: the pictures blend into each other, so it moves smoothly though there are only a few a second
  paint() {
    const f = this.frames; if (!f) return;
    const p = Math.max(0, Math.min(f.length - 1, this.pos || 0)), a = Math.floor(p), b = Math.min(f.length - 1, a + 1), k = p - a;
    this.ctx.globalAlpha = 1; this.ctx.drawImage(f[a], 0, 0); if (k > 0.001 && b !== a) { this.ctx.globalAlpha = k; this.ctx.drawImage(f[b], 0, 0); this.ctx.globalAlpha = 1; }
    const rng = this.foot.querySelector("input[type=range]"); if (rng) rng.value = p; this.caption();
  }
  play() {
    if (!this.frames) return; this.playing = true; this.drawFoot();
    if ((this.pos || 0) >= this.frames.length - 1) this.pos = 0;
    let last = performance.now();
    const step = (now) => { if (!this.playing) return; this.pos = (this.pos || 0) + ((now - last) / 1000) * (this.meta.fps || 4); last = now; if (this.pos >= this.frames.length - 1) { this.pos = this.frames.length - 1; this.paint(); this.stop(); return; } this.paint(); this._raf = requestAnimationFrame(step); };
    this._raf = requestAnimationFrame(step);
  }
  stop() { if (!this.playing) return; this.playing = false; cancelAnimationFrame(this._raf); if (this.meta) this.drawFoot(); }
  // the lamps changed in Home Assistant: mixed again (a picture at once; a film in the background)
  update() { if (this.meta && this.lights === "real") this.refresh(); }
  confirmDelete() {
    const d = this.dialog(`<h3>${t("Delete this render?")}</h3><p>${t("It is removed from Home Assistant for every screen. This can't be undone.")}</p><div class="row"><span class="sp"></span><button data-no>${t("Keep it")}</button><button class="go" data-yes>${t("Delete")}</button></div>`);
    d.querySelector("[data-no]").onclick = () => d.remove();
    d.querySelector("[data-yes]").onclick = async () => { d.remove(); try { await this.api(`render/${this.key}`, { method: "DELETE" }); } catch {} this.list(); };
  }
  dialog(html) { const d = document.createElement("div"); d.className = "dlg"; d.innerHTML = `<div class="card">${html}</div>`; this.el.appendChild(d); return d; }

  // ---------------------------------------------------------------- making a new render
  settings() {
    const e = this.o.engine, rooms = e.floor.rooms.filter((r) => !ROOM_TYPES[r.type]?.outdoor);
    const name = (r) => r.name || t(ROOM_TYPES[r.type]?.name || "Room");
    let kind = "stills", q = "good", style = "real";
    const est = () => {
      const Q = QUALITY[q], chosen = d.querySelectorAll("[data-room]:checked").length;
      // a rough guide: how long a strong graphics card takes; a laptop's own chip takes several times longer
      const px = kind === "walk" ? Q.wW * Q.wH : Q.W * Q.H, layers = kind === "walk" ? 3 : 3 + Math.min(6, chosen);
      const shots = kind === "walk" ? Math.max(8, Math.round((chosen * 4.5) / Q.step)) : chosen + 1;
      // this computer's own speed from its last render, otherwise a mid-range graphics card's; plus getting each kind
      // of view ready
      if (style === "toon") return fmt(shots * 3 * 0.7 + 5);
      const rate = renderRate() || 1.5e6;
      return fmt((shots * layers * Q.spp * px) / rate + (kind === "walk" ? 15 : 25));
    };
    const d = this.dialog(`<h3>${t("New render")}</h3>
      <p>${t("A render is traced light, like V-Ray: it takes a while, but it is done once. After that it can be shown by day, at sunset or at night, with the lamps as they really are, on any screen.")}</p>
      <div class="row grp" data-st>${[["real", "Realistic"], ["toon", "Soft"]].map(([k, l]) => `<button data-style="${k}" class="${k === style ? "on" : ""}">${t(l)}</button>`).join("")}</div>
      <p data-sth></p>
      <div class="row grp" data-k>${[["stills", "Pictures"], ["walk", "Walk-through"]].map(([k, l]) => `<button data-kind="${k}" class="${k === kind ? "on" : ""}">${t(l)}</button>`).join("")}</div>
      <div class="rooms">${rooms.map((r) => `<label><input type="checkbox" data-room="${esc(r.id)}" checked>${esc(name(r))}</label>`).join("")}</div>
      <div class="row grp" data-q>${[["draft", "Quick"], ["good", "Good"], ["best", "Best"]].map(([k, l]) => `<button data-qual="${k}" class="${k === q ? "on" : ""}">${t(l)}</button>`).join("")}</div>
      <p data-est></p>
      <div class="warn">${t("While it renders, please leave this screen open and don't use Home Assistant on this computer: the graphics card is busy. You can cancel at any time.")}</div>
      <div class="row"><span class="sp"></span><button data-cancel>${t("Cancel")}</button><button class="go" data-start><ra-icon icon="mdi:camera-iris"></ra-icon>${t("Start rendering")}</button></div>`);
    const upd = () => { d.querySelector("[data-sth]").textContent = t(style === "toon" ? "The clean, soft look of the 3D view. Ready in seconds, by day, at sunset and at night." : "Real traced light: the most lifelike. A whole home at Best can take hours, so start with Quick or with one room."); d.querySelector("[data-est]").textContent = `${t("About")} ${est()} ${t(renderRate() ? "on this computer" : "on a computer with a graphics card")}`; };
    d.querySelectorAll("[data-style]").forEach((b) => (b.onclick = () => { style = b.dataset.style; d.querySelectorAll("[data-style]").forEach((x) => x.classList.toggle("on", x === b)); upd(); }));
    d.querySelectorAll("[data-kind]").forEach((b) => (b.onclick = () => { kind = b.dataset.kind; d.querySelectorAll("[data-kind]").forEach((x) => x.classList.toggle("on", x === b)); upd(); }));
    d.querySelectorAll("[data-qual]").forEach((b) => (b.onclick = () => { q = b.dataset.qual; d.querySelectorAll("[data-qual]").forEach((x) => x.classList.toggle("on", x === b)); upd(); }));
    d.querySelectorAll("[data-room]").forEach((c) => (c.onchange = upd)); upd();
    d.querySelector("[data-cancel]").onclick = () => d.remove();
    d.querySelector("[data-start]").onclick = () => {
      const ids = [...d.querySelectorAll("[data-room]:checked")].map((c) => c.dataset.room); if (!ids.length) return;
      d.remove(); this.render({ kind, style, quality: q, rooms: ids, name: kind === "walk" ? "Walk-through" : ids.length === rooms.length ? "All rooms" : rooms.filter((r) => ids.includes(r.id)).map(name).join(", ") });
    };
  }
  async render(job) {
    this.stop();
    const d = this.dialog(`<h3>${t("Rendering")}</h3><div class="warn">${t("Please don't use Home Assistant on this computer until it finishes, and keep this screen open.")}</div>
      <div data-pv></div><div class="pbar"><b></b></div><div class="nums"><span data-a></span><span data-b></span></div><div class="nums"><span data-c></span><span data-d></span></div>
      <div class="row"><span class="sp"></span><button data-stop>${t("Cancel")}</button></div>`);
    let lock = null; try { lock = await navigator.wakeLock?.request("screen"); } catch {}
    // the clock keeps moving even while the home is being got ready
    const t0 = performance.now(); let last = null;
    d.querySelector("[data-a]").textContent = t("Getting the home ready…");
    const tick = setInterval(() => { d.querySelector("[data-c]").textContent = `${t("Time so far")} ${fmt((performance.now() - t0) / 1000)}`; if (!last) d.querySelector("[data-d]").textContent = t("Working out the time left…"); }, 1000);
    const run = (this.job = new RenderJob(this.o.engine, job, (u) => {
      last = u;
      if (window.__atelierDebug && run.debug) { let dbg = d.querySelector("[data-dbg]"); if (!dbg) { dbg = document.createElement("p"); dbg.dataset.dbg = ""; dbg.style.cssText = "font:11px monospace;opacity:.7;word-break:break-all"; d.querySelector(".row").before(dbg); } dbg.textContent = JSON.stringify(run.debug()); }
      const pv = d.querySelector("[data-pv]"); if (u.preview && !pv.firstChild) pv.appendChild(u.preview);
      d.querySelector(".pbar b").style.width = `${(u.f * 100).toFixed(1)}%`;
      d.querySelector("[data-a]").textContent = u.preparing ? t("Getting the home ready…") : `${t("Picture")} ${u.shot + 1} / ${u.shots}${u.name ? ` · ${t(u.name)}` : ""}`;
      d.querySelector("[data-b]").textContent = `${t(job.style === "toon" ? "Look" : "Light layer")} ${u.layer + 1} / ${u.layers}`;
      d.querySelector("[data-d]").textContent = u.left != null ? `${t("About")} ${fmt(u.left)} ${t("left")}` : t("Working out the time left…");
    }));
    d.querySelector("[data-stop]").onclick = () => run.cancel();
    try {
      const blob = await run.run();
      d.querySelector("h3").textContent = t("Saving the render…");
      const key = `${this.o.planId}_${this.o.floor}_r${Date.now().toString(36)}`;
      await this.api(`render/${key}`, { method: "POST", body: blob, headers: { "Content-Type": "application/octet-stream" } });
      d.remove(); this.list(key);
    } catch (err) {
      const stopped = String(err.message).includes("cancelled");
      d.querySelector(".card").innerHTML = `<h3>${t(stopped ? "Render cancelled" : "The render stopped")}</h3><p>${stopped ? t("Nothing was saved.") : `${t("The graphics card couldn't finish it. Try Quick quality, or fewer rooms.")} (${esc(err.message)})`}</p><div class="row"><span class="sp"></span><button data-ok>${t("OK")}</button></div>`;
      d.querySelector("[data-ok]").onclick = () => d.remove();
    } finally { clearInterval(tick); this.job = null; try { await lock?.release(); } catch {} }
  }
  close() { this.job?.cancel(); this.stop(); for (const f of this.cache?.values() || []) f.forEach((b) => b.close()); this.mixer?.dispose(); this.el.remove(); this.o.onClose?.(); }
}

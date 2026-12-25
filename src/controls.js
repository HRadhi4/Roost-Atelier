// The controls for one device, in plain words: shown in the small pop-up next to it (3D and top views)
// and in the side panel of the room you are walking in. Built from the device's real state in Home Assistant.
import { t } from "./i18n.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const MODES = { off: ["Off", "mdi:power"], cool: ["Cool", "mdi:snowflake"], dry: ["Dry", "mdi:water-percent"], fan_only: ["Fan", "mdi:fan"], heat: ["Heat", "mdi:fire"], heat_cool: ["Auto", "mdi:autorenew"], auto: ["Auto", "mdi:autorenew"] };

// Roost colours come in pairs, a deep one running into a light one: the deep one for a light one
const DEEP = { "#F5A623": "#E07B00", "#38BDF8": "#2F6BFF", "#8B6CFF": "#6D4BFF", "#FF8F6B": "#F43F6B", "#34D399": "#059669", "#2BC4A8": "#0E9F8A", "#F9A8D4": "#DB2777", "#94A3B8": "#475569" };
export const duo = (c) => DEEP[c] || `color-mix(in srgb,${c} 74%,#1B1040)`;

export const CONTROLS_CSS = `
.ctl{display:flex;flex-direction:column;gap:10px;font:500 13px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;color:#EEF0FF}
.ctl .hd{display:flex;align-items:center;gap:10px}
.ctl .hd .ic{width:44px;height:44px;border-radius:15px;display:grid;place-items:center;background:linear-gradient(135deg,var(--c0),var(--c));color:#fff;box-shadow:0 10px 20px -9px var(--c);flex:none}
.ctl .hd .ic ra-icon{--mdc-icon-size:23px}
.ctl .hd b{display:block;font:700 16px/1.2 "Space Grotesk",Inter,-apple-system,'Segoe UI',Roboto,sans-serif;white-space:normal;overflow-wrap:anywhere}
.ctl .hd small{display:block;color:#9AA3D9;font-size:12px;margin-top:1px}
.ctl .hd .tx{min-width:0;flex:1}
.ctl button{all:unset;box-sizing:border-box;cursor:pointer;height:44px;min-width:44px;padding:0 12px;border-radius:15px;display:inline-flex;align-items:center;justify-content:center;gap:6px;background:#1D2244;color:#EEF0FF;font:600 12px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;transition:background .12s,transform .12s;-webkit-tap-highlight-color:transparent}
.ctl button:active{transform:scale(.94)}
.ctl button.on{background:linear-gradient(135deg,var(--c0),var(--c));color:#fff}
.ctl button ra-icon{--mdc-icon-size:18px}
.ctl .pw{width:44px;padding:0;flex:none}
.ctl .row{display:flex;gap:6px;align-items:center}
.ctl .row>button{flex:1}
.ctl .big{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ctl .big b{font:600 26px "Space Grotesk",Inter,-apple-system,'Segoe UI',Roboto,sans-serif}
.ctl .sl{display:flex;flex-direction:column;gap:4px}
.ctl .sl span{display:flex;justify-content:space-between;color:#9AA3D9;font-size:12px}
.ctl input[type=range]{width:100%;accent-color:var(--c);height:32px;margin:0}
.ctl .chips{display:flex;flex-wrap:wrap;gap:6px}
.ctl .chips button{flex:1 0 auto;height:42px}
.ctl select{all:unset;box-sizing:border-box;height:42px;padding:0 12px;border-radius:15px;background:#1D2244;width:100%}
.ctl .sws{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;justify-items:center}
.ctl .sws button{width:100%;min-width:0;height:40px;padding:0;border-radius:13px;background:var(--s);box-shadow:inset 0 0 0 1px rgba(255,255,255,.18)}
.ctl .sws button.on{background:var(--s);box-shadow:0 0 0 2px rgba(18,22,44,1),0 0 0 4px #fff}
.ctl .bw{position:relative;display:block}.ctl .bw .bri{height:48px;border-radius:16px}.ctl .bw b{position:absolute;inset-inline-start:14px;top:50%;transform:translateY(-50%);pointer-events:none;display:flex;align-items:center;gap:7px;font:600 14px "Space Grotesk",Inter,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.45)}.ctl .bw ra-icon{--mdc-icon-size:17px}
.ctl .bw .bri::-webkit-slider-thumb{height:24px}
.ctl .ring{display:flex;align-items:center;gap:14px}.ctl .ring svg{width:84px;height:84px;flex:none;transform:rotate(-90deg)}.ctl .ring .rt{position:relative;display:grid;place-items:center}.ctl .ring .rt>ra-icon,.ctl .ring .rt>b{position:absolute;--mdc-icon-size:30px;color:var(--c);font:600 19px "Space Grotesk",Inter,sans-serif}.ctl .ring circle{fill:none;stroke-width:6;stroke:rgba(255,255,255,.1)}.ctl .ring circle+circle{stroke:var(--c);stroke-linecap:round;transition:stroke-dashoffset .12s}
.ctl .ring ul{all:unset;display:flex;flex-direction:column;gap:5px;min-width:0}.ctl .ring li{list-style:none;color:#B9C0E8;font-size:12.5px}.ctl .ring li b{display:block;color:#fff;font:600 15px "Space Grotesk",Inter,sans-serif}
.ctl .cam{position:relative;border-radius:14px;overflow:hidden;background:#0B0D17;aspect-ratio:16/9;display:grid;place-items:center;color:#9AA3D9}.ctl .cam img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.ctl .cam i{position:absolute;top:8px;inset-inline-start:8px;padding:3px 8px;border-radius:8px;background:rgba(11,13,23,.7);font:600 11px Inter,sans-serif;color:#fff;font-style:normal}
.ctl .now{display:flex;gap:12px;align-items:center}.ctl .now img{width:52px;height:52px;border-radius:12px;object-fit:cover;flex:none;background:rgba(255,255,255,.08)}.ctl .now div{min-width:0;overflow-wrap:anywhere;color:#B9C0E8;font-size:12px}.ctl .now b{display:block;color:#fff;font:600 13.5px Inter,sans-serif}
.ctl .bar2{height:8px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden}.ctl .bar2 i{display:block;height:100%;border-radius:4px;background:var(--c)}
.ctl.lost{opacity:.72}.ctl .off{display:flex;gap:8px;align-items:center;padding:9px 11px;border-radius:12px;background:rgba(255,122,89,.14);color:#FFB9A6;font-size:12.5px}
.ctl .more{color:#9AA3D9;background:transparent;height:40px}
`;

// the whites and the colours offered for a lamp
const WHITES = [[2200, "#FF9A3D"], [2700, "#FFB56B"], [3000, "#FFC78C"], [3500, "#FFD9B0"], [4500, "#FFEDD9"], [6000, "#F4F6FF"]], HUES = [[255, 138, 30], [255, 62, 80], [240, 50, 170], [150, 50, 255], [30, 150, 255], [30, 230, 160]];
const hex = (c) => `rgb(${c.join(",")})`, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const WHITE_RGB = Object.fromEntries(WHITES.map(([k, h]) => [k, [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))]));
// a ring that fills up: a battery, a lock, how far a robot has got
const ring = (k, inner) => `<div class="rt"><svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="37"></circle><circle cx="42" cy="42" r="37" stroke-dasharray="232.5" stroke-dashoffset="${(232.5 * (1 - Math.max(0, Math.min(1, k)))).toFixed(1)}"></circle></svg>${inner}</div>`;
const icons = { camera: "mdi:cctv", light: "mdi:lightbulb", switch: "mdi:power-socket", climate: "mdi:air-conditioner", cover: "mdi:curtains", media_player: "mdi:television", fan: "mdi:fan", lock: "mdi:lock", vacuum: "mdi:robot-vacuum" };

// a short plain word for the state
function stateWord(st, dom) {
  if (!st) return t("Not found");
  const s = st.state, a = st.attributes;
  if (s === "unavailable" || s === "unknown") return t("Not reachable");
  if (dom === "cover") { const p = a.current_position; if (p == null) return t(s === "open" ? "Open" : s === "closed" ? "Closed" : s[0].toUpperCase() + s.slice(1)); return p <= 10 ? t("Closed") : p >= 90 ? t("Open") : `${p}% ${t("open")}`; }
  if (dom === "climate") return s === "off" ? t("Off") : `${t(MODES[s]?.[0] || s)}${a.current_temperature != null ? ` · ${t("Room")} ${a.current_temperature}°` : ""}`;
  if (dom === "light" && s === "on" && a.brightness != null) return `${t("On")} · ${Math.round(a.brightness / 2.55)}%`;
  if (dom === "media_player") return s === "off" || s === "standby" ? t("Off") : s === "playing" ? t("Playing") : s === "paused" ? t("Paused") : t("On");
  if (dom === "lock") return t(s === "locked" ? "Locked" : s === "unlocked" ? "Unlocked" : s);
  return t(s === "on" ? "On" : s === "off" ? "Off" : s);
}
export function isOn(st) { return !!st && !["off", "closed", "locked", "standby", "unavailable", "unknown", "idle", "docked"].includes(st.state); }

// the HTML for one device. name: what to call it; c: its colour
export function controlsHtml(hass, entity, name, c, { compact = false, where = "" } = {}) {
  const st = hass?.states[entity], dom = entity?.split(".")[0], a = st?.attributes || {}, on = isOn(st);
  const lost = !st || ["unavailable", "unknown"].includes(st.state); let h = `<div class="ctl ${lost ? "lost" : ""}" data-e="${esc(entity)}" style="--c:${c};--c0:${duo(c)}"><div class="hd"><span class="ic"><ra-icon icon="${esc(a.icon || icons[dom] || "mdi:circle")}"></ra-icon></span><span class="tx"><b>${esc(name || a.friendly_name || entity)}</b><small>${esc([where, stateWord(st, dom)].filter(Boolean).join(" · "))}</small></span>`;
  const pw = ["light", "switch", "fan", "climate", "media_player", "input_boolean"].includes(dom) ? `<button class="sw ${on ? "on" : ""}" role="switch" aria-checked="${on}" data-a="power" aria-label="${t("On or off")}" ${lost ? "disabled" : ""}></button>` : "";
  h += pw + `</div>`;
  if (!st || compact) return h + `</div>`;
  if (lost) return h + `<div class="off"><ra-icon icon="mdi:lan-disconnect"></ra-icon>${t("Connection lost. It shows again by itself once the device is back.")}</div><button class="more" data-a="more"><ra-icon icon="mdi:dots-horizontal"></ra-icon>${t("More")}</button></div>`;
  if (dom === "light" && (a.supported_color_modes || []).some((m) => m !== "onoff")) {
    const b = on ? Math.max(1, Math.round((a.brightness || 0) / 2.55)) : 0, modes = a.supported_color_modes, ct = modes.includes("color_temp"), rgb = modes.some((m) => /^(rgb|rgbw|rgbww|hs|xy)$/.test(m)), isC = a.color_mode && !/color_temp|brightness|onoff|white/.test(a.color_mode), k = !isC && a.color_temp_kelvin;
    h += `<label class="bw"><input class="bri" type="range" data-a="bri" min="0" max="100" value="${b}" style="--p:${b}%" aria-label="${t("Brightness")}"><b><ra-icon icon="mdi:brightness-6"></ra-icon><span data-o="bri">${on ? `${b}%` : t("Off")}</span></b></label>`;
    if (ct || rgb) { const near = k ? WHITES.reduce((p, w) => (Math.abs(w[0] - k) < Math.abs(p[0] - k) ? w : p)) : null; h += `<div class="sws">${WHITES.map((w) => `<button data-a="white" data-v="${w[0]}" class="${on && near === w ? "on" : ""}" style="--s:${w[1]}" aria-label="${w[0]} K" title="${w[0]} K"></button>`).join("")}${rgb ? HUES.map((c) => `<button data-a="rgb" data-v="${c}" class="${on && isC && a.rgb_color && dist(c, a.rgb_color) < 60 ? "on" : ""}" style="--s:${hex(c)}" aria-label="${t("Colour")}"></button>`).join("") : ""}</div>`; }
    if (ct && a.min_color_temp_kelvin) h += `<label class="sl"><span>${t("Warmth")}<b data-o="ct">${k ? `${k} K` : ""}</b></span><input type="range" data-a="ct" min="${a.min_color_temp_kelvin}" max="${a.max_color_temp_kelvin}" step="50" value="${k || a.min_color_temp_kelvin}"></label>`;
  }
  if (dom === "camera") h += `<div class="cam"><ra-icon icon="mdi:cctv"></ra-icon>${a.entity_picture ? `<img data-cam="${esc(a.entity_picture)}" src="${esc(a.entity_picture)}&time=${Math.floor(Date.now() / 10000)}" alt="" onerror="this.remove()">` : ""}<i>${t(st.state === "recording" ? "Recording" : st.state === "streaming" ? "Live" : "Ready")}</i></div>`;
  { // a car, a phone or a battery that says how full it is
    const v = a.unit_of_measurement === "%" && a.device_class === "battery" ? parseFloat(st.state) : a.battery_level; if (v != null && Number.isFinite(+v) && !["lock", "vacuum", "light", "cover", "climate", "media_player"].includes(dom)) { const ch = a.charging || a.is_charging || st.state === "charging" || /charging/i.test(a.icon || ""); h = h.replace("--c:" + c, `--c:${v < 20 ? "#FF7A59" : v < 45 ? "#F5B041" : "#4FD1A5"}`) + `<div class="ring">${ring(v / 100, `<b>${Math.round(v)}%</b>`)}<ul><li><b>${ch ? t("Charging") : t("Battery")}</b>${a.range != null || a.battery_range != null ? `${esc(a.range ?? a.battery_range)} km` : v < 20 ? t("Low") : ""}</li></ul></div>`; }
  }
  if (dom === "climate") {
    const tt = a.temperature;
    if (tt != null) h += `<div class="big"><button data-a="tdown" aria-label="${t("Cooler")}"><ra-icon icon="mdi:minus"></ra-icon></button><b>${tt}°</b><button data-a="tup" aria-label="${t("Warmer")}"><ra-icon icon="mdi:plus"></ra-icon></button></div>`;
    const pick = (list, cur, act, label) => (list?.length > 1 ? `<label class="sl"><span>${label}</span><select data-a="${act}">${list.map((m) => `<option value="${esc(m)}" ${m === cur ? "selected" : ""}>${esc(String(m).replace(/_/g, " ").replace(/^./, (q) => q.toUpperCase()))}</option>`).join("")}</select></label>` : "");
    if (on) h += pick(a.fan_modes, a.fan_mode, "fanmode", t("Fan speed")) + pick(a.swing_modes, a.swing_mode, "swing", t("Air direction"));
    const modes = (a.hvac_modes || []).filter((m) => MODES[m] && m !== "off");
    if (modes.length) h += `<div class="chips">${modes.map((m) => `<button data-a="mode" data-v="${m}" class="${st.state === m ? "on" : ""}"><ra-icon icon="${MODES[m][1]}"></ra-icon>${t(MODES[m][0])}</button>`).join("")}</div>`;
  }
  if (dom === "cover") {
    h += `<div class="row"><button data-a="close"><ra-icon icon="mdi:arrow-collapse-horizontal"></ra-icon>${t("Close")}</button><button data-a="stop"><ra-icon icon="mdi:stop"></ra-icon></button><button data-a="open"><ra-icon icon="mdi:arrow-expand-horizontal"></ra-icon>${t("Open")}</button></div>`;
    if (a.current_position != null) h += `<label class="sl"><span>${t("How open")}<b data-o="pos">${a.current_position}%</b></span><input type="range" data-a="pos" min="0" max="100" value="${a.current_position}"></label>`;
  }
  if (dom === "fan" && a.percentage != null) h += `<label class="sl"><span>${t("Speed")}<b data-o="spd">${a.percentage}%</b></span><input type="range" data-a="spd" min="0" max="100" step="${a.percentage_step || 1}" value="${a.percentage}"></label>`;
  if (dom === "media_player" && on) {
    if (a.media_title) h += `<div class="now">${a.entity_picture ? `<img src="${esc(a.entity_picture)}" alt="" onerror="this.remove()">` : ""}<div><b>${esc(a.media_title)}</b>${esc(a.media_artist || a.app_name || "")}</div></div>`;
    h += `<div class="row"><button data-a="prev" aria-label="${t("Previous")}"><ra-icon icon="mdi:skip-previous"></ra-icon></button><button data-a="play" class="on" aria-label="${t("Play or pause")}"><ra-icon icon="${st.state === "playing" ? "mdi:pause" : "mdi:play"}"></ra-icon></button><button data-a="next" aria-label="${t("Next")}"><ra-icon icon="mdi:skip-next"></ra-icon></button><button data-a="mute" class="${a.is_volume_muted ? "on" : ""}" aria-label="${t("Mute")}"><ra-icon icon="mdi:volume-off"></ra-icon></button></div>`;
    if (a.volume_level != null) { const v = Math.round(a.volume_level * 100); h += `<label class="bw"><input class="bri" type="range" data-a="vol" min="0" max="100" value="${v}" style="--p:${v}%" aria-label="${t("Volume")}"><b><ra-icon icon="mdi:volume-high"></ra-icon><span data-o="vol">${v}%</span></b></label>`; } else h += `<div class="row"><button data-a="vdown" aria-label="${t("Quieter")}"><ra-icon icon="mdi:volume-minus"></ra-icon></button><button data-a="vup" aria-label="${t("Louder")}"><ra-icon icon="mdi:volume-plus"></ra-icon></button></div>`;
    if (a.source_list?.length) h += `<select data-a="source">${a.source_list.map((s) => `<option ${s === a.source ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>`;
  }
  if (dom === "lock") {
    const L = st.state === "locked", bat = a.battery_level ?? a.battery, shut = a.door_state ?? a.door; h = h.replace("--c:" + c, `--c:${L ? "#4FD1A5" : st.state === "jammed" ? "#FF7A59" : "#F5B041"}`) + `<div class="ring">${ring(L ? 1 : 0.25, `<ra-icon icon="${L ? "mdi:lock" : "mdi:lock-open-variant"}"></ra-icon>`)}<ul><li><b>${esc(stateWord(st, dom))}</b>${shut != null ? t(/open/i.test(String(shut)) ? "Door open" : "Door closed") : ""}</li>${bat != null ? `<li>${t("Battery")} ${Math.round(bat)}%</li>` : ""}</ul></div>`;
  }
  if (dom === "lock") h += `<div class="row"><button data-a="lock" class="${st.state === "locked" ? "on" : ""}"><ra-icon icon="mdi:lock"></ra-icon>${t("Lock")}</button><button data-a="unlock" class="${st.state === "unlocked" ? "on" : ""}"><ra-icon icon="mdi:lock-open-variant"></ra-icon>${t("Unlock")}</button></div>`;
  if (dom === "vacuum") { const p = a.cleaning_progress ?? a.progress ?? a.clean_percent, bat = a.battery_level; if (p != null) h += `<label class="sl"><span>${t("Cleaned")}<b>${Math.round(p)}%</b></span><div class="bar2"><i style="width:${Math.round(p)}%"></i></div></label>`; if (bat != null) h += `<label class="sl"><span>${t("Battery")}<b>${Math.round(bat)}%</b></span></label>`; }
  if (dom === "vacuum") h += `<div class="row">${st.state === "cleaning" ? `<button data-a="vpause"><ra-icon icon="mdi:pause"></ra-icon>${t("Pause")}</button>` : `<button data-a="vstart"><ra-icon icon="mdi:play"></ra-icon>${t("Clean")}</button>`}<button data-a="vdock"><ra-icon icon="mdi:home-import-outline"></ra-icon>${t("Back to dock")}</button></div>`;
  h += `<button class="more" data-a="more"><ra-icon icon="mdi:dots-horizontal"></ra-icon>${t("More")}</button></div>`;
  return h;
}

// what each button does
export function bindControls(root, hass, onMore) {
  root.querySelectorAll(".ctl").forEach((box) => {
    const e = box.dataset.e, dom = e.split(".")[0], st = () => hass().states[e], call = (d, s, data = {}) => hass().callService(d, s, { entity_id: e, ...data });
    const act = (a, v) => {
      const s = st(), at = s?.attributes || {};
      if (a === "power") return dom === "climate" ? call("climate", isOn(s) ? "turn_off" : "turn_on") : dom === "media_player" ? call("media_player", isOn(s) ? "turn_off" : "turn_on") : call("homeassistant", isOn(s) ? "turn_off" : "turn_on");
      if (a === "bri") return +v ? call("light", "turn_on", { brightness_pct: +v }) : call("light", "turn_off");
      if (a === "white") return (at.supported_color_modes || []).includes("color_temp") ? call("light", "turn_on", { color_temp_kelvin: Math.max(at.min_color_temp_kelvin || 2000, Math.min(at.max_color_temp_kelvin || 6500, +v)) }) : call("light", "turn_on", { rgb_color: WHITE_RGB[v] });
      if (a === "rgb") return call("light", "turn_on", { rgb_color: v.split(",").map(Number) });
      if (a === "vol") return call("media_player", "volume_set", { volume_level: +v / 100 });
      if (a === "prev" || a === "next") return call("media_player", a === "prev" ? "media_previous_track" : "media_next_track");
      if (a === "fanmode") return call("climate", "set_fan_mode", { fan_mode: v });
      if (a === "swing") return call("climate", "set_swing_mode", { swing_mode: v });
      if (a === "vpause") return call("vacuum", "pause");
      if (a === "ct") return call("light", "turn_on", { color_temp_kelvin: +v });
      if (a === "tup" || a === "tdown") { const step = at.target_temp_step || (at.temperature_unit === "°F" ? 1 : 0.5), nv = Math.max(at.min_temp ?? 16, Math.min(at.max_temp ?? 30, (at.temperature ?? 24) + (a === "tup" ? step : -step))); return call("climate", "set_temperature", { temperature: nv }); }
      if (a === "mode") return call("climate", "set_hvac_mode", { hvac_mode: v });
      if (a === "open" || a === "close" || a === "stop") return call("cover", `${a}_cover`);
      if (a === "pos") return call("cover", "set_cover_position", { position: +v });
      if (a === "spd") return call("fan", "set_percentage", { percentage: +v });
      if (a === "vup" || a === "vdown") return call("media_player", a === "vup" ? "volume_up" : "volume_down");
      if (a === "mute") return call("media_player", "volume_mute", { is_volume_muted: !at.is_volume_muted });
      if (a === "play") return call("media_player", "media_play_pause");
      if (a === "source") return call("media_player", "select_source", { source: v });
      if (a === "lock" || a === "unlock") return call("lock", a);
      if (a === "vstart") return call("vacuum", "start");
      if (a === "vdock") return call("vacuum", "return_to_base");
      if (a === "more") return onMore?.(e);
    };
    box.querySelectorAll("button[data-a]").forEach((b) => b.addEventListener("click", (ev) => { ev.stopPropagation(); act(b.dataset.a, b.dataset.v); }));
    box.querySelectorAll("input[data-a]").forEach((i) => {
      const out = box.querySelector(`[data-o="${i.dataset.a}"]`);
      i.addEventListener("input", () => { box.dataset.busy = "1"; if (i.classList.contains("bri")) i.style.setProperty("--p", `${i.value}%`); if (out) out.textContent = `${i.value}${i.dataset.a === "ct" ? " K" : "%"}`; });
      i.addEventListener("change", () => { act(i.dataset.a, i.value); setTimeout(() => delete box.dataset.busy, 1500); });
      for (const ev of ["pointerdown", "touchstart"]) i.addEventListener(ev, (x) => x.stopPropagation(), { passive: true });
    });
    box.querySelectorAll("select[data-a]").forEach((q) => q.addEventListener("change", (ev) => act(q.dataset.a, ev.target.value)));
    // a camera's picture is taken again every few seconds while you look at it
    const cam = box.querySelector("img[data-cam]"); if (cam) { const iv = setInterval(() => { if (!cam.isConnected) return clearInterval(iv); if (!document.hidden) { const n = new Image(); n.onload = () => { if (cam.isConnected) cam.src = n.src; }; n.src = `${cam.dataset.cam}&time=${Date.now()}`; } }, 4000); }
  });
}

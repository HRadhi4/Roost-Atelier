// Renders: finished, realistic pictures and walk-throughs, made once on a computer while nothing else is going on.
//
// Each picture is traced several times, once for each source of light: the sky, the sun (high, and low at golden
// hour) and the lamps of each room, all at full strength. Light simply adds up, so these "light layers" can be mixed
// again later in any amount: the same render is shown by day, at sunset or at night, with exactly the lamps that are
// on in Home Assistant right now, without tracing anything again. A walk-through is many such pictures along a path
// through the home, played back as a smooth film.
import * as THREE from "three";
import { WebGLPathTracer, GradientEquirectTexture, DenoiseMaterial } from "three-gpu-pathtracer";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { photoScene, fitPictures } from "./photo.js";
import { ROOM_TYPES, panoSpot, inside } from "./model.js";
import { doorsFrom } from "./still.js";
import { stateOf } from "./devices.js";

// how long a render takes: samples per light layer, picture size, how far apart the walk-through's pictures are
export const QUALITY = {
  draft: { spp: 48, W: 1280, H: 800, wW: 854, wH: 480, step: 0.45, bounces: 4 },
  good: { spp: 128, W: 1600, H: 1000, wW: 1280, wH: 720, step: 0.32, bounces: 5 },
  best: { spp: 256, W: 1920, H: 1200, wW: 1280, wH: 720, step: 0.25, bounces: 6 },
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const indoor = (floor) => floor.rooms.filter((r) => !ROOM_TYPES[r.type]?.outdoor);

// ---------------------------------------------------------------- what to render
// still pictures: the whole floor from above, then each chosen room at eye level
export function stillShots(e, rooms, W, H) {
  const out = [];
  const add = (name, view, room) => {
    const p = e.pose(view, room, W / H, false);
    out.push({ name, view, room: room?.id || null, cam: { pos: p.pos.toArray(), target: p.target.toArray(), fov: p.fov } });
  };
  add("Whole home", "3d", null);
  for (const r of rooms) add(r.name || ROOM_TYPES[r.type]?.name || "Room", "walk", r);
  return out;
}

// a walk-through: from room to room through the doors, at eye height, looking where you walk
export function walkShots(e, rooms, step) {
  const floor = e.floor, ids = new Set(rooms.map((r) => r.id));
  // the order: always on to the nearest room not yet seen that a door leads to (or the nearest room at all)
  const centre = (r) => { const p = panoSpot(r, 1.55); return new THREE.Vector3(p[0], 1.55, p[2]); };
  const left = [...rooms], order = [left.shift()];
  while (left.length) {
    const cur = order[order.length - 1], via = doorsFrom(floor, cur).map((d) => d.room).filter((r) => left.includes(r));
    const pool = via.length ? via : left, c = centre(cur);
    const next = pool.reduce((a, b) => (centre(a).distanceTo(c) <= centre(b).distanceTo(c) ? a : b));
    order.push(next); left.splice(left.indexOf(next), 1);
  }
  // the route: room middle, then the door between the rooms (if there is one), then the next room's middle
  const pts = [centre(order[0])];
  for (let i = 1; i < order.length; i++) {
    const door = doorsFrom(floor, order[i - 1]).find((d) => d.room === order[i]);
    if (door) pts.push(new THREE.Vector3(door.at[0], 1.55, door.at[1]));
    pts.push(centre(order[i]));
  }
  if (pts.length < 2) { const c = pts[0]; pts.push(c.clone().add(new THREE.Vector3(1.2, 0, 0))); }
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5), len = curve.getLength(), n = Math.max(2, Math.round(len / step) + 1);
  const out = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), pos = curve.getPointAt(u), ahead = curve.getPointAt(Math.min(1, u + 1.4 / len));
    // at the very end it keeps looking the way it was going
    const dir = ahead.distanceTo(pos) > 0.05 ? ahead.sub(pos) : curve.getTangentAt(u);
    dir.y = 0; dir.normalize();
    const target = pos.clone().addScaledVector(dir, 2).setY(1.42);
    const room = floor.rooms.find((r) => inside([pos.x, pos.z], r.pts));
    out.push({ name: room?.name || "", view: "walk", room: room?.id || null, cam: { pos: pos.toArray(), target: target.toArray(), fov: 62 } });
  }
  return { shots: out, rooms: order.filter((r) => ids.has(r.id)).map((r) => r.id), length: len };
}

// ---------------------------------------------------------------- light layers
// every lamp in the home at full strength, with the room it is in (for the lamp layers)
function allLamps(e) {
  const out = [];
  for (const rec of e.devices.values()) {
    if (rec.kind !== "light" || !rec.lightPos) continue;
    const s = stateOf(rec, {}, false, null), col = new THREE.Color(s.color || "#ffd29a");
    const pr = { pendant: { down: 0.75 }, chandelier: { down: 0.35 }, spots: { cone: 0.55 }, flush: { down: 1 }, floor: { down: 0.45 } }[rec.look] || { down: 1 };
    const em = rec.emitters || [{ p: rec.lightPos.toArray(), dir: [0, -1, 0], w: 1, ...pr }];
    const room = e.floor.rooms.find((r) => inside([rec.lightPos.x, rec.lightPos.z], r.pts));
    for (const m of em) out.push({ id: rec.dv.id, entity: rec.dv.entity || null, room: room?.id || null, p: m.p, dir: m.dir || [0, -1, 0], cone: m.cone, down: m.down ?? 1, lm: (s.lm || 0) * (m.w ?? 1), color: col.clone() });
  }
  return out;
}
// the layers of one render. Stills: sky, high sun, low sun, then the lamps of each room that has any. A walk-through:
// sky, sun, and all lamps together (its pictures are many, so fewer layers)
export function layersFor(e, kind, shots) {
  const lamps = allLamps(e), L = [{ id: "sky", kind: "sky" }];
  const indoorSun = shots.some((s) => s.view === "walk");
  if (indoorSun) L.push({ id: "sun", kind: "sun", time: "noon" });
  if (kind === "stills" && indoorSun) L.push({ id: "golden", kind: "sun", time: "golden" });
  if (kind === "walk") { if (lamps.length) L.push({ id: "lamps", kind: "lamps", rooms: null, lights: [...new Set(lamps.map((l) => l.id))], entities: [...new Set(lamps.map((l) => l.entity).filter(Boolean))] }); }
  else {
    const rooms = [...new Set(lamps.map((l) => l.room))];
    for (const r of rooms) { const ls = lamps.filter((l) => l.room === r); L.push({ id: `lamps_${r || "x"}`, kind: "lamps", rooms: [r], lights: [...new Set(ls.map((l) => l.id))], entities: [...new Set(ls.map((l) => l.entity).filter(Boolean))] }); }
  }
  return { layers: L, lamps };
}

// the sun and sky at a given time of day (from the engine's own model of daylight), restoring the real time after
function daylight(e, time) {
  const prev = e.opts.forceTime; e.opts.forceTime = time; e.fitSun();
  const s = { ...e.skyNow, sunPos: e.sun.position.toArray(), sunTarget: e.sun.target.position.toArray(), sunColor: e.sun.color.toArray() };
  e.opts.forceTime = prev; e.fitSun();
  return s;
}

// ---------------------------------------------------------------- the file
// "RRN1", the length of a description, the description (JSON), then each picture as its own WebP image (picture by
// picture, layer by layer). Each layer is kept as light, not as colour: written on a log scale so a dim corner and the
// sun on the floor both keep their detail.
export function packRender(meta, blobs) {
  const head = new TextEncoder().encode(JSON.stringify(meta));
  const parts = [new TextEncoder().encode("RRN1"), u32(head.length), head, u32(blobs.length)];
  for (const b of blobs) parts.push(u32(b.size), b);
  return new Blob(parts, { type: "application/octet-stream" });
}
function u32(n) { const a = new Uint8Array(4); new DataView(a.buffer).setUint32(0, n, true); return a; }
export async function unpackRender(buf) {
  const u = new Uint8Array(buf), dv = new DataView(buf);
  if (String.fromCharCode(u[0], u[1], u[2], u[3]) !== "RRN1") throw new Error("Not a render");
  const hl = dv.getUint32(4, true), meta = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + hl)));
  let o = 8 + hl; const n = dv.getUint32(o, true); o += 4;
  const images = [];
  for (let i = 0; i < n; i++) { const l = dv.getUint32(o, true); o += 4; images.push(new Blob([u.subarray(o, o + l)], { type: "image/webp" })); o += l; }
  return { meta, images };
}

// what the page was doing last (shown when the graphics chip is lost, on the test page)
export const stage = (s) => { try { window.__atelierStage = s; } catch {} };
function weakChip(r) { try { const gl = r.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info"); return /intel|iris|uhd|swiftshader|llvmpipe|mali|adreno|powervr/i.test(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { return false; } }
// one drawn frame of the page (or a moment, where the page is not being drawn)
const frame = () => new Promise((r) => { const t = setTimeout(r, 50); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
// how this computer's graphics chip did last time: the piece size it managed, and how fast it traced overall
const PACE_KEY = "roost_atelier_render_pace2";
const readPace = () => { try { return JSON.parse(localStorage.getItem(PACE_KEY) || "{}") || {}; } catch { return {}; } };
function paceMemory(chip) { const m = readPace(); return m.chip === chip ? m.px : 0; }
function savePace(chip, px) { try { localStorage.setItem(PACE_KEY, JSON.stringify({ ...readPace(), chip, px })); } catch {} }
function saveRate(rate) { try { localStorage.setItem(PACE_KEY, JSON.stringify({ ...readPace(), rate })); } catch {} }
export function renderRate() { return readPace().rate || 0; }
// a layer that is all dark: one black pixel
let _empty = null;
async function emptyLayer() {
  if (!_empty) { const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, 1, 1); _empty = await new Promise((r) => c.toBlob(r, "image/webp", 1)); }
  return _empty;
}

// one finished layer (linear light, RGBA float, bottom row first) as a log-scaled WebP image
async function encodeLayer(px, W, H) {
  // the brightest light worth keeping: a little above the brightest 0.2% (a sun patch, a lamp's glow)
  const sample = []; for (let i = 0; i < px.length; i += 4 * 13) sample.push(Math.max(px[i], px[i + 1], px[i + 2]));
  sample.sort((a, b) => a - b);
  const X = Math.max(1e-6, (sample[Math.floor(sample.length * 0.998)] || 0) * 3, sample[sample.length - 1] * 0.25), s0 = X / 3000, k = 255 / Math.log1p(X / s0);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"), img = x.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) {
    const src = (H - 1 - y) * W * 4, dst = y * W * 4;
    for (let i = 0; i < W * 4; i += 4) {
      d[dst + i] = Math.min(255, Math.round(Math.log1p(Math.max(0, px[src + i]) / s0) * k));
      d[dst + i + 1] = Math.min(255, Math.round(Math.log1p(Math.max(0, px[src + i + 1]) / s0) * k));
      d[dst + i + 2] = Math.min(255, Math.round(Math.log1p(Math.max(0, px[src + i + 2]) / s0) * k));
      d[dst + i + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.94));
  return { blob, enc: [s0, X] };
}

// ---------------------------------------------------------------- the renderer
// job: { kind: "stills" | "walk", quality, rooms: [room ids], name }
// onUpdate({ f, shot, shots, layer, layers, elapsed, left, preview: canvas }) runs often; returns the finished file
export class RenderJob {
  constructor(engine, job, onUpdate) { this.e = engine; this.job = job; this.onUpdate = onUpdate || (() => {}); this.cancelled = false; }
  cancel() { this.cancelled = true; }
  async run() {
    if (this.job.style === "toon") return this.runToon();
    const e = this.e, job = this.job, Q = typeof job.quality === "object" ? job.quality : QUALITY[job.quality] || QUALITY.good;
    const rooms = indoor(e.floor).filter((r) => !job.rooms || job.rooms.includes(r.id));
    if (!rooms.length) throw new Error("No rooms to render");
    const walk = job.kind === "walk", W = walk ? Q.wW : Q.W, H = walk ? Q.wH : Q.H;
    const path = walk ? walkShots(e, rooms, Q.step) : null, shots = walk ? path.shots : stillShots(e, rooms, W, H);
    const { layers, lamps } = layersFor(e, job.kind, shots);
    await e.ensureSky();
    // the sky photo that lights the home (Home Assistant downloads it once): waited for, so no picture is traced
    // without its sky
    for (let k = 0; k < 100 && !e.photoSky(1)?.tex && e.plan?.settings?.hdr !== false; k++) await wait(200);
    // without one, an even sky of the right brightness
    const plainSky = new GradientEquirectTexture(64); plainSky.topColor.set("#bcd4ff"); plainSky.bottomColor.set("#e9e2d6"); plainSky.update();
    const day = daylight(e, "noon"), gold = daylight(e, "golden"), night = daylight(e, "night");
    // its own drawing surface, shown in the progress window as the picture fills in
    const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.outputColorSpace = THREE.SRGBColorSpace;
    const pt = new WebGLPathTracer(renderer);
    const gl = renderer.getContext(), dbg = gl.getExtension("WEBGL_debug_renderer_info"), chip = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const weak = /Intel|Iris|UHD|HD Graphics|Mali|Adreno|PowerVR|Apple GPU|SwiftShader|llvmpipe|Radeon\(TM\) Graphics|Vega \d+ Graphics/i.test(chip);
    // the picture is traced in small pieces, one at a time, each waited for before the next: the graphics chip is
    // never busy for long in one go (a chip that stalls is reset by the system, which blanks the whole page), and the
    // screen keeps drawing in between. The pieces start small and are resized to take about 30 ms each.
    const mem = paceMemory(chip);
    // A strong card works best on big pieces (every piece has a fixed cost, so thousands of tiny ones crawl); a
    // laptop's own chip needs small ones, or it stalls. "limit" is the longest one piece may keep the chip busy,
    // "aim" how long a batch of pieces should take, "least" the smallest a piece may get.
    const limit = weak ? 60 : 320, aim = weak ? 40 : 140, least = weak ? 576 : 16000;
    const maxTiles = Math.max(1, Math.min(Math.floor(Math.min(W, H) / 24), Math.floor(Math.sqrt((W * H) / least))));
    let tiles = Math.max(1, Math.min(maxTiles, Math.ceil(Math.sqrt((W * H) / (mem || (weak ? 12000 : 150000))))));
    pt.tiles.set(tiles, tiles); pt.renderScale = 1; pt.bounces = weak ? Math.min(4, Q.bounces) : Q.bounces; pt.transmissiveBounces = weak ? 2 : 4; pt.filterGlossyFactor = 0.35;
    // a batch of pieces is sent, then waited for on the chip
    let batch = 1, lastMs = 0, quick = 0; const seen = [];
    const tick = () => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
    const gpuWait = async () => {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
      const t = performance.now();
      while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) { await tick(); if (performance.now() - t > 20000) break; }
      gl.deleteSync(sync);
      return performance.now() - t;
    };
    const resize = (n) => { tiles = Math.max(1, Math.min(maxTiles, n)); pt.tiles.set(tiles, tiles); batch = 1; quick = 0; seen.length = 0; savePace(chip, Math.round((W * H) / (tiles * tiles))); };
    const pace = (ms) => {
      lastMs = ms;
      const per = ms / batch;
      // One slow reading says little: the page itself may have been busy, or the tracer was still warming up. Only
      // when the quickest of the last three is too slow is a piece really too much for the chip: smaller pieces.
      // (A piece that takes several times the limit is cut down at once, before the system resets the chip.)
      seen.push(per); if (seen.length > 3) seen.shift();
      const sure = Math.min(...seen);
      if (tiles < maxTiles && ((seen.length === 3 && sure > limit) || per > limit * 5)) { resize(Math.ceil(tiles * Math.min(1.6, Math.max(1.2, Math.sqrt(per / (limit / 2)))))); return; }
      // every piece comfortably quick, time after time: bigger pieces, which trace faster overall
      quick = per < limit / 4 ? quick + 1 : 0;
      if (quick >= 6 && tiles > 1) { resize(Math.floor(tiles / 1.4)); return; }
      batch = Math.max(1, Math.min(tiles * tiles, Math.round(batch * Math.min(2, Math.max(0.5, aim / Math.max(1, ms))))));
    };
    this.debug = () => ({ tiles, batch, ms: Math.round(lastMs), spp: pt.samples.toFixed(2), ex: ex.toPrecision(3), chip });
    pt.minSamples = 1; pt.renderDelay = 0; pt.fadeDuration = 0; pt.dynamicLowRes = false;
    pt._pathTracer.material.setDefine("RANDOM_TYPE", 0);
    const black = new GradientEquirectTexture(16); black.topColor.set(0); black.bottomColor.set(0); black.update();
    // the finished layer, smoothed (edges kept), as plain light numbers
    const clean = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const den = new FullScreenQuad(new DenoiseMaterial({ map: null, blending: THREE.NoBlending }));
    // what the picture looks like so far: the finished layers of this picture added up, plus the one being traced
    const acc = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false });
    const add = new FullScreenQuad(new THREE.MeshBasicMaterial({ map: null, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }));
    const show = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { a: { value: acc.texture }, b: { value: null }, wb: { value: 0 }, ex: { value: 1 } },
      vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: "uniform sampler2D a;uniform sampler2D b;uniform float wb;uniform float ex;varying vec2 vUv;\n#include <tonemapping_pars_fragment>\nvoid main(){vec3 c=texture2D(a,vUv).rgb+wb*texture2D(b,vUv).rgb;c=NeutralToneMapping(c*ex);gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);}",
      depthTest: false, depthWrite: false,
    }));
    const px = new Float32Array(W * H * 4);
    const blobs = [], enc = [], t0 = performance.now();
    // the exposure for the preview: a camera's, set from how bright the picture is
    let ex = 1; const meter = new Float32Array(4 * 16 * 10), meterRT = new THREE.WebGLRenderTarget(16, 10, { type: THREE.FloatType, depthBuffer: false });
    const meterQuad = new FullScreenQuad(new THREE.MeshBasicMaterial({ map: acc.texture, toneMapped: false }));
    // (until a picture's first layer is finished, the layer being traced is what is measured)
    const autoEx = (tex = acc.texture) => {
      meterQuad.material.map = tex;
      renderer.setRenderTarget(meterRT); meterQuad.render(renderer); renderer.readRenderTargetPixels(meterRT, 0, 0, 16, 10, meter); renderer.setRenderTarget(null);
      let s = 0, n = 0; for (let i = 0; i < meter.length; i += 4) { const l = 0.2126 * meter[i] + 0.7152 * meter[i + 1] + 0.0722 * meter[i + 2]; if (l > 0) { s += Math.log(l + 1e-6); n++; } }
      if (n) ex = Math.min(1e4, Math.max(1e-6, 0.2 / Math.exp(s / n)));
      // this chip could not read the light back: a camera's daylight exposure instead
      else if (ex === 1) ex = 0.2 / Math.max(1e-3, day.L * 0.35);
    };
    // every lamp's glowing parts (their own glow is put back afterwards)
    const glows = new Map();
    for (const rec of e.devices.values()) {
      if (rec.kind !== "light") continue;
      const list = []; rec.obj?.traverse((o) => { if (o.name === "glow" && o.material) list.push({ m: o.material, was: o.material.emissiveIntensity }); });
      for (const gw of rec.linkGlows || []) if (gw.material) list.push({ m: gw.material, was: gw.material.emissiveIntensity });
      glows.set(rec.dv.id, list);
    }
    const total = shots.length * layers.length;
    let doneUnits = 0, traced = 0, builtView = null, scene = null, sun = null, glowKey = null;
    const unclipped = (fn) => { const cp = renderer.clippingPlanes; renderer.clippingPlanes = []; try { return fn(); } finally { renderer.clippingPlanes = cp; } };
    // the live 3D view stops drawing meanwhile: the graphics chip is all the render's
    const wasVisible = e.visible; e.setVisible?.(false);
    try {
      for (let si = 0; si < shots.length; si++) {
        const shot = shots[si], cam = new THREE.PerspectiveCamera(shot.cam.fov, W / H, 0.05, 400);
        cam.position.fromArray(shot.cam.pos); cam.lookAt(new THREE.Vector3().fromArray(shot.cam.target)); cam.updateMatrixWorld();
        renderer.setRenderTarget(acc); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.setRenderTarget(null);
        // the home as seen from this spot: full walls and ceilings inside, walls cut low from above
        const prevView = e.view; e.view = shot.view; e._wallsOverride = shot.view === "3d" ? "cut" : "full"; e.applyWalls();
        e.scene.userData.baked = !!e.baked;
        // the home is prepared for tracing once per kind of view (the slow part, done on the computer, not the chip);
        // every light layer and every spot of a walk-through then reuses it, only the lights and the camera change
        if (builtView !== shot.view) {
          this.onUpdate({ f: doneUnits / total, shot: si, shots: shots.length, layer: 0, layers: layers.length, name: shot.name, elapsed: (performance.now() - t0) / 1000, left: null, preparing: true });
          await wait(60);
          scene = photoScene(e.scene, { sun: false, sceneLights: false, lamps });
          sun = new THREE.DirectionalLight(0xffffff, 0); scene.add(sun, sun.target);
          fitPictures(pt, scene, weak); unclipped(() => pt.setScene(scene, cam)); builtView = shot.view; glowKey = null;
          await wait(30);
        } else pt.setCamera(cam);
        for (let li = 0; li < layers.length; li++) {
          if (this.cancelled) throw new Error("cancelled");
          const L = layers[li];
          // a room's lamps too far from this spot to light it are not traced (an empty layer keeps the order)
          if (L.kind === "lamps" && shot.view === "walk" && !walk && !L.rooms.includes(shot.room) && !lamps.some((l) => L.lights.includes(l.id) && Math.hypot(l.p[0] - shot.cam.pos[0], l.p[2] - shot.cam.pos[2]) < 4.5)) {
            blobs.push(await emptyLayer()); enc.push([1, 1]); doneUnits++; continue;
          }
          // the glowing bulbs and shades: only those of this layer's lamps glow, at full strength
          const gk = L.kind === "lamps" ? L.id : "none";
          for (const [id, mats] of glows) for (const g of mats) g.m.emissiveIntensity = L.kind === "lamps" && L.lights.includes(id) ? 2.5 : 0;
          scene.traverse((o) => { if (o.isLight && o.userData.lampId != null) o.intensity = L.kind === "lamps" && L.lights.includes(o.userData.lampId) ? o.userData.I : 0; });
          sun.intensity = 0;
          scene.environment = black; scene.environmentIntensity = 0; scene.background = null;
          if (L.kind === "sky") {
            const real = e.photoSky(1), tex = real?.tex || e.skyTexture || plainSky, mean = real ? real.mean : tex === plainSky ? 0.8 : e.skyMean || 1;
            scene.environment = tex; scene.environmentIntensity = day.L / mean; scene.background = tex; scene.backgroundIntensity = day.L / mean;
          } else if (L.kind === "sun") {
            const d = L.time === "golden" ? gold : day;
            sun.color.fromArray(d.sunColor); sun.intensity = d.E * 0.5;
            sun.position.fromArray(d.sunPos); sun.target.position.fromArray(d.sunTarget); sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
          }
          // only this layer's own lights are looked at: the others would waste nearly every light sample
          scene.traverse((o) => { if (o.isSpotLight || o.isDirectionalLight) o.visible = o.intensity > 0; });
          pt.updateLights(); if (gk !== glowKey) { pt.updateMaterials(); glowKey = gk; } pt.updateEnvironment(); pt.reset();
          let lastT = performance.now();
          while (pt.samples < Q.spp) {
            if (this.cancelled) throw new Error("cancelled");
            // the tracer prepares itself on the graphics chip first; samples count only once it really traces
            if (pt.isCompiling) { await wait(40); continue; }
            unclipped(() => { for (let k = 0; k < batch && pt.samples < Q.spp; k++) pt.renderSample(); });
            // each batch is waited for on the chip before the next is sent; the page gets a moment now and then
            pace(await gpuWait());
            // let the page draw a frame now and then (waiting for the chip alone never gives it the chance)
            if (performance.now() - (this._breath || 0) > 80) { await frame(); this._breath = performance.now(); }
            if (performance.now() - lastT > 350) {
              lastT = performance.now();
              const f = (doneUnits + Math.min(1, pt.samples / Q.spp)) / total, el = (performance.now() - t0) / 1000;
              // the picture so far, shown in its daytime look with every lamp on
              if (si === 0 && li === 0) autoEx(pt._pathTracer.target.texture);
              renderer.setRenderTarget(null); const sm = show.material.uniforms; sm.b.value = pt._pathTracer.target.texture; sm.wb.value = L.kind === "sun" && L.time === "golden" ? 0 : 1; sm.ex.value = ex; show.render(renderer);
              this.onUpdate({ f, shot: si, shots: shots.length, layer: li, layers: layers.length, name: shot.name, elapsed: el, left: f > 0.02 ? (el / f) * (1 - f) : null, preview: canvas });
            }
          }
          // finished: smoothed, read back as light, added to the picture so far
          const m = den.material; m.map = pt._pathTracer.target.texture; m.sigma = 2.5; m.threshold = 0.08; m.kSigma = 1.0;
          renderer.setRenderTarget(clean); den.render(renderer);
          renderer.readRenderTargetPixels(clean, 0, 0, W, H, px);
          if (!(L.kind === "sun" && L.time === "golden")) { add.material.map = clean.texture; renderer.setRenderTarget(acc); add.render(renderer); }
          renderer.setRenderTarget(null);
          if (li === 0 || L.kind === "sun") autoEx();
          const out = await encodeLayer(px, W, H);
          blobs.push(out.blob); enc.push(out.enc);
          doneUnits++; traced++;
          // how fast this computer traces, remembered as soon as it is known, so the next estimate is its own
          if (performance.now() - t0 > 20000) saveRate((Q.spp * W * H * traced) / ((performance.now() - t0) / 1000));
        }
        e.view = prevView; e._wallsOverride = null; e.applyWalls(); e.fitSun();
      }
      const lights = Object.fromEntries(lamps.map((l) => [l.id, l.entity]));
      const meta = {
        v: 1, kind: job.kind, name: job.name || (walk ? "Walk-through" : "Pictures"), created: Date.now(), quality: job.quality, W, H,
        shots: shots.map((s) => ({ name: s.name, view: s.view, room: s.room, cam: s.cam })), layers, enc, lights,
        // the daylight each layer was traced with, so it can be turned into any other time of day
        light: { day: { E: day.E, L: day.L, sun: day.sun, sky: day.sky }, golden: { E: gold.E, L: gold.L, sun: gold.sun, sky: gold.sky }, night: { E: night.E, L: night.L, sun: night.sun, sky: night.sky } },
        fps: walk ? 4 : 0, seconds: Math.round((performance.now() - t0) / 1000),
      };
      return packRender(meta, blobs);
    } finally {
      for (const mats of glows.values()) for (const g of mats) g.m.emissiveIntensity = g.was;
      if (wasVisible) e.setVisible?.(true); e.request?.(true);
      pt.dispose(); den.dispose(); add.dispose(); show.dispose(); meterQuad.dispose(); clean.dispose(); acc.dispose(); meterRT.dispose(); black.dispose?.(); plainSky.dispose?.();
      renderer.dispose(); renderer.forceContextLoss?.();
    }
  }

  // ---------------------------------------------------------------- the soft style
  // Drawn the quick way, like the live 3D view (no traced light): clean and soft, ready in seconds. Each picture is kept as three finished looks: by day, at sunset and at night.
  async runToon() {
    const e = this.e, job = this.job, Q = typeof job.quality === "object" ? job.quality : QUALITY[job.quality] || QUALITY.good;
    const rooms = indoor(e.floor).filter((r) => !job.rooms || job.rooms.includes(r.id));
    if (!rooms.length) throw new Error("No rooms to render");
    const walk = job.kind === "walk", W = walk ? Q.wW : Q.W, H = walk ? Q.wH : Q.H;
    const shots = walk ? walkShots(e, rooms, Q.step * 0.8).shots : stillShots(e, rooms, W, H);
    const looks = [{ id: "day", kind: "look", time: "noon" }, { id: "golden", kind: "look", time: "golden" }, { id: "night", kind: "look", time: "night" }];
    await e.ensureSky();
    const r = e.renderer, cam = e.camera, t0 = performance.now();
    const was = { pos: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, view: e.view, ft: e.opts.forceTime, vis: e.visible, devs: e.devG.visible, tgt: e.controls?.target?.clone() };
    const blobs = [], enc = [], total = shots.length * looks.length;
    const shotCanvas = document.createElement("canvas"); shotCanvas.width = W; shotCanvas.height = H;
    const sx = shotCanvas.getContext("2d", { willReadFrequently: true });
    const grab = () => { sx.imageSmoothingEnabled = true; sx.imageSmoothingQuality = "high"; sx.clearRect(0, 0, W, H); sx.drawImage(r.domElement, 0, 0, W, H); };
    e.setVisible(false); e.busy = true;
    // the soft look is the live view's own clean light (as before the stored light is ready): the stored light is
    // set aside meanwhile and put back afterwards
    const hadBake = e.baked && e.bakeMgr.data, tm = r.toneMapping, ex0 = r.toneMappingExposure, glowCap = new Map();
    stage("soft:start");
    if (e.baked) { stage("soft:restoreLive"); e.bakeMgr.restoreLive(); e.rebaking = false; r.toneMapping = THREE.ACESFilmicToneMapping; for (const rec of e.devices.values()) e.lightIntensity?.(rec); }
    try {
      // drawn twice as big and shrunk smoothly, so edges come out clean
      // (not on a chip built into the processor: one big picture at a time is enough work for it)
      const k = weakChip(r) ? 1 : Math.max(1, Math.min(2, Math.floor((r.capabilities.maxTextureSize || 4096) / Math.max(W, H))));
      r.setPixelRatio(1); r.setSize(W * k, H * k, false); e.composer.setPixelRatio(1); e.composer.setSize(W * k, H * k);
      for (let si = 0; si < shots.length; si++) {
        const shot = shots[si];
        cam.fov = shot.cam.fov; cam.aspect = W / H; cam.position.fromArray(shot.cam.pos); cam.lookAt(new THREE.Vector3().fromArray(shot.cam.target)); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        e.view = shot.view; e._wallsOverride = shot.view === "3d" ? "cut" : "full"; e.applyWalls();
        for (let li = 0; li < looks.length; li++) {
          if (this.cancelled) throw new Error("cancelled");
          e.opts.forceTime = looks[li].time; e.fitSun(); e.updateDevices?.(false);
          if (e.baked) { for (let k = 0; k < 6; k++) e.bakeWeights(0.05); e.bakeMgr.mix(r); }
          r.shadowMap.needsUpdate = true;
          // glowing bulbs and shades kept to a soft glow (with the stored light they shine in real units, which would
          // flood this picture with glare)
          e.scene.traverse((o) => { const ms = o.isMesh && (Array.isArray(o.material) ? o.material : [o.material]); if (ms) for (const m of ms) if (m && m.emissiveIntensity > 2.5) { if (!glowCap.has(m)) glowCap.set(m, m.emissiveIntensity); m.emissiveIntensity = 2.5; } });
          stage(`soft:${si}/${li} draw`); e.composer.render(); stage(`soft:${si}/${li} grab`); grab();
          { const im = sx.getImageData(0, 0, W, H); grade(im.data, looks[li].id); sx.putImageData(im, 0, 0); }
          blobs.push(await new Promise((res) => shotCanvas.toBlob(res, "image/webp", 0.9))); enc.push([0, 0]);
          const done = si * looks.length + li + 1, el = (performance.now() - t0) / 1000;
          this.onUpdate({ f: done / total, shot: si, shots: shots.length, layer: li, layers: looks.length, name: shot.name, elapsed: el, left: (el / done) * (total - done), preview: shotCanvas });
          await frame();
        }
      }
      e.opts.forceTime = was.ft;
      const meta = {
        v: 1, style: "toon", kind: job.kind, name: job.name || (walk ? "Walk-through" : "Pictures"), created: Date.now(), quality: job.quality, W, H,
        shots: shots.map((s) => ({ name: s.name, view: s.view, room: s.room, cam: s.cam })), layers: looks, enc, lights: {}, light: null,
        fps: walk ? 5 : 0, seconds: Math.round((performance.now() - t0) / 1000),
      };
      return packRender(meta, blobs);
    } finally {
      e.opts.forceTime = was.ft; e.view = was.view; e._wallsOverride = null; e.applyWalls(); e.fitSun();
      cam.position.copy(was.pos); cam.quaternion.copy(was.q); cam.fov = was.fov; cam.updateProjectionMatrix();
      e.busy = false;
      for (const [m, v] of glowCap) m.emissiveIntensity = v;
      if (hadBake) { stage("soft:reapply"); r.toneMapping = tm; r.toneMappingExposure = ex0; e.bakeMgr.apply(e.bakeMgr.data); e.expo = 0; }
      stage("soft:done");
      e.resize(); if (was.vis) e.setVisible(true); e.request(true);
    }
  }
}

// the colour of the hour for the soft style. First the picture gets some life, like a photo edited for a magazine:
// deeper darks, a gentle S-curve and richer colour (the live view is drawn pale and bright, to be easy to read).
// Then the hour: warm and a little lower at sunset; at night deep blue and dark, except where the lamps shine.
function grade(px, look) {
  const night = look === "night", sunset = look === "golden";
  const tint = night ? [0.3, 0.36, 0.62] : sunset ? [1.05, 0.87, 0.72] : [1, 1, 1];
  // a lookup for the tone curve (the same for each colour)
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    let v = i / 255;
    v = Math.max(0, (v - 0.08) / 0.92);                       // the darkest grey becomes black
    v = Math.pow(v, 1.35);                                     // a little deeper overall (the view is drawn bright)
    v = v + 0.5 * v * (1 - v) * (2 * v - 1);        // a soft S: shadows down, highlights up
    curve[i] = Math.min(1, Math.max(0, v));
  }
  const sat = night ? 1.2 : 1.45, wb = look === "day" ? [1.015, 1, 0.97] : [1, 1, 1];
  for (let i = 0; i < px.length; i += 4) {
    let r = curve[px[i]], g = curve[px[i + 1]], b = curve[px[i + 2]];
    // richer colour: each channel pushed away from the grey of the same brightness
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = (y + (r - y) * sat) * wb[0]; g = (y + (g - y) * sat) * wb[1]; b = (y + (b - y) * sat) * wb[2];
    if (look !== "day") {
      const mx = Math.max(px[i], px[i + 1], px[i + 2]) / 255;
      const warm = night ? Math.min(1, Math.max(0, (mx - 0.82) / 0.15)) : 0, k = night ? 0.85 : 0.97;
      r *= k * (tint[0] + (1.0 - tint[0]) * warm); g *= k * (tint[1] + (0.85 - tint[1]) * warm); b *= k * (tint[2] + (0.6 - tint[2]) * warm);
    }
    px[i] = 255 * Math.min(1, Math.max(0, r)); px[i + 1] = 255 * Math.min(1, Math.max(0, g)); px[i + 2] = 255 * Math.min(1, Math.max(0, b));
  }
}

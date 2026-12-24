// Baked light: the home is lit once in the background (on the strongest device that opens it), the result
// is kept on the Home Assistant server, and from then on every lamp, window and the sun are mixed live.
// Switching, dimming or recolouring a lamp, opening a curtain or the sun moving never needs a new bake.
import * as THREE from "three";
import { prepare, bakeHash, BAKE_VERSION, LMW } from "./prepare.js";
import { encode, decode } from "./post.js";
export { decode };
import { pomPatch } from "../materials.js";

const MAXL = 64, TEXW = 2048, RAYS = 96, PASSES = 4;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// ---------------------------------------------------------------- the sun's path today
export function sunKeys(lat = 26, date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 0), N = Math.floor((date - start) / 864e5);
  const dec = (23.44 * Math.PI / 180) * Math.sin((2 * Math.PI * (284 + N)) / 365), phi = (lat * Math.PI) / 180, keys = [];
  for (let h = -90; h <= 90; h += 22.5) {
    const H = (h * Math.PI) / 180, se = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H), el = (Math.asin(se) * 180) / Math.PI;
    if (el < 3) continue;
    const az = ((Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) * 180) / Math.PI + 180 + 360) % 360;
    keys.push({ az: Math.round(az * 10) / 10, el: Math.round(el * 10) / 10 });
  }
  return keys;
}
export function sunDir(az, el, northDeg = 0) {
  const a = (az * Math.PI) / 180 + (northDeg * Math.PI) / 180, e = (el * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

// ---------------------------------------------------------------- shared shader pieces
const U = { bakeMix: { value: null }, bakeRoomTex: { value: null }, bakeTex: { value: null }, bakeW: { value: Array.from({ length: MAXL }, () => new THREE.Vector3()) }, bakeLayers: { value: 0 }, bakeRows: { value: 1 }, bakeWidth: { value: TEXW }, bakeRoomGain: { value: new Array(33).fill(1) }, bakeKind: { value: new Array(MAXL).fill(0) }, bakeLampCap: { value: 1e9 }, bakeFill: { value: new THREE.Vector3() }, bakeKnee: { value: new THREE.Vector2(1e8, 2e8) } };
let PATCHED_BEGIN = null;
function patchedBegin() {
  if (PATCHED_BEGIN) return PATCHED_BEGIN;
  let B = THREE.ShaderChunk.lights_fragment_begin;
  const call = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
  // lamps (point and spot): their light on surfaces comes from the bake; they only add their shine (reflections) live
  for (const key of ["NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )", "NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )"]) {
    const i0 = B.indexOf(key), i1 = B.indexOf(call, i0);
    if (i0 >= 0 && i1 >= 0) B = B.slice(0, i1) + `{ vec3 bakedKeep = reflectedLight.directDiffuse; ${call} reflectedLight.directDiffuse = bakedKeep; }` + B.slice(i1 + call.length);
  }
  PATCHED_BEGIN = B;
  return PATCHED_BEGIN;
}
// Mixing: every light point's stored layers (lamps, windows, sky, sun) are added up on the graphics chip
// into one light picture whenever something changes (a lamp, a curtain, the time of day). Surfaces then read
// one value from it, smoothly blended between neighbouring points.
let MIX = null;
function mixer() {
  if (MIX) return MIX;
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: U, depthTest: false, depthWrite: false,
    vertexShader: "void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
    fragmentShader: `precision highp float; precision highp sampler2DArray;
uniform sampler2DArray bakeTex; uniform sampler2D bakeRoomTex; uniform vec3 bakeW[${MAXL}]; uniform int bakeLayers; uniform float bakeRoomGain[33]; uniform float bakeKind[${MAXL}]; uniform float bakeLampCap; uniform vec3 bakeFill; uniform vec2 bakeKnee;
out vec4 outColor;
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy ); vec3 e = vec3( 0.0 ), lamp = vec3( 0.0 ), accent = vec3( 0.0 );
  for ( int l = 0; l < ${MAXL}; l ++ ) { if ( l >= bakeLayers ) break; if ( bakeW[ l ].x + bakeW[ l ].y + bakeW[ l ].z <= 0.0 ) continue; vec4 t = texelFetch( bakeTex, ivec3( p, l ), 0 ); if ( t.a > 0.0 ) { vec3 v = t.rgb * exp2( t.a * 255.0 - 136.0 ) * bakeW[ l ]; if ( bakeKind[ l ] > 1.5 ) accent += v; else if ( bakeKind[ l ] > 0.5 ) lamp += v; else e += v; } }
  // lamps add a soft pool and their colour, never a glare: their light is eased off as it gets strong
  float lumL = dot( lamp, vec3( 0.2126, 0.7152, 0.0722 ) ); lamp *= bakeLampCap / ( bakeLampCap + lumL );
  // focus lights stay focus lights: a much higher ceiling, so the painting really stands out
  float lumA = dot( accent, vec3( 0.2126, 0.7152, 0.0722 ) ), capA = bakeLampCap * 5.0; accent *= capA / ( capA + lumA );
  int room = int( texelFetch( bakeRoomTex, p, 0 ).r * 255.0 + 0.5 );
  vec3 sum = ( e + lamp + accent ) * bakeRoomGain[ room ] + bakeFill;
  // very bright places (a sunny window sill, the outside of the house) ease off towards white and keep their detail
  float lt = dot( sum, vec3( 0.2126, 0.7152, 0.0722 ) ); if ( lt > bakeKnee.x ) { float span = bakeKnee.y - bakeKnee.x; sum *= ( bakeKnee.x + span * ( 1.0 - exp( - ( lt - bakeKnee.x ) / span ) ) ) / lt; }
  outColor = vec4( sum, 1.0 );
}`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  MIX = { scene, cam: new THREE.Camera() };
  return MIX;
}
// Walking through the home, the camera is set for the room you stand in. A sunny room seen through a door from a dim one
// would burn out to white, though our eyes see both. So each room's light is brought most of the way to its own right
// brightness. want: the exposure that room needs; ex: the camera's now. The room you stand in stays as it is (1).
export const balance = (want, ex) => (want > 0 && ex > 0 ? Math.min(2.5, Math.max(0.05, (want / ex) ** 0.7)) : 1);
// keyed weakly: materials made for one rebuild are forgotten with it
const bakedCache = new WeakMap();
// a material whose textures changed (a real texture arrived): its baked copy follows
const ownCopies = new WeakMap();
export function refreshBaked(m) {
  for (const b of [bakedCache.get(m), ...(ownCopies.get(m) || [])]) {
    if (!b) continue;
    for (const k of ["map", "normalMap", "roughnessMap"]) b[k] = m[k];
    b.userData.pom = m.userData.pom;
    b.color?.copy(m.color); b.roughness = m.roughness; b.normalScale?.copy(m.normalScale); b.needsUpdate = true;
  }
}
// A room's reflection picture is taken from its middle. Seen from anywhere else, each reflected ray is followed to the
// wall, floor or ceiling it really meets, so a window shines in the floor exactly where it should.
export function roomReflection(sh, RF) {
  Object.assign(sh.uniforms, RF);
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRfW;").replace("#include <project_vertex>", "#include <project_vertex>\nvRfW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
  const fn = `varying vec3 vRfW; uniform vec3 rfMin; uniform vec3 rfMax; uniform vec3 rfPos;
vec3 rfFix( vec3 d ) { if ( rfMax.x > 9e3 ) return d; vec3 a = ( rfMax - vRfW ) / d, b = ( rfMin - vRfW ) / d, f = max( a, b ); float k = min( min( f.x, f.y ), f.z ); return vRfW + d * max( k, 0.0 ) - rfPos; }`;
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment, a = "reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );";
  if (!chunk.includes(a)) return;
  sh.fragmentShader = sh.fragmentShader.replace("#include <envmap_physical_pars_fragment>", fn + "\n" + chunk.replace(a, a + " reflectVec = rfFix( reflectVec );"));
}
function bakedMaterial(m, own) {
  if (!own && bakedCache.has(m)) return bakedCache.get(m);
  const b = m.clone(); b.userData.pom = m.userData.pom; // (a copy would turn the relief picture into plain data)
  if (own) { if (!ownCopies.has(m)) ownCopies.set(m, new Set()); ownCopies.get(m).add(b); }
  if (own) b.userData.room = { rfMin: { value: new THREE.Vector3(-1e4, -1e4, -1e4) }, rfMax: { value: new THREE.Vector3(1e4, 1e4, 1e4) }, rfPos: { value: new THREE.Vector3() } };
  const RF = b.userData.room;
  b.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    if (RF) roomReflection(sh, RF);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
attribute float bakeId; attribute vec2 lmUV; attribute vec4 bakeA; attribute vec4 bakeC; attribute vec4 bakeWA; attribute vec4 bakeWC;
vec3 bakeAt( float f, highp sampler2D m, int w ) { int b = int( f + 0.5 ); return texelFetch( m, ivec2( b % w, b / w ), 0 ).rgb; }
uniform highp sampler2D bakeMix; uniform int bakeWidth;
centroid varying vec3 vBaked; centroid varying vec2 vLm;`).replace("#include <begin_vertex>", `#include <begin_vertex>
  // big flat surfaces read their light per pixel from the fine light picture; everything else per corner
  if (lmUV.y >= 0.5) { vLm = lmUV; vBaked = vec3(0.0); }
  else if ( bakeWA.x > 0.0 ) { vLm = vec2(-1.0); vBaked = vec3(0.0); for ( int q = 0; q < 4; q ++ ) { if ( bakeWA[q] > 0.0 ) vBaked += bakeAt( bakeA[q], bakeMix, bakeWidth ) * bakeWA[q]; if ( bakeWC[q] > 0.0 ) vBaked += bakeAt( bakeC[q], bakeMix, bakeWidth ) * bakeWC[q]; } }
  else { vLm = vec2(-1.0); int bid = int(bakeId + 0.5); vBaked = texelFetch(bakeMix, ivec2(bid % bakeWidth, bid / bakeWidth), 0).rgb; }`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform highp sampler2D bakeMix; centroid varying vec3 vBaked; centroid varying vec2 vLm;")
      .replace("#include <lights_fragment_begin>", b.userData.noSun ? patchedBegin().replaceAll("( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )", "0") : patchedBegin())
      .replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\niblIrradiance = vLm.y >= 0.5 ? texture( bakeMix, vLm / vec2( textureSize( bakeMix, 0 ) ) ).rgb : vBaked;");
    pomPatch(sh, b);
  };
  b.customProgramCacheKey = () => `roost-baked${b.userData.pom ? "-pom" : ""}${b.userData.noSun ? "-nosun" : ""}${RF ? "-room" : ""}`;
  if (!own) { bakedCache.set(m, b); if (m.userData?.shared) b.userData.sharedBaked = true; }
  return b;
}

// ---------------------------------------------------------------- file format
// The stored light, made small for the trip to every screen ("RAB2"): per pixel one byte of
// brightness on a log scale (2^-22 … 2^8: within about 4% at worst, 1% on average) and two
// bytes of colour share (6 bits each). Kept as three separate planes so gzip finds the repeats.
// About a third of the old size; the screen turns it back into the same RGBE texture as before.
export { encode };

// ---------------------------------------------------------------- running the bake
function workerUrl() { return new URL(`./bake-worker.js?v=${__VERSION__}-${__BUILD__}`, import.meta.url); }
export async function runBake(prep, { sunDirs, onProgress, signal, metaFor }) {
  const { n, pos, nrm, alb, index, lights, windows, rep, vpos } = prep, L = lights.length + windows.length + 1 + sunDirs.length;
  const cores = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)), W = Math.max(1, Math.min(cores, Math.ceil(n / 4000)));
  const ranges = Array.from({ length: W }, (_, i) => [Math.floor((n * i) / W), Math.floor((n * (i + 1)) / W)]);
  const workers = ranges.map(() => new Worker(workerUrl(), { type: "module" }));
  const kill = () => workers.forEach((w) => w.terminate());
  signal?.addEventListener("abort", kill);
  const ask = (w, msg, want) => new Promise((res, rej) => {
    const on = (ev) => { if (ev.data.cmd === "error") { w.removeEventListener("message", on); rej(new Error(ev.data.error)); } else if (ev.data.cmd === want) { w.removeEventListener("message", on); res(ev.data); } };
    w.addEventListener("message", on); w.addEventListener("error", (e) => rej(new Error(e.message || "worker failed")), { once: true }); if (msg) w.postMessage(msg);
  });
  // smooth progress: direct light is the first 25%, tracing the bounces the next 45%, mixing the last 30%
  const prog = workers.map(() => [0, 0]);
  workers.forEach((w, i) => w.addEventListener("message", (ev) => { if (ev.data.cmd !== "progress") return; prog[i][ev.data.phase] = ev.data.f; const avg = (k) => prog.reduce((s, p) => s + p[k], 0) / W; onProgress?.(Math.min(0.69, 0.25 * avg(0) + 0.45 * avg(1))); }));
  const D = new Float32Array(n * L * 3);
  let done = 0; const step = (k) => { done += k; onProgress?.(Math.min(0.99, done)); };
  const bad = new Uint8Array(n);
  await Promise.all(workers.map(async (w, i) => {
    const traced = ask(w, null, "traced");
    const r = await ask(w, { cmd: "init", pos, nrm, alb, index, lights, windows, sunDirs, range: ranges[i], rays: RAYS, lmRays: 48, lmStart: prep.lmStart ?? n, rep, vpos, lmv: prep.lmv }, "direct");
    D.set(r.D, ranges[i][0] * L * 3);
    const t = await traced; bad.set(t.bad, ranges[i][0]);
  }));
  if (signal?.aborted) throw new Error("cancelled");
  done = 0.7; onProgress?.(0.7);
  // the rest is done by one more worker, which keeps the light: the page only hands it on
  const post = new Worker(workerUrl(), { type: "module" }); workers.push(post);
  const pp = { bad, n, pos, nrm, room: prep.room, valid: prep.valid, faces: prep.faces, lmStart: prep.lmStart, rooms: prep.rooms };
  await ask(post, { cmd: "post-init", prep: pp, L, soft: lights.length + windows.length + 1 }, "post-init");
  post.postMessage({ cmd: "post-D", D }, [D.buffer]);
  let { E } = await ask(post, null, "post-D");
  for (let p = 0; p < PASSES; p++) {
    if (signal?.aborted) throw new Error("cancelled");
    const G = new Float32Array(n * L * 3);
    await Promise.all(workers.slice(0, W).map(async (w, i) => { const r = await ask(w, { cmd: "pass", E }, "pass"); G.set(r.G, ranges[i][0] * L * 3); }));
    E = null;
    post.postMessage({ cmd: "post-G", G }, [G.buffer]); ({ E } = await ask(post, null, "post-G"));
    step(0.3 / PASSES);
  }
  E = null;
  const sOff = lights.length + windows.length + 1;
  const fin = await ask(post, { cmd: "post-final", sOff, bad, meta: metaFor(L) }, "post-final");
  kill();
  return { buf: fin.buf, data: { meta: fin.meta, bytes: fin.bytes }, L: fin.L, sOff };
}
const inside = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };
// ---------------------------------------------------------------- the manager on each engine
export class BakeManager {
  constructor(engine) { this.e = engine; this.state = "none"; this.U = U; this._own = new Map(); }
  key() { const e = this.e; return `${e.plan?.id || "local"}_${e.floorIndex || 0}`; }
  hashNow() {
    const e = this.e, d = new Date();
    return bakeHash(e.floor, { month: `${d.getFullYear()}-${d.getMonth()}`, lat: Math.round(e.location?.lat ?? 26), north: e.plan?.north || 0 });
  }
  // called after the home was (re)built
  async onBuilt() {
    const e = this.e; if (e.opts.bake === false) return;
    const hash = this.hashNow();
    this.live = null; this.prep = null;
    if (this.data && this.data.meta.hash === hash) return this.apply(this.data);
    clearTimeout(this._t); this.abort?.abort();
    const token = (this._token = Symbol());
    let stored = null;
    try { stored = await e.opts.store?.load(this.key()); } catch { /* offline */ }
    if (token !== this._token) return;
    const parsed = stored && decode(stored);
    if (parsed && parsed.meta.hash === hash && parsed.meta.version === BAKE_VERSION) { this.data = parsed; return this.apply(parsed); }
    if (e.opts.canBake === false) { this.setState("waiting"); return; }
    // wait until the home has stopped changing for a moment
    this.setState("queued");
    this._t = setTimeout(() => this.bake(hash, token), e.opts.editing ? 2500 : 800);
  }
  async bake(hash, token) {
    const e = this.e;
    try {
      this.abort = new AbortController();
      const prep = prepare(e), keys = sunKeys(e.location?.lat ?? 26, midMonth()), north = e.plan?.north || 0;
      this.setState("baking", 0);
      const t0 = performance.now();
      const layers = [...prep.lights.map((l) => ({ t: "light", id: l.id })), ...prep.windows.map((w) => ({ t: "window", id: w.id })), { t: "sky" }, ...keys.map((k) => ({ t: "sun", az: k.az, el: k.el })), ...keys.map((k) => ({ t: "sundir", az: k.az, el: k.el }))];
      const metaFor = (L) => ({ version: BAKE_VERSION, hash, n: prep.n, verts: prep.verts, L, layers, rooms: prep.rooms, seconds: Math.round((performance.now() - t0) / 100) / 10, at: new Date().toISOString() });
      const { buf, data } = await runBake(prep, { sunDirs: keys.map((k) => sunDir(k.az, k.el, north)), signal: this.abort.signal, onProgress: (p) => this.setState("baking", p), metaFor });
      if (token !== this._token) return;
      this.data = data;
      this.apply(this.data, prep);
      e.opts.store?.save(this.key(), buf).catch?.(() => {});
    } catch (err) {
      if (String(err?.message) !== "cancelled") { console.warn("Roost Atelier light bake:", err); this.setState("failed"); }
    }
  }
  setState(s, p) { this.state = s; this.e.emit("bake", { state: s, progress: p ?? (s === "ready" ? 1 : 0) }); }
  apply(parsed, prep) {
    try { window.__atelierStage = "bake apply"; } catch {}
    const e = this.e;
    prep ||= prepare(e);
    if (prep.n !== parsed.meta.n || (parsed.meta.verts && prep.verts !== parsed.meta.verts)) {
      // bake again here (never fetch the same file again in a loop)
      console.warn(`Roost Atelier: stored light doesn't match this home (${parsed.meta.n}/${prep.n}, ${parsed.meta.verts}/${prep.verts}), working it out again`);
      this.data = null;
      if (this.e.opts.canBake === false) { this.setState("waiting"); return; }
      clearTimeout(this._t); const token = (this._token = Symbol()); this.setState("queued");
      this._t = setTimeout(() => this.bake(this.hashNow(), token), 300);
      return;
    }
    this.prep = prep;
    const { meta, bytes } = parsed;
    if (this.tex?.image?.data !== bytes) {
      this.tex?.dispose();
      this.tex = new THREE.DataArrayTexture(bytes, meta.W, meta.R, meta.L);
      this.tex.format = THREE.RGBAFormat; this.tex.type = THREE.UnsignedByteType;
      this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true;
      // which room each light point is in (for each room's own brightness)
      const rb = new Uint8Array(meta.W * meta.R * 4); for (let k = 0; k < prep.n; k++) rb[k * 4] = prep.room[k] + 1;
      this.roomTex?.dispose(); this.roomTex = new THREE.DataTexture(rb, meta.W, meta.R, THREE.RGBAFormat, THREE.UnsignedByteType);
      this.roomTex.minFilter = this.roomTex.magFilter = THREE.NearestFilter; this.roomTex.generateMipmaps = false; this.roomTex.needsUpdate = true;
      this.mixRT?.dispose();
      this.mixRT = new THREE.WebGLRenderTarget(meta.W, meta.R, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false });
    }
    U.bakeTex.value = this.tex; U.bakeRoomTex.value = this.roomTex; U.bakeMix.value = this.mixRT.texture; U.bakeLayers.value = meta.L; U.bakeRows.value = meta.R; U.bakeWidth.value = meta.W;
    this.mixDirty = true;
    for (const r of prep.recv) {
      if (!r.mesh.userData.liveMaterial) r.mesh.userData.liveMaterial = r.mesh.material;
      const mats = r.mesh.userData.liveMaterial;
      // each room's floor gets its own material, so it can carry that room's own reflections
      const own = r.mesh.name === "floor" && !!r.mesh.userData.room;
      if (own) {
        // one material per room, reused every time the light is applied (it used to pile up)
        const key = `${r.mesh.userData.room}|${mats.uuid}`;
        let mm = this._own.get(key); if (!mm) { mm = bakedMaterial(mats, true); mm.userData.keep = true; this._own.set(key, mm); }
        mm._used = true; r.mesh.material = mm;
      } else if (inside(r.mesh, e.ceilings)) {
        // ceilings face down: the sun never reaches them straight (only by bouncing, which is stored)
        const one = (x) => { const key = `ceil|${x.uuid}`; let mm = this._own.get(key); if (!mm) { mm = bakedMaterial(x, true); mm.userData.noSun = true; mm.userData.keep = true; this._own.set(key, mm); } mm._used = true; return mm; };
        r.mesh.material = Array.isArray(mats) ? mats.map(one) : one(mats);
      } else r.mesh.material = Array.isArray(mats) ? mats.map((x) => bakedMaterial(x)) : bakedMaterial(mats, false);
    }
    for (const mm of this._shine?.values() || []) { mm.envMap = null; mm.dispose(); } this._shine?.clear();
    for (const [k, mm] of this._own) { if (!mm._used) { mm.envMap = null; mm.dispose(); this._own.delete(k); } else mm._used = false; }
    this.layerIndex = meta.layers;
    this.active = true; e.baked = true;
    e.applySkins?.();
    e.onBaked?.();
    this.setState("ready");
  }
  // the brightness of every room: what was set by hand, times the balance between rooms while walking
  applyGain() { for (let i = 0; i < 33; i++) U.bakeRoomGain.value[i] = (this._gain?.[i] ?? 1) * (this.bal?.[i] ?? 1); }
  // bal: one number for each room (place 0 is "no room"), or null for no balance
  setBalance(bal) {
    if (String(bal) === String(this.bal)) return false;
    this.bal = bal; this.applyGain(); this._mixSig = null; this.mixDirty = true; return true;
  }
  // how strongly each layer shines right now (light states, sky, sun, curtains, weather)
  update(w) {
    if (!this.active) return;
    const meta = this.data.meta, out = U.bakeW.value, L = meta.L, row = w.room >= 0 ? (w.room + 1) * L : 0;
    // from above the camera is set for the rooms inside, not for the sunlit outside walls
    let mean = meta.stats.mean;
    if (!row && w.inside?.length) { mean = mean.slice(0, L); for (let l = 0; l < L; l++) { let v = 0; for (const r of w.inside) v += meta.stats.mean[(r + 1) * L + l] || 0; mean[l] = v / w.inside.length; } }
    const K = meta.layers.filter((l) => l.t === "sun").length, sunStart = L - 2 * K, dirStart = L - K;
    let Eexp = 0, Ebase = 0; const nR = meta.rooms.length, base = (this.roomBase = new Float32Array(nR));
    // the daylight of every room, for the balance between them while walking
    const each = (v, l) => { if (v && !w.cut) for (let q = 0; q < nR; q++) base[q] += v * (meta.stats.mean[(q + 1) * L + l] || 0); };
    meta.layers.forEach((ly, l) => {
      let c = [0, 0, 0], meter = 1;
      if (ly.t === "light") c = w.lights[ly.id] || c;
      else if (ly.t === "window") c = w.sky.map((v) => v * (w.windows[ly.id] ?? 1));
      else if (ly.t === "sky") c = w.sky;
      else if (ly.t === "sun" || ly.t === "sundir") {
        const k = w.sunKeyW?.[ly.t === "sun" ? l - sunStart : l - dirStart] || 0;
        // direct sun from the bake only in the overview; in walk-through it is drawn live
        const on = ly.t === "sun" || w.cut;
        c = on ? w.sun.map((v) => v * k * w.curtainAvg) : c;
        // like an interior photographer: expose for the room, let the sun patches glow
        if (ly.t === "sundir") meter = 0;
      }
      out[l].set(c[0], c[1], c[2]);
      const add = meter * lum(c[0], c[1], c[2]) * (mean[row + l] ?? mean[l] ?? 0); Eexp += add; if (ly.t !== "light") { Ebase += add; each(meter * lum(c[0], c[1], c[2]), l); }
      // in walk-through the live sun still lights the room: count it when setting the exposure
      if (ly.t === "sundir" && !w.cut && meter) { const add = meter * lum(...w.sun) * (w.sunKeyW?.[l - dirStart] || 0) * w.curtainAvg * (mean[row + l] ?? mean[l] ?? 0); Eexp += add; Ebase += add; }
    });
    this._gain = w.roomGain; this.applyGain();
    this.Eavg = Eexp; this.Ebase = Ebase;
    meta.layers.forEach((ly, l) => (U.bakeKind.value[l] = ly.t === "light" ? (w.accents?.has(ly.id) ? 2 : 1) : 0));
    // mix again only when a weight really changed
    const sig = out.slice(0, L).map((v) => `${v.x.toPrecision(4)},${v.y.toPrecision(4)},${v.z.toPrecision(4)}`).join("|") + `|${U.bakeLampCap.value}|${U.bakeFill.value.x.toPrecision(4)}|${U.bakeRoomGain.value.join(",")}|${U.bakeKind.value.slice(0, L).join("")}`;
    if (sig !== this._mixSig) { this._mixSig = sig; this.mixDirty = true; }
  }
  // the light picture for this moment (called just before drawing)
  mix(renderer) {
    if (!this.active || !this.mixDirty || !this.mixRT) return;
    try { window.__atelierStage = "bake mix"; } catch {}
    this.mixDirty = false;
    const m = mixer(), prev = renderer.getRenderTarget(), cp = renderer.clippingPlanes, ac = renderer.autoClear;
    renderer.clippingPlanes = []; renderer.autoClear = true; renderer.setRenderTarget(this.mixRT); renderer.render(m.scene, m.cam);
    renderer.setRenderTarget(prev); renderer.clippingPlanes = cp; renderer.autoClear = ac;
  }
  sunKeyWeights(az, el) {
    const keys = this.data?.meta.layers.filter((l) => l.t === "sun") || [];
    if (el <= 0 || !keys.length) return keys.map(() => 0);
    const ang = keys.map((k) => { const a = sunDir(k.az, k.el), b = sunDir(az, el); return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))); });
    const order = ang.map((a, i) => [a, i]).sort((x, y) => x[0] - y[0]), wts = keys.map(() => 0);
    const [a0, i0] = order[0], [a1, i1] = order[1] || order[0];
    if (i0 === i1 || a0 + a1 < 1e-6) wts[i0] = 1; else { wts[i0] = a1 / (a0 + a1); wts[i1] = a0 / (a0 + a1); }
    return wts;
  }
  // a real (scanned) model standing in for a simple piece: each of its points takes the stored light of the
  // nearest point of the simple piece underneath, which is what the bake measured
  // A real piece takes its light from the simple piece it stands in for. Its shape differs (cushions, gaps, legs),
  // so each point looks round itself for simple-piece points facing the same way and takes the best lit of them:
  // a point never picks up the dark of a crevice or of the inside of the simple shape.
  applySkin(skin, proxy) {
    const pts = [], nrm = [], ids = [], rooms = [], v = new THREE.Vector3(), nv = new THREE.Vector3(), nm = new THREE.Matrix3();
    proxy.updateMatrixWorld(true);
    proxy.traverse((m) => {
      if (!m.isMesh || m.userData.skin || !m.geometry.attributes.bakeId) return;
      const P = m.geometry.attributes.position, N = m.geometry.attributes.normal, B = m.geometry.attributes.bakeId, R = m.geometry.attributes.bakeRoom;
      nm.getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); pts.push(v.x, v.y, v.z);
        if (N) { nv.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nrm.push(nv.x, nv.y, nv.z); } else nrm.push(0, 1, 0);
        ids.push(B.getX(i)); rooms.push(R ? R.getX(i) : 0);
      }
    });
    if (!ids.length) return false;
    // how much light each stored point gets in all (every layer added up)
    const meta = this.data?.meta, by = this.data?.bytes, WR = meta ? meta.W * meta.R : 0, lit = new Map();
    const bright = (id) => {
      if (!by) return 1; if (lit.has(id)) return lit.get(id);
      let t = 0; for (let l = 0; l < meta.L; l++) { const q = (l * WR + id) * 4; if (by[q + 3]) t += Math.max(by[q], by[q + 1], by[q + 2]) * 2 ** (by[q + 3] - 136); }
      lit.set(id, t); return t;
    };
    const C = 0.12, key = (x, y, z) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`, grid = new Map();
    for (let i = 0; i < ids.length; i++) { const k = key(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
    const pick = (x, y, z, nx, ny, nz) => {
      const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C);
      let best = -1, bs = -1, near = -1, nd = Infinity;
      for (let r = 0; r < 12; r++) {
        for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) {
          if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue;
          const lst = grid.get(`${cx + a},${cy + b},${cz + c}`); if (!lst) continue;
          for (const i of lst) {
            const d = Math.sqrt((pts[i * 3] - x) ** 2 + (pts[i * 3 + 1] - y) ** 2 + (pts[i * 3 + 2] - z) ** 2);
            if (d < nd) { nd = d; near = i; }
            const dot = nrm[i * 3] * nx + nrm[i * 3 + 1] * ny + nrm[i * 3 + 2] * nz; if (dot < 0.25 || d > 0.3) continue;
            const sc = bright(ids[i]) * dot * (1 - d / 0.35);
            if (sc > bs) { bs = sc; best = i; }
          }
        }
        // once a close point is found, look one ring further for a better lit one facing the same way, then stop
        if (near >= 0 && r >= 2) break;
      }
      return best >= 0 ? best : Math.max(0, near);
    };
    // the light of the eight best points round about, blended: no hard patches where one point ends and the next begins
    const blend = (x, y, z, nx, ny, nz) => {
      const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C), cell = new Map(); let top = 0;
      for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let c = -4; c <= 4; c++) {
        const lst = grid.get(`${cx + a},${cy + b},${cz + c}`); if (!lst) continue;
        for (const i of lst) {
          const d2 = (pts[i * 3] - x) ** 2 + (pts[i * 3 + 1] - y) ** 2 + (pts[i * 3 + 2] - z) ** 2; if (d2 > 0.25) continue;
          const dot = nrm[i * 3] * nx + nrm[i * 3 + 1] * ny + nrm[i * 3 + 2] * nz; if (dot < 0.1) continue;
          const l = bright(ids[i]), w = dot * dot * Math.exp(-d2 / 0.05); if (l > top) top = l;
          const k = `${Math.round(pts[i * 3] / 0.15)},${Math.round(pts[i * 3 + 1] / 0.15)},${Math.round(pts[i * 3 + 2] / 0.15)}`, h = cell.get(k); if (!h || w > h[1]) cell.set(k, [i, w, l]);
        }
      }
      const all = [...cell.values()].filter((q) => q[2] > top * 0.3).map((q) => [q[0], q[1]]).sort((p, q) => q[1] - p[1]).slice(0, 8);
      const s = all.reduce((t, q) => t + q[1], 0); return s > 1e-6 ? all.map(([i, w]) => [ids[i], w / s]) : null;
    };
    skin.updateMatrixWorld(true);
    skin.traverse((o) => {
      if (!o.isMesh) return;
      const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, bid = new Float32Array(P.count), brm = new Float32Array(P.count), X = [0, 1, 2, 3].map(() => new Float32Array(P.count * 4));
      nm.getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        if (N) nv.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); else nv.set(0, 1, 0);
        const j = pick(v.x, v.y, v.z, nv.x, nv.y, nv.z); bid[i] = ids[j]; brm[i] = rooms[j];
        blend(v.x, v.y, v.z, nv.x, nv.y, nv.z)?.forEach(([id, w], q) => { X[q < 4 ? 0 : 1][i * 4 + (q % 4)] = id; X[q < 4 ? 2 : 3][i * 4 + (q % 4)] = w; });
      }
      ["bakeA", "bakeC", "bakeWA", "bakeWC"].forEach((k, q) => o.geometry.setAttribute(k, new THREE.BufferAttribute(X[q], 4))); o.geometry.setAttribute("bakeId", new THREE.BufferAttribute(bid, 1)); o.geometry.setAttribute("bakeRoom", new THREE.BufferAttribute(brm, 1));
      if (!o.userData.liveMaterial) o.userData.liveMaterial = o.material;
      const mats = o.userData.liveMaterial; o.material = Array.isArray(mats) ? mats.map((x) => bakedMaterial(x)) : bakedMaterial(mats, false);
    });
    return true;
  }
  // a shiny material's own copy for one room, so it can carry that room's reflection
  shine(room, live) { const k = `${room}|${live.uuid}`; let m = (this._shine ||= new Map()).get(k); if (!m) { m = bakedMaterial(live, true); m.userData.keep = true; this._shine.set(k, m); } return m; }
  restoreLive() {
    this.e.roomEnv?.(false);
    for (const r of this.prep?.recv || []) if (r.mesh.userData.liveMaterial) r.mesh.material = r.mesh.userData.liveMaterial;
    this.e.items?.traverse((o) => { if (o.isMesh && o.userData.skin && o.userData.liveMaterial) o.material = o.userData.liveMaterial; });
    this.active = false; this.e.baked = false;
  }
  dispose() {
    for (const mm of this._own.values()) { mm.envMap = null; mm.dispose(); } this._own.clear(); this.tex?.dispose(); this.abort?.abort(); clearTimeout(this._t); this.tex?.dispose(); }
}
function midMonth() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 15); }

// Photo mode: when you stop touching the home, light is traced bounce by bounce until the picture
// looks like a studio render. Any touch drops back to the live view straight away.
import * as THREE from "three";
import { WebGLPathTracer, GradientEquirectTexture, DenoiseMaterial } from "three-gpu-pathtracer";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { denoise, aiAvailable } from "./ai/denoise.js";

// The tracer mixes up colours on objects made of several materials, so it gets its own copy of the
// home where every surface is a separate object with one material.
// a lamp that shines all round, as two soft half-lights (up and down): the tracer gives soft shadows only to spot lights
function softPoint(out, color, I, p, radius, id) {
  for (const up of [1, -1]) {
    const l = new THREE.SpotLight(color, I, 0, Math.PI / 2 - 0.001, 0.02, 2); l.radius = radius;
    if (id != null) { l.userData.lampId = id; l.userData.I = I; }
    l.position.set(p[0], p[1], p[2]); l.target.position.set(p[0], p[1] + up, p[2]);
    out.add(l.target); l.target.updateMatrixWorld(); out.add(l); l.updateMatrixWorld();
  }
}
// a chip built into the processor (or a phone's): it shares the computer's memory and has far less of it to give
export const weakChip = (gl) => { try { const d = gl.getExtension("WEBGL_debug_renderer_info"); return /Intel|Iris|UHD|HD Graphics|Mali|Adreno|PowerVR|Apple GPU|SwiftShader|llvmpipe|Radeon\(TM\) Graphics|Vega \d+ Graphics/i.test(String(gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER))); } catch { return true; } };
// The tracer keeps every material picture (wood, fabric, plaster) at one size, all at once. A furnished home has well
// over a hundred, and at full size a small chip has no room for them: every surface then turns black, or the chip gives
// up. So the size follows how many there are and how much room the chip has.
export function pictureSize(count, weak) { const room = (weak ? 180 : 700) * 1048576; let z = 1024; while (z > 128 && count * z * z * 4 > room) z /= 2; return z; }
export function fitPictures(pt, scene, weak) {
  const set = new Set(); scene.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) for (const k in m) if (m[k]?.isTexture && k !== "envMap" && k !== "lightMap" && k !== "aoMap") set.add(m[k].source?.uuid || m[k].uuid); });
  const z = pictureSize(set.size, weak); pt.textureSize.set(z, z); return z;
}
// The tracer looks at one light at a time, picked blindly. With a hundred small lights (an LED strip is dozens) and one
// sun it hardly ever looks at the sun, and the photo stays full of specks. So neighbouring lights of the same lamp are
// joined into one softer light, and the sun takes as many places as it deserves.
export function balanceLights(out, { cap = 24, outside = false } = {}) {
  let L = []; out.traverse((o) => { if (o.isSpotLight && o.intensity > 0) L.push(o); });
  const near = (a, b, d) => a.userData.lampId === b.userData.lampId && a.userData.lampId != null && Math.abs(a.angle - b.angle) < 0.01 && a.position.distanceTo(b.position) < d && a.target.position.clone().sub(a.position).normalize().dot(b.target.position.clone().sub(b.position).normalize()) > 0.95;
  for (let d = 0.6; L.length > cap && d < 2.6; d *= 1.35) {
    const keep = [];
    for (const l of L) {
      const m = keep.find((k) => near(k, l, d)); if (!m) { keep.push(l); continue; }
      const sum = m.intensity + l.intensity, w = l.intensity / sum, dir = m.target.position.clone().sub(m.position), gap = m.position.distanceTo(l.position);
      m.position.lerp(l.position, w); m.color.lerp(l.color, w); m.intensity = sum; m.radius = Math.min(0.3, Math.max(m.radius || 0, l.radius || 0, gap * 0.45));
      m.target.position.copy(m.position).add(dir); m.target.updateMatrixWorld(); m.updateMatrixWorld(); out.remove(l.target); out.remove(l);
    }
    L = keep;
  }
  const sun = []; out.traverse((o) => { if (o.isDirectionalLight && o.intensity > 0) sun.push(o); });
  const n = Math.max(1, Math.min(24, Math.ceil(outside ? L.length : L.length / 3)));
  for (const s of sun) { s.intensity /= n; for (let i = 1; i < n; i++) { const c = s.clone(false); c.matrixAutoUpdate = false; c.matrix.copy(s.matrix); c.matrixWorld.copy(s.matrixWorld); c.position.copy(s.position); c.target = s.target; out.add(c); } }
  return { lamps: L.length, sun: n };
}
const expanded = new WeakMap();
function expand(o) {
  if (expanded.has(o)) return expanded.get(o);
  const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g.attributes.position, N = g.attributes.normal, n = o.count, pos = new Float32Array(n * P.count * 3), nor = new Float32Array(n * P.count * 3), M = new THREE.Matrix4(), v = new THREE.Vector3(), c = new THREE.Color(), sum = new THREE.Color(0, 0, 0), nm = new THREE.Matrix3(); let k = 0;
  for (let i = 0; i < n; i++) { o.getMatrixAt(i, M); nm.getNormalMatrix(M); if (o.instanceColor) { o.getColorAt(i, c); sum.r += c.r / n; sum.g += c.g / n; sum.b += c.b / n; } for (let j = 0; j < P.count; j++, k += 3) { v.fromBufferAttribute(P, j).applyMatrix4(M).toArray(pos, k); v.fromBufferAttribute(N, j).applyMatrix3(nm).normalize().toArray(nor, k); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * P.count * 2), 2));
  const r = { geo, mat: new THREE.MeshStandardMaterial({ color: o.instanceColor ? sum : o.material.color, roughness: 0.85, side: THREE.DoubleSide }) }; expanded.set(o, r); return r;
}
export function photoScene(src, { sun = true, lampCap = 0, lamps = null, sceneLights = true, balance = null } = {}) {
  const out = new THREE.Scene();
  src.updateMatrixWorld(true);
  src.traverseVisible((o) => {
    if (o.isPoints || o.isLine || o.isSprite) return;
    // many copies of one shape (grass, leaves): written out once as plain triangles
    if (o.isInstancedMesh) { const one = expand(o); if (one) { const m = new THREE.Mesh(one.geo, one.mat); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); m.matrixWorld.copy(o.matrixWorld); out.add(m); } return; }
    if (o.isMesh) {
      if (o.material?.isShadowMaterial || o.userData.sunBlock) return;
      const add = (geo, mat) => { if (!mat || mat.visible === false) return; const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); m.matrixWorld.copy(o.matrixWorld); out.add(m); };
      if (Array.isArray(o.material)) {
        const g = o.geometry;
        for (const grp of g.groups) {
          const part = new THREE.BufferGeometry();
          for (const [k, a] of Object.entries(g.attributes)) part.setAttribute(k, a);
          if (g.index) part.setIndex(Array.from(g.index.array.slice(grp.start, grp.start + grp.count)));
          else { part.setDrawRange(grp.start, grp.count); }
          add(part, o.material[grp.materialIndex]);
        }
      } else add(o.geometry, o.material);
    } else if (sceneLights && o.isLight && !o.isAmbientLight && !o.isHemisphereLight && o.intensity > 0 && (sun || !o.isDirectionalLight) && !(lamps && o.userData.lamp)) {
      const l = o.clone(false);
      // with baked light the live lamps only carry half their light (their shine); photos need all of it
      if (o.isPointLight && src.userData.baked) l.intensity *= 2;
      // the same white balance as the live view: warm lamps look warm, not orange
      if (o.isPointLight) { const c = l.color, lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, k = 0.55; c.setRGB(c.r + (lum - c.r) * k, c.g + (lum - c.g) * k, c.b + (lum - c.b) * k); } l.matrixAutoUpdate = false; l.matrix.copy(o.matrixWorld); l.matrixWorld.copy(o.matrixWorld);
      l.position.setFromMatrixPosition(o.matrixWorld);
      if (o.target) { l.target = new THREE.Object3D(); l.target.position.setFromMatrixPosition(o.target.matrixWorld); out.add(l.target); l.target.updateMatrixWorld(); }
      if (l.isPointLight && !l.distance) { softPoint(out, l.color, l.intensity, l.position.toArray(), 0.05); return; }
      if (l.isSpotLight) l.radius = l.radius || 0.05;
      out.add(l);
    }
  });
  // lamps from their exact emitters: spots as spot lights, the rest as soft lights facing their way
  if (lamps) for (const L of lamps) {
    const c = L.color.clone(), lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, k = 0.55; c.setRGB(c.r + (lum - c.r) * k, c.g + (lum - c.g) * k, c.b + (lum - c.b) * k);
    let l, I;
    // every lamp gives light from a small glowing area (a bulb, a shade), not a single point, so its shadows are soft
    if (L.cone) { I = L.lm / (2 * Math.PI * (1 - Math.cos(L.cone))); l = new THREE.SpotLight(c, I, 0, Math.min(1.4, L.cone * 1.15), 0.5, 2); l.radius = 0.035; }
    else if (L.down >= 0.7) { I = L.lm / Math.PI; l = new THREE.SpotLight(c, I, 0, 1.5, 1, 2); l.radius = 0.07; }
    else { I = L.lm / (4 * Math.PI); if (lampCap > 0) I *= lampCap / (lampCap + I / 1.44); softPoint(out, c, I, L.p, 0.06, L.id); continue; }
    if (lampCap > 0) l.intensity *= lampCap / (lampCap + I / 1.44);
    l.position.set(...L.p); l.updateMatrixWorld();
    l.userData.lampId = L.id; l.userData.I = l.intensity;
    if (l.isSpotLight) { l.target.position.set(L.p[0] + L.dir[0], L.p[1] + L.dir[1], L.p[2] + L.dir[2]); out.add(l.target); l.target.updateMatrixWorld(); }
    out.add(l);
  }
  if (balance) balanceLights(out, balance);
  return out;
}

export class PhotoMode {
  constructor(engine) {
    this.e = engine;
    const pt = new WebGLPathTracer(engine.renderer);
    pt.tiles.set(engine.quality === "high" ? 2 : 3, engine.quality === "high" ? 2 : 3);
    pt.renderScale = engine.quality === "high" ? 1 : 0.75;
    pt.bounces = engine.quality === "high" ? 6 : 4;
    pt.transmissiveBounces = 4;
    pt.filterGlossyFactor = 0.5;
    pt.minSamples = 3; pt.renderDelay = 0; pt.fadeDuration = 600;
    pt.dynamicLowRes = false;
    pt.rasterizeSceneCallback = () => engine.composer.render();
    // plain random sampling: the default pattern leaves a maze-like grain on some GPUs
    pt._pathTracer.material.setDefine("RANDOM_TYPE", 0);
    // a denoiser smooths the grain while keeping edges sharp, softer as the photo fills in
    const premult = engine.renderer.getContextAttributes()?.premultipliedAlpha;
    this.denoise = new FullScreenQuad(engine.grade.on(new DenoiseMaterial({ map: null, blending: THREE.NoBlending, premultipliedAlpha: premult })));
    pt.renderToCanvasCallback = (target, renderer, quad) => {
      const m = this.denoise.material, k = Math.min(1, pt.samples / 120);
      m.map = target.texture; m.opacity = quad.material.opacity; m.blending = quad.material.blending; m.transparent = quad.material.opacity < 1;
      m.sigma = 5 - 1.5 * k; m.threshold = 0.3 - 0.15 * k; m.kSigma = 1.2;
      const ac = renderer.autoClear; renderer.autoClear = false; this.denoise.render(renderer); renderer.autoClear = ac;
    };
    this.pt = pt; this.weak = weakChip(engine.renderer.getContext()); this.active = false; this.version = -1;
    this.max = { low: 120, medium: 260, high: 600 }[engine.quality];
    // with a WebGPU graphics chip, the local AI cleans the photo after far fewer light samples
    this.aiAt = { low: 24, medium: 48, high: 96 }[engine.quality];
    aiAvailable().then((ok) => (this.ai = ok));
    this.view = new FullScreenQuad(engine.grade.onPicture(new THREE.MeshBasicMaterial({ map: null })));
  }
  start() {
    const e = this.e;
    // the tracer needs a plain sky picture for its light from outside
    if (!this.sky) { this.sky = new GradientEquirectTexture(64); }
    const day = e.isDay;
    this.sky.topColor.set(day ? "#cfe0ff" : "#1a2050"); this.sky.bottomColor.set(day ? "#f2ebe0" : "#0b0d17"); this.sky.update();
    // rebuilt every time: lights, curtains and doors may have moved since the last photo
    e.scene.userData.baked = !!e.baked;
    this.scene = photoScene(e.scene, { lampCap: e.baked ? e.bakeMgr.U.bakeLampCap.value : 0, lamps: e.photoLamps(), balance: { outside: e.view !== "walk", cap: this.weak ? 16 : 24 } });
    fitPictures(this.pt, this.scene, this.weak);
    this.cleaned?.dispose(); this.cleaned = null; this.cleaning = false;
    // "Real sky" lights the photo too (it is never shown here: the sky itself is only seen in the saved photos)
    const real = e.photoSky?.(e.renderer.toneMappingExposure);
    this.scene.environment = real?.tex || e.skyTexture || this.sky;
    // baked: the sky picture is scaled to the real sky brightness (cd/m²) so photo and live view agree
    const mean = real ? real.mean : e.skyMean || 1;
    this.scene.environmentIntensity = e.baked && (real || e.skyTexture) ? (e.skyNow?.L || 1) / mean : real || e.skyTexture ? { day: 1, sunset: 1.2, night: 2 }[e.skyKind] * (real ? (e.skyMean || 1) / mean : 1) : e.scene.environmentIntensity;
    this.scene.background = null;
    // the light tracer works without the section's cutting planes (it would stop with an error)
    this.unclipped(() => { this.pt.setScene(this.scene, e.camera); this.pt.reset(); });
    this.active = true; this.done = false; this.wait = null;
    e.emit("photo", { progress: 0, wait: true });
  }
  step() {
    if (this.cleaned) { this.show(); return; }
    if (this.done) return;
    // the live view stays on screen until the photo is worth looking at: never a dark picture full of specks
    this.pt.renderToCanvas = !this.ai && this.pt.samples >= 24;
    this.unclipped(() => this.pt.renderSample());
    // the first photo has to wait for the chip to get the light tracer ready (minutes on some computers): said on screen
    const wait = this.pt.isCompiling || this.pt.samples < 0.5; if (wait !== this.wait) { this.wait = wait; this.e.emit("photo", { progress: Math.min(1, this.pt.samples / this.max), wait }); }
    if (this.ai && !this.cleaning && this.pt.samples >= this.aiAt) { this.clean(); return; }
    const p = Math.min(1, this.pt.samples / this.max);
    if ((this._n = (this._n || 0) + 1) % 10 === 0) this.e.emit("photo", { progress: this.ai ? Math.min(0.95, this.pt.samples / this.aiAt) : p, wait });
    if (p >= 1) { this.done = true; this.e.emit("photo", { progress: 1 }); }
  }
  async clean() {
    const e = this.e; this.cleaning = true; this.done = true; e.emit("photo", { progress: 0.95, ai: true });
    try {
      this.cleaned = await denoise({ renderer: e.renderer, target: this.pt._pathTracer.target, scene: this.scene, camera: e.camera, exposure: e.renderer.toneMappingExposure, mid: e.baked ? Math.min(0.35, e.renderer.toneMappingExposure * (0.45 * (e.bakeMgr.Eavg || 0)) / Math.PI) * 0.75 : 0, small: e.quality !== "high" });
      if (!this.active) return;
      this.show(); e.emit("photo", { progress: 1, ai: true });
    } catch (err) { console.warn("Roost Atelier AI clean-up:", err); this.ai = false; this.done = false; this.cleaning = false; }
  }
  // the clean picture, shown with the same camera look (exposure is already in it)
  show() {
    const r = this.e.renderer, ex = r.toneMappingExposure;
    this.view.material.map = this.cleaned; this.view.material.needsUpdate = this.view.material.map !== this._shown; this._shown = this.cleaned;
    r.toneMappingExposure = 1; r.setRenderTarget(null); this.view.render(r); r.toneMappingExposure = ex;
  }
  unclipped(fn) { const r = this.e.renderer, cp = r.clippingPlanes; r.clippingPlanes = []; try { fn(); } finally { r.clippingPlanes = cp; } }
  stop() {
    if (!this.active) return;
    this.active = false;
    this.e.emit("photo", { progress: -1 });
    this.e.request(false);
  }
  dispose() { this.stop(); this.pt.dispose(); this.denoise.dispose(); this.view.dispose(); this.cleaned?.dispose(); }
}

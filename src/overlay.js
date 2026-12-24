// What is laid over the finished picture: the bright outline of the thing you point at, and the shade that falls over
// the rest of the home while you look at one room. Drawn only while one of them shows, so it costs nothing otherwise.
import * as THREE from "three";

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const quad = (fragmentShader, uniforms, blending) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, transparent: true, blending, toneMapped: false });
const flat = new Map();
// a plain white stand-in that keeps the cuts of the real material
function white(m) { const p = m?.clippingPlanes?.length ? m.clippingPlanes[0] : null; let f = flat.get(p); if (!f) { f = new THREE.MeshBasicMaterial({ color: "#fff", side: THREE.DoubleSide, toneMapped: false, clippingPlanes: p ? [p] : null }); if (flat.size > 6) flat.clear(); flat.set(p, f); } return f; }

export class Overlay {
  constructor(engine) {
    this.e = engine; this.a = 0; this.dim = 0;
    const T = () => new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.mask = T(); this.shade = T(); this.half = new THREE.Vector2(2, 2);
    // the outline: how much of the ring round each spot belongs to the thing, close by (the line) and further out (its glow)
    this.line = quad(`uniform sampler2D t; uniform vec2 px; uniform vec3 c; uniform float a, w; varying vec2 vUv;
      void main(){ float me = texture2D(t, vUv).r, n = 0.0, g = 0.0;
        for (int i = 0; i < 16; i++) { float q = float(i) * 0.3927; vec2 d = vec2(cos(q), sin(q)); n = max(n, texture2D(t, vUv + d * px * w).r); g += texture2D(t, vUv + d * px * w * 3.2).r + texture2D(t, vUv + d * px * w * 5.6).r * 0.6; }
        float line = clamp(n - me, 0.0, 1.0), glow = clamp(g / 25.6, 0.0, 1.0) * (1.0 - me);
        gl_FragColor = vec4(c, clamp(line * 0.95 + glow * 0.42 + me * 0.05, 0.0, 1.0) * a); }`,
      { t: { value: this.mask.texture }, px: { value: new THREE.Vector2() }, c: { value: new THREE.Color("#FFD79A") }, a: { value: 0 }, w: { value: 1.6 } }, THREE.NormalBlending);
    // the shade: the room's own space stays as it is, the rest steps back, with a soft edge between them
    this.dark = quad(`uniform sampler2D t; uniform vec2 px; uniform float a; varying vec2 vUv;
      void main(){ float s = 0.0; for (int i = 0; i < 24; i++) { float q = float(i) * 2.399, r = sqrt(float(i) + 0.5) * 2.4; s += texture2D(t, vUv + vec2(cos(q), sin(q)) * r * px).r; }
        gl_FragColor = vec4(0.02, 0.022, 0.04, a * (1.0 - s / 24.0)); }`, { t: { value: this.shade.texture }, px: { value: new THREE.Vector2() }, a: { value: 0 } }, THREE.NormalBlending);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.line); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera(); this.roomS = new THREE.Scene();
  }
  // the thing under the pointer (its own shapes), or null
  point(objs) { this.objs = objs?.length ? objs : this.objs; this.want = objs?.length ? 1 : 0; }
  // the room that stays lit: its floor, raised to the height the walls are cut at
  room(pts, h) {
    this.wantDim = pts ? 1 : 0; if (!pts) return; for (const c of [...this.roomS.children]) { this.roomS.remove(c); c.geometry.dispose(); }
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, -y))), g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); this.roomS.add(new THREE.Mesh(g, white(null)));
  }
  get active() { return this.a > 0.004 || this.dim > 0.004 || this.want || this.wantDim; }
  step(dt) { const k = (v, to, s) => (Math.abs(to - v) < 0.01 ? to : v + (to - v) * (1 - Math.exp(-dt * s))); this.a = k(this.a, this.want || 0, 16); this.dim = k(this.dim, this.wantDim || 0, 5); return this.a !== (this.want || 0) || this.dim !== (this.wantDim || 0); }
  draw(strength = 0.62) {
    if (this.a <= 0.004 && this.dim <= 0.004) return; const e = this.e, r = e.renderer, buf = r.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, buf.x >> 1), h = Math.max(2, buf.y >> 1);
    if (this.half.x !== w || this.half.y !== h) { this.half.set(w, h); this.mask.setSize(w, h); this.shade.setSize(w, h); this.line.uniforms.px.value.set(1 / w, 1 / h); this.dark.uniforms.px.value.set(1 / w, 1 / h); this.line.uniforms.w.value = Math.max(1, (1.15 * r.getPixelRatio()) / 1); }
    const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), ac = r.autoClear, tm = r.toneMapping, sm = r.shadowMap.needsUpdate; r.autoClear = false; r.toneMapping = THREE.NoToneMapping; r.shadowMap.needsUpdate = false; r.setClearColor(0x000000, 1);
    const pass = (m) => { this.mesh.material = m; r.setRenderTarget(null); r.render(this.scene, this.cam); };
    if (this.dim > 0.004) { r.setRenderTarget(this.shade); r.clear(); r.render(this.roomS, e.camera); this.dark.uniforms.a.value = this.dim * strength; pass(this.dark); }
    if (this.a > 0.004 && this.objs) {
      const back = []; r.setRenderTarget(this.mask); r.clear();
      for (const o of this.objs) { if (!o.parent) continue; o.traverse((x) => { if (x.isPoints || x.isLine || x.isSprite || (x.isMesh && [].concat(x.material).every((m) => m.blending === THREE.AdditiveBlending || m.opacity < 0.3))) { if (x.visible) { back.push([x, null]); x.visible = false; } } else if (x.isMesh) { back.push([x, x.material]); x.material = Array.isArray(x.material) ? x.material.map(white) : white(x.material); } }); r.render(o, e.camera); }
      for (const [x, m] of back) if (m) x.material = m; else x.visible = true;
      this.line.uniforms.a.value = this.a; pass(this.line);
    }
    r.setClearColor(cc, ca); r.autoClear = ac; r.toneMapping = tm; r.shadowMap.needsUpdate = sm;
  }
  dispose() { this.mask.dispose(); this.shade.dispose(); this.line.dispose(); this.dark.dispose(); }
}

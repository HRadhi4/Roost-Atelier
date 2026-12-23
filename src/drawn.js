// Drawn looks: the home as a flat picture that looks three-dimensional, seen from a corner with no perspective, like an
// illustration ("story") or an old video game ("pixel"). The home is lit and drawn as usual first; then this step repaints
// that picture: colours are gathered into brush strokes or squares, and every shape gets a dark outline found from the
// real 3D shapes, so furniture stays readable even when the picture is small on a dashboard.
import * as THREE from "three";
import { shapes } from "./linedraw.js";

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const HEAD = `
  uniform sampler2D tC, tG; uniform vec2 px; uniform float zs, cell, evening; uniform vec3 paperA, paperB; varying vec2 vUv;
  float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
  float isHome(vec2 u){ return step(texture2D(tG, u).a, 400.0); }
  // x: the outside line of a shape (something nearer stands in front), y: a fold where a surface turns
  vec2 edges(vec2 u, vec2 d){
    vec4 c = texture2D(tG, u); float o = 0.0, f = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 s = i == 0 ? vec2(d.x, 0.0) : vec2(0.0, d.y);
      vec4 a = texture2D(tG, u + s), b = texture2D(tG, u - s);
      o = max(o, smoothstep(0.05, 0.12, (max(a.a, b.a) - c.a - max(0.0, c.a - min(a.a, b.a))) / zs));
      f = max(f, smoothstep(0.35, 0.8, distance(a.xyz, b.xyz)));
    }
    return vec2(o, f);
  }
  vec2 lines(vec2 u, vec2 d){ // a lone speck where two surfaces touch is not a line: it needs neighbours that are lines too
    vec2 e = edges(u, d); if (e.x + e.y < 0.05) return e; vec2 n = vec2(0.0);
    for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; n += step(vec2(0.4), edges(u + vec2(cos(a), sin(a)) * d * 2.6, d)); }
    return e * smoothstep(vec2(0.5), vec2(1.6), n);
  }
  vec3 paper(vec2 u){ return mix(paperB, paperA, smoothstep(0.0, 1.0, u.y)); }
  vec3 lively(vec3 c, float s){ float l = lum(c); return clamp(mix(vec3(l), c, s), 0.0, 1.0); }
`;
const STORY = HEAD + `
  void main() {
    // brush strokes: of four corners round the point, the calmest one gives the colour, so areas go flat and edges stay crisp
    vec3 best = vec3(0.0); float calm = 1e9; vec2 st = px * cell;
    for (int k = 0; k < 4; k++) {
      vec2 q = vec2(k == 0 || k == 2 ? -1.0 : 1.0, k < 2 ? -1.0 : 1.0); vec3 m = vec3(0.0), s = vec3(0.0);
      for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { vec3 c = texture2D(tC, vUv + q * vec2(float(i), float(j)) * st).rgb; m += c; s += c * c; }
      m /= 16.0; s = abs(s / 16.0 - m * m); float v = s.r + s.g + s.b; if (v < calm) { calm = v; best = m; }
    }
    float home = isHome(vUv); vec3 col = lively(best, 1.0); col = pow(col, vec3(mix(0.8, 0.92, evening))); col = lively(col, mix(1.7, 1.25, evening)) * vec3(1.03, 1.0, 0.95);
    // light falls in soft steps, like watercolour laid in a few washes; shade leans cool, light leans warm
    float l = max(lum(col), 1e-3), n = 7.0, w = l * n, step1 = (floor(w) + smoothstep(0.3, 0.7, fract(w))) / n;
    col *= mix(l, step1, 0.7) / l; col *= mix(vec3(0.93, 0.95, 1.06), vec3(1.05, 1.01, 0.94), smoothstep(0.2, 0.75, l));
    vec2 e = lines(vUv, px * max(1.0, cell * 0.8));
    vec3 ink = lively(col, 1.3) * vec3(0.34, 0.27, 0.27);
    col = mix(col, ink, clamp(e.x * 0.9 + e.y * 0.42, 0.0, 0.92));
    vec3 bg = paper(vUv); float around = 0.0; // a soft shadow round the model on the paper
    for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; around += isHome(vUv + vec2(cos(a), sin(a)) * px * cell * 9.0 + vec2(0.0, px.y * cell * 6.0)); }
    bg *= 1.0 - 0.16 * around / 12.0;
    float rim = 0.0; for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; rim = max(rim, isHome(vUv + vec2(cos(a), sin(a)) * px * cell)); }
    bg = mix(bg, vec3(0.24, 0.19, 0.2), rim * 0.85);
    gl_FragColor = vec4(mix(bg, col, home), 1.0);
  }`;
const PIXEL = HEAD + `
  float bayer(vec2 p){ vec2 q = mod(floor(p), 4.0); float a = mod(q.x, 2.0), b = mod(q.y, 2.0), c = floor(q.x / 2.0), d = floor(q.y / 2.0); return (4.0 * mod(a * 2.0 + b * 3.0, 4.0) + mod(c * 2.0 + d * 3.0, 4.0) + 0.5) / 16.0; }
  void main() {
    vec2 sq = px * cell, id = floor(vUv / sq), u = (id + 0.5) * sq; vec3 c = vec3(0.0); float home = 0.0, wt = 0.0;
    for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { vec2 p = u + (vec2(float(i), float(j)) - 1.5) * 0.25 * sq; float h = isHome(p); c += texture2D(tC, p).rgb * h; home += h; }
    bool on = home >= 8.0; c = home > 0.0 ? c / home : vec3(0.0);
    if (!on) {
      float rim = max(max(isHome(u + vec2(sq.x, 0.0)), isHome(u - vec2(sq.x, 0.0))), max(isHome(u + vec2(0.0, sq.y)), isHome(u - vec2(0.0, sq.y))));
      gl_FragColor = vec4(mix(mix(paperB, paperA, floor(vUv.y * 10.0 + bayer(id)) / 10.0), vec3(0.09, 0.05, 0.12), rim), 1.0); return;
    }
    // a small paint box: few, rich colours, mixed by a chequer of two neighbours
    c = lively(pow(c, vec3(mix(0.8, 0.95, evening))), mix(1.75, 1.3, evening)); c = clamp((c - 0.5) * 1.12 + 0.52, 0.0, 1.0);
    c *= mix(vec3(0.86, 0.88, 1.12), vec3(1.07, 1.0, 0.88), smoothstep(0.15, 0.7, lum(c)));
    c = floor(c * 9.0 + 0.25 + bayer(id) * 0.5) / 9.0;
    vec2 e = lines(u, sq);
    if (e.x > 0.5) c = floor(c * vec3(0.32, 0.24, 0.34) * 12.0 + 0.5) / 12.0 + vec3(0.03, 0.01, 0.05);
    else if (e.y > 0.6) c = floor(c * vec3(0.72, 0.66, 0.74) * 12.0 + 0.5) / 12.0;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;
const PAPER = { story: [["#F6EDDD", "#E9D9BF"], ["#4A4A63", "#2C2B40"]], pixel: [["#8FC3DD", "#5E93BD"], ["#2B2146", "#170F2B"]] };

export class DrawnStyle {
  constructor(engine) {
    this.e = engine;
    this.rtG = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const mat = (f) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: f, depthTest: false, depthWrite: false, uniforms: { tC: { value: null }, tG: { value: this.rtG.texture }, px: { value: new THREE.Vector2() }, zs: { value: 1 }, cell: { value: 1 }, evening: { value: 0 }, paperA: { value: new THREE.Vector3() }, paperB: { value: new THREE.Vector3() } } });
    this.mats = { story: mat(STORY), pixel: mat(PIXEL) };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mats.story); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera();
  }
  // repaints the picture that is on the canvas right now
  apply(kind, evening = false) {
    const e = this.e, r = e.renderer, size = r.getDrawingBufferSize(new THREE.Vector2()), W = size.x, H = size.y;
    if (this.W !== W || this.H !== H) { this.W = W; this.H = H; this.rtG.setSize(W, H); this.tC?.dispose(); this.tC = new THREE.FramebufferTexture(W, H); this.tC.minFilter = this.tC.magFilter = THREE.LinearFilter; }
    r.setRenderTarget(null); r.copyFramebufferToTexture(this.tC);
    // the shapes, without glass, light helpers and the ground
    const hidden = [], hide = (o) => { if (o.visible) { hidden.push(o); o.visible = false; } };
    e.scene.traverse((o) => { if (o.isLine || o.isPoints || o.isSprite || (o.isMesh && (o.userData.glass || (o.material?.transparent && o.material.opacity < 0.5))) || ["garden", "views", "sunBlock", "levels"].includes(o.name)) hide(o); });
    for (const o of e.root.children) if (o.isMesh) hide(o);
    const bg = e.scene.background, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), tm = r.toneMapping, dist = e.camera.position.distanceTo(e.controls.target);
    e.scene.background = null; r.toneMapping = THREE.NoToneMapping; shapes(e, this.rtG);
    e.scene.background = bg; for (const o of hidden) o.visible = true;
    const m = this.mats[kind] || this.mats.story, u = m.uniforms, pxm = (2 * dist * Math.tan(THREE.MathUtils.degToRad(e.camera.fov / 2))) / H;
    u.tC.value = this.tC; u.evening.value = evening ? 1 : 0; u.px.value.set(1 / W, 1 / H); u.cell.value = kind === "pixel" ? Math.max(2, Math.round(H / (e.wholeBox ? 340 : 230))) : Math.max(1, H / 900);
    u.zs.value = Math.max(0.6, pxm * u.cell.value * 14);
    const P = PAPER[kind][evening ? 1 : 0].map((h) => new THREE.Color().setStyle(h, THREE.LinearSRGBColorSpace)); u.paperA.value.set(P[0].r, P[0].g, P[0].b); u.paperB.value.set(P[1].r, P[1].g, P[1].b);
    this.mesh.material = m; r.setRenderTarget(null); r.render(this.scene, this.cam);
    r.setClearColor(cc, ca); r.toneMapping = tm;
  }
  dispose() { this.rtG.dispose(); this.tC?.dispose(); for (const m of Object.values(this.mats)) m.dispose(); }
}

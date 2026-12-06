// The line drawing: the home as thin white lines on black, like a CAD drawing, with whatever is switched on glowing
// yellow. Nothing here is lit or textured: the shapes are drawn once into a hidden picture (which way each surface
// faces and how far away it is), the lines are found where that changes, and the glow is added on top.
import * as THREE from "three";

const GEO = new THREE.ShaderMaterial({
  side: THREE.DoubleSide, clipping: true, uniforms: { zOff: { value: 0 } },
  vertexShader: `
    #include <common>
    #include <clipping_planes_pars_vertex>
    uniform float zOff; varying vec3 vN; varying float vZ;
    void main() {
      #include <beginnormal_vertex>
      #include <defaultnormal_vertex>
      #include <begin_vertex>
      #include <project_vertex>
      #include <clipping_planes_vertex>
      vN = normalize(transformedNormal); vZ = -mvPosition.z - zOff;
    }`,
  fragmentShader: `
    #include <clipping_planes_pars_fragment>
    varying vec3 vN; varying float vZ;
    void main() {
      #include <clipping_planes_fragment>
      vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
      gl_FragColor = vec4(n * 0.5 + 0.5, vZ);
    }`,
});
const quad = (frag, uniforms) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: frag });

export class LineStyle {
  constructor(engine) {
    this.e = engine;
    const opt = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true };
    this.rtG = new THREE.WebGLRenderTarget(2, 2, opt);
    this.rtE = new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.rtM = new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    this.rtB = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }));
    // the lines: where the surface turns, or where something nearer stands in front
    this.edge = quad(`
      uniform sampler2D tG; uniform vec2 px; uniform float zs; varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tG, vUv); float e = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 d = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(0.0, 1.0) : i == 2 ? vec2(1.0, 1.0) : vec2(1.0, -1.0);
          vec4 a = texture2D(tG, vUv + d * px), b = texture2D(tG, vUv - d * px);
          float n = max(distance(c.xyz, a.xyz), distance(c.xyz, b.xyz));
          float z = abs(a.a + b.a - 2.0 * c.a) / zs;
          e = max(e, max(smoothstep(0.22, 0.42, n), smoothstep(0.02, 0.05, z)));
        }
        gl_FragColor = vec4(vec3(e), 1.0);
      }`, { tG: { value: null }, px: { value: new THREE.Vector2() }, zs: { value: 1 } });
    this.blur = quad(`
      uniform sampler2D tM; uniform vec2 dir; varying vec2 vUv;
      void main() {
        vec3 s = vec3(0.0); float w = 0.0;
        for (int i = -8; i <= 8; i++) { float k = exp(-float(i * i) / 24.0); s += texture2D(tM, vUv + dir * float(i)).rgb * k; w += k; }
        gl_FragColor = vec4(s / w, 1.0);
      }`, { tM: { value: null }, dir: { value: new THREE.Vector2() } });
    this.mix = quad(`
      uniform sampler2D tE, tM, tB, tB2; varying vec2 vUv;
      void main() {
        float e = texture2D(tE, vUv).r; vec3 fill = texture2D(tM, vUv).rgb, glow = texture2D(tB, vUv).rgb * 0.9 + texture2D(tB2, vUv).rgb * 1.3;
        float lit = clamp(max(glow.r, glow.g) * 2.5, 0.0, 1.0);
        vec3 ink = mix(vec3(0.96), vec3(1.0, 0.93, 0.45), lit * 0.8);
        vec3 col = fill * 0.92 + glow * 0.55;
        col = mix(col, ink, e * (1.0 - 0.55 * step(0.2, max(fill.r, fill.g))));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`, { tE: { value: null }, tM: { value: null }, tB: { value: null }, tB2: { value: null } });
    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.edge); this.quadMesh.frustumCulled = false;
    this.quadScene = new THREE.Scene(); this.quadScene.add(this.quadMesh); this.quadCam = new THREE.Camera();
    this.black = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
    this.yellow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.82, 0.08), side: THREE.DoubleSide });
    this.strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.56, 0.02), side: THREE.DoubleSide });
  }
  pass(mat, target) { const r = this.e.renderer; this.quadMesh.material = mat; r.setRenderTarget(target); r.render(this.quadScene, this.quadCam); }
  // back walls stand at full height and the ones towards you are cut low, like a doll's house (when one part of the
  // home is cut out); the whole home keeps every wall cut low
  walls() {
    const e = this.e, b = e.section; if (e.view === "walk") return;
    const cx = b ? (b.x0 + b.x1) / 2 : null, cz = b ? (b.y0 + b.y1) / 2 : null, dx = e.camera.position.x - cx, dz = e.camera.position.z - cz, box = new THREE.Box3(), c = new THREE.Vector3();
    e.wallsG.traverse((o) => {
      if (!o.isMesh || !o.userData.wall || !o.userData.cutGeo) return;
      let low = true;
      if (b) { o.geometry = o.userData.fullGeo; o.position.y = o.userData.fullY; o.updateMatrixWorld(); box.setFromObject(o).getCenter(c); c.x = Math.min(b.x1, Math.max(b.x0, c.x)); c.z = Math.min(b.y1, Math.max(b.y0, c.z)); const ex = Math.abs(c.x - cx) / Math.max(0.1, (b.x1 - b.x0) / 2), ez = Math.abs(c.z - cz) / Math.max(0.1, (b.y1 - b.y0) / 2); low = ex > ez ? (c.x - cx) * dx > 0 : (c.z - cz) * dz > 0; }
      if (low) { o.geometry = o.userData.cutGeo; o.position.y = o.userData.cutY; } else { o.geometry = o.userData.fullGeo; o.position.y = o.userData.fullY; }
      o.userData.lineLow = low;
    });
  }
  draw() {
    const e = this.e, r = e.renderer, size = r.getDrawingBufferSize(new THREE.Vector2()), ss = Math.max(size.x, size.y) > 2200 ? 1 : 2, W = Math.round(size.x * ss), H = Math.round(size.y * ss);
    if (this.rtG.width !== W || this.rtG.height !== H) { this.rtG.setSize(W, H); this.rtE.setSize(W, H); this.rtM.setSize(Math.round(W / 2), Math.round(H / 2)); this.rtB[0].setSize(Math.round(W / 4), Math.round(H / 4)); this.rtB[1].setSize(Math.round(W / 4), Math.round(H / 4)); this.rtB2 ||= [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })); for (const t of this.rtB2) t.setSize(Math.round(W / 10), Math.round(H / 10)); }
    this.walls();
    // what is left out of the drawing: glass, the garden, the ground slab, light helpers
    const hidden = [], hide = (o) => { if (o.visible) { hidden.push(o); o.visible = false; } };
    e.scene.traverse((o) => { if (o.isMesh && (o.userData.glass || (o.material?.transparent && o.material.opacity < 0.5)) ) hide(o); if (o.isLine || o.isPoints || o.isSprite) hide(o); });
    for (const n of ["garden", "views", "sunBlock", "levels"]) e.scene.traverse((o) => { if (o.name === n) hide(o); });
    for (const o of e.root.children) if (o.isMesh) hide(o);
    const bg = e.scene.background, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), tm = r.toneMapping;
    e.scene.background = null; r.toneMapping = THREE.NoToneMapping;
    // 1. the shapes
    GEO.uniforms.zOff.value = e.camera.position.distanceTo(e.controls?.target || new THREE.Vector3()); r.setClearColor(0x000000, 500); e.scene.overrideMaterial = GEO; r.setRenderTarget(this.rtG); r.clear(); r.render(e.scene, e.camera);
    // 2. what glows: lamps that are on (their shades and bulbs), and the tops of the walls of a room whose ceiling
    // light is on
    const back = [], put = (o, m) => { back.push([o, o.material]); o.material = m; };
    const litRooms = new Set(), on = new Set();
    for (const rec of e.devices.values()) {
      if (rec.kind !== "light" || !e.isOn(rec.dv.id)) continue;
      on.add(rec);
      if (rec.mount === "ceiling" && e.view !== "walk") { const room = e.roomOf({ x: rec.dv.x, z: rec.dv.y }); if (room) litRooms.add(room); }
    }
    const glowing = new Set();
    for (const rec of on) { rec.obj?.traverse((o) => { if (o.isMesh && o.name === "glow") glowing.add(o); }); for (const g of rec.linkGlows || []) glowing.add(g); }
    e.scene.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (glowing.has(o)) return put(o, this.yellow);
      if (o.userData.wall && litRooms.size && this.wallLit(o, litRooms)) return put(o, Array.isArray(o.material) ? o.material.map((m, i) => (i === 2 ? this.strip : this.black)) : this.black);
      put(o, Array.isArray(o.material) ? o.material.map(() => this.black) : this.black);
    });
    e.scene.overrideMaterial = null; r.setClearColor(0x000000, 1); r.setRenderTarget(this.rtM); r.clear(); r.render(e.scene, e.camera);
    for (const [o, m] of back) o.material = m; for (const o of hidden) o.visible = true;
    e.scene.background = bg;
    // 3. the lines, the soft glow (a tight one and a wide one), and the finished picture
    this.edge.uniforms.tG.value = this.rtG.texture; this.edge.uniforms.px.value.set(1 / W, 1 / H);
    // how much depth one pixel covers, so the same step makes the same line near and far
    const dist = e.camera.position.distanceTo(e.controls?.target || new THREE.Vector3()), pxm = (2 * dist * Math.tan(THREE.MathUtils.degToRad(e.camera.fov / 2))) / H;
    this.edge.uniforms.zs.value = Math.max(0.2, pxm * 60);
    this.pass(this.edge, this.rtE);
    const B = (src, pair, k) => { this.blur.uniforms.tM.value = src; this.blur.uniforms.dir.value.set(k / pair[0].width, 0); this.pass(this.blur, pair[0]); this.blur.uniforms.tM.value = pair[0].texture; this.blur.uniforms.dir.value.set(0, k / pair[0].height); this.pass(this.blur, pair[1]); };
    B(this.rtM.texture, this.rtB, 1.2); B(this.rtB[1].texture, this.rtB2, 1.5);
    const u = this.mix.uniforms; u.tE.value = this.rtE.texture; u.tM.value = this.rtM.texture; u.tB.value = this.rtB[1].texture; u.tB2.value = this.rtB2[1].texture;
    this.pass(this.mix, null);
    r.setClearColor(cc, ca); r.toneMapping = tm;
  }
  // is this wall one of the room's own (a point just to either side of its middle lies in the room)
  wallLit(o, rooms) {
    const box = (this._b ||= new THREE.Box3()).setFromObject(o), c = box.getCenter((this._c ||= new THREE.Vector3())), sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
    const nx = sx < sz ? 1 : 0, nz = 1 - nx, d = Math.min(sx, sz) / 2 + 0.2;
    for (const s of [-1, 1]) { const room = this.e.roomOf({ x: c.x + nx * d * s, z: c.z + nz * d * s }); if (room && rooms.has(room)) return true; }
    return false;
  }
  dispose() { for (const t of [this.rtG, this.rtE, this.rtM, ...this.rtB, ...(this.rtB2 || [])]) t.dispose(); }
}

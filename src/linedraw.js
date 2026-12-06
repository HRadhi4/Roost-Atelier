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
          float n = distance(a.xyz, b.xyz);  // across the pixel: a lone speck where two surfaces overlap draws nothing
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
      uniform sampler2D tE, tM, tB, tB2, tG; uniform vec3 lp[12]; uniform float lk[12]; uniform int ln; uniform float zOff, tanF, aspect, any; uniform vec3 warm; varying vec2 vUv;
      void main() {
        float e = texture2D(tE, vUv).r; vec3 fill = texture2D(tM, vUv).rgb, halo = texture2D(tB, vUv).rgb * 0.8 + texture2D(tB2, vUv).rgb * 1.1;
        // the pool of light each lamp throws on the walls, floor and furniture around it
        vec4 g = texture2D(tG, vUv); float pool = 0.0;
        if (g.a < 400.0) {
          float z = g.a + zOff; vec3 n = g.xyz * 2.0 - 1.0, P = vec3((vUv.x * 2.0 - 1.0) * tanF * aspect * z, (vUv.y * 2.0 - 1.0) * tanF * z, -z);
          for (int i = 0; i < 12; i++) { if (i >= ln) break; vec3 d = lp[i] - P; float r2 = dot(d, d); pool += lk[i] * max(0.0, dot(n, d * inversesqrt(r2 + 1e-4)) * 0.75 + 0.25) / (1.0 + r2 * 2.6 + r2 * r2 * 0.8); }
        }
        pool = 1.0 - exp(-pool * 2.2);
        vec3 col = warm * pool * (0.3 + 0.7 * pool) * 0.95 + fill * 0.95 + halo * 0.6;
        float lit = clamp(pool * 1.3 + max(halo.r, halo.g) * 2.0 + any * 0.55, 0.0, 1.0);
        vec3 ink = mix(vec3(0.95), vec3(1.0, 0.84, 0.48), lit);
        col = mix(col, ink, e * (1.0 - 0.6 * step(0.2, max(fill.r, fill.g))));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`, { tE: { value: null }, tM: { value: null }, tB: { value: null }, tB2: { value: null }, tG: { value: null }, lp: { value: Array.from({ length: 12 }, () => new THREE.Vector3()) }, lk: { value: new Array(12).fill(0) }, ln: { value: 0 }, zOff: { value: 0 }, tanF: { value: 1 }, aspect: { value: 1 }, any: { value: 0 }, warm: { value: new THREE.Color(1.0, 0.55, 0.06) } });
    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.edge); this.quadMesh.frustumCulled = false;
    this.quadScene = new THREE.Scene(); this.quadScene.add(this.quadMesh); this.quadCam = new THREE.Camera();
    this.black = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
    this.yellow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.74, 0.07), side: THREE.DoubleSide });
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
      if (b) {
        o.geometry = o.userData.fullGeo; o.position.y = o.userData.fullY; o.updateMatrixWorld(); box.setFromObject(o);
        const alongZ = box.max.x - box.min.x < box.max.z - box.min.z; box.getCenter(c);
        // a wall along one side of the cut-out: low if that side is towards you. One standing inside it: low.
        const hx = (b.x1 - b.x0) / 2, hz = (b.y1 - b.y0) / 2, off = alongZ ? (c.x - cx) / hx : (c.z - cz) / hz;
        low = Math.abs(off) < 0.6 ? true : alongZ ? off * dx > 0 : off * dz > 0;
      }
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
    const glowing = new Set(), L = [], bb = new THREE.Box3(), bc = new THREE.Vector3(), V = e.camera.matrixWorldInverse;
    for (const rec of on) {
      const pend = rec.look === "pendant" || rec.look === "chandelier";
      if (rec.obj && (rec.mount !== "ceiling" || pend)) {
        // the shade and bulb: the top of a standing lamp, the bottom of a hanging one
        bb.setFromObject(rec.obj); const y0 = bb.min.y, h = Math.max(0.01, bb.max.y - bb.min.y), mb = new THREE.Box3();
        rec.obj.traverse((o) => { if (!o.isMesh) return; if (o.name === "glow") return glowing.add(o); mb.setFromObject(o).getCenter(bc); const f = (bc.y - y0) / h; if (pend ? f < 0.45 : f > 0.62) glowing.add(o); });
      } else rec.obj?.traverse((o) => { if (o.isMesh && o.name === "glow") glowing.add(o); });
      for (const g of rec.linkGlows || []) glowing.add(g);
      // where its light falls from (in the camera's own frame), and how strong
      const st = e.lightLevel?.(rec) ?? 1, p = (rec.lightPos ? rec.lightPos.clone() : rec.obj ? bb.setFromObject(rec.obj).getCenter(new THREE.Vector3()) : new THREE.Vector3(rec.dv.x, 1.2, rec.dv.y));
      if (rec.mount === "ceiling" && !pend && e.view !== "walk") p.y = Math.min(p.y, 2.1);
      if (L.length < 12) L.push({ p: p.applyMatrix4(V), k: (rec.mount === "ceiling" && !pend ? 0.8 : 1) * st });
    }
    e.scene.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (glowing.has(o)) return put(o, this.yellow);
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
    const u = this.mix.uniforms; u.tE.value = this.rtE.texture; u.tM.value = this.rtM.texture; u.tB.value = this.rtB[1].texture; u.tB2.value = this.rtB2[1].texture; u.tG.value = this.rtG.texture; u.ln.value = L.length; u.any.value = L.length ? 1 : 0; L.forEach((l, i) => { u.lp.value[i].copy(l.p); u.lk.value[i] = l.k; }); u.zOff.value = GEO.uniforms.zOff.value; u.tanF.value = Math.tan(THREE.MathUtils.degToRad(e.camera.fov / 2)); u.aspect.value = W / H;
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

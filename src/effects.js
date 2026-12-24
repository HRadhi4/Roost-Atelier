// Moving light and air: the breath of an air conditioner, shafts of sun through the windows, rain and snow outside.
// Each one is drawn only while it has something to show, and each can be switched off or adjusted in the home's settings.
import * as THREE from "three";

const OUT = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
const quiet = (o) => { o.raycast = () => {}; o.frustumCulled = false; o.castShadow = o.receiveShadow = false; Object.assign(o.userData, { noBake: true, fxOnly: true }); return o; };

// ---- air: soft ribbons that leave the louvre, curve down into the room and fade. col: cool blue, warm amber, fresh green
export const AIR = { cool: "#8FD3FF", heat: "#FFB07A", dry: "#BFE8D8", fan: "#DDEBF5" };
export function airRibbons(e) {
  const N = 9, S = 26, k = [], side = [], idx = [], id = [], pos = []; for (let r = 0; r < N; r++) for (let i = 0; i <= S; i++) for (const s of [-1, 1]) { k.push(i / S); side.push(s); id.push(r); pos.push(0, 0, 0); }
  for (let r = 0; r < N; r++) for (let i = 0; i < S; i++) { const a = r * (S + 1) * 2 + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); for (const [n, a] of [["k", k], ["s", side], ["r", id]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 1)); g.setIndex(idx);
  const u = { t: { value: 0 }, amp: { value: 0 }, drop: { value: 0.55 }, turn: { value: 0 }, reach: { value: 1.9 }, color: { value: new THREE.Color(AIR.cool) } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: u,
    vertexShader: `attribute float k, s, r; uniform float t, drop, turn, reach; varying float vK, vS, vR;
      vec3 at(float q){ float x = (r - 4.0) * 0.088 * (1.0 + q * 0.7) + sin(turn) * q * reach * 0.7, w = sin(q * 5.0 + r * 1.7 + t * 1.3) * 0.035 * q; return vec3(x + w, -0.07 - drop * (q * 0.55 + q * q * 0.75) * reach * 0.62 + w * 0.8, 0.12 + cos(turn) * q * reach * (1.0 - drop * 0.35 * q)); }
      void main(){ vK = k; vS = s; vR = r; vec3 p = at(k), d = normalize(at(k + 0.02) - at(k - 0.02) + 1e-5); vec3 e = normalize((inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz - p), w = normalize(cross(d, e)); p += w * s * (0.012 + 0.032 * k); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float t, amp; uniform vec3 color; varying float vK, vS, vR;
      void main(){ float edge = 1.0 - vS * vS, run = fract(vK * 1.5 - t * 0.55 + fract(vR * 0.618)), pulse = smoothstep(0.0, 0.45, run) * smoothstep(1.0, 0.72, run), ends = smoothstep(0.0, 0.08, vK) * smoothstep(1.0, 0.35, vK); gl_FragColor = vec4(color, edge * (0.12 + 0.55 * pulse) * ends * amp); ${OUT} }` });
  m.color = u.color.value; const pts = quiet(new THREE.Mesh(g, m)); pts.visible = false; pts.renderOrder = 5; pts.name = "beams"; pts.userData.airy = true;
  return { pts, u, t: 0 };
}

// ---- sun shafts: from every window the sun shines into, a slanting body of light down to the floor
export class SunBeams {
  constructor(e) { this.e = e; this.g = new THREE.Group(); this.g.name = "beams"; this.key = ""; this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { color: { value: new THREE.Color("#FFE3B8") }, a: { value: 0 } },
    vertexShader: "attribute vec2 q; varying vec2 vQ; varying vec3 vN, vV; void main(){ vQ = q; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }",
    fragmentShader: `uniform vec3 color; uniform float a; varying vec2 vQ; varying vec3 vN, vV; void main(){ float side = smoothstep(0.0, 0.5, abs(dot(normalize(vN), normalize(vV)))), along = pow(clamp(1.0 - vQ.x, 0.0, 1.0), 1.4) * smoothstep(0.0, 0.03, vQ.x), across = 0.55 + 0.45 * sin(vQ.y * 23.0) * sin(vQ.y * 9.0 + 1.0); gl_FragColor = vec4(color, a * side * along * (0.7 + 0.3 * across)); ${OUT} }` }); this.m.color = this.m.uniforms.color.value; }
  // el, az in degrees; d: the way the light travels
  update(sky, d, k) {
    const e = this.e, on = k > 0 && sky.E > 2000 && sky.el > 2 && !e.section && !e.planStyle && !e.lineStyle && !e.art; if (!this.g.parent && e.root) e.root.add(this.g);
    this.g.visible = on; if (!on) return; this.m.uniforms.a.value = 0.17 * k * Math.min(1, sky.E / 40000) * (sky.el < 25 ? 1.25 : 0.8); this.m.color.copy(this.base = new THREE.Color(sky.el < 12 ? "#FFC38A" : "#FFE9C9")); e._airy?.delete(this.m);
    const open = [...e.devices.values()].filter((r) => r.window).map((r) => [r.window.opening, r.window.open]), key = `${e.version}|${e.wallsG?.children[0]?.uuid}|${Math.round(sky.el)}|${Math.round(sky.az / 2)}|${open.map((o) => o[1]?.toFixed(1))}`; if (key === this.key) return; this.key = key;
    for (const c of [...this.g.children]) { this.g.remove(c); c.geometry.dispose(); }
    const veil = new Map(open), v = new THREE.Vector3(), c4 = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const w of e.wallsG?.children || []) {
      const id = w.userData.opening, op = id && w.userData.exterior && e.floor.openings.find((o) => o.id === id); if (!op || !["window", "sliding", "slider", "door_glass", "arch"].some((q) => String(op.type).includes(q)) && !op.glass) continue;
      const bare = veil.has(id) ? veil.get(id) ?? 1 : 1; if (bare < 0.15) continue; v.set(0, 0, 1).applyQuaternion(w.quaternion); const inn = v.dot(d); if (Math.abs(inn) < 0.18) continue;
      // only where a room is on the lit side
      const px = w.position.x + d.x * 0.6, pz = w.position.z + d.z * 0.6; if (!e.floor.rooms.some((r) => e.isIndoor(r, px, pz))) continue;
      const hw = (w.userData.width / 2 - 0.05) * bare, y0 = op.sill + 0.05, y1 = op.sill + op.height - 0.05, u = new THREE.Vector3(1, 0, 0).applyQuaternion(w.quaternion), L = Math.min(5, Math.max(0.6, y1 / Math.max(0.12, -d.y)));
      [[-hw, y0], [hw, y0], [hw, y1], [-hw, y1]].forEach(([s, y], i) => c4[i].copy(w.position).addScaledVector(u, s).setY(y));
      const P = [], Q = [], I = []; for (let i = 0; i < 4; i++) { const a = c4[i], b = c4[(i + 1) % 4], n = P.length / 3, end = (p) => { const q = Math.min(L, p.y / Math.max(0.12, -d.y)); return p.clone().addScaledVector(d, q); }, ea = end(a), eb = end(b); for (const p of [a, b, eb, ea]) P.push(p.x, p.y, p.z); const la = a.distanceTo(ea) / L, lb = b.distanceTo(eb) / L; Q.push(0.001, i / 4, 0.001, (i + 1) / 4, Math.min(1, lb), (i + 1) / 4, Math.min(1, la), i / 4); I.push(n, n + 1, n + 2, n, n + 2, n + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("q", new THREE.Float32BufferAttribute(Q, 2)); g.setIndex(I); g.computeVertexNormals(); const m = quiet(new THREE.Mesh(g, this.m)); m.renderOrder = 4; this.g.add(m);
    }
    e.airy(this.g);
  }
  dispose() { for (const c of this.g.children) c.geometry.dispose(); this.m.dispose(); }
}

// ---- rain and snow round the house (never inside it), from the weather in Home Assistant
export const WET = { rainy: [0.55, 0], pouring: [1, 0], "lightning-rainy": [0.9, 0], hail: [0.8, 0], snowy: [0.8, 1], "snowy-rainy": [0.6, 1] };
export function fallOf(e, amount, snow) {
  const b = e.bounds, R = 15, n = Math.round((snow ? 1500 : 2200) * amount * (e.quality === "high" ? 1 : 0.5)), cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2, P = [], S = [], K = [], I = [];
  for (let i = 0; P.length < n * 12 && i < n * 3; i++) { const x = cx + (Math.random() - 0.5) * (b.x1 - b.x0 + R * 2), z = cz + (Math.random() - 0.5) * (b.y1 - b.y0 + R * 2); if (x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.y0 - 0.3 && z < b.y1 + 0.3) continue; const s = Math.random(), j = P.length / 3; for (const c of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(x, 0, z); S.push(s); K.push(...c); } I.push(j, j + 1, j + 2, j, j + 2, j + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("s", new THREE.Float32BufferAttribute(S, 1)); g.setAttribute("c", new THREE.Float32BufferAttribute(K, 2)); g.setIndex(I);
  const u = { t: { value: 0 }, a: { value: 0 }, color: { value: new THREE.Color(snow ? "#F4F8FF" : "#BFD2E6") } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u,
    vertexShader: snow ? "attribute float s; attribute vec2 c; uniform float t; varying vec2 vC; varying float vF; void main(){ float h = 9.0, f = fract(s * 7.31 + t * (0.05 + 0.03 * s)); vec3 p = position; p.y = h * (1.0 - f); p.x += sin(t * 0.7 + s * 40.0) * 0.35; p.z += cos(t * 0.6 + s * 31.0) * 0.3; vF = smoothstep(0.0, 0.1, f) * smoothstep(1.0, 0.94, f); vC = vec2(c.x, c.y * 2.0 - 1.0); vec4 q = modelViewMatrix * vec4(p, 1.0); q.xy += vC * (0.018 + 0.02 * s); gl_Position = projectionMatrix * q; }"
      : "attribute float s; attribute vec2 c; uniform float t; varying vec2 vC; varying float vF; void main(){ float h = 9.0, f = fract(s * 7.31 + t * (0.85 + 0.35 * s)); vec3 p = position; p.y = h * (1.0 - f) + c.y * (0.32 + 0.2 * s); p.x += (1.0 - f) * 0.5 + c.y * 0.02; vF = smoothstep(0.0, 0.08, f); vC = vec2(c.x, c.y * 2.0 - 1.0); vec4 q = modelViewMatrix * vec4(p, 1.0); q.x += c.x * 0.0045; gl_Position = projectionMatrix * q; }",
    fragmentShader: `uniform vec3 color; uniform float a; varying vec2 vC; varying float vF; void main(){ float k = ${snow ? "smoothstep(1.0, 0.2, length(vC))" : "(1.0 - vC.y * vC.y) * 0.55"}; gl_FragColor = vec4(color, k * vF * a); ${OUT} }` });
  m.color = u.color.value; const o = quiet(new THREE.Mesh(g, m)); o.name = "weather"; o.renderOrder = 6; o.userData.airy = true; return { o, u };
}

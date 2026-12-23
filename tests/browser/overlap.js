// Finds surfaces of two different finishes lying in the very same place and facing the same way, where they can be seen:
// they flicker and show as specks ("the pieces cut into each other"). Give it a library piece or a whole scene.
import * as THREE from "three";
import { MeshBVH, acceleratedRaycast } from "three-mesh-bvh";
import { LIBRARY, OPTIONS, build } from "../../src/furniture.js";
THREE.Mesh.prototype.raycast = acceleratedRaycast;
const seen = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
const clip = (P, A, B) => { const o = [], s = (p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]); for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], a = s(p), b = s(q); if (a >= 0) o.push(p); if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } return o; };
const area = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - p[1] * q[0]; } return s / 2; };
// faces of two finishes lying in the same plane, facing the same way, that can be seen
export const scan = (it, eps = .0007) => {
  const g = it.isObject3D ? it : build(it); g.updateMatrixWorld(true); const T = [], ms = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3();
  g.traverse(o => { if (!o.isMesh || o.isInstancedMesh || !seen(o) || [].concat(o.material).some(m => m.opacity < .3 || m.colorWrite === false || m.isShadowMaterial || m.visible === false) || !o.geometry.attributes.position) return; const i = ms.push(o) - 1, G = o.geometry, p = G.attributes.position, I = G.index, N = I ? I.count : p.count; const m = o.matrixWorld;
    for (let k = 0; k < N; k += 3) { const q = (z) => I ? I.getX(k + z) : k + z; a.fromBufferAttribute(p, q(0)).applyMatrix4(m); b.fromBufferAttribute(p, q(1)).applyMatrix4(m); c.fromBufferAttribute(p, q(2)).applyMatrix4(m); n.subVectors(b, a).cross(u.subVectors(c, a)); const A = n.length() / 2; if (A < 2e-5) continue; n.normalize(); T.push({ i, n: n.clone(), d: n.dot(a), p: [a.clone(), b.clone(), c.clone()], A }); } });
  const H = new Map(), key = (t, k) => [t.n.x, t.n.y, t.n.z].map(v => Math.round(v * 40)).join() + "|" + k; const out = new Map(), rc = new THREE.Raycaster(); 
  T.forEach((t) => { const k = Math.floor(t.d / .06); for (const j of [k - 1, k, k + 1]) for (const o of H.get(key(t, j)) || []) { if (o.i === t.i || ms[o.i].material === ms[t.i].material || t.n.dot(o.n) < .9995 || Math.abs(o.d - t.d) > .06) continue;
      const pk = Math.min(o.i, t.i) + "," + Math.max(o.i, t.i); const e = out.get(pk); if (e && e.vis) { }
      const X = Math.abs(t.n.y) > .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); const U = X.clone().cross(t.n).normalize(), V = t.n.clone().cross(U); const f = (p) => [p.dot(U), p.dot(V)];
      let P = t.p.map(f); const Q = o.p.map(f); if (area(Q) < 0) Q.reverse(); for (let z = 0; z < 3 && P.length; z++) P = clip(P, Q[z], Q[(z + 1) % 3]); const S = P.length > 2 ? Math.abs(area(P)) : 0; if (S < 2e-6) continue;
      const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length, pt = U.clone().multiplyScalar(cx).addScaledVector(V, cy).addScaledVector(t.n, Math.max(t.d, o.d) + .0009);
      { const q = pt.clone().addScaledVector(t.n, -(Math.max(t.d, o.d) + .0009) + t.d); if (Math.abs(o.n.dot(q) - o.d) > eps) continue; } const r0 = out.get(pk) || out.set(pk, { S: 0, pt, n: t.n, a: o.i, b: t.i }).get(pk); r0.S += S; if (S > (r0.big || 0)) { r0.big = S; r0.pt = pt; r0.n = t.n; } }
    const kk = key(t, k); (H.get(kk) || H.set(kk, []).get(kk)).push(t); });
  const res = []; for (const o of ms) if (o.geometry && !o.geometry.boundsTree) { try { const mat = o.material; o.geometry.boundsTree = new MeshBVH(o.geometry); } catch {} }
  for (const e of out.values()) { if (e.S < 3e-5) continue; let free = 0; for (const [x, y] of [[0, 0], [.7, 0], [-.7, 0], [0, .7], [0, -.7], [1.2, 1.2], [-1.2, 1.2]]) { const U = new THREE.Vector3(Math.abs(e.n.y) > .9 ? 1 : 0, Math.abs(e.n.y) > .9 ? 0 : 1, 0).cross(e.n).normalize(), V = e.n.clone().cross(U); rc.set(e.pt, e.n.clone().addScaledVector(U, x).addScaledVector(V, y).normalize()); rc.far = 3; if (!rc.intersectObjects(ms.map(o => { const q = new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial({ side: 2 })); q.matrixWorld.copy(o.matrixWorld); q.matrixAutoUpdate = false; return q; }), false).length) free++; }
    const col = (i) => { const m = ms[i].material; return (Array.isArray(m) ? m[0] : m).color?.getHexString?.() + "/" + ms[i].geometry.type.replace("Geometry", "") + (ms[i].name ? ":" + ms[i].name : "") + (() => { for (let p = ms[i]; p; p = p.parent) if (p.userData?.item || (p !== ms[i] && p.name)) return "@" + (p.name || p.userData.item); return ""; })(); };
    if (free) res.push({ cm2: +(e.S * 1e4).toFixed(1), at: e.pt.toArray().map(v => +v.toFixed(3)), n: e.n.toArray().map(v => +v.toFixed(1)), a: col(e.a), b: col(e.b), free }); }
  return res.sort((x, y) => y.cm2 - x.cm2);
};
// every piece of the library in every shape it can be made in
export function scanLibrary() {
  const bad = [];
  for (const kind of Object.keys(LIBRARY)) for (const it of [{ kind }, ...(OPTIONS[kind] || []).flatMap(([k, , vs]) => vs.filter((v) => v[0]).map((v) => ({ kind, opt: { [k]: v[0] } })))]) {
    for (const r of scan(it)) bad.push(`${kind} ${JSON.stringify(it.opt || {})} ${r.a} ~ ${r.b} at ${r.at}`);
  }
  return bad;
}

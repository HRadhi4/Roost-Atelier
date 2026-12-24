// The plot round the house: a lawn that reaches out of sight, paving along the walls, planted beds, a path of stone
// slabs to the front door, a drive to the car, a hedge and a timber fence, trees, and small lights that come on after
// sunset. Every part can be switched off in the home's settings (Garden). All copies of one thing are a single drawing.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// what kind of place the home stands in: the ground, the plants, what closes the plot, and the trees
export const PLACES_G = { green: "Green garden", desert: "Desert courtyard", patio: "Stone patio", nordic: "Nordic meadow" };
const CHARACTER = {
  green: { ground: "lawn", tones: [["#4F6E3B", "#6A8A4C", "#3E5930"], ["#6E8450", "#879B63", "#586C40"], ["#3F5F36", "#557A40", "#334D2C"], ["#7A8A3E", "#95A34F", "#5F6E30"]], wood: "#54402F", wall: false, hedge: "#24361E", trees: "mixed", flowers: ["#E9E2F2", "#D9B3E6", "#F0B7C2", "#F4D9A0"], fill: 1 },
  desert: { ground: "sand", tones: [["#8A9468", "#A3AB80", "#6F7852"], ["#7E8C74", "#9AA68E", "#64705B"], ["#6F7F52", "#8A9A68", "#586643"], ["#9A9560", "#B3AD78", "#7D784A"]], wood: "#D9CBB2", wall: true, hedge: "#5B6644", trees: "palm", flowers: ["#E2577A", "#F08A4B", "#E2577A", "#F3C64E"], fill: 0.55 },
  patio: { ground: "stone", tones: [["#4D6B45", "#66885A", "#3B5436"], ["#5E7A5A", "#78966F", "#4A6147"], ["#46633E", "#5F7F52", "#364D30"], ["#6C8054", "#86996B", "#566843"]], wood: "#8D8578", wall: true, hedge: "#2C4027", trees: "mixed", flowers: ["#F4F1EA", "#E9E2F2", "#F4F1EA", "#CFE0F2"], fill: 0.85 },
  nordic: { ground: "meadow", tones: [["#6C8A5C", "#88A574", "#56704A"], ["#8FA06A", "#A9B882", "#748455"], ["#557A5A", "#6E9471", "#446148"], ["#A39F6A", "#BDB884", "#878354"]], wood: "#2B2D31", wall: false, hedge: "#33472F", trees: "birch", flowers: ["#F6F4EC", "#8FA8E0", "#F4D25A", "#C98BD6"], fill: 0.9 },
};
export const PLOT_PARTS = { path: "Path to the front door", beds: "Plants along the house", hedge: "Hedge", fence: "Fence", trees: "Trees", drive: "Drive for the car", lights: "Garden lights after sunset", strings: "String lights" };
export const plotOn = (cfg, k) => cfg?.[k] !== false;

// where the path and the drive leave the house: a point on the outside of a wall and the way out
export function wayOut(b, x, y) { const d = [[Math.abs(y - b.y1), 0, 1], [Math.abs(x - b.x1), 1, 0], [Math.abs(x - b.x0), -1, 0], [Math.abs(y - b.y0), 0, -1]].sort((p, q) => p[0] - q[0])[0]; return [d[1], d[2]]; }
export function plotOf(b) { const m = Math.max(5, Math.min(7.5, Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.45)); return { x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m, m }; }

const box = (w, h, d, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };

// K: the tools of the engine (its garden light, plain and real materials, leaves)
export function addPlot(e, g, b, y, K) {
  const cfg = e.plan?.settings?.plot || {}, C = CHARACTER[cfg.kind] || CHARACTER.green, on = (k) => plotOn(cfg, k), P = plotOf(b), high = e.quality === "high", low = e.quality === "low", T = 0.95;
  let seed = Math.round((b.x1 - b.x0) * 97 + (b.y1 - b.y0) * 61) || 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const mark = (o) => { o.traverse((x) => { x.userData.noBake = true; x.userData.exterior = true; }); return o; };
  const lit = (color, rough = 0.9, extra = {}) => K.lit(new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra }));
  const add = (geo, mat, cast = true, to = g) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; to.add(mark(m)); return m; };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E3 = new THREE.Euler(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), col = new THREE.Color();
  const put = (x, yy, z, rx, ry, rz, s) => M.compose(P3.set(x, yy, z), Q.setFromEuler(E3.set(rx, ry, rz)), S3.setScalar(s)).clone();
  const inst = (geo, mat, list, cast, to = g) => { if (!list.length) return null; const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, col.set(c)); }); im.castShadow = !!cast; im.receiveShadow = true; to.add(mark(im)); return im; };
  const lamps = (e.gardenLamps = []); // { p, c, lm }: what the small garden lights give after sunset

  // ---- ways: the front door's path and the car's drive, as strips the beds, the hedge and the trees keep clear of
  const floor = e.floor, doors = (floor.openings || []).filter((o) => o.type === "door" && (o.main || Math.min(Math.abs(o.x - b.x0), Math.abs(o.x - b.x1), Math.abs(o.y - b.y0), Math.abs(o.y - b.y1)) < 0.25)), front = doors.find((o) => o.main) || doors[0];
  const ways = [], way = (x, z, w, kind) => { const [nx, nz] = wayOut(b, x, z), s = [nx ? (nx > 0 ? b.x1 : b.x0) : x, nz ? (nz > 0 ? b.y1 : b.y0) : z], to = nx ? (nx > 0 ? P.x1 : P.x0) : nz > 0 ? P.y1 : P.y0, len = Math.abs(to - (nx ? s[0] : s[1])) + 0.4; const q = { s, n: [nx, nz], w, len, kind }; ways.push(q); return q; };
  const path = front && on("path") ? way(front.x, front.y, 1.5, "path") : null;
  const garage = floor.rooms.find((r) => r.type === "garage"), car = [...(floor.devices || [])].find((d) => d.kind === "car");
  const at = car ? [car.x, car.y] : garage ? [garage.pts.reduce((a, p) => a + p[0], 0) / garage.pts.length, garage.pts.reduce((a, p) => a + p[1], 0) / garage.pts.length] : null;
  const drive = at && on("drive") ? way(at[0], at[1], 3.3, "drive") : null;
  const clear = (x, z, r = 0) => !ways.some((q) => { const dx = x - q.s[0], dz = z - q.s[1], a = dx * q.n[0] + dz * q.n[1], c = Math.abs(dx * q.n[1] - dz * q.n[0]); return a > -0.5 && a < q.len + 1 && c < q.w / 2 + 0.12 + r; });

  // ---- lawn, and the paving round the walls
  const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2, lawnGeo = new THREE.CircleGeometry(85, 96); lawnGeo.rotateX(-Math.PI / 2);
  { const p = lawnGeo.attributes.position, uv = lawnGeo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + cx, -(p.getZ(i) + cz)); }
  const lawn = new THREE.Mesh(lawnGeo, K.ground(C.ground)); lawn.name = C.ground === "lawn" || C.ground === "meadow" ? "lawn" : "soil"; lawn.position.set(cx, y - 0.02, cz); lawn.receiveShadow = true; g.add(mark(lawn));
  const paveM = K.paving(), gravel = lit("#4E493F", 1);
  { const s = new THREE.Shape([[b.x0 - T, b.y0 - T], [b.x1 + T, b.y0 - T], [b.x1 + T, b.y1 + T], [b.x0 - T, b.y1 + T]].map(([x, z]) => new THREE.Vector2(x, -z))), t = new THREE.ShapeGeometry(s); t.rotateX(-Math.PI / 2); t.translate(0, y - 0.012, 0); add(t, paveM, false); }

  // ---- the path: broad stone slabs on gravel, with a low light every few steps
  if (path) {
    const { s, n, len } = path, turn = n[0] ? 0 : Math.PI / 2, geos = [];
    for (let a = T + 0.45; a < len; a += 0.98) geos.push(box(0.84, 0.06, 1.3, s[0] + n[0] * a, y + 0.012, s[1] + n[1] * a, turn));
    if (geos.length) { const q = mergeGeometries(geos), pp = q.attributes.position, uv = q.attributes.uv; for (let i = 0; i < pp.count; i++) uv.setXY(i, pp.getX(i) * 1.7, pp.getZ(i) * 1.7); add(q, paveM, true); }
    const L = len - T, m = T + L / 2; add(box(L, 0.03, 1.52, s[0] + n[0] * m, y - 0.008, s[1] + n[1] * m, turn), gravel, false);
  }
  if (drive) {
    const { s, n, len } = drive, turn = n[0] ? 0 : Math.PI / 2, geos = [], conc = lit("#6E6B65", 0.92);
    for (let a = 0.1; a < len + 1.2; a += 1.62) for (const c of [-0.82, 0.82]) geos.push(box(1.58, 0.05, 1.58, s[0] + n[0] * (a + 0.8) + n[1] * c, y + 0.002, s[1] + n[1] * (a + 0.8) + n[0] * c, turn));
    add(mergeGeometries(geos), conc, false);
    const edge = []; for (const c of [-1.78, 1.78]) for (let a = 0.2; a < len + 1.2; a += 0.22) edge.push([put(s[0] + n[0] * a + n[1] * c, y + 0.012, s[1] + n[1] * a + n[0] * c, 0, turn + (rnd() - 0.5) * 0.06, 0, 1), ["#6F6A62", "#7D776D", "#655F57"][(rnd() * 3) | 0]]);
    inst(new THREE.BoxGeometry(0.19, 0.07, 0.17), lit("#ffffff", 0.95), edge, false);
  }

  // ---- plants: dark soil, full shrubs of many leaves, small columns at the corners, a few flowers
  const leaf = new THREE.BufferGeometry(); leaf.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0.021, 0.036, 0.007, 0, 0.082, 0, -0.021, 0.036, 0.007], 3)); leaf.setIndex([0, 1, 2, 0, 2, 3]); leaf.computeVertexNormals();
  const leafMat = K.lit(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.7, side: THREE.DoubleSide }), false, "leaf"), leaves = [], buds = [], cores = [];
  const TONES = C.tones;
  // a shrub is a few soft heaps grown together, thick with leaves, so its outline is never a ball
  const shrub = (x, z, r, tone, flower, n, tall = 1) => {
    const heaps = tall > 1.6 ? [0, 0.9, 1.7, 2.4].map((k, i) => [x, y + r * (0.7 + k * tall * 0.36), z, r * (1 - i * 0.17)]) : Array.from({ length: 4 }, (_, i) => { const a = i * 1.7 + rnd() * 1.4, d = i ? r * (0.45 + rnd() * 0.35) : 0, q = r * (i ? 0.55 + rnd() * 0.25 : 0.85); return [x + Math.cos(a) * d, y + q * 0.68, z + Math.sin(a) * d, q]; });
    for (const [hx, hy, hz, q0] of heaps) {
      cores.push([M.compose(P3.set(hx, hy, hz), Q.identity(), S3.set(q0 * 0.56, q0 * 0.52, q0 * 0.56)).clone(), tone[2]]);
      for (let i = Math.round(n / heaps.length); i > 0; i--) {
        const a = rnd() * 6.283, ry = 1 - rnd() * 1.72, q = Math.sqrt(Math.max(0, 1 - ry * ry)), f = 0.66 + rnd() * 0.42, ly = hy + ry * q0 * 0.92 * f; if (ly < y + 0.02) continue;
        leaves.push([put(hx + Math.cos(a) * q * q0 * f, ly, hz + Math.sin(a) * q * q0 * f, Math.acos(Math.max(-1, Math.min(1, ry))) * 0.75 + (rnd() - 0.5) * 1.1, -a + Math.PI / 2 + (rnd() - 0.5) * 1.4, 0, 0.9 + rnd() * 0.9), tone[f < 0.8 ? 2 : (rnd() * 2.6) | 0]]);
        if (flower && ry > 0.1 && f > 0.9 && rnd() < 0.2) buds.push([put(hx + Math.cos(a) * q * q0 * f * 1.05, ly + 0.03, hz + Math.sin(a) * q * q0 * f * 1.05, 0, 0, 0, 0.8 + rnd() * 0.8), flower]);
      }
    }
  };
  const D = 1.05, dens = high ? 1000 : low ? 130 : 760, soil = [];
  if (on("beds")) for (const [ax, c, a0, a1, nx, nz] of [[0, b.y1 + T, b.x0 - T, b.x1 + T, 0, 1], [0, b.y0 - T, b.x0 - T, b.x1 + T, 0, -1], [1, b.x1 + T, b.y0 - T, b.y1 + T, 1, 0], [1, b.x0 - T, b.y0 - T, b.y1 + T, -1, 0]]) {
    const spot = (t, d) => (ax ? [c + nx * d, t] : [t, c + nz * d]); let run = null;
    const flush = (t) => { if (run != null && t - run > 0.3) { const [x, z] = spot((run + t) / 2, D / 2); soil.push(ax ? box(D, 0.07, t - run, x, y, z) : box(t - run, 0.07, D, x, y, z)); } run = null; };
    for (let t = a0; t <= a1; t += 0.1) { const [x, z] = spot(t, D / 2); if (clear(x, z, 0.2)) run ??= t; else flush(t); } flush(a1);
    for (let t = a0 + 0.45; t < a1 - 0.3;) {
      const r = 0.24 + rnd() * 0.24, [x, z] = spot(t + r, 0.4 + rnd() * 0.3); t += r * 1.55 + rnd() * 0.25; if (!clear(x, z, r + 0.2) || rnd() > C.fill) continue;
      const tone = TONES[(rnd() * 4) | 0]; shrub(x, z, r, tone, rnd() < 0.3 && C.flowers[(rnd() * 4) | 0], Math.round(dens * (r / 0.3) ** 2));
      if (rnd() < 0.55) { const [x2, z2] = spot(t - r * 0.4, 0.82); if (clear(x2, z2, 0.4)) shrub(x2, z2, 0.15 + rnd() * 0.07, TONES[(rnd() * 4) | 0], null, Math.round(dens * 0.35)); }
    }
    for (const t of [a0 + 0.3, a1 - 0.3]) { const [x, z] = spot(t, 0.5); if (clear(x, z, 0.3) && !ax) shrub(x, z, 0.27, TONES[2], null, Math.round(dens * 1.5), 2.5); }
  }
  if (path) for (const c of [-1.12, 1.12]) { const x = path.s[0] + path.n[0] * (T + 0.5) + path.n[1] * c, z = path.s[1] + path.n[1] * (T + 0.5) + path.n[0] * c; shrub(x, z, 0.24, TONES[2], null, Math.round(dens * 1.4), 2.6); }
  if (soil.length) add(mergeGeometries(soil), lit("#3B2D22", 1), false);

  // ---- the four sides of the plot. A side between you and the house steps aside (see plotSides)
  const wood = lit(C.wood, 0.92), post = lit(C.wall ? "#B5AA98" : "#38291E", 0.95); e.plotSidesG = [];
  for (const [i, [ax, c, a0, a1, nx, nz]] of [[0, P.y0, P.x0, P.x1, 0, -1], [1, P.x0, P.y0, P.y1, -1, 0], [0, P.y1, P.x0, P.x1, 0, 1], [1, P.x1, P.y0, P.y1, 1, 0]].entries()) {
    const G = new THREE.Group(); G.userData.out = [nx, nz]; g.add(G); e.plotSidesG.push(G);
    const spot = (t, d = 0) => (ax ? [c + nx * d, t] : [t, c + nz * d]), slats = [], posts = [];
    const gate = ways.find((q) => q.n[0] === nx && q.n[1] === nz), runs = gate ? [[a0, (ax ? gate.s[1] : gate.s[0]) - gate.w / 2 - 0.25], [(ax ? gate.s[1] : gate.s[0]) + gate.w / 2 + 0.25, a1]] : [[a0, a1]];
    const fenceHere = on("fence") && (i !== 1 || !on("hedge")), hedgeHere = on("hedge") && (i === 1 || i === 3 || !on("fence"));
    for (const [r0, r1] of runs) {
      if (r1 - r0 < 0.6) continue;
      if (fenceHere && C.wall) {
        // a plastered wall with a pale coping
        const [x, z] = spot((r0 + r1) / 2, 0.38), L = r1 - r0; slats.push(ax ? box(0.2, 1.35, L, x, y + 0.67, z) : box(L, 1.35, 0.2, x, y + 0.67, z)); posts.push(ax ? box(0.28, 0.07, L + 0.06, x, y + 1.38, z) : box(L + 0.06, 0.07, 0.28, x, y + 1.38, z));
      } else if (fenceHere) {
        const [x, z] = spot((r0 + r1) / 2, 0.35); for (let k = 0; k < 9; k++) slats.push(ax ? box(0.03, 0.15, r1 - r0, x, y + 0.13 + k * 0.178, z) : box(r1 - r0, 0.15, 0.03, x, y + 0.13 + k * 0.178, z));
        const n = Math.max(1, Math.round((r1 - r0) / 2)); for (let k = 0; k <= n; k++) { const [px, pz] = spot(r0 + ((r1 - r0) * k) / n, 0.4); posts.push(box(0.09, 1.72, 0.09, px, y + 0.86, pz)); }
      }
      if (hedgeHere) {
        const h = 1.15, w = 0.7, L = r1 - r0, [x, z] = spot((r0 + r1) / 2, -0.35), hl = [], N = Math.round(L * (high ? 1050 : low ? 60 : 600)), tone = TONES[2];
        add(ax ? box(w * 0.86, h * 0.95, L, x, y + h * 0.47, z) : box(L, h * 0.95, w * 0.86, x, y + h * 0.47, z), lit(C.hedge, 1), true, G);
        for (let k = 0; k < N; k++) {
          const t = r0 + rnd() * L, f = rnd() * (2 * h + w), wob = 0.045 * Math.sin(t * 3.1) + 0.04 * Math.sin(t * 7.7 + f * 5) + (rnd() - 0.5) * 0.06; let d, hh, tilt;
          if (f < h) { d = -w / 2 - wob; hh = f; tilt = -1.3; } else if (f < h + w) { d = f - h - w / 2; hh = h + wob; tilt = 0; } else { d = w / 2 + wob; hh = f - h - w; tilt = 1.3; }
          const [lx, lz] = spot(t, -0.35 + d); hl.push([put(lx, y + hh, lz, tilt * (ax ? 0 : 1) * (nz || 1) + (rnd() - 0.5) * 1.2, rnd() * 6.3, tilt * (ax ? -1 : 0) * (nx || 1) + (rnd() - 0.5) * 1.2, 0.8 + rnd() * 0.8), tone[(rnd() * 3) | 0]]);
        }
        inst(leaf, leafMat, hl, false, G);
      }
    }
    if (slats.length) add(mergeGeometries(slats), wood, true, G); if (posts.length) add(mergeGeometries(posts), post, true, G);
    // string lights from post to post along the timber fence
    if (fenceHere && on("strings") && on("lights")) {
      const bulbs = [], wire = []; for (const [r0, r1] of runs) { const n = Math.max(1, Math.round((r1 - r0) / 3)); for (let k = 0; k < n; k++) for (let j = 0; j < 9; j++) { const u = j / 9, t = r0 + ((r1 - r0) * (k + u)) / n, sag = 0.34 * 4 * u * (1 - u), [x, z] = spot(t, 0.18), yy = y + 1.95 - sag; bulbs.push([put(x, yy, z, 0, 0, 0, 1), "#ffffff"]); wire.push(ax ? box(0.008, 0.008, (r1 - r0) / n / 9 + 0.02, x, yy + 0.035, z) : box((r1 - r0) / n / 9 + 0.02, 0.008, 0.008, x, yy + 0.035, z)); } for (let k = 0; k <= n; k++) { const [x, z] = spot(r0 + ((r1 - r0) * k) / n, 0.3); wire.push(box(0.04, 0.4, 0.04, x, y + 1.82, z)); } }
      if (wire.length) add(mergeGeometries(wire), post, false, G); const im = inst(new THREE.IcosahedronGeometry(0.032, 1), (e._stringM ||= new THREE.MeshStandardMaterial({ color: "#3a3024", emissive: "#FFC27A", emissiveIntensity: 0, roughness: 0.4 })), bulbs, false, G); if (im) im.name = "nightGlow";
    }
  }
  if (cores.length) inst(new THREE.IcosahedronGeometry(1, 2), lit("#ffffff", 1), cores, true); inst(leaf, leafMat, leaves, high);
  if (buds.length) inst(new THREE.IcosahedronGeometry(0.03, 0), lit("#ffffff", 0.8), buds, false);

  // ---- low lights along the path and at two trees
  const black = lit("#17181B", 0.5), glowM = (e._pathM ||= new THREE.MeshStandardMaterial({ color: "#5b5040", emissive: "#FFD7A0", emissiveIntensity: 0, roughness: 0.4 }));
  const spots = []; if (path && on("lights")) for (let a = T + 1.5, k = 0; a < path.len - 0.3; a += 1.9, k++) { const c = (k % 2 ? 1 : -1) * 1.02; spots.push([path.s[0] + path.n[0] * a + path.n[1] * c, path.s[1] + path.n[1] * a + path.n[0] * c]); }
  if (spots.length) {
    const body = [], ring = []; for (const [x, z] of spots) { const c1 = new THREE.CylinderGeometry(0.045, 0.045, 0.5, 14), c2 = new THREE.CylinderGeometry(0.052, 0.052, 0.035, 14), c3 = new THREE.CylinderGeometry(0.036, 0.036, 0.08, 14); c1.translate(x, y + 0.25, z); c2.translate(x, y + 0.6, z); c3.translate(x, y + 0.54, z); body.push(c1, c2); ring.push(c3); lamps.push({ p: [x, y + 0.52, z], c: "#FFCF96", lm: 300 }); }
    add(mergeGeometries(body), black, true); const r = add(mergeGeometries(ring), glowM, false); r.name = "nightGlow";
  }
  // ---- trees: in the corners of the plot, and more of them behind it so the home stands in a place, not on a tray
  const trees = []; if (on("trees")) {
    const m = P.m, inn = [[P.x0 + m * 0.42, P.y0 + m * 0.42], [P.x1 - m * 0.42, P.y0 + m * 0.42], [P.x0 + m * 0.42, P.y1 - m * 0.42], [P.x1 - m * 0.42, P.y1 - m * 0.42]].filter(([x, z]) => clear(x, z, 1)).slice(0, 3);
    for (const p of inn) trees.push([...p, true]); for (let i = 0; i < 40 && trees.length < (low ? 6 : 11); i++) { const a = rnd() * 6.283, x = cx + Math.cos(a) * ((P.x1 - P.x0) / 2 + 3 + rnd() * 9), z = cz + Math.sin(a) * ((P.y1 - P.y0) / 2 + 3 + rnd() * 9); if (x > P.x0 - 1.8 && x < P.x1 + 1.8 && z > P.y0 - 1.8 && z < P.y1 + 1.8) continue; if (trees.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3.6) || !clear(x, z, 1.5)) continue; trees.push([x, z, false]); }
    if (on("lights")) for (const [x, z] of inn.slice(0, 2)) { const dx = Math.sign(cx - x) * 0.55, dz = Math.sign(cz - z) * 0.35; const c = new THREE.CylinderGeometry(0.05, 0.06, 0.09, 14); c.translate(x + dx, y + 0.04, z + dz); add(c, black, false); const l = new THREE.CylinderGeometry(0.04, 0.04, 0.012, 14); l.translate(x + dx, y + 0.09, z + dz); add(l, glowM, false).name = "nightGlow"; lamps.push({ p: [x + dx, y + 0.12, z + dz], c: "#FFC98A", lm: 620 }); }
  }
  return Object.assign(trees, { kind: C.trees });
}

// What fills an opening in a wall: windows, sliding doors, doors and archways, in the style that was chosen.
//   op.style   window: "" side-hung, "slide", "fixed"       door: "" panelled, "flat", "glass", "half", "louvre"
//   op.panes   how many panes next to each other (window, slider)
//   op.bars    "", "grid", "vertical", "horizontal" · op.glass "", "tinted", "frosted" · op.round an arched top (window, archway)
//   op.handle  metal colour · op.frame and op.leaf colours
import * as THREE from "three";
import { solid, metal, wood, glass, fabric } from "./materials.js";

export const WINDOW_STYLES = [["", "Side-hung"], ["slide", "Sliding"], ["fixed", "Fixed"]];
export const DOOR_STYLES = [["", "Panelled"], ["flat", "Flat"], ["glass", "Glass"], ["half", "Half glass"], ["louvre", "Louvred"]];
export const BAR_STYLES = [["", "None"], ["grid", "Grid"], ["vertical", "Upright bars"], ["horizontal", "Level bars"]];
export const GLASS_STYLES = [["", "Clear"], ["tinted", "Tinted"], ["frosted", "Frosted"]];

const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
export function paneMaterial(kind) {
  const m = kind === "frosted" ? new THREE.MeshPhysicalMaterial({ color: "#EEF3F4", roughness: 0.85, transparent: true, opacity: 0.86, clearcoat: 0.25 })
    : kind === "tinted" ? solid("#4A5157", { rough: 0.05, transmission: 0.6, opacity: 0.62, side: THREE.DoubleSide }).clone() : glass().clone();
  m.side = THREE.DoubleSide; m.userData.shared = false; return m;
}
const frameMat = (c, glassy) => (String(c).startsWith("wood:") ? wood(c.slice(5)) : glassy ? metal(c, 0.4) : solid(c, { rough: 0.6 }));
// one framed pane, centred on cx, cy
function pane(g, w, h, fr, gl, bars, cx = 0, cy = 0, z = 0, fw = 0.03) {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, h - 0.02), gl); p.position.set(cx, cy, z); p.userData.glass = true; g.add(p);
  for (const [w2, h2, x, y] of [[w, fw, 0, h / 2 - fw / 2], [w, fw, 0, -h / 2 + fw / 2], [fw, h - fw * 2, w / 2 - fw / 2, 0], [fw, h - fw * 2, -w / 2 + fw / 2, 0]]) g.add(box(w2, h2, 0.035, fr, cx + x, cy + y, z));
  const iw = w - fw * 2, ih = h - fw * 2, nx = bars === "grid" ? Math.max(2, Math.round(iw / 0.34)) : bars === "vertical" ? Math.max(2, Math.round(iw / 0.2)) : 1, ny = bars === "grid" ? Math.max(2, Math.round(ih / 0.4)) : bars === "horizontal" ? Math.max(2, Math.round(ih / 0.4)) : 1;
  for (let i = 1; i < nx; i++) g.add(box(0.016, ih, 0.022, fr, cx - iw / 2 + (i * iw) / nx, cy, z));
  for (let i = 1; i < ny; i++) g.add(box(iw, 0.016, 0.022, fr, cx, cy - ih / 2 + (i * ih) / ny, z));
}
function handle(hinge, x, side, lw, hm) {
  // the lever and the turn of the lock are parts of their own: the lever is pressed when the door opens
  const hx = -side * (lw - 0.15), lever = new THREE.Group(), turn = new THREE.Group(); lever.name = "lever"; lever.position.set(hx, 1.0, 0); turn.name = "turn"; turn.position.set(hx, 0.9, 0); hinge.add(lever, turn);
  for (const fz of [-1, 1]) {
    const add = (geo, rx, rz, px, py, pz, to = hinge) => { const m = new THREE.Mesh(geo, hm); m.rotation.set(rx, 0, rz); m.position.set(px - to.position.x * (to !== hinge), py - (to === hinge ? 0 : to.position.y), pz); to.add(m); };
    add(new THREE.CylinderGeometry(0.026, 0.026, 0.008, 28), Math.PI / 2, 0, hx, 1.0, fz * 0.034); add(new THREE.CylinderGeometry(0.008, 0.008, 0.045, 14), Math.PI / 2, 0, hx, 1.0, fz * 0.055, lever);
    add(new THREE.CapsuleGeometry(0.0085, 0.105, 6, 14), 0, Math.PI / 2, hx + side * 0.05, 1.0, fz * 0.076, lever); add(new THREE.CylinderGeometry(0.017, 0.017, 0.007, 24), Math.PI / 2, 0, hx, 0.9, fz * 0.033); add(new THREE.BoxGeometry(0.006, 0.022, 0.012), 0, 0, hx, 0.9, fz * 0.041, turn);
  }
}
export function fillOpening(g, op, width, t, { matL, matR, seg = () => 4 } = {}) {
  const fw = 0.05, top = op.sill + op.height, glassy = op.type === "window" || op.type === "slider", H = op.height, cy = op.sill + H / 2;
  const fr = op.frame ? frameMat(op.frame, glassy) : glassy ? metal("#2B2D33", 0.4) : solid("#F3F1EC", { rough: 0.6 });
  if (op.type !== "arch") {
    for (const s of [-1, 1]) { const f = box(fw, H, t + 0.02, fr, s * (width / 2 - fw / 2), cy, 0); f.castShadow = true; g.add(f); }
    g.add(box(width, fw, t + 0.02, fr, 0, top - fw / 2, 0));
  }
  if (op.type === "window") {
    // the sill sits just above the wall under the window (never at exactly the same height, which flickers) and is
    // split into small pieces so its stored light is smooth instead of dark blotches from its hidden ends
    const sill = new THREE.Mesh(new THREE.BoxGeometry(width, 0.03, t + 0.08, seg(width) * 2, 1, 2), solid("#EDEAE4", { rough: 0.3 })); sill.position.set(0, op.sill + 0.005, 0); g.add(sill);
  }
  if (glassy) {
    const inner = width - fw * 2, ph = H - fw * 2, slide = op.type === "slider" || op.style === "slide", n = Math.max(slide ? 2 : 1, Math.min(6, op.panes || (op.type === "slider" ? 2 : width > 1.2 ? 2 : 1))), pw = inner / n, gl = paneMaterial(op.glass);
    for (let i = 0; i < n; i++) {
      const x = -inner / 2 + (i + 0.5) * pw;
      if (slide) { // the first pane slides behind the others
        const p = new THREE.Group(); p.position.set(x, cy, i % 2 ? 0.022 : -0.022); p.name = i === 0 ? "slideL" : "slideR"; pane(p, pw + (n > 1 ? 0.03 : 0), ph, fr, gl, op.bars, 0, 0, 0, op.type === "slider" ? 0.045 : 0.035); g.add(p);
      } else if (op.style === "fixed") pane(g, pw, ph, fr, gl, op.bars, x, cy, 0);
      else { // hinged at the side it is nearest to
        const side = n === 1 ? (op.swing >= 0 ? -1 : 1) : i < n / 2 ? -1 : 1, h = new THREE.Group(); h.position.set(x + (side * pw) / 2, cy, 0); h.name = "sash"; h.userData.side = side; h.userData.swing = op.swing >= 0 ? 1 : -1; pane(h, pw, ph, fr, gl, op.bars, (-side * pw) / 2, 0, 0); g.add(h);
      }
    }
  } else if (op.type === "door") {
    const leaves = op.double ? [[-1, width / 2], [1, width / 2]] : [[op.swing >= 0 ? -1 : 1, width]];
    const mat = op.leaf ? frameMat(op.leaf, false) : op.main ? wood("walnut") : solid("#F7F5F1", { rough: 0.5 }), hm = metal(op.handle || "#C9A35A", 0.28), k = op.style || "";
    for (const [side, lw] of leaves) {
      const h = new THREE.Group(), pw = lw - fw * (op.double ? 1 : 2), ph = H - fw, cx = (-side * pw) / 2; h.position.set(side * (width / 2 - fw), 0, 0); h.name = "leaf"; h.userData.side = side; h.userData.swing = op.swing >= 0 ? 1 : -1;
      const solidPart = (y0, y1) => { const m = box(pw, y1 - y0, 0.04, mat, cx, (y0 + y1) / 2, 0); m.castShadow = m.receiveShadow = true; h.add(m); };
      const raised = (x, y, w, hh) => { for (const fz of [-1, 1]) { const m = box(w, hh, 0.012, mat, x, y, fz * 0.024); m.receiveShadow = true; h.add(m); } };
      const framed = (y0, y1) => { // stiles and rails round an open field
        const s = 0.1; for (const q of [-1, 1]) { const m = box(s, y1 - y0, 0.04, mat, cx + q * (pw / 2 - s / 2), (y0 + y1) / 2, 0); m.castShadow = true; h.add(m); } for (const y of [y0 + s / 2, y1 - s / 2]) h.add(box(pw - s * 2, s, 0.04, mat, cx, y, 0)); return [pw - s * 2, y1 - y0 - s * 2]; };
      const cols = pw > 0.6 ? 2 : 1, cw = (pw - 0.1 * (cols + 1)) / cols;
      if (k === "glass" || k === "half") { const y0 = k === "half" ? ph * 0.45 : 0; if (y0) { solidPart(0, y0); for (let c = 0; c < cols; c++) raised(cx - pw / 2 + 0.1 + cw / 2 + c * (cw + 0.1), y0 / 2, cw, y0 - 0.24); } const [w2, h2] = framed(y0, ph); pane(h, w2, h2, mat, paneMaterial(op.glass), op.bars, cx, (y0 + ph) / 2, 0, 0.014); }
      else if (k === "louvre") { const [w2, h2] = framed(0, ph), n = Math.round(h2 / 0.055); for (let i = 0; i < n; i++) { const m = box(w2, 0.052, 0.008, mat, cx, 0.1 + ((i + 0.5) * h2) / n, 0); m.rotation.x = -0.75; m.castShadow = true; h.add(m); } }
      else { solidPart(0, ph); if (!k) for (const [y0, hh] of [[0.14, ph * 0.3], [0.14 + ph * 0.3 + 0.1, ph - ph * 0.3 - 0.36]]) for (let c = 0; c < cols; c++) raised(cx - pw / 2 + 0.1 + cw / 2 + c * (cw + 0.1), y0 + hh / 2, cw, hh); }
      handle(h, 0, side, lw, hm); g.add(h);
    }
  }
  // an arched top: the wall fills the two upper corners, and the frame follows the curve
  if (op.round && glassy !== (op.type === "arch") && op.type !== "slider" && matL && !op.full) {
    const r = Math.min(width / 2, H * 0.45), W = width / 2, pts = (s) => { const sh = new THREE.Shape(); sh.moveTo(s * W, -r); for (let i = 0; i <= 24; i++) { const a = (i / 24) * (Math.PI / 2); sh.lineTo(s * W * Math.cos(a), -r + r * Math.sin(a)); } sh.lineTo(s * W, 0); sh.closePath(); return sh; };
    for (const s of [-1, 1]) for (const [m, z] of [[matL, 0], [matR || matL, -t / 2 - 0.0005]]) { const e = new THREE.Mesh(new THREE.ExtrudeGeometry(pts(s), { depth: t / 2 + 0.0005, bevelEnabled: false }), m); e.position.set(0, top, z); e.castShadow = e.receiveShadow = true; g.add(e); }
    if (op.type === "window") { const c = new THREE.EllipseCurve(0, 0, W - 0.02, r - 0.02, 0, Math.PI), q = c.getPoints(40).map((p) => new THREE.Vector3(p.x, top - r + p.y, 0)), geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 48, 0.024, 8); for (const z of [-t / 2, t / 2]) { const f = new THREE.Mesh(geo, fr); f.position.z = z; g.add(f); } }
  }
}

// ---------------------------------------------------------------- what hangs in front of a window
export const CURTAIN_STYLES = [["", "Curtains"], ["sheer", "Sheer"], ["double", "Curtains and sheer"], ["roller", "Roller blind"], ["roman", "Roman blind"], ["venetian", "Slatted blind"]];
export const DROPS = new Set(["roller", "roman", "venetian"]); // these go up, not to the sides
const cloth = (v, def) => { v = v || def; if (v.includes("|")) { const [p, a, b] = v.split("|"); return fabric(a, p, b); } return fabric(v); };
export function curtainCloth(style, v) {
  const m = (style === "venetian" ? (String(v || "").startsWith("wood:") ? wood(v.slice(5)) : solid(String(v || "#F2EFE8").split("|")[1] || v || "#F2EFE8", { rough: 0.5 })) : cloth(String(v || "").startsWith("wood:") ? "" : v, style === "sheer" ? "#FBFAF6" : style === "roller" || style === "roman" ? "#D9D0C0" : "#E6DCCB")).clone();
  m.side = THREE.DoubleSide; m.userData = { ...m.userData, shared: false }; if (style === "sheer") { m.transparent = true; m.opacity = 0.5; m.depthWrite = false; } return m;
}
// a blind that is drawn up: one group hanging from its rail, with everything that must move in it
export function blind(style, width, drop, mat) {
  const g = new THREE.Group(), slats = []; let hem = null, sheet = null;
  if (style === "roller") { sheet = new THREE.Mesh(new THREE.PlaneGeometry(width, 1), mat); sheet.geometry.translate(0, -0.5, 0); const uv = sheet.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * drop); g.add(sheet); const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, width + 0.02, 24), mat); roll.rotation.z = Math.PI / 2; g.add(roll); hem = new THREE.Mesh(new THREE.BoxGeometry(width, 0.03, 0.014), mat); g.add(hem); }
  else { const n = style === "roman" ? Math.max(3, Math.round(drop / 0.3)) : Math.max(8, Math.round(drop / 0.045)); for (let i = 0; i < n; i++) { const m = new THREE.Mesh(style === "roman" ? new THREE.BoxGeometry(width, drop / n, 0.012) : new THREE.BoxGeometry(width, 0.003, 0.048), mat); slats.push(m); g.add(m); } }
  // o: 0 down, 1 up
  const set = (o) => {
    if (sheet) { const L = Math.max(0.05, drop * (1 - o * 0.95)); sheet.scale.y = L; hem.position.y = -L; }
    else if (style === "roman") { const n = slats.length, h = drop / n, k = 1 - o * 0.84; slats.forEach((m, i) => { m.position.set(0, -(i + 0.5) * h * k - 0.02, 0.012 + 0.05 * o * (i % 2 ? 1 : 0.6)); m.rotation.x = 0.0 + 1.1 * Math.min(1, o * 1.6) * (i % 2 ? 1 : -1); }); }
    else { const n = slats.length; slats.forEach((m, i) => { m.position.y = -((i + 1) * drop * (1 - o * 0.86)) / n; m.rotation.x = 1.05 * (1 - Math.min(1, o * 2.2)); }); }
  };
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); set(0); return { g, set };
}

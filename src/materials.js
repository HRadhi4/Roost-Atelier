// Real-looking finishes: painted in code (wood planks, tiles, marble, fabric weave), replaced by real scanned
// textures from Home Assistant when they are there.
// Each finish has a colour map, a roughness map and a bump (normal) map, so light reflects like the real thing.
import * as THREE from "three";

const SIZE = 512;
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const cache = new Map();

function canvas(w = SIZE, h = SIZE) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

// height (grey canvas) -> normal map canvas
function normalFrom(hc, strength = 2) {
  const w = hc.width, h = hc.height, src = hc.getContext("2d").getImageData(0, 0, w, h).data;
  const out = canvas(w, h), ctx = out.getContext("2d"), img = ctx.createImageData(w, h), d = img.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (-dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function tex(c, srgb, repeatM) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.userData.tile = repeatM;
  if (repeatM) t.repeat.set(1 / repeatM, 1 / repeatM);
  return t;
}

// ------------------------------------------------------------- painters: (colour ctx, rough ctx, height ctx, w, h)
function planks(base, vary, { plank = 8, herring = false } = {}) {
  return (c, r, hgt, w, h) => {
    const pw = w / plank;
    c.fillStyle = base; c.fillRect(0, 0, w, h); r.fillStyle = "#8a8a8a"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, w, h);
    const [br, bg, bb] = hex(base);
    const board = (x, y, bw, bh, angle = 0) => {
      c.save(); r.save(); hgt.save();
      for (const k of [c, r, hgt]) { k.translate(x, y); k.rotate(angle); }
      const v = 1 + (rnd() - 0.5) * vary;
      c.fillStyle = rgb(br * v, bg * v, bb * v); c.fillRect(0, 0, bw, bh);
      for (let i = 0; i < 6; i++) { const cx = rnd() * bw; c.strokeStyle = `rgba(${br * 0.6},${bg * 0.52},${bb * 0.45},${0.05 + rnd() * 0.06})`; c.lineWidth = 2 + rnd() * 5; c.beginPath(); c.ellipse(cx, bh * rnd(), bw * (0.15 + rnd() * 0.3), bh * (0.25 + rnd() * 0.4), 0, 0, Math.PI * 2); c.stroke(); }
      for (let i = 0; i < 46; i++) {
        const gx = rnd() * bw, a = 0.04 + rnd() * 0.08;
        c.strokeStyle = `rgba(${br * 0.55},${bg * 0.5},${bb * 0.45},${a})`; c.lineWidth = 0.6 + rnd() * 1.6;
        c.beginPath(); c.moveTo(gx, 0); c.bezierCurveTo(gx + (rnd() - 0.5) * 10, bh * 0.33, gx + (rnd() - 0.5) * 10, bh * 0.66, gx + (rnd() - 0.5) * 6, bh); c.stroke();
      }
      if (rnd() < 0.35) { c.fillStyle = `rgba(${br * 0.5},${bg * 0.45},${bb * 0.4},0.25)`; c.beginPath(); c.ellipse(rnd() * bw, rnd() * bh, 3 + rnd() * 4, 6 + rnd() * 8, 0, 0, Math.PI * 2); c.fill(); }
      r.fillStyle = `rgb(${110 + rnd() * 40},${110 + rnd() * 40},${110 + rnd() * 40})`; r.fillRect(0, 0, bw, bh);
      hgt.fillStyle = "#909090"; hgt.fillRect(1, 1, bw - 2, bh - 2);
      for (const k of [c, hgt]) { k.fillStyle = k === c ? "rgba(30,18,10,.55)" : "#303030"; k.fillRect(0, 0, bw, 1.5); k.fillRect(0, 0, 1.5, bh); }
      c.restore(); r.restore(); hgt.restore();
    };
    if (herring) {
      const bw = w / 16, bh = bw * 4;
      for (let y = -bh; y < h + bh; y += bw * 2) for (let x = -bh; x < w + bh; x += bw * 2) {
        board(x, y, bw, bh, -Math.PI / 4); board(x + bw * 1.414, y, bw, bh, Math.PI / 4);
      }
    } else {
      for (let i = 0; i < plank; i++) {
        let y = -rnd() * h;
        while (y < h) { const len = h * (0.35 + rnd() * 0.5); board(i * pw, y, pw, len); y += len; }
      }
    }
  };
}
function tiles(base, grout, n, vary = 0.05, { veins = 0 } = {}) {
  return (c, r, hgt, w, h) => {
    const s = w / n, [br, bg, bb] = hex(base);
    c.fillStyle = grout; c.fillRect(0, 0, w, h); r.fillStyle = "#c8c8c8"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#505050"; hgt.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 1 + (rnd() - 0.5) * vary;
      c.fillStyle = rgb(br * v, bg * v, bb * v); c.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3);
      r.fillStyle = "#3a3a3a"; r.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3);
      hgt.fillStyle = "#9a9a9a"; hgt.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3);
    }
    if (veins) marbleVeins(c, w, h, veins);
    speckle(c, w, h, 0.04);
  };
}
function marbleVeins(c, w, h, n) {
  for (let k = 0; k < n; k++) {
    c.strokeStyle = `rgba(120,118,122,${0.08 + rnd() * 0.18})`; c.lineWidth = 0.5 + rnd() * 2.2;
    let x = rnd() * w, y = 0; c.beginPath(); c.moveTo(x, y);
    while (y < h) { x += (rnd() - 0.45) * 40; y += 10 + rnd() * 30; c.lineTo(x, y); }
    c.stroke();
  }
}
function speckle(c, w, h, a) { for (let i = 0; i < w * h * 0.02; i++) { c.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 0},${rnd() > 0.5 ? 255 : 0},${rnd() > 0.5 ? 255 : 0},${a * rnd()})`; c.fillRect(rnd() * w, rnd() * h, 1, 1); } }
function flat(base, rough = "#d0d0d0", noise = 0.03) {
  return (c, r, hgt, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h); r.fillStyle = rough; r.fillRect(0, 0, w, h); hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h * 0.05; i++) { const v = rnd(); hgt.fillStyle = `rgba(${v * 255},${v * 255},${v * 255},.15)`; hgt.fillRect(rnd() * w, rnd() * h, 2, 2); }
    speckle(c, w, h, noise);
  };
}
function weave(base) {
  return (c, r, hgt, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h); r.fillStyle = "#f0f0f0"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, w, h);
    // the yarn is never one flat colour: soft lighter and darker places, as in a real melange cloth
    for (let i = 0; i < 90; i++) { const x = rnd() * w, y = rnd() * h, q = 30 + rnd() * 90, t = rnd() > 0.5 ? 255 : 0; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const a = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, q); a.addColorStop(0, `rgba(${t},${t},${t},.016)`); a.addColorStop(1, `rgba(${t},${t},${t},0)`); c.fillStyle = a; c.fillRect(x + ox - q, y + oy - q, q * 2, q * 2); } }
    const s = 4;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
      const on = ((x / s) + (y / s)) % 2 === 0, v = on ? 175 : 95;
      hgt.fillStyle = `rgb(${v},${v},${v})`; hgt.fillRect(x, y, s, s);
      c.fillStyle = `rgba(${on ? 255 : 0},${on ? 255 : 0},${on ? 255 : 0},${0.05 + rnd() * 0.09})`; c.fillRect(x, y, s, s);
      if (rnd() < 0.08) { const t = rnd() > 0.5 ? 255 : 0; c.fillStyle = `rgba(${t},${t},${t},${0.05 + rnd() * 0.06})`; c.fillRect(x, y, s * (1 + rnd() * 6), 1); }
    }
  };
}
function grass() {
  return (c, r, hgt, w, h) => {
    c.fillStyle = "#5A6B3C"; c.fillRect(0, 0, w, h); r.fillStyle = "#f2f2f2"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#606060"; hgt.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const g = 84 + rnd() * 62; c.strokeStyle = `rgba(${g * (0.72 + rnd() * 0.22)},${g},${g * (0.4 + rnd() * 0.14)},.6)`; const x = rnd() * w, y = rnd() * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rnd() - 0.5) * 3, y - 3 - rnd() * 5); c.stroke(); hgt.fillStyle = "#c0c0c0"; hgt.fillRect(x, y - 2, 1, 3); }
  };
}

const hex = (h) => { const n = parseInt(h.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb = (r, g, b) => `rgb(${Math.max(0, Math.min(255, r | 0))},${Math.max(0, Math.min(255, g | 0))},${Math.max(0, Math.min(255, b | 0))})`;

// name: [label, painter, tile size in metres, roughness scale, metalness, extra]
export const FLOORS = {
  oak: ["Light oak", planks("#B98A5E", 0.18), 1.6, 0.55],
  walnut: ["Walnut", planks("#6A4630", 0.2), 1.6, 0.5],
  darkoak: ["Dark oak planks", planks("#3D2C22", 0.16), 1.6, 0.5],
  herringbone: ["Herringbone oak", planks("#B38459", 0.2, { herring: true }), 1.2, 0.5],
  porcelain: ["Grey porcelain 60×60", tiles("#C9C6C0", "#9A968F", 4, 0.06), 2.4, 0.3],
  sand: ["Sand stone 60×60", tiles("#D8C7A6", "#A8977A", 4, 0.08), 2.4, 0.6],
  marble: ["White marble", tiles("#ECEAE6", "#C9C6C0", 2, 0.03, { veins: 26 }), 2.4, 0.18],
  terrazzo: ["Terrazzo", flat("#DCD6CC", "#909090", 0.25), 1.0, 0.3],
  concrete: ["Polished concrete", flat("#9E9C98", "#9a9a9a", 0.05), 2.0, 0.38],
  carpet: ["Carpet", weave("#A69C8E"), 0.5, 1.0],
  deck: ["Outdoor deck", planks("#8A6B4E", 0.25, { plank: 6 }), 1.8, 0.85],
  grass: ["Grass", grass(), 1.5, 1.0],
};
export const WALLS = {
  "warm-white": ["Warm white", "#F3EFE8"], "pure-white": ["White", "#FAFAF8"], greige: ["Greige", "#D9D1C5"], sand: ["Sand", "#E5D6BD"],
  sage: ["Sage", "#B9C4B0"], olive: ["Soft olive", "#95A083"], sky: ["Soft blue", "#C9D6E2"], blush: ["Blush", "#E9D3CC"], charcoal: ["Charcoal", "#4A4B50"], navy: ["Navy", "#2E3A57"],
};
export const FABRICS = {
  linen: "#D8CFC0", grey: "#8E8C92", charcoal: "#45464C", navy: "#2F3E5C", sage: "#8FA08A", terracotta: "#B8674A", mustard: "#C9A040", blush: "#D9AFA3", cream: "#EEE6D8", plum: "#6A4766",
};

// wallpapers, painted in code: thin stripes, a geometric trellis, woven grasscloth and a classic damask-like pattern
function stripes(base, line) {
  return (c, r, hgt, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h); r.fillStyle = "#d8d8d8"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, w, h);
    const n = 16, s = w / n;
    for (let i = 0; i < n; i++) { c.fillStyle = i % 2 ? line : base; c.fillRect(i * s, 0, s * (i % 2 ? 0.35 : 1), h); hgt.fillStyle = i % 2 ? "#8a8a8a" : "#808080"; hgt.fillRect(i * s, 0, s * 0.35, h); }
    speckle(c, w, h, 0.02);
  };
}
function trellis(base, line) {
  return (c, r, hgt, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h); r.fillStyle = "#d8d8d8"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, w, h);
    const n = 6, s = w / n;
    for (const k of [c, hgt]) {
      k.strokeStyle = k === c ? line : "#9a9a9a"; k.lineWidth = 3;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { k.beginPath(); k.ellipse(i * s, j * s, s * 0.36, s * 0.5, 0, 0, Math.PI * 2); k.stroke(); }
    }
    speckle(c, w, h, 0.02);
  };
}
function grasscloth(base) {
  return (c, r, hgt, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h); r.fillStyle = "#f0f0f0"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, w, h);
    const [br, bg, bb] = hex(base);
    for (let y = 0; y < h; y += 2) { const v = 0.85 + rnd() * 0.3; c.fillStyle = rgb(br * v, bg * v, bb * v); c.fillRect(0, y, w, 1 + rnd() * 2); hgt.fillStyle = `rgb(${100 + rnd() * 80},${100 + rnd() * 80},${100 + rnd() * 80})`; hgt.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += w / 8) { c.fillStyle = "rgba(0,0,0,.05)"; c.fillRect(x, 0, 1, h); }
  };
}
function damask(base, line) {
  return (c, r, hgt, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h); r.fillStyle = "#cfcfcf"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, w, h);
    const n = 4, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (const k of [c, hgt]) {
      const x = i * s + (j % 2 ? s / 2 : 0), y = j * s; k.fillStyle = k === c ? line : "#8e8e8e";
      k.beginPath(); k.moveTo(x, y - s * 0.32); k.bezierCurveTo(x + s * 0.3, y - s * 0.1, x + s * 0.18, y + s * 0.2, x, y + s * 0.32); k.bezierCurveTo(x - s * 0.18, y + s * 0.2, x - s * 0.3, y - s * 0.1, x, y - s * 0.32); k.fill();
      k.beginPath(); k.arc(x, y, s * 0.06, 0, Math.PI * 2); k.fillStyle = k === c ? base : "#7a7a7a"; k.fill();
    }
    speckle(c, w, h, 0.02);
  };
}
function stone(base) {
  return (c, r, hgt, w, h) => {
    c.fillStyle = "#6f6a62"; c.fillRect(0, 0, w, h); r.fillStyle = "#e8e8e8"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#303030"; hgt.fillRect(0, 0, w, h);
    const [br, bg, bb] = hex(base); let y = 0;
    while (y < h) { const rh = 18 + rnd() * 26; let x = -rnd() * 60; while (x < w) { const rw = 40 + rnd() * 90, v = 0.8 + rnd() * 0.35; c.fillStyle = rgb(br * v, bg * v, bb * v); c.fillRect(x + 2, y + 2, rw - 4, rh - 4); hgt.fillStyle = `rgb(${150 + rnd() * 60},${150 + rnd() * 60},${150 + rnd() * 60})`; hgt.fillRect(x + 2, y + 2, rw - 4, rh - 4); x += rw; } y += rh; }
    speckle(c, w, h, 0.06);
  };
}
// finishes for one wall of a room (a feature wall): paint colours, wallpapers, stone and marble, or panelling that is built
// in front of the wall ("slats" and "panels" keep a paint colour behind them)
export const FEATURES = {
  "wp-stripe": ["Striped wallpaper", stripes("#E9E3D8", "#CFC4B2"), 1.0],
  "wp-trellis": ["Trellis wallpaper", trellis("#E7E9E4", "#A9B3A2"), 0.8],
  "wp-damask": ["Classic wallpaper", damask("#D9CBB4", "#BFAE90"), 0.8],
  "wp-grass": ["Grasscloth", grasscloth("#C9B793"), 1.2],
  stone: ["Stone cladding", stone("#B7A58A"), 1.6],
  "marble-wall": ["Marble slabs", tiles("#EEECE8", "#D9D6D0", 1, 0.02, { veins: 30 }), 1.4],
  slats: ["Wood slats", null], panels: ["Classic panels", null],
};

function painted(key, painter, size = SIZE) {
  if (cache.has(key)) return cache.get(key);
  const c = canvas(size, size), r = canvas(size, size), h = canvas(size, size);
  seed = [...key].reduce((a, ch) => a + ch.charCodeAt(0) * 31, 7);
  const k = size / SIZE; for (const x of [c, r, h]) x.getContext("2d").scale(k, k);
  painter(c.getContext("2d"), r.getContext("2d"), h.getContext("2d"), SIZE, SIZE);
  const out = { map: c, rough: r, normal: normalFrom(h, 2.2) };
  cache.set(key, out);
  return out;
}

// Real scanned textures (Poly Haven, CC0), kept in Home Assistant once downloaded: [texture, size in metres, tint].
// (the scanned lawn is half dry; a light tint makes it a watered garden lawn)
// Until one has arrived (or without internet the first time) the painted one above is used.
export const REAL = {
  oak: ["laminate_floor_02", 1.7], walnut: ["wood_floor", 1.7], herringbone: ["herringbone_parquet", 3.4], porcelain: ["large_floor_tiles_02", 3.0],
  marble: ["marble_01", 1.5], deck: ["wood_planks", 1.5], grass: ["leafy_grass", 2.0, "#b4d68e"], terrace: ["patterned_paving_02", 1.8],
};
// how deep each surface's relief is (metres): the joints between tiles, boards and paving stones really sink in
const DEPTH = { laminate_floor_02: 0.0015, wood_floor: 0.0025, herringbone_parquet: 0.0025, large_floor_tiles_02: 0.003, marble_01: 0.0015, wood_planks: 0.006, patterned_paving_02: 0.012, marble_tiles: 0.003 };
// real wood for furniture, by kind (scanned veneers: grain, pores and the way light catches them)
const WOOD_REAL = { oak: ["oak_veneer_01", 1.0], walnut: ["walnut_veneer", 1.0], ash: ["plywood", 1.2], ebony: ["wood_table_001", 1.0] };
let realSource = null; const realWait = new Map(), realListeners = new Set();
// fetch(texture, map) -> Promise<Blob | null>; set by whatever knows how to reach Home Assistant
const realLater = [];
export function setTextureSource(fn) { const first = !realSource; realSource = fn; if (first) for (const [f2, m, name] of realLater.splice(0)) f2(m, name); }
export function onTextures(fn) { realListeners.add(fn); return () => realListeners.delete(fn); }
function realImage(id, kind) {
  const k = `${id}/${kind}`;
  if (!realWait.has(k)) realWait.set(k, (async () => { try { const b = await realSource?.(id, kind); return b ? await createImageBitmap(b, { imageOrientation: "flipY" }) : null; } catch (e) { return null; } })());
  return realWait.get(k);
}
// swap a material's painted maps for the real ones as they arrive
const realTex = new Map();
// spec: [texture, size in metres, tint]; reliefOnly keeps the material's own colour (only the surface relief and
// its shine are real)
function useReal(m, name, spec, reliefOnly = false, strength = 1) {
  const r = spec || REAL[name]; if (!r) return; if (!realSource) { realLater.push([useReal, m, name, spec, reliefOnly, strength]); return; }
  const [id, size, tint] = r, depth = DEPTH[id] || 0;
  // one texture per picture and size, shared by every material that uses it (never disposed with one of them)
  const put = (slot, img, srgb) => {
    if (!img) return null; const key = `${id}|${slot}|${size}|${srgb}`;
    let t = realTex.get(key); if (!t || t.image !== img) { t = new THREE.Texture(img); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / size, 1 / size); t.userData.tile = size; t.userData.shared = true; t.needsUpdate = true; realTex.set(key, t); }
    if (slot) { if (m[slot] && !m[slot].userData?.shared) m[slot].dispose(); m[slot] = t; } return t;
  };
  Promise.all([reliefOnly ? null : realImage(id, "diff"), realImage(id, "nor"), realImage(id, "rough"), depth ? realImage(id, "disp") : null]).then(([d, n, ro, h]) => {
    if (!n || (!reliefOnly && !d)) return;
    if (!reliefOnly) { put("map", d, true); m.color?.set(tint || "#ffffff"); }
    put("normalMap", n, false); put("roughnessMap", ro, false);
    // a relief map (height): the surface looks deep at a glancing angle, with no extra triangles
    if (h) m.userData.pom = { tex: put(null, h, false), scale: depth / size };
    m.userData.tile = size; if (!reliefOnly) m.roughness = 1; m.normalScale?.set(strength, strength); m.needsUpdate = true;
    if (m.userData.pom) pomHook(m);
    for (const fn of realListeners) fn(m);
  });
}
// Relief (parallax) mapping: each pixel looks up how deep the surface is under it and shifts the textures,
// so tiles, boards and paving have real depth (joints sink in, edges catch the light) on a flat floor.
export function pomPatch(sh, m) {
  const P = m.userData?.pom; if (!P || !P.tex?.isTexture || !m.map) return;
  sh.uniforms.pomMap = { value: P.tex }; sh.uniforms.pomScale = { value: P.scale };
  const fn = `uniform sampler2D pomMap; uniform float pomScale;
vec2 pomUv( vec2 uv ) {
  vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 st0 = dFdx( uv ), st1 = dFdy( uv );
  vec3 N = normalize( vNormal ); if ( ! gl_FrontFacing ) N = - N;
  vec3 q1p = cross( q1, N ), q0p = cross( N, q0 ), T = q1p * st0.x + q0p * st1.x, Bt = q1p * st0.y + q0p * st1.y;
  float det = max( dot( T, T ), dot( Bt, Bt ) ); if ( det <= 0.0 ) return uv; float sc = inversesqrt( det ); T *= sc; Bt *= sc;
  vec3 V = normalize( vViewPosition ); vec3 vt = vec3( dot( V, T ), dot( V, Bt ), dot( V, N ) );
  if ( vt.z <= 0.05 ) return uv;
  float layers = mix( 28.0, 10.0, clamp( vt.z, 0.0, 1.0 ) ), dl = 1.0 / layers;
  vec2 dP = vt.xy / vt.z * pomScale / layers, gx = dFdx( uv ), gy = dFdy( uv );
  vec2 cuv = uv; float cl = 0.0, ch = 1.0 - textureGrad( pomMap, cuv, gx, gy ).r;
  for ( int i = 0; i < 28; i ++ ) { if ( cl >= ch ) break; cuv -= dP; ch = 1.0 - textureGrad( pomMap, cuv, gx, gy ).r; cl += dl; }
  vec2 puv = cuv + dP; float a = ch - cl, b = ( 1.0 - textureGrad( pomMap, puv, gx, gy ).r ) - cl + dl;
  return mix( cuv, puv, clamp( a / ( a - b + 1e-5 ), 0.0, 1.0 ) );
}`;
  // (placed just before main: it reads the view position and normal, which are declared after the common part)
  sh.fragmentShader = sh.fragmentShader.replace("void main() {", fn + "\nvoid main() {")
    // the shifted look-ups keep the sharpness of the unshifted ones (the shift jumps at every joint; left alone
    // the graphics chip would blur the whole floor to one flat colour)
    .replace("#include <map_fragment>", "vec2 pomOff = pomUv( vMapUv ) - vMapUv;\n" + THREE.ShaderChunk.map_fragment.replace("texture2D( map, vMapUv )", "textureGrad( map, vMapUv + pomOff, dFdx( vMapUv ), dFdy( vMapUv ) )"))
    .replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replaceAll("texture2D( normalMap, vNormalMapUv )", "textureGrad( normalMap, vNormalMapUv + pomOff, dFdx( vNormalMapUv ), dFdy( vNormalMapUv ) )"))
    .replace("#include <roughnessmap_fragment>", THREE.ShaderChunk.roughnessmap_fragment.replace("texture2D( roughnessMap, vRoughnessMapUv )", "textureGrad( roughnessMap, vRoughnessMapUv + pomOff, dFdx( vRoughnessMapUv ), dFdy( vRoughnessMapUv ) )"));
}
// a material with no shader changes of its own gets the relief straight away
function pomHook(m) {
  if (m.userData.pomHooked || m.userData.garden) return; m.userData.pomHooked = true;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); pomPatch(sh, m); };
  m.customProgramCacheKey = () => `${prevKey?.call(m) || ""}|pom`;
}
// the fine grain of real plaster on every wall (only its relief, the wall keeps its own colour)
let plasterRelief = null;
function plasterOn(m) {
  if (!realSource) { realLater.push([plasterOn, m]); return; }
  (plasterRelief ||= realImage("white_plaster_02", "nor")).then((img) => { if (!img) return; const t = new THREE.Texture(img); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1); t.userData.tile = 1; t.needsUpdate = true; m.normalMap = t; m.normalScale.set(0.35, 0.35); m.userData.tile = 1; m.map = null; m.needsUpdate = true; for (const fn of realListeners) fn(m); });
}

// the weave of real linen on upholstery, cushions and rugs (only its relief: each piece keeps its own colour)
let linenRelief = null;
function linenOn(m) {
  if (!realSource) { realLater.push([linenOn, m]); return; }
  (linenRelief ||= realImage("rough_linen", "nor")).then((img) => { if (!img) return; const t = new THREE.Texture(img); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(1 / 0.45, 1 / 0.45); t.userData.tile = 0.45; t.needsUpdate = true; m.normalMap = t; m.normalScale.set(0.6, 0.6); m.userData.tile = 0.45; m.needsUpdate = true; for (const fn of realListeners) fn(m); });
}

const matCache = new Map();
export function floorMaterial(name) {
  if (String(name).startsWith("own:")) return ownMaterial(name.slice(4));
  const k = `floor:${name}`;
  if (matCache.has(k)) return matCache.get(k);
  const def = FLOORS[name] || FLOORS.oak;
  const p = painted(k, def[1], 1024);
  const m = new THREE.MeshPhysicalMaterial({
    map: tex(p.map, true, def[2]), roughnessMap: tex(p.rough, false, def[2]), normalMap: tex(p.normal, false, def[2]),
    roughness: def[3], metalness: 0, clearcoat: name === "grass" || name === "carpet" ? 0 : def[3] < 0.5 ? 0.55 : def[3] < 0.62 ? 0.32 : 0.06, clearcoatRoughness: def[3] < 0.5 ? 0.12 : 0.24, envMapIntensity: 0.9,
  });
  m.normalScale.set(0.6, 0.6);
  m.userData.tile = def[2];
  m.userData.shared = true; matCache.set(k, m);
  useReal(m, name);
  return m;
}
// the paving of the terrace and paths in the garden
export function terraceMaterial() {
  const k = "floor:terrace"; if (matCache.has(k)) return matCache.get(k);
  const m = floorMaterial("sand").clone(); m.userData.shared = true; matCache.set(k, m); useReal(m, "terrace"); return m;
}
// the lawn and the paving of the garden, in calmer colours than indoors
export function groundMaterial(kind) {
  const k = `floor:ground-${kind}`; if (matCache.has(k)) return matCache.get(k);
  // [the texture it is made from, its colour when that is drawn, its colour when that is the real one]
  const G = { lawn: ["grass", "#6F9A62", "#76a068"], meadow: ["grass", "#8C9A5E", "#a3a869"], sand: ["concrete", "#D8BE94", "#d9bd92"], stone: ["porcelain", "#B0A898", "#b3ab9c"], paving: ["porcelain", "#C2B8A7", "#cbc1b0"] }, [src, c0, c1] = G[kind] || G.lawn, m = floorMaterial(src).clone(); m.userData = { shared: true, tile: floorMaterial(src).userData.tile }; m.color.set(c0); m.clearcoat = 0; m.roughness = 1; matCache.set(k, m);
  if (REAL[src]) useReal(m, null, [REAL[src][0], REAL[src][1], c1]); return m;
}
export function wallMaterial(name) {
  const k = `wall:${name}`;
  if (matCache.has(k)) return matCache.get(k);
  const col = (WALLS[name] || [null, name && name.startsWith("#") ? name : "#F3EFE8"])[1];
  const p = painted("wall-plaster", flat("#ffffff", "#e6e6e6", 0.01));
  const m = new THREE.MeshStandardMaterial({ color: col, map: tex(p.map, true, 2), normalMap: tex(p.normal, false, 2), roughness: 0.92, envMapIntensity: 0.4 });
  m.normalScale.set(0.15, 0.15);
  m.userData.tile = 2;
  m.userData.shared = true; matCache.set(k, m);
  plasterOn(m);
  return m;
}
// kinds of cloth: [name, size of the pattern in metres, does it have a second colour]
export const PATTERNS = { velvet: ["Velvet", 0.3], leather: ["Leather", 0.3], boucle: ["Bouclé", 0.35], quilt: ["Quilted", 0.24], stripe: ["Stripes", 0.16, 1], check: ["Checks", 0.16, 1], herringbone: ["Herringbone", 0.13, 1], dots: ["Dots", 0.12, 1] };
export function fabric(color = "#8E8C92", pattern = "", color2 = "#F2EDE3") {
  if (PATTERNS[pattern]) return patterned(color, pattern, color2);
  const k = `fabric:${color}`;
  if (matCache.has(k)) return matCache.get(k);
  const p = painted("fabric", weave("#ffffff"));
  const m = new THREE.MeshPhysicalMaterial({ color, map: tex(p.map, true, 0.3), normalMap: tex(p.normal, false, 0.3), roughness: 0.95, sheen: 0.6, sheenRoughness: 0.8, sheenColor: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.4) });
  m.normalScale.set(0.7, 0.7);
  m.userData.tile = 0.3;
  m.userData.shared = true; matCache.set(k, m); linenOn(m);
  return m;
}
// the thick looped pile of a rug
function patterned(color, pattern, color2) {
  const two = PATTERNS[pattern][2], T = PATTERNS[pattern][1], k = `fabric:${color}:${pattern}:${two ? color2 : ""}`; if (matCache.has(k)) return matCache.get(k);
  const light = new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.4), done = (m) => { m.userData.tile = T; m.userData.shared = true; m.userData.cloth = true; matCache.set(k, m); return m; };
  if (pattern === "velvet") return done(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color).multiplyScalar(0.8), roughness: 0.62, sheen: 1, sheenRoughness: 0.32, sheenColor: light }));
  if (pattern === "boucle") { const m = pileCloth(color).clone(); return done(m); }
  const p = painted(`cloth:${pattern}:${two ? color + color2 : ""}`, (c, r, h, W, H) => {
    r.fillStyle = "#ffffff"; r.fillRect(0, 0, W, H); h.fillStyle = "#808080"; h.fillRect(0, 0, W, H); c.fillStyle = two ? color : "#ffffff"; c.fillRect(0, 0, W, H);
    if (pattern === "leather") for (let i = 0; i < 5200; i++) { const x = rnd() * W, y = rnd() * H, q = 1.5 + rnd() * 4, v = 90 + rnd() * 90; h.strokeStyle = `rgba(${v},${v},${v},.5)`; h.lineWidth = 1.2; h.beginPath(); h.ellipse(x, y, q, q * 0.7, rnd() * 3, 0, 7); h.stroke(); }
    if (pattern === "quilt") { // puffed diamonds between lines of stitching
      const im = h.getImageData(0, 0, W, H), d = im.data; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = Math.abs(Math.sin(Math.PI * (x / W + y / H) * 2)), b = Math.abs(Math.sin(Math.PI * (x / W - y / H) * 2)), v = 60 + 190 * Math.pow(a * b, 0.35), i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; } h.putImageData(im, 0, 0);
    }
    c.fillStyle = color2;
    if (pattern === "stripe") for (let i = 0; i < 2; i++) { c.fillRect((i * W) / 2, 0, W / 4, H); }
    if (pattern === "check") { c.globalAlpha = 0.55; for (let i = 0; i < 2; i++) { c.fillRect((i * W) / 2, 0, W / 4, H); c.fillRect(0, (i * H) / 2, W, H / 4); } c.globalAlpha = 1; }
    if (pattern === "dots") for (const [x, y] of [[0.25, 0.25], [0.75, 0.75]]) { c.beginPath(); c.arc(x * W, y * H, W * 0.085, 0, 7); c.fill(); }
    if (pattern === "herringbone") { c.strokeStyle = color2; c.lineWidth = W / 26; for (let i = -8; i < 16; i++) { const y = (i * H) / 8; c.beginPath(); c.moveTo(0, y); c.lineTo(W / 2, y + H / 2); c.lineTo(W, y); c.stroke(); } }
  });
  const m = new THREE.MeshPhysicalMaterial({ color: two ? "#ffffff" : color, map: two ? tex(p.map, true, T) : null, normalMap: two ? null : tex(p.normal, false, T), roughness: pattern === "leather" ? 0.46 : 0.94, clearcoat: pattern === "leather" ? 0.12 : 0, clearcoatRoughness: 0.5, sheen: pattern === "leather" ? 0.05 : 0.5, sheenRoughness: 0.8, sheenColor: light });
  if (pattern === "leather") m.normalScale.set(0.35, 0.35); if (pattern === "quilt") m.normalScale.set(1.3, 1.3);
  done(m); if (two) linenOn(m); return m;
}
export function pileCloth(color = "#B9AE9C") {
  const k = `pile:${color}`; if (matCache.has(k)) return matCache.get(k);
  const p = painted("pile", (c, r, hgt, w, h) => { c.fillStyle = "#f4f4f4"; c.fillRect(0, 0, w, h); r.fillStyle = "#ffffff"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#404040"; hgt.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { const x = rnd() * w, y = rnd() * h, q = 2 + rnd() * 3.5, v = 110 + rnd() * 130; hgt.fillStyle = `rgba(${v},${v},${v},.8)`; hgt.beginPath(); hgt.arc(x, y, q, 0, 7); hgt.fill(); const t = 200 + rnd() * 55; c.fillStyle = `rgba(${t},${t},${t},.35)`; c.beginPath(); c.arc(x, y, q, 0, 7); c.fill(); } });
  const m = new THREE.MeshPhysicalMaterial({ color, map: tex(p.map, true, 0.35), normalMap: tex(p.normal, false, 0.35), roughness: 1, sheen: 0.8, sheenRoughness: 0.7, sheenColor: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.3) });
  m.normalScale.set(0.9, 0.9); m.userData.tile = 0.35; m.userData.shared = true; matCache.set(k, m); useReal(m, null, ["curly_teddy_natural", 0.6], true, 1.1); return m;
}
export function wood(kind = "oak", color) {
  const k = `wood:${kind}:${color || ""}`;
  if (matCache.has(k)) return matCache.get(k);
  const base = { oak: "#B98A5E", pine: "#BE8146", walnut: "#6A4630", ash: "#D2B48E", ebony: "#3A2A22", white: "#EDEAE4" }[kind] || kind;
  const p = painted(`woodgrain:${base}`, kind === "white" ? flat(base, "#8a8a8a", 0.006) : planks(base, 0.08, { plank: 2 }));
  const m = new THREE.MeshPhysicalMaterial({ color: color || "#ffffff", map: tex(p.map, true, 1.2), roughnessMap: tex(p.rough, false, 1.2), roughness: 0.5, clearcoat: kind === "white" ? 0.35 : 0.42, clearcoatRoughness: kind === "white" ? 0.28 : 0.22 });
  m.userData.tile = 1.2; m.userData.wood = true;
  m.userData.shared = true; matCache.set(k, m);
  // real scanned wood (its own colour, unless a colour was chosen: then only its grain and relief)
  if (kind === "pine") { useReal(m, null, WOOD_REAL.oak, true, 0.8); }
  else if (WOOD_REAL[kind]) useReal(m, null, WOOD_REAL[kind], !!color, 0.8);
  else useReal(m, null, ["painted_plaster_wall", 1.5], true, 0.25);
  return m;
}
export const WOODS = { oak: ["Light oak", "#B98A5E"], pine: ["Honey pine", "#BE8146"], ash: ["Ash", "#D2B48E"], walnut: ["Walnut", "#6A4630"], ebony: ["Dark wood", "#3A2A22"], white: ["White", "#EDEAE4"] };
export const METALS = { "#1B1B1F": "Black metal", "#C9A35A": "Brass", "#E6E8EB": "Chrome", "#8A7F72": "Bronze" };
export function solid(color, { rough = 0.5, metal = 0, clear = 0, emissive, emissiveIntensity = 0, transmission = 0, opacity = 1, side } = {}) {
  const k = `solid:${color}:${rough}:${metal}:${clear}:${emissive}:${transmission}:${opacity}:${side}`;
  if (matCache.has(k)) return matCache.get(k);
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, clearcoat: clear, transparent: opacity < 1, opacity });
  if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = emissiveIntensity; }
  if (transmission) { m.transmission = transmission; m.thickness = 0.01; m.ior = 1.5; }
  if (side) m.side = side;
  m.userData.shared = true; matCache.set(k, m);
  // painted and lacquered surfaces are never perfectly flat: a faint real relief and uneven shine
  if (!metal && !transmission && opacity >= 1 && !emissive && rough >= 0.2) useReal(m, null, ["painted_plaster_wall", 1.5], true, 0.12);
  return m;
}
// a finish on one wall (wallpaper, stone, marble); a paint colour name or #colour falls back to a painted wall
export function featureMaterial(name) {
  if (String(name).startsWith("own:")) return ownMaterial(name.slice(4));
  const def = FEATURES[name]; if (!def || !def[1]) return wallMaterial(name);
  const k = `feature:${name}`; if (matCache.has(k)) return matCache.get(k);
  const p = painted(k, def[1], 1024);
  const m = new THREE.MeshStandardMaterial({ map: tex(p.map, true, def[2]), roughnessMap: tex(p.rough, false, def[2]), normalMap: tex(p.normal, false, def[2]), roughness: name === "marble-wall" ? 0.25 : 0.85, envMapIntensity: 0.5 });
  m.normalScale.set(0.5, 0.5); m.userData.tile = def[2]; m.userData.shared = true; matCache.set(k, m);
  return m;
}
// your own materials: a photo of a tile, wood, stone or fabric uploaded to Home Assistant, repeated every `size` metres
const ownDefs = new Map(); let ownSource = null; const ownLater = [];
export function setOwnMaterials(list = [], source) {
  for (const m of list) ownDefs.set(m.id, m);
  if (source) { ownSource = source; for (const f of ownLater.splice(0)) f(); }
}
export const ownList = () => [...ownDefs.values()];
export function ownMaterial(id) {
  const def = ownDefs.get(id) || { id, size: 1 }, k = `own:${id}:${def.size}`;
  if (matCache.has(k)) return matCache.get(k);
  const m = new THREE.MeshPhysicalMaterial({ color: "#cfcac2", roughness: def.rough ?? 0.6, clearcoat: def.shine ? 0.4 : 0, sheen: def.kind === "fabric" ? 0.5 : 0 });
  m.userData.tile = def.size || 1; m.userData.own = id; m.userData.shared = true; matCache.set(k, m);
  const load = () => ownSource?.(def.file || id).then((b) => b && createImageBitmap(b, { imageOrientation: "flipY" })).then((img) => {
    if (!img) return; const t = new THREE.Texture(img); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1 / (def.size || 1), 1 / (def.size || 1)); t.userData.tile = def.size || 1; t.needsUpdate = true;
    m.map = t; m.color.set("#ffffff"); m.needsUpdate = true; for (const fn of realListeners) fn(m);
  }).catch(() => {});
  if (ownSource) load(); else ownLater.push(load);
  return m;
}
// a small picture of a finish, for the buttons that pick it
export function featureSwatch(name) {
  const def = FEATURES[name]; if (!def?.[1]) return null;
  const k = `swatch:${name}`; if (cache.has(k)) return cache.get(k);
  const p = painted(`feature:${name}`, def[1]), c = canvas(64, 64); c.getContext("2d").drawImage(p.map, 0, 0, 64, 64);
  const url = c.toDataURL("image/jpeg", 0.8); cache.set(k, url); return url;
}

// a stone worktop: pale marble with soft clouds and thin veins, polished
// worktops: white marble, or the same veined stone in other colours
export const STONES = { white: ["White marble", "#F1EEE9"], beige: ["Beige marble", "#E2CFAE"], grey: ["Grey marble", "#8F9196"], black: ["Black marble", "#2A2A2D"], green: ["Green marble", "#4C6355"] };
export function stoneTop(kind = "white") {
  if (kind !== "white") { const hue = STONES[kind]?.[1] || kind, q = `stone:${hue}`; if (matCache.has(q)) return matCache.get(q); const m = new THREE.MeshPhysicalMaterial({ color: hue, map: stoneTop().map, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.08 }); m.userData.tile = 1.4; m.userData.shared = true; matCache.set(q, m); useReal(m, null, ["marble_01", 1.6, hue]); return m; }
  const k = "stone:top"; if (matCache.has(k)) return matCache.get(k);
  const p = painted(k, (c, r, hgt, w, h) => { flat("#EFECE7", "#404040", 0.01)(c, r, hgt, w, h); for (let i = 0; i < 26; i++) { const x = rnd() * w, y = rnd() * h, q = 60 + rnd() * 120, a = c.createRadialGradient(x, y, 0, x, y, q); a.addColorStop(0, "rgba(168,164,160,.07)"); a.addColorStop(1, "rgba(168,164,160,0)"); c.fillStyle = a; c.fillRect(0, 0, w, h); } marbleVeins(c, w, h, 9); }, 1024);
  const m = new THREE.MeshPhysicalMaterial({ map: tex(p.map, true, 1.4), roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.08 }); m.userData.tile = 1.4; m.userData.shared = true; matCache.set(k, m); useReal(m, null, ["marble_01", 1.6]); return m;
}
// small glazed wall tiles, laid like bricks
export function tileWall() {
  const k = "tile:wall"; if (matCache.has(k)) return matCache.get(k);
  const p = painted(k, (c, r, hgt, w, h) => {
    c.fillStyle = "#CFCAC2"; c.fillRect(0, 0, w, h); r.fillStyle = "#c0c0c0"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#404040"; hgt.fillRect(0, 0, w, h);
    const tw = w / 3, th = h / 8; for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const x = i * tw + (j % 2 ? tw / 2 : 0), v = 238 + rnd() * 12; c.fillStyle = rgb(v, v - 2, v - 7); c.fillRect(x + 2, j * th + 2, tw - 4, th - 4); r.fillStyle = "#303030"; r.fillRect(x + 2, j * th + 2, tw - 4, th - 4); hgt.fillStyle = "#808080"; hgt.fillRect(x + 2, j * th + 2, tw - 4, th - 4); hgt.fillStyle = "#a0a0a0"; hgt.fillRect(x + 5, j * th + 5, tw - 10, th - 10); }
  });
  const m = new THREE.MeshPhysicalMaterial({ map: tex(p.map, true, 0.6), normalMap: tex(p.normal, false, 0.6), roughnessMap: tex(p.rough, false, 0.6), roughness: 1, clearcoat: 0.5, clearcoatRoughness: 0.1 }); m.normalScale.set(0.4, 0.4); m.userData.tile = 0.6; m.userData.shared = true; matCache.set(k, m); useReal(m, null, ["long_white_tiles", 1.2]); return m;
}

export const glass = () => solid("#DDEBF2", { rough: 0.04, transmission: 0.95, opacity: 0.35, side: THREE.DoubleSide });
export const metal = (c = "#1B1B1F", rough = 0.35) => solid(c, { rough, metal: 1 });
export const brass = () => solid("#C9A35A", { rough: 0.3, metal: 1 });
// brushed steel: fine lines in one direction, so light stretches across it the way it does on a real fridge or hood
export function steel(c = "#C9CCD1", up = true) {
  const k = `steel:${c}:${up}`; if (matCache.has(k)) return matCache.get(k);
  const p = painted(`brushed:${up}`, (a, r, hgt, w, h) => { a.fillStyle = "#fff"; a.fillRect(0, 0, w, h); r.fillStyle = "#9a9a9a"; r.fillRect(0, 0, w, h); hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { const v = 120 + rnd() * 90, q = rnd() * w, l = 60 + rnd() * 300, s = rnd() * h; for (const [x, al] of [[r, 0.35], [hgt, 0.25]]) { x.fillStyle = `rgba(${v},${v},${v},${al})`; up ? x.fillRect(q, s, 1, l) : x.fillRect(s, q, l, 1); } } });
  const m = new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.92, roughness: 0.52, roughnessMap: tex(p.rough, false, 0.4), normalMap: tex(p.normal, false, 0.4), anisotropy: 0.65, anisotropyRotation: up ? Math.PI / 2 : 0 });
  m.normalScale.set(0.12, 0.12); m.userData.tile = 0.4; m.userData.shared = true; matCache.set(k, m); return m;
}
export const chrome = () => solid("#E6E8EB", { rough: 0.12, metal: 1 });
export const porcelain = () => solid("#FBFBFA", { rough: 0.12, clear: 0.6 });

// Fit a material's map to an object size in metres (UVs are in metres on Atelier geometry).
export function tileFor(m) { return m.userData?.tile || 1; }
export function swatchColor(kind, name) {
  if (kind === "floor") { if (String(name).startsWith("own:")) return "#B8B2A8"; const d = FLOORS[name]; if (!d) return "#B98A5E"; const p = painted(`floor:${name}`, d[1]); const x = p.map.getContext("2d").getImageData(SIZE / 2, SIZE / 2, 1, 1).data; return rgb(x[0], x[1], x[2]); }
  return (WALLS[name] || [0, "#F3EFE8"])[1];
}
export function swatchCanvas(name) { const d = FLOORS[name]; return d ? painted(`floor:${name}`, d[1]).map : null; }

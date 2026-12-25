// The 3D home: builds the model from the plan, lights it like the real thing, and keeps it smooth.
// It only draws when something changes (or moves), lowers its sharpness while you drag, and can refine
// into a photo-real image when left alone (photo mode).
import { DrawnStyle } from "./drawn.js";
import { PixelArt, PIXEL_YARD } from "./pixelart.js";
import { addPlot, plotOn } from "./garden.js";
import { Overlay } from "./overlay.js";
import { airRibbons, AIR, SunBeams, WET, fallOf } from "./effects.js";
import { LineStyle } from "./linedraw.js";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

// Real skies photographed as panoramas (day, sunset, night): they light the rooms and show in reflections
// average brightness of a sky picture (to scale it to the real sky)
function skyMean(d) {
  let sum = 0, cnt = 0; const half = d instanceof Uint16Array, f = (v) => (half ? THREE.DataUtils.fromHalfFloat(v) : v);
  for (let i = 0; i < d.length; i += 4 * 37) { sum += 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]); cnt++; }
  return sum / Math.max(1, cnt);
}
// the sun's own disc in a sky photo is thousands of times brighter than the sky: the photos already have their own sun
// (placed where the real sun is now), so the disc is calmed down to the brightest sky round it. Returns plain numbers.
function calmSun(d) {
  const half = d instanceof Uint16Array, f = (v) => (half ? THREE.DataUtils.fromHalfFloat(v) : v), out = new Float32Array(d.length);
  for (let i = 0; i < d.length; i++) out[i] = f(d[i]);
  const ls = []; for (let i = 0; i < out.length; i += 4 * 23) ls.push(0.2126 * out[i] + 0.7152 * out[i + 1] + 0.0722 * out[i + 2]);
  ls.sort((a, b) => a - b); const cap = 1.5 * (ls[Math.floor(ls.length * 0.995)] || 1);
  for (let i = 0; i < out.length; i += 4) { const l = 0.2126 * out[i] + 0.7152 * out[i + 1] + 0.0722 * out[i + 2]; if (l > cap) { const k = cap / l; out[i] *= k; out[i + 1] *= k; out[i + 2] *= k; } }
  return out;
}
// a sky photo at half size (plenty for lighting, and much lighter work for a laptop's graphics chip)
function half(d) {
  if (d.width <= 1024) return d;
  const w = d.width >> 1, h = d.height >> 1, src = d.data, out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
    const i = ((2 * y) * d.width + 2 * x) * 4 + c, j = i + d.width * 4;
    out[(y * w + x) * 4 + c] = (src[i] + src[i + 4] + src[j] + src[j + 4]) / 4;
  }
  return { ...d, data: out, width: w, height: h };
}
export const ENV_BASE = { url: new URL("../env/", import.meta.url).href };
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { filmGrade, FINISH } from "./grade.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { N8AOPass } from "n8ao";
import { walls, openingsOn, centroid, inside, planBounds, bounds, ROOM_TYPES, nearestWall } from "./model.js";
import { floorMaterial, wallMaterial, featureMaterial, solid, wood, glass, metal, fabric, onTextures, terraceMaterial, groundMaterial } from "./materials.js";
import { build as buildItem, dims, DEVICE_LOOKS } from "./furniture.js";
import { SKINS, modelCopy, fitPiece, FURNITURE } from "./models.js";
import { styleItem, STYLED } from "./styling.js";
import { Walker, EYE } from "./walk.js";
import { LAYERS, paintRoom } from "./layers.js";
import { spring, near, swingStep, showFx, ghost } from "./motion.js";
import { fillOpening } from "./openings.js";
import { makeCurtain } from "./curtains.js";
// a moulded top edge: the front of a board slopes back a little at its very top, which catches the light like a real one
function bevelTop(g, h, k) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > h / 2 - 1e-4) p.setZ(i, p.getZ(i) * (1 - (2 * k) / 0.014 * 0.8)); g.computeVertexNormals(); }
import { wallNudge, curtainSolids, solidNudge } from "./collide.js";
import { deviceKind, lightLook, stateOf, kelvinToHex, pretendNext, THINGS } from "./devices.js";
import { t as tr } from "./i18n.js";
import { BakeManager, balance, refreshBaked, roomReflection } from "./bake/index.js";
import { emittersFor, lampModel, aimModel, anchorOf } from "./lights.js";
import { stairHole, stairsArriving, holeRails, clipTo, riseTo, elevOf } from "./stairs.js";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { mergeVertices, mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const seg = (a) => Math.max(1, Math.ceil(a / 0.3));
// a room's outline moved inwards by d (for a gypsum border round the ceiling)
function insetPoly(pts, d) {
  let a2 = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
  const sgn = a2 > 0 ? 1 : -1, lines = pts.map((p, i) => { const q = pts[(i + 1) % pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (-(q[1] - p[1]) / L) * sgn, ny = ((q[0] - p[0]) / L) * sgn; return [[p[0] + nx * d, p[1] + ny * d], [q[0] + nx * d, q[1] + ny * d]]; });
  const cross = (l1, l2) => { const [[x1, y1], [x2, y2]] = l1, [[x3, y3], [x4, y4]] = l2, den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4); if (Math.abs(den) < 1e-9) return l1[1]; const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den; return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)]; };
  return lines.map((l, i) => cross(lines[(i - 1 + lines.length) % lines.length], l));
}
// where a point sits along a room's edge (0..1) and how far it is from it
function alongEdge(o, p, q) { const ex = q[0] - p[0], ey = q[1] - p[1], L2 = ex * ex + ey * ey || 1, t = ((o[0] - p[0]) * ex + (o[1] - p[1]) * ey) / L2; return [t, Math.abs(ex * (o[1] - p[1]) - ey * (o[0] - p[0])) / Math.sqrt(L2)]; }
// the pieces that are built in front of a wall (not just a material on it)
const BUILT_WALLS = new Set(["slats", "panels"]);
const FULL_HEIGHT = new Set(["column", "round_column"]);
// Inside one piece of furniture, the parts made of the same material become one shape: the graphics chip
// draws one thing instead of dozens (a kitchen run of 90 parts becomes a handful). Parts that move or are
// looked up by name (doors, screens, glass, fan blades) stay as they are; picking still finds the piece.
const _d3 = new THREE.Vector3(), _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4();
export function mergeParts(g) { if (globalThis.__noMerge) return g;
  g.updateMatrixWorld(true); _inv.copy(g.matrixWorld).invert();
  const groups = new Map(), loose = (o) => {
    if (!o.isMesh || !o.visible || o.name || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || o.morphTargetInfluences || o.children.length) return false;
    if (Object.keys(o.userData).some((k) => k !== "item")) return false;
    for (let p = o.parent; p && p !== g; p = p.parent) if (!p.visible || p.name || Object.keys(p.userData).length) return false;
    return true;
  };
  g.traverse((o) => {
    if (!loose(o)) return;
    const geo = o.geometry, attrs = Object.keys(geo.attributes).sort().join(",");
    if (!geo.attributes.position || Object.keys(geo.morphAttributes || {}).length) return;
    const key = `${o.material.uuid}|${attrs}|${geo.index ? 1 : 0}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.renderOrder}`;
    (groups.get(key) || groups.set(key, []).get(key)).push(o);
  });
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((o) => { _rel.multiplyMatrices(_inv, o.matrixWorld); const c = o.geometry.clone(); c.applyMatrix4(_rel); c.clearGroups(); return c; });
    const merged = mergeGeometries(geos, false); geos.forEach((c) => c.dispose()); if (!merged) continue;
    const first = list[0], m = new THREE.Mesh(merged, first.material);
    m.castShadow = first.castShadow; m.receiveShadow = first.receiveShadow; m.renderOrder = first.renderOrder; m.userData = { ...first.userData };
    for (const o of list) { o.parent.remove(o); if (!o.geometry.parameters?.shared && !o.geometry.userData?.kept) o.geometry.dispose(); }
    g.add(m);
  }
  return g;
}
// pieces that change the walls, ceilings or other levels: a change to these rebuilds the whole home
const shellItem = (i) => i.kind === "stairs" || i.kind === "beam" || FULL_HEIGHT.has(i.kind);
// devices that live inside a window or door (curtains, doors, locks, a TV in its unit): also rebuilt with the home
const shellDevice = (d) => ["curtain", "door", "lock", "tv", "contact"].includes(d.kind || deviceKind(d.entity));
function shellSig(plan, fi, looks) {
  const f = plan.floors[fi] || plan.floors[0];
  const others = plan.settings?.levels ? plan.floors.map((x, j) => (j === fi ? null : x)) : null;
  return JSON.stringify([plan.id, fi, others, { ...f, items: f.items.filter(shellItem), devices: f.devices.filter(shellDevice) }, looks, plan.north, plan.materials]);
}
// texture coordinates in metres, so a real plaster grain is the same size on every wall
function metreUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); if (ay > 0.5) uv.setXY(i, p.getX(i), p.getZ(i)); else if (ax > 0.5) uv.setXY(i, p.getZ(i), p.getY(i)); else uv.setXY(i, p.getX(i), p.getY(i)); }
  uv.needsUpdate = true; return g;
}
const wallGeo = (l, h, t) => metreUV(new THREE.BoxGeometry(l, h, t, seg(l), seg(h), 1));
// floors and ceilings are split into small pieces so the stored light has enough detail
function fineShape(pts, flip, holes = []) {
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, flip ? y : -y)));
  // openings for stairs going through the floor or the ceiling
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, flip ? y : -y))));
  let g = new THREE.ShapeGeometry(shape); g.deleteAttribute("normal");
  g = new TessellateModifier(0.32, 10).modify(g);
  g = mergeVertices(g); g.computeVertexNormals();
  g.rotateX(flip ? Math.PI / 2 : -Math.PI / 2);
  return g;
}


// smooth edges take several samples inside one pixel: values are read inside the piece itself, never past its edge
// (reading past it made white sparks along door gaps and picture frames)
for (const k of ["normal_pars_vertex", "normal_pars_fragment"]) THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace("varying vec3 vNormal;", "centroid varying vec3 vNormal;");
// a surface the lamps never reach (the plinth under the house, the slab between levels): lit by the sun and sky
// only, so lamp light never shows through a wall on it
// the garden's own sunlight: the house's light is stored (baked), the garden's is drawn live and kept in balance
// with the rooms (outdoors is far brighter than indoors, so it is toned down like a good photo of a house)
const BREEZE = { bT: { value: 0 }, bK: { value: 1 } };
// a tree's crown out of many small leaves in one mesh: `at` puts each leaf somewhere and says which way it faces
function leafCrown(rnd, count, size, at) {
  const P = [], N = [], C = [], v = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    n.set(...at(v)).normalize(); u.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(n).normalize(); w.copy(n).cross(u).addScaledVector(n, rnd() - 0.5).normalize();
    const a = size * (0.7 + rnd() * 0.8), b = a * 0.55, c = 0.55 + rnd() * 0.6;
    // a pointed leaf shape: two triangles joined along the middle
    const tip = v.clone().addScaledVector(w, a), end = v.clone().addScaledVector(w, -a), l = v.clone().addScaledVector(u, b), r = v.clone().addScaledVector(u, -b);
    for (const p of [end, r, tip, end, tip, l]) { P.push(p.x, p.y, p.z); N.push(n.x, n.y * 0.8 + 0.3, n.z); C.push(c, c * 1.02, c * 0.92); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 12), 2));
  return g;
}
const LEAFM = new Map(), leafM = (m) => { if (!LEAFM.has(m)) { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = () => (m.customProgramCacheKey?.() || "") + "leaf"; c.vertexColors = true; c.side = THREE.DoubleSide; LEAFM.set(m, c); if (LEAFM.size > 12) LEAFM.delete(LEAFM.keys().next().value); } return LEAFM.get(m); };
// what the wind moves: amount grows from where it is fixed (the ground, a branch) to its free end
function inBreeze(sh, move) { Object.assign(sh.uniforms, BREEZE); sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float bT; uniform float bK;").replace("#include <begin_vertex>", `#include <begin_vertex>\n{ ${move} }`); }
const SWAY = {
  grass: "vec4 q = instanceMatrix * vec4( transformed, 1.0 ); float s = sin( bT * 1.9 + q.x * 0.9 + q.z * 0.7 ) + 0.5 * sin( bT * 3.7 + q.x * 2.3 ); transformed.x += s * bK * transformed.y * 0.22; transformed.z += s * bK * transformed.y * 0.10;",
  leaf: "vec4 q = instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ); float s = sin( bT * 2.3 + q.x * 3.1 + q.z * 2.7 ) + 0.6 * sin( bT * 4.1 + q.x * 7.0 ); transformed.x += s * bK * ( 0.004 + transformed.y * 0.10 ); transformed.z += s * bK * 0.004;",
  tree: "vec4 q = modelMatrix * vec4( transformed, 1.0 ); float h = max( 0.0, q.y - 1.2 ); float s = sin( bT * 1.1 + q.x * 0.6 + q.z * 0.5 ) * 0.014 * h + sin( bT * 3.3 + q.x * 4.0 + q.y * 3.0 ) * 0.008; transformed.x += s * bK / max( 0.001, length( modelMatrix[ 0 ].xyz ) ); transformed.z += s * 0.6 * bK / max( 0.001, length( modelMatrix[ 2 ].xyz ) );",
};
const GARDEN = { gSunDir: { value: new THREE.Vector3(0, 1, 0) }, gSunCol: { value: new THREE.Color(0, 0, 0) }, gEnvK: { value: 1 }, gFill: { value: new THREE.Color(0, 0, 0) },
  // the outdoor lamps nearest to you: where they are (seen from the camera), how strong, and their colour
  gLp: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }, gLc: { value: Array.from({ length: 12 }, () => new THREE.Color(0, 0, 0)) }, gLn: { value: 0 } };
// The garden keeps its own (toned-down) sunlight, but takes the live sun's shadows from it: trees and the
// house throw real shadows on the lawn. The live sun's own light is not added a second time.
let GARDEN_BEGIN = null;
function gardenBegin() {
  if (GARDEN_BEGIN) return GARDEN_BEGIN;
  let B = THREE.ShaderChunk.lights_fragment_begin.replaceAll("( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )", "0").replaceAll("( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )", "0");
  const call = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
  const i0 = B.indexOf("( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )"), i1 = B.indexOf(call, i0);
  if (i0 >= 0 && i1 >= 0) B = B.slice(0, i1) + "{ float full = max( directionalLight.color.r, max( directionalLight.color.g, directionalLight.color.b ) ); if ( full > 1e-6 ) gShade = min( gShade, max( directLight.color.r, max( directLight.color.g, directLight.color.b ) ) / full ); }" + B.slice(i1 + call.length);
  GARDEN_BEGIN = "float gShade = 1.0;\n" + B;
  return GARDEN_BEGIN;
}
function gardenLit(m, lawn = false, sway = null) {
  m.onBeforeCompile = (sh) => {
    if (sway) inBreeze(sh, SWAY[sway]);
    Object.assign(sh.uniforms, GARDEN);
    // a lawn is never one flat green: drier and lusher places, large and small
    if (lawn) sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
float gH( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float gN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( gH( i ), gH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( gH( i + vec2( 0.0, 1.0 ) ), gH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }`)
      .replace("#include <map_fragment>", `#include <map_fragment>
{ vec2 q = vMapUv * 2.0; float a = gN( q * 0.11 ) * 0.5 + gN( q * 0.9 + 7.0 ) * 0.5, b = gN( q * 5.0 + 3.0 ), c2 = gN( q * 17.0 );
  diffuseColor.rgb *= mix( vec3( 0.80, 0.90, 0.82 ), vec3( 1.02, 1.0, 0.92 ), smoothstep( 0.2, 0.8, a ) ) * ( 0.82 + 0.22 * b + 0.16 * c2 ); }`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 gSunDir; uniform vec3 gSunCol; uniform float gEnvK; uniform vec3 gFill; uniform vec4 gLp[12]; uniform vec3 gLc[12]; uniform int gLn;")
      .replace("#include <lights_fragment_begin>", gardenBegin())
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= gEnvK; reflectedLight.indirectSpecular *= gEnvK; reflectedLight.directDiffuse += BRDF_Lambert( material.diffuseColor ) * ( max( dot( geometryNormal, gSunDir ), 0.0 ) * gSunCol * gShade + gFill );\nfor ( int i = 0; i < 12; i ++ ) { if ( i >= gLn ) break; vec3 gL = gLp[ i ].xyz + vViewPosition; float d2 = max( dot( gL, gL ), 0.02 ), gE = gLp[ i ].w * ( 0.12 + 0.88 * max( dot( geometryNormal, gL * inversesqrt( d2 ) ), 0.0 ) ) / d2; reflectedLight.directDiffuse += BRDF_Lambert( material.diffuseColor ) * gLc[ i ] * ( gE / ( 1.0 + gE / 160.0 ) ); }");
  };
  m.customProgramCacheKey = () => (lawn ? "roost-lawn" : "roost-garden") + (sway || ""); return m;
}
// the lawn and the paving of the garden, lit like the rest of it
const groundM = (kind = "lawn") => { const m = groundMaterial(kind); if (!m.userData.garden) { gardenLit(m, kind !== "stone"); m.userData.garden = true; } return m; };
const pavingM = () => { const m = groundMaterial("paving"); if (!m.userData.garden) { gardenLit(m); m.userData.garden = true; } return m; };
function noLamps(m) {
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replaceAll("( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )", "0").replaceAll("( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )", "0")); };
  m.customProgramCacheKey = () => "roost-nolamps"; return m;
}

// one step of a spring: things start gently, pass a hair beyond and settle, the way a door or a curtain does.
// o keeps its own speed. Returns the new value; o.rest says when it has come to rest.
const softDot = () => { const c = document.createElement("canvas"); c.width = c.height = 64; const k = c.getContext("2d"), g = k.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "#fff"); g.addColorStop(0.35, "rgba(255,255,255,.8)"); g.addColorStop(1, "rgba(255,255,255,0)"); k.fillStyle = g; k.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };
const isOn = (kind, st) => (kind === "curtain" ? st.open > 0.05 : kind === "door" ? !!st.open : kind === "lock" ? !st.locked : !!st.on);
const CUT = 1.15;
const DOLL_BASE = 0.3; // how thick the base under a two-wall room is
// a round shadow that fades out at its edge (the shade under a tree's crown)
let _softDisc = null;
function softDisc() {
  if (_softDisc) return _softDisc;
  const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#fff"); g.addColorStop(0.45, "#bbb"); g.addColorStop(1, "#000"); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  _softDisc = new THREE.CanvasTexture(c); return _softDisc;
}
// how the stored light is turned into a picture (exposure key, night level, lamp pool cap, night fill, tone curve)
const LOOK = { key: 0.34, nightKey: 2.0, night: 45, cap: 170, fill: 3.6, tone: THREE.NeutralToneMapping };
// the times of day that can be picked: how high the sun stands and where it is
export const TIMES = { sunrise: [5, 96], morning: [18, 100], day: [62, 190], noon: [62, 190], afternoon: [30, 238], evening: [7, 262], golden: [7, 262], sunset: [2.5, 274], blue: [-4, 285], night: [-10, 285] };
// the colour of the sunlight and of the sky at each height of the sun; in between they blend, so nothing ever jumps
const stops = (l) => l.map(([e, c]) => [e, new THREE.Color(c)]), SUN_COL = stops([[0, "#ff9a5c"], [5, "#ffb273"], [10, "#ffc890"], [20, "#ffe0bd"], [40, "#fff3e3"]]), SKY_COL = stops([[-10, "#5d6fa8"], [-6, "#5f79c9"], [-3, "#8ba0da"], [0, "#b4b2da"], [4, "#d3cade"], [12, "#dee4f6"], [25, "#dfe9ff"]]);
function ramp(l, v) { if (v <= l[0][0]) return l[0][1].clone(); for (let i = 1; i < l.length; i++) if (v <= l[i][0]) return l[i - 1][1].clone().lerp(l[i][1], (v - l[i - 1][0]) / (l[i][0] - l[i - 1][0])); return l.at(-1)[1].clone(); }
// which real plants stand in for the simple ones (picked by the piece, so it never changes)
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function pickQuality(renderer) {
  const gl = renderer.getContext(), dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  if (/SwiftShader|llvmpipe|Mali-(4|T)|Adreno \(TM\) [345]\d\d/i.test(gpu) || cores <= 4 || mem <= 2) return "low";
  if (/Mali|Adreno|PowerVR|Apple GPU/i.test(gpu) || /Android|iPad|iPhone/i.test(navigator.userAgent)) return "medium";
  // graphics built into the processor (most laptops and mini PCs): lighter effects keep it smooth
  if (!/Arc/i.test(gpu) && /Intel|Iris|UHD Graphics|HD Graphics|Radeon\(TM\) Graphics|Radeon Graphics|Radeon Vega|Vega \d/i.test(gpu)) return "medium";
  return "high";
}

// How each wall end meets the others: straight on (no overlap), into a T (stops at the face),
// or at a corner (one wall wraps the corner, the other stops against it).
function joinEnds(ws) {
  const key = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`, nodes = new Map();
  ws.forEach((w, i) => { if (w.parapet) return; [["a", 0], ["b", 1]].forEach(([e, k]) => { const id = key(w[e]); if (!nodes.has(id)) nodes.set(id, []); nodes.get(id).push({ w, i, end: k }); }); });
  const dir = (w, end) => { const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], l = Math.hypot(dx, dy); return end ? [-dx / l, -dy / l] : [dx / l, dy / l]; };
  for (const list of nodes.values()) {
    const coll = (x) => list.some((y) => y !== x && (() => { const a = dir(x.w, x.end), b = dir(y.w, y.end); return a[0] * b[0] + a[1] * b[1] < -0.999; })());
    const through = list.filter(coll);
    for (const x of list) {
      let ext;
      if (list.length === 1) ext = x.w.thick / 2;
      else if (coll(x)) ext = 0;
      else if (through.length) ext = -Math.max(...through.map((y) => y.w.thick)) / 2;
      else { const first = list.reduce((m, y) => (y.i < m.i ? y : m)); ext = x === first ? Math.max(...list.map((y) => y.w.thick)) / 2 : -first.w.thick / 2; }
      x.w[x.end ? "ext1" : "ext0"] = ext;
    }
  }
}

// the colour a linked piece of furniture glows in while its device is on
const DEVICE_GLOW = { fan: "#7FD6FF", ac: "#7FD6FF", speaker: "#B79BFF", media: "#B79BFF", vacuum: "#7CE0B5", switch: "#FFC46B", plug: "#FFC46B", heater: "#FF8A5B" };

// everything about a piece (besides its size and colour) that changes how it is built
const lookOf = (it) => [it.wood, it.metal, it.mat, it.toCeiling, it.real, JSON.stringify(it.parts || 0), JSON.stringify(it.opt || 0)].join("|");
export class AtelierEngine {
  constructor(host, opts = {}) {
    this.host = host; this.look = { ...LOOK };
    this.opts = { quality: "auto", walls: "cut", view: "3d", hotspots: true, editing: false, ...opts };
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance", preserveDrawingBuffer: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.localClippingEnabled = true;
    this.renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none;outline:none";
    host.appendChild(this.renderer.domElement);
    // the browser can take the graphics away (too many 3D views, a driver hiccup): say so, so the view can be rebuilt
    this.renderer.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; try { window.__atelierLost = `lost during ${window.__atelierStage || "?"} (view ${this.view}, baked ${!!this.baked})`; } catch {} this.emit("lost"); });
    this.quality = this.opts.quality === "auto" ? pickQuality(this.renderer) : this.opts.quality;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 400);
    this.camera.position.set(14, 16, 18);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, screenSpacePanning: true, maxPolarAngle: Math.PI * 0.47, minDistance: 2, maxDistance: 80, zoomToCursor: true });
    this.controls.addEventListener("change", () => this.request(true));
    this.controls.addEventListener("start", () => { this.userMoved = true; this.interacting(true); });
    this.controls.addEventListener("end", () => this.interacting(false));

    const pm = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    pm.dispose();

    this.hemi = new THREE.HemisphereLight("#ffffff", "#b8ad9c", 0.6);
    this.sun = new THREE.DirectionalLight("#fff2dc", 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    // a real sun is not a point: its shadows have a soft edge
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.root = new THREE.Group(); this.scene.add(this.root);
    this.cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), CUT);
    this.twoPref = this.twoWallsPref();
    this.devices = new Map(); this.anims = new Set(); this.hot = [];
    this.states = {}; this.dirty = true; this.shadowsDirty = true; this.alive = true; this.visible = true;
    this.listeners = {};
    // if the light can't be worked out here, go back to the simple light
    this.on("built", () => this.reapplyView());
    this.on("bake", ({ state }) => { if ((state === "failed" || state === "waiting") && this.rebaking) { this.rebaking = false; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; for (const r of this.devices.values()) this.lightIntensity(r); this.fitSun(); } });
    // a real texture arrived from Home Assistant: show it (the baked copies of the material follow)
    this._offTex = onTextures((m) => { refreshBaked(m); this.request(false); });
    this.bakeMgr = new BakeManager(this); this.clearSky = 1; this.location = opts.location || null;
    this.setupComposer();
    this.resizeObs = new ResizeObserver(() => this.resize()); this.resizeObs.observe(host);
    this.resize();
    this.renderer.domElement.addEventListener("pointerdown", (e) => this.pointerDown(e));
    this.renderer.domElement.addEventListener("pointerup", (e) => this.pointerUp(e));
    this.renderer.domElement.addEventListener("pointermove", (e) => { this.walkLook(e); this.hover(e); });
    // arrow keys (or W A S D) walk through the home; only after the 3D view was used, so they don't steal keys elsewhere
    this.keys = new Set(); this._fc = 0; this.walker = new Walker(this);
    // how sharply this screen can draw while keeping up, as found last time
    if (this.opts.steady !== false) try { const q = JSON.parse(localStorage.getItem("roost_atelier_scale") || "null"); if (q?.q === this.quality && q.v > 0.3 && q.v <= 1 && Date.now() - q.t < 7 * 864e5) { this.scale = q.v; if (q.ao === false && this.ao) { this._aoOut = true; this.fx(false); } } } catch {}
    // the wheel takes a step forward or back
    this._wh = (e) => { if (this.view !== "walk") return; e.preventDefault(); this.tween = null; this.walker.path = null; this.walker.push = Math.max(-1.6, Math.min(1.6, this.walker.push - Math.sign(e.deltaY) * Math.min(0.5, Math.abs(e.deltaY) * 0.005))); this.request(true); };
    this.renderer.domElement.addEventListener("wheel", this._wh, { passive: false });
    // the wheel over a lamp you have been pointing at for a moment dims it; anywhere else it moves the view as always
    this.renderer.domElement.addEventListener("wheel", (e) => {
      const now = performance.now(), r = this._hov && this.devices.get(this._hov); this._touchT = now;
      if (r?.kind === "light" && this.fxOpt("wheel", 1) && now - (this._hovT || 0) > 350 && now - (this._zoomT || 0) > 700) { e.preventDefault(); e.stopImmediatePropagation(); this.emit("dim", { id: this._hov, by: -Math.sign(e.deltaY) * Math.min(12, Math.max(3, Math.abs(e.deltaY) * 0.06)) }); } else this._zoomT = now;
    }, { passive: false, capture: true });
    this.renderer.domElement.addEventListener("pointerleave", () => this.pointAt(null));
    const WK = { ArrowUp: "f", KeyW: "f", ArrowDown: "b", KeyS: "b", ArrowLeft: "l", KeyQ: "l", ArrowRight: "r", KeyE: "r", KeyA: "sl", KeyD: "sr", ShiftLeft: "run", ShiftRight: "run" };
    this._kd = (e) => {
      const k = WK[e.code]; if (!k || this.view !== "walk" || !this.kbActive || !this.alive || !this.host.isConnected) return;
      if (e.composedPath().some((n) => n.matches?.("input,select,textarea,[contenteditable]"))) return;
      e.preventDefault(); if (!this.keys.has(k)) { this.keys.add(k); this.tween = null; this.request(true); }
    };
    this._ku = (e) => { const k = WK[e.code]; if (k) this.keys.delete(k); };
    this._blur = () => this.keys.clear();
    this._pd = (e) => { this.kbActive = e.composedPath().includes(this.renderer.domElement); };
    window.addEventListener("keydown", this._kd); window.addEventListener("keyup", this._ku); window.addEventListener("blur", this._blur); window.addEventListener("pointerdown", this._pd, true);
    this._t = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, data) { for (const fn of this.listeners[ev] || []) fn(data); }

  // ---------------------------------------------------------------- quality and drawing
  baseRatio() { return Math.min(window.devicePixelRatio || 1, { low: 1, medium: 1.5, high: 2 }[this.quality]); }
  setupComposer() {
    this.composer = new EffectComposer(this.renderer);
    // the soft-shadow pass draws the home itself, so the plain drawing pass only runs when it is off
    this.renderPass = new RenderPass(this.scene, this.camera); this.composer.addPass(this.renderPass);
    if (this.quality !== "low") {
      this.ao = new N8AOPass(this.scene, this.camera, 2, 2);
      Object.assign(this.ao.configuration, { aoRadius: 0.6, distanceFalloff: 0.6, intensity: 2.2, halfRes: this.quality === "medium", denoiseSamples: this.quality === "medium" ? 4 : 8, screenSpaceRadius: false, gammaCorrection: false }); // (the last step turns the light into screen colours; doing it here too crushed daylight)
      this.ao.setQualityMode(this.quality === "medium" ? "Low" : "Medium");
      // thin things (door gaps, handles, legs, slats) are drawn whole and don't crawl when you move
      this.ao.beautyRenderTarget.samples = Math.min(this.quality === "medium" ? 2 : 4, this.renderer.capabilities.maxSamples || 0);
      this.composer.addPass(this.ao); this.renderPass.enabled = false;
    }
    if (this.quality === "high") { this.bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.5, 0.55, 2.2); this.bloom.enabled = false; this.composer.addPass(this.bloom); }
    this.output = new OutputPass(); this.grade = filmGrade(); this.grade.on(this.output.material); this.composer.addPass(this.output);
    // a faint glow round what really shines, added to the finished picture (so it never fogs a room)
    if (this.quality === "high") { this.glow = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.09, 0.45, 0.96); this.composer.addPass(this.glow); }
    // smooth edges (no jagged stair-steps on walls and furniture)
    this.smaa = new SMAAPass(); this.composer.addPass(this.smaa);
  }
  resize() {
    const w = this.host.clientWidth || 300, h = this.host.clientHeight || 200;
    this.size = [w, h];
    const r = this.baseRatio() * (this.scale || 1);
    this.renderer.setPixelRatio(r); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(r); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    // keep the whole home in view until someone moves the camera themselves
    if (!this.userMoved && this.plan && !this.tween && !this.busy && this.view !== "walk") this.frame(this.view || "3d", true);
    this.request(true);
  }
  interacting(on) {
    this.busy = on; this.photo?.stop();
    clearTimeout(this._idle);
    // The picture is the same while you move and when you stand still: the same light, colours, soft shadows and
    // sharpness. How sharp it can be on this screen is found once (steady, below) and then kept.
    if (!on && this.opts.photo) this._idle = setTimeout(() => this.startPhoto(), 250);
  }
  // Keeps movement smooth without the picture changing under you. A screen that can't keep up draws a little less
  // sharply, moving or still; if that isn't enough the soft corner shadows fade away slowly, for good (the stored light
  // has its own). What was found is remembered on this device, so the next visit starts right.
  steady(gap) {
    if (this.opts.steady === false || document.hidden || this.photo?.active) return;
    this._ft = this._ft ? this._ft * 0.9 + gap * 0.1 : gap; const moving = this.busy || !!this.tween; if (!moving) { this._fc = 0; return; }
    if (++this._fc < 24) return; const s = this.scale || 1, now = performance.now();
    if (this._ft > 30 && now - (this._stAt || 0) > 700) {
      this._stAt = now; this._fc = 0;
      if (s > 0.62) this.setScale(Math.max(0.6, s * Math.max(0.8, Math.sqrt(24 / this._ft))));
      else if (this.ao?.enabled && this.baked && !this._aoOut) this.fadeAO();
      else if (this._ft > 45 && s > 0.45) this.setScale(Math.max(0.42, s * 0.85));
    }
  }
  setScale(v) { this.scale = v; try { localStorage.setItem("roost_atelier_scale", JSON.stringify({ v: +v.toFixed(2), ao: !this._aoOut, q: this.quality, t: Date.now() })); } catch {} this.resize(); }
  fadeAO() {
    const c = this.ao.configuration, k0 = c.intensity; let t = 0; this._aoOut = true;
    this.animate("aoOut", (dt) => { t = Math.min(1, t + dt / 1.6); c.intensity = k0 * (1 - t); if (t >= 1) { c.intensity = k0; this.fx(false); this.setScale(this.scale || 1); return false; } return true; });
  }
  fx(on) { if (this.ao) { this.ao.enabled = on; this.renderPass.enabled = !on; } this.request(false); }
  request(camMoved) { this.dirty = true; if (camMoved) { this.camMoved = true; this.photo?.stop(); } }
  loop() {
    if (!this.alive) return;
    requestAnimationFrame(this.loop);
    const now = performance.now(), raw = (now - this._t) / 1000 || 0, dt = Math.min(0.05, raw); this._t = now;
    if (!this.visible) return;
    if (!this.busy) try { window.__atelierStage = `frame ${this.view}${this.baked ? " baked" : ""}`; } catch {}
    // camera moves keep to the clock, so a slow device still finishes them on time
    if (this.tween) this.stepTween(Math.min(0.25, raw));
    // left alone, the home turns slowly, if that is switched on
    { const sp = this.opts.editing ? 0 : this.fxOpt("turn", 0), go = sp > 0 && this.view === "3d" && !this.tween && !this.section && !this.planStyle && !this.focusId && !this.holdStill && !this._drag && now - (this._touchT || 0) > 9000 && !document.hidden; this.controls.autoRotate = go; if (go) this.controls.autoRotateSpeed = 0.45 * sp; }
    const damping = this.controls.enabled && this.controls.update();
    if (this.anims.size) { for (const a of [...this.anims]) if (a(dt) === false) this.anims.delete(a); this.dirty = true; }
    if (this.view === "walk" && !this.tween) this.walker.step(raw, this.keys); else if (this.walker.moving) this.walker.stop();
    // the light mix only changes when something changes; otherwise it is checked twice a second
    if (this.baked && (this.dirty || damping || this.anims.size || this.tween || this.keys.size || this._expoMoving || now - (this._wT || 0) > 500)) { this._wT = now; this.bakeWeights(dt); }
    if (this.photo?.active) { try { this.photo.step(); } catch (err) { console.warn("Roost Atelier photo mode:", err); this.photo.stop(); this.opts.photo = false; this.emit("photo", { progress: -2, error: String(err?.message || err) }); } return; }
    // gentle life: leaves, grass and curtains keep moving in the breeze, only on a strong graphics card that keeps up,
    // and never while pictures are made. About 30 times a second, and it stops by itself if the screen gets slow.
    if (this.breezeOn()) { BREEZE.bT.value += raw < 0.25 ? raw : 0; if (now - (this._lastR || 0) > 31) this.dirty = this._gentle = true; }
    if (!this.dirty && !damping) return;
    // moving things alone (AC air, a fan, the TV) are drawn at most 30 times a second
    if (this.anims.size && !this.busy && !this.tween && !this.camMoved && !damping && now - (this._lastR || 0) < 32) return;
    this.dirty = false;
    // if the computer can't keep up, draw fewer pixels; give them back when it can
    const gap = now - (this._lastR || 0); this._lastR = now;
    if (this._gentle) { this._gentle = false; this._slowG = gap > 70 && gap < 500 ? (this._slowG || 0) + 1 : Math.max(0, (this._slowG || 0) - 0.2); }
    else if (gap < 160) this.steady(gap);
    // the garden's sun, in the camera's frame
    if (this.baked) { GARDEN.gSunDir.value.copy(this.sun.position).sub(this.sun.target.position).normalize().transformDirection(this.camera.matrixWorldInverse); }
    if (this.quality !== "low" && this.sun) { const bk = this.fxOpt("beams", 1); if (bk || this.beams) (this.beams ||= new SunBeams(this)).update(this.skyNow || { E: 0 }, _d3.subVectors(this.sun.target.position, this.sun.position).normalize(), bk); }
    if (this.shadowsDirty) { this.renderer.shadowMap.needsUpdate = true; this.shadowsDirty = false; }
    if (this.baked) this.bakeMgr.mix(this.renderer);
    // a cut-out part of the home stands like a model: back walls tall, the walls towards you cut low
    if (this.section && this.view !== "walk" && !this.planStyle) this.dollWalls(); else if (!this.planStyle && !this.lineStyle) this.tallWalls();
    if (this.plotSidesG?.length) this.plotSides(); if (this.gardenLamps?.length || GARDEN.gLn.value) this.gardenLight();
    if (this.grade) { const f = this.plan?.settings?.finish || {}, b = FINISH[this.finishOver || f.kind] || FINISH.natural; this.grade.finish(this.planStyle || this.lineStyle ? [0, 0, 0, 0] : [b[1] + (f.warm || 0), b[2] + (f.contrast || 0), b[3] + (f.colour || 0), b[4]]); }
    if (this.grade) this.grade.set(this.baked && !this.planStyle && !this.section ? 1 : 0, this.view === "walk" ? 0.1 : 0);
    // the line drawing: white lines on black, what is on glows
    if (this.lineStyle) { (this.lineDraw ||= new LineStyle(this)).draw(); this.renderer.setRenderTarget(null); if (this.camMoved || this.anims.size) { this.camMoved = false; this.projectHotspots(); } return; }
    // the plan drawing is flat ink on paper: no light, no tone, no shading in the corners
    if (this.planStyle) {
      const tm = this.renderer.toneMapping, ex = this.renderer.toneMappingExposure, ao = this.ao?.enabled, bl = this.glow?.enabled;
      if (this.glow) this.glow.enabled = false;
      this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.toneMappingExposure = 1;
      if (this.ao) { this.ao.enabled = false; this.renderPass.enabled = true; }
      const undo = this._planM ? this.planSwap() : null;
      const bg = this.scene.background; this.scene.background = this._paper ||= new THREE.Color("#F6F5F2");
      this.composer.render();
      this.scene.background = bg; undo?.();
      this.renderer.toneMapping = tm; this.renderer.toneMappingExposure = ex;
      if (this.ao) { this.ao.enabled = ao; this.renderPass.enabled = !ao; } if (this.glow) this.glow.enabled = bl;
    } else if (this.section && this.view !== "walk") { if (this.art !== "pixel") this.drawSection(); if (this.art) this.repaint(); }
    else this.composer.render();
    if (this.over?.active && !this.planStyle && this.art !== "pixel") this.over.draw(this.fxOpt("focus", 0.62));
    if (this.camMoved || this.anims.size) { this.camMoved = false; this.projectHotspots(); }
  }
  // the drawn looks: the finished picture is painted over as an illustration or as pixel art
  repaint(evening) { if (this.art === "pixel") (this.pixelArt ||= new PixelArt(this)).apply("pixel", evening ?? (this.nightK || 0) > 0.5); else (this.drawnArt ||= new DrawnStyle(this)).apply(this.art, evening ?? this.lampsOn()); }
  lampsOn() { for (const rec of this.devices.values()) if (rec.kind === "light" && rec.light?.intensity > 0) return true; return false; }
  // a cut-out part of the home, drawn like a lit model on a plain backdrop
  drawSection(opt = {}) {
      // the model stands on a plain soft backdrop, with the ground left out
      const bg = this.scene.background, hidden = []; this.scene.background = this._backdrop ||= new THREE.Color("#8F8B83");
      for (const o of this.root.children) if (o.isMesh && o.visible) { hidden.push(o); o.visible = false; }
      // drawn like a studio model, always with the view's own clean light (the stored light is set aside meanwhile)
      if (this.baked) { this._secBake = this.renderer.toneMapping; this.bakeMgr.restoreLive(); this.rebaking = false; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; for (const rec of this.devices.values()) this.lightIntensity(rec); this.fitSun(); this.updateDevices(false); }
      // a calm exposure so white walls keep their shading, softer daylight so the lamps show, deeper corner shadows,
      // and a glow only round what really shines
      const r = this.renderer, bloom = this.bloom, ex = r.toneMappingExposure, ei = this.scene.environmentIntensity, si = this.sun.intensity, hi = this.hemi.intensity;
      const bs = bloom && [bloom.enabled, bloom.threshold, bloom.strength, bloom.radius], aoI = this.ao?.configuration.intensity;
      // with lamps on the daylight steps back (like early evening), so their warm pools show on the walls
      let anyOn = false; for (const rec of this.devices.values()) if (rec.kind === "light" && rec.light?.intensity > 0) { anyOn = true; break; }
      const dk = opt.evening != null ? (opt.evening ? 0.5 : 0.85) : anyOn ? 0.5 : 0.85;
      r.toneMappingExposure = ex * (this.art ? 0.86 : 0.66); this.scene.environmentIntensity = ei * dk; this.sun.intensity = si * dk; this.hemi.intensity = hi * dk;
      if (bloom) { bloom.enabled = true; bloom.threshold = 2.2; bloom.strength = 0.5; bloom.radius = 0.55; }
      const gl = this.glow?.enabled; if (this.glow) this.glow.enabled = false;
      if (this.ao) { this.ao.configuration.intensity = 3.4; this.ao.configuration.gammaCorrection = true; } // (the model keeps its own soft, light finish)
      // lamps that are on: their light and their glow are stronger and warmer here, like a lit model
      const lamps = [];
      for (const rec of this.devices.values()) {
        if (rec.kind !== "light" || !rec.light || !(rec.light.intensity > 0)) continue;
        lamps.push([rec.light, rec.light.intensity, null]); rec.light.intensity *= this.art ? 2.2 : 5; lamps.push([rec.light, rec.light.distance, 'd']); rec.light.distance = 5; lamps.push([rec.light, rec.light.color.getHex(), 'c']); rec.light.color.lerp(new THREE.Color('#FFB45A'), 0.55);
        rec.obj?.traverse((o) => { if (o.name === "glow" && o.material?.emissiveIntensity > 0) { lamps.push([null, o.material.emissiveIntensity, o.material]); o.material.emissiveIntensity = Math.max(o.material.emissiveIntensity, 6); } });
      }
      // the cut tops of the walls are light, like card
      const caps = []; this._capM ||= new THREE.MeshStandardMaterial({ color: "#E9E4DA", roughness: 0.9 });
      this.wallsG.traverse((o) => { if (o.isMesh && o.userData.wall && Array.isArray(o.material) && o.material[2] && o.material[2] !== this._capM) { caps.push([o, o.material[2]]); o.material[2] = this._capM; } });
      // a shiny floor would show each lamp as a white blot from this far away
      const shine = new Map(); this.rooms.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m && m.roughness < 0.75 && !shine.has(m)) { shine.set(m, m.roughness); m.roughness = 0.75; } });
      this.composer.render();
      for (const [m, v] of shine) m.roughness = v;
      for (const [o, m] of caps) o.material[2] = m;
      for (const [l, v, m] of lamps.reverse()) { if (m === 'd') l.distance = v; else if (m === 'c') l.color.setHex(v); else if (l) l.intensity = v; else m.emissiveIntensity = v; }
      if (bloom) [bloom.enabled, bloom.threshold, bloom.strength, bloom.radius] = bs; if (this.glow) this.glow.enabled = gl; if (this.ao) { this.ao.configuration.intensity = aoI; this.ao.configuration.gammaCorrection = false; }
      r.toneMappingExposure = ex; this.scene.environmentIntensity = ei; this.sun.intensity = si; this.hemi.intensity = hi;
      this.scene.background = bg; for (const o of hidden) o.visible = true;
  }
  setVisible(v) { this.visible = v; if (v) this.request(true); }

  // ---------------------------------------------------------------- building the home
  setPlan(plan, floorIndex = 0) {
    this._wallList = null; this._solids = null;
    // the same home again (a save that changed nothing here, another level edited): nothing to rebuild
    const { time: _time, hdr: _hdr, breeze: _breeze, fx: _fx, scenes: _sc, bar: _bar, finish: _fi, views: _vw, tall: _tl, ...looks } = plan.settings || {}, sig = JSON.stringify([plan.id, floorIndex, plan.settings?.levels ? plan.floors : plan.floors[floorIndex] || plan.floors[0], looks, plan.north, plan.materials]);
    void _time; void _breeze; void _fx; void _sc; void _fi; void _bar; void _vw; void _tl;
    if (sig === this._sig && this.floor) { this.plan = plan; this.floor = plan.floors[floorIndex] || plan.floors[0]; this.fitSun(); this.request(true); return; }
    this._sig = sig;
    // only furniture or devices changed (moved, added, removed, recoloured): change just those, not the whole home
    const shell = shellSig(plan, floorIndex, looks);
    if (shell === this._shell && this.floor && this.items && this.devG && this.patch(plan, floorIndex)) return;
    this._shell = shell;
    this.plan = plan; this.floorIndex = floorIndex; this.version = (this.version || 0) + 1;
    // after a change the light is worked out again; meanwhile the same real-world units and exposure are kept,
    // so the picture doesn't jump to a brighter, flatter look
    this.rebaking = this.baked || this.rebaking;
    this.baked = false; this.bakeMgr.active = false; this.renderer.toneMapping = this.rebaking ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
    const floor = plan.floors[floorIndex] || plan.floors[0];
    this.floor = floor;
    this.clear();
    const H = floor.height || 2.8;
    this.H = H;
    this.rooms = new THREE.Group(); this.wallsG = new THREE.Group(); this.items = new THREE.Group(); this.devG = new THREE.Group(); this.ceilings = new THREE.Group();
    this.root.add(this.rooms, this.wallsG, this.items, this.devG, this.ceilings);
    // stairs: those arriving from the level below open this floor; those going up from here open the ceiling
    const arriving = stairsArriving(plan, floorIndex), leaving = floor.items.filter((i) => i.kind === "stairs" && i.link != null && plan.floors[i.link]);
    const upHoles = arriving.map(stairHole), downHoles = leaving.map(stairHole);
    for (const r of floor.rooms) this.addRoom(r, H, upHoles, downHoles);
    const ws = walls(floor); joinEnds(ws);
    for (const w of ws) this.addWall(w, floor, H); this._ws = ws;
    for (const r of floor.rooms) this.roomExtras(r, floor);
    for (const it of floor.items) this.addItem(it, H);
    for (const d of floor.devices) this.addDevice(d, this.hAt(d.x, d.y));
    // the stairs coming up from below, seen through their opening, and the railing round it
    for (const it of arriving) {
      const rise = riseTo(plan, floorIndex - 1), g = buildItem({ ...it, h: rise }); g.position.set(it.x, -rise, it.y); g.rotation.y = ((it.rot || 0) * Math.PI) / 180;
      // only the top of the flight shows (through the opening), so nothing hangs under the house seen from outside
      const keep = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 1.4)];
      g.userData.item = undefined; g.traverse((o) => { if (o.isMesh) { o.userData.stairs = it.id; o.userData.noBake = true; o.material = o.material.clone(); o.material.clippingPlanes = keep; } }); this.items.add(g); this.items.add(holeRails(it));
    }
    // the floor between the levels: 30 cm thick, with the stair openings through it, so their edges look solid
    if (arriving.length) {
      const holes = arriving.map(stairHole), slabM = noLamps(solid("#E4DED4", { rough: 0.9 }).clone());
      for (const r of floor.rooms) {
        const shape = new THREE.Shape(r.pts.map(([x, y]) => new THREE.Vector2(x, -y)));
        for (const h of holes.map((h) => clipTo(h, r.pts)).filter(Boolean)) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, -y))));
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false }); geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, slabM); m.position.y = -0.302; m.receiveShadow = true; m.castShadow = true; m.userData.noBake = true; this.root.add(m);
      }
    }
    this.addGround(floor, arriving.length > 0);
    for (const [k, g] of this._shapes || []) if (!this._shapesNext?.has(k)) g.dispose();
    this._shapes = this._shapesNext || new Map(); this._shapesNext = null;
    if (plan.settings?.levels && plan.floors.length > 1) this.addLevelsBelow(plan, floorIndex);
    this.applyWalls();
    this.fitSun();
    if (!this._framed) { this.frame(this.opts.view || "3d", true); this._framed = true; }
    this.updateDevices(true);
    this._itemSig = new Map(floor.items.map((i) => [i.id, JSON.stringify(i)])); this._devSig = new Map(floor.devices.map((d) => [d.id, JSON.stringify(d)]));
    this.shadowsDirty = true; this.request(true);
    this.emit("built");
    this.bakeMgr.onBuilt();
  }
  // the quick way: the rooms, walls and openings are the same, so only the pieces that changed are rebuilt
  patch(plan, floorIndex) {
    const floor = plan.floors[floorIndex] || plan.floors[0];
    if (!this._itemSig || !this._devSig) return false;
    this.plan = plan; this.floor = floor;
    const H = this.H, have = new Map(), itemSig = new Map(), devSig = new Map();
    for (const c of this.items.children) if (c.userData.item) have.set(c.userData.item, c);
    let changed = false;
    for (const it of floor.items) {
      if (shellItem(it)) { itemSig.set(it.id, this._itemSig.get(it.id)); have.delete(it.id); continue; }
      const sig = JSON.stringify(it), old = have.get(it.id); have.delete(it.id); itemSig.set(it.id, sig);
      if (old && this._itemSig.get(it.id) === sig) continue;
      changed = true;
      if (old && this.moveItem(it)) continue;
      if (old) { this.items.remove(old); this.free(this.collect(old, new Set())); }
      this.addItem(it, H);
    }
    for (const [, g] of have) { this.items.remove(g); this.free(this.collect(g, new Set())); changed = true; }
    // a TV device shows its picture on the screen of the TV piece: find the screen again if that piece was rebuilt
    if (changed) for (const rec of this.devices.values()) if (rec.kind === "tv" && (!rec.screen || !this.items.getObjectById(rec.screen.id))) rec.screen = this.findScreen(rec.dv);
    const gone = new Set(this.devices.keys());
    for (const dv of floor.devices) {
      gone.delete(dv.id);
      const sig = JSON.stringify(dv); devSig.set(dv.id, sig);
      if (shellDevice(dv)) continue;
      const rec = this.devices.get(dv.id);
      if (rec && this._devSig.get(dv.id) === sig) { rec.dv = dv; continue; }
      changed = true;
      if (rec) this.removeDevice(rec);
      this.addDevice(dv, this.hAt(dv.x, dv.y));
    }
    for (const id of gone) { const rec = this.devices.get(id); if (rec && !shellDevice(rec.dv)) { this.removeDevice(rec); changed = true; } }
    this._itemSig = itemSig; this._devSig = devSig;
    if (changed) {
      this.version = (this.version || 0) + 1;
      this.updateDevices(true); this.updateHot();
      // the light is worked out again once you stop changing things; until then it stays as it was
      clearTimeout(this._rebake); this._rebake = setTimeout(() => this.bakeMgr.onBuilt(), 1500);
      this.shadowsDirty = true; this.emit("built");
    }
    this.fitSun(); this.request(true);
    return true;
  }
  removeDevice(rec) {
    const id = rec.dv.id;
    if (rec.obj) { this.devG.remove(rec.obj); this.free(this.collect(rec.obj, new Set())); }
    for (const p of rec.people || []) { this.devG.remove(p); this.free(this.collect(p, new Set())); }
    if (rec.lip) { this.ceilings.remove(rec.lip); this.free(this.collect(rec.lip, new Set())); }
    if (rec.light) { this.scene.remove(rec.light); if (rec.light.target) this.scene.remove(rec.light.target); rec.light.dispose?.(); }
    for (const k of ["r", "a", "f", "l", "t", "v", "u", "q"]) { const fn = this._anim?.[k + id]; if (fn) { this.anims.delete(fn); delete this._anim[k + id]; } }
    rec.obj?.traverse((o) => { if (o.material) { this._shining?.delete(o.material); this._airy?.delete(o.material); } });
    this.devices.delete(id); this.pretends?.delete(id);
  }
  clear() {
    this._shining?.clear(); this._roomLit?.clear(); this._airy?.clear(); this._shineAt = 0; this._devLit?.forEach((m) => m.dispose()); this._devLit?.clear();
    // shapes and the materials made only for this build are freed; shared materials stay for the next build
    const gone = new Set();
    for (const c of [...this.root.children]) { this.root.remove(c); this.collect(c, gone); }
    this.free(gone);
    for (const d of this.devices.values()) { if (d.light) { this.scene.remove(d.light); if (d.light.target) this.scene.remove(d.light.target); } }
    this.devices.clear(); this.anims.clear(); this.hot = [];
  }
  collect(obj, gone) {
    const mats = (m) => (Array.isArray(m) ? m : m ? [m] : []);
    obj.traverse?.((o) => {
      if (o.geometry && !o.geometry.parameters?.shared && !o.geometry.userData?.kept) o.geometry.dispose?.();
      for (const k of ["fullGeo", "cutGeo"]) if (o.userData?.[k] && o.userData[k] !== o.geometry) o.userData[k].dispose();
      for (const m of [...mats(o.material), ...mats(o.userData?.liveMaterial)]) if (!m.userData?.shared && !m.userData?.sharedBaked && !m.userData?.keep) gone.add(m);
    });
    return gone;
  }
  free(gone) { for (const m of gone) { if (m.emissiveMap === this._tv) m.emissiveMap = null; m.envMap = null; m.dispose(); } }
  // the levels under this one, drawn simply (floors and walls, no furniture), so the home reads as one building
  addLevelsBelow(plan, fi) {
    const elev = (j) => (j === 0 || plan.floors[j].elevation ? plan.floors[j].elevation || 0 : plan.floors.slice(0, j).reduce((a, f) => a + (f.height || 2.8) + 0.3, 0));
    const here = elev(fi), g = new THREE.Group(); g.name = "levels";
    const slab = new THREE.MeshStandardMaterial({ color: "#D9D4CB", roughness: 0.95 }), wall = new THREE.MeshStandardMaterial({ color: "#EAE6DF", roughness: 0.95 });
    plan.floors.forEach((f, j) => {
      const dy = elev(j) - here; if (j === fi || dy >= 0) return;
      const H = f.height || 2.8;
      for (const r of f.rooms) { const m = new THREE.Mesh(fineShape(r.pts, false), slab); m.position.y = dy; m.receiveShadow = true; g.add(m); }
      const ws = walls(f); joinEnds(ws);
      for (const w of ws) {
        const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); if (len < 0.05) continue;
        const h = w.parapet ? 1 : H, m = new THREE.Mesh(new THREE.BoxGeometry(len + w.thick, h, w.thick), wall);
        m.position.set((w.a[0] + w.b[0]) / 2, dy + h / 2, (w.a[1] + w.b[1]) / 2); m.rotation.y = -Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
        m.castShadow = false; m.receiveShadow = true; g.add(m);
      }
    });
    g.traverse((o) => { o.userData.noBake = true; });
    this.root.add(g);
  }
  // floor and ceiling shapes are kept between rebuilds: an unchanged room reuses its own (cutting them is slow)
  shape(pts, flip, holes = []) {
    const k = (flip ? "c" : "f") + JSON.stringify(pts) + (holes.length ? JSON.stringify(holes) : "");
    let g = this._shapes?.get(k);
    if (!g) { g = fineShape(pts, flip, holes); g.userData.kept = true; }
    (this._shapesNext ||= new Map()).set(k, g);
    return g;
  }
  // the ceiling height of a room (lower under a gypsum ceiling, say); the level's own height is the most
  roomH(r) { const H = this.H || 2.8; return r && !ROOM_TYPES[r.type]?.outdoor ? Math.max(2.0, Math.min(H, Number(r.height) || H)) : H; }
  hAt(x, y) { return this.roomH(this.floor?.rooms.find((r) => inside([x, y], r.pts))); }
  addRoom(r, H, up = [], down = []) {
    H = this.roomH(r);
    const cut = (list) => list.map((h) => clipTo(h, r.pts)).filter(Boolean);
    const geo = this.shape(r.pts, false, cut(up));
    const type = ROOM_TYPES[r.type] || ROOM_TYPES.other;
    const m = new THREE.Mesh(geo, floorMaterial(r.floor || type.floor));
    m.receiveShadow = true; m.userData.room = r.id; m.name = "floor";
    this.rooms.add(m);
    if (!type.outdoor) {
      const c = new THREE.Mesh(this.shape(r.pts, true, cut(down)), solid("#F7F5F1", { rough: 0.95 })); c.position.y = H; c.receiveShadow = true; c.name = "ceiling";
      this.ceilings.add(c);
    }
  }
  sideRoom(w, side, floor) {
    const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
    const mx = (w.a[0] + w.b[0]) / 2 + nx * side * 0.2, my = (w.a[1] + w.b[1]) / 2 + ny * side * 0.2;
    return floor.rooms.find((r) => inside([mx, my], r.pts));
  }
  addWall(w, floor, H) {
    const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx), t = w.thick;
    if (w.parapet) { this.wallBox(w, 0, len, 0, 1.0, solid("#E9E4DA", { rough: 0.9 }), solid("#E9E4DA", { rough: 0.9 }), ang, t * 0.6, true); return; }
    const left = this.sideRoom(w, 1, floor), right = this.sideRoom(w, -1, floor);
    const ext = solid("#E7DFD2", { rough: 0.95 });
    const inner = [left, right].filter((r) => r && !ROOM_TYPES[r.type]?.outdoor);
    if (inner.length) H = Math.max(...inner.map((r) => this.roomH(r)));
    const matL = left && !ROOM_TYPES[left.type]?.outdoor ? this.wallMat(left, w) : ext;
    const matR = right && !ROOM_TYPES[right.type]?.outdoor ? this.wallMat(right, w) : ext;
    // the way out of the house, for an outer wall (the back walls stand tall in the overview)
    const inL = left && !ROOM_TYPES[left.type]?.outdoor, inR = right && !ROOM_TYPES[right.type]?.outdoor, sd = inL && !inR ? -1 : inR && !inL ? 1 : 0; w.out = sd ? [(-dy / len) * sd, (dx / len) * sd] : null;
    const ops = openingsOn(w, floor.openings);
    let pos = 0;
    for (const { op, t0, t1 } of ops) {
      if (t0 > pos) this.wallBox(w, pos, t0, 0, H, matL, matR, ang, t);
      const top = op.full && op.type === "arch" ? H : op.sill + op.height;
      if (op.sill > 0) this.wallBox(w, t0, t1, 0, op.sill, matL, matR, ang, t);
      if (top < H) this.wallBox(w, t0, t1, top, H, matL, matR, ang, t);
      this.addOpening(op, w, t0, t1, ang, t, floor, matL, matR);
      pos = t1;
    }
    if (pos < len) this.wallBox(w, pos, len, 0, H, matL, matR, ang, t);
  }
  // which edge of a room a wall runs along (feature walls are kept per edge)
  edgeOf(r, w) {
    const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    return r.pts.findIndex((p, i) => { const [t, d] = alongEdge(m, p, r.pts[(i + 1) % r.pts.length]); return t > 0 && t < 1 && d < 0.05; });
  }
  wallMat(r, w) {
    const fin = r.walls?.[this.edgeOf(r, w)];
    return fin && !BUILT_WALLS.has(fin) ? featureMaterial(fin) : wallMaterial(r.wall || "warm-white");
  }
  // what a room has besides its floor, ceiling and walls: a gypsum ceiling border, a cornice, skirting, and
  // panelling or wood slats on a feature wall
  roomExtras(r, floor) {
    if (ROOM_TYPES[r.type]?.outdoor) return;
    const rh = this.roomH(r), edges = r.pts.map((p, i) => [p, r.pts[(i + 1) % r.pts.length], i]);
    const thick = (p, q) => nearestWall(floor, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], 0.4)?.w.thick ?? 0.15;
    // a strip along an edge, inside the room: from s0 to s1 along it, at y0..y1, standing out `depth` from the wall
    const strip = (p, q, s0, s1, y0, y1, depth, mat, group, out = 0) => {
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
      let nx = -uy, ny = ux; const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      if (!inside([mx + nx * 0.3, my + ny * 0.3], r.pts)) { nx = -nx; ny = -ny; }
      const off = thick(p, q) / 2 + depth / 2 + out, len = s1 - s0; if (len < 0.01 || y1 - y0 < 0.005) return null;
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, y1 - y0, depth, seg(len), seg(y1 - y0), 1), mat);
      const mid = (s0 + s1) / 2; m.position.set(p[0] + ux * mid + nx * off, (y0 + y1) / 2, p[1] + uy * mid + ny * off); m.rotation.y = -Math.atan2(uy, ux);
      m.castShadow = true; m.receiveShadow = true; group.add(m); return m;
    };
    // the stretches of an edge not taken by doors (sill 0) or, for tall things, by any opening
    const free = (p, q, all) => {
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]), cuts = floor.openings.filter((o) => (all || !o.sill) && (() => { const [t, d] = alongEdge([o.x, o.y], p, q); return t > 0 && t < 1 && d < 0.2; })())
        .map((o) => { const t = alongEdge([o.x, o.y], p, q)[0] * L; return [t - o.width / 2, t + o.width / 2, o]; }).sort((a, b) => a[0] - b[0]);
      const out = []; let pos = 0; for (const [a, b, o] of cuts) { if (a > pos) out.push([pos, a, null]); out.push([Math.max(pos, a), b, o]); pos = Math.max(pos, b); } if (pos < L) out.push([pos, L, null]); return out;
    };
    // gypsum: a lowered border round the room (and a soft light hidden in it), or a cornice where walls meet the ceiling
    const style = r.ceil?.style;
    if (style === "border" || style === "tray") {
      const bw = Math.max(0.2, Math.min(1.5, r.ceil.w ?? 0.6)), drop = Math.max(0.1, Math.min(0.6, r.ceil.drop ?? 0.25)), inner = insetPoly(r.pts, bw);
      if (inner.every((p) => inside(p, r.pts))) {
        const gm = solid("#F7F5F1", { rough: 0.95 });
        const ring = new THREE.Mesh(fineShape(r.pts, true, [inner]), gm); ring.position.y = rh - drop; ring.receiveShadow = true; ring.name = "ceiling"; this.ceilings.add(ring);
        inner.forEach((p, i) => {
          const q = inner[(i + 1) % inner.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.02) return;
          const m = new THREE.Mesh(new THREE.BoxGeometry(L, drop, 0.02, seg(L), 1, 1), gm); m.position.set((p[0] + q[0]) / 2, rh - drop / 2, (p[1] + q[1]) / 2); m.rotation.y = -Math.atan2(q[1] - p[1], q[0] - p[0]); m.receiveShadow = true; this.ceilings.add(m);
          if (style === "tray") { const glow = new THREE.Mesh(new THREE.BoxGeometry(L, 0.012, 0.03), solid("#FFF3DC", { emissive: "#FFD9A0", emissiveIntensity: 1.4 })); glow.position.set((p[0] + q[0]) / 2, rh - drop + 0.01, (p[1] + q[1]) / 2); glow.rotation.y = m.rotation.y; glow.userData.noBake = true; this.ceilings.add(glow); }
        });
      }
    }
    if (r.cornice) { const cm = solid("#F7F5F1", { rough: 0.9 }); for (const [p, q] of edges) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); strip(p, q, 0, L, rh - 0.06, rh, 0.04, cm, this.ceilings); strip(p, q, 0, L, rh - 0.1, rh - 0.06, 0.015, cm, this.ceilings); } }
    // skirting along the walls, broken by doors
    // (every finished room has one: white where nothing was chosen, the floor's own tile in a bathroom or kitchen)
    const skirt = r.skirt || (/bath|toilet|wc|kitchen|laundry/i.test(r.type || "") ? "floor" : "#FCFBF8");
    if (skirt !== "none") {
      const sm = skirt === "floor" ? floorMaterial(r.floor || ROOM_TYPES[r.type]?.floor || "oak") : skirt.startsWith("wood:") ? wood(skirt.slice(5)) : solid(skirt, { rough: 0.45, clear: 0.2 }), sh = r.skirtH || (r.skirt ? 0.1 : 0.08);
      for (const [p, q] of edges) for (const [a, b, o] of free(p, q, false)) if (!o) { const m = strip(p, q, a, b, 0, sh, 0.014, sm, this.rooms); if (m) { m.userData.skirt = true; bevelTop(m.geometry, sh, 0.007); } }
    }
    // a feature wall built in front of the wall: wood slats or classic moulded panels, round windows and doors
    const wallG = new THREE.Group(); let mats = null;
    for (const [p, q, i] of edges) {
      const fin = r.walls?.[i]; if (!BUILT_WALLS.has(fin)) continue;
      mats ||= { slat: wood(r.slatWood || "walnut").clone(), mould: wallMaterial(r.wall || "warm-white").clone() };
      for (const [a, b, o] of free(p, q, true)) {
        if (o) { if (o.sill > 0) { /* under and over a window */ } continue; }
        if (fin === "slats") { const n = Math.max(1, Math.floor((b - a) / 0.06)), step = (b - a) / n; for (let k = 0; k < n; k++) strip(p, q, a + k * step + 0.008, a + (k + 1) * step - 0.008, 0, rh, 0.025, mats.slat, wallG); }
        else {
          // two rows of framed panels: a frame of thin mouldings for each, and a rail at dado height
          const n = Math.max(1, Math.round((b - a) / 0.9)), step = (b - a) / n, mw = 0.03;
          strip(p, q, a, b, 0.88, 0.92, 0.02, mats.mould, wallG);
          for (const [y0, y1] of [[0.18, 0.78], [1.02, rh - 0.25]]) for (let k = 0; k < n; k++) {
            const s0 = a + k * step + 0.1, s1 = a + (k + 1) * step - 0.1; if (s1 - s0 < 0.15 || y1 - y0 < 0.15) continue;
            strip(p, q, s0, s1, y0, y0 + mw, 0.015, mats.mould, wallG); strip(p, q, s0, s1, y1 - mw, y1, 0.015, mats.mould, wallG);
            strip(p, q, s0, s0 + mw, y0, y1, 0.015, mats.mould, wallG); strip(p, q, s1 - mw, s1, y0, y1, 0.015, mats.mould, wallG);
          }
        }
      }
    }
    if (wallG.children.length) { wallG.traverse((o) => { if (o.isMesh) o.userData.cuttable = true; }); this.wallsG.add(wallG); }
  }
  wallBox(w, s0, s1, y0, y1, matL, matR, ang, t, low = false) {
    const len = s1 - s0; if (len < 0.01 || y1 - y0 < 0.01) return;
    const atEnd0 = s0 < 0.001, atEnd1 = Math.abs(s1 - Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])) < 0.001;
    // wall ends meet without overlapping, so no two surfaces share the same spot (clean photos)
    const ext0 = atEnd0 ? w.ext0 ?? t / 2 : 0, ext1 = atEnd1 ? w.ext1 ?? t / 2 : 0;
    const geo = wallGeo(len + ext0 + ext1, y1 - y0, t);
    const capTop = solid("#C9C4BA", { rough: 0.9 });
    // BoxGeometry faces: +x, -x, +y, -y, +z, -z. +z faces the left side of a→b in plan (y down) after rotation.
    // faces: +x, -x, +y (top), -y, +z (left side of a->b), -z (right side)
    const m = new THREE.Mesh(geo, [matL, matR, capTop, matL, matL, matR]);
    const cx = (s0 - ext0 + s1 + ext1) / 2, ux = Math.cos(ang), uy = Math.sin(ang);
    m.position.set(w.a[0] + ux * cx, (y0 + y1) / 2, w.a[1] + uy * cx);
    m.rotation.y = -ang;
    m.castShadow = true; m.receiveShadow = true; m.userData.wall = true; m.userData.y1 = y1; m.userData.y0 = y0; m.userData.low = low; m.userData.out = w.out;
    m.userData.fullGeo = geo; m.userData.fullY = (y0 + y1) / 2;
    if (y0 < CUT && y1 > CUT) { m.userData.cutGeo = wallGeo(len + ext0 + ext1, CUT - y0, t); m.userData.cutY = y0 + (CUT - y0) / 2; }
    this.wallsG.add(m);
    return m;
  }
  addOpening(op, w, t0, t1, ang, t, floor, matL, matR) {
    const ux = Math.cos(ang), uy = Math.sin(ang), mid = (t0 + t1) / 2, cx = w.a[0] + ux * mid, cz = w.a[1] + uy * mid, width = t1 - t0;
    const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = -ang; g.userData.opening = op.id; g.userData.exterior = !!w.exterior; g.userData.out = w.out; g.userData.width = width; g.userData.thick = t; g.userData.type = op.type;
    fillOpening(g, op, width, t, { matL, matR, seg });
    // each opening gets its own materials so it can be cut at waist height with the walls
    const own = new Map(); g.traverse((o) => { if (o.isMesh) { if (!own.has(o.material)) own.set(o.material, o.material.clone()); o.material = own.get(o.material); } });
    for (const h of g.children) if (["leaf", "sash", "slideL", "slideR"].includes(h.name)) mergeParts(h); mergeParts(g);
    g.traverse((o) => { if (o.isMesh) o.userData.cuttable = true; });
    this.wallsG.add(g);
  }
  addItem(it, H) {
    H = this.hAt(it.x, it.y);
    // stairs joined to the level above are exactly as tall as the climb to it; columns (and wardrobes set to) reach the ceiling
    const g = buildItem(it.kind === "stairs" && it.link != null && this.plan?.floors[it.link] ? { ...it, h: riseTo(this.plan, this.floorIndex) } : FULL_HEIGHT.has(it.kind) || (it.kind === "fitted_wardrobe" && it.toCeiling !== false) ? { ...it, h: H } : it), d = dims(it);
    const y = d.mount === "ceiling" ? H : d.mount === "wall" ? d.z : 0;
    // never sunk into a wall: drawn against its face
    const [nx, ny] = d.mount === "ceiling" ? [0, 0] : wallNudge(it, this._wallList ||= walls(this.floor), this.floor.rooms);
    // nor through a curtain: drawn in front of it
    const [sx, sy] = d.mount === "ceiling" ? [0, 0] : solidNudge({ ...it, x: it.x + nx, y: it.y + ny }, this._solids ||= curtainSolids(this.floor));
    g.position.set(it.x + nx + sx, y, it.y + ny + sy); g.rotation.y = ((it.rot || 0) * Math.PI) / 180;
    g.traverse((o) => { if (o.isMesh) o.userData.item = it.id; });
    // columns are cut at waist height with the walls in the overview; beams overhead are hidden there like ceilings
    if (FULL_HEIGHT.has(it.kind)) g.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.userData.cuttable = true; } });
    if (it.kind === "beam") g.userData.overhead = true;
    mergeParts(g);
    Object.assign(g.userData, { item: it.id, w: d.w, d: d.d, h: d.h, color: it.color, look: lookOf(it), H });
    this.items.add(g);
    if ((SKINS[it.kind] || (FURNITURE[it.kind] && it.real !== false && !(it.kind === "vase" && (it.color || it.parts)))) && this.quality !== "low") this.skinItem(g, it, d);
    // the small things that stand on it
    if (STYLED.has(it.kind) && this.quality !== "low" && this.plan?.settings?.styled !== false) styleItem(it, this.floor).then((q) => { if (!q || !g.parent || g.children.some((c) => c.name === "styling")) return; g.add(q); this.shadowsDirty = true; this.reflectSoon(1200); this.request(true); }).catch(() => {});
  }
  // plants: a real scanned plant is shown; the simple one stays underneath (hidden) so the stored light is the same
  // on every screen, and the real one takes its light from it
  // furniture: a real piece made to the piece's exact size, the same way
  async skinItem(g, it, d) {
    const F = FURNITURE[it.kind];
    let m;
    if (F) m = await fitPiece(F, d.w, d.d, d.h);
    else {
      const list = SKINS[it.kind], pick = list[[...String(it.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length];
      m = await modelCopy(pick, it.h || d.h, { ownGeometry: true });
      if (m) m.rotation.y = ((it.id.length * 37) % 360) * (Math.PI / 180);
    }
    if (!m || !g.parent || g.children.some((c) => c.userData.skin)) return;
    g.traverse((o) => { if (o.isMesh && !o.userData.styled) o.visible = false; });
    m.userData.skin = true; m.traverse((o) => { if (o.isMesh) Object.assign(o.userData, { noBake: true, skin: true, item: it.id }); });
    g.add(m);
    if (this.baked) this.bakeMgr.applySkin(m, g);
    this.shadowsDirty = true; this.request(true);
  }
  applySkins() { for (const g of this.items?.children || []) { const sk = g.children.find((c) => c.userData.skin); if (sk) this.bakeMgr.applySkin(sk, g); } }
  // change one piece (size, colour, a new piece) without rebuilding the whole home
  replaceItem(it) {
    if (!this.items || !this.floor?.items.includes(it)) return false;
    const old = this.items.children.find((c) => c.userData.item === it.id); if (old) { this.items.remove(old); this.free(this.collect(old, new Set())); }
    this.addItem(it, this.H);
    if (FULL_HEIGHT.has(it.kind) || it.kind === "beam") this.applyWalls();
    for (const o of this.floor.items) if (o !== it) this.moveItem(o);
    // the light is worked out again once you stop changing things
    clearTimeout(this._rebake); this._rebake = setTimeout(() => this.bakeMgr.onBuilt(), 1500);
    this.shadowsDirty = true; this.request(false); return true;
  }
  // move one piece without rebuilding the whole home (smooth dragging)
  moveItem(it) {
    const g = this.items?.children.find((c) => c.userData.item === it.id); if (!g) return false;
    const d = dims(it); if (d.w !== g.userData.w || d.d !== g.userData.d || d.h !== g.userData.h || it.color !== g.userData.color || lookOf(it) !== g.userData.look) return false;
    const H = this.hAt(it.x, it.y); if (H !== g.userData.H && (d.mount === "ceiling" || FULL_HEIGHT.has(it.kind) || it.kind === "fitted_wardrobe")) return false;
    const y = d.mount === "ceiling" ? H : d.mount === "wall" ? d.z : 0;
    g.position.set(it.x, y, it.y); g.rotation.y = ((it.rot || 0) * Math.PI) / 180;
    this.shadowsDirty = true; this.request(false); return true;
  }
  addGround(floor, open = false) {
    const b = planBounds(floor), w = b.x1 - b.x0 + 40, d = b.y1 - b.y0 + 40;
    const garden = this.plan?.settings?.garden !== false, ground = -elevOf(this.plan || { floors: [floor] }, this.floorIndex || 0);
    if (garden) this.addGarden(b, ground);
    else {
      const geo = new THREE.PlaneGeometry(w, d); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, new THREE.ShadowMaterial({ opacity: 0.18 })); m.position.set((b.x0 + b.x1) / 2, ground - 0.005, (b.y0 + b.y1) / 2); m.receiveShadow = true; m.userData.noBake = true;
      this.root.add(m);
    }
    const slab = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0 + 0.4, 0.12, b.y1 - b.y0 + 0.4), noLamps(solid("#D6D0C6", { rough: 0.9 }).clone()));
    slab.position.set((b.x0 + b.x1) / 2, -0.07, (b.y0 + b.y1) / 2); slab.receiveShadow = true; slab.userData.noBake = true; slab.name = "slab"; if (!open && this.floor?.rooms?.length) this.root.add(slab); // an empty home shows its lawn, not a dark slab
    this.bounds = b;
  }
  // the garden round the house: a lawn, a paved terrace along the walls, olive trees and cypresses, so windows and
  // pictures look out onto something. Lit by the sun and sky only (lamps never shine through a wall onto it).
  addGarden(b, y) {
    const g = new THREE.Group(); g.name = "garden";
    const cfg = this.plan?.settings?.plot, pics = this.plan?.settings?.outside?.mode === "pictures"; this.gardenLamps = []; this.plotSidesG = null; this._sideKey = null;
    if (cfg?.style !== "simple" && !pics) {
      this.root.add(g);
      const trees = addPlot(this, g, b, y, { lit: gardenLit, ground: groundM, paving: pavingM });
      this.addTrees(g, trees, y, trees.kind); if (this.quality !== "low" && trees.kind === "mixed") this.realGarden(g); return;
    }
    const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2, R = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2 + 16;
    const lawnGeo = new THREE.CircleGeometry(R, 72); lawnGeo.rotateX(-Math.PI / 2);
    { const p = lawnGeo.attributes.position, uv = lawnGeo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + cx, -(p.getZ(i) + cz)); }
    const lawnM = floorMaterial("grass"); if (!lawnM.userData.garden) { gardenLit(lawnM, true); lawnM.userData.garden = true; }
    const lawn = new THREE.Mesh(lawnGeo, lawnM); lawn.position.set(cx, y - 0.02, cz); lawn.receiveShadow = true; g.add(lawn);
    // the terrace: 1.4 m of paving all round
    const T = 1.4, shape = new THREE.Shape([[b.x0 - T, b.y0 - T], [b.x1 + T, b.y0 - T], [b.x1 + T, b.y1 + T], [b.x0 - T, b.y1 + T]].map(([x, z]) => new THREE.Vector2(x, -z)));
    const terrM = terraceMaterial(); if (!terrM.userData.garden) { gardenLit(terrM); terrM.userData.garden = true; }
    const terr = new THREE.Mesh(new THREE.ShapeGeometry(shape), terrM); terr.geometry.rotateX(-Math.PI / 2); terr.position.y = y - 0.012; terr.receiveShadow = true; g.add(terr);
    g.traverse((o) => { o.userData.noBake = true; o.userData.exterior = true; });
    this.root.add(g);
    // "Pictures": a photo of the view on each side instead of trees (seen through the windows and in the pictures)
    const out = this.plan?.settings?.outside;
    if (out?.mode === "pictures") { this.addViews(b, y, out.views || {}); return; }
    // trees: always in the same places for the same home, never on the terrace
    let seed = Math.round((b.x1 - b.x0) * 97 + (b.y1 - b.y0) * 61) || 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), placed = [];
    for (let i = 0; i < 14 && placed.length < 9; i++) {
      const a = rnd() * Math.PI * 2, rx = (b.x1 - b.x0) / 2 + T + 1.8 + rnd() * 6, rz = (b.y1 - b.y0) / 2 + T + 1.8 + rnd() * 6, x = cx + Math.cos(a) * rx, z = cz + Math.sin(a) * rz;
      if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3)) continue; placed.push([x, z]);
    }
    this.addTrees(g, placed, y);
    g.traverse((o) => { o.userData.noBake = true; o.userData.exterior = true; });
    if (this.quality !== "low") { this.addPlanting(g, b, y, T); this.realGarden(g); }
  }
  // the trees of the garden, drawn simply at first; the real scanned ones take their place once they have arrived
  addTrees(g, places, y, kind = "mixed") {
    let seed = 90001; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const bark = gardenLit(solid("#6B5440", { rough: 0.95 }).clone()), leaves = gardenLit(solid("#6E7F4A", { rough: 0.85 }).clone()), dark = gardenLit(solid("#3F5233", { rough: 0.9 }).clone()), shade = new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.3, depthWrite: false, alphaMap: softDisc() });
    places.forEach(([x, z], n) => {
      const t = new THREE.Group(); t.position.set(x, y, z); t.rotation.y = rnd() * 6;
      if (kind === "palm") {
        // a date palm: a slim ringed trunk and a crown of long arching fronds
        const h = 3.4 + rnd() * 1.8, lean = (rnd() - 0.5) * 0.12, rings = []; for (let i = 0; i < 12; i++) { const c = new THREE.CylinderGeometry(0.115 - i * 0.002, 0.14 - i * 0.002, h / 12 + 0.02, 9); c.translate(lean * (i / 12) ** 2 * h, (h * (i + 0.5)) / 12, 0); rings.push(c); } t.add(new THREE.Mesh(mergeGeometries(rings), bark));
        const P = [], N = [], C = [], UV = [], f0 = new THREE.Vector3(), d0 = new THREE.Vector3(), s0 = new THREE.Vector3(); for (let k = 0; k < 26; k++) { const a = rnd() * 6.283, up = 0.95 - (k / 26) * 1.35, L = 1.5 + rnd() * 0.5, at = (q) => f0.set(lean * h + Math.cos(a) * q * L * 0.92, h + up * q * L * 0.75 - q * q * L * 0.72, Math.sin(a) * q * L * 0.92).clone(); s0.set(-Math.sin(a), 0, Math.cos(a)); for (let i = 1; i < 22; i++) { const q = i / 22, p = at(q), w = 0.36 * Math.sin(Math.PI * Math.min(1, q * 0.9 + 0.12)); d0.subVectors(at(q + 0.05), p).normalize(); for (const s of [-1, 1]) { const tip = p.clone().addScaledVector(s0, s * w).addScaledVector(d0, w * 0.75).add(new THREE.Vector3(0, -w * 0.35, 0)), b1 = p.clone().addScaledVector(d0, 0.035); for (const z of [p, b1, tip]) { P.push(z.x, z.y, z.z); N.push(s0.x * s * 0.3, 0.9, s0.z * s * 0.3); const c = 0.75 + rnd() * 0.45; C.push(c, c, c * 0.9); UV.push(0, 0); } } } }
        const gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); gg.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); gg.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); gg.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2)); t.add(new THREE.Mesh(gg, leafM(leaves)));
      } else if (kind === "birch") {
        // a birch: a pale, slender trunk with dark marks and a light, high crown
        const h = 4 + rnd() * 1.6, tr = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, h, 9), gardenLit(solid("#D9D6CC", { rough: 0.9 }).clone())); tr.position.y = h / 2; t.add(tr); const mk = []; for (let i = 0; i < 9; i++) { const m = new THREE.CylinderGeometry(0.088, 0.09, 0.025, 9, 1, true, rnd() * 6, 1.6); m.translate(0, 0.3 + rnd() * h * 0.6, 0); mk.push(m); } t.add(new THREE.Mesh(mergeGeometries(mk), dark));
        t.add(new THREE.Mesh(leafCrown(rnd, 1500, 0.1, (v) => { const a = rnd() * 6.283, z = rnd() * 2 - 1, s = Math.sqrt(1 - z * z), R = 0.55 + rnd() * 0.5; v.set(Math.cos(a) * s * R * 0.95, h * 0.82 + z * R * 1.5, Math.sin(a) * s * R * 0.95); return [Math.cos(a) * s, z, Math.sin(a) * s]; }), leafM(leaves)));
      } else if (n % 3 === 2) {
        // a cypress: tall and narrow
        const h = 4.5 + rnd() * 2.5, c = new THREE.Mesh(leafCrown(rnd, 620, 0.2, (v) => { const k = rnd(), a = rnd() * 6.283, w = (0.16 + 0.44 * Math.sin(Math.PI * Math.pow(1 - k, 0.62))) * (0.72 + rnd() * 0.34); v.set(Math.cos(a) * w, 0.3 + k * h, Math.sin(a) * w); return [v.x, 0.5, v.z]; }), leafM(dark)); t.add(c);
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.5, 6), bark); tr.position.y = 0.25; t.add(tr);
      } else {
        // an olive tree: a crooked trunk and a soft round crown of leaf clumps
        const h = 2.2 + rnd() * 1.2, tr = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, h, 7), bark); tr.position.y = h / 2; tr.rotation.z = (rnd() - 0.5) * 0.25; t.add(tr);
        const puffs = Array.from({ length: 7 }, () => [(rnd() - 0.5) * 2.2, h + 0.35 + (rnd() - 0.3) * 0.9, (rnd() - 0.5) * 2.2, 0.6 + rnd() * 0.5]);
        for (const [px2, py, pz2] of puffs.slice(0, 4)) { const from = new THREE.Vector3(0, h * 0.82, 0), to = new THREE.Vector3(px2 * 0.8, py, pz2 * 0.8), L = from.distanceTo(to), br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, L, 5), bark); br.position.copy(from).lerp(to, 0.5); br.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize()); t.add(br); }
        t.add(new THREE.Mesh(leafCrown(rnd, 900, 0.17, (v) => { const q = puffs[Math.floor(rnd() * puffs.length)], a = rnd() * 6.283, z = rnd() * 2 - 1, s = Math.sqrt(1 - z * z), R = q[3] * (0.65 + rnd() * 0.4), n = [Math.cos(a) * s, z, Math.sin(a) * s]; v.set(q[0] + n[0] * R, q[1] + n[1] * R * 0.75, q[2] + n[2] * R); return n; }), leafM(leaves)));
      }
      t.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      // a soft shadow on the grass under the crown
      const sh = new THREE.Mesh(new THREE.CircleGeometry(n % 3 === 2 ? 1.6 : 2.4, 32), shade); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.01; sh.castShadow = false; t.add(sh); g.add(t);
      t.userData.tree = n % 3 === 2 ? "oak" : "olive"; t.userData.h = n % 3 === 2 ? 5.2 + rnd() * 1.6 : 3.4 + rnd() * 1.2;
    });
    g.traverse((o) => { o.userData.noBake = true; o.userData.exterior = true; });
  }
  // blades of grass near the house, and planting beds with shrubs and flowers along the terrace. Everything of one kind
  // is a single drawing (copies), so it costs the graphics chip very little.
  addPlanting(g, b, y, T) {
    let seed = 4711; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E3 = new THREE.Euler(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), col = new THREE.Color();
    const inst = (geo, mat, list, shadow) => { const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, col.set(c)); }); im.castShadow = !!shadow; im.receiveShadow = true; Object.assign(im.userData, { noBake: true, exterior: true }); g.add(im); return im; };
    const put = (x, yy, z, rx, ry, rz, s) => M.compose(P3.set(x, yy, z), Q.setFromEuler(E3.set(rx, ry, rz)), S3.setScalar(s)).clone();
    const x0 = b.x0 - T, x1 = b.x1 + T, z0 = b.y0 - T, z1 = b.y1 + T;
    // grass: little clumps of nine blades
    const pos = [], nor = []; for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + (i % 3) * 0.3, r = 0.02 + (i % 4) * 0.016, h = 0.05 + (i % 5) * 0.012, cx = Math.cos(a), cz = Math.sin(a), px = -cz * 0.0045, pz = cx * 0.0045; pos.push(cx * r - px, 0, cz * r - pz, cx * r + px, 0, cz * r + pz, cx * (r + 0.03), h, cz * (r + 0.03)); for (let k = 0; k < 3; k++) nor.push(cx * 0.25, 0.95, cz * 0.25); }
    const blade = new THREE.BufferGeometry(); blade.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); blade.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    const N = this.quality === "high" ? 16000 : 6000, tufts = [], greens = ["#7D8B4C", "#6F8246", "#87925A", "#667A42"];
    for (let i = 0; i < N; i++) { const out = 0.03 + 5 * rnd() ** 1.6, s = rnd() * 2 * (x1 - x0 + z1 - z0), W = x1 - x0, D = z1 - z0; let x, z; if (s < W) { x = x0 + s; z = z0 - out; } else if (s < W + D) { x = x1 + out; z = z0 + s - W; } else if (s < 2 * W + D) { x = x0 + s - W - D; z = z1 + out; } else { x = x0 - out; z = z0 + s - 2 * W - D; } tufts.push([put(x + (rnd() - 0.5) * 2, y - 0.02, z, 0, rnd() * 6.3, 0, 0.8 + rnd() * 0.9), greens[(rnd() * 4) | 0]]); if (tufts.at(-1)[0].elements[12] > x0 && tufts.at(-1)[0].elements[12] < x1 && z > z0 && z < z1) tufts.pop(); }
    inst(blade, gardenLit(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, side: THREE.DoubleSide }), false, "grass"), tufts);
    // beds along the two long sides: dark soil, shrubs of many small leaves, a few flowers
    const leaf = new THREE.BufferGeometry(); leaf.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0.016, 0.035, 0.004, 0, 0.075, 0, -0.016, 0.035, 0.004], 3)); leaf.setIndex([0, 1, 2, 0, 2, 3]); leaf.computeVertexNormals();
    const soil = gardenLit(new THREE.MeshStandardMaterial({ color: "#4A3A2C", roughness: 1 })), leaves = [], buds = [], wide = b.x1 - b.x0 >= b.y1 - b.y0, len = wide ? x1 - x0 : z1 - z0, sets = [["#5D7348", "#6F8656", "#4C6340"], ["#7C8A62", "#8F9B74", "#6B7A55"], ["#50683C", "#64803F", "#435A35"]];
    for (const side of [-1, 1]) {
      const c = wide ? [(x0 + x1) / 2, side < 0 ? z0 - 0.3 : z1 + 0.3] : [side < 0 ? x0 - 0.3 : x1 + 0.3, (z0 + z1) / 2], bed = new THREE.Mesh(new THREE.BoxGeometry(wide ? len : 0.6, 0.06, wide ? 0.6 : len), soil); bed.position.set(c[0], y, c[1]); bed.receiveShadow = true; Object.assign(bed.userData, { noBake: true, exterior: true }); g.add(bed);
      for (let t = 0.4; t < len - 0.3; ) {
        const r = 0.2 + rnd() * 0.2, tone = sets[(rnd() * 3) | 0], bx = wide ? x0 + t : c[0] + (rnd() - 0.5) * 0.15, bz = wide ? c[1] + (rnd() - 0.5) * 0.15 : z0 + t, flower = rnd() < 0.35 && ["#C9A6E8", "#F1E9F4", "#E8A9B8"][(rnd() * 3) | 0], n = this.quality === "high" ? 420 : 200;
        for (let i = 0; i < n; i++) { const u = rnd() * 2 - 0.75, a = rnd() * 6.283, ry = Math.min(1, u), q = Math.sqrt(Math.max(0, 1 - ry * ry)), f = 0.72 + rnd() * 0.32, up = Math.acos(Math.max(-1, Math.min(1, ry))); const lx = bx + Math.cos(a) * q * r * f, lz = bz + Math.sin(a) * q * r * f, ly = y + 0.05 + r * 0.72 + ry * r * 0.85 * f; if (ly < y + 0.02) continue; leaves.push([put(lx, ly, lz, up * 0.8 + (rnd() - 0.5) * 0.9, Math.PI / 2 - a + (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.8, 0.75 + rnd() * 0.6), tone[(rnd() * 3) | 0]]); if (flower && ry > 0.1 && rnd() < 0.09) buds.push([put(lx, ly + 0.03, lz, 0, 0, 0, 0.7 + rnd() * 0.7), flower]); }
        t += r * 2 + 0.05 + rnd() * 0.35;
      }
    }
    const lm = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.75, side: THREE.DoubleSide }); inst(leaf, gardenLit(lm, false, "leaf"), leaves, true); if (buds.length) inst(new THREE.IcosahedronGeometry(0.022, 0), gardenLit(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8 })), buds);
  }
  // the real scanned trees take the place of the simple ones once they have arrived
  async realGarden(g) {
    const mats = (this._gardenMats ||= new Map());
    const lit = (m) => { if (!mats.has(m)) { const c = gardenLit(m.clone(), false, m.alphaTest > 0 ? "tree" : null); c.userData.shared = true; mats.set(m, c); } return mats.get(m); };
    const mark = (o) => o.traverse((x) => { x.userData.noBake = true; x.userData.exterior = true; });
    const trees = g.children.filter((c) => c.userData.tree);
    // the simple stand-ins only show if the real trees can't be loaded
    for (const t of trees) t.visible = false; this.shadowsDirty = true;
    await Promise.all([
      ...trees.map(async (t) => {
        const m = await modelCopy(t.userData.tree, t.userData.h, { materials: lit }).catch(() => null); t.visible = true; if (!m || !g.parent) return;
        for (const c of [...t.children]) if (c.geometry?.type !== "CircleGeometry") { t.remove(c); c.geometry?.dispose(); }
        mark(m); t.add(m);
      }),
    ]);
    if (g.parent) { this.shadowsDirty = true; this.request(true); }
  }
  // a big picture standing some way off each side of the house (top, right, bottom and left of the plan), facing in,
  // with its horizon at eye height: from inside, the windows look out onto it. It glows by itself (no lamp or sun
  // shades it) as bright as daylight outside, so it looks right at any time of day and in every photo.
  addViews(b, y, views) {
    const g = new THREE.Group(); g.name = "views";
    const D = 14, eye = y + 1.6, cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2;
    const sides = { top: [cx, b.y0 - D, 0, b.x1 - b.x0], bottom: [cx, b.y1 + D, Math.PI, b.x1 - b.x0], left: [b.x0 - D, cz, Math.PI / 2, b.y1 - b.y0], right: [b.x1 + D, cz, -Math.PI / 2, b.y1 - b.y0] };
    for (const [side, [x, z, rot, span]] of Object.entries(sides)) {
      const v = views[side]; if (!v?.file) continue;
      const W = span + 2 * D * 1.15, H = W / (v.aspect || 1.5);
      const m = new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#ffffff", roughness: 1, metalness: 0, side: THREE.FrontSide });
      m.userData.view = true; m.userData.shared = true;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), m);
      mesh.position.set(x, eye, z); mesh.rotation.y = rot; mesh.castShadow = false; mesh.receiveShadow = false;
      mesh.userData.noBake = true; mesh.userData.exterior = true;
      mesh.onBeforeRender = (r) => this.tuneOutside(r.toneMappingExposure);
      g.add(mesh);
      this.loadView(v.file).then((tex) => { if (!tex) return; m.emissiveMap = tex; m.needsUpdate = true; this.request(true); });
    }
    this.root.add(g); this.tuneOutside(this.renderer?.toneMappingExposure || 1);
  }
  loadView(file) {
    const cache = (this._viewTex ||= new Map());
    if (!cache.has(file)) cache.set(file, (async () => {
      try {
        const blob = await this.fileSource?.(file); if (!blob) return null;
        const bmp = await createImageBitmap(blob, { imageOrientation: "flipY" });
        const tex = new THREE.Texture(bmp); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
        return tex;
      } catch { return null; }
    })());
    return cache.get(file);
  }
  // how bright the pictures outside are: daylight by day, dusk at sunset, dark at night (the same at any exposure)
  tuneOutside(ex) {
    const el = this.skyNow?.el ?? 30, day = Math.max(0, Math.min(1, (el + 4) / 18)), k = (0.04 + 0.8 * day) / Math.max(1e-6, ex || 1);
    this.root?.getObjectByName("views")?.traverse((o) => { if (o.isMesh && Math.abs(o.material.emissiveIntensity - k) > k * 1e-3) o.material.emissiveIntensity = k; });
  }
  // The overview cuts the walls at waist height and hides the ceilings. So that the live sun still comes in only
  // through the windows (with sharp patches and shadows), invisible full walls and ceilings stand in for them:
  // they are never drawn, they only cast shadows.
  liveSun() { return this.quality !== "low"; }
  sunBlockers(on) {
    on = on && this.liveSun() && !!this.baked;
    const sig = `${this.wallsG.children.length}|${this.ceilings.children.length}|${this.wallsG.children[0]?.uuid}|${this.ceilings.children[0]?.uuid}`;
    if (this._sb && this._sbSig !== sig) { this.root.remove(this._sb); this._sb.traverse((o) => o.isMesh && o.userData.ownGeo && o.geometry.dispose()); this._sb = null; }
    if (on && !this._sb) {
      const g = new THREE.Group(); g.name = "sunBlock"; g.userData.noBake = true;
      const M = (this._sbMat ||= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
      this.scene.updateMatrixWorld(true);
      const add = (geo, matrix) => { const m = new THREE.Mesh(geo, M); m.matrixAutoUpdate = false; m.matrix.copy(matrix); m.castShadow = true; m.receiveShadow = false; m.userData.sunBlock = true; m.userData.noBake = true; m.renderOrder = -10; g.add(m); };
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), mx = new THREE.Matrix4();
      this.wallsG.traverse((o) => {
        if (!o.isMesh || !o.userData.wall) return;
        o.parent.updateMatrixWorld(true);
        // the wall as it stands at full height, in the same place
        const geo = o.userData.fullGeo || o.geometry, y = o.userData.fullGeo ? o.userData.fullY : o.position.y;
        p.set(o.position.x, y, o.position.z); q.setFromEuler(o.rotation); sc.copy(o.scale);
        add(geo, mx.compose(p, q, sc).premultiply(o.parent.matrixWorld).clone());
      });
      this.ceilings.updateMatrixWorld(true);
      this.ceilings.traverse((o) => { if (o.isMesh && !o.userData.noBake) add(o.geometry, o.matrixWorld.clone()); });
      this._sb = g; this._sbSig = sig; this.root.add(g); this.shadowsDirty = true;
    }
    if (this._sb && this._sb.visible !== on) { this._sb.visible = on; this.shadowsDirty = true; }
  }
  hangs(g) {
    if (this.opts.editing || !g.userData.item) return false; if (g.userData.hangs != null) return g.userData.hangs;
    const it = this.floor?.items.find((i) => i.id === g.userData.item), bx = new THREE.Box3().setFromObject(g);
    return (g.userData.hangs = !!it && dims(it).mount === "wall" && bx.min.y > 0.75);
  }
  applyWalls() {
    // what "Two walls only" took away comes back; the room view takes it away again if it is still on
    this.rooms?.traverse((o) => { if (o.userData.skirt) o.visible = true; });
    this.root?.getObjectByName("dollBase")?.removeFromParent(); this._doll = null; this._tall = null;
    for (const g of this.wallsG?.children || []) if (g.userData.dollHid) { g.visible = true; g.userData.dollHid = false; }
    for (const d of this.devices?.values() || []) if (d.obj?.userData.dollHid) { d.obj.visible = true; d.obj.userData.dollHid = false; }
    for (const g of this.items?.children || []) if (g.userData.dollHid) { g.visible = true; g.userData.dollHid = false; }
    const mode = this.view === "walk" ? "full" : (this._wallsOverride || this.plan?.settings?.walls || this.opts.walls);
    this.wallsG.traverse((o) => {
      if (!o.isMesh) return;
      // window glass lets the sun through: it never throws a shadow
      if (o.userData.glass || (o.material?.transparent && o.material.opacity < 0.9)) o.castShadow = false;
      if (o.userData.wall && mode === "cut" && o.userData.y0 >= CUT) { o.visible = false; return; }
      o.visible = true;
      // walls are cut at waist height so you can see into every room; the cut shows as a dark top
      if (o.userData.wall && mode === "cut" && o.userData.cutGeo) { o.geometry = o.userData.cutGeo; o.position.y = o.userData.cutY; }
      else if (o.userData.fullGeo) { o.geometry = o.userData.fullGeo; o.position.y = o.userData.fullY; }
      if (o.userData.cuttable) for (const m of [].concat(o.material)) m.clippingPlanes = mode === "cut" ? [this.cutPlane] : null;
    });
    this.ceilings.visible = this.view === "walk";
    for (const d of this.devices?.values() || []) if (d.obj && d.kind === "light" && /cove/.test(d.dv.style || "")) d.obj.visible = this.view === "walk"; // its strip lies on the ceiling
    // the ceiling is the roof here: low evening sun must not slip in over the tops of the walls
    this.ceilings.traverse((o) => { if (o.isMesh && !o.userData.noBake) o.castShadow = true; });
    this.sunBlockers(this.view !== "walk");
    for (const g of this.items?.children || []) {
      if (g.userData.overhead) g.visible = this.view === "walk" || mode !== "cut";
      // a picture, a mirror or a wall cabinet goes with the wall it hangs on: it never floats over a wall that is cut low
      else if (this.hangs(g)) g.visible = this.view === "walk" || mode !== "cut";
      g.traverse((o) => { if (o.isMesh && o.userData.cuttable) o.material.clippingPlanes = mode === "cut" && this.view !== "walk" ? [this.cutPlane] : null; });
    }
    if (this.baked) this.fitSun();
    for (const d of this.devices.values()) if (d.mount === "ceiling" && d.obj) d.obj.visible = this.view === "walk" || mode !== "cut" || d.look === "pendant" || d.look === "chandelier";
    this.shadowsDirty = true; this.request(true);
  }

  // ---------------------------------------------------------------- devices
  addDevice(dv, H) {
    const kind = dv.kind || deviceKind(dv.entity), rec = { dv, kind, mount: "floor" };
    const g = new THREE.Group(); g.userData.device = dv.id; rec.obj = g;
    if (kind === "light") {
      const look = dv.look || lightLook(dv);
      rec.look = look;
      const em = emittersFor(dv, look, H, this.floor.rooms.find((r) => inside([dv.x, dv.y], r.pts)));
      let l;
      if (em) {
        // recessed spots, track lights, linear and cove lights, focus lights: exact emitters
        const model = lampModel(dv, look, H, this.floor.rooms.find((r) => inside([dv.x, dv.y], r.pts))), an = anchorOf(dv, look, H); g.add(model); g.position.set(dv.x, an.y, dv.y); rec.mount = an.mount;
        const lip = model.getObjectByName("lip");
        if (lip?.isGroup) { model.remove(lip); lip.traverse((o) => { if (o.isMesh) { o.material = solid("#F7F5F1", { rough: 0.95 }); o.castShadow = o.receiveShadow = true; } }); this.ceilings.add(lip); rec.lip = lip; }
        else if (lip) { model.remove(lip); lip.material = solid("#F7F5F1", { rough: 0.95 }); lip.position.set(dv.x, H - 0.125, dv.y); lip.rotation.y = ((dv.rot || 0) * Math.PI) / 180; this.ceilings.add(lip); rec.lip = lip; }
        if (an.turn) g.rotation.y = ((dv.rot || 0) * Math.PI) / 180;
        aimModel(g, dv, look, em);
        rec.emitters = em; rec.lmScale = em.reduce((a, e) => a + (e.w ?? 1), 0);
        const c = em.reduce((a, e) => a.map((v, i) => v + e.p[i] / em.length), [0, 0, 0]), dsum = new THREE.Vector3(...em.reduce((a, e) => a.map((v, i) => v + e.dir[i]), [0, 0, 0])), dir = dsum.clone().normalize();
        rec.lightPos = new THREE.Vector3(...c);
        // a lamp shining two ways at once (up and down wall lights) is one soft point light in the live view
        if (em[0].cone && dsum.length() > 0.3 * em.length) { l = new THREE.SpotLight("#ffd29a", 0, 0, Math.min(1.3, em[0].cone * 1.25), 0.6, 2); l.target.position.copy(rec.lightPos).add(dir); this.scene.add(l.target); rec.cone = em[0].cone; }
        else l = new THREE.PointLight("#ffd29a", 0, 9, 2);
      } else {
        const mk = DEVICE_LOOKS[look] || DEVICE_LOOKS.flush;
        g.add(mk({ style: dv.style }));
        if (look === "floor") { g.position.set(dv.x, 0, dv.y); rec.lightPos = new THREE.Vector3(dv.x, 1.45, dv.y); }
        else { g.position.set(dv.x, H, dv.y); rec.mount = "ceiling"; rec.lightPos = new THREE.Vector3(dv.x, look === "pendant" ? H - 0.79 : look === "chandelier" ? H - 0.85 : H - 0.15, dv.y); }
        l = new THREE.PointLight("#ffd29a", 0, 9, 2);
      }
      l.userData.lamp = true; l.position.copy(rec.lightPos); rec.light = l; this.scene.add(l);
    } else if (kind === "ac") {
      g.add(DEVICE_LOOKS.ac({})); g.position.set(dv.x, H - 0.45, dv.y); g.rotation.y = ((dv.rot || 0) * Math.PI) / 180; rec.mount = "wall";
      rec.air = this.airStream(g);
    } else if (kind === "fan") { g.add(DEVICE_LOOKS.fan({})); g.position.set(dv.x, H, dv.y); rec.mount = "ceiling"; }
    else if (kind === "person") { g.add(DEVICE_LOOKS.person({ color: dv.color })); g.position.set(dv.x, 0, dv.y); }
    else if (kind === "speaker") { g.add(DEVICE_LOOKS.speaker({})); g.position.set(dv.x, dv.z ?? 0.8, dv.y); }
    else if (kind === "vacuum") { g.add(DEVICE_LOOKS.vacuum({})); g.position.set(dv.x, 0, dv.y); }
    else if (kind === "radar") {
      // the small sensor box on the wall, and up to three people walking where it sees them
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.03), solid("#F3F1EC", { rough: 0.5 })); box.position.z = 0.015; g.add(box);
      g.position.set(dv.x, dv.z ?? 1.9, dv.y); g.rotation.y = ((dv.rot || 0) * Math.PI) / 180; rec.mount = "wall";
      rec.people = [0, 1, 2].map(() => { const p = DEVICE_LOOKS.person({ color: dv.color || "#E86FB0" }); p.visible = false; p.userData.device = dv.id; this.devG.add(p); return p; });
    }
    else if (THINGS[kind]) this.addThing(rec, g, H);
    else if (kind === "curtain") rec.window = this.attachCurtain(dv, H);
    else if (kind === "door" || kind === "lock") rec.door = this.findOpening(dv, ["door"]);
    else if (kind === "tv") rec.screen = dv.item ? null : this.findScreen(dv);
    else { g.position.set(dv.x, 1.2, dv.y); }
    if (dv.item) this.linkItem(rec, g);
    this.devG.add(g);
    this.devices.set(dv.id, rec);
  }
  // a device from the library of real objects (things.js): put where it belongs, with the few helpers its motion needs
  addThing(rec, g, H) {
    const { dv, kind } = rec, T = THINGS[kind], model = T.make(dv); g.add(model);
    rec.mount = T.mount; g.position.set(dv.x, 0, dv.y); g.rotation.y = ((dv.rot || 0) * Math.PI) / 180;
    if (T.mount === "wall") g.position.y = dv.z ?? T.z;
    else if (T.mount === "ceiling") g.position.y = H;
    else if (T.mount === "table") g.position.y = dv.z ?? this.topAt(dv.x, dv.y);
    else if (T.mount === "opening") {
      const win = this.findOpening(dv, ["window", "slider", "door"]);
      if (win) { const op = this.floor.openings.find((o) => o.id === win.userData.opening), n = new THREE.Vector3(0, 0, 1).applyQuaternion(win.quaternion), u = new THREE.Vector3(1, 0, 0).applyQuaternion(win.quaternion), room = this.floor.rooms.find((r) => inside([op.x + n.x * 0.4, op.y + n.z * 0.4], r.pts)), s = room && !ROOM_TYPES[room.type]?.outdoor ? 1 : -1; rec.opening = win; g.position.set(op.x + n.x * s * 0.055 + u.x * (op.width / 2 - 0.09), op.sill + op.height - 0.16, op.y + n.z * s * 0.055 + u.z * (op.width / 2 - 0.09)); g.rotation.y = win.rotation.y + (s < 0 ? Math.PI : 0); }
      else g.position.y = 1.95;
    }
    const part = (n) => { const list = []; rec.obj.traverse((o) => { if (o.name === n && o.material) list.push(o.material); }); return list; };
    rec.shine = (n, v) => { for (const m of part(n)) this.shine(m, v); };
    rec.tint = (n, c) => { for (const m of part(n)) m.emissive.set(c); };
    // an alarm fills its room with flashing light (a real lamp, so walls and furniture catch it)
    rec.alarmLight = (c, on) => { rec.alarming = !!on; if (on && !rec.flash) { rec.flash = new THREE.PointLight(c, 0, 0, 2); rec.flash.position.set(0, T.mount === "ceiling" ? -0.35 : 0.1, 0.35); g.add(rec.flash); } if (rec.flash) { rec.flash.visible = !!on; if (!on) rec.flash.intensity = 0; } };
    rec.pulse = (p) => { if (rec.flash) rec.flash.intensity = (2.6 * p) / Math.max(1e-6, this.renderer.toneMappingExposure); };
  }
  // the height of what stands at a spot (a table, a chest of drawers), so small things stand on it
  topAt(x, y) {
    let top = 0; for (const it of this.floor.items) { const d = dims(it); if (d.mount === "ceiling" || d.mount === "wall" || d.h > 1.35 || it.kind === "rug") continue; const a = ((it.rot || 0) * Math.PI) / 180, dx = x - it.x, dy = y - it.y; if (Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) < d.w / 2 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) < d.d / 2) top = Math.max(top, d.h); }
    return top;
  }
  word(s) { return tr(s); }
  // how bright something that shines looks on screen (1 = white), whatever the camera's exposure is just now
  shine(m, v) { (this._shining ||= new Map()).set(m, v); m.emissiveIntensity = v / this.shineEx(); }
  shineEx() { return this._shineFix || Math.max(1e-6, this.renderer.toneMappingExposure); }
  applyShine() {
    const ex = this.shineEx(); if (ex === this._shineAt) return; this._shineAt = ex;
    for (const [m, v] of this._shining || []) m.emissiveIntensity = v / ex;
    for (const [m, c] of this._airy || []) m.color.copy(c).multiplyScalar(0.92 / ex);
  }
  // drifting dots, beams and rings keep their own colour too
  airy(root) { root.traverse((o) => { const m = o.material; if (m && (o.isPoints || m.isMeshBasicMaterial || o.userData.airy || o.parent?.name === "beams") && m.color && !(this._airy ||= new Map()).has(m)) { this._airy.set(m, m.color.clone()); m.color.multiplyScalar(0.92 / this.shineEx()); } }); }
  // a window, a sliding door or a door that follows its sensor
  swingTo(g, open) { return (dt) => { const done = swingStep(g, open, dt); this.shadowsDirty = true; return !done; }; }
  // a robot that drives itself round: straight on until something is in the way, then a turn. Off: back to its place.
  roam(rec, on, speed = 0.3, outside = false) {
    const g = rec.obj, dv = rec.dv, room = this.floor.rooms.find((r) => inside([dv.x, dv.y], r.pts)), b = this.bounds, solids = (this._solidsR ||= new Map());
    const key = this.version + "|" + this.floor.items.length; if (solids.key !== key) { solids.key = key; solids.list = this.floor.items.map((it) => { const d = dims(it), a = ((it.rot || 0) * Math.PI) / 180; return d.mount === "wall" || d.mount === "ceiling" || it.kind === "rug" ? null : { x: it.x, y: it.y, c: Math.cos(a), s: Math.sin(a), w: d.w / 2 + 0.2, d: d.d / 2 + 0.2 }; }).filter(Boolean); }
    const free = (x, y) => {
      if (outside) { if (x > b.x0 - 1.8 && x < b.x1 + 1.8 && y > b.y0 - 1.8 && y < b.y1 + 1.8 && !room) return false; if (!room && Math.hypot(x - dv.x, y - dv.y) > 6) return false; }
      if (room) { if (!inside([x, y], room.pts)) return false; for (let i = 0, P = room.pts; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], L = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2, k = Math.max(0, Math.min(1, ((x - p[0]) * (q[0] - p[0]) + (y - p[1]) * (q[1] - p[1])) / L)); if (Math.hypot(x - p[0] - k * (q[0] - p[0]), y - p[1] - k * (q[1] - p[1])) < 0.27) return false; } }
      return !solids.list.some((o) => { const dx = x - o.x, dy = y - o.y; return Math.abs(dx * o.c - dy * o.s) < o.w && Math.abs(dx * o.s + dy * o.c) < o.d; });
    };
    if (!rec.way) rec.way = { a: ((dv.rot || 0) * Math.PI) / 180, turn: 0 };
    const W = rec.way; W.on = on;
    return (dt) => {
      dt = Math.min(dt, 0.1); this.shadowsDirty = true;
      if (!W.on) { const dx = dv.x - g.position.x, dy = dv.y - g.position.z, L = Math.hypot(dx, dy); if (L < 0.02) { g.position.set(dv.x, 0, dv.y); return false; } const st = Math.min(L, dt * speed * 2.2); g.rotation.y = Math.atan2(dx, dy); g.position.x += (dx / L) * st; g.position.z += (dy / L) * st; return true; }
      if (Math.abs(W.turn) > 0.02) { const k = Math.sign(W.turn) * Math.min(Math.abs(W.turn), dt * 2); W.turn -= k; W.a += k; g.rotation.y = W.a; return true; }
      const nx = g.position.x + Math.sin(W.a) * dt * speed, ny = g.position.z + Math.cos(W.a) * dt * speed;
      if (free(nx + Math.sin(W.a) * 0.06, ny + Math.cos(W.a) * 0.06) || !free(g.position.x, g.position.z)) { g.position.x = nx; g.position.z = ny; g.rotation.y = W.a; }
      else { W.n = (W.n || 0) + 1; W.turn = (W.n % 2 ? 1 : -1) * (1.7 + ((W.n * 0.618) % 1) * 1.1); }
      return true;
    };
  }
  itemGroup(id) { return this.items.children.find((c) => c.userData.item === id) || null; }
  // a device that is part of a piece of furniture: a TV is that unit's screen, a light is that lamp's bulb (the lamp
  // itself is the fitting), anything else makes the piece glow softly in its colour while it is on
  linkItem(rec, g) {
    const link = this.itemGroup(rec.dv.item); if (!link) return;
    rec.link = link; link.updateWorldMatrix(true, true);
    if (rec.kind === "tv") { const scr = link.getObjectByName("screen"); if (scr) rec.screen = this.prepScreen(scr); return; }
    if (rec.kind === "light") {
      const gw = link.getObjectByName("glow"); if (!gw) return;
      const b = new THREE.Box3().setFromObject(gw), c = b.getCenter(new THREE.Vector3());
      g.visible = false; rec.emitters = null; rec.look = "floor"; rec.mount = "floor";
      rec.lightPos = new THREE.Vector3(c.x, Math.max(0.1, b.min.y - 0.03), c.z); rec.light?.position.copy(rec.lightPos);
      rec.linkGlows = []; link.traverse((o) => { if (o.name === "glow") rec.linkGlows.push(o); });
      return;
    }
    if (rec.dv.glow === false) return;
    // its own copy of each material, so only this piece glows
    rec.linkMats = []; link.traverse((o) => { if (o.isMesh && !o.userData.glass) { o.material = o.material.clone(); if (o.material.emissive) rec.linkMats.push(o.material); } });
  }
  prepScreen(o) { o.material = o.material.clone(); o.material.emissive = new THREE.Color("#ffffff"); o.material.emissiveMap = this.tvTexture(); o.material.emissiveIntensity = 0; return o; }
  // where every device really is in the home, as a box (metres, min x/y/z then max x/y/z): the dashboard pictures carry
  // these so the Home Tour can outline each device exactly on top of it
  deviceBoxes() {
    const out = {}, box = new THREE.Box3(), part = new THREE.Box3();
    this.scene.updateMatrixWorld(true);
    for (const [id, rec] of this.devices) {
      box.makeEmpty();
      const add = (o) => { if (o) { part.setFromObject(o); if (!part.isEmpty()) box.union(part); } };
      if (rec.link && rec.dv.outline !== "device") add(rec.link);
      else if (rec.window) { add(rec.window.g); }
      else if (rec.door) add(rec.door);
      else if (rec.screen) add(rec.screen);
      else if (rec.fx) { for (const c of rec.obj.children) for (const o of c.children.length ? c.children : [c]) if (o !== rec.fx) add(o); }
      else if (rec.obj?.children.length) add(rec.obj);
      if (box.isEmpty()) continue;
      const r = (v) => Math.round(v * 100) / 100;
      out[id] = [r(box.min.x), r(box.min.y), r(box.min.z), r(box.max.x), r(box.max.y), r(box.max.z)];
    }
    return out;
  }
  // radar targets (left/right and ahead, from the sensor) to spots in the home; people glide there smoothly
  placePeople(rec, people) {
    const dv = rec.dv, a = ((dv.rot || 0) * Math.PI) / 180, flip = dv.flip ? -1 : 1;
    const fx = Math.sin(a), fz = Math.cos(a), rx = Math.cos(a) * flip, rz = -Math.sin(a) * flip;
    rec.people.forEach((p, i) => {
      const t = people[i];
      if (!t) { p.userData.goal = null; if (p.visible) this.animate(`y${dv.id}${i}`, (dt) => ghost(p)(false, dt)); return; }
      const gx = dv.x + fx * t[1] - rx * t[0], gz = dv.y + fz * t[1] - rz * t[0];
      if (!p.visible) p.position.set(gx, 0, gz);
      if (!p.userData.goal) { const g = ghost(p); this.animate(`y${dv.id}${i}`, (dt) => g(true, dt)); p.visible = true; } p.userData.goal = [gx, gz];
    });
    this.animate(`r${dv.id}`, (dt) => {
      let moving = false;
      for (const p of rec.people) {
        const g = p.userData.goal; if (!g || !p.visible) continue;
        const dx = g[0] - p.position.x, dz = g[1] - p.position.z, d = Math.hypot(dx, dz), U = p.userData, want = d < 0.03 ? 0 : Math.min(1.5, 0.35 + d * 1.4); U.sp = (U.sp || 0) + (want - (U.sp || 0)) * (1 - Math.exp(-dt * 5));
        if (d >= 0.03) { const st = Math.min(d, U.sp * dt); p.position.x += (dx / d) * st; p.position.z += (dz / d) * st; if (d > 0.06) { const a = Math.atan2(dx, dz) - p.rotation.y; p.rotation.y += Math.atan2(Math.sin(a), Math.cos(a)) * (1 - Math.exp(-dt * 6)); } }
        U.ph = (U.ph || 0) + (U.sp * dt * Math.PI) / 0.62; const sw = Math.min(1, U.sp / 1.1) * 0.55, limb = (n) => p.getObjectByName(n);
        for (const [n, q] of [["legL", 1], ["legR", -1], ["armL", -0.75], ["armR", 0.75]]) { const o = limb(n); if (o) o.rotation.x = Math.sin(U.ph) * sw * q; }
        if (d < 0.03 && U.sp < 0.02) continue; moving = true;
      }
      this.shadowsDirty = true;
      return moving;
    });
  }
  findOpening(dv, types) {
    let best = null, bd = 1.2;
    this.wallsG.traverse((o) => { if (!o.userData.opening) return; const op = this.floor.openings.find((p) => p.id === o.userData.opening); if (!op || !types.includes(op.type)) return; const d = Math.hypot(op.x - dv.x, op.y - dv.y); if (d < bd) { bd = d; best = o; } });
    return best;
  }
  findScreen(dv) {
    let best = null, bd = 1.5;
    this.items.traverse((o) => { if (o.name === "screen") { const p = o.getWorldPosition(new THREE.Vector3()); const d = Math.hypot(p.x - dv.x, p.z - dv.y); if (d < bd) { bd = d; best = o; } } });
    if (best) this.prepScreen(best);
    return best;
  }
  tvTexture() {
    if (this._tv) return this._tv;
    const c = document.createElement("canvas"); c.width = 256; c.height = 144; this._tvc = c;
    this._tv = new THREE.CanvasTexture(c); this._tv.colorSpace = THREE.SRGBColorSpace; this.paintTv(0); return this._tv;
  }
  paintTv(t) {
    const x = this._tvc.getContext("2d"), g = x.createLinearGradient(0, 0, 256, 144);
    const h = (t * 12) % 360;
    g.addColorStop(0, `hsl(${h + 330},70%,45%)`); g.addColorStop(0.5, `hsl(${h + 260},70%,40%)`); g.addColorStop(1, `hsl(${h + 200},75%,45%)`);
    x.fillStyle = g; x.fillRect(0, 0, 256, 144); x.fillStyle = "rgba(255,255,255,.15)"; x.beginPath(); x.arc(70 + Math.sin(t) * 20, 60, 40, 0, Math.PI * 2); x.fill();
    this._tv.needsUpdate = true;
  }
  attachCurtain(dv, H) {
    const win = this.findOpening(dv, ["window", "slider"]); if (!win) return null;
    const op = this.floor.openings.find((p) => p.id === win.userData.opening);
    // it hangs inside: on the side of the wall that has a room (or, between two rooms, on the side it was put)
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(win.quaternion), indoor = (k) => { const r = this.floor.rooms.find((q) => inside([op.x + n.x * 0.4 * k, op.y + n.z * 0.4 * k], q.pts)); return !!r && !ROOM_TYPES[r.type]?.outdoor; };
    const a = indoor(1), b = indoor(-1), side = a !== b ? (a ? 1 : -1) : (dv.x - op.x) * n.x + (dv.y - op.y) * n.z < -0.01 ? -1 : 1;
    // the cloth hangs from its rail and moves a little lower down; more when its window is open or the AC blows
    const sway = (mat, air) => { mat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, air); inBreeze(sh, "float dn = clamp( 1.0 - transformed.y / cH, 0.0, 1.0 ); float s = sin( bT * 0.85 + position.x * 2.2 ) + 0.5 * sin( bT * 1.7 + position.x * 5.1 + dn * 2.0 ); transformed.z += s * bK * cA * dn * dn * 0.085; transformed.x += s * bK * cA * dn * dn * 0.02;"); sh.vertexShader = sh.vertexShader.replace("uniform float bT;", "uniform float cA; uniform float cH; uniform float bT;"); }; mat.customProgramCacheKey = () => "roost-curtain"; };
    const C = makeCurtain(dv, op, win.userData.thick || 0.15, this.hAt(op.x + n.x * 0.4 * side, op.y + n.z * 0.4 * side), sway); if (side < 0) C.g.rotation.y = Math.PI; win.add(C.g);
    return { panels: C.panels, width: C.width, set: C.set, air: C.air, open: 1, target: 1, opening: win.userData.opening, win, g: C.g };
  }
  airStream(g) { const a = airRibbons(this); g.add(a.pts); return a; }
  // switch a device that has no working entity, just here on the screen (for trying the home out)
  // want: true (on / open), false (off / closed) or undefined (the other way round from now)
  pretend(id, want) {
    const rec = this.devices.get(id); if (!rec) return false;
    this.pretends ||= new Map();
    const now = stateOf(rec, this.states, this.opts.editing, this.pretends.get(id));
    if (want === undefined || isOn(rec.kind, now) !== want) { const last = this.pretends.get(id); this.pretends.set(id, pretendNext(rec.kind, now, last)); }
    this.updateDevices(false); this.updateHot?.(); this.request(false);
    return true;
  }
  // several lamps at once, each shown as the state it is given (a light scene, for lamps with no working entity)
  pretendMany(map) { const l = Object.entries(map || {}); if (!l.length) return; this.pretends ||= new Map(); for (const [id, st] of l) if (this.devices.has(id)) this.pretends.set(id, st); this.updateDevices(false); this.updateHot?.(); this.request(false); }
  // is a device on right now (as shown)
  isOn(id) { const rec = this.devices.get(id); return rec ? isOn(rec.kind, stateOf(rec, this.states, this.opts.editing, this.pretends?.get(id))) : false; }
  setStates(states) {
    this.states = states || {}; this.updateDevices(false);
    // a light changed while the photo was being made: start the photo again with the new light
    if (this.photo?.active) { this.photo.stop(); clearTimeout(this._pt); this._pt = setTimeout(() => this.startPhoto(), 900); }
  }
  updateDevices(first) {
    let lightsChanged = false;
    const lightsOn = [];
    for (const rec of this.devices.values()) {
      const s = stateOf(rec, this.states, this.opts.editing, this.pretends?.get(rec.dv.id));
      const key = JSON.stringify(s);
      if (!first && key === rec.key) { if (rec.kind === "light" && s.on) lightsOn.push([rec, s]); continue; }
      rec.key = key;
      if (THINGS[rec.kind] && rec.shine) {
        rec.s = s; const step = THINGS[rec.kind].run(rec, s, this); if (rec.fx) this.airy(rec.fx); this.shadowsDirty = true;
        if (rec.fx && !this._instant) { const on = rec.fx.visible; if (on || (rec.fx.userData.a ?? 0) > 0) { rec.fx.visible = true; this.animate(`x${rec.dv.id}`, (dt) => (on && !rec.fx.visible ? false : showFx(rec.fx, on, dt))); } }
        if (step) { if (this._instant) { for (let k = 0; k < 40 && step(0.2) !== false; k++); } else this.animate(`v${rec.dv.id}`, step); } else if (this._anim?.[`v${rec.dv.id}`]) { this.anims.delete(this._anim[`v${rec.dv.id}`]); delete this._anim[`v${rec.dv.id}`]; }
      } else if (rec.kind === "light") {
        lightsChanged = true;
        if (s.on) lightsOn.push([rec, s]);
        this.fadeLight(rec, s);
      } else if (rec.kind === "curtain" && rec.window) {
        rec.window.target = s.open; this.animate(`c${rec.dv.id}`, (dt) => { const w = rec.window; w.open = spring(w, "o", w.open, w.target, dt, 5, 4.2); w.set(w.open, s.tilt); this.shadowsDirty = true; return w.open !== w.target; });
      } else if ((rec.kind === "door" || rec.kind === "lock") && rec.door) {
        rec.sOpen = !!s.open; this.animate(`o${rec.door.userData.opening}`, this.swingTo(rec.door, rec.sOpen));
        // the bolt turns when it locks
        const turns = []; rec.door.traverse((o) => { if (o.name === "turn") turns.push(o); }); if (rec.kind === "lock" && turns.length) this.animate(`k${rec.dv.id}`, (dt) => { let on = false; for (const o of turns) { const g = s.locked ? Math.PI / 2 : 0; o.rotation.z = spring(o.userData, "z", o.rotation.z, g, dt, 90, 13); if (o.rotation.z !== g) on = true; } return on; });
      } else if (rec.kind === "ac") {
        const blow = (rec.air.pts.visible = this._instant ? s.on : s.on || (rec.airA || 0) > 0);
        rec.s = s; { const c = new THREE.Color(AIR[s.mode] || AIR.cool); this._airy?.delete(rec.air.pts.material); rec.air.u.color.value.copy(c); } const led = rec.obj.getObjectByName("glow"); if (led) this.shine(led.material, s.on ? 2 : 0); this.airy(rec.obj);
        if (blow) this.animate(`a${rec.dv.id}`, (dt) => { rec.airA = near(rec.airA || 0, s.on ? 1 : 0, dt, s.on ? 1.6 : 2.4); return this.stepAir(rec, dt * (0.35 + 0.65 * rec.airA)); });
        const louver = rec.obj.getObjectByName("louver"); if (louver) this.animate(`u${rec.dv.id}`, (dt) => { louver.rotation.x = spring(louver.userData, "x", louver.rotation.x, s.on ? 0.7 : 0, dt, 9, 5.6); return louver.rotation.x !== (s.on ? 0.7 : 0); });
      } else if (rec.kind === "tv" && rec.screen) {
        { const sm = rec.screen.material, a0 = this._shining?.get(sm) || 0, a1 = s.on ? 0.85 : 0; if (this._instant || a0 === a1) this.shine(sm, a1); else { let q = 0; this.animate(`q${rec.dv.id}`, (dt) => { q = Math.min(1, q + dt / (s.on ? 0.7 : 0.25)); this.shine(sm, a0 + (a1 - a0) * (s.on ? q * q * (3 - 2 * q) : 1 - (1 - q) ** 2)); return q < 1; }); this.shine(sm, a0 + 0.001); } }
        if (s.on) this.animate(`t${rec.dv.id}`, (dt) => { this._tvT = (this._tvT || 0) + dt * 0.3; if (((this._tvF = (this._tvF || 0) + 1) % 6) === 0) this.paintTv(this._tvT); return this.states && rec.screen.material.emissiveIntensity > 0; });
      } else if (rec.kind === "fan") {
        const spin = rec.obj.getObjectByName("spin");
        if (spin) this.animate(`f${rec.dv.id}`, (dt) => { const want = s.on ? 11 * (0.25 + (s.speed || 0.7)) : 0; rec.w = (rec.w || 0) + (want - (rec.w || 0)) * (1 - Math.exp(-dt * (s.on ? 1.1 : 0.55))); spin.rotation.y += dt * rec.w; return s.on ? rec.key === key : rec.w > 0.03; });
      } else if (rec.kind === "vacuum") { this.animate(`v${rec.dv.id}`, this.roam(rec, s.on, 0.28));
      } else if (rec.kind === "person") { if (first || this._instant) rec.obj.visible = s.on; else { const g = ghost(rec.obj); this.animate(`p${rec.dv.id}`, (dt) => { this.shadowsDirty = true; return g(s.on, dt); }); } this.shadowsDirty = true; }
      else if (rec.kind === "radar") this.placePeople(rec, s.people || []);
      // a linked piece of furniture glows softly in the device's colour while it is on
      if (rec.linkMats?.length) { const on = !!(s.on || s.open === true || s.open > 0.05), col = new THREE.Color(DEVICE_GLOW[rec.kind] || "#8B6CFF"); for (const m of rec.linkMats) m.emissive.copy(col); const to = on ? 0.22 : 0; if (first || this._instant) for (const m of rec.linkMats) m.emissiveIntensity = to; else this.animate(`g${rec.dv.id}`, (dt) => { let v; for (const m of rec.linkMats) v = m.emissiveIntensity = near(m.emissiveIntensity, to, dt, 7); return v !== to; }); }
    }
    if (lightsChanged || first) this.assignShadows(lightsOn);
    if (lightsChanged && !first) this.reflectSoon(2000);
    this.updateHot();
    this.request(false);
  }
  fadeLight(rec, s) {
    rec.s = s; rec.f ??= 0;
    const target = s.on ? 1 : 0, col = new THREE.Color(s.color || "#ffd29a");
    rec.light.color.copy(col);
    const glows = [...(rec.linkGlows || [])]; rec.obj.traverse((o) => { if (o.name === "glow") glows.push(o); });
    this.animate(`l${rec.dv.id}`, (dt) => {
      rec.f += (target - rec.f) * (1 - Math.exp(-dt * (s.on ? 8 : 5))); if (Math.abs(rec.f - target) < 0.01) rec.f = target;
      this.lightIntensity(rec);
      for (const gw of glows) { gw.material.emissive.copy(col); this.shine(gw.material, rec.f > 0.01 ? 2.1 * Math.max(0.15, rec.f) : 0); }
      return rec.f !== target;
    });
    this.shadowsDirty = true;
  }
  // live: the old simple lights; baked: the real candela (only for the shine, the light itself is baked)
  lightIntensity(rec) {
    const s = rec.s || {}; if (!rec.light) return;
    // hidden strips are never seen shining: all their light is in the stored light
    if ((this.baked || this.rebaking) && rec.mount === "hidden" || rec.dv.style === "cove" && this.baked) { rec.light.intensity = 0; return; }
    const lm = (s.lm || 0) * (rec.lmScale || 1);
    if (this.baked || this.rebaking) { rec.light.distance = 0; rec.light.decay = 2; rec.light.intensity = (rec.cone ? lm / (2 * Math.PI * (1 - Math.cos(rec.cone))) : lm / (4 * Math.PI)) * rec.f * 0.5; }
    else { rec.light.distance = 9; rec.light.intensity = (s.intensity || 0) * rec.f * 0.6; }
  }
  // Real reflections on floors: once the light is ready, each room is photographed in all directions from its
  // middle (a small cube picture) and its floor reflects that, blurred as much as the floor is matt.
  // Done again only when the light changes (lamps, time of day), never every frame.
  reflectSoon(ms = 1500) { clearTimeout(this._refT); if (this.baked && this.quality !== "low") this._refT = setTimeout(() => this.captureReflections(), ms); }
  // glass, curtains and devices carry their room's own picture only while the stored light is shown (it is in real units)
  roomEnv(on) { if (!on) this._roomMats?.clear(); if (!on) for (const m of this._roomLit || []) { m.envMap = null; m.envMapIntensity = 1; } }
  // a material that shows (or is lit by) one room's own picture follows that room's balance
  refK() { return (this._refEx && this.expo ? Math.min(3, this._refEx / this.expo) : 1) * (this.view === "walk" ? 1 : 0.3); }
  ofRoom(id, m) { const L = (this._roomMats ||= new Map()); if (!L.has(id)) L.set(id, new Set()); L.get(id).add(m); m.envMapIntensity = this.roomBal(id); }
  roomBal(id) { const i = this.bakeMgr.data?.meta.rooms.indexOf(id) ?? -1; return ((i >= 0 && this._bal?.[i]) || 1) * (this._refNow || 1); }
  balanceRooms(list) {
    this._bal = list; const rk = this.refK(), moved = Math.abs(rk / (this._refNow || 1) - 1) > 0.03; if (moved) this._refNow = rk; if (!this.bakeMgr.setBalance(list && [1, ...list]) && !moved) return;
    for (const [id, set] of this._roomMats || []) { const v = this.roomBal(id); for (const m of set) m.envMapIntensity = v; }
  }
  captureReflections() {
    if (!this.baked || !this.rooms || this.busy) { if (this.baked) this.reflectSoon(1500); return; }
    const size = this.quality === "high" ? 512 : 256;
    this._pmrem ||= new THREE.PMREMGenerator(this.renderer);
    this._refl ||= new Map();
    // everything as it stands in the room: full walls and the ceiling
    const prevOverride = this._wallsOverride, prevCeil = this.ceilings.visible;
    this._wallsOverride = "full"; const v = this.view; this.view = "walk"; this.applyWalls(); this.view = v; this.ceilings.visible = true;
    // the pictures hold each room's plain light; the balance while walking is added where they are used
    const bal = this.bakeMgr.bal; this.bakeMgr.setBalance(null); this._roomMats?.clear(); this._refEx = this.expo; this._refNow = 1;
    this.bakeMgr.mix(this.renderer);
    // the lamps' own glowing bulbs and shades are left out of the picture: blurred over a whole matt floor they
    // would turn it white (the light they give is in the room already)
    const devWas = this.devG.visible; this.devG.visible = false;
    const tm = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping;
    for (const floor of this.rooms.children) {
      if (floor.name !== "floor" || !floor.userData.room) continue;
      const room = this.floor.rooms.find((r) => r.id === floor.userData.room); if (!room || ROOM_TYPES[room.type]?.outdoor) continue;
      let rec = this._refl.get(room.id);
      if (!rec) { const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType }); rec = { rt, cam: new THREE.CubeCamera(0.05, 60, rt) }; this._refl.set(room.id, rec); }
      const [cx, cz] = centroid(room.pts); rec.cam.position.set(cx, 1.2, cz);
      floor.visible = false; rec.cam.update(this.renderer, this.scene); floor.visible = true;
      rec.env?.dispose(); rec.env = this._pmrem.fromCubemap(rec.rt.texture);
      // the box of the room, so reflections land where they should
      const bb = room.pts.reduce((a, [x, y]) => [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)], [1e9, 1e9, -1e9, -1e9]), hh = this.roomH(room);
      const place = (mm) => { const R = mm.userData.room; if (!R) return; R.rfMin.value.set(bb[0] + 0.06, 0, bb[1] + 0.06); R.rfMax.value.set(bb[2] - 0.06, hh, bb[3] - 0.06); R.rfPos.value.copy(rec.cam.position); };
      const m = floor.material; if (m && !Array.isArray(m)) { place(m); const had = !!m.envMap; m.envMap = rec.env.texture; this.ofRoom(room.id, m); if (!had) m.needsUpdate = true; }
      // mirrors, steel, polished stone and glass-smooth fronts in this room show this room too
      for (const g of this.items.children) {
        if (!inside([g.position.x, g.position.z], room.pts)) continue;
        g.traverse((o) => {
          const live = o.isMesh && o.visible && o.userData.liveMaterial; if (!live || Array.isArray(live) || live.transparent) return;
          if (!(live.metalness > 0.5 || live.clearcoat > 0.3 || live.roughness < 0.3)) return;
          const own = this.bakeMgr.shine(room.id, live), had = !!own.envMap; own.envMap = rec.env.texture; this.ofRoom(room.id, own); place(own); if (!had) own.needsUpdate = true; o.material = own;
        });
      }
      // window glass shows the room in it, faintly by day and clearly at night
      for (const g of this.wallsG.children) {
        if (!g.userData.opening) continue; const nn = new THREE.Vector3(0, 0, 0.35).applyQuaternion(g.quaternion); if (!inside([g.position.x + nn.x, g.position.z + nn.z], room.pts) && !inside([g.position.x - nn.x, g.position.z - nn.z], room.pts)) continue;
        g.traverse((o) => { if (!o.isMesh || !o.userData.glass) return; const gm = o.material, had = !!gm.envMap; if (!gm.userData.room) { const RF = (gm.userData.room = { rfMin: { value: new THREE.Vector3() }, rfMax: { value: new THREE.Vector3() }, rfPos: { value: new THREE.Vector3() } }); gm.onBeforeCompile = (sh) => roomReflection(sh, RF); gm.customProgramCacheKey = () => "roost-glass-room"; } gm.envMap = rec.env.texture; this.ofRoom(room.id, gm); (this._roomLit ||= new Set()).add(gm); place(gm); if (!had) gm.needsUpdate = true; });
      }
      // curtains hang in the light of their room too
      for (const r2 of this.devices.values()) if (r2.window?.panels) { const w0 = r2.window.panels[0], p = w0.getWorldPosition(new THREE.Vector3()), q = r2.window.win.quaternion, n = new THREE.Vector3(0, 0, 0.35).applyQuaternion(q); if (!inside([p.x + n.x, p.z + n.z], room.pts) && !inside([p.x - n.x, p.z - n.z], room.pts)) continue; r2.window.g.traverse((o) => { for (const mm of [].concat(o.material || [])) { const had = !!mm.envMap; mm.envMap = rec.env.texture; this.ofRoom(room.id, mm); (this._roomLit ||= new Set()).add(mm); if (!had) mm.needsUpdate = true; } }); }
      // the small things on the furniture
      for (const g of this.items.children) {
        const st = g.children.find((c) => c.name === "styling"); if (!st || !inside([g.position.x, g.position.z], room.pts)) continue;
        st.traverse((o) => { if (!o.isMesh || Array.isArray(o.material)) return; const base = o.userData.roomless || o.material; o.userData.roomless = base; const key = `${room.id}|${base.uuid}`; let m = (this._devLit ||= new Map()).get(key); if (!m) { m = base.clone(); m.userData.keep = true; this._devLit.set(key, m); } const had = !!m.envMap; m.envMap = rec.env.texture; this.ofRoom(room.id, m); (this._roomLit ||= new Set()).add(m); if (!had) m.needsUpdate = true; o.material = m; });
      }
      // devices (they carry no stored light, so they can move) stand in the light of their room
      for (const r2 of this.devices.values()) {
        if (!r2.obj || !inside([r2.dv.x, r2.dv.y], room.pts)) continue;
        r2.obj.traverse((o) => {
          if (!o.isMesh || o.name || Array.isArray(o.material)) return; const base = o.userData.roomless || o.material; if (!base.userData.shared || base.transparent || base.emissive?.getHex()) return;
          o.userData.roomless = base; const key = `${room.id}|${base.uuid}`; let m = (this._devLit ||= new Map()).get(key); if (!m) { m = base.clone(); m.userData.keep = true; this._devLit.set(key, m); }
          const had = !!m.envMap; m.envMap = rec.env.texture; this.ofRoom(room.id, m); (this._roomLit ||= new Set()).add(m); if (!had) m.needsUpdate = true; o.material = m;
        });
      }
    }
    this.renderer.toneMapping = tm; this.devG.visible = devWas; this.bakeMgr.setBalance(bal);
    // rooms that are gone give their reflection memory back
    const here = new Set(this.floor.rooms.map((r) => r.id));
    for (const [id, rec] of this._refl) if (!here.has(id)) { rec.env?.dispose(); rec.rt.dispose(); this._refl.delete(id); }
    this._wallsOverride = prevOverride; this.applyWalls(); this.ceilings.visible = prevCeil;
    this.request(false);
  }
  // the overview cuts the walls and hides the ceilings: there the sun comes from the bake (which had them)
  cutView() { return this.view !== "walk" && (this.plan?.settings?.walls || this.opts.walls) === "cut"; }
  // called when stored light was put on the home
  onBaked() {
    this.rebaking = false; this.reflectSoon(400);
    for (const rec of this.devices.values()) if (rec.light) { this.lightIntensity(rec); rec.light.castShadow = false; }
    this.hemi.intensity = 0; this.renderer.toneMapping = this.look.tone;
    this.fitSun(); this.shadowsDirty = true; this.request(false);
  }
  setWeather(st) {
    this.sky = st?.state || ""; this.fall();
    // how clear the sky is, from the weather entity
    const c = st?.state || "", cov = st?.attributes?.cloud_coverage;
    let clear = { sunny: 1, "clear-night": 1, windy: 0.9, partlycloudy: 0.55, cloudy: 0.12, fog: 0.08, rainy: 0.1, pouring: 0.05, snowy: 0.1, "snowy-rainy": 0.08, hail: 0.08, lightning: 0.05, "lightning-rainy": 0.05, exceptional: 0.5 }[c] ?? 1;
    if (typeof cov === "number") clear = Math.min(clear, 1 - 0.85 * (cov / 100));
    if (Math.abs(clear - this.clearSky) > 0.01) { this.clearSky = clear; this.fitSun(); }
  }
  // rain or snow outside, as Home Assistant's weather says (sky: another weather, to try it out)
  fall() {
    const w = WET[this.trySky || this.sky], k = this.fxOpt("rain", 1), want = w && k && this.quality !== "low" ? `${w}` : ""; if (want === this._fallKey) return; this._fallKey = want;
    if (want && this._fall?.dead !== undefined) { this.scene.remove(this._fall.o); this._airy?.delete(this._fall.o.material); this._fall.o.geometry.dispose(); this._fall.o.material.dispose(); this._fall = null; }
    if (want && !this._fall) { this._fall = fallOf(this, w[0], w[1]); this.airy(this._fall.o); this.scene.add(this._fall.o); } if (!this._fall) return; const f = this._fall; if (!want) f.dead = 1;
    this.animate("fall", (dt) => { f.u.t.value += dt; f.o.visible = !this.section && !this.planStyle && !this.lineStyle; f.u.a.value = near(f.u.a.value, f.dead ? 0 : 0.75 * k, dt, 1.4); if (f.dead && f.u.a.value === 0) { this.scene.remove(f.o); this._airy?.delete(f.o.material); f.o.geometry.dispose(); f.o.material.dispose(); this._fall = null; return false; } return this._fall === f; });
  }
  // camera-style mixing: how strongly each lamp, window and the sun shine right now
  bakeWeights(dt = 0) {
    const mgr = this.bakeMgr; if (!mgr.active) return;
    const adapt = (hex, k = 0.55) => { const c = new THREE.Color(hex), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; return [c.r + (l - c.r) * k, c.g + (l - c.g) * k, c.b + (l - c.b) * k].map((v) => v / Math.max(l, 1e-3)); };
    const lights = {}, windows = {};
    let cSum = 0, cN = 0;
    for (const rec of this.devices.values()) {
      if (rec.kind === "light" && rec.s) { const c = adapt(rec.s.color); lights[rec.dv.id] = c.map((v) => v * (rec.s.lm || 0) * (rec.f || 0)); }
      if (rec.kind === "curtain" && rec.window) { const f = 0.12 + 0.88 * rec.window.open; windows[rec.window.opening] = f; cSum += f; cN++; }
    }
    const sk = this.skyNow || { L: 0, E: 0, sky: [1, 1, 1], sun: [1, 1, 1] };
    const room = this.view === "walk" && this.walkRoomId ? (mgr.data.meta.rooms.indexOf(this.walkRoomId)) : -1;
    const outdoor = (id) => ROOM_TYPES[this.floor.rooms.find((r) => r.id === id)?.type]?.outdoor, inside = mgr.data.meta.rooms.map((id, i) => (outdoor(id) ? -1 : i)).filter((i) => i >= 0);
    const gains = [1, ...this.floor.rooms.map((r) => r.gain || 1)];
    // the eye adapts to daylight colour too (like a camera's white balance), not only to lamps
    const hexOf = (c) => "#" + c.map((v) => Math.round(Math.min(1, v) * 255).toString(16).padStart(2, "0")).join("");
    const skyC = adapt(hexOf(sk.sky.map((v) => v ** (1 / 2.2))), 0.85 - 0.42 * Math.max(0, Math.min(1, (6 - (sk.el ?? 30)) / 8))), sunC = adapt(hexOf(sk.sun.map((v) => v ** (1 / 2.2))), 0.5);
    const accents = new Set(); for (const rec of this.devices.values()) if (rec.kind === "light" && rec.look === "focus") accents.add(rec.dv.id);
    mgr.update({ inside, accents, lights, windows, sky: skyC.map((v) => v * sk.L), sun: sunC.map((v) => v * sk.E), sunKeyW: mgr.sunKeyWeights(sk.az, sk.el), curtainAvg: cN ? cSum / cN : 1, room, roomGain: gains, cut: this.cutView() && !this.liveSun() });
    // One steady exposure, set by the daylight only (never by the lamps), like a photographer who sets the camera
    // once for the room. At night it rests on a fixed evening level, so switching lamps never makes the picture jump.
    // Lamps then add a soft, capped pool and their warmth on top (see bakeLampCap): more lamps feel cosier, not glaring.
    const LK = this.look, NIGHT = LK.night, mood = this.plan?.settings?.mood ?? 1;
    const Lb = Math.max(0, (0.45 * (mgr.Ebase || 0)) / Math.PI), Lref = Math.sqrt(Lb * Lb + NIGHT * NIGHT);
    const wants = (E) => { const L = Math.max(0, (0.45 * E) / Math.PI), d = (L * L) / (L * L + 225); return (LK.nightKey + (LK.key * (this.view === "walk" ? 1 : 1.3) - LK.nightKey) * d) / Math.sqrt(L * L + NIGHT * NIGHT); };
    // as the sun goes down the home is let sink into the dusk a little, so the lamps come forward and the blue shows
    const dz = (a, b, v) => Math.max(0, Math.min(1, (v - a) / (b - a))), sel = this.skyNow?.el ?? 30, dusk = 1 - 0.55 * dz(16, -2, sel) * dz(-9.5, -5, sel);
    const target = wants(mgr.Ebase || 0) * dusk;
    // the strongest a lamp's light can get on a surface (lux): a bright pool near the lamp, softer further away
    mgr.U.bakeLampCap.value = LK.cap * mood;
    // the dark is never pitch black: a soft, slightly cool fill (moonlight and the glow of other rooms) that only
    // matters when there is little daylight, so corners and the outside of the house stay readable at night
    const fill = (LK.fill * mood * NIGHT) / Lref; mgr.U.bakeFill.value.set(fill * 0.86, fill * 0.92, fill);
    // adapts gently (about a second) when daylight changes or you walk into another room, at once after a big jump
    const now = performance.now(), el = Math.min(1, (now - (this._expoT || now)) / 1000); this._expoT = now;
    const ratio = this.expo ? Math.max(target / this.expo, this.expo / target) : 99;
    // from room to room it always fades, however different their light is
    if (this.view !== "walk") this._expoRoom = null;
    else if (this._expoRoom !== room) { this._expoFade = this._expoRoom != null; this._expoRoom = room; }
    if (ratio < 1.02) this._expoFade = false;
    this.expo = this._sunTo || now - (this._sunHeld || -1e9) < 400 || (ratio > 4 && !(this._expoFade && this.expo)) ? target : this.expo + (target - this.expo) * Math.min(1, el * 1.5);
    this.renderer.toneMappingExposure = this.expo * (this.plan?.settings?.exposure || 1); this.applyShine();
    // the rooms you see through the doors keep a pleasant brightness too (in steps of 2%, so a settled view rests)
    this.balanceRooms(this.view === "walk" && !this.section && this._expoRoom >= 0 ? mgr.data.meta.rooms.map((id, i) => (i === room && ratio < 1.02 ? 1 : 1.02 ** Math.round(Math.log(balance(wants(mgr.roomBase[i]), this.expo)) / Math.log(1.02)))) : null);
    this._expoMoving = Math.abs(target - this.expo) > target * 0.01;
    if (this._expoMoving) this.dirty = true;
    // where the picture starts to ease off towards white, and the most it can reach, for the stored light and the live sun
    const exNow = Math.max(1e-6, this.renderer.toneMappingExposure); mgr.U.bakeKnee.value.set(1.1 / exNow, 2.45 / exNow);
    if (this.sunLux != null && this.sun.intensity > 0) this.sun.intensity = Math.min(this.sunLux, 1.35 / exNow);
    // reflections of the sky follow the daylight only (no glare at night)
    this.scene.environmentIntensity = Math.max(0.03, Lb) * 0.9;
    // the garden: its own sun (with the live sun's shadows) and the sky, both toned down to sit with the rooms
    // (like a camera metering for the garden: bright noon and soft evening both land at a pleasant level; night stays dark)
    const sn = this.skyNow || { E: 0, L: 0, sun: [1, 1, 1] }, ex = Math.max(1e-6, this.renderer.toneMappingExposure);
    const low = Math.max(0, Math.min(1, (14 - (sn.el || 0)) / 14)), OUT = Math.min(0.1 + 0.3 * low, 10.7 / (ex * (sn.E * 0.5 * Math.max(0.25, Math.sin(((sn.el || 0) * Math.PI) / 180)) + Math.PI * (sn.L || 0)) + 1e-6));
    GARDEN.gEnvK.value = OUT * (1.9 + 0.8 * low); GARDEN.gSunCol.value.setRGB(...sn.sun).multiplyScalar(sn.E * 0.5 * OUT * 0.82); { const nf = 1 + 1.6 * (this.nightK || 0); GARDEN.gFill.value.setRGB(fill * 0.62 * nf, fill * 0.86 * nf, fill * nf); }

    this.skyBackdrop(ex);
    // the view outside, when you walk through the rooms
    if (this.view === "walk" && !this.section && this.plan?.settings?.hdr !== false) {
      const sky = this.photoSky(ex);
      if (sky?.tex) { this.scene.background = sky.tex; this.scene.backgroundIntensity = sky.intensity; this._isSkyBg = true; }
    }
  }
  // "Real sky" setting: a real sky photo (HDR panorama) all round the house. It is never shown in the editor (it would
  // get in the way while you draw); it is loaded here so the photos and dashboard pictures can light the rooms with it
  // and show it past the garden and through the windows.
  skyBackdrop(ex) {
    const want = this.plan?.settings?.hdr !== false;
    if (this._isSkyBg && (this.view !== "walk" || this.section || !want)) { this.scene.background = null; this._isSkyBg = false; this.dirty = true; }
    if (want) this.backSky(this.skyName());
  }
  skyName() {
    const el = this.skyNow?.el ?? 30;
    return el > 40 ? "qwantani_noon_puresky" : el > 14 ? "qwantani_afternoon_puresky" : el > -5 ? "qwantani_sunset_puresky" : "qwantani_night_puresky";
  }
  // the real sky for a photo: the picture and how bright it should be at this exposure (null when "Real sky" is off)
  photoSky(ex) {
    if (this.plan?.settings?.hdr === false) return null;
    const sky = this.backSky(this.skyName());
    if (!sky?.tex) return null;
    const el = this.skyNow?.el ?? 30, day = Math.max(0, Math.min(1, (el + 4) / 14));
    return { tex: sky.tex, mean: sky.mean || 1, intensity: (0.12 + 0.7 * day) / (Math.max(1e-6, ex) * (sky.mean || 1)) };
  }
  // the sky photo for the backdrop: Home Assistant fetches it once from Poly Haven; until then (or offline) the built-in one
  backSky(name) {
    this._back ||= {};
    const got = this._back[name];
    if (got?.tex) return got;
    if (!got && this.skySource) {
      this._back[name] = { loading: true };
      Promise.resolve().then(() => this.skySource(name)).then((buf) => {
        if (!buf) throw new Error("no sky");
        const d0 = new HDRLoader().parse(buf), d = half({ ...d0, data: calmSun(d0.data), type: THREE.FloatType }), tex = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type);
        tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.LinearSRGBColorSpace; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.flipY = true; tex.needsUpdate = true;
        this._back[name] = { tex, mean: skyMean(d.data) }; this.dirty = true; this.request?.(false);
      }).catch(() => { this._back[name] = { failed: true }; this.dirty = true; });
    }
    if (!this._skyWanted) { this._skyWanted = true; this.loadSky(this.skyKind || "day"); }
    return this.skyTexture ? { tex: this.skyTexture, mean: this.skyMean } : null;
  }
  assignShadows(on) {
    const max = { low: 0, medium: 2, high: 4 }[this.quality], size = { low: 256, medium: 512, high: 1024 }[this.quality];
    on.sort((a, b) => b[1].intensity - a[1].intensity);
    for (const rec of this.devices.values()) if (rec.light) rec.light.castShadow = false;
    if (this.baked) return;
    on.slice(0, max).forEach(([rec]) => { rec.light.castShadow = true; rec.light.shadow.mapSize.set(size, size); rec.light.shadow.bias = -0.002; rec.light.shadow.radius = 4; rec.light.shadow.camera.near = 0.1; });
    this.shadowsDirty = true;
  }
  stepAir(rec, dt) {
    const a = rec.air, dv = rec.dv, sw = rec.s?.swing; a.t += dt; a.u.t.value = a.t * (0.6 + 0.8 * (rec.s?.fan ?? 0.5));
    // it blows where the louvre points: down or far out, to one side, or sweeping from side to side
    a.u.drop.value = dv.airDown ?? 0.55; a.u.turn.value = ((dv.airTurn || 0) * Math.PI) / 180 + (sw ? Math.sin(a.t * 0.8) * 0.5 : 0);
    a.u.amp.value = (rec.airA ?? 1) * (this.fxOpt("air", 1) || 0) * 0.62; if (rec.airA === 0) a.pts.visible = false;
    return a.pts.visible;
  }
  // how strong an effect is in this home's settings (0 is off)
  fxOpt(k, d) { const v = this.fxOver?.[k] ?? this.plan?.settings?.fx?.[k]; return v === false ? 0 : v === true || v == null ? d : Number(v); }
  // every lamp fade finished at once (for pictures that are taken right after a switch)
  settleLights() { for (const [id, fn] of Object.entries(this._anim || {})) if (id[0] === "l" && this.anims.has(fn)) { for (let k = 0; k < 6 && fn(1); k++); this.anims.delete(fn); } }
  animate(id, fn) { this._anim ||= {}; if (this._anim[id]) this.anims.delete(this._anim[id]); this._anim[id] = fn; this.anims.add(fn); this.request(false); }

  // ---------------------------------------------------------------- sun and sky
  setSun(sunState) { this.sunState = sunState; this.fitSun(); this.reflectSoon(3000); }
  // where the sun should stand: the real one, or the time of day that was picked
  sunWant() {
    const s = this.sunState; let el = s ? Number(s.attributes?.elevation ?? 35) : 35, az = s ? Number(s.attributes?.azimuth ?? 200) : 200;
    // a chosen time of day (on this screen, or in the home's settings) instead of the real sun right now
    // while designing in the Atelier the home is shown by day (unless a time is chosen), so it is easy to see;
    // Try it, the dashboard and the pictures follow the home's own choice (the real time when none is chosen)
    const ft = this.opts.forceTime || this.viewTime || (this.nowTime ? null : this.plan?.settings?.time) || (this.opts.editing && !this.liveTime && this._wallsOverride == null ? "noon" : undefined);
    if (ft?.el != null) return { el: ft.el, az: ft.az }; const T = TIMES[ft]; if (T) [el, az] = T; return { el, az };
  }
  // the sun held by a finger: it follows at once
  sunTo(el, az) { this._sunTo = null; this._sunAt = { el, az }; this._sunHeld = performance.now(); this.layoutSun(el, az); }
  // where a device is on the screen: the middle of what you see of it
  midOf(id) { const l = this.shapesOf(id), r = this.devices.get(id); if (!r) return null; const bx = new THREE.Box3(), v = new THREE.Vector3(); for (const o of l) { o.updateMatrixWorld(true); bx.expandByObject(o); } if (bx.isEmpty()) v.set(r.dv.x, r.lightPos?.y ?? 1.2, r.dv.y); else bx.getCenter(v); v.project(this.camera); return [((v.x + 1) / 2) * this.size[0], ((1 - v.y) / 2) * this.size[1]]; }
  // the time shown on this screen only (null: the home's own)
  setTime(k) { this.viewTime = k === "now" ? null : k || null; this.nowTime = k === "now"; this.fitSun(); this.reflectSoon(3000); }
  // The sun never jumps: it travels to its new place, the shadows sweep round with it and the sky changes on the way.
  fitSun() {
    const w = this.sunWant(), at = this._sunAt, secs = this.fxOpt("sky", 2.6), far = at && (Math.abs(at.el - w.el) > 2.5 || Math.abs(((w.az - at.az + 540) % 360) - 180) > 6);
    if (!at || !far || !secs || this._instant || this.busy || this.opts.forceTime || !this.visible || !this.devices.size || this.photo?.active || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) { this._sunAt = w; this._sunTo = null; return this.layoutSun(w.el, w.az); }
    if (this._sunTo && Math.abs(this._sunTo.el - w.el) < 0.01 && Math.abs(this._sunTo.az - w.az) < 0.01) return this.layoutSun(at.el, at.az);
    // out of the night it rises where it should; into the night it sets where it is
    const from = { el: at.el, az: at.el < -1 ? w.az : at.az }, to = { el: w.el, az: w.el < -1 ? from.az : w.az }, turn = ((to.az - from.az + 540) % 360) - 180; let k = 0, n = 0, then = performance.now(); this._sunTo = w;
    this.animate("sun", () => {
      if (this._sunTo !== w) return false; const now = performance.now(); k = Math.min(1, k + Math.min(0.25, (now - then) / 1000) / secs); then = now; const q = k * k * (3 - 2 * k); this._sunAt = { el: from.el + (to.el - from.el) * q, az: from.az + turn * q };
      if (k >= 1) { this._sunAt = w; this._sunTo = null; } this.layoutSun(this._sunAt.el, k >= 1 ? w.az : this._sunAt.az); if (k < 1 && n++ % 3) this.shadowsDirty = false; return k < 1;
    });
    this.layoutSun(from.el, from.az);
  }
  layoutSun(el, az) {
    const b = this.bounds || { x0: 0, y0: 0, x1: 10, y1: 8 }, cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2, r = Math.max(b.x1 - b.x0, b.y1 - b.y0), north = ((this.plan?.north || 0) * Math.PI) / 180;
    this.nightK = Math.max(0, Math.min(1, (3 - el) / 5)); for (const m of [this._pathM, this._stringM]) if (m) this.shine(m, this.nightK * (m === this._stringM ? 2.6 : 2.2) * (this.fxOpt("gardenLamps", 1) ? 1 : 0));
    // the floors' reflections are photographed again when the daylight changes (a day picture would glow at night)
    const sunKey = `${Math.round(el / 3)}|${Math.round(az / 10)}`; if (this._sunKey !== undefined && sunKey !== this._sunKey) this.reflectSoon(700); this._sunKey = sunKey;
    const day = Math.max(0, Math.min(1, (el + 4) / 14));
    const e = (Math.max(el, 4) * Math.PI) / 180, a = (az * Math.PI) / 180 + north;
    this.sun.position.set(cx + Math.sin(a) * Math.cos(e) * r * 2, Math.sin(e) * r * 2, cz - Math.cos(a) * Math.cos(e) * r * 2);
    this.sun.target.position.set(cx, 0, cz);
    const sc = this.sun.shadow.camera; Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: r * 5 }); sc.updateProjectionMatrix();
    const ms = { low: 1024, medium: 2048, high: 4096 }[this.quality]; if (this.sun.shadow.mapSize.x !== ms) { this.sun.shadow.mapSize.set(ms, ms); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.sun.intensity = 1.8 * day; this.sun.color.copy(ramp(SUN_COL, el));
    // real sun and sky (lux and cd/m²) for the baked light
    const clear = this.clearSky ?? 1, se = Math.sin((Math.max(el, 0) * Math.PI) / 180);
    const Esun = el > 0 ? 95000 * clear * se ** 0.35 * Math.min(1, el / 4) : 0;
    const Lsky = el > -6 ? (3200 + 1800 * clear) * Math.max(0, Math.sin(((el + 6) * Math.PI) / 180)) ** 0.9 + 0.05 : 0.04;
    const sunCol = ramp(SUN_COL, el), skyCol = ramp(SKY_COL, el); if (clear < 0.5) skyCol.lerp(new THREE.Color("#eef0f2"), Math.max(0, Math.min(1, (el - 2) / 8)) * 0.9);
    this.skyNow = { E: Esun, L: Lsky, az, el, sun: [sunCol.r, sunCol.g, sunCol.b], sky: [skyCol.r, skyCol.g, skyCol.b] };
    for (const rec of this.devices.values()) if (rec.kind === "light") rec.ctx = { night: el < 0 };
    if (this._night !== (el < 0)) { const first = this._night === undefined; this._night = el < 0; if (!first && this.devices.size) this.updateDevices(false); }
    // sun patches on the floor stay bright but never blinding (the eye squints, the camera rolls off)
    // the sun is drawn live (sharp patches, crisp shadows) everywhere, except on Low quality where the overview uses the stored sun
    const bakedSun = this.cutView() && !this.liveSun();
    if (this.baked) { this.sun.intensity = bakedSun ? 0 : Esun * 0.5; this.sun.color.copy(sunCol); this.hemi.intensity = 0; this.sunBlockers(this.view !== "walk"); }
    this.sunLux = this.baked && !bakedSun ? Esun * 0.5 : null;
    if (this.rebaking) { this.sun.intensity = this.cutView() ? 0 : Esun * 0.5; this.sun.color.copy(sunCol); }
    this.hemi.intensity = this.rebaking ? 0 : 0.14 + 0.26 * day; this.hemi.color.set(day > 0.3 ? "#eaf2ff" : "#6b79b8"); this.hemi.groundColor.set(day > 0.3 ? "#b8ad9c" : "#222846");
    const kind = el > 14 ? "day" : el > -5 ? "sunset" : "night";
    // the outdoor panoramas are much brighter than a room, so they are toned down indoors
    if (!this.baked && !this.rebaking) this.scene.environmentIntensity = 0.1 + 0.28 * day;
    this.useSky(kind);
    if (!this.baked && !this.rebaking) { this.renderer.toneMappingExposure = 0.55 + (1 - day) * 0.25; this.applyShine(); }
    // without stored light the garden is lit like the rooms (it must not keep the levels of a home shown before)
    if (!this.baked && !this.rebaking) { GARDEN.gEnvK.value = 1; GARDEN.gSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.5); GARDEN.gFill.value.setRGB(0, 0, 0); }
    this.isDay = day > 0.3;
    this.emit("sky", { day });
    this.shadowsDirty = true; this.request(false);
  }

  // the panorama for this time of day; the studio light stays until it has loaded
  // the panorama is only used for photos, so it is only downloaded when a photo is made (it is 1.5 MB)
  useSky(kind) { this.skyKind = kind; if (this._skyWanted) this.loadSky(kind); }
  ensureSky() {
    this._skyWanted = true;
    const kind = this.skyKind || "day";
    if (this._skies?.[kind]?.equirect) return Promise.resolve();
    return new Promise((res) => { this._skyWait = res; this.loadSky(kind); setTimeout(res, 8000); });
  }
  loadSky(kind) {
    this._skies ||= {};
    // the live view keeps its soft studio light; the panorama lights the photo, as in a studio render
    const apply = () => { if (this.skyKind !== kind) return; this.skyTexture = this._skies[kind].equirect; this.skyMean = this._skies[kind].mean; this._skyWait?.(); this._skyWait = null; this.dirty = true; this.request?.(false); };
    if (this._skies[kind]?.equirect) return apply();
    if (this._skies[kind]) return;
    this._skies[kind] = {};
    new HDRLoader().load(`${ENV_BASE.url}${kind}.hdr`, (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      // average brightness of the sky picture (to scale it to the real sky in photos)
      this._skies[kind] = { equirect: tex, mean: skyMean(tex.image.data) };
      apply();
    }, undefined, () => { delete this._skies[kind]; });
  }

  // ---------------------------------------------------------------- views
  center() { const b = this.bounds || { x0: 0, y0: 0, x1: 10, y1: 8 }; return new THREE.Vector3((b.x0 + b.x1) / 2, 0, (b.y0 + b.y1) / 2); }
  // where the camera stands for a view (also used by the background photo studio, with its own camera)
  pose(view, walkRoom, aspect = this.camera.aspect, close = false) {
    const c = this.center(), b = this.bounds || { x0: 0, y0: 0, x1: 10, y1: 8 };
    let pos, target = c.clone(), fov = 32, room = null;
    if (view === "top") { const half = Math.tan((30 * Math.PI) / 360); pos = new THREE.Vector3(c.x, Math.max((b.x1 - b.x0) / aspect, b.y1 - b.y0) * 1.12 / (2 * half), c.z + 0.01); fov = 30; }
    else if (view === "walk") {
      room = walkRoom || this.floor.rooms.find((x) => x.type === "living") || this.floor.rooms[0];
      const [x, y] = centroid(room.pts), bb = room.pts;
      const far = bb.reduce((m, p) => (Math.hypot(p[0] - x, p[1] - y) > Math.hypot(m[0] - x, m[1] - y) ? p : m), bb[0]);
      // eye level, looking straight ahead so walls stay upright like in a professional interior photo
      pos = new THREE.Vector3(x + (far[0] - x) * 0.72, EYE, y + (far[1] - y) * 0.72); target = new THREE.Vector3(x - (far[0] - x) * 0.4, EYE - 0.14, y - (far[1] - y) * 0.4); fov = 60;
    } else if (close && walkRoom && view === "3d") {
      // one room close up, seen from the same angle as the whole home (so the dashboard can zoom from one to the other)
      const rb = bounds(walkRoom.pts), [rx, ry] = [(rb.x0 + rb.x1) / 2, (rb.y0 + rb.y1) / 2];
      const R = 0.5 * Math.hypot(rb.x1 - rb.x0, rb.y1 - rb.y0) + 0.4, v = (fov * Math.PI) / 360, hh = Math.atan(Math.tan(v) * aspect);
      const dist = (R / Math.sin(Math.min(v, hh))) * (aspect < 1 ? 0.95 : 0.8);
      target = new THREE.Vector3(rx, 0.6, ry); room = walkRoom;
      pos = new THREE.Vector3(rx + dist * 0.38, 0.6 + dist * 0.72, ry + dist * 0.62);
    } else {
      // as close as the whole home fits, seen from the south-east at about 45°
      const dir = new THREE.Vector3(0.38, 0.72, 0.62).normalize(); pos = c.clone().addScaledVector(dir, this.fitDist(b, 2.4, c, dir, fov, 0.84, 0.8, aspect));
    }
    return { pos, target, fov, room };
  }
  // a tall picture (a phone): the home is turned and seen from a bit higher, whichever way fills the picture best, and set
  // in the part above the dock
  poseTall() {
    const c = this.center(), b = this.bounds || { x0: 0, y0: 0, x1: 10, y1: 8 }, fov = 32, H = this.size?.[1] || 600, low = Math.min(0.4, (this.homePad || 0) / H); let best = null;
    for (const el of [0.8, 0.95, 1.06]) for (const az of [0.55, 0.22, 0.95, 1.25, -0.22, -0.55, -0.95, -1.25]) {
      const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)), q = this.fitDist(b, 2.4, c, dir, fov, 0.94, 0.9 * (1 - low)), cost = q * (1 + (el - 0.8) * 0.12 + Math.abs(az - 0.55) * 0.02); if (!best || cost < best.cost) best = { cost, q, dir }; }
    const { q, dir } = best, up = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(dir.z, 0, -dir.x).normalize()), target = c.clone().addScaledVector(up, -q * Math.tan((fov * Math.PI) / 360) * low);
    return { pos: target.clone().addScaledVector(dir, q), target, fov, room: null };
  }
  frame(view, instant = false) {
    if (this.focusId) { this.focusId = null; this.over?.room(null); this.animate("over", (dt) => this.over.step(dt)); this.emit("focus", null); }
    this.view = view; this.walker?.stop(); this.controls.maxDistance = 80;
    const { pos, target, fov, room } = view === "3d" && this.camera.aspect < 0.95 ? this.poseTall() : this.pose(view, this.walkRoom);
    if (view === "walk" && room) { this.walkRoomId = room.id; this.kbActive = true; }
    this.controls.enabled = view !== "walk";
    this.controls.maxPolarAngle = view === "top" ? 0.15 : Math.PI * 0.47;
    this.controls.minPolarAngle = 0;
    this.controls.enableRotate = view !== "top";
    // seen from above, one finger or the left button moves the plan around (there is nothing to turn)
    this.controls.mouseButtons.LEFT = view === "top" ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    this.controls.touches.ONE = view === "top" ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    this.tweenTo(pos, target, fov, instant ? 0 : 1.15);
    this.applyWalls();
    if (this.devices.size) this.updateHot();
    this.emit("view", view);
  }
  tweenTo(pos, target, fov, dur = 0.9) {
    if (!dur) { this.camera.position.copy(pos); this.controls.target.copy(target); this.camera.fov = fov; this.camera.updateProjectionMatrix(); this.camera.lookAt(target); this.request(true); return; }
    this.tween = { t: 0, dur, p0: this.camera.position.clone(), p1: pos, t0: this.controls.target.clone(), t1: target, f0: this.camera.fov, f1: fov };
  }
  stepTween(dt) {
    const tw = this.tween; tw.t = Math.min(1, tw.t + dt / tw.dur); const k = ease(tw.t);
    this.camera.position.lerpVectors(tw.p0, tw.p1, k); this.controls.target.lerpVectors(tw.t0, tw.t1, k);
    this.camera.fov = tw.f0 + (tw.f1 - tw.f0) * k; this.camera.updateProjectionMatrix(); this.camera.lookAt(this.controls.target);
    this.request(true);
    if (tw.t >= 1) { this.tween = null; if (this.view === "walk") this.walker.clearView(this.camera.position.x, this.camera.position.z); }
  }
  home() { this.userMoved = false; this.frame(this.view === "walk" ? "3d" : this.view || "3d"); }
  // walk to a spot (from a tap on the plan or on the floor): on foot, round what is in the way
  walkToPoint(x, y) {
    const room = this.floor?.rooms.find((r) => inside([x, y], r.pts)); if (!room) return false; this.kbActive = true; this.tween = null;
    this.touchMark(new THREE.Vector3(x, 0.012, y), null);
    if (this.walker.goTo(x, y)) return true;
    // another part of the home, with no door to it: straight there. A spot you can't stand in (inside a wall) is left alone
    if (!this.walker.free(x, y)) return false;
    this.walker.stop(); const dir = new THREE.Vector3().subVectors(this.controls.target, this.camera.position), to = new THREE.Vector3(x, EYE, y);
    this.walkRoomId = room.id; this.walkRoom = room; this.tweenTo(to, to.clone().add(dir), this.camera.fov, 1.1); this.updateHot(); return true;
  }
  // another room: on foot when you are already inside
  walkTo(roomId) {
    const room = this.floor.rooms.find((r) => r.id === roomId); if (!room) return;
    if (this.view === "walk" && !this.tween) { const { pos, target } = this.pose("walk", room); if (this.walker.goTo(pos.x, pos.z, Math.atan2(target.x - pos.x, target.z - pos.z))) { this.emit("view", "walk"); return; } }
    this.walkRoom = room; this.frame("walk");
  }
  walkLook(e) {
    if (this.view !== "walk" || !this._drag) return;
    const dx = e.clientX - this._drag.x, dy = e.clientY - this._drag.y; this._drag.x = e.clientX; this._drag.y = e.clientY; this._drag.moved += Math.abs(dx) + Math.abs(dy);
    if (this._drag.moved < 5) return; this.tween = null; this.walker.turn(dx, dy);
  }
  // ---- the live map: a sheet of colour on each room's floor, a value over it, and the energy on its way
  setLayer(key, list = []) {
    const L = LAYERS[key]; this.layer = L ? key : null; const g = (this.layerG ||= new THREE.Group()); if (!g.parent) this.scene.add(g); g.name = "layer";
    const want = new Map(L ? list.map((q) => [q.room.id, q]) : []); this.marks = L ? list.map((q) => { const [x, z] = centroid(q.room.pts); return { id: q.room.id, name: q.room.name, text: q.text, dim: q.dim, color: `rgb(${L.color(q.value).map(Math.round)})`, pos: new THREE.Vector3(x, 1.25, z) }; }) : [];
    for (const [id, q] of want) {
      let m = g.children.find((c) => c.userData.room === id && !c.userData.gone);
      const sig = `${key}|${q.value.toFixed(2)}|${q.points.map((p) => p.map((v) => v.toFixed(1)))}|${q.room.pts}`;
      if (m && m.userData.sig !== sig && (m.userData.key !== key || m.userData.pts !== String(q.room.pts))) { m.userData.gone = true; m.userData.to = 0; m = null; }
      if (!m) {
        const sh = new THREE.Shape(q.room.pts.map(([x, y]) => new THREE.Vector2(x, -y))), geo = new THREE.ShapeGeometry(sh); geo.rotateX(-Math.PI / 2); const cv = document.createElement("canvas"), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
        m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.position.y = 0.035; m.raycast = () => {}; m.renderOrder = 3; m.frustumCulled = false; m.userData = { room: id, key, pts: String(q.room.pts), cv }; g.add(m);
      }
      if (m.userData.sig !== sig) { m.userData.sig = sig; const b = paintRoom(m.userData.cv, q, L.color), uv = m.geometry.attributes.uv, ps = m.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (ps.getX(i) - b[0]) / (b[2] - b[0]), 1 - (ps.getZ(i) - b[1]) / (b[3] - b[1])); uv.needsUpdate = true; m.material.map.needsUpdate = true; }
      m.userData.to = 0.72 * q.a;
    }
    for (const m of g.children) if (m.isMesh && !want.has(m.userData.room)) { m.userData.gone = true; m.userData.to = 0; }
    this.airy(g);
    if (this._instant) { for (const m of g.children) if (m.isMesh) m.material.opacity = m.userData.to; }
    else this.animate("layer", (dt) => { let on = false; for (const m of [...g.children]) { if (!m.isMesh) continue; m.material.opacity = near(m.material.opacity, m.userData.to, dt, 5); if (m.material.opacity !== m.userData.to) on = true; else if (m.userData.gone) { g.remove(m); this._airy?.delete(m.material); m.material.map.dispose(); m.material.dispose(); m.geometry.dispose(); } } return on; });
    this.energyFlow(key === "power" ? list : null); this.updateHot(); this.request(true);
  }
  // where the power goes: from the sun and the meter to the car and the rooms that use it, faster when it is more
  energyFlow(list) {
    if (this._flow) { this.layerG.remove(this._flow.g); this._flow.g.traverse((o) => { o.geometry?.dispose(); if (o.material) { this._airy?.delete(o.material); o.material.dispose(); } }); this._flow = null; } if (!list) { this.animate("flow", () => false); return; }
    const by = (k) => [...this.devices.values()].filter((d) => d.kind === k), W = (d) => { const s = this.states[d.dv.entity], v = parseFloat(s?.state); return Number.isFinite(v) ? v * (s.attributes?.unit_of_measurement === "kW" ? 1000 : 1) : d.s?.on ? 1500 : 0; }, at = (d, y = 0.12) => new THREE.Vector3(d.dv.x, y, d.dv.y);
    const meter = by("power")[0] || by("battery")[0], hub = meter ? at(meter) : null, runs = []; if (!hub) return;
    for (const d of by("solar")) if (W(d) > 5) runs.push([at(d, 0.5), hub, W(d), "#FFD25E"]);
    for (const d of by("charger")) if (W(d) > 5) runs.push([hub, at(d), W(d), "#4FD1A5"]);
    for (const q of list) if (q.value > 5) { const [x, z] = centroid(q.room.pts); runs.push([hub, new THREE.Vector3(x, 0.12, z), q.value, "#7FD6FF"]); }
    const g = new THREE.Group(); g.name = "flow"; this.layerG.add(g); const lines = runs.map(([a, b, w, c]) => {
      const mid = a.clone().add(b).multiplyScalar(0.5); mid.y = 0.35 + a.distanceTo(b) * 0.14; const cv = new THREE.QuadraticBezierCurve3(a, mid, b), n = Math.max(4, Math.round(cv.getLength() * 1.1));
      const line = new THREE.Mesh(new THREE.TubeGeometry(cv, 40, 0.022, 8), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.32, depthWrite: false, depthTest: false })), dots = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)), new THREE.PointsMaterial({ color: c, size: 0.62, map: this._dotTex ||= softDot(), transparent: true, depthWrite: false, depthTest: false })); for (const o of [line, dots]) { o.renderOrder = 8; o.raycast = () => {}; o.frustumCulled = false; g.add(o); }
      return { cv, dots, n, v: (0.35 + Math.min(1.8, Math.sqrt(w) / 32)) / cv.getLength(), t: 0 };
    });
    this.airy(g); this._flow = { g }; const p = new THREE.Vector3(), step = (dt) => { for (const l of lines) { l.t += dt * l.v; const a = l.dots.geometry.attributes.position; for (let i = 0; i < l.n; i++) { l.cv.getPointAt((i / l.n + l.t) % 1, p); a.setXYZ(i, p.x, p.y, p.z); } a.needsUpdate = true; } return this._flow?.g === g; };
    step(0); if (lines.length) this.animate("flow", step);
  }
  // what you press gives a little and comes back
  pressed(id) {
    const o = this.devices.get(id)?.obj; if (!o || !o.children.length || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    const U = o.userData; U.k0 ??= o.scale.x || 1; U.press = 0.93; (U._sp ||= {}).press = 0;
    this.animate(`e${id}`, (dt) => { U.press = spring(U, "press", U.press, 1, dt, 340, 17); o.scale.setScalar(U.k0 * U.press); return U.press !== 1; });
  }
  // the pointer shows what can be pressed
  hover(e) {
    this._touchT = performance.now(); if (e.pointerType === "touch" || e.buttons || this.opts.editing && !this.testing) return; const n = performance.now(); if (n - (this._hvT || 0) < 90 || this._anyMove) return; this._hvT = n;
    const h = this.pick(e), el = this.renderer.domElement; el.style.cursor = h?.device || h?.opening ? "pointer" : ""; this.pointAt(h?.device || null, { x: e.clientX, y: e.clientY });
  }
  // the shapes that belong to a device: its own, the piece it is linked to, its door or its curtains
  shapesOf(id) { const r = this.devices.get(id); if (!r) return []; const l = [r.link, r.door, r.screen?.parent, r.window?.g].filter(Boolean); if (!l.length && r.obj && r.mount !== "hidden") l.push(r.obj); return l; }
  // the thing under the pointer, or the one whose controls are open, gets a bright outline
  pointAt(id, at) { if (id === this._hov) { if (id) this.emit("hover", { id, ...at }); return; } this._hov = id; this._hovT = performance.now(); this.emit("hover", { id, ...at }); this.outline(); }
  select(id) { this._sel = id || null; this.outline(); }
  outline() {
    const id = this.fxOpt("hover", 1) && !this.photo?.active ? this._hov || this._sel : null, want = id || ""; if (want === (this._outOn || "")) return; this._outOn = want; if (!id && !this.over) return;
    (this.over ||= new Overlay(this)).point(id ? this.shapesOf(id) : null); this.animate("over", (dt) => this.over.step(dt)); }
  // one room: the camera comes in close, the rest of the home and the garden step back into the shade
  focusRoom(id) {
    const r = id && this.floor?.rooms.find((q) => q.id === id); if (!r && !this.focusId) return;
    // in the drawn looks a room is lifted out as a model of its own
    if (this.art) { this.focusId = r ? r.id : null; if (r) this.cutRoom(r.id); else this.showHome(); this.updateHot(); this.emit("focus", this.focusId); return; }
    if (r && this.section) this.setSection(null); if (r && this.view !== "3d") this.frame("3d", true);
    this.focusId = r ? r.id : null; (this.over ||= new Overlay(this)).room(r ? r.pts : null, CUT); this.animate("over", (dt) => this.over.step(dt));
    if (r) { const b = bounds(r.pts), d = new THREE.Vector3().subVectors(this.camera.position, this.controls.target), dir = this.steer(d); const c = new THREE.Vector3((b.x0 + b.x1) / 2, 0.55, (b.y0 + b.y1) / 2); // (the room is set in the part of the picture that no panel covers)
      const [pl, pb, pr, pt] = this.pad || [0, 0, 0, 0], [W, H] = this.size, fx = 1 - (pl + pr) / W, fy = 1 - (pb + pt) / H, q = this.fitDist(b, 1.5, c, dir, 32, 0.8 * fx, 0.8 * fy), t = Math.tan((32 * Math.PI) / 360), right = new THREE.Vector3(dir.z, 0, -dir.x).normalize(), up = new THREE.Vector3().crossVectors(dir, right);
      c.addScaledVector(right, (-q * t * this.camera.aspect * (pl - pr)) / W).addScaledVector(up, (-q * t * (pb - pt)) / H); this.userMoved = true; this.tweenTo(c.clone().addScaledVector(dir, q), c, 32, 1.1); } else this.frame("3d");
    this.updateHot(); this.emit("focus", this.focusId);
  }
  // looked at from the side you are on, never straight down or from the ground
  steer(d) { const az = Math.atan2(d.x, d.z), el = Math.max(0.62, Math.min(0.95, Math.atan2(d.y, Math.hypot(d.x, d.z)))); return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); }
  // how close the camera can come with a box still inside the picture (mx, my: how much of it the box may fill)
  fitDist(b, h, c, dir, fov, mx, my, aspect = this.camera.aspect) {
    const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 2000), P = []; for (const x of [b.x0, b.x1]) for (const y of [0, h]) for (const z of [b.y0, b.y1]) P.push(new THREE.Vector3(x, y, z)); const v = new THREE.Vector3();
    const fits = (q) => { cam.position.copy(c).addScaledVector(dir, q); cam.lookAt(c); cam.updateMatrixWorld(true); return P.every((p) => { v.copy(p).project(cam); return Math.abs(v.x) < mx && Math.abs(v.y) < my && v.z < 1; }); };
    let lo = 1.5, hi = 300; for (let i = 0; i < 22; i++) { const q = (lo + hi) / 2; if (fits(q)) hi = q; else lo = q; } return hi;
  }
  // a soft ring where you touched: on the floor, or flat on whatever you pressed
  touchMark(p, n, color = "#ffffff") {
    const m = new THREE.Mesh(this._ringGeo ||= new THREE.RingGeometry(0.82, 1, 56), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); m.raycast = () => {};
    m.position.copy(p); if (n) { m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); m.position.addScaledVector(n, 0.006); } else m.rotation.x = -Math.PI / 2;
    this.airy(m); this.scene.add(m); let t = 0; const R = n ? 0.075 : 0.24;
    this.animate(`m${(this._mark = (this._mark || 0) + 1)}`, (dt) => { t += dt / 0.65; const k = 1 - (1 - Math.min(1, t)) ** 3; m.scale.setScalar(R * (0.25 + 0.75 * k)); m.material.opacity = 0.6 * (1 - Math.min(1, t)) ** 1.4; if (t < 1) return true; this.scene.remove(m); this._airy?.delete(m.material); m.material.dispose(); return false; });
  }

  // ---------------------------------------------------------------- tapping things
  pointerDown(e) { this._touchT = performance.now(); this._drag = { x: e.clientX, y: e.clientY, moved: 0, t: performance.now() }; this._holdT = setTimeout(() => { if (this._drag && this._drag.moved < 8) { const hit = this.pick(e); if (hit) { this._held = true; this.emit("hold", hit); } } }, 550); }
  pointerUp(e) {
    clearTimeout(this._holdT);
    const d = this._drag; this._drag = null;
    this.walker.letGo();
    if (this._held) { this._held = false; return; }
    if (!d || d.moved > 8 || performance.now() - d.t > 500) return;
    const hit = this.pick(e);
    if (hit?.opening) { this.touchMark(hit.point, hit.normal); this.swingOpening(hit.group); return; }
    if (hit?.device) { this.pressed(hit.device); this.touchMark(hit.point || this.devices.get(hit.device)?.obj?.position, hit.normal); }
    this.emit("tap", hit || { outside: true });
    if (this.view === "walk" && hit?.room && !hit.device) {
      this.walkToPoint(hit.point.x, hit.point.z);
    }
  }
  // a door or window opened or closed by hand (only on this screen, nothing is saved)
  swingOpening(g) {
    // one that just opened for you as you came is closed by the first tap
    const open = g.userData.handOpen || g.userData.passing; g.userData.handOpen = !open; g.userData.byHand = true; g.userData.passing = false;
    this.animate(`o${g.userData.opening}`, this.swingTo(g, !open));
  }
  pick(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(v, this.camera);
    const hits = ray.intersectObjects([this.devG, this.wallsG, this.items, this.rooms], true).filter((h) => { let o = h.object; while (o) { if (!o.visible) return false; o = o.parent; } return true; });
    for (const h of hits) {
      let o = h.object; while (o && !o.userData.device && !o.userData.item && !o.userData.room && !o.userData.opening) o = o.parent;
      if (!o) continue;
      const nn = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : null; if (nn && nn.dot(ray.ray.direction) > 0) nn.negate();
      if (o.userData.device) return { device: o.userData.device, point: h.point, normal: nn };
      if (o.userData.opening) {
        // walking round the home, a door or window opens and closes by hand: the glass and frame of a window (its
        // curtain still switches the curtain), or a door with no device behind it
        const byHand = this.view === "walk" && (!this.opts.editing || this.testing);
        const curtain = [...this.devices.values()].find((x) => x.window?.panels?.some((p) => p === h.object || p === h.object.parent));
        if (curtain) return { device: curtain.dv.id, point: h.point, normal: nn };
        if (byHand && (o.getObjectByName("sash") || o.getObjectByName("slideL"))) return { opening: o.userData.opening, group: o, point: h.point, normal: nn };
        const rec = [...this.devices.values()].find((x) => x.door === o || x.window?.win === o);
        // a door Home Assistant can move (a lock, a motor) is switched; one it only watches (a contact) opens by hand
        const moves = rec && /^(lock|cover|switch)\./.test(rec.dv.entity || "");
        if (byHand && rec?.door && !moves && o.getObjectByName("leaf")) return { opening: o.userData.opening, group: o, point: h.point, normal: nn };
        if (rec) return { device: rec.dv.id, point: h.point, normal: nn };
        if (byHand && (o.getObjectByName("leaf") || o.getObjectByName("sash") || o.getObjectByName("slideL"))) return { opening: o.userData.opening, group: o, point: h.point, normal: nn };
        continue;
      }
      if (o.userData.item) {
        // a piece of furniture a device belongs to switches that device (while editing, it is picked as furniture)
        const live = !this.opts.editing || this.testing;
        const ln = live && [...this.devices.values()].find((x) => x.dv.item === o.userData.item && x.dv.tapItem !== false);
        if (ln) return { device: ln.dv.id, point: h.point, normal: nn };
        const sc = [...this.devices.values()].find((x) => !x.dv.item && x.screen && x.screen.parent?.parent === o.parent?.parent); if (sc) return { device: sc.dv.id, point: h.point, normal: nn }; return { item: o.userData.item, point: h.point, normal: nn };
      }
      if (o.userData.room) return { room: o.userData.room, point: h.point, normal: nn };
    }
    return null;
  }
  updateHot() {
    this.hot = [];
    for (const rec of this.devices.values()) {
      const dv = rec.dv;
      const y = THINGS[rec.kind] ? (rec.mount === "ceiling" ? (this.view === "walk" ? this.H - 0.3 : CUT + 0.5) : rec.mount === "floor" ? { solar: 1, garage: 1.3, tank: 1.75, mower: 0.4, plantcare: 0.7, appliance: 1.05 }[rec.kind] ?? 0.55 : Math.min(this.view === "walk" ? 9 : CUT + 0.6, (rec.obj?.position.y ?? 1.4) + 0.16)) : rec.kind === "light" ? (rec.mount === "ceiling" ? Math.min(CUT + 0.6, this.H - 0.3) : 1.6) : rec.kind === "ac" ? (this.view === "walk" ? this.H - 0.62 : Math.min(CUT + 0.5, this.H - 0.45)) : rec.kind === "curtain" ? 1.6 : rec.kind === "tv" ? 1.4 : rec.kind === "door" || rec.kind === "lock" ? 1.2 : rec.kind === "person" ? 1.9 : 1.0;
      const top = rec.link ? new THREE.Box3().setFromObject(rec.link).max.y + 0.12 : null;
      this.hot.push({ id: dv.id, kind: rec.kind, entity: dv.entity, name: dv.name, pos: new THREE.Vector3(dv.x, top ?? (this.view === "walk" && rec.kind === "light" ? this.H - 0.3 : y), dv.y), state: stateOf(rec, this.states, this.opts.editing, this.pretends?.get(dv.id)) });
    }
    this.projectHotspots();
  }
  projectHotspots() {
    if (this.marks) { const [w, h] = this.size, v = new THREE.Vector3(), d = new THREE.Vector3(); this.camera.getWorldDirection(d); const sb = this.section; this.emit("marks", this.marks.map((m) => { v.copy(m.pos).project(this.camera); const to = m.pos.clone().sub(this.camera.position); return { ...m, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, visible: !this.lineStyle && v.z < 1 && to.dot(d) > 0 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02 && (this.view !== "walk" || m.id === this.walkRoomId) && (!sb || (m.pos.x >= sb.x0 && m.pos.x <= sb.x1 && m.pos.z >= sb.y0 && m.pos.z <= sb.y1)) }; })); }
    if (!this.opts.hotspots) return;
    const [w, h] = this.size, out = [], v = new THREE.Vector3(), camDir = new THREE.Vector3(); this.camera.getWorldDirection(camDir);
    for (const hs of this.hot) {
      v.copy(hs.pos).project(this.camera);
      const toP = hs.pos.clone().sub(this.camera.position);
      const sb = this.section, inBox = !sb || (hs.pos.x >= sb.x0 && hs.pos.x <= sb.x1 && hs.pos.z >= sb.y0 && hs.pos.z <= sb.y1);
      const vis = !this.lineStyle && inBox && (!this.focusId || this.roomOf(hs.pos) === this.focusId || this.roomOf(new THREE.Vector3(hs.pos.x + 0.25, 0, hs.pos.z + 0.25)) === this.focusId || this.roomOf(new THREE.Vector3(hs.pos.x - 0.25, 0, hs.pos.z - 0.25)) === this.focusId) && v.z < 1 && toP.dot(camDir) > 0 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && (this.view !== "walk" || this.roomOf(hs.pos) === this.walkRoomId || toP.length() < 4);
      out.push({ ...hs, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, visible: vis });
    }
    // buttons that land on top of each other (lights in a row seen from the side, two TVs on one wall) are
    // spread round their middle so every one of them can be pressed
    const shown = out.filter((o) => o.visible), done = new Set(), GAP = 40;
    for (const a of shown) {
      if (done.has(a)) continue;
      const group = [a]; done.add(a);
      for (let k = 0; k < group.length; k++) for (const b of shown) if (!done.has(b) && Math.hypot(b.x - group[k].x, b.y - group[k].y) < GAP) { group.push(b); done.add(b); }
      if (group.length < 2) continue;
      const cx = group.reduce((t, o) => t + o.x, 0) / group.length, cy = group.reduce((t, o) => t + o.y, 0) / group.length;
      // three or more on one spot (a whole room seen from far away): one button with how many, which zooms in to them
      if (group.length >= 3 && this.view !== "walk") {
        for (const o of group) o.visible = false;
        const pos = group.reduce((v, o) => v.add(o.pos), new THREE.Vector3()).multiplyScalar(1 / group.length);
        const ids = group.map((o) => o.id).sort();
        out.push({ id: `stack:${ids[0]}`, stack: ids, kind: "stack", pos, x: cx, y: cy, visible: true, state: { on: group.some((o) => o.state?.on || o.state?.open === true || (o.kind === "curtain" && o.state?.open > 0.05)) } });
        continue;
      }
      const r = Math.max(GAP * 0.62, (GAP * group.length) / (2 * Math.PI));
      group.sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx) || String(p.id).localeCompare(String(q.id)));
      group.forEach((o, i) => { const t = -Math.PI / 2 + (i / group.length) * Math.PI * 2; o.x = cx + r * Math.cos(t); o.y = cy + r * Math.sin(t); });
    }
    this.emit("hotspots", out);
  }
  // closer to a spot, still looking the same way (a button standing for several devices)
  zoomToward(p) {
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const to = new THREE.Vector3(p.x, Math.max(0, p.y - 0.8), p.z), len = dir.length();
    this.userMoved = true; this.tweenTo(to.clone().add(dir.setLength(Math.max(3.2, len * 0.45))), to, this.camera.fov, 0.6);
  }
  breezeOn() {
    if (this.quality !== "high" || this.section || this.lineStyle || this.planStyle || this.photo?.active || this.plan?.settings?.breeze === false || (this._ft || 0) > 38 || (this._slowG || 0) > 12 || (this.scale || 1) < 0.95 || document.hidden) return false;
    if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return false;
    // how much each curtain moves: its window open, or a cooler running in the room
    const t = performance.now(); if (t - (this._airT || 0) > 1000) { this._airT = t; for (const r of this.devices.values()) if (r.window?.air) { const g = this.wallsG.children.find((c) => c.userData.opening === r.window.opening), open = g?.userData.handOpen || [...this.devices.values()].some((d) => d.opening === g && d.s?.open), ac = [...this.devices.values()].some((d) => d.kind === "ac" && d.air?.pts.visible && Math.hypot(d.dv.x - r.dv.x, d.dv.y - r.dv.y) < 5); r.window.air.cA.value = open ? 1.6 : ac ? 0.9 : 0.35; } }
    return true;
  }
  roomOf(p) { return this.floor.rooms.find((r) => inside([p.x, p.z], r.pts))?.id; }

  // ---------------------------------------------------------------- sections: a box cut out of the home, and the plan drawing
  // a box (metres, plan x and y): everything outside it is cut away, so only that part of the home shows, opened up
  setSection(box) {
    if (!box) this.boxRoom = null; this.wholeBox = false;
    this.section = box && box.x1 - box.x0 > 0.3 && box.y1 - box.y0 > 0.3 ? box : null;
    this.renderer.clippingPlanes = this.section ? [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), -this.section.x0), new THREE.Plane(new THREE.Vector3(-1, 0, 0), this.section.x1),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), -this.section.y0), new THREE.Plane(new THREE.Vector3(0, 0, -1), this.section.y1),
    ] : [];
    const gd = this.root.getObjectByName("garden"); if (gd) gd.visible = !this.section && !this.planStyle;
    this._doll = null; if (!this.section) { this.applyWalls(); if (this._secBake != null && this.bakeMgr.data) { this.renderer.toneMapping = this._secBake; this.bakeMgr.apply(this.bakeMgr.data); this.expo = 0; this.fitSun(); } this._secBake = null; }
    this.updateHot(); this.request(true); this.emit("section", this.section);
  }
  // the camera comes in close on the cut part, keeping the way it looks
  // the box cut round one room (by its id or name), or round several: the room and the walls that close it
  cutRoom(...ids) {
    const keep = ids.at(-1) === true; if (keep) ids.pop(); // true at the end: stay at the corner it is seen from now
    const rooms = this.floor.rooms.filter((r) => ids.some((i) => r.id === i || String(r.name).toLowerCase() === String(i).toLowerCase())); if (!rooms.length) return false;
    const xs = rooms.flatMap((r) => r.pts.map((p) => p[0])), ys = rooms.flatMap((r) => r.pts.map((p) => p[1])), m = 0.27;
    this.boxRoom = rooms.length === 1 ? rooms[0].id : null;
    if (this.view === "walk" || this.view === "top") this.frame("3d", true);
    const X0 = Math.min(...xs), X1 = Math.max(...xs), Y0 = Math.min(...ys), Y1 = Math.max(...ys);
    if (this.twoWalls) {
      // "Two walls only": the cut ends exactly at the outer face of the room's own walls, so the two walls that stand
      // make a clean half box with nothing of the neighbours' walls left on them
      const W = this._wallList ||= walls(this.floor), side = (horiz, at) => { let t = 0; for (const w of W) { const on = horiz ? Math.abs(w.a[1] - at) < 0.03 && Math.abs(w.b[1] - at) < 0.03 : Math.abs(w.a[0] - at) < 0.03 && Math.abs(w.b[0] - at) < 0.03; if (on && !w.parapet) t = Math.max(t, Number(w.thick) || 0); } return (t || 0.12) / 2 + 0.004; };
      this.setSection({ x0: X0 - side(false, X0), x1: X1 + side(false, X1), y0: Y0 - side(true, Y0), y1: Y1 + side(true, Y1) });
    } else this.setSection({ x0: X0 - m, x1: X1 + m, y0: Y0 - m, y1: Y1 + m });
    this.frameSection(this.boxRoom && !keep ? this.bestCorner(rooms[0]) : null); return true;
  }
  // the corner a room is best seen from: the walls taken away or cut low should be the ones with the least on them
  bestCorner(room) {
    const xs = room.pts.map((p) => p[0]), ys = room.pts.map((p) => p[1]), X0 = Math.min(...xs), X1 = Math.max(...xs), Y0 = Math.min(...ys), Y1 = Math.max(...ys), cost = [0, 0, 0, 0]; // x0 x1 y0 y1
    const add = (x, y, w, reach) => { if (x < X0 - 0.3 || x > X1 + 0.3 || y < Y0 - 0.3 || y > Y1 + 0.3) return; [x - X0, X1 - x, y - Y0, Y1 - y].forEach((d, i) => { if (Math.abs(d) < reach) cost[i] += w; }); };
    for (const it of this.floor.items) { const d = dims(it), wall = d.mount === "wall"; add(it.x, it.y, wall ? 0.8 : d.h > 0.7 ? Math.min(3, d.h * Math.max(d.w, d.d) * 0.7) : 0.15, (wall ? 0.3 : 0.45) + Math.min(d.w, d.d) / 2); }
    for (const v of this.floor.devices) add(v.x, v.y, { tv: 3, ac: 2, curtain: 1.2, door: 0.8 }[v.kind] || 0.1, 0.4);
    for (const o of this.floor.openings) add(o.x, o.y, o.type === "door" ? 0.4 : 1.1, 0.25);
    let best = null; const d0 = new THREE.Vector3().subVectors(this.camera.position, this.controls.target), now = Math.atan2(d0.x, d0.z);
    for (let k = 0; k < 4; k++) { const az = Math.PI / 4 + (k * Math.PI) / 2, c = cost[Math.sin(az) > 0 ? 1 : 0] + cost[Math.cos(az) > 0 ? 3 : 2] + 0.25 * (1 - Math.cos(az - now)); if (!best || c < best.c) best = { az, c }; }
    return best.az;
  }
  // the same room or home from the next corner
  turnCorner(dir = 1) {
    const d = new THREE.Vector3().subVectors(this.tween ? this.tween.p1 : this.camera.position, this.tween ? this.tween.t1 : this.controls.target), az = Math.atan2(d.x, d.z);
    this.frameSection((Math.round((az - Math.PI / 4) / (Math.PI / 2)) + dir) * (Math.PI / 2) + Math.PI / 4);
  }
  frameSection(az) { const g = this.art === "pixel" && this.wholeBox && this.fxOpt("pixelScene", 1) ? PIXEL_YARD * 0.72 : 0, q = this.section; if (q) this.frameBox(g ? { x0: q.x0 - g, x1: q.x1 + g, y0: q.y0 - g, y1: q.y1 + g } : q, 2.7, true, az); }
  frameBox(b, top, model = false, corner = null) {
    const iso = this.lineStyle || model, c = new THREE.Vector3((b.x0 + b.x1) / 2, iso ? top / 2 : 0.5, (b.y0 + b.y1) / 2);
    // seen a little lower than the overview (more like standing at the edge of the room), from the same side; the
    // line drawing is seen from the nearest corner at the classic drawing angle, with almost no perspective
    const d0 = new THREE.Vector3().subVectors(this.camera.position, this.controls.target); let az = Math.atan2(d0.x, d0.z);
    if (corner != null) az = corner; else if (iso) az = (Math.round((az - Math.PI / 4) / (Math.PI / 2)) * Math.PI) / 2 + Math.PI / 4;
    const elv = THREE.MathUtils.degToRad(iso ? 35.264 : 38), fov = iso ? 7 : this.camera.fov;
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(elv), Math.sin(elv), Math.cos(az) * Math.cos(elv));
    // the closest the camera can come with every corner of the cut box still on the screen (with a small margin)
    const corners = []; for (const x of [b.x0, b.x1]) for (const y of [model && this.twoWalls ? -DOLL_BASE : 0, top]) for (const z of [b.y0, b.y1]) corners.push(new THREE.Vector3(x, y, z));
    const cam = this.camera.clone(); cam.fov = fov; cam.far = 4000; cam.updateProjectionMatrix();
    const v = new THREE.Vector3(), fits = (d) => {
      cam.position.copy(c).addScaledVector(dir, d); cam.lookAt(c); cam.updateMatrixWorld(true);
      const mx = this._instant ? 0.96 : 0.94, my = this._instant ? 0.93 : 0.84; // room pictures for the card fill their frame
      return corners.every((p) => { v.copy(p).project(cam); return Math.abs(v.x) < mx && Math.abs(v.y) < my && v.z < 1; });
    };
    let lo = 2, hi = iso ? 900 : 80; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; }
    if (iso) { this.controls.maxDistance = hi * 1.6; this.camera.far = Math.max(this.camera.far, hi * 2 + 100); this.camera.updateProjectionMatrix(); }
    this.userMoved = true; this.tweenTo(c.clone().addScaledVector(dir, hi), c, fov, this._instant ? 0 : 0.8);
  }
  // where a pointer lands on the floor (plan metres), for drawing the section box
  floorPoint(cx, cy) {
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    const p = new THREE.Vector3(); return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? [p.x, p.z] : null;
  }
  // the plan drawing, seen from above like an architect's floor plan: walls cut and filled dark, floors and furniture
  // plain white with thin outlines, door swings drawn on the floor, no garden
  // the line drawing (white lines on black, lamps glowing): the default look of a cut-out part of the home
  // two or four walls round one room: what was picked, or two for the drawn looks (nothing stands in front of the room)
  twoWallsPref() { try { const v = localStorage.getItem("roost_atelier_two_walls"); return v == null ? null : v === "1"; } catch { return null; } }
  get twoWalls() { return !this.wholeBox && (this.twoPref ?? !!this.art); }
  setTwoWalls(on) {
    this.twoPref = !!on; try { localStorage.setItem("roost_atelier_two_walls", on ? "1" : "0"); } catch {}
    this._doll = null;
    if (this.section && this.view !== "walk") { if (this.boxRoom) this.cutRoom(this.boxRoom, true); else { this.applyWalls(); this.dollWalls(); } }
    this.shadowsDirty = true; this.request(true);
  }
  // ---- one choice for how the home looks: real, drawn, pixel, lines or plan
  get homeLook() { return this.planStyle ? "plan" : this.lineStyle ? "lines" : this.art || "real"; }
  setLook(k) {
    const room = this.boxRoom, part = this.section && !this.wholeBox ? { ...this.section } : null, was = this.homeLook; if (k === was) return;
    if (was === "plan") this.setPlanStyle(false);
    if (was === "lines") { this.lineStyle = false; this.applyWalls(); }
    this.art = k === "story" || k === "pixel" ? k : null;
    if (this.view === "walk" && k !== "real") this.frame("3d", true);
    if (k === "plan") { if (this.section) this.setSection(null); this.setPlanStyle(true); this.frame("top"); }
    else {
      if (was === "plan") this.frame("3d", true);
      if (k === "lines") { if (this.wholeBox) this.setSection(null); this.setLineStyle(true); }
      else if (room) this.cutRoom(room, true); else if (part) { this.setSection(part); this.frameSection(); } else this.showHome();
    }
    this.updateHot(); this.shadowsDirty = true; this.request(true); this.emit("section", this.section);
  }
  // the whole home again, in the look that is on (the drawn looks show it as a model seen from a corner)
  showHome() {
    if (this.view === "walk") this.frame("3d", true);
    if (this.art) { const bb = new THREE.Box3().setFromObject(this.rooms); if (bb.isEmpty()) return; const m = 0.3; this.setSection({ x0: bb.min.x - m, x1: bb.max.x + m, y0: bb.min.z - m, y1: bb.max.z + m }); this.wholeBox = true; this.boxRoom = null; this.frameSection(); }
    else { this.setSection(null); if (this.lineStyle) this.frameLines(); else this.frame(this.view); }
  }
  setLineStyle(on) {
    this.lineStyle = !!on;
    if (on && this.planStyle) this.setPlanStyle(false);
    if (!on) { this.applyWalls(); if (this.view !== "walk") { const { fov } = this.pose(this.view, this.walkRoom); this.camera.fov = fov; this.camera.updateProjectionMatrix(); } }
    if (this.view !== "walk") { if (this.section) this.frameSection(); else if (on) this.frameLines(); else this.frame(this.view); }
    this.updateHot?.(); this.shadowsDirty = true; this.request(true); this.emit("section", this.section);
  }
  // the whole home with its walls cut low: the outer walls behind it stand at full height, with their windows, pictures
  // and air conditioners, so the rooms have a back to them. Turning the home round lets the next walls rise.
  tallWalls() {
    if (this.plan?.settings?.tall === false || !this.cutView() || this.view !== "3d") { if (this._tall) { this._tall = null; this.applyWalls(); } return; }
    const vx = this.camera.position.x - this.controls.target.x, vz = this.camera.position.z - this.controls.target.z, L = Math.hypot(vx, vz) || 1, S = (this._tallS ||= new Map());
    // a wall changes only once it is clearly past the edge, so it never flickers there
    const back = (o) => { if (!o) return false; const k = `${o[0].toFixed(1)},${o[1].toFixed(1)}`, d = (o[0] * vx + o[1] * vz) / L, was = S.get(k), now = was ? d < -0.02 : d < -0.16; S.set(k, now); return now; };
    for (const w of this._ws || []) back(w.out); const key = `${this.version}|${[...S].map(([k, v]) => k + v)}`; if (key === this._tall) return; this._tall = key;
    this.wallsG.traverse((o) => {
      if (!o.isMesh) return; let out = o.userData.out; if (!o.userData.wall) { let p = o; while (p && !p.userData.opening) p = p.parent; out = p?.userData.out; } const up = back(out);
      if (o.userData.wall && !o.userData.low) { if (o.userData.y0 >= CUT) o.visible = up; else if (o.userData.cutGeo) { o.geometry = up ? o.userData.fullGeo : o.userData.cutGeo; o.position.y = up ? o.userData.fullY : o.userData.cutY; } }
      if (o.userData.cuttable) for (const m of [].concat(o.material)) m.clippingPlanes = up ? null : [this.cutPlane];
    });
    for (const g of this.items.children) if (this.hangs(g) || g.userData.overhead) { const it = this.floor.items.find((i) => i.id === g.userData.item); if (it && !g.userData.overhead) g.visible = this.onTall(it.x, it.y, back); }
    for (const d of this.devices.values()) if (d.obj && (d.kind === "tv" || d.kind === "ac" || d.mount === "wall") && !d.obj.userData.dollHid) d.obj.visible = true;
    this.shadowsDirty = true; if (this.devices.size) this.updateHot();
  }
  onTall(x, y, back) { let best = null, bd = 0.5; for (const w of this._ws || []) { const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], t = Math.max(0, Math.min(1, ((x - w.a[0]) * dx + (y - w.a[1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - w.a[0] - t * dx, y - w.a[1] - t * dy); if (d < bd) { bd = d; best = w; } } return !!best && back(best.out); }
  // the hedge and the fence between you and the house step aside
  plotSides() { const v = this.view === "3d" && !this.section; for (const G of this.plotSidesG || []) { const [nx, nz] = G.userData.out, c = this.camera.position, t = this.controls.target, d = nx * (c.x - t.x) + nz * (c.z - t.z), L = Math.hypot(c.x - t.x, c.z - t.z) || 1, on = !v || d / L < 0.12; if (G.visible !== on) { G.visible = on; this.shadowsDirty = true; } } }
  // the outdoor lamps nearest to where you look light the garden: the ones on the plan, and the plot's own after sunset
  gardenLight() {
    const K = this.baked || this.rebaking ? 1 : 0.02, L = [], n = this.nightK ?? 0; for (const l of this.gardenLamps || []) if (n > 0.01) L.push([l.p, l.c, (l.lm / 6.283) * n * K * this.fxOpt("gardenLamps", 1)]);
    for (const r of this.devices.values()) if (r.kind === "light" && r.f > 0.01 && r.lightPos) { r.outside ??= !this.floor.rooms.some((q) => this.isIndoor(q, r.dv.x, r.dv.y)); if (r.outside) L.push([r.lightPos.toArray(), r.s?.color || "#ffd29a", ((r.s?.lm || 300) / 6.283) * r.f * K]); }
    const t = this.view === "walk" ? this.camera.position : this.controls.target; if (L.length > 12) L.sort((a, b) => Math.hypot(a[0][0] - t.x, a[0][2] - t.z) - Math.hypot(b[0][0] - t.x, b[0][2] - t.z));
    const v = new THREE.Vector3(); GARDEN.gLn.value = Math.min(12, L.length); for (let i = 0; i < Math.min(12, L.length); i++) { v.set(...L[i][0]).applyMatrix4(this.camera.matrixWorldInverse); GARDEN.gLp.value[i].set(v.x, v.y, v.z, L[i][2]); GARDEN.gLc.value[i].set(L[i][1]); }
  }
  isIndoor(r, x, y) { return !ROOM_TYPES[r.type]?.outdoor && !r.outdoor && inside([x, y], r.pts); }
  dollWalls() {
    const b = this.section, cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2, dx = this.camera.position.x - cx, dz = this.camera.position.z - cz;
    const two = !!this.twoWalls;
    const key = `${b.x0},${b.x1},${b.y0},${b.y1},${dx > 0},${dz > 0},${this.version || 0},${two}`; if (key === this._doll) return; this._doll = key;
    const box = new THREE.Box3(), c = new THREE.Vector3(), hx = (b.x1 - b.x0) / 2, hz = (b.y1 - b.y0) / 2;
    this.wallsG.traverse((o) => {
      if (!o.isMesh || !o.userData.wall) return;
      if (!o.userData.cutGeo) {
        // a piece with no waist-high cut of its own. Above a door or window: it shows on the walls that stand whole
        // and is left out of the low ones. Under a window: it stays, unless "Two walls only" takes its wall away.
        o.updateMatrixWorld(); box.setFromObject(o); const az = box.max.x - box.min.x < box.max.z - box.min.z; box.getCenter(c);
        const f = az ? (c.x - cx) / hx : (c.z - cz) / hz, lowP = Math.abs(f) < 0.6 || (az ? f * dx > 0 : f * dz > 0);
        o.visible = o.userData.y0 >= CUT ? !lowP : !(two && lowP);
        return;
      }
      o.geometry = o.userData.fullGeo; o.position.y = o.userData.fullY; o.updateMatrixWorld(); box.setFromObject(o);
      const alongZ = box.max.x - box.min.x < box.max.z - box.min.z; box.getCenter(c);
      // a wall along one side of the cut-out: low if that side is towards you. One standing inside it: low.
      const off = alongZ ? (c.x - cx) / hx : (c.z - cz) / hz, low = Math.abs(off) < 0.6 ? true : alongZ ? off * dx > 0 : off * dz > 0;
      if (low) { o.geometry = o.userData.cutGeo; o.position.y = o.userData.cutY; }
      // "Two walls only": the walls towards you are taken away whole, so only the two behind the room stand
      o.visible = !(low && (two || o.userData.y0 >= CUT)); o.userData.lineLow = low;
      if (o.userData.cuttable) for (const m of [].concat(o.material)) m.clippingPlanes = low ? [this.cutPlane] : null;
    });
    // on a wall that stands whole they are whole too; only those in a low wall are cut at its height
    const back = (obj) => { box.setFromObject(obj); if (box.isEmpty()) return false; box.getCenter(c); const ox = (c.x - cx) / hx, oz = (c.z - cz) / hz; return Math.abs(ox) > Math.abs(oz) ? Math.abs(ox) > 0.6 && ox * dx < 0 : Math.abs(oz) > 0.6 && oz * dz < 0; };
    // a room on its own shows only what is in it: the neighbours' furniture and devices that reach into the cut are left out
    const room = this.boxRoom ? this.floor.rooms.find((r) => r.id === this.boxRoom) : null;
    const mine = (x, y) => {
      if (!room?.pts?.length) return true; const P = room.pts; let inside = false, best = Infinity;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        const [ax, ay] = P[j], [bx, by] = P[i];
        if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
        const ex = bx - ax, ey = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
        best = Math.min(best, Math.hypot(x - ax - t * ex, y - ay - t * ey));
      }
      return inside || best < 0.12;
    };
    const hide = (obj, off) => { if (obj.userData.dollHid) { obj.visible = true; obj.userData.dollHid = false; } if (off && obj.visible) { obj.visible = false; obj.userData.dollHid = true; } };
    for (const g of this.items?.children || []) { const it = g.userData.item && this.floor.items.find((i) => i.id === g.userData.item); if (it) { if (this.hangs(g)) g.visible = back(g); hide(g, !mine(it.x, it.y)); } }
    for (const d of this.devices.values()) if (d.obj && d.kind !== "curtain") hide(d.obj, !mine(d.dv.x, d.dv.y));
    // and the room stands on a dark base, like a model on its stand
    this.root.getObjectByName("dollBase")?.removeFromParent();
    if (two) {
      const bg = new THREE.Group(); bg.name = "dollBase";
      const plate = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0 - 0.03, DOLL_BASE, b.y1 - b.y0 - 0.03), this._baseM ||= new THREE.MeshStandardMaterial({ color: "#2A2B30", roughness: 0.85 }));
      plate.position.set(cx, -DOLL_BASE / 2 - 0.012, cz); plate.receiveShadow = true; plate.castShadow = true; plate.userData.noBake = true; bg.add(plate); this.root.add(bg);
    }
    // their skirting, doors, windows and curtains go with them
    const front = (obj) => { box.setFromObject(obj); if (box.isEmpty()) return false; box.getCenter(c); const ox = (c.x - cx) / hx, oz = (c.z - cz) / hz; return Math.abs(ox) > Math.abs(oz) ? Math.abs(ox) > 0.6 && ox * dx > 0 : Math.abs(oz) > 0.6 && oz * dz > 0; };
    this.rooms.traverse((o) => { if (o.userData.skirt) o.visible = !(two && (o.updateMatrixWorld(), front(o))); });
    const whole = (obj, yes) => obj.traverse((o) => { if (o.isMesh && o.userData.cuttable && o.material) for (const m of [].concat(o.material)) m.clippingPlanes = yes ? null : [this.cutPlane]; });
    for (const g of this.wallsG.children) {
      let wall = false; g.traverse((o) => { if (o.userData.wall) wall = true; }); if (wall) continue;
      if (g.userData.dollHid) { g.visible = true; g.userData.dollHid = false; }
      if (two && g.visible && front(g)) { g.visible = false; g.userData.dollHid = true; }
      whole(g, two || back(g));
      // a room on its own is shown with its doors and windows shut: one opened by hand in Walk is closed again.
      // A smart door (one with its own device) keeps showing what its device says.
      if (g.userData.handOpen) {
        g.userData.handOpen = false;
        let smart = null; for (const d of this.devices.values()) if (d.door === g) smart = d;
        const open = smart ? !!stateOf(smart, this.states, this.opts.editing, this.pretends?.get(smart.dv.id)).open : false;
        g.traverse((o) => { if (o.name === "leaf") o.rotation.y = (open ? 1.4 : 0) * o.userData.side * o.userData.swing; else if (o.name === "sash") o.rotation.y = 0; else if (o.name === "slideL" && o.userData.x0 != null) o.position.x = o.userData.x0; });
      }
    }
    for (const d of this.devices.values()) {
      if (!d.obj || d.kind !== "curtain") continue;
      if (d.obj.userData.dollHid) { d.obj.visible = true; d.obj.userData.dollHid = false; }
      if (two && d.obj.visible && front(d.obj)) { d.obj.visible = false; d.obj.userData.dollHid = true; }
      whole(d.obj, two || back(d.obj));
    }
    // what hangs on or stands in a low wall (windows, doors, curtains) is cut with it
    this.shadowsDirty = true;
  }
  // the whole home seen like the drawing: from a corner, with no perspective
  frameLines() { const bb = new THREE.Box3().setFromObject(this.rooms); this.frameBox({ x0: bb.min.x - 0.3, x1: bb.max.x + 0.3, y0: bb.min.z - 0.3, y1: bb.max.z + 0.3 }, 1.1); }
  setPlanStyle(on) {
    this.planStyle = !!on;
    this.root.getObjectByName("planLines")?.removeFromParent();
    if (this.root.getObjectByName("garden")) this.root.getObjectByName("garden").visible = !on;
    if (!on) { this.request(true); return; }
    // flat colours, swapped in only while a frame is drawn (the light baking also swaps materials, so nothing is kept)
    this._planM ||= { white: new THREE.MeshBasicMaterial({ color: "#FFFFFF" }), floor: new THREE.MeshBasicMaterial({ color: "#F1EFEA" }), ink: new THREE.MeshBasicMaterial({ color: "#20232C" }), furn: new THREE.MeshBasicMaterial({ color: "#E8E6E1" }), rug: new THREE.MeshBasicMaterial({ color: "#EFEDE8" }) };
    const lines = new THREE.Group(); lines.name = "planLines"; const lm = new THREE.LineBasicMaterial({ color: "#7A7F8E" }), dm = new THREE.LineBasicMaterial({ color: "#20232C" });
    // thin outlines round every piece of furniture (seen from above)
    this.items.updateMatrixWorld(true);
    for (const it of this.items.children) {
      const b = new THREE.Box3().setFromObject(it); if (b.isEmpty() || b.min.y > CUT) continue;
      const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(b.max.x - b.min.x, 0.001, b.max.z - b.min.z)), l = new THREE.LineSegments(geo, lm);
      l.position.set((b.min.x + b.max.x) / 2, Math.min(CUT, b.max.y) + 0.02, (b.min.z + b.max.z) / 2); lines.add(l);
    }
    // door swings: the leaf drawn open and the quarter circle it sweeps
    for (const op of this.floor?.openings || []) {
      if (op.type !== "door") continue;
      const g = this.wallsG.children.find((c) => c.userData.opening === op.id); if (!g) continue;
      const w = g.userData.width, side = op.flip ? -1 : 1, dir = (op.swing || 1) >= 0 ? 1 : -1, pts = [];
      for (let k = 0; k <= 24; k++) { const a = (k / 24) * (Math.PI / 2); pts.push(new THREE.Vector3(-side * w / 2 + side * Math.cos(a) * w, 0.03, dir * Math.sin(a) * w)); }
      const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lm), leaf = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-side * w / 2, 0.03, 0), new THREE.Vector3(-side * w / 2, 0.03, dir * w)]), dm);
      const h = new THREE.Group(); h.position.copy(g.position); h.rotation.copy(g.rotation); h.add(arc, leaf); lines.add(h);
    }
    // windows: the wall's two faces and the glass, as thin lines across the gap
    for (const op of this.floor?.openings || []) {
      if (op.type !== "window" && op.type !== "slider") continue;
      const g = this.wallsG.children.find((c) => c.userData.opening === op.id); if (!g) continue;
      const w = g.userData.width, t = g.userData.thick || 0.2, y = CUT + 0.03, h = new THREE.Group();
      for (const z of [-t / 2, 0, t / 2]) h.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-w / 2, y, z), new THREE.Vector3(w / 2, y, z)]), z ? dm : lm));
      h.position.copy(g.position); h.rotation.copy(g.rotation); lines.add(h);
    }
    this.root.add(lines); this.request(true);
  }
  // swaps the plan colours in for one frame; gives back a function that puts everything back
  planSwap() {
    const M = this._planM, back = [], hidden = [];
    const put = (o, m) => { back.push([o, o.material]); o.material = m; };
    this.rooms?.traverse((o) => o.isMesh && put(o, M.floor));
    this.ceilings?.traverse((o) => o.isMesh && put(o, M.white));
    // walls in white with their cut tops in ink; windows, doors and curtains are drawn as lines instead
    this.wallsG?.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.userData.wall) { if (o.visible) { hidden.push(o); o.visible = false; } return; }
      put(o, Array.isArray(o.material) ? o.material.map((m, i) => (i === 2 ? M.ink : M.white)) : M.white);
    });
    const kinds = new Map((this.floor?.items || []).map((it) => [it.id, it.kind]));
    for (const g of this.items?.children || []) { const m = /rug|mat/.test(kinds.get(g.userData.item) || "") ? M.rug : M.furn; g.traverse((o) => { if (o.isMesh && !o.userData.glass) put(o, m); }); }
    // devices are shown by their buttons; the fittings themselves are left out of the drawing
    this.devG?.traverse((o) => { if (o.isMesh && o.visible) { hidden.push(o); o.visible = false; } });
    // the slab under the home and its shadow: paper shows where there is no room
    for (const o of this.root.children) if (o.isMesh && o.visible) { hidden.push(o); o.visible = false; }
    return () => { for (const [o, m] of back) o.material = m; for (const o of hidden) o.visible = true; };
  }
  reapplyView() { if (this.planStyle) this.setPlanStyle(true); if (this.section) this.setSection(this.section); }
  // a saved view: the camera, the section box and whether it is drawn as a plan
  viewState() { return { view: this.view || "3d", pos: this.camera.position.toArray().map((v) => Math.round(v * 100) / 100), target: this.controls.target.toArray().map((v) => Math.round(v * 100) / 100), fov: Math.round(this.camera.fov), section: this.section || null, room: this.boxRoom || null, look: this.homeLook, plan: !!this.planStyle }; }
  useView(v) {
    if (!v) return;
    this.frame(v.view || "3d", true);
    this.setPlanStyle(!!v.plan); this.art = v.look === "story" || v.look === "pixel" ? v.look : null; this.lineStyle = v.look === "lines"; this.setSection(v.section || null); this.boxRoom = v.room || null;
    if (!v.look || v.look === "real") this.applyWalls();
    if (v.pos && v.target) { this.userMoved = true; this.tweenTo(new THREE.Vector3(...v.pos), new THREE.Vector3(...v.target), v.fov || this.camera.fov, 0.7); }
  }

  // ---------------------------------------------------------------- photo mode
  async startPhoto() {
    if (this.busy || this.tween || !this.opts.photo) return;
    try {
      if (!this.photo) { const { PhotoMode } = await import("./photo.js"); this.photo = new PhotoMode(this); }
      await this.ensureSky();
      if (!this.opts.photo || this.busy) return;
      this.photo.start();
    } catch (err) {
      // some tablets can't run the light tracer: say so instead of failing quietly
      console.warn("Roost Atelier photo mode:", err); this.photo?.stop?.(); this.opts.photo = false;
      this.emit("photo", { progress: -2, error: String(err?.message || err) });
    }
  }
  // every lamp's emitters as lights for the photo tracer (tracks get all their heads, strips their length)
  photoLamps() {
    const out = [];
    for (const rec of this.devices.values()) {
      if (rec.kind !== "light" || !rec.s || !(rec.f > 0.01) || !rec.light) continue;
      const pr = { pendant: { down: 0.75 }, chandelier: { down: 0.35 }, spots: { cone: 0.55 }, flush: { down: 1 }, floor: { down: 0.45 } }[rec.look] || { down: 1 };
      const em = rec.emitters || [{ p: rec.lightPos.toArray(), dir: [0, -1, 0], w: 1, ...pr }];
      for (const e of em) out.push({ id: rec.dv?.id, p: e.p, dir: e.dir || [0, -1, 0], cone: e.cone, down: e.down ?? 1, lm: (rec.s.lm || 0) * rec.f * (e.w ?? 1), color: rec.light.color.clone() });
    }
    return out;
  }
  // the AI clean-up needs WebGPU
  async photoReady() { try { const { aiAvailable } = await import("./ai/denoise.js"); return await aiAvailable(); } catch { return false; } }
  // make one finished photo of the current view and give it back as a JPEG
  async takePhoto(aborted = () => false) {
    this.opts.photo = true; await this.startPhoto();
    const t0 = performance.now();
    while (!aborted()) {
      await new Promise((r) => setTimeout(r, 300));
      const p = this.photo; if (!p?.active) return null;
      if (p.cleaned || (p.done && !p.cleaning) || performance.now() - t0 > 600000) break;
    }
    if (aborted() || !this.photo?.active) return null;
    if (this.photo.cleaned) this.photo.show();
    const src = this.renderer.domElement, c = document.createElement("canvas"); c.width = src.width; c.height = src.height; c.getContext("2d").drawImage(src, 0, 0);
    this.setPhoto(false);
    return new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
  }
  setPhoto(on) { this.opts.photo = on; if (on) this.startPhoto(); else this.photo?.stop(); this.request(true); }
  snapshot() { if (this.baked) this.bakeMgr.mix(this.renderer); this.composer.render(); return this.renderer.domElement.toDataURL("image/jpeg", 0.92); }

  dispose() {
    this._offTex?.(); this.over?.dispose(); this.beams?.dispose(); this.pixelArt?.dispose(); this.drawnArt?.dispose();
    this.bakeMgr.dispose(); clearTimeout(this._rebake);
    this.renderer.domElement.removeEventListener("wheel", this._wh); window.removeEventListener("keydown", this._kd); window.removeEventListener("keyup", this._ku); window.removeEventListener("blur", this._blur); window.removeEventListener("pointerdown", this._pd, true);
    for (const rec of this._refl?.values() || []) { rec.env?.dispose(); rec.rt.dispose(); } this._refl?.clear(); this._pmrem?.dispose();
    for (const s of Object.values(this._skies || {})) s.equirect?.dispose(); this._tv?.dispose();
    for (const g of this._shapes?.values() || []) g.dispose(); this._shapes = null;
    this.alive = false; this.resizeObs.disconnect(); this.photo?.dispose(); this.controls.dispose(); this.composer.dispose?.();
    this.renderer.dispose(); this.renderer.forceContextLoss?.(); this.renderer.domElement.remove();
  }
}

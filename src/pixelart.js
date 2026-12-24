// The pixel art look. It is not the finished picture made coarse: the home is drawn again, small, the way a pixel artist
// would draw it. Every square of the picture is one dot:
//   1. the shapes are drawn once at the small size into hidden pictures: plain colour, which way it faces, where it is
//   2. every dot gets a flat shade from a short paint box: light on top, middle on one side, dark on the other, with
//      crisp cast shadows, plank and tile lines, light on the top edges and a dark line round each thing
//   3. lamps throw pools of light in three clear steps
//   4. lone dots are tidied away, and the small picture is blown up with hard corners
import * as THREE from "three";
import { inside, ROOM_TYPES } from "./model.js";

export const PIXEL_YARD = 3; // metres of garden round the home
const QUAD = "out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const MAX_LAMPS = 16;

// ---------------------------------------------------------------- the paint box
// ramps from dark to light. Shades lean to violet, lights lean to yellow, as in classic games: [hue°, chroma, darkest, lightest, steps]
const RAMPS = [[72, 0.02, 0.2, 0.975, 13], [265, 0.022, 0.17, 0.92, 10], [60, 0.05, 0.24, 0.92, 11], [56, 0.09, 0.24, 0.88, 11], [48, 0.13, 0.3, 0.85, 9], [28, 0.15, 0.28, 0.8, 8], [5, 0.12, 0.34, 0.88, 7], [325, 0.11, 0.26, 0.86, 7], [290, 0.1, 0.2, 0.84, 8], [258, 0.11, 0.22, 0.9, 9], [215, 0.08, 0.28, 0.93, 8], [165, 0.075, 0.26, 0.88, 7], [135, 0.1, 0.24, 0.88, 10], [120, 0.115, 0.3, 0.9, 8], [95, 0.12, 0.36, 0.94, 7]];
function oklab(L, a, b) { const l = (L + 0.3963 * a + 0.2158 * b) ** 3, m = (L - 0.1056 * a - 0.0639 * b) ** 3, s = (L - 0.0895 * a - 1.2915 * b) ** 3; return [4.0767 * l - 3.3077 * m + 0.231 * s, -1.2685 * l + 2.6098 * m - 0.3413 * s, -0.0042 * l - 0.7034 * m + 1.7076 * s].map((v) => { v = Math.max(0, Math.min(1, v)); return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055; }); }
export const PALETTE = RAMPS.flatMap(([h, c, lo, hi, n]) => Array.from({ length: n }, (_, i) => {
  const k = i / (n - 1), L = lo + (hi - lo) * k, to = k < 0.5 ? 300 : 85, turn = (((to - h + 540) % 360) - 180) * Math.abs(k - 0.5) * 0.2, H = ((h + turn) * Math.PI) / 180, C = c * (0.7 + 0.6 * Math.sin(Math.PI * (0.2 + 0.6 * k)));
  return oklab(L, C * Math.cos(H), C * Math.sin(H));
}));

// The nearest colour in the paint box for every colour there is, worked out once: a small cube the graphics chip looks up,
// so a rich paint box costs a slow tablet no more than a poor one. Judged the way an eye does: lightness first, then hue.
const N3 = 32; let cube = null;
function paintCube() {
  if (cube) return cube; const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2], P = PALETTE.map((c) => [...c, lum(c)]), d = new Uint8Array(N3 ** 3 * 4);
  for (let b = 0, o = 0; b < N3; b++) for (let g = 0; g < N3; g++) for (let r = 0; r < N3; r++, o += 4) { const c = [r / (N3 - 1), g / (N3 - 1), b / (N3 - 1)], l = lum(c); let best = P[0], q0 = 1e9; for (const p of P) { const dl = p[3] - l, x = p[0] - c[0] - dl, y = p[1] - c[1] - dl, z = p[2] - c[2] - dl, q = dl * dl * 2.2 + (x * x + y * y + z * z) * 1.5; if (q < q0) { q0 = q; best = p; } } d[o] = best[0] * 255 + 0.5; d[o + 1] = best[1] * 255 + 0.5; d[o + 2] = best[2] * 255 + 0.5; d[o + 3] = 255; }
  cube = new THREE.Data3DTexture(d, N3, N3, N3); cube.minFilter = cube.magFilter = THREE.NearestFilter; cube.unpackAlignment = 1; cube.needsUpdate = true; return cube;
}

// ---------------------------------------------------------------- 1. the shapes, small
// what a surface is: 0 plain, 1 planks, 2 tiles, 3 glass, 4 shining, 5 a picture (kept in detail), 6 a wall, 7 grass, 8 leaves
const VERT = `
  #include <common>
  #include <clipping_planes_pars_vertex>
  out vec3 vN, vP, vI; out vec2 vU; uniform mat3 uvT;
  void main() {
    vI = vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
      vI = instanceColor.rgb;
    #endif
    #include <beginnormal_vertex>
    #include <begin_vertex>
    vec3 nn = objectNormal; vec4 wp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      wp = instanceMatrix * wp; nn = mat3(instanceMatrix) * nn;
    #endif
    vN = mat3(modelMatrix) * nn; vP = (modelMatrix * wp).xyz; vU = (uvT * vec3(uv, 1.0)).xy;
    #include <project_vertex>
    #include <clipping_planes_vertex>
  }`;
const FRAG = `
  precision highp float;
  #include <clipping_planes_pars_fragment>
  layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oN; layout(location = 2) out vec4 oP;
  in vec3 vN, vP, vI; in vec2 vU;
  uniform vec3 color, origin; uniform sampler2D map; uniform float hasMap, kind, id, cutoff; uniform vec4 inside;
  void main() {
    #include <clipping_planes_fragment>
    // the ground outside never shows through the floors of the home
    if (vP.x > inside.x && vP.x < inside.z && vP.z > inside.y && vP.z < inside.w) discard;
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 c = color * vI; float grain = 0.0;
    // a photo of wood or cloth is far too busy at this size: its soft average gives the colour, and only its larger marks
    // (a knot, a fold, a seam) are kept, as a touch lighter or darker
    if (hasMap > 0.5) { vec4 t = texture(map, vU, kind > 4.5 && kind < 5.5 ? 0.0 : 3.5); if (texture(map, vU).a < cutoff) discard; vec3 f = texture(map, vU, 0.6).rgb; grain = clamp((dot(f, vec3(0.333)) + 0.02) / (dot(t.rgb, vec3(0.333)) + 0.02) - 1.0, -0.4, 0.4); c *= t.rgb; }
    oC = vec4(sqrt(clamp(c, 0.0, 1.0)), kind / 16.0); oN = vec4(n, 1.0 + grain); oP = vec4(vP - origin, id);
  }`;
const EMPTY = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); EMPTY.needsUpdate = true;

// ---------------------------------------------------------------- 2 and 3. the painting
const PAINT = `
  precision highp float;
  in vec2 vUv; out vec4 outColor;
  uniform sampler2D tC, tN, tP; uniform ivec2 size; uniform highp sampler3D pal; uniform mat4 vp; uniform vec3 toLight, eye; uniform float evening, time, scene, whole; uniform vec4 home4; uniform vec3 lampS[${MAX_LAMPS}];
  uniform vec4 lamp[${MAX_LAMPS}]; uniform vec3 lampC[${MAX_LAMPS}]; uniform vec4 lampR[${MAX_LAMPS}]; uniform int lamps;
  float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float bayer(ivec2 p){ int x = p.x & 3, y = p.y & 3; int a = (x ^ y) & 1, b = y & 1, c = ((x ^ y) >> 1) & 1, d = (y >> 1) & 1; return (float(a * 8 + b * 4 + c * 2 + d) + 0.5) / 16.0; }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
  vec4 C(ivec2 p){ return texelFetch(tC, clamp(p, ivec2(0), size - 1), 0); }
  vec4 N(ivec2 p){ return texelFetch(tN, clamp(p, ivec2(0), size - 1), 0); }
  vec4 P(ivec2 p){ return texelFetch(tP, clamp(p, ivec2(0), size - 1), 0); }
  bool home(ivec2 p){ return N(p).a > 0.5; }
  vec3 snap(vec3 c){ return texelFetch(pal, ivec3(clamp(c, 0.0, 1.0) * ${N3 - 1}.0 + 0.5), 0).rgb; }
  vec3 lively(vec3 c, float s){ float l = lum(c); return clamp(mix(vec3(l), c, s), 0.0, 1.0); }
  // one step darker leans to violet, one step lighter leans to warm yellow
  vec3 shade(vec3 c, float b){ return b < 0.0 ? mix(c, c * vec3(0.6, 0.5, 0.56) + vec3(0.03, 0.01, 0.04), min(1.0, -b * 0.5)) : mix(c, min(vec3(1.0), c * 1.16 + vec3(0.07, 0.055, 0.02)), min(1.0, b * 0.6)); }
  // is something between this spot and the light? followed on the small picture, so the shadow has the same dots
  float shadowed(vec3 p, vec3 n, float id){
    for (int i = 1; i <= 14; i++) {
      float t = 0.05 + float(i) * float(i) * 0.0075; vec3 q = p + n * 0.03 + toLight * t; vec4 s = vp * vec4(q, 1.0); vec2 u = s.xy / s.w * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return 0.0;
      ivec2 k = ivec2(u * vec2(size)); if (!home(k)) continue; vec3 h = P(k).xyz; float ahead = dot(h - q, eye); if (ahead > 0.03 && ahead < 0.75) return 1.0;
    }
    return 0.0;
  }
  // light that falls in through the windows of the back walls, as bright squares on the floor and what stands in them
  uniform vec3 toBack; float patchOf(vec3 p, vec3 n){
    if (n.y < 0.5) return 0.0; for (int i = 1; i <= 26; i++) { vec3 q = p + vec3(0.0, 0.02, 0.0) + toBack * (0.11 * float(i)); if (q.y > 2.7) return 0.0; vec4 s = vp * vec4(q, 1.0); vec2 u = s.xy / s.w * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y > 1.0) return 0.0; ivec2 k = ivec2(u * vec2(size)); if (!home(k)) return 0.0; float ahead = dot(P(k).xyz - q, eye); if (ahead > -0.12) return floor(C(k).a * 16.0 + 0.5) == 3.0 && abs(ahead) < 0.35 ? 1.0 : 0.0; }
    return 0.0;
  }
  void main(){
    ivec2 p = ivec2(gl_FragCoord.xy); vec4 c4 = C(p), n4 = N(p), p4 = P(p);
    if (n4.a < 0.5) {
      // a dark line hugs the model
      float edge = 0.0; for (int i = 0; i < 4; i++) { ivec2 d = i == 0 ? ivec2(1,0) : i == 1 ? ivec2(-1,0) : i == 2 ? ivec2(0,1) : ivec2(0,-1); if (home(p + d)) edge = 1.0; }
      // the home stands on a floating island: turf at its rim, then earth and rock that thin out downwards
      if (scene > 0.5) {
        int k = 0; for (int i = 1; i <= 30; i++) if (home(p + ivec2(0, i))) { k = i; break; } if (k > 0) for (int i = 3; i < 66; i += 3) if (home(p - ivec2(0, i))) { k = 0; break; }
        float rag = floor(vn(vec2(float(p.x) * 0.21, 3.0)) * 9.0 + vn(vec2(float(p.x) * 0.07, 9.0)) * 13.0) + 5.0, blade = hash(vec2(float(p.x), 5.0));
        if (k > 0 && float(k) <= rag) {
          vec3 c; float turf = 2.0 + floor(blade * 3.0), q = vn(vec2(p) * vec2(0.16, 0.3));
          if (float(k) <= turf) c = float(k) < 2.0 ? vec3(0.55, 0.78, 0.32) : vec3(0.29, 0.56, 0.27); else { c = q > 0.68 ? vec3(0.62, 0.55, 0.5) : q > 0.6 ? vec3(0.4, 0.33, 0.34) : mod(float(k) + floor(vn(vec2(float(p.x) * 0.1, 1.0)) * 4.0), 6.0) < 1.0 ? vec3(0.36, 0.2, 0.17) : vec3(0.5, 0.31, 0.22); if (float(k) > rag - 2.0) c *= 0.62; else if (float(k) > rag * 0.6) c *= 0.82; }
          if (float(k) <= 1.0 && blade > 0.93) c = blade > 0.965 ? vec3(0.98, 0.85, 0.4) : vec3(0.95, 0.55, 0.62);
          if (evening > 0.5) c = c * vec3(0.5, 0.44, 0.7) + vec3(0.06, 0.04, 0.12); outColor = vec4(snap(c), 1.0); return;
        }
        // blades and flowers that stand up behind the rim
        if (edge < 0.5 && !home(p + ivec2(0, -2)) == false && blade > 0.72 && N(p + ivec2(0, -2)).y > 0.7 && P(p + ivec2(0, -2)).y < 0.05) { outColor = vec4(snap(evening > 0.5 ? vec3(0.13, 0.25, 0.25) : vec3(0.36, 0.64, 0.3)), 1.0); return; }
      }
      if (edge > 0.5) { outColor = vec4(snap(vec3(0.13, 0.08, 0.17)), 1.0); return; }
      vec2 uv = vec2(p) / vec2(size); float asp = float(size.x) / float(size.y), b = clamp(floor(uv.y * 6.0 + (bayer(p) - 0.5) * 0.9) / 5.0, 0.0, 1.0);
      vec3 day = b < 0.5 ? mix(vec3(1.0, 0.9, 0.74), vec3(0.78, 0.9, 0.9), b * 2.0) : mix(vec3(0.78, 0.9, 0.9), vec3(0.4, 0.7, 0.87), b * 2.0 - 1.0), eve = b < 0.5 ? mix(vec3(0.55, 0.3, 0.5), vec3(0.27, 0.2, 0.46), b * 2.0) : mix(vec3(0.27, 0.2, 0.46), vec3(0.09, 0.09, 0.22), b * 2.0 - 1.0);
      vec3 bg = mix(day, eve, evening);
      if (scene > 0.5) {
        // stars that twinkle, the sun or the moon with its rings, slow clouds, and hills far away
        vec2 cell = floor(vec2(p) / 9.0); float sr = hash(cell); vec2 at = cell * 9.0 + floor(vec2(hash(cell + 3.0), hash(cell + 7.0)) * 8.0);
        if (evening > 0.5 && sr > 0.72 && uv.y > 0.3) { ivec2 d = abs(p - ivec2(at)); float tw = step(0.35, fract(sr * 17.0 + time * 0.35)); if (d.x + d.y == 0) bg = vec3(1.0, 0.96, 0.82); else if (sr > 0.95 && d.x + d.y == 1 && tw > 0.5) bg = vec3(0.62, 0.6, 0.85); }
        vec2 o = vec2(p) - vec2(0.83, 0.82) * vec2(size), m = o - vec2(4.0, 2.0); float r = length(o), R = 11.0;
        if (r < R + 9.0 && r >= R && bayer(p) > (r - R) / 10.0 + 0.25) bg = evening > 0.5 ? vec3(0.3, 0.27, 0.52) : vec3(1.0, 0.93, 0.7);
        if (r < R) { bool crescent = evening > 0.5 && length(m) < R - 1.5; if (!crescent) bg = evening > 0.5 ? (hash(floor(vec2(p) / 3.0)) > 0.8 ? vec3(0.86, 0.82, 0.72) : vec3(0.98, 0.95, 0.82)) : r < R - 2.5 ? vec3(1.0, 0.93, 0.55) : vec3(1.0, 0.8, 0.36); }
        for (int i = 0; i < 2; i++) { float fi = float(i), sp = 0.55 + fi * 0.45, y0 = float(size.y) * (0.64 + fi * 0.17), x = float(p.x) + floor(time * sp * 1.5) + fi * 57.0, big = vn(vec2(x * 0.028, fi * 9.0 + 2.0)), h = max(0.0, big - 0.55) * (26.0 + 14.0 * fi) * (0.7 + 0.5 * vn(vec2(x * 0.15, 4.0))); float dy = float(p.y) - y0; if (h > 1.0 && dy >= 0.0 && dy < floor(h)) { bool top = dy > floor(h) - 2.0, low = dy < 2.0; bg = evening > 0.5 ? (top ? vec3(0.45, 0.4, 0.62) : low ? vec3(0.22, 0.18, 0.38) : vec3(0.32, 0.27, 0.5)) : (top ? vec3(1.0) : low ? vec3(0.72, 0.83, 0.9) : vec3(0.92, 0.95, 0.95)); } }
        for (int i = 0; i < 2; i++) { float fi = float(i), x = float(p.x) + fi * 131.0, h = floor(float(size.y) * (0.2 - fi * 0.08) + vn(vec2(x * 0.018, fi * 5.0)) * 22.0 + vn(vec2(x * 0.07, fi * 3.0 + 1.0)) * 5.0), tree = hash(vec2(floor(x / 5.0), fi)) > 0.55 ? max(0.0, 5.0 - abs(mod(x, 5.0) - 2.0) * 2.2) : 0.0; if (float(p.y) < h + tree) { bool rim = float(p.y) >= h + tree - 1.0; bg = evening > 0.5 ? (fi < 0.5 ? vec3(0.33, 0.2, 0.42) : vec3(0.2, 0.14, 0.36)) + (rim ? 0.08 : 0.0) : (fi < 0.5 ? vec3(0.56, 0.77, 0.72) : vec3(0.36, 0.62, 0.5)) + (rim ? 0.12 : 0.0); } }
      }
      outColor = vec4(snap(bg), 0.5); return;
    }
    float grain = n4.a - 1.0, kind = floor(c4.a * 16.0 + 0.5), id = p4.a; vec3 pos = p4.xyz, n = normalize(n4.xyz);
    vec3 base = lively(c4.rgb, 1.45); base = snap(clamp((base - 0.5) * 1.04 + 0.51, 0.0, 1.0));
    // three plain faces: top, the side to the light, the side away from it
    float d = dot(n, toLight), band = floor(clamp(d, -0.35, 1.0) * 4.0 + (bayer(p) - 0.5) * 0.7 + 0.5) / 4.0 * 1.25 - 0.95; if (n.y > 0.75) band = 0.25; if (kind == 6.0) band = d > 0.3 ? 0.05 : -0.5; if (kind != 6.0 && kind < 7.0) band += floor(grain * 5.0 + (bayer(p) - 0.5) * 0.5 + 0.5) * 0.3;
    if (kind == 6.0 && hash(floor(pos.xz * 9.0) + floor(pos.y * 9.0) * 3.7) > 0.965) band -= 0.1;
    // the outside of the house is clad in boards, with a stone foot; you can see the shadow under each board
    if (kind == 6.0 && whole > 0.5 && n.y < 0.3) { vec2 q = pos.xz + n.xz * 0.45; if (q.x < home4.x || q.x > home4.z || q.y < home4.y || q.y > home4.w) { float w = 0.19, r = floor(pos.y / w), rb = floor(P(p - ivec2(0, 1)).y / w); if (pos.y < 0.3) { base = snap(mix(vec3(0.62, 0.57, 0.52), vec3(0.72, 0.67, 0.6), hash(floor(vec2((pos.x + pos.z) * 3.2 + floor(pos.y * 6.7) * 0.5, pos.y * 6.7))))); band -= hash(vec2(p)) > 0.9 ? 0.25 : 0.0; } else { if (r != rb) band -= 0.42; float j = (pos.x + pos.z) / 1.7 + hash(vec2(r, 3.0)); if (floor(j) != floor(j - 0.028)) band -= 0.3; band += (hash(vec2(r, floor(j))) - 0.5) * 0.22; } } }
    // planks and tiles, from where the floor really is: one thin line, and boards that differ a little
    if (kind == 1.0 && n.y > 0.7) {
      float w = 0.24, r = floor(pos.z / w), s = hash(vec2(r, 7.0)), j = floor((pos.x + s * 1.5) / 1.5); ivec2 up = p + ivec2(0, 1), rt = p + ivec2(1, 0); vec3 a = P(up).xyz, b = P(rt).xyz;
      float tone = hash(vec2(r, j)); vec3 wd = lively(c4.rgb * vec3(1.02, 0.98, 0.9) * (0.88 + 0.22 * tone), 1.3); base = snap(wd); if (hash(floor(pos.xz * vec2(7.0, 40.0))) > 0.93) band -= 0.22; bool sameUp = C(up).a == c4.a, sameRt = C(rt).a == c4.a;
      if ((sameUp && floor(a.z / w) != r) || (sameRt && floor((b.x + s * 1.5) / 1.5) != j && floor(b.z / w) == r)) band -= 0.5;
    }
    if (kind == 2.0 && n.y > 0.7) {
      float w = 0.6; vec2 r = floor(pos.xz / w); ivec2 up = p + ivec2(0, 1), rt = p + ivec2(1, 0); vec2 a = floor(P(up).xz / w), b = floor(P(rt).xz / w);
      if (mod(r.x + r.y, 2.0) > 0.5) band -= 0.12; if ((C(up).a == c4.a && any(notEqual(a, r)))) band -= 0.4;
    }
    // the garden: grass in tufts of light and dark blades with a flower here and there, leaves that catch the light
    if (kind == 7.0) { vec2 q = floor(pos.xz * 11.0); float big = vn(pos.xz * 0.55), h = hash(q); base = mix(vec3(0.33, 0.55, 0.25), vec3(0.5, 0.69, 0.32), step(0.5, big + (bayer(p) - 0.5) * 0.5)); if (h > 0.86) band += 0.5; else if (h < 0.16) band -= 0.55; if (hash(q + 41.0) > 0.994) { base = h > 0.5 ? vec3(0.98, 0.93, 0.82) : vec3(0.97, 0.75, 0.35); band = 0.4; } }
    if (kind == 8.0) { float h = hash(floor(pos.xz * 21.0) + floor(pos.y * 21.0)); band = d > 0.45 ? 0.35 : d > 0.0 ? -0.15 : -0.8; if (h > 0.8) band += 0.45; else if (h < 0.25) band -= 0.4; }
    vec3 col; float glow = 0.0;
    if (kind == 4.0) { col = snap(mix(vec3(1.0, 0.93, 0.7), base, 0.35)); glow = 1.0; }
    else if (kind == 3.0) { // glass: a flat pane with a slanting glint
      float g = mod(float(p.x + p.y), 13.0); col = mix(vec3(0.6, 0.83, 0.9), vec3(0.2, 0.24, 0.45), evening); if (g < 2.0 || g == 4.0) col = mix(col, vec3(1.0), 0.45); col = snap(col); glow = 1.0; }
    else if (kind == 5.0 && lum(c4.rgb) > 0.02) { col = snap(lively(c4.rgb, 1.3)); band = min(band, 0.0); }
    else col = base;
    // cast shadow (by day), and everything one step down in the evening
    if (glow < 0.5) {
      float sh = shadowed(pos, n, id); band -= sh * mix(0.75, 0.35, evening);
      float beam = patchOf(pos, n); if (beam > 0.5) band += mix(0.75, 0.55, evening);
      // the foot of every wall is a little darker, its skirting a little lighter
      if (n.y < 0.3 && kind == 6.0) { if (pos.y < 0.1) band += 0.35; else if (pos.y < 0.16) band -= 0.45; else if (evening < 0.5 && pos.y < 0.55 + 0.1 * bayer(p)) band -= 0.12; }
      // the pools of the lamps: three clear steps with a dotted edge
      float pool = 0.0; vec3 tint = vec3(0.0); float wt = 1e-4;
      for (int i = 0; i < ${MAX_LAMPS}; i++) { if (i >= lamps) break; vec4 r = lampR[i]; if (pos.x < r.x || pos.x > r.z || pos.z < r.y || pos.z > r.w) continue; vec3 v = lamp[i].xyz - pos; float q = length(v), f = (0.35 + 0.65 * max(0.0, dot(n, v / max(q, 0.01)))) * lamp[i].w / (0.4 + q * q * 0.24); pool += f; tint += lampC[i] * f; wt += f; }
      float st = floor(min(pool, 3.0) + 0.42 + (bayer(p) - 0.5) * 0.45); st = clamp(st, 0.0, 3.0); tint /= wt;
      vec3 dim = shade(col, band * 0.8 - 0.7) * (beam > 0.5 ? vec3(0.66, 0.74, 1.05) : vec3(0.5, 0.5, 0.78)); if (kind >= 7.0) dim = shade(col, band * 0.9 - 0.25) * vec3(0.36, 0.6, 0.66);
      vec3 lit = shade(col, band + (st - 1.0) * 0.4) * mix(vec3(1.0), tint * 1.14, 0.42);
      if (evening < 0.5 && beam > 0.5) col = lively(col * vec3(1.08, 1.0, 0.84), 1.12);
      col = evening > 0.5 ? mix(dim, lit, st / 3.0 * 0.92 + (st > 0.5 ? 0.08 : 0.0)) : shade(col, band + st * 0.22) * mix(vec3(1.0), tint * 1.05, 0.16 * min(st, 2.0));
    }
    // where things meet, the light does not reach: a soft step darker in corners, under furniture and behind it
    if (glow < 0.5) { float oc = 0.0; for (int i = 0; i < 10; i++) { float a = float(i) * 2.399, r = 1.5 + float(i) * 0.62; ivec2 k = p + ivec2(round(vec2(cos(a), sin(a)) * r)); if (!home(k)) continue; vec3 v = P(k).xyz - pos; float up = dot(v, n), L = length(v); if (up > 0.02 && L < 0.5) oc += up / max(L, 0.05) * (1.0 - L * 2.0); } float st2 = floor(min(oc * 0.42, 1.0) * 3.0 + (bayer(p) - 0.5) * 0.9 + 0.35) / 3.0; if (st2 > 0.0) col = shade(col, -0.85 * st2); }
    // lines: dark where a thing stands in front of something, a light dot-row along its top edges
    float dark = 0.0, light = 0.0;
    for (int i = 0; i < 4; i++) {
      ivec2 o = i == 0 ? ivec2(1,0) : i == 1 ? ivec2(-1,0) : i == 2 ? ivec2(0,1) : ivec2(0,-1); vec4 qn = N(p + o), q = P(p + o); if (qn.a < 0.5) continue;
      float front = dot(q.xyz - pos, eye), turn = 1.0 - dot(normalize(qn.xyz), n);
      if (q.a != id && front > 0.05 && kind < 7.0) dark = max(dark, floor(C(p + o).a * 16.0 + 0.5) >= 7.0 ? 0.6 : 1.0); else if (kind >= 7.0 && q.a != id && front > 0.12) dark = max(dark, 0.5); else if (q.a == id && front > (kind == 6.0 ? 0.4 : 0.09)) dark = max(dark, 0.55);
      if (glow < 0.5 && turn > 0.35 && n.y > 0.75 && normalize(qn.xyz).y < 0.5 && abs(front) < 0.12 && i != 2 && kind != 1.0 && kind != 2.0 && kind < 7.0) light = 1.0; if (glow < 0.5 && q.a == id && turn > 0.5 && abs(front) < 0.06 && n.y < 0.5 && normalize(qn.xyz).y < 0.5 && kind != 6.0 && kind < 7.0 && d > dot(normalize(qn.xyz), toLight)) light = max(light, 0.55);
    }
    if (dark > 0.0) col = shade(col, -1.5 * dark); else if (light > 0.0) col = shade(col, 0.8 * light);
    // a ring of light round every lamp that is on, and a sparkle on it now and then
    for (int i = 0; i < ${MAX_LAMPS}; i++) { if (i >= lamps) break; vec2 d = vec2(p) - lampS[i].xy; float r = length(d), R = lampS[i].z; if (r < R) { float f = 1.0 - r / R; if (f * f * (evening > 0.5 ? 1.0 : 0.45) > bayer(p) * 0.55) col = mix(col, clamp(col * 1.1 + lampC[i] * 0.22, 0.0, 1.0), evening > 0.5 ? 0.85 : 0.5); } if (glow > 0.5 && fract(time * 0.13 + float(i) * 0.37) < 0.12) { vec2 a = abs(d - vec2(1.0, 1.0)); if ((a.x < 0.6 && a.y < 2.6) || (a.y < 0.6 && a.x < 2.6)) col = vec3(1.0); } }
    // a glint that runs over shiny things
    if (kind == 3.0 && mod(float(p.x + p.y) - floor(time * 6.0), 97.0) < 3.0) col = mix(col, vec3(1.0), 0.6);
    outColor = vec4(snap(clamp(col, 0.0, 1.0)), 1.0);
  }`;
// ---------------------------------------------------------------- 4. tidy and enlarge
const TIDY = `
  precision highp float; in vec2 vUv; out vec4 outColor; uniform sampler2D t; uniform ivec2 size;
  vec3 g(ivec2 p){ return texelFetch(t, clamp(p, ivec2(0), size - 1), 0).rgb; }
  bool same(vec3 a, vec3 b){ return distance(a, b) < 0.012; }
  void main(){ // a dot unlike all its neighbours, while most of them agree, is a speck and not a detail
    ivec2 p = ivec2(gl_FragCoord.xy); vec3 c = g(p); if (texelFetch(t, p, 0).a < 0.75) { outColor = vec4(c, 1.0); return; } vec3 a = g(p + ivec2(1,0)), b = g(p - ivec2(1,0)), u = g(p + ivec2(0,1)), d = g(p - ivec2(0,1));
    if (!same(c,a) && !same(c,b) && !same(c,u) && !same(c,d) && !same(c, g(p + ivec2(1,1))) && !same(c, g(p - ivec2(1,1))) && !same(c, g(p + ivec2(1,-1))) && !same(c, g(p + ivec2(-1,1)))) { if (same(a,b)) c = a; else if (same(u,d)) c = u; else if (same(a,u) || same(a,d)) c = a; else if (same(b,u) || same(b,d)) c = b; }
    outColor = vec4(c, 1.0);
  }`;
const SHOW = "precision highp float; in vec2 vUv; out vec4 outColor; uniform sampler2D t; uniform ivec2 size; uniform float s; void main(){ outColor = vec4(texelFetch(t, clamp(ivec2(gl_FragCoord.xy / s), ivec2(0), size - 1), 0).rgb, 1.0); }";

const PLANKS = new Set(["oak", "walnut", "darkoak", "herringbone", "deck", "honeypine"]), TILES = new Set(["porcelain", "sand", "marble", "terrace"]);
const quad = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

export class PixelArt {
  constructor(engine) {
    this.e = engine; const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.shapes = new THREE.WebGLRenderTarget(2, 2, { ...near, count: 3, type: THREE.HalfFloatType, depthBuffer: true });
    this.small = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { ...near, depthBuffer: false }));
    this.size = new THREE.Vector2();
    const T = this.shapes.textures, size = { value: this.size };
    this.paint = quad(PAINT, { tC: { value: T[0] }, tN: { value: T[1] }, tP: { value: T[2] }, size, pal: { value: paintCube() }, vp: { value: new THREE.Matrix4() }, toLight: { value: new THREE.Vector3() }, eye: { value: new THREE.Vector3() }, evening: { value: 0 }, time: { value: 0 }, scene: { value: 1 }, whole: { value: 0 }, home4: { value: new THREE.Vector4() }, toBack: { value: new THREE.Vector3() }, lampS: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) }, lamp: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4()) }, lampC: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) }, lampR: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4()) }, lamps: { value: 0 } });
    this.tidy = quad(TIDY, { t: { value: this.small[0].texture }, size }); this.show = quad(SHOW, { t: { value: this.small[1].texture }, size, s: { value: 4 } });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.paint); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera();
    this.mats = new Map();
  }
  // what a surface is, from the piece it belongs to
  kindOf(o, m) {
    if (o.userData.glass) return 3; if (this.inGarden) return this.inGarden === "lawn" ? 7 : o.isInstancedMesh ? 8 : 0;
    if (o.name === "glow") return m.emissiveIntensity > 0.05 ? 4 : 0;
    if (o.name === "screen") return m.emissiveIntensity > 0.05 ? 5 : 0;
    if (o.name === "floor" && o.userData.room) { const r = this.e.floor.rooms.find((x) => x.id === o.userData.room), f = this.floorName(r); return PLANKS.has(f) ? 1 : TILES.has(f) ? 2 : 0; }
    if (o.userData.wall) return 6;
    if (o.name === "art" || o.name === "picture") return 5;
    return 0;
  }
  floorName(r) { return r?.floor || (ROOM_TYPES[r?.type] || ROOM_TYPES.other).floor || "oak"; }
  flat(o, m, id) {
    const base = o.parent?.name === "dollBase", kind = this.kindOf(o, m), clip = m.clippingPlanes?.length ? m.clippingPlanes : null, key = `${this.inGarden ? "g" : ""}${m.uuid}|${kind}|${id}|${clip ? 1 : 0}`; let f = this.mats.get(key);
    if (!f) { f = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, clipping: true, toneMapped: false, uniforms: { color: { value: new THREE.Color() }, origin: { value: new THREE.Vector3() }, map: { value: EMPTY }, hasMap: { value: 0 }, kind: { value: kind }, id: { value: id }, cutoff: { value: 0 }, inside: { value: new THREE.Vector4(1, 1, 0, 0) }, uvT: { value: new THREE.Matrix3() } } }); this.mats.set(key, f); }
    const u = f.uniforms, src = kind === 5 && m.emissiveMap ? m.emissiveMap : m.map, img = src?.image && (src.image.width || src.image.data) ? src : null;
    if (kind === 5 && m.emissiveMap) u.color.value.set("#ffffff"); else if (kind === 4 && m.emissive) u.color.value.copy(m.emissive); else u.color.value.copy(base ? STONE : m.color || WHITE);
    u.map.value = img || EMPTY; u.hasMap.value = img ? 1 : 0; u.cutoff.value = m.alphaTest || 0; u.origin.value.copy(this.origin); if (img) { if (img.matrixAutoUpdate) img.updateMatrix(); u.uvT.value.copy(img.matrix); }
    if (this.inGarden) { const b = this.e.bounds; u.inside.value.set(b.x0, b.y0, b.x1, b.y1); } else u.inside.value.set(1, 1, 0, 0);
    f.clippingPlanes = clip; f.used = this.turn; return f;
  }
  apply(kind, evening = false) {
    const e = this.e, r = e.renderer, buf = r.getDrawingBufferSize(new THREE.Vector2()), W = buf.x, H = buf.y, s = Math.max(2, Math.round(Math.min(H / (e.wholeBox ? 500 : 360), W / (e.wholeBox ? 760 : 520)) * (e.plan?.settings?.pixelSize || 1)));
    const w = Math.ceil(W / s), h = Math.ceil(H / s); if (this.size.x !== w || this.size.y !== h) { this.size.set(w, h); this.shapes.setSize(w, h); for (const t of this.small) t.setSize(w, h); }
    this.turn = (this.turn || 0) + 1; const b = e.section || e.bounds; this.origin = new THREE.Vector3((b.x0 + b.x1) / 2, 0, (b.y0 + b.y1) / 2);
    // the shapes, without the ground, helpers and see-through effects; every piece of furniture is one thing with one outline
    const back = [], hidden = [], hide = (o) => { if (o.visible) { hidden.push(o); o.visible = false; } };
    // round the whole home its garden shows too, cut like a piece of cake
    const b0 = e.section, yard = e.wholeBox && !e._instant && b0 && e.fxOpt("pixelScene", 1) && e.root.getObjectByName("garden"), Y = PIXEL_YARD, near = (q) => q.x > b0.x0 - Y && q.x < b0.x1 + Y && q.z > b0.y0 - Y && q.z < b0.y1 + Y, planes = r.clippingPlanes, sides = [];
    if (yard) { yard.visible = true; r.clippingPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), Y - b0.x0), new THREE.Plane(new THREE.Vector3(-1, 0, 0), b0.x1 + Y), new THREE.Plane(new THREE.Vector3(0, 0, 1), Y - b0.y0), new THREE.Plane(new THREE.Vector3(0, 0, -1), b0.y1 + Y)]; for (const s of e.plotSidesG || []) { sides.push([s, s.visible]); s.visible = false; } }
    e.scene.traverse((o) => { if ((o.name === "garden" && !yard) || (o.userData.tree && !near(o.position)) || (yard && o.geometry?.type === "CircleGeometry" && o.material.transparent) || ["views", "sunBlock", "levels", "beams", "weather", "trail"].includes(o.name) || o.isLine || o.isPoints || o.isSprite || (o.isMesh && !o.userData.glass && [].concat(o.material).every((m) => m?.transparent && m.opacity < 0.5))) hide(o); });
    for (const o of e.root.children) if (o.isMesh && !(yard && o.name === "slab")) hide(o);
    let id = 0; const visit = (o, own) => { if (!o.visible) return; const wasG = this.inGarden; if (o.name === "garden") this.inGarden = "yard"; else if (this.inGarden && o.name === "lawn") this.inGarden = "lawn"; if (o.userData.tree) own = ++id; if (o.userData.item || o.userData.device || o.userData.opening) own = ++id; if (o.isMesh) { const mine = own || (o.userData.wall ? 900 : ++id); back.push([o, o.material]); o.material = Array.isArray(o.material) ? o.material.map((m) => this.flat(o, m, mine)) : this.flat(o, o.material, mine); } for (const c of o.children) visit(c, own); this.inGarden = wasG; };
    visit(e.scene, 0);
    const bg = e.scene.background, env = e.scene.environment, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), tm = r.toneMapping, sh = r.shadowMap.autoUpdate, nu = r.shadowMap.needsUpdate;
    e.scene.background = null; e.scene.environment = null; r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false; r.setClearColor(0x000000, 0);
    // the model is seen from far away through a long lens: the depth is counted only where the model is, so nothing flickers
    const nr = e.camera.near, fr = e.camera.far, dist = e.camera.position.distanceTo(e.controls.target); e.camera.near = Math.max(0.05, dist - 45); e.camera.far = dist + 70; e.camera.updateProjectionMatrix();
    r.setRenderTarget(this.shapes); r.clear(); r.render(e.scene, e.camera); e.camera.near = nr; e.camera.far = fr; e.camera.updateProjectionMatrix();
    for (const [o, m] of back) o.material = m; for (const o of hidden) o.visible = true; for (const [s, v] of sides) s.visible = v; if (yard) { yard.visible = false; r.clippingPlanes = planes; } e.scene.background = bg; e.scene.environment = env;
    for (const [k, m] of this.mats) if (m.used < this.turn - 2) { m.dispose(); this.mats.delete(k); }
    // the light comes over your left shoulder, whichever corner you look from
    const u = this.paint.uniforms, cam = e.camera, eye = new THREE.Vector3().subVectors(cam.position, e.controls.target).normalize(), side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), eye).normalize(), front = new THREE.Vector3(eye.x, 0, eye.z).normalize();
    u.eye.value.copy(eye); u.toLight.value.set(0, 0.78, 0).addScaledVector(side, -0.62).addScaledVector(front, 0.16).normalize();  u.evening.value = evening ? 1 : 0; u.toBack.value.set(0, 0.72, 0).addScaledVector(front, -0.8).addScaledVector(side, 0.34).normalize();
    // the sky, the island and the sparkle; they move six times a second, and only while the picture is on the screen
    const life = e.fxOpt?.("pixelLife", 1) && !e._instant && !e.busy; u.scene.value = e.fxOpt?.("pixelScene", 1) && !e._instant ? 1 : 0; u.time.value = life ? Math.floor(performance.now() / 160) * 0.16 : 0; clearTimeout(this._tick); if (life && u.scene.value) this._tick = setTimeout(() => { if (e.alive && e.visible && e.art === "pixel" && !document.hidden) e.request(false); }, 165);
    cam.updateMatrixWorld(); u.vp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(new THREE.Matrix4().makeTranslation(this.origin.x, this.origin.y, this.origin.z));
    let n = 0; for (const rec of e.devices.values()) {
      if (rec.kind !== "light" || !(rec.f > 0.02) || n >= MAX_LAMPS) continue; const sec = e.section; if (sec && (rec.dv.x < sec.x0 || rec.dv.x > sec.x1 || rec.dv.y < sec.y0 || rec.dv.y > sec.y1)) continue;
      const room = e.floor.rooms.find((q) => inside([rec.dv.x, rec.dv.y], q.pts)), xs = room ? room.pts.map((q) => q[0]) : [-1e3, 1e3], ys = room ? room.pts.map((q) => q[1]) : [-1e3, 1e3], o = this.origin, y = rec.mount === "ceiling" ? Math.min(2.1, (e.H || 2.8) - 0.6) : rec.lightPos?.y ?? rec.light?.position.y ?? 1.4;
      const lm = Math.min(1.7, Math.max(0.55, Math.sqrt((rec.s?.lm || 700) / 700))) * rec.f; { const v = new THREE.Vector3(rec.lightPos?.x ?? rec.dv.x, rec.lightPos?.y ?? 1.4, rec.lightPos?.z ?? rec.dv.y).project(cam); u.lampS.value[n].set(((v.x + 1) / 2) * w, ((v.y + 1) / 2) * h, rec.mount === "hidden" || rec.mount === "ceiling" && !["pendant", "chandelier"].includes(rec.look) ? 0 : 13); } u.lamp.value[n].set((rec.lightPos?.x ?? rec.dv.x) - o.x, Math.max(0.35, y), (rec.lightPos?.z ?? rec.dv.y) - o.z, lm * 3.0);
      const c = new THREE.Color(rec.s?.color || "#ffd29a").convertLinearToSRGB(); u.lampC.value[n].set(c.r, c.g, c.b); u.lampR.value[n].set(Math.min(...xs) - 0.12 - o.x, Math.min(...ys) - 0.12 - o.z, Math.max(...xs) + 0.12 - o.x, Math.max(...ys) + 0.12 - o.z); n++;
    }
    // the small lights of the garden, after sunset
    if (yard && evening) for (const l of e.gardenLamps || []) { if (n >= MAX_LAMPS || !near({ x: l.p[0], z: l.p[2] })) continue; const o = this.origin; u.lamp.value[n].set(l.p[0] - o.x, Math.max(0.4, l.p[1]), l.p[2] - o.z, 1.5); const c = new THREE.Color(l.c).convertLinearToSRGB(); u.lampC.value[n].set(c.r, c.g, c.b); u.lampR.value[n].set(-1e3, -1e3, 1e3, 1e3); const v = new THREE.Vector3(...l.p).project(cam); u.lampS.value[n].set(((v.x + 1) / 2) * w, ((v.y + 1) / 2) * h, 7); n++; }
    u.lamps.value = n; u.whole.value = yard ? 1 : 0; u.home4.value.set(e.bounds.x0 - this.origin.x, e.bounds.y0 - this.origin.z, e.bounds.x1 - this.origin.x, e.bounds.y1 - this.origin.z);
    const pass = (m, to) => { this.mesh.material = m; r.setRenderTarget(to); r.render(this.scene, this.cam); };
    pass(this.paint, this.small[0]); pass(this.tidy, this.small[1]); this.show.uniforms.s.value = s; pass(this.show, null);
    r.setClearColor(cc, ca); r.toneMapping = tm; r.shadowMap.autoUpdate = sh; r.shadowMap.needsUpdate = nu;
  }
  dispose() { clearTimeout(this._tick); this.shapes.dispose(); for (const t of this.small) t.dispose(); for (const m of [...this.mats.values(), this.paint, this.tidy, this.show]) m.dispose(); }
}
const WHITE = new THREE.Color("#ffffff"), STONE = new THREE.Color("#B9AC98");

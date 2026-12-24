import { Vector4 } from "three";
// The finish a photographer gives a picture, done in the step that turns light into screen colours, so it costs nothing
// extra on any device: a gentle curve (brighter rooms, deep corners, whites that keep their shading), greens taken down from neon to
// real, a hint of cool in the shade and warm in the light, and a grain too fine to see that stops bands on plain walls.
// The walk-around view and photo mode share it, so the picture never changes colour between the two.
// how the picture can feel: [warmth, contrast, colour, how much the corners darken]
export const FINISH = { natural: ["Natural", 0, 0, 0, 0], warm: ["Warm", 0.55, 0.04, 0.08, 0.04], film: ["Cinema", 0.22, 0.3, -0.06, 0.2], crisp: ["Crisp", -0.18, 0.18, 0.16, 0], soft: ["Soft", 0.2, -0.22, -0.12, 0], vivid: ["Vivid", 0.08, 0.14, 0.4, 0] };
const HEAD = "uniform float gradeK; uniform float gradeV; uniform vec4 gradeF;\n";
const body = (uv) => `
  if ( gradeK > 0.0 ) {
    vec3 c = clamp( gl_FragColor.rgb, 0.0, 1.0 ), g = c;
    float l = dot( g, vec3( 0.2126, 0.7152, 0.0722 ) );
    float b = pow( l, 0.79 ), curve = b < 0.55 ? 0.55 * pow( b / 0.55, 1.32 ) : 1.0 - 0.45 * pow( ( 1.0 - b ) / 0.45, 0.95 );
    g *= curve / max( l, 1e-4 ); l = curve;
    float green = smoothstep( 0.02, 0.20, g.g - max( g.r * 0.98, g.b ) + 0.05 * step( g.r, g.g ) );
    g = mix( g, mix( vec3( l ), g, 0.62 ) * vec3( 0.98, 0.95, 1.02 ), green );
    g = g * mix( vec3( 0.985, 1.0, 1.02 ), vec3( 1.012, 1.0, 0.982 ), smoothstep( 0.15, 0.85, l ) );
    vec2 q = ${uv} - 0.5; g *= 1.0 - gradeV * smoothstep( 0.18, 0.62, dot( q, q ) * 1.6 );
    gl_FragColor.rgb = mix( c, g, gradeK );
  }
  if ( gradeF != vec4( 0.0 ) ) { // the finish chosen for this home
    vec3 f = clamp( gl_FragColor.rgb, 0.0, 1.0 ); float fl = dot( f, vec3( 0.2126, 0.7152, 0.0722 ) );
    f = mix( vec3( fl ), f, 1.0 + gradeF.z ); f *= mix( vec3( 1.0 ), vec3( 1.1, 1.0, 0.86 ), gradeF.x ); f = clamp( f, 0.0, 1.0 );
    f = mix( f, f * f * ( 3.0 - 2.0 * f ), gradeF.y ); vec2 fq = ${uv} - 0.5; f *= 1.0 - gradeF.w * smoothstep( 0.1, 0.55, dot( fq, fq ) * 1.6 ); gl_FragColor.rgb = f;
  }
  gl_FragColor.rgb += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) / 255.0;
`;
export function filmGrade() {
  const u = { gradeK: { value: 0 }, gradeV: { value: 0 }, gradeF: { value: new Vector4() } };
  const last = (f, add) => { const i = f.lastIndexOf("}"); return f.slice(0, i) + add + f.slice(i); };
  const head = (f) => (f.includes("precision highp float;") ? f.replace("precision highp float;", "precision highp float;\n" + HEAD) : HEAD + f);
  return {
    finish(l) { const q = u.gradeF.value; [q.x, q.y, q.z, q.w] = l; },
    set(k, v) { u.gradeK.value = k; u.gradeV.value = v; },
    // a full-screen step with its own program
    on(m) { Object.assign(m.uniforms, u); m.fragmentShader = last(head(m.fragmentShader), body("vUv")); m.needsUpdate = true; return m; },
    // a plain full-screen picture
    onPicture(m) { m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u); sh.fragmentShader = last(head(sh.fragmentShader), "\n#ifdef USE_MAP\n" + body("vMapUv") + "\n#endif\n"); }; m.needsUpdate = true; return m; },
  };
}

// mediump fragment shaders (OFF for players since 1.318: black ground and clouds on the tablet's Adreno, ~4% saving;
// only gpu_bench's precision variant turns it on). Was: on touch devices at Low (#480: the tablet's honest gpu_bench, 1.312 NYC Low 100%: pixel time
// 37.5 ms with mediump vs 44.2 highp, every program linked). Desktop GPUs run mediump as highp, so it only helps (and
// only changes anything) on phone/tablet GPUs, which do fp16 maths twice as fast.
//
// How: every material's precision reads the one setting here (Material.prototype accessor; three reads material.precision
// for each program it builds and it is part of the program key, so mediump and highp programs never mix up when the
// tier changes: new materials, or old ones after needsUpdate, compile the other kind). Three then writes `precision
// mediump ...` at the top of both shaders, and as each shader's source is handed to WebGL (lowPrecisionSource):
//  - the vertex shader goes back to highp (positions, depth, fog distances: world coordinates are tens of km);
//  - in the fragment shader only float maths turns mediump (the colour and lighting sums, the bulk of a pixel's work):
//    ints stay highp (hashes, loop counters), samplers highp (data textures: heights, sky table), the varyings highp
//    (world positions, uvs: interpolated at full precision; a calculation that only scales them then still loses
//    precision in a mediump temporary, which the fp16 emulation check covered), uniforms the vertex shader also
//    declares highp (GLSL ES fails the link when the two stages' precisions differ: #488) and so are structs it
//    declares too (the members' precision is part of the type), and a few uniforms named in HIGHP (time: seconds
//    since load lose 0.25 s steps past 9 minutes in fp16).
import * as THREE from 'three';

// uniforms that stay highp in fragment shaders whoever declares them: time, and values outside fp16's range (±65504,
// normal down to 6e-5: the fog's densities, world-space rectangles and the scales that map metres to map uvs, found by
// listing NYC Low's uniforms; a mediump uniform that overflowed turned whole frames black in the fp16 emulation)
const HIGHP = new Set(['uTime', 'time', 'fogBase', 'cameraPosition', 'fogDensity', 'fogLin', 'fogEnd', 'fogFalloff', 'fogK', 'tSnow']);
const HIGHP_RE = /(Rect|R|Size|Origin|Grid|Pos|Position|Center|Centre)$/;
const UNI = /(\buniform\s+)((?:float|u?int|[iu]?vec[234]|mat[234](?:x[234])?)\s+(\w+))/g;
const IO = /^(\s*)(varying|in)\s+((?:float|[iu]?vec[234]|mat[234])\s+\w+)/gm;

let vsUniforms = new Set(), vsStructs = new Set();
export function lowPrecisionSource(src, vertex) {
  if (!src.includes('#define MEDIUM_PRECISION')) return src; // (three's own header: mediump was asked for this program)
  if (vertex) {
    vsUniforms = new Set([...src.matchAll(UNI)].map((m) => m[3])); vsStructs = new Set([...src.matchAll(/\bstruct\s+(\w+)/g)].map((m) => m[1])); // (three compiles the vertex shader first)
    return src.replace(/precision mediump (\w+);/g, 'precision highp $1;');
  }
  return src.replace(/precision mediump (int|\w*sampler\w*);/g, 'precision highp $1;')
    .replace(UNI, (m, u, rest, name) => (vsUniforms.has(name) || HIGHP.has(name) || HIGHP_RE.test(name) ? u + 'highp ' + rest : m))
    .replace(IO, '$1$2 highp $3')
    .replace(/\bstruct\s+(\w+)\s*\{[^}]*\}\s*;/g, (m, name) => (vsStructs.has(name) ? 'precision highp float;\n' + m + '\nprecision mediump float;' : m));
}

// on (or off) for programs compiled from now on (a new flight's world compiles its own). The hooks go in once: every
// WebGL2 context (the hangar's thumbnail renderer too), and every material (three's own `precision` field is unused here)
// The accessor reads null (three's default: the renderer's precision) until mediump has been asked for once. A non-null
// precision makes three call capabilities.getMaxPrecision for every program it builds, which reads
// gl.getShaderPrecisionFormat(...).precision, and that is null on a lost context: "Cannot read properties of null
// (reading 'precision')" (1.316-1.317, headless Chrome). After mediump has been on it reads 'highp' / 'mediump' again:
// three keeps the last material's precision for later null ones (a closure in WebGLPrograms), so highp must be explicit
// to switch back.
let hooked = false, used = false, P = 'highp';
export function setLowPrecision(on) {
  if (!hooked && typeof WebGL2RenderingContext !== 'undefined') {
    hooked = true;
    const G = WebGL2RenderingContext.prototype, src0 = G.shaderSource;
    G.shaderSource = function (sh, src) { return src0.call(this, sh, lowPrecisionSource(src, this.getShaderParameter(sh, this.SHADER_TYPE) === this.VERTEX_SHADER)); };
    Object.defineProperty(THREE.Material.prototype, 'precision', { configurable: true, get() { return used ? P : null; }, set() { /* (always the setting here) */ } });
  }
  P = on ? 'mediump' : 'highp'; if (on) used = true;
}
export const lowPrecision = () => P === 'mediump';
// every material in the scene recompiles on its next draw (the precision is part of the program key)
export function recompileAll(scene) { scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); }

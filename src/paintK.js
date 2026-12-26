// What a World paints and pours when it's made, by compiled code (kern/paint.cpp). The waves and the shore give null without
// WebAssembly: their callers' own JavaScript then, which makes the same (tools/test/paintkern.js); the lakes have no other maker. One module for all of it, let go a while after the last use (paintDone: the World's made).
import { WASM } from '../vendor/kern/paint.js';
import { KMOD, instance, always, putIn, outOf } from './kernMod.js';

let E = null;
const kit = () => (KMOD.on ? (E ||= instance('paint', WASM)) : null);
export const paintDone = () => { E = null; };
const F64 = (a) => putIn(E, Float64Array.from(a), E.room);
// waves.js: waves [kx, ky, amplitude, phase] summed over an s x s tile
function sums(s, waves, X, Y) {
  E.reset(); const w = new Float64Array(s * 2); for (let k = 0; k < s; k++) { w[k * 2] = Math.cos(2 * Math.PI * k / s); w[k * 2 + 1] = Math.sin(2 * Math.PI * k / s); }
  const v = F64(waves.flatMap((q) => [q[0], q[1], X(q), Y(q), Math.cos(q[3]), Math.sin(q[3])])), p = putIn(E, w, E.room); return E.waves(s, v, waves.length, p) >>> 0;
}
export function waveSumK(s, waves) { if (!kit()) return null; const p = sums(s, waves, (q) => q[2], () => 0), F = new Float64Array(E.memory.buffer, p, s * s * 2), o = new Float64Array(s * s); for (let i = 0; i < o.length; i++) o[i] = F[i * 2]; return o; }
export function waveNormalsK(d, s, waves, k) { if (!kit()) return false; const F = sums(s, waves, (q) => q[2] * q[0], (q) => q[2] * q[1]), o = E.room(s * s * 4) >>> 0; E.normals(s, F, k, o); d.set(new Uint8ClampedArray(E.memory.buffer, o, s * s * 4)); return true; }
// World.buildShoreWater: { P (positions), chunks: [{ index, box: [min, max] }] }; C: grid cells a chunk is across
export function shoreK(H, R, st, o, wl, C) {
  if (!kit()) return null; E.reset(); E.shore(putIn(E, H, E.room), R, st, o, wl, C); const [p, n, ip, , qp, nq] = outOf(E, Uint32Array, E.res(), 6), q = outOf(E, Uint32Array, qp, nq * 8), b = new Float32Array(q.buffer);
  return { P: outOf(E, Float32Array, p, n), chunks: Array.from({ length: nq }, (_, k) => ({ index: outOf(E, Uint32Array, ip + q[k * 8] * 4, q[k * 8 + 1] - q[k * 8]), box: [...b.subarray(k * 8 + 2, k * 8 + 8)] })).filter((c) => c.index.length) };
}
// RealScenery.buildLakes: { P: every point's x, z (each lake's outline, then points inside it), index, at: where each lake's points start (and the end) }
export function lakesK(rings, step, most) {
  (E ||= always('paint', WASM)).reset(); const at = new Int32Array(rings.length + 1); rings.forEach((r, k) => { at[k + 1] = at[k] + r.length / 2; });
  E.lakes(F64(rings.flat()), putIn(E, at, E.room), rings.length, step, most); const [p, n, i, ni, a] = outOf(E, Uint32Array, E.res(), 5);
  return { P: outOf(E, Float64Array, p, n), index: outOf(E, Uint32Array, i, ni), at: outOf(E, Int32Array, a, rings.length + 1) };
}
// its surface: L as lakesK gives it, lvl each lake's level, h the ground's height under each point; murk: what a metre of water counts for -> { pos, dep }
export function lakeSurfaceK(L, lvl, h, murk) {
  (E ||= always('paint', WASM)).reset(); const n = h.length, at = putIn(E, L.at, E.room), P = putIn(E, L.P, E.room), l = F64(lvl), H = putIn(E, h, E.room), pos = E.room(n * 12), dep = E.room(n * 4);
  E.lakeSurface(P, at, lvl.length, l, H, murk, pos, dep); return { pos: outOf(E, Float32Array, pos, n * 3), dep: outOf(E, Float32Array, dep, n) };
}

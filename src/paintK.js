// What a World paints and pours when it's made, by compiled code (kern/paint.cpp). Each function gives null without WebAssembly:
// its caller's own JavaScript then, which makes the same (tools/test/paintkern.js); the airfield's pictures have no other
// painter (airfieldPaint.js). One module for all of it, let go a while after the last use (paintDone: the World's made).
import { WASM } from '../vendor/kern/paint.js';
import { KMOD, instance, always, putIn, outOf } from './kernMod.js';

let E = null;
const kit = () => (KMOD.on ? (E ||= instance('paint', WASM)) : null);
export const paintDone = () => { E = null; };
const F64 = (a) => putIn(E, Float64Array.from(a), E.room);
// clouds.js puffAtlas's pixels (2 z x 2 z, rgba): blobs, four puffs' 7 [x, y, radius]
export function puffsK(z, blobs) { if (!kit()) return null; E.reset(); const n = z * z * 16, b = F64(blobs), o = E.room(n); E.puffs(z, b, o); return outOf(E, Uint8Array, o, n); }
// World.tileNoise's
export function tileK(seed, s, octs, tint, base, amp) { if (!kit()) return null; E.reset(); const a = F64(octs.flat()), t = F64(tint), o = E.room(s * s * 4); E.tile(seed, s, a, octs.length, t, base, amp, o); return outOf(E, Uint8ClampedArray, o, s * s * 4); }
// sky.js cloudNoiseTexture's: grads, its octaves' gradients; pts, C x C points
export function skyK(s, grads, pts, C) { if (!kit()) return null; E.reset(); const G = new Float32Array(grads.reduce((n, g) => n + g.length, 0)); let k = 0; for (const g of grads) { G.set(g, k); k += g.length; } const g = putIn(E, G, E.room), p = F64(pts.flat()), o = E.room(s * s * 4); E.sky(s, g, p, C, o); return outOf(E, Uint8Array, o, s * s * 4); }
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
  if (!kit()) return null; E.reset(); const at = new Int32Array(rings.length + 1); rings.forEach((r, k) => { at[k + 1] = at[k] + r.length / 2; });
  E.lakes(F64(rings.flat()), putIn(E, at, E.room), rings.length, step, most); const [p, n, i, ni, a] = outOf(E, Uint32Array, E.res(), 5);
  return { P: outOf(E, Float64Array, p, n), index: outOf(E, Uint32Array, i, ni), at: outOf(E, Int32Array, a, rings.length + 1) };
}
// the airfield's pictures (kern/airpaint.h), each rgba8, bottom row first. glyphs: the sheet's coverage or null; text: its numbers and the labels
const air = () => { (E ||= always('paint', WASM)).reset(); return E; };
const painted = (n, paint) => { const o = E.room(n); paint(o); return outOf(E, Uint8Array, o, n); };
const sheetIn = (glyphs) => (glyphs ? putIn(E, glyphs, E.room) : 0);
export function stripK(w, h, len, width, seed, glyphs, text) { air(); const g = sheetIn(glyphs), t = putIn(E, text, E.room); return painted(w * h * 4, (o) => E.strip(w, h, len, width, seed, g, t, o)); }
export function taxiwayK(conn, seed) { air(); return painted(128 * (conn ? 512 : 256) * 4, (o) => E.taxiway(conn ? 1 : 0, seed, o)); }
export function apronK(seed, stands, glyphs, text) { air(); const s = F64(stands), g = sheetIn(glyphs), t = putIn(E, text, E.room); return painted(1024 * 2048 * 4, (o) => E.apron(seed, s, stands.length / 2, g, t, o)); }
export function floodlitK(masts) { air(); const m = F64(masts); return painted(256 * 512 * 4, (o) => E.floodlit(m, masts.length / 2, o)); }

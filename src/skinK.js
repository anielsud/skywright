// skinBlend.js project in compiled code (kern/skin.cpp): a body's points pushed out onto its union with what's mounted on it.
import { WASM } from '../vendor/kern/skin.js';
import { KMOD, instance } from './kernMod.js';
import { contentHash } from './simplifyK.js';
import { keeper } from './kept.js';
const DONE = keeper(4e6); let E0; const FB = 80; // (skin.cpp Field's bytes)
const code = (F) => (!KMOD.on || F.length > 64 || F.some((f) => !f.rec) ? null : (E0 ??= instance('skin', WASM)));
/* a field's numbers, its record apart: box, k, reach, how it stops */
const recOf = (f) => (f.recF ??= Float64Array.from(f.rec)), headOf = (f) => { const x = f.box; return [x.min.x, x.min.y, x.min.z, x.max.x, x.max.y, x.max.z, f.k || 0, f.reach || f.k || 0, f.stop === 'bis' ? 1 : f.stop === 'in' ? 2 : 0]; };
// the fields put in (Field records in a row): their address; more is the room asked for after them (its address: the second)
function lay(E, F, more) {
  E.areset(); const at = F.map((f) => E.room(f.rec.length * 8) >>> 0), o = E.room(F.length * FB) >>> 0, p = E.room(more) >>> 0, b = E.memory.buffer;
  F.forEach((f, i) => { const h = headOf(f), r = recOf(f); new Float64Array(b, at[i], r.length - 1).set(r.subarray(1)); new Float64Array(b, o + i * FB, 8).set(h.slice(0, 8)); new Int32Array(b, o + i * FB + 64, 4).set([at[i], f.rec[0], h[8], 0]); }); return [o, p, b];
}
// U: makeUnion's; P, N (Float32Arrays: points, normals) changed where they move. -> how far each moved, or null
export function projectK(U, B, P, N, steps) {
  const F = [B, ...U.fields], E = P instanceof Float32Array && N instanceof Float32Array ? code(F) : null; if (!E) return null;
  const key = contentHash([P, N, Float64Array.of(steps, B.rW), ...F.flatMap((f) => [recOf(f), Float64Array.from(headOf(f))])]), was = key && DONE.get(key);
  if (was) { P.set(was.P); N.set(was.N); return was.moved.slice(); }
  const n = P.length / 3, [o, p, b] = lay(E, F, n * 28), p1 = new Float32Array(b, p, n * 3), n1 = new Float32Array(b, p + n * 12, n * 3); p1.set(P); n1.set(N); E.project(o, F.length, p, p + n * 12, n, steps, B.rW, p + n * 24);
  P.set(p1); N.set(n1); const moved = new Float32Array(b, p + n * 24, n).slice(); if (key) DONE.set(key, { P: p1.slice(), N: n1.slice(), moved: moved.slice() }, n * 28); return moved;
}
// the union's distance at points (Float64Array, 3 numbers each), or null
export function unionK(B, fields, P) {
  const F = [B, ...fields], E = code(F); if (!E) return null; const n = P.length / 3, [o, p, b] = lay(E, F, n * 32); new Float64Array(b, p, n * 3).set(P); E.at(o, F.length, p, n, p + n * 24); return new Float64Array(b, p + n * 24, n).slice();
}

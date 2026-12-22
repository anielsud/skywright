// skinBlend.js project in compiled code (kern/skin.cpp): a body's points pushed out onto its union with what's mounted on it.
import { WASM } from '../vendor/kern/skin.js';
import { KMOD, instance } from './kernMod.js';
import { contentHash } from './simplifyK.js';
import { keeper } from './kept.js';
const DONE = keeper(4e6); let E0; const FB = 80; // (skin.cpp Field's bytes)
// U: makeUnion's; P, N (Float32Arrays: points, normals) changed where they move. -> how far each moved, or null
export function projectK(U, B, P, N, steps) {
  const E = !KMOD.on ? null : (E0 ??= instance('skin', WASM)), F = [B, ...U.fields]; if (!E || F.length > 64 || F.some((f) => !f.rec) || !(P instanceof Float32Array && N instanceof Float32Array)) return null;
  const key = contentHash([P, N, Float64Array.of(steps, B.rW), ...F.map((f) => Float64Array.from([...f.rec, f.box.min.x, f.box.min.y, f.box.min.z, f.box.max.x, f.box.max.y, f.box.max.z, f.k || 0, f.reach || f.k || 0, f.stop === 'bis' ? 1 : f.stop === 'in' ? 2 : 0]))]), was = key && DONE.get(key);
  if (was) { P.set(was.P); N.set(was.N); return was.moved.slice(); }
  E.areset(); const n = P.length / 3, at = F.map((f) => E.room((f.rec.length - 1) * 8 + 8) >>> 0), o = E.room(F.length * FB) >>> 0, p = E.room(n * 28) >>> 0, b = E.memory.buffer;
  F.forEach((f, i) => { const x = f.box; new Float64Array(b, at[i], f.rec.length - 1).set(f.rec.slice(1)); new Float64Array(b, o + i * FB, 8).set([x.min.x, x.min.y, x.min.z, x.max.x, x.max.y, x.max.z, f.k || 0, f.reach || f.k || 0]); new Int32Array(b, o + i * FB + 64, 4).set([at[i], f.rec[0], f.stop === 'bis' ? 1 : f.stop === 'in' ? 2 : 0, 0]); });
  const p1 = new Float32Array(b, p, n * 3), n1 = new Float32Array(b, p + n * 12, n * 3); p1.set(P); n1.set(N); E.project(o, F.length, p, p + n * 12, n, steps, B.rW, p + n * 24);
  P.set(p1); N.set(n1); const moved = new Float32Array(b, p + n * 24, n).slice(); if (key) DONE.set(key, { P: p1.slice(), N: n1.slice(), moved: moved.slice() }, n * 28); return moved;
}

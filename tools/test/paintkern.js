// Node suite: what a World paints and pours when it's made, compiled (kern/paint.cpp, src/paintK.js) against the JavaScript that
// makes the same waves: the wave maps texel by texel. The shore's water (a made-up ground with lakes, bays and points right at the water's level): finite, the same twice. The lakes:
// suites loadk, farportk.
import { KMOD } from '../../src/kernMod.js';
import { waveNormals, waveSum } from '../../src/waves.js';
import { shoreK, waveNormalsK, waveSumK } from '../../src/paintK.js';

export const nodeSuite = { files: ['kern/paint.cpp', 'vendor/kern/paint.js', 'src/paintK.js', 'src/waves.js', 'src/world.js', 'tools/test/paintkern.js'], headless: true };
export function cases() { return [{ id: 'paint', cost: 3 }]; }

const off = (A, B) => { if (!A || !B || A.length !== B.length) return Infinity; let n = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) n++; return n; };
const js = (f) => { KMOD.on = false; try { return f(); } finally { KMOD.on = true; } };
export async function runCase() {
  const out = [], t = (name, n, what) => out.push({ name, ok: n === 0, why: n ? `${n} ${what} differ` : '' });
  let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, W = Array.from({ length: 48 }, () => [Math.round((rnd() - 0.5) * 44) || 1, Math.round((rnd() - 0.5) * 44), rnd(), rnd() * 6.28]);
  for (const [s, k, w] of [[256, 0.09, W], [128, 0.05, W.slice(0, 24)]]) { const A = new Uint8ClampedArray(s * s * 4), B = new Uint8ClampedArray(s * s * 4); waveNormalsK(A, s, w, k); js(() => waveNormals(B, s, w, k)); t(`${w.length} waves' slopes, ${s} x ${s}`, off(A, B), 'bytes'); }
  { const A = waveSumK(256, W), B = js(() => waveSum(256, W)); let m = 0; for (let i = 0; i < B.length; i++) m = Math.max(m, Math.abs(A[i] - B[i])); t("the waves' sum", m < 1e-11 ? 0 : m, 'at most'); }
  { const R = 200, H = new Float32Array((R + 1) ** 2); for (let j = 0, k = 0; j <= R; j++) for (let i = 0; i <= R; i++, k++) { H[k] = Math.sin(i * 0.13) * 6 + Math.cos(j * 0.09 + i * 0.03) * 5 + (rnd() - 0.5); if (k % 97 === 0) H[k] = 1.5; }
    const x = [H, R, 57.291666666666664, -5729.166666666667, 1.5, 37], A = shoreK(...x), B = shoreK(...x), ok = (name, good, why) => out.push({ name, ok: !!good, why: String(why) });
    ok("the shore's water: points and triangles, finite", A.P.length > 0 && A.P.every(Number.isFinite) && A.chunks.length > 0 && A.chunks.every((c) => c.index.length % 3 === 0 && c.index.every((i) => i < A.P.length / 3) && [...c.box].every(Number.isFinite)), `${A.P.length / 3} points, ${A.chunks.length} chunks`);
    ok('the same twice', off(A.P, B.P) === 0 && A.chunks.length === B.chunks.length && A.chunks.every((c, i) => !off(c.index, B.chunks[i].index) && !off(c.box, B.chunks[i].box)), 'other'); }
  return out;
}

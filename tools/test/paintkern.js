// Node suite: what a World paints and pours when it's made, compiled (kern/paint.cpp, src/paintK.js) against the JavaScript that
// makes the same: the clouds' puffs, the sky's noise, the ground's fine noise and the wave maps texel by texel, the shore's water
// (every place's own shape: a made-up ground with lakes, bays and points right at the water's level) and every place's lakes.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { KMOD } from '../../src/kernMod.js';
import { puffPixels } from '../../src/clouds.js';
import { cloudNoisePixels } from '../../src/sky.js';
import { waveNormals, waveSum } from '../../src/waves.js';
import { shoreJS, tilePixels } from '../../src/world.js';
import { lakesJS } from '../../src/realBuildings.js';
import { lakesK, shoreK, tileK, waveNormalsK, waveSumK } from '../../src/paintK.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['kern/paint.cpp', 'kern/earfull.h', 'vendor/kern/paint.js', 'src/paintK.js', 'src/clouds.js', 'src/sky.js', 'src/waves.js', 'src/world.js', 'src/realBuildings.js', 'tools/test/paintkern.js'], headless: true };
export function cases() { return [{ id: 'paint', cost: 3 }]; }

const off = (A, B) => { if (!A || !B || A.length !== B.length) return Infinity; let n = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) n++; return n; };
const js = (f) => { KMOD.on = false; try { return f(); } finally { KMOD.on = true; } };
export async function runCase() {
  const out = [], t = (name, n, what) => out.push({ name, ok: n === 0, why: n ? `${n} ${what} differ` : '' });
  t("the clouds' puffs", off(puffPixels(), js(puffPixels)), 'bytes'); t("the sky's noise", off(cloudNoisePixels(), js(cloudNoisePixels)), 'bytes');
  const oc = [[8, 0.45], [16, 0.25], [32, 0.15], [64, 0.1], [128, 0.05]], a = [99, 256, oc, [1, 1.01, 0.96], 150, 120]; t("the ground's fine noise", off(tileK(...a), tilePixels(...a)), 'bytes');
  let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, W = Array.from({ length: 48 }, () => [Math.round((rnd() - 0.5) * 44) || 1, Math.round((rnd() - 0.5) * 44), rnd(), rnd() * 6.28]);
  for (const [s, k, w] of [[256, 0.09, W], [128, 0.05, W.slice(0, 24)]]) { const A = new Uint8ClampedArray(s * s * 4), B = new Uint8ClampedArray(s * s * 4); waveNormalsK(A, s, w, k); js(() => waveNormals(B, s, w, k)); t(`${w.length} waves' slopes, ${s} x ${s}`, off(A, B), 'bytes'); }
  { const A = waveSumK(256, W), B = js(() => waveSum(256, W)); let m = 0; for (let i = 0; i < B.length; i++) m = Math.max(m, Math.abs(A[i] - B[i])); t("the waves' sum", m < 1e-11 ? 0 : m, 'at most'); }
  { const R = 200, H = new Float32Array((R + 1) ** 2); for (let j = 0, k = 0; j <= R; j++) for (let i = 0; i <= R; i++, k++) { H[k] = Math.sin(i * 0.13) * 6 + Math.cos(j * 0.09 + i * 0.03) * 5 + (rnd() - 0.5); if (k % 97 === 0) H[k] = 1.5; }
    const x = [H, R, 57.291666666666664, -5729.166666666667, 1.5, 37], A = shoreK(...x), B = shoreJS(...x);
    t("the shore's water: its points", off(A.P, B.P), 'numbers'); t('its triangles', B.chunks.length < 9 ? Infinity : A.chunks.length === B.chunks.length ? A.chunks.reduce((n, c, i) => n + off(c.index, B.chunks[i].index) + off(c.box, B.chunks[i].box), 0) : Infinity, 'numbers'); }
  for (const p of ['nyc', 'canyon', 'lauterbrunnen']) { const L = JSON.parse(readFileSync(`${REPO}assets/real/${p}/osm.json`, 'utf8')).lakes.map((l) => l[1]), A = lakesK(L, 12, 1500), B = lakesJS(L, 12, 1500);
    t(`${p}: its ${L.length} lakes' points`, off(A.P, B.P) + off(A.at, B.at), 'numbers'); t(`${p}: their ${B.index.length / 3} triangles`, off(A.index, B.index), 'corners'); }
  return out;
}

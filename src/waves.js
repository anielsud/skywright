import { waveNormalsK, waveSumK } from './paintK.js';

// Pixels for the painted textures. Tileable pictures made of plane waves with whole wave numbers (the water's normal map, a river's, the dirt's): each wave
// takes only s different values over an s x s tile, so its cosines are a table, not one a texel a wave.
// waves: [kx, ky, amplitude, phase]; s a power of two
const table = (s, amp, ph) => Float64Array.from({ length: s }, (_, m) => Math.cos((2 * Math.PI * m) / s + ph) * amp);
export function waveSum(s, waves, by = null) {
  if (by == null) { const k = waveSumK(s, waves); if (k) return k; } /* (compiled: kern/paint.cpp) */
  const o = new Float64Array(s * s), q = s - 1;
  for (const w of waves) { const T = table(s, w[2] * (by == null ? 1 : w[by]), w[3]), kx = w[0], ky = w[1]; for (let y = 0, i = 0; y < s; y++) for (let x = 0, m = ky * y; x < s; x++, i++, m += kx) o[i] += T[m & q]; }
  return o;
}
// the slope of their sum as a normal map (rgba8), steepness k
export function waveNormals(d, s, waves, k) {
  if (waveNormalsK(d, s, waves, k)) return; /* (compiled: kern/paint.cpp) */
  const X = waveSum(s, waves, 0), Y = waveSum(s, waves, 1);
  for (let i = 0; i < s * s; i++) { const a = -X[i] * k, b = -Y[i] * k, l = 1 / Math.sqrt(a * a + b * b + 1); d[i * 4] = (a * l * 0.5 + 0.5) * 255; d[i * 4 + 1] = (b * l * 0.5 + 0.5) * 255; d[i * 4 + 2] = (l * 0.5 + 0.5) * 255; d[i * 4 + 3] = 255; }
}

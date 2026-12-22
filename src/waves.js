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
// a w x h canvas filled with one colour (0xrrggbb) under grit: every texel up to amp / 2 lighter or darker. A GRIT x GRIT picture of
// it laid side by side (a runway's two million texels, each its own, took thirty times the work), four texels a random number
const GRIT = 512;
export function grit(g, w, h, hex, amp) {
  const c = document.createElement('canvas'); c.width = c.height = GRIT; const cg = c.getContext('2d'), id = cg.createImageData(GRIT, GRIT), px = new Uint32Array(id.data.buffer), by = (s, k) => Math.max(0, Math.min(255, Math.round(((hex >> s) & 255) + k))), T = Uint32Array.from({ length: 256 }, (_, i) => { const k = ((i + 0.5) / 256 - 0.5) * amp; return (0xff000000 | (by(0, k) << 16) | (by(8, k) << 8) | by(16, k)) >>> 0; });
  let n = (Math.random() * 0xffffffff) | 1; for (let i = 0; i + 3 < px.length; i += 4) { n ^= n << 13; n ^= n >>> 17; n ^= n << 5; px[i] = T[n & 255]; px[i + 1] = T[(n >>> 8) & 255]; px[i + 2] = T[(n >>> 16) & 255]; px[i + 3] = T[n >>> 24]; }
  cg.putImageData(id, 0, 0); g.fillStyle = g.createPattern(c, 'repeat'); g.fillRect(0, 0, w, h);
}

// The sky's pictures and its table's layout. The sky is physically based: a single-scattering atmosphere (Rayleigh + Mie + ozone) baked by the renderer into a small sky-view
// table whenever the sun or the weather changes (gfx/materials/sky_lut.mat, kern/skies.h SkyTable): the dome, the haze and the light's colours all come from that one table.
import * as THREE from 'three';
import { mulberry32 } from './noise.js';
import { skyK } from './paintK.js';

// The table: direction -> sky radiance. Its first 192 rows cover the whole sphere, v = 0.5 +- 0.5 sqrt(|elevation|): below the horizon matters from high up: the glowing limb,
// and (alpha) how much light gets through to the ground.
const SKY_ROWS = 192; export const SKY_LUT = { width: 192, height: 320, skyRows: SKY_ROWS };
// the rows the CPU side reads (kern/skies.h SkyTable.rows): the sky at 2 degrees up (horizon) and at 74.5 (zenith), counted from the bottom
const rowFor = (el) => Math.min(SKY_ROWS - 1, SKY_ROWS / 2 + Math.round(Math.sqrt(Math.sin(el)) * SKY_ROWS / 2 - 0.5));
// (ground: SkyTable.down's, looking down at vd.y -0.4)
export const READ_ROWS = { horizon: rowFor(0.035), zenith: rowFor(1.3), ground: SKY_ROWS / 2 - 1 - Math.round(Math.sqrt(0.4) * SKY_ROWS / 2 - 0.5) };

// Tileable noise texture (R: billowy fbm, G: fine fbm, B: cellular): drives the overcast deck and the sea of cloud.
let noiseTex = null;
export function cloudNoisePixels() {
  const S = 256, rnd = mulberry32(911);
  const grads = (P) => { const g = new Float32Array(P * P * 2); for (let i = 0; i < P * P; i++) { const a = rnd() * Math.PI * 2; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); } return g; };
  const oct = [4, 8, 16, 32, 64].map((P) => [P, grads(P)]), C = 8, pts = Array.from({ length: C * C }, () => [rnd(), rnd()]);
  const k = skyK(S, oct.map((o) => o[1]), pts, C); if (k) return k; // (compiled; the rest: the same without)
  /* periodic gradient noise, ~[-0.7, 0.7], of the whole picture for one octave: what a column shares (its cell, its place in it, the ease) worked out once */
  const perlin = ([P, g]) => {
    const N = new Float64Array(S * S), i0 = new Int32Array(S), i1 = new Int32Array(S), F = new Float64Array(S), E = new Float64Array(S); for (let x = 0; x < S; x++) { const X = (x / S) * P, i = Math.floor(X), f = X - i; i0[x] = i % P; i1[x] = (i + 1) % P; F[x] = f; E[x] = f * f * f * (f * (f * 6 - 15) + 10); }
    for (let y = 0, k = 0; y < S; y++) { const r0 = i0[y] * P, r1 = i1[y] * P, yf = F[y], v = E[y];
      for (let x = 0; x < S; x++, k++) { const xf = F[x], u = E[x], p = (r0 + i0[x]) * 2, q = (r0 + i1[x]) * 2, r = (r1 + i0[x]) * 2, s = (r1 + i1[x]) * 2;
        const a = g[p] * xf + g[p + 1] * yf, b = g[q] * (xf - 1) + g[q + 1] * yf, c = g[r] * xf + g[r + 1] * (yf - 1), d = g[s] * (xf - 1) + g[s + 1] * (yf - 1); N[k] = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; } }
    return N;
  }, NO = oct.map(perlin), fbm = (k, from, n) => { let s = 0, a = 1, norm = 0; for (let o = from; o < from + n; o++) { s += a * NO[o][k]; norm += a; a *= 0.5; } return s / norm; };
  const cell = (x, y) => { // periodic worley F1
    const X = x * C, Y = y * C, xi = Math.floor(X), yi = Math.floor(Y); let best = 81;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = xi + i, cy = yi + j, p = pts[(((cy % C) + C) % C) * C + (((cx % C) + C) % C)]; const dx = cx + p[0] - X, dy = cy + p[1] - Y, d = dx * dx + dy * dy; if (d < best) best = d; }
    return Math.sqrt(best);
  };
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = (y * S + x) * 4;
    data[i] = Math.max(0, Math.min(255, 128 + fbm(y * S + x, 0, 4) * 300));
    data[i + 1] = Math.max(0, Math.min(255, 128 + fbm(y * S + x, 2, 3) * 300));
    data[i + 2] = Math.max(0, Math.min(255, (1 - cell(u, v)) * 255));
    data[i + 3] = 255;
  }
  return data;
}
export function cloudNoiseTexture() {
  if (noiseTex) return noiseTex;
  noiseTex = new THREE.DataTexture(cloudNoisePixels(), 256, 256, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping; noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true; noiseTex.needsUpdate = true;
  return noiseTex;
}

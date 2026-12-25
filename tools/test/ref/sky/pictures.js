// What src/sky.js and src/clouds.js were: the pictures the sky and the clouds are drawn with, painted in JavaScript (kern/skypics.h now), and where the sky's table's rows are.
import * as THREE from 'three';
import { makeNoise, mulberry32 } from '../../../../src/noise.js';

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
// 2x2 atlas of puff sprites. RG: normal xy, B: thickness, A: density.
const PUFF = 128; // texels a puff
export function puffPixels() {
  const r = mulberry32(5), all = Array.from({ length: 4 }, () => { // a few overlapping blobs make a cauliflower outline
    const blobs = [[0, -0.05, 0.36]]; for (let i = 0; i < 6; i++) { const a = r() * Math.PI * 2, d = 0.1 + r() * 0.17; blobs.push([Math.cos(a) * d, Math.sin(a) * d * 0.8 + 0.03, 0.14 + r() * 0.12]); } return blobs; });
  const T = PUFF, S = T * 2, data = new Uint8Array(S * S * 4), n = makeNoise(17);
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * T, oy = Math.floor(v / 2) * T, blobs = all[v];
    const hgt = new Float32Array(T * T);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const px = (x + 0.5) / T - 0.5, py = (y + 0.5) / T - 0.5;
      let h = 0; const edge = Math.max(0, Math.min(1, (0.5 - Math.hypot(px, py)) * 12)); if (!edge) continue; // (nothing there: its noise not asked for)
      for (const [bx, by, br] of blobs) { const d2 = (px - bx) ** 2 + (py - by) ** 2; if (d2 < br * br) h = Math.max(h, Math.sqrt(br * br - d2) / 0.36); }
      const ns = n.fbm(px * 5 + v * 13, py * 5, 3) * 0.6 + n.fbm(px * 13 + v * 7, py * 13, 3) * 0.3;
      // eroded more at the rim than in the core: soft, wispy edges instead of a disc outline
      const rim = 1 - Math.min(1, h * 1.6);
      h = Math.max(0, h * 0.85 + ns * (0.18 + 0.4 * rim));
      h *= edge; // never touch the quad edge
      hgt[y * T + x] = h;
    }
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const h = hgt[y * T + x], g = (xx, yy) => hgt[Math.min(T - 1, Math.max(0, yy)) * T + Math.min(T - 1, Math.max(0, xx))];
      let nx = (g(x - 4, y) - g(x + 4, y)) * 5, ny = (g(x, y - 4) - g(x, y + 4)) * 5;
      const l = Math.hypot(nx, ny, 1); nx /= l; ny /= l;
      const i = ((oy + y) * S + ox + x) * 4;
      data[i] = (nx * 0.5 + 0.5) * 255; data[i + 1] = (ny * 0.5 + 0.5) * 255;
      data[i + 2] = Math.min(1, h) * 255;
      const a = Math.min(1, Math.max(0, (h - 0.03) * 1.9)); data[i + 3] = Math.pow(a * a * (3 - 2 * a), 1.2) * 255;
    }
  }
  return data;
}

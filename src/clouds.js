// Cumulus clouds as lit, depth-sorted sprites. Each puff carries a normal/thickness sprite so it shades
// like a lumpy ball, a precomputed "how much cloud is between me and the sun" factor so cloud bodies
// self-shadow (dark bases, bright sunny tops), a flat cut at the condensation level, and forward
// scattering for silver linings. Cheap enough for tablets: one instanced draw, no raymarching. Here: the
// sprites; the clouds are kept, laid out, lit and drawn in C++ (kern/clouds.h, skies.h Cumulus).
import { makeNoise, mulberry32 } from './noise.js';
import { puffsK } from './paintK.js';

// 2x2 atlas of puff sprites. RG: normal xy, B: thickness, A: density.
let atlas = null;
const PUFF = 128; // texels a puff
export function puffPixels() {
  const r = mulberry32(5), all = Array.from({ length: 4 }, () => { // a few overlapping blobs make a cauliflower outline
    const blobs = [[0, -0.05, 0.36]]; for (let i = 0; i < 6; i++) { const a = r() * Math.PI * 2, d = 0.1 + r() * 0.17; blobs.push([Math.cos(a) * d, Math.sin(a) * d * 0.8 + 0.03, 0.14 + r() * 0.12]); } return blobs; });
  const k = puffsK(PUFF, all.flat(2)); if (k) return k; // (compiled; the rest: the same without)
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
export function puffAtlas() {
  if (atlas) return atlas;
  return (atlas = { data: puffPixels(), width: PUFF * 2, height: PUFF * 2 });
}

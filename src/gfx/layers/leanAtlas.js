// The lean facade's atlas (#642 facade lean adopt; gfx/materials/facade_lean.mat): the buildings layer's own pass over
// Classic's packed atlas (src/buildings.js packAtlas: 8 x 8 cells of 128 texels, an 8-texel gutter, colour in rgb, the
// window / tint masks packed in alpha, rows bottom up), New-side: Classic's painter is not touched. Each code's 112 x 112
// texels of content become one layer of a 2D array (sRGB, mips, repeat wrap: facade_lean reads it with texture() and the
// hardware's derivatives), baked as the game's program would shade them: the wall's darkening (uCP w) and the -0.04 of a
// wall texel, a window's dark room (0.015) or, on glass codes (uCP z > 3.5), the glass (0.09) with its hard edge (alpha 0
// inside, 128 on the pane's rim). The table lcodes (64 x 2 RGBA32F): row 0 (uCP z, uCP w, tint share, window share), row 1
// the cell's mean colour (linear). The same bake as gfx/test/bench_pixels.js leanAtlas (the bench's reference): made again
// whenever the packed atlas repaints (the photos in). The cut-out cells (src/buildings.js CUT_CELLS: frames, railings) carry
// the colour atlas's cut-out in alpha instead of the packed masks: 0 where it is cut away, at least 128 (no window) where kept
// (facade_lean_cut discards under 0.25).
export const LEAN_N = 112, LEAN_CELLS = 64;
const s2l = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)), l2s = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
/* sRGB byte -> linear and back, as tables (the bake runs over 800 k texels) */
const S2L = Float64Array.from({ length: 256 }, (_, i) => s2l(i / 255));
const L2S = Uint8Array.from({ length: 4096 }, (_, i) => Math.round(255 * l2s(i / 4095)));
const enc = (l) => L2S[Math.round(Math.min(1, Math.max(0, l)) * 4095)];

/* the packed atlas (Uint8 RGBA, w x h, rows bottom up) and the per-code constants (src/buildings.js codeTable: NCELL x 2
   RGBA32F, row 0 uRect, row 1 uCP) -> { arr: the array's texels (LEAN_N x LEAN_N x LEAN_CELLS RGBA8), lc: lcodes } */
export const LEAN_CUT = new Set([40, 46, 47]); /* (src/buildings.js CUT_CELLS: C.FRAME, C.RAIL_WOOD, C.RAIL_IRON) */
export function leanAtlas(src, w, codes, ncell = LEAN_CELLS, cutA = null) {
  const N = LEAN_N, arr = new Uint8Array(N * N * LEAN_CELLS * 4), lc = new Float32Array(LEAN_CELLS * 2 * 4);
  for (let c = 0; c < LEAN_CELLS; c++) {
    const cx = c % 8, cy = c >> 3, x0 = cx * 128, y0 = (7 - cy) * 128, q = (ncell + c) * 4, cz = codes[q + 2] || 0, cw = codes[q + 3] || 0, selfLit = cz > 1.5 && cz < 3.5, glass = cz > 3.5;
    let tw = 0, wm = 0; const mean = [0, 0, 0];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = ((y0 + 8 + y) * w + x0 + 8 + x) * 4, o = ((c * N + y) * N + x) * 4, al = src[i + 3], a = al / 255;
      const m = Math.min(1, Math.max(0, 1 - 2 * a)), k = (1 - 0.7 * cw * (1 - m)) * (1 - 0.04 * (1 - m));
      for (let j = 0; j < 3; j++) { const lin = S2L[src[i + j]]; mean[j] += lin; let l = lin * k; if (!selfLit && m > 0.01) l = 0.015; if (glass && m > 0.5) l = 0.09; arr[o + j] = enc(l); }
      arr[o + 3] = glass && m > 0.01 ? (m > 0.5 ? 0 : 128) : al;
      if (cutA && LEAN_CUT.has(c)) arr[o + 3] = cutA[i + 3] < 128 ? 0 : Math.max(128, al);
      tw += Math.min(1, Math.max(0, 2 * a - 1)); wm += m;
    }
    const n = N * N; lc.set([cz, cw, tw / n, wm / n], c * 4); lc.set([mean[0] / n, mean[1] / n, mean[2] / n, 0], (LEAN_CELLS + c) * 4);
  }
  return { arr, lc };
}

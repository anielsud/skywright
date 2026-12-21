// The lean facade's atlas (#642 facade lean adopt; gfx/materials/facade_lean.mat): the buildings layer's own pass over
// Classic's packed atlas (src/buildings.js packAtlas: 8 x 8 cells of 128 texels, an 8-texel gutter, colour in rgb, the
// window / tint masks packed in alpha, rows bottom up), New-side: Classic's painter is not touched. Each code's 112 x 112
// texels of content become one layer of a 2D array (sRGB, mips, repeat wrap: facade_lean reads it with texture() and the
// hardware's derivatives), baked as the game's program would shade them: the wall's darkening (uCP w) and the -0.04 of a
// wall texel, a window's dark room (0.015) or, on glass codes (uCP z > 3.5), the glass (0.09) with its hard edge (alpha 0
// inside, 128 on the pane's rim). The table lcodes (64 x 2 RGBA32F): row 0 (uCP z, uCP w, tint share, window share), row 1
// the cell's mean colour (linear) and in w the code's awning layer (0: none). The same bake as gfx/test/bench_pixels.js
// leanAtlas (the bench's reference): made again whenever the packed atlas repaints (the photos in). The cut-out cells
// (src/buildings.js CUT_CELLS: frames, railings) carry the colour atlas's cut-out in alpha instead of the packed masks: 0 where
// it is cut away, at least 128 (no window) where kept (facade_lean_cut discards under 0.25).
// Above Low the packed atlas is bigger (src/buildings.js buildingAtlas: cells of 192 texels at Medium, 256 at High, 384 at
// Ultra, the same 8 x 8 layout and a gutter of a sixteenth a side): the cell's size is the atlas's width over 8, and each layer
// texel is the box average of the content texels it covers (colour in linear), so every tier's layer is the same design at
// 112 x 112. Low's cells (128, 8-texel gutter) are read texel for texel, as before.
// Past the 64 codes, the detail layers (#642 facade detail, src/facades.js LEAN_VAR): a code's texels with one of Classic's
// composed-path sub-textures baked in (a cornice's mouldings, a string course's profile, a shop's awning), read by the pieces
// that need them through their piece byte: the program is unchanged, one read.
import { LEAN_VAR } from '../../facades.js';
export const LEAN_N = 112, LEAN_CELLS = 64, LEAN_LAYERS = LEAN_CELLS + LEAN_VAR.length;
const s2l = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)), l2s = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
/* sRGB byte -> linear and back, as tables (the bake runs over 800 k texels) */
const S2L = Float64Array.from({ length: 256 }, (_, i) => s2l(i / 255));
const L2S = Uint8Array.from({ length: 4096 }, (_, i) => Math.round(255 * l2s(i / 4095)));
const enc = (l) => L2S[Math.round(Math.min(1, Math.max(0, l)) * 4095)];

/* the packed atlas (Uint8 RGBA, w x h, rows bottom up) and the per-code constants (src/buildings.js codeTable: NCELL x 2
   RGBA32F, row 0 uRect, row 1 uCP) -> { arr: the array's texels (LEAN_N x LEAN_N x LEAN_LAYERS RGBA8), lc: lcodes, mips:
   levels 1 .. (each { size, data }, the same layout) } */
export const LEAN_CUT = new Set([40, 46, 47]); /* (src/buildings.js CUT_CELLS: C.FRAME, C.RAIL_WOOD, C.RAIL_IRON) */
/* the mips (#642 facade lean finish): made here, not by the GPU, so they keep the windows' contrast. A plain box filter
   (generateMipmaps) averages a window's dark room into the wall and its mask against the wall's tint (Classic's packing: one
   alpha for both, 0.5 where they meet: no window and no tint), so a tower's windows went pale and its walls untinted from a
   few hundred metres. Here each level's texel is decided from the level-0 texels it covers, as the program before decided a
   pixel (building_low.mat: any window mask over 0.01 a dark room, its gradients capped at mip 3): W, their window share; a
   texel with W >= LEAN_WIN_T (glass: 0.5) is a window (the room, or the glass), else wall (the wall texels' own colour and
   tint weight). The dark edges the program before drew from its filtered mask (a window's mask under 0.5: the room's 0.015
   with a little of the window's light), at every level, a texel wide (level 0: LEAN_RIM0, glass LEAN_RIM0G; levels of at least
   LEAN_RIM_MIN texels): on a glass code the pane's rim (inside the pane, no light: the dark line at the pane's edge), on the
   other codes a room's dark edge (outside it, LEAN_EDGE_A: a quarter of a window's light, the sky by day, a lit room at night),
   but never on a bar between window texels (#642 facade detail: a window's mullions and transom, light in Classic, which a
   2-texel edge on either side had eaten: `bar`). Every level but the last is decided; the last (1 texel a bay, where
   facade_lean's far blend to the code's averages is complete) is the plain average, so the trilinear blend into it is the far
   blend's ramp (a bay 3.5 .. 1.75 pixels). Colours are averaged in linear. The program is unchanged: one read, the hardware's
   derivatives */
export const LEAN_EDGE_A = 96, LEAN_WIN_T = 0.4, LEAN_RIM0 = 1, LEAN_RIM0G = 2, LEAN_RIM_MIN = 7, LEAN_LEVELS = Math.floor(Math.log2(LEAN_N)) + 1;
/* the texels of cls (s x s, 1 a pane) within r steps of a 0 (4-neighbours, repeat wrap) */
function rim(cls, s, r) {
  let cur = cls, out = [];
  for (let k = 0; k < r; k++) {
    const nx = cur.slice();
    for (let Y = 0; Y < s; Y++) for (let X = 0; X < s; X++) { const p = Y * s + X; if (cur[p] && !(cur[Y * s + (X + 1) % s] & cur[Y * s + (X + s - 1) % s] & cur[((Y + 1) % s) * s + X] & cur[((Y + s - 1) % s) * s + X])) { nx[p] = 0; out.push(p); } }
    cur = nx;
  }
  return out;
}
/* a texel of a narrow bar between window texels (win: 1 a window texel; s x s), a window b texels or fewer away on both sides
   across or both up and down: a mullion or a transom */
function bar(win, s, p, b) {
  const X = p % s, Y = (p - X) / s, hit = (dx, dy) => { for (let k = 1; k <= b; k++) if (win[((Y + dy * k + s) % s) * s + (X + dx * k + s) % s]) return true; return false; };
  return (hit(1, 0) && hit(-1, 0)) || (hit(0, 1) && hit(0, -1));
}
/* the detail layers' sub-textures (src/facades.js LEAN_VAR) as factors on a texel's linear colour at (u, v) in [0, 1) of the
   layer, as Classic's composed path shades them (src/buildings.js building material: the mouldings' profiles through the normal) */
export const LEAN_BAND_V = 0.15; /* (a band piece's v runs 0..1 over the band: its code's texels are read over this share of a floor, about a band's height) */
const sqw = (x, d) => (x - Math.floor(x) >= d ? 1 : 0);
const DETAIL = {
  band: (u, v) => (v < 0.22 ? 0.62 : v > 0.78 ? 1.18 : 1), /* (the bed mould faces down, the wash up) */
  corn: (u, v) => (v < 0.06 ? (0.72 + 0.28 * sqw(u * 12, 0.5)) * 0.85 : v < 0.2 ? 1 - 0.35 * (1 - sqw(u * 4, 0.14)) : v < 0.23 ? 0.55 : 1.08), /* (dentils, the brackets' shadowed sides, under the corona, the cap facing up) */
};
const AWN_C = 0.8, AWN_K = [0.8, 0.78, 0.72], smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function leanAtlas(src, w, codes, ncell = LEAN_CELLS, cutA = null) {
  const N = LEAN_N, NL = LEAN_LAYERS, arr = new Uint8Array(N * N * NL * 4), lc = new Float32Array(LEAN_CELLS * 2 * 4);
  const sizes = []; for (let l = 1; l < LEAN_LEVELS; l++) sizes.push(N >> l);
  const mips = sizes.map((s) => new Uint8Array(s * s * NL * 4));
  const NN = N * N, bl = new Float32Array(NN * 3), wl = new Float32Array(NN * 3), M = new Float32Array(NN), T = new Float32Array(NN), A = new Float32Array(NN), lin = [0, 0, 0];
  const CP = w / 8, PD = Math.round(CP / 16), RS = (CP - 2 * PD) / N; /* (the cell, its gutter, source texels a layer texel: src/buildings.js COLS, PAD) */
  const F0 = new Int32Array(N + 1); for (let x = 0; x <= N; x++) F0[x] = Math.floor(x * RS + 1e-6);
  const avgAt = (xa, ya, x, ys) => { /* (the source texels under layer texel (x, ys) of the cell at (xa, ya): lin, and its alpha and the cut-out alpha) */
    const xb = Math.max(F0[x] + 1, F0[x + 1]), yb = Math.max(F0[ys] + 1, F0[ys + 1]); let n = 0, al = 0, ca = 0; lin[0] = lin[1] = lin[2] = 0;
    for (let yy = F0[ys]; yy < yb; yy++) for (let xx = F0[x]; xx < xb; xx++) { const i = ((ya + yy) * w + xa + xx) * 4; for (let j = 0; j < 3; j++) lin[j] += S2L[src[i + j]]; al += src[i + 3]; if (cutA) ca += cutA[i + 3]; n++; }
    if (n > 1) { for (let j = 0; j < 3; j++) lin[j] /= n; al = Math.round(al / n); ca /= n; }
    return [al, ca];
  };
  for (let L = 0; L < NL; L++) {
    const vr = L < LEAN_CELLS ? null : LEAN_VAR[L - LEAN_CELLS], kind = vr ? vr[0] : null, c = vr ? vr[1] : L;
    const cx = c % 8, cy = c >> 3, x0 = cx * CP + PD, y0 = (7 - cy) * CP + PD, q = (ncell + c) * 4, cz = codes[q + 2] || 0, cw = codes[q + 3] || 0, selfLit = cz > 1.5 && cz < 3.5, glass = cz > 3.5, cut = !vr && !!cutA && LEAN_CUT.has(c);
    const D = kind && DETAIL[kind];
    let tw = 0, wm = 0; const mean = [0, 0, 0];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const ys = kind === 'band' ? Math.floor(y * LEAN_BAND_V) : y, p = y * N + x, o = (L * NN + p) * 4;
      let [al, ca] = avgAt(x0, y0, x, ys);
      const u = (x + 0.5) / N, v = (y + 0.5) / N;
      if (D) { const f = D(u, v); for (let j = 0; j < 3; j++) lin[j] = Math.min(1, lin[j] * f); }
      if (kind === 'awn') { /* (Classic: canvas stripes over the transom, v 0.656 .. 0.82 of a shop's cell, seven a bay, the shop's colour (tinted white) and cream; its shadow on the window under it) */
        if (v > 0.656 && v < 0.82) { const k = 0.85 + 0.15 * smooth(0.656, 0.7, v), st = sqw(u * 7, 0.5); for (let j = 0; j < 3; j++) lin[j] = (st ? AWN_K[j] : AWN_C) * k; al = st ? 128 : 255; }
        else if (v > 0.5 && v <= 0.656 && al >= 128) { const k = 0.55 + 0.45 * smooth(0.5, 0.656, 1.156 - v); for (let j = 0; j < 3; j++) lin[j] *= k; }
      }
      const a = al / 255, m = Math.min(1, Math.max(0, 1 - 2 * a)), k = (1 - 0.7 * cw * (1 - m)) * (1 - 0.04 * (1 - m)), t = Math.min(1, Math.max(0, 2 * a - 1));
      for (let j = 0; j < 3; j++) { mean[j] += lin[j]; wl[p * 3 + j] = lin[j] * k; let l = lin[j] * k; if (!selfLit && m > 0.01) l = 0.015; if (glass && m > 0.5) l = 0.09; bl[p * 3 + j] = l; arr[o + j] = enc(l); }
      arr[o + 3] = glass && m > 0.01 ? (m > 0.5 ? 0 : 128) : al;
      if (cut) arr[o + 3] = ca < 128 ? 0 : Math.max(128, al);
      M[p] = m; T[p] = t; A[p] = arr[o + 3] / 255;
      tw += t; wm += m;
    }
    const n = NN; if (!vr) { lc.set([cz, cw, tw / n, wm / n], c * 4); lc.set([mean[0] / n, mean[1] / n, mean[2] / n, 0], (LEAN_CELLS + c) * 4); }
    else if (kind === 'awn') lc[(LEAN_CELLS + c) * 4 + 3] = L; /* (the code's awning layer: facade_lean_gf) */
    if (!selfLit && !cut) { /* (level 0: the pane's rim, or a room's dark edge, LEAN_RIM0 texels wide; never on a mullion) */
      const cls = new Uint8Array(NN), win = new Uint8Array(NN); for (let p = 0; p < NN; p++) { win[p] = M[p] > 0.01 ? 1 : 0; cls[p] = glass ? (M[p] > 0.5 ? 1 : 0) : 1 - win[p]; }
      for (const p of rim(cls, N, glass ? LEAN_RIM0G : LEAN_RIM0)) { if (!glass && bar(win, N, p, 3)) continue; const o = (L * NN + p) * 4; arr[o] = arr[o + 1] = arr[o + 2] = enc(0.015); arr[o + 3] = glass ? 128 : LEAN_EDGE_A; }
    }
    sizes.forEach((s, li) => {
      const out = mips[li], last = li === sizes.length - 1, f = N / s, cls = new Uint8Array(s * s);
      for (let Y = 0; Y < s; Y++) for (let X = 0; X < s; X++) {
        const ya = Math.floor(Y * f), yb = Math.floor((Y + 1) * f), xa = Math.floor(X * f), xb = Math.floor((X + 1) * f);
        let cn = 0, sm = 0, st = 0, sw = 0, sa = 0; const b = [0, 0, 0], ww = [0, 0, 0];
        for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
          const p = y * N + x, m = M[p]; cn++; sm += m; sa += A[p];
          if (m <= 0.01) { st += T[p]; sw++; for (let j = 0; j < 3; j++) ww[j] += wl[p * 3 + j]; }
          for (let j = 0; j < 3; j++) b[j] += bl[p * 3 + j];
        }
        const o = ((L * s + Y) * s + X) * 4, W = sm / cn;
        if (last || selfLit || cut) { for (let j = 0; j < 3; j++) out[o + j] = enc(b[j] / cn); out[o + 3] = Math.round(255 * sa / cn); continue; }
        if (W >= (glass ? 0.5 : LEAN_WIN_T) || !sw) { const l = glass ? 0.09 : 0.015; out[o] = out[o + 1] = out[o + 2] = enc(l); out[o + 3] = 0; cls[Y * s + X] = 1; }
        else { for (let j = 0; j < 3; j++) out[o + j] = enc(ww[j] / sw); out[o + 3] = 128 + Math.round(127 * (st / sw)); }
      }
      if (!selfLit && !cut && !last && s >= LEAN_RIM_MIN) for (const p of rim(glass ? cls : cls.map((x) => 1 - x), s, 1)) { if (!glass && bar(cls, s, p, 2)) continue; const o = (L * s * s + p) * 4; out[o] = out[o + 1] = out[o + 2] = enc(0.015); out[o + 3] = glass ? 128 : LEAN_EDGE_A; }
    });
  }
  return { arr, lc, mips: sizes.map((s, i) => ({ size: s, data: mips[i] })) };
}

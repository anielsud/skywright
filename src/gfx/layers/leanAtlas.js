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
import { leanAtlasK } from '../../atlasK.js';
export const LEAN_N = 112, LEAN_CELLS = 64, LEAN_LAYERS = LEAN_CELLS + LEAN_VAR.length;
/* (#642 Medium content, the relief at street level) a tier's layer size: Low's 112 (its 128-texel cells' content, read texel for
   texel); above Low every content texel of the tier's cell (Medium 168, High 224), so a window's frame, mullions and sill keep
   the texels Classic paints them with instead of averaging down to Low's size; Ultra's 336 held at LEAN_MAX (its cells box
   averaged into it). levels: the mips down to 1 texel a layer */
export const LEAN_MAX = 224;
export const leanSize = (w) => { const CP = w / 8, PD = Math.round(CP / 16), n = CP === 128 ? LEAN_N : Math.min(LEAN_MAX, CP - 2 * PD); return { n, levels: Math.floor(Math.log2(n)) + 1 }; };
/* (and above Low the relief Classic's full program lights through its normal atlas (src/buildings.js paintAtlas: the frames, sills,
   lintels, mouldings painted with a height, Sobel'd into normals) baked into the texels as a fixed light from above and a little
   left: a flat texel x 1 exactly, a face turned up lighter, one turned down darker, so the window frames, sills and reveals read as
   relief with no program change (one read). LEAN_RELIEF: its strength, chosen by looking at the street views against Classic's) */
export const LEAN_RELIEF = { k: 0.7, up: 0.85, left: 0.4 };
/* (#642 Medium content, the rooms behind the windows) above Low a window's texels hold a room seen straight on instead of Low's
   dark room (0.015): Classic's Medium draws one per window by interior mapping (src/buildings.js, BLD_INTERIOR: back wall, floor,
   ceiling, side walls, a sofa and a picture, curtains or blinds on some panes, daylight falling off with depth), a heavy
   program the owner's direction leaves out; here the same room painted once per window of the code's layer (its panes joined
   across their mullions), in the texels the facade program already reads and lights (alb x E; by night its lit rooms add their
   lamp as before). A code's windows share their rooms (a layer is one design), each window of the layer its own palette and
   curtains by its place. LEAN_ROOM.k: the room's light by day against the wall's, chosen by looking at Classic's street views */
export const LEAN_ROOM = { k: 0.8, shop: 1.0, cur: 0.5, far: [1, 0.55, 0.25, 0.1, 0.05] };
/* (far: the rooms' share in each mip level from the first (level 1: x 1, then x 0.55 ...; past the list its last): Classic's room
   fades to its far blend, the facade's average with a tenth of the day's light in the windows, as the bays get small; without
   it a tower's windows went the wall's colour from the air) */
const ROOM_PAL = [[0.86, 0.82, 0.74], [0.92, 0.9, 0.86], [0.72, 0.78, 0.8], [0.8, 0.84, 0.72], [0.88, 0.76, 0.7], [0.6, 0.64, 0.7]];
const FABRIC = [[0.9, 0.88, 0.8], [0.62, 0.18, 0.16], [0.2, 0.3, 0.5], [0.85, 0.75, 0.5], [0.35, 0.45, 0.3]];
const hsh = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/* a room's linear colour at (u, v) in [0, 1] of its window (v up), its hash h (0..1), a shop's or a flat's: out (3) */
function room(u, v, h, shop, out) {
  const bx0 = shop ? 0.12 : 0.2, bx1 = 1 - bx0, by0 = shop ? 0.16 : 0.22, by1 = shop ? 0.86 : 0.8, wall = ROOM_PAL[Math.floor(hsh(h * 1e6, 1) * ROOM_PAL.length)];
  let a, ao, d; /* (its albedo, the corners' shade, its depth 0 at the glass .. 1 at the back wall) */
  if (u > bx0 && u < bx1 && v > by0 && v < by1) { /* the back wall: a sofa band low, a picture */
    const fx = (u - bx0) / (bx1 - bx0), fy = (v - by0) / (by1 - by0); a = wall; d = 1;
    if (!shop && fy < 0.3 + 0.12 * hsh(h * 1e6, 3) && Math.abs(fx - 0.3 - 0.4 * hsh(h * 1e6, 4)) < 0.25) a = FABRIC[Math.floor(hsh(h * 1e6, 5) * FABRIC.length)].map((x) => x * 0.7);
    if (fy > 0.45 && fy < 0.7 && Math.abs(fx - 0.6 + 0.2 * hsh(h * 1e6, 6)) < (shop ? 0.16 : 0.08)) a = shop ? [0.7, 0.12, 0.1] : [0.38, 0.42, 0.48];
    ao = 0.55 + 0.45 * Math.min(1, Math.min(fy, 1 - fy, fx, 1 - fx) / 0.12);
  } else if (v <= by0 && Math.abs(u - 0.5) * by0 < v * (0.5 - bx0) + (by0 - v) * 0.5) { /* the floor */
    d = v / by0; a = shop ? [0.5, 0.48, 0.45] : hsh(h * 1e6, 7) < 0.5 ? [0.42, 0.3, 0.2] : [0.5, 0.48, 0.45]; ao = 0.55 + 0.45 * Math.min(1, (1 - d) / 0.25);
  } else if (v >= by1 && Math.abs(u - 0.5) * (1 - by1) < (1 - v) * (0.5 - bx0) + (v - by1) * 0.5) { /* the ceiling */
    d = (1 - v) / (1 - by1); a = [0.93, 0.93, 0.93]; ao = 0.55 + 0.45 * Math.min(1, (1 - d) / 0.25);
  } else { d = u < 0.5 ? u / bx0 : (1 - u) / bx0; a = wall.map((x) => x * 0.85); ao = 0.55 + 0.45 * Math.min(1, Math.min(v, 1 - v) / 0.2); } /* a side wall */
  const k = (shop ? LEAN_ROOM.shop : LEAN_ROOM.k) * ao * Math.exp(-Math.min(1, d) * 1.2);
  for (let j = 0; j < 3; j++) out[j] = a[j] * k;
  if (!shop) { /* curtains (either side) or a blind (from the top) on some panes, lit by the room's light from the glass */
    const sel = hsh(h * 1e6, 8), fc = FABRIC[Math.floor(hsh(h * 1e6, 9) * FABRIC.length)];
    if (sel < 0.45) { const k1 = 0.12 + 0.3 * hsh(h * 1e6, 10), k2 = 0.12 + 0.3 * hsh(h * 1e6, 11); if (u < k1 || u > 1 - k2) for (let j = 0; j < 3; j++) out[j] = fc[j] * LEAN_ROOM.k * LEAN_ROOM.cur * (0.8 + 0.2 * Math.sin(u * 60)); }
    else if (sel < 0.65) { if (v > 1 - (0.2 + 0.7 * hsh(h * 1e6, 12))) { const f = 0.85 + 0.15 * (Math.floor(v * 18) % 2); for (let j = 0; j < 3; j++) out[j] = [0.86, 0.84, 0.8][j] * LEAN_ROOM.k * LEAN_ROOM.cur * f; } }
  }
  return out;
}
/* the windows of a layer (win: 1 a window texel, s x s): each texel's window as [u, v, hash] (panes joined across bars up to b
   texels), or null where none */
function windowsOf(win, s, b, c) {
  const lab = new Int32Array(s * s).fill(-1), boxes = []; let nl = 0;
  for (let p = 0; p < s * s; p++) {
    if (!win[p] || lab[p] >= 0) continue;
    const st = [p], B = [s, s, -1, -1]; lab[p] = nl;
    while (st.length) { const q = st.pop(), x = q % s, y = (q - x) / s; if (x < B[0]) B[0] = x; if (y < B[1]) B[1] = y; if (x > B[2]) B[2] = x; if (y > B[3]) B[3] = y;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= s || Y >= s) continue; const r = Y * s + X; if (win[r] && lab[r] < 0) { lab[r] = nl; st.push(r); } } }
    boxes.push(B); nl++;
  }
  /* (panes within b texels of each other: one window) */
  const par = boxes.map((_, i) => i), find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
  for (let i = 0; i < nl; i++) for (let j = i + 1; j < nl; j++) { const A = boxes[i], Q = boxes[j]; if (A[0] - b <= Q[2] && Q[0] - b <= A[2] && A[1] - b <= Q[3] && Q[1] - b <= A[3]) par[find(i)] = find(j); }
  const W = new Map(); for (let i = 0; i < nl; i++) { const r = find(i), A = boxes[i]; const w = W.get(r); if (!w) W.set(r, A.slice()); else { w[0] = Math.min(w[0], A[0]); w[1] = Math.min(w[1], A[1]); w[2] = Math.max(w[2], A[2]); w[3] = Math.max(w[3], A[3]); } }
  return (p) => { const l = lab[p]; if (l < 0) return null; const r = find(l), B = W.get(r), x = p % s, y = (p - x) / s; return [(x - B[0] + 0.5) / (B[2] - B[0] + 1), (y - B[1] + 0.5) / (B[3] - B[1] + 1), hsh(c * 131 + r, B[0] * 7 + B[1])]; };
}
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
export function leanAtlas(src, w, codes, ncell = LEAN_CELLS, cutA = null, nrm = null) {
  const { n: N, levels: NLV } = leanSize(w), NL = LEAN_LAYERS;
  const sizes = []; for (let l = 1; l < NLV; l++) sizes.push(N >> l);
  const RK = nrm && w / 8 !== 128 ? LEAN_RELIEF : null; /* (the relief's light: above Low only) */
  { /* (compiled: atlasK.js; below, its JavaScript) */
    const CP = w / 8, PD = Math.round(CP / 16), KIND = { band: 1, corn: 2, awn: 3 }, rc = [0, 0, 0], layers = Array.from({ length: NL }, (_, L) => { const vr = L < LEAN_CELLS ? null : LEAN_VAR[L - LEAN_CELLS], c = vr ? vr[1] : L, cz = codes[(ncell + c) * 4 + 2] || 0, cut = !vr && !!cutA && LEAN_CUT.has(c); return { kind: vr ? KIND[vr[0]] : 0, c, cz, cut, rooms: !!RK && cz <= 1.5 && !cut }; });
    const K = leanAtlasK({ src, w, codes, ncell, cutA, nrm: RK ? nrm : null, n: N, sizes, layers, cells: LEAN_CELLS, s2l: S2L, l2s: L2S, cp: CP, pd: PD, rs: (CP - 2 * PD) / N, k: { bandV: LEAN_BAND_V, relief: LEAN_RELIEF, winT: LEAN_WIN_T, rim0: LEAN_RIM0, rim0g: LEAN_RIM0G, rimMin: LEAN_RIM_MIN, edgeA: LEAN_EDGE_A, far: LEAN_ROOM.far } }, (l, M, bl, ar) => {
      const NN = N * N, win = new Uint8Array(NN); for (let p = 0; p < NN; p++) win[p] = M[p] > 0.01 ? 1 : 0; const at = windowsOf(win, N, Math.ceil(4 * N / LEAN_N), l.c), shop = l.cz > 0.5;
      for (let p = 0; p < NN; p++) { const q = win[p] && at(p); if (!q) continue; room(q[0], q[1], q[2], shop, rc); for (let j = 0; j < 3; j++) { bl[p * 3 + j] = rc[j]; ar[p * 4 + j] = enc(rc[j]); } } });
    if (K) return { ...K, n: N, levels: NLV };
  }
  const arr = new Uint8Array(N * N * NL * 4), lc = new Float32Array(LEAN_CELLS * 2 * 4);
  const mips = sizes.map((s) => new Uint8Array(s * s * NL * 4));
  const NN = N * N, bl = new Float32Array(NN * 3), wl = new Float32Array(NN * 3), M = new Float32Array(NN), T = new Float32Array(NN), A = new Float32Array(NN), lin = [0, 0, 0];
  const CP = w / 8, PD = Math.round(CP / 16), RS = (CP - 2 * PD) / N;
  const shade = (a, i) => { const nx = (a[i] - 128) / 127, ny = (a[i + 1] - 128) / 127, nz = Math.max(0.3, (a[i + 2] - 128) / 127); return Math.max(0.35, 1 + RK.k * (RK.up * ny - RK.left * nx) / nz); }; /* (a texel's relief light: its normal's tilt toward the light over its z, 1 on a flat texel) */ /* (the cell, its gutter, source texels a layer texel: src/buildings.js COLS, PAD) */
  const F0 = new Int32Array(N + 1); for (let x = 0; x <= N; x++) F0[x] = Math.floor(x * RS + 1e-6);
  const avgAt = (xa, ya, x, ys) => { /* (the source texels under layer texel (x, ys) of the cell at (xa, ya): lin, and its alpha and the cut-out alpha) */
    const xb = Math.max(F0[x] + 1, F0[x + 1]), yb = Math.max(F0[ys] + 1, F0[ys + 1]); let n = 0, al = 0, ca = 0, sf = 0; lin[0] = lin[1] = lin[2] = 0;
    for (let yy = F0[ys]; yy < yb; yy++) for (let xx = F0[x]; xx < xb; xx++) { const i = ((ya + yy) * w + xa + xx) * 4; for (let j = 0; j < 3; j++) lin[j] += S2L[src[i + j]]; al += src[i + 3]; if (cutA) ca += cutA[i + 3]; if (RK) sf += shade(nrm, i); n++; }
    if (n > 1) { for (let j = 0; j < 3; j++) lin[j] /= n; al = Math.round(al / n); ca /= n; }
    if (RK) { const f = sf / n; for (let j = 0; j < 3; j++) lin[j] = Math.min(1, lin[j] * f); }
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
    if (RK && !selfLit && !glass && !cut) { /* (above Low: the rooms behind the windows, LEAN_ROOM) */
      const win = new Uint8Array(NN); let any = 0; for (let p = 0; p < NN; p++) { win[p] = M[p] > 0.01 ? 1 : 0; any |= win[p]; }
      if (any) { const at = windowsOf(win, N, Math.ceil(4 * N / LEAN_N), c), shop = cz > 0.5 && cz < 1.5, rc = [0, 0, 0];
        for (let p = 0; p < NN; p++) { const w = win[p] && at(p); if (!w) continue; room(w[0], w[1], w[2], shop, rc); const o = (L * NN + p) * 4; for (let j = 0; j < 3; j++) { bl[p * 3 + j] = rc[j]; arr[o + j] = enc(rc[j]); } } }
    }
    if (!selfLit && !cut) { /* (level 0: the pane's rim, or a room's dark edge, LEAN_RIM0 texels wide; never on a mullion) */
      const cls = new Uint8Array(NN), win = new Uint8Array(NN); for (let p = 0; p < NN; p++) { win[p] = M[p] > 0.01 ? 1 : 0; cls[p] = glass ? (M[p] > 0.5 ? 1 : 0) : 1 - win[p]; }
      for (const p of rim(cls, N, glass ? LEAN_RIM0G : LEAN_RIM0)) { if (!glass && bar(win, N, p, 3)) continue; const o = (L * NN + p) * 4; arr[o] = arr[o + 1] = arr[o + 2] = enc(0.015); arr[o + 3] = glass ? 128 : LEAN_EDGE_A; }
    }
    sizes.forEach((s, li) => {
      const out = mips[li], last = li === sizes.length - 1, f = N / s, cls = new Uint8Array(s * s), rf = RK ? LEAN_ROOM.far[Math.min(li, LEAN_ROOM.far.length - 1)] : 1;
      for (let Y = 0; Y < s; Y++) for (let X = 0; X < s; X++) {
        const ya = Math.floor(Y * f), yb = Math.floor((Y + 1) * f), xa = Math.floor(X * f), xb = Math.floor((X + 1) * f);
        let cn = 0, sm = 0, st = 0, sw = 0, sa = 0, nw = 0; const b = [0, 0, 0], ww = [0, 0, 0], bw = [0, 0, 0];
        for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
          const p = y * N + x, m = M[p]; cn++; sm += m; sa += A[p];
          if (m <= 0.01) { st += T[p]; sw++; for (let j = 0; j < 3; j++) ww[j] += wl[p * 3 + j]; }
                    if (m <= 0.01) for (let j = 0; j < 3; j++) b[j] += bl[p * 3 + j]; else for (let j = 0; j < 3; j++) bw[j] += bl[p * 3 + j]; /* (the walls' and the windows' sums apart) */
          if (RK && m > 0.01) nw++; /* (above Low: the rooms' texels, LEAN_ROOM) */
        }
        const o = ((L * s + Y) * s + X) * 4, W = sm / cn, wk = RK && !glass && !selfLit ? rf : 1; for (let j = 0; j < 3; j++) { bw[j] *= wk; b[j] += bw[j]; } /* (above Low: a room's texel by the level, LEAN_ROOM far) */
        if (last || selfLit || cut) { for (let j = 0; j < 3; j++) out[o + j] = enc(b[j] / cn); out[o + 3] = Math.round(255 * sa / cn); continue; }
        if (W >= (glass ? 0.5 : LEAN_WIN_T) || !sw) { const l = glass ? 0.09 : 0.015; if (nw && !glass) for (let j = 0; j < 3; j++) out[o + j] = enc(bw[j] / nw); else out[o] = out[o + 1] = out[o + 2] = enc(l); out[o + 3] = 0; cls[Y * s + X] = 1; }
        else { for (let j = 0; j < 3; j++) out[o + j] = enc(ww[j] / sw); out[o + 3] = 128 + Math.round(127 * (st / sw)); }
      }
      if (!selfLit && !cut && !last && s >= LEAN_RIM_MIN) for (const p of rim(glass ? cls : cls.map((x) => 1 - x), s, 1)) { if (!glass && bar(cls, s, p, 2)) continue; const o = (L * s * s + p) * 4; out[o] = out[o + 1] = out[o + 2] = enc(0.015); out[o + 3] = glass ? 128 : LEAN_EDGE_A; }
    });
  }
  return { arr, lc, mips: sizes.map((s, i) => ({ size: s, data: mips[i] })), n: N, levels: NLV };
}

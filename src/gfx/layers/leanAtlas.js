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
/* (and above Low the relief Classic's full program lights through its normal atlas (tools/bake/walls/paint.js: the frames, sills,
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
   curtains by its place. The painting: kern/atlas.cpp rooms. */
export const ROOM_FAR = [1, 0.55, 0.25, 0.1, 0.05];
/* (the rooms' share in each mip level from the first (level 1: x 1, then x 0.55 ...; past the list its last): Classic's room
   fades to its far blend, the facade's average with a tenth of the day's light in the windows, as the bays get small; without
   it a tower's windows went the wall's colour from the air) */
const s2l = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)), l2s = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
/* sRGB byte -> linear and back, as tables (the bake runs over 800 k texels) */
const S2L = Float64Array.from({ length: 256 }, (_, i) => s2l(i / 255));
const L2S = Uint8Array.from({ length: 4096 }, (_, i) => Math.round(255 * l2s(i / 4095)));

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
/* the detail layers' sub-textures (src/facades.js LEAN_VAR) as factors on a texel's linear colour at (u, v) in [0, 1) of the
   layer, as Classic's composed path shades them (src/buildings.js building material: the mouldings' profiles through the normal) */
export const LEAN_BAND_V = 0.15; /* (a band piece's v runs 0..1 over the band: its code's texels are read over this share of a floor, about a band's height) */
export function leanAtlas(src, w, codes, ncell = LEAN_CELLS, cutA = null, nrm = null) {
  const { n: N, levels: NLV } = leanSize(w), NL = LEAN_LAYERS;
  const sizes = [], CP = w / 8, PD = Math.round(CP / 16), RK = nrm && CP !== 128, KIND = { band: 1, corn: 2, awn: 3 }; for (let l = 1; l < NLV; l++) sizes.push(N >> l); /* (RK: the relief's light and the rooms: above Low only; CP, PD: the cell, its gutter: src/buildings.js COLS, PAD) */
  const layers = Array.from({ length: NL }, (_, L) => { const vr = L < LEAN_CELLS ? null : LEAN_VAR[L - LEAN_CELLS], c = vr ? vr[1] : L, cz = codes[(ncell + c) * 4 + 2] || 0, cut = !vr && !!cutA && LEAN_CUT.has(c); return { kind: vr ? KIND[vr[0]] : 0, c, cut, rooms: !RK || cz > 1.5 || cut ? 0 : cz > 0.5 ? 2 : 1 }; });
  return { ...leanAtlasK({ src, w, codes, ncell, cutA, nrm: RK ? nrm : null, n: N, sizes, layers, cells: LEAN_CELLS, s2l: S2L, l2s: L2S, cp: CP, pd: PD, rs: (CP - 2 * PD) / N, k: { bandV: LEAN_BAND_V, relief: LEAN_RELIEF, winT: LEAN_WIN_T, rim0: LEAN_RIM0, rim0g: LEAN_RIM0G, rimMin: LEAN_RIM_MIN, edgeA: LEAN_EDGE_A, far: ROOM_FAR } }), n: N, levels: NLV };
}

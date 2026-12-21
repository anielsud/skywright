// The city's buildings in New mode (#642 P2, P2b): the draw side of realCity.js (and farCity.js) for the render core.
// realCity.js (the build side: the city worker's arrays, the tall groups' merging, height levels and far copies, the low
// tiles' streaming, the far skyline's blocks, the roof furniture, CPU occlusion) and farCity.js (the far city's boxes
// and relief) fill plain records (src/cityDraw.js) instead of three meshes; this layer hands them to the core:
//   meshes     one per record geo, laid out per kind (cityDraw.js LAYOUT) as its material's slots:
//                city  a tall group's vertices with its room for the far copies, or a low tile's cell (building_low.mat):
//                      POSITION i16x4 (the writer's int16 xyz, PQ a metre, the scale in the transform, w = 1 padded here),
//                      TANGENTS i8x4 n (the int8 normal as Filament's tangent-frame quaternion, shortest arc from +Z, Q 127),
//                      UV0 f16x2 (as it is), CUSTOM0 u8x4 n (colour, a = 255 padded), CUSTOM1 u8x4 (atl), CUSTOM2 u8x4 (dmg in x,
//                      a tall group's stack rank in y: realCity.js stackRanks)
//                sky   a far skyline block (skyline.js skyMerge): the same (realCity.js skyMesh: int16 about the block's middle)
//                far   a far city mesh (far_city_low.mat): POSITION i16x4 (Q = 8 a metre), CUSTOM0 / CUSTOM1 u8x4 n (wall,
//                      roof colour, padded)
//                unit  a roof furniture unit shape, near and far (a tank's) end to end (building_low_f): POSITION f32x3,
//                      TANGENTS, UV0 f32x2, CUSTOM0 u8x4 (fv), CUSTOM1 f32x2 (fe), CUSTOM2 u8x4 zeros
//              uploaded in vertex-aligned byte ranges within a byte budget a frame (a 10 MB skyline block over several
//              frames, as Classic's skyUpload slices it); a geo's drawables made once all of it is in; the build side's
//              arrays dropped as each buffer is sent (as Classic's onUpload does) unless kept (a tall group's, till its far
//              copies are made, farFree: geo.free; the dmg bytes of a tall group and a skyline block: kept, as Classic)
//   ranges     what the build side writes into a geo after that: element ranges (the far copies' vertices, farPut; damage
//              flags, destruction.js setFlag) and puts (index runs written whole: a far cell's, a far set's, a skyline
//              block's draw index) go as in-place MESH_DATA byte ranges, converted the same way
//   per frame  each drawable's visibility (the build side's choice, its occlusion, its sub-layer shown (SUBS), the towns'
//              group) and draw range (the
//              height levels, a far cell's facing sectors, a far city mesh's classes, a tank's level), only when changed;
//              the window values as parameters of the material instances, when changed (fog, sun, sky light, exposure,
//              lean sky: the core's global slots, frameGlobals.js). Only the records that changed are looked at
//              (CoreCity.dirty, geo.users; every record when a switch they share changes: update); the levels by
//              distance that change them are the core's (realCity.js levelsCore, gfx/core/citylod.inl)
//   per frame, in the core: the frustum test against each drawable's own box (Filament culls only by the mesh's box) and
//              the near-first priority (NEAR_FIRST), from the box sent once (DRAW_BOX, again when it changes); the
//              occlusion culling (realCity.js occlude and occlusion.js in Classic; gfx/core/occlusion.inl here): each
//              record's occluders (OCC_BOXES) and bounds (OCC_DRAW, occlusion.js worldBounds) sent once it is made, its
//              build-side visibility for its occluders (OCC_LIVE) and the damaged buildings (OCC_DEAD) when they change,
//              the switch (below OCC.h m over the ground) and settings (OCC_CONFIG) when they change
// Materials: building_low (Low's lean solid walls, no discard) and its cut-out twin building_low_dd (alpha test, tData,
// damage carving) for a geo with cut-out cells or damage, as Classic's useSolid; the roof furniture's instanced twins
// building_low_f / building_low_fdd (an instance table each, so a material instance each); far_city_low.
// The lean facade (#642 facade lean adopt; gfx/materials/facade_lean.mat, CONVENTIONS.md "Adopted"): an undamaged solid geo's
// plain half (the wall cut's pieces, roofs: code < 64) draws with facade_lean, its composed half (the cut's ground-floor pieces)
// with facade_lean_gf, day and night, one output each; an undamaged geo with cut-out cells its plain half with facade_lean_cut;
// their atlas the layer's own pass over the packed atlas (leanAtlas.js, again when it repaints). A damaged geo draws both
// halves with building_low_dd. What follows (the day / night swap, building_low_pl* / building_low*) is FACADE.old: the
// programs before, on the same triangles (src/gfxDiag.js 'B / C today's programs'; the tablet times the two):
// The cheapest output that is exact (#642 facade adopt; the tablet's facade bench: a dormant block costs 6-9 ms a screen
// though no pixel takes it), chosen per drawable every frame (FACADE.old):
//   by day       (uDark <= 0.08: every night term is 0) the _day outputs, swapped for the full ones past DAY_OFF and back
//                below DAY_ON (hysteresis: dusk doesn't flap); every output in OUTPUTS below, warm-drawn at the
//                loading screen (the warm-up, src/gfx/LAYERS.md), so a swap never compiles
//   plain codes  (atl.x < 64 at all three corners) building_low_pl(_day): no composed-facade path. Each record's index
//                runs are reordered as they are sent, plain triangles first, each kind in its own order (split), so
//                any range of the build side's list is one range of each kind (mapRange); a record is two drawables,
//                its composed half (d.id) and its plain half (d.tw), with the same box, occlusion bounds and priority
//   cut-out      building_low_dd_nc(_day) (no damage carving) until a vertex of the geo carries a damage slot
//                (1..254 in its dmg byte, seen as it is sent: geo.dmgd), then building_low_dd. Both halves of a cut
//                geo draw with the cut output
// The roof furniture (building_low_f / fdd) and the far city (no night terms) keep their programs.
// Near split (#642 near split, NEAR_SPLIT): a tall group's cell is one drawable ~500 m across whose triangles draw far
// before near, 0.4-1.1 of the screen's facade shaded then covered with the camera in it. Its buildings are in pieces
// (realCity.js NEAR_PIECES: the cell cut k x k, a piece's buildings together in its list, cell.parts); each half of the
// record sends the pieces' index ranges (as sent: through the facade split, mapRange) with their boxes once
// (DRAW_PARTS, again when the geo's split changes), and the core draws them on their own, ranked by box, while the
// camera is within NEAR_SPLIT.d m of the cell (gfx/core/drawbox.inl).
// Sub-layers (parity.py names; each a layer of its own here so it can be shown alone): world.towns.city (the near
// cells, the tall groups' own far level, the low tiles), world.towns.city.far (far cells and far sets),
// world.towns.city.sky (the far skyline's blocks), world.towns.city.furn (roof furniture), farCity (the far city).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { BLD_U, FAC_UTEX, codeTable, DMG, DMG_SLOTS, DMG_HOLES } from '../../buildings.js';
import { NCELL, NFAC } from '../../facades.js';
import { LOW_ANISO } from '../../aniso.js';
import { FAR_ON } from '../../farCity.js';
import { SAMPLER } from '../gfx.js';
import { OCC, FAR_WALLS } from '../../cityBuild.js';
import { worldBounds } from '../../occlusion.js';
import { leanAtlas, leanSize, LEAN_CELLS, LEAN_LAYERS } from './leanAtlas.js';
import { runs, boxTo, CULL2 } from './pieces.js';
import { castersOf, shadowCfg } from '../quality.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.towns.city': [{ output: 'building_low_f', needs: ['city'] }, { output: 'building_low_fdd', needs: ['city'] }, { output: 'far_city_low', needs: ['city'], tiers: ['low'] }, { output: 'far_city_low_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_p', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_gf', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_fu', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_fu_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean_cut', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean_p_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean_gf_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean_cut_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'building_low', needs: ['city', 'bnotday'] }, { output: 'building_low_day', needs: ['city', 'bday'] }, { output: 'building_low_pl', needs: ['city', 'bnight'] }, { output: 'building_low_pl_day', needs: ['city', 'bday'] }, { output: 'building_low_pl_dk', needs: ['city', 'bdark'] }, { output: 'building_low_dd_nc', warm: false }, { output: 'building_low_dd_nc_day', warm: false }, { output: 'building_low_dd', needs: ['city'] }, { output: 'facade_lean_sheen', warm: false }, { output: 'facade_lean_sheen_r', warm: false }],
};

export const ID = 'world.towns.city';
// each kind of drawable: its sub-layer (shown alone by parity.py); every drawable on BITS.world | BITS.city (the layer's
// own stats count by kind)
export const SUBS = { far: 'world.towns.city.far', sky: 'world.towns.city.sky', furn: 'world.towns.city.furn', farcity: 'farCity' };
const KIND = { group: [ID], cell: [ID], low: [ID], far: [SUBS.far], fa: [SUBS.far], sky: [SUBS.sky], furn: [SUBS.furn], farcity: [SUBS.farcity] };
const UPLOAD = 6 << 20; // (bytes of mesh data a frame at most, at least a vertex)
const HELD = { city: null, gfx: null }; // (the city whose meshes are in the core)
const SUB_CTX = {}; // (the sub-layers' contexts: shown or not)
const OCC_KINDS = new Set(['group', 'fa', 'cell', 'far', 'low', 'furn']); /* (what realCity.js occlude tests: the tall groups' own far level, far sets, cells, far cells, the low tiles' cells, roof furniture) */

// the quaternion of the shortest arc from +Z to n (xyz, int8 or float): Filament's TANGENTS, i16x4 normalized (or i8x4: out
// an Int8Array, Q 127)
export function quats(N, first, n, out, Q = out.BYTES_PER_ELEMENT === 1 ? 127 : 32767) {
  for (let v = 0; v < n; v++) {
    const i = (first + v) * 3; let x = N[i], y = N[i + 1], z = N[i + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const o = v * 4;
    if (z < -0.99999) { out[o] = Q; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0; continue; }
    const s = Math.sqrt(2 + 2 * z); out[o] = Math.round((-y / s) * Q); out[o + 1] = Math.round((x / s) * Q); out[o + 2] = 0; out[o + 3] = Math.round(((1 + z) / s) * Q);
  }
  return out;
}
// conversions of an attribute's vertices first .. first + n - 1 (a: its array) to a buffer's bytes
const pad16 = (a, first, n) => { const o = new Int16Array(n * 4); for (let v = 0; v < n; v++) { const i = (first + v) * 3; o[v * 4] = a[i]; o[v * 4 + 1] = a[i + 1]; o[v * 4 + 2] = a[i + 2]; o[v * 4 + 3] = 1; } return o; };
const pad8 = (a, first, n) => { const o = new Uint8Array(n * 4); for (let v = 0; v < n; v++) { const i = (first + v) * 3; o[v * 4] = a[i]; o[v * 4 + 1] = a[i + 1]; o[v * 4 + 2] = a[i + 2]; o[v * 4 + 3] = 255; } return o; };
/* the colour with New's wall cut's shade and flood byte in w (cityBuild.js MeshW.cutWall: sh, kept beside the colour as its side
   array; facade_lean.mat CUSTOM0; none: 255) */
const padSh = (a, first, n, sh, r0 = first) => { const o = pad8(a, first, n); if (sh) for (let v = 0; v < n; v++) o[v * 4 + 3] = sh[r0 + v] ?? 255; return o; };
const wide8 = (a, first, n) => { const o = new Uint8Array(n * 4); for (let v = 0; v < n; v++) o[v * 4] = a[first + v]; return o; };
// the dmg byte in x, the vertex's stack rank in y (realCity.js stackRanks: rk, from vertex r0; none: 0)
const dmgRank = (a, first, n, rk, r0 = first) => { const o = wide8(a, first, n); if (rk) for (let v = 0; v < n; v++) o[v * 4 + 1] = rk[r0 + v] || 0; return o; };
const asIs = (k) => (a, first, n) => a.subarray(first * k, (first + n) * k);
const tan = (a, first, n) => quats(a, first, n, new Int16Array(n * 4));
const tan8 = (a, first, n) => quats(a, first, n, new Int8Array(n * 4)); /* (#642 facade lean finish: the city's normals are int8 as written, cityBuild.js MeshW: 4 bytes a vertex, not 8) */
const zero4 = (a, first, n) => new Uint8Array(n * 4);
// per geo layout (cityDraw.js LAYOUT): its buffers, each { name: the build side's attribute (null: made here), slot,
// type, normalized, stride, conv }
const B = (name, slot, type, stride, conv, normalized = false) => ({ name, slot, type, stride, conv, normalized });
export const CITY = [B('position', 'position', 'i16x4', 8, pad16), B('normal', 'tangents', 'i8x4', 4, tan8, true), B('uv', 'uv0', 'f16x2', 4, asIs(2)),
  B('color', 'custom0', 'u8x4', 4, padSh, true), B('atl', 'custom1', 'u8x4', 4, asIs(4)), B('dmg', 'custom2', 'u8x4', 4, dmgRank)];
const SKY = CITY; /* (#642 facade lean finish: a skyline block's positions int16 as a tall group's, realCity.js skyMesh) */
const LAYOUTS = {
  city: CITY,
  sky: SKY,
  far: [B('position', 'position', 'i16x4', 8, pad16), B('color', 'custom0', 'u8x4', 4, pad8, true), B('roof', 'custom1', 'u8x4', 4, pad8, true)],
  unit: [B('position', 'position', 'f32x3', 12, asIs(3)), B('normal', 'tangents', 'i16x4', 8, tan, true), B('uv', 'uv0', 'f32x2', 8, asIs(2)),
    B('fv', 'custom0', 'u8x4', 4, asIs(4)), B('fe', 'custom1', 'f32x2', 8, asIs(2)), B(null, 'custom2', 'u8x4', 4, zero4)],
};
/* (#642 cull2) facade_lean* require uv1 only to carry an interpolant their vertex stage writes (material.uv1): the city's
   meshes declare uv1 over uv0's own bytes (the same buffer, no memory), so Filament's 'missing required attributes' check
   passes on every drawable made or swapped to them (it was formatted ~13,000 times at load and ~40 a second in flight:
   3.6% of the core's frame, #707's profile). Nothing reads that input: the vertex stage writes uv1 before any use */
const UV1_ALIAS = { city: 'uv', sky: 'uv' };
export const ATTRS = Object.fromEntries(Object.entries(LAYOUTS).map(([k, L]) => { const A = L.map((b, i) => ({ slot: b.slot, type: b.type, normalized: b.normalized, buffer: i, offset: 0, stride: b.stride }));
  const u = UV1_ALIAS[k] ? L.findIndex((b) => b.name === UV1_ALIAS[k]) : -1; if (u >= 0) A.push({ ...A[u], slot: 'uv1' }); return [k, A]; }));
const SPLIT = new Set(['city', 'sky']); /* (the layouts drawn by building_low: their records split plain / composed) */
const layOf = (geo) => geo.layout; /* (its vertex layout: LAYOUTS) */

/* ---- the facade outputs (#642 facade adopt: the header) ---- */
export const FACADE = { DAY_OFF: 0.06, DAY_ON: 0.03, DARK_ON: 0.97, DARK_OFF: 0.94, PLAIN: 64, comp: false, old: false }; /* (uDark past DAY_OFF: the full outputs; below DAY_ON: the day's again. Both under 0.08, where _day stops being exact. Past DARK_ON the plain walls' full-dark output (_pl_dk), back under DARK_OFF: both over 0.93, where _dk stops being exact. comp: a diagnostic (src/gfxDiag.js 'cut, composed program'): the plain halves drawn with the composed outputs, the same triangles and picture through the old program) */
const OUT = { c: ['building_low', 'building_low_day', 'building_low'], p: ['building_low_pl', 'building_low_pl_day', 'building_low_pl_dk'], k: ['building_low_dd_nc', 'building_low_dd_nc_day', 'building_low_dd_nc'], d: ['building_low_dd', 'building_low_dd', 'building_low_dd'] }; /* (each kind's outputs by phase: 0 night, 1 day, 2 full dark) */
/* (#642 facade lean adopt) an undamaged solid geo: its plain half (every plain-coded triangle: the wall cut's pieces, roofs) with
   facade_lean, its composed half (the cut's ground-floor pieces) with facade_lean_gf, day and night alike. FACADE.old (a
   diagnostic, src/gfxDiag.js 'B / C today's programs'): the same triangles with the programs before (OUT c / p by phase) */
const LEAN = { l: 'facade_lean', g: 'facade_lean_gf', k: 'facade_lean_cut', p: 'facade_lean_p', f: 'facade_lean_fu' }; /* (f: #642 lod-far, a far cell's far list's composed half: its cut walls' quads, src/cityBuild.js FAR_WALLS) */ /* (k: an undamaged geo with cut-out cells, its plain half; its composed half with g) */
/* (#642 cull2) a split geo's plain half (every code < 64) with facade_lean_p: facade_lean without the composed-code path in
   its vertex stage (660 -> 563 SPIR-V instructions (at #711), 4 -> 2 texel fetches a vertex), the same picture; a far group's own
   levels whole keep facade_lean. Loaded (warm.json, OUTPUTS) before facade_lean_gf: a record's two halves share a ranked
   slot, where Filament orders them by material, its id the creation order: the plain half (the walls) first, as before
   (made after, it drew the ground floors first: +1.5% fragments a pixel at A) */
export const LEAN_PLAIN = { on: CULL2.on };
/* (#642 Medium content) the buildings' relief above Low (realCity.js relPutCore: relief.js's cornices, parapets, storefronts,
   sign boards, belt courses, its fire escapes), a run-time switch: off, its records hidden (the build side keeps making them by
   distance, so switching it on again shows them at once) */
export const RELIEF = { on: true };
/* (#642 Medium content, a diagnostic: not adopted) the plain halves drawn with facade_lean_sheen (the coated glass's sheen by its
   reflected ray, gfx/materials/facade_lean.mat LEAN_SHEEN) instead of facade_lean_p: loaded the first time it is switched on
   (never at Low unless asked), not warmed */
export const SHEEN = { on: false };
const pop = (x) => { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
const isP = (P, i) => (P[i >>> 5] >>> (i & 31)) & 1;
/* the plain bit of vertices v0 .. v0 + n - 1 from their atl bytes as sent (u8x4: x the code) */
function plainBits(geo, b, v0, n) {
  const P = (geo.plain ||= new Uint32Array((geo.n + 31) >>> 5));
  for (let v = 0; v < n; v++) { const i = v0 + v, m = 1 << (i & 31); if (b[v * 4] < FACADE.PLAIN) P[i >>> 5] |= m; else P[i >>> 5] &= ~m; }
}
/* a damage slot among the dmg bytes as sent (u8x4: x the byte; 0 intact, 255 hidden): the geo needs the carving twin */
function dmgSeen(geo, b, n) { if (!geo.dmgd) for (let v = 0; v < n; v++) { const x = b[v * 4]; if (x > 0 && x < 255) { geo.dmgd = true; return; } } }
/* a run I of the geo's index list (at index a): its triangles reordered, the plain ones (all three corners plain) first,
   each kind in its own order. The run's record: a, n, np (plain indices), and per triangle its kind (bits) with the
   count before every 32 (cum), so a range of the run maps to one range of each kind (mapRange) */
function split(geo, I, a) {
  const P = geo.plain, nt = (I.length / 3) | 0, seg = { a, n: I.length, np: 0, bits: null, cum: null };
  if (!P || !nt) return { seg, out: I };
  const W = (nt + 31) >>> 5, bits = new Uint32Array(W); let np = 0;
  for (let t = 0; t < nt; t++) { const q = t * 3; if (isP(P, I[q]) & isP(P, I[q + 1]) & isP(P, I[q + 2])) { bits[t >>> 5] |= 1 << (t & 31); np++; } }
  seg.np = np * 3;
  if (np === 0 || np === nt) return { seg, out: I }; /* (one kind: as it is) */
  const out = new I.constructor(I.length); let p = 0, c = np * 3;
  for (let t = 0; t < nt; t++) { const q = t * 3, o = (bits[t >>> 5] >>> (t & 31)) & 1 ? (p += 3) - 3 : (c += 3) - 3; out[o] = I[q]; out[o + 1] = I[q + 1]; out[o + 2] = I[q + 2]; }
  for (let q = nt * 3; q < I.length; q++) out[q] = I[q];
  const cum = new Uint32Array(W + 1); for (let w = 0; w < W; w++) cum[w + 1] = cum[w] + pop(bits[w]);
  seg.bits = bits; seg.cum = cum;
  return { seg, out };
}
/* a run sent: the runs it overlaps are gone (written over) */
function addSeg(geo, seg) { if (!seg.n) return; const L = (geo.segs ||= []), e = seg.a + seg.n; geo.segs = L.filter((s) => s.a + s.n <= seg.a || s.a >= e); geo.segs.push(seg); geo.segVer = (geo.segVer || 0) + 1; }
/* the whole index list as first sent: split by the build side's runs (geo.runs: where each record's part starts, a tall
   group's: its own levels, then each cell's), else one run */
function splitAll(geo, I) {
  if (!geo.plain || !SPLIT.has(geo.layout)) return I;
  const R = geo.runs || [0]; let out = I;
  for (let i = 0; i < R.length; i++) {
    const a = R[i], b = i + 1 < R.length ? R[i + 1] : I.length; if (b <= a) continue;
    if (geo.farRun != null && a >= geo.farRun) { addSeg(geo, { a, n: b - a, np: 0, bits: null, cum: null }); continue; } /* (#642 lod-far: the far lists not split: one half, all of it drawn by facade_lean_fu, which takes either kind of code) */
    const r = split(geo, I.subarray(a, b), a); addSeg(geo, r.seg);
    if (r.seg.bits) { if (out === I) out = I.slice(); out.set(r.out, a); }
  }
  return out;
}
const rankP = (s, t) => (s.bits ? s.cum[t >>> 5] + pop(s.bits[t >>> 5] & ((1 << (t & 31)) - 1)) : s.np ? t : 0);
/* the build side's range [A, A + N) of the geo's list (absolute) as the plain and the composed range of the list as sent:
   [ps, pn, cs, cn]. A range outside every run (none should be: S.split.miss) is drawn as it is, composed; one past its
   run's end is cut at it (S.split.clamp: a run written over before the build side's range follows it, one frame) */
export function mapRange(ctx, geo, A, N, out) {
  const L = geo.segs;
  if (!L) { out[0] = A; out[1] = 0; out[2] = A; out[3] = N; return out; }
  let s = null; for (const x of L) if (x.a <= A && A < x.a + x.n) { s = x; break; }
  if (!s || (A - s.a) % 3) { ctx.stats.split.miss++; out[0] = A; out[1] = 0; out[2] = A; out[3] = N; return out; }
  let E = A + N; if (E > s.a + s.n) { ctx.stats.split.clamp++; E = s.a + s.n; }
  const t0 = (A - s.a) / 3, t1 = Math.floor((E - s.a) / 3), p0 = rankP(s, t0), p1 = rankP(s, t1);
  out[0] = s.a + 3 * p0; out[1] = 3 * (p1 - p0); out[2] = s.a + s.np + 3 * (t0 - p0); out[3] = 3 * (t1 - p1 - (t0 - p0));
  return out;
}

// the values building_low still takes per material instance: its colours and the window lights (buildings.js BLD_U,
// updateBuildingLights), as three's uniforms carry them in Classic. The frame-wide fog, sun, sky light, exposure and
// lean-sky values are the core's global slots (frameGlobals.js; building_low.mat and far_city_low.mat are SG_GLOBALS 1)
export function instanceParams(emissiveK, alphaTest) {
  return {
    diffuse: ['float3', [1, 1, 1]], emissive: ['float3', [emissiveK, emissiveK, emissiveK]],
    bld: ['float4', [BLD_U.uDay.value, BLD_U.uDark.value, alphaTest, 1]],
    uLit: ['float4', BLD_U.uLit.value.toArray()], uProf: ['float4', BLD_U.uProf.value.toArray()],
  };
}
// facade_lean's (#642 facade lean adopt; facade_lean.mat lean): uDay, uDark, the night factor (emissive), the street-lamp glow on the
// walls' feet (uProf.x * 0.1 * its fade * the night factor), the window lights
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function leanParams(nk) {
  const uDark = BLD_U.uDark.value, P = BLD_U.uProf.value;
  return { lean: ['float4', [BLD_U.uDay.value, uDark, nk, P.x * 0.1 * smooth(0.3, 0.6, uDark) * nk]], uLit: ['float4', BLD_U.uLit.value.toArray()], uProf: ['float4', P.toArray()] };
}
/* the lean atlas baked from the packed atlas (leanAtlas.js) into the layer's array and lcodes */
export function leanBake(ctx, A) {
  const g = ctx.gfx, p = A.packTex.image, t0 = performance.now(), { arr, lc, mips, n } = leanAtlas(p.data, p.width, codeTable(), NCELL, canvasRows(A.map.image), p.width / 8 === 128 ? null : canvasRows(A.nrm.image));
  g.textureData(ctx.tLean, arr, { width: n, height: n, depth: LEAN_LAYERS }); g.textureData(ctx.tLc, lc, { width: LEAN_CELLS, height: 2 });
  mips.forEach((m, i) => g.textureData(ctx.tLean, m.data, { level: i + 1, width: m.size, height: m.size, depth: LEAN_LAYERS })); /* (its own mips, leanAtlas.js: the windows' contrast kept) */
  ctx.leanMs = (ctx.leanMs || 0) + performance.now() - t0; ctx.leanN = (ctx.leanN || 0) + 1;
}
/* (#642 Medium content) the suffix of the lean outputs a tier draws: above Low the _r ones (gfx/materials/facade_lean.mat
   LEAN_ROOMS: a lit room shows the room baked into its window, leanAtlas.js LEAN_ROOM), at Low the bases */
export const leanTier = (q) => (q && q !== 'low' ? '_r' : '');
/* the lean atlas's array texture at the atlas's tier size (leanAtlas.js leanSize: Low's 112, Medium's 168, High's and Ultra's 224) */
export function leanTexture(ctx, A) { const { n, levels } = leanSize(A.packTex.image.width); return ctx.texture({ width: n, height: n, layers: LEAN_LAYERS, format: 'srgba8', levels }); }
// a parameter sent only when its value changed (seen: the instance's last values, by name)
export function setChanged(g, mi, seen, P) {
  let n = 0; for (const k in P) { const [type, v] = P[k], o = seen[k]; if (o && o.length === v.length && o.every((x, i) => x === v[i])) continue; g.setParam(mi, k, type, v); seen[k] = v; n++; }
  return n;
}

// a canvas's pixels as three uploads a CanvasTexture (flipY: the bottom row first)
export function canvasRows(cv) {
  const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 4), row = w * 4;
  for (let y = 0; y < h; y++) out.set(d.subarray(y * row, (y + 1) * row), (h - 1 - y) * row);
  return out;
}
// the facade programs' words (FAC_UTEX, RGBA32UI 1 x NFAC) as building_low's float table: texel 0 the low halves, 1 the high
export function facHalves() {
  const U = FAC_UTEX.image.data, out = new Float32Array(NFAC * 2 * 4);
  for (let r = 0; r < NFAC; r++) for (let c = 0; c < 4; c++) { const w = U[r * 4 + c]; out[r * 8 + c] = w & 0xffff; out[r * 8 + 4 + c] = w >>> 16; }
  return out;
}


// the sub-layers: only their shown state (Layers.only / show); the main layer draws their records
for (const id of Object.values(SUBS)) registerLayer({ id, views: ['flight'], order: ORDER.world, bits: BITS.world, create(ctx) { SUB_CTX[id] = ctx; }, dispose(ctx) { if (SUB_CTX[id] === ctx) delete SUB_CTX[id]; } });
const shown = (id) => (id === ID ? null : SUB_CTX[id] ? SUB_CTX[id].on : true);

registerLayer({
  id: ID, views: ['flight'], order: ORDER.world, bits: BITS.world | BITS.city,
  async create(ctx) {
    const city = ctx.flight?.world?.towns?.city, R = city?.core; if (!R) return; // (no city, or Classic's: nothing to draw)
    // (the meshes outlive a flight while its World does: a next flight on the same World makes only its drawables again.
    // Another World's are destroyed here)
    if (HELD.city && HELD.city !== city) { for (const geo of HELD.city.core.geos) if (geo.id) HELD.gfx.destroyMesh(geo.id); HELD.city = null; }
    HELD.city = city; HELD.gfx = ctx.gfx;
    ctx.city = city; ctx.R = R;
    // two material instances, as Classic's twins (buildings.js useSolid): building_low (the solid walls: the packed atlas,
    // no discard) and building_low_dd (a geo with cut-out cells or damage: the colour atlas and tData, alpha test, damage);
    // the roof furniture's (an instance each, furnMi) and the far city's
    /* (and the facade outputs, FACADE: an instance each of the solid kinds c, p and the cut ones k, d; d's two the same) */
    const names = [...new Set(Object.values(OUT).flat())];
    const lr = leanTier(ctx.flight?.world?.qName); /* (#642 Medium content: above Low the outputs whose lit rooms show the baked rooms; #642 low sun: and the far lists' and the far city's, lit by the environment as the near walls are) */
    const [mFs, mFc, mFar, mLl, mLp, mLg, mLk, mLf, ...mO] = await Promise.all(['building_low_f', 'building_low_fdd', 'far_city_low' + lr, LEAN.l + lr, LEAN.p + lr, LEAN.g + lr, LEAN.k + lr, LEAN.f + lr, ...names].map((n) => ctx.material(n))), g = ctx.gfx, A = city.atlas;
    ctx.mFurn = [mFs, mFc];
    const byName = new Map(), MI = (ctx.MI = {});
    for (const [k, L] of Object.entries(OUT)) MI[k] = L.map((n) => { if (!byName.has(n)) byName.set(n, ctx.instance(mO[names.indexOf(n)])); return byName.get(n); });
    ctx.solidMis = [...new Set([...MI.c, ...MI.p])]; ctx.cutMis = [...new Set([...MI.k, ...MI.d])];
    MI.l = ctx.instance(mLl); MI.g = ctx.instance(mLg); MI.lk = ctx.instance(mLk); MI.lp = ctx.instance(mLp); MI.lf = ctx.instance(mLf); ctx.leanMis = [MI.l, MI.g, MI.lk, MI.lp, MI.lf];
    const mi = (ctx.mi = MI.c[0]), mc = (ctx.mc = MI.d[0]), mf = (ctx.mf = ctx.instance(mFar));
    const tex = (w, h, format, data, levels = 1) => { const id = ctx.texture({ width: w, height: h, format, levels }); g.textureData(id, data, { width: w, height: h }); return id; };
    const near = (ctx.near = SAMPLER.make({ min: 'nearest', mag: 'nearest' })), lvOf = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
    // solid: the packed atlas (colour + window/tint masks in alpha, buildings.js packAtlas: rows already bottom up as three
    // uploads a DataTexture), sRGB, mips, anisotropy 2 as LEAN_ANISO
    const pt = A.packTex, W = pt.image.width, H = pt.image.height;
    ctx.tMap = tex(W, H, 'srgba8', pt.image.data, lvOf(W, H)); g.generateMipmaps(ctx.tMap); ctx.mapVer = pt.version;
    ctx.aniso2 = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: 2 });
    for (const m of ctx.solidMis) g.setTexture(m, 'map', ctx.tMap, ctx.aniso2);
    // cut: the colour atlas (sRGB) and the data atlas (linear) as three uploads their canvases (flipped: rows bottom up),
    // mips, anisotropy 8 (buildingAtlas) capped at Low's LOW_ANISO, as three caps it in Classic (aniso.js: the cut walls drew at 8x
    // in New, up to 4x the texture lookups of Classic's at a slant; #642 pixel cost). (ctx.aniso8 keeps its name: the cut twins' sampler)
    ctx.tCol = tex(W, H, 'srgba8', canvasRows(A.map.image), lvOf(W, H)); ctx.tDat = tex(W, H, 'rgba8', canvasRows(A.data.image), lvOf(W, H));
    g.generateMipmaps(ctx.tCol); g.generateMipmaps(ctx.tDat); ctx.colVer = A.map.version; ctx.datVer = A.data.version;
    const aniso8 = (ctx.aniso8 = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: ctx.flight?.world?.qName === 'low' ? LOW_ANISO : 8 }));
    for (const m of ctx.cutMis) { g.setTexture(m, 'map', ctx.tCol, aniso8); g.setTexture(m, 'tData', ctx.tDat, aniso8); }
    ctx.tDmg = tex(1 + DMG_HOLES, DMG_SLOTS, 'rgba32f', DMG.data); ctx.dmgVer = DMG.tex.version; for (const m of ctx.cutMis) g.setTexture(m, 'tDmg', ctx.tDmg, near);
    ctx.tAvg = tex(NCELL, A.avg.image.height, 'rgba8', A.avg.image.data); ctx.avgVer = A.avg.version;
    ctx.tFac = tex(2, NFAC, 'rgba32f', facHalves()); ctx.facVer = FAC_UTEX.version;
    ctx.codes = tex(NCELL, 2, 'rgba32f', codeTable()); ctx.one = tex(1, 1, 'rgba32f', new Float32Array(4)); ctx.one8 = tex(1, 1, 'rgba8', new Uint8Array(4));
    /* the lean facade's own atlas pass (leanAtlas.js): the packed atlas baked per code into a 2D array + lcodes; again when it repaints */
    ctx.tLean = leanTexture(ctx, A); ctx.tLc = tex(LEAN_CELLS, 2, 'rgba32f', new Float32Array(LEAN_CELLS * 8));
    leanBake(ctx, A); ctx.leanVer = pt.version;
    ctx.sLean = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: 2 });
    for (const m of ctx.leanMis) { g.setTexture(m, 'atlasA', ctx.tLean, ctx.sLean); g.setTexture(m, 'atlas2', ctx.one8, near); g.setTexture(m, 'lcodes', ctx.tLc, near); g.setTexture(m, 'tFacU', ctx.tFac, near); }
    for (const m of [...ctx.solidMis, ...ctx.cutMis]) { g.setTexture(m, 'tAvg', ctx.tAvg, near); g.setTexture(m, 'tFacU', ctx.tFac, near); g.setTexture(m, 'codes', ctx.codes, near); g.setTexture(m, 'inst', ctx.one, near); g.setParam(m, 'mapTransform', 'mat3', [1, 0, 0, 0, 1, 0, 0, 0, 1]); }
    // (the samplers the solid variant doesn't read: a texel each)
    for (const m of ctx.solidMis) { g.setTexture(m, 'tData', ctx.one8, near); g.setTexture(m, 'tDmg', ctx.one, near); }
    ctx.day = BLD_U.uDark.value <= FACADE.DAY_OFF; ctx.dark = BLD_U.uDark.value >= FACADE.DARK_ON; ctx.seenMi = new Map(); ctx.rg = [0, 0, 0, 0];
    ctx.live = new Set(); ctx.furn = new Set(); ctx.onK = {}; ctx.fullKey = null; ctx.w = { mi: 0, twMi: 0, v: false, vc: false, vp: false, cs: 0, cn: 0, n: 0 }; ctx.vis = []; ctx.visOn = []; ctx.furnMis = new Set(); ctx.nf = NEAR_FIRST.on;
    ctx.occKey = ''; ctx.dk = new Map(); ctx.dsN = 0; ctx.dsFirst = null; ctx.oLive = []; ctx.oOn = []; /* (the occlusion's: settings sent, damage keys' numbers, damaged buildings seen) */
    const per = () => Object.fromEntries(Object.keys(KIND).map((k) => [k, 0]));
    ctx.relCast = castersOf(ctx.flight?.world?.qName).has(ID) && !!shadowCfg(ctx.flight?.world?.qName); /* (#642 Medium content: the relief's casting by distance, apply) */
    R.lod = { gfx: g, fresh: true }; /* (the city's distance levels decided by the core while the layer is up: realCity.js levelsCore; fresh: everything sent again) */
    R.dirty.clear();
    R.stats = ctx.stats = { meshes: 0, drawables: 0, uploads: 0, uploadBytes: 0, ranges: 0, rangeBytes: 0, pre: per(), preTris: per(), occluded: 0, furnParams: 0, ms: 0, twins: 0, split: { miss: 0, clamp: 0, swaps: 0 }, full: 0, dirty: 0 }; /* (full: frames every record was looked at; dirty: records looked at on the others) */ /* (after the frustum test: the core's stats, layerVisible[5] with statsConfig culled) */
  },
  /* (every page frame, drawn or not: the city's streaming, so it keeps its pace while the GPU is behind, layers.js) */
  stream(ctx, { camera }) {
    const R = ctx.R; if (!R || !camera) return;
    const t0 = performance.now(), g = ctx.gfx, S = ctx.stats, city = ctx.city;
    // the atlas repainted (the photos in), a cell's averages, facade programs made since: uploaded again
    const A = city.atlas;
    if (A.packTex.version !== ctx.mapVer) { const p = A.packTex.image; g.textureData(ctx.tMap, p.data, { width: p.width, height: p.height }); g.generateMipmaps(ctx.tMap); ctx.mapVer = A.packTex.version; }
    if (A.packTex.version !== ctx.leanVer) { leanBake(ctx, A); ctx.leanVer = A.packTex.version; } /* (the lean atlas baked again: leanAtlas.js) */
    if (A.avg.version !== ctx.avgVer) { g.textureData(ctx.tAvg, A.avg.image.data, { width: NCELL, height: A.avg.image.height }); ctx.avgVer = A.avg.version; }
    if (A.map.version !== ctx.colVer) { g.textureData(ctx.tCol, canvasRows(A.map.image), { width: A.map.image.width, height: A.map.image.height }); g.generateMipmaps(ctx.tCol); ctx.colVer = A.map.version; }
    if (A.data.version !== ctx.datVer) { g.textureData(ctx.tDat, canvasRows(A.data.image), { width: A.data.image.width, height: A.data.image.height }); g.generateMipmaps(ctx.tDat); ctx.datVer = A.data.version; }
    if (DMG.tex.version !== ctx.dmgVer) { g.textureData(ctx.tDmg, DMG.data, { width: 1 + DMG_HOLES, height: DMG_SLOTS }); ctx.dmgVer = DMG.tex.version; }
    if (FAC_UTEX.version !== ctx.facVer) { g.textureData(ctx.tFac, facHalves(), { width: 2, height: NFAC }); ctx.facVer = FAC_UTEX.version; }
    // gone (low tiles dropped, skyline blocks made again, far city meshes freed): drawables first (an instanced one's
    // instances before it, its own material instance after), then meshes
    if (R.gone.length) {
      for (const o of R.gone) if (o.isCoreDraw && o.id) { unmake(ctx, o); ctx.live.delete(o); }
      for (const o of R.gone) if (!o.isCoreDraw && o.id) { g.destroyMesh(o.id); o.id = 0; S.meshes--; }
      R.gone.length = 0;
    }
    // uploads: the geos of the drawables made, a range at a time; each drawable once its geo is all in
    let budget = UPLOAD;
    for (let i = 0; i < R.made.length && budget > 0; i++) { const d = R.made[i]; if (!d.dead && !d.geo.ready) budget = upload(ctx, d.geo, budget); }
    if (R.made.length) {
      const keep = [];
      for (const d of R.made) { if (d.dead) continue; if (!d.geo.ready) { keep.push(d); continue; } make(ctx, d); }
      R.made = keep;
    }
    // ranges written since (the far copies, damage, the far cells', far sets' and skyline blocks' index runs)
    for (const geo of R.geos) if (geo.ready) ranges(ctx, geo);
    if (R.occAgain.length) { for (const d of R.occAgain) if (d.id && !d.dead) { occSend(ctx, d); R.dirty.add(d); } R.occAgain.length = 0; } /* (a far set's bounds made again, a tall group's cells made before their occluders were assigned: realCity.js; marked so their build-side visibility for them, OCC_LIVE, is sent again: occSend resets it) */
    S.ms += performance.now() - t0;
  },
  update(ctx, { camera }) {
    const R = ctx.R; if (!R || !camera) return;
    const t0 = performance.now(), g = ctx.gfx, S = ctx.stats, city = ctx.city, F = ctx.flight;
    const IP = instanceParams(R.emissiveK, 0), IPC = instanceParams(R.emissiveK, 0.5); // (the solid twins: alphaTest 0; the cut twins: 0.5)
    const sm = ctx.seenMi; let ipN = 0; for (const m of ctx.solidMis) ipN += setChanged(g, m, sm.get(m) || sm.set(m, {}).get(m), IP); for (const m of ctx.cutMis) ipN += setChanged(g, m, sm.get(m) || sm.set(m, {}).get(m), IPC);
    { const LP = leanParams(R.emissiveK); for (const m of ctx.leanMis) setChanged(g, m, sm.get(m) || sm.set(m, {}).get(m), LP); }
    /* (the day's outputs while uDark stays under DAY_OFF; again once under DAY_ON: FACADE) */
    { const k = BLD_U.uDark.value, was = ctx.day, wd = ctx.dark; if (ctx.day && k > FACADE.DAY_OFF) ctx.day = false; else if (!ctx.day && k < FACADE.DAY_ON) ctx.day = true; if (was !== ctx.day) S.split.swaps++;
      if (ctx.dark && k < FACADE.DARK_OFF) ctx.dark = false; else if (!ctx.dark && k > FACADE.DARK_ON) ctx.dark = true; if (wd !== ctx.dark) S.split.darkSwaps = (S.split.darkSwaps || 0) + 1; } /* (and the full dark's past DARK_ON: FACADE) */
    if (!ctx.farSet) { g.setParam(ctx.mf, 'diffuse', 'float3', [1, 1, 1]); ctx.farSet = true; }
    if (SHEEN.on && !ctx.sheenAsk) { ctx.sheenAsk = true; ctx.material('facade_lean_sheen' + leanTier(ctx.flight?.world?.qName)).then((m) => { const mi = ctx.instance(m), near = ctx.near; g.setTexture(mi, 'atlasA', ctx.tLean, ctx.sLean); g.setTexture(mi, 'atlas2', ctx.one8, near); g.setTexture(mi, 'lcodes', ctx.tLc, near); g.setTexture(mi, 'tFacU', ctx.tFac, near); ctx.leanMis.push(mi); ctx.MI.ls = mi; ctx.fullKey = null; }); } /* (SHEEN: the candidate's instance, once) */ // (far_city_low: only its colour per instance; the rest global slots)
    // visibility and draw ranges, changed ones only
    // (World.highHide: from high up the towns aren't drawn (three's scene.onBeforeRender, not run in New mode), the far
    // city sinks into the ground (its group's y) and then isn't drawn either (farGone))
    const W = F.world, towns = city.group?.visible !== false && W.towns?.group?.visible !== false && !W.high, farOn = FAR_ON.on && W.group?.visible !== false && !(W.high && W.farGone);
    const fy = city.far?.group?.position?.y || 0;
    if (fy !== (ctx.farY || 0)) { ctx.farY = fy; const ids = [], M = []; for (const d of ctx.live) if (d.kind === 'farcity') { ids.push(d.id); M.push(...sunk(d.geo.m, fy)); ctx.R.dirty.add(d); } if (ids.length) g.xformList(ids, new Float32Array(M)); } /* (a Float32Array: gfx.js f32block; a plain array threw inside the record and every later record of the frame failed) */
    const on = ctx.onK; let key = ''; for (const [k, [id]] of Object.entries(KIND)) { on[k] = (id === ID ? ctx.on : shown(id)) && (k === 'farcity' ? farOn : towns); key += on[k] ? 1 : 0; }
    /* (the frustum test and the near-first priority are the core's, per frame from the camera, on each drawable's box
       sent once and again when it changes: DRAW_BOX, gfx/core/drawbox.inl. NEAR_FIRST switched: every box again) */
    occFrame(ctx, camera, W);
    const vis = ctx.vis, vo = ctx.visOn, nf = NEAR_FIRST.on, oL = ctx.oLive, oO = ctx.oOn; vis.length = vo.length = oL.length = oO.length = 0;
    if (nf !== ctx.nf) { ctx.nf = nf; for (const d of ctx.live) { d.sb = null; if (d.tw) d.tw.sb = null; } }
    /* (#642, draw-side CPU: only the records whose state changed: what the build side changed (CoreCity.dirty: their
       visibility, draw range, a roof furniture kind's level), the drawables made since and the geos whose ranges were
       sent (geo.users: their facade split or damage carving); every record when something they all depend on changed:
       a sub-layer shown, the towns hidden from high up, the day's outputs swapped, NEAR_FIRST, damage made a geo cut) */
    key += `|${ctx.day}|${ctx.dark}|${FACADE.comp}|${FACADE.old}|${nf}|${DMG.ver}|${NEAR_SPLIT.on}|${NEAR_SPLIT.d}|${LEAN_PLAIN.on}|${FAR_CELL_PIECES.on}|${CELL_FAR.on}|${RELIEF.on}|${SHEEN.on && !!ctx.MI.ls}`;
    ctx.ip = IP; ctx.ipc = IPC; S.occluded = S.furnParams = 0;
    if (key !== ctx.fullKey) {
      ctx.fullKey = key; S.full++;
      for (const k in S.pre) { S.pre[k] = 0; S.preTris[k] = 0; }
      for (const d of ctx.live) { d.pc = null; apply(ctx, d, on, nf); }
    } else {
      for (const d of R.dirty) if (d.id && ctx.live.has(d)) apply(ctx, d, on, nf);
      S.dirty += R.dirty.size;
      /* (the window values changed: the roof furniture drawn sends them, as apply does) */
      if (ipN) for (const d of ctx.furn) if (d.sent === 1) S.furnParams += setChanged(g, d.mi, d.seen, d.cut ? IPC : IP);
    }
    R.dirty.clear();
    if (vis.length) g.visibility(vis, vo);
    if (oL.length) g.occLive(oL, oO);
    if (R.check) check(ctx, on, R.check);
    S.ms += performance.now() - t0;
  },
  dispose(ctx) { /* (the drawables and the roof furniture's instances and material instances; the meshes stay with the World's records: HELD) */
    if (!ctx.live) return;
    if (ctx.R.lod?.gfx === ctx.gfx) ctx.R.lod = null; /* (realCity.js levels again till a next create) */
    for (const d of ctx.live) if (d.id) unmake(ctx, d);
    for (const d of ctx.R.draws) { d.id = 0; d.sent = -1; d.sentS = d.sentN = -1; } ctx.R.made = [...ctx.R.draws]; /* (a next flight on the same World: made again) */
    /* (#642 readiness 2: the World gone, back to the hangar: no next flight can draw them, so the meshes go now. They were
       kept till the next flight's create, ~150 MB of the core's mesh memory in the hangar after a flight at New York) */
    if (ctx.flight?.world?.disposed && HELD.city === ctx.city) { const g = HELD.gfx, geos = HELD.city.core.geos; HELD.city = null;
      Promise.resolve().then(() => { for (const geo of geos) if (geo.id) { g.destroyMesh(geo.id); geo.id = 0; } }); } /* (after every drawable on them, ctx's destroyed once this returns) */
  },
});

/* what a record should draw now (FACADE's output, its range and its plain half's, shown or not) from the build side's
   choice and the frame's switches (on: per kind) */
function want(ctx, d, on, w) {
  const tw = d.tw; let s, n;
  w.mi = d.mi; w.twMi = tw ? tw.mi : 0;
  if (d.isInst) { const L = d.lods[d.far ? 1 : 0]; s = L[0]; n = L[1]; }
  else {
    let mi = ctx.mf;
    if (d.kind !== 'farcity') { /* (cut cells or damage since: the cut twin, as useSolid; its carving once damaged; the day's outputs by day: FACADE) */
      const geo = d.geo, ph = ctx.day ? 1 : ctx.dark ? 2 : 0, M = ctx.MI, cut = geo.attributes.dmg?.cut, old = FACADE.old || FACADE.comp;
      /* (lean: one output a half, day and night; a geo with cut-out cells: its plain half with the alpha test; damaged: the
         carving program for both halves; FACADE.old / comp: the programs before) */
      if (old || geo.dmgd) { mi = cut ? (geo.dmgd ? M.d : M.k)[ph] : M.c[ph]; if (tw) w.twMi = cut || FACADE.comp ? mi : M.p[ph]; }
      else if (!tw && d.kind === 'group' && geo.unsplit) mi = cut ? M.lk : d.farList ? M.lf : M.l; /* (#642 lod-far: from the far stream, its walls' quads: facade_lean_fu) */ /* (a tall group's own levels, whole: facade_lean takes their ground-floor pieces' composed codes in its vertex stage) */
      else { mi = d.farList ? M.lf : M.g; if (tw) w.twMi = cut ? M.lk : SHEEN.on && M.ls ? M.ls : LEAN_PLAIN.on ? M.lp : M.l; } /* (#642 lod-far: a far list's composed half, its walls' quads: facade_lean_fu) */
    }
    w.mi = mi;
    s = Math.min(d.drawRange.start, d.cap); n = Math.max(0, Math.min(d.drawRange.count, d.cap - s)); s += d.base;
  }
  const v = on[d.kind] && d.visible && n > 0 && (RELIEF.on || !d.rel); /* (occluded or not: the core's, OCC_*) (a relief cell's record: RELIEF) */
  /* (a split record: its range as the plain and the composed range of the list as sent, worked out when either changed) */
  let cs = s, cn = n, vp = false;
  if (tw) {
    const r = tw.r, ver = d.geo.segVer || 0; if (s !== tw.ks || n !== tw.kn || ver !== tw.kv) { mapRange(ctx, d.geo, s, n, r); tw.ks = s; tw.kn = n; tw.kv = ver; }
    cs = r[2]; cn = r[3]; vp = v && r[1] > 0;
  }
  w.v = v; w.vc = v && cn > 0; w.vp = vp; w.cs = cs; w.cn = cn; w.n = n;
  return w;
}
/* a record's changes sent (want) */
function apply(ctx, d, on, nf) {
  const g = ctx.gfx, S = ctx.stats, w = want(ctx, d, on, ctx.w), tw = d.tw;
  if (!d.isInst) { if (tw && w.twMi !== tw.mi) { g.setMaterial(tw.id, w.twMi); tw.mi = w.twMi; } if (w.mi !== d.mi) { g.setMaterial(d.id, w.mi); d.mi = w.mi; } }
  if (d.rel && ctx.relCast && !!d.castShadow !== d.sentCast) { d.sentCast = !!d.castShadow; g.castShadows(tw ? [d.id, tw.id] : [d.id], d.sentCast); } /* (a relief record casts within REL_SH of its cell only, as Classic: realCity.js relStream; on a tier whose buildings cast) */
  if (d.occs && (d.visible ? 1 : 0) !== d.occLv) { d.occLv = d.visible ? 1 : 0; ctx.oLive.push(d.id); ctx.oOn.push(d.visible); } /* (its occluders count while the build side shows it: realCity.js occlude's o.m.visible) */
  if (d.pc) { S.pre[d.pc]--; S.preTris[d.pc] -= d.pt; d.pc = null; }
  if (w.v) {
    d.pc = d.kind; d.pt = (w.n / 3) * (d.isInst ? d.n : 1); S.pre[d.pc]++; S.preTris[d.pc] += d.pt; /* (submitted: before the core's frustum test) */
    if (w.vc) { if (w.cs !== d.sentS || w.cn !== d.sentN) { g.drawRange(d.id, w.cs, w.cn); d.sentS = w.cs; d.sentN = w.cn; } boxSend(g, d, d.box, ctx.nf); }
    if (w.vp) { const r = tw.r; if (r[0] !== tw.sentS || r[1] !== tw.sentN) { g.drawRange(tw.id, r[0], r[1]); tw.sentS = r[0]; tw.sentN = r[1]; } boxSend(g, tw, d.box, ctx.nf); } /* (the record's box: the same frustum test and near-first priority as its composed half) */
    if (d.parts && (w.vc || w.vp)) partsSend(ctx, d); /* (its pieces, for the core's near split: NEAR_SPLIT) */
    if (d.kind === 'farcity' && w.vc && d.geo.runs && d.farK !== (ctx.farY || 0)) { d.farK = ctx.farY || 0; const m = ctx.farY ? sunk(d.geo.m, ctx.farY) : d.geo.m; g.drawParts(d.id, d.geo.runs.map((q) => ({ offset: q.offset, count: q.count, box: boxTo(q.box, m) })), 0, { cull: true, gap: 4 * FAR_PIECES.k }); } /* (its cull pieces, again when the far city sank: FAR_PIECES) */
    if (d.isInst) S.furnParams += setChanged(g, d.mi, d.seen, d.cut ? ctx.ipc : ctx.ip); /* (its own material instance: the window values when they changed, while it's drawn) */
  }
  if ((w.vc ? 1 : 0) !== d.sent) { ctx.vis.push(d.id); ctx.visOn.push(w.vc); d.sent = w.vc ? 1 : 0; }
  if (tw && (w.vp ? 1 : 0) !== tw.sent) { ctx.vis.push(tw.id); ctx.visOn.push(w.vp); tw.sent = w.vp ? 1 : 0; }
}
/* (tools/test/lod_parity.py: every live record's state as sent against what looking at it now would send, every frame:
   the changed-records-only update must leave nothing behind) */
const sameBox = (o, b) => !!o && o[0] === b[0] && o[1] === b[1] && o[2] === b[2] && o[3] === b[3] && o[4] === b[4] && o[5] === b[5];
function check(ctx, on, C) {
  const w = { mi: 0, twMi: 0, v: false, vc: false, vp: false, cs: 0, cn: 0, n: 0 }; let bad = 0, shownN = 0; C.layerFrames++;
  for (const d of ctx.live) {
    want(ctx, d, on, w); const tw = d.tw, why = []; C.layerRecords++;
    if (!d.isInst && w.mi !== d.mi) why.push('mi');
    if (tw && w.twMi !== tw.mi) why.push('twMi');
    if ((w.vc ? 1 : 0) !== d.sent) why.push('shown');
    if (w.vc && (w.cs !== d.sentS || w.cn !== d.sentN)) why.push('range');
    if (w.vc && !sameBox(d.sb, d.box)) why.push('box');
    if (tw && (w.vp ? 1 : 0) !== tw.sent) why.push('twShown');
    if (tw && w.vp && (tw.r[0] !== tw.sentS || tw.r[1] !== tw.sentN)) why.push('twRange');
    if (d.occs && (d.visible ? 1 : 0) !== d.occLv) why.push('occLive');
    if (d.parts && (w.vc || w.vp) && d.partsK !== partsKey(d)) why.push('parts');
    if (d.sent === 1) shownN++; if (tw?.sent === 1) shownN++;
    if (why.length) { bad++; if (C.layerEx.length < 12) C.layerEx.push({ kind: d.kind, id: d.id, why: why.join(',') }); }
  }
  C.layerDiff += bad; C.layerShown += shownN;
}

/* (#642 cull2) a roof furniture kind's instances (one instanced draw a tall group or low tile, ~500 m) in blocks of
   FURN_BLOCKS.size m squares, each with its box (INSTANCES_BLOCKS): the core draws the blocks in view only, still one
   draw. Before, 43-61% of the furniture's triangles were outside the frustum (vertcount.py). 0: off (the diagnostics) */
export const FURN_BLOCKS = { size: CULL2.on ? 64 : 0 };
/* (#642 cull2) a far city mesh (a tile's or a relief group's boxes, ~0.5-2 km, one draw, its range by class and facing) as
   cull pieces of FAR_PIECES.k triangles in its own order (pieces.js runs: nothing moved, so its draw ranges keep their
   meaning), each with its box: the core draws those in view. 0: whole (the diagnostics) */
export const FAR_PIECES = { k: CULL2.on ? 480 : 0 };
/* records (7 texels a record) sorted by block of their instance's box centre; their blocks with world boxes (X: each
   instance's box about (cx, 0, cz), realCity.js FurnK's extents) */
function furnBlocks(rec, n, X, cx, cz) {
  const S = FURN_BLOCKS.size, key = new Float64Array(n);
  for (let i = 0; i < n; i++) key[i] = Math.floor((cz + (X[i * 6 + 2] + X[i * 6 + 5]) / 2) / S) * 1e6 + Math.floor((cx + (X[i * 6] + X[i * 6 + 3]) / 2) / S);
  const ord = Array.from({ length: n }, (_, i) => i).sort((a, c) => key[a] - key[c] || a - c), out = new Float32Array(n * 28), blocks = [];
  for (let j = 0; j < n; j++) out.set(rec.subarray(ord[j] * 28, ord[j] * 28 + 28), j * 28);
  for (let j = 0; j < n;) { let e = j + 1; while (e < n && key[ord[e]] === key[ord[j]]) e++;
    const bx = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let q = j; q < e; q++) { const o = ord[q] * 6; for (let a = 0; a < 3; a++) { const off = a === 0 ? cx : a === 2 ? cz : 0; bx[a] = Math.min(bx[a], X[o + a] + off - 0.5); bx[a + 3] = Math.max(bx[a + 3], X[o + 3 + a] + off + 0.5); } }
    blocks.push({ first: j, count: e - j, box: bx }); j = e; }
  return { rec: out, blocks };
}
// a record's drawable (and an instanced one's instances and material instance: building_low_f, or its cut twin fdd for
// a tank (its stand is cut out) or damage, as Classic's useSolid; the textures as the walls' twin of the same kind)
function make(ctx, d) {
  const g = ctx.gfx, S = ctx.stats, bits = BITS.world | BITS.city; // (layers.js BITS: 64 and 128 are the offscreen passes', not drawn by the screen's view)
  if (d.isInst) {
    const cut = d.cut, mi = (d.mi = g.createInstance(ctx.mFurn[cut ? 1 : 0])), near = ctx.near; ctx.furnMis.add(mi); d.seen = {};
    g.setTexture(mi, 'map', cut ? ctx.tCol : ctx.tMap, cut ? ctx.aniso8 : ctx.aniso2); g.setTexture(mi, 'tData', cut ? ctx.tDat : ctx.one8, cut ? ctx.aniso8 : near);
    g.setTexture(mi, 'tDmg', cut ? ctx.tDmg : ctx.one, near); g.setTexture(mi, 'tAvg', ctx.tAvg, near); g.setTexture(mi, 'tFacU', ctx.tFac, near); g.setTexture(mi, 'codes', ctx.codes, near);
    g.setParam(mi, 'mapTransform', 'mat3', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const L = d.lods[0]; d.id = g.createDrawable({ mesh: d.geo.id, mi, transform: d.m, order: ORDER.world, layers: bits, hidden: true, offset: L[0], count: L[1] });
    const b = d.bbL; // (its instances' box, about its own position)
    d.ins = g.createInstances({ drawable: d.id, mi, capacity: d.n, texels: 7, recordsPerRow: 256, count: d.n, sampler: 'inst', aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2 + 1, (b[4] - b[1]) / 2 + 1, (b[5] - b[2]) / 2 + 1] } });
    let rec = d.rec;
    if (FURN_BLOCKS.size > 0 && d.n > 1 && d.ex?.length >= d.n * 6) { const F = furnBlocks(d.rec, d.n, d.ex, d.cx, d.cz); if (F.blocks.length > 1) { rec = F.rec; g.instanceBlocks(d.ins, F.blocks); } } /* (the blocks before the records: the core keeps them from there) */
    g.instanceData(d.ins, 0, d.n, 7, rec); S.uploadBytes += rec.byteLength;
    d.sentS = L[0]; d.sentN = L[1];
  } else {
    d.mi = d.kind === 'farcity' ? ctx.mf : d.geo.attributes.dmg?.cut ? ctx.mc : ctx.mi;
    if (d.kind !== 'farcity' && ctx.MI) d.mi = want(ctx, d, ctx.onK || {}, ctx.w).mi; /* (#642 cull2: made with the output it draws with, not swapped to it at once: a swap from building_low, which requires custom3, was Filament's warning) */
    d.late = d.kind === 'farcity'; /* (the far city's boxes: last in the world channel, not ranked: NEAR_FIRST) */
    d.id = g.createDrawable({ mesh: d.geo.id, mi: d.mi, transform: d.kind === 'farcity' && ctx.farY ? sunk(d.geo.m, ctx.farY) : d.geo.m, order: d.late ? ORDER.world + 7 : ORDER.world, layers: bits, hidden: true, offset: d.base, count: d.cap });
    d.sentS = d.base; d.sentN = d.cap;
    if (SPLIT.has(d.geo.layout) && !(d.kind === 'group' && d.geo.unsplit)) { /* (its plain half: FACADE; its material, range and box set by update. A tall group's own levels: one drawable, facade_lean, #642 city memory) */
      d.tw = { id: g.createDrawable({ mesh: d.geo.id, mi: d.mi, transform: d.geo.m, order: ORDER.world, layers: bits, hidden: true, offset: d.base, count: d.cap }),
        mi: d.mi, sent: 0, sentS: d.base, sentN: d.cap, sb: null, r: [0, 0, 0, 0], ks: -1, kn: -1, kv: -1 };
      S.twins++;
    }
  }
  d.sent = 0; d.sb = null; d.pc = null; d.partsK = null; d.farK = null; ctx.live.add(d); if (d.isInst) ctx.furn.add(d); ctx.R.dirty.add(d); S.drawables++; /* (looked at by the next update) */
  occSend(ctx, d);
}
/* the occlusion's: the bounds a drawable is tested by, its occluders (their damage keys as numbers) */
function occSend(ctx, d) {
  const g = ctx.gfx;
  if (OCC_KINDS.has(d.kind)) { const B = worldBounds(d); g.occDraw(d.id, B); if (d.tw) g.occDraw(d.tw.id, B); } /* (its plain half tested by the same bounds: the same answer; its occluders are the record's, d.id) */
  if (d.occs) { g.occBoxes(d.id, d.occs.map((o) => ({ ...o, dk: dkNum(ctx, o.dk) }))); d.occLv = -1; }
}
const dkNum = (ctx, k) => { if (k == null) return 0; let n = ctx.dk.get(k); if (!n) ctx.dk.set(k, (n = ctx.dk.size + 1)); return n; };
/* the occlusion's per-frame part: on below OCC.h m over the ground (realCity.js occlude's test, once a frame), its
   settings when they change; buildings damaged since (destruction.js states: a Map, added to in order, cleared on a
   reset) */
function occFrame(ctx, camera, W) {
  const g = ctx.gfx, e = camera.matrixWorld.elements, H = ctx.city.city.hdr;
  const on = OCC.on && e[13] - W.heightAt(e[12], e[14]) < OCC.h, key = `${on}|${OCC.r}|${OCC.max}|${OCC.corners}|${H.tile}|${H.x0}|${H.z0}`;
  if (key !== ctx.occKey) { ctx.occKey = key; g.occConfig({ on, r: OCC.r, max: OCC.max, corners: OCC.corners, tile: H.tile, x0: H.x0, z0: H.z0 }); }
  const ds = W.destruct?.states, n = ds?.size ?? 0, first = n ? ds.keys().next().value : null;
  if (n !== ctx.dsN || first !== ctx.dsFirst) { /* (fewer, or another first: cleared since) */
    const reset = n < ctx.dsN || first !== ctx.dsFirst, keys = []; let i = 0;
    if (n) for (const k of ds.keys()) { if (reset || i >= ctx.dsN) keys.push(dkNum(ctx, k)); i++; }
    g.occDead(keys, keys.map(() => true), reset); ctx.dsN = n; ctx.dsFirst = first;
  }
}
// a drawable's priority in the world channel (0-7, drawn in that order) from the camera's distance to the nearest point
// of its box: 0 inside it, then doubling rings from 64 m. Filament sorts opaque draws of one priority by a coarse
// log2 bucket of the distance to the box's CENTRE, then by material: the big tile the camera stands in (its centre
// hundreds of metres off) drew after the tiles beyond it, which shaded ~0.9 of the screen's pixels at street level for
// nothing (tools/gfx/fragcount.py, #642). Classic's sort (three: material, then depth) happened to draw it first.
/* (ranked by the core every frame, DRAW_BOX's SG_BOX_CULL | SG_BOX_NEAR_FIRST, gfx/core/drawbox.inl: by the camera's
   distance to each box's nearest point, the two halves of a record in one slot, from priority 0 (interleaved there by
   depth with the world channel's other drawables) to 6.
   The far city's boxes (flat colour, 0.3 ms a screen on the tablet, beyond the city) are not ranked: priority 7, last,
   so they are drawn only where no building is (#642 city order: ranked, its box holding the camera drew it first and
   0.05 of the screen of it was covered)) */
/* a drawable's box (x: the record or its plain half, d.tw) sent when it changed since its last */
function boxSend(g, x, b, nf) { const o = x.sb; if (!o || o[0] !== b[0] || o[1] !== b[1] || o[2] !== b[2] || o[3] !== b[3] || o[4] !== b[4] || o[5] !== b[5]) { g.drawBox(x.id, b, { cull: true, nearFirst: nf && !x.late }); x.sb = [b[0], b[1], b[2], b[3], b[4], b[5]]; } }
export const NEAR_FIRST = { on: true }; /* (off: every drawable at priority 0, Filament's own order: src/gfxDiag.js 'B centre order') */
/* the near split (header): on, and within d m of a cell's box (nearest point) the core draws its pieces on their own
   (src/gfxDiag.js 'B no split' / 'route no split' turn it off; tools/gfx/nearsplit.py) */
export const NEAR_SPLIT = { on: true, d: 250 };
/* (#642 cull2) a far cell (its near record's main range, ~300-600 m across, drawn whole beyond farD) as cull pieces: its
   near record's pieces (the same buildings together), the core drawing those in view, neighbours joined (runs at most gap
   triangles apart too); not ranked while it has them (a far cell is behind the near ones anyway). Before, 25-50% of the far
   cells' triangles were outside the frustum (vertcount.py). on: false for the renderer diagnostics' row */
export const FAR_CELL_PIECES = { on: CULL2.on, gap: 300, gapF: 1200 }; /* (gapF: #642 lod-far, a far list's: its triangles are fewer, so its runs join across more of them) */
/* (#642 cull2) a near cell (ranked, its pieces split within NEAR_SPLIT.d) past the split's distance: the same pieces as cull
   pieces (SG_PARTS_FAR), not drawn whole. on: false for a count without them */
export const CELL_FAR = { on: CULL2.on, gap: 300 };
const cullOf = (d) => (d.kind === 'far' || (d.kind === 'fa' && d.fcells)) && FAR_CELL_PIECES.on;
const partsKey = (d) => (d.fruns ? `${d.geo.segVer || 0}|fa|${d.faKey}|${cullOf(d) ? FAR_CELL_PIECES.gap : -1}` : cullOf(d) ? `${d.geo.segVer || 0}|cull|${FAR_CELL_PIECES.gap}` : `${d.geo.segVer || 0}|${NEAR_SPLIT.on ? NEAR_SPLIT.d : 0}|${CELL_FAR.on ? CELL_FAR.gap : -1}`);
/* (#642 city memory) a far set's parts: its far cells' main ranges in the group's cells' list (realCity.js farSet, farRuns), each as
   one range of each half (the cells are one run of the facade split), drawn by the core whenever the record is shown (FA_NEAR) */
const FA_NEAR = 1e9;
/* (#642 lod-far) a cell's far list where it has one (src/cityBuild.js FAR_WALLS; realCity.js farB, the same): its start in its group's list, count, pieces */
const fl = (c) => c.fb != null && FAR_WALLS.draw, farB = (c) => (fl(c) ? c.fb : c.base), farN = (c) => (fl(c) ? c.fn : c.main), farP = (c) => (fl(c) ? c.fparts : c.m.parts);
/* a cell record's pieces as each half's index ranges (consecutive buildings of one piece: one range of its main runs and
   one of its late runs, mapped through the facade split) with the piece's box; sent when the geo's split or the switch
   changed (both halves, the composed one's d.id and the plain one's d.tw) */
function partsSend(ctx, d) {
  const key = partsKey(d); if (d.partsK === key) return;
  d.partsK = key;
  const g = ctx.gfx, P = d.parts, nb = P.n, tw = d.tw, rg = [0, 0, 0, 0], cL = [], pL = [];
  if (d.fruns && cullOf(d)) { /* (a far set as cull pieces: each far cell's main range by its near record's pieces, FAR_CELL_PIECES) */
    for (const c of [...d.fcells].sort((a, b) => farB(a) - farB(b))) { /* (#642 lod-far: a cell's far list where it has one, realCity.js farB) */
      const Q = farP(c), cb = farB(c), cn = farN(c); if (!Q?.off) { mapRange(ctx, d.geo, cb, cn, rg); if (rg[1] > 0) pL.push({ offset: rg[0], count: rg[1], box: c.box }); if (rg[3] > 0) cL.push({ offset: rg[2], count: rg[3], box: c.box }); continue; }
      for (let b0 = 0; b0 < Q.n;) {
        let b1 = b0 + 1; while (b1 < Q.n && Q.piece[b1] === Q.piece[b0]) b1++;
        const s = Q.off[b0 * 4], e = Math.min(cn, Q.off[(b1 - 1) * 4] + Q.off[(b1 - 1) * 4 + 1]);
        if (e > s) { const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
          for (let b = b0; b < b1; b++) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], Q.box[b * 6 + k]); box[k + 3] = Math.max(box[k + 3], Q.box[b * 6 + k + 3]); }
          mapRange(ctx, d.geo, cb + s, e - s, rg); if (rg[1] > 0) pL.push({ offset: rg[0], count: rg[1], box }); if (rg[3] > 0) cL.push({ offset: rg[2], count: rg[3], box }); }
        b0 = b1;
      }
    }
    const o = { cull: true, gap: d.farList ? FAR_CELL_PIECES.gapF : FAR_CELL_PIECES.gap };
    g.drawParts(d.id, cL, 0, o); if (tw) g.drawParts(tw.id, pL, 0, o); ctx.stats.parts = (ctx.stats.parts || 0) + 1;
    return;
  }
  if (d.fruns) {
    for (const r of d.fruns) { mapRange(ctx, d.geo, r.a, r.n, rg); if (rg[1] > 0) pL.push({ offset: rg[0], count: rg[1], box: r.box }); if (rg[3] > 0) cL.push({ offset: rg[2], count: rg[3], box: r.box }); }
    g.drawParts(d.id, cL, FA_NEAR); if (tw) g.drawParts(tw.id, pL, FA_NEAR); ctx.stats.parts = (ctx.stats.parts || 0) + 1; ctx.stats.faRuns = (ctx.stats.faRuns || 0) + d.fruns.length;
    return;
  }
  const cull = cullOf(d), near = cull ? 0 : NEAR_SPLIT.on ? NEAR_SPLIT.d : 0;
  if (near > 0 || cull) for (let b0 = 0; b0 < nb;) {
    let b1 = b0 + 1; while (b1 < nb && P.piece[b1] === P.piece[b0]) b1++;
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let b = b0; b < b1; b++) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], P.box[b * 6 + k]); box[k + 3] = Math.max(box[k + 3], P.box[b * 6 + k + 3]); }
    for (const sec of [0, 1]) {
      const s = P.off[b0 * 4 + sec * 2], e = P.off[(b1 - 1) * 4 + sec * 2] + P.off[(b1 - 1) * 4 + sec * 2 + 1];
      if (e <= s) continue;
      mapRange(ctx, d.geo, d.base + s, e - s, rg);
      if (rg[1] > 0) pL.push({ offset: rg[0], count: rg[1], box });
      if (rg[3] > 0) cL.push({ offset: rg[2], count: rg[3], box });
    }
    b0 = b1;
  }
  const o = cull ? { cull: true, gap: d.farList ? FAR_CELL_PIECES.gapF : FAR_CELL_PIECES.gap } : CELL_FAR.on && near > 0 ? { far: true, gap: CELL_FAR.gap } : undefined;
  g.drawParts(d.id, cL, near, o); if (tw) g.drawParts(tw.id, pL, near, o);
  ctx.stats.parts = (ctx.stats.parts || 0) + 1;
}
const sunk = (m, y) => { const o = m.slice(); o[13] += y; return o; }; // (a far city mesh's transform, its group sunk y m: World.highHide)
function unmake(ctx, d) {
  const g = ctx.gfx, S = ctx.stats;
  if (d.pc) { S.pre[d.pc]--; S.preTris[d.pc] -= d.pt; d.pc = null; } /* (its share of the submitted counts) */
  ctx.furn.delete(d);
  if (d.ins) { g.destroyInstances(d.ins); d.ins = 0; }
  if (d.tw) { g.destroyDrawable(d.tw.id); d.tw = null; ctx.stats.twins--; }
  g.destroyDrawable(d.id); d.id = 0;
  if (d.isInst && d.mi) { g.destroyInstance(d.mi); ctx.furnMis.delete(d.mi); d.mi = 0; }
}

// geo's next ranges (MESH_CREATE first), budget bytes, vertex-aligned (a buffer over several frames when it's big); the
// build side's array of each dropped once sent unless kept
function upload(ctx, geo, budget) {
  const g = ctx.gfx, S = ctx.stats, A = geo.attributes, L = LAYOUTS[layOf(geo)];
  if (!geo.up) {
    const b = geo.box, ix = geo.index.array, ni = geo.idxCap ?? ix.length;
    geo.id = g.createMesh({ vertexCount: geo.n, indexCount: ni, indexType: ix.BYTES_PER_ELEMENT === 4 ? 'u32' : 'u16', attributes: ATTRS[layOf(geo)],
      aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2 + 1, (b[4] - b[1]) / 2 + 1, (b[5] - b[2]) / 2 + 1] } });
    geo.up = { k: 0, v: 0 }; S.meshes++;
    { const lk = layOf(geo), m = ((S.mem ||= {})[lk] ||= { geos: 0, v: 0, idx: 0, vBytes: 0, iBytes: 0 }); m.geos++; m.v += geo.n; m.idx += ix.length; m.vBytes += geo.n * L.reduce((t, b) => t + b.stride, 0); m.iBytes += ni * ix.BYTES_PER_ELEMENT; geo.memN = { lay: lk, idx: ix.length, vBytes: geo.n * L.reduce((t, b) => t + b.stride, 0), iBytes: ni * ix.BYTES_PER_ELEMENT }; } /* (what the meshes hold, per layout: made, not live; tools) */
  }
  const U = geo.up;
  if (U.k === 0 && U.v === 0 && !geo.runs && layOf(geo) === 'far' && FAR_PIECES.k > 0 && geo.index.array.length) geo.runs = runs(geo.index.array, geo.idxCap ?? geo.index.array.length, A.position.array, 3, FAR_PIECES.k); /* (its pieces' object boxes, while the arrays are here: FAR_PIECES) */
  while (U.k <= L.length && budget > 0) {
    if (U.k === L.length) { const ix = geo.index; if (ix.array.length) { g.meshData(geo.id, 'index', splitAll(geo, ix.array)); budget -= ix.array.byteLength; S.uploadBytes += ix.array.byteLength; } sent(geo, ix); U.k++; continue; } /* (its records' runs, plain triangles first: FACADE) */
    const b = L[U.k], n = Math.min(geo.n - U.v, Math.max(1, Math.floor(budget / b.stride))), bytes = b.conv(b.name ? A[b.name].array : null, U.v, n, b.name ? A[b.name].rank : null);
    seen(geo, b, bytes, U.v, n); g.meshData(geo.id, U.k, bytes, U.v * b.stride); budget -= bytes.byteLength; S.uploadBytes += bytes.byteLength; U.v += n;
    if (U.v >= geo.n) { if (b.name) sent(geo, A[b.name]); U.k++; U.v = 0; }
  }
  if (U.k > L.length) { geo.ready = true; S.uploads++; }
  return budget;
}
/* what the facade outputs need from the vertices as they are sent (FACADE): the plain bit from atl, a damage slot from dmg */
function seen(geo, b, bytes, v0, n) { if (b.name === 'atl' && SPLIT.has(geo.layout)) plainBits(geo, bytes, v0, n); else if (b.name === 'dmg') dmgSeen(geo, bytes, n); }
// an attribute sent whole: its ranges written so far are in it; its array dropped unless the geo or it keeps it (the
// index list never kept: what's written into it later goes as puts, kept till the geo is in: ranges)
function sent(geo, a) { a.sent = true; a.clearUpdateRanges(); a.needsUpdate = !!a.puts?.length; if (a === geo.index || (!geo.keep && !a.keep)) { a.array = new a.array.constructor(0); if (a === geo.attributes.color) a.rank = null; } } /* (the shade bytes go with the colours: nothing writes them again, #642 city memory) */

// what's written into a geo's attributes and index since they were sent, as MESH_DATA: element ranges (cityBuild.js
// farPut, destruction.js setFlag), puts (CoreAttr.put), or the whole array (a write with no range: skyDmgSync)
function ranges(ctx, geo) {
  const g = ctx.gfx, S = ctx.stats, A = geo.attributes, L = LAYOUTS[layOf(geo)]; let touched = false;
  for (let k = 0; k <= L.length; k++) {
    const isI = k === L.length, b = L[k], a = isI ? geo.index : b.name ? A[b.name] : null; if (!a?.needsUpdate) continue;
    a.needsUpdate = false; touched = true;
    if (a.puts?.length) {
      for (const [start, src] of a.puts) {
        if (isI) {
          let v = src.BYTES_PER_ELEMENT === a.array.BYTES_PER_ELEMENT ? src : new a.array.constructor(src);
          if (geo.plain && SPLIT.has(geo.layout) && geo.farRun != null && start >= geo.farRun) addSeg(geo, { a: start, n: v.length, np: 0, bits: null, cum: null }); /* (#642 lod-far: a far list, not split) */
          else if (geo.plain && SPLIT.has(geo.layout) && !(start < (geo.unsplit || 0))) { const r = split(geo, v, start); addSeg(geo, r.seg); v = r.out; } /* (a run written whole: plain triangles first, FACADE; not a tall group's own levels, geo.unsplit: drawn whole) */
          g.meshData(geo.id, 'index', v, start * v.BYTES_PER_ELEMENT); S.rangeBytes += v.byteLength; S.ranges++;
        } else { const n = src.length / a.itemSize, bytes = b.conv(src, 0, n, a.rank, start); seen(geo, b, bytes, start, n); g.meshData(geo.id, k, bytes, start * b.stride); S.rangeBytes += bytes.byteLength; S.ranges++; }
      }
      a.puts.length = 0;
    }
    if (!isI && a.updateRanges.length) {
      for (const { start, count } of a.updateRanges) {
        const first = start / a.itemSize, n = count / a.itemSize, bytes = b.conv(a.array, first, n, a.rank);
        seen(geo, b, bytes, first, n); g.meshData(geo.id, k, bytes, first * b.stride); S.rangeBytes += bytes.byteLength; S.ranges++;
      }
    } else if (!isI && a.array.length === geo.n * a.itemSize && !a.updateRanges.length && a.whole) { const bytes = b.conv(a.array, 0, geo.n, a.rank); seen(geo, b, bytes, 0, geo.n); g.meshData(geo.id, k, bytes, 0); S.rangeBytes += bytes.byteLength; S.ranges++; }
    a.clearUpdateRanges(); a.whole = false;
    if (!isI && !geo.keep && !a.keep) a.array = new a.array.constructor(0); // (as Classic's onUpload: written again, it's made whole again by whoever writes, farPut / setFlag)
  }
  if (touched) for (const d of geo.users) ctx.R.dirty.add(d); /* (its split or damage carving may have changed: its drawables looked at again) */
  if (geo.free && geo.keep) { geo.keep = false; for (const [k, a] of Object.entries(A)) if (k !== 'dmg' && !a.keep) a.array = new a.array.constructor(0); A.color.rank = null; geo.plain = null; } // (a tall group's, its far copies made and copied: farFree) (#642 city memory: and the shade bytes and the plain bits, which only its far copies' vertices and index runs were sent through; the stack ranks stay with the dmg bytes, for damage)
}

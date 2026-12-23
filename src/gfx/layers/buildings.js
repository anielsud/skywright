// The city's buildings (#642): the draw side of realCity.js (the near city) and farCity.js (the far one), whose plain records
// (src/cityDraw.js) this layer hands to the render core.
//   meshes     one per record geo; its buffers come as the core holds them (LAYOUTS; the city's kernels write them so,
//              kern/cityOut.h bufsOut) and go in within a byte budget a frame; a geo's drawables are made once all of it is in
//   writes     what is written into a geo after that (CoreGeo.put: a tall group's far copies; flag: damage) goes as ranges
//   per frame  a drawable's visibility and draw range (the build side's choice), only for the records that changed
//              (CoreCity.dirty, geo.users; every record when a switch they share changes); the levels by distance behind that
//              choice are the core's (realCity.js levelsCore, gfx/core/citylod.inl), and so are the frustum test against each
//              drawable's own box, the near-first order (NEAR_FIRST) and the occlusion (gfx/core/occlusion.inl): boxes and
//              occluders are sent once a record is made, its occluders' switch and the damaged buildings when they change
// Programs (gfx/materials/facade_lean.mat, one output each, day and night). A cell's list has its plain triangles (roofs,
// walls above the ground floor: atlas code < 64) before its composed ones (ground floors), so a cell is two drawables, one of
// each program, with the same box, bounds and place in the order:
//   facade_lean_p    the plain ones      facade_lean_cut  the same of a geo with cut-out cells (frames, railings) or damage
//   facade_lean_gf   the composed ones   facade_lean      a tall group's own levels, either kind
//   facade_lean_fu   far lists: walls as whole quads
//   building_low_dd  a geo carved by damage, all of it
//   building_low_f / _fdd  roof furniture, an instance table and a material instance each; _fdd for a tank (its stand is cut
//                    out) or damage;  far_city_low  the far city
// The lean programs' atlas is the layer's own pass over the packed one (leanAtlas.js), again when it repaints. Above Low the
// outputs ending in _r: lit rooms behind the windows.
// Pieces: a cell is ~500 m across, and drawn whole its far triangles shade pixels its near ones then cover. It comes in pieces
// (kern/cityTall.h) that the core draws on their own, ranked, within NEAR_SPLIT.d of the camera, and by what's in view beyond;
// far cells and far sets by what's in view (DRAW_PARTS, gfx/core/drawbox.inl).
// Sub-layers (shown alone by their names): world.towns.city (cells, the groups' own levels, low tiles), .far (far cells and
// sets), .furn (roof furniture), farCity.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { BLD_U, FAC_UTEX, codeTable, DMG, DMG_SLOTS, DMG_HOLES } from '../../buildings.js';
import { NCELL, NFAC } from '../../facades.js';
import { LOW_ANISO } from '../../aniso.js';
import { FAR_ON } from '../../farCity.js';
import { SAMPLER } from '../gfx.js';
import { OCC } from '../../cityBuild.js';
import { LAYOUT } from '../../cityDraw.js';
import { worldBounds } from '../../occlusion.js';
import { leanAtlas, leanSize, LEAN_CELLS, LEAN_LAYERS } from './leanAtlas.js';
import { boxTo, CULL2 } from './pieces.js';
import { quats } from '../quats.js';
import { castersOf, shadowCfg } from '../quality.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.towns.city': [{ output: 'building_low_f', needs: ['city'] }, { output: 'building_low_fdd', needs: ['city'] }, { output: 'far_city_low', needs: ['city'], tiers: ['low'] }, { output: 'far_city_low_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_p', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_gf', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_fu', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_fu_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean_cut', needs: ['city'], tiers: ['low'] }, { output: 'facade_lean_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean_p_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean_gf_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'facade_lean_cut_r', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'building_low_dd', needs: ['city'] }],
};

export const ID = 'world.towns.city';
// each kind of drawable: its sub-layer (shown alone by parity.py); every drawable on BITS.world | BITS.city (the layer's
// own stats count by kind)
export const SUBS = { far: 'world.towns.city.far', furn: 'world.towns.city.furn', farcity: 'farCity' };
const KIND = { group: [ID], cell: [ID], low: [ID], far: [SUBS.far], fa: [SUBS.far], furn: [SUBS.furn], farcity: [SUBS.farcity] };
const UPLOAD = 6 << 20; // (bytes of mesh data a frame at most, at least a vertex)
const HELD = { city: null, gfx: null }; // (the city whose meshes are in the core; #642 keep meshes: the layer itself is kept for the World, life 'world', so a next create on the same city is only a layer made again on a kept World)
const SUB_CTX = {}; // (the sub-layers' contexts: shown or not)
const OCC_KINDS = new Set(['group', 'fa', 'cell', 'far', 'low', 'furn']); /* (what realCity.js occlude tests: the tall groups' own far level, far sets, cells, far cells, the low tiles' cells, roof furniture) */

export { quats };
// each kind of geo's buffers (cityDraw.js LAYOUT, in its order) as the materials' slots
const B = (slot, type, stride, normalized = false) => ({ slot, type, stride, normalized });
export const CITY = [B('position', 'i16x4', 8), B('tangents', 'i8x4', 4, true), B('uv0', 'f16x2', 4), B('custom0', 'u8x4', 4, true), B('custom1', 'u8x4', 4), B('custom2', 'u8x4', 4)];
const LAYOUTS = {
  city: CITY,
  far: [B('position', 'i16x4', 8), B('custom0', 'u8x4', 4, true), B('custom1', 'u8x4', 4, true)],
  unit: [B('position', 'f32x3', 12), B('tangents', 'i16x4', 8, true), B('uv0', 'f32x2', 8), B('custom0', 'u8x4', 4), B('custom1', 'f32x2', 8), B('custom2', 'u8x4', 4)],
};
/* (facade_lean* require uv1 only to carry an interpolant their vertex stage writes: the city's meshes declare it over uv0's own
   bytes, no memory, so Filament's 'missing required attributes' check passes: it was formatted ~40 times a second in flight) */
export const ATTRS = Object.fromEntries(Object.entries(LAYOUTS).map(([k, L]) => { const A = L.map((b, i) => ({ slot: b.slot, type: b.type, normalized: b.normalized, buffer: i, offset: 0, stride: b.stride }));
  if (k === 'city') A.push({ ...A[2], slot: 'uv1' }); return [k, A]; }));

/* the outputs a record draws with (above); above Low each with _r. Their material instances are made in this order, which is
   Filament's for two drawables of one ranked place: the walls before the ground floors they stand on */
const LEAN = { l: 'facade_lean', lp: 'facade_lean_p', g: 'facade_lean_gf', lk: 'facade_lean_cut', lf: 'facade_lean_fu' };
/* the buildings' relief above Low (realCity.js relPutCore: cornices, parapets, storefronts, sign boards, fire escapes), a run-time
   switch (src/gfxDiag.js): off, its records hidden */
export const RELIEF = { on: true };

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
for (const id of Object.values(SUBS)) registerLayer({ id, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world, create(ctx) { SUB_CTX[id] = ctx; }, dispose(ctx) { if (SUB_CTX[id] === ctx) delete SUB_CTX[id]; } });
const shown = (id) => (id === ID ? null : SUB_CTX[id] ? SUB_CTX[id].on : true);

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world | BITS.city,
  async create(ctx) {
    const city = ctx.flight?.world?.towns?.city, R = city?.core; if (!R) return; // (no city, or Classic's: nothing to draw)
    // (the meshes outlive a flight while its World does: a next flight on the same World makes only its drawables again.
    // Another World's are destroyed here)
    if (HELD.city && HELD.city !== city) { for (const geo of HELD.city.core.geos) if (geo.id) HELD.gfx.destroyMesh(geo.id); HELD.city = null; }
    HELD.city = city; HELD.gfx = ctx.gfx;
    ctx.city = city; ctx.R = R;
    const lr = leanTier(ctx.flight?.world?.qName), g = ctx.gfx, A = city.atlas, lk = Object.keys(LEAN);
    const [mFs, mFc, mD, mFar, ...mL] = await Promise.all(['building_low_f', 'building_low_fdd', 'building_low_dd', 'far_city_low' + lr, ...lk.map((k) => LEAN[k] + lr)].map((n) => ctx.material(n)));
    ctx.mFurn = [mFs, mFc]; const MI = (ctx.MI = { d: ctx.instance(mD) }); lk.forEach((k, i) => { MI[k] = ctx.instance(mL[i]); });
    ctx.leanMis = lk.map((k) => MI[k]); const mc = MI.d; ctx.mf = ctx.instance(mFar);
    const tex = (w, h, format, data, levels = 1) => { const id = ctx.texture({ width: w, height: h, format, levels }); g.textureData(id, data, { width: w, height: h }); return id; };
    const near = (ctx.near = SAMPLER.make({ min: 'nearest', mag: 'nearest' })), lvOf = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
    // solid: the packed atlas (colour + window/tint masks in alpha, buildings.js packAtlas: rows already bottom up as three
    // uploads a DataTexture), sRGB, mips, anisotropy 2 as LEAN_ANISO
    const pt = A.packTex, W = pt.image.width, H = pt.image.height;
    ctx.tMap = tex(W, H, 'srgba8', pt.image.data, lvOf(W, H)); g.generateMipmaps(ctx.tMap); ctx.mapVer = pt.version;
    ctx.aniso2 = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: 2 });
    // cut: the colour atlas (sRGB) and the data atlas (linear) as three uploads their canvases (flipped: rows bottom up),
    // mips, anisotropy 8 (buildingAtlas) capped at Low's LOW_ANISO, as three caps it in Classic (aniso.js: the cut walls drew at 8x
    // in New, up to 4x the texture lookups of Classic's at a slant; #642 pixel cost). (ctx.aniso8 keeps its name: the cut twins' sampler)
    ctx.tCol = tex(W, H, 'srgba8', canvasRows(A.map.image), lvOf(W, H)); ctx.tDat = tex(W, H, 'rgba8', canvasRows(A.data.image), lvOf(W, H));
    g.generateMipmaps(ctx.tCol); g.generateMipmaps(ctx.tDat); ctx.colVer = A.map.version; ctx.datVer = A.data.version;
    const aniso8 = (ctx.aniso8 = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: ctx.flight?.world?.qName === 'low' ? LOW_ANISO : 8 }));
    g.setTexture(mc, 'map', ctx.tCol, aniso8); g.setTexture(mc, 'tData', ctx.tDat, aniso8);
    ctx.tDmg = tex(1 + DMG_HOLES, DMG_SLOTS, 'rgba32f', DMG.data); ctx.dmgVer = DMG.tex.version; g.setTexture(mc, 'tDmg', ctx.tDmg, near);
    ctx.tAvg = tex(NCELL, A.avg.image.height, 'rgba8', A.avg.image.data); ctx.avgVer = A.avg.version;
    ctx.tFac = tex(2, NFAC, 'rgba32f', facHalves()); ctx.facVer = FAC_UTEX.version;
    ctx.codes = tex(NCELL, 2, 'rgba32f', codeTable()); ctx.one = tex(1, 1, 'rgba32f', new Float32Array(4)); ctx.one8 = tex(1, 1, 'rgba8', new Uint8Array(4));
    /* the lean facade's own atlas pass (leanAtlas.js): the packed atlas baked per code into a 2D array + lcodes; again when it repaints */
    ctx.tLean = leanTexture(ctx, A); ctx.tLc = tex(LEAN_CELLS, 2, 'rgba32f', new Float32Array(LEAN_CELLS * 8));
    leanBake(ctx, A); ctx.leanVer = pt.version;
    ctx.sLean = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', wrapS: 'repeat', wrapT: 'repeat', anisotropy: 2 });
    for (const m of ctx.leanMis) { g.setTexture(m, 'atlasA', ctx.tLean, ctx.sLean); g.setTexture(m, 'atlas2', ctx.one8, near); g.setTexture(m, 'lcodes', ctx.tLc, near); g.setTexture(m, 'tFacU', ctx.tFac, near); }
    g.setTexture(mc, 'tAvg', ctx.tAvg, near); g.setTexture(mc, 'tFacU', ctx.tFac, near); g.setTexture(mc, 'codes', ctx.codes, near); g.setTexture(mc, 'inst', ctx.one, near); g.setParam(mc, 'mapTransform', 'mat3', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    ctx.seenMi = new Map();
    ctx.live = new Set(); ctx.furn = new Set(); ctx.onK = {}; ctx.fullKey = null; ctx.vis = []; ctx.visOn = []; ctx.furnMis = new Set(); ctx.nf = NEAR_FIRST.on;
    ctx.occKey = ''; ctx.dk = new Map(); ctx.dsN = 0; ctx.dsFirst = null; ctx.oLive = []; ctx.oOn = []; /* (the occlusion's: settings sent, damage keys' numbers, damaged buildings seen) */
    const per = () => Object.fromEntries(Object.keys(KIND).map((k) => [k, 0]));
    ctx.relCast = castersOf(ctx.flight?.world?.qName).has(ID) && !!shadowCfg(ctx.flight?.world?.qName); /* (#642 Medium content: the relief's casting by distance, apply) */
    R.lod = { gfx: g, fresh: true }; /* (the city's distance levels decided by the core while the layer is up: realCity.js levelsCore; fresh: everything sent again) */
    R.dirty.clear();
    R.stats = ctx.stats = { meshes: 0, drawables: 0, uploads: 0, uploadBytes: 0, ranges: 0, rangeBytes: 0, pre: per(), preTris: per(), occluded: 0, furnParams: 0, ms: 0, twins: 0, full: 0, dirty: 0 }; /* (full: frames every record was looked at; dirty: records looked at on the others) */ /* (after the frustum test: the core's stats, layerVisible[5] with statsConfig culled) */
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
    for (const geo of R.touched) if (geo.ready) { writes(ctx, geo); R.touched.delete(geo); } // (what was written into them since)
    if (R.occAgain.length) { for (const d of R.occAgain) if (d.id && !d.dead) { occSend(ctx, d); R.dirty.add(d); } R.occAgain.length = 0; } /* (a far set's bounds made again, a tall group's cells made before their occluders were assigned: realCity.js; marked so their build-side visibility for them, OCC_LIVE, is sent again: occSend resets it) */
    S.ms += performance.now() - t0;
  },
  update(ctx, { camera }) {
    const R = ctx.R; if (!R || !camera) return;
    const t0 = performance.now(), g = ctx.gfx, S = ctx.stats, city = ctx.city, F = ctx.flight;
    const IP = instanceParams(R.emissiveK, 0), IPC = instanceParams(R.emissiveK, 0.5); // (the solid twins: alphaTest 0; the cut twins: 0.5)
    const sm = ctx.seenMi, seen = (m) => sm.get(m) || sm.set(m, {}).get(m), ipN = setChanged(g, ctx.MI.d, seen(ctx.MI.d), IPC);
    { const LP = leanParams(R.emissiveK); for (const m of ctx.leanMis) setChanged(g, m, seen(m), LP); }
    if (!ctx.farSet) { g.setParam(ctx.mf, 'diffuse', 'float3', [1, 1, 1]); ctx.farSet = true; }
    // (far_city_low: only its colour per instance; the rest global slots)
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
    /* (only the records whose state changed: what the build side changed (CoreCity.dirty), the drawables made since and the geos
       written into (geo.users: damage changes their program); every record when something they all depend on did: a
       sub-layer shown, the towns hidden from high up, a switch, damage made a geo cut) */
    key += `|${nf}|${DMG.ver}|${NEAR_SPLIT.on}|${NEAR_SPLIT.d}|${RELIEF.on}`;
    ctx.ip = IP; ctx.ipc = IPC; S.occluded = S.furnParams = 0;
    if (key !== ctx.fullKey) {
      ctx.fullKey = key; S.full++;
      for (const k in S.pre) { S.pre[k] = 0; S.preTris[k] = 0; }
      for (const d of ctx.live) { d.pc = null; apply(ctx, d, on); }
    } else {
      for (const d of R.dirty) if (d.id && ctx.live.has(d)) apply(ctx, d, on);
      S.dirty += R.dirty.size;
      /* (the window values changed: the roof furniture drawn sends them, as apply does) */
      if (ipN) for (const d of ctx.furn) if (d.sent === 1) S.furnParams += setChanged(g, d.mi, d.seen, d.cut ? IPC : IP);
    }
    R.dirty.clear();
    if (vis.length) g.visibility(vis, vo);
    if (oL.length) g.occLive(oL, oO);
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

/* the program of a record's drawable: plain, its plain walls' and roofs' triangles (else its composed ones', or all of it) */
function program(ctx, d, plain) {
  const M = ctx.MI, G = d.geo; if (d.kind === 'farcity') return ctx.mf;
  return G.dmgd ? M.d : d.kind === 'group' ? (G.cut ? M.lk : d.farList ? M.lf : M.l) : d.farList ? M.lf : plain ? (G.cut ? M.lk : M.lp) : M.g;
}
/* a record's changes sent: its program, what it draws, shown or not */
function apply(ctx, d, on) {
  const g = ctx.gfx, S = ctx.stats, tw = d.tw; let s = d.at, n = d.cnt;
  if (d.isInst) [s, n] = d.lods[d.far ? 1 : 0];
  else {
    const mi = program(ctx, d, d.plain); if (mi !== d.mi) { g.setMaterial(d.id, mi); d.mi = mi; } if (tw) { const m = program(ctx, d, true); if (m !== tw.mi) { g.setMaterial(tw.id, m); tw.mi = m; } }
    if (d.np < 0) { const o = Math.min(d.drawRange.start, d.cap); s = d.base + o; n = Math.max(0, Math.min(d.drawRange.count, d.cap - o)); } /* (a group's levels, a far city mesh's classes; a cell draws all of its list) */
  }
  const v = on[d.kind] && d.visible && n > 0 && (RELIEF.on || !d.rel); /* (occluded or not: the core's) */
  if (d.rel && ctx.relCast && !!d.castShadow !== d.sentCast) { d.sentCast = !!d.castShadow; g.castShadows(tw ? [d.id, tw.id] : [d.id], d.sentCast); } /* (a relief record casts within REL_SH of its cell only: realCity.js relStream; on a tier whose buildings cast) */
  if (d.occs && (d.visible ? 1 : 0) !== d.occLv) { d.occLv = d.visible ? 1 : 0; ctx.oLive.push(d.id); ctx.oOn.push(d.visible); } /* (its occluders count while the build side shows it) */
  if (d.pc) { S.pre[d.pc]--; S.preTris[d.pc] -= d.pt; d.pc = null; }
  if (v) {
    d.pc = d.kind; d.pt = ((n + (tw ? tw.cnt : 0)) / 3) * (d.isInst ? d.n : 1); S.pre[d.pc]++; S.preTris[d.pc] += d.pt; /* (submitted: before the core's frustum test) */
    if (s !== d.sentS || n !== d.sentN) { g.drawRange(d.id, s, n); d.sentS = s; d.sentN = n; } boxSend(g, d, d.box, ctx.nf); if (tw) boxSend(g, tw, d.box, ctx.nf);
    if (d.parts || d.sets) partsSend(ctx, d);
    if (d.kind === 'farcity' && d.farK !== (ctx.farY || 0)) { d.farK = ctx.farY || 0; const m = ctx.farY ? sunk(d.geo.m, ctx.farY) : d.geo.m; g.drawParts(d.id, d.geo.runs.map((q) => ({ offset: q.offset, count: q.count, box: boxTo(q.box, m) })), 0, { cull: true, gap: 4 * 480 }); } /* (its cull pieces, again when the far city sank) */
    if (d.isInst) S.furnParams += setChanged(g, d.mi, d.seen, d.cut ? ctx.ipc : ctx.ip); /* (its own material instance: the window values when they changed, while it's drawn) */
  }
  if ((v ? 1 : 0) !== d.sent) { d.sent = v ? 1 : 0; ctx.vis.push(d.id); ctx.visOn.push(v); if (tw) { ctx.vis.push(tw.id); ctx.visOn.push(v); } }
}
/* (#642 cull2) a roof furniture kind's instances (one instanced draw a tall group or low tile, ~500 m) in blocks of
   FURN_BLOCKS.size m squares, each with its box (INSTANCES_BLOCKS): the core draws the blocks in view only, still one
   draw. Before, 43-61% of the furniture's triangles were outside the frustum (vertcount.py). 0: off (the diagnostics) */
export const FURN_BLOCKS = { size: CULL2.on ? 64 : 0 };
/* (a far city mesh's cull pieces, 480 triangles each in its own order, come with it: kern/horizon.h; the core draws those in view) */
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
    d.late = d.kind === 'farcity'; /* (the far city's boxes: last in the world channel, not ranked: NEAR_FIRST) */
    const np = Math.max(0, d.np), two = np > 0 && np < d.cap, mk = (mi, offset, count) => g.createDrawable({ mesh: d.geo.id, mi, transform: d.late && ctx.farY ? sunk(d.geo.m, ctx.farY) : d.geo.m, order: d.late ? ORDER.world + 7 : ORDER.world, layers: bits, hidden: true, offset, count });
    d.plain = np === d.cap; d.mi = program(ctx, d, d.plain); d.at = two ? d.base + np : d.base; d.cnt = two ? d.cap - np : d.cap; d.id = mk(d.mi, d.at, d.cnt); d.sentS = d.at; d.sentN = d.cnt;
    if (two) { const mi = program(ctx, d, true); d.tw = { id: mk(mi, d.base, np), mi, cnt: np, sb: null }; S.twins++; } /* (its plain triangles; d.id its composed ones) */
  }
  d.sent = 0; d.sb = null; d.pc = null; d.partsK = null; d.farK = null; ctx.live.add(d); if (d.isInst) ctx.furn.add(d); ctx.R.dirty.add(d); S.drawables++; /* (looked at by the next update) */
  occSend(ctx, d);
}
/* the occlusion's: the bounds a drawable is tested by, its occluders (their damage keys as numbers) */
function occSend(ctx, d) {
  const g = ctx.gfx;
  if (OCC_KINDS.has(d.kind)) { const B = worldBounds(d); g.occDraw(d.id, B); if (d.tw) g.occDraw(d.tw.id, B); } /* (its plain half tested by the same bounds: the same answer; its occluders are the record's, d.id) */
  if (d.occs) { g.occBoxes(d.id, d.occs, (k) => dkNum(ctx, k)); d.occLv = -1; }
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
/* (gap: past the split's distance a cell's pieces, in view or not, are joined over up to this many triangles between them into
   one draw; gapF: a far list's, whose runs are shorter) */
const GAP = 300, GAP_F = 1200;
/* a record's pieces (kern/cityTall.h: ranges of the geo's list with their world boxes): a cell's, for each of its programs, or its
   far list's; a far set's, its cells' far lists (d.sets) */
const pieces = (L, P, w, k) => { for (let i = 0; i < P.n; i++) { const count = P.off[i * w + k + 1]; if (count > 0) L.push({ offset: P.off[i * w + k], count, box: P.box.subarray(i * 6, i * 6 + 6) }); } return L; };
function partsSend(ctx, d) {
  const near = d.farList ? 0 : NEAR_SPLIT.on ? NEAR_SPLIT.d : 0; if (d.partsK === near) return; d.partsK = near; ctx.stats.parts = (ctx.stats.parts || 0) + 1;
  const g = ctx.gfx, P = d.parts; if (d.farList) { const L = []; for (const q of d.sets || [P]) pieces(L, q, 2, 0); g.drawParts(d.id, L, 0, { cull: true, gap: GAP_F }); return; }
  const o = near > 0 ? { far: true, gap: GAP } : undefined, of = (plain) => (near > 0 ? pieces([], P, 4, plain ? 0 : 2) : []);
  g.drawParts(d.id, of(d.plain), near, o); if (d.tw) g.drawParts(d.tw.id, of(true), near, o);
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

// geo's next vertices (its mesh made first), budget bytes; its arrays let go once sent
function upload(ctx, geo, budget) {
  const g = ctx.gfx, S = ctx.stats, L = LAYOUTS[geo.layout], N = LAYOUT[geo.layout];
  if (!geo.up) {
    const b = geo.box, w = geo.wide ? 4 : 2;
    geo.id = g.createMesh({ vertexCount: geo.n, indexCount: geo.ni, indexType: geo.wide ? 'u32' : 'u16', attributes: ATTRS[geo.layout],
      aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2 + 1, (b[4] - b[1]) / 2 + 1, (b[5] - b[2]) / 2 + 1] } });
    geo.up = { k: 0, v: 0 }; S.meshes++;
    const m = ((S.mem ||= {})[geo.layout] ||= { geos: 0, v: 0, idx: 0, vBytes: 0, iBytes: 0 }); m.geos++; m.v += geo.n; m.idx += geo.ni; m.vBytes += geo.n * L.reduce((t, x) => t + x.stride, 0); m.iBytes += geo.ni * w; /* (what the meshes hold, per layout: made, not live; tools) */
  }
  const U = geo.up;
  while (U.k < L.length && budget > 0) {
    const a = geo.a[N[U.k]], st = L[U.k].stride, w = st / a.BYTES_PER_ELEMENT, n = Math.min(geo.n - U.v, Math.max(1, Math.floor(budget / st)));
    g.meshData(geo.id, U.k, a.subarray(U.v * w, (U.v + n) * w), U.v * st); budget -= n * st; S.uploadBytes += n * st; U.v += n; if (U.v >= geo.n) { U.k++; U.v = 0; }
  }
  if (U.k === L.length && budget > 0) { const I = geo.index; if (geo.ni) g.meshData(geo.id, 'index', I); budget -= I.byteLength; S.uploadBytes += I.byteLength; geo.a = geo.index = null; geo.ready = true; S.uploads++; }
  return budget;
}
// what was written into a geo since it was made (CoreGeo.put), in the order it was
function writes(ctx, geo) {
  const g = ctx.gfx, S = ctx.stats, L = LAYOUTS[geo.layout];
  for (const [k, first, d] of geo.puts) { g.meshData(geo.id, k, d, first * (k === 'index' ? d.BYTES_PER_ELEMENT : L[k].stride)); S.rangeBytes += d.byteLength; S.ranges++; }
  geo.puts.length = 0; for (const d of geo.users) ctx.R.dirty.add(d); /* (damage may have changed its program) */
}

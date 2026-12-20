// The city's buildings in New mode (#642 P2, P2b): the draw side of realCity.js (and farCity.js) for the render core.
// realCity.js (the build side: the city worker's arrays, the tall groups' merging, height levels and far copies, the low
// tiles' streaming, the far skyline's blocks, the roof furniture, CPU occlusion) and farCity.js (the far city's boxes
// and relief) fill plain records (src/cityDraw.js) instead of three meshes; this layer hands them to the core:
//   meshes     one per record geo, laid out per kind (cityDraw.js LAYOUT) as its material's slots:
//                city  a tall group's vertices with its room for the far copies, or a low tile's cell (building_low.mat):
//                      POSITION i16x4 (the writer's int16 xyz, PQ a metre, the scale in the transform, w = 1 padded here),
//                      TANGENTS i16x4 n (the int8 normal as Filament's tangent-frame quaternion, shortest arc from +Z),
//                      UV0 f16x2 (as it is), CUSTOM0 u8x4 n (colour, a = 255 padded), CUSTOM1 u8x4 (atl), CUSTOM2 u8x4 (dmg in x,
//                      a tall group's stack rank in y: realCity.js stackRanks)
//                sky   a far skyline block (skyline.js skyMerge): the same, POSITION f32x3 (metres about the block's middle)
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
//              lean sky: the core's global slots, frameGlobals.js)
//   per frame, in the core: the frustum test against each drawable's own box (Filament culls only by the mesh's box) and
//              the near-first priority (NEAR_FIRST), from the box sent once (DRAW_BOX, again when it changes); the
//              occlusion culling (realCity.js occlude and occlusion.js in Classic; gfx/core/occlusion.inl here): each
//              record's occluders (OCC_BOXES) and bounds (OCC_DRAW, occlusion.js worldBounds) sent once it is made, its
//              build-side visibility for its occluders (OCC_LIVE) and the damaged buildings (OCC_DEAD) when they change,
//              the switch (below OCC.h m over the ground) and settings (OCC_CONFIG) when they change
// Materials: building_low (Low's lean solid walls, no discard) and its cut-out twin building_low_dd (alpha test, tData,
// damage carving) for a geo with cut-out cells or damage, as Classic's useSolid; the roof furniture's instanced twins
// building_low_f / building_low_fdd (an instance table each, so a material instance each); far_city_low.
// Sub-layers (parity.py names; each a layer of its own here so it can be shown alone): world.towns.city (the near
// cells, the tall groups' own far level, the low tiles), world.towns.city.far (far cells and far sets),
// world.towns.city.sky (the far skyline's blocks), world.towns.city.furn (roof furniture), farCity (the far city).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { BLD_U, FAC_UTEX, codeTable, DMG, DMG_SLOTS, DMG_HOLES } from '../../buildings.js';
import { NCELL, NFAC } from '../../facades.js';
import { LOW_ANISO } from '../../aniso.js';
import { FAR_ON } from '../../farCity.js';
import { SAMPLER } from '../gfx.js';
import { OCC } from '../../cityBuild.js';
import { worldBounds } from '../../occlusion.js';

export const ID = 'world.towns.city';
// each kind of drawable: its sub-layer (shown alone by parity.py); every drawable on BITS.world | BITS.city (the layer's
// own stats count by kind)
export const SUBS = { far: 'world.towns.city.far', sky: 'world.towns.city.sky', furn: 'world.towns.city.furn', farcity: 'farCity' };
const KIND = { group: [ID], cell: [ID], low: [ID], far: [SUBS.far], fa: [SUBS.far], sky: [SUBS.sky], furn: [SUBS.furn], farcity: [SUBS.farcity] };
const UPLOAD = 6 << 20; // (bytes of mesh data a frame at most, at least a vertex)
const HELD = { city: null, gfx: null }; // (the city whose meshes are in the core)
const SUB_CTX = {}; // (the sub-layers' contexts: shown or not)
const OCC_KINDS = new Set(['group', 'fa', 'cell', 'far', 'low', 'furn']); /* (what realCity.js occlude tests: the tall groups' own far level, far sets, cells, far cells, the low tiles' cells, roof furniture) */

// the quaternion of the shortest arc from +Z to n (xyz, int8 or float): Filament's TANGENTS, i16x4 normalized
export function quats(N, first, n, out) {
  for (let v = 0; v < n; v++) {
    const i = (first + v) * 3; let x = N[i], y = N[i + 1], z = N[i + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const o = v * 4;
    if (z < -0.99999) { out[o] = 32767; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0; continue; }
    const s = Math.sqrt(2 + 2 * z); out[o] = Math.round((-y / s) * 32767); out[o + 1] = Math.round((x / s) * 32767); out[o + 2] = 0; out[o + 3] = Math.round(((1 + z) / s) * 32767);
  }
  return out;
}
// conversions of an attribute's vertices first .. first + n - 1 (a: its array) to a buffer's bytes
const pad16 = (a, first, n) => { const o = new Int16Array(n * 4); for (let v = 0; v < n; v++) { const i = (first + v) * 3; o[v * 4] = a[i]; o[v * 4 + 1] = a[i + 1]; o[v * 4 + 2] = a[i + 2]; o[v * 4 + 3] = 1; } return o; };
const pad8 = (a, first, n) => { const o = new Uint8Array(n * 4); for (let v = 0; v < n; v++) { const i = (first + v) * 3; o[v * 4] = a[i]; o[v * 4 + 1] = a[i + 1]; o[v * 4 + 2] = a[i + 2]; o[v * 4 + 3] = 255; } return o; };
const wide8 = (a, first, n) => { const o = new Uint8Array(n * 4); for (let v = 0; v < n; v++) o[v * 4] = a[first + v]; return o; };
// the dmg byte in x, the vertex's stack rank in y (realCity.js stackRanks: rk, from vertex r0; none: 0)
const dmgRank = (a, first, n, rk, r0 = first) => { const o = wide8(a, first, n); if (rk) for (let v = 0; v < n; v++) o[v * 4 + 1] = rk[r0 + v] || 0; return o; };
const asIs = (k) => (a, first, n) => a.subarray(first * k, (first + n) * k);
const tan = (a, first, n) => quats(a, first, n, new Int16Array(n * 4));
const zero4 = (a, first, n) => new Uint8Array(n * 4);
// per geo layout (cityDraw.js LAYOUT): its buffers, each { name: the build side's attribute (null: made here), slot,
// type, normalized, stride, conv }
const B = (name, slot, type, stride, conv, normalized = false) => ({ name, slot, type, stride, conv, normalized });
const CITY = [B('position', 'position', 'i16x4', 8, pad16), B('normal', 'tangents', 'i16x4', 8, tan, true), B('uv', 'uv0', 'f16x2', 4, asIs(2)),
  B('color', 'custom0', 'u8x4', 4, pad8, true), B('atl', 'custom1', 'u8x4', 4, asIs(4)), B('dmg', 'custom2', 'u8x4', 4, dmgRank)];
const LAYOUTS = {
  city: CITY,
  sky: [B('position', 'position', 'f32x3', 12, asIs(3)), ...CITY.slice(1)],
  far: [B('position', 'position', 'i16x4', 8, pad16), B('color', 'custom0', 'u8x4', 4, pad8, true), B('roof', 'custom1', 'u8x4', 4, pad8, true)],
  unit: [B('position', 'position', 'f32x3', 12, asIs(3)), B('normal', 'tangents', 'i16x4', 8, tan, true), B('uv', 'uv0', 'f32x2', 8, asIs(2)),
    B('fv', 'custom0', 'u8x4', 4, asIs(4)), B('fe', 'custom1', 'f32x2', 8, asIs(2)), B(null, 'custom2', 'u8x4', 4, zero4)],
};
const ATTRS = Object.fromEntries(Object.entries(LAYOUTS).map(([k, L]) => [k, L.map((b, i) => ({ slot: b.slot, type: b.type, normalized: b.normalized, buffer: i, offset: 0, stride: b.stride }))]));

// the values building_low still takes per material instance: its colours and the window lights (buildings.js BLD_U,
// updateBuildingLights), as three's uniforms carry them in Classic. The frame-wide fog, sun, sky light, exposure and
// lean-sky values are the core's global slots (frameGlobals.js; building_low.mat and far_city_low.mat are SG_GLOBALS 1)
function instanceParams(emissiveK, alphaTest) {
  return {
    diffuse: ['float3', [1, 1, 1]], emissive: ['float3', [emissiveK, emissiveK, emissiveK]],
    bld: ['float4', [BLD_U.uDay.value, BLD_U.uDark.value, alphaTest, 1]],
    uLit: ['float4', BLD_U.uLit.value.toArray()], uProf: ['float4', BLD_U.uProf.value.toArray()],
  };
}
// a parameter sent only when its value changed (seen: the instance's last values, by name)
function setChanged(g, mi, seen, P) {
  let n = 0; for (const k in P) { const [type, v] = P[k], o = seen[k]; if (o && o.length === v.length && o.every((x, i) => x === v[i])) continue; g.setParam(mi, k, type, v); seen[k] = v; n++; }
  return n;
}

// a canvas's pixels as three uploads a CanvasTexture (flipY: the bottom row first)
function canvasRows(cv) {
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
    const [mSolid, mCut, mFs, mFc, mFar] = await Promise.all(['building_low', 'building_low_dd', 'building_low_f', 'building_low_fdd', 'far_city_low'].map((n) => ctx.material(n))), g = ctx.gfx, A = city.atlas;
    ctx.mFurn = [mFs, mFc];
    const mi = (ctx.mi = ctx.instance(mSolid)), mc = (ctx.mc = ctx.instance(mCut)), mf = (ctx.mf = ctx.instance(mFar));
    const tex = (w, h, format, data, levels = 1) => { const id = ctx.texture({ width: w, height: h, format, levels }); g.textureData(id, data, { width: w, height: h }); return id; };
    const near = (ctx.near = SAMPLER.make({ min: 'nearest', mag: 'nearest' })), lvOf = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
    // solid: the packed atlas (colour + window/tint masks in alpha, buildings.js packAtlas: rows already bottom up as three
    // uploads a DataTexture), sRGB, mips, anisotropy 2 as LEAN_ANISO
    const pt = A.packTex, W = pt.image.width, H = pt.image.height;
    ctx.tMap = tex(W, H, 'srgba8', pt.image.data, lvOf(W, H)); g.generateMipmaps(ctx.tMap); ctx.mapVer = pt.version;
    ctx.aniso2 = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: 2 });
    g.setTexture(mi, 'map', ctx.tMap, ctx.aniso2);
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
    for (const m of [mi, mc]) { g.setTexture(m, 'tAvg', ctx.tAvg, near); g.setTexture(m, 'tFacU', ctx.tFac, near); g.setTexture(m, 'codes', ctx.codes, near); g.setTexture(m, 'inst', ctx.one, near); g.setParam(m, 'mapTransform', 'mat3', [1, 0, 0, 0, 1, 0, 0, 0, 1]); }
    // (the samplers the solid variant doesn't read: a texel each)
    g.setTexture(mi, 'tData', ctx.one8, near); g.setTexture(mi, 'tDmg', ctx.one, near);
    ctx.live = new Set(); ctx.vis = []; ctx.visOn = []; ctx.furnMis = new Set(); ctx.nf = NEAR_FIRST.on;
    ctx.occKey = ''; ctx.dk = new Map(); ctx.dsN = 0; ctx.dsFirst = null; ctx.oLive = []; ctx.oOn = []; /* (the occlusion's: settings sent, damage keys' numbers, damaged buildings seen) */
    const per = () => Object.fromEntries(Object.keys(KIND).map((k) => [k, 0]));
    R.stats = ctx.stats = { meshes: 0, drawables: 0, uploads: 0, uploadBytes: 0, ranges: 0, rangeBytes: 0, pre: per(), preTris: per(), occluded: 0, furnParams: 0, ms: 0 }; /* (after the frustum test: the core's stats, layerVisible[5] with statsConfig culled) */
  },
  /* (every page frame, drawn or not: the city's streaming, so it keeps its pace while the GPU is behind, layers.js) */
  stream(ctx, { camera }) {
    const R = ctx.R; if (!R || !camera) return;
    const t0 = performance.now(), g = ctx.gfx, S = ctx.stats, city = ctx.city;
    // the atlas repainted (the photos in), a cell's averages, facade programs made since: uploaded again
    const A = city.atlas;
    if (A.packTex.version !== ctx.mapVer) { const p = A.packTex.image; g.textureData(ctx.tMap, p.data, { width: p.width, height: p.height }); g.generateMipmaps(ctx.tMap); ctx.mapVer = A.packTex.version; }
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
    if (R.occAgain.length) { for (const d of R.occAgain) if (d.id && !d.dead) occSend(ctx, d); R.occAgain.length = 0; } /* (a far set's bounds made again, a tall group's cells made before their occluders were assigned: realCity.js) */
    S.ms += performance.now() - t0;
  },
  update(ctx, { camera }) {
    const R = ctx.R; if (!R || !camera) return;
    const t0 = performance.now(), g = ctx.gfx, S = ctx.stats, city = ctx.city, F = ctx.flight;
    const IP = instanceParams(R.emissiveK, 0), IPC = instanceParams(R.emissiveK, 0.5); // (the solid twins: alphaTest 0; the cut twins: 0.5)
    setChanged(g, ctx.mi, (ctx.seenI ||= {}), IP); setChanged(g, ctx.mc, (ctx.seenC ||= {}), IPC);
    if (!ctx.farSet) { g.setParam(ctx.mf, 'diffuse', 'float3', [1, 1, 1]); ctx.farSet = true; } // (far_city_low: only its colour per instance; the rest global slots)
    // visibility and draw ranges, changed ones only
    // (World.highHide: from high up the towns aren't drawn (three's scene.onBeforeRender, not run in New mode), the far
    // city sinks into the ground (its group's y) and then isn't drawn either (farGone))
    const W = F.world, towns = city.group?.visible !== false && W.towns?.group?.visible !== false && !W.high, farOn = FAR_ON.on && W.group?.visible !== false && !(W.high && W.farGone);
    const fy = city.far?.group?.position?.y || 0;
    if (fy !== (ctx.farY || 0)) { ctx.farY = fy; const ids = [], M = []; for (const d of ctx.live) if (d.kind === 'farcity') { ids.push(d.id); M.push(...sunk(d.geo.m, fy)); } if (ids.length) g.xformList(ids, M); }
    const on = {}; for (const [k, [id]] of Object.entries(KIND)) on[k] = (id === ID ? ctx.on : shown(id)) && (k === 'farcity' ? farOn : towns);
    /* (the frustum test and the near-first priority are the core's, per frame from the camera, on each drawable's box
       sent once and again when it changes: DRAW_BOX, gfx/core/drawbox.inl. NEAR_FIRST switched: every box again) */
    occFrame(ctx, camera, W);
    const vis = ctx.vis, vo = ctx.visOn, nf = NEAR_FIRST.on, oL = ctx.oLive, oO = ctx.oOn; vis.length = vo.length = oL.length = oO.length = 0;
    if (nf !== ctx.nf) { ctx.nf = nf; for (const d of ctx.live) d.sb = null; }
    for (const k in S.pre) { S.pre[k] = 0; S.preTris[k] = 0; } S.occluded = S.furnParams = 0;
    for (const d of ctx.live) {
      let s, n;
      if (d.isInst) { const L = d.lods[d.far ? 1 : 0]; s = L[0]; n = L[1]; }
      else {
        const want = d.kind === 'farcity' ? ctx.mf : d.geo.attributes.dmg?.cut ? ctx.mc : ctx.mi; if (want !== d.mi) { g.setMaterial(d.id, want); d.mi = want; } /* (cut cells or damage since: the cut twin, as useSolid) */
        s = Math.min(d.drawRange.start, d.cap); n = Math.max(0, Math.min(d.drawRange.count, d.cap - s)); s += d.base;
      }
      let v = on[d.kind] && d.visible && n > 0; /* (occluded or not: the core's, OCC_*) */
      if (d.occs && (d.visible ? 1 : 0) !== d.occLv) { d.occLv = d.visible ? 1 : 0; oL.push(d.id); oO.push(d.visible); } /* (its occluders count while the build side shows it: realCity.js occlude's o.m.visible) */
      if (v) {
        S.pre[d.kind]++; S.preTris[d.kind] += (n / 3) * (d.isInst ? d.n : 1); /* (submitted: before the core's frustum test) */
        if (s !== d.sentS || n !== d.sentN) { g.drawRange(d.id, s, n); d.sentS = s; d.sentN = n; }
        const b = d.box, o = d.sb; if (!o || o[0] !== b[0] || o[1] !== b[1] || o[2] !== b[2] || o[3] !== b[3] || o[4] !== b[4] || o[5] !== b[5]) { g.drawBox(d.id, b, { cull: true, nearFirst: nf }); d.sb = [b[0], b[1], b[2], b[3], b[4], b[5]]; }
        if (d.isInst) S.furnParams += setChanged(g, d.mi, (d.seen ||= {}), d.cut ? IPC : IP); // (its own material instance: the window values when they changed, while it's drawn)
      }
      if ((v ? 1 : 0) !== d.sent) { vis.push(d.id); vo.push(v); d.sent = v ? 1 : 0; }
    }
    if (vis.length) g.visibility(vis, vo);
    if (oL.length) g.occLive(oL, oO);
    S.ms += performance.now() - t0;
  },
  dispose(ctx) { /* (the drawables and the roof furniture's instances and material instances; the meshes stay with the World's records: HELD) */
    if (!ctx.live) return;
    for (const d of ctx.live) if (d.id) unmake(ctx, d);
    for (const d of ctx.R.draws) { d.id = 0; d.sent = -1; d.sentS = d.sentN = -1; } ctx.R.made = [...ctx.R.draws]; /* (a next flight on the same World: made again) */
  },
});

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
    g.instanceData(d.ins, 0, d.n, 7, d.rec); S.uploadBytes += d.rec.byteLength;
    d.sentS = L[0]; d.sentN = L[1];
  } else {
    d.mi = d.kind === 'farcity' ? ctx.mf : d.geo.attributes.dmg?.cut ? ctx.mc : ctx.mi;
    d.id = g.createDrawable({ mesh: d.geo.id, mi: d.mi, transform: d.kind === 'farcity' && ctx.farY ? sunk(d.geo.m, ctx.farY) : d.geo.m, order: ORDER.world, layers: bits, hidden: true, offset: d.base, count: d.cap });
    d.sentS = d.base; d.sentN = d.cap;
  }
  d.sent = 0; d.sb = null; ctx.live.add(d); S.drawables++;
  occSend(ctx, d);
}
/* the occlusion's: the bounds a drawable is tested by, its occluders (their damage keys as numbers) */
function occSend(ctx, d) {
  const g = ctx.gfx;
  if (OCC_KINDS.has(d.kind)) g.occDraw(d.id, worldBounds(d));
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
/* (the rings: 0 inside, else min(7, 1 + floor(log2(1 + r / 64))), worked out by the core every frame: DRAW_BOX's
   SG_BOX_NEAR_FIRST, gfx/core/drawbox.inl) */
export const NEAR_FIRST = { on: true }; /* (off: every drawable at priority 0, Filament's own order: src/gfxDiag.js 'B centre order') */
const sunk = (m, y) => { const o = m.slice(); o[13] += y; return o; }; // (a far city mesh's transform, its group sunk y m: World.highHide)
function unmake(ctx, d) {
  const g = ctx.gfx;
  if (d.ins) { g.destroyInstances(d.ins); d.ins = 0; }
  g.destroyDrawable(d.id); d.id = 0;
  if (d.isInst && d.mi) { g.destroyInstance(d.mi); ctx.furnMis.delete(d.mi); d.mi = 0; }
}

// geo's next ranges (MESH_CREATE first), budget bytes, vertex-aligned (a buffer over several frames when it's big); the
// build side's array of each dropped once sent unless kept
function upload(ctx, geo, budget) {
  const g = ctx.gfx, S = ctx.stats, A = geo.attributes, L = LAYOUTS[geo.layout];
  if (!geo.up) {
    const b = geo.box, ix = geo.index.array, ni = geo.idxCap ?? ix.length;
    geo.id = g.createMesh({ vertexCount: geo.n, indexCount: ni, indexType: ix.BYTES_PER_ELEMENT === 4 ? 'u32' : 'u16', attributes: ATTRS[geo.layout],
      aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2 + 1, (b[4] - b[1]) / 2 + 1, (b[5] - b[2]) / 2 + 1] } });
    geo.up = { k: 0, v: 0 }; S.meshes++;
  }
  const U = geo.up;
  while (U.k <= L.length && budget > 0) {
    if (U.k === L.length) { const ix = geo.index; if (ix.array.length) { g.meshData(geo.id, 'index', ix.array); budget -= ix.array.byteLength; S.uploadBytes += ix.array.byteLength; } sent(geo, ix); U.k++; continue; }
    const b = L[U.k], n = Math.min(geo.n - U.v, Math.max(1, Math.floor(budget / b.stride))), bytes = b.conv(b.name ? A[b.name].array : null, U.v, n, b.name ? A[b.name].rank : null);
    g.meshData(geo.id, U.k, bytes, U.v * b.stride); budget -= bytes.byteLength; S.uploadBytes += bytes.byteLength; U.v += n;
    if (U.v >= geo.n) { if (b.name) sent(geo, A[b.name]); U.k++; U.v = 0; }
  }
  if (U.k > L.length) { geo.ready = true; S.uploads++; }
  return budget;
}
// an attribute sent whole: its ranges written so far are in it; its array dropped unless the geo or it keeps it (the
// index list never kept: what's written into it later goes as puts, kept till the geo is in: ranges)
function sent(geo, a) { a.sent = true; a.clearUpdateRanges(); a.needsUpdate = !!a.puts?.length; if (a === geo.index || (!geo.keep && !a.keep)) a.array = new a.array.constructor(0); }

// what's written into a geo's attributes and index since they were sent, as MESH_DATA: element ranges (cityBuild.js
// farPut, destruction.js setFlag), puts (CoreAttr.put), or the whole array (a write with no range: skyDmgSync)
function ranges(ctx, geo) {
  const g = ctx.gfx, S = ctx.stats, A = geo.attributes, L = LAYOUTS[geo.layout];
  for (let k = 0; k <= L.length; k++) {
    const isI = k === L.length, b = L[k], a = isI ? geo.index : b.name ? A[b.name] : null; if (!a?.needsUpdate) continue;
    a.needsUpdate = false;
    if (a.puts?.length) {
      for (const [start, src] of a.puts) {
        if (isI) { const v = src.BYTES_PER_ELEMENT === a.array.BYTES_PER_ELEMENT ? src : new a.array.constructor(src); g.meshData(geo.id, 'index', v, start * v.BYTES_PER_ELEMENT); S.rangeBytes += v.byteLength; S.ranges++; }
        else { const n = src.length / a.itemSize, bytes = b.conv(src, 0, n, a.rank, start); g.meshData(geo.id, k, bytes, start * b.stride); S.rangeBytes += bytes.byteLength; S.ranges++; }
      }
      a.puts.length = 0;
    }
    if (!isI && a.updateRanges.length) {
      for (const { start, count } of a.updateRanges) {
        const first = start / a.itemSize, n = count / a.itemSize, bytes = b.conv(a.array, first, n, a.rank);
        g.meshData(geo.id, k, bytes, first * b.stride); S.rangeBytes += bytes.byteLength; S.ranges++;
      }
    } else if (!isI && a.array.length === geo.n * a.itemSize && !a.updateRanges.length && a.whole) { const bytes = b.conv(a.array, 0, geo.n, a.rank); g.meshData(geo.id, k, bytes, 0); S.rangeBytes += bytes.byteLength; S.ranges++; }
    a.clearUpdateRanges(); a.whole = false;
    if (!isI && !geo.keep && !a.keep) a.array = new a.array.constructor(0); // (as Classic's onUpload: written again, it's made whole again by whoever writes, farPut / setFlag)
  }
  if (geo.free && geo.keep) { geo.keep = false; for (const [k, a] of Object.entries(A)) if (k !== 'dmg' && !a.keep) a.array = new a.array.constructor(0); } // (a tall group's, its far copies made and copied: farFree)
}

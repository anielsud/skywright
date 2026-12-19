// The city's buildings in New mode (#642 P2): the draw side of realCity.js for the render core. realCity.js (the build
// side: the city worker's arrays, the tall groups' merging and height levels, the low tiles' streaming, CPU occlusion)
// fills plain records (src/cityDraw.js) instead of three meshes; this layer hands them to the core:
//   meshes     one per record geo (a tall group's vertices with its room for the far copies, or a low tile's cell), the
//              writer's arrays laid out as building_low's slots (gfx/materials/building_low.mat header):
//                POSITION  i16x4   the writer's int16 xyz (PQ a metre, the scale in the transform), w = 1 (padded here)
//                TANGENTS  i16x4 n the writer's int8 normal as Filament's tangent-frame quaternion (shortest arc from +Z)
//                UV0       f16x2   the writer's half floats as they are
//                CUSTOM0   u8x4 n  colour (tint) rgb, a = 255 (padded here)
//                CUSTOM1   u8x4    atl as it is
//                CUSTOM2   u8x4    dmg in x (widened here)
//              uploaded a buffer at a time within a byte budget a frame; a geo's drawables made once all of it is in;
//              the writer's arrays dropped as each buffer is sent (as Classic's onUpload does), unless written again
//   ranges     what realCity writes into a geo after that (the far copies, farPut; damage flags, destruction.js setFlag)
//              goes as in-place MESH_DATA byte ranges, converted the same way
//   per frame  each drawable's visibility (realCity's choice, its occlusion, the layer shown, the towns' group, and a
//              frustum test against its own box: the core culls only by the mesh's box, a whole tall group's for a cell)
//              and draw range (the height levels), only when changed; the frame-wide fog, light and window values as
//              parameters of the one material instance (few instances: global slots are a follow-up, LAYERS.md)
// Materials: building_low (Low's lean solid walls, no discard) and its cut-out twin building_low_dd (alpha test, tData,
// damage carving) for a geo with cut-out cells or damage, as Classic's useSolid. Not ported yet: roof furniture, far cells, the far skyline, the far city, relief (src/gfx/LAYERS.md "Buildings").
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { FOG } from '../../shaders.js';
import { BLD_U, FAC_UTEX, codeTable, DMG, DMG_SLOTS, DMG_HOLES } from '../../buildings.js';
import { NCELL, NFAC } from '../../facades.js';
import { SAMPLER } from '../gfx.js';

export const ID = 'world.towns.city';
export const SUB = { group: 16, cell: 32, low: 64 }; // (layer bits besides BITS.world: the core's stats per bit, per kind of drawable)
const UPLOAD = 6 << 20; // (bytes of mesh data a frame at most, at least one buffer)
const HELD = { city: null, gfx: null }; // (the city whose meshes are in the core)

// the quaternion of the shortest arc from +Z to n (int8 xyz): Filament's TANGENTS, i16x4 normalized
function quats(N, first, n, out) {
  for (let v = 0; v < n; v++) {
    const i = (first + v) * 3; let x = N[i], y = N[i + 1], z = N[i + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const o = v * 4;
    if (z < -0.99999) { out[o] = 32767; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0; continue; }
    const s = Math.sqrt(2 + 2 * z); out[o] = Math.round((-y / s) * 32767); out[o + 1] = Math.round((x / s) * 32767); out[o + 2] = 0; out[o + 3] = Math.round(((1 + z) / s) * 32767);
  }
  return out;
}
// buffer k's bytes for vertices first .. first + n - 1 (k: 0 position, 1 tangents, 2 uv, 3 colour, 4 atl, 5 dmg)
const BUF = ['position', 'normal', 'uv', 'color', 'atl', 'dmg'], STRIDE = [8, 8, 4, 4, 4, 4];
function bufferBytes(A, k, first, n) {
  const a = A[BUF[k]].array;
  switch (k) {
    case 0: { const o = new Int16Array(n * 4); for (let v = 0; v < n; v++) { const i = (first + v) * 3; o[v * 4] = a[i]; o[v * 4 + 1] = a[i + 1]; o[v * 4 + 2] = a[i + 2]; o[v * 4 + 3] = 1; } return o; }
    case 1: return quats(a, first, n, new Int16Array(n * 4));
    case 2: return a.subarray(first * 2, (first + n) * 2);
    case 3: { const o = new Uint8Array(n * 4); for (let v = 0; v < n; v++) { const i = (first + v) * 3; o[v * 4] = a[i]; o[v * 4 + 1] = a[i + 1]; o[v * 4 + 2] = a[i + 2]; o[v * 4 + 3] = 255; } return o; }
    case 4: return a.subarray(first * 4, (first + n) * 4);
    default: { const o = new Uint8Array(n * 4); for (let v = 0; v < n; v++) o[v * 4] = a[first + v]; return o; }
  }
}
const ATTRS = [
  { slot: 'position', type: 'i16x4', buffer: 0, offset: 0, stride: 8 }, { slot: 'tangents', type: 'i16x4', normalized: true, buffer: 1, offset: 0, stride: 8 },
  { slot: 'uv0', type: 'f16x2', buffer: 2, offset: 0, stride: 4 }, { slot: 'custom0', type: 'u8x4', normalized: true, buffer: 3, offset: 0, stride: 4 },
  { slot: 'custom1', type: 'u8x4', buffer: 4, offset: 0, stride: 4 }, { slot: 'custom2', type: 'u8x4', buffer: 5, offset: 0, stride: 4 },
];

// the frame-wide values building_low reads (per material instance for now): params/fog.params, params/light.params, and
// the window lights (buildings.js BLD_U, updateBuildingLights), as three's uniforms carry them in Classic
const v3 = (v) => [v.x, v.y, v.z], c3 = (c, k = 1) => [c.r * k, c.g * k, c.b * k];
function frameParams(F, emissiveK) {
  const w = F.world, fog = F.scene.fog, P = {}, sun = w.sun, hemi = w.hemi, e = new THREE.Vector3(), t = new THREE.Vector3();
  P.fogLin = ['float4', [...(fog ? c3(fog.color) : [0, 0, 0]), fog ? fog.near : 0]];
  P.fogMode = ['float4', [fog ? fog.far : 1, FOG.fogLite.value, FOG.fogLE0.value, 0]];
  P.fogSun = ['float4', [...v3(FOG.fogSunDir.value), 0]];
  for (const k of ['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLExt', 'fogLGlow']) P[k] = ['float3', v3(FOG[k].value)];
  P.fogLSF = ['float4', [FOG.fogLSunH.value.x, FOG.fogLSunH.value.y, FOG.fogLF.value.x, FOG.fogLF.value.y]];
  P.fogLH = ['float4', FOG.fogLH.value.toArray()];
  // (three's lights in world space: a directional light's direction its position less its target's, a hemisphere's its
  // position; colours times intensity, as three's light uniforms; no light: none)
  if (sun?.visible) { e.setFromMatrixPosition(sun.matrixWorld); t.setFromMatrixPosition(sun.target.matrixWorld); P.sunDir = ['float3', v3(e.sub(t).normalize())]; P.sunColor = ['float3', c3(sun.color, sun.intensity)]; }
  else { P.sunDir = ['float3', [0, 1, 0]]; P.sunColor = ['float3', [0, 0, 0]]; }
  if (hemi?.visible) { P.hemiDir = ['float3', v3(e.setFromMatrixPosition(hemi.matrixWorld).normalize())]; P.hemiSky = ['float3', c3(hemi.color, hemi.intensity)]; P.hemiGround = ['float3', c3(hemi.groundColor, hemi.intensity)]; }
  else { P.hemiDir = ['float3', [0, 1, 0]]; P.hemiSky = P.hemiGround = ['float3', [0, 0, 0]]; }
  const amb = [0, 0, 0]; for (const o of F.scene.children) if (o.isAmbientLight && o.visible) { amb[0] += o.color.r * o.intensity; amb[1] += o.color.g * o.intensity; amb[2] += o.color.b * o.intensity; }
  P.ambient = ['float3', amb];
  P.exposure = ['float', 1]; // (main.js: renderer.toneMappingExposure is 1, never changed)
  P.diffuse = ['float3', [1, 1, 1]]; P.emissive = ['float3', [emissiveK, emissiveK, emissiveK]];
  P.bld = ['float4', [BLD_U.uDay.value, BLD_U.uDark.value, 0, 1]]; // (alphaTest 0: the solid twin)
  P.uLit = ['float4', BLD_U.uLit.value.toArray()]; P.uProf = ['float4', BLD_U.uProf.value.toArray()];
  P.leanK = ['float4', BLD_U.uLeanK.value.toArray()]; P.leanSky = ['float3', c3(BLD_U.uLeanSky.value)];
  return P;
}

// a canvas's pixels as three uploads a CanvasTexture (flipY: the bottom row first)
function canvasRows(cv) {
  const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 4), row = w * 4;
  for (let y = 0; y < h; y++) out.set(d.subarray(y * row, (y + 1) * row), (h - 1 - y) * row);
  return out;
}
// the facade programs' words (FAC_UTEX, RGBA32UI 1 x NFAC) as building_low's float table: texel 0 the low halves, 1 the high
function facHalves() {
  const U = FAC_UTEX.image.data, out = new Float32Array(NFAC * 2 * 4);
  for (let r = 0; r < NFAC; r++) for (let c = 0; c < 4; c++) { const w = U[r * 4 + c]; out[r * 8 + c] = w & 0xffff; out[r * 8 + 4 + c] = w >>> 16; }
  return out;
}

registerLayer({
  id: ID, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const city = ctx.flight?.world?.towns?.city, R = city?.core; if (!R) return; // (no city, or Classic's: nothing to draw)
    // (the meshes outlive a flight while its World does: a next flight on the same World makes only its drawables again.
    // Another World's are destroyed here)
    if (HELD.city && HELD.city !== city) { for (const geo of HELD.city.core.geos) if (geo.id) HELD.gfx.destroyMesh(geo.id); HELD.city = null; }
    HELD.city = city; HELD.gfx = ctx.gfx;
    ctx.city = city; ctx.R = R;
    // two material instances, as Classic's twins (buildings.js useSolid): building_low (the solid walls: the packed atlas,
    // no discard) and building_low_dd (a geo with cut-out cells or damage: the colour atlas and tData, alpha test, damage)
    const [mSolid, mCut] = await Promise.all([ctx.material('building_low'), ctx.material('building_low_dd')]), g = ctx.gfx, A = city.atlas;
    const mi = (ctx.mi = ctx.instance(mSolid)), mc = (ctx.mc = ctx.instance(mCut));
    const tex = (w, h, format, data, levels = 1) => { const id = ctx.texture({ width: w, height: h, format, levels }); g.textureData(id, data, { width: w, height: h }); return id; };
    const near = SAMPLER.make({ min: 'nearest', mag: 'nearest' }), lvOf = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
    // solid: the packed atlas (colour + window/tint masks in alpha, buildings.js packAtlas: rows already bottom up as three
    // uploads a DataTexture), sRGB, mips, anisotropy 2 as LEAN_ANISO
    const pt = A.packTex, W = pt.image.width, H = pt.image.height;
    ctx.tMap = tex(W, H, 'srgba8', pt.image.data, lvOf(W, H)); g.generateMipmaps(ctx.tMap); ctx.mapVer = pt.version;
    g.setTexture(mi, 'map', ctx.tMap, SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: 2 }));
    // cut: the colour atlas (sRGB) and the data atlas (linear) as three uploads their canvases (flipped: rows bottom up),
    // mips, anisotropy 8 (buildingAtlas)
    ctx.tCol = tex(W, H, 'srgba8', canvasRows(A.map.image), lvOf(W, H)); ctx.tDat = tex(W, H, 'rgba8', canvasRows(A.data.image), lvOf(W, H));
    g.generateMipmaps(ctx.tCol); g.generateMipmaps(ctx.tDat); ctx.colVer = A.map.version; ctx.datVer = A.data.version;
    const aniso8 = SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: 8 });
    g.setTexture(mc, 'map', ctx.tCol, aniso8); g.setTexture(mc, 'tData', ctx.tDat, aniso8);
    ctx.tDmg = tex(1 + DMG_HOLES, DMG_SLOTS, 'rgba32f', DMG.data); ctx.dmgVer = DMG.tex.version; g.setTexture(mc, 'tDmg', ctx.tDmg, near);
    ctx.tAvg = tex(NCELL, A.avg.image.height, 'rgba8', A.avg.image.data); ctx.avgVer = A.avg.version;
    ctx.tFac = tex(2, NFAC, 'rgba32f', facHalves()); ctx.facVer = FAC_UTEX.version;
    const codes = tex(NCELL, 2, 'rgba32f', codeTable()), one = tex(1, 1, 'rgba32f', new Float32Array(4));
    for (const m of [mi, mc]) { g.setTexture(m, 'tAvg', ctx.tAvg, near); g.setTexture(m, 'tFacU', ctx.tFac, near); g.setTexture(m, 'codes', codes, near); g.setTexture(m, 'inst', one, near); g.setParam(m, 'mapTransform', 'mat3', [1, 0, 0, 0, 1, 0, 0, 0, 1]); }
    // (the samplers the solid variant doesn't read: a texel each)
    g.setTexture(mi, 'tData', tex(1, 1, 'rgba8', new Uint8Array(4)), near); g.setTexture(mi, 'tDmg', one, near);
    ctx.live = new Set(); ctx.vis = []; ctx.visOn = []; ctx.fr = new THREE.Frustum(); ctx.pm = new THREE.Matrix4();
    R.stats = ctx.stats = { meshes: 0, drawables: 0, uploads: 0, uploadBytes: 0, ranges: 0, rangeBytes: 0, drawn: { group: 0, cell: 0, low: 0 }, tris: { group: 0, cell: 0, low: 0 }, culled: 0, occluded: 0, ms: 0 };
  },
  update(ctx, { camera }) {
    const R = ctx.R; if (!R || !camera) return;
    const t0 = performance.now(), g = ctx.gfx, S = ctx.stats, city = ctx.city, F = ctx.flight;
    const FP = frameParams(F, R.emissiveK);
    for (const [k, [type, v]] of Object.entries(FP)) g.setParam(ctx.mi, k, type, v);
    FP.bld[1][2] = 0.5; for (const [k, [type, v]] of Object.entries(FP)) g.setParam(ctx.mc, k, type, v); /* (the cut twin: alphaTest 0.5) */
    // the atlas repainted (the photos in), a cell's averages, facade programs made since: uploaded again
    const A = city.atlas;
    if (A.packTex.version !== ctx.mapVer) { const p = A.packTex.image; g.textureData(ctx.tMap, p.data, { width: p.width, height: p.height }); g.generateMipmaps(ctx.tMap); ctx.mapVer = A.packTex.version; }
    if (A.avg.version !== ctx.avgVer) { g.textureData(ctx.tAvg, A.avg.image.data, { width: NCELL, height: A.avg.image.height }); ctx.avgVer = A.avg.version; }
    if (A.map.version !== ctx.colVer) { g.textureData(ctx.tCol, canvasRows(A.map.image), { width: A.map.image.width, height: A.map.image.height }); g.generateMipmaps(ctx.tCol); ctx.colVer = A.map.version; }
    if (A.data.version !== ctx.datVer) { g.textureData(ctx.tDat, canvasRows(A.data.image), { width: A.data.image.width, height: A.data.image.height }); g.generateMipmaps(ctx.tDat); ctx.datVer = A.data.version; }
    if (DMG.tex.version !== ctx.dmgVer) { g.textureData(ctx.tDmg, DMG.data, { width: 1 + DMG_HOLES, height: DMG_SLOTS }); ctx.dmgVer = DMG.tex.version; }
    if (FAC_UTEX.version !== ctx.facVer) { g.textureData(ctx.tFac, facHalves(), { width: 2, height: NFAC }); ctx.facVer = FAC_UTEX.version; }
    // gone (low tiles dropped): drawables first, then meshes
    if (R.gone.length) { for (const o of R.gone) if (o.isCoreDraw && o.id) { g.destroyDrawable(o.id); ctx.live.delete(o); o.id = 0; } for (const o of R.gone) if (!o.isCoreDraw && o.id) { g.destroyMesh(o.id); o.id = 0; S.meshes--; } R.gone.length = 0; }
    // uploads: the geos of the drawables made, a buffer at a time; each drawable once its geo is all in
    let budget = UPLOAD;
    for (let i = 0; i < R.made.length && budget > 0; i++) { const d = R.made[i]; if (!d.dead && !d.geo.ready) budget = upload(ctx, d.geo, budget); }
    if (R.made.length) {
      const keep = [];
      for (const d of R.made) { if (d.dead) continue; if (!d.geo.ready) { keep.push(d); continue; }
        d.mi = d.geo.attributes.dmg.cut ? ctx.mc : ctx.mi; d.id = g.createDrawable({ mesh: d.geo.id, mi: d.mi, transform: d.geo.m, order: ORDER.world, layers: BITS.world | (SUB[d.kind] || 0), hidden: true, offset: d.base, count: d.cap });
        d.sent = 0; d.sentS = 0; d.sentN = d.cap; ctx.live.add(d); S.drawables++; }
      R.made = keep;
    }
    // ranges written since (the far copies, damage)
    for (const geo of R.geos) if (geo.ready) ranges(ctx, geo);
    // visibility and draw ranges, changed ones only
    const on = ctx.on && city.group?.visible !== false && F.world.towns?.group?.visible !== false;
    camera.updateMatrixWorld(); ctx.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); ctx.fr.setFromProjectionMatrix(ctx.pm);
    const pl = ctx.fr.planes, vis = ctx.vis, vo = ctx.visOn; vis.length = vo.length = 0;
    for (const k in S.drawn) { S.drawn[k] = 0; S.tris[k] = 0; } S.culled = S.occluded = 0;
    for (const d of ctx.live) {
      const want = d.geo.attributes.dmg.cut ? ctx.mc : ctx.mi; if (want !== d.mi) { g.setMaterial(d.id, want); d.mi = want; } /* (cut cells or damage since: the cut twin, as useSolid) */
      const s = Math.min(d.drawRange.start, d.cap), n = Math.max(0, Math.min(d.drawRange.count, d.cap - s));
      let v = on && d.visible && n > 0; if (v && d.occ) { v = false; S.occluded++; }
      if (v) { const b = d.box; for (let p = 0; p < 6; p++) { const P = pl[p], nx = P.normal.x, ny = P.normal.y, nz = P.normal.z; if (nx * (nx > 0 ? b[3] : b[0]) + ny * (ny > 0 ? b[4] : b[1]) + nz * (nz > 0 ? b[5] : b[2]) + P.constant < 0) { v = false; S.culled++; break; } } }
      if (v) { const k = d.kind; S.drawn[k]++; S.tris[k] += n / 3; if (s !== d.sentS || n !== d.sentN) { g.drawRange(d.id, d.base + s, n); d.sentS = s; d.sentN = n; } }
      if ((v ? 1 : 0) !== d.sent) { vis.push(d.id); vo.push(v); d.sent = v ? 1 : 0; }
    }
    if (vis.length) g.visibility(vis, vo);
    S.ms += performance.now() - t0;
  },
  dispose(ctx) { /* (the drawables; the meshes stay with the World's records: HELD) */
    const g = ctx.gfx; if (!ctx.live) return;
    for (const d of ctx.live) if (d.id) { g.destroyDrawable(d.id); d.id = 0; }
    for (const d of ctx.R.draws) { d.id = 0; d.sent = -1; } ctx.R.made = [...ctx.R.draws]; /* (a next flight on the same World: made again) */
  },
});

// geo's next buffers (MESH_CREATE first), budget bytes; the writer's array of each dropped once sent unless kept
function upload(ctx, geo, budget) {
  const g = ctx.gfx, S = ctx.stats, A = geo.attributes;
  if (!geo.up) {
    const b = geo.box, ix = geo.index.array;
    geo.id = g.createMesh({ vertexCount: geo.n, indexCount: ix.length, indexType: ix.BYTES_PER_ELEMENT === 4 ? 'u32' : 'u16', attributes: ATTRS,
      aabb: { center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2 + 1, (b[4] - b[1]) / 2 + 1, (b[5] - b[2]) / 2 + 1] } });
    geo.up = { k: 0 }; S.meshes++;
  }
  while (geo.up.k <= BUF.length && budget > 0) {
    const k = geo.up.k++;
    if (k === BUF.length) { const ix = geo.index; g.meshData(geo.id, 'index', ix.array); budget -= ix.array.byteLength; S.uploadBytes += ix.array.byteLength; sent(geo, ix); continue; }
    const bytes = bufferBytes(A, k, 0, geo.n); g.meshData(geo.id, k, bytes); budget -= bytes.byteLength; S.uploadBytes += bytes.byteLength; sent(geo, A[BUF[k]]);
  }
  if (geo.up.k > BUF.length) { geo.ready = true; S.uploads++; }
  return budget;
}
// an attribute sent whole: its ranges written so far are in it; its array dropped unless the geo keeps them
function sent(geo, a) { a.sent = true; a.clearUpdateRanges(); a.needsUpdate = false; if (!geo.keep) a.array = new a.array.constructor(0); }

// ranges written into a geo's attributes since they were sent (cityBuild.js farPut, destruction.js setFlag), as MESH_DATA
function ranges(ctx, geo) {
  const g = ctx.gfx, S = ctx.stats, A = geo.attributes;
  for (let k = 0; k <= BUF.length; k++) {
    const a = k === BUF.length ? geo.index : A[BUF[k]]; if (!a.needsUpdate) continue;
    a.needsUpdate = false;
    for (const { start, count } of a.updateRanges) {
      if (k === BUF.length) { const v = a.array.subarray(start, start + count); g.meshData(geo.id, 'index', v, start * a.array.BYTES_PER_ELEMENT); S.rangeBytes += v.byteLength; S.ranges++; continue; }
      const first = start / a.itemSize, n = count / a.itemSize, bytes = bufferBytes(A, k, first, n);
      g.meshData(geo.id, k, bytes, first * STRIDE[k]); S.rangeBytes += bytes.byteLength; S.ranges++;
    }
    a.clearUpdateRanges();
    if (!geo.keep) a.array = new a.array.constructor(0); // (as Classic's onUpload: written again, it's made whole again by whoever writes, farPut / setFlag)
  }
}

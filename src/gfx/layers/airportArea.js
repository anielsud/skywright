// The rest of the airport (#642 P8b): the terminal area and its far form, the parked planes, the radar,
// the beacon, the windsock, the signs and the name board and the perimeter fence (the landside road: airport.road, roads.js).
// Notes: src/gfx/layers/notes/airport-area.md.
//
//   build side   unchanged and shared: world.js buildAirport (one Builder for every solid thing: hangars, terminal,
//                tower, fuel farm, car park, mast poles, ground equipment round the stands (tools/models/airport.mjs), fence
//                posts; a second Builder for its far form), addParked (parkedBatch.js: one BatchedMesh per shared
//                material; the planes' far stand-ins in one Builder mesh), airportGround.js and airportKit.js (read
//                only: NET_CODE)
//   draw side    this module, reading only the arrays and fields those objects hold (no scene-graph mirror):
//     world.airportLOD  World.airportLOD's subtree. The Builder meshes (the shell, 'airport far', 'parked mid',
//                       'parked far': the town building material, lean, no glass) as building_low_ddn, one drawable
//                       each, the build side's vertices laid out once. The parked planes (parkedBatch.js's meshes and
//                       BatchedMeshes, vehicle materials: liveries, relief, heat, cabin) with vehicle.js's material
//                       harvest and vehicle_low: per material ONE mesh (each instance's vertices, tagged with its row)
//                       and ONE drawable, posed by ONE part table (a matrix per instance, written once: they never
//                       move). Which form is drawn (AIRPORT_FAR, PARKED_FAR: near, the planes' stand-ins, all of it far)
//                       is the game's module's (kern/airfield.h), sent when it changes
//     world.radar, world.beacon, world.sock (with its pole): one drawable each; the radar's and the sock's matrices and
//                       the beacon's colour are the module's finished records, sent when they change
//     world.airfield.signs  airportKit.js's sign mesh (the airfield's and the terminal's signs) and
//     airport.nameBoard     the terminal's name board: inst_std_low, map + emissive map; lit with the windows at night
//                           (World.windowMats)
//     airport.fence     airportGround.js's perimeter fence (inst_std_low_mask: alpha test, both sides)
// Not here: airportGround.js's landside road (roadSurface.js tarmacMaterial): airport.road in roads.js (#642 world rest).
// Materials: building_low_ddn (new output of building_low.mat: BLDG_NO_GLASS), inst_std_low(_mask), vehicle_low(_blend,
// _a). Frame-wide values from the core's global slots.
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { kitFor } from './groundKit.js';
import { stdLayout, stdParams, whiteOf, indexOf, boxOf, Inst } from './traffic.js';
import { quats, facHalves } from './buildings.js';
import { setup as vehSetup, makeInstance, layout as vehLayout, indicesOf as vehIndices, frameParams, leanOther, levelPieces, leanShown } from './vehicle.js';
import { BLD_U, FAC_UTEX, codeTable, DMG, DMG_SLOTS, DMG_HOLES } from '../../buildings.js';
import { NCELL, NFAC } from '../../facades.js';
import { CULL2 } from './pieces.js';
import { Shown } from './shown.js';
import { AirfieldK, NEAR, PARKED, MID, FAR, NEVER, RADAR as RADAR_K, SOCK as SOCK_K, BEACON as BEACON_K, AREA as AREA_K } from '../../airfieldK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other); the vehicle_lean_*
   outputs: the lean vehicle family's (#642 vehicles rest: the parked planes, the windsock's pole) */
export const OUTPUTS = {
  'world.airportLOD': ['building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.radar': ['inst_std_low', 'inst_std_low_mask', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.beacon': ['inst_std_low', 'inst_std_low_mask', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.sock': ['inst_std_low', 'inst_std_low_mask', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.airfield.signs': ['inst_std_low', 'inst_std_low_mask', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'airport.nameBoard': ['inst_std_low', 'inst_std_low_mask', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'airport.fence': ['inst_std_low', 'inst_std_low_mask', 'building_low_ddn', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};

export const LOD = 'world.airportLOD', RADAR = 'world.radar', BEACON = 'world.beacon', SOCK = 'world.sock', SIGNS = 'world.airfield.signs', BOARD = 'airport.nameBoard', FENCE = 'airport.fence';
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const REC = 4, PER_ROW = 256; // (vehicle.js's part table: 4 texels a part, 256 parts a row)
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const NEAREST = () => SAMPLER.make({ min: 'nearest', mag: 'nearest' });

// ---------- the town building material (lean, Low) for a Builder's geometry ----------
// POSITION f32x3 (metres), TANGENTS i16x4 n (the int8 normal as a quaternion), UV0 f32x2, CUSTOM0 u8x4 n (colour),
// CUSTOM1 u8x4 (atl), CUSTOM2 u8x4 (dmg in x): building_low.mat's slots, as buildings.js lays out a skyline block
export function bldMesh(ctx, g) {
  const A = g.attributes, n = A.position.count;
  const col = new Uint8Array(n * 4), dmg = new Uint8Array(n * 4), c = A.color.array, d = A.dmg.array;
  for (let v = 0; v < n; v++) { col[v * 4] = c[v * 3]; col[v * 4 + 1] = c[v * 3 + 1]; col[v * 4 + 2] = c[v * 3 + 2]; col[v * 4 + 3] = 255; dmg[v * 4] = d[v]; }
  const pos = A.position.array instanceof Float32Array ? A.position.array : Float32Array.from(A.position.array);
  const uv = A.uv.array instanceof Float32Array ? A.uv.array : Float32Array.from(A.uv.array);
  const ix = indexOf(g);
  const attributes = [
    { slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'tangents', type: 'i16x4', normalized: true, buffer: 1, offset: 0, stride: 8 },
    { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 }, { slot: 'custom0', type: 'u8x4', normalized: true, buffer: 3, offset: 0, stride: 4 },
    { slot: 'custom1', type: 'u8x4', buffer: 4, offset: 0, stride: 4 }, { slot: 'custom2', type: 'u8x4', buffer: 5, offset: 0, stride: 4 }];
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes,
    buffers: [pos, quats(A.normal.array, 0, n, new Int16Array(n * 4)), uv, col, A.atl.array.subarray(0, n * 4), dmg], indices: ix, aabb: boxOf(g) });
  return { mesh, tris: ix.length / 3 };
}
// the tables building_low reads besides the atlas (per layer: the facade words, per-code constants, damage slots)
function bldTables(ctx) {
  if (ctx.bt) return ctx.bt;
  const g = ctx.gfx, tex = (w, h, format, data) => { const id = ctx.texture({ width: w, height: h, format }); g.textureData(id, data, { width: w, height: h }); return id; };
  return (ctx.bt = { fac: tex(2, NFAC, 'rgba32f', facHalves()), facVer: FAC_UTEX.version, codes: tex(NCELL, 2, 'rgba32f', codeTable()), dmg: tex(1 + DMG_HOLES, DMG_SLOTS, 'rgba32f', DMG.data), dmgVer: DMG.tex.version, one: tex(1, 1, 'rgba32f', new Float32Array(4)) });
}
// a material instance of building_low_ddn for a lean building material (the cut-out program: world.js never gives the
// airport's meshes the solid twin), its atlas through the flight's kit (uploaded once, again when repainted)
export function bldInstance(ctx, mat, m) {
  const g = ctx.gfx, T = bldTables(ctx), mi = ctx.instance(m), near = NEAREST();
  g.setTexture(mi, 'tFacU', T.fac, near); g.setTexture(mi, 'codes', T.codes, near); g.setTexture(mi, 'tDmg', T.dmg, near); g.setTexture(mi, 'inst', T.one, near);
  g.setParam(mi, 'mapTransform', 'mat3', [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const I = { mi, mat }; bldParams(ctx, I); return I;
}
// per frame: what changes (the window values, the night factor, a repainted atlas, new facade programs, damage); each
// sent only when it changed (kit.set, kit.bind)
const BP = new Float64Array(24);
export function bldParams(ctx, I) {
  const kit = ctx.kit, m = I.mat, A = m._A, e = m.emissive, k = m.emissiveIntensity ?? 1, c = m.color, L = BLD_U.uLit.value, F = BLD_U.uProf.value, q = BP, was = I.was; let n = 0;
  q[n++] = c.r; q[n++] = c.g; q[n++] = c.b; q[n++] = e.r * k; q[n++] = e.g * k; q[n++] = e.b * k; q[n++] = BLD_U.uDay.value; q[n++] = BLD_U.uDark.value; q[n++] = m.alphaTest; q[n++] = m.opacity ?? 1;
  q[n++] = L.x; q[n++] = L.y; q[n++] = L.z; q[n++] = L.w; q[n++] = F.x; q[n++] = F.y; q[n++] = F.z; q[n++] = F.w; q[n++] = A.map.id; q[n++] = A.map.version; q[n++] = A.data.id; q[n++] = A.data.version; q[n++] = A.avg.id; q[n++] = A.avg.version;
  if (was) { let same = true; for (let i = 0; same && i < n; i++) same = was[i] === q[i] || (q[i] !== q[i] && was[i] !== was[i]); if (same) return; } /* (NaN: a number it hasn't got) */
  const now = q.slice(), all = [kit.bind(I.mi, 'map', A.map), kit.bind(I.mi, 'tData', A.data), kit.bind(I.mi, 'tAvg', A.avg)].every(Boolean); I.was = all ? now : null; /* (a picture still on its way: asked again) */
  kit.set(I.mi, [['diffuse', [c.r, c.g, c.b]], ['emissive', [e.r * k, e.g * k, e.b * k]], ['bld', [BLD_U.uDay.value, BLD_U.uDark.value, m.alphaTest, m.opacity ?? 1]], ['uLit', L.toArray()], ['uProf', F.toArray()]]);
}
export function bldFrame(ctx) {
  const T = ctx.bt; if (!T) return;
  if (FAC_UTEX.version !== T.facVer) { ctx.gfx.textureData(T.fac, facHalves(), { width: 2, height: NFAC }); T.facVer = FAC_UTEX.version; }
  if (DMG.tex.version !== T.dmgVer) { ctx.gfx.textureData(T.dmg, DMG.data, { width: 1 + DMG_HOLES, height: DMG_SLOTS }); T.dmgVer = DMG.tex.version; }
}

// ---------- world.airportLOD ----------
// the parked planes (parkedBatch.js objects) as vehicle_low batches: per object ONE mesh of its instances' vertices
// (each instance a row of the part table), ONE drawable; the table one texture for all, written once. #642 cull2: an
// opaque batch's planes are its cull pieces (each instance's index range and world box, DRAW_PARTS cull): the core draws
// the planes in view, neighbours joined; before, a batch round the apron ran every plane's vertices (islands from the
// air: 45k of the parked planes' 67k triangles outside the frustum, vertcount.py)
export const PARKED_PIECES = { on: CULL2.on };
/* #642 vehicles rest: the parked planes on the lean family (vehicle.js leanOther: the paint baked once, they are never
   repainted), each plane a piece with two levels by the core's distance from its box where its mesh allows a simplified
   one (traffic.js's merged parked meshes are unindexed: none today): the full mesh within near m, each
   part simplified to within err m beyond (err / near: 5e-4, under half a 1,021-pixel-high frame's pixel at 60 degrees,
   as the chase view's level); past PARKED_FAR (800 m from the apron's middle, as Classic) the stand-ins, as before.
   on: false, today's programs (a diagnostics switch) */
export const PARKED_LV = { on: true, err: 0.05, near: 100 };
function parkedBuild(ctx, objs) {
  const g = ctx.gfx, own = new Set(), items = [], rows = [];
  const M = new THREE.Matrix4(), P = new THREE.Matrix4(), box = new THREE.Box3(), b = new THREE.Box3();
  for (const o of objs) {
    o.updateMatrixWorld(true);
    const G = o.geometry, ranges = [], bb = new THREE.Box3(), boxes = [];
    if (o.isBatchedMesh) {
      const info = o._instanceInfo, gi = o._geometryInfo, md = o._matricesTexture.image.data;
      for (let id = 0; id < info.length; id++) {
        const ii = info[id]; if (!ii?.active || !ii.visible) continue; const q = gi[ii.geometryIndex];
        P.fromArray(md, id * 16); M.multiplyMatrices(o.matrixWorld, P);
        ranges.push({ part: rows.length, vs: q.vertexStart, vc: q.vertexCount, is: q.indexStart, ic: q.indexCount }); rows.push(M.clone());
        o.getBoundingBoxAt(ii.geometryIndex, b); bb.union(b.applyMatrix4(M)); boxes.push([b.min.x - 0.05, b.min.y - 0.05, b.min.z - 0.05, b.max.x + 0.05, b.max.y + 0.05, b.max.z + 0.05]);
      }
    } else {
      const n = G.attributes.position.count;
      ranges.push({ part: rows.length, vs: 0, vc: n, is: 0, ic: G.index ? G.index.count : n }); rows.push(o.matrixWorld.clone());
      G.boundingBox || G.computeBoundingBox(); bb.union(box.copy(G.boundingBox).applyMatrix4(o.matrixWorld));
    }
    if (!ranges.length) continue;
    if (!boxes.length) boxes.push([bb.min.x - 0.05, bb.min.y - 0.05, bb.min.z - 0.05, bb.max.x + 0.05, bb.max.y + 0.05, bb.max.z + 0.05]);
    { const c = bb.getCenter(new THREE.Vector3()), h = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5), aabb = { center: [c.x, c.y, c.z], half: [h.x + 0.05, h.y + 0.05, h.z + 0.05] };
      const rs = ranges.map((r) => rows[r.part]);
      const R = PARKED_LV.on ? leanOther(ctx, own, o.material, G, ranges, { lodErr: PARKED_LV.err, scales: rs.map((m) => m.getMaxScaleOnAxis()), skinM: rs.map((m) => m.elements.slice()), aabb, mode: 'b' }) : null;
      if (R) { if (PARKED_PIECES.on) levelPieces(ctx, R, boxes, PARKED_LV.near); items.push({ o, R, tris: R.tris, lodTris: R.lodTris, bytes: R.bytes, sent: null, kind: 'parked', lean: R.kind }); continue; } }
    const I = makeInstance(ctx, o.material, own, 'b');
    const lay = vehLayout(G, ranges, { partK: I.partK, liv: I.f.livery }), ix = vehIndices(G, ranges, lay.n);
    const c = bb.getCenter(new THREE.Vector3()), h = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const mesh = ctx.mesh({ vertexCount: lay.n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ix,
      aabb: { center: [c.x, c.y, c.z], half: [h.x + 0.05, h.y + 0.05, h.z + 0.05] } });
    const d = ctx.drawable({ mesh, mi: I.mi, order: I.blend ? ORDER.transparent : ORDER.world });
    if (I.blend) g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    else if (PARKED_PIECES.on && boxes.length > 1) { /* (each instance's range in indicesOf's order: its index count, or its vertex count unindexed) */
      let off = 0; const parts = ranges.map((r, k) => { const n = G.index ? r.ic : r.vc, p = { offset: off, count: n, box: boxes[k] }; off += n; return p; });
      g.drawParts(d, parts, 0, { cull: true });
    }
    items.push({ o, I, mesh, d, tris: ix.length / 3, verts: lay.n, sent: null, kind: 'parked' });
  }
  const n = rows.length, h = Math.max(1, Math.ceil(n / PER_ROW)), w = Math.max(1, Math.min(n, PER_ROW)) * REC, T = new Float32Array(w * h * 4);
  rows.forEach((m, p) => T.set(m.elements, ((p % PER_ROW) * REC + Math.floor(p / PER_ROW) * w) * 4));
  const table = ctx.texture({ width: w, height: h, format: 'rgba32f' }); g.textureData(table, T, { width: w, height: h });
  for (const it of items) { for (const x of it.R ? it.R.Is : [it.I]) g.setTexture(x.mi, 'parts', table, NEAREST()); if (it.I) frameParams(ctx, it.I); if (it.R?.fall) frameParams(ctx, it.R.fall.I); }
  return { items, rows: n, bytes: T.byteLength };
}
/* (#642: the airport's buildings are drawn lean at every tier: buildingMaterial gives every building material its atlas
   (m._A) since #642 Medium, the full one above Low too. A mesh without it (not a building material) is left out with one
   console warning, instead of the layer failing) */
let leanWarned = false;
const leanOk = (o) => { if (o?.material?._A) return true; if (!leanWarned) { leanWarned = true; console.warn('render core: an airport mesh without a building material\'s atlas (m._A): left out (#642)'); } return false; };
function lodBld(ctx, o, kind) {
  const m = ctx.L.bldMi ||= bldInstance(ctx, o.material, ctx.L.mat), { mesh, tris } = bldMesh(ctx, o.geometry);
  if (o.material !== m.mat) throw new Error('airport: a building mesh with another material'); /* (one material instance for the airport's material) */
  return { o, mesh, d: ctx.drawable({ mesh, mi: m.mi, transform: o.matrixWorld.elements }), tris, sent: null, kind };
}
// an item: its drawables given to the module with the form they belong to (a lean piece with nothing in it: to none)
const FORM = { shell: NEAR, parked: PARKED, parkedMid: MID, far: FAR, parkedFar: FAR };
function add(ctx, it) { const f = FORM[it.kind], F = ctx.field; ctx.L.items.push(it); if (it.R) for (const p of it.R.ps) F.add(p.d, p.n > 0 ? f : NEVER); else F.add(it.d, f); }
registerLayer({
  id: LOD, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, lod = W?.airportLOD; if (!lod) throw new Error('no airport');
    ctx.kit = kitFor(ctx).acquire();
    const [mat] = await Promise.all([ctx.material('building_low_ddn'), vehSetup(ctx, true, false)]);
    ctx.L = { W, lod, mat, items: [], parked: null, on: null, ms: 0, frames: 0, n: 0 }; ctx.field = AirfieldK.of(W); ctx.field.again(AREA_K);
    lod.updateMatrixWorld(true);
    const shell = lod.near.children.find((o) => o.isMesh && o.material === W.airportMat), far = lod.far.children.find((o) => o.name === 'airport far');
    if (shell && leanOk(shell)) add(ctx, lodBld(ctx, shell, 'shell'));
    if (far && leanOk(far)) add(ctx, lodBld(ctx, far, 'far'));
  },
  update(ctx, { camera }) {
    const L = ctx.L, W = L.W, t0 = performance.now(), g = ctx.gfx;
    if (W.airportLOD !== L.lod) return;
    // the parked planes and their stand-ins arrive with addParked (World.early): built once
    if (W.parked && L.parked !== W.parked) {
      L.parked = W.parked; const P = parkedBuild(ctx, W.parked.objects); if (W.parkedLOD) ctx.field.park(W.parkedLOD); for (const it of P.items) add(ctx, it); L.parkedRows = P.rows; L.tableBytes = P.bytes;
      for (const o of W.parked.objects) ctx.letGo(o.geometry); /* (#642 keep meshes: built once for the World; the batches' arrays let go once their bounds are in, gpuFree.js coreSent) */
      const mid = W.parkedLOD?.far.children.find((o) => o.name === 'parked mid'), pfar = L.lod.far.children.find((o) => o.name === 'parked far');
      if (mid && leanOk(mid)) add(ctx, lodBld(ctx, mid, 'parkedMid')); if (pfar && leanOk(pfar)) add(ctx, lodBld(ctx, pfar, 'parkedFar'));
    }
    if (L.bldMi) bldParams(ctx, L.bldMi); bldFrame(ctx);
    if (camera) ctx.field.area(g, camera, ctx.on && shown(W.group), ctx.on !== L.on); L.on = ctx.on;
    if ((L.n++ & 15) === 0) if (ctx.field.forms & PARKED) for (const it of L.items) { const I = it.I || it.R?.fall?.I; if (I) frameParams(ctx, I); } /* (the planes' patches' uniforms: cabin sun, heat; slow, sent when changed) */
    L.ms += performance.now() - t0; L.frames++;
  },
  dispose(ctx) { ctx.field?.release(); ctx.kit?.release(); },
});

// ---------- the small things: one drawable each ----------
// a three mesh drawn with inst_std_low (one instance record: identity; the transform the mesh's matrixWorld, sent when
// it moved), its material's values each frame (kit.set: only changes go)
export function stdItem(ctx, o, m) {
  const L = stdLayout(o.geometry), ix = indexOf(o.geometry);
  const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(o.geometry) });
  const mi = ctx.instance(m); stdParams(ctx.kit, mi, o.material, ctx.white);
  const I = new Inst(ctx, mesh, mi, { tris: ix.length / 3 }); I.add(IDENT, 0); I.send(); ctx.gfx.instanceBounds(I.ins, boxOf(o.geometry));
  o.updateMatrixWorld(); ctx.gfx.xformList([I.d], new Float32Array(o.matrixWorld.elements));
  return { o, d: I.d, mi, I, tris: ix.length / 3, sent: null, m: o.matrixWorld.elements.slice(), std: true };
}
// a three mesh drawn with vehicle_low_a (vehicle.js's harvest: no part table, the transform its matrixWorld)
export function vehItem(ctx, o) {
  const g = o.geometry, n = g.attributes.position.count, r = [{ part: 0, vs: 0, vc: n, is: 0, ic: g.index ? g.index.count : n }];
  o.updateMatrixWorld();
  /* (#642 vehicles rest: on the lean family where it can be: one identity row for its part table, the transform its matrixWorld) */
  const R = leanOther(ctx, (ctx.own2 ||= new Set()), o.material, g, r, { dr: { transform: o.matrixWorld.elements }, aabb: boxOf(g), skinM: [o.matrixWorld.elements], mode: 'a' });
  if (R) { for (const x of R.L.Is) ctx.gfx.setTexture(x.mi, 'parts', identityRow(ctx), NEAREST()); if (R.fall) frameParams(ctx, R.fall.I); return { o, R, I: R.fall?.I || null, d: R.ps[0].d, ds: R.ps.map((p) => p.d), tris: R.tris, sent: null, m: o.matrixWorld.elements.slice() }; }
  const I = makeInstance(ctx, o.material, (ctx.own2 ||= new Set()), 'a'), lay = vehLayout(g, r, { partK: I.partK, liv: I.f.livery }), ix = vehIndices(g, r, n);
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ix, aabb: boxOf(g) });
  o.updateMatrixWorld(); frameParams(ctx, I);
  return { o, d: ctx.drawable({ mesh, mi: I.mi, transform: o.matrixWorld.elements }), I, tris: ix.length / 3, sent: null, m: o.matrixWorld.elements.slice() };
}
function identityRow(ctx) { return (ctx.idRow ||= (() => { const t = ctx.texture({ width: REC, height: 1, format: 'rgba32f' }); ctx.gfx.textureData(t, IDENT, { width: REC, height: 1 }); return t; })()); }
// per frame: the materials' values, what shows (each sent when it changes) and what moves of it: step (the module's: the radar, the sock, the beacon)
function smallUpdate(ctx, frame, step) {
  const S = ctx.S, g = ctx.gfx, t0 = performance.now(), V = S.vis.begin(ctx); let any = false;
  for (const it of S.items) {
    const o = it.o; if (it.std) stdParams(ctx.kit, it.mi, o.material, ctx.white); else if (it.bld) bldParams(ctx, it.bld);
    const v = shown(o) && o.material.visible !== false; V.is(it, v); any ||= v && ctx.on;
  }
  if (S.bld) bldFrame(ctx); V.end(g);
  if (step && any && S.items.length) step(ctx, S.items[0], frame.camera);
  S.ms += performance.now() - t0; S.frames++;
}
// a layer of small things: pick(W) gives [[object, 'std' | 'mask' | 'veh' | 'bld'], ...]
const small = (id, pick, step = null, again = 0, order = ORDER.world) => registerLayer({
  id, views: ['flight'], life: 'world', order, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; if (!W?.airportLOD) throw new Error('no airport');
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    const list = pick(W).filter(([o, k]) => o?.geometry?.attributes.position?.count && (k !== 'bld' || leanOk(o))), kinds = new Set(list.map(([, k]) => k));
    const mats = {};
    for (const k of kinds) mats[k] = k === 'veh' ? await vehSetup(ctx, true, false) : await ctx.material({ std: 'inst_std_low', mask: 'inst_std_low_mask', bld: 'building_low_ddn' }[k]);
    ctx.S = { W, items: [], vis: new Shown(), ms: 0, frames: 0 }; if (step) { ctx.field = AirfieldK.of(W); ctx.field.again(again); }
    for (const [o, k] of list) {
      if (k === 'veh') ctx.S.items.push(vehItem(ctx, o));
      else if (k === 'bld') { const I = bldInstance(ctx, o.material, mats.bld), { mesh, tris } = bldMesh(ctx, o.geometry); o.updateMatrixWorld(); ctx.S.bld = true;
        ctx.S.items.push({ o, d: ctx.drawable({ mesh, mi: I.mi, transform: o.matrixWorld.elements }), bld: I, tris, sent: null, m: o.matrixWorld.elements.slice() }); }
      else ctx.S.items.push(stdItem(ctx, o, mats[k]));
    }
  },
  update(ctx, frame) { smallUpdate(ctx, frame, step); },
  dispose(ctx) { ctx.field?.release(); ctx.kit?.release(); },
});
// (the World group's direct children world.js made unnamed: found by what the World holds)
const child = (W, f) => W.group.children.find(f);
export const nameBoard = (W) => { const sm = W.windowMats?.find((m) => m !== W.airportMat && m !== W.apronMat && m !== W.airfield?.signMat); return sm && child(W, (o) => o.isMesh && o.material === sm); };
export const sockPole = (W) => child(W, (o) => o.isMesh && o.geometry?.type === 'CylinderGeometry' && Math.abs(o.position.x + 45) < 0.01 && Math.abs(o.position.z - 600) < 0.01);
const groundMesh = (W, name) => W.airportGround?.meshes.find((o) => o.name === name);
small(RADAR, (W) => [[W.radar, 'bld']], (ctx, it, cam) => ctx.field.radar(ctx.gfx, it.d, cam), RADAR_K);
small(BEACON, (W) => [[W.beacon, 'std']], (ctx, it) => ctx.field.beacon(ctx.gfx, it.mi, (it.pid ??= ctx.gfx.paramIds(it.mi, ['diffuse'])[0])), BEACON_K);
small(SOCK, (W) => [[W.sock, 'std'], [sockPole(W), 'veh']], (ctx, it, cam) => ctx.field.sock(ctx.gfx, it.d, cam), SOCK_K);
small(SIGNS, (W) => [[W.airfield?.signs, 'std']]);
small(BOARD, (W) => [[nameBoard(W), 'std']]);
small(FENCE, (W) => [[groundMesh(W, 'perimeter fence'), 'mask']]);

// what the layers draw (tools; notes/airport-area.md): per sub-layer drawables shown, triangles submitted
export function airportAreaStats(layers) {
  const out = {};
  const L = layers?.live?.get(LOD)?.ctx.L;
  const forms = L ? layers.live.get(LOD).ctx.field.forms : 0;
  if (L) { const by = {}; for (const it of L.items) { const k = it.kind, s = (by[k] ||= { drawables: 0, shown: 0, tris: 0, lean: 0, leanBytes: 0, lodTris: 0, kinds: {} }); s.drawables++; if (FORM[k] & forms) { s.shown++; s.tris += it.tris; }
      if (it.R) { s.lean++; s.leanBytes += it.bytes; s.lodTris += it.lodTris; for (const p of it.R.ps) s.kinds[p.I.kind || 'fallback'] = (s.kinds[p.I.kind || 'fallback'] || 0) + 1; } }
    out[LOD] = { msPerFrame: L.frames ? L.ms / L.frames : 0, parts: by, parkedRows: L.parkedRows, tableBytes: L.tableBytes, isFar: !!(forms & FAR), parkedFar: !!(forms & MID) }; }
  for (const id of [RADAR, BEACON, SOCK, SIGNS, BOARD, FENCE]) {
    const S = layers?.live?.get(id)?.ctx.S; if (!S) continue;
    out[id] = { msPerFrame: S.frames ? S.ms / S.frames : 0, drawables: S.items.length, shown: S.items.filter((it) => it.sent).length, tris: S.items.reduce((s, it) => s + (it.sent ? it.tris : 0), 0) };
  }
  return out;
}

// The places built into the world, in New mode (#642 world rest): the stunt parks, the water park, Evel's jump, the
// rocket launch complex, the marina, New York's rooftop helipads and the Statue of Liberty. Each is a Classic owner of static three meshes made once
// with the World (stunts.js, waterPark.js, rocketPad.js, marina.js, realLandmarks.js); the draw side reads their
// arrays once and draws them with the outputs the airport's small things use (airportArea.js), picked per mesh from its
// three material (kindOf):
//   bld     the town building material (a MeshW / Builder mesh: material._A)   -> building_low_ddn (bldMesh, bldInstance)
//   veh     a vehicle's materials (a parked boat, the rocket: MeshPhysical, the cab2- / relief- programs)
//                                                                              -> vehicle_low_a (vehicle.js harvest)
//   struct  a plain lit material, opaque, no map, no vertex colours            -> struct_low (lean: the whole colour per
//                                                                                 vertex, no read)
//   vcol    a lit material with vertex colours only (the parks' painted ground, the statue's scan)
//                                                                              -> struct_low_vcol (lean); the statue's
//                                                                                 floodlight (liberty-flood), the helipads' lamps
//                                                                                 (own-glow) -> _vcol_em
//   std     anything else (a map, alpha test, basic, blended)                  -> inst_std_low / _mask / _blend
//   pts     a glow sprite set (PointsMaterial with a map)                      -> lamp_pts_low
//   glow    an additive basic mesh with a glow map (the parks' light pools)    -> glow_quad_low
//   line    1-px lines (LineBasicMaterial: Lauterbrunnen's cable-car cables)   -> struct_low_line, as the bridges' suspenders
// A THREE.LOD (the statue's scan: 91k triangles near, its model's own lod1 and lod2 past 450 and 1,600 m) is drawn level by
// level, each between its distances, switched by the core (DRAW_BOX near and far: no per-frame decision here). Per frame: each item's transform when it moved (none
// do but a site's moving parts), its material's values (only changes go: night lamps, the flame), its visibility when
// the game changed it. The core culls each drawable by its box (DRAW_BOX).
import * as THREE from 'three';
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { whiteOf, lampParams, stdParams } from './traffic.js';
import { bldMesh, bldInstance, bldParams, bldFrame, stdItem, vehItem } from './airportArea.js';
import { setup as vehSetup, frameParams, leanShown } from './vehicle.js';
import { floatsOf } from '../../threeFast.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'stuntPark': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'waterPark': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'evelJump': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'evelJump-chute': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.pad.group': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.marina.group': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.helipads.group': [{ output: 'inst_std_low', maps: ['nyc'] }, { output: 'inst_std_low_mask', maps: ['nyc'] }, { output: 'struct_low_vcol', maps: ['nyc'] }, { output: 'struct_low_vcol_em', maps: ['nyc'] }, { output: 'lamp_pts_low', maps: ['nyc'] }, { output: 'glow_quad_low', maps: ['nyc'], needs: ['lights'] }],
  'F.mission.group': [{ output: 'struct_low', needs: ['rings'] }],
  'world.towns.landmarks': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', maps: ['nyc'] }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};

const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const boxW = (o) => { const g = o.geometry; g.boundingBox || g.computeBoundingBox(); const b = g.boundingBox.clone().applyMatrix4(o.matrixWorld); return [b.min.x - 0.5, b.min.y - 0.5, b.min.z - 0.5, b.max.x + 0.5, b.max.y + 0.5, b.max.z + 0.5]; };
const aabb = (b) => ({ center: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], half: [(b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2] });
const idxOf = (g) => { const n = g.attributes.position.count; if (g.index) { const a = g.index.array; return n > 65535 || a instanceof Uint32Array ? (a instanceof Uint32Array ? a : Uint32Array.from(a)) : (a instanceof Uint16Array ? a : Uint16Array.from(a)); } return n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i); };
const key = (m) => { try { return m.customProgramCacheKey?.() || ''; } catch { return ''; } };

// what a three object is drawn with (null: not drawn)
export function kindOf(o) {
  const m = Array.isArray(o.material) ? null : o.material; if (!m || !o.geometry?.attributes.position?.count) return null;
  if (o.isPoints) return m.isPointsMaterial && m.map ? 'pts' : null;
  if (o.isLineSegments) return m.isLineBasicMaterial ? 'line' : null;
  if (!o.isMesh || o.isSkinnedMesh) return null;
  if (m._A) return o.geometry.attributes.atl && o.geometry.attributes.dmg ? 'bld' : null;
  const k = key(m);
  if (m.isMeshPhysicalMaterial || /^(cab2-|relief-)/.test(k)) return o.isInstancedMesh ? null : 'veh';
  if (o.isInstancedMesh) return null; /* (none in these sites) */
  const lit = m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial, plain = !m.map && !m.transparent && !(m.alphaTest > 0) && m.blending === THREE.NormalBlending;
  if (lit && plain && !m.vertexColors && !m.emissiveMap) return 'struct';
  if (lit && plain && m.vertexColors && !m.emissiveMap && o.geometry.attributes.color) return k === 'liberty-flood' || k === 'own-glow' ? 'vcolEm' : 'vcol';
  if (m.blending === THREE.AdditiveBlending) return m.isMeshBasicMaterial && m.map ? 'glow' : null; /* (an additive basic mesh with a glow map: the parks' night light pools, glow_quad_low) */
  return m.transparent ? 'blend' : m.alphaTest > 0 ? 'mask' : 'std';
}
// a root's meshes to draw: [[object, kind, band]]; a LOD's every level, each with its band { box, near, far }: drawn by the
// core (DRAW_BOX SG_BOX_NEAR / SG_BOX_FAR) while the camera's horizontal distance to the box (the nearest level's, so the
// bands meet exactly) is between the level's distance and the next one's, as three's LOD switches them (by the distance
// to its origin: a level switches up to the box's half-width early or late)
export function pickAll(root, skip = () => false) {
  const out = [];
  const walk = (o, band) => {
    if (skip(o)) return;
    if (o.isLOD) {
      const L = o.levels.filter((l) => l.object), b0 = L[0] ? boxAll(L[0].object) : null;
      L.forEach((l, i) => walk(l.object, b0 && L.length > 1 ? { box: b0, near: i ? l.distance : 0, far: L[i + 1]?.distance ?? 0 } : band));
      for (const c of o.children) if (!o.levels.some((l) => l.object === c)) walk(c, band);
      return;
    }
    const k = kindOf(o); if (k) out.push([o, k, band]);
    for (const c of o.children) walk(c, band);
  };
  walk(root, null); return out;
}
const boxAll = (o) => { const b = new THREE.Box3().setFromObject(o); return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]; };

const MATS = { std: 'inst_std_low', mask: 'inst_std_low_mask', blend: 'inst_std_low_blend', bld: 'building_low_ddn', struct: 'struct_low', vcol: 'struct_low_vcol', vcolEm: 'struct_low_vcol_em', pts: 'lamp_pts_low', glow: 'glow_quad_low', line: 'struct_low_line' };
const LAY_PN = [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }];
// struct_low's values for a plain three material: albedo (colour, metalness), emis (emissive x intensity, roughness)
function structParams(kit, mi, m) {
  const c = m.color || { r: 1, g: 1, b: 1 }, e = m.emissive || { r: 0, g: 0, b: 0 }, k = m.emissiveIntensity ?? 1, st = !!m.isMeshStandardMaterial;
  kit.set(mi, [['albedo', [c.r, c.g, c.b, st ? m.metalness ?? 0 : 0]], ['emis', [e.r * k, e.g * k, e.b * k, st ? m.roughness ?? 1 : 1]]]);
}
function structItem(ctx, o, mat, kind) {
  const geo = o.geometry, n = geo.attributes.position.count, ix = idxOf(geo), P = floatsOf(geo.attributes.position, 3, n), N = floatsOf(geo.attributes.normal, 3, n);
  const attrs = [...LAY_PN], bufs = [P, N];
  if (kind !== 'struct') { /* (_vcol: colour rgb and the metalness per vertex, as runtime.js railPair) */
    const C = geo.attributes.color, met = o.material.metalness ?? 0, cs = C.itemSize, V = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { V[i * 4] = C.getX(i); V[i * 4 + 1] = C.getY(i); V[i * 4 + 2] = C.getZ(i); V[i * 4 + 3] = met; } void cs;
    attrs.push({ slot: 'custom1', type: 'f32x4', buffer: 2, offset: 0, stride: 16 }); bufs.push(V);
  }
  geo.boundingBox || geo.computeBoundingBox(); const bb = geo.boundingBox;
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: attrs, buffers: bufs, indices: ix, aabb: aabb([bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z]) });
  const S = ctx.S; let mi = S.smi.get(o.material); if (!mi) { mi = ctx.instance(mat); S.smi.set(o.material, mi); if (o.material.polygonOffset) ctx.gfx.setState(mi, { polygonOffset: [o.material.polygonOffsetFactor, o.material.polygonOffsetUnits] }); }
  structParams(ctx.kit, mi, o.material);
  return { o, d: ctx.drawable({ mesh, mi, transform: o.matrixWorld.elements }), smi: mi, tris: ix.length / 3, sent: null, m: o.matrixWorld.elements.slice() };
}
function ptsItem(ctx, o, mat) {
  const g = ctx.gfx, P = o.geometry.attributes.position, n = P.count, pos = floatsOf(P, 3, n), C = o.geometry.attributes.color, col = C && o.material.vertexColors ? floatsOf(C, 3, n) : new Float32Array(n * 3).fill(1);
  const ix = n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i), b = boxW(o);
  const mesh = ctx.mesh({ vertexCount: n, indexCount: n, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', primitive: 'points', indices: ix, attributes: LAY_PN, buffers: [pos, col], aabb: aabb(boxOfP(pos)) });
  const mi = ctx.instance(mat); ctx.kit.bind(mi, 'map', o.material.map); lampParams(ctx.kit, mi, o.material);
  const d = ctx.drawable({ mesh, mi, order: ORDER.transparent, culling: false, transform: o.matrixWorld.elements });
  g.drawOrder(d, ORDER.transparent, { blendOrder: 1, globalBlend: true }); g.drawBox(d, b, { cull: true });
  return { o, d, pmi: mi, tris: n, sent: null, m: o.matrixWorld.elements.slice() };
}
// an additive glow mesh (stuntKit.js's light pools: MeshBasicMaterial, a glow map, its colour and opacity, polygon offset,
// renderOrder 2) as glow_quad_low: the map at uv0, no lighting, fog per vertex
function glowItem(ctx, o, mat) {
  const g = ctx.gfx, geo = o.geometry, n = geo.attributes.position.count, ix = idxOf(geo), m = o.material, C = geo.attributes.color;
  const col = C && m.vertexColors ? floatsOf(C, 3, n) : new Float32Array(n * 3).fill(1);
  geo.boundingBox || geo.computeBoundingBox(); const bb = geo.boundingBox;
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: aabb([bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z]),
    attributes: [...LAY_PN, { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 }], buffers: [floatsOf(geo.attributes.position, 3, n), col, floatsOf(geo.attributes.uv, 2, n)] });
  const mi = ctx.instance(mat); ctx.kit.bind(mi, 'map', m.map); glowParams(ctx.kit, mi, m);
  if (m.polygonOffset) g.setState(mi, { polygonOffset: [m.polygonOffsetFactor, m.polygonOffsetUnits] });
  const d = ctx.drawable({ mesh, mi, order: ORDER.transparent, culling: false, transform: o.matrixWorld.elements });
  g.drawOrder(d, ORDER.transparent, { blendOrder: 2 * (o.renderOrder || 0), globalBlend: true });
  return { o, d, gmi: mi, tris: ix.length / 3, sent: null, m: o.matrixWorld.elements.slice() };
}
const glowParams = (kit, mi, m) => kit.set(mi, [['pts', [0, 0, m.opacity ?? 1, 1]], ['color', [m.color.r, m.color.g, m.color.b]]]);
function lineItem(ctx, o, mat) {
  const g = ctx.gfx, P = o.geometry.attributes.position, n = P.count, pos = floatsOf(P, 3, n), b = boxOfP(pos), m = o.material, c = m.color;
  const ix = n > 65535 ? Uint32Array.from({ length: n }, (_, i) => i) : Uint16Array.from({ length: n }, (_, i) => i);
  const mesh = ctx.mesh({ vertexCount: n, indexCount: n, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', primitive: 'lines', indices: ix, attributes: LAY_PN, buffers: [pos, new Float32Array(n * 3)], aabb: aabb(b) });
  const mi = ctx.instance(mat); ctx.kit.set(mi, [['albedo', [1, 1, 1, m.opacity ?? 1]], ['emis', [c.r, c.g, c.b, 1]]]);
  const d = ctx.drawable({ mesh, mi, order: ORDER.transparent, transform: o.matrixWorld.elements });
  g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true }); g.drawBox(d, b, { cull: true });
  return { o, d, tris: n / 2, sent: null, m: o.matrixWorld.elements.slice() };
}
const boxOfP = (P) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[i + k]); b[k + 3] = Math.max(b[k + 3], P[i + k]); } for (let k = 0; k < 3; k++) { b[k] -= 2; b[k + 3] += 2; } return b; };

// the roots' objects not drawn yet, added (their materials loaded first, once a kind)
async function scan(ctx) {
  const S = ctx.S, roots = [S.rootOf(S.W, S.F)].flat().filter(Boolean); if (!roots.length) return;
  const list = []; for (const r of roots) { r.updateMatrixWorld(true); for (const e of pickAll(r, S.skip)) if (!S.seen.has(e[0])) list.push(e); }
  if (!list.length) return;
  for (const k of new Set(list.map(([, k]) => k))) if (!S.mats[k]) S.mats[k] = k === 'veh' ? await vehSetup(ctx, true, false) : await ctx.material(MATS[k]);
  if (ctx.S !== S) return;
  for (const [o, k, band] of list) {
    if (S.seen.has(o)) continue; S.seen.add(o);
    let it; const mats = S.mats;
    if (k === 'veh') it = vehItem(ctx, o);
    else if (k === 'bld') { let I = S.bmi.get(o.material); if (!I) S.bmi.set(o.material, (I = bldInstance(ctx, o.material, mats.bld))); const { mesh, tris } = bldMesh(ctx, o.geometry);
      it = { o, d: ctx.drawable({ mesh, mi: I.mi, transform: o.matrixWorld.elements }), bld: I, tris, sent: null, m: o.matrixWorld.elements.slice() }; }
    else if (k === 'struct' || k === 'vcol' || k === 'vcolEm') it = structItem(ctx, o, mats[k], k);
    else if (k === 'pts') it = ptsItem(ctx, o, mats.pts);
    else if (k === 'glow') it = glowItem(ctx, o, mats.glow);
    else if (k === 'line') it = lineItem(ctx, o, mats.line);
    else { it = stdItem(ctx, o, mats[k]); if (k === 'blend') ctx.gfx.drawOrder(it.d, ORDER.transparent, { blendOrder: 0, globalBlend: true }); }
    for (const d of it.ds || [it.d]) { /* (a lean vehicle mesh, #642 vehicles rest: a drawable per program, airportArea.js vehItem) */
      if (band) ctx.gfx.drawBox(d, band.box, { cull: true, near: band.near, far: band.far }); /* (a LOD's level: its band, by the core) */
      else if (k !== 'pts' && k !== 'line') ctx.gfx.drawBox(d, boxW(o), { cull: true }); }
    it.sent = null; S.items.push(it); S.tris += it.tris; if (it.pmi) S.pts.push(it); S.fresh = true;
    ctx.letGo(o.geometry); /* (#642 keep meshes: sent and kept for the World: a mesh the build side marked lets go of its arrays, gpuFree.js coreSent: the moored boats, the stunt park) */
  }
}
// (in the scene: an object taken out of it (a site's part made again) is hidden, not shown by its own visible flag)
const inScene = (o, F) => { let p = o; while (p.parent) p = p.parent; return p === F.scene; };

// a site layer: rootOf(W, F) gives its three objects' roots (none at this place: the layer draws nothing); skip(o) leaves
// a subtree to another layer; live: its items looked at every drawn frame
export const siteLayer = (id, rootOf, skip, live = false) => registerLayer({
  id, views: ['flight'], life: id.startsWith('F.') || id === 'world.pad.group' ? 'flight' : 'world', /* (#642 keep meshes: a site is the World's; the rings are the flight's, and the launch pad's: its stand is fitted to each flight's vehicle, launchpad.js setStand, so a kept layer would keep every flight's) */ order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; ctx.S = null; if (!W) return;
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    ctx.S = { W, F: ctx.flight, rootOf, skip, items: [], pts: [], seen: new WeakSet(), mats: {}, smi: new Map(), bmi: new Map(), tris: 0, n: 0 };
    await scan(ctx);
  },
  resume(ctx) { if (ctx.S) { ctx.S.F = ctx.flight; ctx.S.fresh = true; } }, /* (#642 keep meshes: the next flight's scene looked in, at once) */
  update(ctx) {
    const S = ctx.S; if (!S) return;
    /* (what a site adds later (the marina's moored boats as the camera nears them): looked for every 120 drawn frames) */
    if (S.n % 120 === 119 && !S.scanning) { S.scanning = true; scan(ctx).finally(() => { S.scanning = false; }); }
    const g = ctx.gfx, ds = [], vs = [], xs = [], M = [], slow = (S.n++ & 7) === 0;
    /* (a site is static: its items looked at every 8th drawn frame, at once when the layer is shown or hidden or items
       were added; the glow sprites, whose opacity follows the dusk, every frame) */
    const full = live || slow || ctx.on !== S.wasOn || S.fresh; S.fresh = false; /* (live: a layer whose items change every frame, the rings) */
    for (const it of full ? S.items : S.pts) {
      const o = it.o, e = o.matrixWorld.elements;
      let moved = false; for (let k = 0; k < 16; k++) if (e[k] !== it.m[k]) { moved = true; break; }
      if (moved) { for (let k = 0; k < 16; k++) it.m[k] = e[k]; for (const d of it.ds || [it.d]) { xs.push(d); M.push(...e); } }
      if (it.pmi) lampParams(ctx.kit, it.pmi, o.material);
      else if (it.gmi) glowParams(ctx.kit, it.gmi, o.material);
      else { if (it.smi) structParams(ctx.kit, it.smi, o.material); else if (it.bld) bldParams(ctx, it.bld); else if (it.std) stdParams(ctx.kit, it.mi, o.material, ctx.white); else if (it.I) frameParams(ctx, it.I); }
      if (full || it.inS === undefined) it.inS = inScene(o, S.F);
      const v = ctx.on && it.inS && shown(o) && o.material.visible !== false && (!it.pmi || (o.material.opacity ?? 1) > 0);
      if (v !== it.sent || ctx.on !== S.wasOn) { if (it.R) { const sh = leanShown(it.R, v); it.R.ps.forEach((p, k) => { ds.push(p.d); vs.push(sh[k]); }); } else { ds.push(it.d); vs.push(v); } it.sent = v; }
    }
    if (S.bmi.size) bldFrame(ctx);
    if (xs.length) g.xformList(xs, new Float32Array(M));
    if (ds.length) g.visibility(ds, vs);
    S.wasOn = ctx.on;
  },
  dispose(ctx) { ctx.kit?.release(); },
});

export function siteStats(layers, id) { const S = layers?.live?.get(id)?.ctx.S; return S ? { items: S.items.length, tris: Math.round(S.tris) } : null; }

// (the Classic owners: a World property, or a named direct child of the World's group)
const named = (W, F, n) => [...W.group.children, ...(F?.scene?.children || [])].filter((o) => o.name === n);
siteLayer('stuntPark', (W, F) => named(W, F, 'stuntPark'));
siteLayer('waterPark', (W, F) => named(W, F, 'waterPark'));
siteLayer('evelJump', (W, F) => named(W, F, 'evelJump'));
siteLayer('evelJump-chute', (W, F) => named(W, F, 'evelJump-chute'));
siteLayer('world.pad.group', (W) => W.pad?.group);
siteLayer('world.marina.group', (W) => W.marina?.group);
siteLayer('world.helipads.group', (W) => W.helipads?.group, undefined, true); // (live: the socks turn in the wind)
/* (the Statue of Liberty: realLandmarks.js's 'liberty' objects in world.towns.group: the star, foundation and pedestal (the
   building material), the scan (a LOD: its nearest level) or the simple stand-in's copper, the flame; and realBuildings.js's
   cable-car cables, 'cableCars': Lauterbrunnen's) */
export const LANDMARKS = 'world.towns.landmarks';
siteLayer(LANDMARKS, (W) => W.towns?.group?.children.filter((o) => /^liberty/.test(o.name || '') || o.name === 'cableCars'));
/* (#642 readiness: the Ring Race's twelve rings, missions.js RingRace: F.mission.group in the scene, plain lit tori
   (struct_low), the next one pulsing (its emissive and scale every frame: live). A passed ring turns green; missions.js
   sets it 30% opaque and transparent, but on a program three compiled opaque (no needsUpdate: OPAQUE writes alpha 1), so
   Classic draws it solid green too: opaque here as well (#642 readiness 2, looked at: readiness2/rings) */
registerFacts((G, add) => add('rings', !!G.flight?.mission?.rings));
siteLayer('F.mission.group', (W, F) => F?.mission?.group, undefined, true);

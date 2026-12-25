// The places built into the world, in New mode (#642 world rest): the stunt parks, the water park, Evel's jump, the
// rocket launch complex, the marina, New York's rooftop helipads and the Statue of Liberty. Each is a Classic owner of static three meshes made once
// with the World (stunts.js, waterPark.js, rocketPad.js, marina.js, realLandmarks.js), drawn by C++ (kern/things.h, src/thingsK.js): each is handed over once, with the
// program picked from its three material (kindOf):
//   bld     the town building material (a MeshW / Builder mesh: material._A)   -> building_low_ddn
//   veh     a vehicle's materials (a parked boat, the rocket: MeshPhysical, the cab2- / relief- programs)
//                                                                              -> vehicle_low_a, the lean programs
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
import { noWorld } from '../../worldK.js';
import { ThingsK, matsOf, STD, MASK, BLEND, BLD, STRUCT, VCOL, GLOWING, GLOW, LINE, FIXED } from '../../thingsK.js';
import { floatsOf } from '../../threeFast.js';
import { lookKey } from '../../matLook.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'stuntPark': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'waterPark': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'evelJump': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'evelJump-chute': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.pad.group': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.marina.group': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', warm: false }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.helipads.group': [{ output: 'inst_std_low', maps: ['nyc'] }, { output: 'inst_std_low_mask', maps: ['nyc'] }, { output: 'struct_low_vcol', maps: ['nyc'] }, { output: 'struct_low_vcol_em', maps: ['nyc'] }, { output: 'lamp_pts_low', maps: ['nyc'] }, { output: 'glow_quad_low', maps: ['nyc'] }],
  'F.mission.group': [{ output: 'struct_low', needs: ['rings'] }],
  'world.towns.landmarks': ['inst_std_low', 'inst_std_low_mask', 'inst_std_low_blend', 'building_low_ddn', 'struct_low', 'struct_low_vcol', { output: 'struct_low_vcol_em', maps: ['nyc'] }, 'lamp_pts_low', { output: 'glow_quad_low', needs: ['lights'] }, 'struct_low_line', 'vehicle_low', { output: 'vehicle_low_blend', warm: false }, 'vehicle_low_a', { output: 'vehicle_low_clip', warm: false }, 'vehicle_lamp_low', { output: 'vehicle_low_l0', warm: false }, { output: 'vehicle_low_l8', warm: false }, 'vehicle_low_blend_l0', { output: 'vehicle_low_clip_l0', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};

const boxW = (o) => { const g = o.geometry; g.boundingBox || g.computeBoundingBox(); const b = g.boundingBox.clone().applyMatrix4(o.matrixWorld); return [b.min.x - 0.5, b.min.y - 0.5, b.min.z - 0.5, b.max.x + 0.5, b.max.y + 0.5, b.max.z + 0.5]; };
// what a three object is drawn with (null: not drawn)
export function kindOf(o) {
  const m = Array.isArray(o.material) ? null : o.material; if (!m || !o.geometry?.attributes.position?.count) return null;
  if (o.isPoints) return m.isPointsMaterial && m.map ? 'pts' : null;
  if (o.isLineSegments) return m.isLineBasicMaterial ? 'line' : null;
  if (!o.isMesh || o.isSkinnedMesh) return null;
  if (m._A) return o.geometry.attributes.atl && o.geometry.attributes.dmg ? 'bld' : null;
  const k = lookKey(m);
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
const PLAIN = { std: STD, mask: MASK, blend: BLEND }, LIT = { struct: STRUCT, vcol: VCOL, vcolEm: GLOWING };
const whole = (a, n) => (a ? floatsOf(a, 3) : new Float32Array(n * 3).fill(1));
// one object handed over -> its item. see: whether it shows
function hand(T, o, k, see) {
  const m = o.material, g = o.geometry, A = g.attributes, n = A.position.count, at = o.matrixWorld.elements;
  if (k === 'veh') return T.alone(o, { see }); if (k === 'bld') return T.building(o, 0, see); if (PLAIN[k] !== undefined) return T.mesh(o, PLAIN[k], see);
  if (k === 'pts') return T.points(o, () => see() && (m.opacity ?? 1) > 0, { white: !(A.color && m.vertexColors) });
  if (k === 'glow') return T.built(g, GLOW, m, { at, nor: whole(m.vertexColors && A.color, n), more: floatsOf(A.uv, 2), how: 1, order: ORDER.transparent, rank: 2 * (o.renderOrder || 0), pad: 0, see });
  if (k === 'line') return T.built(g, LINE, m, { at, nor: new Float32Array(n * 3), lines: true, order: ORDER.transparent, rank: 0, pad: 2, see });
  let V = null; if (k !== 'struct') { const C = A.color, met = m.metalness ?? 0; V = new Float32Array(n * 4); for (let i = 0; i < n; i++) { V[i * 4] = C.getX(i); V[i * 4 + 1] = C.getY(i); V[i * 4 + 2] = C.getZ(i); V[i * 4 + 3] = met; } } /* (its colour and the metalness per vertex, as runtime.js railPair) */
  return T.built(g, LIT[k], m, { at, more: V, how: V ? 2 : 0, pad: 0, see });
}

// the roots' objects not drawn yet, added (their materials loaded first, once a kind)
async function scan(ctx) {
  const S = ctx.S, roots = [S.rootOf(S.W, S.F)].flat().filter(Boolean); if (!roots.length) return;
  const list = []; for (const r of roots) { r.updateMatrixWorld(true); for (const e of pickAll(r, S.skip)) if (!S.seen.has(e[0])) list.push(e); }
  if (!list.length) return;
  for (const k of new Set(list.map(([, k]) => k))) if (!S.mats.has(k)) { S.T.pen.mats(await matsOf(ctx, k === 'veh' ? OUTPUTS[S.id].map((o) => o.output || o).filter((n) => n.startsWith('vehicle_l')) : [MATS[k]])); S.mats.add(k); }
  if (ctx.S !== S || !S.T.p) return; const T = S.T, L = list.filter(([o]) => !S.seen.has(o)); T.paint(L.filter(([, k]) => k === 'veh').map(([o]) => o.material));
  T.make(() => {
    for (const [o, k, band] of L) {
      S.seen.add(o); const it = { o, inS: inScene(o, S.F), m: o.matrixWorld.elements.slice() }; it.i = hand(T, o, k, () => it.inS && shown(o) && o.material.visible !== false); if (k === 'pts') S.pts.push(it); S.items.push(it);
      if (band) T.band(it.i, band.box, band.near, band.far); /* (a LOD's level: its band, by the core) */ else if (k === 'line') { const P = floatsOf(o.geometry.attributes.position, 3); T.band(it.i, boxOfP(P)); } else if (!S.live || k === 'pts') T.band(it.i, boxW(o)); /* (one that moves: culled by its own box, which goes with it) */
    }
    return () => { for (const [o] of L) ctx.letGo(o.geometry); }; /* (#642 keep meshes: sent and kept for the World: a mesh the build side marked lets go of its arrays, gpuFree.js coreSent: the moored boats, the stunt park) */
  }); S.fresh = true;
}
const boxOfP = (P) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i++) { const k = i % 3; b[k] = Math.min(b[k], P[i] - 2); b[k + 3] = Math.max(b[k + 3], P[i] + 2); } return b; };
// (in the scene: an object taken out of it (a site's part made again) is hidden, not shown by its own visible flag)
const inScene = (o, F) => { let p = o; while (p.parent) p = p.parent; return p === F.scene; };

// a site layer: rootOf(W, F) gives its three objects' roots (none at this place: the layer draws nothing); skip(o) leaves
// a subtree to another layer; live: its items looked at every drawn frame
export const siteLayer = (id, rootOf, skip, live = false) => registerLayer({
  id, views: ['flight'], life: id.startsWith('F.') || id === 'world.pad.group' ? 'flight' : 'world', /* (#642 keep meshes: a site is the World's; the rings are the flight's, and the launch pad's: its stand is fitted to each flight's vehicle, launchpad.js setStand, so a kept layer would keep every flight's) */ order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; ctx.S = null; if (!W) return;
    ctx.kit = kitFor(ctx).acquire(); ctx.T = new ThingsK(ctx, noWorld().E, FIXED, {});
    ctx.S = { W, F: ctx.flight, id, rootOf, skip, live, T: ctx.T, items: [], pts: [], seen: new WeakSet(), mats: new Set(), n: 0 };
    await scan(ctx);
  },
  resume(ctx) { if (ctx.S) { ctx.S.F = ctx.flight; ctx.S.fresh = true; } }, /* (#642 keep meshes: the next flight's scene looked in, at once) */
  update(ctx, { camera }) {
    const S = ctx.S; if (!S) return;
    /* (what a site adds later (the marina's moored boats as the camera nears them): looked for every 120 drawn frames) */
    if (S.n % 120 === 119 && !S.scanning) { S.scanning = true; scan(ctx).finally(() => { S.scanning = false; }); }
    /* (a site is static: its items looked at every 8th drawn frame, at once when the layer is shown or hidden or items
       were added; the glow sprites, whose opacity follows the dusk, every frame) */
    const full = live || (S.n++ & 7) === 0 || ctx.on !== S.wasOn || S.fresh; if (live) S.n++; S.fresh = false; S.wasOn = ctx.on; /* (live: a layer whose items change every frame, the rings) */
    if (!full && !S.pts.length) return;
    { const L = []; for (const it of full ? S.items : S.pts) { const e = it.o.matrixWorld.elements, m = it.m; it.inS = inScene(it.o, S.F); for (let k = 0; k < 16; k++) if (e[k] !== m[k]) { for (let j = 0; j < 16; j++) m[j] = e[j]; L.push([it.i, m]); break; } } if (L.length) S.T.move(L); }
    S.T.frame(ctx.on, camera, { quick: !full });
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

// (the Classic owners: a World property, or a named direct child of the World's group)
const named = (W, F, n) => [...W.group.children, ...(F?.scene?.children || [])].filter((o) => o.name === n);
siteLayer('stuntPark', (W, F) => named(W, F, 'stuntPark'));
siteLayer('waterPark', (W, F) => named(W, F, 'waterPark'));
siteLayer('evelJump', (W, F) => named(W, F, 'evelJump'));
siteLayer('evelJump-chute', (W, F) => named(W, F, 'evelJump-chute'), undefined, true); // (live: it hangs from the car)
siteLayer('world.pad.group', (W) => W.pad?.group);
siteLayer('world.marina.group', (W) => W.marina?.group);
siteLayer('world.helipads.group', (W) => W.helipads?.group, undefined, true); // (live: the socks turn in the wind)
/* (the Statue of Liberty: realLandmarks.js's 'liberty' in world.towns.group: the scan (a LOD: its nearest level) and its flame; the
   pedestal is with the bridges (landmarkBridges.js); and realBuildings.js's cable-car cables, 'cableCars': Lauterbrunnen's) */
export const LANDMARKS = 'world.towns.landmarks';
siteLayer(LANDMARKS, (W) => W.towns?.group?.children.filter((o) => /^liberty/.test(o.name || '') || o.name === 'cableCars'));
/* (#642 readiness: the Ring Race's twelve rings, missions.js RingRace: F.mission.group in the scene, plain lit tori
   (struct_low), the next one pulsing (its emissive and scale every frame: live). A passed ring turns green; missions.js
   sets it 30% opaque and transparent, but on a program three compiled opaque (no needsUpdate: OPAQUE writes alpha 1), so
   Classic draws it solid green too: opaque here as well (#642 readiness 2, looked at: readiness2/rings) */
registerFacts((G, add) => add('rings', !!G.flight?.mission?.rings));
siteLayer('F.mission.group', (W, F) => F?.mission?.group, undefined, true);

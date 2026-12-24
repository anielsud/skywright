// New York's landmark bridges (#642 P3, road structures) and the Statue of Liberty's pedestal, beside the road network's decks and
// piers (roadStructures.js): models (src/bridges.js), each array sent as it lies in the file, drawn by C++ (kern/things.h, src/thingsK.js). Notes: src/gfx/layers/notes/road-structures.md.
//
//   world.towns.bridges  a mesh a bridge, in the city's vertex layout but for finer normals -> building_low_ddn (one material
//                        instance, the atlas through the flight's kit); Medium up its detail levels by distance as draw ranges
//                        (Things::levels). Low: every bridge's suspenders, 1-px lines -> struct_low_line. Medium up: the main cables,
//                        suspenders and stays, rods with a colour and a radius per vertex -> struct_low_cable: each widened in the
//                        vertex stage to at least 0.7 px from its axis, blended with the alpha of what it really covers, front
//                        faces only, no depth write
//   world.towns.bridgeLights  Ultra's necklace, lamp and tower lights, points with the runway lights' material, made once the
//                        World has it -> lamp_pts_low, as the airfield's, shown while the material is lit
// Built once at the flight's start. The core culls each by its box.
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { noWorld } from '../../worldK.js';
import { ThingsK, matsOf, CABLE, LINE, SPANS, FIXED } from '../../thingsK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.towns.bridges': ['building_low_ddn', 'struct_low_line', { output: 'struct_low_cable', maps: ['nyc'], tiers: ['medium', 'high', 'ultra'] }],
  'world.towns.bridgeLights': [{ output: 'lamp_pts_low', maps: ['nyc'], tiers: ['ultra'] }],
};
export const ID = 'world.towns.bridges', LIGHTS_ID = 'world.towns.bridgeLights';
const HANGER = { color: new THREE.Color(0x3a3c40), opacity: 0.7 }, ROD = { color: new THREE.Color(0, 0, 0), opacity: 0 }; // (the suspenders'; the cables have theirs in their corners)
const list = (pos, nor, ix) => ({ attributes: { position: new THREE.BufferAttribute(pos, 3), ...(nor ? { normal: new THREE.BufferAttribute(nor, 3) } : {}) }, index: ix ? new THREE.BufferAttribute(ix, 1) : null });

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const G = ctx.flight?.world?.towns, LM = G?.landmarks, F = LM?.bridges; if (!LM || !G.group) throw new Error('no landmarks'); if (!F) return; ctx.kit = kitFor(ctx).acquire();
    const lines = F.lines(), cables = F.cables(), M = await matsOf(ctx, ['building_low_ddn', ...(lines ? ['struct_low_line'] : []), ...(cables.length ? ['struct_low_cable'] : [])]), thin = { order: ORDER.transparent, rank: 0, pad: 0 };
    ctx.group = G.group; const T = (ctx.T = new ThingsK(ctx, noWorld().E, SPANS, M)); T.reach(F.reach);
    T.make(() => { for (const it of F.items) T.span(F.mesh(it), LM.mat); for (const c of cables) T.built(list(c.pos, c.nor, c.indices), CABLE, ROD, { ...thin, more: c.col, how: 2, round: 9 }); if (lines) T.built(list(lines.pos), LINE, HANGER, { ...thin, lines: true, round: 1 }); }); /* (the cables' box with room for the widening far off) */
  },
  update(ctx, { camera }) { ctx.T?.frame(ctx.on && ctx.group.visible !== false, camera); },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

registerLayer({
  id: LIGHTS_ID, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const G = ctx.flight?.world?.towns, at = G?.landmarks?.bridges?.lights(); if (!at) return; /* (below Ultra, a map with no traced bridge: nothing) */
    ctx.kit = kitFor(ctx).acquire(); ctx.at = at; ctx.group = G.group; ctx.M = await matsOf(ctx, OUTPUTS[LIGHTS_ID]);
  },
  update(ctx, { camera }) {
    if (!ctx.M) return; const m = ctx.flight?.world?.rwyLightsMat;
    if (!ctx.T) { if (!m) return; ctx.T = new ThingsK(ctx, noWorld().E, FIXED, ctx.M); ctx.T.make((T) => { T.points({ material: m }, () => m.visible && (m.opacity ?? 1) > 0, { dim: true, ...ctx.at }); }); ctx.at = null; }
    ctx.T.frame(ctx.on && ctx.group.visible !== false, camera);
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

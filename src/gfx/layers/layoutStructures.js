// The baked layout's retaining walls and railways, drawn by C++ (kern/things.h lined): which of them there are, what is joined with what and how near each is drawn is settled there, from
// what the layout told it (src/layout/liningK.js, kern/lining.h). Here: what they wear. Notes: src/gfx/layers/notes/road-structures.md.
//
//   world.layout.structures
//     the walls (walls.js; the coarse chunks' joined by squares of 4 x 4)   mats.wall, the paving's picture -> struct_low_tex (light per corner, one read)
//     a railway's bed (gravel, no markings) -> struct_low_det; a rail bridge's deck and piers, a rail tunnel's tube (lit from within) -> struct_low: joined by squares
//     a fine chunk's rails and sleepers, within 400 m -> struct_low_vcol
// Not here: the layout's water (water.js), the cliff chunks' ground (layout.js).
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { noWorld } from '../../worldK.js';
import { ThingsK, matsOf, STRUCT, VCOL, TEX, DET, LINED } from '../../thingsK.js';
import { shown } from '../../place.js';
import { now } from '../../stepClock.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.layout.structures': ['struct_low', 'struct_low_tex', 'struct_low_vcol', 'struct_low_det'],
};
export const ID = 'world.layout.structures';
const RAIL = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.7 }); /* (rails 0.4, sleepers 0.95: one roughness between; their colours are each corner's) */

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const LY = ctx.flight?.world?.layout; if (!LY?.lining) throw new Error('no layout'); ctx.kit = kitFor(ctx).acquire(); const M = await matsOf(ctx, OUTPUTS[ID]), m = LY.mats;
    ctx.LY = LY; ctx.T = new ThingsK(ctx, noWorld().E, LINED, M, { which: ORDER.ground + 1 }); for (const [kind, mat] of [[TEX, m.wall], [DET, m.ballast], [STRUCT, m.deck], [STRUCT, m.tube], [VCOL, RAIL]]) ctx.T.skin(kind, mat); /* (in the order of kern/lining.h's parts) */
  },
  update(ctx, { camera }) { const { LY } = ctx; ctx.T.frame(ctx.on && shown(LY.group), camera, { t: now(), of: LY.lining.p, all: LY.eager() }); },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

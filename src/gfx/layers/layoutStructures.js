// The baked layout's retaining walls and railways, set up and drawn by C++ (kern/stood.h, things.h lined): which of them there are, what is joined with what and how near each is drawn is settled there, from
// what the layout told it (kern/chunks.h, lining.h). Notes: src/gfx/layers/notes/road-structures.md.
//
//   world.layout.structures
//     the walls (the coarse chunks' joined by squares of 4 x 4)   the paving's picture -> struct_low_tex (light per corner, one read)
//     a railway's bed (gravel, no markings) -> struct_low_det; a rail bridge's deck and piers, a rail tunnel's tube (lit from within) -> struct_low: joined by squares
//     a fine chunk's rails and sleepers, within 400 m -> struct_low_vcol
// Not here: the layout's water (water.js), the cliff chunks' ground (layout.js).
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { shown } from '../../place.js';
import { now } from '../../stepClock.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.layout.structures': ['struct_low', 'struct_low_tex', 'struct_low_vcol', 'struct_low_det'],
};
export const ID = 'world.layout.structures';

drawn(ID, { order: ORDER.world, bits: BITS.world, ...onSoil({ there(ctx, W) { if (W.aside) return false; if (!W.layout?.ck.lining) throw new Error('no layout'); return true; }, on: (ctx) => ctx.on && shown(ctx.world.layout.group),
  feed(ctx, v, W) { const LY = W.layout; v[0] = now(); v[4] = LY.ck.lining; v[11] = LY.eager() ? 1 : 0; } }) });

// The street furniture: crowd.js's benches, hydrants, litter baskets, trash bags, newspaper boxes, bicycles (tools/models/street), Medium and up on maps with a crowd, set up and drawn by C++ (kern/stood.h, things.h). Notes: layers/notes/people.md.
//   world.crowd.furn  the pieces in reach, a kind at a time (their records written by kern/people.h gather) -> inst_std_low, one
//                    instanced drawable a kind; the dark under them -> inst_std_low_blend (above Low its shadow-receiving twin; none casts)
// Here: which crowd it is (their shapes: kern/placeModels.h).
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.crowd.furn': [{ output: 'inst_std_low', needs: ['crowd'], tiers: ['medium', 'high', 'ultra'] }, { output: 'inst_std_low_blend', needs: ['crowd'], tiers: ['medium', 'high', 'ultra'] }],
};
export const ID = 'world.crowd.furn';

drawn(ID, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx, W) => !!W.crowd?.furnished, from: (ctx, W) => { const k = W.crowd.k; return k?.p ? k : null; }, /* (a crowd worked out again is another) */
  a: () => [], feed(ctx, v) { v[4] = ctx.from.p; }, on: (ctx) => ctx.on && ctx.world.crowd.group.visible !== false }) });

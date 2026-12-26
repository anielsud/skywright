// The street furniture: crowd.js's benches, hydrants and litter baskets, High and Ultra on maps with a crowd, set up and drawn by C++ (kern/stood.h, things.h). Notes: layers/notes/people.md.
//   world.crowd.furn  the pieces in reach, a kind at a time (their records written by kern/people.h gather) -> inst_std_low, one
//                    instanced drawable a kind (above Low its shadow-receiving twin; none casts)
// Here: their shapes (assets/models), and which crowd it is.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil, forms } from '../../soilK.js';
import { reachOf } from '../../thingsK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.crowd.furn': [{ output: 'inst_std_low', needs: ['crowd'], tiers: ['high', 'ultra'] }],
};
export const ID = 'world.crowd.furn';

drawn(ID, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx, W) => !!W.crowd?.furnKinds?.length, from: (ctx, W) => { const k = W.crowd.k; return k?.p ? k : null; }, /* (a crowd worked out again is another) */
  a: (ctx, W, E) => forms(E, W.crowd.furnKinds.map(({ geometry }) => ({ geometry, reach: reachOf(geometry) }))), feed(ctx, v) { v[4] = ctx.from.p; }, on: (ctx) => ctx.on && ctx.world.crowd.group.visible !== false }) });

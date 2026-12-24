// The street furniture in New mode (#642): crowd.js's benches, hydrants and litter baskets, High and Ultra on maps with a
// crowd (below: crowd.js makes none, so this layer makes nothing and does nothing a frame), drawn by C++ (kern/things.h, src/thingsK.js). Notes: layers/notes/people.md.
//   world.crowd.furn  the pieces in reach, a kind at a time (their records written by kern/people.h gather) -> inst_std_low, one
//                    instanced drawable a kind (above Low its shadow-receiving twin; none casts)
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { ThingsK, matsOf, inFlight, reachOf, STD, FURN } from '../../thingsK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.crowd.furn': [{ output: 'inst_std_low', needs: ['crowd'], tiers: ['high', 'ultra'] }],
};
export const ID = 'world.crowd.furn';

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) { const C = ctx.flight?.world?.crowd; if (!C?.furnKinds?.length) return; /* (below High, a map with no crowd: nothing) */ ctx.kit = kitFor(ctx).acquire(); ctx.M = await matsOf(ctx, OUTPUTS[ID]); ctx.C = C; },
  update(ctx, { camera }) {
    const C = ctx.C; if (!C) return; const k = C.k; /* (a crowd worked out again is another) */
    inFlight(ctx, C.w, k, k?.p, () => { const T = new ThingsK(ctx, k.E, FURN, ctx.M, { world: k.of }); T.make(() => { for (const m of C.furnKinds) T.many(m.geometry, STD, m.material, reachOf(m.geometry)); }); return T; })?.frame(ctx.on && C.group.visible !== false, camera, { of: k.p });
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

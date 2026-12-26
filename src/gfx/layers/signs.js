// The city's signs, Medium up (Low makes none: realCity.js has no Signs there), set up and drawn by C++ (kern/stood.h, things.h): which groups of them are wanted and which are gone, and each one made
// (kern/signs.h) as it is sent, are worked out there, in the World's module, on whose ground they stand. A group is one mesh with a drawable for each of its three materials: the shops' and
// billboards', lit at night; the street signs' and painted ads', catching the street light; Times Square's, bright by day too (inst_std_low, as the airport's signs).
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { WorldK } from '../../worldK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.towns.signs': [{ output: 'inst_std_low', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }],
};
export const ID = 'world.towns.signs';

drawn(ID, { order: ORDER.world, bits: BITS.world | BITS.city, ...onSoil({ there: (ctx, W) => !!W.towns?.city?.signs?.on, from: (ctx, W) => { const S = W.towns.city.signs; return S.p ? { E: WorldK.of(W).E, p: S.p } : null; },
  a: (ctx) => [ctx.from.p], feed(ctx, v) { v[4] = ctx.from.p; } }) });

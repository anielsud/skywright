// A building's destruction in New mode (#642 P9): the debris chunks, glass shards, rubble mounds and scorch marks of
// src/destruction.js (World.destruct), the burnt hollows and the toppling top section of a tall tower, set up and drawn by C++ (kern/debris.h, things.h) out of what
// kern/wreck.h has fall, tumble and lie there. The damaged wall itself is the
// buildings layer's (its damage program, building_low_dd); the dust, smoke and fires are effects.js's (layers/fx.js).
// Notes: src/gfx/layers/notes/effects.md.
//
// What each is made of, and why so little: kern/debris.h. Every program is in OUTPUTS: warm-drawn at the loading screen (src/gfx/LAYERS.md), so a crash links nothing.
// Name: world.destruct.group.
import { ORDER, BITS } from '../layers.js';
import { WorldK } from '../../worldK.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.destruct.group': ['inst_std_low', 'inst_std_low_blend', 'building_low_ddn', 'cavity_low'],
};
export const ID = 'world.destruct.group';
drawn(ID, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx, W) => !!W.destruct, from: (ctx, W) => ({ E: WorldK.of(W).E, p: 1 }), /* (nothing hit yet: nothing there) */
  feed(ctx, v, W) { const X = W.destruct; v[4] = X.K === WorldK.of(W) ? X.p : 0; }, on: (ctx) => { const X = ctx.world.destruct; return ctx.on && !!X.p && shown(X.group) && X.K === WorldK.of(ctx.world); } }) });

// how many are drawn: the chunks' three kinds of record; mounds, shards, marks (tools)
export function destructStats(layers) { const C = layers?.live?.get(ID)?.ctx.C; if (!C) return null; const n = [0, 1, 2, 3, 4, 5].map((k) => ({ n: C.E.thingsCount(C.p, k) })); return { chunks: n.slice(0, 3), pools: n.slice(3) }; }

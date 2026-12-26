// The rivers and streams and the waterfalls and their mist, set up and drawn by C++ (kern/waters.h Ribbons, Falls) from what it laid on the ground (kern/spill.h; src/waterways.js), in
// the light it works out for them each frame. The streams are opaque; the falls, among what is see-through, 4 and 6: before the clouds and after.
import { ORDER, BITS } from '../layers.js';
import { drawn, aloft } from '../stageK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.streams.group': [{ output: 'stream_low', needs: ['streams'] }],
  'world.falls.group': [{ output: 'fall_low', needs: ['falls'] }, { output: 'fall_low_mist', needs: ['falls'] }],
};

// one of them: k, the World's; more(o): what it is made with besides; feed(o, v, W): its numbers for a frame
const flowing = (id, k, def, more = () => [], feed = () => {}) => { const { of, feed: inAir } = aloft(), its = (ctx) => ctx.flight?.world?.[k]; drawn(id, { life: 'world', bits: BITS.world, ...def,
  of(ctx) { const o = its(ctx); if (!o) return false; const q = of(ctx); return q && { ...q, a: [q.a[0], o.p, ...more(o)] }; }, feed(ctx, v, frame) { const o = its(ctx); feed(o, v, ctx.flight.world); return inAir(ctx, v, frame) && shown(o.group); } }); };
flowing('world.streams.group', 'streams', { order: ORDER.world }, (o) => [o.water, o.bank], (o, v, W) => { v[0] = o.drawn; v[1] = W.renderer.domElement.height; });
flowing('world.falls.group', 'falls', { order: ORDER.transparent });

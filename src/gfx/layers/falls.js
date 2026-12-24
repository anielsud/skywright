// The rivers and streams (src/streams.js), the waterfalls and their mist (src/waterfalls.js), drawn by C++ (kern/waters.h Ribbons, Falls), which works out the light they are in
// each frame. Their arrays go over once. The streams are opaque; the falls, among what is see-through, 4 and 6: before the clouds and after.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Aloft, lay } from '../../skyK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.streams.group': [{ output: 'stream_low', needs: ['streams'] }],
  'world.falls.group': [{ output: 'fall_low', needs: ['falls'] }, { output: 'fall_low_mist', needs: ['falls'] }],
};

registerLayer({
  id: 'world.streams.group', views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const o = ctx.flight?.world?.streams; if (!o) return; /* (a place without streams) */ const mat = await ctx.material('stream_low'), a = o.water, b = o.bank, K = new Aloft(ctx, (E, A) => E.ribbonsNew(A, a.r, a.g, a.b, b.r, b.g, b.b), { stream_low: mat }), E = K.E;
    E.penBegin(K.p); const [P, S, D, I] = lay(E, o.pos, o.st, o.dir, o.index); E.ribbonsMake(K.p, P, S, D, o.pos.length / 3, I, o.index.length); K.pen.send(); ctx.st = { o, K };
  },
  update(ctx, frame) { const S = ctx.st; if (!S) return; const { o, K } = S; Aloft.air(ctx, frame); K.st[0] = o.drawn; K.st[1] = ctx.flight.world.renderer.domElement.height; K.E.ribbonsFrame(K.p, ctx.on && shown(o.group) ? 1 : 0); K.pen.send(); },
  dispose(ctx) { ctx.st?.K.free(); },
});
registerLayer({
  id: 'world.falls.group', views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const o = ctx.flight?.world?.falls; if (!o || !o.falls.length) return; const [fall_low, fall_low_mist] = await Promise.all([ctx.material('fall_low'), ctx.material('fall_low_mist')]), K = new Aloft(ctx, (E, A) => E.fallsNew(A), { fall_low, fall_low_mist }), E = K.E;
    E.penBegin(K.p); const [P, F, I, M] = lay(E, o.pos, o.along, o.index, o.puffs); E.fallsMake(K.p, P, F, o.pos.length / 3, I, o.index.length, M, o.puffs.length / 4); K.pen.send(); ctx.wf = { o, K };
  },
  update(ctx, frame) { const S = ctx.wf; if (!S) return; Aloft.air(ctx, frame); S.K.E.fallsFrame(S.K.p, ctx.on && shown(S.o.group) ? 1 : 0); S.K.pen.send(); },
  dispose(ctx) { ctx.wf?.K.free(); },
});

// The street furniture in New mode (#642): crowd.js's benches, hydrants and litter baskets, High and Ultra on maps with a
// crowd (below: crowd.js makes none, so this layer makes nothing and does nothing a frame). Notes: layers/notes/people.md.
//   world.crowd.furn  the pieces in reach, a kind at a time (their records written by kern/people.h gather) -> inst_std_low, one
//                    instanced drawable a kind (above Low its shadow-receiving twin; none casts)
// Per frame: a kind's records only after a gather wrote them again; else visibility.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { stdLayout, stdParams, whiteOf, indexOf, boxOf, Held } from './traffic.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): the one output, where crowd.js makes furniture */
export const OUTPUTS = {
  'world.crowd.furn': [{ output: 'inst_std_low', needs: ['crowd'], tiers: ['high', 'ultra'] }],
};
export const ID = 'world.crowd.furn';

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const C = ctx.flight?.world?.crowd; if (!C?.furnKinds?.length) return; /* (below High, a map with no crowd: nothing) */
    ctx.mat = await ctx.material('inst_std_low'); ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx);
    ctx.items = C.furnKinds.map((m) => {
      const G = m.geometry, ix = indexOf(G), mesh = ctx.mesh({ ...stdLayout(G), indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(G) });
      const mi = ctx.instance(ctx.mat); G.boundingSphere || G.computeBoundingSphere();
      return { v: 0, material: m.material, inst: new Held(ctx, mesh, mi, { r: G.boundingSphere.radius + G.boundingSphere.center.length(), tris: ix.length / 3 }) };
    });
    ctx.C = C;
  },
  update(ctx) {
    const C = ctx.C; if (!C) return;
    const ds = [], vs = [], on = ctx.on && C.group.visible !== false, R = C.k?.furniture;
    ctx.items.forEach((it, k) => {
      const I = it.inst, o = k * 9; if (R && R[o + 2] !== it.v) { I.give(C.k.rows(R[o], R[o + 1]), R[o + 1], true, R, o + 3); it.v = R[o + 2]; }
      stdParams(ctx.kit, I.mi, it.material, ctx.white);
      ds.push(I.d); vs.push(on && I.n > 0);
    });
    ctx.gfx.visibility(ds, vs); /* (absolute every frame: three drawables) */
  },
  dispose(ctx) { ctx.kit?.release(); },
});
/* what the layer draws (tools) */
export function furnitureStats(layers) { const L = layers?.live?.get(ID)?.ctx.items; return L ? { drawables: L.filter((it) => it.inst.n).length, pieces: L.reduce((s, it) => s + it.inst.n, 0), tris: L.reduce((s, it) => s + it.inst.n * it.inst.tris, 0), perKind: L.map((it) => [it.inst.n, it.inst.tris]) } : null; }

// The street furniture in New mode (#642): crowd.js's benches, hydrants and litter baskets, High and Ultra on maps with a
// crowd (below: crowd.js makes none, so this layer makes nothing and does nothing a frame). Notes: layers/notes/people.md.
//   world.crowd.furn  crowd.js's group 'streetFurniture' (the World's crowd.furn): one three InstancedMesh a kind, which crowd.js gather() fills with
//                    the pieces in reach (and replaces with a bigger one when it grows) -> inst_std_low, one instanced
//                    drawable a kind (above Low its shadow-receiving twin, as Classic's receiveShadow; none casts)
// Per frame: a kind's records only after a gather changed them (its mesh or its instanceMatrix version); else visibility.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { stdLayout, stdParams, whiteOf, indexOf, boxOf, Inst } from './traffic.js';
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
    /* (the three geometries stay the same when a mesh grows: the core's mesh, instance and records made here, once) */
    ctx.items = C.furnKinds.map((m) => {
      const G = m.geometry, ix = indexOf(G), mesh = ctx.mesh({ ...stdLayout(G), indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(G) });
      const mi = ctx.instance(ctx.mat); G.boundingSphere || G.computeBoundingSphere();
      return { inst: new Inst(ctx, mesh, mi, { r: G.boundingSphere.radius + G.boundingSphere.center.length(), tris: ix.length / 3 }), o: null, v: -1 };
    });
    ctx.C = C;
  },
  update(ctx) {
    const C = ctx.C; if (!C) return;
    const ds = [], vs = [], on = ctx.on && C.furn.visible !== false;
    ctx.items.forEach((it, k) => {
      const o = C.furnKinds[k], I = it.inst;
      if (o !== it.o || o.instanceMatrix.version !== it.v) {
        it.o = o; it.v = o.instanceMatrix.version; const A = o.instanceMatrix.array;
        I.begin(); for (let i = 0; i < o.count; i++) I.add(A, i * 16); I.send();
      }
      stdParams(ctx.kit, I.mi, o.material, ctx.white);
      ds.push(I.d); vs.push(on && o.visible && I.n > 0);
    });
    ctx.gfx.visibility(ds, vs); /* (absolute every frame: three drawables) */
  },
  dispose(ctx) { ctx.kit?.release(); },
});
/* what the layer draws (tools) */
export function furnitureStats(layers) { const L = layers?.live?.get(ID)?.ctx.items; return L ? { drawables: L.filter((it) => it.inst.n).length, pieces: L.reduce((s, it) => s + it.inst.n, 0), tris: L.reduce((s, it) => s + it.inst.n * it.inst.tris, 0), perKind: L.map((it) => [it.inst.n, it.inst.tris]) } : null; }

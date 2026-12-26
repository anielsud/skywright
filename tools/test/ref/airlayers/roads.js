// (tools/test/roadtilesk.js: the layer as it was when the road tiles were three.js meshes: src/gfx/layers/roads.js of 774c0fcfb, over ref/roads/page.js's: each mesh of theirs in a block
// of its own, drawn by the layer as it is. What a ribbon wears, its parameters, how far it is seen: tools/test/landk.js)
import { def } from './defs.js';
import { putIn } from '../../../../src/kernMod.js';
import { noWorld } from '../../../../src/worldK.js';
import { layerDefs } from '../../../../src/gfx/layers.js';
import { recOf, lender } from '../roads/block.js';

const ID = 'world.roadGroup.ribbons', KEY = { tarmac: 'tarmac', deck: 'deck', shoulder: 'shoulder', walk: 'sidewalk', path: 'paths', skirt: 'skirt' }, now = () => layerDefs().find((d) => d.id === ID);
def({
  ...Object.fromEntries(['id', 'views', 'life', 'order', 'bits'].map((k) => [k, { id: ID, views: ['flight'], life: 'world', order: 24, bits: 17 }[k]])),
  async create(ctx) {
    const W = ctx.flight.world, G = W.roadGroup, S = G.userData.structs, RB = G.userData.ribbonMats; ctx.U = lender(noWorld().E, putIn, S); ctx.G = G; ctx.of = new Map(Object.entries(KEY).filter(([k]) => RB[k] && !(k === 'skirt' && W.loc.city)).map(([k, key]) => [RB[k], key])); ctx.had = new Set();
    ctx.flight = { ...ctx.flight, world: Object.create(W, { roadGroup: { value: { get visible() { return G.visible; }, userData: ctx.U } } }) }; await now().create(ctx);
  },
  update(ctx, o) {
    ctx.G.userData.tiles.forEach((t, i) => { if (!t.built) return; const walks = new Map((t.walks || []).map((k) => [k.m, k.split]));
      for (const m of t.meshes) { const key = m.isMesh && !m.isInstancedMesh && ctx.of.get(m.material); if (!key || ctx.had.has(m) || (key === 'skirt' && (m.userData?.standIn || !m.geometry.attributes.position.count))) continue; ctx.had.add(m); const r = recOf(m.geometry, key, { split: walks.get(m) ?? 0 }); if (key === 'skirt') r.attrs = r.attrs.filter(([n]) => n === 'position'); ctx.U.give(i, { geos: [r] }); } });
    now().update(ctx, o);
  },
  dispose(ctx) { now().dispose(ctx); },
});

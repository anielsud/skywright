// The core terrain's layers (#642 P1): the World's core terrain chunks (world.terrain), the near-camera patch (world.patch)
// and the close-up ground (world.detail), drawn by C++ (kern/land.h, src/landK.js) with terrain_low's lean outputs, a part
// at a time: the cheapest that has what its box and the place need.
//
// The core's grids are made once (World.buildTerrain / coreChunks; the layout takes cells out where its own ground is drawn: layout/runtime.js cover,
// trimCore) and stay in the BufferGeometry objects they always had: the build side's data, never drawn by three. What of them moved since the last
// frame is told to the C++: arrays rewritten (an attribute's or the index's version: needsUpdate), the draw range, whether each is shown.
// The patch and the detail are worked out in C++ (kern/closeup.h, src/closeUpK.js: World.near) as the camera moves, and read from where they lie.
// The core and the patch take their normal from the baked map (terrain_low_layout); the detail from its own mesh, with no skipRect (terrain_low_detail).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { LandK, KIND, LADDER } from '../../landK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.terrain': [{ output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_m', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_s', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_f', needs: ['rock'] }],
  'world.patch': [{ output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_m', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_s', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_f', needs: ['rock'] }],
  'world.detail': [{ output: 'terrain_low_detail_lean', needs: ['!rock'] }, { output: 'terrain_low_detail_lean_m', needs: ['!rock'] }, { output: 'terrain_low_detail_lean_s', needs: ['!rock'] }, { output: 'terrain_low_detail_lean_f', needs: ['rock'] }],
};


const ALL = 0xffffffff, wide = (I) => (I.array instanceof Uint32Array ? 1 : 0);

// one layer: the meshes of one World property (they share one three material)
function terrainLayer(id, pick, kind) {
  registerLayer({
    id, views: ['flight'], life: 'world', order: ORDER.ground, bits: BITS.world | BITS.ground,
    async create(ctx) {
      const W = ctx.flight?.world, objs = W ? pick(W) : null; if (!objs?.length) return;
      ctx.kit = kitFor(ctx).acquire(); const outs = LADDER[kind], ids = await Promise.all(outs.map((o) => ctx.material(o)));
      const K = (ctx.K = new LandK(ctx.kit)), mat = objs[0].material, skin = K.terrain(KIND[kind], mat.userData.U, mat); K.open(ctx, Object.fromEntries(outs.map((o, i) => [o, ids[i]])));
      K.begin();
      ctx.parts = objs.map((obj) => { const P = obj.geometry.attributes.position, I = obj.geometry.index;
        K.E.laGeo(K.p, skin, P.count, K.tmp(P.array), 0, K.tmp(I.array), I.count, wide(I), 1); return { obj, P, ver: P.version, ix: I.version }; });
      K.send();
    },
    update(ctx) {
      const K = ctx.K; if (!ctx.parts) return; const E = K.E; K.feed(); K.begin();
      ctx.parts.forEach((d, i) => { const I = d.obj.geometry.index;
        if (d.P.version !== d.ver) { d.ver = d.P.version; E.laRewrite(K.p, i, 0, K.tmp(d.P.array), d.P.array.byteLength); }
        if (I.version !== d.ix) { d.ix = I.version; E.laRewrite(K.p, i, 0xff, K.tmp(I.array), I.array.byteLength); } });
      const G = new Int32Array(E.memory.buffer, E.laGeos(K.p) >>> 0, ctx.parts.length * 10); /* (kern/land.h Geo: its set, from, how many, shown, box) */
      ctx.parts.forEach(({ obj }, i) => { const r = obj.geometry.drawRange; G[i * 10 + 1] = r.start; G[i * 10 + 2] = Number.isFinite(r.count) ? r.count : ALL; G[i * 10 + 3] = obj.visible && obj.layers.mask !== 0 && (obj.parent ? obj.parent.visible : true) ? 1 : 0; });
      K.frame(ctx.on);
    },
    dispose(ctx) { ctx.K?.free(); ctx.kit?.release(); },
  });
}

// the patch or the detail: one square that moves with the camera (its box moves with it: not culled)
function nearLayer(id, which, kind) {
  registerLayer({
    id, views: ['flight'], life: 'world', order: ORDER.ground, bits: BITS.world | BITS.ground,
    async create(ctx) {
      const W = ctx.flight?.world, near = W?.near; if (!near) return; ctx.near = near; ctx.world = W;
      ctx.kit = kitFor(ctx).acquire(); const outs = LADDER[kind], ids = await Promise.all(outs.map((o) => ctx.material(o))), mat = which === 'detail' ? W.detailMat : W.patchMat;
      const K = (ctx.K = new LandK(ctx.kit)), skin = K.terrain(KIND[kind], mat.userData.U, mat); K.open(ctx, Object.fromEntries(outs.map((o, i) => [o, ids[i]])));
      near.open(); const q = (ctx.q = near[which]), P = q.array(0), N = q.array(1), I = q.array(2);
      K.begin(); K.E.laGeo(K.p, skin, q.many(0), K.lent(P), N ? K.lent(N) : 0, K.lent(I), I.length, q.many(2), 0); K.send(); ctx.ver = q.ver; ctx.of = near.K;
    },
    update(ctx) {
      const { K, q, near, world } = ctx; if (!q) return; const E = K.E; near.open(); K.feed(); K.begin();
      if (q.shown && !q.covered && (q.ver !== ctx.ver || near.K !== ctx.of)) { ctx.ver = q.ver; ctx.of = near.K; for (const b of [0, 1]) { const A = q.array(b); if (A) E.laRewrite(K.p, 0, b, K.lent(A), A.byteLength); } }
      new Int32Array(E.memory.buffer, E.laGeos(K.p) >>> 0, 4).set([0, ALL, q.shown && !q.covered && world.group.visible ? 1 : 0], 1);
      K.frame(ctx.on);
    },
    dispose(ctx) { ctx.K?.free(); ctx.kit?.release(); },
  });
}

terrainLayer('world.terrain', (W) => W.terrain?.children.filter((o) => o.isMesh), 'core');
nearLayer('world.patch', 'patch', 'core');
nearLayer('world.detail', 'detail', 'detail');

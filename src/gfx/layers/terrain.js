// The core terrain's layers (#642 P1): the World's core terrain chunks (world.terrain), the near-camera patch (world.patch)
// and the close-up ground (world.detail), drawn by C++ (kern/land.h, src/landK.js) with terrain_low's lean outputs, a part
// at a time: the cheapest that has what its box and the place need.
//
// The core is made there from the World's heights (H: 4 or 8 squares a side), and there too what the layout's own ground covers of it is left out.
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


const ALL = 0xffffffff, SQUARES = { low: 4, other: 8 }; /* (the core is drawn in this many squares a side; Low: fewer, bigger: a draw is the cost on a tablet, #474) */

registerLayer({
  id: 'world.terrain', views: ['flight'], life: 'world', order: ORDER.ground, bits: BITS.world | BITS.ground,
  async create(ctx) {
    const W = ctx.flight?.world, mat = W?.terrainMat; if (!mat) return; ctx.world = W;
    ctx.kit = kitFor(ctx).acquire(); const outs = LADDER.core, ids = await Promise.all(outs.map((o) => ctx.material(o))), LY = W.layout?.mats ? W.layout : null;
    const K = new LandK(ctx.kit, LY?.sk), skin = K.terrain(KIND.core, mat.userData.U, mat); K.open(ctx, Object.fromEntries(outs.map((o, i) => [o, ids[i]])));
    K.begin(); K.E.laCore(K.p, skin, K.lent(W.H), W.N, W.half, W.step, Math.min(SQUARES[W.qName] ?? SQUARES.other, W.N)); K.send(); ctx.K = K;
  },
  update(ctx) { const K = ctx.K; if (K) K.frame(ctx.on && ctx.world.group.visible); },
  dispose(ctx) { ctx.K?.free(); ctx.kit?.release(); },
});

// the patch or the detail: one square that moves with the camera (its box moves with it: not culled)
function nearLayer(id, which, kind) {
  registerLayer({
    id, views: ['flight'], life: 'world', order: ORDER.ground, bits: BITS.world | BITS.ground,
    async create(ctx) {
      const W = ctx.flight?.world, near = W?.near; if (!near) return; ctx.near = near; ctx.world = W;
      ctx.kit = kitFor(ctx).acquire(); const outs = LADDER[kind], ids = await Promise.all(outs.map((o) => ctx.material(o))), mat = which === 'detail' ? W.detailMat : W.patchMat;
      const K = (ctx.K = new LandK(ctx.kit)), skin = K.terrain(KIND[kind], mat.userData.U, mat); K.open(ctx, Object.fromEntries(outs.map((o, i) => [o, ids[i]])));
      near.open(); const q = (ctx.q = near[which]), P = q.array(0), N = q.array(1), I = q.array(2);
      K.begin(); K.E.laGeo(K.p, skin, q.many(0), K.lent(P), N ? K.lent(N) : 0, K.lent(I), I.length, q.many(2), 0); K.send(); ctx.geo = K.E.laGeos(K.p) >>> 0; ctx.ver = q.ver; ctx.of = near.K;
    },
    update(ctx) {
      const { K, q, near, world } = ctx; if (!q) return; const E = K.E; near.open();
      if (q.shown && !q.covered && (q.ver !== ctx.ver || near.K !== ctx.of)) { ctx.ver = q.ver; ctx.of = near.K; K.feed(); K.begin(); for (const b of [0, 1]) { const A = q.array(b); if (A) E.laRewrite(K.p, 0, b, K.lent(A), A.byteLength); } K.send(); }
      new Int32Array(E.memory.buffer, ctx.geo, 4).set([0, ALL, q.shown && !q.covered && world.group.visible ? 1 : 0], 1);
      K.frame(ctx.on);
    },
    dispose(ctx) { ctx.K?.free(); ctx.kit?.release(); },
  });
}

nearLayer('world.patch', 'patch', 'core');
nearLayer('world.detail', 'detail', 'detail');

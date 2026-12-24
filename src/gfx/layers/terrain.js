// The core terrain's layers (#642 P1): the World's core terrain chunks (world.terrain), the near-camera patch (world.patch)
// and the close-up ground (world.detail), drawn by C++ (kern/land.h, src/landK.js) with terrain_low's lean outputs, a part
// at a time: the cheapest that has what its box and the place need.
//
// Build side: World.buildTerrain / coreChunks / buildPatch / buildDetail make these grids once and World.updatePatch /
// updateDetail rewrite the patch's and detail's vertices in place as the camera moves; the layout (layout/runtime.js cover,
// trimCore, coverRect) takes cells and whole meshes out where its own ground is drawn. They keep their arrays in the
// BufferGeometry / Mesh objects they always had (World.sampleGrid, trimCore, coverRect, tools/test/roadcheck.js read and
// write them): the build side's data, never drawn by three.
// Here: what of that moved since the last frame, told to the C++: arrays rewritten (an attribute's or the index's version:
// needsUpdate), the draw range (trimCore), whether each is shown (its visible flag; its layer mask, 0 where drawn chunks
// cover all of it). The core chunks and the patch take their normal from the baked map (terrain_low_layout); the detail
// from its own mesh, with no skipRect (terrain_low_detail).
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
function terrainLayer(id, pick, kind, culling = true) {
  registerLayer({
    id, views: ['flight'], life: 'world', order: ORDER.ground, bits: BITS.world | BITS.ground,
    async create(ctx) {
      const W = ctx.flight?.world, objs = W ? pick(W) : null; if (!objs?.length) return;
      ctx.kit = kitFor(ctx).acquire(); const outs = LADDER[kind], ids = await Promise.all(outs.map((o) => ctx.material(o))), own = kind === 'detail';
      const K = (ctx.K = new LandK(ctx.kit)), mat = objs[0].material, skin = K.terrain(KIND[kind], mat.userData.U, mat); K.open(ctx, Object.fromEntries(outs.map((o, i) => [o, ids[i]])));
      K.begin();
      ctx.parts = objs.map((obj) => { const { position: P, normal: N } = obj.geometry.attributes, I = obj.geometry.index;
        K.E.laGeo(K.p, skin, P.count, K.tmp(P.array), own ? K.tmp(N.array) : 0, K.tmp(I.array), I.count, wide(I), culling ? 1 : 0); return { obj, bufs: own ? [P, N] : [P], ver: [P.version, own ? N.version : 0], ix: I.version }; });
      K.send();
    },
    update(ctx) {
      const K = ctx.K; if (!ctx.parts) return; const E = K.E; K.feed(); K.begin();
      ctx.parts.forEach((d, i) => { const I = d.obj.geometry.index;
        d.bufs.forEach((A, b) => { if (A.version !== d.ver[b]) { d.ver[b] = A.version; E.laRewrite(K.p, i, b, K.tmp(A.array), A.array.byteLength); } });
        if (I.version !== d.ix) { d.ix = I.version; E.laRewrite(K.p, i, 0xff, K.tmp(I.array), I.array.byteLength); } });
      const G = new Int32Array(E.memory.buffer, E.laGeos(K.p) >>> 0, ctx.parts.length * 10); /* (kern/land.h Geo: its set, from, how many, shown, box) */
      ctx.parts.forEach(({ obj }, i) => { const r = obj.geometry.drawRange; G[i * 10 + 1] = r.start; G[i * 10 + 2] = Number.isFinite(r.count) ? r.count : ALL; G[i * 10 + 3] = obj.visible && obj.layers.mask !== 0 && (obj.parent ? obj.parent.visible : true) ? 1 : 0; });
      K.frame(ctx.on);
    },
    dispose(ctx) { ctx.K?.free(); ctx.kit?.release(); },
  });
}

terrainLayer('world.terrain', (W) => W.terrain?.children.filter((o) => o.isMesh), 'core');
terrainLayer('world.patch', (W) => (W.patch ? [W.patch] : null), 'core', false); /* (its box moves with it: not culled, as three culled it by a sphere made each move) */
terrainLayer('world.detail', (W) => (W.detail ? [W.detail] : null), 'detail', false);

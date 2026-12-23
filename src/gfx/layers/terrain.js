// The core terrain's draw side for the render core (#642 P1): the World's core terrain chunks (world.terrain), the
// near-camera detail patch (world.patch) and the close-up ground detail (world.detail), drawn with the owned terrain
// material (gfx/materials/terrain_low.mat).
//
// Build side (shared, unchanged): World.buildTerrain / coreChunks / buildPatch / buildDetail make these grids once and
// World.updatePatch / updateDetail rewrite the patch's and detail's vertices in place as the camera moves; the layout
// (layout/runtime.js cover, trimCore, coverRect) takes cells and whole meshes out where its own ground is drawn. They
// keep their arrays in the three BufferGeometry / Mesh objects they always had: those are the build side's data here
// (World.sampleGrid, the layout's trimCore and coverRect, tools/test/roadcheck.js read and write them), never drawn by
// three in New mode (there is no three renderer).
// New draw side (this file): one core mesh per three geometry, its arrays uploaded as they are; then, each frame, what
// three's renderer would have acted on:
//   - a geometry attribute or index whose version moved (needsUpdate: the patch and detail moving, trimCore) is sent
//     again (MESH_DATA), and the geometry's draw range (trimCore's setDrawRange) as DRAW_RANGE;
//   - visibility: the mesh's own visible flag (updatePatch / updateDetail hide them) and its layer mask (the layout's
//     cover hides a mesh wholly under drawn chunks by layers.mask = 0), and the layer shown (Layers.show);
//   - the material's uniforms (skipRect, shadowOn, the satellite colour balance, the layout window, the tubes) as
//     parameters, sent when they change (groundKit.js).
// What is kept on the CPU: nothing beyond the World's own arrays (it rewrites them in place); the core keeps no copy.
// Materials (terrain_low.mat variants, CONVENTIONS.md): the core chunks and the patch are Classic's terrain3-real-lean|
// layout3 program (normal from the baked map, layout cut, skipRect): terrain_low_layout; the detail is the same with
// the mesh's own normal and no skipRect, clipped by the layout too (terrain3-detail-real-lean|layout3): terrain_low_detail.
// Since #642 ground adopt drawn with those families' lean outputs, per part (groundKit.js groundPick: the features its box
// and the place need).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor, terrainParams, groundOutputs, groundPick, boxOfGeo, Watch } from './groundKit.js';
import { TUBES } from '../../shaders.js';
import { LandK, OTHER_SET } from '../../landK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.terrain': [{ output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_m', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_s', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_f', needs: ['rock'] }],
  'world.patch': [{ output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_m', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_s', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_f', needs: ['rock'] }],
  'world.detail': [{ output: 'terrain_low_detail_lean', needs: ['!rock'] }, { output: 'terrain_low_detail_lean_m', needs: ['!rock'] }, { output: 'terrain_low_detail_lean_s', needs: ['!rock'] }, { output: 'terrain_low_detail_lean_f', needs: ['rock'] }],
};

const F32 = (slot, off = 0, stride = 12) => ({ slot, type: 'f32x3', buffer: slot === 'position' ? 0 : 1, offset: off, stride });

// a core mesh for a three geometry: position (and the normal into custom0 where the material reads it), its index
function meshOf(ctx, kit, g, withNormal) {
  const P = g.attributes.position, N = g.attributes.normal, I = g.index, n = P.count;
  const attributes = [F32('position')], buffers = [P.array];
  if (withNormal) { attributes.push({ slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 }); buffers.push(N.array); }
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox, aabb = { center: [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2], half: [(b.max.x - b.min.x) / 2 + 1, (b.max.y - b.min.y) / 2 + 1, (b.max.z - b.min.z) / 2 + 1] };
  const big = I.array instanceof Uint32Array;
  const mesh = ctx.mesh({ vertexCount: n, indexCount: I.count, indexType: big ? 'u32' : 'u16', attributes, buffers, indices: I.array, aabb });
  kit.note(P.array.byteLength + (withNormal ? N.array.byteLength : 0) + I.array.byteLength);
  return { mesh, g, ver: [P.version, withNormal ? N.version : 0, I.version], range: null, withNormal };
}

// per frame: what moved in the build side's geometry, sent again; the draw range; returns whether it is drawn
function sync(ctx, kit, d, obj) {
  const g = d.g, P = g.attributes.position, N = g.attributes.normal, I = g.index, gfx = ctx.gfx;
  if (P.version !== d.ver[0]) { gfx.meshData(d.mesh, 0, P.array); kit.note(P.array.byteLength); d.ver[0] = P.version; g.computeBoundingBox(); d.moved = ctx.K.move(d.bit, boxOfGeo(g)); } /* (the box groundPick reads: the patch and detail move) */
  if (d.withNormal && N.version !== d.ver[1]) { gfx.meshData(d.mesh, 1, N.array); kit.note(N.array.byteLength); d.ver[1] = N.version; }
  if (I.version !== d.ver[2]) { gfx.meshData(d.mesh, 'index', I.array); kit.note(I.array.byteLength); d.ver[2] = I.version; }
  const st = g.drawRange.start, ct = Number.isFinite(g.drawRange.count) ? g.drawRange.count : 0xffffffff, rk = st + ':' + ct;
  if (rk !== d.range) { gfx.drawRange(d.draw, st, ct); d.range = rk; }
  return obj.visible && obj.layers.mask !== 0 && (obj.parent ? obj.parent.visible : true);
}

// one layer: a set of three meshes of one World property (the meshes share one three material); an instance per output
// of the family (#642 ground adopt: groundKit.js groundPick), each part drawn with the one its box and the place need
function terrainLayer(id, pick, family, withNormal, culling = true) {
  registerLayer({
    id, views: ['flight'], life: 'world', order: ORDER.ground, bits: BITS.world | BITS.ground,
    async create(ctx) {
      const W = ctx.flight?.world, objs = W ? pick(W) : null; if (!objs?.length) return;
      const kit = (ctx.kit = kitFor(ctx).acquire()), outs = groundOutputs(family), mats = await Promise.all(outs.map((o) => ctx.material(o)));
      ctx.mat = objs[0].material; ctx.mis = new Map(outs.map((o, i) => [o, ctx.instance(mats[i])]));
      const U = ctx.mat.userData.U, K = (ctx.K = new LandK()); K.look(TUBES, [U]); ctx.watch = new Watch(kit).of(ctx.mat); ctx.wait = true;
      ctx.slot = new Map(outs.map((o) => [o, K.slot()])); /* (an output: what its instance waits on) */
      ctx.parts = objs.map((o) => { const d = meshOf(ctx, kit, o.geometry, withNormal); d.obj = o; d.st = K.set(OTHER_SET); d.bit = K.add(d.st, 0, 0, 0, boxOfGeo(o.geometry)); d.out = groundPick(family, K.need(d.bit));
        d.draw = ctx.gfx.createDrawable({ mesh: d.mesh, mi: ctx.mis.get(d.out), order: ORDER.ground, layers: BITS.world | BITS.ground, hidden: true, culling }); K.draws(d.bit, d.draw); K.on(d.bit, ctx.slot.get(d.out)); return d; });
    },
    update(ctx) {
      if (!ctx.parts) return; const kit = ctx.kit, K = ctx.K, g = ctx.gfx, U = ctx.mat.userData.U;
      kit.layBits(); kit.gTables(U); let all = ctx.watch.dirty() || ctx.wait; if (all) K.look(TUBES, [U]);
      for (const d of ctx.parts) { K.hide(d.st, !sync(ctx, kit, d, d.obj)); all ||= d.moved; }
      if (all) { /* (what the parameters are read from changed, or a part moved: its program again, the parameters of those in use) */
        const used = ctx.used ||= new Set(); used.clear(); ctx.wait = false;
        for (const d of ctx.parts) { d.moved = false; const out = groundPick(family, K.need(d.bit)); used.add(out); if (out !== d.out) { d.out = out; g.setMaterial(d.draw, ctx.mis.get(out)); K.on(d.bit, ctx.slot.get(out)); } }
        for (const o of used) { const ok = terrainParams(kit, ctx.mis.get(o), ctx.mat); K.ok(ctx.slot.get(o), ok); if (!ok) ctx.wait = true; } /* (until every image is in: hidden) */
      }
      K.step(ctx.on, g);
    },
    dispose(ctx) { for (const d of ctx.parts || []) ctx.gfx.destroyDrawable(d.draw); ctx.K?.free(); if (ctx.mis) for (const mi of ctx.mis.values()) ctx.kit?.forget(mi); ctx.kit?.release(); },
  });
}

/* (#642 ground adopt: terrain_low_layout's and terrain_low_detail's lean outputs, per part: groundKit.js LADDER) */
terrainLayer('world.terrain', (W) => W.terrain?.children.filter((o) => o.isMesh), 'terrain_low_layout', false);
terrainLayer('world.patch', (W) => (W.patch ? [W.patch] : null), 'terrain_low_layout', false, false); /* (its box moves with it: not culled, as three culled it by a sphere made each move) */
terrainLayer('world.detail', (W) => (W.detail ? [W.detail] : null), 'terrain_low_detail', true, false); /* (frustumCulled false in Classic too) */

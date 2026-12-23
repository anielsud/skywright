// A boat's wake and the rocket mode's speed streaks in New mode (#642 P9): src/boatFX.js's ribbon (F.boatFx.mesh) and
// src/streaks.js's lines (F.streaks.lines). Notes: src/gfx/layers/notes/effects.md.
//
//   build side   boatFX.js / streaks.js: both rebuild their vertices every frame they show (the wake from a ring of
//                points dropped behind the boat, the streaks round the camera); unchanged
//   Classic      unchanged: the Mesh (MeshBasicMaterial, vertex colours, transparent) and the LineSegments (additive)
//   New          this module: one drawable each over a mesh of the same size (trail_blend_low, trail_add_low: 1 px lines
//                as Classic's), the vertices the build side wrote sent while it shows (the used range only: the wake's
//                draw range), the opacity when it changes
// Its programs are in OUTPUTS: linked at the loading screen by the warm-up (src/gfx/LAYERS.md).
import { registerLayer, ORDER, BITS } from '../layers.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'F.boatFx.mesh': [{ output: 'trail_blend_low', needs: ['boatfx'] }],
  'F.streaks.lines': [{ output: 'trail_add_low', needs: ['streaks'] }],
};

export const WAKE = 'F.boatFx.mesh', STREAKS = 'F.streaks.lines';

// what boatFX.js and streaks.js write (their `trail`): positions and colours (rgba) of n corners, `count` of them drawn
function make(ctx, o, mat) {
  const n = o.n, ix = o.index || Uint16Array.from({ length: n }, (_, i) => i);
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indices: ix, primitive: o.lines ? 'lines' : 'triangles', aabb: { center: [0, 0, 0], half: [1e5, 1e4, 1e5] },
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x4', buffer: 1, offset: 0, stride: 16 }],
    buffers: [new Float32Array(n * 3), new Float32Array(n * 4)] });
  const mi = ctx.instance(mat), d = ctx.drawable({ mesh, mi, culling: false, offset: 0, count: o.lines ? 2 : 3 });
  ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: o.order * 2, globalBlend: true });
  if (o.offset) ctx.gfx.setState(mi, { polygonOffset: o.offset });
  ctx.gfx.setParam(mi, 'trail', 'float4', [o.opacity, o.haze ? 1 : 0, 0, 0]);
  return { o, mesh, mi, d, vis: true, cnt: -1, op: o.opacity };
}
const layer = (id, find, mat) => registerLayer({
  id, views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { const o = find(ctx.flight); ctx.T = o ? make(ctx, o, await ctx.material(mat)) : null; }, /* (no boat, no rocket: nothing made, nothing to do; the program is linked with the flight that has one) */
  update(ctx) {
    const T = ctx.T; if (!T) return;
    const o = T.o, g = ctx.gfx; if (find(ctx.flight) !== o) return;
    const on = ctx.on && o.visible && o.count > 0;
    if (on) {
      const nv = o.lines ? o.n : Math.min(o.n, Math.ceil(o.count / 18 + 1) * 6); /* (the wake: its first k + 1 points' 6 corners each hold every triangle drawn) */
      g.meshData(T.mesh, 0, o.pos.subarray(0, nv * 3)); g.meshData(T.mesh, 1, o.col.subarray(0, nv * 4));
      if (o.count !== T.cnt) { g.drawRange(T.d, 0, o.count); T.cnt = o.count; }
      if (o.opacity !== T.op) { T.op = o.opacity; g.setParam(T.mi, 'trail', 'float4', [T.op, o.haze ? 1 : 0, 0, 0]); }
    }
    if (on !== T.vis) { g.visibility([T.d], on); T.vis = on; }
  },
});
layer(WAKE, (F) => F?.boatFx?.trail, 'trail_blend_low');
layer(STREAKS, (F) => F?.streaks?.trail, 'trail_add_low');

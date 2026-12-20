// A boat's wake and the rocket mode's speed streaks in New mode (#642 P9): src/boatFX.js's ribbon (F.boatFx.mesh) and
// src/streaks.js's lines (F.streaks.lines). Notes: src/gfx/layers/notes/effects.md.
//
//   build side   boatFX.js / streaks.js: both rebuild their vertices every frame they show (the wake from a ring of
//                points dropped behind the boat, the streaks round the camera); unchanged
//   Classic      unchanged: the Mesh (MeshBasicMaterial, vertex colours, transparent) and the LineSegments (additive)
//   New          this module: one drawable each over a mesh of the same size (trail_blend_low, trail_add_low: 1 px lines
//                as Classic's), the vertices the build side wrote sent while it shows (the used range only: the wake's
//                draw range), the opacity when it changes
// Warm draw: each drawable shown for WARM drawn frames from create with nothing drawn (an empty range is no draw: a
// degenerate triangle / line of the first vertex), so its program is linked at load.
import { registerLayer, ORDER, BITS } from '../layers.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'F.boatFx.mesh': ['trail_blend_low'],
  'F.streaks.lines': ['trail_add_low'],
};

export const WAKE = 'F.boatFx.mesh', STREAKS = 'F.streaks.lines';
const WARM = 4;
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

// the object's vertices in trail_low's layout: position, colour as rgba (rgb + 1)
function make(ctx, o, mat, lines) {
  const g = o.geometry, A = g.attributes, n = A.position.count, ci = A.color.itemSize;
  const col = new Float32Array(n * 4), ix = g.index ? Uint16Array.from(g.index.array) : Uint16Array.from({ length: n }, (_, i) => i);
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indices: ix, primitive: lines ? 'lines' : 'triangles', aabb: { center: [0, 0, 0], half: [1e5, 1e4, 1e5] },
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x4', buffer: 1, offset: 0, stride: 16 }],
    buffers: [new Float32Array(n * 3), col] });
  const mi = ctx.instance(mat), m = o.material, d = ctx.drawable({ mesh, mi, culling: false, offset: 0, count: lines ? 2 : 3 });
  ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: o.renderOrder * 2, globalBlend: true });
  if (m.polygonOffset) ctx.gfx.setState(mi, { polygonOffset: [m.polygonOffsetFactor, m.polygonOffsetUnits] });
  ctx.gfx.setParam(mi, 'trail', 'float4', [m.opacity ?? 1, m.fog === false ? 0 : 1, 0, 0]);
  return { o, mesh, mi, d, col, ci, n, lines, vis: true, cnt: -1, op: m.opacity, warm: WARM };
}
const layer = (id, find, mat, lines) => registerLayer({
  id, views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { const o = find(ctx.flight); ctx.T = o ? make(ctx, o, await ctx.material(mat), lines) : null; }, /* (no boat, no rocket: nothing made, nothing to do; the program is linked with the flight that has one) */
  update(ctx) {
    const T = ctx.T; if (!T) return;
    const o = T.o, g = ctx.gfx, G = o.geometry, A = G.attributes;
    if (find(ctx.flight) !== o) return;
    const count = G.index ? Math.min(G.index.count, G.drawRange.count) : Math.min(T.n, G.drawRange.count), on = ctx.on && shown(o) && count > 0;
    if (on) {
      const nv = lines ? T.n : Math.min(T.n, Math.ceil(count / 18 + 1) * 6), p = A.position.array, c = A.color.array; /* (the wake: its first k + 1 points' 6 vertices each hold every triangle drawn) */
      for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) T.col[i * 4 + k] = c[i * T.ci + k]; T.col[i * 4 + 3] = T.ci > 3 ? c[i * 4 + 3] : 1; }
      g.meshData(T.mesh, 0, p.subarray(0, nv * 3)); g.meshData(T.mesh, 1, T.col.subarray(0, nv * 4));
      if (count !== T.cnt) { g.drawRange(T.d, 0, count); T.cnt = count; }
      if (o.material.opacity !== T.op) { T.op = o.material.opacity; g.setParam(T.mi, 'trail', 'float4', [T.op, o.material.fog === false ? 0 : 1, 0, 0]); }
    }
    const warm = T.warm > 0; if (warm) T.warm--;
    const v = on || warm; if (v !== T.vis) { g.visibility([T.d], v); T.vis = v; }
  },
});
layer(WAKE, (F) => F?.boatFx?.mesh, 'trail_blend_low', false);
layer(STREAKS, (F) => F?.streaks?.lines, 'trail_add_low', true);

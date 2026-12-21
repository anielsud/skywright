// The far terrain's draw side for the render core (#642 P1): 'farfield', the coarse land from the streamed tiles out
// to the haze (src/farfield.js), drawn with the owned material farfield_low (gfx/materials/farfield_low.mat: Classic's
// MeshStandardMaterial with vertex colours and the cell mask patch).
//
// Build side (shared): FarField.rebuild merges its cells, time-sliced as before. In New mode it makes no three mesh or
// material: each merge's arrays are left in far.draw (positions; normals and colours padded to 4 bytes; cell indices;
// indices) with its sectors (far.sec), and this file hands them to the core and drops them (far.draw = null). The
// cell mask (far.mask, a DataTexture the water reads too) stays the build side's: uploaded when its version moves.
// Per frame, what three ran in the meshes' onBeforeRender: FarField.cull(camera, part) for the two index ranges (the
// sectors the camera's frustum touches), as DRAW_RANGE on the two drawables that share the merged mesh.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'farfield': ['farfield_low'],
};

export const ID = 'farfield';

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world | BITS.ground,
  async create(ctx) {
    const far = ctx.flight?.world?.tiles?.far; if (!far) return;
    ctx.far = far; ctx.kit = kitFor(ctx).acquire(); ctx.matId = await ctx.material('farfield_low');
    ctx.mi = ctx.instance(ctx.matId); ctx.kit.set(ctx.mi, [['rough', [0.93, 0]]]);
    ctx.cur = null; /* { mesh, draws: [a, b], range: ['', ''], vis } */
  },
  update(ctx, { camera }) {
    const far = ctx.far; if (!far) return; const g = ctx.gfx, kit = ctx.kit;
    if (far.draw) swap(ctx, far.draw);
    const C = ctx.cur; if (!C) return;
    const okMask = kit.bind(ctx.mi, 'farMask', far.mask);
    const o = far.U.farMaskOrigin.value; kit.set(ctx.mi, [['farMaskO', [o.x, o.y, far.U.farMaskSize.value, 0]]]);
    const on = ctx.on && okMask;
    for (let part = 0; part < 2; part++) {
      const d = on && camera ? far.cull(camera, part) : [0, 0], cnt = Number.isFinite(d[1]) ? d[1] : 0xffffffff, vis = on && d[1] > 0, key = d[0] + ':' + cnt;
      if (vis && key !== C.range[part]) { g.drawRange(C.draws[part], d[0], cnt); C.range[part] = key; }
      if (vis !== C.vis[part]) { g.visibility([C.draws[part]], vis); C.vis[part] = vis; }
    }
  },
  dispose(ctx) { if (ctx.cur) drop(ctx); ctx.kit?.release(); },
});

// a new merge in: its mesh and two drawables in place of the last ones
function swap(ctx, d) {
  const g = ctx.gfx; ctx.far.draw = null; if (ctx.cur) drop(ctx);
  const n = d.pos.length / 3, T = ctx.far.T, R = (ctx.far.R + 2) * T, c = ctx.far.center;
  const mesh = g.createMesh({ vertexCount: n, indexCount: d.idx.length, indexType: 'u32',
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, stride: 12 }, { slot: 'custom0', type: 'i8x4', normalized: true, buffer: 1, stride: 4 },
      { slot: 'custom1', type: 'u8x4', normalized: true, buffer: 2, stride: 4 }, { slot: 'custom2', type: 'i16x2', buffer: 3, stride: 4 }],
    buffers: [d.pos, d.nrm, d.col, d.cell], indices: d.idx, aabb: { center: [(c.i + 0.5) * T, 0, (c.j + 0.5) * T], half: [R, 1e4, R] } });
  ctx.kit.note(d.pos.byteLength + d.nrm.byteLength + d.col.byteLength + d.cell.byteLength + d.idx.byteLength);
  const mk = () => g.createDrawable({ mesh, mi: ctx.mi, order: ORDER.world, layers: BITS.world | BITS.ground, culling: false, hidden: true });
  ctx.cur = { mesh, draws: [mk(), mk()], range: ['', ''], vis: [false, false] };
}
function drop(ctx) { const g = ctx.gfx, C = ctx.cur; ctx.cur = null; for (const id of C.draws) g.destroyDrawable(id); g.destroyMesh(C.mesh); }

// The far terrain's layer (#642 P1): 'farfield', the coarse land from the streamed tiles out to the haze (src/farfield.js),
// drawn by C++ (kern/farland.h: the merged mesh, and which of its sectors the camera sees) with farfield_low.
//
// Build side: FarField.rebuild merges its cells, time-sliced, and leaves each merge's arrays in far.draw (positions; normals
// and colours padded to 4 bytes; cell indices; indices) with its sectors (far.sec); here they are handed over and dropped
// (far.draw = null). The cell mask (far.mask, a DataTexture the water reads too) stays the build side's: uploaded when its
// version moves.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor, samplerOf } from './groundKit.js';
import { noWorld } from '../../worldK.js';
import { putIn } from '../../kernMod.js';
import { Pen } from '../pen.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'farfield': ['farfield_low'],
};

export const ID = 'farfield';

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world | BITS.ground,
  async create(ctx) {
    const far = ctx.flight?.world?.tiles?.far; if (!far) return; ctx.kit = kitFor(ctx).acquire(); const mat = await ctx.material('farfield_low');
    const E = (ctx.E = noWorld().E); ctx.p = E.faNew() >>> 0; new Pen(ctx, E, ctx.p).mats({ farfield_low: mat }); ctx.far = far;
  },
  update(ctx, { camera }) {
    const { far, E, p } = ctx; if (!far) return; const d = far.draw, tex = ctx.kit.tex(far.mask) || 0, o = far.U.farMaskOrigin.value, tmp = (A) => putIn(E, A, E.aalloc); E.penBegin(p);
    if (d) { /* (a new merge, in place of the last one) */
      far.draw = null; const S = far.sec, T = far.T, c = far.center, n = S.start.length, B = new ArrayBuffer(n * 56), i = new Int32Array(B), f = new Float64Array(B); for (let s = 0; s < n; s++) { i[s * 14] = S.start[s]; i[s * 14 + 1] = S.count[s]; const { min, max } = S.box[s]; f.set([min.x, min.y, min.z, max.x, max.y, max.z], s * 7 + 1); }
      E.faMerge(p, d.pos.length / 3, tmp(d.pos), tmp(d.nrm), tmp(d.col), tmp(d.cell), tmp(d.idx), d.idx.length, tmp(f), (c.i + 0.5) * T, (c.j + 0.5) * T, (far.R + 2) * T);
    }
    E.faFrame(p, ctx.on && camera ? 1 : 0, tmp(Float64Array.of(...(camera ? [...camera.projectionMatrix.elements, ...camera.matrixWorldInverse.elements] : new Array(32).fill(0)))), tex, samplerOf(far.mask, ctx.kit.aniso), tmp(Float32Array.of(o.x, o.y, far.U.farMaskSize.value, 0)));
    ctx.pen.send(); if (d) E.atrim();
  },
  dispose(ctx) { if (ctx.p) ctx.E.faFree(ctx.p); ctx.p = 0; ctx.far = null; ctx.kit?.release(); },
});

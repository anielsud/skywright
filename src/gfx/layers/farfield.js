// The far terrain's layer (#642 P1): 'farfield', the coarse land from the streamed tiles out to the haze (src/farfield.js),
// drawn by C++ (kern/farland.h: the merged mesh, and which of its sectors the camera sees) with farfield_low.
//
// Build side: kern/outer.h makes the cells and their one mesh, a slice at a time; when there's a new one (far.fresh) it is read here where it
// lies (far.take: positions; normals and colours, 4 bytes each; cell indices; indices; its sectors), handed over and let go (far.taken).
// The cell mask (far.mask, a DataTexture the water reads too) stays the build side's: uploaded when its version moves.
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
    const { far, E, p } = ctx; if (!far) return; const d = far.fresh ? far.take() : null, tex = ctx.kit.tex(far.mask) || 0, o = far.U.farMaskOrigin.value, tmp = (A) => putIn(E, A, E.aalloc); E.penBegin(p);
    if (d) { const T = far.T, c = d.centre; E.faMerge(p, d.n, tmp(d.pos), tmp(d.nrm), tmp(d.col), tmp(d.cell), tmp(d.idx), d.idx.length, tmp(d.sec), (c[0] + 0.5) * T, (c[1] + 0.5) * T, (far.R + 2) * T); far.taken(); } /* (a new mesh, in place of the last one) */
    E.faFrame(p, ctx.on && camera ? 1 : 0, tmp(Float64Array.of(...(camera ? [...camera.projectionMatrix.elements, ...camera.matrixWorldInverse.elements] : new Array(32).fill(0)))), tex, samplerOf(far.mask, ctx.kit.aniso), tmp(Float32Array.of(o.x, o.y, far.U.farMaskSize.value, 0)));
    ctx.pen.send(); if (d) E.atrim();
  },
  dispose(ctx) { if (ctx.p) ctx.E.faFree(ctx.p); ctx.p = 0; ctx.far = null; ctx.kit?.release(); },
});

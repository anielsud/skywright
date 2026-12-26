// The far terrain's layer (#642 P1): 'farfield', the coarse land from the streamed tiles out to the haze (src/farfield.js),
// drawn by C++ (kern/farland.h: the merged mesh, and which of its sectors the camera sees) with farfield_low.
//
// Build side: kern/outer.h makes the cells and their one mesh, a slice at a time; when there's a new one (far.fresh) it is read here where it
// lies (far.take: positions; normals and colours, 4 bytes each; cell indices; indices; its sectors), handed over and let go (far.taken).
// The cell mask (far.mask, a DataTexture the water reads too) stays the build side's: uploaded when its version moves.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { kitFor, samplerOf } from './groundKit.js';
import { noWorld } from '../../worldK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'farfield': ['farfield_low'],
};

export const ID = 'farfield';
drawn(ID, { life: 'world', order: ORDER.world, bits: BITS.world | BITS.ground,
  of(ctx) { const far = ctx.flight?.world?.tiles?.far; return far ? { E: noWorld().E } : false; },
  made(ctx) { ctx.far = ctx.flight.world.tiles.far; ctx.kit = kitFor(ctx).acquire(); }, over(ctx) { ctx.kit.release(); ctx.kit = ctx.far = null; },
  feed(ctx, V, { camera }) {
    const { far, C: { E, p } } = ctx, d = far.fresh ? far.take() : null, tex = ctx.kit.tex(far.mask) || 0, o = far.U.farMaskOrigin.value, at = (A) => A.byteOffset; /* (its mesh lies in the same memory: read there, then let go) */
    if (d) { E.penBegin(p); const T = far.T, c = d.centre; E.faMerge(p, d.n, at(d.pos), at(d.nrm), at(d.col), at(d.cell), at(d.idx), d.idx.length, at(d.sec), (c[0] + 0.5) * T, (c[1] + 0.5) * T, (far.R + 2) * T); ctx.pen.send(); far.taken(); E.atrim(); V = ctx.C.line.v; } /* (a new mesh, in place of the last one) */
    V[0] = tex; V[1] = samplerOf(far.mask, ctx.kit.aniso); V[2] = o.x; V[3] = o.y; V[4] = far.U.farMaskSize.value; return ctx.on && !!camera;
  } });

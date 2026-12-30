// The far terrain's layer (#642 P1): 'farfield', the coarse land from the streamed tiles out to the haze (src/farfield.js),
// drawn by C++ (kern/farland.h: the merged mesh, and which of its sectors the camera sees) with farfield_low.
//
// Build side: kern/outer.h makes the cells and their one mesh, a slice at a time; when there's a new one (far.fresh) it is read here where it
// lies (far.take: positions; normals and colours, 4 bytes each; cell indices; indices; its sectors), handed over and let go (far.taken).
// The cells' mask (the water reads it too) it takes from there itself (kern/farWater.h).
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'farfield': ['farfield_low', { output: 'farfield_rock', needs: ['rock'] }, { output: 'farfield_rock', needs: ['city'] }], /* (rock: a desert's, coloured as the ground nearer by: kern/scene.h farSoil) */
};

export const ID = 'farfield';
drawn(ID, { order: ORDER.world, bits: BITS.world | BITS.ground, ...onSoil({ there: (ctx, W) => !!W.tiles?.far,
  made(ctx, C, W) { ctx.far = W.tiles.far; }, over(ctx) { ctx.far = null; }, on: (ctx) => ctx.on && ctx.seen,
  feed(ctx, V, W, { camera }) {
    const { far, C: { E, p } } = ctx, d = far.fresh ? far.take() : null, at = (A) => A.byteOffset; /* (its mesh lies in the same memory: read there, then let go) */
    if (d) { E.penBegin(p); const T = far.T, c = d.centre; E.faMerge(p, d.n, at(d.pos), at(d.nrm), at(d.col), at(d.cell), at(d.idx), d.idx.length, at(d.sec), (c[0] + 0.5) * T, (c[1] + 0.5) * T, (far.R + 2) * T); ctx.pen.send(); far.taken(); E.atrim(); V = ctx.C.line.v; } /* (a new mesh, in place of the last one) */
    V[0] = far.tiles.water; ctx.seen = !!camera;
  } }) });

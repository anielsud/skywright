// The sun's lens flare above Low, drawn by C++ (kern/skies.h Flare): a halo round the sun, a ring, five ghosts along the line from it through the middle of the
// screen. Where the sun is on the screen, how much of it is seen and its colour: main.js post.flare every flight frame (its walk through the ground and the clouds:
// World.sunVisibility, smoothed), kept in the grade's numbers (src/post.js). Drawn over the world while post-processing is on (quality.js QUALITY.post). Low: not made.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { QUALITY, postCfg } from '../quality.js';
import { Aloft } from '../../skyK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'post.flare': [{ output: 'flare_low', tiers: ['medium', 'high', 'ultra'] }],
};

export const ID = 'post.flare';
registerLayer({
  id: ID, views: ['flight'], order: ORDER.overlay, bits: BITS.world,
  async create(ctx) { const W = ctx.flight?.world; if (!W || !postCfg(W.qName)) return; const mat = await ctx.material('flare_low'); ctx.F = new Aloft(ctx, (E, A) => E.flareNew(A), { flare_low: mat }); },
  update(ctx, { globals }) {
    const K = ctx.F, u = globals?.look?.grade?.uniforms; if (!K) return; const s = K.st; s[0] = u && QUALITY.post !== false ? 1 : 0;
    if (u) { const p = u.sunUV.value, t = u.sunTint.value; s.set([p.x, p.y, u.sunVis?.value ?? 0, u.aspect?.value ?? 1, t.r ?? t.x, t.g ?? t.y, t.b ?? t.z, u.film?.value ?? 0], 1); }
    K.E.flareFrame(K.p, ctx.on ? 1 : 0); K.pen.send();
  },
  dispose(ctx) { ctx.F?.free(); },
});

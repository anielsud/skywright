// The sun's lens flare above Low, set up and drawn by C++ (kern/setup.h, skies.h Flare): a halo round the sun, a ring, five ghosts along the line from it through the middle of the
// screen. Where the sun is on the screen, how much of it is seen and its colour: main.js post.flare every flight frame (its walk through the ground and the clouds:
// World.sunVisibility, smoothed), kept in the grade's numbers (src/post.js). Drawn over the world while post-processing is on (quality.js QUALITY.post). Low: not made.
import { ORDER, BITS } from '../layers.js';
import { QUALITY } from '../quality.js';
import { drawn, aloft } from '../stageK.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = {
  'post.flare': [{ output: 'flare_low', tiers: ['medium', 'high', 'ultra'] }],
};

export const ID = 'post.flare';
drawn(ID, { ...aloft(), life: 'flight', order: ORDER.overlay, bits: BITS.world,
  feed(ctx, v, { globals }) {
    const u = globals?.look?.grade?.uniforms; v[0] = u && QUALITY.post !== false ? 1 : 0;
    if (u) { const p = u.sunUV.value, t = u.sunTint.value; v.set([p.x, p.y, u.sunVis?.value ?? 0, u.aspect?.value ?? 1, t.r ?? t.x, t.g ?? t.y, t.b ?? t.z, u.film?.value ?? 0], 1); } return ctx.on;
  } });

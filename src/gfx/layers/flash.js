// The flash an explosion throws on the ground, set up and drawn by C++ (kern/setup.h, flash.h) from the particles' own record of it (kern/fx.h boom; src/effects.js), Medium up.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
export const OUTPUTS = { 'fx.flash': [{ output: 'glow_quad_low', tiers: ['medium', 'high', 'ultra'] }] };
drawn('fx.flash', { order: ORDER.transparent, bits: BITS.world,
  of(ctx) { const X = ctx.flight?.effects; return !!X && { E: X.E }; },
  feed(ctx, v) { const X = ctx.flight.effects; if (!X?.p) return null; /* (the flight is over) */ v[0] = X.p; v[1] = ctx.flight.world.night ? 1 : 0; return ctx.on; } });

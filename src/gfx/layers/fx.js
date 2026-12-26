// The flight's effects, drawn by C++ (kern/effects.h) from its own record of them (src/effects.js, kern/fx.h): every particle (smoke, dust, spray, splashes, condensation, fire,
// sparks), a boat's wake, a rocket's rushing air, what great speed
// does to the air round a vehicle (src/sonic.js). Set up there too (kern/setup.h). Here: the smoke's light. Notes: src/gfx/layers/notes/effects.md.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = { fx: ['fx_smoke_low', 'fx_fire_low', { output: 'trail_blend_low', needs: ['boatfx'] }, { output: 'trail_add_low', needs: ['streaks'] }, /* (the rest: the player's, the other players') */
  { output: 'sonic_shell_low', needs: ['air'] }, { output: 'sonic_plasma_low', needs: ['air'] }, { output: 'sonic_ring_low', needs: ['air'] }, { output: 'sonic_shell_low', needs: ['online'] }, { output: 'sonic_plasma_low', needs: ['online'] }, { output: 'sonic_ring_low', needs: ['online'] }] };

drawn('fx', { order: ORDER.transparent, bits: BITS.world,
  of(ctx) { const X = ctx.flight?.effects; if (!X) throw new Error('no effects'); return { E: X.E }; },
  feed(ctx, v) { const X = ctx.flight.effects; if (!X?.p) return null; /* (the flight is over) */ const { lit: l, shade: s } = ctx.flight.world.smoke; v[0] = X.p; v[1] = l.r; v[2] = l.g; v[3] = l.b; v[4] = s.r; v[5] = s.g; v[6] = s.b; return ctx.on; } });

// The player's landing lights at night (#642 P9): the beams in the air in front of the landing lamps and the pool of light the landing light throws on the ground
// (src/navLights.js NavLights: F.nav), set up, placed and drawn by C++ (kern/setup.h, nightlamps.h). The lamps themselves (point sprites) are the vehicle layer's.
// Notes: src/gfx/layers/notes/effects.md.
//
// Each beam's strength (the lamp on, the night, the haze) and the spot's are worked out there too (Nav), and both are placed in the
// vehicle's frame: the page only says where that is. Each beam is one drawable (landing_beam_low, additive); the pool is ONE decal quad (landing_pool_low, added: a VISUAL TRADE,
// landing_low.mat's header). Per frame with the lights off (every day flight): nothing but one check. Both programs are in OUTPUTS:
// linked at the loading screen by the warm-up (src/gfx/LAYERS.md), not on approach.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { shown } from '../../place.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = {
  'F.nav': [{ output: 'landing_beam_low', needs: ['beams', 'navnight'] }, { output: 'landing_pool_low', needs: ['spot', 'navnight'] }],
};
export const ID = 'F.nav';

const homeOf = (F) => F.nav.S.in(F.world).K.E; // (the World's module, the lamps moved into it)
drawn(ID, { order: ORDER.transparent, bits: BITS.world,
  of(ctx) { const F = ctx.flight; if (!F?.nav) throw new Error('no landing lights'); return F.world && !F.world.disposed ? { E: homeOf(F) } : null; },
  made(ctx) { ctx.N = ctx.flight.nav; ctx.lit = false; },
  still: (ctx, C) => ctx.flight.nav === ctx.N && !ctx.flight.world.disposed && homeOf(ctx.flight) === C.E, /* (a World's module made again) */
  feed(ctx, v) { const { N } = ctx, on = ctx.on && shown(N.root) && N.shines; if (!on && !ctx.lit) return null; ctx.lit = on; v[0] = N.S.p; v.set(N.root.matrixWorld.elements, 1); return on; } });

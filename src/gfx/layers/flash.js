// The flash an explosion throws on the ground, drawn by C++ (kern/flash.h) from the particles' own record of it (kern/fx.h boom; src/effects.js), Medium up.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Pen } from '../pen.js';
import { keep, letGo } from '../../lentK.js';
import { matsOf } from '../../thingsK.js';
export const OUTPUTS = { 'fx.flash': [{ output: 'glow_quad_low', tiers: ['medium', 'high', 'ultra'] }] };
registerLayer({
  id: 'fx.flash', views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { const X = ctx.flight?.effects; if (!X?.flash) return; /* (Low) */ const M = await matsOf(ctx, ['glow_quad_low']), E = X.E; ctx.X = X; ctx.E = E; keep(E); /* (its World may go first) */ ctx.p = E.flashNew() >>> 0; new Pen(ctx, E, ctx.p).mats(M); },
  update(ctx) { const { X, E, p } = ctx; if (!p || !X.p) return; /* (the flight is over) */ E.penBegin(p); E.flashFrame(p, X.p, ctx.on ? 1 : 0, ctx.flight.world.night ? 1 : 0); ctx.pen.send(); },
  dispose(ctx) { if (ctx.p) { ctx.E.flashFree(ctx.p); letGo(ctx.E); } },
});

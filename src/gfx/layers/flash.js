// The flash an explosion throws on the ground, drawn by C++ (kern/flash.h) from the particles' own record of it (kern/fx.h boom; src/effects.js), Medium up.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Pen } from '../pen.js';
import { show, DRAWN } from '../../showK.js';
import { keep, letGo } from '../../lentK.js';
import { matsOf } from '../../thingsK.js';
export const OUTPUTS = { 'fx.flash': [{ output: 'glow_quad_low', tiers: ['medium', 'high', 'ultra'] }] };
registerLayer({
  id: 'fx.flash', views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { const X = ctx.flight?.effects; if (!X?.flash) return; /* (Low) */ const M = await matsOf(ctx, ['glow_quad_low']), E = X.E; ctx.X = X; ctx.E = E; keep(E); /* (its World may go first) */ ctx.p = E.flashNew() >>> 0; (ctx.pen = new Pen(ctx, E, ctx.p)).mats(M); ctx.line = show().line(DRAWN.flash, E, ctx.p, ctx.pen, ctx.def); },
  update(ctx) { const { X, p, line } = ctx; if (!p || !X.p) return; /* (the flight is over) */ const V = line.v; V[0] = X.p; V[1] = ctx.flight.world.night ? 1 : 0; line.go(ctx.on); },
  dispose(ctx) { if (ctx.p) { ctx.line.end(); ctx.E.flashFree(ctx.p); letGo(ctx.E); } },
});

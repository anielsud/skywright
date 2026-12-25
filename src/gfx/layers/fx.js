// The flight's effects, drawn by C++ (kern/effects.h) from its own record of them (src/effects.js, kern/fx.h): every particle (smoke, dust, spray, splashes, condensation, fire,
// sparks), a boat's wake, a rocket's rushing air, what great speed
// does to the air round a vehicle (src/sonic.js). Here: the two pictures, and the smoke's light. Notes: src/gfx/layers/notes/effects.md.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Pen } from '../pen.js';
import { show, DRAWN } from '../../showK.js';
import { keep, letGo } from '../../lentK.js';
import { matsOf } from '../../thingsK.js';
import { puffTexture, glowTexture } from '../../materials.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = { fx: ['fx_smoke_low', 'fx_fire_low', { output: 'trail_blend_low', needs: ['boatfx'] }, { output: 'trail_add_low', needs: ['streaks'] }, /* (the rest: the player's, the other players') */
  { output: 'sonic_shell_low', needs: ['air'] }, { output: 'sonic_plasma_low', needs: ['air'] }, { output: 'sonic_ring_low', needs: ['air'] }, { output: 'sonic_shell_low', needs: ['online'] }, { output: 'sonic_plasma_low', needs: ['online'] }, { output: 'sonic_ring_low', needs: ['online'] }] };

// a stored picture in the renderer, with its smaller levels; one that never came: nothing to see
function pictureOf(ctx, { image: im, colorSpace }) {
  const g = ctx.gfx; if (!im) { const id = ctx.texture({ width: 1, height: 1, format: 'rgba8', levels: 1 }); g.textureData(id, new Uint8Array(4), { width: 1, height: 1 }); return id; }
  const levels = Math.floor(Math.log2(Math.max(im.width, im.height))) + 1, id = ctx.texture({ width: im.width, height: im.height, format: colorSpace === 'srgb' ? 'srgba8' : 'rgba8', levels, webUpload: true }); g.uploadImage(id, im); if (levels > 1) g.generateMipmaps(id); return id;
}
registerLayer({
  id: 'fx', views: ['flight'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { const F = ctx.flight, X = F?.effects; if (!X) throw new Error('no effects'); const not = { trail_blend_low: !F.boatFx, trail_add_low: !F.streaks }, M = await matsOf(ctx, [...new Set(OUTPUTS.fx.map((o) => o.output || o))].filter((n) => !not[n])), E = X.E; ctx.X = X; ctx.E = E; keep(E); /* (its World may go first) */ ctx.p = E.effectsNew(pictureOf(ctx, puffTexture()), pictureOf(ctx, glowTexture())) >>> 0; (ctx.pen = new Pen(ctx, E, ctx.p)).mats(M); ctx.line = show().line(DRAWN.effects, E, ctx.p, ctx.pen, ctx.def); },
  update(ctx) {
    const { X, p, line } = ctx; if (!p || !X.p) return; /* (the flight is over) */ const { lit: l, shade: s } = ctx.flight.world.smoke;
    const V = line.v; V[0] = X.p; V[1] = l.r; V[2] = l.g; V[3] = l.b; V[4] = s.r; V[5] = s.g; V[6] = s.b; line.go(ctx.on);
  },
  dispose(ctx) { if (ctx.p) { ctx.line.end(); ctx.E.effectsFree(ctx.p); letGo(ctx.E); } },
});

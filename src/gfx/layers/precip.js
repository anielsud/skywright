// The rain (lines a pixel wide) and the snow (points with the glow picture), drawn by C++ (kern/skies.h Drops: the drops are kept and moved there). World.updatePrecip says
// whether they show, how far they have moved since the last frame drawn, and their colour. Among what is see-through: first, the rain before the snow.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { Vector2 } from 'three';
import { Aloft } from '../../skyK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.rain': [{ output: 'precip_low_rain', needs: ['rain'] }],
  'world.snow': [{ output: 'precip_low_snow', needs: ['snow'] }],
};

const V2 = new Vector2();
function drops(id, key, output) {
  registerLayer({
    id, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
    async create(ctx) {
      const W = ctx.flight?.world, g = ctx.gfx, o = W?.[key]; if (!o) throw new Error('no World ' + key);
      const mat = await ctx.material(output), im = o.map?.image; let glow = 0; if (im) { glow = ctx.texture({ width: im.width, height: im.height, format: 'rgba8', levels: Math.floor(Math.log2(im.width)) + 1, webUpload: true }); g.uploadImage(glow, im); g.generateMipmaps(glow); }
      ctx.precip = { W, o, K: new Aloft(ctx, (E, A) => E.dropsNew(A, key === 'snow' ? 1 : 0, glow, (Math.random() * 2 ** 32) >>> 0), { [output]: mat }) };
    },
    update(ctx, frame) {
      const { W, o, K } = ctx.precip, s = K.st, c = o.color, m = o.move, t = o.tail; Aloft.air(ctx, frame);
      s.set([o.visible ? 1 : 0, o.steps, m.x, m.y, m.z, t.x, t.y, t.z, c.r, c.g, c.b, o.opacity, o.count, o.dt, W.t, o.size || 0, W.renderer.getDrawingBufferSize(V2).y / 2]);
      K.E.dropsFrame(K.p, ctx.on ? 1 : 0); K.pen.send(); o.steps = o.dt = 0; m.set(0, 0, 0);
    },
    dispose(ctx) { ctx.precip?.K.free(); },
  });
}
drops('world.rain', 'rain', 'precip_low_rain');
drops('world.snow', 'snow', 'precip_low_snow');

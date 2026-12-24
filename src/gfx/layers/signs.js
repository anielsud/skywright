// The city's signs (#642 Medium content), Medium up (Low makes none: realCity.js has no Signs there, so this layer makes nothing and does
// nothing a frame), drawn by C++ (kern/things.h, src/thingsK.js): which groups of them are wanted and which are gone, and each one made (kern/signs.h) as it is sent, are worked out
// there, in the World's module, on whose ground they stand. A group is one mesh with a drawable for each of its three materials: the shops' and
// billboards', lit at night; the street signs' and painted ads', catching the street light; Times Square's, bright by day too (inst_std_low, as the airport's signs).
// Here: their picture, given to the renderer once, and the three materials' glow by the hour (src/signs.js).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { pictureOnce } from '../../pictures.js';
import { WorldK } from '../../worldK.js';
import { ThingsK, matsOf, inFlight, STD, SIGNS } from '../../thingsK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.towns.signs': [{ output: 'inst_std_low', needs: ['city'], tiers: ['medium', 'high', 'ultra'] }],
};
export const ID = 'world.towns.signs';

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.world, bits: BITS.world | BITS.city,
  async create(ctx) {
    const S = ctx.flight?.world?.towns?.city?.signs; if (!S?.on) return; /* (Low, a map with no city: nothing) */
    ctx.signs = S; ctx.kit = kitFor(ctx).acquire(); ctx.M = await matsOf(ctx, OUTPUTS[ID]);
    /* the atlas (assets/pictures/signs.webp) from its file into the core, upside down as three's flipY uploads it, with its mips, and let go of; every sign's map and emissive map is
       it (a three texture carrying a coreId is that core texture) */
    const im = await pictureOnce('signs', { flip: true }), W = im.width, H = im.height, t = (ctx.tAtlas = ctx.texture({ width: W, height: H, format: 'srgba8', levels: Math.floor(Math.log2(Math.max(W, H))) + 1, webUpload: true }));
    ctx.gfx.flush(); ctx.gfx.uploadImage(t, im); im.close?.(); ctx.gfx.generateMipmaps(t); S.tex.coreId = t;
  },
  update(ctx, { camera }) {
    const S = ctx.signs; if (!S || !camera) return; const W = ctx.flight?.world, K = S.p ? WorldK.of(S.w) : null;
    const T = inFlight(ctx, S.w, K, S.p, () => { const T = new ThingsK(ctx, K.E, SIGNS, ctx.M, { world: K }); K.E.snAgain(S.p); for (const m of S.mats) T.skin(STD, m); return T; }); /* (the skins in the runs' order: kern/signs.h) */
    if (T && W) T.frame(ctx.on, camera, { of: S.p });
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});

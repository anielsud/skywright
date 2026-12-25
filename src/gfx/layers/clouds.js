// The clouds, drawn by C++ (kern/skies.h): the cumulus puffs (Cumulus: the World's CloudField, kern/clouds.h, sorted there as the camera moves) and the two
// overcast decks (Decks). Where they are, their light and how solid they are: the World's weather (kern/weather.h).
// Among what is see-through: the decks 2 and 3 (6 and 7 seen from above: over the low scud), the puffs 5.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { cloudNoiseTexture } from '../../sky.js';
import { puffAtlas } from '../../clouds.js';
import { Aloft, SkyTable } from '../../skyK.js';
import { kitFor, samplerOf } from './groundKit.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.clouds.mesh': ['cloud_low'],
  'world.deck': [{ output: 'deck_low', needs: ['cover'] }],
};

export const ID = 'world.clouds.mesh';
registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const wx = ctx.flight?.world?.wx, g = ctx.gfx; if (!wx?.field) throw new Error('no World clouds');
    const mat = await ctx.material('cloud_low'), im = puffAtlas(), tex = ctx.texture({ width: im.width, height: im.height, format: 'rgba8', levels: Math.floor(Math.log2(im.width)) + 1 }); g.textureData(tex, im.data, { width: im.width, height: im.height }); g.generateMipmaps(tex);
    ctx.clouds = { wx, K: new Aloft(ctx, (E, A) => E.cumulusNew(A, wx.field, tex), { cloud_low: mat }) }; wx.hold();
  },
  update(ctx, frame) { const { K } = ctx.clouds; Aloft.air(ctx, frame); K.E.cumulusFrame(K.p, ctx.on ? 1 : 0); K.pen.send(); },
  dispose(ctx) { const S = ctx.clouds; if (S) { S.K.free(); S.wx.let(); } },
});

registerLayer({
  id: 'world.deck', views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    if (!ctx.flight?.world?.wx) throw new Error('no World decks');
    const mat = await ctx.material('deck_low'), T = SkyTable.of(ctx), kit = kitFor(ctx).acquire(), noise = cloudNoiseTexture(); ctx.decks = { T, kit, K: new Aloft(ctx, (E, A) => E.decksNew(A, T.p, kit.tex(noise), samplerOf(noise)), { deck_low: mat }) };
  },
  update(ctx, frame) { const { T, K } = ctx.decks; T.frame(); Aloft.air(ctx, frame); K.E.decksFrame(K.p, ctx.on ? 1 : 0); K.pen.send(); },
  dispose(ctx) { const S = ctx.decks; if (S) { S.K.free(); S.T.release(); S.kit.release(); } },
});

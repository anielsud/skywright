// The clouds, drawn by C++ (kern/skies.h): the cumulus puffs (Cumulus: src/clouds.js CloudField's, in the same memory, sorted there as the camera moves) and the two
// overcast decks (Decks: src/clouds.js CloudDeck, World.deck and deck2). Their light is the World's (applyLighting), how solid they are src/space.js's.
// Among what is see-through: the decks 2 and 3 (6 and 7 seen from above: over the low scud), the puffs 5.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { cloudNoiseTexture } from '../../sky.js';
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
    const cf = ctx.flight?.world?.clouds, g = ctx.gfx; if (!cf) throw new Error('no World clouds');
    const mat = await ctx.material('cloud_low'), im = cf.atlas, tex = ctx.texture({ width: im.width, height: im.height, format: 'rgba8', levels: Math.floor(Math.log2(im.width)) + 1 }); g.textureData(tex, im.data, { width: im.width, height: im.height }); g.generateMipmaps(tex);
    ctx.clouds = { cf, K: new Aloft(ctx, (E, A) => E.cumulusNew(A, cf.p, tex), { cloud_low: mat }) }; cf.hold();
  },
  update(ctx, frame) {
    const { cf, K } = ctx.clouds, U = cf.uniforms, s = K.st, d = U.sunDir.value; Aloft.air(ctx, frame); let k = 0; s[k++] = cf.visible ? 1 : 0; s[k++] = d.x; s[k++] = d.y; s[k++] = d.z;
    for (const c of [U.sunCol.value, U.ambTop.value, U.ambBottom.value]) { s[k++] = c.r; s[k++] = c.g; s[k++] = c.b; } s[k] = U.opacity.value; K.E.cumulusFrame(K.p, ctx.on ? 1 : 0); K.pen.send();
  },
  dispose(ctx) { const S = ctx.clouds; if (S) { S.K.free(); S.cf.let(); } },
});

registerLayer({
  id: 'world.deck', views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; if (!W?.deck || !W.deck2) throw new Error('no World decks');
    const mat = await ctx.material('deck_low'), T = SkyTable.of(ctx), kit = kitFor(ctx).acquire(), noise = cloudNoiseTexture(); ctx.decks = { world: W, T, kit, K: new Aloft(ctx, (E, A) => E.decksNew(A, T.p, kit.tex(noise), samplerOf(noise)), { deck_low: mat }) };
  },
  update(ctx, frame) {
    const { world: W, T, K } = ctx.decks; T.frame(); Aloft.air(ctx, frame); const s = K.st; let k = 0;
    for (const d of [W.deck, W.deck2]) { const u = d.u, o = u.off.value; s[k++] = d.x; s[k++] = d.y; s[k++] = d.z; s[k++] = o.x; s[k++] = o.y; s[k++] = u.opacity.value; s[k++] = u.upper.value; s[k++] = d.visible ? 1 : 0; for (const c of [u.below.value, u.lit.value, u.amb.value]) { s[k++] = c.r; s[k++] = c.g; s[k++] = c.b; } }
    s[k] = W.deck.order; K.E.decksFrame(K.p, ctx.on ? 1 : 0); K.pen.send();
  },
  dispose(ctx) { const S = ctx.decks; if (S) { S.K.free(); S.T.release(); S.kit.release(); } },
});

// The sea of cloud seen from above, flying high, drawn by C++ (kern/skies.h CloudSea): a level square scaled to the haze's reach round the
// camera, shown from 7 km up when there is cloud (kern/weather.h climb). The planet below the horizon is the dome's (sky.js).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { cloudNoiseTexture } from '../../sky.js';
import { Aloft, SkyTable } from '../../skyK.js';
import { kitFor, samplerOf } from './groundKit.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.space.sheet': [{ output: 'cloudsea_low', needs: ['air'] }],
};

export const ID = 'world.space.sheet';
registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    if (!ctx.flight?.world?.wx) return;
    const mat = await ctx.material('cloudsea_low'), T = SkyTable.of(ctx), kit = kitFor(ctx).acquire(), noise = cloudNoiseTexture(); ctx.S = { T, kit, K: new Aloft(ctx, (E, A) => E.cloudSeaNew(A, T.p, kit.tex(noise), samplerOf(noise, kit.aniso)), { cloudsea_low: mat }) };
  },
  update(ctx, frame) { const S = ctx.S; if (!S) return; const { K } = S; S.T.frame(); Aloft.air(ctx, frame); K.E.cloudSeaFrame(K.p, ctx.on ? 1 : 0); K.pen.send(); },
  dispose(ctx) { const S = ctx.S; if (!S) return; S.K.free(); S.T.release(); S.kit.release(); },
});

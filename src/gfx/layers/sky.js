// The sky, drawn by C++ (kern/skies.h Dome, SkyTable): the sky-view table, the dome, from high up the planet in it and the land melting into that. Its light is the
// World's (kern/weather.h) as kern/air.h has it. What is left here is the page's: the materials, the pictures (the moon's face, the Earth, the cloud
// noise), and what the World wants read back from the table (src/skyK.js SkyTable). The dome is drawn last of the opaque things, at the far plane.
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { MOON } from '../../moon.js';
import { EARTH } from '../../globe.js';
import { cloudNoiseTexture } from '../../sky.js';
import { Aloft, SkyTable } from '../../skyK.js';
import { kitFor, samplerOf } from './groundKit.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.sky': ['sky_lut', 'sky_low', { output: 'sky_low_space', needs: ['air'] }, { output: 'sky_low_melt', needs: ['air'] }],
};

export const ID = 'world.sky';
const PIC = { moon: 0, day: 1, lights: 2, noise: 3 }; // (kern/skies.h Dome)

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.sky, bits: BITS.world,
  async create(ctx) {
    const world = ctx.flight?.world; if (!world?.wx) throw new Error('no World sky');
    const names = ['sky_lut', 'sky_low', 'sky_low_space', 'sky_low_melt'], ids = await Promise.all(names.map((n) => ctx.material(n))), T = SkyTable.of(ctx);
    const K = new Aloft(ctx, (E, A) => E.domeNew(A, T.p), Object.fromEntries(names.map((n, i) => [n, ids[i]]))); T.open(ctx, ids[0]);
    ctx.sky = { world, T, K, kit: kitFor(ctx).acquire(), noise: cloudNoiseTexture(), has: [0, 0, 0, 0] };
  },
  update(ctx, frame) {
    const S = ctx.sky, K = S.K; pictures(ctx, S); S.T.frame(); Aloft.air(ctx, frame); K.E.domeFrame(K.p, ctx.on ? 1 : 0); K.pen.send();
  },
  dispose(ctx) { const S = ctx.sky; if (!S) return; S.K.free(); S.T.release(); S.kit.release(); },
});
// the pictures as they come: the planet's through the flight's kit (uploaded once; a texel till the Earth's have loaded, src/globe.js), the moon's face
function pictures(ctx, S) {
  const { K, kit } = S, g = ctx.gfx;
  for (const [k, t] of [[PIC.day, EARTH.day], [PIC.lights, EARTH.lights], [PIC.noise, S.noise]]) { const id = kit.tex(t); if (id && id !== S.has[k]) K.E.domePic(K.p, k, (S.has[k] = id), samplerOf(t, kit.aniso)); }
  const im = S.has[PIC.moon] ? null : MOON.face?.image;
  if (im?.complete && im.naturalWidth === 256 && im.naturalHeight === 256) { const t = (S.has[PIC.moon] = ctx.texture({ width: 256, height: 256, format: 'srgba8', levels: 9, webUpload: true })); g.flush(); /* (there before its pixels go straight into it) */ g.uploadImage(t, im); g.generateMipmaps(t); K.E.domePic(K.p, PIC.moon, t, SAMPLER.make({ min: 'linearMipLinear', anisotropy: 4 })); }
}

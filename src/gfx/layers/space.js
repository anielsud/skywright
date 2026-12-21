// The sea of cloud seen from above, flying high, in New mode (#642 world rest): src/space.js SpaceView's sheet (the
// World's space.sheet: a unit plane, scaled to the fog's reach round the camera and moved with it, shown from 7 km up
// when there is cloud), drawn with gfx/materials/cloudsea_low.mat on a 48 x 48 grid of the same plane (the fog per
// vertex follows the distance across it). Per frame: its transform and visibility as space.js left them, and its values
// (PLANET's, the sheet's own uniforms) when they change. The planet below the horizon is the sky layer's (sky.js,
// sky_low_space).
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { cachedParams } from './liteFog.js';
import { SKY_TABLE } from './sky.js';
import { SAMPLER } from '../gfx.js';
import { FOG } from '../../shaders.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.space.sheet': [{ output: 'cloudsea_low', needs: ['air'] }],
};

export const ID = 'world.space.sheet';
const N = 48;

registerLayer({
  id: ID, views: ['flight'], life: 'world', order: ORDER.transparent, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world, sheet = W?.space?.sheet; ctx.S = null; if (!sheet) return;
    const g = ctx.gfx, mat = await ctx.material('cloudsea_low');
    const P = new Float32Array((N + 1) * (N + 1) * 3), I = new Uint16Array(N * N * 6);
    for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++, k += 3) { P[k] = i / N - 0.5; P[k + 1] = 0; P[k + 2] = j / N - 0.5; }
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; I.set([a, c, b, b, c, d], k); k += 6; }
    const mesh = ctx.mesh({ vertexCount: P.length / 3, indexCount: I.length, indexType: 'u16', attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [P], indices: I, aabb: { center: [0, 0, 0], half: [0.5, 0.01, 0.5] } });
    const mi = ctx.instance(mat), kit = (ctx.kit = kitFor(ctx).acquire());
    const S = (ctx.S = { sheet, mi, kit, P: cachedParams(g), vis: null, m: new Float32Array(16).fill(NaN) });
    /* (the sky layer's table bound here until that layer goes; then a texel of this layer's own, so the core never destroys a
       bound texture: Layers.release order) */
    S.none = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); g.textureData(S.none, new Uint8Array(4), { width: 1, height: 1 });
    SKY_TABLE.onDrop = () => { g.setTexture(mi, 'skyLUT', S.none); S.lut = -1; }; g.setTexture(mi, 'skyLUT', S.none); S.lut = -1;
    params(ctx);
    S.d = ctx.drawable({ mesh, mi, order: ORDER.transparent, culling: false, hidden: true });
    g.drawOrder(S.d, ORDER.transparent, { blendOrder: 2, globalBlend: true }); /* (three's renderOrder 3: after the clouds and decks) */
  },
  update(ctx) {
    const S = ctx.S; if (!S) return;
    const g = ctx.gfx, o = S.sheet, on = ctx.on && o.visible !== false;
    if (on) {
      o.updateMatrixWorld(); const e = o.matrixWorld.elements; let moved = false; for (let k = 0; k < 16; k++) if (e[k] !== S.m[k]) { moved = true; S.m[k] = e[k]; }
      if (moved) g.xformList([S.d], S.m);
      params(ctx);
    }
    if (on !== S.vis) { g.visibility([S.d], on); S.vis = on; }
  },
  dispose(ctx) { if (ctx.S) { ctx.kit.forget(ctx.S.mi); if (SKY_TABLE.onDrop) SKY_TABLE.onDrop = null; } ctx.kit?.release(); },
});

function params(ctx) {
  const S = ctx.S, U = S.sheet.material.uniforms, P = S.P, mi = S.mi, v3 = (x) => [x.x ?? x.r, x.y ?? x.g, x.z ?? x.b];
  S.kit.bind(mi, 'noiseTex', U.noiseTex.value);
  if (SKY_TABLE.tex && SKY_TABLE.tex !== S.lut) { S.lut = SKY_TABLE.tex; ctx.gfx.setTexture(mi, 'skyLUT', S.lut, SAMPLER.make({ wrapS: 'repeat' })); }
  P(mi, 'fogSpace', 'float', FOG.fogSpace.value); P(mi, 'fogEnd', 'float', FOG.fogEnd.value);
  P(mi, 'off', 'float2', [U.off.value.x, U.off.value.y]); P(mi, 'cov', 'float', U.cov.value); P(mi, 'alpha', 'float', U.alpha.value);
  P(mi, 'sunDir', 'float3', v3(U.sunDir.value)); P(mi, 'sunLight', 'float3', v3(U.sunLight.value)); P(mi, 'planetAmb', 'float3', v3(U.planetAmb.value));
}

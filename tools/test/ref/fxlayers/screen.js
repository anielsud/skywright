// src/gfx/layers/screen.js as it was in JavaScript, for tools/test/fxdraw.js.
// The screen effects above Low (#642 Ultra post): ambient occlusion and the sun's shafts (Ultra), a crash's shock and the
// heat shimmer behind hot engines (Medium and up).
//
//   build side   main.js sets their numbers on look.js each flight frame: ambientOcclusion(), shafts(), shock(), shimmer()
//   core         gfx/core/post.inl POST_SCREEN: while an effect is wanted view 1 draws into the core's own colour and depth,
//                and the effects' passes (gfx/materials/post_*.mat) put it on the screen; none wanted: no pass, no target
//   this layer   its materials, and which effects this frame wants: the tier's (quality.js SCREEN), switched on at run time
//                (QUALITY.screen, Layers.setScreen), with a strength over 0. The record is sent when it changes.
// No drawable: the core draws the passes itself. Low: not made (nothing fetched, nothing sent). The hangar: not used.
import { ORDER, BITS } from '../../../../src/gfx/layers.js';
import { def as registerLayer } from '../airlayers/defs.js';
import { QUALITY, screenCfg } from '../../../../src/gfx/quality.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'post.screen': [
    { output: 'post_screen', tiers: ['high', 'ultra'] },
    { output: 'post_ao', tiers: ['ultra'] }, { output: 'post_ao_blur', tiers: ['ultra'] },
    { output: 'post_shafts', tiers: ['ultra'] }, { output: 'post_shafts2', tiers: ['ultra'] },
  ],
};

export const ID = 'post.screen';
/* (under these an effect cannot be seen: the shock pulls the corners' colours apart by under half a pixel at 1080p) */
const SHOCK_MIN = 0.015, SHAFTS_MIN = 0.01;

registerLayer({
  id: ID, views: ['flight'], order: ORDER.overlay, bits: BITS.world,
  async create(ctx) {
    const cfg = screenCfg(ctx.flight?.world?.qName); if (!cfg) return;
    const get = (on, name) => (on ? ctx.material(name) : 0);
    const [screen, ao, aoBlur, shafts, shafts2] = await Promise.all([get(true, 'post_screen'), get(cfg.ao, 'post_ao'), get(cfg.ao, 'post_ao_blur'), get(cfg.shafts, 'post_shafts'), get(cfg.shafts, 'post_shafts2')]);
    ctx.S = { cfg, mats: { screen, ao, aoBlur, shafts, shafts2 }, key: '', seg: new Float32Array(16), par: new Float32Array(8), sent: false };
  },
  update(ctx, { globals }) {
    const S = ctx.S, look = globals?.look, u = look?.grade?.uniforms; if (!S || !u) return;
    const q = QUALITY.screen, up = ctx.on && QUALITY.post !== false, A = look.ao, R = look.rays, o = { ao: null, shafts: null, shock: 0, shimmer: null };
    if (up) {
      if (S.cfg.ao && q.ao && A.on && A.strength > 0) o.ao = A;
      if (S.cfg.shafts && q.shafts && R.k > SHAFTS_MIN) o.shafts = { u: R.uv.x, v: R.uv.y, k: R.k, tint: [R.tint.r, R.tint.g, R.tint.b] };
      if (S.cfg.shock && q.shock && u.shock.value > SHOCK_MIN) o.shock = u.shock.value;
      if (S.cfg.shimmer && q.shimmer && u.shimOn.value > 0.5) {
        for (let i = 0; i < 4; i++) { u.shimSeg.value[i].toArray(S.seg, 4 * i); u.shimPar.value[i].toArray(S.par, 2 * i); }
        o.shimmer = { time: u.time.value, seg: S.seg, par: S.par };
      }
    }
    const any = !!(o.ao || o.shafts || o.shock || o.shimmer), key = any ? JSON.stringify([o.ao, o.shafts, o.shock]) : '';
    if (key === S.key && !o.shimmer && S.sent) return; /* (the shimmer moves every frame) */
    S.key = o.shimmer ? '-' : key; S.sent = true;
    ctx.gfx.postScreen(S.mats, o);
  },
  dispose(ctx) { if (ctx.S) ctx.gfx.postScreen(null); }, /* (before its materials go: the core lets go of them, its views and its targets) */
});

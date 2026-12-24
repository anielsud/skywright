// The sun's lens flare above Low in New mode (#642 Medium 3): Classic's analytic flare (src/post.js GradeShader: a halo
// round the sun, a ring, five ghosts along the sun-centre axis), drawn as a thing of its own.
//
//   build side   main.js: post.flare(sun's uv, visibility, colour, aspect) every flight frame, in both renderers (the
//                sun's walk through the ground and clouds: World.sunVisibility, smoothed); its values are the grade's
//                uniforms (sunUV, sunVis, sunTint, aspect, film)
//   Classic      unchanged: the grade pass adds it at Medium and above (post-processing on)
//   New          this layer: one full-screen triangle (gfx/materials/flare_low.mat, additive, after the world: ORDER
//                overlay), shown only while post-processing is on in a tier that has it (quality.js POST, QUALITY.post)
//                and the sun is on screen and seen; its four numbers sent when they change. Low: not made (OUTPUTS tiers)
// Per frame with the sun off screen: one visibility check. Name: post.flare (no Classic object: a pass of Classic's).
import { registerLayer, ORDER, BITS } from './defs.js';
import { QUALITY, postCfg } from '../../../../src/gfx/quality.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'post.flare': [{ output: 'flare_low', tiers: ['medium', 'high', 'ultra'] }],
};

export const ID = 'post.flare';

registerLayer({
  id: ID, views: ['flight'], order: ORDER.overlay, bits: BITS.world,
  async create(ctx) {
    const W = ctx.flight?.world; if (!W || !postCfg(W.qName)) return; /* (Low: no post-processing, no flare, nothing made) */
    const mat = await ctx.material('flare_low');
    const mesh = ctx.mesh({ vertexCount: 3, indexCount: 3,
      attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'uv0', type: 'f32x2', buffer: 1, offset: 0, stride: 8 }],
      buffers: [new Float32Array([-1, 3, 0, -1, -1, 0, 3, -1, 0]), new Float32Array([0, 2, 0, 0, 2, 0])], indices: new Uint16Array([0, 1, 2]) });
    const mi = ctx.instance(mat);
    ctx.gfx.setParam(mi, 'sun', 'float4', [0.5, 0.5, 0, 1]); ctx.gfx.setParam(mi, 'tint', 'float3', [1, 1, 1]); ctx.gfx.setParam(mi, 'film', 'float', 0);
    ctx.F = { mi, d: ctx.drawable({ mesh, mi, culling: false }), on: true, key: '' };
  },
  update(ctx, { globals }) {
    const F = ctx.F; if (!F) return;
    const u = globals?.look?.grade?.uniforms, vis = u?.sunVis?.value ?? 0;
    const on = !!u && QUALITY.post !== false && vis > 0.001 && ctx.on;
    if (on !== F.on) { F.on = on; ctx.gfx.visibility([F.d], on); }
    if (!on) return;
    const s = u.sunUV.value, t = u.sunTint.value, r = (v) => Math.round(v * 1000) / 1000;
    const sun = [r(s.x), r(s.y), r(vis), r(u.aspect?.value ?? 1)], tint = [r(t.r ?? t.x), r(t.g ?? t.y), r(t.b ?? t.z)], film = r(u.film?.value ?? 0), key = sun.join() + '|' + tint.join() + '|' + film;
    if (key === F.key) return;
    F.key = key; ctx.gfx.setParam(F.mi, 'sun', 'float4', sun); ctx.gfx.setParam(F.mi, 'tint', 'float3', tint); ctx.gfx.setParam(F.mi, 'film', 'float', film);
  },
});

// The effects on the whole picture above Low, asked of the renderer by C++ (kern/screen.h): ambient occlusion and the sun's shafts (Ultra), a crash's shock and the shimmer behind hot
// engines (High and up). Here: their materials, which of them the tier has (quality.js SCREEN), the switches (QUALITY.screen, Layers.setScreen) and the machine allow, and look.js' numbers.
// No drawable: the renderer draws the passes itself (gfx/core/post.inl). Low, Medium: not made (nothing fetched, nothing sent). The hangar: not used.
import { registerLayer, BITS, ORDER } from '../layers.js';
import { Pen } from '../pen.js';
import { show, DRAWN } from '../../showK.js';
import { QUALITY, screenCfg } from '../quality.js';
import { keep, letGo } from '../../lentK.js';
import { matsOf } from '../../thingsK.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = {
  'post.screen': [
    { output: 'post_screen', tiers: ['high', 'ultra'] },
    { output: 'post_ao', tiers: ['ultra'] }, { output: 'post_ao_blur', tiers: ['ultra'] },
    { output: 'post_shafts', tiers: ['ultra'] }, { output: 'post_shafts2', tiers: ['ultra'] },
  ],
};
const AO = 1, SHAFTS = 2, SHOCK = 4, SHIMMER = 8, NOW = 62; // (kern/screen.h Screen, ScreenNow)

registerLayer({
  id: 'post.screen', views: ['flight'], order: ORDER.overlay, bits: BITS.world,
  async create(ctx) {
    const F = ctx.flight, cfg = screenCfg(F?.world?.qName); if (!cfg || !F.effects) return; const M = await matsOf(ctx, ['post_screen', ...(cfg.ao ? ['post_ao', 'post_ao_blur'] : []), ...(cfg.shafts ? ['post_shafts', 'post_shafts2'] : [])]);
    const E = (ctx.E = F.effects.E); /* (the module that knows the vehicle's hot air) */ keep(E); ctx.cfg = cfg; ctx.p = E.screenNew() >>> 0; ctx.now = E.screenNow(ctx.p) >>> 0; (ctx.pen = new Pen(ctx, E, ctx.p)).mats(M); ctx.line = show().line(DRAWN.screen, E, ctx.p, ctx.pen, ctx.def);
  },
  update(ctx, { globals, camera }) {
    const { E, p, cfg } = ctx, look = globals?.look; if (!p || !look?.grade) return; const q = QUALITY.screen, u = look.grade.uniforms, A = look.ao, R = look.rays, S = ctx.flight.sonic, on = ctx.on && QUALITY.post !== false;
    const V = new Float64Array(E.memory.buffer, ctx.now, NOW); V[0] = on ? (cfg.ao && q.ao && A.on ? AO : 0) | (cfg.shafts && q.shafts ? SHAFTS : 0) | (cfg.shock && q.shock ? SHOCK : 0) | (cfg.shimmer && q.shimmer && look.haze ? SHIMMER : 0) : 0;
    V[1] = u.shock.value; V[2] = R.uv.x; V[3] = R.uv.y; V[4] = R.k; V[5] = R.tint.r; V[6] = R.tint.g; V[7] = R.tint.b; V[8] = u.time.value; V[9] = A.radiusK; V[10] = A.rMin; V[11] = A.rMax; V[12] = A.maxDist ?? 1; V[13] = A.strength || 0;
    V.set(camera.matrixWorld.elements, 14); V.set(camera.matrixWorldInverse.elements, 30); V.set(camera.projectionMatrix.elements, 46); ctx.line.v[0] = S?.live ? S.p : 0; ctx.line.go(true);
  },
  dispose(ctx) { const { E, p } = ctx; if (!p) return; ctx.line.end(); E.penBegin(p); E.screenOff(p); ctx.pen.send(); /* (before its materials go) */ E.screenFree(p); letGo(E); },
});

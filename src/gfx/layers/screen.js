// The effects on the whole picture above Low, asked of the renderer by C++ (kern/screen.h): ambient occlusion and the sun's shafts (Ultra), a crash's shock and the shimmer behind hot
// engines (High and up). Set up there too (kern/setup.h), those the tier has (quality.js SCREEN). Here: the switches (QUALITY.screen, Layers.setScreen) and the machine allow, and look.js' numbers.
// No drawable: the renderer draws the passes itself (gfx/core/post.inl). Low, Medium: not made (nothing fetched, nothing sent). The hangar: not used.
import { BITS, ORDER } from '../layers.js';
import { QUALITY, screenCfg } from '../quality.js';
import { drawn } from '../stageK.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = {
  'post.screen': [
    { output: 'post_screen', tiers: ['high', 'ultra'] },
    { output: 'post_ao', tiers: ['ultra'] }, { output: 'post_ao_blur', tiers: ['ultra'] },
    { output: 'post_shafts', tiers: ['ultra'] }, { output: 'post_shafts2', tiers: ['ultra'] },
  ],
};
const AO = 1, SHAFTS = 2, SHOCK = 4, SHIMMER = 8, NOW = 62; // (kern/screen.h Screen, ScreenNow)

drawn('post.screen', { order: ORDER.overlay, bits: BITS.world,
  of(ctx) { const F = ctx.flight; return !!F?.effects && { E: F.effects.E }; }, /* (the module that knows the vehicle's hot air) */
  made(ctx, C) { ctx.now = C.E.screenNow(C.p) >>> 0; ctx.cfg = screenCfg(ctx.flight.world.qName); },
  feed(ctx, v, { globals, camera }) {
    const { cfg } = ctx, look = globals?.look; if (!look?.grade) return null; const q = QUALITY.screen, u = look.grade.uniforms, A = look.ao, R = look.rays, S = ctx.flight.sonic, on = ctx.on && QUALITY.post !== false;
    const V = new Float64Array(ctx.C.E.memory.buffer, ctx.now, NOW); V[0] = on ? (cfg.ao && q.ao && A.on ? AO : 0) | (cfg.shafts && q.shafts ? SHAFTS : 0) | (cfg.shock && q.shock ? SHOCK : 0) | (cfg.shimmer && q.shimmer && look.haze ? SHIMMER : 0) : 0;
    V[1] = u.shock.value; V[2] = R.uv.x; V[3] = R.uv.y; V[4] = R.k; V[5] = R.tint.r; V[6] = R.tint.g; V[7] = R.tint.b; V[8] = u.time.value; V[9] = A.radiusK; V[10] = A.rMin; V[11] = A.rMax; V[12] = A.maxDist ?? 1; V[13] = A.strength || 0;
    V.set(camera.matrixWorld.elements, 14); V.set(camera.matrixWorldInverse.elements, 30); V.set(camera.projectionMatrix.elements, 46); v[0] = S?.live ? S.p : 0; return true;
  } });

// The JavaScript kern/air.h was ported from: shaders.js setLiteFog (World.update), layers/skyTone.js, frameGlobals.js, liteFog.js
// and sky.js's values of a frame. As they were, but that the haze's sums are kept here (HZ), not in shaders.js FOG.
import * as THREE from 'three';
import { FOG, LEAN_U } from '../../../src/shaders.js';
import { HDR, SHADE, LOOK, GROUND_LOOK } from '../../../src/gfx/quality.js';
import { MOON_U } from '../../../src/moon.js';
import { PLANET } from '../../../src/sky.js';
import { SLOT } from '../../../src/gfx/layers/frameGlobals.js';

// the sky's colour near the horizon by direction and the haze over the ground from high up, as sky.js fitted them (sky/atmosphere.js): shaders.js FOG_RING, LITE_SPACE as they were
export const FOG_RING = { a: new THREE.Color(0.55, 0.67, 0.82), b: new THREE.Color(0, 0, 0), k: new THREE.Color(0, 0, 0), p: new THREE.Color(0, 0, 0), z: new THREE.Color(0.2, 0.35, 0.7) };
export const LITE_SPACE = { a: new THREE.Color(0.75, 0.69, 0.7), b: new THREE.Color(-0.15, -0.14, -0.135), k: new THREE.Color(0.09, 0.085, 0.082), p: new THREE.Color(0, 0, 0), tau: 0.125, alt: 0 };
export const seaClock = () => FOG.uTime.value;
const V = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
export const HZ = { fogLA: V(), fogLB: V(), fogLC: V(), fogLP: V(), fogLZ: V(), fogLExt: V(1, 1, 1), fogLGlow: V(), fogLSunH: { value: new THREE.Vector2(1, 0) }, fogLE0: { value: 1 }, fogLF: { value: new THREE.Vector2(0, 0.818) }, fogLH: { value: new THREE.Vector4(1 / 900, 0, 0.00008, 0.3) } };
export function setLiteFog(fogColor, camY) {
  const sm = FOG.fogSkyMix.value * (fogColor.r + fogColor.g + fogColor.b > 1e-4 ? 1 : 0), u = 1 - sm, R = FOG_RING;
  HZ.fogLA.value.set(fogColor.r * u + R.a.r * sm, fogColor.g * u + R.a.g * sm, fogColor.b * u + R.a.b * sm);
  HZ.fogLB.value.set(R.b.r * sm, R.b.g * sm, R.b.b * sm); HZ.fogLC.value.set(R.k.r * sm, R.k.g * sm, R.k.b * sm); HZ.fogLP.value.set(R.p.r * sm, R.p.g * sm, R.p.b * sm);
  HZ.fogLZ.value.set(fogColor.r * u + R.z.r * sm, fogColor.g * u + R.z.g * sm, fogColor.b * u + R.z.b * sm);
  const e = FOG.fogExt.value; HZ.fogLExt.value.set(1 + (e.x - 1) * sm, 1 + (e.y - 1) * sm, 1 + (e.z - 1) * sm).multiplyScalar(Math.LOG2E);
  const fend = Math.max(FOG.fogEnd.value, 1); HZ.fogLF.value.set(1 / (fend * 0.55), 0.45 / 0.55);
  const g = FOG.fogSunColor.value; HZ.fogLGlow.value.set(g.r, g.g, g.b).multiplyScalar(1 - sm * 0.6);
  const sd = FOG.fogSunDir.value, hl = Math.hypot(sd.x, sd.z); HZ.fogLSunH.value.set(hl > 1e-4 ? sd.x / hl : 1, hl > 1e-4 ? sd.z / hl : 0);
  // From high up (#531 round 2: space.js fogSpace, 6 to 16 km) the same programs give the air column between the ground
  // and us, as applyHeightFog's from-space part does with the sky table: the air thins 8 km per e-fold, so with that as
  // the falloff, sea level as the base and no least density, fogLiteV's od is the column's optical depth between the
  // point and the camera (plane-parallel: tau (m(p) - m(cam)) / -vd.y), its colour the haze over the ground seen from up
  // here (LITE_SPACE, fitted to the table: Atmosphere.readGround), no sun glow, no fade-out at the far terrain (the planet
  // in the sky dome carries on beyond it). Only uniforms: no other programs from space (1.340's FogExp2 swap compiled ~100).
  // Until the table has been read from up there (Q.alt, km; Atmosphere.readGround reads it at load) the near haze's settings stay.
  const Q = LITE_SPACE, k = Q.alt >= 4 ? FOG.fogSpace.value : 0, j = 1 - k, lh = HZ.fogLH.value;
  lh.set(FOG.fogFalloff.value * j + k / 8000, FOG.fogBase.value * j, FOG.fogLin.value * j + Q.tau / 8000 * k, 0.3 * j);
  if (k > 0) {
    const m = (v, c) => v.set(v.x * j + c.r * k, v.y * j + c.g * k, v.z * j + c.b * k);
    m(HZ.fogLA.value, Q.a); m(HZ.fogLB.value, Q.b); m(HZ.fogLC.value, Q.k); m(HZ.fogLP.value, Q.p);
    HZ.fogLExt.value.lerp(SPACE_EXT, k); HZ.fogLGlow.value.multiplyScalar(j); HZ.fogLF.value.set(HZ.fogLF.value.x * j, HZ.fogLF.value.y * j + k);
  }
  HZ.fogLE0.value = Math.exp(-lh.x * Math.max(camY - lh.y, -200));
}
const SPACE_EXT = new THREE.Vector3(0.4279, 1, 2.4414).multiplyScalar(Math.LOG2E);

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export function tone(v, k) { if (k === 1) return v; const y = lum(v[0], v[1], v[2]); return [y + (v[0] - y) * k, y + (v[1] - y) * k, y + (v[2] - y) * k, v[3]]; }

export const wbK = [1, 1, 1];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function toneWB(W) {
  const k = GROUND_LOOK.hemi; wbK[0] = wbK[1] = wbK[2] = 1; if (k === 1 || !W?.sun || !W.hemi) return;
  const t = clamp((W.sunElev + 0.12) / 0.37, 0, 1), day = t * t * (3 - 2 * t), s = W.sun.intensity * Math.max(W.sunDir.y, 0), h = W.hemi.intensity * (2 + LEAN_U.uLeanK.value.w), S = W.sun.color, H = W.hemi.color;
  const sky = [H.r * h, H.g * h, H.b * h], to = tone(sky, k), sun = [S.r * s, S.g * s, S.b * s];
  const f = (q) => { const L = sun.map((x, i) => x + q[i]), y = lum(...L); return L.map((x) => clamp(1 + (y / Math.max(x, 1e-4) - 1) * day, 0.5, 2)); }, a = f(sky), b = f(to);
  for (let i = 0; i < 3; i++) wbK[i] = b[i] / a[i];
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const v3 = (v, w = 0) => [v.x ?? v.r, v.y ?? v.g, v.z ?? v.b, w];
const lit = (L) => !!L && L.visible !== false && (() => { for (let o = L.parent; o; o = o.parent) if (!o.visible) return false; return true; })();

// the values for this frame: { slot: [x, y, z, w] } (exported for tools: what New mode's materials see)
export function frameGlobals(F, scene, renderer) {
  const W = F?.world, out = {}, put = (k, v) => { out[SLOT[k]] = v; };
  // sun: from the light's target to the light (three's DirectionalLight direction), colour x intensity
  const sun = W?.sun, sunOn = lit(sun);
  if (sun) { sun.updateWorldMatrix?.(true, false); sun.target?.updateWorldMatrix?.(true, false); _a.setFromMatrixPosition(sun.matrixWorld).sub(_b.setFromMatrixPosition(sun.target.matrixWorld)).normalize(); } else _a.set(0, 1, 0);
  const exposure = renderer?.toneMappingExposure ?? 1;
  put('sunDir', [_a.x, _a.y, _a.z, exposure]);
  // (w: the crowd's clock, crowd.js t, slot 7 x: it changes every frame, so it travels per view; sgGlobal(7) reads it)
  const crT = W?.crowd?.on ? W.crowd.t : 0;
  put('sunColor', sunOn ? [sun.color.r * sun.intensity, sun.color.g * sun.intensity, sun.color.b * sun.intensity, crT] : [0, 0, 0, crT]);
  let ar = 0, ag = 0, ab = 0; for (const o of scene?.children || []) if (o.isAmbientLight && lit(o)) { ar += o.color.r * o.intensity; ag += o.color.g * o.intensity; ab += o.color.b * o.intensity; }
  put('ambient', [ar, ag, ab, HZ.fogLE0.value]); // (w: fogLE0, the camera's height term: per view, CONVENTIONS.md)
  const hemi = W?.hemi, hemiOn = lit(hemi);
  if (hemi) { hemi.updateWorldMatrix?.(true, false); _a.setFromMatrixPosition(hemi.matrixWorld).normalize(); } else _a.set(0, 1, 0);
  put('hemiDir', [_a.x, _a.y, _a.z, 0]);
  toneWB(W); /* (#642 ultra ground: the sky light's colour by tier, skyTone.js) */
  put('hemiSky', hemiOn ? tone([hemi.color.r * hemi.intensity, hemi.color.g * hemi.intensity, hemi.color.b * hemi.intensity, 0], GROUND_LOOK.hemi) : [0, 0, 0, 0]);
  put('hemiGround', hemiOn ? [hemi.groundColor.r * hemi.intensity, hemi.groundColor.g * hemi.intensity, hemi.groundColor.b * hemi.intensity, 0] : [0, 0, 0, 0]);
  // fog: three's uniforms (fogColor, fogNear, fogFar) from the scene's fog; none: no fog (lite off, near < 0)
  const fog = scene?.fog;
  if (fog) put('fogLin', [fog.color.r, fog.color.g, fog.color.b, fog.near ?? 0]); else put('fogLin', [0, 0, 0, -1]);
  put('fogMode', [fog?.far ?? 1, fog ? FOG.fogLite.value : 0, 0, 0]); // (z: in slot 2's w)
  put('fogSun', v3(FOG.fogSunDir.value));
  for (const k of ['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLExt', 'fogLGlow']) put(k, v3(HZ[k].value));
  const SH = HZ.fogLSunH.value, LF = HZ.fogLF.value; put('fogLSF', [SH.x, SH.y, LF.x, LF.y]);
  const LH = HZ.fogLH.value; put('fogLH', [LH.x, LH.y, LH.z, LH.w]);
  put('envLite', tone([FOG.envLiteHz.value.r, FOG.envLiteHz.value.g, FOG.envLiteHz.value.b, FOG.envLiteK.value], GROUND_LOOK.env));
  put('envZen', tone(v3(FOG.envLiteZen.value), GROUND_LOOK.env)); put('envGnd', v3(FOG.envLiteGnd.value));
  put('leanSky', tone(v3(LEAN_U.uLeanSky.value), GROUND_LOOK.hemi)); const K = LEAN_U.uLeanK.value; put('leanK', [K.x, K.y, K.z, K.w]);
  if (HDR.on) put('hdr', [HDR.gain, HDR.threshold, 0, 0]);
  if (LOOK.on) put('look', [LOOK.env, LOOK.k, LOOK.glass, LOOK.sheen * LOOK.env]); /* (#642 low sun: the facades' light above Low, quality.js LOOK: above Low only) */
  if (SHADE.on) put('shFill', [SHADE.fill, 0, 0, 0]); /* (#642 Medium 3: the fill a shadow keeps, quality.js SHADE: above Low only) */ /* (#642 Medium 3: the glow twins' gain and threshold, quality.js HDR: above Low only) */
  return out;
}

// P: a cachedParams setter (else every value is sent)
export function setLiteFogParams(g, mi, scene, P = null) {
  const f = scene?.fog, c = f?.color;
  if (P) g = { setParam: P };
  g.setParam(mi, 'fogLin', 'float4', [c?.r ?? 0, c?.g ?? 0, c?.b ?? 0, f?.isFogLite || f?.near == null ? -1 : f.near]);
  g.setParam(mi, 'fogMode', 'float4', [f?.far ?? 0, FOG.fogLite.value, HZ.fogLE0.value, 0]);
  const sd = FOG.fogSunDir.value, sh = HZ.fogLSunH.value, lf = HZ.fogLF.value, lh = HZ.fogLH.value;
  g.setParam(mi, 'fogSun', 'float4', [sd.x, sd.y, sd.z, 0]);
  for (const k of ['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLExt', 'fogLGlow']) g.setParam(mi, k, 'float3', v3of(HZ[k].value));
  g.setParam(mi, 'fogLSF', 'float4', [sh.x, sh.y, lf.x, lf.y]);
  g.setParam(mi, 'fogLH', 'float4', [lh.x, lh.y, lh.z, lh.w]);
}

const v3of = (v) => [v.x, v.y, v.z], c3 = (c) => [c.r, c.g, c.b];
export function clipFromDir(camera, out = new Array(16), depth = false) { /* (depth: the z row kept, the melt sheet's) */
  const P = camera.projectionMatrix.elements, V = camera.matrixWorldInverse.elements;
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0; for (let k = 0; k < 3; k++) s += P[k * 4 + r] * (c < 3 ? V[c * 4 + k] : 0);
    out[c * 4 + r] = s + P[12 + r] * (c === 3 ? 1 : 0);
  }
  if (!depth) { out[2] = 0; out[6] = 0; out[10] = 0; out[14] = 1; }
  else for (let c = 0; c < 4; c++) out[c * 4 + 2] += (c === 3 ? 1 : 0) - out[c * 4 + 3]; /* (surface_main.vs, device domain: z becomes z * -0.5 + 0.5 whatever w is, and must come out as (w - z) / 2) */
  return out;
}

// the sky material's values this frame (sky_low and its space outputs alike)
export function frame(P, mi, U) {
  const M = MOON_U;
  P(mi, 'sunDir', 'float3', v3of(U.sunDir.value)); P(mi, 'sunDisc', 'float3', c3(U.sunDisc.value));
  P(mi, 'stars', 'float', U.stars.value); P(mi, 'grey', 'float', U.grey.value); P(mi, 'greyCol', 'float3', c3(U.greyCol.value));
  P(mi, 'uTime', 'float', U.uTime.value); P(mi, 'space', 'float', U.space.value);
  P(mi, 'moonDir', 'float3', v3of(M.moonDir.value)); P(mi, 'moonLit', 'float3', v3of(M.moonLit.value)); P(mi, 'moonCol', 'float3', c3(M.moonCol.value));
  P(mi, 'moonGlow', 'float3', c3(M.moonGlow.value)); P(mi, 'moonSky', 'float3', c3(M.moonSky.value)); P(mi, 'moonR', 'float', M.moonR.value);
  const sd = FOG.fogSunDir.value, sh = HZ.fogLSunH.value;
  P(mi, 'fogSun', 'float4', [sd.x, sd.y, sd.z, 0]); P(mi, 'fogLSF', 'float4', [sh.x, sh.y, 0, 0]);
  for (const k of ['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLGlow']) P(mi, k, 'float3', v3of(HZ[k].value));
}
const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// the melt sheet's own, once it is shown (sky.js melt), and the planet's (sky.js spaceParams)
export function melt(camera, up) {
  const h = camera.position.y, x = up ? ramp(14000, 24000, h) : 0, y = up ? ramp(30000, 80000, h) : 0; if (!(x > 0)) return null;
  const m = clipFromDir(camera, new Array(16), true), r = Math.min(FOG.fogEnd.value, 200000) * 1.6, d = h * 0.6; for (let i = 0; i < 4; i++) { m[i] *= r; m[4 + i] *= d; m[8 + i] *= r; }
  return { melt: [x, y], clipFromDir: m, scale: [r, d, r] };
}
export function space(P, mi) {
  const v = (x) => x.value;
  P(mi, 'planetCam', 'float3', v3of(v(PLANET.planetCam))); P(mi, 'planetC', 'float', v(PLANET.planetC));
  P(mi, 'toEcef', 'mat3', Array.from(v(PLANET.toEcef).elements)); P(mi, 'cloudCov', 'float', v(PLANET.cloudCov));
  const o = v(PLANET.cloudOff); P(mi, 'cloudOff', 'float2', [o.x, o.y]); P(mi, 'sunLight', 'float3', c3(v(PLANET.sunLight))); P(mi, 'planetAmb', 'float3', c3(v(PLANET.planetAmb))); P(mi, 'fogEnd', 'float', FOG.fogEnd.value);
}

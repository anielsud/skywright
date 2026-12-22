// The frame-wide values every owned material reads (#642 P1): fog, sun, sky light, exposure, envLite and the lean sky
// fill, written once per frame into the core's global slots (gfx/INTERFACE.md section 7) instead of into every
// material instance. Only what changed is sent; the camera's height-fog term (fogLE0), the one value that changes every
// frame in flight, is in per-view slot 2 (w), and the crowd's clock (slot 7 x) in slot 1 (w), so that a frame where only
// they change costs no material instance anything.
// The slot table is gfx/materials/CONVENTIONS.md "Global slots"; the materials read them through
// gfx/materials/include/globals.glsl (SG_GLOBALS 1). Not drawn: a layer only for its update.
//
// Read from the very state Classic's programs read, after World.update has set it this frame (main.js calls
// core.frame after the world's update, as Classic's render comes after it):
//   fog       the scene's fog (THREE.Fog / FogLite: colour, near, far) and shaders.js FOG (the lite fog's per-frame sums,
//             setLiteFog; fogLite, fogLE0, fogSunDir, ...): three's fog uniforms and installFog's chunk
//   lights    World.sun (DirectionalLight) and World.hemi (HemisphereLight) as three r170 hands them to its programs:
//             colour x intensity, directions in world space (three's view-space ones turned back: the same dot
//             products); an invisible light contributes nothing, as in three; ambient: the scene's AmbientLights (none
//             today)
//   exposure  the game's renderer.toneMappingExposure (main.js; the stand-in renderer keeps it in New mode)
//   envLite   FOG.envLiteK / envLiteHz / envLiteZen / envLiteGnd (World.updateEnv)
//   lean      shaders.js LEAN_U (uLeanSky, uLeanK)
import * as THREE from 'three';
import { registerLayer } from '../layers.js';
import { FOG, LEAN_U } from '../../shaders.js';
import { core } from '../mode.js';
import { HDR, SHADE, LOOK, GROUND_LOOK } from '../quality.js';
import { tone, toneWB } from './skyTone.js';

export const ID = 'frame.globals';
// the slots (CONVENTIONS.md "Global slots"); 3 is the core's per-view pass slot, 7-9 reserved there (time, weather, camera origin)
export const SLOT = { sunDir: 0, sunColor: 1, ambient: 2, hemiDir: 4, hemiSky: 5, hemiGround: 6,
  fogLin: 10, fogMode: 11, fogSun: 12, fogLA: 13, fogLB: 14, fogLC: 15, fogLP: 16, fogLZ: 17, fogLExt: 18, fogLGlow: 19, fogLSF: 20, fogLH: 21,
  envLite: 22, envZen: 23, envGnd: 24, leanSky: 25, leanK: 26, hdr: 27, shFill: 28, look: 29 };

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
  // (w: the crowd's clock, crowd.js uCrT, slot 7 x: it changes every frame, so it travels per view; sgGlobal(7) reads it)
  const crT = W?.crowd?.on ? W.crowd.U?.uCrT?.value ?? 0 : 0;
  put('sunColor', sunOn ? [sun.color.r * sun.intensity, sun.color.g * sun.intensity, sun.color.b * sun.intensity, crT] : [0, 0, 0, crT]);
  let ar = 0, ag = 0, ab = 0; for (const o of scene?.children || []) if (o.isAmbientLight && lit(o)) { ar += o.color.r * o.intensity; ag += o.color.g * o.intensity; ab += o.color.b * o.intensity; }
  put('ambient', [ar, ag, ab, FOG.fogLE0.value]); // (w: fogLE0, the camera's height term: per view, CONVENTIONS.md)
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
  for (const k of ['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLExt', 'fogLGlow']) put(k, v3(FOG[k].value));
  const SH = FOG.fogLSunH.value, LF = FOG.fogLF.value; put('fogLSF', [SH.x, SH.y, LF.x, LF.y]);
  const LH = FOG.fogLH.value; put('fogLH', [LH.x, LH.y, LH.z, LH.w]);
  put('envLite', tone([FOG.envLiteHz.value.r, FOG.envLiteHz.value.g, FOG.envLiteHz.value.b, FOG.envLiteK.value], GROUND_LOOK.env));
  put('envZen', tone(v3(FOG.envLiteZen.value), GROUND_LOOK.env)); put('envGnd', v3(FOG.envLiteGnd.value));
  put('leanSky', tone(v3(LEAN_U.uLeanSky.value), GROUND_LOOK.hemi)); const K = LEAN_U.uLeanK.value; put('leanK', [K.x, K.y, K.z, K.w]);
  if (HDR.on) put('hdr', [HDR.gain, HDR.threshold, 0, 0]);
  if (LOOK.on) put('look', [LOOK.env, LOOK.k, LOOK.glass, LOOK.sheen * LOOK.env]); /* (#642 low sun: the facades' light above Low, quality.js LOOK: above Low only) */
  if (SHADE.on) put('shFill', [SHADE.fill, 0, 0, 0]); /* (#642 Medium 3: the fill a shadow keeps, quality.js SHADE: above Low only) */ /* (#642 Medium 3: the glow twins' gain and threshold, quality.js HDR: above Low only) */
  return out;
}

registerLayer({
  id: ID, views: ['flight'],
  async create() {},
  // every frame: absolute state (INTERFACE.md section 11), the slots that changed only (the core gives the material
  // instances new values only when a slot 4-31 really did)
  update(ctx) {
    const F = ctx.flight, vals = frameGlobals(F, ctx.scene || F?.scene, core.renderer), prev = (ctx.prev ||= {}), changed = {};
    let n = 0; for (const k in vals) { const v = vals[k], p = prev[k]; if (!p || p[0] !== v[0] || p[1] !== v[1] || p[2] !== v[2] || p[3] !== v[3]) { changed[k] = v; prev[k] = v; n++; } }
    if (n) ctx.gfx.globals(changed);
  },
});

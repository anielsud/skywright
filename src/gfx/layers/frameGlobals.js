// The frame-wide values every owned material reads (#642 P1): fog, sun, sky light, exposure, envLite and the lean sky
// fill, written once per frame into the core's global slots (gfx/INTERFACE.md section 7) instead of into every
// material instance. Only what changed is sent; the camera's height-fog term (fogLE0), the one value that changes every
// frame in flight, is in per-view slot 2 (w), and the crowd's clock (slot 7 x) in slot 1 (w), so that a frame where only
// they change costs no material instance anything.
// The slot table is gfx/materials/CONVENTIONS.md "Global slots"; the materials read them through
// gfx/materials/include/globals.glsl (SG_GLOBALS 1). Not drawn: a layer only for its update.
//
// Made by the game's module (kern/air.h) from the World's state after World.update has set it this frame (src/airK.js puts it
// in; main.js calls core.frame after the world's update); this layer hands its one record on.
//   fog       the scene's fog (FogLite: colour, near, far) and shaders.js FOG: the height fog's sums (haze)
//   lights    World.sun (DirectionalLight) and World.hemi (HemisphereLight) as three r170 hands them to its programs:
//             colour x intensity, directions in world space; an invisible light contributes nothing (no AmbientLight in the game)
//   exposure  the game's renderer.toneMappingExposure (main.js; the stand-in renderer keeps it in New mode)
//   envLite   FOG.envLiteK / envLiteHz / envLiteZen / envLiteGnd (World.updateEnv)
//   lean      shaders.js LEAN_U (uLeanSky, uLeanK)
import { registerLayer } from '../layers.js';
import { air } from '../../airK.js';

export const ID = 'frame.globals';
// the slots (CONVENTIONS.md "Global slots"); 3 is the core's per-view pass slot, 7-9 reserved there (time, weather, camera origin)
export const SLOT = { sunDir: 0, sunColor: 1, ambient: 2, hemiDir: 4, hemiSky: 5, hemiGround: 6,
  fogLin: 10, fogMode: 11, fogSun: 12, fogLA: 13, fogLB: 14, fogLC: 15, fogLP: 16, fogLZ: 17, fogLExt: 18, fogLGlow: 19, fogLSF: 20, fogLH: 21,
  envLite: 22, envZen: 23, envGnd: 24, leanSky: 25, leanK: 26, hdr: 27, shFill: 28, look: 29 };

registerLayer({
  id: ID, views: ['flight'],
  async create(ctx) { ctx.fresh = true; }, /* (another view had the slots till now: all of them again) */
  // every frame: the slots that changed only (the core gives the material instances new values only when a slot 4-31 really did)
  update(ctx, { camera, n }) { const A = air(); A.step(ctx.flight, ctx.scene || ctx.flight?.scene, camera, n); A.slots(ctx.gfx, ctx.fresh); ctx.fresh = false; },
});

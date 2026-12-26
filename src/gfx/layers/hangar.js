// The hangar (#642 H1). Drawn on demand (main.js hangarFrame): an update runs on drawn frames only, and catches up from the hangar's state. Notes: notes/hangar.md.
//     env.root            the room, set up and drawn by C++ (kern/rooms.h, shed.h): the building, the view outside, the floor and what it reflects, the sun's shafts and the dust, what is
//                         drawn over it (the balance marks, the box round the chosen part), and the light everything else there reads. Here: its floor's picture, made on the page
//                         (src/hangarFloor.js), when it's made again; and the ghost of what is being put on (src/shedK.js)
//     hangar.props        what stands about in it set up and drawn by C++ (kern/props.h, things.h); its pictures: src/roomProps.js
//     hangar.designGroup  the vehicle (vehicleShow.js), the lamp over it laid into its paint
//     hangar.stand        the launch stand, bike stand or boat trailer
//     hangar.crew         (people.js) the vehicle's crew
import { registerLayer, ORDER, BITS } from '../layers.js';
import { BUILDER, PICTURE, Shown, looseIn, vehicleMats } from './vehicleShow.js';
import { HANGAR_LOOK, floorComposite } from '../../hangarFloor.js';
import { noWorld } from '../../worldK.js';
import { rooms } from '../../rooms.js';
import { GhostK } from '../../shedK.js';
import { core } from '../mode.js';
import { drawn } from '../stageK.js';
import { propsIn } from '../../roomProps.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'env.root': ['hangar_low', 'hangar_low_floor', 'hangar_low_blend', 'hangar_sky_low', 'hangar_flat_low', { output: 'hangar_floor_refl', tiers: ['high', 'ultra'] }, { output: 'hangar_shaft', tiers: ['high', 'ultra'] }, { output: 'hangar_dust', tiers: ['ultra'] }],
  'hangar.props': ['inst_std_low', 'inst_std_low_blend'],
  'hangar.designGroup': ['vehicle_low', 'vehicle_low_blend', { output: 'vehicle_low_a', warm: false }, 'vehicle_low_clip', { output: 'vehicle_lamp_low', warm: false }, 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', 'vehicle_low_clip_l0', 'vehicle_low_add_l0', 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'hangar.stand': ['vehicle_low', 'vehicle_low_blend', { output: 'vehicle_low_a', warm: false }, 'vehicle_low_clip', { output: 'vehicle_lamp_low', warm: false }, 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', 'vehicle_low_clip_l0', 'vehicle_low_add_l0', 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};
const ENV = 'env.root', PROPS = 'hangar.props', VEHICLE = 'hangar.designGroup', STAND = 'hangar.stand';
const REFLECTED = BITS.ground; // (what the floor's mirrored view sees: the hangar has no ground, so its stats bit is free there)

const L = HANGAR_LOOK;
drawn(ENV, {
  views: ['hangar'], order: ORDER.world, bits: BITS.world, tiers: true, still: (ctx, C) => C.of === (ctx.hangar.K?.o || 0),
  of(ctx) { const H = ctx.hangar; return H?.env.decal ? { E: rooms(noWorld().E), a: [H.K?.o || 0, ...L.fill, L.fillNight, L.floorGain, L.keyAsSun] } : null; }, // (its session's numbers: hangarK.js)
  made(ctx, C) { const H = ctx.hangar; C.of = H.K?.o || 0; C.ghost = new GhostK(C); C.was = []; C.line.done = (out) => { if (out[0] > 0) H.needsRender = true; }; H.needsRender = true; }, // (pictures of its still to come)
  feed(ctx, v, { camera }) {
    const H = ctx.hangar, E = H.env, C = ctx.C, W = C.was, c = H.sphere.center, cv = H.renderer.domElement; let k = 0, moved = false; const is = (x) => { if (W[k] !== x) { W[k] = x; moved = true; } k++; };
    is(E.hour); is(E.tier); is(E.ao.version); is(E.light.version); is(E.decal.version); is(!!H.holding); if (!H.holding) { is(H.built); is(H.stand); is(H.design?.parts.length); } /* (the vehicle: its shadow on the floor, not while a part is held) */
    if (moved || !C.floor) { const F = (ctx.floor ||= {}); if (floorComposite(F, E, H) || !C.floor) { const im = F.canvas, g = ctx.gfx; C.E.penBegin(C.p); C.floor = C.E.roomPaint(C.p, im.width, im.height) >>> 0; C.pen.send(); g.flush(); g.uploadImage(C.floor, im); g.generateMipmaps(C.floor); } }
    C.ghost.now(H.ghost); v = C.line.v; /* (the memory may have grown) */ v[0] = core.renderer?.toneMappingExposure ?? 1; v[1] = E.hour; v[2] = E.t; v[3] = c.x; v[4] = c.y; v[5] = c.z; v[6] = cv.width; v[7] = cv.height; v[8] = camera.near; v[9] = camera.far; v.set(camera.matrixWorld.elements, 10); return ctx.on;
  },
});
drawn(PROPS, {
  views: ['hangar'], order: ORDER.world, bits: BITS.world, still: (ctx, C) => C.of === ctx.hangar.env.props, // (they come after the building, and others with another quality)
  of(ctx) { const P = ctx.hangar?.env.props; return P ? { E: propsIn(noWorld().E), a: [P.px === 512 ? 1 : 0, P.few ? 1 : 0] } : null; },
  made(ctx, C) { const P = (C.of = ctx.hangar.env.props), g = ctx.gfx, ids = new Uint32Array(C.E.memory.buffer, C.E.propsPics(C.p) >>> 0, P.images.length).slice(); g.flush(); P.images.forEach((im, i) => { g.uploadImage(ids[i], im); g.generateMipmaps(ids[i]); }); ctx.hangar.needsRender = true; },
});

// ---------------- the vehicle and its stand ----------------
// the key spot's fall-off over the vehicle (#642 H1): the vehicle's programs take the key as a directional sun with its
// irradiance at the vehicle's centre (kern/shed.h light); Classic's spot gives a big vehicle's outer parts much less (the Jumbo's
// engines a third). Baked into the vertex colour when the vehicle's records are made: no cost in its programs
function keyFalloff(H) {
  const L = HANGAR_LOOK; if (!(L.keyFall > 0)) return null;
  const key = H.env.key, kp = key.position, kd = key.target.position.clone().sub(kp).normalize(), outer = Math.cos(key.angle), inner = Math.cos(key.angle * (1 - key.penumbra)), c = H.sphere.center, R = L.keyRest;
  const lx = kp.x - c.x, ly = kp.y - c.y, lz = kp.z - c.z, d2 = Math.max(lx * lx + ly * ly + lz * lz, 0.01), t = Math.min(1, Math.max(0, (-(lx * kd.x + ly * kd.y + lz * kd.z) / Math.sqrt(d2) - outer) / Math.max(1e-6, inner - outer)));
  return [...kp.toArray(), ...kd.toArray(), outer, inner, key.intensity, L.keyAsSun, R, ((key.intensity * t * t * (3 - 2 * t)) / d2) * L.keyAsSun + R]; /* (kern/vehicle.cpp ready: at each vertex, over what it is at the vehicle's middle, 1.5 at the most) */
}
registerLayer({
  id: VEHICLE, views: ['hangar'], order: ORDER.world, bits: BITS.world | REFLECTED,
  async create(ctx) { if (!ctx.hangar) throw new Error('no hangar'); ctx.veh = new Shown(ctx, await vehicleMats(ctx), { room: BUILDER }); },
  update(ctx, { camera }) { const H = ctx.hangar, B = H.built; ctx.veh.is(B?.V ? B : null, () => ({ built: B, key: keyFalloff(H) })); ctx.veh.frame(ctx.on, camera); },
  dispose(ctx) { ctx.veh?.end(); },
});
registerLayer({
  id: STAND, views: ['hangar'], order: ORDER.world, bits: BITS.world | REFLECTED,
  async create(ctx) { if (!ctx.hangar) throw new Error('no hangar'); ctx.veh = new Shown(ctx, await vehicleMats(ctx), { room: PICTURE }); },
  update(ctx, { camera }) { const st = ctx.hangar.stand || null; ctx.veh.is(st, () => ({ root: st, loose: looseIn(st) })); ctx.veh.frame(ctx.on, camera); },
  dispose(ctx) { ctx.veh?.end(); },
});

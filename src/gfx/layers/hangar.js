// The hangar (#642 H1). Drawn on demand (main.js hangarFrame): an update runs on drawn frames only, and catches up from the hangar's state. Notes: notes/hangar.md.
//     env.root            the room, drawn by C++ (kern/shed.h; src/shedK.js): the building, the view outside, the floor and what it reflects, the sun's shafts and the dust, what is drawn
//                         over it (the balance markers, the selection's box, the ghost of what is being placed), and the light everything else there reads. Here: when the pictures that
//                         are made on the page (src/hangarFloor.js) are made again
//     hangar.props        what stands about in it (hangarEnv.js instanceProps), drawn by C++ (kern/things.h)
//     hangar.designGroup  the vehicle (vehicleShow.js), the lamp over it laid into its paint
//     hangar.stand        the launch stand, bike stand or boat trailer
//     hangar.crew         (people.js) the vehicle's crew
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { BUILDER, PICTURE, Shown, looseIn, vehicleMats } from './vehicleShow.js';
import { HANGAR_LOOK, floorComposite, meanOf, reliefOf } from '../../hangarFloor.js';
import { noWorld } from '../../worldK.js';
import { RoomK, BATCH, FLOOR, SKY, HILLS } from '../../shedK.js';
import { ThingsK, FIXED, matsOf } from '../../thingsK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'env.root': ['hangar_low', 'hangar_low_floor', 'hangar_low_blend', 'hangar_sky_low', 'hangar_flat_low', { output: 'hangar_floor_refl', tiers: ['high', 'ultra'] }, { output: 'hangar_shaft', tiers: ['high', 'ultra'] }, { output: 'hangar_dust', tiers: ['ultra'] }],
  'hangar.props': ['inst_std_low', 'inst_std_low_blend'],
  'hangar.designGroup': ['vehicle_low', 'vehicle_low_blend', { output: 'vehicle_low_a', warm: false }, 'vehicle_low_clip', { output: 'vehicle_lamp_low', warm: false }, 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', 'vehicle_low_clip_l0', 'vehicle_low_add_l0', 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'hangar.stand': ['vehicle_low', 'vehicle_low_blend', { output: 'vehicle_low_a', warm: false }, 'vehicle_low_clip', { output: 'vehicle_lamp_low', warm: false }, 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', 'vehicle_low_clip_l0', 'vehicle_low_add_l0', 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};
const ENV = 'env.root', PROPS = 'hangar.props', VEHICLE = 'hangar.designGroup', STAND = 'hangar.stand', LATE = ['hangar_floor_refl', 'hangar_shaft', 'hangar_dust']; // (LATE: kern/shed.h Room::asks)
const REFLECTED = BITS.ground; // (what the floor's mirrored view sees: the hangar has no ground, so its stats bit is free there)

registerLayer({
  id: ENV, views: ['hangar'], order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    const H = ctx.hangar; if (!H) throw new Error('no hangar'); const E = H.env, M = await matsOf(ctx, OUTPUTS[ENV].filter((o) => !o.tiers)); ctx.kit = kitFor(ctx).acquire(); const R = (ctx.room = new RoomK(ctx, M)), F = (ctx.floor = {}); E.root.updateMatrixWorld(true);
    R.make(() => { for (const o of E.root.children) if (o.isMesh && o !== E.shafts && o !== E.dust && o !== E.props) R.add(o, o === E.floor ? FLOOR : o === E.sky ? SKY : o.material === E.hillsMat ? HILLS : BATCH); });
    /* (a wall's picture has its relief laid in; the floor's tile is divided by its mean: the picture over it has its colour) */
    R.look = ({ o, kind }, C, a) => { const t = o.material.map || null; if (kind === FLOOR) { const m = meanOf(t); C[a] = m ? 1 / m[0] : 1; C[a + 1] = m ? 1 / m[1] : 1; C[a + 2] = m ? 1 / m[2] : 1; C[a + 3] = 1; } return t && kind === BATCH && o.material.normalMap ? reliefOf(t, o.material.normalMap) : t; };
    ctx.lamps = { key: E.key, sun: E.sun, dome: E.hemi }; ctx.again = () => { H.needsRender = true; }; ctx.was = [];
    ctx.f = { first() { R.sun(0, E.shafts, 'fade'); R.sun(1, E.dust, 'seed'); }, numbers() { R.lamps(ctx.lamps, ctx.on, H.scene.fog, H.sphere.center); R.hangar(E, F.tex, ctx.camera, H.renderer.domElement); } };
  },
  update(ctx, { camera }) {
    const H = ctx.hangar, E = H.env, fm = E.floorMat, W = ctx.was; let k = 0, moved = false; const is = (v) => { if (W[k] !== v) { W[k] = v; moved = true; } k++; };
    is(E.hour); is(E.loading); is(E.tier); is(E.texSet); is(fm.aoMap?.version); is(fm.lightMap?.version); is(E.floorU.tDecal.value); is(!!H.holding); if (!H.holding) { is(H.built); is(H.stand); is(H.design?.parts.length); } /* (the vehicle: its shadow on the floor, not while a part is held) */
    if (moved || !ctx.floor.tex) floorComposite(ctx.floor, E, H); ctx.camera = camera;
    const asks = ctx.room.frame([H.markers, H.selBox, H.ghost], ctx.f); if (asks) LATE.forEach((n, i) => { if (asks >> i & 1) ctx.room.want(n, ctx.again); });
  },
  dispose(ctx) { ctx.room?.end(); ctx.kit?.release(); },
});
registerLayer({
  id: PROPS, views: ['hangar'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { if (!ctx.hangar) throw new Error('no hangar'); ctx.M = await matsOf(ctx, OUTPUTS[PROPS]); ctx.kit = kitFor(ctx).acquire(); },
  update(ctx, { camera }) {
    const P = ctx.hangar.env.props || null; if (P !== ctx.of) { /* (they come after the building, and again at a higher tier) */ ctx.T?.end(); ctx.T = null; ctx.of = P; if (P) { ctx.T = new ThingsK(ctx, noWorld().E, FIXED, ctx.M); ctx.T.make((T) => { for (const o of P.children) if (o.isInstancedMesh) T.still(o, o.material.transparent ? 2 : 0); }); } }
    ctx.T?.frame(ctx.on, camera);
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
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

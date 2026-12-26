// The wind tunnel (#642 H1). Notes: notes/hangar.md ("The wind tunnel").
//     tunnel-set    the room, set up and drawn by C++ (kern/rooms.h, shed.h): the building and its desk, the rake, the ball and the arrows, the light everything else there reads,
//                   the smoke and the shocks (kern/flow.h; src/tunnelFlow.js)
//     tunnel.model  the vehicle on its sting (vehicleShow.js), each mesh by itself
//     tunnel.crew   (people.js) its crew
import { registerLayer, ORDER, BITS } from '../layers.js';
import { core } from '../mode.js';
import { drawn } from '../stageK.js';
import { PICTURE, Shown, vehicleMats } from './vehicleShow.js';
import { rooms } from '../../rooms.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other). The
   tunnel opens from the hangar with no loading screen: the hangar's warm-up warms the tunnel's outputs too (layers.js) */
export const OUTPUTS = {
  'tunnel-set': ['hangar_low', 'hangar_low_blend', 'hangar_flat_low', 'tunnel_flow_low', 'tunnel_cone_low'],
  'tunnel.model': ['vehicle_low', 'vehicle_low_blend', { output: 'vehicle_low_a', warm: false }, 'vehicle_low_clip', { output: 'vehicle_lamp_low', warm: false }, 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', 'vehicle_low_clip_l0', 'vehicle_low_add_l0', 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};
const SET = 'tunnel-set', MODEL = 'tunnel.model';

drawn(SET, {
  views: ['tunnel'], order: ORDER.world, bits: BITS.world, still: (ctx, C) => C.flow === ctx.tunnel.flow, made: (ctx, C) => { C.flow = ctx.tunnel.flow; },
  of(ctx) { const T = ctx.tunnel; return T?.flow?.p ? { E: rooms(T.K.E), a: [T.flow.p] } : null; },
  feed(ctx, v) { const T = ctx.tunnel; v[0] = core.renderer?.toneMappingExposure ?? 1; v[1] = T.flow.p; v[2] = T.K.movers; return ctx.on; },
});
registerLayer({
  id: MODEL, views: ['tunnel'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { if (!ctx.tunnel?.ac) throw new Error('no tunnel'); ctx.veh = new Shown(ctx, await vehicleMats(ctx), { room: PICTURE }); },
  update(ctx, { camera }) { const B = ctx.tunnel.ac.built; ctx.veh.is(B?.V ? B : null, () => ({ built: B })); ctx.veh.frame(ctx.on, camera); },
  dispose(ctx) { ctx.veh?.end(); },
});

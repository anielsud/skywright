// Air and water traffic (#642 P8b), drawn by C++ (kern/things.h, src/thingsK.js): the birds, the boats, the plane in the circuit and the town helicopter (tools/traffic/rigs.mjs
// stores what they look like, kern/rigs.h opens it; kern/traffic.h and kern/movers.h move them and write what is drawn of them). Notes: src/gfx/layers/notes/airport-area.md.
//   traffic.birds    one shape drawn many times
//   traffic.boats    one mesh of the boats' stretches of geometry, posed by a table (a matrix a boat), sent when one moved; the sails a shape drawn many times
//   traffic.pattern, a rig each (kern/movers.h): the near form's merged meshes and what spins on them, the far form's stand-in; the lamps
//   traffic.heli
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { NAV_U, lampLight } from '../../navLights.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'traffic.birds': ['inst_std_low'],
  'traffic.boats': ['inst_std_low', 'vehicle_low_l0', 'vehicle_lean_skin_r'],
  'traffic.pattern': ['inst_std_low', 'inst_std_low_blend', { output: 'inst_std_low_mask', warm: false }, 'building_low_ddn', 'vehicle_lamp_low', 'vehicle_low_a', 'vehicle_low_blend_l0', { output: 'vehicle_low_blend', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'traffic.heli': ['inst_std_low', 'inst_std_low_blend', { output: 'inst_std_low_mask', warm: false }, 'building_low_ddn', 'vehicle_lamp_low', 'vehicle_low_a', 'vehicle_low_blend_l0', { output: 'vehicle_low_blend', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
};

export const BIRDS = 'traffic.birds', BOATS = 'traffic.boats', PATTERN = 'traffic.pattern', HELI = 'traffic.heli';
// (all of them a flight's: each has its own traffic)
const hidden = (W, T) => W.high && (W.highHideExtra || []).includes(T.group); // (from high up none of it is drawn: World.highHide)
drawn(BIRDS, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx) => !!ctx.flight.traffic, from: (ctx) => { const T = ctx.flight.traffic, K = T?.vehicles.K; return K?.S ? { E: K.E, p: K.S } : null; }, a: (ctx) => [ctx.from.p, ctx.flight.traffic.flocks[0].seagull ? 1 : 0],
  feed(ctx, v) { v[4] = ctx.from.p; }, on: (ctx) => ctx.on && !hidden(ctx.world, ctx.flight.traffic) }), life: 'flight' });
// all the boats one drawing, a row of the table each; none on a map without water
drawn(BOATS, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx) => !!ctx.flight.traffic?.movers.nB, from: (ctx) => { const M = ctx.flight.traffic?.movers; return M?.p ? { E: M.E, p: M.p } : null; }, a: (ctx) => [ctx.from.p], feed(ctx, v) { v[4] = ctx.from.p; }, on: (ctx) => ctx.on && !hidden(ctx.world, ctx.flight.traffic) }), life: 'flight' });

// the plane and the helicopter: a rig each (kern/rigs.h): its pieces near, or far, where the module has them; its lamps, as lit as they are there
const rig = (id, of) => drawn(id, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx) => !!of(ctx.flight.traffic || {})?.nav, from: (ctx) => { const T = ctx.flight.traffic, M = T?.movers; return M?.p && of(T) ? { E: M.E, p: M.p } : null; }, a: (ctx) => [ctx.from.p],
  feed(ctx, v) { const U = NAV_U; lampLight(ctx.scene); v[4] = ctx.from.p; v[5] = of(ctx.flight.traffic).nav.litAt; v[6] = U.time.value; v[7] = U.night.value; v[8] = U.vpH.value; v[9] = U.pr.value; v[10] = U.fogK.value; }, on: (ctx) => ctx.on && !hidden(ctx.world, ctx.flight.traffic) }), life: 'flight' });
rig(PATTERN, (T) => T.pattern);
rig(HELI, (T) => T.heli);

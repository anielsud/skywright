// The rest of the airport (#642 P8b): the terminal area and its far form, the parked planes, the radar, the beacon, the windsock, the signs and the name board and the perimeter fence (the landside road:
// airport.road, roads.js). Notes: src/gfx/layers/notes/airport-area.md. All set up and drawn by C++ from the World's airport (kern/airside.h):
//     world.airportLOD  what stands, near and far, and the parked planes' far stand-ins (building_low_ddn); which form is drawn: kern/airfield.h
//     world.radar, world.beacon, world.sock (with its pole): turned, lit and blown there
//     world.airfield.signs, airport.nameBoard   the airfield's and the terminal's signs, and the name board; lit with the windows at night
//     airport.fence     the perimeter fence (alpha test, both sides)
//     world.parked      the parked planes themselves (kern/standing.h, stored finished: tools/traffic/stands.mjs): vehicle materials (liveries, relief, cabin), per material one mesh and a drawable a
//                       program (kern/build/coats.h), posed by one table (a matrix a plane, written once: they never move), a plane a piece of it
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { trafficModelsNow } from '../../trafficModels.js';
import { airside } from './airport.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.airportLOD': ['building_low_ddn'],
  'world.parked': ['vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', { output: 'vehicle_low', warm: false }, { output: 'vehicle_low_blend', warm: false }, { output: 'vehicle_low_add_l0', warm: false }, 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'world.radar': ['building_low_ddn'],
  'world.beacon': ['inst_std_low'],
  'world.sock': ['inst_std_low', 'vehicle_lean_skin_r'],
  'world.airfield.signs': ['inst_std_low'],
  'airport.nameBoard': ['inst_std_low'],
  'airport.fence': ['inst_std_low_mask'],
};

export const LOD = 'world.airportLOD', PLANES = 'world.parked', RADAR = 'world.radar', BEACON = 'world.beacon', SOCK = 'world.sock', SIGNS = 'world.airfield.signs', BOARD = 'airport.nameBoard', FENCE = 'airport.fence';
airside(LOD);

// the area's middle, how far off only its big faces are (kern/airside.h make)
export const FORMS = { area: (W) => ({ centre: { x: 270, y: W.loc.rwyH + 10, z: 0 }, dist: 2500 }) };
// what stands there that is a vehicle's likeness (kern/standing.h): made once their file is in. of(W): what of the World's they stand by; there: whether there is one
export const standing = (id, there, of, group = (W) => W.group) => drawn(id, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx, W) => there(W), from: (ctx, W) => (trafficModelsNow() ? of(W) : null), a: (ctx) => [ctx.from.p],
  feed(ctx, v, W) { const a = W.windBase, b = W.gust; v[0] = W.t; v[1] = a.x + b.x; v[2] = a.y + b.y; v[3] = a.z + b.z; }, on: (ctx) => ctx.on && shown(group(ctx.world)) }) });
standing(PLANES, (W) => !!W.air, (W) => W.air);

for (const id of [RADAR, BEACON, SOCK, SIGNS, BOARD, FENCE]) airside(id);

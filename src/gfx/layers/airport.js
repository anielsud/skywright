// The airfield's paint and lights (#642 P8), set up and drawn by C++ from what the World's module keeps of its airport (kern/airside.h, setup.h). Notes: src/gfx/layers/notes/traffic-airports.md.
//
//   airport.ground   the paved surfaces with their markings: the runways with their numbers and bars, the taxiway, the connectors with hold-short bars, the links between the runways, the apron with its
//                    stands and the night's pools of light, the shoulders and the blast pads: decals, polygon offset (-1, -6 / -4)
//   airport.lights   the airfield's point lights: runway, taxiway and approach lights, the apron's floodlights
//   world.papi, world.rabbit   the PAPI by the glide path you are on and the flashes running in along the approach lights: a run of their points is drawn (kern/airfield.h); their colours never change
// The rest of the airport: airportArea.js.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'airport.ground': ['inst_std_low'],
  'airport.lights': ['lamp_pts_low'],
  'world.papi': ['lamp_pts_low'],
  'world.rabbit': ['lamp_pts_low'],
};

export const GROUND = 'airport.ground', LIGHTS = 'airport.lights', PAPI = 'world.papi', RABBIT = 'world.rabbit';
// a piece of the airport: its clock and the wind (kern/show.h D_AIRSIDE)
export const airside = (id, order = ORDER.world) => drawn(id, { order, bits: BITS.world, ...onSoil({ there: (ctx, W) => !!W.air, from: (ctx, W) => W.air, a: (ctx, W) => [W.air.p],
  feed(ctx, v, W) { const a = W.windBase, b = W.gust; v[0] = W.t; v[1] = a.x + b.x; v[2] = a.y + b.y; v[3] = a.z + b.z; }, on: (ctx) => ctx.on && shown(ctx.world.group) }) });
airside(GROUND); for (const id of [LIGHTS, PAPI, RABBIT]) airside(id, ORDER.transparent);

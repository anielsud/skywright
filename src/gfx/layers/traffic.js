// Road traffic (#642 P8), set up and drawn by C++ (kern/roam.h, things.h): the cars, the trucks, the airport's ground vehicles and the parked cars (kern/motors.h), their contact shadows (the blobs)
// and their head and tail lights, and the traffic signals. Notes: src/gfx/layers/notes/traffic-airports.md.
//     traffic.cars     one mesh (every level of detail and wheel of every model, end to end), one instanced drawable a
//                      shape; its records are written by the traffic's own module (kern/traffic.h draw) once the camera is known: a car
//                      out of view is left out, a shape whose records are as they were is not sent again. The contact shadows: one more
//                      shape. The lights: one points mesh, those lit now its first, sent when one has moved.
//     traffic.trains   New York's (kern/trains.h): its cars' shapes and pictures from tools/models/trains, a shape a kind of car, near, middling, far and its lamps, a record a car: written like the cars', as they are drawn
//     traffic.signals  the poles, arms, heads and lamps: one instanced drawable each (kern/movers.h Lights), sent when they change
import { ORDER, BITS } from '../layers.js';
import { shown } from '../../place.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'traffic.cars': ['inst_std_low_mask', 'inst_std_low_blend', 'lamp_pts_low'],
  'traffic.signals': ['inst_std_low'],
  'traffic.trains': ['inst_std_low_train', 'inst_std_low'],
};

export const CARS = 'traffic.cars', SIGNALS = 'traffic.signals', TRAINS = 'traffic.trains';
// a layer of the street's: of(V): the struct it draws, and whose module has it
const street = (id, of) => drawn(id, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx) => !!ctx.flight.traffic?.vehicles, from: (ctx) => { const V = ctx.flight.traffic?.vehicles; return V ? of(V) : null; },
  a: (ctx) => [ctx.from.p], feed(ctx, v) { v[4] = ctx.from.p; }, on: (ctx) => ctx.on && shown(ctx.flight.traffic.vehicles.group) && !ctx.world.high }), life: 'flight' }); /* (each flight's traffic is its own) */
street(CARS, ({ K }) => (K.drawn && K.S ? { E: K.E, p: K.S } : null)); // (once the models are in)
street(SIGNALS, ({ signals: S }) => (S.p ? S : null));
street(TRAINS, ({ K }) => (K.S && K.E.trTrains(K.S) ? { E: K.E, p: K.S } : null));

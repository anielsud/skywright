// Road traffic (#642 P8), drawn by C++ (kern/things.h, src/thingsK.js): the cars, the trucks, the airport's ground vehicles and the parked cars
// (src/vehicles.js), their contact shadows (the blobs) and their head and tail lights, and the traffic
// signals (src/signals.js). Notes: src/gfx/layers/notes/traffic-airports.md.
//     traffic.cars     one mesh (every level of detail and wheel of every model, end to end), one instanced drawable a
//                      shape; its records are written by the traffic's own module (kern/traffic.h draw) once the camera is known: a car
//                      out of view is left out, a shape whose records are as they were is not sent again. The contact shadows: one more
//                      shape. The lights: one points mesh, those lit now its first, sent when one has moved.
//     traffic.signals  the poles, arms, heads and lamps: one instanced drawable each (kern/movers.h Lights), sent when they change
import { registerLayer, ORDER, BITS } from '../layers.js';
import { kitFor } from './groundKit.js';
import { shown } from '../../place.js';
import { ThingsK, matsOf, reachOf, inFlight, STD, MASK, BLEND, CARS as DRIVES, SIGNALS as CHANGES } from '../../thingsK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'traffic.cars': ['inst_std_low_mask', 'inst_std_low_blend', 'lamp_pts_low'],
  'traffic.signals': ['inst_std_low'],
};

export const CARS = 'traffic.cars', SIGNALS = 'traffic.signals';
// a layer of the street's: of(V): what it is of (trafficK.js, moversK.js: E, its module; its struct in there), made(T, V): its things
const street = (id, what, of, made) => registerLayer({
  id, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { if (!ctx.flight?.traffic?.vehicles) throw new Error('no traffic'); ctx.kit = kitFor(ctx).acquire(); ctx.M = await matsOf(ctx, OUTPUTS[id]); },
  update(ctx, { camera }) {
    const F = ctx.flight, V = F.traffic?.vehicles, [K, at] = (V && of(V)) || [], T = inFlight(ctx, F.world, K, at, () => { const N = new ThingsK(ctx, K.E, what, ctx.M, { world: K.W }); N.make(() => made(N, V)); return N; }); T?.frame(ctx.on && shown(V.group) && !F.world.high, camera, { of: at });
  },
  dispose(ctx) { ctx.T?.end(); ctx.kit?.release(); },
});
// (once the models are in; the lights' list as long as it can be)
street(CARS, DRIVES, (V) => V.shapes && [V.K, V.K.S], (T, V) => {
  T.shapes(V.shapes, MASK, V.paint, { paint: true, instColor: true }); T.many(V.blob.geometry, BLEND, V.blob.material, 4);
  const n = V.cars.length * 4; T.points({ material: V.lamps }, null, { pos: new Float32Array(n * 3), col: new Float32Array(n * 3) });
});
street(SIGNALS, CHANGES, (V) => V.signals?.K && [V.signals.K, V.signals.K.p], (T, V) => { for (const { geometry: g, material, lit } of V.signals.parts) T.many(g, STD, material, reachOf(g), { instColor: lit }); });

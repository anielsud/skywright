// airport.road: the airport's landside road (kern/airport.h road, airside.h road), one ribbon of tarmac with its markings (roadSurface.js), lit per vertex (light_vertex.glsl),
// the markings per pixel. The places' own roads are their squares' (squares.js). Notes: src/gfx/layers/notes/world-rest.md.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'airport.road': [{ output: 'street_low_tarmac_vl', needs: ['unlit'] }, { output: 'street_low_tarmac_vl_lamp', needs: ['lamps'] }],
};

drawn('airport.road', { order: ORDER.ground, bits: BITS.world | BITS.ground, ...onSoil({ there: (ctx, W) => !!W.air && !!W.gate, from: (ctx, W) => W.air, a: (ctx, W) => [W.air.p], on: (ctx) => ctx.on && shown(ctx.world.group) }) });

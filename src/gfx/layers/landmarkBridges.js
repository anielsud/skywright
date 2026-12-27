// New York's landmark bridges and the Statue of Liberty's pedestal, beside the road network's decks and piers (roadStructures.js), set up and drawn by C++ (kern/stood.h bridges, things.h).
// Notes: src/gfx/layers/notes/road-structures.md.
//   world.towns.bridges  a mesh a bridge in the city's vertex layout but for finer normals -> building_low_ddn; Medium up its detail levels by distance as draw ranges. Low: every bridge's
//                        suspenders, 1-px lines -> struct_low_line; above it the cables, suspenders and stays, rods with a colour and a radius per vertex -> struct_low_cable: each widened in the
//                        vertex stage to at least 0.7 px from its axis, blended with the alpha of what it really covers, front faces only, no depth write
//   world.towns.bridgeLights  Ultra's necklace, lamp and tower lights -> lamp_pts_low, as the airfield's, lit with them
// What they are made of is the World's to say (kern/cityShown.h).
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil, ofPlace } from '../../soilK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.towns.bridges': ['building_low_ddn', 'struct_low_line', { output: 'struct_low_cable', maps: ['nyc'], tiers: ['medium', 'high', 'ultra'] }],
  'world.towns.bridgeLights': [{ output: 'lamp_pts_low', maps: ['nyc'], tiers: ['ultra'] }],
};
export const ID = 'world.towns.bridges', LIGHTS_ID = 'world.towns.bridgeLights';
const of = (W) => W.towns?.landmarks?.bridges, on = (ctx) => ctx.on && ctx.world.towns.group.visible !== false;
drawn(ID, { order: ORDER.world, bits: BITS.world, ...onSoil({ on, a: ofPlace, there(ctx, W) { if (!W.towns?.landmarks || !W.towns.group) throw new Error('no landmarks'); return !!of(W); } }) });
drawn(LIGHTS_ID, { order: ORDER.transparent, bits: BITS.world, ...onSoil({ on, a: ofPlace, there: (ctx, W) => !!of(W) }) });

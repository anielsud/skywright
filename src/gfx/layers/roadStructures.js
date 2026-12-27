// The road network's structures: what world.roadGroup's tiles (src/roadsK.js, kern/roadTiles.h) have beside the road ribbons, set up and drawn by C++ (kern/stood.h, things.h).
// Notes: src/gfx/layers/notes/road-structures.md.
//
//   world.roadGroup.structures  per road tile (2.5 km squares in New York, built nearest first as the camera comes near, a few ms a frame):
//     bridges   the decks, parapets, girders and railings (by tier), pier caps, piers and abutments, one mesh a tile -> struct_low (lit, toned and fogged per vertex: no texture read)
//     tunnels   the tubes' walls, vault, walkways, mouth plates and the portals' headwalls -> struct_low; the light strip along each crown -> struct_low_unlit
//     lamps     the posts -> struct_low_inst, one shared mesh and a 1-texel record a post; the heads' glow at night (additive points) -> lamp_pts_low
// Here: which tiles they are, and whether the group shows (hidden high up).
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { STRUCTURES } from '../../roadsK.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.roadGroup.structures': [{ output: 'struct_low', maps: ['canyon', 'lauterbrunnen', 'nyc'] }, { output: 'struct_low_inst', maps: ['canyon', 'lauterbrunnen', 'nyc'] }, { output: 'struct_low_unlit', maps: ['canyon', 'lauterbrunnen', 'nyc'] }, { output: 'lamp_pts_low', maps: ['canyon', 'lauterbrunnen', 'nyc'] }],
};
export const ID = 'world.roadGroup.structures';

drawn(ID, { order: ORDER.world, bits: BITS.world, ...onSoil({
  there(ctx, W) { if (W.aside) return false; if (!W.roadGroup?.userData.structs) throw new Error('no road group structures'); return true; }, a: (ctx, W) => [W.loc.roads?.chunk || 2000],
  made(ctx, C, W) { const U = (ctx.R = W.roadGroup.userData); C.line.done = (out) => { if (out[1]) U.took(STRUCTURES); }; }, feed(ctx, v) { v[4] = ctx.R.p; }, on: (ctx) => ctx.on && shown(ctx.world.roadGroup) }) });

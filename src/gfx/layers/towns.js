// The towns outside a city, their railways and the canyon's river, set up and drawn by C++ (kern/townFrames.h). Notes: src/gfx/layers/notes/towns.md.
//   world.towns.chunks  the houses of a place with no city, their piers, porches, balconies, steeples (kern/homes.h, written by kern/village.h a 1 km chunk at a time)
//   world.towns.rails   the railways, ballast and steel per 2 km square (kern/tracks.h)
//   world.towns.river   the river above the World's water, a ribbon, its ripples painted there
// Here: whose they are (realBuildings.js), and whether they show.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil, kept, lists } from '../../soilK.js';
import { floatsOf } from '../../threeFast.js';
import { NEAR_FIRST } from './buildings.js';

export const ID = 'world.towns.chunks', RAILS = 'world.towns.rails', RIVER = 'world.towns.river';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data */
export const OUTPUTS = {
  'world.towns.chunks': [{ output: 'facade_lean', tiers: ['low'] }, { output: 'facade_lean_cut', tiers: ['low'] }, 'building_low_dd', { output: 'facade_lean_m', tiers: ['medium'] }, { output: 'facade_lean_r', tiers: ['high', 'ultra'] }, { output: 'facade_lean_cut_m', tiers: ['medium'] }, { output: 'facade_lean_cut_r', tiers: ['high', 'ultra'] }],
  'world.towns.rails': ['struct_low'],
  'world.towns.river': [{ output: 'river_low', maps: ['canyon'] }],
};
const on = (ctx) => { const W = ctx.world; return ctx.on && W.towns.group.visible !== false && W.group?.visible !== false && !W.high; }; /* (World.highHide: not drawn from high up) */
drawn(ID, { order: ORDER.world, bits: BITS.world | BITS.city, streams: true, ...onSoil({ ...kept((W) => (W.towns?.city ? null : W.towns?.grid?.homes)), feed(ctx, v, W) { v[0] = on(ctx) ? 1 : 0; v[1] = NEAR_FIRST.on ? 0 : 2; v[2] = W.towns.view; }, on: () => true }) });
drawn(RAILS, { order: ORDER.world, bits: BITS.world, streams: true, ...onSoil({ ...kept((W) => W.towns?.rails), feed(ctx, v) { v[0] = on(ctx) ? 1 : 0; }, on: () => true }) });
drawn(RIVER, { order: ORDER.world, bits: BITS.world, ...onSoil({ there: (ctx, W) => !!W.towns?.river?.geometry, on: (ctx) => on(ctx) && ctx.world.towns.river.visible !== false,
  a(ctx, W, E) { const g = W.towns.river.geometry, A = g.attributes; g.boundingBox || g.computeBoundingBox(); const { min, max } = g.boundingBox, n = A.position.count; return [lists(E, [{ n, pos: floatsOf(A.position, 3), nor: floatsOf(A.normal, 3), uv: floatsOf(A.uv, 2), ix: n > 65535 ? Uint32Array.from(g.index.array) : Uint16Array.from(g.index.array), box: Float32Array.of(...min, ...max) }])[1], W.loc.river?.color ?? 0x3a5a50]; } }) });

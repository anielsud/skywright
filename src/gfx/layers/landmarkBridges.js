// New York's landmark bridges and the Statue of Liberty's pedestal, beside the road network's decks and piers (roadStructures.js), set up and drawn by C++ (kern/stood.h bridges, things.h).
// Notes: src/gfx/layers/notes/road-structures.md.
//   world.towns.bridges  a mesh a bridge in the city's vertex layout but for finer normals -> building_low_ddn; Medium up its detail levels by distance as draw ranges. Low: every bridge's
//                        suspenders, 1-px lines -> struct_low_line; above it the cables, suspenders and stays, rods with a colour and a radius per vertex -> struct_low_cable: each widened in the
//                        vertex stage to at least 0.7 px from its axis, blended with the alpha of what it really covers, front faces only, no depth write
//   world.towns.bridgeLights  Ultra's necklace, lamp and tower lights -> lamp_pts_low, as the airfield's, lit with them
// Here: the models (src/bridges.js), each list as it lies in the file.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil, lists } from '../../soilK.js';
import { putIn } from '../../kernMod.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.towns.bridges': ['building_low_ddn', 'struct_low_line', { output: 'struct_low_cable', maps: ['nyc'], tiers: ['medium', 'high', 'ultra'] }],
  'world.towns.bridgeLights': [{ output: 'lamp_pts_low', maps: ['nyc'], tiers: ['ultra'] }],
};
export const ID = 'world.towns.bridges', LIGHTS_ID = 'world.towns.bridgeLights';
const put = (E, A) => putIn(E, A, E.aalloc), of = (W) => W.towns?.landmarks?.bridges, on = (ctx) => ctx.on && ctx.world.towns.group.visible !== false;
// a tower's or a girder's (kern/stood.h Arch): its levels as things.h Span has them
function arch(E, B) {
  const wide = B.box.map((v, i) => v + (i < 3 ? -1 : 1)), span = new ArrayBuffer(88); new Int32Array(span, 0, 8).set([0, B.levels, 0, ...B.counts]); if (B.levels > 1) new Float64Array(span, 32, 7).set([...B.line[0], ...B.line[1], B.halfW]);
  return [B.vertices, put(E, Uint32Array.from(B.buffers, (b) => put(E, b))), put(E, Float32Array.from(B.local)), put(E, B.transform), put(E, Float32Array.from(wide)), put(E, new Float64Array(span))];
}
drawn(ID, { order: ORDER.world, bits: BITS.world, ...onSoil({ on, there(ctx, W) { if (!W.towns?.landmarks || !W.towns.group) throw new Error('no landmarks'); return !!of(W); },
  a: (ctx, W, E) => { const F = of(W), l = F.lines(), A = F.items.flatMap((it) => arch(E, F.mesh(it))); return [F.items.length, put(E, Float64Array.from(A)), F.reach.length, put(E, Float64Array.from(F.reach.flat())), ...lists(E, F.cables().map((c) => ({ n: c.vertices, pos: c.pos, nor: c.nor, col: c.col, ix: c.indices }))), l ? lists(E, [{ n: l.pos.length / 3, pos: l.pos }])[1] : 0]; } }) });
drawn(LIGHTS_ID, { order: ORDER.transparent, bits: BITS.world, ...onSoil({ on, there: (ctx, W) => !!of(W)?.lights(), a: (ctx, W, E) => { const L = of(W).lights(); return [L.pos.length / 3, put(E, L.pos), put(E, L.col)]; } }) });

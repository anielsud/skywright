// The road network's ribbons in New mode (#642 world rest): world.roadGroup's tiles (src/roadsK.js,
// kern/roadTiles.h) beside the structures (roadStructures.js): the roads outside the baked layout's chunks (at New York Low the few
// the layout's ground map does not cover; on the islands, the canyon and in Lauterbrunnen most of the place's roads).
// Notes: src/gfx/layers/notes/roads.md.
//
//   world.roadGroup.ribbons   per road tile (kern/roadTiles.h, built nearest first as the camera nears: Classic's own
//                             streaming; the tile's meshes merged per material):
//     tarmac    the carriageway with its markings (roadSurface.js tarmacMaterial, `tarmac4-<region>-lean|layout3`), also
//               the junction boxes and an alley's (surface 0) way    -> street_low_tarmac_vl (day), _vl_lamp (night)
//     deck      the decks' and tubes' carriageway on a place with a layout (the same tarmac, rLay 1) -> the same outputs
//     shoulder  the gravel shoulders (shoulderMaterial)                                         -> street_low_shoulder_vl
//     walk      a city's pavements with their kerbs after them in the index (sidewalkMaterial: the kerbs drawn
//               only within KERB_D, the pavements within WALK_D) -> street_low_walk_lean_cut (day), _lamp_cut (night)
//     path      the ways off the street network and the plazas (pathMaterial: paving, gravel)  -> path_low_vl
// Every output lights per vertex (light_vertex.glsl) and keeps Classic's layout cut (layout.clip: inside a baked chunk the
// layout draws the road): one texel fetch where the layout window is, none outside it. The patterns (markings, slabs,
// pavers, gravel) stay per pixel, as Classic's lean programs have them.
// Drawn by C++ (kern/land.h, kern/scene.h): what a ribbon wears (the lamps on or off), its parameters, what is shown, how far
// off (from its own box: a tile's ribbons within D, its pavements within WALK_D, their kerbs within KERB_D). Here: a tile
// built, or its ribbons meshed again (what the layout covered, once the camera has left), handed over as the
// block the job gave, and the group hidden (high up).
// The embankment skirts off a city (`skirt`: the terrain patch's material, where the baked grid is too coarse; 21k
// triangles at Lauterbrunnen) -> terrain_low_layout's lean outputs, per mesh by its box as the patch's own.
// Also here: airport.road (below), the airport's landside road. Not here: the rail line (no place has one today).
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { RIBBONS } from '../../roadsK.js';
import { putIn } from '../../kernMod.js';
import { floatsOf } from '../../threeFast.js';
import { shown } from '../../place.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.roadGroup.ribbons': [{ output: 'street_low_tarmac_vl', needs: ['unlit'] }, { output: 'street_low_tarmac_vl_lamp', needs: ['lamps'] }, { output: 'street_low_walk_lean_cut', needs: ['city', 'unlit'] }, { output: 'street_low_walk_lean_lamp_cut', needs: ['city', 'lamps'] }, 'street_low_shoulder_vl', 'path_low_vl', { output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean_m', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean_s', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean_f', needs: ['!city', 'rock'] }],
  'airport.road': [{ output: 'street_low_tarmac_vl', needs: ['unlit'] }, { output: 'street_low_tarmac_vl_lamp', needs: ['lamps'] }],
};

export const ID = 'world.roadGroup.ribbons';
const LAY = { order: ORDER.ground, bits: BITS.world | BITS.ground };
drawn(ID, { ...LAY, ...onSoil({
  there(ctx, W) { if (!W.roadGroup?.userData.structs) throw new Error('no road group'); return true; }, a: (ctx, W) => [W.loc.roads?.chunk || 2000],
  made(ctx, C, W) { const U = (ctx.R = W.roadGroup.userData); ctx.tiles = new Set(); C.line.done = (out) => { if (!out[0]) return; for (const q of U.fresh(RIBBONS)) ctx.tiles.add(q.tile); U.took(RIBBONS); }; },
  feed(ctx, v) { v[0] = ctx.R.p; }, on: (ctx) => ctx.on && ctx.world.roadGroup.visible !== false }) });

// what's drawn, for tools
export function ribbonStats(layers) { const c = layers?.live?.get(ID)?.ctx; return c?.tiles && c.pen ? { tiles: c.tiles.size, meshes: c.pen.meshes, draws: c.pen.drawables } : null; }

// airport.road: the airport's landside road (kern/airport.h, airportGround.js 'landside road'), one ribbon of the same tarmac, not clipped by the layout
const SLOTS = ['position', 'normal', 'uv', 'rinfo', 'rjunc'], road = (W) => W.airportGround?.meshes.find((m) => m.name === 'landside road'); // (kern/land.h ribbon)
drawn('airport.road', { ...LAY, ...onSoil({ there: (ctx, W) => !!road(W)?.geometry, on: (ctx) => ctx.on && shown(road(ctx.world)),
  a(ctx, W, E) {
    const o = road(W), g = o.geometry, n = g.attributes.position.count, ix = g.index?.array || Uint32Array.from({ length: n }, (_, i) => i), wide = n > 65535, put = (A) => putIn(E, A, E.aalloc); if (!g.boundingBox) g.computeBoundingBox(); const { min, max } = g.boundingBox; o.updateMatrixWorld();
    return [n, ...SLOTS.map((k) => { const a = g.attributes[k]; return a ? put(floatsOf(a)) : 0; }), put((wide ? Uint32Array : Uint16Array).from(ix)), ix.length, +wide, put(Float32Array.of(min.x, min.y, min.z, max.x, max.y, max.z)), put(Float32Array.from(o.matrixWorld.elements))];
  } }) });

// The baked layout's layer (#642 P3): world.layout.group, the streets and ground of the baked layout (src/layout/runtime.js),
// drawn by C++ (kern/land.h: what is worn, shown, held and let go; kern/streets.h: the meshes) with the lean outputs (the
// game's programs they replace in brackets):
//   the ground, cliff chunks (layoutGround)           terrain_low_rot_lean* (per mesh and place)
//     in a city at Ultra (#642 ultra ground)          terrain_low_rot_pave* (quality.js GROUND_LOOK.pave; the pavings: tex/lots_d.webp, kern/stage.h)
//   alleys, gravel, pavers (layoutRoad|false|groundFade) road_low_vl, road_low_vl_fade on a fading chunk's steps
//   ballast (layoutRoad|false)                        road_low_vl
//   the carriageway and its markings                  road_low_marks_vlp_vl, road_low_marks_vl (layoutRoad|true|groundFade:
//                                                     two drawables a mesh, streets.h)
//   pavements and kerbs (sidewalk3-lean|groundFade)   street_low_walk_lean (day), _lean_lamp (night), _lean_fade (fading)
//   gravel tracks (path3-<region>-lean|groundFade)    path_low_fade
//   the skirts (terrain3-detail-real-lean)            terrain_low_lean* (both sides)
// Build side: the workers mesh each chunk and work out what it is drawn with (layout/layoutWork.js, draw.js), the
// carriageway's markings as a record id per vertex and a record table (layout/roadRecords.js), long triangles cut and all in
// the order of the ground's squares (layout/gpuParts.js): one block of bytes a level, which lies in the game's module. Which chunks are drawn at which level, what is laid together, the
// skirts, a first drawing held till all of it is in: kern/chunks.h (layout/chunksK.js), which this layer draws for; what the streets wear: kern/scene.h.
// Not here (drawn by their own layers): the layout's water (water.js), retaining walls, railways and
// tunnel portals (layoutStructures.js).
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.layout.group': [{ output: 'terrain_low_rot_lean', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_m', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_s', needs: ['!rock'] }, { output: 'terrain_low_rot_lean_f', needs: ['rock'] }, { output: 'terrain_low_rot_pave', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_rot_pave_m', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_rot_pave_s', needs: ['city', '!rock'], tiers: ['medium', 'high', 'ultra'] }, { output: 'terrain_low_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_lean', needs: ['!rock'] }, { output: 'terrain_low_lean_m', needs: ['!rock'] }, { output: 'terrain_low_lean_s', needs: ['!rock'] }, { output: 'terrain_low_lean_f', needs: ['rock'] }, 'path_low_fade', 'road_low_marks_vl', 'road_low_marks_vlp_vl', 'road_low_vl', 'road_low_vl_fade', { output: 'street_low_walk_lean', needs: ['unlit'] }, 'street_low_walk_lean_fade', { output: 'street_low_walk_lean_lamp', needs: ['lamps'] }],
};

const FINE_SET = 0, BLOCK_SET = 1; // (kern/land.h: a chunk drawn fine, a block of far ones)
drawn('world.layout.group', { order: ORDER.ground, bits: BITS.world | BITS.ground, ...onSoil({ there: (ctx, W) => !!W.layout?.mats, a: (ctx, W) => [W.layout.ck.p],
  made(ctx, C, W) { W.layout.ck.meet(C, () => !!ctx.flight && !ctx.flight.warm); /* (what's drawn, for tools) */ ctx.report = () => ({ fine: C.E.soilSets(C.p, FINE_SET), blocks: C.E.soilSets(C.p, BLOCK_SET), draws: C.pen.drawables, meshes: C.pen.meshes }); },
  over(ctx, C, W) { W.layout?.ck.leave(C); }, /* (what it held is drawn from now on, for the next flight's layer in the same World) */
  feed: (ctx, v, W) => (W.layout?.ck.p ? undefined : null) }) });

// The core terrain's layers (#642 P1): the World's core terrain (world.terrain), the patch round the camera (world.patch) and the close-up ground inside it (world.detail), set up and
// drawn in C++ (kern/scene.h, land.h) with terrain_low's lean outputs, a part at a time: the cheapest that has what its box and the place need.
//
// The core is made there from the World's heights (H: 4 or 8 squares a side), and there too what the layout's own ground covers of it is left out.
// The patch and the detail are worked out in C++ (kern/closeup.h, src/closeUpK.js: World.near) as the camera moves, and read from where they lie.
// The core and the patch take their normal from the baked map (terrain_low_layout); the detail from its own mesh, with no skipRect (terrain_low_detail).
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { putIn } from '../../kernMod.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'world.terrain': [{ output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_m', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_s', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_l', needs: ['city', 'lamps'] }, { output: 'terrain_low_layout_lean_s_l', needs: ['city', 'lamps'] }, { output: 'terrain_low_layout_lean_f', needs: ['rock'] }],
  'world.patch': [{ output: 'terrain_low_layout_lean_nc', needs: ['!city', '!rock'] }, { output: 'terrain_low_layout_lean', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_m', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_s', needs: ['!rock'] }, { output: 'terrain_low_layout_lean_l', needs: ['city', 'lamps'] }, { output: 'terrain_low_layout_lean_s_l', needs: ['city', 'lamps'] }, { output: 'terrain_low_layout_lean_f', needs: ['rock'] }],
  'world.detail': [{ output: 'terrain_low_detail_lean', needs: ['!rock'] }, { output: 'terrain_low_detail_lean_m', needs: ['!rock'] }, { output: 'terrain_low_detail_lean_s', needs: ['!rock'] }, { output: 'terrain_low_detail_lean_f', needs: ['rock'] }],
};

const LAY = { order: ORDER.ground, bits: BITS.world | BITS.ground };
drawn('world.terrain', { ...LAY, ...onSoil({ a: (ctx, W, E) => [W.H.buffer === E.memory.buffer ? W.H.byteOffset : putIn(E, W.H, E.aalloc), W.N, W.half, W.step], on: (ctx) => ctx.on && ctx.world.group.visible }) });
// (where the square is in the World's module: that may be made again)
const near = (W) => { W.near.open(); return W.near.p; };
for (const id of ['world.patch', 'world.detail']) drawn(id, { ...LAY, ...onSoil({ there: (ctx, W) => !!W.near, a: (ctx, W) => [near(W)], feed(ctx, v, W) { v[0] = near(W); } }) });

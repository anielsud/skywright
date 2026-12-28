// The new ground's squares (src/squares.js), set up and drawn in C++ (kern/scene.h, sheets.h: a near square is a mesh, one draw for all that is in it; the far ones are joined, 4 x 4 to a mesh; gfx/materials/squares_low.mat: how it looks).
// Which squares are drawn, near or far, is decided before (kern/squareStream.h, in the World's update), in the same frame the old ground there is cut away. The pictures and the light
// are the old ground's (the photograph, the land's cover, the tarmac's grain), with the lots' paving above Low; the old ground's height is asked for along their edge, for the bank between the two.
import { ORDER, BITS } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { nearPhoto, nearPhotoOver } from '../../nearPhoto.js';
export const OUTPUTS = { /* (squares_land: a place that is no city; squares_town: the land round a city) */
  'world.squares': [{ output: 'squares_low', maps: ['nyc'] }, { output: 'squares_pave', maps: ['nyc'], tiers: ['medium', 'high', 'ultra'] }, { output: 'squares_town', maps: ['nyc'], tiers: ['low'] }, { output: 'squares_town_pave', maps: ['nyc'], tiers: ['medium', 'high', 'ultra'] }, { output: 'squares_strip', maps: ['nyc', 'islands'] }, { output: 'squares_land', maps: ['islands'] }],
};
export const ID = 'world.squares';
drawn(ID, { order: ORDER.ground, bits: BITS.world | BITS.ground, ...onSoil({ there: (ctx, W) => !!W.squares && !!(W.layout?.mats || W.aside), over(ctx, C, W) { nearPhotoOver(W); }, feed(ctx, v, W, frame) { v[0] = ctx.soil.p; v[1] = ctx.stage.p; v[2] = W.squares.ledged ? 1 : 0; nearPhoto(ctx, v, W, frame?.camera); } }) });

// The new ground's squares (src/squares.js), set up and drawn in C++ (kern/scene.h, sheets.h: a near square is a mesh, one draw for all that is in it; the far ones are joined, 4 x 4 to a mesh; gfx/materials/squares_low.mat: how it looks).
// Which squares are drawn, near or far, is decided before (kern/squareStream.h, in the World's update), in the same frame the old ground there is cut away. The pictures and the light
// are the old ground's (the photograph, the land's cover, the tarmac's grain), with the lots' paving above Low; the old ground's height is asked for along their edge, for the bank between the two.
import { ORDER, BITS, registerFacts } from '../layers.js';
import { drawn } from '../stageK.js';
import { onSoil } from '../../soilK.js';
import { nearPhoto, nearPhotoOver } from '../../nearPhoto.js';
export const OUTPUTS = { /* (by whether the place has squares, never by its name: kern/setup.h takes() has the same rule. squares_land: a place that is no city; squares_town: the land round a city) */
  'world.squares': [{ output: 'squares_low', needs: ['squares', 'city'] }, { output: 'squares_pave', needs: ['city', '!rain'], tiers: ['medium', 'high', 'ultra'] }, { output: 'squares_pave_wet', needs: ['city', 'rain'], tiers: ['medium', 'high', 'ultra'] }, { output: 'squares_town', needs: ['squares', 'city'], tiers: ['low'] }, { output: 'squares_town_open', needs: ['squares', 'city'], tiers: ['low'] }, { output: 'squares_town_pave', needs: ['city', '!rain'], tiers: ['medium', 'high', 'ultra'] }, { output: 'squares_town_pave_open', needs: ['squares', 'city'], tiers: ['medium', 'high', 'ultra'] }, { output: 'squares_town_pave_wet', needs: ['city', 'rain'], tiers: ['medium', 'high', 'ultra'] }, { output: 'squares_strip', needs: ['squares'] }, { output: 'track_low', needs: ['squares', 'city'] }, { output: 'tube_low', needs: ['squares', 'city'] }, { output: 'squares_strip_wet', needs: ['city', 'rain'], tiers: ['medium', 'high', 'ultra'] }, { output: 'squares_land', needs: ['squares', '!city'] }, { output: 'squares_land_open', needs: ['squares', '!city'] }],
};
export const ID = 'world.squares';
registerFacts((g, add) => { if (g.flight?.world) add('squares', g.flight.world.squares); });
drawn(ID, { order: ORDER.ground, bits: BITS.world | BITS.ground, ...onSoil({ there: (ctx, W) => !!W.squares, over(ctx, C, W) { nearPhotoOver(W); }, feed(ctx, v, W, frame) { v[0] = ctx.soil.p; v[1] = ctx.stage.p; v[2] = W.squares.ledged ? 1 : 0; nearPhoto(ctx, v, W, frame?.camera); } }) });

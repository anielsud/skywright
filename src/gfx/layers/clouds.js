// The clouds, set up and drawn by C++ (kern/setup.h, skies.h): the cumulus puffs (Cumulus: the World's CloudField, kern/clouds.h, sorted there as the camera moves) and the two
// overcast decks (Decks). Where they are, their light and how solid they are: the World's weather (kern/weather.h).
// Among what is see-through: the decks 2 and 3 (6 and 7 seen from above: over the low scud), the puffs 5.
import { ORDER, BITS } from '../layers.js';
import { drawn, aloft } from '../stageK.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = {
  'world.clouds.mesh': ['cloud_low'],
  'world.deck': [{ output: 'deck_low', needs: ['cover'] }],
};

export const ID = 'world.clouds.mesh';
drawn(ID, { order: ORDER.transparent, bits: BITS.world, ...aloft((ctx, wx) => wx.field) });
drawn('world.deck', { order: ORDER.transparent, bits: BITS.world, ...aloft() });

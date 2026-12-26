// The sea of cloud seen from above, flying high, set up and drawn by C++ (kern/setup.h, skies.h CloudSea): a level square scaled to the haze's reach round the
// camera, shown from 7 km up when there is cloud (kern/weather.h climb). The planet below the horizon is the dome's (sky.js).
import { ORDER, BITS } from '../layers.js';
import { drawn, aloft } from '../stageK.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = {
  'world.space.sheet': [{ output: 'cloudsea_low', needs: ['air'] }],
};

export const ID = 'world.space.sheet';
drawn(ID, { order: ORDER.transparent, bits: BITS.world, ...aloft() });

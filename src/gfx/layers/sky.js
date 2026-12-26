// The sky, set up and drawn by C++ (kern/setup.h; kern/skies.h Dome, SkyTable): the sky-view table, the dome, from high up the planet in it and the land melting into that; its materials
// and pictures (the moon's face, the Earth, the cloud noise) too. Its light is the World's (kern/weather.h) as kern/air.h has it. The dome is drawn last of the opaque things, at the far plane.
import { ORDER, BITS } from '../layers.js';
import { drawn, aloft } from '../stageK.js';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = {
  'world.sky': ['sky_lut', 'sky_low', { output: 'sky_low_space', needs: ['air'] }, { output: 'sky_low_melt', needs: ['air'] }],
};

export const ID = 'world.sky';
drawn(ID, { order: ORDER.sky, bits: BITS.world, ...aloft() });

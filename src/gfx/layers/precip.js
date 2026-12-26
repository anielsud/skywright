// The rain (lines a pixel wide) and the snow (points with the glow picture), set up and drawn by C++ (kern/setup.h, skies.h Drops: the drops are kept and moved there). The World's weather
// says whether they show, how far they have moved since the last frame drawn, and their colour (kern/weather.h falls). Among what is see-through: first, the rain before the snow.
import { ORDER, BITS } from '../layers.js';
import { drawn, aloft, inAir } from '../stageK.js';
import { Vector2 } from 'three';
/* (the warm-up, src/gfx/LAYERS.md) */
export const OUTPUTS = {
  'world.rain': [{ output: 'precip_low_rain', needs: ['rain'] }],
  'world.snow': [{ output: 'precip_low_snow', needs: ['snow'] }],
};

const V2 = new Vector2();
for (const key of ['rain', 'snow']) drawn('world.' + key, { order: ORDER.transparent, bits: BITS.world, ...aloft(() => (Math.random() * 2 ** 32) >>> 0), /* (each flake's place) */
  feed(ctx, v, frame) { const W = ctx.flight.world; v[0] = W[key].size || 0; v[1] = W.renderer.getDrawingBufferSize(V2).y / 2; inAir(ctx, frame); return ctx.on; } });

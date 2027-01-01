// Node suite: the buildings' shade on the ground at Low and Medium (kern/groundShade.h), over a few boxes of its own: where a shadow lies and how long it is, that it runs on over the
// tiles' edges, that flying on and coming back leaves the picture right, that a building gone takes its shadow with it, and that nothing is drawn while nothing changes.
import { noWorld } from '../../src/worldK.js';
import { readFileSync } from 'node:fs';
export const nodeSuite = { files: ['kern/groundShade.h', 'kern/solids.h', 'kern/scene.h', 'gfx/materials/squares_low.mat', 'gfx/materials/include/shade_in.glsl', 'tools/test/groundshade.js'], headless: true };
export const cases = () => [{ id: 'boxes', cost: 1 }];

const N = 16, T = 64, PX = N * T, STEP = 2; // (groundShade.h)
export async function runCase({ id }) {
  const E = noWorld().E, out = [], ok = (name, good, why = '') => out.push({ name: `${id}: ${name}`, ok: !!good, why: good ? '' : String(why) }), p = E.gsNew() >>> 0, pic = new Uint8Array(PX * PX * 2), high = new Uint16Array(PX * PX * 2);
  const frame = (x, z, l) => { // (the tiles it drew, put into the picture as the renderer does)
    const n = E.gsFrame(p, x, z, ...l); for (let q = 0; q < n; q++) { const at = E.gsTile(p, q) >>> 0, k = new Int32Array(E.memory.buffer, at, 1)[0], b = new Uint8Array(E.memory.buffer, at + 4, T * T * 2); const u = new Uint16Array(E.memory.buffer, at + 4 + T * T * 2, T * T * 2); for (let y = 0; y < T; y++) high.set(u.subarray(y * T * 2, (y + 1) * T * 2), (((k / N | 0) * T + y) * PX + (k % N) * T) * 2); for (let y = 0; y < T; y++) pic.set(b.subarray(y * T * 2, (y + 1) * T * 2), ((Math.floor(k / N) * T + y) * PX + (k % N) * T) * 2); } return n;
  };
  const settle = (x, z, l) => { let n = 0, still = 0; for (let k = 0; k < 600 && still < N * N; k++) { const m = frame(x, z, l); n += m; still = m ? 0 : still + 1; } return n; };
  const wrap = (v) => ((Math.floor(v / STEP) % PX) + PX) % PX, at = (x, z) => { const o = (wrap(z) * PX + wrap(x)) * 2; return [pic[o], pic[o + 1]]; };
  const unit = (v) => { const l = Math.hypot(...v); return v.map((q) => q / l); }, low = unit([1, 0.5, 0]); // (the sun in the east, 26.6 degrees up: a shadow twice as long as its building is tall, to the west)
  try {
    /* a tower 20 x 20 m, 60 m tall, whose shadow (120 m) runs over a tile's edge (every 128 m); a low house turned by 45 degrees */
    E.gsBox(p, 40, 40, 1, 0, 10, 10, 60, 1); E.gsBox(p, 300, 300, Math.SQRT1_2, Math.SQRT1_2, 8, 8, 6, 2);
    settle(0, 0, low); const row = []; for (let x = -200; x < 80; x += 2) row.push([x, at(x + 1, 41)[0]]);
    const dark = row.filter(([, v]) => v > 127), from = dark[0]?.[0], to = dark.at(-1)?.[0] + 2; ok('the shadow is as long as the sun and the height make it, away from the sun', Math.abs(from - (30 - 120)) <= 4 && Math.abs(to - 50) <= 4, `${from} .. ${to}`);
    ok('whole from end to end, over the edges of the tiles', row.filter(([x]) => x > -86 && x < 46).every(([, v]) => v > 250), JSON.stringify(row.filter(([x, v]) => x > -86 && x < 46 && v <= 250)));
    ok('no wider than the tower, nothing on the side of the sun', at(-20, 55)[0] < 10 && at(-20, 25)[0] < 10 && at(60, 40)[0] < 10, [at(-20, 55), at(-20, 25), at(60, 40)]);
    ok('the ground close to a wall sees less sky, more so by the tall one; none far from any', at(51, 41)[1] > 90 && at(51, 41)[1] > at(311, 300)[1] && at(311, 300)[1] > 20 && at(90, 41)[1] === 0, [at(51, 41), at(311, 300), at(90, 41)]);
    /* what stands in it: up to what height the sun is taken (shade_in.glsl reads it 3 m out from a wall). The tower's falls from its top, half a metre for each metre back from its foot */
    const num = (h) => { const e = h >> 10 & 31, m = h & 1023, v = e ? 2 ** (e - 15) * (1 + m / 1024) : 0; return h & 32768 ? -v : v; }, up = (x, z) => { const o = (wrap(z) * PX + wrap(x)) * 2; return [num(high[o]), num(high[o + 1])]; };
    const H = [[25, 57], [-9, 40], [-49, 20]].map(([x, h]) => [...up(x, 41), h]); ok('the height in the shade falls back from the tower as the light does', H.every(([c, h, want]) => c > 0.99 && Math.abs(h - want) <= 1.6), JSON.stringify(H));
    ok('none of it on the side of the sun, nor to either side', up(53, 41)[0] === 0 && up(20, 55)[0] === 0 && up(20, 25)[0] === 0, JSON.stringify([up(53, 41), up(20, 55), up(20, 25)])); ok("not over the building's own middle, whose lower roofs it has no heights of", up(41, 41)[0] === 0 && up(31, 41)[0] > 0.9, JSON.stringify([up(41, 41), up(31, 41)]));
    /* (a house 20 m to its ridge, 8 of them roof: on what stands in its shade it counts as 16 m high, else every neighbour's roof had a dark patch, #1070) */ E.gsBox(p, -300, 300, 1, 0, 10, 10, 20, 3); E.gsPitch(p, 2, 8); settle(0, 0, low); { const [c, h] = up(-315, 301); ok('a pitched roof shades its neighbours as high as its middle', c > 0.99 && Math.abs(h - 13.5) <= 1.6, [c, h]); }
    let n = 0; for (let k = 0; k < 300; k++) n += frame(3, 3, low); ok('nothing is drawn while nothing changes', n === 0, n);
    n = 0; for (let k = 0; k < 40; k++) n = Math.max(n, frame(3 + k * 20, 3, low)); ok('flying on, a few tiles a frame at most', n > 0 && n <= 8, n);
    /* away and back: the picture goes round and round over the ground, so the tower's tiles are written over and drawn again */
    settle(2200, 0, low); const away = at(-20, 41)[0]; settle(0, 0, low); ok('gone from the picture when it is far off, right again after coming back', away === 0 && at(-20, 41)[0] > 250, [away, at(-20, 41)]);
    /* noon: straight down, no shadow but the building's own; night's other side of the horizon: none */
    settle(0, 0, [0, 1, 0]); ok('the sun overhead: no shadow beside it, the shade at its foot as it was', at(20, 41)[0] < 10 && at(60, 41)[0] < 10 && at(51, 41)[1] > 90, [at(20, 41), at(60, 41), at(51, 41)]); E.gsFrame(p, 0, 0, 0.99, -0.1, 0); ok('no light from under the horizon', E.gsK(p, 3) === 0, E.gsK(p, 3)); settle(0, 0, low); ok('and all of it from above', E.gsK(p, 3) === 1, E.gsK(p, 3));
    E.gsGone(p, 1); settle(0, 0, low); ok('a building gone takes its shadow with it, and no other', at(-20, 41).every((v) => v === 0) && at(41, 41).every((v) => v === 0) && at(294, 300)[0] > 200, [at(-20, 41), at(41, 41), at(294, 300)]);
    const sh = readFileSync(new URL('../../gfx/materials/include/shade_in.glsl', import.meta.url), 'utf8'); const gone = E.gsK(p, 1) / E.gsK(p, 2), near = gone - 1 / E.gsK(p, 2), sq = (v) => `${Math.round(v)}.0`; ok('and so is the one the walls read', sh.includes(`.xz * (1.0 / ${PX * STEP}.0)`) && sh.includes(`(${sq(gone * gone)} - dot(d, d)) * (1.0 / ${sq(gone * gone - near * near)})`), [gone, near]);
    ok("the shader's picture is as wide as the one drawn", Math.abs(E.gsK(p, 0) - 1 / (PX * STEP)) < 1e-9 && /shadeTex, gp \* materialParams\.shadeK\.x/.test(readFileSync(new URL('../../gfx/materials/squares_low.mat', import.meta.url), 'utf8')), E.gsK(p, 0));
  } finally { E.gsEnd(p); }
  return out;
}

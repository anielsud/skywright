// Node suite: the buildings' shade on the ground at Low and Medium (kern/groundShade.h), over a few boxes of its own: where a shadow lies and how long it is, that it runs on over the
// tiles' edges, that flying on and coming back leaves the picture right, that a building gone takes its shadow with it, and that nothing is drawn while nothing changes.
import { noWorld } from '../../src/worldK.js';
import { readFileSync } from 'node:fs';
export const nodeSuite = { files: ['kern/groundShade.h', 'kern/solids.h', 'kern/scene.h', 'gfx/materials/squares_low.mat', 'tools/test/groundshade.js'], headless: true };
export const cases = () => [{ id: 'boxes', cost: 1 }];

const N = 16, T = 64, PX = N * T, STEP = 2; // (groundShade.h)
export async function runCase({ id }) {
  const E = noWorld().E, out = [], ok = (name, good, why = '') => out.push({ name: `${id}: ${name}`, ok: !!good, why: good ? '' : String(why) }), p = E.gsNew() >>> 0, pic = new Uint8Array(PX * PX * 2);
  const frame = (x, z, l) => { // (the tiles it drew, put into the picture as the renderer does)
    const n = E.gsFrame(p, x, z, ...l); for (let q = 0; q < n; q++) { const at = E.gsTile(p, q) >>> 0, k = new Int32Array(E.memory.buffer, at, 1)[0], b = new Uint8Array(E.memory.buffer, at + 4, T * T * 2); for (let y = 0; y < T; y++) pic.set(b.subarray(y * T * 2, (y + 1) * T * 2), ((Math.floor(k / N) * T + y) * PX + (k % N) * T) * 2); } return n;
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
    let n = 0; for (let k = 0; k < 300; k++) n += frame(3, 3, low); ok('nothing is drawn while nothing changes', n === 0, n);
    n = 0; for (let k = 0; k < 40; k++) n = Math.max(n, frame(3 + k * 20, 3, low)); ok('flying on, a few tiles a frame at most', n > 0 && n <= 8, n);
    /* away and back: the picture goes round and round over the ground, so the tower's tiles are written over and drawn again */
    settle(2200, 0, low); const away = at(-20, 41)[0]; settle(0, 0, low); ok('gone from the picture when it is far off, right again after coming back', away === 0 && at(-20, 41)[0] > 250, [away, at(-20, 41)]);
    /* noon: straight down, no shadow but the building's own; night's other side of the horizon: none */
    settle(0, 0, [0, 1, 0]); ok('the sun overhead: no shadow beside it, the shade at its foot as it was', at(20, 41)[0] < 10 && at(60, 41)[0] < 10 && at(51, 41)[1] > 90, [at(20, 41), at(60, 41), at(51, 41)]); E.gsFrame(p, 0, 0, 0.99, -0.1, 0); ok('no light from under the horizon', E.gsK(p, 3) === 0, E.gsK(p, 3)); settle(0, 0, low); ok('and all of it from above', E.gsK(p, 3) === 1, E.gsK(p, 3));
    E.gsGone(p, 1); settle(0, 0, low); ok('a building gone takes its shadow with it, and no other', at(-20, 41).every((v) => v === 0) && at(41, 41).every((v) => v === 0) && at(294, 300)[0] > 200, [at(-20, 41), at(41, 41), at(294, 300)]);
    ok("the shader's picture is as wide as the one drawn", Math.abs(E.gsK(p, 0) - 1 / (PX * STEP)) < 1e-9 && /shadeTex, gp \* materialParams\.shadeK\.x/.test(readFileSync(new URL('../../gfx/materials/squares_low.mat', import.meta.url), 'utf8')), E.gsK(p, 0));
  } finally { E.gsEnd(p); }
  return out;
}

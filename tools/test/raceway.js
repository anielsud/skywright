// Node suite: the race circuit's buildings (kern/raceway.h, tools/models/raceway; the ground they stand on: tools/bake/racetrack.py), from the files the game reads.
//   shapes   every piece has its stored shapes, near, middling and far, each lighter than the one before, no foot of it under the ground
//   ground   it is level under all of them, paved in front of the garages, and as high as kern/raceway.h has it
//   beside   what stands along the track keeps off it: the pit wall, the fence, the gantry's posts and every floodlight, each of them solid
//   solid    walls, shut garages, stands and race control stop what runs into them; open garages, the pit lane and the straight between them don't
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const REPO = new URL('../../', import.meta.url).pathname;
export const nodeSuite = { files: ['kern/raceway.h', 'kern/trackside.h', 'kern/track.h', 'kern/landmarks.h', 'tools/bake/racetrack.py', 'tools/models/made/raceway', 'tools/models/raceway', 'assets/real/nyc/track.bin.gz', 'tools/test/raceway.js'], headless: true };
export const cases = () => [{ id: 'the buildings', world: 'nyc', cost: 6 }];
export async function runCase() {
  const out = [], add = (name, yes, why = '') => out.push({ name, ok: !!yes, why: String(why) });
  const src = readFileSync(`${REPO}kern/raceway.h`, 'utf8'), num = (n) => parseFloat(src.match(new RegExp(`\\b${n} = (-?[\\d.]+)`))[1]), [X0, Z0, AX, AZ, LEVEL, BAYS, PIT, PIT_X, STAND_X, FRONT, STAND_Z] = ['X0', 'Z0', 'AX', 'AZ', 'LEVEL', 'BAYS', 'PIT', 'PIT_X', 'STAND_X', 'FRONT', 'STAND_Z'].map(num), at = (x, y, z) => ({ x: X0 + AX * x - AZ * z, y: LEVEL + y, z: Z0 + AZ * x + AX * z });
  const { trains } = await import('../models/trains/stored.mjs'), T = trains('raceway'), names = src.match(/NAME\[PIECES\] = \{(.*?)\}/s)[1].match(/\w+/g), bad = [];
  for (const n of names) { const f = T[n], tris = ['near', 'mid', 'far'].map((k) => (f?.[k] ? f[k].idx.length / 3 : NaN)), foot = f ? Math.min(...['near', 'mid', 'far'].map((k) => f[k].pos.reduce((m, v, i) => (i % 3 === 1 ? Math.min(m, v) : m), 0))) : NaN; if (!(tris[0] >= tris[1] && tris[1] >= tris[2] && tris[2] <= 120 && tris[0] < 6000 && foot > -0.2)) bad.push(`${n}: ${tris} triangles, foot ${foot}`); }
  add('every piece has a near, a middling and a far shape, each lighter', !bad.length && Object.keys(T).length === names.length, bad.join('; '));
  const { worldAt, settle } = await import('./node/world.mjs'), { world: W } = await worldAt('nyc'), o = at(0, 0, 0); settle(W, o.x, o.z); let most = 0, where = ''; const unpaved = [];
  for (let x = PIT_X - 4; x <= PIT_X + BAYS * PIT + 14; x += 7) for (const z of [-46, -30, -14, 0, 10, 16, 24, 34, 47, 60]) { if (z < -12 && (x < STAND_X || x > STAND_X + 160)) continue; const p = at(x, 0, z), g = W.groundAt(p.x, p.z), d = Math.abs(g.h - LEVEL); if (d > most) { most = d; where = `${x}, ${z}`; } if (z > 0 && g.type !== 'runway' && g.type !== 'road') unpaved.push(`${x}, ${z}: ${g.type}`); }
  add('the ground under them is level, where they stand', most < 0.06, `${most.toFixed(3)} m at ${where}`); add('the straight, the pit lane and the garages are paved', !unpaved.length, unpaved.slice(0, 4).join('; '));
  const H = (await import('../../src/worldK.js')).WorldK.of(W).hits, hit = (x, y, z) => H.at(at(x, y, z), false) !== 0, wrong = [], want = (says, on, ...q) => { if (hit(...q) !== on) wrong.push(`${says} (${q})`); };
  const G = src.match(/GARAGES\[BAYS\] = \{(.*?)\}/s)[1].match(/PIT_\w/g), open = { PIT_A: [1, 1], PIT_B: [1, 0], PIT_C: [0, 1], PIT_D: [0, 0] };
  G.forEach((g, k) => [3, 9].forEach((d, i) => { for (const z of [1, 4, 8]) want(open[g][i] ? 'an open garage lets nobody in' : 'a shut garage is open', !open[g][i], PIT_X + k * PIT + d, 1, FRONT + z); want('no wall behind a garage', true, PIT_X + k * PIT + d, 1, FRONT + 12); want('no room over a garage', true, PIT_X + k * PIT + d, 8, FRONT + 4); }));
  for (let x = PIT_X + 1; x < PIT_X + BAYS * PIT; x += 5) for (const z of [-9.8, -6, 0, 6, 9.8, 14, 18, 24]) want('something stands on the track or the pit lane', false, x, 1, z);
  for (let x = STAND_X + 3; x < STAND_X + 160; x += 11) { want('no front wall to the stand', true, x, 0.8, STAND_Z - 0.5); want('no upper seats', true, x, 12, STAND_Z - 20); want('no roof over the seats', true, x, 24.4, STAND_Z - 14); want('the air over the lower seats is solid', false, x, 10, STAND_Z - 3); } want('race control lets one through', true, PIT_X + BAYS * PIT + 7, 10, FRONT + 5);
  const [WALLS, WALL_X, WALL_Z, GANTRY_X] = ['WALLS', 'WALL_X', 'WALL_Z', 'GANTRY_X'].map(num); for (let x = WALL_X + 1; x < WALL_X + WALLS * PIT; x += 9) for (const y of [0.6, 2.8]) { want('a gap in the pit wall', true, x, y, WALL_Z + 0.2); want('a gap in the fence', true, x, y, -WALL_Z - 0.3); }
  want('no gantry', true, GANTRY_X, 7.6, 0); want('the start\'s lamps hang too low', false, GANTRY_X - 0.55, 5, 0); for (const z of [-12.2, 12.75]) want('no post to the gantry', true, GANTRY_X, 3, z);
  const b = gunzipSync(readFileSync(`${REPO}assets/real/nyc/track.bin.gz`)); let q = 8; for (let k = b.readUInt32LE(4); k > 0; k--) q += 28 + b.readInt32LE(q + 4) * 24 + (((b.readInt32LE(q + 8) + b.readInt32LE(q + 12)) * 2 + 3) & ~3); /* (a foot may stand a little deep in a bank, never over it) */ const n = b.readUInt32LE(q), near = [], loose = [];
  for (let k = 0; k < n; k++) { const [x, y, z, ax, az] = Array.from({ length: 5 }, (_, i) => b.readFloatLE(q + 4 + k * 20 + i * 4)); for (let a = 0; a < 16; a++) { const g = W.groundAt(x + 4.5 * Math.cos(a * Math.PI / 8), z + 4.5 * Math.sin(a * Math.PI / 8)); if (g.type === 'road' || g.type === 'runway') { near.push(k); break; } } const g = W.groundAt(x, z).h; if (y - g > 0.05 || g - y > 1.4 || H.at({ x, y: y + 10, z }, false) === 0 || Math.abs(Math.hypot(ax, az) - 1) > 0.001) loose.push(`${k}: ground ${g.toFixed(2)}, foot ${y.toFixed(2)}`); }
  add('floodlights stand round the laps, on the ground, off what is driven on', n > 100 && !near.length && !loose.length, `${n} of them; on the road: ${near}; ${loose.slice(0, 4).join('; ')}`);
  add('what is a wall is solid, and nothing else', !wrong.length, `${wrong.length} wrong: ${wrong.slice(0, 5).join('; ')}`);
  return out;
}

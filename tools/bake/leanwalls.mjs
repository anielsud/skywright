// The last step of tools/bake/walls.py: the near walls' layers baked of the pictures it painted (DIR/lean-<set>-colour.raw ...: RGBA, the bottom row first) by the game's own code (kern/atlas.cpp),
// compressed (gfx/photo/encode_layers.cpp) and stored: assets/walls/lean-<set>.ktx2, lean-codes.bin.   node --import ./tools/test/node/setup.mjs tools/bake/leanwalls.mjs DIR
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { bakeWalls, LEAN, SETS } from '../../src/gfx/walls.js';
import { NCELL } from '../../src/facades.js';
import { leanKey } from '../test/wallpics.js';
const DIR = process.argv[2], run = promisify(execFile), codes = [], jobs = [];
for (const set of SETS) {
  const raw = (k) => { const f = `${DIR}/lean-${set}-${k}.raw`; return existsSync(f) ? new Uint8Array(readFileSync(f)) : null; }, map = raw('colour'), px = Math.sqrt(map.length / 4 / NCELL), B = bakeWalls({ px, map, data: raw('masks'), nrm: raw('relief') });
  if (B.n !== LEAN[set].n) throw new Error(`${set}: ${B.n} texels, src/gfx/walls.js says ${LEAN[set].n}`); codes.push(new Uint8Array(B.codes.slice().buffer));
  const f = `${DIR}/lean-${set}.px`; writeFileSync(f, Buffer.concat([new Uint8Array(Int32Array.of(B.n, B.levels, B.layers).buffer), B.lean, ...B.mips.map((m) => m.data)])); jobs.push([f, `assets/walls/lean-${set}.ktx2`]);
}
writeFileSync('assets/walls/lean-codes.bin', Buffer.concat(codes)); for (const [f, to] of jobs) console.log((await run('.cache/photo/layers_encode', [f, leanKey(), to])).stdout.trim());

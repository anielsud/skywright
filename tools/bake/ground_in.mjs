// What tools/bake/ground.sh makes a place's bare fine ground of: each such square (the index's `g`) as kern/bare.h Recipe: the place's own heights as the game has them and its finer ones over them. OUT/<a>_<c>.
//   node --import ./tools/test/node/setup.mjs tools/bake/ground_in.mjs PLACE OUT
// The finer heights: ~/.cache/skywright-real/PLACE/heights.bin.gz, else assets/real/PLACE/cliff.bin.gz (tools/realworld/cliffs.py wrote both, at the tag old-roads: it kept them off the old roads)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { nodeWorld } from '../test/node/world.mjs';
import { liftsOf, recipe } from './bare.mjs';

const FULL = 2; // (all of the cliffs: the file has the points of every level)
// 'SKC1', the header's length and it (JSON { sub, sp, x0, z0, q, n }), int32 [ci, cj] a cell, int16 [sub * sub] a cell: each row's first value, then steps; all the low bytes, then all the high
export function fineHeights(u8) {
  if (String.fromCharCode(...u8.subarray(0, 4)) !== 'SKC1') throw new Error('not a file of fine heights');
  const hl = new DataView(u8.buffer, u8.byteOffset).getUint32(4, true), H = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl))), b = u8.slice(8 + hl), { n, sub } = H, nv = n * sub * sub, lo = b.subarray(n * 8), hi = lo.subarray(nv), D = new Int16Array(nv);
  for (let r = 0; r < nv; r += sub) for (let i = r, v = 0; i < r + sub; i++) D[i] = v += (lo[i] | (hi[i] << 8)) << 16 >> 16;
  return { ...H, K: new Int32Array(b.buffer, 0, n * 2), D };
}
const [id, out] = process.argv.slice(2), at = `assets/real/${id}/`, file = [`${homedir()}/.cache/skywright-real/${id}/heights.bin.gz`, at + 'cliff.bin.gz'].find((f) => existsSync(f)); if (!out || !file) { console.error(out ? `${id}: no fine heights` : 'ground_in.mjs PLACE OUT'); process.exit(1); }
const I = JSON.parse(readFileSync(at + 'squares.json', 'utf8')), F = fineHeights(new Uint8Array(gunzipSync(readFileSync(file)))), lifts = liftsOf(F, () => F.K, () => F.D, FULL), here = new Map();
const runs = (L, f) => { for (let k = 0; k < L.length; k += 3) for (let a = L[k + 1]; a <= L[k + 2]; a++) f(a, L[k]); }; runs(I.m, (a, c) => here.set(a + ',' + c, true)); // (a run: its c, its first a and its last)
for (let k = 0; k < I.n.length; k += 2) here.set(I.n[k] + ',' + I.n[k + 1], false);
const { world: w } = await nodeWorld(id, 'high'), made = (a, c) => here.get(a + ',' + c); mkdirSync(out, { recursive: true }); let n = 0;
runs(I.g, (a, c) => { const b = recipe(w, a, c, made, () => false, null, undefined, lifts); if (!new Int32Array(b.buffer, 64, 1)[0]) throw new Error(`${id}: no fine heights at square ${a}, ${c}`); writeFileSync(`${out}/${a}_${c}`, b); n++; });
console.log(`${id}: ${n} squares of bare fine ground, of ${file}`); process.exit(0);

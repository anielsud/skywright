#!/usr/bin/env node
/* The index of the new ground's squares (src/squares.js): which there are, near and far, and what bake they are.
     node tools/bake/squares_index.mjs assets/real/nyc/squares [--water]
   (a folder with n/ and f/ in it, and t/: what drives and walks there, plan/bake_traffic.sh's files, named <a>_<c>.gz) writes the index beside it, squares.json (or --out <file>). With no squares there, an index of none: the place
   is then drawn as before. The game asks for the index of every place in src/squares.js PLACES:
     v      the format, which the game must know (src/squares.js FORMAT)
     id     this bake: a hash of every file's name and length and its own checksum; the game asks for files by it, so that none of an older bake is used
     water  true: rivers and ponds are squares' own (kind 14); without it, ground a few cm over the sea is taken for the sea
     dir    where they are, from the place's folder
     t      the squares there are ways of (t/), each one of those
     n, f   the squares, [a, c] pairs run together: a square covers x from a * 400 and z from c * 400 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, resolve } from 'node:path';

const args = process.argv.slice(2), at = args.indexOf('--out'), dir = args[0], to = at > 0 ? args[at + 1] : dir && resolve(dirname(resolve(dir)), basename(dir) + '.json');
if (!dir) { console.error('usage: node tools/bake/squares_index.mjs <folder> [--water] [--out <file>]'); process.exit(2); }
const H = createHash('sha256'), out = { v: 2, id: '', water: args.includes('--water'), dir: basename(dir) + '/' };
for (const lv of ['n', 'f', 't']) {
  const L = (existsSync(`${dir}/${lv}`) ? readdirSync(`${dir}/${lv}`) : []).map((f) => /^(-?\d+)_(-?\d+)\.gz$/.exec(f)).filter(Boolean).map((m) => [+m[1], +m[2]]).sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  for (const [a, c] of L) { const b = readFileSync(`${dir}/${lv}/${a}_${c}.gz`); H.update(`${lv} ${a} ${c} ${b.length} `); H.update(b.subarray(-8)); }
  out[lv] = L.flat();
}
const only = (p, q) => { const s = new Set(); for (let i = 0; i < q.length; i += 2) s.add(q[i] + '_' + q[i + 1]); let n = 0; for (let i = 0; i < p.length; i += 2) if (!s.has(p[i] + '_' + p[i + 1])) n++; return n; };
if (only(out.n, out.f) || only(out.f, out.n)) { console.error(`near and far squares are not the same ones: ${only(out.n, out.f)} near only, ${only(out.f, out.n)} far only`); process.exit(1); }
{ const g = new Set(); for (let i = 0; i < out.n.length; i += 2) g.add(out.n[i] + '_' + out.n[i + 1]); const no = out.t.filter((v, i) => i % 2 === 0 && !g.has(v + '_' + out.t[i + 1])).length; if (no) { console.error(`${no} files of ways where there is no ground`); process.exit(1); } }
out.id = H.digest('hex').slice(0, 12); writeFileSync(to, JSON.stringify(out) + '\n'); console.log(`${out.n.length / 2} squares, ${out.t.length / 2} with ways, ${out.id}`);

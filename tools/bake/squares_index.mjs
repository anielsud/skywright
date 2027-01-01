#!/usr/bin/env node
/* The index of the new ground's squares (src/squares.js): which there are, near and far, and what bake they are.
     node tools/bake/squares_index.mjs assets/real/nyc/squares [--water] [--off name,name*]
   (a folder with n/ and f/ in it, and t/: what drives and walks there, tools/bake/ways.cpp's files; and p/ with parts.gz, the placed parts and their library, tools/bake/parts.cpp's) writes the index beside it, squares.json (or --out <file>). With no squares there, an index of none: the place
   is then drawn as before. The game asks for the index of every place in src/squares.js PLACES:
     v      the format, which the game must know (src/squares.js FORMAT)
     id     this bake: a hash of every file's name and length and its own checksum; the game asks for files by it, so that none of an older bake is used
     water  true: rivers and ponds are squares' own (kind 14); without it, ground a few cm over the sea is taken for the sea (then the ground's files must have been made so too: tools/bake/squares.sh --low-sea)
     bed    true (--country): a place that is no city: its ground goes on under the place's own water, none of it is a lot, and it needs no buildings.gz
     dir    where they are, from the place's folder
     t      the squares there are ways of (t/), each one of those
     p      the squares there are placed parts of (p/), each one of those; names: the parts, as the files number them (p/names.txt); lib: the library, by a hash of
            its own, so that a new one alone makes no other file another; off: parts that are not to be there (--off: the ground still has them baked in)
     signs  how many of those squares have road signs in them, lettered (kern/boards.h; none: not there, or --off): the game then makes no gantries and one-way arrows of its
            own from the old survey on any square
     b      the buildings fitted to these streets (buildings.gz, put there by tools/bake/fits.mjs: run that first), by a hash of its own; the game
            wants them wherever there are squares, so without them only an index of none is written
     every  true: there is no building it says nothing of, so nobody asks for the old streets' lines (tag old-roads, tools/bake/fits_old.mjs)
     far    the far layer of those buildings (farcity.bin.gz there, tools/bake/farcity.mjs nyc <folder>), by a hash of its own; none: the old streets'
     m      (--made <made.json of the tag old-roads's layout_cut.mjs>) squares with no file: only the place's natural ground, which the game makes of its heights (kern/bare.h). Runs: c, the first a, the last, run together
            (--as <index>: those of an index there is, with r and x: after only the ways were made again)
            (--photo <photo.json>: and every other square the place's close photograph lies on, as squares of the rim: the terrain has only the wide one)
     r      those of m that are the rim (tools/bake/bare.mjs), the same way
     g      those of m whose ground is finer than the game has: stored after all, as their points alone (kern/points.h: g/ the coarser ones, d/ the finer), the same way
     x      which way the baked layout split the natural grid's cells in those of m, where that matters (tools/bake/bare.mjs creasesOf)
     land   (--land <file>: names of squares, a_c, or an index that has them) those of them that lie round the city, not in it: they look as a place that is no city does, and have its thinner traffic (kern/squares.h Slot 16)
     n, f   the squares, [a, c] pairs run together: a square covers x from a * 400 and z from c * 400 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { basename, dirname, resolve } from 'node:path';
import { Pieces } from '../../src/gunzip.js';
import { CityFits } from '../../src/cityFits.js';
import { farCityKey } from './farcityKey.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--out'), dir = args[0], to = at > 0 ? args[at + 1] : dir && resolve(dirname(resolve(dir)), basename(dir) + '.json');
if (!dir) { console.error('usage: node tools/bake/squares_index.mjs <folder> [--water | --country [--made <file> | --as <index>]] [--out <file>]'); process.exit(2); }
let signs = 0, made = 0; const H = createHash('sha256'), out = { v: 3, id: '', water: args.includes('--water'), ...(args.includes('--country') ? { bed: true } : {}), dir: basename(dir) + '/' }, all = new Set();
const whose = out.bed ? 2 : out.water ? 0 : 1; /* (kern/squares.h HAS_WATER, LOW_SEA, BED) */ if (out.bed && out.water) { console.error('--water or --country, not both'); process.exit(2); }
for (const lv of ['n', 'f', 't', 'p']) {
  const L = (existsSync(`${dir}/${lv}`) ? readdirSync(`${dir}/${lv}`) : []).map((f) => /^(-?\d+)_(-?\d+)\.gz$/.exec(f)).filter(Boolean).map((m) => [+m[1], +m[2]]).sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  if (lv === 'n') for (const q of L) all.add(q.join('_')); if (lv === 'p') { const on = L.filter((q) => all.has(q.join('_'))); if (on.length < L.length) console.log(`${L.length - on.length} files of parts left out: no ground there`); L.splice(0, L.length, ...on); }
  for (const [a, c] of L) { const b = readFileSync(`${dir}/${lv}/${a}_${c}.gz`); H.update(`${lv} ${a} ${c} ${b.length} `); H.update(b.subarray(-8)); if (lv === 'p') signs += gunzipSync(b).readUInt32LE(0) === 0x32545250; if (lv === 'n' || lv === 'f') { const m = gunzipSync(b), w = lv === 'f' ? 0x31335153 : 0x31335154; if (m.length < 16 || m.readUInt32LE(0) !== w || (m.readUInt32LE(12) & 3) !== whose) { console.error(`${dir}/${lv}/${a}_${c}.gz: ${m.length < 16 || m.readUInt32LE(0) !== w ? 'not as the game reads it: tools/bake/squares.sh first' : 'whose its water is and --water or --country do not agree'}`); process.exit(1); } } } /* (kern/parts.h SIGNED) */
  out[lv] = L.flat();
}
const only = (p, q) => { const s = new Set(); for (let i = 0; i < q.length; i += 2) s.add(q[i] + '_' + q[i + 1]); let n = 0; for (let i = 0; i < p.length; i += 2) if (!s.has(p[i] + '_' + p[i + 1])) n++; return n; };
if (only(out.n, out.f) || only(out.f, out.n)) { console.error(`near and far squares are not the same ones: ${only(out.n, out.f)} near only, ${only(out.f, out.n)} far only`); process.exit(1); }
{ const l = args.indexOf('--land'); if (l > 0) { if (out.bed) { console.error('--land is for a city'); process.exit(2); } const T = readFileSync(args[l + 1], 'utf8'), L = T[0] === '{' ? JSON.parse(T).land || [] : T.split(/\s+/).filter(Boolean).flatMap((k) => k.split('_').map(Number)); out.land = []; for (let i = 0; i < L.length; i += 2) if (all.has(L[i] + '_' + L[i + 1])) out.land.push(L[i], L[i + 1]); } }
const as = args.indexOf('--as'); if (as > 0) { const J = JSON.parse(readFileSync(args[as + 1], 'utf8')); if (!out.bed || !J.bed || !J.m) { console.error('--as is for --country, and an index of one'); process.exit(2); } for (let i = 0; i < J.m.length; i += 3) for (let a = J.m[i + 1]; a <= J.m[i + 2]; a++, made++) if (all.has(a + '_' + J.m[i])) { console.error(`${a}, ${J.m[i]} is stored: not to be made`); process.exit(1); } Object.assign(out, { m: J.m, r: J.r, x: J.x, ...(J.g ? { g: J.g } : {}) }); H.update(`made ${out.m} ${out.r} ${out.x}`); }
const ph = args.indexOf('--photo'); if (ph > 0) { /* (every square its close photograph lies on, that isn't there yet: of the rim) */ const J = JSON.parse(readFileSync(args[ph + 1], 'utf8')), S = 400, far = J.tile, on = (L) => { const s = new Set(); for (let i = 0; i < L.length; i += 3) for (let a = L[i + 1]; a <= L[i + 2]; a++) s.add(a + '_' + L[i]); return s; }, flat = (s) => { const m = []; for (const [a, c] of [...s].map((k) => k.split('_').map(Number)).sort((p, q) => p[1] - q[1] || p[0] - q[0])) if (m.length && m.at(-3) === c && m.at(-1) === a - 1) m[m.length - 1] = a; else m.push(c, a, a); return m; };
  if (!out.m) { console.error('--photo is for an index with squares made in the game: after --as'); process.exit(2); } const M = on(out.m), R = on(out.r); let n = 0;
  for (let i = 0; i < J.is.length; i += 3) for (let a = Math.floor(J.is[i + 1] * far / S); a < (J.is[i + 2] + 1) * far / S; a++) for (let c = Math.floor(J.is[i] * far / S); c < (J.is[i] + 1) * far / S; c++) { const k = a + '_' + c; if (all.has(k) || M.has(k)) continue; M.add(k); R.add(k); n++; }
  out.m = flat(M); out.r = flat(R); made += n; console.log(n, 'more for the photograph'); }
const mf = args.indexOf('--made'); if (mf > 0) { const J = JSON.parse(readFileSync(args[mf + 1], 'utf8')), runs = (L) => { const m = []; for (const [a, c] of L.sort((p, q) => p[1] - q[1] || p[0] - q[0])) if (m.length && m.at(-3) === c && m.at(-1) === a - 1) m[m.length - 1] = a; else m.push(c, a, a); return m; }; if (!out.bed) { console.error('--made is for --country'); process.exit(2); } for (const [a, c] of J.made) if (all.has(a + '_' + c)) { console.error(`${a}, ${c} is stored: not to be made`); process.exit(1); } out.m = runs(J.made); out.r = runs(J.rim); if (J.points?.length) { out.g = runs(J.points); for (const [a, c] of J.points) for (const k of 'gd') { const b = readFileSync(`${dir}/${k}/${a}_${c}.bin`); H.update(`${k} ${a} ${c} ${b.length} `); H.update(b.subarray(0, 12)); } } made = J.made.length; out.x = (J.creases || []).map((v, i, L) => (i ? v - L[i - 1] : v)); H.update(`made ${out.m} ${out.r} ${out.x}`); }
{ const g = new Set(); for (let i = 0; i < out.n.length; i += 2) g.add(out.n[i] + '_' + out.n[i + 1]); const no = out.t.filter((v, i) => i % 2 === 0 && !g.has(v + '_' + out.t[i + 1])).length; if (no) { console.error(`${no} files of ways where there is no ground`); process.exit(1); } }
if (out.p.length) { out.names = readFileSync(`${dir}/p/names.txt`, 'utf8').split('\n').filter(Boolean); H.update(out.names.join()); out.lib = createHash('sha256').update(readFileSync(`${dir}/parts.gz`)).digest('hex').slice(0, 12); const o = args.indexOf('--off'); out.off = o > 0 ? args[o + 1].split(',').filter(Boolean) : []; if (signs && !out.off.some((s) => ['panel_*', 'panel_green'].includes(s))) out.signs = signs; }
if (out.n.length && !out.bed) { if (!existsSync(`${dir}/buildings.gz`)) { console.error(`no ${dir}/buildings.gz: the buildings on these streets first (tools/bake/fits.mjs)`); process.exit(1); } const z = readFileSync(`${dir}/buildings.gz`), Q = new CityFits(new Uint8Array(z)); try { Q.covers(out); } catch (e) { console.error(e.message); process.exit(1); } out.b = createHash('sha256').update(z).digest('hex').slice(0, 12); if (Q.hdr.tiles.every((v, i) => i % 3 !== 1 || v === 3)) out.every = true;
  if (!existsSync(`${dir}/farcity.bin.gz`)) console.log(`no ${dir}/farcity.bin.gz: the far layer stays that of the old streets (tools/bake/farcity.mjs nyc ${dir})`);
  else { const f = readFileSync(`${dir}/farcity.bin.gz`), raw = Pieces.of(f); raw.need(0, 8); const n = new DataView(raw.out.buffer).getUint32(4, true); raw.need(0, 8 + n); const key = JSON.parse(new TextDecoder().decode(raw.out.subarray(8, 8 + n))).key; if (key !== farCityKey(readFileSync(new URL('../../assets/real/nyc/city.bin.gz', import.meta.url)), z)) { console.error(`${dir}/farcity.bin.gz is of other buildings: bake it again (tools/bake/farcity.mjs nyc ${dir})`); process.exit(1); } out.far = createHash('sha256').update(f.subarray(0, 1 << 16)).update(key).digest('hex').slice(0, 12); } }
out.id = H.digest('hex').slice(0, 12); writeFileSync(to, JSON.stringify(out) + '\n'); console.log(`${out.n.length / 2} squares, ${made} made in the game, ${out.t.length / 2} with ways, ${out.p.length / 2} with parts, ${out.signs || 0} with road signs, ${out.id}`);

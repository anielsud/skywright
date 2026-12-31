#!/usr/bin/env node
/* The buildings fitted to the new streets, put in place beside the squares (src/cityFits.js reads them, kern/cityFit.h builds by them):
     node tools/bake/fits.mjs <setbacks.bin.gz, version 4> assets/real/nyc/squares [--city assets/real/nyc/city.bin.gz]
   (the bake's own file, plan/buildings' --out: one long column of each thing for the whole city) writes <squares>/buildings.gz: the same, a city
   tile's together, in pieces the game opens as it wants them, for the squares in <squares>/n. After it, tools/bake/squares_index.mjs, which puts
   its hash in the index. The order, after a new drawing of the streets: squares copied in, the buildings' bake, this, the index, farcity.mjs.
   It stops at a file of another version, of another city.bin, one that doesn't end where its buildings do, or one that leaves out a building
   standing on one of the squares */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WASM } from '../../vendor/kern/build.js';
import { instance } from '../../src/kernMod.js';
import { FITS_V, LOW, TALL, hashBytes } from '../../src/cityFits.js';
import { pack } from './pieces.mjs';

export const COLS = ['mask', 'g', 'cut', 'over', 'cap', 'floor', 'base', 'walls', 'box', 'walk', 'look', 'shop'], BAKE_V = 4, SIDE = 400, IN = 0.1; // (a building is of the square the middle of its box is in, as the bake has it; m: nearer the edge than this, either's)
export const fnv = (b) => { let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193); return (h >>> 0).toString(16).padStart(8, '0'); };
const json = (b, at, n) => { try { return JSON.parse(b.subarray(at, at + n)); } catch { return null; } };
// the bake's file: its header and where its columns lie; city: the unzipped city.bin it must be of
export function openFits(raw, city) {
  const hl = raw.length > 4 ? raw.readUInt32LE(0) : 0, H = hl && hl < raw.length ? json(raw, 4, hl) : null; if (H?.v !== BAKE_V) throw new Error(H ? `format ${H.v}, not ${BAKE_V}` : 'not a file of fitted buildings'); const h = fnv(city); if (String(H.city) !== h) throw new Error(`made for city.bin ${H.city}, this one is ${h}`);
  let at = 4 + hl; H.col = COLS.map((c) => { const a = at, n = H.cols[c] ?? (c === 'look' || c === 'shop' ? 0 : -1); /* (looks.mjs and shops.mjs add those) */ if (!(n >= 0)) throw new Error(`no column ${c}`); at += n; return [a, n]; }); if (at !== raw.length) throw new Error(`${raw.length} bytes, not ${at}`); return H;
}
// -> buildings.gz's bytes before they are packed, and where its pieces start; squares: [a, c, a, c ...]
export function fitsFile(raw, city, squares) {
  const H = openFits(raw, city), hl = city.readUInt32LE(4), C = JSON.parse(city.subarray(8, 8 + hl)), n = C.tiles.reduce((s, t) => s + t[3] + t[4], 0); if (H.n !== n) throw new Error(`of ${H.n} buildings, the city has ${n}`);
  const E = instance('build', WASM), put = (A) => { const p = E.cityKeep(A.byteLength); new Uint8Array(E.memory.buffer, p, A.byteLength).set(new Uint8Array(A.buffer, A.byteOffset, A.byteLength)); return p; };
  const init = Float64Array.of(C.x0, C.z0, C.tile, C.q, NaN, 0, 0, 0, 0, 0, 0, 0, 0), none = put(new Float64Array(4)); E.cityInit(put(init), 13, put(Int32Array.from(C.tiles.flatMap((t) => t.slice(0, 5)))), C.tiles.length, none, 0, none, 0, none, 0);
  const col = put(Uint32Array.from(H.col, ([a, m]) => put(raw.subarray(a, a + m)))), size = put(Uint32Array.from(H.col, (c) => c[1])), at = put(new Uint32Array(COLS.length)), S = new Set(); for (let i = 0; i < squares.length; i += 2) S.add(squares[i] + ',' + squares[i + 1]);
  const parts = [], tiles = []; let seen = 0, out = 0, eg = '', off = 0; const words = (city.length - 8 - hl) >> 1;
  C.tiles.forEach((t, i) => {
    const from = 8 + hl + t[2] * 2, end = i + 1 < C.tiles.length ? C.tiles[i + 1][2] : words, W = new Uint8Array(city.subarray(from, 8 + hl + end * 2)), N = t[3] + t[4]; if (t[2] !== off) throw new Error('tiles out of order'); off = end;
    E.cityReset(); const p = E.cityRoom(W.length), who = E.cityRoom(N * 24); new Uint8Array(E.memory.buffer, p, W.length).set(W); E.cityRecords(i, p, W.length >> 1); const m = E.cityFitPack(i, col, at, size, who); if (!m) throw new Error(`the file ends inside tile ${i}: not this city's`);
    const q = new Float64Array(E.memory.buffer, who, N * 3); let low = t[4] > 0, tall = t[3] > 0, any = false;
    for (let k = 0; k < N; k++) { const [x, z, mask] = q.subarray(k * 3, k * 3 + 3); if (mask) { any = true; seen++; continue; } if (k < t[3]) tall = false; else low = false;
      const a = Math.floor(x / SIDE), c = Math.floor(z / SIDE), dx = x - a * SIDE, dz = z - c * SIDE; if (S.has(a + ',' + c) && Math.min(dx, dz, SIDE - dx, SIDE - dz) > IN) { out++; eg ||= `${x.toFixed(0)}, ${z.toFixed(0)}`; } }
    parts.push(any ? Buffer.from(new Uint8Array(E.memory.buffer, E.cityOut(), m)) : Buffer.alloc(0)); tiles.push(any ? m : 0, (low ? LOW : 0) | (tall ? TALL : 0), hashBytes(W));
  });
  const done = new Uint32Array(E.memory.buffer, at, COLS.length); COLS.forEach((c, k) => { if (done[k] !== H.col[k][1]) throw new Error(`column ${c}: ${H.col[k][1] - done[k]} bytes over`); }); if (out) throw new Error(`${out} buildings on the squares are not in it (the first at ${eg}): baked for other squares`);
  let head = JSON.stringify({ v: FITS_V, city: H.city, n, sq: squares, tiles }); head += ' '.repeat(3 - ((head.length + 3) % 4)); const h8 = Buffer.alloc(8); h8.write('SKBF'); h8.writeUInt32LE(head.length, 4);
  const body = Buffer.concat([h8, Buffer.from(head), ...parts]), cuts = []; let a = 8 + head.length; for (const p of parts) { cuts.push(a); a += p.length; } return { body, cuts, seen, n };
}
export const squaresIn = (dir) => readdirSync(`${dir}/n`).map((f) => /^(-?\d+)_(-?\d+)\.gz$/.exec(f)).filter(Boolean).map((m) => [+m[1], +m[2]]).sort((p, q) => p[1] - q[1] || p[0] - q[0]).flat();

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), [from, dir] = args, k = args.indexOf('--city'), city = k > 0 ? args[k + 1] : fileURLToPath(new URL('../../assets/real/nyc/city.bin.gz', import.meta.url)); if (!from || !dir) { console.error('usage: node tools/bake/fits.mjs <setbacks.bin.gz> <squares folder> [--city <city.bin.gz>]'); process.exit(2); }
  try { const sq = squaresIn(dir), F = fitsFile(gunzipSync(readFileSync(from)), gunzipSync(readFileSync(city)), sq), z = pack(F.body, F.cuts); writeFileSync(`${dir}/buildings.gz`, z); console.log(`${F.seen} of ${F.n} buildings fitted, for ${sq.length / 2} squares: ${(z.length / 1e3).toFixed(0)} KB`); } catch (e) { console.error(`${from}: ${e.message}`); process.exit(1); }
}

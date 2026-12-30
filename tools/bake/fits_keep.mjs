#!/usr/bin/env node
/* The buildings round New York on streets like the old ones (tag old-roads, tools/bake/fits_old.mjs, wrote down once how they stood), carried over into a newly baked file of the fitted ones, which says nothing of them:
     node tools/bake/fits_keep.mjs <new squares' folder> <the folder there was>
   After tools/bake/fits.mjs, before farcity.mjs and the index. One the new file fits is the new file's */
import { readFileSync, writeFileSync } from 'node:fs';
import { CityFits, LOW, TALL } from '../../src/cityFits.js';
import { PLAIN, fitsBytes, joined, split } from './fitCols.mjs';

const [to, from] = process.argv.slice(2).map((d) => `${d}/buildings.gz`), [A, B] = [to, from].map((f) => new CityFits(new Uint8Array(readFileSync(f)), f)); const nB = B.hdr.tiles.length / 3; for (let i = 0; i < nB; i++) if (A.hdr.tiles[i * 3 + 2] !== B.hdr.tiles[i * 3 + 2]) { console.error(`not of one city.bin: tile ${i}`); process.exit(1); } // (the new city may have more tiles, at the end: tools/realworld/city_nj.py)
const tiles = [], parts = []; let kept = 0, left = 0;
for (let i = 0; i < A.hdr.tiles.length / 3; i++) {
  const a = split(A, i), b = i < nB ? split(B, i) : [], n = Math.max(a.length, b.length), L = Array.from({ length: n }, (_, k) => a[k] || (b[k] && b[k].m & PLAIN ? (kept++, b[k]) : null)), whole = n > 0 && L.every(Boolean); left += L.filter((e) => !e).length;
  const part = joined(L); parts.push(part); tiles.push(part.length, whole ? LOW | TALL : A.hdr.tiles[i * 3 + 1], A.hdr.tiles[i * 3 + 2]);
}
const z = fitsBytes(A.hdr, parts, tiles); writeFileSync(to, z); console.log(`${kept} buildings carried over, ${left} not in either`);

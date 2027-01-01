#!/usr/bin/env node
/* The street walls of New York's buildings that have shops, for tools/bake/shopwalk.py:  node --import ./tools/test/node/setup.mjs tools/bake/shopfronts.mjs assets/real/nyc/squares W/fronts.bin
   float32, six a wall: its first corner's x, z, its next one's, which way is out (1: to the left of that way, z down), and whether the house turns away at its first corner (1), at its next (2), both (3).
   Not those with another house right before them */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { inside, readRec } from '../../src/cityBuild.js';
import { CityFits } from '../../src/cityFits.js';
import { SHOPS, WALLS, split } from './fitCols.mjs';

const [dir, to] = process.argv.slice(2); if (!to) { console.error('usage: shopfronts.mjs <squares folder> <file>'); process.exit(2); }
const city = gunzipSync(readFileSync(fileURLToPath(new URL('../../assets/real/nyc/city.bin.gz', import.meta.url)))), hl = city.readUInt32LE(4), H = JSON.parse(city.subarray(8, 8 + hl)), at0 = city.byteOffset + 8 + hl, U = new Uint16Array(city.buffer.slice(at0, at0 + ((city.length - 8 - hl) & ~1))), S = new Int16Array(U.buffer);
const file = `${dir}/buildings.gz`, F = new CityFits(new Uint8Array(readFileSync(file)), file).of(H), CUT = 4, GONE = 16, CELL = 40, out = [], all = [], G = new Map(), key = (a, c) => a * 100000 + c; let n = 0, odd = 0; const area = (P) => P.reduce((A, [x, z], e) => { const q = P[(e + 1) % P.length]; return A + x * q[1] - q[0] * z; }, 0);
/* (kern/cityBuild.h simplify, footprint: the walls are numbered along the outline as the game makes it of the record's) */
function simple(P, tol) { let Q = P.filter(([x, z], i) => { const a = P[i ? i - 1 : P.length - 1]; return Math.hypot(x - a[0], z - a[1]) > 0.25; }); if (Q.length > 3) for (let pass = 0; pass < 2 && Q.length > 3; pass++) { const w = [], n = Q.length; for (let i = 0; i < n; i++) { const a = w.length ? w[w.length - 1] : Q[n - 1], b = Q[i], c = Q[(i + 1) % n], ex = c[0] - a[0], ez = c[1] - a[1], L = Math.hypot(ex, ez) || 1; if (Math.abs((b[0] - a[0]) * ez - (b[1] - a[1]) * ex) / L > tol || n - (i - w.length) <= 3) w.push(b); } Q = w; } return area(Q) < 0 ? Q.reverse() : Q; }
H.tiles.forEach((t, i) => { const fits = split(F, i), cx = H.x0 + (t[0] + 0.5) * H.tile, cz = H.z0 + (t[1] + 0.5) * H.tile; let o = t[2];
  for (let k = 0; k < t[3] + t[4]; k++) { const R = readRec(U, S, o, H.q, cx, cz, {}); o = R.next; const f = fits[k]; if (!f || f.m & GONE) continue;
    let P; if (f.m & CUT) { const b = f.c[2], m = b.readUInt16LE(0), ox = Math.round(cx * 100), oz = Math.round(cz * 100); let x = 0, z = 0; P = []; for (let e = 0; e < m; e++) { if (e) { x += b.readInt16LE(10 + (e - 1) * 4); z += b.readInt16LE(12 + (e - 1) * 4); } else { x = b.readInt32LE(2); z = b.readInt32LE(6); } P.push([(ox + x) / 100, (oz + z) / 100]); } } else P = simple(R.P, k < t[3] ? 0.35 : 0.5);
    if (P.length < 3) continue; const b = { P, f, k: all.length }; all.push(b); const X = P.map((p) => p[0]), Z = P.map((p) => p[1]); for (let a = Math.floor(Math.min(...X) / CELL); a <= Math.floor(Math.max(...X) / CELL); a++) for (let c = Math.floor(Math.min(...Z) / CELL); c <= Math.floor(Math.max(...Z) / CELL); c++) { const g = key(a, c); if (!G.has(g)) G.set(g, []); G.get(g).push(b); } } });
const built = (x, z, own) => (G.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []).some((b) => b !== own && inside(b.P, x, z));
for (const b of all) { const { P, f } = b; if (!(f.m & WALLS) || !(f.c[SHOPS][0] > 2)) continue; const w = f.c[7], nw = w.readUInt16LE(0); if (nw !== P.length) { odd++; continue; } n++; const way = area(P) > 0 ? 1 : -1;
  const away = (e) => { const a = P[(e + nw - 1) % nw], c = P[e], d = P[(e + 1) % nw]; return ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) * way > 0.3 * Math.hypot(c[0] - a[0], c[1] - a[1]) * Math.hypot(d[0] - c[0], d[1] - c[1]); };
  for (let e = 0; e < nw; e++) { if (!((w[2 + (e >> 3)] >> (e & 7)) & 1)) continue; const p = P[e], q = P[(e + 1) % nw], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 1 || [0.15, 0.5, 0.85].every((t) => built(p[0] + dx * t + dz / L * way, p[1] + dz * t - dx / L * way, b))) continue; const by = (c, s) => built(c[0] + dx * s / L - dz / L * way, c[1] + dz * s / L + dx / L * way, b); /* (the next house begins right there) */ out.push(p[0], p[1], q[0], q[1], way, (away(e) && !by(p, -1) ? 1 : 0) + (away((e + 1) % nw) && !by(q, 1) ? 2 : 0)); } }
writeFileSync(to, new Uint8Array(new Float32Array(out).buffer)); console.log(n, 'buildings with shops,', out.length / 6, 'street walls;', odd, 'not as their file says');

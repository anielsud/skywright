#!/usr/bin/env node
/* How much sidewalk there is before each wall to a street of New York's low buildings without shops, so that a stoop runs straight out only where there is room for it (kern/cityRelief.h stoop): written into
   <squares>/buildings.gz (kern/cityFit.h FC_room; run again, it does the same again):
     node --import ./tools/test/node/setup.mjs tools/bake/stoops.mjs assets/real/nyc/squares W        (W: any folder; what the roads are is left in it: W/hard.bin)
   After shops.mjs, and again after the squares have been baked anew; before farcity.mjs and the index. From the wall straight out, every metre along it but for its ends, to the first road or kerb as high as the house
   stands (a road overhead or in a tunnel is none): the least of them. Only as much is said as makes a difference there (said): the rest would only make the file bigger */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { readRec } from '../../src/cityBuild.js';
import { CityFits } from '../../src/cityFits.js';
import { ROOM, SHOPS, WALLS, fitsBytes, joined, split } from './fitCols.mjs';

const [dir, W] = process.argv.slice(2), here = (f) => fileURLToPath(new URL(f, import.meta.url)); if (!W) { console.error('usage: stoops.mjs <squares folder> <work folder>'); process.exit(2); }
const G = 2, CUT = 4, GONE = 16, PLAIN = 16384, SIDE = 400, CELL = 4, NC = SIDE / CELL, REACH = 7.75, STEP = 1, OUT = 0.25, LEVEL = 4, LEAST = 4, HIGH = 24;
const city = gunzipSync(readFileSync(here('../../assets/real/nyc/city.bin.gz'))), hl = city.readUInt32LE(4), H = JSON.parse(city.subarray(8, 8 + hl)), at0 = city.byteOffset + 8 + hl, U = new Uint16Array(city.buffer.slice(at0, at0 + ((city.length - 8 - hl) & ~1))), S = new Int16Array(U.buffer);
const file = `${dir}/buildings.gz`, F = new CityFits(new Uint8Array(readFileSync(file)), file).of(H), fits = H.tiles.map((_, i) => split(F, i)), area = (P) => P.reduce((A, [x, z], e) => { const q = P[(e + 1) % P.length]; return A + x * q[1] - q[0] * z; }, 0);
/* (kern/cityBuild.h simplify, footprint, as in shopfronts.mjs) */
function simple(P, tol) { let Q = P.filter(([x, z], i) => { const a = P[i ? i - 1 : P.length - 1]; return Math.hypot(x - a[0], z - a[1]) > 0.25; }); if (Q.length > 3) for (let pass = 0; pass < 2 && Q.length > 3; pass++) { const w = [], n = Q.length; for (let i = 0; i < n; i++) { const a = w.length ? w[w.length - 1] : Q[n - 1], b = Q[i], c = Q[(i + 1) % n], ex = c[0] - a[0], ez = c[1] - a[1], L = Math.hypot(ex, ez) || 1; if (Math.abs((b[0] - a[0]) * ez - (b[1] - a[1]) * ex) / L > tol || n - (i - w.length) <= 3) w.push(b); } Q = w; } return area(Q) < 0 ? Q.reverse() : Q; }
const said = (v) => (v < 10 ? 1 : v < 22 ? 10 : v > 27 ? 31 : v); /* (quarters of a metre: no stoop; one along the wall; either, as the ground falls; straight out) */
const homes = [], squares = new Set(); let odd = 0;
H.tiles.forEach((t, i) => { const cx = H.x0 + (t[0] + 0.5) * H.tile, cz = H.z0 + (t[1] + 0.5) * H.tile; let o = t[2];
  for (let k = 0; k < t[3] + t[4]; k++) { const R = readRec(U, S, o, H.q, cx, cz, {}); o = R.next; const f = fits[i][k]; if (!f || !(f.m & WALLS)) continue; f.c[ROOM] = Buffer.from([0]); if (f.m & GONE || f.c[SHOPS][0] > 2 || R.top > HIGH) continue;
    let P; if (f.m & CUT) { const b = f.c[2], m = b.readUInt16LE(0), ox = Math.round(cx * 100), oz = Math.round(cz * 100); let x = 0, z = 0; P = []; for (let e = 0; e < m; e++) { if (e) { x += b.readInt16LE(10 + (e - 1) * 4); z += b.readInt16LE(12 + (e - 1) * 4); } else { x = b.readInt32LE(2); z = b.readInt32LE(6); } P.push([(ox + x) / 100, (oz + z) / 100]); } } else P = simple(R.P, k < t[3] ? 0.35 : 0.5);
    const w = f.c[7], nw = w.readUInt16LE(0); if (nw !== P.length) { odd++; continue; } const g = f.m & G ? [0, 2].map((e) => f.c[1].readInt16LE(e) / (f.m & PLAIN ? 100 : 4)) : [0, 0], E = []; for (let e = 0; e < nw; e++) if ((w[2 + (e >> 3)] >> (e & 7)) & 1) E.push(e);
    homes.push({ P, f, E, way: area(P) > 0 ? 1 : -1, y: (R.g0 + g[0] + R.g1 + g[1]) / 2 }); for (const e of E) { const [x, z] = P[e]; for (const a of [-20, 20]) for (const c of [-20, 20]) squares.add(Math.floor((x + a) / SIDE) + '_' + Math.floor((z + c) / SIDE)); } } });
// ---- the roads and kerbs of those squares, by cells
mkdirSync(W, { recursive: true }); const L = [...squares].filter((k) => existsSync(`${dir}/n/${k}.gz`)).sort(); writeFileSync(`${W}/squares.bin`, new Uint8Array(new Int32Array(L.flatMap((k) => k.split('_').map(Number))).buffer));
execFileSync('sh', [here('squares.sh'), dir, '--hard', `${W}/hard.bin`, '--of', `${W}/squares.bin`], { stdio: 'inherit' }); const raw = readFileSync(`${W}/hard.bin`), D = new Int32Array(raw.buffer, raw.byteOffset, raw.length >> 2), grid = new Map(), at = new Map(); let q = 0;
for (const k of L) { at.set(k, q); q += 1 + D[q] * 10; q += 1 + D[q] * 10; } if (q !== D.length) throw new Error('hard.bin is of other squares');
const cells = (k) => { let g = grid.get(k); if (g !== undefined) return g; g = null; if (at.has(k)) { const o = at.get(k); g = Array.from({ length: NC * NC }, () => []); for (let i = 0, p = o + 1; i < D[o]; i++, p += 10) { const c = (v) => Math.max(0, Math.min(NC - 1, Math.floor(v / 100 / CELL))), X = [D[p + 1], D[p + 4], D[p + 7]], Z = [D[p + 3], D[p + 6], D[p + 9]]; if ((X[1] - X[0]) * (Z[2] - Z[0]) === (X[2] - X[0]) * (Z[1] - Z[0])) continue; for (let a = c(Math.min(...X)); a <= c(Math.max(...X)); a++) for (let b = c(Math.min(...Z)); b <= c(Math.max(...Z)); b++) g[a * NC + b].push(p); } } grid.set(k, g); if (grid.size > 400) grid.delete(grid.keys().next().value); return g; };
const road = (x, z, y) => { const a = Math.floor(x / SIDE), c = Math.floor(z / SIDE), g = cells(a + '_' + c); if (!g) return false; const X = (x - a * SIDE) * 100, Z = (z - c * SIDE) * 100;
  for (const p of g[Math.min(NC - 1, Math.floor(X / 100 / CELL)) * NC + Math.min(NC - 1, Math.floor(Z / 100 / CELL))]) { if (Math.abs(D[p + 2] / 100 - y) > LEVEL) continue; const s = (i, j) => (D[p + j] - D[p + i]) * (Z - D[p + i + 2]) - (D[p + j + 2] - D[p + i + 2]) * (X - D[p + i]), u = s(1, 4), v = s(4, 7), w = s(7, 1); if ((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) return true; } return false; };
const n = { houses: homes.length, walls: 0, tight: 0, odd }, hist = {};
for (const h of homes) { const q = h.E.map((e) => { const p = h.P[e], r = h.P[(e + 1) % h.P.length], dx = r[0] - p[0], dz = r[1] - p[1], l = Math.hypot(dx, dz); if (l < LEAST) return 31; n.walls++; const nx = dz / l * h.way, nz = -dx / l * h.way; let m = REACH;
    for (let s = 1; s <= l - 1; s += STEP) for (let d = OUT; d < m; d += OUT) if (road(p[0] + dx * s / l + nx * d, p[1] + dz * s / l + nz * d, h.y)) { m = d; break; } const v = Math.max(1, Math.round(m / 0.25)); hist[Math.floor(v / 4)] = (hist[Math.floor(v / 4)] || 0) + 1; return said(v); });
  if (q.every((v) => v === 31)) h.f.c[ROOM] = Buffer.from([1]); else { h.f.c[ROOM] = Buffer.from([2, ...q]); n.tight++; } }
const parts = [], tiles = []; H.tiles.forEach((_, i) => { const p = joined(fits[i]); parts.push(p); tiles.push(p.length, F.hdr.tiles[i * 3 + 1], F.hdr.tiles[i * 3 + 2]); }); const z = fitsBytes(F.hdr, parts, tiles); writeFileSync(file, z); console.log(JSON.stringify(n), 'walls by whole metres to the road:', JSON.stringify(hist), z.length + ' bytes');

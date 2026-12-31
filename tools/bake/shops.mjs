#!/usr/bin/env node
/* Which buildings have shops, and which (#876 step 4): written into <squares>/buildings.gz (kern/cityFit.h FC_shop; run again, it does the same again):
     node --import ./tools/test/node/setup.mjs tools/bake/shops.mjs assets/real/nyc/squares [--city assets/real/nyc/city.bin.gz] [--of tools/bake/shops_nyc.json.gz]
   After looks.mjs, before feet.mjs, farcity.mjs and the index. Each of the records' shops (tools/bake/shops.py) goes to the building it is in, or the nearest with a wall to a street; two records of one shop are one.
   A building on a lot with shop floors and no shop known has some of a kind left to chance; any other in the city has none; outside it nothing is said (kern/wallKinds.h: by chance) */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { inside, readRec } from '../../src/cityBuild.js';
import { CityFits } from '../../src/cityFits.js';
import { SHOPS, WALLS, fitsBytes, joined, split } from './fitCols.mjs';

const args = process.argv.slice(2), opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d), dir = args[0], here = (f) => fileURLToPath(new URL(f, import.meta.url)), GONE = 16, REACH = 14, SAME = 9, MOST = 40, GROCERY = 2, DELI = 1;
if (!dir) { console.error('usage: shops.mjs <squares folder> [--city <city.bin.gz>] [--of <shops.json.gz>]'); process.exit(2); }
const city = gunzipSync(readFileSync(opt('--city', here('../../assets/real/nyc/city.bin.gz')))), hl = city.readUInt32LE(4), H = JSON.parse(city.subarray(8, 8 + hl)), words = city.buffer.slice(city.byteOffset + 8 + hl, city.byteOffset + 8 + hl + ((city.length - 8 - hl) & ~1)), U = new Uint16Array(words), S = new Int16Array(words);
const file = `${dir}/buildings.gz`, F = new CityFits(new Uint8Array(readFileSync(file)), file).of(H), D = JSON.parse(gunzipSync(readFileSync(opt('--of', here('shops_nyc.json.gz'))))), near = new Set(); for (let i = 0; i < D.near.length; i += 2) near.add(D.near[i] + ',' + D.near[i + 1]);
// ---- the buildings with walls to a street
const C = 40, G = new Map(), all = [], fits = H.tiles.map((_, i) => split(F, i));
H.tiles.forEach((t, i) => { const cx = H.x0 + (t[0] + 0.5) * H.tile, cz = H.z0 + (t[1] + 0.5) * H.tile; let o = t[2]; for (let k = 0; k < t[3] + t[4]; k++) { const R = readRec(U, S, o, H.q, cx, cz, {}); o = R.next; const f = fits[i][k]; if (!f || !(f.m & WALLS) || f.m & GONE) continue;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of R.P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } const mid = [(x0 + x1) / 2, (z0 + z1) / 2], b = { P: R.P, f, box: [x0, x1, z0, z1], city: near.has(Math.floor(mid[0] / 100) + ',' + Math.floor(mid[1] / 100)), low: R.flags & 1 && R.mh > 0.5, shops: [], lot: false }; all.push(b);
  if (!b.low) for (let a = Math.floor(x0 / C); a <= Math.floor(x1 / C); a++) for (let c = Math.floor(z0 / C); c <= Math.floor(z1 / C); c++) { const g = a * 100000 + c; if (!G.has(g)) G.set(g, []); G.get(g).push(b); } } });
const toEdge = (P, x, z) => { let m = Infinity; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], ex = q[0] - p[0], ez = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez || 1))); m = Math.min(m, Math.hypot(x - p[0] - ex * t, z - p[1] - ez * t)); } return m; };
const at = (x, z) => { let best = null, d = REACH; const a = Math.floor(x / C), c = Math.floor(z / C); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of G.get((a + i) * 100000 + c + j) || []) { const [x0, x1, z0, z1] = b.box; if (x < x0 - d || x > x1 + d || z < z0 - d || z > z1 + d) continue; const e = inside(b.P, x, z) ? 0 : toEdge(b.P, x, z); if (e < d) { d = e; best = b; } } return best; };
// ---- the shops, the surest records first
const n = { placed: 0, twice: 0, far: 0, has: 0, chance: 0, none: 0, silent: 0 }, FOOD = new Set([3, 4, 5, 10]);
for (let i = 0; i < D.shops.length; i += 3) { const k = D.shops[i], x = D.shops[i + 1] / 10, z = D.shops[i + 2] / 10, b = at(x, z); if (!b) { n.far++; continue; } if (b.shops.length >= MOST || b.shops.some((s) => (s[0] === k || (FOOD.has(s[0]) && FOOD.has(k)) || (s[0] <= GROCERY && k <= GROCERY)) && Math.hypot(s[1] - x, s[2] - z) < SAME)) { n.twice++; continue; } b.shops.push([k, x, z]); n.placed++; }
for (let i = 0; i < D.stands.length; i += 2) { const x = D.stands[i] / 10, z = D.stands[i + 1] / 10, b = at(x, z); if (b && b.shops.length < MOST && !b.shops.some((s) => s[0] <= GROCERY)) b.shops.push([DELI, x, z]); }
for (let i = 0; i < D.lots.length; i += 2) { const b = at(D.lots[i] / 10, D.lots[i + 1] / 10); if (b) b.lot = true; }
const i8 = (v) => Math.max(-127, Math.min(127, Math.round(v)));
for (const b of all) { let q; if (!b.city) { q = [0]; n.silent++; } else if (b.shops.length) { q = [2 + b.shops.length, ...b.shops.flatMap(([k, x, z]) => [k, i8(x - b.P[0][0]), i8(z - b.P[0][1])])]; n.has++; } else if (b.lot) { q = [3, 0, 0, 0]; n.chance++; } else { q = [1]; n.none++; } b.f.c[SHOPS] = Buffer.from(q.map((v) => v & 255)); }
const parts = [], tiles = []; H.tiles.forEach((_, i) => { const p = joined(fits[i]); parts.push(p); tiles.push(p.length, F.hdr.tiles[i * 3 + 1], F.hdr.tiles[i * 3 + 2]); }); const z = fitsBytes(F.hdr, parts, tiles); writeFileSync(file, z); console.log(JSON.stringify(n), z.length + ' bytes');

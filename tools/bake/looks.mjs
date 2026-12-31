#!/usr/bin/env node
/* One look for each building the map has in pieces, and no walls twice (#876):
     node tools/bake/looks.mjs assets/real/nyc/squares [--city assets/real/nyc/city.bin.gz] [--of tools/bake/looks_nyc.json.gz]
   After fits.mjs and fits_keep.mjs, before farcity.mjs and the index: written into <squares>/buildings.gz (run again, it does the same again). A piece chose its walls by its own corner and height, so
   one tower could be brick, glass and stone in stripes. Here:
   - which pieces are one building: those in the same outline (--of: looks_osm.py), or in (or under) a building of city.bin that is still there with them, or, with neither, those standing on one another or wall to wall;
   - what it is as a whole (kern/cityFit.h Whole): the outline's year, use, material and colour; where it has none, what a good part of its pieces' bulk has. A piece keeps a material or colour of its own,
     which someone gave it on purpose;
   - the famous ones are what they are in life (FAMOUS, below), and old SoHo has its cast-iron fronts;
   - a piece the streets' bake let down to the ground for want of one right under it stops on what it stands on;
   - a piece, or the building round them, that is wholly inside another of them from the ground to its top is left out. */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { hash, inside, readRec } from '../../src/cityBuild.js';
import { CityFits } from '../../src/cityFits.js';
import { LOOK, LOOK_LEN, NONE, fitsBytes, joined, split } from './fitCols.mjs';

const GONE = 16, OVER = 8, BASE = 2048, DENSE = 512, MATERIAL = 4 | 8 | 16 | 32 | 64, COLOUR = 128, SPEAKS = 0.1; // (SPEAKS: how much of a building's bulk must be of a material, or a colour, for all of it to be: a few glass dormers don't make a glass hotel)
const args = process.argv.slice(2), opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d), dir = args[0], here = (f) => fileURLToPath(new URL(f, import.meta.url));
if (!dir) { console.error('usage: node tools/bake/looks.mjs <squares folder> [--city <city.bin.gz>] [--of <looks.json.gz>]'); process.exit(2); }
const city = gunzipSync(readFileSync(opt('--city', here('../../assets/real/nyc/city.bin.gz')))), hl = city.readUInt32LE(4), H = JSON.parse(city.subarray(8, 8 + hl)), words = city.buffer.slice(city.byteOffset + 8 + hl, city.byteOffset + 8 + hl + ((city.length - 8 - hl) & ~1)), U = new Uint16Array(words), S = new Int16Array(words);
const file = `${dir}/buildings.gz`, F = new CityFits(new Uint8Array(readFileSync(file)), file).of(H), area = (P) => Math.abs(P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
const boxOf = (P) => { const b = [Infinity, -Infinity, Infinity, -Infinity]; for (const [x, z] of P) { b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], z); } return b; };
const holds = (o, x, z) => x >= o.box[0] && x <= o.box[1] && z >= o.box[2] && z <= o.box[3] && inside(o.P, x, z) && !(o.holes || []).some((h) => inside(h, x, z));
// points spread evenly over a footprint (some 60; at least its middle)
function points(o) { const [x0, x1, z0, z1] = o.box, d = Math.max(0.4, Math.sqrt(area(o.P) / 60)), Q = []; for (let x = x0 + d / 2; x < x1; x += d) for (let z = z0 + d / 2; z < z1; z += d) if (holds(o, x, z)) Q.push([x, z]); return Q.length ? Q : [[o.P.reduce((s, p) => s + p[0], 0) / o.P.length, o.P.reduce((s, p) => s + p[1], 0) / o.P.length]]; }
const grid = (L, C = 100) => { const G = new Map(); for (const o of L) for (let i = Math.floor(o.box[0] / C); i <= Math.floor(o.box[1] / C); i++) for (let j = Math.floor(o.box[2] / C); j <= Math.floor(o.box[3] / C); j++) { const k = i + ',' + j; if (!G.has(k)) G.set(k, []); G.get(k).push(o); } return (x, z) => G.get(Math.floor(x / C) + ',' + Math.floor(z / C)) || []; };
const share = (Q, o) => Q.reduce((n, [x, z]) => n + holds(o, x, z), 0) / Q.length;

// how much of P's edge lies along Q's (m)
const wall = (P, Q) => { let n = 0; P.forEach((a, i) => { const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) return; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; Q.forEach((c, k) => { const d = Q[(k + 1) % Q.length], off = (p) => Math.abs((p[0] - a[0]) * uz - (p[1] - a[1]) * ux), at = (p) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uz; if (off(c) < 0.3 && off(d) < 0.3) n += Math.max(0, Math.min(L, Math.max(at(c), at(d))) - Math.max(0, Math.min(at(c), at(d)))); }); }); return n; };
// ---- what there is
const fits = H.tiles.map((_, i) => split(F, i)), all = [], pieces = [];
H.tiles.forEach((t, i) => {
  const cx = H.x0 + (t[0] + 0.5) * H.tile, cz = H.z0 + (t[1] + 0.5) * H.tile, n = t[3] + t[4]; let o = t[2]; while (fits[i].length < n) fits[i].push(null);
  for (let k = 0; k < n; k++) {
    const R = readRec(U, S, o, H.q, cx, cz, {}); o = R.next; R.holes = R.holes.filter((h) => h.length > 2); const f = fits[i][k]; if (f && f.m & LOOK) { f.m &= ~LOOK; f.c[0] = Buffer.from([f.m & 255, f.m >> 8]); f.c[10] = Buffer.alloc(0); }
    const A = area(R.P), top = R.top > 0 ? R.top : R.lv > 0 ? R.lv * 3.2 + 1 : A > 400 ? 12 : 9.5, b = { ...R, i, k, f, A, top, tall: k < t[3], box: boxOf(R.P), part: R.flags & 1 }; b.gone = f && f.m & GONE; b.base = f && f.m & BASE ? f.c[6].readInt32LE(0) / 100 : b.part ? R.mh : 0; b.top = Math.max(b.top, (b.part ? R.mh : 0) + 2.5); all.push(b); if (b.part) pieces.push(b);
  }
});
// ---- which are one building
const whole = JSON.parse(gunzipSync(readFileSync(opt('--of', here('looks_nyc.json.gz'))))).map((q) => { const P = []; for (let k = 5; k < q.length; k += 2) P.push([q[k] / 10, q[k + 1] / 10]); return { P, box: boxOf(P), A: area(P), kind: q[0], mat: q[1], col: q[2], date: q[3], top: q[4] / 4 }; });
const near = grid(whole), kept = grid(all.filter((b) => !b.part && !b.gone)), byPiece = grid(pieces), groups = new Map(), join = (k, b) => { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); b.of = k; }, best = (L, Q, b) => L.filter((o) => o !== b && share(Q, o) >= 0.6).sort((p, q) => p.A - q.A)[0];
const rest = []; for (const b of pieces) { b.Q = points(b); const m = b.Q[b.Q.length >> 1], w = best(near(...m), b.Q, b) || best(kept(...m), b.Q, b); if (w) join(w, b); else rest.push(b); }
{ const up = new Map(rest.map((b) => [b, b])), top = (b) => { while (up.get(b) !== b) b = up.get(b); return b; }, loose = new Set(rest); for (const b of rest) for (const c of new Set(b.Q.flatMap((q) => byPiece(...q)))) if (c !== b && loose.has(c) && share(b.Q, c) >= 0.5) up.set(top(b), top(c));
  const around = grid(rest); for (const b of rest) for (const c of new Set(b.P.flatMap((q) => around(...q)))) if (c !== b && wall(b.P, c.P) > 3) up.set(top(b), top(c)); for (const b of rest) join(top(b), b); }
/* (a building of city.bin still there with its pieces: one of them) */
for (const [k, L] of [...groups]) { if (k.o !== undefined && !k.part) { L.push(k); k.Q ??= points(k); k.of = k; } }
const with_ = new Map(); for (const c of pieces) for (const b of new Set(c.Q.flatMap((q) => kept(...q)))) if (!b.of) { b.Q ??= points(b); if (share(c.Q, b) >= 0.5 || share(b.Q, c) >= 0.5) { if (!with_.has(b)) with_.set(b, new Map()); const M = with_.get(b); M.set(c.of, (M.get(c.of) || 0) + share(b.Q, c) * b.A); } }
for (const [b, M] of with_) join([...M].sort((p, q) => q[1] - p[1])[0][0], b); /* (with the pieces that stand on most of it) */

// ---- the famous ones, as they are in life: where, which wall (kern/wallKinds.h MADE's letter), its colour (0xrrggbb, as light; null: by chance). [lat, lon, wall, colour, name]
const FAMOUS = [
  [40.7646, -73.9744, 'L', 0xf6f2e6, 'Plaza Hotel'], [40.7484, -73.9857, 'L', 0xd8ccb8, 'Empire State Building'], [40.7516, -73.9755, 'L', 0xdcdcd8, 'Chrysler Building'], [40.7411, -73.9897, 'L', 0xe0d0b0, 'Flatiron Building'],
  [40.7124, -74.0083, 'L', 0xeee6d4, 'Woolworth Building'], [40.7590, -73.9794, 'L', 0xd6ccb8, '30 Rockefeller Plaza'], [40.7805, -73.9820, 'L', 0xe8dcc4, 'Ansonia'], [40.7585, -73.9722, 'Z', 0xb08058, 'Seagram Building'],
  [40.7596, -73.9729, 'G', 0x7cb4ac, 'Lever House'], [40.7489, -73.9680, 'G', 0x88b8b0, 'UN Secretariat'], [40.7533, -73.9766, 'A', 0xdcd8cc, 'MetLife Building'], [40.7530, -73.9785, 'S', 0xb8ccd4, 'One Vanderbilt'],
  [40.7616, -73.9719, 'A', 0xf2f2ee, '432 Park Avenue'], [40.7664, -73.9810, 'S', 0xa8c0d0, 'Central Park Tower'], [40.7655, -73.9790, 'S', 0x7898c0, 'One57'], [40.7130, -74.0132, 'S', 0xa8c4d8, 'One World Trade Center'],
  [40.7133, -74.0120, 'S', 0xb0c8d8, '7 World Trade Center'], [40.7109, -74.0116, 'S', 0xa0b8c8, '3 World Trade Center'], [40.7104, -74.0119, 'S', 0xb8ccd8, '4 World Trade Center'], [40.7555, -73.9847, 'S', 0xb4ccd4, 'Bank of America Tower'],
  [40.7585, -73.9704, 'R', 0xe4e6e6, 'Citigroup Center'], [40.7580, -73.9691, 'R', 0x9c5844, 'Lipstick Building'], [40.7624, -73.9738, 'Z', 0x8c7050, 'Trump Tower'], [40.7685, -73.9830, 'S', 0x8898a4, 'Deutsche Bank Center'],
  [40.7655, -73.9636, 'W', 0xeceeea, 'Manhattan House'], [40.7515, -74.0068, 'R', 0xb06844, 'Starrett-Lehigh Building'], [40.7637, -73.9752, 'Z', 0x5c5c5c, 'Solow Building'], [40.7539, -74.0007, 'S', 0xa4bccc, '30 Hudson Yards'], [40.7220, -73.9990, 'I', 0xe8dcc0, 'Haughwout Building'],
];
const WALL = 'BNLATGWPIFRSZD', TOLD = (c) => (WALL.indexOf(c) + 1) << 11, NORTH = (32 * Math.PI) / 180, place = (lat, lon) => { const k = (Math.PI / 180) * 6371008.8, e = (lon + 73.8774) * k * Math.cos((40.7773 * Math.PI) / 180), n = (lat - 40.7773) * k; return [e * Math.cos(NORTH) - n * Math.sin(NORTH), -(e * Math.sin(NORTH) + n * Math.cos(NORTH))]; }; /* (as looks_osm.py local) */
const SOHO = [[40.7215, -74.0046], [40.7270, -74.0002], [40.7250, -73.9960], [40.7195, -74.0001], [40.7190, -74.0018]].map((p) => place(...p)), told = new Map(), standing = grid(all.filter((b) => !b.gone)), to565 = (c) => (((c >> 16) * 31 / 255 + 0.5) << 11) | ((((c >> 8) & 255) * 63 / 255 + 0.5) << 5) | (((c & 255) * 31 / 255 + 0.5) | 0);
const own = (b) => { if (!b.of) { b.Q ??= points(b); join(b, b); } return b.of; };
for (const [lat, lon, c, col, name] of FAMOUS) { const [x, z] = place(lat, lon); let b = null, r = 0; for (; !b && r <= 40; r += 5) for (let k = 0; k < (r ? 12 : 1); k++) for (const q of standing(x + r * Math.cos(k * Math.PI / 6), z + r * Math.sin(k * Math.PI / 6))) if (holds(q, x + r * Math.cos(k * Math.PI / 6), z + r * Math.sin(k * Math.PI / 6)) && (!b || q.top > b.top)) b = q; if (!b) { console.warn('not there: ' + name); continue; } const g = own(b); told.set(g, { c, col }); console.log(`${name}: ${groups.get(g).length} pieces, ${Math.round(Math.max(...groups.get(g).map((q) => q.top)))} m`); }
let iron = 0; for (const b of all) { if (b.gone || (b.of && told.has(b.of))) continue; const m = b.P[0], date = (b.flags >> 8) & 7; if (date > 2 || b.top < 11 || b.top > 34 || b.A < 90 || !inside(SOHO, m[0], m[1]) || b.flags & (MATERIAL | COLOUR)) continue; const h = hash(b.o, 31); if (h > 0.75) continue; told.set(own(b), { c: h < 0.6 ? 'I' : 'F', col: null }); iron++; }
console.log(`${iron} old fronts in SoHo`);

// ---- as a whole, and a piece's place in it
const nums = { buildings: 0, pieces: 0, dated: 0, stripes: 0, stopped: 0, gone: 0 }, most = (L, key, least = 0) => { const W = new Map(); let all = 0; for (const b of L) { const k = key(b), v = b.A * Math.max(1, b.top - b.base); all += v; if (k) W.set(k, (W.get(k) || 0) + v); } const [k, v] = [...W].sort((p, q) => q[1] - p[1] || p[0] - q[0])[0] || [0, 0]; return v >= least * all ? k : 0; };
const put = (b, bit, c, buf) => { b.f ??= fits[b.i][b.k] = { m: NONE.m, c: NONE.c.map((q) => Buffer.from(q)) }; b.f.m |= bit; b.f.c[0] = Buffer.from([b.f.m & 255, b.f.m >> 8]); if (buf) b.f.c[c] = buf; };
for (const [w, L0] of groups) {
  const L = L0.filter((b) => !b.gone); if (!L.length) continue; L.sort((a, b) => b.A * b.top - a.A * a.top || a.o - b.o); const W = w.o === undefined ? w : null, plain = L.find((b) => !b.part);
  // walls twice: a piece on another stops there; one inside another isn't there
  for (const b of L) if (b.part && b.mh > 0.5 && b.base < b.mh - 0.01 && b.f?.m & BASE) { let y = Infinity; for (const q of b.Q) { let t = 0; for (const c of L) if (c !== b && c.top <= b.mh + 1 && c.top > t && holds(c, ...q)) t = c.top; y = Math.min(y, t); } if (y > b.base + 0.5 && y < b.top - 2.5) { const B = Buffer.alloc(4); B.writeInt32LE(Math.round(y * 100)); put(b, BASE, 6, B); b.base = y; nums.stopped++; } }
  const flat = (b) => b.roof === 0 || b.roof === 11, free = (b) => !(b.f && b.f.m & OVER), edge = (b, c) => b.P.every(([x, z]) => holds(c, x, z) || c.P.some((p, i) => { const q = c.P[(i + 1) % c.P.length], ex = q[0] - p[0], ez = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(x - p[0] - ex * t, z - p[1] - ez * t) < 0.35; }));
  for (let i = L.length - 1; i > 0; i--) { const b = L[i]; if (!free(b)) continue; if (L.some((c, j) => j !== i && !c.out && free(c) && flat(c) && c.base <= Math.max(b.base, 0.5) && c.top >= b.top - 0.3 && share(b.Q, c) > 0.98 && edge(b, c))) b.out = true; }
  for (const plain of L) if (!plain.part && free(plain) && !plain.out) { const up = L.filter((c) => c.part && !c.out && flat(c) && c.base < 0.5 && c.top >= plain.top - 1); if (plain.Q.every((q) => up.some((c) => holds(c, ...q)))) plain.out = true; }
  for (const b of L) if (b.out) { put(b, GONE); nums.gone++; }
  // its look
  const D = L.filter((b) => !b.out); const say = told.get(w); if (D.length < 2 && !(D.length && ((W && (W.date > 0 || W.mat > 0)) || say))) continue; const lead = D[0], mat = W && W.mat > 0 ? 1 << W.mat : most(D, (b) => b.flags & MATERIAL, SPEAKS), date = W && W.date > 0 ? W.date : plain ? (plain.flags >> 8) & 7 : most(D, (b) => (b.flags >> 8) & 7);
  const said = W && W.col >= 0 ? W.col + 1 : most(D.filter((b) => !(b.flags & MATERIAL) || (b.flags & MATERIAL) === mat), (b) => (b.flags & COLOUR ? b.col + 1 : 0), SPEAKS), kind = W && W.kind !== 7 ? W.kind : most(D, (b) => b.kind + 1) - 1, A = Math.min(65535, Math.round(W ? W.A : lead.A)), high = Math.max(...D.map((b) => b.top));
  const common = (D.some((b) => b.tall) ? 1 : 0) | (D.some((b) => b.f && b.f.m & DENSE) ? 2 : 0) | (date << 8); nums.buildings++; nums.dated += date > 0;
  for (const b of D) {
    const own = say ? 0 : b.flags & MATERIAL, m = say ? 0 : own || mat, c = say ? (say.col === null ? 0 : to565(say.col) + 1) : b.flags & COLOUR ? b.col + 1 : own && own !== mat ? 0 : said, B = Buffer.alloc(LOOK_LEN); B.writeUInt32LE(lead.o, 0); B.writeUInt16LE(common | (say ? TOLD(say.c) : 0) | m | (c ? COLOUR : 0), 4); B.writeUInt16LE(c ? c - 1 : 0, 6); B.writeInt16LE(Math.round(high * 4), 8); B.writeUInt16LE(A, 10); B.writeUInt16LE(kind, 12); put(b, LOOK, 10, B); nums.pieces++;
  }
}
const parts = fits.map((L, i) => (L.some(Boolean) ? joined(L) : Buffer.alloc(0))), tiles = parts.flatMap((p, i) => [p.length, F.hdr.tiles[i * 3 + 1], F.hdr.tiles[i * 3 + 2]]), z = fitsBytes({ ...F.hdr, v: 5 }, parts, tiles); writeFileSync(file, z);
console.log(`${nums.buildings} buildings of ${nums.pieces} pieces have one look each (${nums.dated} by their year); ${nums.stopped} pieces stop on the one below; ${nums.gone} inside another left out: ${(z.length / 1e6).toFixed(2)} MB`);

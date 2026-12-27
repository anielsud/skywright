// What a place's old roads leave behind them, for a place whose ground and lanes are squares (kern/roadside.h has the format and who reads it, tools/bake/SQUARES.md why):
//   node --import ./tools/test/node/setup.mjs tools/bake/roadside.mjs PLACE SETS       (tools/bake/layout_roadside.sh runs it, and packs what it leaves in SETS)
// assets/real/PLACE/roadside.bin.gz: the terrain's points the roads had levelled, the streets' lines, the plazas and where 'On the road' starts; and SETS/parts.bin.gz with SETS/<a>_<c>.bin.gz, the street lamps
// as a set of placed parts (tools/bake/parts.cpp). All of it is read off Worlds made the old way, of the old files, at each quality: nothing is worked out here.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { nodeWorld, squaresAt } from '../test/node/world.mjs';
import { WorldK } from '../../src/worldK.js';
import { heightGrid } from '../../src/fieldK.js';
import { roadStart } from '../../src/landStart.js';
import { roadsideKey, keep, REPO } from './stamps.mjs';

const [PLACE, SETS] = process.argv.slice(2); if (!SETS) { console.error('usage: roadside.mjs PLACE SETS (a folder for the lamps)'); process.exit(2); }
const same = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v, b[i])), die = (s) => { console.error(`${PLACE}: ${s}`); process.exit(1); }, dir = `${REPO}assets/real/${PLACE}/`;
const tiers = [], arrays = [], houses = [], feetOf = []; let lines = null, start = null, lamps = [];
for (const quality of ['low', 'medium', 'high', 'ultra']) {
  const { world: w } = await nodeWorld(PLACE, quality, { squares: true, old: true }), S = w.building.is, B = w.building, wl = w.waterLevel; if (!w.squares?.index.bed || w.aside) die('its ground must be squares, and its old files there (tools/bake/layout_squares.sh)');
  // ---- the ground: what the roads made of the natural heights, off the water's level as the game puts them (kern/placeStand.h beside)
  const t = [S.N, S.R], own = [[S.N, S.step, S._H], [S.R, S.st, S._Hh]].map(([n, sx, p], g) => {
    const W = n + 1, raw = new Float32Array(W * W), H = B.view(Float32Array, p, W * W), at = [], y = []; heightGrid(w, raw, { x0: -w.half, z0: -w.half, sx, ni: W, nj: W, snap: false }); let last = 0;
    for (let k = 0; k < W * W; k++) if (Math.fround(raw[k] < wl ? Math.min(raw[k], wl - 0.5) : Math.max(raw[k], wl + 0.3)) !== H[k]) { at.push(k - last); y.push(H[k]); last = k; } t.push(at.length); return [Uint32Array.from(at), Float32Array.from(y)];
  }).flat();
  { const { E } = WorldK.of(w), v = w.towns.grid.v, most = 1 << 17, p = E.halloc(most * 16) >>> 0, feet = [0, 1].map((grid) => { const n = E.vlFeet(v, grid, p); if (n > most) die('more houses than this has room for'); return new Float64Array(E.memory.buffer, p, n * 2).slice(); }), which = []; E.hfree(p);
    for (let i = 0; i < feet[0].length; i += 2) if (feet[0][i] !== feet[1][i] || feet[0][i + 1] !== feet[1][i + 1]) which.push(i / 2); houses.push(which.length); feetOf.push(Uint32Array.from(which), Float64Array.from(which.flatMap((i) => [feet[0][i * 2], feet[0][i * 2 + 1]]))); }
  const k = tiers.findIndex((q) => q[0] === t[0] && q[1] === t[1]); if (k < 0) { tiers.push(t); arrays.push(own); } else if (!own.every((a, i) => same(a, arrays[k][i]))) die(`${quality}: the same grids as another quality, but not the same ground`);
  // ---- the streets, whose points are the same at every quality
  const C = w.net.cols, L = w.net.roads, cm = (A) => Int32Array.from(A, (v) => { const c = Math.round(v * 100); if (c / 100 !== v) die(`${v}: not in whole cm`); return c; }), up = [];
  const how = Uint8Array.from(L, (r, q) => { const n = C.start[q + 1] - C.start[q], ends = [0, n - 1].map((e) => { for (let j = C.jStart[q]; j < C.jStart[q + 1]; j++) if (C.jj[j * 2] === e) return false; return !r.closed; }); return (r.closed ? 1 : 0) | (ends[0] ? 2 : 0) | (ends[1] ? 4 : 0) | (r.rail || r.minor ? 8 : 0); });
  L.forEach((r, q) => { const a = C.start[q], n = C.start[q + 1] - a; for (let i = 0; i < (r.closed ? n : n - 1); i++) { const e = a + i, j = a + ((i + 1) % n), f = C.pf[e] & C.pf[j]; if (f & 4 || (f & 1 && (C.y[e] + C.y[j]) / 2 - w.rawHeight((C.x[e] + C.x[j]) / 2, (C.z[e] + C.z[j]) / 2) > 5)) up.push(e); } });
  const now = [Uint16Array.from(L, (r, q) => C.start[q + 1] - C.start[q]), Uint16Array.from(cm(L.map((r) => r.width))), how, cm(C.x), cm(C.z), Uint32Array.from(up)]; if (now[1].some((c, q) => c / 100 !== L[q].width)) die('a road too wide');
  if (lines && !now.every((a, i) => same(a, lines[i]))) die(`${quality}: other streets than at another quality`); lines = now; const areas = w.net.areas, s = roadStart(w);
  const at = s ? [s.pos.x, s.pos.z, -Math.sin(s.heading), -Math.cos(s.heading), s.lane, s.dist] : null; if (start && JSON.stringify(start.at) !== JSON.stringify(at)) die(`${quality}: another start on the road`); start = { at, areas };
  // ---- the lamps: the most any quality has (Low builds only those near), at the heights they have on the squares, 0.2 m into the ground (kern/things.h posts)
  w.squares.E.squareReach(...Array(6).fill(1e6)); await squaresAt(w, 0, 0); /* (all of them) */
  { const U = w.roadGroup.userData, E = WorldK.of(w).E, all = []; if (U.start()) { E.rfKnown(U.f, 1); for (let g = 0; g < 500 && !U.update({ x: 0, y: 0, z: 0 }, 1e9, 1e6); g++); for (let i = 0; i < U.n; i++) { const n = new Float64Array(E.memory.buffer, E.rgTile(U.p, i) >>> 0, 8)[7]; if (n) { const P = new Float32Array(E.memory.buffer, E.rgPosts(U.p, i) >>> 0, n * 4); for (let q = 0; q < n; q++) all.push([P[q * 4], P[q * 4 + 1] - 0.2, P[q * 4 + 2], P[q * 4 + 3]]); } } } if (all.length > lamps.length) lamps = all; }
  console.log(`${quality}: ${t[2]} + ${t[3]} points levelled, ${houses.at(-1)} houses beside a road, ${lamps.length} lamps`); w.dispose();
}
// ---- the record
const { at, areas } = start, planes = (A) => { const n = A.length, o = new Uint8Array(n * 3); let last = 0; A.forEach((v, i) => { const d = v - last; last = v; if (d < -8388608 || d > 8388607) die('streets too far apart'); for (let e = 0; e < 3; e++) o[e * n + i] = d >> (8 * e); }); return o; };
const corners = areas.flatMap((a) => Array.from({ length: a.ring.length / 2 }, (_, i) => [a.ring[i * 2], a.ring[i * 2 + 1]])), list = [...arrays.flat(), ...feetOf, lines[0], lines[1], lines[2], planes(lines[3]), planes(lines[4]), lines[5], Uint8Array.from(areas, (a) => a.cls), Uint8Array.from(areas, (a) => a.surf), Uint32Array.from(areas, (a) => a.ring.length / 2), Float32Array.from(corners, (p) => p[0]), Float32Array.from(corners, (p) => p[1])];
let head = JSON.stringify({ v: 1, key: roadsideKey(dir), tiers, houses, roads: lines[0].length, points: lines[3].length, up: lines[5].length, plazas: areas.length, corners: corners.length, start: at }); while (new TextEncoder().encode(head).length % 4) head += ' ';
const text = Buffer.from(head), len = Buffer.alloc(4); len.writeUInt32LE(text.length); const out = gzipSync(Buffer.concat([len, text, ...list.flatMap((a) => [Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.alloc((4 - (a.byteLength % 4)) % 4)])]), { level: 9 }); writeFileSync(dir + 'roadside.bin.gz', out); keep();
// ---- the lamps as a set of parts: one post, the old roads' own (kern/stood.h lampPost), the same shape from far; its places by square
mkdirSync(SETS, { recursive: true }); const V = [], N = [], X = [], quad = (P, n) => { const o = V.length; for (const p of P) { V.push(p); N.push(n); } X.push(o, o + 1, o + 2, o, o + 2, o + 3); };
const box = (w, h, d, [x, y, z]) => { for (let e = 0; e < 3; e++) for (const s of [-1, 1]) { const h3 = [w / 2, h / 2, d / 2], u = (e + 1) % 3, v = (e + 2) % 3, n = [0, 0, 0]; n[e] = s; quad([[-s, -1], [s, -1], [s, 1], [-s, 1]].map(([a, b]) => { const p = [x, y, z]; p[e] += s * h3[e]; p[u] += a * h3[u]; p[v] += b * h3[v]; return p; }), n); } };
for (let k = 0; k < 6; k++) { const [a, b] = [k, k + 1].map((q) => (q * Math.PI) / 3), m = (a + b) / 2, p = (r, t, y) => [Math.sin(t) * r, y, Math.cos(t) * r], l = Math.hypot(1, 0.05 / 7.4); quad([p(0.12, a, -0.2), p(0.12, b, -0.2), p(0.07, b, 7.2), p(0.07, a, 7.2)], [Math.sin(m) / l, 0.05 / 7.4 / l, Math.cos(m) / l]); }
box(0.08, 0.08, 1.5, [0, 7.15, 0.65]); box(0.28, 0.12, 0.6, [0, 7.05, 1.25]);
const packed = (o, ...parts) => { let t = JSON.stringify(o); const b = Buffer.from(t), h = Buffer.alloc(4); h.writeUInt32LE(b.length); return gzipSync(Buffer.concat([h, b, ...parts.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))]), { level: 9 }); }, whole = [0, V.length, 0, X.length];
writeFileSync(`${SETS}/parts.bin.gz`, packed({ kinds: ['roadlamp'], vertices: V.length, indexes: X.length, parts: { road_lamp: [whole, whole] } }, Int16Array.from(V.flatMap((p) => [...p.map((v) => Math.round(v * 1000)), 0])), Int8Array.from(N.flatMap((n) => [...n.map((v) => Math.round(v * 127)), 0])), Uint16Array.from(X)));
const by = new Map(); for (const l of lamps) { const k = `${Math.floor(l[0] / 400)}_${Math.floor(l[2] / 400)}`; if (!by.has(k)) by.set(k, []); by.get(k).push(l); }
const Q = JSON.parse(readFileSync(dir + 'squares.json', 'utf8')), there = new Set(); for (let i = 0; i < Q.n.length; i += 2) there.add(Q.n[i] + '_' + Q.n[i + 1]);
for (const [k, L] of by) { if (!there.has(k)) die(`${L.length} lamps on square ${k}, which has no file`); const [a, c] = k.split('_').map(Number), base = Math.floor(Math.min(...L.map((l) => l[1]))), turn = Math.PI * 2; writeFileSync(`${SETS}/${k}.bin.gz`, packed({ base, sets: [['road_lamp', L.length]] }, Uint16Array.from(L.flatMap(([x, y, z, t]) => [Math.round((x - a * 400) * 160), Math.round((y - base) * 160), Math.round((z - c * 400) * 160), Math.round(((((t % turn) + turn) % turn) / turn) * 65536) & 65535, 1000, 1000, 1000, 32768])))); }
console.log(`${PLACE}: roadside.bin.gz ${out.length} bytes: ${lines[0].length} roads, ${lines[3].length} points, ${lines[5].length} of them up, ${areas.length} plazas; ${lamps.length} lamps on ${by.size} squares`); process.exit(0);

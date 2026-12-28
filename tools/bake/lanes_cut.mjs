#!/usr/bin/env node
/* A place's old lanes, for tools/bake/lanes_ways.cpp to make its squares' ways of (tools/bake/layout_ways.sh runs both): the lane graph the game's traffic drives (src/roadLanes.js), the
   crossroads it puts lights on (src/signals.js: a city's only), and where the baked layout paints crossings (its junctions' circles).
     node --import ./tools/test/node/setup.mjs tools/bake/lanes_cut.mjs <id> <file>
     --round FOLDER [--own CELLS]: only those on the squares of FOLDER/n and in the cells of layout_cut.mjs --round's cells.json (what a city's squares are given of the old roads): a lane that goes on beyond is cut there,
   and `cuts` says at which of its ends (lanes_ways.cpp joins them to the city's own).
   The file: lists of f64, each after its length: LISTS below, in that order. Then <file>.names: the roads' names, a line each (the first empty: no name). */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { worldAt } from '../test/node/world.mjs';
import { roadLanes } from '../../src/roadLanes.js';
import { signalsOf } from '../../src/signals.js';
import { indexChunks } from '../../src/layout/format.js';

const [id, out] = process.argv.slice(2); if (!out) { console.error('usage: lanes_cut.mjs <place> <file>'); process.exit(2); }
globalThis.SKY_LAYOUT = true; const get = globalThis.fetch; /* (the place as it is without squares) */ globalThis.fetch = (u, o) => (/\/squares\.json$/.test(String(u?.url ?? u)) ? Promise.resolve(new Response('{"v":3,"n":[],"f":[],"t":[]}')) : get(u, o));
const { world: w } = await worldAt(id), L = roadLanes(w.net), c = L.col, C = L.C, lit = id === 'nyc' ? signalsOf(L) : null; globalThis.fetch = get; /* (as src/vehicles.js has it) */
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; }, slot = (k) => (k >= 0 ? k : L.top - k), KIND = { highway: 0, main: 1, street: 2 }, names = [''], of = new Map([['', 0]]), name = (s) => { if (!of.has(s)) { of.set(s, names.length); names.push(s); } return of.get(s); };
const rings = new Map(), lay = w.layout; if (lay) for (const e of indexChunks(lay.indexJson ?? JSON.parse((await import('node:fs')).readFileSync(new URL(`../../assets/real/${id}/layout/index.json`, import.meta.url), 'utf8')))) if (e.file) for (const j of lay.chunkAt(e.ix, e.iz).L.net.junctions) if (!j.lx) rings.set(`${j.x.toFixed(2)},${j.z.toFixed(2)}`, [j.x, j.z, j.r]);
/* only what lies on the squares there are, and in the cells: each stretch of a lane that is cut becomes a road of its own points, whose cut end is a node of its own */
function clip(I, folder, cells) {
  const S = new Set(readdirSync(`${folder}/n`).map((f) => /^(-?\d+)_(-?\d+)\.gz$/.exec(f)).filter(Boolean).map((m) => m[1] + ',' + m[2])), city = new Set(), M = new Map(), J = JSON.parse(readFileSync(new URL(`../../assets/real/${id}/squares.json`, import.meta.url), 'utf8')); for (let k = 0; k < J.n.length; k += 2) city.add(J.n[k] + ',' + J.n[k + 1]); if (cells && existsSync(cells)) for (const [i, j, ...y] of JSON.parse(readFileSync(cells, 'utf8'))) M.set(i + ',' + j, y);
  const on = (x, y, z) => { const k = Math.floor(x / 400) + ',' + Math.floor(z / 400); return city.has(k) ? !!M.get(Math.floor(x / 4) + ',' + Math.floor(z / 4))?.some((h) => Math.abs(h - y * 100) < 500) : S.has(k) && [[-6, 0], [6, 0], [0, -6], [0, 6]].every(([i, j]) => { const q = Math.floor((x + i) / 400) + ',' + Math.floor((z + j) / 400); return S.has(q) || city.has(q); }); }; /* (6 m: a lane is that far from its road's middle at most, and needs ground too) */
  const [n, R, slots0] = I.meta; let slots = slots0; const K = { road: [], a: [], b: [], fwd: [], piece: [], from: [], to: [], group: [] }, P = { start: [], x: [], y: [], z: [], on: [], width: [], oneway: [], kind: [], name: [] }, STEP = 1; let np = 0;
  const x = Array.from(I.x), y = Array.from(I.y), z = Array.from(I.z), f = Array.from(I.on); for (let q = 0; q < R; q++) { P.start.push(I.start[q]); for (const k of ['width', 'oneway', 'kind', 'name']) P[k].push(I[k][q]); } let end = I.start[R]; const more = [];
  for (let i = 0; i < n;) { const two = i + 1 < n && I.piece[i + 1] === I.piece[i], r = I.road[i], s0 = I.start[r], C = []; for (let k = I.a[i]; k <= I.b[i]; k++) C.push([x[s0 + k], y[s0 + k], z[s0 + k], f[s0 + k]]);
    /* (every STEP m along it: is that on them. A stretch of under SHORT m is none) */
    const Q = []; for (let k = 0; k + 1 < C.length; k++) { const [p, q] = [C[k], C[k + 1]], m = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]) / STEP)); for (let u = 0; u < m; u++) Q.push([p[0] + (q[0] - p[0]) * u / m, p[1] + (q[1] - p[1]) * u / m, p[2] + (q[2] - p[2]) * u / m, p[3], !u]); } Q.push([...C.at(-1), true]);
    const is = Q.map((p) => on(p[0], p[1], p[2])), SHORT = 12, L2 = two ? [i, i + 1] : [i], fw = L2.find((k) => I.fwd[k]) ?? null, na = fw !== null ? I.from[fw] : I.to[i], nb = fw !== null ? I.to[fw] : I.from[i];
    const add = (road, a, b, from, to) => { for (const k of L2) { K.road.push(road); K.a.push(a); K.b.push(b); K.fwd.push(I.fwd[k]); K.piece.push(np); K.from.push(I.fwd[k] ? from : to); K.to.push(I.fwd[k] ? to : from); K.group.push((I.fwd[k] ? to : from) < slots0 ? I.group[k] : -1); } np++; };
    if (is.every(Boolean)) add(r, I.a[i], I.b[i], na, nb);
    else for (let s = 0; s < Q.length;) { if (!is[s]) { s++; continue; } let e = s; while (e + 1 < Q.length && is[e + 1]) e++; const whole = [s === 0, e === Q.length - 1]; let l = 0; for (let k = s; k < e; k++) l += Math.hypot(Q[k + 1][0] - Q[k][0], Q[k + 1][2] - Q[k][2]); if (l >= SHORT) { const T = Q.slice(s, e + 1).filter((p, k, A) => !k || k === A.length - 1 || p[4]), road = P.width.length; P.start.push(end); for (const p of T) { x.push(p[0]); y.push(p[1]); z.push(p[2]); f.push(p[3]); } end += T.length; for (const k of ['width', 'oneway', 'kind', 'name']) P[k].push(I[k][r]); const node = (w, old) => { if (w) return old; I.cuts.push(slots); return slots++; }; const from = node(whole[0], na), to = node(whole[1], nb); add(road, 0, T.length - 1, from, to); } s = e + 1; }
    i += two ? 2 : 1; }
  P.start.push(end); const deg = new Array(slots).fill(0); for (let i = 0; i < K.road.length; i++) if (!i || K.piece[i] !== K.piece[i - 1]) { deg[K.from[i]]++; deg[K.to[i]]++; }
  /* (a crossroads that lost an arm has no lights any more; the others keep theirs) */
  const keep = I.key.map((k, j) => [k, j]).filter(([k]) => deg[k] >= 3 && deg[k] === I.deg[k]), lit = new Set(keep.map(([k]) => k)); K.group = K.group.map((g, i) => (lit.has(K.to[i]) ? g : -1)); I.at = keep.flatMap(([, j]) => Array.from(I.at.slice(j * 4, j * 4 + 4))); I.corner = keep.flatMap(([, j]) => Array.from(I.corner.slice(j * 2, j * 2 + 2))); I.key = keep.map(([k]) => k);
  const G = []; for (let k = 0; k < I.rings.length; k += 3) if (S.has(Math.floor(I.rings[k] / 400) + ',' + Math.floor(I.rings[k + 1] / 400)) && !city.has(Math.floor(I.rings[k] / 400) + ',' + Math.floor(I.rings[k + 1] / 400))) G.push(...I.rings.slice(k, k + 3)); I.rings = G;
  Object.assign(I, K, P, { x, y, z, on: f, deg, meta: [K.road.length, P.width.length, slots, keep.length] }); console.log(`${id}: ${K.road.length} of ${n} lanes on the squares round the city, ${I.cuts.length} ends where they are cut`);
}
const LISTS = {
  meta: [L.n, C.R, L.slots, lit?.n || 0], start: C.start, x: C.x, y: C.y, z: C.z, on: Array.from(C.pf, (v) => (v & 1 ? 1 : 0) | (v & 4 ? 2 : 0)), /* (each road's points; 1 a bridge's, 2 a tunnel's) */
  width: L.roads.map((r) => r.width), oneway: L.roads.map((r) => (r.oneway ? 1 : 0)), kind: L.roads.map((r) => KIND[r.kind] ?? 3), name: L.roads.map((r) => name(r.name || '')),
  road: c.road, a: c.a, b: c.b, fwd: c.fwd, piece: c.piece, from: Array.from(c.from, slot), to: Array.from(c.to, slot), deg: L.deg, group: lit ? lit.group : new Int8Array(L.n).fill(-1),
  key: lit ? Array.from(lit.key, slot) : [], at: lit ? lit.p : [], corner: lit ? lit.c : [], rings: [...rings.values()].flat(),
};
LISTS.cuts = []; if (arg('--round')) clip(LISTS, arg('--round'), arg('--own'));
const all = Object.values(LISTS), F = new Float64Array(all.reduce((n, l) => n + l.length + 1, 0)); let o = 0; for (const l of all) { F[o++] = l.length; F.set(l, o); o += l.length; }
writeFileSync(out, new Uint8Array(F.buffer)); writeFileSync(out + '.names', names.join('\n') + '\n'); console.log(`${id}: ${L.n} lanes, ${(L.n ? L.cum[L.n - 1] / 1000 : 0).toFixed(1)} km, ${lit?.n || 0} crossroads with lights, ${rings.size} junctions, ${names.length - 1} names`); process.exit(0);

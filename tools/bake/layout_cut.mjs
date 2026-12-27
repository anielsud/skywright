#!/usr/bin/env node
/* A place's baked road layout (assets/real/<id>/layout) as 400 m squares, the first half: the triangles the game itself makes of every chunk (src/layout/mesh.js, fine), its bridges, its
   retaining walls and its painted lines, cut at the squares' borders. tools/bake/layout_squares.sh runs this, then layout_squares.cpp (near and far, as tools/bake/squares.cpp reads them).
     node --import ./tools/test/node/setup.mjs tools/bake/layout_cut.mjs <id> <folder>      writes <folder>/<a>_<c>.cut, all whole numbers of 32 bits:
        how many triangles, how many lines, how many streets and tracks; a triangle: x y z of each corner, kind; a line: how many points, yellow or not, its width; x y z of each;
        a street or track that a pavement's slabs or its own ruts follow: how many points, is it a track, half as wide; x z of each       (cm; x and z in the square, y over the sea)
   Which squares: those where the layout is anything but the natural ground (a road, a pavement, a bank, a bridge) are cut, and stored. Those where its natural ground, finer than the terrain's
   grid, is over UNLIKE m from the terrain (under more than DEEP m of water nobody sees which), and one all round each stored one, are made in the game (kern/bare.h): <folder>/made.json { made, rim (only for that second reason: src/bare.js) }, [a, c] each, and creases (kern/bare.h).
   So a stored square never lies beside the terrain. The rest of the place is the terrain's.
     --round: the land round a city that has squares of its own, made of other data (assets/real/<id>/squares.json: New York's; round.mjs): none of the city's is made; a square of the land that touches one of them
   meets it, and is stored, or, if it would only be there for the rim, isn't there: the terrain lies beside the city's then, as it did. The chunks the layout has lost, since a city's square lies on part of them,
   are read from tools/bake/round/<id>. <folder>/<a>_<c>.own: what is added to one of the city's squares, where the old roads come over its border and the city has none of them (how many triangles near, how many
   far; x y z of each corner, kind); cells.json: where that is, by cells of 4 m: which, x and z, and the heights (cm) of the roads there, for lanes_cut.mjs. --only a0,c0,a1,c1: only the squares from a0, c0 to a1, c1 (to try something)
        <a>_<c>.edge: which of its sides are beside a made one (1 x low, 2 x high, 4 z low, 8 z high), which of its corners (1, 2, 4, 8), then what it would be made of (src/bare.js): its border's points */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { worldAt } from '../test/node/world.mjs';
import { indexChunks, KIND } from '../../src/layout/format.js';
import { MARK, MARK_K, MARK_S, ZEBRA_IN, ZEBRA_OUT, GORE } from '../../src/layout/mesh.js';
import { painted, zebra } from '../../src/layout/rules.js';
import { SEG_N } from '../../src/layout/walls.js';
import { TUBE_H } from '../../src/layout/rules.js';
import { railPieces } from '../../src/layout/rails.js';
import { regionLook } from '../../src/roadSurface.js';
import { gunzipSync } from 'node:zlib';
import { recipe, liftsOf } from './bare.mjs';
import { decodeCliff, cliffJob, meshCliff } from '../../src/layout/cliff.js';
import { railBuffers } from '../../src/layout/draw.js';
import { Rails, DECK_BED } from './layout_rails.mjs';
import { Round } from './round.mjs';

const FULL = 2; /* (the cliffs' level a stored square has: all of them) */
const [id, out] = process.argv.slice(2), arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; }, ROUND = process.argv.includes('--round'); if (!out) { console.error('usage: layout_cut.mjs <place> <folder>'); process.exit(2); }
const SIDE = 40000, DEEP = 10, UNLIKE = .3, OFF = 2; /* (cm: the layout's ground this near the natural one is the natural one) */
/* kern/squares.h's kinds, and which each of the layout's is; ground is ground, and a tunnel's lip a hole */
const [GROUND, ROAD, WALK, KERB, SIDE_, STONE, DECK] = [0, 1, 2, 3, 4, 5, 6], TUBE = 9, FLOOR = 10, LAMP = 11, SAND = 15, GRAVEL = 16, PAVERS = 17, BALLAST = 18;
const TO = { [KIND.ground]: GROUND, [KIND.bank]: GROUND, [KIND.tarmac]: ROAD, [KIND.alley]: ROAD, [KIND.kerb]: KERB, [KIND.pave]: WALK, [KIND.verge]: SAND, [KIND.gravel]: GRAVEL, [KIND.pavers]: PAVERS, [KIND.ballast]: BALLAST, [KIND.lip]: -1 };
globalThis.SKY_LAYOUT = true; const get = globalThis.fetch, dirL = new URL(`../../assets/real/${id}/layout/index.json`, import.meta.url); let index; try { index = JSON.parse(readFileSync(dirL, 'utf8')); } catch (e) { console.error(`${id}: no baked layout to convert (${e.message})`); process.exit(1); }
if (ROUND) { const R = new URL(`round/${id}/`, import.meta.url), J = JSON.parse(readFileSync(new URL('index.json', R), 'utf8')), had = new Set(J.chunks.map((c) => c.ix + ',' + c.iz)); index.chunks = [...index.chunks.filter((c) => !had.has(c.ix + ',' + c.iz)), ...J.chunks.map(({ ix, iz, file }) => ({ ix, iz, file: `../../../../tools/bake/round/${id}/${file}` }))]; }
/* (a row more of bare ground round them all, since a square reaches past the chunk it is made for) */
{ const L0 = indexChunks(index), have = new Set(L0.map((c) => c.ix + ',' + c.iz)); index.ground = [...(index.ground || [])]; for (const c of L0) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const x = c.ix + i, z = c.iz + j; if (!have.has(x + ',' + z)) { have.add(x + ',' + z); index.ground.push([z, x, x]); } } }
/* (the place as it is without squares) */ globalThis.fetch = (u, o) => { const p = String(u?.url ?? u); return /\/squares\.json$/.test(p) ? Promise.resolve(new Response('{"v":3,"n":[],"f":[],"t":[]}')) : /\/layout\/index\.json$/.test(p) ? Promise.resolve(new Response(JSON.stringify(index))) : get(u, o); };
const { world: w } = await worldAt(id), L = w.layout; globalThis.fetch = get; if (!L) { console.error(`${id} has no baked layout`); process.exit(1); }
const cm = (v) => Math.round(v * 100), key = (a, c) => a + ',' + c, built = new Set(), squares = new Set(), S = L.size, city = ROUND ? new Round(id) : null, ours = (k) => !city?.has(k), ONLY = arg('--only')?.split(',').map(Number), within = (a, c, by = 0) => !ONLY || (a >= ONLY[0] - by && c >= ONLY[1] - by && a <= ONLY[2] + by && c <= ONLY[3] + by), theirs = []; /* (theirs: the old roads' triangles in the city's squares near its border) */
const over = (T, by = 0) => { const a0 = Math.floor((Math.min(T[0], T[3], T[6]) - by) / SIDE), a1 = Math.ceil((Math.max(T[0], T[3], T[6]) + by) / SIDE), c0 = Math.floor((Math.min(T[2], T[5], T[8]) - by) / SIDE), c1 = Math.ceil((Math.max(T[2], T[5], T[8]) + by) / SIDE), r = []; for (let c = c0; c < c1; c++) for (let a = a0; a < a1; a++) r.push(key(a, c)); return r; };
const chunk = (e) => { const c = L.chunkAt(e.ix, e.iz); if (!c) throw new Error(`${id}: chunk ${e.ix},${e.iz} cannot be made`); return c; };

/* the place's fine cliffs: a stored square has them in its ground, as src/layout/cliff.js put them in the chunk's; one with no road that has any is one of those the game makes */
const cl = existsSync(new URL(`../../assets/real/${id}/cliff.bin.gz`, import.meta.url)) ? decodeCliff(new Uint8Array(gunzipSync(readFileSync(new URL(`../../assets/real/${id}/cliff.bin.gz`, import.meta.url)))), S) : null, lifts = cl && liftsOf(cl, () => cl.K, () => cl.D, FULL), steep = new Map();
const rock = (e) => { const c = chunk(e), k = key(e.ix, e.iz); if (!cl?.chunks.has(k)) return c.m.fine; if (!steep.has(k)) { const { grid, G } = L.lattice(c.L); steep.set(k, meshCliff(c.L, grid, G, 'fine', null, null, cliffJob(cl, e.ix, e.iz, 'fine', FULL))); } return steep.get(k); };

/* ---- what is drawn beside the sheet */
const extra = []; /* (triangles of structures: 9 numbers, kind) */
/* (is a triangle looked at at all) */ const mind = (T) => !city || over(T.flat().map(cm)).some((k) => (ours(k) || city.near.has(k)) && within(...k.split(',').map(Number), 1));
const put = (kind, ...p) => { if (!mind(p)) return; const T = p.flat().map(cm); const K = over(T); if (city) { if (K.some((k) => city.near.has(k))) theirs.push([...T, kind]); if (!K.some(ours)) return; } extra.push([...T, kind]); for (const k of K) if (ours(k)) built.add(k); };
/* a tunnel's inside: its faces turned to its middle line, which from there is all of them; one that lies across it (a kerb's end at the mouth) is put in from both sides, and so are its walls and roof: they keep the sun off its road (a shadow is thrown by the side it falls on). axis: the line's stretches, 6 numbers each */
const inward = (axis, kind, T) => { if (!mind(T)) return; const n = (([a, b, c]) => { const u = b.map((v, k) => v - a[k]), v = c.map((p, k) => p - a[k]); return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; })(T), l = Math.hypot(...n); if (l < 1e-9) return; const m = [0, 1, 2].map((k) => (T[0][k] + T[1][k] + T[2][k]) / 3); let bd = Infinity, to = null;
  for (let i = 0; i < axis.length; i += 6) { const p = axis.slice(i, i + 3), d = [0, 1, 2].map((k) => axis[i + 3 + k] - p[k]), t = Math.max(0, Math.min(1, d.reduce((s, v, k) => s + v * (m[k] - p[k]), 0) / (d.reduce((s, v) => s + v * v, 0) || 1))), q = p.map((v, k) => v + d[k] * t - m[k]), e = Math.hypot(...q); if (e < bd) { bd = e; to = q; } }
  if (!to) throw new Error(`${id}: a tunnel's wall with no tunnel`); const f = (n[0] * to[0] + n[1] * to[1] + n[2] * to[2]) / l / (bd || 1); const out = kind === TUBE; if (f > -.02 || out) put(kind, ...T); if (f < .02 || out) put(kind, T[0], T[2], T[1]); };
/* the bridges and the tunnels: the old roads' own block (kern/roads.h outSoup: slot 64 the bridges, 72 the tubes, 80 their strips of light: corners and index). A bridge is put in from both sides, as it was drawn: a square's faces have one. A tunnel's portals are the layout's: tunnels() */
let tubes = 0; { const G = w.roadGroup.userData.ready(), runs = (r, k) => (r[k] || []).some(Boolean), B = G.made([], w.net.roads.flatMap((r, k) => (runs(r, 'bridge') || runs(r, 'tube') ? [k] : []))); const axis = []; for (const r of w.net.roads) for (let i = 1; i < r.pts.length; i++) if (r.tube?.[i] && r.tube[i - 1]) { for (const p of [r.pts[i - 1], r.pts[i]]) axis.push(p.x, p.y + TUBE_H / 2, p.z); tubes += Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z); }
  if (B) { const at = new Int32Array(B, 0, 200); for (const [slot, f] of [[64, (T) => { put(SIDE_, ...T); put(SIDE_, T[0], T[2], T[1]); }], [72, (T) => inward(axis, TUBE, T)], [80, (T) => inward(axis, LAMP, T)]]) { const n = at[slot * 2 + 1] / 3, P = new Float32Array(B, at[slot * 2], n * 3), m = at[slot * 2 + 11], I = m ? new (n > 65535 ? Uint32Array : Uint16Array)(B, at[slot * 2 + 10], m) : []; for (let i = 0; i < m; i += 3) f([0, 1, 2].map((q) => Array.from(P.subarray(I[i + q] * 3, I[i + q] * 3 + 3)))); } } }
const lines = new Map(); /* (square -> [[points, yellow, width]]) */
let railways = 0, portals = 0, walls = 0, decks = 0, marks = 0, crossings = 0; const yellow = regionLook(id).yellow ? 1 : 0;

/* ---- a chunk's paint, where the old road's material painted it (gfx/materials/road_low.mat roadPaint; the line that wins, tools/bake/markcheck.mjs) */
function paint(c, m) {
  const R = m.rib, C = 8, grid = new Map(), M = MARK, x0 = c.x0, z0 = c.z0;
  for (let t = 0; t < R.kind.length; t += 3) { if (R.kind[t] !== KIND.tarmac) continue; const X = [0, 3, 6].map((q) => R.pos[t * 3 + q]), Z = [2, 5, 8].map((q) => R.pos[t * 3 + q]); for (let i = Math.floor(Math.min(...X) / C); i <= Math.floor(Math.max(...X) / C); i++) for (let j = Math.floor(Math.min(...Z) / C); j <= Math.floor(Math.max(...Z) / C); j++) { const k = i * 1e6 + j; (grid.get(k) || grid.set(k, []).get(k)).push(t); } }
  const at = (x, z) => { for (const t of grid.get(Math.floor(x / C) * 1e6 + Math.floor(z / C)) || []) { const p = R.pos, o = t * 3, ax = p[o], az = p[o + 2], bx = p[o + 3], bz = p[o + 5], cx = p[o + 6], cz = p[o + 8], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (!d) continue; const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2; if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6) return [t, l1, l2, l3]; } return null; };
  const ml = (h, q) => h[1] * R.mark[h[0] * M + q] + h[2] * R.mark[(h[0] + 1) * M + q] + h[3] * R.mark[(h[0] + 2) * M + q];
  const wins = (h) => { let b = -1, bd = Infinity, bj = 99; for (let i = 0; i < MARK_K; i++) { const o = i * MARK_S, a = h[0] * M, hw = R.mark[a + o + 6], lane = R.mark[a + o + 7]; if (!(hw > 0)) continue; const u = ml(h, o), v = ml(h, o + 1), e = MARK_K * MARK_S + i * 2; if (lane >= GORE) { const g = Math.abs(v) - hw * u; if (u >= 0 && u <= R.mark[a + e + 1] && g < 0 && g - 2e4 < bd) { bd = g - 2e4; b = i; } continue; }
    const dj = [2, 3, 4, 5].map((q) => ml(h, o + q)).reduce((p, q) => (Math.abs(q) < Math.abs(p) ? q : p)); let d = Math.hypot(v, Math.max(0, R.mark[a + e] - u, u - R.mark[a + e + 1])) - hw; if (d < 0 && lane >= 128 && lane & 64 && dj > ZEBRA_IN && dj < ZEBRA_OUT) d -= 1e4; if (d < bd) { bd = d; b = i; bj = dj; } } return b < 0 ? null : { id: R.mid[h[0] * MARK_K + b], v: ml(h, b * MARK_S + 1), dj: bj, gore: R.mark[h[0] * M + b * MARK_S + 7] >= GORE }; };
  /* along (ax, az) + u: from s0 to s1 (m), where ok says so: strips of paint, their points where the surface bends */
  const trace = (ax, az, ux, uz, s0, s1, step, wide, ok) => { let P = [], sq = null; const end = () => { if (P.length > 1) { const keep = [0], go = (i, j) => { let bi = -1, bd = .8; for (let q = i + 1; q < j; q++) { const f = (P[q][3] - P[i][3]) / (P[j][3] - P[i][3]), d = Math.abs(P[q][1] - P[i][1] - (P[j][1] - P[i][1]) * f); if (d > bd) { bd = d; bi = q; } } if (bi >= 0) { go(i, bi); keep.push(bi); go(bi, j); } }; go(0, P.length - 1); keep.push(P.length - 1); (lines.get(sq) || lines.set(sq, []).get(sq)).push([keep.map((q) => P[q].slice(0, 3)), yellow, wide]); marks++; } P = []; };
    const n = Math.max(1, Math.ceil((s1 - s0) / step)); for (let q = 0; q <= n; q++) { const s = s0 + (s1 - s0) * q / n, x = ax + ux * s, z = az + uz * s, inC = x >= x0 && z >= z0 && x <= x0 + S && z <= z0 + S, h = inC && at(x, z), mk = h && wins(h); if (!mk || mk.gore || !ok(mk)) { end(); sq = null; continue; } const p = R.pos, y = h[1] * p[h[0] * 3 + 1] + h[2] * p[h[0] * 3 + 4] + h[3] * p[h[0] * 3 + 7], k = key(Math.floor(cm(x) / SIDE), Math.floor(cm(z) / SIDE)), pt = [cm(x), y * 100, cm(z), s]; if (sq !== null && k !== sq) end(); sq = k; P.push(pt); } end(); };
  c.L.net.runs.forEach((r, ri) => { if (r.minor || r.kind === 'rail' || !(r.hw > .5)) return; const pt = painted(r, c.L.city), zb = zebra(r, c.L.city), n = Math.max(1, r.lanes), V = []; if (r.oneway) for (let k = 1; k < Math.min(6, n); k++) V.push([-r.hw + 2 * r.hw / n * k, 1]); else { if (yellow) V.push([-.12, 0], [.12, 0]); else V.push([0, 1]); const per = Math.max(1, Math.floor(n / 2)); for (let k = 1; k < Math.min(4, per); k++) V.push([r.hw / per * k, 1], [-r.hw / per * k, 1]); }
    for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-3 || Math.max(ax, ax + dx) < x0 - 20 || Math.min(ax, ax + dx) > x0 + S + 20 || Math.max(az, az + dz) < z0 - 20 || Math.min(az, az + dz) > z0 + S + 20) continue; const ux = dx / l, uz = dz / l, u0 = r.s[s];
      for (const [v, dash] of V) { const ox = ax - uz * v, oz = az + ux * v, ok = (mk) => mk.id === ri && mk.dj > .5 && Math.abs(mk.v - v) < .06; if (!dash) trace(ox, oz, ux, uz, 0, l, .5, 10, ok); else if (pt) for (let k = Math.floor(u0 / 9); k * 9 < u0 + l; k++) { const a = Math.max(0, k * 9 - u0), b = Math.min(l, k * 9 + 4.05 - u0); if (b - a > .05) trace(ox, oz, ux, uz, a, b, .5, 12, ok); } }
      if (zb) for (let k = Math.floor(-r.hw / 1.2) - 1; k * 1.2 < r.hw; k++) { const a = Math.max(k * 1.2 + .6, -r.hw + .3), b = Math.min(k * 1.2 + 1.2, r.hw - .3), v = (a + b) / 2; if (b - a < .05) continue; trace(ax - uz * v, az + ux * v, ux, uz, 0, l, .25, Math.round((b - a) * 100), (mk) => mk.id === ri && mk.dj > ZEBRA_IN - .13 && mk.dj < ZEBRA_OUT + .13); crossings++; } } });
}

/* ---- the streets and tracks near each square: their stretches run together where they go on */
const ways = new Map(), had = new Set(), REACH_W = 800;
function follow(c) { for (const r of c.L.net.runs) { if (r.kind === 'rail' || !(r.hw > .3)) continue; const track = r.minor && r.surf === 2 ? 1 : 0; for (let s = 0; s + 1 < r.pts.length / 2; s++) { const p = [0, 1, 2, 3].map((q) => cm(r.pts[s * 2 + q])), k0 = p.join(); if (had.has(k0) || (p[0] === p[2] && p[1] === p[3])) continue; had.add(k0); const by = cm(r.hw) + REACH_W;
  for (let j = Math.floor((Math.min(p[1], p[3]) - by) / SIDE); j * SIDE <= Math.max(p[1], p[3]) + by; j++) for (let i = Math.floor((Math.min(p[0], p[2]) - by) / SIDE); i * SIDE <= Math.max(p[0], p[2]) + by; i++) { const L = ways.get(key(i, j)) || ways.set(key(i, j), []).get(key(i, j)), l = L.at(-1); if (l && l.track === track && l.hw === cm(r.hw) && l.p.at(-2) === p[0] && l.p.at(-1) === p[1]) l.p.push(p[2], p[3]); else L.push({ track, hw: cm(r.hw), p: [...p] }); } } } }

/* ---- every chunk with roads: which squares it makes, its paint, its walls, its decks' tarmac */
const rails = new Rails(), all = indexChunks(index), has = new Map(all.map((e) => [key(e.ix, e.iz), e]));
const wl = w.waterLevel ?? w.water ?? -Infinity;
let done = 0; const sweep = () => { for (const c of [...L.chunks.values()]) L.unload(c); };
for (const e of all) {
  if (ONLY && !within(Math.floor((e.ix + .5) * S * 100 / SIDE), Math.floor((e.iz + .5) * S * 100 / SIDE), 3)) continue; if (city && ++done % 40 === 0) sweep(); /* (all of them at once would be more than there is room for) */
  const c = chunk(e), m = c.m.fine, P = m.pos, I = m.idx;
  for (let v = 0; v < P.length; v += 3) { const x = P[v], z = P[v + 2], t = w.sampleToday(x, z); if (Math.abs(P[v + 1] - t) > UNLIKE && Math.max(P[v + 1], t) > wl - DEEP) squares.add(key(Math.min(Math.floor(x * 100 / SIDE), Math.floor((c.x0 + S - .01) * 100 / SIDE)), Math.min(Math.floor(z * 100 / SIDE), Math.floor((c.z0 + S - .01) * 100 / SIDE)))); }
  if (!e.file) continue;
  for (let q = 0; q < m.tk.length; q++) { let off = m.tk[q] > KIND.bank; for (let r = 0; r < 3 && !off; r++) { const v = I[q * 3 + r]; off = Math.abs(P[v * 3 + 1] - m.nat[v]) * 100 > OFF; } if (off) { const T = [0, 1, 2].flatMap((r) => [0, 1, 2].map((d) => cm(P[I[q * 3 + r] * 3 + d]))); for (const k of over(T, 2)) if (ours(k)) built.add(k); if (city && TO[m.tk[q]] > GROUND && over(T).some((k) => city.near.has(k))) theirs.push([...T, TO[m.tk[q]]]); } } /* (2 cm: nor does one that is made touch any of it) */
  rails.take(c); railDecks(c); tunnels(c);
  let from = 0; for (let q = 0; q < m.tk.length; q++) if ([KIND.tarmac, KIND.kerb, KIND.pave, KIND.gravel].includes(m.tk[q])) from += 3; /* (after the surface's own: the decks' carriageways) */
  const R = m.rib; for (let t = from; t < R.kind.length; t += 3) { put(c.L.net.runs[R.id[t]].off === 'tube' ? FLOOR : DECK, ...[0, 1, 2].map((q) => Array.from(R.pos.subarray((t + q) * 3, (t + q) * 3 + 3)))); decks++; }
  const W = m.walls; for (let o = 0; o + SEG_N <= (W?.length || 0); o += SEG_N) { walls++; wall(W.subarray(o, o + SEG_N)); } paint(c, m); follow(c);
}
/* what src/layout/draw.js railBuffers makes of a chunk's railways that are `off` ground so, and of those portals: f(its part, a triangle) */
function railParts(c, off, portals, f) { const runs = c.L.net.runs.filter((r) => r.kind === 'rail' && r.off === off); if (!runs.length && !portals.length) return null; const L = { ...c.L, net: { ...c.L.net, runs } }, B = railBuffers(L, { ...c.m.fine, portals }); if (B) for (const k of ['deck', 'tube', 'ballast']) if (B.pos[k]) for (let q = 0; q < B.idx[k].length; q += 3) f(k, [0, 1, 2].map((r) => Array.from(B.pos[k].subarray(B.idx[k][q + r] * 3, B.idx[k][q + r] * 3 + 3)))); return B && { ...B, L }; }
/* a railway's bridge: its deck and the bed on it, and its piers where it is 3 m or more over the ground (kern/lining.h piers) */
function railDecks(c) {
  const B = railParts(c, 'deck', [], (k, T) => { /* (the deck from both sides, as it was drawn: a square's faces have one) */ if (k === 'ballast') for (const p of T) p[1] += DECK_BED; put(k === 'ballast' ? BALLAST : SIDE_, ...T); if (k === 'deck') put(SIDE_, T[0], T[2], T[1]); }); if (!B) return; railways++;
  for (let q = 0; q < B.piers.length; q += 6) { const [x, z, top, ux, uz, hw] = B.piers.slice(q, q + 6), g = w.sampleGrid(x, z); if (top - g < 3) continue; const C = [[-.8, -hw], [.8, -hw], [.8, hw], [-.8, hw]].map(([a, b]) => [x + ux * a - uz * b, z + uz * a + ux * b]); for (let s = 0; s < 4; s++) { const [a, b] = [C[s], C[(s + 1) % 4]], V = [[a[0], g - 1, a[1]], [b[0], g - 1, b[1]], [b[0], top, b[1]], [a[0], top, a[1]]]; put(SIDE_, V[0], V[2], V[1]); put(SIDE_, V[0], V[3], V[2]); } }
}
/* a railway's tunnel, its tube and the bed in it; and every tunnel's portals, a road's too: the headwall round its mouth, seen from both sides */
function tunnels(c) {
  const axis = [], runs = c.L.net.runs.filter((r) => r.kind === 'rail' && r.off === 'tube'); for (const { P } of runs.length ? railPieces({ ...c.L, net: { ...c.L.net, runs } }, () => NaN) : []) for (let k = 5; k < P.length; k += 5) { axis.push(P[k - 5], P[k - 3] + TUBE_H / 2, P[k - 4], P[k], P[k + 2] + TUBE_H / 2, P[k + 1]); tubes += Math.hypot(P[k] - P[k - 5], P[k + 1] - P[k - 4]); }
  railParts(c, 'tube', [], (k, T) => (k === 'ballast' ? put(BALLAST, ...T) : inward(axis, TUBE, T))); const own = c.m.fine.portals.filter((p) => p.x >= c.x0 && p.x < c.x0 + S && p.z >= c.z0 && p.z < c.z0 + S); portals += own.length; railParts(c, null, own, (k, T) => { put(TUBE, ...T); put(TUBE, T[0], T[2], T[1]); });
}
/* a retaining wall's piece: a box from its foot to its top (src/layout/gpuParts.js wallMesh) */
function wall([ax, az, bx, bz, nx, nz, tA, fA, tB, fB, o0, o1]) {
  const l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) return; const ux = (bx - ax) / l, uz = (bz - az) / l, fwd = nx * -uz + nz * ux > 0, p = (x, z, o, y) => [x + nx * o, y, z + nz * o], V = [p(ax, az, o0, fA), p(ax, az, o0, tA), p(bx, bz, o0, fB), p(bx, bz, o0, tB), p(ax, az, o1, fA), p(ax, az, o1, tA), p(bx, bz, o1, fB), p(bx, bz, o1, tB)];
  const quad = (fl, ...q) => { if (fl) q.reverse(); const [a, b, c, d] = q.map((k) => V[k]); put(STONE, a, b, c); put(STONE, a, c, d); }; quad(!fwd, 4, 6, 7, 5); quad(fwd, 0, 2, 3, 1); quad(fwd, 1, 3, 7, 5); quad(!fwd, 0, 4, 5, 1); quad(!fwd, 6, 2, 3, 7); }

if (cl) for (let c = 0; c < cl.n; c++) { const m = cl.sub * cl.sub; if (cl.D.subarray(c * m, c * m + m).some(Boolean)) for (const k of over([0, 1].flatMap((d) => [cl.x0 + (cl.K[c * 2] + d) * cl.sp, 0, cl.z0 + (cl.K[c * 2 + 1] + d) * cl.sp]).concat([cl.x0 + cl.K[c * 2] * cl.sp, 0, cl.z0 + cl.K[c * 2 + 1] * cl.sp]).map(cm))) squares.add(k); }
if (city) { for (const k of [...squares]) if (!ours(k) || !within(...k.split(',').map(Number))) squares.delete(k); for (const k of [...built]) if (!within(...k.split(',').map(Number))) built.delete(k); }
const beside_ = (k) => { const [a, c] = k.split(',').map(Number); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (!ours(key(a + i, c + j))) return true; return false; };
if (city) for (const k of squares) if (beside_(k)) built.add(k);
const rim = new Set(); for (const k of built) { const [a, c] = k.split(',').map(Number); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = key(a + i, c + j); if (city && !built.has(q) && (!ours(q) || beside_(q) || !within(a + i, c + j))) continue; if (!squares.has(q) && !built.has(q)) rim.add(q); squares.add(q); } }
const made = (a, c) => { const k = key(a, c); return built.has(k) || !ours(k) ? false : squares.has(k) ? true : undefined; };

/* ---- the cut. Every new corner is worked out from its edge's lower end on, x before z: the same whichever triangle, chunk or square asks */
const less = (p, q) => p[0] - q[0] || p[2] - q[2] || p[1] - q[1];
const across = (p, q, d, v) => { if (less(p, q) > 0) [p, q] = [q, p]; const f = (v - p[d]) / (q[d] - p[d]), r = [0, 1, 2].map((k) => Math.round(p[k] + (q[k] - p[k]) * f)); r[d] = v; return r; };
const half = (P, d, v, sg) => { const o = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], a = (p[d] - v) * sg, b = (q[d] - v) * sg; if (a >= 0) o.push(p); if ((a > 0 && b < 0) || (a < 0 && b > 0)) o.push(across(p, q, d, v)); } return o; };
const area = (a, b, c) => (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const beside = new Map(); for (const T of extra) for (const k of over(T)) (beside.get(k) || beside.set(k, []).get(k)).push(T);
/* the land round a city: what is to be added to the city's squares, then how far everything is raised to meet it */
const GND_ = new Map(), meets = new Map(); let nOwn = 0, own = [];
if (city) {
  sweep(); const N = new Set([...built]); city.measure((x, z) => w.sampleGrid(x / 100, z / 100) * 100, (k) => N.has(k)); const mid = (t) => [(t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3];
  city.join(theirs.filter((t) => (t[9] === DECK || t[9] === FLOOR) && area(t.slice(0, 3), t.slice(3, 6), t.slice(6, 9)) < 0).map(mid)); const C = city.over(theirs), by = new Map([...C.keys()].map((k) => [k, []])); for (const t of theirs) for (const k of over(t)) by.get(k)?.push(t);
  mkdirSync(out, { recursive: true }); writeFileSync(out + '/cells.json', JSON.stringify([...city.cells].flatMap(([, M]) => [...M].map(([q, L]) => [Math.round(q / 1e6), q - Math.round(q / 1e6) * 1e6, ...L.map(Math.round)])))); for (const [k, T] of by) { const { near, far } = city.added(k, T); if (!near.length) continue; own.push([k, Int32Array.from([near.length, far.length, ...near.flat(), ...far.flat()])]); nOwn += near.length; }
}
/* is a square beside one of the city's, and so its ground moved */
const moved = (k) => { if (!city) return false; let m = meets.get(k); if (m === undefined) meets.set(k, m = beside_(k)); return m; };
const raised = ([x, y, z]) => { if (!moved(key(Math.floor(x / SIDE), Math.floor(z / SIDE)))) return [x, y, z]; const q = x + ',' + z; let d = GND_.get(q); if (d === undefined) GND_.set(q, d = city.sheet(x, z)); return [x, Math.round(y + d), z]; };
const joined = ([x, y, z]) => { const d = city.built(x, y, z); return d ? [x, Math.round(y + d), z] : raised([x, y, z]); };
/* a piece of ground at the city's border: its points there at the city's height, and the city's own points put in */
const met = (P, k) => { const [a, c] = k.split(',').map(Number), o = P.map(([x, y, z]) => (x % SIDE === 0 || z % SIDE === 0 ? [x, city.meet(x, y, z), z] : [x, y, z])); for (let e = 0; e < 4; e++) { const E = city.edge(k, e); if (!E) continue; const ax = e < 2 ? 0 : 2, line = (e < 2 ? a : c) * SIDE + (e & 1 ? SIDE : 0); for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; if (p[ax] !== line || q[ax] !== line || p[2 - ax] === q[2 - ax]) continue; const lo = Math.min(p[2 - ax], q[2 - ax]), hi = Math.max(p[2 - ax], q[2 - ax]), M = E.filter((s) => s[0] > lo && s[0] < hi); if (!M.length) continue; if (p[2 - ax] > q[2 - ax]) M.reverse(); const f = (s) => { const y = Math.round(p[1] + (q[1] - p[1]) * (s[0] - p[2 - ax]) / (q[2 - ax] - p[2 - ax])), r = [0, 0, 0]; r[ax] = line; r[2 - ax] = s[0]; r[1] = city.meet(r[0], y, r[2]); return r; }; o.splice(i + 1, 0, ...M.map(f)); i += M.length; } } return o; };
let nT = 0, none = 0, flips = 0, high = 0; const cuts = new Map(), tall = new Set(), TALL = 65400; /* (cm: from here on a square's heights go by 2 cm, squares.h TALL) */
/* a height as it is stored: even in a tall square, and along its border in the one beside it too */
const on = (v) => { const a = Math.floor(v / SIDE); return v === a * SIDE ? [a - 1, a] : [a]; }, stored = (k, p) => (tall.has(k) || (tall.size && (p[0] % SIDE === 0 || p[2] % SIDE === 0) && on(p[0]).some((a) => on(p[2]).some((c) => tall.has(key(a, c))))) ? 2 * Math.round(p[1] / 2) : p[1]);
let row = null; for (const k of city ? [...built].sort((p, q) => { const [a, c] = p.split(',').map(Number), [b, d] = q.split(',').map(Number); return c - d || a - b; }) : built) {
  const [a, c] = k.split(',').map(Number), X0 = a * SIDE, Z0 = c * SIDE, X1 = X0 + SIDE, Z1 = Z0 + SIDE, T = [];
  if (city && row !== c) { row = c; sweep(); GND_.clear(); } const near_ = moved(k); const cut = (P, kind, solid) => { if (city) P = P.map(solid ? joined : raised); P = half(half(half(half(P, 0, X0, 1), 0, X1, -1), 2, Z0, 1), 2, Z1, -1); if (P.length < 3) return; if (near_ && !solid) P = met(P, k); let best = 0, worst = -1; if (!solid) for (let s = 0; s < P.length; s++) { let l = Infinity; for (let i = 1; i + 1 < P.length; i++) l = Math.min(l, Math.abs(area(P[s], P[(s + i) % P.length], P[(s + i + 1) % P.length]))); if (l > worst) { worst = l; best = s; } }
    for (let i = 1; i + 1 < P.length; i++) { const q = [P[best], P[(best + i) % P.length], P[(best + i + 1) % P.length]]; if (!solid) { const A = area(...q); if (!A) { none++; continue; } if (A > 0) flips++; } T.push([q, kind]); } };
  const i0 = Math.floor(X0 / 100 / S), i1 = Math.ceil(X1 / 100 / S), j0 = Math.floor(Z0 / 100 / S), j1 = Math.ceil(Z1 / 100 / S);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const e = has.get(key(i, j)); if (!e) throw new Error(`${id}: no chunk ${i},${j} under square ${k}`); const m = rock(e), V = m.pos, I = m.idx; for (let q = 0; q < m.tk.length; q++) { const kind = TO[m.tk[q]]; if (kind === undefined) throw new Error(`${id}: a kind with no square's (${m.tk[q]})`); if (kind < 0) continue; const P = [0, 1, 2].map((r) => { const v = I[q * 3 + r] * 3; return [cm(V[v]), cm(V[v + 1]), cm(V[v + 2])]; }); if (Math.max(P[0][0], P[1][0], P[2][0]) <= X0 || Math.min(P[0][0], P[1][0], P[2][0]) >= X1 || Math.max(P[0][2], P[1][2], P[2][2]) <= Z0 || Math.min(P[0][2], P[1][2], P[2][2]) >= Z1) continue; cut(P, kind, false); } }
  for (const t of beside.get(k) || []) cut([t.slice(0, 3), t.slice(3, 6), t.slice(6, 9)], t[9], true);
  let lo = Infinity, hi = -Infinity; for (const [q] of T) for (const p of q) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); } high = Math.max(high, hi - lo); if (hi - lo > TALL) { if (city) throw new Error(`${id}: ${k} is over 655 m high: not looked for here`); tall.add(k); } if (city) write(k, T); else cuts.set(k, T);
}
function write(k, T) {
  const [a, c] = k.split(',').map(Number), X0 = a * SIDE, Z0 = c * SIDE;
  const Q = lines.get(k) || [], Y = T.some(([, kind]) => kind === WALK || kind === GRAVEL) ? ways.get(k) || [] : [], o = [T.length, Q.length, Y.length]; for (const [q, kind] of T) { for (const p of q) o.push(p[0] - X0, stored(k, p), p[2] - Z0); o.push(kind); } for (const [P, yel, wide] of Q) { o.push(P.length, yel, wide); for (const p of P) o.push(Math.min(SIDE, Math.max(0, p[0] - X0)), Math.round(city ? raised(p)[1] : p[1]), Math.min(SIDE, Math.max(0, p[2] - Z0))); } for (const { track, hw, p } of Y) { o.push(p.length / 2, track, hw); p.forEach((v, q) => o.push(v - (q & 1 ? Z0 : X0))); }
  nT += T.length; writeFileSync(`${out}/${a}_${c}.cut`, Int32Array.from(o));
  const sides = [[-1, 0], [1, 0], [0, -1], [0, 1]].reduce((m, [i, j], e) => m | (made(a + i, c + j) ? 1 << e : 0), 0), tips = [0, 1, 2, 3].reduce((m, q) => m | ([[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([i, j]) => made(a + (q & 1) + i, c + (q >> 1) + j)) ? 1 << q : 0), 0);
  writeFileSync(`${out}/${a}_${c}.edge`, Buffer.concat([Buffer.from(Int32Array.of(sides, tips).buffer), recipe(w, a, c, made, () => false, null, undefined, lifts)]));
}
for (const [k, T] of cuts) write(k, T);
for (const [k, A] of own) writeFileSync(`${out}/${k.replace(',', '_')}.own`, A);
/* which way each cell of the natural grid is split, in the squares the game makes: where its two diagonals are over CREASE m apart in the middle, and the layout's ground lies along one of them */
const creases = []; { const CREASE = 1, G = w.real.hi; for (const k of squares) { if (built.has(k) || rim.has(k)) continue; const [a, c] = k.split(',').map(Number), b = recipe(w, a, c, made, () => false).buffer, [, , , , , i0, j0, ni] = new Int32Array(b, 0, 10), H = new Float32Array(b, 1712, ni * ni);
  for (let j = 0; j + 1 < ni; j++) for (let i = 0; i + 1 < ni; i++) { const x = G.x0 + (i0 + i + .5) * G.sp, z = G.z0 + (j0 + j + .5) * G.sp, o = j * ni + i, d = [(H[o + 1] + H[o + ni]) / 2, (H[o] + H[o + ni + 1]) / 2]; if (lifts?.at(i0 + i, j0 + j) || Math.floor(x * 100 / SIDE) !== a || Math.floor(z * 100 / SIDE) !== c || Math.abs(d[0] - d[1]) < CREASE || Math.max(...d) < wl - DEEP) continue; const y = w.sampleGrid(x, z), t = Math.abs(y - d[0]) < Math.abs(y - d[1]) ? 0 : 1; if (Math.abs(y - d[t]) < .05) creases.push(((j0 + j) * 4096 + i0 + i) * 2 + t); } } creases.sort((p, q) => p - q); }
const bare = [...squares].filter((k) => !built.has(k)).map((k) => k.split(',').map(Number)); writeFileSync(`${out}/made.json`, JSON.stringify({ made: bare, rim: bare.filter(([a, c]) => rim.has(key(a, c))), creases, ...(city ? { own: own.map(([k]) => k.split(',').map(Number)) } : {}) }));
{ const said = rails.write(out + '/rails'); if (said) console.log(`${id}: ${said}`); }
for (const k of lines.keys()) if (!built.has(k) && !city) throw new Error(`${id}: paint where there is no square (${k})`);
console.log(`${id}: ${built.size} squares and ${bare.length} to be made in the game (${rim.size} of them the rim; ${creases.length} cells' creases told), ${nT} triangles, ${marks} strips of paint, ${extra.length} triangles of structures (${decks} of decks' tarmac, ${walls} pieces of wall; ${(tubes / 1000).toFixed(1)} km of tunnels, ${portals} portals); ${none} slivers of nothing left out, ${flips} face down; the highest square ${high / 100} m from its lowest point to its highest, ${tall.size} in steps of 2 cm`);
if (city) console.log(`${id}: beside the city: ${city.stats.joints} places where a bridge or a tunnel goes on in it, at most ${(city.stats.most / 100).toFixed(2)} m apart (at ${city.stats.at}); ${own.length} of its squares are given what they had not, ${nOwn} triangles: ${own.map(([k]) => k).join(' ')}`);
process.exit(0);

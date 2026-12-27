#!/usr/bin/env node
/* A place's old lanes, for tools/bake/lanes_ways.cpp to make its squares' ways of (tools/bake/layout_ways.sh runs both): the lane graph the game's traffic drives (src/roadLanes.js), the
   crossroads it puts lights on (src/signals.js: a city's only), and where the baked layout paints crossings (its junctions' circles).
     node --import ./tools/test/node/setup.mjs tools/bake/lanes_cut.mjs <id> <file>
   The file: lists of f64, each after its length: LISTS below, in that order. Then <file>.names: the roads' names, a line each (the first empty: no name). */
import { writeFileSync } from 'node:fs';
import { worldAt } from '../test/node/world.mjs';
import { roadLanes } from '../../src/roadLanes.js';
import { signalsOf } from '../../src/signals.js';
import { indexChunks } from '../../src/layout/format.js';

const [id, out] = process.argv.slice(2); if (!out) { console.error('usage: lanes_cut.mjs <place> <file>'); process.exit(2); }
globalThis.SKY_LAYOUT = true; const get = globalThis.fetch; /* (the place as it is without squares) */ globalThis.fetch = (u, o) => (/\/squares\.json$/.test(String(u?.url ?? u)) ? Promise.resolve(new Response('{"v":3,"n":[],"f":[],"t":[]}')) : get(u, o));
const { world: w } = await worldAt(id), L = roadLanes(w.net), c = L.col, C = L.C, lit = id === 'nyc' ? signalsOf(L) : null; globalThis.fetch = get; /* (as src/vehicles.js has it) */
const slot = (k) => (k >= 0 ? k : L.top - k), KIND = { highway: 0, main: 1, street: 2 }, names = [''], of = new Map([['', 0]]), name = (s) => { if (!of.has(s)) { of.set(s, names.length); names.push(s); } return of.get(s); };
const rings = new Map(), lay = w.layout; if (lay) for (const e of indexChunks(lay.indexJson ?? JSON.parse((await import('node:fs')).readFileSync(new URL(`../../assets/real/${id}/layout/index.json`, import.meta.url), 'utf8')))) if (e.file) for (const j of lay.chunkAt(e.ix, e.iz).L.net.junctions) if (!j.lx) rings.set(`${j.x.toFixed(2)},${j.z.toFixed(2)}`, [j.x, j.z, j.r]);
const LISTS = {
  meta: [L.n, C.R, L.slots, lit?.n || 0], start: C.start, x: C.x, y: C.y, z: C.z, on: Array.from(C.pf, (v) => (v & 1 ? 1 : 0) | (v & 4 ? 2 : 0)), /* (each road's points; 1 a bridge's, 2 a tunnel's) */
  width: L.roads.map((r) => r.width), oneway: L.roads.map((r) => (r.oneway ? 1 : 0)), kind: L.roads.map((r) => KIND[r.kind] ?? 3), name: L.roads.map((r) => name(r.name || '')),
  road: c.road, a: c.a, b: c.b, fwd: c.fwd, piece: c.piece, from: Array.from(c.from, slot), to: Array.from(c.to, slot), deg: L.deg, group: lit ? lit.group : new Int8Array(L.n).fill(-1),
  key: lit ? Array.from(lit.key, slot) : [], at: lit ? lit.p : [], corner: lit ? lit.c : [], rings: [...rings.values()].flat(),
};
const all = Object.values(LISTS), F = new Float64Array(all.reduce((n, l) => n + l.length + 1, 0)); let o = 0; for (const l of all) { F[o++] = l.length; F.set(l, o); o += l.length; }
writeFileSync(out, new Uint8Array(F.buffer)); writeFileSync(out + '.names', names.join('\n') + '\n'); console.log(`${id}: ${L.n} lanes, ${(L.n ? L.cum[L.n - 1] / 1000 : 0).toFixed(1)} km, ${lit?.n || 0} crossroads with lights, ${rings.size} junctions, ${names.length - 1} names`); process.exit(0);

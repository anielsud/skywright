#!/usr/bin/env node
/* The buildings round New York that no bake has fitted (they stand on the squares made of the old roads: tools/bake/round.mjs), written into the file of the fitted ones as the game builds them today:
   by the old streets' lines and the stored setbacks. With them in it nothing asks for either at load.
     bash tools/bake/fits_old.sh assets/real/nyc/squares [--look]          -> its buildings.gz, all in it. After tools/bake/fits.mjs, before farcity.mjs and squares_index.mjs
   The game's own city (tools/test/cityLook.js) gives the street lines and the setbacks, the squares their ground, and the game's builder, with one more door (fits_old.cpp cityRecord), says what it makes of them. --look: say what would be written, write nothing. */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { worldAt } from '../test/node/world.mjs';
import { newCity } from '../test/cityLook.js';
import * as Q from '../../src/jobsK.js';
import { always } from '../../src/kernMod.js';
import { CityFits, LOW, TALL } from '../../src/cityFits.js';
import { FCN, NONE, fitsBytes, joined, split } from './fitCols.mjs';

const [module_, dir] = process.argv.slice(2), look = process.argv.includes('--look'), ROOT = new URL('../../', import.meta.url).pathname, WASM = readFileSync(module_).toString('base64');
const SIDE = 400;
// ---- the file as it is: building by building, its bytes of each column
const z0 = readFileSync(`${dir}/buildings.gz`), F = new CityFits(new Uint8Array(z0)); 
const city = gunzipSync(readFileSync(ROOT + 'assets/real/nyc/city.bin.gz')), hl = city.readUInt32LE(4), C = JSON.parse(city.subarray(8, 8 + hl)), words = new Uint16Array(city.buffer.slice(city.byteOffset + 8 + hl, city.byteOffset + city.length));
const tiles = C.tiles.map((t, i) => { const n = t[3] + t[4], S_ = split(F, i), L = S_.length ? S_ : Array.from({ length: n }, () => null), first = new Map(); let o = t[2]; for (let k = 0; k < n; k++) { first.set(o, k); const w = words[o]; let p = o + 10 + (w & 4095) * 2; for (let h = w >> 12; h > 0; h--) p += 2 * words[p] + 1; o = p; } return { i, t, L, first, low: L.slice(t[3]).some((e) => !e), tall: L.slice(0, t[3]).some((e) => !e) }; });
const open = tiles.filter((t) => t.low || t.tall); console.log(`${open.reduce((s, t) => s + t.L.filter((e) => !e).length, 0)} buildings in ${open.length} tiles are not in it`);

// ---- the city as the game has it: its street lines, its stored setbacks, its first message to a worker; and the module that is asked
const { world: w } = await worldAt('nyc'), index = JSON.parse(readFileSync(ROOT + 'assets/real/nyc/squares.json', 'utf8')), has = new Map(); for (const [at, X] of [[index.dir, index], [index.round.dir, index.round]]) for (let k = 0; k < X.n.length; k += 2) if (!has.has(X.n[k] + ',' + X.n[k + 1])) has.set(X.n[k] + ',' + X.n[k + 1], { at: ROOT + 'assets/real/nyc/' + at, sea: X === index ? 0 : 2 }); /* (the city's own, and the land's round it: kern/squares.h HAS_WATER, BED) */
const said = new Map(), odd = [], P = Q.Runner.prototype, was = P.run, talls = new Map(), R = new Q.Runner(), E = (R.E = always('fits_old', WASM, { env: { piece: (i, j) => R.piece(i, j) } })), told = (g) => { const e = was.call(R, g.kind ?? Q.GROUND, g.b, g.ext); if (e.end !== Q.DONE) throw new Error(e.why); };
const file = (d, a, c) => new Uint8Array(readFileSync(`${has.get(a + ',' + c).at}${d}/${a}_${c}.gz`)), opened = new Map();
const square = (a, c) => { const k = a + ',' + c; if (!opened.has(k)) { const { sea } = has.get(k), b = Q.openSquare(file('n', a, c), a, c, 0, sea, Q.openSquare(file('f', a, c), a, c, 1, sea)); opened.set(k, b.slice(0, new Uint32Array(b.buffer, b.byteOffset, 3)[2])); if (opened.size > 60) opened.delete(opened.keys().next().value); } return opened.get(k); };
const middle = (t) => [C.x0 + (t.t[0] + 0.5) * C.tile, C.z0 + (t.t[1] + 0.5) * C.tile];
function groundOf(t) {
  const [x, z] = middle(t), D = C.tile / 2 + 250, a0 = Math.floor((x - D) / SIDE), a1 = Math.floor((x + D) / SIDE), c0 = Math.floor((z - D) / SIDE), c1 = Math.floor((z + D) / SIDE), na = a1 - a0 + 1, nc = c1 - c0 + 1, is = new Uint8Array(na * nc), blocks = [];
  for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) if (has.has(a + ',' + c)) { is[(c - c0) * na + a - a0] = 1; blocks.push(square(a, c)); } return Q.groundIn(w.ground, [], 0, [], { index: { a0, c0, na, nc, is }, blocks });
}
function take() {
  const N = E.cityRecord() >>> 0, n = new Float64Array(E.memory.buffer, N, 1)[0], A = new Float64Array(E.memory.buffer, N, n).slice(); let o = E.cityRecordB() >>> 0; const B = Buffer.from(E.memory.buffer);
  for (let i = 1; i < n;) { const [first, tile, m, bad, np] = A.subarray(i, (i += 5)), c = [Buffer.from([m & 255, m >> 8])]; for (let k = 1; k < FCN; k++) { const l = A[i++]; c.push(Buffer.from(B.subarray(o, o + l))); o += l; } said.set(first, { tile, m, c, bad, np }); if (bad) odd.push({ first, tile, bad, np }); }
}
const slotOf = (b, T, s) => { const H = new Int32Array(b.buffer, b.byteOffset, 18); return new T(b.buffer, b.byteOffset + H[s * 2], H[s * 2 + 1]); }, put = (A, room = E.cityJob) => { const p = room(A.byteLength + 8) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
// each building of the last first step, built as today and then by what was written down of it, and what differs (metres; the tests' and the one who looks)
const far = [], seen = () => { const at = E.cityEach() >>> 0, n = new Float64Array(E.memory.buffer, at, 1)[0], A = new Float64Array(E.memory.buffer, at, n).slice(), M = new Map(); for (let i = 1; i < n;) { const [first, , m, nt, area] = A.subarray(i, (i += 5)); M.set(first, { m, nt, area, V: A.subarray(i, i + m * 4) }); i += m * 4; } return M; };
function each(t, first) {
  E.cityJobReset(); E.cityPatch(put(new Float64Array(8)), 0, 1); let q = first(); if (q) throw new Error(`tile ${t.i}: ${q}`); const was = seen(), L = t.L.slice(); for (const [f, k] of t.first) if (!L[k] && said.has(f)) L[k] = said.get(f); const b = joined(L), p = put(new Uint8Array(b), E.cityKeep), old = [F.at[t.i], F.at[t.i + 1]];
  E.cityFits(t.i, p, b.length); E.cityNoStreets(); E.cityJobReset(); q = first(); if (q) throw new Error(`tile ${t.i} as written down: ${q}`); const now = seen();
  for (const [f, a] of was) { const c = now.get(f), o = said.get(f); if (!o) continue; const e = { f, t, m: o.m, np: o.np, d: 0, dy: 0, cell: 0, n: [a.m, c?.m], area: [a.area, c?.area] }; if (c && c.m === a.m) for (let k = 0; k < a.V.length; k += 4) { e.d = Math.max(e.d, Math.hypot(a.V[k] - c.V[k], a.V[k + 2] - c.V[k + 2]) / 16); e.dy = Math.max(e.dy, Math.abs(a.V[k + 1] - c.V[k + 1]) / 16); e.cell += a.V[k + 3] !== c.V[k + 3]; } else e.other = true; far.push(e); }
  E.cityFits(t.i, old[1] > old[0] ? put(F.P.out.slice(...old), E.cityKeep) : 0, old[1] - old[0]);
}
let begun = null; P.run = function (kind, b, ext) {
  if (kind === Q.CITY && !begun) begun = b.slice();
  if (kind === Q.TALL) { const V = slotOf(b, Float64Array, 7), T = slotOf(b, Float64Array, 8); for (let k = 0; k < V.length; k += 5) { const t = tiles[V[k + 1]]; if (t.L[t.first.get(V[k])]) continue; if (!talls.has(t.i)) talls.set(t.i, new Map()); let end = T.length; for (let q = k + 5; q < V.length; q += 5) if (V[q + 3] >= 0) { end = V[q + 3]; break; } talls.get(t.i).set(V[k], { row: Array.from(V.subarray(k, k + 5)), tape: V[k + 3] < 0 ? null : T.slice(V[k + 3], end) }); } }
  return was.call(this, kind, b, ext);
};
const s = await newCity(w, { q: 'high' }), H = s.city; H.tallFlush(); P.run = was; told({ kind: Q.CITY, b: begun, ext: [] }); console.log(`the city is up: ${[...talls.values()].reduce((s, m) => s + m.size, 0)} tall ones in ${talls.size} tiles`);
const sent = new Set(), by = new Map(tiles.map((t) => [t.t[0] + ',' + t.t[1], t])), send = (t) => { if (!t || sent.has(t.i)) return; sent.add(t.i); const W = words.subarray(t.t[2], C.tiles[t.i + 1]?.[2] ?? words.length); if (W.length && !E.cityRecords(t.i, put(W.slice(), E.cityKeep), W.length)) throw new Error(`tile ${t.i}'s records`); const a = F.at[t.i], b = F.at[t.i + 1]; if (b > a) E.cityFits(t.i, put(F.P.out.slice(a, b), E.cityKeep), b - a); };
for (const t of open) {
  for (const di of [0, -1, 1]) for (const dj of [0, -1, 1]) send(by.get(t.t[0] + di + ',' + (t.t[1] + dj)));
  for (let n = 0; H.linesOf(t.i) === null; n++) { if (n > 5000) throw new Error(`the lines about tile ${t.i} never came`); await new Promise((f) => setTimeout(f, 1)); }
  const n = H.E.csLines(H.S, t.i), A = H.mem(Float64Array, H.E.csLinesAt(H.S, t.i), n * 10).slice(), p = E.cityStreets(n) >>> 0; new Float64Array(E.memory.buffer, p, A.length).set(A); E.cityStreetsIn(p, n, w.real.setbacks.S);
  if (t.low) { groundOf(t).forEach(told); E.cityJobReset(); let o = t.t[2]; for (const [f, k] of t.first) if (k === t.t[3]) o = f; const q = E.cityFootLow(t.i, o); if (q) throw new Error(`tile ${t.i}: ${q}`); take(); each(t, () => E.cityFootLow(t.i, o)); }
  if (t.tall) { const L = [...(talls.get(t.i)?.values() || [])]; if (!L.length) continue; E.cityJobReset(); let at = 0; const rows = [], tapes = []; for (const e of L) { rows.push(e.row[0], e.row[1], e.row[2], e.tape ? at : -1, e.row[4]); if (e.tape) { tapes.push(...e.tape); at += e.tape.length; } } const q = E.cityFootTall(put(Float64Array.from(rows)), L.length, put(Float64Array.from(tapes)), ...middle(t)); if (q) throw new Error(`tall ones of tile ${t.i}: ${q}`); take(); each(t, () => E.cityFootTall(put(Float64Array.from(rows)), L.length, put(Float64Array.from(tapes)), ...middle(t))); }
}
s.free();

// ---- in with them
const n = { new: 0, cut: 0, gone: 0, ground: 0, base: 0, roof: 0, over: 0, walls: 0, box: 0, skipped: 0 }, parts = [], heads = [];
for (const t of tiles) {
  for (const [first, k] of t.first) if (!t.L[k]) { const e = said.get(first) || NONE; t.L[k] = e; n.new++; if (e.none) n.skipped++; for (const [b, name] of [[4, 'cut'], [16, 'gone'], [2, 'ground'], [2048, 'base'], [1024, 'roof'], [8, 'over'], [128, 'walls'], [4096, 'box']]) if (e.m & b) n[name]++; }
  const part = joined(t.L); parts.push(part); heads.push(part.length, LOW | TALL, F.hdr.tiles[t.i * 3 + 2]);
}
console.log(n); if (odd.length) { console.log(`${odd.length} it can't say as they are:`); for (const e of odd.slice(0, 60)) { const o = e.first, S = new Int16Array(words.buffer), [x, z] = middle(tiles[e.tile]); console.log(`  tile ${e.tile} at ${(x + S[o + 10] / C.q).toFixed(0)}, ${(z + S[o + 11] / C.q).toFixed(0)}: ${e.bad}, ${e.np} roads through it, top ${words[o + 2] / 4}`); } }
{ const place = (e) => { const S = new Int16Array(words.buffer), [x, z] = middle(e.t); return `${(x + S[e.f + 10] / C.q).toFixed(0)}, ${(z + S[e.f + 11] / C.q).toFixed(0)}`; }, same = far.filter((e) => !e.other), other = far.filter((e) => e.other), most = (k) => same.reduce((a, b) => Math.max(a, b[k]), 0);
  console.log(`built both ways: ${far.length}; ${same.length} of the same corners, moved ${most('d').toFixed(3)} m at most, up or down ${most('dy').toFixed(3)} m, ${same.filter((e) => e.d > 0.07).length} by over 7 cm, ${same.filter((e) => e.dy > 0.07).length} up or down by over 7 cm, ${same.filter((e) => e.cell).length} with another wall somewhere; ${other.length} of others`);
  for (const e of [...other, ...same.filter((e) => e.d > 0.07 || e.dy > 0.07 || e.cell)].slice(0, 45)) console.log(`  ${place(e)}: mask ${e.m}, corners ${e.n}, area ${e.area.map((v) => (v / 256)?.toFixed(0))} m2, ${e.d.toFixed(3)} m, ${e.dy.toFixed(3)} m, ${e.cell} cells, ${e.np} roads through`); }
const z = fitsBytes(F.hdr, parts, heads); console.log(`${z0.length} -> ${z.length} bytes`);
if (!look) writeFileSync(`${dir}/buildings.gz`, z); process.exit(0);

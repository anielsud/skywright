// Node suite: what grows (kern/woods.h, src/woodsK.js): cells by the airport, in the woods, in town and at the core's edge, at each
// quality's candidates: plants in them, none in the rivers, on the plazas, the stunt sites or the marina; a stream worker's module
// makes the same as the page's, over a cell past the core too; the grass, none on the runway.
import { quayOf } from './built.js';
import { marinaPatch } from '../../src/sites.js';
import { biome, biomeAll } from '../../src/floraBiome.js';
import { CELL, STRIDE, TUFT } from '../../src/woodsK.js';
import { WoodsK, placeBlock, undone, woodsOf } from './woodskit.js';
import { KEEP_PARTS } from '../../src/airportGround.js';
import { ownAll, ownOf } from '../../src/airportKit.js';
import { noWorld } from '../../src/worldK.js';
import { WorldK } from '../../src/worldK.js';
import { GroundK } from '../../src/groundK.js';
import { Ground, sampleTile } from '../../src/ground.js';
export const nodeSuite = { files: ['kern/woods.h', 'kern/noise.h', 'kern/mapped.h', 'src/mapped.js', 'kern/ground.cpp', 'kern/game.cpp', 'src/woodsK.js', 'src/floraBiome.js', 'src/flora.js', 'kern/placeTrees.h', 'tools/test/woodskit.js', 'tools/test/woodsk.js'], headless: true };
export const cases = () => ['islands', 'lauterbrunnen', 'canyon', 'nyc'].map((id) => ({ id, world: id, cost: id === 'nyc' ? 6 : 3 }));
const far = (A, B, e) => { if (A.length !== B.length) return `${A.length} numbers, now ${B.length}`; for (let k = 0; k < A.length; k++) if (!(Math.abs(A[k] - B[k]) <= e)) return `number ${k}: ${A[k]}, now ${B[k]}`; return ''; };

import { arraysOf } from './ground.js';
import { putIn } from '../../src/kernMod.js';
const within = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if ((P[i + 1] > z) !== (P[j + 1] > z) && x < (P[j] - P[i]) * (z - P[i + 1]) / (P[j + 1] - P[i + 1]) + P[i]) c = !c; return c; }; // (a ring of x, z)

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), { world: w } = await worldAt(c.world), F = w.flora, out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) }), loc = w.loc;
  const K = WorldK.of(w), T4 = [[40, 450], [60, 1000], [150, 2000], [240, 2800]], cells = [[0, 0], [1, -1], [-3, 2], [-12, 9], [20, -17], [-30, -28], [39, 5], [-40, -40], [7, 31], [15, 12]];
  // where nothing grows, as the page's second pass over a cell had it (flora.js barred), and cells by each kind of it
  const plaza = (x, z) => (w.net.areas || []).some((a) => x >= a.bb[0] && x <= a.bb[2] && z >= a.bb[1] && z <= a.bb[3] && within(a.ring, x, z)), sites = w.stunts?.sites || [], M = w.marina && { ...quayOf(w), foot: marinaPatch(w.marinaSite, !!loc.marina.river).F }, f32 = Math.fround;
  const kinds = { plaza, stunts: (x, z) => sites.some((s) => { const [u, v] = s.local(x, z); return s.bare.some((b) => u > b[4] && u < b[5] && v > b[6] && v < b[7]); }),
    marina: (x, z) => { if (!M) return false; const [u, v] = M.L(x, z), f = M.foot; return u > f[0] && u < f[1] && v > f[2] && v < f[3]; }, paving: (x, z) => !!loc.flora?.bare && w.real.bare(x, z) };
  const river = (m) => (x, z) => w.real.waterAt(f32(x), f32(z), m) != null, some = (A, n) => (A?.length ? Array.from({ length: Math.min(n, A.length) }, (_, q) => A[Math.floor(q * A.length / Math.min(n, A.length))]) : []);
  const by = { plaza: some(w.net.areas, 4).map((a) => [(a.bb[0] + a.bb[2]) / 2, (a.bb[1] + a.bb[3]) / 2]), stunts: sites.map((s) => [s.O.x, s.O.z]), marina: M ? [0.1, 0.35, 0.6, 0.9].flatMap((t) => [0.2, 0.8].map((v) => { const f = M.foot, p = M.W(f[0] + (f[1] - f[0]) * v, f[2] + (f[3] - f[2]) * t); return [p.x, p.z]; })) : [], river: some((w.real.rivers || []).flat(), 6).map((p) => [p.x, p.z]) };
  for (const [x, z] of Object.values(by).flat()) cells.push([Math.floor(x / CELL), Math.floor(z / CELL)]);
  let plants = 0; const own = loc.city ? 'city' : loc.flora ? loc.flora.biome : loc.id, none = F.none, GRASS = [0, 1 / 1.2, 1 / 0.55, 1 / 0.4], mask = (x, z) => w.real.forest(x, z);
  const pair = (bid, q, grass = 1) => { // (what the page's Flora is, at quality q; and what it is given besides)
    const L = { ...loc, id: bid, snowline: loc.flora ? loc.flora.snowline : loc.snowline, q }, vars = (G) => { let k = 0; for (const g of G) { g.vars = []; for (let v = 0; v < g.variants; v++) g.vars.push({ idx: k++ }); } return G; }, T = { base: T4[q][0], cand: T4[q][1] };
    const f = { w, mask, sharp: !!loc.city, bid, T, groups: vars(biome(L)), keep: ownOf(loc) ? ownAll(loc).map((A) => [0, 2, 1, 3].map((k) => A.box[k])) : KEEP_PARTS, none, parks: !!loc.flora?.bare, cover: { P: grass, grassInit: () => (grass !== 1 ? grass : { per: 1 / 0.4, desert: bid === 'desert', straw: [0.1, 0.12, 0.02], snowline: loc.snowline }) } };
    if (grass !== 1) return f; return [new WoodsK(woodsOf(f)), { extra: new Map(), rocks: new Set(f.groups.filter((g) => g.rock).flatMap((g) => g.vars.map((v) => v.idx))) }];
  };
  const W = { sampleGrid: (x, z) => w.sampleGrid(x, z) };
  const grown = (k, c, dense, G = K, V = null, X = null, n = null, t = null) => { const b = k.cell(G, c, dense, X, n, t); if (b) plants += b.n; return b; };
  // two cells' plants: the same number, each where the other has it
  const same = (a, b) => (!a || !b ? 'none made' : far([a.nBase, a.nRest], [b.nBase, b.nRest], 0) || far(a.data, b.data, 0.002));
  const at = (i, j, d = 500) => ({ ci: i, cj: j, key: i + ',' + j, d }), got = {}, held = (A, st, m, rocks = null) => { for (let q = 0; q < A.length; q += st) if (!rocks?.has(A[q + 4])) for (const [n, f] of [...Object.entries(kinds), ['river', river(m)]]) if (f(A[q], A[q + 2])) got[n] = (got[n] || 0) + 1; };
  // what the World's build has told its cells of the place, at each quality: the same as worked out here
  { const { E } = K, b = []; let size = 0; for (const q of [0, 1, 2, 3]) { const g = E.vgNew(q) >>> 0; if (!g) { b.push(`quality ${q}: none made`); continue; } const p = E.vgBlock() >>> 0, n = new Float64Array(E.memory.buffer, E.answer() >>> 0, 1)[0], A = new Uint8Array(E.memory.buffer, p, n).slice(), grass = q ? { per: GRASS[q], desert: !!loc.desert, straw: loc.desert ? [0.42, 0.33, 0.17] : [0.32, 0.36, 0.14], snowline: loc.snowline } : 0, B = placeBlock(woodsOf(pair(own, q, grass)));
      const V = E.vgParts(g) >>> 0, nv = new Float64Array(E.memory.buffer, V, 12)[10], want = pair(own, q, grass).groups.reduce((s, x) => s + x.variants, 0); E.vgEnd(g); size = B.length; if (nv !== want) b.push(`quality ${q}: ${nv} variants, not ${want}`); if (A.length !== B.length) b.push(`quality ${q}: ${A.length} bytes, not ${B.length}`); else { const k = A.findIndex((v, i) => v !== B[i]); if (k >= 0) b.push(`quality ${q}: byte ${k} of ${A.length} (slots at ${[...new Int32Array(B.buffer, 0, 18)].join()})`); } }
    add('the build tells the cells of the place what it is', !b.length, b.join('; ') || `${size} bytes`); }
  let bad = '';
  for (const q of [0, 1, 2, 3]) { const [k, Fl] = pair(own, q); for (const [i, j] of cells) for (const dense of [true, false]) { const cc = at(i, j, dense ? 500 : 5000); grown(k, cc, dense); const b = grown(k, { ...cc, warm: 1 }, dense); if (!b) bad ||= `quality ${q}, cell ${i}, ${j}: none made`; else { if (![...b.data].every(Number.isFinite)) bad ||= `quality ${q}, cell ${i}, ${j}: not a number`; held(b.data, STRIDE, 0, Fl.rocks); /* (a boulder's small stones lie round it, wherever that is) */ } } }
  add('plants grow', !bad && plants > 1000, bad || `${plants} in ${cells.length * 16} cells`);
  if (c.id === 'canyon') { const [k] = pair('desert', 3); let n = 0; for (const [i, j] of cells) n += k.cell(K, at(i, j), true).n; add('and in a desert', n > 100, `${n} in ${cells.length} cells`); }
  // its fixed trees, some of them near ones only
  { const X = []; for (let q = 0; q < 60; q++) X.push(CELL * 1 + (q * 37.7) % CELL, -CELL + (q * 91.3) % CELL, 0.5 + q / 100, q % 3); const cc = at(1, -1), b = []; let stood = 0; for (const dense of [true, false]) for (const only of [true, false]) { const [k, Fl] = pair(own, 0); Fl.extra.set(cc.key, X); Fl.exFar = new Map([[cc.key, 20]]); const r = k.cell(K, { ...cc, only }, dense, X, 20, null); if (!r || ![...r.data].every(Number.isFinite)) b.push(`${dense} ${only}: none made`); if (dense && only) stood = r?.n; } add('a cell\'s fixed trees, the far layer\'s and the near ones\'', !b.length && stood > 0, b.join('; ') || `${stood} of 60 stood (none on a road's surface)`); }
  // a stream worker's module: the ground alone, and where there are squares (src/jobsK.js groundIn)
  { const G = new Ground(arraysOf(w.ground)), b = []; const [k, Fl] = pair(own, 1); const KG = GroundK.of(G), told = !!w.squares; if (told) { const { index: q } = w.squares.message(), p = putIn(KG.E, q.is); KG.E.squareIndex(q.a0, q.c0, q.na, q.nc, p); KG.E.hfree(p); } let n = 0, e = w.half - 1e-6;
    for (const [i, j] of cells) { if (Math.max(Math.abs(i), Math.abs(j), Math.abs(i + 1), Math.abs(j + 1)) * CELL > w.half) continue; const r = same(k.cell(K, at(i, j), true), k.cell(KG, at(i, j), true, null, null, null)); if (r) b.push(`${i}, ${j}: ${r}`); else n++; } add('a stream worker makes the same', !b.length && n > 0, b[0] || `${n} cells`);
    // past the core: on the outer tile sent with it; without one, handed back
    const S = 5500, segs = 16, st = S / segs, t = { x0: w.half, z0: 0, st, segs, n: segs + 1, H: new Float32Array((segs + 1) ** 2) }; for (let j = 0; j <= segs; j++) for (let i = 0; i <= segs; i++) t.H[j * (segs + 1) + i] = w.height(t.x0 + i * st, t.z0 + j * st);
    const i0 = Math.round(w.half / CELL); let r = '', past = 0; for (const [i, j] of [[i0 + 3, 4], [i0 + 11, 9], [i0 + 18, 15]]) for (const dense of [true, false]) { const p = k.cell(KG, at(i, j), dense, null, null, t); if (!p || ![...p.data].every(Number.isFinite)) r ||= `${i}, ${j}: none made`; else past += p.n; }
    add('a cell on an outer tile, over its heights; without them handed back to the page', !r && k.cell(KG, at(i0 + 3, 4), true, null, null, null) === null, r || `${past} plants in six cells`); if (told) KG.E.squareForget(); }
  // grass: over the place, then by everything it keeps off: the airfield's paving too, near the airport
  if (c.id === 'nyc' || c.id === 'lauterbrunnen') { /* short on lawns and the airfield, long in a meadow and on an empty lot (tools/bake/emptylots.py) */
    const [k] = pair(own, 3), cc = new Array(75).fill(0.1), S = { nyc: [[[-6644, 4878], 'g', 'a lawn of Central Park'], [[2824, -1808], 'e', 'an empty lot']], lauterbrunnen: [[[300, -900], 'g', 'the airfield'], [[520, -960], 'e', 'a meadow']] }[c.id];
    for (const [[x, z], a, what] of S) { const R = k.tufts(K, Math.floor(x / 16), Math.floor(z / 16), cc), n = R.g.length / TUFT, m = R.e.length / TUFT, A = R[a]; let low = 9, high = 0; for (let u = 3; u < A.length; u += TUFT) { low = Math.min(low, A[u]); high = Math.max(high, A[u]); } add(`${what}: ${a === 'g' ? 'short' : 'long'} grass`, (a === 'g' ? n > 50 && m < n / 4 && high < 0.2 : m > 50 && n < m / 4 && low > 0.3), `${n} short, ${m} long, ${low.toFixed(2)} to ${high.toFixed(2)} m`); } }
  { const [k] = pair(own, 3), cc = new Array(75).fill(0.1), at = { nyc: [-6600, 4040], lauterbrunnen: [8700, 4100] }[c.id]; if (at) { /* ferns: a mountain wood's, never New York's (the owner, 2027-01-01) */
    let n = 0, all = 0; for (let i = -12; i < 12; i++) for (let j = -12; j < 12; j++) { const R = k.tufts(K, Math.floor(at[0] / 16) + i, Math.floor(at[1] / 16) + j, cc); n += R.f.length / TUFT; all += (R.g.length + R.e.length) / TUFT; } add('ferns in the mountains\' woods, none in the city', all > 100 && (c.id === 'nyc' ? !n : n > 20), `${n} ferns, ${all} of grass`); } }
  const near = []; for (const x of [-250, -190, -100, 0, 30, 80, 140, 325, 400]) for (const z of [-905, -300, 0, 210, 880]) near.push([Math.floor(x / 16), Math.floor(z / 16)]);
  for (const [kind, P] of Object.entries(by)) for (const [x, z] of P) for (const d of kind === 'stunts' ? [-160, 0, 140] : [-24, 0, 24]) near.push([Math.floor((x + d) / 16), Math.floor((z + d / 2) / 16)]);
  { const [k] = pair(own, 3), b = []; let n = 0, paved = 0; for (let q = 0; q < 24 + near.length; q++) {
      const [ci, cj] = q < 24 ? [-40 + q * 7, 30 - q * 5] : near[q - 24], cc = Array.from({ length: 75 }, (_, i) => 0.05 + ((q * 7 + i * 3) % 11) / 20), R = k.tufts(K, ci, cj, cc);
      for (const a of ['g', 'e', 'f']) { const A = R[a]; if (![...A].every(Number.isFinite)) b.push(`${ci}, ${cj} ${a}: not a number`); held(A, TUFT, 0); for (let u = 0; u < A.length; u += TUFT) paved += Math.abs(A[u] - w.runway.x) < w.runway.width / 2 - 1 && Math.abs(A[u + 2] - w.runway.z) < w.runway.len / 2 - 1 ? 1 : 0; n += A.length / TUFT; } }
    add('grass grows, none of it on the runway', !b.length && n > 100 && !paved, b[0] || `${Math.round(n)} tufts, ${paved} on the runway`); }
  add('nothing on the plazas, the stunt sites, the marina or in the rivers', !Object.keys(got).length && Object.values(by).some((P) => P.length), JSON.stringify(got)); undone(K);
  if (c.id === 'nyc') { const L = ['city', 'alpine', 'islands', 'rim', 'desert'].map((id, q) => [id, biomeAll({ id, snowline: 100 }).length, K.E.woodsKinds(q)]), o = L.find((l) => l[1] !== l[2]); add('each biome has as many kinds of plant as the module', !o, o ? o.join(' ') : L.map((l) => `${l[0]} ${l[1]}`).join(', ')); }
  return out;
}

// Node suite: what grows, in C++ (kern/woods.h, src/woodsK.js), against the JavaScript it was ported from (tools/test/ref/floraGen.js, floraBiome.js):
// cells by the airport, in the woods, in town and at the core's edge, at each quality's candidates, over the page's module and over a stream
// worker's; a cell past the core on an outer tile; the grass. The same plants in the same places; and the species lists line up with the module's.
import { genCellData, grassCell } from './ref/floraGen.js';
import { biome as biomeRef } from './ref/floraBiome.js';
import { biome, biomeAll } from '../../src/floraBiome.js';
import { CELL, STRIDE, TUFT, WoodsK, woodsOf } from '../../src/woodsK.js';
import { WorldK } from '../../src/worldK.js';
import { GroundK } from '../../src/groundK.js';
import { Ground, sampleTile } from '../../src/ground.js';
export const nodeSuite = { files: ['kern/woods.h', 'kern/noise.h', 'kern/ground.cpp', 'kern/game.cpp', 'src/woodsK.js', 'src/floraBiome.js', 'src/flora.js', 'tools/test/ref/floraGen.js', 'tools/test/ref/floraBiome.js', 'tools/test/woodsk.js'], headless: true };
export const cases = () => ['islands', 'lauterbrunnen', 'canyon', 'nyc'].map((id) => ({ id, world: id, cost: id === 'nyc' ? 6 : 3 }));
const far = (A, B, e) => { if (A.length !== B.length) return `${A.length} numbers, now ${B.length}`; for (let k = 0; k < A.length; k++) if (!(Math.abs(A[k] - B[k]) <= e)) return `number ${k}: ${A[k]}, now ${B[k]}`; return ''; };

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), { world: w } = await worldAt(c.world), F = w.flora, out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) }), loc = w.loc;
  const K = WorldK.of(w), T4 = [[40, 450], [60, 1000], [150, 2000], [240, 2800]], cells = [[0, 0], [1, -1], [-3, 2], [-12, 9], [20, -17], [-30, -28], [39, 5], [-40, -40], [7, 31], [15, 12]], look = new Map();
  for (const x of F.vars) look.set(x.sp, x); let plants = 0, exact = 0, tJ = 0, tK = 0;
  const pair = (bid, q) => { // (what the page's Flora is, at quality q; the reference's)
    const L = { ...loc, id: bid, snowline: loc.flora ? loc.flora.snowline : loc.snowline, q }, vars = (G) => { let k = 0; for (const g of G) { g.vars = []; for (let v = 0; v < g.variants; v++) g.vars.push({ idx: k++ }); } return G; }, T = { base: T4[q][0], cand: T4[q][1] };
    const f = { w, mask: F.mask, sharp: F.sharp, bid, T, groups: vars(biome(L)), keep: F.keep, cover: { P: 1, grassInit: () => ({ per: 1 / 0.4, desert: bid === 'desert', straw: [0.1, 0.12, 0.02], snowline: loc.snowline }) } };
    return [new WoodsK(woodsOf(f)), { T, groups: vars(biomeRef(L)), keep: F.keep, extra: new Map(), sharp: F.sharp, bare: null, forestAt: (x, z) => F.forestAt(x, z), cid: null }];
  };
  const W = { noise: w.noise, loc: { seed: loc.seed, flora: loc.flora }, waterLevel: w.waterLevel, net: w.net, sampleGrid: (x, z) => w.sampleGrid(x, z), nearRoad: (x, z, d) => w.nearRoad(x, z, d), layout: w.layout };
  const same = (k, Fl, c, dense, G = K, V = W, X = null, n = null, t = null) => { Fl.cid = []; const t0 = performance.now(), a = genCellData(V, Fl, c, dense), t1 = performance.now(), b = k.cell(G, c, dense, X, n, t); if (t0 && c.warm) { tJ += t1 - t0; tK += performance.now() - t1; }
    if (!b) return 'none made'; plants += a.n; for (let q = 0; q < a.data.length; q++) if (a.data[q] === b.data[q]) exact++; return far(Fl.cid, b.id, 0) || far([a.nBase, a.nRest], [b.nBase, b.nRest], 0) || far(a.data, b.data, 0.002); };
  let bad = ''; const at = (i, j, d = 500) => ({ ci: i, cj: j, key: i + ',' + j, d });
  for (const q of [0, 1, 2, 3]) { const [k, Fl] = pair(F.bid, q); for (const [i, j] of cells) for (const dense of [true, false]) { const cc = at(i, j, dense ? 500 : 5000), r = same(k, Fl, cc, dense) || same(k, Fl, { ...cc, warm: 1 }, dense); if (r) bad ||= `quality ${q}, cell ${i}, ${j}${dense ? ', dense' : ''}: ${r}`; } }
  add('the same plants in the same places', !bad && plants > 1000, bad || `${plants} in ${cells.length * 16} cells, ${(exact / plants / STRIDE * 100).toFixed(2)}% of their numbers to the bit; a cell ${(tJ / cells.length / 8).toFixed(2)} ms, now ${(tK / cells.length / 8).toFixed(2)}`);
  if (c.id === 'canyon') { bad = ''; const [k, Fl] = pair('desert', 3); for (const [i, j] of cells) bad ||= same(k, Fl, at(i, j), true); add('a desert\'s, the same', !bad, bad || `${cells.length} cells`); }
  // a cell that has a chunk of the streets put in while it is made, and the page then doing work of its own in the module (the traffic laid over it again): its tables aren't written over
  if (w.layout?.on) { const [k] = pair(F.bid, 1), E = K.E, b = [], sum = (o) => o.n + ':' + o.data.join(); let asked = 0; for (const [i, j] of cells) { const cc = at(i, j), was = sum(k.cell(K, cc, true, null, null, null)); for (const [q, s] of [...K.at]) K.out(q, s);
      K.chunk = function (...a) { const r = WorldK.prototype.chunk.apply(this, a); asked++; E.areset(); const n = 1 << 16, p = E.aalloc(n) >>> 0; new Uint8Array(E.memory.buffer, p, n).fill(0x5b); return r; };
      try { if (sum(k.cell(K, cc, true, null, null, null)) !== was) b.push(`cell ${i}, ${j}: other plants`); } catch (e) { b.push(`cell ${i}, ${j}: ${e.message}`); } finally { delete K.chunk; } }
    add('the page at work in the module half way through a cell: the same plants', !b.length && asked > 0, b.join('; ') || `${asked} times`); }
  // its fixed trees, some of them near ones only
  { const X = []; for (let q = 0; q < 60; q++) X.push(CELL * 1 + (q * 37.7) % CELL, -CELL + (q * 91.3) % CELL, 0.5 + q / 100, q % 3); const cc = at(1, -1), b = []; let stood = 0; for (const dense of [true, false]) for (const only of [true, false]) { const [k, Fl] = pair(F.bid, 0); Fl.extra.set(cc.key, X); Fl.exFar = new Map([[cc.key, 20]]); const r = same(k, Fl, { ...cc, only }, dense, K, W, X, 20); if (r) b.push(`${dense} ${only}: ${r}`); if (dense && only) stood = k.cell(K, { ...cc, only }, true, X, 20, null).n; } add('a cell\'s fixed trees, the far layer\'s and the near ones\'', !b.length, b.join('; ') || `${stood} of 60 stood (none on a road's surface)`); }
  // a stream worker's module: the ground alone, the layout's chunks that are in
  { const LY = w.layout, G = new Ground(w.ground.data()), b = []; const [k, Fl] = pair(F.bid, 1); if (LY?.on) for (const a of LY.active.values()) G.addChunk(LY.physData(a)); const KG = GroundK.of(G); let n = 0, e = w.half - 1e-6, V = { ...W, sampleGrid: (x, z) => G.sampleGrid(Math.min(x, e), Math.min(z, e)), /* (the core's last metre is its edge's) */ layout: G.chunks.size ? { on: true, kindAt: (x, z) => G.kindAt(x, z), pavedAt: (x, z) => { const q = G.kindAt(x, z); return q >= 2 && q !== 255; } } : null };
    for (const [i, j] of cells) { const r = same(k, Fl, at(i, j), true, KG, V); if (r) b.push(`${i}, ${j}: ${r}`); else n++; } add('a stream worker makes the same', !b.length, b[0] || `${n} cells, ${G.chunks.size} chunks in`);
    // past the core: on the outer tile sent with it; without one, handed back
    const S = 5500, segs = 16, st = S / segs, t = { x0: w.half, z0: 0, st, segs, n: segs + 1, H: new Float32Array((segs + 1) ** 2) }; for (let j = 0; j <= segs; j++) for (let i = 0; i <= segs; i++) t.H[j * (segs + 1) + i] = w.height(t.x0 + i * st, t.z0 + j * st);
    const O = { ...W, layout: null, sampleGrid: (x, z) => sampleTile(t, x, z) }, i0 = Math.round(w.half / CELL); let r = ''; for (const [i, j] of [[i0 + 3, 4], [i0 + 11, 9], [i0 + 18, 15]]) for (const dense of [true, false]) r ||= same(k, Fl, at(i, j), dense, KG, O, null, null, t);
    add('a cell on an outer tile, over its heights; without them handed back to the page', !r && k.cell(KG, at(i0 + 3, 4), true, null, null, null) === null, r || 'six cells'); }
  // grass
  { const [k] = pair(F.bid, 3), g = woodsOf({ w, mask: F.mask, bid: F.bid, T: F.T, groups: F.groups, keep: [], cover: { P: 1, grassInit: () => ({ per: 1 / 0.4, desert: false, straw: [0.1, 0.12, 0.02], snowline: loc.snowline }) } }).grass, b = []; let n = 0, tj = 0, tk = 0; for (const G of [k, ...(c.id === 'canyon' ? [pair('desert', 3)[0]] : [])]) for (let q = 0; q < 24; q++) {
      const ci = -40 + q * 7, cj = 30 - q * 5, cc = Array.from({ length: 12 }, (_, i) => 0.05 + ((q * 7 + i * 3) % 11) / 20), f = q % 3 ? 0.1 : 0.7, t0 = performance.now(), J = grassCell(W, ci, cj, { cc, F: f, ...g, desert: G !== k }), t1 = performance.now(), R = G.tufts(K, ci, cj, cc, f); tj += t1 - t0; tk += performance.now() - t1; ['g', 'e', 'f'].forEach((a, w) => { const M = J[a], C = J[a + 'c'], k = M.length / 16, V = new Float32Array(k * TUFT), B = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < k; i++) { const m = i * 16; V.set([M[m + 12], M[m + 13], M[m + 14], M[m + 5], M[m], M[m + 8], C[i * 3], C[i * 3 + 1], C[i * 3 + 2]], i * TUFT); for (let u = 0; u < 3; u++) { const h = M[m + 5] * 1.3 + 0.3; B[u] = Math.min(B[u], M[m + 12 + u] - (u === 1 ? 0.2 : h)); B[u + 3] = Math.max(B[u + 3], M[m + 12 + u] + h); } } const d = far(V, R[a], 1e-3) || (k ? far(B, R.b.subarray(w * 6, w * 6 + 6), 0.01) : ''); if (d) b.push(`${ci}, ${cj} ${a}: ${d}`); n += k; }); }
    add('the same grass', !b.length && n > 100, b[0] || `${Math.round(n)} tufts, ${tj.toFixed(0)} ms, now ${tk.toFixed(0)}`); }
  if (c.id === 'nyc') { const L = ['city', 'alpine', 'islands', 'rim', 'desert'].map((id, q) => [id, biomeAll({ id, snowline: 100 }).length, K.E.woodsKinds(q), biomeRef({ id, snowline: 100, q: 3 }).map((g) => g.sp + (g.variants)).join(), biomeAll({ id, snowline: 100 }).map((g) => g.sp + g.variants).join()]), o = L.find((l) => l[1] !== l[2] || l[3] !== l[4]); add('each biome\'s plants are the module\'s, in its order', !o, o ? o.join(' ') : L.map((l) => `${l[0]} ${l[1]}`).join(', ')); }
  return out;
}

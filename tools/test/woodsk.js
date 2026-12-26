// Node suite: what grows (kern/woods.h, src/woodsK.js): cells by the airport, in the woods, in town and at the core's edge, at each
// quality's candidates: plants in them, none in the rivers, on the plazas, the stunt sites or the marina; a stream worker's module
// makes the same as the page's, over a cell past the core too; the grass, none on the runway.
import { biome, biomeAll } from '../../src/floraBiome.js';
import { CELL, STRIDE, TUFT } from '../../src/woodsK.js';
import { WoodsK, placeBlock, undone, woodsOf } from './woodskit.js';
import { KEEP_PARTS } from '../../src/airportGround.js';
import { noWorld } from '../../src/worldK.js';
import { inside } from '../../src/roadgrade.js';
import { WorldK } from '../../src/worldK.js';
import { GroundK } from '../../src/groundK.js';
import { Ground, sampleTile } from '../../src/ground.js';
export const nodeSuite = { files: ['kern/woods.h', 'kern/noise.h', 'kern/mapped.h', 'src/mapped.js', 'kern/ground.cpp', 'kern/game.cpp', 'src/woodsK.js', 'src/floraBiome.js', 'src/flora.js', 'kern/placeTrees.h', 'tools/test/woodskit.js', 'tools/test/woodsk.js'], headless: true };
export const cases = () => ['islands', 'lauterbrunnen', 'canyon', 'nyc'].map((id) => ({ id, world: id, cost: id === 'nyc' ? 6 : 3 }));
const far = (A, B, e) => { if (A.length !== B.length) return `${A.length} numbers, now ${B.length}`; for (let k = 0; k < A.length; k++) if (!(Math.abs(A[k] - B[k]) <= e)) return `number ${k}: ${A[k]}, now ${B[k]}`; return ''; };

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), { world: w } = await worldAt(c.world), F = w.flora, out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) }), loc = w.loc;
  const K = WorldK.of(w), T4 = [[40, 450], [60, 1000], [150, 2000], [240, 2800]], cells = [[0, 0], [1, -1], [-3, 2], [-12, 9], [20, -17], [-30, -28], [39, 5], [-40, -40], [7, 31], [15, 12]];
  // where nothing grows, as the page's second pass over a cell had it (flora.js barred), and cells by each kind of it
  const plaza = (x, z) => (w.net.areas || []).some((a) => x >= a.bb[0] && x <= a.bb[2] && z >= a.bb[1] && z <= a.bb[3] && inside(a.ring, x, z)), sites = w.stunts?.sites || [], M = w.marina, f32 = Math.fround, turned = (o, x, z) => { const u = x - (o.O || o).x, v = z - (o.O || o).z; return [u * o.cs - v * o.sn, u * o.sn + v * o.cs]; };
  const kinds = { plaza, stunts: (x, z) => sites.some((s) => { const [u, v] = turned(s, x, z), P = s.P; return s === w.stunts.evel ? Math.abs(v) < 40 && ((u > P.runStart - 12 && u < 2) || (u > P.gap - 2 && u < P.runEnd + 12)) : Math.abs(u) < s.L.pad[0] + 12 && Math.abs(v) < s.L.pad[1] + 12; }),
    marina: (x, z) => { if (!M) return false; const [u, v] = turned(M, x, z), f = M.foot; return u > f[0] && u < f[1] && v > f[2] && v < f[3]; }, paving: (x, z) => !!loc.flora?.bare && w.real.bare(x, z) };
  const river = (m) => (x, z) => w.real.waterAt(f32(x), f32(z), m) != null, some = (A, n) => (A?.length ? Array.from({ length: Math.min(n, A.length) }, (_, q) => A[Math.floor(q * A.length / Math.min(n, A.length))]) : []);
  const by = { plaza: some(w.net.areas, 4).map((a) => [(a.bb[0] + a.bb[2]) / 2, (a.bb[1] + a.bb[3]) / 2]), stunts: sites.map((s) => [s.O.x, s.O.z]), marina: M ? [0.1, 0.35, 0.6, 0.9].flatMap((t) => [0.2, 0.8].map((v) => { const f = M.foot, p = M.W(f[0] + (f[1] - f[0]) * v, f[2] + (f[3] - f[2]) * t); return [p.x, p.z]; })) : [], river: some((w.real.rivers || []).flat(), 6).map((p) => [p.x, p.z]) };
  for (const [x, z] of Object.values(by).flat()) cells.push([Math.floor(x / CELL), Math.floor(z / CELL)]);
  let plants = 0; const own = loc.city ? 'city' : loc.flora ? loc.flora.biome : loc.id, none = F.none, GRASS = [0, 1 / 1.2, 1 / 0.55, 1 / 0.4], mask = (x, z) => w.real.forest(x, z);
  const pair = (bid, q, grass = 1) => { // (what the page's Flora is, at quality q; and what it is given besides)
    const L = { ...loc, id: bid, snowline: loc.flora ? loc.flora.snowline : loc.snowline, q }, vars = (G) => { let k = 0; for (const g of G) { g.vars = []; for (let v = 0; v < g.variants; v++) g.vars.push({ idx: k++ }); } return G; }, T = { base: T4[q][0], cand: T4[q][1] };
    const f = { w, mask, sharp: !!loc.city, bid, T, groups: vars(biome(L)), keep: KEEP_PARTS, none, parks: !!loc.flora?.bare, cover: { P: grass, grassInit: () => (grass !== 1 ? grass : { per: 1 / 0.4, desert: bid === 'desert', straw: [0.1, 0.12, 0.02], snowline: loc.snowline }) } };
    if (grass !== 1) return f; return [new WoodsK(woodsOf(f)), { extra: new Map(), rocks: new Set(f.groups.filter((g) => g.rock).flatMap((g) => g.vars.map((v) => v.idx))) }];
  };
  const W = { sampleGrid: (x, z) => w.sampleGrid(x, z), layout: w.layout };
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
  // a cell that has a chunk of the streets put in while it is made, and the page then doing work of its own in the module (the traffic laid over it again): its tables aren't written over
  if (w.layout?.on) { const [k] = pair(own, 1), E = K.E, b = [], sum = (o) => o.n + ':' + o.data.join(); let asked = 0; for (const [i, j] of cells) { const cc = at(i, j), was = sum(k.cell(K, cc, true, null, null, null)); for (const [q, s] of [...K.at]) K.out(q, s);
      K.chunk = function (...a) { const r = WorldK.prototype.chunk.apply(this, a); asked++; E.areset(); const n = 1 << 16, p = E.aalloc(n) >>> 0; new Uint8Array(E.memory.buffer, p, n).fill(0x5b); return r; };
      try { if (sum(k.cell(K, cc, true, null, null, null)) !== was) b.push(`cell ${i}, ${j}: other plants`); } catch (e) { b.push(`cell ${i}, ${j}: ${e.message}`); } finally { delete K.chunk; } }
    add('the page at work in the module half way through a cell: the same plants', !b.length && asked > 0, b.join('; ') || `${asked} times`); }
  // its fixed trees, some of them near ones only
  { const X = []; for (let q = 0; q < 60; q++) X.push(CELL * 1 + (q * 37.7) % CELL, -CELL + (q * 91.3) % CELL, 0.5 + q / 100, q % 3); const cc = at(1, -1), b = []; let stood = 0; for (const dense of [true, false]) for (const only of [true, false]) { const [k, Fl] = pair(own, 0); Fl.extra.set(cc.key, X); Fl.exFar = new Map([[cc.key, 20]]); const r = k.cell(K, { ...cc, only }, dense, X, 20, null); if (!r || ![...r.data].every(Number.isFinite)) b.push(`${dense} ${only}: none made`); if (dense && only) stood = r?.n; } add('a cell\'s fixed trees, the far layer\'s and the near ones\'', !b.length && stood > 0, b.join('; ') || `${stood} of 60 stood (none on a road's surface)`); }
  // a stream worker's module: the ground alone, the layout's chunks that are in
  { const LY = w.layout, G = new Ground(w.ground.data()), b = []; const [k, Fl] = pair(own, 1); if (LY?.on) for (const a of LY.active.values()) G.addChunk(LY.physData(a)); const KG = GroundK.of(G); let n = 0, e = w.half - 1e-6, V = { ...W, sampleGrid: (x, z) => G.sampleGrid(Math.min(x, e), Math.min(z, e)), /* (the core's last metre is its edge's) */ layout: G.chunks.size ? { on: true, kindAt: (x, z) => G.kindAt(x, z), pavedAt: (x, z) => { const q = G.kindAt(x, z); return q >= 2 && q !== 255; } } : null };
    for (const [i, j] of cells) { if (Math.max(Math.abs(i), Math.abs(j), Math.abs(i + 1), Math.abs(j + 1)) * CELL > w.half) continue; const r = same(k.cell(K, at(i, j), true), k.cell(KG, at(i, j), true, null, null, null)); if (r) b.push(`${i}, ${j}: ${r}`); else n++; } add('a stream worker makes the same', !b.length && n > 0, b[0] || `${n} cells, ${G.chunks.size} chunks in`);
    // past the core: on the outer tile sent with it; without one, handed back
    const S = 5500, segs = 16, st = S / segs, t = { x0: w.half, z0: 0, st, segs, n: segs + 1, H: new Float32Array((segs + 1) ** 2) }; for (let j = 0; j <= segs; j++) for (let i = 0; i <= segs; i++) t.H[j * (segs + 1) + i] = w.height(t.x0 + i * st, t.z0 + j * st);
    const i0 = Math.round(w.half / CELL); let r = '', past = 0; for (const [i, j] of [[i0 + 3, 4], [i0 + 11, 9], [i0 + 18, 15]]) for (const dense of [true, false]) { const p = k.cell(KG, at(i, j), dense, null, null, t); if (!p || ![...p.data].every(Number.isFinite)) r ||= `${i}, ${j}: none made`; else past += p.n; }
    add('a cell on an outer tile, over its heights; without them handed back to the page', !r && k.cell(KG, at(i0 + 3, 4), true, null, null, null) === null, r || `${past} plants in six cells`); }
  // grass: over the place, then by everything it keeps off: the airfield's paving too, near the airport
  const near = []; for (const x of [-250, -190, -100, 0, 30, 80, 140, 325, 400]) for (const z of [-905, -300, 0, 210, 880]) near.push([Math.floor(x / 16), Math.floor(z / 16)]);
  for (const [kind, P] of Object.entries(by)) for (const [x, z] of P) for (const d of kind === 'stunts' ? [-160, 0, 140] : [-24, 0, 24]) near.push([Math.floor((x + d) / 16), Math.floor((z + d / 2) / 16)]);
  { const [k] = pair(own, 3), b = []; let n = 0, paved = 0; for (let q = 0; q < 24 + near.length; q++) {
      const [ci, cj] = q < 24 ? [-40 + q * 7, 30 - q * 5] : near[q - 24], cc = Array.from({ length: 12 }, (_, i) => 0.05 + ((q * 7 + i * 3) % 11) / 20), R = k.tufts(K, ci, cj, cc);
      for (const a of ['g', 'e', 'f']) { const A = R[a]; if (![...A].every(Number.isFinite)) b.push(`${ci}, ${cj} ${a}: not a number`); held(A, TUFT, 0); for (let u = 0; u < A.length; u += TUFT) paved += Math.abs(A[u] - w.runway.x) < w.runway.width / 2 - 1 && Math.abs(A[u + 2] - w.runway.z) < w.runway.len / 2 - 1 ? 1 : 0; n += A.length / TUFT; } }
    add('grass grows, none of it on the runway', !b.length && n > 100 && !paved, b[0] || `${Math.round(n)} tufts, ${paved} on the runway`); }
  add('nothing on the plazas, the stunt sites, the marina or in the rivers', !Object.keys(got).length && Object.values(by).some((P) => P.length), JSON.stringify(got)); undone(K);
  if (c.id === 'nyc') { const L = ['city', 'alpine', 'islands', 'rim', 'desert'].map((id, q) => [id, biomeAll({ id, snowline: 100 }).length, K.E.woodsKinds(q)]), o = L.find((l) => l[1] !== l[2]); add('each biome has as many kinds of plant as the module', !o, o ? o.join(' ') : L.map((l) => `${l[0]} ${l[1]}`).join(', ')); }
  return out;
}

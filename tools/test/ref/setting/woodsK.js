// What grows, in compiled code (kern/woods.h): a cell's trees, bushes, logs and stones (flora.js Flora), and a grass cell's tufts
// (GroundCover). The stream workers make them over their own ground (kern/jobs.cpp), the page over the game's
// (worldK.js): the same code, the same cells.
//  - what a place's cells read that is small stays in the module (set: the species, the towns, the airport's rectangles)
//  - its two big tables (every road point, World.roadHash; the mapped forests' raster, realworld.js cover) are shared by all the
//    threads, and a cell is sent the few rows of them it can reach
//  - where nothing at all grows (a plaza, a stunt site, the marina, a mapped river, a city's paving) goes in with the place too
import { putIn, outOf } from '../../../../src/kernMod.js';
import { mappedIn, mappedOf } from '../../../../src/mapped.js';
import { block } from '../../../../src/jobsK.js';

export const CELL = 275; // 22000 / 80: cells tile the core map and the 5500 m outer tiles exactly
export const STRIDE = 6; // an instance: x, y, z, scale, variant, yaw
export const TUFT = 12; // a tuft: the renderer's record
export const OPEN_C = 450; // (a city's park trees: Low's candidates, which plant the open lawns too: kern/woods.h trueShare)
const BIOMES = ['city', 'alpine', 'islands', 'rim', 'desert'], DENSE = 1, ROCK = 2, ALIGN = 4, UNDER = 8, CS = 16;

// what the cells of a place read, from its Flora: numbers and shared arrays only, so it can be posted to a worker
export function woodsOf(F) {
  const W = F.w, fl = W.loc.flora, C = F.mask ? W.real?.cover : null, g = F.cover?.P ? F.cover.grassInit() : null;
  // (a real place's altitudes mapped onto its biome's: realworld.js flora.h, a straight line)
  const r6 = (v) => Math.round(v * 1e6) / 1e6, mul = fl ? r6(fl.h(1) - fl.h(0)) : 1, off = fl ? r6(-fl.h(0) / mul) : 0;
  return { biome: Math.max(0, BIOMES.indexOf(F.bid) < 0 ? BIOMES.length - 1 : BIOMES.indexOf(F.bid)), sharp: !!(C && F.sharp), base: F.T.base, cand: F.T.cand, seed: W.loc.seed,
    wl: W.waterLevel, snow: (fl ? fl.snowline : W.loc.snowline) ?? 1e9, off, mul, up: fl?.wl || 0, grass: g, keep: F.keep, none: F.none || [], parks: C && F.parks ? 1 : 0, mapped: mappedOf(W), towns: W.net.towns.map((t) => [t.c.x, t.c.z, t.size]), roads: W.roadHash,
    kinds: F.groups.map((g) => [g.at, (g.denseOnly ? DENSE : 0) | (g.rock ? ROCK : 0) | (g.align ? ALIGN : 0) | (g.sp === 'shrub' || g.opts?.sapling ? UNDER : 0), g.vars[0].idx, g.vars.length]),
    cover: C ? { x0: C.x0, z0: C.z0, size: C.size, n: C.n, get d() { return C.d; } } : null };
}
// the rows of the two big tables a square of side S at (x0, z0) can reach: [each road cell's first point, the points, the forests' raster], null: none; what they are into n
function rowsOf(m, n, x0, z0, S, forest) {
  const R = m.roads, C = R.C, i0 = Math.max(R.i0, Math.floor(x0 / C) - 1), j0 = Math.max(R.j0, Math.floor(z0 / C) - 1), ni = Math.max(0, Math.min(R.i0 + R.nI, Math.floor((x0 + S) / C) + 2) - i0), nj = Math.max(0, Math.min(R.j0 + R.nJ, Math.floor((z0 + S) / C) + 2) - j0);
  const out = [null, null, null], rows = []; let k = 0; n[0] = i0; n[1] = j0; n[2] = ni; n[3] = nj;
  if (ni && nj) {
    const st = (out[0] = new Int32Array(ni * nj + 1)); for (let j = 0; j < nj; j++) { const c = (j0 + j - R.j0) * R.nI + i0 - R.i0, a = R.start[c]; for (let i = 0; i < ni; i++) st[j * ni + i] = k + R.start[c + i] - a; const e = R.start[c + ni]; if (e > a) rows.push([k, a, e]); k += e - a; }
    st[ni * nj] = k; const d = (out[1] = new Float32Array(k * 3)); for (const [w, a, e] of rows) d.set(R.d.subarray(a * 3, e * 3), w * 3);
  }
  const V = forest ? m.cover : null; n[4] = n[5] = n[6] = n[7] = 0;
  if (V) { const q = V.n / V.size, a0 = Math.max(0, Math.floor((x0 - V.x0 - 8) * q)), b0 = Math.max(0, Math.floor((z0 - V.z0 - 8) * q)), a1 = Math.min(V.n, Math.floor((x0 + S - V.x0 + 8) * q) + 1), b1 = Math.min(V.n, Math.floor((z0 + S - V.z0 + 8) * q) + 1);
    if (a1 > a0 && b1 > b0) { const w = a1 - a0; n[4] = a0; n[5] = b0; n[6] = w; n[7] = b1 - b0; const o = (out[2] = new Uint8Array(w * n[7])); for (let b = b0; b < b1; b++) o.set(V.d.subarray(b * V.n + a0, b * V.n + a1), (b - b0) * w); } }
  return out;
}
// what a module is told of a place: kern/woods.h woodsSet's two lists
function placeOf(m) {
  const C = m.cover, g = m.grass; return [Float64Array.of(m.wl, m.snow, m.off, m.mul, m.up, m.roads.C, C?.x0 || 0, C?.z0 || 0, C?.size || 1, g?.per || 0, ...(g?.straw || [0, 0, 0]), g?.snowline ?? 1e9, ...m.keep.flat(), ...m.towns.flat(), ...m.none.flat()),
    Int32Array.of(m.seed, m.biome, m.sharp ? 1 : 0, m.base, m.cand, m.kinds.length, m.keep.length, m.towns.length, C?.n || 0, g?.desert ? 1 : 0, m.none.length, m.parks, ...m.kinds.flat())];
}
// ---- the stream workers' jobs (kern/jobs.cpp JOB_WOODS, JOB_CELLS, JOB_TUFTS): their bytes, their answers read
export const placeBlock = (m) => { const p = m.mapped; return block([...placeOf(m), p.d, p.n, p.seg, p.box, p.ring, p.start, p.sand]); };
const cellNums = (c, n) => { const nX = c.extra ? c.extra.length / 4 : 0; n[8] = c.ci; n[9] = c.cj; n[10] = (c.dense ? 1 : 0) | (c.only ? 2 : 0); n[11] = nX; n[12] = c.exFar == null ? nX : Math.min(nX, c.exFar); return n; };
export const cellsBlock = (m, cells) => block([Int32Array.of(cells.length), ...cells.flatMap((c) => { const n = cellNums(c, new Int32Array(13)), R = rowsOf(m, n, c.ci * CELL, c.cj * CELL, CELL, !c.only); return [n, ...R, c.extra ? Float64Array.from(c.extra) : null]; }), Float64Array.from(cells, (c) => c.d ?? 0)]);
export const tuftsBlock = (m, cells) => block([Int32Array.of(cells.length), ...cells.flatMap((c) => { const n = new Int32Array(10), R = rowsOf(m, n, c.ci * CS, c.cj * CS, CS, true); n[8] = c.ci; n[9] = c.cj; return [n, ...R, Float64Array.from(c.cc)]; }), null]);
// (page: it stands on ground the worker hasn't got: the page makes it)
export function cellsRead(cells, [t, f]) { const T = new Int32Array(t); return cells.map((c, k) => { const [n, nBase, nRest, at] = T.subarray(k * 5), o = { k: c.k, dense: c.dense, only: !!c.only }; return n < 0 ? { ...o, page: true } : { ...o, data: new Float32Array(f, at * 4, n * STRIDE), n, nBase, nRest }; }); }
export function tuftsRead(cells, [t, f]) { const T = new Int32Array(t); return cells.map((c, k) => { const [ok, ...n] = T.subarray(k * 5, k * 5 + 5), o = { k: c.k, ci: c.ci, cj: c.cj }; if (ok < 0) return { ...o, page: true }; let at = n[3] * 4; ['g', 'e', 'f'].forEach((q, i) => { o[q] = new Float32Array(f, at, n[i] * TUFT); at += n[i] * TUFT * 4; }); o.b = new Float32Array(f, at, 18); return o; }); }

const TOLD = new WeakMap(); // (whose place a module was last told of)
export class WoodsK {
  constructor(m) { this.m = m; }
  // K: a GroundK or WorldK; its module told of the place, unless it's the one it was last told of
  on(K) {
    const E = K.E; if (TOLD.get(E) === this) return E; TOLD.set(E, this); const m = this.m; E.areset(); E.woodsSet(...placeOf(m).map((A) => putIn(E, A, E.aalloc))); if (!K.mapped) mappedIn(E, m.mapped); return E; /* (the World's own has them: worldK.js) */
  }
  // a cell's start: its ground's chunks in, the rows it can reach of the big tables: their addresses
  part(E, K, n, x0, z0, S, forest) { K.chunksOver(x0 - 16, z0 - 16, x0 + S + 16, z0 + S + 16); E.areset(); return rowsOf(this.m, n, x0, z0, S, forest).map((A) => (A ? putIn(E, A, E.aalloc) : 0)); }
  // c: { ci, cj, d (m from the camera), only (its fixed trees only) }; X: its fixed trees (x, z, scale, variant each) or null, far: how many of them the far layer has
  // too (null: all); t: the outer tile it's on (ground.js sampleTile's) or null -> { data, n, nBase, nRest }; null: it needs ground this thread hasn't got
  cell(K, c, dense, X, far, t) {
    const E = this.on(K), n = new Int32Array(13), nX = X ? X.length / 4 : 0, nF = far == null ? nX : Math.min(nX, far), at = this.part(E, K, n, c.ci * CELL, c.cj * CELL, CELL, !c.only); n[8] = c.ci; n[9] = c.cj; n[10] = (dense ? 1 : 0) | (c.only ? 2 : 0); n[11] = nX; n[12] = nF;
    const p = putIn(E, n, E.aalloc), x = nX ? putIn(E, Float64Array.from(X), E.aalloc) : 0, h = t ? putIn(E, t.H, E.aalloc) : 0, q = t ? putIn(E, Float64Array.of(t.x0, t.z0, t.st, t.n, t.segs), E.aalloc) : 0, o = E.aalloc(16) >>> 0;
    const k = E.woodsCell(p, c.d ?? 0, x, at[0], at[1], at[2], q, h, o); if (k < 0) return null; const [d, nBase, nRest] = new Int32Array(E.memory.buffer, o, 3);
    return { data: k ? outOf(E, Float32Array, d, k * STRIDE) : new Float32Array(0), n: k, nBase, nRest };
  }
  // a grass cell: cc: the ground's colour at its corners (x0 z0, x1 z0, x0 z1, x1 z1) -> its tufts, flowers and ferns, each as the
  // renderer's records (TUFT numbers: kern/woods.h grass), and their boxes ({ g, e, f, b: 6 a kind }); null: as cell's
  tufts(K, ci, cj, cc) {
    const E = this.on(K), n = new Int32Array(10), at = this.part(E, K, n, ci * CS, cj * CS, CS, true); n[8] = ci; n[9] = cj; const p = putIn(E, n, E.aalloc), c = putIn(E, Float64Array.from(cc), E.aalloc), o = E.aalloc(36) >>> 0;
    if (!E.grassCell(p, c, at[0], at[1], at[2], o)) return null; const A = Int32Array.from(new Int32Array(E.memory.buffer, o, 9)), r = { b: new Float32Array(18) };
    ['g', 'e', 'f'].forEach((k, q) => { const n = A[q * 3 + 2]; r[k] = n ? outOf(E, Float32Array, A[q * 3], n * TUFT) : new Float32Array(0); r.b.set(new Float32Array(E.memory.buffer, A[q * 3 + 1] >>> 0, 6), q * 6); }); return r;
  }
}
// a cell's trees among the new roads' decks and what stands there (els, piers): each as big as it has room for, or none (kern/squareStream.h partRoom). rh: a crown's
// reach and a height a variant. (The far layer's come first, nBase of them, those only seen near last, nRest)
export function fit(E, o, rh) {
  if (!o?.n) return o; const b = o.data.byteLength, p = E.halloc(b + rh.byteLength) >>> 0; new Float32Array(E.memory.buffer, p, o.data.length).set(o.data); new Float32Array(E.memory.buffer, p + b, rh.length).set(rh); const c = E.partRoom(p, o.n, p + b), D = c ? new Float32Array(E.memory.buffer, p, o.data.length).slice() : null; E.hfree(p); if (!D) return o;
  let k = 0, nBase = 0, nRest = 0; for (let q = 0; q < o.n; q++) if (D[q * STRIDE + 3]) { D.copyWithin(k++ * STRIDE, q * STRIDE, (q + 1) * STRIDE); if (q < o.nBase) nBase++; if (q >= o.n - o.nRest) nRest++; } return { ...o, data: D.slice(0, k * STRIDE), n: k, nBase, nRest };
}

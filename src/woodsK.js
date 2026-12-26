// What grows, in compiled code (kern/woods.h): a cell's trees, bushes, logs and stones, and a grass cell's tufts. What makes them as a flight goes (kern/flora.h) asks for them itself, here or of
// the stream workers, over their own ground (kern/jobs.cpp): the same code, the same cells. Here is what a place's cells read, put into a module.
//  - what is small stays in the module (the species, the towns, the airport's rectangles)
//  - its two big tables (every road point, World.roadHash; the mapped forests' raster, realworld.js cover) lie in the World's, and a job is sent the few rows of them its cells can reach
//  - where nothing at all grows (a plaza, a stunt site, the marina, a mapped river, a city's paving) goes in with the place too
import { putIn, outOf } from './kernMod.js';
import { mappedIn, mappedOf } from './mapped.js';
import { block } from './jobsK.js';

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
    cover: C ? { x0: C.x0, z0: C.z0, size: C.size, n: C.n, d: C.d, of: C } : null };
}
// what a module is told of a place: kern/woods.h woodsSet's two lists
function placeOf(m) {
  const C = m.cover, g = m.grass; return [Float64Array.of(m.wl, m.snow, m.off, m.mul, m.up, m.roads.C, C?.x0 || 0, C?.z0 || 0, C?.size || 1, g?.per || 0, ...(g?.straw || [0, 0, 0]), g?.snowline ?? 1e9, ...m.keep.flat(), ...m.towns.flat(), ...m.none.flat()),
    Int32Array.of(m.seed, m.biome, m.sharp ? 1 : 0, m.base, m.cand, m.kinds.length, m.keep.length, m.towns.length, C?.n || 0, g?.desert ? 1 : 0, m.none.length, m.parks, ...m.kinds.flat())];
}
// the same for a stream worker, its bytes (kern/jobs.cpp JOB_WOODS)
export const placeBlock = (m) => { const p = m.mapped; return block([...placeOf(m), p.d, p.n, p.seg, p.box, p.ring, p.start, p.sand]); };

const TOLD = new WeakMap(); // (whose place a module was last told of)
export class WoodsK {
  constructor(m) { this.m = m; }
  // K: a GroundK or WorldK; its module told of the place, unless it's the one it was last told of. (Its own: the World's forests lie in its module already: kern/world.h cover)
  on(K) {
    const E = K.E; if (TOLD.get(E) === this) return E; TOLD.set(E, this); const m = this.m, R = m.roads, C = m.cover, own = C && K.w?.real?.cover === C.of; E.areset(); E.woodsSet(...placeOf(m).map((A) => putIn(E, A, E.aalloc))); if (!K.mapped) mappedIn(E, m.mapped); /* (the World's own has them: worldK.js) */
    const keep = (A) => putIn(E, A, E.halloc); E.woodsTables(putIn(E, Int32Array.of(R.i0, R.j0, R.nI, R.nJ), E.aalloc), keep(R.start), keep(R.d instanceof Float32Array ? R.d : Float32Array.from(R.d)), C && !own ? keep(C.d) : 0); return E;
  }
  // (tests) one cell. c: { ci, cj, d (m from the camera), only (its fixed trees only) }; X: its fixed trees (x, z, scale, variant each) or null, far: how many of them the far layer has
  // too (null: all); t: the outer tile it's on (ground.js sampleTile's) or null -> { data, n, nBase, nRest }; null: it needs ground this thread hasn't got
  cell(K, c, dense, X, far, t) {
    const E = this.on(K), nX = X ? X.length / 4 : 0, x0 = c.ci * CELL, z0 = c.cj * CELL; K.chunksOver(x0 - 16, z0 - 16, x0 + CELL + 16, z0 + CELL + 16); E.areset();
    const x = nX ? putIn(E, Float64Array.from(X), E.aalloc) : 0, h = t ? putIn(E, t.H, E.aalloc) : 0, q = t ? putIn(E, Float64Array.of(t.x0, t.z0, t.st, t.n, t.segs), E.aalloc) : 0, o = E.aalloc(16) >>> 0;
    const k = E.woodsMake(c.ci, c.cj, c.d ?? 0, (dense ? 1 : 0) | (c.only ? 2 : 0), x, nX, far == null ? nX : Math.min(nX, far), q, h, o); if (k < 0) return null; const [d, nBase, nRest] = new Int32Array(E.memory.buffer, o, 3);
    return { data: k ? outOf(E, Float32Array, d, k * STRIDE) : new Float32Array(0), n: k, nBase, nRest };
  }
  // a grass cell: cc: the ground's colour at its corners (x0 z0, x1 z0, x0 z1, x1 z1) -> its tufts, flowers and ferns, each as the
  // renderer's records (TUFT numbers: kern/woods.h grass), and their boxes ({ g, e, f, b: 6 a kind }); null: as cell's
  tufts(K, ci, cj, cc) {
    const E = this.on(K), x0 = ci * CS, z0 = cj * CS; K.chunksOver(x0 - 16, z0 - 16, x0 + CS + 16, z0 + CS + 16); E.areset(); const c = putIn(E, Float64Array.from(cc), E.aalloc), o = E.aalloc(36) >>> 0;
    if (!E.grassMake(ci, cj, c, o)) return null; const A = Int32Array.from(new Int32Array(E.memory.buffer, o, 9)), r = { b: new Float32Array(18) };
    ['g', 'e', 'f'].forEach((k, q) => { const n = A[q * 3 + 2]; r[k] = n ? outOf(E, Float32Array, A[q * 3], n * TUFT) : new Float32Array(0); r.b.set(new Float32Array(E.memory.buffer, A[q * 3 + 1] >>> 0, 6), q * 6); }); return r;
  }
}

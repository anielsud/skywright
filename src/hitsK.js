// What stands about in a World, for what runs into it: the page's side of kern/hits.h. The answers are all worked out in the World's module; here it is
// told where things stand, once each (look: the trees and a city's buildings are the session's, read where they lie). The rest is for a look from outside: tools, tests, the launch pad's choice of a place.
import { putIn } from './kernMod.js';
import { SEG_N } from './layout/shared.js';

const F = (L) => Float64Array.from(L), MARK = 1 << 28, TUBE = 1 << 29, LAID = 1 << 30; // (kern/hits.h H_*)
export const NOTHING = 0, TREE = 1, WALL = 2, BUILDING = 3; // (H_*)
// a place's landmarks' boxes, as they stand in the World's module (kern/landmarks.h): [x, foot, z, height, round it, ux, uz, hl, hw] each
export function boxesOf(w, E) { if (!w.real?.p) return []; E.areset(); const p = E.lmBoxes(w.real.p) >>> 0, n = new Float64Array(E.memory.buffer, E.answer() >>> 0, 1)[0], A = new Float64Array(E.memory.buffer, p, n * 9); return Array.from({ length: n }, (_, k) => Array.from(A.subarray(k * 9, k * 9 + 9))); }
export class HitsK {
  constructor(K) { this.K = K; this.w = K.w; this.E = K.E; this.given = []; }
  // the grid of buildings: a city's, or a place's villages
  get grid() { const T = this.w.towns; return (T?.city || T)?.grid; }
  // given again whatever isn't what it was (before each call into the module: worldK.js of)
  look() {
    const { w, E, given: g } = this, G = this.grid, D = w.destruct, LM = w.towns?.landmarks;
    const f = w.flora?.grove?.p || 0, t = G?.p || 0, v = G?.v || 0, d = D?.K === this.K ? D.p : 0;
    if (g[0] !== f || g[1] !== t || g[2] !== v || g[3] !== d) { if (t && G.E.memory !== E.memory) throw new Error('hits: the buildings lie in another memory'); E.hiGive((g[0] = f), (g[1] = t), (g[2] = v), (g[3] = d)); }
    const nB = LM?.boxes.length || 0, nD = LM?.deckSegs.length || 0, T = w.tubes || null; // (the launch pad, the helipads and the marina are given as they are built: kern/placeBuilt.h)
    if (g[5] !== w.layout) { g[5] = w.layout; for (const c of w.layout?.chunks?.values() || []) if (c.wallSeg) this.laid(c); }
    if (g[6] !== nB) { g[6] = nB; if (nB) boxesOf(w, E); } /* (the landmarks': there since the World's build, unless this is its place made again) */
    if (g[7] !== nD) { g[7] = nD; this.put(LM?.deckSegs.flat() || [], (p) => E.hiDecks(p, nD)); }
    if (g[8] !== T) { g[8] = T; E.hiTubes(T?.p || 0, T?.n || 0); /* (they lie in the module: kern/place.h tunnels) */ }
  }
  put(L, f) { const p = putIn(this.E, F([...L, 0])); f(p); this.E.hfree(p); }
  // a layout chunk's retaining walls (runtime.js wallSeg; none: gone)
  laid(c, on = true) { const S = on && c.wallSeg, E = this.E, k = (c.ix + 16384) * 32768 + c.iz + 16384, n = S ? S.length / SEG_N : 0, p = n ? putIn(E, S) : 0; E.hiLaid(k, p, n, SEG_N); if (p) E.hfree(p); }

  // ---- a look from outside
  at(p, trees = true) { this.look(); return this.E.hiAt(p.x, p.y, p.z, trees ? 1 : 0); }
  // the walls' boxes (f: 1 the tunnels' too, 2 only those): { x, z, ux, uz, hl, hw, y0, y1, e: whose }
  walls(x, z, r, out = [], f = 0) {
    this.look(); out.length = 0; const n = this.E.hiWalls(x, z, r, f), M = this.E.memory.buffer, p = this.K.o[0], D = new Float64Array(M, p, n * 9), I = new Int32Array(M, p, n * 18);
    for (let k = 0; k < n; k++) { const o = k * 9, id = I[k * 18 + 16]; out.push({ x: D[o], z: D[o + 1], ux: D[o + 2], uz: D[o + 3], hl: D[o + 4], hw: D[o + 5], y0: D[o + 6], y1: D[o + 7], id }); } for (const b of out) b.e = this.whose(b.id); return out;
  }
  // what the page knows a wall by (its id in kern/hits.h): a building's entry, a landmark's box; null: nothing that has one
  whose(id) { return id < 0 ? null : id < MARK ? this.grid.entry(id) : id < TUBE ? this.w.towns.landmarks.boxes[id - MARK] : id < LAID ? {} : { layoutWall: true }; }
  // the building or landmark p is in, or null
  building(p) { return this.at(p, false) >= WALL ? this.whose(this.K.o[1]) : null; }
  // whether p is in anything the place's own towns have standing: buildings, landmarks, bridges (not the game's pad, helipads and marina)
  built(p) { return this.at(p, false) !== NOTHING && this.K.o[1] !== -1; }
  // tree trunks: [x, y, z, radius, height]
  trunks(x, z, r) { this.look(); const n = this.E.hiStems(x, z, r), D = new Float64Array(this.E.memory.buffer, this.K.o[0], n * 5); return Array.from({ length: n }, (_, k) => Array.from(D.subarray(k * 5, k * 5 + 5))); }
  // the tree p is in, knocked down: whether there was one
  fell(p) { if (this.at(p) !== TREE) return false; const o = this.K.o; return this.E.hiFell(o[2], o[3], o[4]) !== 0; }
  reset() { this.look(); this.E.hiReset(); }
  get felled() { return this.E.hiCount(0); } get lowered() { return this.E.hiCount(1); }
}

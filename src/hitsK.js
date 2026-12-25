// What stands about in a World, for what runs into it: the page's side of kern/hits.h. The answers are all worked out in the World's module; here it is
// told where things stand, once each (look: the trees and a city's buildings are the session's, read where they lie), and what only the page can work out is
// answered when it asks (asked). The rest is for a look from outside: tools, tests, the launch pad's choice of a place.
import { putIn } from './kernMod.js';

const F = (L) => Float64Array.from(L), NEED = 0, PARTS = 1, LOOK = 2, LAYOUT = 3, MARK = 1 << 28, TUBE = 1 << 29, PAGE = 1 << 30; // (kern/hits.h A_*, H_*)
export const NOTHING = 0, TREE = 1, WALL = 2, BUILDING = 3; // (H_*)
export class HitsK {
  constructor(K) { this.K = K; this.w = K.w; this.E = K.E; this.ids = new WeakMap(); this.nId = 0; this.rows = []; this.by = null; this.given = []; }
  // the grid of buildings: a city's, or a place's villages
  get grid() { const T = this.w.towns; return (T?.city || T)?.grid; }
  // given again whatever isn't what it was (before each call into the module: worldK.js of)
  look() {
    if (this.busy) return; const { w, E, given: g } = this, G = this.grid, D = w.destruct, P = w.pad?.S, LM = w.towns?.landmarks, H = w.helipads, M = w.marina; let pad = 0; if (P) { this.busy = true; pad = P.in(w).p; this.busy = false; }
    const f = w.flora?.grove?.p || 0, t = G?.p || 0, v = G?.v || 0, d = D?.K === this.K ? D.p : 0, lay = w.layout?.wallBoxes ? 1 : 0;
    if (g[0] !== f || g[1] !== t || g[2] !== v || g[3] !== d || g[4] !== pad || g[5] !== lay) { if (t && G.E.memory !== E.memory) throw new Error('hits: the buildings lie in another memory'); E.hiGive((g[0] = f), (g[1] = t), (g[2] = v), (g[3] = d), (g[4] = pad), (g[5] = lay)); }
    const nB = LM?.boxes.length || 0, nD = LM?.deckSegs.length || 0, T = w.tubeWalls || null, nS = (H?.pads.length || 0) + (M?.solids ? M.solids.length * 100 : 0);
    if (g[6] !== nB) { g[6] = nB; this.put(LM?.boxes.flatMap((b, k) => [b[0], b[2], b[5], b[6], b[7], b[8], b[1], b[3], k, 0]) || [], (p) => E.hiMarks(p, nB)); }
    if (g[7] !== nD) { g[7] = nD; this.put(LM?.deckSegs.flat() || [], (p) => E.hiDecks(p, nD)); }
    if (g[8] !== T) { g[8] = T; this.put(T?.flat() || [], (p) => E.hiTubes(p, T?.length || 0)); }
    if (g[9] !== nS) { g[9] = nS; const S = (H?.pads || []).map((q) => q.solidsAt()); if (M?.solids) S.push(M.solidsAt()); const n = S.length; this.put([...S.flatMap((s) => [...s.at, s.boxes.length]), ...S.flatMap((s) => s.boxes.flat())], (p) => E.hiSpots(p, n, p + n * 64)); }
  }
  put(L, f) { const p = putIn(this.E, F([...L, 0])); f(p); this.E.hfree(p); }
  // what the module asks (kern/hits.h A_*)
  asked(what, a, x, y, z, d) {
    if (what === NEED) this.grid.need(x, z, y); else if (what === PARTS) { const G = this.grid; G.give(G.entry(a)); } else if (what === LOOK) this.w.destruct.touched(a, x, d);
    else if (what === LAYOUT) { const L = this.rows; L.length = 0; this.w.layout.wallBoxes(x, z, y, L); const n = L.length; if (!n) return 0; const o = new Float64Array(this.E.memory.buffer, this.E.hiRoom(n) >>> 0, n * 10); L.forEach((b, k) => o.set([b.x, b.z, b.ux, b.uz, b.hl, b.hw, b.y0, b.y1, this.idOf(b.e), b.e?.parts ? 1 : 0], k * 10)); return n; }
    return 0;
  }
  idOf(e) { if (!e) return PAGE; let k = this.ids.get(e); if (!k) this.ids.set(e, (k = PAGE + ++this.nId)); this.by?.set(k, e); return k; }

  // ---- a look from outside
  at(p, trees = true) { this.look(); return this.E.hiAt(p.x, p.y, p.z, trees ? 1 : 0); }
  // the walls' boxes (f: 1 the tunnels' too, 2 only those): { x, z, ux, uz, hl, hw, y0, y1, e: whose }
  walls(x, z, r, out = [], f = 0) {
    this.look(); this.by = new Map(); out.length = 0; const n = this.E.hiWalls(x, z, r, f), M = this.E.memory.buffer, p = this.K.o[0], D = new Float64Array(M, p, n * 9), I = new Int32Array(M, p, n * 18);
    for (let k = 0; k < n; k++) { const o = k * 9, id = I[k * 18 + 16]; out.push({ x: D[o], z: D[o + 1], ux: D[o + 2], uz: D[o + 3], hl: D[o + 4], hw: D[o + 5], y0: D[o + 6], y1: D[o + 7], id }); } for (const b of out) b.e = this.whose(b.id); this.by = null; return out;
  }
  // what the page knows a wall by (its id in kern/hits.h): a building's entry, a landmark's box; null: nothing that has one
  whose(id) { return id < 0 ? null : id < MARK ? this.grid.entry(id) : id < TUBE ? this.w.towns.landmarks.boxes[id - MARK] : id < PAGE ? {} : this.by?.get(id) || null; }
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

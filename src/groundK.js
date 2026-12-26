// The ground (ground.js Ground) in compiled code (kern/ground.cpp): many heights a call, bit for bit Ground's own. It keeps
// its own copy of the grids and the road index (7 MB at Low in New York), put in once, and of the baked layout's chunks
// that were asked about lately (CHUNKS of them), put in when a call's points are over them.
import { buildOnce } from './buildK.js';
import { putIn, outOf } from './kernMod.js';
import { liesAt } from './lies.js';

const CHUNKS = 48; // (chunks held: ~0.5-1 MB each)
export const GRID = 0, TODAY = 1, MESH = 2, COARSE = 3; // (Ground.sampleGrid, sampleToday, meshH, sampleCoarse)
const akey = (i, j) => (i + 32768) * 65536 + (j + 32768);

// a RoadSurface's numbers and its junction boxes as kern/ground.cpp roadsSet has them (once a surface: jobsK.js groundIn asks for every worker)
const ROADS = new WeakMap();
export function roadArrays(R) {
  const was = ROADS.get(R); if (was) return was;
  const jd = [], jn = [], jo = [], jt = [], ck = [], cl = [];
  for (const B of R.jb || []) { jd.push(...B.bb, B.y ?? 0); jn.push(B.flat ? 1 : 0, B.box.length / 2, B.tris.length, B.hy.length); for (const a of [B.box, B.ey, B.vtx, B.hy]) for (let i = 0; i < a.length; i++) jd.push(a[i]); for (let i = 0; i < B.box.length / 2; i++) jo.push(B.open[i] ? 1 : 0); for (let i = 0; i < B.tris.length; i++) jt.push(B.tris[i]); }
  for (const [c, L] of R.jcell) for (const b of L) { ck.push(c); cl.push(b); } // (a cell's boxes together, in order)
  const o = { d: [R.half, R.S, R.cell, R.B], n: [R.nC, (R.jb || []).length, ck.length], jd: Float64Array.from(jd), jn: Int32Array.from(jn), jo: Uint8Array.from(jo), jt: Int32Array.from(jt), ck: Int32Array.from(ck), cl: Int32Array.from(cl) }; ROADS.set(R, o); return o;
}

export class GroundK {
  // G: a Ground; null from of(): no compiled code here
  static of(G) {
    const k = G.kern; /* (the page's: worldK.js's, with the rest of the world in) */ if (k && k.Hh === G.Hh && k.rs === G.rs && k.cityD === G.cityD && k.H === G.H) return k;
    k?.free?.(); const E = buildOnce(); return (G.kern = E ? new GroundK(G, E) : null);
  }
  // (stands: the module has all of it already: a World's own, kern/placeStand.h)
  constructor(G, E, stands = false) {
    this.G = G; this.E = E; this.H = G.H; this.Hh = G.Hh; this.rs = G.rs; this.cityD = G.cityD; this.slots = []; this.at = new Map(); this.use = 0;
    this.P = []; if (!G.H || stands) return; const p = (A) => { if (!A) return 0; const l = liesAt(E, A); if (l) return l; /* (made there: no second copy) */ const q = putIn(E, A); this.P.push(q); return q; }, D = G.cityD, F = (...v) => Float64Array.from(v), I = (...v) => Int32Array.from(v);
    const g = [G.H, G.Hh, D?.L, D?.t].map(p); E.areset();
    E.groundSet(putIn(E, F(G.half, G.step, G.hStep || 1, G.lsize || 1, D?.st || 1), E.aalloc), putIn(E, I(G.N, G.hR || 0, D?.R || 0), E.aalloc), ...g);
    const R = G.rs; if (!R) return;
    const A = roadArrays(R), [seg, start, ids, cs, sf, jd, jo, jt, cl] = [R.seg, R.start, R.ids, R.cs, R.sf, A.jd, A.jo, A.jt, A.cl].map(p);
    E.roadsSet(putIn(E, F(...A.d), E.aalloc), putIn(E, I(...A.n), E.aalloc), seg, start, ids, cs, sf, jd, putIn(E, A.jn, E.aalloc), jo, jt, putIn(E, A.ck, E.aalloc), cl);
  }
  // its World gone, or its grids changed: its copy of them (its module) let go of
  free() { if (this.G?.kern === this) this.G.kern = null; this.at.clear(); this.slots = []; this.P = []; }
  // a call's start: the layout's chunks dropped or changed since taken out
  begin() { this.use++; for (const [k, s] of this.at) if (this.G.chunks.get(k) !== s.c) this.out(k, s); }
  // those over a box put in
  chunksOver(x0, z0, x1, z1) {
    const G = this.G, S = G.lsize, L = []; this.begin(); if (!G.chunks.size || !S) return;
    for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) L.push(akey(i, j));
    this.put(L);
  }
  // chunks put in by their keys (an older call's taken out for them past CHUNKS)
  put(keys) {
    const G = this.G;
    for (const k of keys) {
      const c = G.chunks.get(k); if (!c) continue; const s = this.at.get(k); if (s) { s.use = this.use; continue; }
      this.room(); this.slot(k, c); }
  }
  room() { if (this.at.size < CHUNKS) return; let o = null; for (const [q, e] of this.at) if (e.use !== this.use && (!o || e.use < o[1].use)) o = [q, e]; if (o) this.out(...o); }
  slot(k, c) {
      const E = this.E, P = [c.m.pos, c.m.phys, c.m.idx, c.ix.start, c.ix.list].map((A) => putIn(E, A)); if (c.m.tk) P.push(putIn(E, c.m.tk)); let q = 0; while (this.slots[q]) q++; if (q > 255) throw new Error('too many chunks for one job'); // (kern/ground.h's table)
      const s = (this.slots[q] = { c, q, P, use: this.use }); this.at.set(k, s); E.chunkSet(q, Math.floor(k / 65536) - 32768, (k % 65536) - 32768, c.L.x0, c.L.z0, c.ix.nc, P[0], P[1], P[2], P[3], P[4], P[5] || 0);
  }
  out(k, s) { this.E.chunkOut(s.q); for (const p of s.P) this.E.hfree(p); this.slots[s.q] = null; this.at.delete(k); }
  // P: x, z pairs -> each one's height (mode: above); past the grids Ground.outside's, NaN without one
  heights(P, mode = GRID) {
    const n = P.length >> 1, E = this.E, G = this.G; if (!n) return new Float64Array(0);
    if (mode === GRID && G.chunks.size) { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (let k = 0; k < n; k++) { const x = P[k * 2], z = P[k * 2 + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } this.chunksOver(x0, z0, x1, z1); }
    E.areset(); const p = putIn(E, P instanceof Float64Array ? P : Float64Array.from(P), E.aalloc), o = E.aalloc(n * 8); E.heights(p, n, o, mode); const H = outOf(E, Float64Array, o, n);
    if (G.outside) for (let k = 0; k < n; k++) if (H[k] !== H[k]) H[k] = G.outside(P[k * 2], P[k * 2 + 1]);
    return H;
  }
}

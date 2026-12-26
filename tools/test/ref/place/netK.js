// The road network at a World's load in compiled code (kern/net.cpp), bit for bit the JavaScript it stands in for (tools/test/netkern.js):
//   NetK    an opened network's columns, kept in the module's memory (netCols.js cols' arrays are views of it: no second copy), and what is asked
//           of all of it once: the roads the baked layout has whole, the junctions' shapes, the points' cells, the traffic's lanes, the signals
//   GridsK  the roads into the height grids, a city's open ground, the surface physics stands on: an instance of its own, over the
//           roads those read (New York: 4,500 of 83,500), given up with its memory after
//   placeHeights  a real place's height grid decoded, its flat sea carved (realworld.js), in another still
// null where there's no compiled code (kernMod.js): the callers run their JavaScript.
import { WASM } from '../../../../vendor/kern/net.js';
import { instance, putIn, outOf } from '../../../../src/kernMod.js';
import { shareable } from '../../../../src/ground.js';
import { PAVE } from '../../../../src/roadgrade.js';
import { TARMAC_LIFT } from '../../../../src/junctions.js';

const PF = (p) => (p.minor ? 1 : 0) | (p.baked || p.tunnel || p.kind === 'rail' || p.closed ? 2 : 0) | (p.kind === 'highway' ? 4 : 0) | (p.baked ? 8 : 0) | (p.closed ? 16 : 0) | (p.kind === 'main' ? 32 : 0) | (p.kind === 'street' ? 64 : 0) | (p.kind === 'rail' ? 128 : 0) | (p.tunnel ? 256 : 0) | ((p.surf || 0) << 9); /* (kern/net.h P_*) */
/* (what the module asks the page: its own tan and atan2, and whether a signal's lane in of heading y is of the cross street of one of y0, signals.js) */
export const crossing = (y, y0) => { const d = Math.abs(Math.atan2(Math.sin(y - y0), Math.cos(y - y0))); return d < Math.PI / 4 || d > (3 * Math.PI) / 4 ? 0 : 1; };
const start = () => instance('net', WASM, { page: { tan: Math.tan, atan2: Math.atan2, near: crossing } });
const HOW = ['ring', 'square', 'hull'];

export class NetK {
  // a baked file's arrays (netCols.js openNet) -> its columns; null: not here
  static open(H, { rs, rf, planes, pf, we, jj }, Q) { return null; /* (the JavaScript alone) */
    const E = start(); if (!E) return null; const K = new NetK(), { R, P } = H; K.E = E; K.H = H; K.at = {}; K.of = [];
    /* (what the columns take, asked for at once: the memory grown once, to that) */
    const F = [['start', Int32Array, R + 1], ['jStart', Int32Array, R + 1], ['x', Float64Array, P], ['y', Float64Array, P], ['z', Float64Array, P], ['t', Float32Array, P], ['pf', Uint8Array, P], ['we', Uint8Array, P], ['rf', Uint8Array, R], ['any', Uint8Array, R], ['jj', Int32Array, jj.length], ['pi', Int32Array, R], ['bb', Float64Array, R * 4], ['lay', Uint8Array, R]];
    let o = 0; for (const [f, T, n] of F) { K.of.push([f, T, n, o]); o += (n * T.BYTES_PER_ELEMENT + 15) & ~15; } E.hfree(E.halloc(o + P * 4 + 1e6)); const pr = putIn(E, propsOf(H.props)), base = E.halloc(o) >>> 0, scratch = E.halloc(P * 4) >>> 0; for (const e of K.of) K.at[e[0]] = e[3] += base;
    const C = (K.cols = { R, P, K }); K.views(); C.pf.set(pf); C.we.set(we); C.rf.set(rf); C.jj.set(jj);
    let s = 0, j = 0; for (let k = 0; k < R; k++) { C.start[k] = s; C.jStart[k] = j; s += rs[k * 3]; if (rf[k] & 32) j += rs[k * 3 + 1]; C.pi[k] = rs[k * 3 + 2]; } C.start[R] = s; C.jStart[R] = j;
    const A = K.at; E.netSet(R, P, A.start, A.jStart, A.jj, A.pi, A.x, A.y, A.z, A.pf, A.any, pr, A.bb, 0);
    ['x', 'y', 'z', 't'].forEach((f, c) => { new Uint8Array(E.memory.buffer, scratch, P * 4).set(planes.subarray(c * 4 * P, (c + 1) * 4 * P)); (c < 3 ? E.columnD : E.columnF)(scratch, Q[c], A[f]); });
    E.hfree(scratch); E.netScan(A.any, A.bb); return K;
  }
  // the page's views of the columns, made again when the memory has grown (which drops the old ones)
  views() { const b = this.E.memory.buffer; if (b === this.b) return; this.b = b; for (const [f, T, n, p] of this.of) if (f !== 'lay' || this.laid) this.cols[f] = new T(b, p, n); }
  out(q) { return new Int32Array(this.E.memory.buffer, this.E.netOut(), 32)[q]; }
  get(q, T, n) { return outOf(this.E, T, this.out(q), n); }
  // the baked layout's chunks (World.layGrid's): cols.lay, whether it has each road whole (roads.js inLayout)
  layout(G) { const E = this.E; E.laySet(G.S, G.i0, G.j0, G.n, G.m, putIn(E, G.b)); this.laid = true; E.layRoads(this.at.lay); this.b = null; this.views(); }
  // junctions.js junctionShapes: with a layout, only of those it leaves (World.layoutNet). null: a network it can't take
  junctions(city) {
    const E = this.E, n = E.junctions(city ? 1 : 0, this.laid ? 1 : 0); this.views(); if (n < 0) return null;
    const H = (this.JH = this.get(0, Int32Array, n * 16)), I = (this.JI = this.get(1, Int32Array, this.out(3))), D = (this.JD = this.get(2, Float64Array, this.out(4))), out = new Array(n); E.junctionsFree();
    for (let q = 0; q < n; q++) {
      const [how, nd, fl, nNds, nKs, nA, nR, nb, nv, nt, nP, fan, oI, oD] = H.subarray(q * 16, q * 16 + 16), flat = !!fl; let i = oI, d = oD; const is = (m) => Array.from(I.subarray(i, (i += m))), ds = (m) => Array.from(D.subarray(d, (d += m)));
      const [x, z, y, ...bb] = ds(7), nds = is(nNds), ks = new Set(is(nKs)), ak = is(nA * 3), rk = is(nR * 3), open = is(nb), tris = is(nt), pn = is(nP), box = ds(nb * 2), ey = ds(nb), vtx = fan ? ds(nv * 2) : box, hy = ds(nv), lift = ds(nv), ad = ds(nA * 4), r = new Map(), arms = [];
      for (let a = 0; a < nA; a++) arms.push({ k: ak[a * 3], j: ak[a * 3 + 1], dir: ak[a * 3 + 2], hw: ad[a * 4], W: ad[a * 4 + 1], lift: ad[a * 4 + 2], c: ad[a * 4 + 3] });
      for (let a = 0; a < nR; a++) r.set(rk[a * 3] + ':' + rk[a * 3 + 1] + ':' + rk[a * 3 + 2], D[d++]);
      out[q] = { how: HOW[how], nd, nds, ks, x, z, y, flat, arms, box, ey, vtx, hy, open, tris, lift, pave: pn.map((m) => ds(m)), r, bb };
    }
    return out;
  }
  // World.roadHash: the points by cell of C m (x, z, half width each), then more (ex, ez, eh: the railways')
  hash(C, ex, ez, eh) {
    const E = this.E, { cols } = this, { R, P } = cols, ne = ex.length; E.areset(); const xp = putIn(E, ex, E.aalloc), zp = putIn(E, ez, E.aalloc), pos = E.halloc((P + ne) * 4) >>> 0;
    const n = E.cells(C, xp, zp, ne, pos), start = shareable(Int32Array, n); start.set(new Int32Array(E.memory.buffer, this.out(0), n)); const [i0, j0, nI, nJ] = [1, 2, 3, 4].map((q) => this.out(q)), d = shareable(Float64Array, (P + ne) * 3); this.views();
    const at = new Int32Array(E.memory.buffer, pos, P + ne), X = cols.x, Z = cols.z, st = cols.start, pi = cols.pi, W = Float64Array.from(this.H.props, (p) => p.width / 2);
    for (let k = 0; k < R; k++) { const hw = W[pi[k]]; for (let i = st[k], e = st[k + 1]; i < e; i++) { const o = at[i] * 3; d[o] = X[i]; d[o + 1] = Z[i]; d[o + 2] = hw; } }
    for (let i = 0; i < ne; i++) { const o = at[P + i] * 3; d[o] = ex[i]; d[o + 1] = ez[i]; d[o + 2] = eh[i]; }
    E.hfree(pos); return { C, i0, j0, nI, nJ, start, d };
  }
  // roadLanes.js RoadLanes' columns
  lanes() {
    const E = this.E, n = E.lanes(); this.views(); const slots = this.out(21), W = this.out(16), H = this.out(17), nc = W * H + 1, i = (q, m) => this.get(q, Int32Array, m); this.lanesN = n;
    return { n, top: this.out(20), slots, col: { road: i(0, n), a: i(1, n), b: i(2, n), fwd: this.get(6, Uint8Array, n), piece: i(3, n), from: i(4, n), to: i(5, n), len: this.get(7, Float64Array, n) }, cum: this.get(8, Float64Array, n), out: [i(9, slots + 1), i(10, n)], into: [i(11, slots + 1), i(12, n)], deg: this.get(13, Uint16Array, slots), grid: { x0: this.out(14), z0: this.out(15), W, H, start: i(18, nc), at: i(19, n) } };
  }
  // signals.js Signals' nodes, of the lanes just made (null: not those), then the working memory given back
  signals() {
    if (this.lanesN === undefined) return null; const n = this.E.signals(), r = { n, group: this.get(0, Int8Array, this.lanesN), key: this.get(1, Int32Array, n), p: this.get(2, Float64Array, n * 4), at: this.get(3, Int32Array, n + 1), g: this.get(4, Uint8Array, this.out(5)), c: this.get(6, Float64Array, n * 2) }; this.done(); return r;
  }
  // the working memory given back (to the module's own heap: a memory never shrinks)
  done() { this.lanesN = undefined; this.E.atrim(); this.views(); }
  // the roads the grids' jobs read, and the junctions just made, in an instance of their own
  grids(w) { if (!this.JH) return null; const E = start(); return E && new GridsK(this, E, w); }
  get bytes() { return this.E.memory.buffer.byteLength; }
}
const propsOf = (L) => { const A = new Float64Array(L.length * 6); L.forEach((p, i) => A.set([p.width, p.rank ?? NaN, PAVE[p.kind] ?? 3.5, TARMAC_LIFT[p.kind] ?? 0.04, PF(p), p.oneway || 0], i * 6)); return A; };

export class GridsK {
  constructor(K, E, w) {
    this.E = E; this.w = w; const A = K.E, n = A.gather(); K.views(); const p = K.out(8), g = [[0, Int32Array, n], [1, Int32Array, n + 1], [2, Float64Array, p], [3, Float64Array, p], [4, Float64Array, p], [5, Uint8Array, p], [6, Uint8Array, n], [7, Int32Array, n]].map(([q, T, m]) => (q ? putIn(E, new T(A.memory.buffer, K.out(q), m)) : 0));
    E.netSet(n, p, g[1], 0, 0, g[7], g[2], g[3], g[4], g[5], 0, putIn(E, propsOf(K.H.props)), 0, g[6]); E.coreSet(w.half, w.size, w.waterLevel, w.loc.city ? 1 : 0);
    if (K.JH?.length) E.boxesSet(K.JH.length / 16, putIn(E, K.JH), putIn(E, K.JI), putIn(E, K.JD)); K.JH = K.JI = K.JD = null;
  }
  out(q) { return new Int32Array(this.E.memory.buffer, this.E.netOut(), 32)[q]; }
  // roads.js flattenGrid's and flattenHi's carving, then World.shoreSnap over the grid. kept: left in the module for the two below
  carve(H, R, st, bench, kept = false) { const E = this.E, p = putIn(E, H); E.carve(p, R, st, bench); H.set(new Float32Array(E.memory.buffer, p, H.length)); if (kept) { this.Hh = p; this.R = R; } else E.hfree(p); }
  // roads.js cityGround: f fine cells a cell of its own; paved(x, z): whether a vertex is open ground (its height there aside)
  city(f, dR, st, paved) {
    const E = this.E, { half } = this.w, W = dR + 1, n = E.cityNear(dR, st), v = outOf(E, Int32Array, this.out(0), n), open = new Uint8Array(n), Hh = new Float32Array(E.memory.buffer, this.Hh, (this.R + 1) ** 2), wl = this.w.waterLevel;
    for (let q = 0; q < n; q++) { const k = v[q], i = k % W, j = (k - i) / W; open[q] = Hh[j * f * (this.R + 1) + i * f] >= wl + 0.6 && paved(-half + i * st, -half + j * st) ? 1 : 0; }
    const o = putIn(E, open), l = E.halloc(W * W * 4) >>> 0, t = E.halloc(W * W * 4) >>> 0; E.cityLevel(this.Hh, this.R, f, dR, o, l, t); const L = shareable(Float32Array, W * W), T = shareable(Float32Array, W * W); L.set(new Float32Array(E.memory.buffer, l, W * W)); T.set(new Float32Array(E.memory.buffer, t, W * W)); E.hfree(t); E.hfree(l); E.hfree(o); return { L, t: T, R: dR, st };
  }
  // roadgrade.js RoadSurface's segments and their cells (roads.js roadSurface)
  surface(hs, skirt, bench, pieces) {
    const E = this.E, ns = E.surface(this.Hh, this.R, hs, skirt, bench, pieces ? 1 : 0), nC = this.out(6), g = (q, T, n) => { const a = shareable(T, n); a.set(new T(E.memory.buffer, this.out(q), n)); return a; };
    return { nC, seg: g(0, Float32Array, ns * 9), start: g(1, Int32Array, nC * nC + 1), ids: g(2, Int32Array, this.out(5)), cs: g(3, Uint8Array, ns), sf: g(4, Uint8Array, ns) };
  }
}

// ---- a place's own heights (realworld.js decodeHeights, carveFlatSea): n x n of them from their differences along each row (d: u16), the flat sea in them
// carved where sea is given ({ sp: metres apart, wl, k, dmax, minRun }): [heights, how many of the sea]. Each grid in an instance of its own, the heights left
// where they are: fieldK.js takes them into its own memory, and this one goes
export function placeHeights(d, n, sea = null) { return null; /* (the same) */
  const E = start(); if (!E) return null; E.hfree(E.halloc(n * n * (sea ? 10 : 6) + 1e5)); const h = E.halloc(n * n * 4) >>> 0, u = putIn(E, d); E.rows(u, n, h); E.hfree(u);
  const c = sea ? E.sea(h, n, sea.sp, sea.wl, sea.k, sea.dmax, sea.minRun) : 0; return [new Float32Array(E.memory.buffer, h, n * n), c];
}

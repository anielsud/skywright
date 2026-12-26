// The road network at a World's load, in compiled code (kern/net.cpp):
//   NetK    a place's stored roads opened (kern/netOpen.h), their columns kept in the module's memory (netCols.js cols' arrays are views of it: no second copy), and what is
//           asked of all of it once: the roads the baked layout has whole, the junctions' shapes, the points' cells, the traffic's lanes, the signals
//   GridsK  the roads into the height grids, a city's open ground, the surface physics stands on: an instance of its own, over the
//           roads those read (New York: 4,500 of 83,500), given up with its memory after
import { WASM } from '../vendor/kern/net.js';
import { always, putIn, outOf } from './kernMod.js';
import { shareable } from './ground.js';

/* (what the module asks the page: its own tan and atan2, and whether a signal's lane in of heading y is of the cross street of one of y0, signals.js) */
export const crossing = (y, y0) => { const d = Math.abs(Math.atan2(Math.sin(y - y0), Math.cos(y - y0))); return d < Math.PI / 4 || d > (3 * Math.PI) / 4 ? 0 : 1; };
const start = () => always('net', WASM, { page: { tan: Math.tan, atan2: Math.atan2, near: crossing } });
const HOW = ['ring', 'square', 'hull'];

export class NetK {
  // net.bin.gz's bytes -> its columns, and H, the rest of its header; a file that is broken is an error that names it
  static open(z, file) {
    const E = start(); if (!E) throw new Error('no WebAssembly here'); const text = (p, n) => new TextDecoder().decode(new Uint8Array(E.memory.buffer, p, n)), f = E.fileRoom(z.length) >>> 0; if (!f) throw new Error(`${file}: no memory left for it`); new Uint8Array(E.memory.buffer, f, z.length).set(z);
    const t = E.netOpen(f, z.length) >>> 0; if (!t) { const a = E.netWhy() >>> 0; throw new Error(`${file}: ${text(a, new Uint8Array(E.memory.buffer).indexOf(0, a) - a)}`); }
    const [R, P, J, props, at, len, ...p] = new Uint32Array(E.memory.buffer, t, 21), K = new NetK(); K.E = E; K.H = JSON.parse(text(at, len)); K.pr = p[14]; K.nPr = props; K.cols = { R, P, K };
    K.of = [['start', Int32Array, R + 1], ['jStart', Int32Array, R + 1], ['x', Float64Array, P], ['y', Float64Array, P], ['z', Float64Array, P], ['t', Float32Array, P], ['pf', Uint8Array, P], ['we', Uint8Array, P], ['rf', Uint8Array, R], ['any', Uint8Array, R], ['jj', Int32Array, J * 2], ['pi', Int32Array, R], ['bb', Float64Array, R * 4], ['lay', Uint8Array, R]].map((e, i) => [...e, p[i]]); K.at = Object.fromEntries(K.of.map(([f, , , a]) => [f, a])); K.views(); return K; // (at: where each lies, for another module: villageK.js)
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
    const at = new Int32Array(E.memory.buffer, pos, P + ne), X = cols.x, Z = cols.z, st = cols.start, pi = cols.pi, pr = this.props(), W = Float64Array.from({ length: this.nPr }, (_, i) => pr[i * 6] / 2);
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
    if (this.lanesN === undefined) return null; const n = this.E.signals(), r = { n, group: this.get(0, Int8Array, this.lanesN), key: this.get(1, Int32Array, n), p: this.get(2, Float64Array, n * 4), at: this.get(3, Int32Array, n + 1), g: this.get(4, Uint8Array, this.out(5)), c: this.get(6, Float64Array, n * 2), yaw: this.get(7, Float64Array, this.out(5)) }; this.done(); return r;
  }
  // the working memory given back (to the module's own heap: a memory never shrinks)
  done() { this.lanesN = undefined; this.E.atrim(); this.views(); }
  // the roads the grids' jobs read, and the junctions just made, in an instance of their own
  grids(w) { if (!this.JH) return null; const E = start(); return E && new GridsK(this, E, w); }
  // each set of a road's plain values as numbers (kern/net.h Prop)
  props() { return new Float64Array(this.E.memory.buffer, this.pr, this.nPr * 6); }
  get bytes() { return this.E.memory.buffer.byteLength; }
}
export class GridsK {
  constructor(K, E, w) {
    this.E = E; this.w = w; const A = K.E, n = A.gather(); K.views(); const p = K.out(8), g = [[0, Int32Array, n], [1, Int32Array, n + 1], [2, Float64Array, p], [3, Float64Array, p], [4, Float64Array, p], [5, Uint8Array, p], [6, Uint8Array, n], [7, Int32Array, n]].map(([q, T, m]) => (q ? putIn(E, new T(A.memory.buffer, K.out(q), m)) : 0));
    E.netSet(n, p, g[1], 0, 0, g[7], g[2], g[3], g[4], g[5], 0, putIn(E, K.props()), 0, g[6]); E.coreSet(w.half, w.size, w.waterLevel, w.loc.city ? 1 : 0);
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

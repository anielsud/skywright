// The road network at a World's load, in the game's module (kern/net.cpp): a place's stored roads opened (kern/netOpen.h), in a place of its own there (worldK.js ownPlace) for as long as
// anything holds them; their columns are read where they lie (netCols.js cols' arrays are views, made again whenever the memory has grown: no second copy), and what is asked of all of it
// once: the roads the baked layout has whole, the junctions' shapes, the points' cells, the traffic's lanes, the signals. (The roads into the ground: kern/place.h)
import { putIn, outOf } from './kernMod.js';
import { ownPlace } from './worldK.js';
import { finish } from './lentK.js';
import { shareable } from './ground.js';

/* (what the module asks the page: its own tan and atan2, and whether a signal's lane in of heading y is of the cross street of one of y0, signals.js) */
export const crossing = (y, y0) => { const d = Math.abs(Math.atan2(Math.sin(y - y0), Math.cos(y - y0))); return d < Math.PI / 4 || d > (3 * Math.PI) / 4 ? 0 : 1; };
const HOW = ['ring', 'square', 'hull'];

export class NetK {
  // net.bin.gz's bytes -> its columns, and H, the rest of its header; a file that is broken is an error that names it
  static open(z, file) {
    const E = ownPlace(), text = (p, n) => new TextDecoder().decode(new Uint8Array(E.memory.buffer, p, n)), f = E.fileRoom(z.length) >>> 0; if (!f) throw new Error(`${file}: no memory left for it`); new Uint8Array(E.memory.buffer, f, z.length).set(z);
    const t = E.netOpen(f, z.length) >>> 0; if (!t) { const a = E.netWhy() >>> 0; const why = text(a, new Uint8Array(E.memory.buffer).indexOf(0, a) - a); finish(E); throw new Error(`${file}: ${why}`); } return NetK.of(E);
  }
  // those opened in the place whose functions E are
  static of(E) {
    const t = E.netFile() >>> 0, text = (p, n) => new TextDecoder().decode(new Uint8Array(E.memory.buffer, p, n)), [R, P, J, props, at, len, ...p] = new Uint32Array(E.memory.buffer, t, 21), K = new NetK(); K.E = E; K.H = JSON.parse(text(at, len)); K.pr = p[14]; K.nPr = props; K.cols = { R, P, K }; K.file = t;
    K.of = [['start', Int32Array, R + 1], ['jStart', Int32Array, R + 1], ['x', Float64Array, P], ['y', Float64Array, P], ['z', Float64Array, P], ['t', Float32Array, P], ['pf', Uint8Array, P], ['we', Uint8Array, P], ['rf', Uint8Array, R], ['any', Uint8Array, R], ['jj', Int32Array, J * 2], ['pi', Int32Array, R], ['bb', Float64Array, R * 4], ['lay', Uint8Array, R]].map((e, i) => [...e, p[i]]); K.at = Object.fromEntries(K.of.map(([f, , , a]) => [f, a])); K.views(); return K; // (at: where each lies, for another module: villageK.js)
  }
  // the page's views of the columns: each made when it is asked for, again whenever the memory has grown (which empties the old ones)
  views() { const K = this, got = {}; let b = null; for (const [f, T, n, p] of this.of) Object.defineProperty(this.cols, f, { enumerable: true, configurable: true, get() { if (f === 'lay' && !K.laid) return undefined; const m = K.E.memory.buffer; if (m !== b) { b = m; for (const k in got) got[k] = null; } return (got[f] ||= new T(m, p, n)); } }); }
  // nothing reads it any more: its memory back
  end() { finish(this.E); }
  out(q) { return new Int32Array(this.E.memory.buffer, this.E.netOut() >>> 0, 32)[q]; }
  get(q, T, n) { return outOf(this.E, T, this.out(q), n); }
  // the baked layout's chunks (World.layGrid's): cols.lay, whether it has each road whole (roads.js inLayout)
  layout(G) { const E = this.E; E.laySet(G.S, G.i0, G.j0, G.n, G.m, putIn(E, G.b)); this.laid = true; E.layRoads(this.at.lay); }
  // junctions.js junctionShapes: with a layout, only of those it leaves (World.layoutNet). null: a network it can't take. (kept in the module till the World's ground is made of them: kern/place.h roads)
  junctions(city) {
    const E = this.E; E.junctionsFree(); const n = E.junctions(city ? 1 : 0, this.laid ? 1 : 0); return n < 0 ? null : this.shapesOf(n);
  }
  // the n made
  shapesOf(n) {
    const E = this.E, H = (this.JH = this.get(0, Int32Array, n * 16)), I = (this.JI = this.get(1, Int32Array, this.out(3))), D = (this.JD = this.get(2, Float64Array, this.out(4))), out = new Array(n);
    for (let q = 0; q < n; q++) {
      const [how, nd, fl, nNds, nKs, nA, nR, nb, nv, nt, nP, fan, oI, oD] = H.subarray(q * 16, q * 16 + 16), flat = !!fl; let i = oI, d = oD; const is = (m) => Array.from(I.subarray(i, (i += m))), ds = (m) => Array.from(D.subarray(d, (d += m)));
      const [x, z, y, ...bb] = ds(7), nds = is(nNds), ks = new Set(is(nKs)), ak = is(nA * 3), rk = is(nR * 3), open = is(nb), tris = is(nt), pn = is(nP), box = ds(nb * 2), ey = ds(nb), vtx = fan ? ds(nv * 2) : box, hy = ds(nv), lift = ds(nv), ad = ds(nA * 4), r = new Map(), arms = [];
      for (let a = 0; a < nA; a++) arms.push({ k: ak[a * 3], j: ak[a * 3 + 1], dir: ak[a * 3 + 2], hw: ad[a * 4], W: ad[a * 4 + 1], lift: ad[a * 4 + 2], c: ad[a * 4 + 3] });
      for (let a = 0; a < nR; a++) r.set(rk[a * 3] + ':' + rk[a * 3 + 1] + ':' + rk[a * 3 + 2], D[d++]);
      out[q] = { how: HOW[how], nd, nds, ks, x, z, y, flat, arms, box, ey, vtx, hy, open, tris, lift, pave: pn.map((m) => ds(m)), r, bb };
    }
    return (this.shapes = out);
  }
  // World.roadHash: the points by cell of C m (x, z, half width each), then more (ex, ez, eh: the railways')
  hash(C, ex, ez, eh) {
    const E = this.E, { cols } = this, { R, P } = cols, ne = ex.length; E.areset(); const xp = putIn(E, ex, E.aalloc), zp = putIn(E, ez, E.aalloc), pos = E.halloc((P + ne) * 4) >>> 0;
    const n = E.cells(C, xp, zp, ne, pos), start = shareable(Int32Array, n); start.set(new Int32Array(E.memory.buffer, this.out(0) >>> 0, n)); const [i0, j0, nI, nJ] = [1, 2, 3, 4].map((q) => this.out(q)), d = shareable(Float64Array, (P + ne) * 3);
    const at = new Int32Array(E.memory.buffer, pos, P + ne), X = cols.x, Z = cols.z, st = cols.start, pi = cols.pi, pr = this.props(), W = Float64Array.from({ length: this.nPr }, (_, i) => pr[i * 6] / 2);
    for (let k = 0; k < R; k++) { const hw = W[pi[k]]; for (let i = st[k], e = st[k + 1]; i < e; i++) { const o = at[i] * 3; d[o] = X[i]; d[o + 1] = Z[i]; d[o + 2] = hw; } }
    for (let i = 0; i < ne; i++) { const o = at[P + i] * 3; d[o] = ex[i]; d[o + 1] = ez[i]; d[o + 2] = eh[i]; }
    E.hfree(pos); return { C, i0, j0, nI, nJ, start, d };
  }
  // roadLanes.js RoadLanes' columns
  lanes() {
    const E = this.E, n = E.lanes(), slots = this.out(21), W = this.out(16), H = this.out(17), nc = W * H + 1, i = (q, m) => this.get(q, Int32Array, m); this.lanesN = n;
    return { n, top: this.out(20), slots, col: { road: i(0, n), a: i(1, n), b: i(2, n), fwd: this.get(6, Uint8Array, n), piece: i(3, n), from: i(4, n), to: i(5, n), len: this.get(7, Float64Array, n) }, cum: this.get(8, Float64Array, n), out: [i(9, slots + 1), i(10, n)], into: [i(11, slots + 1), i(12, n)], deg: this.get(13, Uint16Array, slots), grid: { x0: this.out(14), z0: this.out(15), W, H, start: i(18, nc), at: i(19, n) } };
  }
  // signals.js Signals' nodes, of the lanes just made (null: not those), then the working memory given back
  signals() {
    if (this.lanesN === undefined) return null; const n = this.E.signals(), r = { n, group: this.get(0, Int8Array, this.lanesN), key: this.get(1, Int32Array, n), p: this.get(2, Float64Array, n * 4), at: this.get(3, Int32Array, n + 1), g: this.get(4, Uint8Array, this.out(5)), c: this.get(6, Float64Array, n * 2), yaw: this.get(7, Float64Array, this.out(5)) }; this.done(); return r;
  }
  // the working memory given back (to the module's own heap: a memory never shrinks)
  done() { this.lanesN = undefined; this.E.atrim(); }
  // each set of a road's plain values as numbers (kern/net.h Prop)
  props() { return new Float64Array(this.E.memory.buffer, this.pr, this.nPr * 6); }
  get bytes() { return this.E.memory.buffer.byteLength; }
}

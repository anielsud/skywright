/* The traffic's road graph for the game: laneGraph.js's own (every lane, node and length the same, its methods run on it),
   its lanes kept as columns and made into objects when a car, a turn or a signal first asks for one. New York has 148k
   lanes, of which a flight's cars meet a few thousand; as objects they were most of the graph's build and stayed in memory.
     col: road (Int32), a, b (its points' numbers along that road, a < b), fwd, piece (the road piece it runs on: its two
     ways share it), from, to (node keys), cum (Float64: the lanes' lengths summed)
     out, into: a node's lanes leaving it, arriving at it; deg: the road pieces meeting at it (Map-like: get(key))       */
import { LaneGraph } from '../../../../src/laneGraph.js';
import { NONE } from '../../../../src/laneBake.js';
import { colsOf } from '../../../../src/netCols.js';

const SPEED = { highway: 27, main: 20, street: 11 }; /* (laneGraph.js's) */

/* the lanes at each node in the graph's order: slot s (a node's: slotOf) has at[start[s]] .. at[start[s + 1] - 1] */
class ByNode {
  constructor(G, key, L) {
    this.G = G; this.made = new Map(); if (L) { [this.start, this.at] = L; return; } /* (compiled) */
    const n = key.length, start = new Int32Array(G.slots + 1), at = new Int32Array(n); for (let i = 0; i < n; i++) start[G.slot(key[i]) + 1]++;
    for (let s = 0; s < G.slots; s++) start[s + 1] += start[s];
    const w = start.slice(); for (let i = 0; i < n; i++) at[w[G.slot(key[i])]++] = i;
    this.start = start; this.at = at;
  }
  get(k) { let L = this.made.get(k); if (L !== undefined) return L; const s = this.G.slot(k), a = this.start[s], b = this.start[s + 1]; if (!(b > a)) return undefined; L = []; for (let i = a; i < b; i++) L.push(this.G.lane(this.at[i])); this.made.set(k, L); return L; }
}

export class RoadLanes extends LaneGraph {
  constructor(net, rand = Math.random) {
    super({ roads: [] }, rand);
    const C = (this.C = colsOf(net)), roads = (this.roads = net.roads), { R, start, jStart, jj, x: X, z: Z } = C;
    if (C.K) { const L = C.K.lanes(), D = L.deg; this.K = C.K; for (const f of ['n', 'top', 'slots', 'col', 'cum', 'grid']) this[f] = L[f]; this.totalLen = L.n ? L.cum[L.n - 1] : 0; this.obj = new Array(L.n); this._all = null; this.out = new ByNode(this, null, L.out); this._into = new ByNode(this, null, L.into); this.deg = { get: (k) => D[this.slot(k)] || undefined }; return; } /* (compiled: kern/net.h lanes, the same as below; netK.js) */
    /* a road's cuts: its junctions, between its ends */
    let cap = 0; for (let k = 0; k < R; k++) cap += (jStart[k + 1] - jStart[k] + 1) * 2;
    const road = new Int32Array(cap), a = new Int32Array(cap), b = new Int32Array(cap), piece = new Int32Array(cap), from = new Int32Array(cap), to = new Int32Array(cap), fwd = new Uint8Array(cap), len = new Float64Array(cap), cum = new Float64Array(cap);
    let n = 0, np = 0, acc = 0, top = 0, cut = new Int32Array(64), node = new Int32Array(64);
    for (let q = 1; q < jj.length; q += 2) if (jj[q] >= top) top = jj[q] + 1;
    this.top = top; this.slots = top + 2 * R + 2;
    for (let k = 0; k < R; k++) {
      const p0 = start[k], m = start[k + 1] - p0, rd = roads[k]; if (m < 2 || rd.kind === 'rail' || rd.minor) continue; /* (no traffic off the street network: pedestrian streets, plazas, alleys, tracks) */
      const j0 = jStart[k], j1 = jStart[k + 1]; if (j1 - j0 + 2 > cut.length) { cut = new Int32Array((j1 - j0 + 2) * 2); node = new Int32Array(cut.length); }
      let c = 1; cut[0] = 0; node[0] = -(2 * k + 1); let end = -(2 * k + 2);
      for (let q = j0; q < j1; q++) { const j = jj[q * 2], nd = jj[q * 2 + 1]; if (j === 0) node[0] = nd; else if (j === m - 1) end = nd; else if (j > 0 && j < m - 1) { let i = c++; while (i > 1 && cut[i - 1] > j) { cut[i] = cut[i - 1]; node[i] = node[i - 1]; i--; } cut[i] = j; node[i] = nd; } }
      for (let i = c - 1; i > 1; i--) if (cut[i] === cut[i - 1]) node[i - 1] = node[i]; /* (two nodes at one point: the last listed, as laneGraph.js's Map) */
      cut[c] = m - 1; node[c] = end; c++;
      const ow = rd.oneway || 0;
      for (let i = 0; i + 1 < c; i++) {
        let l = 0; for (let q = p0 + cut[i], e = p0 + cut[i + 1]; q < e; q++) { const dx = X[q + 1] - X[q], dz = Z[q + 1] - Z[q]; l += Math.sqrt(dx * dx + dz * dz); }
        if (cut[i + 1] <= cut[i] || l < 0.5) continue;
        for (let f = 1; f >= 0; f--) { if (f ? ow < 0 : ow > 0) continue;
          road[n] = k; a[n] = cut[i]; b[n] = cut[i + 1]; fwd[n] = f; piece[n] = np; from[n] = node[f ? i : i + 1]; to[n] = node[f ? i + 1 : i]; len[n] = l; cum[n] = acc += l; n++; }
        np++;
      }
    }
    this.n = n; this.col = { road: road.slice(0, n), a: a.slice(0, n), b: b.slice(0, n), fwd: fwd.slice(0, n), piece: piece.slice(0, n), from: from.slice(0, n), to: to.slice(0, n), len: len.slice(0, n) };
    this.cum = cum.slice(0, n); this.totalLen = acc;
    this.obj = new Array(n); this._all = null;
    this.out = new ByNode(this, this.col.from); this._into = null;
    /* (pieces at a node: one that comes back to its own node counts twice) */
    const D = new Uint16Array(this.slots); for (let i = 0; i < n; i++) if (!i || this.col.piece[i] !== this.col.piece[i - 1]) { D[this.slot(from[i])]++; D[this.slot(to[i])]++; }
    this.deg = { get: (k) => D[this.slot(k)] || undefined };
    /* the lanes by 400 m square of their start (pickNear): cell c has cAt[cStart[c]] .. */
    const cx = new Int32Array(n), cz = new Int32Array(n); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) { const p = start[road[i]] + (fwd[i] ? a[i] : b[i]), u = (cx[i] = Math.floor(X[p] / 400)), v = (cz[i] = Math.floor(Z[p] / 400)); if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < z0) z0 = v; if (v > z1) z1 = v; }
    const W = n ? x1 - x0 + 1 : 0, H = n ? z1 - z0 + 1 : 0, cs = new Int32Array(W * H + 1), cAt = new Int32Array(n); for (let i = 0; i < n; i++) cs[(cz[i] - z0) * W + cx[i] - x0 + 1]++;
    for (let c = 0; c < W * H; c++) cs[c + 1] += cs[c]; { const w = cs.slice(); for (let i = 0; i < n; i++) cAt[w[(cz[i] - z0) * W + cx[i] - x0]++] = i; }
    this.grid = { x0, z0, W, H, start: cs, at: cAt };
  }
  slot(k) { return k >= 0 ? k : this.top - k; }
  get into() { return (this._into ??= new ByNode(this, this.col.to)); } /* (a node's lanes in: the signals') */
  lane(i) {
    let L = this.obj[i]; if (L) return L;
    const c = this.col, p = c.piece[i], j = i && c.piece[i - 1] === p ? i - 1 : i, rd = this.roads[c.road[i]], P = { rd, a: c.a[i], b: c.b[i], len: c.len[i] }; let last = null;
    for (let q = j; q < this.n && c.piece[q] === p; q++) { const M = (this.obj[q] = { i: q, piece: P, fwd: !!c.fwd[q], from: c.from[q], to: c.to[q], total: P.len, speed: SPEED[rd.kind] ?? 14, kind: rd.kind, pts: null, list: [], rev: last }); if (last) last.rev = M; last = M; }
    return this.obj[i];
  }
  /* (every lane as objects: the tests', the lanes' bake's) */
  get lanes() { if (!this.obj) return this._all || []; if (!this._all) { this._all = []; for (let i = 0; i < this.n; i++) this._all.push(this.lane(i)); } return this._all; }
  set lanes(v) { this._all = v; } /* (laneGraph.js's constructor's, with no roads) */
  /* only the lanes that touch no place where gone(x, z) (the new roads' squares: src/squares.js) are driven on: -> how much of all there is, 0 to 1 */
  only(gone) {
    const { road, a, b, fwd, len } = this.col, { start, x: X, z: Z } = this.C, no = (this.no = new Uint8Array(this.n)), cum = new Float64Array(this.n), was = this.totalLen; let acc = 0;
    for (let i = 0; i < this.n; i++) { const p = start[road[i]] + a[i], q = start[road[i]] + b[i]; if (gone(X[p], Z[p]) || gone(X[q], Z[q])) no[i] = 1; else acc += len ? len[i] : this.cum[i] - (i ? this.cum[i - 1] : 0); cum[i] = acc; } this.cum = cum; this.totalLen = acc; return was > 0 ? acc / was : 0;
  }
  /* is there one of those within r of (x, z), to a 400 m cell? */
  left(x, z, r) {
    const G = this.grid, no = this.no, at = (v) => Math.floor(v / 400), u1 = Math.min(G.W - 1, at(x + r) - G.x0), v1 = Math.min(G.H - 1, at(z + r) - G.z0);
    for (let v = Math.max(0, at(z - r) - G.z0); v <= v1; v++) for (let u = Math.max(0, at(x - r) - G.x0); u <= u1; u++) for (let q = G.start[v * G.W + u]; q < G.start[v * G.W + u + 1]; q++) if (!no?.[G.at[q]]) return true; return false;
  }
  next(L) { const N = super.next(L); return N && this.no?.[N.i] ? null : N; }
  pick() { const t = this.r() * this.totalLen, C = this.cum; let lo = 0, hi = C.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (C[m] < t) lo = m + 1; else hi = m; } return this.lane(lo); }
  pickNear(x, z, r0, r1) {
    const G = this.grid, C = this.C, c = this.col;
    for (let t = 0; t < 12; t++) {
      const an = this.r() * Math.PI * 2, d = r0 + this.r() * (r1 - r0), u = Math.floor((x + Math.cos(an) * d) / 400) - G.x0, v = Math.floor((z + Math.sin(an) * d) / 400) - G.z0; if (u < 0 || v < 0 || u >= G.W || v >= G.H) continue;
      const s = G.start[v * G.W + u], n = G.start[v * G.W + u + 1] - s; if (!n) continue;
      const i = G.at[s + Math.floor(this.r() * n)]; if (this.no?.[i]) continue; const p = C.start[c.road[i]] + (c.fwd[i] ? c.a[i] : c.b[i]), dd = Math.hypot(C.x[p] - x, C.z[p] - z); if (dd > r0 * 0.8 && dd < r1 * 1.2) return this.lane(i);
    }
    return null;
  }
  useBaked(B) {
    const n = this.n, c = this.col; if (!B || B.n !== n) return false;
    const po = new Int32Array(n + 1), eo = new Int32Array(n + 1), sg = B.sg; let p = 0, e = 0;
    for (let i = 0; i < n; i++) { const m = c.b[i] - c.a[i], s1 = p + m - i; for (let s = p - i; s < s1; s++) { const q = sg[s]; if (q !== NONE) e += q; } p += m + 1; po[i + 1] = p; eo[i + 1] = e; }
    if (p !== B.P || B.S !== B.P - n || e !== B.E || B.N !== n) return false;
    return this.takeBaked({ ...B, po, eo });
  }
  /* (laneGraph.js useBaked's second half: the lanes made already made again from the bake, and their turns) */
  takeBaked(bk) {
    this.bk = bk; const made = this.made; this.made = [];
    for (const L of made) { L.pts = null; this.ensure(L); }
    for (const L of made) if (L.moves) for (const M of L.moves.values()) if (M.T) { const T = this.turn(M.A, M.B); if (T) for (const k of ['pts', 'bridge', 'fix', 'len', 'total']) M.T[k] = T[k]; }
    return true;
  }
}

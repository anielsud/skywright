/* The network's lanes as columns, for the traffic (kern/lanes.h drives them; tools/test/ref/setting/ has the JavaScript that did): every lane, node and length laneGraph.js's own, which
   bakes their heights (tools/bake/lanes.mjs). New York has 148k lanes, of which a flight's cars meet a few thousand.
     col: road (Int32), a, b (its points' numbers along that road, a < b), fwd, piece (the road piece it runs on: its two ways share it), from, to (node keys), len
     cum: the lanes' lengths summed; out, into: [where each node's lanes start, the lanes] leaving it, arriving at it; deg: the road pieces meeting at each; grid: the lanes by the 400 m square
     they start in. A node's place in those is slot(key)
   Made by compiled code where the network was opened by it (kern/net.h lanes); else here, the same (tools/test/netkern.js). */
import { colsOf } from './netCols.js';
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';

export function roadLanes(net) {
  const C = colsOf(net), roads = net.roads, { R, start, jStart, jj, x: X, z: Z } = C;
  if (C.K) return { ...C.K.lanes(), roads, C, K: C.K };
  /* a road's cuts: its junctions, between its ends */
  let cap = 0; for (let k = 0; k < R; k++) cap += (jStart[k + 1] - jStart[k] + 1) * 2;
  const road = new Int32Array(cap), a = new Int32Array(cap), b = new Int32Array(cap), piece = new Int32Array(cap), from = new Int32Array(cap), to = new Int32Array(cap), fwd = new Uint8Array(cap), len = new Float64Array(cap), cum = new Float64Array(cap);
  let n = 0, np = 0, acc = 0, top = 0, cut = new Int32Array(64), node = new Int32Array(64);
  for (let q = 1; q < jj.length; q += 2) if (jj[q] >= top) top = jj[q] + 1;
  const slots = top + 2 * R + 2;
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
  const cut_ = (A) => A.slice(0, n), slot = (k) => (k >= 0 ? k : top - k);
  const byNode = (key) => { const s = new Int32Array(slots + 1), at = new Int32Array(n); for (let i = 0; i < n; i++) s[slot(key[i]) + 1]++; for (let q = 0; q < slots; q++) s[q + 1] += s[q]; const w = s.slice(); for (let i = 0; i < n; i++) at[w[slot(key[i])]++] = i; return [s, at]; };
  /* (pieces at a node: one that comes back to its own node counts twice) */
  const D = new Uint16Array(slots); for (let i = 0; i < n; i++) if (!i || piece[i] !== piece[i - 1]) { D[slot(from[i])]++; D[slot(to[i])]++; }
  /* the lanes by 400 m square of their start (pickNear): cell c has cAt[cStart[c]] .. */
  const cx = new Int32Array(n), cz = new Int32Array(n); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) { const p = start[road[i]] + (fwd[i] ? a[i] : b[i]), u = (cx[i] = Math.floor(X[p] / 400)), v = (cz[i] = Math.floor(Z[p] / 400)); if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < z0) z0 = v; if (v > z1) z1 = v; }
  const W = n ? x1 - x0 + 1 : 0, H = n ? z1 - z0 + 1 : 0, cs = new Int32Array(W * H + 1), cAt = new Int32Array(n); for (let i = 0; i < n; i++) cs[(cz[i] - z0) * W + cx[i] - x0 + 1]++;
  for (let c = 0; c < W * H; c++) cs[c + 1] += cs[c]; { const w = cs.slice(); for (let i = 0; i < n; i++) cAt[w[(cz[i] - z0) * W + cx[i] - x0]++] = i; }
  return { n, top, slots, col: { road: cut_(road), a: cut_(a), b: cut_(b), fwd: cut_(fwd), piece: cut_(piece), from: cut_(from), to: cut_(to), len: cut_(len) }, cum: cut_(cum), out: byNode(from), into: byNode(to), deg: D, grid: { x0, z0, W, H, start: cs, at: cAt }, roads, C };
}
/* none at all, where the squares have every lane (a place that is no city, once its squares have any: tools/bake/lanes_ways.cpp stops at a road it can't put on one) */
export const noLanes = () => { const none = new Int32Array(0), two = [new Int32Array(2), none]; return { n: 0, top: 0, slots: 1, col: { road: none, a: none, b: none, fwd: none, piece: none, from: none, to: none, len: none }, cum: none, out: two, into: two, deg: new Uint16Array(1), grid: { x0: 0, z0: 0, W: 0, H: 0, start: new Int32Array(1), at: none }, roads: [], C: { R: 0, start: new Int32Array(1), x: none, y: none, z: none, pf: none } }; };
const KIND = { highway: 0, main: 1, street: 2 }, kindOf = (p) => [p.width, p.oneway || 0, KIND[p.kind] ?? 3]; /* (kern/lanes.h RoadIs) */
/* the columns given to the traffic's module (its own from then on: lnEnd, or the street they go to, gives them back), S the signals on them (signals.js; null: none) -> their address there */
export function lanesIn(L, S = null) {
  const { E } = noWorld(), { n, top, slots, col: c, C, grid: G } = L, sx = new Float64Array(n), sz = new Float64Array(n); for (let i = 0; i < n; i++) { const p = C.start[c.road[i]] + (c.fwd[i] ? c.a[i] : c.b[i]); sx[i] = C.x[p]; sz[i] = C.z[p]; }
  const sets = C.pi && C.props ? C.props : L.roads, of = C.pi && C.props ? Int32Array.from(C.pi) : Int32Array.from(L.roads, (_, k) => k), is = putIn(E, new Uint8Array(sets.length * 16 + 16)); { const f = new Float64Array(E.memory.buffer, is, sets.length * 2), w = new Int32Array(E.memory.buffer, is, sets.length * 4); sets.forEach((p, k) => { const [a, b, q] = kindOf(p); f[k * 2] = a; w[k * 4 + 2] = Math.sign(b); w[k * 4 + 3] = q; }); }
  const at = [c.road, c.a, c.b, c.piece, c.from, c.to, ...L.out, G.start, G.at, of, c.fwd, L.deg, Float64Array.from(L.cum), c.len, sx, sz].map((A) => putIn(E, A)); at.push(is, ...(S ? [S.group, S.key, Float64Array.from({ length: S.n }, (_, k) => S.p[k * 4 + 3])].map((A) => putIn(E, A)) : [0, 0, 0]));
  E.areset(); return E.lnNew(putIn(E, Int32Array.of(n, top, slots, C.R, sets.length, G.x0, G.z0, G.W, G.H, S?.n || 0), E.aalloc), putIn(E, Uint32Array.from(at), E.aalloc), n ? L.cum[n - 1] : 0) >>> 0;
}
/* only the lanes that touch none of the new roads' squares (of the World E is in) are driven on -> how much of all there is, 0 to 1. gone: each lane's answer (1: not driven), for a test */
export function lanesOnly(E, p, L, gone = null) {
  const { n, col: c, C } = L, x = new Float64Array(n), z = new Float64Array(n); for (let i = 0; i < n; i++) { const q = C.start[c.road[i]] + (c.fwd[i] ? c.b[i] : c.a[i]); x[i] = C.x[q]; z[i] = C.z[q]; }
  E.areset(); return E.lnOnly(p, putIn(E, x, E.aalloc), putIn(E, z, E.aalloc), gone ? putIn(E, Uint8Array.from(gone), E.aalloc) : 0);
}
/* a stretch of a road's points for the module: x, y, z and whether it's on a deck or in a tube, m of them from a on, to address to */
export function roadPoints(E, C, road, a, m, to) { const F = new Float64Array(E.memory.buffer, to, m * 4), o = C.start[road] + a, { x, y, z, pf } = C; for (let k = 0; k < m; k++) { F[k * 4] = x[o + k]; F[k * 4 + 1] = y[o + k]; F[k * 4 + 2] = z[o + k]; F[k * 4 + 3] = pf[o + k] & 5 ? 1 : 0; } return 0; }

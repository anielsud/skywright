/* A baked network (net.bin.gz, netBake.js encodeNet's format) opened as columns: netBake.js decodeNet's roads, value for
   value, but a road's points, flags and junction list are made only when something asks for them. New York's network is
   three quarters of a million points, nearly all under the baked layout, which draws and drives them itself: as objects
   (a Vector3 a point) they were most of the network's load and stayed in memory for the whole flight. What reads every
   road reads the columns (net.cols).
     cols { R, P, start: Int32Array(R + 1) (road k's points: start[k] .. start[k + 1]), x, y, z: Float64Array(P), t:
     Float32Array(P) (the natural ground), pf (bits: 1 bridge, 2 span, 4 tube), we (wet), rf (HAS_* bits a road), any (pf of a
     road's points together), jStart: Int32Array(R + 1), jj: Int32Array (point, node a junction point) }
   Nothing changes a road once it's loaded (what grades and cuts them runs before they're encoded, netWork.js).             */
import { Vector3 } from 'three';
import { netHeader } from './netBake.js';

export const HAS = { bridge: 1, span: 2, tube: 4, terr: 8, wet: 16, jn: 32 };

const flagsOf = (R, has, bit) => { const C = R._c, k = R._k; if (!(C.rf[k] & has)) return undefined; const a = C.start[k], n = C.start[k + 1] - a, A = new Array(n); for (let i = 0; i < n; i++) A[i] = !!(C.pf[a + i] & bit); return A; };
const MAKE = {
  pts: (R) => { const C = R._c, a = C.start[R._k], n = C.start[R._k + 1] - a, A = new Array(n); for (let i = 0; i < n; i++) A[i] = new Vector3(C.x[a + i], C.y[a + i], C.z[a + i]); return A; },
  bridge: (R) => flagsOf(R, HAS.bridge, 1), span: (R) => flagsOf(R, HAS.span, 2), tube: (R) => flagsOf(R, HAS.tube, 4),
  terr: (R) => { const C = R._c, k = R._k; if (!(C.rf[k] & HAS.terr)) return undefined; return C.t.slice(C.start[k], C.start[k + 1]); },
  wet: (R) => { const C = R._c, k = R._k; return C.rf[k] & HAS.wet ? C.we.slice(C.start[k], C.start[k + 1]) : undefined; },
  jn: (R) => { const C = R._c, k = R._k; if (!(C.rf[k] & HAS.jn)) return undefined; const A = []; for (let q = C.jStart[k]; q < C.jStart[k + 1]; q++) A.push([C.jj[q * 2], C.jj[q * 2 + 1]]); return A; },
};
const FIELDS = Object.keys(MAKE);
export class Road { constructor(cols, k) { this._c = cols; this._k = k; } }
for (const f of FIELDS) { const p = '_' + f; Object.defineProperty(Road.prototype, f, { get() { const v = this[p]; return v !== undefined ? v ?? undefined : ((v2) => { this[p] = v2 === undefined ? null : v2; return v2; })(MAKE[f](this)); }, set(v) { this[p] = v === undefined ? null : v; } }); }
/* a road's plain copy with `more` over it: what { ...rd, ...more } is for a plain object (the getters are the class's, which a spread leaves out) */
export function roadCopy(rd, more) { if (!(rd instanceof Road)) return { ...rd, ...more }; const o = {}; for (const f of FIELDS) { const v = rd[f]; if (v !== undefined) o[f] = v; } for (const k in rd) if (k[0] !== '_') o[k] = rd[k]; return Object.assign(o, more); }

export function openNet(u8) {
  const buf = u8.byteOffset ? u8.slice().buffer : u8.buffer, H = netHeader(u8), hl = new DataView(buf).getUint32(0, true), { R, P, J } = H;
  let o = 4 + hl; const at = (T, n) => { const a = new T(buf, o, n); o += n * T.BYTES_PER_ELEMENT; o += (4 - (o % 4)) % 4; return a; };
  const rs = at(Uint32Array, R * 3), rf = at(Uint8Array, R), planes = at(Uint8Array, P * 16), pf = at(Uint8Array, P), we = at(Uint8Array, P), jj = at(Int32Array, J * 2);
  const start = new Int32Array(R + 1), jStart = new Int32Array(R + 1); for (let k = 0; k < R; k++) { start[k + 1] = start[k] + rs[k * 3]; jStart[k + 1] = jStart[k] + (rf[k] & HAS.jn ? rs[k * 3 + 1] : 0); }
  const x = column(new Float64Array(P), planes, 0, start, 100), y = column(new Float64Array(P), planes, 1, start, 1000), z = column(new Float64Array(P), planes, 2, start, 100), t = column(new Float32Array(P), planes, 3, start, 100); /* (netBake.js Q: steps a metre) */
  const any = new Uint8Array(R); for (let k = 0; k < R; k++) { let b = 0; for (let i = start[k], e = start[k + 1]; i < e; i++) b |= pf[i]; any[k] = b; }
  /* (copies of what stays: the file's own bytes are let go) */
  const cols = { R, P, start, jStart, x, y, z, t, any, pf: pf.slice(), we: we.slice(), rf: rf.slice(), jj: jj.slice() }, roads = new Array(R);
  for (let k = 0; k < R; k++) {
    const rd = new Road(cols, k), p = H.props[rs[k * 3 + 2]], e = H.extra[k]; for (const f in p) rd[f] = p[f];
    if (e) for (const f in e) { const v = e[f]; rd[f] = f === 'skew' || f === 'mouthG' ? new Map(v) : f === 'approach' ? new Set(v) : f === 'to' ? new Vector3(...v) : v; }
    roads[k] = rd;
  }
  return { key: H.key, v: H.v, stats: H.stats, roads, cols };
}
/* a column: its four byte planes together, un-zigzagged, each road's second differences summed back, in steps of 1 / q m, in one pass */
function column(C, planes, c, start, q) {
  const P = C.length, b0 = c * 4 * P, b1 = b0 + P, b2 = b1 + P, b3 = b2 + P;
  for (let k = 0; k + 1 < start.length; k++) { let v = 0, d = 0;
    for (let i = start[k], s = i, e = start[k + 1]; i < e; i++) { const u = planes[b0 + i] | (planes[b1 + i] << 8) | (planes[b2 + i] << 16) | (planes[b3 + i] << 24), w = (u >>> 1) ^ -(u & 1);
      if (i === s) v = w; else { d = (d + w) | 0; v = (v + d) | 0; } C[i] = v / q; } } /* (its first point as it is, the next one's difference, then differences of differences) */
  return C;
}
/* whether any of a road's points is on a bridge, in a tube: without making its flags */
export const anyBridge = (rd) => (rd instanceof Road ? (rd._c.any[rd._k] & 1) !== 0 : !!rd.bridge?.some(Boolean));
export const anyTube = (rd) => (rd instanceof Road ? (rd._c.any[rd._k] & 4) !== 0 : !!rd.tube?.some(Boolean));
/* the columns of any network (one not opened from a file: made from its roads) */
export function colsOf(net) {
  if (net.cols) return net.cols;
  const L = net.roads, R = L.length, start = new Int32Array(R + 1), jStart = new Int32Array(R + 1), rf = new Uint8Array(R), any = new Uint8Array(R); L.forEach((r, k) => { start[k + 1] = start[k] + r.pts.length; jStart[k + 1] = jStart[k] + (r.jn?.length || 0); });
  const P = start[R], C = { R, P, start, jStart, x: new Float64Array(P), y: new Float64Array(P), z: new Float64Array(P), t: new Float32Array(P), any, pf: new Uint8Array(P), we: new Uint8Array(P), rf, jj: new Int32Array(jStart[R] * 2) };
  L.forEach((r, k) => { const a = start[k]; for (const f in HAS) if (r[f]) rf[k] |= HAS[f];
    r.pts.forEach((p, i) => { C.x[a + i] = p.x; C.y[a + i] = p.y; C.z[a + i] = p.z; any[k] |= C.pf[a + i] = (r.bridge?.[i] ? 1 : 0) | (r.span?.[i] ? 2 : 0) | (r.tube?.[i] ? 4 : 0); if (r.terr) C.t[a + i] = r.terr[i]; if (r.wet) C.we[a + i] = r.wet[i]; });
    (r.jn || []).forEach(([i, nd], q) => { C.jj[(jStart[k] + q) * 2] = i; C.jj[(jStart[k] + q) * 2 + 1] = nd; }); });
  return C;
}
/* the roads junctions.js junctionPlan needs for the junctions want(x, z) asks for, the others stood in for by one it skips
   (road numbers stay): those at a wanted node, and every road at the nodes those lead to (whether they are junctions) */
const SKIP = { minor: true, pts: [], width: 0 };
export function roadsNear(net, want) {
  const C = colsOf(net), { R, start, jStart, jj, x, z } = C; if (!want || !jj.length) return net.roads;
  let m = 0; for (let q = 1; q < jj.length; q += 2) if (jj[q] > m) m = jj[q]; if (m > 5e6) return net.roads;
  const A = new Uint8Array(m + 1), B = new Uint8Array(m + 1), minor = net.roads.map((r) => (r.minor ? 1 : 0));
  for (let k = 0; k < R; k++) if (!minor[k]) for (let q = jStart[k], a = start[k]; q < jStart[k + 1]; q++) { const nd = jj[q * 2 + 1], i = a + jj[q * 2]; if (!A[nd] && want(x[i], z[i])) A[nd] = 1; }
  for (let k = 0; k < R; k++) { if (minor[k]) continue; let hit = 0; for (let q = jStart[k]; q < jStart[k + 1]; q++) hit |= A[jj[q * 2 + 1]]; if (hit) for (let q = jStart[k]; q < jStart[k + 1]; q++) B[jj[q * 2 + 1]] = 1; }
  return net.roads.map((r, k) => { if (!minor[k]) for (let q = jStart[k]; q < jStart[k + 1]; q++) if (B[jj[q * 2 + 1]]) return r; return SKIP; });
}

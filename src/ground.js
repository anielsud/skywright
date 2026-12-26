// The ground the game stands on (#404), as one object the page and the workers both read: World.sampleGrid is
// Ground.sampleGrid, and a worker given the same data (Ground.data(), posted once; its arrays in SharedArrayBuffers,
// so posting shares them, nothing is copied) answers every height bit for bit as the page does, without asking it.
//  - the fine grid (Hh: the core's heights, roads carved in) and the coarse one (H), triangle-interpolated as the
//    core's mesh is split (triAt)
//  - a city's open ground at its pavements' level (cityD: roads.js cityGround)
//  - the road surface (roadgrade.js RoadSurface: the roads' profiles, their embankments, the junction boxes)
//  - the baked layout's active chunks' surfaces (layout/mesh.js physAt), added and dropped as they stream: the page
//    tells a worker before any job that reads them (addChunk / dropChunk, in order on the same channel)
// Everything here is written once, before it's shared, and only read after. Past the core the page reads its streamed
// terrain tiles (outside()); a worker has none there: NaN.
import { RoadSurface } from './roadgrade.js';
import { physAt } from './layout/shared.js';
import { GroundK, GRID, TODAY } from './groundK.js';

// shared memory when there is any to share (the page cross-origin isolated, sw.js; a worker; Node), else plain
export const canShare = () => typeof SharedArrayBuffer === 'function' && (globalThis.crossOriginIsolated !== false);
export const shareable = (T, n) => new T(canShare() ? new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT) : n);
export const isShared = (a) => typeof SharedArrayBuffer === 'function' && a?.buffer instanceof SharedArrayBuffer;

// a RoadSurface as plain data (its arrays: shared once setRoads has run), and one made from it (its own scratch)
const RS_KEYS = ['half', 'S', 'cell', 'B', 'nC', 'seg', 'start', 'ids', 'cs', 'sf', 'jb'];
// (the junction boxes: only what RoadSurface reads of each, roadgrade.js q / boxAt, made once: the whole objects (their
// rings, points, roads) took ~90 ms of every post of the ground to a lane at 4x throttle, New York)
const JB_KEYS = ['bb', 'box', 'open', 'flat', 'y', 'ey', 'hy', 'tris', 'vtx'];
const slimJb = (jb) => jb.map((B) => { const o = {}; for (const k of JB_KEYS) if (B[k] !== undefined) o[k] = B[k]; return o; });
export const roadsData = (rs) => { const d = {}; for (const k of RS_KEYS) d[k] = rs[k]; if (rs.jb) d.jb = rs.jbSlim ||= slimJb(rs.jb); d.jcell = rs.jcellArr ||= [...rs.jcell]; return d; };
export function roadsFrom(d) {
  const rs = Object.create(RoadSurface.prototype); for (const k of RS_KEYS) rs[k] = d[k]; rs.jcell = new Map(d.jcell);
  Object.assign(rs, { k: 0, surf: 0, y: 0, e: 0, g: 0, In: new Float64Array(40), ord: new Int32Array(8), nIn: 0, Out: new Float64Array(32), nOut: 0 }); // (as its constructor leaves them)
  return rs;
}
const akey = (i, j) => (i + 32768) * 65536 + (j + 32768); // (as layout/runtime.js's)
// an outer tile's height at (x, z) (tiles.js: t { x0, z0, st, segs, n, H }), triangle-interpolated as its mesh is split:
// Tiles.sample, and a worker's past the core (kern/jobGround.h), the same code
export function sampleTile(t, x, z) {
  const fx = Math.min(t.segs - 1e-6, Math.max(0, (x - t.x0) / t.st)), fz = Math.min(t.segs - 1e-6, Math.max(0, (z - t.z0) / t.st));
  const a0 = Math.floor(fx), b0 = Math.floor(fz), u = fx - a0, v = fz - b0, n = t.n, H = t.H;
  const A = H[b0 * n + a0], B = H[(b0 + 1) * n + a0], C = H[(b0 + 1) * n + a0 + 1], D = H[b0 * n + a0 + 1];
  if (u + v <= 1) return A + (D - A) * u + (B - A) * v;
  return C + (B - C) * (1 - u) + (D - C) * (1 - v);
}
// whether a road point (World.roadHash: { C, i0, j0, nI, nJ, start, d }, typed arrays) is within d (plus its own reach)
// of (x, z): World.nearRoad (kern/woods.h has its own, for what grows)
export function nearRoadIn(H, x, z, d) {
  const { C, i0, j0, nI, nJ, start, d: D } = H, cx = Math.floor(x / C), cz = Math.floor(z / C), R = Math.ceil(d / C);
  for (let i = Math.max(cx - R, i0); i <= Math.min(cx + R, i0 + nI - 1); i++) for (let j = Math.max(cz - R, j0); j <= Math.min(cz + R, j0 + nJ - 1); j++) {
    const c = (j - j0) * nI + i - i0;
    for (let k = start[c] * 3, e = start[c + 1] * 3; k < e; k += 3) if ((D[k] - x) ** 2 + (D[k + 1] - z) ** 2 < (d + D[k + 2]) ** 2) return true;
  }
  return false;
}

export class Ground {
  // d: { half, N, step, H, hR, hStep, Hh, cityD: { L, t, R, st } | null, rs: RoadSurface | its data() | null, lsize }
  constructor(d, outside = null) {
    this.half = d.half; this.N = d.N; this.step = d.step; this.H = d.H; this.hR = d.hR; this.hStep = d.hStep; this.Hh = d.Hh;
    this.cityD = d.cityD || null; this.rs = !d.rs ? null : d.rs instanceof RoadSurface ? d.rs : roadsFrom(d.rs);
    this.lsize = d.lsize || 0; this.chunks = new Map(); this.outside = outside;
  }
  // the road surface (its arrays moved into shared memory once: the page's RoadSurface reads the shared ones from then on)
  setRoads(rs) {
    this.rs = rs; if (!rs) return;
    for (const k of ['seg', 'start', 'ids', 'cs', 'sf']) if (rs[k] && !isShared(rs[k])) { const a = shareable(rs[k].constructor, rs[k].length); a.set(rs[k]); rs[k] = a; }
  }
  // what a worker is sent to make its own (arrays shared, the rest small)
  data() { return { half: this.half, N: this.N, step: this.step, H: this.H, hR: this.hR, hStep: this.hStep, Hh: this.Hh, cityD: this.cityD, rs: this.rs ? roadsData(this.rs) : null, lsize: this.lsize }; }
  // a layout chunk in / out (c: { ix, iz, x0, z0, pos, idx, phys, nc, start, list }: its fine mesh and physics index)
  addChunk(c) { this.chunks.set(akey(c.ix, c.iz), { L: { x0: c.x0, z0: c.z0 }, m: { pos: c.pos, idx: c.idx, phys: c.phys, tk: c.tk }, ix: { nc: c.nc, start: c.start, list: c.list } }); }
  dropChunk(ix, iz) { this.chunks.delete(akey(ix, iz)); }
  // the kind of ground (layout/format.js KIND) of the active chunk's triangle under (x, z), -1 off the layout: as
  // layout/runtime.js kindAt (flora: nothing grows on paving)
  kindAt(x, z) { if (this.sq) { const k = this.sq.squareKind(x, z); if (k >= 0) return k; } if (!this.chunks.size) return -1; const c = this.chunks.get(akey(Math.floor(x / this.lsize), Math.floor(z / this.lsize))); if (!c || !c.m.tk) return -1; const o = (this.o2 ||= [0, 0, 0, 0]), h = physAt(c.L, c.m, c.ix, x, z, o); return h === h ? c.m.tk[o[0]] : -1; }
  // (sq: the module that holds the new ground's squares, squares.js: theirs first)
  layoutAt(x, z) { if (this.sq) { const y = this.sq.squareLand(x, z); if (y === y) return y; } if (!this.chunks.size) return NaN; const c = this.chunks.get(akey(Math.floor(x / this.lsize), Math.floor(z / this.lsize))); return c ? physAt(c.L, c.m, c.ix, x, z) : NaN; }

  // many points at once (P: x, z pairs) -> their heights, sampleGrid's (today: sampleToday's), in compiled code (groundK.js)
  many(P, today = false) {
    const K = GroundK.of(this); if (K) return K.heights(P, today ? TODAY : GRID);
    const n = P.length >> 1, H = new Float64Array(n); for (let k = 0; k < n; k++) H[k] = today ? this.sampleToday(P[k * 2], P[k * 2 + 1]) : this.sampleGrid(P[k * 2], P[k * 2 + 1]); return H;
  }
  sampleGrid(x, z) {
    const y = this.layoutAt(x, z); if (y === y) return y; // (a baked layout chunk: its surface)
    return this.sampleToday(x, z);
  }
  sampleToday(x, z) {
    if (this.Hh) {
      const R = this.hR, st = this.hStep, fx = (x + this.half) / st, fz = (z + this.half) / st;
      if (fx >= 0 && fz >= 0 && fx < R && fz < R) { const h = this.cityAt(x, z, this.triAt(this.Hh, R + 1, fx, fz)), S = this.rs; return S && S.q(x, z) ? S.over(h) : h; }
    }
    return this.sampleCoarse(x, z);
  }
  cityAt(x, z, h) {
    const D = this.cityD; if (!D) return h;
    const fx = (x + this.half) / D.st, fz = (z + this.half) / D.st; if (!(fx >= 0 && fz >= 0 && fx < D.R && fz < D.R)) return h;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, W = D.R + 1, k = j * W + i, T = D.t;
    const a = (1 - u) * (1 - v), b = u * (1 - v), c = (1 - u) * v, d = u * v, t = T[k] * a + T[k + 1] * b + T[k + W] * c + T[k + W + 1] * d;
    if (t <= 0) return h;
    const L = D.L, l = L[k] * a + L[k + 1] * b + L[k + W] * c + L[k + W + 1] * d;
    return h + (l - h) * t;
  }
  cityPaved(x, z) {
    const D = this.cityD; if (!D) return 0;
    const fx = (x + this.half) / D.st, fz = (z + this.half) / D.st; if (!(fx >= 0 && fz >= 0 && fx < D.R && fz < D.R)) return 0;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, W = D.R + 1, k = j * W + i, T = D.t;
    return (T[k] * (1 - u) + T[k + 1] * u) * (1 - v) + (T[k + W] * (1 - u) + T[k + W + 1] * u) * v;
  }
  // triangle interpolation matching PlaneGeometry's split: (a,b,d) + (b,c,d)
  triAt(H, W, fx, fz) {
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = H[j * W + i], b = H[(j + 1) * W + i], cc = H[(j + 1) * W + i + 1], d = H[j * W + i + 1];
    if (u + v <= 1) return a + (d - a) * u + (b - a) * v;
    return cc + (b - cc) * (1 - u) + (d - cc) * (1 - v);
  }
  // the baked grid's own height (the fine grid inside the core, no roads or city ground over it; the coarse beyond):
  // what the terrain mesh draws, against which roads.js draws embankment skirts (roadBuild.js meshH)
  meshH(x, z) {
    const fx = (x + this.half) / this.hStep, fz = (z + this.half) / this.hStep, R = this.hR;
    return fx >= 0 && fz >= 0 && fx < R && fz < R ? this.triAt(this.Hh, R + 1, fx, fz) : this.sampleCoarse(x, z);
  }
  sampleCoarse(x, z) {
    const N = this.N, step = this.step, half = this.half, fx = (x + half) / step, fz = (z + half) / step;
    if (fx < 0 || fz < 0 || fx >= N || fz >= N) return this.outside ? this.outside(x, z) : NaN;
    return this.triAt(this.H, N + 1, fx, fz);
  }
}

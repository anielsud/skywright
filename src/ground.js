// The ground the game stands on (#404), as one object the page and the workers both read: World.sampleGrid is
// Ground.sampleGrid, and a worker sent its arrays (pool.js groundTo, once; in SharedArrayBuffers, so posting shares them, nothing is copied)
// answers every height bit for bit as the page does, without asking it (kern/jobGround.h).
//  - the squares' own where one is in (squares.js)
//  - the fine grid (Hh: the core's heights, levelled where the roads run) and the coarse one (H), triangle-interpolated as the
//    core's mesh is split (triAt)
//  - a city's open ground at its pavements' level (cityD)
// Everything here is written once, before it's shared, and only read after. Past the core the page reads its streamed
// terrain tiles (outside()); a worker has none there: NaN.
import { GroundK, GRID, TODAY } from './groundK.js';

// shared memory when there is any to share (the page cross-origin isolated, sw.js; a worker; Node), else plain
export const canShare = () => typeof SharedArrayBuffer === 'function' && (globalThis.crossOriginIsolated !== false);
export const shareable = (T, n) => new T(canShare() ? new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT) : n);
export const isShared = (a) => typeof SharedArrayBuffer === 'function' && a?.buffer instanceof SharedArrayBuffer;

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
  // d: { half, N, step, H, hR, hStep, Hh, cityD: { L, t, R, st } | null }
  constructor(d, outside = null) {
    this.half = d.half; this.N = d.N; this.step = d.step; this.H = d.H; this.hR = d.hR; this.hStep = d.hStep; this.Hh = d.Hh;
    this.cityD = d.cityD || null; this.outside = outside;
  }
  // (sq: the module that holds the new ground's squares, squares.js: theirs first)
  squareAt(x, z) { return this.sq ? this.sq.squareLand(x, z) : NaN; }

  // many points at once (P: x, z pairs) -> their heights, sampleGrid's (today: sampleToday's), in compiled code (groundK.js)
  many(P, today = false) {
    const K = GroundK.of(this); if (K) return K.heights(P, today ? TODAY : GRID);
    const n = P.length >> 1, H = new Float64Array(n); for (let k = 0; k < n; k++) H[k] = today ? this.sampleToday(P[k * 2], P[k * 2 + 1]) : this.sampleGrid(P[k * 2], P[k * 2 + 1]); return H;
  }
  sampleGrid(x, z) {
    const y = this.squareAt(x, z); if (y === y) return y;
    return this.sampleToday(x, z);
  }
  sampleToday(x, z) {
    if (this.Hh) {
      const R = this.hR, st = this.hStep, fx = (x + this.half) / st, fz = (z + this.half) / st;
      if (fx >= 0 && fz >= 0 && fx < R && fz < R) { return this.cityAt(x, z, this.triAt(this.Hh, R + 1, fx, fz)); }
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
  sampleCoarse(x, z) {
    const N = this.N, step = this.step, half = this.half, fx = (x + half) / step, fz = (z + half) / step;
    if (fx < 0 || fz < 0 || fx >= N || fz >= N) return this.outside ? this.outside(x, z) : NaN;
    return this.triAt(this.H, N + 1, fx, fz);
  }
}

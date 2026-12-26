// The roads into the ground a call at a time (kern/netGrid.h's own, as the World's build calls them one after another: kern/place.h roads), for netkern.js, which holds each to the JavaScript
import { putIn, outOf } from '../../../../src/kernMod.js';
import { finish } from '../../../../src/lentK.js';
import { shareable } from '../../../../src/ground.js';
import { skirtWidth, surfaceOf } from '../../../../src/roads.js';
import { levelOut } from '../../../../src/airportGround.js';

export class GridsK {
  constructor(K, E, w) {
    this.E = E; this.w = w; this.J = K.shapes; const A = K.E, n = A.gather(), p = K.out(8), g = [[0, Int32Array, n], [1, Int32Array, n + 1], [2, Float64Array, p], [3, Float64Array, p], [4, Float64Array, p], [5, Uint8Array, p], [6, Uint8Array, n], [7, Int32Array, n]].map(([q, T, m]) => (q ? putIn(E, new T(A.memory.buffer, K.out(q) >>> 0, m)) : 0));
    E.netSet(n, p, g[1], 0, 0, g[7], g[2], g[3], g[4], g[5], 0, putIn(E, K.props()), 0, g[6]); E.coreSet(w.half, w.size, w.waterLevel, w.loc.city ? 1 : 0);
    if (K.JH?.length) E.boxesSet(K.JH.length / 16, putIn(E, K.JH), putIn(E, K.JI), putIn(E, K.JD));
  }
  out(q) { return new Int32Array(this.E.memory.buffer, this.E.netOut() >>> 0, 32)[q]; }
  // roads.js flattenGrid's and flattenHi's carving, then World.shoreSnap over the grid. kept: left in the module for the two below
  carve(H, R, st, bench, kept = false) { const E = this.E, p = putIn(E, H); E.carve(p, R, st, bench); H.set(new Float32Array(E.memory.buffer, p, H.length)); if (kept) { this.Hh = p; this.R = R; } else E.hfree(p); return H; }
  // roads.js cityGround: f fine cells a cell of its own; paved(x, z): whether a vertex is open ground (its height there aside)
  city(f, dR, st, paved) {
    const E = this.E, { half } = this.w, W = dR + 1, n = E.cityNear(dR, st), v = outOf(E, Int32Array, this.out(0), n), open = new Uint8Array(n), Hh = outOf(E, Float32Array, this.Hh, (this.R + 1) ** 2), wl = this.w.waterLevel;
    for (let q = 0; q < n; q++) { const k = v[q], i = k % W, j = (k - i) / W; open[q] = Hh[j * f * (this.R + 1) + i * f] >= wl + 0.6 && paved(-half + i * st, -half + j * st) ? 1 : 0; }
    const o = putIn(E, open), l = E.halloc(W * W * 4) >>> 0, t = E.halloc(W * W * 4) >>> 0; E.cityLevel(this.Hh, this.R, f, dR, o, l, t); const L = shareable(Float32Array, W * W), T = shareable(Float32Array, W * W); L.set(new Float32Array(E.memory.buffer, l, W * W)); T.set(new Float32Array(E.memory.buffer, t, W * W)); E.hfree(t); E.hfree(l); E.hfree(o); return { L, t: T, R: dR, st };
  }
  // roadgrade.js RoadSurface's segments and their cells (roads.js roadSurface)
  segs(hs, skirt, bench, pieces) {
    const E = this.E, ns = E.surface(this.Hh, this.R, hs, skirt, bench, pieces ? 1 : 0), nC = this.out(6), g = (q, T, n) => { const a = shareable(T, n); a.set(new T(E.memory.buffer, this.out(q) >>> 0, n)); return a; };
    return { nC, seg: g(0, Float32Array, ns * 9), start: g(1, Int32Array, nC * nC + 1), ids: g(2, Int32Array, this.out(5)), cs: g(3, Uint8Array, ns), sf: g(4, Uint8Array, ns) };
  }
  // roads.js cityGround's and roadSurface's, by the two above
  ground(levelled) { const { w } = this, C = w.real?.cover; if (!w.loc.city || !C) return null; const R = w.hR, f = Math.max(1, Math.round(40 / (w.size / R))), ck = C.n / C.size, pb = w.loc.padBlend || 700;
    return this.city(f, Math.floor(R / f), (w.size / R) * f, (x, z) => { const i = Math.floor((x - C.x0) * ck), j = Math.floor((z - C.z0) * ck); return i >= 0 && j >= 0 && i < C.n && j < C.n && C.d[j * C.n + i] === 0 && levelOut(x, z) >= pb && !levelled?.(x, z); }); }
  surface() { const { w } = this, S = skirtWidth(w.hStep), B = w.detailGrid()[1] * 1.45; return surfaceOf({ half: w.half, S, cell: 32, B, ...this.segs(w.hStep, S, B, !!w.real?.structures) }, this.J, w.size); }
  end() { finish(this.E); }
}

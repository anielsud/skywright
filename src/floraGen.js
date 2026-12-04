// Flora's tree and rock placement (#404 step 5): a cell's deterministic candidate sequence, as plain functions of what
// they read, so the same code can run on the page and, later, in the stream pool. W: World-like (sampleGrid, nearRoad,
// noise, loc, net, layout (on, pavedAt), landAt, real (waterAt), waterLevel); Fl: Flora-like (forestAt, bare, extra,
// groups (dens, denseOnly, rock, vars [{ idx }]), T (base, cand), kinds (broadleaf), keep (airportGround.js KEEP_PARTS:
// the airport's fence and lights' rectangles, passed in, as that file isn't the workers' to load: it's in the network
// bake's key, netBake.js NET_CODE), cid (null, or an array each instance's candidate index is pushed to: -1 a fixed tree)). On the page they are the World and
// the Flora themselves (flora.js genCell).
import { mulberry32, smoothstep } from './noise.js';

export const CELL = 275; // 22000 / 80: cells tile the core map and the 5500 m outer tiles exactly
export const STRIDE = 6; // per instance: x, y, z, scale, variant, yaw
export const hash2 = (i, j, s) => ((Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(s, 83492791)) >>> 0);
export const GN = 12; // per-cell grid of terrain / forest samples (23 m apart) that candidates interpolate
// Far sparse cells sample a 4 x 4 grid (69 m) instead: the grid was two-thirds of a cell's cost, and the 9x fewer samples
// are what lets the far forest keep up with a fast plane on the tablet. A cell is regenerated on the fine grid when it
// goes dense, so the few far trees the coarse grid placed differently change only then, among hundreds of new ones.
// within m of one of the rectangles [x0, x1, z0, z1] (airportGround.js inAirport, the same test)
const inParts = (P, x, z, m) => { for (const [x0, x1, z0, z1] of P) if (x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m) return true; return false; };
export const GN_FAR = 4, FINE_R = 3000; // (fine grid for sparse cells nearer than FINE_R)

// coarse samples over the cell: height, forest density, canopy clumping
export function cellGrid(W, Fl, x0, z0, gn = GN) {
    const n = W.noise, M = gn + 1, h = new Float32Array(M * M), F = new Float32Array(M * M), C = new Float32Array(M * M), st = CELL / gn;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const x = x0 + i * st, z = z0 + j * st, k = j * M + i;
      h[k] = W.sampleGrid(x, z); F[k] = Fl.forestAt(x, z);
      // clumps of trees and small clearings inside the forest (30-80 m)
      C[k] = smoothstep(-0.45, 0.15, n.n2(x / 70 + 31, z / 70) + 0.5 * n.n2(x / 23, z / 23 + 17));
    }
    return { h, F, C, st, gn };
}
// the hedgerow / tree-line trees around a farm field
export function hedgerow(W, Fl, f, x0, z0, out, r) {
    if (f.pivot || W.loc.desert) return;
    const gr = Fl.kinds.broadleaf; if (!gr) return;
    const ca = Math.cos(f.ang), sa = Math.sin(f.ang), n = W.noise;
    for (const [sxx, szz, ax] of [[f.sx + 3, f.sz, 1], [f.sz + 3, f.sx, 0]]) for (const sg of [-1, 1]) {
      for (let t = -szz; t <= szz; t += 7 + r() * 4) {
        const u = ax ? sg * sxx : t, v = ax ? t : sg * sxx, x = f.x + u * ca - v * sa, z = f.z + u * sa + v * ca;
        if (x < x0 || x >= x0 + CELL || z < z0 || z >= z0 + CELL) continue;
        if (n.n2(x / 60, z / 60 + 5) < -0.15 || W.nearRoad(x, z, 8) || (W.layout?.on && W.layout.pavedAt(x, z))) continue; // gaps in the hedge
        const h = W.sampleGrid(x, z);
        out.push(x, h - 0.2, z, 0.55 + r() * 0.5, gr.vars[Math.floor(r() * gr.vars.length)].idx, r() * 6.283);
      }
    }
}
// Evaluate the cell's deterministic candidate sequence. The first T.base candidates form the sparse far layer;
  // a dense cell evaluates all T.cand, so its trees are a superset of its far trees (same positions).
// cell: { ci, cj, key, d }; returns { data, n, nBase, y0, y1 }
export function genCellData(W, Fl, cell, dense) {
    const T = Fl.T, x0 = cell.ci * CELL, z0 = cell.cj * CELL, wl = W.waterLevel;
    const r = mulberry32(hash2(cell.ci, cell.cj, W.loc.seed)), nC = dense ? T.cand : T.base;
    const out = [];
    const pad = 400, towns = W.net.towns.filter((t) => Math.abs(t.c.x - x0 - CELL / 2) < CELL / 2 + 360 * t.size + pad && Math.abs(t.c.z - z0 - CELL / 2) < CELL / 2 + 360 * t.size + pad);
    const fields = W.net.fields.filter((f) => Math.abs(f.x - x0 - CELL / 2) < CELL / 2 + f.sx + f.sz + 10 && Math.abs(f.z - z0 - CELL / 2) < CELL / 2 + f.sx + f.sz + 10);
    const roadNear = W.nearRoad(x0 + CELL / 2, z0 + CELL / 2, CELL * 0.72 + 14);
    const KP = Fl.keep, airport = KP.some(([a0, a1, b0, b1]) => x0 + CELL > a0 - 10 && x0 < a1 + 10 && z0 + CELL > b0 - 10 && z0 < b1 + 10); /* (the airport's fence and its lights' rows, airportGround.js: trees right up to it, #358) */
    const inField = (x, z, m) => fields.some((f) => { const dx = x - f.x, dz = z - f.z; if (f.pivot) return dx * dx + dz * dz < (f.sx + m) ** 2; const ca = Math.cos(f.ang), sa = Math.sin(f.ang); return Math.abs(dx * ca + dz * sa) < f.sx + m && Math.abs(-dx * sa + dz * ca) < f.sz + m; });
    // fixed trees first (they belong to the far layer too): injected ones, hedgerows
    const ex = Fl.extra.get(cell.key);
    const L = W.layout?.on ? W.layout : null; // (a baked layout chunk: nothing on its paving)
    if (ex) for (let k = 0; k < ex.length; k += 4) if (!L || !L.pavedAt(ex[k], ex[k + 1])) out.push(ex[k], W.sampleGrid(ex[k], ex[k + 1]) - 0.2, ex[k + 1], ex[k + 2], ex[k + 3], (ex[k] * 1.7 + ex[k + 1]) % 6.283);
    const rh = mulberry32(hash2(cell.ci, cell.cj, 4321));
    for (const f of fields) hedgerow(W, Fl, f, x0, z0, out, rh);
    const G = Fl.groups, dens = new Float32Array(G.length), grid = cellGrid(W, Fl, x0, z0, dense || cell.d < FINE_R ? GN : GN_FAR), gn = grid.gn, M = gn + 1;
    const e = { h: 0, s: 0, F: 0, C: 0, E: 0, wl: 0, open: 0, riv: 0 };
    const CID = Fl.cid; if (CID) while (CID.length < out.length / STRIDE) CID.push(-1); // (the fixed trees: no candidate's)
    const nFixed = out.length / STRIDE, gh = grid.h, gF = grid.F, gC = grid.C, fl = W.loc.flora, nG = G.length;
    let nBase = 0, k00 = 0, tx = 0, tz = 0;
    const bil = (A) => (A[k00] * (1 - tx) + A[k00 + 1] * tx) * (1 - tz) + (A[k00 + M] * (1 - tx) + A[k00 + M + 1] * tx) * tz; // (one closure for the cell, not one a candidate)
    for (let i = 0; i < nC; i++) {
      if (i === T.base) nBase = out.length / STRIDE;
      const fx = r(), fz = r(), u = r(), u2 = r(), u3 = r(), u4 = r(), yaw = r() * Math.PI * 2, x = x0 + fx * CELL, z = z0 + fz * CELL;
      // interpolate the coarse grid
      const gx = fx * gn, gz = fz * gn, ix = Math.min(gn - 1, gx | 0), iz = Math.min(gn - 1, gz | 0); tx = gx - ix; tz = gz - iz; k00 = iz * M + ix;
      const hg = bil(gh); if (hg < wl + 0.5) continue;
      // (the cheap rejections first: each is pure, as the density one is, so the order changes no tree)
      if (airport && inParts(KP, x, z, 5)) continue;
      if (towns.length && towns.some((t) => (t.c.x - x) ** 2 + (t.c.z - z) ** 2 < (360 * t.size) ** 2)) continue;
      if (fields.length && inField(x, z, 2)) continue;
      e.h = fl ? fl.h(hg) : hg; e.wl = hg - wl + (fl?.wl || 0); // real places: altitudes mapped onto the borrowed biome's
      const dhx = ((gh[k00 + 1] - gh[k00]) * (1 - tz) + (gh[k00 + M + 1] - gh[k00 + M]) * tz) / grid.st, dhz = ((gh[k00 + M] - gh[k00]) * (1 - tx) + (gh[k00 + M + 1] - gh[k00 + 1]) * tx) / grid.st;
      e.s = 1 - 1 / Math.sqrt(1 + dhx * dhx + dhz * dhz);
      e.F = bil(gF); e.C = bil(gC); e.E = e.F * (1 - e.F) * 4 * (0.5 + 0.5 * (1 - e.C)); e.open = 1 - e.F;
      e.riv = 1 - smoothstep(1.5, 9, e.wl);
      const sparse = i < T.base; let tot = 0;
      for (let k = 0; k < nG; k++) { const g = G[k]; dens[k] = g.denseOnly && sparse ? 0 : Math.max(0, g.dens(e)); tot += dens[k]; } // (Math.max / Math.min, not ternaries: the same answer for a NaN density)
      if (u >= Math.min(1, tot)) continue;
      if (roadNear && W.nearRoad(x, z, 11)) continue;
      const h = W.sampleGrid(x, z); if (h < wl + 0.7) continue;
      if (Fl.bare && Fl.bare(x, z)) continue;
      if (L && L.pavedAt(x, z)) continue;
      if (W.landAt && W.landAt(x, z, e.land || (e.land = [0, 0, 0, 0]))[0] > 0.3) continue; // not in rivers and lakes (world.js terrain bake)
      if (W.real?.waterAt(x, z, 16) != null) continue; // nor in real rivers above the water level (realworld.js)
      let t = u2 * tot, k = 0; while (k < G.length - 1 && (t -= dens[k]) > 0) k++;
      const gr = G[k], V = gr.vars[Math.floor(u3 * gr.vars.length)];
      if (gr.rock) {
        const sc = 1.0 + u4 * u4 * 5;
        out.push(x, h - e.s * sc * 0.6, z, sc, V.idx, yaw);
        const ns = Math.floor(u4 * 7) % 4; // a few smaller stones around the bigger ones
        for (let q = 0; q < ns; q++) {
          const a = yaw * 3 + q * 2.1, d = sc * (1.2 + ((q * 0.37 + u) % 1) * 1.4), xx = x + Math.cos(a) * d, zz = z + Math.sin(a) * d, s2 = sc * (0.25 + ((u2 + q * 0.29) % 1) * 0.3);
          out.push(xx, W.sampleGrid(xx, zz) - e.s * s2 * 0.6, zz, s2, gr.vars[(V.idx - gr.vars[0].idx + q + 1) % gr.vars.length].idx, yaw + q);
        }
      } else {
        // trees in the open and at the forest edge grow a little smaller; old giants inside the stands
        const sc = (0.68 + u4 * 0.6) * (0.8 + 0.25 * e.F);
        out.push(x, h - 0.2 - e.s * 1.5, z, sc, V.idx, yaw);
      }
      if (CID) while (CID.length < out.length / STRIDE) CID.push(i); // (its instances: a rock's stones too)
    }
    if (nC <= T.base) nBase = out.length / STRIDE;
    nBase = Math.max(nBase, nFixed);
    let y0 = Infinity, y1 = -Infinity; for (let k = 1; k < out.length; k += STRIDE) { if (out[k] < y0) y0 = out[k]; if (out[k] > y1) y1 = out[k]; }
    let ys = null; if (CID) { ys = new Float64Array(out.length / STRIDE); for (let q = 0; q < ys.length; q++) ys[q] = out[q * STRIDE + 1]; } // (with candidate ids: each instance's height before it's a float, for y0 / y1 after a filter, flora.js fwFilter)
    return { data: new Float32Array(out), n: out.length / STRIDE, nBase, y0, y1, ys };
}

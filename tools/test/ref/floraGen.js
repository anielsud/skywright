// Flora's tree and rock placement (#404 step 5): a cell's deterministic candidate sequence, as plain functions of what
// they read, so the same code can run on the page and, later, in the stream pool. W: World-like (sampleGrid, nearRoad,
// noise, loc, net, layout (on, pavedAt), landAt, real (waterAt), waterLevel); Fl: Flora-like (forestAt, sharp, bare, extra,
// groups (dens, denseOnly, rock, vars [{ idx }]), T (base, cand), kinds (broadleaf), keep (airportGround.js KEEP_PARTS:
// the airport's fence and lights' rectangles, passed in, as that file isn't the workers' to load: it's in the network
// bake's key, netBake.js NET_CODE), cid (null, or an array each instance's candidate index is pushed to: -1 a fixed tree)). On the page they are the World and
// the Flora themselves (flora.js genCell).
import { mulberry32, smoothstep } from '../../../src/noise.js';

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
// A city's park trees (Fl.sharp: the density traced from the aerial photo, parktrees.py): its first OPEN_C candidates
// (all of Low's, flora.js TIER) plant the whole park, lawns and edges included; the extra ones the higher tiers evaluate
// only fill the woods (trees where the photo is dense: WOOD, and there only in the canopy's clumps, e.C: GLADE, so the
// glades between them stay as open as Low has them) and the edges round them (bushes and saplings: EDGE). Without it
// Ultra's 2800 candidates planted 6x Low's trees everywhere and Central Park read as one forest (#574): the photo marks
// two thirds of the park dense (a lawn with big trees reads as trees), which Low's 450 leave open between the crowns.
// Inside New York City the density is the canopy's true share (the city's LiDAR land cover, landcover.py: lawns and
// clearings are 0 where they really are), told apart by its cover values (one above the photo trace's 17 levels, 254 the
// full one: LC_V): there the extra candidates fill the woods without GLADE's noise clearings. The photo trace outside
// it (New Jersey) keeps them.
export const OPEN_C = 450;
const WOOD = [0.55, 0.85], EDGE = [0.25, 0.55], GLADE = [0.5, 0.9];
const LC_V = new Uint8Array(256); for (let k = 1; k < 16; k++) LC_V[Math.floor(1.5 + k / 16 * 254) + 1] = 1; LC_V[254] = 1;
// layout/format.js KIND + 1 (-1: no layout there) -> a road's surface: tarmac, kerb, alley, a portal's lip, ballast
const ON_ROAD = Uint8Array.from({ length: 257 }, (_, k) => [2, 3, 8, 9, 10].includes(k - 1) ? 1 : 0);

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
// Evaluate the cell's deterministic candidate sequence. The first T.base candidates form the sparse far layer;
  // a dense cell evaluates all T.cand, so its trees are a superset of its far trees (same positions).
// cell: { ci, cj, key, d }; returns { data, n, nBase, y0, y1 }
export function genCellData(W, Fl, cell, dense) {
    const T = Fl.T, x0 = cell.ci * CELL, z0 = cell.cj * CELL, wl = W.waterLevel;
    const r = mulberry32(hash2(cell.ci, cell.cj, W.loc.seed)), nC = cell.only ? 0 : dense ? T.cand : T.base; // (cell.only: its fixed trees and nothing else, flora.js STREET_R)
    const out = [];
    const pad = 400, towns = W.net.towns.filter((t) => Math.abs(t.c.x - x0 - CELL / 2) < CELL / 2 + 360 * t.size + pad && Math.abs(t.c.z - z0 - CELL / 2) < CELL / 2 + 360 * t.size + pad);
    const roadNear = nC > 0 && W.nearRoad(x0 + CELL / 2, z0 + CELL / 2, CELL * 0.72 + 14);
    const KP = Fl.keep, airport = KP.some(([a0, a1, b0, b1]) => x0 + CELL > a0 - 10 && x0 < a1 + 10 && z0 + CELL > b0 - 10 && z0 < b1 + 10); /* (the airport's fence and its lights' rows, airportGround.js: trees right up to it, #358) */
    // fixed trees first: the injected ones. The first exF belong to the far layer too (all of them, unless Fl.exFar says
    // fewer: a city's street trees, a third of them far, streetTrees.js); the rest only in a dense cell, after its candidates
    const ex = Fl.extra.get(cell.key), exN = ex ? ex.length / 4 : 0, exF = ex ? Math.min(exN, Fl.exFar?.get(cell.key) ?? exN) : 0;
    const L = W.layout?.on ? W.layout : null; // (a baked layout chunk: nothing on its paving)
    // (a fixed tree stands anywhere but on a road's surface: a street tree's pit is in the pavement, streetTrees.js)
    const fixed = (k0, k1) => { for (let k = k0 * 4; k < k1 * 4; k += 4) if (!L || !ON_ROAD[L.kindAt(ex[k], ex[k + 1]) + 1]) out.push(ex[k], W.sampleGrid(ex[k], ex[k + 1]) - 0.2, ex[k + 1], ex[k + 2], ex[k + 3], (ex[k] * 1.7 + ex[k + 1]) % 6.283); };
    if (ex) fixed(0, exF);
    const G = Fl.groups, dens = new Float32Array(G.length), grid = nC ? cellGrid(W, Fl, x0, z0, dense || cell.d < FINE_R ? GN : GN_FAR) : { h: null, F: null, C: null, st: 0, gn: 0 }, gn = grid.gn, M = gn + 1;
    const e = { h: 0, s: 0, F: 0, C: 0, E: 0, wl: 0, open: 0, riv: 0 };
    const CID = Fl.cid; if (CID) while (CID.length < out.length / STRIDE) CID.push(-1); // (the fixed trees: no candidate's)
    const nFixed = out.length / STRIDE, gh = grid.h, gF = grid.F, gC = grid.C, fl = W.loc.flora, nG = G.length;
    const under = Fl.sharp && nC > OPEN_C ? G.map((g) => g.sp === 'shrub' || !!g.opts?.sapling) : null; // (OPEN_C: a bush or a sapling at the woods' edge)
    let nBase = 0, k00 = 0, tx = 0, tz = 0;
    const bil = (A) => (A[k00] * (1 - tx) + A[k00 + 1] * tx) * (1 - tz) + (A[k00 + M] * (1 - tx) + A[k00 + M + 1] * tx) * tz; // (one closure for the cell, not one a candidate)
    for (let i = 0; i < nC; i++) {
      if (i === T.base) nBase = out.length / STRIDE;
      const fx = r(), fz = r(), u = r(), u2 = r(), u3 = r(), u4 = r(), x = x0 + fx * CELL, z = z0 + fz * CELL; let yaw = r() * Math.PI * 2;
      // interpolate the coarse grid
      const gx = fx * gn, gz = fz * gn, ix = Math.min(gn - 1, gx | 0), iz = Math.min(gn - 1, gz | 0); tx = gx - ix; tz = gz - iz; k00 = iz * M + ix;
      const hg = bil(gh); if (hg < wl + 0.5) continue;
      // (the cheap rejections first: each is pure, as the density one is, so the order changes no tree)
      if (airport && inParts(KP, x, z, 5)) continue;
      if (towns.length && towns.some((t) => (t.c.x - x) ** 2 + (t.c.z - z) ** 2 < (360 * t.size) ** 2)) continue;
      e.h = fl ? fl.h(hg) : hg; e.wl = hg - wl + (fl?.wl || 0); // real places: altitudes mapped onto the borrowed biome's
      const dhx = ((gh[k00 + 1] - gh[k00]) * (1 - tz) + (gh[k00 + M + 1] - gh[k00 + M]) * tz) / grid.st, dhz = ((gh[k00 + M] - gh[k00]) * (1 - tx) + (gh[k00 + M + 1] - gh[k00 + 1]) * tx) / grid.st;
      e.s = 1 - 1 / Math.sqrt(1 + dhx * dhx + dhz * dhz);
      e.F = Fl.sharp ? Fl.forestAt(x, z) : bil(gF); /* (Fl.sharp: a city's photo-traced park trees, flora.js setForestMask) */ e.C = bil(gC); e.E = e.F * (1 - e.F) * 4 * (0.5 + 0.5 * (1 - e.C)); e.open = 1 - e.F;
      e.riv = 1 - smoothstep(1.5, 9, e.wl);
      const sparse = i < T.base; let tot = 0;
      for (let k = 0; k < nG; k++) { const g = G[k]; dens[k] = g.denseOnly && sparse ? 0 : Math.max(0, g.dens(e)); tot += dens[k]; } // (Math.max / Math.min, not ternaries: the same answer for a NaN density)
      if (under && i >= OPEN_C) { // (a city's extra candidates: woods and their edges only)
        const wT = smoothstep(WOOD[0], WOOD[1], e.F) * (LC_V[Math.round(e.F * 254) + 1] ? 1 : smoothstep(GLADE[0], GLADE[1], e.C)), wE = smoothstep(EDGE[0], EDGE[1], e.F); tot = 0;
        for (let k = 0; k < nG; k++) { dens[k] *= under[k] ? wE : wT; tot += dens[k]; }
      }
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
        if (gr.align) { // (a hedge: along the forest's edge, across its gradient; the model's length is its x)
          const f0 = Fl.forestAt(x, z), gx = Fl.forestAt(x + 7, z) - f0, gz = Fl.forestAt(x, z + 7) - f0;
          if (gx * gx + gz * gz > 1e-6) yaw = Math.atan2(-gx, -gz);
        }
        // trees in the open and at the forest edge grow a little smaller; the tallest inside the stands (0.78-1.18 of the
        // model there, 0.67-1.01 in the open: the ages give the rest of the spread; was 0.54-1.34, #600)
        const sc = (0.78 + u4 * 0.4) * (0.86 + 0.14 * e.F);
        out.push(x, h - 0.2 - e.s * 1.5, z, sc, V.idx, yaw);
      }
      if (CID) while (CID.length < out.length / STRIDE) CID.push(i); // (its instances: a rock's stones too)
    }
    if (nC <= T.base) nBase = out.length / STRIDE;
    nBase = Math.max(nBase, nFixed);
    let nRest = 0; if (dense && exF < exN) { const b = out.length; fixed(exF, exN); nRest = (out.length - b) / STRIDE; if (CID) while (CID.length < out.length / STRIDE) CID.push(-2); } // (the near-only fixed trees, last: -2, flora.js fwFilter; nRest of them)
    let y0 = Infinity, y1 = -Infinity; for (let k = 1; k < out.length; k += STRIDE) { if (out[k] < y0) y0 = out[k]; if (out[k] > y1) y1 = out[k]; }
    let ys = null; if (CID) { ys = new Float64Array(out.length / STRIDE); for (let q = 0; q < ys.length; q++) ys[q] = out[q * STRIDE + 1]; } // (with candidate ids: each instance's height before it's a float, for y0 / y1 after a filter, flora.js fwFilter)
    return { data: new Float32Array(out), n: out.length / STRIDE, nBase, nRest, y0, y1, ys };
}

// ---- grass: one 16 m cell's tufts (flora.js GroundCover.gen; floraWork.js 'tufts' the same code). W: World-like
// (sampleGrid, nearRoad, noise, waterLevel); o: { cc (its corners' ground colours, 12 numbers: (x0, z0), (x1, z0),
// (x0, z1), (x1, z1)), F (the forest at its middle), per, desert, straw ([r, g, b]), snowline, and the page's own tests
// (null in a worker, applied by the page afterwards: each is a pure rejection after the candidate's draws): water (real
// rivers), bare (Flora's mask), runway (near the airport); xz: each instance's (x, z) as numbers too, for those) }.
// The colours and matrices as three.js's Color (copy, lerp, multiplyScalar, set) and Matrix4.compose of a Quaternion
// .setFromAxisAngle make them, operation for operation (a zero times a negative sine is -0 there too): the same bytes.
export function grassCell(W, ci, cj, o) {
  const CS = 16, x0 = ci * CS, z0 = cj * CS, wl = W.waterLevel, r = mulberry32(hash2(ci, cj, 977)), nz = W.noise;
  const desert = o.desert, n = Math.round(CS * CS * o.per * (desert ? 0.5 : 1)), cc = o.cc, F = o.F, st = o.straw;
  const roadNear = W.nearRoad(x0 + CS / 2, z0 + CS / 2, CS * 0.72 + 6), apt = Math.abs(x0 - 140) < 800 && Math.abs(z0) < 1500;
  const g = [], gc = [], e = [], ec = [], fe = [], fc = [], XZ = o.xz ? { g: [], e: [], f: [] } : null, te = new Array(16);
  for (let i = 0; i < n; i++) {
    const fx = r(), fz = r(), u = r(), u2 = r(), x = x0 + fx * CS, z = z0 + fz * CS;
    // clumping: dense patches and thin bits
    const cl = nz.n2(x / 7.3 + 3, z / 7.3) * 0.6 + nz.n2(x / 2.1, z / 2.1) * 0.4;
    if (u < smoothstep(0.1, -0.6, cl) * 0.6) continue;
    const h = W.sampleGrid(x, z); if (h < wl + 0.6) continue;
    if (o.water && o.water(x, z)) continue; // real rivers (realworld.js)
    if (h > o.snowline + 40) continue;
    const s = 1 - 3 / Math.hypot(W.sampleGrid(x + 3, z) - h, 3, W.sampleGrid(x, z + 3) - h); if (s > 0.42) continue;
    if (roadNear && W.nearRoad(x, z, 4)) continue;
    if (o.bare && o.bare(x, z)) continue;
    if (apt && o.runway && o.runway(x, z)) continue;
    // c.copy(cc0).lerp(cc1, fx).lerp(t.copy(cc2).lerp(cc3, fx), fz).multiplyScalar(0.95 + u * 0.35); c.lerp(straw, a)
    let cr = cc[0], cg = cc[1], cb = cc[2];
    cr += (cc[3] - cr) * fx; cg += (cc[4] - cg) * fx; cb += (cc[5] - cb) * fx;
    let tr = cc[6], tg = cc[7], tb = cc[8];
    tr += (cc[9] - tr) * fx; tg += (cc[10] - tg) * fx; tb += (cc[11] - tb) * fx;
    cr += (tr - cr) * fz; cg += (tg - cg) * fz; cb += (tb - cb) * fz;
    const ms = 0.95 + u * 0.35; cr *= ms; cg *= ms; cb *= ms;
    const sa = desert ? 0.55 : 0.12 + 0.3 * smoothstep(0.1, 0.6, cl) * u2;
    cr += (st[0] - cr) * sa; cg += (st[1] - cg) * sa; cb += (st[2] - cb) * sa;
    const isFern = !desert && F > 0.45 && u2 < 0.12 + 0.25 * F;
    const isExtra = !isFern && (desert ? u2 < 0.3 : (u2 < 0.05 + 0.12 * smoothstep(0.35, 0.7, nz.n2(x / 40, z / 40 + 9))) && F < 0.5);
    if (isExtra && !desert) { cr += (1 - cr) * 0.55; cg += (1 - cg) * 0.55; cb += (1 - cb) * 0.55; }
    if (isFern) { const k2 = 0.7 + u * 0.35; cr = 0.85; cg = 0.9; cb = 0.75; cr *= k2; cg *= k2; cb *= k2; }
    // m.compose(p.set(x, h - 0.05, z), q.setFromAxisAngle((0, 1, 0), u2 * 40), sc.set(k, k * (0.7 + fx * 0.6), k))
    const k = (isFern ? 0.8 : 0.6) + u * 0.8, ha = (u2 * 40) / 2, sn = Math.sin(ha);
    const qx = 0 * sn, qy = 1 * sn, qz = 0 * sn, qw = Math.cos(ha), sx = k, sy = k * (0.7 + fx * 0.6), sz = k;
    const l = qx + qx, c2 = qy + qy, h2 = qz + qz, xx = qx * l, xy = qx * c2, xz = qx * h2, yy = qy * c2, yz = qy * h2, zz = qz * h2, wx = qw * l, wy = qw * c2, wz = qw * h2;
    te[0] = (1 - (yy + zz)) * sx; te[1] = (xy + wz) * sx; te[2] = (xz - wy) * sx; te[3] = 0;
    te[4] = (xy - wz) * sy; te[5] = (1 - (xx + zz)) * sy; te[6] = (yz + wx) * sy; te[7] = 0;
    te[8] = (xz + wy) * sz; te[9] = (yz - wx) * sz; te[10] = (1 - (xx + yy)) * sz; te[11] = 0;
    te[12] = x; te[13] = h - 0.05; te[14] = z; te[15] = 1;
    const [M, C, X] = isFern ? [fe, fc, XZ?.f] : isExtra ? [e, ec, XZ?.e] : [g, gc, XZ?.g];
    for (let q = 0; q < 16; q++) M.push(te[q]);
    C.push(cr, cg, cb); if (X) X.push(x, z);
  }
  const out = { g: new Float32Array(g), gc: new Float32Array(gc), e: new Float32Array(e), ec: new Float32Array(ec), f: new Float32Array(fe), fc: new Float32Array(fc) };
  if (XZ) out.xz = { g: Float64Array.from(XZ.g), e: Float64Array.from(XZ.e), f: Float64Array.from(XZ.f) };
  return out;
}

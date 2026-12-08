// Joining a chunk's baked layout (format.js) into one surface with the natural ground around it: its outlines' points
// (worked out from its network, outline.js), the chunk's edge points (every EDGE_STEP m), the hi grid's points off the paved regions and, where the roads
// reshape the ground (a city's lots, banks), more points on a lattice; every height from rules.js; a constrained
// Delaunay triangulation with the outlines fixed; each triangle's kind from the region its middle is in. Pure (no
// three.js, no World): the game runs it in a worker (worker.js), the bake and the tests call it directly.
//
// level 'fine': all of it. level 'coarse': the chunk's edge points (the same: neighbours always meet; stored by the bake,
// format.js eg, so no outlines are worked out), inside one point per COARSE_CELL (the roads' stations), every other grid
// point; only the chunk's edge fixed; every triangle ground (far away, the imagery's roads).
import Delaunator from '../../vendor/layout/delaunator.js';
import Constrainautor from '../../vendor/layout/constrainautor.mjs';
import { KIND } from './format.js';
import { makeRules, latticeGround, streetOverBed, KERB, KERB_W, PAVE_RAMP, PORTAL_CLEAR, painted, zebra, portalUV, portalTopAt, PORTAL_T, PORTAL_FOOT, SILL, TUBE_H, FLUSH } from './rules.js';
import { chunkOutlines, gores } from './outline.js';
import { wallsOf, WALL_EPS, SEG_N } from './walls.js';
const WALL_CLOSE = 0.1, FINE_MIN = 0.25, FLAT_IN = 1, FLAT_STEP = 3, FLAT_TOL = 0.1, FLAT_CLEAR = 0.7; // (FLAT_*: a shared pavement's points by its kerbs, #603 step 3b, below)
 // (FINE_MIN: m, a fine point's residual for it to be a point of the mesh) // (m past a wall's end: the point its step closes on)

const LAP = 0.03, LX_STEP = 1.5, EDGE_FID = 4, EDGE_TOL = 0.15, RAIL_STEP = 6, NONE = new Set(), KERB_GRADE = 0.3, EDGE_STEP = 4, COARSE_CELL = 8, CITY_IN = 10, BANK_STEP = 4, BANK_MIN = 0.03, CLEAR = 0.75, MOUTH_D = 6, FID_STEP = 4, FID_TOL = 0.1;
// a chunk whose outlines have OUT_MIN points or more (the densest ~5% of New York's) has them stored by the bake (format.js
// op): working them out takes 60+ ms there
export const OUT_MIN = 1650;
export const ZEBRA_IN = 0.5, ZEBRA_OUT = 3.5; // (a crossing's band, m past a junction's circle: runtime.js roadMat paints it)
export const GORE = 256; // (a markings line's lane bits: a gore's wedge, #603 step 3b)
export const MARK_K = 4, MARK_S = 8, MARK = MARK_K * MARK_S + MARK_K * 2; // (a carriageway corner's markings coordinates, rib.mark: below)
const PAVED = [KIND.lip, KIND.tarmac, KIND.kerb, KIND.ballast, KIND.pave, KIND.alley, KIND.pavers, KIND.gravel, KIND.verge]; // (the order a point is classed in)
const RIBBON = new Set([KIND.tarmac, KIND.kerb, KIND.pave]); // (drawn with a street's coordinates: markings, the pavement's slabs)

// the hi grid's points a chunk's ground uses (and one more round it, for the bilinear ground): lat
export const latticeOf = (L, grid) => { const m = Math.ceil(LAT_PAD / grid.sp) + 1, i0 = Math.floor((L.x0 - grid.x0) / grid.sp) - m, j0 = Math.floor((L.z0 - grid.z0) / grid.sp) - m, n = Math.ceil(L.size / grid.sp) + 2 * m + 1; return { i0, j0, ni: n, nj: n }; };
export { EDGE_STEP };
const COARSE_STEEP = 1.19; // (tan 50 deg: a lattice point the coarse level keeps whatever its parity, where the hi grid's slope there is steeper)
const steepAt = (G, ni, k, sp) => Math.hypot(G[k + 1] - G[k - 1], G[k + ni] - G[k - ni]) > 2 * sp * COARSE_STEEP;
const LAT_PAD = 56; // (m past the chunk: the rules read the ground at a road's nearest point (the banks' slope), up to rules.js PAD away; both chunks beside an edge must read the same)

// L: a decoded chunk; grid: { x0, z0, sp } the hi grid; G: its heights at latticeOf(L, grid)'s points (ni * nj)
// edgeH: { w, e, s, n } (any of them): on that side of the chunk the layout's outer edge meets today's terrain (#294's
// edge rule: the finer side adapts to the coarser side's edge points): that terrain's heights at the side's EDGE_STEP points,
// from its low corner (x0 or z0) on, which the side's ground points take (drawn and physics), so the two meet; c: the
// four corners' (null: a corner every chunk about is the layout's)
export function meshChunk(L, grid, G, level = 'fine', edgeH = null, opt = {}) {
  const t0 = performance.now(), fine = level === 'fine', lat = latticeOf(L, grid), g = latticeGround(grid, lat, G), R = makeRules(L.net, g, !!L.city, grid.wl ?? -Infinity, [L.x0 - 30, L.z0 - 30, L.x0 + L.size + 30, L.z0 + L.size + 30]);
  // (a height y at (x, z) off a lip's rim: outside what covers the rim there (layout-off.mjs's check); measured roads only)
  const rimOut = L.net.warp && fine && R.portals.length ? (x, z, y) => { for (const p of R.portals) { const [u, w] = portalUV(p, x, z); if (u < -0.05 || u > PORTAL_T / 2 + 0.05 || Math.abs(w) > p.W + 0.05) continue;
    const d = y - p.y, mouth = Math.abs(w) <= p.hwT + 0.01, tw = portalTopAt(p, w), lo = !mouth ? -PORTAL_FOOT : u < PORTAL_T / 4 ? -SILL : TUBE_H; if (mouth && d >= -SILL - 0.01 && d <= FLUSH + 0.01) continue; if (d < lo - 0.005 || d > tw + 0.005) return true; } return false; } : null;
  const X0 = Math.round(L.x0 * 100), Z0 = Math.round(L.z0 * 100), S = Math.round(L.size * 100);
  // ---- the points (centimetres while they're gathered)
  const B = fine && opt.pts ? opt.pts : null; // (the bake's points (meshPack.js, #475): everything to the heights given, not worked out)
  const PX = B ? B.PX : [], PZ = B ? B.PZ : [], key = new Map(), kinds = B ? B.kinds : [];
  const add = (X, Z) => { X += 0; Z += 0; /* (-0 as 0: Math.round(-0.3) is -0, and the bake stores points as integers, #475) */ const k = X * 1e7 + Z; let i = key.get(k); if (i == null) { i = PX.length; key.set(k, i); PX.push(X); PZ.push(Z); kinds.push(0); } return i; };
  const pre = !fine && L.edge; // (coarse, with the bake's edge points (format.js eg): no outlines)
  const O = B ? null : pre ? edgeOnly(L.edge) : L.outline || chunkOutlines(L.net, L.areas, L, fine ? R.seams(L.x0 - 30, L.z0 - 30, L.x0 + L.size + 30, L.z0 + L.size + 30) : []), ol = O ? O.P.map(([x, z]) => add(x, z)) : null, tOut = performance.now() - t0; // (the outlines: from the network, outline.js)
  const E = B ? B.E : []; if (!B) for (const [a0, b0, k] of O.E) { const a = ol[a0], b = ol[b0]; E.push([a, b, k]); kinds[a] |= 1 << k; kinds[b] |= 1 << k; }
  if (!B) for (const [i, m] of O.edgeBits) kinds[ol[i]] = m; // (a point on the chunk's edge: its regions as the chunk beside sees them too (outline.js))
  // (fine: each outline edge through a level crossing's circle, and LX_STEP m past it, split every LX_STEP m: inside, the
  // crossing's steep plane; outside, each way's own profile. A long edge across the circle's edge leaves only long thin
  // triangles there (its other points metres away), each tilted its own way: a step at their creases)
  if (fine && !B) for (const J of L.net.junctions) { if (!J.lx) continue; const cx = J.x * 100, cz = J.z * 100, R0 = (J.r + LX_STEP) * 100, st = LX_STEP * 100;
    for (let e = E.length - 1; e >= 0; e--) { const [a0, b0, k] = E[e], sw = PX[a0] > PX[b0] || (PX[a0] === PX[b0] && PZ[a0] > PZ[b0]), a = sw ? b0 : a0, b = sw ? a0 : b0; /* (from its lower end: an edge two regions share is split at the same points from both) */ if ((PX[a] === PX[b] && (PX[a] === X0 || PX[a] === X0 + S)) || (PZ[a] === PZ[b] && (PZ[a] === Z0 || PZ[a] === Z0 + S))) continue; // (not along the chunk's edge: the chunk beside has it whole)
      const dx = PX[b] - PX[a], dz = PZ[b] - PZ[a], l = Math.hypot(dx, dz); if (l < 2 * st) continue; const fx = PX[a] - cx, fz = PZ[a] - cz, A = l * l, B = 2 * (fx * dx + fz * dz), Cq = fx * fx + fz * fz - R0 * R0, D = B * B - 4 * A * Cq; if (D <= 0) continue;
      const t0 = Math.max(0, (-B - Math.sqrt(D)) / (2 * A)), t1 = Math.min(1, (-B + Math.sqrt(D)) / (2 * A)); if (t1 <= t0) continue; const ins = [];
      for (let u = Math.ceil(t0 * l / st) * st; u < t1 * l; u += st) { if (u < 10 || u > l - 10) continue; const m = add(Math.round(PX[a] + dx * u / l), Math.round(PZ[a] + dz * u / l)); if (m === a || m === b || ins.includes(m)) continue; kinds[m] |= 1 << k; ins.push(m); }
      if (!ins.length) continue; const chain = sw ? [b, ...ins.reverse(), a] : [a, ...ins, b], rep = []; for (let q = 0; q + 1 < chain.length; q++) rep.push([chain[q], chain[q + 1], k]); E.splice(e, 1, ...rep); } }
  // (fine: each outline edge longer than 2 EDGE_FID m given points where the surface along it bends (its height by the rules,
  // every EDGE_FID m, simplified to within EDGE_TOL: Douglas-Peucker on along, height). An edge's points are its only ones
  // (the hi grid's and the carriageway's own keep clear of it): a long one leaves long thin triangles beside it (a verge, a
  // bank's foot along a road on a grade), each tilted by points tens of metres away: walls and steps across the road's edge.
  // Once per edge, its regions' kinds together (the mesh's order picks its height): an edge two regions share split alike)
  if (fine && !B) { const sob = streetOverBed(L.net).has, hOf = (x, z, K) => { const kind = K & (1 << KIND.tarmac) && !(K & (1 << KIND.ballast) && !sob(x, z)) ? KIND.tarmac : K & (1 << KIND.ballast) ? KIND.ballast : K & ((1 << KIND.kerb) | (1 << KIND.pave)) ? KIND.pave : PAVED.find((q) => q !== KIND.lip && K & (1 << q)) ?? null; return kind == null ? R.ground(x, z) : R.drawn(x, z, kind); };
    const byKey = new Map(); E.forEach(([a, b, k], e) => { const sw = PX[a] > PX[b] || (PX[a] === PX[b] && PZ[a] > PZ[b]), lo = sw ? b : a, hi = sw ? a : b, kk = lo * 1e7 + hi; let o = byKey.get(kk); if (!o) byKey.set(kk, (o = { lo, hi, K: 0, es: [] })); o.K |= 1 << k; o.es.push(e); });
    const rep = new Map(), st = EDGE_FID * 100;
    for (const { lo, hi, K, es } of byKey.values()) { if ((PX[lo] === PX[hi] && (PX[lo] === X0 || PX[lo] === X0 + S)) || (PZ[lo] === PZ[hi] && (PZ[lo] === Z0 || PZ[lo] === Z0 + S))) continue; const dx = PX[hi] - PX[lo], dz = PZ[hi] - PZ[lo], l = Math.hypot(dx, dz); if (l < 2 * st) continue;
      const n = Math.ceil(l / st), Q = []; for (let q = 0; q <= n; q++) { const X = PX[lo] + dx * q / n, Z = PZ[lo] + dz * q / n; Q.push([l * q / n, hOf(X / 100, Z / 100, K), X, Z]); }
      const keep = new Uint8Array(Q.length), stk = [[0, Q.length - 1]]; while (stk.length) { const [i, j] = stk.pop(); let bi = -1, bd = EDGE_TOL; for (let q = i + 1; q < j; q++) { const d = Math.abs(Q[q][1] - Q[i][1] - (Q[j][1] - Q[i][1]) * (Q[q][0] - Q[i][0]) / (Q[j][0] - Q[i][0])); if (d > bd) { bd = d; bi = q; } } if (bi >= 0) { keep[bi] = 1; stk.push([i, bi], [bi, j]); } }
      const ins = []; for (let q = 1; q < Q.length - 1; q++) if (keep[q]) { const MX = Math.round(Q[q][2]), MZ = Math.round(Q[q][3]); if (key.has(MX * 1e7 + MZ)) continue; const m = add(MX, MZ); kinds[m] |= K; ins.push(m); }
      if (ins.length) for (const e of es) rep.set(e, ins); }
    if (rep.size) { const E2 = []; E.forEach(([a, b, k], e) => { const ins = rep.get(e); if (!ins) { E2.push([a, b, k]); return; } const ch = PX[a] > PX[b] || (PX[a] === PX[b] && PZ[a] > PZ[b]) ? [a, ...[...ins].reverse(), b] : [a, ...ins, b]; for (let q = 0; q + 1 < ch.length; q++) E2.push([ch[q], ch[q + 1], k]); }); E.length = 0; E.push(...E2); } }
  if (!B) for (let s = 0; s <= S; s += EDGE_STEP * 100) { add(X0 + s, Z0); add(X0 + s, Z0 + S); add(X0, Z0 + s); add(X0 + S, Z0 + s); }
  // which paved region a point is in (cm), first in PAVED's order; ground otherwise
  const RW = 200, rows = new Map(), nE0 = B ? B.nE0 : E.length; for (const [a, b, k] of B ? E.slice(0, nE0) : E) { /* (B: the edges there were here, before the kerbs') */ const az = PZ[a], bz = PZ[b]; if (az === bz) continue; for (let r = Math.floor(Math.min(az, bz) / RW); r <= Math.floor(Math.max(az, bz) / RW); r++) (rows.get(r) || rows.set(r, []).get(r)).push(a, b, k); }
  const classify = (x, z) => { const L2 = rows.get(Math.floor(z / RW)); if (!L2) return KIND.ground; let inside = 0; for (let q = 0; q < L2.length; q += 3) { const a = L2[q], b = L2[q + 1], az = PZ[a], bz = PZ[b]; if ((az > z) !== (bz > z) && x < PX[a] + (PX[b] - PX[a]) * (z - az) / (bz - az)) inside ^= 1 << L2[q + 2]; } for (const k of PAVED) if (inside & (1 << k)) return k; return KIND.ground; };
  const inside = (X, Z, m) => X > X0 + m && Z > Z0 + m && X < X0 + S - m && Z < Z0 + S - m;
  // the kerb (fine): a KERB_W strip on the pavement's side of every tarmac edge a pavement shares (listed for both), its
  // top a line of points offset from the tarmac's (mitred at corners), fixed; its triangles the kerb's (kerbSet)
  const kerbSet = B ? B.kerbSet : new Set(), kerbFrom = B ? B.kerbFrom : new Map(); // (kerbFrom: a kerb's top point -> its gutter's)
  if (fine && !B) {
    const kinds2 = new Map(); for (const [a, b, k] of E) { const kk = Math.min(a, b) * 1e7 + Math.max(a, b); (kinds2.get(kk) || kinds2.set(kk, [a, b, 0]).get(kk))[2] |= 1 << k; }
    const KE = [...kinds2.values()].filter(([, , m]) => (m & (1 << KIND.tarmac)) && (m & (1 << KIND.pave))), nrmOf = new Map(), deg = new Map();
    for (const e of KE) { const [a, b] = e, dx = PX[b] - PX[a], dz = PZ[b] - PZ[a], l = Math.hypot(dx, dz) || 1; let nx = -dz / l, nz = dx / l; const mx = (PX[a] + PX[b]) / 2, mz = (PZ[a] + PZ[b]) / 2;
      if (classify(mx + nx * 3, mz + nz * 3) !== KIND.pave) { nx = -nx; nz = -nz; } e.push(nx, nz); // (towards the pavement)
      for (const v of [a, b]) { const q = nrmOf.get(v) || [0, 0, []]; q[0] += nx; q[1] += nz; q[2].push([nx, nz]); nrmOf.set(v, q); deg.set(v, (deg.get(v) || 0) + 1); } }
    const top = new Map(), W = KERB_W * 100, near = new Map(), nk = (x, z) => Math.floor(x / 400) * 1e6 + Math.floor(z / 400);
    for (let i = 0; i < PX.length; i++) { const k = nk(PX[i], PZ[i]); (near.get(k) || near.set(k, []).get(k)).push(i); }
    const egs = new Map(); for (const [a, b] of E) for (let i = Math.floor(Math.min(PX[a], PX[b]) / 400); i <= Math.floor(Math.max(PX[a], PX[b]) / 400); i++) for (let j = Math.floor(Math.min(PZ[a], PZ[b]) / 400); j <= Math.floor(Math.max(PZ[a], PZ[b]) / 400); j++) { const k = i * 1e6 + j; (egs.get(k) || egs.set(k, []).get(k)).push(a, b); }
    const o3 = (ax, az, bx, bz, cx, cz) => Math.sign((bx - ax) * (cz - az) - (bz - az) * (cx - ax));
    const crosses = (ax, az, bx, bz, skip) => { for (let i = Math.floor(Math.min(ax, bx) / 400); i <= Math.floor(Math.max(ax, bx) / 400); i++) for (let j = Math.floor(Math.min(az, bz) / 400); j <= Math.floor(Math.max(az, bz) / 400); j++) { const el = egs.get(i * 1e6 + j); if (!el) continue;
      for (let q = 0; q < el.length; q += 2) { const c = el[q], d = el[q + 1]; if (skip.has(c) || skip.has(d)) continue; if (o3(ax, az, bx, bz, PX[c], PZ[c]) * o3(ax, az, bx, bz, PX[d], PZ[d]) <= 0 && o3(PX[c], PZ[c], PX[d], PZ[d], ax, az) * o3(PX[c], PZ[c], PX[d], PZ[d], bx, bz) <= 0) return true; } } return false; };
    const cand = new Map(); // (each vertex's kerb-top point, if it lies clear inside the pavement, and a kerb's width or more in from the chunk's edge: nearer, its strip makes slivers against the edge)
    for (const [v, [sx, sz, ns]] of nrmOf) { const l = Math.hypot(sx, sz) || 1, dx = sx / l, dz = sz / l, c = Math.min(...ns.map(([nx, nz]) => nx * dx + nz * dz)); if (c < 0.35) continue; const d = W / c, x = Math.round(PX[v] + dx * d), z = Math.round(PZ[v] + dz * d);
      if (!inside(x, z, W) || classify(x, z) !== KIND.pave) continue; let ok = true; for (let i = Math.floor(x / 400) - 1; i <= Math.floor(x / 400) + 1 && ok; i++) for (let j = Math.floor(z / 400) - 1; j <= Math.floor(z / 400) + 1 && ok; j++) for (const p of near.get(i * 1e6 + j) || []) if (p !== v && Math.hypot(PX[p] - x, PZ[p] - z) < 3) { ok = false; break; }
      if (ok && !crosses(PX[v], PZ[v], x, z, new Set([v]))) cand.set(v, [x, z]); }
    const gut = (v) => R.base(PX[v] / 100, PZ[v] / 100, KIND.tarmac), steep = (a, b) => Math.abs(gut(a) - gut(b)) > KERB_GRADE * Math.hypot(PX[a] - PX[b], PZ[a] - PZ[b]) / 100; // (no kerb along a gutter steeper than any street: where two carriageways at different heights nearly meet, a wall's place)
    const kept = [], keptSegs = [], keptCross = (ax, az, bx, bz) => keptSegs.some(([cx, cz, dx, dz]) => o3(ax, az, bx, bz, cx, cz) * o3(ax, az, bx, bz, dx, dz) < 0 && o3(cx, cz, dx, dz, ax, az) * o3(cx, cz, dx, dz, bx, bz) < 0);
    for (const e of KE) { const [a, b] = e; if (!cand.has(a) || !cand.has(b)) continue; const [ax, az] = cand.get(a), [bx, bz] = cand.get(b); if (steep(a, b) || crosses(ax, az, bx, bz, NONE) || keptCross(ax, az, bx, bz)) continue; kept.push(e); keptSegs.push([ax, az, bx, bz]); }
    const deg2 = new Map(); for (const [a, b] of kept) for (const v of [a, b]) deg2.set(v, (deg2.get(v) || 0) + 1);
    for (const [v] of deg2) { const [x, z] = cand.get(v), o = add(x, z); kinds[o] |= 1 << KIND.pave; top.set(v, o); kerbFrom.set(o, v); kerbSet.add(v); kerbSet.add(o); }
    for (const [a, b] of kept) E.push([top.get(a), top.get(b), KIND.kerb]);
    for (const [v, n] of deg2) if (n === 1) E.push([v, top.get(v), KIND.kerb]); // (the strip's ends closed)
  }
  // near an outline (cm): its edges and points
  const C = 400, eg = new Map(), pg = new Map(), cell = (x, z) => Math.floor(x / C) * 1e6 + Math.floor(z / C);
  for (const [a, b] of E) for (let i = Math.floor(Math.min(PX[a], PX[b]) / C); i <= Math.floor(Math.max(PX[a], PX[b]) / C); i++) for (let j = Math.floor(Math.min(PZ[a], PZ[b]) / C); j <= Math.floor(Math.max(PZ[a], PZ[b]) / C); j++) { const k = i * 1e6 + j; (eg.get(k) || eg.set(k, []).get(k)).push(a, b); }
  const putP = (i) => { const k = cell(PX[i], PZ[i]); (pg.get(k) || pg.set(k, []).get(k)).push(i); }; for (let i = 0; i < PX.length; i++) putP(i);
  const segD = (x, z, a, b) => { const dx = PX[b] - PX[a], dz = PZ[b] - PZ[a], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - PX[a]) * dx + (z - PZ[a]) * dz) / L2)); return Math.hypot(x - PX[a] - dx * t, z - PZ[a] - dz * t); };
  const clear = (x, z, d) => { for (let i = Math.floor((x - d) / C); i <= Math.floor((x + d) / C); i++) for (let j = Math.floor((z - d) / C); j <= Math.floor((z + d) / C); j++) { const k = i * 1e6 + j, el = eg.get(k), pl = pg.get(k);
    if (el) for (let q = 0; q < el.length; q += 2) if (segD(x, z, el[q], el[q + 1]) < d) return false; if (pl) for (const p of pl) if (Math.hypot(PX[p] - x, PZ[p] - z) < d) return false; } return true; };
  const tarmacD = (x, z, max) => { let best = max; for (let i = Math.floor((x - max) / C); i <= Math.floor((x + max) / C); i++) for (let j = Math.floor((z - max) / C); j <= Math.floor((z + max) / C); j++) { const el = eg.get(i * 1e6 + j); if (!el) continue; for (let q = 0; q < el.length; q += 2) if ((kinds[el[q]] & (1 << KIND.tarmac)) && (kinds[el[q + 1]] & (1 << KIND.tarmac))) best = Math.min(best, segD(x, z, el[q], el[q + 1])); } return best; };
    let keep = null; const bis = B ? B.bis : []; // (fid: a line's profile along a street, simplified (Douglas-Peucker on along, height): a point at each one kept (above))
  const fid = (P) => { if (P.length < 3) return; const keepP = new Uint8Array(P.length), st = [[0, P.length - 1]]; while (st.length) { const [i, j] = st.pop(); let bi = -1, bd = FID_TOL; for (let k = i + 1; k < j; k++) { const f = (P[k][0] - P[i][0]) / (P[j][0] - P[i][0] || 1), d = Math.abs(P[k][1] - (P[i][1] + (P[j][1] - P[i][1]) * f)); if (d > bd) { bd = d; bi = k; } } if (bi >= 0) { keepP[bi] = 1; st.push([i, bi], [bi, j]); } }
    P.forEach(([, , X, Z], k) => { if (keepP[k] && clear(X, Z, 25)) putP(add(X, Z)); }); };
  let walls = null, wallMs = 0;
  if (fine) { if (B) walls = { seg: B.walls }; else {
    // the retaining walls (walls.js): a point just either side of each one's step (at a road's edge, just outside it), so
    // the surface steps over a sliver inside the wall, not across a triangle metres wide that would show beside it
    // (from the walls built (every one reaching the chunk, its neighbours' too), not the stations: a station no wall was built
    // from drew its step sharp with nothing over it; and at each wall's end a point just past it on its line, so the step
    // closes there, not across the next triangle's metres past the wall's end, #358 -11,9)
    const tw = performance.now(), WA = wallsOf(L, R, g, true), Sg = WA.seg, ends = new Map(), sgIn = [], putW = (x, z) => { const X = Math.round(x * 100), Z = Math.round(z * 100); if (inside(X, Z, 10) && classify(X, Z) === KIND.ground && clear(X, Z, 3)) putP(add(X, Z)); };
    for (let q = 0; q < WA.n; q++) { const o = q * SEG_N, ax = Sg[o], az = Sg[o + 1], bx = Sg[o + 2], bz = Sg[o + 3], nx = Sg[o + 4], nz = Sg[o + 5], l = Math.hypot(bx - ax, bz - az) || 1;
      for (const [px, pz, sg] of [[ax, az, -1], [bx, bz, 1]]) { for (const e of Sg[o + 12] ? [WALL_EPS] : [-WALL_EPS, WALL_EPS]) putW(px + nx * e, pz + nz * e); const k = Math.round(px * 100) + ',' + Math.round(pz * 100), c = ends.get(k); if (c) c.n++; else ends.set(k, { n: 1, x: px, z: pz, ux: (sg * (bx - ax)) / l, uz: (sg * (bz - az)) / l }); }
      const mx = (ax + bx) / 2, mz = (az + bz) / 2; if (mx >= L.x0 && mz >= L.z0 && mx < L.x0 + L.size && mz < L.z0 + L.size) for (let i = 0; i < SEG_N; i++) sgIn.push(Sg[o + i]); }
    for (const c of ends.values()) if (c.n === 1) putW(c.x + c.ux * WALL_CLOSE, c.z + c.uz * WALL_CLOSE);
    /* (an approach's wall: rows of points beyond it every 2 m, so the ground slopes away from its top, not in long slivers to the lattice, #358) */
    { let wq = 0; for (const w of WA.st) if (w.ap && !w.tall && wq++ % 4 === 0) for (const o of [1.5, 4, 8]) putW(w.x + w.nx * o, w.z + w.nz * o); }
    walls = { seg: Float32Array.from(sgIn) };
    wallMs = performance.now() - tw;
    // the hi grid's points off the paved regions, clear of the outlines
    for (let j = 1; j < lat.nj - 1; j++) for (let i = 1; i < lat.ni - 1; i++) { const X = Math.round((grid.x0 + (lat.i0 + i) * grid.sp) * 100), Z = Math.round((grid.z0 + (lat.j0 + j) * grid.sp) * 100);
      if (inside(X, Z, 50) && classify(X, Z) === KIND.ground && clear(X, Z, CLEAR * 100)) putP(add(X, Z)); }
    // the measured ground's fine points (#603: rules.js groundGrid f) where its residual is over FINE_MIN (the hi grid
    // misses it there), off the paved regions: the ground follows them there, and only there
    if (grid.f) { const f = grid.f, nf = (lat.ni - 1) * f + 1, mf = (lat.nj - 1) * f + 1, o = lat.ni * lat.nj, fsp = grid.sp / f;
      for (let J = f; J < mf - f; J++) for (let I = f; I < nf - f; I++) { if (I % f === 0 && J % f === 0) continue; const q = o + J * nf + I; if (!(Math.abs(G[q]) > FINE_MIN)) continue;
        const X = Math.round((grid.x0 + (lat.i0 * f + I) * fsp) * 100), Z = Math.round((grid.z0 + (lat.j0 * f + J) * fsp) * 100); if (inside(X, Z, 50) && classify(X, Z) === KIND.ground && clear(X, Z, CLEAR * 100)) putP(add(X, Z)); } }
    // where the roads reshape the ground: a city's lots on a CITY_IN lattice; elsewhere the banks, on a BANK_STEP one
    const step = L.city ? CITY_IN : BANK_STEP;
    for (let x = L.x0 + step / 2; x < L.x0 + L.size; x += step) for (let z = L.z0 + step / 2; z < L.z0 + L.size; z += step) { const X = Math.round(x * 100), Z = Math.round(z * 100);
      if (!inside(X, Z, 50) || classify(X, Z) !== KIND.ground) continue; const gy = g(x, z), y = R.ground(x, z); if (Math.abs(y - gy) <= BANK_MIN) continue;
      if (clear(X, Z, (L.city ? 2 : 1.5) * 100)) putP(add(X, Z)); }
    // at each bend of a street: points across its carriageway on the bisector, the line between them fixed (soft), so no
    // triangle crosses it: each side takes its own segment's line (rules.js lineOn), and the two agree on it. Whichever
    // street is nearest there: a street meeting this one at its bend (no junction) mustn't take the bend's away. (No other
    // points along a street: its markings come from each triangle's two nearest streets, picked per fragment, below)
    L.net.runs.forEach((r) => { if (r.minor || r.off) return; for (let s = 1; s + 1 < r.h.length; s++) { const x = r.pts[s * 2], z = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3], l = Math.hypot(bx - x, bz - z), X = Math.round(x * 100), Z = Math.round(z * 100);
      if (l < 1e-9 || !(inside(X, Z, 50) && classify(X, Z) === KIND.tarmac) || (R.junction(x, z) || [0, 99])[1] <= 0.3) continue; const ux = (bx - x) / l, uz = (bz - z) / l, [nx, nz] = R.bends(r)[s], ch = Math.abs(nx * ux + nz * uz); if (!(ch < 0.9999995 && ch > 0.5)) continue; const chain = [];
      for (const v of [-(r.hw - 0.35), -r.hw / 2, 0, r.hw / 2, r.hw - 0.35]) { const o = v / ch, QX = Math.round((x - nz * o) * 100), QZ = Math.round((z + nx * o) * 100); if (!v) { if (key.has(X * 1e7 + Z) || clear(X, Z, 25)) { const i = add(X, Z); putP(i); chain.push(i); } else chain.push(-1); continue; } // (o along the bisector: v from either segment's line)
        if (inside(QX, QZ, 50) && classify(QX, QZ) === KIND.tarmac && (key.has(QX * 1e7 + QZ) || clear(QX, QZ, 25))) { const i = add(QX, QZ); putP(i); chain.push(i); } else chain.push(-1); }
      for (let q = 0; q + 1 < chain.length; q++) if (chain[q] >= 0 && chain[q + 1] >= 0) bis.push([chain[q], chain[q + 1]]); } });
    // where a street's surface isn't straight along it (its grades change at its stations; a junction's plane or another
    // street blends in): its profile along its centre line and just inside each kerb, every FID_STEP m, each simplified to
    // within FID_TOL (Douglas-Peucker on along, height), a point at each one kept: the carriageway's long triangles follow
    // the rules there
    L.net.runs.forEach((r) => { if (r.minor || r.off) return; for (const o of [0, -(r.hw - 0.35), r.hw - 0.35]) { const P = [];
      for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3], l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) continue; const ux = (bx - ax) / l, uz = (bz - az) / l;
        for (let t = 0; t < l; t += FID_STEP) { const x = ax + ux * t - uz * o, z = az + uz * t + ux * o, X = Math.round(x * 100), Z = Math.round(z * 100); if (!(inside(X, Z, 50) && classify(X, Z) === KIND.tarmac)) { fid(P); P.length = 0; continue; } P.push([r.s[s] + t, R.base(x, z, KIND.tarmac), X, Z]); } }
      fid(P); } });
    // (measured roads, #603 step 3b: a pavement two roads at different heights share (a median, a frontage road's by a ramp,
    // a junction's corner: rules.js blendedIn, each road's own height by its kerb, sloping between): points FLAT_IN m in
    // from each kerb every FLAT_STEP m, so the pavement stays level with its kerb's top there and slopes only between, not
    // one plane from kerb top to kerb top. Only where the pavement's far side is off the kerb's height (a level one needs none)
    if (L.net.warp) L.net.runs.forEach((r) => { if (r.minor || r.off || !r.pave || r.pave < 2 * FLAT_IN) return; for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3], l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) continue; const ux = (bx - ax) / l, uz = (bz - az) / l;
      for (let t = FLAT_STEP / 2; t < l; t += FLAT_STEP) for (const sg of [-1, 1]) { const at = (o) => [ax + ux * t - uz * o * sg, az + uz * t + ux * o * sg], [x, z] = at(r.hw + FLAT_IN), X = Math.round(x * 100), Z = Math.round(z * 100);
        if (!(inside(X, Z, 50) && classify(X, Z) === KIND.pave) || R.portals.some((p) => Math.hypot(x - p.x, z - p.z) < p.W + PORTAL_CLEAR)) continue; const [fx, fz] = at(r.hw + r.pave - 0.1); if (Math.abs(R.drawn(fx, fz, KIND.pave) - R.drawn(x, z, KIND.pave)) < FLAT_TOL) continue;
        if (clear(X, Z, FLAT_CLEAR * 100)) putP(add(X, Z)); } } });
    // along each railway's centre line on the ground and just inside its bed's edges, points every RAIL_STEP m: the bed
    // follows its solved profile between the outline's corners (the rails are laid on it, rails.js)
    L.net.runs.forEach((r) => { if (r.kind !== 'rail' || r.off) return; for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3], l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) continue; const ux = (bx - ax) / l, uz = (bz - az) / l;
      for (let t = 0; t < l; t += RAIL_STEP) for (const o of [0, -(r.hw - 0.3), r.hw - 0.3]) { const QX = Math.round((ax + ux * t - uz * o) * 100), QZ = Math.round((az + uz * t + ux * o) * 100);
        if (inside(QX, QZ, 50) && classify(QX, QZ) === KIND.ballast && (key.has(QX * 1e7 + QZ) || clear(QX, QZ, 25))) putP(add(QX, QZ)); } } });
  } } else {
    // (with the bake's edge points only: inside, each road's stations, thinned as the outlines' points are below; their
    // regions by the rules, as a chunk's edge points without stored regions)
    if (pre) for (const r of L.net.runs) { if (r.off) continue; for (let q = 0; q < r.h.length; q++) { const X = Math.round(r.pts[q * 2] * 100), Z = Math.round(r.pts[q * 2 + 1] * 100); if (inside(X, Z, 50)) add(X, Z); } }
    keep = new Set(); const cells = new Set(), onB = (i) => PX[i] === X0 || PZ[i] === Z0 || PX[i] === X0 + S || PZ[i] === Z0 + S;
    for (let i = 0; i < PX.length; i++) { if (onB(i)) { keep.add(i); continue; } const k = Math.floor((PX[i] - X0) / (COARSE_CELL * 100)) * 4096 + Math.floor((PZ[i] - Z0) / (COARSE_CELL * 100)); if (!cells.has(k)) { cells.add(k); keep.add(i); } }
    /* (every other grid point, and every one where the ground is steeper than COARSE_STEEP (a cliff's face: at 39 m spacing the
       walls of Lauterbrunnen and the Grand Canyon drew as rounded slopes from the coarse level's 0.9-2.5 km, #565 #566)) */
    for (let j = 1; j < lat.nj - 1; j++) for (let i = 1; i < lat.ni - 1; i++) { if (((lat.i0 + i) % 2 || (lat.j0 + j) % 2) && !steepAt(G, lat.ni, j * lat.ni + i, grid.sp)) continue; const X = Math.round((grid.x0 + (lat.i0 + i) * grid.sp) * 100), Z = Math.round((grid.z0 + (lat.j0 + j) * grid.sp) * 100); if (inside(X, Z, 50) && clear(X, Z, 100)) keep.add(add(X, Z)); }
  }
  if (opt.keep && fine && !B) opt.keep.pts = { PX: Int32Array.from(PX), PZ: Int32Array.from(PZ), kinds: Uint32Array.from(kinds), E: Int32Array.from(E.flat()), nE0, kerbSet: Int32Array.from(kerbSet), kerbFrom: Int32Array.from([...kerbFrom].flat()), bis: Int32Array.from(bis.flat()), walls: walls.seg }; // (the points as the bake stores them, opt.keep: meshPack.js)
  const idxs = keep ? [...keep].sort((a, b) => a - b) : PX.map((_, i) => i), N = idxs.length, at = new Map(idxs.map((p, k) => [p, k]));
  // ---- heights: every one from the rules
  const X = new Float64Array(N), Z = new Float64Array(N), Y = new Float64Array(N), PY = new Float64Array(N);
  const kOf = new Map(idxs.map((p, k) => [p, k]));
  const inLx = streetOverBed(L.net).has; /* (a point a carriageway and a railway's bed share: the bed's height (level, the rails on it; the carriageway meets it), but at a level crossing, outline.js) */
  idxs.forEach((p, k) => {
    const x = PX[p] / 100, z = PZ[p] / 100, K = kinds[p]; X[k] = x; Z[k] = z;
    if (kerbFrom.has(p) && kOf.has(kerbFrom.get(p)) && kOf.get(kerbFrom.get(p)) < k) { const g = kOf.get(kerbFrom.get(p)); Y[k] = Y[g] + KERB; PY[k] = PY[g] + KERB * Math.min(1, KERB_W / PAVE_RAMP); return; } // (a kerb's top: its gutter's height, plus the kerb drawn; in physics the start of the ramp)
    let kind = K & (1 << KIND.tarmac) && !(K & (1 << KIND.ballast) && !inLx(x, z)) ? KIND.tarmac : K & (1 << KIND.ballast) ? KIND.ballast : K & ((1 << KIND.kerb) | (1 << KIND.pave)) ? KIND.pave : PAVED.find((q) => q !== KIND.lip && K & (1 << q)) ?? (K & (1 << KIND.lip) ? KIND.lip : null);
    if (kind == null && !(PX[p] === X0 || PZ[p] === Z0 || PX[p] === X0 + S || PZ[p] === Z0 + S)) kind = pre ? R.region(x, z) : classify(PX[p], PZ[p]); // (inside: its region)
    if (kind == null) { // (a point of the chunk's edge: its region by the rules (the nearest road's widths), not this chunk's polygons, so the chunk beside works it out the same)
      kind = R.region(x, z); } // (the outlines' own order, every road's widths)
    if (kind === KIND.ground && edgeH) { const cn = (PX[p] === X0 || PX[p] === X0 + S) && (PZ[p] === Z0 || PZ[p] === Z0 + S) ? (PX[p] === X0 ? 0 : 1) + (PZ[p] === Z0 ? 0 : 2) : -1;
      if (cn >= 0) { const h = edgeH.c?.[cn]; if (h != null) { Y[k] = PY[k] = h; return; } } else { const sd = PX[p] === X0 ? 'w' : PX[p] === X0 + S ? 'e' : null, H = sd && edgeH[sd], sz = PZ[p] === Z0 ? 's' : PZ[p] === Z0 + S ? 'n' : null, H2 = sz && edgeH[sz], at = (A, u) => { const f = u / (EDGE_STEP * 100), i = Math.min(A.length - 2, Math.floor(f)); return A[i] + (A[i + 1] - A[i]) * (f - i); };
      if (H) { Y[k] = PY[k] = at(H, PZ[p] - Z0); return; } if (H2) { Y[k] = PY[k] = at(H2, PX[p] - X0); return; } } } // (the layout's outer edge: today's terrain's; a corner, c: [x0 z0, x1 z0, x0 z1, x1 z1], today's where any chunk about it isn't the layout's, so all of those about it agree)
    if (kind === KIND.ground || kind === KIND.lip) { Y[k] = PY[k] = R.ground(x, z); return; } // (a portal's lip's rim: the ground's, held within the headwall, rules.js)
    if (rimOut && K & (1 << KIND.lip) && rimOut(x, z, R.drawn(x, z, kind))) { Y[k] = PY[k] = R.ground(x, z); return; }
    /* (the measured roads' (#603 step 4b): a point of a portal's lip's rim that a paved surface shares (a pavement, verge or
       bed running up to the headwall, a street's pavement over it) takes the lip's height where the paved one would leave the
       opening's edge outside what covers it (under the lintel behind the mouth, over the headwall's top beside it:
       layout-off.mjs rim): the ground's, held within the headwall, as the lip's other points. Within the headwall's thickness,
       so the paved surface's slope up to it is hidden in the wall) */
    Y[k] = R.drawn(x, z, kind);
    PY[k] = kind === KIND.pave && !(K & (1 << KIND.tarmac)) ? Y[k] - KERB * (1 - Math.min(1, tarmacD(PX[p], PZ[p], PAVE_RAMP * 100) / (PAVE_RAMP * 100))) : Y[k]; // (the slabs: physics ramps up to them from the carriageway's edge: a kerb is never physics)
  });
  // ---- the triangulation, the outlines (or, coarse, the chunk's edge) fixed
  const coords = new Float64Array(N * 2); for (let k = 0; k < N; k++) { coords[k * 2] = X[k]; coords[k * 2 + 1] = Z[k]; }
  const del = new Delaunator(coords), t1 = performance.now(), con = new Constrainautor(del), seen = new Set(); let fixed = 0, failed = 0;
  const onLine = (a, b) => (PX[a] === PX[b] && (PX[a] === X0 || PX[a] === X0 + S)) || (PZ[a] === PZ[b] && (PZ[a] === Z0 || PZ[a] === Z0 + S));
  let softMissed = 0, bendMissed = 0; const why = {}, failedAt = [], fix = (a, b, kind = 'edge') => { const u = at.get(a), v = at.get(b); if (u == null || v == null || u === v) return; const k = Math.min(u, v) * N + Math.max(u, v); if (seen.has(k)) return; seen.add(k); try { con.constrainOne(u, v); fixed++; } catch (err) { if (kind === 'kerb') { softMissed++; return; } if (kind === 'bend') { bendMissed++; return; } failed++; if (failedAt.length < 4) failedAt.push([X[u], Z[u], X[v], Z[v]]); const w = kind + ': ' + String(err.message || err).slice(0, 30); why[w] = (why[w] || 0) + 1; } }; // (a kerb's top line is soft: where it can't be fixed (it would cross another), the strip there is the triangulation's)
  for (const side of [(i) => PZ[i] === Z0, (i) => PZ[i] === Z0 + S, (i) => PX[i] === X0, (i) => PX[i] === X0 + S]) { const s = idxs.filter(side).sort((a, b) => PX[a] - PX[b] || PZ[a] - PZ[b]); for (let q = 0; q + 1 < s.length; q++) fix(s[q], s[q + 1]); }
  if (fine) { for (const [a, b, k] of E) if (!onLine(a, b) && k !== KIND.kerb) fix(a, b, 'outline'); for (const [a, b, k] of E) if (k === KIND.kerb) fix(a, b, 'kerb'); for (const [a, b] of bis) fix(a, b, 'bend'); } // (the outlines first: a kerb never stands in one's way)
  const t2 = performance.now(), T = del.triangles, nt = T.length / 3;
  // ---- each triangle: its kind (its middle's region), wound to face up; sorted by kind (one draw group each)
  // (the region's the same across every edge that isn't fixed (the outlines are): one middle classified per patch, spread
  // to its neighbours; each triangle's own middle if any fixed edge failed)
  const tkind = new Uint8Array(nt), cls = (t) => { const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2]; return classify((X[a] + X[b] + X[c]) / 3 * 100, (Z[a] + Z[b] + Z[c]) / 3 * 100); };
  if (fine && !failed && !softMissed) { const done = new Uint8Array(nt), H = del.halfedges, st = []; for (let t0 = 0; t0 < nt; t0++) { if (done[t0]) continue; const k = cls(t0); done[t0] = 1; tkind[t0] = k; st.push(t0);
    while (st.length) { const t = st.pop(); for (let e = t * 3; e < t * 3 + 3; e++) { const o = H[e]; if (o < 0 || con.isConstrained(e)) continue; const u = (o / 3) | 0; if (!done[u]) { done[u] = 1; tkind[u] = k; st.push(u); } } } } }
  else if (fine) for (let t = 0; t < nt; t++) tkind[t] = cls(t);
  for (let t = 0; t < nt; t++) { if (!fine) continue; const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2]; if (tkind[t] === KIND.pave && kerbSet.has(idxs[a]) && kerbSet.has(idxs[b]) && kerbSet.has(idxs[c]) && tarmacD(Math.round((X[a] + X[b] + X[c]) / 3 * 100), Math.round((Z[a] + Z[b] + Z[c]) / 3 * 100), 50) <= (KERB_W + 0.02) * 100) tkind[t] = KIND.kerb; if (tkind[t] === KIND.tarmac && (Y[a] !== PY[a] || Y[b] !== PY[b] || Y[c] !== PY[c])) tkind[t] = KIND.pave; } // (the kerb's strip: by the carriageway's edge)
  const order = Array.from({ length: nt }, (_, t) => t).sort((a, b) => tkind[a] - tkind[b] || a - b), idx = new Uint32Array(nt * 3), tk = new Uint8Array(nt);
  order.forEach((t, q) => { const a = T[t * 3]; let b = T[t * 3 + 1], c = T[t * 3 + 2]; if ((Z[c] - Z[a]) * (X[b] - X[a]) - (X[c] - X[a]) * (Z[b] - Z[a]) > 0) { const s = b; b = c; c = s; } idx[q * 3] = a; idx[q * 3 + 1] = b; idx[q * 3 + 2] = c; tk[q] = tkind[t]; }); // (the normal's y is minus that)
  const pos = new Float32Array(N * 3), phys = new Float32Array(N), nrm = new Float32Array(N * 3);
  for (let k = 0; k < N; k++) { pos[k * 3] = X[k]; pos[k * 3 + 1] = Y[k]; pos[k * 3 + 2] = Z[k]; phys[k] = PY[k]; }
  const nat = new Float32Array(N); for (let k = 0; k < N; k++) nat[k] = g(X[k], Z[k]); // (each point's natural ground: water only where that was under it, draw.js; a cutting dug into dry ground stays dry, #358 pins 6, 7)
  for (let q = 0; q < nt; q++) { const a = idx[q * 3], b = idx[q * 3 + 1], c = idx[q * 3 + 2], ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[c] - X[a], vy = Y[c] - Y[a], vz = Z[c] - Z[a]; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const v of [a, b, c]) { nrm[v * 3] += nx; nrm[v * 3 + 1] += ny; nrm[v * 3 + 2] += nz; } }
  for (let k = 0; k < N; k++) { const l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]) || 1; nrm[k * 3] /= l; nrm[k * 3 + 1] /= l; nrm[k * 3 + 2] /= l; }
  // ---- the streets' triangles (carriageway, kerb, pavement) on their own. A kerb's or pavement's: its middle's street as
  // one line, every corner's along and across from that line (so they interpolate exactly: slabs along the kerb), and how
  // far along the street from its nearest mouth onto a junction, linear too. A carriageway's (mark): its MARK_K
  // nearest streets' lines (a triangle can reach from one street's carriageway into others': no points along the streets;
  // a street's bend gives two), each a line, every corner's along and across from it and its distance past
  // its four nearest mouths (along each mouth's own segment: a crossing's band square across; below 0 inside the
  // junction, where nothing is painted; a triangle from one junction to the next can reach past several). Each is linear, so
  // it interpolates exactly; the material takes, per fragment, the street nearest past its half width and its nearest
  // mouth (markcheck.mjs does the same). rib = { pos, nrm, road (u, v, hw, dj), lane, kind, id, mark (per corner, per
  // street MARK_S: u, v, its distance past each of four mouths, hw (0: none), lane bits (and 128: voted); then per
  // street its stretch along the line, from and to: past them its distance is to the stretch's end), mid (per corner, per street: its id) }
  let nRib = 0; if (fine) for (let q = 0; q < nt; q++) if (RIBBON.has(tk[q]) || tk[q] === KIND.gravel) nRib++;
  // (a deck's or a tube's carriageway (#358): its segments with their middle in the chunk, two triangles each, below)
  const inChunk = (x, z) => x >= L.x0 && x < L.x0 + L.size && z >= L.z0 && z < L.z0 + L.size, offRoad = (r) => (r.off === 'deck' || r.off === 'tube') && r.kind !== 'rail';
  for (const r of L.net.runs) if (offRoad(r)) for (let s = 0; s + 1 < r.h.length; s++) if (inChunk((r.pts[s * 2] + r.pts[s * 2 + 2]) / 2, (r.pts[s * 2 + 1] + r.pts[s * 2 + 3]) / 2)) nRib += 2;
  const rib = { pos: [], nrm: [], road: [], lane: [], kind: [], id: [], mark: new Float32Array(nRib * 3 * MARK), mid: new Uint32Array(nRib * 3 * MARK_K).fill(0xffffffff) }, JN = L.net.junctions;
  // a street's mouths: where its centre line crosses a junction's circle, [how far along it, +1 if it leaves the circle going on, -1 if it enters]
  const mouths = new Map(), mouthsOf = (ri) => { let M = mouths.get(ri); if (M) return M; M = []; const r = L.net.runs[ri];
    for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-3) continue; const ux = dx / l, uz = dz / l;
      for (const J of JN) { if (J.lx) continue; const fx = ax - J.x, fz = az - J.z; if (Math.abs(fx) > l + J.r || Math.abs(fz) > l + J.r) continue; const b = fx * ux + fz * uz, disc = b * b - (fx * fx + fz * fz - J.r * J.r); if (disc <= 0) continue;
        for (const sg of [-1, 1]) { const t = -b + sg * Math.sqrt(disc); if (t >= 0 && t < l) M.push([r.s[s] + t, sg, ax + ux * t, az + uz * t, ux, uz]); } } }
    mouths.set(ri, M); return M; };
  const segD2 = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-12, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
  const triD = ([a, b, c], x, z) => { const s1 = (X[b] - X[a]) * (z - Z[a]) - (Z[b] - Z[a]) * (x - X[a]), s2 = (X[c] - X[b]) * (z - Z[b]) - (Z[c] - Z[b]) * (x - X[b]), s3 = (X[a] - X[c]) * (z - Z[c]) - (Z[a] - Z[c]) * (x - X[c]);
    return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0) ? 0 : Math.min(segD2(x, z, X[a], Z[a], X[b], Z[b]), segD2(x, z, X[b], Z[b], X[c], Z[c]), segD2(x, z, X[c], Z[c], X[a], Z[a])); }; // (a point's distance from a triangle, 0 in it)
  const street = (r) => !r.minor;
  const laneBits = (ri, ln) => Math.min(15, ln.lanes) + (ln.oneway ? 16 : 0) + (painted(L.net.runs[ri], L.city) ? 32 : 0) + (zebra(L.net.runs[ri], L.city) ? 64 : 0);
  const PICK = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8], [1 / 3, 1 / 3, 1 / 3]];
  const SAMPLE = [[0.9, 0.05, 0.05], [0.05, 0.9, 0.05], [0.05, 0.05, 0.9], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6], [0.45, 0.45, 0.1], [0.1, 0.45, 0.45], [0.45, 0.1, 0.45], [1 / 3, 1 / 3, 1 / 3]];
  const GO = fine ? gores(L.net) : [], goreAt = (vs) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const v of vs) { x0 = Math.min(x0, X[v]); x1 = Math.max(x1, X[v]); z0 = Math.min(z0, Z[v]); z1 = Math.max(z1, Z[v]); }
    for (const g of GO) { let gx0 = Infinity, gx1 = -Infinity, gz0 = Infinity, gz1 = -Infinity; for (const [x, z] of g.ring) { gx0 = Math.min(gx0, x); gx1 = Math.max(gx1, x); gz0 = Math.min(gz0, z); gz1 = Math.max(gz1, z); } if (gx1 < x0 - 0.5 || gx0 > x1 + 0.5 || gz1 < z0 - 0.5 || gz0 > z1 + 0.5) continue;
      const inW = (x, z) => { const u = (x - g.x) * g.ux + (z - g.z) * g.uz, v = g.ux * (z - g.z) - g.uz * (x - g.x); return u > -0.3 && u < g.len + 0.3 && Math.abs(v) < g.k * Math.max(0, u) + 0.3; };
      if (SAMPLE.some(([a, b, c]) => inW(a * X[vs[0]] + b * X[vs[1]] + c * X[vs[2]], a * Z[vs[0]] + b * Z[vs[1]] + c * Z[vs[2]])) || vs.some((v) => inW(X[v], Z[v])) || g.ring.some(([x, z]) => triD(vs, x, z) === 0))
        return { ri: g.a, ln: { ax: g.x, az: g.z, dx: g.ux, dz: g.uz, u0: 0, hw: g.k }, ms: [], lane: GORE, lo: 0, hi: g.len }; }
    return null; };
  if (fine) for (let q = 0; q < nt; q++) { if (tk[q] !== KIND.tarmac) continue; const vs = [idx[q * 3], idx[q * 3 + 1], idx[q * 3 + 2]], cx = (X[vs[0]] + X[vs[1]] + X[vs[2]]) / 3, cz = (Z[vs[0]] + Z[vs[1]] + Z[vs[2]]) / 3;
    // (the streets' lines nearest a few points inside it, by how many: the first MARK_K)
    // (a street's line there: a bend's two segments are two, the nearer taken per fragment as across a bend's bisector;
    // its stations along one straight segment are one)
    const lineOf = (ri, q) => { const r = L.net.runs[ri], ax = r.pts[q * 2], az = r.pts[q * 2 + 1], dx = r.pts[q * 2 + 2] - ax, dz = r.pts[q * 2 + 3] - az, l = Math.hypot(dx, dz); return l < 1e-3 ? null : { ax, az, dx: dx / l, dz: dz / l, u0: r.s[q], hw: r.hw, lanes: r.lanes, oneway: r.oneway, l }; };
    const lkey = (ri, ln) => ri + ':' + Math.round(ln.dx * 1e4) + ':' + Math.round(ln.dz * 1e4) + ':' + Math.round((ln.dx * ln.az - ln.dz * ln.ax) * 100);
    const votes = new Map(), vote = (ri, q, si, n) => { const ln = lineOf(ri, q); if (!ln) return; const lk = lkey(ri, ln), w = votes.get(lk) || votes.set(lk, [ri, 0, si, ln, q]).get(lk); w[1] += n; };
    SAMPLE.forEach(([a, b, c], si) => { const x = a * X[vs[0]] + b * X[vs[1]] + c * X[vs[2]], z = a * Z[vs[0]] + b * Z[vs[1]] + c * Z[vs[2]], cv = R.covering(x, z);
      // (the nearest street's line two votes; every other whose carriageway covers the point one: two overlapping without
      // a junction both candidates, so a crossing's band can be held by its street)
      if (!cv.length) { const n = R.nearest(x, z, street); if (n) vote(n.ri, n.s, si, 2); return; } let bq = 0; for (let q = 3; q < cv.length; q += 3) if (cv[q + 2] < cv[bq + 2]) bq = q;
      for (let q = 0; q < cv.length; q += 3) vote(cv[q], cv[q + 1], si + (q === bq ? 0 : 0.5), q === bq ? 2 : 1); });
    // (and each voted line's street's segments either side of it, unvoted: a gentle bend in the triangle that no point
    // fell beside)
    for (const [ri, , , , s0] of [...votes.values()]) { const r = L.net.runs[ri];
      for (const q of [s0 - 1, s0 + 1]) { if (q < 0 || q + 1 >= r.h.length) continue; const ax = r.pts[q * 2], az = r.pts[q * 2 + 1], dx = r.pts[q * 2 + 2] - ax, dz = r.pts[q * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-3 || triD(vs, ax + dx / 2, az + dz / 2) > l / 2 + r.hw) continue;
        const nl = lineOf(ri, q), lk = lkey(ri, nl); if (!votes.has(lk)) votes.set(lk, [ri, 0, SAMPLE.length + q, nl, q]); } }
    const msOf = new Map(); // (a street's mouths, the same for each of its lines in the triangle: the first's, the most voted)
    const cands = [...votes.values()].sort((a, b) => b[1] - a[1] || a[2] - b[2]).slice(0, MARK_K).map(([ri, nv, , ln, q0]) => {
      // (the line's stretch along it: its segment and those in line with it either side, as stations split a straight)
      const r = L.net.runs[ri], k0 = lkey(ri, ln); let qa = q0, qb = q0; while (qa > 0) { const l2 = lineOf(ri, qa - 1); if (!l2 || lkey(ri, l2) !== k0) break; qa--; } while (qb + 2 < r.h.length) { const l2 = lineOf(ri, qb + 1); if (!l2 || lkey(ri, l2) !== k0) break; qb++; }
      // (its four mouths along this line (one round a bend or across it measures its distance the wrong way): those nearest
      // the most of a few points in the triangle and its corners, then the nearest it)
      const M0 = mouthsOf(ri), M1 = M0.filter((M) => Math.abs(M[4] * ln.dx + M[5] * ln.dz) > 0.7 && Math.abs(ln.dx * (M[3] - ln.az) - ln.dz * (M[2] - ln.ax)) < ln.hw + 5), MS = M1.length ? M1 : M0, mv = MS.map((M) => [0, triD(vs, M[2], M[3]), M]); if (MS.length > 4) for (const [a, b, c] of PICK) { const x = a * X[vs[0]] + b * X[vs[1]] + c * X[vs[2]], z = a * Z[vs[0]] + b * Z[vs[1]] + c * Z[vs[2]]; let bi = 0, bd = Infinity; MS.forEach((M, i) => { const d = Math.hypot(M[2] - x, M[3] - z); if (d < bd) { bd = d; bi = i; } }); mv[bi][0]--; }
      const ms = msOf.get(ri) || msOf.set(ri, mv.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 4).map((m) => m[2])).get(ri);
      return { ri, ln, ms, lane: laneBits(ri, ln) + (nv ? 128 : 0), lo: r.s[qa], hi: r.s[qb + 1] }; }).filter(Boolean); // (128: a line nearest somewhere in it, not only a bend's neighbour: only it holds a crossing's band, runtime.js mScore)
    /* (by a gore (#603 step 3b, outline.js gores): its wedge as one more line, lane bits GORE: along its bisector from its tip, across it, its
       half width a metre along as hw, its length as its stretch; the material paints it where a fragment is in the wedge, runtime.js roadMat) */
    const gq = GO.length ? goreAt(vs) : null; if (gq) { if (cands.length >= MARK_K) cands.length = MARK_K - 1; cands.push(gq); }
    const first = cands[0];
    vs.forEach((v) => { const x = X[v], z = Z[v], rv = rib.kind.length, m = rib.mark.subarray(rv * MARK, rv * MARK + MARK); rib.pos.push(x, Y[v], z); rib.nrm.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
      cands.forEach((c, i) => { const { ln, ms } = c, o = i * MARK_S, dj = ms.map((M) => M[1] * ((x - M[2]) * M[4] + (z - M[3]) * M[5])); m[o] = ln.u0 + (x - ln.ax) * ln.dx + (z - ln.az) * ln.dz; m[o + 1] = ln.dx * (z - ln.az) - ln.dz * (x - ln.ax);
        for (let k = 0; k < 4; k++) m[o + 2 + k] = dj.length ? dj[Math.min(k, dj.length - 1)] : 99; m[o + 6] = ln.hw; m[o + 7] = c.lane; m[MARK_K * MARK_S + i * 2] = c.lo; m[MARK_K * MARK_S + i * 2 + 1] = c.hi; });
      cands.forEach((c, i) => { rib.mid[rv * MARK_K + i] = c.ri; }); rib.road.push(m[0], m[1], first ? first.ln.hw : 0, [m[2], m[3], m[4], m[5]].reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a))); rib.lane.push(first ? first.lane : 0); rib.kind.push(KIND.tarmac); rib.id.push(first ? first.ri : 0xffffffff); }); }
  if (fine) for (let q = 0; q < nt; q++) { const k = tk[q]; if (!RIBBON.has(k) || k === KIND.tarmac) continue; const vs = [idx[q * 3], idx[q * 3 + 1], idx[q * 3 + 2]], cx = (X[vs[0]] + X[vs[1]] + X[vs[2]]) / 3, cz = (Z[vs[0]] + Z[vs[1]] + Z[vs[2]]) / 3;
    const rc = R.road(cx, cz); if (!rc) continue; const ln = R.lineOn(rc.id, cx, cz); if (!ln) continue;
    const along = (x, z) => ln.u0 + (x - ln.ax) * ln.dx + (z - ln.az) * ln.dz, across = (x, z) => ln.dx * (z - ln.az) - ln.dz * (x - ln.ax), uc = along(cx, cz);
    // (the junction: the street's mouth nearest along it to one of its corners (a long thin triangle reaching a mouth:
    // that one); the distance from it linear along the line, so a crossing's band is square across and the markings
    // stop at its edge. Inside the circle it's below 0: nothing painted)
    // (within MOUTH_D of the mouth, the distance is along the mouth's own segment, not the street's length: where the
    // street bends in its crossing's band (a village's streets), the band stays square across)
    const us = vs.map((v) => along(X[v], Z[v])); let um = 0, sg = 0, bd = Infinity, mo = null; for (const M of mouthsOf(rc.id)) for (const u of us) if (Math.abs(u - M[0]) < bd) { bd = Math.abs(u - M[0]); um = M[0]; sg = M[1]; mo = M; }
    const near = sg && Math.min(...us.map((u) => sg * (u - um))) < MOUTH_D;
    vs.forEach((v, q) => { const u = us[q]; rib.pos.push(X[v], Y[v], Z[v]); rib.nrm.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]); rib.road.push(u, across(X[v], Z[v]), ln.hw, !sg ? 99 : near ? sg * ((X[v] - mo[2]) * mo[4] + (Z[v] - mo[3]) * mo[5]) : sg * (u - um)); rib.lane.push(Math.min(15, ln.lanes) + (ln.oneway ? 16 : 0) + (painted(L.net.runs[rc.id], L.city) ? 32 : 0) + (zebra(L.net.runs[rc.id], L.city) ? 64 : 0)); rib.kind.push(k); rib.id.push(rc.id); }); }
  // the gravel (fine): its triangles on their own too, each given the track nearest its middle as one line (its corners'
  // along and across from it: the material's two wheel ruts and grassy crown, as today's tracks, roadSurface.js
  // pathMaterial); a gravel plaza's (no track there) its world x, z, half width 1e4 (no edge). road = (along, across, half width, -)
  const track = (r) => r.minor && r.surf === 2;
  if (fine) for (let q = 0; q < nt; q++) { if (tk[q] !== KIND.gravel) continue; const vs = [idx[q * 3], idx[q * 3 + 1], idx[q * 3 + 2]], cx = (X[vs[0]] + X[vs[1]] + X[vs[2]]) / 3, cz = (Z[vs[0]] + Z[vs[1]] + Z[vs[2]]) / 3;
    const n = R.nearest(cx, cz, track), on = n && n.d <= 0.5;
    for (const v of vs) { rib.pos.push(X[v], Y[v], Z[v]); rib.nrm.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]); rib.road.push(on ? n.u + (X[v] - n.px) * n.dx + (Z[v] - n.pz) * n.dz : X[v], on ? n.dx * (Z[v] - n.pz) - n.dz * (X[v] - n.px) : Z[v], on ? n.r.hw : 1e4, 99); rib.lane.push(0); rib.kind.push(KIND.gravel); rib.id.push(on ? n.ri : 0xffffffff); } }
  // a deck's and a tube's carriageway (#358): drawn here as the ground's streets are, not by today's road code (roads.js
  // keeps the deck's structure and the tube): a ribbon its half width either side of its centre line at its own baked heights
  // (the very ones the ground's road meets at its ends: one surface, no seam), its markings from its own line (no junction on
  // it: its mouths' distances 99). Each segment with its middle in the chunk: the next chunk draws the next
  // (where two decks' or tubes' runs meet end to end (OSM splits a bridge, tubes.js span), both ends take the one line across,
  // the bisector of the two: each cut square to its own last segment left a wedge open on the bend's outside, #358 -2,-1)
  const joinKey = (x, z) => Math.round(x * 20) + ',' + Math.round(z * 20), joins = new Map();
  L.net.runs.forEach((r, ri) => { const n = r.h.length, deck = offRoad(r); if (r.kind === 'rail' || n < 2) return; for (const [i, j] of [[0, 1], [n - 1, n - 2]]) { if (!deck && (i === 0 ? r.cutA : r.cutB) !== 'deck') continue; const x = r.pts[i * 2], z = r.pts[i * 2 + 1], l = Math.hypot(x - r.pts[j * 2], z - r.pts[j * 2 + 1]) || 1, k = joinKey(x, z); (joins.get(k) || joins.set(k, []).get(k)).push({ ri, deck, out: [(x - r.pts[j * 2]) / l, (z - r.pts[j * 2 + 1]) / l] }); } }); /* (out: the way out of the run at that end; deck false: a ground road stopping there, outline.js cuts it square to its own last segment) */
  L.net.runs.forEach((r, ri) => { if (!offRoad(r)) return; const P = r.pts, n = r.h.length, lane = laneBits(ri, { lanes: r.lanes, oneway: r.oneway }) + 128, vn = [], lap = [];
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let dx = P[b * 2] - P[a * 2], dz = P[b * 2 + 1] - P[a * 2 + 1], l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (i === 0 || i === n - 1) { const J0 = (joins.get(joinKey(P[i * 2], P[i * 2 + 1])) || []).filter((e) => e.ri !== ri), Jd = J0.filter((e) => e.deck), Jg = J0.filter((e) => !e.deck), J = Jd.length ? Jd : [];
        if (!Jd.length && Jg.length) lap[i] = 1; /* (onto a ground road: the ribbon LAP m on under it, over the hairline between the two, where the ground under the deck showed through as green dots, #358 pin 6) */
        if (!Jd.length && Jg.length === 1) { const [ox, oz] = Jg[0].out; dx = i === 0 ? ox : -ox; dz = i === 0 ? oz : -oz; } /* (onto a ground road: its own square cut's line, so the deck's tarmac ends on the very edge the road's does, no wedge) */
        else if (J.length === 1) { const [ox, oz] = J[0].out; /* (the tangent through the joint: at this run's start, the way in (the other's way out) plus its own way on; at its end, its own way out less the other's way out, which points back at the joint) */ const tx = i === 0 ? dx + ox : dx - ox, tz = i === 0 ? dz + oz : dz - oz, tl = Math.hypot(tx, tz); if (tl > 1e-6) { dx = tx / tl; dz = tz / tl; } } }
      vn.push([-dz, dx]); }
    for (let s = 0; s + 1 < n; s++) { const ax = P[s * 2], az = P[s * 2 + 1], bx = P[s * 2 + 2], bz = P[s * 2 + 3], l = Math.hypot(bx - ax, bz - az); if (l < 1e-3 || !inChunk((ax + bx) / 2, (az + bz) / 2)) continue; const dx = (bx - ax) / l, dz = (bz - az) / l;
      const corner = (i, sg) => { const [nx, nz] = vn[i], c = Math.max(0.5, nx * -dz + nz * dx), o = sg * r.hw / c, e = lap[i] ? (i === 0 ? -LAP : LAP) : 0; return [P[i * 2] + nx * o + nz * e, r.h[i], P[i * 2 + 1] + nz * o - nx * e]; }; /* (mitred: the half width square to this segment) */
      const A0 = corner(s, -1), A1 = corner(s, 1), B0 = corner(s + 1, -1), B1 = corner(s + 1, 1);
      for (let [p0, p1, p2] of [[A0, B0, B1], [A0, B1, A1]]) { let ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], wx = p2[0] - p0[0], wy = p2[1] - p0[1], wz = p2[2] - p0[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; if (ny < 0) { [p1, p2] = [p2, p1]; nx = -nx; ny = -ny; nz = -nz; } const nl = Math.hypot(nx, ny, nz) || 1;
        for (const p of [p0, p1, p2]) { const rv = rib.kind.length, m = rib.mark.subarray(rv * MARK, rv * MARK + MARK), u = r.s[s] + (p[0] - ax) * dx + (p[2] - az) * dz, v = dx * (p[2] - az) - dz * (p[0] - ax);
          rib.pos.push(p[0], p[1], p[2]); rib.nrm.push(nx / nl, ny / nl, nz / nl); m[0] = u; m[1] = v; for (let k = 2; k < 6; k++) m[k] = 99; m[6] = r.hw; m[7] = lane; for (let i = 1; i < MARK_K; i++) m[i * MARK_S + 6] = 0; m[MARK_K * MARK_S] = r.s[s]; m[MARK_K * MARK_S + 1] = r.s[s + 1];
          rib.mid[rv * MARK_K] = ri; rib.road.push(u, v, r.hw, 99); rib.lane.push(lane); rib.kind.push(KIND.tarmac); rib.id.push(ri); } } } });
  // the ground's paving (a city's lots): its squares along the street nearest each triangle's middle (an angle a
  // triangle, within a right angle: one across a triangle, or the squares swirl; runtime.js gives its corners their own copies)
  const ang = new Float32Array(nt); if (fine && L.city) for (let q = 0; q < nt; q++) { if (tk[q] > KIND.bank) continue; const a = idx[q * 3], b = idx[q * 3 + 1], c = idx[q * 3 + 2], n = R.nearest((X[a] + X[b] + X[c]) / 3, (Z[a] + Z[b] + Z[c]) / 3, (r) => !r.minor); if (n) { const t = Math.atan2(n.dz, n.dx), h = Math.PI / 2; ang[q] = ((t % h) + h) % h; } }
  let area = 0; for (let q = 0; q < nt; q++) { const a = idx[q * 3], b = idx[q * 3 + 1], c = idx[q * 3 + 2]; area += Math.abs((X[b] - X[a]) * (Z[c] - Z[a]) - (X[c] - X[a]) * (Z[b] - Z[a])) / 2; }
  const F32 = (a) => Float32Array.from(a);
  return { level, pos, phys, nrm, idx, tk, ang, nat, walls: walls ? walls.seg : null, portals: R.portals.map(({ x, z, dx, dz, hx, hz, phi, y, hw, hwT, W, rail, top, tA, tB, topG, twin }) => ({ x, z, dx, dz, hx, hz, phi, y, hw, hwT, W, rail, top, tA, tB, topG, twin })), rib: { pos: F32(rib.pos), nrm: F32(rib.nrm), road: F32(rib.road), lane: F32(rib.lane), kind: Uint8Array.from(rib.kind), id: Uint32Array.from(rib.id), mark: rib.mark, mid: rib.mid },
    stats: { edge: fine && O ? edgeOf(O, X0, Z0) : null, outline: fine && O && !L.outline && O.P.length >= OUT_MIN && O.P.length < 65536 ? { P: O.P, E: O.E } : null, points: N, tris: nt, fixed, failed, failedAt, regionArea: O ? O.area : null, why, softMissed, bendMissed, covered: area / (L.size * L.size), walls: walls ? walls.n : 0, wallLen: walls ? walls.len : 0, wallMs, outlineMs: tOut, delaunayMs: t1 - t0, constrainMs: t2 - t1, totalMs: performance.now() - t0 } };
}

// a chunk's edge points from its outlines (fine): Int32Array x, z (cm), regions (format.js eg), but not those every
// EDGE_STEP m in no region (the coarse level adds them as the fine does, the rules giving their region alike); and back,
// as outlines with no edges
const edgeOf = (O, X0, Z0) => { const e = []; for (const [i, m] of O.edgeBits) { const [X, Z] = O.P[i]; if (!m && (X - X0) % (EDGE_STEP * 100) === 0 && (Z - Z0) % (EDGE_STEP * 100) === 0) continue; e.push(X, Z, m); } return Int32Array.from(e); };
const edgeOnly = (e) => { const P = [], edgeBits = new Map(); for (let o = 0; o < e.length; o += 3) { edgeBits.set(P.length, e[o + 2]); P.push([e[o], e[o + 1]]); } return { P, E: [], edgeBits, area: null }; };

// physics lookup over a fine mesh: a grid of CELL-metre cells listing the triangles touching each
const CELL = 4;
export function physIndex(L, m) {
  const nc = Math.ceil(L.size / CELL), cnt = new Uint32Array(nc * nc + 1), P = m.pos, I = m.idx, nt = I.length / 3, box = (q) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let r = 0; r < 3; r++) { const v = I[q * 3 + r]; x0 = Math.min(x0, P[v * 3]); x1 = Math.max(x1, P[v * 3]); z0 = Math.min(z0, P[v * 3 + 2]); z1 = Math.max(z1, P[v * 3 + 2]); }
    const c = (v, o) => Math.max(0, Math.min(nc - 1, Math.floor((v - o) / CELL))); return [c(x0, L.x0), c(x1, L.x0), c(z0, L.z0), c(z1, L.z0)]; };
  for (let q = 0; q < nt; q++) { if (m.tk[q] === KIND.lip) continue; const [a, b, c, d] = box(q); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) cnt[j * nc + i + 1]++; } // (a portal's lip: no surface)
  for (let k = 1; k < cnt.length; k++) cnt[k] += cnt[k - 1];
  const list = new Uint32Array(cnt[nc * nc]), fill = cnt.slice(0, nc * nc);
  for (let q = 0; q < nt; q++) { if (m.tk[q] === KIND.lip) continue; const [a, b, c, d] = box(q); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) list[fill[j * nc + i]++] = q; }
  return { nc, start: cnt, list };
}
// the physics height at (x, z) on a chunk's fine mesh (NaN outside it); out (optional): [triangle, nx, ny, nz]
export function physAt(L, m, ix, x, z, out, memo = ix) {
  const fx = (x - L.x0) / CELL, fz = (z - L.z0) / CELL; if (!(fx >= 0 && fz >= 0 && fx < ix.nc && fz < ix.nc)) return NaN;
  const k = Math.floor(fz) * ix.nc + Math.floor(fx);
  /* (the triangle found last, first: a wheel, a hull point or a car asks about the same few square metres frame after frame,
     and a fine cell lists tens of triangles) */
  if (memo.lm === m && memo.lk === k) { const h = physTri(m, memo.lq, x, z, out); if (h === h) return h; } /* (memo: the caller's own, a traffic car's, else the chunk's) */
  for (let s = ix.start[k]; s < ix.start[k + 1]; s++) { const q = ix.list[s], h = physTri(m, q, x, z, out); if (h === h) { memo.lq = q; memo.lk = k; memo.lm = m; return h; } }
  return NaN;
}
/* the physics height at (x, z) on triangle q of a fine mesh, NaN if (x, z) isn't in it; out as physAt's */
function physTri(m, q, x, z, out) {
  const P = m.pos, I = m.idx, Y = m.phys;
  {
    const a = I[q * 3], b = I[q * 3 + 1], c = I[q * 3 + 2], ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (d === 0) return NaN;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2, E = -1e-7;
    if (l1 < E || l2 < E || l3 < E) return NaN;
    if (out) { const ux = bx - ax, uy = Y[b] - Y[a], uz = bz - az, vx = cx - ax, vy = Y[c] - Y[a], vz = cz - az; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; } const l = Math.hypot(nx, ny, nz) || 1; out[0] = q; out[1] = nx / l; out[2] = ny / l; out[3] = nz / l; }
    return l1 * Y[a] + l2 * Y[b] + l3 * Y[c];
  }
  return NaN;
}

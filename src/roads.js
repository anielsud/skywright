// Road networks at the real places (realworld.js maps them from OpenStreetMap): grading them (gradeReal), carving
// them and the towns into the heightfield, painting them into the baked albedo, and their meshes.
import * as THREE from 'three';
import { STEP } from './stepClock.js';
import { smoothstep, lerp, clamp } from './noise.js';
import { glowTexture as glow } from './materials.js';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';
import { REGION, roadStyle, tarmacMaterial, shoulderMaterial, sidewalkMaterial, pathMaterial } from './roadSurface.js';
import { airportGate } from './airportKit.js';
import { junctionPlan, insertMouths, insertThrough, junctionShapes, TARMAC_LIFT, along, jnAt } from './junctions.js';
import { GRADE, VERGE, gridSampler, planGrid, unloop, route, smoothPath, relaxCurves, profileRoad, carveGrid, RoadSurface, PAVE, PAVE_ROW, PAVE_RAMP, CITY_TOP, inside as inPoly } from './roadgrade.js';
import { levelOut, inAirport, KEEP_ROAD } from './airportGround.js';

const RWY_HALF = 900, JGRADE = 0.2, MINOR_PIN = 3, SLAB_OVER = 0.08, SLAB_STEP = 2, SLAB_MISS = 0.06, SLAB_DEPTH = 4; // (SLAB_STEP, SLAB_MISS, SLAB_DEPTH: junctionMesh's corner slabs) // (JGRADE: the steepest a street may be left between two junctions' level boxes; MINOR_PIN: how far off a street's height the ground under a way off the street network may be for the way to be pinned to the street where they overlap, gradeReal; SLAB_OVER: the most a pavement slab's outer edge may stand over the ground there: else it comes down to it, #228 042034)


// evenly spaced points along a polyline
export function resample(pts, step, closed = false) {
  const src = closed ? [...pts, pts[0]] : pts;
  const out = [src[0].clone()]; let acc = 0;
  for (let i = 1; i < src.length; i++) {
    const a = src[i - 1], b = src[i], L = a.distanceTo(b); if (L < 1e-6) continue;
    let t = step - acc;
    while (t <= L) { out.push(a.clone().lerp(b, t / L)); t += step; }
    acc = L - (t - step);
  }
  if (closed && out.length > 1 && out.at(-1).distanceTo(out[0]) < step * 0.5) out.pop();
  if (!closed && out.at(-1).distanceTo(src.at(-1)) > step * 0.3) out.push(src.at(-1).clone());
  return out;
}

// Flatten the coarse heightfield under towns, then cut and fill the roads / rail into it.
export function flattenGrid(w, net) {
  const { N, step, half, H } = w;
  const flat = (p, radius, target) => {
    const i0 = Math.floor((p.x + half) / step), j0 = Math.floor((p.z + half) / step), rr = Math.ceil(radius / step) + 1;
    for (let j = j0 - rr; j <= j0 + rr + 1; j++) for (let i = i0 - rr; i <= i0 + rr + 1; i++) {
      if (i < 0 || j < 0 || i > N || j > N) continue;
      const d = Math.hypot(-half + i * step - p.x, -half + j * step - p.z);
      const t = 1 - smoothstep(radius * 0.55, radius * 1.4, d);
      const k = j * (N + 1) + i; H[k] = lerp(H[k], target, t);
    }
  };
  for (const t of net.towns) flat(t.c, 420 * t.size, t.h);
  carveGrid(w, w.layout ? allRoads(net).filter((rd) => !inLayout(w, rd)) : allRoads(net), H, N, step, 0.6, net.junctions); // (not a road the baked layout draws: see flattenHi)
}

// Same for the hi-res bake heights: what physics, placement and the near-camera ground use
export function flattenHi(w, net, Hh, R) {
  const st = w.size / R, W = R + 1, half = w.half;
  const flat = (p, radius, target) => {
    const i0 = Math.floor((p.x + half) / st), j0 = Math.floor((p.z + half) / st), rr = Math.ceil(radius * 1.4 / st) + 1;
    for (let j = j0 - rr; j <= j0 + rr; j++) for (let i = i0 - rr; i <= i0 + rr; i++) {
      if (i < 0 || j < 0 || i > R || j > R) continue;
      const d = Math.hypot(-half + i * st - p.x, -half + j * st - p.z);
      const t = 1 - smoothstep(radius * 0.6, radius * 1.4, d);
      if (t > 0) { const k = j * W + i; Hh[k] = lerp(Hh[k], target, t); }
    }
  };
  for (const t of net.towns) flat(t.c, 420 * t.size, t.h);
  // (with the baked layout, a road wholly in its baked chunks isn't carved into the fine grid: the layout draws and drives
  // there; the fine grid is seen there only before a chunk arrives. 1 s of New York's load, #371)
  carveGrid(w, w.layout ? allRoads(net).filter((rd) => !inLayout(w, rd)) : allRoads(net), Hh, R, st, 0.75, net.junctions);
}
const allRoads = (net) => [...net.roads, ...(net.rail ? [net.rail] : [])];
// whether a road lies wholly in the baked layout's chunks, with room either side for its carving (World.layoutAround; kept per road)
export const inLayout = (w, rd) => !!w.layout && (rd._lay ??= (() => { const m = rd.width / 2 + 50; for (const p of rd.pts) if (!w.layoutAround(p.x, p.z, m)) return false; return true; })()); // (50 m: past a street's carving and the city ground's reach, CITY_REACH)
// A city's open ground (the lots, plazas and pedestrian streets, the gaps between buildings and the strips between a
// building line and the pavement: whatever OpenStreetMap leaves paved, cover.png 0, that is no road) lies at the
// pavement's level, as a real city's does: not the raw heights, which the streets' grading left up to a metre or two
// below the kerbs (the "sunken lots": walls standing on a ledge above the ground, a car dropping off the pavement).
// Returns { L, t, R, st }: a grid (spacing st: every f-th vertex of the fine grid's, f making it 40 m or more; only the
// middle of a block reads it, RoadSurface.over has the ground beside a street) of the level such ground lies at, L, the
// streets' pavement top round it (inverse-distance weighted over the streets within CITY_REACH, so a block between
// two streets at different heights is a smooth slope from one to the other), and how much the ground there takes it,
// t: 1 on the paved ground, 0 on the parks, water, the levelled airport and stunt parks and anything more than a few
// metres off the streets (a cliff, a cutting). World.cityAt blends the fine grid's ground to it; sampleGrid stands on
// that (RoadSurface.over ramps the pavement up to it), so the near-camera ground mesh draws it and physics drives on
// it; the coarse patch further out keeps drawing the carved grid. Null away from a city.
export const CITY_REACH = 36; // m from a street's tarmac edge (the ground lies CITY_TOP over the tarmac, roadgrade.js)
export function cityGround(w, net, Hh, R, levelled = null) { // (levelled(x, z): ground something else has levelled, the stunt parks)
  const C = w.real?.cover; if (!w.loc.city || !C) return null;
  const f = Math.max(1, Math.round(40 / (w.size / R))), dR = Math.floor(R / f), st = (w.size / R) * f, W = dR + 1, HW = R + 1, half = w.half, wl = w.waterLevel, N = W * W;
  // which vertices are paved ground (looked at only where a street is near): bare in the land cover (no park, lawn or
  // wood), dry, off the airport's and the stunt parks' levelled ground. 0 not yet asked, 1 paved, 2 not
  const open = new Uint8Array(N), pb = w.loc.padBlend || 700, cn = C.n, ck = cn / C.size, cd = C.d;
  const sw = new Float32Array(N), sy = new Float32Array(N), dm = new Float32Array(N).fill(Infinity);
  // the streets' heights round each of them, inverse-distance weighted (not highways: an embankment or a cutting
  // beside them is real; not a bridge's deck or a tunnel), per straight run of a street
  const run = (A, B, hw) => {
    const dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1e-9, r = hw + CITY_REACH;
    const i0 = Math.max(0, Math.ceil((Math.min(A.x, B.x) - r + half) / st)), i1 = Math.min(dR, Math.floor((Math.max(A.x, B.x) + r + half) / st));
    const j0 = Math.max(0, Math.ceil((Math.min(A.z, B.z) - r + half) / st)), j1 = Math.min(dR, Math.floor((Math.max(A.z, B.z) + r + half) / st));
    for (let j = j0; j <= j1; j++) {
      const z = -half + j * st;
      for (let i = i0; i <= i1; i++) {
        const x = -half + i * st;
        let t = ((x - A.x) * dx + (z - A.z) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = A.x + dx * t - x, ez = A.z + dz * t - z, d = Math.sqrt(ex * ex + ez * ez) - hw; if (d > CITY_REACH) continue;
        const k = j * W + i;
        let o = open[k];
        if (!o) {
          const ci = Math.floor((x - C.x0) * ck), cj = Math.floor((z - C.z0) * ck), lo = levelOut(x, z);
          o = open[k] = Hh[j * f * HW + i * f] >= wl + 0.6 && ci >= 0 && cj >= 0 && ci < cn && cj < cn && cd[cj * cn + ci] === 0 && lo >= pb && !levelled?.(x, z) ? 1 : 2;
        }
        if (o !== 1) continue;
        const e = d > 1 ? d : 1, wt = 1 / (e * e);
        sw[k] += wt; sy[k] += wt * (A.y + (B.y - A.y) * t); if (d < dm[k]) dm[k] = d;
      }
    }
  };
  for (const rd of net.roads) {
    if (rd.kind === 'highway' || rd.baked || rd.tunnel || inLayout(w, rd)) continue; // (nor one the baked layout draws: its open ground is the layout's, #371)
    const P = rd.pts, n = P.length, hw = rd.width / 2, br = rd.bridge, tb = rd.tube;
    for (let i = 0, a = -1; i < n - 1; i++) {
      if ((br?.[i] && br?.[i + 1]) || tb?.[i] || tb?.[i + 1]) { a = -1; continue; }
      if (a < 0) a = i;
      // carry the run on while the next point stays within 0.3 m of its line and 0.1 m of its straight grade (under 120 m)
      if (i + 2 < n && !(br?.[i + 1] && br?.[i + 2]) && !tb?.[i + 2]) {
        const A = P[a], Q = P[i + 2], p = P[i + 1], ex = Q.x - A.x, ez = Q.z - A.z, L2 = ex * ex + ez * ez, c = (p.x - A.x) * ez - (p.z - A.z) * ex;
        if (L2 < 14400 && c * c < 0.09 * L2 && Math.abs(A.y + (Q.y - A.y) * (((p.x - A.x) * ex + (p.z - A.z) * ez) / L2) - p.y) < 0.1) continue;
      }
      run(P[a], P[i + 1], hw); a = -1;
    }
  }
  // the level (L) and how much of it the ground takes (t, 0..1: the rest is the fine grid's own)
  const L = new Float32Array(N), t = new Float32Array(N);
  for (let j = 0; j <= dR; j++) for (let i = 0; i <= dR; i++) {
    const k = j * W + i, h = Hh[j * f * HW + i * f]; L[k] = h; if (!sw[k]) continue;
    const l = sy[k] / sw[k] + CITY_TOP; L[k] = l; t[k] = (1 - smoothstep(CITY_REACH * 0.7, CITY_REACH, dm[k])) * (1 - smoothstep(2.5, 4, Math.abs(l - h)));
  }
  return { L, t, R: dR, st };
}
// embankment/cutting width beside a road on a heightfield of spacing st (physics and the skirt meshes)
export const skirtWidth = (st) => Math.min(60, st * 0.75 + 10);
// The road surface index World.sampleGrid / groundAt read (built once the fine heights are carved)
export function roadSurface(w, net) { return new RoadSurface(w, allRoads(net).filter((rd) => !inLayout(w, rd) || rd.bridge?.some(Boolean) || rd.tube?.some(Boolean)), skirtWidth(w.hStep), w.detailGrid()[1] * 1.45, net.junctions); } // (not a road the baked layout draws and drives, on the ground: decks and tubes are today's everywhere, #371)

// Real places: OSM roads get a profile too (smoothed, grade-limited, mapped bridges kept as straight decks), so they
// can be carved in and driven like the planned ones. Reads the raw fine heights (w.Hh0).
export function gradeReal(w, net, ground = null, shapes = true) { /* (ground: the layout's natural ground, world.js; else the raw fine grid. shapes: false, the caller works the junctions' shapes out once it's done with the network) */
  const city = !!w.loc.city;
  const roadK = new Map(net.roads.map((r, k) => [r, k]));
  const terr = ground || gridSampler(w, w.Hh0, w.hR0), wl = w.waterLevel;
  // Ways are graded longest first; each is pinned to the ways already done wherever it meets them (#228):
  //  - its own ends, on another way's line (OSM ways meet at shared nodes, but the resampled points are 8-16 m apart,
  //    so a T-junction's node rarely falls on a point);
  //  - another way's end on its line (a longer way that ends on this one: graded first, so this one meets it);
  //  - where it crosses another way's line at grade (an X junction whose node is neither way's end).
  // Bridge decks are left out of the crossings (an overpass), but their ends join like any road's.
  const C = 20, segs = new Map(), ends = new Map(), key = (x, z) => Math.floor(x / C) + ',' + Math.floor(z / C);
  const put = (M, k, v) => { let a = M.get(k); if (!a) M.set(k, (a = [])); a.push(v); };
  const near = (M, x, z, fn) => { const ci = Math.floor(x / C), cj = Math.floor(z / C); for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const v of M.get(i + ',' + j) || []) fn(v); };
  const SNAP = 3;
  const add = (rd) => {
    const P = rd.pts;
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i], b = P[i + 1], deck = !!(rd.bridge?.[i] && rd.bridge?.[i + 1]) || !!(rd.tube?.[i] || rd.tube?.[i + 1]), sg = { a, b, deck, rd }; // (a tunnel's tube: not on the ground either)
      const seen = new Set();
      for (let f = 0; f <= 1.0001; f += Math.min(1, C / 2 / Math.max(1, a.distanceTo(b)))) { const k = key(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f); if (!seen.has(k)) { seen.add(k); put(segs, k, sg); } }
    }
    for (const p of [P[0], P.at(-1)]) put(ends, key(p.x, p.z), p);
  };
  // the nearest point on a done way's line to p (within SNAP): its height there
  const onLine = (p) => {
    let bd = SNAP, y = null;
    near(segs, p.x, p.z, ({ a, b }) => {
      const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / L2, 0, 1);
      const d = Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z); if (d < bd) { bd = d; y = a.y + (b.y - a.y) * t; }
    });
    return y;
  };
  // the airport's landside road, out to the nearest real road (its own chain: graded with its gate pins)
  const gateRd = gateRoad(w, net.roads.filter((r) => !r.baked), { terr, wetAt: (x, z, h) => h < wl + 0.6 });
  if (gateRd) { Object.assign(gateRd, { real: true, bridge: gateRd.pts.map(() => false) }); net.roads.push(gateRd); }
  // junctions (roads.bin topology, realworld.js rd.jn): the first road graded through a node sets its height, every
  // other road through it is pinned there, at that exact point
  const nodeY = new Map(), setNodes = (q) => { for (const [j, nd] of q.jn || []) if (!nodeY.has(nd)) nodeY.set(nd, q.pts[j].y); };
  // (the spatial index of graded roads is only for roads without topology, other than the airport road, whose gate
  // and far end gatePins pins exactly: none at the real places today; building it was 0.4 s of New York's load)
  const index = net.roads.some((r) => (!r.jn && !r.gate && !r.baked) || r.minor), addI = (rd) => { if (index && !rd.minor) add(rd); }; // (and for the ways off the street network: the streets they overlap, below)
  for (const rd of net.roads) if (rd.baked) { rd.terr = Float32Array.from(rd.pts, (p) => terr(p.x, p.z)); rd.wet = new Uint8Array(rd.pts.length); addI(rd); setNodes(rd); } // bridges with a baked deck profile (realworld.js)
  // every other junction on the ground starts at the ground's height (the ground round it: a 9 m cross), so a road
  // graded off the ground (a street steeper than its grade, a cliff in the heights) can't carry that error through
  // its junctions to the rest of the network (#228: Palisades streets 27 m up). Junctions out on a bridge span are
  // left to the grading.
  // (and how wide the widest road through each junction is: every road crossing it is level for that half width
  // plus its verge either side, as a real junction is: no step where one road's grade meets the other's level
  // crossing, which was ~all the steps the road check found in New York)
  const nodeHW = new Map(); for (const rd of net.roads) if (!rd.minor) for (const [, nd] of rd.jn || []) nodeHW.set(nd, Math.max(nodeHW.get(nd) || 0, rd.width / 2));
  // (a node a street only passes through, there because a way off the street network joins it (rd.minor: an alley, a
  // pedestrian street): not a junction of the street's; the street is graded as if it weren't there and the minor way,
  // graded after every street, meets the street's height there)
  const carUse = new Map(); for (const rd of net.roads) if (!rd.minor) for (const [j, nd] of rd.jn || []) carUse.set(nd, (carUse.get(nd) || 0) + (j === 0 || j === rd.pts.length - 1 ? 2 : 1));
  const grounded = new Set();
  for (const rd of net.roads) if (!rd.baked) for (const [j, nd] of rd.jn || []) if ((!rd.bridge?.[j] && !rd.tunnel) || j === 0 || j === rd.pts.length - 1) grounded.add(nd); // (not out on a bridge, nor inside a tunnel; its ends, the portals, are on the ground)
  for (const rd of net.roads) if (!rd.baked) for (const [j, nd] of rd.jn || []) if (grounded.has(nd) && !nodeY.has(nd) && carUse.get(nd) !== 1) { const p = rd.pts[j]; nodeY.set(nd, Math.max(wl + 0.6, (terr(p.x, p.z) * 2 + terr(p.x + 9, p.z) + terr(p.x - 9, p.z) + terr(p.x, p.z + 9) + terr(p.x, p.z - 9)) / 6)); }
  // a junction is only made level (a box) where its neighbours along each arm can still be reached at a street's
  // grade from its mouth: on a steep street with a junction every 15-20 m, level boxes would leave a wall between
  // them (Bora Bora's hillside lanes); those junctions keep their roads' own grades (junctionShapes: a warped box)
  const boxes = junctionPlan(net.roads, city).filter((J) => J.ok), keep = new Map(boxes.flatMap((J) => J.nds.map((nd) => [nd, J])));
  // (a cluster of junction nodes, junctions.js: one junction, its nodes at one height, their middle's)
  for (const J of boxes) if (J.nds.length > 1 && J.nds.every((nd) => nodeY.has(nd))) { const y = J.nds.reduce((a, nd) => a + nodeY.get(nd), 0) / J.nds.length; for (const nd of J.nds) nodeY.set(nd, y); }
  const drop = (J) => { for (const nd of J.nds) keep.delete(nd); };
  const JN = new Map(), jnOf = (k) => { let m = JN.get(k); if (!m) JN.set(k, (m = jnAt(net.roads[k]))); return m; };
  for (const J of boxes) for (const A of J.arms) {
    const rd = net.roads[A.k], jm = jnOf(A.k);
    let e = A.j + A.dir; while (e > 0 && e < rd.pts.length - 1 && !jm.has(e)) e += A.dir;
    const fn = jm.get(e), y0 = nodeY.get(A.nd), y1 = fn != null ? nodeY.get(fn) : undefined; if (y0 == null || y1 == null) continue;
    const F = keep.get(fn), c2 = F?.arms.find((B) => B.k === A.k && B.j === e)?.c ?? 0, free = A.len - A.c - c2;
    if (Math.abs(y1 - y0) > JGRADE * Math.max(0, free) + 0.05) { drop(J); if (F) drop(F); }
  }
  // a level junction's box (junctions.js): a point on each arm at its mouth (where the box meets the arm's ribbon), the
  // profile level from the node out to it. (The other boxes' mouth points go in after grading, on their roads' own
  // grades: before it, points a metre apart changed how the profile was smoothed, a zigzag on Bora Bora's hill lanes.)
  insertMouths(net.roads, [...new Set(keep.values())]);
  const levelled = junctionPlan(net.roads, city).filter((J) => J.ok && keep.has(J.nd)), plan = new Map(levelled.flatMap((J) => J.nds.map((nd) => [nd, J])));
  // (the roads crossing a level junction's area at its height without a node there: level across it too)
  const through = insertThrough(net.roads, levelled, (J) => nodeY.get(J.nd), terr);
  for (const rd of chains(net.roads.filter((r) => !r.baked))) { // (longest first)
    const fixed = rd.bridge && rd.bridge.some(Boolean) ? rd.bridge.slice() : null, pins = [], level = [], P = rd.pts, n = P.length;
    const S = new Float64Array(n); for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
    if (rd.members.length === 1 && rd.members[0].rd.gate) pins.push(...gatePins(rd.members[0].rd)); // (gateRoad: its own chain, never reversed)
    const own = rd.minor ? rd.members.flatMap((m) => (m.rd.jn || []).map(([j]) => S[m.start + (m.rev ? m.rd.pts.length - 1 - j : j)])) : null; // (a way off the street network: where its own junctions are along it)
    for (const m of rd.members) { const k = m.rd.pts.length, mk = roadK.get(m.rd); for (const [j, nd] of m.rd.jn || []) if (nodeY.has(nd)) {
      const i = m.start + (m.rev ? k - 1 - j : j), y = nodeY.get(nd), c = (nodeHW.get(nd) || 0) + VERGE + 1, J = plan.get(nd);
      pins.push({ i, y });
      // (the level junction: out to each arm's mouth, where insertMouths put a point; without a box, the widest road's
      // half width and verge either side)
      if (fixed?.[i]) continue;
      if (J) { for (const A of [...J.arms, ...J.inner]) if (A.k === mk && A.j === j) { const sp = S[i] + (m.rev ? -A.dir : A.dir) * A.c; if (sp > 0 && sp < S[n - 1]) pins.push({ s: sp, y }); level.push([Math.min(S[i], sp), Math.max(S[i], sp), y]); } }
      else for (const sg of [-1, 1]) { const sp = S[i] + sg * c; if (sp > 0 && sp < S[n - 1] && !own?.some((o) => o !== S[i] && Math.abs(o - sp) < 2.1)) pins.push({ s: sp, y }); } // (not next to another of a way off the street network's close-set junctions (a car park's aisles): profileRoad would merge the two pins and lose the junction's)
    } }
    for (const m of rd.members) { const T = through.get(roadK.get(m.rd)); if (!T) continue; // (across a level junction it isn't one of: level with it)
      const k = m.rd.pts.length, Sl = along(m.rd.pts), at = (s) => { let j = 0; for (let q = 1; q < k; q++) if (Math.abs(Sl[q] - s) < Math.abs(Sl[j] - s)) j = q; return m.start + (m.rev ? k - 1 - j : j); };
      for (const { s0, s1, y } of T) { const a = at(s0), b = at(s1); if (fixed?.[a] || fixed?.[b]) continue; pins.push({ i: a, y }, { i: b, y }); level.push([Math.min(S[a], S[b]), Math.max(S[a], S[b]), y]); }
    }
    const topo = rd.members.every((m) => m.rd.jn) || (rd.members.length === 1 && rd.members[0].rd.gate); // (the airport road: gatePins) // (roads.bin roads: their junctions are known, nodeY pins them; ways that cross without sharing a node are an over- or underpass, not a junction)
    if (!topo) for (const i of [0, n - 1]) { const y = onLine(P[i]); if (y != null) pins.push({ i, y }); }
    // where its footprint overlaps a done way's on the ground (side by side: a divided road's two carriageways, a
    // slip road; the mouth of a junction), its centre line takes that way's height: the two are one surface there.
    // (A ramp climbing to an overpass right beside the carriageway it left gets pulled down too: the steep stretch
    // that leaves is a retaining wall the road meshes don't draw yet, #228.)
    // (a way off the street network does too where it overlaps a street without a junction there, if the ground isn't
    // metres off the street (a track on the hillside just above a road, a car park beside it): else the two footprints,
    // apart in height, meet in a step. Not near its own junctions: they hold it at their height)
    if (!topo || rd.minor) for (let i = 0; i < n; i++) {
      if (fixed?.[i] || (own && own.some((s) => Math.abs(s - S[i]) < 4))) continue;
      const p = P[i], hw = rd.width / 2 + VERGE; let bd = Infinity, y = null;
      near(segs, p.x, p.z, ({ a, b, deck, rd: q }) => {
        if (deck) return;
        const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / L2, 0, 1);
        const d = Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z); if (d < hw + q.width / 2 + VERGE && d < bd) { bd = d; y = a.y + (b.y - a.y) * t; }
      });
      if (y != null && !(rd.minor && Math.abs(terr(p.x, p.z) - y) > MINOR_PIN)) pins.push({ i, y });
    }
    if (!topo) for (let i = 0; i + 1 < n; i++) {
      const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz, L = Math.sqrt(L2); if (L < 1e-6) continue;
      const myDeck = !!(fixed?.[i] && fixed?.[i + 1]), mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, done = new Set();
      // done ways' ends on this segment
      near(ends, mid.x, mid.z, (q) => {
        if (done.has(q)) return; done.add(q);
        const t = ((q.x - a.x) * dx + (q.z - a.z) * dz) / L2; if (t < 0 || t > 1) return;
        if (Math.hypot(a.x + dx * t - q.x, a.z + dz * t - q.z) < SNAP) pins.push({ s: S[i] + t * L, y: q.y });
      });
      // crossings at grade
      if (myDeck) continue;
      near(segs, mid.x, mid.z, (sg) => {
        if (sg.deck || done.has(sg)) return; done.add(sg);
        const r = sg.a, q = sg.b, ex = q.x - r.x, ez = q.z - r.z, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) return;
        const t = ((r.x - a.x) * ez - (r.z - a.z) * ex) / den, u = ((r.x - a.x) * dz - (r.z - a.z) * dx) / den;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) pins.push({ s: S[i] + t * L, y: r.y + (q.y - r.y) * u });
      });
    }
    const under = rd.members.some((m) => m.rd.tunnel) ? Uint8Array.from(P, (p, i) => (rd.members.some((m) => m.rd.tunnel && i >= m.start && i < m.start + m.rd.pts.length) ? 1 : 0)) : null; // (a tunnel's points: under the ground)
    // (a tunnel's end the airport or a stunt site cut (realworld.js network): pinned at the ground there, so the road climbs
    // to it at the grade from down in the tunnel, and the tube's portal is where the cover's enough (#358))
    if (under) for (const m of rd.members) { const ce = m.rd.cutEnds, k = m.rd.pts.length; if (!ce) continue;
      for (const i of [ce[0] && m.start + (m.rev ? k - 1 : 0), ce[1] && m.start + (m.rev ? 0 : k - 1)]) if (i !== false) { under[i] = 0; pins.push({ i, y: terr(P[i].x, P[i].z) }); } }
    profileRoad(rd, { g: GRADE.real, terr, wetAt: () => false, wl, clear: 0, smooth: 2, bridges: false, fixed, pins, under });
    for (const [a, b, y] of level) for (let k = 0; k < n; k++) if (S[k] >= a - 0.01 && S[k] <= b + 0.01 && !fixed?.[k]) P[k].y = y; // (a junction's box: level from the node out to each mouth, the points between too)
    for (const m of rd.members) {
      const q = m.rd, k = q.pts.length, at = (j) => m.start + (m.rev ? k - 1 - j : j);
      q.terr = new Float32Array(k); q.wet = new Uint8Array(k); q.bridge = [];
      for (let j = 0; j < k; j++) { const a = at(j); q.pts[j].y = P[a].y; q.terr[j] = rd.terr[a]; q.wet[j] = rd.wet[a]; q.bridge.push(rd.bridge[a]); }
      if (q.tunnel) { // where the tunnel is a tube: 8 m of ground over it (less: an open cutting, carved), or below the water; one tube from the first such point to the last (no portals inside it)
        const o = q.width / 2 + 3, tb = q.pts.map((p, i) => { const a = q.pts[Math.max(0, i - 1)], b = q.pts[Math.min(q.pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, rx = -(b.z - a.z) / l * o, rz = (b.x - a.x) / l * o;
          return Math.min(terr(p.x, p.z), terr(p.x + rx, p.z + rz), terr(p.x - rx, p.z - rz)) - p.y > 8 || p.y < wl - 0.3; }), a = tb.indexOf(true), b = tb.lastIndexOf(true); // (the ground clears the tube either side too: no hillside inside the opening)
        q.tube = tb.map((_, i) => a >= 0 && i >= a && i <= b);
      }
      addI(q); setNodes(q);
    }
  }
  decksFromAbutments(net.roads);
  insertMouths(net.roads, junctionPlan(net.roads, city).filter((J) => J.ok && !keep.has(J.nd))); // (the warped boxes' mouths, on the graded profiles)
  if (shapes) net.junctions = junctionShapes(net.roads, city);
}
// A bridge's deck from the roads it joins (#358), not the ground under its ends: a straight line from the road's graded height
// just before it to just after it (where the bridge is a way of its own, the height there of the other ways at its end's
// node: the road on, a tunnel's mouth). The ground at a bridge's ends is the elevation data's, blurred over 14-20 m: on a
// cliff face at a tunnel's mouth, down in the cut a road bridges, at a gorge's floor; a deck from it stood metres off the
// road it carries (Lauterbrunnen -3,4: 6.5 m at its tunnel's mouth; -3,9: down at the railway it crosses). A deck baked over
// water (bake.py bridge_profiles: a suspended span's arch) keeps its profile unless an end is DECK_OFF m off the road there.
const DECK_OFF = 6, DECK_G = { highway: 0.05, main: 0.07, other: 0.1 };
function decksFromAbutments(roads) {
  const at = new Map(); for (const rd of roads) for (const [i, nd] of rd.jn || []) (at.get(nd) || at.set(nd, []).get(nd)).push([rd, i]);
  const nodeY = (rd, i) => { const nd = (rd.jn || []).find(([q]) => q === i)?.[1]; if (nd == null) return null; const ys = (at.get(nd) || []).filter(([r, j]) => r !== rd && !r.bridge?.[j] && !r.minor).map(([r, j]) => r.pts[j].y); return ys.length ? ys.reduce((s, y) => s + y, 0) / ys.length : null; };
  for (const rd of roads) { if (rd.closed || !rd.bridge?.some(Boolean)) continue; const P = rd.pts, n = P.length, B = rd.bridge;
    for (let a = 0; a < n; a++) { if (!B[a]) continue; let b = a; while (b + 1 < n && B[b + 1]) b++;
      const ia = a > 0 ? a - 1 : a, ib = b < n - 1 ? b + 1 : b, ya = a > 0 ? P[a - 1].y : nodeY(rd, a), yb = b < n - 1 ? P[b + 1].y : nodeY(rd, b);
      if (ya != null && yb != null && (!rd.baked || Math.abs(P[a].y - ya) > DECK_OFF || Math.abs(P[b].y - yb) > DECK_OFF)) {
        const S = [0]; for (let k = ia + 1; k <= ib; k++) S.push(S[S.length - 1] + Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z)); const L = S[S.length - 1] || 1;
        // (no steeper than DECK_G for its class: its higher end held, its lower one raised, and the road on from there ramps up to
        // it (the layout's solve, its grade, over as long as it needs): not a bridge pitched down to meet a road far below its other end)
        const g = DECK_G[rd.kind] ?? DECK_G.other; let y0 = ya, y1 = yb; if (Math.abs(y1 - y0) > g * L) { if (y0 > y1) y1 = y0 - g * L; else y0 = y1 - g * L; }
        for (let k = a; k <= b; k++) P[k].y = y0 + (y1 - y0) * S[k - ia] / L; }
      a = b; } }
}
// OSM splits a road into ways at every tag change (a bridge, a speed limit, a name): where exactly two ways meet end
// to end they are one road, graded as one chain (#228: two long ways graded apart, then a 15 m way between them
// left 17 m to climb). Returns the chains, longest first: { pts (the ways' own points, the shared node once), bridge,
// width, members: [{ rd, start (its first point's index in the chain), rev (it runs backwards along the chain) }] }.
function chains(ways) {
  const ek = (p, r) => Math.round(p.x * 2) + ',' + Math.round(p.z * 2) + (r.minor ? 'm' : ''), at = new Map(); // (the ways off the street network chain among themselves: a street and an alley are not one road)
  for (const r of ways) for (const e of [0, 1]) { if (r.gate) continue; const k = ek(e ? r.pts.at(-1) : r.pts[0], r); if (!at.has(k)) at.set(k, []); at.get(k).push({ r, e }); }
  const next = (r, e) => { const L = at.get(ek(e ? r.pts.at(-1) : r.pts[0], r)); return L?.length === 2 ? L.find((o) => o.r !== r) ?? null : null; }; // (a way's own two ends meeting: a loop, left alone)
  const used = new Set(), out = [];
  for (const r0 of ways) {
    if (used.has(r0)) continue;
    // back to the chain's first way: e is the end it starts from
    let r = r0, e = 0; const seen = new Set([r0]);
    for (;;) { const o = next(r, e); if (!o || seen.has(o.r) || used.has(o.r)) break; seen.add(o.r); r = o.r; e = 1 - o.e; }
    const mem = []; let from = e;
    for (;;) {
      used.add(r); mem.push({ rd: r, rev: from === 1 });
      const o = next(r, 1 - from); if (!o || used.has(o.r)) break;
      r = o.r; from = o.e;
    }
    const pts = [], bridge = []; let width = Infinity;
    for (const m of mem) {
      const P = m.rev ? m.rd.pts.slice().reverse() : m.rd.pts, B = m.rd.bridge ? (m.rev ? m.rd.bridge.slice().reverse() : m.rd.bridge) : P.map(() => false);
      m.start = pts.length ? pts.length - 1 : 0; width = Math.min(width, m.rd.width);
      if (pts.length) { bridge[bridge.length - 1] = bridge.at(-1) && B[0]; P.slice(1).forEach((p) => pts.push(p)); B.slice(1).forEach((b) => bridge.push(!!b)); }
      else { P.forEach((p) => pts.push(p)); B.forEach((b) => bridge.push(!!b)); }
    }
    out.push({ pts, bridge, width, members: mem, minor: !!r0.minor });
  }
  return out.sort((a, b) => (a.minor ? 1 : 0) - (b.minor ? 1 : 0) || b.pts.length - a.pts.length); // (the ways off the street network last: they meet the streets' heights)
}
// Paint fields / road verges into the baked albedo at texel (x,z). Returns a colour or null.
export function makePainter(w, net) {
  const cell = 300, grid = new Map();
  const add = (key, item) => { if (!grid.has(key)) grid.set(key, []); grid.get(key).push(item); };
  for (const f of net.fields) {
    const R = Math.max(f.sx, f.sz) * 1.5;
    for (let gx = Math.floor((f.x - R) / cell); gx <= Math.floor((f.x + R) / cell); gx++) for (let gz = Math.floor((f.z - R) / cell); gz <= Math.floor((f.z + R) / cell); gz++) add(gx + ',' + gz, { f });
  }
  for (const rd of [...net.roads, ...(net.rail ? [net.rail] : [])]) rd.pts.forEach((p, i) => { if (i % 2 === 0 && !rd.bridge?.[i] && !rd.tube?.[i]) add(Math.floor(p.x / cell) + ',' + Math.floor(p.z / cell), { p, w: rd.width, rail: rd === net.rail }); });
  const tmp = new THREE.Color();
  return (x, z, c) => {
    const items = grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)); if (!items) return;
    for (const it of items) {
      if (it.f) {
        const f = it.f, dx = x - f.x, dz = z - f.z;
        if (f.pivot) {
          const d = Math.hypot(dx, dz); if (d > f.sx) continue;
          const ring = Math.sin(d / f.stripe * 2) * 0.5 + 0.5;
          tmp.copy(f.c1).lerp(f.c2, ring * 0.6); c.lerp(tmp, 0.9 * smoothstep(f.sx, f.sx - 6, d));
        } else {
          const ca = Math.cos(f.ang), sa = Math.sin(f.ang), u = dx * ca + dz * sa, v = -dx * sa + dz * ca;
          if (Math.abs(u) > f.sx || Math.abs(v) > f.sz) continue;
          const rows = Math.sin(u / f.stripe * Math.PI) * 0.5 + 0.5;
          tmp.copy(f.c1).lerp(f.c2, rows); c.lerp(tmp, 0.88);
          if (Math.abs(u) > f.sx - 3 || Math.abs(v) > f.sz - 3) c.multiplyScalar(0.8); // hedgerow edge
        }
      } else {
        const d = Math.hypot(x - it.p.x, z - it.p.z), half = it.w * 0.5;
        if (d < half + 4) c.lerp(tmp.set(it.rail ? 0x5a5048 : 0x6e6a60), (1 - smoothstep(half, half + 4, d)) * 0.8);
      }
    }
  };
}

// ---------------- meshes ----------------
function roadTexture(kind) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = kind === 'rail' ? '#5b5249' : '#3b3c3f'; g.fillRect(0, 0, 128, 256);
  const img = g.getImageData(0, 0, 128, 256); for (let i = 0; i < img.data.length; i += 4) { const k = (Math.random() - 0.5) * (kind === 'rail' ? 50 : 22); img.data[i] += k; img.data[i + 1] += k; img.data[i + 2] += k; } g.putImageData(img, 0, 0);
  if (kind === 'rail') {
    g.fillStyle = '#4a3a2c'; for (let y = 4; y < 256; y += 21) g.fillRect(16, y, 96, 9); // sleepers
  } else {
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(34, 0, 10, 256); g.fillRect(84, 0, 10, 256); // tyre wear
    g.fillStyle = '#d9d9d2';
    if (kind !== 'street') { g.fillRect(5, 0, 4, 256); g.fillRect(119, 0, 4, 256); }
    g.fillStyle = kind === 'highway' ? '#e8c547' : '#d9d9d2';
    if (kind === 'highway') { g.fillRect(60, 0, 3, 256); g.fillRect(65, 0, 3, 256); }
    else if (kind === 'main') g.fillRect(62, 0, 4, 140);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function buildRoadMeshes(w, net) {
  const group = new THREE.Group();
  const mats = {};
  const mat = (kind) => mats[kind] || (mats[kind] = new THREE.MeshStandardMaterial({ map: roadTexture(kind), roughness: kind === 'rail' ? 1 : 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }));
  const verge = new THREE.MeshStandardMaterial({ color: 0x4a4538, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.8, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8b9097, metalness: 0.9, roughness: 0.35 });
  // Lazy tiles (#228: every road of a real place, ~54k in New York, took ~22 s to mesh up front): each road and bridge
  // belongs to the TILE-metre square its first point is in, and a square's meshes (merged per material: few draw
  // calls) are only built when the camera comes near (group.userData.update: nearest first, a few ms a frame; while
  // the flight loads, all of those near the start at once). Elsewhere than a city every square is built in the end
  // (the roads show from the air); a city's are drawn out to ROAD_D (the ground photo shows the roads beyond).
  const chunk = w.loc.roads?.chunk, TILE = chunk || 2000;
  let pending = null;
  const add = (material, g) => { let e = pending.get(material); if (!e) pending.set(material, (e = [])); e.push(g); };
  const frame = (P, i, closed) => { // unit direction and right vector at point i
    const n = P.length, a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const d = new THREE.Vector3().subVectors(b, a).setY(0).normalize(); return [d, new THREE.Vector3(-d.z, 0, d.x)];
  };
  // a strip across the road at every point: rows of lateral offsets (heights from hf(i, x, z, off)), quads only on
  // the segments seg(i) allows
  // (offs: the same for every row, or per row: offs(i) -> offsets. Rows of different lengths are zipped together
  // by their offsets: no cracks where a road's ribbon goes from two vertices across to more)
  const strip = (rd, offs, hf, seg, material, uvf, gap = -1, info = null, pt4 = null) => { // gap: a column left open (the verges either side of the tarmac); info: rinfo for every vertex, pt4: rjunc per point (roadSurface.js)
    const P = rd.pts, n = P.length, closed = !!rd.closed, pos = [], uv = [], idx = [], ri = [], rj = [], rowOf = typeof offs === 'function' ? offs : () => offs;
    let dist = 0, o0 = 0, prev = null;
    for (let k = 0; k <= (closed ? n : n - 1); k++) {
      const i = k % n, p = P[i], [, rt] = frame(P, i, closed), row = rowOf(i), m = row.length, o = pos.length / 3;
      if (k > 0) dist += P[i].distanceTo(P[(i - 1 + n) % n]);
      for (let c = 0; c < m; c++) { const x = p.x + rt.x * row[c], z = p.z + rt.z * row[c]; pos.push(x, hf(i, x, z, row[c], c), z); uv.push(...uvf(c, dist, row[c])); if (info) ri.push(...info); if (pt4) rj.push(pt4[i * 4], pt4[i * 4 + 1], pt4[i * 4 + 2], pt4[i * 4 + 3]); }
      if (k > 0 && seg((k - 1) % n)) {
        if (prev.length === m) { for (let c = 0; c < m - 1; c++) if (c !== gap) idx.push(o0 + c, o0 + c + 1, o + c, o0 + c + 1, o + c + 1, o + c); }
        else for (let a = 0, b = 0; a < prev.length - 1 || b < m - 1;) { // zip: advance along whichever row's next vertex is nearer the start
          if (b >= m - 1 || (a < prev.length - 1 && prev[a + 1] <= row[b + 1])) { idx.push(o0 + a, o0 + a + 1, o + b); a++; } else { idx.push(o0 + a, o + b + 1, o + b); b++; }
        }
      }
      o0 = o; prev = row;
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (info) g.setAttribute('rinfo', new THREE.Float32BufferAttribute(ri, 3)); if (pt4) g.setAttribute('rjunc', new THREE.Float32BufferAttribute(rj, 4)); g.setIndex(idx); g.computeVertexNormals();
    add(material, g);
  };
  const isBr = (rd, i) => !!(rd.bridge?.[i] && rd.bridge?.[(i + 1) % rd.pts.length]);
  // embankment skirts: the ground the physics sees just off the road (World.sampleGrid), drawn with the terrain's own
  // material where the baked grid is too coarse to show it (only there)
  const skirtMat = new THREE.MeshStandardMaterial({ roughness: w.patchMat.roughness, metalness: 0 }); // (not clone(): that JSON-copies userData, the terrain textures)
  Object.assign(skirtMat, { onBeforeCompile: w.patchMat.onBeforeCompile, defines: w.patchMat.defines, userData: w.patchMat.userData, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  // (a bridge's abutment or pier standing on another way's carriageway or over a tube (a carriageway's bridge starting over the
  // other's tunnel carried out under it, layout/tubes.js underRoads, #358): none there, the deck's end on the tube's cover)
  // (every road's footprint on the ground (and a railway's on its bed, OpenStreetMap's: no pier on its track, #358) by FG m
  // cell: made in slices by the first tile built, feetGen (the whole map at once was ~0.6 s of New York's first frame, #371))
  const FG = 20, fk = (gx, gz) => gx * 1e5 + gz; let footGrid = null;
  const putSeg = (r, i, a, b) => { for (let gx = Math.floor(Math.min(a.x, b.x) / FG); gx <= Math.floor(Math.max(a.x, b.x) / FG); gx++) for (let gz = Math.floor(Math.min(a.z, b.z) / FG); gz <= Math.floor(Math.max(a.z, b.z) / FG); gz++) { const k = fk(gx, gz); let c = footGrid.get(k); if (!c) footGrid.set(k, (c = [])); c.push(r, i); } };
  const feetGen = function* () { if (footGrid) return; const G = new Map(); footGrid = G; let n = 0;
    for (const r of net.roads) { for (let i = 0; i + 1 < r.pts.length; i++) { if (r.bridge?.[i] && r.bridge?.[i + 1]) continue; putSeg(r, i, r.pts[i], r.pts[i + 1]); } if (++n % 2000 === 0) { footGrid = null; yield; if (footGrid?.done) return; footGrid = G; } }
    for (const e of w.real?.osm?.rails || []) { const f = e[2]; if (e[1] || e[4] || !f) continue; for (let k = 0; k + 3 < f.length; k += 2) { const a = { x: f[k], z: f[k + 1], y: -Infinity }, b = { x: f[k + 2], z: f[k + 3], y: -Infinity }; putSeg({ width: 6, pts: [a, b] }, 0, a, b); } }
    footGrid = G; footGrid.done = true; };
  const feet = () => { if (!footGrid?.done) { footGrid = null; const g = feetGen(); while (!g.next().done); } return footGrid; };
  const onOther = (rd, x, z, y, pad) => { const c = feet().get(fk(Math.floor(x / FG), Math.floor(z / FG))) || []; for (let q = 0; q < c.length; q += 2) { const r = c[q], i = c[q + 1]; if (r === rd) continue; const a = r.pts[i], b = r.pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)), tube = r.tube?.[i] && r.tube?.[i + 1];
      if (a.y + (b.y - a.y) * t < y - 2 && Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < r.width / 2 + (tube ? 1.2 : 0) + pad) return true; } return false; };
  const ABUT_DOWN = 0.08; // m: a deck's top and its abutments' under its carriageway (the layout's, or today's tarmac on it)
  const SW = skirtWidth(w.hStep), meshH = (x, z) => { const fx = (x + w.half) / w.hStep, fz = (z + w.half) / w.hStep; return fx >= 0 && fz >= 0 && fx < w.hR && fz < w.hR ? w.triAt(w.Hh, w.hR + 1, fx, fz) : w.sampleCoarse(x, z); };
  // (only off a city, only the main roads, only where the grid is half a metre or more off: near the camera the ground
  // detail mesh, World.updateDetail, draws the embankments exactly. #251 drew them for every street: 4.9M triangles
  // in New York, two thirds of its road meshes)
  const skirtsOn = !w.loc.city, SKIRT_MIN = 0.4;
  const skirts = (rd) => {
    if (!skirtsOn || rd.minor || (rd.kind === 'street' && rd.real)) return;
    const P = rd.pts, n = P.length, hw = rd.width / 2 + VERGE, rows = [0, 1.5, 4, 8, 13, 20, 30, 42, 60].filter((o) => o < SW).concat([SW]);
    const need = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (rd.bridge?.[i] || rd.tube?.[i]) continue;
      const p = P[i], [, rt] = frame(P, i, rd.closed);
      for (const s of [-1, 1]) for (const o of rows) { const x = p.x + rt.x * (hw + o) * s, z = p.z + rt.z * (hw + o) * s; if (Math.abs(w.sampleGrid(x, z) - meshH(x, z)) > SKIRT_MIN) { need[i] = 1; break; } }
    }
    const ok = (i) => !isBr(rd, i) && (need[i] || need[(i + 1) % n] || need[(i - 1 + n) % n] || need[(i + 2) % n]);
    for (const s of [-1, 1]) {
      const offs = (s < 0 ? rows.slice().reverse() : rows).map((o) => s * (hw + o));
      strip(rd, offs, (i, x, z) => w.sampleGrid(x, z), ok, skirtMat, (c, d) => [c, d]); // (from the road's edge, where its shoulder meets it: surf)
    }
  };
  // the tarmac and its gravel shoulders (roadSurface.js): uv in metres (across, along), rinfo = half width, what is
  // painted on it, a seed
  const region = REGION[w.loc.id] || 'ch', city = !!w.loc.roads?.chunk, tarmac = tarmacMaterial(region, { city: !!w.loc.city }), shoulder = shoulderMaterial(region);
  const sidewalk = w.loc.city ? sidewalkMaterial() : null; // (a city's streets: kerbs and pavements)
  const deckTarmac = w.layout ? tarmacMaterial(region, { city: !!w.loc.city, layout: true }) : null; // (decks' and tubes' tarmac: not clipped by the layout, #294)
  // the ways off the street network (rd.minor) and the plazas (net.areas): paving, gravel, or the tarmac with nothing
  // painted on it (an alley); made only for the surfaces this place has
  const used = new Set([...net.roads.filter((r) => r.minor).map((r) => r.surf || 0), ...(net.areas || []).map((a) => a.surf || 0)]);
  const paths = used.has(1) || used.has(2) ? pathMaterial(region) : null, pathMat = (sf) => (sf === 1 || sf === 2 ? paths : tarmac);
  let J0 = null; const J = new Proxy([], { get: (t, k) => (J0 ??= net.roads.some((r) => r.jn) ? junctionsFromNodes(net.roads, region, city, net.junctions) : findJunctions(net.roads, region, city))[k] }); // (each road's junctions: worked out when the first tile is built, #371)
  // where a road lies on the ground its surface is the ground physics drives on (World.sampleGrid), not its own profile:
  // where two roads' footprints overlap (side by side at different heights, a slip road, the mouth of a junction)
  // that is one surface, blended between them (RoadSurface.blend), and a ribbon at its own profile sank under it: the
  // ground showed through the road (#228). On a bridge deck or in a tunnel's tube: its own profile.
  const surf = (jp, i, x, z) => (jp.bridge[i] || jp.tube[i] ? jp.pts[i].y : w.sampleGrid(x, z));
  // That blend is a ramp a few metres across, and a ribbon two vertices wide and 8 m between rows cut under it (the
  // ground through the road again): where another road's footprint overlaps this one and the ground is more than MISS
  // metres above what the ribbon would draw, those segments get a row every REFINE metres and a column every REFINE
  // metres across the tarmac (the rows either side zipped to them). Elsewhere (most of every road) as before. What is
  // left under MISS, the detail mesh lies under (World.updateDetail).
  const RS = w.roadSurf, REFINE = 4, MISS = 0.1;
  // mark[i]: the segment from point i to the next is refined. Where another road's footprint reaches into this one's
  // (cheap: RoadSurface's own overlap record), the ground is sampled across the segment and compared with what the
  // two-vertex ribbon would draw.
  const overlaps = (jp, hw) => {
    const P = jp.pts, n = P.length, last = jp.closed ? n : n - 1, ov = new Uint8Array(n), mark = new Uint8Array(n), E = new Float64Array(n * 4); let any = false;
    if (!RS) return null;
    for (let i = 0; i < n; i++) {
      if (jp.bridge[i] || jp.tube[i]) continue;
      const [, rt] = frame(P, i, jp.closed);
      for (const s of [-1, 1]) { const o = (hw + VERGE - 0.3) * s; if (RS.q(P[i].x + rt.x * o, P[i].z + rt.z * o) && RS.nIn > 1) ov[i] = 1; } // (two roads' footprints: this one's and another's)
      E[i * 4] = rt.x; E[i * 4 + 1] = rt.z;
    }
    for (let i = 0; i < last; i++) {
      const j = (i + 1) % n; if (!(ov[i] || ov[j]) || jp.bridge[i] || jp.bridge[j] || jp.tube[i] || jp.tube[j]) continue;
      const A = P[i], B = P[j], ax = E[i * 4], az = E[i * 4 + 1], bx = E[j * 4], bz = E[j * 4 + 1];
      const at = (t, o) => { const xa = A.x + ax * o, za = A.z + az * o; return [xa + (B.x + bx * o - xa) * t, za + (B.z + bz * o - za) * t]; };
      const g = (t, o) => { const [x, z] = at(t, o); return w.sampleGrid(x, z); };
      const v0 = g(0, -hw), v1 = g(0, hw), v2 = g(1, -hw), v3 = g(1, hw);
      seg: for (const t of [0, 0.25, 0.5, 0.75]) for (const f of [0, 0.25, 0.5, 0.75, 1]) {
        const r = t + f <= 1 ? v0 + (v2 - v0) * t + (v1 - v0) * f : v3 + (v1 - v3) * (1 - t) + (v2 - v3) * (1 - f);
        if (g(t, -hw + 2 * hw * f) - r > MISS) { mark[i] = 1; any = true; break seg; }
      }
    }
    return any ? mark : null;
  };
  // jp with rows every REFINE metres along the marked segments
  const refine = (jp, mark) => {
    const P = jp.pts, n = P.length, last = jp.closed ? n : n - 1, rj = jp.rjunc, out = { pts: [], bridge: [], tube: [], rjunc: [], fine: [], closed: jp.closed };
    for (let i = 0; i < n; i++) {
      out.pts.push(P[i]); out.bridge.push(jp.bridge[i]); out.tube.push(jp.tube[i]); out.rjunc.push(rj[i * 4], rj[i * 4 + 1], rj[i * 4 + 2], rj[i * 4 + 3]);
      out.fine.push(!!(mark[i] || (i > 0 || jp.closed) && mark[(i - 1 + n) % n])); // (a row of a refined segment: as many columns as its rows)
      if (i >= last) continue;
      const j = (i + 1) % n, L = Math.hypot(P[j].x - P[i].x, P[j].z - P[i].z), m = Math.ceil(L / REFINE);
      if (!mark[i] || m < 2) continue;
      for (let s = 1; s < m; s++) { const t = s / m; out.pts.push(P[i].clone().lerp(P[j], t)); out.bridge.push(false); out.tube.push(false); out.fine.push(true); out.rjunc.push(rj[i * 4] + (rj[j * 4] - rj[i * 4]) * t, rj[i * 4 + 1] + (rj[j * 4 + 1] - rj[i * 4 + 1]) * t, rj[i * 4 + 2], rj[i * 4 + 3]); }
    }
    return out;
  };
  // a way off the street network: one ribbon on the ground, flush, no kerbs, shoulders or
  // markings, under a street's tarmac where it meets one (the street's pavement runs on across its mouth, as at a
  // driveway: junctions.js leaves these out of the junctions)
  const minorMesh = (rd, k) => {
    const hw = rd.width / 2, jp = junctionPoints(rd, J[k]), m = pathMat(rd.surf || 0), info = [hw, m === tarmac ? 32 : rd.surf, (k * 7.31) % 97]; // (the tarmac's style 32: nothing painted, one lane; pathMaterial's look)
    strip(jp, [-hw, hw], (i, x, z) => surf(jp, i, x, z) + MINOR_LIFT, () => true, m, (c, d, o) => [o, d], -1, info, jp.rjunc);
  };
  // A road passing through a junction's box without being one of its roads (a carriageway alongside, a street whose
  // node is just beyond): over the box physics is the box (RoadSurface), which a two-vertex ribbon 16 m between rows
  // can't follow; its segments across a box are refined (rows and columns every REFINE metres, on the ground there).
  const BC = 64, bcell = new Map(), bkey = (i, j) => i * 65536 + j;
  for (const B of net.junctions || []) { const [x0, z0, x1, z1] = B.bb; for (let i = Math.floor(x0 / BC); i <= Math.floor(x1 / BC); i++) for (let j = Math.floor(z0 / BC); j <= Math.floor(z1 / BC); j++) { let L = bcell.get(bkey(i, j)); if (!L) bcell.set(bkey(i, j), (L = [])); L.push(B); } }
  const boxMark = (jp, k, hw) => {
    const P = jp.pts, n = P.length, last = jp.closed ? n : n - 1, r = hw + VERGE; let mark = null;
    for (let i = 0; i < last; i++) {
      const a = P[i], b = P[(i + 1) % n]; if ((jp.bridge[i] && jp.bridge[(i + 1) % n]) || jp.tube[i]) continue;
      const x0 = Math.min(a.x, b.x) - r, x1 = Math.max(a.x, b.x) + r, z0 = Math.min(a.z, b.z) - r, z1 = Math.max(a.z, b.z) + r;
      for (let ci = Math.floor(x0 / BC); ci <= Math.floor(x1 / BC) && !mark?.[i]; ci++) for (let cj = Math.floor(z0 / BC); cj <= Math.floor(z1 / BC); cj++) {
        if ((bcell.get(bkey(ci, cj)) || []).some((B) => !B.ks.has(k) && B.bb[0] < x1 && B.bb[2] > x0 && B.bb[1] < z1 && B.bb[3] > z0 && segNearPoly(a, b, r, B.box))) { (mark ??= new Uint8Array(n))[i] = 1; break; }
      }
    }
    return mark;
  };
  const orMark = (a, b) => { if (!a || !b) return a || b; for (let i = 0; i < a.length; i++) a[i] |= b[i]; return a; };
  const roadMesh = (rd, k) => {
    if (rd.minor) return minorMesh(rd, k);
    const hw = rd.width / 2, info = [hw, roadStyle(region, rd, city), (k * 7.31) % 97], jp0 = junctionPoints(rd, J[k]), mark = orMark(w.loc.city ? null : overlaps(jp0, hw), boxMark(jp0, k, hw)), // (not a city's: New York's every junction mouth, +1.4M triangles; its gentle streets are covered by the detail mesh lying under them, World.updateDetail)
      jp = mark ? refine(jp0, mark) : jp0;
    const nc = Math.ceil(2 * hw / REFINE), fine = Array.from({ length: nc + 1 }, (_, c) => -hw + 2 * hw * c / nc), two = [-hw, hw], cols = mark ? (i) => (jp.fine[i] ? fine : two) : two;
    const lift = TARMAC_LIFT[rd.kind] ?? 0.04; // (the tarmac's: below)
    // (the segments inside a junction's box, out to its mouth: not drawn at all. The shaders cut the ribbon off at the
    // mouth, rjunc; whole segments inside it were ~40 triangles a junction drawn only to be discarded)
    const rj = jp.rjunc, inBox = (q, s, side = 12) => { const c = rj[q * 4 + 2 + s]; return c > 0.5 && Math.floor(c / 16) % 2 === 1 && (c % 32 & side) > 0 && rj[q * 4 + s] <= Math.floor(c / 32) / RJ_Q + 0.61; };
    const open = (i, side = 12) => { const j = (i + 1) % jp.pts.length; return !((inBox(i, 1, side) && inBox(j, 1, side)) || (inBox(i, 0, side) && inBox(j, 0, side)) || (inBox(i, 1, side) && inBox(j, 0, side))); }; // (side: a pavement's, 4 its +x side, 8 its -x: it carries on past a T on the far side)
    if (!w.loc.city || rd.kind === 'highway') strip(jp, [-hw - VERGE, -hw, hw, hw + VERGE], (i, x, z) => surf(jp, i, x, z), (i) => !isBr(jp, i) && !(jp.tube[i] && jp.tube[(i + 1) % jp.pts.length]) && open(i), shoulder, (c, d, o) => [o, d], 1, info, jp.rjunc);
    // a city street's pavements: the kerb's face (15 cm up from the gutter) and the slabs out to the building line
    if (sidewalk && rd.kind !== 'highway' && !rd.baked) {
      // (the kerb and its granite band at the road's height at the kerb; the slab from there out to the building line,
      // level with it unless the ground at its edge (sampleGrid: beside a lone street the slabs' top, roadgrade.js CITY_TOP;
      // where two streets meet at different heights, the open ground blended between them, #228 042034) is higher (it rises
      // to it) or more than SLAB_OVER lower (it comes down to it): so the slab never hangs over the ground or sinks into it)
      const W = PAVE[rd.kind] ?? 3.5, kc = new Float64Array(jp.pts.length * 2).fill(NaN), kerb = (i, x, z, o) => { const s = i * 2 + (o > 0 ? 1 : 0); if (Number.isNaN(kc[s])) { const p = jp.pts[i], f = hw / Math.abs(o); kc[s] = surf(jp, i, p.x + (x - p.x) * f, p.z + (z - p.z) * f); } return kc[s]; };
      const edge = (i, x, z, o) => { const t = kerb(i, x, z, o) + lift + 0.15; if (jp.bridge[i] || jp.tube[i]) return t; const g = w.sampleGrid(x, z) + 0.01; return Math.min(Math.max(t, g), g + SLAB_OVER); };
      // (the slabs: level from the kerb's top out to where the ground under them stops rising, roadgrade.js PAVE_RAMP,
      // then down to the ground at the outer edge; a wide pavement needs no column between (it would lie in the same
      // plane), a narrow one keeps its 0.35 m column where the slope starts. The kerb's faces are their own strips, KERB:
      // drawn near only, the tile's sidewalk mesh's last indices, see buildTile; separate vertices at the kerb's edge, so
      // no normal is smeared from the face over the slab)
      // (and a wide pavement's middle column, where the ramp under it ends, held to the ground as its outer edge is:
      // where another street's slabs or embankment meet this one's at another height, #228, the slab's level part hung
      // over the ground there)
      const wide = W > VERGE + PAVE_RAMP + 0.3, R = wide ? [hw, hw + VERGE + PAVE_RAMP, hw + W] : [hw, hw + 0.35, hw + W], E = R.length - 1;
      const top = (i, x, z, o) => kerb(i, x, z, o) + lift + 0.15, ok = (i) => !isBr(jp, i) && !(jp.tube[i] && jp.tube[(i + 1) % jp.pts.length]);
      const okR = (i) => ok(i) && open(i, 4), okL = (i) => ok(i) && open(i, 8);
      strip(jp, R, (i, x, z, o, c) => (c === E || (wide && c > 0) ? edge(i, x, z, o) : top(i, x, z, o)), okR, sidewalk, (c, d, o) => [o, d], -1, info, jp.rjunc);
      strip(jp, R.map((o) => -o).reverse(), (i, x, z, o, c) => (c === 0 || (wide && c < E) ? edge(i, x, z, o) : top(i, x, z, o)), okL, sidewalk, (c, d, o) => [o, d], -1, info, jp.rjunc);
      strip(jp, [hw, hw], (i, x, z, o, c) => kerb(i, x, z, o) + lift + (c === 0 ? 0 : 0.15), okR, KERB, (c, d, o) => [o, d], -1, info, jp.rjunc);
      strip(jp, [-hw, -hw], (i, x, z, o, c) => kerb(i, x, z, o) + lift + (c === 1 ? 0 : 0.15), okL, KERB, (c, d, o) => [o, d], -1, info, jp.rjunc);
    }
    // (lifted over every shoulder, and the bigger road over the smaller: where two lie on one surface, side by side or
    // at a junction's mouth, the major one's tarmac and markings show, not the other's gravel or edge line)
    if (!deckTarmac) strip(jp, cols, (i, x, z) => surf(jp, i, x, z) + lift, open, tarmac, (c, d, o) => [o, d], -1, info, jp.rjunc);
    else { // (a baked layout chunk draws the ground's roads, not a deck's or a tube's: those keep today's, at the profile the layout meets, #294)
      const offSeg = (i) => isBr(jp, i) || !!(jp.tube[i] && jp.tube[(i + 1) % jp.pts.length]);
      strip(jp, cols, (i, x, z) => surf(jp, i, x, z) + lift, (i) => open(i) && !offSeg(i), tarmac, (c, d, o) => [o, d], -1, info, jp.rjunc);
      strip(jp, cols, (i, x, z) => surf(jp, i, x, z) + lift, (i) => open(i) && offSeg(i), deckTarmac, (c, d, o) => [o, d], -1, info, jp.rjunc);
    }
    skirts(rd);
  };
  const tileOf = (p) => Math.floor(p.x / TILE) + ',' + Math.floor(p.z / TILE), tiles = new Map();
  const tile = (key) => { let t = tiles.get(key); if (!t) { const [i, j] = key.split(',').map(Number); tiles.set(key, (t = { key, x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, roads: [], built: false, meshes: [] })); } return t; };
  net.roads.forEach((rd, k) => tile(tileOf(rd.pts[0])).roads.push(k));
  for (const A of net.areas || []) (tile(tileOf({ x: (A.bb[0] + A.bb[2]) / 2, z: (A.bb[1] + A.bb[3]) / 2 })).plazas ??= []).push(A);
  for (const B of net.junctions || []) (tile(tileOf(B)).juncs ??= []).push(B);
  // a junction's box (junctions.js): one level slab of tarmac over the junction, out to its arms' mouths and round the
  // kerbs' corners (the arms' ribbons stop at the mouths: rjunc's box flag); in a city the corner pavements, with their
  // kerb, between the arms' pavements. Plain tarmac: no markings in the box (rinfo: a half width it never reaches,
  // no style; rjunc: no junction).
  const NOJ = [1e4, 1e4, 0, 0];
  // (a tile's boxes, and its corner pavements, go into one geometry each: merged with its roads' per material)
  const acc = () => ({ pos: [], uv: [], ri: [], rj: [], idx: [] }), accGeo = (A, material) => {
    if (!A.idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(A.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(A.uv, 2)); g.setAttribute('rinfo', new THREE.Float32BufferAttribute(A.ri, 3)); g.setAttribute('rjunc', new THREE.Float32BufferAttribute(A.rj, 4));
    g.setIndex(A.idx); g.computeVertexNormals(); add(material, g);
  };
  let jBox = null, jPave = null;
  const junctionMesh = (B, seed) => {
    const nv = B.vtx.length / 2, o = jBox.pos.length / 3;
    for (let q = 0; q < nv; q++) { const x = B.vtx[q * 2], z = B.vtx[q * 2 + 1]; jBox.pos.push(x, B.hy[q] + B.lift[q], z); jBox.uv.push(x - B.x, z - B.z); jBox.ri.push(1e4, 0, seed); jBox.rj.push(...NOJ); }
    for (const t of B.tris) jBox.idx.push(o + t);
    if (!sidewalk) return;
    for (const R0 of B.pave) { // rows round the kerb: the kerb's face (from the gutter up 15 cm), then the slabs out to the building line (the granite band: the shader's, uv)
      // (more rows where the ground along the building line leaves the straight line between two rows' outer edges by
      // more than SLAB_MISS: one at the worst spot, then again either side of it, down to SLAB_STEP * 1.5 apart; #228,
      // the slab hung over the ground or sank into it between its rows. Not a street's own slabs: there it was ~1 row
      // in 3, +45% pavement triangles)
      const ex = (x, z, t) => { const g = w.sampleGrid(x, z) + 0.01; return Math.min(Math.max(t, g), g + SLAB_OVER); };
      let R = R0;
      for (let q = R0.length / PAVE_ROW - 2, more = null; q >= 0; q--) {
        const a = q * PAVE_ROW, b = a + PAVE_ROW, L = Math.hypot(R0[b + 2] - R0[a + 2], R0[b + 3] - R0[a + 3]); if (L < SLAB_STEP * 1.5) continue;
        const ya = R0[a + 4] + R0[a + 7] + 0.15, yb = R0[b + 4] + R0[b + 7] + 0.15, E = (t) => ex(R0[a + 2] + (R0[b + 2] - R0[a + 2]) * t, R0[a + 3] + (R0[b + 3] - R0[a + 3]) * t, ya + (yb - ya) * t), memo = new Map(), Em = (t) => { let v = memo.get(t); if (v === undefined) memo.set(t, (v = E(t))); return v; }, ts = [];
        const split = (t0, t1, depth) => { if ((t1 - t0) * L < SLAB_STEP * 1.5 || depth > SLAB_DEPTH) return; let worst = SLAB_MISS, tw = -1;
          for (const u of [0.25, 0.5, 0.75]) { const t = t0 + (t1 - t0) * u, d = Math.abs(Em(t) - (Em(t0) + (Em(t1) - Em(t0)) * u)); if (d > worst) { worst = d; tw = t; } }
          if (tw < 0) return; split(t0, tw, depth + 1); ts.push(tw); split(tw, t1, depth + 1); };
        split(0, 1, 0); if (!ts.length) continue;
        if (!more) more = Array.from(R0);
        const ins = []; for (const t of ts) for (let f = 0; f < PAVE_ROW; f++) ins.push(R0[a + f] + (R0[b + f] - R0[a + f]) * t);
        more.splice(b, 0, ...ins); R = more;
      }
      // (level out to where the ground under them stops rising, roadgrade.js PAVE_RAMP, as a street's own slabs; its
      // outer edge on the ground) (rows: roadgrade.js PAVE_ROW, kerb x, z, building line x, z, y, v, hw, lift)
      const o2 = jPave.pos.length / 3, M = VERGE + PAVE_RAMP, nr = R.length / PAVE_ROW;
      let mid = false; for (let e = 0; e < R.length && !mid; e += PAVE_ROW) mid = Math.hypot(R[e + 2] - R[e], R[e + 3] - R[e + 1]) > M + 0.3;
      const m = mid ? 4 : 3;
      for (let q = 0; q < nr; q++) {
        const e = q * PAVE_ROW, kx = R[e], kz = R[e + 1], ox = R[e + 2], oz = R[e + 3], v = R[e + 5], hw = R[e + 6];
        const dx = ox - kx, dz = oz - kz, W = Math.hypot(dx, dz) || 1, y = R[e + 4] + R[e + 7], g = w.sampleGrid(ox, oz) + 0.01, yo = Math.min(Math.max(y + 0.15, g), g + SLAB_OVER);
        for (const [d, h] of mid ? [[0, 0], [0, 0.15], [Math.min(M, W * 0.8), 0.15], [W, 0.15]] : [[0, 0], [0, 0.15], [W, 0.15]]) { const px = kx + dx * d / W, pz = kz + dz * d / W; jPave.pos.push(px, d === W ? yo : d > 0 ? ex(px, pz, y + h) : y + h, pz); jPave.uv.push(hw + d, v); jPave.ri.push(hw, 0, seed); jPave.rj.push(...NOJ); }
        if (q) { const a = o2 + (q - 1) * m, b = o2 + q * m; for (let c = 0; c < m - 1; c++) jPave.idx.push(a + c, b + c, a + c + 1, a + c + 1, b + c, b + c + 1); } // (facing up, the kerb's face towards the road)
      }
    }
  };
  // a plaza (a pedestrian area, a square): its outline filled, cut into PLAZA_CELL squares (each square's piece of the
  // outline, triangulated) so it lies on the ground's slopes; neighbouring pieces share their edges' points exactly
  const plazaMesh = (A) => {
    const r = A.ring, n = r.length / 2, C = PLAZA_CELL, [x0, z0, x1, z1] = A.bb, pos = [], uv = [], ri = [], idx = [], seed = (Math.abs(r[0] * 0.37 + r[1] * 0.11) % 97);
    const ring = []; for (let i = 0; i < n; i++) ring.push([r[i * 2], r[i * 2 + 1]]);
    const clip = (P, ax, az, nx, nz) => { const out = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], dp = (p[0] - ax) * nx + (p[1] - az) * nz, dq = (q[0] - ax) * nx + (q[1] - az) * nz; if (dp >= 0) out.push(p); if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } return out; };
    for (let cz = Math.floor(z0 / C) * C; cz < z1; cz += C) for (let cx = Math.floor(x0 / C) * C; cx < x1; cx += C) {
      let P = clip(ring, cx, 0, 1, 0); P = clip(P, cx + C, 0, -1, 0); P = clip(P, 0, cz, 0, 1); P = clip(P, 0, cz + C, 0, -1);
      if (P.length < 3) continue;
      // (a concave outline can leave a piece that runs along the cell's edge and back: triangulated as a shape, which
      // drops the zero-area slivers)
      const tris = THREE.ShapeUtils.triangulateShape(P.map(([x, z]) => new THREE.Vector2(x, z)), []), o = pos.length / 3;
      for (const [x, z] of P) { pos.push(x, w.sampleGrid(x, z) + MINOR_LIFT, z); uv.push(x, z); ri.push(1e4, A.surf || 32, seed); }
      for (const [a, b, c] of tris) { const up = (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]) < 0; idx.push(o + a, o + (up ? b : c), o + (up ? c : b)); } // (facing up: clockwise in x, z)
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('rinfo', new THREE.Float32BufferAttribute(ri, 3)); g.setIndex(idx); g.computeVertexNormals();
    const nv = pos.length / 3, rj = new Float32Array(nv * 4); for (let v = 0; v < nv; v++) rj[v * 4] = rj[v * 4 + 1] = 1e4; g.setAttribute('rjunc', new THREE.BufferAttribute(rj, 4)); // (no junction)
    add(pathMat(A.surf ?? 1), g);
  };
  let bridgeGeos = [];
  const railGeos = [];
  // bridges: a deck slab with parapets, piers down to the ground or river bed, and abutments at both ends
  const brAt = new Map(), brKey = (p) => Math.round(p.x * 2) + ',' + Math.round(p.z * 2); for (const r of net.roads) { const n = r.pts.length; if (!r.bridge) continue; for (let i = 0; i < n; i++) if ((i > 0 && r.bridge[i - 1] && r.bridge[i]) || (i + 1 < n && r.bridge[i] && r.bridge[i + 1])) { const k = brKey(r.pts[i]); (brAt.get(k) || brAt.set(k, []).get(k)).push(r); } }
  const brOn = (rd, p) => (brAt.get(brKey(p)) || []).some((r) => r !== rd); // (another way's deck goes on from point p)
  // (where the deck goes on into another way's at an end of this one: the line across there the bisector of the two, the same
  // from both sides, so the two slabs meet with no wedge open on the bend's outside, #358 -2,-1; as mesh.js the decks' tarmac)
  const jointRight = (rd, i) => { const P = rd.pts, n = P.length; if (rd.closed || (i !== 0 && i !== n - 1) || n < 2) return null; const o = (brAt.get(brKey(P[i])) || []).filter((r) => r !== rd); if (o.length !== 1) return null;
    const Q = o[0].pts, m = Q.length, k = Math.hypot(Q[0].x - P[i].x, Q[0].z - P[i].z) < Math.hypot(Q[m - 1].x - P[i].x, Q[m - 1].z - P[i].z) ? 0 : m - 1, q = Q[k === 0 ? 1 : m - 2], oth = P[i === 0 ? 1 : n - 2];
    const ox = P[i].x - q.x, oz = P[i].z - q.z, ol = Math.hypot(ox, oz) || 1, sx = i === 0 ? oth.x - P[i].x : P[i].x - oth.x, sz = i === 0 ? oth.z - P[i].z : P[i].z - oth.z, sl = Math.hypot(sx, sz) || 1; /* (the other's way into the joint; this road's own way, along its points) */
    const tx = (i === 0 ? ox / ol : -ox / ol) + sx / sl, tz = (i === 0 ? oz / ol : -oz / ol) + sz / sl, tl = Math.hypot(tx, tz); if (tl < 1e-6) return null; return new THREE.Vector3(-tz / tl, 0, tx / tl); };
  // (a deck's side facing a twin's deck alongside it (layout/tubes.js twinDecks: the two carriageways bridged as one): no side
  // face or parapet there, only on the pair's outer edges; walls stood in the median, #358 -2,-1 pins 7, 11)
  const brSegs = new Map(), TBC = 20, tbk = (i, j) => i * 100003 + j; for (const r of net.roads) { if (!r.bridge || r.kind === 'rail') continue; const P = r.pts; for (let i = 0; i + 1 < P.length; i++) { if (!(r.bridge[i] && r.bridge[i + 1])) continue; const a = P[i], b = P[i + 1], pad = r.width / 2 + 2; /* (its slab's reach: a point beside it can fall in a cell its centre line doesn't) */
    for (let gi = Math.floor((Math.min(a.x, b.x) - pad) / TBC); gi <= Math.floor((Math.max(a.x, b.x) + pad) / TBC); gi++) for (let gj = Math.floor((Math.min(a.z, b.z) - pad) / TBC); gj <= Math.floor((Math.max(a.z, b.z) + pad) / TBC); gj++) (brSegs.get(tbk(gi, gj)) || brSegs.set(tbk(gi, gj), []).get(tbk(gi, gj))).push([r, a, b]); } }
  const twinSide = (rd, x, z, ux, uz, cx, cz) => { for (const [r, a, b] of brSegs.get(tbk(Math.floor(x / TBC), Math.floor(z / TBC))) || []) { if (r === rd) continue; const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1e-9; if (Math.abs((dx * ux + dz * uz) / L) < 0.87) continue;
    const t = ((x - a.x) * dx + (z - a.z) * dz) / (L * L); if (t < -0.02 || t > 1.02) continue; if (Math.abs((x - a.x) * dz - (z - a.z) * dx) / L <= r.width / 2 + 1) return Math.abs((cx - a.x) * dz - (cz - a.z) * dx) / L; } return 0; }; /* (a point inside another deck's slab, that deck along this one: -> the twin's centre line's distance from (cx, cz), this deck's own; else 0) */
  const bridgeMesh = (rd) => {
    const P = rd.pts, n = P.length, closed = !!rd.closed; if (!rd.bridge?.some(Boolean)) return;
    const hw = rd.width / 2 + 1, decks = new Map(); let pos = null; // (deck triangles per chunk square: see bridgeAdd)
    const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    let runLen = 0;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      if (!isBr(rd, i)) { runLen = 0; continue; }
      const j = (i + 1) % n, A = P[i], B = P[j], ra = jointRight(rd, i) || frame(P, i, closed)[1], rb = jointRight(rd, j) || frame(P, j, closed)[1];
      const dk = chunk ? Math.floor(A.x / chunk) + ',' + Math.floor(A.z / chunk) : ''; pos = decks.get(dk); if (!pos) decks.set(dk, (pos = []));
      const at = (p, r, o, dy) => [p.x + r.x * o, p.y + dy, p.z + r.z * o];
      // deck: top, both sides, underside (the tarmac ribbon lies on top)
      const mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2, sl = Math.hypot(B.x - A.x, B.z - A.z) || 1, sux = (B.x - A.x) / sl, suz = (B.z - A.z) / sl;
      /* (a side facing a twin's deck: the slab out to the line midway between the two, no further: the two slabs' tops at their own
         heights overlapped across the median, the higher one's standing over the other's tarmac, a pale strip along it, #358 pin 6) */
      const tw = [-1, 1].map((s) => twinSide(rd, mx - suz * (hw + 0.5) * s, mz + sux * (hw + 0.5) * s, sux, suz, mx, mz)), hL = tw[0] ? Math.min(hw, tw[0] / 2) : hw, hR = tw[1] ? Math.min(hw, tw[1] / 2) : hw;
      quad(at(A, ra, -hL, -ABUT_DOWN), at(A, ra, hR, -ABUT_DOWN), at(B, rb, hR, -ABUT_DOWN), at(B, rb, -hL, -ABUT_DOWN)); /* (the deck's top just under its carriageway: no flicker with it) */
      for (const s of [-1, 1]) {
        const o = hw * s; if (tw[(s + 1) / 2]) continue; /* (the twin's deck there: the pair's inside) */
        quad(at(A, ra, o, -1.4), at(B, rb, o, -1.4), at(B, rb, o, 1.0), at(A, ra, o, 1.0)); // outer face + parapet
        quad(at(A, ra, o - 0.3 * s, 1.0), at(B, rb, o - 0.3 * s, 1.0), at(B, rb, o - 0.3 * s, -0.01), at(A, ra, o - 0.3 * s, -0.01)); // parapet inner face
        quad(at(A, ra, o, 1.0), at(B, rb, o, 1.0), at(B, rb, o - 0.3 * s, 1.0), at(A, ra, o - 0.3 * s, 1.0)); // parapet top
      }
      quad(at(A, ra, hR, -1.4), at(A, ra, -hL, -1.4), at(B, rb, -hL, -1.4), at(B, rb, hR, -1.4));
      // piers every ~32 m where the deck is clear of the ground; abutments where a span starts or ends
      runLen += A.distanceTo(B);
      const start = !isBr(rd, (i - 1 + n) % n) || (!closed && i === 0), end = !isBr(rd, j) || (!closed && j === n - 1);
      for (const [p, r, isEnd] of [[A, ra, start], [B, rb, end]]) {
        const bed = Math.min(w.sampleGrid(p.x, p.z), meshH(p.x, p.z)) - 1.5, ht = p.y - 1.4 - bed;
        if (isEnd) { const q = p === A ? B : A, ql = Math.hypot(q.x - p.x, q.z - p.z) || 1, ix = (q.x - p.x) / ql * 1.25, iz = (q.z - p.z) / ql * 1.25; /* (the box wholly under the deck, its outer face on the deck's end: the bridge's terminus is where the road meets it, nothing of it out over the approach; centred on the end, its top stood proud of the approach as it fell away, #358 -2,-1 pin 1) */
          /* (its top under the deck's lowest over the box's length, not level with the end: a deck dipping just inside its end had the
             box's flat top through its tarmac, a concrete band across it; and on a twin's side no wider than the slab, #358 pin 6) */
          const st = p === A ? 1 : -1; let yMin = p.y, run = 0; for (let k = p === A ? i : j; ; k += st) { const k2 = k + st; if (k2 < 0 || k2 >= n || !rd.bridge?.[k2]) break; const a = P[k], b = P[k2], l = Math.hypot(b.x - a.x, b.z - a.z); if (run + l >= 2.5) { yMin = Math.min(yMin, a.y + (b.y - a.y) * (2.5 - run) / (l || 1)); break; } yMin = Math.min(yMin, b.y); run += l; }
          const wL = tw[0] ? hL : hw + 0.2, wR = tw[1] ? hR : hw + 0.2, bh = yMin - ABUT_DOWN - bed, sh = (wR - wL) / 2;
          if (ht > 0.2 && bh > 0.2 && !brOn(rd, p) && !onOther(rd, p.x, p.z, p.y, hw)) bridgeGeos.push(new THREE.BoxGeometry(wL + wR, bh, 2.5).rotateY(Math.atan2(-r.z, r.x)).translate(p.x + ix + r.x * sh, bed + bh / 2, p.z + iz + r.z * sh)); continue; } /* (not where the deck goes on into another way's (OSM splits a bridge, tubes.js span): no terminus there) */ /* (its top a hand's breadth under the road: not a concrete band across the carriageway where the road meets the deck, #358 d9) */
        if (p !== B || runLen < 32 || ht < 2.5 || end || rd.span?.[j]) continue; // (no piers under a suspended span)
        runLen = 0;
        const yaw = Math.atan2(-r.z, r.x);
        bridgeGeos.push(new THREE.BoxGeometry(hw * 2 - 0.5, 1.2, 2.2).rotateY(yaw).translate(p.x, p.y - 2.0, p.z)); // pier cap
        for (const s of [-1, 1]) { const cx = p.x + r.x * hw * 0.5 * s, cz = p.z + r.z * hw * 0.5 * s; if (onOther(rd, cx, cz, p.y, 1)) continue; const cb = Math.min(w.sampleGrid(cx, cz), meshH(cx, cz)) - 1.5, ch = p.y - 2.6 - cb; if (ch > 0.5) bridgeGeos.push(new THREE.CylinderGeometry(0.75, 0.95, ch, 10).translate(cx, cb + ch / 2, cz)); }
      }
    }
    for (const dp of decks.values()) if (dp.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); bridgeGeos.push(g); }
  };
  if (net.rail) bridgeMesh(net.rail);
  // street lamps (glow at night): per tile, built and culled with it (#251: on Low every street of New York got
  // posts, ~7M triangles in one instanced mesh). Not on a real place's minor streets (its scenery has its own), not on
  // highways or mountain roads.
  const lampMat = new THREE.PointsMaterial({ size: 3, color: new THREE.Color(3.2, 2.2, 1.1), map: glow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  group.userData.lampMat = lampMat;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8a8e94, metalness: 0.6, roughness: 0.45 });
  const poleGeo = mergeGeometries([new THREE.CylinderGeometry(0.07, 0.12, 7.4, 6).translate(0, 3.5, 0), new THREE.BoxGeometry(0.08, 0.08, 1.5).translate(0, 7.15, 0.65), new THREE.BoxGeometry(0.28, 0.12, 0.6).translate(0, 7.05, 1.25)].map((g) => g.toNonIndexed()));
  const lampsFor = (rd, lamps, poles, jn = []) => { // (jn: the road's junctions, J[k]: no post within a junction's clearance, out in the crossing road)
    if (rd.kind === 'highway' || rd.mountain || rd.minor || (rd.kind === 'street' && (rd.real || w.qName !== 'low'))) return;
    const every = rd.kind === 'street' ? 4 : 6;
    let at = 0; // (metres along the road)
    rd.pts.forEach((p, i) => { if (i) at += Math.hypot(p.x - rd.pts[i - 1].x, p.z - rd.pts[i - 1].z); if (i % every || jn.some((j) => Math.abs(j.s - at) < j.r + 1.5)) return; const a = rd.pts[Math.max(0, i - 1)], b = rd.pts[Math.min(rd.pts.length - 1, i + 1)], d = new THREE.Vector3().subVectors(b, a).setY(0).normalize(); const s = (i / every) % 2 ? 1 : -1; const off = rd.bridge?.[i] ? rd.width / 2 + 0.6 : rd.width / 2 + 1.5; let x = p.x - d.z * off * s, z = p.z + d.x * off * s;
      const L = !rd.bridge?.[i] && w.layout?.on ? w.layout.edgeAt(x, z, off + 4) : null; if (L && Math.abs(L.d - (L.hw + 1.5)) > 0.5) { x = L.px + L.nx * (L.hw + 1.5); z = L.pz + L.nz * (L.hw + 1.5); } // (a baked layout chunk, #294: 1.5 m past its kerb)
      const gy = rd.bridge?.[i] ? p.y + 1 : w.sampleGrid(x, z); lamps.push(x + d.z * 1.2 * s, gy + 7, z - d.x * 1.2 * s); poles.push(x, gy, z, Math.atan2(d.z * s, -d.x * s)); });
  };
  const lampMeshes = (lamps, poles, t) => {
    if (!poles.length) return;
    const pm = new THREE.InstancedMesh(poleGeo, poleMat, poles.length / 4), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < poles.length / 4; k++) pm.setMatrixAt(k, m4.compose(new THREE.Vector3(poles[k * 4], poles[k * 4 + 1] - 0.2, poles[k * 4 + 2]), q.setFromAxisAngle(up, poles[k * 4 + 3]), one));
    pm.castShadow = w.qName === 'high' || w.qName === 'ultra'; pm.computeBoundingSphere(); group.add(pm); t.meshes.push(pm); t.poles = pm;
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3)); const pt = new THREE.Points(lg, lampMat); group.add(pt); t.meshes.push(pt); t.lampObjs = [pm, pt]; t.lampPoles = poles;
  };
  // a baked layout chunk's surface arrived (#294): the lamps of the tiles built over it placed again on it
  const inBox = (P, b) => { for (let k = 0; k < P.length; k += 4) if (P[k] > b.x0 - 8 && P[k] < b.x1 + 8 && P[k + 2] > b.z0 - 8 && P[k + 2] < b.z1 + 8) return true; return false; }; // (a lamp moved onto the kerb can cross into it)
  w.layout?.onActive((b) => { for (const t of all) { if (!t.built || !t.lampPoles || !inBox(t.lampPoles, b)) continue;
    const vis = t.poles?.visible ?? true; for (const o of t.lampObjs || []) { group.remove(o); t.meshes.splice(t.meshes.indexOf(o), 1); if (o.isPoints) o.geometry.dispose(); else o.dispose(); } t.lampObjs = null; t.poles = null;
    const lamps = [], poles = []; for (const k of t.roads) if (!net.roads[k].tunnel) lampsFor(net.roads[k], lamps, poles, J[k]); lampMeshes(lamps, poles, t); if (t.poles) t.poles.visible = vis; } });
  // tunnels: the tube (walls and a vault over the road, lined; a strip of lights along its crown) where there's
  // ground or water over it, and a concrete portal (a headwall round the opening) where it goes in
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x6e6c66, emissive: 0x2a2924, roughness: 0.9, side: THREE.DoubleSide }); // (lined; lit from within: the light strip)
  const tubeLight = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.9, 1.3), toneMapped: false });
  let tubeGeos = [], lightGeos = [];
  const tubeEndKey = (p) => Math.round(p.x * 2) + ',' + Math.round(p.z * 2), tubeEnds = new Map(); for (const r of net.roads) { const n = r.pts.length; if (!r.tube || n < 2) continue; for (const [i, j] of [[0, 1], [n - 1, n - 2]]) if (r.tube[i] && r.tube[j]) { const k = tubeEndKey(r.pts[i]); tubeEnds.set(k, (tubeEnds.get(k) || 0) + 1); } } /* (a tube going on from one way into the next at their node (layout/tubes.js underRoads): no mouth there) */
  const tubeMesh = (rd) => {
    if (!rd.tube?.some(Boolean)) return;
    const onward = (k) => (k === 0 || k === rd.pts.length - 1) && (tubeEnds.get(tubeEndKey(rd.pts[k])) || 0) > 1;
    const P = rd.pts, n = P.length, hw = rd.width / 2 + 1.2, H = 5.6, pos = [], lit = [];
    const quad = (A, a, b, c, d) => A.push(...a, ...b, ...c, ...a, ...c, ...d);
    // (a mouth's headwall oblique to the road, layout/tubes.js headwalls (rd.skew: phi at its point): the tube's sides end on
    // its line, each side o out moved into the hill by o tan(phi), its +v side (-dz, dx), into the hill (dx, dz))
    const skewAt = (k, other) => { const phi = rd.skew?.get(k); if (!phi) return null; const p = P[k], q = P[other], l = Math.hypot(q.x - p.x, q.z - p.z) || 1, dx = (q.x - p.x) / l, dz = (q.z - p.z) / l; return { phi, dx, dz, nx: -dz, nz: dx }; };
    const sh = (S, r, o) => { if (!S) return [0, 0]; const s = Math.sign(r.x * S.nx + r.z * S.nz) || 1, m = s * o * Math.tan(S.phi); return [S.dx * m, S.dz * m]; };
    let shA = null, shB = null;
    const at = (p, r, o, dy) => { const S = p === P_A ? shA : p === P_B ? shB : null, [mx, mz] = sh(S, r, o); return [p.x + r.x * o + mx, p.y + dy, p.z + r.z * o + mz]; };
    let P_A = null, P_B = null;
    for (let i = 0; i + 1 < n; i++) {
      if (!(rd.tube[i] && rd.tube[i + 1])) continue;
      const A = P[i], B = P[i + 1], [, ra] = frame(P, i, false), [, rb] = frame(P, i + 1, false);
      P_A = A; P_B = B; shA = i === 0 || !rd.tube[i - 1] ? skewAt(i, i + 1) : null; shB = i + 2 >= n || !rd.tube[i + 2] ? skewAt(i + 1, i) : null;
      { const e = rd.width / 2, KH = 0.2; for (const sd of [-1, 1]) { quad(pos, at(A, ra, e * sd, -0.3), at(B, rb, e * sd, -0.3), at(B, rb, e * sd, KH), at(A, ra, e * sd, KH)); quad(pos, at(A, ra, e * sd, KH), at(B, rb, e * sd, KH), at(B, rb, hw * sd, KH), at(A, ra, hw * sd, KH));
        for (const [p, r, out] of [[A, ra, (i === 0 || !rd.tube[i - 1]) && !onward(i)], [B, rb, (i + 2 >= n || !rd.tube[i + 2]) && !onward(i + 1)]]) if (out) quad(pos, at(p, r, e * sd, -0.3), at(p, r, hw * sd, -0.3), at(p, r, hw * sd, KH), at(p, r, e * sd, KH)); } /* (its end at a mouth closed) */
        for (const [p, r, out] of [[A, ra, (i === 0 || !rd.tube[i - 1]) && !onward(i)], [B, rb, (i + 2 >= n || !rd.tube[i + 2]) && !onward(i + 1)]]) if (out) { const ax = -r.z * 0.6, az = r.x * 0.6, c = (o, s) => { const q = at(p, r, o, -0.06); return [q[0] + ax * s, q[1], q[2] + az * s]; }; quad(pos, c(-hw, -1), c(hw, -1), c(hw, 1), c(-hw, 1)); } } /* (and a plate under the floor across the mouth: the layout's road meets the tube's there, no hairline onto the sky) */ /* (a walkway each side, the road's edge to the tube's wall: no open strip there onto the ground's underside, #358) */
      for (const sd of [-1, 1]) { quad(pos, at(A, ra, hw * sd, -0.3), at(B, rb, hw * sd, -0.3), at(B, rb, hw * sd, H * 0.8), at(A, ra, hw * sd, H * 0.8)); quad(pos, at(A, ra, hw * sd, H * 0.8), at(B, rb, hw * sd, H * 0.8), at(B, rb, hw * 0.55 * sd, H), at(A, ra, hw * 0.55 * sd, H)); }
      quad(pos, at(A, ra, -hw * 0.55, H), at(B, rb, -hw * 0.55, H), at(B, rb, hw * 0.55, H), at(A, ra, hw * 0.55, H));
      quad(lit, at(A, ra, -0.25, H - 0.05), at(A, ra, 0.25, H - 0.05), at(B, rb, 0.25, H - 0.05), at(B, rb, -0.25, H - 0.05));
      // the portals: where the tube begins or ends, a headwall facing out with the opening in it
      for (const [p, r, out] of [[A, ra, (i === 0 || !rd.tube[i - 1]) && !onward(i)], [B, rb, (i + 2 >= n || !rd.tube[i + 2]) && !onward(i + 1)]]) {
        if (!out) continue;
        if (w.layout?.index.has(Math.floor(p.x / w.layout.size) + ',' + Math.floor(p.z / w.layout.size))) continue; /* (in a baked chunk the layout draws the headwall, its top from the ground there: draw.js railBuffers, rules.js portalsOf) */
        const S = p === A ? shA : shB, c = S ? Math.cos(S.phi) : 1, sg = S ? Math.sign(r.x * S.nx + r.z * S.nz) || 1 : 1, hx = S ? sg * (S.nx * c + S.dx * Math.sin(S.phi)) : r.x, hz = S ? sg * (S.nz * c + S.dz * Math.sin(S.phi)) : r.z; // (along the headwall's line, as r: oblique, its widths o across the road, o / cos(phi) along it)
        const W = hw + 1, top = H + 0.5, t = 0.7, d = new THREE.Vector3(-r.z, 0, r.x), wall = (o0, o1, y0, y1) => { const g = new THREE.BoxGeometry((o1 - o0) / c, y1 - y0, t); g.rotateY(Math.atan2(hx, hz) + Math.PI / 2); g.translate(p.x + hx * (o0 + o1) / 2 / c, p.y + (y0 + y1) / 2, p.z + hz * (o0 + o1) / 2 / c); tubeGeos.push(g); };
        const foot = w.layout ? 12 : 3; // (down to 3 m under the road: the baked layout's ground beside a portal can lie a little under it, rules.js PORTAL_*; with the layout on, 12 m (PORTAL_FOOT): a retaining wall where the ground beside lies far under the road)
        wall(-W, -hw, -foot, top); wall(hw, W, -foot, top); wall(-hw, hw, H, top); void d;
        if (w.layout) wall(-hw, hw, -2, -0.05); // (and a sill under the floor across the mouth, rules.js SILL: a surface behind it a little under the floor meets it)
      }
    }
    if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); tubeGeos.push(g); }
    if (lit.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lit, 3)); lightGeos.push(g); }
  };
  // building a tile: its roads' ribbons, shoulders, skirts and bridges, merged per material
  const KERB_D = DETAIL_D[w.qName] ?? 1000, POLE_D = KERB_D * 2, WALK_D = KERB_D * 3;
  const D = ROAD_D[w.qName] ?? 10000, warm = new Set([tarmac, shoulder, skirtMat, concrete, poleMat, tubeMat, tubeLight, ...[sidewalk, paths, deckTarmac].filter(Boolean)]);
  w.layout?.clip(tarmac, shoulder, skirtMat, sidewalk, paths, deckTarmac); // (inside a baked layout chunk the layout draws the roads, #294; a deck's and a tube's carriageway too, mesh.js, #358)
  // (inside a baked layout chunk the layout draws the ground's roads, its junctions and plazas, decks' carriageways too:
  // today's there are clipped (above), seen only from past the layout's reach (it fetches chunks within LOAD_D of the
  // camera; road tiles are drawn out to ROAD_D). A road, junction box or plaza wholly in baked chunks and within LAY_D of the
  // camera isn't meshed when its tile is built (New York's start: 5.5 s of road meshes all hidden, #371), only its bridge,
  // tube and lamps; the tile meshes those it left once the camera is far enough that the layout no longer covers them)
  const LAY = w.layout, LAY_D = 2000, LS = LAY?.size, baked = (x, z) => LAY.index.has(Math.floor(x / LS) + ',' + Math.floor(z / LS));
  const boxIn = (x0, z0, x1, z1) => { for (let i = Math.floor(x0 / LS); i <= Math.floor(x1 / LS); i++) for (let j = Math.floor(z0 / LS); j <= Math.floor(z1 / LS); j++) if (!LAY.index.has(i + ',' + j)) return false; return true; };
  const roadBox = (rd) => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; const P = rd.pts, hw = rd.width / 2 + VERGE + (PAVE[rd.kind] ?? 3.5);
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (!baked(p.x, p.z) || (i && !baked((p.x + P[i - 1].x) / 2, (p.z + P[i - 1].z) / 2))) return null; x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
    return boxIn(x0 - hw, z0 - hw, x1 + hw, z1 + hw) ? [x0 - hw, z0 - hw, x1 + hw, z1 + hw] : null; };
  const far = (b, cam) => Math.max(Math.abs(b[0] - cam.x), Math.abs(b[2] - cam.x)) ** 2 + Math.max(Math.abs(b[1] - cam.z), Math.abs(b[3] - cam.z)) ** 2; // (squared, to its farthest corner)
  const covered = (b, cam) => !!b && !!cam && far(b, cam) < LAY_D * LAY_D;
  // the ground's meshes of a tile's roads ks, junctions js and plazas as, merged per material into t's meshes
  const groundMeshes = (t, ks, js, as) => {
    for (const k of ks) roadMesh(net.roads[k], k);
    jBox = acc(); jPave = acc();
    for (const B of js) junctionMesh(B, (B.nd * 7.31) % 97);
    for (const A of as) plazaMesh(A);
    accGeo(jBox, tarmac); if (sidewalk) accGeo(jPave, sidewalk);
  };
  // building a tile, a road at a time (a generator: update resumes it within its budget; New York's 2.5 km tiles were
  // ~200 ms each, the 4 ms budget couldn't split them, #371). Its geometry lists are its own, swapped in while it runs.
  const tileGen = function* (t, cam) {
    const st = { pending: new Map(), bridgeGeos: [], tubeGeos: [], lightGeos: [] };
    const swapIn = () => { pending = st.pending; bridgeGeos = st.bridgeGeos; tubeGeos = st.tubeGeos; lightGeos = st.lightGeos; };
    const swapOut = () => { st.pending = pending; st.bridgeGeos = bridgeGeos; st.tubeGeos = tubeGeos; st.lightGeos = lightGeos; pending = null; };
    swapIn();
    const lamps = [], poles = [];
    if (LAY && t.lay === undefined) { t.lay = { roads: t.roads.map((k) => roadBox(net.roads[k])), juncs: (t.juncs || []).map((B) => (boxIn(...B.bb) ? B.bb : null)), plazas: (t.plazas || []).map((A) => (boxIn(...A.bb) ? A.bb : null)) }; }
    const skip = [], keep = (kind, arr) => arr.filter((x, q) => { const b = t.lay?.[kind][q]; if (!covered(b, cam)) return true; skip.push([kind, x, b]); return false; });
    const ks = keep('roads', t.roads), js = keep('juncs', t.juncs || []), as = keep('plazas', t.plazas || []);
    t.skip = skip.length ? skip : null; // ([kind, road index / junction / plaza, its box] each)
    if (!footGrid?.done) { swapOut(); for (const g = feetGen(); !g.next().done;) yield; swapIn(); } // (the footprints, a slice a step)
    for (const k of ks) { roadMesh(net.roads[k], k); swapOut(); yield; swapIn(); }
    jBox = acc(); jPave = acc();
    for (const B of js) junctionMesh(B, (B.nd * 7.31) % 97);
    for (const A of as) plazaMesh(A);
    accGeo(jBox, tarmac); if (sidewalk) accGeo(jPave, sidewalk);
    for (const k of t.roads) { bridgeMesh(net.roads[k]); tubeMesh(net.roads[k]); if (!net.roads[k].tunnel) lampsFor(net.roads[k], lamps, poles, J[k]); swapOut(); yield; swapIn(); }
    if (tubeGeos.length) { const m = new THREE.Mesh(mergeAll(tubeGeos), tubeMat); m.receiveShadow = true; group.add(m); t.meshes.push(m); }
    if (lightGeos.length) { const m = new THREE.Mesh(mergeAll(lightGeos), tubeLight); group.add(m); t.meshes.push(m); }
    lampMeshes(lamps, poles, t);
    for (const [material, geos] of pending) {
      if (material === KERB) continue;
      const kerbs = material === sidewalk ? pending.get(KERB) || [] : [], split = kerbs.length ? geos.reduce((n, g) => n + g.index.count, 0) : 0;
      const m = new THREE.Mesh(mergeGeometries(kerbs.length ? geos.concat(kerbs) : geos), material); m.receiveShadow = true; group.add(m); t.meshes.push(m);
      if (split) (t.walks ??= []).push({ m, split });
    }
    if (bridgeGeos.length) { const m = new THREE.Mesh(mergeAll(bridgeGeos), concrete); m.castShadow = m.receiveShadow = true; group.add(m); t.meshes.push(m); }
    t.built = true; pending = null; w.layout?.touch(); /* (a baked layout chunk under it already: not drawn there, layout/runtime.js cover) */
  };
  let cur = null; // (the tile being built: { t, gen })
  // the ground meshes a tile left to the layout (buildTile), now the layout doesn't cover them
  const buildRest = (t, cam) => {
    const go = t.skip.filter(([, , b]) => !covered(b, cam)); if (!go.length) return false;
    t.skip = t.skip.filter(([, , b]) => covered(b, cam)); if (!t.skip.length) t.skip = null;
    const of = (kind) => go.filter((e) => e[0] === kind).map((e) => e[1]); pending = new Map();
    groundMeshes(t, of('roads'), of('juncs'), of('plazas'));
    for (const [material, geos] of pending) {
      if (material === KERB) continue;
      const kerbs = material === sidewalk ? pending.get(KERB) || [] : [], split = kerbs.length ? geos.reduce((n, g) => n + g.index.count, 0) : 0;
      const m = new THREE.Mesh(mergeGeometries(kerbs.length ? geos.concat(kerbs) : geos), material); m.receiveShadow = true; group.add(m); t.meshes.push(m);
      if (split) (t.walks ??= []).push({ m, split });
    }
    pending = null; w.layout?.touch(); return true;
  };
  // (the rail line, if any, now: it is one long object)
  if (net.rail && (pending = new Map())) { const rl = net.rail; strip(rl, [-2.3, 2.3], (i) => rl.pts[i].y + 0.05, () => true, mat('rail'), (c, d) => [c, d / 8]); for (const [material, geos] of pending) group.add(new THREE.Mesh(mergeGeometries(geos), material)); pending = null; }
  // every material keeps an empty stand-in, so its shader compiles at load even before any tile near it is built
  for (const mt of warm) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(9, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(6, 2)); const m = new THREE.Mesh(g, mt); m.frustumCulled = false; group.add(m); }
  const all = [...tiles.values()], near = (t, cam) => Math.hypot(t.x - cam.x, t.z - cam.z) - TILE * 0.71;
  // update(cam, ms): build missing tiles nearest first (those in reach: all of them away from a city) for up to ms
  // milliseconds; show / hide a city's built tiles by distance. Returns true when every tile within `within` m is built.
  // (stepClock.js: under the test stepper, ms tiles instead of ms milliseconds)
  group.userData.update = (cam, ms = 4, within = 0) => {
    const t0 = performance.now(); let n = 0;
    const over = () => (STEP.on ? n >= Math.max(1, ms) : performance.now() - t0 > ms);
    let todo = all.filter((t) => !t.built && (!D || near(t, cam) < D) && t !== cur?.t);
    if (cur || todo.length) { todo.sort((a, b) => near(a, cam) - near(b, cam));
      for (;;) {
        if (!cur) { const t = todo.shift(); if (!t || (over() && near(t, cam) > within)) break; cur = { t, gen: tileGen(t, cam) }; }
        const force = STEP.on || (within > 0 && near(cur.t, cam) <= within); // (within 0: none forced, the camera's own tile neither) // (a tile it must have now, or the test stepper's whole tiles: to the end)
        while (!cur.gen.next().done) if (!force && over()) break;
        if (!cur.t.built) break; cur = null; n++;
      } }
    if (!cur) for (const t of all) if (t.skip && !over() && buildRest(t, cam)) n++; // (the camera's left: what the layout covered there, meshed)
    for (const t of all) if (t.built) {
      const d = near(t, cam), v = !D || d < D; if (D) for (const m of t.meshes) m.visible = v;
      for (const k of t.walks || []) { k.m.geometry.setDrawRange(0, d < KERB_D ? Infinity : k.split); k.m.visible = v && d < WALK_D; } // (the kerbs' faces: near only)
      if (t.poles) t.poles.visible = v && d < POLE_D;
    }
    return !all.some((t) => !t.built && near(t, cam) < within);
  };
  group.userData.tiles = all;
  if (railGeos.length) group.add(new THREE.Mesh(mergeAll(railGeos), steel));
  return group;
}

// a city's road chunks (ribbons and bridges) are drawn this far on the lighter settings; High and Ultra draw them all
const ROAD_D = { low: 4000, medium: 6000, high: 9000, ultra: 12000 }; // (road tiles drawn out to: past it the ground photo shows the roads)
// the ways off the street network (rd.minor) and the plazas: metres they lie over the ground (under a street's tarmac,
// junctions.js TARMAC_LIFT, where the two meet); a plaza's mesh cells (metres)
const MINOR_LIFT = 0.02, PLAZA_CELL = 4;
// The plazas (net.areas) by PCELL-metre square: at(x, z) -> the plaza (x, z) is in, or null (World.groundAt: paved,
// drivable ground)
const PCELL = 64;
export function plazaIndex(areas) {
  const cells = new Map();
  for (const A of areas) { const [x0, z0, x1, z1] = A.bb; for (let j = Math.floor(z0 / PCELL); j <= Math.floor(z1 / PCELL); j++) for (let i = Math.floor(x0 / PCELL); i <= Math.floor(x1 / PCELL); i++) { const k = i + ',' + j; let L = cells.get(k); if (!L) cells.set(k, (L = [])); L.push(A); } }
  return (x, z) => { const L = cells.get(Math.floor(x / PCELL) + ',' + Math.floor(z / PCELL)); if (L) for (const A of L) { const b = A.bb; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inPoly(A.ring, x, z)) return A; } return null; };
}
// whether the segment a-b, r metres either side, reaches the polygon ([x, z, ...])
function segNearPoly(a, b, r, poly) {
  const n = poly.length / 2, dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
  const ps = (px, pz) => { const t = clamp(((px - a.x) * dx + (pz - a.z) * dz) / L2, 0, 1); return Math.hypot(a.x + dx * t - px, a.z + dz * t - pz); };
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const px = poly[j * 2], pz = poly[j * 2 + 1], qx = poly[i * 2], qz = poly[i * 2 + 1];
    if (ps(px, pz) < r) return true;
    const ex = qx - px, ez = qz - pz, E2 = ex * ex + ez * ez || 1;
    for (const p of [a, b]) { const t = clamp(((p.x - px) * ex + (p.z - pz) * ez) / E2, 0, 1); if (Math.hypot(px + ex * t - p.x, pz + ez * t - p.z) < r) return true; }
    const den = dx * ez - dz * ex; if (Math.abs(den) > 1e-12) { const s = ((px - a.x) * ez - (pz - a.z) * ex) / den, u = ((px - a.x) * dz - (pz - a.z) * dx) / den; if (s >= 0 && s <= 1 && u >= 0 && u <= 1) return true; }
  }
  let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const xi = poly[i * 2], zi = poly[i * 2 + 1], xj = poly[j * 2], zj = poly[j * 2 + 1]; if ((zi > a.z) !== (zj > a.z) && a.x < (xj - xi) * (a.z - zi) / (zj - zi) + xi) c = !c; }
  return c;
}
// A tile's sub-pixel detail is left out past this (m to the nearest point of the tile's circle): a city pavement's kerb
// face (15 cm); past twice this, the street lamps' posts (their glow stays); past three times, the pavements (a few
// pixels wide there: the ground photo shows them)
const DETAIL_D = { low: 500, medium: 800, high: 1200, ultra: 1500 };
const KERB = {}; // (pending's key for a sidewalk's kerb faces: merged after the slabs, buildTile)
function mergeAll(geos) {
  const ni = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of ni) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of ni) { g.computeVertexNormals(); pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

// Lane paths for traffic: closed roads -> two loops; open roads -> out on one lane, back on the other.
export function lanePaths(net) {
  const paths = [];
  const offset = (pts, off, closed) => pts.map((p, i) => {
    const n = pts.length, a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const d = new THREE.Vector3().subVectors(b, a).setY(0).normalize();
    return new THREE.Vector3(p.x - d.z * off, p.y, p.z + d.x * off);
  });
  for (const rd of net.roads) {
    if (rd.minor) continue; // (no traffic off the street network)
    const lane = rd.width * 0.25, speed = rd.kind === 'highway' ? 27 : rd.kind === 'main' ? 20 : 11;
    if (rd.closed) {
      paths.push({ pts: offset(rd.pts, lane, true), speed, kind: rd.kind, bridge: rd.bridge });
      const rev = rd.pts.slice().reverse(); paths.push({ pts: offset(rev, lane, true), speed, kind: rd.kind, bridge: rd.bridge.slice().reverse() });
    } else {
      const fwd = offset(rd.pts, lane, false), back = offset(rd.pts.slice().reverse(), lane, false);
      paths.push({ pts: [...fwd, ...back], speed, kind: rd.kind, bridge: [...rd.bridge, ...rd.bridge.slice().reverse()] });
    }
  }
  for (const p of paths) {
    p.len = []; let L = 0; p.pts.forEach((q, i) => { if (i) L += q.distanceTo(p.pts[i - 1]); p.len.push(L); }); p.total = L + p.pts.at(-1).distanceTo(p.pts[0]);
  }
  return paths;
}

// Divided roads (#228): OSM maps each carriageway of a dual carriageway as its own (one-way) way, but the bake
// doesn't keep 'oneway'. A road whose points mostly have another road running alongside it, parallel, 6-22 m from
// centre line to centre line, is one carriageway of a pair: rd.median = +1 / -1, the side (+x: its right vector,
// roads.js frame) the other carriageway is on. roadSurface.js paints it as one-way (no centre line; US: yellow on
// the median side).
export function findMedians(roads) {
  const C = 25, cells = new Map(), key = (x, z) => Math.floor(x / C) + ',' + Math.floor(z / C);
  roads.forEach((rd, ri) => { const P = rd.pts; for (let i = 0; i + 1 < P.length; i++) { const k = key((P[i].x + P[i + 1].x) / 2, (P[i].z + P[i + 1].z) / 2); let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push([ri, i]); } });
  const cand = new Map(), pair = [];
  roads.forEach((rd, ri) => {
    const P = rd.pts, n = P.length; if (rd.kind === 'street' && !rd.real || rd.minor || n < 6 || rd.width > 13) return;
    let hits = 0, side = 0, tried = 0;
    for (let i = 1; i + 1 < n; i += 2) {
      const p = P[i], dx = P[i + 1].x - P[i - 1].x, dz = P[i + 1].z - P[i - 1].z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
      tried++; let best = null;
      const ci = Math.floor(p.x / C), cj = Math.floor(p.z / C);
      for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const [qj, j] of cells.get(a + ',' + b) || []) {
        if (qj === ri) continue;
        const A = roads[qj].pts[j], B = roads[qj].pts[j + 1], ex = B.x - A.x, ez = B.z - A.z, EL = Math.hypot(ex, ez) || 1;
        if (Math.abs((ux * ex + uz * ez) / EL) < 0.94) continue; // parallel (either way round)
        const t = Math.max(0, Math.min(1, ((p.x - A.x) * ex + (p.z - A.z) * ez) / (EL * EL))), qx = A.x + ex * t - p.x, qz = A.z + ez * t - p.z, d = Math.hypot(qx, qz);
        const q = roads[qj], gap = d - (rd.width + q.width) / 2; // the median between the two carriageways' edges
        if (gap < 0.5 || gap > 14 || q.kind !== rd.kind || Math.abs(q.width - rd.width) > 2 || Math.abs(A.y - p.y) > 3) continue;
        if (!best || d < best.d) best = { d, s: Math.sign(-uz * qx + ux * qz), qj };
      }
      if (best) { hits++; side += best.s; (pair[ri] ??= new Map()).set(best.qj, (pair[ri].get(best.qj) || 0) + 1); }
    }
    if (tried >= 4 && hits / tried > 0.6) cand.set(ri, side >= 0 ? 1 : -1);
  });
  // mutual: the road it runs beside most is a candidate too, and runs beside it
  for (const [ri, sd] of cand) {
    const m = [...pair[ri].entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (m != null && cand.has(m) && pair[m]?.has(ri)) roads[ri].median = sd;
  }
}

// The airport's landside road out to the network (#227 / #228): the airport owns its road from the terminal to the
// gate (airportKit.js airportGate: the box edge, at the runway's height, heading +x, the ground levelled to rwyH for
// 70 m past it). From the gate this road runs straight out for 60 m, then (grade-limited, routed round high and wet
// ground: route()) to the nearest point of the given roads. Returns the road ({ pts, kind, width, gate: { h, x }, to })
// or null (no gate: Bora Bora's airport is on its own motu). Its profile: level at the gate's height across the
// levelled strip, meeting `to` at the far end (callers pin both).
export function gateRoad(w, roads, { G = null, terr, wetAt, blocked } = {}) {
  const gate = airportGate(w.loc); if (!gate) return null;
  const a = new THREE.Vector3(gate.x, 0, gate.z), b = new THREE.Vector3(gate.x + 60, 0, gate.z);
  let to = null, bd = Infinity;
  for (const rd of roads) { if (rd.kind === 'rail' || rd.minor || rd.kind === 'street' && !rd.real) continue; rd.pts.forEach((p, i) => { if (rd.bridge?.[i] || p.x < gate.x + 30) return; const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < bd) { bd = d; to = p; } }); }
  if (!to) return null;
  let mid = [];
  if (bd > 300) {
    const grid = G || planGrid(w, terr, wetAt, blocked || ((x, z) => inAirport(x, z, KEEP_ROAD) || Math.abs(x) > w.half - 400 || Math.abs(z) > w.half - 400));
    const leg = route(grid, b.x, b.z, to.x, to.z, { gmax: GRADE.main, water: 10, margin: 1500 });
    if (leg) mid = smoothPath(leg).slice(1, -1);
  }
  const end = to.clone().setY(0); // (resample measures in 3D: the routed points are at y 0, the road's point at its height)
  let Q = relaxCurves(resample(unloop(resample([a, b, ...mid, end], 8), 14, 40), 8), 20, false, 200); // (unloop: a route that doubles back near its end)
  while (Q.length > 4 && Q.at(-2).distanceTo(end) < 16) Q.pop(); // meet the road square on, no hook at the end
  Q[Q.length - 1] = end.clone(); Q[0] = a.clone();
  return { pts: resample(Q, 8), kind: 'main', width: 8, gate: { h: gate.h, x: gate.x + 65, z: gate.z }, to };
}
// the gate road's pins: level at the gate's height across the levelled strip, the far end on the road it joins
export const gatePins = (rd) => { const out = []; for (let i = 0; i < rd.pts.length && rd.pts[i].x < rd.gate.x && Math.abs(rd.pts[i].z - rd.gate.z) < 26; i++) out.push({ i, y: rd.gate.h }); return [...out, { i: rd.pts.length - 1, y: rd.to.y }]; }; // (the strip: from the gate while it stays in it)

// Junctions along every road (#228), for the markings (roadSurface.js): where another road ends on its line (a T: this
// is the through road, the mouth on one side), where its own end lies on another road's line (a T: this road gives
// way there), and where two cross (an X: the minor one, later in rank, gives way). Returns per road a sorted list
// { s (metres along), r (clearance: the other road's half width + 1 m), stop (gives way here), walk (a crossing),
// side (+1 / -1: the mouth is on its +x / -x side; 0: both) }. Bridge decks don't make junctions (an overpass);
// two ways meeting end to end are one road carrying on, not a junction. city: every approach stops (traffic
// lights) and has a crossing.
export function findJunctions(roads, region, city) {
  const C = 25, cells = new Map(), rank = (k) => roads[k].rank ?? k;
  const isDeck = (rd, i) => !!(rd.bridge?.[i] && rd.bridge?.[i + 1]);
  roads.forEach((rd, ri) => { const P = rd.pts; for (let i = 0; i + 1 < P.length; i++) { if (isDeck(rd, i)) continue; const i0 = Math.floor(Math.min(P[i].x, P[i + 1].x) / C), i1 = Math.floor(Math.max(P[i].x, P[i + 1].x) / C), j0 = Math.floor(Math.min(P[i].z, P[i + 1].z) / C), j1 = Math.floor(Math.max(P[i].z, P[i + 1].z) / C); for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) { const k = a + ',' + b; let A = cells.get(k); if (!A) cells.set(k, (A = [])); A.push([ri, i]); } } });
  const S = roads.map((rd) => { const P = rd.pts, o = new Float64Array(P.length); for (let i = 1; i < P.length; i++) o[i] = o[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); return o; });
  const out = roads.map(() => []);
  const town = (rd) => rd.kind === 'street' && !rd.lane;
  const walkAt = (a, b, s) => city ? a.width >= 6 : region !== 'us' && town(a) && town(b) && ((s * 0.37 + a.width * 13.1) % 1) < 0.6;
  const add = (ri, j) => { const L = out[ri], m = L.find((q) => Math.abs(q.s - j.s) < 3); if (m) { m.r = Math.max(m.r, j.r); m.stop ||= j.stop; m.walk ||= j.walk; if (m.side !== j.side) m.side = 0; } else L.push(j); };
  // the nearest point on road qi's line to p, within d: { s (along qi), i, side (which side of qi p is on) }
  const onLine = (qi, p, d) => { let best = null; const ci = Math.floor(p.x / C), cj = Math.floor(p.z / C);
    for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const [rj, i] of cells.get(a + ',' + b) || []) {
      if (rj !== qi) continue; const P = roads[qi].pts, A = P[i], B = P[i + 1], ex = B.x - A.x, ez = B.z - A.z, L2 = ex * ex + ez * ez || 1, t = clamp(((p.x - A.x) * ex + (p.z - A.z) * ez) / L2, 0, 1);
      const qx = p.x - (A.x + ex * t), qz = p.z - (A.z + ez * t), dd = Math.hypot(qx, qz); if (dd < d && (!best || dd < best.d)) best = { d: dd, s: S[qi][i] + t * Math.sqrt(L2), side: Math.sign(-ez * qx + ex * qz) || 1 };
    } return best; };
  roads.forEach((rd, ri) => {
    const P = rd.pts, n = P.length; if (rd.kind === 'rail' || n < 2) return;
    // its ends on other roads' lines
    if (!rd.closed) for (const [e, nb, se] of [[P[0], P[1], 0], [P[n - 1], P[n - 2], S[ri][n - 1]]]) {
      if (isDeck(rd, se ? n - 2 : 0)) continue;
      const seen = new Set(), ci = Math.floor(e.x / C), cj = Math.floor(e.z / C);
      for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const [qi] of cells.get(a + ',' + b) || []) {
        if (qi === ri || seen.has(qi)) continue; seen.add(qi);
        const q = roads[qi], hit = onLine(qi, e, q.width / 2 + 1.5); if (!hit) continue;
        const atEnd = hit.s < 2 || hit.s > S[qi].at(-1) - 2;
        if (atEnd) { // end to end: a junction only where three or more meet (else one road carrying on)
          let k = 0; for (const [qq] of cells.get(ci + ',' + cj) || []) if (qq !== ri && qq !== qi && onLine(qq, e, roads[qq].width / 2 + 1.5)) { k++; break; }
          if (!k) continue;
        }
        const side = onLine(qi, nb, 1e9)?.side ?? 0; // which side of q this road leaves on
        const walk = walkAt(rd, q, hit.s);
        if (!atEnd) add(qi, { s: hit.s, r: rd.width / 2 + 1, stop: city, walk, side });
        add(ri, { s: se, r: q.width / 2 + 1, stop: true, walk, side: 0 });
      }
    }
    // crossings with the roads after it
    for (let i = 0; i + 1 < n; i++) {
      if (isDeck(rd, i)) continue;
      const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, seen = new Set(), ci = Math.floor((a.x + b.x) / 2 / C), cj = Math.floor((a.z + b.z) / 2 / C);
      for (let u = ci - 1; u <= ci + 1; u++) for (let v = cj - 1; v <= cj + 1; v++) for (const [qi, j] of cells.get(u + ',' + v) || []) {
        if (qi <= ri || seen.has(qi + ':' + j)) continue; seen.add(qi + ':' + j);
        const q = roads[qi], r = q.pts[j], t2 = q.pts[j + 1], ex = t2.x - r.x, ez = t2.z - r.z, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
        const t = ((r.x - a.x) * ez - (r.z - a.z) * ex) / den, w = ((r.x - a.x) * dz - (r.z - a.z) * dx) / den;
        if (t < 0 || t > 1 || w < 0 || w > 1) continue;
        const sA = S[ri][i] + t * Math.hypot(dx, dz), sB = S[qi][j] + w * Math.hypot(ex, ez);
        if (sA < 2 || sA > S[ri].at(-1) - 2 || sB < 2 || sB > S[qi].at(-1) - 2) continue; // (ends: done above)
        const minorA = rank(ri) > rank(qi), walk = walkAt(rd, q, sA);
        add(ri, { s: sA, r: q.width / 2 + 1, stop: city || minorA, walk, side: 0 });
        add(qi, { s: sB, r: rd.width / 2 + 1, stop: city || !minorA, walk, side: 0 });
      }
    }
  });
  for (const L of out) L.sort((p, q) => p.s - q.s);
  return out;
}
// A road's points for its meshes with a vertex either side of every junction (so the distances to the junctions,
// rjunc, interpolate exactly), and per point rjunc = (metres since the previous junction, metres to the next, the
// previous one's code, the next one's): code = round(r * 16) * 32 + stop + 2 walk + 4 (mouth on +x) + 8 (mouth on -x)
// + 16 (a junction box, junctions.js: the ribbon stops at r + 0.6, the box's mouth). r is the arm's own on either side
// (j.rA: the arm after the junction, along the road; j.rB: before). Distances in plan (x, z), as J's s.
export const RJ_Q = 16; // (the clearance's steps a metre in rjunc's code; roadSurface.js decodes it)
export function junctionPoints(rd, J) {
  const P = rd.pts, n = P.length, S = along(P);
  const code = (j, r) => Math.round((r ?? j.r) * RJ_Q) * 32 + (j.stop ? 1 : 0) + (j.walk ? 2 : 0) + (j.side >= 0 ? 4 : 0) + (j.side <= 0 ? 8 : 0) + (j.box ? 16 : 0);
  const pts = [], ss = [], br = [], tb = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) while (k < J.length && J[k].s < S[i] - 0.02) { const j = J[k++]; if (j.s <= S[i - 1] + 0.02) continue; const t = (j.s - S[i - 1]) / (S[i] - S[i - 1]); for (const e of [-0.01, 0.01]) { const tt = t + e / (S[i - 1] - S[i - 1] + (S[i] - S[i - 1])); pts.push(P[i - 1].clone().lerp(P[i], tt)); ss.push(j.s + e); br.push(!!(rd.bridge?.[i - 1] && rd.bridge?.[i])); tb.push(!!(rd.tube?.[i - 1] && rd.tube?.[i])); } }
    // a junction right at a point (the topology's: every one): the point split in two either side of it, so the
    // segment before it closes on it and the one after leaves it (one point there was the previous junction's distance
    // on one side and 1e4 on the other: interpolated, the crossing and cut-outs landed metres off)
    if (i > 0 && i < n - 1 && !rd.closed && J.some((j) => Math.abs(j.s - S[i]) < 0.02)) {
      for (const [e, a, b] of [[-0.01, i - 1, i], [0.01, i, i + 1]]) { const L = S[b] - S[a]; pts.push(P[a].clone().lerp(P[b], L > 0.02 ? (S[i] + e - S[a]) / L : 0.5)); ss.push(S[i] + e); br.push(!!rd.bridge?.[i]); tb.push(!!rd.tube?.[i]); }
      continue;
    }
    pts.push(P[i]); ss.push(S[i]); br.push(!!rd.bridge?.[i]); tb.push(!!rd.tube?.[i]);
  }
  const rj = [], last = ss.length - 1;
  for (let q = 0; q <= last; q++) {
    const s = ss[q] - (q === last && !rd.closed ? 1e-6 : 0); // (the last point: a junction there is the one ahead)
    let a = -1; while (a + 1 < J.length && J[a + 1].s <= s) a++;
    const prev = J[a], next = J[a + 1];
    rj.push(prev ? Math.max(0, s - prev.s) : 1e4, next ? Math.max(0, next.s - s) : 1e4, prev ? code(prev, prev.rA) : 0, next ? code(next, next.rB) : 0);
  }
  return { pts, bridge: br, tube: tb, rjunc: rj, closed: rd.closed };
}

// Junctions from the real topology (roads.bin: rd.jn, the node at each junction point): a node where three or more
// road ends meet (a way passing through counts twice) is a junction on every road through it. Same output as
// findJunctions: per road a sorted list { s, r (clearance: the widest other road's half width + 1 m), stop (gives
// way: not the major road there, by class then width; a city: every approach), walk (a crossing), side (the mouth's
// side on a road passing through: +1 / -1, 0 both / none) }. Where the junction has a box (junctions.js, shapes:
// net.junctions) also rA / rB (each arm's clearance: its mouth - 0.6 m, where the crossing starts) and box.
export function junctionsFromNodes(roads, region, city, shapes = []) {
  const boxes = new Map(shapes.flatMap((B) => B.nds.map((nd) => [nd, B]))); // (a cluster's box: at each of its nodes)
  const at = new Map(), S = roads.map((rd) => { const P = rd.pts, o = new Float64Array(P.length); for (let i = 1; i < P.length; i++) o[i] = o[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); return o; });
  roads.forEach((rd, k) => { if (rd.minor) return; for (const [j, nd] of rd.jn || []) { let L = at.get(nd); if (!L) at.set(nd, (L = [])); L.push({ k, j, end: j === 0 || j === rd.pts.length - 1 }); } }); // (rd.minor: joins a street as a driveway does, no junction: junctions.js)
  const out = roads.map(() => []), town = (rd) => rd.kind === 'street' && !rd.lane;
  const score = (rd) => (rd.cls ?? 2) * 100 - rd.width;
  for (const [nd, L] of at) {
    const legs = L.reduce((a, q) => a + (q.end ? 1 : 2), 0); if (legs < 3) continue;
    const best = Math.min(...L.map((q) => score(roads[q.k])));
    for (const q of L) {
      const rd = roads[q.k], others = L.filter((o) => o.k !== q.k); if (!others.length) continue;
      const r = Math.max(...others.map((o) => roads[o.k].width / 2)) + 1;
      let side = 0;
      if (!q.end) { // a road passing through: which side the others leave on
        const P = rd.pts, a = P[Math.max(0, q.j - 1)], b = P[Math.min(P.length - 1, q.j + 1)], dx = b.x - a.x, dz = b.z - a.z; let sp = 0, sn = 0;
        for (const o of others) { const Q = roads[o.k].pts, nb = Q[o.j === 0 ? 1 : o.j === Q.length - 1 ? Q.length - 2 : o.j], c = -dz * (nb.x - P[q.j].x) + dx * (nb.z - P[q.j].z); if (!o.end) { sp = sn = 1; break; } if (c > 0) sp = 1; else sn = 1; }
        side = sp && sn ? 0 : sp ? 1 : sn ? -1 : 0;
      }
      const walk = city ? rd.width >= 6 : region !== 'us' && town(rd) && others.some((o) => town(roads[o.k])) && ((S[q.k][q.j] * 0.37 + rd.width * 13.1) % 1) < 0.6;
      const B = boxes.get(nd), rA = B?.r.get(q.k + ':' + q.j + ':1'), rB = B?.r.get(q.k + ':' + q.j + ':-1');
      out[q.k].push({ s: S[q.k][q.j], r: B ? Math.max(rA ?? 0, rB ?? 0) : r, stop: city || score(rd) > best + 0.01, walk, side, ...(B ? { rA, rB, box: true } : {}) });
    }
  }
  // a way off the street network where it meets a street (rd.minor: no junction, junctions.js): its ribbon stops at the
  // street's edge (a box's flag: the street's tarmac, its junction box, its pavement are drawn over the mouth, not it too)
  const carHW = new Map(); for (const [nd, L] of at) carHW.set(nd, Math.max(...L.map((q) => roads[q.k].width / 2)));
  roads.forEach((rd, k) => { if (!rd.minor) return; for (const [j, nd] of rd.jn || []) { const hw = carHW.get(nd); if (hw == null) continue; const r = hw + (boxes.has(nd) ? 3 : 1); out[k].push({ s: S[k][j], r, stop: false, walk: false, side: 0, rA: r, rB: r, box: true }); } });
  for (const L of out) { L.sort((p, q) => p.s - q.s); for (let i = L.length - 1; i > 0; i--) if (L[i].s - L[i - 1].s < 3) { const a = L[i - 1], b = L[i]; a.r = Math.max(a.r, b.r); a.stop ||= b.stop; a.walk ||= b.walk; if (a.side !== b.side) a.side = 0; L.splice(i, 1); } }
  return out;
}

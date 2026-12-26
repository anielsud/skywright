// The real places' road network graded (#228, #358): what the network bake (tools/bake/network.mjs, #371) works out, moved out of
// roads.js (#405) so that file's meshes and streaming can change without staling every place's net.bin.gz. This file
// is in NET_CODE (the bake's key): change it, re-bake (tools/bake/all.mjs). roads.js re-exports what others import.
import * as THREE from 'three';
import { clamp } from './noise.js';
import { airportGate } from './airportKit.js';
import { junctionPlan, insertMouths, insertThrough, junctionShapes, along, jnAt } from './junctions.js';
import { GRADE, VERGE, gridSampler, planGrid, unloop, route, smoothPath, relaxCurves, profileRoad } from './roadgrade.js';
import { inAirport, KEEP_ROAD } from './airportGround.js';

// (JGRADE: the steepest a street may be left between two junctions' level boxes; MINOR_PIN: how far off a street's
// height the ground under a way off the street network may be for the way to be pinned to the street where they overlap)
const JGRADE = 0.2, MINOR_PIN = 3;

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


// Real places: OSM roads get a profile too (smoothed, grade-limited, mapped bridges kept as straight decks), so they
// can be carved in and driven like the planned ones. Reads the raw fine heights (w.Hh0).
export function gradeReal(w, net, ground = null, shapes = true) { /* (ground: the layout's natural ground, world.js; else the raw fine grid. shapes: false, the caller works the junctions' shapes out once it's done with the network) */
  const city = !!w.loc.city, mapped = !!w.real?.structures; /* (mapped: the place's mapped structures, its measured roads' switch on: realworld.js) */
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
  // (the mapped structures: a mapped portal's node at the measured roadbed just out of it, structures.py, not the ground's
  // average round it: the cut's floor, not the hill the tunnel goes into)
  // (#603 step 4b: below the water level only in a cut on dry land (the Battery Park Underpass's and the Brooklyn-Battery
  // Tunnel's walled troughs, ~3 m under the sea level, the ground round them 2 m over it): where the ground within PORTAL_DRY m
  // either side of the approach rises over the water (a twin's trough beside it doesn't count), on low ground (all of it under PORTAL_LOW m over
  // the water: the waterfront the floor was for; the Queens-Midtown's Manhattan portals, 10 m under Murray Hill's streets, keep it:
  // let down, their approach left steps, NYC -11,14); a portal by the water's edge is held over it as before)
  const PORTAL_DRY = 40, PORTAL_LOW = 4, dryCut = (rd, j) => { const p = rd.pts[j], q = rd.pts[j === 0 ? 1 : j - 1], l = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l; const hs = [-1, 1].map((s) => [0.25, 0.5, 0.75, 1].map((f) => terr(p.x + nx * s * f * PORTAL_DRY, p.z + nz * s * f * PORTAL_DRY))); return hs.every((a) => a.some((h) => h > wl + 0.6)) && hs.flat().every((h) => h < wl + PORTAL_LOW); };
  if (mapped) for (const rd of net.roads) if (rd.tunnel) for (const [j, nd] of rd.jn || []) { const y = j === 0 ? rd.portalA : j === rd.pts.length - 1 ? rd.portalB : null; if (y != null) nodeY.set(nd, y < wl + 0.6 && rd.pts.length > 1 && dryCut(rd, j) ? y : Math.max(wl + 0.6, y)); }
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
      if (q.tunnel && mapped) q.tube = q.pts.map(() => true); // (the mapped structures (measured roads, #603 step 4): the tube is the mapped tunnel, its portals its ends; tubes.js dives it)
      else if (q.tunnel) { // where the tunnel is a tube: 8 m of ground over it (less: an open cutting, carved), or below the water; one tube from the first such point to the last (no portals inside it)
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

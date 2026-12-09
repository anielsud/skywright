// The bake of the road layout (#294): everything about the roads' shape is decided here, once, for an area of chunks,
// and stored per chunk (format.js); the game only joins the points (mesh.js). Run by tools/bake/layout.mjs on a real
// place's World (its road network, junctions and natural ground, rules.js naturalGround: today's terrain base without the roads' carving).
//
//  1. network: the street network and the ways off it near the area, resampled (<= SEG m), with the points where roads
//     cross without a shared node tied together (they meet at one height)
//  2. one height solve over all of it: near the natural ground, smooth along each road, within each kind's grade limit,
//     each junction a tilted plane (validated: a plane fits a junction's ground to ~0.1 m at p90; flat ones don't)
//  3. clean outlines (integer centimetres, Clipper): carriageways, kerbs, pavements, alleys, pavers, gravel, verges,
//     each a region of its own, none overlapping
//  4. per chunk: the outlines (clipped to it, split where they cross) and the network within NET_PAD of it, quantized.
//     Everything else (heights, the reshaped ground, the markings' coordinates) the game works out with rules.js.
import CL from '../../vendor/layout/clipper1.mjs';
import { CHUNK, KIND, RKINDS, encodeLayout, stations } from './format.js';
import { diveProfile, twinAnd, railMouths, clearUnder, DIVE_K, TUBE_STEP, COVER as TUBE_COVER, DATA_SLACK } from './tubes.js';
import { naturalGround, TUBE_H, TUBE_SIDE, DECK_SIDE, DECK_DEPTH } from './rules.js';

const BUILT_SPAN = 150; /* (m: a road between two built points nearer than this, one a portal or a deck, a straight line, #358) */
const SIDE_ROAD_DY = 4, GROUND_AVG = 20, GROUND_AVG_MAIN = 50, RAIL_AVG = 40, CROSS_CORE = 15, CROSS_FADE = 45, SIDE_PAD = 1, SIDE_OVERLAP = 0.2, MERGE_COS = 0.5; // (SIDE_OVERLAP: two roads, their carriageways overlapping by this or more within ~60 deg of each other (MERGE_COS; a merge or a diverge; steeper, a crossing: a junction's or a bridge's): held level (a sliver less: OSM's lines' noise, two ways), #358) // (SIDE_PAD: a road's verge, past its half width, in its footprint for a track beside it) // m: the natural ground averaged along a road (outside a city) and a railway over this, for its pull (#358)
const CHAIN_COS = Math.cos(Math.PI / 6), SU_MOD = 360; // (SU_MOD: a multiple of every markings' and slabs' period, runtime.js)
const LAYER_GAP = 2, PIN_W = 1e4, SEG = 8, MARGIN = 150, ARC = 8, SIMPLIFY = 25, SHAPE_TOL = 15, EDGE_STEP = 4, NET_PAD = 75; // (NET_PAD: the network stored with a chunk reaches this far past it: past every rule's reach, rules.js)
const PAVE = { main: 4.5, street: 3.5 }; // (as roadgrade.js: a city street's pavement, a country road's verge)
// a country place's pavements: only along a street's built-up stretches (OpenStreetMap's sidewalk tags aren't in the
// road data; the buildings are): BUILT_N or more buildings within BUILT_D m of the road per 100 m, averaged over
// BUILT_WIN m along it; stretches shorter than BUILT_MIN m joined to their neighbours
const PAVE_VILLAGE = 1.8, BUILT_D = 30, BUILT_N = 5, BUILT_WIN = 120, BUILT_MIN = 60;
// a country junction's plane: out to JR_K x its widest road's half width + JR_ADD m (at least JR_MIN), not its whole box (a
// lane's junction box reaches far along its arms: an apron of tilted plane over the road there)
const JR_K = 1.5, JR_ADD = 1.5, JR_MIN = 4, EDGE_IN = 0.98, EDGE_MIN = 0.5;
// grade limits: the street network's as roadgrade.js; the ways off it steeper (a farm's service road, a gravel track;
// a footpath steps up the hillside: its OSM line is coarser than its zigzags), and kept within MINOR_OFF m of the ground
const GRADE = { highway: 0.18, main: 0.18, street: 0.22 }, GRADE_MINOR = { service: 0.3, track: 0.35, ped: 0.6 }, MINOR_OFF = 1.5, MINOR_BAND = 2.5, MINOR_SMOOTH = 12; // (alpine: Swiss pass and valley roads reach 15-20%)
const GRADE_CITY = { highway: 0.07, main: 0.12, street: 0.2 }; // (a city's: as roadgrade.js)
// the railways (OpenStreetMap's, bake.py rail_entry: by class): a main or branch line, a yard's or siding's track, a narrow-gauge
// line, a rack railway (the Wengernalpbahn: 25%), a funicular (it follows its hillside: 60% and more). The bed's half width:
// about 3 m of ballast per track plus its shoulders (each OSM way one track: a yard's tracks side by side join into one bed)
export const RAIL_GRADE = [0.04, 0.04, 0.07, 0.25, 1], RAIL_HW = [2.1, 2, 1.8, 1.6, 1.5], RAIL_CLASS = ['main', 'service', 'narrow', 'rack', 'funicular'];
// a level crossing (a railway crossing a road on the ground: they're tied there): a plane like a junction's over both, out past
// the corners where the road's strip and the bed cross, LX_ADD m more (LX_MIN..LX_MAX)
const LX_ADD = 0.75, LX_MIN = 4, LX_MAX = 35, VERTEX_AT = 0.3;
// the shore (a place on the sea, loc.shore): a road (none of them bridges here) is held at least FREEBOARD m above the
// world's water level: the height grid blurs a coastal road's narrow strip of land between the hillside and the lagoon,
// and a motu's paths, down into the water
const FREEBOARD = 0.5, WET = 0.5, WET_APPROACH = 200;
const PLANE_ACROSS = 0.5, CROSS_MAX = 0.3;
// (a road's vertical curves (#358 waves): the most its grade may change per metre along it, a street's and a main road's or
// a highway's: a crest or a sag rounded over tens of metres, not a grade limit's ramp meeting the profile at one station)
const VC_STREET = 0.01, VC_MAIN = 0.006;
// the measured roads (#603 step 3; a place's roads.json "measured", tools/bake/layout.mjs opts.measured): each street's,
// main road's and highway's station pulled to the robust median of the measured ground across its carriageway (MED_ACROSS
// samples edge to edge, at MED_ALONG m before, at and after it), not the ground under its centre line alone; then smoothed
// along the road within its grade and vertical-curve limits as before. Its junctions are no planes: each arm keeps its own
// level cross-section, the junction the arms' surfaces blended (rules.js warp). A level crossing keeps its plane
const MED_ACROSS = 5, MED_ALONG = [-3, 0, 3];
const RELAX_OFF = 2, RELAX_HOPS = 3, RELAX_MAX = 1, RELAX_STREET = 0.3, RELAX_MAIN = 0.2, PLANE_MAX = 0.25, PLANE_MAX_CITY = 0.2, RELAX_WG = 1, RELAX_ROUNDS = 4;
const cm = (v) => Math.round(v * 100);

export function bakeLayout(w, chunks, log = () => {}, opts = {}) {
  const M = !!opts.measured; // (the place's measured roads, #603 step 3)
  const T = {}, tic = (k, t0) => { T[k] = (T[k] || 0) + performance.now() - t0; log(`  [layout] ${k} ${Math.round(T[k])} ms`); }, city = !!w.loc.city, g = naturalGround(w), wl = w.loc.shore ? w.waterLevel : -Infinity;
  const ix0 = Math.min(...chunks.map((c) => c[0])), ix1 = Math.max(...chunks.map((c) => c[0])), iz0 = Math.min(...chunks.map((c) => c[1])), iz1 = Math.max(...chunks.map((c) => c[1]));
  /* (a scoped bake held to a full one (tools/bake/layout.mjs, opts): its network out to opts.margin, each way that reaches it whole
     (opts.whole: the same stations and stored shape as the full bake's), the junctions about them all; opts.hold pins the stations
     outside its free area at the full bake's heights; opts.rounds, opts.passes and opts.chains: the full bake's relax rounds,
     enforce passes and markings' chain lengths) */
  const MG = opts.margin ?? MARGIN, R = { x0: ix0 * CHUNK - MG, x1: (ix1 + 1) * CHUNK + MG, z0: iz0 * CHUNK - MG, z1: (iz1 + 1) * CHUNK + MG }, inR = (p, m = 0) => p.x > R.x0 - m && p.x < R.x1 + m && p.z > R.z0 - m && p.z < R.z1 + m;
  let inRJ = inR;
  // ---- 1. network
  let t0 = performance.now();
  const V = [], node = new Map(), runs = [], rdId = new Map(), built = city ? null : builtUp(w); // (built: a country place's built-up stretches)
  const newVar = (x, z) => (V.push({ x, z, g: g(x, z) }), V.length - 1);
  // (a road's stretches on bridge decks or in tunnels' tubes aren't the ground's: they're stored as decks and tubes
  // (offRuns), drawn by today's bridge and tube meshes at their own profile (roads.js); the stretches either side are
  // roads of their own, each ending where the deck or tube begins (cutA, cutB), held there at the deck's or tube's height
  // (pins) so the two meet without a step; a node a road shares with a deck or a tube is held at its height too)
  const GATE_FREE = 50, offRuns = [], pins = new Map(), pinNode = new Map(), endNode = new Map(), skewNode = new Map(); /* (skewNode: a node where a tube ends, its headwall's angle there, tubes.js headwalls) */
  const ways = [...w.net.roads, ...railWays(w, g, M)], wayIx = new Map(ways.map((rd, q) => [rd, q])); /* (wayIx: a run's id, its way's place here and its first point: the same in a full bake and a scoped one) */
  for (const rd of ways) {
    if (rd.kind === 'rail' && rd.rail == null) continue; // (a made-up place's one rail line, roads.js: not the layout's)
    const n0 = rd.pts.length, P = rd.closed ? [...rd.pts, rd.pts[0]] : rd.pts, n = P.length; let a = -1, b = -1; // (a roundabout's ring: closed as a line)
    for (let i = 0; i < n; i++) if (inR(P[i])) { if (a < 0) a = i; b = i; }
    if (a < 0) continue;
    if (opts.whole) { a = 0; b = n - 1; } else { a = Math.max(0, a - 1); b = Math.min(n - 1, b + 1); }
    // (on the sea, loc.shore: a way off the street network out in the water isn't the layout's either: a resort's walkway out
    // to its overwater bungalows, on a pier the game draws as its deck)
    const wet = (i) => rd.minor && g(P[i % n0].x, P[i % n0].z) < wl - WET;
    const off = (i) => (rd.baked || (rd.bridge?.[i % n0] && rd.bridge?.[(i + 1) % n0]) ? 'deck' : rd.tube?.[i % n0] && rd.tube?.[(i + 1) % n0] ? (rd.railsOnly ? 'rails' : 'tube') : wet(i) || wet(i + 1) ? 'wet' : null), jn = new Map(rd.jn || []), cut = (t) => (t === 'wet' ? null : t);
    for (let s0 = a; s0 < b;) {
      const ty = off(s0); let e0 = s0 + 1; while (e0 < b && off(e0) === ty) e0++;
      if (ty === 'wet') { s0 = e0; continue; }
      if (ty) { const pts = [], ys = []; for (let i = s0; i <= e0; i++) { pts.push([P[i].x, P[i].z]); ys.push(P[i].y); const nd = jn.get(i % n0); if (nd != null && !pinNode.has(nd)) pinNode.set(nd, P[i].y); if (nd != null && (i === s0 || i === e0) && !endNode.has(nd)) endNode.set(nd, ty); if (nd != null && (i === s0 || i === e0) && rd.skew?.has(i % n0)) skewNode.set(nd, rd.skew.get(i % n0)); }
        offRuns.push({ id: wayIx.get(rd) + ':' + s0 + ty[0], rail: rd.rail ?? -1, off: ty, rd, keepAll: !!rd.keepShape || ty === 'deck' || ty === 'tube', /* (a deck's or tube's every point: its tarmac then follows the very profile roads.js builds its slab and tube from; simplified, its chords ran under a humped deck's slab, which showed through, #358 pins 7, 8) */ osmPts: pts, pts, ys, kind: rd.kind, minor: !!rd.minor, surf: rd.surf || 0, hw: rd.width / 2, lanes: rd.lanes || (rd.oneway ? 1 : 2), oneway: !!rd.oneway, pave: 0 }); s0 = e0; continue; }
      // (in a country place, a street's stretch split again where it enters or leaves a built-up stretch: PAVE_VILLAGE)
      const parts = []; if (built && !rd.minor && rd.kind !== 'highway') { const f = built(P, s0, e0); let s1 = s0; for (let q = s0 + 1; q <= e0; q++) if (q === e0 || f[q - s0] !== f[q - s0 - 1]) { parts.push([s1, q, f[s1 - s0]]); s1 = q; } } else parts.push([s0, e0, false]);
      const cA = cut(s0 > a ? off(s0 - 1) : a > 0 ? off(a - 1) : null), cB = cut(e0 < b ? off(e0) : b < n - 1 ? off(b) : null);
      for (const [s1, e1, village] of parts) {
        const pts = [], vars = [], osm = []; // (osm: which of pts are the road's own points)
        for (let i = s1; i <= e1; i++) {
          if (i > s1) { const p = P[i - 1], q = P[i], l = Math.hypot(q.x - p.x, q.z - p.z), k = Math.ceil(l / SEG); for (let s = 1; s < k; s++) { const x = p.x + (q.x - p.x) * s / k, z = p.z + (q.z - p.z) * s / k; pts.push([x, z]); const v = newVar(x, z); vars.push(v); if (rd.keepShape && rd.kind === 'rail') pins.set(v, p.y + (q.y - p.y) * s / k); } } /* (a funicular's stations between its points on its line too, railWays) */
          const nd = jn.get(i % n0) ?? (!(rd.closed && i === n0) && (i === s1 || i === e1) && parts.length > 1 ? `${rdId.get(rd) ?? rdId.set(rd, rdId.size).get(rd)}:${i}` : null); // (where a stretch is split: one point for both)
          let v; if (nd != null && node.has(nd)) v = node.get(nd); else if (rd.closed && i === n0 && vars.length) v = vars[0]; else { v = newVar(P[i].x, P[i].z); if (nd != null) node.set(nd, v); }
          osm.push(pts.length); pts.push([P[i].x, P[i].z]); vars.push(v); if (rd.approach?.has(i % n0) && !pins.has(v)) pins.set(v, P[i].y); if (rd.gate && !pins.has(v) && P[i].x < rd.gate.x - GATE_FREE && Math.abs(P[i].z - rd.gate.z) < 26) pins.set(v, rd.gate.h); /* (the airport's landside road: level at the gate's height through the gate, as the World grades it (roads.js gatePins): the solve on the natural ground's lattice (#358) raised it a metre there. Not the levelled strip's last GATE_FREE m: the road's ramp up from it starts there, not in a step at the strip's end, canyon) */ /* (a tunnel's approach to a bridge: on its straight line, tubes.js approachDecks) */
        }
        const minor = !!rd.minor, kind = rd.kind, rail = rd.rail ?? -1, cutA = s1 === s0 ? cA : null, cutB = e1 === e0 ? cB : null;
        if (cutA) pins.set(vars[0], P[s1].y); if (cutB) pins.set(vars[vars.length - 1], P[e1].y);
        const skA = cutA === 'tube' ? rd.skew?.get(s1 % n0) ?? 0 : 0, skB = cutB === 'tube' ? rd.skew?.get(e1 % n0) ?? 0 : 0; /* (the headwall's angle where it stops at a tube, tubes.js headwalls) */
        if (rd.pinA != null && s1 === 0) pins.set(vars[0], rd.pinA); if (rd.pinB != null && e1 === n - 1) pins.set(vars[vars.length - 1], rd.pinB); // (a railway ending on a double tube's portal beside its track: bake.js mergeBores)
        runs.push({ id: wayIx.get(rd) + ':' + s1, rail, cutA, cutB, skA, skB, rd, osmPts: osm.map((k) => pts[k]), kind, minor, surf: rd.surf || 0, hw: rd.width / 2, lanes: rd.lanes || (rd.oneway ? 1 : 2), oneway: !!rd.oneway, layer: rd.layer || 0, pts, vars, grade: rail >= 0 ? RAIL_GRADE[rail] : minor ? GRADE_MINOR[kind] ?? 0.3 : (city ? GRADE_CITY : GRADE)[kind] ?? 0.2, pave: city && !minor && !rd.baked && PAVE[kind] ? PAVE[kind] : village ? PAVE_VILLAGE : 0 });
      }
      s0 = e0;
    }
  }
  for (const [nd, y] of pinNode) { const v = node.get(nd); if (v != null && !pins.has(v)) pins.set(v, y); }
  if (opts.whole) { const J = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }; for (const r of [...runs, ...offRuns]) for (const [x, z] of r.pts) { J.x0 = Math.min(J.x0, x - MARGIN); J.x1 = Math.max(J.x1, x + MARGIN); J.z0 = Math.min(J.z0, z - MARGIN); J.z1 = Math.max(J.z1, z + MARGIN); } inRJ = (p) => p.x > J.x0 && p.x < J.x1 && p.z > J.z0 && p.z < J.z1; }
  // (a road ending where a deck or tube ends (a whole-bridge way, bake.py's decks over water) ends there as at a cut)
  // (a railway's: a deck's or a tube's, by which it ends at: a tube's portal is an opening)
  { const at = new Map(), sk = new Map(); for (const [nd, ty] of endNode) { const v = node.get(nd); if (v != null) { at.set(v, ty); if (skewNode.has(nd)) sk.set(v, skewNode.get(nd)); } }
    for (const r of runs) { const c = (v) => (r.rail >= 0 || at.get(v) === 'tube' ? at.get(v) : 'deck'); /* (a road ending where a tunnel's mapped way ends, tubes.js MAPPED: a portal there too, #358) */ if (!r.cutA && at.has(r.vars[0])) { r.cutA = c(r.vars[0]); r.skA = r.cutA === 'tube' ? sk.get(r.vars[0]) ?? 0 : 0; } if (!r.cutB && at.has(r.vars[r.vars.length - 1])) { r.cutB = c(r.vars[r.vars.length - 1]); r.skB = r.cutB === 'tube' ? sk.get(r.vars[r.vars.length - 1]) ?? 0 : 0; } } }
  const pinAll = () => { for (const [k, y] of pins) h[k] = y; };
  // (roads crossing without a shared node, on the same layer: tied at the crossing; on different layers too where their graded
  // heights there (World.net's) are within LAYER_GAP m: one can't pass over the other (a tunnel's approach in a cut too shallow
  // for the street over it), so they cross on one surface, not two blended into a hump)
  const yOn = (rd, x, z) => { const P = rd.pts; let best = Infinity, y = NaN; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (d < best) { best = d; y = a.y + (b.y - a.y) * t; } } return y; };
  const nearLayers = (A, B, list, p, q) => { if (!A.rd || !B.rd || A.rail >= 0 || B.rail >= 0 || A.minor || B.minor) return false; const [, sa] = list[p], [, sb] = list[q], [ax, az] = A.pts[sa], [bx, bz] = A.pts[sa + 1], [cx, cz] = B.pts[sb], [dx, dz] = B.pts[sb + 1];
    const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx); if (Math.abs(den) < 1e-9) return false; const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den, x = ax + (bx - ax) * t, z = az + (bz - az) * t, ya = yOn(A.rd, x, z), yb = yOn(B.rd, x, z);
    return Number.isFinite(ya) && Number.isFinite(yb) && Math.abs(ya - yb) < LAYER_GAP; };
  const lxAt = [], eqs = []; // (the level crossings; two points to be at one height)
  const lxOf = (A, B, x, z, ax, az, bx, bz, cx, cz, dx, dz) => { const [R, T] = A.rail >= 0 ? [B, A] : [A, B], la = Math.hypot(bx - ax, bz - az) || 1, lb = Math.hypot(dx - cx, dz - cz) || 1, c = Math.abs(((bx - ax) * (dx - cx) + (bz - az) * (dz - cz)) / la / lb), sn = Math.max(0.2, Math.sqrt(Math.max(0, 1 - c * c)));
    const a = R.hw + (R.pave || 0), b = T.hw; return { x, z, r: Math.min(LX_MAX, Math.max(LX_MIN, Math.sqrt(a * a + b * b + 2 * a * b * c) / sn + LX_ADD)) }; };
  { const segGrid = new Map(), C = 20, key = (i, j) => i * 100003 + j, ins = runs.map(() => []);
    runs.forEach((r, ri) => { for (let s = 0; s + 1 < r.pts.length; s++) { const [ax, az] = r.pts[s], [bx, bz] = r.pts[s + 1]; for (let i = Math.floor(Math.min(ax, bx) / C); i <= Math.floor(Math.max(ax, bx) / C); i++) for (let j = Math.floor(Math.min(az, bz) / C); j <= Math.floor(Math.max(az, bz) / C); j++) { const k = key(i, j); (segGrid.get(k) || segGrid.set(k, []).get(k)).push([ri, s]); } } });
    const seen = new Set();
    for (const list of segGrid.values()) for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const [ra, sa] = list[p], [rb, sb] = list[q]; if (ra === rb || (runs[ra].layer !== runs[rb].layer && !nearLayers(runs[ra], runs[rb], list, p, q))) continue;
      const id = ra < rb ? `${ra}:${sa}:${rb}:${sb}` : `${rb}:${sb}:${ra}:${sa}`; if (seen.has(id)) continue; seen.add(id);
      const A = runs[ra], B = runs[rb], [ax, az] = A.pts[sa], [bx, bz] = A.pts[sa + 1], [cx, cz] = B.pts[sb], [dx, dz] = B.pts[sb + 1];
      const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx); if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den; if (t <= 0.02 || t >= 0.98 || u <= 0.02 || u >= 0.98) continue;
      const va = [A.vars[sa], A.vars[sa + 1]], vb = [B.vars[sb], B.vars[sb + 1]]; if (va.some((v) => vb.includes(v))) continue; // (already a junction)
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t, v = newVar(x, z); V[v].tie = true; ins[ra].push([sa, t, x, z, v]); ins[rb].push([sb, u, x, z, v]);
      if ((A.rail >= 0) !== (B.rail >= 0)) lxAt.push(lxOf(A, B, x, z, ax, az, bx, bz, cx, cz, dx, dz));
    }
    // (a railway crossing a road on the ground (a level crossing; or another railway, a diamond): where the crossing is one of
    // their own points (OpenStreetMap's crossing node: within VERTEX_AT m of it) the other is tied to that point; both: one
    // to the other, level (eqs). A road's crossings with a road are as above)
    const seenX = new Set();
    for (const list of segGrid.values()) for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const [ra, sa] = list[p], [rb, sb] = list[q], A = runs[ra], B = runs[rb]; if (ra === rb || A.layer !== B.layer || !(A.rail >= 0 || B.rail >= 0)) continue;
      const [ax, az] = A.pts[sa], [bx, bz] = A.pts[sa + 1], [cx, cz] = B.pts[sb], [dx, dz] = B.pts[sb + 1];
      const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx); if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den, lA = Math.hypot(bx - ax, bz - az), lB = Math.hypot(dx - cx, dz - cz);
      if (t < -VERTEX_AT / lA || t > 1 + VERTEX_AT / lA || u < -VERTEX_AT / lB || u > 1 + VERTEX_AT / lB) continue;
      const inA = t > 0.02 && t < 0.98, inB = u > 0.02 && u < 0.98; if (inA && inB) continue; // (both inside their segments: tied above)
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t, id = Math.min(ra, rb) + ':' + Math.max(ra, rb) + ':' + Math.round(x * 2) + ',' + Math.round(z * 2); if (seenX.has(id)) continue; seenX.add(id);
      const vA = t * lA < VERTEX_AT ? A.vars[sa] : (1 - t) * lA < VERTEX_AT ? A.vars[sa + 1] : null, vB = u * lB < VERTEX_AT ? B.vars[sb] : (1 - u) * lB < VERTEX_AT ? B.vars[sb + 1] : null;
      if (vA != null && vA === vB) continue;
      if (vA == null && vB == null) continue; // (near a segment's end but past it: the next segment's crossing)
      if (vA != null && vB != null) eqs.push([vA, vB]); else if (vA != null) { if (!inB) continue; ins[rb].push([sb, u, x, z, vA]); V[vA].tie = true; } else { if (!inA) continue; ins[ra].push([sa, t, x, z, vB]); V[vB].tie = true; }
      if ((A.rail >= 0) !== (B.rail >= 0)) lxAt.push(lxOf(A, B, x, z, ax, az, bx, bz, cx, cz, dx, dz));
    }
    runs.forEach((r, ri) => { if (!ins[ri].length) return; ins[ri].sort((a, b) => a[0] - b[0] || a[1] - b[1]); const pts = [], vars = []; let q = 0;
      for (let s = 0; s < r.pts.length; s++) { pts.push(r.pts[s]); vars.push(r.vars[s]); while (q < ins[ri].length && ins[ri][q][0] === s) { pts.push([ins[ri][q][2], ins[ri][q][3]]); vars.push(ins[ri][q][4]); q++; } }
      r.pts = pts; r.vars = vars; T.ties = (T.ties || 0) + ins[ri].length / 2; });
  }
  // (a station on each road where it crosses a junction's circle (just inside: one of the plane's members): the plane and the
  // road meet there, and the road leaves it within its grade. Without it the plane runs on to the circle past its last member
  // (up to SEG m in) at its own slope while the road takes its own, metres apart on a steep arm, and the blend between them
  // (rules.js JBLEND) climbs half a metre in a metre)
  { const hw0 = new Map(); for (const r of runs) if (!r.minor) for (const v of r.vars) hw0.set(v, Math.max(hw0.get(v) || 0, r.hw));
    const circ = [], CC = 40, cg = new Map(); for (const j of w.net.junctions) { if (!inRJ(j)) continue; let r = 0; for (let q = 0; q < j.box.length; q += 2) r = Math.max(r, Math.hypot(j.box[q] - j.x, j.box[q + 1] - j.z)); r = Math.min(35, Math.max(6, r)); if (!city) { const v = node.get(j.nd), hw = v != null ? hw0.get(v) : null; if (hw) r = Math.min(r, Math.max(JR_MIN, JR_K * hw + JR_ADD)); }
      const c = [j.x, j.z, r * EDGE_IN]; circ.push(c); for (let a = Math.floor((j.x - r) / CC); a <= Math.floor((j.x + r) / CC); a++) for (let b = Math.floor((j.z - r) / CC); b <= Math.floor((j.z + r) / CC); b++) (cg.get(a * 100003 + b) || cg.set(a * 100003 + b, []).get(a * 100003 + b)).push(c); }
    let added = 0; for (const r of runs) { if (r.off) continue; const ins = [];
      for (let s = 0; s + 1 < r.pts.length; s++) { const [ax, az] = r.pts[s], [bx, bz] = r.pts[s + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 2 * EDGE_MIN) continue; const seen = new Set();
        for (let a = Math.floor(Math.min(ax, bx) / CC); a <= Math.floor(Math.max(ax, bx) / CC); a++) for (let b = Math.floor(Math.min(az, bz) / CC); b <= Math.floor(Math.max(az, bz) / CC); b++) for (const c of cg.get(a * 100003 + b) || []) { if (seen.has(c)) continue; seen.add(c); const [cx, cz, cr] = c, ia = Math.hypot(ax - cx, az - cz) < cr, ib = Math.hypot(bx - cx, bz - cz) < cr; if (ia === ib) continue;
          const fx = ax - cx, fz = az - cz, A = L * L, B = 2 * (fx * dx + fz * dz), Cq = fx * fx + fz * fz - cr * cr, D = B * B - 4 * A * Cq; if (D < 0) continue; const t = ia ? (-B + Math.sqrt(D)) / (2 * A) : (-B - Math.sqrt(D)) / (2 * A); if (t * L < EDGE_MIN || (1 - t) * L < EDGE_MIN) continue; ins.push([s, t, ax + dx * t, az + dz * t]); } }
      if (!ins.length) continue; ins.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const pts = [], vars = []; let q = 0;
      for (let s = 0; s < r.pts.length; s++) { pts.push(r.pts[s]); vars.push(r.vars[s]); while (q < ins.length && ins[q][0] === s) { (r.keepAt ||= new Set()).add(pts.length); pts.push([ins[q][2], ins[q][3]]); vars.push(newVar(ins[q][2], ins[q][3])); q++; added++; } } /* (kept in its stored shape: keepLine) */
      r.pts = pts; r.vars = vars; }
    T.edgeStations = added; }
  for (const r of runs) { r.s = [0]; for (let i = 1; i < r.pts.length; i++) r.s.push(r.s[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1])); }
  tic('networkMs', t0);
  // ---- 2. height solve
  t0 = performance.now();
  const nv = V.length, floor = wl + FREEBOARD, med = M ? roadbedMedian(V, runs, g, offRuns) : null, g0 = (k) => (med && med[k] === med[k] ? med[k] : V[k].g), gt = Float64Array.from(V, (v, k) => Math.max(g0(k), floor)), h = Float64Array.from(gt), edges = [], nb = V.map(() => []); // (gt: the ground each station is pulled to: the natural ground (measured roads: its median across the carriageway), above the water)
  /* (the measured roads, #603 step 4c: a road passing under a deck has no measured roadbed there: the bare earth is filled in under the
     deck, level with the ground either side of it (an underpass under the TMX's ramps came out at the deck's own level, pin 17). Its
     stations under a deck's footprint (and UNDER_PAD m past it) taken along the road from its own stations either side) */
  if (M) { const C = 20, grid = new Map(); for (const t of offRuns) { if (t.off !== 'deck' || t.rail >= 0 || t.pts.length < 2) continue; for (let i = 0; i + 1 < t.pts.length; i++) { const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], W = t.hw + UNDER_PAD; for (let a = Math.floor((Math.min(ax, bx) - W) / C); a <= Math.floor((Math.max(ax, bx) + W) / C); a++) for (let b = Math.floor((Math.min(az, bz) - W) / C); b <= Math.floor((Math.max(az, bz) + W) / C); b++) (grid.get(a * 100003 + b) || grid.set(a * 100003 + b, []).get(a * 100003 + b)).push([t, i]); } }
    const under = (k, L0) => { const x = V[k].x, z = V[k].z; for (const [t, i] of grid.get(Math.floor(x / C) * 100003 + Math.floor(z / C)) || []) { const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, u = ((x - ax) * dx + (z - az) * dz) / L2; if (u < 0 || u > 1) continue; if (Math.hypot(x - ax - dx * u, z - az - dz * u) > t.hw + UNDER_PAD) continue; if ((t.rd?.layer || 0) > L0 || t.ys[i] + (t.ys[i + 1] - t.ys[i]) * u - gt[k] > UNDER_DY_MIN) return true; } return false; }; /* (under it: on a lower OSM layer, or its ground UNDER_DY_MIN m under the deck) */
    let n = 0; for (const r of runs) { if (r.rail >= 0 || r.minor) continue; const m = r.vars.length, U = r.vars.map((k) => !pins.has(k) && under(k, r.layer || 0)); if (!U.some(Boolean) || U.every(Boolean)) continue;
      for (let i = 0; i < m; i++) { if (!U[i]) continue; let a = i, b = i; while (a >= 0 && U[a]) a--; while (b < m && U[b]) b++; const ya = a >= 0 ? gt[r.vars[a]] : NaN, yb = b < m ? gt[r.vars[b]] : NaN, k = r.vars[i];
        const y = ya === ya && yb === yb ? ya + (yb - ya) * (r.s[i] - r.s[a]) / ((r.s[b] - r.s[a]) || 1) : ya === ya ? ya : yb; if (y === y && y < gt[k]) { gt[k] = h[k] = y; n++; } } }
    T.underFilled = n; }
  /* (the measured roads, #603 step 4c: a street's pavement no wider than reaches another road's carriageway at another level beside it
     (PAVE_LEVEL m apart on the ground: a street at the edge of a trench, its pavement over the ramp in it (-15,-9, the Cross Bronx), the
     ramp's lane drawn under the pavement's slope 2 m over it)) */
  if (M) { const C = 20, grid = new Map(); runs.forEach((r) => { if (r.minor || r.rail >= 0) return; for (let i = 0; i + 1 < r.vars.length; i++) { const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1]; for (let a = Math.floor((Math.min(ax, bx) - 15) / C); a <= Math.floor((Math.max(ax, bx) + 15) / C); a++) for (let b = Math.floor((Math.min(az, bz) - 15) / C); b <= Math.floor((Math.max(az, bz) + 15) / C); b++) (grid.get(a * 100003 + b) || grid.set(a * 100003 + b, []).get(a * 100003 + b)).push([r, i]); } });
    let n = 0; for (const r of runs) { if (!r.pave) continue; let pv = r.pave; for (let q = 0; q < r.vars.length; q++) { const k = r.vars[q], x = V[k].x, z = V[k].z; for (const [o, i] of grid.get(Math.floor(x / C) * 100003 + Math.floor(z / C)) || []) { if (o === r) continue; const [ax, az] = o.pts[i], [bx, bz] = o.pts[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d >= r.hw + pv + o.hw) continue; const go = gt[o.vars[i]] + (gt[o.vars[i + 1]] - gt[o.vars[i]]) * t; if (!(Math.abs(go - gt[k]) > PAVE_LEVEL)) continue; pv = Math.max(PAVE_MIN, Math.min(pv, d - r.hw - o.hw)); } }
      if (pv < r.pave) { r.pave = pv; n++; } } T.paveClamped = n; }
  const lo = crownFloor(V, runs, offRuns, pins, floor, T, M); // (each station's lowest: the floor, or over a tube near its portal its crown's)
  /* (but a road within WET_APPROACH m of a tunnel's end: not held over the water, its approach going down to a portal below the water
     level in its cut (New York's river tunnels), #358) */
  if (floor > -Infinity) { const EC = 100, ends = new Map(); for (const t of offRuns) { if (t.off !== 'tube' || t.pts.length < 2) continue; for (const p of [t.pts[0], t.pts[t.pts.length - 1]]) { const k = Math.floor(p[0] / EC) * 100003 + Math.floor(p[1] / EC); (ends.get(k) || ends.set(k, []).get(k)).push(p); } }
    if (ends.size) for (let k = 0; k < nv; k++) { const v = V[k], i0 = Math.floor(v.x / EC), j0 = Math.floor(v.z / EC); let near = false; for (let i = i0 - 2; i <= i0 + 2 && !near; i++) for (let j = j0 - 2; j <= j0 + 2 && !near; j++) for (const p of ends.get(i * 100003 + j) || []) if (Math.hypot(p[0] - v.x, p[1] - v.z) < WET_APPROACH) { near = true; break; }
      if (near) { gt[k] = h[k] = g0(k); if (lo[k] === floor) lo[k] = -Infinity; } } }
  const up = deckCeil(V, runs, offRuns, pins, T); /* (each station's highest: under a rail deck over it, its underside less the clearance) */
  if (M) { const keep = new Set(); for (const r of runs) if (r.rail >= 0 && !r.rd?.floor) for (const v of r.vars) if (!med.cut.has(v)) keep.add(v); T.deckCeil.short = 0; for (let k = 0; k < nv; k++) { if (keep.has(k)) continue; if (up[k] < gt[k] - 0.05) T.deckCeil.short++; up[k] = Infinity; } } /* (but a railway not in a cut (roadbedMedian: no floor), under a road's deck (Grand Central's yard under the Park Ave viaduct round it, OSM's tracks under the terminal on no layer) is held under the deck as before: a deck that low over it means the track is under the ground there, which the bare earth doesn't show) */ /* (the measured roads, #603 step 4c: nothing under a deck is lowered to clear it: the deck rises (tubes.js smoothDecks). short: the stations it would have lowered) */
  const lift = () => { let n = 0; for (let k = 0; k < nv; k++) { if (h[k] < lo[k]) { if (!pins.has(k)) { h[k] = lo[k]; n++; } } else if (h[k] > up[k] && !pins.has(k)) { h[k] = up[k]; n++; } } return n; }; /* (the bounds first: a pin's lookup only where one applies) */
  for (const r of runs) for (let i = 0; i + 1 < r.vars.length; i++) { const a = r.vars[i], b = r.vars[i + 1]; if (a === b) continue; const l = Math.max(0.5, r.s[i + 1] - r.s[i]); edges.push([a, b, l, r.grade, r.rail, r.grade]); nb[a].push([b, 1 / l]); nb[b].push([a, 1 / l]); }
  for (const [a, b] of eqs) { edges.push([a, b, 0.5, 0, -1, 0, true]); nb[a].push([b, 2]); nb[b].push([a, 2]); } // (a crossing at both ways' own points: level)
  // (a railway whose bed overlaps a road's footprint beside it (its line closer to the road's than their half widths and SIDE_PAD: a track on
  // the road's verge, Lauterbrunnen 11,4 and 20,13): each such station tied level to the road's nearest, as a level crossing's
  // are: one beside the other at one height, not the track on the road's bank with a step under its rail, #358)
  const level = []; // (a street's station on another's carriageway: [station, the other's two stations, t between them], held level (enforce))
  const follow = []; // (a track's station on a road: [station, the road's two stations, t between them], set after the solve)
  { const C = 16, grid = new Map(), merged = new Map(); let ties = 0; for (const r of runs) { if (r.minor && r.rail < 0) continue; for (let q = 0; q + 1 < r.vars.length; q++) { const A = V[r.vars[q]], B = V[r.vars[q + 1]]; /* (a road's, or another railway's: tracks side by side on one bed, level across) */ for (let i = Math.floor(Math.min(A.x, B.x) / C); i <= Math.floor(Math.max(A.x, B.x) / C); i++) for (let j = Math.floor(Math.min(A.z, B.z) / C); j <= Math.floor(Math.max(A.z, B.z) / C); j++) { const k = i + ',' + j; (grid.get(k) || grid.set(k, []).get(k)).push([r, q]); } } }
    for (const r of runs) { const road = !(r.rail >= 0); if (road && (r.minor || !r.rd)) continue; for (let ia = 0; ia < r.vars.length; ia++) { const a = r.vars[ia]; if (pins.has(a)) continue; const x = V[a].x, z = V[a].z, i0 = Math.floor(x / C), j0 = Math.floor(z / C); let best = null, bd = Infinity;
      const ra = V[r.vars[Math.max(0, ia - 1)]], rb = V[r.vars[Math.min(r.vars.length - 1, ia + 1)]], rl = Math.hypot(rb.x - ra.x, rb.z - ra.z) || 1, rux = (rb.x - ra.x) / rl, ruz = (rb.z - ra.z) / rl;
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const [o, q] of grid.get(i + ',' + j) || []) { if (o === r) continue; const va = o.vars[q], vb = o.vars[q + 1], A = V[va], B = V[vb], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - A.x) * dx + (z - A.z) * dz) / L2)), d = Math.hypot(x - A.x - dx * t, z - A.z - dz * t);
        /* (a road: only beside another road whose surface it overlaps (no verge between), along it, at about its height in the World (not one stacked over it): their two carriageways one surface, level across, not creased where each's own profile meets the other's, #358 d9) */
        if (road) { if (o.rail >= 0 || o.minor || !o.rd || d >= o.hw + r.hw - SIDE_OVERLAP || Math.abs((dx * rux + dz * ruz) / Math.sqrt(L2)) < MERGE_COS) continue; const y1 = yOn(r.rd, x, z), y2 = yOn(o.rd, x, z); if (!(Math.abs(y1 - y2) < SIDE_ROAD_DY)) continue; }
        /* (a track by a road: only on it (its bed over the road's carriageway or pavement, no verge pad); a track by a track: on one bed, the verge between them counted) */
        const onRoad = !road && !(o.rail >= 0); if (onRoad && (o.minor || d >= o.hw + (o.pave || 0) + r.hw)) continue;
        if (road) { const m = merged.get(o); if (!m || d < m[0]) merged.set(o, [d, va, vb, t]); continue; } /* (a street: every street whose carriageway it's on, each its own tie (three carriageways overlapping: each to both others)) */
        if (d < bd && d < o.hw + r.hw + (onRoad ? o.pave || 0 : SIDE_PAD)) { bd = d; best = [va, vb, t, Math.sqrt(L2), o.grade, onRoad]; } }
      if (road) { for (const [, va, vb, t] of merged.values()) { if (va === a || vb === a) continue; if (!pins.has(va) && !pins.has(vb)) level.push(a, va, vb, t); for (const [v, f] of [[va, 1 - t], [vb, t]]) if (f >= 1e-3) { nb[a].push([v, 2 * f]); nb[v].push([a, 2 * f]); } ties++; } merged.clear(); continue; }
      /* (the point beside it on the other: between that segment's two stations, at t; a tie to each, pulled by its share and
         allowed the other's grade over its distance along: level across, not skewed by a station metres along it) */
      if (best == null) continue; const [va, vb, t, sl, gO, onRoad] = best; if (va === a || vb === a) continue;
      /* (a track on a road follows it: no tie in the solve (the road never moved for the track); after it, the station set to the road's height there and held, the track's own stations either side easing to it (follow)) */
      if (onRoad) { follow.push(a, va, vb, t); ties++; continue; }
      /* (a street on another's carriageway (a merge): held exactly level with the other there, the point between its two stations (enforce's levels), not each within the other's grade of a station metres along (a metre and more apart on a highway), #358) */
      for (const [v, f, dl] of [[va, 1 - t, t * sl], [vb, t, (1 - t) * sl]]) { if (f < 1e-3 || pins.has(v)) continue; const l = Math.max(0.5, Math.hypot(V[v].x - x, V[v].z - z)); edges.push([a, v, l, (gO * dl + 0.005) / l, -1, 0, true]); nb[a].push([v, 2 * f]); nb[v].push([a, 2 * f]); } ties++; } }
    T.sideTies = ties; }
  const railVar = new Set(); for (const r of runs) if (r.rail >= 0) for (const v of r.vars) railVar.add(v);
  // (the solve's inner loops read typed copies, in the same order with the same values: the same arithmetic, faster. EG
  // is each edge's grade limit (edges[e][3] kept with it); nbAt/nbO/nbW each station's neighbours, as nb's; isPin: pins)
  const ne = edges.length, EA = Int32Array.from(edges, (e) => e[0]), EB = Int32Array.from(edges, (e) => e[1]), EL = Float64Array.from(edges, (e) => e[2]), EG = Float64Array.from(edges, (e) => e[3]);
  const nbAt = new Int32Array(nv + 1); for (let k = 0; k < nv; k++) nbAt[k + 1] = nbAt[k] + nb[k].length; const nbO = new Int32Array(nbAt[nv]), nbW = new Float64Array(nbAt[nv]);
  for (let k = 0; k < nv; k++) nb[k].forEach(([o, wt], q) => { nbO[nbAt[k] + q] = o; nbW[nbAt[k] + q] = wt; });
  const VX = Float64Array.from(V, (v) => v.x), VZ = Float64Array.from(V, (v) => v.z), isPin = new Uint8Array(nv); for (const k of pins.keys()) isPin[k] = 1;
  const vGrid = new Map(), VC = 10; V.forEach((v, k) => { const key = Math.floor(v.x / VC) * 100003 + Math.floor(v.z / VC); (vGrid.get(key) || vGrid.set(key, []).get(key)).push(k); });
  const varsNear = (x, z, r) => { const out = []; for (let i = Math.floor((x - r) / VC); i <= Math.floor((x + r) / VC); i++) for (let j = Math.floor((z - r) / VC); j <= Math.floor((z + r) / VC); j++) for (const k of vGrid.get(i * 100003 + j) || []) if (Math.hypot(V[k].x - x, V[k].z - z) <= r) out.push(k); return out; };
  const JN = [], hwAt = new Map(); for (const r of runs) if (!r.minor) for (const v of r.vars) hwAt.set(v, Math.max(hwAt.get(v) || 0, r.hw));
  for (const j of w.net.junctions) { if (!inRJ(j)) continue; let r = 0; for (let q = 0; q < j.box.length; q += 2) r = Math.max(r, Math.hypot(j.box[q] - j.x, j.box[q + 1] - j.z)); r = Math.min(35, Math.max(6, r)); if (!city) { const v = node.get(j.nd), hw = v != null ? hwAt.get(v) : null; if (hw) r = Math.min(r, Math.max(JR_MIN, JR_K * hw + JR_ADD)); } let m = varsNear(j.x, j.z, r); if (M) { const c = node.get(j.nd); if (c != null) m = m.filter((k) => Math.abs(gt[k] - gt[c]) <= JN_LEVEL); } /* (the measured roads, #603 step 4c: not a station of a road passing under or over the junction at another level, its ground metres off the junction's (a ramp in a trench under an interchange's junction, -15,-9: its lane drawn on the junction's surface 1-2 m over it)) */ if (m.length >= 2) JN.push({ x: j.x, z: j.z, r, m, a: 0, b: 0, c: 0 }); }
  for (const X of lxAt) { if (!inRJ(X)) continue; const m = varsNear(X.x, X.z, X.r); if (m.length >= 2) JN.push({ x: X.x, z: X.z, r: X.r, m, lx: true, a: 0, b: 0, c: 0 }); } // (the level crossings: rules.js streetH)
  if (opts.hold) for (const [k, y] of opts.hold(V, JN)) { pins.set(k, y); isPin[k] = 1; }
  const plane = (J) => { const n = J.m.length; let mx = 0, mz = 0, my = 0, W = 0; for (const k of J.m) { const q = isPin[k] ? PIN_W : 1; mx += q * VX[k]; mz += q * VZ[k]; my += q * h[k]; W += q; } mx /= W; mz /= W; my /= W; let a = 0, b = 0, c = 0, d = 0, e = 0; // (a pinned point, a deck's or tube's end, weighs PIN_W: the plane passes through it)
    for (const k of J.m) { const q = isPin[k] ? PIN_W : 1, X = VX[k] - mx, Z = VZ[k] - mz, Y = h[k] - my; a += q * X * X; b += q * X * Z; c += q * Z * Z; d += q * X * Y; e += q * Z * Y; } const det = a * c - b * b; let gx = n >= 3 && Math.abs(det) > 1e-6 ? (d * c - e * b) / det : 0, gz = n >= 3 && Math.abs(det) > 1e-6 ? (e * a - d * b) / det : 0;
    // (members nearly in a line (less than PLANE_ACROSS m RMS across it: a small junction's few stations along a road that runs
    // through it): the slope across that line isn't known from them. Where it came out steeper than CROSS_MAX (up to 220%:
    // a village's pavement 12 m under its street) the plane takes the slope along the line only, level across it)
    { const m2 = (a + c) / 2, r2 = Math.hypot((a - c) / 2, b), lmin = m2 - r2, lmax = m2 + r2; const th = 0.5 * Math.atan2(2 * b, a - c), ux = Math.cos(th), uz = Math.sin(th); J.line = n >= 3 && lmax > 1e-6 && lmin < PLANE_ACROSS * PLANE_ACROSS * n && Math.abs(gz * ux - gx * uz) > CROSS_MAX; if (J.line) { J.wasLine = true; const sl = (d * ux + e * uz) / lmax; gx = sl * ux; gz = sl * uz; } }
    { const gl = Math.hypot(gx, gz), cap = city ? PLANE_MAX_CITY : PLANE_MAX; if (gl > cap) { gx *= cap / gl; gz *= cap / gl; } } /* (no steeper than its streets may be (relaxed): a plane fitted across arms of different grades can come out steeper than any of them) */
    J.mx = mx; J.mz = mz; J.my = my; J.gx = gx; J.gz = gz; };
  const toPlane = () => { for (const J of JN) { plane(J); if (M && !J.lx && !J.keep) continue; /* (measured roads: fitted (stored), not held to) */ const { my, gx, gz, mx, mz } = J; for (const k of J.m) h[k] = my + gx * (VX[k] - mx) + gz * (VZ[k] - mz); } pinAll(); };
  const clampGrades = (passes) => { for (let p = 0; p < passes; p++) for (let e = 0; e < ne; e++) { const a = EA[e], b = EB[e], d = h[a] - h[b], lim = EG[e] * EL[e]; if (Math.abs(d) > lim) { const ex = (Math.abs(d) - lim) / 2 * Math.sign(d); h[a] -= ex; h[b] += ex; } } pinAll(); };
  // (the ground a road is pulled to, outside a city: the natural ground averaged along the network over GROUND_AVG m (diffused
  // along its edges), not each station's own: the road's profile the hillside's trend, cut and filled through its 10-20 m
  // bumps, not a dip and a rise after every one (#358: Lauterbrunnen's carriageway down off its viaduct, up, then down).
  // Minor ways and railways keep to the ground itself, as does a city's every street (its lots are at its pavements)
  const gp = Float64Array.from(gt); { const cls = new Uint8Array(nv), win = new Float64Array(nv); if (!city) for (const r of runs) if (!r.minor && r.rail < 0) for (const v of r.vars) { cls[v] = 1; win[v] = Math.max(win[v], r.kind === 'highway' || r.kind === 'main' ? GROUND_AVG_MAIN : GROUND_AVG); } /* (a main road's or a highway's over GROUND_AVG_MAIN: cut and filled through a hillside's hump, as one is built, not over it, #358) */ if (!city) for (const r of runs) if (r.rail >= 0) for (const v of r.vars) cls[v] = 2; /* (1 a road, 2 a railway: its own over RAIL_AVG, stiffer, #358; a city's keep their ground, as its streets do) */
    const passOf = (k) => Math.round(1.5 * ((cls[k] === 2 ? RAIL_AVG : win[k]) / SEG) ** 2), maxP = Math.round(1.5 * (Math.max(RAIL_AVG, GROUND_AVG_MAIN) / SEG) ** 2), tmp = new Float64Array(nv);
    for (let it = 0; it < maxP; it++) { for (let k = 0; k < nv; k++) { const c = cls[k]; if (!c || it >= passOf(k)) { tmp[k] = gp[k]; continue; } let s = gp[k], n = 1; for (let q = nbAt[k]; q < nbAt[k + 1]; q++) { const o = nbO[q]; if (cls[o] !== c) continue; s += gp[o]; n++; } tmp[k] = s / n; } gp.set(tmp); }
    // (where a road and a railway meet on the ground (cross, or run along each other), both on the ground itself within CROSS_CORE m of it, the average
    // fading in by CROSS_FADE m: each averaged along its own way came out apart there, a step under the rails (#358, -3,-8))
    { const C = 20, grid = new Map(), X = []; runs.forEach((r, ri) => { for (let s = 0; s + 1 < r.pts.length; s++) { const [ax, az] = r.pts[s], [bx, bz] = r.pts[s + 1]; for (let i = Math.floor(Math.min(ax, bx) / C); i <= Math.floor(Math.max(ax, bx) / C); i++) for (let j = Math.floor(Math.min(az, bz) / C); j <= Math.floor(Math.max(az, bz) / C); j++) { const k = i + ',' + j; (grid.get(k) || grid.set(k, []).get(k)).push([r, s]); } } });
      /* (where a road's line crosses a railway's: a seed. A track along a road's edge is tied level to it instead (the side ties below), the road keeping its average along the rest) */
      for (const r of runs) { if (r.rail >= 0) continue; for (let q = 0; q + 1 < r.pts.length; q++) { const [ax, az] = r.pts[q], [bx, bz] = r.pts[q + 1];
        for (let i = Math.floor(Math.min(ax, bx) / C) - 1; i <= Math.floor(Math.max(ax, bx) / C) + 1; i++) for (let j = Math.floor(Math.min(az, bz) / C) - 1; j <= Math.floor(Math.max(az, bz) / C) + 1; j++) for (const [o, t] of grid.get(i + ',' + j) || []) { if (!(o.rail >= 0)) continue; const [cx, cz] = o.pts[t], [dx, dz] = o.pts[t + 1], den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx); if (Math.abs(den) < 1e-9) continue;
          const u = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den, v = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den; if (u >= 0 && u <= 1 && v >= 0 && v <= 1) X.push([ax + (bx - ax) * u, az + (bz - az) * u]); } } }
      if (X.length) { const XG = new Map(); for (const [x, z] of X) { const k = Math.floor(x / CROSS_FADE) + ',' + Math.floor(z / CROSS_FADE); (XG.get(k) || XG.set(k, []).get(k)).push([x, z]); }
        for (let k = 0; k < nv; k++) { if (!cls[k]) continue; const x = VX[k], z = VZ[k], i0 = Math.floor(x / CROSS_FADE), j0 = Math.floor(z / CROSS_FADE); let d = CROSS_FADE; for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const [px, pz] of XG.get(i + ',' + j) || []) d = Math.min(d, Math.hypot(x - px, z - pz)); if (d < CROSS_FADE) gp[k] = gt[k] + (gp[k] - gt[k]) * Math.max(0, (d - CROSS_CORE) / (CROSS_FADE - CROSS_CORE)); } } }
    for (let k = 0; k < nv; k++) gp[k] = Math.max(gp[k], floor); }
  const WG = opts.WG ?? 0.1; // (the natural ground's pull against the neighbours' 1/l, per station: a weaker pull smoothed hairpins metres off the ground, #297)
  let iters = 0; const wg = new Float64Array(nv).fill(WG); pinAll();
  // (built points (#358): a portal's or a deck's end (a cut, pinned), a junction. Along a road, between two of them less than
  // BUILT_SPAN m apart, at least one a portal or a deck, no pull to the ground: the road a straight grade line from one to the
  // other (out of a tunnel and down to a bridge, up from a bridge to a junction), the ground cut and filled to it, the
  // approach's walls holding it (walls.js). Longer free stretches keep to the ground as before)
  { const jm = new Set(); for (const J of JN) for (const k of J.m) jm.add(k);
    for (const r of runs) { if (r.minor && r.rail < 0) continue; const nV = r.vars.length, built = []; /* (a railway's too: a portal's and a deck's ends joined on a straight grade, as a road's, #358) */
      for (let i = 0; i < nV; i++) { const v = r.vars[i], cut = (i === 0 && r.cutA) || (i === nV - 1 && r.cutB); if (cut || jm.has(v)) built.push([i, cut || false]); }
      for (let q = 0; q + 1 < built.length; q++) { const [i, ci] = built[q], [j, cj] = built[q + 1]; if (j - i < 2 || !(ci || cj) || r.s[j] - r.s[i] > BUILT_SPAN) continue; for (let k = i + 1; k < j; k++) wg[r.vars[k]] = 0; } }
    /* (measured roads: no junction keeps its plane. Step 3 kept the planes of those on a tunnel's approach and under a deck that
       held them a metre or more under their roadbed; since step 4 the portals are the mapped ones at the measured roadbed and
       the decks clear the roads under them (#603, tubes.js deckEnvelope)) */
    if (M) T.keptPlanes = 0; }
  const smooth = (n) => { for (let it = 0; it < n; it++, iters++) {
    for (let k = 0; k < nv; k++) { const q0 = nbAt[k], q1 = nbAt[k + 1]; if (q0 === q1) continue; let s = wg[k] * gp[k], ws = wg[k]; for (let q = q0; q < q1; q++) { const wt = nbW[q]; s += wt * h[nbO[q]]; ws += wt; } h[k] = s / ws; }
    toPlane(); clampGrades(2); lift();
  } };
  smooth(600);
  // (last: each junction on its plane, then every road within its grade limit, away from the junctions: a junction's own
  // slope is its ground's; the clamp leaves a junction's points where they are and moves the road's next to it)
  toPlane(); const memberOf = new Map(); JN.forEach((J, q) => { for (const k of J.m) memberOf.set(k, q); }); /* (measured roads: a junction's stations held where the smoothing left them, on no plane) */
  const member = { has: (k) => memberOf.has(k) || pins.has(k) }, inOne = (a, b) => memberOf.has(a) && memberOf.get(a) === memberOf.get(b);
  const isMem = new Uint8Array(nv), one = new Uint8Array(ne); for (let k = 0; k < nv; k++) isMem[k] = member.has(k) ? 1 : 0; for (let e = 0; e < ne; e++) one[e] = inOne(EA[e], EB[e]) ? 1 : 0; // (enforce's: typed, as above)
  // (each road station between two others on its way, off the junctions and pins: at most its vertical curve's offset from the
  // line between them, VC * la * lb / 2; the excess shared, the station half and its neighbours a quarter each (a fixed one's
  // share to the others). Before the grade limits in each pass, so the limits have the last word)
  const VCT = []; for (const r of runs) { if (r.minor || r.rail >= 0) continue; const G1 = r.kind === 'highway' || r.kind === 'main' ? VC_MAIN : VC_STREET; for (let i = 1; i + 1 < r.vars.length; i++) { const a = r.vars[i - 1], v = r.vars[i], b = r.vars[i + 1], la = r.s[i] - r.s[i - 1], lb = r.s[i + 1] - r.s[i]; if (a === v || v === b || la < 0.5 || lb < 0.5 || isMem[v]) continue; VCT.push(a, v, b, la / (la + lb), G1 * la * lb / 2); } }
  const curves = () => { let moved = 0; for (let q = 0; q < VCT.length; q += 5) { const a = VCT[q], v = VCT[q + 1], b = VCT[q + 2], f = VCT[q + 3], lim = VCT[q + 4], dev = h[v] - (h[a] + (h[b] - h[a]) * f); if (Math.abs(dev) <= lim + 1e-4) continue; const ex = (Math.abs(dev) - lim) * Math.sign(dev), fa = isMem[a] ? 0 : 0.25, fb = isMem[b] ? 0 : 0.25, fv = 1 - fa - fb;
    /* (moving v by -x and a, b by +y each changes dev by -(x + y): shares fv, fa, fb of ex) */ h[v] -= ex * fv; h[a] += ex * fa; h[b] += ex * fb; moved++; } return moved; };
  const levels = () => { let moved = 0; for (let q = 0; q < level.length; q += 4) { const a = level[q], va = level[q + 1], vb = level[q + 2], t = level[q + 3], dev = h[a] - (h[va] * (1 - t) + h[vb] * t); if (Math.abs(dev) <= 1e-3) continue;
    const fa = isMem[a] ? 0 : isMem[va] || isMem[vb] ? 1 : 0.5; if (fa === 0 && (isMem[va] || isMem[vb])) continue; h[a] -= dev * fa; const rest = dev * (1 - fa); h[va] += rest; h[vb] += rest; moved++; } return moved; };
  /* (each enforce's passes, T.passes: it stops when nothing anywhere moved, so a scoped bake held to a full one runs the full
     one's count, opts.passes, not stopping early: a slow corner of the place keeps the whole network's passes going) */
  const EP = opts.passes ? [...opts.passes] : null; T.passes = [];
  const enforce = () => { const cap = EP ? EP.shift() ?? 400 : 400; let p = 0; for (; p < cap; p++) { let moved = (curves() ? 1 : 0) + (levels() ? 1 : 0); for (let e = 0; e < ne; e++) { if (one[e]) continue; const a = EA[e], b = EB[e], d = h[a] - h[b], lim = EG[e] * EL[e]; if (Math.abs(d) <= lim + 1e-4) continue; const ex = Math.abs(d) - lim, sg = Math.sign(d);
    if ((isPin[a] && isMem[b]) || (isPin[b] && isMem[a])) continue; if (isMem[a]) h[b] += ex * sg; else if (isMem[b]) h[a] -= ex * sg; else { h[a] -= ex / 2 * sg; h[b] += ex / 2 * sg; } moved++; } moved += lift(); if (!moved && !EP) { p++; break; } } T.passes.push(p); };
  enforce();
  // (where holding a road to its limit puts it more than RELAX_OFF m off the ground (a pitch steeper than its limit, or a
  // cliff the height grid blurs over it), the limit gives way there: each edge within RELAX_HOPS stations of such a point
  // takes the ground's own grade along it (up to RELAX_MAX) and those points pull to the ground harder; re-solved warm)
  const relaxed = new Set(); T.relax = [];
  for (let round = 0; round < (opts.rounds ?? (city && !railVar.size ? 0 : RELAX_ROUNDS)); round++) { // (a country place's: a city's streets are flat enough; its railways aren't)
    let off = new Set(); for (let k = 0; k < nv; k++) if (Math.abs(h[k] - gp[k]) > RELAX_OFF && (!city || railVar.has(k))) off.add(k); T.relax.push(off.size); if (!off.size && opts.rounds == null) break;
    for (let hop = 0; hop < RELAX_HOPS; hop++) { const more = new Set(off); for (const k of off) for (const [o] of nb[k]) more.add(o); off = more; }
    edges.forEach((e, q) => { const [a, b, l] = e; if (e[6] || e[4] >= 0 || (!off.has(a) && !off.has(b)) || (city && !(e[4] >= 0))) return; /* (nor a railway's edge: it keeps its class's grade, the ground cut and filled to it, #358) */ /* (e[6]: a tie, level by what it is (a level crossing, a track beside a road or another): never relaxed, #358 3,44) */ const gg = Math.min(e[4] >= 0 || e[5] >= RELAX_STREET ? RELAX_MAX : e[5] <= GRADE.main ? RELAX_MAIN : RELAX_STREET, Math.abs(gt[a] - gt[b]) / l * 1.15 + 0.01); /* (a main road or a highway no steeper than RELAX_MAIN, a street than RELAX_STREET (a minor way, a railway: RELAX_MAX): past that the height grid's cliff or blur, not a road; it stands off the ground on its banks instead) */ if (gg > e[3]) { e[3] = EG[q] = gg; relaxed.add(e); } });
    for (const k of off) if (!city || railVar.has(k)) wg[k] = Math.max(wg[k], RELAX_WG);
    smooth(150); toPlane(); enforce();
  }
  T.relaxedEdges = relaxed.size;
  // (each track station on a road: the road's height there, held; the track's other stations eased to them within its grade)
  if (follow.length) { const put = () => { for (let q = 0; q < follow.length; q += 4) { const a = follow[q], va = follow[q + 1], vb = follow[q + 2], t = follow[q + 3]; h[a] = h[va] * (1 - t) + h[vb] * t; } };
    put(); for (let q = 0; q < follow.length; q += 4) isMem[follow[q]] = 1; enforce(); put(); T.followed = follow.length / 4; }
  // (a way off the street network that its limit would hold off the ground (a footpath's or a track's zigzags finer than
  // its OSM line, up a hillside steeper than any track): kept within MINOR_OFF m of the ground, over its limit there)
  { const street = new Set(); for (const r of runs) if (!r.minor) for (const v of r.vars) street.add(v); let held = 0;
    for (const r of runs) if (r.minor && r.rail < 0) for (const v of r.vars) if (!street.has(v) && !railVar.has(v) && !member.has(v) && Math.abs(h[v] - gt[v]) > MINOR_OFF) { h[v] = gt[v] + Math.sign(h[v] - gt[v]) * MINOR_OFF; held++; }
    T.minorHeld = held;
    // (then each such way's profile smoothed: the hold point by point leaves kinks where the band follows a hairpin's ground (80-90%
    // over a few metres). A few passes, each station towards its neighbours' line (by distance along the way), within MINOR_BAND m
    // of the ground; its ends, a street's, a railway's, a junction's and a pinned station stay)
    const fixed = (v) => street.has(v) || railVar.has(v) || member.has(v) || pins.has(v), mins = runs.filter((r) => r.minor && r.rail < 0 && r.vars.length > 2);
    for (let it = 0; it < MINOR_SMOOTH; it++) for (const r of mins) for (let i = 1; i + 1 < r.vars.length; i++) { const v = r.vars[i]; if (fixed(v)) continue; const a = r.vars[i - 1], b = r.vars[i + 1], la = r.s[i] - r.s[i - 1], lb = r.s[i + 1] - r.s[i]; if (la + lb < 1e-3) continue;
      const line = h[a] + (h[b] - h[a]) * la / (la + lb); h[v] = Math.max(gt[v] - MINOR_BAND, Math.min(gt[v] + MINOR_BAND, (h[v] + line) / 2)); } }
  lift();
  // (constraints the solve can't meet (pins over a grade limit) leave stations NaN, and the network about them with them: each
  // put back on its ground, counted and logged, so one infeasible tunnel never takes the network to 0)
  { let bad = 0; for (let k = 0; k < nv; k++) if (!Number.isFinite(h[k])) { h[k] = pins.has(k) ? pins.get(k) : V[k].g; bad++; } T.infeasible = bad; if (bad) log(`  [layout] height solve: ${bad} stations not finite, put back on their pin or ground`); }
  if (opts.surface) T.surface = opts.surface.heights({ V, h, runs, pins, log }); /* (#638 step 7: a place's measured surface, tools/bake/surface.mjs: its areas' ground roads on the measured top surface) */
  { let low = 0, lifted = 0; for (let k = 0; k < nv; k++) { if (h[k] < floor - 1e-6) low++; if (V[k].g < floor) lifted++; } T.shore = { below: low, overWater: lifted }; } // (stations below the floor after all (0); stations whose ground is under it)
  let dev = 0, over = 0; for (let k = 0; k < nv; k++) dev = Math.max(dev, Math.abs(h[k] - V[k].g)); for (const [a, b, l, G] of edges) if (!inOne(a, b) && G < 0.3) over = Math.max(over, Math.abs(h[a] - h[b]) / l - G);
  // the railways' grades against their class's limit (relaxed or not: how far over the limit, where the ground is steeper)
  { const R = {}; for (const e of edges) { const [a, b, l, , c, G0] = e; if (!(c >= 0) || inOne(a, b)) continue; const k = RAIL_CLASS[c], o = Math.abs(h[a] - h[b]) / l - G0, q = R[k] || (R[k] = { edges: 0, km: 0, over: 0, overRelaxed: 0, max: 0, limit: G0 }); q.edges++; q.km += l / 1000; if (o > 1e-3) { q.over++; if (e[3] > G0) q.overRelaxed++; q.max = Math.max(q.max, o); } }
    for (const q of Object.values(R)) { q.km = +q.km.toFixed(1); q.max = +q.max.toFixed(3); } T.rail = { grades: R, levelCrossings: JN.filter((J) => J.lx).length, eqs: eqs.length }; }
  T.solve = { infeasible: T.infeasible, keptPlanes: T.keptPlanes, linePlanes: JN.filter((J) => J.wasLine).length, shore: T.shore, crown: T.crown, deckCeil: T.deckCeil, relax: T.relax, relaxedEdges: T.relaxedEdges, minorHeld: T.minorHeld, vars: nv, junctions: JN.length, iters, maxFromGround: +dev.toFixed(2), worstOverGrade: +Math.max(0, over).toFixed(3) };
  { // (the worst edges over their limit: between which junctions, how long, how far the planes' ends are apart)
    const ov = edges.filter(([a, b]) => !inOne(a, b)).map(([a, b, l, G]) => [Math.abs(h[a] - h[b]) / l - G, a, b, l, G]).filter((e) => e[0] > 1e-3).sort((p, q) => q[0] - p[0]);
    T.overGrade = { edges: ov.length, bothJunctions: ov.filter(([, a, b]) => memberOf.has(a) && memberOf.has(b)).length, worst: ov.slice(0, 4).map(([o, a, b, l, G]) => ({ x: +V[a].x.toFixed(1), z: +V[a].z.toFixed(1), over: +o.toFixed(3), l: +l.toFixed(1), limit: G, rise: +Math.abs(h[a] - h[b]).toFixed(2), ends: [memberOf.has(a) ? 'junction' : V[a].tie ? 'tie' : 'road', memberOf.has(b) ? 'junction' : V[b].tie ? 'tie' : 'road'] })) }; }
  { const inJ = new Map(); JN.forEach((J, q) => J.m.forEach((k) => inJ.set(k, q)));
    const grade = (k) => { let gmax = 0; for (const [o] of nb[k]) { const l = Math.hypot(V[o].x - V[k].x, V[o].z - V[k].z); if (l > 0.5) gmax = Math.max(gmax, Math.abs(V[o].g - V[k].g) / l); } return gmax; };
    const cset = new Set(chunks.map(([ix, iz]) => ix * 100003 + iz)), inC = (k) => cset.has(Math.floor(V[k].x / CHUNK) * 100003 + Math.floor(V[k].z / CHUNK));
    // forced: the steepest the natural ground climbs along the road over 80 m about the point, against its limit
    const firstAt = new Map(); for (const r of runs) r.vars.forEach((v, i) => { if (!firstAt.has(v)) firstAt.set(v, [r, i]); }); // (each station's first road and place on it, as runs.find + indexOf)
    const forced = (k) => { const f = firstAt.get(k); if (!f) return null; const [r, i] = f; let a = i, b = i; while (a > 0 && r.s[i] - r.s[a] < 40) a--; while (b < r.vars.length - 1 && r.s[b] - r.s[i] < 40) b++; const l = r.s[b] - r.s[a]; return l > 20 ? +(Math.abs(V[r.vars[b]].g - V[r.vars[a]].g) / l).toFixed(2) : null; };
    const ins = [...V.keys()].filter(inC); T.inChunk = { vars: ins.length, maxFromGround: +ins.reduce((m, k) => Math.max(m, Math.abs(h[k] - V[k].g)), 0).toFixed(2), over1m: ins.filter((k) => Math.abs(h[k] - V[k].g) > 1).length, over2m: ins.filter((k) => Math.abs(h[k] - V[k].g) > 2).length, over3m: ins.filter((k) => Math.abs(h[k] - V[k].g) > 3).length, over2mBy: {} };
    { const kindOf = []; for (const r of runs) for (const v of r.vars) if (!kindOf[v] || !r.minor) kindOf[v] = r.kind; for (const k of ins) if (Math.abs(h[k] - V[k].g) > 2) T.inChunk.over2mBy[kindOf[k]] = (T.inChunk.over2mBy[kindOf[k]] || 0) + 1; }
    // (why each is over 2 m: the ground along the road climbs faster than its limit over 80 m (forced); within 150 m of
    // where a road stops at a bridge or tunnel left out (cut); in a junction; else)
    { const cutEnds = []; for (const r of runs) { if (r.cutA) cutEnds.push(r.pts[0]); if (r.cutB) cutEnds.push(r.pts[r.pts.length - 1]); } const cg = new Map(); for (const [x, z] of cutEnds) { const k = Math.floor(x / 150) * 100003 + Math.floor(z / 150); (cg.get(k) || cg.set(k, []).get(k)).push([x, z]); }
      const nearCut = (k) => { const i0 = Math.floor(V[k].x / 150), j0 = Math.floor(V[k].z / 150); for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const [x, z] of cg.get(i * 100003 + j) || []) if (Math.hypot(x - V[k].x, z - V[k].z) < 150) return true; return false; };
      const runOf = new Map(); runs.forEach((r) => r.vars.forEach((v) => { if (!runOf.has(v)) runOf.set(v, r); }));
      const why = {}; for (const k of ins) { if (Math.abs(h[k] - V[k].g) <= 2) continue; const f = forced(k), r = runOf.get(k), w = nearCut(k) ? 'cut' : f != null && r && f > r.grade ? 'forced' : inJ.has(k) ? 'junction' : 'other'; why[w] = (why[w] || 0) + 1; } T.inChunk.over2mWhy = why; }
    T.worstIn = ins.sort((a, b) => Math.abs(h[b] - V[b].g) - Math.abs(h[a] - V[a].g)).slice(0, 12).map((k) => ({ x: +V[k].x.toFixed(1), z: +V[k].z.toFixed(1), off: +(h[k] - V[k].g).toFixed(2), grade80m: forced(k), kinds: [...new Set(runs.filter((r) => r.vars.includes(k)).map((r) => r.kind + ':' + r.grade))] }));
    T.worst = [...V.keys()].sort((a, b) => Math.abs(h[b] - V[b].g) - Math.abs(h[a] - V[a].g)).slice(0, 8).map((k) => ({ x: +V[k].x.toFixed(1), z: +V[k].z.toFixed(1), off: +(h[k] - V[k].g).toFixed(2), junction: inJ.has(k) ? { r: +JN[inJ.get(k)].r.toFixed(1), members: JN[inJ.get(k)].m.length, spread: +(Math.max(...JN[inJ.get(k)].m.map((q) => V[q].g)) - Math.min(...JN[inJ.get(k)].m.map((q) => V[q].g))).toFixed(1) } : null, tie: !!V[k].tie, terrainGrade: +grade(k).toFixed(2), kinds: [...new Set(runs.filter((r) => r.vars.includes(k)).map((r) => r.kind + ':' + r.grade))] })); }
  tic('solveMs', t0);
  const street = (r) => !r.minor;
  // the solved height of road r at (x, z) on it (its nearest point along its own stations)
  // (the same, looking only near segment `from` on: stations come in order along the road) -> [height, segment]
  const hv = (r, i) => (r.ys ? r.ys[i] : h[r.vars[i]]); // (a deck's or tube's: its own profile, roads.js)
  const solvedNear = (r, x, z, from) => { let best = Infinity, y = 0, at = from; const a0 = Math.max(0, from - 4), a1 = Math.min(r.pts.length - 1, from + 80);
    for (let i = a0; i < a1; i++) { const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < best) { best = d; y = hv(r, i) + (hv(r, i + 1) - hv(r, i)) * t; at = i; } }
    return best < 0.5 ? [y, at] : [solvedAt(r, x, z), from]; };
  const solvedAt = (r, x, z) => { let best = Infinity, y = 0; for (let i = 0; i + 1 < r.pts.length; i++) { const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < best) { best = d; y = hv(r, i) + (hv(r, i + 1) - hv(r, i)) * t; } } return y; };
  const path = (pts) => pts.map(([x, z]) => [cm(x), cm(z)]);
  // ---- 4. per chunk: its outlines and the network near it, stored; then meshed the game's way, as the bake's check
  const out = [];
  const KCODE = Object.fromEntries(RKINDS.map((k, i) => [k, i]));
  // (each road's shape, simplified once; roads, junctions and plazas listed per chunk they can reach)
  const cellOf = (x, z) => Math.floor(x / CHUNK) * 100003 + Math.floor(z / CHUNK), byCell = new Map(), put = (k, kind, i) => { let c = byCell.get(k); if (!c) byCell.set(k, (c = { r: [], j: [], a: [] })); if (c[kind].at(-1) !== i) c[kind].push(i); };
  const boxCells = (x0, z0, x1, z1, kind, i) => { for (let a = Math.floor(x0 / CHUNK); a <= Math.floor(x1 / CHUNK); a++) for (let b = Math.floor(z0 / CHUNK); b <= Math.floor(z1 / CHUNK); b++) put(a * 100003 + b, kind, i); };
  const allRuns = [...runs, ...offRuns];
  allRuns.forEach((r, ri) => { const sh = r.ceil || r.keepAt ? keepLine(r) : r.keepAll ? r.osmPts.map(([x, z]) => [cm(x), cm(z)]) : rdpLine(r.osmPts.map(([x, z]) => [cm(x), cm(z)]), SHAPE_TOL); r.shape = [sh[0]]; for (let i = 1; i < sh.length; i++) { const [px, pz] = sh[i - 1], [qx, qz] = sh[i], k = Math.ceil(Math.max(Math.abs(qx - px), Math.abs(qz - pz)) / 30000); for (let s2 = 1; s2 <= k; s2++) r.shape.push([Math.round(px + (qx - px) * s2 / k), Math.round(pz + (qz - pz) * s2 / k)]); }
    for (let i = 0; i + 1 < r.shape.length; i++) { const [ax, az] = r.shape[i], [bx, bz] = r.shape[i + 1]; boxCells(Math.min(ax, bx) / 100 - NET_PAD, Math.min(az, bz) / 100 - NET_PAD, Math.max(ax, bx) / 100 + NET_PAD, Math.max(az, bz) / 100 + NET_PAD, 'r', ri); } });
  /* (a place's measured roads (#603 step 3b): each road's length along the chain of ways it continues, end to end and
     in line (within CHAIN_COS), so its markings' dashes and the pavement's slabs run on through a way's end and a chunk's
     edge without a jump: stored per chunk as the length at its stretch's first point (format.js su), modulo SU_MOD m) */
  const chainAt = new Map(), chainLoops = { n: 0, jn: 0 }; if (M) { const lenOf = (r) => { const c = [0]; for (let i = 1; i < r.shape.length; i++) c.push(c[i - 1] + Math.hypot(r.shape[i][0] - r.shape[i - 1][0], r.shape[i][1] - r.shape[i - 1][1]) / 100); return c; };
    const ok = (r) => !r.minor && r.kind !== 'rail' && r.shape.length > 1, byEnd = new Map(); allRuns.forEach((r) => { if (!ok(r)) return; r.cum = lenOf(r); const e = r.shape[r.shape.length - 1]; (byEnd.get(e[0] + ',' + e[1]) || byEnd.set(e[0] + ',' + e[1], []).get(e[0] + ',' + e[1])).push(r); });
    const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const prev = (r) => { const a = r.shape[0], d = dir(a, r.shape[1]); let best = null, bc = CHAIN_COS; for (const p of byEnd.get(a[0] + ',' + a[1]) || []) { if (p === r) continue; const n = p.shape.length, e = dir(p.shape[n - 2], p.shape[n - 1]), c = d[0] * e[0] + d[1] * e[1]; if (c > bc) { bc = c; best = p; } } return best; };
    /* (a chain of ways closing into a loop (a ring road, a block's one-way streets, a pair of ways round an island) has to
       restart somewhere: there its dashes jump by the loop's length modulo the period. It restarts at the way that starts
       in a junction's circle, where no dashes are painted (runtime.js roadMat dj), else the first. No cap on a chain's length:
       before, a chain over 400 ways restarted at 0 there, #608) */
    const inJn = (r) => { const x = r.shape[0][0] / 100, z = r.shape[0][1] / 100; let bd = Infinity; for (const J of JN) { if (J.lx) continue; const d = Math.hypot(x - J.x, z - J.z) - J.r; if (d < bd) bd = d; } return bd; };
    const off = (r) => { if (chainAt.has(r)) return chainAt.get(r); const seen = new Set([r]), path = [r]; let p = prev(r); while (p && !seen.has(p) && !chainAt.has(p)) { seen.add(p); path.push(p); p = prev(p); }
      const k = p && seen.has(p) ? path.indexOf(p) : -1, order = [];
      if (k >= 0) { let j = k, bj = Infinity; for (let i = k; i < path.length; i++) { const d = inJn(path[i]); if (d < bj - 1e-9) { bj = d; j = i; } } chainLoops.n++; if (bj <= 0.5) chainLoops.jn++;
        for (let i = j; i >= k; i--) order.push(path[i]); for (let i = path.length - 1; i > j; i--) order.push(path[i]); }
      else for (let i = path.length - 1; i >= 0; i--) order.push(path[i]);
      let acc = k < 0 && p && chainAt.has(p) ? chainAt.get(p) + p.cum[p.cum.length - 1] : 0; for (const q of order) { chainAt.set(q, acc % SU_MOD); acc += q.cum[q.cum.length - 1]; }
      if (k > 0) { acc = chainAt.get(path[k]) + path[k].cum[path[k].cum.length - 1]; for (let i = k - 1; i >= 0; i--) { chainAt.set(path[i], acc % SU_MOD); acc += path[i].cum[path[i].cum.length - 1]; } } /* (the ways on from the loop: after the way they leave it by) */ return chainAt.get(r); };
    allRuns.forEach((r) => { if (ok(r)) off(r); });
    if (opts.chains) for (const r of allRuns) { const v = opts.chains.get(r.id); if (v !== undefined && chainAt.has(r)) chainAt.set(r, v); } /* (a scoped bake: each chain's length as the full bake's, opts.chains: its chains reach past the local network) */ log(`  markings' chains: ${chainLoops.n} close into a loop, ${chainLoops.jn} of them restart in a junction's circle (#608)`); }
  JN.forEach((J, q) => boxCells(J.x - NET_PAD - J.r, J.z - NET_PAD - J.r, J.x + NET_PAD + J.r, J.z + NET_PAD + J.r, 'j', q));
  (w.net.areas || []).forEach((ar, q) => boxCells(ar.bb[0] - NET_PAD, ar.bb[1] - NET_PAD, ar.bb[2] + NET_PAD, ar.bb[3] + NET_PAD, 'a', q));
  for (const [ix, iz] of chunks) {
    t0 = performance.now(); const cell = byCell.get(ix * 100003 + iz) || { r: [], j: [], a: [] };
    const x0 = ix * CHUNK, z0 = iz * CHUNK, X0 = cm(x0), Z0 = cm(z0), S = cm(CHUNK);
    const Q = { ix, iz, x0, z0, size: CHUNK, city, warp: M, runs: [], jn: [], areas: [] };
    // the plazas near it (their rings, int16 steps: longer ones split)
    for (const ar of cell.a.map((q) => w.net.areas[q])) { if (!(ar.bb[2] > x0 - NET_PAD && ar.bb[0] < x0 + CHUNK + NET_PAD && ar.bb[3] > z0 - NET_PAD && ar.bb[1] < z0 + CHUNK + NET_PAD)) continue;
      const rp = []; for (let q = 0; q < ar.ring.length; q += 2) rp.push([cm(ar.ring[q]) - X0, cm(ar.ring[q + 1]) - Z0]); const ring = rdpRing(rp, SHAPE_TOL + 5); if (ring.length < 3) continue;
      const xs = [], zs = []; for (const [X, Z] of ring) { if (xs.length) { const px = xs[xs.length - 1], pz = zs[zs.length - 1], k = Math.ceil(Math.max(Math.abs(X - px), Math.abs(Z - pz)) / 30000); for (let s2 = 1; s2 < k; s2++) { xs.push(Math.round(px + (X - px) * s2 / k)); zs.push(Math.round(pz + (Z - pz) * s2 / k)); } } xs.push(X); zs.push(Z); }
      Q.areas.push({ surf: Math.min(2, ar.surf || 0), x: xs, z: zs }); }
    // the network within NET_PAD of the chunk (every road and junction its rules can reach), quantized
    const near = (x, z, m) => x > x0 - m && x < x0 + CHUNK + m && z > z0 - m && z < z0 + CHUNK + m;
    const segNear = (p, q) => { const m = NET_PAD; return Math.max(p[0], q[0]) > x0 - m && Math.min(p[0], q[0]) < x0 + CHUNK + m && Math.max(p[1], q[1]) > z0 - m && Math.min(p[1], q[1]) < z0 + CHUNK + m; };
    for (const r of cell.r.map((q) => allRuns[q])) {
      // (its shape: simplified once for the whole road, above: every chunk that stores a stretch of it stores the same
      // points, so neighbours work out the same heights and outlines)
      if (!r.shape) { const sh = rdpLine(r.osmPts.map(([x, z]) => [cm(x), cm(z)]), SHAPE_TOL); r.shape = [sh[0]]; for (let i = 1; i < sh.length; i++) { const [px, pz] = sh[i - 1], [qx, qz] = sh[i], k = Math.ceil(Math.max(Math.abs(qx - px), Math.abs(qz - pz)) / 30000); for (let s2 = 1; s2 <= k; s2++) r.shape.push([Math.round(px + (qx - px) * s2 / k), Math.round(pz + (qz - pz) * s2 / k)]); } }
      const O = r.shape.map(([X, Z]) => [X / 100, Z / 100]); let a = -1, b = -1; for (let i = 0; i + 1 < O.length; i++) if (segNear(O[i], O[i + 1])) { if (a < 0) a = i; b = i + 1; } // (every segment that comes within NET_PAD, long ones passing by too)
      if (a < 0) continue; a = Math.max(0, a - 1); b = Math.min(O.length - 1, b + 1);
      const xs = [], zs = []; for (let i = a; i <= b; i++) { xs.push(r.shape[i][0] - X0); zs.push(r.shape[i][1] - Z0); }
      let cur = 0; const hs = stations(xs, zs, 100).map(([x, z]) => { const o = solvedNear(r, (x + X0) / 100, (z + Z0) / 100, cur); cur = o[1]; return Math.round(o[0] * 100); }); // (walking along the road)
      // (ends: where it stops at a deck or a tube, if this stretch of it reaches that end; flags: a deck's or a tube's own)
      const ends = (a === 0 ? (r.cutA === 'deck' ? 1 : r.cutA === 'tube' ? 2 : 0) : 0) | (b === O.length - 1 ? (r.cutB === 'deck' ? 4 : r.cutB === 'tube' ? 8 : 0) : 0);
      const sk = (v) => Math.max(-90, Math.min(90, Math.round((v || 0) * 180 / Math.PI))); /* (whole degrees) */
      Q.runs.push({ ends, skA: a === 0 ? sk(r.skA) : 0, skB: b === O.length - 1 ? sk(r.skB) : 0, k: KCODE[r.kind] ?? KCODE.other, flags: (r.minor ? 1 : 0) | (r.oneway ? 2 : 0) | (Math.min(3, r.surf) << 2) | (r.off === 'deck' ? 16 : r.off === 'tube' ? 32 : r.off === 'rails' ? 64 : 0), hw: Math.round(r.hw * 10), pave: Math.round(r.pave * 10), lanes: r.rail >= 0 ? r.rail : Math.min(255, r.lanes), x: xs, z: zs, h: hs, su: chainAt.has(r) ? Math.round(((chainAt.get(r) + r.cum[a]) % SU_MOD) * 100) : 0 }); } // (a railway's lanes: its class, RAIL_CLASS)
    // (each way stored as it is, not joined to one it meets end to end: whether it could be depended on which other roads the
    // chunk stores there, so the chunks either side of an edge could see one road or two, and blend their lots differently)
    // the roads and the junctions in order across the chunk, so each start is near the one before
    Q.runs.sort((a, b) => a.x[0] - b.x[0] || a.z[0] - b.z[0]);
    for (const J of cell.j.map((q) => JN[q])) { if (!near(J.x, J.z, NET_PAD + J.r)) continue; const y = J.my + J.gx * (J.x - J.mx) + J.gz * (J.z - J.mz); Q.jn.push({ x: cm(J.x) - X0, z: cm(J.z) - Z0, r: J.lx ? -cm(J.r) : cm(J.r), y: Math.round(y * 1000), gx: Math.round(J.gx * 1e4), gz: Math.round(J.gz * 1e4), ...(J.keep ? { plane: true } : {}) }); }
    Q.jn.sort((a, b) => a.x - b.x || a.z - b.z);
    const bytes = encodeLayout(Q);
    T.chunkMs = (T.chunkMs || 0) + performance.now() - t0;
    out.push({ ix, iz, bytes, stats: { areas: Q.areas.length, runs: Q.runs.length, stations: Q.runs.reduce((s, r) => s + r.x.length, 0), junctions: Q.jn.length } });
  }
  return { chunks: out, stats: T, solved: { x: VX, z: VZ, h, chains: new Map([...chainAt].map(([r, v]) => [r.id, v])) } }; /* (solved: every station's height and each chain's length, tools/bake/layout.mjs: a scoped bake's holds) */
}

// the measured roads' pull (#603 step 3): each street's, main road's and highway's station (off decks and tubes) -> the
// median of the natural ground g over its carriageway there: MED_ACROSS points edge to edge, at each of MED_ALONG along
// (a station several roads share, a junction's node: over all of theirs). Others NaN (their own ground)
const UNDER_PAD = 2, UNDER_DY_MIN = 2, JN_LEVEL = 2, PAVE_LEVEL = 2, PAVE_MIN = 0.5, FLOOR_G = 0.01, CUT_MIN = 2, CUT_W = 14, FLOOR_REACH = 80;
const yOnLine = (P, x, z) => { let best = Infinity, y = NaN; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (d < best) { best = d; y = a.y + (b.y - a.y) * t; } } return y; };
function roadbedMedian(V, runs, g, offRuns = []) {
  const S = new Map(), F = new Map(), bandHi = new Map(), runOfFloor = new Set(); for (const r of runs) if (r.rail >= 0 && r.rd?.floor) for (const v of r.vars) runOfFloor.add(v); /* (F: a railway's station: the lowest of the ground across its bed at each of MED_ALONG, #603 step 4c: its cut's floor, not a blurred mean of floor and sides) */
  for (const r of runs) { if (r.rail < 0) continue; const n = r.pts.length;
    for (let i = 0; i < n; i++) { const [ax, az] = r.pts[Math.max(0, i - 1)], [bx, bz] = r.pts[Math.min(n - 1, i + 1)], l = Math.hypot(bx - ax, bz - az); if (l < 1e-6) continue;
      const ux = (bx - ax) / l, uz = (bz - az) / l, [x, z] = r.pts[i], v = r.vars[i]; let a = F.get(v); if (!a) F.set(v, (a = []));
      if (r.rd?.floor) { a.push(yOnLine(r.rd.pts, x, z)); continue; } /* (an open stretch of a covered way (its mouth moved in): its own line's height, the floor it's on (coveredFloors), not the ground over the cover) */
      { let hi = -Infinity; for (const o of [-CUT_W, -CUT_W / 2, CUT_W / 2, CUT_W]) { const y = g(x - uz * o, z + ux * o); if (y > hi) hi = y; } bandHi.set(v, Math.max(bandHi.get(v) ?? -Infinity, hi)); } /* (the ground CUT_W m either side: a cut's sides) */
      for (const t of MED_ALONG) { let m = Infinity; for (let q = 0; q < MED_ACROSS; q++) { const o = (r.hw + 1) * (2 * q / (MED_ACROSS - 1) - 1), y = g(x + ux * t - uz * o, z + uz * t + ux * o); if (y < m) m = y; } if (m < Infinity) a.push(m); } } }
  for (const r of runs) { if (r.minor || r.rail >= 0) continue; const n = r.pts.length;
    for (let i = 0; i < n; i++) { const [ax, az] = r.pts[Math.max(0, i - 1)], [bx, bz] = r.pts[Math.min(n - 1, i + 1)], l = Math.hypot(bx - ax, bz - az); if (l < 1e-6) continue;
      const ux = (bx - ax) / l, uz = (bz - az) / l, [x, z] = r.pts[i], v = r.vars[i]; let a = S.get(v); if (!a) S.set(v, (a = []));
      for (const t of MED_ALONG) for (let q = 0; q < MED_ACROSS; q++) { const o = r.hw * (2 * q / (MED_ACROSS - 1) - 1); a.push(g(x + ux * t - uz * o, z + uz * t + ux * o)); } } }
  const out = new Float64Array(V.length).fill(NaN);
  for (const [v, a] of [...F, ...S]) { const b = a.filter((y) => y === y).sort((p, q) => p - q); if (b.length) out[v] = b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2; } /* (a station a road shares with a railway (a level crossing): the road's) */
  /* (only by what the cut's floor is for: a road's deck over the tracks or a covered stretch (coveredFloors), within FLOOR_NEAR m:
     elsewhere the bare earth by a track can be a hole under a viaduct OSM maps on the ground (Park Ave at 125th St: 3 m), and a track
     there is on a street's level, its crossings level crossings) */
  const AC = 50, anc = new Set(), ak = (x, z) => Math.floor(x / AC) * 100003 + Math.floor(z / AC), put = (x, z) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) anc.add(ak(x + i * AC, z + j * AC)); };
  for (const t of offRuns) if (t.off === 'deck' && t.rail < 0) for (const [x, z] of t.pts) put(x, z); for (const r of runs) if (r.rail >= 0 && r.rd?.floor) for (const [x, z] of r.pts) put(x, z);
  const nearAnc = (v) => { const x = V[v].x, z = V[v].z; if (!anc.has(ak(x, z))) return false; return true; };
  for (const [v] of F) if (!S.has(v) && (!(bandHi.get(v) - out[v] >= CUT_MIN) || !nearAnc(v)) && !runOfFloor.has(v)) out[v] = NaN; /* (a railway's station not in a cut (its floor within CUT_MIN of the ground CUT_W m either side): on the ground there as before) */
  /* (and a railway's floor no higher than the floor along its line allows at FLOOR_G: the bare ground under a bridge over the
     cut is filled in between its sides (the survey can't see under the deck), a bump the track doesn't climb, #603 step 4c) */
  const env = new Map(), byWay = new Map(); for (const r of runs) { if (r.rail < 0 || r.rd?.floor) continue; const L = byWay.get(r.rd) || byWay.set(r.rd, new Set()).get(r.rd); for (const v of r.vars) if (!S.has(v)) L.add(v); } /* (over each railway's whole way: a stretch under a bridge is often a run of its own) */
  for (const L0 of byWay.values()) { const L = [...L0], cut = L.filter((v) => out[v] === out[v]); if (!cut.length) continue;
    for (const v of L) { let m = out[v] === out[v] ? out[v] : V[v].g, any = out[v] === out[v]; for (const j of cut) { const d = Math.hypot(V[j].x - V[v].x, V[j].z - V[v].z); if (d > FLOOR_REACH) continue; const c = out[j] + FLOOR_G * d; if (c < m) { m = c; any = true; } } if (any && m === m) env.set(v, Math.min(env.get(v) ?? Infinity, m)); } } /* (a station off the cut (the bare earth under a bridge over it, filled in) too, from the cut's floor either side) */
  for (const [v, m] of env) out[v] = m;
  out.cut = new Set([...F.keys()].filter((v) => bandHi.get(v) - Math.min(...F.get(v)) >= CUT_MIN || env.has(v))); /* (a railway's stations in a cut or on its floor's envelope: bake's deckCeil leaves them be) */
  return out;
}

// the railways (World.real.osm.rails: bake.py rail_entry) as the network's ways: a way off the street network (minor) of kind
// 'rail' and its class (rail); one on a bridge all deck, one in a tunnel all tube (side-by-side bores as one: mergeBores), at the straight line between the natural
// ground at its ends (a viaduct's ways end to end: one line each, meeting at their shared ends). Their points shared with
// another railway's (a switch; ways end to end: OpenStreetMap's shared node, the same point to the decimetre) are one node.
// a line (flat x, z, ...) with points every step m along it
function densifyLine(f, step) { const out = [f[0], f[1]]; for (let k = 2; k < f.length; k += 2) { const ax = f[k - 2], az = f[k - 1], bx = f[k], bz = f[k + 1], m = Math.ceil(Math.hypot(bx - ax, bz - az) / step); for (let j = 1; j < m; j++) out.push(ax + (bx - ax) * j / m, az + (bz - az) * j / m); out.push(bx, bz); } return out; }
function railWays(w, g, M = false) {
  let list = deckProfiles(mergeBores(w.real?.osm?.rails || [], g), w, g, M), key = (x, z) => 'R' + Math.round(x * 10) + ',' + Math.round(z * 10), uses = new Map();
  for (const [, , f] of list) { const seen = new Set(); for (let k = 0; k < f.length; k += 2) { const q = key(f[k], f[k + 1]); if (!seen.has(q)) { seen.add(q); uses.set(q, (uses.get(q) || 0) + 1); } } }
  if (M) list = coveredFloors(list, g, key);
  const out = [];
  const dived = []; // (the tunnels dived: tubes.js twinAnd over them all)
  for (const [, br, f0, cls = 0, tun = 0, extra = {}] of list) { const f = tun && !br && !extra.ys ? densifyLine(f0, TUBE_STEP) : f0, n = f.length / 2; if (n < 2) continue;
    const pts = [], jn = []; for (let i = 0; i < n; i++) { const x = f[i * 2], z = f[i * 2 + 1], q = key(x, z); pts.push({ x, z, y: 0 }); if (i === 0 || i === n - 1 || uses.get(q) > 1) jn.push([i, q]); }
    // (a tunnel's ends no higher than its line can reach from outside: the ground out ahead of each mouth, along its way on, plus its
    // class's grade over the distance (MOUTH_REACH m), the lowest of them: not the hillside where it's mapped, a peak at the mouth
    // with the line climbing to it at three times its grade and down inside (#358, rail_21: 55 m at 63%, a rack railway's 25%))
    const reach = (k, j) => { const G = RAIL_GRADE[cls] ?? 0.04, a = pts[k], b = pts[j], l = Math.hypot(a.x - b.x, a.z - b.z) || 1, ux = (a.x - b.x) / l, uz = (a.z - b.z) / l; let y = Infinity; for (let s2 = 10; s2 <= MOUTH_REACH; s2 += 10) { const gz = g(a.x + ux * s2, a.z + uz * s2); if (gz === gz) y = Math.min(y, gz + G * s2); } return y; };
    if (extra.ys) pts.forEach((p, i) => { p.y = extra.ys[i]; }); else if (br || tun) { let ya = extra.ya ?? g(pts[0].x, pts[0].z), yb = extra.yb ?? g(pts[n - 1].x, pts[n - 1].z); if (tun && !br && cls === RACK) { let Lt = 0; /* (a rack railway's: up a mountainside, its mapped mouths metres over what its line can reach; a valley's line's are where it runs) */ for (let i = 1; i < n; i++) Lt += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); const span = (RAIL_GRADE[cls] ?? 0.04) * DIVE_K * Lt; /* (and no lower than the tunnel can climb from to its other end: a line it can keep, not one it gives up on halfway) */ const ya0 = ya, yb0 = yb; if (extra.ya == null) ya = Math.max(Math.min(ya, reach(0, 1)), yb0 - span); if (extra.yb == null) yb = Math.max(Math.min(yb, reach(n - 1, n - 2)), ya0 - span); } let s = 0; const S = [0]; for (let i = 1; i < n; i++) S.push((s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z))); pts.forEach((p, i) => { p.y = ya + (yb - ya) * (S[i] / (s || 1)); }); }
    const flag = br || tun ? new Array(n).fill(true) : null;
    // (a tunnel dives as a road's does, tubes.js: at DIVE_K x its class's grade; its tube only where its roof has cover, an open cut
    // before that)
    let tube = flag; if (tun && !br && !extra.ys) { /* (a straight funicular's then put on its one line, below) */ const S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
      const cov = (k) => { const gz = g(pts[k].x, pts[k].z); return (gz === gz ? gz : Infinity) - TUBE_COVER; }, r = diveProfile(pts.map((p) => p.y), S, cov, (RAIL_GRADE[cls] ?? 0.04) * DIVE_K);
      r.ys.forEach((y, i) => { pts[i].y = y; }); const fT = extra.floor ? pts.map((p) => { const gz = g(p.x, p.z); return gz === gz && gz + DATA_SLACK >= p.y + TUBE_H; }) : null; if (fT) fT.forEach((c, k) => { r.covered[k] = c; }); tube = r.covered.slice(); /* (a covered stretch (coveredFloors): a tube wherever the ground, with the layout's fill (DATA_SLACK), is over its roof; where the bare earth sees the cut's floor (a plaza or a wide street over it, -11,-7), an open cut at the floor) */ dived.push({ S, pts, at: (k) => pts[k], cov: r.covered, set: (cv) => cv.forEach((c, i) => { tube[i] = c || !!fT?.[i]; }) }); } /* (a covered stretch (coveredFloors) stays a tube where it's covered, whatever its twin's is) */
    if (tube && tube !== flag) tube = tube; /* (the way's tube is the array twinAnd sets) */
    const way = { kind: 'rail', rail: cls, minor: true, railsOnly: !!extra.railsOnly, wide: extra.wide || 0, keepShape: !!extra.ys, width: (RAIL_HW[cls] + (extra.wide || 0)) * 2, pts, jn: extra.railsOnly ? [] : jn, bridge: br ? flag : null, tube: tun ? tube : null, floor: !!extra.floor, layer: 0, surf: 0, lanes: cls, pinA: extra.pinA, pinB: extra.pinB }; out.push(way); }
  // (tunnels side by side, a railway's tracks: their tubes where every one beside is a tube too, tubes.js twinAnd)
  const cvs = twinAnd(dived); dived.forEach((d, i) => d.set(cvs[i]));
  // (and at one height: side by side and parallel (within TWIN_RAIL m, along each other), each point the lower of its own and the
  // other's beside it (the cover both have; the grade both keep), so two tracks out of two bores come out level, not metres
  // apart on beds that overlap (#358 3,44: 3.2 m))
  /* (a pair whose boxes are TWIN_RAIL or more apart left out, here and for the decks below: nothing of one is within TWIN_RAIL of the
     other, so the same result without the all-pairs cost, 26 s of New York's network step) */
  const BB = new Map(), bb = (P) => BB.get(P) || BB.set(P, P.reduce((q, p) => [Math.min(q[0], p.x), Math.min(q[1], p.z), Math.max(q[2], p.x), Math.max(q[3], p.z)], [Infinity, Infinity, -Infinity, -Infinity])).get(P);
  const apart = (P, Q) => { const a = bb(P), c = bb(Q); return a[0] > c[2] + TWIN_RAIL || c[0] > a[2] + TWIN_RAIL || a[1] > c[3] + TWIN_RAIL || c[1] > a[3] + TWIN_RAIL; };
  for (let pass = 0; pass < 2; pass++) for (const A of dived) for (const B of dived) { if (A === B || apart(A.pts, B.pts)) continue; const P = A.pts, Q = B.pts;
    for (let i = 0; i < P.length; i++) { const p = P[i], ua = P[Math.min(P.length - 1, i + 1)], ub = P[Math.max(0, i - 1)], ul = Math.hypot(ua.x - ub.x, ua.z - ub.z) || 1, ux = (ua.x - ub.x) / ul, uz = (ua.z - ub.z) / ul; let best = null, bd = TWIN_RAIL;
      for (let k = 0; k + 1 < Q.length; k++) { const a = Q[k], b = Q[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2)), d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t); if (d >= bd) continue; const l = Math.sqrt(L2); if (Math.abs((dx * ux + dz * uz) / l) < 0.9) continue; bd = d; best = a.y + (b.y - a.y) * t; }
      if (best != null && best < p.y) p.y = best; } }
  // (side-by-side decks the same: each point the higher, the clearance under both kept; their approaches pinned at one height)
  { const decks = out.filter((r) => r.bridge && !r.tube); for (let pass = 0; pass < 2; pass++) for (const A of decks) for (const B of decks) { if (A === B || apart(A.pts, B.pts)) continue; const P = A.pts, Q = B.pts;
    for (let i = 0; i < P.length; i++) { const p = P[i], ua = P[Math.min(P.length - 1, i + 1)], ub = P[Math.max(0, i - 1)], ul = Math.hypot(ua.x - ub.x, ua.z - ub.z) || 1, ux = (ua.x - ub.x) / ul, uz = (ua.z - ub.z) / ul; let best = null, bd = TWIN_RAIL;
      for (let k = 0; k + 1 < Q.length; k++) { const a = Q[k], b = Q[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2)), d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t); if (d >= bd) continue; const l = Math.sqrt(L2); if (Math.abs((dx * ux + dz * uz) / l) < 0.9) continue; bd = d; best = a.y + (b.y - a.y) * t; }
      if (best != null && best > p.y) p.y = best; } } }
  // (a funicular: one incline end to end (its cars on a cable: built at one grade, its tunnels and bridges on it), each of its
  // lines (its ways joined at their ends, a passing loop's two tracks too) on the straight line between the natural ground at
  // its two furthest ends, every point held there (pinned): not each stretch its own, swinging 26-100% at a tunnel (#358 rail_12, 18))
  { const fun = out.filter((r) => r.rail === FUNICULAR), at = new Map(); fun.forEach((r, i) => { for (const p of r.pts) { const k = key(p.x, p.z); (at.get(k) || at.set(k, []).get(k)).push(i); } }); /* (joined at any point they share: a passing loop's track leaves the line between its way's ends) */
    const seen = new Set(), setY = new Map(); for (let i0 = 0; i0 < fun.length; i0++) { if (seen.has(i0)) continue; const comp = [i0]; seen.add(i0);
      const dirAt = (r, p) => { const P = r.pts; let k = P.indexOf(p); if (k < 0) k = 0; const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / l, (b.z - a.z) / l]; };
      for (let q = 0; q < comp.length; q++) { const r = fun[comp[q]]; for (const p of r.pts) for (const j of at.get(key(p.x, p.z)) || []) { if (seen.has(j)) continue; const o = fun[j], po = o.pts.find((t) => key(t.x, t.z) === key(p.x, p.z)), [ax, az] = dirAt(r, p), [bx, bz] = dirAt(o, po); if (Math.abs(ax * bx + az * bz) < 0.9) continue; seen.add(j); comp.push(j); } } /* (joined where they run on along each other (a passing loop), not where two lines meet at an angle at a station) */
      /* (along its spine: the shortest path over its tracks between its two furthest ends (it may bend in plan), each point at its
         distance along it (a passing loop's two tracks at one), the line straight in that distance: one grade end to end) */
      const all = comp.flatMap((i) => fun[i].pts), ends = comp.flatMap((i) => [fun[i].pts[0], fun[i].pts[fun[i].pts.length - 1]]); let A = ends[0], B = ends[0], bd = -1; for (const a2 of ends) for (const b2 of ends) { const d = Math.hypot(a2.x - b2.x, a2.z - b2.z); if (d > bd) { bd = d; A = a2; B = b2; } }
      const nodes = new Map(), nk = (p) => key(p.x, p.z), node = (p) => nodes.get(nk(p)) || nodes.set(nk(p), { p, nb: [] }).get(nk(p)); for (const i of comp) { const P = fun[i].pts; for (let k = 0; k + 1 < P.length; k++) { const u = node(P[k]), v = node(P[k + 1]), l = Math.hypot(P[k + 1].x - P[k].x, P[k + 1].z - P[k].z); u.nb.push([v, l]); v.nb.push([u, l]); } }
      const dist = new Map([[node(A), 0]]), prev = new Map(), todo = [node(A)]; while (todo.length) { todo.sort((x, y) => dist.get(x) - dist.get(y)); const u = todo.shift(); if (u === node(B)) break; for (const [v, l] of u.nb) { const d = dist.get(u) + l; if (d < (dist.get(v) ?? Infinity)) { dist.set(v, d); prev.set(v, u); todo.push(v); } } }
      const spine = []; for (let u = node(B); u; u = prev.get(u)) spine.unshift(u.p); if (spine.length < 2) continue; const SS = [0]; for (let k = 1; k < spine.length; k++) SS.push(SS[k - 1] + Math.hypot(spine[k].x - spine[k - 1].x, spine[k].z - spine[k - 1].z)); const Lsp = SS[SS.length - 1] || 1;
      const sOf = (p) => { let bs = 0, bd2 = Infinity; for (let k = 0; k + 1 < spine.length; k++) { const a2 = spine[k], b2 = spine[k + 1], dx = b2.x - a2.x, dz = b2.z - a2.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((p.x - a2.x) * dx + (p.z - a2.z) * dz) / L2)), d = Math.hypot(p.x - a2.x - dx * t, p.z - a2.z - dz * t); if (d < bd2) { bd2 = d; bs = SS[k] + t * Math.sqrt(L2); } } return bs; };
      /* (its anchors: its two ends on the ground, and any point another funicular's line already holds (two meeting at a station)
         at that height: the line straight between them) */
      const anc = new Map([[0, g(A.x, A.z)], [Lsp, g(B.x, B.z)]]); for (const p of all) { const y = setY.get(key(p.x, p.z)); if (y != null) anc.set(Math.max(0, Math.min(Lsp, sOf(p))), y); } const AN = [...anc].sort((a2, b2) => a2[0] - b2[0]);
      const yOf = (sv) => { for (let k = 0; k + 1 < AN.length; k++) if (sv <= AN[k + 1][0]) { const [s0, y0] = AN[k], [s1, y1] = AN[k + 1]; return y0 + (y1 - y0) * (s1 > s0 ? (sv - s0) / (s1 - s0) : 0); } return AN[AN.length - 1][1]; };
      for (const i of comp) { const r = fun[i]; r.pts.forEach((p, k) => { p.y = yOf(sOf(p)); setY.set(key(p.x, p.z), p.y); (r.approach ??= new Set()).add(k); }); r.keepShape = true; if (r.pinA != null) r.pinA = r.pts[0].y; if (r.pinB != null) r.pinB = r.pts[r.pts.length - 1].y; /* (a shared bore's floor pins on its line too, mergeBores) */
        if (r.tube) { const cv = r.pts.map((p) => { const gz = g(p.x, p.z); return gz === gz && gz - TUBE_COVER >= p.y + TUBE_H; }); r.tube = cv.map((c, k) => c && (cv[k - 1] || cv[k + 1])); } } } } /* (its tube where its line has cover, as a dive's: an open cutting where the hillside dips under it) */
  railWays.st = railMouths(out, w.net.roads, g, M); /* (their mouths as a road's: headwalls, the tube under a road over, straight out, #358) */
  return out;
}
// a railway bridge's deck profile (#294): not the straight line between the natural ground at its ends, but over everything
// under it. Each deck's line in DECK_STEP m stations; at each, its lowest: a road or another railway under it (crossing it, not along it: at its
// natural ground, or a road's own deck's height if it's lower than this one's) DECK_DEPTH + its clearance + CLEAR_PAD; the
// straight line where it's higher (a viaduct over a valley). Then lifted to stay within the class's grade (a cone from every
// station's lowest, along the deck and through the decks it shares an end with: a viaduct's ways end to end), so its ends
// rise too and the railway's approaches climb to them in the solve (each held at the deck's end: pins). A deck end that
// mergeBores holds at a portal's floor (ya, yb) stays there. -> the list, a deck's entry with its stations and their heights
// (extra.ys)
const DECK_STEP = 8, CLEAR_PAD = 0.3, ALONG = 0.9, TWIN_RAIL = 8, MOUTH_REACH = 200, FUNICULAR = 4, RACK = 3;
// The measured roads' covered railways (#603 step 4c): a railway OSM maps in a tunnel (tunnel=yes, or a negative layer: a covered
// cut under buildings, the Harlem Line's at Concourse Village) runs on at the depth of the open track it joins, not up onto the
// ground over it (the lid, metres higher, under the buildings). Each covered way's ends: where an open railway's end meets it,
// that track's floor there (the lowest of the natural ground across its bed, FLOOR_OUT m out along it); where only covered ways
// meet, the mean of their other ends' (weighted by nearness, until it settles). Its tube then all along (extra.floor); a way
// with no open track at either end keeps its ground. -> the list, those ways' entries with ya, yb and floor
const FLOOR_OUT = [5, 10, 15, 20, 25, 30, 35, 40], COVER_MAX = 600, COVER_FRAC = 0.5;
function coveredFloors(list, g, key) {
  const lenOf = (f) => { let s = 0; for (let k = 2; k < f.length; k += 2) s += Math.hypot(f[k] - f[k - 2], f[k + 1] - f[k - 1]); return s; };
  const floorOut = (f, end) => { const n = f.length / 2, i = end ? n - 1 : 0, j = end ? n - 2 : 1, x = f[i * 2], z = f[i * 2 + 1], l = Math.hypot(f[j * 2] - x, f[j * 2 + 1] - z) || 1, ux = (f[j * 2] - x) / l, uz = (f[j * 2 + 1] - z) / l; const ys = [];
    let best = Infinity; for (const t of FLOOR_OUT) { let m = Infinity; for (let q = 0; q < 5; q++) { const o = 3 * (q / 2 - 1), y = g(x + ux * t - uz * o, z + uz * t + ux * o); if (y < m) m = y; } if (m < Infinity) best = Math.min(best, m + FLOOR_G * t); } return best < Infinity ? best : NaN; }; /* (into the open track: the lowest of its floor out to 40 m, allowing FLOOR_G a metre (the smoothed ground by the mouth is lifted by the cover over it)) */
  /* (an open track that meets a railway's bridge (a viaduct's approach, on its embankment or structure: its height the deck's, not the
     ground's) gives no floor; a covered stretch it meets keeps its ground, as do the covered ways joined to it (blocked)) */
  const endK = (f, end) => { const n = f.length / 2; return key(f[end ? n * 2 - 2 : 0], f[end ? n * 2 - 1 : 1]); }, brAt = new Set(); list.forEach((e) => { if (e[1] && e[2].length >= 4) for (const end of [0, 1]) brAt.add(endK(e[2], end)); });
  const known = new Map(), blocked = new Set(); list.forEach((e) => { if (e[1] || e[4] || e[2].length < 4) return; const f = e[2], n = f.length / 2, nearBr = brAt.has(endK(f, 0)) || brAt.has(endK(f, 1)); for (const end of [0, 1]) { const k = endK(f, end); if (nearBr) { blocked.add(k); continue; } const y = floorOut(f, end); if (y === y) (known.get(k) || known.set(k, []).get(k)).push(y); } });
  const tun = []; list.forEach((e, q) => { if (!(e[4] && !e[1] && e[2].length >= 4 && !e[5]?.ys)) return; if (lenOf(e[2]) <= COVER_MAX) tun.push(q); else for (const end of [0, 1]) blocked.add(endK(e[2], end)); }); if (!tun.length) return list; /* (a covered stretch of a cut, up to COVER_MAX m a way: not a long tunnel (Park Ave's, km under the avenue), which dives as before, nor the covered ways joined to one (its yards, Grand Central's)) */
  const val = new Map(), free = new Set(), edges = new Map(), ek = (q, end) => { const f = list[q][2], n = f.length / 2; return key(f[end ? n * 2 - 2 : 0], f[end ? n * 2 - 1 : 1]); };
  for (const [k, ys] of known) val.set(k, ys.reduce((a, b) => a + b, 0) / ys.length);
  for (const q of tun) { const a = ek(q, 0), b = ek(q, 1), L = Math.max(1, lenOf(list[q][2])); for (const [u, v] of [[a, b], [b, a]]) { (edges.get(u) || edges.set(u, []).get(u)).push([v, L]); if (!val.has(u)) { free.add(u); val.set(u, NaN); } } }
  for (let it = 0; it < 500; it++) { let d = 0; for (const u of free) { let s = 0, wt = 0; for (const [v, L] of edges.get(u)) { const y = val.get(v); if (y === y) { s += y / L; wt += 1 / L; } } if (wt) { const y = s / wt, o = val.get(u); d = Math.max(d, o === o ? Math.abs(y - o) : Infinity); val.set(u, y); } } if (d < 1e-3) break; }
  { const bad = new Set([...blocked].filter((k) => edges.has(k))), todo = [...bad]; while (todo.length) { const u = todo.pop(); for (const [v] of edges.get(u) || []) if (!bad.has(v)) { bad.add(v); todo.push(v); } } for (const k of bad) val.set(k, NaN); }
  const covers = (f, ya, yb) => { const n = f.length / 2, L = lenOf(f) || 1; let s = 0, cov = 0, all = 0; for (let k = 0; k < n; k++) { if (k) s += Math.hypot(f[k * 2] - f[k * 2 - 2], f[k * 2 + 1] - f[k * 2 - 1]); const gz = g(f[k * 2], f[k * 2 + 1]); all++; if (gz === gz && gz + DATA_SLACK >= ya + (yb - ya) * s / L + TUBE_H) cov++; } return cov / all; };
  const out = list.slice(); for (const q of tun) { const e = list[q], ex = e[5] || {}, ya = val.get(ek(q, 0)), yb = val.get(ek(q, 1)); if (!(ya === ya) && !(yb === yb)) continue;
    if (covers(e[2], ya === ya ? ya : yb, yb === yb ? yb : ya) < COVER_FRAC) continue; /* (mostly not under the ground at the floor's depth: the bare earth sees its floor (a plaza or a wide street over a cut OSM tags a tunnel, -11,-7): as before) */
    out[q] = [e[0], e[1], e[2], e[3], e[4], { ...ex, ya: ya === ya ? ya : yb, yb: yb === yb ? yb : ya, floor: 1 }]; } /* (over mergeBores' ends, the ground at them) */
  /* (an open track held at a merged bore's portal (mergeBores' pinA, pinB: the ground there): at the floor there instead) */
  out.forEach((e, q) => { const ex = e[5]; if (!ex || e[4] || (ex.pinA == null && ex.pinB == null)) return; const f = e[2], n = f.length / 2, o = { ...ex };
    if (ex.pinA != null) { const y = val.get(key(f[0], f[1])) ?? floorOut(f, 0); if (y === y) o.pinA = y; } if (ex.pinB != null) { const y = val.get(key(f[n * 2 - 2], f[n * 2 - 1])) ?? floorOut(f, 1); if (y === y) o.pinB = y; }
    if (e[1]) { if (ex.pinA != null) o.ya = o.pinA; if (ex.pinB != null) o.yb = o.pinB; } out[q] = [e[0], e[1], e[2], e[3], e[4], o]; });
  return out;
}
function deckProfiles(list, w, g, M = false) { /* (M: the measured roads: a road under it at its measured roadbed, the median across its carriageway (bake's roadbedMedian), #603 step 4c: it rises over the road, the road isn't lowered under it) */
  const decks = list.map((e, q) => (e[1] && !e[4] && e[2].length >= 4 ? q : -1)).filter((q) => q >= 0); if (!decks.length) return list;
  const ek = (x, z) => Math.round(x * 10) + ',' + Math.round(z * 10);
  // (the ways that can be under a deck: the roads (a tube's stretches left out) and the railways on the ground, in a grid of segments)
  const C = 40, grid = new Map(), put = (sg) => { for (let i = Math.floor(Math.min(sg[0], sg[2]) / C); i <= Math.floor(Math.max(sg[0], sg[2]) / C); i++) for (let j = Math.floor(Math.min(sg[1], sg[3]) / C); j <= Math.floor(Math.max(sg[1], sg[3]) / C); j++) (grid.get(i * 100003 + j) || grid.set(i * 100003 + j, []).get(i * 100003 + j)).push(sg); };
  for (const rd of w.net.roads) { if (rd.kind === 'rail') continue; const P = rd.pts, cl = rd.minor ? CLEAR.minor : CLEAR.street; for (let i = 0; i + 1 < P.length; i++) { if (rd.tube?.[i] && rd.tube?.[i + 1]) continue; const dk = (rd.baked || (rd.bridge?.[i] && rd.bridge?.[i + 1])) ? [P[i].y, P[i + 1].y] : null; put([P[i].x, P[i].z, P[i + 1].x, P[i + 1].z, rd.width / 2, cl, dk]); } }
  for (const e of list) { if (e[1] || e[4]) continue; const f = e[2]; for (let k = 0; k + 3 < f.length; k += 2) put([f[k], f[k + 1], f[k + 2], f[k + 3], RAIL_HW[e[3] || 0], CLEAR.rail, null]); }
  const P = decks.map((q) => { const [, , f, cls = 0, , ex = {}] = list[q], pts = []; for (let k = 0; k < f.length; k += 2) { if (k) { const ax = f[k - 2], az = f[k - 1], l = Math.hypot(f[k] - ax, f[k + 1] - az), n = Math.ceil(l / DECK_STEP); for (let s = 1; s < n; s++) pts.push([ax + (f[k] - ax) * s / n, az + (f[k + 1] - az) * s / n]); } pts.push([f[k], f[k + 1]]); }
    const S = [0]; for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const L = S[S.length - 1] || 1, ya = ex.ya ?? g(f[0], f[1]), yb = ex.yb ?? g(f[f.length - 2], f[f.length - 1]);
    const W = RAIL_HW[cls] + (ex.wide || 0) + DECK_SIDE;
    const base = pts.map(([x, z], i) => { const st = ya + (yb - ya) * S[i] / L; let lo = -Infinity; /* (the ground under it: rules.js offClamp keeps it under the underside) */
      const j = Math.max(0, Math.min(pts.length - 2, i)), ux0 = pts[j + 1][0] - pts[j][0], uz0 = pts[j + 1][1] - pts[j][1], ul = Math.hypot(ux0, uz0) || 1, ux = ux0 / ul, uz = uz0 / ul;
      for (const [ax, az, bx, bz, hw, cl, dk] of grid.get(Math.floor(x / C) * 100003 + Math.floor(z / C)) || []) { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; if (L2 < 1e-6) continue; const sl = Math.sqrt(L2); if (!dk && cl === CLEAR.rail && Math.abs((dx * ux + dz * uz) / sl) > ALONG) continue; /* (a railway along it: its approach, a track beside it; a road along it is under it: an elevated line over an avenue) */
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), px = ax + dx * t, pz = az + dz * t; if (Math.hypot(x - px, z - pz) > W + hw) continue;
        const wy = dk ? dk[0] + (dk[1] - dk[0]) * t : M && cl !== CLEAR.rail ? (() => { const ys = []; for (let q = 0; q < MED_ACROSS; q++) { const o = hw * (2 * q / (MED_ACROSS - 1) - 1), y = g(px - dz / sl * o, pz + dx / sl * o); if (y === y) ys.push(y); } ys.sort((a, b) => a - b); return ys.length ? Math.max(g(px, pz), ys[ys.length >> 1]) : g(px, pz); })() : g(px, pz); if (dk && wy > st - DECK_DEPTH) continue; /* (a road's deck over this one, or level with it: not under it) */
        lo = Math.max(lo, wy + DECK_DEPTH + cl + CLEAR_PAD); }
      return Math.max(st, lo); });
    return { q, pts, S, base, y: base.slice(), G: RAIL_GRADE[cls] || 0.04, fixA: ex.ya != null, fixB: ex.yb != null, ka: ek(f[0], f[1]), kb: ek(f[f.length - 2], f[f.length - 1]) }; });
  // (the cone: along each deck both ways, and its ends' heights shared with the decks meeting there, until nothing rises)
  for (let pass = 0; pass < 50; pass++) { let moved = false; const node = new Map(), up = (k, v) => { if (!(node.get(k) >= v)) node.set(k, v); };
    for (const d of P) { const y = d.y, n = y.length; for (let i = 1; i < n; i++) y[i] = Math.max(y[i], y[i - 1] - d.G * (d.S[i] - d.S[i - 1])); for (let i = n - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - d.G * (d.S[i + 1] - d.S[i])); up(d.ka, y[0]); up(d.kb, y[n - 1]); }
    for (const d of P) { const n = d.y.length; for (const [i, k] of [[0, d.ka], [n - 1, d.kb]]) if (node.get(k) > d.y[i] + 1e-6) { d.y[i] = node.get(k); moved = true; } }
    if (!moved) break; }
  const out = list.slice();
  for (const d of P) { if (d.fixA) d.y[0] = d.base[0]; if (d.fixB) d.y[d.y.length - 1] = d.base[d.base.length - 1]; const e = list[d.q]; out[d.q] = [e[0], e[1], d.pts.flat(), e[3], e[4], { ...(e[5] || {}), ys: d.y }]; }
  return out;
}
// a double-track tunnel mapped as two ways side by side (one per track: their tubes overlap, each portal inside the other's
// lip): one tube for both, the first way's, widened to take the other (extra.wide m more each side). Where the two lie within
// BORE_D m of each other all along, the other's tunnel is left out; where they part inside the hill (two bores), the other's
// is cut back to where they're BORE_D apart (its profile kept: extra.ya, yb), its stretch nearer the portal left out. Either
// way the other's approach ends on the kept tube's portal plane (cut back or carried on to it), held at its floor's height
// there (extra.pinA, pinB).
const BORE_D = 8;
function mergeBores(list, g) {
  const lineD = (f, x, z) => { let b = Infinity; for (let k = 0; k + 3 < f.length; k += 2) { const ax = f[k], az = f[k + 1], dx = f[k + 2] - ax, dz = f[k + 3] - az, L = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)); b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return b; };
  const far = (f, o) => { let m = 0; for (let k = 0; k < f.length; k += 2) m = Math.max(m, lineD(o, f[k], f[k + 1])); return m; };
  const lenOf = (f) => { let s = 0; for (let k = 2; k < f.length; k += 2) s += Math.hypot(f[k] - f[k - 2], f[k + 1] - f[k - 1]); return s; };
  const tun = []; list.forEach((e, i) => { if (e[4] && e[2].length >= 4) tun.push(i); });
  const into = new Map(), wide = new Map(), trim = new Map(), ends = []; // (a bore left out -> the kept one; the kept one's extra half width; a bore cut back: [from its start, from its end] m; the left-out ends)
  for (let a = 0; a < tun.length; a++) { const i = tun[a]; if (into.has(i)) continue; const A = list[i][2];
    for (let b = a + 1; b < tun.length; b++) { const j = tun[b]; if (into.has(j)) continue; const B = list[j][2], nB = B.length / 2;
      const near = (x, z) => Math.min(Math.hypot(A[0] - x, A[1] - z), Math.hypot(A[A.length - 2] - x, A[A.length - 1] - z)) <= 2 * BORE_D && lineD(A, x, z) <= BORE_D; // (an end of B beside an end of A)
      const nA = near(B[0], B[1]), nZ = near(B[nB * 2 - 2], B[nB * 2 - 1]); if (!nA && !nZ) continue;
      const endSep = (x, z) => Math.abs(endFrame(A, x, z)[1]);
      if (Math.max(far(B, A), far(A, B)) <= BORE_D) { let sep = Math.max(endSep(B[0], B[1]), endSep(B[nB * 2 - 2], B[nB * 2 - 1])); for (let k = 2; k < B.length - 2; k += 2) sep = Math.max(sep, lineD(A, B[k], B[k + 1]));
        into.set(j, i); wide.set(i, Math.max(wide.get(i) || 0, sep)); ends.push({ x: B[0], z: B[1], A }, { x: B[nB * 2 - 2], z: B[nB * 2 - 1], A }); continue; }
      // (two bores parting inside the hill: from each end of B beside A, along B to where it's BORE_D from A)
      const L = lenOf(B), at = (s) => { let acc = 0; for (let k = 2; k < B.length; k += 2) { const l = Math.hypot(B[k] - B[k - 2], B[k + 1] - B[k - 1]); if (acc + l >= s || k === B.length - 2) { const t = l ? Math.min(1, (s - acc) / l) : 0; return [B[k - 2] + (B[k] - B[k - 2]) * t, B[k - 1] + (B[k + 1] - B[k - 1]) * t]; } acc += l; } };
      const T = trim.get(j) || [0, 0];
      for (const [isA, x, z] of [[true, B[0], B[1]], [false, B[nB * 2 - 2], B[nB * 2 - 1]]]) { if (!(isA ? nA : nZ)) continue; let s = 0; while (s < L / 2) { s += 1; const [px, pz] = at(isA ? s : L - s); if (lineD(A, px, pz) > BORE_D) break; }
        T[isA ? 0 : 1] = s; ends.push({ x, z, A }); wide.set(i, Math.max(wide.get(i) || 0, endSep(x, z))); }
      trim.set(j, T); } }
  if (!into.size && !trim.size) return list;
  // (a bore cut back: its points from s0 to L - s1, its ends' heights on its straight profile, railWays's)
  const cut = (f, s0, s1) => { const L = lenOf(f), ya = g(f[0], f[1]), yb = g(f[f.length - 2], f[f.length - 1]), o = []; let acc = 0;
    const pt = (s) => { let c = 0; for (let k = 2; k < f.length; k += 2) { const l = Math.hypot(f[k] - f[k - 2], f[k + 1] - f[k - 1]); if (c + l >= s || k === f.length - 2) { const t = l ? Math.min(1, (s - c) / l) : 0; return [f[k - 2] + (f[k] - f[k - 2]) * t, f[k - 1] + (f[k + 1] - f[k - 1]) * t]; } c += l; } };
    o.push(...pt(s0)); for (let k = 2; k < f.length - 2; k += 2) { acc += Math.hypot(f[k] - f[k - 2], f[k + 1] - f[k - 1]); if (acc > s0 + 0.5 && acc < L - s1 - 0.5) o.push(f[k], f[k + 1]); } o.push(...pt(L - s1));
    return { f: o, ya: ya + (yb - ya) * s0 / (L || 1), yb: ya + (yb - ya) * (L - s1) / (L || 1) }; };
  const out = list.map((e, i) => { if (into.has(i)) return null; const ex = {}; if (wide.has(i)) ex.wide = wide.get(i); let f = e[2];
    if (trim.has(i)) { const [s0, s1] = trim.get(i), c = cut(f, s0, s1); f = c.f; ex.ya = c.ya; ex.yb = c.yb; if (lenOf(f) < 2) return null; }
    return Object.keys(ex).length ? [e[0], e[1], f, e[3], e[4], ex] : e; });
  // (the other track's rails in the kept tube: its own line from the kept tube's portal plane (where its approach ends) on
  // into the hill, to the other portal's plane or to where its own bore begins, level with the tube's floor at each end;
  // a tube of its own drawn for nothing, no portal: off 'rails', rails.js lays its rails, runtime.js draws no tube)
  const clipIn = (pts, A) => { const [ax, az, ux, uz] = portalOfLine(A, pts[0][0], pts[0][1]), u = (p) => (p[0] - ax) * ux + (p[1] - az) * uz; let k = 0; while (k < pts.length && u(pts[k]) < 0) k++; if (k === pts.length) return null;
    const p0 = k > 0 ? (() => { const a = pts[k - 1], b = pts[k], t = u(a) / (u(a) - u(b)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; })() : [pts[0][0] - ux * u(pts[0]), pts[0][1] - uz * u(pts[0])];
    const o = [p0]; for (let i = k; i < pts.length; i++) if (Math.hypot(pts[i][0] - o[o.length - 1][0], pts[i][1] - o[o.length - 1][1]) > 0.05) o.push(pts[i]); return { pts: o, y: g(ax, az) }; };
  const sub = (f, a, b) => { const L = lenOf(f), o = []; let acc = 0; const at = (s) => { let c = 0; for (let k = 2; k < f.length; k += 2) { const l = Math.hypot(f[k] - f[k - 2], f[k + 1] - f[k - 1]); if (c + l >= s || k === f.length - 2) { const t = l ? Math.min(1, (s - c) / l) : 0; return [f[k - 2] + (f[k] - f[k - 2]) * t, f[k - 1] + (f[k + 1] - f[k - 1]) * t]; } c += l; } };
    o.push(at(a)); for (let k = 2; k < f.length - 2; k += 2) { acc += Math.hypot(f[k] - f[k - 2], f[k + 1] - f[k - 1]); if (acc > a + 0.5 && acc < b - 0.5) o.push([f[k], f[k + 1]]); } o.push(at(b)); return { o, L }; };
  const railsIn = [];
  for (const [j, T] of [...[...into.keys()].map((j) => [j, null]), ...trim]) { const B = list[j][2], L = lenOf(B), yB = (s) => g(B[0], B[1]) + (g(B[B.length - 2], B[B.length - 1]) - g(B[0], B[1])) * s / (L || 1);
    const pieces = T ? [T[0] > 0 ? [0, T[0]] : null, T[1] > 0 ? [L - T[1], L] : null].filter(Boolean) : [[0, L]];
    for (const [a, b] of pieces) { let pts = sub(B, a, b).o, ya = yB(a), yb = yB(b);
      const Ea = a === 0 ? ends.find((c) => Math.hypot(c.x - B[0], c.z - B[1]) < 0.05) : null, Eb = b === L ? ends.find((c) => Math.hypot(c.x - B[B.length - 2], c.z - B[B.length - 1]) < 0.05) : null;
      if (Ea) { const c = clipIn(pts, Ea.A); if (!c) continue; pts = c.pts; ya = c.y; }
      if (Eb) { const c = clipIn(pts.slice().reverse(), Eb.A); if (!c) continue; pts = c.pts.reverse(); yb = c.y; }
      if (pts.length >= 2 && lenOf(pts.flat()) >= 2) railsIn.push([list[j][0], 0, pts.flat(), list[j][3], 1, { ya, yb, railsOnly: 1 }]); } }
  out.forEach((e, q) => { if (!e || e[4]) return; let f = e[2], ex = null;
    for (const end of ['A', 'B']) { const n = f.length / 2, i0 = end === 'A' ? 0 : n - 1, x = f[i0 * 2], z = f[i0 * 2 + 1], E = ends.find((c) => Math.hypot(c.x - x, c.z - z) < 0.05); if (!E) continue;
      const A = E.A, [ax, az, ux, uz] = portalOfLine(A, x, z), pts = []; for (let k = 0; k < f.length; k += 2) pts.push([f[k], f[k + 1]]); if (end === 'A') pts.reverse();
      // (from its far end towards the portal: points up to the plane kept, then the point on it)
      const u = (p) => (p[0] - ax) * ux + (p[1] - az) * uz, keep = [pts[0]]; let k = 1; for (; k < pts.length; k++) { if (u(pts[k]) >= -0.05) break; keep.push(pts[k]); }
      const prev = keep[keep.length - 1], up = u(prev); let px, pz;
      if (k < pts.length) { const nx = pts[k], t = up / (up - u(nx)); px = prev[0] + (nx[0] - prev[0]) * t; pz = prev[1] + (nx[1] - prev[1]) * t; } else { px = prev[0] - ux * up; pz = prev[1] - uz * up; } // (cut where it crosses the plane; or carried on along the tube's axis to it)
      if (Math.hypot(px - prev[0], pz - prev[1]) > 0.05) keep.push([px, pz]); else keep[keep.length - 1] = [px, pz];
      if (end === 'A') keep.reverse(); f = keep.flat(); (ex ||= {})['pin' + end] = g(ax, az); if (e[1]) ex[end === 'A' ? 'ya' : 'yb'] = g(ax, az); } // (a bridge's: its deck's profile ends there)
    if (ex) out[q] = [e[0], e[1], f, e[3], e[4], ex]; });
  return [...out.filter(Boolean), ...railsIn];
}
// the crown floor (#294): a way over a tube within CROWN_REACH m of its portal (its centre line over the tube's walls) is
// held CROWN_OVER m over the tube's crown there, so a street over a portal's mouth runs over its lintel, not through the
// tube (the height grid has the two a metre or two apart). Each station's lowest height (the shore's floor elsewhere)
const CROWN_REACH = 15, CROWN_OVER = 0.8, CROWN_MAX = 8, CROWN_LAP = 1.5;
function crownFloor(V, runs, offRuns, pins, floor, T, M = false) { /* (M: the measured roads: a railway's track beside another track's tube (OSM maps each track; one covered, the next open) is on the same floor, not over the tube, #603 step 4c) */
  const lo = new Float64Array(V.length).fill(floor), C = 20, grid = new Map(), key = (i, j) => i * 100003 + j;
  for (const t of offRuns) { if (t.off !== 'tube' || t.pts.length < 2) continue; const n = t.pts.length, s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][1] - t.pts[i - 1][1])); const hwT = t.hw + TUBE_SIDE;
    for (let i = 0; i + 1 < n; i++) { if (s[i] > CROWN_REACH && s[n - 1] - s[i + 1] > CROWN_REACH) continue; const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], sg = { t, i, s, hwT };
      for (let a = Math.floor((Math.min(ax, bx) - hwT) / C); a <= Math.floor((Math.max(ax, bx) + hwT) / C); a++) for (let b = Math.floor((Math.min(az, bz) - hwT) / C); b <= Math.floor((Math.max(az, bz) + hwT) / C); b++) (grid.get(key(a, b)) || grid.set(key(a, b), []).get(key(a, b))).push(sg); } }
  if (!grid.size) return lo;
  const own = new Set(); for (const r of runs) { if (r.rd?.tube?.some(Boolean)) for (const v of r.vars) own.add(v); } // (a way's own approach to its tube: not over it)
  let held = 0, skipped = 0;
  for (const r of runs) r.vars.forEach((k, q) => { if (r.minor && r.rail < 0) return; if (pins.has(k) || own.has(k)) return; const x = V[k].x, z = V[k].z, reach = r.hw + (r.pave || 0); let need = -Infinity;
    for (const { t, i, s, hwT } of grid.get(key(Math.floor(x / C), Math.floor(z / C))) || []) { if (M && r.rail >= 0 && t.rail >= 0) continue; const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, lap = Math.max(0, reach - CROWN_LAP); let f = ((x - ax) * dx + (z - az) * dz) / L2; // (a way whose strip lies over the tube by CROWN_LAP m or more: a street over it; one only touching its walls (a twin carriageway at grade beside it) isn't held)
      const sl = Math.sqrt(L2), over = lap / sl; if (f < (i === 0 ? -over : 0) || f > (i + 2 === s.length ? 1 + over : 1)) continue; f = Math.max(0, Math.min(1, f)); /* (past the portal by up to its strip: a street over the mouth) */ const d = Math.abs((x - ax) * dz - (z - az) * dx) / Math.sqrt(L2), along = s[i] + (s[i + 1] - s[i]) * f;
      if (d > hwT + lap || Math.min(along, s[s.length - 1] - along) > CROWN_REACH) continue;
      need = Math.max(need, t.ys[i] + (t.ys[i + 1] - t.ys[i]) * f + TUBE_H + CROWN_OVER); }
    if (need > lo[k]) { if (need - V[k].g > CROWN_MAX) { skipped++; return; } lo[k] = need; held++; } });
  T.crown = { held, skipped }; return lo;
}
// the deck clearance (#294): a way under a railway's bridge (its strip over the deck's footprint, between the deck's ends) is
// held CLEAR m (by kind: a street, a way off the street network, a railway) under the deck's underside (its profile less
// DECK_DEPTH), so a road under a low rail bridge passes under it, not through it (the deck's profile is straight between the
// natural ground at its ends, bake.js railWays). Where that would take it more than CEIL_MAX m under the natural ground (a low
// deck, near its ends where it meets the ground), only CEIL_MAX m under it, but always CLEAR_LOW m under the underside at
// least; a station that would go more than CEIL_SKIP m under the ground isn't held. Each station's highest height (Infinity elsewhere)
const CLEAR = { street: 4, minor: 2.5, rail: 4.8 }, CEIL_MAX = 3, CLEAR_LOW = 0.3, CEIL_SKIP = 8, OWN_DY = 1.5;
function deckCeil(V, runs, offRuns, pins, T) {
  const up = new Float64Array(V.length).fill(Infinity), C = 20, grid = new Map(), key = (i, j) => i * 100003 + j;
  const yOn = (rd, x, z) => { const P = rd.pts; let best = Infinity, y = NaN; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (d < best) { best = d; y = a.y + (b.y - a.y) * t; } } return y; }; /* (a way's World height at (x, z), as the network's yOn) */
  for (const t of offRuns) { if (t.off !== 'deck' || t.pts.length < 2) continue; const W = t.hw + DECK_SIDE; /* (a road's deck too: a highway under a viaduct rose into it, #358 d9) */
    for (let i = 0; i + 1 < t.pts.length; i++) { const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], sg = { t, i, W };
      for (let a = Math.floor((Math.min(ax, bx) - W - 30) / C); a <= Math.floor((Math.max(ax, bx) + W + 30) / C); a++) for (let b = Math.floor((Math.min(az, bz) - W - 30) / C); b <= Math.floor((Math.max(az, bz) + W + 30) / C); b++) (grid.get(key(a, b)) || grid.set(key(a, b), []).get(key(a, b))).push(sg); } }
  if (!grid.size) return up;
  const meets = (r, t) => { const n = r.pts.length, m = t.pts.length; for (const e of [r.pts[0], r.pts[n - 1]]) for (const f of [t.pts[0], t.pts[m - 1]]) if (Math.hypot(e[0] - f[0], e[1] - f[1]) < 0.5) return true; return false; };
  const own = new Set(); for (const r of runs) { if (r.rail >= 0 && r.rd?.bridge?.some(Boolean)) for (const v of r.vars) own.add(v); } /* (a railway's deck's own approach: not under it; a road's: by its height, below) */
  let held = 0, skipped = 0;
  for (const r of runs) r.vars.forEach((k, q) => { if (pins.has(k) || own.has(k)) return; const x = V[k].x, z = V[k].z, reach = r.hw + (r.pave || 0), road = !(r.rail >= 0), cl = road ? clearUnder(r) : CLEAR.rail, yW = road && r.rd ? yOn(r.rd, x, z) : NaN; let need = Infinity;
    const qa = r.pts[Math.max(0, q - 1)], qb = r.pts[Math.min(r.pts.length - 1, q + 1)], rl = Math.hypot(qb[0] - qa[0], qb[1] - qa[1]) || 1, rx = (qb[0] - qa[0]) / rl, rz = (qb[1] - qa[1]) / rl; /* (the way's direction there: one along the deck (its approach, a track beside it) isn't under it) */
    for (const { t, i, W } of grid.get(key(Math.floor(x / C), Math.floor(z / C))) || []) { const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, f = ((x - ax) * dx + (z - az) * dz) / L2;
      if (f < (i === 0 ? 0 : -1e-9) || f > (i + 2 === t.pts.length ? 1 : 1 + 1e-9)) continue; if (r.rail >= 0 && Math.abs((rx * dx + rz * dz) / Math.sqrt(L2)) > ALONG) continue; const d = Math.abs((x - ax) * dz - (z - az) * dx) / Math.sqrt(L2); if (d > W + reach) continue;
      const top = t.ys[i] + (t.ys[i + 1] - t.ys[i]) * f, under = top - DECK_DEPTH; if (road && (t.rd === r.rd || meets(r, t) || (Math.abs((rx * dx + rz * dz) / Math.sqrt(L2)) > ALONG && (Math.abs(yW - top) < OWN_DY || d >= t.hw + r.hw - SIDE_OVERLAP)))) continue; /* (or along it with its carriageway clear of the deck's: beside it (a twin carriageway's approach by its twin's deck, though the World raised that deck over it, tubes.js clearDecks), not under it, #358 -2,-1 pin 1) */ /* (the deck's own way, a road whose end meets its end (its approach, another OSM way), or one along it at its level in the World (its twin carriageway's approach, beside its own deck, #358 -2,-1's highway pushed 5 m down under its twin's deck): not under it; a road crossing under it is, whatever today's grading put it at) */
      need = Math.min(need, road ? under - cl : Math.max(under - cl, Math.min(under - CLEAR_LOW, V[k].g - CEIL_MAX))); } /* (a road under a deck: its full clearance, the deck raised to share it (tubes.js clearDecks), no 0.3 m relief; a railway as before) */
    if (need < Infinity) { if (V[k].g - need > CEIL_SKIP) { skipped++; return; } (r.ceil ||= new Set()).add(q); } /* (its stored shape keeps it and the stations either side: keepLine) */
    if (need < up[k]) { up[k] = need; held++; } });
  T.deckCeil = { held, skipped }; return up;
}
// a road's stored shape (as rdpLine of its own points) keeping its stations held under a deck and those either side (r.ceil):
// its points split at them, each piece simplified
function keepLine(r) {
  const osm = new Set(r.osmPts), keep = new Set(r.keepAt || []); for (const q of r.ceil || []) for (const d of [-1, 0, 1]) if (r.pts[q + d]) keep.add(q + d);
  const out = []; let piece = [];
  r.pts.forEach((p, q) => { if (!osm.has(p) && !keep.has(q)) return; piece.push([cm(p[0]), cm(p[1])]); if (keep.has(q) || q === r.pts.length - 1) { const sh = rdpLine(piece, SHAPE_TOL); out.push(...(out.length ? sh.slice(1) : sh)); piece = [piece[piece.length - 1]]; } });
  if (piece.length > 1) { const sh = rdpLine(piece, SHAPE_TOL); out.push(...sh.slice(1)); }
  return out;
}
// a tube's line f: at its end nearer (x, z), the portal (that end) and the way into the tube (ux, uz)
function portalOfLine(f, x, z) { const n = f.length / 2, a = Math.hypot(f[0] - x, f[1] - z) <= Math.hypot(f[n * 2 - 2] - x, f[n * 2 - 1] - z), [i, j] = a ? [0, 1] : [n - 1, n - 2];
  const ax = f[i * 2], az = f[i * 2 + 1], dx = f[j * 2] - ax, dz = f[j * 2 + 1] - az, l = Math.hypot(dx, dz) || 1; return [ax, az, dx / l, dz / l]; }
// (x, z) in the frame of a tube's nearer end: along into it, across
function endFrame(f, x, z) { const [ax, az, ux, uz] = portalOfLine(f, x, z); return [(x - ax) * ux + (z - az) * uz, (z - az) * ux - (x - ax) * uz]; }

// rings with a vertex wherever they cross a chunk line (x or z a multiple of S cm), at a crossing worked out the
// same way whichever chunk asks: neighbours clip the same points
function splitAtGrid(paths, S) {
  const out = [];
  for (const p of paths) { const q = [];
    for (let k = 0; k < p.length; k++) { const [ax, az] = p[k], [bx, bz] = p[(k + 1) % p.length]; q.push([ax, az]);
      const [lx, lz, hx, hz] = ax < bx || (ax === bx && az < bz) ? [ax, az, bx, bz] : [bx, bz, ax, az], cuts = [];
      for (let X = Math.ceil(Math.min(ax, bx) / S) * S; X < Math.max(ax, bx); X += S) if (X > Math.min(ax, bx)) cuts.push([X, Math.round(lz + (hz - lz) * (X - lx) / (hx - lx))]);
      for (let Z = Math.ceil(Math.min(az, bz) / S) * S; Z < Math.max(az, bz); Z += S) if (Z > Math.min(az, bz)) cuts.push([Math.round(lx + (hx - lx) * (Z - lz) / (hz - lz)), Z]);
      cuts.sort((u, v) => Math.hypot(u[0] - ax, u[1] - az) - Math.hypot(v[0] - ax, v[1] - az)); for (const [x, z] of cuts) q.push([x, z]); }
    out.push(q); }
  return out;
}
// even-odd point-in-region over a set of rings (centimetres), rows of edges for speed
function regionIndex(paths) {
  const RW = 200, rows = new Map();
  for (const p of paths) for (let k = 0; k < p.length; k++) { const [ax, az] = p[k], [bx, bz] = p[(k + 1) % p.length]; if (az === bz) continue; const e = [ax, az, bx, bz]; for (let r = Math.floor(Math.min(az, bz) / RW); r <= Math.floor(Math.max(az, bz) / RW); r++) (rows.get(r) || rows.set(r, []).get(r)).push(e); }
  return { inside(x, z) { let c = false; for (const [ax, az, bx, bz] of rows.get(Math.floor(z / RW)) || []) if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) c = !c; return c; } };
}
// segments (point index pairs) near a point: clear(X, Z, d) = none within d (cm)
function segIndex(P, E) {
  const C = 400, g = new Map();
  for (const [a, b] of E) { const [ax, az] = P[a], [bx, bz] = P[b]; for (let i = Math.floor(Math.min(ax, bx) / C); i <= Math.floor(Math.max(ax, bx) / C); i++) for (let j = Math.floor(Math.min(az, bz) / C); j <= Math.floor(Math.max(az, bz) / C); j++) { const k = i * 1e6 + j; (g.get(k) || g.set(k, []).get(k)).push([ax, az, bx, bz]); } }
  return { clear(X, Z, d) { for (let i = Math.floor((X - d) / C); i <= Math.floor((X + d) / C); i++) for (let j = Math.floor((Z - d) / C); j <= Math.floor((Z + d) / C); j++) for (const [ax, az, bx, bz] of g.get(i * 1e6 + j) || []) { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((X - ax) * dx + (Z - az) * dz) / L2)); if (Math.hypot(X - ax - dx * t, Z - az - dz * t) < d) return false; } return true; } };
}
// points near a point or lying on a segment (cm)
function pointIndex(P) {
  const C = 400, g = new Map(); P.forEach(([x, z], i) => { const k = Math.floor(x / C) * 1e6 + Math.floor(z / C); (g.get(k) || g.set(k, []).get(k)).push(i); });
  const near = (x0, z0, x1, z1) => { const out = []; for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) out.push(...(g.get(i * 1e6 + j) || [])); return out; };
  return {
    clear(X, Z, d) { for (const i of near(X - d, Z - d, X + d, Z + d)) if (Math.hypot(P[i][0] - X, P[i][1] - Z) < d) return false; return true; },
    onSegment(a, b, tol) { const [ax, az] = P[a], [bx, bz] = P[b], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; if (!L2) return []; const on = [];
      for (const i of near(Math.min(ax, bx) - tol, Math.min(az, bz) - tol, Math.max(ax, bx) + tol, Math.max(az, bz) + tol)) { if (i === a || i === b) continue; const t = ((P[i][0] - ax) * dx + (P[i][1] - az) * dz) / L2; if (t <= 0 || t >= 1) continue; if (Math.hypot(P[i][0] - ax - dx * t, P[i][1] - az - dz * t) <= tol) on.push([t, i]); }
      return on.sort((u, v) => u[0] - v[0]).map((u) => u[1]); },
  };
}
// edges that cross (properly, away from their ends): a point added at each crossing (rounded to the centimetre);
// returns how many (the caller splits the edges at the points now lying on them)
function crossings(P, E, add) {
  const C = 400, g = new Map(); E.forEach(([a, b], e) => { const [ax, az] = P[a], [bx, bz] = P[b]; for (let i = Math.floor(Math.min(ax, bx) / C); i <= Math.floor(Math.max(ax, bx) / C); i++) for (let j = Math.floor(Math.min(az, bz) / C); j <= Math.floor(Math.max(az, bz) / C); j++) { const k = i * 1e6 + j; (g.get(k) || g.set(k, []).get(k)).push(e); } });
  const seen = new Set(), o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); let n = 0;
  for (const list of g.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const e = list[i], f = list[j], k = e < f ? e * 1e7 + f : f * 1e7 + e; if (seen.has(k)) continue; seen.add(k);
    const [a, b] = E[e], [c, d] = E[f]; if (a === c || a === d || b === c || b === d) continue;
    const A = P[a], B = P[b], Cp = P[c], D = P[d]; if (o(A, B, Cp) * o(A, B, D) >= 0 || o(Cp, D, A) * o(Cp, D, B) >= 0) continue;
    const den = (B[0] - A[0]) * (D[1] - Cp[1]) - (B[1] - A[1]) * (D[0] - Cp[0]), t = ((Cp[0] - A[0]) * (D[1] - Cp[1]) - (Cp[1] - A[1]) * (D[0] - Cp[0])) / den;
    add(Math.round(A[0] + (B[0] - A[0]) * t), Math.round(A[1] + (B[1] - A[1]) * t)); n++;
  }
  return n;
}
// Clipper (rings of [x, z] integer centimetres in, and out)
const toC = (rings) => rings.map((r) => r.map(([X, Z]) => ({ X, Y: Z }))), fromC = (P) => P.map((r) => r.map((p) => [p.X, p.Y]));
function bool(type, a, b) { const c = new CL.Clipper(); c.AddPaths(toC(a), CL.PolyType.ptSubject, true); if (b?.length) c.AddPaths(toC(b), CL.PolyType.ptClip, true); const s = new CL.Paths(); c.Execute(type, s, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero); return fromC(s); }
function ringArea(r) { let a = 0; for (let i = 0; i < r.length; i++) { const [x0, z0] = r[i], [x1, z1] = r[(i + 1) % r.length]; a += x0 * z1 - x1 * z0; } return a / 2; }
// a closed ring simplified (Ramer-Douglas-Peucker, eps in its units), split at its two furthest-apart corners
function rdpRing(r, eps) {
  if (r.length < 5) return r;
  let far = 0, fd = -1; for (let i = 1; i < r.length; i++) { const d = (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(r.length); keep[0] = keep[far] = 1;
  const go = (a, b) => { const n = b - a; if (n < 2) return; const [ax, az] = r[a % r.length], [bx, bz] = r[b % r.length], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1; let m = -1, md = eps;
    for (let i = a + 1; i < b; i++) { const [x, z] = r[i % r.length], d = Math.abs(dx * (z - az) - dz * (x - ax)) / L; if (d > md) { md = d; m = i; } } if (m >= 0) { keep[m % r.length] = 1; go(a, m); go(m, b); } };
  go(0, far); go(far, r.length);
  return r.filter((_, i) => keep[i]);
}
// distance (cm) from a point to the nearest edge of a set of rings, capped at max
function distIndex(rings) {
  const C = 400, g = new Map();
  for (const r of rings) for (let k = 0; k < r.length; k++) { const [ax, az] = r[k], [bx, bz] = r[(k + 1) % r.length]; for (let i = Math.floor(Math.min(ax, bx) / C); i <= Math.floor(Math.max(ax, bx) / C); i++) for (let j = Math.floor(Math.min(az, bz) / C); j <= Math.floor(Math.max(az, bz) / C); j++) { const q = i * 1e6 + j; (g.get(q) || g.set(q, []).get(q)).push([ax, az, bx, bz]); } }
  return { dist(X, Z, max) { let best = max; for (let i = Math.floor((X - max) / C); i <= Math.floor((X + max) / C); i++) for (let j = Math.floor((Z - max) / C); j <= Math.floor((Z + max) / C); j++) for (const [ax, az, bx, bz] of g.get(i * 1e6 + j) || []) { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((X - ax) * dx + (Z - az) * dz) / L2)), d = Math.hypot(X - ax - dx * t, Z - az - dz * t); if (d < best) best = d; } return best; } };
}
// an open line simplified (Ramer-Douglas-Peucker, eps in its units), its ends kept
function rdpLine(p, eps) {
  if (p.length < 3) return p; const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
  const go = (a, b) => { const [ax, az] = p[a], [bx, bz] = p[b], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1; let m = -1, md = eps; for (let i = a + 1; i < b; i++) { const d = Math.abs(dx * (p[i][1] - az) - dz * (p[i][0] - ax)) / L; if (d > md) { md = d; m = i; } } if (m >= 0) { keep[m] = 1; go(a, m); go(m, b); } };
  go(0, p.length - 1); return p.filter((_, i) => keep[i]);
}
// a country place's built-up stretches (PAVE_VILLAGE): built(P, i, e) -> per segment of P[i..e], whether it's built up
function builtUp(w) {
  const C = 50, grid = new Map();
  for (const b of w.real.osm?.buildings || []) { const r = b[b.length - 1]; if (!r?.length) continue; let x = 0, z = 0; const n = r.length / 2; for (let q = 0; q < r.length; q += 2) { x += r[q]; z += r[q + 1]; } x /= n; z /= n; const k = Math.floor(x / C) * 100003 + Math.floor(z / C); (grid.get(k) || grid.set(k, []).get(k)).push(x, z); }
  const count = (a, b) => { let c = 0; const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9;
    for (let i = Math.floor((Math.min(a.x, b.x) - BUILT_D) / C); i <= Math.floor((Math.max(a.x, b.x) + BUILT_D) / C); i++) for (let j = Math.floor((Math.min(a.z, b.z) - BUILT_D) / C); j <= Math.floor((Math.max(a.z, b.z) + BUILT_D) / C); j++) { const L = grid.get(i * 100003 + j); if (!L) continue;
      for (let q = 0; q < L.length; q += 2) { const t = Math.max(0, Math.min(1, ((L[q] - a.x) * dx + (L[q + 1] - a.z) * dz) / L2)); if (Math.hypot(L[q] - a.x - dx * t, L[q + 1] - a.z - dz * t) <= BUILT_D) c++; } } return c; };
  return (P, i, e) => {
    const n = e - i, cnt = [], len = [], mid = []; let s = 0;
    for (let k = 0; k < n; k++) { const a = P[i + k], b = P[i + k + 1], l = Math.hypot(b.x - a.x, b.z - a.z); cnt.push(count(a, b)); len.push(l); mid.push(s + l / 2); s += l; }
    const f = cnt.map((_, k) => { let c = 0, l = 0; for (let q = 0; q < n; q++) if (Math.abs(mid[q] - mid[k]) <= BUILT_WIN / 2 || q === k) { c += cnt[q]; l += len[q]; } return (c * 100) / Math.max(l, 1) >= BUILT_N; });
    for (const want of [true, false]) { for (let k = 0; k < n;) { let e2 = k, l = 0; while (e2 < n && f[e2] === f[k]) l += len[e2++]; if (f[k] === want && l < BUILT_MIN && (want || (k > 0 && e2 < n))) for (let q = k; q < e2; q++) f[q] = !want; k = e2; } }
    return f;
  };
}

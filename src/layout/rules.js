// The road layout's height rules (#294): every height of a chunk's surface comes from these, given its solved network
// (the roads' stations with their heights; the junctions' planes) and the natural ground. The bake and the game run
// the same code on the same (stored, quantized) data, so nothing but the outlines and the network is stored.
//   base(x, z, k)  the road surface under a point of a paved region of kind k (format.js KIND), before the kerb
//   drawn(x, z, k) what's drawn there: base, plus the kerb's 15 cm on a pavement
//   ground(x, z)   the ground off the paved regions: a city's lots at their pavements' top (blended between the two
//                  nearest streets, out to CITY_REACH), else the banks: from each road's outer edge a set slope to the
//                  natural ground (FILL, CUT; steeper on a steep hillside)
//   road(x, z)     the nearest street's coordinates for the markings: { id, u, v, hw, lanes, oneway, dj }
// A railway (kind 'rail', a way off the street network) is a bed of ballast (KIND.ballast) level across at its own height,
// with banks as a road's; where it crosses a road on the ground (a level crossing, junctions[].lx) both lie on the
// crossing's plane, so neither steps where the other's surface begins.
import { KIND } from './format.js';

// (two streets whose footprints (carriageway and pavement or verge) meet or overlap, away from a junction, at heights more
// than SEP apart there are never one surface: each point the one it's deepest in, a step on the line where the two are
// equally deep (seams: outline.js cuts a SEAM_W strip on it, each side's points its own street's, the strip the step's
// face, #358). Less than SEP apart: blended as before
export const PORTAL_CLEAR = 15, LOT_AGREE = 0.5, LOT_SLOPE = 0.5, LOT_REACH = 20, LOT_MIN = 2; // (#603 step 3b, measured roads: rules.js hwLot)
export const EDGE_CE = 0.05, PAVE_SLOPE = 0.15, PAVE_P = 8, KERB_NEAR = 0.05; // (#603 step 3b, measured roads, blendedIn: a footprint's edge tolerance; the steepest pavement or median between two roads' carriageways (1:2) sloped, not stepped (steeper: a seam's step); the pavement's blend between them (inverse distance to this power, from KERB_NEAR m))
export const SEP = 0.3, SEAM_W = 0.1, SEAM_STEP = 1, SEAM_COS = 0.87, RAIL_KEEP = 8; // (SEAM_COS: only ways along each other (within ~30 deg): one crossing another at another height wants a bridge, not a step)
export const LOT_PAIR = 40, KERB = 0.15, KERB_W = 0.1, PAVE_RAMP = 2, BANK_MAX = 40, CITY_REACH = 36, JBLEND = 6, SBLEND = 3;
// the banks (country roads): from a road's outer edge a fill falls at FILL (1:1.5) and a cutting rises at CUT (1:1) to the
// natural ground; where the hillside itself is steeper (the valley walls' switchbacks), BANK_STEEP x its slope (a rock
// cut), at most BANK_TOP; a bank that hasn't met the ground within BANK_MAX m stops there (a retaining wall's place)
export const FILL = 0.67, CUT = 1, BANK_STEEP = 1.25, BANK_TOP = 3;
// a road coming out of a tunnel, within APPROACH_WALL m of its portal: its cutting no bank but a wall at its edge (walls.js),
// flush with the portal's, the hillside straight down to it (#358)
export const APPROACH_WALL = 60, WALL_FULL = 7.5; /* (an approach's wall as tall as its cutting, up to just under walls.js WALL_TALL; a headwall's top up to it too, so their tops meet) */
export const portalTopAt = (p, v) => (p.tA == null ? p.top : p.tA + (p.tB - p.tA) * Math.max(0, Math.min(1, (v + p.W) / (2 * p.W)))); /* (a headwall's top at v along it, rules.js portalsOf: sloped end to end) */
export const portalDist = (r, x, z) => Math.min(r.cutA === 'tube' ? Math.hypot(x - r.pts[0], z - r.pts[1]) : Infinity, r.cutB === 'tube' ? Math.hypot(x - r.pts[r.pts.length - 2], z - r.pts[r.pts.length - 1]) : Infinity);
export const nearPortal = (r, x, z) => portalDist(r, x, z) < APPROACH_WALL;
// (twin approaches: two roads out of tunnels within TWIN_MEDIAN m of a point near their portals: the ground between them a low
// median, blended between their heights, not a ridge of the hillside left between their two walls, #358)
export const TWIN_MEDIAN = 14, FILL_NEAR = 8, WING_SLOPE = 1; // (FILL_NEAR: m behind a headwall its fill is at its top, across its width, then falls off at FILL_SLOPE)
// the shore (a coastal road, the world's water level wl): a bank never fills into the water (the sea bed under it stays as
// it is) nor cuts dry ground below it; on dry ground a fill rises at most SHORE_K x the ground's height above the water,
// so it meets the shore at the waterline instead of stepping down into the lagoon
export const SHORE_K = 4;
// the verge (a road with no pavement): a strip of gravel along its edge, no kerb; none along the ways off the street network
export const vergeW = (r) => (r.minor || r.pave ? 0 : r.kind === 'highway' ? 1.5 : r.kind === 'main' ? 1 : 0.6);
// whether a street's carriageway is painted (lane and centre lines): a city's, a main road, or one wide enough for two
// lanes (5.5 m); its junctions' zebras: a city's streets and a village's (with a pavement)
export const painted = (r, city) => !r.minor && (city || r.kind === 'highway' || r.kind === 'main' || r.hw >= 2.75);
export const zebra = (r, city) => !r.minor && (city || r.pave > 0);
export const isRail = (r) => r.kind === 'rail';
const SC = 10, PAD = 54, PAD_N = 20; // (grid cell, m; how far from a road its segments are found: the bake stores every road within more than this of a chunk, bake.js NET_PAD, so two chunks work out their shared edge alike)

// bridges and tunnels (roads.js draws their decks and tubes at their own profile, as today): a deck is DECK_SIDE m wider than
// its road each side and DECK_DEPTH deep; a tube's walls TUBE_SIDE m out, its crown TUBE_H up; a portal's headwall
// PORTAL_W m wider than the tube each side, PORTAL_TOP up, PORTAL_T thick (centred on the portal)
export const PORTAL_BEHIND = 8; // (m into the hill behind a portal no railway's bed reaches: a tunnel's other tracks stop at its mouth)
export const DECK_SIDE = 1, DECK_DEPTH = 1.4, TUBE_SIDE = 1.2, TUBE_H = 5.6, PORTAL_W = 1, PORTAL_TOP = 11.6, PORTAL_T = 0.7; // (PORTAL_W 1: the headwall to its corners, the lines HW_SIDE out from the tube's walls, tubes.js headwalls, #358; PORTAL_TOP: without the ground)
// with the layout on, a portal's headwall's wings reach PORTAL_FOOT m under the road (a retaining wall where the ground beside
// the portal lies far under it) and a sill SILL m deep closes the floor's edge across the mouth (roads.js); a surface
// within FLUSH m of the floor behind the mouth meets the tube's floor (no gap: a twin carriageway at grade beside it)
export const PORTAL_FOOT = 12, SILL = 2, FLUSH = 0.3, TOP_OVER = 0.5;
// a fill over a tube where the ground leaves its roof bare (#358: behind a headwall, a dip over a shallow tunnel): to FILL_OVER over the
// crown, never more than FILL_MAX over the natural ground (a deeper dip is a fault the cover check finds), sloping down FILL_SLOPE
// (across : down) past the tube's side, not in the water
export const FILL_OVER = 0.5, FILL_MAX = 4, FILL_MAX_DATA = 8, FILL_SLOPE = 1.5;
export const HOLD = 10, SLAB_MAX = 0.3, STACK_D = 1, DECK_CUT = 10, DECK_DRY = 0.3; const UNDER = 0.1, OVER = 0.3; // (the ground kept this far under a deck's underside, over a tube's crown)
// a tunnel's portals, from the roads stopping at a tube (ends 2, 8): where (the road's end), which way into the hill (dx,
// dz: the road's last segment's, and the tube's first's if it's stored: roads.js frames the headwall by both), the road's
// height there (the tube's floor), the tube's half width (hwT) and the headwall's (W)
export function portalsOf(runs, g = null) {
  const out = [], tubes = runs.filter((r) => r.off === 'tube'), P = (r, i) => [r.shape[i * 2], r.shape[i * 2 + 1]], ns = (r) => r.shape.length / 2;
  for (const r of runs) for (const end of ['A', 'B']) { if (r['cut' + end] !== 'tube' || ns(r) < 2) continue;
    const [x, z] = end === 'A' ? P(r, 0) : P(r, ns(r) - 1), [px, pz] = end === 'A' ? P(r, 1) : P(r, ns(r) - 2); let nx = px, nz = pz, thw = r.hw;
    for (const t of tubes) { if (ns(t) < 2) continue; const [ax, az] = P(t, 0), [bx, bz] = P(t, ns(t) - 1); if (Math.hypot(ax - x, az - z) < 0.02) { [nx, nz] = P(t, 1); nx = 2 * x - nx; nz = 2 * z - nz; thw = Math.max(thw, t.hw); break; } if (Math.hypot(bx - x, bz - z) < 0.02) { [nx, nz] = P(t, ns(t) - 2); nx = 2 * x - nx; nz = 2 * z - nz; thw = Math.max(thw, t.hw); break; } } // (thw: the tube's half width: a double-track tunnel's, wider than its track's bed, bake.js mergeBores)
    let dx = (x - px) + (x - nx), dz = (z - pz) + (z - nz); if (Math.hypot(dx, dz) < 1e-6) { dx = x - px; dz = z - pz; } const l = Math.hypot(dx, dz) || 1, hwT = thw + TUBE_SIDE;
    const phi = (end === 'A' ? r.skA : r.skB) || 0, ux = dx / l, uz = dz / l; /* (the headwall's angle, tubes.js headwalls: its line along h, turned phi from square to the road towards the hill on the +v side) */
    out.push({ x, z, dx: ux, dz: uz, hx: -uz * Math.cos(phi) + ux * Math.sin(phi), hz: ux * Math.cos(phi) + uz * Math.sin(phi), phi, y: end === 'A' ? r.h[0] : r.h[r.h.length - 1], hw: r.hw, hwT, W: hwT + PORTAL_W, rail: r.kind === 'rail' }); }
  // (a railway's portal in another's mouth (several tracks into one tube: a switch at the portal, a yard's tracks, bake.js
  // mergeBores's other track): one portal, the widest (then by where it is, so every chunk keeps the same one); the other
  // track ends inside its mouth)
  // (a road's too: two roads ending at one tunnel's mouth (a way and its slip road at the node, bake.js), one portal, facing
  // along the tube; two a hair apart in direction put one's lip in the other's mouth, #358)
  for (const p of out) { if (p.rail) continue; for (const t of tubes) { if (ns(t) < 2) continue; const [ax, az] = P(t, 0), [bx, bz] = P(t, ns(t) - 1), at0 = Math.hypot(ax - p.x, az - p.z) < 0.05, at1 = !at0 && Math.hypot(bx - p.x, bz - p.z) < 0.05; if (!at0 && !at1) continue;
    const [qx, qz] = at0 ? P(t, 1) : P(t, ns(t) - 2), l = Math.hypot(qx - p.x, qz - p.z) || 1, ux = (qx - p.x) / l, uz = (qz - p.z) / l, phi = p.phi; Object.assign(p, { dx: ux, dz: uz, hx: -uz * Math.cos(phi) + ux * Math.sin(phi), hz: ux * Math.cos(phi) + uz * Math.sin(phi) }); break; } }
  const rails = out.filter((p) => p.rail).sort((a, b) => b.hwT - a.hwT || a.x - b.x || a.z - b.z), kept = [];
  { const roadP = out.filter((p) => !p.rail).sort((a, b) => b.hwT - a.hwT || a.x - b.x || a.z - b.z), keptR = []; for (const p of roadP) { if (keptR.some((k) => Math.hypot(k.x - p.x, k.z - p.z) < 0.5)) p.drop = true; else keptR.push(p); } }
  // (twin mouths on one line (tubes.js headwalls): their headwalls widened to meet between them, one wall across the face, #358)
  { const R = out.filter((p) => !p.drop); for (const p of R) for (const q of R) { if (q === p || q.rail !== p.rail || p.dx * q.dx + p.dz * q.dz < 0.95) continue; /* (a railway's twins too, #358) */ const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < p.W + q.W + 3) p.twin = { x: q.x, z: q.z, W: q.W }; } } /* (its ends stay on its approach walls' line: draw.js closes the gap to its twin with a panel of its own) */
  for (const p of rails) { if (kept.some((k) => { const [u, v] = portalUV(k, p.x, p.z); return u > -1 && u < PORTAL_T + 1 && Math.abs(v) <= k.W; })) p.drop = true; else kept.push(p); }
  // (each one's headwall's top: TOP_OVER over the natural ground just behind it (g, its highest across the headwall), no
  // lower than the crown and TOP_OVER, no higher than PORTAL_TOP: a shallow tunnel's portal (cut-and-cover under a valley
  // floor, Wilderswil's, #358) flush with the ground, not a 4 m box standing on it; a hillside's held by PORTAL_TOP as
  // before. Without g (no ground: a caller that only wants where the portals are), PORTAL_TOP. Then higher where another way
  // runs over or beside it above that (a switchback over a mountain tunnel's portal): up to that way's surface (its strip,
  // kerb and verge: stations every 0.5 m along it), and TOP_OVER more)
  const res = out.filter((p) => !p.drop);
  for (const p of res) { let top = PORTAL_TOP, tA = PORTAL_TOP, tB = PORTAL_TOP; const need = []; /* (tA, tB: its top at its -v and +v ends, need: [v, top] a way over it wants) */
    if (g) { const tEnd = (v) => { const [qx, qz] = portalXZ(p, PORTAL_T / 2 + 1, v), gs = g(qx, qz); return Math.max(TUBE_H + TOP_OVER, Math.min(WALL_FULL, gs === gs ? Math.ceil((gs - p.y) * 4) / 4 : 0)); }; tA = tEnd(-p.W); tB = tEnd(p.W); top = Math.max(tA, tB); }
    p.topG = top; /* (the headwall's top: the hillside at its ends, at least the crown and TOP_OVER, at most an approach wall's WALL_FULL, so their tops meet, #358) */
    for (const r of runs) { if (r.off || r.kind === 'rail') continue; const reach = r.hw + (r.pave || 0) + vergeW(r) + 0.5, n = r.h.length;
      for (let i = 0; i + 1 < n; i++) { const ax = r.pts[i * 2], az = r.pts[i * 2 + 1], bx = r.pts[i * 2 + 2], bz = r.pts[i * 2 + 3], [ua, va] = portalUV(p, ax, az), [ub, vb] = portalUV(p, bx, bz);
        if (Math.max(ua, ub) < -1 - reach || Math.min(ua, ub) > PORTAL_T + 1 + reach || Math.min(Math.abs(va), Math.abs(vb)) > p.W + reach + Math.hypot(bx - ax, bz - az)) continue;
        const k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5)); for (let q = 0; q <= k; q++) { const t = q / k, u = ua + (ub - ua) * t, v = va + (vb - va) * t; if (u < -1 - reach || u > PORTAL_T + 1 + reach || Math.abs(v) > p.W + reach) continue;
          const want = r.h[i] + (r.h[i + 1] - r.h[i]) * t + (r.pave ? KERB : 0) - p.y + TOP_OVER; top = Math.max(top, want); for (const dv of [-reach, 0, reach]) need.push([Math.max(-p.W, Math.min(p.W, v + dv)), want]); } } } /* (across its whole width: a sloped top under the edge nearer its low end) */
    /* (its top a straight line end to end, each end at the hillside there (the lintel on the contour, #358), raised where a way over it
       wants it higher: the least lift of the two ends that clears each, the line sloping with a way across it at a slant) */
    for (let it = 0; it < 4; it++) for (const [v, want] of need) { const f = (v + p.W) / (2 * p.W), at = tA + (tB - tA) * f, d = want - at; if (d <= 1e-3) continue; const k = d / ((1 - f) * (1 - f) + f * f); tA += k * (1 - f); tB += k * f; }
    for (const [v, want] of need) { const f = (v + p.W) / (2 * p.W), d = want - (tA + (tB - tA) * f); if (d > 0) { tA += d; tB += d; } }
    p.tA = tA; p.tB = tB; p.top = Math.max(tA, tB); }
  /* (twin portals' tops one: the taller, #358; a railway's as a road's) */ { const R = res; for (const p of R) for (const q of R) if (q !== p && q.rail === p.rail && p.dx * q.dx + p.dz * q.dz > 0.95 && Math.hypot(q.x - p.x, q.z - p.z) < p.W + q.W + 0.5) { const tp = Math.max(p.y + p.top, q.y + q.top); p.top = p.tA = p.tB = tp - p.y; q.top = q.tA = q.tB = tp - q.y; } } /* (their top edges at one height: floors can differ) */
  return res;
}
// (x, z) in a portal's frame: along (into the hill, from the portal) and across
// (u: along the road into the hill, from the headwall's line; v: along the headwall's line (h), from the road's centre. Square
// to the road (phi 0), h is (-dz, dx), as before #358)
export const portalUV = (p, x, z) => { const ex = x - p.x, ez = z - p.z, c = Math.cos(p.phi || 0), v = (ez * p.dx - ex * p.dz) / c, a = ex * p.dx + ez * p.dz; return [a - v * Math.sin(p.phi || 0), v]; };
export const portalXZ = (p, u, v) => [p.x + p.dx * u + (p.hx ?? -p.dz) * v, p.z + p.dz * u + (p.hz ?? p.dx) * v];

// net: { runs: [{ pts: Float64Array x,z,..., h: Float64Array, hw, pave, kind, minor, surf, lanes, oneway, off ('deck', 'tube': not the ground's), cutA, cutB ('deck', 'tube': it stops there) }], junctions: [{ x, z, r, y0, gx, gz }] }
// g(x, z): the natural ground; city: a city's lots; wl: the world's water level (the shore rule; none: -Infinity)
// where a street's carriageway stays over a railway's bed it overlaps (outline.js; elsewhere the bed is over it): a level
// crossing's circle (junctions[].lx), and the last HOLD m of a street before it stops at a deck or a tube (a bridge over the
// railway that OpenStreetMap maps shorter than the real one: its approach is up at the deck, not on the bed). -> { lx: the
// crossings, ends: the ends' boxes { x, z, dx, dz (facing out), w (half width) }, has(x, z) }
// a deck's ends (#358 pin 6): where a road stops at a deck, the box its deck's first DECK_END m cover (the slab's width, no
// further than the deck runs). No other road within DECK_END_DY of the deck's end height has a surface in it (outline.js
// strips, makeRules region): a neighbour's round end past a short approach, or an at-grade twin beside the deck, reached onto
// the deck at its height and fought its tarmac. A road well under the deck (crossing under it) keeps its surface.
// -> Map(road -> the ends { x, z, ux, uz (into the deck), y, W, D } that cut it)
export const DECK_END = 6, DECK_END_DY = 1.5;
const runHAt = (r, x, z) => { let bd = Infinity, h = r.h[0]; for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < bd) { bd = d; h = r.h[s] + (r.h[s + 1] - r.h[s]) * t; } } return h; };
export const inDeckEnd = (e, x, z) => { const a = (x - e.x) * e.ux + (z - e.z) * e.uz, v = (z - e.z) * e.ux - (x - e.x) * e.uz; return a > 0 && a < e.D && Math.abs(v) < e.W; };
const nearBox = (e, x, z) => { const a = (x - e.x) * e.ux + (z - e.z) * e.uz, v = (z - e.z) * e.ux - (x - e.x) * e.uz; return a > -0.5 && a < e.D + 0.5 && Math.abs(v) < e.W + 0.5; };
export function deckEndCuts(runs) {
  const decks = runs.filter((t) => t.off === 'deck' && t.pts.length >= 4), at = (t, x, z) => { const m = t.pts.length; return (Math.abs(t.pts[0] - x) < 0.02 && Math.abs(t.pts[1] - z) < 0.02) || (Math.abs(t.pts[m - 2] - x) < 0.02 && Math.abs(t.pts[m - 1] - z) < 0.02); };
  const len = (t) => { let l = 0; for (let i = 2; i < t.pts.length; i += 2) l += Math.hypot(t.pts[i] - t.pts[i - 2], t.pts[i + 1] - t.pts[i - 1]); return l; }, ends = [], out = new Map();
  for (const r of runs) { if (r.off || isRail(r)) continue; const n = r.h.length; if (n < 2) continue;
    for (const [c, i, j] of [[r.cutA, 0, 1], [r.cutB, n - 1, n - 2]]) { if (c !== 'deck') continue; const x = r.pts[i * 2], z = r.pts[i * 2 + 1], dx = x - r.pts[j * 2], dz = z - r.pts[j * 2 + 1], l = Math.hypot(dx, dz) || 1, dk = decks.find((t) => at(t, x, z));
      ends.push({ r, x, z, ux: dx / l, uz: dz / l, y: r.h[i], W: (dk ? dk.hw : r.hw) + DECK_SIDE, D: Math.min(DECK_END, dk ? len(dk) : DECK_END) }); } }
  if (!ends.length) return out;
  for (const r of runs) { if (r.off || isRail(r) || r.h.length < 2) continue; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (let i = 0; i < r.pts.length; i += 2) { x0 = Math.min(x0, r.pts[i]); x1 = Math.max(x1, r.pts[i]); z0 = Math.min(z0, r.pts[i + 1]); z1 = Math.max(z1, r.pts[i + 1]); }
    const reach = r.hw + (r.pave || vergeW(r)) + 1; for (const e of ends) { if (e.r === r) continue; const R = reach + e.D + e.W; if (e.x < x0 - R || e.x > x1 + R || e.z < z0 - R || e.z > z1 + R) continue; if (Math.abs(runHAt(r, e.x, e.z) - e.y) >= DECK_END_DY) continue; if (ends.some((f) => f.r === r && nearBox(e, f.x, f.z))) continue; /* (nor a road stopping at a deck there itself: decks meeting at a junction, roads sharing a deck's end point) */ (out.get(r) || out.set(r, []).get(r)).push(e); } }
  return out; }
export function streetOverBed(net) {
  const lx = net.junctions.filter((J) => J.lx), ends = [];
  for (const r of net.runs) { if (r.off || r.minor) continue; const n = r.h.length; if (n < 2) continue; for (const [c, i, j] of [[r.cutA, 0, 1], [r.cutB, n - 1, n - 2]]) if (c) { const dx = r.pts[i * 2] - r.pts[j * 2], dz = r.pts[i * 2 + 1] - r.pts[j * 2 + 1], l = Math.hypot(dx, dz) || 1; ends.push({ x: r.pts[i * 2], z: r.pts[i * 2 + 1], dx: dx / l, dz: dz / l, w: r.hw + 1 }); } }
  // (and a street's segment beside a railway's bed at another height (STACK_D m or more apart where they're nearest: a raised
  // line's embankment by a street, OpenStreetMap's lines closer than the two really are): the street there is the street's)
  const segs = [], rails = []; for (const r of net.runs) { if (r.off) continue; const isR = r.kind === 'rail'; if (!isR && r.minor) continue; for (let s = 0; s + 1 < r.h.length; s++) (isR ? rails : segs).push([r.pts[s * 2], r.pts[s * 2 + 1], r.pts[s * 2 + 2], r.pts[s * 2 + 3], r.h[s], r.h[s + 1], r.hw]); }
  const near = (ax, az, bx, bz, px, pz) => { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)); return [Math.hypot(px - ax - dx * t, pz - az - dz * t), t]; };
  const stack = rails.length ? segs.filter(([ax, az, bx, bz, ha, hb, hw]) => rails.some(([cx, cz, dx, dz, hc, hd, rw]) => { if (Math.max(ax, bx) + hw + rw < Math.min(cx, dx) || Math.min(ax, bx) - hw - rw > Math.max(cx, dx) || Math.max(az, bz) + hw + rw < Math.min(cz, dz) || Math.min(az, bz) - hw - rw > Math.max(cz, dz)) return false;
    for (const [px, pz, ph, A] of [[ax, az, ha, 0], [bx, bz, hb, 0], [cx, cz, hc, 1], [dx, dz, hd, 1]]) { const [d, t] = A ? near(ax, az, bx, bz, px, pz) : near(cx, cz, dx, dz, px, pz); if (d >= hw + rw) continue; const other = A ? ha + (hb - ha) * t : hc + (hd - hc) * t; if (Math.abs(other - ph) >= STACK_D) return true; } return false; })) : [];
  return { lx, ends, stack, has: (x, z) => lx.some((J) => Math.hypot(x - J.x, z - J.z) < J.r) || ends.some((c) => { const u = (c.x - x) * c.dx + (c.z - z) * c.dz; return u > -0.01 && u < HOLD && Math.abs((z - c.z) * c.dx - (x - c.x) * c.dz) < c.w; }) || stack.some(([ax, az, bx, bz, , , hw]) => near(ax, az, bx, bz, x, z)[0] < hw) };
}
// box (optional): [x0, z0, x1, z1], the only place the rules are asked about (mesh.js: the chunk, and a margin): the
// segments' cells outside it aren't listed (the same answers inside it)
export function makeRules(net, g, city, wl = -Infinity, box = null) {
  const bi0 = box ? Math.floor(box[0] / SC) : -Infinity, bj0 = box ? Math.floor(box[1] / SC) : -Infinity, bi1 = box ? Math.floor(box[2] / SC) : Infinity, bj1 = box ? Math.floor(box[3] / SC) : Infinity;
  const runs = net.runs, JN = net.junctions, sob = streetOverBed(net), deckCut = deckEndCuts(net.runs);
  const FM = net.warp ? FILL_MAX_DATA : FILL_MAX; /* (the measured roads' (#603 step 4): their mapped mouths are where they're mapped, on a ground smoothed over metres (its headwalls' cliffs slopes): the fill behind one makes the hillside up, tubes.js DATA_ZONE) */
  const warp = !!net.warp; /* (a place's measured roads (#603 step 3, format.js wj): a junction is no plane but the arms' own surfaces blended (blended: each
     arm level across its own carriageway, the roads covering a point weighed by how deep in each it is), so no arm tilts to
     fit a plane across arms of different grades (#599 C4, the weird banks). A level crossing keeps its plane, as does a junction
     at a deck or a tube (J.plane, bake.js keep: step 4's)) */
  for (const r of runs) { const n = r.h.length; r.s = new Float64Array(n); r.s[0] = r.s0 || 0; /* (its length along its chain of ways at its first station, format.js su) */ for (let i = 1; i < n; i++) r.s[i] = r.s[i - 1] + Math.hypot(r.pts[i * 2] - r.pts[i * 2 - 2], r.pts[i * 2 + 1] - r.pts[i * 2 - 1]); }
  const segIdx = new Map(), segNear = new Map(), key = (i, j) => i * 100003 + j, offIdx = new Map(), portals = portalsOf(runs, g);
  runs.forEach((r, ri) => { if (r.off) return; for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3];
    const ni0 = Math.floor((Math.min(ax, bx) - PAD_N) / SC), ni1 = Math.floor((Math.max(ax, bx) + PAD_N) / SC), nj0 = Math.floor((Math.min(az, bz) - PAD_N) / SC), nj1 = Math.floor((Math.max(az, bz) + PAD_N) / SC);
    for (let i = Math.max(bi0, Math.floor((Math.min(ax, bx) - PAD) / SC)); i <= Math.min(bi1, Math.floor((Math.max(ax, bx) + PAD) / SC)); i++) for (let j = Math.max(bj0, Math.floor((Math.min(az, bz) - PAD) / SC)); j <= Math.min(bj1, Math.floor((Math.max(az, bz) + PAD) / SC)); j++) { const k = key(i, j); let a = segIdx.get(k); if (!a) segIdx.set(k, (a = [])); a.push(ri, s);
      if (i >= ni0 && i <= ni1 && j >= nj0 && j <= nj1) { let b = segNear.get(k); if (!b) segNear.set(k, (b = [])); b.push(ri, s); } } } });
  // (segNear: the segments within PAD_N of a cell, in segIdx's order; a segment left out is more than PAD_N away, more than
  // NEAR_D past its tarmac's edge: an answer nearer than that from segNear alone is segIdx's, exactly)
  const NEAR_D = PAD_N - runs.reduce((m, r) => (r.off ? m : Math.max(m, r.hw)), 0);
  runs.forEach((r, ri) => { if (!r.off || r.off === 'rails') return; const wd = r.hw + (r.off === 'deck' ? DECK_SIDE + DECK_CUT : TUBE_SIDE + 0.5 + FM * FILL_SLOPE); for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3];
    for (let i = Math.floor((Math.min(ax, bx) - wd) / SC); i <= Math.floor((Math.max(ax, bx) + wd) / SC); i++) for (let j = Math.floor((Math.min(az, bz) - wd) / SC); j <= Math.floor((Math.max(az, bz) + wd) / SC); j++) { const k = key(i, j); (offIdx.get(k) || offIdx.set(k, []).get(k)).push(ri, s); } } });
  // (a road's raw projection t on its segment s past an end where it stops at a deck or tube: past it, it isn't there)
  const pastCut = (r, s, t, kind) => (t < 0 && s === 0 && r.cutA && (!kind || r.cutA === kind)) || (t > 1 && s === r.h.length - 2 && r.cutB && (!kind || r.cutB === kind));
  // the ground under a deck kept under its underside, over a tube over its crown but never more than SLAB_MAX over the natural
  // ground (within their widths, between their ends)
  const offClamp = (x, z, y) => { const L = offIdx.get(key(Math.floor(x / SC), Math.floor(z / SC))); if (!L) return y;
    for (let q = 0; q < L.length; q += 2) { const r = runs[L[q]], s = L[q + 1], ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t0 = ((x - ax) * dx + (z - az) * dz) / L2;
      if ((t0 < 0 && s === 0) || (t0 > 1 && s === r.h.length - 2)) continue; const t = Math.max(0, Math.min(1, t0)), d = Math.hypot(x - ax - dx * t, z - az - dz * t), hy = r.h[s] + (r.h[s + 1] - r.h[s]) * t;
      if (r.off === 'deck') { const e = d - r.hw - DECK_SIDE - 0.05; if (e <= 0) y = Math.min(y, hy - DECK_DEPTH - UNDER); else if (e <= DECK_CUT) y = Math.min(y, Math.max(hy - DECK_DEPTH - UNDER + CUT * e, Math.min(y, wl + DECK_DRY))); } /* (the cutting beside it never under the water where the ground was dry: a lake showed through by a shore bridge, #358 -3,5) */ /* (and beside it a cutting: at its edge under its underside, rising at CUT, out to DECK_CUT m; a hillside stood above a bridge's edge, #358 d9) */ else { const e = d - r.hw - TUBE_SIDE - 0.5, gn = g(x, z); if (gn < wl) { if (e <= 0) y = Math.max(y, Math.min(hy + TUBE_H + OVER, gn + SLAB_MAX)); } else if (e <= FM * FILL_SLOPE) y = Math.max(y, Math.min(hy + TUBE_H + FILL_OVER, gn + FM) - Math.max(0, e) / FILL_SLOPE); } } /* (under the water: held over its crown within SLAB_MAX, as before) */ // (a tube: its road dives under the ground, tubes.js; the ground over it held over its crown only within SLAB_MAX of the natural ground: by a portal, where the ground dips)
    return y; };
  // a portal's opening: its lip (behind the portal, the headwall's back half, across the headwall: no surface); and the ground
  // there kept within the headwall (its rim hidden in it)
  const portalFor = (r, x, z) => { let best = null, bd = Infinity; for (const B of [false, true]) { if (r[B ? 'cutB' : 'cutA'] !== 'tube') continue; const n = r.pts.length, ex = B ? r.pts[n - 2] : r.pts[0], ez = B ? r.pts[n - 1] : r.pts[1], d = Math.hypot(x - ex, z - ez); if (d >= bd) continue; const p = portals.find((q) => q.rail === isRail(r) && Math.hypot(q.x - ex, q.z - ez) < 0.6); if (p) { best = p; bd = d; } } return best; }; /* (a road's own portal by x, z: the one at its nearer tube end) */
  const inLip = (x, z) => portals.some((p) => { const [u, v] = portalUV(p, x, z); return u >= -0.005 && u <= PORTAL_T / 2 + 0.005 && Math.abs(v) <= p.W + 0.005; });
  const portalClamp = (x, z, y) => { for (const p of portals) { const [u, v] = portalUV(p, x, z); if (u >= -0.05 && u <= PORTAL_T / 2 + 0.05 && Math.abs(v) <= p.W + 0.05) { y = Math.min(y, p.y + (u < PORTAL_T / 4 && Math.abs(v) <= p.hwT + 0.05 ? TUBE_H - 0.1 : portalTopAt(p, v) - 0.3));
    if (p.rail) y = Math.max(y, p.y - (Math.abs(v) <= p.hwT + 0.05 ? SILL : PORTAL_FOOT) + 0.1); } } return y; }; // (a railway's portal: the ground there held up to its sill across the mouth, its wings' foot beside it: a bed narrower than the mouth, a hillside falling away beside it) // (the mouth's front: under the crown, a steep hillside's cutting held there)
  const street = (r) => !r.minor, any = () => true, notRail = (r) => !isRail(r), hasRail = runs.some(isRail);
  // the nearest road (filter ok) to (x, z): its distance past its tarmac's edge d, height h there, u along, v across
  const nearest = (x, z, ok) => { const k = key(Math.floor(x / SC), Math.floor(z / SC)), n = nearestIn(segNear.get(k), x, z, ok); return n && n.d < NEAR_D ? n : nearestIn(segIdx.get(k), x, z, ok); };
  const nearestIn = (L, x, z, ok) => { let best = null; if (!L) return null;
    for (let q = 0; q < L.length; q += 2) { const ri = L[q], s = L[q + 1], r = runs[ri]; if (!ok(r)) continue; const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz) - r.hw;
      if (!best || d < best.d) best = { ri, s, r, d, h: r.h[s] + (r.h[s + 1] - r.h[s]) * t, u: r.s[s] + (r.s[s + 1] - r.s[s]) * t, v: (dx * (z - az) - dz * (x - ax)) / Math.sqrt(L2), px, pz, dx: dx / Math.sqrt(L2), dz: dz / Math.sqrt(L2) }; }
    return best; };
  // the two nearest (different) roads (filter ok), by distance past their pavements' edge
  const nearest2 = (x, z, ok) => { const best = []; const L = segIdx.get(key(Math.floor(x / SC), Math.floor(z / SC))); if (!L) return best;
    for (let q = 0; q < L.length; q += 2) { const ri = L[q], s = L[q + 1], r = runs[ri]; if (!ok(r)) continue; const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t) - r.hw - (r.pave || 0), n = { ri, d, h: r.h[s] + (r.h[s + 1] - r.h[s]) * t };
      const k = best.findIndex((b) => b.ri === ri); if (k >= 0) { if (d < best[k].d) best[k] = n; } else best.push(n); }
    return best.sort((a, b) => a.d - b.d).slice(0, 2); };
  const jGrid = new Map(); JN.forEach((J, q) => { for (let i = Math.floor((J.x - J.r - JBLEND) / SC); i <= Math.floor((J.x + J.r + JBLEND) / SC); i++) for (let j = Math.floor((J.z - J.r - JBLEND) / SC); j <= Math.floor((J.z + J.r + JBLEND) / SC); j++) { const k = key(i, j); (jGrid.get(k) || jGrid.set(k, []).get(k)).push(q); } });
  // the nearest junction within JBLEND of its circle: [junction, distance past its circle]
  const junction = (x, z) => { let best = null, bd = Infinity; for (const q of jGrid.get(key(Math.floor(x / SC), Math.floor(z / SC))) || []) { const J = JN[q]; if (J.lx) continue; const d = Math.hypot(x - J.x, z - J.z) - J.r; if (d < JBLEND && d < bd) { bd = d; best = J; } } return best ? [best, bd] : null; };
  // the street surface at (x, z) given its street's height h there: a junction's plane inside it, blending into the street's
  // (where junctions' circles overlap or nearly: their planes blended by how far inside each the point is, so the surface
  // doesn't step where one stops being the nearest)
  // (lx: a level crossing's plane only: a railway's bed, a way off the street network)
  // (lx, near a level crossing: blended towards every junction's planes as the carriageway's are, wholly so inside its circle,
  // so the bed, a way off the street network and the carriageway all lie on one surface across the crossing: no step)
  const streetH = (x, z, h, lx = false) => { const a = streetH0(x, z, h, lx); if (!lx) return a; let fl = 0;
    for (const q of jGrid.get(key(Math.floor(x / SC), Math.floor(z / SC))) || []) { const J = JN[q]; if (!J.lx) continue; const d = Math.hypot(x - J.x, z - J.z) - J.r; fl = Math.max(fl, d <= 0 ? 1 : 1 - sstep(d / JBLEND)); }
    return fl > 0 ? a + (streetH0(x, z, h) - a) * fl : a; };
  const streetH0 = (x, z, h, lx = false) => { let sw = 0, sp = 0, dmin = Infinity; for (const q of jGrid.get(key(Math.floor(x / SC), Math.floor(z / SC))) || []) { const J = JN[q]; if ((lx || (warp && !J.plane)) && !J.lx) continue; const d = Math.hypot(x - J.x, z - J.z) - J.r; if (d >= JBLEND) continue; const u = (JBLEND - d) / JBLEND, wt = u * u, f = d > 0 ? J.r / (d + J.r) : 1; sw += wt; sp += wt * (J.y0 + (J.gx * (x - J.x) + J.gz * (z - J.z)) * f); if (d < dmin) dmin = d; } /* (past its circle the plane's height at the circle's edge, not the plane carried on at its own slope: the blend then only closes what's between the plane and the road there) */
    if (!sw) return h; const ph = sp / sw; if (dmin <= 0) return ph; const t = dmin / JBLEND, w = t * t * (3 - 2 * t); return ph + (h - ph) * w; };
  // the streets' height at (x, z) away from a junction: every street segment within SBLEND of the nearest (by distance past
  // its tarmac's edge) blended, each weighted down to nothing as it falls SBLEND behind. Per segment, not per road: a
  // segment's distance and height change smoothly, so the blend does too, wherever streets (or a road's own two sides of a
  // sharp bend) meet, and whichever way the roads are split into ways
  // (rail: the railways' instead: a yard's tracks side by side, each at its own height, make one bed without a step between)
  let EXPL = null; // (explain's: the blend's roads, while it asks)
  // (where a step between two streets is never put (seams and the blend alike): a level crossing's plane, faded out over JBLEND past its circle; a railway's bed across the streets, which lies on one surface)
  const lxNear = (x, z) => JN.some((J) => J.lx && Math.hypot(J.x - x, J.z - z) < J.r + JBLEND + 2);
  const railNear = (x, z) => { const L2 = segIdx.get(key(Math.floor(x / SC), Math.floor(z / SC))) || []; for (let q = 0; q < L2.length; q += 2) { const r = runs[L2[q]]; if (r.kind !== 'rail' || r.off) continue; const s = L2[q + 1], ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); if (Math.hypot(x - ax - dx * t, z - az - dz * t) < r.hw + RAIL_KEEP) return true; } return false; }; /* (a railway's bed across the streets there: it lies on one surface, no step under it) */
  const blended = (x, z, rail = false) => { const k = key(Math.floor(x / SC), Math.floor(z / SC)), b = blendedIn(segNear.get(k), x, z, rail); return b && b[1] + SBLEND < NEAR_D ? b[0] : blendedIn(segIdx.get(k), x, z, rail)?.[0] ?? null; };
  const blendedIn = (L, x, z, rail) => { if (!L) return null; const c = [], ce = warp && !rail && !nearMouth(x, z) ? EDGE_CE : 0; /* (by a portal: as before, the headwall's rim rules there, step 4) */ let dmin = Infinity;
    for (let q = 0; q < L.length; q += 2) { const r = runs[L[q]], s = L[q + 1]; if (rail ? !isRail(r) || r.off : r.minor) continue; const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t0 = ((x - ax) * dx + (z - az) * dz) / L2;
      if (!rail && pastCut(r, s, t0, 'tube') && behind(r, t0 > 1, x, z)) continue; /* (behind a portal, over its tube: not the approach's height, a way over or beside it its own) */ const t = Math.max(0, Math.min(1, t0)), d = Math.hypot(x - ax - dx * t, z - az - dz * t) - r.hw; { const l = Math.sqrt(L2); c.push(d, r.h[s] + (r.h[s + 1] - r.h[s]) * t, rail ? 0 : r.pave || vergeW(r), dx / l, dz / l, r.oneway ? 1 : 0); } if (d < dmin) dmin = d; }
    /* (in a road's footprint (its carriageway, or its pavement), only the roads whose footprint covers the point: a road its own height across its full width, never tilted towards one beside it; the blend only in the gaps between, #358) */
    /* (ce: a footprint's edge, to EDGE_CE: a point on a pavement's outer edge (a mesh point there) its road's, not blended with a road beside it at another height (#603 step 3b: a frontage road's pavement edge pulled metres down into the trench beside it, its long triangles' pavement with it)) */ let cov = false; if (!rail) for (let q = 0; q < c.length; q += 6) if (c[q] <= c[q + 2] + ce) { cov = true; break; }
    if (cov && !junction(x, z) && !lxNear(x, z) && !railNear(x, z)) { let deep = -1; for (let q = 0; q < c.length; q += 6) { if (c[q] > c[q + 2] + ce) continue; if (deep < 0 || c[q] - c[q + 2] < c[deep] - c[deep + 2]) deep = q; } let step = false, cross = false; for (let q = 0; q < c.length; q += 6) { if (c[q] > c[q + 2] + ce || Math.abs(c[q + 1] - c[deep + 1]) <= SEP) continue; if (c[q] + c[deep] < -0.2) continue; /* (their carriageways overlapping (bake.js SIDE_OVERLAP): one surface, blended) */ if (ce && Math.abs(c[q + 1] - c[deep + 1]) <= PAVE_SLOPE * (c[q] + c[deep])) continue; /* (measured roads: a pavement or verge between two roads no steeper than PAVE_SLOPE across, carriageway edge to carriageway edge: one surface, sloped (below), no step) */ step = true; if (Math.abs(c[q + 3] * c[deep + 3] + c[q + 4] * c[deep + 4]) < SEAM_COS) cross = true; } /* (SEP apart, along each other: the deepest alone, as the seams; one crossing it: blended, a bridge's place) */ if (step && !cross) { if (EXPL) EXPL.push([+c[deep].toFixed(2), +c[deep + 1].toFixed(2)]); return [c[deep + 1], dmin]; } }
    let sw = 0, sh = 0; for (let q = 0; q < c.length; q += 6) { if (!rail && dmin <= 0 && c[q] > 0) continue; if (cov && c[q] > c[q + 2] + ce) continue; if (EXPL) EXPL.push([+c[q].toFixed(2), +c[q + 1].toFixed(2)]); /* (on a carriageway only the streets whose tarmac covers the point: a road on its own level across, not tilted towards one whose edge is near, #358) */ if (ce && cov && dmin > 0) { const wt = Math.max(KERB_NEAR, c[q]) ** -PAVE_P; sw += wt; sh += wt * c[q + 1]; continue; } /* (measured roads, off every carriageway, in two or more footprints (a pavement or median between parallel roads, a junction's corner): each road's own height by its kerb, sloping between, by how far past each carriageway's edge (inverse distance, PAVE_P): the kerbs 15 cm over their own carriageways, not over a blend of the two, #603 step 3b) */ const u = 1 - (c[q] - dmin) / SBLEND; if (u <= 0) continue; const wt = u * u * (3 - 2 * u); sw += wt; sh += wt * c[q + 1]; } return sw ? [sh / sw, dmin] : null; };
  // (a road stopping at a tube (at its B end, or A): (x, z) behind that portal's plane, by more than 5 cm (the portal's frame is turned a little from the road's))
  const nearMouth = (x, z) => portals.some((p) => Math.hypot(x - p.x, z - p.z) < p.W + PORTAL_CLEAR);
  const behind = (r, atB, x, z) => { const n = r.h.length, ex = r.pts[atB ? n * 2 - 2 : 0], ez = r.pts[atB ? n * 2 - 1 : 1]; return portals.some((p) => Math.abs(p.x - ex) < 0.05 && Math.abs(p.z - ez) < 0.05 && portalUV(p, x, z)[0] > 0.05); };
  const minorKind = (k) => k === KIND.alley || k === KIND.pavers || k === KIND.gravel, lxs = JN.some((J) => J.lx);
  // where a road stops at a deck or a tube: its own height across its end, as the deck's or the tube's floor (level across), not
  // blended with a road beside it (a dual carriageway's other side, a ramp): fading to the blend over HOLD m back from the end
  // and over its pavement or verge sideways (no step)
  const cuts = []; runs.forEach((r) => { if (r.off || r.minor) return; const n = r.h.length; if (n < 2) return; for (const [c, i, j] of [[r.cutA, 0, 1], [r.cutB, n - 1, n - 2]]) if (c) { const dx = r.pts[i * 2] - r.pts[j * 2], dz = r.pts[i * 2 + 1] - r.pts[j * 2 + 1], l = Math.hypot(dx, dz) || 1; cuts.push({ r, x: r.pts[i * 2], z: r.pts[i * 2 + 1], dx: dx / l, dz: dz / l, y: r.h[i], side: r.pave || vergeW(r) || 1 }); } });
  // (where a railway stops at a deck or a tube: its end, facing out (dx, dz))
  const railCuts = []; runs.forEach((r) => { if (r.off || !isRail(r)) return; const n = r.h.length; if (n < 2) return; for (const [c, i, j] of [[r.cutA, 0, 1], [r.cutB, n - 1, n - 2]]) if (c) { const dx = r.pts[i * 2] - r.pts[j * 2], dz = r.pts[i * 2 + 1] - r.pts[j * 2 + 1], l = Math.hypot(dx, dz) || 1; railCuts.push({ r, x: r.pts[i * 2], z: r.pts[i * 2 + 1], dx: dx / l, dz: dz / l }); } });
  const railEnd = (x, z) => { let best = null, bv = Infinity; for (const c of railCuts) { const u = (c.x - x) * c.dx + (c.z - z) * c.dz; if (u < -0.05 || u > HOLD) continue; const v = Math.abs((z - c.z) * c.dx - (x - c.x) * c.dz); if (v <= c.r.hw + 0.05 && v < bv) { bv = v; best = c.r; } } return best; }; // (the nearest: a double-track bridge's two decks)
  const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  // (two such ends side by side, a twin tube's: each one's own height by how near its centre line the point is, sharply, so
  // each end is its own exactly and the two blend between, without a step)
  // (by how much nearer each end's centre line is than the nearest's, over HOLD_V m: on one end's centre line that end alone, so
  // two decks ending a metre apart at one short stretch each meet their own; between two ends side by side, a blend)
  const HOLD_V = 0.35, hc = [];
  const hold = (x, z, y) => { let W = 0, vmin = Infinity; hc.length = 0; for (const c of cuts) { const u = (c.x - x) * c.dx + (c.z - z) * c.dz; if (u < -0.01 || u > HOLD) continue; const v = Math.abs((z - c.z) * c.dx - (x - c.x) * c.dz); if (v > c.r.hw + c.side) continue;
      const w = (1 - sstep(u / HOLD)) * (1 - sstep((v - c.r.hw) / c.side)); if (w <= 0) continue; W = Math.max(W, w); hc.push(c, v); if (v < vmin) vmin = v; }
    if (!(W > 0)) return y; let sk = 0, sy = 0; for (let q = 0; q < hc.length; q += 2) { const k = Math.exp(-(((hc[q + 1] - vmin) / HOLD_V) ** 2)); if (k < 1e-9) continue; sk += k; sy += k * nearestOn(hc[q].r, x, z); }
    return y + (sy / sk - y) * W; };
  const nearestOn = (r, x, z) => { let best = Infinity, y = 0; for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < best) { best = d; y = r.h[s] + (r.h[s + 1] - r.h[s]) * t; } } return y; };
  const base = (x, z, k) => {
    if (k === KIND.ballast) { const ap = nearest(x, z, (r) => isRail(r) && !r.off && (r.cutA === 'tube' || r.cutB === 'tube')); if (ap && ap.d > 0 && ap.d <= TUBE_SIDE + PORTAL_W + 0.05 && nearPortal(ap.r, x, z)) return lxs ? streetH(x, z, ap.h, true) : ap.h; } /* (a portal's approach's bed out to its walls' line, outline.js: level across at the track's height, not ramping up the cutting's side to the ground, #358) */
    if (k === KIND.ballast) { const re = railCuts.length ? railEnd(x, z) : null; if (re) { const y = nearestOn(re, x, z); if (!lxs) return y; let u = HOLD; for (const c of railCuts) if (c.r === re) { const v = (c.x - x) * c.dx + (c.z - z) * c.dz; if (v > -0.05 && v < u) u = v; } const inX = JN.some((J) => J.lx && Math.hypot(x - J.x, z - J.z) <= J.r); return y + (streetH(x, z, y, true) - y) * (inX ? 1 : sstep(u / HOLD)); } /* (its end the deck's or the tube floor's own height (in a level crossing's circle its plane, which passes through the end: the solve's pins); a level crossing's plane further back) */ const y = blended(x, z, true); if (y != null) return lxs ? streetH(x, z, y, true) : y; } // (a railway's bed; HOLD m back from where it stops at a deck or a tube: its own height, the deck's or the tube floor's at its end)
    const n = nearest(x, z, minorKind(k) ? (hasRail ? notRail : any) : street) || nearest(x, z, any); if (!n) return g(x, z);
    if (minorKind(k) && n.d > 0) { const f = Math.min(1, n.d / 20), y = n.h + (g(x, z) - n.h) * f; return lxs ? streetH(x, z, y, true) : y; } /* (a plaza's middle, away from its ways: towards the ground; on a level crossing's plane there) */
    if (n.r.minor) return lxs ? streetH(x, z, n.h, true) : n.h; // (a railway's bed, a way off the street network: on a level crossing's plane there)
    const y = streetH(x, z, blended(x, z)); return cuts.length ? hold(x, z, y) : y;
  };
  const drawn = (x, z, k) => base(x, z, k) + (k === KIND.pave || k === KIND.kerb ? KERB : 0);
  // (debug, #358 cross-sections: a carriageway point's height stage by stage: the roads blended (each [past its edge, its height]), the blend, on a junction's or crossing's plane (streetH), held at a deck's or tube's end)
  // the seams (#358): every pair of streets whose footprints meet or overlap away from a junction, at heights more than SEP
  // apart: the line where the two are equally deep in their footprints (each SEAM_STEP m along the first, bisected across),
  // as polylines [[x, z], ...] (m), within box [x0, z0, x1, z1]. The same lines in every chunk about them (the network's alone)
  const seams = (x0, z0, x1, z1) => { const out = [], fw = (r) => r.hw + (r.pave || vergeW(r)), on = (r, x, z, S = null) => { let bd = Infinity, h = 0, sx = 0, sz = 0; for (let q = 0, n = S ? S.length : r.h.length - 1; q < n; q++) { const s = S ? S[q] : q, ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < bd) { bd = d; h = r.h[s] + (r.h[s + 1] - r.h[s]) * t; sx = ax; sz = az; } } return [bd, h, sx, sz]; };
    const dirOn = (r, x, z, S = null) => { let bd = Infinity, ux = 1, uz = 0; for (let q = 0, n = S ? S.length : r.h.length - 1; q < n; q++) { const s = S ? S[q] : q, ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < bd) { bd = d; const l = Math.sqrt(L2); ux = dx / l; uz = dz / l; } } return [ux, uz]; };
    /* (r's segments that can be the nearest (on, dirOn) to some point of the line from (ax, az) to (bx, bz), in order. A
       point's distance to a segment is convex along the line, so at most the larger of its ends' (hi: the least over the
       segments of r the grid lists by the line, L2), and at least the gap between their boxes; a segment whose gap is
       over hi is never the nearest. The same answers as all of r's segments, the first of equals kept first (#475: on
       over a whole street at every step of the bisection below was ~40% of a fine chunk's meshing)) */
    const dSeg = (r, s, x, z) => { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
    const boxes = new Map(), boxOf = (r) => { let B = boxes.get(r); if (B) return B; const n = r.h.length - 1; B = new Float64Array(n * 4); for (let s = 0; s < n; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3]; B[s * 4] = Math.min(ax, bx); B[s * 4 + 1] = Math.min(az, bz); B[s * 4 + 2] = Math.max(ax, bx); B[s * 4 + 3] = Math.max(az, bz); } boxes.set(r, B); return B; };
    const nearSegs = (r, ri, L2, ax, az, bx, bz) => { let hi = Infinity; for (let q = 0; q < L2.length; q += 2) if (L2[q] === ri) hi = Math.min(hi, Math.max(dSeg(r, L2[q + 1], ax, az), dSeg(r, L2[q + 1], bx, bz)));
      if (hi === Infinity) return null; hi += 1e-6; const B = boxOf(r), n = r.h.length - 1, x0 = Math.min(ax, bx), z0 = Math.min(az, bz), x1 = Math.max(ax, bx), z1 = Math.max(az, bz), S = [];
      for (let s = 0; s < n; s++) { const gx = Math.max(0, B[s * 4] - x1, x0 - B[s * 4 + 2]), gz = Math.max(0, B[s * 4 + 1] - z1, z0 - B[s * 4 + 3]); if (gx * gx + gz * gz <= hi * hi) S.push(s); }
      return S; };
    const street = (r) => !r.off && !r.minor && r.kind !== 'rail';
    const seenAt = new Int32Array(runs.length); let stamp = 0;
    runs.forEach((A, ai) => { if (!street(A)) return; const wA = fw(A); const lines = new Map(); /* (per other street and side: the current polyline) */
      for (let s = 0; s + 1 < A.h.length; s++) { const ax = A.pts[s * 2], az = A.pts[s * 2 + 1], dx = A.pts[s * 2 + 2] - ax, dz = A.pts[s * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-3) continue; const ux = dx / l, uz = dz / l;
        if (Math.max(ax, ax + dx) < x0 - wA - 20 || Math.min(ax, ax + dx) > x1 + wA + 20 || Math.max(az, az + dz) < z0 - wA - 20 || Math.min(az, az + dz) > z1 + wA + 20) continue;
        for (let u = (s ? 0 : 0); u < l; u += SEAM_STEP) { const px = ax + ux * u, pz = az + uz * u;
          for (const sg of [1, -1]) { const nx = -uz * sg, nz = ux * sg, ex = px + nx * wA, ez = pz + nz * wA, L2 = segIdx.get(key(Math.floor(ex / SC), Math.floor(ez / SC))) || [], qx = px + nx * (wA + 0.5), qz = pz + nz * (wA + 0.5); let SA; const st = ++stamp; /* (A's and each B's segments near the line the bisection searches: nearSegs; seenAt[bi] === st: B taken at this point and side) */
            for (let q = 0; q < L2.length; q += 2) { const bi = L2[q]; if (bi === ai || seenAt[bi] === st) continue; /* (from both streets: the same lines whichever order a chunk stores them in) */ const B = runs[bi]; if (!street(B)) continue; seenAt[bi] = st; const wB = fw(B);
              if (SA === undefined) SA = nearSegs(A, ai, L2, px, pz, qx, qz); const SB = nearSegs(B, bi, L2, px, pz, qx, qz), f = (t) => (on(A, px + nx * t, pz + nz * t, SA)[0] - wA) - (on(B, px + nx * t, pz + nz * t, SB)[0] - wB); let a = 0, b = wA + 0.5; if (f(a) >= 0 || f(b) <= 0) continue;
              for (let it = 0; it < 60 && b - a > 1e-7; it++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; } /* (to 1e-7 m: each chunk stores the road's segments its own way, and a 5 mm stop rounded a cm apart either side of a chunk line) */
              const t = (a + b) / 2, x = px + nx * t, z = pz + nz * t, [dA, hA] = on(A, x, z, SA), [dB, hB, bsx, bsz] = on(B, x, z, SB), k = bi + ':' + sg;
              /* (traced from one of the two only, the same in every chunk: the wider, else the one whose segment there starts first (x, then z, to the cm): two traces a few cm apart unioned came out a cm different either side of a chunk line) */ if (B.hw > A.hw + 1e-6 || (Math.abs(B.hw - A.hw) <= 1e-6 && (Math.round(bsx * 100) < Math.round(ax * 100) || (Math.round(bsx * 100) === Math.round(ax * 100) && Math.round(bsz * 100) < Math.round(az * 100))))) continue;
              const [bx_, bz_] = dirOn(B, x, z, SB), ok = Math.abs(ux * bx_ + uz * bz_) >= SEAM_COS && dA + dB >= A.hw + B.hw - 0.2 && dA - wA <= 0.05 && dB - wB <= 0.05 && Math.abs(hA - hB) > SEP && !(warp && Math.abs(hA - hB) <= PAVE_SLOPE * (dA - A.hw + dB - B.hw)) /* (measured roads: gentle enough to slope, blendedIn) */ && !junction(x, z) && !lxNear(x, z) && !railNear(x, z) && x > x0 && x < x1 && z > z0 && z < z1;
              const cur = lines.get(k); if (!ok) { if (cur) { if (cur.length > 1) out.push(cur); lines.delete(k); } continue; }
              if (cur && Math.hypot(cur[cur.length - 1][0] - x, cur[cur.length - 1][1] - z) <= 2.5 * SEAM_STEP) cur.push([x, z]); else { if (cur && cur.length > 1) out.push(cur); lines.set(k, [[x, z]]); } } } } }
      for (const cur of lines.values()) if (cur.length > 1) out.push(cur); });
    // (a railway's bed edge (its half width, outline.js) inside a street's footprint at heights more than SEP apart, away from a
    // junction and a level crossing: a seam on the edge, the bed its own height and the street its own)
    runs.forEach((Rr) => { if (Rr.off || Rr.kind !== 'rail') return; const lines = new Map();
      for (let s = 0; s + 1 < Rr.h.length; s++) { const ax = Rr.pts[s * 2], az = Rr.pts[s * 2 + 1], dx = Rr.pts[s * 2 + 2] - ax, dz = Rr.pts[s * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-3) continue; const ux = dx / l, uz = dz / l;
        if (Math.max(ax, ax + dx) < x0 - 20 || Math.min(ax, ax + dx) > x1 + 20 || Math.max(az, az + dz) < z0 - 20 || Math.min(az, az + dz) > z1 + 20) continue;
        for (let u = 0; u < l; u += SEAM_STEP) { const hR = Rr.h[s] + (Rr.h[s + 1] - Rr.h[s]) * u / l;
          for (const sg of [1, -1]) { const x = ax + ux * u - uz * sg * Rr.hw, z = az + uz * u + ux * sg * Rr.hw, L2 = segIdx.get(key(Math.floor(x / SC), Math.floor(z / SC))) || []; let best = null;
            for (let q = 0; q < L2.length; q += 2) { const A = runs[L2[q]]; if (!street(A)) continue; const [dA, hA] = on(A, x, z), [vx, vz] = dirOn(A, x, z); if (Math.abs(ux * vx + uz * vz) >= SEAM_COS && dA - fw(A) <= 0.05 && Math.abs(hA - hR) > SEP && (!best || dA - fw(A) < best[0])) best = [dA - fw(A), L2[q]]; }
            const k = 'r' + sg, ok = best && !junction(x, z) && !lxNear(x, z) && x > x0 && x < x1 && z > z0 && z < z1, cur = lines.get(k);
            if (!ok) { if (cur) { if (cur.length > 1) out.push(cur); lines.delete(k); } continue; }
            if (cur && Math.hypot(cur[cur.length - 1][0] - x, cur[cur.length - 1][1] - z) <= 2.5 * SEAM_STEP) cur.push([x, z]); else { if (cur && cur.length > 1) out.push(cur); lines.set(k, [[x, z]]); } } } }
      for (const cur of lines.values()) if (cur.length > 1) out.push(cur); });
    return out; };
  const explain = (x, z) => { EXPL = []; const b = blended(x, z); const cands = EXPL; EXPL = null; const s = b == null ? null : streetH(x, z, b), y = s == null ? null : cuts.length ? hold(x, z, s) : s; return { cands, blend: b, street: s, held: y }; };
  const lot = (x, z) => { const two = nearest2(x, z, (r) => !r.minor && r.pave && !(warp && r.off)).filter((n, i) => i === 0 || n.d <= LOT_PAIR); if (!two.length) return null; /* (the second only if it's near: past that, which it is depends on how far the stored network reaches) */ /* (measured roads, #603 step 4c: not a deck's or a tube's: a lot is on the ground, not up at a deck's level (8,20: the hillside by a ramp at a deck's height 30 m off, 3 m under the LiDAR's ground once the deck came down onto the survey) nor down in a tube) */ let s = 0, ws = 0; for (const n of two) { const wt = 1 / Math.max(0.5, n.d); s += (streetH(x, z, n.h) + KERB) * wt; ws += wt; } return { y: s / ws, d: two[0].d }; };
  // the banks: every road within reach bounds the ground, a fill from below (lo) and a cutting from above (hi), each from its
  // outer edge (pavement or verge) at its slope; the ground is the natural ground held between them (so two roads' banks,
  // a switchback's legs, meet without a step). Where two roads' banks disagree (a wall's place): the nearer road's.
  const slopeAt = (x, z) => Math.hypot(g(x + 2, z) - g(x - 2, z), g(x, z + 2) - g(x, z - 2)) / 4;
  // (ok: which roads; y0: the ground to hold between them, gz's by default)
  const banks = (x, z, gz, ok = any, y0 = gz) => { const L = segIdx.get(key(Math.floor(x / SC), Math.floor(z / SC))); if (!L) return y0; const per = new Map();
    for (let q = 0; q < L.length; q += 2) { const ri = L[q], s = L[q + 1], r = runs[ri]; if (!ok(r)) continue; const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9;
      const t0 = ((x - ax) * dx + (z - az) * dz) / L2; if (pastCut(r, s, t0, 'tube')) continue; // (past a portal, the hill: not the approach's cutting)
      const t = Math.max(0, Math.min(1, t0)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz) - r.hw - (r.pave || vergeW(r)), b = per.get(ri);
      if (d <= BANK_MAX && (!b || d < b.d)) per.set(ri, { r, d: Math.max(0, d), h: r.h[s] + (r.h[s + 1] - r.h[s]) * t, px, pz }); }
    if (!per.size || gz < wl) return y0; let lo = -Infinity, hi = Infinity, nb = null;
    for (const b of per.values()) { const y = (b.r.minor ? (lxs ? streetH(b.px, b.pz, b.h, true) : b.h) : streetH(b.px, b.pz, b.h)) + (b.r.pave ? KERB : 0), sl = BANK_STEEP * slopeAt(b.px, b.pz), kf = Math.min(BANK_TOP, Math.max(FILL, sl)), np = nearPortal(b.r, b.px, b.pz), kc = Math.min(BANK_TOP, Math.max(CUT, sl));
      b.lo = y - kf * b.d; if (np) { const dW = b.d - (TUBE_SIDE + PORTAL_W - (b.r.pave || vergeW(b.r))), P = portalFor(b.r, b.px, b.pz); b.hi = y + kc * Math.max(0, dW) + (dW > 0.05 ? WALL_FULL : 0); if (P && dW > 0.05) b.hi = Math.min(b.hi, P.y + portalTopAt(P, Math.sign(portalUV(P, b.px, b.pz)[1]) * P.W) + kc * dW); } /* (no higher at the wall than its headwall's top: the wall meets it flush, the cutting on above, #358) */ else b.hi = y + kc * b.d; b.y = y; /* (by a portal: level to the line of the headwall's end, a wall there as tall as the cutting, #358) */ /* (by a portal: a wall at its edge as tall as the headwall, the cutting on above it, #358) */ lo = Math.max(lo, b.lo); hi = Math.min(hi, b.hi); if (!nb || b.d < nb.d) nb = b; }
    { const tw = [...per.values()].filter((b) => b.d < TWIN_MEDIAN && nearPortal(b.r, b.px, b.pz)); if (tw.length >= 2) { let s = 0, w = 0; for (const b of tw) { const q = 1 / Math.max(0.5, b.d); s += q * b.y; w += q; } return shore(s / w, gz); } }
    if (lo > hi) { lo = nb.lo; hi = nb.hi; } return shore(Math.min(hi, Math.max(lo, y0)), gz); };
  // (the shore: under the water the natural ground; on dry ground a fill tapers to nothing at the waterline, never below it)
  const shore = (y, gz) => (gz < wl ? gz : Math.max(wl, y > gz ? Math.min(y, gz + SHORE_K * (gz - wl)) : y));
  /* (measured roads, #603 step 3b: a city's lot beside an expressway at grade, where the measured ground at its edge is the
     expressway's own height (within LOT_AGREE) and the ground out to the point no steeper from it than LOT_SLOPE: the lot
     blends down (or up) to the expressway's edge at LOT_SLOPE, so no wall stands there (walls.js: the lots at the streets'
     height a metre and more off the expressway's). In a trench or up on a deck the measured ground is off the road there:
     the lots stay at the streets' height and the wall stands) */
  const hwLot = (x, z, y) => { const n = nearest(x, z, (r) => r.kind === 'highway' && !r.pave && !r.off && !r.minor); if (!n) return y; const vw = vergeW(n.r), e = n.d - vw; if (e < 0 || e > LOT_REACH) return y; if (n.r.cutA || n.r.cutB) { if (portalDist(n.r, n.px, n.pz) < APPROACH_WALL) return y; if (cuts.some((c) => c.r === n.r && Math.hypot(c.x - n.px, c.z - n.pz) < HOLD + DECK_END)) return y; } /* (not by a portal's approach nor within a deck end's hold: their walls are structures', step 4) */
    const dl = Math.hypot(x - n.px, z - n.pz) || 1, ux = (x - n.px) / dl, uz = (z - n.pz) / dl, o = n.r.hw + vw + 0.3, ge = g(n.px + ux * o, n.pz + uz * o);
    if (!(Math.abs(ge - n.h) <= LOT_AGREE && Math.abs(g(x, z) - n.h) <= LOT_AGREE + LOT_SLOPE * e)) return y;
    const B = Math.min(LOT_REACH, Math.max(LOT_MIN, Math.abs(y - n.h) / LOT_SLOPE)); return e >= B ? y : n.h + (y - n.h) * sstep(e / B); };
  const ground0 = (x, z) => { const gz = g(x, z); if (city) { const l = lot(x, z); if (l && l.d <= CITY_REACH) { const y = warp ? hwLot(x, z, l.y) : l.y; return hasRail ? banks(x, z, gz, isRail, y) : y; } } return banks(x, z, gz); }; // (a city's lots: a railway's banks through them)
  // (behind a headwall: the fill at its top across its width for FILL_NEAR m, falling off at FILL_SLOPE past that, never more
  // than FILL_MAX over the natural ground, not in the water: the headwall holds the ground, it doesn't stand alone, #358)
  // (and in front of it, beside the approach (past its walls' line, |v| over W): the wing's fill, at the headwall's top at its end
  // and down WING_SLOPE (1:1) away from it, so the approach's wall starts at the headwall's end at its height and steps down,
  // never an arch of open ground between them, #358)
  const portalFill = (x, z, y) => { for (const p of portals) { if (p.drop) continue; const [u, v] = portalUV(p, x, z), av = Math.abs(v); if (u > FILL_NEAR + FM * FILL_SLOPE + 1 || av > p.W + FM * FILL_SLOPE + 1) continue;
      const gn = g(x, z); if (gn < wl) continue;
      const tG = Math.min(p.topG ?? p.top, portalTopAt(p, v)); /* (the fills from the hillside's top, not one raised for a way over the headwall: no thin mound behind or beside it, #358) */
      if (u >= PORTAL_T / 2 - (net.warp ? 0.05 : 0)) { const e = Math.max(0, av - p.W, u - FILL_NEAR); /* (the measured roads': from the lip's back edge on, its rim's points too: a mapped mouth's hillside is the fill's, not the ground's, so the rim meets the lintel, not a gap under it) */ y = Math.max(y, Math.min(p.y + tG, gn + FM) - e / FILL_SLOPE); }
      else if (u < -PORTAL_T / 2 && av > p.W && u > -tG / WING_SLOPE) y = Math.max(y, p.y + tG + u * WING_SLOPE - (av - p.W) / FILL_SLOPE); }
    return y; };
  const ground = (x, z) => portalClamp(x, z, portalFill(x, z, offClamp(x, z, ground0(x, z))));
  // the markings' coordinates: the nearest street, and how far its point is from the nearest junction's circle
  const road = (x, z) => { const n = nearest(x, z, street); if (!n) return null; const j = junction(n.px, n.pz); return { id: n.ri, u: n.u, v: n.v, hw: n.r.hw, lanes: n.r.lanes, oneway: n.r.oneway, dj: j ? j[1] : 99 }; };
  // a point's coordinates on a given road (the one its triangle was given): along, across, and from the nearest junction's circle
  const roadOn = (ri, x, z) => { const r = runs[ri]; let best = null; for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz); if (!best || d < best.d) best = { d, u: r.s[s] + (r.s[s + 1] - r.s[s]) * t, v: (dx * (z - az) - dz * (x - ax)) / Math.sqrt(L2), px, pz }; }
    const j = junction(best.px, best.pz); return { id: ri, u: best.u, v: best.v, hw: r.hw, lanes: r.lanes, oneway: r.oneway, dj: j ? j[1] : 99 }; };
  // road ri's segment nearest (x, z), as a line: a point on it (ax, az) where it's u0 along the road, its direction (dx, dz).
  // Along and across it are linear in position, so a triangle's corners given them from one line interpolate exactly
  // A segment's own stretch ends at the bisectors of its bends (bends(r): each segment's start and end planes), so the
  // triangles either side of a bend's bisector (mesh.js puts points on it) take the two segments' lines, and the across
  // coordinate agrees on it; a point off every stretch (past a road's end) takes the nearest segment.
  const lineOn = (ri, x, z) => { const r = runs[ri], B = bends(r); let best = null, near = null; for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz; if (L2 < 1e-6) continue;
      const l = Math.sqrt(L2), q = ((x - ax) * dx + (z - az) * dz) / L2, t = Math.max(0, Math.min(1, q)), d = Math.hypot(x - ax - dx * t, z - az - dz * t), c = { d, ax, az, dx: dx / l, dz: dz / l, u0: r.s[s] };
      if (!near || d < near.d) near = c;
      const [sx, sz, ex, ez] = B[s]; if ((x - ax) * sx + (z - az) * sz >= 0 && (x - ax - dx) * ex + (z - az - dz) * ez < 0) { c.d = Math.abs((dx * (z - az) - dz * (x - ax)) / l); if (!best || c.d < best.d) best = c; } }
    if (!best || best.d > near.d + 0.01) best = near; return best && // (a stretch's planes are half-spaces: one far along a road that doubles back can hold the point too)
      { ...best, hw: r.hw, lanes: r.lanes, oneway: r.oneway }; };
  // per segment of a road: its stretch's start and end planes' normals (sx, sz, ex, ez): along it at its ends, the
  // bisector's at a bend (the two directions' sum)
  const bendCache = new Map(), bends = (r) => { let B = bendCache.get(r); if (B) return B; const n = r.h.length, D = [];
    for (let s = 0; s + 1 < n; s++) { const dx = r.pts[s * 2 + 2] - r.pts[s * 2], dz = r.pts[s * 2 + 3] - r.pts[s * 2 + 1], l = Math.hypot(dx, dz); D.push(l < 1e-3 ? null : [dx / l, dz / l]); }
    const prev = (s) => { for (let k = s - 1; k >= 0; k--) if (D[k]) return D[k]; return null; }, next = (s) => { for (let k = s + 1; k < D.length; k++) if (D[k]) return D[k]; return null; };
    const mid = (a, b) => { const x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z); return l < 1e-3 ? b : [x / l, z / l]; };
    B = D.map((d, s) => { if (!d) return [0, 0, 0, 0]; const pv = prev(s), nx = next(s), a = pv ? mid(pv, d) : d, b = nx ? mid(d, nx) : d; return [a[0], a[1], b[0], b[1]]; }); bendCache.set(r, B); return B; };
  // the paved region a point is in, by the outlines' own order (outline.js): a street's carriageway, its pavement, an
  // alley, pavers, gravel, a verge; else the ground (a carriageway's edge, to 3 cm: its outline's points round to the
  // centimetre). For the chunk's edge points: both chunks beside it agree.
  const mk = (r) => (isRail(r) ? KIND.ballast : r.surf === 2 ? KIND.gravel : r.surf === 1 || r.kind === 'ped' ? KIND.pavers : KIND.alley);
  const region = (x, z) => { if (portals.length && inLip(x, z)) return KIND.lip; const L = segIdx.get(key(Math.floor(x / SC), Math.floor(z / SC))); if (!L) return KIND.ground; let best = KIND.ground, rank = 99, hasB = false;
    const RANK = { [KIND.tarmac]: 0, [KIND.ballast]: 1, [KIND.pave]: 2, [KIND.alley]: 3, [KIND.pavers]: 4, [KIND.gravel]: 5, [KIND.verge]: 6 }; // (outline.js's order)
    for (let q = 0; q < L.length; q += 2) { const ri = L[q], s = L[q + 1], r = runs[ri], ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9;
      const t0 = ((x - ax) * dx + (z - az) * dz) / L2; if (pastCut(r, s, t0)) continue; // (a road stopping at a deck or tube stops square)
      { const de = deckCut.get(r); if (de && de.some((e) => inDeckEnd(e, x, z))) continue; } // (nor any road at its height on a deck's first metres, deckEndCuts)
      if (isRail(r) && portals.some((p) => { const [u, v] = portalUV(p, x, z); return p.rail && u >= 0 && u <= PORTAL_BEHIND && Math.abs(v) <= p.W; })) continue; // (no railway's bed behind a portal, outline.js)
      const t = Math.max(0, Math.min(1, t0)), d = Math.hypot(x - ax - dx * t, z - az - dz * t) - r.hw;
      const k = d <= (r.minor ? 0 : 0.03) ? (r.minor ? mk(r) : KIND.tarmac) : !r.minor && r.pave && d <= r.pave ? KIND.pave : d <= vergeW(r) ? KIND.verge : null;
      if (k === KIND.ballast) hasB = true; if (k != null && RANK[k] < rank) { rank = RANK[k]; best = k; } }
    return best === KIND.tarmac && hasB && !sob.has(x, z) ? KIND.ballast : best; }; /* (a railway's bed over a carriageway but where streetOverBed, outline.js) */
  // every street segment whose carriageway covers (x, z) (its distance within its half width): [road, segment, distance
  // past the half width (<= 0), ...] in segIdx's order (the first lowest: nearest's, when there's one)
  const covering = (x, z) => { const out = [], L = segNear.get(key(Math.floor(x / SC), Math.floor(z / SC))); if (!L) return out; for (let q = 0; q < L.length; q += 2) { const r = runs[L[q]], s = L[q + 1]; if (r.minor) continue; const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); const d = Math.hypot(x - ax - dx * t, z - az - dz * t) - r.hw; if (d <= 0) out.push(L[q], s, d); } return out; };
  return { wl, seams, explain, base, drawn, ground, road, roadOn, lineOn, bends, nearest, nearest2, covering, lot, junction, region, portals, natural: g, unlifted: ground0, fill: (x, z) => portalFill(x, z, offClamp(x, z, -Infinity)) }; /* (fill: the fill over a tube there, -Infinity off one: the tube checks) */ // (natural: the natural ground; unlifted: the ground off the roads before a deck holds it: for the tube checks)
}

// The natural ground: today's terrain base without the roads' carving, at the hi grid's points (World.rawHeight: the real
// heights with the airport's apron, the road out to its gate and the stunt sites' levelled pads; World.shoreSnap: no
// ground within decimetres of the water). The game's terrain shapes the same base before roads.js carves it; the layout
// samples it at the hi grid's points (11.7 m in the islands; today's grid is the quality's, 14-57 m), bilinear between.
// The bake (its solve, and the meshes it checks) and the runtime both read it from the World through these.
export const groundGrid = (w) => { const H = w.real.hi, F = w.real.fine; return { x0: H.x0, z0: H.z0, sp: H.sp, wl: w.loc.shore ? w.waterLevel : -Infinity, ...(F ? { f: F.f } : {}) }; };
// (f: the measured ground's fine residuals, f points a hi grid cell (#603, fineGround.js: World.real.fineAt), after the
// lattice's ni * nj heights in G: its (ni - 1) * f + 1 points a side, from the lattice's first point)
export const groundNode = (w, grid, i, j) => w.shoreSnap(w.rawHeight(grid.x0 + i * grid.sp, grid.z0 + j * grid.sp));
// the natural ground's heights at a chunk's lattice (latticeOf)
export function latticeHeights(w, grid, lat) {
  const f = grid.f || 0, nf = f ? (lat.ni - 1) * f + 1 : 0, mf = f ? (lat.nj - 1) * f + 1 : 0, o = lat.ni * lat.nj, G = new Float32Array(o + nf * mf), R = f ? w.real.fine : null;
  for (let j = 0; j < lat.nj; j++) for (let i = 0; i < lat.ni; i++) G[j * lat.ni + i] = groundNode(w, grid, lat.i0 + i, lat.j0 + j);
  for (let J = 0; J < mf; J++) for (let I = 0; I < nf; I++) G[o + J * nf + I] = w.real.fineAt(R.x0 + (lat.i0 * f + I) * R.sp, R.z0 + (lat.j0 * f + J) * R.sp);
  return G;
}
// the natural ground anywhere (the bake's solve): bilinear over the same points, each worked out once
export function naturalGround(w) {
  const grid = groundGrid(w), memo = new Map(), node = (i, j) => { const k = i * 1048576 + j; let v = memo.get(k); if (v === undefined) memo.set(k, (v = groundNode(w, grid, i, j))); return v; };
  return (x, z) => { const fx = (x - grid.x0) / grid.sp, fz = (z - grid.z0) / grid.sp, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return (node(i, j) * (1 - u) + node(i + 1, j) * u) * (1 - v) + (node(i, j + 1) * (1 - u) + node(i + 1, j + 1) * u) * v + (grid.f ? w.real.fineAt(x, z) : 0); };
}

// the natural ground from the hi grid's points around a chunk (lat: i0, j0, ni, nj; G their heights): bilinear, as the
// World's (realworld.js sampleH)
export function latticeGround(grid, lat, G) {
  const f = grid.f || 0, nf = (lat.ni - 1) * f + 1, mf = (lat.nj - 1) * f + 1, o = lat.ni * lat.nj;
  return (x, z) => { const fx = (x - grid.x0) / grid.sp - lat.i0, fz = (z - grid.z0) / grid.sp - lat.j0, i = Math.max(0, Math.min(lat.ni - 2, Math.floor(fx))), j = Math.max(0, Math.min(lat.nj - 2, Math.floor(fz))), u = fx - i, v = fz - j, k = j * lat.ni + i;
    const h = (G[k] * (1 - u) + G[k + 1] * u) * (1 - v) + (G[k + lat.ni] * (1 - u) + G[k + lat.ni + 1] * u) * v; if (!f) return h;
    let px = fx * f, pz = fz * f; const rx = Math.round(px), rz = Math.round(pz); if (Math.abs(px - rx) < 1e-6) px = rx; if (Math.abs(pz - rz) < 1e-6) pz = rz; /* (the fine residuals: as fineGround.js fineAt) */
    const I = Math.max(0, Math.min(nf - 2, Math.floor(px))), J = Math.max(0, Math.min(mf - 2, Math.floor(pz))), a = px - I, b = pz - J, q = o + J * nf + I;
    return h + (G[q] * (1 - a) + G[q + 1] * a) * (1 - b) + (G[q + nf] * (1 - a) + G[q + nf + 1] * a) * b; };
}

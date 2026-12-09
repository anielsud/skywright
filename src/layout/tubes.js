// Tunnels dive (#294, the layout's: the game behind its flag and the bake, world.js). Today's grading (roads.js gradeReal)
// gives a tunnel's road a profile from today's carved terrain; the layout's natural ground (rules.js naturalGround) is
// another, and where the two part (a river bed under the Hudson's tunnels) the layout held the ground over the tube up to its
// crown: ground raised by tens of metres. Instead each tunnel's road dives: its tube's roof at least COVER m under the natural
// ground (a street at grade over it the layout puts about there), as deep as that wherever the grade lets it get there from each portal
// (DIVE_K x its kind's limit: at the limit exactly, the layout's height solve can't meet it). Where the roof can't have that
// cover (by a portal, or a short underpass all along) it's no tube but an open cut, and a street over the cut is a deck (as
// rails.js decksOverRails: roads.js draws it and collides with it at its own height). Ground over a tube is then only ever the
// natural ground or a street (rules.js).
import { TUBE_H, TUBE_SIDE, DECK_DEPTH, DECK_SIDE, FILL_MAX, vergeW } from './rules.js';
import { TWIN_COS } from './twins.js';

export const MAPPED = 6, APPROACH = 120; /* (m in from a mapped mouth where the roof's under the ground) */
// (DATA_SLACK: with the mapped structures (#603 step 4) a mapped tunnel is a tube, and its mouth where it's mapped, wherever its roof
// is no more than this over the measured ground less COVER: the layout's fill over a bare roof (rules.js FILL_MAX) makes it up. The
// measured ground is smoothed over metres, so a portal's headwall, a cliff in the 1 m DEM, comes out a slope a few metres under its lintel)
export const DATA_SLACK = FILL_MAX - 1, DATA_ZONE = 25;
export const COVER = 0.5, MARGIN = 0.25, DIVE_K = 0.85, RUN_MIN = 40, TWIN_D = 15, TUBE_STEP = 10, DECK_PAD = 2, OVER_MIN = 2;
// the grade limits by kind (as bake.js GRADE and GRADE_CITY), and a railway's by class (bake.js RAIL_GRADE)
const GRADE = { highway: 0.18, main: 0.18, street: 0.22 }, GRADE_CITY = { highway: 0.07, main: 0.12, street: 0.2 }, GRADE_OTHER = 0.2;
export const roadGrade = (kind, city) => ((city ? GRADE_CITY : GRADE)[kind] ?? GRADE_OTHER) * DIVE_K;

// one tunnel's profile: ys (its points' heights, portals first and last), S (distance along), cov(k) (the highest its roof may be
// at point k: COVER under the ground or a street over it; aimed MARGIN m deeper, so the layout's ground between the points and
// its quantized heights keep it), G (grade) -> { ys (the dived heights), covered: [bool] }
export function diveProfile(ys, S, cov, G) {
  // (one straight grade from portal to portal, as tunnels are built (#358: today's grading's profile kept inside, with its
  // portals moved, left a ramp at the grade limit just inside a mouth), lowered only where its roof needs the cover)
  const n = ys.length, L = S[n - 1], lin = (k) => ys[0] + (ys[n - 1] - ys[0]) * S[k] / (L || 1), t = ys.map((y, k) => Math.min(k === 0 || k === n - 1 ? y : lin(k), cov(k) - TUBE_H - MARGIN)), out = ys.slice(), covered = new Array(n).fill(false);
  for (let k = 1; k < n - 1; k++) { let env = Infinity; for (let j = 0; j < n; j++) env = Math.min(env, t[j] + G * Math.abs(S[k] - S[j])); // (the highest line within the grade under every point's limit)
    out[k] = Math.max(env, ys[0] - G * S[k], ys[n - 1] - G * (L - S[k])); } // (and no deeper than it can get from either portal)
  for (let k = 0; k < n; k++) covered[k] = out[k] + TUBE_H <= cov(k) + 0.01;
  return { ys: out, covered: tidy(covered, S) };
}
// (the tube's covered points tidied: a dip between two tube stretches, shorter than RUN_MIN m, tube too; a covered stretch
// shorter than RUN_MIN m among uncovered ones, a cut too: no tube a few metres long with portals at both ends)
function tidy(c0, S) { const covered = c0.slice(), n = covered.length, runs = []; for (let k = 0; k < n;) { let e = k; while (e + 1 < n && covered[e + 1] === covered[k]) e++; runs.push([k, e, covered[k]]); k = e + 1; }
  for (const [a, e, c] of runs) { const l = S[e] - S[a]; if (!c && a > 0 && e < n - 1 && l < RUN_MIN && covered[a - 1] && covered[e + 1]) for (let k = a; k <= e; k++) covered[k] = true; }
  for (const [a, e, c] of runs) { const l = S[e] - S[a]; if (c && l < RUN_MIN && (a === 0 || !covered[a - 1]) && (e === n - 1 || !covered[e + 1])) for (let k = a; k <= e; k++) covered[k] = false; }
  return covered;
}

// roads: World.net's (pts [{x, y, z}] (Vector3), tube[], bridge[], jn, terr, wet); g(x, z): the natural ground; city -> stats
// (the roads changed in place: their tubes' profiles, tube[] and bridge[]; points added along a tube every TUBE_STEP m and on a
// street either side of a cut it passes over; inserted: whether any were, so the caller works out the junctions again)
export function diveTubes(roads, g, city, wl = -Infinity, fromData = false, rails = null) { /* (rails: World.real.osm.rails, the mapped structures' decks clear the railways under them: smoothDecks) */ /* (wl: a shore place's water level (rules.js groundGrid): the water over a tunnel is its cover too. fromData: the mapped structures (the measured roads, #603 step 4): the tubes are the mapped tunnels, their portals at the measured ground where they're mapped) */
  const st = { tunnels: 0, dived: 0, cuts: 0, partCut: 0, decks: 0, lowDecks: 0, inserted: false, maxDrop: 0 };
  // (a tunnel's tube carried on along its mapped way from where today's grading put it (8 m of cover, roads.js) for as long
  // as the road is under the natural ground: the dive then decides which of that is a tube (covered) and which an open
  // cut. Today's 8 m left a shallow tunnel (cut-and-cover under a village: Wilderswil's, #358) an open cut metres deep
  // through the streets over it. Not out where the road is over the ground (a gallery on a cliff: the dive would sink the
  // tube to get cover there), nor a way with no tube at all (a building passage, a short underpass))
  for (const rd of roads) { if (!rd.tunnel || rd.closed || !rd.tube?.some(Boolean)) continue; const P = rd.pts, T = rd.tube, n = P.length, under = (i) => P[i].y < g(P[i].x, P[i].z);
    for (let i = 1; i < n; i++) if (T[i - 1] && !T[i] && (under(i) || !rd.cutEnds?.[1])) T[i] = true; /* (towards an end that's mapped (not cut): all of it, its mouth where it's mapped, MAPPED below) */
    for (let i = n - 2; i >= 0; i--) if (T[i + 1] && !T[i] && (under(i) || !rd.cutEnds?.[0])) T[i] = true; }
  const tubeOf = (rd) => rd.tube?.some(Boolean), hadTube = new Set(roads.filter(tubeOf));
  // each road's tube stretches (resampled every TUBE_STEP m), and where one way's tube goes on in another's (OSM splits a long
  // tunnel into ways at its nodes): one tunnel, chained across them (an end where exactly one other stretch ends), its portals only its two real ends
  const parts = [], atNode = new Map();
  for (const rd of hadTube) { if (rd.closed || !rd.pts.every((p) => Number.isFinite(p.y))) continue;
    densify(rd, (i) => rd.tube[i] && rd.tube[i + 1], TUBE_STEP) && (st.inserted = true); const P = rd.pts, J = { get: (i) => Math.round(P[i].x * 2) + ',' + Math.round(P[i].z * 2) }; // (a stretch's end by where it is, to half a metre: OSM's ways share the node)
    for (let a = 0; a + 1 < P.length; a++) { if (!(rd.tube[a] && rd.tube[a + 1])) continue; let e = a + 1; while (e + 1 < P.length && rd.tube[e + 1]) e++;
      const part = { rd, a, e, na: J.get(a), ne: J.get(e), G: roadGrade(rd.kind, city) }; parts.push(part);
      for (const nd of [part.na, part.ne]) if (nd != null) (atNode.get(nd) || atNode.set(nd, []).get(nd)).push(part); a = e; } }
  const used = new Set(), other = (part, nd) => { const L = atNode.get(nd); return nd != null && L && L.length === 2 ? L.find((q) => q !== part) : null; };
  const chains = []; for (const start of [...parts].sort((p, q) => (other(p, p.na) && other(p, p.ne) ? 1 : 0) - (other(q, q.na) && other(q, q.ne) ? 1 : 0))) { if (used.has(start)) continue;
    // (from an end that's a real portal, if it has one; a ring of tubes from wherever)
    let part = start, fwd = !(other(start, start.na) && !other(start, start.ne)); // (its a end a portal (or both ends go on): from a; else from e)
    const pts = []; let G = Infinity;
    while (part && !used.has(part)) { used.add(part); G = Math.min(G, part.G); const idx = []; for (let k = part.a; k <= part.e; k++) idx.push(k); if (!fwd) idx.reverse();
      for (const k of idx) { if (pts.length && k === idx[0]) { pts[pts.length - 1].also.push([part.rd, k]); continue; } pts.push({ rd: part.rd, k, also: [] }); }
      const endNd = fwd ? part.ne : part.na, nx = other(part, endNd); if (!nx || used.has(nx)) break; fwd = nx.na === endNd; part = nx; }
    chains.push({ pts, G }); }
  // (how low a mapped mouth may go: no lower than the road can come down to it at G from the last fixed point on its approach
  // within APPROACH m (a bridge's deck, a junction of three or more ways): a mouth right after a bridge stays at the deck's
  // height, not metres under it with the road between them a step (Lauterbrunnen's twin tunnels at -3,4 off their bridges, #358))
  const nodeAt = new Map(); for (const rd of roads) for (const [i, nd] of rd.jn || []) (nodeAt.get(nd) || nodeAt.set(nd, []).get(nd)).push([rd, i]);
  const approachFloor = (q, G) => { const rd = q.rd, k = q.k, nd = (rd.jn || []).find(([i]) => i === k)?.[1]; if (nd == null) return -Infinity; let lo = -Infinity;
    for (const [r2, i0] of nodeAt.get(nd) || []) { if (r2 === rd || r2.tunnel || r2.minor || r2.kind === 'rail') continue; const P = r2.pts, dir = i0 === 0 ? 1 : i0 === P.length - 1 ? -1 : 0; if (!dir) continue;
      if (r2.bridge?.[i0]) { lo = Math.max(lo, P[i0].y); continue; } /* (a bridge ending at the mouth: the mouth at its deck) */
      let L = 0; for (let i = i0; i + dir >= 0 && i + dir < P.length && L < APPROACH; i += dir) { const j = i + dir, l = Math.hypot(P[j].x - P[i].x, P[j].z - P[i].z); L += l;
        const jn = (r2.jn || []).find(([q]) => q === j), ways = jn ? (nodeAt.get(jn[1]) || []).length : 0;
        if (r2.bridge?.[j] || ways >= 3) { lo = Math.max(lo, P[j].y - G * L); break; } } }
    return lo; };
  const chainS = new Map();
  for (const { pts, G } of chains) { st.tunnels++; const P = (q) => q.rd.pts[q.k], S = [0]; for (let k = 1; k < pts.length; k++) S.push(S[k - 1] + Math.hypot(P(pts[k]).x - P(pts[k - 1]).x, P(pts[k]).z - P(pts[k - 1]).z));
    // (under the natural ground across the tube's whole width (its centre line and each wall, TUBE_SIDE out): a portal only where
    // the ground's over the roof from side to side, not where a hillside falls away across it and the roof comes out of
    // the ground beside the mouth (#358); a street over it the layout puts about there, its graded height today's terrain's, roads.js)
    const cov = (k) => { const p = P(pts[k]), a = P(pts[Math.max(0, k - 1)]), b = P(pts[Math.min(pts.length - 1, k + 1)]), l = Math.hypot(b.x - a.x, b.z - a.z) || 1, o = pts[k].rd.width / 2 + TUBE_SIDE, nx = -(b.z - a.z) / l * o, nz = (b.x - a.x) / l * o;
      const G = (x, z) => { const h = g(x, z); return h >= wl ? h + (fromData ? DATA_SLACK : 0) : wl; }; return /* (the mapped structures': DATA_SLACK more on land, the fill's; none under the water, where nothing fills) */ Math.min(G(p.x, p.z), G(p.x + nx, p.z + nz), G(p.x - nx, p.z - nz), G(p.x + nx / 2, p.z + nz / 2), G(p.x - nx / 2, p.z - nz / 2)) - COVER; }; /* (and halfway out each side: a seawall's slope a metre in a metre, NYC -10,11) */
    // (a mouth where the tunnel's mapped way ends (not where the airport or a stunt site cut it, realworld.js network): the
    // tube runs right out to it, the road there deep enough for the roof to be under the ground MAPPED m in, the approach
    // brought down to it in a cut (bake.js pins it to the tube's end). A cut-and-cover tunnel's cover is thin: what's
    // mapped over it (a railway, a lane) runs over its roof, not into an open cut before a mouth moved in to where the
    // cover's deeper (Wilderswil's, under the station's tracks, #358))
    const mouth = (q) => (q.k === 0 && !q.rd.cutEnds?.[0]) || (q.k === q.rd.pts.length - 1 && !q.rd.cutEnds?.[1]), n = pts.length, ys = pts.map((q) => P(q).y); /* (the way's own end, not cut: its mapped mouth) */
    const mapped = [mouth(pts[0]), mouth(pts[n - 1])];
    if (n > 2) { const j0 = Math.max(1, S.findIndex((s) => s >= MAPPED)), j1 = (() => { let j = n - 2; while (j > 1 && S[n - 1] - S[j] < MAPPED) j--; return j; })();
      if (!fromData) { if (mapped[0]) ys[0] = Math.max(Math.min(ys[0], cov(j0) - TUBE_H - MARGIN), approachFloor(pts[0], G)); if (mapped[1]) ys[n - 1] = Math.max(Math.min(ys[n - 1], cov(j1) - TUBE_H - MARGIN), approachFloor(pts[n - 1], G)); } }
    const r = diveProfile(ys, S, cov, G);
    /* (a tube only where the dive gets its roof under the ground: a short underpass the grade can't take under the street over it stays an open cut, the street a deck, as before) */
    /* (the mapped structures: the DATA_ZONE m in from a mapped mouth a tube whatever the measured ground says there (smoothed over
       metres, the headwall's cliff is a slope; the layout's fill makes the cover up), so the mouth is where it's mapped) */
    if (fromData) { const any = r.covered.some(Boolean), zA = mapped[0] && any, zB = mapped[1] && any; /* (only a tunnel the ground covers somewhere: an underpass with nothing over it but decks or buildings (the Trans-Manhattan's short ones under its platforms) stays an open cut with decks over it) */
      for (let k = 0; k < n; k++) if ((zA && S[k] <= DATA_ZONE) || (zB && S[n - 1] - S[k] <= DATA_ZONE)) { r.covered[k] = true; pts[k].zone = true; } }
    pts.forEach((q, k) => { const y = r.ys[k]; st.maxDrop = Math.max(st.maxDrop, P(q).y - y); for (const [rd, i] of [[q.rd, q.k], ...q.also]) rd.pts[i].y = y; q.cov = r.covered[k]; });
    chainS.set(pts, S); }
  // (tunnels side by side (a twin carriageway's two tubes): a point a tube only where every other tunnel's point within TWIN_D m
  // is too, so one's open cut never runs beside the other's mouth; then again no dip or island shorter than RUN_MIN m)
  { const cvs = twinAnd(chains.map(({ pts }) => ({ S: chainS.get(pts), at: (k) => pts[k].rd.pts[pts[k].k], cov: pts.map((q) => q.cov) })));
    chains.forEach(({ pts }, ci) => { const cv = cvs[ci]; pts.forEach((q, k) => { if (q.zone) cv[k] = true; }); /* (a mapped mouth's zone stays a tube whatever its twin's is) */ pts.forEach((q, k) => { for (const [rd, i] of [[q.rd, q.k], ...q.also]) rd.tube[i] = cv[k]; });
      if (!cv.some(Boolean)) st.cuts++; else { st.dived++; if (cv.some((c) => !c)) st.partCut++; } }); }
  // (a street at grade over a stretch that's now an open cut, OVER_MIN m or more over it: a deck there, DECK_PAD m past the cut's edge)
  // (the mouths where the ground meets the crown: before the decks, so a street over the stretch a mouth moved in from gets one, #358)
  headwalls(roads, g, st, false, roads, fromData ? DATA_SLACK : 0, fromData ? { wl, city } : null);
  const segs = segIndex(roads.filter((s) => s.kind !== 'rail' && !s.minor && !hadTube.has(s))); // (a street: a way off the street network crosses as it is)
  for (const rd of hadTube) { const P = rd.pts, hw = rd.width / 2; /* (every stretch of a tunnel's way that's an open cut: the dive's, and where a mouth moved in) */
    for (let k = 0; k + 1 < P.length; k++) { if (rd.tube[k] && rd.tube[k + 1]) continue; const p = P[k], q = P[k + 1];
      const done = new Set(); for (const [s, i] of segs(p, q)) { if (done.has(s)) continue; const Q = s.pts; { /* (one deck per street per cut segment: its indices change with it) */ if (s.bridge?.[i] && s.bridge?.[i + 1]) continue; if (s.tube?.[i] && s.tube?.[i + 1]) continue;
          const X = cross(p, q, Q[i], Q[i + 1]); if (!X) continue; if ([Q[i], Q[i + 1]].some((e) => Math.hypot(e.x - p.x, e.z - p.z) < 0.5 || Math.hypot(e.x - q.x, e.z - q.z) < 0.5)) continue; /* (a way that only touches it (an approach at the tunnel's own node): not over it, #358) */ const yc = Q[i].y + (Q[i + 1].y - Q[i].y) * X.u, yr = p.y + (q.y - p.y) * X.t; if (yc - yr < OVER_MIN) continue;
          // (the street's points either side of the cut, its half width and DECK_PAD m out: inserted if its segment is longer)
          const l = Math.hypot(Q[i + 1].x - Q[i].x, Q[i + 1].z - Q[i].z), sinA = Math.max(0.3, X.sin), half = (hw + DECK_PAD) / sinA, u0 = X.u - half / l, u1 = X.u + half / l;
          if (!s.bridge) s.bridge = new Array(s.pts.length).fill(false);
          let i0 = i, i1 = i + 1; if (u1 < 1 - 1e-3) { insertAt(s, i + 1, u1, i); st.inserted = true; } if (u0 > 1e-3) { insertAt(s, i + 1, u0 / (u1 < 1 - 1e-3 ? u1 : 1), i); st.inserted = true; i0 = i + 1; i1 = i + 2; }
          s.bridge[i0] = s.bridge[i1] = true; st.decks++; if (yc - yr < TUBE_H) st.lowDecks++; segs.dirty(s); done.add(s); } } } }
  roadOverRoad(roads, st);
  clearDecks(roads, st, fromData, g, rails);
  twinDecks(roads, st, fromData);
  straightenMouths(roads, g, st);
  approachDecks(roads, st);
  return st;
}
// A road crossing over another OVER_ROAD m or more above it where OpenStreetMap maps neither a bridge nor a tunnel there (a
// highway on its embankment over a main road's bridge's end, Lauterbrunnen -19,22): a deck there, the upper road's half width
// of the lower and DECK_PAD m past it either side, as over a tunnel's open cut above. Not so the ground over the lower road
// meets the upper's surface, a cliff of road over road, #358
export const OVER_ROAD = 2, SPAN_PAD = 4; // (SPAN_PAD: m a deck reaches past the verge of the way under it: its footing set back off that road, #358 0,-4) // (from 2 m: below it a crossing can't be a bridge without large regrades, listed for review, bake.js crossings)
// the clearance a way needs under a deck over it (m, from the deck's underside), by the way under's kind; and the share of a
// shortfall the deck rises by (the rest the way under dips, bake.js deckCeil), #358
export const CLEAR_UNDER = { highway: 4.5, main: 4.5, street: 4, minor: 2.5 }, RAISE_SHARE = 0.5;
export const clearUnder = (r) => (r.minor ? CLEAR_UNDER.minor : CLEAR_UNDER[r.kind] ?? CLEAR_UNDER.street);
// the deck on road s over a crossing at u along its segment i: half m of it either way along s (a point added where that
// falls inside a segment), every point between a bridge's; across as many of s's segments as that takes (a mapped deck 6 m
// long over a street 8 m across, #358 -2,-1) -> whether a point was added
function span(s, i, u, half, next) { const P = s.pts; let added = false, a = i, b = i + 1;
  // (on along road r from index k the way dir, rem m more: its points bridge's, a point added where it stops; past the road's end
  // on into the one road that goes on from there (next: OSM splits a bridge's approach off at the deck's end))
  const go = (r, k, dir, rem, hop = 0) => { const Q = r.pts; if (!r.bridge) r.bridge = new Array(Q.length).fill(false); r.bridge[k] = true;
    while (rem > 1e-3) { const k2 = k + dir; if (k2 < 0 || k2 >= Q.length) { const o = hop < 3 && next ? next(r, k) : null; if (o) go(o[0], o[1], o[1] === 0 ? 1 : -1, rem, hop + 1); return; }
      const l = Math.hypot(Q[k2].x - Q[k].x, Q[k2].z - Q[k].z); if (l <= rem + 0.05) { k = k2; r.bridge[k] = true; rem -= l; continue; }
      if (dir > 0) { insertAt(r, k + 1, rem / l, k); r.bridge[k + 1] = true; } else { insertAt(r, k, 1 - rem / l, k - 1); r.bridge[k] = true; } added = true; return; } };
  const li = Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); go(s, i + 1, 1, half - (1 - u) * li); go(s, i, -1, half - u * li);
  return added; }
// whether road s has a mapped bridge point within DECK_NEAR m along it of u on its segment i (OSM's short deck a few metres off
// where a street actually crosses under it: the second carriageway's at -2,-1, #358)
export const DECK_NEAR = 15;
function nearDeck(s, i, u) { const P = s.pts, B = s.bridge; if (!B) return false; const L = (k) => Math.hypot(P[k + 1].x - P[k].x, P[k + 1].z - P[k].z);
  let d = (1 - u) * L(i); for (let k = i + 1; k < P.length && d <= DECK_NEAR; k++) { if (B[k]) return true; if (k + 1 < P.length) d += L(k); }
  d = u * L(i); for (let k = i; k >= 0 && d <= DECK_NEAR; k--) { if (B[k]) return true; if (k > 0) d += L(k - 1); } return false; }
function roadOverRoad(roads, st) { st.overRoad = 0; const way = (r) => r.kind !== 'rail' && !r.minor && !r.closed, segs = segIndex(roads.filter(way));
  const endAt = new Map(), P2 = (p) => Math.round(p.x * 2) + ',' + Math.round(p.z * 2); for (const r of roads) { if (!way(r)) continue; for (const k of [0, r.pts.length - 1]) { const key = P2(r.pts[k]); (endAt.get(key) || endAt.set(key, []).get(key)).push([r, k]); } }
  const next = (r, k) => { const o = (endAt.get(P2(r.pts[k])) || []).filter(([q]) => q !== r); return o.length === 1 ? o[0] : null; }; /* (the one road that goes on from r's end k: at a junction, none) */
  for (const rd of roads) { if (!way(rd)) continue; const P = rd.pts, hw = rd.width / 2;
    for (let k = 0; k + 1 < P.length; k++) { if (rd.tube?.[k] && rd.tube?.[k + 1]) continue; const p = P[k], q = P[k + 1];
      const done = new Set(); for (const [s, i] of segs(p, q)) { if (s === rd || done.has(s)) continue; const Q = s.pts; if (s.tube?.[i] && s.tube?.[i + 1]) continue; /* (a mapped deck there too: lengthened to the span if it's short, #358 -2,-1's 6 m decks over a street) */
        const X = cross(p, q, Q[i], Q[i + 1]); if (!X) continue; if ([Q[i], Q[i + 1]].some((e) => Math.hypot(e.x - p.x, e.z - p.z) < 0.5 || Math.hypot(e.x - q.x, e.z - q.z) < 0.5)) continue;
        const yc = Q[i].y + (Q[i + 1].y - Q[i].y) * X.u, yr = p.y + (q.y - p.y) * X.t, mapped = !!(s.bridge?.[i] && s.bridge?.[i + 1]) || nearDeck(s, i, X.u); if (rd.bridge?.[k] && rd.bridge?.[k + 1]) continue; if (mapped ? yc < yr - 0.5 : yc - yr < OVER_ROAD) continue; /* (a mapped bridge over it: spanned whatever today's grading put them at (the World graded a highway's bridge level with the street under it, -2,-1); a new deck only 2 m and more over it) */ /* (the way under on a deck of its own there: not under this one) */
        const sinA = Math.max(0.3, X.sin), half = (hw + (rd.pave || vergeW(rd)) + SPAN_PAD) / sinA + (s.width / 2 + DECK_SIDE) * Math.sqrt(1 - sinA * sinA) / sinA; /* (its verge or pavement under the deck too: the way's whole width; and at an angle the deck's own edges reach that much further along it, #358 -2,-1) */
        if (!s.bridge) s.bridge = new Array(s.pts.length).fill(false);
        span(s, i, X.u, half, next) && (st.inserted = true); st.overRoad++; segs.dirty(s); done.add(s); } } }
}
// Each road's deck (a run of bridge points) over a way crossing under it short of that way's clearance (clearUnder, from the
// deck's underside, DECK_DEPTH under its surface): the whole deck raised by RAISE_SHARE of the worst shortfall (the way under
// dips the rest, held under the deck in the layout's solve, bake.js deckCeil); its approaches ramp to it there, #358 0,-4's
// main road 1.7 m under a highway's deck
function clearDecks(roads, st, fromData = false, g = null, rails = null) { st.decksRaised = 0; st.raiseMax = 0; /* (fromData: the mapped structures' decks, #603 step 4: raised only where a way under needs it, deckEnvelope) */ const way = (r) => r.kind !== 'rail' && !r.closed, segs = segIndex(roads.filter(way));
  // (each deck: its runs of bridge points joined end to end across ways (span() carries a short mapped deck on into the next
  // OSM way): raised as one. Per way, the mapped piece went up and its extension on the next way stayed down, a 2.6 m step
  // across the carriageway at each end, #358 -2,-1 pin 1)
  const runs = [], P2 = (p) => Math.round(p.x * 2) + ',' + Math.round(p.z * 2), at = new Map();
  for (const s of roads) { if (!way(s) || !s.bridge?.some(Boolean)) continue; const Q = s.pts, n = Q.length;
    for (let a = 0; a + 1 < n; a++) { if (!(s.bridge[a] && s.bridge[a + 1])) continue; let b = a + 1; while (b + 1 < n && s.bridge[b + 1]) b++; const R = { s, a, b, up: null }; runs.push(R); for (const e of [a, b]) { const key = P2(Q[e]); (at.get(key) || at.set(key, []).get(key)).push(R); } a = b; } }
  const yEnd = (R, key) => { const Q = R.s.pts; return P2(Q[R.a]) === key ? Q[R.a].y : Q[R.b].y; }; /* (a run's end's height at that node) */
  const top = (R) => { while (R.up) R = R.up; return R; }; for (const [key, L] of at) for (let i = 1; i < L.length; i++) { if (Math.abs(yEnd(L[0], key) - yEnd(L[i], key)) > LEVEL_DY) continue; const A = top(L[0]), B = top(L[i]); if (A !== B) B.up = A; } /* (one deck only where they meet at one height: a stacked interchange's decks share a node at different levels, OSM, #358 NYC -16,-9) */
  const decks = new Map(); for (const R of runs) { const T = top(R); (decks.get(T) || decks.set(T, []).get(T)).push(R); }
  const endsAt = new Map(); for (const r of roads) { if (r.kind === 'rail' || r.closed) continue; for (const k of [0, r.pts.length - 1]) { const p = r.pts[k], key = Math.floor(p.x) * 1e6 + Math.floor(p.z); (endsAt.get(key) || endsAt.set(key, []).get(key)).push([r, k]); } }
  if (fromData) { smoothDecks(roads, st, decks, segs, P2, endsAt, g, rails); return; }
  for (const D of decks.values()) { if (D.some((R) => R.s.baked)) continue; const own = new Set(D.map((R) => R.s)); let raise = 0;
    for (const { s, a, b } of D) { const Q = s.pts; for (let i = a; i < b; i++) for (const [r, k] of segs(Q[i], Q[i + 1])) { if (own.has(r) || (r.bridge?.[k] && r.bridge?.[k + 1]) || (r.tube?.[k] && r.tube?.[k + 1])) continue; const P = r.pts, X = cross(Q[i], Q[i + 1], P[k], P[k + 1]); if (!X) continue;
      if ([P[k], P[k + 1]].some((e) => Math.hypot(e.x - Q[i].x, e.z - Q[i].z) < 0.5 || Math.hypot(e.x - Q[i + 1].x, e.z - Q[i + 1].z) < 0.5)) continue; /* (a way meeting it at a point of both: its approach, not under it) */
      const yd = Q[i].y + (Q[i + 1].y - Q[i].y) * X.t, yl = P[k].y + (P[k + 1].y - P[k].y) * X.u; if (yd < yl - 0.5) continue; /* (a way crossing under the deck: under it whatever today's grading put it at; one over it isn't) */ const short = yl + clearUnder(r) + DECK_DEPTH - yd; if (short > raise) raise = short; } }
    if (raise <= 0.05) continue; const d = raise * RAISE_SHARE, moved = new Set(); st.decksRaised++; st.raiseMax = Math.max(st.raiseMax, d);
    for (const { s, a, b } of D) for (let k = a; k <= b; k++) if (!moved.has(s.pts[k])) { moved.add(s.pts[k]); s.pts[k].y += d; }
    /* (and every road's end at the deck's outer ends (its approach, another OSM way): raised with it, so the deck's end and the road on from it meet; the solve ramps the rest, #358 -4,10's 2.9 m step) */
    const ends = []; for (const { s, a, b } of D) for (const e of [a, b]) if (at.get(P2(s.pts[e])).filter((R) => top(R) === top(D[0])).length === 1) ends.push(s.pts[e]);
    for (const E of ends) { const i0 = Math.floor(E.x), j0 = Math.floor(E.z); for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const [r, k] of endsAt.get(i * 1e6 + j) || []) { const p = r.pts[k]; if (!moved.has(p) && Math.hypot(p.x - E.x, p.z - E.z) < 0.5 && !(r.bridge?.[k]) && Math.abs(p.y - (E.y - d)) <= LEVEL_DY) { moved.add(p); p.y += d; } /* (a road at the deck's end at its height: one at another level there (another deck's, a stacked interchange) stays, NYC -16,-9) */ } } } /* (the roads' ends from an index by the metre: every road in the place, per deck end, took 47 s of New York's load, #358) */
}
// Twin carriageways bridged as one (#358): a deck on one of two opposite one-ways side by side (twins.js) bridges the other
// over the same stretch, at the deck's heights. Each was given its own deck from where it alone crossed the way under: at an
// oblique crossing the two came out metres apart along the road, one carriageway on its deck beside the other still on its
// approach, the deck's side and parapet standing in its lane (-2,-1 pin 11). Marked from each one's deck as it was, so the
// two end up bridged over the union; their ends then fall at the same place along the pair
// The mapped structures' decks (#603 step 4: the measured roads): the way under a deck is at its measured roadbed, so the deck
// clears it, not the two meeting halfway (clearDecks' RAISE_SHARE, which held South St metres under the ground under the FDR
// viaduct). What's under a deck: every way crossing under it, a way along it under its carriageway (on a lower OSM layer: the
// FDR's layer 1 over South St's 0, whatever their graded heights; on its own, UNDER_DY m or more under it), and a deck on a
// lower layer (a stacked interchange's ramps: each over the ones under it, the decks raised lowest layer first). Each deck (its
// runs joined end to end, clearDecks) is raised by the upper envelope of what each of those needs (its height, clearance and
// DECK_DEPTH, less the deck's there), falling off at the ramp grade (RAMP_G) along the deck's runs: a long viaduct rises only
// where it must, not as one piece. A suspended span's points (a baked deck's span, bake.py bridge_profiles) stay put and the
// envelope tapers to nothing at them, so its neighbours meet it; a deck's outer end raised: the road on from it too.
const UNDER_DY = 2, SIDE_OVER = 0.2; /* (m: a way along a deck on its own layer this far under it is under it; their carriageways overlapping by SIDE_OVER, bake.js SIDE_OVERLAP) */
function deckEnvelope(roads, st, decks, segs, at, top, P2, endsAt) {
  const lay = (r) => (Number.isFinite(r.layer) && r.layer !== 0 ? r.layer : r.bridge?.some(Boolean) ? 1 : 0), order = [...decks.values()].map((D) => ({ D, L: Math.min(...D.map((R) => lay(R.s))) })).sort((p, q) => p.L - q.L);
  const byNode = new Map(); for (const r of roads) for (const [, nd] of r.jn || []) (byNode.get(nd) || byNode.set(nd, []).get(nd)).push(r);
  for (const { D, L } of order) { if (D.every((R) => R.s.baked && R.s.span?.some(Boolean))) continue; const own = new Set(D.map((R) => R.s));
    const joined = new Set(); for (const { s, a, b } of D) for (const [j, nd] of s.jn || []) if (j >= a && j <= b) for (const r of byNode.get(nd) || []) joined.add(r); /* (a way joining the deck (its approach, a ramp onto it): not under it) */
    // (the deck as a graph: its points, those of its runs at one spot one node)
    const id = new Map(), at2 = [], adj = [], fixed = [], src = []; const node = (p, baked) => { const k = P2(p); let v = id.get(k); if (v === undefined) { v = at2.length; id.set(k, v); at2.push([]); adj.push([]); fixed.push(false); src.push(0); } if (!at2[v].includes(p)) at2[v].push(p); if (baked) fixed[v] = true; return v; };
    let G = Infinity; for (const { s, a, b } of D) { G = Math.min(G, RAMP_G[s.kind] ?? RAMP_G.other); const sp = (i) => !!(s.baked && s.span?.[i]) || !s.mapped; /* (fixed: a suspended span's points, and a deck the network added on a way OSM maps no bridge on (over a cut, a road): the envelope tapers to nothing there) */ let u = node(s.pts[a], sp(a)); for (let i = a + 1; i <= b; i++) { const v = node(s.pts[i], sp(i)), l = Math.hypot(s.pts[i].x - s.pts[i - 1].x, s.pts[i].z - s.pts[i - 1].z); adj[u].push([v, l]); adj[v].push([u, l]); u = v; } }
    const need = (s, i, m) => { const v = id.get(P2(s.pts[i])); if (m > src[v]) src[v] = m; };
    for (const { s, a, b } of D) { const Q = s.pts, hw = s.width / 2;
      // (ways crossing under it)
      for (let i = a; i < b; i++) for (const [r, k] of segs(Q[i], Q[i + 1])) { if (own.has(r) || (r.tube?.[k] && r.tube?.[k + 1])) continue; const deck = !!(r.bridge?.[k] && r.bridge?.[k + 1]); if (deck && !(lay(r) < L)) continue;
        const P = r.pts, X = cross(Q[i], Q[i + 1], P[k], P[k + 1]); if (!X) continue;
        if ([P[k], P[k + 1]].some((e) => Math.hypot(e.x - Q[i].x, e.z - Q[i].z) < 0.5 || Math.hypot(e.x - Q[i + 1].x, e.z - Q[i + 1].z) < 0.5)) continue; /* (a way meeting it at a point of both: its approach) */
        const yd = Q[i].y + (Q[i + 1].y - Q[i].y) * X.t, yl = P[k].y + (P[k + 1].y - P[k].y) * X.u; if (!deck && yd < yl - 0.5) continue; /* (at grade: under it whatever its height; one over it isn't. A lower layer's deck: under it) */
        const short = yl + clearUnder(r) + DECK_DEPTH - yd; if (short > 0.05) need(s, X.t < 0.5 ? i : i + 1, short); }
      // (ways along it under its carriageway)
      for (let i = a; i <= b; i++) { const p = Q[i], R = hw + 9, yd = p.y; let worst = 0;
        for (const [r, k] of segs({ x: p.x - R, z: p.z - R }, { x: p.x + R, z: p.z + R })) { if (own.has(r) || joined.has(r) || r.kind === 'rail' || (r.tube?.[k] && r.tube?.[k + 1])) continue; const deck = !!(r.bridge?.[k] && r.bridge?.[k + 1]); if (deck && !(lay(r) < L)) continue; const lower = lay(r) < L;
          const A = r.pts[k], B = r.pts[k + 1], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.z - A.z) * dz) / L2)), d = Math.hypot(p.x - A.x - dx * t, p.z - A.z - dz * t);
          if (d >= hw + r.width / 2 - SIDE_OVER) continue; const yl = A.y + (B.y - A.y) * t; if (!lower && yd - yl < UNDER_DY) continue; if (yl > yd + 0.5) continue; worst = Math.max(worst, yl + clearUnder(r) + DECK_DEPTH - yd); }
        if (worst > 0.05) need(s, i, worst); } }
    const n = at2.length; if (!src.some((m) => m > 0)) continue;
    // (the envelope: each node's raise the most any need asks less G a metre along the deck; capped at G a metre from a fixed node)
    const env = (init, better) => { const val = init.slice(), done = new Uint8Array(n); for (;;) { let u = -1; for (let v = 0; v < n; v++) if (!done[v] && Number.isFinite(val[v]) && (u < 0 || better(val[v], val[u]))) u = v; if (u < 0) break; done[u] = 1;
      for (const [v, l] of adj[u]) { const c = better === MAXF ? val[u] - G * l : val[u] + G * l; if (!done[v] && (!Number.isFinite(val[v]) || better(c, val[v]))) val[v] = c; } } return val; };
    const up = env(src.map((m) => (m > 0 ? m : -Infinity)), MAXF), cap = fixed.some(Boolean) ? env(fixed.map((f) => (f ? 0 : Infinity)), MINF) : new Array(n).fill(Infinity);
    let any = 0; const moved = new Set();
    for (let v = 0; v < n; v++) { if (fixed[v]) continue; const d = Math.min(Math.max(0, up[v]), cap[v]); if (d <= 0.005) continue; any = Math.max(any, d);
      for (const p of at2[v]) if (!moved.has(p)) { moved.add(p); p.y += d; }
      /* (a deck's outer end (no other run of it goes on from there): the road on from it raised with it) */
      if (adj[v].length === 1) { const E = at2[v][0], i0 = Math.floor(E.x), j0 = Math.floor(E.z);
        for (let x = i0 - 1; x <= i0 + 1; x++) for (let z = j0 - 1; z <= j0 + 1; z++) for (const [r, k] of endsAt.get(x * 1e6 + z) || []) { const p = r.pts[k]; if (!moved.has(p) && Math.hypot(p.x - E.x, p.z - E.z) < 0.5 && !(r.bridge?.[k]) && Math.abs(p.y - (E.y - d)) <= LEVEL_DY) { moved.add(p); p.y += d; } } } }
    if (any) { st.decksRaised++; st.raiseMax = Math.max(st.raiseMax, any); } }
}
const MAXF = (a, b) => a > b, MINF = (a, b) => a < b;
// The mapped structures' decks, one smooth profile each (#603 step 4c, the measured roads; in place of deckEnvelope's humps,
// local raises falling off at the ramp grade: a vertical curve of ~0.01-0.03 /m where a highway deck is built to ~0.0003).
// Each deck (its runs joined end to end at one level, clearDecks) and its twin carriageway's (opposite one-ways side by side on
// one OSM layer) is fitted as one: the least-squares curve, its bending (the squared curvature along it, stiffer the bigger
// the road: DK_LEN, the length it smooths over) against
//  - the LiDAR's deck surface where the survey measured it (structures.json "decks", tools/roads/dsm_decks.py: rd.deckM);
//  - at an outer end where a road on the ground goes on: the measured roadbed there (the median of the natural ground across
//    the approach's carriageway a few metres out), so the deck meets its approach at the approach's own height;
//  - its twin's surface beside it (one carriageway's two decks at one height, not metres apart);
//  - the network's heights, a little (a deck with neither: where today's grading put it, smoothed);
// held at or over what it must clear, never the other way: every way crossing under it (a road at its measured roadbed, not
// lowered to fit), a road along it under its carriageway, a lower OSM layer's deck (fitted first) and each open railway under
// it (its bed's floor: the lowest of the natural ground across it) by the clearance and DECK_DEPTH. The bounds are an active
// set: a station under its bound held there and the rest fitted again, so the curve passes over the clearance minima.
// A suspended span (a landmark bridge's baked deck) and a deck the network added (over a cut, not OSM's) stay where they are.
export const DK_SIG_L = 0.3, DK_SIG_E = 0.05, DK_SIG_T = 0.05, DK_PRIOR = 0.05, DK_LEN = { highway: 30, main: 20, street: 8, other: 8 }, DK_FLAT = 5, DK_LMIN = 4, DK_NEAR = 3, DK_OFF_MAX = 15, DK_OFF_NEAR = 8, DK_OFF_HIGH = 12, /* (a station over DK_OFF_NEAR m off the network's deck only where it's under DK_OFF_HIGH m over the ground: a deck the network put 11 m low over the TMX trench, not the Helmsley Building's roof over the Park Ave viaduct, 14 m over the street) */ DK_APPROACH = 4, DK_UNDER = 0.3, DK_LEVEL = 8, DK_END_PAD = 8, DK_END_LEVEL = 1.5, DK_END_NEAR = 15, DK_END_FAR = 80, DK_END_G = 0.04, DK_CAP_G = 0.05, DK_SPAN = 300, DK_TWIN_MIN = 1.5, DK_TWIN_DY = 3, DK_OFF_SPAN = 30, DK_MED = 35, DK_MED_DY = 3, DK_STACK = 8, DK_G = { highway: 0.05, main: 0.07, street: 0.1 }, DK_ALONG_DY = 1, DK_OVER = 0.5, RAIL_CLEAR = 4.8, RAIL_PAD = 0.3;
const RAIL_BED_HW = [2.1, 2, 1.8, 1.6, 1.5]; /* (a railway's bed half width by class: bake.js RAIL_HW) */
function smoothDecks(roads, st, decks, segs, P2, endsAt, g, rails) {
  st.decksSmoothed = 0; st.deckMoveMax = 0; st.deckLidar = 0; st.deckHeld = 0; st.twinTied = 0;
  const lay = (r) => (Number.isFinite(r.layer) && r.layer !== 0 ? r.layer : r.bridge?.some(Boolean) ? 1 : 0);
  const byNode = new Map(); for (const r of roads) for (const [, nd] of r.jn || []) (byNode.get(nd) || byNode.set(nd, []).get(nd)).push(r);
  const med = (a) => { const b = a.filter((y) => y === y).sort((p, q) => p - q); return b.length ? (b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : NaN; };
  const bedAt = (x, z, ux, uz, hw, low) => { const ys = []; for (const t of [-2, 0, 2]) for (let q = 0; q < 5; q++) { const o = hw * (q / 2 - 1); ys.push(g(x + ux * t - uz * o, z + uz * t + ux * o)); } return low ? Math.min(...ys.filter((y) => y === y)) : med(ys); }; /* (a road's measured roadbed: the median across its carriageway; a railway's floor: the lowest across its bed, never a blurred mean) */
  const RC = 25, rgrid = new Map(); for (const [, br, f, cls = 0, tun = 0] of rails || []) { if (br || tun) continue; for (let k = 0; k + 3 < f.length; k += 2) { const sg = [f[k], f[k + 1], f[k + 2], f[k + 3], RAIL_BED_HW[cls] ?? 2];
    for (let i = Math.floor(Math.min(sg[0], sg[2]) / RC); i <= Math.floor(Math.max(sg[0], sg[2]) / RC); i++) for (let j = Math.floor(Math.min(sg[1], sg[3]) / RC); j <= Math.floor(Math.max(sg[1], sg[3]) / RC); j++) (rgrid.get(i * 100003 + j) || rgrid.set(i * 100003 + j, []).get(i * 100003 + j)).push(sg); } }
  /* (the survey's stations of every deck, by OSM layer: a lower level the survey can't see (the GWB's under its upper one) stacked DK_STACK m
     under the one over it) */
  const SC = 20, sgrid = new Map(); for (const r of roads) { const M = r.deckM; if (!M) continue; for (let q = 0; q + 2 < M.length; q += 3) { if (!(M[q + 2] === M[q + 2])) continue; const key = Math.floor(M[q] / SC) * 100003 + Math.floor(M[q + 1] / SC); (sgrid.get(key) || sgrid.set(key, []).get(key)).push([M[q], M[q + 1], M[q + 2], lay(r), r.width / 2]); } }
  const over = (p, L0, hw) => { let best = null, bd = Infinity; for (let i = Math.floor(p.x / SC) - 1; i <= Math.floor(p.x / SC) + 1; i++) for (let j = Math.floor(p.z / SC) - 1; j <= Math.floor(p.z / SC) + 1; j++) for (const t of sgrid.get(i * 100003 + j) || []) { if (t[3] <= L0) continue; const d = Math.hypot(t[0] - p.x, t[1] - p.z); if (d < hw + t[4] - SIDE_OVER && d < bd) { bd = d; best = t[2]; } } return best; };
  // (each deck as a graph: its points, those of its runs at one spot one node)
  const G = []; for (const D of decks.values()) { if (D.every((R) => R.s.baked && R.s.span?.some(Boolean))) continue;
    const id = new Map(), at2 = [], adj = [], fixed = [], kinds = new Set(); const node = (p, fx) => { const k = P2(p); let v = id.get(k); if (v === undefined) { v = at2.length; id.set(k, v); at2.push([]); adj.push([]); fixed.push(false); } if (!at2[v].includes(p)) at2[v].push(p); if (fx) fixed[v] = true; return v; };
    for (const { s, a, b } of D) { kinds.add(s.kind); const surveyed = (!!s.deckM && s.deckM.some((v, j) => j % 3 === 2 && v === v)) || (s.baked && s.pts.some((p, i) => i % 4 === 0 && over(p, lay(s), s.width / 2) != null)), fx = (i) => !!(s.baked && s.span?.[i]) && !surveyed; /* (a deck the network added (over a cut, a railway's bed) fitted with the rest: its ends on the streets either side; a suspended span the survey measured too (bake.py's profile is a ramp from the ground at its ends at 4.5% up to the table's deck: the GWB's 20 m under the LiDAR at the Manhattan tower), its landmark's towers and cables on the drawn deck, bridgeDetail.js deckFn) */ let u = node(s.pts[a], fx(a)); for (let i = a + 1; i <= b; i++) { const v = node(s.pts[i], fx(i)), l = Math.hypot(s.pts[i].x - s.pts[i - 1].x, s.pts[i].z - s.pts[i - 1].z); if (v !== u) { adj[u].push([v, l]); adj[v].push([u, l]); } u = v; } }
    const len = kinds.has('highway') ? DK_LEN.highway : kinds.has('main') ? DK_LEN.main : kinds.has('street') ? DK_LEN.street : DK_LEN.other;
    const nl = at2.map((ps) => Math.max(...D.filter(({ s }) => ps.some((p) => s.pts.includes(p))).map(({ s }) => lay(s)))); /* (each node's OSM layer: the highest of the runs through it) */
    G.push({ D, L: Math.min(...D.map((R) => lay(R.s))), id, at2, adj, fixed, len, up: null, twins: [], nl }); }
  // (twins: decks OSM maps, on one layer, side by side and parallel (a dual carriageway's two, or two branches of one joined deck, lane by
  // lane): tied, so one carriageway's decks stand at one height)
  const box = (q) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, w = 0; for (const { s, a, b } of q.D) { w = Math.max(w, s.width); for (let i = a; i <= b; i++) { const p = s.pts[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } } return { x0, x1, z0, z1, w }; };
  const top = (q) => { while (q.up) q = q.up; return q; }, cand = G; for (const q of cand) q.bx = box(q);
  for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) { const A = cand[i], B = cand[j], ra = (A.bx.w + B.bx.w) / 2 + TWIN_SLACK; if (A.L !== B.L || A.bx.x0 > B.bx.x1 + ra || B.bx.x0 > A.bx.x1 + ra || A.bx.z0 > B.bx.z1 + ra || B.bx.z0 > A.bx.z1 + ra) continue;
    const ties = twinTies(A, B, ra); if (!ties.length) continue; A.twins.push([B, ties]); const ta = top(A), tb = top(B); if (ta !== tb) tb.up = ta; }
  for (const q of cand) { const ties = twinTies(q, q, q.bx.w + TWIN_SLACK); if (ties.length) q.twins.push([q, ties]); }
  const groups = new Map(); for (const q of G) { const t = top(q); (groups.get(t) || groups.set(t, []).get(t)).push(q); }
  const order = [...groups.values()].sort((p, q) => Math.min(...p.map((d) => d.L)) - Math.min(...q.map((d) => d.L)));
  for (const grp of order) {
    const base = new Map(); let n = 0; for (const q of grp) { base.set(q, n); n += q.at2.length; }
    const y0 = new Float64Array(n), lb = new Float64Array(n).fill(-Infinity), fx = new Uint8Array(n), terms = [], tL = new Float64Array(n).fill(NaN), cap = new Float64Array(n).fill(Infinity), tE = new Float64Array(n).fill(NaN);
    for (const q of grp) { const o = base.get(q); q.at2.forEach((ps, v) => { y0[o + v] = ps[0].y; if (q.fixed[v]) fx[o + v] = 1; }); }
    for (const q of grp) { const o = base.get(q), { D, L, at2, adj } = q, own = new Set(D.map((R) => R.s)), lam = q.len ** 4 / (5 * DK_SIG_L * DK_SIG_L);
      const joined = new Set(); for (const { s, a, b } of D) for (const [j, nd] of s.jn || []) if (j >= a && j <= b) for (const r of byNode.get(nd) || []) joined.add(r);
      const need = (v, m) => { if (m > lb[o + v]) lb[o + v] = m; };
      const ds = (v) => Math.max(1, adj[v].reduce((t, [, l]) => t + l, 0) / 2);
      // (the bending: at each node, each pair of its neighbours running on through it, the curvature 2 (y - the chord's) / (la lb) squared over (la + lb) / 2)
      for (let v = 0; v < at2.length; v++) { const p = at2[v][0]; for (let i = 0; i < adj[v].length; i++) for (let j = i + 1; j < adj[v].length; j++) { const [a, la0] = adj[v][i], [b, lb0] = adj[v][j], pa = at2[a][0], pb = at2[b][0];
        const cs = ((pa.x - p.x) * (pb.x - p.x) + (pa.z - p.z) * (pb.z - p.z)) / ((la0 || 1) * (lb0 || 1)); if (cs > -0.7) continue; const la = Math.max(DK_LMIN, la0), lb2 = Math.max(DK_LMIN, lb0);
        const ta = Math.max(0.01, la0), tb = Math.max(0.01, lb0); terms.push([[o + v, o + a, o + b], [1, -tb / (ta + tb), -ta / (ta + tb)], 0, lam * (2 / (la * lb2)) ** 2 * (la + lb2) / 2]); } } /* (the chord through the neighbours at their true distances, only the weight's floored at DK_LMIN: a node 0.1 m from the deck's end on the chord with it, not on a line through a point DK_LMIN m off (a 0.24 m step in 0.1 m at the Cross Bronx ramp's end)) */
      for (let v = 0; v < at2.length; v++) { terms.push([[o + v], [1], y0[o + v], DK_PRIOR * ds(v)]); for (const [u, l] of adj[v]) if (u > v) terms.push([[o + v, o + u], [1, -1], 0, DK_FLAT / Math.max(DK_LMIN, l)]); } /* (and a little membrane: a branch with nothing to fit carries on level from where it leaves, not at the network's height) */
      // (the LiDAR's surface; within DK_SPAN m along the deck of a suspended span (a landmark bridge's baked deck, which stays) weighed less and
      // less towards it, so the approach meets the span where it is: the survey sees the GWB's upper level over the span's)
      const dSpan = new Float64Array(at2.length).fill(Infinity); { const todo = []; for (let v = 0; v < at2.length; v++) if (q.fixed[v]) { dSpan[v] = 0; todo.push(v); } while (todo.length) { let bi = 0; for (let i = 1; i < todo.length; i++) if (dSpan[todo[i]] < dSpan[todo[bi]]) bi = i; const u = todo.splice(bi, 1)[0]; for (const [w2, l] of adj[u]) if (dSpan[u] + l < dSpan[w2]) { dSpan[w2] = dSpan[u] + l; todo.push(w2); } } }
      const raw = new Float64Array(at2.length).fill(NaN), spanOf = new Uint8Array(at2.length); for (let v = 0; v < at2.length; v++) { for (const p of at2[v]) { for (const { s } of D) { if (!s.pts.includes(p)) continue; if (s.baked) spanOf[v] = 1; if (!s.deckM) continue; const t = deckAt(s.deckM, p); if (t === t) { raw[v] = t; break; } } if (raw[v] === raw[v]) break; }
        if (!(raw[v] === raw[v])) { const hw = Math.max(...D.filter(({ s }) => at2[v].some((p) => s.pts.includes(p))).map(({ s }) => s.width / 2), 3), u = over(at2[v][0], L, hw); if (u != null) raw[v] = u - DK_STACK; } }
      /* (a station off the median of the survey's within DK_MED m along the deck by DK_MED_DY: a tower, a sign gantry, a truck) */
      const medNear = (v0) => { const seen = new Set([v0]), todo = [[v0, 0]], ys = []; while (todo.length) { const [u, d] = todo.shift(); if (u !== v0 && raw[u] === raw[u]) ys.push(raw[u] + 0 * d); for (const [w2, l] of adj[u]) if (!seen.has(w2) && d + l <= DK_MED) { seen.add(w2); todo.push([w2, d + l]); } } ys.sort((a, b) => a - b); return ys.length >= 1 ? ys[(ys.length - 1) >> 1] : NaN; }; /* (the others' median, within DK_MED m along: one is enough to tell a roof from the deck by it) */
      for (let v = 0; v < at2.length; v++) { let y = raw[v]; if (y === y) { const m = medNear(v); if (m === m && Math.abs(y - m) > DK_MED_DY) y = NaN; }
        const p = at2[v][0], gz = g(p.x, p.z); if (y === y && Math.abs(y - y0[o + v]) <= (spanOf[v] ? DK_OFF_SPAN : DK_OFF_MAX) && (spanOf[v] || Math.abs(y - y0[o + v]) <= DK_OFF_NEAR || y - gz < DK_OFF_HIGH) && !(y < gz - 1) && dSpan[v] > DK_SPAN / 3) { const f = Math.min(1, (dSpan[v] - DK_SPAN / 3) / (DK_SPAN * 2 / 3)); terms.push([[o + v], [1], y, f * f * ds(v) / 5 / (DK_SIG_L * DK_SIG_L)]); if (f >= 1) tL[o + v] = y; st.deckLidar++; } }
      // (an outer end a road on the ground goes on from: the measured roadbed out along it)
      const nearD = (v0, reach = DK_END_NEAR) => { const seen = new Set([v0]), todo = [[v0, 0]]; while (todo.length) { todo.sort((p, q2) => p[1] - q2[1]); const [u, d] = todo.shift(); if (d > reach) break; if (tL[o + u] === tL[o + u]) return [tL[o + u], d]; for (const [w2, l] of adj[u]) if (!seen.has(w2)) { seen.add(w2); todo.push([w2, d + l]); } } return [NaN, Infinity]; }, near = (v0) => nearD(v0)[0]; /* (the survey's deck height nearest along the deck, within DK_END_NEAR m, and how far) */
      for (let v = 0; v < at2.length; v++) { const [y, d] = nearD(v); cap[o + v] = y === y ? y - DK_UNDER + DK_CAP_G * d : Infinity; }
      for (let v = 0; v < at2.length; v++) { if (adj[v].length !== 1 || q.fixed[v] || tL[o + v] === tL[o + v]) continue; const E = at2[v][0], ys = []; /* (an end the survey measured: its height, the approach ramps to it in the layout's solve) */
        for (let x = Math.floor(E.x) - 1; x <= Math.floor(E.x) + 1; x++) for (let z = Math.floor(E.z) - 1; z <= Math.floor(E.z) + 1; z++) for (const [r, k] of endsAt.get(x * 1e6 + z) || []) { const p = r.pts[k]; if (Math.hypot(p.x - E.x, p.z - E.z) >= 0.5 || r.bridge?.[k] || r.tube?.[k] || own.has(r) || Math.abs(p.y - E.y) > DK_LEVEL) continue;
          const k2 = k === 0 ? 1 : k - 1, P = r.pts[k2], l = Math.hypot(P.x - p.x, P.z - p.z) || 1, ux = (P.x - p.x) / l, uz = (P.z - p.z) / l, f = Math.min(DK_APPROACH, l); const y = bedAt(p.x + ux * f, p.z + uz * f, ux, uz, r.width / 2, false); if (y === y) ys.push(y); }
        for (const { s, a, b } of D) for (const [e, st2] of [[a, -1], [b, 1]]) { const k2 = e + st2; if (P2(s.pts[e]) !== P2(E) || k2 < 0 || k2 >= s.pts.length || s.bridge?.[k2] || s.tube?.[k2]) continue; /* (the deck's own way going on at grade from there: a deck carried over the bed ends mid-way, rails.js decksOverRails) */
          const p = s.pts[e], P = s.pts[k2], l = Math.hypot(P.x - p.x, P.z - p.z) || 1, ux = (P.x - p.x) / l, uz = (P.z - p.z) / l, f = Math.min(DK_APPROACH, l), y = bedAt(p.x + ux * f, p.z + uz * f, ux, uz, s.width / 2, false); if (y === y) ys.push(y); }
        if (ys.length) { const [ny, nd] = nearD(v, DK_END_FAR); if (ny === ny && (nd <= DK_END_NEAR || Math.abs(ys.reduce((t, y) => t + y, 0) / ys.length - ny) > DK_END_G * nd + DK_UNDER)) ys.length = 0; } /* (or further along, unless the ground there is within DK_END_G of it: a deck the survey has 4 m over its approaches' ground 20 m on (the Cross Bronx's street bridges) keeps on, the approaches ramp up to it, not a 20% drop on the deck) */
        /* (an end the survey measured the deck within DK_END_NEAR m of: the deck carried on as measured, the approach ramps to it in the layout's solve. The smoothed ground out from the end reads low beside a cut's edge (0.8 m at Concourse Village's north end), or is the cut's floor under a street OSM maps on the ground (its E 156th St over the covered tracks: 6 m)) */
        if (ys.length) { tE[o + v] = ys.reduce((t, y) => t + y, 0) / ys.length; terms.push([[o + v], [1], tE[o + v], 1 / (DK_SIG_E * DK_SIG_E)]); } }
      // (what it clears: ways crossing under it, at their measured roadbed. Not one at the deck's own level (the network's) by an end of it
      // (an outer end, or a node a road on the ground goes on from): the junction it meets there, not a way under it (-23,-7: a 6 m raise))
      const endPts = []; for (let v = 0; v < at2.length; v++) { const E = at2[v][0]; let e = adj[v].length === 1; if (!e) for (let x = Math.floor(E.x) - 1; x <= Math.floor(E.x) + 1 && !e; x++) for (let z = Math.floor(E.z) - 1; z <= Math.floor(E.z) + 1 && !e; z++) for (const [r, k] of endsAt.get(x * 1e6 + z) || []) if (!own.has(r) && !r.bridge?.[k] && Math.hypot(r.pts[k].x - E.x, r.pts[k].z - E.z) < 0.5) { e = true; break; } if (e) endPts.push(E); }
      const yd0At = (x, z) => { let bd = Infinity, y = NaN; for (let v = 0; v < at2.length; v++) { const d = Math.hypot(at2[v][0].x - x, at2[v][0].z - z); if (d < bd) { bd = d; y = y0[o + v]; } } return y; };
      for (const { s, a, b } of D) { const Q = s.pts, hw = s.width / 2, vi = (i) => q.id.get(P2(Q[i]));
        for (let i = a; i < b; i++) { for (const [r, k] of segs(Q[i], Q[i + 1])) { if (own.has(r) || (r.tube?.[k] && r.tube?.[k + 1])) continue; const deck = !!(r.bridge?.[k] && r.bridge?.[k + 1]); if (deck && !(lay(r) < L)) continue;
            const P = r.pts, X = cross(Q[i], Q[i + 1], P[k], P[k + 1]); if (!X) continue;
            if ([P[k], P[k + 1]].some((e) => Math.hypot(e.x - Q[i].x, e.z - Q[i].z) < 0.5 || Math.hypot(e.x - Q[i + 1].x, e.z - Q[i + 1].z) < 0.5)) continue; /* (a way meeting it at a point of both: its approach) */
            { const xx = Q[i].x + (Q[i + 1].x - Q[i].x) * X.t, zz = Q[i].z + (Q[i + 1].z - Q[i].z) * X.t; if (endPts.some((E) => Math.hypot(E.x - xx, E.z - zz) < r.width / 2 + DK_END_PAD) && Math.abs(yd0At(xx, zz) - (P[k].y + (P[k + 1].y - P[k].y) * X.u)) < DK_END_LEVEL) continue; } /* (a street across the deck's outer end (where OSM's way stops, or the bed's edge it was carried to): the junction it meets at grade, not under it) */
            const yd = Q[i].y + (Q[i + 1].y - Q[i].y) * X.t; let yl = P[k].y + (P[k + 1].y - P[k].y) * X.u; if (!deck && yd < yl - 0.5) continue;
            if (!deck) { const l = Math.hypot(P[k + 1].x - P[k].x, P[k + 1].z - P[k].z) || 1, xx = P[k].x + (P[k + 1].x - P[k].x) * X.u, zz = P[k].z + (P[k + 1].z - P[k].z) * X.u, m = bedAt(xx, zz, (P[k + 1].x - P[k].x) / l, (P[k + 1].z - P[k].z) / l, r.width / 2, false); if (m === m) yl = Math.max(yl, m); } /* (at grade: where the layout puts it, its measured roadbed, or higher) */
            const m = yl + clearUnder(r) + DECK_DEPTH; need(vi(i), m); need(vi(i + 1), m); }
          // (open railways crossing under it: over the bed's floor)
          const A = Q[i], B = Q[i + 1], seen = new Set(); for (let x = Math.floor(Math.min(A.x, B.x) / RC); x <= Math.floor(Math.max(A.x, B.x) / RC); x++) for (let z = Math.floor(Math.min(A.z, B.z) / RC); z <= Math.floor(Math.max(A.z, B.z) / RC); z++) for (const sg of rgrid.get(x * 100003 + z) || []) { if (seen.has(sg)) continue; seen.add(sg);
            const X = cross(A, B, { x: sg[0], z: sg[1] }, { x: sg[2], z: sg[3] }); if (!X) continue; const l = Math.hypot(sg[2] - sg[0], sg[3] - sg[1]) || 1, xx = sg[0] + (sg[2] - sg[0]) * X.u, zz = sg[1] + (sg[3] - sg[1]) * X.u, fl = bedAt(xx, zz, (sg[2] - sg[0]) / l, (sg[3] - sg[1]) / l, sg[4] + 1, true);
            if (fl === fl) { const m = fl + RAIL_CLEAR + DECK_DEPTH + RAIL_PAD; need(vi(i), m); need(vi(i + 1), m); } } }
        // (ways along it under its carriageway)
        for (let i = a; i <= b; i++) { if (adj[vi(i)].length === 1) continue; /* (not at an outer end: the streets there meet it at grade) */ const p = Q[i], R0 = hw + 9, yd = p.y; let worst = -Infinity;
          for (const [r, k] of segs({ x: p.x - R0, z: p.z - R0 }, { x: p.x + R0, z: p.z + R0 })) { if (own.has(r) || joined.has(r) || r.kind === 'rail' || (r.tube?.[k] && r.tube?.[k + 1])) continue; const deck = !!(r.bridge?.[k] && r.bridge?.[k + 1]); if (deck && !(lay(r) < L)) continue; const lower = lay(r) < L;
            const A = r.pts[k], B = r.pts[k + 1], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.z - A.z) * dz) / L2)), d = Math.hypot(p.x - A.x - dx * t, p.z - A.z - dz * t);
            if (d >= hw + r.width / 2 - SIDE_OVER) continue; let yl = A.y + (B.y - A.y) * t; if (!deck) { const l = Math.sqrt(L2), m = bedAt(A.x + dx * t, A.z + dz * t, dx / l, dz / l, r.width / 2, false); if (m === m) yl = Math.max(yl, m); } if (yd - yl < (lower ? DK_ALONG_DY : UNDER_DY)) continue; if (yl > yd + 0.5) continue; worst = Math.max(worst, yl + clearUnder(r) + DECK_DEPTH); } /* (a lower layer's road at the deck's own level there (at its measured roadbed, within DK_ALONG_DY): the road it runs on into, not one under it, 0,7) */
          if (worst > -Infinity) need(vi(i), worst); } }
      // (its twin's surface beside it)
      for (const [B, ties] of q.twins) { const ob = base.get(B); for (const [v, a, b, t] of ties) { if (tE[o + v] === tE[o + v] || tE[ob + a] === tE[ob + a] || tE[ob + b] === tE[ob + b]) continue; /* (not at an end held at its approach: the twin beside it carries on, -24,-7's dip) */ terms.push([[o + v, ob + a, ob + b], [1, -(1 - t), -t], 0, 1 / (DK_SIG_T * DK_SIG_T)]); st.twinTied++; } } }
    /* (nor higher than the deck can climb from an end it meets its approach at (its end target), at DK_G for its class along it: a way
       crossing metres from a deck's end at the deck's own level can't be cleared by the full clearance there (-23,-7: 6 m in 11 m); the
       deck meets its approach and the crossing keeps what clearance that allows) */
    for (const q of grp) { const o2 = base.get(q), G2 = q.len >= DK_LEN.highway ? DK_G.highway : q.len >= DK_LEN.main ? DK_G.main : DK_G.street, dist = new Float64Array(q.at2.length).fill(Infinity), todo = [];
      for (let v = 0; v < q.at2.length; v++) if (tE[o2 + v] === tE[o2 + v]) { dist[v] = 0; todo.push(v); }
      if (!todo.length) continue; const reach = new Float64Array(q.at2.length).fill(Infinity); for (const v of todo) reach[v] = tE[o2 + v];
      while (todo.length) { let bi = 0; for (let i = 1; i < todo.length; i++) if (reach[todo[i]] < reach[todo[bi]]) bi = i; const u = todo.splice(bi, 1)[0]; for (const [w2, l] of q.adj[u]) { const c = reach[u] + G2 * l; if (c < reach[w2]) { reach[w2] = c; todo.push(w2); } } }
      for (let v = 0; v < q.at2.length; v++) cap[o2 + v] = Math.min(cap[o2 + v], reach[v] - DK_UNDER); }
    for (let v = 0; v < n; v++) lb[v] = Math.min(lb[v], cap[v]); /* (where the survey measured the deck (within DK_END_NEAR m along it), it clears what is under it as built: the bounds, from the smoothed natural ground (filled in under a bridge: the bare earth), only up to it) */
    // (the fit, then the stations under their bounds held at them and fitted again)
    let top = -Infinity; for (let v = 0; v < n; v++) for (const t of [y0[v], tL[v], tE[v], lb[v]]) if (Number.isFinite(t) && t > top) top = t; top += DK_OVER; /* (and no higher than anything it's fitted to or must clear: a spline's overshoot over a loop ramp held at its ends, 0,7) */
    const y = Float64Array.from(y0); for (let v = 0; v < n; v++) if (tE[v] === tE[v] && !fx[v]) { fx[v] = 1; y[v] = Math.max(tE[v], Math.min(lb[v], tE[v] + DK_UNDER)); } /* (an end its approach goes on from at its measured roadbed: held there, the junction beside it at one height with it (-23,-7); the bounds were capped to what it can climb from there) */
    for (let round = 0; round < 40; round++) { lsqFit(n, terms, y, fx); let any = false; for (let v = 0; v < n; v++) { if (!fx[v] && y[v] < lb[v] - 0.005) { fx[v] = 2; y[v] = lb[v]; any = true; } else if (!fx[v] && y[v] > top + 0.005) { fx[v] = 3; y[v] = top; any = true; } } if (any) continue;
      /* (a held station the fit would lift (the energy falls as it rises): let go) */ const gr = new Float64Array(n); for (const [vs, cs, t, w] of terms) { let r = -t; for (let i = 0; i < vs.length; i++) r += cs[i] * y[vs[i]]; for (let i = 0; i < vs.length; i++) gr[vs[i]] += w * cs[i] * r; }
      let rel = false; for (let v = 0; v < n; v++) if ((fx[v] === 2 && gr[v] < -1e-6) || (fx[v] === 3 && gr[v] > 1e-6)) { fx[v] = 0; rel = true; } if (!rel) break; }
    for (let v = 0; v < n; v++) if (fx[v] === 2) st.deckHeld++;
    let mv = 0; for (const q of grp) { const o = base.get(q); const moved = new Set();
      q.at2.forEach((ps, v) => { if (q.fixed[v]) return; const yn = y[o + v], d = yn - y0[o + v]; mv = Math.max(mv, Math.abs(d)); for (const p of ps) { moved.add(p); p.y = yn; }
        if (q.adj[v].length === 1) { const E = ps[0], i0 = Math.floor(E.x), j0 = Math.floor(E.z); /* (an outer end: the road on from it at its height, at the deck's) */
          for (let x = i0 - 1; x <= i0 + 1; x++) for (let z = j0 - 1; z <= j0 + 1; z++) for (const [r, k] of endsAt.get(x * 1e6 + z) || []) { const p = r.pts[k]; if (!moved.has(p) && Math.hypot(p.x - E.x, p.z - E.z) < 0.5 && !(r.bridge?.[k]) && Math.abs(p.y - y0[o + v]) <= LEVEL_DY) { moved.add(p); p.y = yn; } } } }); }
    st.decksSmoothed += grp.length; st.deckMoveMax = Math.max(st.deckMoveMax, mv); }
}
// (deck B beside deck A's nodes, the other way: [A's node, B's two nodes, t between them] for each of A's nodes within reach of B's line, alongside it)
function twinTies(A, B, reach) { const out = [], segsB = []; B.adj.forEach((L, u) => { for (const [v] of L) if (u < v) segsB.push([u, v]); });
  A.at2.forEach((ps, v) => { const p = ps[0], nb = A.adj[v]; if (!nb.length) return; const q0 = A.at2[nb[0][0]][0], q1 = nb[1] ? A.at2[nb[1][0]][0] : p, ux0 = (nb[1] ? q0.x - q1.x : q0.x - p.x), uz0 = (nb[1] ? q0.z - q1.z : q0.z - p.z), ul = Math.hypot(ux0, uz0) || 1;
    let best = null; for (const [a, b] of segsB) { const P = B.at2[a][0], Q = B.at2[b][0], dx = Q.x - P.x, dz = Q.z - P.z, L2 = dx * dx + dz * dz; if (L2 < 1e-6) continue; const t0 = ((p.x - P.x) * dx + (p.z - P.z) * dz) / L2; if (t0 < -1e-6 || t0 > 1 + 1e-6) continue; const t = Math.max(0, Math.min(1, t0)), d = Math.hypot(p.x - P.x - dx * t, p.z - P.z - dz * t);
      if (d > reach || d < DK_TWIN_MIN || Math.abs((dx * ux0 + dz * uz0) / Math.sqrt(L2) / ul) < TWIN_COS) continue; if (A === B && (a === v || b === v || nb.some(([u]) => u === a || u === b))) continue; /* (one deck's own branches: not its own line) */ if (Math.abs(p.y - (P.y + (Q.y - P.y) * t)) > DK_TWIN_DY || A.nl[v] !== B.nl[a] || A.nl[v] !== B.nl[b]) continue; /* (and not across OSM layers: the GWB's two levels, the same heights in bake.py's profile) */ /* (nor a deck at another level beside it on the same OSM layer: a skyway over a road's deck, -20,24) */ if (!best || d < best[4]) best = [v, a, b, t, d]; }
    if (best) out.push(best.slice(0, 4)); }); return out; }
// (a deck's measured height at point p: deckM's stations [x, z, y, ...] every few metres along its way, between the two either side of p's foot within DK_NEAR m of the line, NaN where unmeasured)
function deckAt(M, p) { let bd = DK_NEAR, y = NaN; for (let q = 0; q + 5 < M.length; q += 3) { const ax = M[q], az = M[q + 1], dx = M[q + 3] - ax, dz = M[q + 4] - az, L2 = dx * dx + dz * dz; if (!(L2 > 1e-6) || !(M[q + 2] === M[q + 2]) || !(M[q + 5] === M[q + 5])) continue;
  const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / L2)), d = Math.hypot(p.x - ax - dx * t, p.z - az - dz * t); if (d < bd) { bd = d; y = M[q + 2] + (M[q + 5] - M[q + 2]) * t; } } return y; }
// (least squares: terms [vars, coefficients, target, weight], each w (sum c y - t)^2; y in place, its fx (fixed) entries held. Conjugate gradients on the normal equations, Jacobi-preconditioned)
function lsqFit(n, terms, y, fx) { const rows = Array.from({ length: n }, () => new Map()), bb = new Float64Array(n);
  for (const [vs, cs, t, w] of terms) { let r = t; for (let i = 0; i < vs.length; i++) if (fx[vs[i]]) r -= cs[i] * y[vs[i]]; for (let i = 0; i < vs.length; i++) { const a = vs[i]; if (fx[a]) continue; bb[a] += w * cs[i] * r; const R = rows[a]; for (let j = 0; j < vs.length; j++) { const b = vs[j]; if (fx[b]) continue; R.set(b, (R.get(b) || 0) + w * cs[i] * cs[j]); } } }
  const ix = [...rows.keys()].filter((v) => !fx[v]), m = ix.length; if (!m) return; const pos = new Int32Array(n).fill(-1); ix.forEach((v, k) => { pos[v] = k; });
  const RJ = ix.map((v) => Int32Array.from([...rows[v].keys()].map((u) => pos[u]))), RA = ix.map((v) => Float64Array.from(rows[v].values())), dg = Float64Array.from(ix, (v) => rows[v].get(v) || 1);
  const mul = (x, out) => { for (let k = 0; k < m; k++) { let s = 0; const J = RJ[k], A = RA[k]; for (let q = 0; q < J.length; q++) s += A[q] * x[J[q]]; out[k] = s; } };
  const x = Float64Array.from(ix, (v) => y[v]), r = new Float64Array(m), z = new Float64Array(m), p = new Float64Array(m), Ap = new Float64Array(m); mul(x, Ap); let bn = 0; for (let k = 0; k < m; k++) { r[k] = bb[ix[k]] - Ap[k]; bn += bb[ix[k]] ** 2; z[k] = r[k] / dg[k]; p[k] = z[k]; }
  let rz = 0; for (let k = 0; k < m; k++) rz += r[k] * z[k]; const tol = 1e-20 * Math.max(1, bn);
  for (let it = 0; it < 20 * m + 100; it++) { mul(p, Ap); let pAp = 0; for (let k = 0; k < m; k++) pAp += p[k] * Ap[k]; if (!(pAp > 0)) break; const al = rz / pAp; let rr = 0; for (let k = 0; k < m; k++) { x[k] += al * p[k]; r[k] -= al * Ap[k]; rr += r[k] * r[k]; } if (rr < tol) break;
    let rz2 = 0; for (let k = 0; k < m; k++) { z[k] = r[k] / dg[k]; rz2 += r[k] * z[k]; } const be = rz2 / rz; rz = rz2; for (let k = 0; k < m; k++) p[k] = z[k] + be * p[k]; }
  ix.forEach((v, k) => { y[v] = x[k]; }); }
export const TWIN_SLACK = 1, TWIN_STEP_M = 0.25, LEVEL_DY = 1; /* (LEVEL_DY: m apart, two runs' ends at one node are at two levels, clearDecks) */
function twinDecks(roads, st, fromData = false) { st.twinBridged = 0; /* (fromData: the mapped structures': a twin only on the deck's own OSM layer, so South St (0) beside and under the FDR viaduct (1) stays on the ground) */ const way = (r) => r.kind !== 'rail' && !r.closed && !r.minor;
  const runs = [], P2 = (p) => Math.round(p.x * 2) + ',' + Math.round(p.z * 2), at = new Map();
  for (const s of roads) { if (!way(s) || !s.bridge?.some(Boolean)) continue; const Q = s.pts, n = Q.length;
    for (let a = 0; a + 1 < n; a++) { if (!(s.bridge[a] && s.bridge[a + 1])) continue; let b = a + 1; while (b + 1 < n && s.bridge[b + 1]) b++; const R = { s, a, b, up: null }; runs.push(R); for (const e of [a, b]) { const key = P2(Q[e]); (at.get(key) || at.set(key, []).get(key)).push(R); } a = b; } }
  const top = (R) => { while (R.up) R = R.up; return R; }; for (const L of at.values()) for (let i = 1; i < L.length; i++) { const A = top(L[0]), B = top(L[i]); if (A !== B) B.up = A; }
  const decks = new Map(); for (const R of runs) { const T = top(R); (decks.get(T) || decks.set(T, []).get(T)).push(R); }
  const ivs = new Map(); // (road -> [segment i, t0, t1, y(t)]: the stretches of it to bridge)
  const ones = roads.filter((T) => way(T) && T.oneway), oneIdx = segIndex(ones), wMax = ones.reduce((m, T) => Math.max(m, T.width), 0), roadNo = new Map(roads.map((r, k) => [r, k])); /* (roadNo: the stretches in the roads' order, as before) */
  for (const D of decks.values()) { if (!D.every((R) => R.s.oneway)) continue; /* (twins: two opposite one-ways, as twins.js; not a one-way beside a two-way road's long deck, -10,17's 3.1 m step) */ const own = new Set(D.map((R) => R.s)), segs = [], free = new Set(); let w = 0;
    for (const { s, a, b } of D) { w = Math.max(w, s.width); for (let i = a; i < b; i++) segs.push([s.pts[i], s.pts[i + 1]]); for (const e of [a, b]) if (at.get(P2(s.pts[e])).filter((R) => top(R) === top(D[0])).length === 1) free.add(s.pts[e]); }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [p, q] of segs) { x0 = Math.min(x0, p.x, q.x); x1 = Math.max(x1, p.x, q.x); z0 = Math.min(z0, p.z, q.z); z1 = Math.max(z1, p.z, q.z); }
    /* (the deck nearest (x, z): its distance, height and direction there, or null past a free end of it) */
    /* (the deck's segments in a grid, FC m: only those within R0 of the point looked at; a point further than that from all of them is
       beside none (beside's reach <= R0): every segment of a long viaduct, per point looked at, took 17 s of New York's load, #358) */
    const FC = 20, R0f = (w + wMax) / 2 + TWIN_SLACK, fgrid = new Map(); segs.forEach(([p, q], n) => { for (let i = Math.floor(Math.min(p.x, q.x) / FC); i <= Math.floor(Math.max(p.x, q.x) / FC); i++) for (let j = Math.floor(Math.min(p.z, q.z) / FC); j <= Math.floor(Math.max(p.z, q.z) / FC); j++) { const k = i * 1e6 + j; (fgrid.get(k) || fgrid.set(k, []).get(k)).push(n); } });
    const near = (x, z) => { const out = new Set(); for (let i = Math.floor((x - R0f) / FC); i <= Math.floor((x + R0f) / FC); i++) for (let j = Math.floor((z - R0f) / FC); j <= Math.floor((z + R0f) / FC); j++) for (const n of fgrid.get(i * 1e6 + j) || []) out.add(n); return [...out].sort((a, b) => a - b).map((n) => segs[n]); };
    const foot = (x, z) => { let best = null; for (const [p, q] of near(x, z)) { const dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz || 1e-9, t0 = ((x - p.x) * dx + (z - p.z) * dz) / L2, t = Math.max(0, Math.min(1, t0)), d = Math.hypot(x - p.x - dx * t, z - p.z - dz * t);
      if (!best || d < best.d) best = { d, y: p.y + (q.y - p.y) * t, ux: dx / Math.sqrt(L2), uz: dz / Math.sqrt(L2), past: (t0 < -1e-6 && free.has(p)) || (t0 > 1 + 1e-6 && free.has(q)) }; } return best; };
    /* (the one-ways' segments in the deck's box, from the index: every road in the place per deck took 30 s of New York's load, #358) */
    const R0 = (w + wMax) / 2 + TWIN_SLACK, cand = oneIdx({ x: x0 - R0, z: z0 - R0 }, { x: x1 + R0, z: z1 + R0 }).filter(([T]) => !own.has(T)).sort((p, q) => (p[0] === q[0] ? p[1] - q[1] : roadNo.get(p[0]) - roadNo.get(q[0])));
    const layers = new Set(D.filter((R) => R.s.mapped).map((R) => R.s.layer || 1)); /* (the OSM layers of its mapped bridges: one with no layer tag on 1) */
    for (const [T, i] of cand) { if (fromData && !layers.has(T.layer || 0)) continue; const Q = T.pts, reach = (w + T.width) / 2 + TWIN_SLACK;
      { const c = Q[i], e = Q[i + 1]; if (Math.max(c.x, e.x) < x0 - reach || Math.min(c.x, e.x) > x1 + reach || Math.max(c.z, e.z) < z0 - reach || Math.min(c.z, e.z) > z1 + reach) continue;
        if ((T.bridge?.[i] && T.bridge?.[i + 1]) || (T.tube?.[i] && T.tube?.[i + 1])) continue; const l = Math.hypot(e.x - c.x, e.z - c.z); if (l < 0.05) continue; const vx = (e.x - c.x) / l, vz = (e.z - c.z) / l;
        const beside = (t) => { const f = foot(c.x + (e.x - c.x) * t, c.z + (e.z - c.z) * t); return f && !f.past && f.d <= reach && f.ux * vx + f.uz * vz < -TWIN_COS ? f : null; }; /* (alongside it, the other way, not past its ends) */
        const n = Math.max(2, Math.ceil(l / TWIN_STEP_M)), ok = []; for (let k = 0; k <= n; k++) ok.push(!!beside(k / n)); if (!ok.some(Boolean)) continue;
        const edge = (ta, tb) => { let lo = ta, hi = tb; const inA = !!beside(ta); for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (!!beside(m) === inA) lo = m; else hi = m; } return (lo + hi) / 2; }; /* (where beside turns over between ta and tb) */
        for (let k = 0; k <= n;) { if (!ok[k]) { k++; continue; } let m = k; while (m + 1 <= n && ok[m + 1]) m++; const t0 = k === 0 ? 0 : edge((k - 1) / n, k / n), t1 = m === n ? 1 : edge(m / n, (m + 1) / n);
          if ((t1 - t0) * l > 0.5) (ivs.get(T) || ivs.set(T, []).get(T)).push([i, t0, t1, (t) => { const f = foot(c.x + (e.x - c.x) * t, c.z + (e.z - c.z) * t); return f ? f.y : null; }]); k = m + 1; } } } }
  for (const [T, L] of ivs) { if (!T.bridge) T.bridge = new Array(T.pts.length).fill(false); L.sort((p, q) => q[0] - p[0] || q[1] - p[1]); /* (from the end: indices before stay put) */
    const did = new Set(); for (const [i, t0, t1, yAt] of L) { if (did.has(i)) continue; did.add(i); /* (one stretch per segment: a second's fractions would be of the segment before the first's points went in) */ const ya = yAt(t0), yb = yAt(t1); let lo = i, hi = i + 1;
      if (t1 < 1 - 1e-3) insertAt(T, i + 1, t1, i);
      if (t0 > 1e-3) { insertAt(T, i + 1, t0 / (t1 < 1 - 1e-3 ? t1 : 1), i); lo = i + 1; hi = hi + 1; }
      const lv = T.pts[lo], hv = T.pts[hi]; if (ya != null && !T.bridge[lo]) lv.y = ya; if (yb != null && !T.bridge[hi]) hv.y = yb; T.bridge[lo] = T.bridge[hi] = true; st.twinBridged++; st.inserted = true; } }
}
// The first MOUTH_STRAIGHT m in from each mouth a straight grade from the mouth to the tube there (#358): the mouth moved in
// (headwalls) and a tunnel split into ways (each its own line) left a dip and a ramp at the grade limit just inside it.
// Not where the roof would then lack its cover (COVER under the natural ground across its width)
export const MOUTH_STRAIGHT = 60;
function straightenMouths(roads, g, st, rail = false) { st.straightened = 0;
  for (const rd of roads) { if (!rd.tube?.some(Boolean) || rd.closed || !mouthWay(rd, rail)) continue; const T = rd.tube, P = rd.pts, n = P.length, o = rd.width / 2 + TUBE_SIDE;
    for (let a = 0; a + 1 < n; a++) { if (!(T[a] && T[a + 1])) continue; let e = a + 1; while (e + 1 < n && T[e + 1]) e++;
      for (const [i, dir] of [[a, 1], [e, -1]]) { const idx = [i], S = [0]; for (let k = i + dir; dir > 0 ? k <= e : k >= a; k += dir) { const l = Math.hypot(P[k].x - P[k - dir].x, P[k].z - P[k - dir].z); if (S[S.length - 1] + l > MOUTH_STRAIGHT) break; idx.push(k); S.push(S[S.length - 1] + l); }
        if (idx.length < 3) continue; const y0 = P[idx[0]].y, y1 = P[idx[idx.length - 1]].y, L = S[S.length - 1], lin = (q) => y0 + (y1 - y0) * S[q] / L;
        let ok = true; for (let q = 1; q < idx.length - 1 && ok; q++) { const p = P[idx[q]], b = P[idx[Math.min(idx.length - 1, q + 1)]], c = P[idx[q - 1]], l = Math.hypot(b.x - c.x, b.z - c.z) || 1, nx = -(b.z - c.z) / l * o, nz = (b.x - c.x) / l * o;
          if (lin(q) + TUBE_H + COVER > Math.min(g(p.x, p.z), g(p.x + nx, p.z + nz), g(p.x - nx, p.z - nz))) ok = false; }
        if (!ok) continue; for (let q = 1; q < idx.length - 1; q++) P[idx[q]].y = lin(q); st.straightened++; }
      a = e; } }
}
// A bridge just out of a tunnel (#358): the road comes straight out of the mouth on the tunnel's own grade (at most
// DECK_OUT) to the first bridge within APPROACH_DECK m, and the bridge's near end is there; the bridge then runs to its far end
// at most DECK_OUT steep, that end raised if need be (the road on from it ramps up to it, the layout's solve). Today's
// grading set the bridge from the road there before the tunnel dived, so the road climbed out of the mouth to it and back
// down the bridge (Lauterbrunnen -3,4). In the World, so today's decks and the layout's agree.
// (which ways a pass works on: the World's roads, or the bake's railways (bake.js railWays, rail true) the same rules apply to, #358)
const sharedBore = (rd) => !!(rd.wide || rd.railsOnly || rd.pinA != null || rd.pinB != null); // (a railway's tube two tracks share, bake.js mergeBores: its mouth stays where it's mapped, neither moved in nor carried out)
const mouthWay = (rd, rail) => (rail ? rd.kind === 'rail' && rd.rail !== 4 : rd.kind !== 'rail') /* (not a funicular's: its one incline, bake.js railWays) */, onWay = (r, rail) => (rail ? r.kind === 'rail' : !r.minor && r.kind !== 'rail');
export const APPROACH_DECK = 150, DECK_OUT = 0.05, MOUTH_EASE = 15, RAMP_G = { highway: 0.05, main: 0.07, other: 0.08 };
function approachDecks(roads, st, rail = false) {
  const nodeAt = new Map(); for (const rd of roads) for (const [i, nd] of rd.jn || []) (nodeAt.get(nd) || nodeAt.set(nd, []).get(nd)).push([rd, i]);
  const P2 = (p) => Math.round(p.x * 2) + ',' + Math.round(p.z * 2), ends = new Map(), mouths = [];
  for (const rd of roads) { if (!rd.tube?.some(Boolean) || rd.closed || !mouthWay(rd, rail)) continue; const T = rd.tube, n = rd.pts.length;
    for (let a = 0; a + 1 < n; a++) { if (!(T[a] && T[a + 1])) continue; let e = a + 1; while (e + 1 < n && T[e + 1]) e++; for (const [i, dir] of [[a, 1], [e, -1]]) { const k = P2(rd.pts[i]); ends.set(k, (ends.get(k) || 0) + 1); mouths.push([rd, i, dir]); } a = e; } }
  st.approachDecks = 0;
  for (const [rd0, i0, dir] of mouths) { if (ends.get(P2(rd0.pts[i0])) > 1) continue;
    const M = rd0.pts[i0];
    let rd = rd0, idx = i0, od = -dir, L = 0, found = null; const path = [];
    for (let guard = 0; guard < 400 && !found; guard++) { const nx = idx + od;
      if (nx >= 0 && nx < rd.pts.length) { const l = Math.hypot(rd.pts[nx].x - rd.pts[idx].x, rd.pts[nx].z - rd.pts[idx].z); L += l; if (L > APPROACH_DECK || rd.tube?.[nx]) break; if (rd.bridge?.[nx] && !rd.baked) { found = { rd, k: nx, od }; break; } path.push([rd, nx, L]); idx = nx; continue; }
      const nd = (rd.jn || []).find(([q]) => q === idx)?.[1], next = nd == null ? [] : (nodeAt.get(nd) || []).filter(([r]) => r !== rd && onWay(r, rail) && !r.tunnel && !(rail && r.tube?.some(Boolean))); if (next.length !== 1) break; /* (on through a node only where one road goes on from it: past a junction it isn't this tunnel's approach) */
      const [r2, j2] = next[0]; if (j2 !== 0 && j2 !== r2.pts.length - 1) break; rd = r2; idx = j2; od = j2 === 0 ? 1 : -1;
      if (rd.bridge?.[idx] && !rd.baked) { found = { rd, k: idx, od }; break; }
      path.push([rd, idx, L]); } /* (the node's own point on the road on from it too: one height at the node, not the road on's old one (Lauterbrunnen #2, #3, #13: an 8-11 m step at the mouth)) */
    if (!found) { // (no bridge near: the road still leaves the mouth on the tunnel's own grade for MOUTH_EASE m, its points held there
      // (the bake pins them), so the grade changes out on the approach, not in a crest or a dip at the headwall, #358)
      let k = i0, s = 0; while (k + dir >= 0 && k + dir < rd0.pts.length && rd0.tube[k + dir] && s < 30) { s += Math.hypot(rd0.pts[k + dir].x - rd0.pts[k].x, rd0.pts[k + dir].z - rd0.pts[k].z); k += dir; }
      const gM = rd0.mouthG?.get(i0); if (s < 5 && gM == null) continue; const gIn = s < 5 ? gM : (rd0.pts[k].y - M.y) / s; /* (a mouth carried out under a road, underRoads: its tube's grade, the stretch on this road too short) */ let eased = 0;
      let yE = M.y, sE = 0; for (const [r, kk, s2] of path) { if (s2 > MOUTH_EASE) break; r.pts[kk].y = yE = M.y - gIn * s2; sE = s2; (r.approach ??= new Set()).add(kk); eased++; } if (eased) st.eased = (st.eased || 0) + 1;
      // (on from there the road's old grade (set to the mouth before the tunnel dived) within its RAMP_G of the eased end, till
      // it already is: no step from the eased stretch up or down to the old one (Lauterbrunnen #2, #3, #13), #358)
      if (!rail) for (const [r, kk, s2] of path) { if (s2 <= MOUTH_EASE) continue; const G = RAMP_G[r.kind] ?? RAMP_G.other, d = G * (s2 - sE), y0 = r.pts[kk].y, y1 = Math.max(yE - d, Math.min(yE + d, y0)); if (Math.abs(y1 - y0) < 1e-3) break; r.pts[kk].y = y1; st.reramped = (st.reramped || 0) + 1; } /* (the World's height only, not pinned: the bake's solve takes it on from there, free to meet a carriageway merging with it, #358 d9) */
      continue; }
    if (rail) continue; /* (a railway's bridge keeps its own profile, over what's under it (bake.js deckProfiles); the bake's built points join it to the portal on a straight grade) */
    st.approachDecks++;
    // (one straight line from the mouth over the approach and the bridge to the road past the bridge's far end, at most
    // DECK_OUT: that end raised or lowered to it, the road on from it ramping to it (the layout's solve))
    const B = found.rd, P = B.pts, od2 = found.od; let k1 = found.k; while (k1 + od2 >= 0 && k1 + od2 < P.length && B.bridge[k1 + od2]) k1 += od2;
    const after = k1 + od2, has = after >= 0 && after < P.length, S = [L]; for (let k = found.k; k !== k1; k += od2) S.push(S[S.length - 1] + Math.hypot(P[k + od2].x - P[k].x, P[k + od2].z - P[k].z));
    const Lt = S[S.length - 1] + (has ? Math.hypot(P[after].x - P[k1].x, P[after].z - P[k1].z) : 0) || 1, yEnd0 = has ? P[after].y : P[k1].y, gr = Math.max(-DECK_OUT, Math.min(DECK_OUT, (yEnd0 - M.y) / Lt)), y = (s) => M.y + gr * s;
    const mark = (r, k) => (r.approach ??= new Set()).add(k);
    for (const [r, k, s] of path) { r.pts[k].y = y(s); mark(r, k); }
    for (let q = 0, k = found.k; q < S.length; q++, k += od2) P[k].y = y(S[q]);
    if (has && !B.bridge[after]) { P[after].y = y(Lt); mark(B, after); } }
}
// A railway's mouths (bake.js railWays, after its tunnels dived): the roads' rules (#358): its headwall where the hillside
// meets its lintel, the tube under a road crossing its approach, a straight grade just inside, and out of it on the tube's
// own grade (pinned) for MOUTH_EASE m. Its approaches' heights are otherwise the bake's solve's (built points: bake.js)
export function railMouths(rails, roads, g, M = false) { const st = {}; headwalls(rails, g, st, true, roads, M ? DATA_SLACK : 0); /* (M: the measured roads' covered railways, OSM's (bake.js coveredFloors): a mouth moved in only as far as the ground, with the layout's fill over the roof, reaches its lintel, as a mapped road tunnel's, #603 step 4c) */ straightenMouths(rails, g, st, true); approachDecks(rails, st, true); return st; }
// Headwalls (#358): where each tunnel's mouth goes, from the ground. On each side of the road, a line HW_SIDE m out from its
// tube's wall at its crown's height (the road's height there and TUBE_H) is followed from inside the tunnel (up to
// HW_IN m in) out towards the tube's end until the ground drops under it: that side's top corner. The headwall is the
// straight line through the two corners (dropped to the road: a rectangle, oblique to the road where the hill's side
// slopes across it, at most HW_SKEW), and the tube ends on it: the road from there to the mapped end is an open cut.
// A mouth OSM maps a little out from the hillside then stands where the hill is, not as a box in front of it. Each
// tube end moved gets a point of its own where the headwall crosses the road, rd.skew: its index -> the headwall's
// angle (radians, positive: its +v side further in, rules.js portalUV), and the World's tube flags follow (today's
// tube meshes, roads.js, draw it so; the bake stores the angle with the road ending there, format.js).
// (the mapped structures': a tunnel's road between its mapped end and a mouth the headwall moved in is an open cut at grade, held
// over the water as the layout holds every road at grade (bake.js FREEBOARD): not dived under the sea level by the tube's profile,
// a step up to the layout's surface at the mouth (the Brooklyn-Battery's). From there the tube's floor no steeper than its grade)
function dryCut(rd, { wl, city }) { if (!Number.isFinite(wl)) return; const P = rd.pts, T = rd.tube, n = P.length, lo = Math.min(wl + 0.6, rd.portalA != null ? P[0].y : Infinity, rd.portalB != null ? P[n - 1].y : Infinity), G = roadGrade(rd.kind, city); let any = false; /* (no higher than its mapped ends: a mapped portal in a cut on dry land is under the water level, netGrade.js PORTAL_DRY, #603 step 4b) */
  for (let i = 0; i < n; i++) if (!T[i] && P[i].y < lo) { P[i].y = lo; any = true; } if (!any) return;
  for (let i = 1; i < n; i++) P[i].y = Math.max(P[i].y, P[i - 1].y - G * Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  for (let i = n - 2; i >= 0; i--) P[i].y = Math.max(P[i].y, P[i + 1].y - G * Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z)); }
export const HW_SIDE = 0, HW_IN = 60, HW_SKEW = Math.PI / 4, HW_STEP = 0.5;
function headwalls(roads, g, st, rail = false, over = roads, slack = 0, dry = null) { /* (dry: the mapped structures' { wl, city }: the open approach a mouth moved in leaves, over the water (dryCut)) */ /* (slack: the mapped structures' (DATA_SLACK): a mapped mouth moved in only as far as the ground, with the fill behind the headwall, reaches its lintel) */
  const P2 = (p) => Math.round(p.x * 2) + ',' + Math.round(p.z * 2), endsAt = new Map(); st.headwalls = 0; st.moved = 0; st.skewed = 0; st.capped = 0;
  const stretches = (rd) => { const T = rd.tube, out = []; for (let a = 0; a + 1 < rd.pts.length; a++) { if (!(T[a] && T[a + 1])) continue; let e = a + 1; while (e + 1 < rd.pts.length && T[e + 1]) e++; out.push([a, e]); a = e; } return out; };
  const tubed = roads.filter((rd) => rd.tube?.some(Boolean) && !rd.closed && mouthWay(rd, rail));
  for (const rd of tubed) for (const [a, e] of stretches(rd)) for (const i of [a, e]) { const k = P2(rd.pts[i]); endsAt.set(k, (endsAt.get(k) || 0) + 1); } // (an end another tube's goes on from: no mouth)
  // (each mouth: where, which way into the hill, its half width to the corner lines, and how far in each corner is)
  const mouths = [];
  for (const rd of tubed) { rd.skew ??= new Map(); rd.moves = [];
    for (const [a, e] of stretches(rd)) for (const [i, dir] of [[a, 1], [e, -1]]) { if (endsAt.get(P2(rd.pts[i])) > 1) continue;
      const idx = []; for (let k = i; dir > 0 ? k <= e : k >= a; k += dir) idx.push(k); const S = [0]; for (let q = 1; q < idx.length; q++) S.push(S[q - 1] + Math.hypot(rd.pts[idx[q]].x - rd.pts[idx[q - 1]].x, rd.pts[idx[q]].z - rd.pts[idx[q - 1]].z));
      const L = S[S.length - 1]; if (L < 2) continue; st.headwalls++;
      const along = (s) => { let q = 0; while (q + 2 < S.length && S[q + 1] < s) q++; const A = rd.pts[idx[q]], B = rd.pts[idx[q + 1]], l = S[q + 1] - S[q] || 1, f = Math.min(1, Math.max(0, (s - S[q]) / l)); return { x: A.x + (B.x - A.x) * f, z: A.z + (B.z - A.z) * f, y: A.y + (B.y - A.y) * f, dx: (B.x - A.x) / l, dz: (B.z - A.z) / l }; };
      const o = rd.width / 2 + TUBE_SIDE + HW_SIDE, top = Math.min(HW_IN, L - 1), corner = (sd) => { let c = null; for (let s = top; s >= 0; s -= HW_STEP) { const q = along(s), x = q.x - q.dz * o * sd, z = q.z + q.dx * o * sd; if (g(x, z) + slack < q.y + TUBE_H) break; c = s; } return c ?? 0; }; /* (sd +1: the +v side, rules.js portalUV: (-dz, dx)) */
      const p0 = along(0), shared = rail && sharedBore(rd); /* (a bore two tracks share (bake.js mergeBores): its mouth where it's mapped, the other track held at its floor there) */
      mouths.push({ rd, i, dir, L, x: p0.x, z: p0.z, dx: p0.dx, dz: p0.dz, o, cP: shared ? 0 : corner(1), cM: shared ? 0 : corner(-1) }); } }
  // (each mouth's headwall square to its tube, where the land is at its lintel on both sides: the further in of its two
  // corners; the tube ends there and the headwall mounts on its end. The side whose ground stays high further out is held by
  // the approach's retaining wall (walls.js), not by turning the headwall to it, #358)
  // (twin mouths (side by side, the same way into the hill, within TWIN_D of each other's walls): on one line square to them, at the
  // further in of their full-cover points, so their headwalls meet across the face and no sliver of hillside stands between
  // their approaches (rules.js TWIN_MEDIAN: the ground between them at the roads'), #358)
  const seen = new Set();
  for (const m of mouths) { if (seen.has(m)) continue; const G = [m]; seen.add(m);
    for (let q = 0; q < G.length; q++) for (const n of mouths) if (!seen.has(n) && n.dx * G[q].dx + n.dz * G[q].dz > 0.95 && Math.hypot(n.x - G[q].x, n.z - G[q].z) < n.o + G[q].o + TWIN_D + 20) { seen.add(n); G.push(n); }
    let dx = 0, dz = 0; for (const g2 of G) { dx += g2.dx; dz += g2.dz; } const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const along = (g2) => (g2.x - G[0].x) * dx + (g2.z - G[0].z) * dz, H = Math.max(...G.map((g2) => along(g2) + Math.max(g2.cP, g2.cM)));
    for (const g2 of G) g2.rd.moves.push({ i: g2.i, dir: g2.dir, c: Math.min(g2.L - 1, Math.max(0, H - along(g2))), phi: 0 }); if (G.length > 1) st.twins = (st.twins || 0) + 1; }
  for (const rd of tubed) { const moves = rd.moves; delete rd.moves;
    // (the ends moved in: a point where the headwall crosses the road (unless one's there), the tube from it on, from the highest index down so the others' stay put)
    moves.sort((p, q) => q.i - p.i);
    for (const m of moves) { let k = m.i;
      if (m.c > 0.25) { st.moved++;
        // (from the end inwards to the segment the headwall crosses: j its outer point, n = j + dir its inner one)
        let j = m.i, s = 0; for (;;) { const n = j + m.dir, l = Math.hypot(rd.pts[n].x - rd.pts[j].x, rd.pts[n].z - rd.pts[j].z); if (s + l >= m.c - 0.05 || !(rd.tube[n] && rd.tube[n + m.dir])) break; s += l; j = n; }
        const n = j + m.dir, l = Math.hypot(rd.pts[n].x - rd.pts[j].x, rd.pts[n].z - rd.pts[j].z), f = Math.min(1, (m.c - s) / (l || 1)), lo = Math.min(j, n);
        let end = m.i; // (the tube's old end: its index after any insert)
        if (f > 0.02 && f < 0.98) { insertAt(rd, lo + 1, m.dir > 0 ? f : 1 - f, lo); st.inserted = true; k = lo + 1; if (m.dir < 0) end++;
          rd.skew = new Map([...rd.skew].map(([q, v]) => [q >= lo + 1 ? q + 1 : q, v])); } /* (the angles already set past it: their points one on) */
        else k = f >= 0.98 ? n : j;
        rd.tube[k] = true; if (m.dir > 0) { for (let q = end; q < k; q++) rd.tube[q] = false; } else { for (let q = k + 1; q <= end; q++) rd.tube[q] = false; } }
      rd.skew.set(k, m.phi); }
    if (dry && moves.some((m) => m.c > 0.25)) dryCut(rd, dry); }
  underRoads(roads, st, g, rail, over);
}
// A road over a tunnel's approach just out of its mouth (#358, Lauterbrunnen #2, #3, #13: a hairpin beside the cutting, a street
// across it, a carriageway over the other's): the tube carried on out under it, OVER_H m and more over the approach, within its
// half width and the tube's of the approach's centre line (not a bridge: that spans the cutting), to EXT_PAD m past the
// last of it, at most EXT_MAX m out; on through a node onto the one road going on from it. The road over then stands on the
// tube's cover (the bake holds it over the crown), not on a sliver of bank beside a cutting under it
export const OVER_H = 4, OVER_SIDE = 0.5, ALONG_COS = 0.87, DECK_CLEAR = 1, DECK_LAND = 20, DECK_SLOPE = 0.07, EXT_MAX = 40, EXT_PAD = 3, EXT_STEP = 0.5, EXT_GAP = 10;
function underRoads(roads, st, g, rail = false, over = roads) { st.extended = 0; const decked = new Map(); /* (road -> its indices made deck here) */
  const nodeAt = new Map(); for (const rd of roads) for (const [i, nd] of rd.jn || []) (nodeAt.get(nd) || nodeAt.set(nd, []).get(nd)).push([rd, i]);
  const P2 = (p) => Math.round(p.x * 2) + ',' + Math.round(p.z * 2), ends = new Map(), mouths = [];
  for (const rd of roads) { if (!rd.tube?.some(Boolean) || rd.closed || !mouthWay(rd, rail)) continue; const T = rd.tube, n = rd.pts.length;
    for (let a = 0; a + 1 < n; a++) { if (!(T[a] && T[a + 1])) continue; let e = a + 1; while (e + 1 < n && T[e + 1]) e++; for (const [i, dir] of [[a, 1], [e, -1]]) { const k = P2(rd.pts[i]); ends.set(k, (ends.get(k) || 0) + 1); mouths.push([rd, i, dir]); } a = e; } }
  mouths.sort((a, b) => b[1] - a[1]); /* (the highest index first: a point inserted at one end leaves the other ends' indices put) */
  const cands = over.filter((r) => r.kind !== 'rail' && !r.closed && r.pts.length > 1); const NC = 50, candAt = new Map(); for (const r of cands) for (const p of r.pts) { const k = Math.floor(p.x / NC) * 1e6 + Math.floor(p.z / NC); (candAt.get(k) || candAt.set(k, []).get(k)).push([r, p]); } /* (the roads over: the World's, for a railway's mouths too) */
  for (const [rd0, i0, dir] of mouths) { if (ends.get(P2(rd0.pts[i0])) > 1 || (rail && sharedBore(rd0) && !(rd0.wide && rd0.pinA == null && rd0.pinB == null))) continue; /* (a double track's wide bore is carried out under a road over its approach too, along its own approach: its mouth short of the mapped tunnel's end, between a highway's carriageways 15 m over it, #358 -20,22) */
    // (the approach out from the mouth: [road, index, s] its points, on through a node where one road goes on)
    const chain = [[rd0, i0, 0]]; { let rd = rd0, idx = i0, od = -dir, L = 0;
      for (let g = 0; g < 200; g++) { const nx = idx + od;
        if (nx >= 0 && nx < rd.pts.length) { if (rd.tube?.[nx]) break; L += Math.hypot(rd.pts[nx].x - rd.pts[idx].x, rd.pts[nx].z - rd.pts[idx].z); chain.push([rd, nx, L]); idx = nx; if (L > EXT_MAX + EXT_GAP) break; continue; }
        const nd = (rd.jn || []).find(([q]) => q === idx)?.[1], next = nd == null ? [] : (nodeAt.get(nd) || []).filter(([r]) => r !== rd && onWay(r, rail)); if (next.length !== 1) break;
        const [r2, j2] = next[0]; if ((j2 !== 0 && j2 !== r2.pts.length - 1) || r2.tube?.some(Boolean)) break; rd = r2; idx = j2; od = j2 === 0 ? 1 : -1; chain.push([rd, idx, L]); } }
    if (chain.length < 2) continue; const own = new Set(chain.map(([r]) => r)), M = rd0.pts[i0], o = rd0.width / 2 + TUBE_SIDE;
    const hit = new Set(), RN = EXT_MAX + 60; for (let i = Math.floor((M.x - RN) / NC); i <= Math.floor((M.x + RN) / NC); i++) for (let j = Math.floor((M.z - RN) / NC); j <= Math.floor((M.z + RN) / NC); j++) for (const [r, p] of candAt.get(i * 1e6 + j) || []) if (!hit.has(r) && Math.hypot(p.x - M.x, p.z - M.z) < RN) hit.add(r);
    const near = cands.filter((r) => !own.has(r) && hit.has(r)); /* (from a grid of the roads' points: every road's every point, per mouth, took 5 s of New York's load, #358) */
    let gIn = 0; { let k = i0, sIn = 0; while (k + dir >= 0 && k + dir < rd0.pts.length && rd0.tube[k + dir] && sIn < 30) { sIn += Math.hypot(rd0.pts[k + dir].x - rd0.pts[k].x, rd0.pts[k + dir].z - rd0.pts[k].z); k += dir; } if (sIn > 5) gIn = (rd0.pts[k].y - M.y) / sIn; }
    const y0 = M.y, yOut = (s) => y0 - gIn * s; /* (out on the tunnel's own grade: the road on from a node keeps no old height of its own there) */
    const at = (s) => { let q = 0; while (q + 2 < chain.length && chain[q + 1][2] < s) q++; const [ra, ka, sa] = chain[q], [rb, kb, sb] = chain[q + 1], A = ra.pts[ka], B = rb.pts[kb], f = Math.min(1, Math.max(0, (s - sa) / ((sb - sa) || 1))); return { x: A.x + (B.x - A.x) * f, z: A.z + (B.z - A.z) * f, y: A.y + (B.y - A.y) * f }; };
    const ad = (s) => { const a = at(Math.max(0, s - 1)), b = at(s + 1), l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / l, (b.z - a.z) / l]; };
    let hwHit = 0; const along = []; const over = (q, deck = false, s = 0) => { for (const r of near) { const P = r.pts; for (let k = 0; k + 1 < P.length; k++) { if (!!(r.bridge?.[k] && r.bridge?.[k + 1]) !== deck) continue; if (r.tube?.[k] && r.tube?.[k + 1]) continue; const a = P[k], b = P[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / L2));
          if (Math.hypot(q.x - a.x - dx * t, q.z - a.z - dz * t) < o + OVER_SIDE && a.y + (b.y - a.y) * t - q.y >= OVER_H) { if (deck) return true;
            /* (a way along the approach over it (a carriageway over the other's, Lauterbrunnen #2) and room under it: a deck over the cutting, not the tube carried out under it) */
            const [ux, uz] = ad(s), L = Math.sqrt(L2); if (Math.abs((dx * ux + dz * uz) / L) > ALONG_COS && a.y + (b.y - a.y) * t - q.y >= TUBE_H + DECK_CLEAR) { if (!rail) along.push([r, k]); continue; } /* (over a railway's approach: the road is the World's, not the bake's to deck; it stays as it is) */
            hwHit = Math.max(hwHit, r.width / 2); return true; } } } return false; };
    const Lc = chain[chain.length - 1][2]; let last = -1; for (let s = 0; s <= Math.min(EXT_MAX, Lc); s += EXT_STEP) { if (over({ ...at(s), y: yOut(s) }, false, s)) last = s; else if (last >= 0 && s - last > EXT_GAP) break; }
    for (const [r, k] of along) { r.bridge ??= new Array(r.pts.length).fill(false); if (!(r.bridge[k] && r.bridge[k + 1])) { st.alongDecks = (st.alongDecks || 0) + 1; const D = decked.get(r) || decked.set(r, new Set()).get(r); D.add(k); D.add(k + 1); } r.bridge[k] = r.bridge[k + 1] = true; }
    if (last < 0) continue; const onDeck = over({ ...at(last + EXT_STEP), y: yOut(last + EXT_STEP) }, true), ext = Math.min(Lc, onDeck ? last + EXT_STEP : last + hwHit * 1.5 + EXT_PAD); /* (where the way over goes on as a bridge: the tube to its start, no further: the bridge spans the cutting from the headwall, #358 Lauterbrunnen #2) */ /* (its far half past the last sample over it: across at a slant, half again) */ if (ext < 1) continue; st.extended++;
    // (the tube on out to ext: the chain's points to it flagged, a point where it stops; the old mouth's angle dropped)
    rd0.skew?.delete(i0);
    let q = 0; while (q + 1 < chain.length && chain[q + 1][2] <= ext + 0.05) q++;
    for (let c = 0; c <= q; c++) { const [r, k, sc] = chain[c]; r.tube ??= new Array(r.pts.length).fill(false); r.tube[k] = true; r.pts[k].y = yOut(sc); }
    let [rE, kE] = chain[q]; if (q + 1 < chain.length && ext - chain[q][2] > 0.25) { const [rb, kb, sb] = chain[q + 1]; if (rb === rE) { const f = (ext - chain[q][2]) / (sb - chain[q][2]), lo = Math.min(kE, kb);
        insertAt(rE, lo + 1, kb > kE ? f : 1 - f, lo); st.inserted = true; if (rE.skew) rE.skew = new Map([...rE.skew].map(([z, v]) => [z >= lo + 1 ? z + 1 : z, v]));
        kE = lo + 1; rE.tube[kE] = true; rE.pts[kE].y = yOut(ext); } }
    (rE.skew ??= new Map()).set(kE, 0); (rE.mouthG ??= new Map()).set(kE, gIn); }
  // (a deck made over a cutting: a straight line from where it joins a bridge or a node (its height kept) to its free end, where
  // the road goes on on the ground: there the natural ground averaged over DECK_LAND m along the road on (the height the bake's
  // solve brings the road to), within DECK_SLOPE of the other end. Not the old profile, which dropped to the approach's cut and
  // left the road a dip at the deck's end and a climb out of it (Lauterbrunnen #2), #358)
  for (const [r, D] of decked) { const P = r.pts, B = r.bridge, n = P.length;
    for (let a = 0; a < n; a++) { if (!B[a] || !D.has(a)) continue; let b = a; while (b + 1 < n && B[b + 1]) b++; const lens = [0]; for (let k = a + 1; k <= b; k++) lens.push(lens[lens.length - 1] + Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z)); const L = lens[lens.length - 1];
      const freeA = a > 0 && !B[a - 1], freeB = b < n - 1 && !B[b + 1]; if (L < 1 || freeA === freeB) { a = b; continue; }
      const e = freeB ? b : a, dir = freeB ? 1 : -1; let sum = 0, cnt = 0, run = 0; for (let k = e; k >= 0 && k < n && run <= DECK_LAND; k += dir) { if (k !== e) run += Math.hypot(P[k].x - P[k - dir].x, P[k].z - P[k - dir].z); sum += g(P[k].x, P[k].z); cnt++; }
      const yFix = freeB ? P[a].y : P[b].y, yLand = Math.max(yFix - DECK_SLOPE * L, Math.min(yFix + DECK_SLOPE * L, sum / cnt));
      for (let k = a; k <= b; k++) { const f = lens[k - a] / L, t = freeB ? f : 1 - f; P[k].y = yFix + (yLand - yFix) * t; } st.deckProfiled = (st.deckProfiled || 0) + 1; a = b; } }
}
// the segments of roads near segment pq: [[road, its segment's index], ...] (a road's points inserted: dirty(road) re-files it)
function segIndex(roads) { const C = 25, grid = new Map(), cellsOf = new Map(), key = (i, j) => i * 100003 + j, put = (rd) => { const P = rd.pts, ks = new Set(); cellsOf.set(rd, ks); for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1];
    for (let x = Math.floor(Math.min(a.x, b.x) / C); x <= Math.floor(Math.max(a.x, b.x) / C); x++) for (let z = Math.floor(Math.min(a.z, b.z) / C); z <= Math.floor(Math.max(a.z, b.z) / C); z++) { const k = key(x, z); ks.add(k); (grid.get(k) || grid.set(k, []).get(k)).push([rd, i]); } } };
  for (const rd of roads) put(rd);
  const q = (p, r) => { const out = [], seen = new Set(); for (let x = Math.floor(Math.min(p.x, r.x) / C); x <= Math.floor(Math.max(p.x, r.x) / C); x++) for (let z = Math.floor(Math.min(p.z, r.z) / C); z <= Math.floor(Math.max(p.z, r.z) / C); z++) for (const e of grid.get(key(x, z)) || []) if (!seen.has(e) && e[1] + 1 < e[0].pts.length) { seen.add(e); out.push(e); } return out; };
  q.dirty = (rd) => { for (const k of cellsOf.get(rd) || []) { const L = grid.get(k); if (L) grid.set(k, L.filter((e) => e[0] !== rd)); } put(rd); }; return q; } /* (only the cells the road was in: every cell of the grid, per bridged crossing, hung New York's load, #358) */
// tunnels side by side (a twin carriageway's two tubes, a railway's tracks): a point a tube only where every other tunnel's point
// within TWIN_D m is too, so one's open cut never runs beside another's mouth; then no dip or island shorter than RUN_MIN m.
// tunnels: [{ S (along), at(k) -> {x, z}, cov: [bool] }] -> each one's tube points [bool]
export function twinAnd(tunnels) {
  const C = 25, grid = new Map(), key = (i, j) => i * 100003 + j, cov = tunnels.map((t) => t.cov.slice());
  tunnels.forEach((t, ci) => t.cov.forEach((_, k) => { const p = t.at(k), kk = key(Math.floor(p.x / C), Math.floor(p.z / C)); (grid.get(kk) || grid.set(kk, []).get(kk)).push(ci, k); }));
  for (let pass = 0; pass < 4; pass++) { let changed = 0;
    tunnels.forEach((t, ci) => t.cov.forEach((_, k) => { if (!cov[ci][k]) return; const p = t.at(k);
      for (let i = Math.floor((p.x - TWIN_D) / C); i <= Math.floor((p.x + TWIN_D) / C) && cov[ci][k]; i++) for (let j = Math.floor((p.z - TWIN_D) / C); j <= Math.floor((p.z + TWIN_D) / C) && cov[ci][k]; j++) { const L = grid.get(key(i, j)) || [];
        for (let q = 0; q < L.length; q += 2) { const oc = L[q], ok = L[q + 1]; if (oc === ci || cov[oc][ok]) continue; const op = tunnels[oc].at(ok); if (Math.hypot(op.x - p.x, op.z - p.z) <= TWIN_D) { cov[ci][k] = false; changed++; break; } } } }));
    if (!changed) break; }
  return cov.map((c, ci) => tidy(c, tunnels[ci].S));
}
// where segments pq and rs cross: { t (along pq), u (along rs), sin (of the angle between) }, or null
function cross(p, q, r, s) { const ax = q.x - p.x, az = q.z - p.z, bx = s.x - r.x, bz = s.z - r.z, den = ax * bz - az * bx; if (Math.abs(den) < 1e-9) return null;
  const t = ((r.x - p.x) * bz - (r.z - p.z) * bx) / den, u = ((r.x - p.x) * az - (r.z - p.z) * ax) / den; if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, sin: Math.abs(den) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1) }; }
// a point at f along segment j-1..j... of road rd inserted before index i (its per-point arrays kept in step, as junctions.js insertMouths)
function insertAt(rd, i, f, j = i - 1) { const P = rd.pts, a = P[j], b = P[j + 1], p = a.clone ? a.clone().lerp(b, f) : { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f }; P.splice(i, 0, p); /* (a railway's points are plain, bake.js railWays) */
  for (const k of ['bridge', 'tube']) if (rd[k]) rd[k].splice(i, 0, !!(rd[k][i - 1] && rd[k][i]));
  for (const k of ['terr', 'wet']) if (rd[k]) { const A = rd[k], B = new A.constructor(A.length + 1); B.set(A.subarray(0, i)); B[i] = k === 'wet' ? A[i - 1] & A[i] : A[i - 1] + (A[i] - A[i - 1]) * f; B.set(A.subarray(i), i + 1); rd[k] = B; }
  if (rd.jn) rd.jn = rd.jn.map(([q, nd]) => [q >= i ? q + 1 : q, nd]); }
// points every step m along road rd's segments where ok(i) (from the end: indices before stay put) -> whether any
function densify(rd, ok, step) { let any = false; for (let i = rd.pts.length - 2; i >= 0; i--) { if (!ok(i)) continue; const a = rd.pts[i], b = rd.pts[i + 1], m = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step);
    for (let s = m - 1; s >= 1; s--) { insertAt(rd, i + 1, s / (s + 1), i); any = true; } } return any; } // (the next point already s + 1 of m along: this one s of them)

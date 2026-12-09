// The road case list (#603 working model, 1): every road problem found (a viewer pin, a bug report, a finding) becomes
// a permanent case: a spot and a property that must hold there, kept in tools/roads/cases/<place>.json and checked
// against a bake. Cases are never deleted, so a fixed problem stays checked. Gates only when the place's switch is on
// (assets/real/<place>/roads.json "measured"); off, the checker reports and exits 0.
//
//   node --import ./tools/test/node/setup.mjs tools/roads/cases.mjs nyc [--bake REV|DIR] [--json FILE] [--only ID,...]
//   node tools/roads/cases.mjs pins nyc [--pins FILE] [--append]     viewer pins -> draft cases (printed; --append adds
//                                                                    those not in the file yet, by id)
//
// A case: { id, x, z, property, threshold, r (m, default 15), roads (classes, default street/main/highway), note, source }
// Properties (value measured over the stations every 2 m on those roads within r of x, z; tools/roads/metrics.mjs):
//   cross_slope_max     the drawn carriageway's biggest cross-slope (rise/run)        <= threshold
//   height_vs_dem_max   the biggest |drawn surface - 1 m DEM| at the centre, at grade  <= threshold (m)
//   no_step             the biggest jump between 1 m samples along the centre          <= threshold (m)
//   traffic_on_deck     the biggest |traffic car - its deck| (tube floor in a tunnel)  <= threshold (m)
//   portal_near         distance from x, z (a MAPPED portal) to the nearest end of a game tube <= threshold (m)
//   structure           the nearest station's structure is threshold: tunnel | bridge | grade
//   end_meets           (#603 step 4c) where a road (any kind, a deck's end too) ends within r of the spot, its end's height
//                       against every other road's surface passing within 1 m of that end (a service road joining a street at
//                       its node; a deck's end meeting its approach): the largest gap                        <= threshold (m)
//   deck_end_clear      (#603 step 4c) no deck ending within r lands inside another road's carriageway (one it doesn't
//                       share the end's node with: a through carriageway under or beside it): how many do   <= threshold
//   rail_vs_dem_max     (#603 step 4c) the largest |rail bed - the 1 m DEM| along the open (not tube, not deck) railways
//                       within r: a line in a cut sits on the cut's measured floor                           <= threshold (m)
//   rail_structure      (#603 step 4c) the nearest railway station's structure: tube | deck | grade         == threshold
//   deck_vs_banks_max   (#603 step 4c) the largest |deck - the street grade beside it| on the decks within r: the street
//                       grade is the DEM's highest 20-25 m either side across the deck (a street bridge over a cut stays
//                       at the streets' level, not down in the cut)                                      <= threshold (m)
//   rail_clear_min      (#603 step 4c) under the decks within r: the least (deck - rail bed) where a railway runs under a
//                       deck's carriageway; a street bridge clears a main line by its clearance and DECK_DEPTH  >= threshold (m)
//   deck_vs_lidar_max   (#603 step 4c) the largest |deck - the LiDAR's deck surface| on the decks within r: the truth is
//                       tools/roads/dsm_decks.py's raw stations (unsmoothed), in the main checkout's .cache/dsm/<place>/
//                       deck_truth.json; a deck station with none within 3 m isn't measured             <= threshold (m)
//   deck_curv_max       (#603 step 4c) the largest vertical curvature (1/m: the second difference of each deck's profile every
//                       5 m, over 25 m^2) on the decks within r: a deck is one smooth curve, not humps    <= threshold (1/m)
//   deck_twin_dy_max    (#603 step 4c) the largest height difference between two decks side by side within r (their centre
//                       lines parallel within 25 deg and closer than their half widths and 3 m): one carriageway's two
//                       decks at one height                                                               <= threshold (m)
//   level_overlap_max   (#603 step 4c) the deepest plan overlap (m) between two carriageways within r running along each other (within
//                       30 deg) at heights 1-4 m apart (too close for one to pass under the other): a lane drawn on two levels (a 1-lane ramp drawn 3 lanes wide over the
//                       road beside it as one rises onto a deck and the other goes down, -7,-9)               <= threshold (m)
//   deck_mouth_blocked  (#603 step 4c) road ends within r that meet a deck from its side mid-way (within its half width and 1.5 m
//                       of its centre line, not at the deck's own end: there roads.js opens the parapet, switch on): the deck's
//                       parapet runs across that junction's mouth                                              <= threshold
//   deck_over_min       (#603 step 4c) where a deck within r passes over another road crossing under it (its line, not a
//                       junction of the two), the least height of the deck over that road: it clears it   >= threshold (m)
//   width_per_lane_max  (#603 step 4c) the widest carriageway per lane (its lanes tag, else 1 a way for a one-way) of the roads
//                       within r: a lane drawn as wide as a 3-lane road                                      <= threshold (m)
//   uv_seam_max         the biggest jump in the markings' along coordinate (m, folded into the 9 m dash period) where a road
//                       within r crosses a chunk's edge (the two chunks' stored stretches) or runs on into the next way end
//                       to end, in line (#603 step 3b; format.js su)                                <= threshold (m)
//   gore_present        how many gores (a carriageway parting in two or a slip road leaving or joining, outline.js gores)
//                       have their tip within r                                                       >= threshold
//   kerb_off_max        the biggest |pavement - carriageway edge - 0.15| beside the roads within r (physics, tools/roads/
//                       metrics.mjs kerb: a pavement within 2.5 m of the carriageway's edge, #603 step 3b)  <= threshold (m)
//   wall_len            metres of retaining wall (walls.js, the layout's fine mesh) within r of x, z: 0 for a spot where
//                       none should stand (an expressway at grade, #603 step 3b)                     <= threshold (m)
//   wall_present        the same, where a real one must stay (a trench's side)                        >= threshold (m)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { demDir } from '../bake/dem.mjs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { measure, CLASSES, chunkOf } from './metrics.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
// (whether (x, z) is under a deck of the chunk's: within its half width and 4 m of its centre line: the bare earth is filled in a few metres past its edges too)
const underDeck = (L, x, z) => L.net.runs.some((q) => q.off === 'deck' && q.kind !== 'rail' && (() => { for (let i = 0; i + 1 < q.h.length; i++) { const ax = q.pts[i * 2], az = q.pts[i * 2 + 1], dx = q.pts[i * 2 + 2] - ax, dz = q.pts[i * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); if (Math.hypot(x - ax - dx * t, z - az - dz * t) <= (q.hw ?? 4) + 4) return true; } return false; })());
// (two carriageways of a chunk overlapping in plan at two levels: [x, z, depth (m), dy] every 2 m along each road (not a railway, minor or
// tube) where another road's carriageway runs along it (within 30 deg) more than LEVEL_OVERLAP_DY apart in height and overlaps it by over
// 0.2 m; inside(x, z): the points looked at)
// (road ends meeting a deck from its side: [x, z] of each road's (not a railway's, not a deck's) end within inside() lying within the
// deck's half width and 1.5 m of a deck run's centre line, away from that run's own ends (2 m), not at a deck's end, where roads.js opens the parapet for a road coming in from the side: a junction on a deck's side, its parapet across the mouth)
const MOUTH_COS = Math.cos(Math.PI * 35 / 180);
export function deckMouths(L, inside = () => true) { const D = L.net.runs.filter((q) => q.off === 'deck' && q.kind !== 'rail'), out = [];
  for (const r0 of L.net.runs) { if (r0.kind === 'rail' || r0.off) continue; const m = r0.h.length; for (const e of [0, m - 1]) { const x = r0.pts[e * 2], z = r0.pts[e * 2 + 1]; if (!inside(x, z)) continue;
    const k2 = e === 0 ? 1 : m - 2, rx = r0.pts[k2 * 2] - x, rz = r0.pts[k2 * 2 + 1] - z, rl = Math.hypot(rx, rz) || 1;
    for (const d of D) { const n = d.h.length, ex = [[0, 1], [n - 1, n - 2]]; let atEnd = false, side = false;
      for (const [i, j] of ex) { if (Math.hypot(d.pts[i * 2] - x, d.pts[i * 2 + 1] - z) >= 2) continue; atEnd = true; const ux = d.pts[i * 2] - d.pts[j * 2], uz = d.pts[i * 2 + 1] - d.pts[j * 2 + 1], ul = Math.hypot(ux, uz) || 1; if ((ux * rx + uz * rz) / ul / rl < MOUTH_COS) side = true; } /* (at the deck's own end: a road going on in line from it is its approach; one coming in from the side is a junction on the deck's end, its parapet across that road's mouth) */
      if (atEnd) continue; let hit = false; /* (at the deck's end: a road coming in from its side gets the parapet opened there (roads.js mouthAt, switch on); one meeting the deck mid-way from its side has a parapet across its mouth) */
      for (let i = 0; i + 1 < n && !hit; i++) { const ax = d.pts[i * 2], az = d.pts[i * 2 + 1], dx = d.pts[i * 2 + 2] - ax, dz = d.pts[i * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); if (Math.hypot(x - ax - dx * t, z - az - dz * t) <= d.hw + 1.5) hit = true; }
      if (hit) { out.push([x, z]); break; } } } }
  return out; }
export const LEVEL_OVERLAP_DY = 1, LEVEL_STACK_DY = 4; /* (LEVEL_STACK_DY: that far apart one can pass under the other: a viaduct over a street, stacked, not this) */
export function levelOverlaps(L, inside = () => true) { const R = L.net.runs.filter((q) => q.kind !== 'rail' && !q.minor && q.off !== 'tube' && q.off !== 'rails'), out = [];
  for (const a of R) { const m = a.h.length; for (let i = 0; i + 1 < m; i++) { const ax = a.pts[i * 2], az = a.pts[i * 2 + 1], dx = a.pts[i * 2 + 2] - ax, dz = a.pts[i * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-3) continue;
    for (let t = 0; t < l; t += 2) { const x = ax + dx * t / l, z = az + dz * t / l; if (!inside(x, z)) continue; const y = a.h[i] + (a.h[i + 1] - a.h[i]) * t / l;
      for (const b of R) { if (b === a) continue; for (let k = 0; k + 1 < b.h.length; k++) { const bx = b.pts[k * 2], bz = b.pts[k * 2 + 1], ex = b.pts[k * 2 + 2] - bx, ez = b.pts[k * 2 + 3] - bz, L2 = ex * ex + ez * ez; if (L2 < 1e-6) continue;
        const u = ((x - bx) * ex + (z - bz) * ez) / L2; if (u < 0 || u > 1) continue; const d = Math.abs((x - bx) * ez - (z - bz) * ex) / Math.sqrt(L2), dep = a.hw + b.hw - d; if (dep <= 0.2) continue;
        if (Math.abs((dx * ex + dz * ez) / l / Math.sqrt(L2)) < 0.87) continue; const dy = y - (b.h[k] + (b.h[k + 1] - b.h[k]) * u); if (Math.abs(dy) <= LEVEL_OVERLAP_DY || Math.abs(dy) >= LEVEL_STACK_DY) continue; out.push([x, z, Math.min(dep, 2 * Math.min(a.hw, b.hw)), dy]); } } } } }
  return out; }
export const PROPS = ['cross_slope_max', 'height_vs_dem_max', 'no_step', 'traffic_on_deck', 'portal_near', 'structure', 'uv_seam_max', 'gore_present', 'kerb_off_max', 'wall_len', 'wall_present', 'deck_vs_lidar_max', 'end_meets', 'deck_end_clear', 'rail_vs_dem_max', 'rail_structure', 'deck_vs_banks_max', 'rail_clear_min', 'deck_curv_max', 'deck_twin_dy_max', 'level_overlap_max', 'deck_mouth_blocked', 'deck_over_min', 'width_per_lane_max'];
export const casesFile = (id) => `${REPO}tools/roads/cases/${id}.json`;
export const loadCases = (id) => (existsSync(casesFile(id)) ? JSON.parse(readFileSync(casesFile(id), 'utf8')) : { place: id, areas: {}, cases: [] });
export const viewerLink = (id, x, z, label = '') => `http://localhost:8358/?viewer&loc=${id}&p=${Math.round(x)},${Math.round(z)},0,180,40,${encodeURIComponent(label)}`;

// the stations within r of x, z: every `step` m along each wanted road's segments that pass within r
export function near(ctx, x, z, r, classes = CLASSES, step = 2) {
  const rows = [];
  ctx.R.forEach((rd, ri) => { if (rd.kind === 'rail' || rd.minor || !classes.includes(rd.kind) || rd.pts.length < 2) return; const P = rd.pts;
    for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1]; if (Math.min(a.x, b.x) > x + r || Math.max(a.x, b.x) < x - r || Math.min(a.z, b.z) > z + r || Math.max(a.z, b.z) < z - r) continue;
      const l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 0.5) continue;
      for (let s = 0; s <= l; s += step) { const t = Math.min(1, s / l) * 0.9999, px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t, d = Math.hypot(px - x, pz - z); if (d > r) continue; const m = measure(ctx, ri, i, t); m.d = d; rows.push(m); } } });
  return rows;
}
// the ends of the game's tubes (non-rail roads), for portal_near
// (and a road's own first or last point in a tube that no other road's tube goes on from: a tube right out to the way's mapped end, #603 step 4)
const tubeEnds = (ctx) => (ctx._ends ||= (() => { const R = ctx.R.filter((rd) => rd.tube && rd.kind !== 'rail'), k = (p) => Math.round(p.x * 2) + ',' + Math.round(p.z * 2), at = new Map();
  for (const rd of R) for (const i of [0, rd.pts.length - 1]) if (rd.tube[i]) at.set(k(rd.pts[i]), (at.get(k(rd.pts[i])) || 0) + 1);
  return R.flatMap((rd) => { const e = []; for (let i = 1; i < rd.pts.length; i++) if (!!rd.tube[i] !== !!rd.tube[i - 1]) e.push(rd.pts[i]); for (const i of [0, rd.pts.length - 1]) if (rd.tube[i] && at.get(k(rd.pts[i])) === 1) e.push(rd.pts[i]); return e; }); })());

// the stored network of the bake's chunk ix, iz (format.js decodeLayout), or null
const DASH = 9; /* (runtime.js roadMat: a lane line's dash period, m) */
async function chunkNet(ctx, ix, iz) { const k = ix + ',' + iz; ctx._nets ||= new Map(); if (ctx._nets.has(k)) return ctx._nets.get(k);
  const { decodeLayout } = await import(REPO + 'src/layout/format.js'), dir = REPO + ctx.L.dir; ctx._idx ||= JSON.parse(readFileSync(dir + 'index.json', 'utf8')); const list = ctx._idx.chunks || ctx._idx;
  const e = Object.values(list).find((c) => c.ix === ix && c.iz === iz); let L = null; if (e?.file) { const b = gunzipSync(readFileSync(dir + e.file)); L = decodeLayout(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); L.net.runs.forEach((r) => { const n = r.h.length; r.s = new Float64Array(n); r.s[0] = r.s0 || 0; for (let i = 1; i < n; i++) r.s[i] = r.s[i - 1] + Math.hypot(r.pts[i * 2] - r.pts[i * 2 - 2], r.pts[i * 2 + 1] - r.pts[i * 2 - 1]); }); }
  ctx._nets.set(k, L); return L; }
const fold = (d) => { const f = ((d % DASH) + DASH) % DASH; return Math.min(f, DASH - f); };
// uv_seam_max: the along coordinates two pieces give one point of a road, where they meet: a chunk's edge (the same road
// stored by both chunks: the same station, by its point) and a way's end (the next way on, end to end and in line)
async function uvSeam(ctx, c, r) {
  const [ix, iz] = chunkOf(c.x, c.z), nets = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = await chunkNet(ctx, ix + a, iz + b); if (L) nets.push(L); }
  const street = (q) => !q.minor && q.kind !== 'rail', K = (x, z) => Math.round(x * 100) + ',' + Math.round(z * 100); let worst = 0, at = null, n = 0;
  const pts = new Map(); for (const L of nets) for (const q of L.net.runs) { if (!street(q)) continue; for (let i = 0; i < q.h.length; i++) { const x = q.pts[i * 2], z = q.pts[i * 2 + 1]; if (Math.hypot(x - c.x, z - c.z) > r) continue; const j = i + 1 < q.h.length ? i : i - 1, k = K(x, z) + ':' + q.kind + ':' + q.hw + ':' + Math.round(Math.atan2(q.pts[j * 2 + 3] - q.pts[j * 2 + 1], q.pts[j * 2 + 2] - q.pts[j * 2]) * 20); /* (the same road: its point, class, width and way on there) */ (pts.get(k) || pts.set(k, []).get(k)).push([q.s[i], x, z]); } }
  for (const v of pts.values()) for (let i = 1; i < v.length; i++) { n++; const d = fold(v[i][0] - v[0][0]); if (d > worst) { worst = d; at = [Math.round(v[0][1]), Math.round(v[0][2])]; } }
  for (const L of nets) { const ends = new Map(); for (const q of L.net.runs) { if (!street(q)) continue; const m = q.h.length; ends.set(K(q.pts[m * 2 - 2], q.pts[m * 2 - 1]), [...(ends.get(K(q.pts[m * 2 - 2], q.pts[m * 2 - 1])) || []), q]); }
    for (const q of L.net.runs) { if (!street(q) || q.h.length < 2 || Math.hypot(q.pts[0] - c.x, q.pts[1] - c.z) > r) continue; const ux = q.pts[2] - q.pts[0], uz = q.pts[3] - q.pts[1], ul = Math.hypot(ux, uz) || 1;
      /* (the way it runs on from: the one most in line, within 30 deg (bake.js chainAt); a second way merging there can't run on into it too) */
      let bp = null, bc = Math.cos(Math.PI / 6); for (const p of ends.get(K(q.pts[0], q.pts[1])) || []) { if (p === q) continue; const m = p.h.length, vx = p.pts[m * 2 - 2] - p.pts[m * 2 - 4], vz = p.pts[m * 2 - 1] - p.pts[m * 2 - 3], vl = Math.hypot(vx, vz) || 1, cs = (ux * vx + uz * vz) / ul / vl; if (cs > bc) { bc = cs; bp = p; } }
      if (bp && L.net.junctions.some((J) => !J.lx && Math.hypot(q.pts[0] - J.x, q.pts[1] - J.z) <= J.r + 0.5)) bp = null; /* (a join in a junction's circle: no dashes painted there, runtime.js roadMat dj; markcheck.mjs alike, #608) */
      if (bp) { n++; const d = fold(q.s[0] - bp.s[bp.h.length - 1]); if (d > worst) { worst = d; at = [Math.round(q.pts[0]), Math.round(q.pts[1])]; } } } }
  return { value: +worst.toFixed(3), n, at };
}

// the LiDAR's deck surface (dsm_decks.py's raw stations) -> (x, z) -> its height within 3 m, or null
const truths = new Map();
function deckTruth(id) { if (truths.has(id)) return truths.get(id); const f = demDir(id).replace(/\/dem\/[^/]+\/truth\/$/, `/dsm/${id}/deck_truth.json`); let T = null;
  if (existsSync(f)) { const P = JSON.parse(readFileSync(f, 'utf8')), g = new Map(), C = 10; for (const p of P) { const k = Math.floor(p[0] / C) * 100003 + Math.floor(p[1] / C); (g.get(k) || g.set(k, []).get(k)).push(p); }
    T = (x, z) => { let bd = 3, y = null; for (let i = Math.floor(x / C) - 1; i <= Math.floor(x / C) + 1; i++) for (let j = Math.floor(z / C) - 1; j <= Math.floor(z / C) + 1; j++) for (const p of g.get(i * 100003 + j) || []) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; y = p[2]; } } return y; }; }
  truths.set(id, T); return T; }
// one case -> { id, property, threshold, value, pass, n, at, chunk, why }
export async function evalCase(ctx, c) {
  const r = c.r ?? 15, out = { id: c.id, property: c.property, threshold: c.threshold, chunk: chunkOf(c.x, c.z).join() };
  if (c.property === 'uv_seam_max') { const u = await uvSeam(ctx, c, r); return { ...out, ...u, pass: u.n > 0 && u.value <= c.threshold, why: u.n ? null : 'no road piece meets another within r' }; }
  if (c.property === 'gore_present') { const { gores } = await import(REPO + 'src/layout/outline.js'), L = await chunkNet(ctx, ...chunkOf(c.x, c.z)); const g = L ? gores(L.net).filter((q) => Math.hypot(q.x - c.x, q.z - c.z) <= r) : [];
    return { ...out, value: g.length, pass: g.length >= c.threshold, n: g.length, at: g[0] ? [Math.round(g[0].x), Math.round(g[0].z)] : null, why: L?.net.warp ? null : 'not measured roads (gores are measured-only)' }; }
  if (c.property === 'wall_len' || c.property === 'wall_present') { let len = 0, at = null; const [ix, iz] = chunkOf(c.x, c.z);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const W = ctx.L.chunkAt(ix + a, iz + b)?.m?.fine?.walls; if (!W) continue;
      for (let q = 0; q < W.length; q += 13) { const ax = W[q], az = W[q + 1], bx = W[q + 2], bz = W[q + 3], l = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.ceil(l / 0.5)); for (let i = 0; i < m; i++) { const t = (i + 0.5) / m, px = ax + (bx - ax) * t, pz = az + (bz - az) * t; if (Math.hypot(px - c.x, pz - c.z) <= r) { len += l / m; at ||= [Math.round(px), Math.round(pz)]; } } } }
    return { ...out, value: +len.toFixed(1), pass: c.property === 'wall_len' ? len <= c.threshold : len >= c.threshold, n: 1, at }; }
  if (c.property === 'kerb_off_max') { const rows = near(ctx, c.x, c.z, r, c.roads || CLASSES); let worst = null, n = 0; for (const m of rows) for (const k of m.kerb || []) { n++; const v = Math.abs(k - 0.15); if (!worst || v > worst[0]) worst = [v, m]; }
    if (!worst) return { ...out, value: null, pass: false, n: rows.length, why: 'no kerb within r' }; return { ...out, value: +worst[0].toFixed(3), pass: worst[0] <= c.threshold, n, at: [Math.round(worst[1].x), Math.round(worst[1].z)] }; }
  if (c.property === 'portal_near') { let best = Infinity, at = null; for (const p of tubeEnds(ctx)) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < best) { best = d; at = [Math.round(p.x), Math.round(p.z)]; } }
    return { ...out, value: Number.isFinite(best) ? +best.toFixed(1) : null, pass: best <= c.threshold, at, n: 1 }; }
  const rows = near(ctx, c.x, c.z, r, c.roads || CLASSES);
  if (c.property === 'rail_vs_dem_max' || c.property === 'rail_structure' || c.property === 'deck_vs_banks_max') { const L = await chunkNet(ctx, ...chunkOf(c.x, c.z)); if (!L) return { ...out, value: null, pass: false, why: 'the chunk has no baked layout (falls back to today\'s roads)' };
    const dem = ctx.dem; let worst = null, at = null, n = 0, best = Infinity, st = null;
    for (const q of L.net.runs) { const rail = q.kind === 'rail'; if (c.property !== 'deck_vs_banks_max' && !rail) continue; if (c.property === 'deck_vs_banks_max' && (rail || q.off !== 'deck')) continue;
      for (let i = 0; i < q.h.length; i++) { const x = q.pts[i * 2], z = q.pts[i * 2 + 1], d = Math.hypot(x - c.x, z - c.z); if (d > r) continue;
        if (c.property === 'rail_structure') { if (d < best) { best = d; st = q.off === 'tube' || q.off === 'rails' ? 'tube' : q.off === 'deck' ? 'deck' : 'grade'; } continue; }
        if (c.property === 'rail_vs_dem_max') { if (q.off || underDeck(L, x, z)) continue; const t = dem?.(x, z); if (t == null) continue; /* (not under a deck: the bare earth there is filled in between the deck's sides, the survey can't see under it; LiDAR ground points either side put the Harlem Line's floor at 6.2-6.9 m where the DEM under the bridge says 8.5, #603 step 4c) */ n++; const v = q.h[i] - t; if (worst == null || Math.abs(v) > Math.abs(worst)) { worst = v; at = [Math.round(x), Math.round(z)]; } continue; }
        const j = Math.min(i + 1, q.h.length - 1), k = Math.max(i - 1, 0), dx = q.pts[j * 2] - q.pts[k * 2], dz = q.pts[j * 2 + 1] - q.pts[k * 2 + 1], l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
        const v = []; for (const o of [-25, -20, 20, 25]) { const y = dem?.(x - uz * o, z + ux * o); if (y != null) v.push(y); } if (!v.length) continue; n++; const g = q.h[i] - Math.max(...v); if (worst == null || Math.abs(g) > Math.abs(worst)) { worst = g; at = [Math.round(x), Math.round(z)]; } } }
    if (c.property === 'rail_structure') return { ...out, value: st, pass: st === c.threshold, n: st ? 1 : 0, why: st ? null : 'no railway within r' };
    if (worst == null) return { ...out, value: null, pass: false, n, why: 'nothing measured within r (no DEM truth, or no open railway / deck)' };
    return { ...out, value: +Math.abs(worst).toFixed(3), signed: +worst.toFixed(3), pass: Math.abs(worst) <= c.threshold, n, at }; }
  if (c.property === 'deck_over_min' || c.property === 'width_per_lane_max') { const L = await chunkNet(ctx, ...chunkOf(c.x, c.z)); if (!L) return { ...out, value: null, pass: false, why: 'the chunk has no baked layout (falls back to today\'s roads)' };
    if (c.property === 'width_per_lane_max') { let worst = 0, at = null, n = 0; for (const q of L.net.runs) { if (q.kind === 'rail' || q.minor) continue; if (!q.pts.some((v, i) => i % 2 === 0 && Math.hypot(v - c.x, q.pts[i + 1] - c.z) <= r)) continue; n++; const w = 2 * q.hw / Math.max(1, q.lanes || 1); if (w > worst) { worst = w; at = [Math.round(q.pts[0]), Math.round(q.pts[1])]; } } return { ...out, value: +worst.toFixed(2), pass: worst <= c.threshold, n, at }; }
    let least = Infinity, at = null, n = 0; const D = L.net.runs.filter((q) => q.off === 'deck' && q.kind !== 'rail'), U = L.net.runs.filter((q) => q.off !== 'deck' && q.off !== 'tube' && q.kind !== 'rail');
    for (const d of D) for (let i = 0; i + 1 < d.h.length; i++) { const A = [d.pts[i * 2], d.pts[i * 2 + 1]], B = [d.pts[i * 2 + 2], d.pts[i * 2 + 3]];
      for (const u of U) for (let k = 0; k + 1 < u.h.length; k++) { const C = [u.pts[k * 2], u.pts[k * 2 + 1]], E = [u.pts[k * 2 + 2], u.pts[k * 2 + 3]], den = (B[0] - A[0]) * (E[1] - C[1]) - (B[1] - A[1]) * (E[0] - C[0]); if (Math.abs(den) < 1e-9) continue;
        const t = ((C[0] - A[0]) * (E[1] - C[1]) - (C[1] - A[1]) * (E[0] - C[0])) / den, v = ((C[0] - A[0]) * (B[1] - A[1]) - (C[1] - A[1]) * (B[0] - A[0])) / den; if (t <= 0.02 || t >= 0.98 || v <= 0.02 || v >= 0.98) continue; const x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t; if (Math.hypot(x - c.x, z - c.z) > r) continue;
        const yd = d.h[i] + (d.h[i + 1] - d.h[i]) * t, yu = u.h[k] + (u.h[k + 1] - u.h[k]) * v; if (yd < yu - 0.5) continue; n++; if (yd - yu < least) { least = yd - yu; at = [Math.round(x), Math.round(z)]; } } }
    return n ? { ...out, value: +least.toFixed(2), pass: least >= c.threshold, n, at } : { ...out, value: null, pass: false, n, why: 'no road crossing under a deck within r' }; }
  if (c.property === 'deck_mouth_blocked') { const L = await chunkNet(ctx, ...chunkOf(c.x, c.z)); if (!L) return { ...out, value: null, pass: false, why: 'the chunk has no baked layout (falls back to today\'s roads)' };
    const b = deckMouths(L, (x, z) => Math.hypot(x - c.x, z - c.z) <= r); return { ...out, value: b.length, pass: b.length <= c.threshold, n: b.length, at: b[0] ? b[0].map(Math.round) : null }; }
  if (c.property === 'level_overlap_max') { const L = await chunkNet(ctx, ...chunkOf(c.x, c.z)); if (!L) return { ...out, value: null, pass: false, why: 'the chunk has no baked layout (falls back to today\'s roads)' };
    const o = levelOverlaps(L, (x, z) => Math.hypot(x - c.x, z - c.z) <= r); const worst = o.reduce((m, q) => (q[2] > m[2] ? q : m), [0, 0, 0]);
    return { ...out, value: +worst[2].toFixed(2), pass: worst[2] <= c.threshold, n: o.length, at: o.length ? [Math.round(worst[0]), Math.round(worst[1])] : null }; }
  if (c.property === 'deck_curv_max' || c.property === 'deck_twin_dy_max') { const L = await chunkNet(ctx, ...chunkOf(c.x, c.z)); if (!L) return { ...out, value: null, pass: false, why: 'the chunk has no baked layout (falls back to today\'s roads)' };
    const D = L.net.runs.filter((q) => q.off === 'deck' && q.kind !== 'rail'); let worst = 0, at = null, n = 0;
    const res = (q) => { const m = q.h.length, S = [0]; for (let i = 1; i < m; i++) S.push(S[i - 1] + Math.hypot(q.pts[i * 2] - q.pts[i * 2 - 2], q.pts[i * 2 + 1] - q.pts[i * 2 - 1])); const out2 = []; for (let t = 0; t <= S[m - 1] + 1e-6; t += 5) { let i = 0; while (i < m - 2 && S[i + 1] < t) i++; const f = (t - S[i]) / ((S[i + 1] - S[i]) || 1); out2.push([q.pts[i * 2] + (q.pts[i * 2 + 2] - q.pts[i * 2]) * f, q.pts[i * 2 + 1] + (q.pts[i * 2 + 3] - q.pts[i * 2 + 1]) * f, q.h[i] + (q.h[i + 1] - q.h[i]) * f]); } return out2; };
    if (c.property === 'deck_curv_max') { for (const q of D) { const P = res(q); for (let k = 1; k + 1 < P.length; k++) { if (Math.hypot(P[k][0] - c.x, P[k][1] - c.z) > r) continue; n++; const v = Math.abs(P[k + 1][2] - 2 * P[k][2] + P[k - 1][2]) / 25; if (v > worst) { worst = v; at = [Math.round(P[k][0]), Math.round(P[k][1])]; } } }
      return { ...out, value: +worst.toFixed(4), pass: worst <= c.threshold, n, at, why: n ? null : 'no deck within r' }; }
    for (const a of D) for (const b of D) { if (a === b) continue; const Pa = res(a); for (let k = 0; k < Pa.length; k++) { const [x, z, y] = Pa[k]; if (Math.hypot(x - c.x, z - c.z) > r) continue; const ka = Math.min(k + 1, Pa.length - 1), kb = Math.max(k - 1, 0), ux = Pa[ka][0] - Pa[kb][0], uz = Pa[ka][1] - Pa[kb][1], ul = Math.hypot(ux, uz) || 1;
      for (let i = 0; i + 1 < b.h.length; i++) { const bx = b.pts[i * 2], bz = b.pts[i * 2 + 1], ex = b.pts[i * 2 + 2] - bx, ez = b.pts[i * 2 + 3] - bz, L2 = ex * ex + ez * ez; if (L2 < 1e-6) continue; const t0 = ((x - bx) * ex + (z - bz) * ez) / L2; if (t0 < 0 || t0 > 1) continue; const d = Math.hypot(x - bx - ex * t0, z - bz - ez * t0); if (d > a.hw + b.hw + 3 || Math.abs((ux * ex + uz * ez) / ul / Math.sqrt(L2)) < Math.cos(Math.PI * 25 / 180)) continue;
        n++; const v = Math.abs(y - (b.h[i] + (b.h[i + 1] - b.h[i]) * t0)); if (v > worst) { worst = v; at = [Math.round(x), Math.round(z)]; } } } }
    return { ...out, value: +worst.toFixed(3), pass: worst <= c.threshold, n, at, why: n ? null : 'no two decks side by side within r' }; }
  if (c.property === 'rail_clear_min') { const L = await chunkNet(ctx, ...chunkOf(c.x, c.z)); if (!L) return { ...out, value: null, pass: false, why: 'the chunk has no baked layout (falls back to today\'s roads)' };
    const R = L.net.runs, rails = R.filter((q) => q.kind === 'rail' && !q.off); let least = Infinity, at = null, n = 0;
    for (const q of R) { if (q.off !== 'deck' || q.kind === 'rail') continue; for (let i = 0; i + 1 < q.h.length; i++) { const ax = q.pts[i * 2], az = q.pts[i * 2 + 1], dx = q.pts[i * 2 + 2] - ax, dz = q.pts[i * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-3) continue;
      for (let t = 0; t <= l; t += 0.5) { const x = ax + dx * t / l, z = az + dz * t / l; if (Math.hypot(x - c.x, z - c.z) > r) continue; const yd = q.h[i] + (q.h[i + 1] - q.h[i]) * t / l;
        for (const rl of rails) for (let k = 0; k + 1 < rl.h.length; k++) { const bx = rl.pts[k * 2], bz = rl.pts[k * 2 + 1], ex = rl.pts[k * 2 + 2] - bx, ez = rl.pts[k * 2 + 3] - bz, L2 = ex * ex + ez * ez || 1e-9, u = Math.max(0, Math.min(1, ((x - bx) * ex + (z - bz) * ez) / L2)); if (Math.hypot(x - bx - ex * u, z - bz - ez * u) > 0.5) continue;
          n++; const cl = yd - (rl.h[k] + (rl.h[k + 1] - rl.h[k]) * u); if (cl < least) { least = cl; at = [Math.round(x), Math.round(z)]; } } } } }
    if (!n) return { ...out, value: null, pass: false, why: 'no railway under a deck within r' };
    return { ...out, value: +least.toFixed(3), pass: least >= c.threshold, n, at }; }
  if (c.property === 'end_meets' || c.property === 'deck_end_clear') { const L = await chunkNet(ctx, ...chunkOf(c.x, c.z)); if (!L) return { ...out, value: null, pass: false, why: 'the chunk has no baked layout (falls back to today\'s roads)' };
    const R = L.net.runs, segAt = (o, x, z) => { let bd = Infinity, h = NaN; for (let i = 0; i + 1 < o.h.length; i++) { const ax = o.pts[i * 2], az = o.pts[i * 2 + 1], dx = o.pts[i * 2 + 2] - ax, dz = o.pts[i * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < bd) { bd = d; h = o.h[i] + (o.h[i + 1] - o.h[i]) * t; } } return [bd, h]; };
    let worst = 0, at = null, n = 0;
    for (const r0 of R) { if (r0.kind === 'rail') continue; const m = r0.h.length; for (const e of [0, m - 1]) { const x = r0.pts[e * 2], z = r0.pts[e * 2 + 1]; if (Math.hypot(x - c.x, z - c.z) > r) continue; if (c.property === 'deck_end_clear' && r0.off !== 'deck') continue;
      for (const o of R) { if (o === r0 || o.kind === 'rail' || o.off === 'tube') continue; const [d, h] = segAt(o, x, z); const sharesEnd = [0, o.h.length - 1].some((k) => Math.hypot(o.pts[k * 2] - x, o.pts[k * 2 + 1] - z) < 0.05);
        if (c.property === 'end_meets') { if (d > 1 || o.off === 'deck' && r0.off !== 'deck' && !sharesEnd) continue; n++; const g = Math.abs(h - r0.h[e]); if (g > worst) { worst = g; at = [Math.round(x), Math.round(z)]; } }
        else if (!sharesEnd && !o.off && d < o.hw - 0.5) { n++; worst++; at = [Math.round(x), Math.round(z)]; } } } }
    if (c.property === 'end_meets' && !n) return { ...out, value: null, pass: false, why: 'no road end meets another within r' };
    return { ...out, value: +worst.toFixed(3), pass: worst <= c.threshold, n, at }; }
  if (c.property === 'deck_vs_lidar_max') { const T = deckTruth(ctx.w?.loc?.id || 'nyc'); if (!T) return { ...out, value: null, pass: false, why: 'no LiDAR deck truth cached (tools/roads/dsm_decks.py)' }; let worst = null, n = 0;
    for (const m of rows) { if (m.deck == null) continue; const t = T(m.x, m.z); if (t == null) continue; n++; const v = m.deck - t; if (!worst || Math.abs(v) > Math.abs(worst[0])) worst = [v, m]; }
    if (!worst) return { ...out, value: null, pass: false, n: rows.length, why: rows.length ? 'no deck with LiDAR truth within r' : 'no road within r' };
    return { ...out, value: +Math.abs(worst[0]).toFixed(3), pass: Math.abs(worst[0]) <= c.threshold, n, at: [Math.round(worst[1].x), Math.round(worst[1].z)] }; }
  if (c.property === 'structure') { const s = rows.sort((p, q) => p.d - q.d)[0], v = !s ? null : s.st === 'tunnel' ? 'tunnel' : s.st === 'elevated' ? 'bridge' : 'grade';
    return { ...out, value: v, pass: v === c.threshold, n: rows.length, at: s ? [Math.round(s.x), Math.round(s.z)] : null, why: s ? null : 'no road within r' }; }
  const key = { cross_slope_max: 'cs', height_vs_dem_max: 'dz', no_step: 'step', traffic_on_deck: 'traffic' }[c.property];
  if (!key) return { ...out, value: null, pass: false, why: `unknown property (${PROPS.join(', ')})` };
  let worst = null; for (const m of rows) if (m[key] != null && (!worst || Math.abs(m[key]) > Math.abs(worst[key]))) worst = m;
  if (!worst) return { ...out, value: null, pass: false, n: rows.length, why: rows.length ? `nothing measured (${key === 'dz' ? 'no DEM truth here, or not at grade' : 'not at grade'})` : 'no road within r' };
  const v = Math.abs(worst[key]); return { ...out, value: +v.toFixed(3), pass: v <= c.threshold, n: rows.length, at: [Math.round(worst.x), Math.round(worst.z)] };
}
export const evalCases = async (ctx, cases) => { const out = []; for (const c of cases) out.push(await evalCase(ctx, c)); return out; };

export function casesTable(id, res, cases) {
  const by = new Map(cases.map((c) => [c.id, c])), L = [];
  L.push(`cases (${id}): ${res.filter((r) => r.pass).length} pass, ${res.filter((r) => !r.pass).length} fail of ${res.length}`);
  for (const r of res) { const c = by.get(r.id); L.push(`  ${r.pass ? 'pass' : 'FAIL'}  ${r.id.padEnd(30)} ${r.property.padEnd(18)} ${String(r.value ?? '-').padStart(7)} vs ${String(r.threshold).padEnd(6)} ${r.why || ''}${r.pass ? '' : '  ' + viewerLink(id, c.x, c.z, r.id)}`); }
  return L.join('\n');
}

// viewer pins (.viewer/pins.jsonl, tools/viewer/README.md) -> draft cases: the property guessed from the note's words,
// for a person to check (threshold, property) before committing
export function pinsToCases(id, lines) {
  const guess = (n) => (/bank|tilt|cross|camber|slope/i.test(n) ? ['cross_slope_max', 0.03] : /portal|mouth|tunnel/i.test(n) ? ['portal_near', 15] : /step|ledge|cliff|jump/i.test(n) ? ['no_step', 0.05] : /car|traffic|lane/i.test(n) ? ['traffic_on_deck', 0.3] : /bridge|viaduct|deck/i.test(n) ? ['structure', 'bridge'] : ['height_vs_dem_max', 0.3]);
  return lines.filter((p) => p.loc === id).map((p) => { const [property, threshold] = guess(p.note || ''); return { id: 'pin-' + String(p.time).replace(/\D/g, '').slice(0, 14), x: Math.round(p.x), z: Math.round(p.z), property, threshold, note: p.note || '', source: `viewer pin ${p.time}${p.view?.link ? ' ' + p.view.link : ''}`, draft: true }; });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  if (a[0] === 'pins') {
    const id = a[1] || 'nyc', f = opt('--pins') || `${REPO}.viewer/pins.jsonl`, lines = existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    const drafts = pinsToCases(id, lines);
    if (a.includes('--append')) { const C = loadCases(id), have = new Set(C.cases.map((c) => c.id)), add = drafts.filter((d) => !have.has(d.id)); C.cases.push(...add); writeFileSync(casesFile(id), JSON.stringify(C, null, 1) + '\n'); console.log(`${add.length} draft cases added to ${casesFile(id)} (check each property and threshold; drop "draft")`); }
    else console.log(JSON.stringify(drafts, null, 1));
    process.exit(0);
  }
  const id = a[0]; if (!id) { console.error(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n')); process.exit(1); }
  const { roadWorld } = await import('./world.mjs'), { placeRoadsSync } = await import('./place.mjs');
  const C = loadCases(id), only = opt('--only')?.split(','), cases = only ? C.cases.filter((c) => only.includes(c.id)) : C.cases;
  const { ctx } = await roadWorld(id, opt('--bake')), res = await evalCases(ctx, cases), on = placeRoadsSync(id).measured;
  console.log(casesTable(id, res, cases));
  if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify(res, null, 1) + '\n');
  const fails = res.filter((r) => !r.pass).length;
  console.log(on ? (fails ? `GATE: ${fails} cases fail with ${id}'s measured roads on` : 'GATE: all cases pass') : `(${id}'s measured-roads switch is off: reported only, not a gate)`);
  process.exit(on && fails ? 1 : 0);
}

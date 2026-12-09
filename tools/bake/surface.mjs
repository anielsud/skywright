// The measured surface in the layout bake (#638 step 7): a place's roads.json "surface" (tools/roads/place.mjs) names areas
// (game-frame boxes). Inside them the layout's ground roads are baked from the measured products (2022 planimetric pavement
// outlines, 2017 LiDAR top surface: tools/proto/surface/s7_product.py), in the layout's existing format:
//  - heights (surfaceHeights, in bakeLayout after its solve): each station of a street, main road or highway on the ground
//    is pulled to the median of the measured top surface of the roadbed about it, by a weight that rises from 0 at the box's
//    edge to 1 at `blend` m inside it (so the box's edge, and every chunk edge outside it, is today's solve), and falls to 0
//    near a deck's or a tube's end (their profiles are the network's, roads.js) and at the stations the solve pins;
//  - outlines (surfaceChunks, after the bake): inside the zone (the boxes less every deck's and tube's reach) the 2022
//    roadbed is the carriageway and the sidewalks and medians the pavement (surfaceOutline.mjs). The chunks the zone
//    touches store their outlines (format.js op), so the game meshes them as they are.
// Markings, kerbs, traffic lanes, physics and walls come from the existing code on that surface. Decks and tubes stay today's.
// Product: SKY_SURFACE_DIR, or ~/.cache/skywright-real/<place>/planimetric/out/bake/surface_<area>.json (never committed, as
// the DEM truth cache). A missing product with the switch on fails the bake.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { placeRoadsSync } from '../roads/place.mjs';
import { decodeLayout, withEdge } from '../../src/layout/format.js';
import { makeRules, latticeGround, portalsOf, DECK_SIDE, TUBE_SIDE, PAVE_SLOPE } from '../../src/layout/rules.js';
import { latticeOf } from '../../src/layout/mesh.js';
import { surfaceOutlines, splitAtGrid, bool, CLIP } from './surfaceOutline.mjs';
import CL from '../../vendor/layout/clipper1.mjs';

const MERGE_GAP = 3, LEVEL_SEP = 0.15, LEVEL_D = 30, LEVEL_R = 60, LEVEL_PAD = 8, S_CM = 50000, SIMPLIFY_CM = 10, PAVE_GROW = 0.4, ZONE_PAD = 4, PORTAL_PAD = 30, END_FREE = 10, END_FADE = 30, R_MIN = 1.5, R_MAX = 4, FILL_MIN = 0.3, DECK_AGREE = 3, LEVEL_MAX = 6;
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const toC = (rings) => rings.map((r) => r.map(([X, Z]) => ({ X, Y: Z }))), fromC = (P) => P.map((r) => r.map((p) => [p.X, p.Y]));
const union = (...ps) => bool(CL.ClipType.ctUnion, ps.flat(), null), minus = (a, b) => (a.length && b.length ? bool(CL.ClipType.ctDifference, a, b) : a);
const grow = (rings, d) => { const co = new CL.ClipperOffset(2, 15); co.AddPaths(toC(rings), CL.JoinType.jtRound, CL.EndType.etClosedPolygon); const s = new CL.Paths(); co.Execute(s, d); return fromC(s); };
// Douglas-Peucker on a closed ring (cm), tolerance t
function simplifyRing(r, t) {
  if (r.length < 5) return r; let a = 0, b = 0, bd = -1; for (let i = 1; i < r.length; i++) { const d = Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (d > bd) { bd = d; b = i; } }
  const keep = new Uint8Array(r.length); keep[a] = keep[b] = 1; const go = (i, j) => { const st = [[i, j]]; while (st.length) { const [p, q] = st.pop(); const P = r[p], Q = r[q % r.length], dx = Q[0] - P[0], dz = Q[1] - P[1], L = Math.hypot(dx, dz) || 1; let bi = -1, bv = t;
    for (let k = p + 1; k < q; k++) { const v = Math.abs((r[k][0] - P[0]) * dz - (r[k][1] - P[1]) * dx) / L; if (v > bv) { bv = v; bi = k; } } if (bi >= 0) { keep[bi] = 1; st.push([p, bi], [bi, q]); } } };
  go(0, b); go(b, r.length); const out = r.filter((_, i) => keep[i]); return out.length >= 3 ? out : r;
}
// one measured layer's polygons ([[outer, hole...], ...], cm) as one set of rings: each polygon its outer less its holes, all unioned
const layer = (polys) => union(polys.map((p) => minus(union([simplifyRing(p[0], SIMPLIFY_CM)]), p.slice(1).map((h) => simplifyRing(h, SIMPLIFY_CM)))).flat());
const bbox = (r) => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const [X, Z] of r) { x0 = Math.min(x0, X); z0 = Math.min(z0, Z); x1 = Math.max(x1, X); z1 = Math.max(z1, Z); } return [x0, z0, x1, z1]; };
const near = (rings, cx0, cz0, cx1, cz1) => rings.filter((r) => r.bb[2] >= cx0 * 100 && r.bb[0] <= cx1 * 100 && r.bb[3] >= cz0 * 100 && r.bb[1] <= cz1 * 100);
const indexed = (rings) => splitAtGrid(rings, S_CM).map((r) => Object.assign(r, { bb: bbox(r) }));

// the place's measured surface, or null (switch off)
export function loadSurface(id) {
  const cfg = placeRoadsSync(id).surface; if (!cfg) return null;
  const dir = process.env.SKY_SURFACE_DIR || `${homedir()}/.cache/skywright-real/${id}/planimetric/out/bake/`;
  const areas = cfg.areas.map((a) => { const d = JSON.parse(readFileSync(`${dir}surface_${a.id}.json`, 'utf8')), h = new Int16Array(Buffer.from(d.h, 'base64').buffer.slice(0)), f = new Uint8Array(Buffer.from(d.f, 'base64'));
    return { id: a.id, box: a.box, x0: d.x0, z0: d.z0, res: d.res, nx: d.nx, nz: d.nz, h, f, tarmacPolys: d.tarmac, pavePolys: d.pave }; });
  const T = indexed(layer(areas.flatMap((a) => a.tarmacPolys))), P = indexed(grow(layer(areas.flatMap((a) => a.pavePolys)), Math.round(PAVE_GROW * 100)));
  const boxes = indexed(union(areas.map((a) => { const [x0, z0, x1, z1] = a.box.map((v) => Math.round(v * 100)); return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; })));
  return { kind: cfg.kind, blend: cfg.blend, areas, T, P, boxes, dir };
}

// the weight of the measured surface at (x, z): 0 outside every box, rising to 1 at `blend` m inside
const weightAt = (S, x, z) => { let w = 0; for (const a of S.areas) { const [x0, z0, x1, z1] = a.box, d = Math.min(x - x0, x1 - x, z - z0, z1 - z); if (d > 0) w = Math.max(w, sstep(d / S.blend)); } return w; };
// the measured top surface about (x, z) within radius rr (m): median of the roadbed cells' heights, with what they are; null where too few
function sampleAt(S, x, z, rr) {
  for (const a of S.areas) { const i0 = Math.floor((x - rr - a.x0) / a.res), i1 = Math.floor((x + rr - a.x0) / a.res), j0 = Math.floor((z - rr - a.z0) / a.res), j1 = Math.floor((z + rr - a.z0) / a.res); if (i0 < 0 || j0 < 0 || i1 >= a.nx || j1 >= a.nz) continue;
    const v = []; let n = 0, deck = 0, lower = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const cx = a.x0 + (i + 0.5) * a.res, cz = a.z0 + (j + 0.5) * a.res; if (Math.hypot(cx - x, cz - z) > rr) continue; n++; const k = j * a.nx + i, hv = a.h[k]; if (hv === -32768) continue; v.push(hv / 100); if (a.f[k] & 2) deck++; if (a.f[k] & 4) lower++; }
    if (v.length < 4 || v.length < FILL_MIN * n) return null; v.sort((p, q) => p - q); return { y: v[v.length >> 1], n: v.length, deck: deck - lower > v.length / 2 }; }
  return null;
}
// in bakeLayout (src/layout/bake.js) after the solve: the ground roads' stations in the areas pulled to the measured surface
export function surfaceHeights(S, { V, h, runs, pins, log }) {
  const ends = []; for (const r of runs) { if (r.cutA) ends.push(r.pts[0]); if (r.cutB) ends.push(r.pts[r.pts.length - 1]); }
  const pinAt = []; for (const k of pins.keys()) if (weightAt(S, V[k].x, V[k].z) > 0) pinAt.push([V[k].x, V[k].z]);
  const endW = (x, z) => { let d = Infinity; for (const [ex, ez] of ends) d = Math.min(d, Math.hypot(ex - x, ez - z)); for (const [ex, ez] of pinAt) d = Math.min(d, Math.hypot(ex - x, ez - z)); return sstep((d - END_FREE) / END_FADE); };
  /* (the stations where the outlines stay today's for a level change or a highway merge (zone): the profiles kept there too, faded back
     in over END_FADE m: today's kerbs, gores and seams were drawn for today's profiles) */
  const G = runs.filter((r) => !r.minor && r.kind !== 'rail' && ['street', 'main', 'highway'].includes(r.kind)), keepAt = [], CS = 30, cell = new Map();
  G.forEach((r, gi) => r.vars.forEach((v, i) => { if (weightAt(S, V[v].x, V[v].z) <= 0 && !S.areas.some((a) => V[v].x > a.box[0] - 60 && V[v].x < a.box[2] + 60 && V[v].z > a.box[1] - 60 && V[v].z < a.box[3] + 60)) return; const c = Math.floor(V[v].x / CS) * 1e6 + Math.floor(V[v].z / CS); (cell.get(c) || cell.set(c, []).get(c)).push(gi, i); }));
  for (const [c, L] of cell) for (let q = 0; q < L.length; q += 2) { const r = G[L[q]], v = r.vars[L[q + 1]], x = V[v].x, z = V[v].z, y = h[v]; let hit = false; const ci = Math.floor(x / CS), cj = Math.floor(z / CS);
    for (let a = ci - 1; a <= ci + 1 && !hit; a++) for (let b = cj - 1; b <= cj + 1 && !hit; b++) { const M2 = cell.get(a * 1e6 + b) || []; for (let p = 0; p < M2.length && !hit; p += 2) { const r2 = G[M2[p]]; if (r2 === r) continue; const j = M2[p + 1]; if (j + 1 >= r2.vars.length) continue; const A = V[r2.vars[j]], B = V[r2.vars[j + 1]], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - A.x) * dx + (z - A.z) * dz) / L2)), d = Math.hypot(x - A.x - dx * t, z - A.z - dz * t); if (d > LEVEL_D || r2.vars[j] === v || r2.vars[j + 1] === v) continue;
      const y2 = h[r2.vars[j]] + (h[r2.vars[j + 1]] - h[r2.vars[j]]) * t, gap = d - r.hw - r2.hw; if (Math.abs(y2 - y) > LEVEL_SEP + PAVE_SLOPE * Math.max(0, gap) || (r.kind === 'highway' && r2.kind === 'highway' && gap < MERGE_GAP)) hit = true; } }
    if (hit) keepAt.push([x, z]); }
  const keepW = (x, z) => { let d = Infinity; for (const [ex, ez] of keepAt) d = Math.min(d, Math.hypot(ex - x, ez - z)); return sstep(d / END_FADE); };
  const done = new Set(), st = { stations: 0, moved: 0, noData: 0, deckOff: 0, levelOff: 0, kept: 0, d: [] };
  for (const r of runs) { if (r.minor || r.kind === 'rail' || !['street', 'main', 'highway'].includes(r.kind)) continue;
    for (const k of r.vars) { if (done.has(k) || pins.has(k)) continue; const w0 = weightAt(S, V[k].x, V[k].z); if (!(w0 > 0)) continue; done.add(k); st.stations++;
      const m = sampleAt(S, V[k].x, V[k].z, Math.min(R_MAX, Math.max(R_MIN, r.hw * 0.6))); if (!m) { st.noData++; continue; }
      const dy = m.y - h[k]; if (m.deck && Math.abs(dy) > DECK_AGREE) { st.deckOff++; continue; } /* (a ground road over 2017 deck cells with no lower street there: a deck's top, not this road's, unless it agrees) */ if (Math.abs(dy) > LEVEL_MAX) { st.levelOff++; continue; }
      const kw = keepW(V[k].x, V[k].z); if (kw < 1) st.kept++; const w = w0 * endW(V[k].x, V[k].z) * kw; if (!(w > 0)) continue; h[k] += dy * w; st.moved++; st.d.push(Math.abs(dy * w)); } }
  st.d.sort((p, q) => p - q); const q = (f) => (st.d.length ? st.d[Math.min(st.d.length - 1, Math.floor(st.d.length * f))].toFixed(2) : '-');
  log(`  measured surface (#638 step 7, ${S.kind}): ${st.stations} ground stations in ${S.areas.map((a) => a.id).join(', ')}: ${st.moved} moved (|change| p50 ${q(0.5)} m, p90 ${q(0.9)} m, max ${q(1)} m), ${st.noData} no measured roadbed, ${st.deckOff} on a 2017 deck and off it, ${st.levelOff} more than ${LEVEL_MAX} m off, ${st.kept} held towards today's by a level change or a highway merge beside`);
  return st;
}
// the zone (cm rings) about a chunk where the measured outlines replace today's: the boxes less every deck's, tube's and portal's reach
function zone(S, net, cx0, cz0, cx1, cz1, H) {
  const B = near(S.boxes, cx0, cz0, cx1, cz1); if (!B.length) return [];
  const caps = []; for (const r of net.runs) { if (!r.off) continue; const d = Math.round((r.hw + (r.off === 'deck' ? DECK_SIDE : TUBE_SIDE) + ZONE_PAD) * 100), P = r.shape;
    for (let i = 0; i + 1 < P.length / 2; i++) { const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3]; if (Math.max(ax, bx) < cx0 || Math.min(ax, bx) > cx1 || Math.max(az, bz) < cz0 || Math.min(az, bz) > cz1) continue; caps.push(...H.splitAtGrid(H.off([[[Math.round(ax * 100), Math.round(az * 100)], [Math.round(bx * 100), Math.round(bz * 100)]]], d))); } }
  for (const p of portalsOf(net.runs)) { if (p.x < cx0 - PORTAL_PAD || p.x > cx1 + PORTAL_PAD || p.z < cz0 - PORTAL_PAD || p.z > cz1 + PORTAL_PAD) continue; const R = Math.round((p.W + PORTAL_PAD) * 100), X = Math.round(p.x * 100), Z = Math.round(p.z * 100); caps.push([[X - R, Z - R], [X + R, Z - R], [X + R, Z + R], [X - R, Z + R]]); }
  /* (and where two streets on the ground lie side by side at different levels (more than LEVEL_SEP apart, plus PAVE_SLOPE per metre
     of gap between their carriageways: what rules.js keeps as a seam's step, not a slope): one measured roadbed or median across both
     would be drawn sloped between their profiles (a tent of tarmac), so today's outlines, with their seams and walls, stay there) */
  const st = [], cell = new Map(), at = new Map(), CS = 30; net.runs.forEach((r, ri) => { if (r.off || r.minor || r.kind === 'rail') return; for (let i = 0; i < r.h.length; i++) { const x = r.pts[i * 2], z = r.pts[i * 2 + 1]; if (x < cx0 - LEVEL_R || x > cx1 + LEVEL_R || z < cz0 - LEVEL_R || z > cz1 + LEVEL_R) continue; const k = st.length; at.set(ri * 1e5 + i, k); st.push([ri, i, x, z, r.h[i], r.hw]); const c = Math.floor(x / CS) * 1e6 + Math.floor(z / CS); (cell.get(c) || cell.set(c, []).get(c)).push(k); } });
  /* (each station against the other streets' surfaces opposite it: their segments' heights at its nearest point on them) */
  const flag = new Set(); for (const [k, [ri, i, x, z, y, hw]] of st.entries()) { const ci = Math.floor(x / CS), cj = Math.floor(z / CS); for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const q of cell.get(a * 1e6 + b) || []) { const [rj, j] = st[q]; if (rj === ri) continue; const r2 = net.runs[rj];
    for (const j2 of [j - 1, j]) { if (j2 < 0 || j2 + 1 >= r2.h.length) continue; const ax = r2.pts[j2 * 2], az = r2.pts[j2 * 2 + 1], dx = r2.pts[j2 * 2 + 2] - ax, dz = r2.pts[j2 * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d > LEVEL_D) continue;
      const y2 = r2.h[j2] + (r2.h[j2 + 1] - r2.h[j2]) * t; if (Math.abs(y2 - y) > LEVEL_SEP + PAVE_SLOPE * Math.max(0, d - hw - r2.hw) || (net.runs[ri].kind === 'highway' && r2.kind === 'highway' && d - hw - r2.hw < MERGE_GAP)) { /* (or two highway carriageways or ramps meeting (a merge, a diverge, a gore): their profiles differ there, and one measured roadbed across both is drawn creased between them) */ flag.add(k); for (const jj of [j2, j2 + 1]) { const kk = at.get(rj * 1e5 + jj); if (kk != null) flag.add(kk); } } } } }
  for (const k of flag) { const [ri, i] = st[k], r = net.runs[ri], d = Math.round((r.hw + LEVEL_PAD) * 100); for (const j of [i - 1, i + 1]) { if (j < 0 || j >= r.h.length) continue; caps.push(...H.splitAtGrid(H.off([[[Math.round(r.pts[i * 2] * 100), Math.round(r.pts[i * 2 + 1] * 100)], [Math.round(r.pts[j * 2] * 100), Math.round(r.pts[j * 2 + 1] * 100)]]], d))); } }
  return caps.length ? H.minus(B, H.union(caps)) : B;
}
// the band (cm rings) about a chunk's streets on the ground (not minor, not a railway, not a deck's or a tube's) where the measured
// outlines are taken: BAND_T m past a street's half width for the carriageway, BAND_P for the pavement
const BAND_T = 6, BAND_P = 11;
function band(net, cx0, cz0, cx1, cz1, H, which) {
  const caps = []; for (const r of net.runs) { if (r.off || r.minor || r.kind === 'rail') continue; const d = Math.round((r.hw + (which === 'tarmac' ? BAND_T : BAND_P)) * 100), P = r.shape;
    for (let i = 0; i + 1 < P.length / 2; i++) { const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3]; if (Math.max(ax, bx) < cx0 - 30 || Math.min(ax, bx) > cx1 + 30 || Math.max(az, bz) < cz0 - 30 || Math.min(az, bz) > cz1 + 30) continue; caps.push(...H.splitAtGrid(H.off([[[Math.round(ax * 100), Math.round(az * 100)], [Math.round(bx * 100), Math.round(bz * 100)]]], d))); } }
  return caps.length ? H.union(caps) : [];
}
export const SF = (S) => ({ band, zone: (net, cx0, cz0, cx1, cz1, H) => zone(S, net, cx0, cz0, cx1, cz1, H), tarmac: (cx0, cz0, cx1, cz1) => near(S.T, cx0, cz0, cx1, cz1), pave: (cx0, cz0, cx1, cz1) => near(S.P, cx0, cz0, cx1, cz1) });
// does the measured zone reach this chunk (its box, 1 m out)
export const surfaceTouches = (S, ix, iz, size = 500) => S.areas.some((a) => a.box[0] < (ix + 1) * size + 1 && a.box[2] > ix * size - 1 && a.box[1] < (iz + 1) * size + 1 && a.box[3] > iz * size - 1);
const edgeOf = (O, X0, Z0) => { const e = []; for (const [i, m] of O.edgeBits) { const [X, Z] = O.P[i]; if (!m && (X - X0) % 400 === 0 && (Z - Z0) % 400 === 0) continue; e.push(X, Z, m); } return Int32Array.from(e); }; /* (mesh.js edgeOf: the coarse level's edge points) */
// the outlines of one chunk (decoded) with the measured surface (S null: today's, as outline.js chunkOutlines)
export function outlinesOf(S, L, grid, G) {
  const g = latticeGround(grid, latticeOf(L, grid), G), R = makeRules(L.net, g, !!L.city, grid.wl ?? -Infinity, [L.x0 - 30, L.z0 - 30, L.x0 + L.size + 30, L.z0 + L.size + 30]);
  return surfaceOutlines(L.net, L.areas, L, R.seams(L.x0 - 30, L.z0 - 30, L.x0 + L.size + 30, L.z0 + L.size + 30), S ? SF(S) : null);
}
// after bakeLayout: each chunk the zone reaches gets its outlines stored, with its edge points (format.js op, eg), so the check
// and the game mesh them as they are. -> the chunks changed
export function surfaceChunks(S, chunks, grid, Gs, log) {
  const done = [];
  chunks.forEach((c, q) => { if (!surfaceTouches(S, c.ix, c.iz)) return; const b = c.bytes, L = decodeLayout(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const O = outlinesOf(S, L, grid, Gs[q]); if (O.P.length >= 65536) throw new Error(`surface: chunk ${c.ix},${c.iz} has ${O.P.length} outline points`);
    c.bytes = withEdge(b, edgeOf(O, Math.round(L.x0 * 100), Math.round(L.z0 * 100)), { P: O.P, E: O.E }); c.surface = { points: O.P.length, edges: O.E.length }; done.push(`${c.ix},${c.iz} (${O.P.length} points)`); });
  log(`  measured surface outlines stored in ${done.length} chunks: ${done.join(', ')}`);
  return done;
}
// whether a chunk's bytes carry edge points already (surfaceChunks's)
export const hasEdge = (u8) => { const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), hl = dv.getUint32(0, true); return !!JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)).trim()).ne; };

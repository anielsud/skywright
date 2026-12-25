// The JavaScript reference for the game's compiled road ribbons (kern/roads.h): the game no longer runs this file, the
// tests compare the two (tools/test/roadkern.js), so a change to the ribbons is made in both.
// A road's ribbons (#388: built in the road worker, roadWorker.js, as on the page, roads.js buildRoadMeshes): its tarmac,
// shoulders, a city street's pavements and kerbs, a way off the network, embankment skirts; geometry only, no scene and no
// World. The World through hooks (H): sampleGrid (the ground physics drives on), meshH (the baked grid's own height:
// skirts), RS (RoadSurface: two roads' footprints, overlaps), style(rd) (its markings: roadSurface.js roadStyle), J(k)
// (road k's junctions), add(material name, geometry). Materials by name: tarmac, shoulder, sidewalk, kerb, deck, paths, skirt.
import { V3, plainGeometry } from '../../../src/math3.js'; // (no three.js: the road worker loads this, #401)
import { clamp } from '../../../src/noise.js';
import { along, TARMAC_LIFT } from '../../../src/junctions.js';
import { VERGE, PAVE, PAVE_RAMP } from '../../../src/roadgrade.js';

// the ways off the street network (rd.minor): metres they lie over the ground (under a street's tarmac, junctions.js
// TARMAC_LIFT, where the two meet); a city pavement's slab: at most this over the ground at its edge
export const MINOR_LIFT = 0.02, SLAB_OVER = 0.08;

export const frame = (P, i, closed) => { // unit direction and right vector at point i
  const n = P.length, a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
  const d = new V3().subVectors(b, a).setY(0).normalize(); return [d, new V3(-d.z, 0, d.x)];
};
// a strip across the road at every point: rows of lateral offsets (heights from hf(i, x, z, off)), quads only on
// the segments seg(i) allows
// (offs: the same for every row, or per row: offs(i) -> offsets. Rows of different lengths are zipped together
// by their offsets: no cracks where a road's ribbon goes from two vertices across to more)
export const strip = (add, rd, offs, hf, seg, material, uvf, gap = -1, info = null, pt4 = null) => { // gap: a column left open (the verges either side of the tarmac); info: rinfo for every vertex, pt4: rjunc per point (roadSurface.js)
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
  const g = plainGeometry([['position', pos, 3], ['uv', uv, 2], ...(info ? [['rinfo', ri, 3]] : []), ...(pt4 ? [['rjunc', rj, 4]] : [])], idx); // (as a BufferGeometry with computeVertexNormals: math3.js; the page makes one of it, roads.js)
  add(material, g);
};
export const isBr = (rd, i) => !!(rd.bridge?.[i] && rd.bridge?.[(i + 1) % rd.pts.length]);

// A road wholly inside the baked layout's chunks (roads.js marks it rd.lean) is only ever seen from past the layout's reach:
// nearer, the layout draws it and its ribbons are clipped (layout/runtime.js clip). Its ribbons are built from its centre
// line thinned to within LEAN_XZ m across and LEAN_Y m in height (Douglas-Peucker): its points come every ~11 m (the
// grade's stations), two in three of them on a straight, even grade. Bridge and tube points and their neighbours kept (the
// deck's carriageway meets its bridge, roads.js bridgeMeshGen, at every point), the ends kept; S: each kept point's
// distance along the road as it was, so its junctions (rjunc, junctionPoints) land where they did.
export const LEAN_XZ = 1, LEAN_Y = 0.3;
export function leanRoad(rd) {
  const P = rd.pts, n = P.length; if (rd.closed || n < 3) return rd;
  const keep = new Uint8Array(n), br = rd.bridge, tb = rd.tube; keep[0] = keep[n - 1] = 1;
  for (let i = 0; i < n; i++) if (br?.[i] || tb?.[i] || br?.[i - 1] || br?.[i + 1] || tb?.[i - 1] || tb?.[i + 1]) keep[i] = 1;
  const run = (a0, b0) => { const st = [a0, b0]; while (st.length) { const b = st.pop(), a = st.pop(); let wi = -1, wd = 1; const A = P[a], B = P[b], dx = B.x - A.x, dz = B.z - A.z, dy = B.y - A.y, L2 = dx * dx + dz * dz || 1e-9;
    for (let i = a + 1; i < b; i++) { const p = P[i], t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.z - A.z) * dz) / L2)), d = Math.max(Math.hypot(p.x - A.x - dx * t, p.z - A.z - dz * t) / LEAN_XZ, Math.abs(p.y - A.y - dy * t) / LEAN_Y); if (d > wd) { wd = d; wi = i; } }
    if (wi >= 0) { keep[wi] = 1; st.push(a, wi, wi, b); } } };
  for (let a = 0, i = 1; i < n; i++) if (keep[i]) { if (i - a > 1) run(a, i); a = i; }
  let m = 0; for (let i = 0; i < n; i++) m += keep[i]; if (m === n) return rd;
  const S0 = along(P), pts = [], bridge = br ? [] : undefined, tube = tb ? [] : undefined, S = [];
  for (let i = 0; i < n; i++) if (keep[i]) { pts.push(P[i]); bridge?.push(br[i]); tube?.push(tb[i]); S.push(S0[i]); }
  return { ...rd, ...rd._p, pts, bridge, tube, S, lean: false }; // (_p: netCols.js Road's plain values)
}

// O: { city, sidewalk (a city's pavements drawn), deck (decks' and tubes' own tarmac, the layout's places), skirtsOn, SW (skirts' width), junctions }
// O.baked (Low with the layout's ground map, roads.js): { size, keys: [ix, iz, ...] } the baked layout's chunks. A road
// not wholly in them (roads.js isLean: one reaching past the layout, through a chunk that failed its checks, or onto a
// river's bridge) was meshed whole: inside the layout's reach its ribbons were drawn and clipped (discarded) pixel by
// pixel, past it they lay over the ground map's own streets. Its segments on the ground lying wholly in baked chunks
// (with their pavements' reach) aren't meshed now, as a lean road's whole length isn't; its bridges' and tubes' segments
// still are. NYC Low over Manhattan: the road tiles' carriageways ~35-150k triangles a view (#480 ground pixels)
export function roadMesher(O, H) {
  const S = (...a) => strip(H.add, ...a);
  const BK = O.baked ? new Set() : null, BS = O.baked?.size;
  if (BK) for (let i = 0; i + 1 < O.baked.keys.length; i += 2) BK.add(O.baked.keys[i] * 65536 + O.baked.keys[i + 1]);
  const inBaked = (x0, z0, x1, z1) => { for (let i = Math.floor(x0 / BS); i <= Math.floor(x1 / BS); i++) for (let j = Math.floor(z0 / BS); j <= Math.floor(z1 / BS); j++) if (!BK.has(i * 65536 + j)) return false; return true; };
  // (segment i of jp, r metres either side, on the ground and wholly in baked chunks: not meshed)
  const gone = (jp, i, r) => { const n = jp.pts.length, j = (i + 1) % n, a = jp.pts[i], b = jp.pts[j]; if (jp.bridge[i] || jp.bridge[j] || jp.tube[i] || jp.tube[j]) return false;
    return inBaked(Math.min(a.x, b.x) - r, Math.min(a.z, b.z) - r, Math.max(a.x, b.x) + r, Math.max(a.z, b.z) + r); };
  // a road's strips, its segments in baked chunks left out (O.baked); r: how far its ribbons reach from its centre line
  const strips = (rd, r) => (BK && !rd.lean ? (jp, offs, hf, seg, ...a) => S(jp, offs, hf, (i) => seg(i) && !gone(jp, i, r), ...a) : S);

  // (only off a city, only the main roads, only where the grid is half a metre or more off: near the camera the ground
  // detail mesh, World.updateDetail, draws the embankments exactly. #251 drew them for every street: 4.9M triangles
  // in New York, two thirds of its road meshes)
  const SKIRT_MIN = 0.4;
  const skirts = (rd) => {
    if (!O.skirtsOn || rd.minor || (rd.kind === 'street' && rd.real)) return;
    const P = rd.pts, n = P.length, hw = rd.width / 2 + VERGE, rows = [0, 1.5, 4, 8, 13, 20, 30, 42, 60].filter((o) => o < O.SW).concat([O.SW]);
    const need = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (rd.bridge?.[i] || rd.tube?.[i]) continue;
      const p = P[i], [, rt] = frame(P, i, rd.closed);
      for (const s of [-1, 1]) for (const o of rows) { const x = p.x + rt.x * (hw + o) * s, z = p.z + rt.z * (hw + o) * s; if (Math.abs(H.sampleGrid(x, z) - H.meshH(x, z)) > SKIRT_MIN) { need[i] = 1; break; } }
    }
    const ok = (i) => !isBr(rd, i) && (need[i] || need[(i + 1) % n] || need[(i - 1 + n) % n] || need[(i + 2) % n]);
    for (const s of [-1, 1]) {
      const offs = (s < 0 ? rows.slice().reverse() : rows).map((o) => s * (hw + o));
      S(rd, offs, (i, x, z) => H.sampleGrid(x, z), ok, 'skirt', (c, d) => [c, d]); // (from the road's edge, where its shoulder meets it: surf)
    }
  };

  // where a road lies on the ground its surface is the ground physics drives on (World.sampleGrid), not its own profile:
  // where two roads' footprints overlap (side by side at different heights, a slip road, the mouth of a junction)
  // that is one surface, blended between them (RoadSurface.blend), and a ribbon at its own profile sank under it: the
  // ground showed through the road (#228). On a bridge deck or in a tunnel's tube: its own profile.
  const surf = (jp, i, x, z) => (jp.bridge[i] || jp.tube[i] ? jp.pts[i].y : H.sampleGrid(x, z));
  // That blend is a ramp a few metres across, and a ribbon two vertices wide and 8 m between rows cut under it (the
  // ground through the road again): where another road's footprint overlaps this one and the ground is more than MISS
  // metres above what the ribbon would draw, those segments get a row every REFINE metres and a column every REFINE
  // metres across the tarmac (the rows either side zipped to them). Elsewhere (most of every road) as before. What is
  // left under MISS, the detail mesh lies under (World.updateDetail).
  const RS = H.RS, REFINE = 4, MISS = 0.1;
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
      const g = (t, o) => { const [x, z] = at(t, o); return H.sampleGrid(x, z); };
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
    const hw = rd.width / 2, jp = junctionPoints(rd, H.J(k)), m = rd.surf === 1 || rd.surf === 2 ? 'paths' : 'tarmac', info = [hw, m === 'tarmac' ? 32 : rd.surf, (k * 7.31) % 97]; // (the tarmac's style 32: nothing painted, one lane; pathMaterial's look)
    const S = strips(rd, hw + VERGE);
    S(jp, [-hw, hw], (i, x, z) => surf(jp, i, x, z) + MINOR_LIFT, () => true, m, (c, d, o) => [o, d], -1, info, jp.rjunc);
  };
  // A road passing through a junction's box without being one of its roads (a carriageway alongside, a street whose
  // node is just beyond): over the box physics is the box (RoadSurface), which a two-vertex ribbon 16 m between rows
  // can't follow; its segments across a box are refined (rows and columns every REFINE metres, on the ground there).
  const BC = 64, bcell = new Map(), bkey = (i, j) => i * 65536 + j;
  const addBoxes = (list) => { for (const B of list) { const [x0, z0, x1, z1] = B.bb; for (let i = Math.floor(x0 / BC); i <= Math.floor(x1 / BC); i++) for (let j = Math.floor(z0 / BC); j <= Math.floor(z1 / BC); j++) { let L = bcell.get(bkey(i, j)); if (!L) bcell.set(bkey(i, j), (L = [])); L.push(B); } } };
  addBoxes(O.junctions || []);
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
    if (rd.lean) rd = leanRoad(rd);
    if (rd.minor) return minorMesh(rd, k);
    const S = strips(rd, rd.width / 2 + VERGE + (PAVE[rd.kind] ?? 3.5));
    const hw = rd.width / 2, info = [hw, H.style(rd), (k * 7.31) % 97], jp0 = junctionPoints(rd, H.J(k)), mark = orMark(O.city ? null : overlaps(jp0, hw), boxMark(jp0, k, hw)), // (not a city's: New York's every junction mouth, +1.4M triangles; its gentle streets are covered by the detail mesh lying under them, World.updateDetail)
      jp = mark ? refine(jp0, mark) : jp0;
    const nc = Math.ceil(2 * hw / REFINE), fine = Array.from({ length: nc + 1 }, (_, c) => -hw + 2 * hw * c / nc), two = [-hw, hw], cols = mark ? (i) => (jp.fine[i] ? fine : two) : two;
    const lift = TARMAC_LIFT[rd.kind] ?? 0.04; // (the tarmac's: below)
    // (the segments inside a junction's box, out to its mouth: not drawn at all. The shaders cut the ribbon off at the
    // mouth, rjunc; whole segments inside it were ~40 triangles a junction drawn only to be discarded)
    const rj = jp.rjunc, inBox = (q, s, side = 12) => { const c = rj[q * 4 + 2 + s]; return c > 0.5 && Math.floor(c / 16) % 2 === 1 && (c % 32 & side) > 0 && rj[q * 4 + s] <= Math.floor(c / 32) / RJ_Q + 0.61; };
    const open = (i, side = 12) => { const j = (i + 1) % jp.pts.length; return !((inBox(i, 1, side) && inBox(j, 1, side)) || (inBox(i, 0, side) && inBox(j, 0, side)) || (inBox(i, 1, side) && inBox(j, 0, side))); }; // (side: a pavement's, 4 its +x side, 8 its -x: it carries on past a T on the far side)
    if (!O.city || rd.kind === 'highway') S(jp, [-hw - VERGE, -hw, hw, hw + VERGE], (i, x, z) => surf(jp, i, x, z), (i) => !isBr(jp, i) && !(jp.tube[i] && jp.tube[(i + 1) % jp.pts.length]) && open(i), 'shoulder', (c, d, o) => [o, d], 1, info, jp.rjunc);
    // a city street's pavements: the kerb's face (15 cm up from the gutter) and the slabs out to the building line
    if (O.sidewalk && rd.kind !== 'highway' && !rd.baked) {
      // (the kerb and its granite band at the road's height at the kerb; the slab from there out to the building line,
      // level with it unless the ground at its edge (sampleGrid: beside a lone street the slabs' top, roadgrade.js CITY_TOP;
      // where two streets meet at different heights, the open ground blended between them, #228 042034) is higher (it rises
      // to it) or more than SLAB_OVER lower (it comes down to it): so the slab never hangs over the ground or sinks into it)
      const W = PAVE[rd.kind] ?? 3.5, kc = new Float64Array(jp.pts.length * 2).fill(NaN), kerb = (i, x, z, o) => { const s = i * 2 + (o > 0 ? 1 : 0); if (Number.isNaN(kc[s])) { const p = jp.pts[i], f = hw / Math.abs(o); kc[s] = surf(jp, i, p.x + (x - p.x) * f, p.z + (z - p.z) * f); } return kc[s]; };
      const edge = (i, x, z, o) => { const t = kerb(i, x, z, o) + lift + 0.15; if (jp.bridge[i] || jp.tube[i]) return t; const g = H.sampleGrid(x, z) + 0.01; return Math.min(Math.max(t, g), g + SLAB_OVER); };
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
      S(jp, R, (i, x, z, o, c) => (c === E || (wide && c > 0) ? edge(i, x, z, o) : top(i, x, z, o)), okR, 'sidewalk', (c, d, o) => [o, d], -1, info, jp.rjunc);
      S(jp, R.map((o) => -o).reverse(), (i, x, z, o, c) => (c === 0 || (wide && c < E) ? edge(i, x, z, o) : top(i, x, z, o)), okL, 'sidewalk', (c, d, o) => [o, d], -1, info, jp.rjunc);
      S(jp, [hw, hw], (i, x, z, o, c) => kerb(i, x, z, o) + lift + (c === 0 ? 0 : 0.15), okR, 'kerb', (c, d, o) => [o, d], -1, info, jp.rjunc);
      S(jp, [-hw, -hw], (i, x, z, o, c) => kerb(i, x, z, o) + lift + (c === 1 ? 0 : 0.15), okL, 'kerb', (c, d, o) => [o, d], -1, info, jp.rjunc);
    }
    // (lifted over every shoulder, and the bigger road over the smaller: where two lie on one surface, side by side or
    // at a junction's mouth, the major one's tarmac and markings show, not the other's gravel or edge line)
    if (!O.deck) S(jp, cols, (i, x, z) => surf(jp, i, x, z) + lift, open, 'tarmac', (c, d, o) => [o, d], -1, info, jp.rjunc);
    else { // (a baked layout chunk draws the ground's roads, not a deck's or a tube's: those keep today's, at the profile the layout meets, #294)
      const offSeg = (i) => isBr(jp, i) || !!(jp.tube[i] && jp.tube[(i + 1) % jp.pts.length]);
      S(jp, cols, (i, x, z) => surf(jp, i, x, z) + lift, (i) => open(i) && !offSeg(i), 'tarmac', (c, d, o) => [o, d], -1, info, jp.rjunc);
      S(jp, cols, (i, x, z) => surf(jp, i, x, z) + lift, (i) => open(i) && offSeg(i), 'deck', (c, d, o) => [o, d], -1, info, jp.rjunc);
    }
    skirts(rd);
  };
  return { roadMesh, addBoxes };
}

// whether the segment a-b, r metres either side, reaches the polygon ([x, z, ...])
export function segNearPoly(a, b, r, poly) {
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

export const RJ_Q = 16; // (the clearance's steps a metre in rjunc's code; roadSurface.js decodes it)
export function junctionPoints(rd, J) {
  const P = rd.pts, n = P.length, S = rd.S || along(P); // (S: a lean road's distances as they were, leanRoad)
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

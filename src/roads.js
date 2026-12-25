// Road networks at the real places (realworld.js maps them from OpenStreetMap): grading them (gradeReal), carving
// them and the towns into the heightfield, painting them into the baked albedo. (Their meshes: roadsK.js.)
import * as THREE from 'three';
import { shareable, isShared, roadsFrom } from './ground.js';
import { smoothstep, lerp, clamp } from './noise.js';
import { roadCopy, anyBridge, anyTube } from './netCols.js';
import { VERGE, carveGrid, RoadSurface, PAVE, CITY_TOP, inside as inPoly } from './roadgrade.js';
import { levelOut } from './airportGround.js';
// the network's grading (netGrade.js: in the network bake's key, netBake.js NET_CODE; this file isn't, so its meshes can change without a re-bake)
export { resample, gradeReal, gateRoad, gatePins } from './netGrade.js';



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
  carve(w, net, H, N, step, 0.6);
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
  carve(w, net, Hh, R, st, 0.75, true);
}
// The roads into a grid, then every height off the water level (World.shoreSnap). kept: the fine grid, which cityGround and roadSurface read after
function carve(w, net, H, R, st, bench, kept = false) {
  // (with the baked layout, a road wholly in its baked chunks isn't carved into the fine grid: the layout draws and drives
  // there; the fine grid is seen there only before a chunk arrives. 1 s of New York's load, #371)
  if (net.grids) return net.grids.carve(H, R, st, bench, kept);
  carveGrid(w, w.layout ? allRoads(net).filter((rd) => !inLayout(w, rd)) : allRoads(net), H, R, st, bench, net.junctions);
  for (let k = 0; k < H.length; k++) H[k] = w.shoreSnap(H[k]);
}
const allRoads = (net) => [...net.roads, ...(net.rail ? [net.rail] : [])];
// whether a road lies wholly in the baked layout's chunks, with room either side for its carving (World.layoutAround; kept per road)
export const inLayout = (w, rd) => !!w.layout && (rd._c?.lay ? rd._c.lay[rd._k] === 1 : (rd._lay ??= layAll(w, rd))); // (50 m: past a street's carving and the city ground's reach, CITY_REACH)
function layAll(w, rd) {
  const C = rd._c, m = rd.width / 2 + 50; if (!C) { for (const p of rd.pts) if (!w.layoutAround(p.x, p.z, m)) return false; return true; }
  /* (from its columns; a point whose reach touches the same chunks as the one before's needn't look again) */
  const S = w.layout.size, X = C.x, Z = C.z; let a = NaN, b = 0, c = 0, d = 0;
  for (let i = C.start[rd._k], e = C.start[rd._k + 1]; i < e; i++) { const x = X[i], z = Z[i], a1 = Math.floor((x - m) / S), b1 = Math.floor((x + m) / S), c1 = Math.floor((z - m) / S), d1 = Math.floor((z + m) / S); if (a1 === a && b1 === b && c1 === c && d1 === d) continue; if (!w.layoutAround(x, z, m)) return false; a = a1; b = b1; c = c1; d = d1; }
  return true;
}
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
  const paved = (x, z) => { const ci = Math.floor((x - C.x0) * ck), cj = Math.floor((z - C.z0) * ck); return ci >= 0 && cj >= 0 && ci < cn && cj < cn && cd[cj * cn + ci] === 0 && levelOut(x, z) >= pb && !levelled?.(x, z); }, pb = w.loc.padBlend || 700, cn = C.n, ck = cn / C.size, cd = C.d;
  if (net.grids) return net.grids.city(f, dR, st, paved);
  // which vertices are paved ground (looked at only where a street is near): bare in the land cover (no park, lawn or
  // wood), dry, off the airport's and the stunt parks' levelled ground. 0 not yet asked, 1 paved, 2 not
  const open = new Uint8Array(N);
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
        if (!o) o = open[k] = Hh[j * f * HW + i * f] >= wl + 0.6 && paved(x, z) ? 1 : 2;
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
  const L = shareable(Float32Array, N), t = shareable(Float32Array, N); // (shared with the workers: ground.js)
  for (let j = 0; j <= dR; j++) for (let i = 0; i <= dR; i++) {
    const k = j * W + i, h = Hh[j * f * HW + i * f]; L[k] = h; if (!sw[k]) continue;
    const l = sy[k] / sw[k] + CITY_TOP; L[k] = l; t[k] = (1 - smoothstep(CITY_REACH * 0.7, CITY_REACH, dm[k])) * (1 - smoothstep(2.5, 4, Math.abs(l - h)));
  }
  return { L, t, R: dR, st };
}
// embankment/cutting width beside a road on a heightfield of spacing st (physics and the skirt meshes)
export const skirtWidth = (st) => Math.min(60, st * 0.75 + 10);
// The road surface index World.sampleGrid / groundAt read (built once the fine heights are carved)
export function roadSurface(w, net) { const M = !!w.real?.structures;
  if (net.grids) { const S = skirtWidth(w.hStep), B = w.detailGrid()[1] * 1.45; return roadsFrom({ half: w.half, S, cell: 32, B, ...net.grids.surface(w.hStep, S, B, M), jb: net.junctions, jcell: boxCells(net.junctions, w.half, Math.ceil(w.size / 32) + 1) }); }
  return new RoadSurface(w, allRoads(net).flatMap((rd) => (!inLayout(w, rd) ? [rd] : !(anyBridge(rd) || anyTube(rd)) ? [] : M ? offPieces(rd) : [rd])), skirtWidth(w.hStep), w.detailGrid()[1] * 1.45, net.junctions); }
/* (as RoadSurface's constructor has the junctions' boxes: those over each cell of 32 m) */
function boxCells(L, half, nC) { const jc = new Map(), lo = (v) => Math.max(0, Math.floor((v + half) / 32)), hi = (v) => Math.min(nC - 1, Math.floor((v + half) / 32)); L.forEach((B, b) => { const [x0, z0, x1, z1] = B.bb; for (let j = lo(z0); j <= hi(z1); j++) for (let i = lo(x0); i <= hi(x1); i++) { const c = j * nC + i, A = jc.get(c); if (A) A.push(b); else jc.set(c, [b]); } }); return jc; }
/* (the measured roads (#603 step 4c): a road the baked layout draws, with a deck or a tube: only its deck and tube stretches, each a
   piece of its own. Its stretches on the ground are the layout's; the whole road's surface, at the network's heights, stood up to a metre
   over the layout's tarmac past a deck's end (-15,-9: cars under it). Switch off: the whole road, as before) */
const END_MIN = 1; // m
function offPieces(rd) { const P = rd.pts, n = P.length, out = [], off = (i) => (rd.bridge?.[i] && rd.bridge?.[i + 1]) || (rd.tube?.[i] && rd.tube?.[i + 1]);
  for (let a = 0; a + 1 < n; a++) { if (!off(a)) continue; let b = a + 1; while (b + 1 < n && off(b)) b++; const keep = []; for (let i = a; i <= b; i++) if (i === a || i === b || (Math.hypot(P[i].x - P[a].x, P[i].z - P[a].z) >= END_MIN && Math.hypot(P[i].x - P[b].x, P[i].z - P[b].z) >= END_MIN)) keep.push(i); /* (no point within END_MIN of the piece's ends: a deck's last segment 0.1 m long left the one before it a joint, its round end a disc of deck 5 m out over the approach past the deck's end, Cross Bronx ramp: cars 0.47 m under it) */
    const pk = (A) => (A ? keep.map((i) => A[i]) : A); out.push(roadCopy(rd, { pts: pk(P), bridge: pk(rd.bridge), tube: pk(rd.tube), span: pk(rd.span), closed: false, jn: [] })); a = b; }
  return out; } // (not a road the baked layout draws and drives, on the ground: decks and tubes are today's everywhere, #371)


// The plazas (net.areas) by PCELL-metre square: at(x, z) -> the plaza (x, z) is in, or null (World.groundAt: paved,
// drivable ground)
const PCELL = 64;
export function plazaIndex(areas) {
  const cells = new Map();
  for (const A of areas) { const [x0, z0, x1, z1] = A.bb; for (let j = Math.floor(z0 / PCELL); j <= Math.floor(z1 / PCELL); j++) for (let i = Math.floor(x0 / PCELL); i <= Math.floor(x1 / PCELL); i++) { const k = i + ',' + j; let L = cells.get(k); if (!L) cells.set(k, (L = [])); L.push(A); } }
  return (x, z) => { const L = cells.get(Math.floor(x / PCELL) + ',' + Math.floor(z / PCELL)); if (L) for (const A of L) { const b = A.bb; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inPoly(A.ring, x, z)) return A; } return null; };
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

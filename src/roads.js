// (In the game all of this is compiled: kern/place.h roads. Here it is what the tools' and the tests' Worlds without the baked layout stand on, whose roads are plain lists: todayGround; and the bakes' own.)
// Road networks at the real places (realworld.js maps them from OpenStreetMap): grading them (gradeReal), carving
// them and the towns into the heightfield, painting them into the baked albedo. (Their meshes: roadsK.js.)
import { shareable, roadsFrom } from './ground.js';
import { smoothstep, lerp } from './noise.js';
import { roadCopy, roadCells, anyBridge, anyTube } from './netCols.js';
import { padsHeight } from './stuntPark.js';
import { putIn } from './kernMod.js';
import { carveGrid, RoadSurface, CITY_TOP } from './roadgrade.js';
import { levelOut } from './airportGround.js';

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
  carve(w, net, Hh, R, st, 0.75);
}
// The roads into a grid, then every height off the water level (World.shoreSnap)
function carve(w, net, H, R, st, bench) {
  // (with the baked layout, a road wholly in its baked chunks isn't carved into the fine grid: the layout draws and drives
  // there; the fine grid is seen there only before a chunk arrives. 1 s of New York's load, #371)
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
// a RoadSurface of arrays made already (d), with the junctions' boxes J
export const surfaceOf = (d, J, size) => roadsFrom({ ...d, jb: J, jcell: boxCells(J, d.half, Math.ceil(size / 32) + 1) });
// A World's ground of roads worked out by the tools (World.net of plain lists): carved into its raw grids, w.H and w.Hh0, the rest made of them; and given to its build B (buildingK.js), which goes on from there
export function todayGround(w, B) {
  const { net } = w, { E } = B, R = w.hR, RAIL_STEP = 6, RAIL_BED = 2.5, rx = [], rz = [], rh = [], add = (x, z, h) => { rx.push(x); rz.push(z); rh.push(h); }; flattenGrid(w, net); if (net.rail) for (const p of net.rail.pts) add(p.x, p.z, net.rail.width / 2);
  for (const [, br, f, , tun] of w.real?.osm?.rails || []) { if (br || tun || !f || f.length < 4) continue;
    for (let k = 0; k + 2 < f.length; k += 2) { const ax = f[k], az = f[k + 1], bx = f[k + 2], bz = f[k + 3], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / RAIL_STEP)); for (let s = 0; s < m; s++) add(ax + (bx - ax) * s / m, az + (bz - az) * s / m, RAIL_BED); }
    add(f[f.length - 2], f[f.length - 1], RAIL_BED); }
  w.roadHash = roadCells(net, Float64Array.from(rx), Float64Array.from(rz), Float64Array.from(rh)); flattenHi(w, net, w.Hh0, R); w.Hh = w.Hh0; Object.assign(w.ground, { Hh: w.Hh, hR: R, hStep: w.hStep });
  w.cityD = cityGround(w, net, w.Hh, R, w.stuntPlan ? (x, z) => padsHeight(w.stuntPlan.pads, x, z, 1e4) !== 1e4 : null); w.roadSurf = roadSurface(w, net); const walls = [], tubes = [];
  for (const rd of net.roads) if (rd.tube) { const P = rd.pts, hw = rd.width / 2 + 1.5; for (let i = 0; i + 1 < P.length; i++) { if (!(rd.tube[i] && rd.tube[i + 1])) continue;
    const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, y0 = Math.min(a.y, b.y) - 1.5, y1 = Math.max(a.y, b.y) + 6.5; tubes.push(a.x, a.y, a.z, b.x, b.y, b.z, rd.width / 2 + 1.6);
    for (const sd of [-1, 1]) walls.push((a.x + b.x) / 2 - uz * hw * sd, (a.z + b.z) / 2 + ux * hw * sd, ux, uz, L / 2 + 0.6, 0.4, y0, y1); } }
  B.view(Float32Array, B.is._Hh, w.Hh.length).set(w.Hh); const at = E.halloc((walls.length + tubes.length + 1) * 8) >>> 0; B.view(Float64Array, at, walls.length + tubes.length).set([...walls, ...tubes]); E.plTubesIn(at, walls.length / 8, tubes.length / 7); E.hfree(at);
  { const { i0, j0, nI, nJ, start, d } = w.roadHash, at = [Int32Array.of(i0, j0, nI, nJ, d.length / 3), Int32Array.from(start), Float64Array.from(d)].map((A) => putIn(E, A)); E.plCellsIn(...at); for (const p of at) E.hfree(p); } // (its points by cell: what looks for a place off the roads, kern/placeBuilt.h)
}

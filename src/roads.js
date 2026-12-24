// Road networks at the real places (realworld.js maps them from OpenStreetMap): grading them (gradeReal), carving
// them and the towns into the heightfield, painting them into the baked albedo, and their meshes.
import * as THREE from 'three';
import { Place } from './place.js';
import { STEP } from './stepClock.js';
import { shareable, isShared, roadsFrom } from './ground.js';
import { grant, spent } from './frameBudget.js';
import { RoadJobs, WAIT, T, netArrays, tileArrays, flatJunctions, geoOf } from './roadJobs.js';
import { smoothstep, lerp, clamp } from './noise.js';
import { glowTexture as glow } from './materials.js';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';
import { freeOnUpload } from './gpuFree.js';
import { REGION, roadStyle, tarmacMaterial, shoulderMaterial, sidewalkMaterial, pathMaterial } from './roadSurface.js';
import { colsOf, roadCopy, anyBridge, anyTube } from './netCols.js';
import { VERGE, carveGrid, RoadSurface, PAVE, CITY_TOP, inside as inPoly } from './roadgrade.js';
import { levelOut } from './airportGround.js';
import { copyLook } from './matLook.js';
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


// ---------------- meshes ----------------
export function buildRoadMeshes(w, net) {
  const group = new Place('roads');
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.8, side: THREE.DoubleSide });
  // Lazy tiles (#228: every road of a real place, ~54k in New York, took ~22 s to mesh up front): each road and bridge
  // belongs to the TILE-metre square its first point is in, and a square's meshes (merged per material: few draw
  // calls) are only built when the camera comes near (group.userData.update: nearest first, a few ms a frame; while
  // the flight loads, all of those near the start at once). Elsewhere than a city every square is built in the end
  // (the roads show from the air); a city's are drawn out to ROAD_D (the ground photo shows the roads beyond).
  const chunk = w.loc.roads?.chunk, TILE = chunk || 2000;
  // embankment skirts: the ground the physics sees just off the road (World.sampleGrid), drawn with the terrain's own
  // material where the baked grid is too coarse to show it (only there)
  const skirtMat = new THREE.MeshStandardMaterial({ roughness: w.patchMat.roughness, metalness: 0 }); // (not clone(): that JSON-copies userData, the terrain textures)
  copyLook(skirtMat, w.patchMat); Object.assign(skirtMat, { defines: w.patchMat.defines, userData: w.patchMat.userData, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  // (the ribbons, junction boxes, plazas, bridges and tubes: made whole by compiled code in the workers, kern/roads.h, roadWork.js)
  // (bridges' detail by tier, #603 step 4c: 0 Low, 1 Medium (edge girders), 2 High and Ultra (railings too, their posts every POST_STEP m, Ultra's closer))
  const BR_TIER = { low: 0, medium: 1, high: 2, ultra: 2 }[w.qName] ?? 0, POST_STEP = w.qName === 'ultra' ? 2.4 : 4, SW = skirtWidth(w.hStep);
  // the tarmac and its gravel shoulders (roadSurface.js): uv in metres (across, along), rinfo = half width, what is
  // painted on it, a seed
  const region = REGION[w.loc.id] || 'ch', city = !!w.loc.roads?.chunk, lean = w.qName === 'low', tarmac = tarmacMaterial(region, { city: !!w.loc.city, lean }), shoulder = shoulderMaterial(region, { lean }); // (lean: Low, roadSurface.js)
  const sidewalk = w.loc.city ? sidewalkMaterial({ lean }) : null; // (a city's streets: kerbs and pavements)
  const deckTarmac = w.layout ? tarmacMaterial(region, { city: !!w.loc.city, layout: true, lean }) : null; // (decks' and tubes' tarmac: not clipped by the layout, #294)
  // the ways off the street network (rd.minor) and the plazas (net.areas): paving, gravel, or the tarmac with nothing
  // painted on it (an alley); made only for the surfaces this place has
  const NC = colsOf(net), used = new Set([...(NC.props || net.roads).filter((r) => r.minor).map((r) => r.surf || 0), ...(net.areas || []).map((a) => a.surf || 0)]);
  const paths = used.has(1) || used.has(2) ? pathMaterial(region, { lean }) : null;
  const MAT = { tarmac, shoulder, sidewalk, deck: deckTarmac, paths, skirt: skirtMat }; // (materials by the jobs' names)
  // (Low and Medium with the layout's ground map: the baked chunks' ground is the map's and the layout's: a road's segments in them
  // aren't meshed, roadBuild.js roadMesher O.baked)
  const MAPPED = !!w.real?.mapBmp && (w.qName === 'low' || w.qName === 'medium'), KEYS = w.layout ? Int32Array.from([...w.layout.index.values()].flatMap((c) => [c.ix, c.iz])) : null;
  const tileOf = (p) => Math.floor(p.x / TILE) + ',' + Math.floor(p.z / TILE), tiles = new Map();
  const tile = (key) => { let t = tiles.get(key); if (!t) { const [i, j] = key.split(',').map(Number); tiles.set(key, (t = { key, x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, roads: [], built: false, meshes: [] })); } return t; };
  const tileIx = new Int32Array(NC.R); // (from the network's columns, netCols.js: no road made an object for it)
  { const near = new Map(), { start: s, x: X, z: Z } = NC; let q = NaN, t = null; for (let k = 0; k < NC.R; k++) { const x = Math.floor(X[s[k]] / TILE), z = Math.floor(Z[s[k]] / TILE), q1 = x * 65536 + z; if (q1 !== q && !(t = near.get((q = q1)))) near.set(q, (t = tile(x + ',' + z))); t.roads.push(k); } }
  [...tiles.values()].forEach((t, i) => { t.i = i; for (const k of t.roads) tileIx[k] = i; });
  for (const A of net.areas || []) (tile(tileOf({ x: (A.bb[0] + A.bb[2]) / 2, z: (A.bb[1] + A.bb[3]) / 2 })).plazas ??= []).push(A);
  for (const B of net.junctions || []) (tile(tileOf(B)).juncs ??= []).push(B);
  // street lamps (glow at night): per tile, built and culled with it (#251: on Low every street of New York got
  // posts, ~7M triangles in one instanced mesh). Not on a real place's minor streets (its scenery has its own), not on
  // highways or mountain roads.
  const lampMat = new THREE.PointsMaterial({ size: 3, color: new THREE.Color(3.2, 2.2, 1.1), map: glow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  group.userData.lampMat = lampMat;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8a8e94, metalness: 0.6, roughness: 0.45 });
  const poleGeo = mergeGeometries([new THREE.CylinderGeometry(0.07, 0.12, 7.4, 6).translate(0, 3.5, 0), new THREE.BoxGeometry(0.08, 0.08, 1.5).translate(0, 7.15, 0.65), new THREE.BoxGeometry(0.28, 0.12, 0.6).translate(0, 7.05, 1.25)]); /* (indexed: 88 vertices, not 144, #480) */
  const lampsFor = (k, lamps, poles) => { // (no post within a junction's clearance, out in the crossing road)
    const rd = net.roads[k];
    if (rd.kind === 'highway' || rd.mountain || rd.minor || (rd.kind === 'street' && (rd.real || w.qName !== 'low'))) return;
    const every = rd.kind === 'street' ? 4 : 6, jn = jOf(k);
    let at = 0; // (metres along the road)
    rd.pts.forEach((p, i) => { if (i) at += Math.hypot(p.x - rd.pts[i - 1].x, p.z - rd.pts[i - 1].z); if (i % every || jn.some((j) => Math.abs(j.s - at) < j.r + 1.5)) return; const a = rd.pts[Math.max(0, i - 1)], b = rd.pts[Math.min(rd.pts.length - 1, i + 1)], d = new THREE.Vector3().subVectors(b, a).setY(0).normalize(); const s = (i / every) % 2 ? 1 : -1; const off = rd.bridge?.[i] ? rd.width / 2 + 0.6 : rd.width / 2 + 1.5; let x = p.x - d.z * off * s, z = p.z + d.x * off * s;
      const L = !rd.bridge?.[i] && w.layout?.on ? w.layout.edgeAt(x, z, off + 4) : null; if (L && Math.abs(L.d - (L.hw + 1.5)) > 0.5) { x = L.px + L.nx * (L.hw + 1.5); z = L.pz + L.nz * (L.hw + 1.5); } // (a baked layout chunk, #294: 1.5 m past its kerb)
      if (w.squares?.here(x, z)) return; const gy = rd.bridge?.[i] ? p.y + 1 : w.sampleGrid(x, z); lamps.push(x + d.z * 1.2 * s, gy + 7, z - d.x * 1.2 * s); poles.push(x, gy, z, Math.atan2(d.z * s, -d.x * s)); });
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
  // (#469: in flight not in the chunk's arrival (a tile's lamps placed again took 20-40 ms of a tablet-speed frame, on top
  // of the chunk's own): the tiles queued (relamp) and done in update with the frame's roads share; under the test stepper at once)
  // (a tile's lamps worked out a road at a time (lampsFor: 1-30 ms a road at tablet speed), the old ones swapped for them at the end)
  function* relampGen(t) {
    const lamps = [], poles = []; for (const k of t.roads) { if (!net.roads[k].tunnel) lampsFor(k, lamps, poles); yield; }
    if (!t.built || !t.lampPoles) return; const vis = t.poles?.visible ?? true; for (const o of t.lampObjs || []) { group.remove(o); t.meshes.splice(t.meshes.indexOf(o), 1); if (o.isPoints) o.geometry.dispose(); else o.dispose(); } t.lampObjs = null; t.poles = null;
    lampMeshes(lamps, poles, t); if (t.poles) t.poles.visible = vis;
  }
  const relamp = new Set(), relampTile = (t) => { const g = relampGen(t); while (!g.next().done); };
  let relampCur = null; // (the tile's lamps being worked out: update)
  w.layout?.onActive((b) => { for (const t of all) { if (!t.built || !t.lampPoles || !inBox(t.lampPoles, b)) continue; if (STEP.on) relampTile(t); else relamp.add(t); } });
  // tunnels: the tube (walls and a vault over the road, lined; a strip of lights along its crown) where there's
  // ground or water over it, and a concrete portal (a headwall round the opening) where it goes in
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x6e6c66, emissive: 0x2a2924, roughness: 0.9, side: THREE.DoubleSide }); // (lined; lit from within: the light strip)
  const tubeLight = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.9, 1.3), toneMapped: false });
  // building a tile: its roads' ribbons, shoulders, skirts and bridges, merged per material
  const KERB_D = DETAIL_D[w.qName] ?? 1000, POLE_D = KERB_D * 2, WALK_D = KERB_D * 3;
  const D = ROAD_D[w.qName] ?? 10000;
  w.layout?.clip(tarmac, shoulder, skirtMat, sidewalk, paths, deckTarmac); // (inside a baked layout chunk the layout draws the roads, #294; a deck's and a tube's carriageway too, mesh.js, #358)
  // (inside a baked layout chunk the layout draws the ground's roads, its junctions and plazas, decks' carriageways too:
  // today's there are clipped (above), seen only from past the layout's reach (it fetches chunks within LOAD_D of the
  // camera; road tiles are drawn out to ROAD_D). A road, junction box or plaza wholly in baked chunks and within LAY_D of the
  // camera isn't meshed when its tile is built (New York's start: 5.5 s of road meshes all hidden, #371), only its bridge,
  // tube and lamps; the tile meshes those it left once the camera is far enough that the layout no longer covers them)
  /* where the new ground's squares are (squares.js) nothing of these roads is made: a road, junction or plaza all over squares is left out of its tile,
     one that reaches into them loses its triangles there (putIn), a lamp there isn't put up */
  const SQ = w.squares, overAll = (k) => { const rd = net.roads[k], C = rd._c, a = C ? C.start[rd._k] : 0, n = C ? C.start[rd._k + 1] - a : rd.pts.length; for (let i = 0; i < n; i++) if (!SQ.here(C ? C.x[a + i] : rd.pts[i].x, C ? C.z[a + i] : rd.pts[i].z)) return false; return true; };
  const LAY = w.layout, LAY_D = 2000, LS = LAY?.size;
  const roadBox = (rd) => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, px = 0, pz = 0; const hw = rd.width / 2 + VERGE + (PAVE[rd.kind] ?? 3.5), C = rd._c, a = C ? C.start[rd._k] : 0, n = C ? C.start[rd._k + 1] - a : rd.pts.length;
    for (let i = 0; i < n; i++) { const x = C ? C.x[a + i] : rd.pts[i].x, z = C ? C.z[a + i] : rd.pts[i].z; if (!w.layoutBox(x, z, x, z)) return null; if (i) { const mx = (x + px) / 2, mz = (z + pz) / 2; if (!w.layoutBox(mx, mz, mx, mz)) return null; } if (x < x0) x0 = x; if (z < z0) z0 = z; if (x > x1) x1 = x; if (z > z1) z1 = z; px = x; pz = z; }
    return boxIn(x0 - hw, z0 - hw, x1 + hw, z1 + hw) ? [x0 - hw, z0 - hw, x1 + hw, z1 + hw] : null; }, boxIn = (x0, z0, x1, z1) => w.layoutBox(x0, z0, x1, z1);
  // (a road wholly in baked chunks: its ribbons from its thinned centre line, roadBuild.js leanRoad; worked out once a road)
  const leanOf = LAY ? new Int8Array(net.roads.length).fill(-1) : null, isLean = (k) => !!leanOf && (leanOf[k] < 0 ? (leanOf[k] = roadBox(net.roads[k]) ? 1 : 0) : leanOf[k]) === 1;
  const far = (b, cam) => Math.max(Math.abs(b[0] - cam.x), Math.abs(b[2] - cam.x)) ** 2 + Math.max(Math.abs(b[1] - cam.z), Math.abs(b[3] - cam.z)) ** 2; // (squared, to its farthest corner)
  // (Low, and Medium since #642 tiers, with the layout's ground map, #521: a road, junction or plaza wholly in baked chunks is never meshed at any
  // distance: past the layout's reach the ground's imagery shows it, painted in the layout's colours (realworld.js
  // groundMapped); its bridges, tubes and lamps still are)
  const mapped = MAPPED;
  const covered = (b, cam) => !!b && !!cam && (mapped || far(b, cam) < LAY_D * LAY_D);
  // ---- the jobs (roadJobs.js, roadWork.js, kern/roads.h): in the stream pool's workers, which read the ground themselves (ground.js
  // Ground, shared memory, #404); in place under the test stepper and in Node, and for a tile wanted now in play (update's
  // within: the flight's start); ?roadworker=0: all in place
  const jobs = new RoadJobs(w, RW_ON); let N = null; // (N: the network's answer: every road's junctions, and by tile the roads its bridges look at)
  const jOf = (k) => { const L = []; for (let e = N.start[k]; e < N.start[k + 1]; e++) L.push({ s: N.J[e * 4], r: N.J[e * 4 + 1] }); return L; }; // (lampsFor's)
  const drain = function* (g) { for (;;) { const r = g.next(); if (r.done) return r.value; if ((yield r.value) === 'page') { let q = g.next('page'); while (!q.done) q = g.next('page'); return q.value; } } }; // (a job's steps passed on; 'page', wanted now: to its end)
  const netGen = function* () { /* (once, before the first tile) */
    if (N) return; const make = () => netArrays(net, { city, us: region === 'us', tileIx, nt: tiles.size }); // (its arrays go with the message: made again if the worker is gone)
    const r = yield* drain(jobs.run('net', make)); if (!r || N) return; N = { start: r.start, J: r.J, near: r.near, ids: r.ids }; if (!NC.jj.length) Object.assign(N, flatJunctions(findJunctions(net.roads, region, city)));
  };
  const O = { flags: (w.loc.city ? T.city : T.skirts) | (sidewalk ? T.walk : 0) | (deckTarmac ? T.deck : 0) | (LAY && MAPPED ? T.mapped : 0) | (LAY ? T.layout : 0) | (w.real?.structures ? T.measured : 0) | (w.roadSurf ? T.rs : 0), tier: BR_TIER, SW, size: LS, post: POST_STEP, chunk, keys: KEYS };
  // a tile's roads ks, junctions js and plazas as, and (structs) all its bridges and tubes: null when it has none of them
  const tileJob = (t, ks, js, as, structs) => { const st = structs ? t.roads.filter((k) => NC.any[k] & 5) : []; if (!ks.length && !js.length && !as.length && !st.length) return null;
    return () => tileArrays(net, N, { ks, lean: isLean, structs: st, near: st.length ? N.ids.subarray(N.near[t.i], N.near[t.i + 1]) : [], js, as, boxes: net.junctions, style: (rd) => roadStyle(region, rd, city), o: O }); };
  const SMAT = { bridge: concrete, tube: tubeMat, light: tubeLight };
  // a job's meshes into the scene, a few a step (kerbs: the pavements' last indices, drawn near only: update)
  const putIn = (t, g, material) => { if (!material) return; if (SQ && SQ.touches(t.x - TILE, t.z - TILE, t.x + TILE, t.z + TILE)) { const P = g.attrs[0][1], left = SQ.cut(P, g.index); if (g.far) SQ.cut(P, g.far.index); if (!left) return; } const m = new THREE.Mesh(freeOnUpload(geoOf(g)), material); m.receiveShadow = true; group.add(m); t.meshes.push(m); if (g.split) (t.walks ??= []).push({ m, split: g.split }); return m; };
  // building a tile (a generator: update resumes it within its budget)
  const tileGen = function* (t, cam) {
    if (SQ && !t.cut) { t.cut = true; let q0 = performance.now(); const rs = []; for (const k of t.roads) { if (!overAll(k)) rs.push(k); if (performance.now() - q0 > 2) { yield; q0 = performance.now(); } } t.roads = rs; for (const k of ['juncs', 'plazas']) if (t[k]) t[k] = t[k].filter((B) => !SQ.covers(...B.bb)); }
    if (LAY && t.lay === undefined) { const rb = []; let q0 = performance.now(); for (const k of t.roads) { rb.push(roadBox(net.roads[k])); if (performance.now() - q0 > 2) { yield; q0 = performance.now(); } } /* (New York's 2.5 km tiles: ~120 ms at 4x throttle at once) */ const jb = [], pb = []; for (const [L, src] of [[jb, t.juncs || []], [pb, t.plazas || []]]) for (const B of src) { L.push(boxIn(...B.bb) ? B.bb : null); if (performance.now() - q0 > 2) { yield; q0 = performance.now(); } } t.lay = { roads: rb, juncs: jb, plazas: pb }; }
    const skip = [], keep = (kind, arr) => arr.filter((x, q) => { const b = t.lay?.[kind][q]; if (!covered(b, cam)) return true; skip.push([kind, x, b]); return false; });
    const ks = keep('roads', t.roads), js = keep('juncs', t.juncs || []), as = keep('plazas', t.plazas || []);
    t.skip = skip.length ? skip : null; // ([kind, road index / junction / plaza, its box] each)
    yield* drain(netGen()); if (!N) return;
    const make = tileJob(t, ks, js, as, true), r = make ? yield* drain(jobs.run('tile', make)) : null; if (make && !r) return; // (the place gone)
    const lamps = [], poles = []; let t0 = performance.now(); for (const k of t.roads) { if (!net.roads[k].tunnel) lampsFor(k, lamps, poles); if (performance.now() - t0 > 2) { yield; t0 = performance.now(); } }
    lampMeshes(lamps, poles, t);
    for (const g of r?.structs || []) { const m = putIn(t, g, SMAT[g.key]); if (!m) continue; if (g.key === 'bridge') m.castShadow = true; if (g.key === 'light') m.receiveShadow = false; }
    for (const g of r?.geos || []) putIn(t, g, MAT[g.key]);
    t.built = true; w.layout?.touch(); /* (a baked layout chunk under it already: not drawn there, layout/runtime.js cover) */
  };
  let cur = null, restAt = null; // (the tile being built: { t, gen }; restAt: where the camera was when no tile had pieces to mesh again, update)
  // the ground meshes a tile left to the layout (buildTile), now the layout doesn't cover them
  // (t.skip: what the layout covers now, kept; go: what it no longer does, out)
  const restGo = (t, cam) => {
    const go = t.skip.filter(([, , b]) => !covered(b, cam)); if (!go.length) return null;
    t.skip = t.skip.filter(([, , b]) => covered(b, cam)); if (!t.skip.length) t.skip = null;
    return go;
  };
  // a generator, as a tile is built
  const restGen = function* (t, go) {
    const of = (kind) => go.filter((e) => e[0] === kind).map((e) => e[1]), make = tileJob(t, of('roads'), of('juncs'), of('plazas'), false); if (!make) return;
    const r = yield* drain(jobs.run('tile', make)); if (!r) return; for (const g of r.geos) putIn(t, g, MAT[g.key]); w.layout?.touch();
  };

  const all = [...tiles.values()], near = (t, cam) => Math.hypot(t.x - cam.x, t.z - cam.z) - TILE * 0.71;
  // update(cam, ms): build missing tiles nearest first (those in reach: all of them away from a city) for up to ms
  // milliseconds; show / hide a city's built tiles by distance. Returns true when every tile within `within` m is built.
  // (stepClock.js: under the test stepper, ms tiles instead of ms milliseconds; ms null: the frame's share, frameBudget.js)
  let lookAt = null, todoL = [], finished = false; // (update: where the camera was when the list to build was made; a tile finished last frame)
  let quiet = null; // (nothing left to build as of the camera at quiet: until it's moved QUIET_M, nothing to do, #469)
  group.userData.update = (cam, ms = null, within = 0) => {
    if (quiet && ms == null && !within && !cur && !relamp.size && !relampCur && (cam.x - quiet.x) ** 2 + (cam.z - quiet.z) ** 2 < QUIET_M * QUIET_M) return true;
    quiet = null;
    const t0 = performance.now(); let n = 0;
    const over = () => (STEP.on ? n >= Math.max(1, ms) : performance.now() - t0 > ms);
    // (#469: what's left to build, and each built tile's detail, both by distance at hundreds of metres: worked out again
    // once the camera's moved 20 m, or a tile was finished; between, the list as it was less what's been built)
    const moved = !lookAt || (cam.x - lookAt.x) ** 2 + (cam.z - lookAt.z) ** 2 > 400 || within > 0 || STEP.on || finished;
    if (moved) { lookAt = { x: cam.x, z: cam.z }; todoL = all.filter((t) => !t.built && (!D || near(t, cam) < D)); todoL.sort((a, b) => near(a, cam) - near(b, cam)); }
    let todo = todoL.filter((t) => !t.built && t !== cur?.t);
    if (ms == null) ms = cur || todo.length || relamp.size || relampCur || all.some((t) => t.skip) ? grant('roads', 4) : 4;
    if (cur || todo.length) {
      for (;;) {
        const wanted = (t) => STEP.on || (within > 0 && near(t, cam) <= within); // (within 0: none forced, the camera's own tile neither) // (a tile it must have now, or the test stepper's whole tiles: to the end)
        // (wanted now: built to the end, its ribbons on the page; under the stepper to the end too, by the worker in place)
        if (!cur) { const t = todo.shift(); if (!t || (over() && near(t, cam) > within)) break; cur = { t, gen: tileGen(t, cam) }; }
        const force = wanted(cur.t), sig = force && !RoadJobs.inline() ? 'page' : undefined;
        let done = false; for (;;) { const r = cur.gen.next(sig); if (r.done) { done = true; break; } if ((r.value === WAIT && !sig) || (!force && over())) break; } // (waiting on the road worker: on next frame; wanted now: its roads on the page)
        if (!done) break; cur = null; n++;
      } }
    if (!cur && !(restAt && (cam.x - restAt.x) ** 2 + (cam.z - restAt.z) ** 2 < 400)) { let found = false; for (const t of all) { if (!t.skip) continue; if (over()) { found = true; break; } /* (out of time: not looked at them all) */ const go = restGo(t, cam); if (go) { cur = { t, gen: restGen(t, go) }; found = true; break; } } if (!found) restAt = { x: cam.x, z: cam.z }; } // (covered() is by distance from the camera: looked at again once it's moved 20 m, or till one's found, #469) // (the camera's left: what the layout covered there, meshed: from the next frame, as a tile)
    for (let k = 0; relampCur || relamp.size; k++) { if (k && over()) break; if (!relampCur) { const t = relamp.values().next().value; relamp.delete(t); if (!t.built || !t.lampPoles) continue; relampCur = relampGen(t); } if (relampCur.next().done) relampCur = null; } // (the lamps over chunks arrived since: a road's at least a frame, #469)
    if (moved || n) for (const t of all) if (t.built) {
      const d = near(t, cam), v = !D || d < D; if (D) for (const m of t.meshes) m.visible = v;
      for (const k of t.walks || []) { k.m.geometry.setDrawRange(0, d < KERB_D ? Infinity : k.split); k.m.visible = v && d < WALK_D; } // (the kerbs' faces: near only)
      if (t.poles) t.poles.visible = v && d < POLE_D;
    }
    finished = n > 0;
    spent('roads');
    if ((moved || n) && !cur && !all.some((t) => t.skip || (!t.built && (!D || near(t, cam) < D)))) quiet = { x: cam.x, z: cam.z };
    return !all.some((t) => !t.built && near(t, cam) < within);
  };
  group.userData.tiles = all;
  /* (New mode's draw side, src/gfx/layers/roadStructures.js: which tile meshes are the structures, by material, and the
     distances update() shows a tile's meshes and its lamp posts within) */
  group.userData.structs = { concrete, tubeMat, tubeLight, poleMat, lampMat, poleGeo, TILE, D, POLE_D };
  /* (and src/gfx/layers/roads.js: the ribbons' materials by kind (null: none at this place), the kerbs' and pavements'
     distances (update: t.walks)) */
  group.userData.ribbonMats = { tarmac, deck: deckTarmac, shoulder, walk: sidewalk, path: paths, skirt: skirtMat, KERB_D, WALK_D };
  group.userData.dispose = () => jobs.dispose(); // (World.dispose: the jobs with the flight)
  // (the railways' jobs too: realBuildings.js buildRails; tools/test: a tile's arrays, its meshes made here)
  const ready = () => { if (!N) for (const g = netGen(); ;) if (g.next('page').done) break; };
  Object.assign(group.userData, { jobs, busy: () => !quiet && !!(cur || relampCur || relamp.size || !restAt || todoL.some((t) => !t.built)), /* (a tile left to build from where the camera is: tools/test/restart.js) */ tileArrays: (ks, structs = [], js = [], as = []) => { ready(); return tileArrays(net, N, { ks, lean: isLean, structs, near: structs.length ? N.ids : [], js, as, boxes: net.junctions, style: (rd) => roadStyle(region, rd, city), o: O }); }, junctionsOf: (k) => { ready(); return N; } });
  return group;
}

// a city's road chunks (ribbons and bridges) are drawn this far on the lighter settings; High and Ultra draw them all
// the road tiles' meshes made by the compiled road jobs (kern/roads.h) in the road worker; ?roadworker=0: the same compiled code on the page (under the test stepper: in place, InlineWorker)
const RW_ON = !(typeof location !== 'undefined' && /[?&]roadworker=0\b/.test(location.search || ''));
const QUIET_M = 20; // (m the camera moves before the road tiles' detail is looked at again, once all are built)
const ROAD_D = { low: 4000, medium: 6000, high: 9000, ultra: 12000 }; // (road tiles drawn out to: past it the ground photo shows the roads)
// The plazas (net.areas) by PCELL-metre square: at(x, z) -> the plaza (x, z) is in, or null (World.groundAt: paved,
// drivable ground)
const PCELL = 64;
export function plazaIndex(areas) {
  const cells = new Map();
  for (const A of areas) { const [x0, z0, x1, z1] = A.bb; for (let j = Math.floor(z0 / PCELL); j <= Math.floor(z1 / PCELL); j++) for (let i = Math.floor(x0 / PCELL); i <= Math.floor(x1 / PCELL); i++) { const k = i + ',' + j; let L = cells.get(k); if (!L) cells.set(k, (L = [])); L.push(A); } }
  return (x, z) => { const L = cells.get(Math.floor(x / PCELL) + ',' + Math.floor(z / PCELL)); if (L) for (const A of L) { const b = A.bb; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inPoly(A.ring, x, z)) return A; } return null; };
}
// A tile's sub-pixel detail is left out past this (m to the nearest point of the tile's circle): a city pavement's kerb
// face (15 cm); past twice this, the street lamps' posts (their glow stays); past three times, the pavements (a few
// pixels wide there: the ground photo shows them)
const DETAIL_D = { low: 500, medium: 600, high: 1200, ultra: 1500 };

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

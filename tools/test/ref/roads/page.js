// The roads' page side as it was before kern/roadTiles.h (src/roads.js buildRoadMeshes and its jobs' arrays, in JavaScript): what tools/test/roadtilesk.js holds the
// compiled one to. Each tile's meshes are still three.js's here, its jobs run in place.
import * as THREE from 'three';
import { Place } from '../../../../src/place.js';
import { STEP } from '../../../../src/stepClock.js';
import { grant, spent } from '../../../../src/frameBudget.js';
import { glowTexture as glow } from '../../../../src/materials.js';
import { mergeGeometries } from '../../../../vendor/addons/BufferGeometryUtils.js';
import { freeOnUpload } from '../../../../src/gpuFree.js';
import { REGION, roadStyle, tarmacMaterial, shoulderMaterial, sidewalkMaterial, pathMaterial } from '../../../../src/roadSurface.js';
import { colsOf } from '../../../../src/netCols.js';
import { VERGE, PAVE } from '../../../../src/roadgrade.js';
import { TARMAC_LIFT } from '../../../../src/junctions.js';
import { copyLook } from '../../../../src/matLook.js';
import { skirtWidth } from '../../../../src/roads.js';
import { findJunctions } from '../findJunctions.js';
import { packJob, answerOf } from './block.js';
import { inPlace } from '../../../../src/jobsK.js';
const STRUCT_PIECE = 250, WAIT = {};
const F = { mesh: 1, struct: 2, minor: 4, real: 8, closed: 16, baked: 32, lean: 64, rail: 128, highway: 256, street: 512 };
export const T = { city: 1, walk: 2, deck: 4, skirts: 8, mapped: 16, layout: 32, measured: 64, rs: 128 };
const flagsOf = (rd) => (rd.minor ? F.minor : 0) | (rd.real ? F.real : 0) | (rd.closed ? F.closed : 0) | (rd.baked ? F.baked : 0) | (rd.kind === 'rail' ? F.rail : rd.kind === 'highway' ? F.highway : rd.kind === 'street' ? F.street : 0);

// the network's arrays, from its columns (netCols.js; New York: 750,000 points). tileIx: each road's tile, of nt
export function netArrays(net, { city, us, tileIx, nt }) {
  const R = net.roads, C = colsOf(net), nr = C.R, n = C.P, X = new Float64Array(n * 2), Fp = new Uint8Array(n), W = new Float64Array(nr * 3), fl = new Uint8Array(nr);
  for (let i = 0; i < n; i++) { X[i * 2] = C.x[i]; X[i * 2 + 1] = C.z[i]; Fp[i] = C.pf[i] & 5 ? 1 : 0; }
  for (let k = 0; k < nr; k++) { const rd = R[k]; W[k * 3] = rd.width / 2; W[k * 3 + 1] = (rd.cls ?? 2) * 100 - rd.width; W[k * 3 + 2] = rd.width; fl[k] = (rd.minor ? 1 : 0) | (rd.kind === 'street' && !rd.lane ? 2 : 0); }
  const bn = [], ba = [], ar = []; (net.junctions || []).forEach((J, b) => { for (const nd of J.nds) bn.push(nd, b); for (const [key, r] of J.r) if (r != null) { const [k, j, s] = key.split(':').map(Number); ba.push(b, k, j, s); ar.push(r); } });
  return [Float64Array.of(city ? 1 : 0, us ? 1 : 0, nt), C.start.slice(), X, Fp, W, fl, tileIx.slice(), C.jStart.slice(), C.jj.slice(), Int32Array.from(bn), Int32Array.from(ba), Float64Array.from(ar)];
}
// a network without junction nodes (roads.js findJunctions' lists): the same answer's junctions
export function flatJunctions(L) {
  const start = new Int32Array(L.length + 1), J = [], code = (j, r) => Math.round((r ?? j.r) * 16) * 32 + (j.stop ? 1 : 0) + (j.walk ? 2 : 0) + (j.side >= 0 ? 4 : 0) + (j.side <= 0 ? 8 : 0) + (j.box ? 16 : 0);
  L.forEach((a, k) => { for (const j of a) J.push(j.s, j.r, code(j, j.rA), code(j, j.rB)); start[k + 1] = J.length / 4; }); return { start, J: Float64Array.from(J) };
}
// a tile's arrays. N: the network's answer ({ start, J }: the roads' junctions); roads ks to mesh (lean(k): from a thinned centre
// line), structs' bridges and tubes to build, near: the roads those look at; js, as: junction boxes and plazas to mesh; boxes: every
// junction box; style(rd): roadSurface.js roadStyle; o: { flags, tier, SW, size, post, chunk, keys }
export function tileArrays(net, N, { ks, lean, structs, near, js, as, boxes, style, o }) {
  const R = net.roads, C = colsOf(net), mine = new Set(ks), own = new Set(structs), all = [...new Set([...ks, ...structs, ...(structs.length ? near : [])])].sort((a, b) => a - b); let np = 0, nj = 0; for (const k of all) { np += C.start[k + 1] - C.start[k]; if (mine.has(k)) nj += N.start[k + 1] - N.start[k]; }
  const I = new Int32Array(all.length * 6), D = new Float64Array(all.length * 5), P = new Float64Array(np * 3), Fp = new Uint8Array(np), J = new Float64Array(nj * 3), sk = []; let p = 0, j = 0, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  all.forEach((k, q) => {
    const rd = R[k], c0 = C.start[k], n = C.start[k + 1] - c0, m = mine.has(k); let ns = 0;
    for (let i = 0; i < n; i++, p++) { const x = C.x[c0 + i], z = C.z[c0 + i], f = C.pf[c0 + i]; P[p * 3] = x; P[p * 3 + 1] = C.y[c0 + i]; P[p * 3 + 2] = z; Fp[p] = (f & 1) | ((f & 4) >> 1) | ((f & 2) << 1); /* (netCols.js: 1 bridge, 2 span, 4 tube; here 1 bridge, 2 tube, 4 span) */ if (m) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } }
    if (own.has(k) && rd.skew) for (const [i, phi] of rd.skew) if (phi) { sk.push(i, Math.tan(phi), Math.cos(phi), Math.sin(phi)); ns++; }
    const a = N.start[k], c = m ? N.start[k + 1] - a : 0; for (let e = a; e < a + c; e++) { J[j++] = N.J[e * 4]; J[j++] = N.J[e * 4 + 2]; J[j++] = N.J[e * 4 + 3]; }
    I.set([k, n, flagsOf(rd) | (m ? F.mesh : 0) | (own.has(k) ? F.struct : 0) | (m && lean(k) ? F.lean : 0), rd.surf || 0, c, ns], q * 6); D.set([rd.width, m && !rd.minor ? style(rd) : 0, PAVE[rd.kind] ?? 3.5, TARMAC_LIFT[rd.kind] ?? 0.04, (k * 7.31) % 97], q * 5);
  });
  const bi = [], bd = [], bk = [], M = 64; if (ks.length) for (const B of boxes || []) { const b = B.bb; if (b[0] > x1 + M || b[2] < x0 - M || b[1] > z1 + M || b[3] < z0 - M) continue; bi.push(B.box.length / 2, B.ks.size ?? B.ks.length); bd.push(...b, ...B.box); bk.push(...B.ks); } // (64 m: past any ribbon's reach)
  const mi = [], md = [], mt = []; for (const B of js) { mi.push(B.vtx.length / 2, B.tris.length, B.pave.length); md.push(B.x, B.z, (B.nd * 7.31) % 97, ...B.vtx, ...B.hy, ...B.lift); mt.push(...B.tris); for (const L of B.pave) { mi.push(L.length); for (const v of L) md.push(v); } }
  const ai = [], ad = []; for (const A of as) { const r = A.ring, sf = A.surf ?? 1; ai.push(r.length / 2, A.surf || 32, sf === 1 || sf === 2 ? 1 : 0); ad.push(...A.bb, Math.abs(r[0] * 0.37 + r[1] * 0.11) % 97); for (const v of r) ad.push(v); }
  const i32 = (a) => Int32Array.from(a), f64 = (a) => Float64Array.from(a);
  return [f64([o.flags, o.tier, o.SW, o.size || 1, o.post, STRUCT_PIECE, o.chunk || 0]), I, D, P, Fp, J, f64(sk), i32(bi), f64(bd), i32(bk), i32(mi), f64(md), i32(mt), i32(ai), f64(ad), o.keys ? o.keys.slice() : new Int32Array(0)];
}

// a mesh's geometry of a job's finished arrays, its bounds known
export function geoOf(g) {
  const G = new THREE.BufferGeometry(), b = g.box; for (const [name, a, z] of g.attrs) G.setAttribute(name, new THREE.BufferAttribute(a, z)); G.setIndex(new THREE.BufferAttribute(g.index, 1));
  G.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])); G.boundingSphere = new THREE.Sphere(new THREE.Vector3(b[6], b[7], b[8]), b[9]); if (g.parts) G.userData.parts = g.parts; if (g.far) G.userData.far = g.far; return G;
}


// its jobs, all in place: the page's own heights
class RoadJobs {
  constructor(w) { this.w = w; this.id = 0; }
  static inline() { return true; }
  dispose() {}
  height(x, z, what) { const w = this.w; return what === 1 ? w.ground.meshH(x, z) : what === 2 ? (w.roadSurf?.q(x, z) && w.roadSurf.nIn > 1 ? 1 : 0) : w.sampleGrid(x, z); }
  now(type, A) { const H = (this.here ||= inPlace('road')); let r = H({ type, id: 0, B: packJob(type, A) })[0]; while (r.ask) { const n = r.ask.length / 3, h = new Float64Array(n); for (let k = 0; k < n; k++) h[k] = this.height(r.ask[k * 3], r.ask[k * 3 + 1], r.ask[k * 3 + 2]); r = H({ type: 'heights', id: 0, h })[0]; } if (r.err) throw new Error(r.err); return answerOf(type, r.B); }
  *run(type, make) { return this.now(type, make()); }
}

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
  // aren't meshed, tools/test/ref/roadBuild.js roadMesher O.baked)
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
      const gy = rd.bridge?.[i] ? p.y + 1 : w.sampleGrid(x, z); lamps.push(x + d.z * 1.2 * s, gy + 7, z - d.x * 1.2 * s); poles.push(x, gy, z, Math.atan2(d.z * s, -d.x * s)); });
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
  const LAY = w.layout, LAY_D = 2000, LS = LAY?.size;
  const roadBox = (rd) => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, px = 0, pz = 0; const hw = rd.width / 2 + VERGE + (PAVE[rd.kind] ?? 3.5), C = rd._c, a = C ? C.start[rd._k] : 0, n = C ? C.start[rd._k + 1] - a : rd.pts.length;
    for (let i = 0; i < n; i++) { const x = C ? C.x[a + i] : rd.pts[i].x, z = C ? C.z[a + i] : rd.pts[i].z; if (!w.layoutBox(x, z, x, z)) return null; if (i) { const mx = (x + px) / 2, mz = (z + pz) / 2; if (!w.layoutBox(mx, mz, mx, mz)) return null; } if (x < x0) x0 = x; if (z < z0) z0 = z; if (x > x1) x1 = x; if (z > z1) z1 = z; px = x; pz = z; }
    return boxIn(x0 - hw, z0 - hw, x1 + hw, z1 + hw) ? [x0 - hw, z0 - hw, x1 + hw, z1 + hw] : null; }, boxIn = (x0, z0, x1, z1) => w.layoutBox(x0, z0, x1, z1);
  // (a road wholly in baked chunks: its ribbons from its thinned centre line, tools/test/ref/roadBuild.js leanRoad; worked out once a road)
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
  const putIn = (t, g, material) => { if (!material) return; const m = new THREE.Mesh(freeOnUpload(geoOf(g)), material); m.receiveShadow = true; group.add(m); t.meshes.push(m); if (g.split) (t.walks ??= []).push({ m, split: g.split }); return m; };
  // building a tile (a generator: update resumes it within its budget)
  const tileGen = function* (t, cam) {
    if (LAY && t.lay === undefined) { const rb = []; let q0 = performance.now(); for (const k of t.roads) { rb.push(roadBox(net.roads[k])); if (performance.now() - q0 > 2) { yield; q0 = performance.now(); } } /* (New York's 2.5 km tiles: ~120 ms at 4x throttle at once) */ const jb = [], pb = []; for (const [L, src] of [[jb, t.juncs || []], [pb, t.plazas || []]]) for (const B of src) { L.push(boxIn(...B.bb) ? B.bb : null); if (performance.now() - q0 > 2) { yield; q0 = performance.now(); } } t.lay = { roads: rb, juncs: jb, plazas: pb }; }
    const skip = [], keep = (kind, arr) => arr.filter((x, q) => { const b = t.lay?.[kind][q]; if (!covered(b, cam)) return true; skip.push([kind, x, b]); return false; });
    const ks = keep('roads', t.roads), js = keep('juncs', t.juncs || []), as = keep('plazas', t.plazas || []);
    t.skip = skip.length ? skip : null; // ([kind, road index / junction / plaza, its box] each)
    yield* drain(netGen()); if (!N) return;
    const make = tileJob(t, ks, js, as, true), r = make ? yield* drain(jobs.run('tile', make)) : null; if (make && !r) return; // (the place gone)
    const lamps = [], poles = []; let t0 = performance.now(); for (const k of t.roads) { if (!net.roads[k].tunnel) lampsFor(k, lamps, poles); if (performance.now() - t0 > 2) { yield; t0 = performance.now(); } }
    lampMeshes(lamps, poles, t);
    for (const g of r?.structs || []) { const m = putIn(t, g, SMAT[g.key]); if (g.key === 'bridge') m.castShadow = true; if (g.key === 'light') m.receiveShadow = false; }
    for (const g of r?.geos || []) putIn(t, g, MAT[g.key]);
    t.built = true; w.layout?.touch?.(); /* (a baked layout chunk under it already: not drawn there, layout/runtime.js cover) */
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
    const r = yield* drain(jobs.run('tile', make)); if (!r) return; for (const g of r.geos) putIn(t, g, MAT[g.key]); w.layout?.touch?.();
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
// A tile's sub-pixel detail is left out past this (m to the nearest point of the tile's circle): a city pavement's kerb
// face (15 cm); past twice this, the street lamps' posts (their glow stays); past three times, the pavements (a few
// pixels wide there: the ground photo shows them)
const DETAIL_D = { low: 500, medium: 600, high: 1200, ultra: 1500 };


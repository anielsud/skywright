// A real city's buildings (New York): every OpenStreetMap building and building:part (© OpenStreetMap contributors,
// ODbL), baked by tools/realworld/city.py into a compact binary of footprints and heights (city.bin.gz, ~40 bytes a
// building; see city.py for the layout). Here they become meshes drawn with the towns' building kit (buildings.js:
// the facade atlas, interior-mapped windows lit at night), written straight into quantised typed arrays:
//  - tall buildings (>= 20 m, or big): the skyline. Built when the flight loads, merged per 2 km, sorted by height so
//    far away only the tallest are drawn (draw ranges). Setbacks and spires are the OSM building:parts.
//  - low buildings (houses, brownstones, walk-ups): built tile by tile (1 km) around the camera, a few ms per frame,
//    and dropped again behind it.
// Styles by height, age, material and use: glass curtain walls (reflective, floor lines), pre-war masonry towers,
// brick walk-ups and brownstones, clapboard houses with pitched roofs, warehouses; water towers and plant rooms on
// the roofs. Collisions: an oriented box per building.
import * as THREE from 'three';
import { STEP, slice } from './stepClock.js';
import { buildingDepthMaterial, dmgAttr, buildingAtlas, packAtlas } from './buildings.js';
import { LAYOUT, CoreCity, cityMatrix, posBox, boxToWorld } from './cityDraw.js';
import { C, NCELL, facadeSync, facadeTable } from './facades.js';
import { Lanes } from './pool.js';
import { isShared } from './ground.js';
import { grant, spent } from './frameBudget.js';
import { cityWorker } from './cityWork.js';
import { tapeFlat, reliefList, reliefFlat } from './cityKern.js';
import { FACADE_CUT, FAR_WALLS, CityBuilder, MeshW as MeshWriter, FurnK as FurnWriter, readRec, cityParts, OCC, PQ, FAR_NP, farBytes, LEVELS, TALL_CELL, RELIEF_LV } from './cityBuild.js';
import { quats } from './gfx/quats.js';
import { unpack } from './numPack.js';
import { indexList, cutCells } from './tallAssemble.js';
import { Signs } from './signs.js';
import { marinaPatch } from './sites.js';
import { FarCity, loadFarCity } from './farCity.js';
import { toLocal } from './realworld.js';
import { worldBounds } from './occlusion.js';
import { chunkLines, linesIndex } from './layout/setbacks.js';
import { tapeOf, tapeAt } from './setbackTapes.js';
import { decodeLayout } from './layout/format.js';
import { SolidsK } from './solidsK.js';
import { roadIndex, LATER, fitBox, footBoxes, inParts, lazyParts, packRing, unpackRing, WORK, workSince, Refiner } from './setback.js';
import { gunzipped } from './gunzip.js';

const GROUP = 2, TALL_NOW = 2000, TALL_SITE = 300, TALL_VIEW = 4000; // (TALL_NOW: m from the start, the tall buildings built at load: buildTall) tall buildings: the far ones drawn by height, by their distance to these GROUP x GROUP data tiles
// low tiles built in the city worker (cityWorker.js); ?cityworker=0: on the page (under the test stepper and in Node: its code in place, InlineWorker)
const CW_ON = !(typeof location !== 'undefined' && /[?&]cityworker=0\b/.test(location.search || ''));
// (TALL_CELL: cityBuild.js) (m) one mesh per cell (by a footprint's middle): culled each on its own (a low tile's: cityBuild.js LOW_CELL)
// roof furniture: an InstancedMesh per kind per tall group (#474; a low tile's: per tile), culled each on its own (FurnK)
const LOW_R = { low: 900, medium: 1100, high: 2400, ultra: 2600 }; // low buildings within this distance of the camera
const LEVEL_D = { low: [5000, 3000, 1800], medium: [6000, 3600, 2200], high: [14000, 8000, 5000], ultra: [15000, 9000, 5500] };
// far meshes (cityBuild.js farBuilding, made after load: farStep): a 500 m cell of tall buildings whose box is more than FAR.d m from the camera
// is drawn from a cheaper copy of its buildings: footprints simplified to FAR_TOL m (3/4 of a pixel at FAR.d, 1280 x
// 720, 60 degree view), no passages; its upright triangles sorted into SECT compass sectors by the way they face, so
// the sectors facing wholly away from the camera are left out of the draw range (back faces: never drawn anyway)
export const FAR = { d: 1000, set: true }; // (FAR_TOL, SECT: cityBuild.js) (FAR.d: tools/test/jobs/bldfar.js draws the cells near, Infinity, to compare; FAR.set false: a group's far cells drawn each on its own, not in one, farSet)
// the 2 km group meshes (drawn past the cells' range, 3.2 km and more at Low) from copies simplified to FAR_TOL_G (half
// a pixel at 3 km); room after a group's vertices for the copies' own, a share of its own count (a building whose copy
// doesn't fit is copied as it is: its sectors still left out)
// A group's far jobs each get their own slot of its room (off, size), in a fixed order (its cells', then the group
// mesh's) and sized by what its buildings' copies need (estimated from their wall corners): what a job makes doesn't depend
// on which of the group's jobs ran first (#403: the room was first come, first served, and the far hash varied run to run)
export function farSlots(gf, js) {
  // (a job's own vertices, fitted over New York's far jobs: ~1.06 a corner less ~2.7 a building, R2 0.96; the room's
  // share by need measured exactly would leave ~57 buildings without room, this ~480, first come first served ~30: the
  // rest are drawn as they are near, a fraction of a per cent more triangles)
  const pk = gf.pk, wt = js.map((j) => { let n = 0; for (const r of j.recs) { const o = r * FAR_NP, r0 = pk.prm[o + 22], nr = pk.prm[o + 23]; for (let h = 0; h < nr; h++) n += pk.rings[(r0 + h) * 3]; } return Math.max(1, 1.057 * n - 2.748 * j.recs.length); });
  const W = wt.reduce((a, b) => a + b, 0); let off = 0;
  js.forEach((j, i) => { j.off = off; j.size = i === js.length - 1 ? gf.room - off : Math.floor(gf.room * wt[i] / W); off += j.size; });
}
const FAR_BATCH = 2000, FAR_NOW = 400, FAR_SEND = 4e6; // (the city worker's far jobs: buildings a batch; bytes of groups' packs sent with one: farSend)
const FURN_D = { low: 1300, medium: 1300, high: 4000, ultra: 4500 }; // roof furniture (its instances, FurnK) drawn within this of a tall group
// building relief (relief.js: Medium up, levels 1..3 as cityBuild.js RELIEF_LV builds them): each level made and drawn
// within this of a cell's bounds (a quarter more before a level made is dropped again: kern/town.h) (level 1 the roofline: cornices, parapets' thickness; 2 the street: storefronts, awnings, sign
// boards, belt courses, lobby canopies; 3 the close-up: cornice brackets, sill courses, shop window bulkheads)
const RELIEF_D = { medium: [250], high: [700, 300], ultra: [700, 450, 180] };
// (the buildings a batch to the city worker; the vertices made into meshes a frame at most (the uploads sliced))
const REL_BATCH = 300, REL_VERTS = 60000;
/* (#642 Medium content) a writer's relief descriptors (M.rd: cityBuild.js, Medium up) by their cell's key, for its cells' records */
// a job's facade programs given the page's own ids in its vertices (remap: CityScenery.facadesIn's; none differ: null)
function atlIn(A, remap) { if (remap) for (let q = 0; q < A.length; q += 4) { const id = remap.get(A[q]); if (id != null) A[q] = id; } }
function relByCell(M) { const out = new Map(); for (const d of M.rd || []) { let a = out.get(d.ck); if (!a) out.set(d.ck, (a = [])); a.push(d); } M.rd = null; return out; }
/* a far set's bounds in the world (occlusion.js worldBounds' occB): its cells' near meshes', which share its matrix.
   From each cell's occB (worldBounds turns a mesh's occL into occB the first time it is tested, and drops occL: a far
   set made again after that lost those cells' bounds, and with them all its occlusion; #642 New made every record's
   occB when it was made, so every far set made later had none) */
// a chunked tall group's damage: its buildings' vertices are the writer's (the collision grid's runs), each chunk's geo has its own
// (parts: the runs, s0 in the writer's vertices, d0 in the chunk's, ch: its geo)
class SplitGeo {
  constructor(parts) { this.P = parts.sort((x, y) => x.s0 - y.s0); }
  flag(s, n, v) {
    const P = this.P; let lo = 0, hi = P.length, first = false; while (lo < hi) { const m = (lo + hi) >> 1; if (P[m].s0 + P[m].n <= s) lo = m + 1; else hi = m; }
    for (let i = lo; i < P.length && P[i].s0 < s + n; i++) { const q = P[i], a = Math.max(s, q.s0), b = Math.min(s + n, q.s0 + q.n); if (b > a) first = q.ch.flag(q.d0 + a - q.s0, b - a, v) || first; }
    return first;
  }
}
const flagAll = (geo, W) => { for (const [s, n, v] of W || []) geo.flag(s, n, v); }; // (what was done to its buildings before they had a mesh: destruction.js setFlag)
function farSetBounds(fs) {
  const L = []; for (const c of fs) if (c.m.userData.occB || c.m.userData.occL) L.push(worldBounds(c.m));
  const out = new Float64Array(L.reduce((s, b) => s + b.length, 0)); let o = 0; for (const b of L) { out.set(b, o); o += b.length; }
  return out;
}
// ---------------- the writers, drawn (cityBuild.js writes the arrays) ----------------
export { readRec, OCC };
// three's BufferGeometry.computeBoundingSphere for positions P (n points, three a point, not normalised), the same
// numbers in the same order (the box's middle, the farthest point from it)
export function sphereOf(P, n) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n * 3; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); }
  const c = n ? new THREE.Vector3((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5) : new THREE.Vector3();
  let m = 0; for (let i = 0; i < n * 3; i += 3) { const dx = c.x - P[i], dy = c.y - P[i + 1], dz = c.z - P[i + 2]; m = Math.max(m, dx * dx + dy * dy + dz * dz); }
  return new THREE.Sphere(c, Math.sqrt(m));
}


export const CUT_STATS = {}; /* (New mode's wall cut, cityBuild.js MeshW.cutWall: walls seen, written over (trivial), cut, strips (ground, top), kept composed (small, flood)) */
// a cell's mesh from its writer's arrays: one draw call, positions int16 about (cx, cz) (PQ a metre)
export class MeshW extends MeshWriter {
  indexList() { return indexList(this); } // (tallAssemble.js)
  geometry() {
    const I = this.indexList(), g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, n * 3), 3, true));
    g.setAttribute('uv', new THREE.Float16BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, n * 3), 3, true));
    g.setAttribute('atl', new THREE.BufferAttribute(this.atl.slice(0, n * 4), 4, false));
    g.setAttribute('dmg', dmgAttr(n, this.dmgW)); // (destruction.js)
    if (cutCells(g.attributes.atl.array, n) || this.dmgW?.some((r) => r[2])) g.attributes.dmg.cut = true; // (buildings.js useSolid)
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? I.slice() : Uint16Array.from(I), 1));
    g.boundingSphere = sphereOf(g.attributes.position.array, n); // (computeBoundingSphere's, without a Vector3 per vertex twice: ~3x faster)
    this.pos = this.nor = this.uv = this.col = this.atl = null; this.idx = null;
    this.geo = g; // (destruction.js finds a building's vertices through the writer that wrote them)
    return g;
  }
  mesh(mat) {
    const g = this.geometry();
    // static: once on the GPU the JS copies only cost memory (collisions use their own boxes)
    for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(function () { this.array = new this.array.constructor(0); this.sent = true; });
    const m = new THREE.Mesh(g, mat); m.customDepthMaterial = buildingDepthMaterial();
    m.position.set(this.cx, 0, this.cz); m.scale.setScalar(1 / PQ); m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }
}
// The unit shapes (per tier: a tank's sides, both faces of its stand, its platform): their arrays (furnShape, both
// modes), three's geometry of them (furnGeo, Classic)
const FURN_SHAPE = new Map();
const furnKey = (kind, F) => kind + (kind !== 'box' ? `${F.seg}${F.both}${F.platform}` : '');
function furnShape(kind, F) {
  const key = furnKey(kind, F); const got = FURN_SHAPE.get(key); if (got) return got;
  const far = kind === 'tankFar'; // (its far level: the tank and its roof, no stand or platform: FURN_FAR)
  const P = [], N = [], UV = [], V = [], E = [], I = [];
  const vert = (x, y, z, nx, ny, nz, u, v, cell, col, mode, world = 0, a = 0, b = 0) => { P.push(x, y, z); N.push(nx, ny, nz); UV.push(u, v); V.push(cell, col, mode, world); E.push(a, b); return P.length / 3 - 1; };
  const quad = (o) => I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  // an upright quad a -> b ((u, n) points, local x = u, z = n), y and fe from each end's (ya, ea, eb) at the bottom and top
  const side = (a, b, cell, col, mode, y0, a0, b0, y1, a1, b1) => {
    const du = b[0] - a[0], dn = b[1] - a[1], L = Math.hypot(du, dn), nx = -dn / L, nz = du / L;
    quad(vert(a[0], y0, a[1], nx, 0, nz, 0, 0, cell, col, mode, 0, a0, b0)); vert(b[0], y0, b[1], nx, 0, nz, 1, 0, cell, col, mode, 0, a0, b0);
    vert(b[0], y1, b[1], nx, 0, nz, 1, 1, cell, col, mode, 0, a1, b1); vert(a[0], y1, a[1], nx, 0, nz, 0, 1, cell, col, mode, 0, a1, b1);
  };
  const ring = (s) => [[-s, s], [s, s], [s, -s], [-s, -s]];
  if (kind === 'box') { // CityScenery.block: walls (the instance's cell and first colour), a top (its top cell and second colour)
    const Q = ring(0.5);
    for (let k = 0; k < 4; k++) side(Q[k], Q[(k + 1) % 4], 255, 0, k % 2 ? 2 : 1, 0, 0, 0, 1, 0, 0);
    const o = P.length / 3; for (const [u, n] of Q) vert(u, 1, n, 0, 1, 0, u + 0.5, 0.5 - n, 254, 1, 3); quad(o);
  } else { // CityScenery.tank, its diameter 1
    const Q = ring(0.4); // the stand: legs high (both faces at High)
    if (!far) for (let k = 0; k < 4; k++) { const a = Q[k], b = Q[(k + 1) % 4]; side(a, b, C.FRAME, 2, 0, 0, 0, 0, 0, 0, 1); if (F.both) side(b, a, C.FRAME, 2, 0, 0, 0, 0, 0, 0, 1); }
    if (F.platform && !far) { const Pq = ring(0.51); for (let k = 0; k < 4; k++) side(Pq[k], Pq[(k + 1) % 4], C.METAL, 2, 4, 0, 0, 1, 0, 0.4, 1); } // (its beams, 0.4 m deep)
    // MeshW.lathe's rows [radius, c, v, normal out, normal up, a]: smooth round seg sides, aligned to the world's axes
    const lathe = (rows, cell, col, mode, uMax) => {
      const seg = far ? Math.min(F.seg, 4) : F.seg, m = seg + 1, o = P.length / 3; // (far: 4 sides at most, smooth normals: round enough a few pixels wide)
      for (const [r, y, v, no, nu, a] of rows) for (let k = 0; k <= seg; k++) { const t = (k / seg) * Math.PI * 2, s = Math.sin(t), c = Math.cos(t); vert(s * r, y, c * r, s * no, nu, c * no, (k / seg) * uMax, v, cell, col, mode, 1, a, 1); }
      for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < seg; k++) { const a = o + j * m + k, b = a + m; I.push(a, a + 1, b + 1, a, b + 1, b); }
    };
    const ro = 0.54, rise = ro * 0.62, k = rise / ro, cn = 1 / Math.hypot(1, k);
    lathe([[0.5, 0, 0, 1, 0, 0.4], [0.5, 0.95, 1, 1, 0, 0.4]], C.WTANK, 0, 5, 1); // the staves (bays round it: uv mode 5)
    lathe([[ro, 0.95, 0, k * cn, cn, 0.32], [0, 0.95 + rise, Math.hypot(ro, rise) / 3, k * cn, cn, 0.4]], C.TRIM, 1, 6, (2 * Math.PI * ro) / 3); // its roof
  }
  const out = { P, N, UV, V, E, I }; FURN_SHAPE.set(key, out);
  return out;
}
// A tank's far level (#474): past FURN_FAR metres from its mesh's box (all of a group's or a low tile's tanks of a kind
// together), the tanks without their stands and platforms, 4 sides at most: 20 vertices and 16 triangles an instance,
// not 44 and 32 at Low. A 3 m tank there is a few pixels wide on the tablet at Full and its legs a fraction of one; the roof furniture was 13-80 triangles a covered
// pixel at the cruise views (the vertex shader runs per vertex per tile bin on the tablet)
const FURN_FAR = 400;
// New mode (#642 P2b): a kind's roof furniture as a render core record (cityDraw.js CoreInst) at (cx, cz), from its instances as the
// city's kernels finished them (K: { kind, n, rec: building_low_f's instance table, ex: each one's box about (cx, cz), bb: all
// of them, occL: in 4 x 4 columns, dmgW }; kern/city.cpp kindOut), over its kind's unit shape (one core mesh for every drawable
// of the kind and tier: a tank's near and far shapes end to end, its level a draw range)
function furnCore(K, R, F, cx, cz, rel = false) {
  const n = K.n, key = furnKey(K.kind, F), units = (R.units ||= new Map()), bb = K.bb, rec = K.rec;
  let U = units.get(key);
  if (!U) {
    const a = furnShape(K.kind, F), b = K.kind === 'tank' ? furnShape('tankFar', F) : null, na = a.P.length / 3, nv = na + (b ? b.P.length / 3 : 0);
    const cat = (k, T) => { const o = new T(a[k].length + (b ? b[k].length : 0)); o.set(a[k]); if (b) o.set(b[k], a[k].length); return o; };
    const I = new Uint16Array(a.I.length + (b ? b.I.length : 0)); I.set(a.I); if (b) for (let i = 0; i < b.I.length; i++) I[a.I.length + i] = b.I[i] + na;
    const P = cat('P', Float32Array), geo = R.geo(nv, { position: P, normal: quats(cat('N', Float32Array), 0, nv, new Int16Array(nv * 4)), uv: cat('UV', Float32Array), fv: cat('V', Uint8Array), fe: cat('E', Float32Array), dmg: new Uint8Array(nv * 4) }, I, cityMatrix(0, 0, 1), posBox(P, nv), 'unit');
    units.set(key, (U = { geo, lods: [[0, a.I.length], b ? [a.I.length, b.I.length] : [0, a.I.length]] }));
  }
  if (K.dmgW) { const dm = dmgAttr(n, K.dmgW).array; for (let i = 0; i < n; i++) rec[i * 28 + 27] = dm[i]; } // (destruction.js: what was done to its buildings before they had a mesh)
  const dmgd = !!K.dmgW?.some((r) => r[2]), cut = K.kind !== 'box' || dmgd; // (a tank's stand is cut out: buildings.js useSolid)
  const m = R.inst(U.geo, rec, n, [bb[0] + cx, bb[1], bb[2] + cz, bb[3] + cx, bb[4], bb[5] + cz], U.lods, cityMatrix(cx, cz, 1), cut, { rel, dmgd });
  m.bbL = bb; m.cx = cx; m.cz = cz; m.count = n; m.ex = K.ex; /* (#642 cull2: each instance's box about (cx, cz), for its block's box: src/gfx/layers/buildings.js furnBlocks; dropped there) */
  m.userData.occL = K.occL;
  K.geo = null; K.dmgW = null; K.rec = K.ex = null; // (the JS copies: in the record, sent and kept)
  return m;
}
// a cell's writers, one per kind, positions from (cx, cz)
const furnW = (cx, cz) => ({ cx, cz, box: new FurnWriter('box'), tank: new FurnWriter('tank') });

// ...worked out when something first asks (setback.js lazyParts), from its footprint kept compact till then (out here,
// not in CityScenery.building: a closure there would keep the whole tile's mesh writer alive with it). exact: the
// footprint kept as it is (a big one, FOOT.eager: a few hundred of them, its boxes exactly what they'd be at load;
// packRing's floats would move its points a millimetre). tile: the city tile it stands in (its building lines, TileLines)
function lazyBoxes(city, t, P, holes, q, fit, fallback, exact = false, tile = null) {
  const fp = exact ? P : packRing(P), hp = exact ? holes : holes.map(packRing), un = exact ? (a) => a : unpackRing;
  let I = null, bare = null; const parts = () => cityParts(city, un(fp), hp.map(un), q, fit, false, I) || fallback;
  lazyParts(t, () => {
    // (the baked layout's lines about its tile not in yet (TileLines fetches them): its boxes for now hug its walls, not
    // fitted to the street (its footprint is already set back: footBoxes keeps them within FOOT.out of it), and they're
    // asked for again next time. Not the entry's own box: that's the round one, FOOT.out past its whole outline, an
    // invisible wall over the pavement and a courtyard's yard.)
    if (city.lines && tile && !(I = city.lines.get(tile))) { bare ||= footBoxes(un(fp), hp.map(un), q.ux, q.uz, true, null, false) || null; return LATER; }
    const t0 = performance.now(), w0 = { ...WORK }, B = parts(), FS = city.footStats, dt = performance.now() - t0, w = workSince(w0);
    if (B?.refine) city.refiner.add(un(fp), hp.map(un), q.ux, q.uz, (T) => { if (city.w.destruct?.states.has(t.dk)) return; t.parts = fit ? T.map((f) => fitBox(I || city.roads, f)) : T; FS.boxes += T.length; FS.max = Math.max(FS.max, T.length); }); // (still bare: cut into squares, a piece at a time, setback.js Refiner)
    if (dt > FS.lazy) { FS.lazy = dt; FS.lazyRedo = parts; } // (lazyRedo: the slowest one again, for tools/test/setbacks.js: info)
    if (w.cells + w.verts > (FS.lazyWork?.cells ?? 0) + (FS.lazyWork?.verts ?? 0)) FS.lazyWork = { ...w, walls: exact ? fp.length : fp.length / 2, boxes: B?.length ?? 0, big: exact }; // (the most work any one took: tools/test/setbacks.js)
    return B;
  });
  if (city.lines && tile) { const get = Object.getOwnPropertyDescriptor(t, 'parts').get; Object.defineProperty(t, 'parts', { configurable: true, enumerable: true, get: () => get.call(t) ?? bare }); } // (lazyParts gives none while LATER: the bare ones then)
}

// o[k] worked out by make the first time it's read (then a plain property)
const lazy = (o, k, make) => Object.defineProperty(o, k, { configurable: true, enumerable: true, get() { const v = make(); Object.defineProperty(o, k, { value: v, writable: true, configurable: true, enumerable: true }); return v; }, set(v) { Object.defineProperty(o, k, { value: v, writable: true, configurable: true, enumerable: true }); } });

// The building lines a city tile's buildings are set back from, on the baked layout with its overlay (#294:
// layout/setbacks.js): the low buildings (streamed by tile) and the lazy collision boxes (tall or low) read them, so no
// building consults today's roads and no road index (setback.js roadIndex) is made. A tile's are its region's (its
// records' box, LINES_PAD out: what the furthest reach any check makes, streetWalls' FRONT, finds) from the layout chunks
// over it (each chunk's lines: chunkLines, from its file, the Layout's own decode if it has it), in the index's order,
// and today's lines baked into the overlay where no chunk is baked (ov.kept). Deterministic: the same chunks, the same
// lines, whenever they arrive. get(t): its index, or null while a chunk is still coming (fetched then; a low tile waits
// for it: update; a lazy box is its entry's box till then).
const LINES_PAD = 64;
class TileLines {
  constructor(city, LY, ov) {
    this.city = city; this.LY = LY; this.kept = ov.kept; this.S = ov.S; this.ground = (x, z) => city.w.rawHeight(x, z); this.ord = new Map([...LY.index.keys()].map((k, i) => [k, i]));
    this.by = new Map(); this.chunk = new Map(); this.coming = new Set(); this.stats = { tiles: 0, segs: 0, ms: 0, chunks: 0 };
  }
  // the tile's records' box, LINES_PAD out
  box(t) {
    const C = this.city, { u: U, s: S } = C.city, q = C.q, [cx, cz] = C.tileCentre(t.i, t.j); C.city.need(t.off, C.tileEnd(t)); let o = t.off, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let r = 0; r < t.nTall + t.nLow; r++) { // (readRec's layout, the outer ring only: supIndex)
      const w0 = U[o], n = w0 & 4095, nh = w0 >> 12; let p = o + 10, x = 0, z = 0;
      for (let k = 0; k < n; k++) { x += S[p++]; z += S[p++]; const X = cx + x / q, Z = cz + z / q; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z; }
      for (let h = 0; h < nh; h++) p += 2 * U[p] + 1;
      o = p;
    }
    if (x0 === Infinity) { x0 = x1 = cx; z0 = z1 = cz; }
    return { x0: x0 - LINES_PAD, z0: z0 - LINES_PAD, x1: x1 + LINES_PAD, z1: z1 + LINES_PAD };
  }
  // the layout chunks over a tile's box, in the index's order
  keys(b) { const L = this.LY, S = L.size, ks = []; for (let i = Math.floor(b.x0 / S); i <= Math.floor(b.x1 / S); i++) for (let j = Math.floor(b.z0 / S); j <= Math.floor(b.z1 / S); j++) if (L.index.has(i + ',' + j)) ks.push(i + ',' + j); return ks.sort((a, c) => this.ord.get(a) - this.ord.get(c)); }
  // a chunk's lines, if in (else fetched: not through Layout.load, whose chunks it then meshes and waits for)
  lines(k) {
    const have = this.chunk.get(k); if (have) return have;
    const L = this.LY, c = L.chunks.get(k), e = L.index.get(k);
    if (c?.L || !e.file) { const s = c?.L ? chunkLines(c.L, this.S, this.ground) : []; this.chunk.set(k, s); this.stats.chunks++; return s; } // (a chunk only ground, no file: no streets)
    if (!this.coming.has(k)) { this.coming.add(k);
      (async () => { return decodeLayout(await gunzipped(await fetch(L.dir + e.file))); })()
        .then((D) => { if (!this.chunk.has(k)) { this.chunk.set(k, chunkLines(D, this.S, this.ground)); this.stats.chunks++; } }, (err) => { console.warn('[setbacks] layout chunk', k, err); this.chunk.set(k, []); }).finally(() => this.coming.delete(k)); }
    return null;
  }
  get(t) {
    const I = this.by.get(t); if (I) return I;
    const b = t.lbox || (t.lbox = this.box(t)), ks = t.lks || (t.lks = this.keys(b)); let ready = true;
    for (const k of ks) if (!this.lines(k)) ready = false;
    if (!ready) return null;
    const t0 = performance.now(), J = linesIndex(ks.map((k) => this.chunk.get(k)), this.kept, this.S, b); this.by.set(t, J);
    this.stats.tiles++; this.stats.segs += J.segs.length; this.stats.ms += performance.now() - t0;
    return J;
  }
  // every chunk any of tiles' boxes needs, in (tools and tests: the game fetches them as tiles want them)
  async prime(tiles = this.city.tiles.values()) {
    const ks = new Set(); for (const t of tiles) { const b = t.lbox || (t.lbox = this.box(t)); for (const k of (t.lks ||= this.keys(b))) ks.add(k); }
    for (const k of ks) { this.lines(k); while (this.coming.size >= 32) await new Promise((r) => setTimeout(r, 5)); } // (32 at a time: thousands at once, Chrome fails some, ERR_INSUFFICIENT_RESOURCES)
    while (this.coming.size) await new Promise((r) => setTimeout(r, 5));
    return ks.size;
  }
}

// ---------------- the city ----------------
const HERE_IDLE = 10000;
export class CityScenery extends CityBuilder {
  constructor(world, D, group) {
    const H = D.city.hdr, cfg = world.loc.city || {};
    super(D.city, world.qName, {
      masts: (cfg.masts || []).map((m) => { const [x, z] = toLocal(D.meta, m.lat, m.lon); return { ...m, x, z }; }),
      hole: cfg.statue ? toLocal(D.meta, cfg.statue.lat, cfg.statue.lon) : null, // footprints there: drawn as a model
      // rooftop helipads (helipad.js): the tallest flat roof at each point is found while the skyline is built (h.roof: the check of sites.js HELIPAD_ROOFS)
      helipads: (cfg.helipads || []).map((h) => { const [x, z] = toLocal(D.meta, h.lat, h.lon), L = h.look && toLocal(D.meta, h.look.lat, h.look.lon); return { ...h, x, z, look: L ? { x: L[0], z: L[1] } : null, roof: null }; }),
      water: D.meta.water ?? null, // (no building's ground under it: cityBuild.js aboveWater)
    });
    const W = (this.w = world);
    this.D = D; this.group = group;
    this.lowR = LOW_R[W.qName] ?? 1600;
    this.furnD = FURN_D[W.qName] ?? FURN_D.medium;
    this.signs = null; this.relD = RELIEF_D[W.qName] ?? null; if (this.relD) this.signs = new Signs(W, D.meta, group, W.qName); // (signs.js: shop signs, billboards, street signs; Medium up)
    this.relLv = RELIEF_LV[W.qName] ?? 0; this.relAt = []; this.relStats = { made: 0, tris: 0, verts: 0, lv: [0, 0, 0], ms: 0, meshMax: 0, fe: 0 }; this.relLive = new Set(); this.relSh = W_SHADOW(W);
    W.awnD2 = this.relD?.[1] ? (this.relD[1] + 60) ** 2 : 0; // (relStats: what's made now; awnD2: the facade program's painted awnings only past the 3D ones' reach, buildings.js updateBuildingLights)
    this.furnMade = { box: 0, tank: 0 }; // (roof furniture instances made, tall and low, every low tile build: roofStats' counts)
    this.levelD = LEVEL_D[W.qName] ?? LEVEL_D.medium;
    const mo = { cellPx: { low: 128, medium: 192, ultra: 384 }[W.qName] ?? 256, interiors: W.qName !== 'low', glass: true, lean: W.qName === 'low' };
    // New mode (#642 P2): no three materials or meshes; the records the render core draws (cityDraw.js, drawn by
    // src/gfx/layers/buildings.js) and the facade atlas as data (its packed Low form, buildings.js packAtlas)
    this.core = new CoreCity({ levelD: this.levelD, furnD: this.furnD, groupR: H.tile * GROUP * 0.7, furnFar: FURN_FAR, lowR: this.lowR, tileR: H.tile * 0.7, relD: this.relD, casts: this.relSh });
    this.coreCut = !CityScenery.bake && FACADE_CUT.on; FACADE_CUT.lean = this.coreCut; /* (New mode's wall cut: cityBuild.js MeshW.cutWall, here and in the city worker, cwInit; lean: its far copies' writers, farRun) */
    this.atlas = buildingAtlas(mo.cellPx); if (!this.atlas.packTex) packAtlas(this.atlas);
    // (lit windows: set in update, dimmer than a village's; thousands of them in view)
    const t0 = performance.now(), w0 = { ...WORK };
    this.stats = { tall: 0, low: 0, tris: 0 };
    // the baked setbacks (#294: layout/setbacks.js): what each tall building's road checks answered, against
    // the layout's building lines, and its ground from the layout's surface (tap); then the road index and the density
    // map are made only when something else first asks (a low tile, a lazy collision box). Recording: the bake's run.
    const BK = CityScenery.bake; this.ov = BK ? null : D.setbacks?.n === H.tiles.reduce((n, t) => n + t[3], 0) ? D.setbacks : null;
    // Then the low buildings and the lazy collision boxes read each tile's building lines (TileLines; this.curLines: the
    // tile being built's); anything else asking for roads (none known: ROADS.built counts it) gets today's index.
    this.lines = !BK && this.ov?.kept && W.layout ? new TileLines(this, W.layout, this.ov) : null;
    const today = () => { const t1 = performance.now(), I = roadIndex(W); this.setbacks.ms += performance.now() - t1; return I; };
    if (BK) { this.roads = BK.roads; this.tapes = []; } else if (this.lines) { let I = null; Object.defineProperty(this, 'roads', { configurable: true, enumerable: true, get: () => this.curLines || (I ||= today()) }); }
    else if (this.ov) lazy(this, 'roads', today);
    else this.roads = roadIndex(W);
    this.setbacks = { cut: 0, dropped: 0, through: 0, ms: performance.now() - t0 }; // set back from the streets (setback.js; ms: the index and the cuts)
    this.refiner = new Refiner(); // (a huge footprint's boxes, a piece at a time after load: setback.js tiledBoxes)
    this.farStats = { tris: 0, groupTris: 0, verts: 0, nearVerts: 0, room: 0, over: 0, ms: 0, maxMs: 0, steps: 0, built: 0, done: 0, kept: 0, keptI: 0, hash: 0, groupNear: 0 }; // (the far copies, made after load: farStep)
    this.farQ = null; // (their jobs, nearest their switch first: farPlan)
    this.tallStats = { worker: 0, page: 0, ms: 0, maxMs: 0 }; this.tallTurn = true; // (the tall groups built after the start in the city worker: tallStep)
    if (!this.ov) this.density();
    this.buildTall();
    this.lowAt = []; for (const t of this.tiles.values()) if (t.nLow) { t.li = this.core.tw.tile(...this.tileCentre(t.i, t.j)); this.lowAt[t.li] = t; } // (the tiles with low buildings, as kern/town.h numbers them)
    // the far city (farCity.js, #493): every building past the reach of these, from its bake, once fetched (in the page only;
    // a bake for another city.bin: none)
    this.far = null;
    if (typeof window !== 'undefined' && !CityScenery.bake && W.loc?.id) loadFarCity(W.loc.id).then((d) => { if (d && d.hdr.city === H.tiles.reduce((n, t) => n + t[3] + t[4], 0)) this.far = new FarCity(this, d, W.qName); });
    this.msTall = performance.now() - t0; this.loadWork = { ...workSince(w0), irr: this.footStats.irr, n: this.footStats.n }; // (setback.js WORK at load: tools/test/setbacks.js)
    this.queue = [];
  }
  // ---- the world, as building() asks it (cityBuild.js CityBuilder): the World's answers
  layoutOn() { const L = this.w.layout; return !!(L?.on && L.place); }
  layoutY(x, z) { return this.w.layout.heightAt(x, z); }
  worldY(x, z) { return this.w.heightAt(x, z); }
  marinaPatch() { const s = this.w.marinaSite; if (s !== this.mSite) { this.mSite = s; this.mPatch = marinaPatch(s, !!this.w.loc.marina?.river); } return this.mPatch; } // (World.marinaSite: set once the marina's planned)
  restore(t) { this.w.destruct?.restore(t); }
  lazyBoxes(t, ...a) { lazyBoxes(this, t, ...a); }
  linesOf(t) { return this.lines?.get(t) || null; }
  cellWriter(cx, cz, cap) { const M = new MeshW(cx, cz, cap); return this.coreCut ? M.cutOn() : M; }
  furnWriter(cx, cz) { return furnW(cx, cz); }
  // ---------------- tall buildings: all at load, merged per GROUP x GROUP tiles ----------------
  buildTall() {
    const H = this.city.hdr, { u: U, s: S } = this.city, groups = new Map();
    for (const t of this.tiles.values()) {
      if (!t.nTall) continue;
      const k = Math.floor(t.i / GROUP) + ',' + Math.floor(t.j / GROUP);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(t);
    }
    this.tallGroups = [];
    const R = {}, jobs = [];
    for (const [k, ts] of groups) {
      // all the group's tall records, tallest first (read for every group now: each tile's low buildings start after them, lowOff)
      const recs = [];
      for (const t of ts) {
        const [cx, cz] = this.tileCentre(t.i, t.j);
        let o = t.off; this.city.need(o, o + 1); /* (a tile's tall records: a piece of their own, tools/bake/pieces.mjs) */
        for (let r = 0; r < t.nTall; r++) { readRec(U, S, o, this.q, cx, cz, R); recs.push({ o, cx, cz, top: R.top + R.mh * 0, t, ord: t.ord0 + r }); o = R.next; } // (ord: its place in city.bin's order, the baked setbacks')
        t.lowOff = o;
      }
      recs.sort((a, b) => b.top - a.top);
      jobs.push([k, recs]);
    }
    // the groups within TALL_NOW of the start built now, nearest first; the rest a group a frame once the flight has started
    // (World.later), #371: all of New York's at load was 1.3 s. Without a start (the bakes, Node), all now.
    // (near any place a flight may start: the guess at the start, every rooftop helipad and the stunt parks, whose starts are
    // chosen after the World is built and need their buildings: the helipad's roof, the park's walls)
    // (those: the groups whose middle is within TALL_NOW of the guess, and those whose square is within TALL_SITE of another: a helicopter's rooftop helipads, the stunt parks)
    const st = this.w.startAt, sites = st ? [...(this.w.startHeli ? this.helipads : []).map((h) => [h.x, h.z]), ...(this.w.stuntPlan?.pads || []).map((P) => [P.x, P.z])] : [], hs = GROUP * H.tile / 2;
    const dOf = ([k]) => { const [gi, gj] = k.split(',').map(Number), x = H.x0 + (gi + 0.5) * GROUP * H.tile, z = H.z0 + (gj + 0.5) * GROUP * H.tile;
      return Math.min(Math.hypot(x - st[0], z - st[1]) - TALL_NOW, ...sites.map(([a, b]) => Math.hypot(Math.max(0, Math.abs(x - a) - hs), Math.max(0, Math.abs(z - b) - hs)) - TALL_SITE)); }; // (<= 0: now)
    if (st && !CityScenery.bake) jobs.sort((a, b) => dOf(a) - dOf(b));
    this.tallTodo = st && !CityScenery.bake ? jobs.filter((j) => dOf(j) > 0) : [];
    for (const j of jobs) if (!this.tallTodo.includes(j)) this.tallGroup(...j);
    // (the rest after the start: all queued at once, first of World.later (one job a frame behind the others it was 147 frames, ~10 s at 4x, before the last was queued); in the city worker if it can (tallLater), picked nearest the camera and in front first (tallNext); without the worker a group a frame as before)
    const todo = this.tallTodo;
    if (todo.length) (this.w.later ??= []).unshift(() => { if (this.ov && this.cw()) { for (const j of todo) this.tallLater(j); const LY = this.w.layout; if (LY) LY.yieldFar = () => (this.vwHeld = this.tallViewWait()); } else this.w.later.push(...todo.map((j) => () => this.tallLater(j))); });
    this.tallMeshes = this.tallGroups.flatMap((g) => g.cells); // (the near meshes: every building of the group once)
    for (const t of this.tiles.values()) if (t.lowOff == null) t.lowOff = t.off; // (tiles with no tall buildings)
  }
  // one GROUP x GROUP group's tall buildings (recs: its records, tallest first): its meshes
  tallGroup(k, recs) {
    if (!CityScenery.bake) { this.tallHere([k, recs]); return; }
    /* (the setbacks' bake, tools/bake/setbacks.mjs: the road checks' answers taped as the buildings are made, nothing drawn) */
    const H = this.city.hdr, [gi, gj] = k.split(',').map(Number); this.stats.tall += this.tallRecords(this.cellWriter(H.x0 + (gi + 0.5) * GROUP * H.tile, H.z0 + (gj + 0.5) * GROUP * H.tile, 16384), recs).n;
  }
  // New mode (#642 P2): a tall group as render core records (cityDraw.js), from its meshes worked out (A: kern/cityTall.h, in
  // the city worker, or in the page's own instance, here()). Each mesh: one core mesh of its vertices (and the
  // room for the group's own far copies) whose index list is the group's own (the levels down to the lowest a far group
  // draws, tallest first) followed by each cell's; the group and each cell a drawable over its part of it. Each triangle's
  // indices are stored once (#642 city memory): no far copies of a cell (a far cell draws its own main range, farCellCore)
  // and no far set's copy (the far cells' ranges, farSet). The cells are in a serpentine order of the grid (cellOrder), one run
  // for the layer's facade split (geo.runs), so neighbouring far cells are one range of each half. Its vertices are kept
  // till its far copies are made and copied: farFree.
  // (#642 city memory) A group past 16-bit indices (its vertices and its far copies' room over 65,535) comes as several
  // meshes (chunks) of whole cells, as many as fit, each with its own levels list and its own far copies (farPlan: the
  // group's job for its cells only; made over the whole group's index and pack, base the whole group's near count, and mapped
  // into the chunk's vertices, farFinish). A cell over 65,535 vertices alone is a chunk of its own with 32-bit indices. The
  // levels, far sets and the skyline's part are each chunk's as a group's (kern/town.h: the same
  // centre, so the same distances); the roof furniture the first chunk's. Damage (destruction.js) reaches a building's
  // vertices through the writer M: its geo is the mesh, or a DmgSplit over the chunks.
  // (a generator: a group back from the city worker is made a few ms a frame, tallStep; the biggest, all at once, ~100 ms at 4x throttle)
  *tallMakeGen(k, M, A, occ, pk, fw) {
    const H = this.city.hdr, [gi, gj] = k.split(',').map(Number), gx = H.x0 + (gi + 0.5) * GROUP * H.tile, gz = H.z0 + (gj + 0.5) * GROUP * H.tile, FS = this.farStats;
    const mx = cityMatrix(M.cx, M.cz, 1 / PQ), rdOf = relByCell(M), cellM = new Map(), nearN = M.n, made = []; let first = true, tq = performance.now();
    if (A.cutN) for (const q in A.cutN) CUT_STATS[q] = (CUT_STATS[q] || 0) + A.cutN[q]; /* (the wall cut's counts, every writer's: tools) */
    for (const m of A.meshes) {
      const { n, nN, lvN, fS, tot } = m, geo = this.core.geo(n, m.a, m.X, mx, m.box, 'city', A.meshes[0].cut), far = this.core.draw(geo, 'group', 0, lvN, m.gbox), tw = this.core.tw; made.push(geo); geo.rank = m.rank; /* (rank: which of two coplanar walls wins, stackRanks) */
      far.farList = m.fLv; far.userData.occL = m.occL;
      const g = { k, tw: tw.group(gx, gz, m.lv, far.i), from: 5, m: far, x: gx, z: gz, lv: m.lv, nearN: nN, cells: [], furn: [], lvN, cb: fS, cn: tot - fS }; // (tw: its number in kern/town.h, its place in tallGroups; from: the lowest class of height it draws)
      g.far = { M: A.chunked ? { geo, cx: M.cx, cz: M.cz } : M, I: A.I, pk, room: m.room, used: 0, cells: [], jobs: 0, base: nearN };
      if (A.chunked) { g.far.map = A.map; g.far.cellSet = new Set(m.cis); }
      for (const c of m.cells) {
        const o = this.core.draw(geo, 'cell', c.base, c.n, c.box, { np: c.np }); o.userData.occL = c.occL; o.parts = c.parts;
        const [x, z] = this.cellCentre(c.ck, TALL_CELL), cell = { m: o, x, z, fm: null, rm: null, box: o.box, base: c.base, fb: c.fb, fn: c.fn, fparts: c.fparts };
        cell.fm = this.farCellCore(g, cell); tw.cell(g.tw, o.i, cell.fm.i); if (rdOf.has(c.ck)) this.relCell(cell, c.box, reliefFlat(rdOf.get(c.ck))); g.cells.push(cell); cellM.set(c.ck, o); g.far.cells[c.ci] = cell;
      }
      if (first) {
        this.furnMeshes(fw, g.furn, g.tw); // (its roof furniture's instances, CoreInst)
        FS.kept += farBytes(pk); FS.keptI += A.I.byteLength; FS.farQuads = (FS.farQuads || 0) + A.farQuads; FS.farVerts = (FS.farVerts || 0) + A.farVerts; /* (#642 lod-far: memory) */
      }
      FS.farIdx = (FS.farIdx || 0) + tot - fS; this.stats.tris += (fS - lvN) / 3; FS.nearVerts += nN; FS.room += m.room; if (A.chunked) FS.chunks = (FS.chunks || 0) + 1;
      this.tallGroups.push(g); first = false;
      if (performance.now() - tq > 4) { yield; tq = performance.now(); }
    }
    M.geo = A.chunked ? new SplitGeo(A.parts.map(([s0, n, d0, i]) => ({ s0, n, d0, ch: made[i] }))) : made[0]; // (destruction.js and the far copies, farFinish: the group's vertices through the writer)
    flagAll(M.geo, M.dmgW); M.dmgW = null;
    for (const ob of occ) ob.m = cellM.get(ob.ck); // (an occluder counts only while its cell mesh is drawn)
    for (const ob of occ) if (ob.m) (ob.m.occs ||= []).push(ob); /* (each record its occluders: the core's occlusion, buildings.js) */
    for (const m of cellM.values()) this.core.occAgain.push(m); /* (a cell made by the layer before its occluders were here: sent again) */
    this.farNew = true;
  }

  // a cell drawn far: its far list (cityBuild.js FAR_WALLS: its walls as whole quads) over its group's mesh, by its pieces. One alone
  // draws this, two or more the group's far set (farSet)
  farCellCore(g, c) {
    const m = this.core.draw(g.m.geo, 'far', c.fb, c.fn, c.box); m.farList = true; m.parts = c.fparts;
    if (c.m.userData.occB) m.userData.occB = c.m.userData.occB; else m.userData.occL = c.m.userData.occL; // (its near mesh's boxes, the same matrix; occlusion.js worldBounds turns occL into occB once)
    return m;
  }
  // the far cells of a group as one draw (a far cell is a few hundred triangles, its draw the cost on a tablet): fs: them, by
  // their pieces (again whenever they are others: kern/town.h)
  farSet(g, fs) {
    const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const c of fs) for (let a = 0; a < 3; a++) { bb[a] = Math.min(bb[a], c.box[a]); bb[a + 3] = Math.max(bb[a + 3], c.box[a + 3]); }
    const m = (g.fa ||= this.core.draw(g.m.geo, 'fa', g.cb, g.cn, bb)); m.box = bb; m.farList = true; m.sets = [...fs].sort((a, b) => a.fb - b.fb).map((c) => c.fparts);
    m.userData.occB = farSetBounds(fs); delete m.userData.occL; this.core.occAgain.push(m); this.core.tw.set(g.tw, m.i);
  }
  // a record's footprint as building() makes it, outside a build (tools/test/setbacks.js): a tall one's from the baked
  // setbacks' tape (ord: its place in city.bin's order), and its tile t's building lines (TileLines; the test brings them
  // in first). Without the overlay: footprint() as it is.
  footprintAsBuilt(R, tall, t, ord) {
    if (!this.ov) return this.footprint(R, tall);
    const tp = this.tp, cl = this.curLines;
    this.tp = tall ? tapeAt(this.ov, ord) || null : null; this.curLines = this.lines?.get(t) || null;
    try { return this.footprint(R, tall); } finally { this.tp = tp; this.curLines = cl; }
  }
  // The far copies are made after load, a job at a time (each cell's copies; each group's coarser ones for its group
  // mesh), the jobs nearest the distance their mesh switches at first; a few buildings a frame (budget ms, or under the
  // test stepper units: stepClock.js). Until a cell's (a group's) copies exist it draws its near meshes as it did.
  farPlan(cam) {
    if (!this.farQ || this.tallGroups.some((g) => g.far && !g.farQueued)) {
      this.farQ ??= [];
      for (const g of this.tallGroups) {
        const gf = g.far; if (!gf || g.farQueued) continue; g.farQueued = true; // (a group built after load: its jobs added then)
        const js = []; /* (the group's far copies only, farCellCore) */
        const recs = []; for (let r = 0; r < gf.pk.n && gf.pk.prm[r * FAR_NP] >= LEVELS[LEVELS.length - 2]; r++) if (!gf.cellSet || gf.cellSet.has(gf.pk.prm[r * FAR_NP + 1])) recs.push(r); /* (a chunk: its cells' buildings, tallAssemble.js) */
        if (recs.length) js.push({ g, ci: -1, recs });
        farSlots(gf, js); this.farQ.push(...js); gf.jobs = js.length;
        if (!gf.jobs) this.farFree(g);
      }
    }
    if (!cam) return;
    const T = this.city.hdr.tile, nl = this.levelD.length;
    // (the jobs whose copies would be drawn now first, nearest first: a far group's own (its skyline block waits for it),
    // a near group's cells past FAR.d; then the rest, those nearest the distance they'd switch at first)
    for (const j of this.farQ) {
      const gd = Math.hypot(j.g.x - cam.x, j.g.z - cam.z) - T * GROUP * 0.7, gnear = gd <= this.levelD[nl - 1];
      if (j.ci < 0) { j.key = gnear ? 1e6 + this.levelD[nl - 1] - gd : gd; continue; }
      const B = j.g.far.cells[j.ci].box, bx = Math.max(B[0] - cam.x, 0, cam.x - B[3]), by = Math.max(B[1] - cam.y, 0, cam.y - B[4]), bz = Math.max(B[2] - cam.z, 0, cam.z - B[5]), d = Math.hypot(bx, by, bz);
      j.key = gnear && d > FAR.d ? d : 1e6 + Math.abs(d - FAR.d);
    }
    this.farQ.sort((a, b) => a.key - b.key);
  }
  // (in the city worker, a batch at a time, while it has no low tile: farSend; page: on the page)
  farStep(budget, page = false) {
    const Q = this.farQ; if (!Q?.length) return;
    if (!page && this.cw()) {
      const busy = !!(this.tallJob || this.tallQ?.length || this.queue.length); // (tall groups or low tiles waiting)
      if (!this.farBusy && (this.cwL.inline ? !this.tallJob && !this.tallQ?.length : (!busy || Q[0].key < 1e6))) this.farSend(busy && !this.cwL.inline); return; } // (in play between the tall groups and low tiles (cwYield); in place (the test stepper) once the tall groups waiting are built, as before)
    this.farCancel(); this.farDrain(Infinity);
    const t0 = performance.now(), W = (this.hereW(), this.hereHave), { msg, jobs } = this.farTake(W, budget === Infinity ? FAR_BATCH : FAR_NOW, false, this.hereFac()); let n = 0; // (a batch: the least it does at a time)
    this.farTook(jobs, this.here(msg).outs); for (const j of jobs) n += j.recs.length;
    this.farMs(performance.now() - t0, 0); this.farDrain(Infinity);
  }
  farFlush() { this.farPlan(null); this.farCancel(); this.farDrain(Infinity); while (this.farQ.length) this.farStep(Infinity, true); }
  // ---- the far copies in the city worker (cityWorker.js 'far'): the next jobs sent, FAR_BATCH buildings or so (each
  // group's pack and index too, the first time this worker sees the group, at most FAR_SEND bytes of them a batch;
  // dropped there with its last job); their copies back, finished here a few a frame (farDrain). A group's room: as
  // it will be once the jobs back but not finished yet are (pend), so the next batch goes while they're finished.
  // (in the lane its groups' packs went to before: farL; another only once that one's gone, its packs sent again)
  // (now: only the jobs drawn now (farPlan's key), FAR_NOW buildings at most, between the tall groups and low tiles waiting)
  farSend(now = false) {
    const L = this.farL ? this.cwL.claimOn(this.farL, 'far') : this.cwL.claim('far', 1); if (!L) return; this.farL = L; this.cwPrep(L); this.farTurn = false;
    const t0 = performance.now(), fac = facadeTable().slice(L.st.fac), { msg, jobs, groups } = this.farTake(L, now ? FAR_NOW : FAR_BATCH, now, fac); L.st.fac += fac.length;
    this.farBusy = { id: msg.id, L, jobs, groups, reply: null }; L.postMessage(msg);
    this.farMs(performance.now() - t0, 0);
  }
  // the queue's next jobs, max buildings or so, as a message to W (a lane, or the page's own instance, known by its hereHave:
  // a group remembers W, and mustn't keep an instance let go in memory)
  farTake(W, max, now, fac) {
    const Q = this.farQ, jobs = [], groups = new Map(); let nb = 0, bytes = 0;
    while (Q.length && nb < max) {
      const j = Q[0], g = j.g, gf = g.far; if (now && !(j.key < 1e6)) break;
      let e = groups.get(g);
      if (!e) {
        const sent = gf.inW === W, b = sent ? 0 : farBytes(gf.pk) + gf.I.byteLength;
        if (jobs.length && bytes + b > FAR_SEND) break;
        bytes += b; g.fid ??= (this.cwGid = (this.cwGid || 0) + 1);
        e = { gid: g.fid, data: sent ? null : { prm: gf.pk.prm, rings: gf.pk.rings, pts: gf.pk.pts, str: gf.pk.str, edges: gf.pk.edges, n: gf.pk.n, I: gf.I }, base: gf.base, drop: false };
        groups.set(g, e); gf.inW = W;
      }
      Q.shift(); gf.left ??= gf.jobs; e.drop = !--gf.left; jobs.push(j); nb += j.recs.length;
    }
    const msg = { type: 'far', id: (this.cwId = (this.cwId || 0) + 1), fac, groups: [...groups.values()], jobs: jobs.map((j) => ({ gid: j.g.fid, ci: j.ci, recs: j.recs, cx: j.g.far.M.cx, cz: j.g.far.M.cz, off: j.off, size: j.size })) };
    return { msg, jobs, groups: [...groups.keys()] };
  }
  // a batch back from the worker: its jobs to be finished (farDrain)
  farArrive() {
    const b = this.farBusy, r = b?.reply; if (!r) return;
    this.farBusy = null; this.cwL?.release(b.L); this.tallKick(); // (the lane free: the next tall group's, not next frame's)
    if (r.err) { console.warn('[city worker]', r.err); this.farBack(b); this.cwStop(true); return; }
    this.farTook(b.jobs, r.outs);
  }
  farTook(jobs, outs) {
    const FS = this.farStats;
    outs.forEach((o, i) => { const j = jobs[i], gf = j.g.far; j.out = o; j.F = o.F; j.runs = o.runs; gf.pend = (gf.pend || 0) + o.F.n; FS.over += o.over; FS.built += j.recs.length; (this.farDone ??= []).push(j); });
  }
  // the jobs back from the worker finished, budget ms of them
  farDrain(budget) {
    const D = this.farDone; if (!D?.length) return;
    const t0 = performance.now();
    const more = slice(budget, 4); do this.farFinish(D.shift()); while (D.length && more());
    this.farMs(performance.now() - t0, 0);
  }
  farMs(ms, n) { const FS = this.farStats; FS.steps++; FS.built += n; FS.ms += ms; FS.maxMs = Math.max(FS.maxMs, ms); if (!this.farQ.length && !this.farBusy && !this.farDone?.length) FS.done = FS.steps; }
  // the batch in the worker back at the head of the queue (made again: the worker gone, or made on the page now)
  farCancel() { const b = this.farBusy; if (b) { this.farBusy = null; this.cwL?.release(b.L); this.farBack(b); } }
  farBack(b) {
    for (const g of b.groups) g.far.inW = null; // (sent again with their next job: the worker may have dropped them)
    for (const j of b.jobs) { j.F = null; j.g.far.left++; }
    this.farQ.unshift(...b.jobs);
  }
  // a job's copies done: its own vertices into the group's room (damage already done to them written in, their run
  // added to the building's: destruction.js), its mesh
  farFinish(j) {
    const g = j.g, gf = g.far, F = j.F, geo = g.m.geo, b0 = g.nearN + j.off, v0 = gf.base + j.off, FS = this.farStats; // (its own slot of the room: farSlots) (v0: where farOut puts them, the whole group's near count on for a chunk's, kern/cityTall.h)
    gf.pend -= F.n; const o = j.out;
    if (o.b0 !== v0) { console.warn('[city worker] far copies out of order: made again'); j.out = j.F = null; gf.left++; gf.inW = null; this.farQ.unshift(j); return; } // (never yet: a batch's are finished in order)
    if (F.n) {
      const ds = this.w.destruct?.states; LAYOUT.city.forEach((k, i) => geo.put(i, b0, F.a[k]));
      for (let q = 0; q < j.runs.length; q += 3) { const t = gf.pk.t[j.runs[q]]; if (!(t >= 0)) continue; const s = b0 + j.runs[q + 1], n = j.runs[q + 2]; this.grid.more(t, [{ geo }, s, n]); const f = ds?.size && ds.get('c' + this.grid.dk(t))?.flag; if (f) geo.flag(s, n, f); }
      gf.used += F.n; FS.verts += F.n;
    }
    FS.hash = (FS.hash + o.h) >>> 0; // (order-free: a sum)
    // (the group's own list, written over: never longer than the near one it replaces, level for level)
    if (gf.map) { const J = o.J, mp = gf.map, vb = gf.base; for (let q = 0; q < o.nL; q++) { const v = J[q]; J[q] = v < vb ? mp[v] : v - vb + g.nearN; } } /* (a chunk's: into its own vertices, kern/cityTall.h) */
    if (o.nL <= g.lvN) { const J = o.J.subarray(0, o.nL); geo.put('index', 0, geo.wide === (J.BYTES_PER_ELEMENT === 4) ? J : geo.wide ? Uint32Array.from(J) : Uint16Array.from(J)); this.core.tw.levels(g.tw, o.lv); FS.groupTris += o.nL / 3; FS.groupNear += g.lv[LEVELS.length - 2] / 3; }
    j.F = j.out = j.runs = null;
    if (!--gf.jobs) this.farFree(g);
  }
  farFree(g) {
    g.far.I = null; g.far.pk = null; // (what they were made from: dropped)
  }
  // (one lane (pool.js: Background threads 1) shared by kinds of jobs, in play: whether kind should leave it free now for
  // the far copies' turn (farTurn: after each tall group and low tile back))
  cwYield(kind) {
    const L = this.cwL; if (!L || L.inline) return false;
    return L.lanes.length === 1 && kind !== 'far' && this.farTurn && !this.farBusy && this.farQ?.[0]?.key < 1e6; // (only far jobs drawn now go between: farStep)
  }
  hit(p) { return this.grid.hit(p, inParts); }

  // ---------------- low buildings: streamed by tile ----------------
  buildLowStep(t) {
    // (the page's own instance of the builder, the whole tile at once: the city worker's code, here())
    const tr = [], J = this.lines?.get(t) || this.roads; t.lbox ||= TileLines.prototype.box.call({ city: this }, t);
    this.lowArrive(t, this.hereIn(this.here(this.lowMsg(t, J, (this.hereW(), this.hereHave), this.hereFac(), tr)))); return true;
  }
  // a low tile built (on the page or by the city worker): its cells' meshes into the scene, its occluders, its roof furniture
  lowFinish(t, cells, occ, fw) {
    t.low = true; t.meshes = []; t.tris = 0; this.core.tw.has(t.li, true); this.far?.low(t, true); // (t.low: built; t.meshes: its cells' meshes)
    const cellM = new Map();
    for (const [ck, M] of cells) {
      if (!M.n) continue;
      // (a core record, cityDraw.js, of the buffers the kernels finished)
      const { a, I, box: b } = M, mx = cityMatrix(M.cx, M.cz, 1 / PQ), geo = this.core.geo(M.n, a, I, mx, b, 'city', M.cut), m = this.core.draw(geo, 'low', 0, I.length, boxToWorld(b, mx), { np: M.np });
      if (M.cutN) for (const k in M.cutN) CUT_STATS[k] = (CUT_STATS[k] || 0) + M.cutN[k]; /* (the wall cut's counts: tools) */
      M.geo = geo; flagAll(geo, M.dmgW); m.visible = true; m.userData.occL = M.occL; M.a = M.I = M.dmgW = null;
      if (M.rd?.length) { const c = { x: M.cx, z: M.cz, rm: null }; (t.rel ??= []).push(c); this.relCell(c, m.box, M.rd); } /* (#642 Medium content: its buildings' relief, made near the camera: relStream) */
      t.tris += M.ni / 3; t.meshes.push(m); cellM.set(ck, m); M.rd = null;
    }
    t.occL = (occ || []).filter((ob) => (ob.m = cellM.get(ob.ck)));
    t.occL.forEach((ob, k) => { ob.ti = t.i; ob.tj = t.j; ob.ord = (1 << 20) + k; (ob.m.occs ||= []).push(ob); }); /* (New mode: each record its occluders, after the tile's tall ones in occlude()'s order: buildings.js) */
    t.furn = []; this.furnMeshes(fw, t.furn, -1);
  }
  // ---- low tiles in the city worker (cityWorker.js: what it's sent and sends back)
  // the worker, made the first time a low tile wants it; null: none (no Worker, no building lines (the worker's
  // footprints read only those), the bake's run, ?cityworker=0, or it failed)
  cw() {
    if (this.cwL && this.cwL.inline !== this.cwInline()) this.cwStop(false); // (the mode changed: its jobs given up, sent again to the other)
    if (this.cwL !== undefined) return this.cwL;
    this.cwL = null;
    if (!CW_ON || !this.lines || CityScenery.bake) return null;
    try {
      // (in play the stream pool's workers, pool.js (#404 step 4); under the test stepper, and in Node, its code in place: InlineWorker, #402)
      this.cwL = new Lanes('city', this.cwInline(), cityWorker, (d, L) => this.cwReply(d, L));
      this.cwJobs = new Map(); this.cwTiles = new Set(); this.cwId ??= 0; this.farL = null; this.cwGid ??= 0;
    } catch (e) { console.warn('[city worker]', e); this.cwL = null; }
    return this.cwL;
  }
  // a reply, to the job it's for (a worker that failed: the city's jobs back on the page for good)
  cwReply(d, L) {
    if (d.dead) { if (!this.cwStopping) { console.warn('[city worker]', d.why); this.cwStop(true); } return; }
    if (d.tall) { const J = this.tallJob; if (J?.id !== d.id) return; if (d.ask) this.tallAnswer(J, d); else { J.reply = d; this.tallKick(); } return; }
    if (d.far) { if (this.farBusy?.id === d.id) this.farBusy.reply = d; return; }
    if (d.rel) { if (this.relJob?.id === d.id) this.relJob.reply = d; return; }
    const t = this.cwJobs.get(d.id); this.cwJobs.delete(d.id); if (t?.job?.id === d.id) t.job.reply = d;
  }
  // a lane's first job: the city's init (its records buffer, the facade programs so far), and what it's been sent kept
  // (have: the tiles whose records it has; fac: how many of the page's facade programs)
  // Then the ground, once (#404: ground.js Ground, its arrays shared, nothing copied) with the baked layout's active chunks
  // (then each as it goes active or is dropped: cw): it reads layoutY / worldY itself, a low tile in one round. Not when
  // the page can't share memory (not cross-origin isolated): it asks, as before.
  cwPrep(L) {
    if (!L.st.init) { L.st.init = true; L.st.have = new Set(); L.st.fac = facadeTable().length; L.postMessage(this.cwInit()); }
    const G = this.w.ground; if (L.st.g || L.iw || !G?.Hh || !isShared(G.Hh)) return; // (L.iw, in place: the page's reads mesh Node's lazy layout chunks, a Ground's can't; it asks, as before)
    L.st.g = this.cwL.pool.groundTo(L.W, this.w); // (the worker's one ground, posted once a worker, pool.js)
  }
  cwInline() { return STEP.on || typeof Worker === 'undefined'; }
  // (each update first: the lanes for the mode the game is in now (a job sent to a thread before the stepper took over
  // is given up and sent again in place, so a test's results never wait on a thread), then an in-place lane's replies)
  cwSync() { const L = this.cwL; if (L && L.inline !== this.cwInline()) this.cwStop(false); this.cwL?.drain(); }
  cwInit() { if (!this.dens) this.density(); return { // (density: dense() counts every tile's tall records, and the builder gets only some tiles)
     type: 'init', hdr: this.city.hdr, qn: this.qn, masts: this.masts, hole: this.hole, helipads: this.helipads, water: this.water, dens: [...this.dens], fac: facadeTable(), cut: !!this.coreCut, farWalls: FAR_WALLS.on }; } // (and tools/test/jobs/cityworker.js's own worker)
  // the lanes gone (dead: for good, the tiles built here from now on; else made again when next wanted) and their jobs
  cwStop(dead) {
    this.cwStopping = true;
    try { for (const t of [...(this.cwTiles || [])]) this.lowCancel(t); this.farCancel(); this.tallCancel(); this.relCancel(); } finally { this.cwStopping = false; }
    this.cwL?.stop(); this.cwL = dead ? null : undefined; this.farL = null;
  }
  lowCancel(t) {
    if (!t.job) return;
    this.cwJobs?.delete(t.job.id); this.cwL?.release(t.job.L); t.job = null; this.cwTiles?.delete(t); // (any programs its build made stay the worker's job's: facades.js)
  }
  // how many low tiles at once: the lanes less two (one the layout's, pool.js; one for a tall group or the roads), at least one
  lowMax() { return Math.max(1, (this.cwL?.lanes.length || 1) - 2); }
  // tile t's job, a step on: sent ('foot'); its footprints' ground looked up and sent back ('build'); built. True once built.
  lowJob(t, hold = false) { // (hold: a tile's buildings already made this frame (lowAdvance), a reply with more waits)
    this.cwL?.drain();
    if (t.arr) { this.lowArrNow(t); return true; } // (back already, still arriving (lowArriveGen): finished now, never sent again)
    const j = t.job;
    if (!j) { this.lowSend(t); return false; }
    const r = j.reply; if (!r) return false;
    if (hold && !STEP.on && !r.err && !r.ask) return false; // (#469: in flight one tile's buildings made a frame (20-40 ms each at tablet speed): another reply waits for the next)
    j.reply = null;
    if (r.err) { console.warn('[city worker]', r.err); this.cwStop(true); return false; }
    if (r.ask) { this.cwJobs.set(j.id, t); const [msg, tr] = this.heights(r); j.L.postMessage(msg, tr); return false; }
    t.job = null; this.cwTiles.delete(t); this.cwL.release(j.L); this.cwRounds = (this.cwRounds || 0) + (r.one || j.L.iw ? 0 : 1); // (one: built in one round, the worker read its ground itself, cwPrep; cwRounds: tiles that asked the page for heights, tools/test/jobs/cityworker.js)
    if (STEP.on || CityScenery.bake) this.lowArrive(t, r); // (the test stepper, the bake: at once, as before)
    else { const g = this.lowArriveGen(t, r); t.arr = g; this.core.tw.has(t.li, true); (this.lowArr ??= []).push(g); this.lowArrived(0); } // (in play: a slice now, the rest with the frame's share: lowArrived)
    return true;
  }
  // tile t to the worker: the records of the tiles round it it hasn't got (every tile its records' box reaches: what
  // base() looks under a part in), its building lines, the facade programs made since the last job
  // (false: no lane free for it now)
  lowSend(t) {
    const L = this.cwL.claim('low', this.lowMax()); if (!L) return false; this.cwPrep(L);
    const J = this.lines.get(t), tr = [], fac = facadeTable().slice(L.st.fac), msg = this.lowMsg(t, J, L.st.have, fac, tr); L.st.fac += fac.length;
    t.job = { id: msg.id, L, reply: null }; this.cwJobs.set(msg.id, t); this.cwTiles.add(t); L.postMessage(msg, tr);
    return true;
  }
  // (J: its building lines; have: the tiles whose records it has)
  lowMsg(t, J, have, fac, tr) {
    const b = t.lbox, H = this.city.hdr, T = H.tile, l = this.linesFlat(J, tr);
    return { type: 'foot', id: (this.cwId = (this.cwId || 0) + 1), t: { i: t.i, j: t.j, lowOff: t.lowOff }, data: this.recsMsg(Math.floor((b.x0 - H.x0) / T), Math.floor((b.x1 - H.x0) / T), Math.floor((b.z0 - H.z0) / T), Math.floor((b.z1 - H.z0) / T), have, tr), ...l, lyOn: this.layoutOn(), patch: this.marinaPatch(), fac };
  }
  // the building lines as a job takes them, flat (today's whole index, on the page only: made once)
  linesFlat(J, tr) {
    if (J === this.todayJ) return this.todayL;
    const segs = new Float64Array(J.segs.length * 10); J.segs.forEach((s, k) => { for (let q = 0; q < 10; q++) segs[k * 10 + q] = s[q]; });
    const l = { segs, set: J.set }; if (this.lines && J.kept !== undefined) tr.push(segs.buffer); else { this.todayJ = J; this.todayL = l; } return l;
  }
  // the records of the tiles i0..i1, j0..j1 that aren't in have yet (and now are)
  recsMsg(i0, i1, j0, j1, have, tr) {
    const out = [];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = i + ',' + j, tt = this.tiles.get(key); if (!tt || have.has(key)) continue; have.add(key); const end = this.tileEnd(tt); this.city.need(tt.off, end); const data = this.city.u.slice(tt.off, end); out.push({ key, off: tt.off, data }); tr.push(data.buffer); }
    return out;
  }
  // (a tile's records: off up to the next tile's)
  tileEnds() { const ts = [...this.tiles.entries()].sort((a, b) => a[1].off - b[1].off); return new Map(ts.map(([k], i) => [k, i + 1 < ts.length ? ts[i + 1][1].off : this.city.n])); }
  tileEnd(t) { return (this.cwEnd ||= this.tileEnds()).get(t.i + ',' + t.j); }
  // the ground a job asked for, as the message that goes on with it
  heights(r) {
    const hy = new Float64Array(r.ly.length / 2), hw = new Float64Array(r.wp.length / 2);
    for (let k = 0; k < hy.length; k++) hy[k] = this.layoutY(r.ly[k * 2], r.ly[k * 2 + 1]);
    for (let k = 0; k < hw.length; k++) hw[k] = this.worldY(r.wp[k * 2], r.wp[k * 2 + 1]);
    return [{ type: 'build', id: r.id, hy, hw }, [hy.buffer, hw.buffer]];
  }
  // ---- the page's own instance of the builder, run in place: what's built at load, and whatever a lane can't take
  // (New York's is 128 MB: let go once idle HERE_IDLE ms, made again, and sent what it needs again, if ever wanted)
  hereW() { this.hereAt = performance.now(); if (!this.hereH) { this.hereH = cityWorker(); this.hereHave = new Set(); this.hereN = facadeTable().length; this.hereH(this.cwInit()); } return this.hereH; }
  hereFac() { this.hereW(); const f = facadeTable().slice(this.hereN); this.hereN += f.length; return f; } // (the facade programs made since its last job)
  here(m) {
    const W = this.hereW(); let r = W(m)[0]; if (r.ask) r = W(this.heights(r)[0])[0];
    if (r.err) throw new Error(r.err); return r;
  }
  // what a build here tells the page besides: the masts that stand, the rooftop helipads' roofs, the work it was
  hereIn(r) {
    r.done.forEach((d, i) => { if (d) this.masts[i].done = true; });
    for (const { k, roof } of r.pads) { const h = this.helipads[k]; if (!(h.roof && h.roof.y >= roof.y)) h.roof = roof; }
    for (const k in WORK) WORK[k] += r.stats.work[k]; this.roofStats.crowns?.push(...r.stats.crowns); return r;
  }
  tallHere(j) {
    const today = () => this.linesFlat(this.roads, []); let [m] = this.tallMsg(j, (this.hereW(), this.hereHave), this.hereFac()); if (!this.ov) Object.assign(m, today());
    let r = this.here(m); if (r.page) { (this.tallStats.why ??= []).push(r.why); r = this.here({ ...m, data: [], fac: [], ...today() }); } // (a tape that can't be followed: today's street lines)
    const g = this.tallIn(j, this.hereIn(r)); while (!g.next().done);
  }
  // tile t back from the worker: its writers made again (destruction.js finds a building's vertices through them), the
  // collision boxes made in the order building() made them, the stats added, then finished as a tile built here is
  lowArrive(t, r) { const g = this.lowArriveGen(t, r); while (!g.next().done); }
  // (#469 tail: in flight a tile's arrival a few ms at a time (lowArrived), as a tall group's (tallArriveGen): made in one
  // go it was 10-70 ms of one frame at 4x on the Mac, the tablet's 60-170 ms 'city' frames. Its facade programs at once
  // (the next job sent carries the ones made since); its collision boxes a few hundred at a time; its meshes last.
  // t.arr meanwhile: not built yet (t.low), not to be sent again (lowFill, the queue), dropped with the tile (dropLow))
  *lowArriveGen(t, r) {
    this.tallTurn = true; this.farTurn = true; // (a tall group's turn next, if one waits: tallStep; the far copies' before either, cwYield)
    const remap = this.facadesIn(r), fw = this.furnIn(r.fw), cells = new Map();
    let tq = performance.now(); const pause = () => STEP.on || performance.now() - tq > 3;
    for (const c of r.cells) { atlIn(c.a.atl, remap); cells.set(c.ck, { ...c, geo: null, dmgW: null }); if (pause()) { yield; tq = performance.now(); } } // (geo, dmgW: destruction.js reaches a building's vertices through its writer)
    const wr = (w) => (w === 'box' || w === 'tank' ? fw[w] : cells.get(w));
    this.grid.take(r.ops, { writer: wr, tile: t.i + ',' + t.j }); if (pause()) { yield; tq = performance.now(); }
    this.statsIn(r.stats);
    t.arr = null; this.lowFinish(t, cells, unpack(r.occ), fw);
  }
  // tile t's arrival finished now (out of turn)
  lowArrNow(t) { const g = t.arr, A = this.lowArr, k = A ? A.indexOf(g) : -1; if (k >= 0) A.splice(k, 1); while (!g.next().done); }
  // the low tiles back from the workers made, budget ms of them (in order; at least a step of one)
  lowArrived(budget) {
    const A = this.lowArr; if (!A?.length) return; const t0 = performance.now();
    do { if (A[0].next().done) A.shift(); } while (A.length && performance.now() - t0 < budget);
  }
  // ---- what the city worker sends back, made here again (lowArrive, tallArrive)
  // the facade programs its job made (ids past the page's programs it had: fac0), given the page's own ids here (the
  // page having made others meanwhile, or the same ones: an id that came out different is written again in the
  // vertices). The worker's own table isn't touched by them: it gets them with the next job, as the page's (facades.js)
  facadesIn(r) {
    const ids = facadeSync(r.fac); let remap = null;
    ids.forEach((id, k) => { const w = NCELL + r.fac0 + k; if (id !== w) (remap ||= new Map()).set(w, id); });
    return remap;
  }
  // a job's roof furniture: a writer a kind, for destruction.js, its instances finished (furnCore)
  furnIn(f) { return f && { cx: f.cx, cz: f.cz, box: { kind: 'box', geo: null, dmgW: null, ...f.box }, tank: { kind: 'tank', geo: null, dmgW: null, ...f.tank } }; }
  // its collision boxes (solidsK.js): the city's part of an entry: its own boxes worked out when asked for, the damage it had
  solids() { return new SolidsK({ parts: (e, lz, tile) => lazyBoxes(this, e, ...lz, this.tiles.get(tile)), restore: (e) => this.restore(e), damaged: () => this.w?.destruct?.states.values() || [] }); }
  statsIn(S) {
    const add = (to, from) => { for (const k in from) if (typeof from[k] === 'number') to[k] = k === 'max' ? Math.max(to[k] || 0, from[k]) : (to[k] || 0) + from[k]; };
    add(this.setbacks, S.setbacks); add(this.footStats, S.footStats); add(this.roofStats, S.roofStats); if (S.ovStats) add(this.ovStats, S.ovStats);
    const RS = this.roofStats; for (const [c, n] of Object.entries(S.roofStats.cells)) RS.cells[c] = (RS.cells[c] || 0) + n; for (const c of S.roofStats.cols) RS.cols.add(c);
    const G = this.gf; G.front += S.gf.front; G.ground += S.gf.ground; G.parts += S.gf.parts; for (const m of S.gf.miss) if (G.miss.length < 5) G.miss.push(m);
    this.grounded += S.grounded; this.nested += S.nested; this.kiosks += S.kiosks; this.passages.push(...S.passages);
  }
  // ---- the tall groups left till after the start (buildTall: World.later), in the city worker: queued (tallLater),
  // sent a group at a time when the worker has nothing else (tallSend: its records, the baked setbacks' tapes), the
  // ground it asks for answered (layoutY, worldY), its buildings back and their meshes made here (tallArrive). On the
  // page: without the worker or the baked setbacks (it can't work the roads out), a
  // group whose tape it couldn't follow (r.page), and whatever's queued when a test wants them all (tallFlush).
  tallLater(j) { if (this.ov && this.cw()) (this.tallQ ??= []).push(j); else this.tallBuilt(j); }
  tallBuilt(j) { this.tallGroup(...j); this.tallMeshes = this.tallGroups.flatMap((g) => g.cells); }
  // (tests: every group queued built now; with the worker in place (InlineWorker: under the stepper, in Node) by it, as in
  // play: a low tile's or far batch's job given up first; whatever it can't take (its ground not in yet) on the page)
  tallFlush() {
    const W = this.cw();
    if (W?.inline) { for (const t of [...this.cwTiles]) this.lowCancel(t); this.farCancel();
      for (let k = 0; k < 1e5 && (this.tallQ?.length || this.tallJob || this.tallArr?.length); k++) { W.drain(); if (this.tallArr?.length) this.tallArrived(Infinity);
        if (this.tallJob) this.tallStep(); else if (this.tallQ?.length) { const n = this.tallQ.length; this.tallNext(); if (!this.tallJob && this.tallQ.length === n) break; } } }
    if (this.tallArr?.length) this.tallArrived(Infinity); this.tallCancel(); while (this.tallQ?.length) this.tallBuilt(this.tallQ.shift());
  }
  tallCancel() { const J = this.tallJob; if (J) { this.tallJob = null; this.cwL?.release(J.L); this.tallQ.unshift(J.j); } } // (the programs its rounds made stay the worker's job's: facades.js)
  tallStep(ms = 4) {
    if (this.vwHeld && !this.tallViewWait()) { this.vwHeld = false; this.w.layout?.pump(); } /* (the groups in view built: the layout's far meshes go on) */
    if (this.tallArr?.length) this.tallArrived(ms);
    const J = this.tallJob;
    if (!J) {
      if (!this.tallQ?.length) return;
      if (!this.cw()) { this.tallBuilt(this.tallQ.shift()); return; } // (a group a frame, as World.later did)
      if (this.tallMine() && !this.cwYield('tall')) this.tallNext(); // (a lane of its own (pool.js); with one lane (in place) a tall group and a low tile in turn while both wait)
      return;
    }
    this.tallTake(J);
  }
  // a tall group's reply taken (facade programs, writers) and the next group sent: when it arrives (a reply is a message, not a
  // frame: the worker waited a frame, or two with a far job between, before each group) and in tallStep's frame
  tallTake(J) {
    const r = J.reply; if (!r) return;
    J.reply = null;
    if (r.err) { console.warn('[city worker]', r.err); this.tallCancel(); this.cwStop(true); return; }
    this.cwL.release(J.L);
    if (r.page) { this.tallJob = null; this.tallStats.page++; this.tallBuilt(J.j); return; }
    // (its facade programs now, before the next group is sent with the ones made since: facadesIn; the rest a few ms a frame, tallArrived)
    this.tallJob = null; (this.tallArr ??= []).push(this.tallIn(J.j, r));
    this.tallTurn = false; this.farTurn = true; if (this.tallQ.length && this.tallMine() && !this.cwYield('tall')) this.tallNext(); // (the next one now, unless a low tile's turn (one lane): the worker builds it while this frame goes on)
  }
  // the lane is a tall group's to take: with its own lane, or no low tile waiting that could be sent (its ground not in: the first of the
  // queue waits for the layout's chunks, which share the lane, while groups already queued could be built), or it is its turn (one lane: in turn)
  tallMine() { return this.tallTurn || !this.lowCan || this.cwL.lanes.length > 1; }
  // a reply (tall group, far copies) in: the next tall group sent without waiting for the frame, when the lane is free and it is theirs
  tallKick() {
    const L = this.cwL; if (!L || L.inline || this.tallJob?.reply === null) return;
    const J = this.tallJob; if (J) { if (J.reply) this.tallTake(J); return; }
    if (this.tallQ?.length && this.tallMine() && !this.cwYield('tall')) this.tallNext();
  }
  // the nearest queued group whose ground is in (the baked layout's chunks under it, as a low tile waits for its: built
  // before, its footprints would read no layout and stand on city.bin's heights for good); none: next frame
  tallNext() {
    const LY = this.ov ? null : this.w.layout, H = this.city.hdr, S = GROUP * H.tile; // (with the baked setbacks a group stands on its tapes' ground: no chunk to wait for, cityBuild.js building())
    let k = -1, kr = Infinity;
    for (let i = 0; i < this.tallQ.length; i++) {
      const [key] = this.tallQ[i], [gi, gj] = key.split(',').map(Number), x0 = H.x0 + gi * S, z0 = H.z0 + gj * S;
      if (LY && !LY.readyIn(x0 - 40, z0 - 40, x0 + S + 40, z0 + S + 40)) continue;
      const r = this.tallRank(x0 + S / 2, z0 + S / 2); if (r < kr) { kr = r; k = i; }
    }
    if (k < 0) return;
    const L = this.cwL.claim('tall', 1); if (!L) return; // (no lane free: next frame)
    this.tallSend(this.tallQ.splice(k, 1)[0], L);
  }
  // the order the groups are built in, from where the camera is and looks now (World.update's camera): the distance, times 1 in
  // front of it (within ~60 degrees), 1.6 to the sides, 3 behind it. Worked out at each pick, so it follows the plane as it turns.
  // tall groups still queued in view (a rank under TALL_VIEW: ahead of the camera within 4 km, less to the sides, less behind): the layout's far fine
  // meshes (the outer ring, ground nobody is near) wait while there are, as they sat ahead of the groups in the one worker (pump, 3 s a mesh at 1x)
  tallViewWait() {
    const now = performance.now(); if (this.cwL?.inline || !this.tallQ?.length) return false;
    if (now - (this.vwAt ?? -1e9) < 200) return this.vw;
    const H = this.city.hdr, S = GROUP * H.tile; this.vwAt = now; this.vw = false;
    for (const [key] of this.tallQ) { const [gi, gj] = key.split(',').map(Number); if (this.tallRank(H.x0 + (gi + 0.5) * S, H.z0 + (gj + 0.5) * S) < TALL_VIEW) { this.vw = true; break; } }
    return this.vw;
  }
  tallRank(x, z) {
    const c = this.camAt; if (!c) return 0;
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz) || 1, f = this.camDir, cs = f ? (dx * f[0] + dz * f[1]) / d : 1;
    return d * (cs > 0.5 ? 1 : cs > -0.2 ? 1.6 : 3);
  }
  // the ground under its footprints, as soon as it asks (not a frame later: a group asks once or twice)
  tallAnswer(J, r) { const t0 = performance.now(); J.L.postMessage(...this.heights(r)); this.tallStats.ms += performance.now() - t0; }
  // group j ([key, its records tallest first]) to the worker: the records of the tiles round it it hasn't got (base()
  // looks 60 m round a part: the tiles next to the group's too), the records' tapes
  tallSend(j, L) {
    this.cwPrep(L);
    const t0 = performance.now(), fac = facadeTable().slice(L.st.fac), [msg, tr] = this.tallMsg(j, L.st.have, fac); L.st.fac += fac.length;
    this.tallJob = { id: msg.id, j, L, reply: null }; L.postMessage(msg, tr);
    this.tallStats.ms += performance.now() - t0;
  }
  // (have: the tiles whose records the worker has; tools/test/jobs/cityworker.js: a worker of its own)
  tallMsg(j, have, fac) {
    const [k, recs] = j, H = this.city.hdr, [gi, gj] = k.split(',').map(Number), tr = [], F = [], R = new Float64Array(recs.length * 5);
    const data = this.recsMsg(gi * GROUP - 1, gi * GROUP + GROUP, gj * GROUP - 1, gj * GROUP + GROUP, have, tr);
    recs.forEach((rc, i) => { const T = this.ov && tapeOf(this.ov, rc.ord); let at = -1; if (T) { at = F.length; tapeFlat(T, F); } R.set([rc.o, rc.t.ix, rc.ord, at, rc.top], i * 5); });
    const tapes = Float64Array.from(F); tr.push(R.buffer, tapes.buffer);
    return [{ type: 'tall', id: (this.cwId = (this.cwId || 0) + 1), k, cx: H.x0 + (gi + 0.5) * GROUP * H.tile, cz: H.z0 + (gj + 0.5) * GROUP * H.tile, recs: R, tapes, data, segs: null, lyOn: this.layoutOn(), patch: this.marinaPatch(), fac }, tr];
  }
  // group j's buildings back: its facade programs at once (the next job sent carries them), then its collision boxes,
  // far pack (its entries: the boxes'), occluders and stats made here, and its meshes, a few ms a frame
  tallIn(j, r) { const remap = this.facadesIn(r); if (r.A) for (const m of r.A.meshes) atlIn(m.a.atl, remap); return this.tallArriveGen(j, r, remap); }
  *tallArriveGen(j, r, remap) {
    const fw = this.furnIn(r.fw), M = { ...r.M, rd: reliefList(r.rd), geo: null, dmgW: null }, wr = (w) => (w === 'M' ? M : fw[w[0] === 'b' ? 'box' : 'tank']);
    let tq = performance.now();
    const E = this.grid.take(r.ops, { writer: wr, tile: null }), pk = { ...r.pk, t: Array.from(r.tIdx, (i) => (i >= 0 ? E[i] : -1)) }; if (STEP.on || performance.now() - tq > 4) { yield; tq = performance.now(); } // (the collision boxes; its far copies' buildings by their number there)
    if (remap) for (let o = 0; o < pk.n * FAR_NP; o += FAR_NP) for (const q of [3, 4, 7, 10]) { const id = remap.get(pk.prm[o + q]); if (id != null) pk.prm[o + q] = id; } // (its facade programs: front, rear, walls, roof look)
    const occ = unpack(r.occ); for (const ob of occ) { const t = this.tiles.get(ob.tk); delete ob.tk; (t.occ || (t.occ = [])).push(ob); ob.ti = t.i; ob.tj = t.j; ob.ord = t.occ.length - 1; } // (each tile its occluders, its tile and place in it: the order occlude() visits them in, for the core's: buildings.js)
    this.statsIn(r.stats); this.stats.tall += r.n;
    if (r.A) yield* this.tallMakeGen(j[0], M, r.A, occ, pk, fw);
    this.tallMeshes = this.tallGroups.flatMap((g) => g.cells);
  }
  // the groups back from the worker made, budget ms of them (in order)
  tallArrived(budget) {
    const A = this.tallArr, t0 = performance.now(), more = slice(budget, 8);
    while (A.length && more()) if (A[0].next().done) { A.shift(); this.tallStats.worker++; }
    const ms = performance.now() - t0; this.tallStats.ms += ms; this.tallStats.maxMs = Math.max(this.tallStats.maxMs, ms);
  }

  // a cell's roof furniture (its writers, furnW): a record per kind, into the list L (g: its tall group, drawn by its distance; -1: a
  // low tile's, drawn while it stands)
  furnMeshes(fw, L, g) {
    if (!fw) return;
    for (const K of [fw.box, fw.tank]) {
      if (!K.n) continue;
      this.furnMade[K.kind] += K.n;
      const f = furnCore(K, this.core, this.furn, fw.cx, fw.cz); f.userData.kind = K.kind; if (g < 0) f.visible = true; else { const [a, b] = f.lods; this.core.tw.furn(f.i, g, ...(b[0] === a[0] ? [0, 0] : b)); } L.push(f); // (a core record, cityDraw.js CoreInst)
    }
  }
  // the roof furniture instances standing now (tall: in the cells' meshes; low: the tiles built), by kind
  furnCount() {
    const out = { tall: { box: 0, tank: 0 }, low: { box: 0, tank: 0 }, made: { ...this.furnMade }, meshes: 0 };
    const add = (L, o) => { for (const f of L || []) { o[f.userData.kind] += f.count; out.meshes++; } };
    for (const g of this.tallGroups) add(g.furn, out.tall);
    for (const t of this.tiles.values()) add(t.furn, out.low);
    return out;
  }
  dropLow(t) {
    if (t.arr) this.lowArrNow(t); // (one still arriving: finished first, then dropped as a built one)
    this.lowCancel(t);
    for (const m of t.meshes || []) this.core.drop(m.geo, [m]);
    for (const c of t.rel || []) this.relForget(c); t.rel = null; // (one queued: left out, relStream)
    for (const f of t.furn || []) this.core.undraw(f);
    t.furn = null;
    t.low = null; t.meshes = null; t.tris = 0; t.occL = null; this.core.tw.has(t.li, false); this.far?.low(t, false);
    this.grid.drop(t.i + ',' + t.j);
  }
  // the low tiles in the workers: each one's next step (lowAdvance: lowJob), and the next ready ones in the queue's order
  // sent to the lanes free (lowFill) (lowMax at once, pool.js). With one lane (in place) a tall group waiting has its turn first (tallTurn).
  lowAdvance() { let one = false; for (const b of [...this.cwTiles]) if (this.lowJob(b, one)) { one = true; const k = this.queue.indexOf(b); if (k >= 0) this.queue.splice(k, 1); } }
  lowFill(ready) {
    if (this.cwL?.lanes.length === 1 && (this.tallJob || (this.tallQ?.length && this.tallTurn))) return;
    if (this.cwYield('low')) return;
    for (const t of this.queue) {
      if (!this.cwL || this.cwTiles.size >= this.lowMax()) break;
      if (t.low || t.job || t.arr) continue;
      if (ready && !(ready(t) && (!this.lines || this.lines.get(t)))) continue;
      if (!this.lowSend(t)) break;
    }
  }
  // ---- building relief (relief.js, Medium up): a mesh per cell (its writer's 500 m cell, one draw), made when the cell
  // comes within reach (level 1, the roofline) and made again as its 125 m sub-cells come within the street's and the
  // close-up's reach (levels 2 and 3, High up: each building's levels by its own sub-cell, so "within 180 m" means
  // 180 m, not the whole cell) or leave it (REL_HYST more); dropped past the roofline's reach. Made in the city worker
  // (cityWork.js 'rel', relief.js reliefJob: pure), the meshes put in here a few a frame (REL_VERTS: the uploads
  // sliced); on the page only without one. Same material and programs as the buildings (the fire escapes and tank
  // stands: the roof furniture's box instances); a cell's casts its shadow only near (REL_SH).
  // In the occlusion culling (occlude). Each building's relief vertices join its damage runs (destruction.js).
  // (which cells, in what order and at which levels: kern/town.h, from each cell's descriptors D (kern/cityRelief.h) and its box)
  relCell(c, box, D) { if (!this.relD) return; c.ri = this.core.tw.relief(c.x, c.z, box, D); this.relAt[c.ri] = c; }
  relStream(budget) {
    const t0 = performance.now(), tw = this.core.tw;
    try {
      for (const i of [...tw.list('drops')]) if (this.relAt[i]) this.relDrop(this.relAt[i]);
      this.relArrive(); if (this.relDone?.length) this.relDrain(budget, t0);
      if (!tw.left) return;
      if (this.cw() && !this.relNoWorker) { if (!this.relJob) this.relSend(); return; }
      for (let j; ([j] = tw.take(1, this.relDead())) && j;) { // (no worker: made here, a cell a frame)
        const r = this.here({ type: 'rel', id: 0, jobs: [this.relMsg(j)] }), RS = this.roofStats; for (const k in r.RS) RS[k] = (RS[k] || 0) + r.RS[k];
        if (tw.back(j.i, j.job, true)) this.relPutCore(this.relAt[j.i], j.rd, r.outs[0]);
        if (performance.now() - t0 > budget) return;
      }
    } finally { this.relStats.ms += performance.now() - t0; }
  }
  relDead() { const ds = this.w.destruct?.states, out = []; if (ds?.size) for (const k of ds.keys()) if (k[0] === 'c') out.push(+k.slice(1)); return out; } // (the buildings knocked down: no relief)
  relMsg(j) { const c = this.relAt[j.i]; return { x: c.x, z: c.z, rd: j.rd, lvs: j.lvs, fe: j.fe, signs: !!this.signs?.on, max: this.relD.length }; }
  // (in the city worker: the next cells, REL_BATCH buildings or so, one batch at a time)
  relSend() {
    const lanes = this.cwL, L = lanes?.claim('rel', 1); if (!L) return; this.cwPrep(L);
    const jobs = this.core.tw.take(REL_BATCH, this.relDead()); if (!jobs.length) { lanes.release(L); return; }
    const id = ++this.cwId; this.relJob = { id, L, jobs, reply: null };
    L.postMessage({ type: 'rel', id, jobs: jobs.map((j) => this.relMsg(j)) });
  }
  relArrive() {
    const J = this.relJob, r = J?.reply; if (!r) return;
    if (r.err) { console.warn('[city worker] relief', r.err); this.relNoWorker = true; this.relCancel(); return; } // (made on the page from now on)
    this.relJob = null; this.cwL?.release(J.L);
    const RS = this.roofStats; for (const [k, v] of Object.entries(r.RS)) RS[k] = (RS[k] || 0) + v;
    r.outs.forEach((o, i) => (this.relDone ??= []).push([J.jobs[i], o]));
  }
  relCancel() { const J = this.relJob; if (!J) return; this.relJob = null; this.cwL?.release(J.L); for (const j of J.jobs) this.core.tw.back(j.i, j.job, false); }
  // the cells back from the worker put in, REL_VERTS vertices a frame at most (each mesh's upload at its first draw:
  // sliced so) and budget ms
  relDrain(budget, t0) {
    const D = this.relDone; let nv = 0;
    while (D.length) {
      const [j, o] = D.shift(); if (!this.core.tw.back(j.i, j.job, true)) continue; // (gone, or asked for again meanwhile)
      const c = this.relAt[j.i], tm = performance.now(); this.relPutCore(c, j.rd, o); this.relStats.meshMax = Math.max(this.relStats.meshMax, performance.now() - tm);
      nv += o.n + c.feN * 24;
      if (!STEP.on && (nv > REL_VERTS || performance.now() - t0 > budget)) return;
    }
  }
  /* New mode (#642 Medium content): a cell's relief as a core record (cityDraw.js) the buildings layer draws as a low tile's
     cell: the writer's arrays as they are (the city's vertex layout), the facade outputs by its codes (src/gfx/layers/buildings.js),
     the core's frustum test and near-first priority on its box. Its fire escapes and tank stands (High up) as a roof furniture
     record. Its shops' lettered boards and the billboards are signs.js's three meshes, drawn by src/gfx/layers/signs.js */
  relPutCore(c, D, o) { // (D: its buildings' descriptors as sent; o: kern/city.cpp relief's; in place of what the cell had)
    this.relDrop(c); c.feN = 0; const sg = [], rd = reliefList(D); if (o.signs) for (let i = 0; i < o.signs.length; i += 9) { const q = o.signs; sg.push([[q[i], q[i + 1]], [q[i + 2], q[i + 3]], q[i + 4], q[i + 5], q[i + 6], q[i + 7], q[i + 8]]); }
    if (this.signs?.on) { c.sg = this.signs.cellMeshes(c.x, c.z, sg, rd, o.re[3] > o.re[1] ? 2 : 1); if (c.sg?.m) this.relLive.add(c); } /* (signs.js: the cell's lettering, its billboards: three meshes drawn by src/gfx/layers/signs.js) */
    if (o.fe) { const f = furnCore({ kind: 'box', dmgW: null, ...o.fe }, this.core, this.furn, c.x, c.z, true); f.userData.kind = 'box'; f.userData.relief = true; f.visible = true; c.fe = f; c.feN = o.fe.n; this.relStats.fe += c.feN; this.relLive.add(c); }
    if (o.n && o.re[3]) {
      const n = o.n, mx = cityMatrix(c.x, c.z, 1 / PQ), b = o.box, geo = this.core.geo(n, o.a, o.idx, mx, b, 'city', o.cut), m = this.core.draw(geo, 'low', 0, o.re[3], boxToWorld(b, mx), { np: o.np, rel: true });
      m.visible = true; m.userData.relief = true; m.userData.occL = o.occL || b.slice(); /* (tested by the core's occlusion as a low tile's cell: its bounds in columns, reliefJob) */
      const W = { geo }; c.re = o.re; c.rm = m; c.rng = []; c.rn = n; // (destruction.js: a building's vertices through the writer's geo)
      for (let i = 0; i < o.at.length; i += 3) { const e = this.entryOf(rd[o.at[i]]), r = [W, o.at[i + 1], o.at[i + 2]]; if (e >= 0) { this.grid.more(e, r); c.rng.push([e, r]); } }
      this.relLive.add(c); this.relStats.made++; this.relStats.tris += o.re[3] / 3; this.relStats.verts += n; for (let k = 0; k < 3; k++) this.relStats.lv[k] += (o.re[k + 1] - o.re[k]) / 3;
    }
    this.core.tw.relRows(c.ri, c.rm, c.fe);
  }
  // a cell's relief meshes dropped
  relDrop(c) {
    this.core.tw.relRows(c.ri, null, null); this.relLive.delete(c);
    if (c.sg) { this.signs.dropCell(c.sg); c.sg = null; }
    if (c.fe) { this.core.undraw(c.fe); c.fe = null; this.relStats.fe -= c.feN; }
    if (!c.rm) return;
    this.core.drop(c.rm.geo, [c.rm]); this.relStats.tris -= c.re[3] / 3; this.relStats.verts -= c.rn; for (let k = 0; k < 3; k++) this.relStats.lv[k] -= (c.re[k + 1] - c.re[k]) / 3;
    for (const [e, r] of c.rng) this.grid.less(e, r);
    c.rm = c.rng = c.re = null;
  }
  relForget(c) { if (!this.relD) return; this.relDrop(c); this.core.tw.forget(c.ri); this.relAt[c.ri] = null; }
  // a building's collision entry (its damage key 'c' + record), from its footprint's first point's 50 m cell
  entryOf(b) { return this.grid.find(b.P[0][0], b.P[0][1], 'c' + b.o); }
  // what is drawn from where the camera is (kern/town.h): the levels, the low tiles wanted; here what it says is to be made or let go
  look(cam) {
    const tw = this.core.tw, G = this.tallGroups, did = tw.step(cam, FAR.d, FAR.set);
    if (did & 1) {
      const S = [...tw.list('sets')], F = [...tw.list('froms')];
      for (let o = 0; o < S.length; o += 2 + S[o + 1]) { const g = G[S[o]]; this.farSet(g, S.slice(o + 2, o + 2 + S[o + 1]).map((k) => g.cells[k])); }
      for (let o = 0; o < F.length; o += 2) { const g = G[F[o]]; g.from = F[o + 1]; this.far?.from(g.k, g.from); }
    }
    if (did & 2) { this.farMoved = true; const W = [...tw.list('wants')], X = [...tw.list('outs')]; for (const i of X) this.dropLow(this.lowAt[i]); this.queue = W.map((i) => this.lowAt[i]); }
  }
  update(dt, cam) {
    if (!cam) return;
    if (this.hereH && performance.now() - this.hereAt > HERE_IDLE) this.hereH = this.hereHave = null;
    this.cwSync();
    this.camAt = cam; const q = this.w.cam?.quaternion; this.camDir = q ? [-2 * (q.x * q.z + q.w * q.y), -(1 - 2 * (q.x * q.x + q.y * q.y))] : null; // (where it looks, on the ground: tallRank)
    const H = this.city.hdr, T = H.tile;
    // the frame's share of streaming (frameBudget.js, #406): the tall groups' arrivals first, then the low tiles and far
    // copies with what's left (each still a unit of work at least). Under the test stepper the old fixed ms (3 or 5, the
    // tall groups' 4), which its loops turn into fixed units a step.
    const fixed = this.qn === 'low' || this.qn === 'medium' ? 3 : 5, work = this.tallQ?.length || this.tallJob || this.tallArr?.length || this.lowArr?.length || this.queue?.length || this.cwTiles?.size || this.farQ?.length || this.farDone?.length || this.farBusy || this.refiner.jobs.length;
    const end = performance.now() + (work ? grant('city', fixed + 4) : fixed), left = () => Math.max(0.5, end - performance.now());
    this.look(cam);
    if (this.relD) this.relStream(STEP.on ? Infinity : Math.min(2, left())); // (the buildings' relief near the camera)
    if (this.signs?.on) this.signs.update(cam, STEP.on ? Infinity : Math.min(1, left())); // (street signs and gantries near the camera; the signs' night light)
    if (this.far) this.far.update(cam, STEP.on ? Infinity : Math.min(1.5, left())); // (the far city: what each tile draws, its meshes made nearest first)
    if (this.tallQ?.length || this.tallJob || this.tallArr?.length) this.tallStep(STEP.on ? 4 : left()); // (the tall groups left till after the start: first, the skyline)
    // low tiles: those wanted (look), one tile at a time (a few ms a frame)
    const LY = this.w.layout, ready = LY ? (t) => { const [cx, cz] = this.tileCentre(t.i, t.j); return LY.readyIn(cx - T / 2 - 40, cz - T / 2 - 40, cx + T / 2 + 40, cz + T / 2 + 40); } : null;
    if (this.lowArr?.length) this.lowArrived(STEP.on ? Infinity : left()); // (the tiles back from the workers, made on a step: lowArriveGen)
    if (this.cwTiles?.size) this.lowAdvance(); // (the tiles in the workers a step on, whether or not they're still wanted first)
    if (LY?.needIn) { const bx = []; for (const t of this.queue) { if (t.low || t.job) continue; const [cx, cz] = this.tileCentre(t.i, t.j); bx.push([cx - T / 2 - 40, cz - T / 2 - 40, cx + T / 2 + 40, cz + T / 2 + 40]); if (bx.length === NEED_TILES) break; } LY.needIn(bx); } // (the next tiles' chunks meshed fine first: layout/runtime.js prio, #475)
    let go = true; if (LY && this.queue.length && !this.queue[0].low) { // (a baked layout chunk not in yet under the next tile: the first tile whose ground is ready first, #294)
      const k = this.queue.findIndex((t) => t.job || (ready(t) && (!this.lines || this.lines.get(t)))); if (k < 0) go = false; /* (and its building lines in: TileLines; or one already in a worker) */ else if (k > 0) this.queue.unshift(...this.queue.splice(k, 1)); }
    this.lowCan = go && this.queue.length > 0; // (a low tile that could be sent now: tallMine)
    while (go && this.queue.length) {
      const t = this.queue[0];
      if (t.low || t.arr) { this.queue.shift(); continue; }
      // (in the stream pool's workers, a few tiles at once (under the test stepper its code in place, one); without them on
      // the page, a step's share at a time: a tile half built in a worker then is built again here)
      if (this.cw()) { this.lowFill(ready); break; }
      for (const b of [...(this.cwTiles || [])]) this.lowCancel(b);
      if (this.buildLowStep(t)) this.queue.shift();
      break;
    }
    if (!this.queue.length && this.refiner.jobs.length) this.refiner.step(STEP.on ? Infinity : 1, STEP.on ? 2 : Infinity); // (the low tiles first; then a huge footprint's boxes, a millisecond a frame)
    if (this.farBusy) this.farArrive(); // (far copies back from the worker: finished a few a frame, after the low tiles)
    if (!this.queue.length || (this.cwL && !this.cwL.inline)) { this.farDrain(STEP.on ? fixed : left()); if (!this.farQ || this.farMoved || this.farNew) { this.farPlan(cam); this.farMoved = this.farNew = false; } this.farStep(STEP.on ? fixed : left()); } // (each with what's left of the share) // (farNew: a group built since, its jobs queued now, #403) // (then the far copies: farStep)
    if (work) spent('city');
    const k = this.w.lightsK ?? (this.w.night ? 1 : 0), ek = 1.6 * Math.min(1, k / 0.12); this.core.emissiveK = ek; // (buildings.js updateBuildingLights: which windows, by hour; New mode: the layer's parameter)
  }
  // flight_perf's lateness (#475): the low tiles with buildings nearer than D m to (x, z) (the plan's measure: update) not
  // built yet
  lateLow(x, z, D) { const T = this.city.hdr.tile; let n = 0; for (const t of this.tiles.values()) { if (!t.nLow || t.low) continue; const [cx, cz] = this.tileCentre(t.i, t.j); if (Math.hypot(cx - x, cz - z) - T * 0.7 < D) n++; } return n; }
  // everything near the camera built (the loading screen waits for this on the first frames)
  get ready() { return !this.lowArr?.length && (!this.queue.length || this.queue.every((t) => !!t.low)); }
  free() { this.grid.free(); this.far?.free(); this.core.free(); }
  info() {
    let lowTris = 0, lowTiles = 0, lowMeshes = 0; for (const t of this.tiles.values()) if (t.meshes?.length) { lowTris += t.tris; lowTiles++; lowMeshes += t.meshes.length; }
    let occT = 0, occL = 0; for (const t of this.tiles.values()) { occT += t.occ?.length ?? 0; occL += t.occL?.length ?? 0; }
    return { tall: this.stats.tall, tallTris: this.stats.tris, farTris: this.farStats.tris, tallMeshes: this.tallMeshes.length, lowTiles, lowMeshes, lowTris, msTall: this.msTall, occluders: { tall: occT, low: occL } };
  }
}
const W_SHADOW = (W) => W.qBase === 'high';
const NEED_TILES = 2; // (the low tiles next in line whose layout chunks are asked for first: update)

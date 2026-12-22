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
import { buildingMaterial, buildingDepthMaterial, furnMaterial, furnDepthMaterial, dmgAttr, cutCells, buildingAtlas, packAtlas } from './buildings.js';
import { CoreCity, cityMatrix, posBox, boxOf, boxToWorld } from './cityDraw.js';
import { C, NCELL, facadeSync, facadeTable } from './facades.js';
import { Lanes } from './pool.js';
import { isShared } from './ground.js';
import { grant, spent } from './frameBudget.js';
import { cityWorker } from './cityWork.js';
import { unpackWriter, unpackFurn } from './cityMsg.js';
import { FACADE_CUT, FAR_WALLS, CityBuilder, MeshW as MeshWriter, FurnK as FurnWriter, readRec, cityParts, OCC, PQ, FAR_NP, TANK, farDone, farBytes, farPut, farRun, farOut, LEVELS, SECT, TALL_CELL, RELIEF_LV, hash } from './cityBuild.js';
import { reliefJob } from './relief.js';
import { Signs } from './signs.js';
import { marinaPatch } from './waterSites.js';
import { FarCity, loadFarCity } from './farCity.js';
import { SKY, skyCompact } from './skyline.js';
import { toLocal } from './realworld.js';
import { OcclusionBuffer, OCC_LAYER, binBounds, worldBounds, shadowsSeeOccluded } from './occlusion.js';
import { chunkLines, linesIndex } from './layout/setbacks.js';
import { decodeLayout } from './layout/format.js';
import { roadIndex, LATER, fitBox, footBoxes, inParts, lazyParts, packRing, unpackRing, WORK, workSince, Refiner } from './setback.js';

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
const SKY_MS = 2; // (ms a frame making the far groups' copies: skyStep)
const SKY_SLICE = 1 << 20; // (bytes of the far skyline's blocks uploaded a frame: skyUpload)
// (a block made again with the groups ready since, at most once every SKY_RE ms while more of its groups are still to
// come (each time its whole buffer is merged and uploaded again, ~10 MB over Midtown); SKY_CHECK: ms between the checks)
const SKY_RE = 15000, SKY_CHECK = 500;
const VIS_MOVE = 20; // (m the camera moves before the tall groups' detail is worked out again: CityScenery.update)
export const FAR = { d: 1000, set: true }; // (FAR_TOL, SECT: cityBuild.js) (FAR.d: tools/test/jobs/bldfar.js draws the cells near, Infinity, to compare; FAR.set false: a group's far cells drawn each on its own, not in one, farSet)
// the 2 km group meshes (drawn past the cells' range, 3.2 km and more at Low) from copies simplified to FAR_TOL_G (half
// a pixel at 3 km); room after a group's vertices for the copies' own, a share of its own count (a building whose copy
// doesn't fit is copied as it is: its sectors still left out)
const FAR_ROOM = 0.22; // (FAR_TOL_G: cityBuild.js)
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
// within this of a cell's bounds (REL_HYST of it more before a level made is dropped again) (level 1 the roofline: cornices, parapets' thickness; 2 the street: storefronts, awnings, sign
// boards, belt courses, lobby canopies; 3 the close-up: cornice brackets, sill courses, shop window bulkheads)
const RELIEF_D = { medium: [250], high: [700, 300], ultra: [700, 450, 180] }, REL_HYST = 0.25;
// (a sub-cell: levels 2 and 3's unit (m); a cell's relief casts shadows only within REL_SH m of it (its cornices' and
// awnings' shadows; Ultra's 4 cascades drew every cell in reach 1-4 times more); the buildings a batch to the city
// worker; the vertices made into meshes a frame at most (the uploads sliced))
const REL_SUB = 125, REL_SH = 120, REL_BATCH = 300, REL_VERTS = 60000;
// a cell's level 3 (brackets, sills, bulkheads, the parlour doors' hood brackets, ladders) left out of the shadow maps: its draw range
// cut to level 2 for a shadow pass (three calls these round each object's shadow draw)
function relShadowOn(r, o, c, sc, g) { const R = g.drawRange; this.userData.rc = R.count; if (R.count > this.userData.re2) R.count = this.userData.re2; }
function relShadowOff(r, o, c, sc, g) { g.drawRange.count = this.userData.rc; }
// (and its instances': the street level's only, n2)
function relFeShadowOn() { this.userData.nc = this.count; this.count = Math.min(this.count, this.userData.n2); }
function relFeShadowOff() { this.count = this.userData.nc; }
/* (#642 Medium content) a writer's relief descriptors (M.rd: cityBuild.js, Medium up) by their cell's key, for its cells' records */
function relByCell(M) { const out = new Map(); for (const d of M.rd || []) { let a = out.get(d.ck); if (!a) out.set(d.ck, (a = [])); a.push(d); } M.rd = null; return out; }
/* a far set's bounds in the world (occlusion.js worldBounds' occB): its cells' near meshes', which share its matrix.
   From each cell's occB (worldBounds turns a mesh's occL into occB the first time it is tested, and drops occL: a far
   set made again after that lost those cells' bounds, and with them all its occlusion; #642 New made every record's
   occB when it was made, so every far set made later had none) */
/* (New mode, #642 city memory) a tall group's cells in a serpentine order of the TALL_CELL grid (cityBuild.js cellCentre's key:
   column * 65536 + row): neighbouring cells mostly next to each other in the group's list, so the far cells (past FAR.d, on
   the side away from the camera) are a few runs of it (farRuns) */
function cellOrder(cells) {
  const key = (k) => { const i = Math.floor(k / 65536), j = k % 65536; return i * 65536 + (i & 1 ? 65535 - j : j); };
  return [...cells].sort((a, b) => key(a[0]) - key(b[0]));
}
/* the far cells' main ranges in their group's list ([start, count, box]: start from the cells' first, tallMeshCore's cb),
   a run of cells next to each other in it one range (a cell with late indices ends its run: they lie between) */
function farRuns(fs) {
  const s = [...fs].sort((a, b) => farB(a) - farB(b)), out = [];
  for (const c of s) {
    const L = out[out.length - 1], b = farB(c), n = farN(c);
    if (L && L.end === b && L.full) { L.n = b + n - L.a; for (let k = 0; k < 3; k++) { L.box[k] = Math.min(L.box[k], c.box[k]); L.box[k + 3] = Math.max(L.box[k + 3], c.box[k + 3]); } }
    else out.push({ a: b, n, box: c.box.slice() });
    const M = out[out.length - 1]; M.end = b + (c.fb != null ? n : c.all); M.full = c.fb != null || c.main === c.all;
  }
  return out.map((r) => ({ a: r.a, n: r.n, box: r.box }));
}
/* (#642 lod-far) a cell's far list (cityBuild.js FAR_WALLS: its cut walls as their quads), else its near list's main range:
   where it starts in its group's list, its count, its pieces */
const fl = (c) => c.fb != null && FAR_WALLS.draw;
export const farB = (c) => (fl(c) ? c.fb : c.base), farN = (c) => (fl(c) ? c.fn : c.main), farP = (c) => (fl(c) ? c.fparts : c.m.parts);
/* (#642 lod-far) a cell's far list from its writer's far stream (M.fidx, M.fr: each building's range by its main and late
   starts), its buildings in the cell's order (cc: tallRecords's runs, piecesOrder's order); map: each writer vertex's in the
   mesh (a chunk's), or none. Returns { J, po } (po as partsOf takes it: per building [start, count, end, 0]) or null */
function farList(M, cc, T, map) {
  if (!M.fr) return null;
  const nb = cc.length / 5, po = new Uint32Array(nb * 4); let n = 0;
  for (let q = 0; q < cc.length; q += 5) { const r = M.fr.get(cc[q] + ',' + cc[q + 2]); if (r) n += r[1] - r[0]; }
  const J = new T(n), F = M.fidx; let o = 0;
  for (let q = 0, b = 0; q < cc.length; q += 5, b++) {
    const r = M.fr.get(cc[q] + ',' + cc[q + 2]); po[b * 4] = o;
    if (r) for (let i = r[0]; i < r[1]; i++) J[o++] = map ? map[F[i]] : F[i];
    po[b * 4 + 1] = o - po[b * 4]; po[b * 4 + 2] = o;
  }
  return { J, po };
}
/* the vertex room for a group's own far copies (New mode: its cells have none, farCellCore): farSlots's estimate of its job
   (the buildings its far level draws) and a tenth more */
function groupRoom(pk, cs = null) {
  let n = 0, nr = 0; for (let r = 0; r < pk.n && pk.prm[r * FAR_NP] >= LEVELS[LEVELS.length - 2]; r++) { if (cs && !cs.has(pk.prm[r * FAR_NP + 1])) continue; const o = r * FAR_NP, r0 = pk.prm[o + 22], h1 = pk.prm[o + 23]; for (let h = 0; h < h1; h++) n += pk.rings[(r0 + h) * 3]; nr++; }
  return Math.ceil(Math.max(0, 1.057 * n - 2.748 * nr) * 1.1) + 64;
}
/* (#642 city memory) a chunked tall group's near damage bytes (tallChunksCore): what destruction.js setFlag writes through the
   writer's geo (attributes.dmg: array, count, cut, addUpdateRange, needsUpdate) passed on to each chunk's geo (parts: the
   buildings' vertex runs, s0 in the writer's vertices, d0 in the chunk's) */
class DmgSplit {
  constructor(n, parts) { const P = parts.sort((x, y) => x.s0 - y.s0); this.attributes = { dmg: { array: new Uint8Array(0), count: n, itemSize: 1, cut_: false,
    get cut() { return this.cut_; }, set cut(v) { this.cut_ = v; for (const q of P) q.ch.geo.attributes.dmg.cut = v; },
    set needsUpdate(v) {}, get needsUpdate() { return false; },
    addUpdateRange(s, n) {
      let lo = 0, hi = P.length; while (lo < hi) { const m = (lo + hi) >> 1; if (P[m].s0 + P[m].n <= s) lo = m + 1; else hi = m; }
      for (let i = lo; i < P.length && P[i].s0 < s + n; i++) {
        const q = P[i], a0 = Math.max(s, q.s0), a1 = Math.min(s + n, q.s0 + q.n); if (a1 <= a0) continue;
        const d = q.ch.geo.attributes.dmg; if (d.array.length !== d.count) d.array = new Uint8Array(d.count);
        d.array.set(this.array.subarray(a0, a1), q.d0 + a0 - q.s0); d.addUpdateRange(q.d0 + a0 - q.s0, a1 - a0); d.needsUpdate = true;
      }
    } } };
  }
}
function farSetBounds(fs) {
  const L = []; for (const c of fs) if (c.m.userData.occB || c.m.userData.occL) L.push(worldBounds(c.m));
  const out = new Float64Array(L.reduce((s, b) => s + b.length, 0)); let o = 0; for (const b of L) { out.set(b, o); o += b.length; }
  return out;
}
const boxD = (B, c) => Math.hypot(Math.max(B[0] - c.x, 0, c.x - B[3]), Math.max(B[1] - c.y, 0, c.y - B[4]), Math.max(B[2] - c.z, 0, c.z - B[5]));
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
// New mode (#642): a tall group's buildings stacked on one another, ranked for the depth test. Records that share most
// of a footprint (a tower's building:parts, an outline and its part) can each be built down to the street (base(): a
// part with a gap under it is grounded), so their walls and roofs lie in the same planes, one over another. Classic
// draws them with three's LEQUAL test and its depth values tie there: the later building in the index list (the
// group's order) wins. Filament's reversed Z keeps finer depth at that range, so the same walls don't tie and the
// rounding picks the winner, pixel by pixel (#642 P2b's Midtown tower). Each building gets a rank, 1 + the highest rank
// of the earlier ones whose box overlaps at least half of its own or theirs (0: none; at most 15), on its vertices;
// building_low.mat moves a vertex towards the camera by that many steps of 4e-6 of its distance, so the later one
// wins as in Classic. (cells: tallRecords's runs; I: the group's index list, main its late indices' start; P: positions)
const RANK_G = 32 * PQ; // (the grid of earlier buildings' boxes, 32 m)
function stackRanks(cells, I, main, P, n, M = null) {
  const B = [];
  for (const c of cells.values()) for (let q = 0; q < c.length; q += 5) {
    let v0 = Infinity, v1 = -1;
    for (const [s, e] of [[c[q], c[q + 1]], [main + c[q + 2], main + c[q + 3]]]) for (let i = s; i < e; i++) { const v = I[i]; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const fr = M?.fr?.get(c[q] + ',' + c[q + 2]); if (fr) for (let i = fr[0]; i < fr[1]; i++) { const v = M.fidx[i]; if (v < v0) v0 = v; if (v > v1) v1 = v; } /* (#642 lod-far: its far quads too) */
    if (v1 < 0) continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let v = v0; v <= v1; v++) { const x = P[v * 3], z = P[v * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    B.push({ a: c[q], v0, v1, x0, z0, x1, z1, A: (x1 - x0) * (z1 - z0), r: 0 });
  }
  B.sort((p, q) => p.a - q.a); // (the group's order: tallRecords's, tallest first)
  const R = new Uint8Array(n), grid = new Map(), cellsOf = (b, f) => { for (let i = Math.floor(b.x0 / RANK_G); i <= Math.floor(b.x1 / RANK_G); i++) for (let j = Math.floor(b.z0 / RANK_G); j <= Math.floor(b.z1 / RANK_G); j++) f(i * 4096 + j); };
  let any = false;
  for (const b of B) {
    let r = 0; const seen = new Set();
    cellsOf(b, (k) => { for (const o of grid.get(k) || []) { if (seen.has(o)) continue; seen.add(o);
      const w = Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0), d = Math.min(b.z1, o.z1) - Math.max(b.z0, o.z0);
      if (w > 0 && d > 0 && w * d >= 0.5 * Math.min(b.A, o.A) && o.r + 1 > r) r = o.r + 1; } });
    b.r = Math.min(r, 15); if (b.r) { R.fill(b.r, b.v0, b.v1 + 1); any = true; }
    cellsOf(b, (k) => { let L = grid.get(k); if (!L) grid.set(k, (L = [])); L.push(b); });
  }
  return any ? R : null;
}

// New mode (#642 near split): a near cell's buildings as parts the core can draw on their own, nearest first, while the
// camera is near the cell (src/gfx/layers/buildings.js NEAR_SPLIT, gfx/core/drawbox.inl DRAW_PARTS): per building its main and
// late runs in the cell's list J (po: [main start, count, late start, count] each) and its world box (both runs')
export const NEAR_PIECES = { k: 6 }; /* (the cell cut k x k by its buildings' footprint centres: its buildings in that order, a piece's together, tallest first in each; tools/gfx/nearsplit.py) */
function piecesOrder(c, I, main, P) {
  const K = NEAR_PIECES.k, nb = c.length / 5; if (K <= 1 || nb < 2) return { c, piece: new Uint16Array(nb) };
  const cx = new Float64Array(nb), cz = new Float64Array(nb); let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let b = 0; b < nb; b++) {
    let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity; const q = b * 5;
    for (const [s, e] of [[c[q], c[q + 1]], [main + c[q + 2], main + c[q + 3]]]) for (let i = s; i < e; i++) { const v = I[i] * 3, x = P[v], z = P[v + 2]; if (x < a0) a0 = x; if (x > a1) a1 = x; if (z < b0) b0 = z; if (z > b1) b1 = z; }
    if (a1 < a0) { a0 = a1 = b0 = b1 = 0; }
    cx[b] = (a0 + a1) / 2; cz[b] = (b0 + b1) / 2; x0 = Math.min(x0, cx[b]); x1 = Math.max(x1, cx[b]); z0 = Math.min(z0, cz[b]); z1 = Math.max(z1, cz[b]);
  }
  const pc = (v, a, e) => Math.min(K - 1, Math.max(0, Math.floor(((v - a) / Math.max(1e-6, e - a)) * K)));
  const ord = [...Array(nb).keys()], pk = ord.map((b) => pc(cx[b], x0, x1) * K + pc(cz[b], z0, z1));
  ord.sort((a, b) => pk[a] - pk[b] || a - b);
  const out = new c.constructor(c.length), piece = new Uint16Array(nb); ord.forEach((b, i) => { piece[i] = pk[b]; for (let k = 0; k < 5; k++) out[i * 5 + k] = c[b * 5 + k]; });
  return { c: out, piece };
}
function partsOf(P, J, po, mx, piece) {
  const nb = po.length / 4, box = new Float32Array(nb * 6);
  for (let b = 0; b < nb; b++) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const [s, n] of [[po[b * 4], po[b * 4 + 1]], [po[b * 4 + 2], po[b * 4 + 3]]]) for (let q = s; q < s + n; q++) { const v = J[q] * 3, x = P[v], y = P[v + 1], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const w = x1 < x0 ? [0, 0, 0, 0, 0, 0] : boxToWorld([x0, y0, z0, x1, y1, z1], mx); box.set(w, b * 6);
  }
  return { n: nb, off: po, box, piece };
}

/* (a measuring switch, off in the game: tools/gfx/fragcount.py --waste) every New-mode writer's triangles by kind and the
   ones that draw nothing new: degenerate (two corners at one position), the same three corners twice facing the same
   way (one hidden: z-fighting) or back to back (a party wall: one face culled, its vertices still run) */
export const WASTE = { on: globalThis.__skyWaste === true, n: {} }; /* (a page global a tool sets before the game loads: tools/gfx/fragcount.py --waste) */
function wasteCount(P, A, I, n, X) {
  const N = WASTE.n, seen = new Map(), k3 = (v) => P[v * 3] + ',' + P[v * 3 + 1] + ',' + P[v * 3 + 2], add = (k, c = 1) => { N[k] = (N[k] || 0) + c; };
  add('writers'); add('verts', n);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], code = A[a * 4], strip = code >= 64 && X && X[a * 4] !== X[a * 4 + 1];
    add(strip ? 'tris strip' : code >= 64 ? 'tris composed' : 'tris plain');
    const ka = k3(a), kb = k3(b), kc = k3(c);
    if (ka === kb || kb === kc || ka === kc) { add('degenerate'); continue; }
    if (strip) continue;
    const ks = [ka, kb, kc], r = ks.indexOf([...ks].sort()[0]), key = ks[r] + '|' + ks[(r + 1) % 3] + '|' + ks[(r + 2) % 3], rev = ks[r] + '|' + ks[(r + 2) % 3] + '|' + ks[(r + 1) % 3];
    if (seen.has(key)) add('duplicate same face'); else if (seen.has(rev)) add('duplicate back to back');
    seen.set(key, 1);
  }
}
export const CUT_STATS = {}; /* (New mode's wall cut, cityBuild.js MeshW.cutWall: walls seen, written over (trivial), cut, strips (ground, top), kept composed (small, flood)) */
// a cell's mesh from its writer's arrays: one draw call, positions int16 about (cx, cz) (PQ a metre)
export class MeshW extends MeshWriter {
  // New mode (#642 P2): the writer's arrays as the render core takes them (cityDraw.js; src/gfx/layers/buildings.js),
  // its index list finished as geometry() finishes it, no three objects; the writer's own arrays dropped as geometry() does
  coreArrays() {
    const I = this.indexList(), n = this.n;
    const a = { position: this.pos.slice(0, n * 3), normal: this.nor.slice(0, n * 3), uv: this.uv.slice(0, n * 2), color: this.col.slice(0, n * 3), atl: this.atl.slice(0, n * 4), dmg: dmgAttr(n, this.dmgW).array };
    if (this.cutN) for (const k in this.cutN) CUT_STATS[k] = (CUT_STATS[k] || 0) + this.cutN[k]; /* (the wall cut's counts, every writer's: tools) */
    if (WASTE.on) wasteCount(this.pos, this.atl, I, n, null);
    if (this.sh) a.sh = this.sh.slice(0, n); /* (New mode's wall cut: the shade and flood byte a vertex, cityBuild.js MeshW.cutWall) */
    this.sh = null;
    const cut = cutCells(a.atl, n) || !!this.dmgW?.some((r) => r[2]);
    this.pos = this.nor = this.uv = this.col = this.atl = null; this.idx = null;
    return { a, I: n > 65535 ? I.slice() : Uint16Array.from(I), cut };
  }
  // (the late and relief indices after the others: geometry() and coreArrays())
  indexList() {
    this.setLate(false);
    this.main = this.ni; // (the late indices follow the others: a draw range up to main leaves them out)
    if (this.lni) { this.growI(this.lni); this.idx.set(this.lidx.subarray(0, this.lni), this.ni); this.ni += this.lni; this.lni = 0; }
    this.lidx = null;
    // then the relief levels (cityBuild.js MeshW.rel), nearest-drawn last: re, where each ends (after the late ones, then
    // levels 1, 2, 3), so a draw range up to re[k] draws levels 1..k
    if (this.rx) this.rel(0);
    this.re = [this.ni];
    for (let k = 0; k < 3; k++) { const n = this.rn?.[k] || 0; if (n) { this.growI(n); this.idx.set(this.rx[k].subarray(0, n), this.ni); this.ni += n; } this.re.push(this.ni); }
    this.rx = null;
    return this.idx.subarray(0, this.ni);
  }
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
const FURN_GEO = new Map(), FURN_SHAPE = new Map();
const furnKey = (kind, F) => kind + (kind !== 'box' ? `${F.seg}${F.both}${F.platform}` : '');
function furnGeo(kind, F) {
  const key = furnKey(kind, F); let g = FURN_GEO.get(key); if (g) return g;
  const { P, N, UV, V, E, I } = furnShape(kind, F);
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('fv', new THREE.BufferAttribute(new Uint8Array(V), 4)); g.setAttribute('fe', new THREE.Float32BufferAttribute(E, 2));
  g.setIndex(I); FURN_GEO.set(key, g);
  return g;
}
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
function furnLod(f, cam) {
  if (f.isInst) { const b = f.bbL, x = cam.x - f.cx, z = cam.z - f.cz, dx = Math.max(b[0] - x, 0, x - b[3]), dy = Math.max(b[1] - cam.y, 0, cam.y - b[4]), dz = Math.max(b[2] - z, 0, z - b[5]); f.far = dx * dx + dy * dy + dz * dz > FURN_FAR * FURN_FAR; return; } // (New mode: its unit mesh's far range, cityDraw.js CoreInst)
  const L = f.userData.lods; if (!L) return;
  const b = f.boundingBox, x = cam.x - f.position.x, z = cam.z - f.position.z; // (its box: about its own position, no rotation or scale)
  const dx = Math.max(b.min.x - x, 0, x - b.max.x), dy = Math.max(b.min.y - cam.y, 0, cam.y - b.max.y), dz = Math.max(b.min.z - z, 0, z - b.max.z);
  f.geometry = L[dx * dx + dy * dy + dz * dz > FURN_FAR * FURN_FAR ? 1 : 0];
}
const freeOnUpload = function () { this.array = new this.array.constructor(0); };
const keepOnUpload = function () { this.sent = true; }; // (a tall group's vertices, kept till its far copies are made: skyline.js)
const freeSent = function () { this.array = new this.array.constructor(0); this.sent = true; };
// a kind's roof furniture as one InstancedMesh (cityBuild.js FurnK: the instances' numbers)
export class FurnK extends FurnWriter {
  // its InstancedMesh, at (cx, cz) (the writer's centre); own: its own copy of the unit shape's vertices (a mesh disposed
  // with its low tile: a shared attribute freed would leave the others' vertex arrays pointing at nothing)
  mesh(mat, F, own, cx, cz) {
    const n = this.n, U = furnGeo(this.kind, F), g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(U.attributes)) g.setAttribute(k, own ? a.clone() : a);
    g.setIndex(own ? U.index.clone() : U.index);
    const inst = (A, k, norm = false) => { const a = new THREE.InstancedBufferAttribute(A, k, norm); a.onUpload(freeOnUpload); return a; };
    g.setAttribute('fi', inst(this.fi.slice(0, n * 4), 4)); g.setAttribute('fcA', inst(this.ca.slice(0, n * 3), 3, true)); g.setAttribute('fcB', inst(this.cb.slice(0, n * 3), 3, true));
    g.setAttribute('fl', inst(this.fl.slice(0, n), 1)); g.setAttribute('dmg', inst(dmgAttr(n, this.dmgW).array, 1)); // (destruction.js)
    if (this.kind !== 'box' || this.dmgW?.some((r) => r[2])) g.attributes.dmg.cut = true; // (a tank's stand is cut out: buildings.js useSolid)
    // (a tank's far level, FURN_FAR: its own unit shape, the same instances' attributes, uploaded once for both)
    if (this.kind === 'tank') { const Uf = furnGeo('tankFar', F), gf = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) gf.setAttribute(k, Uf.attributes[k] ? (own ? Uf.attributes[k].clone() : Uf.attributes[k]) : a); gf.setIndex(own ? Uf.index.clone() : Uf.index); this.geoFar = gf; }
    const m = new THREE.InstancedMesh(g, mat, n); m.instanceMatrix.array.set(this.mx.subarray(0, n * 16)); m.instanceMatrix.onUpload(freeOnUpload);
    m.customDepthMaterial = furnDepthMaterial(); m.position.set(cx, 0, cz); m.matrixAutoUpdate = false; m.updateMatrix();
    // its box and sphere (three's culling), its boxes in 4 x 4 columns (occlusion.js worldBounds)
    const X = this.ex, bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n * 6; i += 6) for (let a = 0; a < 3; a++) { bb[a] = Math.min(bb[a], X[i + a]); bb[a + 3] = Math.max(bb[a + 3], X[i + 3 + a]); }
    m.boundingBox = new THREE.Box3(new THREE.Vector3(bb[0], bb[1], bb[2]), new THREE.Vector3(bb[3], bb[4], bb[5])); m.boundingSphere = m.boundingBox.getBoundingSphere(new THREE.Sphere());
    const B = 4, cols = new Float64Array(B * B * 6).fill(Infinity), sx = B / Math.max(1e-9, bb[3] - bb[0]), sz = B / Math.max(1e-9, bb[5] - bb[2]);
    for (let q = 0; q < B * B; q++) cols.fill(-Infinity, q * 6 + 3, q * 6 + 6);
    for (let i = 0; i < n * 6; i += 6) {
      const q = (Math.min(B - 1, Math.floor(((X[i] + X[i + 3]) / 2 - bb[0]) * sx)) * B + Math.min(B - 1, Math.floor(((X[i + 2] + X[i + 5]) / 2 - bb[2]) * sz))) * 6;
      for (let a = 0; a < 3; a++) { cols[q + a] = Math.min(cols[q + a], X[i + a]); cols[q + 3 + a] = Math.max(cols[q + 3 + a], X[i + 3 + a]); }
    }
    const L = []; for (let q = 0; q < B * B; q++) if (cols[q * 6] <= cols[q * 6 + 3]) L.push(...cols.subarray(q * 6, q * 6 + 6));
    m.userData.occL = L;
    if (this.geoFar) { m.userData.lods = [g, this.geoFar]; this.geoFar = null; }
    this.geo = g; this.dmgW = null; this.mx = this.fi = this.ca = this.cb = this.fl = this.ex = null; // (the JS copies: uploaded and dropped)
    return m;
  }
  // New mode (#642 P2b): the same as a render core record (cityDraw.js CoreInst) at (cx, cz): its instances as
  // building_low_f's instance table, over its kind's unit shape (one core mesh for every drawable of the kind and tier:
  // a tank's near and far shapes end to end, its level a draw range), its box and its boxes in 4 x 4 columns as mesh()'s
  core(R, F, cx, cz) {
    const n = this.n, key = furnKey(this.kind, F), units = (R.units ||= new Map());
    let U = units.get(key);
    if (!U) {
      const a = furnShape(this.kind, F), b = this.kind === 'tank' ? furnShape('tankFar', F) : null, na = a.P.length / 3, nv = na + (b ? b.P.length / 3 : 0);
      const cat = (k, T) => { const o = new T(a[k].length + (b ? b[k].length : 0)); o.set(a[k]); if (b) o.set(b[k], a[k].length); return o; };
      const I = new Uint16Array(a.I.length + (b ? b.I.length : 0)); I.set(a.I); if (b) for (let i = 0; i < b.I.length; i++) I[a.I.length + i] = b.I[i] + na;
      const P = cat('P', Float32Array), geo = R.geo(nv, { position: P, normal: cat('N', Float32Array), uv: cat('UV', Float32Array), fv: cat('V', Uint8Array), fe: cat('E', Float32Array) }, I, cityMatrix(0, 0, 1), posBox(P, nv), true, 'unit');
      units.set(key, (U = { geo, lods: [[0, a.I.length], b ? [a.I.length, b.I.length] : [0, a.I.length]] }));
    }
    const rec = new Float32Array(n * 28), dm = dmgAttr(n, this.dmgW).array;
    for (let i = 0; i < n; i++) {
      const o = i * 28; rec.set(this.mx.subarray(i * 16, i * 16 + 16), o);
      for (let c = 0; c < 4; c++) rec[o + 16 + c] = this.fi[i * 4 + c];
      for (let c = 0; c < 3; c++) { rec[o + 20 + c] = this.ca[i * 3 + c] / 255; rec[o + 24 + c] = this.cb[i * 3 + c] / 255; }
      rec[o + 23] = this.fl[i]; rec[o + 27] = dm[i];
    }
    const X = this.ex, bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n * 6; i += 6) for (let a = 0; a < 3; a++) { bb[a] = Math.min(bb[a], X[i + a]); bb[a + 3] = Math.max(bb[a + 3], X[i + 3 + a]); }
    const cut = this.kind !== 'box' || !!this.dmgW?.some((r) => r[2]); // (a tank's stand is cut out: buildings.js useSolid)
    const m = R.inst(U.geo, rec, n, [bb[0] + cx, bb[1], bb[2] + cz, bb[3] + cx, bb[4], bb[5] + cz], U.lods, cityMatrix(cx, cz, 1), cut);
    m.kind = 'furn'; m.bbL = bb; m.cx = cx; m.cz = cz; m.count = n; m.ex = X; /* (#642 cull2: each instance's box about (cx, cz), for its block's box: src/gfx/layers/buildings.js furnBlocks; dropped there) */
    const Bn = 4, cols = new Float64Array(Bn * Bn * 6).fill(Infinity), sx = Bn / Math.max(1e-9, bb[3] - bb[0]), sz = Bn / Math.max(1e-9, bb[5] - bb[2]);
    for (let q = 0; q < Bn * Bn; q++) cols.fill(-Infinity, q * 6 + 3, q * 6 + 6);
    for (let i = 0; i < n * 6; i += 6) {
      const q = (Math.min(Bn - 1, Math.floor(((X[i] + X[i + 3]) / 2 - bb[0]) * sx)) * Bn + Math.min(Bn - 1, Math.floor(((X[i + 2] + X[i + 5]) / 2 - bb[2]) * sz))) * 6;
      for (let a = 0; a < 3; a++) { cols[q + a] = Math.min(cols[q + a], X[i + a]); cols[q + 3 + a] = Math.max(cols[q + 3 + a], X[i + 3 + a]); }
    }
    const L = []; for (let q = 0; q < Bn * Bn; q++) if (cols[q * 6] <= cols[q * 6 + 3]) L.push(...cols.subarray(q * 6, q * 6 + 6));
    m.userData.occL = L;
    this.geo = null; this.dmgW = null; this.mx = this.fi = this.ca = this.cb = this.fl = this.ex = null; // (the JS copies: in the record, sent and kept)
    return m;
  }
}
// a cell's writers, one per kind, positions from (cx, cz)
const furnW = (cx, cz) => ({ cx, cz, box: new FurnK('box'), tank: new FurnK('tank') });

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
    const C = this.city, U = C.city.U, S = C.city.S, q = C.q, [cx, cz] = C.tileCentre(t.i, t.j); let o = t.off, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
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
      (async () => { const r = await fetch(L.dir + e.file), s = r.body.pipeThrough(new DecompressionStream('gzip')); return decodeLayout(await new Response(s).arrayBuffer()); })()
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
export class CityScenery extends CityBuilder {
  constructor(world, D, group) {
    const H = D.city.hdr, cfg = world.loc.city || {};
    super(D.city, world.qName, {
      masts: (cfg.masts || []).map((m) => { const [x, z] = toLocal(D.meta, m.lat, m.lon); return { ...m, x, z }; }),
      hole: cfg.statue ? toLocal(D.meta, cfg.statue.lat, cfg.statue.lon) : null, // footprints there: drawn as a model
      // rooftop helipads (helipad.js): the tallest flat roof at each point is found while the skyline is built (h.roof)
      helipads: (cfg.helipads || []).map((h) => { const [x, z] = toLocal(D.meta, h.lat, h.lon), L = h.look && toLocal(D.meta, h.look.lat, h.look.lon); return { ...h, x, z, look: L ? { x: L[0], z: L[1] } : null, roof: null }; }),
      water: D.meta.water ?? null, // (no building's ground under it: cityBuild.js aboveWater)
    });
    const W = (this.w = world);
    this.D = D; this.group = group;
    this.lowR = LOW_R[W.qName] ?? 1600;
    this.furnD = FURN_D[W.qName] ?? FURN_D.medium;
    this.signs = null; this.relD = RELIEF_D[W.qName] ?? null; if (this.relD) this.signs = new Signs(W, D.meta, group, W.qName); // (signs.js: shop signs, billboards, street signs; Medium up)
    this.relLv = RELIEF_LV[W.qName] ?? 0; this.relQ = null; this.relStats = { made: 0, tris: 0, verts: 0, lv: [0, 0, 0], ms: 0, meshMax: 0, fe: 0 }; this.relLive = new Set(); this.relSh = W_SHADOW(W);
    W.awnD2 = this.relD?.[1] ? (this.relD[1] + 60) ** 2 : 0; // (relStats: what's made now; awnD2: the facade program's painted awnings only past the 3D ones' reach, buildings.js updateBuildingLights)
    this.furnMade = { box: 0, tank: 0 }; // (roof furniture instances made, tall and low, every low tile build: roofStats' counts)
    this.levelD = LEVEL_D[W.qName] ?? LEVEL_D.medium;
    const mo = { cellPx: { low: 128, medium: 192, ultra: 384 }[W.qName] ?? 256, interiors: W.qName !== 'low', glass: true, lean: W.qName === 'low' };
    // New mode (#642 P2): no three materials or meshes; the records the render core draws (cityDraw.js, drawn by
    // src/gfx/layers/buildings.js) and the facade atlas as data (its packed Low form, buildings.js packAtlas)
    this.core = CityScenery.bake ? null : new CoreCity(); /* (the bake's city, tools/bake, is still three meshes) */
    this.coreCut = !!this.core && FACADE_CUT.on; FACADE_CUT.lean = this.coreCut; /* (New mode's wall cut: cityBuild.js MeshW.cutWall, here and in the city worker, cwInit; lean: its far copies' writers, farRun) */
    if (this.core) { this.mat = this.fmat = null; this.atlas = buildingAtlas(mo.cellPx); if (!this.atlas.packTex) packAtlas(this.atlas); }
    else { this.mat = buildingMaterial(mo); this.fmat = furnMaterial(mo, TANK.steel); } // (fmat: the roof furniture's instances, FurnK)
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
    // the far skyline (skyline.js, #474): the far tall groups a mesh per block (blocks: by key; skyOf: each group's; skyDmg: the damage it has)
    this.skyOn = SKY.on && W.qName === 'low' && !CityScenery.bake && !this.core && !!W.renderer?.getContext; /* (Classic only, #642 city memory: in New mode each far group draws its own far level from its own mesh, a draw each, no copy of its vertices) */ this.sky = new Map(); this.skyOf = new Map(); this.skyDmg = -1; this.skyStats = { blocks: 0, jobs: 0, ms: 0, maxMs: 0, max: {} }; // (max: the longest step of each kind, ms)
    this.tallStats = { worker: 0, page: 0, ms: 0, maxMs: 0 }; this.tallTurn = true; // (the tall groups built after the start in the city worker: tallStep)
    if (!this.ov) this.density();
    this.buildTall();
    // the far city (farCity.js, #493): every building past the reach of these, from its bake, once fetched (in the page only;
    // a bake for another city.bin: none). tallFrom: each tall group's lowest height class it draws (update), what the far city leaves to it
    this.tallFrom = new Map(); this.far = null; this.farVer = 0; // (farVer: bumped when a low tile or a tall group's level changes)
    if (typeof window !== 'undefined' && !CityScenery.bake && W.loc?.id) loadFarCity(W.loc.id).then((d) => { if (d && d.hdr.city === H.tiles.reduce((n, t) => n + t[3] + t[4], 0)) this.far = new FarCity(this, d, W.qName); });
    this.msTall = performance.now() - t0; this.loadWork = { ...workSince(w0), irr: this.footStats.irr, n: this.footStats.n }; // (setback.js WORK at load: tools/test/setbacks.js)
    this.queue = []; this.lastPlan = null; this.shadows = W_SHADOW(W);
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
    const H = this.city.hdr, U = this.city.U, S = this.city.S, groups = new Map();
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
        let o = t.off;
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
    const H = this.city.hdr;
    {
      // The group's buildings, written into one vertex buffer (one writer: destruction.js finds a building's vertices
      // through it), with their far copies (made after load: farStep; mostly the same triangles, a few vertices of their
      // own in the room after the buildings'), are drawn three ways, each through an index buffer of its own over them:
      //  - near (all heights drawn): one mesh per TALL_CELL cell, each culled on its own by three's frustum test (in
      //    every pass: the shadow map's too), its buildings tallest first (any late indices last; the roof furniture is instances: FurnK, one InstancedMesh per kind per group);
      //  - a cell past FAR.d: its far copies, one mesh per cell (farCell), its back-facing sectors left out;
      //  - far (only the tall ones): the whole group, tallest first, so a draw range by height level is one draw call (its
      //    near buildings till their coarser far copies are written over its index).
      const [gi, gj] = k.split(',').map(Number), gcx = H.x0 + (gi + 0.5) * GROUP * H.tile, gcz = H.z0 + (gj + 0.5) * GROUP * H.tile;
      const M = this.cellWriter(gcx, gcz, 16384), { lv, cells, occ, fws, ckOf, pk, n } = this.tallRecords(M, recs); // (the buildings: cityBuild.js, as the city worker builds them)
      for (const ob of occ) { const t = ob.t; delete ob.t; (t.occ || (t.occ = [])).push(ob); if (this.core) { ob.ti = t.i; ob.tj = t.j; ob.ord = t.occ.length - 1; } } // (each tile its occluders; New mode: its tile and place in it, the order occlude() visits them in, for the core's: buildings.js)
      this.stats.tall += n;
      this.tallMesh(k, M, lv, cells, occ, fws, ckOf, pk);
    }
  }
  // a tall group's meshes, from its writer M and what tallRecords made with it (pk: its far pack, as farRec writes it or farDone packs it)
  tallMesh(...a) { const g = this.tallMeshGen(...a); while (!g.next().done); }
  // (a generator: a group back from the city worker is made a few ms a frame, tallStep; the biggest, all at once, ~100 ms at 4x throttle)
  *tallMeshGen(k, M, lv, cells, occ, fws, ckOf, pk) {
    if (this.core) { yield* this.tallMeshCore(k, M, lv, cells, occ, ckOf, pk, fws); return; }
    const H = this.city.hdr, [gi, gj] = k.split(',').map(Number), gcx = H.x0 + (gi + 0.5) * GROUP * H.tile, gcz = H.z0 + (gj + 0.5) * GROUP * H.tile;
    {
      if (!M.n) return;
      // room after the buildings' vertices for the far copies' own (made later: farStep), copies of the first vertex
      // till then (the bounds as they were; nothing draws them)
      const nearN = M.n, room = Math.ceil(nearN * FAR_ROOM) + 64;
      M.grow(nearN + room); for (let i = nearN; i < nearN + room; i++) M.pos.copyWithin(i * 3, 0, 3);
      M.n += room;
      const far = M.mesh(this.mat), G = far.geometry, I = G.index.array, P = G.attributes.position.array;
      if (this.skyOn) for (const a of Object.values(G.attributes)) a.onUpload(keepOnUpload); // (its far level copied from them once made: farFinish; freed then, farFree)
      yield;
      far.castShadow = W_SHADOW(this.w); far.receiveShadow = true;
      const g = { k, m: far, x: gcx, z: gcz, lv, all: M.ni, main: M.main, nearN, cells: [], furn: [] }, cellM = new Map();
      const rdOf = new Map(); for (const d of M.rd || []) { let a = rdOf.get(d.ck); if (!a) rdOf.set(d.ck, (a = [])); a.push(d); } M.rd = null; // (its buildings' relief by cell: relStream)
      for (const fw of fws.values()) this.furnMeshes(fw, g.furn, false, W_SHADOW(this.w));
      yield;
      // (far: only what is drawn far, the levels down to the lowest a far group draws; no roof furniture; its far copy
      // written over it later, farStep)
      G.setIndex(new THREE.BufferAttribute(I.slice(0, lv[LEVELS.length - 2]), 1)); G.index.onUpload(function () { this.array = new this.array.constructor(0); this.sent = true; });
      binBounds(far, P, G.index.array, G.index.count, 8); // (its bounds in columns, while its vertices are here: occlude())
      g.far = { M, I, pk: farDone(pk), room, used: 0, cells: [], jobs: 0 }; // (I: the whole index, till the far copies are made)
      this.farStats.kept += farBytes(g.far.pk); this.farStats.keptI += I.byteLength;
      yield; let tq = performance.now();
      for (const [ck, c] of cells) {
        let n = 0; for (let q = 0; q < c.length; q += 5) n += c[q + 1] - c[q] + c[q + 3] - c[q + 2];
        const J = new (I.constructor)(n), clv = [];
        let o = 0, cli = 0;
        for (let q = 0; q < c.length; q += 5) {
          while (cli < LEVELS.length - 1 && c[q + 4] < LEVELS[cli]) { clv.push(o); cli++; }
          J.set(I.subarray(c[q], c[q + 1]), o); o += c[q + 1] - c[q];
        }
        while (clv.length < LEVELS.length - 1) clv.push(o);
        const main = o;
        for (let q = 0; q < c.length; q += 5) { J.set(I.subarray(M.main + c[q + 2], M.main + c[q + 3]), o); o += c[q + 3] - c[q + 2]; }
        if (!n) continue;
        const cg = new THREE.BufferGeometry();
        for (const [k, at] of Object.entries(G.attributes)) cg.setAttribute(k, at); // (shared: uploaded once)
        cg.setIndex(new THREE.BufferAttribute(J, 1)); cg.index.onUpload(function () { this.array = new this.array.constructor(0); });
        // its bounds: its own vertices' (three's culling test; the shared buffer's would be the whole group's)
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (let q = 0; q < n; q++) { const v = J[q] * 3, x = P[v], y = P[v + 1], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
        cg.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)); cg.boundingSphere = cg.boundingBox.getBoundingSphere(new THREE.Sphere());
        const m = new THREE.Mesh(cg, this.mat); m.customDepthMaterial = far.customDepthMaterial; binBounds(m, P, J, n, 4);
        m.position.copy(far.position); m.scale.copy(far.scale); m.matrixAutoUpdate = false; m.updateMatrix();
        m.castShadow = far.castShadow; m.receiveShadow = true; m.visible = false;
        this.group.add(m);
        const [x, z] = this.cellCentre(ck, TALL_CELL), cell = { m, x, z, lv: clv, all: n, main, fm: null, rd: rdOf.get(ck) || null, rm: null, box: [far.position.x + x0 / PQ, y0 / PQ, far.position.z + z0 / PQ, far.position.x + x1 / PQ, y1 / PQ, far.position.z + z1 / PQ] };
        g.cells.push(cell); cellM.set(ck, m); g.far.cells[ckOf.get(ck)] = cell;
        if (performance.now() - tq > 4) { yield; tq = performance.now(); }
      }
      for (const ob of occ) ob.m = cellM.get(ob.ck); // (an occluder counts only while its cell mesh is drawn)
      this.group.add(far);
      this.stats.tris += M.ni / 3; this.farStats.nearVerts += nearN; this.farStats.room += room;
      this.tallGroups.push(g); this.farNew = true; this.relNew = true; // (its far jobs queued at the next farPlan, not after 100 m of camera movement)
    }
  }
  // New mode (#642 P2): a tall group as tallMeshGen makes it, as render core records (cityDraw.js): one core mesh of the
  // group's vertices (and the room for the group's own far copies) whose index list is the group mesh's (the levels down
  // to the lowest a far group draws, tallest first) followed by each cell's; the group and each cell a drawable over its
  // part of it. Each triangle's indices are stored once (#642 city memory): no far copies of a cell (a far cell draws its
  // own main range, farCellCore) and no far set's copy (the far cells' ranges, farSet), so the list is the group's levels
  // and the cells' lists only. The cells in a serpentine order of the grid (cellOrder), one run for the layer's facade
  // split (geo.runs), so neighbouring far cells are one range of each half.
  // Its vertices kept (as Classic's with the far skyline on) till its far copies are made and copied: farFree.
  *tallMeshCore(k, M, lv, cells, occ, ckOf, pk, fws) {
    if (!M.n) return;
    const pkD = farDone(pk), nearN = M.n, room = groupRoom(pkD); /* (the group's own far copies only: groupRoom) */
    if (nearN + room > 65535) { yield* this.tallChunksCore(k, M, lv, cells, occ, ckOf, pkD, fws); return; } /* (past 16-bit indices: in meshes of under 65,536 vertices each, tallChunksCore) */
    M.grow(nearN + room); for (let i = nearN; i < nearN + room; i++) M.pos.copyWithin(i * 3, 0, 3);
    M.n += room;
    const H = this.city.hdr, [gi, gj] = k.split(',').map(Number), gx = H.x0 + (gi + 0.5) * GROUP * H.tile, gz = H.z0 + (gj + 0.5) * GROUP * H.tile;
    const { a, I, cut } = M.coreArrays(), all = M.ni, main = M.main, P = a.position, lvN = lv[LEVELS.length - 2]; // (all, main: once the late indices are in, coreArrays)
    const rdOf = relByCell(M); /* (#642 Medium content: its buildings' relief by cell, as tallMesh keeps it: relStream) */
    yield;
    // the cells' index lists (tallMeshGen's, cell by cell), then the one list: the group's first
    const cl = []; let tot = lvN, tq = performance.now();
    for (const [ck, c0] of cellOrder(cells)) {
      let n = 0; for (let q = 0; q < c0.length; q += 5) n += c0[q + 1] - c0[q] + c0[q + 3] - c0[q + 2];
      if (!n) continue;
      const { c, piece } = piecesOrder(c0, I, main, P), J = new (I.constructor)(n), clv = []; let o = 0, cli = 0;
      for (let q = 0; q < c.length; q += 5) {
        while (cli < LEVELS.length - 1 && c[q + 4] < LEVELS[cli]) { clv.push(o); cli++; }
        J.set(I.subarray(c[q], c[q + 1]), o); o += c[q + 1] - c[q];
      }
      while (clv.length < LEVELS.length - 1) clv.push(o);
      const cm = o, nb = c.length / 5, po = new Uint32Array(nb * 4); /* (each building's main and late runs in the cell's list: the near split's parts, partsOf) */
      for (let q = 0, o2 = 0; q < c.length; q += 5) { po[(q / 5) * 4] = o2; po[(q / 5) * 4 + 1] = c[q + 1] - c[q]; o2 += c[q + 1] - c[q]; }
      for (let q = 0; q < c.length; q += 5) { po[(q / 5) * 4 + 2] = o; po[(q / 5) * 4 + 3] = c[q + 3] - c[q + 2]; J.set(I.subarray(main + c[q + 2], main + c[q + 3]), o); o += c[q + 3] - c[q + 2]; }
      cl.push({ ck, J, clv, main: cm, n, base: tot, po, piece, cc: c }); tot += n;
      if (performance.now() - tq > 4) { yield; tq = performance.now(); }
    }
    const fS = tot; for (const c of cl) { c.F = farList(M, c.cc, I.constructor, null); if (c.F) { c.fb = tot; tot += c.F.J.length; } } /* (#642 lod-far: the cells' far lists after their near ones) */
    const X = new (I.constructor)(tot); X.set(I.subarray(0, lvN), 0); for (const c of cl) { X.set(c.J, c.base); if (c.F) X.set(c.F.J, c.fb); }
    const fLv = M.flv && M.fidx && M.flv[LEVELS.length - 2] <= lvN; if (fLv) { X.set(M.fidx.subarray(0, M.flv[LEVELS.length - 2]), 0); lv = M.flv.slice(); } /* (#642 lod-far: a far group's own levels from the far stream, in the near list's room (the far copies are still written over it, farFinish): its walls as their quads, facade_lean_fu) */
    const mx = cityMatrix(M.cx, M.cz, 1 / PQ), geo = this.core.geo(M.n, a, X, mx, posBox(P, M.n), true);
    geo.attributes.dmg.cut = cut; geo.attributes.dmg.keep = true; M.geo = geo; // (destruction.js and the far copies, farFinish: the group's vertices through the writer)
    geo.runs = fS < tot ? [lvN, fS] : [lvN]; geo.unsplit = lvN; if (fS < tot) geo.farRun = fS; /* (#642 lod-far: the far lists a run of their own) (where the cells' part of the list starts: the layer reorders it, plain facades first, each kind in its order (src/gfx/layers/buildings.js FACADE), one part, so a run of neighbouring cells is one range of each kind, farSet. The group's levels before it are not reordered (unsplit): the group draws them whole, one draw, with facade_lean, which takes a composed code too, #642 city memory) */
    geo.attributes.dmg.rank = stackRanks(cells, I, main, P, M.n, M); // (which of two coplanar walls wins: stackRanks)
    const far = this.core.draw(geo, 0, lvN, boxToWorld(boxOf(P, X, 0, lvN), mx)); far.kind = 'group'; far.farList = fLv;
    binBounds(far, P, X, lvN, 8); // (its bounds in columns: occlude())
    const g = { k, m: far, x: gx, z: gz, lv, all, main, nearN, cells: [], furn: [], lvN, cb: fS < tot ? fS : lvN, cn: fS < tot ? tot - fS : tot - lvN, cbN: lvN, cnN: fS - lvN, cbF: fS, cnF: tot - fS }; /* (#642 lod-far: a far set over the far lists only, the run they make: buildings.js mapRange) */
    if (M.farQuads) { this.farStats.farQuads = (this.farStats.farQuads || 0) + M.farQuads; this.farStats.farVerts = (this.farStats.farVerts || 0) + M.farVerts; } if (fS < tot) this.farStats.farIdx = (this.farStats.farIdx || 0) + tot - fS; /* (#642 lod-far: memory) */
    g.far = { M, I, pk: pkD, room, used: 0, cells: [], jobs: 0, base: nearN };
    this.farStats.kept += farBytes(g.far.pk); this.farStats.keptI += I.byteLength;
    yield; tq = performance.now();
    const cellM = new Map();
    for (const c of cl) {
      const b = boxOf(P, c.J, 0, c.n), m = this.core.draw(geo, c.base, c.n, boxToWorld(b, mx)); m.kind = 'cell'; binBounds(m, P, c.J, c.n, 4);
      m.parts = partsOf(P, c.J, c.po, mx, c.piece);
      const [x, z] = this.cellCentre(c.ck, TALL_CELL), cell = { m, x, z, lv: c.clv, all: c.n, main: c.main, fm: null, rd: rdOf.get(c.ck) || null, rm: null, box: m.box, base: c.base };
      if (c.F) { cell.fb = c.fb; cell.fn = c.F.J.length; cell.fparts = partsOf(P, c.F.J, c.F.po, mx, c.piece); } /* (#642 lod-far: its far list) */
      cell.fm = this.farCellCore(g, cell); g.cells.push(cell); cellM.set(c.ck, m); g.far.cells[ckOf.get(c.ck)] = cell;
      if (performance.now() - tq > 4) { yield; tq = performance.now(); }
    }
    for (const ob of occ) ob.m = cellM.get(ob.ck); // (an occluder counts only while its cell mesh is drawn)
    for (const ob of occ) if (ob.m) (ob.m.occs ||= []).push(ob); /* (each record its occluders: the core's occlusion, buildings.js) */
    for (const c of cl) this.core.occAgain.push(cellM.get(c.ck)); /* (a cell made by the layer before its occluders were here: sent again) */
    for (const fw of fws?.values() || []) this.furnMeshes(fw, g.furn, false, false); // (its roof furniture's instances, CoreInst)
    this.stats.tris += all / 3; this.farStats.nearVerts += nearN; this.farStats.room += room;
    this.tallGroups.push(g); this.farNew = true; M.fidx = M.fr = M.flv = M.cutR = M.fq = null; /* (#642 lod-far: the far stream, in the mesh now) */
  }
  /* (#642 city memory) a tall group past 16-bit indices (its vertices and its far copies' room over 65,535) as several groups of
     the same key and centre (chunks), each its own core mesh of under 65,536 vertices with 16-bit indices: its cells (whole,
     in tallMeshCore's serpentine order, as many as fit with their buildings' far copies' room), its buildings' vertices (each
     building's run whole: copied out of the writer's, map: each near vertex's in its chunk), its own levels list (its cells'
     buildings that a far group draws, the group's order) and its own far copies (farPlan: the group's job for its cells only;
     made over the whole group's index and pack, base the whole group's near count, and mapped into the chunk's vertices,
     farFinish). A cell over 65,535 vertices alone is a chunk of its own with 32-bit indices. The levels, far sets and the
     skyline's part are each chunk's as a group's (realCity.js levels, levelsCore, gfx/core/citylod.inl: the same centre, so the
     same distances); the roof furniture the first chunk's. Damage (destruction.js) reaches a building's vertices through the
     writer M as before: its geo a DmgSplit over the chunks */
  *tallChunksCore(k, M, lv, cells, occ, ckOf, pkD, fws) {
    const nearN = M.n, H = this.city.hdr, [gi, gj] = k.split(',').map(Number), gx = H.x0 + (gi + 0.5) * GROUP * H.tile, gz = H.z0 + (gj + 0.5) * GROUP * H.tile;
    const { a, I, cut } = M.coreArrays(), all = M.ni, main = M.main, P = a.position, lvN = lv[LEVELS.length - 2];
    const rank = stackRanks(cells, I, main, P, nearN, M), rdOf = relByCell(M); /* (#642 Medium content: relStream) */
    yield;
    /* each building's vertex run (its index runs' lowest to highest vertex) and the cells in order with their vertex counts */
    const order = cellOrder(cells), info = order.map(([ck, c0]) => {
      const bv = []; let nv = 0;
      for (let q = 0; q < c0.length; q += 5) { let v0 = Infinity, v1 = -1; for (const [s0, e0] of [[c0[q], c0[q + 1]], [main + c0[q + 2], main + c0[q + 3]]]) for (let i = s0; i < e0; i++) { const v = I[i]; if (v < v0) v0 = v; if (v > v1) v1 = v; }
        const fr = M.fr?.get(c0[q] + ',' + c0[q + 2]); if (fr) for (let i = fr[0]; i < fr[1]; i++) { const v = M.fidx[i]; if (v < v0) v0 = v; if (v > v1) v1 = v; } /* (#642 lod-far: its far quads in its run) */
        bv.push(v1 >= 0 ? v0 : 0, v1 + 1); if (v1 >= 0) nv += v1 + 1 - v0; }
      return { ck, c0, bv, nv, ci: ckOf.get(ck) };
    });
    const roomOf = (ci) => groupRoom(pkD, ci), chunks = []; let cur = null;
    for (const c of info) { const r = roomOf(new Set([c.ci])); if (!cur || cur.nv + c.nv + cur.room + r > 65535) chunks.push((cur = { cells: [], nv: 0, room: 0 })); cur.cells.push(c); cur.nv += c.nv; cur.room = roomOf(new Set(cur.cells.map((x) => x.ci))); }
    const map = new Int32Array(nearN).fill(-1), mx = cityMatrix(M.cx, M.cz, 1 / PQ), parts = [], cellM = new Map(); let tq = performance.now(), first = true;
    for (const ch of chunks) {
      const runs = []; for (const c of ch.cells) for (let b = 0; b < c.bv.length; b += 2) if (c.bv[b + 1] > c.bv[b]) runs.push([c.bv[b], c.bv[b + 1]]);
      runs.sort((x, y) => x[0] - y[0]);
      const nN = runs.reduce((t, r) => t + r[1] - r[0], 0), n = nN + ch.room, A = { position: new Int16Array(n * 3), normal: new Int8Array(n * 3), uv: new Uint16Array(n * 2), color: new Uint8Array(n * 3), atl: new Uint8Array(n * 4), dmg: new Uint8Array(n) };
      if (a.sh) A.sh = new Uint8Array(n).fill(255);
      const rk = rank ? new Uint8Array(n) : null; let o = 0;
      for (const [v0, v1] of runs) {
        for (const [key, w] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['atl', 4], ['dmg', 1]]) A[key].set(a[key].subarray(v0 * w, v1 * w), o * w);
        if (A.sh) A.sh.set(a.sh.subarray(v0, v1), o); if (rk) rk.set(rank.subarray(v0, v1), o);
        for (let v = v0; v < v1; v++) map[v] = o + v - v0;
        parts.push({ s0: v0, n: v1 - v0, d0: o, ch }); o += v1 - v0;
      }
      for (let i = nN; i < n; i++) A.position.copyWithin(i * 3, 0, 3); /* (the room: copies of its first vertex till its far copies are written, the bounds as they were) */
      const T = n > 65535 ? Uint32Array : Uint16Array, Pc = A.position;
      /* its levels list: its buildings that a far group draws, in the group's order; its levels' starts */
      const gb = []; for (const c of ch.cells) for (let q = 0; q < c.c0.length; q += 5) if (c.c0[q] < lvN) gb.push(q, c);
      const gq = []; for (let i = 0; i < gb.length; i += 2) gq.push([gb[i + 1].c0[gb[i]], gb[i + 1].c0[gb[i] + 1], gb[i + 1].c0[gb[i] + 4], gb[i + 1].c0[gb[i] + 2]]); gq.sort((x, y) => x[0] - y[0]);
      const clvG = []; let li = 0, gn = 0; for (const [s0, e0, top] of gq) { while (li < LEVELS.length - 1 && top < LEVELS[li]) { clvG.push(gn); li++; } gn += e0 - s0; }
      while (clvG.length < LEVELS.length - 1) clvG.push(gn);
      const glN = clvG[LEVELS.length - 2], cl = []; let tot = glN;
      for (const c of ch.cells) {
        const c0 = c.c0; let nI = 0; for (let q = 0; q < c0.length; q += 5) nI += c0[q + 1] - c0[q] + c0[q + 3] - c0[q + 2];
        if (!nI) continue;
        const { c: cc, piece } = piecesOrder(c0, I, main, P), J = new T(nI), clv = []; let oo = 0, cli = 0;
        for (let q = 0; q < cc.length; q += 5) { while (cli < LEVELS.length - 1 && cc[q + 4] < LEVELS[cli]) { clv.push(oo); cli++; } for (let i = cc[q]; i < cc[q + 1]; i++) J[oo++] = map[I[i]]; }
        while (clv.length < LEVELS.length - 1) clv.push(oo);
        const cm = oo, nb = cc.length / 5, po = new Uint32Array(nb * 4);
        for (let q = 0, o2 = 0; q < cc.length; q += 5) { po[(q / 5) * 4] = o2; po[(q / 5) * 4 + 1] = cc[q + 1] - cc[q]; o2 += cc[q + 1] - cc[q]; }
        for (let q = 0; q < cc.length; q += 5) { po[(q / 5) * 4 + 2] = oo; po[(q / 5) * 4 + 3] = cc[q + 3] - cc[q + 2]; for (let i = main + cc[q + 2]; i < main + cc[q + 3]; i++) J[oo++] = map[I[i]]; }
        cl.push({ ck: c.ck, J, clv, main: cm, n: nI, base: tot, po, piece, cc }); tot += nI;
      }
      const fS = tot; for (const c of cl) { c.F = farList(M, c.cc, T, map); if (c.F) { c.fb = tot; tot += c.F.J.length; } } /* (#642 lod-far: the cells' far lists after their near ones) */
      if (M.farQuads && first) { this.farStats.farQuads = (this.farStats.farQuads || 0) + M.farQuads; this.farStats.farVerts = (this.farStats.farVerts || 0) + M.farVerts; } if (fS < tot) this.farStats.farIdx = (this.farStats.farIdx || 0) + tot - fS;
      const X = new T(tot); let clvGF = null;
      if (M.fr) { /* (#642 lod-far: the chunk's own levels from the far stream, in the near list's room: realCity.js tallMeshCore) */
        clvGF = []; let w = 0, li2 = 0; for (const [s0, , top, la] of gq) { while (li2 < LEVELS.length - 1 && top < LEVELS[li2]) { clvGF.push(w); li2++; } const r = M.fr.get(s0 + ',' + la); if (r) for (let i = r[0]; i < r[1]; i++) X[w++] = map[M.fidx[i]]; }
        while (clvGF.length < LEVELS.length - 1) clvGF.push(w);
      } else { let w = 0; for (const [s0, e0] of gq) for (let i = s0; i < e0; i++) X[w++] = map[I[i]]; }
      for (const c of cl) { X.set(c.J, c.base); if (c.F) X.set(c.F.J, c.fb); }
      const geo = this.core.geo(n, A, X, mx, posBox(Pc, n), true), W = { geo, cx: M.cx, cz: M.cz };
      geo.attributes.dmg.cut = cut; geo.attributes.dmg.keep = true; geo.runs = fS < tot ? [glN, fS] : [glN]; geo.unsplit = glN; if (fS < tot) geo.farRun = fS; geo.attributes.dmg.rank = rk; ch.geo = geo;
      const far = this.core.draw(geo, 0, glN, boxToWorld(boxOf(Pc, X, 0, glN), mx)); far.kind = 'group'; far.farList = !!clvGF;
      binBounds(far, Pc, X, glN, 8);
      const g = { k, m: far, x: gx, z: gz, lv: clvGF || clvG, all: fS - glN, main: fS - glN, nearN: nN, cells: [], furn: [], lvN: glN, cb: fS < tot ? fS : glN, cn: fS < tot ? tot - fS : tot - glN, cbN: glN, cnN: fS - glN, cbF: fS, cnF: tot - fS, chunk: true };
      g.far = { M: W, I, pk: pkD, room: ch.room, used: 0, cells: [], jobs: 0, base: nearN, map, cellSet: new Set(ch.cells.map((x) => x.ci)) };
      if (first) { this.farStats.kept += farBytes(pkD); this.farStats.keptI += I.byteLength; }
      for (const c of cl) {
        const b = boxOf(Pc, c.J, 0, c.n), m = this.core.draw(geo, c.base, c.n, boxToWorld(b, mx)); m.kind = 'cell'; binBounds(m, Pc, c.J, c.n, 4);
        m.parts = partsOf(Pc, c.J, c.po, mx, c.piece);
        const [x, z] = this.cellCentre(c.ck, TALL_CELL), cell = { m, x, z, lv: c.clv, all: c.n, main: c.main, fm: null, rd: rdOf.get(c.ck) || null, rm: null, box: m.box, base: c.base };
        if (c.F) { cell.fb = c.fb; cell.fn = c.F.J.length; cell.fparts = partsOf(Pc, c.F.J, c.F.po, mx, c.piece); } /* (#642 lod-far: its far list) */
        cell.fm = this.farCellCore(g, cell); g.cells.push(cell); cellM.set(c.ck, m); g.far.cells[ckOf.get(c.ck)] = cell;
      }
      if (first) for (const fw of fws?.values() || []) this.furnMeshes(fw, g.furn, false, false);
      this.stats.tris += (fS - glN) / 3; this.farStats.nearVerts += nN; this.farStats.room += ch.room; this.farStats.chunks = (this.farStats.chunks || 0) + 1;
      this.tallGroups.push(g); first = false;
      if (performance.now() - tq > 4) { yield; tq = performance.now(); }
    }
    M.geo = new DmgSplit(nearN, parts); M.fidx = M.fr = M.flv = M.cutR = M.fq = null; /* (#642 lod-far: the far stream, in the meshes now) */ /* (destruction.js: the near vertices' damage bytes through it into each chunk's) */
    for (const ob of occ) ob.m = cellM.get(ob.ck);
    for (const ob of occ) if (ob.m) (ob.m.occs ||= []).push(ob);
    for (const m of cellM.values()) this.core.occAgain.push(m);
    this.farNew = true;
  }

  // A cell's far mesh (c: the cell), over its group's vertices (G: the group mesh's geometry), from its far copies'
  // triangles sorted into sectors (K, off, oE: cityBuild.js farOut), so the sectors facing the camera (a run round the
  // compass) and the rest are one draw range (farRange: a run that goes round past S15 into the second copy ends by
  // S13, as at least one sector is left out then). Its bounds the near mesh's (the copies stand within the buildings'
  // footprints).
  farCell(K, off, oE, G, c, gm) {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(G.attributes)) g.setAttribute(k, a); // (shared: uploaded once)
    g.setIndex(new THREE.BufferAttribute(K, 1)); g.index.onUpload(function () { this.array = new this.array.constructor(0); this.sent = true; });
    const ng = c.m.geometry; g.boundingBox = ng.boundingBox.clone(); g.boundingSphere = ng.boundingSphere.clone();
    g.setDrawRange(0, oE);
    const m = new THREE.Mesh(g, this.mat); m.customDepthMaterial = gm.customDepthMaterial; m.userData.occL = c.m.userData.occL;
    m.position.copy(gm.position); m.scale.copy(gm.scale); m.matrixAutoUpdate = false; m.updateMatrix();
    m.castShadow = c.m.castShadow; m.receiveShadow = true; m.visible = false;
    this.group.add(m);
    const B = c.box; m.userData.far = { off: off.subarray(0, SECT + 1), oE, cx: (B[0] + B[3]) / 2, cz: (B[2] + B[5]) / 2, r: Math.hypot(B[3] - B[0], B[5] - B[2]) / 2 }; // (its middle and its reach round it, level: farRange)
    return m;
  }
  // New mode (#642 P2b; #642 city memory): a cell's far mesh as a drawable over its group's core mesh: the cell's own main
  // range (no far copies of its own: its triangles are stored once; the far copies' simplified walls saved a few
  // triangles and their sectors' ranges vertices only, the back faces are culled anyway), made with the cell. farCell's
  // fields with every sector at 0 (farRange and gfx/core/citylod.inl lodFarRange: its range is always all of it), so the
  // levels decide as before: a far cell alone draws this, two or more the group's far set (farSet)
  farCellCore(g, c) {
    const m = this.core.draw(g.m.geo, farB(c), farN(c), c.box); m.kind = 'far'; m.setDrawRange(0, farN(c)); m.farList = c.fb != null && FAR_WALLS.draw; /* (#642 lod-far: its composed half facade_lean_fu, buildings.js) */
    m.parts = farP(c); /* (#642 cull2: its near record's pieces, drawn by the core as cull pieces: src/gfx/layers/buildings.js partsSend) (#642 lod-far: its far list's, FAR_WALLS) */
    if (c.m.userData.occB) m.userData.occB = c.m.userData.occB; else m.userData.occL = c.m.userData.occL; // (its near mesh's boxes, the same matrix; occlusion.js worldBounds turns occL into occB once: a record has no geometry box to fall back on)
    const B = c.box; m.userData.far = { off: new Int32Array(SECT + 1), oE: farN(c), cx: (B[0] + B[3]) / 2, cz: (B[2] + B[5]) / 2, r: Math.hypot(B[3] - B[0], B[5] - B[2]) / 2 };
    return m;
  }
  // The far cells of a group in one mesh (#474: a far cell is a few hundred triangles and its draw is the cost on a
  // tablet, ~40 of them a frame over Manhattan): their far copies' indices end to end over the group's vertices, all
  // their sectors (no farRange: the back faces are culled anyway); made again when the group's far cells change (fs:
  // them, key: which), its old index's buffer freed (not the shared vertices').
  farSet(g, fs, key) {
    if (this.core) { /* (New mode, #642 city memory: no copy. The far cells' main ranges in the cells' list, neighbours in it joined (farRuns), drawn by the core as the record's parts: src/gfx/layers/buildings.js partsSend) */
      const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const c of fs) for (let a = 0; a < 3; a++) { bb[a] = Math.min(bb[a], c.box[a]); bb[a + 3] = Math.max(bb[a + 3], c.box[a + 3]); }
      const m = (g.fa ||= this.core.draw(g.m.geo, g.cb, g.cn, bb)); m.kind = 'fa'; m.box = bb; m.farList = FAR_WALLS.draw && [...fs].some((c) => c.fb != null); m.fruns = farRuns(fs); m.fcells = [...fs]; m.faKey = key; m.parts ||= { fa: true }; m.setDrawRange(0, g.cn); this.core.dirty.add(m); m.userData.occB = farSetBounds(fs); delete m.userData.occL; this.core.occAgain.push(m); g.faKey = key; /* (dirty: its box and runs change with the same range) */
      return;
    }
    const n = fs.reduce((s, c) => s + c.fk.length, 0), K = new (fs.some((c) => c.fk.BYTES_PER_ELEMENT === 4) ? Uint32Array : fs[0].fk.constructor)(n);
    let o = 0; for (const c of fs) { K.set(c.fk, o); o += c.fk.length; }
    const G = fs[0].fm.geometry, ga = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(G.attributes)) ga.setAttribute(k, a); // (shared: uploaded once)
    ga.setIndex(new THREE.BufferAttribute(K, 1)); ga.index.onUpload(function () { this.array = new this.array.constructor(0); });
    const bb = new THREE.Box3(); for (const c of fs) bb.union(c.m.geometry.boundingBox);
    ga.boundingBox = bb; ga.boundingSphere = bb.getBoundingSphere(new THREE.Sphere());
    let m = g.fa;
    if (m) { const old = m.geometry; old.attributes = {}; old.dispose(); m.geometry = ga; } // (attributes emptied first: dispose frees only its index)
    else {
      const gm = g.m; m = g.fa = new THREE.Mesh(ga, this.mat); m.customDepthMaterial = gm.customDepthMaterial;
      m.position.copy(gm.position); m.scale.copy(gm.scale); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true; this.group.add(m);
    }
    m.userData.occB = farSetBounds(fs); delete m.userData.occL; g.faKey = key; /* (its bounds in the world: its cells', farSetBounds) */
  }
  // a cell's far mesh's draw range (farCell) for the camera at c: the sectors that face wholly away from it from
  // anywhere in the cell left out (all: everything, for the shadow maps, which draw the faces turned from the sun). New
  // mode's (farCellCore, gfx/core/citylod.inl lodFarRange the same) has no second run: a range round past S15 is all of
  // it, any other runs on to the end (a few culled sectors drawn too)
  farRange(m, c, all) {
    const F = m.userData.far, o = F.off, oE = F.oE, K = SECT, g = m.isCoreDraw ? m : m.geometry, dx = c.x - F.cx, dz = c.z - F.cz, D = Math.hypot(dx, dz);
    if (all || D <= F.r * 1.01) { g.setDrawRange(0, oE); return; }
    // sector j faces away from every point of the cell if each normal in it is more than 90 degrees + asin(r / D) from
    // the way to the camera
    const th = Math.atan2(dz, dx), lim = Math.PI / 2 + Math.asin(F.r / D), sw = (2 * Math.PI) / K;
    let cull = 0;
    for (let j = 0; j < K; j++) { let d = Math.abs(((th - (j + 0.5) * sw) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) - sw / 2; if (d > lim) cull |= 1 << j; }
    if (!cull) { g.setDrawRange(0, oE); return; }
    let a = 0; while (!((cull >> ((a + K - 1) % K)) & 1) || (cull >> a) & 1) a++; // (the first sector drawn after a culled one)
    let w = 0; while (w < K && !((cull >> ((a + w) % K)) & 1)) w++;
    let s, e;
    if (m.isCoreDraw) { if (a + w > K) { s = 0; e = oE; } else { s = o[a]; e = oE; } g.setDrawRange(s, e - s); return; }
    if (a + w > K) { s = o[a]; e = oE + o[a + w - K]; } // (round past the last sector: through the rest into the second run)
    else if (a + w > K - 2 || o[K] - o[a + w] <= o[a]) { s = o[a]; e = oE; } // (on to the rest, a few culled sectors drawn too)
    else { s = o[K]; e = oE + o[a + w]; }
    g.setDrawRange(s, e - s);
  }
  // a record's footprint as building() makes it, outside a build (tools/test/setbacks.js): a tall one's from the baked
  // setbacks' tape (ord: its place in city.bin's order), and its tile t's building lines (TileLines; the test brings them
  // in first). Without the overlay: footprint() as it is.
  footprintAsBuilt(R, tall, t, ord) {
    if (!this.ov) return this.footprint(R, tall);
    const tp = this.tp, cl = this.curLines;
    this.tp = tall && this.ov.tapes[ord] ? { ...this.ov.tapes[ord], at: {} } : null; this.curLines = this.lines?.get(t) || null;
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
        const js = []; if (!this.core) { const per = gf.cells.map(() => []); for (let r = 0; r < gf.pk.n; r++) per[gf.pk.prm[r * FAR_NP + 1]].push(r); per.forEach((recs, ci) => { if (recs.length && gf.cells[ci]) js.push({ g, ci, recs, k: 0 }); }); } /* (New mode: the group's far copies only, farCellCore) */
        const recs = []; for (let r = 0; r < gf.pk.n && gf.pk.prm[r * FAR_NP] >= LEVELS[LEVELS.length - 2]; r++) if (!gf.cellSet || gf.cellSet.has(gf.pk.prm[r * FAR_NP + 1])) recs.push(r); /* (a chunk: its cells' buildings, tallChunksCore) */
        if (recs.length) js.push({ g, ci: -1, recs, k: 0 }); else g.sky = null; // (sky null: nothing drawn far)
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
    const cur = this.farQ[0]?.F ? this.farQ.shift() : null; // (one under way stays first)
    this.farQ.sort((a, b) => a.key - b.key); if (cur) this.farQ.unshift(cur);
  }
  // (in the city worker, a batch at a time, while it has no low tile: farSend; page: on the page)
  farStep(budget, page = false) {
    const Q = this.farQ; if (!Q?.length) return;
    if (!page && this.cw()) {
      const busy = !!(this.tallJob || this.tallQ?.length || this.queue.length); // (tall groups or low tiles waiting)
      if (!this.farBusy && (this.cwL.inline ? !this.tallJob && !this.tallQ?.length : !this.skyWant && (!busy || Q[0].key < 1e6))) this.farSend(busy && !this.cwL.inline); return; } // (in play between the tall groups and low tiles (cwYield); in place (the test stepper) once the tall groups waiting are built, as before)
    this.farCancel(); this.farDrain(Infinity);
    const t0 = performance.now(), more = slice(budget, Math.ceil(budget * 16)), FS = this.farStats; let n = 0;
    while (Q.length) {
      const j = Q[0], gf = j.g.far, k0 = j.k; j.cx ??= gf.M.cx; j.cz ??= gf.M.cz;
      FS.over += farRun(gf.pk, gf.I, 0, j.size, j, more); n += j.k - k0; // (in the job's own slot of the room: farSlots)
      if (j.k < j.recs.length) break;
      Q.shift(); this.farFinish(j);
    }
    this.farMs(performance.now() - t0, n);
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
    const t0 = performance.now(), Q = this.farQ, jobs = [], groups = new Map(); let nb = 0, bytes = 0;
    while (Q.length && nb < (now ? FAR_NOW : FAR_BATCH)) {
      const j = Q[0], g = j.g, gf = g.far; if (now && !(j.key < 1e6)) break;
      let e = groups.get(g);
      if (!e) {
        const sent = gf.inW === L, b = sent ? 0 : farBytes(gf.pk) + gf.I.byteLength;
        if (jobs.length && bytes + b > FAR_SEND) break;
        bytes += b; g.fid ??= ++this.cwGid;
        e = { gid: g.fid, data: sent ? null : { prm: gf.pk.prm, rings: gf.pk.rings, pts: gf.pk.pts, str: gf.pk.str, edges: gf.pk.edges, n: gf.pk.n, I: gf.I }, base: gf.base ?? g.nearN, drop: false };
        groups.set(g, e); gf.inW = L;
      }
      Q.shift(); if (j.F) { j.k = 0; j.F = null; } // (begun on the page: made again in the worker)
      gf.left ??= gf.jobs; e.drop = !--gf.left;
      jobs.push(j); nb += j.recs.length;
    }
    const fac = facadeTable().slice(L.st.fac); L.st.fac += fac.length;
    const id = ++this.cwId; this.farBusy = { id, L, jobs, groups: [...groups.keys()], reply: null };
    L.postMessage({ type: 'far', id, fac, groups: [...groups.values()], jobs: jobs.map((j) => ({ gid: j.g.fid, ci: j.ci, recs: j.recs, cx: j.g.far.M.cx, cz: j.g.far.M.cz, off: j.off, size: j.size })) });
    this.farMs(performance.now() - t0, 0);
  }
  // a batch back from the worker: its jobs to be finished (farDrain)
  farArrive() {
    const b = this.farBusy, r = b?.reply; if (!r) return;
    this.farBusy = null; this.cwL?.release(b.L); this.tallKick(); // (the lane free: the next tall group's, not next frame's)
    if (r.err) { console.warn('[city worker]', r.err); this.farBack(b); this.cwStop(true); return; }
    const FS = this.farStats;
    r.outs.forEach((o, i) => { const j = b.jobs[i], gf = j.g.far; j.out = o; j.F = o.F; j.runs = o.runs; j.k = j.recs.length; gf.pend = (gf.pend || 0) + o.F.n; FS.over += o.over; FS.built += j.recs.length; (this.farDone ??= []).push(j); });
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
    for (const j of b.jobs) { j.k = 0; j.F = null; j.g.far.left++; }
    this.farQ.unshift(...b.jobs);
  }
  // a job's copies done: its own vertices into the group's room (damage already done to them written in, their run
  // added to the building's: destruction.js), its mesh
  farFinish(j) {
    const g = j.g, gf = g.far, F = j.F, G = gf.M.geo, base = g.nearN, b0 = base + j.off, v0 = (gf.base ?? base) + j.off, FS = this.farStats, at = G.attributes; // (its own slot of the room: farSlots) (v0: where farOut puts them, the whole group's near count on for a chunk's, tallChunksCore)
    if (j.out) gf.pend -= F.n;
    const o = j.out || farOut(j, gf.I, v0);
    if (o.b0 !== v0) { console.warn('[city worker] far copies out of order: made again'); j.out = j.F = null; j.k = 0; gf.left++; gf.inW = null; this.farQ.unshift(j); return; } // (never yet: a batch's are finished in order)
    if (F.n) {
      farPut(at.position, F.pos, b0, F.n); farPut(at.normal, F.nor, b0, F.n); farPut(at.uv, F.uv, b0, F.n); farPut(at.color, F.col, b0, F.n); farPut(at.atl, F.atl, b0, F.n);
      const dm = new Uint8Array(F.n), ds = this.w.destruct?.states;
      for (let q = 0; q < j.runs.length; q += 3) { const t = gf.pk.t[j.runs[q]]; if (!t) continue; const e = [gf.M, b0 + j.runs[q + 1], j.runs[q + 2]]; t.rng.push(e); const f = ds?.get(t.dk)?.flag; if (f) dm.fill(f, j.runs[q + 1], j.runs[q + 1] + j.runs[q + 2]); }
      farPut(at.dmg, dm, b0, F.n);
      gf.used += F.n; FS.verts += F.n;
    }
    FS.hash = (FS.hash + o.h) >>> 0; // (order-free: a sum)
    if (j.ci >= 0) { const c = gf.cells[j.ci]; c.fm = this.farCell(o.K, o.off, o.oE, G, c, g.m); FS.tris += o.nL / 3; this.visAt = null; this.lodQ?.add(g); // (visAt: its detail worked out next frame, update) (lodQ: the core's levels told, levelsCore) (Classic only: New mode makes no cell jobs, farPlan)
      c.fk = o.K.subarray(0, o.oE); } /* (kept: the group's far mesh is made from it, farSet) */
    else { // (the group mesh's index, written over: never longer than the near one it replaces, level for level)
      if (gf.map) { const J = o.J, mp = gf.map, vb = gf.base; for (let q = 0; q < o.nL; q++) { const v = J[q]; J[q] = v < vb ? mp[v] : v - vb + base; } } /* (a chunk's: into its own vertices, tallChunksCore) */
      const ix = g.m.isCoreDraw ? g.m.geo.index : g.m.geometry.index; // (New mode: the group's list is the first lvN of its geo's)
      if (o.nL <= (g.m.isCoreDraw ? g.lvN : ix.count)) { if (g.m.isCoreDraw) ix.put(0, o.J.subarray(0, o.nL)); else farPut(ix, o.J, 0, o.nL); g.lvF = o.lv; this.lodQ?.add(g); FS.groupTris += o.nL / 3; FS.groupNear += g.lv[LEVELS.length - 2] / 3; }
      if (this.skyOn && G.attributes.position.array.length) { const f = g.lvF === o.lv, J = f ? o.J : gf.I; g.skyGen = skyCompact(G.attributes, J, f ? o.nL : g.lv[LEVELS.length - 2], f ? o.lv : g.lv); (this.skyCQ ||= []).push(g); } // (made a few ms a frame: skyStep) // (what its group mesh draws, a copy of its own: skyline.js)
    }
    j.F = j.L = j.S = j.out = j.runs = null;
    if (!--gf.jobs) this.farFree(g);
  }
  farFree(g) {
    g.far.I = null; g.far.pk = null; // (what they were made from: dropped)
    if (this.core) { if (this.skyOn && g.sky === undefined && !g.skyGen) g.sky = null; (this.coreFreeQ ||= []).push(g); return; } // (New mode: no copy, nothing drawn far, as below; its geo's kept vertices dropped once its far skyline copy is made and its ranges sent: update, the layer; its dmg bytes kept, skyDmgOf)
    if (this.skyOn) { if (g.sky === undefined && !g.skyGen) g.sky = null; for (const [k, a] of Object.entries(g.m.geometry.attributes)) if (k !== 'dmg') { if (a.sent) (this.skyFreeQ ||= []).push([g, a]); else a.onUpload(freeSent); } } // (the vertices kept for its far copies, freed once their last changes are uploaded: skyFrees; the dmg bytes kept: skyDmgSync)
  }
  // ---- the far skyline (skyline.js): each block's mesh made in the city worker from its groups' far copies (skySend,
  // skyArrive), once every group of the block has its copy (or none: nothing drawn far); what it draws, each group's
  // level, its index (skyUpdate, after the groups' levels: update). A group the block's mesh doesn't draw at its level
  // draws its own mesh, as before.
  skyUpdate() {
    if (!SKY.on) { for (const B of this.sky.values()) if (B.mesh) B.mesh.visible = false; return; } // (switched off since: each group its own mesh again, as update left them; gpu_bench, the probes' A/B)
    const H = this.city.hdr, S = SKY.B, gs = GROUP * H.tile;
    for (const g of this.tallGroups) if (!this.skyOf.has(g)) {
      const [gi, gj] = g.k.split(',').map(Number), bi = Math.floor(gi / S), bj = Math.floor(gj / S), key = bi + ',' + bj;
      let B = this.sky.get(key); if (!B) this.sky.set(key, (B = { key, x: H.x0 + (bi + 0.5) * S * gs, z: H.z0 + (bj + 0.5) * S * gs, gs: [], mesh: null, has: [], at: null, vb: null, idx: null, built: '', job: null, sig: '', drawn: new Map() }));
      B.gs.push(g); this.skyOf.set(g, B);
    }
    const ds = this.w.destruct?.states?.size ?? 0, dmgNew = ds !== this.skyDmg; this.skyDmg = ds;
    this.skySchedule(performance.now());
    for (const B of this.sky.values()) {
      if (!B.mesh) continue;
      if (dmgNew) this.skyDmgSync(B);
      let sig = '', tot = 0; for (let i = 0; i < B.has.length; i++) { const n = B.has[i].skyN | 0; if (n > 0) { sig += i + ':' + n + ';'; tot += n; } }
      if (sig !== B.sig) {
        const t0 = performance.now(), I = new Uint32Array(tot); let o = 0; B.drawn.clear();
        for (let i = 0; i < B.has.length; i++) { const g = B.has[i], n = g.skyN | 0; if (n > 0) { I.set(B.idx.subarray(B.at[i], B.at[i] + n), o); o += n; B.drawn.set(g, n); } }
        if (B.mesh.isCoreDraw) { if (tot) B.mesh.geo.index.put(0, I); B.mesh.setDrawRange(0, tot); B.sig = sig; this.skyMs(performance.now() - t0, 'index'); } else { // (New mode: written into its index list's room, skyMesh)
        const old = B.mesh.geometry, ng = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(old.attributes)) ng.setAttribute(k, a); // (shared: uploaded once)
        ng.setIndex(new THREE.BufferAttribute(I, 1)); ng.index.onUpload(freeOnUpload); ng.boundingBox = old.boundingBox; ng.boundingSphere = old.boundingSphere;
        old.attributes = {}; old.dispose(); B.mesh.geometry = ng; B.sig = sig; // (attributes emptied first: dispose frees only its index)
        this.skyMs(performance.now() - t0, 'index'); }
      }
      B.mesh.visible = B.drawn.size > 0;
      for (const [g, n] of B.drawn) if (g.skyN === n) g.m.visible = false;
    }
  }
  // which block is made (again) next, if any, every SKY_CHECK ms and when the groups' levels are worked out (update): a
  // block once two or more of its groups have their copies (or all it has: every group's copy made, or none drawn far),
  // again with the ones ready since at most once every SKY_RE ms while some of its groups or tall groups still to be built
  // aren't in (the groups not in it yet
  // draw their own meshes meanwhile); one block at a time in the worker or uploading, the one with most groups new first.
  // In place (the test stepper) only once every group of a block has its copy, as before (no clock there).
  // (skyWant: the worker's lane wanted for it: the far copies, tall groups and low tiles hold off, cwYield)
  skySchedule(now) {
    this.skyAt = now + SKY_CHECK;
    let best = null, bestN = 0, busy = false, pend = 0, formed = 0; const more = !!(this.tallQ?.length || this.tallJob); // (more: tall groups still to be built, any block's)
    for (const B of this.sky.values()) {
      if (B.job || B.up) busy = true;
      if (B.mesh) formed++;
      let n = 0, wait = false, key = ''; for (const g of B.gs) { if (g.sky === undefined) wait = true; else if (g.sky) { n++; key += g.k + ';'; } }
      if (wait || (key && key !== B.built) || B.job || B.up) pend++;
      if (B.job || !key || key === B.built) continue;
      const nNew = n - B.has.length, inline = this.cwL?.inline;
      if ((wait || more) && (inline ? wait : n < 2 || (B.sent && now - B.sent < SKY_RE))) continue;
      if (nNew > bestN || !best) { best = B; bestN = nNew; best.key2 = key; }
    }
    if (formed && !this.skyFirstT) this.skyFirstT = now; // (skyInfo: flight_perf / flight_end)
    if (formed && !pend && this.skyPend !== 0) this.skyAllT = now; // (the latest time every block was made with all its groups)
    this.skyPend = pend; this.skyWant = false;
    if (!best || (busy && !this.cwL?.inline)) return;
    this.skySend(best, best.gs.filter((g) => g.sky), best.key2);
  }
  // the skyline now, for flight_perf / flight_end (main.js, times ms of performance.now): its blocks with a mesh, those
  // with groups still to come in or to be merged (pend), the far groups drawn on their own (alone: not in a block's mesh
  // yet), the groups whose far copy isn't made yet (nocopy), the far copies' jobs queued, the blocks made so far (jobs,
  // more than one each when made again), when the first block was made (firstT), the last one (lastT) and the latest time
  // none was left pending (allT)
  skyInfo() {
    if (!this.skyOn) return null;
    let formed = 0, alone = 0, nocopy = 0; for (const B of this.sky.values()) if (B.mesh) formed++;
    for (const g of this.tallGroups) { if (g.m.visible && g.skyN > 0) alone++; if (g.sky === undefined) nocopy++; }
    return { formed, pend: this.skyPend ?? null, blocks: this.sky.size, alone, nocopy, farQ: this.farQ?.length ?? null, tallQ: this.tallQ?.length || 0, jobs: this.skyStats.jobs, firstT: this.skyFirstT || null, lastT: this.skyLastT || null, allT: this.skyAllT ?? null, max: this.skyStats.max, farMax: this.farStats.maxMs };
  }
  // (one lane (pool.js: Background threads 1) shared by kinds of jobs, in play: whether kind should leave it free now for
  // a skyline block wanted (skyWant) or the far copies' turn (farTurn: after each tall group and low tile back))
  cwYield(kind) {
    const L = this.cwL; if (!L || L.inline) return false;
    if (this.skyWant) return true;
    return L.lanes.length === 1 && kind !== 'far' && this.farTurn && !this.farBusy && this.farQ?.[0]?.key < 1e6; // (only far jobs drawn now go between: farStep)
  }
  skySend(B, parts, key) {
    const L = this.cw()?.claim('sky', 1); if (!L) { this.skyWant = true; return; }
    const id = ++this.cwId; B.job = { id, L, key, parts }; B.sent = performance.now(); this.skyStats.jobs++;
    L.postMessage({ type: 'sky', id, pq: PQ, parts: parts.map((g) => { const c = g.sky; return { pos: c.pos, nor: c.nor, uv: c.uv, col: c.col, atl: c.atl, sh: c.sh, dmg: this.skyDmgOf(g), idx: c.idx, ox: g.x - B.x, oz: g.z - B.z }; }) });
  }
  // a block's buffers back from the worker: uploaded a slice a frame (skyUpload: GL buffers of our own, three's
  // GLBufferAttribute, as a whole block's first upload, up to ~10 MB over Midtown, was a long frame, #515), then its mesh
  skyArrive(d) {
    let B = null; for (const b of this.sky.values()) if (b.job?.id === d.id) B = b; if (!B) return;
    const J = B.job; B.job = null; this.cwL?.release(J.L); B.built = J.key; // (failed: not tried again till its groups change)
    if (d.err) { console.warn('[city worker] skyline', d.err); return; }
    if (this.core) { B.up = { d, J, at: null }; return; } // (New mode: no GL buffers; the layer uploads the block's record a few MB a frame)
    const gl = this.w.renderer.getContext(), at = [['position', d.pos, gl.FLOAT, 3, false], ['normal', d.nor, gl.BYTE, 3, true], ['uv', d.uv, gl.HALF_FLOAT, 2, false], ['color', d.col, gl.UNSIGNED_BYTE, 3, true], ['atl', d.atl, gl.UNSIGNED_BYTE, 4, false]];
    if (B.up) this.skyUnstage(B.up); // (a newer one: the one under way given up)
    B.up = { d, J, at: at.map(([name, arr, type, itemSize, norm]) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, arr.byteLength, gl.STATIC_DRAW); return { name, arr, type, itemSize, norm, buf, off: 0 }; }) };
  }
  skyUnstage(up) { if (!up.at) return; const gl = this.w.renderer.getContext(); for (const a of up.at) gl.deleteBuffer(a.buf); }
  // the blocks' uploads under way, bytes of them this frame (update)
  skyUpload(bytes) {
    for (const B of this.sky.values()) {
      const up = B.up; if (!up) continue;
      if (!up.at) { B.up = null; this.skyMesh(B, up); continue; } // (New mode)
      const gl = this.w.renderer.getContext(); let busy = false;
      for (const a of up.at) {
        if (a.off >= a.arr.byteLength) continue;
        const n = Math.min(a.arr.byteLength - a.off, Math.max(0, bytes)); if (!n) { busy = true; break; }
        const t0 = performance.now(); gl.bindBuffer(gl.ARRAY_BUFFER, a.buf); gl.bufferSubData(gl.ARRAY_BUFFER, a.off, new Uint8Array(a.arr.buffer, a.arr.byteOffset + a.off, n)); a.off += n; bytes -= n; this.skyMs(performance.now() - t0, 'upload');
        if (a.off < a.arr.byteLength) { busy = true; break; }
      }
      if (busy) return;
      B.up = null; this.skyMesh(B, up);
    }
  }
  skyMesh(B, { d, J, at }) {
    if (!at) { // New mode (#642 P2b): the block as a core record (cityDraw.js; layout sky), its index list room for every group's
      // far level, what it draws written into it when a group's level changes (skyUpdate); the dmg bytes kept (skyDmgSync).
      // (#642 facade lean finish: its positions int16, q units a metre about the block's middle, the scale in its matrix, as a
      // tall group's; its index 16-bit under 65536 vertices: GPU memory)
      const t0 = performance.now(), nv = d.pos.length / 3, b = d.box, F = d.pos;
      let mx = 1; for (let k = 0; k < 6; k++) mx = Math.max(mx, Math.abs(b[k])); const q = Math.min(PQ, 32000 / mx), P16 = new Int16Array(nv * 3); for (let i = 0; i < nv * 3; i++) P16[i] = Math.round(F[i] * q);
      const geo = this.core.geo(nv, { position: P16, normal: d.nor, uv: d.uv, color: d.col, atl: d.atl, dmg: d.dmg, sh: d.sh }, nv < 65536 ? new Uint16Array(0) : new Uint32Array(0), cityMatrix(B.x, B.z, 1 / q), [b[0] * q, b[1] * q, b[2] * q, b[3] * q, b[4] * q, b[5] * q], false, 'sky');
      geo.idxCap = d.idx.length; geo.attributes.dmg.keep = true; geo.attributes.dmg.cut = J.parts.some((p) => p.m.geo.attributes.dmg.cut);
      if (B.mesh) this.skyDrop(B); else this.skyStats.blocks++; this.skyLastT = performance.now();
      const m = (B.mesh = this.core.draw(geo, 0, d.idx.length, [b[0] + B.x, b[1], b[2] + B.z, b[3] + B.x, b[4], b[5] + B.z])); m.kind = 'sky'; m.setDrawRange(0, 0);
      B.has = J.parts; B.at = d.at; B.idx = d.idx; B.sig = ''; B.drawn = new Map();
      B.vb = new Int32Array(J.parts.length); let v = 0; J.parts.forEach((p, i) => { B.vb[i] = v; v += p.sky.n; });
      this.visAt = null; this.skyMs(performance.now() - t0, 'mesh');
      return;
    }
    const t0 = performance.now(), g = new THREE.BufferGeometry(), nv = d.pos.length / 3;
    for (const a of at) { const A = new THREE.GLBufferAttribute(a.buf, a.type, a.itemSize, a.arr.BYTES_PER_ELEMENT, nv); A.normalized = a.norm; g.setAttribute(a.name, A); }
    g.setAttribute('dmg', new THREE.BufferAttribute(d.dmg, 1)); // (ours: kept, skyDmgSync)
    g.attributes.dmg.cut = J.parts.some((p) => p.m.geometry.attributes.dmg.cut); // (buildings.js useSolid)
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(0), 1));
    const b = d.box; g.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    if (B.mesh) this.skyDrop(B); else this.skyStats.blocks++; this.skyLastT = performance.now(); // (skyInfo)
    const m = (B.mesh = new THREE.Mesh(g, this.mat)); m.customDepthMaterial = buildingDepthMaterial(); m.castShadow = false; m.receiveShadow = true; m.visible = false;
    m.position.set(B.x, 0, B.z); m.matrixAutoUpdate = false; m.updateMatrix(); this.group.add(m);
    B.has = J.parts; B.at = d.at; B.idx = d.idx; B.sig = ''; B.drawn = new Map();
    B.vb = new Int32Array(J.parts.length); let v = 0; J.parts.forEach((p, i) => { B.vb[i] = v; v += p.sky.n; });
    this.visAt = null; // (what it draws: worked out next frame, update)
    this.skyMs(performance.now() - t0, 'mesh');
  }
  // a block's mesh gone (a new one made, or the city's): its own GL buffers too (three doesn't free a GLBufferAttribute's)
  skyDrop(B) {
    const m = B.mesh; if (!m) return;
    if (m.isCoreDraw) { this.core.drop(m.geo, [m]); B.mesh = null; B.drawn = new Map(); B.sig = ''; return; } // (New mode)
    const gl = this.w.renderer.getContext();
    this.group.remove(m); for (const a of Object.values(m.geometry.attributes)) if (a.isGLBufferAttribute) gl.deleteBuffer(a.buffer);
    m.geometry.dispose(); B.mesh = null; B.drawn = new Map(); B.sig = '';
  }
  skyDispose() { for (const B of this.sky.values()) { this.skyDrop(B); if (B.up) { this.skyUnstage(B.up); B.up = null; } } }
  // a group's dmg bytes as its copy has its vertices (destruction.js writes the group's own: kept, farFree)
  skyDmgOf(g) { const d = (g.m.isCoreDraw ? g.m.geo : g.m.geometry).attributes.dmg.array, m = g.sky.map, out = new Uint8Array(m.length); if (d.length) for (let i = 0; i < m.length; i++) out[i] = d[m[i]]; return out; }
  skyDmgSync(B) {
    const core = B.mesh.isCoreDraw, a = (core ? B.mesh.geo : B.mesh.geometry).attributes.dmg;
    B.has.forEach((g, i) => { a.array.set(this.skyDmgOf(g), B.vb[i]); if ((core ? g.m.geo : g.m.geometry).attributes.dmg.cut && !a.cut) { a.cut = true; } });
    a.needsUpdate = true; a.whole = true; // (whole: New mode, the layer sends it all)
  }
  skyStep(budget) {
    const t0 = performance.now(), Q = this.skyCQ;
    while (Q.length && performance.now() - t0 < budget) { const g = Q[0], r = g.skyGen.next(); if (r.done) { g.sky = r.value; g.skyGen = null; Q.shift(); this.visAt = null; } }
    this.skyMs(performance.now() - t0, 'copy');
  }
  skyMs(ms, k) { const S = this.skyStats; S.ms += ms; S.maxMs = Math.max(S.maxMs, ms); S.max[k] = Math.max(S.max[k] || 0, ms); }
  hit(p) {
    const arr = this.grid.get(Math.floor(p.x / 50) + ',' + Math.floor(p.z / 50)); if (!arr) return null;
    for (const t of arr) {
      if (p.y > t[1] + t[3] || p.y < t[1]) continue;
      const dx = p.x - t[0], dz = p.z - t[2];
      if (Math.abs(dx * t[5] + dz * t[6]) < t[7] && Math.abs(-dx * t[6] + dz * t[5]) < t[8] && (!t.parts || inParts(t.parts, p.x, p.z))) return t;
    }
    return null;
  }

  // ---------------- low buildings: streamed by tile ----------------
  buildLowStep(t, budget) {
    const t0 = performance.now(), r0 = t.st?.r ?? 0; // (r0: under the test stepper, 32 records per ms of budget a step, stepClock.js)
    const st = t.st || (t.st = { o: t.lowOff, r: 0, cells: new Map() }); // (one writer per LOW_CELL cell of the tile)
    if (!this.lowRecords(t, st, () => !(STEP.on ? st.r - r0 >= budget * 32 : performance.now() - t0 > budget))) return false;
    this.lowFinish(t, st.cells, st.occ, st.fw);
    return true;
  }
  // a low tile built (on the page or by the city worker): its cells' meshes into the scene, its occluders, its roof furniture
  lowFinish(t, cells, occ, fw) {
    t.st = null; t.low = true; t.meshes = []; t.tris = 0; this.farVer++; // (t.low: built; t.meshes: its cells' meshes)
    const cellM = new Map();
    for (const [ck, M] of cells) {
      if (!M.n) continue;
      if (this.core) { // (New mode: a core record, cityDraw.js)
        const { a, I, cut } = M.coreArrays(), mx = cityMatrix(M.cx, M.cz, 1 / PQ), b = posBox(a.position, M.n), geo = this.core.geo(M.n, a, I, mx, b), m = this.core.draw(geo, 0, I.length, boxToWorld(b, mx));
        geo.attributes.dmg.cut = cut; M.geo = geo; m.visible = true; m.kind = 'low'; binBounds(m, a.position, I, I.length, 4);
        if (M.rd?.length) { const B = m.box, cy = (B[1] + B[4]) / 2; (t.rel ??= []).push({ rd: M.rd, x: M.cx, z: M.cz, sph: [(B[0] + B[3]) / 2, cy, (B[2] + B[5]) / 2, Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]) / 2], rm: null }); this.relNew = true; } /* (#642 Medium content: its buildings' relief, made near the camera: relStream) */
        t.tris += M.ni / 3; t.meshes.push(m); cellM.set(ck, m); M.rd = null; continue;
      }
      const m = M.mesh(this.mat); m.castShadow = W_SHADOW(this.w); m.receiveShadow = true; binBounds(m, m.geometry.attributes.position.array, m.geometry.index.array, m.geometry.index.count, 4); // (its bounds in columns: occlude())
      t.tris += M.ni / 3; t.meshes.push(m); this.group.add(m); cellM.set(ck, m);
      if (M.rd?.length) { const S = m.geometry.boundingSphere; (t.rel ??= []).push({ rd: M.rd, x: M.cx, z: M.cz, sph: [M.cx + S.center.x / PQ, S.center.y / PQ, M.cz + S.center.z / PQ, S.radius / PQ], rm: null }); M.rd = null; this.relNew = true; } // (its buildings' relief, made near the camera: relStream)
    }
    t.occL = (occ || []).filter((ob) => (ob.m = cellM.get(ob.ck)));
    if (this.core) t.occL.forEach((ob, k) => { ob.ti = t.i; ob.tj = t.j; ob.ord = (1 << 20) + k; (ob.m.occs ||= []).push(ob); }); /* (New mode: each record its occluders, after the tile's tall ones in occlude()'s order: buildings.js) */
    t.furn = []; this.furnMeshes(fw, t.furn, true, W_SHADOW(this.w)); this.lodTile(t, true);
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
      if (!this.dens) this.density(); // (dense(): every tile's tall records counted, and the worker gets only some tiles)
      if (!this.cwEnd) { const ts = [...this.tiles.entries()].sort((a, b) => a[1].off - b[1].off); this.cwEnd = new Map(ts.map(([k], i) => [k, i + 1 < ts.length ? ts[i + 1][1].off : this.city.U.length])); } // (a tile's records: off up to the next tile's)
      this.cwL = new Lanes('city', this.cwInline(), cityWorker, (d, L) => this.cwReply(d, L));
      this.cwJobs = new Map(); this.cwTiles = new Set(); this.cwId = 0; this.farL = null; this.cwGid ??= 0;
    } catch (e) { console.warn('[city worker]', e); this.cwL = null; }
    return this.cwL;
  }
  // a reply, to the job it's for (a worker that failed: the city's jobs back on the page for good)
  cwReply(d, L) {
    if (d.dead) { if (!this.cwStopping) { console.warn('[city worker]', d.why); this.cwStop(true); } return; }
    if (d.tall) { const J = this.tallJob; if (J?.id !== d.id) return; if (d.ask) this.tallAnswer(J, d); else { J.reply = d; this.tallKick(); } return; }
    if (d.far) { if (this.farBusy?.id === d.id) this.farBusy.reply = d; return; }
    if (d.sky) { this.skyArrive(d); return; }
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
  cwInit() { return { type: 'init', n: this.city.U.length, hdr: this.city.hdr, qn: this.qn, masts: this.masts, hole: this.hole, helipads: this.helipads, water: this.water, dens: [...this.dens], fac: facadeTable(), cut: !!this.coreCut, farWalls: FAR_WALLS.on }; } // (and tools/test/jobs/cityworker.js's own worker)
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
    if (hold && !STEP.on && !r.err && (r.one || j.phase !== 'foot')) return false; // (#469: in flight one tile's buildings made a frame (20-40 ms each at tablet speed): another reply waits for the next)
    j.reply = null;
    if (r.err) { console.warn('[city worker]', r.err); this.cwStop(true); return false; }
    if (j.phase === 'foot' && !r.one) { // (r.one: built in one round, the worker read its ground itself: cwPrep)
      const hy = new Float64Array(r.ly.length / 2), hw = new Float64Array(r.wp.length / 2);
      for (let k = 0; k < hy.length; k++) hy[k] = this.layoutY(r.ly[k * 2], r.ly[k * 2 + 1]);
      for (let k = 0; k < hw.length; k++) hw[k] = this.worldY(r.wp[k * 2], r.wp[k * 2 + 1]);
      j.phase = 'build'; this.cwJobs.set(j.id, t);
      j.L.postMessage({ type: 'build', id: j.id, t: j.t, ly: r.ly, wp: r.wp, hy, hw }, [r.ly.buffer, r.wp.buffer, hy.buffer, hw.buffer]);
      return false;
    }
    t.job = null; this.cwTiles.delete(t); this.cwL.release(j.L); this.cwRounds = (this.cwRounds || 0) + (r.one || j.L.iw ? 0 : 1); // (cwRounds: tiles that asked the page for heights, tools/test/jobs/cityworker.js)
    if (STEP.on || CityScenery.bake) this.lowArrive(t, r); // (the test stepper, the bake: at once, as before)
    else { const g = this.lowArriveGen(t, r); t.arr = g; (this.lowArr ??= []).push(g); this.lowArrived(0); } // (in play: a slice now, the rest with the frame's share: lowArrived)
    return true;
  }
  // tile t to the worker: the records of the tiles round it it hasn't got (every tile its records' box reaches: what
  // base() looks under a part in), its building lines, the facade programs made since the last job
  // (false: no lane free for it now)
  lowSend(t) {
    const L = this.cwL.claim('low', this.lowMax()); if (!L) return false; this.cwPrep(L);
    const have = L.st.have, J = this.lines.get(t), b = t.lbox, H = this.city.hdr, T = H.tile, recs = [], tr = [];
    for (let i = Math.floor((b.x0 - H.x0) / T); i <= Math.floor((b.x1 - H.x0) / T); i++) for (let j = Math.floor((b.z0 - H.z0) / T); j <= Math.floor((b.z1 - H.z0) / T); j++) {
      const k = i + ',' + j, tt = this.tiles.get(k); if (!tt || have.has(k)) continue;
      have.add(k); const data = this.city.U.slice(tt.off, this.cwEnd.get(k)); recs.push({ key: k, off: tt.off, data }); tr.push(data.buffer);
    }
    const segs = new Float64Array(J.segs.length * 10); J.segs.forEach((s, k) => { for (let q = 0; q < 10; q++) segs[k * 10 + q] = s[q]; }); tr.push(segs.buffer);
    const fac = facadeTable().slice(L.st.fac); L.st.fac += fac.length;
    const id = ++this.cwId, jt = { i: t.i, j: t.j, off: t.off, nTall: t.nTall, nLow: t.nLow, lowOff: t.lowOff };
    t.job = { id, L, phase: 'foot', t: jt, reply: null }; this.cwJobs.set(id, t); this.cwTiles.add(t);
    L.postMessage({ type: 'foot', id, t: jt, recs, segs, set: J.set, kept: J.kept, lyOn: this.layoutOn(), patch: this.marinaPatch(), fac }, tr);
    return true;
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
    const remap = this.facadesIn(r), fw = r.fw && this.furnIn(r.fw, remap), cells = new Map();
    let tq = performance.now(); const pause = () => STEP.on || performance.now() - tq > 3;
    for (const c of r.cells) { cells.set(c.ck, this.writerIn(c, fw, remap)); if (pause()) { yield; tq = performance.now(); } }
    const wr = (w) => (w === 'box' || w === 'tank' ? fw[w] : cells.get(w));
    for (let a = 0; a < r.ops.length; a += 128) { this.opsIn(r.ops.slice(a, a + 128), wr, t); if (pause()) { yield; tq = performance.now(); } }
    this.statsIn(r.stats);
    t.arr = null; this.lowFinish(t, cells, r.occ, fw);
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
  // a writer (its arrays as written) and a cell's roof furniture's writers
  writerIn(c, fw, remap) { return unpackWriter(c, MeshW, fw, remap); } // (cityMsg.js: packed by the worker there too)
  furnIn(f, remap) { return unpackFurn(f, FurnK, remap); }
  // the collision boxes, made in the order building() made them (wr: a writer by the name the worker gave it; t: the
  // tile a lazy one's parts are worked out for, unless the worker named its own); the entries, in that order
  opsIn(ops, wr, t) {
    const E = [];
    for (const { b, y0, y1, tile, p } of ops) {
      const e = this.addBox(b, y0, y1, tile);
      if (p.parts) e.parts = p.parts;
      if (p.lz) lazyBoxes(this, e, ...p.lz, p.lzT ? this.tiles.get(p.lzT) : t);
      for (const k of ['below', 'through', 'passage', 'fixed', 'dk', 'look', 'type']) if (p[k] !== undefined) e[k] = p[k];
      if (p.rng) e.rng = p.rng.map(([w, s, n]) => [wr(w), s, n]);
      if (p.re) this.restore(e);
      E.push(e);
    }
    return E;
  }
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
    if (r.page) { this.tallJob = null; this.tallStats.page++; (this.tallStats.why ??= []).push(r.why); this.tallBuilt(J.j); return; }
    // (its facade programs now, before the next group is sent with the ones made since: facadesIn; the rest a few ms a frame, tallArrived)
    const remap = this.facadesIn(r), fws = new Map(r.fws.map(([fk, f]) => [fk, this.furnIn(f, remap)])), M = this.writerIn(r.M, null, remap);
    this.tallJob = null; (this.tallArr ??= []).push(this.tallArriveGen(J.j, r, remap, fws, M));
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
  tallAnswer(J, r) {
    const t0 = performance.now(), hy = new Float64Array(r.ly.length / 2), hw = new Float64Array(r.wp.length / 2);
    for (let k = 0; k < hy.length; k++) hy[k] = this.layoutY(r.ly[k * 2], r.ly[k * 2 + 1]);
    for (let k = 0; k < hw.length; k++) hw[k] = this.worldY(r.wp[k * 2], r.wp[k * 2 + 1]);
    J.L.postMessage({ type: 'tallh', id: J.id, ly: r.ly, hy, wp: r.wp, hw }, [r.ly.buffer, r.wp.buffer, hy.buffer, hw.buffer]);
    this.tallStats.ms += performance.now() - t0;
  }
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
    const [k, recs] = j, H = this.city.hdr, [gi, gj] = k.split(',').map(Number), data = [], tr = [];
    if (!this.cwEnd) { const ts = [...this.tiles.entries()].sort((a, b) => a[1].off - b[1].off); this.cwEnd = new Map(ts.map(([key], i) => [key, i + 1 < ts.length ? ts[i + 1][1].off : this.city.U.length])); }
    for (let i = gi * GROUP - 1; i <= gi * GROUP + GROUP; i++) for (let jj = gj * GROUP - 1; jj <= gj * GROUP + GROUP; jj++) {
      const key = i + ',' + jj, tt = this.tiles.get(key); if (!tt || have.has(key)) continue;
      have.add(key); const d = this.city.U.slice(tt.off, this.cwEnd.get(key)); data.push({ key, off: tt.off, data: d }); tr.push(d.buffer);
    }
    const tapes = {}; for (const rc of recs) { const T = this.ov.tapes[rc.ord]; if (T) tapes[rc.ord] = T; }
    return [{ type: 'tall', id: ++this.cwId, k, cx: H.x0 + (gi + 0.5) * GROUP * H.tile, cz: H.z0 + (gj + 0.5) * GROUP * H.tile, recs: recs.map((rc) => ({ o: rc.o, cx: rc.cx, cz: rc.cz, top: rc.top, ord: rc.ord, tk: rc.t.i + ',' + rc.t.j })), data, tapes, lyOn: this.layoutOn(), patch: this.marinaPatch(), fac }, tr];
  }
  // group j's buildings back (its facade programs and writers made again when it came: tallStep): its collision boxes,
  // far pack (its entries: the boxes'), occluders and stats made here again, then its meshes as tallGroup makes them
  *tallArriveGen(j, r, remap, fws, M) {
    const wr = (w) => (w === 'M' ? M : fws.get(+w.slice(2))[w[0] === 'b' ? 'box' : 'tank']), E = [];
    let tq = performance.now();
    for (let a = 0; a < r.ops.length; a += 256) { E.push(...this.opsIn(r.ops.slice(a, a + 256), wr, null)); if (STEP.on || performance.now() - tq > 4) { yield; tq = performance.now(); } } // (the collision boxes, a few hundred at a time)
    const pk = { ...r.pk, t: r.tIdx.map((i) => (i >= 0 ? E[i] : null)) };
    if (remap) for (let o = 0; o < pk.n * FAR_NP; o += FAR_NP) for (const q of [3, 4, 7, 10]) { const id = remap.get(pk.prm[o + q]); if (id != null) pk.prm[o + q] = id; } // (its facade programs: front, rear, walls, roof look)
    for (const ob of r.occ) { const t = this.tiles.get(ob.tk); delete ob.tk; (t.occ || (t.occ = [])).push(ob); if (this.core) { ob.ti = t.i; ob.tj = t.j; ob.ord = t.occ.length - 1; } } /* (New mode: as buildTall's) */
    this.statsIn(r.stats); this.stats.tall += r.n;
    yield* this.tallMeshGen(j[0], M, r.lv, new Map(r.cells), r.occ, fws, new Map(r.ckOf), pk);
    this.tallMeshes = this.tallGroups.flatMap((g) => g.cells);
  }
  // the groups back from the worker made, budget ms of them (in order)
  tallArrived(budget) {
    const A = this.tallArr, t0 = performance.now(), more = slice(budget, 8);
    while (A.length && more()) if (A[0].next().done) { A.shift(); this.tallStats.worker++; }
    const ms = performance.now() - t0; this.tallStats.ms += ms; this.tallStats.maxMs = Math.max(this.tallStats.maxMs, ms);
  }

  // a cell's roof furniture (its writers, furnW): an InstancedMesh per kind, into the scene and the list L (own: their
  // own copy of the unit shapes, a low tile's: disposed with it)
  furnMeshes(fw, L, own, sh) {
    if (!fw) return;
    for (const K of [fw.box, fw.tank]) {
      if (!K.n) continue;
      this.furnMade[K.kind] += K.n;
      if (this.core) { const f = K.core(this.core, this.furn, fw.cx, fw.cz); f.userData.kind = K.kind; f.visible = own; L.push(f); continue; } // (New mode: a core record, cityDraw.js CoreInst)
      const f = K.mesh(this.fmat, this.furn, own, fw.cx, fw.cz); f.userData.kind = K.kind; f.castShadow = sh; f.receiveShadow = true; f.visible = own; L.push(f); this.group.add(f);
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
    for (const m of t.meshes || []) { if (m.isCoreDraw) { this.core.drop(m.geo, [m]); continue; } this.group.remove(m); m.geometry.dispose(); }
    for (const c of t.rel || []) this.relForget(c); t.rel = null; // (one queued: left out, relStream)
    if (this.core) this.lodTile(t, false);
    for (const f of t.furn || []) { if (f.isCoreDraw) { this.core.undraw(f); continue; } this.group.remove(f); for (const x of f.userData.lods || [f.geometry]) x.dispose(); f.dispose(); }
    t.furn = null;
    t.low = null; t.meshes = null; t.st = null; t.tris = 0; t.occL = null; this.farVer++;
    const key = t.i + ',' + t.j;
    if (t.keys) for (const k of t.keys) { const a = this.grid.get(k); if (a) { const b = a.filter((x) => x.tile !== key); if (b.length) this.grid.set(k, b); else this.grid.delete(k); } }
    t.keys = null;
  }
  // the low tiles in the workers: each one's next step (lowAdvance: lowJob), and the next ready ones in the queue's order
  // sent to the lanes free (lowFill) (lowMax at once, pool.js). With one lane (in place) a tall group waiting has its turn first (tallTurn).
  lowAdvance() { let one = false; for (const b of [...this.cwTiles]) if (this.lowJob(b, one)) { one = true; const k = this.queue.indexOf(b); if (k >= 0) this.queue.splice(k, 1); } }
  lowFill(ready) {
    if (this.cwL?.lanes.length === 1 && (this.tallJob || (this.tallQ?.length && this.tallTurn))) return;
    if (this.cwYield('low')) return;
    for (const t of this.queue) {
      if (!this.cwL || this.cwTiles.size >= this.lowMax()) break;
      if (t.low || t.job || t.st || t.arr) continue;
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
  // stands: the roof furniture's box instances); level 3 casts no shadow (relShadowOn), a cell's only near (REL_SH).
  // In the occlusion culling (occlude). Each building's relief vertices join its damage runs (destruction.js).
  relCells(fn) { for (const t of this.tiles.values()) if (t.rel) for (const c of t.rel) fn(c, null); for (const g of this.tallGroups) for (const c of g.cells) if (c.rd) fn(c, c.box); }
  // a cell's sub-cells (made the first time it's near): its buildings with a street level, by their first corner
  relSubs(c) {
    if (c.subs) return c.subs;
    const m = new Map(); c.si = new Int16Array(c.rd.length).fill(-1);
    c.rd.forEach((b, bi) => {
      if (!b.F2 || b.raised) return;
      const p = b.P[0], i = Math.floor(p[0] / REL_SUB), j = Math.floor(p[1] / REL_SUB), k = i + ',' + j;
      let u = m.get(k); if (!u) m.set(k, (u = { i: m.size, lv: 0, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }));
      c.si[bi] = u.i; const B = u.box;
      for (const q of b.P) { B[0] = Math.min(B[0], q[0]); B[2] = Math.min(B[2], q[1]); B[3] = Math.max(B[3], q[0]); B[5] = Math.max(B[5], q[1]); }
      B[1] = Math.min(B[1], b.yFloor - 1); B[4] = Math.max(B[4], b.wTop + 1);
    });
    return (c.subs = [...m.values()]);
  }
  relDist(c, box, cam) { if (box) return boxD(box, cam); const S = c.sph; return Math.max(0, Math.hypot(S[0] - cam.x, S[1] - cam.y, S[2] - cam.z) - S[3]); }
  // a level's reach (k 1..3), kept a little past it once made (REL_HYST)
  relIn(k, d, had) { const D = this.relD[k - 1]; return D !== undefined && d < D * (had ? 1 + REL_HYST : 1); }
  relStream(cam, moved, budget) {
    if (moved || this.relNew) {
      this.relNew = false; const want = [], D2 = this.relD.length > 1;
      this.relCells((c, box) => {
        const d = this.relDist(c, box, cam), on = this.relIn(1, d, c.lv > 0);
        if (c.rm) c.rm.castShadow = this.relSh && d < REL_SH;
        if (c.fe) c.fe.castShadow = this.relSh && d < REL_SH;
        if (this.core) for (const r of [c.rm, c.fe]) if (r && r.sentCast !== r.castShadow) this.core.dirty.add(r); /* (New mode: the layer sends what changed, src/gfx/layers/buildings.js RELIEF) */
        if (!on) { if (c.lv || c.rj) this.relDrop(c); return; }
        let key = '1';
        if (D2 && (c.subs || this.relIn(2, d, false))) for (const u of this.relSubs(c)) { // (each sub-cell's levels: 1, 2 the street, 3 the close-up)
          const e = boxD(u.box, cam), had = u.lv; u.want = this.relIn(3, e, had >= 3) ? 3 : this.relIn(2, e, had >= 2) ? 2 : 1; if (u.want > 1) key += ',' + u.i + ':' + u.want;
        }
        if (key !== c.key) want.push([d, c, key]); // (made, or made again with the levels its sub-cells want now)
      });
      this.relNew = false; // (drops above: planned already)
      this.relQ = want.sort((a, b) => a[0] - b[0]).map((w) => { w[1].rKey = w[2]; return w[1]; });
    }
    const t0 = performance.now();
    try {
      this.relArrive();
      if (this.relDone?.length) this.relDrain(cam, budget, t0);
      const Q = this.relQ; if (!Q?.length) return;
      if (this.cw() && !this.relNoWorker) { if (!this.relJob) this.relSend(Q); return; }
      while (Q.length) { // (no worker: made here, a cell a frame)
        const c = Q.shift(), j = this.relJobOf(c); if (!j) continue;
        const R = this.roofStats, [o] = reliefJob(j, R, MeshWriter, FurnWriter); this.relPut(c, c.rKey, j.rd, o, cam);
        if (performance.now() - t0 > budget) return;
      }
    } finally { this.relStats.ms += performance.now() - t0; }
  }
  // a cell's job for its levels now (rKey: '1', then each sub-cell's levels), its sub-cells' levels taken as made
  relJobOf(c) {
    if (!c.rd || c.rKey === c.key) return null;
    const ds = this.w.destruct?.states, rd = [], lvs = []; let fe = false;
    c.rd.forEach((b, i) => { if (ds?.has('c' + b.o)) return; const u = c.si && c.si[i] >= 0 ? c.subs[c.si[i]] : null, L = u ? u.want : 1; rd.push(b); lvs.push(L); if (L >= 2) fe = true; }); // (one knocked down: none)
    if (c.subs) for (const u of c.subs) u.lv = u.want;
    return { x: c.x, z: c.z, rd, lvs, fe, signs: !!this.signs?.on, max: this.relD.length };
  }
  // (in the city worker: the next cells, REL_BATCH buildings or so, one batch at a time)
  relSend(Q) {
    const lanes = this.cwL, L = lanes?.claim('rel', 1); if (!L) return; this.cwPrep(L);
    const jobs = [], cells = []; let nb = 0;
    while (Q.length && nb < REL_BATCH) { const c = Q.shift(), j = this.relJobOf(c); if (!j) continue; jobs.push(j); cells.push([c, c.rKey, j.rd]); nb += j.rd.length; }
    if (!jobs.length) { lanes.release(L); return; }
    const id = ++this.cwId; this.relJob = { id, L, cells, reply: null };
    L.postMessage({ type: 'rel', id, jobs });
  }
  relBusy() { return !!(this.relJob || this.relDone?.length || this.relQ?.length); }
  relArrive() {
    const J = this.relJob, r = J?.reply; if (!r) return;
    this.relJob = null; this.cwL?.release(J.L);
    if (r.err) { console.warn('[city worker] relief', r.err); this.relNoWorker = true; for (const [c] of J.cells) c.key = null; this.relNew = true; return; } // (made on the page from now on)
    const RS = this.roofStats; for (const [k, v] of Object.entries(r.RS)) RS[k] = (RS[k] || 0) + v;
    for (let i = 0; i < r.outs.length; i++) (this.relDone ??= []).push([J.cells[i], r.outs[i]]);
  }
  relCancel() { const J = this.relJob; if (!J) return; this.relJob = null; this.cwL?.release(J.L); for (const [c] of J.cells) c.key = null; this.relNew = true; }
  // the cells back from the worker put in, REL_VERTS vertices a frame at most (each mesh's upload at its first draw:
  // sliced so) and budget ms
  relDrain(cam, budget, t0) {
    const D = this.relDone; let nv = 0;
    while (D.length) {
      const [[c, key, rd], o] = D.shift();
      if (!c.rd || c.rKey !== key) { this.relNew = true; continue; } // (dropped, or wanted otherwise meanwhile)
      const tm = performance.now(); this.relPut(c, key, rd, o, cam); this.relStats.meshMax = Math.max(this.relStats.meshMax, performance.now() - tm);
      nv += o.n + (o.fe ? o.fe.n * 24 : 0);
      if (!STEP.on && (nv > REL_VERTS || performance.now() - t0 > budget)) return;
    }
  }
  // a cell's relief (reliefJob's out, o) into its meshes, in place of what it had
  relPut(c, key, rd, o, cam) {
    this.relDrop(c, true); c.key = key; c.lv = 1;
    if (this.core) { this.relPutCore(c, rd, o, cam); return; }
    const sh = this.relSh && this.relDist(c, c.sph ? null : c.box, this.visAt || cam) < REL_SH, two = o.re[3] > o.re[1];
    const ts = performance.now(); if (this.signs?.on) { c.sg = this.signs.cellMeshes(c.x, c.z, o.signs || [], rd, two ? 2 : 1); if (c.sg?.m) this.relLive.add(c); } const RS = this.relStats; RS.sgMax = Math.max(RS.sgMax || 0, performance.now() - ts); // (signs.js: the cell's lettering made here, the longest)
    if (o.fe) { const K = Object.assign(Object.create(FurnK.prototype), o.fe, { kind: 'box', cap: o.fe.n, geo: null, dmgW: null }), f = K.mesh(this.fmat, this.furn, true, c.x, c.z); if (o.fe.n2 < o.fe.n) { f.userData.n2 = o.fe.n2; f.onBeforeShadow = relFeShadowOn; f.onAfterShadow = relFeShadowOff; } f.castShadow = sh; f.receiveShadow = true; f.userData.relief = true; this.group.add(f); c.fe = f; c.feN = o.fe.n; this.relStats.fe += c.feN; this.relLive.add(c); }
    if (!o.n || !o.re[3]) return;
    const n = o.n, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(o.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(o.nor, 3, true));
    g.setAttribute('uv', new THREE.Float16BufferAttribute(o.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(o.col, 3, true));
    g.setAttribute('atl', new THREE.BufferAttribute(o.atl, 4, false)); g.setAttribute('dmg', dmgAttr(n, null)); g.setIndex(new THREE.BufferAttribute(o.idx, 1));
    if (cutCells(o.atl, n)) g.attributes.dmg.cut = true; // (buildings.js useSolid)
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(o.sph[0], o.sph[1], o.sph[2]), o.sph[3]);
    for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(freeSent);
    const m = new THREE.Mesh(g, this.mat); m.customDepthMaterial = buildingDepthMaterial(); m.position.set(c.x, 0, c.z); m.scale.setScalar(1 / PQ); m.matrixAutoUpdate = false; m.updateMatrix();
    m.castShadow = sh; m.receiveShadow = true; m.userData.relief = true; m.userData.occL = o.occL;
    if (o.re[3] > o.re[2]) { m.userData.re2 = o.re[2]; m.onBeforeShadow = relShadowOn; m.onAfterShadow = relShadowOff; } // (level 3: no shadow)
    const W = { geo: g }; c.re = o.re; c.rm = m; c.rng = []; // (destruction.js: a building's vertices through the writer's geo)
    for (let i = 0; i < o.at.length; i += 3) { const e = this.entryOf(rd[o.at[i]]), r = [W, o.at[i + 1], o.at[i + 2]]; if (e) { (e.rng ||= []).push(r); c.rng.push([e, r]); } }
    this.group.add(m); this.relLive.add(c); this.relStats.made++; this.relStats.tris += o.re[3] / 3; this.relStats.verts += n; for (let k = 0; k < 3; k++) this.relStats.lv[k] += (o.re[k + 1] - o.re[k]) / 3;
  }
  /* New mode (#642 Medium content): a cell's relief as a core record (cityDraw.js) the buildings layer draws as a low tile's
     cell: the writer's arrays as they are (the city's vertex layout), the facade outputs by its codes (src/gfx/layers/buildings.js),
     the core's frustum test and near-first priority on its box (its levels are the build side's: the sub-cells' reach). Its
     fire escapes and tank stands (High up) as a roof furniture record. Its shops' lettered boards and the billboards are
     signs.js's three meshes, drawn by src/gfx/layers/signs.js */
  relPutCore(c, rd, o, cam) {
    if (this.signs?.on) { c.sg = this.signs.cellMeshes(c.x, c.z, o.signs || [], rd, o.re[3] > o.re[1] ? 2 : 1); if (c.sg?.m) this.relLive.add(c); } /* (signs.js: the cell's lettering, its billboards: three meshes drawn by src/gfx/layers/signs.js) */
    if (o.fe) { const K = Object.assign(Object.create(FurnK.prototype), o.fe, { kind: 'box', cap: o.fe.n, geo: null, dmgW: null }), f = K.core(this.core, this.furn, c.x, c.z); f.userData.kind = 'box'; f.rel = true; f.userData.relief = true; f.visible = true; f.castShadow = this.relSh && this.relDist(c, c.sph ? null : c.box, this.visAt || cam) < REL_SH; c.fe = f; c.feN = o.fe.n; this.relStats.fe += c.feN; this.relLive.add(c); }
    if (!o.n || !o.re[3]) return;
    const n = o.n, mx = cityMatrix(c.x, c.z, 1 / PQ), a = { position: o.pos, normal: o.nor, uv: o.uv, color: o.col, atl: o.atl, dmg: new Uint8Array(n) }, b = posBox(o.pos, n);
    const geo = this.core.geo(n, a, o.idx, mx, b), m = this.core.draw(geo, 0, o.re[3], boxToWorld(b, mx)); m.castShadow = this.relSh && this.relDist(c, c.sph ? null : c.box, this.visAt || cam) < REL_SH; /* (as Classic: a cell's relief casts within REL_SH of it, High up) */
    geo.attributes.dmg.cut = cutCells(o.atl, n); geo.attributes.dmg.keep = true; m.kind = 'low'; m.rel = true; m.visible = true; m.userData.relief = true; m.userData.occL = o.occL || b.slice(); /* (tested by the core's occlusion as a low tile's cell: its bounds in columns, reliefJob) */
    const W = { geo }; c.re = o.re; c.rm = m; c.rng = []; c.rn = n; // (destruction.js: a building's vertices through the writer's geo)
    for (let i = 0; i < o.at.length; i += 3) { const e = this.entryOf(rd[o.at[i]]), r = [W, o.at[i + 1], o.at[i + 2]]; if (e) { (e.rng ||= []).push(r); c.rng.push([e, r]); } }
    this.relLive.add(c); this.relStats.made++; this.relStats.tris += o.re[3] / 3; this.relStats.verts += n; for (let k = 0; k < 3; k++) this.relStats.lv[k] += (o.re[k + 1] - o.re[k]) / 3;
  }
  // a cell's relief meshes dropped (swap: others about to take their place)
  relDrop(c, swap = false) {
    c.rj = null; if (!swap) { c.lv = 0; c.key = null; if (c.subs) for (const u of c.subs) u.lv = 0; }
    if (this.core) { /* (New mode: its records gone, relPutCore) */
      if (c.sg) { this.signs.dropCell(c.sg); c.sg = null; }
      if (c.fe) { this.core.undraw(c.fe); c.fe = null; this.relStats.fe -= c.feN; }
      this.relLive.delete(c);
      if (!c.rm) { if (!swap) this.relNew = true; return; }
      this.core.drop(c.rm.geo, [c.rm]); this.relStats.tris -= c.re[3] / 3; this.relStats.verts -= c.rn; for (let k = 0; k < 3; k++) this.relStats.lv[k] -= (c.re[k + 1] - c.re[k]) / 3;
      for (const [e, r] of c.rng) { const k = e.rng?.indexOf(r) ?? -1; if (k >= 0) e.rng.splice(k, 1); }
      c.rm = c.rng = c.re = null; if (!swap) this.relNew = true; return;
    }
    if (c.sg) { this.signs.dropCell(c.sg); c.sg = null; }
    if (c.fe) { this.group.remove(c.fe); c.fe.geometry.dispose(); c.fe.dispose(); c.fe = null; this.relStats.fe -= c.feN; }
    this.relLive.delete(c);
    if (!c.rm) { if (!swap) this.relNew = true; return; }
    this.group.remove(c.rm); c.rm.geometry.dispose(); this.relStats.tris -= c.re[3] / 3; this.relStats.verts -= c.rm.geometry.attributes.position.count; for (let k = 0; k < 3; k++) this.relStats.lv[k] -= (c.re[k + 1] - c.re[k]) / 3;
    for (const [e, r] of c.rng) { const k = e.rng?.indexOf(r) ?? -1; if (k >= 0) e.rng.splice(k, 1); }
    c.rm = c.rng = c.re = null; if (!swap) this.relNew = true;
  }
  relForget(c) { this.relDrop(c); c.rd = null; c.subs = null; }
  relMeshes() { const out = []; for (const c of this.relLive) { if (c.rm) out.push(c.rm); if (c.fe) out.push(c.fe); } return out; }
  // a building's collision entry (its damage key 'c' + record), from its footprint's first point's 50 m cell
  entryOf(b) { const p = b.P[0], a = this.grid.get(Math.floor(p[0] / 50) + ',' + Math.floor(p[1] / 50)), dk = 'c' + b.o; return a?.find((e) => e.dk === dk) || null; }
  // the tall groups' levels by distance, worked out again once the camera has moved VIS_MOVE m (Classic; in New mode the
  // render core decides the same, levelsCore). Returns whether it moved. dry: tools/test/lod_parity.py's run of this
  // beside the core's (its own gate, visAtJS; the far sets it would make counted, not made)
  levels(cam, dry = null) {
    const T = this.city.hdr.tile;
    // tall buildings: fewer far away (draw range by height level, the whole group one mesh); near, every height, a
    // mesh per cell (culled each on its own), the roof furniture (its indices last) only nearer still
    const nl = this.levelD.length;
    // (all by distance, at steps of hundreds of metres; a far cell's sectors from 1 km on: worked out again only once the
    // camera has moved VIS_MOVE m, or groups came in, or the shadows changed, #469)
    const at = dry ? 'visAtJS' : 'visAt', va = this[at], moved = !va || va.n !== this.tallGroups.length || va.sh !== this.shadows || (cam.x - va.x) ** 2 + (cam.y - va.y) ** 2 + (cam.z - va.z) ** 2 > VIS_MOVE * VIS_MOVE;
    if (moved) this[at] = { x: cam.x, y: cam.y, z: cam.z, n: this.tallGroups.length, sh: this.shadows };
    const farOf = (c) => { const B = c.box, bx = Math.max(B[0] - cam.x, 0, cam.x - B[3]), by = Math.max(B[1] - cam.y, 0, cam.y - B[4]), bz = Math.max(B[2] - cam.z, 0, cam.z - B[5]); return !!c.fm && bx * bx + by * by + bz * bz > FAR.d * FAR.d; }; // (a cell drawn far: its far copies made, past FAR.d from its box)
    if (moved) for (const g of this.tallGroups) {
      const d = Math.hypot(g.x - cam.x, g.z - cam.z) - T * GROUP * 0.7, near = d <= this.levelD[nl - 1], sh = this.shadows && d < 2500; // (shadow maps reach a few km: no need to draw the far skyline into them)
      // (past FAR.d from the cell's box: its far mesh, farCell; two or more such: the group's far mesh, one draw, farSet)
      let fs = 0, key = ''; for (const c of g.cells) { c.far = near && farOf(c); if (c.far) { fs++; key += c.x + ',' + c.z + ';'; } }
      const one = FAR.set && fs >= 2; if (one && g.faKey !== key) { if (dry) dry.farSet++; else this.farSet(g, g.cells.filter((c) => c.far), key); } /* (dry: the check's run, which must find them made) */
      if (g.fa) { g.fa.visible = one; g.fa.castShadow = sh; }
      for (const c of g.cells) {
        const f = c.fm;
        if (!near) { c.m.visible = false; if (f) f.visible = false; continue; }
        const far = c.far;
        c.m.visible = !far; if (f) f.visible = far && !one;
        if (far) { if (!one) { f.castShadow = sh; this.farRange(f, cam, sh); } continue; }
        (c.m.isCoreDraw ? c.m : c.m.geometry).setDrawRange(0, d > this.furnD ? c.main : c.all); c.m.castShadow = sh;
      }
      for (const f of g.furn) { f.visible = near && d <= this.furnD; f.castShadow = sh; if (f.visible) furnLod(f, cam); } // (its roof furniture's instances, FurnK)
      const ff = near ? 1 : d > this.levelD[0] ? 4 : d > this.levelD[1] ? 3 : 2; if (this.tallFrom.get(g.k) !== ff) { this.tallFrom.set(g.k, ff); this.farVer++; } // (the far city's boxes draw the classes below: farCity.js)
      const lv = g.lvF || g.lv; let n = 0; if (!near) for (let k = 0; k < nl; k++) if (d > this.levelD[nl - 1 - k]) n = lv[nl - 1 - k]; // (lvF: its far copies, once made)
      (g.m.isCoreDraw ? g.m : g.m.geometry).setDrawRange(0, n); g.m.visible = n > 0; g.m.castShadow = sh; g.skyN = n;
    }
    if (moved) for (const t of this.tiles.values()) if (t.furn) for (const f of t.furn) furnLod(f, cam); // (a low tile's roof furniture: its far level too)
    return moved;
  }
  // New mode (#642, draw-side CPU): the same decision by the render core (gfx/core/citylod.inl, LOD_*): the groups, cells
  // and roof furniture sent to it once (and again as their far copies arrive: lodQ), its answer (only what changed since
  // it last answered) written into the records as levels() writes them; the far sets, the far city's classes and the
  // skyline's levels follow from it here as there
  levelsCore(cam) {
    const L = this.core.lod, g = L.gfx, C = this.core.check;
    this.lodSync(L);
    if (C && !C.frames) this.visAtJS = this.visAt && { ...this.visAt }; /* (the check's gate starts where the core's is) */
    const force = !this.visAt; if (C && force) this.visAtJS = null;
    const r = g.cityLod(cam.x, cam.y, cam.z, this.tallGroups.length, this.shadows, force);
    const moved = !!r?.[0];
    if (moved) {
      this.visAt = { x: cam.x, y: cam.y, z: cam.z, n: this.tallGroups.length, sh: this.shadows };
      const ng = r[1], nc = r[2], nf = r[3], G = this.tallGroups, CL = this.lodCells, FL = this.lodFurn; let o = 4 + ng * 4;
      for (let k = 0; k < nc; k++, o += 5) { /* (cells: SG_LOD_C_*) */
        const c = CL[r[o]], f = r[o + 1]; c.far = (f & 1) !== 0; c.m.visible = (f & 2) !== 0; if (c.fm) c.fm.visible = (f & 4) !== 0;
        if (f & 8) c.m.setDrawRange(0, r[o + 2]); if (f & 16) c.fm.setDrawRange(r[o + 3], r[o + 4]);
      }
      for (let k = 0; k < nf; k++, o += 2) { const x = FL[r[o]], f = r[o + 1]; if (f & 4) x.visible = (f & 1) !== 0; x.far = (f & 2) !== 0; } /* (roof furniture: SG_LOD_F_*) */
      o = 4;
      for (let k = 0; k < ng; k++, o += 4) { /* (groups: SG_LOD_G_*, in their order) */
        const gr = G[r[o]], f = r[o + 1], n = r[o + 2], ff = r[o + 3], one = (f & 2) !== 0;
        if (one && f & 16) { let key = ''; const fs = []; for (const c of gr.cells) if (c.far) { key += c.x + ',' + c.z + ';'; fs.push(c); } if (gr.faKey !== key) this.farSet(gr, fs, key); }
        if (gr.fa) gr.fa.visible = one;
        if (this.tallFrom.get(gr.k) !== ff) { this.tallFrom.set(gr.k, ff); this.farVer++; } /* (the far city's boxes draw the classes below: farCity.js) */
        gr.m.setDrawRange(0, n); gr.m.visible = n > 0; gr.skyN = n;
      }
    }
    if (C) this.lodCheck(cam, moved, C);
    return moved;
  }
  /* what the core's levels need, sent: everything once the layer is up (fresh, and with every group forgotten), the
     groups since, the groups whose far copies arrived (lodQ), a low tile's roof furniture as it is made and dropped */
  lodSync(L) {
    const g = L.gfx, T = this.city.hdr.tile, cfg = `${FAR.d}|${FAR.set}`;
    if (L.fresh || cfg !== this.lodCfg) {
      g.lodConfig({ levelD: this.levelD, furnD: this.furnD, farD: Math.min(FAR.d, 1e300), groupR: T * GROUP * 0.7, furnFar: FURN_FAR, visMove: VIS_MOVE, farSet: FAR.set, reset: !!L.fresh });
      this.lodCfg = cfg;
    }
    if (L.fresh) {
      L.fresh = false; this.lodN = 0; this.lodCells = []; this.lodFurn = []; this.lodFree = []; this.lodQ = new Set();
      for (const t of this.tiles.values()) if (t.furn) this.lodTile(t, true);
    }
    const G = this.tallGroups;
    if (FAR_WALLS.draw !== (this.fwDraw ?? true)) { this.fwDraw = FAR_WALLS.draw; for (let i = 0; i < this.lodN; i++) this.farWallsSwap(G[i]); } /* (#642 lod-far: the far lists on or off at run time) */
    for (let i = this.lodN; i < G.length; i++) { const gr = G[i]; gr.lodId = i; for (const c of gr.cells) c.lodId = this.lodCells.push(c) - 1; for (const f of gr.furn) f.lodId = this.lodFurnId(f); this.lodQ.add(gr); }
    this.lodN = G.length;
    for (const gr of this.lodQ) {
      for (const c of gr.cells) { const F = c.fm?.userData.far; g.lodCell(c.lodId, { box: c.box, main: c.main, all: c.all, far: F ? { oE: F.oE, cx: F.cx, cz: F.cz, r: F.r, off: F.off } : null }); }
      for (const f of gr.furn) g.lodFurn(f.lodId, gr.lodId, f.bbL, f.cx, f.cz);
      const lv = gr.lvF || gr.lv; g.lodGroup(gr.lodId, gr.x, gr.z, [lv[0], lv[1], lv[2], lv[3]], gr.cells.map((c) => c.lodId), gr.furn.map((f) => f.lodId));
    }
    this.lodQ.clear();
  }
  /* (#642 lod-far, FAR_WALLS.draw changed) a group's far cells and far set onto their far lists or back onto their near lists:
     their ranges, pieces, programs and the far count the core's levels take (LOD_CELL again) */
  farWallsSwap(g) {
    if (g.cbF == null || !(g.cnF > 0)) return;
    const on = FAR_WALLS.draw; g.cb = on ? g.cbF : g.cbN; g.cn = on ? g.cnF : g.cnN;
    if (g.fa) { const m = g.fa; m.base = g.cb; m.cap = g.cn; m.setDrawRange(0, g.cn); m.farList = on && m.fcells.some((c) => c.fb != null); m.fruns = farRuns(m.fcells); m.partsK = null; this.core.dirty.add(m); }
    for (const c of g.cells) { const m = c.fm; if (!m || c.fb == null) continue; m.base = farB(c); m.cap = farN(c); m.parts = farP(c); m.farList = on; m.userData.far.oE = farN(c); m.partsK = null; m.setDrawRange(0, farN(c)); this.core.dirty.add(m); }
    this.lodQ?.add(g); this.visAt = null;
  }
  lodFurnId(f) { const id = this.lodFree.length ? this.lodFree.pop() : this.lodFurn.length; this.lodFurn[id] = f; return id; }
  /* a low tile's roof furniture to the core's levels (made), or gone from them (dropped) */
  lodTile(t, made) {
    const L = this.core?.lod; if (!L || L.fresh) return; /* (fresh: lodSync sends every tile's) */
    if (made) { for (const f of t.furn) { f.lodId = this.lodFurnId(f); L.gfx.lodFurn(f.lodId, -1, f.bbL, f.cx, f.cz); } return; }
    const ids = []; for (const f of t.furn || []) if (f.lodId >= 0 && this.lodFurn[f.lodId] === f) { ids.push(f.lodId); this.lodFurn[f.lodId] = null; this.lodFree.push(f.lodId); f.lodId = -1; }
    if (ids.length) L.gfx.lodDrop(ids);
  }
  /* tools/test/lod_parity.py: the JavaScript decision (levels, Classic's code) run on the same frame beside the core's,
     its own gate; every field it writes compared with what the core's answer left, then put back */
  lodCheck(cam, movedCore, C) {
    const G = this.tallGroups, rec = [];
    const snap = (o) => { if (o) rec.push([o, o.visible, o.drawRange.start, o.drawRange.count, o.isInst ? o.far : null]); };
    for (const gr of G) { snap(gr.m); snap(gr.fa); for (const c of gr.cells) { snap(c.m); snap(c.fm); } for (const f of gr.furn) snap(f); }
    for (const t of this.tiles.values()) for (const f of t.furn || []) snap(f);
    const far = G.map((gr) => gr.cells.map((c) => !!c.far)), sky = G.map((gr) => gr.skyN), tf = new Map(this.tallFrom), fv = this.farVer;
    const dry = { farSet: 0 }, movedJS = this.levels(cam, dry);
    C.frames++; if (movedJS) C.moved++; if (movedJS !== movedCore) { C.gate++; if (C.ex.length < 12) C.ex.push({ what: 'gate', js: movedJS, core: movedCore }); }
    let bad = dry.farSet; if (dry.farSet && C.ex.length < 12) C.ex.push({ what: 'farSet', n: dry.farSet });
    for (const [o, v, s0, n0, fa] of rec) {
      const why = []; if (o.visible !== v) why.push('visible'); if (o.drawRange.start !== s0 || o.drawRange.count !== n0) why.push('range'); if (o.isInst && o.far !== fa) why.push('far');
      C.records++; if (o.visible) C.shown++;
      if (why.length) { bad++; if (C.ex.length < 12) C.ex.push({ kind: o.kind, why: why.join(','), js: [o.visible, o.drawRange.start, o.drawRange.count, o.far], core: [v, s0, n0, fa] }); }
      o.visible = v; o.setDrawRange(s0, n0); if (o.isInst) o.far = fa;
    }
    G.forEach((gr, i) => { gr.cells.forEach((c, k) => { if (!!c.far !== far[i][k]) { bad++; if (C.ex.length < 12) C.ex.push({ what: 'cell far', g: i }); } c.far = far[i][k]; }); if (gr.skyN !== sky[i]) { bad++; if (C.ex.length < 12) C.ex.push({ what: 'skyN', g: i }); } gr.skyN = sky[i]; });
    let tfd = 0; for (const [k, v] of this.tallFrom) if (tf.get(k) !== v) tfd++; if (tf.size !== this.tallFrom.size) tfd++;
    if (tfd) { bad += tfd; if (C.ex.length < 12) C.ex.push({ what: 'tallFrom', n: tfd }); }
    this.tallFrom = tf; this.farVer = fv;
    C.diff += bad;
  }
  update(dt, cam) {
    if (!cam) return;
    this.cwSync();
    this.camAt = cam; const q = this.w.cam?.quaternion; this.camDir = q ? [-2 * (q.x * q.z + q.w * q.y), -(1 - 2 * (q.x * q.x + q.y * q.y))] : null; // (where it looks, on the ground: tallRank)
    const H = this.city.hdr, T = H.tile;
    // the frame's share of streaming (frameBudget.js, #406): the tall groups' arrivals first, then the low tiles and far
    // copies with what's left (each still a unit of work at least). Under the test stepper the old fixed ms (3 or 5, the
    // tall groups' 4), which its loops turn into fixed units a step.
    const fixed = this.qn === 'low' || this.qn === 'medium' ? 3 : 5, work = this.tallQ?.length || this.tallJob || this.tallArr?.length || this.lowArr?.length || this.queue?.length || this.cwTiles?.size || this.farQ?.length || this.farDone?.length || this.farBusy || this.refiner.jobs.length;
    const end = performance.now() + (work ? grant('city', fixed + 4) : fixed), left = () => Math.max(0.5, end - performance.now());
    // tall buildings' levels by distance (levels; New mode: the render core's, levelsCore)
    const moved = this.core?.lod ? this.levelsCore(cam) : this.levels(cam);
    if (this.relD) this.relStream(cam, moved, STEP.on ? Infinity : Math.min(2, left())); // (the buildings' relief near the camera)
    if (this.signs?.on) this.signs.update(cam, STEP.on ? Infinity : Math.min(1, left())); // (street signs and gantries near the camera; the signs' night light)
    if (moved && this.skyOn) this.skyUpdate(); // (the far groups in their blocks' meshes: their own hidden)
    else if (this.skyOn && (this.skyWant || performance.now() >= (this.skyAt || 0))) this.skySchedule(performance.now()); // (a block's turn to be made (again), when nothing moved: skySchedule)
    if (this.skyOn) this.skyUpload(SKY_SLICE); // (the skyline blocks' uploads, a slice a frame)
    if (this.skyCQ?.length) this.skyStep(STEP.on ? Infinity : SKY_MS); // (the far groups' copies)
    if (this.coreFreeQ?.length) this.coreFreeQ = this.coreFreeQ.filter((g) => { if (g.skyGen) return true; g.m.geo.free = true; return false; }); // (New mode: farFree's)
    if (this.skyFreeQ?.length) this.skyFreeQ = this.skyFreeQ.filter(([g, a]) => { if (g.skyGen || a.updateRanges.length) return true; a.array = new a.array.constructor(0); return false; }); // (freed once its copy is made and three has uploaded what farPut wrote: its ranges cleared then)
    if (this.far) this.far.update(cam, STEP.on ? Infinity : Math.min(1.5, left()), this.farVer); // (the far city: what each tile draws, its meshes made nearest first)
    if (this.tallQ?.length || this.tallJob || this.tallArr?.length) this.tallStep(STEP.on ? 4 : left()); // (the tall groups left till after the start: first, the skyline)
    // low tiles: plan every ~100 m of camera movement, build one tile at a time (a few ms a frame)
    const R = this.lowR;
    if (!this.lastPlan || Math.hypot(cam.x - this.lastPlan.x, cam.z - this.lastPlan.z) > 100) {
      this.lastPlan = { x: cam.x, z: cam.z }; this.farMoved = true;
      const want = [];
      for (const t of this.tiles.values()) {
        if (!t.nLow) continue;
        const [cx, cz] = this.tileCentre(t.i, t.j), d = Math.max(0, Math.hypot(cx - cam.x, cz - cam.z) - T * 0.7);
        if (d < R) { if (!t.low && !t.arr) want.push([d, t]); }
        else if (d > R + 600 && (t.low || t.st || t.arr)) this.dropLow(t);
      }
      this.queue = want.sort((a, b) => a[0] - b[0]).map((w) => w[1]);
    }
    const budget = STEP.on ? fixed : left();
    const LY = this.w.layout, ready = LY ? (t) => { const [cx, cz] = this.tileCentre(t.i, t.j); return LY.readyIn(cx - T / 2 - 40, cz - T / 2 - 40, cx + T / 2 + 40, cz + T / 2 + 40); } : null;
    if (this.lowArr?.length) this.lowArrived(STEP.on ? Infinity : left()); // (the tiles back from the workers, made on a step: lowArriveGen)
    if (this.cwTiles?.size) this.lowAdvance(); // (the tiles in the workers a step on, whether or not they're still wanted first)
    if (LY?.needIn) { const bx = []; for (const t of this.queue) { if (t.low || t.job) continue; const [cx, cz] = this.tileCentre(t.i, t.j); bx.push([cx - T / 2 - 40, cz - T / 2 - 40, cx + T / 2 + 40, cz + T / 2 + 40]); if (bx.length === NEED_TILES) break; } LY.needIn(bx); } // (the next tiles' chunks meshed fine first: layout/runtime.js prio, #475)
    let go = true; if (LY && this.queue.length && !this.queue[0].low) { // (a baked layout chunk not in yet under the next tile: the first tile whose ground is ready first, #294)
      const k = this.queue.findIndex((t) => t.st || t.job || (ready(t) && (!this.lines || this.lines.get(t)))); if (k < 0) go = false; /* (and its building lines in: TileLines; or one already in a worker) */ else if (k > 0) this.queue.unshift(...this.queue.splice(k, 1)); }
    this.lowCan = go && this.queue.length > 0; // (a low tile that could be sent now: tallMine)
    while (go && this.queue.length) {
      const t = this.queue[0];
      if (t.low || t.arr) { this.queue.shift(); continue; }
      // (in the stream pool's workers, a few tiles at once (under the test stepper its code in place, one); without them on
      // the page, a step's share at a time: a tile half built in a worker then is built again here)
      if (!t.st && this.cw()) { this.lowFill(ready); break; }
      for (const b of [...(this.cwTiles || [])]) this.lowCancel(b);
      if (this.buildLowStep(t, budget)) this.queue.shift();
      break;
    }
    if (!this.queue.length && this.refiner.jobs.length) this.refiner.step(STEP.on ? Infinity : 1, STEP.on ? 2 : Infinity); // (the low tiles first; then a huge footprint's boxes, a millisecond a frame)
    if (this.farBusy) this.farArrive(); // (far copies back from the worker: finished a few a frame, after the low tiles)
    if (!this.queue.length || (this.cwL && !this.cwL.inline)) { this.farDrain(STEP.on ? fixed : left()); if (!this.farQ || this.farMoved || this.farNew) { this.farPlan(cam); this.farMoved = this.farNew = false; } this.farStep(STEP.on ? fixed : left()); } // (each with what's left of the share) // (farNew: a group built since, its jobs queued now, #403) // (then the far copies: farStep)
    if (work) spent('city');
    const k = this.w.lightsK ?? (this.w.night ? 1 : 0), ek = 1.6 * Math.min(1, k / 0.12); if (this.mat) this.mat.emissiveIntensity = this.fmat.emissiveIntensity = ek; else this.core.emissiveK = ek; // (buildings.js updateBuildingLights: which windows, by hour; New mode: the layer's parameter)
  }
  // Occlusion culling near the ground (occlusion.js): the building meshes behind the nearest buildings taken off the
  // camera's layers for this frame (still in the shadow maps). With the frame's final camera, right before it's drawn
  // (main.js; not from update(): traffic calls that before the camera has moved for the frame).
  occlude(cam, renderer) {
    if (renderer) shadowsSeeOccluded(renderer);
    const hid = this.occHidden || (this.occHidden = []), W = this.w;
    for (const m of hid) if (m.isCoreDraw) m.occ = false; else m.layers.set(0); // (a cell mesh and its roof furniture each tested and hidden on its own; New mode: a record's occ, the layer's visibility)
    hid.length = 0;
    const S = this.occStats || (this.occStats = { on: false, cands: 0, occluders: 0, corners: 0, pixels: 0, tested: 0, hidden: 0, tris: 0, ms: 0 });
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements, x = e[12], y = e[13], z = e[14];
    S.on = OCC.on && y - W.heightAt(x, z) < OCC.h;
    if (!S.on) { S.cands = S.occluders = S.corners = S.pixels = S.tested = S.hidden = S.tris = S.ms = 0; return; }
    const t0 = performance.now(), B = this.occBuf || (this.occBuf = new OcclusionBuffer());
    B.begin(cam);
    // the occluders of the tiles within r: in front of the camera, standing undamaged (destruction.js), drawn
    const fx = -e[8], fy = -e[9], fz = -e[10], H = this.city.hdr, T = H.tile, R = OCC.r, ds = W.destruct?.states;
    const C = this.occCand || (this.occCand = []); C.length = 0;
    for (let i = Math.floor((x - R - H.x0) / T); i <= Math.floor((x + R - H.x0) / T); i++) for (let j = Math.floor((z - R - H.z0) / T); j <= Math.floor((z + R - H.z0) / T); j++) {
      const t = this.tiles.get(i + ',' + j); if (!t) continue;
      for (const L of [t.occ, t.occL]) if (L) for (const o of L) {
        const dx = o.x - x, dy = o.y - y, dz = o.z - z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > R * R || dx * fx + dy * fy + dz * fz < -o.r || !o.m?.visible || !o.m.parent || ds?.has(o.dk)) continue;
        const b = o.b, bx = x - b[0], bz = z - b[1]; // (the camera in the building, or within a metre of its walls: its walls don't hide anything from it)
        if (y < b[6] && Math.abs(bx * b[2] + bz * b[3]) < b[4] && Math.abs(-bx * b[3] + bz * b[2]) < b[5]) continue;
        o.s = o.a / Math.max(d2, 1); C.push(o);
      }
    }
    C.sort((a, b) => b.s - a.s);
    const st = B.stats;
    for (let k = 0; k < C.length && k < OCC.max * 2 && st.occluders < OCC.max && st.corners < OCC.corners; k++) { const o = C[k]; B.box(o.x, o.y, o.z, o.ux, o.uz, o.hl, o.hw, o.hh); }
    // the building meshes being drawn: hidden where wholly behind them
    let tris = 0;
    const test = (m) => {
      if (!m.visible || !B.hidden(worldBounds(m))) return;
      if (m.isCoreDraw) { m.occ = true; hid.push(m); tris += Math.min(m.cap, m.drawRange.count) / 3; return; }
      m.layers.set(OCC_LAYER); hid.push(m);
      const g = m.geometry; tris += (Math.min(g.index ? g.index.count : g.attributes.position.count, g.drawRange.count) / 3) * (m.isInstancedMesh ? m.count : 1);
    };
    for (const g of this.tallGroups) { test(g.m); if (g.fa) test(g.fa); for (const c of g.cells) { test(c.m); if (c.fm) test(c.fm); } for (const f of g.furn) test(f); } // (the roof furniture's instances: their own boxes, FurnK.mesh)
    for (const t of this.tiles.values()) { if (t.meshes) for (const m of t.meshes) test(m); if (t.furn) for (const f of t.furn) test(f); }
    for (const c of this.relLive) { if (c.rm) test(c.rm); if (c.fe) test(c.fe); if (c.sg?.m) test(c.sg.m); } // (the buildings' relief, its fire escapes, its shops' signs)
    Object.assign(S, { cands: C.length, occluders: st.occluders, corners: st.corners, pixels: st.pixels, tested: st.tested, hidden: st.hidden, tris, ms: performance.now() - t0 });
  }
  // flight_perf's lateness (#475): the low tiles with buildings nearer than D m to (x, z) (the plan's measure: update) not
  // built yet
  lateLow(x, z, D) { const T = this.city.hdr.tile; let n = 0; for (const t of this.tiles.values()) { if (!t.nLow || t.low) continue; const [cx, cz] = this.tileCentre(t.i, t.j); if (Math.hypot(cx - x, cz - z) - T * 0.7 < D) n++; } return n; }
  // everything near the camera built (the loading screen waits for this on the first frames)
  get ready() { return !this.lowArr?.length && (!this.queue.length || this.queue.every((t) => !!t.low)); }
  info() {
    let lowTris = 0, lowTiles = 0, lowMeshes = 0; for (const t of this.tiles.values()) if (t.meshes?.length) { lowTris += t.tris; lowTiles++; lowMeshes += t.meshes.length; }
    let occT = 0, occL = 0; for (const t of this.tiles.values()) { occT += t.occ?.length ?? 0; occL += t.occL?.length ?? 0; }
    return { tall: this.stats.tall, tallTris: this.stats.tris, farTris: this.farStats.tris, tallMeshes: this.tallMeshes.length, lowTiles, lowMeshes, lowTris, msTall: this.msTall, occluders: { tall: occT, low: occL } };
  }
}
const W_SHADOW = (W) => W.qBase === 'high';
const NEED_TILES = 2; // (the low tiles next in line whose layout chunks are asked for first: update)

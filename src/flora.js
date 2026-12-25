// Vegetation, rocks and ground cover.
//  - Trees are built from alpha-tested cards textured with a photographic foliage atlas (assets/flora/foliage_*.webp,
//    assembled offline by tools/flora/build_atlas.py from CC0 Poly Haven leaf / twig / grass scans): spruce sprays,
//    leaf clusters, palm fronds, bark. Several variants and age classes per species, colour-varied per instance.
//  - Foliage shading: crown ambient occlusion baked into vertex colours (dark inside / underneath), light transmitted
//    through backlit leaves, trunk sway plus branch-tip flutter in the wind.
//  - Placement is streamed in 275 m cells around the camera from a deterministic candidate sequence:
//    cells near the camera evaluate all candidates (dense forest), far cells only the first few (a sparse
//    subset of the same trees), so nothing pops when a cell goes dense. Works on the endless outer tiles too.
//    Forest structure: clumps and clearings, smaller trees and shrubs at the edges, species zoned by altitude,
//    riparian trees along water, hedgerows around fields, lone field trees, palms along beaches, fallen logs.
//  - The cells and what is drawn of them are kept in compiled code (kern/grove.h through groveK.js), the plants in them made there too
//    (kern/woods.h through woodsK.js; the stream workers make most). This file has the plants' models, says how far each quality's trees go, and
//    hands out the cells to make. Drawn by gfx/layers/flora.js: the models near the camera, then octahedral impostors (every variant pictured
//    from up to 64 directions over the hemisphere, colour and normals, blended between the nearest views and lit like the models).
//  - Ground cover: photo grass tufts, flowers, ferns under the trees / desert scrub in a ring around the camera.
// All generation is time-sliced (a few ms per frame) so streaming never hitches, even on a tablet.
//
// API for other systems (e.g. real-world land use):
//   flora.setForestMask(fn, bare?)  fn(x, z) -> 0..1 forest density (null: back to the built-in noise / world.forestAt);
//                            bare(x, z) -> true where nothing at all grows (a city's pavements)
//   flora.addTrees(list)     [{ x, z, kind?: 'conifer'|'broadleaf'|'palm'|'shrub'|..., scale? }] extra trees
//   flora.clearTrees()       remove everything added with addTrees
import * as THREE from 'three';
import { Place } from './place.js';
import { STEP, slice } from './stepClock.js';
import { grant, spent } from './frameBudget.js';
import { mulberry32 } from './noise.js';
import { CELL, OPEN_C, WoodsK, woodsOf, fit, sift, siftTufts } from './woodsK.js';
import { GroveK, LawnK } from './groveK.js';
import { WorldK } from './worldK.js';
import { AT, REG, biome } from './floraBiome.js';
import { coverForms, plantModel } from './plantModels.js';
import { KEEP_PARTS } from './airportGround.js';
import { Lanes } from './pool.js';
import { floraWorker } from './floraWork.js';
import { isShared, shareable, canShare } from './ground.js';
import { FarCanopy, loadCanopy } from './farCanopy.js';
import { loadStreetTrees, cellTrees } from './streetTrees.js';
import { SIDE } from './squares.js';

const V3 = THREE.Vector3;
const CANOPY_R = 2700; // (m) Low: the far canopy (farCanopy.js) takes over from the trees here, just past the dense ring (2.5 km): past it a cell has only 40 of 450 trees and the forest read as bare ground (#513)
// (was 1.5 km with the dense ring at 1.3 km: from 400-700 m up, the usual cruise, nearly all the ground in view is past
// 1.5 km, so the trees seemed to arrive only once the plane was nearly over them while the buildings stood to the
// horizon; streaming wasn't late, the ring was short. At 2.5 km, over Central Park from 650 m: 18.7k -> 41.4k trees, 14.2k
// -> 25.7k impostors drawn; flying at Mac 4x with a tablet-speed worker the 2.5 km ring is dense ~12 s after arriving)
// (m) a city's street trees (streetTrees.js) reach this far whatever the tier: past the trees' own reach (Low: CANOPY_R) cells
// with only them (genCellData cell.only), to cover the detailed ground's edge (layout fine 0.9 km, loaded 2.5 km) and
// the far canopy (it has the parks and woods, not the streets)
const STREET_R = 2500;
// the share of a cell's street trees in its far (sparse) layer, as its own trees have T.base of T.cand: all of them in a
// dense cell (nearer than T.dense), a third farther (a random third: the bake shuffles each cell's)
const STREET_FAR = 1 / 3;

// cand: candidates per dense cell, base: per far cell, dense / far: radii (m), lo: model -> impostor distance,
// models: most full models at once (lo shrinks to it: kern/grove.h reach),
// near: the detailed (and, with shadows, shadow-casting) model's radius (Low: 0, every model drawn plain in one draw a
// variant, no shadows to cast; Medium+ the near trees have twigs and layered crowns, tools/models/plants.mjs), budget: ms per frame, oct: impostor views per axis, cs: px per view
const TIER = {
  low: { cand: OPEN_C, base: 40, dense: 2500, far: 12000, lo: 150, near: 0, budget: 2, oct: 4, cs: 64, atlas: 1024 },
  medium: { cand: 1000, base: 60, dense: 2000, far: 13000, lo: 170, near: 50, budget: 3, oct: 6, cs: 48, atlas: 1024 },
  high: { cand: 2000, base: 150, dense: 3200, far: 16000, lo: 500, models: 5000, near: 160, budget: 5, oct: 8, cs: 80, atlas: 2048 },
  ultra: { cand: 2800, base: 240, dense: 4200, far: 19000, lo: 700, models: 9000, near: 220, budget: 7, oct: 8, cs: 112, atlas: 2048 },
};
const GRASS = { low: null, medium: { R: 45, per: 1 / 1.2, cap: 9000, agl: 120 }, high: { R: 110, per: 1 / 0.55, cap: 110000, agl: 200 }, ultra: { R: 150, per: 1 / 0.4, cap: 240000, agl: 260 } };

// ---------------------------------------------------------------- photographic foliage atlas
const ATLASES = {};
function foliageAtlas(size) {
  if (ATLASES[size]) return ATLASES[size];
  const tex = new THREE.Texture();
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 8;
  const A = (ATLASES[size] = { tex, ready: false });
  if (typeof Image === 'undefined') return A;
  const img = new Image(); img.decoding = 'async';
  /* (unpacked away from the page, its leaves' clear edges as they are: handed over as an image it was unpacked again, on the page, at its upload) */
  const have = (im) => { tex.image = im; tex.needsUpdate = true; A.ready = true; };
  img.onload = () => { if (typeof createImageBitmap !== 'function') have(img); else createImageBitmap(img, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).then(have, () => have(img)); };
  img.onerror = () => { tex.image = fallbackAtlas(); tex.needsUpdate = true; A.ready = true; };
  img.src = new URL(`../assets/flora/foliage_${size}.webp`, import.meta.url).href;
  return A;
}
// started by main.js while the hangar is being built, so the picture is decoded long before the first flight starts
// (not at import: it would share the connection with the game's code and hold up the start)
export const preloadFoliage = () => foliageAtlas(typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 1024 : 2048);
// if the atlas can't be loaded (offline before it was ever cached): blotchy silhouettes, so trees still read as trees
function fallbackAtlas() {
  const S = 512, k = S / AT, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), r = mulberry32(7);
  for (const [name, [x, y, w, h]] of Object.entries(REG)) {
    const bark = name.includes('bark'), col = name === 'white' ? '#fff' : name === 'birchbark' ? '#ddd8cc' : bark ? '#5a4a3c' : '#4d6b2e';
    g.fillStyle = col;
    if (bark || name === 'white') { g.fillRect(x * k, y * k, w * k, h * k); continue; }
    for (let i = 0; i < 60; i++) { g.beginPath(); g.arc((x + w * (0.15 + r() * 0.7)) * k, (y + h * (0.2 + r() * 0.6)) * k, Math.min(w, h) * k * (0.04 + r() * 0.06), 0, 7); g.fill(); }
  }
  return cv;
}

// ---------------------------------------------------------------- biomes

// ---------------------------------------------------------------- the trees round the camera
let lastFlora = null;
// (tests: a Flora still held by this module, tools/test/restart.js worldHolds)
export const floraHeld = () => lastFlora != null;
// flora's cells in the stream pool (fw): cells a job, jobs at once; ?floraworker=0: all on the page
const FW_BATCH = 16, FW_JOBS = 2, GW_BATCH = 32, FW_ON = !(typeof location !== 'undefined' && /[?&]floraworker=0\b/.test(location.search || ''));

// Flora's fixed trees per cell (addTrees'), with a city's street trees decoded into it the first time a cell asks: the survey's (streetTrees.js), and, where
// the new ground has its own (Q: squares.js, kern/parts.h, in pits its streets were laid out with), those instead
class Extra extends Map {
  constructor() { super(); this.far = new Map(); this.Q = null; } // (far: how many of a cell's street trees are in the far layer too)
  get(k) { let a = super.get(k); if (a === undefined && (this.S || this.Q) && this.vars) { a = this.S && cellTrees(this.S, k, this.vars); if (this.Q) a = this.planted(k, a || []); a = a?.length ? a : null; super.set(k, a); if (a) this.far.set(k, Math.ceil(a.length / 4 * STREET_FAR)); } return a || undefined; }
  clear() { super.clear(); this.far.clear(); }
  planted(k, was) {
    const { Q, vars } = this, a = [], [i, j] = k.split(',').map(Number), T = Q.trees(i * CELL, j * CELL, (i + 1) * CELL, (j + 1) * CELL); for (let n = 0; n < was.length; n += 4) if (!Q.parted(was[n], was[n + 1])) a.push(was[n], was[n + 1], was[n + 2], was[n + 3]);
    const mine = []; for (let n = 0; n < T.length; n += 5) { const h = T[n + 4], of = vars[String.fromCharCode(T[n + 3])], L = Array.isArray(vars) ? vars : of?.length ? of : vars.m, V = L[h % L.length]; mine.push([h * 7919 % 65521, T[n], T[n + 1], T[n + 2] / V.model.H, V.idx]); }
    /* (in no order of place: a cell's first ones are what is seen of it from far) */ for (const t of mine.sort((p, q) => p[0] - q[0])) a.push(t[1], t[2], t[3], t[4]); return a;
  }
}
export class Flora {
  constructor(world) {
    lastFlora = this; this.over = false; // (its World's: gone with that, not when another is made, for the tests go back to an earlier one)
    const t0 = performance.now();
    this.w = world; this.group = new Place('flora'); world.group.add(this.group); // (the group: shown or not, for all of it)
    const W = world, loc = W.loc, r = mulberry32(loc.seed * 3 + 11);
    this.T = TIER[W.qName] || TIER.medium; this.perfLevel = 0;
    // the far forest canopy (farCanopy.js, #513): past CANOPY_R (Low) or the tier's own reach, from the place's bake; in
    // the page only (the Node worlds keep the trees' reach as it was)
    this.canopy = null;
    if (typeof process === 'undefined' && W.real && loc.id) {
      loadCanopy(loc.id).then((d) => { if (d && !this.over) this.canopy = new FarCanopy(W, d, W.qName === 'low' ? CANOPY_R : this.T.far); });
    }
    this.atlas = foliageAtlas(this.T.atlas); this.rockTex = W.detailU.rD.value;
    this.mask = null; this.extra = new Extra(); this.exFar = this.extra.far; this.extraN = 0;
    // species variants
    this.keep = KEEP_PARTS; this.woods = null; // (kern/woods.h: the airport's rectangles; what makes the cells here: grown)
    // real places borrow a biome (realworld.js); a city has its own (its street trees' species)
    this.q = Math.max(0, ['low', 'medium', 'high', 'ultra'].indexOf(W.qName)); this.bid = loc.city ? 'city' : loc.flora ? loc.flora.biome : loc.id;
    this.groups = biome({ ...loc, id: this.bid, snowline: loc.flora ? loc.flora.snowline : loc.snowline, q: this.q }); this.vars = [];
    for (const gr of this.groups) {
      gr.vars = [];
      for (let v = 0; v < gr.variants; v++) {
        // (kept as models: plantModels.js. near: the detailed one, by the camera, from Medium up; far: the plain one; a picture of it past that)
        const P = plantModel(loc.id, gr.at, v, this.q), [x, y, z, R] = P.near.ball;
        const V = { idx: this.vars.length, sp: gr.sp, age: P.age, model: P, rock: P.rock, hit: P.hit, cast: !P.rock && !P.small, small: P.small || P.rock, near: P.near, far: P.far, bR: R * 1.02, bC: new V3(x, y, z) };
        gr.vars.push(V); this.vars.push(V);
      }
    }
    this.kinds = {}; for (const gr of this.groups) if (gr.kind) this.kinds[gr.kind] = gr;
    // a city's street trees (page only, as the far canopy: the Node worlds keep their trees as they were); once in, every
    // cell made again with them
    this.street = null;
    // (the street species' variants by age: streetTrees.js picks one by the trunk's girth)
    const sv = { y: [], m: [], o: [] }; for (const gr of this.groups) if (gr.street) for (const V of gr.vars) sv[V.age === 'o' ? 'o' : V.age === 'y' ? 'y' : 'm'].push(V);
    if (typeof process === 'undefined' && W.real && loc.id && this.kinds.broadleaf) loadStreetTrees(loc.id).then((S) => {
      if (!S || this.over) return;
      this.street = S; this.extra.vars = sv.m.length ? sv : this.kinds.broadleaf.vars; this.extra.S = S; this.extra.clear();
      this.grove.street(new Set([...S.at.keys(), ...this.parted()])); this.grove.redo(-Infinity, -Infinity, Infinity, Infinity); this.wantAt = null;
    });
    if (W.squares?.index.p?.length) { this.extra.Q = W.squares; this.extra.vars = sv.m.length ? sv : this.kinds.broadleaf.vars; W.squares.planted.push((...b) => this.plant(...b)); }
    // the impostor atlas's size: every variant from oct x oct directions, cells of impCell px, impGX x impGY variants
    // (gfx/layers/flora.js pictures them, and sets captured and rockCaptured)
    const NV = this.vars.length, N = (this.oct = this.T.oct), maxT = Math.min(W.renderer.capabilities.maxTextureSize, 8192);
    let cs = this.T.cs, gx = Math.ceil(Math.sqrt(NV)), gy = Math.ceil(NV / gx);
    while (Math.max(gx, gy) * N * cs > maxT && cs > 32) cs /= 2;
    this.impGX = gx; this.impGY = gy; this.impCell = cs; this.impW = gx * N * cs; this.impH = gy * N * cs; this.captured = this.rockCaptured = false;
    this.grove = new GroveK(this.vars.map((V) => ({ R: V.model.R, H: V.model.H, bR: V.bR, bY: V.bC.y, hit: V.hit, small: V.small })), { reach: Math.max(this.T.far, STREET_R), lo: this.T.lo, near: this.T.near, models: this.T.models, tile: W.size / 4 }); // (tile: tiles.js TerrainTiles, made after this)
    this.band = Math.min(40, this.T.lo * 0.15); // (m: the models' change to the impostors is spread over)
    this.wantAt = null; this.cellMs = 1; this.tileSet = new Set(); this.tilesDirty = true; this.felled = new Map();
    this.cover = new GroundCover(this);
    // a baked layout chunk's surface arrived (#294): its cells' trees generated again on it (on its heights,
    // off its paving), the old ones drawn until then
    W.layout?.onActive((b) => { if (this.over) return; this.grove.redo(b.x0, b.z0, b.x1, b.z1); if (W.squares?.here(b.x0 + 1, b.z0 + 1)) this.cover?.lawn?.redo(b.x0, b.z0, b.x1, b.z1); }); /* (the grass: on the new roads' ground, whose streets aren't where the old net has them) */
    this.buildMs = performance.now() - t0;
  }
  // how far the models reach now (m)
  get reach() { return this.grove.cut; }
  // still at it: cells to make, or something to draw again
  get busy() { return this.grove.left() > 0 || this.grove.busy || this.tilesDirty; }
  // (the tests and the diagnostics: a copy of every cell, by 'i,j')
  get cells() { return new Map([...this.grove.cells()].map((c) => [c.key, c])); }

  // ------------------------------------------------ forest map
  // 0..1 how much forest grows at x,z: an injected mask (real land use), the terrain's own forest map, or noise
  forestAt(x, z) {
    if (this.mask) { const v = this.mask(x, z); if (v != null) return v; }
    return this.w.forestAt(x, z);
  }
  // (sharp: a city's mask is traced tree by tree from the photo, parktrees.py: each tree reads it where it stands, not
  // from the cell's 23 m grid, so a line of trees along a path stays on the path's edge and a lawn stays open)
  setForestMask(fn, bare = null) { this.mask = fn || null; this.bare = bare; this.sharp = !!(fn && this.w.loc.city); this.woods = null; this.reset(); } // bare(x, z): nothing grows there (a city's pavements)
  // the cells the new ground's squares with trees of their own reach into; and those of one that came in made again (squares.js planted)
  parted() { const p = this.w.squares?.index.p || [], K = new Set(); for (let n = 0; n < p.length; n += 2) for (let i = Math.floor(p[n] * SIDE / CELL); i * CELL < (p[n] + 1) * SIDE; i++) for (let j = Math.floor(p[n + 1] * SIDE / CELL); j * CELL < (p[n + 1] + 1) * SIDE; j++) K.add(i + ',' + j); return K; }
  plant(x0, z0, x1, z1) { if (this.over || !this.extra.vars) return; for (let i = Math.floor(x0 / CELL); i * CELL < x1; i++) for (let j = Math.floor(z0 / CELL); j * CELL < z1; j++) { const k = this.key(i, j); this.extra.delete(k); this.extra.far.delete(k); } this.grove.redo(x0, z0, x1, z1); this.wantAt = null; }
  // extra trees from outside (e.g. OpenStreamMap): [{ x, z, kind?, scale? }]
  addTrees(list) {
    for (const t of list) {
      const gr = this.kinds[t.kind] || this.kinds.broadleaf || this.kinds.conifer || this.groups[0], key = this.key(Math.floor(t.x / CELL), Math.floor(t.z / CELL));
      let a = this.extra.get(key); if (!a) this.extra.set(key, (a = []));
      a.push(t.x, t.z, t.scale || 0.8 + ((t.x * 7.13 + t.z * 3.7) % 1 + 1) % 1 * 0.4, gr.vars[Math.abs(Math.floor(t.x * 13 + t.z * 7)) % gr.vars.length].idx); this.extraN++;
      const x = Math.floor(t.x / CELL) * CELL, z = Math.floor(t.z / CELL) * CELL; this.grove.redo(x + 1, z + 1, x + CELL - 1, z + CELL - 1);
    }
    this.wantAt = null;
  }
  clearTrees() { this.extra.clear(); this.extraN = 0; this.reset(); }
  reset() { this.grove.clear(); this.felled.clear(); this.wantAt = null; }

  // ------------------------------------------------ placement
  key(i, j) { return i + ',' + j; }
  // what makes cells here (woodsK.js, over the page's ground), told of the place again once its trees' mask or grass is
  grown() { return (this.woods ||= new WoodsK(woodsOf(this))); }
  // nothing grows at (x, z), as only the page can say: a plaza, a stunt site, a marina's foot (bare), or a mapped river within m; null: no such place here
  barred(m) { const real = this.w.real, rivers = !!real?.riverHash?.size, bare = this.bare; return bare || rivers ? (x, z) => !!(bare && bare(x, z)) || (rivers && real.waterAt(x, z, m) != null) : null; }
  // c: what the grove asked for (groveK.js cellAt), made here
  genCell(c) { this.take(c.k, 0, this.grown().cell(WorldK.of(this.w), c, c.dense, this.extra.get(c.key), this.exFar.get(c.key), this.tileOf(c)), c.dense, c.only); }
  // a cell's trees as they were made, less those that can't stand there
  take(k, job, o, dense, only) { const Q = this.w.squares; if (Q && o) fit(Q.E, o, (this.sizes ||= Float32Array.from(this.vars.flatMap((V) => (V.rock ? [0, 0] : [V.model.R, V.model.H]))))); return this.grove.put(k, job, sift(o, this.barred(16), this.T, dense), dense, only); }
  // ---- cells in the stream pool (floraWork.js: the page's own code, kern/woods.h). At a real place, cross-
  // origin isolated, in play (under the test stepper every cell on the page, as before); a cell well inside the core
  // (the worker's ground: past it, NaN). FW_BATCH cells a job, FW_JOBS jobs at once. ?floraworker=0: all on the page.
  fw() {
    const W = this.w;
    if (this.fwL !== undefined) return this.fwL;
    this.fwL = null;
    if (!FW_ON || typeof Worker === 'undefined' || !W.real || !W.roadHash || !isShared(W.ground?.Hh) || !canShare()) return null;
    try {
      this.fwL = new Lanes('flora', false, floraWorker, (d, L) => this.fwReply(d, L)); this.fwId = 0; this.fwBusy = new Map(); this.fwDone = [];
      // (World.roadHash's arrays and the mapped forests' raster into shared memory, once: posted to each lane, nothing copied)
      const sh = (a) => { if (isShared(a)) return a; const b = shareable(a.constructor, a.length); b.set(a); return b; };
      W.roadHash.start = sh(W.roadHash.start); W.roadHash.d = sh(W.roadHash.d);
      if (this.mask && W.real.cover) W.real.cover.d = sh(W.real.cover.d);
    } catch (e) { console.warn('[flora worker]', e); this.fwL = null; }
    return this.fwL;
  }
  // the lanes given up (what's in them made on the page again)
  fwStop() { this.cover?.lawn?.backAll(); this.fwL?.stop(); this.fwL = null; if (this.grove.p) this.grove.backAll(); this.fwBusy?.clear(); if (this.fwDone) this.fwDone.length = 0; }
  // a lane's first job: what the cells read (init), then the ground and the layout's active chunks
  fwPrep(L) {
    if (L.st.init) return; L.st.init = true;
    L.postMessage(this.fwInit()); L.st.g = this.fwL.pool.groundTo(L.W, this.w); // (the ground: the worker's one, posted once a worker, pool.js)
  }
  // (and tools/test/jobs/floraworker.js's own worker)
  fwInit() { return { type: 'init', m: woodsOf(this) }; }
  // a cell the worker can make: in the core (its fine and coarse grids are the worker's), or past it on a built outer
  // tile (pool.js sends those too); one reaching onto a tile not built yet comes back (fwNo) and is made here
  fwFits(c) { return this.tileOf(c) !== undefined; }
  // cells to a free lane (false: none free)
  fwSend(cs) {
    const L = this.fwL.claim('flora', FW_JOBS); if (!L) return false;
    this.fwPrep(L);
    const id = ++this.fwId; for (const c of cs) this.grove.sent(c.k, id);
    this.fwBusy.set(id, { L });
    L.postMessage({ type: 'cells', id, cells: cs.map((c) => ({ k: c.k, ci: c.ci, cj: c.cj, d: c.d, dense: c.dense, only: c.only, extra: this.extra.get(c.key) || null, exFar: this.exFar.get(c.key) ?? null })) });
    return true;
  }
  fwReply(d, L) {
    if (d.dead) { console.warn('[flora worker]', d.why); this.fwStop(); return; }
    const b = this.fwBusy.get(d.id); if (!b) return; this.fwBusy.delete(d.id); this.fwL?.release(b.L);
    if (d.err) { console.warn('[flora worker]', d.err); this.fwStop(); return; }
    if (d.tufts) { this.cover.fwBack(d); return; } // (grass cells: GroundCover)
    for (const o of d.outs) { o.job = d.id; this.fwDone.push(o); }
  }
  // a cell back from the worker (what only the page can say applied here: barred); one it couldn't make: the page's next
  fwInstall(o) { if (o.page) this.grove.back(o.k, o.job, true); else this.take(o.k, o.job, o, o.dense, o.only); }
  tileOf(cell) { // the outer terrain tile a cell sits on (null inside the core map)
    const T = this.w.tiles; if (!T) return null;
    const ti = Math.floor(cell.ci * CELL / T.size), tj = Math.floor(cell.cj * CELL / T.size);
    if (T.inCore(ti, tj)) return null;
    return T.tiles.get(T.key(ti, tj)) || undefined; // undefined: tile not streamed in yet
  }
  // called by TerrainTiles whenever it may have built or dropped tiles: those that changed go to the grove, which moves the
  // trees on them with the ground (or makes the cells that waited for it)
  tilesChanged(tiles) {
    if (!tiles) { this.tilesDirty = true; return; }
    const was = this.tileSet, now = (this.tileSet = new Set(tiles.values())); this.tilesDirty = false;
    for (const t of was) if (!now.has(t)) this.grove.tile(t, false);
    for (const t of now) if (!was.has(t)) this.grove.tile(t, true);
  }
  // decide which cells should exist, dense or sparse, around the camera
  plan(cam) {
    const T = this.T, k = this.perfLevel >= 2 ? 0.6 : 1, Rf = Math.min(T.far * k, this.canopy?.on ? this.canopy.startR + CELL / 2 : Infinity); // (no cells past the far canopy's start)
    this.grove.plan(cam.x, cam.z, T.dense * k, Rf, this.street ? Math.max(Rf, STREET_R * k) : Rf); // (past Rf: cells with street trees, only those)
  }
  update(cam, budgetMs) {
    const G = this.grove;
    if (this.canopy) { if (this.canopyOn !== this.canopy.on) { this.canopyOn = this.canopy.on; this.wantAt = null; } } // (the switch: the trees' reach again)
    if (this.tilesDirty) { this.tilesDirty = false; if (this.w.tiles) { this.tilesChanged(this.w.tiles.tiles); this.wantAt = null; } }
    if (!this.wantAt || this.wantAt.distanceToSquared(cam) > 150 * 150) { this.wantAt = cam.clone(); this.plan(cam); }
    // (the grass found every worker taken last frame: it asks before the trees, so the two take turns. With one lane to share, the trees asking first
    // every frame, no grass came till every tree was made: 10,000 cells, 16 a frame)
    const first = this.cover.missed; if (first) this.cover.update(cam);
    // time-sliced generation
    const t0 = performance.now(), budget = budgetMs ?? (!this.started ? 40 : G.left() ? grant('flora', this.T.budget) : this.T.budget); this.started = true; // (the frame's share of streaming, frameBudget.js; the first frame's 40 ms: behind the loading screen)
    // a cell is only started if it should fit in what's left of the budget (one is always allowed): overrunning the
    // budget by a whole cell is what made a streaming frame miss the display's refresh. Under the test stepper
    // (stepClock.js): 2 cells per ms of budget instead, whatever the machine (Low 4 a step, 80 on the first)
    if (STEP.on) { if (this.fwL) this.fwStop(); this.fwL = undefined; } // (and every cell on the page: what's in a worker given up; fw() looks again once the stepper's off)
    const FWL = !STEP.on ? this.fw() : null; let done = 0, batch = [];
    while (this.fwDone?.length && performance.now() - t0 < budget) this.fwInstall(this.fwDone.shift()); // (cells back from the workers, within the share)
    while (STEP.on ? done < budget * 2 : performance.now() - t0 + (done ? this.cellMs : 0) < budget) {
      const c = G.next(); if (c === null) break; if (!c) continue;
      if (FWL && !c.no) { batch.push(c); if (batch.length >= FW_BATCH) { if (!this.fwSend(batch)) break; batch = []; } continue; } // (to the workers; none free: the rest wait)
      const t1 = performance.now(); this.genCell(c); done++;
      this.cellMs += (performance.now() - t1 - this.cellMs) * 0.2; // typical cost of one cell (EMA)
    }
    if (batch.length && (batch.length >= FW_BATCH || !this.fwSend(batch))) for (const c of batch.reverse()) G.back(c.k);
    spent('flora');
    if (!first) this.cover.update(cam);
  }
  // flight_perf's lateness (main.js lateSample): of the cells within D m of (x, z), those with no trees drawn yet (late),
  // and those nearer than the dense radius not drawn dense yet (thin); the cells still to make
  lateNow(x, z, D) { const s = this.grove.stats(x, z, D, this.T.dense * (this.perfLevel >= 2 ? 0.6 : 1)); return { late: s.late, thin: s.thin, q: this.grove.left() }; }
  setPerf(level) { this.perfLevel = level; this.wantAt = null; this.cover.setPerf(level); }
  // what the layer asks each frame: how far the models may reach
  get lo() { return this.T.lo * (this.perfLevel >= 2 ? 0.7 : 1); }
  // stats for the test kit / debugging
  stats() {
    const s = this.grove.stats();
    return { buildMs: Math.round(this.buildMs), captureMs: Math.round(this.captureMs || 0), variants: this.vars.length, cells: s.cells, trees: s.trees, models: this.grove.nModels, impostors: s.impostors, impChunks: s.chunks, grass: this.cover.n, impAtlas: `${this.impW}x${this.impH}`, oct: this.oct };
  }
  // the tree a point is in: [x, y, z, height, reach], the same one each time (whoever hit it flattens it: its height 0)
  hit(p) {
    const at = Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL) + ':', o = [0, 0, 0, 0, 0];
    for (let k = 0; (k = this.grove.hit(p.x, p.y, p.z, k, o)) >= 0; k++) { const t = this.felled.get(at + k); if (!t) { this.felled.set(at + k, o); return o; } if (p.y < t[1] + t[3]) return t; }
    return null;
  }
  // Tree trunks within r of (x, z), for someone on foot (walker.js): [x, y, z, trunk radius, height] each, into out. Unlike
  // hit() it marks nothing (hit() files every tree it touches as hit) and its radius is the trunk's, not the crown's.
  // A tree flattened by a crash (its height cut, see hit) is no longer in the way.
  trunks(x, z, r, out = []) {
    out.length = 0; const T = this.grove.trunks(x, z, r);
    for (let k = 0; k < T.length; k += 8) { const t = this.felled.size ? this.felled.get(`${T[k + 5]},${T[k + 6]}:${T[k + 7]}`) : null; if (!t || t[3] >= 1) out.push([T[k], T[k + 1], T[k + 2], T[k + 3], t ? t[3] : T[k + 4]]); }
    return out;
  }
  // its World gone (World.dispose): freed now, not when the next flight's Flora is made (lastFlora held it, and through it
  // the whole World, in the hangar)
  gone() { if (this.over) return; this.over = true; if (lastFlora === this) lastFlora = null; this.dispose(); }
  dispose() { this.canopy?.dispose(); this.cover?.dispose(); this.grove?.free(); }
}

// ---------------------------------------------------------------- ground cover
// Photo grass tufts (tinted with the ground's own colour) in clumps, meadow flowers, ferns under the trees,
// desert scrub, in 16 m cells around the camera.
const VERGE = new THREE.Color(0.07, 0.1, 0.034), green = new THREE.Color(); // (the grass the new roads' ground is painted with: gfx/materials/squares_low.mat land)
const PAGE = [128, 32, 32], AHEAD = 48; // (records a page of the renderer's buffers: tufts, flowers, ferns: kern/grove.h Lawn; new cells a step under the stepper)
class GroundCover {
  constructor(flora) {
    this.f = flora; const W = flora.w; this.P = GRASS[W.qName] || null; this.level = 0; this.on = false; this.n = 0;
    this.drawn = false; // (a layer draws it (gfx/layers/flora.js), else nothing's made)
    if (!this.P) return;
    this.R = this.P.R; this.desert = !!W.loc.desert; this.subs = PAGE.map((n, k) => Math.min(Math.floor(32767 / n), W.qName === 'medium' ? 255 : 1023)); this.lawn = new LawnK(PAGE, this.subs);
    this.forms = coverForms(this.desert); // (tufts, flowers or desert scrub, ferns)
  }
  setPerf(level) { this.level = level; }
  // ---- cells in the stream pool (floraWork.js 'tufts'), on flora's lanes (Flora.fw):
  // a cell inside the core (its ground the worker's), GW_BATCH a job, one job at once; the page's own tests on return
  grassInit() { const st = this.straw || (this.straw = this.desert ? [0.42, 0.33, 0.17] : [0.32, 0.36, 0.14]); return { per: this.P.per, desert: this.desert, straw: st, snowline: this.f.w.loc.snowline }; }
  gwFits(ci, cj) { const G = this.f.w.ground, lo = -G.half + 20, hi = -G.half + G.hR * G.hStep - 20; return ci * 16 > lo && cj * 16 > lo && (ci + 1) * 16 < hi && (cj + 1) * 16 < hi; }
  gwSend(list) {
    const F = this.f, L = F.fwL.claim('grass', 1); if (!L) { this.missed = true; return; }
    F.fwPrep(L); const id = ++F.fwId; F.fwBusy.set(id, { L });
    L.postMessage({ type: 'tufts', id, cells: list.map(({ k, ci, cj }) => { this.lawn.sent(k, id); return { k, ci, cj, ...this.genIn(ci, cj) }; }) });
  }
  fwBack(d) { for (const o of d.outs) if (o.page) this.lawn.back(o.k, d.id, true); else this.take(o.k, d.id, o); } // (past the core: on the page)
  // a cell's tufts as they were made, less those that can't grow there
  take(k, job, o) { this.lawn.put(k, job, siftTufts(o, this.barred(o.ci, o.cj))); }
  // where nothing grows, as only the page can say (Flora.barred), and near the airport on what's paved
  barred(ci, cj) { const W = this.f.w, no = this.f.barred(10), apt = Math.abs(ci * 16 - 140) < 800 && Math.abs(cj * 16) < 1500; return apt ? (x, z) => !!(no && no(x, z)) || W.groundAt(x, z).type === 'runway' : no; }
  gen(k, ci, cj) { const o = this.genIn(ci, cj); this.take(k, 0, Object.assign(this.f.grown().tufts(WorldK.of(this.f.w), ci, cj, o.cc, o.F), { ci, cj })); }
  // what only the page has: the ground's colour at the corners (World.baseColor: the imagery, the streamed tiles', the airport's infield), the forest at the middle
  genIn(ci, cj) {
    const W = this.f.w, CS = 16, x0 = ci * CS, z0 = cj * CS, cc = [], c = new THREE.Color();
    for (let k = 0; k < 4; k++) { const x = x0 + (k & 1) * CS, z = z0 + (k >> 1) * CS, h = W.sampleGrid(x, z), s = 1 - 6 / Math.hypot(W.sampleGrid(x + 6, z) - h, 6, W.sampleGrid(x, z + 6) - h); W.baseColor(x, z, h, s, c); if (W.squares?.here(x, z)) { const l = 0.75 + 0.9 * (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b); c.lerp(green.copy(VERGE).multiplyScalar(l), 0.85); } cc.push(c.r, c.g, c.b); }
    return { cc, F: this.f.forestAt(x0 + CS / 2, z0 + CS / 2) };
  }
  update(cam) {
    this.missed = false; if (!this.P || !this.drawn) return;
    const W = this.f.w; this.on = this.level < 2 && cam.y - Math.max(W.sampleGrid(cam.x, cam.z), W.waterLevel) < this.P.agl; if (!this.on) return;
    this.R = this.P.R * (this.level >= 1 ? 0.7 : 1);
    const L = this.lawn, more = slice(2.5, AHEAD), ask = [], FL = !STEP.on ? this.f.fwL : null; if (STEP.on) L.backAll(); // (under the test stepper every cell here: what's in a worker forgotten)
    for (const k of L.look(cam.x, cam.z, this.R)) {
      const c = L.cell(k); if (FL && !c.no && this.gwFits(c.ci, c.cj)) { if (ask.length < GW_BATCH) ask.push(c); continue; } // (to the workers: drawn once back)
      if (!more()) break; this.gen(k, c.ci, c.cj);
    }
    if (ask.length) this.gwSend(ask);
  }
  dispose() { this.drawn = false; this.lawn?.free(); }
}

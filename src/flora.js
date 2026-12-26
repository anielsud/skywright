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
//  - All of that is compiled (kern/flora.h: which cells are wanted and who makes the next; woods.h: what grows in one; grove.h: the cells kept, and drawn: gfx/layers/flora.js). Here are the plants'
//    models, the photographs, the files that come late (the street trees, the far canopy) and what the module asks of the page.
//  - Ground cover: photo grass tufts, flowers, ferns under the trees / desert scrub in a ring around the camera.
// All generation is time-sliced (a few ms per frame) so streaming never hitches, even on a tablet.
//
// API for other systems (e.g. real-world land use):
//   flora.setForestMask(fn, bare?)  fn(x, z) -> 0..1 forest density (null: back to the built-in noise / world.forestAt);
//                            bare(x, z) -> true where nothing at all grows (a city's pavements)
//   flora.addTrees(list)     [{ x, z, kind?: 'conifer'|'broadleaf'|'palm'|'shrub'|..., scale? }] extra trees
import * as THREE from 'three';
import { Place } from './place.js';
import { STEP } from './stepClock.js';
import { budgetAt } from './frameBudget.js';
import { mulberry32 } from './noise.js';
import { CELL, WoodsK, woodsOf } from './woodsK.js';
import { GroveK, LawnK } from './groveK.js';
import { WorldK, noWorld, ASK } from './worldK.js';
import { putIn } from './kernMod.js';
import { AT, REG, biome } from './floraBiome.js';
import { coverForms, plantModel } from './plantModels.js';
import { KEEP_PARTS } from './airportGround.js';
import { Lanes } from './pool.js';
import { CELLS } from './jobsK.js';
import { isShared, canShare } from './ground.js';
import { FarCanopy, loadCanopy } from './farCanopy.js';
import { streetFile } from './streetTrees.js';

const V3 = THREE.Vector3;
const CANOPY_R = 2700; // (m) Low: the far canopy (farCanopy.js) takes over from the trees here, just past the dense ring (2.5 km): past it a cell has only 40 of 450 trees and the forest read as bare ground (#513)
// (was 1.5 km with the dense ring at 1.3 km: from 400-700 m up, the usual cruise, nearly all the ground in view is past
// 1.5 km, so the trees seemed to arrive only once the plane was nearly over them while the buildings stood to the
// horizon; streaming wasn't late, the ring was short. At 2.5 km, over Central Park from 650 m: 18.7k -> 41.4k trees, 14.2k
// -> 25.7k impostors drawn; flying at Mac 4x with a tablet-speed worker the 2.5 km ring is dense ~12 s after arriving)
const QUALITY = ['low', 'medium', 'high', 'ultra'];
// the trees' pictures (oct: views per axis, cs: px per view), and the photo atlas's side. The rest of what a quality has, its cells' numbers and its grass: kern/flora.h TIERS, in this order
const PICTURES = { low: { oct: 4, cs: 64, atlas: 1024 }, medium: { oct: 6, cs: 48, atlas: 1024 }, high: { oct: 8, cs: 80, atlas: 2048 }, ultra: { oct: 8, cs: 112, atlas: 2048 } };
const NUMBERS = ['cand', 'base', 'dense', 'far', 'lo', 'near', 'budget', 'models', 'R', 'per', 'agl'];
const tierOf = (name) => { const { E } = noWorld(), at = E.gnTier(QUALITY.indexOf(name)) >>> 0, T = { ...PICTURES[name] }; new Float64Array(E.memory.buffer, at, NUMBERS.length).forEach((v, k) => { T[NUMBERS[k]] = v; }); return T; };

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
// (?floraworker=0: every cell made on the page)
const FW_ON = !(typeof location !== 'undefined' && /[?&]floraworker=0\b/.test(location.search || ''));
const [COLOURS, READY, SEND] = [1, 2, 3], STEPPED = 1, DRAWN = 2; // (kern/living.h; flora.h)

export class Flora {
  constructor(world) {
    lastFlora = this; this.over = false; // (its World's: gone with that, not when another is made, for the tests go back to an earlier one)
    const t0 = performance.now();
    this.w = world; this.group = new Place('flora'); world.group.add(this.group); // (the group: shown or not, for all of it)
    const W = world, loc = W.loc;
    this.T = tierOf(PICTURES[W.qName] ? W.qName : 'medium'); this.perfLevel = 0;
    // the far forest canopy (farCanopy.js, #513): past CANOPY_R (Low) or the tier's own reach, from the place's bake; in
    // the page only (the Node worlds keep the trees' reach as it was)
    this.canopy = null;
    if (typeof process === 'undefined' && W.real && loc.id) {
      loadCanopy(loc.id).then((d) => { if (d && !this.over) this.canopy = new FarCanopy(W, d, W.qName === 'low' ? CANOPY_R : this.T.far); });
    }
    this.atlas = foliageAtlas(this.T.atlas); this.rockTex = W.detailU.rD.value;
    this.mask = null;
    // species variants
    this.keep = KEEP_PARTS; this.none = []; this.parks = false; this.woods = null; // (kern/woods.h: the airport's rectangles; what makes the cells here: grown)
    // real places borrow a biome (realworld.js); a city has its own (its street trees' species)
    this.q = Math.max(0, QUALITY.indexOf(W.qName)); this.bid = loc.city ? 'city' : loc.flora ? loc.flora.biome : loc.id;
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
    // the impostor atlas's size: every variant from oct x oct directions, cells of impCell px, impGX x impGY variants
    // (gfx/layers/flora.js pictures them, and sets captured and rockCaptured)
    const NV = this.vars.length, N = (this.oct = this.T.oct), maxT = Math.min(W.renderer.capabilities.maxTextureSize, 8192);
    let cs = this.T.cs, gx = Math.ceil(Math.sqrt(NV)), gy = Math.ceil(NV / gx);
    while (Math.max(gx, gy) * N * cs > maxT && cs > 32) cs /= 2;
    this.impGX = gx; this.impGY = gy; this.impCell = cs; this.impW = gx * N * cs; this.impH = gy * N * cs; this.captured = this.rockCaptured = false;
    this.grove = new GroveK(this.vars.map((V) => ({ R: V.model.R, H: V.model.H, bR: V.bR, bY: V.bC.y, hit: V.hit, small: V.small })), { reach: this.T.far, lo: this.T.lo, near: this.T.near, models: this.T.models, tile: W.size / 4 }); // (tile: tiles.js TerrainTiles, made after this)
    this.band = Math.min(40, this.T.lo * 0.15); // (m: the models' change to the impostors is spread over)
    this.tileSet = new Set(); this.tilesDirty = true;
    this.cover = new GroundCover(this);
    // what makes them come (kern/flora.h), told the plants, and which are a street's, by age: young, grown, old; without such, any broadleaf
    const by = [[], [], []]; for (const gr of this.groups) if (gr.street) for (const V of gr.vars) by[V.age === 'o' ? 2 : V.age === 'y' ? 0 : 1].push(V.idx); const aged = by[1].length > 0, st = aged ? by : [[], this.kinds.broadleaf?.vars.map((V) => V.idx) || [], []], planted = !!W.squares?.index.p?.length;
    const { E } = noWorld(), tmp = (A) => putIn(E, A, E.aalloc); E.areset();
    this.p = E.gnNew(this.grove.p, this.cover.lawn?.p || 0, tmp(Int32Array.of(QUALITY.indexOf(PICTURES[W.qName] ? W.qName : 'medium'), this.vars.length, planted ? 1 : 0, ...st.map((l) => l.length), aged ? 1 : 0, ...st.flat())), tmp(Float64Array.from(this.vars.flatMap((V) => [V.model.R, V.model.H, V.rock ? 1 : 0]))), W.waterLevel) >>> 0;
    if (planted) W.squares.planted.push((...b) => { if (!this.over) this.E.gnPlant(this.p, ...b); });
    // a city's street trees (page only, as the far canopy: the Node worlds keep their trees as they were); once in, every cell made again with them
    if (typeof process === 'undefined' && W.real && loc.id && this.kinds.broadleaf) streetFile(loc.id).then((b) => { if (b && !this.over && !this.street(b)) console.warn('[street trees] bad file'); });
    // a baked layout chunk's surface arrived (#294): its cells' trees generated again on it (on its heights, off its paving), the old ones drawn until then
    W.layout?.onActive((b) => { if (!this.over) this.E.gnRedo(this.p, b.x0, b.z0, b.x1, b.z1); });
    this.buildMs = performance.now() - t0;
  }
  get E() { return WorldK.of(this.w).E; }
  // the street trees' file (its bytes) -> whether it was one
  street(b) { const { E } = this; return !!E.gnSurvey(this.p, putIn(E, b, E.halloc), b.length); }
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
  setForestMask(fn, parks = false) { this.mask = fn || null; this.parks = parks; this.sharp = !!(fn && this.w.loc.city); this.woods = null; this.reset(); }
  // nothing grows on these: rectangles [x, z, cos, sin, from, to (along), from, to (across)] (kern/woods.h noneAt)
  keepOff(rects) { this.none.push(...rects); this.woods = null; this.reset(); }
  // extra trees from outside (e.g. OpenStreamMap): [{ x, z, kind?, scale? }]
  addTrees(list) {
    const { E } = this; for (const t of list) { const { vars } = this.kinds[t.kind] || this.kinds.broadleaf || this.kinds.conifer || this.groups[0]; E.gnAdd(this.p, t.x, t.z, t.scale || 0.8 + ((t.x * 7.13 + t.z * 3.7) % 1 + 1) % 1 * 0.4, vars[Math.abs(Math.floor(t.x * 13 + t.z * 7)) % vars.length].idx); }
  }
  reset() { if (this.p) this.E.gnReset(this.p); }
  // what makes cells here (woodsK.js, over the page's ground), told of the place again once its trees' mask or grass is
  grown() { return (this.woods ||= new WoodsK(woodsOf(this))); }
  // ---- the stream workers, for its cells: at a real place, cross-origin isolated, in play (under the test stepper every cell is made here). null: none
  fw() {
    const W = this.w; if (this.fwL !== undefined) return this.fwL; this.fwL = null;
    if (!FW_ON || typeof Worker === 'undefined' || !W.real || !W.roadHash || !isShared(W.ground?.Hh) || !canShare()) return null;
    try { this.fwL = new Lanes('flora', false, (d) => this.fwReply(d)); const { g, pool } = this.fwL; this.E.gnLanes(this.p, pool.q, g); } catch (e) { console.warn('[flora worker]', e); this.fwL = null; }
    return this.fwL;
  }
  // given up (what's in them made here again)
  fwStop() { this.fwL?.stop(); this.fwL = null; if (this.p) this.E.gnLanes(this.p, 0, 0); }
  fwReply(d) {
    if (d.dead || d.err) { console.warn('[flora worker]', d.why || d.err); this.fwStop(); return; }
    const { E } = this, [t, f] = d.bufs.map((b) => putIn(E, new Uint8Array(b), E.halloc)); E.gnBack(this.p, d.id, t, f);
  }
  // what the module asks for as a frame is run (kern/living.h)
  asked(what, a, b, c, d) {
    const W = this.w, L = this.fwL?.lanes; if (what === COLOURS) return this.colours(a, b);
    if (what === READY) { const l = L[a]; if (!l.st.init) { l.st.init = true; this.fwL.post(l, 0, { type: 'init', m: woodsOf(this) }); l.st.g = this.fwL.pool.groundTo(l.W, W); } return 0; } // (what the cells read, then the ground, the worker's one, posted once a worker: pool.js)
    if (what === SEND) { const E = noWorld().E, l = L[E.jqWorker(this.fwL.pool.q, a)]; this.fwL.post(l, a, { type: ['cells', 'tufts'][b - CELLS], id: a, kind: b, b: new Uint8Array(E.memory.buffer, c, d).slice() }); }
    return 0;
  }
  // the ground's own colour (World.baseColor: the imagery, the streamed tiles', the airport's infield; its height and slope aren't asked for)
  colours(p, n) { const { E } = noWorld(), P = new Float64Array(E.memory.buffer, p, n * 2).slice(), O = new Float64Array(n * 3), c = new THREE.Color(); for (let k = 0; k < n; k++) { this.w.baseColor(P[k * 2], P[k * 2 + 1], 0, 0, c); O[k * 3] = c.r; O[k * 3 + 1] = c.g; O[k * 3 + 2] = c.b; } new Float64Array(E.memory.buffer, p + n * 16, n * 3).set(O); return 0; }
  // called by TerrainTiles whenever it may have built or dropped tiles: those that changed go to the grove, which moves the
  // trees on them with the ground (or makes the cells that waited for it)
  tilesChanged(tiles) {
    if (!tiles) { this.tilesDirty = true; return; }
    const was = this.tileSet, now = (this.tileSet = new Set(tiles.values())); this.tilesDirty = false;
    for (const t of was) if (!now.has(t)) this.grove.tile(t, false);
    for (const t of now) if (!was.has(t)) this.grove.tile(t, true);
  }
  // a frame: which cells are wanted from here, those that fit in its share made or handed out, and the grass's
  update(cam, budgetMs) {
    if (this.tilesDirty) { this.tilesDirty = false; if (this.w.tiles) { this.tilesChanged(this.w.tiles.tiles); this.E.gnAgain(this.p, -1); } }
    if (STEP.on) { if (this.fwL) this.fwStop(); this.fwL = undefined; } else this.fw(); // (what's in a worker given up; looked at again once the stepper's off)
    const E = this.grown().on(WorldK.of(this.w)), C = this.cover, was = ASK.living; ASK.living = this;
    try { const R = E.gnFrame(this.p, cam.x, cam.y, cam.z, this.canopy?.on ? this.canopy.startR + CELL / 2 : Infinity, budgetMs ?? NaN, (STEP.on ? STEPPED : 0) | (C.drawn ? DRAWN : 0), budgetAt()); if (C.P && C.drawn) { C.on = R > 0; if (C.on) C.R = R; } } finally { ASK.living = was; }
  }
  // flight_perf's lateness (logK.js late): of the cells within D m of (x, z), those with no trees drawn yet (late),
  // and those nearer than the dense radius not drawn dense yet (thin); the cells still to make
  lateNow(x, z, D) { const s = this.grove.stats(x, z, D, this.T.dense * (this.perfLevel >= 2 ? 0.6 : 1)); return { late: s.late, thin: s.thin, q: this.grove.left() }; }
  setPerf(level) { this.perfLevel = level; this.E.gnAgain(this.p, level); }
  // what the layer asks each frame: how far the models may reach
  get lo() { return this.T.lo * (this.perfLevel >= 2 ? 0.7 : 1); }
  // stats for the test kit / debugging
  stats() {
    const s = this.grove.stats();
    return { buildMs: Math.round(this.buildMs), captureMs: Math.round(this.captureMs || 0), variants: this.vars.length, cells: s.cells, trees: s.trees, models: this.grove.nModels, impostors: s.impostors, impChunks: s.chunks, grass: this.cover.n, impAtlas: `${this.impW}x${this.impH}`, oct: this.oct };
  }
  // its World gone (World.dispose): freed now, not when the next flight's Flora is made (lastFlora held it, and through it
  // the whole World, in the hangar)
  gone() { if (this.over) return; this.over = true; if (lastFlora === this) lastFlora = null; this.dispose(); }
  dispose() { this.canopy?.dispose(); this.fwL?.stop(); this.fwL = null; if (this.p) noWorld().E.gnEnd(this.p); this.p = 0; this.cover?.dispose(); this.grove?.free(); }
}

// ---------------------------------------------------------------- ground cover
// Photo grass tufts (tinted with the ground's own colour) in clumps, meadow flowers, ferns under the trees,
// desert scrub, in 16 m cells around the camera: kern/flora.h has them made, grove.h Lawn keeps them.
const PAGE = [128, 32, 32]; // (records a page of the renderer's buffers: tufts, flowers, ferns)
class GroundCover {
  constructor({ w: W, T }) {
    this.P = T.R ? { R: T.R, per: T.per, agl: T.agl } : null; this.on = false; this.n = 0; this.drawn = false; // (drawn: a layer draws it (gfx/layers/flora.js), else nothing's made)
    if (!this.P) return;
    this.R = T.R; this.desert = !!W.loc.desert; this.snowline = W.loc.snowline; this.subs = PAGE.map((n) => Math.min(Math.floor(32767 / n), W.qName === 'medium' ? 255 : 1023)); this.lawn = new LawnK(PAGE, this.subs);
    this.forms = coverForms(this.desert); // (tufts, flowers or desert scrub, ferns)
  }
  grassInit() { return { per: this.P.per, desert: this.desert, straw: this.desert ? [0.42, 0.33, 0.17] : [0.32, 0.36, 0.14], snowline: this.snowline }; }
  dispose() { this.drawn = false; this.lawn?.free(); }
}

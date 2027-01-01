// Vegetation, rocks and ground cover.
//  - Trees are built from alpha-tested cards textured with a photographic foliage atlas (assets/flora/foliage_*.webp,
//    assembled offline by tools/flora/build_atlas.py from CC0 Poly Haven leaf / twig / grass scans): spruce sprays,
//    leaf clusters, palm fronds, bark. Several variants and age classes per species, colour-varied per instance.
//  - Foliage shading: crown ambient occlusion baked into vertex colours (dark inside / underneath), light transmitted
//    through backlit leaves, trunk sway plus branch-tip flutter in the wind.
//  - Placement is streamed in 275 m cells around the camera from a deterministic candidate sequence:
//    cells near the camera evaluate all candidates (dense forest), far cells only the first few (a sparse
//    subset of the same trees), and each tree between grows up at a distance of its own (kern/grove.h far), so nothing pops. Works on the endless outer tiles too.
//    Forest structure: clumps and clearings, smaller trees and shrubs at the edges, species zoned by altitude,
//    riparian trees along water, hedgerows around fields, lone field trees, palms along beaches, fallen logs.
//  - All of that is compiled (kern/flora.h: which cells are wanted and who makes the next; woods.h: what grows in one; grove.h: the cells kept, and drawn: gfx/layers/flora.js), and made with the
//    World (kern/placeTrees.h: the plants and their models, what the cells read of the place, the street trees' and the far canopy's files). Here are the photographs, the workers' lanes and what the
//    module asks of the page.
//  - Ground cover: photo grass tufts, flowers, ferns under the trees / desert scrub in a ring around the camera.
// All generation is time-sliced (a few ms per frame) so streaming never hitches, even on a tablet.
//
// API for other systems:
//   flora.keepOff(rects)     nothing grows on these
//   flora.addTrees(list)     [{ x, z, kind?: 'conifer'|'broadleaf'|'palm'|'shrub'|..., scale? }] extra trees
import * as THREE from 'three';
import { Place } from './place.js';
import { STEP } from './stepClock.js';
import { budgetAt } from './frameBudget.js';
import { mulberry32 } from './noise.js';
import { CELL } from './woodsK.js';
import { GroveK, LawnK } from './groveK.js';
import { WorldK, noWorld, ASK } from './worldK.js';
import { putIn } from './kernMod.js';
import { textAt } from './placeK.js';
import { AH, AT, REG } from './floraBiome.js';
import './plantModels.js'; // (their file fetched)
import { Lanes } from './pool.js';
import { CELLS } from './jobsK.js';
import { isShared, canShare } from './ground.js';
import { FarCanopy } from './farCanopy.js';

const QUALITY = ['low', 'medium', 'high', 'ultra'];
const NUMBERS = ['cand', 'base', 'dense', 'far', 'lo', 'near', 'budget', 'models', 'R', 'per', 'agl', 'mid'];
const tierOf = (name) => { const { E } = noWorld(), at = E.gnTier(QUALITY.indexOf(name)) >>> 0, T = {}; new Float64Array(E.memory.buffer, at, NUMBERS.length).forEach((v, k) => { T[NUMBERS[k]] = v; }); return T; };

// ---------------------------------------------------------------- photographic foliage atlas
const ATLASES = {};
function foliageAtlas(size) {
  if (ATLASES[size]) return ATLASES[size];
  const tex = new THREE.Texture();
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 8;
  const A = (ATLASES[size] = { tex, ready: false });
  if (typeof Image === 'undefined') return A;
  const img = new Image(), url = new URL(`../assets/flora/foliage_${size}.webp`, import.meta.url).href; let again = false; img.decoding = 'async';
  /* (unpacked away from the page, its leaves' clear edges as they are: handed over as an image it was unpacked again, on the page, at its upload) */
  const have = (im) => { tex.image = im; tex.needsUpdate = true; A.ready = true; };
  /* (asked for before the launch's download is in, it can be the last release's: one of another shape is fetched again, straight from the network; its leaves are elsewhere) */
  img.onload = () => { if (!again && img.naturalWidth * AH !== img.naturalHeight * AT) { again = true; img.src = `${url}?sky-dl=1`; return; } if (typeof createImageBitmap !== 'function') have(img); else createImageBitmap(img, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).then(have, () => have(img)); };
  img.onerror = () => { tex.image = fallbackAtlas(); tex.needsUpdate = true; A.ready = true; };
  img.src = url;
  return A;
}
// started by main.js while the hangar is being built, so the picture is decoded long before the first flight starts
// (not at import: it would share the connection with the game's code and hold up the start)
export const preloadFoliage = () => foliageAtlas(typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 1024 : 2048);
// if the atlas can't be loaded (offline before it was ever cached): blotchy silhouettes, so trees still read as trees
function fallbackAtlas() {
  const S = 512, k = S / AT, cv = document.createElement('canvas'); cv.width = S; cv.height = S * AH / AT;
  const g = cv.getContext('2d'), r = mulberry32(7);
  for (const [name, [x, y, w, h]] of Object.entries(REG)) {
    const bark = name.includes('bark'), col = name === 'white' ? '#fff' : name === 'birchbark' ? '#ddd8cc' : bark ? '#5a4a3c' : '#4d6b2e';
    g.fillStyle = col;
    if (bark || name === 'white') { g.fillRect(x * k, y * k, w * k, h * k); continue; }
    for (let i = 0; i < 60; i++) { g.beginPath(); g.arc((x + w * (0.15 + r() * 0.7)) * k, (y + h * (0.2 + r() * 0.6)) * k, Math.min(w, h) * k * (0.04 + r() * 0.06), 0, 7); g.fill(); }
  }
  return cv;
}

// ---------------------------------------------------------------- the trees round the camera
let lastFlora = null;
// (tests: a Flora still held by this module, tools/test/restart.js worldHolds)
export const floraHeld = () => lastFlora != null;
// (?floraworker=0: every cell made on the page)
const FW_ON = !(typeof location !== 'undefined' && /[?&]floraworker=0\b/.test(location.search || ''));
const [COLOURS, READY, SEND] = [0, 1, 2], STEPPED = 1, DRAWN = 2, KINDS = ['', 'conifer', 'broadleaf', 'palm', 'shrub']; // (kern/living.h; flora.h; placeTrees.h NAMES)

export class Flora {
  // another: not the one the World's build has made but one more, at its own quality: the cells' while it lasts (tests)
  constructor(world, another = false) {
    lastFlora = this; this.over = false; // (its World's: gone with that, not when another is made, for the tests go back to an earlier one)
    const W = (this.w = world), B = W.building, S = B.is, q = (this.q = Math.max(0, QUALITY.indexOf(W.qName))); this.group = new Place('flora'); W.group.add(this.group); // (the group: shown or not, for all of it)
    const { E } = WorldK.of(W); this.g = another ? E.vgNew(q) >>> 0 : S._grown; if (!this.g) throw new Error(textAt(E, E.vgWhy()));
    if (!S._cells) { const R = W.roadHash; E.areset(); E.vgRoads(...[Int32Array.of(R.i0, R.j0, R.nI, R.nJ), R.start, Float64Array.from(R.d)].map((A) => putIn(E, A, E.aalloc))); } // (a World whose roads the page has laid)
    const [p, grove, lawn, , from, oct, cs, atlas, gx, gy, n, band] = new Float64Array(E.memory.buffer, E.vgParts(this.g) >>> 0, 12); this.p = p; this.T = tierOf(QUALITY[q]); this.perfLevel = 0;
    this.atlas = foliageAtlas(atlas); this.rockTex = W.detailU.rD.value; this.far = null; this.startR = from; // (far: the forests past the trees' reach, farCanopy.js, from startR on)
    Object.assign(this, { oct, impCell: cs, impGX: gx, impGY: gy, n, band }); this.captured = this.rockCaptured = false; // (the trees' pictures: every variant from oct x oct directions, impGX x impGY variants: gfx/layers/flora.js has them taken)
    this.vars = Array.from({ length: n }, (_, k) => { const [R, H, hit, rock, small, at, age, kind] = new Float64Array(E.memory.buffer, E.vgPlant(this.g, k) >>> 0, 8); return { idx: k, R, H, hit: !!hit, rock: !!rock, small: !!small, at, age: String.fromCharCode(age), kind: KINDS[kind] }; });
    this.kinds = Object.fromEntries(this.vars.filter((V) => V.kind).map((V) => [V.kind, true])); this.rocky = this.vars.some((V) => V.rock);
    this.grove = GroveK.at(grove, this.T.lo); this.tileSet = new Set(); this.tilesDirty = true; this.cover = new GroundCover(this, lawn);
    W.squares?.planted.push((...b) => { if (!this.over) this.E.gnPlant(this.p, ...b); });
    // a square's surface arrived: its cells' trees generated again on it (on its heights, off its paving), the old ones drawn until then
    W.onGround?.((b) => { if (!this.over) this.E.gnRedo(this.p, b.x0, b.z0, b.x1, b.z1); });
  }
  get E() { return WorldK.of(this.w).E; }
  // the street trees' file, unpacked -> whether it was one (tests: the build has asked for it itself)
  street(b, which = 0) { const { E } = this; return !!E.gnSurvey(this.p, putIn(E, b, E.halloc), b.length, which); }
  // the far canopy, once its file is here
  get canopy() { if (!this.far && this.g) { const { E } = noWorld(), p = E.vgFar(this.g) >>> 0; if (p) this.far = new FarCanopy(this.w, p, this.startR); } return this.far; }
  set canopy(c) { this.far = c; }
  // what its drawing is made of (kern/setup.h greens)
  greens(E) { const p = E.vgGreens(this.g, this.w.renderer.capabilities.maxTextureSize) >>> 0; if (!p) throw new Error('assets/models/plants.bin.gz: an array of it is broken'); const g = [...new Float64Array(E.memory.buffer, p, 18)]; this.impCell = g[8]; return g; }
  // how far the models reach now (m)
  get reach() { return this.grove.cut; }
  // still at it: cells to make, or something to draw again
  get busy() { return this.grove.left() > 0 || this.grove.busy || this.tilesDirty; }
  // (the tests and the diagnostics: a copy of every cell, by 'i,j')
  get cells() { return new Map([...this.grove.cells()].map((c) => [c.key, c])); }

  // 0..1 how much forest grows at x, z: as mapped, else the terrain's own forest map
  forestAt(x, z) { return this.w.real?.forest(x, z) ?? this.w.forestAt(x, z); }
  // nothing grows on these: rectangles [x, z, cos, sin, from, to (along), from, to (across)] (kern/woods.h noneAt)
  keepOff(rects) { const { E } = this; E.areset(); E.vgBare(this.g, putIn(E, Float64Array.from(rects.flat()), E.aalloc), rects.length); }
  get none() { const { E } = this, p = E.vgNone() >>> 0, n = new Float64Array(E.memory.buffer, E.answer() >>> 0, 1)[0]; return Array.from({ length: n }, (_, k) => [...new Float64Array(E.memory.buffer, p + k * 64, 8)]); }
  // extra trees from outside (e.g. OpenStreamMap): [{ x, z, kind?, scale? }]
  addTrees(list) {
    const { E } = this; for (const t of list) E.vgAdd(this.g, t.x, t.z, Math.max(0, KINDS.indexOf(t.kind || '')), t.scale || 0);
  }
  reset() { if (this.p) this.E.gnReset(this.p); }
  // what a stream worker is told of the place, for its cells (kern/jobs.cpp JOB_WOODS)
  woods() { const { E } = this, p = E.vgBlock() >>> 0, n = new Float64Array(E.memory.buffer, E.answer() >>> 0, 1)[0]; return new Uint8Array(E.memory.buffer, p, n).slice(); }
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
    if (what === READY) { const l = L[a]; if (!l.st.init) { l.st.init = true; this.fwL.post(l, 0, { type: 'init', b: this.woods() }); l.st.g = this.fwL.pool.groundTo(l.W, W); } return 0; } // (what the cells read, then the ground, the worker's one, posted once a worker: pool.js)
    if (what === SEND) { const E = noWorld().E, l = L[E.jqWorker(this.fwL.pool.q, a)]; this.fwL.post(l, a, { type: ['cells', 'tufts'][b - CELLS], id: a, kind: b, b: new Uint8Array(E.memory.buffer, c, d).slice() }); }
    return 0;
  }
  // the ground's own colour (World.baseColor: the imagery, the streamed tiles', the airport's infield; its height and slope aren't asked for), as light: kern/around.h arColours
  colours(p, n) { const W = this.w, how = W.real?.hiBmp?.stored ? 'groundColor' : 'baseColor', /* (a stored photograph has the airfield painted in already, #1032) */ { E } = noWorld(), P = new Float64Array(E.memory.buffer, p, n * 2).slice(), O = new Float64Array(n * 3), c = new THREE.Color(), light = (v) => (v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); for (let k = 0; k < n; k++) { W[how](P[k * 2], P[k * 2 + 1], 0, 0, c); O[k * 3] = light(c.r); O[k * 3 + 1] = light(c.g); O[k * 3 + 2] = light(c.b); } new Float64Array(E.memory.buffer, p + n * 16, n * 3).set(O); return 0; }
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
    const { E } = this, C = this.cover, was = ASK.living; ASK.living = this;
    try { const R = E.gnFrame(this.p, cam.x, cam.y, cam.z, this.canopy?.on ? this.canopy.startR : Infinity, budgetMs ?? NaN, (STEP.on ? STEPPED : 0) | (C.drawn ? DRAWN : 0), budgetAt()); if (C.P && C.drawn) { C.on = R > 0; if (C.on) C.R = R; } } finally { ASK.living = was; }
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
    return { captureMs: Math.round(this.captureMs || 0), variants: this.vars.length, cells: s.cells, trees: s.trees, models: this.grove.nModels, impostors: s.impostors, impChunks: s.chunks, grass: this.cover.n, impAtlas: `${this.impGX * this.oct * this.impCell}x${this.impGY * this.oct * this.impCell}`, oct: this.oct };
  }
  // its World gone (World.dispose): freed now, not when the next flight's Flora is made (lastFlora held it, and through it
  // the whole World, in the hangar)
  gone() { if (this.over) return; this.over = true; if (lastFlora === this) lastFlora = null; this.dispose(); }
  dispose() { this.canopy?.dispose(); this.fwL?.stop(); this.fwL = null; if (this.g) (this.w.kern?.E || noWorld().E).vgEnd(this.g); this.g = this.p = this.grove.p = 0; this.cover.gone(); }
}

// ---------------------------------------------------------------- ground cover
// Photo grass tufts (tinted with the ground's own colour) in clumps, meadow flowers, ferns under the trees,
// desert scrub, in 16 m cells around the camera: kern/flora.h has them made, grove.h Lawn keeps them.
class GroundCover {
  constructor({ T }, lawn) {
    this.P = lawn ? { R: T.R, per: T.per, agl: T.agl } : null; this.on = false; this.n = 0; this.drawn = false; // (drawn: a layer draws it (gfx/layers/flora.js), else nothing's made)
    if (lawn) { this.R = T.R; this.lawn = LawnK.at(lawn); }
  }
  gone() { this.drawn = false; if (this.lawn) this.lawn.p = 0; }
}

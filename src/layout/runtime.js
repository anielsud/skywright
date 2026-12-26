// The baked road layout (#294) in a World, the page's side of it (on unless ?layout=0: format.js layoutWanted). Which chunks are wanted, fetched, made, taken in, drawn and let go of is compiled code
// (kern/laying.h, a call a frame: update; the start's while the World is built: early); it asks here (door) for a file's bytes, a job posted to a worker (groundDoor.js), or what only the page has:
// the natural ground's heights, whether the city has more pressing work. Here too: the materials; what physics reads of a fine chunk (its arrays, shared with the workers' ground), and whoever
// listens for a chunk coming or going (onActive, onChunk).
// Inside an active chunk, today's roads, kerbs, junction boxes, pavements and ground (coarse, patch and detail) don't draw (clip: a mask of the active chunks their shaders read); where an active
// chunk meets today's ground (past the layout's extent, a chunk that failed a check, or one not in yet) a skirt closes the gap, and on the extent's outer edge its ground takes today's terrain's
// heights. The extent (tools/bake/layout.mjs extentOf) covers the World's core and every chunk with roads; a chunk with nothing of the network in reach is only ground, worked out here, not
// fetched (format.js groundBytes). The airfield's runways, apron and landside road, the stunt sites' pads and the land past the core are in the natural ground (rules.js groundNode). Bridges'
// decks and tunnels' tubes stay today's (roads.js), the layout meeting them at their heights, a skirt closes the gap.
// A stored file that is missing, or isn't this game's, stops the load (broken: main.js says it, with the file's name). In flight it is said, and its chunk stays today's ground.
import * as THREE from 'three';
import { Place } from '../place.js';
import { decodeLayout, KIND, indexChunks, groundBytes } from './format.js';
import { physIndex, physAt, latticeOf, EDGE_STEP } from './mesh.js';
import { cliffFor, cliffLevel } from './cliff.js';
import { ChunksK } from './chunksK.js';
import { groundGrid, latticeHeights } from './rules.js';
import { latticeK } from '../fieldK.js';
import { MESH_CODE, meshKey, gHash } from './meshPack.js';
import { shareable, isShared, canShare } from '../ground.js';
import { jobStat } from '../pool.js';
import { budgetAt, sub } from '../frameBudget.js';
import { StreamK, COARSE, FINE, LEVEL } from '../streamK.js';
import { opened, closed } from '../doors.js';
import { Postbox, landed, errand, run } from '../groundDoor.js';
import { WorldK } from '../worldK.js';
import { chunkRead } from './layoutK.js';
import { DONE } from '../jobsK.js';
import { STEP } from '../stepClock.js';
import { sidewalkMaterial, pathMaterial, regionLook, REGION } from '../roadSurface.js';
// the gravel (tracks and verges): a region's own where it differs (Bora Bora's tracks and verges are coral sand and dirt)
const GRAVEL = { fr: 0xc8b48e };
import { terrainMaterial } from '../shaders.js';
import { layKey } from '../laneBake.js';
import { putIn } from '../kernMod.js';
import { gunzipped } from '../gunzip.js';
import { lookKey, setLook } from '../matLook.js';

const CLIFF_PAINT = 0.4; // (#565: the painted ledges' and the rock relief's share on chunks with cliff detail: matCliff)
const FINE_D = 900, LOAD_D = 2500, DROP_D = 4000, AHEAD = 4; // metres from the camera to a chunk's middle: fine within FINE_D, fetched within LOAD_D, let go past DROP_D (the gap keeps one at the edge from coming and going); s its track is looked along (kern/laying.h, stream.h)
// what the C++ asks for or says (kern/laying.h DL_*), why a fine mesh wasn't made from the bake's points (W_*: flight_perf jobs['layout.fine'].n_*), a frame's stages, the numbers it keeps (lyState)
const [HAND, FETCH, NEW, NATURAL, PLACE, YIELD, FLYING, POST, LOST, ON, IN, OFF, LEFT, SEND, MOVED, STAT] = Array.from({ length: 16 }, (_, k) => k), W_KEY = 2, W_LOST = 3, W_NONE = 4;
const WRONG = ['', '', 'made for other mesh code or another ground grid', 'cannot be fetched', 'is not there', 'made for other ground', 'its fine points are not in the index', 'not of the format this game reads'], WHY = ['baked', 'ground'], STAGES = ['fade', 'squares', 'scan', 'show', 'arrive', 'merge'], KEPT = ['t0', 'earlyMs', 'earlyOff', 'earlyRing', 'ring', 'view', 'firstRingMs', 'firstViewMs', 'meshed', 'workMs', 'loadMainMax', 'mainMax', 'long', 'backlog', 'coarseNear', 'coarseNearFrames', 'frames', 'chunks', 'dropped', 'baked', 'meshedLive'];
// (#409) the start's baked fine points and the mesh code's text, fetched with the place (main.js startFlight, beside
// realworld.js loadReal's chunk files): the World's early() then gives the start's chunks to the worker with their points at
// once, so they're meshed while the World is built and set up. Before, each chunk's points were fetched from early(), and the
// fetch's reply (and the mesh code's check, bakedOk) could only be taken once the page was free again: after the World
// build and the setup (~7.5 s at 4x CPU), and the worker sat idle all that time. dir (the place's layout/) -> { code, pts }
const PREMESH = new Map(), CODE = new Map();
const texts = () => Promise.all(MESH_CODE.map((f) => fetch(f).then((r) => { if (!r.ok) throw new Error(`${f} ${r.status}`); return r.text(); }))); // (the mesh code as it is served: what the bake's key is of)
export async function prefetchMeshes(dir, [x, z], reach = 2600) {
  PREMESH.delete(dir);
  try { // (the code's text once a session; the points each start: a worker is handed them, they're its then)
    const code = CODE.get(dir) || texts().catch(() => (CODE.delete(dir), null)); CODE.set(dir, code);
    const ix = await fetch(dir + 'index.json').then((r) => (r.ok ? r.json() : null)); if (!ix?.mk) return;
    const S = ix.size, pts = new Map();
    // (and the chunk files: realworld.js loadReal fetches them only with a place not yet in memory, so a second start in a
    // session had none in hand and meshed nothing while its World was built)
    await Promise.all(indexChunks(ix).filter((c) => Math.hypot((c.ix + 0.5) * S - x, (c.iz + 0.5) * S - z) <= reach).flatMap((c) => [c.pm, c.file]).filter(Boolean).map((f) => fetch(dir + f).then(gunzipped).then((b) => pts.set(f, b)).catch(() => {})));
    PREMESH.set(dir, { code: await code, pts });
  } catch { /* (fetched by the chunks as before) */ }
}
const loader = new THREE.TextureLoader(), texCache = new Map();
const tex = (name) => { if (!texCache.has(name)) { const t = loader.load(`tex/roads/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; texCache.set(name, t); } return texCache.get(name); };
// a chunk's fine physics (the mesh physAt reads and its index) moved into shared memory once, as it goes active: a worker
// told of it (onChunk) reads the very arrays, nothing copied (ground.js); made in it by the worker already (layoutWork.js), but for
// a mesh made here (Node). Never written after.
const sharePhys = (m, P) => { const sh = (a) => { if (isShared(a)) return a; const b = shareable(a.constructor, a.length); b.set(a); return b; }; if (!canShare()) return; m.pos = sh(m.pos); m.idx = sh(m.idx); m.phys = sh(m.phys); if (m.tk) m.tk = sh(m.tk); P.start = sh(P.start); P.list = sh(P.list); };
const akey = (i, j) => (i + 32768) * 65536 + (j + 32768); /* (an active chunk's numeric key: at) */
/* the drawn chunks the shaders read (clip): a bit a chunk over a WIN x WIN window of chunks about the camera, in uniforms,
   not a texture: a texture was one sampler more, and today's terrain at Ultra (4 cascades' shadow maps) already used all
   16 a GPU gives a fragment shader, so it didn't link and drew nothing. WIN 22: +-11 chunks (5.5 km at 500 m) from the
   camera's chunk, more than a drawn chunk's reach (dropped past DROP_D, 4 km, checked about every 100 m: scan); a
   chunk drawn outside the window is today's there too until it's dropped. */
const WIN_U = 242; /* (the words of the window of covered ground, all it can have: kern/stream.h FINE_U) */

// one chunk, as the page has it: held from when its file is asked for till it is let go. L: its file decoded, when somebody first reads it
class Chunk {
  constructor(LY, e, n, uid) { const S = LY.size; Object.assign(this, { k: e.ix + ',' + e.iz, n, uid, ix: e.ix, iz: e.iz, x0: e.ix * S, z0: e.iz * S, cx: (e.ix + 0.5) * S, cz: (e.iz + 0.5) * S, m: {}, phys: null, mesh: null }); this.of = LY; this.ready = new Promise((yes, no) => { this.yes = yes; this.no = no; }); this.ready.catch(() => {}); }
  get buf() { return this.bytes || this.of.fileOf(this.n); }
  set buf(b) { this.bytes = b; }
  get L() { if (!this.net) { const b = this.of && this.buf; if (!b) return null; this.net = decodeLayout(b); } return this.net; }
  set L(v) { this.net = v; }
  get shown() { return this.of?.p ? LEVEL[this.of.ck.E.chShown(this.of.ck.p, this.n)] : null; }
}

export class Layout {
  // index: the place's layout/index.json ({ size, chunks: [{ ix, iz, file }], ground: [[iz, ix0, ix1]] (chunks only
  // ground: no file, format.js groundBytes), fallback }); dir: where its files are
  constructor(w, index, dir) {
    this.w = w; this.on = false; this.dir = dir; this.size = index.size; this.group = new Place('layout'); /* (everything in it at the world's origin) */
    this.mk = index.mk ?? null; /* (the baked fine points' key: bakedOk) */ this.layKey = layKey(index); this.lanesBaked = !!index.lanes; /* (the baked lanes' key for this layout: laneBake.js, vehicles.js bakedLanes) */
    const Q = (this.sq = w.squares || null), S0 = index.size, cs = indexChunks(index).filter((c) => !Q?.touches(c.ix * S0, c.iz * S0, (c.ix + 1) * S0, (c.iz + 1) * S0)); /* (the new ground's squares: a chunk that touches one is not fetched; what of it no square covers is today's ground) */
    // (#565) the cliff detail (cliff.js): its level for this World's tier, and the chunks the place's cliffs reach past the
    // layout's extent, added as ground-only ones (their natural ground the hi grid's, as the extent's own past the core)
    this.clv = w.loc ? cliffLevel(w.qName) : 0; this.cl = this.clv ? cliffFor(w.loc.id) : null; if (!this.cl) this.clv = 0;
    if (this.cl) { const have = new Set(cs.map((c) => c.ix + ',' + c.iz)); for (const k of this.cl.chunks.keys()) if (!have.has(k)) { const [ix, iz] = k.split(',').map(Number); cs.push({ ix, iz, file: null, cliff: true }); } }
    this.cliffGroup = new Place('layoutCliff'); /* (the fine chunks with cliff detail: their own gpu_bench owner, #584) */ this.index = new Map(cs.map((c) => [c.ix + ',' + c.iz, c])); this.chunks = new Map(); this.active = new Map(); this.act = new Map(); this.cam = { x: 0, z: 0 }; this.made = new Map(); this.broken = null; /* (made: what physics reads of the meshes that are on their way into the World, each under its number there) */
    // the grid they are in (streamK.js); byNum: a chunk by its number there. The shaders' copy of the ground covered is the window about the camera (WIN)
    const S = this.size; this.sk = new StreamK(S, cs, { fine: FINE_D, load: LOAD_D, drop: DROP_D, ahead: AHEAD }); this.byNum = new Array(this.sk.n ** 2).fill(null);
    this.ck = new ChunksK(w, this.sk, !!this.cl, () => this.winSync()); /* (what is drawn of them: kern/chunks.h) */
    this.U = { layBits: { value: new Uint32Array(WIN_U) }, layWin: { value: new THREE.Vector4(0, 0, S, 0) } }; /* (layWin: the window's corner (m), its cells' size and how many a side; 0 wide until the first chunk's drawn) */
    this.subs = []; this.o2 = [0, 0, 0, 0];
    this.wallsOn = !(typeof location !== 'undefined' && /[?&]laywalls=0\b/.test(location.search || '')); /* (false: no retaining walls drawn or felt (?laywalls=0, to compare shots)) */
    this.place = !(typeof location !== 'undefined' && /[?&]layplace=0\b/.test(location.search || '')); // (false: what stands on the roads placed as before this (?layplace=0, to compare shots))
    const n = this.sk.n ** 2, E = (this.E = this.sk.E), is = new Uint8Array(n), mg = new Uint32Array(n), order = Int32Array.from(cs, (c) => this.sk.num(c.ix, c.iz)), put = (A) => putIn(E, A, E.aalloc); cs.forEach((c, i) => { is[order[i]] = 8 | (c.file ? 1 : 0) | (c.pm ? 2 : 0); mg[order[i]] = c.mg ? parseInt(c.mg, 16) : 0; });
    this.who = opened((...a) => this.door(...a)); E.areset(); this.p = E.lyNew(this.who, this.sk.p, this.ck.p, Q ? Q.p : 0, put(is), put(mg), put(order), order.length, this.place ? 1 : 0, this.wallsOn ? 1 : 0) >>> 0;
    if (this.cl) { const { x0, z0, sp, f, q, size, sub: m, K, D } = this.cl; E.lyCliffs(this.p, put(Float64Array.of(x0, z0, sp, f, q, size, m, K.length / 2, this.clv)), putIn(E, K), putIn(E, D)); }
  }
  // fn(box: { x0, z0, x1, z1 }) each time a chunk's surface arrives (physics on there): what was placed on today's ground
  // and roads within it (lamps, signals, trees, lanes) re-placed on the layout's
  // (returns the way to stop: what lives only for a flight (the street traffic, vehicles.js) stops at its end, or a kept
  // World's layout held every restart's)
  onActive(fn) { this.subs.push(fn); this.sq?.subs.push(fn); return () => { const S = this.sq?.subs, k = S ? S.indexOf(fn) : -1; if (k >= 0) S.splice(k, 1); const i = this.subs.indexOf(fn); if (i >= 0) this.subs.splice(i, 1); }; }
  // fn(c, on) each time a chunk's physics goes on (got: its fine mesh) or off (unload): the road worker's ground (ground.js
  // Ground.addChunk / dropChunk, #404), told in the order it happens; physData(c): what a Ground needs of it
  onChunk(fn) { (this.chunkSubs ||= []).push(fn); }
  physData(c) { const m = c.m.fine, P = c.phys; return { ix: c.ix, iz: c.iz, x0: c.x0, z0: c.z0, pos: m.pos, idx: m.idx, phys: m.phys, tk: m.tk, nc: P.nc, start: P.start, list: P.list }; }
  // today's ground and road materials: not drawn inside an active chunk
  clip(...mats) {
    const U = this.U;
    for (const m of mats) {
      if (!m || m.userData.layoutClip) continue; m.userData.layoutClip = true;
      setLook(m, lookKey(m) + '|layout3', [U], {}, m.look);
    }
  }
  // maps: the terrain's (World.terrainMaps) for the ground's material
  start(maps) {
    const loc = this.w.loc, look = regionLook(loc.id), yellow = look.yellow ? 1 : 0, skirt = terrainMaterial(maps, 'detail'); skirt.side = THREE.DoubleSide;
    // (the ground: the terrain's own material, a city's paving turned to each triangle's street (aAng), not the world's axes)
    const layGround = (U2) => { const ground = terrainMaterial(maps, 'detail'); setLook(ground, 'layoutGround', U2 ? [U2] : [], {}, ground.look); // (only the slabs turned: cityPaved reads the land cover where the point really is)
    return ground; }, ground = layGround(null);
    // (#565) the fine chunks with cliff detail (cliff.js): their real ledges in the mesh, the painted ones (shaders.js rockBands'
    // ledge cycles, rockCliff.y) and the rock relief's tilt (rockRel.y) at CLIFF_PAINT of the place's; the same program, its own uniforms
    const DU = maps?.detailU; this.matCliff = this.clv && DU?.rockCliff && DU.rockRel ? layGround({ rockCliff: { value: DU.rockCliff.value.clone().multiply(new THREE.Vector4(1, CLIFF_PAINT, 1, 1)) }, rockRel: { value: DU.rockRel.value.clone().multiply(new THREE.Vector4(1, CLIFF_PAINT, 1, 1)) } }) : null;
    // (yellow centre lines where today's roads paint them, the US places (roadSurface.js LOOK); a desert's verges and dirt
    // tracks a warm brown, the islands' coral sand, not the Alps' grey gravel)
    this.mats = { skirt, ground, tarmac: roadMat('asphalt_d', 0x5a5a5c, true, yellow), alley: roadMat('asphalt_d', 0x5a5a5c), gravel: roadMat('gravel_d', loc.desert ? 0x9c8468 : GRAVEL[REGION[loc.id]] ?? 0xa09684), pavers: roadMat('sidewalk_d', 0xa89a88), walk: sidewalkMaterial({ lean: this.w.qName === 'low' }), track: pathMaterial(REGION[loc.id], { lean: this.w.qName === 'low' }) }; // (track: the gravel's, today's tracks' look, its ruts)
    /* (#521: the chunks fade where there is imagery to fade from; a step's look is drawn from these same materials: kern/land.h) */
    const D = maps?.detailU; this.fades = !!D?.satHi;
    if (this.fades) for (const k of ['tarmac', 'alley', 'gravel', 'pavers', 'walk', 'track']) groundFade(this.mats[k], D);
    // (a railway's bed, its sleepers and rails (realBuildings.js's look), a rail bridge's deck and a rail tunnel's tube (roads.js's))
    Object.assign(this.mats, { ballast: roadMat('gravel_d', 0x4e463e), sleeper: new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.95 }), steel: new THREE.MeshStandardMaterial({ color: 0x8b9097, metalness: 0.8, roughness: 0.4 }),
      deck: new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.9 }), tube: new THREE.MeshStandardMaterial({ color: 0x6e6c66, emissive: 0x2a2924, roughness: 0.9, side: THREE.DoubleSide }) });
    // (the retaining walls (walls.js): grey stone in the Alps, concrete elsewhere; the paving's texture, in metres along and up (uv / 3))
    const stone = REGION[loc.id] === 'ch', wt = loader.load('tex/roads/sidewalk_d.jpg'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.colorSpace = THREE.SRGBColorSpace; if (stone) wt.repeat.set(2, 2);
    this.mats.wall = new THREE.MeshStandardMaterial({ map: wt, color: stone ? 0xf2ece2 : 0xffffff, roughness: 0.92 }); /* (the texture is the colour: a tint under it as well left the wall's albedo about 0.1, near black in shade) */
    this.ck.open(this.mats, !!this.matCliff); this.E.lyDrawn(this.p, this.fades ? 1 : 0);
    this.matList = [this.mats.ground, this.mats.alley, this.mats.gravel, this.mats.pavers, this.mats.ballast];
    // every material an empty stand-in (as roads.js's), so its shaders compile in the flight's warm-up, before any chunk
    // is drawn: the shadow ones too of those that cast one (a deck's, show; a retaining wall's, walls), drawn in the
    // warm-up's first frame (main.js warmShaders)
    /* (New mode, #642 P3: no stand-ins; the core draws the layout, src/gfx/layers/layout.js) */
    this.ensurePool();
  }
  // the workers (once: early, or start): their queue, and who posts to them (post: a Postbox's; tests give their own)
  ensurePool(post = null) {
    if (this.post || typeof Worker === 'undefined' && !post) return; this.post = post || new Postbox((o, r) => this.answer(o, r), () => { if (this.p) this.E.lyDead(this.p); }); this.E.lyWorkers(this.p, this.post.q, this.post.lanes.length); this.post.g = this.E.lyGen(this.p);
  }
  // the natural ground at a chunk's grid points (rules.js groundNode: today's terrain base without the roads' carving)
  lattice(L) { const grid = groundGrid(this.w); return { grid, G: latticeK(this.w, grid, latticeOf(L, grid), latticeHeights) }; }
  // how it stands (kern/laying.h lyState): meshes being made, files on their way, meshes to be taken in, meshes to be made; what is drawn; how it has gone so far (goto.py --stats: ring / view how
  // many, firstRingMs the ring fine, firstViewMs all of it drawn (from begin; earlyMs: early() was that long before); in flight mainMax / long the main thread's work here (ms, how many over 50 ms),
  // backlog the most fine meshes waiting within FINE_D, coarseNear the most chunks within FINE_D not drawn fine 2 s after they came in range, chunks / dropped how many are held / were let go)
  state() { return new Float64Array(this.E.memory.buffer, this.E.lyState(this.p) >>> 0, 5 + KEPT.length + STAGES.length); }
  num(k) { return this.p ? this.state()[k] : 0; }
  get busy() { return this.num(0); }
  get loading() { return this.num(1); }
  get done() { return { length: this.num(2) }; }
  get queue() { return { size: this.num(3) }; }
  get drawn() { return { size: this.ck.drawn }; }
  get stats() { if (!this.p) return null; const S = this.state(); if (!S[4]) return null; const o = { pool: this.post ? this.post.lanes.length : 0 }; KEPT.forEach((k, i) => { const v = S[5 + i]; o[k] = v === v ? v : null; }); return o; }
  // a chunk's file as the C++ holds it (a copy; none: null)
  fileOf(n) { if (!this.p) return null; const { E } = this, at = E.lyFile(this.p, n) >>> 0; return at ? new Uint8Array(E.memory.buffer, at, new Float64Array(E.memory.buffer, E.answer() >>> 0, 1)[0]).slice().buffer : null; }
  // a chunk's file had (tools)
  load(k) { let c = this.chunks.get(k); if (!c) { const e = this.index.get(k); this.E.lyLoad(this.p, this.sk.num(e.ix, e.iz)); c = this.chunks.get(k); } return c.ready.then(() => c); }
  // a chunk's place here, no file asked for (tools: what is put in by hand, got)
  hold(k) { const e = this.index.get(k), n = this.sk.num(e.ix, e.iz), c = new Chunk(this, e, n, 0); this.chunks.set(k, c); this.byNum[n] = c; return c; }

  // ---- what the C++ asks for, and says has come of it
  door(what, a, b, c, d) {
    const { E, p } = this; switch (what) {
      case HAND: return this.hand(a, b);
      case FETCH: this.fetch(a, b, c); return;
      case NEW: { const q = new Chunk(this, this.index.get(this.sk.key(a)), a, b); this.chunks.set(q.k, q); this.byNum[a] = q; return; }
      case NATURAL: { const g = groundGrid(this.w), q = this.byNum[a], G = latticeK(this.w, g, latticeOf({ x0: q.x0, z0: q.z0, size: this.size }, g), latticeHeights); E.lyNatural(p, g.x0, g.z0, g.sp, g.f || 0, g.wl ?? -Infinity, this.w.waterLevel ?? NaN, landed(E, new Uint8Array(G.buffer, G.byteOffset, G.byteLength)), G.length); return; }
      case PLACE: return WorldK.of(this.w).E.place;
      case YIELD: return this.yields?.() ? 1 : 0;
      case FLYING: return this.ck.inFlight() ? 1 : 0;
      case POST: this.send(a, b, c, d); return;
      case LOST: this.lose(this.byNum[a], b, c); return;
      case ON: this.came(this.byNum[a], this.take(b)); return;
      case IN: { const q = this.byNum[a], S = this.size, box = { x0: q.x0, z0: q.z0, x1: q.x0 + S, z1: q.z0 + S, k: q.k }; for (const f of this.subs) f(box); return; } // (what stands on it re-placed: onActive)
      case OFF: this.left(this.byNum[a]); return;
      case LEFT: this.take(a); return;
      case SEND: this.ck.K.pen.send(); return;
      case MOVED: this.ck.ver = this.sk.version; this.winSync(); return;
      case STAT: if (a === 3) jobStat('layout.fine', 'n_' + WHY[c], 0); else jobStat('layout.' + LEVEL[b], ['queue', 'hold', 'apply'][a], c);
    }
  }
  take(id) { const m = this.made.get(id); this.made.delete(id); return m; }
  // a chunk's file (kind 0) or its baked points (1), if in hand: given (1), or not (0); -1: not this game's (points: bakedOk). 2: only whether its file is
  hand(n, kind) {
    const e = this.index.get(this.sk.key(n)), P = PREMESH.get(this.dir)?.pts, give = (b) => { const u = b instanceof Uint8Array ? b : new Uint8Array(b); this.E.lyHand(this.p, landed(this.E, u), u.length); return 1; };
    if (kind === 2) return this.pre?.has(e.file) || P?.has(e.file) ? 1 : 0;
    if (kind === 1) { const b = P?.get(e.pm), ok = this.bakedNow(); if (ok === false) return -1; if (!b || !ok) return 0; P.delete(e.pm); return give(b); } // (fetched with the place, #409)
    if (!e.file) { this.byNum[n].yes(); return give(groundBytes(e.ix, e.iz, !!this.w.loc.city)); } // (only ground: worked out, not fetched)
    const b = this.pre?.get(e.file) || P?.get(e.file); if (!b) return 0; this.pre?.delete(e.file); P?.delete(e.file); this.byNum[n].yes(); return give(b);
  }
  fetch(n, kind, uid) {
    const c = this.byNum[n], e = this.index.get(c.k), came = (b, how = 0) => { if (this.p) this.E.lyCame(this.p, n, kind, uid, b ? landed(this.E, b) : 0, b ? b.byteLength : 0, how); };
    const get = (f) => fetch(this.dir + f).then((r) => (r.status === 404 ? came(null, W_NONE) : gunzipped(r).then((b) => { came(b); c.yes(); }))).catch((err) => { console.warn('[layout]', f, err?.message || err); came(null, W_LOST); });
    if (kind) this.bakedOk().then((ok) => (ok ? get(e.pm) : came(null, W_KEY)), (err) => { console.warn('[layout]', err.message); came(null, W_LOST); }); else get(e.file);
  }
  // a stored file that can't be used, and why: the load is stopped by it (main.js), till the first view is in; after that it is only said
  lose(c, points, why) { const e = this.index.get(c.k), err = new Error(`${this.dir}${(points ? e.pm : e.file) || `index.json (${c.k})`}: ${WRONG[why]}`); console.error('[layout]', err.message); c.no(err); if (this.stats?.firstViewMs == null) this.broken ||= err; }
  // a job to its worker, or with none done here, after what asked for it. (walls: where in its points its retaining walls are, how many numbers)
  send(at, lv, walls, n) {
    const o = errand(this.E, at), pts = o.ext[1]; o.level = LEVEL[lv]; o.walls = lv === FINE ? n ? new Float32Array(pts.buffer.slice(pts.byteOffset + walls, pts.byteOffset + walls + n * 4)) : new Float32Array(0) : null;
    if (o.worker < 0) Promise.resolve().then(() => this.answer(o, run(o))); else this.post.post(o, 'layout.' + o.level, this.post.g);
  }
  // its answer: what physics reads of it stays here till it is taken in; what is drawn of it goes in at once
  answer(o, r) {
    if (!this.p) return; const { E, p } = this, ms = r.ms || 0; if (r.end !== DONE) { console.warn('[layout] a chunk failed to mesh:', this.sk.key(o.of) + ':' + o.level, r.why); E.lyAnswer(p, o.n, 0, 0, 1); return; }
    const { m, B } = chunkRead(o, r.bufs); jobStat('layout.' + o.level, 'w_kern', ms); this.made.set(o.n, m); E.lyAnswer(p, o.n, landed(E, B), ms, 0);
  }
  // (tools: a mesh made by hand, got: its number)
  stash(m) { const id = (this.stashed = (this.stashed || 0) - 1); this.made.set(id, m); return id; }
  // a mesh taken in (m: what physics reads, null: a coarse one's; B: what is drawn of it; null: tools)
  got(c, level, m, B) { if (!this.p) return; const { E, p } = this; if (this.byNum[c.n] !== c) this.byNum[c.n] = c; if (c.bytes && !E.lyFile(p, c.n)) E.lyGive(p, c.n, landed(E, c.bytes), c.bytes.byteLength); E.lyGot(p, c.n, level === 'fine' ? FINE : COARSE, this.stash(m), B ? landed(E, B) : 0); }
  // physics starts with the fine mesh
  came(c, m) {
    c.m.fine = m; c.phys = m.index || physIndex(c.L, m); this.active.set(c.k, c); this.act.set(akey(c.ix, c.iz), c); this.on = true;
    sharePhys(m, c.phys); if (this.wallsOn && m.walls?.length) c.wallSeg = m.walls; /* (its retaining walls, walls.js: segments of SEG_N; what runs into them: hitsK.js) */ if (this.chunkSubs) for (const f of this.chunkSubs) f(c, true);
  }
  // one let go of: its physics off
  left(c) { if (c.phys && this.chunkSubs && this.act.has(akey(c.ix, c.iz))) for (const f of this.chunkSubs) f(c, false); this.byNum[c.n] = null; this.active.delete(c.k); this.act.delete(akey(c.ix, c.iz)); this.chunks.delete(c.k); this.on = this.active.size > 0; }
  unload(c) { this.E.lyDrop(this.p, c.n); }
  // the bake's fine points of a chunk (#475, meshPack.js: the first ~70% of fine meshing, which was ~95% of the workers' time) are fetched beside its file, and only if they're today's
  // (bakedOk: the mesh code and ground grid as baked; then each chunk's natural ground, kern/laying.h make)
  // whether the index's meshes are today's: its mk the mesh code's (MESH_CODE, fetched: the game's files are served as they
  // are) and the ground grid's key (meshPack.js meshKey); once a Layout
  // the same, now, from the text fetched with the place (prefetchMeshes); null: not fetched
  bakedNow() { if (this.bakedN !== undefined) return this.bakedN; const t = PREMESH.get(this.dir)?.code; return t ? (this.bakedN = this.ours(t)) : null; }
  ours(t) { return this.mk != null && meshKey(t, groundGrid(this.w)) === this.mk; }
  async bakedOk() { const ok = this.bakedNow(); if (ok != null) return ok; const t = await (this.codeP ||= texts().finally(() => { this.codeP = null; })); return this.bakedN ?? (this.bakedN = this.ours(t)); } // (rejected: the code couldn't be had to tell by)
  // the chunks over these boxes ([x0, z0, x1, z1], ...) wanted fine first, in place of the last call's (what a caller waits on: the city's next low tiles, 1 km square, reach ~1.6 km past FINE_D: behind
  // every coarse mesh in reach, a tile's far chunks never came while the worker was busy, and the city built nothing, #475)
  needIn(boxes) { if (!this.p) return; const { E } = this; E.areset(); E.lyNeed(this.p, putIn(E, Float64Array.from(boxes.flat()), E.aalloc), boxes.length); }
  // whether the city has groups in view to build (realCity.js tallViewWait): one mesh a worker at a time then, the city's job behind at most one of them
  set yieldFar(f) { this.yields = f; if (this.p) this.E.lyYields(this.p, f ? 1 : 0); }
  // the next meshes given out, if there is room (the city's groups built: the far ones go on)
  pump() { if (this.p) this.E.lyPump(this.p); }
  // until the first view is in (behind the loading screen) a mesh is drawn as it arrives; then a few a frame (update)
  eager() { return !this.p || !!this.E.lyEager(this.p); }
  // on each side of a chunk with no layout chunk beside it (the layout's outer edge), today's terrain there at the side's
  // edge points (World.sampleGrid without the layout), for its ground to meet (mesh.js edgeH), for a mesh a tool makes (the game's: kern/laying.h edges); null if none
  edgeH(c) {
    const L = c, S = this.size, n = Math.round(S / EDGE_STEP) + 1, w = this.w; let out = null;
    for (const [sd, dx, dz] of [['w', -1, 0], ['e', 1, 0], ['s', 0, -1], ['n', 0, 1]]) { if (this.index.has((c.ix + dx) + ',' + (c.iz + dz))) continue;
      const H = new Float32Array(n), was = this.on; this.on = false;
      for (let i = 0; i < n; i++) { const u = i * EDGE_STEP; H[i] = dx ? w.sampleGrid(dx < 0 ? L.x0 : L.x0 + S, L.z0 + u) : w.sampleGrid(L.x0 + u, dz < 0 ? L.z0 : L.z0 + S); }
      this.on = was; (out ||= {})[sd] = H; }
    const has = (dx, dz) => this.index.has((c.ix + dx) + ',' + (c.iz + dz)), cs = [[0, 0, -1, -1], [S, 0, 1, -1], [0, S, -1, 1], [S, S, 1, 1]].map(([u, v, dx, dz]) => { if (has(dx, 0) && has(0, dz) && has(dx, dz)) return null; const was = this.on; this.on = false; const h = w.sampleGrid(L.x0 + u, L.z0 + v); this.on = was; return h; });
    if (cs.some((h) => h != null)) (out ||= {}).c = cs;
    return out;
  }
  isDrawn(k) { const e = this.index.get(k); return !!e && this.sk.drawn(this.sk.num(e.ix, e.iz)); }
  // the fading chunks a step on (tools)
  fadeOn(now) { if (this.p) this.sk.fade(now); }
  // the place's start, about (World's constructor, before the rest of the World is built: main.js startFlight's guess): the chunks within LOAD_D of it that are in hand (pre: fetched with the
  // place, realworld.js loadReal; only ground) given to the workers now, fine within FINE_D, coarse beyond, so they're meshed while the World is built. Not those on the layout's outer edge (their
  // edge heights are today's terrain's, not built yet): those once it is (edges)
  early(x, z, pre, edges = false) { this.pre = pre; this.cam.x = x; this.cam.z = z; this.ensurePool(); this.E.lyEarly(this.p, x, z, edges ? 1 : 0); }
  // the flight's start (main.js buildFlight, at the spawn, before its shaders compile): its chunks fetched and meshed from now (those early() gave out, already), and the first view (World.loaded
  // holds the loading screen for it): fine within FINE_D, drawn within LOAD_D. (The start's points not taken by now: fetched again if wanted)
  begin(x, z) { if (!this.p) return; this.cam.x = x; this.cam.z = z; PREMESH.get(this.dir)?.pts.clear(); this.E.lyBegin(this.p, x, z); }
  // each frame: the camera's track; the chunks about it fetched and asked for (fine near, coarse further); the meshes arrived drawn (a few a frame); each drawn at its level
  update(cam) {
    if (!this.p) return; const { x, y, z } = cam.position; this.cam.x = x; this.cam.z = z; if (!this.num(4)) this.begin(x, z);
    this.E.lyRun(this.p, x, y, z, STEP.on ? 1 : 0, STEP.on || typeof Worker === 'undefined' ? 1 : 0, budgetAt()); if (!this.p) return; const S = this.state(); STAGES.forEach((k, i) => sub('lay.' + k, S[5 + KEPT.length + i])); // (stages timed for a long frame's record, diag.js)
  }
  /* the shaders' window of drawn chunks (WIN) about the camera, as it is now */
  winSync() { const { i, j, n, s } = this.sk.window(this.U.layBits.value); this.U.layWin.value.set(i * s, j * s, s, n); }
  /* whether every chunk over x0..x1, z0..z1 is drawn */
  drawnOver(x0, z0, x1, z1) { return this.sk.covered(x0, z0, x1, z1); }
  /* cover for a square that moves (World.near's patch and detail, closeUpK.js: x0..x1, z0..z1 now) */
  coverRect(o, x0, z0, x1, z1) { if (this.mats) o.covered = this.drawnOver(x0, z0, x1, z1); }
  // whether the first view is in (World.loaded: the loading screen waits for it); how much of it is, 0 to 1
  viewReady() { return !this.p || !!this.E.lyReady(this.p); }
  firstView() { return this.p ? this.E.lyFirst(this.p) : 1; }
  /* the active chunk holding (x, z), or undefined: by a numeric key (World.sampleGrid asks this many times a frame; a
     string key per call was most of its cost) */
  at(x, z) { return this.chunkAt(Math.floor(x / this.size), Math.floor(z / this.size)); }
  chunkAt(i, j) { return this.lazy ? this.active.get(i + ',' + j) : this.act.get(akey(i, j)); } /* (lazy: Node's, tools/test/node/world.mjs, meshing on a miss) */
  // the height to place things at (x, z) on (lamps, signals, lanes, building bases): the surface's, NaN outside the active chunks
  placeY(x, z) { return this.place && (this.on || this.sq) ? this.heightAt(x, z) : NaN; }
  // the physics height at (x, z) (NaN outside the active chunks)
  heightAt(x, z, out, memo) { if (this.sq?.here(x, z)) return this.sq.height(x, z); const c = this.at(x, z); return c ? physAt(c.L, c.m.fine, c.phys, x, z, out, memo || c.phys) : NaN; } /* (memo: an object of the caller's own holding the triangle it found last, physAt) */
  // flight_perf's lateness (#475): of the baked chunks whose middles are within D m of (x, z), how many have nothing drawn
  // yet (bare: today's ground shows there) and how many aren't drawn fine
  lateNow(x, z, D) { const [bare, coarse] = new Float64Array(this.E.memory.buffer, this.E.lyLate(this.p, x, z, D) >>> 0, 2); return { bare, coarse }; }
  // whether every chunk over the square x0..x1, z0..z1 that will be in (baked, in reach of the camera) is in: what's
  // built over it then stands on the layout's surface, not today's ground (realCity.js: a low tile waits for it)
  readyIn(x0, z0, x1, z1) { return !!this.E.lyReadyIn(this.p, x0, z0, x1, z1); }
  // the surface kind (format.js KIND) at (x, z), -1 outside the active chunks
  kindAt(x, z) { if (!this.place) return -1; if (this.sq?.here(x, z)) return this.sq.kind(x, z); const c = this.at(x, z); if (!c) return -1; const h = physAt(c.L, c.m.fine, c.phys, x, z, this.o2); return h === h ? c.m.fine.tk[this.o2[0]] : -1; }
  // whether (x, z) is on the layout's paving (tarmac, kerb, pavement, verge, pavers, gravel, an alley): nothing grows there
  pavedAt(x, z) { const k = this.kindAt(x, z); return k >= KIND.tarmac && k !== KIND.out; }
  // the street nearest (x, z) in an active chunk (not the ways off the network), within reach of its centre line:
  // { px, pz (the nearest point of its centre line), nx, nz (from there towards (x, z)), d, hw } or null
  edgeAt(x, z, reach = 30) { const { E } = this; E.areset(); const p = E.aalloc(48) >>> 0; if (!E.lyEdge(this.p, x, z, reach, p)) return null; const [px, pz, nx, nz, d, hw] = new Float64Array(E.memory.buffer, p, 6); return { px, pz, nx, nz, d, hw }; }
  dispose() { if (this.gone) return; this.gone = true; this.byNum.fill(null); this.kernOf?.E.lyHere(0); /* (no lamp asks it any more) */ this.E.lyEnd(this.p); this.p = 0; closed(this.who); this.post?.close(); this.ck.free(); this.sk.free(); this.made.clear(); }
}

// a paved surface: its photo texture over a base colour (world-space, metres), and on the tarmac the markings from the
// layout's road coordinates for the carriageway's four nearest streets' lines (mesh.js rib.mark; aM0 .. aM7, two per line:
// along, across, past each of its four nearest mouths, half width (0: none), lanes | one-way 16 | painted 32 | zebra 64;
// aM8, aM9: each line's stretch along it), the street nearest past its half width taken per fragment, and its nearest mouth: lane lines, the centre line (New
// York's double yellow) and a crossing's zebra at each junction's mouth (tools/bake/markcheck.mjs picks the same)
// a street line's distance past its nearest mouth (of four), and its score: how far past its half width (beyond its
// stretch along the line, S: from its stretch's end), less 1e4 inside
// its carriageway within its crossing's band, for a line nearest somewhere in the triangle (lane bits 128; two streets
// overlapping without a junction: the crossing's street holds the band, so its zebra stays whole); the lowest score is taken (tools/bake/markcheck.mjs mark: the same)
// mLine: how much of a pixel h m either side of d (across the street, from a line's middle) a line w m either side of its
// middle covers (a box filter: a line thinner than a pixel is faint, not a pixel wide at full strength: #521, the lines
// were bold out to the fine ring's edge and popped there, where the ground map has none)
/* (#521) the fine level's paved materials (the streets, pavements, paving, gravel) turned to the ground's look (the
   imagery, with the ground map drawn in: shaders.js realGround, as the terrain's material shows it, the coarse level's)
   by uGF (1: their own look; 0: the ground's), which a fading chunk is drawn with a step at a time (kern/land.h; 1 here),
   the same program as the materials' own (their cache key) with the imagery read in the one branch, taken for a whole draw
   (a uniform). A real place's only (the imagery's uniforms: maps.detailU, D) */
function groundFade(m, D) {
  setLook(m, lookKey(m) + '|groundFade', [() => Object.fromEntries(['satHi', 'satHiR', 'satSun', 'satGain', 'satDeshade', 'satCliff', 'satWB', 'rockBand', 'rockK'].map((k) => [k, D[k]])), { uGF: { value: 1 } }], {}, m.look);
  return m;
}
function roadMat(texName, color, marks = false, yellow = 0) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 }), T = tex(texName);
  setLook(m, 'layoutRoad|' + marks, [{ tDet: { value: T }, uYellow: { value: yellow } }]);
  // (the texture and the yellow are uniforms: asphalt without marks, gravel, pavers and the pavements one program, not three)
  return m;
}

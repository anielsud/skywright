// The baked road layout in a World (#294; on unless ?layout=0: format.js layoutWanted). A place's chunks
// stream in about the camera (LOAD_D; dropped past DROP_D; the start's fetched with the place and meshed while the World
// is built: early): each fetched, meshed in a pool of workers (mesh.js, and what it's drawn with,
// draw.js; fine within FINE_D, coarse beyond, the same edge points at both levels; fine near the camera's track first,
// then coarse, so the start's first view is in before the loading screen goes and what's ahead before it's in reach; a
// chunk is drawn from its first mesh in, coarse until fine, today's ground and roads until then), drawn as one mesh (the ground
// with the terrain's own material, the streets with the layout's and today's pavement), and physics (World.sampleGrid /
// groundAt) reading its fine mesh. Inside an active chunk, today's roads, kerbs, junction boxes, pavements and ground
// (coarse, patch and detail) don't draw (clip: a mask of the active chunks their shaders read); where an active chunk
// meets today's ground (past the layout's extent, a chunk that failed a check, or one not in yet) a skirt closes the gap, and on
// the extent's outer edge its ground takes today's terrain's heights (edgeH). The extent (tools/bake/layout.mjs extentOf)
// covers the World's core and every chunk with roads; a chunk with nothing of the network in reach is only ground, worked
// out here, not fetched (format.js groundBytes). The airfield's runways, apron and
// landside road, the stunt sites' pads and the land past the core are in the natural ground (rules.js groundNode). Bridges' decks and tunnels' tubes stay today's (roads.js), the layout meeting them at their heights, a skirt closes the gap.
import * as THREE from 'three';
import { freeze } from '../freeze.js';
import { decodeLayout, KIND, indexChunks, groundBytes } from './format.js';
import { physIndex, physAt, latticeOf, EDGE_STEP, ZEBRA_IN, ZEBRA_OUT } from './mesh.js';
import { cliffFor, cliffJob, cliffLevel, meshCliff } from './cliff.js';
import { drawBuffers, railBuffers } from './draw.js';
import { catIndex } from '../weld.js';
import { groundGrid, latticeHeights } from './rules.js';
import { MESH_CODE, meshKey, gHash, unpackMesh } from './meshPack.js';
import { applySurface, mergeRails, holeTest } from './surface.js';
import { SEG_N } from './walls.js';
import { shareable, isShared, canShare } from '../ground.js';
import { streamPool, jobStat } from '../pool.js';
import { grant, sub, spent } from '../frameBudget.js';
import { STEP } from '../stepClock.js';
import { sidewalkMaterial, pathMaterial, regionLook, REGION } from '../roadSurface.js';
// the gravel (tracks and verges): a region's own where it differs (Bora Bora's tracks and verges are coral sand and dirt)
const GRAVEL = { fr: 0xc8b48e };
import { terrainMaterial, waterMaterial, FOG, REAL_GROUND_GLSL } from '../shaders.js';
import { drawLate, WATER_ORDER } from '../drawOrder.js';
import { layKey } from '../laneBake.js';

const WALL_REACH = 30; /* (m: a retaining wall's box reaches at most this far from the 50 m cell its middle is filed under (a segment is a few metres)) */
const CLIFF_PAINT = 0.4; // (#565: the painted ledges' and the rock relief's share on chunks with cliff detail: matCliff)
const FINE_D = 900, LOAD_D = 2500; // metres from the camera to a chunk's middle: fine within FINE_D; fetched within LOAD_D
// (#521) a chunk turning fine in flight fades in over FADE_S s (its streets, pavements and paving from the ground's own
// look, the imagery with the ground map drawn in, which the coarse level shows, to their own: groundFade), and one
// turning coarse fades out first: the hand-off between the levels is a blend, not a 500 m square turning sharp at once
const FADE_S = 2;
// the meshing workers: the stream pool's (pool.js, #404 step 4), shared with the city's and the roads' jobs; made once a
// session (main.js asks for it when a flight starts, while the place's data downloads, #371)
let GEN = 0;
// how far ahead (s) the camera's track is looked along, at its speed, for what to fetch and mesh first (prefetch: a
// chunk ahead meshed before it's in reach); and the main thread's time (ms) a frame gives arrived meshes (at least one)
const AHEAD = 4, BUDGET = 6, REMERGE = 400, MERGE_WAIT = 1000;
// a chunk further than DROP_D from the camera is dropped (its meshes, physics and bytes; fetched and meshed again on the
// way back, within LOAD_D: the gap between the two keeps one at the edge from coming and going)
const DROP_D = 4000;
// (#409) the start's baked fine points and the mesh code's text, fetched with the place (main.js startFlight, beside
// realworld.js loadReal's chunk files): the World's early() then gives the start's chunks to the worker with their points at
// once, so they're meshed while the World is built and set up. Before, each chunk's points were fetched from early(), and the
// fetch's reply (and the mesh code's check, bakedOk) could only be taken once the page was free again: after the World
// build and the setup (~7.5 s at 4x CPU), and the worker sat idle all that time. dir (the place's layout/) -> { code, pts }
const PREMESH = new Map(), CODE = new Map();
const gz = (r) => { if (!r.ok) throw new Error(r.url + ' ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };
export async function prefetchMeshes(dir, [x, z], reach = 2600) {
  if (globalThis.SKY_BAKED_MESH === false) return; PREMESH.delete(dir);
  try { // (the code's text once a session; the points each start: a worker is handed them, they're its then)
    const code = CODE.get(dir) || Promise.all(MESH_CODE.map((f) => fetch(f).then((r) => (r.ok ? r.text() : null)))).catch(() => null); CODE.set(dir, code);
    const ix = await fetch(dir + 'index.json').then((r) => (r.ok ? r.json() : null)); if (!ix?.mk) return;
    const S = ix.size, pts = new Map();
    // (and the chunk files: realworld.js loadReal fetches them only with a place not yet in memory, so a second start in a
    // session had none in hand and meshed nothing while its World was built)
    await Promise.all(indexChunks(ix).filter((c) => Math.hypot((c.ix + 0.5) * S - x, (c.iz + 0.5) * S - z) <= reach).flatMap((c) => [c.pm, c.file]).filter(Boolean).map((f) => fetch(dir + f).then(gz).then((b) => pts.set(f, b)).catch(() => {})));
    PREMESH.set(dir, { code: await code, pts });
  } catch { /* (fetched by the chunks as before) */ }
}
const loader = new THREE.TextureLoader(), texCache = new Map();
const tex = (name) => { if (!texCache.has(name)) { const t = loader.load(`tex/roads/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; texCache.set(name, t); } return texCache.get(name); };
const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const NEAR_RAILS = ['sleeper', 'steel', 'paint']; /* (a fine chunk's own rails and sleepers, one mesh: nearRails; in the order they were drawn as two, the sleepers' material first) */
const BLOCK = 4; /* (chunks a side of a block, whose coarse surfaces are drawn as one mesh: blockMesh) */
const PARTS = ['tarmac', 'walk', 'track']; /* (a chunk's street ribbons, a mesh each: show; a coarse chunk's in its block's, blockMesh) */
/* (#474, draws) arrays laid end to end, one geometry: L [{ pos, nrm, idx, attrs: { name: [array, size] } }], the attributes
   the first has (all of them have the same: one kind of part) */
function catParts(L) {
  let nv = 0; for (const p of L) nv += p.pos.length / 3;
  const g = new THREE.BufferGeometry(), P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), A = {}; let o = 0;
  for (const [a, [X, size]] of Object.entries(L[0].attrs || {})) A[a] = [new X.constructor(nv * size), size];
  for (const p of L) { P.set(p.pos, o * 3); N.set(p.nrm, o * 3); for (const [a, [X, size]] of Object.entries(p.attrs || {})) A[a]?.[0].set(X, o * size); o += p.pos.length / 3; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); for (const [a, [X, size]] of Object.entries(A)) g.setAttribute(a, new THREE.BufferAttribute(X, size));
  g.setIndex(new THREE.BufferAttribute(catIndex(L.map((p) => [p.idx, p.pos.length / 3])), 1)); sphereOver(g, L.map((p) => p.pos)); return g;
}
/* (#474) a fine chunk's alleys (its surface's material 1: the tarmac's texture and colour, roadMat) drawn with its tarmac,
   their markings' coordinates all 0 (none painted: mScore), one draw not two. Their triangles out of the surface's groups,
   onto the tarmac's arrays (d changed once: show draws from it each time the chunk turns fine) */
function alleyIntoTarmac(d) {
  const s = d.surf, p = d.parts?.tarmac; if (d.alleyIn || !p || !s) return; d.alleyIn = true;
  const G = Array.from(s.groups), q = G.findIndex((v, k) => k % 3 === 2 && v === 1) - 2; if (q < 0) return;
  const st = G[q], n = G[q + 1], map = new Map(), loc = new Uint32Array(n);
  for (let x = 0; x < n; x++) { const v = s.idx[st + x]; let m = map.get(v); if (m === undefined) map.set(v, (m = map.size)); loc[x] = m; }
  const nv0 = p.pos.length / 3, nv = nv0 + map.size, pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3); pos.set(p.pos); nrm.set(p.nrm);
  for (const [v, m] of map) for (let a = 0; a < 3; a++) { pos[(nv0 + m) * 3 + a] = s.pos[v * 3 + a]; nrm[(nv0 + m) * 3 + a] = s.nrm[v * 3 + a]; }
  const attrs = {}; for (const [a, [X, size]] of Object.entries(p.attrs)) { const Y = new X.constructor(nv * size); Y.set(X); attrs[a] = [Y, size]; }
  const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(p.idx.length + n); idx.set(p.idx); for (let x = 0; x < n; x++) idx[p.idx.length + x] = loc[x] + nv0;
  d.parts.tarmac = { ...p, pos, nrm, attrs, idx, alleyAt: p.idx.length }; G.splice(q, 3); s.groups = G;
}
// a chunk's fine physics (the mesh physAt reads and its index) moved into shared memory once, as it goes active: a worker
// told of it (onChunk) reads the very arrays, nothing copied (ground.js). Never written after: meshChunk made them.
const sharePhys = (m, P) => { const sh = (a) => { if (isShared(a)) return a; const b = shareable(a.constructor, a.length); b.set(a); return b; }; if (!canShare()) return; m.pos = sh(m.pos); m.idx = sh(m.idx); m.phys = sh(m.phys); if (m.tk) m.tk = sh(m.tk); P.start = sh(P.start); P.list = sh(P.list); };
/* (#469: a merged mesh's bounding sphere from its parts' boxes, each worked out once for its array (BOXES), not by
   reading every vertex of the merge again: computeBoundingSphere over a block's rails, coarse surfaces or the skirts was
   most of a 100-230 ms merge frame on a throttled Mac, each time a chunk came, went or changed level) */
const BOXES = new WeakMap();
const boxOf = (P) => { let b = BOXES.get(P); if (b) return b; b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 2 < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z; if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z; }
  BOXES.set(P, b); return b; };
const sphereOver = (g, arrays) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const P of arrays) { const q = boxOf(P); for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], q[k]); b[k + 3] = Math.max(b[k + 3], q[k + 3]); } }
  if (!(b[3] >= b[0])) { g.computeBoundingSphere(); return; }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2); };
const akey = (i, j) => (i + 32768) * 65536 + (j + 32768); /* (an active chunk's numeric key: at) */
/* the drawn chunks the shaders read (clip): a bit a chunk over a WIN x WIN window of chunks about the camera, in uniforms,
   not a texture: a texture was one sampler more, and today's terrain at Ultra (4 cascades' shadow maps) already used all
   16 a GPU gives a fragment shader, so it didn't link and drew nothing. WIN 22: +-11 chunks (5.5 km at 500 m) from the
   camera's chunk, more than a drawn chunk's reach (dropped past DROP_D, 4 km, checked about every 100 m: scan); a
   chunk drawn outside the window is today's there too until it's dropped. */
const WIN = 22, WIN_U = 16; /* (WIN * WIN bits in WIN_U uints) */
const MASK_GLSL = 'uniform highp uint layBits[' + WIN_U + ']; uniform vec4 layWin;';
const maskTest = (xz) => '{ vec2 lc = floor((' + xz + ' - layWin.xy) / layWin.z); if (lc.x >= 0.0 && lc.y >= 0.0 && lc.x < layWin.w && lc.y < layWin.w) { highp int b = int(lc.y * layWin.w + lc.x); if (((layBits[b >> 5] >> uint(b & 31)) & 1u) != 0u) discard; } }';

export class Layout {
  // index: the place's layout/index.json ({ size, chunks: [{ ix, iz, file }], ground: [[iz, ix0, ix1]] (chunks only
  // ground: no file, format.js groundBytes), fallback }); dir: where its files are
  constructor(w, index, dir) {
    this.w = w; this.on = false; this.dir = dir; this.size = index.size; this.group = new THREE.Group(); this.group.name = 'layout'; freeze(this.group, true); /* (everything in it at the world's origin, never moved: no matrix walk over its hundreds of meshes a frame, freeze.js) */
    this.gen = ++GEN; // (this layout's jobs: a result from an earlier one's, still in a shared worker, is dropped)
    this.mk = index.mk ?? null; /* (the baked fine points' key: bakedOk) */ this.layKey = layKey(index); this.lanesBaked = !!index.lanes; /* (the baked lanes' key for this layout: laneBake.js, vehicles.js bakedLanes) */ const cs = indexChunks(index);
    // (#565) the cliff detail (cliff.js): its level for this World's tier, and the chunks the place's cliffs reach past the
    // layout's extent, added as ground-only ones (their natural ground the hi grid's, as the extent's own past the core)
    this.clv = w.loc ? cliffLevel(w.qName) : 0; this.cl = this.clv ? cliffFor(w.loc.id) : null; if (!this.cl) this.clv = 0;
    if (this.cl) { const have = new Set(cs.map((c) => c.ix + ',' + c.iz)); for (const k of this.cl.chunks.keys()) if (!have.has(k)) { const [ix, iz] = k.split(',').map(Number); cs.push({ ix, iz, file: null, cliff: true }); } }
    this.cliffGroup = new THREE.Group(); this.cliffGroup.name = 'layoutCliff'; freeze(this.cliffGroup, true); /* (the fine chunks with cliff detail: their own gpu_bench owner, #584) */ this.index = new Map(cs.map((c) => [c.ix + ',' + c.iz, c])); this.chunks = new Map(); this.active = new Map(); this.act = new Map(); this.queue = new Map(); this.busy = 0; this.loading = 0; this.uids = 0; this.done = []; this.cam = { x: 0, z: 0 }; this.vel = { x: 0, z: 0, t: 0, px: 0, pz: 0 }; this.drawn = new Set(); this.need = new Set(); this.workers = [];
    /* (#638 step 8 prototype: the measured surfaces' holes, index sh: holeAt) */ { const H = new Map(); for (const [k, e] of this.index) if (e.sh) H.set(k, holeTest({ ...e.sh, bits: Uint8Array.from(atob(e.sh.bits), (ch) => ch.charCodeAt(0)), packed: 1 })); this.holes = H.size ? H : null; }
    // the drawn chunks, a byte a chunk over the square holding every baked chunk (drawnOver; New York's reach past the hi
    // square); the shaders' copy is the window about the camera (WIN: winSync)
    const S = this.size, ix0 = Math.min(0, ...cs.map((c) => c.ix)), iz0 = Math.min(0, ...cs.map((c) => c.iz)); this.gx0 = ix0 * S; this.gz0 = iz0 * S; this.gn = Math.max(1, ...cs.map((c) => Math.max(c.ix - ix0, c.iz - iz0) + 1));
    this.maskData = new Uint8Array(this.gn * this.gn); this.win = { x: NaN, z: NaN };
    this.U = { layBits: { value: new Uint32Array(WIN_U) }, layWin: { value: new THREE.Vector4(0, 0, S, 0) } }; /* (layWin: the window's corner (m), a chunk's size, WIN; 0 wide until the first chunk's drawn) */
    this.out = [0, 0, 1, 0]; this.skirts = new Map(); this.blocks = new Map(); this.blocksDirty = new Set(); this.rblocks = new Map(); this.rdirty = new Set(); this.maskVer = 0; this.coverVer = -1; this.coverRects = []; this.coverList = null; this.warm = []; this.subs = []; this.o2 = [0, 0, 0, 0];
    this.wallsOn = !(typeof location !== 'undefined' && /[?&]laywalls=0\b/.test(location.search || '')); /* (false: no retaining walls drawn or felt (?laywalls=0, to compare shots)) */
    this.place = !(typeof location !== 'undefined' && /[?&]layplace=0\b/.test(location.search || '')); // (false: what stands on the roads placed as before this (?layplace=0, to compare shots))
  }
  // fn(box: { x0, z0, x1, z1 }) each time a chunk's surface arrives (physics on there): what was placed on today's ground
  // and roads within it (lamps, signals, trees, lanes) re-placed on the layout's
  onActive(fn) { this.subs.push(fn); }
  // fn(c, on) each time a chunk's physics goes on (got: its fine mesh) or off (unload): the road worker's ground (ground.js
  // Ground.addChunk / dropChunk, #404), told in the order it happens; physData(c): what a Ground needs of it
  onChunk(fn) { (this.chunkSubs ||= []).push(fn); }
  physData(c) { const m = c.m.fine, P = c.phys; return { ix: c.ix, iz: c.iz, x0: c.L.x0, z0: c.L.z0, pos: m.pos, idx: m.idx, phys: m.phys, tk: m.tk, nc: P.nc, start: P.start, list: P.list }; }
  // today's ground and road materials: not drawn inside an active chunk
  clip(...mats) {
    const U = this.U;
    for (const m of mats) {
      if (!m || m.userData.layoutClip) continue; m.userData.layoutClip = true;
      const ob = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = function (sh, r) {
        ob.call(this, sh, r); Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLayXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLayXZ; ' + MASK_GLSL)
          .replace('void main() {', 'void main() {\n  ' + maskTest('vLayXZ'));
      };
      m.customProgramCacheKey = () => key + '|layout3';
    }
  }
  // today's water materials (World.buildWater: ShaderMaterials, their world position vW): not drawn inside an active chunk
  clipWater(...mats) {
    const U = this.U;
    for (const m of mats) {
      if (!m || m.userData.layoutClip) continue; m.userData.layoutClip = true;
      const key = m.customProgramCacheKey();
      m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U);
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', MASK_GLSL + '\nvoid main() {\n  ' + maskTest('vW.xz')); };
      m.customProgramCacheKey = () => key + '|layoutWater2';
    }
  }
  // maps: the terrain's (World.terrainMaps) for the ground's material
  start(maps) {
    const loc = this.w.loc, look = regionLook(loc.id), yellow = look.yellow ? 1 : 0, skirt = terrainMaterial(maps, 'detail'); skirt.side = THREE.DoubleSide;
    // (the ground: the terrain's own material, a city's paving turned to each triangle's street (aAng), not the world's axes)
    const layGround = (U2) => { const ground = terrainMaterial(maps, 'detail'), ob = ground.onBeforeCompile; ground.onBeforeCompile = function (sh, r) { ob.call(this, sh, r); if (U2) Object.assign(sh.uniforms, U2);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAng; varying float vAng;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAng = aAng;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAng; vec2 layRot(vec2 p) { float c = cos(vAng), s = sin(vAng); return vec2(c * p.x + s * p.y, -s * p.x + c * p.y); }').replace('cityPave(vTW.xz,', 'cityPave(layRot(vTW.xz),'); }; // (only the slabs turned: cityPaved reads the land cover where the point really is)
    ground.customProgramCacheKey = () => 'layoutGround'; return ground; }, ground = layGround(null);
    // (#565) the fine chunks with cliff detail (cliff.js): their real ledges in the mesh, the painted ones (shaders.js rockBands'
    // ledge cycles, rockCliff.y) and the rock relief's tilt (rockRel.y) at CLIFF_PAINT of the place's; the same program, its own uniforms
    const DU = maps?.detailU; this.matCliff = this.clv && DU?.rockCliff && DU.rockRel ? layGround({ rockCliff: { value: DU.rockCliff.value.clone().multiply(new THREE.Vector4(1, CLIFF_PAINT, 1, 1)) }, rockRel: { value: DU.rockRel.value.clone().multiply(new THREE.Vector4(1, CLIFF_PAINT, 1, 1)) } }) : null;
    // (yellow centre lines where today's roads paint them, the US places (roadSurface.js LOOK); a desert's verges and dirt
    // tracks a warm brown, the islands' coral sand, not the Alps' grey gravel)
    this.mats = { skirt, ground, tarmac: roadMat('asphalt_d', 0x5a5a5c, true, yellow), alley: roadMat('asphalt_d', 0x5a5a5c), gravel: roadMat('gravel_d', loc.desert ? 0x9c8468 : GRAVEL[REGION[loc.id]] ?? 0xa09684), pavers: roadMat('sidewalk_d', 0xa89a88), walk: sidewalkMaterial({ lean: this.w.qName === 'low' }), track: pathMaterial(REGION[loc.id], { lean: this.w.qName === 'low' }) }; // (track: the gravel's, today's tracks' look, its ruts)
    /* (#521: the same materials fading in or out, a set for each of FADE_N steps: fadeSet) */
    const reg = REGION[loc.id], lean = this.w.qName === 'low', D = maps?.detailU;
    this.fadeMake = D?.satHi ? (u) => ({ tarmac: groundFade(roadMat('asphalt_d', 0x5a5a5c, true, yellow), D, u), alley: groundFade(roadMat('asphalt_d', 0x5a5a5c), D, u), gravel: groundFade(roadMat('gravel_d', loc.desert ? 0x9c8468 : GRAVEL[reg] ?? 0xa09684), D, u), pavers: groundFade(roadMat('sidewalk_d', 0xa89a88), D, u), walk: groundFade(sidewalkMaterial({ lean }), D, u), track: groundFade(pathMaterial(reg, { lean }), D, u) }) : null;
    this.fadeSets = []; this.fading = new Set(); this.fadeT = 0;
    if (this.fadeMake) { const one = { value: 1 }; for (const k of ['tarmac', 'alley', 'gravel', 'pavers', 'walk', 'track']) groundFade(this.mats[k], D, one); } // (their own look: the same programs as the steps', none compiled in flight)
    // (a railway's bed, its sleepers and rails (realBuildings.js's look), a rail bridge's deck and a rail tunnel's tube (roads.js's))
    Object.assign(this.mats, { ballast: roadMat('gravel_d', 0x4e463e), sleeper: new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.95 }), steel: new THREE.MeshStandardMaterial({ color: 0x8b9097, metalness: 0.8, roughness: 0.4 }),
      railPair: railPair(), deck: new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.9 }), tube: new THREE.MeshStandardMaterial({ color: 0x6e6c66, emissive: 0x2a2924, roughness: 0.9, side: THREE.DoubleSide }) });
    // (the retaining walls (walls.js): grey stone in the Alps, concrete elsewhere; the paving's texture, in metres along and up (uv / 3))
    const stone = REGION[loc.id] === 'ch', wt = loader.load('tex/roads/sidewalk_d.jpg'); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.colorSpace = THREE.SRGBColorSpace; if (stone) wt.repeat.set(2, 2);
    this.mats.wall = new THREE.MeshStandardMaterial({ map: wt, color: stone ? 0xf2ece2 : 0xffffff, roughness: 0.92 }); /* (the texture is the colour: a tint under it as well left the wall's albedo about 0.1, near black in shade) */
    { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2)); const m = new THREE.Mesh(g, this.mats.wall); m.frustumCulled = false; m.name = 'layout wall warm-up'; this.group.add(m); this.warm.push(m); } /* (always there: its shader compiled with the rest, not when the first wall arrives) */
    this.matList = [this.mats.ground, this.mats.alley, this.mats.gravel, this.mats.pavers, this.mats.ballast];
    this.matListCliff = this.matCliff ? [this.matCliff, ...this.matList.slice(1)] : this.matList;
    // the water: today's plane and shore mesh (World.buildWater) don't draw inside an active chunk, whose own water is its
    // surface's part under the water level (water()), so the shore is the layout's ground's, not today's carved grid's
    this.waterReady();
    // every material an empty stand-in (as roads.js's), so its shaders compile in the flight's warm-up, before any chunk
    // is drawn: the shadow ones too of those that cast one (a deck's, show; a retaining wall's, walls), drawn in the
    // warm-up's first frame (main.js warmShaders)
    for (const [k, mt] of Object.entries(this.mats)) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(9, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); const me = new THREE.Mesh(g, mt); me.name = 'layout warm ' + k; me.frustumCulled = false; me.castShadow = k === 'deck' || k === 'wall'; this.group.add(me); this.warm.push(me); }
    this.warmed = true; this.ensurePool();
  }
  // the water (once the World's is built: World.buildWater runs after buildTerrain, which starts the layout; until #358 it was
  // never hooked up, so today's plane drew through every chunk where the layout's ground lay under the water level, a dry
  // cutting filled to it, and the layout's own water (water()) was never drawn): today's plane and shore mesh not drawn
  // inside an active chunk, the layout's water material, and its warm-up stand-in
  waterReady() {
    const w = this.w; if (!this.mats || this.mats.water || !w.waterMat) return;
    this.clipWater(w.waterMat, ...(w.shoreWater?.children || []).map((o) => o.material)); this.mats.water = waterMaterial({ U: w.waterMat.userData.U, shore: true, vdepth: true, lite: w.waterMat.userData.lite });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(9, 3)); g.setAttribute('aDepth', new THREE.Float32BufferAttribute(3, 1)); if (!this.warmed) return; /* (in start: its loop below gives every material one) */ const me = new THREE.Mesh(g, this.mats.water); me.name = 'layout warm water'; me.frustumCulled = false; this.group.add(me); this.warm.push(me);
  }
  // the meshing workers (once: early, or start)
  ensurePool() {
    // (the arrived meshes: drawn straight away until the first view is in (behind the loading screen), then a few a frame (update))
    const P = streamPool(); if (this.workers.length || !P) return;
    this.workers = P.ws; this.pool = P;
    // (a reply: this layout's if its generation; a chunk that throws (err): that chunk stays today's, the worker goes on)
    this.onLay = P.layout = (d, wk) => { if (d.gen !== this.gen || !d.mine) return; /* (an earlier layout's, still in the worker: dropped; pool.js layDone took it off the worker's list) */ const t0 = performance.now(); this.busy--;
      if (d.err) { console.warn('[layout] a chunk failed to mesh:', d.id + ':' + d.level, d.err); this.pump(); return; }
      const st = this.stats; if (st) { st.meshed++; st.workMs += d.ms; } if (d.st) for (const f in d.st) jobStat('layout.' + d.level, 'w_' + f, d.st[f]); /* (the worker's stages: layoutWork.js) */ if (this.eager()) this.arrive(d); else { d.tr = t0; this.done.push(d); } this.pump(); this.note(t0); }; /* (d.tr: its wait to be applied, arrive) */
    P.layoutErr = (wk) => { this.busy -= wk.lay.filter((e) => e.gen === this.gen).length; wk.lay.length = 0; this.pump(); }; // (the worker failed: its chunks lost, asked again by no one; as before, they stay today's)
  }
  // the natural ground at a chunk's grid points (rules.js groundNode: today's terrain base without the roads' carving)
  lattice(L) { const grid = groundGrid(this.w); return { grid, G: latticeHeights(this.w, grid, latticeOf(L, grid)) }; }
  // a chunk's file, fetched and decoded (once)
  load(k) {
    let c = this.chunks.get(k); if (c) return c.ready.then(() => c); const e = this.index.get(k);
    c = { k, uid: ++this.uids, ix: e.ix, iz: e.iz, cx: (e.ix + 0.5) * this.size, cz: (e.iz + 0.5) * this.size, m: {}, phys: null, mesh: null, shown: null, asked: new Set() }; this.chunks.set(k, c);
    this.meshesOf(c, e); // (the bake's meshes, fetched beside the file: the job waits for them, pump)
    this.surfOf(c, e); /* (#638 step 8 prototype: its measured surface, surface.js) */
    const P = PREMESH.get(this.dir), pre = e.file && (this.pre?.get(e.file) || P?.pts.get(e.file)); if (pre) { this.pre?.delete(e.file); P?.pts.delete(e.file); c.buf = pre; c.L = decodeLayout(pre); c.ready = Promise.resolve(); return c.ready.then(() => c); } // (fetched with the place: realworld.js loadReal)
    if (!e.file) { c.buf = groundBytes(e.ix, e.iz, !!this.w.loc.city).buffer; c.L = decodeLayout(c.buf); c.ready = Promise.resolve(); return c.ready.then(() => c); } // (only ground: worked out, not fetched)
    this.loading++; c.ready = (async () => {
      { const r = await fetch(this.dir + e.file), s = r.body.pipeThrough(new DecompressionStream('gzip')); c.buf = await new Response(s).arrayBuffer(); } c.L = decodeLayout(c.buf); })().finally(() => { if (!--this.loading) this.pump(); }); // (the last fetch in: what was held for it, pump)
    return c.ready.then(() => c);
  }
  // the bake's fine points of a chunk (#475, meshPack.js: the first ~70% of fine meshing, which was ~95% of the workers'
  // time), fetched as soon as its file is: c.wait while they come; c.baked { pts, mg } once in. Only if they're today's
  // (bakedOk: the mesh code and ground grid as baked) and the bake made them (e.pm).
  /* (#638 step 8 prototype) a chunk's measured surface file (index sf: written only for a place whose roads.json has "surface"),
     fetched beside its file: its fine job waits for it (c.sfWait); c.sf the decompressed bytes */
  surfOf(c, e) {
    if (!e.sf) return; c.sfWait = true; this.loading++;
    fetch(this.dir + e.sf).then((r) => { if (!r.ok) throw new Error(e.sf + ' ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then((b) => { c.sf = b; })
      .catch((err) => console.warn('[layout] measured surface', c.k, err?.message || err)).finally(() => { c.sfWait = false; if (!--this.loading || this.queue.size) this.pump(); });
  }
  // a measured surface's hole (index sh, surface.js): today's bridge decks not drawn or stood on there (roads.js)
  holeAt(x, z) { if (!this.holes) return false; const h = this.holes.get(Math.floor(x / this.size) + ',' + Math.floor(z / this.size)); return !!h && h(x, z); }
  meshesOf(c, e) {
    if (!e.pm || globalThis.SKY_BAKED_MESH === false) return;
    { const P = PREMESH.get(this.dir), pts = P?.pts.get(e.pm); if (pts && this.bakedNow() === true) { P.pts.delete(e.pm); c.baked = { pts, mg: e.mg }; return; } } // (fetched with the place: in hand now, #409)
    c.wait = true; this.loading++;
    this.bakedOk().then((ok) => (ok ? fetch(this.dir + e.pm).then((r) => { if (!r.ok) throw new Error(e.pm + ' ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then((pts) => { c.baked = { pts, mg: e.mg }; }) : (c.bakedFail = 'off')))
      .catch((err) => { c.bakedFail = 'lost'; console.warn('[layout] baked points', c.k, err?.message || err); })
      .finally(() => { c.wait = false; if (!--this.loading || this.queue.size) this.pump(); });
  }
  // whether the index's meshes are today's: its mk the mesh code's (MESH_CODE, fetched: the game's files are served as they
  // are) and the ground grid's key (meshPack.js meshKey); once a Layout
  // the same, now, from the text fetched with the place (prefetchMeshes); null: not fetched
  bakedNow() { if (this.bakedN !== undefined) return this.bakedN; const t = PREMESH.get(this.dir)?.code; this.bakedN = !t ? null : this.mk != null && !t.includes(null) && meshKey(t, groundGrid(this.w)) === this.mk; return this.bakedN; }
  bakedOk() {
    if (this.bakedP == null && this.bakedNow() != null) this.bakedP = Promise.resolve(this.bakedN);
    return (this.bakedP ??= this.mk == null ? Promise.resolve(false) : Promise.all(MESH_CODE.map((f) => fetch(f).then((r) => (r.ok ? r.text() : null))))
      .then((t) => { const ok = !t.includes(null) && meshKey(t, groundGrid(this.w)) === this.mk; if (!ok) console.warn('[layout] baked points not today\'s: working them out here (re-bake: tools/bake/all.mjs)'); return ok; }).catch(() => false));
  }
  ask(c, level) { if (c.asked.has(level)) return; c.asked.add(level); this.queue.set(c.k + ':' + level, [c, level, performance.now()]); this.pump(); } // (when asked: its wait to be sent, pump: pool.js JOBS 'queue')
  // a point's distance (m) from the camera's track: from the camera to where it will be AHEAD s on at its speed
  dAhead(x, z) { const a = this.cam, v = this.vel, ex = v.x * AHEAD, ez = v.z * AHEAD, l = ex * ex + ez * ez, t = l ? Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l)) : 0; return Math.hypot(x - a.x - ex * t, z - a.z - ez * t); }
  // the order meshes are made in (lowest first): fine within FINE_D of the camera's track, the nearest first; then coarse
  // for the rest in reach (what's drawn further off); then fine for those (their physics, what stands on them)
  // A chunk a caller waits on for its fine mesh (needIn: the city's next low tiles, 1 km square, reach ~1.6 km past FINE_D)
  // is in the first band too: behind every coarse mesh in reach, a tile's far chunks never came while the worker was
  // busy, and the city built nothing (#475: tablet city_late_pct 100)
  prio(c, level) { const d = this.dAhead(c.cx, c.cz); return level === 'fine' ? (d < FINE_D || this.need.has(c.k) ? d : 2e5 + d) : 1e5 + d; }
  // the chunks over these boxes ([x0, z0, x1, z1], ...) wanted fine first (prio), in place of the last call's
  needIn(boxes) {
    const S = this.size, N = new Set();
    for (const [x0, z0, x1, z1] of boxes) for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) { const k = i + ',' + j; if (this.index.has(k) && !this.active.has(k)) N.add(k); }
    this.need = N;
  }
  // how many meshes a worker is given at once: while the loading screen is up the main thread is busy for 100s of ms at a
  // time (the World, the shaders), and a worker that had to wait for it to be given its next stood idle; in flight, two
  // (the order can still change with the camera's track)
  depth() { return this.giving ? Infinity : this.eager() ? 4 : 2; }
  // the next meshes to make, up to depth() per worker
  pump() {
    if (this.hold) return; // (early: every ask in first, then given out in order)
    while (this.queue.size && (!this.workers.length || this.busy < this.workers.length * this.depth())) {
      let best = null, bp = Infinity; for (const [q, [c, level]] of this.queue) { if (c.wait || c.sfWait) continue; const p = this.prio(c, level); if (p < bp) { bp = p; best = q; } } // (c.wait: its baked meshes on their way, meshesOf)
      if (best == null) break;
      if (bp >= 2e5 && (this.giving || (this.loading && this.eager()))) break; // (the first view's fine far off waits for every fetch: a worker isn't taken from what the loading screen waits for)
      const [c, level, tAsk] = this.queue.get(best); this.queue.delete(best); jobStat('layout.' + level, 'queue', performance.now() - tAsk); const { grid, G } = this.lattice(c.L), edgeH = this.edgeH(c), wl = this.w.waterLevel; // (the water drawn only where the World has some: show)
      // (the bake's fine points if they are this one's: the same natural ground; used once: a chunk dropped and back is
      // fetched again. The layout's outer edge too: its edge heights of today's terrain (edgeH) only set the heights of
      // points the bake gathered without them (mesh.js: the points are kept before the heights), the same mesh byte for
      // byte (#475: every New York edge chunk checked; they were ~15% of the chunks, meshed in full at ~3x the cost))
      const B = c.baked, baked = level === 'fine' && B?.pts && gHash(G) === B.mg ? B.pts : null; if (baked) B.pts = null; if (this.stats) this.stats[baked ? 'baked' : 'meshedLive'] = (this.stats[baked ? 'baked' : 'meshedLive'] || 0) + 1;
      if (level === 'fine') jobStat('layout.fine', 'n_' + (baked ? 'baked' : this.liveWhy(c, B)), 0); // (flight_perf jobs: how many fine meshes from the bake's points, and why not)
      if (this.workers.length) { const P = this.pool, wk = this.workers.reduce((a, b) => (P.load(b) < P.load(a) ? b : a)); wk.lay.push({ gen: this.gen, k: c.k + ':' + level }); this.busy++; const cliff = this.cliffOf(c, level); wk.w.postMessage({ k: 'layout', gen: this.gen, id: c.k, uid: c.uid, buf: c.buf.slice(0), grid, G, level, edgeH, wl, baked, cliff, sf: level === 'fine' && c.sf ? c.sf.slice(0) : null }, [G.buffer, ...(baked ? [baked] : []), ...(cliff ? [cliff.R.buffer] : [])]); } // (the least loaded: a worker held for a city or road job counts as busy, pool.js)
      else { const m = meshCliff(c.L, grid, G, level, edgeH, baked, this.cliffOf(c, level)), sx = level === 'fine' && c.sf ? applySurface(m, unpackMesh(c.sf), { L: c.L, grid, G }) : null, d = this.mats ? drawBuffers(m, wl) : null; if (d) d.rails = level === 'fine' ? railBuffers(c.L, m) : null; if (d && sx) d.rails = mergeRails(d.rails, sx); this.got(c, level, m, d); } // (Node: no workers; the same functions)
    }
  }
  // (#565) a chunk's cliff detail for this mesh (cliff.js cliffJob; null: none); c.cliff: its fine mesh has some (drawn in cliffGroup)
  cliffOf(c, level) { const j = this.cl ? cliffJob(this.cl, c.ix, c.iz, level, this.clv) : null; if (j && level === 'fine') c.cliff = true; return j; }
  // why a chunk's fine mesh is worked out in full (flight_perf jobs['layout.fine'].n_*): none baked for it (no_pm: an
  // older bake, or a chunk the bake skipped), the mesh code or ground grid not the bake's (off: bakedOk), its points
  // didn't come (lost: a failed fetch), already used (used: asked again), or its natural ground not the bake's (mg)
  liveWhy(c, B) { const e = this.index.get(c.k); return !e?.pm ? 'no_pm' : globalThis.SKY_BAKED_MESH === false || this.mk == null ? 'off' : c.bakedFail ? c.bakedFail : !B ? 'lost' : !B.pts ? 'used' : 'mg'; }
  // until the first view is in (behind the loading screen) a mesh is drawn as it arrives; then a few a frame (update)
  eager() { const st = this.stats; return !st || (st.firstViewMs == null && performance.now() - st.t0 < 10000); }
  arrive(r) { const t = performance.now(), c = this.chunks.get(r.id); if (r.tr != null) jobStat('layout.' + r.level, 'hold', t - r.tr); if (c && c.uid === r.uid) { this.got(c, r.level, r.m, r.d); jobStat('layout.' + r.level, 'apply', performance.now() - t); } } // (not a dropped chunk's: unload. Its wait to be applied and the applying: pool.js JOBS)
  // the main thread's time in layout work from t0 (a frame's update, an arrived mesh): the longest, and how many over 50 ms in flight
  note(t0) { const ms = performance.now() - t0, st = this.stats; if (!st) return; if (st.firstViewMs == null) { st.loadMainMax = Math.max(st.loadMainMax, ms); return; } st.mainMax = Math.max(st.mainMax, ms); if (ms > 50) st.long++; }
  // on each side of a chunk with no layout chunk beside it (the layout's outer edge), today's terrain there at the side's
  // edge points (World.sampleGrid without the layout), for its ground to meet (mesh.js edgeH); null if none
  edgeH(c) {
    const L = c.L, S = L.size, n = Math.round(S / EDGE_STEP) + 1, w = this.w; let out = null;
    for (const [sd, dx, dz] of [['w', -1, 0], ['e', 1, 0], ['s', 0, -1], ['n', 0, 1]]) { if (this.index.has((c.ix + dx) + ',' + (c.iz + dz))) continue;
      const H = new Float32Array(n), was = this.on; this.on = false;
      for (let i = 0; i < n; i++) { const u = i * EDGE_STEP; H[i] = dx ? w.sampleGrid(dx < 0 ? L.x0 : L.x0 + S, L.z0 + u) : w.sampleGrid(L.x0 + u, dz < 0 ? L.z0 : L.z0 + S); }
      this.on = was; (out ||= {})[sd] = H; }
    const has = (dx, dz) => this.index.has((c.ix + dx) + ',' + (c.iz + dz)), cs = [[0, 0, -1, -1], [S, 0, 1, -1], [0, S, -1, 1], [S, S, 1, 1]].map(([u, v, dx, dz]) => { if (has(dx, 0) && has(0, dz) && has(dx, dz)) return null; const was = this.on; this.on = false; const h = w.sampleGrid(L.x0 + u, L.z0 + v); this.on = was; return h; });
    if (cs.some((h) => h != null)) (out ||= {}).c = cs;
    return out;
  }
  // a mesh arrived (d: what it's drawn with, draw.js; null: tools, nothing drawn)
  got(c, level, m, d) {
    c.m[level] = m; if (d) (c.d ||= {})[level] = d; this.dueDirty = true;
    const st = this.stats; this.ringCheck();
    if (level === 'fine' && !c.phys) { // physics starts with the fine mesh
      c.phys = physIndex(c.L, m); if (m.deckS) c.deckPhys = physIndex(c.L, m.deckS); /* (#638 step 8: the measured decks, deckAt) */ this.active.set(c.k, c); this.act.set(akey(c.ix, c.iz), c); this.on = true;
      sharePhys(m, c.phys); if (this.chunkSubs) for (const f of this.chunkSubs) f(c, true);
      if (this.mats) this.railsFor(c, d?.rails);
      if (this.wallsOn && m.walls?.length) this.wallsFor(c, m.walls);
      const box = { x0: c.L.x0, z0: c.L.z0, x1: c.L.x0 + c.L.size, z1: c.L.z0 + c.L.size, k: c.k }; if (this.place) for (const f of this.subs) f(box); // (what stands on it re-placed: onActive)
    }
    if (!this.mats) return; // (no drawing: tools)
    // (drawn at the level wanted, or at whatever level came first: coarse shows until fine is in, never today's roads
    // after; behind the loading screen now, in flight by update, a frame after the physics, within its budget)
    if (this.eager()) { const want = Math.hypot(c.cx - this.cam.x, c.cz - this.cam.z) < FINE_D ? 'fine' : 'coarse'; if (level === want || !c.shown) this.show(c, c.d?.[want] ? want : level); }
    this.progress();
  }
  // the share of the first view in (the ring fine and drawn, the rest drawn): the loading screen's progress; 1: in, or
  // given up waiting (eager)
  progress() { const st = this.stats; if (!st || st.firstViewMs != null || !this.eager()) return 1; let n = 0; const F = this.first; for (const k of F.ring) n += this.chunks.get(k)?.m.fine && this.drawn.has(k) ? 1 : 0; for (const k of F.view) n += this.drawn.has(k) ? 1 : 0;
    if (n < st.ring + st.view) return n / (st.ring + st.view); st.firstViewMs = performance.now() - st.t0; return 1; }
  // the skirts about a drawn chunk (m: its mesh, either level: the same edge points): on each side whose neighbour isn't
  // drawn (and the neighbour's facing it, gone)
  skirtsFor(c, m) {
    for (const [dx, dz] of SIDES) { const nk = (c.ix + dx) + ',' + (c.iz + dz), back = nk + ':' + (-dx) + ',' + (-dz);
      if (this.drawn.has(nk)) { if (this.skirts.delete(back)) this.skirtsDirty = true; continue; }
      const sk = this.skirt(c, m, dx, dz); if (sk) { this.skirts.set(c.k + ':' + dx + ',' + dz, sk); this.skirtsDirty = this.skirtsAdd = true; } }
  }
  // a wall on one side of a chunk from its edge to today's ground there: the two needn't meet, and without it the sky
  // showed through (#297: the white sliver at Lauterbrunnen's chunk, where a road's bank met today's ground metres off)
  skirt(c, m, dx, dz) {
    const L = c.L, P = m.pos, n = P.length / 3, w = this.w, out = [], nrm = [], idx = [];
    const onSide = (k) => (dx ? P[k * 3] === (dx < 0 ? L.x0 : L.x0 + L.size) : P[k * 3 + 2] === (dz < 0 ? L.z0 : L.z0 + L.size));
    const ks = []; for (let k = 0; k < n; k++) if (onSide(k)) ks.push(k); ks.sort((a, b) => (dx ? P[a * 3 + 2] - P[b * 3 + 2] : P[a * 3] - P[b * 3]));
    const was = this.on; this.on = false; const T = ks.map((k) => w.sampleGrid(P[k * 3], P[k * 3 + 2])); this.on = was; // (today's ground: World.sampleGrid without the layout)
    for (let q = 0; q + 1 < ks.length; q++) { const a = ks[q], b = ks[q + 1], ya = P[a * 3 + 1], yb = P[b * 3 + 1], lo = Math.min(ya, yb, T[q], T[q + 1]) - 0.3, hi = Math.max(ya, yb, T[q], T[q + 1]);
      if (hi - lo < 0.35) continue; const A = [P[a * 3], P[a * 3 + 2]], B = [P[b * 3], P[b * 3 + 2]];
      const b0 = out.length / 3, Nm = this.cl ? m.nrm : null, na = Nm ? [Nm[a * 3], Nm[a * 3 + 1], Nm[a * 3 + 2]] : [dx, 0, dz], nb = Nm ? [Nm[b * 3], Nm[b * 3 + 1], Nm[b * 3 + 2]] : [dx, 0, dz]; out.push(A[0], hi, A[1], B[0], hi, B[1], B[0], lo, B[1], A[0], lo, A[1]); nrm.push(...na, ...nb, ...nb, ...na); idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); } /* (a quad's 4 corners, indexed: #480; with cliff detail (#565) lit as the ground at its top edge: a skirt where a cliff's lifted edge meets today's terrain, at the edge of the layout's reach, reads as that ground, not as a dark line) */
    return out.length ? { pos: out, nrm, idx } : null;
  }
  /* every skirt in one mesh (a draw, not one a chunk's side), made again when one comes or goes (update) */
  skirtMesh() {
    this.skirtsDirty = false; let n = 0; for (const s of this.skirts.values()) n += s.pos.length;
    const P = new Float32Array(n), N = new Float32Array(n); let o = 0; for (const s of this.skirts.values()) { P.set(s.pos, o); N.set(s.nrm, o); o += s.pos.length; }
    if (this.skirtAll) { this.group.remove(this.skirtAll); this.skirtAll.geometry.dispose(); this.skirtAll = null; } if (!n) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(catIndex([...this.skirts.values()].map((s) => [s.idx, s.pos.length / 3])), 1)); sphereOver(g, [...this.skirts.values()].map((s) => s.pos));
    const me = new THREE.Mesh(g, this.mats.skirt); me.name = 'layout skirts'; this.group.add(me); this.skirtAll = me;
  }
  /* a block's coarse surfaces, in one mesh: a group (a draw) per material for all of them, not per chunk (made again when one
     comes, goes or turns fine: update) */
  blockMesh(B) {
    for (const k of ['mesh', 'water']) if (B[k]) { this.group.remove(B[k]); B[k].geometry.dispose(); B[k] = null; }
    const ss = [...B.cs].map((c) => c.d.coarse.surf); if (!ss.length) { for (const m of B.ms || []) { this.group.remove(m); m.geometry.dispose(); } this.blocks.delete(B.k); return; }
    this.blockWater(B);
    let nv = 0, ni = 0; for (const s of ss) { nv += s.ang.length; for (let q = 0; q < s.groups.length; q += 3) ni += s.groups[q + 1]; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), A = new Float32Array(nv), I = new Uint32Array(ni), g = new THREE.BufferGeometry(); let o = 0, oi = 0;
    const base = []; for (const s of ss) { base.push(o); P.set(s.pos, o * 3); N.set(s.nrm, o * 3); A.set(s.ang, o); o += s.ang.length; }
    for (let mi = 0; mi < this.matList.length; mi++) { const st = oi;
      ss.forEach((s, k) => { for (let q = 0; q < s.groups.length; q += 3) if (s.groups[q + 2] === mi) { const b = base[k], e = s.groups[q] + s.groups[q + 1]; for (let x = s.groups[q]; x < e; x++) I[oi++] = s.idx[x] + b; } });
      if (oi > st) g.addGroup(st, oi - st, mi); }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('aAng', new THREE.BufferAttribute(A, 1)); g.setIndex(new THREE.BufferAttribute(I, 1)); sphereOver(g, ss.map((s) => s.pos));
    const me = new THREE.Mesh(g, this.matList); me.receiveShadow = true; me.name = 'layout block ' + B.k; this.group.add(me); B.mesh = me;
    /* (#474: its chunks' street ribbons, a mesh per kind, and their retaining walls, one mesh, not a draw each per chunk; a
       chunk's own walls hidden while its block's has them, shown again as it turns fine: show) */
    for (const m of B.ms || []) { this.group.remove(m); m.geometry.dispose(); } B.ms = [];
    for (const name of PARTS) { const L = [...B.cs].map((c) => c.d.coarse.parts?.[name]).filter(Boolean); if (!L.length) continue;
      const m = new THREE.Mesh(catParts(L), this.mats[name]); m.receiveShadow = true; m.name = 'layout block ' + B.k + ' ' + name; this.group.add(m); B.ms.push(m); }
    const ws = [...B.cs].filter((c) => c.walls);
    if (ws.length > 1) { const W = ws.map((c) => { const a = c.walls.geometry.attributes; return { pos: a.position.array, nrm: a.normal.array, idx: c.walls.geometry.index.array, attrs: { uv: [a.uv.array, 2] } }; });
      const m = new THREE.Mesh(catParts(W), this.mats.wall); m.castShadow = m.receiveShadow = true; m.name = 'layout block ' + B.k + ' walls'; this.group.add(m); B.ms.push(m); for (const c of ws) c.walls.visible = false; }
    else for (const c of ws) c.walls.visible = true;
  }
  /* a block's coarse water, in one mesh too (one draw, not one per chunk: the chunks' arrays laid end to end, each one's indices past the ones before) */
  blockWater(B) {
    const ws = [...B.cs].map((c) => c.d.coarse.water).filter(Boolean); if (!ws.length || !this.mats.water) return;
    let n = 0; for (const w of ws) n += w.dep.length;
    const P = new Float32Array(n * 3), D = new Float32Array(n); let o = 0; for (const w of ws) { P.set(w.pos, o * 3); D.set(w.dep, o); o += w.dep.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aDepth', new THREE.BufferAttribute(D, 1)); g.setIndex(new THREE.BufferAttribute(catIndex(ws.map((w) => [w.idx, w.dep.length])), 1)); sphereOver(g, ws.map((w) => w.pos));
    const wm = drawLate(new THREE.Mesh(g, this.mats.water), WATER_ORDER); wm.name = 'layout water block ' + B.k; this.group.add(wm); B.water = wm;
  }
  show(c, level) {
    const d = c.d?.[level]; if (!d) return;
    if (!this.drawn.has(c.k)) { // the mask (today's ground and roads not drawn there) and the skirts start with its first drawing
      this.drawn.add(c.k); const i = (c.L.x0 - this.gx0) / this.size, j = (c.L.z0 - this.gz0) / this.size; if (i >= 0 && j >= 0 && i < this.gn && j < this.gn) { this.maskData[j * this.gn + i] = 255; this.maskVer++; this.coverRects.push([c.L.x0, c.L.z0, c.L.x0 + this.size, c.L.z0 + this.size]); } this.winSync(this.cam.x, this.cam.z); this.winBit(c, true);
      this.skirtsFor(c, c.m[level]); }
    if (!c.mesh) { c.mesh = new THREE.Group(); c.mesh.name = 'layout ' + c.L.ix + ',' + c.L.iz; } const home = c.cliff ? this.cliffGroup : this.group; if (c.mesh.parent !== home) home.add(c.mesh);
    for (const o of c.mesh.children) o.geometry.dispose(); c.mesh.clear();
    // the surface (ground, alleys, gravel, pavers); the carriageway, kerbs and pavements from the street ribbons below
    // (draw.js drawBuffers, in the worker: the main thread only wraps its arrays)
    /* (a coarse surface goes into its block's one mesh, BLOCK chunks a side (blockMesh); a fine one is its own) */
    const bk = Math.floor(c.ix / BLOCK) + ',' + Math.floor(c.iz / BLOCK);
    if (level === 'coarse') { (this.blocks.get(bk) || this.blocks.set(bk, { k: bk, cs: new Set(), mesh: null }).get(bk)).cs.add(c); this.blocksDirty.add(bk); }
    else { if (this.blocks.get(bk)?.cs.delete(c)) this.blocksDirty.add(bk);
      if (c.walls) c.walls.visible = true; /* (its own again: its block's has it only till made again) */ alleyIntoTarmac(d);
      const s = d.surf, g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(s.nrm, 3)); g.setAttribute('aAng', new THREE.BufferAttribute(s.ang, 1)); g.setIndex(new THREE.BufferAttribute(s.idx, 1));
      for (let q = 0; q < s.groups.length; q += 3) g.addGroup(s.groups[q], s.groups[q + 1], s.groups[q + 2]);
      g.computeBoundingSphere(); const surf = new THREE.Mesh(g, c.cliff ? this.matListCliff : this.matList); surf.receiveShadow = true; surf.userData.lay = 'surf'; c.mesh.add(surf); }
    if (d.water && this.mats.water && level !== 'coarse') { /* (a coarse chunk's water goes into its block's: blockWater) */ const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(d.water.pos, 3)); wg.setAttribute('aDepth', new THREE.BufferAttribute(d.water.dep, 1)); wg.setIndex(new THREE.BufferAttribute(d.water.idx, 1)); wg.computeBoundingSphere(); const wm = drawLate(new THREE.Mesh(wg, this.mats.water), WATER_ORDER); wm.name = 'layout water'; c.mesh.add(wm); }
    if (level !== 'coarse') for (const name of PARTS) { const p = d.parts[name], mat = this.mats[name]; if (!p) continue; /* (a coarse chunk's: in its block's, blockMesh, #474) */
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); gg.setAttribute('normal', new THREE.BufferAttribute(p.nrm, 3)); for (const [a, [A, size]] of Object.entries(p.attrs)) gg.setAttribute(a, new THREE.BufferAttribute(A, size)); gg.setIndex(new THREE.BufferAttribute(p.idx, 1));
      gg.computeBoundingSphere(); const me = new THREE.Mesh(gg, mat); me.receiveShadow = true; me.userData.lay = name; c.mesh.add(me); }
    const was = c.shown; c.shown = level; if (c.railArr && was !== level) this.nearRails(c); // (the rails and sleepers: near only, sub-pixel further)
    /* (#521: a chunk turning fine in flight fades in from the coarse level's look) */
    if (level === 'fine' && this.fadeMake && !this.eager() && !STEP.on) { c.gf = 0; c.gfDir = 1; c.gfStep = -1; this.fading.add(c); this.fadeStep(c); } else { c.gf = 1; c.gfDir = 0; c.gfStep = FADE_N; this.fading.delete(c); }
  }
  // (#521) the materials for a fading chunk's step s (0: the ground's look .. FADE_N: their own): one set a step, made once
  fadeSet(s) { let F = this.fadeSets[s]; if (F) return F; F = this.fadeMake({ value: s / FADE_N }); F.list = [this.mats.ground, F.alley, F.gravel, F.pavers, this.mats.ballast]; return (this.fadeSets[s] = F); }
  // a fine chunk's meshes drawn with its fade's step's materials (its own at FADE_N)
  fadeStep(c) {
    const s = Math.round(c.gf * FADE_N); if (s === c.gfStep || !c.mesh) return; c.gfStep = s; const F = s >= FADE_N ? null : this.fadeSet(s);
    for (const m of c.mesh.children) { const k = m.userData.lay; if (k === 'surf') m.material = F ? F.list : c.cliff ? this.matListCliff : this.matList; else if (k) m.material = F ? F[k] : this.mats[k]; }
  }
  // each frame: the fading chunks a step on (FADE_S s from one end to the other); one faded out is drawn coarse (update's due)
  fadeOn(now) {
    const dt = Math.min(0.1, Math.max(0, (now - (this.fadeT || now)) / 1000)); this.fadeT = now; if (!this.fading.size) return;
    for (const c of this.fading) { c.gf = Math.min(1, Math.max(0, c.gf + c.gfDir * dt / FADE_S)); this.fadeStep(c);
      if ((c.gfDir > 0 && c.gf >= 1) || (c.gfDir < 0 && c.gf <= 0) || c.shown !== 'fine' || this.chunks.get(c.k) !== c) { this.fading.delete(c); if (c.gfDir < 0) this.dueDirty = true; c.gfDir = 0; } }
  }
  // a chunk's retaining walls (walls.js, worked out with its fine mesh: segments of SEG_N): drawn (a box along each, its
  // faces o0 and o1 out along n from the step, from its foot to its top) and felt by the cars (wallBoxes: as a building's)
  wallsFor(c, S) {
    /* (#469 tail: written straight into typed arrays, no arrays per corner or face: a wall-heavy chunk's walls took 100-170 ms
       of one frame at 4x on the Mac, the tablet's 155-190 ms 'layout' frames; the same vertices, in the same order) */
    const nSeg = Math.floor(S.length / SEG_N), P = new Float32Array(nSeg * 60), N = new Float32Array(nSeg * 60), U = new Float32Array(nSeg * 40), I = new Uint32Array(nSeg * 30), cells = new Map(), e = { layoutWall: true }; let along = 0, nv = 0, ni = 0;
    const V = new Float64Array(24); /* (a segment's 8 corners: x, y, z each; iA0 iA1 iB0 iB1 oA0 oA1 oB0 oB1) */
    const put = (k, u, nx, ny, nz) => { const q = nv * 3, w = nv * 2, y = V[k * 3 + 1]; P[q] = V[k * 3]; P[q + 1] = y; P[q + 2] = V[k * 3 + 2]; N[q] = nx; N[q + 1] = ny; N[q + 2] = nz; U[w] = u; U[w + 1] = y / 3; nv++; };
    /* (a face: corners a b cc d, its normal; flipped (d cc b a, ua and ub swapped) when it faces the other way: each face's front outward; its 4 corners, indexed: #480) */
    const quad = (fl, a, b, cc, d, nx, ny, nz, ua, ub) => { const b0 = nv; if (fl) { put(d, ub, nx, ny, nz); put(cc, ua, nx, ny, nz); put(b, ua, nx, ny, nz); put(a, ub, nx, ny, nz); } else { put(a, ua, nx, ny, nz); put(b, ub, nx, ny, nz); put(cc, ub, nx, ny, nz); put(d, ua, nx, ny, nz); } I[ni++] = b0; I[ni++] = b0 + 1; I[ni++] = b0 + 2; I[ni++] = b0; I[ni++] = b0 + 2; I[ni++] = b0 + 3; };
    for (let o = 0; o < S.length; o += SEG_N) { const ax = S[o], az = S[o + 1], bx = S[o + 2], bz = S[o + 3], nx = S[o + 4], nz = S[o + 5], tA = S[o + 6], fA = S[o + 7], tB = S[o + 8], fB = S[o + 9], o0 = S[o + 10], o1 = S[o + 11], l = Math.hypot(bx - ax, bz - az); if (l < 1e-3) continue;
      const ua = along / 3, ub = (along + l) / 3; along += l;
      const pt = (k, x, z, off, y) => { V[k * 3] = x + nx * off; V[k * 3 + 1] = y; V[k * 3 + 2] = z + nz * off; };
      pt(0, ax, az, o0, fA); pt(1, ax, az, o0, tA); pt(2, bx, bz, o0, fB); pt(3, bx, bz, o0, tB); pt(4, ax, az, o1, fA); pt(5, ax, az, o1, tA); pt(6, bx, bz, o1, fB); pt(7, bx, bz, o1, tB);
      const ux = (bx - ax) / l, uz = (bz - az) / l, side = (nx * -uz + nz * ux) > 0 ? 1 : -1, fwd = side > 0; /* (winding: each face's front outward) */
      quad(!fwd, 4, 6, 7, 5, nx, 0, nz, ua, ub); quad(fwd, 0, 2, 3, 1, -nx, 0, -nz, ua, ub); quad(fwd, 1, 3, 7, 5, 0, 1, 0, ua, ub); quad(!fwd, 0, 4, 5, 1, -ux, 0, -uz, ua, ub); quad(!fwd, 6, 2, 3, 7, ux, 0, uz, ua, ub); /* (its faces, top and ends) */
      // its box: along it, between its faces, foot to top (cells of 50 m by its middle, reach WALL_REACH)
      const mx = (ax + bx) / 2 + nx * (o0 + o1) / 2, mz = (az + bz) / 2 + nz * (o0 + o1) / 2, b = { x: mx, z: mz, ux, uz, hl: l / 2 + 0.05, hw: (o1 - o0) / 2, y0: Math.min(fA, fB), y1: Math.max(tA, tB), e }, k = Math.floor(mx / 50) + ',' + Math.floor(mz / 50); (cells.get(k) || cells.set(k, []).get(k)).push(b); }
    c.wallCells = cells; if (!this.mats || !nv) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P.slice(0, nv * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N.slice(0, nv * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(U.slice(0, nv * 2), 2)); g.setIndex(new THREE.BufferAttribute(nv > 65535 ? I.slice(0, ni) : Uint16Array.from(I.subarray(0, ni)), 1)); g.computeBoundingSphere();
    const me = new THREE.Mesh(g, this.mats.wall); me.name = 'layout walls ' + c.k; me.castShadow = me.receiveShadow = true; c.walls = me; this.group.add(me);
  }
  // the retaining walls' boxes within r of (x, z), added to out (World.wallBoxes: what a car or bike meets as a building's wall)
  wallBoxes(x, z, r, out) {
    if (!this.on) return out; const R = r + WALL_REACH;
    for (let i = Math.floor((x - R) / 50); i <= Math.floor((x + R) / 50); i++) for (let j = Math.floor((z - R) / 50); j <= Math.floor((z + R) / 50); j++) { const c = this.chunkAt(Math.floor(i * 50 / this.size), Math.floor(j * 50 / this.size)); const L = c?.wallCells?.get(i + ',' + j); if (L) for (const b of L) if ((b.x - x) ** 2 + (b.z - z) ** 2 <= (r + b.hl + b.hw) ** 2) out.push(b); }
    return out;
  }
  // a chunk's railways (draw.js railBuffers, made in the worker): their meshes, and a rail bridge's piers down to today's
  // ground (the World's terrain: here)
  railsFor(c, rb) {
    if (!rb) return; const A = {}; for (const k of Object.keys(rb.pos)) A[k] = [rb.pos[k], rb.nrm[k], rb.idx[k], rb.col?.[k]]; /* (col: a colour a corner, the measured surface's markings: surface.js) */
    // (a deck's piers, where it's 3 m or more over the ground: with the deck)
    const pr = [], pn = [], R = rb.piers, quad = (a, b, cc, d) => { for (const [p, q, r] of [[a, b, cc], [a, cc, d]]) { const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1; for (const v of [p, q, r]) { pr.push(v[0], v[1], v[2]); pn.push(nx / l, ny / l, nz / l); } } }; /* (flat normals, as computeVertexNormals gave them) */
    for (let q = 0; q < R.length; q += 6) { const x = R[q], z = R[q + 1], top = R[q + 2], gy = this.w.sampleGrid(x, z); if (top - gy < 3) continue; const ux = R[q + 3], uz = R[q + 4], hx = 0.8, hz = R[q + 5], cx = (a, o) => [x + ux * a - uz * o, z + uz * a + ux * o];
      for (const [a0, o0, a1, o1] of [[-hx, -hz, hx, -hz], [hx, -hz, hx, hz], [hx, hz, -hx, hz], [-hx, hz, -hx, -hz]]) { const p = cx(a0, o0), qq = cx(a1, o1); quad([p[0], gy - 1, p[1]], [qq[0], gy - 1, qq[1]], [qq[0], top, qq[1]], [p[0], top, p[1]]); } }
    if (pr.length) { const [P0, N0, I0] = A.deck || [new Float32Array(0), new Float32Array(0), new Uint32Array(0)], P = new Float32Array(P0.length + pr.length), N = new Float32Array(P.length); P.set(P0); P.set(pr, P0.length); N.set(N0); N.set(pn, N0.length);
      const nv0 = P0.length / 3, I = new Uint32Array(I0.length + pr.length / 3); I.set(I0); for (let i = 0; i < pr.length / 3; i++) I[I0.length + i] = nv0 + i; A.deck = [P, N, I]; } /* (the piers' triangles as they are, after the deck's) */
    c.railArr = A; this.railsDirty(c); this.nearRails(c);
  }
  /* a chunk's railways changed (in, gone, or its level: the rails and sleepers drawn near only, on a fine chunk): its
     block's drawn again (railBlock) */
  railsDirty(c) { const bk = Math.floor(c.ix / BLOCK) + ',' + Math.floor(c.iz / BLOCK); (this.rblocks.get(bk) || this.rblocks.set(bk, { k: bk, cs: new Set(), ms: [] }).get(bk)).cs.add(c); this.rdirty.add(bk); }
  /* a chunk's rails and sleepers (drawn on a fine chunk only: sub-pixel further), its own meshes wrapping its arrays (#469:
     they were in the block's merge, the block's ~10-20 MB of them copied, bounded and uploaded again in one frame each time
     any of its chunks changed level: 100-230 ms frames on a throttled Mac, the tablet's 250-340 ms 'layout' steps). Gone
     when it isn't fine, or is dropped (off: true) */
  nearRails(c, off = false) {
    const want = !off && c.shown === 'fine' && c.railArr && this.mats;
    if (c.railNear && !want) { for (const m of c.railNear) { this.group.remove(m); m.geometry.dispose(); } c.railNear = null; }
    if (!want || c.railNear) return; c.railNear = [];
    /* (#474: the rails and the sleepers one mesh, one draw: each one's colour, metalness and roughness per vertex, railPair) */
    const L = []; for (const k of NEAR_RAILS) { const a = c.railArr[k]; if (!a || !a[0].length) continue; const nv = a[0].length / 3, m = this.mats[k] || { color: { r: 1, g: 1, b: 1 }, metalness: 0, roughness: 0.85 }, col = new Float32Array(nv * 3), mr = new Float32Array(nv * 2); /* (paint: the measured surface's markings, their colours a corner, a[3]) */
      for (let v = 0; v < nv; v++) { col[v * 3] = m.color.r; col[v * 3 + 1] = m.color.g; col[v * 3 + 2] = m.color.b; mr[v * 2] = m.metalness; mr[v * 2 + 1] = m.roughness; } if (a[3]) col.set(a[3]);
      L.push({ pos: a[0], nrm: a[1], idx: a[2], attrs: { color: [col, 3], aMR: [mr, 2] } }); }
    if (!L.length) return;
    const me = new THREE.Mesh(catParts(L), this.mats.railPair); me.receiveShadow = true; me.name = 'layout rails ' + c.k + ' near'; this.group.add(me); c.railNear.push(me);
  }
  /* a block's railways (but the near rails and sleepers: nearRails), a mesh per material for all its chunks (a draw each,
     not one per chunk and material): made again when one of its chunks comes or goes */
  railBlock(B) {
    for (const m of B.ms) { this.group.remove(m); m.geometry.dispose(); } B.ms = [];
    for (const c of [...B.cs]) if (!c.railArr || this.chunks.get(c.k) !== c) B.cs.delete(c); if (!B.cs.size) { this.rblocks.delete(B.k); return; }
    for (const k of ['ballast', 'deck', 'tube']) { const L = [];
      for (const c of B.cs) { const a = c.railArr[k]; if (a && a[0].length) L.push(a); } if (!L.length) continue;
      let n = 0; for (const [P] of L) n += P.length; const P = new Float32Array(n), N = new Float32Array(n); let o = 0; for (const [p, q] of L) { P.set(p, o); N.set(q, o); o += p.length; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(catIndex(L.map((a) => [a[2], a[0].length / 3])), 1));
      if (k === 'ballast') { const nv = n / 3; g.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(nv * 4), 4)); g.setAttribute('aLane', new THREE.BufferAttribute(new Float32Array(nv), 1)); }
      sphereOver(g, L.map((a) => a[0])); const me = new THREE.Mesh(g, this.mats[k]); me.receiveShadow = true; me.castShadow = k === 'deck'; me.name = 'layout rails ' + B.k + ' ' + k; this.group.add(me); B.ms.push(me); }
  }
  // the place's start, about (World's constructor, before the rest of the World is built: main.js startFlight's guess):
  // the chunks within LOAD_D of it that are in hand (pre: fetched with the place, realworld.js loadReal; only ground)
  // given to the workers now, fine within FINE_D, coarse beyond, so they're meshed while the World is built. Not those
  // on the layout's outer edge (their edge heights are today's terrain's, not built yet): those once it is (edges).
  early(x, z, pre, edges = false) {
    this.pre = pre; this.ensurePool(); if (!this.workers.length) return; const S = this.size, has = (i, j) => this.index.has(i + ',' + j); this.cam.x = x; this.cam.z = z; this.giving = this.hold = true;
    for (const [k, e] of this.index) { const d = Math.hypot((e.ix + 0.5) * S - x, (e.iz + 0.5) * S - z); if (d > LOAD_D || (e.file && !pre?.has(e.file) && !PREMESH.get(this.dir)?.pts.has(e.file))) continue;
      let edge = false; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!has(e.ix + a, e.iz + b)) edge = true; if (edge !== edges) continue;
      const c = this.chunks.get(k) || (this.load(k), this.chunks.get(k)); this.ask(c, 'fine'); if (d >= FINE_D) this.ask(c, 'coarse'); }
    this.hold = false; this.pump(); this.giving = false; this.earlyT = performance.now(); this.earlyAt = [x, z];
  }
  // the flight's start (main.js buildFlight, at the spawn, before its shaders compile): its chunks fetched and meshed
  // from now (those early() gave out, already), and the first view (World.loaded holds the loading screen for it): fine
  // within FINE_D, drawn within LOAD_D
  begin(x, z) {
    const S = this.size, ring = [], view = []; this.cam.x = x; this.cam.z = z; Object.assign(this.vel, { x: 0, z: 0, t: 0 });
    for (const k of this.index.keys()) { const [i, j] = k.split(',').map(Number), d = Math.hypot((i + 0.5) * S - x, (j + 0.5) * S - z); if (d < FINE_D) ring.push(k); else if (d <= LOAD_D) view.push(k); }
    // (goto.py --stats: ring / view how many, firstRingMs the ring fine, firstViewMs all of it drawn (from here; earlyMs:
    // early() was that long before); in flight mainMax / long the main thread's layout work (ms, and how many over 50 ms),
    // backlog the most fine meshes waiting within FINE_D, coarseNear the most chunks within FINE_D not drawn fine 2 s
    // after they came in range, chunks / dropped how many are held / were dropped)
    this.first = { ring, view }; PREMESH.get(this.dir)?.pts.clear(); // (the start's points not taken by now: fetched again if wanted)
    this.stats = { t0: performance.now(), earlyMs: this.earlyT ? Math.round(performance.now() - this.earlyT) : null, earlyOff: this.earlyAt ? Math.round(Math.hypot(x - this.earlyAt[0], z - this.earlyAt[1])) : null, earlyRing: ring.filter((k) => this.chunks.get(k)?.asked.has('fine')).length, ring: ring.length, view: view.length, firstRingMs: null, firstViewMs: null, pool: this.workers.length, meshed: 0, workMs: 0, loadMainMax: 0, mainMax: 0, long: 0, backlog: 0, coarseNear: 0, coarseNearFrames: 0, frames: 0, chunks: 0, dropped: 0 };
    this.nearT = new Map(); this.lastScan = null; this.scan(); this.ringCheck(); this.progress();
  }
  ringCheck() { const st = this.stats; if (st && st.firstRingMs == null && this.first.ring.every((k) => this.chunks.get(k)?.m.fine)) st.firstRingMs = performance.now() - st.t0; }
  // a chunk dropped (beyond DROP_D): its meshes, rails and skirts gone (its drawn neighbours given a skirt on that side),
  // its mask and physics off, its bytes freed; a mesh of it still on the way is let go (arrive: uid)
  unload(c) {
    for (const lv of ['fine', 'coarse']) this.queue.delete(c.k + ':' + lv);
    this.done = this.done.filter((r) => r.id !== c.k);
    if (c.railArr) { this.railsDirty(c); this.nearRails(c, true); }
    for (const g of [c.mesh]) if (g) { for (const o of g.children) o.geometry.dispose(); g.removeFromParent(); }
    { const bk = Math.floor(c.ix / BLOCK) + ',' + Math.floor(c.iz / BLOCK); if (this.blocks.get(bk)?.cs.delete(c)) this.blocksDirty.add(bk); }
    if (c.walls) { c.walls.geometry.dispose(); this.group.remove(c.walls); }
    for (const [dx, dz] of SIDES) if (this.skirts.delete(c.k + ':' + dx + ',' + dz)) this.skirtsDirty = true;
    if (this.drawn.has(c.k)) { this.drawn.delete(c.k); const i = (c.L.x0 - this.gx0) / this.size, j = (c.L.z0 - this.gz0) / this.size; if (i >= 0 && j >= 0 && i < this.gn && j < this.gn) { this.maskData[j * this.gn + i] = 0; this.maskVer++; this.coverRects.push([c.L.x0, c.L.z0, c.L.x0 + this.size, c.L.z0 + this.size]); } this.winBit(c, false);
      for (const [dx, dz] of SIDES) { const nb = this.chunks.get((c.ix + dx) + ',' + (c.iz + dz)); if (!nb || !this.drawn.has(nb.k) || !nb.shown) continue; const sk = this.skirt(nb, nb.m[nb.shown], -dx, -dz); if (sk) { this.skirts.set(nb.k + ':' + (-dx) + ',' + (-dz), sk); this.skirtsDirty = true; } } }
    if (c.phys && this.chunkSubs && this.act.has(akey(c.ix, c.iz))) for (const f of this.chunkSubs) f(c, false);
    this.active.delete(c.k); this.act.delete(akey(c.ix, c.iz)); this.chunks.delete(c.k); this.on = this.active.size > 0; if (this.stats) this.stats.dropped++;
  }
  // the chunks within LOAD_D of the camera's track fetched and asked for: fine, and coarse for those beyond FINE_D
  scan() {
    const x = this.cam.x, z = this.cam.z, ex = x + this.vel.x * AHEAD, ez = z + this.vel.z * AHEAD;
    if (this.lastScan && Math.hypot(x - this.lastScan[0], z - this.lastScan[1]) < 100 && Math.hypot(ex - this.lastScan[2], ez - this.lastScan[3]) < 100) return;
    this.lastScan = [x, z, ex, ez]; const S = this.size; // (about every 100 m: which are in reach, and which are past DROP_D)
    if (this.mats) for (const c of [...this.chunks.values()]) if (c.L && Math.hypot(c.cx - x, c.cz - z) > DROP_D) this.unload(c);
    for (let i = Math.floor((Math.min(x, ex) - LOAD_D) / S); i <= Math.floor((Math.max(x, ex) + LOAD_D) / S); i++) for (let j = Math.floor((Math.min(z, ez) - LOAD_D) / S); j <= Math.floor((Math.max(z, ez) + LOAD_D) / S); j++) {
      const k = i + ',' + j; if (!this.index.has(k) || this.chunks.has(k) || this.dAhead((i + 0.5) * S, (j + 0.5) * S) > LOAD_D) continue;
      this.load(k).then((c) => { this.ask(c, 'fine'); if (this.mats && Math.hypot(c.cx - this.cam.x, c.cz - this.cam.z) >= FINE_D) this.ask(c, 'coarse'); }).catch(() => {}); }
  }
  // each frame: the camera's track; the chunks about it fetched and asked for (fine near, coarse further); the meshes
  // arrived drawn (a few a frame); each drawn at its level
  update(cam) {
    const t0 = performance.now(), x = cam.position.x, z = cam.position.z, v = this.vel; this.cam.x = x; this.cam.z = z; this.winSync(x, z);
    if (!this.stats) this.begin(x, z);
    if (this.mats) this.fadeOn(t0); let tS = performance.now(); sub('lay.fade', tS - t0); // (#521: the chunks fading in or out a step on)
    // (the camera's ground speed, smoothed over about half a second; a jump (a restart, goto.py) isn't a speed)
    const dt = (t0 - v.t) / 1000; if (!v.t || dt > 2) Object.assign(v, { t: t0, px: x, pz: z });
    else if (dt > 0.05) { const vx = (x - v.px) / dt, vz = (z - v.pz) / dt, k = Math.min(1, dt / 0.5); if (Math.hypot(vx, vz) > 3000) { v.x = v.z = 0; } else { v.x += (vx - v.x) * k; v.z += (vz - v.z) * k; } Object.assign(v, { t: t0, px: x, pz: z }); }
    this.scan(); { const t = performance.now(); sub('lay.scan', t - tS); tS = t; } // (stages timed for a long frame's record, diag.js)
    // (the drawings due, the nearest first: a level wanted that's in, or a chunk's first; then the arrived meshes (their
    // physics), the nearest first: within the frame's BUDGET, and at least one of the two)
    /* (idle when nothing changed: no mesh in since, the camera within 20 m of the last look, nothing held over for want of budget) */
    const idle = !this.dueDirty && this.dueAt && Math.abs(x - this.dueAt[0]) < 20 && Math.abs(z - this.dueAt[1]) < 20; if (!idle) { this.dueAt = [x, z]; this.dueDirty = false; }
    const due = []; if (this.mats && !idle) for (const c of this.chunks.values()) { if (!c.d) continue; const d = Math.hypot(c.cx - x, c.cz - z), want = d < FINE_D ? 'fine' : 'coarse';
      if (want === 'coarse' && c.shown && !c.asked.has('coarse')) this.ask(c, 'coarse');
      const lv = c.d[want] ? want : !c.shown ? Object.keys(c.d)[0] : null;
      /* (#521: a fine one turning coarse fades out first, fadeOn; one wanted fine again while fading out fades back in) */
      if (c.shown === 'fine' && c.gf > 0 && this.fadeMake && !STEP.on) { if (lv === 'coarse') { if (c.gfDir >= 0) { c.gfDir = -1; this.fading.add(c); } continue; } if (want === 'fine' && c.gfDir < 0) { c.gfDir = 1; this.fading.add(c); } }
      if (lv && lv !== c.shown) due.push([d, c, lv]); } // (not drawn yet: whatever level is in)
    due.sort((a, b) => a[0] - b[0]); let did = 0;
    const BG = due.length || this.done.length || this.blocksDirty.size || this.rdirty.size || this.skirtsDirty ? grant('layout', BUDGET) : BUDGET; // (the frame's streaming share, frameBudget.js: when there's something to draw or merge)
    for (const [, c, lv] of due) { if (did && performance.now() - t0 >= BG) { this.dueDirty = true; break; } this.show(c, lv); did++; }
    { const t = performance.now(); sub('lay.show', t - tS); tS = t; }
    for (let n = 0; this.done.length && ((!did && !n) || performance.now() - t0 < BG); n++) { let b = 0, bp = Infinity; this.done.forEach((r, q) => { const c = this.chunks.get(r.id), p = c ? this.prio(c, r.level) : 0; if (p < bp) { bp = p; b = q; } }); this.arrive(this.done.splice(b, 1)[0]); }
    /* (#469: in flight the merges below (a block's rails 15-35 ms, its coarse surfaces 5-20, the skirts 6-18 at tablet speed)
       one a frame, and only with the frame's layout share left, unless one has waited MERGE_WAIT ms: they all fell in one
       frame with the arrivals before, 50-80 ms. Loading and the test stepper: all at once, as before) */
    const all = STEP.on || this.eager(), mt = performance.now(); let merges = 0; sub('lay.arrive', mt - tS); tS = mt;
    const may = () => all || (!merges && (mt - t0 < BG || mt - (this.mergeWait ??= mt) >= MERGE_WAIT)), did1 = () => { merges++; this.mergeWait = null; };
    // (a block's merged meshes rebuilt at most every REMERGE ms: while chunks arrive one after another (the start's ring), each
    // arrival re-merged its whole block again, #371)
    const now = performance.now();
    if (this.blocksDirty.size) for (const k of [...this.blocksDirty]) { const B = this.blocks.get(k); if (B && now - (B.at || -1e9) < REMERGE) continue; if (B && !may()) { this.mergeWait ??= mt; break; } this.blocksDirty.delete(k); if (B) { this.blockMesh(B); B.at = now; did1(); } }
    if (this.skirtsDirty && this.mats && (this.skirtsAdd || performance.now() - (this.skirtAt ?? -1e9) >= REMERGE)) { if (may()) { this.skirtMesh(); this.skirtAt = performance.now(); this.skirtsAdd = false; did1(); } else this.mergeWait ??= mt; } // (one gone only (a crack no longer there, its skirt hidden under the chunk drawn now): with the others at most every REMERGE ms, #469)
    if (this.rdirty.size) for (const k of [...this.rdirty]) { const B = this.rblocks.get(k); if (B && now - (B.at || -1e9) < REMERGE) continue; if (B && !may()) { this.mergeWait ??= mt; break; } this.rdirty.delete(k); if (B) { this.railBlock(B); B.at = now; did1(); } }
    { const t = performance.now(); sub('lay.merge', t - tS); tS = t; }
    if (this.mats && this.coverVer !== this.maskVer) { this.cover(); sub('lay.cover', performance.now() - tS); }
    const st = this.stats; this.progress(); if ((st.firstViewMs != null || !this.eager()) && this.mats) { st.frames++; // (in flight: what's waiting, what's late; also once the start's 10 s are over without its first view all drawn (progress gives up then, firstViewMs stays null): else the stand-ins below were drawn all flight, ~15 draws)
      /* (the stand-ins, there for the shaders to compile behind the loading screen, drawn no more once the flight's well
         under way: out of every camera's layers, which renderer.compile doesn't read, so a later compile still has them) */
      if (st.frames === 60) for (const m of this.warm) m.layers.mask = 0;
      if (t0 - (st.lookedAt ?? -1e9) < 250) { spent('layout'); this.note(t0); return; } st.lookedAt = t0; // (what's waiting and late: looked at 4 times a second, not every frame, #469)
      let back = 0; for (const [c, level] of this.queue.values()) if (level === 'fine' && Math.hypot(c.cx - x, c.cz - z) < FINE_D) back++; st.backlog = Math.max(st.backlog, back);
      const S = this.size, r = Math.ceil(FINE_D / S), seen = new Set(); let late = 0;
      for (let i = Math.floor(x / S) - r; i <= Math.floor(x / S) + r; i++) for (let j = Math.floor(z / S) - r; j <= Math.floor(z / S) + r; j++) { const k = i + ',' + j; if (!this.index.has(k) || Math.hypot((i + 0.5) * S - x, (j + 0.5) * S - z) >= FINE_D) continue;
        seen.add(k); if (!this.nearT.has(k)) this.nearT.set(k, t0); if (this.chunks.get(k)?.shown !== 'fine' && t0 - this.nearT.get(k) > 2000) late++; }
      for (const k of this.nearT.keys()) if (!seen.has(k)) this.nearT.delete(k);
      st.coarseNear = Math.max(st.coarseNear, late); if (late) st.coarseNearFrames++; st.chunks = this.chunks.size; }
    spent('layout'); this.note(t0);
  }
  /* today's ground and road meshes (clip's materials: the core's terrain, the outer tiles, the road tiles' ribbons) lying
     wholly inside drawn chunks: every pixel of them would be discarded (clip), so they're not drawn at all (out of every
     camera's layers, as acBatch.js hides what it batches), nor their draw calls paid; back when a chunk under them goes.
     Again whenever the mask changes, or a mesh is added (touch: a road tile or an outer tile built) */
  cover() {
    this.coverVer = this.maskVer; const w = this.w;
    const box = (o) => { const u = o.userData; if (!u.layW) { const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); o.updateWorldMatrix(true, false); u.layW = g.boundingBox.clone().applyMatrix4(o.matrixWorld); } return u.layW; }; /* (these meshes don't move: their box once) */
    /* (#469: the meshes listed again only when one was added (touch); looked at again only if new, or over a chunk drawn
       or dropped since the last time (coverRects), not every one of them each time) */
    if (!this.coverList) { const L = (this.coverList = []), visit = (o) => { if (o.isMesh && !Array.isArray(o.material) && o.material?.userData.layoutClip && o.geometry) L.push(o); for (const ch of o.children) visit(ch); }; for (const r of [w.terrain, w.roadGroup, w.tiles?.group]) if (r) visit(r); }
    const D = this.coverRects; this.coverRects = [];
    for (const o of this.coverList) {
      const u = o.userData, b = box(o);
      if (u.layBox !== undefined && !D.some((r) => b.max.x > r[0] && b.min.x < r[2] && b.max.z > r[1] && b.min.z < r[3])) continue;
      const c = !b.isEmpty() && this.drawnOver(b.min.x, b.min.z, b.max.x, b.max.z); if (u.layBox === undefined) { u.layBox = false; u.layMask = o.layers.mask; }
      if (c !== u.layBox) { if (c) { u.layMask = o.layers.mask; o.layers.mask = 0; } else o.layers.mask = u.layMask; u.layBox = c; }
      if (u.core && !c && !o.castShadow) this.trimCore(o);
    }
  }
  /* a core terrain chunk (World.coreChunks, 4 km across, so seldom wholly under drawn chunks): its grid cells wholly in drawn
     chunks left out of its triangles (#480: their pixels were all shaded and then discarded by the mask, ~3 of 4 of the core's
     over New York); a cell partly in one stays, the mask cutting it as before. Not when it casts a shadow (Medium+). */
  trimCore(o) {
    const g = o.geometry, C = o.userData.core, P = g.attributes.position.array, n = C.n, m = C.m, dst = g.index.array, src = (C.full ||= dst.slice());
    let q = 0;
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = (j * n + i) * 3, b = ((j + 1) * n + i + 1) * 3;
      if (this.drawnOver(Math.min(P[a], P[b]), Math.min(P[a + 2], P[b + 2]), Math.max(P[a], P[b]), Math.max(P[a + 2], P[b + 2]))) continue;
      const k = (j * (n - 1) + i) * 6; for (let e = 0; e < 6; e++) dst[q++] = src[k + e];
    }
    g.setDrawRange(0, q); g.index.needsUpdate = true;
  }
  /* the shaders' window of drawn chunks (WIN) about x, z: moved when the camera's chunk changes, its bits from the drawn chunks */
  winSync(x, z) {
    const S = this.size, ox = Math.floor(x / S) - (WIN >> 1), oz = Math.floor(z / S) - (WIN >> 1), W = this.win; if (ox === W.x && oz === W.z) return;
    W.x = ox; W.z = oz; this.U.layBits.value.fill(0); this.U.layWin.value.set(ox * S, oz * S, S, WIN);
    for (const k of this.drawn) { const c = this.chunks.get(k); if (c) this.winBit(c, true); }
  }
  /* a drawn chunk's bit in the shaders' window (nothing if it's outside) */
  winBit(c, on) {
    const i = c.ix - this.win.x, j = c.iz - this.win.z; if (!(i >= 0 && j >= 0 && i < WIN && j < WIN)) return;
    const b = j * WIN + i, B = this.U.layBits.value; if (on) B[b >>> 5] |= 1 << (b & 31); else B[b >>> 5] &= ~(1 << (b & 31));
  }
  /* whether every chunk over x0..x1, z0..z1 is drawn */
  drawnOver(x0, z0, x1, z1) {
    const S = this.size, M = this.maskData, gn = this.gn, i0 = Math.floor((x0 - this.gx0) / S), i1 = Math.max(i0, Math.floor((x1 - 1e-3 - this.gx0) / S)), j0 = Math.floor((z0 - this.gz0) / S), j1 = Math.max(j0, Math.floor((z1 - 1e-3 - this.gz0) / S));
    if (i0 < 0 || j0 < 0 || i1 >= gn || j1 >= gn) return false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!M[j * gn + i]) return false; return true;
  }
  /* cover for a mesh that moves (World's patch and close-up detail about the camera: their square x0..x1, z0..z1 now) */
  coverRect(o, x0, z0, x1, z1) {
    if (!o || !this.mats) return; const u = o.userData, c = this.drawnOver(x0, z0, x1, z1); if (u.layBox === undefined) { u.layBox = false; u.layMask = o.layers.mask; }
    if (c !== u.layBox) { if (c) { u.layMask = o.layers.mask; o.layers.mask = 0; } else o.layers.mask = u.layMask; u.layBox = c; }
  }
  touch() { this.coverVer = -1; this.coverList = null; } /* (a mesh of today's added: cover again) */
  // whether the first view is in (World.loaded: the loading screen waits for it)
  viewReady() { return this.progress() >= 1; }
  // load and mesh (fine) every chunk within r of (x, z) now (tools and tests; the game streams them in update): how many
  async prime(x, z, r) {
    this.cam.x = x; this.cam.z = z; const S = this.size, n = Math.ceil(r / S), ks = [];
    for (let i = Math.floor(x / S) - n; i <= Math.floor(x / S) + n; i++) for (let j = Math.floor(z / S) - n; j <= Math.floor(z / S) + n; j++) { const k = i + ',' + j; if (this.index.has(k) && Math.hypot((i + 0.5) * S - x, (j + 0.5) * S - z) <= r) ks.push(k); }
    const cs = await Promise.all(ks.map((k) => this.load(k))); for (const c of cs) this.ask(c, 'fine');
    while (this.queue.size || this.busy || this.done.length) { while (this.done.length) this.arrive(this.done.shift()); if (this.workers.length) await new Promise((res) => setTimeout(res, 20)); else this.pump(); }
    return cs.length;
  }
  /* the active chunk holding (x, z), or undefined: by a numeric key (World.sampleGrid asks this many times a frame; a
     string key per call was most of its cost) */
  at(x, z) { return this.chunkAt(Math.floor(x / this.size), Math.floor(z / this.size)); }
  chunkAt(i, j) { return this.lazy ? this.active.get(i + ',' + j) : this.act.get(akey(i, j)); } /* (lazy: Node's, tools/test/node/world.mjs, meshing on a miss) */
  // the height to place things at (x, z) on (lamps, signals, lanes, building bases): the surface's, NaN outside the active chunks
  placeY(x, z) { return this.place && this.on ? this.heightAt(x, z) : NaN; }
  // the physics height at (x, z) (NaN outside the active chunks)
  heightAt(x, z, out, memo) { const c = this.at(x, z); return c ? physAt(c.L, c.m.fine, c.phys, x, z, out, memo || c.phys) : NaN; } /* (memo: an object of the caller's own holding the triangle it found last, physAt) */
  // flight_perf's lateness (#475): of the baked chunks whose middles are within D m of (x, z), how many have nothing drawn
  // yet (bare: today's ground shows there) and how many aren't drawn fine
  lateNow(x, z, D) {
    const S = this.size, r = Math.ceil(D / S), o = { bare: 0, coarse: 0 };
    for (let i = Math.floor(x / S) - r; i <= Math.floor(x / S) + r; i++) for (let j = Math.floor(z / S) - r; j <= Math.floor(z / S) + r; j++) { const k = i + ',' + j; if (!this.index.has(k) || Math.hypot((i + 0.5) * S - x, (j + 0.5) * S - z) >= D) continue;
      const sh = this.chunks.get(k)?.shown; if (!sh) o.bare++; else if (sh !== 'fine') o.coarse++; }
    return o;
  }
  // whether every chunk over the square x0..x1, z0..z1 that will be in (baked, in reach of the camera) is in: what's
  // built over it then stands on the layout's surface, not today's ground (realCity.js: a low tile waits for it)
  readyIn(x0, z0, x1, z1) {
    const S = this.size; if (!this.place) return true;
    for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) { const k = i + ',' + j; if (!this.index.has(k) || this.active.has(k)) continue;
      if (this.chunks.has(k) || Math.hypot((i + 0.5) * S - this.cam.x, (j + 0.5) * S - this.cam.z) <= LOAD_D) return false; }
    return true;
  }
  // the surface kind (format.js KIND) at (x, z), -1 outside the active chunks
  kindAt(x, z) { if (!this.place) return -1; const c = this.at(x, z); if (!c) return -1; const h = physAt(c.L, c.m.fine, c.phys, x, z, this.o2); return h === h ? c.m.fine.tk[this.o2[0]] : -1; }
  // whether (x, z) is on the layout's paving (tarmac, kerb, pavement, verge, pavers, gravel, an alley): nothing grows there
  pavedAt(x, z) { const k = this.kindAt(x, z); return k >= KIND.tarmac && k !== KIND.out; }
  // the street nearest (x, z) in an active chunk (not the ways off the network), within reach of its centre line:
  // { px, pz (the nearest point of its centre line), nx, nz (from there towards (x, z)), d, hw, pave } or null
  edgeAt(x, z, reach = 30) {
    const c = this.place && this.at(x, z); if (!c) return null;
    /* (#469 tail: the segments looked at only in the grid cells round (x, z), not every street of the chunk: a road's lamps
       placed on the layout asked this per lamp, ~2.6 s of main thread on a 4x Mac flight round New York; the nearest the
       same as the scan of them all in order gave: the lowest distance, the first in order on a tie) */
    const G = c.L.edgeGrid || (c.L.edgeGrid = edgeGrid(c.L.net.runs)), runs = c.L.net.runs;
    let best = null, bd = reach, bo = Infinity;
    const i0 = Math.floor((x - reach) / EDGE_CELL), i1 = Math.floor((x + reach) / EDGE_CELL), j0 = Math.floor((z - reach) / EDGE_CELL), j1 = Math.floor((z + reach) / EDGE_CELL);
    for (let ci = i0; ci <= i1; ci++) for (let cj = j0; cj <= j1; cj++) { const L = G.get(ci * 65536 + cj); if (!L) continue;
      for (let q = 0; q < L.length; q += 3) { const o = L[q + 2];
        const r = runs[L[q]], P = r.pts, k = L[q + 1], ax = P[k], az = P[k + 1], ex = P[k + 2] - ax, ez = P[k + 3] - az, l = ex * ex + ez * ez, t = l ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l)) : 0, px = ax + ex * t, pz = az + ez * t, d = Math.hypot(x - px, z - pz);
        if (d < bd || (d === bd && best && o < bo)) { bd = d; bo = o; const ll = Math.sqrt(l) || 1; let nx = -ez / ll, nz = ex / ll; if ((x - px) * nx + (z - pz) * nz < 0) { nx = -nx; nz = -nz; } best = { px, pz, nx, nz, d, hw: r.hw, pave: r.pave }; } } }
    return best;
  }
  // (#638 step 8 prototype) a measured deck at (x, z) for a point at height y (World.groundAt): the ground for anything
  // not well below it (1.5 m, as RoadSurface's decks), else null
  deckAt(x, z, y = Infinity) {
    const c = this.at(x, z); if (!c?.deckPhys) return null; const o = this.out, h = physAt(c.L, c.m.fine.deckS, c.deckPhys, x, z, o); if (!(h === h) || h > y + 1.5) return null;
    return { h, n: new THREE.Vector3(0, 1, 0), type: 'runway', deck: true };
  }
  // World.groundAt's answer inside an active chunk (null outside): height, normal, surface type
  ground(x, z) {
    const o = this.out, c = this.at(x, z); if (!c) return null;
    const h = physAt(c.L, c.m.fine, c.phys, x, z, o); if (!(h === h)) return null;
    const k = c.m.fine.tk[o[0]], w = this.w, n = new THREE.Vector3(o[1], o[2], o[3]), lot = k <= KIND.bank && w.cityD && w.cityPaved(x, z) > 0.5 && w.real.bare(x, z); // (a city's paved lots, as World.groundAt says)
    const air = k <= KIND.bank && w.airfieldPaved?.(x, z); // (the airfield's runways, taxiways and apron: their meshes over this ground, World.groundAt's 'runway', at least runway height)
    if (air) return { h: Math.max(h, w.loc.rwyH), n: new THREE.Vector3(0, 1, 0), type: 'runway' };
    const type = k === KIND.verge || k === KIND.gravel || k === KIND.ballast ? 'sand' : k >= KIND.tarmac || lot ? 'runway' : n.y < 0.8 ? 'rock' : w.loc.desert && !(w.real && w.real.forest(x, z) > 0.45) ? 'sand' : 'grass'; // (a desert's ground: sand, but pine needles under the rims' forests, as World.groundAt)
    return { h, n: type === 'runway' ? new THREE.Vector3(0, 1, 0) : n, type };
  }
  dispose() { if (this.pool && this.pool.layout === this.onLay) { this.pool.layout = this.pool.layoutErr = null; } this.workers = []; /* (the pool is the session's: pool.js) */ for (const c of this.chunks.values()) for (const o of [...(c.mesh?.children || []),  ...(c.walls ? [c.walls] : []), ...(c.railNear || [])]) o.geometry.dispose(); this.skirtAll?.geometry.dispose(); for (const B of this.blocks.values()) { B.mesh?.geometry.dispose(); B.water?.geometry.dispose(); for (const m of B.ms || []) m.geometry.dispose(); } for (const B of this.rblocks.values()) for (const m of B.ms) m.geometry.dispose(); }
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
const MARK_GLSL = `float mLine(float d, float w, float h) { return clamp((min(d + h, w) - max(d - h, -w)) / (2.0 * h), 0.0, 1.0); }
float mDj(vec4 A, vec4 B) { float dj = abs(A.w) < abs(A.z) ? A.w : A.z; dj = abs(B.x) < abs(dj) ? B.x : dj; return abs(B.y) < abs(dj) ? B.y : dj; }
float mScore(vec4 A, vec4 B, vec2 S) { if (B.z <= 0.0) return 1e9; if (B.w >= 256.0) { float g = abs(A.y) - B.z * A.x; return A.x >= 0.0 && A.x <= S.y && g < 0.0 ? g - 2e4 : 1e9; } /* (a gore's wedge (mesh.js GORE): inside it, it wins) */ float ex = max(0.0, max(S.x - A.x, A.x - S.y)), d = sqrt(A.y * A.y + ex * ex) - B.z, dj = mDj(A, B); return d < 0.0 && B.w >= 128.0 && mod(floor(B.w / 64.0), 2.0) > 0.5 && dj > ${ZEBRA_IN.toFixed(1)} && dj < ${ZEBRA_OUT.toFixed(1)} ? d - 1e4 : d; }`;
/* (#521) the fine level's paved materials (the streets, pavements, paving, gravel) turned to the ground's look (the
   imagery, with the ground map drawn in: shaders.js realGround, as the terrain's material shows it, the coarse level's)
   by GF (1: their own look; 0: the ground's): a copy of each for each of FADE_N steps (Layout.fadeSet), drawn by a
   fine chunk fading in or out (fadeStep), the same program as the materials' own (their cache key) with the imagery read
   in the one branch, taken for a whole draw (a uniform). A real place's only (the imagery's uniforms: maps.detailU, D) */
const FADE_N = 12;
function groundFade(m, D, GF) {
  const ob = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = function (sh, r) { ob.call(this, sh, r);
    for (const k of ['satHi', 'satHiR', 'satSun', 'satGain', 'satDeshade', 'satCliff', 'satWB', 'rockBand', 'rockK']) sh.uniforms[k] = D[k]; sh.uniforms.uGF = GF;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGF = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D satHi; uniform vec4 satHiR; uniform float uGF; varying vec2 vGF;\n' + REAL_GROUND_GLSL)
      .replace('#include <alphamap_fragment>', `if (uGF < 1.0) { vec2 su = clamp((vGF - satHiR.xy) * satHiR.z, 0.0, 1.0); diffuseColor.rgb = mix(realGround(texture2D(satHi, su).rgb, vec3(0.0, 1.0, 0.0), vec3(0.0)), diffuseColor.rgb, uGF); }
      #include <alphamap_fragment>`); };
  m.customProgramCacheKey = () => key() + '|groundFade';
  return m;
}
/* (#474) a fine chunk's rails and sleepers in one mesh (nearRails): the sleeper's and the steel's materials' colour (vertex
   colours), metalness and roughness (aMR) per vertex */
function railPair() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, FOG);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aMR; varying vec2 vMR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = aMR;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.x;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMR.y;'); };
  m.customProgramCacheKey = () => 'layoutRailPair';
  return m;
}
function roadMat(texName, color, marks = false, yellow = 0) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 }), T = tex(texName);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FOG); sh.uniforms.tDet = { value: T }; sh.uniforms.uYellow = { value: yellow }; // (the shared fog's uniforms: every custom hook must add them)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aM0; attribute vec4 aM1; attribute vec4 aM2; attribute vec4 aM3; attribute vec4 aM4; attribute vec4 aM5; attribute vec4 aM6; attribute vec4 aM7; attribute vec4 aM8; attribute vec4 aM9; varying vec4 vM0; varying vec4 vM1; varying vec4 vM2; varying vec4 vM3; varying vec4 vM4; varying vec4 vM5; varying vec4 vM6; varying vec4 vM7; varying vec4 vM8; varying vec4 vM9; varying vec2 vLW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM0 = aM0; vM1 = aM1; vM2 = aM2; vM3 = aM3; vM4 = aM4; vM5 = aM5; vM6 = aM6; vM7 = aM7; vM8 = aM8; vM9 = aM9; vLW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tDet; uniform float uYellow; varying vec4 vM0; varying vec4 vM1; varying vec4 vM2; varying vec4 vM3; varying vec4 vM4; varying vec4 vM5; varying vec4 vM6; varying vec4 vM7; varying vec4 vM8; varying vec4 vM9; varying vec2 vLW;\n' + MARK_GLSL)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 det = texture2D(tDet, vLW / 3.0).rgb; diffuseColor.rgb *= 0.55 + 0.9 * dot(det, vec3(0.333));
        ${marks ? `{
          float f0 = fwidth(vM0.y), f1 = fwidth(vM2.y), f2 = fwidth(vM4.y), f3 = fwidth(vM6.y), g0 = fwidth(vM0.x), g1 = fwidth(vM2.x), g2 = fwidth(vM4.x), g3 = fwidth(vM6.x);
          float d0 = mScore(vM0, vM1, vM8.xy), d1 = mScore(vM2, vM3, vM8.zw), d2 = mScore(vM4, vM5, vM9.xy), d3 = mScore(vM6, vM7, vM9.zw);
          vec4 A = vM0, B = vM1; float fv = f0, fu = g0, bd = d0;
          if (d1 < bd) { A = vM2; B = vM3; fv = f1; fu = g1; bd = d1; }
          if (d2 < bd) { A = vM4; B = vM5; fv = f2; fu = g2; bd = d2; }
          if (d3 < bd) { A = vM6; B = vM7; fv = f3; fu = g3; }
          float vLane = B.w, dj = mDj(A, B);
          float v = A.y, u = A.x, hw = B.z, h = 0.5 * fv + 0.005; /* (h: half a pixel's footprint across the street, m: mLine) */
          float lanes = max(1.0, mod(vLane, 16.0)), oneway = mod(floor(vLane / 16.0), 2.0), painted = mod(floor(vLane / 32.0), 2.0), zebra = mod(floor(vLane / 64.0), 2.0);
          float paint = 0.0; vec3 col = vec3(0.92);
          if (vLane >= 256.0) { /* (a gore (#603 step 3b): its two edges' solid lines and chevrons between them, pointing at its tip) */
            float e = hw * u - abs(v); paint = mLine(e - 0.12, 0.08, h);
            if (e > 0.35) paint = max(paint, mix(step(fract((u + abs(v) * 1.5) / 3.0), 0.3), 0.3, smoothstep(2.0, 6.0, fu)));
          } else if (hw > 0.5 && dj > 0.5) { // (dj below 0: inside the junction's circle)
            float dash = mix(step(fract(u / 9.0), 0.45), 0.45, smoothstep(2.0, 6.0, fu)) * painted; /* (a dash a pixel or less along: its average, not a flicker) */
            if (oneway < 0.5) { // two-way: the centre line, and lane lines each side
              float c = uYellow > 0.5 ? min(1.0, mLine(v - 0.12, 0.05, h) + mLine(v + 0.12, 0.05, h)) : mLine(v, 0.06, h) * dash;
              if (c > 0.0) { paint = c; col = uYellow > 0.5 ? vec3(0.85, 0.66, 0.12) : vec3(0.92); }
              float per = max(1.0, floor(lanes / 2.0)), lw = hw / per;
              for (int k = 1; k < 4; k++) { if (float(k) >= per) break; paint = max(paint, mLine(abs(v) - lw * float(k), 0.06, h) * dash); }
            } else { float lw = 2.0 * hw / lanes; for (int k = 1; k < 6; k++) { if (float(k) >= lanes) break; paint = max(paint, mLine(v + hw - lw * float(k), 0.06, h) * dash); } }
            if (zebra > 0.5 && dj > ${ZEBRA_IN.toFixed(1)} && dj < ${ZEBRA_OUT.toFixed(1)} && abs(v) < hw - 0.3) { paint = max(paint, mix(step(0.5, fract(v / 1.2)), 0.5, smoothstep(0.3, 1.2, fv))); col = vec3(0.92); } // (the zebra; its stripes a pixel or less: their average)
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, col, paint * 0.9);
        }` : ''}`);
  };
  m.customProgramCacheKey = () => 'layoutRoad|' + marks; // (the texture and the yellow are uniforms: asphalt without marks, gravel, pavers and the pavements one program, not three)
  return m;
}

// edgeAt's grid (#469 tail): a chunk's street segments (not the ways off the network) by EDGE_CELL-metre cell, each in
// every cell its box touches: [run, its first point's index into pts, its order among them all] flat per cell, by a
// numeric key (i * 65536 + j)
const EDGE_CELL = 32;
function edgeGrid(runs) {
  const G = new Map(); let o = 0;
  runs.forEach((r, ri) => { if (r.minor) return; const P = r.pts;
    for (let i = 0; i + 3 < P.length; i += 2, o++) { const i0 = Math.floor(Math.min(P[i], P[i + 2]) / EDGE_CELL), i1 = Math.floor(Math.max(P[i], P[i + 2]) / EDGE_CELL), j0 = Math.floor(Math.min(P[i + 1], P[i + 3]) / EDGE_CELL), j1 = Math.floor(Math.max(P[i + 1], P[i + 3]) / EDGE_CELL);
      for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) { const k = a * 65536 + b; let L = G.get(k); if (!L) G.set(k, (L = [])); L.push(ri, i, o); } } });
  return G;
}

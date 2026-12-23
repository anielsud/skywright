// Endless terrain: square tiles generated on the fly around the camera, beyond the detailed core map.
// Each tile samples the location's analytic height function, so the land carries on seamlessly
// (mountain ranges, mesas, open ocean...). Nearer tiles get more vertices; edge skirts hide LOD seams.
// Each tile bakes its own albedo/AO/normal maps with exactly the core's bake (World.bakeMaps) and draws with the
// core's terrain material, so crossing the edge of the core map doesn't change the look of the ground.
import * as THREE from 'three';
import { Place } from './place.js';
import { slice } from './stepClock.js';
import { sampleTile } from './ground.js';
import { grant, spent } from './frameBudget.js';
import { FarField } from './farfield.js';
import { placeLook } from './placeLook.js';
import { RoadJobs, WAIT } from './roadJobs.js';
import { toHalfFloat } from './math3.js';
import { heightGrid } from './fieldK.js';

const RADIUS = 4.3; // tiles (centre distance) kept around the camera

// A tile's mesh of its heights H (n a side, step st): its vertices, then a curtain 60 m down from each edge (against the cracks
// between tiles of different detail, and the core). The triangles are the same for every tile of a size: made once
const INDEX = new Map();
function tileIndex(n) {
  let I = INDEX.get(n); if (I) return I; const s = n - 1, nv = n * n + 4 * n; I = new (nv > 65535 ? Uint32Array : Uint16Array)(s * s * 6 + 4 * s * 12); let o = 0; const put = (...v) => { for (const x of v) I[o++] = x; };
  for (let b = 0; b < s; b++) for (let a = 0; a < s; a++) { const A = b * n + a, B = A + n, C = B + 1, D = A + 1; I[o++] = A; I[o++] = B; I[o++] = D; I[o++] = B; I[o++] = C; I[o++] = D; } // (the same split as sample(): (a,b,d) + (b,c,d))
  for (let e = 0; e < 4; e++) for (let m = 0; m < s; m++) { const t0 = edgeAt(e, m, n), t1 = edgeAt(e, m + 1, n), s0 = n * n + e * n + m, s1 = s0 + 1; put(t0, s0, t1, t1, s0, s1, t0, t1, s0, t1, s1, s0); }
  INDEX.set(n, I); return I;
}
const edgeAt = (e, m, n) => (e === 0 ? m : e === 1 ? (n - 1) * n + m : e === 2 ? m * n : m * n + n - 1);
export function tileMesh(H, n, x0, z0, st) {
  const pos = new Float32Array((n * n + 4 * n) * 3); let o = 0; for (let b = 0, k = 0; b < n; b++) { const z = z0 + b * st; for (let a = 0; a < n; a++) { pos[o++] = x0 + a * st; pos[o++] = H[k++]; pos[o++] = z; } }
  for (let e = 0; e < 4; e++) for (let m = 0; m < n; m++) { const k = edgeAt(e, m, n) * 3; pos[o++] = pos[k]; pos[o++] = pos[k + 1] - 60; pos[o++] = pos[k + 2]; }
  return { pos, idx: tileIndex(n) };
}
// the depth map's job (kern/roads.h depthJob): the core's grid and the tiles any changed texel can be on
export function depthArrays(tiles, { R, ox, oz, tx, di, dj, wl }, old, D) {
  const W = tiles.w, G = W.ground, S = tiles.size, T = [[-G.half, -G.half, G.step, G.N, G.H]], span = R * tx, all = !old || di || dj;
  for (const t of tiles.tiles.values()) if (t.x0 < ox + span && t.x0 + S > ox && t.z0 < oz + span && t.z0 + S > oz && (all || D.some((b) => t.x0 < b[2] && t.x0 + S > b[0] && t.z0 < b[3] && t.z0 + S > b[1]))) T.push([t.x0, t.z0, t.st, t.segs, t.H]);
  let n = 0; for (const t of T) n += t[4].length; const M = new Float64Array(T.length * 5), H = new Float32Array(n); let o = 0; T.forEach((t, q) => { M.set([t[0], t[1], t[2], t[3], o], q * 5); H.set(t[4], o); o += t[4].length; });
  return [Float64Array.of(R, ox, oz, tx, di, dj, wl, S), old ? old.slice() : new Uint16Array(0), Float64Array.from(D.flat()), M, H];
}

export class TerrainTiles {
  constructor(world) {
    this.w = world;
    this.size = world.size / 4; // the core map is exactly 4x4 tiles: indices -2..1
    this.tiles = new Map(); this.queue = [];
    this.group = new Place('tiles'); world.group.add(this.group);
    // texels per tile at full detail: the core's bake spacing, or a place's finer one (placeLook.js tiles.texR: the Grand
    // Canyon's walls past the core's edge, #565)
    this.texR = Math.max(Math.round(world.q.bake * world.coreK / 4), placeLook(world.loc.id).tiles?.texR || 0);

    this.lastCam = null; this.treeCam = null;
    this.far = new FarField(world, this); // coarse land beyond the tiles, out to the haze
  }
  key(i, j) { return i + ',' + j; }
  inCore(i, j) { return i >= -2 && i <= 1 && j >= -2 && j <= 1; }
  // texture divisor by distance (tile centre distance, in tiles): full core detail nearby, coarser further out
  lodFor(d) { return d <= 1.6 ? 1 : d <= 2.6 ? 2 : 4; }

  update(cam) {
    const T = this.size, ci = cam.x / T, cj = cam.z / T;
    if (!this.lastCam || Math.hypot(cam.x - this.lastCam.x, cam.z - this.lastCam.z) > T * 0.2) {
      this.lastCam = cam.clone();
      // which tiles should exist, and at what detail
      const want = new Map();
      for (let i = Math.floor(ci - RADIUS); i <= Math.ceil(ci + RADIUS); i++) for (let j = Math.floor(cj - RADIUS); j <= Math.ceil(cj + RADIUS); j++) {
        if (this.inCore(i, j)) continue;
        const d = Math.hypot(i + 0.5 - ci, j + 0.5 - cj); if (d > RADIUS) continue;
        want.set(this.key(i, j), { i, j, d, lod: this.lodFor(d) });
      }
      for (const [k, t] of this.tiles) if (!want.has(k)) { this.tiles.delete(k); this.depthNote(t.i, t.j); this.tileNote(t, false); this.treesDirty = true; this.far.maskDirty = true; }
      this.queue = [...want.values()].filter((t) => { const have = this.tiles.get(this.key(t.i, t.j)); return !have || have.lod !== t.lod || have.stale; }).sort((a, b) => a.d - b.d);
    }
    // work is time-sliced (a few ms per frame) so streaming never causes a hitch, even on a tablet (stepClock.js:
    // under the test stepper, 48 slices of a tile's build a step instead)
    const busy = this.queue.length || this.job || this.treesDirty, more = slice(busy ? grant('tiles', 4) : 4, 48); // (the frame's share of streaming, frameBudget.js)
    while (more()) {
      if (!this.job) {
        if (this.queue.length) { const t = this.queue.shift(), have = this.tiles.get(this.key(t.i, t.j)); if (have ? have.lod === t.lod && !have.stale : t.inv) continue; /* (rebuilt already / dropped since) */ this.job = { t, it: this.build(t.i, t.j, t.lod) }; }
        else if (this.treesDirty) { this.treesDirty = false; this.treeCam = null; this.job = { water: true, it: this.updateWaterDepth(cam) }; }
        else break;
      }
      const r = this.job.it.next(); if (r.value === WAIT) break; // (with a worker: on next frame)
      if (r.done) {
        if (this.job.t) {
          const t = this.job.t, k = this.key(t.i, t.j); this.tiles.set(k, r.value); this.depthNote(t.i, t.j); this.tileNote(r.value, true); this.treesDirty = true; this.far.maskDirty = true; this.w.layout?.touch();
          if (this.job.stale) { r.value.stale = true; this.queue.push({ ...t, inv: true }); }
        }
        this.job = null;
      }
    }
    if (busy) spent('tiles');
    this.far.update(cam, this.queue.length || this.job ? 1.5 : 3);
    // vegetation lives in Flora; tell it when the tiles under it change
    if (!this.treeCam || this.treeCam.distanceToSquared(cam) > 40 * 40) { this.treeCam = cam.clone(); this.layoutTrees(cam); }
  }

  // Ground under (x0,z0)-(x1,z1) was built from data that has since got better (a real place's streamed tiles arrived,
  // geostream.js): rebuild the tiles there, nearest first, each swapped in when ready like any other (no hitch), and
  // the far field's cells there.
  invalidate(x0, z0, x1, z1) {
    const T = this.size, c = this.lastCam;
    for (const t of this.tiles.values()) {
      if (t.stale || t.x0 > x1 || t.x0 + T < x0 || t.z0 > z1 || t.z0 + T < z0) continue;
      t.stale = true;
      const d = c ? Math.hypot(t.i + 0.5 - c.x / T, t.j + 0.5 - c.z / T) : 0;
      this.queue.push({ i: t.i, j: t.j, d, lod: t.lod, inv: true });
    }
    if (this.job?.t) { const t = this.job.t, X = t.i * T, Z = t.j * T; if (!(X > x1 || X + T < x0 || Z > z1 || Z + T < z0)) this.job.stale = true; } // (being built from the old data: again after)
    this.queue.sort((a, b) => a.d - b.d);
    this.far.invalidate(x0, z0, x1, z1);
  }

  *build(i, j, lod) {
    const W = this.w, T = this.size, x0 = i * T, z0 = j * T;
    const R = this.texR / lod, st = T / R, segs = R / 2, n = segs + 1; // mesh vertices on every other texel
    // mesh heights first: a tile that's all sea needs nothing else
    const H = heightGrid(W, new Float32Array(n * n), { x0, z0, sx: 2 * st, ni: n, nj: n, raw: true, snap: true });
    let anyLand = false;
    // real rivers narrower than the vertex spacing (Low: ~115 m) would fall between vertices and fill in: a vertex within
    // one step of one is cut down below its water, so every triangle over the river is too: the channel is always there
    // to see and to float in (at Low it reads wider than it is)
    const rv = W.real?.riverHash?.size ? W.real : null, cut = 2 * st; // (2 st: the vertex spacing)
    for (let b = 0; b < n; b++) { for (let a = 0; a < n; a++) { let h = H[b * n + a]; const rw = rv && rv.waterAt(x0 + a * 2 * st, z0 + b * 2 * st, cut); if (rw != null && h > rw - 1) H[b * n + a] = h = rw - 1; if (h > W.waterLevel + 0.5) anyLand = true; } }
    yield;
    let minH = Infinity; for (let k = 0; k < H.length; k++) if (H[k] < minH) minH = H[k];
    const tile = { i, j, lod, segs, H, st: 2 * st, x0, z0, n, mesh: null, trees: [], hit: new Map(), land: minH > W.waterLevel + 20 };
    if (!anyLand) return tile; // open water: nothing to draw, the sea plane covers it
    // texel heights, padded so AO and normals continue across tile edges (and into the core)
    const pad = W.bakePad(st), TW = R + 1, PW = TW + 2 * pad, Hp = heightGrid(W, new Float32Array(PW * PW), { x0, z0, sx: st, i0: -pad, j0: -pad, ni: PW, nj: PW, raw: true, snap: true });
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) Hp[(b * 2 + pad) * PW + a * 2 + pad] = H[b * n + a]; // (every other one the mesh's own)
    yield;
    const maps = { alb: new Uint8Array(TW * TW * 4), nor: new Uint8Array(TW * TW * 4) };
    yield* W.bakeMaps(Hp, R, pad, x0, z0, st, maps);
    // mesh (normals and colour come from the baked maps)
    const M = tileMesh(H, n, x0, z0, 2 * st);
    // (#642: no three objects for drawing; the arrays as they are for its draw side, src/gfx/layers/tiles.js,
    // which hands them to the render core and lets them go)
    tile.draw = { pos: M.pos, idx: M.idx, alb: maps.alb, nor: maps.nor, TW, orig: [x0 - st / 2, z0 - st / 2], span: T + st };
    if (lod === 1) yield* this.scatter(tile);
    return tile;
  }
  // Vegetation on the outer tiles is streamed by Flora (src/flora.js) in the same cells as the core, sampling
  // these tiles' heights; it only needs to hear when the set of built tiles changes, to re-seat trees on re-meshed ground.
  *scatter() {}
  layoutTrees() { this.w.flora?.tilesChanged?.(this.tiles); }
  treeHit() { return null; } // Flora.hit covers the outer tiles too
  // Sea-floor heights around the camera for the water shader (shallows and surf beyond the core map)
  depthNote(i, j) { const T = this.size; (this.depthDirty ||= []).push([i * T - 1, j * T - 1, (i + 1) * T + 1, (j + 1) * T + 1]); } // (a tile's square, a metre round it)
  *updateWaterDepth(cam) {
    const W = this.w, U = W.waterMat?.userData.U; if (!U) return;
    const R = 512, span = this.size * 8.6, tx = span / R, // ~92 m texels: about the core's own water-depth spacing, so shorelines match across the edge
      // (the origin on whole texels, ~2 km steps. Made again whenever a tile is built or dropped: the texels still in the
      // map and outside the tiles that changed since are kept, only the rest sampled: a tile's ~3.6k, not all 262k, #469)
      st = Math.round(2000 / tx) * tx, ox = Math.round(cam.x / st) * st - span / 2, oz = Math.round(cam.z / st) * st - span / 2;
    if (!this.depthData) { this.depthData = new Uint16Array(R * R); this.depthTex = new THREE.DataTexture(this.depthData, R, R, THREE.RedFormat, THREE.HalfFloatType); this.depthTex.magFilter = this.depthTex.minFilter = THREE.LinearFilter; }
    const was = this.depthAt, di = was ? Math.round((ox - was.x) / tx) : R, dj = was ? Math.round((oz - was.z) / tx) : R, D = this.depthDirty || []; this.depthDirty = []; // (the tiles built or dropped since the last map: their ground may have changed)
    // (a job of the workers', kern/roads.h depthJob: relative to the water level, like the core's height maps: half floats are
    // fine-grained near zero, i.e. at the shore. Inside the core the coarse grid (World.sampleCoarse), for the texels at its edge to
    // blend with; outside it the tile there, as sample() reads it; where none is built, left to World.height here)
    const jobs = (this.jobs ||= W.roadGroup?.userData.jobs || new RoadJobs(W)), wl = W.waterLevel, r = yield* jobs.run('depth', () => depthArrays(this, { R, ox, oz, tx, di, dj, wl }, was ? this.depthData : null, D)); if (!r) return;
    const tmp = r.map, left = r.left; for (let q = 0; q < left.length; q++) { const k = left[q], i = k % R, j = (k - i) / R; tmp[k] = toHalfFloat(W.height(ox + (i + 0.5) * tx, oz + (j + 0.5) * tx) - wl); if ((q & 127) === 127) yield; }
    this.depthData.set(tmp); this.depthAt = { x: ox, z: oz };
    this.depthTex.needsUpdate = true;
    U.outerTex.value = this.depthTex; U.outerOrigin.value.set(ox, oz); U.outerSize.value = span;
  }
  // height at (x,z) from a built tile (matches its triangles), else straight from the height function
  sample(x, z, tile = null) {
    const T = this.size;
    const t = tile || this.tiles.get(this.key(Math.floor(x / T), Math.floor(z / T)));
    if (!t) return this.w.height(x, z);
    return sampleTile(t, x, z); // (ground.js: a worker's too)
  }
  // fn(t, on): each tile as it's built (on) or dropped, in order (pool.js: the stream workers' copies of their heights)
  onTile(fn) { (this.tileSubs ||= []).push(fn); }
  tileNote(t, on) { if (this.tileSubs) for (const f of this.tileSubs) f(t, on); }
  dispose() {
    this.w.group.remove(this.group);
    this.far.dispose();
  }
}

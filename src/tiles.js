// Endless terrain: square tiles generated on the fly around the camera, beyond the detailed core map.
// Each tile samples the location's analytic height function, so the land carries on seamlessly
// (mountain ranges, mesas, open ocean...). Nearer tiles get more vertices; edge skirts hide LOD seams.
// Each tile bakes its own albedo/AO/normal maps with exactly the core's bake (World.bakeMaps) and draws with the
// core's terrain material, so crossing the edge of the core map doesn't change the look of the ground.
import * as THREE from 'three';
import { slice } from './stepClock.js';
import { sampleTile } from './ground.js';
import { grant, spent } from './frameBudget.js';
import { terrainMaterial } from './shaders.js';
import { FarField } from './farfield.js';
import { placeLook } from './placeLook.js';
import { CLASSIC } from './gfx/mode.js';

const RADIUS = 4.3; // tiles (centre distance) kept around the camera

export class TerrainTiles {
  constructor(world) {
    this.w = world;
    this.size = world.size / 4; // the core map is exactly 4x4 tiles: indices -2..1
    this.tiles = new Map(); this.queue = [];
    this.group = new THREE.Group(); world.group.add(this.group);
    // texels per tile at full detail: the core's bake spacing, or a place's finer one (placeLook.js tiles.texR: the Grand
    // Canyon's walls past the core's edge, #565)
    this.texR = Math.max(Math.round(world.q.bake * world.coreK / 4), placeLook(world.loc.id).tiles?.texR || 0);
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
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
      for (const [k, t] of this.tiles) if (!want.has(k)) { this.drop(t); this.tiles.delete(k); this.depthNote(t.i, t.j); this.tileNote(t, false); this.treesDirty = true; this.far.maskDirty = true; }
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
      const r = this.job.it.next();
      if (r.done) {
        if (this.job.t) {
          const t = this.job.t, k = this.key(t.i, t.j), old = this.tiles.get(k); if (old) this.drop(old); this.tiles.set(k, r.value); this.depthNote(t.i, t.j); this.tileNote(r.value, true); this.treesDirty = true; this.far.maskDirty = true; this.w.layout?.touch();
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
    const H = new Float32Array(n * n);
    let anyLand = false;
    // real rivers narrower than the vertex spacing (Low: ~115 m) would fall between vertices and fill in: a vertex within
    // one step of one is cut down below its water, so every triangle over the river is too: the channel is always there
    // to see and to float in (at Low it reads wider than it is)
    const rv = W.real?.riverHash?.size ? W.real : null, cut = 2 * st; // (2 st: the vertex spacing)
    for (let b = 0; b < n; b++) { for (let a = 0; a < n; a++) { const x = x0 + a * 2 * st, z = z0 + b * 2 * st; let h = W.shoreSnap(W.height(x, z)); const rw = rv && rv.waterAt(x, z, cut); if (rw != null && h > rw - 1) h = rw - 1; H[b * n + a] = h; if (h > W.waterLevel + 0.5) anyLand = true; } if (b % 8 === 7) yield; }
    let minH = Infinity; for (let k = 0; k < H.length; k++) if (H[k] < minH) minH = H[k];
    const tile = { i, j, lod, segs, H, st: 2 * st, x0, z0, n, mesh: null, trees: [], hit: new Map(), land: minH > W.waterLevel + 20 };
    if (!anyLand) return tile; // open water: nothing to draw, the sea plane covers it
    // texel heights, padded so AO and normals continue across tile edges (and into the core)
    const pad = W.bakePad(st), TW = R + 1, PW = TW + 2 * pad, Hp = new Float32Array(PW * PW);
    for (let b = 0; b < PW; b++) {
      for (let a = 0; a < PW; a++) {
        const gi = a - pad, gj = b - pad;
        Hp[b * PW + a] = gi >= 0 && gj >= 0 && gi <= R && gj <= R && !(gi & 1) && !(gj & 1) ? H[(gj >> 1) * n + (gi >> 1)] : W.shoreSnap(W.height(x0 + gi * st, z0 + gj * st));
      }
      if (b % 4 === 3) yield;
    }
    const maps = { alb: new Uint8Array(TW * TW * 4), nor: new Uint8Array(TW * TW * 4) };
    yield* W.bakeMaps(Hp, R, pad, x0, z0, st, maps);
    // mesh (normals and colour come from the baked maps)
    const pos = new Float32Array(n * n * 3);
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = b * n + a; pos[k * 3] = x0 + a * 2 * st; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = z0 + b * 2 * st; }
    const idx = [];
    for (let b = 0; b < segs; b++) for (let a = 0; a < segs; a++) { // same split as sample(): (a,b,d) + (b,c,d)
      const A = b * n + a, B = (b + 1) * n + a, C = (b + 1) * n + a + 1, D = b * n + a + 1;
      idx.push(A, B, D, B, C, D);
    }
    // skirts: a curtain hanging below each edge hides cracks against neighbours of a different detail (and the core)
    const extra = [], edge = (f) => Array.from({ length: n }, (_, m) => f(m));
    const skirt = (list) => { const base = n * n + extra.length / 3; list.forEach((k) => extra.push(pos[k * 3], pos[k * 3 + 1] - 60, pos[k * 3 + 2])); for (let m = 0; m < list.length - 1; m++) { const t0 = list[m], t1 = list[m + 1], s0 = base + m, s1 = base + m + 1; idx.push(t0, s0, t1, t1, s0, s1, t0, t1, s0, t1, s1, s0); } };
    skirt(edge((m) => m)); skirt(edge((m) => (n - 1) * n + m)); skirt(edge((m) => m * n)); skirt(edge((m) => m * n + n - 1));
    const all = new Float32Array(pos.length + extra.length); all.set(pos); all.set(extra, pos.length);
    // (New mode, #642 P1: no three objects for drawing; the arrays as they are for its draw side, src/gfx/layers/tiles.js,
    // which hands them to the render core and lets them go)
    if (!CLASSIC) { tile.draw = { pos: all, idx: all.length / 3 > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), alb: maps.alb, nor: maps.nor, TW, orig: [x0 - st / 2, z0 - st / 2], span: T + st }; if (lod === 1) yield* this.scatter(tile); return tile; }
    const albedo = W.dataTex(maps.alb, TW, true), normal = W.dataTex(maps.nor, TW);
    const mat = terrainMaterial({ detailU: W.detailU, albedo, normal, shadow: this.white, shadowOn: 0, orig: new THREE.Vector2(x0 - st / 2, z0 - st / 2), span: T + st }, true);
    W.layout?.clip(mat); // (a baked layout chunk across the core's edge draws its own ground there, #294)
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(all, 3));
    const nrm = new Float32Array(all.length); for (let q = 1; q < nrm.length; q += 3) nrm[q] = 1; // unused (the shader takes the baked normal) but must be finite
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(idx); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true;
    this.group.add(mesh); tile.mesh = mesh;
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
    const tmp = new Uint16Array(R * R), was = this.depthAt, di = was ? Math.round((ox - was.x) / tx) : R, dj = was ? Math.round((oz - was.z) / tx) : R;
    const D = this.depthDirty || []; this.depthDirty = []; // (the tiles built or dropped since the last map: their ground may have changed)
    const keep = (i, j) => { if (i + di < 0 || i + di >= R || j + dj < 0 || j + dj >= R) return false; const x = ox + (i + 0.5) * tx, z = oz + (j + 0.5) * tx; for (const b of D) if (x >= b[0] && x < b[2] && z >= b[1] && z < b[3]) return false; return true; }; // (texel i, j of the new map was texel i + di, j + dj of the old)
    // relative to the water level, like the core's height maps: half floats are fine-grained near zero, i.e. at the shore
    // (sampleCoarse: the same as sampleGrid outside the core, the only place the water shader reads this, and inside it
    // the coarse grid, for the texels at the core's edge to blend with, without the fine bake, roads or layout to look up)
    for (let j = 0; j < R; j++) { for (let i = 0; i < R; i++) tmp[j * R + i] = keep(i, j) ? this.depthData[(j + dj) * R + i + di] : THREE.DataUtils.toHalfFloat(W.sampleCoarse(ox + (i + 0.5) * tx, oz + (j + 0.5) * tx) - W.waterLevel); if (j % 4 === 3) yield; }
    this.depthData.set(tmp); this.depthAt = { x: ox, z: oz };
    this.depthTex.needsUpdate = true;
    U.outerTex.value = this.depthTex; U.outerOrigin.value.set(ox, oz); U.outerSize.value = span;
  }
  drop(t) {
    if (!t.mesh) return;
    this.group.remove(t.mesh); t.mesh.geometry.dispose();
    const U = t.mesh.material.userData.U; U.albedoTex.value.dispose(); U.normTex.value.dispose(); t.mesh.material.dispose();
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
    for (const t of this.tiles.values()) this.drop(t);
    this.white.dispose(); this.w.group.remove(this.group);
    this.far.dispose();
  }
}

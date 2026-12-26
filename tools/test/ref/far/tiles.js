// As src/tiles.js was before its running went into C++ (tools/test/farportk.js flies both): only its imports changed.
// Endless terrain: square tiles of ground made on the fly round the camera, beyond the detailed core map, and the far land past
// them (farfield.js). They are made by kern/outer.h (fieldK.js OuterK), a slice at a time within the frame's share of streaming: which
// there should be and at what detail, their heights (the place's own, so the land carries on seamlessly), their maps (baked exactly as
// the core's, drawn with its material: crossing the core's edge changes nothing in the look of the ground) and the sea floor's depths
// for the water. Here: the clock, who is told of what, and the page's record of each tile.
import * as THREE from 'three';
import { Place } from '../../../../src/place.js';
import { slice, now } from '../../../../src/stepClock.js';
import { sampleTile } from '../../../../src/ground.js';
import { grant, spent } from '../../../../src/frameBudget.js';
import { FarField } from './farfield.js';
import { placeLook } from '../../../../src/placeLook.js';
import { OuterK } from '../../../../src/fieldK.js';
import { seaOf } from '../sky/waterWas.js';

const SEA = 512; // (kern/outer.h)

export class TerrainTiles {
  constructor(world) {
    this.w = world;
    this.size = world.size / 4; // the core map is exactly 4x4 tiles: indices -2..1
    this.tiles = new Map(); // 'i,j' -> { i, j, lod, segs, n, x0, z0, st, H, land, draw: its maps, till they are drawn }
    this.group = new Place('tiles'); world.group.add(this.group);
    // texels per tile at full detail: the core's bake spacing, or a place's finer one (placeLook.js tiles.texR: the Grand
    // Canyon's walls past the core's edge, #565)
    this.texR = Math.max(Math.round(world.q.bake * world.coreK / 4), placeLook(world.loc.id).tiles?.texR || 0);
    this.treeCam = null; this.fresh = false; // (fresh: tiles built or gone that the trees haven't been told of)
    this.far = new FarField(world, this); // coarse land beyond the tiles, out to the haze
  }
  key(i, j) { return i + ',' + j; }
  inCore(i, j) { return i >= -2 && i <= 1 && j >= -2 && j <= 1; }
  // (made at the first frame: it reads the World's finished heights)
  get k() { return (this.K ||= new OuterK(this.w, this.texR, this.far.maxR)); }
  get busy() { return !!this.K && this.K.left() > 0; }

  update(cam) {
    const K = this.k; for (const [i, j] of K.look(cam.x, cam.z)) { const k = this.key(i, j), t = this.tiles.get(k); this.tiles.delete(k); this.fresh = true; if (t) this.tileNote(t, false); }
    // work is time-sliced (a few ms per frame) so streaming never causes a hitch, even on a tablet (stepClock.js:
    // under the test stepper, 48 slices a step instead)
    const busy = K.left() > 0, more = slice(busy ? grant('tiles', 4) : 4, 48); // (the frame's share of streaming, frameBudget.js)
    while (more()) { const r = K.slice(cam.x, cam.z); if (!r) break; if (r === 2) this.built(K.tile()); else if (r === 3) this.seaFloor(); }
    if (busy) spent('tiles');
    if (this.fresh && K.left() < 2) { this.fresh = false; this.treeCam = null; }
    this.far.update(cam, K.left() ? 1.5 : 3);
    // vegetation lives in Flora; tell it when the tiles under it change
    if (!this.treeCam || this.treeCam.distanceToSquared(cam) > 40 * 40) { this.treeCam = cam.clone(); this.w.flora?.tilesChanged?.(this.tiles); }
  }
  built(t) {
    const T = this.size, m = t.maps, h = T / (t.segs * 2) / 2; t.maps = null; t.x0 = t.i * T; t.z0 = t.j * T; t.st = T / t.segs;
    t.draw = m && { ...m, orig: [t.x0 - h, t.z0 - h], span: T + h * 2 }; this.tiles.set(this.key(t.i, t.j), t); this.fresh = true; this.tileNote(t, true);
    if (t.draw) { t.draw.alb = m.alb.slice(); t.draw.nor = m.nor.slice(); } /* (nothing draws yet: a copy of its own till something does) */
  }
  // Ground under (x0,z0)-(x1,z1) was built from data that has since got better (a real place's streamed tiles arrived,
  // geostream.js): the tiles there are made again, nearest first, each swapped in when ready like any other (no hitch), and
  // the far land's cells there.
  invalidate(x0, z0, x1, z1) { this.K?.better(x0, z0, x1, z1, now()); }
  // Sea-floor heights around the camera for the water shader (shallows and surf beyond the core map)
  seaFloor() {
    const U = this.w.waterU; if (!U) return; if (!this.depthData) { this.depthData = new Uint16Array(SEA * SEA); this.depthTex = new THREE.DataTexture(this.depthData, SEA, SEA, THREE.RedFormat, THREE.HalfFloatType); this.depthTex.magFilter = this.depthTex.minFilter = THREE.LinearFilter; }
    const [x, z, span] = seaOf(this.K, this.depthData); this.depthTex.needsUpdate = true; U.outerTex.value = this.depthTex; U.outerOrigin.value.set(x, z); U.outerSize.value = span;
  }
  // height at (x,z) from a built tile (matches its triangles), else straight from the height function
  sample(x, z) {
    const T = this.size, t = this.tiles.get(this.key(Math.floor(x / T), Math.floor(z / T)));
    return t ? sampleTile(t, x, z) : this.w.height(x, z); // (ground.js: a worker's too)
  }
  // fn(t, on): each tile as it's built (on) or dropped, in order (pool.js: the stream workers' copies of their heights)
  onTile(fn) { (this.tileSubs ||= []).push(fn); }
  tileNote(t, on) { if (this.tileSubs) for (const f of this.tileSubs) f(t, on); }
  dispose() { this.w.group.remove(this.group); this.far.dispose(); this.K?.free(); this.K = null; }
}

// A place's rivers and streams (#566) and its big waterfalls: worked out by kern/placeWaters.h over the World's ground, once, as it is built;
// drawn by kern/waters.h (src/gfx/layers/falls.js) with gfx/materials/stream_low.mat and fall_low.mat, the water all arithmetic, no textures.
//  - streams: the OSM waterways (osm.json streams, bake.py bake_streams) as ribbons of milky glacier water laid on the ground, so the Weisse
//    Lütschine and the valley's streams read from the air as bright turquoise lines, not lost in the photo's 10 m pixels. Each is at least ~2 pixels
//    wide at any distance (the vertex shader widens it) and drawn a little toward the camera, so the 20 m ground's triangles don't cut it
//  - falls (placeLook.js falls) as animated ribbons, one strip each, with a soft mist at the foot (camera-facing puffs)
// Level knob (#584): STREAMS.level 2 rivers and streams, 1 rivers only, 0 none (rivers first in the index). gpu_bench owner: world.streams.
import * as THREE from 'three';
import { Place } from './place.js';
import { placeLook } from './placeLook.js';

export const STREAMS = { level: 2 };
const F0 = new Float32Array(0), NONE = { pos: F0, lists: [F0, F0], index: new Uint32Array(0), nums: new Float64Array(0) }; // (falls no cliff was found for)

export class Streams {
  constructor(w, r, look) {
    this.pos = r.pos; [this.st, this.dir] = r.lists; this.index = r.index; this.nRiver = r.first; this.nAll = r.index.length;
    // the water's colour (sRGB as a photo of it shows it in sun: the Lütschine's milky grey-turquoise), the gravel banks'
    this.water = new THREE.Color(look.water ?? 0x5aa7a8); this.bank = new THREE.Color(look.bank ?? 0xa9a79e); this.group = new Place('streams'); w.group.add(this.group);
  }
  // how much of it is drawn (corners)
  get drawn() { return STREAMS.level >= 2 ? this.nAll : STREAMS.level >= 1 ? this.nRiver : 0; }
  dispose() { this.group.removeFromParent(); }
}
export class Waterfalls {
  constructor(w, r, list) {
    this.pos = r.pos; [this.along, this.puffs] = r.lists; this.index = r.index; this.falls = []; // (falls: those a cliff was found for)
    for (let q = 0; q < r.nums.length; q += 10) { const [k, tx, ty, tz, bx, by, bz, dx, dz, drop] = r.nums.subarray(q, q + 10); this.falls.push({ name: list[k].name, top: [tx, ty, tz], foot: [bx, by, bz], dir: [dx, dz], w: list[k].w || 6, drop }); }
    this.group = new Place('waterfalls'); w.group.add(this.group);
  }
  dispose() { this.group.removeFromParent(); }
}
// { falls, streams }: a World's, null where its place has none
export function makeWaterways(w) {
  const look = placeLook(w.loc.id), f = w.building.drape('falls'), s = w.building.drape('streams'); return { falls: look.falls?.length ? new Waterfalls(w, f || NONE, look.falls) : null, streams: s ? new Streams(w, s, look.streams) : null };
}

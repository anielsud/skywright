// A place's rivers and streams (#566) and its big waterfalls: worked out by kern/spill.h over the World's ground, once, as it is built;
// drawn by kern/waters.h (src/gfx/layers/falls.js) with gfx/materials/stream_low.mat and fall_low.mat, the water all arithmetic, no textures.
//  - streams: the OSM waterways (osm.json streams, bake.py bake_streams) as ribbons of milky glacier water laid on the ground, so the Weisse
//    Lütschine and the valley's streams read from the air as bright turquoise lines, not lost in the photo's 10 m pixels. Each is at least ~2 pixels
//    wide at any distance (the vertex shader widens it) and drawn a little toward the camera, so the 20 m ground's triangles don't cut it
//  - falls (placeLook.js falls) as animated ribbons, one strip each, with a soft mist at the foot (camera-facing puffs)
// Level knob (#584): STREAMS.level 2 rivers and streams, 1 rivers only, 0 none (rivers first in the index). gpu_bench owner: world.streams.
import * as THREE from 'three';
import { Place } from './place.js';
import { placeLook } from './placeLook.js';
import { toLocal } from './realworld.js';
import { WorldK } from './worldK.js';
import { putIn, outOf } from './kernMod.js';

export const STREAMS = { level: 2 };

export class Streams {
  constructor(w, r, look) {
    this.pos = r.pos; this.st = r.st; this.dir = r.more; this.index = r.index; this.nRiver = r.nRiver; this.nAll = r.index.length;
    // the water's colour (sRGB as a photo of it shows it in sun: the Lütschine's milky grey-turquoise), the gravel banks'
    this.water = new THREE.Color(look.water ?? 0x5aa7a8); this.bank = new THREE.Color(look.bank ?? 0xa9a79e); this.group = new Place('streams'); w.group.add(this.group);
  }
  // how much of it is drawn (corners)
  get drawn() { return STREAMS.level >= 2 ? this.nAll : STREAMS.level >= 1 ? this.nRiver : 0; }
  dispose() { this.group.removeFromParent(); }
}
export class Waterfalls {
  constructor(w, r, list) {
    this.pos = r.pos; this.along = r.st; this.index = r.index; this.puffs = r.more; this.falls = []; // (falls: those a cliff was found for)
    for (let q = 0; q < r.at.length; q += 10) { const [k, tx, ty, tz, bx, by, bz, dx, dz, drop] = r.at.subarray(q, q + 10); this.falls.push({ name: list[k].name, top: [tx, ty, tz], foot: [bx, by, bz], dir: [dx, dz], w: list[k].w || 6, drop }); }
    this.group = new Place('waterfalls'); w.group.add(this.group);
  }
  dispose() { this.group.removeFromParent(); }
}
// { falls, streams }: a World's, null where its place has none
export function makeWaterways(w) {
  const look = placeLook(w.loc.id), list = look.streams && w.real?.osm?.streams?.length ? w.real.osm.streams : null, falls = look.falls?.length ? look.falls : null; if (!list && !falls) return { falls: null, streams: null };
  const { E } = WorldK.of(w), cl = w.layout?.clv ? w.layout.cl : null, tmp = (A) => putIn(E, A, E.aalloc), held = cl ? [putIn(E, cl.K), putIn(E, cl.D)] : [];
  const make = (kind, A, start, n) => {
    E.areset(); E.spillLift(tmp(cl ? Float64Array.of(cl.x0, cl.z0, cl.f, cl.q) : new Float64Array(4)), cl ? cl.n : 0, cl ? cl.sub : 1, held[0] || 0, held[1] || 0);
    const o = E.aalloc(44) >>> 0; E.spillMake(kind, tmp(A), start ? tmp(start) : 0, n, o); const r = new Uint32Array(E.memory.buffer, o, 11).slice(), out = (T, k) => outOf(E, T, r[k], r[k + 5]);
    return { pos: out(Float32Array, 0), st: out(Float32Array, 1), more: out(Float32Array, 2), index: out(Uint32Array, 3), at: out(Float32Array, 4), nRiver: r[10] };
  };
  let F = null, S = null;
  if (falls) F = new Waterfalls(w, make(1, Float64Array.from(falls.flatMap((f) => [...(w.real?.meta ? toLocal(w.real.meta, f.lat, f.lon) : [f.x, f.z]), f.r || 200, f.max || 1e4, f.w || 6])), null, falls.length), falls);
  if (list) { const start = new Int32Array(list.length + 1); list.forEach((r, k) => { start[k + 1] = start[k] + r.length; }); const A = new Float64Array(start[list.length]); list.forEach((r, k) => A.set(r, start[k])); S = new Streams(w, make(0, A, start, list.length), look.streams); }
  held.forEach((p) => E.hfree(p)); return { falls: F, streams: S };
}

// A mapped place's railways as they are drawn, the page's side of kern/tracks.h (the layers: gfx/layers/towns.js): a square's meshes handed over as its worker has made them
// (realBuildings.js buildRails), into the World's module.
import * as THREE from 'three';
import { Lasting } from './lastingK.js';
import { put } from './worksK.js';

// how far the steel rails (14 cm wide: under a pixel beyond this) and the ballast bed (3.6 m) are drawn
const STEEL_D = { low: 600, medium: 900, high: 1500, ultra: 1500 }, BED_D = { low: 4000, medium: 6000, high: 10000, ultra: 12000 }, KIND = { steel: 1, coarse: 2 };
const look = (hex, metal, rough) => [...new THREE.Color(hex).toArray(), metal, rough];
export class TracksK extends Lasting {
  constructor(E, tier, view) { super(); this.E = E; E.areset(); this.p = E.tracksNew(STEEL_D[tier] ?? 900, Math.min(view, BED_D[tier] ?? 6000), put(E, Float32Array.from([...look(0x4e463e, 0, 1), ...look(0x8b9097, 0.8, 0.4)]))) >>> 0; this.count = 0; }
  end() { this.E.tracksFree(this.p); }
  left() { this.E.tracksLeave(this.p, 1); }
  // g: a mesh as roadJobs.js hands it over: { key, attrs: [[name, numbers, a vertex]], index, box }
  take(g) { if (!this.live) return; const { E } = this, A = Object.fromEntries(g.attrs), I = g.index; E.areset(); E.tracksTake(this.p, KIND[g.key] || 0, put(E, Int32Array.of(A.position.length / 3, I.length, I.BYTES_PER_ELEMENT)), put(E, A.position), put(E, A.normal), put(E, I), put(E, Float64Array.from(g.box))); this.count++; }
}

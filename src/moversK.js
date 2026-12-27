// The boats, the helicopter, the plane in the circuit and a city's traffic lights: the page's side of their compiled code
// (kern/movers.h). What they look like is there too (kern/roam.h, rigs.h).
import * as THREE from 'three';
import { putIn } from './kernMod.js';
import { WorldK } from './worldK.js';

export const HELI = 0, PLANE = 1; // (kern/movers.h)
export class MoversK {
  // street: the flight's traffic in the module, which has the birds: they're put in it too (kern/abroad.h gaNew: where each starts)
  constructor(world, street) {
    this.world = world; this.at = [new THREE.Vector3(), new THREE.Vector3()]; this.land = 0; const W = WorldK.of(world), { E } = W, { loc } = world, t = world.net.towns[0], w = world.waterParks?.park; E.areset();
    const id = this.tmp(new TextEncoder().encode(loc.id + '\0'), E), at = this.tmp(Float64Array.of(loc.seed, loc.rwyH, t ? 1 : 0, t?.c.x || 0, t?.c.z || 0, w ? 1 : 0, ...(w?.box || new Float64Array(8))), E); this.put_(W, E.gaNew(street, id, at)); this.nB = E.mvBoats(this.p);
  }
  make(W, was) { this.put_(W, W.E.mvNew(was, this.world.waterLevel)); }
  put_(W, p) { const E = (this.E = (this.W = W).E); this.p = p >>> 0; this.q = [0, 2].map((k) => E.mvAt(this.p, k) >>> 0); }
  // (the World's module was made again: all of it into the new one)
  here() { const W = WorldK.of(this.world); if (W === this.W) return; const E = this.E, b = new Uint8Array(E.memory.buffer, this.p, E.mvSize()).slice(); W.E.areset(); this.make(W, putIn(W.E, b, W.E.aalloc)); }
  tmp(A, E = this.E) { return putIn(E, A, E.aalloc); }
  // where the aircraft are, as the flight's frame left them (kern/round.h Out)
  put(h, land, p) { this.at[HELI].set(...h); this.land = land; this.at[PLANE].set(...p); }
  // a frame -> the wakes' puffs: x, z and the way they go, 4 each
  step(dt, cam) {
    this.here(); const E = this.E, n = E.mvStep(this.p, dt, performance.now(), cam ? 1 : 0, cam?.x || 0, cam?.y || 0, cam?.z || 0); E.mvAt(this.p, -1); const o = this.W.o; this.at[HELI].set(o[0], o[1], o[2]); this.land = o[3]; this.at[PLANE].set(o[4], o[5], o[6]);
    return n ? new Float64Array(E.memory.buffer, this.q[0], n * 4) : null;
  }
  // where the boats are (16 numbers each), before they're drawn for the first time
  places() { this.E.mvPlace(this.p); return new Float32Array(this.E.memory.buffer, this.q[1], this.nB * 16).slice(); }
  end() { if (this.p) this.E.mvEnd(this.p); this.p = 0; }
}

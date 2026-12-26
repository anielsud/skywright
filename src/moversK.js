// The boats, the helicopter, the plane in the circuit and a city's traffic lights: the page's side of their compiled code
// (kern/movers.h). What they look like is there too (kern/roam.h, rigs.h).
import * as THREE from 'three';
import { putIn } from './kernMod.js';
import { WorldK } from './worldK.js';

export const HELI = 0, PLANE = 1, LAPS = 1024; // (kern/movers.h)
export class MoversK {
  constructor(world) { this.world = world; this.nB = 0; this.at = [new THREE.Vector3(), new THREE.Vector3()]; this.land = 0; this.make(WorldK.of(world), 0); }
  make(W, was) { const E = (this.E = (this.W = W).E); this.p = E.mvNew(was, this.world.waterLevel) >>> 0; this.q = [0, 2].map((k) => E.mvAt(this.p, k) >>> 0); }
  // (the World's module was made again: all of it into the new one)
  here() { const W = WorldK.of(this.world); if (W === this.W) return; const E = this.E, b = new Uint8Array(E.memory.buffer, this.p, E.mvSize()).slice(); W.E.areset(); this.make(W, putIn(W.E, b, W.E.aalloc)); }
  tmp(A) { return putIn(this.E, A, this.E.aalloc); }
  boat(x, z, r, a, sp, mast) { this.E.mvBoat(this.p, x, z, r, a, sp, mast ? 1 : 0); this.nB++; }
  heli(a, b) { this.E.mvHeli(this.p, a.x, a.y, a.z, b.x, b.y, b.z); }
  // the circuit: curve, a closed one: where the plane is at LAPS even steps round it, and how it's turned there (its nose along it, banked into the turns)
  circuit(curve) {
    curve.arcLengthDivisions = 2000; const d = new Float64Array(LAPS * 7), f = new THREE.Vector3(), g = new THREE.Vector3(), q = new THREE.Quaternion(), roll = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), N = new THREE.Vector3(0, 0, -1), at = (u) => curve.getPointAt(u % 1);
    for (let k = 0; k < LAPS; k++) { const u = k / LAPS, p = at(u), a = at(u + 0.004), b = at(u + 0.012); f.copy(a).sub(p).normalize(); g.copy(b).sub(a).normalize(); const turn = f.z * g.x - f.x * g.z;
      q.setFromUnitVectors(N, f).multiply(roll.setFromAxisAngle(Z, Math.max(-0.6, Math.min(0.6, turn * 25)))); d.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], k * 7); }
    this.E.areset(); this.E.mvLap(this.p, this.tmp(d), curve.getLength());
  }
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

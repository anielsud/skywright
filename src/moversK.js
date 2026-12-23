// The boats, the helicopter, the plane in the circuit and a city's traffic lights: the page's side of their compiled code
// (kern/movers.h). What they look like is made in traffic.js and signals.js; where they are and what is drawn of them is in there.
import * as THREE from 'three';
import { putIn, tableOf } from './kernMod.js';
import { WorldK, noWorld } from './worldK.js';

export const HELI = 0, PLANE = 1, LAPS = 1024, NEAR = 1, FAR = 2; // (kern/movers.h)
const _m = new THREE.Matrix4(), IDENT = new THREE.Matrix4();
const rows = (m, out, o) => { const e = m.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[o + r * 4 + c] = e[c * 4 + r]; };

export class MoversK {
  constructor(world) { this.world = world; this.nB = 0; this.at = [new THREE.Vector3(), new THREE.Vector3()]; this.land = 0; this.n = [0, 0]; this.make(WorldK.of(world), 0); }
  make(W, was) { const E = (this.E = (this.W = W).E); this.p = E.mvNew(was, this.world.waterLevel) >>> 0; this.q = Array.from({ length: 6 }, (_, k) => E.mvAt(this.p, k) >>> 0); }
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
  // a rig's pieces: L: [{ o (a mesh under root, which stands at the origin), when }], spins: [{ o, axis }]: what turns, in the order of the rig's spins
  rig(k, L, spins, dist) {
    const d = new Float64Array(L.length * 24), n = new Int32Array(L.length * 3); L.forEach(({ o, when }, i) => {
      let s = -1; for (let a = o; a && s < 0; a = a.parent) s = spins.findIndex((x) => x.o === a); const A = s < 0 ? o.matrixWorld : spins[s].o.matrixWorld;
      rows(A, d, i * 24); rows(s < 0 ? IDENT : _m.copy(A).invert().multiply(o.matrixWorld), d, i * 24 + 12); n.set([s < 0 ? -1 : spins[s].axis, Math.max(0, s), when], i * 3); });
    this.E.areset(); this.n[k] = L.length; this.E.mvRig(this.p, k, this.tmp(d), this.tmp(n), L.length, dist);
  }
  // a frame -> the wakes' puffs: x, z and the way they go, 4 each
  step(dt, cam) {
    this.here(); const E = this.E, n = E.mvStep(this.p, dt, performance.now(), cam ? 1 : 0, cam?.x || 0, cam?.y || 0, cam?.z || 0); E.mvAt(this.p, -1); const o = this.W.o; this.at[HELI].set(o[0], o[1], o[2]); this.land = o[3]; this.at[PLANE].set(o[4], o[5], o[6]);
    return n ? new Float64Array(E.memory.buffer, this.q[0], n * 4) : null;
  }
  // to draw: a rig's matrices (16 numbers a piece) and whether its far form is; the boats' table, whether it changed, the nearest's distance squared, and the sails' records
  draw(k, camera) { const p = camera.position; const far = this.E.mvDraw(this.p, k, p.x, p.y, p.z, camera.isPerspectiveCamera ? camera.fov / 60 / (camera.zoom || 1) : 1); const E = this.E, q = this.q[3 + k], n = this.n[k] * 16; return { far: far !== 0, get M() { return new Float32Array(E.memory.buffer, q, n); } }; }
  boats(p) { const E = this.E, moved = E.mvBoats(this.p, p.x, p.y, p.z) !== 0, d2 = this.W.o[0], I = (this._i = tableOf(this._i, E, this.q[2], 9)), q = this.q[1], n = this.nB * 16; return { moved, d2, I, get T() { return new Float32Array(E.memory.buffer, q, n); }, get R() { return new Float32Array(E.memory.buffer, I[0], I[1] * 16); } }; }
  end() { if (this.p) this.E.mvEnd(this.p); this.p = 0; }
}

// a city's crossroads: nodes: [{ x, z, off }]; place(k) -> { px, py, pz, heads: [{ yaw, group }] }: node k's pole, asked for the first time it's near the camera
export class LightsK {
  constructor(nodes, place) { const E = (this.E = noWorld().E); E.areset(); this.place = place; this.p = E.sgNew(putIn(E, Float64Array.from(nodes.flatMap((n) => [n.x, n.z, n.off])), E.aalloc), nodes.length) >>> 0; this.q = E.sgInfo(this.p) >>> 0; this.O = E.answer() >>> 0; }
  again(x0, z0, x1, z1) { this.E.sgAgain(this.p, x0, z0, x1, z1); }
  update(x, z, t) {
    const E = this.E, n = E.sgPick(this.p, x, z), b = E.memory.buffer; if (n > 0) for (const k of new Int32Array(b, new Float64Array(b, this.O, 1)[0], n).slice()) { const o = this.place(k); E.areset(); E.sgPole(this.p, k, o.px, o.py, o.pz, putIn(E, Float64Array.from(o.heads.flatMap((h) => [h.yaw, h.group])), E.aalloc), o.heads.length); }
    E.sgDraw(this.p, t);
  }
  // poles, arms, heads, lamps: 9 numbers each (where, how many, changed since `seen`, box)
  get info() { return (this._i = tableOf(this._i, this.E, this.q, 36)); }
  sent(k) { new Float64Array(this.E.memory.buffer, this.q + (k * 9 + 2) * 8, 1)[0] = 0; } // (they are in the core)
  records(k, I) { return new Float32Array(this.E.memory.buffer, I[k * 9], I[k * 9 + 1] * 16); }
  end() { if (this.p) this.E.sgEnd(this.p); this.p = 0; }
}

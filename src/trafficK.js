// The street traffic's and the birds' side of their compiled code (kern/traffic.h, lanes.h, driving.h and cars.h, in the session's part of the game's module: worldK.js).
// A StreetK is one flight's traffic in there, its cars rows of numbers read and written through Car's fields. The page is asked only for a stretch of an old road's points, the baked
// layout's surface, and what a car does to the walker.
import * as THREE from 'three';
import { WorldK, noWorld, ASK } from './worldK.js';
import { putIn } from './kernMod.js';
import { roadPoints } from './roadLanes.js';

const AT = {}, SIZE = {}; let NAMES = null; // (AT.car[field], AT.model[field]: its place in a row; the module's own list; NAMES: every type of car there is, cars.h)
const text = (E, p) => { const b = new Uint8Array(E.memory.buffer); let e = (p >>>= 0); while (b[e]) e++; return String.fromCharCode(...b.subarray(p, e)); };
function init() {
  if (AT.car) return; const E = noWorld().E; NAMES = text(E, E.trNames()).split(' ');
  text(E, E.tnames()).split('|').forEach((s, k) => { const L = s.trim().split(' '), t = ['car', 'model'][k]; AT[t] = Object.fromEntries(L.map((n, i) => [n, i])); SIZE[t] = L.length; }); SIZE.model += 39; /* (its wheels: Model.more) */
  for (const f of ['s', 'v', 'want', 'brake', 'roll', 'px', 'py', 'pz', 'hx', 'hz', 'at', 'jw', 'stopFor', 'stopAt', 'tow', 'r', 'g', 'b']) { const i = AT.car[f]; Object.defineProperty(Car.prototype, f, { get() { return this.K.cars[this.o + i]; }, set(v) { this.K.cars[this.o + i] = v; } }); }
  for (const f of ['vx', 'vz', 'yaw', 'w', 't', 'still']) { const i = AT.car[f]; Object.defineProperty(Loose.prototype, f, { get() { return this.c.K.cars[this.c.o + i]; }, set(v) { this.c.K.cars[this.c.o + i] = v; } }); }
}
export const typeNumber = (t) => { init(); return NAMES.indexOf(t); };
// a knocked car's own motion
class Loose { constructor(c) { this.c = c; } }
export class Car {
  constructor(K, i) { this.K = K; this.i = i; this.o = i * SIZE.car; this._loose = new Loose(this); }
  get type() { return this.K.types[this.K.cars[this.o + AT.car.type]]; }
  get loose() { return this.K.cars[this.o + AT.car.loose] ? this._loose : null; }
  get path() { const p = this.K.cars[this.o + AT.car.path]; return p >= 0 && p < 1 << 20 ? this.K.lane(p) : null; } // (the old roads'; null: knocked off it)
}
// a lane as it is in there, for who looks at one (tests): its numbers, its points when they're asked for
class Lane {
  constructor(K, k) { this.K = K; this.k = k; const d = this.d, C = K.C, f = d[9]; [, this.total, this.speed, this.cx, this.cz, this.r, this.from, this.to] = d; this.loop = !!(f & 1); this.transient = !!(f & 2); this.kind = f & 4 ? 'apron' : ''; this.node = this.to; this.then = this.transient ? d[8] : -1; this.group = d[10]; this.off = d[11]; this.i = d[12];
    if (this.i >= 0) { const c = K.L.col, i = this.i, rd = K.L.roads[c.road[i]]; this.piece = { rd, a: c.a[i], b: c.b[i] }; this.fwd = !!c.fwd[i]; this.kind = rd.kind; } }
  get d() { const { E, S } = this.K; E.areset(); return new Float64Array(E.memory.buffer, E.trLaneIs(S, this.k) >>> 0, 16).slice(); }
  row(q) { const d = this.d; return new Float64Array(this.K.E.memory.buffer, d[13] + q * d[0] * 8, d[0]).slice(); }
  get pts() { const x = this.row(0), y = this.row(1), z = this.row(2); return Array.from(x, (_, k) => new THREE.Vector3(x[k], y[k], z[k])); }
  get len() { return this.row(3); }
  get fix() { const d = this.d; return new Uint8Array(this.K.E.memory.buffer, d[14], d[0]).slice(); }
  get vi() { const d = this.d; return new Int32Array(this.K.E.memory.buffer, d[15], d[0]).slice(); } // (each point's road point, -1 for one the lanes' bake added)
}
// the one clock of the new roads' signals, cars and walkers (kern/ways.h CLOCK: whole cycles of each kind of signal)
export const clockOf = (w) => (w?.t || 0) % 4140;

export class StreetK {
  // S: the street in the module, with nf flocks of birds; L: the old roads' columns (roadLanes.js; null: none)
  constructor(world, S, { L = null, flocks = 0, off = null } = {}) {
    init(); this.world = world; this.W = world ? WorldK.of(world) : noWorld(); this.E = this.W.E; this.S = S >>> 0; this.L = L; this.C = L?.C; this.t = 0; this.drawn = false; this._b = this._ab = null; this.nf = flocks; this.nb_ = flocks * 20; this.seen = new Map();
    const { E } = this; this.at = Array.from({ length: 5 }, (_, q) => E.trAt(this.S, q) >>> 0); this.n = E.trCount(this.S, 0); this.nShapes = E.trCount(this.S, 1); this.nMove = E.trCount(this.S, 2); this.nParked = E.trCount(this.S, 3); E.areset(); const p = E.aalloc(128) >>> 0, m = E.trTypes(this.S, p); this.types = Array.from(new Int32Array(E.memory.buffer, p, m), (t) => NAMES[t]);
    this.off = world?.squares?.join((all) => this.S && this.E.trRoads(this.S, all ? 1 : 0));
  }
  // (every car as an object: the tests')
  get list() { return (this._list ||= Array.from({ length: this.n }, (_, i) => new Car(this, i))); }
  // the World's place in the module was made again (its grids or roads changed): what the traffic holds of the old one let go of, and found in the new
  moved(W) { this.E.trMoved(this.S, 0); this.W = W; this.E = W.E; this._ab = null; /* (the answers are another place's now) */ this.E.trMoved(this.S, 1); }
  f64(q, n) { return new Float64Array(this.E.memory.buffer, this.at[q], n); }
  // the cars' rows, as they are now (the view made again when the memory has grown, which drops the old one)
  get cars() { const b = this.E.memory.buffer; if (b !== this._b) { this._b = b; this._cars = new Float64Array(b, this.at[0], this.n * SIZE.car); } return this._cars; }
  get parked() { const P = this.f64(2, this.nParked * 9); return Array.from({ length: this.nParked }, (_, i) => { const [x, y, z, s, c, t, r, g, b] = P.subarray(i * 9, i * 9 + 9); return { p: { x, y, z }, s, c, type: this.types[t], r, g, b }; }); }
  // a type's measures and shapes (m: { L, W, head, tail, wheels }; g: { lod: [3, or 4: the farthest only the new roads' cars use], wheels: [] } its shapes' numbers), once its model is in
  model(type, m, g) {
    const M = new Float64Array(this.E.memory.buffer, this.at[1] + this.types.indexOf(type) * SIZE.model * 8, SIZE.model), k = AT.model; M[k.L] = m.L; M[k.W] = m.W; M.set(m.head.slice(0, 2).flat(), k.h0); M.set(m.tail.slice(0, 2).flat(), k.t0); if (!g) return;
    M[k.on] = 1; M.set(g.lod, k.lod0); M[k.lod3] = g.lod[3] ?? g.lod[2]; const w = m.wheels.slice(0, 8); M[k.nw] = w.length; w.forEach((q, j) => M.set([q[0], q[1], q[2], q[3], g.wheels[j]], k.w0 + j * 5));
  }
  shape(k, r) { this.E.trShape(this.S, k, r); }
  // all of them, by the files they are stored in (kern/motors.h; p: those, src/trafficModels.js); drawn: they are here
  motors(p) { this.E.trMotors(this.S, p); this.drawn = true; }
  // a type's: how long and wide, its lamps, its wheels (x, y, z, radius)
  measures(type) { const M = this.f64(1, this.types.length * SIZE.model).subarray(this.types.indexOf(type) * SIZE.model), k = AT.model; const three = (o, n = 2) => Array.from({ length: n }, (_, i) => [...M.subarray(o + i * 3, o + i * 3 + 3)]); return { L: M[k.L], W: M[k.W], head: three(k.h0), tail: three(k.t0), wheels: Array.from({ length: M[k.nw] }, (_, i) => [...M.subarray(k.w0 + i * 5, k.w0 + i * 5 + 4)]) }; }
  // ---- lanes (the old roads'), for who looks at them: by its number in there; the graph's lane i; one at random; the one after
  lane(k) { let L = this.seen.get(k); if (!L) this.seen.set(k, (L = new Lane(this, k))); return L; }
  laneOf(i) { return this.lane(this.call(() => this.E.trLaneOf(this.S, i))); }
  pick() { return this.lane(this.call(() => this.E.trPick(this.S))); }
  next(L) { const k = this.call(() => this.E.trNext(this.S, L.k)); return k < 0 ? null : this.lane(k); }
  pickNear(x, z, r0, r1) { const k = this.call(() => this.E.trNearest(this.S, x, z, r0, r1)); return k < 0 ? null : this.lane(k); }
  way(A, B) { this.E.areset(); const p = this.call(() => this.E.trWay(this.S, A.k, B.k)) >>> 0, r = this.answer, t = r[0], n = r[1]; return { T: t < 0 ? null : this.lane(t), poly: Array.from(new Float64Array(this.E.memory.buffer, p, n)) }; }
  carsOn(L) { this.E.areset(); const p = this.E.aalloc(this.n * 4 + 4) >>> 0, n = this.E.trCars(this.S, L.k, p); return Array.from(new Int32Array(this.E.memory.buffer, p, n), (i) => this.list[i]); }
  get near() { this.E.areset(); const p = this.E.aalloc(this.n * 4 + 4) >>> 0, n = this.E.trNear(this.S, p); return Array.from(new Int32Array(this.E.memory.buffer, p, n), (i) => this.list[i]); }
  get loose() { return this.list.filter((c) => c.loose); }
  get frame() { return this.E.trAt(this.S, 10); }
  place(car, L, s) { return this.call(() => !!this.E.trPlace(this.S, car.i, L.k, s)); }
  point(L, s, out, dir, rough) { this.E.trPoint(this.S, L.k, s, rough ? 1 : 0, this.surf()); const r = this.answer; out.set(r[0], r[1], r[2]); dir.set(r[3], r[4], r[5]); }
  get answer() { const b = this.E.memory.buffer; if (b !== this._ab) { this._ab = b; this._a = new Float64Array(b, this.E.answer() >>> 0, 8); } return this._a; }
  surf() { const y = this.world?.layout; return y?.on && y.place ? 1 : 0; }
  // the baked heights of the lanes (assets/real/<id>/lanes.bin.gz as it is, unpacked) -> 1: in use; 0: none of these lanes'; -1: baked against another network or layout
  baked(u8, net, lay) { const { E } = this, H = noWorld().E, str = (s) => putIn(E, new TextEncoder().encode(s + '\0'), E.aalloc), p = putIn(H, u8); E.areset(); return this.call(() => E.trBaked(this.S, p, u8.length, str(net), str(lay))); }
  // a piece of the baked layout came in (a box): lanes, parked cars and signals (G) on it
  laid(b, G) { this.call(() => this.E.trLaid(this.S, G, b.x0, b.z0, b.x1, b.z1)); }
  // after a frame's driving: the signals (G) shown -> whether the lanes' baked heights are wanted now
  after(cam, G, t, decided) { return this.call(() => !!this.E.trAfter(this.S, G, cam ? cam.x : NaN, cam?.z || 0, t, clockOf(this.world), decided ? 1 : 0)); }
  // what the module asks while f runs (kern/traffic.h Q_*)
  call(f) { const was = ASK.street; ASK.street = this; try { return f(); } finally { ASK.street = was; } }
  asked(what, a, b, c, d) {
    switch (what) {
      case 0: return roadPoints(this.E, this.C, a, b, c, d);
      case 1: return this.world.layout.placeY(a, b);
      case 2: return this.world.layout.on ? this.world.layout.kindAt(a, b) : -1;
      case 3: { const w = this.meet; return w.walker.K.knock({ v: new THREE.Vector3(a, 0, b).clampLength(0, 14), y: c, hop: 1 + Math.min(2.5, d * 0.12) }) ? 1 : 0; }
      case 4: this.meet.walker.K.push(a, b); return 0;
    } return 0;
  }
  // -> whether the driving was decided this frame (SIM times a second), or the cars only rolled on
  ready() { if (this.world) { const W = WorldK.of(this.world); if (W !== this.W) this.moved(W); } } // (in the place the World has now)
  step(dt, cam, night) { this.ready(); this.t += dt; return this.call(() => !!this.E.trStep(this.S, dt, (cam ? 1 : 0) | (this.surf() ? 2 : 0) | (night ? 4 : 0) | (this.world?.squares && !this.world.squares.ready() ? 8 : 0), cam?.x || 0, cam?.y || 0, cam?.z || 0, clockOf(this.world))); }
  parkedAgain() { this.E.trParked(this.S); }
  loosen(c) { if (!c.loose) this.E.trLoosen(this.S, c.i); return c.loose; }
  // a frame of the traffic meeting you, outside a flight's (kern/play.h meet, kern/afoot.h: this.meet, { walker }, is who a car asks after): ac's block goes in (flightK.js meet) -> [the hardest shove's speed, whether the walker was knocked over]
  contacts(meet, vehicle) {
    this.meet = meet; const w = meet.walker; let p = 0; this.E.areset(); if (w) { w.put(); const at = w.down ? w.down.pelvis : w.x; p = putIn(this.E, Float64Array.of(w.x.x, w.x.y, w.x.z, at.x, at.z, w.down ? 0 : 1), this.E.aalloc); }
    try { this.call(() => vehicle(this.W, (d, n, id) => this.E.trMeet(this.S, d, n, id, p))); } finally { this.meet = null; } const r = this.answer.slice(); w?.look(); return [r[0], r[1] !== 0];
  }
  // ---- birds
  flock(k, f, birds) { const n = birds.length, i0 = (this.nb ||= 0); this.f64(4, this.nf * 8).set([f.x, f.y, f.z, f.heading, f.t, f.gull ? 1 : 0, i0, i0 + n], k * 8); const B = this.f64(3, this.nb_ * 8); birds.forEach((b, i) => B.set([b.x, b.y, b.z, 0, 0, 0, b.phase, 1], (i0 + i) * 8)); this.nb += n; }
  fly(dt, cam) { this.E.trBirds(this.S, dt, cam ? 1 : 0, cam?.x || 0, cam?.y || 0, cam?.z || 0); }
  flockAt(k, out) { const f = this.f64(4, this.nf * 8), o = k * 8; return out.set(f[o], f[o + 1], f[o + 2]); }
  // how many of a flock are left, and where one of them is
  left(k, out) { const f = this.f64(4, this.nf * 8), B = this.f64(3, this.nb_ * 8); let n = 0; for (let i = f[k * 8 + 6]; i < f[k * 8 + 7]; i++) if (B[i * 8 + 7]) { if (!n++) out.set(B[i * 8], B[i * 8 + 1], B[i * 8 + 2]); } return n; }
  strike(p, r) { this.E.areset(); const to = this.E.aalloc(this.nb_ * 24 + 8) >>> 0, n = this.E.trStrike(this.S, p.x, p.y, p.z, r, to), d = new Float64Array(this.E.memory.buffer, to, n * 3); return Array.from({ length: n }, (_, i) => new THREE.Vector3(d[i * 3], d[i * 3 + 1], d[i * 3 + 2])); }
  // the new roads' cars: [{ i, a, c, line, s, v, x, y, z, thin, yaw, half }] (tests)
  driven() { this.E.areset(); const p = this.E.aalloc((this.n + 1) * 96) >>> 0, n = this.E.trWhere(this.S, p), d = new Float64Array(this.E.memory.buffer, p, n * 12); return Array.from({ length: n }, (_, k) => { const [i, a, c, line, s, v, x, y, z, thin, yaw, half] = d.subarray(k * 12, k * 12 + 12); return { i, a, c, line, s, v, x, y, z, thin, yaw, half }; }); }
  end() { if (!this.S) return; this.off?.(); this.E.trEnd(this.S); this.S = 0; this.seen.clear(); }
}

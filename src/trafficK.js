// The street traffic's and the birds' side of their compiled code (kern/traffic.h, in the World's own module: worldK.js).
// A StreetK is one flight's traffic in there: its cars are rows of numbers the game reads and writes through Car's fields;
// a lane goes in when a car first drives it (laneGraph.js makes them, and says where a road's end leads).
import * as THREE from 'three';
import { WorldK, noWorld, ASK } from './worldK.js';

const AT = {}, SIZE = {}; // (AT.car[field], AT.model[field]: its place in a row; the module's own list)
function init() {
  if (AT.car) return; const E = noWorld().E, b = new Uint8Array(E.memory.buffer), p = E.tnames() >>> 0; let e = p; while (b[e]) e++;
  String.fromCharCode(...b.subarray(p, e)).split('|').forEach((s, k) => { const L = s.trim().split(' '), t = ['car', 'model'][k]; AT[t] = Object.fromEntries(L.map((n, i) => [n, i])); SIZE[t] = L.length; }); SIZE.model += 39; /* (its wheels: Model.more) */
  for (const f of ['s', 'v', 'want', 'brake', 'roll', 'px', 'py', 'pz', 'hx', 'hz', 'at', 'jw', 'stopFor', 'stopAt']) { const i = AT.car[f]; Object.defineProperty(Car.prototype, f, { get() { return this.K.cars[this.o + i]; }, set(v) { this.K.cars[this.o + i] = v; } }); }
  for (const [js, f] of [['vx', 'vx'], ['vz', 'vz'], ['yaw', 'yaw'], ['w', 'w'], ['t', 't'], ['still', 'still']]) { const i = AT.car[f]; Object.defineProperty(Loose.prototype, js, { get() { return this.c.K.cars[this.c.o + i]; }, set(v) { this.c.K.cars[this.c.o + i] = v; } }); }
}
// a knocked car's own motion
class Loose { constructor(c) { this.c = c; } }
export class Car {
  constructor(K, i, type, color) { this.K = K; this.i = i; this.o = i * SIZE.car; this.type = type; this.color = color; this._loose = new Loose(this); }
  get loose() { return this.K.cars[this.o + AT.car.loose] ? this._loose : null; }
  get path() { return this.K.lanes[this.K.cars[this.o + AT.car.path]] || null; } // (null: knocked off it)
  get tow() { return this.K.cars[this.o + AT.car.tow]; }
}
const COL = new THREE.Color();
// the one clock of the new roads' signals, cars and walkers (kern/ways.h CLOCK: whole cycles of each kind of signal)
export const clockOf = (w) => (w?.t || 0) % 4140;

export class StreetK {
  // o: { movers: [{ type, color }], carts, types: [name], shapes, parked: [{ p, yaw, type, color }], cap, birds, flocks, city, graph, back, drawDist, lod, rand }
  constructor(world, o) { init(); this.world = world; /* o.pool: { first, n, reach, per, only: { type: the smallest kind of street it drives on }, lod: [how far off (m) they go to lod1, lod2, lod3, and lose their contact shadow] }: the cars of the new roads */ this.o = o; this.graph = o.graph; this.lanes = []; this.models = new Map(); this.radii = []; this.t = 0; this.make(world ? WorldK.of(world) : noWorld()); }
  make(W) {
    const { o } = this, E = (this.E = (this.W = W).E); this._b = this._ab = null; this.types = o.types; this.typeOf = new Map(o.types.map((t, i) => [t, i])); this.nShapes = o.shapes + 1; /* (+ the contact shadow) */
    E.areset(); const n = Int32Array.of(o.movers.length + o.carts, o.movers.length, o.types.length, this.nShapes, o.parked.length, o.cap, o.birds, o.flocks, o.city ? 1 : 0, o.graph?.n ? 1 : 0), d = Float64Array.of(o.back, o.drawDist, o.lod[0], o.lod[1]);
    this.S = E.trNew(this.put(n), this.put(d)) >>> 0; this.at = Array.from({ length: 5 }, (_, q) => E.trAt(this.S, q) >>> 0); this.n = n; const C = this.cars;
    this.list ||= [...o.movers, ...Array.from({ length: o.carts }, () => ({ type: 'cart', color: 0xffffff }))].map((c, i) => {
      const r = new Car(this, i, c.type, c.color), k = AT.car, at = r.o; COL.set(c.color); C[at + k.type] = this.typeOf.get(c.type); C[at + k.r] = COL.r; C[at + k.g] = COL.g; C[at + k.b] = COL.b; C[at + k.path] = C[at + k.from] = C[at + k.home] = C[at + k.segP] = -1; C[at + k.next] = -2; C[at + k.hz] = -1; C[at + k.stopFor] = Infinity; C[at + k.stopAt] = -9; return r; });
    const P = this.f64(2, o.parked.length * 9); o.parked.forEach((c, i) => { COL.set(c.color); P.set([c.p.x, c.p.y, c.p.z, Math.sin(c.yaw), Math.cos(c.yaw), this.typeOf.get(c.type), COL.r, COL.g, COL.b], i * 9); });
    const Q = o.pool; if (Q?.n) { E.trWays(this.S, Q.first, Q.n, Q.reach, Q.per); if (Q.lod) E.trLods(this.S, ...Q.lod); for (let i = Q.first; i < Q.first + Q.n; i++) C[i * SIZE.car + AT.car.nx1] = C[i * SIZE.car + AT.car.nx2] = -2; this.off ??= this.world?.squares?.join((all) => this.S && this.E.trRoads(this.S, all ? 1 : 0)); }
    this.v = { o: new THREE.Vector3() }; this.wb = E.wb() >>> 0;
  }
  // the World's module was made again (its grids or roads changed): all of this into the new one, the cars where they were
  moved(W) {
    if (this.o.pool?.n) this.E.trPack(this.S); const { cars, lanes, n } = this, B = this.f64(3, n[6] * 8).slice(), F = this.f64(4, n[7] * 8).slice(), P = this.f64(2, n[4] * 9).slice(); this.make(W); this.cars.set(cars); this.f64(3, B.length).set(B); this.f64(4, F.length).set(F); this.f64(2, P.length).set(P);
    this.lanes = []; for (const L of lanes) { L.k = undefined; this.lane(L); } for (const [t, a] of this.models) this.model(t, ...a); this.radii.forEach((r, k) => this.shape(k, r)); this.E.trAdopt(this.S, this.t);
  }
  put(A) { const p = this.E.aalloc(A.byteLength) >>> 0; new A.constructor(this.E.memory.buffer, p, A.length).set(A); return p; }
  f64(q, n) { return new Float64Array(this.E.memory.buffer, this.at[q], n); }
  // the cars' rows, as they are now (the view made again when the memory has grown, which drops the old one)
  get cars() { const b = this.E.memory.buffer; if (b !== this._b) { this._b = b; this._cars = new Float64Array(b, this.at[0], this.n[0] * SIZE.car); } return this._cars; }
  // a type's measures and shapes (m: { L, W, head, tail, wheels }; g: { lod: [3, or 4: the farthest only the new roads' cars use], wheels: [] } its shapes' numbers, null: nothing to draw yet)
  model(type, m, tall, g = null) {
    this.models.set(type, [m, tall, g]);    const M = new Float64Array(this.E.memory.buffer, this.at[1] + this.typeOf.get(type) * SIZE.model * 8, SIZE.model), k = AT.model; M[k.L] = m.L; M[k.W] = m.W; M[k.tall] = tall; M[k.on] = g ? 1 : 0; M[k.only] = this.o.pool?.only[type] ?? 15; M.set(m.head.slice(0, 2).flat(), k.h0); M.set(m.tail.slice(0, 2).flat(), k.t0);
    if (g) { M.set(g.lod, k.lod0); M[k.lod3] = g.lod[3] ?? g.lod[2]; const w = m.wheels.slice(0, 8); M[k.nw] = w.length; w.forEach((q, j) => M.set([q[0], q[1], q[2], q[3], g.wheels[j]], k.w0 + j * 5)); }
  }
  shape(k, r) { this.radii[k] = r; this.E.trShape(this.S, k, r); }
  // ---- lanes: -> its number in there
  lane(L) {
    if (L.k !== undefined && this.lanes[L.k] === L) return L.k; const E = this.E, G = this.graph, deg = (k) => (G.deg.get(k) >= 3 ? 1 : 0), sig = L.transient || L.loop ? null : this.o.light?.(L); if (L.cx === undefined) circle(L);
    E.areset(); const p = this.put(this.points(L)), d = this.put(Float64Array.of(L.total, L.speed || 0, L.cx, L.cz, L.r, sig?.off ?? 0)), road = !L.loop && L.kind !== 'rail';
    const n = this.put(Int32Array.of(L.pts.length, (L.loop ? 1 : 0) | (L.transient ? 2 : 0) | (L.kind === 'apron' ? 4 : 0) | (L.kind === 'rail' ? 8 : 0) | (road && deg(L.transient ? L.node : L.to) ? 16 : 0) | (road && !L.transient && deg(L.from) ? 32 : 0), sig ? sig.group : -1, L.transient ? -1 : L.from ?? -1, (L.transient ? L.node : L.to) ?? -1, L.transient ? L.then.k ?? -1 : -1));
    const k = E.trLane(this.S, p, d, n); this.lanes[k] = L; L.k = k; return k;
  }
  points(L) { const F = L.fix || L.bridge, a = new Float64Array(L.pts.length * 5); L.pts.forEach((q, i) => { const o = i * 5; a[o] = q.x; a[o + 1] = q.y; a[o + 2] = q.z; a[o + 3] = L.len[i]; a[o + 4] = F?.[i] ? 1 : 0; }); return a; }
  // the lanes' heights again (the layout's surface came in, or the baked lanes): those in box b, or all of them. One made again
  // with more points than it had goes in anew, its cars put on that one
  again(b) { for (const L of this.lanes) { if (!L.pts || L.loop || (b && (Math.max(b.x0 - L.cx, 0, L.cx - b.x1) ** 2 + Math.max(b.z0 - L.cz, 0, L.cz - b.z1) ** 2 > L.r * L.r))) continue; this.E.areset(); this.E.trLaneY(this.S, L.k, this.put(this.points(L)), L.pts.length, L.total); } }
  carsOn(L) { if (L.k === undefined || this.lanes[L.k] !== L) return []; this.E.areset(); const p = this.E.aalloc(this.n[0] * 4 + 4) >>> 0, n = this.E.trCars(this.S, L.k, p); return Array.from(new Int32Array(this.E.memory.buffer, p, n), (i) => this.list[i]); }
  get near() { this.E.areset(); const p = this.E.aalloc(this.n[0] * 4 + 4) >>> 0, n = this.E.trNear(this.S, p); return Array.from(new Int32Array(this.E.memory.buffer, p, n), (i) => this.list[i]); }
  get loose() { return this.list.filter((c) => c.loose); }
  get frame() { return this.E.trAt(this.S, 10); }
  start(car, L) { this.E.trJoin(this.S, this.lane(L), car.i); }
  place(car, L, s = this.o.rand() * L.total) { return this.call(() => !!this.E.trPlace(this.S, car.i, this.lane(L), s)); }
  point(L, s, out, dir, rough) { const k = this.lane(L); this.E.trPoint(this.S, k, s, rough ? 1 : 0, this.surf()); const r = this.answer; out.set(r[0], r[1], r[2]); dir.set(r[3], r[4], r[5]); }
  get answer() { const b = this.E.memory.buffer; if (b !== this._ab) { this._ab = b; this._a = new Float64Array(b, this.E.answer() >>> 0, 8); } return this._a; }
  surf() { const y = this.world?.layout; return y?.on && y.place ? 1 : 0; }
  // what the module asks while f runs (kern/traffic.h Q_*)
  call(f) { const was = ASK.street; ASK.street = this; try { return f(); } finally { ASK.street = was; } }
  asked(what, a, b, c, d) {
    const G = this.graph; switch (what) {
      case 0: return this.lane(G.ensure(G.pick()));
      case 1: { const N = G.pickNear(a, b, c, d); return N ? this.lane(G.ensure(N)) : -1; }
      case 2: { const N = G.next(this.lanes[a]); return N ? this.lane(G.ensure(N)) : -1; }
      case 3: { const M = G.move(this.lanes[a], this.lanes[b]), t = M.T ? this.lane(M.T) : -1; this.E.areset(); this.E.trMove(this.S, a, b, t, this.put(Float64Array.from(M.poly)), M.poly.length); return t; }
      case 4: return this.o.rand();
      case 5: { const W = this.world; if (!W?.wallBoxes) return 0; const B = (this.walls = W.wallBoxes(a, b, c, this.walls || [])), n = Math.min(64, B.length), d2 = new Float64Array(this.E.memory.buffer, this.wb, n * 8); for (let i = 0; i < n; i++) { const w = B[i]; d2.set([w.x, w.z, w.ux, w.uz, w.hl, w.hw, w.y0, w.y1], i * 8); } return n; }
      case 6: { const e = this.walls[a].e; return e && this.world.destruct?.passes(e, this.v.o.set(b, c, d)) ? 1 : 0; }
      case 7: { const w = this.meet; return w.walker.knock({ v: new THREE.Vector3(a, 0, b).clampLength(0, 14), y: c, hop: 1 + Math.min(2.5, d * 0.12) }, w.env, this.world) ? 1 : 0; }
      case 8: { const w = this.meet.walker, p = this.v.o.set(a, 0, b); w.x.add(p); w.slideOff(p); return 0; }
    } return 0;
  }
  // -> whether the driving was decided this frame (SIM times a second), or the cars only rolled on
  step(dt, cam, night) { if (this.world) { const W = WorldK.of(this.world); if (W !== this.W) this.moved(W); } this.t += dt; return this.call(() => !!this.E.trStep(this.S, dt, (cam ? 1 : 0) | (this.surf() ? 2 : 0) | (night ? 4 : 0) | (this.world?.squares && !this.world.squares.ready() ? 8 : 0), cam?.x || 0, cam?.y || 0, cam?.z || 0, clockOf(this.world))); }
  tows(car, first, n) { const k = AT.car; this.cars[car.o + k.cart0] = first; this.cars[car.o + k.tow] = n; } // (the carts behind it: their rows from first on)
  parkedAgain() { this.E.trParked(this.S); }
  parkedAt(i, y) { this.f64(2, this.n[4] * 9)[i * 9 + 1] = y; this.E.trParked(this.S); }
  loosen(c) { if (!c.loose) this.E.trLoosen(this.S, c.i); return c.loose; }
  // a frame of the traffic meeting you: ac's block goes in (flightK.js meet) -> [the hardest shove's speed, whether the walker was knocked over]
  contacts(meet, vehicle) {
    this.meet = meet; const w = meet.walker; let p = 0; this.E.areset(); if (w) { const at = w.down ? w.down.pelvis : w.x; p = this.put(Float64Array.of(w.x.x, w.x.y, w.x.z, at.x, at.z, w.down ? 0 : 1)); }
    try { this.call(() => vehicle(this.W, (d, n, id) => this.E.trMeet(this.S, d, n, id, p))); } finally { this.meet = null; } const r = this.answer; return [r[0], r[1] !== 0];
  }
  // ---- birds
  flock(k, f, birds) { const n = birds.length, i0 = (this.nb ||= 0); this.f64(4, this.n[7] * 8).set([f.x, f.y, f.z, f.heading, f.t, f.gull ? 1 : 0, i0, i0 + n], k * 8); const B = this.f64(3, this.n[6] * 8); birds.forEach((b, i) => B.set([b.x, b.y, b.z, 0, 0, 0, b.phase, 1], (i0 + i) * 8)); this.nb += n; }
  fly(dt, cam) { this.E.trBirds(this.S, dt, cam ? 1 : 0, cam?.x || 0, cam?.y || 0, cam?.z || 0); }
  flockAt(k, out) { const f = this.f64(4, this.n[7] * 8), o = k * 8; return out.set(f[o], f[o + 1], f[o + 2]); }
  // how many of a flock are left, and where one of them is
  left(k, out) { const f = this.f64(4, this.n[7] * 8), B = this.f64(3, this.n[6] * 8); let n = 0; for (let i = f[k * 8 + 6]; i < f[k * 8 + 7]; i++) if (B[i * 8 + 7]) { if (!n++) out.set(B[i * 8], B[i * 8 + 1], B[i * 8 + 2]); } return n; }
  strike(p, r) { this.E.areset(); const to = this.E.aalloc(this.n[6] * 24 + 8) >>> 0, n = this.E.trStrike(this.S, p.x, p.y, p.z, r, to), d = new Float64Array(this.E.memory.buffer, to, n * 3); return Array.from({ length: n }, (_, i) => new THREE.Vector3(d[i * 3], d[i * 3 + 1], d[i * 3 + 2])); }
  // the new roads' cars: [{ i, a, c, line, s, v, x, y, z, thin, yaw, half }] (tests)
  driven() { this.E.areset(); const p = this.E.aalloc(((this.o.pool?.n || 0) + 1) * 96) >>> 0, n = this.E.trWhere(this.S, p), d = new Float64Array(this.E.memory.buffer, p, n * 12); return Array.from({ length: n }, (_, k) => { const [i, a, c, line, s, v, x, y, z, thin, yaw, half] = d.subarray(k * 12, k * 12 + 12); return { i, a, c, line, s, v, x, y, z, thin, yaw, half }; }); }
  end() { if (!this.S) return; this.off?.(); this.E.trEnd(this.S); this.S = 0; this.lanes = []; }
}
// a path's middle and reach (laneGraph.js gives its lanes theirs)
function circle(L) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const q of L.pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); } L.cx = (x0 + x1) / 2; L.cz = (z0 + z1) / 2; L.r = Math.hypot(x1 - x0, z1 - z0) / 2 + 10; }

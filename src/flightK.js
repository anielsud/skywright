// The vehicles' side of their physics in compiled code (kern/flight.h, in the World's own module: worldK.js). A vehicle's
// numbers are one block (its head, then its parts, lifting strips, wheels, engines, hull columns and hull points) that the
// objects the game knows (ac, ac.parts[k], a wheel, an engine) read and write through the fields below: what the game sees
// and what the physics steps are the same numbers, in one place: the modules' shared memory, where the block stays as long as
// anything holds it (Block). Any World's module, or none's (noWorld), steps it where it lies; only one with a memory of its own
// (Node's) has it copied in and back. x, v, w, wW, com and q stay three.js objects, copied both ways.
import * as THREE from 'three';
import { WorldK, noWorld, ASK, SURF } from './worldK.js';
import { madeOf } from './bench.js';

const T = ['head', 'part', 'surf', 'wheel', 'engine', 'col', 'wall'], AT = {}, SIZE = {}; // (AT[table][field]: its place in a row; kern/flight.h's own list)
export const ENGINES = { prop: 0, jet: 1, rocket: 2, drive: 3, rotor: 4, tailrotor: 5, marine: 6 };
export const EV = ['touch', 'spray', 'skid', 'dust', 'scrape', 'impact', 'landing', 'wall', 'collapse', 'ignition', 'burnout', 'flameout', 'strain', 'overg', 'deform', 'scorch', 'detach', 'wreck', 'upright', 'afloat', 'rocketsteer', 'planesteer', // (V_*)
  'boost', 'bigair', 'loop', 'loopgo', 'overtop', 'jumped', 'chute', 'stopped', 'mega', 'splashdown', 'pushed', 'hoop', 'falls', 'slalom', // (kern/play.h Q_*)
  'sound', 'engineoff', 'struck', 'bird', 'height', 'reentry', 'bump', 'pens']; // (kern/parks.h P_*)
export const WHY = ['impact', 'gear', 'overload', 'wreck'], CAUSE = ['', 'hard_landing', 'scrape', 'hit', 'overload', 'wall', 'building', 'tree', 'bird']; // (Y_*, C_*)
const EVN = 40;

// ---- the fields: name: what the block calls it; '?': true or false there
class Row { constructor(t, b, k) { init(); this._b = b || { f: new Float64Array(SIZE[t]) }; this._o = b ? SIZE.head + START(b, t) + k * SIZE[t] : 0; } get _f() { return this._b.f; } }
// the block itself: n: its counts, p: where it is (they, then the numbers), f: its numbers as the memory is now (it can grow at any call)
const freed = typeof FinalizationRegistry === 'undefined' ? null : new FinalizationRegistry(({ E, p }) => E.hfree(p));
class Block {
  constructor(n, f) { const E = (this.E = noWorld().E); this.n = n; this.len = f.length; this.p = E.halloc(40 + f.byteLength) >>> 0; this.busy = 0; new Int32Array(E.memory.buffer, this.p, 6).set(n); this.f.set(f); freed?.register(this, { E, p: this.p }); }
  get f() { const b = this.E.memory.buffer; if (b !== this.b) { this.b = b; this.v = new Float64Array(b, this.p + 32, this.len); } return this.v; }
}
const START = (b, t) => { const n = b.n; let at = 0; for (const [i, k] of ['part', 'surf', 'wheel', 'engine', 'col', 'hull'].entries()) { if (k === t) return at; at += n[i] * SIZE[k]; } return at; };
export class Part extends Row { constructor(b, k) { super('part', b, k); }
  // its hull's points, the vehicle's own space
  get hull() { return (this._h ||= Array.from({ length: get(this, 'part', 'h1') - get(this, 'part', 'h0') }, (_, i) => new THREE.Vector3().fromArray(this._f, SIZE.head + START(this._b, 'hull') + (get(this, 'part', 'h0') + i) * 3))); }
  get rot() { return (this._r ||= new THREE.Matrix4().setFromMatrix3(new THREE.Matrix3().set(...this._f.subarray(this._o + AT.part.R0, this._o + AT.part.R0 + 9)))); }
}
export class Surf extends Row { constructor(b, k, s) { super('surf', b, k); this.mix = new Mix(this); this.role = s.role; this.chord = s.chord; this.part = null; } }
export class Wheel extends Row { constructor(b, k) { super('wheel', b, k); } }
export class Engine extends Row { constructor(b, k, d) { super('engine', b, k); for (const q in d) if (!(q in Engine.prototype)) this[q] = d[q]; if (d.type === 'marine') Object.defineProperty(this, 'bite', { get() { return this.grab; } }); } } // (d: the part's own words on it; bite: a propeller out of the water over-revs: audio)
export class Col extends Row { constructor(b, k) { super('col', b, k); } get n() { return get(this, 'col', 'hasN') ? this.normal : null; } get wl() { const y = this._f[this._o + AT.col.wl]; return y === y ? y : null; } }
export class Bike { constructor(ac) { this._b = ac._b; this._o = 0; const W = ac.parts.flatMap((p) => p.gear?.wheels || []); this.front = W[ac._f[AT.head.bFront]]; this.rear = W[ac._f[AT.head.bRear]]; } get _f() { return this._b.f; } get trick() { return ['', 'wheelie', 'stoppie'][this._f[AT.head.bTrick]]; } }
export class Boat { constructor(ac) { this._b = ac._b; this._o = 0; this.cols = Array.from({ length: ac.counts[4] }, (_, k) => new Col(ac._b, k)); this.motors = ac.parts.filter((p) => p.engine?.type === 'marine').map((part) => ({ part, e: part.engine, def: part.d.engine, thrustAt: part.engine.thrustAt, get steer() { return this.e.swing; }, get bite() { return this.e.grab; } })); } get _f() { return this._b.f; } }
// how the flight went, for its sheet
export class Stats { constructor(ac) { this._b = ac._b; this._o = 0; } get _f() { return this._b.f; } get bestLanding() { const v = this._f[AT.head.sBest]; return v === v ? v : null; } }
class Mix { constructor(s) { this.s = s; } get pitch() { return get(this.s, 'surf', 'mixPitch'); } get roll() { return get(this.s, 'surf', 'mixRoll'); } get yaw() { return get(this.s, 'surf', 'mixYaw'); } }
const get = (o, t, k) => o._f[o._o + AT[t][k]];
const same = (s) => Object.fromEntries(s.split(' ').map((k) => [k.replace('?', ''), k]));
function fields(C, t, map) {
  for (const [js, name] of Object.entries(map)) { const i = AT[t][name.replace('?', '')], b = name.endsWith('?'); if (i === undefined) throw new Error(`no ${t}.${name} in kern/flight.h`);
    Object.defineProperty(C.prototype, js, { get: b ? function () { return this._b.f[this._o + i] !== 0; } : function () { return this._b.f[this._o + i]; }, set(v) { this._b.f[this._o + i] = +v; }, configurable: true }); }
}
// points and directions that never change once it's made: read as Vector3s when first asked for
function points(C, t, map) { for (const [js, name] of Object.entries(map)) { const i = AT[t][name + 'x'], own = Symbol(js); if (i === undefined) throw new Error(`no ${t}.${name}x`); Object.defineProperty(C.prototype, js, { get() { return (this[own] ||= new THREE.Vector3().fromArray(this._f, this._o + i)); } }); } }
let ready = false, H = null;
function init() {
  if (ready) return; ready = true;
  const E = noWorld().E, b = new Uint8Array(E.memory.buffer), p = E.names() >>> 0; let e = p; while (b[e]) e++;
  String.fromCharCode(...b.subarray(p, e)).split('|').forEach((s, k) => { const L = s.trim().split(' '); AT[T[k]] = Object.fromEntries(L.map((n, i) => [n, i])); SIZE[T[k]] = L.length; }); H = AT.head;
  fields(Part, 'part', same('alive? mass hp dmg scorched? lift liftS overT')); points(Part, 'part', { center: 'c', size: 's' });
  fields(Surf, 'surf', { delta: 'defl', load: 'load', ...same('area ar cl0') }); points(Surf, 'surf', { pos: 'p', n: 'n', f: 'f', s: 's' });
  fields(Wheel, 'wheel', { ...same('len r steer? brake? drive? comp contact? spin vf slip spinX locked'), float: 'flt?', L: 'L', xo: 'xo' }); points(Wheel, 'wheel', { top: 't', dir: 'd' });
  fields(Engine, 'engine', { ...same('thrust ab spoolT rpm thrustNow burn burning? abOn? health flame core flare'), flamedOut: 'flamed?', swing: 'steer', grab: 'bite' }); points(Engine, 'engine', { pos: 'p', dir: 'd', thrustAt: 'ta' });
  fields(Col, 'col', same('h dA side wet sub wx wz')); points(Col, 'col', { b: 'b', a: 'a', normal: 'n' });
  fields(Bike, 'head', { lean: 'bLean', leanT: 'bLeanT', steer: 'bSteer', pitch: 'bPitch', tuck: 'bTuck', wheelie: 'bWheelie', stoppie: 'bStoppie', skid: 'bSkid', shift: 'bShift', L: 'bL', cdA: 'bCdA', leanMax: 'bLeanMax' });
  fields(Boat, 'head', { t: 'oT', L: 'oL', Awp: 'oAwp', planing: 'oPlaning', turn: 'oTurn', bank: 'oBank', cH: 'oCH', steer: 'oSteer', wet: 'oWet', flipT: 'oFlipT', fn: 'oFn', speed: 'oSpeed', trim: 'oTrim' });
  fields(Stats, 'head', { maxSpeed: 'sSpeed', maxAlt: 'sAlt', maxG: 'sG', maxMach: 'sMach', time: 'sTime', airTime: 'sAir', landings: 'sLandings', partsLost: 'sLost', distance: 'sDist' });
}
// the vehicle's own (its head), on its class: once, before the first is made
export function fly(C) {
  init(); if (Object.hasOwn(C.prototype, 'airspeed')) return;
  Object.defineProperty(C.prototype, '_f', { get() { return this._b.f; }, configurable: true }); fields(C, 'head', same('mass initialMass hArea radius gearT gearDown? flaps brake trim engineRunning? time airTimeNow motorCount wheelbase cornerG rollG onGround? airspeed mach rho airFx skinK skinC alpha stalled? liftRatio collective tailOK? driveF svcBrake reversing? groundSpeed landWheels? flipT rcsFire g dead? wrecked? rocketK rocketMode? rocketBurn? hasRCS? hasEngine? hasRetract? hasAB? isHeli? isCar? isRocket? rocketPure? isBike? isBoat? assist stallSharp crashMult aeroTorque thrustTorque propTorque gLimit'));
}
const MODES = ['arcade', 'pilot', 'sim'], modeOf = (R) => { const k = MODES.indexOf(R.id); return k < 0 ? 1 : k; };
// a design's block, on ac: made whole in the module (kern/made.h) -> which part of the design each of its is
export function make(ac, design, R) { const { n, f, rows } = madeOf(design, modeOf(R)); ac._b = new Block(n, f); ac._o = 0; ac.counts = n; ac.hullAt = f.length - n[5] * 3; ac.com = new THREE.Vector3(f[H.comx], f[H.comy], f[H.comz]); return rows; }

// ---- into the module and back. K: a World's (WorldK) or noWorld()'s; its buffers for these calls, made bigger as they need
const buffer = (K, key, bytes) => { const B = (K.bufs ||= {}), b = B[key]; if (b && b.n >= bytes) return b.p; if (b) K.E.hfree(b.p); const n = Math.ceil(bytes * 1.3) + 64; return (B[key] = { p: K.E.halloc(n) >>> 0, n }).p; };
const doubles = (K, p, n) => new Float64Array(K.E.memory.buffer, p, n);
const v3 = (f, i, v) => { f[i] = v.x; f[i + 1] = v.y; f[i + 2] = v.z; };
// what the page may have moved goes into the block -> its place in K's memory (its counts are 32 bytes before it)
function enter(ac, K) {
  const b = ac._b, f = b.f, c = ac.ctl;
  if (!b.busy++) {
    v3(f, H.xx, ac.x); v3(f, H.vx, ac.v); v3(f, H.wx, ac.w); v3(f, H.wWx, ac.wW); if (ac.com) v3(f, H.comx, ac.com); const q = ac.q, vq = ac.viewQ || q; v3(f, H.qx, q); f[H.qw] = q.w; v3(f, H.viewx, vq); f[H.vieww] = vq.w;
    f[H.pitch] = c.pitch || 0; f[H.roll] = c.roll || 0; f[H.yaw] = c.yaw || 0; f[H.throttle] = c.throttle || 0; f[H.rev] = c.rev || 0; f[H.hand] = c.hand || 0;
  } // (else: one call inside another, the numbers are that one's to change)
  return K.E.memory === b.E.memory ? b.p + 32 : copied(ac, K);
}
function copied(ac, K) {
  const b = ac._b, f = b.f, p = buffer(K, 'ac', 32 + f.length * 8), all = K.flying !== b || K.flyingAt !== p; new Int32Array(K.E.memory.buffer, p, 6).set(b.n); doubles(K, p + 32, f.length).set(all ? f : f.subarray(0, ac.hullAt)); K.flying = b; K.flyingAt = p; /* (the hull only when it isn't the one in there) */ return p + 32;
}
// read: nothing was to be changed
function leave(ac, K, p, read = false) {
  const b = ac._b, f = b.f; b.busy--; if (read) return; if (K.E.memory !== b.E.memory) f.set(doubles(K, p, ac.hullAt)); if (b.busy) return;
  ac.x.set(f[H.xx], f[H.xy], f[H.xz]); ac.v.set(f[H.vx], f[H.vy], f[H.vz]); ac.w.set(f[H.wx], f[H.wy], f[H.wz]); ac.wW.set(f[H.wWx], f[H.wWy], f[H.wWz]); ac.q.set(f[H.qx], f[H.qy], f[H.qz], f[H.qw]);
  const c = ac.com; if (!c || c.x !== f[H.comx] || c.y !== f[H.comy] || c.z !== f[H.comz]) ac.com = new THREE.Vector3(f[H.comx], f[H.comy], f[H.comz]);
}
// its controls as a frame left them (kern/play.h hands); and, in the middle of one, where it is and how it moves (d: its block, in K)
export const handsOf = (ac) => { const f = ac._f, c = ac.ctl; for (const k of ['pitch', 'roll', 'yaw', 'throttle', 'rev', 'hand']) c[k] = f[H[k]]; };
export const nowAt = (K, d, ac) => { const f = doubles(K, d, SIZE.head); ac.x.set(f[H.xx], f[H.xy], f[H.xz]); ac.v.set(f[H.vx], f[H.vy], f[H.vz]); };
// what happened: [{ kind, part, a: its numbers, off: the parts of a piece that came off, hull: its hull's points }]
export function happenings(K, n) {
  if (!n) return []; const E = K.E, D = doubles(K, E.events() >>> 0, n * EVN), O = new Int32Array(E.memory.buffer, E.offs() >>> 0, 4096), out = [];
  for (let k = 0; k < n; k++) { const o = k * EVN, kind = EV[D[o]], a = Array.from(D.subarray(o + 2, o + EVN)); out.push({ kind, part: D[o + 1], a, off: kind === 'detach' ? Array.from(O.subarray(a[1], a[1] + a[2])) : null, hull: kind === 'detach' ? doubles(K, (E.bits() >>> 0) + a[35] * 24, a[36] * 3).slice() : null }); } return out;
}
// a World's wind put in for one call: its base, its gust, its thermals (weatherK.js)
function windTo(K, w) { const th = w?.thermals, n = th?.length || 0, p = buffer(K, 'wind', 48 + n * 8), d = doubles(K, p, 6 + n); if (w?.windBase) { v3(d, 0, w.windBase); v3(d, 3, w.gust); if (n) d.set(th, 6); } return [p, n / 5]; }
export function windIn(w, at) { const K = WorldK.of(w), [p, n] = windTo(K, w); K.E.windOf(at.x, at.y, at.z, p, n); return K.o; }
// the env's World (main.js env.world), or a stand-in's own answers for what it has of its own
export function into(env, wind) {
  const w = env.world, K = w ? WorldK.of(w) : noWorld(), own = (k) => !w || Object.hasOwn(w, k), [p, nTh] = windTo(K, wind ? w : null);
  K.E.envSet(p, nTh, own('groundAt') ? 1 : 0, own('windAt') ? 1 : 0, env.surfRay ? 1 : 0); ASK.env = env; return K;
}
// (one can come inside another that's asking of its own env: a body falling on a vehicle asks for its boxes)
const run = (ac, env, wind, call) => { const was = ASK.env, K = env ? into(env, wind) : noWorld(), p = enter(ac, K); let r; try { r = call(K, p, p - 32); } finally { ASK.env = was; ASK.walls = null; leave(ac, K, p); } return [K, r]; };

// a vehicle's block lent to what else moves it (the traffic it shoves: trafficK.js contacts), in the module K: f(its block, its counts, a number of its own)
let ids = 0; export const lent = (ac, K, f) => { const p = enter(ac, K); try { return f(p, p - 32, (ac.kid ||= ++ids)); } finally { leave(ac, K, p); } };

// its block, only to read what it is doing (its effects: effects.js, sonic.js), in the module K: f(its block, its counts)
export const seen = (ac, K, f) => { const p = enter(ac, K); try { return f(p, p - 32); } finally { leave(ac, K, p, true); } };

export const step = (ac, dt, env, walls) => {
  ac._f[H.oWave] = env.waveAmp ?? 0.08; const nW = walls?.length || 0;
  const [K, n] = run(ac, env, true, (K, p, c) => {
    const b = wallsIn(ac, K, walls); return K.E.step(p, c, dt, b, nW, env.groundHeightAtSpawn || 0);
  });
  return happenings(K, n);
};
// the buildings' walls near a car, into the module (ac.wallT: when it last met each)
function wallsIn(ac, K, walls) {
  const nW = walls?.length || 0, seen = (ac.wallT ||= new WeakMap()); ASK.walls = null; let b = 0;
  if (nW) { const Z = SIZE.wall, ids = new Map(); b = buffer(K, 'walls', nW * Z * 8); const d = doubles(K, b, nW * Z); walls.forEach((B, k) => { let id = ids.get(B.e); if (id === undefined) ids.set(B.e, (id = ids.size)); d.set([B.x, B.z, B.ux, B.uz, B.hl, B.hw, B.y0, B.y1, id, B.e?.parts ? 1 : 0, (B.e && seen.get(B.e)) ?? -1], k * Z); }); ASK.walls = walls; } return b;
}
// a whole frame of the flight (playK.js): f(E, its block, its counts, its walls, how many, a number of its own) -> what happened
export const frame = (ac, env, walls, f) => { ac._f[H.oWave] = env.waveAmp ?? 0.08; const [K, n] = run(ac, env, true, (K, p, c) => { const b = wallsIn(ac, K, walls); return f(K.E, p, c, b, walls?.length || 0, (ac.kid ||= ++ids)); }); return happenings(K, n); };
export const substep = (ac, dt, env) => { const [K, n] = run(ac, env, true, (K, p, c) => K.E.substep(p, c, dt)); return happenings(K, n); };
export const damage = (ac, part, amount) => { const [K, n] = run(ac, null, false, (K, p, c) => K.E.damage(p, c, part, amount)); return happenings(K, n); };
export const breakOff = (ac, part, why) => { const [K, n] = run(ac, null, false, (K, p, c) => K.E.breakPart(p, c, part, Math.max(0, WHY.indexOf(why)))); return happenings(K, n); };
export const real = (ac, R) => { run(ac, null, false, (K, p, c) => K.E.real(p, c, modeOf(R))); };
export const spawn = (ac, env, x, z, heading, pitch, air, y, speed) => { ac._f[H.oWave] = env.waveAmp ?? 0.08; run(ac, env, false, (K, p, c) => K.E.spawn(p, c, x, z, heading, pitch, air ? 1 : 0, y, speed)); };
export const rest = (ac, env) => { run(ac, env, false, (K, p, c) => K.E.rest(p, c)); };
export const mend = (ac) => run(ac, null, false, (K, p, c) => K.E.mend(p, c))[1];
export const mimic = (ac, dt, env, rocket) => { run(ac, null, false, (K, p, c) => K.E.mimic(p, c, dt, rocket ? 1 : 0, env.groundHeightAtSpawn || 0)); };
// the box of each part, its hull's and (tyres) its wheels': low and high corners, six numbers a part; none: infinite, inside out
export const boxes = (ac, tyres) => { let o; run(ac, null, false, (K, p, c) => { const at = K.E.partBoxes(p, c, tyres ? 1 : 0) >>> 0; o = doubles(K, at, ac.counts[0] * 6).slice(); }); return o; };
// a stand-in's strips and nothing else, over one block (the hangar's control check: controlCheck.js)
export const strips = (ac, L) => { init(); const f = new Float64Array(L.length * SIZE.surf + 1); const b = (ac._b = { f, n: [0, L.length, 0, 0, 0, 0] }); return L.map((s, k) => { const q = new Surf(b, 0, s); q._o = k * SIZE.surf; return q; }); };
export const nth = (ac, w) => (w._o - SIZE.head - ac.counts[0] * SIZE.part - ac.counts[1] * SIZE.surf) / SIZE.wheel, field = (o, t, k) => o._o + AT[t][k]; // (which of the vehicle's wheels w is; where in its block an object's number is)
export const steerAngle = (ac, w) => { const K = noWorld(), p = enter(ac, K); try { return K.E.steerAngle(p, p - 32, w ? nth(ac, w) : -1); } finally { leave(ac, K, p, true); } };
export const block = (ac, f) => { const K = noWorld(); if (ac.counts) { const p = enter(ac, K); try { f(K.E, p, p - 32); } finally { leave(ac, K, p, true); } } else { const g = ac._b.f, p = buffer(K, 'stub', g.byteLength + 8); doubles(K, p, g.length).set(g); f(K.E, p, p - 32); } }; // (its block to read, how it's drawn: craftV.js)
export const inertia = (ac) => { const f = ac._f, i = H.I0; return new THREE.Matrix3().set(...f.subarray(i, i + 9)); };
export const diag = (ac) => Object.fromEntries(['nanResets', 'spinClamps', 'deepPens', 'maxPen', 'recovers', 'gearCollapses'].map((k) => [k, ac._f[H[k]]]));
export const lastAccel = (ac) => new THREE.Vector3(ac._f[H.accx], ac._f[H.accy], ac._f[H.accz]); // (m/s², the forces' but not the ground's, last small step)
export const standing = (ac) => { const f = ac._f; return f[H.hasStunt] ? new THREE.Vector3(f[H.stuntx], f[H.stunty], f[H.stuntz]) : null; };
// the air's forces at a state the caller sets up (the wind tunnel), added to F and M; probe: an entry a lifting strip
export function aeroAt(ac, v, alt, flaps, F, M, probe) {
  const was = ac.flaps; ac.flaps = flaps; const K = noWorld(); enter(ac, K); const p = copied(ac, K), nS = ac.counts[1], f = ac._f; leave(ac, K, p, true); ac.flaps = was; /* (a copy: only its strips' loads are for keeping) */ const d0 = doubles(K, p, SIZE.head); d0[H.cePitch] = d0[H.pitch]; d0[H.ceRoll] = d0[H.roll]; d0[H.ceYaw] = d0[H.yaw];
  let b = 0; if (probe) { b = buffer(K, 'probe', nS * 80 + 8); doubles(K, b, nS * 10).fill(0); }
  const o = doubles(K, K.E.aeroAt(p, p - 32, v.x, v.y, v.z, alt, b) >>> 0, 8), s0 = SIZE.head + ac.counts[0] * SIZE.part; f.set(doubles(K, p + s0 * 8, nS * SIZE.surf), s0); F.x += o[0]; F.y += o[1]; F.z += o[2]; M.x += o[3]; M.y += o[4]; M.z += o[5];
  if (probe) { const d = doubles(K, b, nS * 10); let k = 0; for (const q of ac.parts) for (const s of q.surfaces) { const i = k++ * 10; if (q.alive) probe.push({ s, a: d[i], aEff: d[i + 1], stalled: d[i + 2] !== 0, L: d[i + 3], cl: d[i + 4], cd: d[i + 5], Vs: d[i + 6], F: new THREE.Vector3(d[i + 7], d[i + 8], d[i + 9]) }); } }
  return { maxAlpha: o[6], totalLift: o[7] };
}
// a broken-off piece, one step; hit(p, speed, surface): its hard knocks
export function pieceStep(P, dt, env, hit) {
  const K = into(env, false), n = P.hull.length / 3, p = buffer(K, 'piece', (16 + n * 8) * 8), d = doubles(K, p, 16 + n * 3), q = P.q; v3(d, 0, P.x); v3(d, 3, P.v); v3(d, 6, q); d[9] = q.w; v3(d, 10, P.wW); d[13] = P.mass; d[14] = P.radius; d[15] = P.sleep; d.set(P.hull, 16);
  let m; try { m = K.E.piece(p, p + 128, n, dt, p + 128 + n * 24, n); } finally { ASK.env = null; } const r = doubles(K, p, 16 + n * 8);
  P.x.set(r[0], r[1], r[2]); P.v.set(r[3], r[4], r[5]); q.set(r[6], r[7], r[8], r[9]); P.wW.set(r[10], r[11], r[12]); P.sleep = r[15];
  if (m && hit) for (let k = 0; k < m; k++) { const o = 16 + n * 3 + k * 5; hit(new THREE.Vector3(r[o], r[o + 1], r[o + 2]), r[o + 3], SURF[r[o + 4]]); }
}

// The vehicles' side of their physics in compiled code (kern/flight.h, in the World's own module: worldK.js). A vehicle's
// numbers are one block (its head, then its parts, lifting strips, wheels, engines, hull columns and hull points) that the
// objects the game knows (ac, ac.parts[k], a wheel, an engine) read and write through the fields below: what the game sees
// and what the physics steps are the same numbers. The block goes into the module for a call and comes back after it, so
// any World's module, or none's (noWorld), can step it. x, v, w, wW, com and q stay three.js objects, copied both ways.
import * as THREE from 'three';
import { WorldK, noWorld, ASK, SURF } from './worldK.js';

const T = ['head', 'part', 'surf', 'wheel', 'engine', 'col', 'wall'], AT = {}, SIZE = {}; // (AT[table][field]: its place in a row; kern/flight.h's own list)
export const ENGINES = { prop: 0, jet: 1, rocket: 2, drive: 3, rotor: 4, tailrotor: 5, marine: 6 };
export const EV = ['touch', 'spray', 'skid', 'dust', 'scrape', 'impact', 'landing', 'wall', 'collapse', 'ignition', 'burnout', 'flameout', 'strain', 'overg', 'deform', 'scorch', 'detach', 'wreck', 'upright', 'afloat', 'rocketsteer', 'planesteer']; // (V_*)
export const WHY = ['impact', 'gear', 'overload', 'wreck'], CAUSE = ['', 'hard_landing', 'scrape', 'hit', 'overload']; // (Y_*, C_*)
const EVN = 28;

// ---- the fields: name: what the block calls it; '?': true or false there
class Row { constructor(t) { init(); this._f = new Float64Array(SIZE[t]); this._o = 0; } }
export class Part extends Row { constructor(o) { super('part'); this.liftS = NaN; Object.assign(this, o); } }
export class Surf extends Row { constructor(o) { super('surf'); this.mix = new Mix(this); Object.assign(this, o); } }
export class Wheel extends Row { constructor(o) { super('wheel'); Object.assign(this, o); } }
export class Engine extends Row { constructor(o) { super('engine'); Object.assign(this, o); } }
export class Col extends Row { constructor(o) { super('col'); Object.assign(this, o); } get wl() { const y = this._f[this._o + AT.col.wl]; return y === y ? y : null; } set wl(y) { this._f[this._o + AT.col.wl] = y ?? NaN; } }
export class Bike { constructor(ac, o) { this._f = ac._f; this._o = 0; Object.assign(this, o); } get trick() { return ['', 'wheelie', 'stoppie'][this._f[AT.head.bTrick]]; } }
export class Boat { constructor(ac, o) { this._f = ac._f; this._o = 0; Object.assign(this, o); } }
class Mix { constructor(s) { this.s = s; } get pitch() { return get(this.s, 'surf', 'mixPitch'); } get roll() { return get(this.s, 'surf', 'mixRoll'); } get yaw() { return get(this.s, 'surf', 'mixYaw'); } }
const get = (o, t, k) => o._f[o._o + AT[t][k]];
const same = (s) => Object.fromEntries(s.split(' ').map((k) => [k.replace('?', ''), k]));
function fields(C, t, map) {
  for (const [js, name] of Object.entries(map)) { const i = AT[t][name.replace('?', '')], b = name.endsWith('?'); if (i === undefined) throw new Error(`no ${t}.${name} in kern/flight.h`);
    Object.defineProperty(C.prototype, js, { get: b ? function () { return this._f[this._o + i] !== 0; } : function () { return this._f[this._o + i]; }, set(v) { this._f[this._o + i] = +v; }, configurable: true }); }
}
let ready = false, H = null;
function init() {
  if (ready) return; ready = true;
  const E = noWorld().E, b = new Uint8Array(E.memory.buffer), p = E.names() >>> 0; let e = p; while (b[e]) e++;
  String.fromCharCode(...b.subarray(p, e)).split('|').forEach((s, k) => { const L = s.trim().split(' '); AT[T[k]] = Object.fromEntries(L.map((n, i) => [n, i])); SIZE[T[k]] = L.length; }); H = AT.head;
  fields(Part, 'part', same('alive? mass hp dmg scorched? lift liftS overT'));
  fields(Surf, 'surf', { delta: 'defl', load: 'load' });
  fields(Wheel, 'wheel', { ...same('comp contact? spin vf slip spinX locked'), L: 'L', xo: 'xo' });
  fields(Engine, 'engine', { ...same('thrust ab spoolT rpm thrustNow burn burning? abOn? health'), flamedOut: 'flamed?', swing: 'steer', grab: 'bite' });
  fields(Col, 'col', same('wet sub wx wz'));
  fields(Bike, 'head', { lean: 'bLean', leanT: 'bLeanT', steer: 'bSteer', pitch: 'bPitch', tuck: 'bTuck', wheelie: 'bWheelie', stoppie: 'bStoppie', skid: 'bSkid', shift: 'bShift', L: 'bL', cdA: 'bCdA', leanMax: 'bLeanMax' });
  fields(Boat, 'head', { t: 'oT', L: 'oL', Awp: 'oAwp', planing: 'oPlaning', turn: 'oTurn', bank: 'oBank', cH: 'oCH', steer: 'oSteer', wet: 'oWet', flipT: 'oFlipT', fn: 'oFn', speed: 'oSpeed', trim: 'oTrim' });
}
// the vehicle's own (its head), on its class: once, before the first is made
export function fly(C) {
  init(); if (Object.hasOwn(C.prototype, 'airspeed')) return;
  fields(C, 'head', same('mass initialMass hArea radius gearT brake trim engineRunning? time airTimeNow motorCount wheelbase cornerG rollG onGround? airspeed mach rho alpha stalled? liftRatio collective tailOK? driveF svcBrake reversing? groundSpeed landWheels? flipT rcsFire g dead? wrecked? rocketK rocketMode? rocketBurn? hasRCS?'));
}
export const head = () => { init(); return new Float64Array(SIZE.head); };

// ---- a vehicle's block made of its objects' own rows, what never changes written in (again when a boat's columns are measured)
export function join(ac) {
  const P = ac.parts, S = P.flatMap((p) => p.surfaces), W = P.flatMap((p) => p.gear?.wheels || []), En = P.filter((p) => p.engine).map((p) => p.engine), C = ac.boat?.cols || [], hull = P.flatMap((p) => p.hull);
  const n = Int32Array.of(P.length, S.length, W.length, En.length, C.length, hull.length), f = new Float64Array(SIZE.head + P.length * SIZE.part + S.length * SIZE.surf + W.length * SIZE.wheel + En.length * SIZE.engine + C.length * SIZE.col + hull.length * 3);
  let at = 0; const put = (o, size) => { f.set(o._f.subarray(o._o, o._o + size), at); o._f = f; o._o = at; at += size; };
  put(ac, SIZE.head); if (ac.bike) ac.bike._f = f; if (ac.boat) ac.boat._f = f;
  for (const [L, t] of [[P, 'part'], [S, 'surf'], [W, 'wheel'], [En, 'engine'], [C, 'col']]) for (const o of L) put(o, SIZE[t]);
  ac.hullAt = at; for (const h of hull) { f[at++] = h.x; f[at++] = h.y; f[at++] = h.z; } ac.counts = n;
  const w = (o, t, k, v) => { const i = AT[t][k]; if (i === undefined) throw new Error(`no ${t}.${k}`); f[o._o + i] = +(v ?? 0); }, vec = (o, t, k, v) => { if (v) { w(o, t, k + 'x', v.x); w(o, t, k + 'y', v.y); w(o, t, k + 'z', v.z); } }, all = (o, t, m) => { for (const k in m) w(o, t, k, m[k]); };
  let s = 0, h = 0, wh = 0;
  P.forEach((p) => {
    const e = p.rot.elements, g = p.gear; all(p, 'part', { core: p.i === 0, parent: P.findIndex((q) => q.i === p.p.parent), s0: s, s1: (s += p.surfaces.length), h0: h, h1: (h += p.hull.length), w0: wh, w1: (wh += g?.wheels.length || 0), eng: p.engine ? En.indexOf(p.engine) : -1,
      hasDrag: !!p.dragA, gear: !!g, retract: !!g?.retract, limit: g?.limit || 4, wing: p.d.cat === 'wing', flaps: !!p.d.wing?.flaps, rcs: !!p.d.rcs }); [0, 4, 8, 1, 5, 9, 2, 6, 10].forEach((k, i) => w(p, 'part', 'R' + i, e[k]));
    vec(p, 'part', 'c', p.center); vec(p, 'part', 's', p.size); vec(p, 'part', 'a', p.dragA);
    for (const q of p.surfaces) { vec(q, 'surf', 'p', q.pos); vec(q, 'surf', 'n', q.n); vec(q, 'surf', 'f', q.f); vec(q, 'surf', 's', q.s); all(q, 'surf', { area: q.area, ar: q.ar, cl0: q.cl0, delta: q.isDelta, flap: q.role === 'flap', fixed: q.role === 'fixed', ctrl: q.role === 'ctrl' }); }
    for (const q of g?.wheels || []) { vec(q, 'wheel', 't', q.top); vec(q, 'wheel', 'd', q.dir); all(q, 'wheel', { len: q.len, r: q.r, steer: !!q.steer, brake: !!q.brake, drive: !!q.drive, flt: !!q.float, grip: q.grip, hasL: !!q.square }); }
    const E = p.engine, d = p.d.engine; if (E) {
      vec(E, 'engine', 'p', E.pos); vec(E, 'engine', 'd', E.dir); vec(E, 'engine', 'pa', E.propAt_); vec(E, 'engine', 'ta', E.thrustAt_); vec(E, 'engine', 'ra', E.rudderAt_); vec(E, 'engine', 'fw', E.fwd_);
      all(E, 'engine', { type: ENGINES[d.type], part: P.indexOf(p), spool: E.spool, ram: !!E.ram, electric: E.sound === 'electric', spinDir: E.spinDir, idleRpm: E.idleRpm, maxRpm: E.maxRpm, vmax: E.vmax, hasRud: !!E.rudderAt_, steerMax: d.type === 'marine' ? d.steer : 0, swivel: d.kind === 'swivel', rudderArea: d.rudderArea });
    }
  });
  for (const c of C) { vec(c, 'col', 'b', c.b); vec(c, 'col', 'a', c.a); vec(c, 'col', 'n', c.n); all(c, 'col', { h: c.h, dA: c.dA, hasN: !!c.n, side: c.side, part: P.indexOf(c.ref), cp: c.H.cp, lat: c.H.lat }); }
  all(ac, 'head', { isHeli: ac.isHeli, isCar: ac.isCar, isBike: !!ac.bike, isBoat: !!ac.boat, isRocket: ac.isRocket, rocketPure: ac.rocketPure, ...(ac.bike ? { bFront: W.indexOf(ac.bike.front), bRear: W.indexOf(ac.bike.rear) } : {}) }); ac._R = null;
}

// ---- into the module and back. K: a World's (WorldK) or noWorld()'s; its buffers for these calls, made bigger as they need
const buffer = (K, key, bytes) => { const B = (K.bufs ||= {}), b = B[key]; if (b && b.n >= bytes) return b.p; if (b) K.E.hfree(b.p); const n = Math.ceil(bytes * 1.3) + 64; return (B[key] = { p: K.E.halloc(n) >>> 0, n }).p; };
const doubles = (K, p, n) => new Float64Array(K.E.memory.buffer, p, n);
const RK = 'aeroTorque assist liftMult minArea stallSharp sideslipKill gearMult crashMult gLimit thrustTorque propTorque dragMult autoLevel waveMult spaceRCS rocketHigh'.split(' '), DK = 'turnG latMu antiRoll level yawHelp top tc abs drift driftMax'.split(' ');
export const FLAP_DEFL = [0, 0.18, 0.35, 0.6]; // flap deflection (rad) for each flap notch: up, 10°, 20°, full
const v3 = (f, i, v) => { f[i] = v.x; f[i + 1] = v.y; f[i + 2] = v.z; };
function enter(ac, K) {
  const f = ac._f, c = ac.ctl, n = ac.counts; v3(f, H.xx, ac.x); v3(f, H.vx, ac.v); v3(f, H.wx, ac.w); v3(f, H.wWx, ac.wW); if (ac.com) v3(f, H.comx, ac.com); const q = ac.q, vq = ac.viewQ || q; v3(f, H.qx, q); f[H.qw] = q.w; v3(f, H.viewx, vq); f[H.vieww] = vq.w;
  f[H.pitch] = c.pitch || 0; f[H.roll] = c.roll || 0; f[H.yaw] = c.yaw || 0; f[H.throttle] = c.throttle || 0; f[H.rev] = c.rev || 0; f[H.hand] = c.hand || 0; f[H.flapDefl] = FLAP_DEFL[ac.flaps] || 0;
  if (ac._R !== ac.R) { const R = (ac._R = ac.R), D = ac.D; for (const k of RK) f[H[k]] = R[k] ?? (k === 'waveMult' ? 1 : 0); f[H.hasD] = D ? 1 : 0; if (D) for (const k of DK) f[H[k]] = D[k]; const m = ac.bike?.mode?.(R); if (m) { f[H.bBal] = m.bal; f[H.bLeanK] = m.lean; f[H.bTricks] = m.tricks; f[H.bAir] = m.air; f[H.bYaw] = m.yaw; } }
  const p = buffer(K, 'ac', 32 + f.length * 8), all = K.flying !== f || K.flyingAt !== p; new Int32Array(K.E.memory.buffer, p, 6).set(n); doubles(K, p + 32, f.length).set(all ? f : f.subarray(0, ac.hullAt)); K.flying = f; K.flyingAt = p; /* (the hull only when it isn't the one in there) */ return p + 32;
}
function leave(ac, K, p) {
  const f = ac._f; f.set(doubles(K, p, ac.hullAt)); ac.x.set(f[H.xx], f[H.xy], f[H.xz]); ac.v.set(f[H.vx], f[H.vy], f[H.vz]); ac.w.set(f[H.wx], f[H.wy], f[H.wz]); ac.wW.set(f[H.wWx], f[H.wWy], f[H.wWz]); ac.q.set(f[H.qx], f[H.qy], f[H.qz], f[H.qw]);
  const c = ac.com; if (!c || c.x !== f[H.comx] || c.y !== f[H.comy] || c.z !== f[H.comz]) ac.com = new THREE.Vector3(f[H.comx], f[H.comy], f[H.comz]);
}
// what happened: [{ kind, part, a: its numbers, off: the parts of a piece that came off }]
function events(K, n) {
  if (!n) return []; const E = K.E, D = doubles(K, E.events() >>> 0, n * EVN), O = new Int32Array(E.memory.buffer, E.offs() >>> 0, 4096), out = [];
  for (let k = 0; k < n; k++) { const o = k * EVN, kind = EV[D[o]], a = Array.from(D.subarray(o + 2, o + EVN)); out.push({ kind, part: D[o + 1], a, off: kind === 'detach' ? Array.from(O.subarray(a[1], a[1] + a[2])) : null }); } return out;
}
// the env's World (main.js env.world), or a stand-in's own answers for what it has of its own
export function into(env, wind) {
  const w = env.world, K = w ? WorldK.of(w) : noWorld(), own = (k) => !w || Object.hasOwn(w, k), th = wind && w?.thermals || [], p = buffer(K, 'wind', 48 + th.length * 40), d = doubles(K, p, 6 + th.length * 5);
  if (wind && w?.windBase) { v3(d, 0, w.windBase); v3(d, 3, w.gust); th.forEach((t, k) => { const o = 6 + k * 5; d[o] = t.x; d[o + 1] = t.z; d[o + 2] = t.r; d[o + 3] = t.top; d[o + 4] = t.strength; }); }
  K.E.envSet(p, th.length, own('groundAt') ? 1 : 0, own('windAt') ? 1 : 0, env.surfRay ? 1 : 0); ASK.env = env; return K;
}
const run = (ac, env, wind, call) => { const K = env ? into(env, wind) : noWorld(), p = enter(ac, K); let r; try { r = call(K, p, p - 32); } finally { ASK.env = ASK.walls = null; } leave(ac, K, p); return [K, r]; };

// a vehicle's block lent to what else moves it (the traffic it shoves: trafficK.js contacts), in the module K: f(its block, its counts, a number of its own)
let ids = 0; export const lent = (ac, K, f) => { const p = enter(ac, K), r = f(p, p - 32, (ac.kid ||= ++ids)); leave(ac, K, p); return r; };

export const step = (ac, dt, env, walls) => {
  ac._f[H.oWave] = env.waveAmp ?? 0.08; const nW = walls?.length || 0, seen = (ac.wallT ||= new WeakMap());
  const [K, n] = run(ac, env, true, (K, p, c) => {
    let b = 0; if (nW) { const Z = SIZE.wall, ids = new Map(); b = buffer(K, 'walls', nW * Z * 8); const d = doubles(K, b, nW * Z); walls.forEach((B, k) => { let id = ids.get(B.e); if (id === undefined) ids.set(B.e, (id = ids.size)); d.set([B.x, B.z, B.ux, B.uz, B.hl, B.hw, B.y0, B.y1, id, B.e?.parts ? 1 : 0, (B.e && seen.get(B.e)) ?? -1], k * Z); }); ASK.walls = walls; }
    return K.E.step(p, c, dt, b, nW);
  });
  return events(K, n);
};
export const substep = (ac, dt, env) => { const [K, n] = run(ac, env, true, (K, p, c) => K.E.substep(p, c, dt)); return events(K, n); };
export const damage = (ac, part, amount) => { const [K, n] = run(ac, null, false, (K, p, c) => K.E.damage(p, c, part, amount)); return events(K, n); };
export const breakOff = (ac, part, why) => { const [K, n] = run(ac, null, false, (K, p, c) => K.E.breakPart(p, c, part, Math.max(0, WHY.indexOf(why)))); return events(K, n); };
export const balance = (ac, first) => { run(ac, null, false, (K, p, c) => K.E.balance(p, c, first ? 1 : 0)); };
export const settle = (ac, env) => { ac._f[H.oWave] = env.waveAmp ?? 0.08; return !!run(ac, env, false, (K, p, c) => K.E.settle(p, c))[1]; };
// a stand-in's block, its hinged surfaces and nothing else (the hangar's control check: controlCheck.js)
export const stub = (ac) => { const S = ac.parts.flatMap((p) => p.surfaces), f = new Float64Array(S.length * SIZE.surf + 1); S.forEach((s, i) => { f.set(s._f.subarray(s._o, s._o + SIZE.surf), i * SIZE.surf); s._f = f; s._o = i * SIZE.surf; }); ac._f = f; return ac; };
export const nth = (ac, w) => (w._o - SIZE.head - ac.counts[0] * SIZE.part - ac.counts[1] * SIZE.surf) / SIZE.wheel, field = (o, t, k) => o._o + AT[t][k]; // (which of the vehicle's wheels w is; where in its block an object's number is)
export const steerAngle = (ac, w) => { const K = noWorld(), p = enter(ac, K); return K.E.steerAngle(p, p - 32, w ? nth(ac, w) : -1); };
export const block = (ac, f) => { const K = noWorld(); let p; if (ac.counts) p = enter(ac, K); else { p = buffer(K, 'stub', ac._f.byteLength + 8); doubles(K, p, ac._f.length).set(ac._f); } f(K.E, p, p - 32); }; // (its block to read, how it's drawn: craftV.js)
export const inertia = (ac) => { const f = ac._f, i = H.I0; return new THREE.Matrix3().set(...f.subarray(i, i + 9)); };
export const diag = (ac) => Object.fromEntries(['nanResets', 'spinClamps', 'deepPens', 'maxPen', 'recovers', 'gearCollapses'].map((k) => [k, ac._f[H[k]]]));
export const lastAccel = (ac) => new THREE.Vector3(ac._f[H.accx], ac._f[H.accy], ac._f[H.accz]); // (m/s², the forces' but not the ground's, last small step)
export const standing = (ac) => { const f = ac._f; return f[H.hasStunt] ? new THREE.Vector3(f[H.stuntx], f[H.stunty], f[H.stuntz]) : null; };
// the air's forces at a state the caller sets up (the wind tunnel), added to F and M; probe: an entry a lifting strip
export function aeroAt(ac, v, alt, flaps, F, M, probe) {
  const was = ac.flaps; ac.flaps = flaps; const K = noWorld(), p = enter(ac, K), nS = ac.counts[1], f = ac._f; ac.flaps = was; const d0 = doubles(K, p, SIZE.head); d0[H.cePitch] = d0[H.pitch]; d0[H.ceRoll] = d0[H.roll]; d0[H.ceYaw] = d0[H.yaw];
  let b = 0; if (probe) { b = buffer(K, 'probe', nS * 80 + 8); doubles(K, b, nS * 10).fill(0); }
  const o = doubles(K, K.E.aeroAt(p, p - 32, v.x, v.y, v.z, alt, b) >>> 0, 8), s0 = SIZE.head + ac.counts[0] * SIZE.part; f.set(doubles(K, p + s0 * 8, nS * SIZE.surf), s0); F.x += o[0]; F.y += o[1]; F.z += o[2]; M.x += o[3]; M.y += o[4]; M.z += o[5];
  if (probe) { const d = doubles(K, b, nS * 10); let k = 0; for (const q of ac.parts) for (const s of q.surfaces) { const i = k++ * 10; if (q.alive) probe.push({ s, a: d[i], aEff: d[i + 1], stalled: d[i + 2] !== 0, L: d[i + 3], cl: d[i + 4], cd: d[i + 5], Vs: d[i + 6], F: new THREE.Vector3(d[i + 7], d[i + 8], d[i + 9]) }); } }
  return { maxAlpha: o[6], totalLift: o[7] };
}
// a broken-off piece, one step; hit(p, speed, surface): its hard knocks
export function pieceStep(P, dt, env, hit) {
  const K = into(env, false), n = P.hull.length, p = buffer(K, 'piece', (16 + n * 8) * 8), d = doubles(K, p, 16 + n * 3), q = P.q; v3(d, 0, P.x); v3(d, 3, P.v); v3(d, 6, q); d[9] = q.w; v3(d, 10, P.wW); d[13] = P.mass; d[14] = P.radius; d[15] = P.sleep; P.hull.forEach((h, k) => v3(d, 16 + k * 3, h));
  let m; try { m = K.E.piece(p, p + 128, n, dt, p + 128 + n * 24, n); } finally { ASK.env = null; } const r = doubles(K, p, 16 + n * 8);
  P.x.set(r[0], r[1], r[2]); P.v.set(r[3], r[4], r[5]); q.set(r[6], r[7], r[8], r[9]); P.wW.set(r[10], r[11], r[12]); P.sleep = r[15];
  if (m && hit) for (let k = 0; k < m; k++) { const o = 16 + n * 3 + k * 5; hit(new THREE.Vector3(r[o], r[o + 1], r[o + 2]), r[o + 3], SURF[r[o + 4]]); }
}

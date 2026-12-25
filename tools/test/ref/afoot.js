// On foot as the page ran it before kern/afoot.h: walker.js, ragdoll.js, the crowd's knocked over (crowd.js, on a Crowd of today's), and main.js's part of a frame of it
// (stepWalker, stepPeople, stepRepair, meetTraffic, canRepair, outSpot). The sums under it (kern/people.h) are the ones there are now. For tools/test/afootk.js.
import * as THREE from 'three';
import { Crew } from '../../../src/crew.js';
import { WorldK, noWorld, ASK, SURF } from '../../../src/worldK.js';
import { into } from '../../../src/flightK.js';
const put = (E, A) => { const p = E.aalloc(A.byteLength) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
const doubles = (E, p, n) => new Float64Array(E.memory.buffer, p, n);

// ---- the parked vehicle as boxes in its own frame, its live parts' hull points and whole tyres: [x, q, how many, low and high corners]
function partBoxes(ac) {
  const key = ac.parts.reduce((n, p) => n + (p.alive ? 1 : 0), 0); if (ac._boxes?.key === key) return ac._boxes;
  const list = [], B = ac.boxes(); ac.parts.forEach((p, k) => { const o = k * 6; if (p.alive && Number.isFinite(B[o])) list.push({ lo: new THREE.Vector3().fromArray(B, o), hi: new THREE.Vector3().fromArray(B, o + 3), cat: p.d.cat, centre: p.center }); });
  const block = new Float64Array(8 + list.length * 6); block[7] = list.length; list.forEach((q, k) => block.set([q.lo.x, q.lo.y, q.lo.z, q.hi.x, q.hi.y, q.hi.z], 8 + k * 6)); return (ac._boxes = { key, list, block });
}
const bodyIn = (E, ac) => { if (!ac) return 0; const { block } = partBoxes(ac), { x, q } = ac; block[0] = x.x; block[1] = x.y; block[2] = x.z; block[3] = q.x; block[4] = q.y; block[5] = q.z; block[6] = q.w; return put(E, block); };
// f with env's ground in reach of the module
function asking(env, f) { const K = into(env, false), E = K.E; E.areset(); try { return f(E, K); } finally { ASK.env = null; } }

// The ground under feet at (x, z) from a little above y: { h, n, type } (water is type 'water' at its surface)
const groundBelow = (env, x, z, y) => asking(env, (E, K) => { E.wkBelow(x, z, y); const r = answer(E); return { h: r[0], n: new THREE.Vector3(r[1], r[2], r[3]), type: SURF[r[4]] }; });
const answer = (E) => doubles(E, E.answer() >>> 0, 8);
const RUN = 1, JUMP = 2, FOOT = 16; // (Foot: x, v, heading, on the ground, air, blocked, shoved, the ground's height, normal and type)
// the walker's frame (walker.js Walker), in steps of 1/60 s
function stepFoot(w, dt, input, env, world) {
  asking(env, (E, K) => {
    const { x, v } = w, C = world?.crowd?.on ? world.crowd.K(K) : null, F = put(E, Float64Array.of(x.x, x.y, x.z, v.x, v.y, v.z, w.heading, w.onGround ? 1 : 0, w.air, w.blocked, w.shoved, 0, 0, 0, 0, 0)), B = bodyIn(E, w.vehicle);
    E.wkStep(F, dt, input?.mx || 0, input?.mz || 0, (input?.run ? RUN : 0) | (input?.jump ? JUMP : 0), B, C ? C.p : 0, C ? world.crowd.t : 0); const r = doubles(E, F, FOOT);
    x.set(r[0], r[1], r[2]); v.set(r[3], r[4], r[5]); w.heading = r[6]; w.onGround = r[7] !== 0; w.air = r[8]; w.blocked = r[9]; w.shoved = r[10]; w.ground = { h: r[11], n: new THREE.Vector3(r[12], r[13], r[14]), type: SURF[r[15]] };
  });
}
// the camera behind whoever is on foot (cameras.h walk; rig: Eye): nothing between it and them, a wall within r or the vehicle
function walked(rig, w, env, world, ac, r) { asking(env, (E) => E.rigWalk(rig, w.x.x, w.x.y, w.x.z, w.heading, w.speed, r, bodyIn(E, ac))); }
// how far feet at f are from the vehicle (its nearest part, at body height)
function reachOf(ac, f) { const E = noWorld().E; E.areset(); return E.wkReach(bodyIn(E, ac), f.x, f.y, f.z); }
// where to get out of the vehicle: { x, y, z, heading } (feet on the ground), or null if there's nowhere clear
function exitFrom(ac, env, world) {
  const { list } = partBoxes(ac); if (!list.length) return null; const from = ['cockpit', 'car', 'fuselage'].map((c) => list.find((b) => b.cat === c)).find(Boolean) || list[0];
  const s = ac.worldPoint(from.centre), span = Math.max(...list.map((b) => Math.max(b.lo.length(), b.hi.length())));
  return asking(env, (E) => { if (!E.wkExit(bodyIn(E, ac), s.x, s.y, s.z, span + 3.5)) return null; const r = answer(E); return { x: r[0], y: r[1], z: r[2], heading: r[3] }; });
}

// ---- a body knocked over (ragdoll.js): it stays in the module it fell in
const NB = 18, _m = new THREE.Matrix4();
const poseIn = (E, who) => put(E, who.bones.slice()); // (crew.js Crew)
class DollK {
  constructor(who, hit, env) {
    this.who = who; const K = env?.world ? WorldK.of(env.world) : noWorld(); this.E = K.E; /* (no areset: the traffic may be asking, its own numbers in there) */
    this.p = this.E.dlNew(this.joints(this.E.aalloc(17 * 24) >>> 0), hit.v.x, hit.v.y, hit.v.z, hit.y ?? NaN, hit.hop ?? 2.5) >>> 0; this.read();
  }
  // the figure's joints as it is posed now, in the world
  joints(to) { const { E, who } = this; who.root.updateWorldMatrix(true, false); const p = poseIn(E, who); E.dlJoints(p, p + NB * 24, put(E, Float64Array.from(who.root.matrixWorld.elements)), ...who.legs, to); return to; }
  read() { const d = this.at(), a = (this.pelvis ||= new THREE.Vector3()); a.set(d[0], d[1], d[2]); this.state = ['fly', 'lie', 'rise', 'done'][this.E.dlState(this.p)]; }
  at() { return doubles(this.E, this.E.dlPose(this.p, -1) >>> 0, 51); }
  // a frame -> 1: its bones moved; 2: it gets up now; 3: it stands
  step(dt, env, world, ac) {
    return asking(env, (E) => { if (E !== this.E) return 0; const q = E.dlStep(this.p, dt, bodyIn(E, ac && !ac.dead ? ac : null)); this.read(); return q; });
  }
  rise(turn, env) { return asking(env, (E) => { E.dlRise(this.p, turn); this.read(); return Array.from(answer(E).subarray(0, 4)); }); }
  // the figure's pose now, kept: 1 crouched, 2 standing
  pose(k) { this.E.areset(); this.joints(this.E.dlPose(this.p, k) >>> 0); }
  // the bones from the joints, into the figure
  bones() {
    const { E, who } = this; E.areset(); who.root.updateWorldMatrix(true, false); const M = put(E, Float64Array.from(_m.copy(who.root.matrixWorld).invert().elements)), p = poseIn(E, who); E.dlBones(this.p, M, p, p + NB * 24); who.bones.set(doubles(E, p, NB * 7).slice()); who.moved();
  }
  stretch() { this.E.dlStretch(this.p); const r = answer(this.E); return { share: r[0], m: r[1] }; }
  free() { if (this.p) this.E.hfree(this.p); this.p = 0; }
}

const reach = reachOf, exitSpot = exitFrom;
class Ragdoll {
  // who: someone on foot (crew.js Crew.of stand). hit: { v (the vehicle's velocity at the hit, world),
  // y (the height of the hit, world), hop (m/s up) }; ac: the vehicle (kept out of it), env / world as the walker's
  constructor(who, hit, { ac = null, env, world = null } = {}) { this.who = who; this.ac = ac; this.env = env; this.world = world; this.K = new DollK(who, hit, env); }
  // one frame: physics while it tumbles, then lying, then getting up. Returns false once it's standing again.
  update(dt) {
    if (this.state === 'done') return false; const q = this.K.step(dt, this.env, this.world, this.ac);
    if (q === 2) this.beginRise(); else if (q) this.draw(); return q !== 3;
  }
  draw() { this.K.bones(); }
  // stand up where the pelvis lies; blend from lying to crouched (the sitting pose with no seat) to standing
  beginRise() {
    const root = this.who.root.parent, [x, y, z, heading] = this.K.rise(root.rotation.y, this.env); root.position.set(x, y, z); root.rotation.set(0, heading, 0);
    this.who.walk({ phase: 0, speed: 0, sit: 1 }); this.K.pose(1); this.who.walk({ phase: 0, speed: 0 }); this.K.pose(2); this.draw(); // (draw: not as it was. The page left the figure standing for this one frame, between lying there and starting to get up; kern/afoot.h doesn't)
  }
  get state() { return this.K.state; }
  get pelvis() { return this.K.pelvis; }
  get standing() { return this.state === 'done'; }
  dispose() { this.K.free(); }
}
const WALK = { walk: 1.6, run: 4.8, radius: 0.3, slope: 0.62, reach: 2.5, tall: 1.78 };
export class Walker {
  // outfit / colors / seed: the crew's (kern/folk/outfit.h); figure: false for physics only (tests)
  // tall: the figure's height (m; the walker's own: WALK.tall)
  constructor({ outfit = 'light', colors = null, seed = 0, figure = true, tall = WALK.tall } = {}) {
    this.x = new THREE.Vector3(); this.v = new THREE.Vector3(); this.heading = 0; // feet; velocity; facing (0 = -z, as Aircraft.spawn)
    this.onGround = true; this.air = 0; this.phase = 0; this.speed = 0; this.ground = null;
    this.vehicle = null; // the parked vehicle (an Aircraft) it bumps into, if any
    this.blocked = 0; this.shoved = 0; this.down = null; // (down: the Ragdoll while knocked over by a car) // (how many steps a wall, rise or water held it back: tests)
    this.root = new THREE.Group(); this.root.name = 'walker';
    if (figure) {
      const R = this.rig = Crew.of(outfit, 'none', { seed, over: colors, stand: true }), F = this.figure = R.root; this.root.add(F);
      this.scale = tall / (R.top - R.floorY); F.scale.setScalar(this.scale); F.position.y = -R.floorY * this.scale;
    }
  }
  // feet on the ground at (x, z), facing heading (from about y, for decks and tunnels: the ground under it)
  place(env, x, z, heading = 0, y = 1e4) {
    const g = groundBelow(env, x, z, y);
    this.down?.dispose(); this.down = null; this.x.set(x, g.h, z); this.v.set(0, 0, 0); this.heading = heading; this.onGround = true; this.air = 0; this.ground = g; this.speed = 0;
    this.sync(0);
    return this;
  }
  // input: { mx, mz } where to go (world xz, length 0..1: how far the stick is pushed), run (bool), jump (bool)
  // (as trafficK.js asks after today's)
  put() {} look() {} get K() { return { knock: (hit) => this.knock(hit, this.env, this.world), push: (x, z) => { const p = new THREE.Vector3(x, 0, z); this.x.add(p); this.slideOff(p); } }; }
  step(dt, input, env, world) { this.env = env; this.world = world; if (this.down) return this.stepDown(dt); stepFoot(this, dt, input, env, world); this.sync(dt); }
  // knocked over (a car, vehicles.js contacts): hit as Ragdoll's. The figure tumbles, lies a moment and gets up; till
  // then step() is the ragdoll's and the feet (x, what the camera follows) go along with the body. false: no figure, or down already
  knock(hit, env, world) {
    if (this.down || !this.figure) return false;
    this.figure.updateWorldMatrix(true, true);
    this.down = new Ragdoll(this.rig, hit, { ac: this.vehicle, env, world });
    this.v.set(0, 0, 0); this.speed = 0; return true;
  }
  stepDown(dt) {
    const rd = this.down, up = !rd.update(dt), r = this.root;
    if (up) { rd.dispose(); this.down = null; this.x.copy(r.position); this.heading = r.rotation.y; this.v.set(0, 0, 0); this.onGround = true; this.air = 0; this.phase = 0; this.speed = 0; return; }
    const P = rd.pelvis, k = 1 - Math.exp(-dt * 8); // (the pelvis while it tumbles and lies; standing up, the feet where it stands)
    if (rd.state === 'rise') this.x.lerp(r.position, k); else this.x.lerp((this._dn ||= new THREE.Vector3()).set(P.x, P.y - 0.9, P.z), k);
  }
  slideOff(p) { const l = p.length(); if (l < 1e-6) return; const nx = p.x / l, nz = p.z / l, d = this.v.x * nx + this.v.z * nz; if (d < 0) { this.v.x -= d * nx; this.v.z -= d * nz; } this.blocked++; }
  // the figure: where the feet are, facing the heading, its gait from how far the feet have gone
  sync(dt) {
    const sp = Math.hypot(this.v.x, this.v.z); this.speed = sp;
    const stride = this.rig ? this.rig.stride(sp) * this.scale : (0.9 + 0.42 * sp) * Math.min(1, sp / 0.5); // (m a whole stride: the gait's own, so the feet don't slide)
    if (this.onGround && sp > 0.05 && stride > 1e-3) this.phase = (this.phase + (sp * dt) / stride) % 1;
    else if (sp <= 0.05) { const to = this.phase < 0.25 ? 0 : this.phase < 0.75 ? 0.5 : 1; this.phase += (to - this.phase) * Math.min(1, dt * 6); this.phase %= 1; } // (coming to a stop: feet together)
    this.root.position.copy(this.x); this.root.rotation.set(0, this.heading, 0);
    this.rig?.walk({ phase: this.phase, stride: stride / this.scale, speed: sp, air: this.air }); // (stride in the rig's units)
  }
  dispose() { this.down?.dispose(); this.down = null; this.root.removeFromParent(); this.rig?.end(); this.figure = null; this.rig = null; this.vehicle = null; }
}

// ---- the crowd's: C, a Crowd (crowd.js); its people hit and put back through the module as CrowdK did
const MET = 13, MAX_FALLERS = 6, MARK = { head: 'bare', glasses: false, suit: 0xff0000, suit2: 0x00ff00, boot: 0x0000ff, trim: 0x2a2c2e };
const met = (K, p) => { const n = answer(K.E)[0], d = doubles(K.E, p >>> 0, n * MET), out = []; for (let k = 0; k < n; k++) { const a = d.subarray(k * MET); out.push({ plot: a[0], i: a[1], x: a[2], y: a[3], z: a[4], yaw: a[5], sp: a[6], h: a[7], ph: a[8], wears: [a[9], a[10], a[11], a[12]] }); } return out; };
const hits = (K, t, ac, w) => { const E = K.E; E.areset(); return met(K, ac ? E.crHits(K.p, t, bodyIn(E, ac), ac.radius, 0, 0, 0) : E.crHits(K.p, t, 0, 0, w.x.x, w.x.y, w.x.z)); };
export class People {
  constructor(C, w) { this.C = C; this.w = w; this.fallers = []; }
  knock(o, hit, ac, env) {
    if (this.fallers.length >= MAX_FALLERS) return false;
    const w = new Walker({ outfit: 'light', colors: MARK, seed: 0, tall: o.h }); w.rig.wears(...o.wears);
    w.root.position.set(o.x, o.y, o.z); w.root.rotation.set(0, o.yaw + Math.PI, 0); w.rig.walk({ phase: o.ph, speed: o.sp });
    this.w.group.addMoving(w.root); this.C.k.hide(o); // (out of the crowd while down)
    this.fallers.push({ o, w, rd: new Ragdoll(w.rig, hit, { ac, env, world: this.w }) }); return true;
  }
  people(dt, { ac = null, walker = null, env } = {}) {
    if (!this.C.on) return 0;
    let n = 0; const K = this.C.K();
    if (ac && !ac.dead && ac.v.length() > 2) for (const o of hits(K, this.C.t, ac)) if (this.knock(o, { v: ac.v.clone().clampLength(0, 20), /* (a plane's 100 m/s would throw someone out of sight) */ y: o.y + Math.min(1.2, 0.5 + Math.max(0, ac.x.y - o.y) * 0.5), hop: 1.5 + Math.min(3, ac.v.length() * 0.15) }, ac, env)) n++;
    if (walker && walker.speed > 3.6) for (const o of hits(K, this.C.t, null, walker)) if (this.knock(o, { v: walker.v.clone().multiplyScalar(0.8), y: o.y + 1.1, hop: 1.2 }, null, env)) n++; // (running into someone knocks them down; walking, you bump them aside: kern/people.h collide)
    for (let k = this.fallers.length - 1; k >= 0; k--) {
      const fl = this.fallers[k], r = fl.w.root; if (fl.rd.update(dt)) continue;
      K.show(fl.o, [r.position.x, r.position.y, r.position.z, r.rotation.y, this.C.t]); fl.rd.dispose(); fl.w.dispose(); this.fallers.splice(k, 1); // (up again: back into the crowd where they stood up, walking on the way they face)
    }
    return n;
  }
  standAllUp() { for (const fl of this.fallers) { this.C.k.show(fl.o); fl.w.dispose(); fl.rd.dispose(); } this.fallers.length = 0; }
}

// ---- main.js's. f: { ac, env, world, walker, onFoot, effects, traffic, people }; what it did to the page goes through `page`: { rig, audio, log, fixed, hint }
const REPAIR_S = 1.6, _v = new THREE.Vector3();
export function on(page) {
  const { rig, audio } = page, bbox = { log: page.log };
function canGetOut(ac) { return !ac.dead && ac.v.length() < 1.5 && (ac.onGround || ac.isBoat); }
function outSpot(f, dt) {
  if (!canGetOut(f.ac)) { f.spot = null; f.spotT = 0; return null; }
  if ((f.spotT = (f.spotT || 0) - dt) <= 0) { f.spotT = 0.25; f.spot = exitSpot(f.ac, f.env, f.world); }
  return f.spot;
}
function canRepair(f) {
  const ac = f.ac, w = f.walker; if (!f.onFoot || !w || w.down || f.repairT > 0 || !ac.damaged) return false;
  if (reach(ac, w.x) > WALK.reach) return false;
  const dx = ac.x.x - w.x.x, dz = ac.x.z - w.x.z, d = Math.hypot(dx, dz);
  return d < 0.5 || (-Math.sin(w.heading) * dx - Math.cos(w.heading) * dz) / d > 0.3; // (facing it: within ~70 degrees of its middle)
}
function stepRepair(f, dt) {
  const w = f.walker, ac = f.ac;
  if (ac.dead || !f.onFoot) { f.repairT = 0; return; }
  f.repairT -= dt; f.repairTick -= dt;
  const fx = -Math.sin(w.heading), fz = -Math.cos(w.heading);
  if (f.repairTick <= 0) { f.repairTick = 0.28; f.effects.sparks(_v.set(w.x.x + fx * 0.7, w.x.y + 0.9, w.x.z + fz * 0.7), ac.v, 6); audio.play(Math.random() < 0.5 ? 'rotate' : 'move'); }
  if (f.repairT > 0) return;
  f.repairT = 0;
  page.fixed();
}
function stepWalker(f, c, dt) {
  if (f.repairT > 0) { c = {}; f.jump = false; } // (busy repairing: standing still)
  const w = f.walker, yaw = rig.walkYawNow(), fx = -Math.sin(yaw), fz = -Math.cos(yaw); // (the camera looks along -z at heading 0)
  const x0 = w.x.x, z0 = w.x.z, sx = c.walkX || 0, sy = c.walkY || 0; rig.walkSide = Math.hypot(sx, sy) > 0.05 ? Math.abs(sx) / Math.hypot(sx, sy) : 0;
  w.step(dt, { mx: fx * (c.walkY || 0) - fz * (c.walkX || 0), mz: fz * (c.walkY || 0) + fx * (c.walkX || 0), run: !!c.run, jump: !!f.jump }, f.env, f.world);
  f.jump = false; f.walked = (f.walked || 0) + Math.hypot(w.x.x - x0, w.x.z - z0);
  // a footstep each time a foot is planted (the gait's phase passing 0 and 0.5), and on landing
  const ph = w.phase, was = f.stepPh ?? ph; f.stepPh = ph;
  const crossed = w.onGround && w.speed > 0.4 && ((was < 0.5 && ph >= 0.5) || ph < was);
  if (crossed || (w.onGround && f.wasAir)) { const p = w.x.clone(); p.soft = /grass|sand|snow|dirt/.test(w.ground?.type || ''); audio.play('step', f.wasAir ? 1.4 : 0.5 + w.speed / 6, p); }
  f.wasAir = !w.onGround && w.air > 0.3;
}

function stepPeople(f, c, dt) {
  const { ac, world } = f; if (f.onFoot) stepWalker(f, c, dt); if (f.repairT > 0) stepRepair(f, dt);
  if (f.people?.people(dt, { ac: f.onFoot ? null : ac, walker: f.onFoot ? f.walker : null, env: f.env })) { // (people knocked over by the vehicle or the walker; the knocked ones' ragdolls: crowd.js)
    audio.play('impact', f.onFoot ? 0.15 : 0.3, (f.onFoot ? f.walker.x : ac.x).clone()); if (!f.onFoot) ac.v.multiplyScalar(0.99);
  }
}
function meetTraffic(f, dt) {
  if (!f.onFoot) return; const T = f.traffic.vehicles.contacts(dt, { ac: f.ac, walker: f.walker, env: f.env });
  if (T.bump > 1) { audio.play('impact', Math.min(0.6, 0.1 + T.bump / 40), f.ac.x.clone()); bbox.log('hit', `traffic car at ${T.bump.toFixed(1)} m/s`); }
  if (T.knocked) { audio.play('impact', 0.3, f.walker.x.clone()); rig.shake(0.3); bbox.log('foot', 'knocked over by a car'); }
}
  return { canRepair, outSpot, fix(f) { f.repairT = REPAIR_S; f.repairTick = 0; }, step(f, c, h, parts) { for (let k = 1; k <= parts; k++) { stepPeople(f, c, h); meetTraffic(f, h); } },
    near: (f) => !f.ac.dead && !f.walker.down && reach(f.ac, f.walker.x) < WALK.reach, camera: (f, dt) => rig.updateWalk(dt, f.walker, f.world, f.env, f.ac.dead ? null : f.ac) };
}

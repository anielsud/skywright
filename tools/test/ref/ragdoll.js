// As JavaScript, before it was compiled (kern/people.h): what tools/test/peoplek.js checks that against.
// Ragdolls (#625): a person knocked over by a vehicle tumbles, comes to rest, lies a moment and gets back up. The body is
// the crew rig's (crew.js: the same figure the walker and the pilots are), driven here instead of by its gait.
//
// The physics: 17 points at the body's joints (pelvis, neck, head, shoulders, elbows, wrists, hips, knees, ankles, toes),
// moved by Verlet integration under gravity, held at their distances by constraints along the bones and across the
// torso (so it stays a body, not a string of beads), kept from folding past a straight elbow or knee the wrong way by
// minimum distances, pushed out of the ground (with friction), building and tunnel boxes, and a vehicle's parts. A hit
// sets the points moving with the vehicle (the ones at the bumper's height most: the legs are swept and the body tips
// over), plus a hop up. Each frame the points are turned back into the rig's bones: each segment along its two joints,
// each limb framed in the plane it bends in, as the rig frames its own limbs.
//
// Getting up: once the points have been still for a moment it lies there, then the figure is stood up where its pelvis
// is, facing along the line from its pelvis to its head (people stand up that way), blending from how it lay to standing.
// Everything is in world space except the bones, which are in the figure's own (rig) space: figure.matrixWorld between.
import * as THREE from 'three';
import { groundBelow, pushOutOfVehicle } from './walker.js';

const J = { pelvis: 0, neck: 1, head: 2, shR: 3, elR: 4, wrR: 5, shL: 6, elL: 7, wrL: 8, hipR: 9, knR: 10, anR: 11, toeR: 12, hipL: 13, knL: 14, anL: 15, toeL: 16 };
const NJ = 17, RAD = [0.12, 0.1, 0.12, 0.08, 0.06, 0.05, 0.08, 0.06, 0.05, 0.09, 0.07, 0.06, 0.04, 0.09, 0.07, 0.06, 0.04]; // (m: each point's size against the ground)
// distance constraints: [a, b] along the bones and across the torso and head
const LINKS = [['pelvis', 'neck'], ['neck', 'head'], ['neck', 'shR'], ['neck', 'shL'], ['shR', 'shL'], ['pelvis', 'hipR'], ['pelvis', 'hipL'], ['hipR', 'hipL'],
  ['hipR', 'shR'], ['hipL', 'shL'], ['hipR', 'shL'], ['hipL', 'shR'], ['shR', 'head'], ['shL', 'head'], ['pelvis', 'head'],
  ['shR', 'elR'], ['elR', 'wrR'], ['shL', 'elL'], ['elL', 'wrL'], ['hipR', 'knR'], ['knR', 'anR'], ['anR', 'toeR'], ['knR', 'toeR'], ['hipL', 'knL'], ['knL', 'anL'], ['anL', 'toeL'], ['knL', 'toeL']].map(([a, b]) => [J[a], J[b]]);
// joints that mustn't close up past a limit: [a, middle, b, fraction of a-middle-b straight]: elbows and knees bend only
// so far, and a hip can't fold the thigh into the chest
const MINS = [['shR', 'elR', 'wrR', 0.45], ['shL', 'elL', 'wrL', 0.45], ['hipR', 'knR', 'anR', 0.4], ['hipL', 'knL', 'anL', 0.4], ['neck', 'hipR', 'knR', 0.55], ['neck', 'hipL', 'knL', 0.55]].map(([a, m, b, f]) => [J[a], J[m], J[b], f]);
// a little muscle tone: weak springs back towards the standing distances across the joints, so a body falls limp but
// sprawls instead of folding up into a ball (elbows, knees, hips, and the legs against the shoulders)
const TONE = [['shR', 'wrR'], ['shL', 'wrL'], ['hipR', 'anR'], ['hipL', 'anL'], ['neck', 'knR'], ['neck', 'knL'], ['shR', 'anR'], ['shL', 'anL']].map(([a, b]) => [J[a], J[b]]), TONE_K = 0.035;
const G = 9.81, HZ = 120, ITER = 10;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _mi = new THREE.Matrix4();

// the joints of a figure as posed now, world space (B: crew.js BONES, D: its rig's dimensions)
export function jointsOf(fig, rig, B, out = Array.from({ length: NJ }, () => new THREE.Vector3())) {
  fig.updateWorldMatrix(true, true); const M = fig.matrixWorld, p = rig.p, q = rig.q, D = rig.D, L = D.thigh + D.shin, Y = (i, len) => _a.set(0, len, 0).applyQuaternion(q[i]).add(p[i]);
  out[J.pelvis].copy(p[B.hips]); out[J.neck].copy(p[B.head]); out[J.head].copy(Y(B.head, 0.24));
  out[J.shR].copy(p[B.uArmR]); out[J.elR].copy(p[B.fArmR]); out[J.wrR].copy(p[B.handR]); out[J.shL].copy(p[B.uArmL]); out[J.elL].copy(p[B.fArmL]); out[J.wrL].copy(p[B.handL]);
  out[J.hipR].copy(p[B.thighR]); out[J.knR].copy(p[B.shinR]); out[J.anR].copy(p[B.pedR]); out[J.toeR].copy(Y(B.pedR, (0.16 * L) / 0.9));
  out[J.hipL].copy(p[B.thighL]); out[J.knL].copy(p[B.shinL]); out[J.anL].copy(p[B.pedL]); out[J.toeL].copy(Y(B.pedL, (0.16 * L) / 0.9));
  for (const v of out) v.applyMatrix4(M);
  return out;
}
// joints (rig space) -> the rig's bone positions and rotations (p, q arrays, written in place)
function bonesFrom(P, B, p, q) {
  const basis = (y, x, out) => { const Yv = _a.copy(y).normalize(), X = _b.copy(x).addScaledVector(Yv, -x.dot(Yv)); if (X.lengthSq() < 1e-8) X.set(1, 0, 0).addScaledVector(Yv, -Yv.x); X.normalize(); return out.setFromRotationMatrix(_m.makeBasis(X, Yv, _c.crossVectors(X, Yv))); };
  const sub = (a, b) => P[a].clone().sub(P[b]);
  const across = sub(J.hipR, J.hipL), shAcross = sub(J.shR, J.shL), up = sub(J.neck, J.pelvis);
  p[B.hips].copy(P[J.pelvis]); basis(up, across, q[B.hips]);
  basis(up, shAcross, q[B.spine]); p[B.spine].copy(P[J.pelvis]).addScaledVector(up.clone().normalize(), 0.03);
  p[B.head].copy(P[J.neck]); basis(sub(J.head, J.neck), shAcross, q[B.head]);
  // a limb S-E-T: both bones framed from the plane it bends in (crew.js Rig.pose's limb: side +1 legs, -1 arms)
  const limb = (S, E, T, iu, il, side, hint) => {
    const d = P[T].clone().sub(P[S]).normalize(), e = P[E].clone().sub(P[S]); let pole = e.addScaledVector(d, -e.dot(d));
    if (pole.lengthSq() < 1e-6) pole = hint.clone().addScaledVector(d, -hint.dot(d)); pole.normalize();
    const N = new THREE.Vector3().crossVectors(pole, d).multiplyScalar(side).normalize();
    const fr = (dir, out) => { const y = dir.normalize(), z = new THREE.Vector3().crossVectors(N, y).normalize(); return out.setFromRotationMatrix(_m.makeBasis(new THREE.Vector3().crossVectors(y, z), y, z)); };
    p[iu].copy(P[S]); fr(P[E].clone().sub(P[S]), q[iu]); p[il].copy(P[E]); fr(P[T].clone().sub(P[E]), q[il]);
  };
  const fwd = new THREE.Vector3().crossVectors(across, up).normalize(); // (the body's front: -Z of the hips' frame is forward, so X x Y = +Z = back; front = -that)
  limb(J.hipR, J.knR, J.anR, B.thighR, B.shinR, 1, fwd.clone().negate()); limb(J.hipL, J.knL, J.anL, B.thighL, B.shinL, 1, fwd.clone().negate());
  limb(J.shR, J.elR, J.wrR, B.uArmR, B.fArmR, -1, fwd); limb(J.shL, J.elL, J.wrL, B.uArmL, B.fArmL, -1, fwd);
  p[B.handR].copy(P[J.wrR]); q[B.handR].copy(q[B.fArmR]); p[B.handL].copy(P[J.wrL]); q[B.handL].copy(q[B.fArmL]);
  for (const [an, toe, kn, ib] of [[J.anR, J.toeR, J.knR, B.pedR], [J.anL, J.toeL, J.knL, B.pedL]]) { p[ib].copy(P[an]); const y = sub(toe, an).normalize(), z = sub(kn, an); z.addScaledVector(y, -z.dot(y)).normalize(); q[ib].setFromRotationMatrix(_m.makeBasis(new THREE.Vector3().crossVectors(y, z), y, z)); }
}

export class Ragdoll {
  // fig: a crew figure on foot (buildCrew stand); R: its crewRig; B: crew.js BONES. hit: { v (the vehicle's velocity at
  // the hit, world), y (the height of the hit, world), hop (m/s up) }; ac: the vehicle (kept out of it), env / world as the walker's
  constructor(fig, R, B, hit, { ac = null, env, world = null } = {}) {
    this.fig = fig; this.R = R; this.B = B; this.ac = ac; this.env = env; this.world = world;
    this.x = jointsOf(fig, R.rig, B); this.prev = this.x.map((v) => v.clone());
    this.len = LINKS.map(([a, b]) => this.x[a].distanceTo(this.x[b]));
    this.tone = TONE.map(([a, b]) => this.x[a].distanceTo(this.x[b]));
    this.min = MINS.map(([a, m, b, f]) => (this.x[a].distanceTo(this.x[m]) + this.x[m].distanceTo(this.x[b])) * f);
    const v = hit.v.clone(), hop = hit.hop ?? 2.5, yh = hit.y ?? this.x[J.pelvis].y - 0.4, h = 1 / HZ;
    for (let i = 0; i < NJ; i++) { const k = 0.8 + 0.4 * Math.max(0, 1 - Math.abs(this.x[i].y - yh) / 1.6); this.prev[i].copy(this.x[i]).addScaledVector(v, -k * h).add(_a.set(0, -hop * h, 0)); }
    this.state = 'fly'; this.t = 0; this.still = 0; this.acc = 0; this.P = Array.from({ length: NJ }, () => new THREE.Vector3());
  }
  // one frame: physics while it tumbles, then lying, then getting up. Returns false once it's standing again.
  update(dt) {
    this.t += dt;
    if (this.state === 'fly') {
      this.acc += Math.min(dt, 0.1); let moved = 0;
      while (this.acc >= 1 / HZ) { this.acc -= 1 / HZ; moved = Math.max(moved, this.substep(1 / HZ)); }
      this.still = moved * HZ < 0.3 ? this.still + dt : 0;
      if (this.still > 0.5 || this.t > 10) { this.state = 'lie'; this.t = 0; }
      this.draw();
    } else if (this.state === 'lie') { if (this.t > 1.2) this.beginRise(); }
    else if (this.state === 'rise') {
      // lying -> crouched (hips down by the heels) -> standing
      const u = Math.min(1, this.t / 1.4), sm = (x) => x * x * (3 - 2 * x), a = sm(Math.min(1, u / 0.5)), b = sm(Math.max(0, (u - 0.5) / 0.5));
      for (let i = 0; i < NJ; i++) this.P[i].copy(this.from[i]).lerp(this.mid[i], a).lerp(this.to[i], b);
      this.draw(this.P);
      if (u >= 1) { this.state = 'done'; return false; }
    } else return false;
    return true;
  }
  substep(h) {
    const X = this.x, Pv = this.prev; let moved = 0;
    for (let i = 0; i < NJ; i++) { const x = X[i], p = Pv[i]; _a.copy(x).sub(p).multiplyScalar(0.998); p.copy(x); x.add(_a); x.y -= G * h * h; }
    // what each point might touch, looked up once a step (the ground's height, the walls near it): the passes below reuse it
    for (let i = 0; i < NJ; i++) this.look(i);
    for (let it = 0; it < ITER; it++) {
      LINKS.forEach(([a, b], k) => this.hold(a, b, this.len[k], 0));
      MINS.forEach(([a, , b], k) => this.hold(a, b, this.min[k], 1));
      TONE.forEach(([a, b], k) => this.hold(a, b, this.tone[k], 2));
      for (let i = 0; i < NJ; i++) this.collide(i);
    }
    for (let i = 0; i < NJ; i++) moved = Math.max(moved, X[i].distanceTo(Pv[i]));
    return moved;
  }
  // keep two points at a distance (mode 0: exactly; 1: at least; 2: a weak pull towards it, the muscle tone)
  hold(a, b, L, mode) {
    const A = this.x[a], Bp = this.x[b], d = _a.copy(Bp).sub(A), l = d.length(); if (l < 1e-6) return;
    if (mode === 1 && l >= L) return;
    const k = (l - L) / l * 0.5 * (mode === 2 ? TONE_K : 1); A.addScaledVector(d, k); Bp.addScaledVector(d, -k);
  }
  look(i) {
    const x = this.x[i], env = this.env, g = groundBelow(env, x.x, x.z, x.y + 0.5);
    (this.floor ||= new Float32Array(NJ))[i] = (g.type === 'water' ? g.h - 0.3 : g.h) + RAD[i];
    const W = ((this.walls ||= [])[i] ||= []); if (env.walls) env.walls(x.x, x.z, RAD[i] + 1, W); else W.length = 0;
  }
  collide(i) {
    const x = this.x[i], p = this.prev[i], r = RAD[i], env = this.env;
    // the ground: no lower than its surface; sliding along it loses most of its speed (friction)
    const floor = this.floor[i];
    if (x.y < floor) { x.y = floor; p.y = Math.max(p.y, x.y - 0.002); p.x = x.x - (x.x - p.x) * 0.55; p.z = x.z - (x.z - p.z) * 0.55; }
    // building walls (with their knocked-in holes) and tunnel walls: out of their boxes, sideways
    for (const B of this.walls[i]) {
      if (x.y < B.y0 - 2.5 || x.y > B.y1 + r) continue;
      const dx = x.x - B.x, dz = x.z - B.z, u = dx * B.ux + dz * B.uz, v = -dx * B.uz + dz * B.ux, eu = B.hl + r - Math.abs(u), ev = B.hw + r - Math.abs(v);
      if (eu <= 0 || ev <= 0 || (B.e && env.wallPass?.(B.e, x))) continue;
      if (eu < ev) { const s = Math.sign(u) || 1; x.x += B.ux * eu * s; x.z += B.uz * eu * s; } else { const s = Math.sign(v) || 1; x.x += -B.uz * ev * s; x.z += B.ux * ev * s; }
    }
    if (this.ac && !this.ac.dead) pushOutOfVehicle(this.ac, x, r);
  }
  // the bones from the points (or from given ones), into the figure
  draw(P = this.x) {
    this.fig.updateWorldMatrix(true, true); _mi.copy(this.fig.matrixWorld).invert(); // (with its parents: the walker's root may have moved since the last render)
    const L = P.map((v) => v.clone().applyMatrix4(_mi)), rig = this.R.rig;
    bonesFrom(L, this.B, rig.p, rig.q); this.R.setBones(rig.p, rig.q);
  }
  // stand up where the pelvis lies, facing from the pelvis towards the head; blend from lying to standing
  beginRise() {
    const X = this.x, root = this.fig.parent, pel = X[J.pelvis], hd = X[J.head], dir = _a.copy(hd).sub(pel).setY(0);
    const heading = dir.lengthSq() > 1e-4 ? Math.atan2(-dir.x, -dir.z) : root.rotation.y;
    const g = groundBelow(this.env, pel.x, pel.z, pel.y + 1);
    root.position.set(pel.x, g.type === 'water' ? g.h : g.h, pel.z); root.rotation.set(0, heading, 0);
    this.from = X.map((v) => v.clone());
    this.R.walk({ phase: 0, speed: 0, sit: 1 }); this.mid = jointsOf(this.fig, this.R.rig, this.B); // (crouched: the sitting pose with no seat)
    this.R.walk({ phase: 0, speed: 0 }); this.to = jointsOf(this.fig, this.R.rig, this.B);
    this.heading = heading; this.state = 'rise'; this.t = 0;
  }
  // how far the body's links are from their lengths: { share: the largest fraction, m: the most in metres, link } (tests)
  stretch() { const r = { share: 0, m: 0, link: '' }; LINKS.forEach(([a, b], k) => { const d = Math.abs(this.x[a].distanceTo(this.x[b]) - this.len[k]); if (d / this.len[k] > r.share) { r.share = d / this.len[k]; r.link = `${a}-${b}`; } r.m = Math.max(r.m, d); }); return r; }
  get standing() { return this.state === 'done'; }
}

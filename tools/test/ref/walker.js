// As JavaScript, before it was compiled (kern/people.h): what tools/test/peoplek.js checks that against.
// On foot (#620): the pilot out of the vehicle, walking and running about the place, and the rules for getting out of a
// vehicle and back in. One person: the crew's own figure (crew.js buildCrew with stand: the same body, outfit and
// colours as in the seat), posed by the rig's gait (Rig.standFrame) from how far the feet have gone.
//
// Physics: a vertical capsule (WALK.radius) whose feet are at x. Each step the walk speed is eased towards what the
// stick asks for, the capsule is moved and pushed out of what's solid at body height (building boxes with their
// knocked-in holes, tunnel walls, tree trunks, the parked vehicle's parts), and the feet are put on the ground under it:
// the terrain, the baked layout's streets and decks, and built structures (ramps, docks: collide.js groundUnder). A rise
// more than a step high or too steep to climb, and water (no swimming yet), stop the walker like a wall. Off an edge it
// falls and lands. Everything the walker reads is env (main.js's flight env) and the World, so it runs in Node.
//
// Getting out (exitSpot): from beside the crewed part (the cockpit, a car's body), outward to the left, then the right,
// behind and in front, the first spot clear of every part of the vehicle at body height, on dry ground near the
// vehicle's own level and out of any building or tree. None: no getting out there. Getting in (reach): within
// WALK.reach of the vehicle's parts.
import * as THREE from 'three';
import { OldHits } from './hits.js';
import { buildCrew, BONES } from './people.js';
import { Ragdoll } from './ragdoll.js';
import { groundUnder } from '../../../src/collide.js';

export const WALK = {
  walk: 1.6, run: 4.8, // m/s at full stick: walking, running
  accel: 9, airAccel: 2, // m/s² towards the wanted speed: on the ground, in the air
  turn: 9, // rad/s the body turns towards where it's going
  radius: 0.3, height: 1.75, // the capsule (m)
  stepUp: 0.45, stepDown: 0.5, // a rise walked up, a drop stepped down without falling (m)
  slope: 0.62, // steepest walkable ground: its normal's up component (about 52 degrees)
  jump: 4.2, g: 9.81,
  reach: 2.5, // m from the vehicle's parts to get in
  tall: 1.78, // m, the figure's height in its shoes (the crew rig is in its own units: a cockpit scales its crew to fit)
};
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _push = new THREE.Vector3(), _top = new THREE.Vector3(), _q = new THREE.Quaternion();
// heights up the body (m above the feet) tested against the vehicle's parts: close enough that no part (a wing's edge,
// a tail) fits between two of them
const BODY_Y = Array.from({ length: 9 }, (_, i) => 0.3 + i * 0.18);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// The ground under feet at (x, z) from a little above y: { h, n, type } (water is type 'water' at its surface)
export function groundBelow(env, x, z, y) {
  _top.set(x, y + WALK.stepUp + 0.3, z);
  const g = groundUnder(env, _top, DOWN, WALK.stepUp + WALK.stepDown + 2);
  return { h: g.stunt ? _top.y - g.d : g.h, n: g.n, type: g.type };
}

// The vehicle's parts as boxes in its own frame (alive parts' hull points; a wheel's whole tyre), for blocking and reach
function partBoxes(ac) {
  const key = ac.parts.reduce((n, p) => n + (p.alive ? 1 : 0), 0);
  if (ac._walkBoxes?.key === key) return ac._walkBoxes.list;
  const list = [];
  for (const p of ac.parts) {
    if (!p.alive) continue;
    const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
    for (const h of p.hull) { lo.min(h); hi.max(h); }
    if (p.gear) for (const w of p.gear.wheels) for (const s of [-1, 1]) { _a.copy(w.top).addScaledVector(w.dir, w.len).add(_b.set(0, s * w.r, s * w.r)); lo.min(_a); hi.max(_a); lo.min(w.top); hi.max(w.top); }
    if (Number.isFinite(lo.x)) list.push({ lo, hi, cat: p.d.cat, centre: p.center });
  }
  ac._walkBoxes = { key, list };
  return list;
}
// a world point in the vehicle's frame
const toBody = (ac, p, out) => out.copy(p).sub(ac.x).applyQuaternion(_q.copy(ac.q).invert());
// How far a world point is outside the box b (in the vehicle's frame), 0 inside
function boxDist(b, P) {
  const dx = Math.max(b.lo.x - P.x, 0, P.x - b.hi.x), dy = Math.max(b.lo.y - P.y, 0, P.y - b.hi.y), dz = Math.max(b.lo.z - P.z, 0, P.z - b.hi.z);
  return Math.hypot(dx, dy, dz);
}
// Is a person standing with feet at f clear of the vehicle's parts (by margin m)?
function clearOfVehicle(ac, f, m = WALK.radius) {
  const boxes = partBoxes(ac), P = new THREE.Vector3();
  for (const y of BODY_Y) { toBody(ac, _b.set(f.x, f.y + y, f.z), P); for (const b of boxes) if (boxDist(b, P) < m) return false; }
  return true;
}
// How far the walker at f is from the vehicle (its nearest part, at body height): getting in is within WALK.reach
export function reach(ac, f) {
  const boxes = partBoxes(ac), P = new THREE.Vector3(); let d = Infinity;
  for (const y of BODY_Y) { toBody(ac, _b.set(f.x, f.y + y, f.z), P); for (const b of boxes) d = Math.min(d, boxDist(b, P)); }
  return d;
}

// How deep a person with feet at f is in the vehicle's parts: the most any height up the body is inside a part's box
// widened by the body's radius r, sideways (in the vehicle's frame). 0: clear (tests)
export function bodyOverlap(ac, f, r = WALK.radius) {
  const boxes = partBoxes(ac), P = new THREE.Vector3(); let o = 0;
  for (const y of BODY_Y) {
    toBody(ac, _b.set(f.x, f.y + y, f.z), P);
    for (const b of boxes) { if (P.y < b.lo.y || P.y > b.hi.y) continue; o = Math.max(o, Math.min(P.x - (b.lo.x - r), b.hi.x + r - P.x, P.z - (b.lo.z - r), b.hi.z + r - P.z)); }
  }
  return o;
}
// Push a point p (world, in place) of radius r out of the vehicle's parts (ragdoll.js: a knocked person landing on the
// bonnet rolls off it instead of through it): along the shortest way out of the part box it's deepest in. true if moved
export function pushOutOfVehicle(ac, p, r) {
  const boxes = partBoxes(ac), P = toBody(ac, p, new THREE.Vector3()); let best = null, bd = Infinity;
  for (const b of boxes) {
    const o = [P.x - (b.lo.x - r), b.hi.x + r - P.x, P.y - (b.lo.y - r), b.hi.y + r - P.y, P.z - (b.lo.z - r), b.hi.z + r - P.z];
    if (o.some((v) => v <= 0)) continue;
    for (let k = 0; k < 6; k++) if (k !== 2 && o[k] < bd) { bd = o[k]; best = k; } // (never out the bottom: that's between the vehicle and the ground)
  }
  if (best == null) return false;
  const d = new THREE.Vector3(); d.setComponent(best >> 1, best & 1 ? bd : -bd); // (even: out the low side, odd: the high side)
  p.add(d.applyQuaternion(ac.q)); return true;
}
// What's solid round feet f at body height: building and tunnel boxes, tree trunks. Fills `into` with
// { boxes: [...], trunks: [...] }
function solidsNear(env, world, f, r, into) {
  into.boxes = env.walls ? env.walls(f.x, f.z, r, into.boxes || []) : [];
  into.tunnel = env.tunnelWalls ? env.tunnelWalls(f.x, f.z, r, into.tunnel || []) : [];
  into.trunks = world?.flora ? OldHits.of(world).trunks(f.x, f.z, r) : [];
  return into;
}
// Push a circle of radius r at feet f (xz, in place) out of an oriented box B, if it's in it at body height: the push
// (x, z) or null
function outOfBox(env, B, f, r, out) {
  if (B.y1 < f.y + WALK.stepUp || B.y0 > f.y + WALK.height + 2.5) return null; // (stepped onto, or high overhead; New York's boxes start at the footprint's base, up to a few metres over the street)
  const dx = f.x - B.x, dz = f.z - B.z, u = dx * B.ux + dz * B.uz, v = -dx * B.uz + dz * B.ux;
  const cu = Math.max(-B.hl, Math.min(B.hl, u)), cv = Math.max(-B.hw, Math.min(B.hw, v));
  let nu = u - cu, nv = v - cv, d = Math.hypot(nu, nv), push;
  if (d > r) return null;
  if (d > 1e-6) { push = r - d; nu /= d; nv /= d; }
  else { const pu = B.hl - Math.abs(u), pv = B.hw - Math.abs(v); if (pu < pv) { nu = Math.sign(u) || 1; nv = 0; push = pu + r; } else { nu = 0; nv = Math.sign(v) || 1; push = pv + r; } } // (centre inside: out the nearest face)
  if (B.e && env.wallPass?.(B.e, _a.set(f.x, f.y + 1, f.z))) return null; // through a hole knocked in it
  return out.set((nu * B.ux - nv * B.uz) * push, 0, (nu * B.uz + nv * B.ux) * push);
}
function outOfTrunk(t, f, r, out) {
  if (f.y > t[1] + t[4] || f.y + WALK.height < t[1]) return null;
  const dx = f.x - t[0], dz = f.z - t[2], d = Math.hypot(dx, dz), R = r + t[3];
  if (d >= R) return null;
  return d > 1e-6 ? out.set((dx / d) * (R - d), 0, (dz / d) * (R - d)) : out.set(R, 0, 0);
}
// Out of the vehicle's parts: in its frame, along its own horizontal axes (x or z) whichever is the shorter way out
function outOfVehicle(ac, f, r, out) {
  const boxes = partBoxes(ac), P = new THREE.Vector3(); out.set(0, 0, 0); let hit = false;
  for (const y of BODY_Y) {
    toBody(ac, _b.set(f.x, f.y + y, f.z), P);
    for (const b of boxes) {
      if (P.y < b.lo.y - 0.1 || P.y > b.hi.y + 0.1) continue;
      const ex = Math.min(P.x - (b.lo.x - r), b.hi.x + r - P.x), ez = Math.min(P.z - (b.lo.z - r), b.hi.z + r - P.z);
      if (ex <= 0 || ez <= 0) continue;
      const loc = ex < ez ? _c.set(P.x - (b.lo.x - r) < b.hi.x + r - P.x ? -ex : ex, 0, 0) : _c.set(0, 0, P.z - (b.lo.z - r) < b.hi.z + r - P.z ? -ez : ez);
      loc.applyQuaternion(ac.q); loc.y = 0; if (loc.lengthSq() > out.lengthSq()) out.copy(loc); hit = true;
    }
  }
  return hit ? out : null;
}

export class Walker {
  // outfit / colors / seed: the crew's (crew.js OUTFITS); figure: false for physics only (tests)
  // tall: the figure's height (m; the walker's own: WALK.tall); recolor: as buildCrew's
  constructor({ outfit = 'light', colors = null, seed = 0, figure = true, tall = WALK.tall, recolor = null } = {}) {
    this.x = new THREE.Vector3(); this.v = new THREE.Vector3(); this.heading = 0; // feet; velocity; facing (0 = -z, as Aircraft.spawn)
    this.onGround = true; this.air = 0; this.phase = 0; this.speed = 0; this.ground = null;
    this.vehicle = null; // the parked vehicle (an Aircraft) it bumps into, if any
    this.solids = {}; this.blocked = 0; this.shoved = 0; this.down = null; // (down: the Ragdoll while knocked over by a car) // (scratch; how many steps this frame a wall, rise or water held it back: tests)
    this.root = new THREE.Group(); this.root.name = 'walker';
    if (figure) {
      const F = this.figure = buildCrew(outfit, 'none', { seed, colors, stand: true, recolor }); this.rig = F.userData.crewRig; this.root.add(F);
      let top = -Infinity; for (const m of F.children) if (m.isSkinnedMesh) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); top = Math.max(top, m.geometry.boundingBox.max.y); } // (rest pose: standing)
      this.scale = tall / (top - this.rig.floorY); F.scale.setScalar(this.scale); F.position.y = -this.rig.floorY * this.scale;
    }
  }
  // feet on the ground at (x, z), facing heading (from about y, for decks and tunnels: the ground under it)
  place(env, x, z, heading = 0, y = 1e4) {
    const g = groundBelow(env, x, z, y);
    this.down = null; this.x.set(x, g.h, z); this.v.set(0, 0, 0); this.heading = heading; this.onGround = true; this.air = 0; this.ground = g; this.speed = 0;
    this.sync(0);
    return this;
  }
  // in: { mx, mz } where to go (world xz, length 0..1: how far the stick is pushed), run (bool), jump (bool)
  step(dt, input, env, world) {
    if (this.down) { this.stepDown(dt); return; }
    const n = Math.max(1, Math.ceil(dt / (1 / 60))), h = dt / n;
    for (let i = 0; i < n; i++) this.substep(h, input, env, world);
    this.sync(dt);
  }
  substep(dt, input, env, world) {
    const W = WALK, x = this.x, v = this.v;
    let mx = input?.mx || 0, mz = input?.mz || 0; const m = Math.hypot(mx, mz); if (m > 1) { mx /= m; mz /= m; }
    const top = input?.run ? W.run : W.walk, wx = mx * top, wz = mz * top;
    // ease towards the wanted velocity (less grip in the air)
    const a = (this.onGround ? W.accel : W.airAccel) * dt, ex = wx - v.x, ez = wz - v.z, el = Math.hypot(ex, ez);
    if (el > a) { v.x += (ex / el) * a; v.z += (ez / el) * a; } else { v.x = wx; v.z = wz; }
    // turn to face where it's going
    if (Math.hypot(v.x, v.z) > 0.15) { const want = Math.atan2(-v.x, -v.z), d = wrapA(want - this.heading); this.heading += Math.sign(d) * Math.min(Math.abs(d), W.turn * dt); }
    if (input?.jump && this.onGround) { v.y = W.jump; this.onGround = false; }
    // move across, pushed out of what's solid
    const ox = x.x, oz = x.z;
    x.x += v.x * dt; x.z += v.z * dt;
    this.collide(env, world);
    // the ground under the new spot: too high a step, too steep, or water, and it's a wall (back to where it was)
    let g = groundBelow(env, x.x, x.z, x.y);
    const rise = g.h - x.y, steep = rise > 0.05 && g.n.y < W.slope;
    if (g.type === 'water' || (this.onGround && rise > W.stepUp) || (!this.onGround && rise > 0.05 + Math.max(0, v.y) * dt) || steep) {
      // slide along: keep whichever of the two moves on its own is allowed
      const ok = (px, pz) => { const q = groundBelow(env, px, pz, x.y), r = q.h - x.y; return q.type !== 'water' && r <= (this.onGround ? W.stepUp : 0.05) && !(r > 0.05 && q.n.y < W.slope); };
      if (ok(x.x, oz)) { x.z = oz; v.z = 0; } else if (ok(ox, x.z)) { x.x = ox; v.x = 0; } else { x.x = ox; x.z = oz; v.x = 0; v.z = 0; }
      g = groundBelow(env, x.x, x.z, x.y); this.blocked++;
    }
    // up and down: on the ground it follows it (down a step or a slope too); off it, it falls
    if (this.onGround && v.y <= 0 && g.h >= x.y - W.stepDown) { x.y = g.h; v.y = 0; }
    else {
      this.onGround = false; v.y -= W.g * dt; x.y += v.y * dt;
      if (x.y <= g.h) { x.y = g.h; v.y = 0; this.onGround = g.type !== 'water'; }
    }
    this.ground = g;
    this.air = this.onGround ? Math.max(0, this.air - dt * 6) : Math.min(1, this.air + dt * 4);
  }
  collide(env, world) {
    const r = WALK.radius, f = this.x, S = solidsNear(env, world, f, r + 1, this.solids), p = _push.set(0, 0, 0);
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const B of S.boxes) if (outOfBox(env, B, f, r, p)) { f.add(p); this.slideOff(p); moved = true; }
      for (const B of S.tunnel) if (outOfBox(env, B, f, r, p)) { f.add(p); this.slideOff(p); moved = true; }
      for (const t of S.trunks) if (outOfTrunk(t, f, r, p)) { f.add(p); this.slideOff(p); moved = true; }
      if (this.vehicle && outOfVehicle(this.vehicle, f, r, p)) { f.add(p); this.slideOff(p); moved = true; }
      // people about town (crowd.js): shoved out of the walker's way (the walker isn't held back: they are moved, all of it)
      const C = world?.crowd; if (C?.on && it === 0) for (const o of C.around(f.x, f.z, r + 0.6, this._ppl || (this._ppl = []))) {
        if (Math.abs(o.y - f.y) > 1) continue;
        const dx = f.x - o.x, dz = f.z - o.z, d = Math.hypot(dx, dz), R = r + 0.28; if (d >= R) continue;
        const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, e = R - d + 0.02;
        C.nudge(o, -nx * e, -nz * e); this.shoved++;
      }
      if (!moved) break;
    }
  }
  // knocked over (a car, vehicles.js contacts): hit as Ragdoll's. The figure tumbles, lies a moment and gets up; till
  // then step() is the ragdoll's and the feet (x, what the camera follows) go along with the body. false: no figure, or down already
  knock(hit, env, world) {
    if (this.down || !this.figure) return false;
    this.figure.updateWorldMatrix(true, true);
    this.down = new Ragdoll(this.figure, this.rig, BONES, hit, { ac: this.vehicle, env, world });
    this.v.set(0, 0, 0); this.speed = 0; return true;
  }
  stepDown(dt) {
    const rd = this.down, up = !rd.update(dt), r = this.root;
    if (up) { this.down = null; this.x.copy(r.position); this.heading = r.rotation.y; this.v.set(0, 0, 0); this.onGround = true; this.air = 0; this.phase = 0; this.speed = 0; return; }
    const P = rd.x[0], k = 1 - Math.exp(-dt * 8); // (the pelvis while it tumbles and lies; standing up, the feet where it stands)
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
  dispose() { this.root.removeFromParent(); this.figure = null; this.rig = null; this.vehicle = null; } // (the figure's geometry and materials are crew.js's shared caches)
}

// Where to get out of the vehicle ac: { x, y, z, heading } (feet on the ground), or null if there's nowhere clear.
// From beside the crewed part (its centre at body height), out along the vehicle's left, right, back and front in
// turn, the first spot clear of the vehicle's parts, out of anything solid, on dry ground that is walkable and within
// a metre and a half of the ground under the vehicle.
export function exitSpot(ac, env, world) {
  const boxes = partBoxes(ac); if (!boxes.length) return null;
  const crewed = boxes.find((b) => b.cat === 'cockpit') || boxes.find((b) => b.cat === 'car') || boxes.find((b) => b.cat === 'fuselage') || boxes[0];
  const seat = ac.worldPoint ? ac.worldPoint(crewed.centre, new THREE.Vector3()) : crewed.centre.clone().applyQuaternion(ac.q).add(ac.x);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(ac.q); fwd.y = 0; if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize();
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  let span = 0; for (const b of boxes) span = Math.max(span, b.lo.length(), b.hi.length());
  const base = groundBelow(env, ac.x.x, ac.x.z, ac.x.y).h, f = new THREE.Vector3(), w = new Walker({ figure: false });
  for (const dir of [right.clone().negate(), right, fwd.clone().negate(), fwd]) {
    for (let d = 0.6; d <= span + 2; d += 0.25) {
      const px = seat.x + dir.x * d, pz = seat.z + dir.z * d, g = groundBelow(env, px, pz, Math.max(base, seat.y));
      if (g.type === 'water' || g.n.y < WALK.slope || Math.abs(g.h - base) > 1.5) continue;
      f.set(px, g.h, pz);
      if (!clearOfVehicle(ac, f, WALK.radius + 0.1)) continue;
      // nothing solid there: the collision step leaves it where it is
      w.x.copy(f); w.collide(env, world);
      if (w.x.distanceTo(f) > 1e-3) continue;
      return { x: f.x, y: f.y, z: f.z, heading: Math.atan2(dir.x, dir.z) }; // (facing back towards the seat: the camera behind sees the walker and the vehicle)
    }
  }
  return null;
}

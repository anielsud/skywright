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
import { buildCrew } from './crew.js';
import { Ragdoll } from './ragdoll.js';
import { stepFoot, exitFrom, reachOf, groundBelow } from './peopleK.js';
export { groundBelow };

export const WALK = { // (what the game asks of it; the rest is kern/people.h's: STEP_UP, SLOPE ..., walk)
  walk: 1.6, run: 4.8, // m/s at full stick: walking, running
  radius: 0.3, // the capsule (m)
  slope: 0.62, // steepest walkable ground: its normal's up component (about 52 degrees)
  reach: 2.5, // m from the vehicle's parts to get in
  tall: 1.78, // m, the figure's height in its shoes (the crew rig is in its own units: a cockpit scales its crew to fit)
};
// How far the walker at f is from the vehicle (its nearest part, at body height): getting in is within WALK.reach
export const reach = reachOf;
// Where to get out of the vehicle ac: { x, y, z, heading } (feet on the ground), or null if there's nowhere clear
export const exitSpot = exitFrom;

export class Walker {
  // outfit / colors / seed: the crew's (crew.js OUTFITS); figure: false for physics only (tests)
  // tall: the figure's height (m; the walker's own: WALK.tall); recolor: as buildCrew's
  constructor({ outfit = 'light', colors = null, seed = 0, figure = true, tall = WALK.tall, recolor = null } = {}) {
    this.x = new THREE.Vector3(); this.v = new THREE.Vector3(); this.heading = 0; // feet; velocity; facing (0 = -z, as Aircraft.spawn)
    this.onGround = true; this.air = 0; this.phase = 0; this.speed = 0; this.ground = null;
    this.vehicle = null; // the parked vehicle (an Aircraft) it bumps into, if any
    this.blocked = 0; this.shoved = 0; this.down = null; // (down: the Ragdoll while knocked over by a car) // (how many steps a wall, rise or water held it back: tests)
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
    this.down?.dispose(); this.down = null; this.x.set(x, g.h, z); this.v.set(0, 0, 0); this.heading = heading; this.onGround = true; this.air = 0; this.ground = g; this.speed = 0;
    this.sync(0);
    return this;
  }
  // input: { mx, mz } where to go (world xz, length 0..1: how far the stick is pushed), run (bool), jump (bool)
  step(dt, input, env, world) { if (this.down) return this.stepDown(dt); stepFoot(this, dt, input, env, world); this.sync(dt); }
  // knocked over (a car, vehicles.js contacts): hit as Ragdoll's. The figure tumbles, lies a moment and gets up; till
  // then step() is the ragdoll's and the feet (x, what the camera follows) go along with the body. false: no figure, or down already
  knock(hit, env, world) {
    if (this.down || !this.figure) return false;
    this.figure.updateWorldMatrix(true, true);
    this.down = new Ragdoll(this.figure, this.rig, hit, { ac: this.vehicle, env, world });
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
  dispose() { this.down?.dispose(); this.down = null; this.root.removeFromParent(); this.figure = null; this.rig = null; this.vehicle = null; } // (the figure's geometry and materials are crew.js's shared caches)
}

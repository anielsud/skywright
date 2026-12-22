// Ragdolls (#625): a person knocked over by a vehicle tumbles, comes to rest, lies a moment and gets back up. The body is
// the crew rig's (crew.js: the same figure the walker and the pilots are), driven here instead of by its gait.
//
// The physics (compiled: kern/people.h, through peopleK.js DollK): 17 points at the body's joints (pelvis, neck, head, shoulders, elbows, wrists, hips, knees, ankles, toes),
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
import { DollK } from './peopleK.js';

export class Ragdoll {
  // fig: a crew figure on foot (buildCrew stand); R: its crewRig. hit: { v (the vehicle's velocity at the hit, world),
  // y (the height of the hit, world), hop (m/s up) }; ac: the vehicle (kept out of it), env / world as the walker's
  constructor(fig, R, hit, { ac = null, env, world = null } = {}) { this.fig = fig; this.R = R; this.ac = ac; this.env = env; this.world = world; this.K = new DollK(fig, R.rig, hit, env); }
  // one frame: physics while it tumbles, then lying, then getting up. Returns false once it's standing again.
  update(dt) {
    if (this.state === 'done') return false; const q = this.K.step(dt, this.env, this.world, this.ac);
    if (q === 2) this.beginRise(); else if (q) this.draw(); return q !== 3;
  }
  draw() { this.K.bones(); this.R.setBones(this.R.rig.p, this.R.rig.q); }
  // stand up where the pelvis lies; blend from lying to crouched (the sitting pose with no seat) to standing
  beginRise() {
    const root = this.fig.parent, [x, y, z, heading] = this.K.rise(root.rotation.y, this.env); root.position.set(x, y, z); root.rotation.set(0, heading, 0);
    this.R.walk({ phase: 0, speed: 0, sit: 1 }); this.K.pose(1); this.R.walk({ phase: 0, speed: 0 }); this.K.pose(2);
  }
  get state() { return this.K.state; }
  get pelvis() { return this.K.pelvis; }
  get standing() { return this.state === 'done'; }
  dispose() { this.K.free(); }
}

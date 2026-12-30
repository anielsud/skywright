// On foot (#620): the pilot out of the vehicle, walking and running about the place, and the rules for getting out of a
// vehicle and back in. One person: the crew's own figure (crew.js Crew.of with stand: the same body, outfit and
// colours as in the seat), posed by the rig's gait from how far the feet have gone. It is all kern/afoot.h's (Walker there),
// which a flight's frame steps itself (roundK.js); here is who it is, where the page sees and puts them, and step() for the tests.
//
// Physics (kern/people.h): a vertical capsule (WALK.radius) whose feet are at x. Each step the walk speed is eased towards what the
// stick asks for, the capsule is moved and pushed out of what's solid at body height (building boxes with their
// knocked-in holes, tunnel walls, tree trunks, the parked vehicle's parts), and the feet are put on the ground under it:
// the terrain, the squares' streets and decks, and built structures (ramps, docks: collide.js groundUnder). A rise
// more than a step high or too steep to climb stops the walker like a wall. Off an edge it falls and lands; into water it
// swims (kern/sky.h), and climbs out where the shore is low enough. Everything the walker reads is env (main.js's flight env) and the World, so it runs in Node.
//
// Knocked over (#625; a car, or by hand: knock): 17 points at the body's joints (pelvis, neck, head, shoulders, elbows, wrists,
// hips, knees, ankles, toes), moved by Verlet integration under gravity, held at their distances along the bones and across the
// torso, kept out of the ground (with friction), building and tunnel boxes, and the vehicle's parts. A hit sets them moving with
// the vehicle (the ones at the bumper's height most: the legs are swept and the body tips over), plus a hop up. Once still for a
// moment it lies there, then gets up where its pelvis is, facing along the line from its pelvis to its head.
//
// Getting out (exitSpot): from beside the crewed part (the cockpit, a car's body), outward to the left, then the right,
// behind and in front, the first spot clear of every part of the vehicle at body height, on dry ground near the
// vehicle's own level and out of any building or tree; with none, into the water. None: no getting out there. Getting in (reach): within
// WALK.reach of the vehicle's parts.
import * as THREE from 'three';
import { Crew } from './crew.js';
import { FootK, exitFrom, reachOf, groundBelow } from './peopleK.js';
export { groundBelow };

export const WALK = { // (what the game asks of it; the rest is kern/people.h's: STEP_UP, SLOPE ..., walk)
  walk: 1.6, run: 4.8, // m/s at full stick: walking, running
  radius: 0.3, // the capsule (m)
  slope: 0.62, // steepest walkable ground: its normal's up component (about 52 degrees)
  reach: 2.5, // m from the vehicle's parts to get in (kern/afoot.h AT_HAND)
  tall: 1.78, // m, the figure's height in its shoes (the crew rig is in its own units: a cockpit scales its crew to fit)
};
// How far the walker at f is from the vehicle (its nearest part, at body height): getting in is within WALK.reach
export const reach = reachOf;
// Where to get out of the vehicle ac: { x, y, z, heading } (feet on the ground), or null if there's nowhere clear
export const exitSpot = exitFrom;

export class Walker {
  // outfit / colors / seed: the crew's (kern/folk/outfit.h); figure: false for physics only (tests)
  // tall: the figure's height (m; the walker's own: WALK.tall)
  constructor({ outfit = 'light', colors = null, seed = 0, figure = true, tall = WALK.tall } = {}) {
    this.x = new THREE.Vector3(); this.v = new THREE.Vector3(); this.heading = 0; // feet; velocity; facing (0 = -z, as Aircraft.spawn)
    this.onGround = true; this.air = 0; this.phase = 0; this.speed = 0; this.ground = null;
    this.vehicle = null; // the parked vehicle (an Aircraft) it bumps into, if any
    this.blocked = 0; this.shoved = 0; // (how many steps a wall or a rise held it back: tests)
    this.down = null; // (while knocked over by a car: { state: fly, lie or rise, pelvis })
    this.walked = 0; this.fixing = 0; // m gone on foot; s of mending the vehicle left
    this.root = new THREE.Group(); this.root.name = 'walker'; this.rig = null;
    if (figure) {
      const R = this.rig = Crew.of(outfit, 'none', { seed, over: colors, stand: true }), F = this.figure = R.root; this.root.add(F);
      this.scale = tall / (R.top - R.floorY); F.scale.setScalar(this.scale); F.position.y = -R.floorY * this.scale;
    }
    this.K = new FootK(this, tall);
  }
  get p() { return this.K.p; }
  // what the page may have changed, in; and all of it out again, with the figure's place
  put() { this.K.put(); return this; }
  look() { this.K.look(); this.root.position.copy(this.K.at); this.root.rotation.set(0, this.K.turn, 0); return this; }
  // feet on the ground at (x, z), facing heading (from about y, for decks and tunnels: the ground under it)
  place(env, x, z, heading = 0, y = 1e4) { this.K.place(env, x, z, heading, y); return this.look(); }
  // input: { mx, mz } where to go (world xz, length 0..1: how far the stick is pushed), run (bool), jump (bool)
  step(dt, input, env, world) { this.put(); this.K.step(dt, input, env, world); this.look(); }
  // posed as it is now, dt on
  sync(dt) { this.put(); this.K.sync(dt); this.look(); }
  // knocked over: { v (the vehicle's velocity at the hit, world), y (the height of the hit, world; its hips' if none), hop (m/s up) }. The figure tumbles, lies a moment and gets up; till
  // then step() is the ragdoll's and the feet (x, what the camera follows) go along with the body. false: no figure, or down already
  knock(hit, env, world) { this.put(); const hurt = this.K.knock(hit, world ?? env?.world); this.look(); return hurt; }
  // the vehicle mended, for a moment (kern/afoot.h FIXING)
  fix() { this.K.fix(); this.look(); }
  dispose() { this.K.free(); this.down = null; this.root.removeFromParent(); this.rig?.end(); this.figure = null; this.rig = null; this.vehicle = null; }
}

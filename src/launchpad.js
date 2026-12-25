// Launch complex: every location has one near the airfield, where vertical launchers (rockets) start their flight.
// A raised concrete pad with a flame trench, the hangar's own launch stand and service tower (launchStand.js uprightStage,
// sized from the vehicle about to fly, or from the stock Rocket when something else flies), lightning and flood-light
// masts, a blockhouse, propellant spheres, gas bottles and a water tower.
//
// The site is found procedurally (kern/sitesBuild.h, which also makes what stands there): flat ground in the airfield's cleared zone (no trees, no real
// buildings there), clear of the runways, the apron and the airport buildings, off roads and out of water.
//
// Collision is deliberately simple (flat surfaces): ground(x, z, y) answers World.groundAt on the pad, with the stand's
// deck ring as a floor at the deck's height for anything at or above it (so a rocket rests on the ring by its fins
// while its nozzles hang in the hole; nothing of the stand reaches above the deck), the flame trench floor below the
// hole, and the slab and its ramp. The tower, masts, tanks and buildings are solid obstacles (kern/missions.h Launch.hit; kern/hits.h,
// like town buildings); that, the arm's swing and the launch's steam are kern/missions.h Launch. Everything is merged: the slab, buildings and tanks are one draw call on the airport's building
// material, the stand is a handful of meshes on cached paint materials, and the lamps join the world's night lights.
import * as THREE from 'three';
import { Place } from './place.js';
import { launchPieces } from './placeModels.js';
import { uprightStage } from './launchStand.js';
import { Built } from './built.js';
import { analyze } from './design.js';
import { WorldK } from './worldK.js';
import { KeptK } from './keptK.js';
import { launchPad, padSlab } from './sitesK.js';

export const HALF = 17; // the slab: 34 m square
const RAISE = 1.2; // slab top above the ground
const RAMP = 11, RAMP_W = 8; // access ramp on the -z side
const SPILL = 14; // concrete spillway beyond the trench exit (+z side)
const SITE = 56; // the whole complex fits in this radius (kern/missions.h SITE)
const PAD = { HALF, RAISE, SPILL, SITE, RAMP, RAMP_W }; // (the slab and ramp: built by kern/sitesBuild.h, stood on by kern/world.h padAt)
const PUFF = 15; // (numbers a puff of steam: Launch::Puff)
const UP = new THREE.Vector3(0, 1, 0);
// the stock Rocket's standFit (launchStand.js), as measured from the built one: tools/test/vehiclek.js says what to write here when it changes
export const STOCK_FIT = { c: { x: 2.220446049250313e-16, z: 8.881784197001252e-16 }, Rf: 3.1879999399185177, yRest: -5.029999984524137, y0: -5.029999984524137, y1: 7.199999809265137, reach: 4.079059915313288 };

export class LaunchPad {
  // Where the complex goes (the flattest clear spot in the airfield's cleared zone) and what stands there, made once per world: kern/sitesBuild.h sbPad
  constructor(world) {
    this.world = world; this.dims = PAD;
    this.stand = null; this.info = null;
    this.group = new Place('pad'); world.group.add(this.group);
    const K = WorldK.of(world); this.S = new KeptK(K, K.E.lpSize());
    const r = launchPad(world, this.S.p, PAD, launchPieces(), (Math.random() * 4294967296) >>> 0);
    for (const k of ['x', 'z', 'yaw', 'cs', 'sn', 'lo', 'g0', 'top', 'floorY', 'solids']) this[k] = r[k]; // (the trench, local +z, points away from the airfield)
    const shell = new THREE.Mesh(r.shell, this.mat); shell.castShadow = shell.receiveShadow = true; this.group.add(shell);
    const [lamps, lampCol] = r.lamps; if (lamps.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(lamps, 3)); g.setAttribute('color', new THREE.BufferAttribute(lampCol, 3));
      this.group.add(new THREE.Points(g, world.lightsMat));
    }
  }
  toWorld(lx, lz, out = new THREE.Vector3()) { return out.set(this.x + lx * this.cs + lz * this.sn, 0, this.z - lx * this.sn + lz * this.cs); }
  toLocal(x, z) { const dx = x - this.x, dz = z - this.z; return [dx * this.cs - dz * this.sn, dx * this.sn + dz * this.cs]; }
  get mat() { return this.world.windowMats[0]; } // the airport's building material (concrete, metal, windows lit at night)

  // ---------- the slab and the stand, sized for the vehicle (once per flight) ----------
  // design: the vehicle about to fly if it is a vertical launcher, else the stock rocket (so the pad is never bare; fit: its
  // measurements, STOCK_FIT, so a whole rocket isn't built to be measured)
  setStand(design, fit = null) {
    if (this.stand) { this.group.remove(this.stand, this.slab); this.stand.traverse((o) => o.geometry?.dispose()); this.slab.geometry.dispose(); this.stand = this.slab = this.info = this.tower = null; this.stands(); }
    const st = design && analyze(design);
    if (!st?.vertical) return null;
    const v = new THREE.Group(), built = fit ? null : new Built(design, { full: false, crew: false, lit: false }); if (built) v.add(built.root);
    const floor = this.floorY - this.top; // the deflector's foot, down in the flame trench
    const up = uprightStage(design, v, st, { floor, fit, built }); built?.end();
    if (!up) return null;
    const I = up.info;
    this.vehicleY = up.y; // stand frame: root.position.y for the vehicle
    this.deckY = this.top + I.H;
    // the stand: its vehicle axis (I.c) over the trench's head, at the pad's heading
    const s = up.stand; s.rotation.y = this.yaw;
    const o = this.toWorld(0, 0), off = new THREE.Vector3(I.c.x, 0, I.c.y).applyAxisAngle(UP, this.yaw);
    s.position.set(o.x - off.x, this.top, o.z - off.z); s.updateMatrixWorld(true);
    this.stand = s; this.arm = s.userData.arm; this.group.addMoving(s);
    // the slab round its trench, and the tower, in pad coordinates (told to the Launch): kern/sitesBuild.h sbSlab
    const made = padSlab(this.world, this.S.in(this.world).p, I, this.lo, PAD); this.w = made.w; this.tower = made.tower;
    this.info = I; // (once its trench is known: what stands on the pad is told of it with its info, worldK.js padIn)
    this.slab = new THREE.Mesh(made.slab, this.mat); this.slab.castShadow = this.slab.receiveShadow = true; this.group.add(this.slab);
    return up;
  }
  // told that there's no stand (its arm across again)
  stands() { const { E, p } = this.S.in(this.world); E.lpStand(p, 0, 0, 0, 0, 0); }
  // ---------- spawn ----------
  // Where the vehicle's design origin goes and how it's turned, standing on the stand as in the hangar
  spawnPose() {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, this.yaw, 0, 'YXZ'));
    const o = this.stand.position.clone(); o.y = this.top + this.vehicleY;
    return { origin: o, q, heading: this.yaw };
  }
  // pad-local distance of a world point from the vehicle axis (the trench head)
  axisDist(x, z) { const [lx, lz] = this.toLocal(x, z); return Math.hypot(lx, lz); }

  // ---------- in a flight ----------
  // (its numbers there: how the arm's turned, how far its swing is, how many puffs of steam, then theirs)
  get N() { return this.S.in(this.world).view(3 + 12 * PUFF); }
  // the swing arm has swung far enough back for the vehicle to rise past it (the hold-down clamps wait for this)
  get armClear() { return !this.stand || this.armT > 0.8; }
  get armT() { return this.N[1]; }
  // its arm drawn as the flight's frame turned it (kern/round.h)
  swung() { if (this.stand) this.arm.rotation.y = this.N[0]; }
  // lit: the engine start has begun (the swing arm swings back to the tower). go: 0..1 thrust; steam and smoke billow
  // out of the trench while the plume still reaches the pad (h: the vehicle's height above the deck).
  update(dt, go, h, effects, lit = go > 0) {
    if (!this.stand) return; const { E, p } = this.S.in(this.world); E.lpFrame(p, dt, go, h, lit ? 1 : 0); const N = this.N; this.arm.rotation.y = N[0]; if (!N[2] || !effects) return;
    const Q = N.slice(3, 3 + N[2] * PUFF); /* (the effects may make the memory grow) */ for (let i = 0; i < Q.length; i += PUFF) effects.puff({ x: Q[i], y: Q[i + 1], z: Q[i + 2] }, { x: Q[i + 3], y: Q[i + 4], z: Q[i + 5] }, { color: [Q[i + 6], Q[i + 7], Q[i + 8]], s0: Q[i + 9], s1: Q[i + 10], life: Q[i + 11], a: Q[i + 12], drag: Q[i + 13], grav: Q[i + 14] });
  }
}

// Launch complex: every location has one near the airfield, where vertical launchers (rockets) start their flight.
// A raised concrete pad with a flame trench, the hangar's own launch stand and service tower (launchStand.js uprightStage,
// sized from the vehicle about to fly, or from the stock Rocket when something else flies), lightning and flood-light
// masts, a blockhouse, propellant spheres, gas bottles and a water tower.
//
// The site is found procedurally (kern/placeBuilt.h launchPad, sitesBuild.h, which also makes what stands there): flat ground in the airfield's cleared zone (no trees, no real
// buildings there), clear of the runways, the apron and the airport buildings, off roads and out of water.
//
// Collision is deliberately simple (flat surfaces): kern/world.h padAt answers World.groundAt on the pad, with the stand's
// deck ring as a floor at the deck's height for anything at or above it (so a rocket rests on the ring by its fins
// while its nozzles hang in the hole; nothing of the stand reaches above the deck), the flame trench floor below the
// hole, and the slab and its ramp. The tower, masts, tanks and buildings are solid obstacles (kern/missions.h Launch.hit; kern/hits.h,
// like town buildings); that, the arm's swing and the launch's steam are kern/missions.h Launch. The slab, buildings, tanks and lamps are drawn from what the World's
// module keeps of them (site, slab: kern/sited.h); the stand is a handful of meshes in vehicles' paints (group, src/gfx/layers/sites.js).
import * as THREE from 'three';
import { Place } from './place.js';
import { uprightStage } from './launchStand.js';
import { Built } from './built.js';
import { analyze } from './design.js';
import { putIn } from './kernMod.js';

const UP = new THREE.Vector3(0, 1, 0);
// the stock Rocket's standFit (launchStand.js), as measured from the built one: tools/test/vehiclek.js says what to write here when it changes
export const STOCK_FIT = { c: { x: 2.220446049250313e-16, z: 8.881784197001252e-16 }, Rf: 3.1879999399185177, yRest: -5.029999984524137, y0: -5.029999984524137, y1: 7.199999809265137, reach: 4.079059915313288 };


export class LaunchPad {
  // as it was built. p: kern/missions.h Launch; site: its walls and lamps (sitesBuild.h Site); slab: where the stand's slab and trench are, 0 with no stand
  constructor(world) {
    const E = (this.E = world.building.E); this.p = E.btLaunch() >>> 0; this.site = E.btPad() >>> 0; this.slab = 0; this.stand = null;
    [this.x, this.z, this.yaw, this.cs, this.sn, , , this.top, this.floorY] = new Float64Array(E.memory.buffer, new Uint32Array(E.memory.buffer, this.site, 1)[0], 9); // (the trench, local +z, points away from the airfield)
    this.group = new Place('pad'); world.group.add(this.group);
  }

  // ---------- the slab and the stand, sized for the vehicle (once per flight) ----------
  // design: the vehicle about to fly if it is a vertical launcher, else the stock rocket (so the pad is never bare; fit: its
  // measurements, STOCK_FIT, so a whole rocket isn't built to be measured)
  setStand(design, fit = null) {
    const { E } = this; if (this.stand) { this.group.remove(this.stand); this.stand.traverse((o) => o.geometry?.dispose()); this.stand = null; this.slab = 0; E.btStand(0); }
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
    const off = new THREE.Vector3(I.c.x, 0, I.c.y).applyAxisAngle(UP, this.yaw);
    s.position.set(this.x - off.x, this.top, this.z - off.z); s.updateMatrixWorld(true);
    this.stand = s; this.arm = s.userData.arm; this.group.addMoving(s);
    const d = putIn(E, Float64Array.of(I.rIn, I.rOut, I.legR, I.tower.x, I.tower.z, I.tower.w, I.tower.top, I.c.x, I.c.y, I.H)); this.slab = E.btStand(d) >>> 0; E.hfree(d); // (the slab round its trench, what stands on it, the tower)
    return up;
  }
  // ---------- spawn ----------
  // Where the vehicle's design origin goes and how it's turned, standing on the stand as in the hangar
  spawnPose() {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, this.yaw, 0, 'YXZ'));
    const o = this.stand.position.clone(); o.y = this.top + this.vehicleY;
    return { origin: o, q, heading: this.yaw };
  }

  // ---------- in a flight ----------
  // (how the arm's turned, how far its swing is, how many puffs of steam: kern/missions.h Launch, stepped in the flight's frame, kern/round.h)
  get N() { return new Float64Array(this.E.memory.buffer, this.p, 3); }
  // the swing arm has swung far enough back for the vehicle to rise past it (the hold-down clamps wait for this)
  get armClear() { return !this.stand || this.N[1] > 0.8; }
  // its arm drawn as the flight's frame turned it
  swung() { if (this.stand) this.arm.rotation.y = this.N[0]; }
}

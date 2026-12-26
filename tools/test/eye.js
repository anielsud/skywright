// The flight's camera (kern/cameras.h) worked by hand, for a suite: a view, a vehicle (or whoever is on foot), a frame. In a flight it is the frame's own step that moves it (kern/step.h).
import { stationEye } from '../../src/stations.js';
import { lent } from '../../src/flightK.js';
import { walked } from '../../src/peopleK.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import * as THREE from 'three';

export const WAYS = ['chase', 'cockpit', 'orbit', 'tower', 'flyby'];
const IN = 22, OUT = 16, FLY = 2, WALKING = 32, _e = new THREE.Vector3();
export class Eye {
  constructor(camera) { this.cam = camera; this.way = 0; this.look = { yaw: 0, pitch: 0, dist: 1, held: 0 }; this.vel = new THREE.Vector3(); this.p = 0; this.forgets = 0; this.shaken = 0; }
  set(way) { this.way = WAYS.indexOf(way); this.forgets |= FLY; }
  onFoot() { this.forgets |= WALKING; }
  shake(a) { this.shaken += a; }
  put(world, dt, st = null, eye = null) {
    const K = world.ground ? WorldK.of(world) : noWorld(), E = K.E, cam = this.cam, L = this.look; if (this.K !== K) { this.free(); this.K = K; this.E = E; this.p = E.rigNew() >>> 0; }
    if (this.forgets) { E.rigForget(this.p, this.forgets); this.forgets = 0; } if (this.shaken) { E.rigShake(this.p, this.shaken); this.shaken = 0; }
    new Float64Array(E.memory.buffer, E.rigIn(this.p) >>> 0, IN).set([dt, dt, L.held, L.yaw, L.pitch, L.dist, 0, cam.fov, cam.aspect, 0, eye?.x ?? 0, eye?.y ?? 0, eye?.z ?? 0, st?.q.x ?? 0, st?.q.y ?? 0, st?.q.z ?? 0, st?.q.w ?? 1, st ? st.near : 0.2, world.loc.rwyH, 0, 0, 0]);
  }
  take() { const O = new Float64Array(this.E.memory.buffer, this.E.rigOut(this.p) >>> 0, OUT), cam = this.cam; cam.position.set(O[0], O[1], O[2]); cam.quaternion.set(O[3], O[4], O[5], O[6]); cam.fov = O[7]; cam.updateProjectionMatrix(); this.vel.set(O[11], O[12], O[13]); }
  // a frame behind (or in) a vehicle
  update(dt, ac, world) { const st = this.way === 1 ? ac.stations[0] : null; this.put(world, dt, st, st && stationEye(st, _e)); lent(ac, this.K, (d, n) => this.E.rigLook(this.p, this.way, d, n)); this.take(); }
  // a frame over the shoulder of whoever is on foot (w: { x, heading, speed }), a vehicle in the way or not
  walk(dt, w, world, env, ac = null) { this.put(world, dt); walked(this.p, w, env, world, ac, 4.2 * Math.max(0.5, Math.min(3, this.look.dist)) + 2); this.take(); }
  free() { if (this.p) this.E.rigEnd(this.p); this.p = 0; this.K = null; }
}

// The JavaScript kern/airfield.h was ported from: World.update's windsock, rabbit, radar, beacon and PAPI, and farLod.js FarLOD as the
// airport's layer ran it (the parked planes' within the near form).
import * as THREE from 'three';
import { ALS } from '../../../src/airportKit.js';

const _p = new THREE.Vector3();
class FarLOD {
  constructor(dist, centre) { this.dist = dist; this.centre = centre; this.isFar = false; }
  update(camera) {
    const k = camera.isPerspectiveCamera ? camera.fov / 60 / (camera.zoom || 1) : 1, d = _p.copy(this.centre).distanceTo(camera.position) * k;
    this.isFar = this.isFar ? d > this.dist * 0.95 : d > this.dist * 1.05;
  }
}

export class FieldRef {
  // at: { radar, sock, papi, area, areaDist, park, parkDist, across }
  constructor(at) {
    this.t = 0; this.wind = new THREE.Vector3(); this.radar = new THREE.Object3D(); this.radar.position.copy(at.radar); this.sock = new THREE.Object3D(); this.sock.position.copy(at.sock); this.thr = at.papi;
    this.rabbit = new Float32Array(ALS.rows * at.across); this.white = [0, 0, 0, 0]; this.beacon = new THREE.Color(); this.area = new FarLOD(at.areaDist, at.area); if (at.park) { this.park = new FarLOD(at.parkDist, at.park); }
  }
  update(camera) {
    const w = this.wind; this.area.update(camera); if (this.park && !this.area.isFar) this.park.update(camera);
    if (w.lengthSq() > 0.01) { this.sock.lookAt(this.sock.position.clone().add(w)); this.sock.rotateX(-0.35 * Math.max(0, 1 - w.length() / 12)); }
    { const n = ALS.rows, k = Math.floor((this.t * 2 % 1) * (n + 3)); for (let i = 0; i < this.rabbit.length; i++) this.rabbit[i] = i % n === k ? 1 : 0; }
    this.radar.rotation.y = this.t * 1.57;
    this.beacon.setHex(Math.floor(this.t * 1.2) % 2 ? 0x40ff80 : 0xffffff).multiplyScalar(5);
    const rel = camera.position.clone().sub(this.thr), ang = THREE.MathUtils.radToDeg(Math.atan2(rel.y, Math.hypot(rel.x, rel.z)));
    [2.5, 2.83, 3.17, 3.5].forEach((th, k) => { this.white[k] = ang > th ? 1 : 0; });
  }
}

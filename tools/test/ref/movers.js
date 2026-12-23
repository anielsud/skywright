// The boats', the circuit plane's, the helicopter's and the traffic lights' motion as it was in JavaScript (src/traffic.js, src/signals.js before
// kern/movers.h): the reference of the suite moversk. now: the clock the boats bob by.
import * as THREE from 'three';
import { clamp } from '../../../src/noise.js';
const BOAT_FAR = 1500, GRID = 250, G = 18, A = 3, R = 2, CYCLE = 2 * (G + A + R);
export class MoversRef {
  constructor(world) { this.world = world; this.now = 0; this.boats = []; }
  boat(x, z, r, a, sp) { const b = new THREE.Group(); b.position.set(x, this.world.waterLevel, z); b.userData = { c: new THREE.Vector3(x, 0, z), r, a, sp }; this.boats.push(b); }
  updateBoats(dt, fx, cam) {
    for (const b of this.boats) {
      const u = b.userData;
      // (#469: past BOAT_FAR from the camera a boat only goes on round its circle (a few metres a frame at most, under a
      // pixel there): no wake, no bob, and the shore looked for 4 times a second)
      const far = cam && (b.position.x - cam.x) ** 2 + (b.position.z - cam.z) ** 2 > BOAT_FAR * BOAT_FAR;
      let bdt = dt; if (far) { u.acc = (u.acc || 0) + dt; if (u.acc < 0.25) continue; bdt = u.acc; } u.acc = 0;
      u.a += u.sp * bdt;
      const nx = u.c.x + Math.cos(u.a) * u.r, nz = u.c.z + Math.sin(u.a) * u.r;
      if (this.world.heightAt(nx, nz) > -3) { u.sp *= -1; continue; }
      const d = new THREE.Vector3(nx - b.position.x, 0, nz - b.position.z);
      b.position.set(nx, this.world.waterLevel + Math.sin(this.now / 700 + u.a) * 0.15, nz);
      if (d.lengthSq() > 1e-6) b.rotation.y = Math.atan2(-d.x, -d.z);
      b.rotation.z = Math.sin(this.now / 900 + u.r) * 0.04;
      if (fx && !far && 0.7 < 0.5) { const back = new THREE.Vector3(0, 0, 5).applyEuler(b.rotation).add(b.position); fx.smoke.add(back.x, this.world.waterLevel + 0.3, back.z, (0.7 - 0.5), 0.2, (0.7 - 0.5), 6, 1.5, 5, 0.95, 0.97, 1, 0.5, 0.3, 0); }
    }
  }
  updatePattern(dt) {
    const P = this.pattern; if (!P) return;
    P.t = (P.t + (P.speed * dt) / P.len) % 1;
    const p = P.curve.getPointAt(P.t), ahead = P.curve.getPointAt((P.t + 0.004) % 1), ahead2 = P.curve.getPointAt((P.t + 0.012) % 1);
    const fwd = ahead.clone().sub(p).normalize();
    const turn = new THREE.Vector3().crossVectors(fwd, ahead2.clone().sub(ahead).normalize()).y;
    P.obj.position.copy(p);
    P.obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), fwd);
    P.obj.rotateZ(clamp(turn * 25, -0.6, 0.6));
  }
  updateHeli(dt) {
    const H = this.heli; if (!H) return;
    H.t += dt; const cycle = 120, u = (H.t % cycle) / cycle; // hover-climb-cruise-descend-sit, both ways
    const leg = u < 0.5 ? u * 2 : (u - 0.5) * 2, from = u < 0.5 ? H.a : H.b, to = u < 0.5 ? H.b : H.a;
    const k = Math.min(1, Math.max(0, (leg - 0.15) / 0.7)), e = k * k * (3 - 2 * k);
    const p = from.clone().lerp(to, e); const lift = Math.sin(Math.min(1, Math.max(0, (leg - 0.05) / 0.9)) * Math.PI);
    p.y = Math.max(this.world.sampleGrid(p.x, p.z), from.y + (to.y - from.y) * e) + 2 + lift * 160;
    const dir = to.clone().sub(from).setY(0).normalize();
    H.g.position.copy(p); H.g.rotation.set(0, Math.atan2(-dir.x, -dir.z), 0); H.g.rotateX(-0.15 * Math.sin(k * Math.PI));
    H.rotor.rotation.y += dt * (leg > 0.03 && leg < 0.97 ? 30 : 6); H.tail.rotation.x += dt * 50;
    H.land = p.y - this.world.sampleGrid(p.x, p.z) < 250 ? 1 : 0;
  }
}
export class SignalsRef {
  constructor(nodes, place) { this.nodes = nodes; this.pole = place; const group = new THREE.Group();
    const MAX = 220 * 4; // heads drawn at most (the junctions nearest the camera)
    const pole = new THREE.CylinderGeometry(0.09, 0.11, 5.2, 6).translate(0, 2.6, 0);
    const arm = new THREE.BoxGeometry(0.08, 0.08, 3.2).translate(0, 5.0, 1.6);
    const head = new THREE.BoxGeometry(0.34, 1.0, 0.28).translate(0, 4.4, 3.0);
    const metal = new THREE.MeshStandardMaterial({ color: 0x2f3a34, roughness: 0.6, metalness: 0.4 });
    this.poles = new THREE.InstancedMesh(pole, metal, MAX / 4); this.arms = new THREE.InstancedMesh(arm, metal, MAX); this.heads = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ color: 0x1a1a14, roughness: 0.5 }), MAX);
    const lamp = new THREE.CircleGeometry(0.11, 10).translate(0, 0, 0.145);
    this.lamps = new THREE.InstancedMesh(lamp, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), MAX * 3);
    for (const m of [this.poles, this.arms, this.heads, this.lamps]) { m.count = 0; m.visible = false; m.frustumCulled = false; group.add(m); }
    this.lamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 9), 3);
    this.MAX = MAX; this.near = []; this.at = null;
  }
  cells() { if (!this.grid) { this.grid = new Map(); for (const n of this.nodes.values()) { const k = Math.floor(n.x / GRID) + ',' + Math.floor(n.z / GRID); let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(n); } } return this.grid; }
  update(cam, t) {
    if (!this.heads || !cam) return;
    if (!this.at || Math.hypot(cam.x - this.at.x, cam.z - this.at.z) > 60) {
      this.at = { x: cam.x, z: cam.z };
      this.cells();
      const near = [], r = Math.ceil(450 / GRID), gx = Math.floor(cam.x / GRID), gz = Math.floor(cam.z / GRID);
      for (let i = gx - r; i <= gx + r; i++) for (let j = gz - r; j <= gz + r; j++) { const a = this.grid.get(i + ',' + j); if (a) for (const n of a) { const d = Math.hypot(n.x - cam.x, n.z - cam.z); if (d < 450) near.push([d, n]); } }
      near.sort((a, b) => a[0] - b[0]); this.near = near.slice(0, this.MAX / 4).map((e) => e[1]);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3();
      let np = 0, nh = 0;
      for (const n of this.near) {
        // the pole on the corner, back from the junction's middle; an arm and a head over each approach
        const { px: cx, pz: cz } = this.pole(n);
        const cy = n.py; this.poles.setMatrixAt(np++, m4.compose(p.set(cx, cy, cz), q.identity(), one));
        for (const hd of n.heads) { if (nh >= this.MAX) break; const yaw = hd.yaw + Math.PI; q.setFromAxisAngle(up, Math.atan2(n.x - cx, n.z - cz)); this.arms.setMatrixAt(nh, m4.compose(p.set(cx, cy, cz), q, one)); this.heads.setMatrixAt(nh, m4.compose(p.set(cx, cy, cz), q.setFromAxisAngle(up, yaw), one)); hd.slot = nh++; hd.q = q.clone(); hd.c = new THREE.Vector3(cx, cy, cz); }
      }
      this.poles.count = np; this.arms.count = nh; this.heads.count = nh; this.lamps.count = nh * 3;
      for (const m of [this.poles, this.arms, this.heads, this.lamps]) m.visible = m.count > 0; // (none near: no draw at all, #474)
      for (const m of [this.poles, this.arms, this.heads]) m.instanceMatrix.needsUpdate = true;
      // lamps: red, amber, green, top to bottom, on the head's face
      const m2 = new THREE.Matrix4(), o = new THREE.Vector3();
      for (const n of this.near) for (const hd of n.heads) { if (hd.slot === undefined || hd.slot >= nh) continue; for (let k = 0; k < 3; k++) { o.set(0, 4.75 - k * 0.33, 3.0).applyQuaternion(hd.q).add(hd.c); this.lamps.setMatrixAt(hd.slot * 3 + k, m2.compose(o, hd.q, one)); } }
      this.lamps.instanceMatrix.needsUpdate = true; this.lit = new Map(); // (slot -> its state written: dealt again, all written)
    }
    // (a head's lamps written only when its light changes, #469)
    const C = this.lamps.instanceColor.array, dim = 0.06, lit = (this.lit ??= new Map()); let any = false;
    for (const n of this.near) for (const hd of n.heads) {
      if (hd.slot === undefined) continue;
      const c = (t + n.off + (hd.group ? G + A + R : 0)) % CYCLE, s = c < G ? 2 : c < G + A ? 1 : 0, o = hd.slot * 9;
      if (lit.get(hd.slot) === s) continue; lit.set(hd.slot, s); any = true;
      C[o] = s === 0 ? 3 : dim; C[o + 1] = dim; C[o + 2] = dim; // red
      C[o + 3] = s === 1 ? 3 : dim; C[o + 4] = s === 1 ? 1.6 : dim; C[o + 5] = dim; // amber
      C[o + 6] = dim; C[o + 7] = s === 2 ? 3 : dim; C[o + 8] = s === 2 ? 1.6 : dim; // green
    }
    if (any) this.lamps.instanceColor.needsUpdate = true;
  }
}

// The moving parts of src/hangarEnv.js as they were before kern/hangar.h: the light by the hour, the sun's shafts, the dark under the vehicle, the camera kept inside (tools/test/hangark.js).
import * as THREE from 'three';
import { DOOR, EAVE, HD, HW, HangarEnv as Env, rng, roofY } from './shedlayers/hangarPage.js';

const ROOM = new THREE.Box3(new THREE.Vector3(-HW + 0.8, -60, -HD + 0.8), new THREE.Vector3(HW - 0.8, EAVE + 2, HD - 0.8));
const OBSTACLES = [new THREE.Box3(new THREE.Vector3(17.2, -1, 26.0), new THREE.Vector3(HW, 7.6, HD))];

export class HangarEnv extends Env {
  shaftGeometry(dir) { // dir: unit vector pointing from the scene towards the sun
    const pos = [], fade = [], dust = [], seeds = [], r = rng(5);
    const inward = dir.clone().negate(); // the way the light travels
    const prism = (corners, len, f0) => { // corners of the aperture (4, in order), extruded along 'inward' to the floor
      const far = corners.map((c) => { const t = Math.min(len, c.y / Math.max(0.05, -inward.y)); return c.clone().addScaledVector(inward, t); });
      for (let i = 0; i < 4; i++) {
        const a = corners[i], b = corners[(i + 1) % 4], c = far[(i + 1) % 4], d = far[i];
        pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
        fade.push(f0, f0, 0, f0, 0, 0);
      }
      return far;
    };
    if (inward.z > 0.05 && inward.y < -0.05) { // the door faces -z: sun from the door side
      const C = [new THREE.Vector3(DOOR.x0, 0.01, -HD), new THREE.Vector3(DOOR.x1, 0.01, -HD), new THREE.Vector3(DOOR.x1, DOOR.h, -HD), new THREE.Vector3(DOOR.x0, DOOR.h, -HD)];
      prism(C, 200, 0.5);
      for (let i = 0; i < 900; i++) { const p0 = new THREE.Vector3(DOOR.x0 + r() * (DOOR.x1 - DOOR.x0), r() * DOOR.h, -HD); const t = r() * p0.y / Math.max(0.05, -inward.y); dust.push(...p0.addScaledVector(inward, t).toArray()); seeds.push(r()); }
    }
    if (inward.y < -0.2) for (const [a, b] of [[-34, -30], [-14, -10], [10, 14], [30, 34]]) {
      for (let z = -HD + 0.5; z < HD - 1; z += 10) {
        const C = [new THREE.Vector3(a, roofY(a), z), new THREE.Vector3(b, roofY(b), z), new THREE.Vector3(b, roofY(b), z + 9), new THREE.Vector3(a, roofY(a), z + 9)];
        prism(C, 200, 0.22);
        for (let i = 0; i < 25; i++) { const p0 = new THREE.Vector3(a + r() * (b - a), 0, z + r() * 9); p0.y = roofY(p0.x); const t = r() * p0.y / -inward.y; const q = p0.addScaledVector(inward, t); if (Math.abs(q.x) < HW && Math.abs(q.z) < HD) { dust.push(...q.toArray()); seeds.push(r()); } }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1));
    this.shafts.geometry.dispose(); this.shafts.geometry = g;
    const d = new THREE.BufferGeometry(); d.setAttribute('position', new THREE.Float32BufferAttribute(dust, 3)); d.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
    this.dust.geometry.dispose(); this.dust.geometry = d;
  }

  setHour(h) {
    h = ((+h % 24) + 24) % 24; if (Math.abs(h - this.hour) < 0.01) return false; this.hour = h;
    const a = ((h - 6) / 12) * Math.PI, elev = Math.sin(a) * 0.95, day = THREE.MathUtils.smoothstep(elev, -0.08, 0.15);
    // 6 h east (+x), noon on the door side (-z), 18 h west; the door faces a little towards the sun's path all day
    const az = THREE.MathUtils.clamp(a, 0, Math.PI), e = Math.max(Math.asin(THREE.MathUtils.clamp(elev, -1, 1)), 0.03);
    const hz = new THREE.Vector2(Math.cos(az), -Math.sin(az) - 0.6).normalize();
    const dir = new THREE.Vector3(hz.x * Math.cos(e), Math.sin(e), hz.y * Math.cos(e)).normalize();
    const low = 1 - THREE.MathUtils.smoothstep(elev, 0.02, 0.35); // golden hour
    const sunCol = new THREE.Color(1, 0.97, 0.92).lerp(new THREE.Color(1, 0.62, 0.32), low);
    this.sunDir = dir;
    this.sun.position.copy(dir).multiplyScalar(160); this.sun.target.position.set(0, 0, 0);
    this.sun.color.copy(sunCol); this.sun.intensity = 3.6 * day; this.sun.visible = day > 0.01;
    if (!this.sun.visible) { this.sun.intensity = 0; }
    // sky
    const zen = new THREE.Color(0.09, 0.26, 0.72).lerp(new THREE.Color(0.012, 0.02, 0.045), 1 - day), hor = new THREE.Color(0.42, 0.6, 0.9).lerp(new THREE.Color(0.95, 0.6, 0.38), low * day).lerp(new THREE.Color(0.03, 0.04, 0.07), 1 - day);
    this.skyU.sunDir.value.copy(dir); this.skyU.zenith.value.copy(zen).multiplyScalar(1.2); this.skyU.horizon.value.copy(hor).multiplyScalar(1.15); this.skyU.sunCol.value.copy(sunCol).multiplyScalar(day * 1.5); this.skyU.night.value = 1 - day;
    this.hillsMat.color.setScalar(0.25 + 0.75 * day).multiply(new THREE.Color(1, 1, 1).lerp(new THREE.Color(1, 0.85, 0.75), low * day));
    this.scene.fog = new THREE.Fog(hor.clone().multiplyScalar(1.15), 300, 1700);
    // interior: daylight glazing, lamps, the fill, the light map
    const glaze = new THREE.Color(0.9, 0.95, 1.05).multiplyScalar(0.4 + 2.6 * day).lerp(new THREE.Color(0.03, 0.04, 0.07), 1 - day);
    this.M.sky.color.copy(glaze);
    this.hemi.color.set(0xdfe8f2).multiplyScalar(0.6 + 0.4 * day); this.hemi.groundColor.set(0xa49d92); this.hemi.intensity = 0.55 + 0.45 * day;
    this.key.intensity = 650 + 300 * (1 - day);
    this.M.lit.color.setScalar(1.4 + 0.6 * (1 - day));
    this.composeLight(0.75 + 0.5 * (1 - day), new THREE.Color(0.55, 0.62, 0.72).multiplyScalar(day * 0.9).lerp(new THREE.Color(1, 0.75, 0.5), low * day * 0.6));
    this.floorMat.lightMapIntensity = 0.8;
    this.shaftMat.uniforms.tint.value.copy(sunCol).multiplyScalar(0.022 * day);
    this.dustMat.uniforms.tint.value.copy(sunCol).multiplyScalar(0.22 * day);
    this.shaftGeometry(dir); this.shafts.visible = this.dust.visible = false; this.applyTier();
    return true;
  }

  setPlaneFootprint(box) {
    const f = box.isEmpty() ? null : [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, (box.max.x - box.min.x) * 0.45, (box.max.z - box.min.z) * 0.6, 0, 0.45];
    const old = this.planeFoot; if (!f && !old) return;
    if (f && old && f.every((v, i) => Math.abs(v - old[i]) < 0.25)) return;
    this.planeFoot = f; this.repaintAO();
  }
  clampCamera(camera, target) {
    const d = camera.position.clone().sub(target), len = d.length(); if (len < 1e-4) return false;
    const dir = d.clone().divideScalar(len), ray = new THREE.Ray(target.clone(), dir);
    let t = len;
    // leaving the room: the exit distance along the ray (target is assumed inside)
    if (ROOM.containsPoint(target)) {
      for (let a = 0; a < 3; a++) { const o = target.getComponent(a), v = dir.getComponent(a); if (Math.abs(v) < 1e-6) continue; const lim = v > 0 ? ROOM.max.getComponent(a) : ROOM.min.getComponent(a); t = Math.min(t, (lim - o) / v); }
    }
    for (const b of OBSTACLES) { if (b.containsPoint(target)) continue; const hit = ray.intersectBox(b, new THREE.Vector3()); if (hit) t = Math.min(t, hit.distanceTo(target) - 0.4); }
    if (t < len - 1e-3) { camera.position.copy(target).addScaledVector(dir, Math.max(0.5, t)); return true; }
    return false;
  }
}


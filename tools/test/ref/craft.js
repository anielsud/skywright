// How a vehicle's pieces were moved and placed before kern/craft.h, in JavaScript on its Object3Ds: what src/aircraft.js updateVisuals,
// src/planeDetail.js updateDetail and src/boat.js boatVisuals did to them each frame. tools/test/craftk.js holds the compiled tree to it.
import * as THREE from 'three';
import { clamp, lerp } from '../../../src/noise.js';
import { updateDetail } from '../../../src/planeDetail.js';
import { boatVisuals } from './boat.js';
export function moveRef(ac, dt) {
  for (const p of ac.parts) {
    if (!p.alive) continue;
    for (const s of p.surfaces) if (s.ctrlObj) s.ctrlObj.rotation.x = lerp(s.ctrlObj.rotation.x, s.delta, Math.min(1, dt * 12));
    const e = p.engine;
    if (e) {
      if (e.prop) {
        const rps = e.type === 'prop' ? (e.rpm / 60) : e.type === 'rotor' ? e.rpm / 300 * (e.spoolT || 0) : e.type === 'tailrotor' ? e.rpm / 60 * (e.spoolT || 0) : 0;
        e.angle += rps * Math.PI * 2 * dt * e.spinDir * (e.sound === 'electric' ? 0.3 : 1);
        e.prop.userData.spinner.rotation.z = e.angle;
        const fast = e.type === 'rotor' || e.type === 'tailrotor' ? clamp((e.spoolT || 0) * 1.2 - 0.2, 0, 1) : clamp((e.rpm - 500) / 1200, 0, 1);
        e.discMat.opacity = fast * 0.14;
        e.prop.userData.spinner.children.forEach((c) => (c.visible = fast < 0.85 || Math.random() < 0.3));
      }
      if (e.fan) e.fan.rotation.z += (e.spoolT * 40 + 0.5) * dt;
    }
    if (p.gear) {
      if (p.gear.retract && p.gear.strut) retract(ac, p);
      const w = p.gear.wheels[0];
      if (p.gear.wheelObj && !w.float) {
        p.gear.wheelObj.position.y = (-w.len + w.comp) / w.ls;
        p.gear.wheelObj.children.forEach((c) => { if (!p.d.gear.wheels) c.rotation.x = -(w.spin || 0); });
        if (w.steer) p.gear.wheelObj.rotation.y = ac.steerAngle(w) * (p.p.mirror ? -1 : 1);
      }
    }
  }
  updateDetail(ac, dt); if (ac.isBoat) boatVisuals(ac);
}
function retract(ac, p) {
  const g = p.gear, up = 1 - ac.gearT; g.strut.rotation.x = g.strut.rotation.z = 0; g.strut.rotation[g.fold.axis] = up * (Math.PI / 2) * g.fold.sign; g.strut.visible = ac.gearT > 0.02;
}
export function clipRef(ac) { for (const p of ac.parts) if (p.alive && p.gear?.clip) {
  const g = p.gear, n = new THREE.Vector3(0, -1, 0).transformDirection(p.obj.matrixWorld), o = new THREE.Vector3(0, -0.03, 0).applyMatrix4(p.obj.matrixWorld); g.clip.setFromNormalAndCoplanarPoint(n, o); if (ac.gearT > 0.999) g.clip.constant = 1e6; } }

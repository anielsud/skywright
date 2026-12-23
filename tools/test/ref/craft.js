// How a vehicle's pieces were moved and placed before kern/craft.h, in JavaScript on its Object3Ds: what src/aircraft.js updateVisuals,
// src/planeDetail.js updateDetail and src/boat.js boatVisuals did to them each frame. tools/test/craftk.js holds the compiled tree to it.
import * as THREE from 'three';
import { clamp, lerp } from '../../../src/noise.js';
const smooth = (t) => t * t * (3 - 2 * t), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeScale(-1, 1, 1);
import { updateCrew } from '../../../src/planeDetail.js';
import { PARTS } from '../../../src/parts.js';
import { RAMJET } from '../../../src/supersonicParts.js';
import { poseBikeWheel } from '../../models/bikePose.mjs';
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

// the hangar's control check too
export function updateDetail(ac, dt) {
  const D = ac.root.userData.detail; if (!D) return;
  for (const dd of D.doors) setDoors(dd, ac.gearT);
  const k = Math.min(1, dt * 4), spd = ac.v?.length?.() || 0;
  bikeSync(ac); // bike forks steer and slide, swingarms swing (before the riders reach for the bars)
  const crewMoving = updateCrew(ac, dt);
  const ground = ac.onGround && (ac.ctl.throttle || 0) < 0.1 && spd > 6 ? 1 : 0;
  for (const p of ac.parts) {
    if (!p.alive) continue;
    const u = p.obj.userData;
    if (u.wheelsFixed && u.wheels) { u.wheelsFixed.position.copy(u.wheels.position); u.wheelsFixed.rotation.y = u.wheels.rotation.y; }
    if (u.spike) u.spike.position.z = RAMJET.spikeTravel * smooth(clamp(((ac.mach || 0) - 1.6) / 1.6, 0, 1)); // inlet spike: locked forward to Mach 1.6, fully back by 3.2
    if (u.slats) { const t = ac.flaps > 0 ? 1 : 0; for (const s of u.slats) { s.t = lerp(s.t || 0, t, k * 0.6); s.obj.position.set(0, -0.022 * s.chord * s.t, -0.05 * s.chord * s.t); } }
    if (u.spoilers) {
      const ail = p.surfaces.find((s) => s.role === 'aileron'), roll = ail ? Math.max(0, -ail.delta) * 1.6 : 0, tgt = Math.max(ground * 0.9, roll);
      for (const s of u.spoilers) s.obj.rotation.x = lerp(s.obj.rotation.x, -tgt, k * 2);
    }
  }
  D.rig?.update(); // suspension links follow the wheels (carRig.js)
  return crewMoving;
}
function setDoors(dd, gearT) {
  const open = smooth(clamp(gearT / 0.2, 0, 1));
  for (const d of dd.doors) d.piv.quaternion.setFromAxisAngle(d.axis, d.sign * open * 1.55);
  dd.well.visible = open > 0.02;
}
function bikeSync(ac) {
  for (const p of ac.parts) {
    const u = p.obj?.userData; if (!p.alive || !u?.bike) continue;
    const px = u.wheels, d = PARTS[p.p?.id ?? '']?.gear;
    if (d && p.gear) poseBikeWheel(u, { comp: px.position.y + d.len, steer: px.rotation.y, spin: px.children[0]?.rotation.x || 0 });
    else poseBikeWheel(u, { comp: 0, steer: u.bikeWheel === 'front' ? clamp(-(ac.crewSteer || 0) * 0.3, -0.5, 0.5) : 0, spin: 0 });
  }
}

// Each visual frame, after the plane's own animation: poses and visibility into the batch, evictions.
// (#469: a part unchanged for STILL looks is looked at every 4th frame, staggered, till it changes again; most of a plane
// never moves on it. full: every part now, as after a part has broken off)
const STILL = 30;
// (B.moved: the parts whose pose or visibility changed since its drawer last took them, src/gfx/layers/vehicle.js; each once)
const tell = (B, e) => { if (!e.told) { e.told = true; (B.moved ||= []).push(e); } };
// B's entry k: gone from under the root, or its material or shape changed underneath: it draws itself again
function evict(B, k) {
  const E = B.entries, e = E[k], o = e.o; if (o.material === e.mat && o.geometry === e.geo && o.geometry.attributes.position.version === e.ver) { let q = o; while (q && q !== B.root) q = q.parent; if (q) return false; }
  (e.batch.seen ||= [])[e.id] = false; tell(B, e); o.layers.mask = e.mask; E[k] = E[E.length - 1]; E.pop(); return true;
}
export function syncBatch(B, full = false) {
  if (!B) return;
  const root = B.root; root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert(); (B.at ||= new Float64Array(16)).set(root.matrixWorld.elements); /* (at: where the root was: everything under it stands so) */
  const E = B.entries, fr = (B.frame = (B.frame || 0) + 1);
  for (let k = E.length - 1; k >= 0; k--) {
    const e = E[k], o = e.o;
    if (!full && e.still > STILL && (k + fr) & 3) continue;
    if (evict(B, k)) continue;
    let vis = true; for (let q = o; q !== root; q = q.parent) if (!q.visible) vis = false;
    // (only what changed: each write marks the batch's whole matrix texture for upload, and most of a plane never moves
    // on it, #469; a pose within 1e-6 of the last kept)
    let moved = vis !== e.vis; if (moved) { e.vis = vis; (e.batch.seen ||= [])[e.id] = vis; }
    if (vis) {
      _m.multiplyMatrices(_inv, o.matrixWorld); if (e.flip) _m.multiply(FLIP);
      const a = _m.elements, l = (e.last ??= new Float32Array(16).fill(NaN)); let same = true;
      for (let i = 0; i < 16; i++) if (!(Math.abs(a[i] - l[i]) <= 1e-6)) { same = false; break; }
      if (!same) { l.set(a); _m.toArray(e.batch.at, e.id * 16); moved = true; }
    }
    if (moved) tell(B, e); e.still = moved ? 0 : (e.still || 0) + 1;
  }
}


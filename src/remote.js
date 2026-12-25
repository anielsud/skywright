// Remote players' planes: the normal Aircraft model used for visuals only (no physics step).
// State snapshots arrive ~15 times a second; they're drawn ~120 ms in the past, blended (kern/peers.h).
import * as THREE from 'three';
import { Aircraft, REALISM } from './aircraft.js';
import { aircraftLights, updateAircraftLights } from './navLights.js';

import { SonicFX } from './sonic.js';

// What a player's plane is doing comes blended from their snapshots (kern/peers.h, peersK.js). flags: 1 = gear down, 2 = smoke on, 4 = rocket burning
export const FLAG = { gear: 1, smoke: 2, rocket: 4 };

export class RemotePlane {
  constructor(player, scene, labelRoot, fx = null) { /* (fx: the flight's effects) */
    this.player = player; this.scene = scene;
    this.ac = new Aircraft(player.design, Object.hasOwn(REALISM, player.realism) ? REALISM[player.realism] : REALISM.pilot); /* (a name from another page: only our own levels) */
    this.ac.ctl.throttle = 0;
    this.ac.built?.aboard.crewDetail(); // (their people get lighter with distance: aboard.js)
    this.ac.root.name = 'net.peers'; /* (#642: the owner name New's layer of the peers goes by, layers/peers.js) */
    scene.add(this.ac.root);
    this.ac.root.visible = false; // until the first snapshot
    this.sonic = new SonicFX(this.ac, fx); // vapour cone, glow and sonic booms for other players too
    this.nav = aircraftLights(this.ac, { phase: Math.random() * 1.3 }); // running lights (out of step with ours)
    this.st = { x: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3() };
    this.first = true;
    this.label = document.createElement('div'); this.label.className = 'mp-label';
    this.label.innerHTML = `<b style="color:${player.color}">●</b> <span></span><small></small>`;
    this.label.querySelector('span').textContent = player.name;
    labelRoot.appendChild(this.label);
    for (const i of player.broken) this.breakSilently(i);
  }
  dispose() { this.scene.remove(this.ac.root); this.sonic.dispose(); this.label.remove(); this.ac.end(); }
  // replay damage for someone who broke parts before we arrived: no effects
  breakSilently(i) { this.ac.breakPart(i, 'impact'); for (const e of this.ac.events) if (e.type === 'debris') e.debris.drop(); this.ac.events.length = 0; }

  // s: the blend for this frame, as kern/peers.h PR_OUT: [seen, x y z, qx qy qz qw, vx vy vz, throttle, pitch, roll, yaw, flaps, flags]
  update(dt, env, o) {
    const ac = this.ac, s = this.st;
    s.x.set(o[1], o[2], o[3]); s.q.set(o[4], o[5], o[6], o[7]); s.v.set(o[8], o[9], o[10]); s.flaps = o[15]; s.flags = o[16];
    ac.root.visible = true;
    ac.x.copy(s.x); ac.q.copy(s.q); ac.v.copy(s.v); ac.airspeed = s.v.length();
    Object.assign(ac.ctl, { throttle: o[11], pitch: o[12], roll: o[13], yaw: o[14] });
    ac.flaps = s.flaps; ac.gearDown = !!(s.flags & FLAG.gear); ac.smokeOn = !!(s.flags & FLAG.smoke);
    if (this.first) { ac.gearT = ac.gearDown ? 1 : 0; this.first = false; }
    ac.time += dt; ac.mimic(dt, env, !!(s.flags & FLAG.rocket)); // (its surfaces and engines as its controls have them)
    updateAircraftLights(this.nav, dt, env);
  }

  // airshow smoke, like the local plane
  effects(effects) {
    const ac = this.ac; if (ac.dead || !ac.smokeOn || !ac.root.visible) return;
    for (const p of ac.parts) if (p.alive && p.smoke) effects.trail(ac.worldPoint(p.smoke.pos), p.smoke.color, 1);
  }

  // project the name tag above the plane
  updateLabel(camera, units) {
    const ac = this.ac, el = this.label;
    if (ac.dead || !ac.root.visible) { el.style.display = 'none'; return; }
    const p = ac.x.clone(); p.y += ac.radius * 0.8 + 2;
    const d = p.distanceTo(camera.position);
    p.project(camera);
    if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1 || d > 15000) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
    el.querySelector('small').textContent = units === 'metric' ? (d < 1000 ? ` ${Math.round(d)} m` : ` ${(d / 1000).toFixed(1)} km`) : ` ${(d / 1852).toFixed(1)} nm`;
  }
}

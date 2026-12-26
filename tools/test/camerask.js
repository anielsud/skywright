// Node suite: the flight's cameras (kern/cameras.h, src/cameras.js) against the JavaScript they were (tools/test/ref/cameras.js): every view, frame for frame, round each kind of vehicle
// flown about over the islands, at even and uneven frame times and in slow motion, dragged, zoomed, a wreck's piece looked at instead; and on foot, by the town's walls and a parked vehicle.
import * as THREE from 'three';
import { CameraRig as Old } from './ref/cameras.js';
import { CameraRig } from '../../src/cameras.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { reach } from '../../src/walker.js';
import { rng } from './bench.js';

export const nodeSuite = { files: ['kern/cameras.h', 'kern/game.cpp', 'src/cameras.js', 'src/peopleK.js', 'src/flightK.js', 'src/stations.js', 'tools/test/ref/cameras.js', 'tools/test/camerask.js'] };
const KINDS = ['Kestrel', 'Rocket', 'Dirt Bike', 'Dune Buggy', 'Jumbo', 'Dragonfly', 'Speedboat'], WAYS = ['chase', 'cockpit', 'orbit', 'tower', 'flyby'], dom = { addEventListener() {} };
export const cases = () => [...KINDS.map((id) => ({ id, world: 'islands', cost: 1 })), { id: 'on foot', foot: true, world: 'islands', cost: 1 }, { id: 'shaken', shake: true, world: 'islands', cost: 1 }];
const pair = (R) => [Old, CameraRig].map((C) => { const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 6e4); return C === Old ? new C(cam, dom) : new C(cam); });
const both = (rigs, f) => rigs.forEach(f);
// how far one camera is from the other
function off(a, b) {
  const p = a.cam.position.distanceTo(b.cam.position), q = 1 - Math.abs(a.cam.quaternion.dot(b.cam.quaternion)), v = a.vel.distanceTo(b.vel), w = Math.abs(a.cam.fov - b.cam.fov), s = 1 + a.cam.position.length() * 1e-3;
  return !(p < 1e-5 * s) || !(q < 1e-9) || !(v < 1e-2 * s) || !(w < 1e-6) || !!a.cam.userData.cockpit !== !!b.cam.userData.cockpit || Math.abs(a.look.yaw - b.look.yaw) > 1e-9 || Math.abs(a.look.pitch - b.look.pitch) > 1e-9 ? `${p.toExponential(1)} m, turned ${q.toExponential(1)}, ${w.toExponential(1)} deg wide, ${v.toExponential(1)} m/s` : '';
}
const DT = [1 / 60, 1 / 60, 0.022, 0.056, 0.1, 1 / 120];
export async function runCase(c, { presets }) {
  const { worldAt } = await import('./node/world.mjs'), { world, env } = await worldAt('islands'), R = rng(5), out = [], add = (name, why, what = '') => out.push({ name: `${c.id}: ${name}`, ok: !why, why: why || what });
  if (c.shake) { // (its jitter is chance's: how big, how it dies down, and that it does)
    const ac = new Aircraft(structuredClone(presets[0]), REALISM.pilot), [, b] = pair(); ac.spawn(env, new THREE.Vector3(0, 0, 0), 0, { air: true, alt: 900, speed: 60 }); b.set('orbit', ac); b.update(1 / 60, ac, world); const at = b.cam.position.clone(); b.shake(1.5); b.shake(1.5); let far = 0, late = 0;
    for (let i = 0; i < 240; i++) { b.update(1 / 60, ac, world); const d = b.cam.position.distanceTo(at); if (i < 5) far = Math.max(far, d); if (i > 200) late = Math.max(late, d); } add('shaken by at most two, then still', far > 0.03 && far < 0.27 && late < 1e-4 ? '' : `${far} m, then ${late} m`); ac.end(); return out;
  }
  if (c.foot) {
    const ac = new Aircraft(structuredClone(presets[0]), REALISM.pilot), T = [], W = world.wallBoxes(0, 0, 9e3, []); ac.spawn(env, new THREE.Vector3(0, 0, 0), 0.4); let bad = '', near = 0;
    const spots = [...Array.from({ length: 12 }, () => W[Math.floor(R() * W.length)]).filter(Boolean).map((B) => [B.x + B.ux * (B.hl + 1.2), B.z + B.uz * (B.hl + 1.2)]), [ac.x.x + 4, ac.x.z + 3], [ac.x.x - 3, ac.x.z - 5]];
    for (const [x0, z0] of spots) {
      const rigs = pair(), w = { x: new THREE.Vector3(x0, 0, z0), heading: R() * 6, speed: 0 }; rigs[1].onFoot();
      for (let i = 0; i < 90 && !bad; i++) {
        const dt = DT[i % 6]; w.heading += (R() - 0.4) * 0.2; w.speed = i % 40 < 30 ? 3 : 0; w.x.x -= Math.sin(w.heading) * w.speed * dt; w.x.z -= Math.cos(w.heading) * w.speed * dt; w.x.y = world.groundAt(w.x.x, w.x.z).h;
        const side = i % 3 ? R() : 0, held = i % 50 > 35 ? performance.now() : -1e9, turn = i % 50 > 35 ? 0.05 : 0; both(rigs, (r) => { r.walkSide = side; r.lastDrag = held; r.look.held = held > 0 ? 1 : 0; r.look.yaw += turn; r.look.pitch -= turn * 0.5; if (i > 60) r.look.dist = 2; });
        rigs[0].updateWalk(dt, w, world, env, (p) => reach(ac, p.clone().setY(p.y - 1)) < 0.15); rigs[1].updateWalk(dt, w, world, env, ac); if (rigs[0].cam.position.distanceTo(w.x) < 3) near++; if (!i) both(rigs, (r) => { r.vel.set(0, 0, 0); }); const o = off(...rigs) || (Math.abs(rigs[0].walkYawNow() - rigs[1].walkYawNow()) > 1e-9 ? 'its heading' : ''); if (o) bad = `at ${x0.toFixed()}, ${z0.toFixed()} frame ${i}: ${o}`;
      } rigs[1].free();
    } add('the same behind a walker', bad || (near < 20 ? `never pulled in (${near})` : ''), `${spots.length} walks, ${near} frames pulled in`); ac.end(); return out;
  }
  const ac = new Aircraft(structuredClone(presets.find((p) => p.name === c.id)), REALISM.pilot), up = !ac.isCar && !ac.isBoat; ac.viewQ = null;
  for (const way of WAYS) {
    const rigs = pair(); let bad = ''; ac.spawn(env, new THREE.Vector3(0, 0, 0), 0.7, up ? { air: true, alt: 700, speed: ac.isRocket ? 30 : 70, pitch: ac.isRocket ? 1.5 : 0 } : {}); if (!up) ac.v.set(3, 0, -9); both(rigs, (r) => { r.lastDrag = -1e9; r.set(way, ac); });
    for (let i = 0; i < 160 && !bad; i++) {
      const dt = DT[i % 6], moved = i > 60 && i < 90 ? dt * 0.3 : dt, focus = i > 130 ? new THREE.Vector3(ac.x.x + 5, ac.x.y - 3, ac.x.z) : null, held = i % 50 > 30 ? performance.now() : -1e9, turn = i % 50 > 30 ? 0.04 : 0;
      ac.setControls({ pitch: Math.sin(i / 20) * 0.6, roll: Math.cos(i / 15) * 0.7, yaw: 0, throttle: 0.9 }); if (i === 100 && way !== 'cockpit') { ac.x.x += 4200; ac.v.multiplyScalar(0.02); } ac.step(moved, env); ac.events.length = 0; if (ac.dead) break; if (i === 120) both(rigs, (r) => { r.look.dist = 1.7; r.cam.aspect = 0.6; });
      both(rigs, (r) => { r.lastDrag = held; r.dragging = i > 150; r.look.held = i > 150 ? 2 : held > 0 ? 1 : 0; r.look.yaw += turn; r.look.pitch += turn * 0.4; r.update(dt, ac, world, focus, moved); if (!i) r.vel.set(0, 0, 0); }); bad = off(...rigs) || (way === 'cockpit' && !focus && rigs[0].near !== rigs[1].near ? 'its near plane' : ''); if (bad) bad = `frame ${i}: ${bad}`;
    } add(way, bad); rigs[1].free();
  } ac.end(); return out;
}

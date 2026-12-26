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
export const cases = () => [...KINDS.map((id) => ({ id, world: 'islands', cost: 1 })), { id: 'on foot', foot: true, world: 'islands', cost: 1 }, { id: 'shaken', shake: true, world: 'islands', cost: 1 }, { id: 'under a deck', deck: true, world: 'islands', cost: 1 }];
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
  if (c.deck) { // a car and, 6.5 m over its ground, a deck of the new roads' (kern/parts.h) 32 m wide and 60 long: driven in under it, along and out
    const { WorldK } = await import('../../src/worldK.js'), { putIn } = await import('../../src/kernMod.js'), { openParts } = await import('../../src/squareWork.js'), { LIBRARY, NAMES, square } = await import('./parts.js'), E = WorldK.of(world).E;
    const ac = new Aircraft(structuredClone(presets.find((p) => p.name === 'Dune Buggy')), REALISM.pilot), run = (deck, way) => {
      const [, b] = pair(); ac.spawn(env, new THREE.Vector3(0, 0, 0), 0, {}); const y = ac.x.y, x0 = ac.x.x, z0 = ac.x.z, a = Math.floor(x0 / 400), q = Math.floor((z0 - 80) / 400);
      if (deck) { const p = putIn(E, new Uint8Array(9).fill(7)); E.squareIndex(a - 1, q - 1, 3, 3, p); E.hfree(p); const T = (s) => putIn(E, new TextEncoder().encode(s + '\0')), B = LIBRARY(); E.partLibrary(putIn(E, B), B.length, T(NAMES.map((s) => s + '\n').join('')), T('gone\n')); E.partPut(putIn(E, openParts(square(a, q, [{ p: 'deck', x: x0 - a * 400, y: y + 6.5, z: z0 - 110 - q * 400, s: [4, 1, 6] }]), a, q, NAMES.length))); }
      b.lastDrag = -1e9; b.look.pitch = 0.35; b.set(way, ac); const Y = [], P = []; let inside = 0, step = 0; for (let i = 0; i < 700; i++) { ac.x.set(x0, y, z0 - i * 0.25); ac.v.set(0, 0, -15); b.lastDrag = performance.now(); b.update(1 / 60, ac, world); const c = b.cam.position, over = c.z > z0 - 110 && c.z < z0 - 50; if (over && c.y > y + 6.5 && c.y < y + 7) inside++; const under = ac.x.z > z0 - 109 && ac.x.z < z0 - 51; if (under && over && c.y > y + 6.5) step++; Y.push(c.y - y); P.push(c.distanceTo(ac.x)); }
      b.free(); E.squareForget(); return { inside, step, most: Math.max(...Y), end: Y.at(-1), near: Math.min(...P) }; };
    for (const way of ['chase', 'orbit']) { const was = run(false, way), now = run(true, way); add(`${way}: would go through it, and does not`, was.step > 20 && !now.inside && !now.step && now.near > 2 && Math.abs(now.end - was.end) < 0.3 ? '' : JSON.stringify([was, now])); } ac.end(); return out;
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

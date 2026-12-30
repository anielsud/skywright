// Node suite: the flight's cameras (kern/cameras.h): every view round a few kinds of vehicle flown about over the islands, at uneven frame times (finite, over the ground, by the vehicle, the same
// twice); a shake that dies down; a chase that does not go through a deck; and on foot, never inside a building.
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Eye, WAYS } from './eye.js';
import { rng } from './bench.js';

export const nodeSuite = { files: ['kern/cameras.h', 'kern/game.cpp', 'src/cameras.js', 'src/peopleK.js', 'src/flightK.js', 'src/stations.js', 'tools/test/eye.js', 'tools/test/camerask.js'] };
const KINDS = ['Kestrel', 'Rocket', 'Dune Buggy', 'Speedboat'], DT = [1 / 60, 1 / 60, 0.022, 0.056, 0.1, 1 / 120];
export const cases = () => [...KINDS.map((id) => ({ id, world: 'islands', cost: 1 })), { id: 'on foot', foot: true, world: 'islands', cost: 1 }, { id: 'shaken', shake: true, world: 'islands', cost: 1 }, { id: 'under a deck', deck: true, world: 'islands', cost: 1 },
  ...[['lauterbrunnen', 0], ['lauterbrunnen', 60], ['nyc', 0]].map(([world, leave]) => ({ id: `${world}: ${leave ? 'out of' : 'into'} a tunnel`, tunnel: true, leave, world, cost: world === 'nyc' ? 20 : 5 })), ...['lauterbrunnen', 'nyc'].map((world) => ({ id: `${world}: low roofs`, low: true, world, cost: 4 }))];
const INF = Infinity, camera = () => new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 6e4);
export async function runCase(c, { presets }) {
  if (c.low) { // in the same tunnel as what it follows, whatever its height: between that floor and that roof, never through a wall, and with no jump (fixtures/tunnelPaths.json: the ones that were hard)
    const { worldAt, settle, envOf } = await import('./node/world.mjs'), S = await import('./node/scenes.mjs'), { WorldK } = await import('../../src/worldK.js'), { readFileSync } = await import('node:fs'), { world } = await worldAt(c.world), E = WorldK.of(world).E, P = E.halloc(80) >>> 0, out = [];
    const ask = (x, y, z) => { new Float64Array(E.memory.buffer, P, 3).set([x, y, z]); E.squareAsk(P, 1, P + 24); const o = new Float64Array(E.memory.buffer, P + 24, 7); return { h: o[1] < 0 ? NaN : o[0], roof: o[5] }; };
    for (const { name, path } of JSON.parse(readFileSync(new URL('./fixtures/tunnelPaths.json', import.meta.url))).filter((t) => t.place === c.world)) {
      settle(world, path[path.length >> 1][0], path[path.length >> 1][2]); const seen = (cam, p) => { const a = ask(cam.x, p[1] + 0.5, cam.z), slope = 3; return !(Math.abs(a.h - p[1]) < slope) || cam.y < a.h + 0.2 || cam.y > a.roof - 0.1; }, high = (p) => { const a = ask(p[0], p[1] + 0.5, p[2]); return a.roof - a.h; };
      for (const way of ['chase', 'orbit']) { let n = 0, bad = 0, jump = 0, was = null, at = '', low = INF; S.follow(world, path, way, { each: ({ ac, cam, p, i }) => { const r = cam.clone().sub(ac.x); if (was && i > 5) jump = Math.max(jump, r.distanceTo(was)); was = r; if (!(high(p) < 8)) return; n++; low = Math.min(low, high(p)); if (seen(cam, p)) { bad++; at ||= `at ${p.map(Math.round)}, the camera ${cam.toArray().map(Math.round)}`; } } });
        out.push({ name: `${c.id}: ${name}: ${way}: the camera is in it too`, ok: n > 5 && !bad && (way === 'orbit' || jump < 2), why: `${low.toFixed(1)} m high, ${bad} of ${n} frames outside ${at}; moves at most ${jump.toFixed(2)} m in a frame` }); }
      { const near = (p, up) => new Float64Array(E.memory.buffer, E.sndRound(p[0], p[1] + up, p[2], 1, 0), 4)[0], under = path.filter((p) => high(p) < 7.5), told = under.filter((p) => near(p, 1.5) > 0), over = path.filter((p) => near(p, 80) > 0); out.push({ name: `${c.id}: ${name}: the echo is told of the roof, and of none 80 m up (kern/enclosed.h)`, ok: under.length > 1 && told.length === under.length && !over.length, why: `${told.length} of ${under.length} under it, ${over.length} over it` }); }
      const cam = camera(), eye = new Eye(cam), env = envOf(world); let n = 0, bad = 0, at = ''; for (let k = 0, m = Math.max(1, (path.length - 1) / 12); k + 1 < path.length; k += m) { const q = Math.floor(k), p = path[q].map((v, e) => (v + path[q + 1][e]) / 2); if (!(high(p) < 8)) continue; eye.onFoot(); for (let i = 0; i < 24; i++) { eye.walk(1 / 20, { x: new THREE.Vector3(...p), heading: i * Math.PI / 12, speed: 2 }, world, env); if (i < 2) continue; n++; if (seen(cam.position, p)) { bad++; at ||= `at ${p.map(Math.round)}, the camera ${cam.position.toArray().map(Math.round)}`; } } } eye.free();
      out.push({ name: `${c.id}: ${name}: on foot: the camera is in it too`, ok: n > 5 && !bad, why: `${bad} of ${n} frames outside ${at}` });
    }
    E.hfree(P); return out;
  }
  if (c.tunnel) { // the camera goes in with the car, between the floor and the roof, not over the land above (#869)
    const { worldAt } = await import('./node/world.mjs'), S = await import('./node/scenes.mjs'), { world } = await worldAt(c.world), out = [];
    for (const way of c.world === 'nyc' ? ['chase'] : ['chase', 'orbit']) { let n = 0, hi = -INF, lo = INF, jump = 0, was = null; const r = await S.tunnel(world, c.world, { T: 11, way, out: c.leave, each: ({ ac, cam, floor, inside }) => { const d = was ? cam.distanceTo(was) : 0; was = cam.clone(); if (way === 'chase') jump = Math.max(jump, d); hi = Math.max(hi, cam.y - ac.x.y); if (inside) { n++; lo = Math.min(lo, cam.y - floor); } } }); r.ac.end();
      out.push({ name: `${c.id}: ${way}: the camera stays with the car`, ok: n > 60 && hi < 9 && lo > 0.8 && jump < 2.5, why: `${n} steps inside; at most ${hi.toFixed(1)} m over the car, at least ${lo.toFixed(1)} over the floor; ${jump.toFixed(2)} m in a frame` }); }
    return out;
  }
  const { worldAt } = await import('./node/world.mjs'), { world, env } = await worldAt('islands'), R = rng(5), out = [], add = (name, why, what = '') => out.push({ name: `${c.id}: ${name}`, ok: !why, why: why || what });
  if (c.shake) { // (its jitter is chance's: how big, how it dies down, and that it does)
    const ac = new Aircraft(structuredClone(presets[0]), REALISM.pilot), b = new Eye(camera()); ac.spawn(env, new THREE.Vector3(0, 0, 0), 0, { air: true, alt: 900, speed: 60 }); b.set('orbit'); b.update(1 / 60, ac, world); const at = b.cam.position.clone(); b.shake(1.5); b.shake(1.5); let far = 0, late = 0;
    for (let i = 0; i < 240; i++) { b.update(1 / 60, ac, world); const d = b.cam.position.distanceTo(at); if (i < 5) far = Math.max(far, d); if (i > 200) late = Math.max(late, d); } add('shaken by at most two, then still', far > 0.03 && far < 0.27 && late < 1e-4 ? '' : `${far} m, then ${late} m`); b.free(); ac.end(); return out;
  }
  if (c.deck) { // a car and, 6.5 m over its ground, a deck of the new roads' (kern/parts.h) 32 m wide and 60 long: driven in under it, along and out
    const { WorldK } = await import('../../src/worldK.js'), { putIn } = await import('../../src/kernMod.js'), { openParts } = await import('../../src/jobsK.js'), { LIBRARY, NAMES, square } = await import('./parts.js'), E = WorldK.of(world).E;
    const ac = new Aircraft(structuredClone(presets.find((p) => p.name === 'Dune Buggy')), REALISM.pilot), run = (deck, way) => {
      const b = new Eye(camera()); ac.spawn(env, new THREE.Vector3(0, 0, 0), 0, {}); const y = ac.x.y, x0 = ac.x.x, z0 = ac.x.z, a = Math.floor(x0 / 400), q = Math.floor((z0 - 80) / 400);
      if (deck) { const p = putIn(E, new Uint8Array(9).fill(7)); E.squareIndex(a - 1, q - 1, 3, 3, p); E.hfree(p); const T = (s) => putIn(E, new TextEncoder().encode(s + '\0')), B = LIBRARY(); E.partLibrary(putIn(E, B), B.length, T(NAMES.map((s) => s + '\n').join('')), T('gone\n')); E.partPut(putIn(E, openParts(square(a, q, [{ p: 'deck', x: x0 - a * 400, y: y + 6.5, z: z0 - 110 - q * 400, s: [4, 1, 6] }]), a, q, NAMES.length))); }
      b.look.pitch = 0.35; b.set(way); const Y = [], P = []; let inside = 0, step = 0; for (let i = 0; i < 700; i++) { ac.x.set(x0, y, z0 - i * 0.25); ac.v.set(0, 0, -15); b.look.held = 1; b.update(1 / 60, ac, world); const c = b.cam.position, over = c.z > z0 - 110 && c.z < z0 - 50; if (over && c.y > y + 6.5 && c.y < y + 7) inside++; const under = ac.x.z > z0 - 109 && ac.x.z < z0 - 51; if (under && over && c.y > y + 6.5) step++; Y.push(c.y - y); P.push(c.distanceTo(ac.x)); }
      b.free(); E.squareForget(); return { inside, step, most: Math.max(...Y), end: Y.at(-1), near: Math.min(...P) }; };
    for (const way of ['chase', 'orbit']) { const was = run(false, way), now = run(true, way); add(`${way}: would go through it, and does not`, was.step > 20 && !now.inside && !now.step && now.near > 2 && Math.abs(now.end - was.end) < 0.3 ? '' : JSON.stringify([was, now])); } ac.end(); return out;
  }
  if (c.foot) { // walks up to buildings: the eye stays by the walker and out of every wall, and comes in close where one is behind
    const ac = new Aircraft(structuredClone(presets[0]), REALISM.pilot), W = world.wallBoxes(0, 0, 9e3, []); ac.spawn(env, new THREE.Vector3(0, 0, 0), 0.4); let bad = '', near = 0, frames = 0;
    const inside = (p, by) => world.wallBoxes(p.x, p.z, 1, []).some((B) => { const dx = p.x - B.x, dz = p.z - B.z; return p.y > B.y0 && p.y < B.y1 && Math.abs(dx * B.ux + dz * B.uz) < B.hl + by && Math.abs(-dx * B.uz + dz * B.ux) < B.hw + by; });
    const spots = Array.from({ length: 12 }, () => W[Math.floor(R() * W.length)]).filter(Boolean).map((B) => [B.x + B.ux * (B.hl + 1.2), B.z + B.uz * (B.hl + 1.2)]);
    for (const [x0, z0] of spots) {
      const b = new Eye(camera()), w = { x: new THREE.Vector3(x0, 0, z0), heading: R() * 6, speed: 0 }; b.onFoot();
      for (let i = 0; i < 90 && !bad; i++) {
        const dt = DT[i % 6]; w.heading += (R() - 0.4) * 0.2; w.speed = i % 40 < 30 ? 3 : 0; w.x.x -= Math.sin(w.heading) * w.speed * dt; w.x.z -= Math.cos(w.heading) * w.speed * dt; w.x.y = world.groundAt(w.x.x, w.x.z).h;
        b.walk(dt, w, world, env, ac); const p = b.cam.position, d = p.distanceTo(w.x); frames++; if (d < 3) near++;
        if (![p.x, p.y, p.z].every(Number.isFinite) || d > 12) bad = `at ${x0.toFixed()}, ${z0.toFixed()} frame ${i}: ${d} m from the walker`;
        else if (p.y < world.heightAt(p.x, p.z) - 0.05) bad = `under the ground at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
        else if (i > 30 && !inside(w.x, 0.5) && inside(p, -0.1)) bad = `in a building at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}, frame ${i}`;
      } b.free();
    } add('by the walker, out of the buildings, over the ground', bad || (near < 20 ? `never pulled in (${near})` : ''), `${spots.length} walks, ${near} of ${frames} frames pulled in`); ac.end(); return out;
  }
  for (const way of WAYS) {
    const run = () => {
      const ac = new Aircraft(structuredClone(presets.find((p) => p.name === c.id)), REALISM.pilot), up = !ac.isCar && !ac.isBoat, b = new Eye(camera()), seen = []; let bad = ''; ac.viewQ = null; ac.spawn(env, new THREE.Vector3(0, 0, 0), 0.7, up ? { air: true, alt: 700, speed: ac.isRocket ? 30 : 70, pitch: ac.isRocket ? 1.5 : 0 } : {}); if (!up) ac.v.set(3, 0, -9); b.set(way);
      for (let i = 0; i < 160 && !bad; i++) {
        const dt = DT[i % 6]; ac.setControls({ pitch: Math.sin(i / 20) * 0.6, roll: Math.cos(i / 15) * 0.7, yaw: 0, throttle: 0.9 }); ac.step(dt, env); ac.events.length = 0; if (ac.dead) break;
        b.update(dt, ac, world); const p = b.cam.position, d = p.distanceTo(ac.x), q = b.cam.quaternion; seen.push(p.x, p.y, p.z);
        if (![p.x, p.y, p.z, q.x, q.y, q.z, q.w, b.cam.fov].every(Number.isFinite)) bad = `frame ${i}: not a number`; else if (way !== 'cockpit' && p.y < world.heightAt(p.x, p.z) - 0.1) bad = `frame ${i}: under the ground`; else if (d > (way === 'cockpit' ? 30 : way === 'tower' || way === 'flyby' ? 3000 : 200)) bad = `frame ${i}: ${d.toFixed()} m from it`; else if (!(b.cam.fov > 1 && b.cam.fov < 130)) bad = `frame ${i}: ${b.cam.fov} degrees wide`;
      } b.free(); ac.end(); return { bad, seen };
    };
    const a = run(), z = run(); add(way, a.bad || (a.seen.length !== z.seen.length || a.seen.some((v, i) => Math.abs(v - z.seen[i]) > 1e-6) ? 'not the same twice' : a.seen.length < 30 ? 'hardly a frame' : ''), `${a.seen.length / 3} frames`);
  } return out;
}

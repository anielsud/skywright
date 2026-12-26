// Node suite: the street traffic in C++ (kern/traffic.h, src/trafficK.js) against the JavaScript it was ported from
// (tools/test/ref/vehicles.js): both on one World, from the same seed, a minute of game time with the camera flying about.
// Every car on the same lane, as far along it, at the same speed, every frame: one car deciding otherwise once would send
// the whole street another way. And the birds: they keep over the ground and near their flock, and one that's hit is gone.
import * as THREE from 'three';
import { Stage } from '../../src/place.js';
import { birdsDrawn } from './ref/airlayers/drawn.js';
import { Vehicles } from '../../src/vehicles.js';
import { Vehicles as Ref } from './ref/vehicles.js';
import { trafficModels, trafficModelsNow } from '../../src/trafficModels.js';
import { trafficModels as was } from './ref/trafficModels.js';
export const nodeSuite = { files: ['kern/traffic.h', 'kern/motors.h', 'src/trafficModels.js', 'tools/test/ref/trafficModels.js', 'kern/fmath.h', 'kern/game.cpp', 'src/trafficK.js', 'src/worldK.js', 'src/vehicles.js', 'src/traffic.js', 'src/roadLanes.js', 'src/laneGraph.js', 'tools/test/ref/vehicles.js', 'tools/test/traffick.js'], headless: true };
export const cases = () => [{ id: 'nyc', world: 'nyc', cost: 8 }, { id: 'islands', world: 'islands', cost: 3 }, { id: 'birds', world: 'islands', cost: 2 }, { id: 'let go', world: 'islands', cost: 2 }];

const lane = (L) => (!L ? 'none' : L.loop ? 'loop' : L.transient ? `turn ${L.node} to ${typeof L.then === 'number' ? L.K.lane(L.then).i : L.then?.i}` : `${L.i}`);
export async function runCase(c, { presets }) {
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt(c.world), out = []; W.reset();
  if (c.id === 'let go') { // ground that comes in while the traffic is there, once the World's module was made again, and after the World let go of it, when it is told no more
    const { Vehicles } = await import('../../src/vehicles.js'), { WorldK } = await import('../../src/worldK.js'), b = { x0: -9000, z0: -9000, x1: 9000, z1: 9000 }, n = W.layout.subs.length;
    for (const [name, f] of [['as it is', () => {}], ['the module made again', () => { W.kern.H = {}; WorldK.of(W); }], ['its World gone', (V) => V.gone()]]) {
      const V = new Vehicles(new Stage(), W); let why = ''; f(V); try { for (const q of [...W.layout.subs]) q(b); } catch (e) { why = e.message; } if (name === 'its World gone' && W.layout.subs.length !== n) why ||= 'still told of ground'; V.dispose(); out.push({ name: `new ground, ${name}`, ok: !why && W.layout.subs.length === n, why: why || `${W.layout.subs.length} told of ground after, ${n} before` }); }
    return out; }
  if (c.id === 'birds') {
    const { Traffic } = await import('../../src/traffic.js'), T = new Traffic(new Stage(), W, presets), K = T.vehicles.K, F = T.flocks[2], cam = new THREE.Vector3(), one = () => { F.left; return F.one.clone(); };
    let low = 0, far = 0, bad = 0; const n0 = F.left, was = one(); cam.copy(F.c);
    for (let f = 0; f < 1200; f++) { K.fly(1 / 60, cam); if (f % 20) continue; cam.copy(F.c); for (const q of T.flocks) { q.left; const p = q.one; if (![p.x, p.y, p.z].every(Number.isFinite)) bad++; else { if (p.y < W.heightAt(p.x, p.z) - 1) low++; if (p.distanceTo(q.c) > 250) far++; } } }
    const moved = was.distanceTo(one()), hit = T.birdStrikes(one(), 2), left = F.left, drawn = birdsDrawn(K)[1]; T.dispose();
    return [{ name: 'birds: they fly, over the ground, by their flock', ok: !bad && !low && !far && moved > 5, why: `${bad} nowhere, ${low} under the ground, ${far} strayed; one went ${moved.toFixed(0)} m` },
      { name: 'birds: one flown into is gone', ok: hit.length > 0 && left === n0 - hit.length, why: `${hit.length} hit, ${n0} -> ${left}` }, { name: 'birds: those near are drawn', ok: drawn > 0, why: `${drawn} drawn` }];
  }
  await Promise.all([was(), trafficModels()]); /* (each has its own: one's in and the other's not, and the cars are of other lengths) */ if (!trafficModelsNow()) return [{ name: `${c.id}: the cars' models are read`, ok: false }];
  const a = new Ref(new Stage(), W), b = new Vehicles(new Stage(), W); a.disposed = b.disposed = true; await Promise.all([a.lanesReady, b.lanesReady]);
  const cam = new THREE.Vector3(), home = W.crowd?.ts || [0, 0], bad = []; let worst = 0, tJ = 0, tC = 0, turns = 0, stood = 0, seen = 0; const N = 60 * 60, last = a.cars.map((q) => q.path);
  for (let f = 0; f < N && !bad.length; f++) {
    const t = f / 60; cam.set(home[0] + 900 * Math.sin(t / 9), 60, home[1] + 900 * Math.sin(t / 13)); const t0 = performance.now(); a.update(1 / 60, cam); const t1 = performance.now(); b.update(1 / 60, cam); tJ += t1 - t0; tC += performance.now() - t1;
    for (let i = 0; i < a.cars.length; i++) { const p = a.cars[i], q = b.cars[i], d = Math.max(Math.abs(p.s - q.s), Math.abs(p.v - q.v)); worst = Math.max(worst, d); if (p.path !== last[i]) { last[i] = p.path; turns++; } seen++; if (p.v < 0.3) stood++;
      if (!(d <= 1e-6) || lane(p.path) !== lane(q.path)) { if (bad.length < 4) bad.push(`${t.toFixed(2)} s: car ${i} (${p.type}) lane ${lane(p.path)} s ${p.s.toFixed(4)} v ${p.v.toFixed(4)}, now lane ${lane(q.path)} s ${q.s.toFixed(4)} v ${q.v.toFixed(4)}`); } }
  }
  const same = a.cars.length === b.cars.length && a.cars.every((q, i) => { const k = new THREE.Color(q.color), o = b.cars[i]; return q.type === o.type && Math.abs(k.r - o.r) + Math.abs(k.g - o.g) + Math.abs(k.b - o.b) < 1e-9; }); a.dispose(); b.dispose();
  out.push({ name: `${c.id}: the same cars`, ok: same, why: `${a.cars.length} and ${b.cars.length}` });
  out.push({ name: `${c.id}: every car drives as it did`, ok: !bad.length && turns > 20, why: bad.join('; ') || `${a.cars.length} cars, ${turns} changes of lane, standing ${(100 * stood / seen).toFixed(0)}% of the time; most apart ${worst.toExponential(1)}; ${(tJ / N).toFixed(3)} ms a frame, now ${(tC / N).toFixed(3)}` });
  return out;
}

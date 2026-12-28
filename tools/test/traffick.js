// Node suite: the street traffic (kern/traffic.h, src/trafficK.js): half a minute of it with the camera flying about: every car on a lane at a believable speed, most of them going, lanes changed at
// the junctions, the same twice from the same start; ground coming in while it's there; and the birds: they keep over the ground and near their flock, and one that's hit is gone.
import * as THREE from 'three';
import { Stage } from '../../src/place.js';
import { birdsDrawn } from './records.js';
import { Vehicles } from '../../src/vehicles.js';
import { trafficModels, trafficModelsNow } from '../../src/trafficModels.js';
import { mulberry32 } from '../../src/noise.js';
import { roadStart } from '../../src/landStart.js';
export const nodeSuite = { files: ['kern/traffic.h', 'kern/motors.h', 'src/trafficModels.js', 'kern/fmath.h', 'kern/game.cpp', 'src/trafficK.js', 'src/worldK.js', 'src/vehicles.js', 'src/traffic.js', 'kern/driving.h', 'src/squares.js', 'tools/test/records.js', 'tools/test/traffick.js'], headless: true };
export const cases = () => [{ id: 'nyc', world: 'nyc', cost: 4 }, { id: 'islands', world: 'islands', cost: 2 }, { id: 'birds', world: 'islands', cost: 2 }, { id: 'let go', world: 'islands', cost: 2 }];

export async function runCase(c, { presets }) {
  const { worldAt, settle } = await import('./node/world.mjs'), { world: W } = await worldAt(c.world), out = []; W.reset();
  if (c.id === 'let go') { // ground that comes in while the traffic is there, and after the World let go of it, when it is told no more
    const b = { x0: -9000, z0: -9000, x1: 9000, z1: 9000 }, n = W.squares.subs.length;
    for (const [name, f] of [['as it is', () => {}], ['its World gone', (V) => V.gone()]]) {
      const V = new Vehicles(new Stage(), W); let why = ''; f(V); try { for (const q of [...W.squares.subs]) q(b); } catch (e) { why = e.message; } if (name === 'its World gone' && W.squares.subs.length !== n) why ||= 'still told of ground'; V.dispose(); out.push({ name: `new ground, ${name}`, ok: !why && W.squares.subs.length === n, why: why || `${W.squares.subs.length} told of ground after, ${n} before` }); }
    return out; }
  if (c.id === 'birds') {
    const { Traffic } = await import('../../src/traffic.js'), T = new Traffic(new Stage(), W, presets), K = T.vehicles.K, F = T.flocks[2], cam = new THREE.Vector3(), one = () => { F.left; return F.one.clone(); };
    let low = 0, far = 0, bad = 0; const n0 = F.left, was = one(); cam.copy(F.c);
    for (let f = 0; f < 1200; f++) { K.fly(1 / 60, cam); if (f % 20) continue; cam.copy(F.c); for (const q of T.flocks) { q.left; const p = q.one; if (![p.x, p.y, p.z].every(Number.isFinite)) bad++; else { if (p.y < W.heightAt(p.x, p.z) - 1) low++; if (p.distanceTo(q.c) > 250) far++; } } }
    const moved = was.distanceTo(one()), hit = T.birdStrikes(one(), 2), left = F.left, drawn = birdsDrawn(K)[1]; T.dispose();
    return [{ name: 'birds: they fly, over the ground, by their flock', ok: !bad && !low && !far && moved > 5, why: `${bad} nowhere, ${low} under the ground, ${far} strayed; one went ${moved.toFixed(0)} m` },
      { name: 'birds: one flown into is gone', ok: hit.length > 0 && left === n0 - hit.length, why: `${hit.length} hit, ${n0} -> ${left}` }, { name: 'birds: those near are drawn', ok: drawn > 0, why: `${drawn} drawn` }];
  }
  await trafficModels(); if (!trafficModelsNow()) return [{ name: `${c.id}: the cars' models are read`, ok: false }];
  const p0 = roadStart(W).pos, home = W.crowd?.ts || [p0.x, p0.z], dice = Math.random; settle(W, ...home);
  const drive = async () => {
    Math.random = mulberry32(4); W.reset(); const { WorldK } = await import('../../src/worldK.js'); WorldK.of(W).E.rdChance(7);
    const V = new Vehicles(new Stage(), W); V.disposed = true; const cam = new THREE.Vector3(), last = V.cars.map((q) => q.path), r = { n: V.cars.length, parked: V.K.parked, turns: 0, stood: 0, seen: 0, bad: '', at: [] };
    for (let f = 0; f < 1800 && !r.bad; f++) {
      cam.set(home[0] + 900 * Math.sin(f / 540), 60, home[1] + 900 * Math.sin(f / 780)); V.update(1 / 60, cam); if (f % 6) continue;
      V.cars.forEach((q, i) => { if (q.path === null || q.path < 1 << 20) return; if (q.path !== last[i]) { last[i] = q.path; r.turns++; } r.seen++; if (q.v < 0.3) r.stood++; if (!(Number.isFinite(q.s) && q.v >= 0 && q.v < 45)) r.bad ||= `frame ${f}: car ${i} at ${q.s}, ${q.v} m/s`; });
      if (f % 600 === 594) r.at.push(...V.cars.flatMap((q) => [q.s, q.v]));
    }
    V.dispose(); return r;
  };
  try {
    const a = await drive(), b = await drive();
    /* a town's parked cars stand clear of each other: no corner or middle of one inside another */
    const into = (p, q) => [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0]].some(([i, j]) => { const l = 2.1 * i, w = 0.85 * j, x = p.p.x + p.s * l + p.c * w - q.p.x, z = p.p.z + p.c * l - p.s * w - q.p.z; return Math.abs(x * q.s + z * q.c) < 2.1 && Math.abs(x * q.c - z * q.s) < 0.85; });
    const town = a.parked.filter((p) => p.type !== 'cart' && p.type !== 'firetruck'), hit = town.filter((p, i) => town.some((q, j) => j !== i && into(p, q))).length; out.push({ name: `${c.id}: no parked car stands in another`, ok: !hit && town.length > 5, why: `${hit} of ${town.length}` });
    out.push({ name: `${c.id}: the cars drive, at believable speeds`, ok: !a.bad && a.n > 5 && a.turns > 10 && a.stood < a.seen * 0.8, why: a.bad || `${a.n} cars, ${a.turns} changes of lane, standing ${(100 * a.stood / a.seen).toFixed()}% of the time` });
    out.push({ name: `${c.id}: the same twice from the same start`, ok: a.at.length > 0 && a.at.length === b.at.length && a.at.every((x, i) => Math.abs(x - b.at[i]) < 1e-6), why: `${a.at.length} numbers, ${b.at.length}` });
  } finally { Math.random = dice; }
  return out;
}

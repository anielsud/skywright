// Node suite: what a place is set up with as a flight starts, in C++, against the JavaScript it was (tools/test/ref/setting/): the cars (kern/cars.h: every one that drives, its lane, speed and
// paint, those of the new roads, the parked ones), in all four places, at every detail, with and without the new roads' squares; and where a flight on a road starts (kern/roadStart.h).
import * as THREE from 'three';
import { Stage } from '../../src/place.js';
import { Vehicles } from '../../src/vehicles.js';
import { carsOf } from './ref/setting/cars.js';
export const nodeSuite = { files: ['kern/cars.h', 'kern/lanes.h', 'src/vehicles.js', 'src/roadLanes.js', 'src/trafficK.js', 'tools/test/ref/setting/cars.js', 'tools/test/settingk.js'], headless: true };
export const cases = () => ['nyc', 'islands', 'canyon', 'lauterbrunnen'].map((world) => ({ id: world, world, cost: world === 'nyc' ? 6 : 2 }));

const TIERS = [['low', 'low'], ['medium', 'medium'], ['high', 'high'], ['high', 'ultra']], COL = new THREE.Color();
export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt(c.world), out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  for (const [base, tier] of TIERS) for (const fresh of W.squares ? [true] : [false]) {
    const w = Object.create(W, { qBase: { value: base }, qName: { value: tier } }), R = carsOf(w, base, tier, fresh ? W.squares : null), V = new Vehicles(new Stage(), w); V.disposed = true; const bad = [], say = (s) => { if (bad.length < 3) bad.push(s); };
    const same = (o, q, what) => { COL.set(o.color); if (o.type !== q.type || Math.abs(COL.r - q.r) + Math.abs(COL.g - q.g) + Math.abs(COL.b - q.b) > 1e-9) say(`${what}: ${o.type} ${o.color.toString(16)}, now ${q.type} ${q.r} ${q.g} ${q.b}`); };
    if (R.movers.length !== V.cars.length) say(`${R.movers.length} cars, now ${V.cars.length}`); else R.movers.forEach((o, i) => { const q = V.cars[i]; same(o, q, `car ${i}`); const on = R.on[i]; if (!on) { if (q.path) say(`car ${i} on a lane`); return; }
      const [p, s, v, want] = on, L = q.path; if ((p.loop ? !L.loop : L.i !== p.i) || Math.abs(L.total - p.total) > 1e-6 || Math.abs(q.s - s) + Math.abs(q.v - v) + Math.abs(q.want - want) > 1e-6) say(`car ${i} on ${p.i ?? 'the apron'} of ${p.total} at ${s}, ${v}, ${want}; now ${L.i} of ${L.total} at ${q.s}, ${q.v}, ${q.want}`); });
    const P = V.parked; if (P.length !== R.parked.length) say(`${R.parked.length} parked, now ${P.length}`); else R.parked.forEach((o, i) => { const q = P[i]; same(o, q, `parked ${i}`); if (Math.hypot(o.p.x - q.p.x, o.p.z - q.p.z) > 1e-6 || Math.abs(o.p.y - q.p.y) > 1e-3 || Math.abs(Math.sin(o.yaw) - q.s) + Math.abs(Math.cos(o.yaw) - q.c) > 1e-9) say(`parked ${i} at ${o.p.x}, ${o.p.y}, ${o.p.z}, now ${q.p.x}, ${q.p.y}, ${q.p.z}`); });
    add(`${tier}: the same cars, where they were`, !bad.length && R.on.length > 3, bad.join('; ') || `${R.on.length} on the old roads, ${R.pool?.n || 0} for the new, ${P.length} parked`); V.dispose();
  }
  return out;
}

// The traffic and you (#625), at New York with the real lanes (vehicles.js contacts, walker.js knock):
//   shove     your buggy driven into the back of a waiting traffic car: the car is shoved off its lane as if it weighed
//             a tenth of the buggy (it moves off faster than the buggy was going; the buggy keeps most of its speed and
//             takes no damage); the car slides and spins to a stop on the street, never inside a building; once
//             stopped out of sight it's among the traffic's cars to come in again
//   brake     a car coming down its lane towards the walker standing in the road stops short of him
//   parked    a car parked at the islands driven into: shoved, it comes to rest, none of them lost
//   taken     one of each kind of car that can be got into (kern/roadcar.h): it stands as high as it stood parked, sets off, takes a bend on its wheels, and stops
//   rolling   a car on its way stops for someone in the road, waits while they are at its door, and is theirs; left standing on the road it is one of the traffic's again, which the next one stops behind
//   lots      New York's car parks (kern/lots.h) fill round you: their cars stand on the ground, clear of buildings, the airport and each other; the same ones each time you come back, but for the one you took; none stay behind you
//   knocked   the walker steps out right in front of a car too close to stop: he's knocked over (the car's speed in
//             him), tumbles, lies a moment and gets back up on his feet, on the ground and out of any building; the car
//             stops for him while he's down
import * as THREE from 'three';
import { Stage } from '../../src/place.js';

export const nodeSuite = { files: ['src/vehicles.js', 'src/trafficK.js', 'kern/traffic.h', 'kern/cars.h', 'kern/lots.h', 'kern/standing.h', 'kern/movers.h', 'assets/traffic/stands.bin.gz', 'assets/real/nyc/lots.bin.gz', 'src/walker.js', 'kern/afoot.h', 'tools/test/traffichits.js'], headless: true };
export function cases() { return [{ id: 'nyc shove a car', kind: 'shove', world: 'nyc', cost: 5 }, { id: 'nyc cars and the walker', kind: 'walker', world: 'nyc', cost: 6 }, { id: 'islands shove a parked car', kind: 'parked', world: 'islands', cost: 3 }, { id: 'islands every kind of parked car driven', kind: 'taken', world: 'islands', cost: 4 }, { id: 'islands planes and boats that stand there taken', kind: 'stands', world: 'islands', cost: 3 }, { id: 'nyc a moving car taken', kind: 'rolling', world: 'nyc', cost: 5 }, { id: 'nyc car parks', kind: 'lots', world: 'nyc', cost: 5 }]; }

const DT = 1 / 60;
// a lane near Times Square to test on: long and straight for `need` m, on open street (no building within 2.5 m of it),
// with the ground under it where the lane is. { L, s0 } (the straight run from s0)
const WAY0 = 1 << 20; /* (the squares' lanes: kern/traffic.h) */
function testLane(W, V, env, need) {
  const [x0, z0] = W.crowd.ts, out = [...new Set(V.K.driven().filter((q) => Math.hypot(q.x - x0, q.z - z0) < 500).map((q) => V.K.list[q.i].path))].sort((a, b) => a - b);
  const at = new THREE.Vector3(), d = new THREE.Vector3(), d0 = new THREE.Vector3(), was = new THREE.Vector3();
  for (const L of out) {
    const s0 = 5; let ok = true; V.pathPoint(L, s0, at, d0);
    for (let s = s0; s <= s0 + need && ok; s += 2) {
      was.copy(at); V.pathPoint(L, s, at, d); if (s > s0 && was.distanceTo(at) < 1.9) ok = false; /* (past its end) */
      if (d.x * d0.x + d.z * d0.z < 0.995) ok = false; // (within ~6 degrees of straight)
      else if (env.walls(at.x, at.z, 2.5, []).length) ok = false;
      else if (Math.abs(W.groundAt(at.x, at.z, at.y + 2).h - at.y) > 0.4) ok = false;
    }
    if (ok) return { L, s0 };
  }
  return null;
}
// whoever drives there put on another lane
function off(V, L) { const all = [...new Set(V.cars.map((o) => o.path))].filter((p) => p >= WAY0 && p !== L); for (const o of V.carsOn(L)) if (!all.some((p) => V.place(o, p, 2))) throw new Error('nowhere to put a car'); }
// a car of V's put down on lane L at s, waiting (want 0) or driving at v; the other cars kept off that lane
function carOn(V, L, s, v) {
  off(V, L); const c = V.cars.find((o) => o.path >= WAY0 && o.type === 'sedan') || V.cars.find((o) => o.path >= WAY0);
  if (!V.place(c, L, s)) return null;
  c.v = v; c.want = v ? 1 : 0; return c; /* (want: of the street's speed) */
}
const inWall = (env, x, z, y) => env.walls(x, z, 0.01, []).some((B) => { const dx = x - B.x, dz = z - B.z, u = dx * B.ux + dz * B.uz, v = -dx * B.uz + dz * B.ux; return Math.abs(u) < B.hl - 0.05 && Math.abs(v) < B.hw - 0.05 && y > B.y0 - 2.5 && y < B.y1; });

// a parked car is as solid, and as light, as one on the road; it comes to rest and is still one of them (#875)
async function parked(add, ctx) {
  const { worldAt } = await import('./node/world.mjs'), { world: W, env } = await worldAt('islands'), { Vehicles } = await import('../../src/vehicles.js'), { Aircraft, REALISM } = await import('../../src/aircraft.js'); W.reset();
  const V = new Vehicles(new Stage(), W); V.disposed = true; const many = V.K.nParked, all = V.parked, frame = (x, opts) => { W.t += DT; V.update(DT, x); return V.contacts(DT, opts); };
  let at = null; for (const q of all) { const fx = -q.s, fz = -q.c, from = new THREE.Vector3(q.p.x - fx * 9, q.p.y + 0.05, q.p.z - fz * 9); if (Math.abs(W.groundAt(from.x, from.z, from.y + 2).h - q.p.y) < 0.2 && !env.walls(from.x, from.z, 3, []).length && !all.some((o) => o !== q && Math.hypot(o.p.x - from.x, o.p.z - from.z) < 5)) { at = { q, fx, fz, from }; break; } }
  add('parked: one with room behind it', !!at, `of ${many}`); if (!at) return;
  const { q, fx, fz, from } = at, b = new Aircraft(JSON.parse(JSON.stringify(ctx.presets.find((p) => p.name === 'Dune Buggy'))), REALISM.pilot), off = from.clone().add(new THREE.Vector3(80, 5, 80)); b.spawn(env, from, Math.atan2(-fx, -fz)); b.v.set(fx, 0, fz).multiplyScalar(12);
  const where = () => JSON.stringify(V.parked.map((o) => [o.p.x, o.p.z]).filter(([x, z]) => Math.hypot(x - q.p.x, z - q.p.z) < 40)), was = where(); let hit = 0; for (let k = 0; k < 180; k++) { b.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 1 }); b.step(DT, env); hit = Math.max(hit, frame(b.x, { ac: b, env }).bump); }
  const then = where(); for (let k = 0; k < 600; k++) frame(off, { ac: b, env }); const rest = where(); for (let k = 0; k < 60; k++) frame(off, { ac: b, env });
  add('parked: driven into, it is shoved off its place', hit > 0 && then !== was, `bump ${hit.toFixed(2)}`); add('parked: it comes to rest, none lost', where() === rest && V.K.nParked === many, `${V.K.nParked} of ${many}`); add('parked: the buggy takes no damage', b.parts.reduce((t, p) => t + p.dmg, 0) === 0);
}

async function taken(add) {
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt('islands'), { Vehicles } = await import('../../src/vehicles.js'), { Aircraft, REALISM } = await import('../../src/aircraft.js'), { ROAD_CARS } = await import('../../src/vehicleParts.js'), { STREET, carDesign } = await import('../../src/roadCar.js'), { flat, steps } = await import('./node/scenes.mjs'); W.reset();
  const V = new Vehicles(new Stage(), W); V.disposed = true; const { E, S } = V.K, on = (o) => ({ controls: () => o }), seen = new Set(), quick = {}; add('taken: a design for each car cut from the traffic', Object.keys(ROAD_CARS).join() === STREET.join(), STREET.join());
  const nameOf = (type) => { const b = new Uint8Array(E.memory.buffer), a = E.rcNames(type) >>> 0; let t = ''; for (let k = a; b[k]; k++) t += String.fromCharCode(b[k]); return t; }, HEAVY = ['garbage', 'firetruck', 'citybus', 'schoolbus', 'tanker', 'ambulance', 'towtruck', 'utility', 'tug'];
  for (let type = 0; type < 32; type++) { const p = E.rcOne(type) >>> 0; if (!p) continue; const v = Float64Array.from(new Float64Array(E.memory.buffer, p, 7 + 45)), car = nameOf(type), n = v[6], big = HEAVY.includes(car); seen.add(car);
    const env = flat(), ac = new Aircraft(carDesign(car, v[5], Array.from({ length: n }, (_, k) => [...v.subarray(7 + k * 5, 12 + k * 5)])), REALISM.pilot), go = () => Math.hypot(ac.v.x, ac.v.z); ac.spawn(env, new THREE.Vector3(), 0); steps(ac, env, 3); const high = ac.x.y - ac.com.y, still = go();
    ac.engineRunning = true; steps(ac, env, 5, on({ throttle: 1 })); const at5 = quick[car] = +go().toFixed(1), f0 = Math.atan2(ac.v.x, ac.v.z); let low = 1; steps(ac, env, 2, { ...on({ throttle: 0.4, yaw: 1 }), each: () => { low = Math.min(low, ac.up.y); } }); const turned = Math.abs(Math.atan2(Math.sin(Math.atan2(ac.v.x, ac.v.z) - f0), Math.cos(Math.atan2(ac.v.x, ac.v.z) - f0))); let t = 0; for (; t < 15 && go() > 0.5; t += 0.1) steps(ac, env, 0.1, on({ rev: 1 }));
    add(`taken: a ${car} stands, drives, turns and stops`, Math.abs(high - 0.45) < 0.03 && still < 0.1 && at5 > (big ? 7 : 12) && low > 0.9 && turned > (big ? 0.1 : 0.2) && t < 8 && ac.alive().length === n, `middle ${high.toFixed(3)} m up, ${at5.toFixed(1)} m/s after 5 s, turned ${(turned * 57.3).toFixed(0)} degrees leaning ${(Math.acos(low) * 57.3).toFixed(0)}, stopped in ${t.toFixed(1)} s, ${ac.alive().length} parts, ${ac.mass.toFixed(0)} kg`); ac.end?.(); }
  add('taken: the racing car is the quickest away, then the supercars, then the sports car', Math.max(...Object.values(quick)) === quick.formula && ['veyron', 'aventador', 'koenig'].every((c) => quick[c] > quick.sport), JSON.stringify(quick)); { const { PARTS } = await import('../../src/parts.js'), { isMotor } = await import('../../src/motorSound.js'), bad = Object.values(PARTS).filter((p) => p.engine?.type === 'drive' && !isMotor(p.engine.sound)).map((p) => `${p.id}: ${p.engine.sound}`); add('taken: nothing that drives sounds like a plane', !bad.length, bad.join()); } add('taken: every one of them has a design', STREET.every((q) => seen.has(q)) && seen.size === STREET.length, [...seen].join());
}

async function lots(add) {
  const { worldAt, settle } = await import('./node/world.mjs'), { world: W, env } = await worldAt('nyc'), { Vehicles } = await import('../../src/vehicles.js'); W.reset();
  const V = new Vehicles(new Stage(), W); V.disposed = true; const K = V.K, go = (x, z) => { settle(W, x, z); for (let k = 0; k < 3; k++) { W.t += DT; V.update(DT, new THREE.Vector3(x, 12, z)); } return V.parked.filter((p) => p.lot); }, name = (p) => `${p.p.x.toFixed(2)} ${p.p.z.toFixed(2)} ${p.type}`;
  const street = V.parked.filter((p) => !p.lot).length, PLACES = [['beside a stadium', 3326, 650, 1500], ['among shops', 1084, 4278, 150]];
  for (const [what, x, z, least] of PLACES) {
    const P = go(x, z).filter((p) => Math.hypot(p.p.x - x, p.p.z - z) < 200), bad = { 'off the ground': 0, 'in a building': 0, 'in another': 0 }, cell = new Map(), k = (a, b) => a * 65536 + b;
    for (const p of P) { if (Math.abs(W.groundAt(p.p.x, p.p.z, p.p.y + 2).h - p.p.y) > 0.25) bad['off the ground']++; if (inWall(env, p.p.x, p.p.z, p.p.y + 1)) bad['in a building']++; const a = Math.floor(p.p.x / 5), b = Math.floor(p.p.z / 5); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of cell.get(k(a + i, b + j)) || []) if (Math.hypot(o.p.x - p.p.x, o.p.z - p.p.z) < 2.2) bad['in another']++; if (!cell.has(k(a, b))) cell.set(k(a, b), []); cell.get(k(a, b)).push(p); }
    add(`lots: a car park ${what} has its cars`, P.length >= least, `${P.length} within 200 m`); add(`lots: those ${what} stand where a car can`, Object.values(bad).every((n) => n <= P.length * 0.005), JSON.stringify(bad));
  }
  const [, x, z] = PLACES[0], was = go(x, z).map(name).sort(), i = V.parked.findIndex((p) => p.lot && p.type === 'sedan' && Math.hypot(p.p.x - x, p.p.z - z) < 100), one = name(V.parked[i]); add('lots: a car in one can be got into', V.K.E.rcTake(K.S, i) >>> 0, one); { const { STREET } = await import('../../src/roadCar.js'), no = [...new Set(V.parked.filter((p) => p.lot && !STREET.includes(p.type)).map((p) => p.type))]; add('lots: only kinds that can be got into', !no.length, no.join()); }
  { const RARE = ['veyron', 'aventador', 'countach', 'koenig', 'porsche', 'goblin', 'formula'], P = go(x, z), n = RARE.map((c) => P.filter((p) => p.type === c).length), all = n.reduce((s, k) => s + k, 0); add('lots: each supercar stands somewhere in a big one, and they are few', n.every((k) => k > 0) && all > P.length * 0.02 && all < P.length * 0.08, `${n.join()} of ${P.length}`); }
  const ring = go(-350, 250).filter((p) => Math.hypot(p.p.x + 350, p.p.z - 250) < 28).length; /* (inside LaGuardia's outline, on what was a car park: bays are stored there) */ add('lots: none on the airport', ring === 0, `${ring}`); const far = go(-9000, 9000).filter((p) => Math.hypot(p.p.x - x, p.p.z - z) < 1500).length; add('lots: none stay behind', far === 0, `${far}`);
  const now = go(x, z).map(name).sort(); add('lots: back again, the same cars but the one taken', now.length === was.length - 1 && !now.includes(one) && now.every((n) => was.includes(n)), `${was.length}, then ${now.length}`); add('lots: the cars at the kerbs are left as they were', V.parked.filter((p) => !p.lot).length === street, `${street}`);
}

export async function runCase(c, ctx) {
  const out = [], add = (name, ok, why = '') => out.push({ name, ok: !!ok, why: String(why) });
  if (c.kind === 'parked') { await parked(add, ctx); return out; } if (c.kind === 'taken') { await taken(add); return out; } if (c.kind === 'stands') { await stands(add); return out; } if (c.kind === 'lots') { await lots(add); return out; }
  const { worldAt, settle } = await import('./node/world.mjs'), { world: W, env } = await worldAt('nyc'), { Vehicles } = await import('../../src/vehicles.js'), [x0, z0] = W.crowd.ts;
  W.reset(); settle(W, x0, z0);
  const V = new Vehicles(new Stage(), W); V.disposed = true; for (let k = 0; k < 100; k++) { W.t += 0.1; V.update(0.1, new THREE.Vector3(x0, 20, z0)); } // (the stand-in sizes: the real models never arrive in Node; the cars come in as it goes)
  const lane = testLane(W, V, env, c.kind === 'shove' ? 40 : 45);
  add('a straight lane on open street near Times Square', !!lane, lane ? 'found' : 'none');
  if (!lane) return out;
  const { L, s0 } = lane, p = new THREE.Vector3(), d = new THREE.Vector3(), cam = new THREE.Vector3();
  const frame = (pos, opts) => { W.t += DT; V.update(DT, cam.copy(pos)); return V.contacts(DT, opts); };
  V.pathPoint(L, s0 + 20, p, d); for (let k = 0; k < 100; k++) { W.t += 0.1; V.update(0.1, cam.set(p.x, p.y + 1, p.z)); } // (the camera there: a jump lets go of every car and fills the streets anew)

  if (c.kind === 'rolling') {
    const { Aircraft, REALISM } = await import('../../src/aircraft.js'), { STREET, carDesign } = await import('../../src/roadCar.js'), { lent } = await import('../../src/flightK.js'), { E, S } = V.K, ROLLING = 1 << 20, away = new THREE.Vector3();
    const car = carOn(V, L, s0 + 6, 8); add('rolling: a car on its way', !!car); if (!car) return out; 
    V.pathPoint(L, s0 + 30, p, d); const you = away.clone().copy(p), ob = { x: you.x, y: you.y, z: you.z }; let got = -1, moved = 0, t = 0;
    const hold = (x, z) => { new Float64Array(E.memory.buffer, E.rcLeft(S) >>> 0, 4).set([x, ob.y, z, 0.5]); }; // (someone standing there: as the vehicle you left does)
    for (; t < 12 && got < 0; t += DT) { hold(ob.x, ob.z); frame(you, {}); got = E.rcRolling(S, ob.x - d.x * 1.2, ob.y, ob.z - d.z * 1.2, -d.x, -d.z, DT); }
    add('rolling: it stops for whoever is in the road, and can be got into', got === ROLLING + car.i, `${got - ROLLING} for ${car.i}, after ${t.toFixed(1)} s`); if (got < 0) return out;
    hold(0, 0); new Float64Array(E.memory.buffer, E.rcLeft(S) >>> 0, 4)[3] = 0; const was = car.s; let still = got; for (let k = 0; k < 300; k++) { frame(you, {}); still = E.rcRolling(S, ob.x - d.x * 1.2, ob.y, ob.z - d.z * 1.2, -d.x, -d.z, DT); } moved = car.s - was; add('rolling: it waits while someone is at its door', still === got && moved < 1.5, `${moved.toFixed(2)} m in 5 s`);
    const n0 = V.K.driven().length, parked = V.K.nParked, q = E.rcTake(S, got) >>> 0, v = Float64Array.from(new Float64Array(E.memory.buffer, q, 7 + 45)); V.pathPoint(L, was, p, d); add('rolling: taken where it stood, and no longer among the traffic', q && Math.hypot(v[1] - p.x, v[3] - p.z) < 3 && V.K.driven().length === n0 - 1 && !V.K.driven().some((o) => o.i === car.i), `${Math.hypot(v[1] - p.x, v[3] - p.z).toFixed(1)} m off its place, ${n0} then ${V.K.driven().length}`);
    const b = new Uint8Array(E.memory.buffer), a = E.rcNames(v[0]) >>> 0; let name = ''; for (let k = a; b[k]; k++) name += String.fromCharCode(b[k]); const ac = new Aircraft(carDesign(name, v[5], Array.from({ length: v[6] }, (_, k) => [...v.subarray(7 + k * 5, 12 + k * 5)])), REALISM.pilot); ac.spawn(env, new THREE.Vector3(v[1], v[2], v[3]), v[4], { on: v[2] }); for (let k = 0; k < 120; k++) { ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 1 }); ac.step(DT, env); }
    add('rolling: it is a vehicle there, whole and on its wheels', !ac.dead && ac.onGround && Math.hypot(ac.x.x - v[1], ac.x.z - v[3]) < 1.5 && ac.alive().length === v[6], `${name}, ${ac.alive().length} parts`);
    const put = lent(ac, V.K, (dd, nn) => E.rcPut(S, v[0], v[5], dd, nn)); const at = V.K.list ? V.loose.find((o) => Math.hypot(o.px - ac.x.x, o.pz - ac.x.z) < 1.5) : null; add('rolling: left on the road it is one of the traffic again, stopped there', put === 1 && !!at && V.K.nParked === parked, `${V.loose.length} loose, ${V.K.nParked} parked for ${parked}`);
    const next = carOn(V, L, s0 + 0.5, 6); if (next) { const s1 = next.s; for (let k = 0; k < 60 * 6; k++) frame(you, {}); const gap = at ? Math.hypot(next.px - at.px, next.pz - at.pz) : 0; add('rolling: and the next one stops behind it', next.s > s1 && gap > 3.5 && !next.loose && next.v < 0.5, `${gap.toFixed(1)} m between their middles, ${next.v.toFixed(1)} m/s`); }
    return out;
  }

  if (c.kind === 'shove') {
    const { Aircraft, REALISM } = await import('../../src/aircraft.js');
    const car = carOn(V, L, s0 + 30, 0); add('a car waiting on the lane', !!car); if (!car) return out;
    V.pathPoint(L, s0 + 12, p, d); // (the buggy 18 m behind it, coming up the lane)
    const ac = new Aircraft(JSON.parse(JSON.stringify(ctx.presets.find((q) => q.name === 'Dune Buggy'))), REALISM.pilot);
    ac.spawn(env, p.clone().setY(p.y + 0.05), Math.atan2(-d.x, -d.z)); ac.v.set(d.x, 0, d.z).multiplyScalar(14);
    let t = 0, before = 0, after = null, carTop = 0, hitT = null;
    for (; t < 4; t += DT) {
      ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: hitT == null ? 0.6 : 0, rev: 0, hand: 0 }); ac.step(DT, env);
      const sp = ac.v.length(); if (hitT == null) before = sp;
      const r = frame(ac.x, { ac, env });
      if (r.bump > 0 && hitT == null) hitT = t;
      if (hitT != null && after == null && t - hitT > 0.1) after = sp;
      if (car.loose) carTop = Math.max(carTop, Math.hypot(car.loose.vx, car.loose.vz));
    }
    const dmg = ac.parts.reduce((s, q) => s + q.dmg, 0);
    add('shove: the buggy knocks the car off its lane', !!car.loose && hitT != null, `hit at ${hitT?.toFixed(2)} s, loose ${!!car.loose}`);
    add('shove: the car is shoved off faster than the buggy came (a tenth of its weight)', carTop > before, `car up to ${carTop.toFixed(1)} m/s, buggy at ${before.toFixed(1)}`);
    add('shove: the buggy keeps most of its speed', after != null && after > before * 0.8, `${before.toFixed(1)} -> ${after?.toFixed(1)} m/s`);
    add('shove: the buggy takes no damage', dmg === 0, `${dmg.toFixed(1)} damage`);
    // the car slides to a stop on the street, never into a building
    let walled = 0, stopT = null;
    for (let k = 0; k < 60 * 12 && car.loose; k++) {
      frame(ac.x, { ac, env }); t += DT;
      if (car.loose && inWall(env, car.px, car.pz, car.py + 0.8)) walled++;
      if (stopT == null && car.loose && Math.hypot(car.loose.vx, car.loose.vz) < 0.1 && Math.abs(car.loose.w) < 0.05) stopT = t - hitT;
    }
    add('shove: the car slides and spins to a stop', stopT != null && stopT < 10, `stopped ${stopT?.toFixed(1)} s after the hit, ${Math.hypot(car.px - ac.x.x, car.pz - ac.x.z).toFixed(1)} m from the buggy`);
    add('shove: the car is never inside a building', !walled, `${walled} frames inside one`);
    // out of sight (the camera 300 m off) and stopped: back on a lane
    const far = new THREE.Vector3(car.px + 300, car.py, car.pz); let back = false;
    for (let k = 0; k < 60 * 8 && !back; k++) { frame(far, {}); back = !car.loose; }
    add('shove: once out of sight it is among the cars to come in again', back && !V.loose.includes(car) && !V.K.driven().some((o) => o.i === car.i), `${back ? 'let go' : 'still loose'}`);
    return out;
  }

  if (c.kind === 'walker') {
    const { Walker } = await import('../../src/walker.js');
    const w = new Walker(); w.vehicle = null;
    // brake: a car 34 m back up the lane at 9 m/s, the walker standing in the road
    V.pathPoint(L, s0 + 40, p, d); w.place(env, p.x, p.z, 0, p.y + 1);
    let car = carOn(V, L, s0 + 2, 9); add('a car driving on the lane', !!car); if (!car) return out;
    let closest = Infinity, stopped = false;
    for (let k = 0; k < 60 * 8; k++) {
      w.step(DT, { mx: 0, mz: 0 }, env, W); frame(w.x, { walker: w, env });
      if (!car.loose && car.path === L) closest = Math.min(closest, (s0 + 40) - car.s - V.model(car.type).L / 2);
      if (car.v < 0.05) stopped = true;
    }
    add('brake: a car stops short of the walker in the road', stopped && !w.down && closest > 1, `stopped ${stopped}, bumper ${closest.toFixed(1)} m from him at the closest, knocked ${!!w.down}`);
    // knocked: the walker right in front of a car at 9 m/s (1.2 m from its bumper: too close to stop)
    off(V, L);
    car = carOn(V, L, s0 + 6, 9); V.pathPoint(L, s0 + 6 + V.model(car.type).L / 2 + 1.2 + 0.3, p, d); w.place(env, p.x, p.z, 0, p.y + 1);
    let knockT = null, up = null, carStill = false, t = 0;
    for (; t < 16; t += DT) {
      w.step(DT, { mx: 0, mz: 0 }, env, W); const r = frame(w.x, { walker: w, env });
      if (r.knocked && knockT == null) knockT = t;
      if (w.down && car.v < 0.1) carStill = true;
      if (knockT != null && !w.down) { up = t; break; }
    }
    add('knocked: the car knocks the walker over', knockT != null && knockT < 1, `at ${knockT?.toFixed(2)} s`);
    add('knocked: he gets back up', up != null && up - knockT < 12, `up ${up != null ? (up - knockT).toFixed(1) + ' s after' : 'never'}`);
    const g = W.groundAt(w.x.x, w.x.z, w.x.y + 1).h;
    add('knocked: on his feet on the ground, out of any building', Math.abs(w.x.y - g) < 0.05 && !inWall(env, w.x.x, w.x.z, w.x.y + 1), `feet ${(w.x.y - g).toFixed(3)} m over the ground`);
    add('knocked: the car stops for him while he\'s down', carStill, `car at ${car.v.toFixed(1)} m/s`);
    // and walks on: the walker's own step again
    const x0 = w.x.clone(); for (let k = 0; k < 60; k++) { w.step(DT, { mx: 0, mz: -1 }, env, W); frame(w.x, { walker: w, env }); }
    add('knocked: he walks on afterwards', w.x.distanceTo(x0) > 0.8, `${w.x.distanceTo(x0).toFixed(2)} m in 1 s`);
    return out;
  }
  return out;
}

// the planes on the apron, the boats in the marina and the helicopter while it is down (kern/standing.h about; #875): each can be got into from beside it, is a whole stock vehicle that stands or floats where it stood, is gone
// from there meanwhile and there again when it is given back
async function stands(add) {
  const { worldAt } = await import('./node/world.mjs'), { world: W, env } = await worldAt('islands'), { Traffic } = await import('../../src/traffic.js'), { Aircraft, REALISM } = await import('../../src/aircraft.js'), { makePresets } = await import('../../src/design.js'), { stored } = await import('../traffic/stands.mjs'), { noWorld } = await import('../../src/worldK.js'), { putIn } = await import('../../src/kernMod.js');
  { const { E } = noWorld(), f = stored(); E.areset(); E.standsNew(putIn(E, f, E.aalloc), f.length); } W.reset(); const T = new Traffic(new Stage(), W), { E, S } = T.vehicles.K, f8 = (p, n) => (p ? Float64Array.from(new Float64Array(E.memory.buffer, p >>> 0, n)) : null), all = makePresets(), n = (() => { let k = 0; while (E.stSay(S, k)) k++; return k; })();
  const L = Array.from({ length: n }, (_, k) => { const [what, stock, gone, x, y, z, yaw] = f8(E.stSay(S, k), 7); return { k, what, stock, gone, x, y, z, yaw, name: all[stock]?.name }; }), planes = L.filter((q) => q.what === 0), boats = L.filter((q) => q.what === 1), heli = L.find((q) => q.what === 2);
  add('stands: six planes, every boat of the marina, the helicopter', planes.length === 6 && boats.length === W.marina.boats.length && !!heli, `${planes.length} planes, ${boats.length} of ${W.marina.boats.length} boats: ${[...new Set(L.map((q) => q.name))].join(', ')}`);
  const ANY = ['Tempest', 'Kestrel', 'Albatross', 'Kite', 'Speedboat', 'Jet Ski', 'Pontoon', 'Fireboat', 'Dragonfly'], off = L.filter((q) => !ANY.some((a) => q.name?.includes(a))); add('stands: each is a stock vehicle of the kind that is drawn there', !off.length, off.map((q) => `${q.stock} ${q.name}`).join(', ') || 'all');
  const kinds = [...new Map([...planes, ...boats].map((q) => [q.stock, q])).values()], bad = [];
  for (const q of kinds) {
    const from = []; for (let a = 0; a < 16; a++) for (let r = 0.5; r < 30; r += 0.5) { const dx = Math.sin(a * Math.PI / 8), dz = Math.cos(a * Math.PI / 8); if (E.stNear(S, q.x + dx * r, q.y + 0.5, q.z + dz * r, -dx, -dz, 0) === STANDING_ + q.k) from.push([a, r]); }
    const round = new Set(from.map(([a]) => a)).size, far = Math.max(...from.map(([, r]) => r)); if (round < 16) bad.push(`${q.name}: offered from ${round} of 16 sides`);
    const at = f8(E.stTake(S, STANDING_ + q.k), 6); if (!at || at[0] !== q.stock) { bad.push(`${q.name}: not to be taken`); continue; } if (E.stTake(S, STANDING_ + q.k) || !f8(E.stSay(S, q.k), 3)[2] || E.stNear(S, q.x, q.y + 0.5, q.z, 1, 0, 0) === STANDING_ + q.k) bad.push(`${q.name}: still there once it is taken`);
    const ac = new Aircraft(all[q.stock], REALISM.pilot); ac.spawn(env, new THREE.Vector3(q.x, q.y, q.z), q.yaw, { on: q.y }); const x0 = ac.x.clone(); let hard = 0; for (let k = 0; k < 240; k++) { ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 1 }); ac.step(DT, env); hard = Math.max(hard, ac.v.length()); }
    const moved = ac.x.distanceTo(x0), whole = ac.alive().length === all[q.stock].parts.length, rests = q.what ? !ac.drowned : ac.onGround; if (ac.dead || !whole || !rests || moved > 1.5) bad.push(`${q.name}: ${ac.dead ? 'dead, ' : ''}${ac.alive().length} of ${all[q.stock].parts.length} parts, ${moved.toFixed(1)} m moved, ${rests ? 'rests' : 'does not rest'}`);
    ac.end?.(); E.stBack(S, STANDING_ + q.k); if (f8(E.stSay(S, q.k), 3)[2] || E.stNear(S, q.x, q.y + 0.5, q.z, 1, 0, 0) !== STANDING_ + q.k) bad.push(`${q.name}: not there again`);
  }
  add('stands: each kind can be got into from every side, stands or floats there whole, is gone meanwhile and back after', kinds.length >= 7 && !bad.length, bad.join('; ') || `${kinds.length} kinds`);
  { const b = boats[0]; add('stands: someone in the water can climb into a boat, not into a plane', E.stNear(S, b.x, b.y, b.z, 1, 0, 1) >= 0 && E.stNear(S, planes[0].x, planes[0].y, planes[0].z, 1, 0, 1) === -1); }
  // what the layer reads: a bit each, all 0 when a flight begins
  { const A = W.air.p; E.stTake(S, STANDING_ + planes[2].k); E.stTake(S, STANDING_ + boats[1].k); const T2 = new Traffic(new Stage(), W), again = Array.from({ length: n }, (_, k) => f8(E.stSay(T2.vehicles.K.S, k), 3)).filter((q) => q[0] < 2 && q[2]); add('stands: a new flight has all of them there again', !again.length && !!A, `${again.length} gone`); T2.dispose(); }
  // the helicopter: only while it is down, where it is, and it waits
  { const M = T.movers, cam = new THREE.Vector3(); let down = 0, up = 0, at = null; for (let k = 0; k < 60 * 130; k++) { M.step(DT, cam); const q = f8(E.stSay(S, heli.k), 7); if (q[2]) up++; else { down++; at = q; if (Math.abs(q[4] - (M.at[0].y - 2)) > 0.1) bad.push('elsewhere'); if (down > 30) break; } }
    if (at) { const got = E.stNear(S, at[3] + 2.5, at[4], at[5], -1, 0, 0) === STANDING_ + heli.k, t = f8(E.stTake(S, STANDING_ + heli.k), 6); M.step(DT, cam); const gone = M.at[0].y < -1000; E.stBack(S, STANDING_ + heli.k); for (let k = 0; k < 5; k++) M.step(DT, cam); add('stands: the helicopter can be got into while it is down, is gone then, and flies on when it is given back', got && all[t[0]].name.includes('Dragonfly') && gone && M.at[0].y > -100, `${got} ${gone} ${M.at[0].y.toFixed(1)}`); }
    else add('stands: the helicopter comes down', false, `${up} frames up, ${down} down`); }
  T.dispose();
}
const STANDING_ = 1 << 21; // (kern/traffic.h)

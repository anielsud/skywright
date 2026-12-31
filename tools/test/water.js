// Node suite: what isn't a boat, in the water (#871; kern/flight.h swim): it floats by its parts, fills and sinks, and its engines run until all of it is under.
//   NAME        set down on deep water: how long before it is under, whether it stays up, every part still on
//   hurt        a plane with a wing off, or badly dented, fills and goes down
//   a ford      a metre of water, driven through on the bottom
//   skimming    fast enough and on the gas, wheels ride on the water; off the gas, or slow, it goes in
//   dropped     straight down at 45 m/s it breaks; at 4 m/s it doesn't
//   a quay      come up against from the water, it isn't thrown up onto it
//   out of it   from a car afloat into the water, swim to a boat and be near enough to get in; not to a sunk one
import * as THREE from 'three';
import { make, steps, sea } from './node/scenes.mjs';
export const nodeSuite = { files: ['kern/flight.h', 'kern/made.h', 'kern/sky.h', 'kern/people.h', 'kern/afoot.h', 'src/bench.js', 'src/parts.js', 'src/vehicleParts.js', 'tools/test/node/scenes.mjs'], headless: true };
const V = (x, y, z) => new THREE.Vector3(x, y, z), DT = 1 / 60;
// [under water between these many seconds (none: it stays up for a minute)]
const DOWN = { 'Dune Buggy': [6, 25], 'Sport Bike': [0, 3], 'Dirt Bike': [0, 3], Rocket: null, Tempest: null, Chomper: null, Kestrel: null, Jumbo: null, Albatross: null, Dragonfly: null, Speedboat: null };
export const cases = () => [...Object.keys(DOWN).map((name) => ({ id: name, name, cost: 1 })), ...['hurt', 'a ford', 'skimming', 'dropped', 'a quay', 'out of it'].map((id) => ({ id, cost: 1 }))];
const whole = (ac) => ac.parts.every((p) => p.alive);
export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) });
  if (c.name) {
    const want = DOWN[c.name], ac = make(c.name); ac.spawn(sea(), V(0, 0, 0), 0); let at = null, ran = false, after = false; const flies = !ac.isCar;
    steps(ac, sea(), want ? want[1] + 15 : 60, { controls: () => ({ throttle: flies ? 0 : 0.6 }), each: (t) => { if (ac.drowned && at === null) at = t; const on = Math.abs(ac.driveF) > 200; if (at === null) ran ||= on; else if (t > at + 0.1) after ||= on; } });
    if (want) { ok('floats a while, then goes under and down', at !== null && at >= want[0] && at <= want[1] && ac.x.y < -5, `under after ${at?.toFixed(1)} s, now ${ac.x.y.toFixed(1)} m`); if (ac.isCar) ok('its motor runs until it is all under, not after', ran && !after, `before ${ran}, after ${after}`); }
    else ok('stays up', at === null && ac.x.y > -1 && (ac.up.y > 0.9 || c.name === 'Tempest'), `under after ${at}, ${ac.x.y.toFixed(1)} m, up ${ac.up.y.toFixed(2)}`);
    ok('nothing breaks off', whole(ac) && !ac.dead); ok('still in the end', ac.w.length() < 1, ac.w.length()); ac.end(); return out;
  }
  if (c.id === 'hurt') { for (const [how, hurt] of [['a wing off', (ac) => ac.breakPart(ac.parts.find((p) => p.d.cat === 'wing').i, 'impact')], ['dented all over', (ac) => { for (const p of ac.parts) p.dmg = p.hp * 0.6; }]]) { const ac = make('Kestrel'); ac.spawn(sea(), V(0, 0, 0), 0); hurt(ac); let at = null; steps(ac, sea(), 150, { each: (t) => { if (ac.drowned) at ??= t; return at !== null; } }); ok(`${how}: goes down, not at once`, at > 10, `under after ${at?.toFixed(0)} s`); ac.end(); } return out; }
  if (c.id === 'a ford') { const env = { ...sea(), bedAt: () => -1 }, ac = make('Dune Buggy'); ac.spawn(env, V(0, 0, 0), 0); steps(ac, env, 20, { controls: () => ({ throttle: 0.7 }) }); ok('driven through', -ac.x.z > 30 && !ac.drowned && ac.up.y > 0.9, `${(-ac.x.z).toFixed()} m`); ac.end(); return out; }
  if (c.id === 'skimming') {
    const run = (name, v, gas) => { const ac = make(name); ac.spawn(sea(), V(0, 0, 0), 0); ac.x.y += 0.2; ac.v.set(0, -1, -v); steps(ac, sea(), 8, { controls: () => ({ throttle: gas }) }); const o = { far: -ac.x.z, up: ac.up.y, y: ac.x.y, whole: whole(ac) }; ac.end(); return o; }, say = (o) => `${o.far.toFixed()} m, up ${o.up.toFixed(2)}, ${o.y.toFixed(1)} m`;
    for (const name of ['Dune Buggy', 'Dirt Bike', 'Chomper']) { const on = run(name, 30, 1), off = run(name, 30, 0), slow = run(name, 8, 1); ok(`${name}: rides on it at 30 m/s with the gas held`, on.far > 180 && on.up > 0.9 && on.whole, say(on)); ok(`${name}: slows down and goes in without`, off.far < on.far - 40, say(off)); ok(`${name}: goes straight in at 8 m/s`, slow.far < 40, say(slow)); }
    return out;
  }
  if (c.id === 'dropped') { for (const [v, breaks] of [[45, true], [4, false]]) for (const name of ['Kestrel', 'Dune Buggy']) { const ac = make(name); ac.spawn(sea(), V(0, 0, 0), 0); ac.x.y += 2; ac.v.set(0, -v, 0); steps(ac, sea(), 2); ok(`${name} at ${v} m/s ${breaks ? 'breaks' : 'is whole'}`, (whole(ac) && !ac.dead) !== breaks); ac.end(); } return out; }
  if (c.id === 'a quay') {
    const e = sea(), dry = flatAt(2), env = { ...e, bedAt: () => -8, groundAt: (x, z, y) => (z < -20 ? dry : e.groundAt(x, z, y)), maxGround: () => 2 };
    for (const name of ['Chomper', 'Kestrel']) { const ac = make(name); ac.spawn(env, V(0, 0, 0), 0); let up = 0, far = 0; steps(ac, env, 25, { controls: () => ({ throttle: 0.5 }), each: () => { up = Math.max(up, ac.v.y); far = Math.min(far, ac.x.z); } }); ok(`${name} is stopped by it, not thrown up`, up < 4 && far > -26 && !ac.dead, `up at ${up.toFixed(1)} m/s, reached ${far.toFixed(1)} m`); ac.end(); }
    return out;
  }
  const { Walker, exitSpot, reach, WALK } = await import('../../src/walker.js'), ac = make('Dune Buggy'), env = sea(); ac.spawn(env, V(0, 0, 0), 0); steps(ac, env, 3); const s = exitSpot(ac, env); ok('a way out of it, into the water', s && Math.abs(s.y) < 0.2, JSON.stringify(s)); if (!s) return out;
  const w = new Walker({ outfit: 'light', seed: 1 }).place(env, s.x, s.z, s.heading, s.y + 1); w.K.go(DT, {}, env); w.look(); ok('and it swims', w.K.sky.how === 'afloat', w.K.sky.how); steps(ac, env, 25); const deep = exitSpot(ac, env); ok('out of it on the bottom: up to the top', ac.drowned && deep && Math.abs(deep.y) < 0.2, JSON.stringify(deep));
  const boat = make('Speedboat'); boat.spawn(env, V(s.x, 0, s.z - 14), 0); const x0 = w.x.clone(); w.heading = 0; w.put(); let t = 0; for (; t < 20 && reach(boat, w.x) > WALK.reach; t += DT) { w.K.go(DT, { sy: 1, run: true }, env); w.look(); }
  ok('swims to a boat, near enough to get in', t < 20 && t > 1, `${w.x.distanceTo(x0).toFixed(1)} m in ${t.toFixed(1)} s`); ac.end(); boat.end(); return out;
}
const flatAt = (h) => ({ h, n: V(0, 1, 0), type: 'runway' });

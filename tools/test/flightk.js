// Node suite: the stock vehicles fly and drive as designed (kern/flight.h, src/flightK.js, src/aircraft.js): the same few
// seconds of controls on flat ground or water, and what each does held to numbers recorded here (within a few percent).
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';

export const nodeSuite = { files: ['kern/flight.h', 'kern/fmath.h', 'kern/game.cpp', 'src/flightK.js', 'src/aircraft.js', 'kern/made.h', 'tools/test/flightk.js'], headless: true };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ground = (type) => ({ groundAt: () => ({ h: 0, n: V(0, 1, 0), type }), maxGround: () => 0, windAt: () => V(), night: false, groundHeightAtSpawn: 0, waveAmp: 0, walls: (x, z, r, o = []) => { o.length = 0; return o; } });
// what is done with each: [name, design, how long (s), the controls at t, how it starts, what it does (s it leaves the ground and
// comes down, m of ground run, height gained and distance, top and last speed in m/s, radians turned)]
const full = () => ({ throttle: 1 });
const near = (got, want) => got !== null && Math.abs(got - want) <= Math.max(0.2, 0.05 * Math.abs(want));
const RUNS = [
  // planes off the runway: stick back once fast enough
  ['Kestrel takes off', 'Kestrel', 20, (t, ac) => ({ throttle: 1, pitch: ac.airspeed > 35 ? 0.35 : 0 }), {}, { up: 15.5, run: 317, high: 50 }],
  ['Jumbo takes off', 'Jumbo', 25, (t, ac) => ({ throttle: 1, pitch: ac.airspeed > 75 ? 0.4 : 0 }), {}, { up: 15.1, run: 566, high: 396 }],
  ['Kestrel turns', 'Kestrel', 8, (t) => ({ throttle: 0.7, roll: t < 1 ? 0.5 : 0, pitch: t > 1 ? 0.25 : 0 }), { air: { air: true, alt: 900, speed: 70 } }, { turned: -2.32, end: 43.6 }],
  ['Kestrel lands', 'Kestrel', 45, (t, ac) => ({ pitch: ac.x.y < 4 ? 0.15 : 0, brake: ac.onGround ? 1 : 0 }), { air: { air: true, alt: 6, speed: 45 } }, { down: 16.9, end: 0 }],
  ['Dragonfly lifts', 'Dragonfly', 8, () => ({ throttle: 0.9 }), {}, { up: 0.8, run: 0, high: 38.8 }],
  ['Rocket climbs', 'Rocket', 8, full, { air: { pitch: Math.PI / 2 } }, { high: 902, fast: 219, far: 0 }],
  ['Dune Buggy drives', 'Dune Buggy', 10, (t) => ({ throttle: 1, roll: t > 6 ? 0.5 : 0 }), {}, { fast: 39.8, far: 224, turned: -0.55, high: 0 }],
  ['Dirt Bike drives', 'Dirt Bike', 8, () => ({ throttle: 0.6 }), {}, { fast: 30.1, far: 143 }],
  // parked on the brakes, the wind from the side: it stands where it is (still: far, m, and turned, radians, no more than this)
  ...['Kestrel', 'Dune Buggy', 'Jumbo'].map((n) => [`${n} parked in the wind`, n, 60, () => ({ brake: 1 }), { wind: [4, 0, 1] }, {}, { far: 0.02, turned: 0.002 }]),
  ['Speedboat planes', 'Speedboat', 15, full, { water: true }, { fast: 20.3, far: 260 }],
];
export const cases = () => RUNS.map(([name]) => ({ id: name, key: name, cost: 1 }));

function fly([, design, secs, ctl, opt = {}], presets) {
  const ac = new Aircraft(structuredClone(presets.find((p) => p.name === design)), REALISM.pilot), env = ground(opt.water ? 'water' : 'runway'); if (opt.wind) { const w = V(...opt.wind); env.windAt = () => w; }
  ac.engineRunning = true; ac.spawn(env, V(), 0, opt.air);
  const x0 = ac.x.clone(), h0 = V(0, 0, -1).applyQuaternion(ac.q), m = { up: null, run: null, high: 0, fast: 0, far: 0, turned: 0, down: null }; let was = Math.atan2(h0.x, h0.z), air = !!opt.air?.air;
  for (let f = 0; f < secs * 60; f++) {
    const t = f / 60, c = { pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 0, ...ctl(t, ac) }; ac.setControls(c); ac.brake = c.brake || 0; ac.step(1 / 60, env); ac.events.length = 0; if (opt.wind && f === 180) { x0.copy(ac.x); m.turned = 0; } /* (settled on its springs) */
    if (!ac.onGround && ac.x.y - x0.y > 2 && m.up === null) { m.up = t; m.run = Math.hypot(ac.x.x - x0.x, ac.x.z - x0.z); air = true; }
    if (air && ac.onGround && m.down === null) m.down = t;
    m.high = Math.max(m.high, ac.x.y - x0.y); m.fast = Math.max(m.fast, ac.v.length());
    const h = V(0, 0, -1).applyQuaternion(ac.q), a = Math.atan2(h.x, h.z); let d = a - was; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; m.turned += d; was = a;
  }
  m.far = Math.hypot(ac.x.x - x0.x, ac.x.z - x0.z); m.end = ac.v.length(); m.dead = !!ac.dead; m.lost = ac.parts.filter((p) => !p.alive).length; ac.end();
  return m;
}
export async function runCase(c, { presets }) {
  const run = RUNS.find((r) => r[0] === c.id), rnd = Math.random; let m; Math.random = () => 0.5; try { m = fly(run, presets); } finally { Math.random = rnd; }
  const off = Object.entries(run[5]).filter(([k, v]) => !near(m[k], v)).map(([k, v]) => `${k} ${m[k]?.toFixed(2)}, recorded ${v}`); for (const [k, most] of Object.entries(run[6] || {})) if (!(Math.abs(m[k]) <= most)) off.push(`${k} ${m[k]?.toFixed(4)}, more than ${most}`); if (m.dead || m.lost) off.push(`${m.dead ? 'wrecked' : ''} ${m.lost} parts off`);
  return [{ name: c.id, ok: !off.length, why: off.join('; ') }];
}

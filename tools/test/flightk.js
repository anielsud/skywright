// Node suite: the vehicles' physics in C++ (kern/flight.h, src/flightK.js) against the JavaScript it was ported from
// (tools/test/ref/aircraft.js, bike.js, boat.js): every stock vehicle, in every mode, through the same few seconds of controls over a
// made-up ground (a runway, grass, hills, a lake), and hard falls that break it up. Compared a quarter of a second at a time,
// each stretch from the JavaScript's own state, so that what a tumble makes of a last bit isn't counted: where it is, how it
// moves and turns, its wheels, engines, damage and what came off.
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { standing } from './ref/hits.js';
import { Aircraft as Ref, REALISM as REAL } from './ref/aircraft.js';
export const nodeSuite = { files: ['kern/flight.h', 'kern/fmath.h', 'kern/game.cpp', 'src/flightK.js', 'src/aircraft.js', 'kern/made.h', 'tools/test/ref/aircraft.js', 'tools/test/ref/bike.js', 'tools/test/ref/boat.js'], headless: true };
export const cases = ({ presets }) => presets.map((p) => ({ id: p.name, key: p.name, cost: 2 }));

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), hills = (x, z) => (z < -400 ? 6 * Math.sin((z + 400) / 40) * Math.sin(x / 55) : 0);
const env = (kind) => {
  const at = (x, z) => { if (kind === 'water') return { h: 0, n: V(0, 1, 0), type: 'water' }; const h = hills(x, z), n = V(h - hills(x + 0.1, z), 0.1, h - hills(x, z + 0.1)).normalize(); return { h, n, type: z < -400 ? 'grass' : 'runway' }; };
  const box = { parts: false }; return { groundAt: at, maxGround: (x, z) => at(x, z).h, windAt: (p) => V(3, 0.2 * Math.sin(p.x / 50), -2), night: false, groundHeightAtSpawn: 0, waveAmp: 0.2,
    walls: (x, z, r, o = []) => { o.length = 0; for (const [bx, bz] of [[9, -120], [-14, -260]]) o.push({ x: bx, z: bz, ux: 0.8, uz: 0.6, hl: 9, hw: 5, y0: 0, y1: 12, e: box }); return o; } };
};
const SAME = ['airspeed', 'mach', 'rho', 'alpha', 'liftRatio', 'collective', 'driveF', 'svcBrake', 'groundSpeed', 'g', 'mass', 'hArea', 'trim', 'rocketK', 'rcsFire', 'flipT', 'cornerG', 'rollG', 'wheelbase', 'radius', 'airTimeNow'], FLAGS = ['onGround', 'stalled', 'reversing', 'tailOK', 'rocketBurn', 'hasRCS', 'wrecked', 'dead', 'landWheels'];
// the JavaScript's state put into the compiled one
function copy(a, b) {
  for (const k of ['x', 'v', 'q', 'w', 'wW']) b[k].copy(a[k]); for (const k of ['trim', 'gearT', 'flipT', 'time', 'airTimeNow', 'g', 'rocketK', 'svcBrake', 'groundSpeed', 'liftRatio', 'airspeed']) b[k] = a[k] ?? 0; for (const k of FLAGS) b[k] = !!a[k];
  a.parts.forEach((p, i) => { const q = b.parts[i]; for (const k of ['dmg', 'lift', 'overT']) q[k] = p[k] || 0; q.liftS = p.liftS ?? NaN; p.gear?.wheels.forEach((w, j) => { const u = q.gear.wheels[j]; for (const k of ['comp', 'spin', 'vf', 'slip']) u[k] = w[k] || 0; u.contact = !!w.contact; }); if (p.engine) for (const k of ['spoolT', 'rpm', 'thrustNow', 'burn', 'burning', 'abOn', 'flamedOut']) q.engine[k] = p.engine[k] || 0; });
  if (a.bike) for (const k of ['lean', 'leanT', 'steer', 'pitch', 'tuck', 'wheelie', 'stoppie', 'shift']) b.bike[k] = a.bike[k] || 0; if (a.boat) for (const k of ['t', 'steer', 'wet', 'flipT']) b.boat[k] = a.boat[k];
}
export async function runCase(c, { presets }) {
  await standing(env('land').walls(0, 0, 1e9)); /* (for the C++, what env.walls gives the old) */
  const design = presets.find((p) => p.name === c.id), out = [], rnd = Math.random; let steps = 0, tJ = 0, tC = 0;
  for (const mode of ['arcade', 'pilot', 'sim']) {
    const bad = [], worst = {}, seen = { off: 0, ground: 0, air: 0, wet: 0, walls: 0 };
    for (const how of ['run', 'air', 'fall']) {
      Math.random = () => 0.5; try {
        const D = () => JSON.parse(JSON.stringify(design)), a = new Ref(D(), REAL[mode]), b = new Aircraft(D(), REALISM[mode]), E = env(a.isBoat && !a.isCar ? 'water' : 'land'), F = env(a.isBoat && !a.isCar ? 'water' : 'land'), cam = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.3, 0.4, 0));
        for (const [q, e] of [[a, E], [b, F]]) { q.viewQ = cam; q.engineRunning = true; if (how === 'run') q.spawn(e, V(0, 0, 0), 0); else if (how === 'air') q.spawn(e, V(0, 0, 0), 0.3, { air: true, alt: a.isHeli ? 60 : 900, speed: a.isCar || a.isBoat ? 20 : a.isHeli ? 10 : 90 }); else { q.spawn(e, V(0, 0, 0), 0, { air: true, alt: 14 + a.radius, speed: 25, pitch: -0.5 }); q.v.y = -16; q.w.set(0.3, 0.2, 0.5); } }
        const say = (t, k, p, q, tol) => { const d = Math.abs((p ?? 0) - (q ?? 0)); if (!(d <= tol)) { if (!(worst[k] > d)) worst[k] = d; if (bad.length < 6) bad.push(`${how} ${t.toFixed(2)} s: ${k} ${p}, now ${q}`); } };
        for (let f = 0, dt = 1 / 60; f < (how === 'fall' ? 200 : 360) && !a.dead; f++) {
          const t = f * dt, T = Math.floor(t * 1.5), ctl = { pitch: [0, 0.4, 0, -0.3, 0.9, 0][T % 6], roll: [0, 0, 0.6, -1, 0, 0.3, 0][T % 7], yaw: [0, 0, 0, 0.5, -0.4][T % 5], throttle: a.isHeli ? [0.8, 0.6, 0.4][T % 3] : [1, 1, 1, 0.7, 0, 1][T % 6], rev: T % 9 === 7 ? 1 : 0, hand: T % 11 === 6 ? 1 : 0 };
          for (const q of [a, b]) { q.setControls(ctl); q.brake = T % 8 === 5 ? 1 : 0; q.flaps = Math.floor(T / 4) % 4; if (f === 120 && q.hasRetract) q.gearDown = !q.gearDown; q.events.length = 0; }
          if (f % 15 === 0) copy(a, b);
          const t0 = performance.now(); a.step(dt, E); const t1 = performance.now(); b.step(dt, F); tJ += t1 - t0; tC += performance.now() - t1; steps++;
          const L = a.parts.filter((p) => p.alive).length, M = b.parts.filter((p) => p.alive).length; if (L !== M) { say(t, 'parts on', L, M, 0); break; } if (L < a.parts.length) seen.off = Math.max(seen.off, a.parts.length - L); seen[a.boat?.wet > 0.05 ? 'wet' : a.onGround ? 'ground' : 'air']++; seen.walls += a.events.some((e) => e.type === 'wall');
          if (a.dead || b.dead) { say(t, 'dead', +!!a.dead, +b.dead, 0); break; } /* (a wreck: the old code flew the frame's last small steps on) */
          const sp = 1 + a.v.length(), z = 1e-5 * sp; for (const k of ['x', 'v', 'w', 'com']) for (const i of ['x', 'y', 'z']) say(t, `${k}.${i}`, a[k][i], b[k][i], z); for (const i of ['x', 'y', 'z', 'w']) say(t, `q.${i}`, a.q[i], b.q[i], 1e-5);
          for (const k of SAME) if (typeof a[k] === 'number') say(t, k, a[k], b[k], 1e-4 * (1 + Math.abs(a[k]))); for (const k of FLAGS) say(t, k, a[k] ? 1 : 0, b[k] ? 1 : 0, 0);
          a.parts.forEach((p, i) => { const q = b.parts[i]; say(t, `${p.name} damage`, p.dmg, q.dmg, 1e-3 * (1 + p.dmg)); p.surfaces.forEach((s, j) => say(t, `${p.name} surface`, s.delta, q.surfaces[j].delta, 1e-4)); p.gear?.wheels.forEach((w, j) => { const u = q.gear.wheels[j]; say(t, `${p.name} comp`, w.comp, u.comp, 1e-4); say(t, `${p.name} contact`, +w.contact, +u.contact, 0); say(t, `${p.name} slip`, w.slip, u.slip, 1e-3 * sp); if (w.steer && p.alive) say(t, `${p.name} steers`, a.steerAngle(w), b.steerAngle(u), 1e-5); }); if (p.engine) for (const k of ['spoolT', 'rpm', 'thrustNow', 'burn']) say(t, `${p.name} ${k}`, p.engine[k], q.engine[k], 1e-3 * (1 + Math.abs(p.engine[k] || 0))); });
          if (a.bike) for (const k of ['lean', 'leanT', 'steer', 'pitch', 'tuck', 'wheelie', 'shift']) say(t, `bike ${k}`, a.bike[k], b.bike[k], 1e-4); if (a.boat) for (const k of ['wet', 'fn', 'steer', 'trim']) say(t, `boat ${k}`, a.boat[k], b.boat[k], 1e-4);
          if (!a.dead) { for (const k of ['maxSpeed', 'maxAlt', 'maxG', 'time', 'airTime', 'landings', 'bestLanding', 'partsLost', 'distance', 'maxMach']) say(t, `flown ${k}`, a.stats[k], b.stats[k], 2e-3 * (1 + Math.abs(a.stats[k] ?? 0))); say(t, 'skin', a.skinC, b.skinC, 1e-2); }
          { const kinds = (q) => q.events.filter((e) => !['spray', 'skid', 'dust', 'scrape'].includes(e.type)).map((e) => (e.type === 'msg' ? e.text : e.type)).join('|'); /* (those come at random) */ if (kinds(a) !== kinds(b)) { say(t, 'events', 0, 1, 0); if (bad.length < 7) bad.push(`${kinds(a)} -> ${kinds(b)}`); } }
          if (bad.length > 5) break;
        }
      } finally { Math.random = rnd; }
    }
    out.push({ name: `${c.id}, ${mode}`, ok: !bad.length, why: bad.length ? bad.join('; ') : ` (${JSON.stringify(seen)})` });
  }
  await standing(); out.push({ name: `${c.id}: ${steps} steps`, ok: true, why: ` (${(tJ / steps * 1000).toFixed(0)} us in JavaScript, ${(tC / steps * 1000).toFixed(0)} compiled, both with what is drawn of it)` });
  return out;
}

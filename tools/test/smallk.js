// Node suite: the small things of a flight.
//   the pacer (kern/pacer.h, src/pacer.js): frames start while fences finish, and stop piling up while they don't
//   what shows of a frame (kern/craft.h Glow, kern/sonic.h): flames, their cores, the strobe, the shock diamonds, all of them seen in a flight that should show them
// (Where the lamps go and the two missions: suite livingk. The missions inside the flight's frame: roundk. The signals' corners: netkern.)
import * as THREE from 'three';
import { Pacer, PACE_MODES } from '../../src/pacer.js';
import { Aircraft, HEADLESS, REALISM } from '../../src/aircraft.js';
import { Effects } from '../../src/effects.js';
import { SonicFX } from '../../src/sonic.js';
import { hungOf } from './knocks.js';
import { SOLO } from '../../src/solo.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/pacer.h', 'src/pacer.js', 'kern/craft.h', 'kern/sonic.h', 'src/vesselK.js', 'kern/vessel.h', 'src/aircraft.js', 'src/sonic.js', 'tools/test/smallk.js'] };
const CARS = ['Kestrel', 'Kestrel, a strobe in the middle', 'Viper', 'Rocket', 'Jumbo', 'Dragonfly', 'Dune Buggy'];
export const cases = () => [{ id: 'the pacer', cost: 1 }, ...CARS.map((n) => ({ id: `shown: ${n}`, car: n, world: 'islands', cost: 3 }))];

function pacer() {
  const gl = { done: 0, k: 0, SYNC_STATUS: 1, SIGNALED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, fenceSync() { return { n: this.k++ }; }, getSyncParameter(s) { return s.n < this.done ? 2 : 0; }, deleteSync() {} };
  const P = new Pacer(gl); P.mode = PACE_MODES[1]; P.start(); let now = 100;
  const run = (n, finishing) => { let started = 0; for (let i = 0; i < n; i++) { now += 1000 / 60; if (finishing) gl.done = gl.k; if (P.tick(now, now + 1, true)) { P.begin(now, now + 1, 1000 / 60); P.submit(); started++; } } return started; };
  const well = run(600, true), stalled = run(60, false), waiting = gl.k - gl.done, again = run(600, true);
  return [{ name: 'the pacer: frames start as their fences finish', ok: well > 250 && again > 250, why: `${well} and ${again} of 600 rAFs` }, { name: "the pacer: a stalled GPU isn't piled onto", ok: stalled < 15 && waiting < 8, why: `${stalled} started in 60 rAFs, ${waiting} unfinished` }];
}

export async function runCase(c, { presets }) {
  if (!c.car) return pacer();
  const { worldAt } = await import('./node/world.mjs'), { world, env } = await worldAt(c.world), was = [HEADLESS.on, Math.random]; HEADLESS.on = false; let bad = '', n = 0; const saw = { flame: 0, dim: 0, strobe: 0, diamonds: 0 };
  try {
    world.reset(); Math.random = mulberry32(5);
    const [name, mid] = c.car.split(', '), d = structuredClone(presets.find((p) => p.name === name)); if (mid) d.parts.find((p) => p.id === 'x_navlight').pos[0] = 0; // (a white one: a strobe)
    const ac = new Aircraft(structuredClone(d), REALISM.arcade), fx = new Effects({ flash: false, world }), R = world.runway;
    ac.spawn(env, new THREE.Vector3(R.x, 0, 0), 0, { air: true, alt: 1500, speed: 100 });
    ac.engineRunning = true; const sonic = new SonicFX(ac, fx), B = ac.built;
    for (let i = 0; i < 1800; i++) {
      const k = Math.floor(i / 300); ac.setControls({ throttle: [1, 0.2, 1, 0, 1, 0.6][k], pitch: 0.05 * Math.sin(i / 40), roll: 0, yaw: 0 });
      if (i % 300 === 0 && k) ac.spawn(env, new THREE.Vector3(R.x, 0, 0), 0, { air: true, alt: 1500 + k * 2000, speed: [100, 260, 420, 100, 800][k - 1] });
      if (i === 1350) { const p = ac.parts.find((q) => q.engine && !q.p.core) || ac.parts.find((q) => q.light?.type === 'nav'); if (p) { ac.breakPart(p.i, 'impact'); } }
      ac.happened([]); const dt = 1 / 60; ac.events.length = 0;
      ac.step(dt, env); // (flown and shown)
      B.solos.forEach((q) => { if (q.what === SOLO.FLAME && q.seen) saw.flame++; if (q.what === SOLO.CORE && q.clear > 0.05) saw.dim++; if (q.what === SOLO.BULB && !q.seen) saw.strobe++; });
      sonic.update(dt, { world });
      B.hung.forEach((h, k) => { const [vis, op] = hungOf(B, k); n++; if (!Number.isFinite(op)) bad ||= `frame ${i}: diamond ${op}`; if (vis) saw.diamonds++; });
      if (ac.dead) break;
    }
    sonic.dispose(); fx.dispose(); ac.end();
  } finally { [HEADLESS.on, Math.random] = was; }
  const need = { 'Kestrel, a strobe in the middle': ['strobe'], Viper: ['flame', 'dim', 'diamonds'], Rocket: ['flame', 'dim', 'diamonds'] }[c.car] || [];
  return [{ name: `${c.id}: every diamond's opacity a number`, ok: !bad, why: bad || `${n} of them` }, { name: `${c.id}: it showed what it was to`, ok: need.every((k) => saw[k] > 5), why: JSON.stringify(saw) }];
}

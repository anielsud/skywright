// Node suite: the small things of a flight that moved to compiled code, against the JavaScript they were.
//   the pacer (kern/pacer.h, src/pacer.js; ref/pacer.js): the same rAFs, fences and settings: the same frames started, the same numbers kept
//   what shows of a frame (kern/craft.h Glow, kern/sonic.h; ref/showing.js): flames, their cores, wingtip lamps, the size the shocks go by, the shock diamonds
// (Where the lamps go and the two missions: suite livingk. The missions inside the flight's frame: roundk. The signals' corners: netkern.)
import * as THREE from 'three';
import { Pacer, PACE_MODES } from '../../src/pacer.js';
import { Pacer as PacerRef } from './ref/pacer.js';
import { Aircraft, HEADLESS, REALISM } from '../../src/aircraft.js';
import { Effects } from '../../src/effects.js';
import { SonicFX } from '../../src/sonic.js';
import { hungOf, lenOf, tosses } from './knocks.js';
import { SOLO } from '../../src/solo.js';
import { shownRef, sizeRef, diamondRef } from './ref/showing.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/pacer.h', 'src/pacer.js', 'kern/craft.h', 'kern/sonic.h', 'src/vesselK.js', 'kern/vessel.h', 'src/aircraft.js', 'src/sonic.js', 'tools/test/ref/showing.js', 'tools/test/ref/pacer.js', 'tools/test/smallk.js'] };
const CARS = ['Kestrel', 'Kestrel, a strobe in the middle', 'Viper', 'Rocket', 'Jumbo', 'Dragonfly', 'Dune Buggy'];
export const cases = () => [{ id: 'the pacer', cost: 1 }, ...CARS.map((n) => ({ id: `shown: ${n}`, car: n, world: 'islands', cost: 3 }))];

function pacer() {
  let n = 0; const saw = { skipQ: 0, skipH: 0, gave: 0, undrawn: 0, reset: 0 }; let bad = '';
  for (let run = 0; run < 60; run++) {
    const R = mulberry32(run + 1), gls = [0, 1].map(() => ({ done: new Set(), k: 0, SYNC_STATUS: 1, SIGNALED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, fenceSync() { return { n: this.k++ }; }, getSyncParameter(s) { return this.done.has(s.n) ? 2 : 0; }, deleteSync() {} }));
    const A = new PacerRef(run % 5 ? gls[0] : null), B = new Pacer(run % 5 ? gls[1] : null), hz = [60, 90, 120, 50][run % 4], stall = run % 6 === 0; let now = 100 + R() * 50, lost = 0;
    A.mode = B.mode = PACE_MODES[run % 3]; A.start(); B.start(); A.flightBegin(); B.flightBegin();
    for (let i = 0; i < 1800; i++) {
      const step = (1000 / hz) * (R() < 0.08 ? 2 + Math.floor(R() * 4) : R() < 0.03 ? 0.2 : 1); now += step; const t = now + R() * 3, active = R() > 0.04;
      if (i % 211 === 210) A.mode = B.mode = PACE_MODES[(run + i) % 3];
      for (const g of gls) if (!(stall && i % 300 > 150)) while (lost < g.k && R() < 0) g.done.add(lost++);
      if (!(stall && i % 300 > 150)) { const q = R(), upto = gls[0].k - (q < 0.3 ? 3 : q < 0.6 ? 1 : 0); for (const g of gls) for (let k = 0; k < upto; k++) g.done.add(k); }
      const a = A.tick(now, t, active), b = B.tick(now, t, active); n++; if (a !== b) bad ||= `run ${run} rAF ${i}: ${b}, not ${a}`;
      if (a) { if (active) { A.begin(now, t, step); B.begin(now, t, step); if (R() < 0.1) { A.undrawn(); B.undrawn(); saw.undrawn++; } else { A.submit(); B.submit(); } if (stall && i % 300 > 150 && A.q.length > 2) saw.gave++; } else { A.reset(); B.reset(); saw.reset++; } }
      if (i % 400 === 399) { const x = JSON.stringify([A.finish(), A.flightTake()]), y = JSON.stringify([B.finish(), B.flightTake()]); if (x !== y) bad ||= `run ${run} rAF ${i}: ${y}, not ${x}`; const F = JSON.parse(x); saw.skipQ += F[0].pace_skip_q; saw.skipH += F[0].pace_skip_h; A.start(); B.start(); A.flightBegin(); B.flightBegin(); }
    }
  }
  const few = Object.entries(saw).filter(([, k]) => k < 20);
  return [{ name: 'the pacer: the same frames started and the same numbers kept', ok: !bad, why: bad || `${n} rAFs` }, { name: 'the pacer: every way of it seen', ok: !few.length, why: JSON.stringify(saw) }];
}

export async function runCase(c, { presets }) {
  if (!c.car) return pacer();
  const { worldAt } = await import('./node/world.mjs'), { world, env } = await worldAt(c.world), was = [HEADLESS.on, Math.random]; HEADLESS.on = false; let bad = '', n = 0; const saw = { flame: 0, dim: 0, strobe: 0, diamonds: 0, lost: 0 };
  try {
    world.reset(); Math.random = mulberry32(5);
    const [name, mid] = c.car.split(', '), d = structuredClone(presets.find((p) => p.name === name)); if (mid) d.parts.find((p) => p.id === 'x_navlight').pos[0] = 0; // (a white one: a strobe)
    const ac = new Aircraft(structuredClone(d), REALISM.arcade), fx = new Effects({ flash: false, world }), R = world.runway;
    ac.spawn(env, new THREE.Vector3(R.x, 0, 0), 0, { air: true, alt: 1500, speed: 100 });
    ac.engineRunning = true; const sonic = new SonicFX(ac, fx), B = ac.built, size = sizeRef(ac);
    // (the size as the shocks have it: the length on the glow's uniforms, the rest as the step was given them)
    if (Math.abs(ac.vessel.len - size[1]) > 1e-9) bad ||= `length ${ac.vessel.len}, not ${size[1]}`;
    { const E = fx.E, o = E.halloc(32) >>> 0, { seen } = await import('../../src/flightK.js'), { noWorld } = await import('../../src/worldK.js'), K = noWorld(); const got = seen(ac, K, (p, q) => { const at = K.E.halloc(32) >>> 0; K.E.sonicSize(p, q, ac.radius, at); const s = Array.from(new Float64Array(K.E.memory.buffer, at, 4)); K.E.hfree(at); return s; }); E.hfree(o); got.forEach((v, i) => { n++; if (Math.abs(v - size[i]) > 1e-9) bad ||= `size ${i}: ${v}, not ${size[i]}`; }); }
    const toss = tosses(), copy = () => B.solos.map((q) => ({ what: q.what, part: q.part, seen: q.seen, clear: q.clear, scale: new THREE.Vector3(1, lenOf(B, q), 1) }));
    for (let i = 0; i < 1800; i++) {
      const k = Math.floor(i / 300); ac.setControls({ throttle: [1, 0.2, 1, 0, 1, 0.6][k], pitch: 0.05 * Math.sin(i / 40), roll: 0, yaw: 0 });
      if (i % 300 === 0 && k) ac.spawn(env, new THREE.Vector3(R.x, 0, 0), 0, { air: true, alt: 1500 + k * 2000, speed: [100, 260, 420, 100, 800][k - 1] });
      if (i === 1350) { const p = ac.parts.find((q) => q.engine && !q.p.core) || ac.parts.find((q) => q.light?.type === 'nav'); if (p) { ac.breakPart(p.i, 'impact'); saw.lost++; } }
      const want = copy(); ac.happened([]); const dt = 1 / 60; ac.events.length = 0;
      ac.step(dt, env); // (flown and shown)
      shownRef(ac, want); // (as the old code would have, from the state after the frame)
      B.solos.forEach((q, j) => { if (q.what === SOLO.DISC) return; /* (a prop's disc: the works') */ const w = want[j]; n++; if (q.seen !== w.seen || (q.clear ?? 0) !== (w.clear ?? 0) || lenOf(B, q) !== (w.scale?.y ?? 1)) bad ||= `frame ${i}: piece ${j} (kind ${q.what} of part ${q.part}): ${q.seen} ${q.clear} ${lenOf(B, q)}, not ${w.seen} ${w.clear} ${w.scale?.y}`; if (q.what === SOLO.FLAME && q.seen) saw.flame++; if (q.what === SOLO.CORE && q.clear > 0.05) saw.dim++; if (q.what === SOLO.BULB && !q.seen) saw.strobe++; });
      sonic.update(dt, { world });
      B.hung.forEach((h, k) => { const f = B.solos[h.flame], [vis, op] = diamondRef(ac, ac.parts[h.k], f, toss()), [v1, o1] = hungOf(B, k); n++; if (v1 !== vis || Math.abs(o1 - op) > 1e-12) bad ||= `frame ${i}: diamond ${v1} ${o1}, not ${vis} ${op}`; if (vis) saw.diamonds++; });
      if (ac.dead) break;
    }
    sonic.dispose(); fx.dispose(); ac.end();
  } finally { [HEADLESS.on, Math.random] = was; }
  const need = { 'Kestrel, a strobe in the middle': ['strobe'], Viper: ['flame', 'dim', 'diamonds'], Rocket: ['flame', 'dim', 'diamonds'] }[c.car] || [];
  return [{ name: `${c.id}: flames, lamps, size and diamonds as they were`, ok: !bad, why: bad || `${n} numbers` }, { name: `${c.id}: it showed what it was to`, ok: need.every((k) => saw[k] > 5), why: JSON.stringify(saw) }];
}

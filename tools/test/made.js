// Node suite: a vehicle made of its design (kern/made.h, src/aircraft.js): the air it flies in, its flames, a design with a
// part the game no longer has, and one broken and mended.
import * as THREE from 'three';
import { Aircraft, REALISM, airDensity, speedOfSound } from '../../src/aircraft.js';
import { heap, rng } from './bench.js';

export const nodeSuite = { files: ['kern/made.h', 'kern/bench.h', 'kern/flight.h', 'kern/game.cpp', 'src/aircraft.js', 'src/flightK.js', 'src/bench.js', 'src/*arts.js', 'assets/models/parts.bin.gz', 'tools/test/bench.js'], headless: true };
export const cases = ({ presets }) => [{ id: 'mended', cost: 3 }, { id: 'a part long gone', seed: 1 }, { id: 'the air', air: true }, { id: 'flames', flames: true }];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const env = () => ({ groundAt: () => ({ h: 0, n: V(0, 1, 0), type: 'grass' }), maxGround: () => 0, windAt: () => V(), waveAmp: 0.1, groundHeightAtSpawn: 0 });
// the standard atmosphere: [height (m), density (kg/m3), speed of sound (m/s)]
const AIR = [[0, 1.225, 340.3], [5000, 0.703, 320.6], [11000, 0.361, 295.1], [20000, 0.088, 295.1], [50000, 0.000977, 329.9], [100000, 5.6e-7, 274.1]];

export function runCase(c, { presets }) {
  const out = [], add = (name, why, what = '') => out.push({ name: `${c.id}: ${name}`, ok: !why, why: why || what });
  if (c.air) { const off = (a, b) => !(Math.abs(a / b - 1) < 0.01), w = AIR.filter(([h, d, s]) => off(airDensity(h), d) || off(speedOfSound(h), s)).map(([h]) => `at ${h} m: ${airDensity(h)}, ${speedOfSound(h)}`); add('density and speed of sound, from the runway to space', w.join('; ')); return out; }
  if (c.flames) { // (an afterburner's and a rocket's: up to full in a second, flickering by 15% about it, the core a fifth brighter, and out again; none on an engine without either)
    let w = '', lit = 0; for (const d of presets) { const a = new Aircraft(structuredClone(d), REALISM.pilot), F = env(), run = (n, on) => { a.ctl.throttle = on ? 1 : 0; for (let i = 0; i < n; i++) a.mimic(1 / 30, F, on); }; a.spawn(F, V(), 0); run(240, true);
      for (const p of a.parts) { const e = p.engine; if (!e) continue; const hot = e.type === 'rocket' || e.ab > 0, near = (x, k) => x > k * 0.85 && x < k * 1.15; if (hot) lit++; if (hot ? !near(e.flame, 0.75) || !near(e.core, 0.9) || !near(e.flare, 1) : e.flame || e.core || e.flare) w ||= `${d.name}, ${p.name}: ${e.flame} ${e.core} ${e.flare}`; }
      run(60, false); for (const p of a.parts) if (p.engine && !(p.engine.flame < 0.02)) w ||= `${d.name}, ${p.name}: still ${p.engine.flame} two seconds after`; }
    add('lit, and out again', w || (lit ? '' : 'none lit'), `${lit} engines`); return out;
  }
  if (c.seed) { const R = rng(c.seed), L = Array.from({ length: 20 }, () => heap(R, 2 + Math.floor(R() * 13))); // (with a part in it the game no longer has: as if it weren't there, those after it still on their own parents)
    let w = ''; L.forEach((d, i) => { const e = structuredClone(d); for (const p of e.parts) if (p.parent >= 1) p.parent++; e.parts.splice(1, 0, { ...structuredClone(d.parts[0]), id: 'a_part_long_gone', parent: 0 }); const [a, b] = [d, e].map((q) => new Aircraft(q, REALISM.pilot)); if (a._f.length !== b._f.length || a._f.some((v, k) => !Object.is(v, b._f[k]))) w ||= `design ${i}`; });
    add('a part the game no longer has is left out', w); return out;
  }
  let w = '', broke = 0; for (const d of presets) { const a = new Aircraft(structuredClone(d), REALISM.pilot), mass = a.mass, n = a.parts.length; if (n < 2) continue; a.spawn(env(), V(), 0, { air: true, alt: 500, speed: 70 }); a.breakPart(a.parts[1].i, 'impact'); broke++;
    if (!a.damaged || !(a.stats.partsLost > 0) || !(a.mass < mass)) w ||= `${d.name}: nothing came off`; if (!a.events.some((e) => e.type === 'debris')) w ||= `${d.name}: no piece`;
    a.repair(); if (a.damaged || a.parts.some((p) => !p.alive) || Math.abs(a.mass - mass) > 1e-9 * mass) w ||= `${d.name}: not whole again (${a.mass} kg of ${mass})`; a.end(); }
  add('a part broken off leaves a piece, and mending makes it whole', w, `${broke} vehicles`); return out;
}

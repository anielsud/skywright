// Node suite: the wind tunnel's sums in C++ (kern/tunnel.h, tunnelRun.h, src/tunnelK.js) against the JavaScript they were ported from (ref/tunnel.js, over the JavaScript vehicle,
// ref/aircraft.js): every stock vehicle, at speeds, angles, controls and flaps of all kinds, in every kind of air: the forces, what is stalled, the angle it stalls at and
// how it's balanced; and set free on its sting, swinging, held and let go, a frame at a time from where the JavaScript had it.
import * as THREE from 'three';
import { WindTunnel } from '../../src/windTunnel.js';
import { REALISM } from '../../src/aircraft.js';
import { Aircraft as Was, REALISM as REAL } from './ref/aircraft.js';
import { SUMS } from './ref/tunnel.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/tunnel.h', 'kern/tunnelRun.h', 'kern/flight.h', 'kern/game.cpp', 'src/tunnelK.js', 'src/windTunnel.js', 'src/flightK.js', 'tools/test/ref/tunnel.js', 'tools/test/tunnelk.js'], headless: true };
export const cases = ({ presets }) => presets.map((p) => ({ id: p.name, cost: 1 }));

export function runCase(c, { presets }) {
  const D = () => JSON.parse(JSON.stringify(presets.find((p) => p.name === c.id))), R = mulberry32(3), t = new WindTunnel({ tier: 'low' }); t.setup(D()); t.model = new THREE.Group(); t.flow = { span: 7 };
  const v = () => new THREE.Vector3(), o = Object.assign(Object.create(SUMS), { ac: new Was(D(), REAL.sim), st: { ...t.st }, piv: { ...t.piv }, stats: t.stats, flow: t.flow, model: new THREE.Group(), F: v(), T: v(), Fw: v(), q: new THREE.Quaternion() }); for (const k of ['aeroTorque', 'stallSharp']) Object.defineProperty(o.ac, k, { get() { return this.R[k]; } }); o.ac.trim = 0; o.ac.gearDown = true; o.ac.gearT = 1;
  let bad = '', n = 0, stalled = 0, worst = 0; const W = o.ac.mass * 9.81, no = (s) => { bad ||= s; }, near = (what, a, b, scale) => { if (a === null || b === null) { if (a !== b) no(`${what} ${a}, not ${b}`); return; } const d = Math.abs(a - b) / scale; worst = Math.max(worst, d === d ? d : Infinity); if (!(d < 1e-9)) no(`${what} ${a}, not ${b}`); };
  const forces = (at) => { n++; for (const k of ['F', 'T', 'Fw']) { const s = Math.max(W * 0.01, o[k].length()); for (const x of 'xyz') near(`${at}: ${k}.${x}`, t[k][x], o[k][x], s); } for (const x of 'xyzw') near(`${at}: q.${x}`, t.q[x], o.q[x], 1); near(`${at}: Mach`, t.mach, o.mach, 1); near(`${at}: stalled part`, t.stallFrac, o.stallFrac, 1); if (t.stalled !== o.stalled) no(`${at}: stalled ${t.stalled}`); stalled += o.stalled; };
  const both = (f) => { f(t); f(o); };
  for (let i = 0; i < 48; i++) {
    const air = ['sim', 'pilot', 'arcade'][i % 3], S = { V: [3, 20, 60, 120, 330, 700][i % 6] * (0.8 + R() * 0.4), aoa: -10 + R() * 45, beta: -25 + R() * 50, elev: i % 4 ? R() * 2 - 1 : 0, ail: i % 5 ? R() * 2 - 1 : 0, rud: R() * 2 - 1, flaps: i % 4, air, pivot: false };
    both((q) => { Object.assign(q.st, S); q.sweep = null; }); t.ac.R = REALISM[air]; o.ac.R = REAL[air]; both((q) => q.physics(0)); forces(`state ${i}`);
    if (i % 4 === 0) { both((q) => { q.st.pivot = i % 8 === 0; if (q === t) t.K.do('AGAIN'); else q.anaKey = null; q.analyse(); }); for (const [k, s] of [['stallAt', 1], ['liftMax', W], ['pitchMargin', 1], ['pitchStiff', 1], ['yawStiff', 1]]) near(`study ${i}: ${k}`, t[k], o[k], Math.max(s, Math.abs(o[k] ?? 0))); if (!t.K.n.studied) no('no study'); }
  }
  let moved = 0;
  for (const [air, V] of [['sim', 40], ['pilot', 90], ['arcade', 60], ['sim', 400]]) {
    both((q) => { Object.assign(q.st, { V, pivot: true, elev: 0.2, ail: 0.3, rud: -0.2, flaps: 1 }); Object.assign(q.piv, { th: 0.3, ps: -0.2, thd: 0, psd: 0.5, held: false }); }); t.ac.R = REALISM[air]; o.ac.R = REAL[air];
    for (let i = 0; i < 60; i++) { both((q) => { q.piv.held = i > 40 && i < 45; }); if (i === 50) both((q) => { q.piv.ps = 13; q.piv.th = -13; }); const th = o.piv.th; both((q) => q.physics([1 / 60, 1 / 30, 0.09][i % 3])); for (const k of ['th', 'ps', 'thd', 'psd']) near(`${air} at ${V}, frame ${i}: ${k}`, t.piv[k], o.piv[k], 1e3); /* (a swing's own growth of a last bit) */ forces(`${air} at ${V}, frame ${i}`); moved += Math.abs(o.piv.th - th); Object.assign(t.piv, o.piv); }
  }
  return [{ name: `${c.id}: as it was in the wind`, ok: !bad && moved > 0.1, why: bad || `${n} states, ${stalled} stalled, worst ${worst.toExponential(1)}` }];
}

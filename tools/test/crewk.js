// Node suite: the crew's rig in C++ (kern/crew.h, src/crewK.js) against the JavaScript it was ported from (tools/test/ref/crew.js):
//   seats    everyone in every stock vehicle: sat the same way (or one the old cost likes at least as well), then the same bones every frame of a
//            flight that throws the controls and the g about, a rider's grips breaking off among it
//   on foot  the same walk, run, jump and bench, whoever walks
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { OUTFITS } from '../../src/crew.js';
import { Rig, PEOPLE } from '../../src/crewK.js';
import { Rig as Ref, updater } from './ref/crew.js';
// what's round a seat, out of the numbers a vehicle has it in (kern/build/seats.h), as the JavaScript was told it
const PARTS = ['head', 'torso', 'arms', 'hands', 'legs', 'feet'];
function worded(opts) {
  const O = opts.seat?.obstacles; if (!O?.nums) return opts; let i = 0; const x = () => O.nums[i++], or = () => { const v = x(); return v === null || v !== v ? undefined : v; }, V = () => new THREE.Vector3(x(), x(), x()), many = (n, f) => Array.from({ length: n }, f);
  const list = many(O.n, () => {
    const kind = x(), bits = x(), d = { margin: or(), parts: bits === 63 ? null : PARTS.filter((_, k) => bits & (1 << k)) };
    if (kind === 0) return { ...d, k: 'plane', n: V(), d: x() }; if (kind === 1) return { ...d, k: 'box', c: V(), h: V(), ax: many(3, V) }; if (kind === 2) return { ...d, k: 'cap', a: V(), b: V(), r: x() };
    if (kind === 3) { const nr = x(), n = x(); i += 4; return { ...d, well: many(nr, () => many(n, () => many(3, x))) }; }
    const n = x(), ex = x(), ey = x(), walls = x(), wBelow = x(), top = x(); return { ...d, inside: many(n, () => [x(), x(), x(), x(), or(), or()]), ex, ey, below: walls ? 'walls' : 'mirror', wBelow, top };
  });
  return { ...opts, seat: { ...opts.seat, obstacles: { ...O, list } } };
}
export const nodeSuite = { files: ['kern/crew.h', 'kern/game.cpp', 'src/crewK.js', 'src/crew.js', 'src/body.js', 'assets/people/*', 'tools/test/ref/crew.js', 'tools/test/crewk.js'], headless: false };
export const cases = (ctx) => [...ctx.presets.map((d) => ({ id: d.name, cost: 3 })), { id: 'on foot', walk: true }];

const far = (a, b) => { let d = 0, t = 0; for (let i = 0; i < 18; i++) { d = Math.max(d, a.p[i].distanceTo(b.p[i])); t = Math.max(t, 1 - Math.abs(a.q[i].dot(b.q[i]))); } return [d, Math.sqrt(8 * Math.max(0, t))]; }; // (metres, radians)
export async function runCase(c, { presets }) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  if (c.walk) {
    let d = 0, t = 0, n = 0, tJ = 0, tC = 0; for (let k = 0; k < PEOPLE.length; k++) {
      const o = { ...OUTFITS.light }, a = new Ref('light', 'none', o, k, { stand: true }), b = new Rig('light', 'none', o, k, { stand: true });
      for (let f = 0; f < 150; f++) { const s = { phase: f * 0.037 - 1, speed: f < 20 ? 0 : (f % 50) / 9, air: f % 60 > 50 ? 0.7 : 0, lean: 0.2 * Math.sin(f / 9), sit: f > 135 ? 1 : 0, look: 0.3 * Math.cos(f / 7) }, t0 = performance.now(); a.pose(s); const t1 = performance.now(); b.walk(s); tC += performance.now() - t1; tJ += t1 - t0; const [x, y] = far(a, b); d = Math.max(d, x); t = Math.max(t, y); n++; }
      d = Math.max(d, Math.abs(a.floorY - b.floorY), Math.abs(a.strideAt(1.7) - b.strideAt(1.7)));
    }
    add('the same steps', d < 1e-6 && t < 1e-5, `most apart ${d.toExponential(1)} m, ${t.toExponential(1)} rad over ${n} frames; ${(tJ / n * 1e3).toFixed(0)} us a frame, now ${(tC / n * 1e3).toFixed(0)}`); return out;
  }
  const ac = new Aircraft(JSON.parse(JSON.stringify(presets.find((p) => p.name === c.id))), REALISM.pilot), people = ac.built.crew.map((c) => c.rig.rig);
  if (!people.length) { add('nobody aboard', true, ''); return out; }
  let sat = 0, turn = 0, worse = -Infinity, other = 0, d = 0, t = 0, n = 0, tJ = 0, tC = 0, sJ = 0, sC = 0, at = '';
  for (const r of people) {
    const { kind, ctl, o, seed, opts } = r, told = worded(opts), t0 = performance.now(), a = new Ref(kind, ctl, o, seed, told), t1 = performance.now(), b = new Rig(kind + ' ', ctl, o, seed, opts); /* (its name changed: solved again) */ sJ += t1 - t0; sC += performance.now() - t1;
    const [x, y] = far(a, b); if (x > 1e-3 && a.postureScore != null) { other++; worse = Math.max(worse, b.n[18] - a.postureScore); continue; } /* (it went down another way) */ sat = Math.max(sat, x); turn = Math.max(turn, y); if (a.postureScore != null) worse = Math.max(worse, b.n[18] - a.postureScore);
    const go = updater(a), S = Math.sin, bars = ctl === 'bars', g = opts.ride?.grips?.map((v) => new THREE.Vector3(...v));
    for (let f = 0; f < 200; f++) {
      const c1 = { pitch: S(f / 11), roll: S(f / 17), yaw: S(f / 23), throttle: 0.5 + 0.5 * S(f / 31), steer: 1.2 * S(f / 13), gf: f > 40 && f < 190 ? { x: S(f / 7), y: 1 + 2 * S(f / 15), z: S(f / 9) } : undefined, ...(bars ? { lean: 0.5 * S(f / 19), tuck: 0.5 + 0.5 * S(f / 29), foot: f < 30 ? 1 : 0, bikeLean: 0.4 * S(f / 19), shift: S(f / 21), hands: g && [f > 150 ? null : g[0].clone().add({ x: 0, y: 0, z: 0.03 * S(f / 13) }), g[1].clone()] } : {}) };
      const t2 = performance.now(), m = go(c1, 1 / 60), t3 = performance.now(), w = b.step(c1, 1 / 60); tC += performance.now() - t3; tJ += t3 - t2; const [x1, y1] = far(a, b); if (x1 > d) at = `frame ${f} of the ${ctl}'s`; d = Math.max(d, x1); t = Math.max(t, y1); n++; if (m !== !!(w & 1)) { add('it says when it moves', false, `frame ${f}`); break; }
    }
  }
  add('sat the same way', sat < 1e-4 && turn < 1e-3 && worse < 0.01, `${people.length} aboard, ${other} another way; most apart ${sat.toExponential(1)} m, ${turn.toExponential(1)} rad, scored ${worse.toExponential(1)} more; ${(sJ / people.length).toFixed(0)} ms each, now ${(sC / people.length).toFixed(1)}`);
  if (n) add('the same bones in flight', d < 1e-3 && t < 1e-2, `most apart ${d.toExponential(1)} m (${at}), ${t.toExponential(1)} rad over ${n} frames; ${(tJ / n * 1e3).toFixed(0)} us a frame, now ${(tC / n * 1e3).toFixed(0)}`);
  return out;
}

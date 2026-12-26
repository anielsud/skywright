// Node suite: what drives a vehicle through the stunt park, the canyon jump and the water park (kern/parks.h, src/parksK.js) against the JavaScript it was (tools/test/ref/parks.js): the park
// tests' own runs (stunts.js, waterpark.js), each step of them taken by both from the same place: the vehicle moved the same, the same things said, the parachute hung the same.
import * as THREE from 'three';
import { old } from './ref/parks.js';
import * as ST from './stunts.js';
import * as WP from './waterpark.js';
import { chuteOf } from './ref/sites/was.js';
const hung = new THREE.Object3D();
export const nodeSuite = { files: ['kern/parks.h', 'kern/game.cpp', 'src/parksK.js', 'src/stuntPark.js', 'src/evelJump.js', 'src/waterPark.js', 'src/stuntKit.js', 'src/flightK.js', 'tools/test/ref/parks.js', 'tools/test/parksk.js', 'tools/test/stunts.js', 'tools/test/waterpark.js'] };
const CARS = ['Dune Buggy', 'Dirt Bike', 'Chomper'], BOATS = ['Jet Ski', 'Pontoon', 'Speedboat'];
export const cases = () => [...CARS.map((car) => ({ id: `park ${car}`, kind: 'park', car, cost: 3 })), ...CARS.map((car) => ({ id: `canyon ${car}`, kind: 'canyon', car, world: 'canyon', cost: 4 })), ...BOATS.map((boat) => ({ id: `water ${boat}`, kind: 'water', boat, world: 'islands', cost: 3 }))];
// messages alike: words the same, numbers as close as they're told
const alike = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 0.011 + 1e-9 * Math.abs(a) : a?.isVector3 && b?.isVector3 ? a.distanceTo(b) < 1e-6 : a && b && typeof a === 'object' && typeof b === 'object' ? [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => a[k] === undefined && b[k] === undefined || alike(a[k], b[k])) : a === b);
const KEYS = ['x', 'v', 'w', 'q'], held = (ac) => KEYS.map((k) => ac[k].clone()), back = (ac, H) => KEYS.forEach((k, i) => ac[k].copy(H[i]));
const gap = (A, B) => Math.max(...A.map((a, i) => Math.max(...a.toArray().map((v, j) => (Number.isFinite(v) ? Math.abs(v - B[i].toArray()[j]) / (1 + Math.abs(v)) : Infinity)))));
// P (StuntParks, WaterParks) with every drive() taken by both -> { bad, steps, moved, said: how often each thing was }, off(): as it was
function lockstep(P) {
  const sites = P.sites.map((s) => (s === P.evel ? old.leap(s) : s === P.park && P.evel !== undefined ? old.stunt(s) : old.water(s))), T = { bad: '', steps: 0, moved: 0, said: {} }, leap = P.evel ? sites[P.sites.indexOf(P.evel)] : null; let phase = leap && P.evel.phase;
  P.drive = (ac, dt) => {
    if (leap && P.evel.phase !== phase) leap.st.phase = P.evel.phase; /* (the test put it there) */ const from = held(ac); let was = null;
    for (const s of sites) { s.cool?.(dt); const m = s.drive(ac, dt); if (m) was = was ? was.concat(m) : m; } const A = held(ac); back(ac, from); const now = Object.getPrototypeOf(P).drive.call(P, ac, dt), d = gap(A, held(ac)); T.steps++; if (gap(from, A) > 1e-9) T.moved++;
    for (const m of now || []) { const k = m.track ? m.track.props.outcome : m.center || m.toast?.replace(/\d[\d.]*/g, '#') || 'splash'; T.said[k] = (T.said[k] || 0) + 1; }
    if (!T.bad && !(d < 1e-9)) T.bad = `step ${T.steps}: ${d.toExponential(1)} apart`; if (!T.bad && !alike(was, now)) T.bad = `step ${T.steps}: said ${JSON.stringify(now)}, not ${JSON.stringify(was)}`;
    if (leap) { phase = P.evel.phase; if (!T.bad && leap.st.phase !== phase) T.bad = `step ${T.steps}: ${phase}, not ${leap.st.phase}`; const m = hung; chuteOf(P.K, m); if (!T.bad && (m.visible !== leap.chute.visible || (m.visible && (!(m.position.distanceTo(leap.chute.position) <= 1e-6) || !(Math.abs(m.scale.x - leap.chute.scale.x) <= 1e-9) || !(1 - Math.abs(m.quaternion.dot(leap.chute.quaternion)) <= 1e-9))))) T.bad = `step ${T.steps}: its parachute hangs differently`; }
    return now;
  };
  return { T, off() { delete P.drive; } };
}
export async function runCase(c, { presets }) {
  const { worldAt, skyOf } = await import('./node/world.mjs'), w = c.kind === 'park' ? await ST.flatWorld() : await worldAt(c.world), W = w.world, S = skyOf(w, presets), out = [], add = (name, why, what) => out.push({ name: `${c.id}: ${name}`, ok: !why, why: why || what });
  W.reset?.(); W.gust.set(0, 0, 0); W.gustT.set(0, 0, 0); const P = c.kind === 'water' ? W.waterParks : W.stunts; P.K.reset(); const all = {};
  const go = (name, f) => { const L = lockstep(P); try { f(); } finally { L.off(); } for (const k in L.T.said) all[k] = (all[k] || 0) + L.T.said[k]; add(name, L.T.bad || (L.T.steps < 60 ? `only ${L.T.steps} steps` : ''), `${L.T.steps} steps, ${L.T.moved} moved: ${Object.keys(L.T.said).join(', ')}`); P.K.reset(); };
  const must = (...L) => add('everything there is to say was said', L.filter((k) => !all[k]).join(', '), Object.keys(all).join(', '));
  if (c.kind === 'water') {
    const d = presets.find((q) => q.name === c.boat); for (const m of ['arcade', 'pilot', 'sim']) go(`mega jump, ${m}`, () => WP.megaRun(S, d, m)); go('kickers', () => WP.kickerRun(S, d, 'arcade')); go('slalom', () => WP.slalomRun(S, d, 'arcade')); go('wrong way', () => WP.wrongWay(S, d, 'pilot'));
    if (c.boat === 'Jet Ski') must('MEGA JUMP!', 'SPLASHDOWN!', 'BOOST!'); return out;
  }
  for (const m of ['arcade', 'pilot', 'sim']) { go(`loop, ${m}`, () => { ST.loopRun(S, c.car, m); }); go(`mesa jump, ${m}`, () => { ST.jumpRun(S, c.car, m); }); go(`turn, ${m}`, () => { ST.turnRun(S, c.car, m); }); if (c.kind === 'park') go(`bowl, ${m}`, () => { for (const v of [14, 26, 34]) ST.bowlRun(S, c.car, m, v); }); }
  if (c.kind === 'park') go('loop, slow and fast', () => ST.loopSpeeds(S, c.car, 'pilot'));
  else { for (const m of ['arcade', 'pilot']) { go(`fork, ${m}`, () => ST.forkRun(S, c.car, m)); go(`canyon jump, ${m}`, () => ST.evelRun(S, c.car, m)); go(`long run, ${m}`, () => ST.longRun(S, c.car, m, 0)); } go('canyon jump, then off the gas', () => ST.evelRun(S, c.car, 'pilot', { stop: true })); go('short of the gap', () => ST.evelShort(S, c.car)); must('YOU MADE IT!', 'DAREDEVIL!', ...(c.car === 'Dirt Bike' ? [] : ['PARACHUTE!']), /* (the bike's light enough to get across even so) */ 'Stopped by the parachute. What a jump!'); }
  return out;
}

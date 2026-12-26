// Node suite: the live displays of a vehicle (kern/displays.h, src/displays.js) against the page's own running of them as it was (ref/shown.js): every stock vehicle's, seen from its cockpit
// through run-up, take-off, stall, wheels up and down, damage, a map that changes, others flying, frames short, long and stopped, the screens slowed down when frames are dear. The same numbers
// read, needles in the same places, the same pictures drawn, and the same parts of them said to be new.
import * as THREE from 'three';
import { OldDisplays } from './ref/stepParts.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Built } from '../../src/built.js';
import { Traffic } from '../../src/traffic.js';
import { Stage } from '../../src/place.js';
import { lent } from '../../src/flightK.js';
import { WorldK } from '../../src/worldK.js';
import { REST, dialNames } from '../../src/liveDisplays.js';
import { mulberry32 } from '../../src/noise.js';
import { Shown, shown } from './ref/shown.js';
export const nodeSuite = { files: ['kern/displays.h', 'kern/screens.h', 'kern/cockpit.h', 'kern/build/live.h', 'src/displays.js', 'src/liveDisplays.js', 'src/liveGlass.js', 'src/liveHud.js', 'tools/test/displaysk.js', 'tools/test/ref/shown.js'] };
export const cases = ({ presets }) => presets.map((d) => ({ id: d.name, world: 'islands', cost: 2 }));
const V = (...a) => new THREE.Vector3(...a);
// the parts of a that b hasn't
const differ = (a, b, w = '') => { if (typeof a === 'number') return Math.abs(a - b) <= 1e-6 * (1 + Math.abs(a)) || (a !== a && b !== b) ? '' : `${w}: ${b}, not ${a}`; if (typeof a !== 'object' || !a) return a === b ? '' : `${w}: ${b}, not ${a}`; if (Object.keys(a).length !== Object.keys(b || {}).length) return `${w}: ${Object.keys(b || {}).length} of them, not ${Object.keys(a).length}`; for (const k in a) { const e = differ(a[k], b[k], `${w} ${k}`); if (e) return e; } return ''; };

export async function runCase(c, { presets }) {
  const { worldAt } = await import('./node/world.mjs'), { world: W, env } = await worldAt('islands'), d = presets.find((p) => p.name === c.id), was = Math.random, out = [], R = mulberry32(7); Math.random = mulberry32(3); W.reset(); W.setWeather('clear');
  const ac = new Aircraft(structuredClone(d), REALISM.pilot), traffic = new Traffic(new Stage(), W, presets); let bad = '', n = 0; const saw = { drawn: 0, slowed: 0, stopped: 0, 'the map': 0, others: 0, stall: 0, wheels: 0 };
  try {
    const B = ac.built; if (!B.hasLive) { const none = OldDisplays.of(ac, W); return [{ name: `${c.id}: nothing live aboard`, ok: !none, why: '' }]; }
    ac.spawn(env, V(300, 0, 300), 0.6, { air: true, alt: 300, speed: 60 }); const A = new Built(ac.design, { ac, lit: false }), old = new Shown(ac, A), D = OldDisplays.of(ac, W), e = new THREE.Euler(), names = dialNames(D.E), players = new Map(), K = WorldK.of(W); shown(A); shown(B);
    const other = (name, color, o = {}) => ({ name, color, remote: { ac: { x: V(), ...o } } }), [p1, p2, p3] = [other('Niamh', '#ff6a3a'), other('Zoë', '', { isBoat: true }), other('', '#c8ff5a', { dead: true })];
    for (let f = 0; f < 420 && !bad; f++) {
      const t = f / 25, q = Math.floor(f / 30), dt = f % 97 === 96 ? 0 : f % 53 === 52 ? 0.4 : 0.01 + R() * 0.04, w = 0.5 + 0.5 * Math.sin(t * 0.9), rate = [1, 0.75, 0.5][Math.floor(f / 90) % 3];
      e.set(Math.sin(t * 0.7) * 1.4, t * 0.9, Math.sin(t * 0.4) * 3, 'YXZ'); if (q % 5 !== 4) { ac.q.setFromEuler(e); ac.x.set(900 + Math.sin(t) * 900, 200 + Math.sin(t * 2) * 190, t * 90); ac.v.set(Math.sin(t) * 40, Math.cos(t * 3) * 8, q % 6 === 5 ? 1 : -60).multiplyScalar(q % 6 === 5 ? 0.02 : 1 + w); ac.airspeed = ac.v.length() * 0.9; }
      ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: [0, 1, 1, 0.5][q % 4], rev: 0, hand: q % 8 === 7 ? 1 : 0 }); ac.reversing = q % 5 === 3; ac.engineRunning = q % 7 !== 6; ac.onGround = q % 4 === 0; ac.stalled = q % 6 === 3; ac.brake = q % 9 === 2 ? 1 : 0; ac.gearT = Math.min(1, Math.max(0, Math.sin(t * 0.8) + 0.5)); ac.flaps = (q % 3) / 2; ac.g = 1 + Math.sin(t * 1.3) * 8; ac.mach = 0.3 + w; ac.rho = 1.225 - (q % 5) * 0.15;
      ac.parts.forEach((p, k) => { if (!p.engine) return; p.engine.spoolT = w; p.engine.rpm = w * 2400; p.engine.abOn = q % 5 === 2; p.dmg = q % 4 === 1 ? (p.hp || 0) * w * 0.8 : 0; });
      traffic.movers.step(0.03, ac.x); if (f % 40 === 0) W.mapTiles.update(ac.x.x, ac.x.z, ac.v.x, ac.v.z); if (f === 60) players.set(1, p1), players.set(2, p2), players.set(3, p3); if (f === 330) players.delete(1); p1.remote.ac.x.set(ac.x.x + 900, 300, ac.x.z - t * 90); p2.remote.ac.x.set(ac.x.x - 2500, 0, ac.x.z + 700);
      B.aboard?.pose(ac, dt); const g = B.aboard?.felt, wheelV = q % 3 === 1 ? 14 + Math.sin(t) * 8 : NaN, warns = q % 12 !== 9, metric = q % 2 === 1;
      old.update(ac, { dt, cockpit: true, world: W, wheelV: wheelV === wheelV ? wheelV : undefined, stallWarn: warns, metric, traffic, net: { players }, rate });
      D.before(ac.x.x, ac.x.z, { rate, warns, metric, players }); lent(ac, K, (at, m) => K.E.dsFrame(D.p, at, m, dt, g ? 1 : 0, g ? g.x : 0, g ? g.y : 1, g ? g.z : 0, wheelV, traffic.movers.p)); D.after();
      const N = new Float64Array(D.E.memory.buffer, D.p, names.length); names.forEach((k, i) => { n++; const a = old.S[k]; if (!(Math.abs(a - N[i]) <= 1e-9 * (1 + Math.abs(a)))) bad ||= `${f}: ${k} ${N[i]}, not ${a}`; });
      const whole = f % 6 === 5 || f < 3, a = shown(A, whole), b = shown(B, whole); n++; bad ||= differ(a, b, `frame ${f}:`); if (a.rects.some((r) => r !== '[]') || a.news.some((r) => r !== '[]')) { saw.drawn++; if (rate < 1) saw.slowed++; } if (!dt) saw.stopped++; if (D.looks & 2 && W.mapTiles.view(ac.x.x, ac.x.z).ver > 0) saw['the map']++; if (D.looks & 1 && players.size) saw.others++; if (old.S.stall) saw.stall++; if (old.S.gearMove) saw.wheels++;
    }
    const looks = D.looks; out.push({ name: `${c.id}: its displays as they were`, ok: !bad, why: bad || `${n} numbers and pictures` }); const quiet = !B.panels.length && !A.solos.some((s) => s.what === 6), miss = Object.entries(saw).filter(([k, v]) => !v && !(k === 'the map' && !(looks & 2)) && !(k === 'others' && !(looks & 1)) && !((k === 'drawn' || k === 'slowed') && quiet));
    out.push({ name: `${c.id}: every kind of frame seen`, ok: !miss.length, why: JSON.stringify(saw) }); D.end(); old.end(); A.end();
  } finally { Math.random = was; traffic.dispose(); ac.end(); }
  return out;
}

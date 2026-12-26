// Node suite: the live displays of a vehicle (kern/displays.h, src/displays.js): every stock vehicle's, seen from its cockpit through run-up, take-off, stall, wheels up and down, damage, a map
// that changes, others flying, frames short, long and stopped, the screens slowed down when frames are dear. Every number it reads and every needle is finite, its screens are drawn and said to be
// new, and the same flight shows the same twice.
import * as THREE from 'three';
import { DisplaysPart } from './pieces.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Built } from '../../src/built.js';
import { Traffic } from '../../src/traffic.js';
import { Stage } from '../../src/place.js';
import { lent } from '../../src/flightK.js';
import { WorldK } from '../../src/worldK.js';
import { REST, dialNames } from '../../src/liveDisplays.js';
import { SOLO } from '../../src/solo.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/displays.h', 'kern/screens.h', 'kern/cockpit.h', 'kern/build/live.h', 'src/displays.js', 'src/liveDisplays.js', 'src/liveGlass.js', 'src/liveHud.js', 'tools/test/pieces.js', 'tools/test/displaysk.js'] };
export const cases = ({ presets }) => presets.map((d) => ({ id: d.name, world: 'islands', cost: 2 }));
const V = (...a) => new THREE.Vector3(...a);
// all of it as it is now: what its glasses and head-up displays show, its needles, and which parts were said to be new since this was last asked
const sum = (A) => { let h = 2166136261; const w = new Uint32Array(A.buffer, A.byteOffset, A.length >> 2); for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w[i], 16777619); return h >>> 0; };
function taken({ E, p }) { const I = new Int32Array(E.memory.buffer, E.figuresNews(p) >>> 0, 12), L = [0, 4, 8].map((k) => [...I.subarray(k, k + 4)]).filter((r) => r[2]); I.fill(0); return L; }
export function shown(B, whole) {
  const huds = B.solos.filter((q) => q.what === SOLO.HUD).map((q) => q.mesh), out = { rects: B.panels.reduce((n, g) => n + g.tex.userData.rects.splice(0).length, 0) + huds.reduce((n, h) => n + taken(h.numbers).length, 0), says: huds.flatMap((h) => [...h.says]) };
  if (whole) { out.pictures = B.panels.map((g) => sum(g.tex.image.data)); out.numbers = huds.map((h) => { const { E, p } = h.numbers; return sum(new Uint8Array(E.memory.buffer, E.figuresPicture(p) >>> 0, 512 * 512)); }); out.needles = needles(B); } return out;
}
// (each panel's needles as they lie: the works' own list of what is live)
function needles(B) { const S = B.shop, N = S.see(B.V, 0), I = new Int32Array(N.b), H = S.see(B.V, 1), U = new Uint32Array(H.b); return B.solos.filter((q) => q.what === SOLO.LIVE).map((q) => { const s = (I[(q.node * N.z) / 4 + 55] * H.z) / 4; return Array.from(new Float32Array(S.E.memory.buffer, U[s], U[s + 9] * 3)); }); }

// one flight with the vehicle's displays -> what was seen of them, or null if nothing is live aboard
async function fly(d, presets) {
  const { worldAt } = await import('./node/world.mjs'), { world: W, env } = await worldAt('islands'), was = Math.random, R = mulberry32(7); Math.random = mulberry32(3); W.reset(); W.setWeather('clear'); W.mapTiles.reset?.();
  const ac = new Aircraft(structuredClone(d), REALISM.pilot), traffic = new Traffic(new Stage(), W, presets), saw = { drawn: 0, slowed: 0, stopped: 0, 'the map': 0, others: 0, stall: 0, wheels: 0 }, said = []; let bad = '', n = 0;
  try {
    const B = ac.built; if (!B.hasLive) return DisplaysPart.of(ac, W) ? { bad: 'displays made for nothing live' } : null;
    ac.spawn(env, V(300, 0, 300), 0.6, { air: true, alt: 300, speed: 60 }); const D = DisplaysPart.of(ac, W), e = new THREE.Euler(), names = dialNames(D.E), players = new Map(), K = WorldK.of(W); shown(B, true);
    const other = (name, color, o = {}) => ({ name, color, remote: { ac: { x: V(), ...o } } }), [p1, p2, p3] = [other('Niamh', '#ff6a3a'), other('Zoë', '', { isBoat: true }), other('', '#c8ff5a', { dead: true })];
    for (let f = 0; f < 420; f++) {
      const t = f / 25, q = Math.floor(f / 30), dt = f % 97 === 96 ? 0 : f % 53 === 52 ? 0.4 : 0.01 + R() * 0.04, w = 0.5 + 0.5 * Math.sin(t * 0.9), rate = [1, 0.75, 0.5][Math.floor(f / 90) % 3];
      e.set(Math.sin(t * 0.7) * 1.4, t * 0.9, Math.sin(t * 0.4) * 3, 'YXZ'); if (q % 5 !== 4) { ac.q.setFromEuler(e); ac.x.set(900 + Math.sin(t) * 900, 200 + Math.sin(t * 2) * 190, t * 90); ac.v.set(Math.sin(t) * 40, Math.cos(t * 3) * 8, q % 6 === 5 ? 1 : -60).multiplyScalar(q % 6 === 5 ? 0.02 : 1 + w); ac.airspeed = ac.v.length() * 0.9; }
      ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: [0, 1, 1, 0.5][q % 4], rev: 0, hand: q % 8 === 7 ? 1 : 0 }); ac.reversing = q % 5 === 3; ac.engineRunning = q % 7 !== 6; ac.onGround = q % 4 === 0; ac.stalled = q % 6 === 3; ac.brake = q % 9 === 2 ? 1 : 0; ac.gearT = Math.min(1, Math.max(0, Math.sin(t * 0.8) + 0.5)); ac.flaps = (q % 3) / 2; ac.g = 1 + Math.sin(t * 1.3) * 8; ac.mach = 0.3 + w; ac.rho = 1.225 - (q % 5) * 0.15;
      ac.parts.forEach((p, k) => { if (!p.engine) return; p.engine.spoolT = w; p.engine.rpm = w * 2400; p.engine.abOn = q % 5 === 2; p.dmg = q % 4 === 1 ? (p.hp || 0) * w * 0.8 : 0; });
      traffic.movers.step(0.03, ac.x); if (f % 40 === 0) W.mapTiles.update(ac.x.x, ac.x.z, ac.v.x, ac.v.z); if (f === 60) players.set(1, p1), players.set(2, p2), players.set(3, p3); if (f === 330) players.delete(1); p1.remote.ac.x.set(ac.x.x + 900, 300, ac.x.z - t * 90); p2.remote.ac.x.set(ac.x.x - 2500, 0, ac.x.z + 700);
      B.aboard?.pose(ac, dt); const g = B.aboard?.felt, wheelV = q % 3 === 1 ? 14 + Math.sin(t) * 8 : NaN, warns = q % 12 !== 9, metric = q % 2 === 1;
      D.before(ac.x.x, ac.x.z, { rate, warns, metric, players }); lent(ac, K, (at, m) => K.E.dsFrame(D.p, at, m, dt, g ? 1 : 0, g ? g.x : 0, g ? g.y : 1, g ? g.z : 0, wheelV, traffic.movers.p)); D.after();
      const N = new Float64Array(D.E.memory.buffer, D.p, names.length); names.forEach((k, i) => { n++; if (!Number.isFinite(N[i])) bad ||= `${f}: ${k} is ${N[i]}`; });
      const whole = f % 6 === 5 || f < 3, a = shown(B, whole); said.push({ ...a, pictures: 0 }); /* (pictures aside: the map fills in as it streams) */ if (![...a.says, ...(a.needles?.flat() || [])].every(Number.isFinite)) bad ||= `${f}: a needle or a head-up number is not one`;
      if (a.rects) { saw.drawn++; if (rate < 1) saw.slowed++; } if (!dt) saw.stopped++; if (D.looks & 2 && W.mapTiles.view(ac.x.x, ac.x.z)) saw['the map']++; if (D.looks & 1 && players.size) saw.others++; if (ac.stalled) saw.stall++; if (ac.gearT > 0 && ac.gearT < 1) saw.wheels++;
    }
    if (Object.keys(REST).join() !== names.slice(0, Object.keys(REST).length).join()) bad ||= 'what a needle can follow does not come first';
    const looks = D.looks, quiet = !B.panels.length && !B.solos.some((s) => s.what === SOLO.HUD); D.end();
    return { bad, n, saw, looks, quiet, said: JSON.stringify(said) };
  } finally { Math.random = was; traffic.dispose(); ac.end(); }
}

export async function runCase(c, { presets }) {
  const d = presets.find((p) => p.name === c.id), A = await fly(d, presets), ok = (name, bad, note = '') => ({ name: `${c.id}: ${name}`, ok: !bad, why: String(bad || note) });
  if (!A) return [ok('nothing live aboard', '')];
  if (!A.said) return [ok('nothing live aboard', A.bad)];
  const Z = await fly(d, presets), miss = Object.entries(A.saw).filter(([k, v]) => !v && !(k === 'the map' && !(A.looks & 2)) && !(k === 'others' && !(A.looks & 1)) && !((k === 'drawn' || k === 'slowed') && A.quiet));
  return [ok('every number and needle of its displays is finite', A.bad, `${A.n} numbers`), ok('every kind of frame seen, and its screens drawn', miss.length ? JSON.stringify(A.saw) : ''), ok('the same flight shows the same', Z.said === A.said ? '' : 'differs the second time')];
}

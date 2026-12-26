// Node suite: what a flight sounds, shows and scores each frame in C++ (kern/heard.h ...) against the JavaScript it was ported from
// (tools/test/ref/living/): the living world's sounds round a camera taken about every place, the engine voices of what drives and
// sails, the cockpit's callouts, the ring race and the landing challenge, what heavy g does to sight, the running lights, the launch
// pad, the cockpit's instruments. Both see the same World, traffic, vehicles and chance; every number that reaches an audio node, a lamp or a
// screen is compared, every frame. Each script also has to have come by what it is for.
import * as THREE from 'three';
import { Stage } from '../../src/place.js';
import { Traffic } from '../../src/traffic.js';
import { Aircraft, HEADLESS, REALISM } from '../../src/aircraft.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { Hears } from '../../src/soundK.js';
import { CLIPS } from '../../src/soundClips.js';
import { WorldSound } from '../../src/worldsound.js';
import { MOTOR, MOTORS, makeMotor, setMotor } from '../../src/motorSound.js';
import { Callouts } from '../../src/callouts.js';
import { LandingChallenge, RingRace } from '../../src/missions.js';
import { GVision } from '../../src/gvision.js';
import { GSight, gTarget } from '../../src/sightK.js';
import { NAV_U, NavLights, aircraftLights, updateAircraftLights } from '../../src/navLights.js';
import { heliLamps } from '../traffic/rigs.mjs';
import { LaunchPad, STOCK_FIT } from '../../src/launchpad.js';
import { REST, dialNames } from '../../src/liveDisplays.js';
import { Signals } from './ref/shown.js';
import { analyze } from '../../src/design.js';
import { WorldSound as WorldSoundRef } from './ref/living/worldsound.js';
import * as motorRef from './ref/living/motorSound.js';
import { Callouts as CalloutsRef } from './ref/living/callouts.js';
import * as missionsRef from './ref/living/missions.js';
import * as visionRef from './ref/living/gvision.js';
import * as lampsRef from './ref/living/navLights.js';
import { LaunchPad as LaunchPadRef } from './ref/living/launchpad.js';
import { signals as signalsRef } from './ref/living/liveDisplays.js';
export const nodeSuite = { files: ['kern/heard.h', 'kern/missions.h', 'kern/cockpit.h', 'kern/nightlamps.h', 'kern/movers.h', 'kern/traffic.h', 'kern/solids.h', 'kern/world.h', 'kern/game.cpp', 'src/keptK.js', 'src/worldsound.js', 'src/soundK.js', 'src/motorSound.js', 'src/callouts.js', 'src/missions.js', 'src/gvision.js', 'src/sightK.js', 'src/navLights.js', 'src/launchpad.js', 'src/liveDisplays.js', 'src/traffic.js', ...['worldsound', 'motorSound', 'callouts', 'missions', 'gvision', 'navLights', 'launchpad', 'liveDisplays'].map((f) => `tools/test/ref/living/${f}.js`), 'tools/test/livingk.js'], headless: true };
const PLACES = ['nyc', 'lauterbrunnen', 'islands', 'canyon'];
export const cases = () => [...PLACES.map((p) => ({ id: `sounds ${p}`, what: 'sounds', world: p, cost: p === 'nyc' ? 8 : 4 })), { id: 'motors', what: 'motors', cost: 1 }, { id: 'callouts', what: 'callouts', world: 'canyon', cost: 3 },
  ...PLACES.flatMap((p) => ['race', 'landing', 'pad'].map((what) => ({ id: `${what} ${p}`, what, world: p, cost: 1 }))), { id: 'sight', what: 'sight', cost: 1 }, { id: 'lamps', what: 'lamps', world: 'islands', cost: 2 }, { id: 'signals', what: 'dials', world: 'canyon', cost: 3 }];

// ---- both sides' numbers, held against each other
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
class Check {
  constructor() { this.bad = []; this.n = 0; this.seen = {}; }
  num(what, a, b, tol = 1e-6) { this.n++; if (a === b || (a !== a && b !== b)) return; if (!(Math.abs(a - b) <= tol * (1 + Math.abs(a))) && this.bad.length < 5) this.bad.push(`${what}: ${a}, now ${b}`); }
  same(what, a, b) { this.n++; if (a !== b && this.bad.length < 5) this.bad.push(`${what}: ${a}, now ${b}`); }
  saw(k, n = 1) { this.seen[k] = (this.seen[k] || 0) + n; }
}
// chance both draw alike: the C++'s own (Dice), from the seed the page gives it
const SEED = 0.3141592, dice = (seed = (SEED * 4294967296) >>> 0) => { let s = seed; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };
const as = (random, f) => { const was = Math.random; Math.random = random; try { return f(); } finally { Math.random = was; } };
// an audio engine that plays nothing and remembers what it was told
class Param { constructor(v = 0) { this.value = v; } setTargetAtTime(v, t, tc) { this.value = v; this.tc = tc; } setValueAtTime(v) { this.value = v; } cancelScheduledValues() {} }
class Node { constructor(o) { Object.assign(this, o); } connect(to) { this.to = to; return to; } disconnect() {} stop() { this.over = true; } }
class Ears {
  constructor() {
    this.buffers = {}; this.shots = []; this.said = []; const A = this; this.airBus = new Node({ name: 'air' }); this.engBus = new Node({ name: 'eng' }); this.amb = new Node({ name: 'amb' });
    this.ctx = { currentTime: 0, createDelay: () => new Node({ delayTime: new Param() }), createPanner: () => new Node({ positionX: new Param(), positionY: new Param(), positionZ: new Param() }), createBiquadFilter: () => new Node({ frequency: new Param(), gain: new Param() }), createBufferSource: () => new Node({ playbackRate: new Param(1), start(t) { const g = this.to, f = g.to, p = f.to; A.shots.push([this.buffer.name, this.playbackRate.value, g.gain.value, f.frequency.value, p.positionX.value, p.positionY.value, p.positionZ.value, p.refDistance, t - A.ctx.currentTime]); } }) };
  }
  clips(L) { for (const n of L) this.buffers[n] = { name: n }; }
  has(n) { return !!this.buffers[n]; } gain(v) { return new Node({ gain: new Param(v) }); } filt(type, f, Q) { return new Node({ type, frequency: new Param(f), Q }); } loop(name) { return new Node({ name, playbackRate: new Param(1) }); }
  osc(type, f) { return new Node({ frequency: new Param(f), detune: new Param() }); } noise() { return new Node({}); } shape() { return new Node({}); } makeWave() { return {}; } wobble() {}
  set(p, v, t = 0.06) { if (Number.isFinite(v)) { p.value = v; p.tc = t; } }
  burst(...a) { this.shots.push(a.map((x) => (x instanceof Node ? x.name : x))); }
  say(n) { if (this.callouts === false || !this.buffers[n]) return false; this.said.push(n); return true; }
}

export async function runCase(c, { presets }) {
  const K = new Check(), out = []; let W = null; if (c.world) { const { worldAt, nodeWorld } = await import('./node/world.mjs'), lazy = globalThis.SKY_LAYOUT_LAZY; if (c.what !== 'sounds') W = (await worldAt(c.world)).world; else { globalThis.SKY_LAYOUT_LAZY = false; try { W = (await nodeWorld(c.world, 'low')).world; } finally { if (lazy === undefined) delete globalThis.SKY_LAYOUT_LAZY; else globalThis.SKY_LAYOUT_LAZY = lazy; } } W.reset(); } // (the sounds go all over the place: its roads' chunks, each meshed here as it's asked for, would take minutes)
  const need = await ({ sounds, motors, callouts, race, landing, pad, sight, lamps, dials })[c.what](K, W, presets, c); const missing = Object.entries(need).filter(([k, n]) => !((K.seen[k] || 0) >= n)).map(([k, n]) => `${k} ${K.seen[k] || 0} of ${n}`);
  out.push({ name: `${c.id}: as the JavaScript had it`, ok: !K.bad.length && K.n > 1000, why: K.bad.join('; ') || ` (${K.n} numbers)` });
  out.push({ name: `${c.id}: the script comes by what it is for`, ok: !missing.length, why: missing.length ? `not enough: ${missing.join(', ')}; ${JSON.stringify(K.seen)}` : ` (${JSON.stringify(K.seen)})` });
  return out;
}

// the living world as the game has it now (kern/heard.h through src/soundK.js Hears) played by the page's (src/worldsound.js). Its single sounds are events over the border (soundk); here: straight from its numbers
function worldFrame(H, B, b, cam, dt, L, cockpit) {
  const N = H.update(cam, dt, L, cockpit, CLIPS.slice(0, 30).reduce((m, n, k) => (!n || b.has(n) ? m | (1 << k) : m), 0)); B.play(N);
  const count = N[148]; for (let k = 0, o = 149; k < count; k++, o += 9) B.shot(CLIPS[N[o]], N[o + 1], N[o + 2], N[o + 3], N[o + 4], N[o + 5], N[o + 6], N[o + 7], N[o + 8]);
}
// a motor as the game works it out (kern/heard.h Motor), its numbers into the page's nodes (motorSound.js setMotor) and its pops
function motorFrame(A, v, kind, e, s, multi) {
  const { E } = noWorld(), p = (v.p ||= E.moNew(MOTORS.indexOf(kind), (SEED * 4294967296) >>> 0) >>> 0);
  E.moSound(p, A.ctx.currentTime, e.rpm || 0, e.spoolT || 0, e.vmax || 0, e.bite ?? 1, s.groundSpeed || 0, s.wheelV ?? NaN, (s.onGround ? 1 : 0) | (s.surface === 'water' ? 2 : 0), v.rateMul ?? 1, multi);
  const N = new Float64Array(E.memory.buffer, p, 22 + 32); setMotor(A, v, N); A.set(v.out.gain, N[17], N[18]);
  for (let k = 0; k < N[21]; k++) A.burst('crackle', 'bandpass', N[22 + k * 4], 1, N[23 + k * 4], N[24 + k * 4], A.engBus, N[25 + k * 4]);
}

// ---- the living world: the camera is taken from sight to sight, by day and by night, in a storm, in a cockpit, on the ground and high up, other players about it
const ENGINE_CLIPS = ['eng_piston_idle', 'eng_piston_high', 'eng_radial_idle', 'eng_radial_high', 'eng_turboprop_ext', 'eng_jet_idle', 'eng_jet_high', 'eng_fan_idle', 'eng_rocket', 'eng_rotor_idle', 'eng_rotor_high'];
const WORLD_CLIPS = ['amb_airport', 'amb_town', 'amb_city', 'wind_high', 'wind_storm', 'amb_cowbells', 'rain_canopy', 'veh_road', 'amb_waterfall', 'amb_river', 'bird_flock', 'bird_gull', 'bird_crow', 'siren_1', 'siren_2', 'train_horn'];
async function sounds(K, W, presets, c) {
  const T = new Traffic(new Stage(), W, presets), was = { W: W.W, rain: W.rain, night: W.night }, a = new Ears(), b = new Ears(), pick = ['Cessna', 'Jet', 'Rocket', 'Heli', 'Boat', 'Car', 'Bike'], fly = [];
  for (const n of pick) { const d = presets.find((p) => p.name.toLowerCase().includes(n.toLowerCase())) || presets[fly.length * 3]; const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot); fly.push({ name: n, remote: { ac } }); }
  const roll = dice(), A = as(roll, () => new WorldSoundRef(a, W, T)), B = new WorldSound(b), H = as(() => SEED, () => new Hears(W, T)), cam = V(), at = V(), g = (x, z) => Math.max(W.heightAt(x, z), W.waterLevel);
  // where it goes: [x, z, metres up or null: a height of its own, y], a second or more at each, moving on slowly
  const cars = T.vehicles.cars, towns = W.net?.towns || [], falls = c.world === 'lauterbrunnen' ? [[8674, 4540], [11170, 5977], [10807, 7136]] : [], rails = (W.real?.osm?.rails || []).filter((r) => !r[4]).map((r) => r[2]), spots = [];
  const river = (W.real?.rivers || []).flat(); const peaks = []; for (let k = 0; k < 4000; k++) { const x = ((k * 37) % 63 - 31) * 180, z = ((k * 53) % 61 - 30) * 180; peaks.push([W.heightAt(x, z), x, z]); } peaks.sort((p, q) => q[0] - p[0]);
  spots.push([0, 200, 5], [200, 900, 60]); for (let k = 0; k < 10; k++) spots.push(() => { const q = cars[(k * 7) % cars.length]; T.vehicles.where(q, at); return [at.x + 20, at.z + 10, 12]; }); for (const t of towns.slice(0, 4)) spots.push([t.c.x + 40, t.c.z, 25]);
  for (let k = 0; k < 7; k++) spots.push(() => { const f = T.flocks[k].c; return [f.x + 40, f.z, null, f.y + 10]; }); for (const f of falls) spots.push([f[0] + 260, f[1] + 40, 90], [f[0] + 1300, f[1] + 40, 500]); for (let k = 0; k < 3 && rails.length; k++) { const r = rails[(k * 11) % rails.length]; spots.push([r[0] + 400, r[1] + 100, 40]); }
  for (let k = 0; k < 5 && river.length; k++) { const r = river[(k * 97) % river.length]; spots.push([r.x + 60, r.z + 20, 8]); } spots.push([peaks[0][1] + 150, peaks[0][2], null, peaks[0][0] - 20], [peaks[40][1] + 150, peaks[40][2], null, peaks[40][0] - 20], [500, 500, 2400], [-1500, 900, 1100], [-1095, -1243, 12]);
  spots.push(() => { const p = T.pattern?.pos || at; return [p.x + 90, p.z, null, p.y + 5]; }, () => { const p = T.heli?.pos || at; return [p.x + 60, p.z, null, p.y + 10]; });
  const dt = 1 / 30, HOLD = 75, rounds = 2;
  try {
    for (let f = 0, now = 0; f < spots.length * HOLD * rounds && !K.bad.length; f++) {
      const s = Math.floor(f / HOLD), q = spots[s % spots.length], round = Math.floor(s / spots.length); if (f % HOLD === 0) { const L = typeof q === 'function' ? q() : q; cam.set(L[0], L[2] === null ? L[3] : g(L[0], L[1]) + L[2], L[1]); } cam.x += 0.5; cam.z += 0.3;
      if (f === 20) for (const E of [a, b]) E.clips(WORLD_CLIPS.slice(0, 9)); if (f === 100) for (const E of [a, b]) E.clips([...WORLD_CLIPS, ...ENGINE_CLIPS.slice(1)]); if (f === 400) for (const E of [a, b]) E.clips(ENGINE_CLIPS); /* (they come in as they load) */
      if (f % 211 === 0) { const k = (f / 211) % 4; W.night = k === 1 || k === 3; W.W = { ...was.W, storm: k >= 2, wind: k === 2 ? 22 : 0, rain: k >= 2 ? 1.2 : 0 }; W.rain = { visible: k >= 2 }; } const cockpit = Math.floor(f / 160) % 2 === 1;
      if (f === 1500) { W.kern.H = {}; K.saw('its module made again'); WorldK.of(W); T.vehicles.K.answer; /* (looked at between the two: where the answers were is kept no longer than the module they are in, though the memory hasn't grown since) */ }
      T.vehicles.update(dt, cam); T.vehicles.K.fly(dt, cam); T.movers.step(dt, cam); T.stream(0, null, cam); fly.forEach((p, k) => { const ac = p.remote.ac, u = f * dt, away = [60, 300, 1200, 3000, 4200][(k + s) % 5]; ac.x.set(cam.x + Math.cos(k * 2 + u * 0.1) * away, cam.y + 30 * k, cam.z + Math.sin(k * 2 + u * 0.1) * away); ac.dead = (s + k) % 9 === 8; ac.root.visible = (s + k) % 11 !== 7;
        for (const e of ac.parts) if (e.engine) { const w = 0.5 + 0.5 * Math.sin(u * 0.7 + k); e.engine.rpm = w < 0.05 ? 0 : 500 + w * 2300; e.engine.spoolT = w; e.engine.burning = w > 0.4; e.alive = !((s + k) % 13 === 5); } });
      const L = fly.slice(s % 3, 3 + (s % 5)); now += dt; a.ctx.currentTime = b.ctx.currentTime = now; a.shots.length = b.shots.length = 0;
      as(roll, () => A.update({}, cam, dt, L, cockpit)); as(() => { throw new Error('the page draws no chance of its own here'); }, () => worldFrame(H, B, b, cam, dt, L, cockpit));
      const X = [...A.cars, ...A.planes, A.fall, A.river], at_ = `${f}, spot ${s % spots.length}`; X.forEach((x, i) => {
        const y = B.voices[i], who = ['car', 'car', 'car', 'plane', 'plane', 'plane', 'fall', 'river'][i], w = `${who} at ${at_}`; if (x.owner?.key?.remote && !L.includes(x.owner.key)) { K.saw('left'); return; } /* (gone from the game: heard where they last were till the planes are next looked at) */ K.same(`${w} on`, x.on, y.on); if (!x.on || !y.on) return; K.saw(who); const yy = y.pan.positionY.value; if (who === 'car' && Math.abs(yy - x.pan.positionY.value) > 1e-4 && Math.abs(T.vehicles.where(x.owner, at).y + 0.8 - yy) < 1e-6) { K.saw('two grounds'); return; } /* (where the baked surface lies double, which of the two is met depends on what was asked before: kern/ground.h physAt) */ K.same(`${w} clips`, x.layers.map((l) => l.src.name).join(), y.layers.map((l) => l.src.name).join());
        for (const k of ['positionX', 'positionY', 'positionZ']) K.num(`${w} ${k}`, x.pan[k].value, y.pan[k].value); K.num(`${w} delay`, x.dl.delayTime.value, y.dl.delayTime.value); K.num(`${w} air`, x.air.frequency.value, y.air.frequency.value); K.num(`${w} level`, x.out.gain.value, y.out.gain.value); if (x.out.gain.value > 0.01) K.saw(`${who} heard`); K.same(`${w} ease`, x.out.gain.tc, y.out.gain.tc);
        x.layers.forEach((l, j) => { K.num(`${w} mix ${j}`, l.g.gain.value, y.layers[j].g.gain.value); K.num(`${w} rate ${j}`, l.src.playbackRate.value, y.layers[j].src.playbackRate.value); }); });
      for (let k = 0; k < 7; k++) { const n = WORLD_CLIPS[k], x = A.beds?.[n], y = B.beds[k], w = `${n} at ${at_}`; K.same(`${w} on`, !!x, !!y); if (!x || !y) continue; K.num(`${w} level`, x.g.gain.value, y.g.gain.value); K.num(`${w} rate`, x.src.playbackRate.value, y.src.playbackRate.value); K.same(`${w} bus`, x.g.to === a.amb, y.g.to === b.amb); if (x.g.gain.value > 0.02) K.saw(n); }
      K.same(`sounds at ${at_}`, a.shots.map((x) => x[0]).join(), b.shots.map((x) => x[0]).join()); a.shots.forEach((x, i) => { const y = b.shots[i]; if (!y) return; K.saw(x[0].replace(/^(siren)_.$/, '$1')); for (let k = 1; k < 9; k++) if (k === 2 && x[0] === 'train_horn') K.num('train_horn gain', i % 2 ? 2.16 : 7.2, y[2]); /* (NaN, so silent, since its loudness was taken out with the old train's) */ else K.num(`${x[0]} at ${at_}, number ${k}`, x[k], y[k]); });
    }
    K.saw('frames', 1); A.dispose(); B.dispose(); H.end();
  } finally { Object.assign(W, was); T.dispose(); }
  if (K.seen['two grounds'] > 20) K.bad.push(`${K.seen['two grounds']} cars at another height`);
  const each = { car: 500, 'car heard': 300, plane: 1000, 'plane heard': 500, amb_airport: 60, wind_high: 60, wind_storm: 300, rain_canopy: 200, bird_flock: 2, 'its module made again': 1 };
  return { ...each, ...{ nyc: { amb_city: 300, siren: 1, bird_crow: 2 }, lauterbrunnen: { fall: 300, 'fall heard': 200, amb_cowbells: 60, amb_town: 100, train_horn: 2, bird_crow: 2 }, islands: { bird_gull: 2, amb_town: 60 }, canyon: { bird_crow: 2, river: 100, 'river heard': 50 } }[c.world] };
}

// ---- engine voices: each kind through its gears, a jump, a wheelspin, a chop, a stop, a misfire's pitch
async function motors(K) {
  for (const kind of Object.keys(MOTOR)) {
    const a = new Ears(), b = new Ears(), roll = dice(), v = { out: a.gain(0) }, w = { out: b.gain(0) }; motorRef.makeMotor(a, v, kind); makeMotor(b, w, kind); let speed = 0, gear = 0; const nodes = Object.keys(v).filter((k) => v[k] instanceof Node); K.same(`${kind} nodes`, nodes.join(), Object.keys(w).filter((k) => w[k] instanceof Node).join());
    for (let f = 0; f < 2400; f++) {
      const t = f / 60, T = Math.floor(t / 2.5), dt = f % 97 === 0 ? 0.2 : 1 / 60, thr = [0, 1, 1, 1, 0.4, 0, 1, 0.95, 0.2, 1, 0, 1, 0.6, 1, 1, 0][T % 16], wheeled = !['outboard', 'inboard', 'jetski'].includes(kind); speed = Math.max(0, speed + (thr * 9 - 2 - speed * 0.08) * dt); a.ctx.currentTime = b.ctx.currentTime = a.ctx.currentTime + dt;
      const air = T % 16 === 7 || f % 311 < 5, spin = T % 16 === 2 ? 1.5 : 1, e = { rpm: T === 15 ? 0 : 900, spoolT: thr, vmax: T % 5 === 4 ? undefined : 55, bite: wheeled ? undefined : air ? 0.1 : 0.9, count: 1 }, s = { onGround: !air, groundSpeed: speed, wheelV: !wheeled ? null : T % 16 === 12 ? 0 : speed * spin, surface: T % 3 ? 'water' : 'runway' }; v.rateMul = w.rateMul = T % 7 === 3 ? 0.9 : undefined; a.shots.length = b.shots.length = 0;
      as(roll, () => motorRef.updateMotor(a, v, e, s, 1.3)); motorFrame(b, w, kind, e, s, 1.3);
      for (const k of nodes) for (const p of ['gain', 'frequency']) if (v[k][p]) { K.num(`${kind} ${k}.${p} at ${f}`, v[k][p].value, w[k][p].value, 1e-9); K.same(`${kind} ${k}.${p} ease at ${f}`, v[k][p].tc, w[k][p].tc); }
      K.same(`${kind} pops at ${f}`, a.shots.length, b.shots.length); a.shots.forEach((x, i) => { K.saw('pops'); x.forEach((q, j) => (typeof q === 'number' ? K.num(`${kind} pop ${i}, ${j}`, q, b.shots[i]?.[j], 1e-9) : K.same(`${kind} pop ${i}, ${j}`, q, b.shots[i]?.[j]))); });
      if (v.gear !== gear) { K.saw(v.gear > gear ? 'up' : 'down'); gear = v.gear; } if (v.airT > 0.25) K.saw('off the ground'); if (v.rpmS > v.motor.rpm[1] * 0.93 && thr > 0.9) K.saw('at the limiter'); if (v.out.gain.value === 0) K.saw('stopped');
    }
  }
  return { pops: 20, up: 10, down: 5, 'off the ground': 100, 'at the limiter': 50, stopped: 100 };
}

// ---- callouts: every stock vehicle through a take-off, a climb, dives, an approach with its wheels up, a stall and steep banks
async function callouts(K, W, presets) {
  const g = (x, z) => Math.max(W.heightAt(x, z), W.waterLevel);
  for (const d of presets) {
    const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), a = new Ears(), b = new Ears(), all = ['pullup', 'stall', 'sinkrate', 'gear', 'bank', 'rotate', 'posrate', 'smooth', 'firm', 100, 50, 40, 30, 20, 10].map((n) => `vo_${n}`); a.clips(all.slice(0, 13)); b.clips(all.slice(0, 13));
    ac.onGround = true; ac.x.set(-900, 0, 700); const A = new CalloutsRef(a, ac), B = new Callouts(b, ac); if (ac.isRocket || d.name.length % 3 === 0) ac.mass = 30000; let y = 3, vy = 0; const low = -A.low;
    // (a leg: seconds, forward speed, sink or climb, then what of it)
    const legs = [[2, 0, 0, { ground: 1 }], [4, 60, 0, { ground: 1, thr: 1 }], [4, 70, 4, {}], [14, 80, 12, {}], [6, 80, -7, {}], [9, 80, -14, { up: 1 }], [3, 80, 30, {}], [6, 50, 5, { stall: 1, bank: 1 }], [20, 40, -5.2, { up: 1 }], [2, 30, 0, { ground: 1 }], [3, 3, 0, { ground: 1 }], [3, 70, 0, { ground: 1, thr: 1 }], [14, 60, 5, { bank: 1 }], [24, 60, -2.4, {}], [2, 60, 0, { dead: 1 }], [3, 60, -9, {}]];
    let f = 0; for (const [i, [secs, V_, climb, o]] of legs.entries()) for (let k = 0; k < secs * 30; k++, f++) {
      const dt = 1 / 30; vy = climb; ac.x.x += V_ * dt * 0.4; const floor = g(ac.x.x, ac.x.z); y = o.ground ? low : Math.max(low + 0.2, y + vy * dt); ac.x.y = floor + y; ac.v.set(V_, vy, 0); ac.airspeed = V_; ac.onGround = !!o.ground; ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: o.thr ?? 0.3, rev: 0, hand: 0 }); ac.stalled = !!o.stall; ac.gearDown = !o.up; ac.dead = !!o.dead; ac.wrecked = false; ac.q.setFromAxisAngle(V(0, 0, -1), o.bank ? 1.1 : 0.1);
      if (f === 900) { a.clips(all); b.clips(all); } a.callouts = b.callouts = !(i === 7 && k < 20); if (f === 1300) W.kern.H = {};
      if (o.ground && k === 0) { const vs = [1, 2.5, 4][i % 3]; A.landing(vs); B.landing(vs); } A.update(W, dt); B.update(W, dt); K.same(`${d.name} says by ${(f / 30).toFixed(1)} s`, a.said.join(), b.said.join()); for (const s of a.said) K.saw(s); a.said.length = b.said.length = 0;
    }
    K.saw(A.kind);
  }
  return { plane: 3, heli: 1, rocket: 1, vo_pullup: 5, vo_stall: 2, vo_sinkrate: 3, vo_gear: 1, vo_bank: 1, vo_rotate: 2, vo_posrate: 2, vo_smooth: 1, vo_firm: 1, vo_100: 1, vo_50: 1, vo_40: 1, vo_30: 1, vo_20: 1, vo_10: 1 };
}

// ---- the ring race: in every place and at every realism, its rings flown through, missed, flown from behind, and waited at through the countdown
const some = (presets, ...names) => names.map((n) => presets.find((p) => p.name.toLowerCase().includes(n)) || presets[0]);
const at = async (f) => { const was = performance.now; let t = 1000; performance.now = () => t; try { return await f((v) => { t = v; }); } finally { performance.now = was; } }; // (the clock both see)
async function race(K, W, presets) {
  await at((clock) => { for (const [i, d] of some(presets, 'cessna', 'jumbo', 'rocket').entries()) {
    const how = ['arcade', 'pilot', 'sim'][i], ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), A = new missionsRef.RingRace(new Stage(), W, ac, how), B = new RingRace(new Stage(), W, ac, how), a = [], b = [], dt = 1 / 30; let f = 0; K.num('radius', A.R, B.R);
    A.rings.forEach((r, k) => { const q = B.rings[k]; for (const c of 'xyz') { K.num(`ring ${k} ${c}`, r.p[c], q.p[c]); K.num(`ring ${k} way ${c}`, r.n[c], q.n[c]); } for (const c of 'xyzw') K.num(`ring ${k} turned ${c}`, r.mesh.quaternion[c], q.mesh.quaternion[c]); });
    const go = (p, fast = 40) => {
      f++; clock(1000 + f * 33.3); ac.x.copy(p); ac.airspeed = fast; a.length = b.length = 0; A.update(dt, ac, a); B.update(dt, ac, b); if (f === 200) { W.kern.H = {}; K.saw('its module made again'); }
      K.same(`events at ${f}`, JSON.stringify(a.map((e) => e.time ? { ...e, time: e.time.toFixed(9) } : e)), JSON.stringify(b.map((e) => e.time ? { ...e, time: e.time.toFixed(9) } : e))); for (const e of a) K.saw(e.type); K.same(`at ${f}, the ring`, A.idx, B.idx); K.num(`at ${f}, the clock`, A.time, B.time); K.same(`at ${f}, over`, A.done, B.done); K.same(`at ${f}, said`, A.hud(), B.hud());
      const s = A.target(), t = B.target(); K.same(`at ${f}, a target`, !!s, !!t); if (s && t) for (const c of 'xyz') K.num(`at ${f}, target ${c}`, s[c], t[c]); A.rings.forEach((r, k) => { const q = B.rings[k], m = r.mesh.material, n = q.mesh.material; K.same(`ring ${k} at ${f} passed`, r.passed, q.passed); K.num(`ring ${k} at ${f} glow`, m.emissiveIntensity, n.emissiveIntensity); K.num(`ring ${k} at ${f} size`, r.mesh.scale.x, q.mesh.scale.x); K.same(`ring ${k} at ${f} colour`, m.color.getHex() + m.opacity, n.color.getHex() + n.opacity); });
    };
    const still = V(0, W.loc.rwyH, 0); if (i < 2) for (let k = 0; k < 130; k++) go(still, i ? 0 : k > 40 ? 20 : 0); const u = V(), w = V();
    A.rings.forEach((r, k) => { u.set(r.n.z, 0, -r.n.x); const pass = (off, from = -30, to = 30) => { const s = Math.sign(to - from) * 6; for (let q = from; s > 0 ? q <= to : q >= to; q += s) go(w.copy(r.p).addScaledVector(r.n, q + 0.5).addScaledVector(u, off)); }; if (k % 4 === 1) { pass(A.R + 2.2); K.saw(A.idx === k ? 'missed' : 'hit'); } if (k % 4 === 2) { go(w.copy(r.p).addScaledVector(r.n, 30).addScaledVector(u, 400)); pass(0, 30, -30); K.saw(A.idx === k ? 'backwards' : 'hit'); } pass(k % 3 ? A.R + 1.8 : 0); });
    go(still); A.dispose(); B.dispose();
  } }); return { count: 8, ring: 36, raceDone: 3, missed: 9, backwards: 9, 'its module made again': 2 };
}

// ---- the landing challenge: soft and hard, long and short, off the runway, from either end, with bits gone, a crash
async function landing(K, W, presets) {
  const ac = new Aircraft(JSON.parse(JSON.stringify(some(presets, 'cessna')[0])), REALISM.pilot), L = W.runway.len, R = dice(77), rw = W.runways || [W.runway];
  for (let n = 0; n < 160; n++) {
    const side = n % 2 ? -1 : 1, rx = rw[n % rw.length]?.x || 0, A = new missionsRef.LandingChallenge(W, side, rx, '09'), B = new LandingChallenge(W, side, rx, '09'), a = [], b = [], crash = n % 9 === 4, x = rx + (R() - 0.5) * [10, 40, 120][n % 3], z = side * (L / 2 - 380 + (R() - 0.5) * [100, 1200, L * 2.2][(n >> 1) % 3]), vs = R() * [1, 4, 8][n % 3]; ac.stats.partsLost = n % 5 === 3 ? 2 : 0; ac.wrecked = false;
    for (let f = 0; f < 40; f++) {
      ac.x.set(x + f * 0.1, W.loc.rwyH + (f < 10 ? 10 - f : 0), z - side * f); ac.onGround = f >= 10 && f !== 20; ac.v.set(0, 0, f < 25 ? -30 : n % 7 === 6 ? 2.5 : 1.2); ac.events.length = 0; if (f === 10 || f === 21) ac.events.push({ type: 'bump' }, { type: 'landing', vs: f === 10 ? vs : 9 }); if (crash && f === (n % 2 ? 5 : 15)) ac.wrecked = true; if (f === 12 && n % 40 === 0) W.kern.H = {};
      a.length = b.length = 0; A.update(1 / 30, ac, a); B.update(1 / 30, ac, b); const w = `landing ${n} at ${f}`; K.same(`${w} events`, a.map((e) => Object.keys(e).join()).join(';'), b.map((e) => Object.keys(e).join()).join(';')); a.forEach((e, i) => { for (const k in e) (typeof e[k] === 'number' ? K.num(`${w} ${k}`, e[k], b[i]?.[k]) : K.same(`${w} ${k}`, e[k], b[i]?.[k])); K.saw(e.crashed ? 'crashed' : e.onRwy ? 'on the runway' : 'off it'); if (e.parts) K.saw('in bits'); if (e.score > 700) K.saw('good'); });
      K.same(`${w} over`, A.done, B.done); K.same(`${w} score`, A.score, B.score); K.same(`${w} said`, A.hud(), B.hud()); const s = A.target(), t = B.target(); K.same(`${w} a target`, !!s, !!t); if (s && t) for (const c of 'xyz') K.num(`${w} target ${c}`, s[c], t[c]);
    }
    if (!A.done) K.saw('never stopped'); A.dispose(); B.dispose();
  }
  ac.wrecked = false; ac.stats.partsLost = 0; return { crashed: 10, 'on the runway': 40, 'off it': 10, 'in bits': 10, good: 5, 'never stopped': 5 };
}

// (the g its people feel, made up here: the old ones read ac._crewG, today's its people's own)
const feels = (ac) => { ac.built = { aboard: { get felt() { return ac._crewG?.f ?? null; } }, end() {} }; };
// the haze as the game has it: what it makes of the g (sightK.js) drawn by the page's two layers (gvision.js)
const through = (host) => { const s = new GSight(), v = new GVision(host), step = s.step.bind(s); s.step = (...a) => { step(...a); v.draw(s.look()); }; s.layers = v.layers; s.dispose = () => { v.dispose(); s.end(); }; return s; };

// ---- what heavy g does to sight: pulls, pushes and spikes, with a suit and without, from every kind of seat, looked at and not
async function sight(K, W, presets) {
  const host = document.createElement('div'), [d] = some(presets, 'cessna'), ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), A = new visionRef.GVision(host), B = through(host), R = dice(5); feels(ac);
  for (let g = -6; g < 12; g += 0.07) for (const suit of [false, true]) K.num(`${g} g heads for`, visionRef.gTarget(g, suit), gTarget(g, suit), 1e-12);
  const same = (w) => { K.same(`${w} shown`, A.shown, B.shown); K.num(`${w} g`, A.g, B.g, 1e-9); for (const k of ['grey', 'red']) { K.num(`${w} ${k}`, A[k], B[k], 1e-9); if (A[k] > 0.3) K.saw(k); if (A[k] > 0.75) K.saw(`${k} out`); for (const q of 'ash') K.num(`${w} ${k} ${q}`, A.layers[k][q], B.layers[k][q], 1e-9); } }; same('made');
  for (let f = 0; f < 6000; f++) {
    const q = Math.floor(f / 150), g = [1, 7, 9, -3, 5, 1, 20, -6, 0, 4.2][q % 10] + Math.sin(f * 0.05) * 0.4, dt = f % 97 === 0 ? 0 : 0.01 + R() * 0.03, show = q % 7 !== 3; ac.q.set(R() - 0.5, R() - 0.5, R() - 0.5, R() + 0.2).normalize(); const up = V(R() * 0.3, 1, R() * 0.5), st = q % 4 === 3 ? null : { kind: ['jet', 'prop', 'space', 'heli'][q % 4], up: q % 5 === 4 ? undefined : up };
    ac._crewG = q % 11 === 10 ? null : { f: V(0, g, 0).applyQuaternion(ac.q).add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.2)) }; ac.dead = q % 13 === 12; if (f % 500 === 499) A.grey = A.red = B.grey = B.red = 0; A.update(dt, ac, st, show); B.update(dt, ac, st, show); same(`at ${f}`); if (!show) K.saw('looked away');
  }
  ac.dead = false; return { grey: 500, 'grey out': 100, red: 200, 'red out': 50, 'looked away': 500 };
}

// ---- the running lights: every stock vehicle's, by day and night and in fog, its gear up and down, high and low, parts gone, wrecked; the traffic's own
async function lamps(K, W, presets) {
  const was = [NAV_U.night.value, NAV_U.fogK.value, lampsRef.NAV_U.night.value, lampsRef.NAV_U.fogK.value], g = (x, z) => W.groundAt(x, z).h, R = dice(9), sky = (night, fog) => { for (const U of [NAV_U, lampsRef.NAV_U]) { U.night.value = night; U.fogK.value = fog; } };
  const same = (w, A, B) => {
    const p = A.points.geometry.attributes; for (let i = 0; i < A.on.length; i++) K.num(`${w} lamp ${i}`, A.on[i], B.on[i], 1e-6); K.same(`${w} told`, p.on.version, B.ver); K.num(`${w} land`, A.land, B.land); if (A.land > 0.01 && A.land < 0.99) K.saw('coming up');
    A.beams.forEach((b, i) => { const c = B.beams[i]; K.same(`${w} beam ${i}`, b.visible, !!c.visible); K.num(`${w} beam ${i} strength`, b.k, c.k); if (b.visible) K.saw('beam'); }); K.same(`${w} spot`, !!A.spot, !!B.spot); if (A.spot) { K.num(`${w} spot's power`, A.spot.intensity, B.spot.intensity); if (A.spot.intensity > 0) K.saw('spot'); }
    K.same(`${w} shines`, A.beams.some((b) => b.visible) || !!(A.spot?.intensity > 0), B.shines);
  }, made = (w, A, B) => {
    for (const [k, L, w8, at, n] of [['position', B.at, 3, 0, 3], ['color', B.col, 4, 0, 3], ['lamp', B.lam, 8, 0, 4], ['dir', B.lam, 8, 4, 3], ['on', B.col, 4, 3, 1]]) { const x = A.points.geometry.attributes[k].array, y = L.filter((_, i) => i % w8 >= at && i % w8 < at + n); K.same(`${w} ${k}s`, x.length, y.length); x.forEach((v, i) => K.num(`${w} ${k} ${i}`, v, y[i])); } K.same(`${w} beams`, A.beams.length, B.beams.length);
    A.beams.forEach((b, i) => { b.m.elements.forEach((v, j) => K.num(`${w} beam ${i} place ${j}`, v, B.beams[i].m.elements[j])); for (const c of 'rgb') K.num(`${w} beam ${i} ${c}`, b.col[c], B.beams[i].col[c]); }); if (A.spot) { for (const c of 'xyz') { K.num(`${w} spot ${c}`, A.spot.pos[c], B.spot.pos[c]); K.num(`${w} spot at ${c}`, A.spot.at[c], B.spot.at[c]); } for (const c of 'rgb') K.num(`${w} spot ${c}`, A.spot.color[c], B.spot.color[c]); for (const c of ['angle', 'penumbra', 'decay', 'distance']) K.num(`${w} spot ${c}`, A.spot[c], B.spot[c]); }
  };
  HEADLESS.on = false; try {
    for (const d of presets) {
      const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), spot = d.name.length % 3 !== 0, A = lampsRef.aircraftLights(ac, { spot, phase: 0.3 }), B = aircraftLights(ac, { spot, phase: 0.3 }); K.saw(A.kind); made(d.name, A, B);
      for (let f = 0; f < 420; f++) {
        const q = Math.floor(f / 30), dt = 0.02 + R() * 0.05; ac.x.set(400 + f, 0, -300 - f * 2); ac.x.y = g(ac.x.x, ac.x.z) + [3, 100, 290, 310, 900, 900, 900][q % 7]; ac.gearDown = q % 3 !== 1; sky([0, 0.2, 0.6, 1][q % 4], [0, 2.7e-5, 6e-5, 3e-4][(q >> 1) % 4]); if (q > 9) for (const l of A.lights) if (l.part >= 0 && l.part % 2) { const p = ac.parts.find((p) => p.i === l.part); if (p) { p.alive = false; K.saw('gone'); } } ac.dead = q === 12; if (f === 200 && d === presets[3]) W.kern.H = {};
        lampsRef.updateAircraftLights(A, dt, W); updateAircraftLights(B, dt, { world: W, groundAt: (x, z) => W.groundAt(x, z) }); same(`${d.name} at ${f}`, A, B);
      }
      A.dispose(); B.dispose(); ac.built?.end();
    }
  } finally { HEADLESS.on = true; }
  const L = heliLamps({ side: 1.45, top: [0, 1.25, 1.2], belly: [0, -1.45, 0], tail: [0, 0.5, 6], nose: [0, -0.9, -2] }), A = new lampsRef.NavLights(new THREE.Group(), L, { phase: 0.5 }), B = new NavLights(new THREE.Group(), L, { phase: 0.5 }); made('hand-made', A, B);
  for (let f = 0; f < 300; f++) { const o = { land: f % 100 < 50 ? 1 : 0, dead: f % 170 > 150, night: f % 3 ? 1 : 0.4 }; if (f % 90 > 80) delete o.land; if (f % 7 === 0) delete o.night; A.update(0.05, o); B.update(0.05, o); same(`hand-made at ${f}`, A, B); } A.dispose(); B.dispose();
  [NAV_U.night.value, NAV_U.fogK.value, lampsRef.NAV_U.night.value, lampsRef.NAV_U.fogK.value] = was; return { plane: 5, heli: 1, car: 1, bike: 1, beam: 500, spot: 300, 'coming up': 500, gone: 5 };
}

// ---- the launch pad: what's solid of it, felt for all over; launches slow and fast, the arm, the steam; its stand made anew for another vehicle, and taken away
async function pad(K, W, presets) {
  const was = W.pad, R = dice(3), roll = dice(); W.pad = null; try {
    const A = new LaunchPadRef(W), B = as(() => SEED, () => new LaunchPad(W)); for (const k of ['x', 'z', 'yaw', 'top', 'floorY']) K.num(k, A[k], B[k]); W.pad = B; const p = V();
    const feel = (w, n) => { for (let k = 0; k < n; k++) {
      const s = k % 3 ? null : A.solids[Math.floor(R() * A.solids.length)], T = !(k % 5) && A.tower, [lx, lz] = T ? [T.lx + (R() - 0.5) * 4 * T.hw, T.lz + (R() - 0.5) * 4 * T.hw] : s ? [s.lx + (R() - 0.5) * 3 * s.r, s.lz + (R() - 0.5) * 3 * s.r] : [(R() - 0.5) * 140, (R() - 0.5) * 140]; A.toWorld(lx, lz, p); p.y = A.top - 4 + R() * (T ? T.top - A.top + 6 : s ? s.y1 - A.top + 8 : 60);
      const a = A.hit(p), b = W.treeHit(p, false) === 2; K.same(`${w}, ${lx.toFixed(2)} ${lz.toFixed(2)} hit`, !!a, b); if (a && b) K.saw(T && a[4] === T.hw ? 'tower' : 'solid'); } };
    feel('bare', 3000); const tall = presets.filter((d) => analyze(d)?.vertical); K.same('no launch without a stand', A.armClear, B.armClear);
    for (const [i, [d, fit]] of [[tall[0], null], [tall.at(-1), STOCK_FIT], [tall[0], null]].entries()) {
      A.setStand(JSON.parse(JSON.stringify(d)), fit); B.setStand(JSON.parse(JSON.stringify(d)), fit); K.same(`a stand for ${d.name}`, !!A.stand, !!B.stand); if (!A.stand) continue; K.saw('stand'); feel(d.name, 3000); if (i === 1) W.kern.H = {};
      for (let f = 0; f < 240; f++) { const dt = 0.01 + R() * 0.04, go = f < 40 ? 0 : i === 2 ? 0.3 : Math.min(1, (f - 40) / 60), h = Math.max(0, f - 120) * 0.9, a = [], b = [], ear = (L) => (f % 50 === 49 ? null : { puff: (at, v, o) => L.push([at.x, at.y, at.z, v.x, v.y, v.z, ...o.color, o.s0, o.s1, o.life, o.a, o.drag, o.grav]) }); if (!ear(a)) continue; /* (no effects: the old one drew no chance then) */
        as(roll, () => (i ? A.update(dt, go, h, ear(a), f > 20) : A.update(dt, go, h, ear(a)))); as(() => { throw new Error('the page draws no chance of its own here'); }, () => (i ? B.update(dt, go, h, ear(b), f > 20) : B.update(dt, go, h, ear(b)))); K.num(`${d.name} arm at ${f}`, A.arm.rotation.y, B.arm.rotation.y); K.same(`${d.name} clear at ${f}`, A.armClear, B.armClear); K.saw(A.armClear ? 'clear' : 'held'); K.same(`${d.name} puffs at ${f}`, a.length, b.length); a.forEach((x, k) => { K.saw('puff'); x.forEach((v, j) => K.num(`${d.name} puff ${k}, ${j} at ${f}`, v, b[k]?.[j])); }); }
    }
    A.setStand(null); B.setStand(null); feel('its stand gone', 1000); K.same('its stand gone, clear', A.armClear, B.armClear); W.group.remove(A.group, B.group);
  } finally { W.pad = was; } return { tower: 50, solid: 300, stand: 3, puff: 300, clear: 100, held: 60 };
}

// ---- the cockpit's instruments: every stock vehicle through its engines' run-up and stop, turns, loops, reversing, damage; what a needle can follow, and in that order
async function dials(K, W, presets) {
  const R = dice(21); K.same('what a needle can follow comes first', Object.keys(REST).join(), dialNames(noWorld().E).slice(0, Object.keys(REST).length).join());
  for (const [i, d] of presets.entries()) {
    const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), a = { ...REST }, S = new Signals(ac), e3 = new THREE.Euler(); ac._crewG = null; feels(ac);
    for (let f = 0; f < 700; f++) {
      const t = f / 30, q = Math.floor(f / 50), dt = f % 111 === 0 ? 0 : f % 61 === 0 ? 0.1 : 0.02 + R() * 0.02, thr = [0, 1, 1, 0.5, 0.2, 1, 0][q % 7]; e3.set(Math.sin(t * 0.7) * 1.4, t * 0.9, Math.sin(t * 0.4) * 3, 'YXZ'); ac.q.setFromEuler(e3); ac.x.set(Math.sin(t) * 900, 900 + Math.sin(t * 2) * 300, t * 30); ac.v.set(Math.sin(t) * 40, Math.cos(t * 3) * 8, q % 6 === 5 ? 1 : -30).multiplyScalar(q % 6 === 5 ? 0.02 : 1); ac.airspeed = ac.v.length() * 0.9;
      ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: thr, rev: 0, hand: q % 8 === 7 ? 1 : 0 }); ac.reversing = q % 5 === 4; ac.engineRunning = !(q % 9 === 6); ac.onGround = q % 4 !== 2; ac.stalled = q % 6 === 3; ac.brake = q % 11 === 2 ? 1 : 0; ac.svcBrake = q % 11 === 5 ? 1 : 0; ac.gearT = Math.min(1, Math.max(0, Math.sin(t * 0.8) + 0.5)); ac.flaps = (q % 3) / 2; ac.g = 1 + Math.sin(t * 1.3) * 3; ac.mach = 0.3 + (q % 4) / 2; ac.rho = 1.225 - (q % 5) * 0.15;
      ac._crewG = q % 7 === 6 ? null : (ac._crewG || { v: V(), f: V() }); if (ac._crewG) ac._crewG.f.set(Math.sin(t * 2), 0.4 + Math.cos(t), Math.sin(t * 0.3)); ac.parts.forEach((p, k) => { if (!p.engine) return; const w = 0.5 + 0.5 * Math.sin(t * 0.9 + k); p.engine.spoolT = w; p.engine.rpm = w * 2400; p.engine.abOn = q % 5 === 3 && k % 2 === 0; p.alive = !(q === 9 && k % 2); p.dmg = q % 4 === 1 ? (p.hp || 0) * w * 0.8 : 0; });
      const ctx = { world: f % 300 > 280 ? undefined : W, wheelV: q % 3 === 1 ? 14 + Math.sin(t) * 8 : q % 3 === 2 ? 0 : undefined, stallWarn: q % 12 === 9 ? false : undefined, metric: q % 2 === 1 }; if (f === 333 && i === 1) { W.kern.H = {}; K.saw('its module made again'); }
      signalsRef(ac, ctx, a, dt); S.step(ac, ctx, dt); for (const k in a) if (typeof a[k] === 'number' && k !== '_h') { if (!dialNames(noWorld().E).includes(k)) K.same(`${d.name} has ${k}`, k, undefined); K.num(`${d.name} ${k} at ${f}`, a[k], S[k], 1e-7); } K.same('what it looks at', a.env, S.env);
      if (a.running) K.saw('running'); if (a.gearNo > 1) K.saw('in gear'); if (a.gearNo < 0) K.saw('in reverse'); if (a.ab) K.saw('reheat'); if (a.stall) K.saw('stall'); if (a.gearMove) K.saw('gear moving'); if (a.engDmg > 0.1) K.saw('damage'); if (a.slip) K.saw('slip'); if (a.agl > 9999) K.saw('no world'); if (a.n1 !== a.rpmK) K.saw('jet'); if (a.fpmAz) K.saw('path');
    }
  }
  return { running: 5000, 'in gear': 100, 'in reverse': 100, reheat: 100, stall: 500, 'gear moving': 500, damage: 500, slip: 5000, 'no world': 200, jet: 500, path: 5000, 'its module made again': 1 };
}

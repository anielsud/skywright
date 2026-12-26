// Node suite: what a flight sounds, shows and scores each frame (kern/heard.h, kern/missions.h, kern/cockpit.h, kern/nightlamps.h): the living world's sounds round a camera taken about every
// place, the engine voices of what drives and sails, the cockpit's callouts, the ring race and the landing challenge, what heavy g does to sight, the running lights, the launch pad. Every number
// that reaches an audio node, a lamp or the page is finite, and each script has to have come by what it is for; the races, landings, motors and sight go the same way twice.
import * as THREE from 'three';
import { Stage } from '../../src/place.js';
import { Traffic } from '../../src/traffic.js';
import { Aircraft, HEADLESS, REALISM } from '../../src/aircraft.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { CLIPS } from '../../src/soundClips.js';
import { HearsPart as Hears } from './pieces.js';
import { analyze } from '../../src/design.js';
import { WorldSound } from '../../src/worldsound.js';
import { MOTOR, MOTORS, makeMotor, setMotor } from '../../src/motorSound.js';
import { Voice } from './voice.js';
import { LandingChallenge, RingRace } from '../../src/missions.js';
import { GVision } from '../../src/gvision.js';
import { GSight, gTarget } from '../../src/sightK.js';
import { NAV_U, NavLights, aircraftLights, updateAircraftLights } from '../../src/navLights.js';
import { heliLamps } from '../traffic/rigs.mjs';
import { LaunchPad, STOCK_FIT } from '../../src/launchpad.js';
export const nodeSuite = { files: ['kern/heard.h', 'kern/missions.h', 'kern/cockpit.h', 'kern/nightlamps.h', 'kern/game.cpp', 'src/keptK.js', 'src/worldsound.js', 'src/soundK.js', 'src/motorSound.js', 'src/callouts.js', 'src/missions.js', 'src/gvision.js', 'src/sightK.js', 'src/navLights.js', 'src/launchpad.js', 'tools/test/voice.js', 'tools/test/pieces.js', 'tools/test/livingk.js'] };
const PLACES = ['nyc', 'lauterbrunnen', 'islands', 'canyon'];
export const cases = () => [...PLACES.map((p) => ({ id: `sounds ${p}`, what: 'sounds', world: p, cost: p === 'nyc' ? 6 : 3 })), { id: 'motors', what: 'motors', cost: 1 }, { id: 'callouts', what: 'callouts', world: 'canyon', cost: 2 },
  ...PLACES.flatMap((p) => ['race', 'landing', 'pad'].map((what) => ({ id: `${what} ${p}`, what, world: p, cost: 1 }))), { id: 'sight', what: 'sight', cost: 1 }, { id: 'lamps', what: 'lamps', world: 'islands', cost: 1 }];

// ---- what came out: every number finite, a trace of it to hold two goes against each other, and what was come by
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
class Check {
  constructor() { this.bad = []; this.n = 0; this.seen = {}; this.trace = []; }
  num(what, ...v) { for (const x of v) { this.n++; this.trace.push(x); if (!Number.isFinite(x) && this.bad.length < 5) this.bad.push(`${what}: ${x}`); } }
  say(x) { this.n++; this.trace.push(x); }
  ok(what, v) { if (!v && this.bad.length < 5) this.bad.push(what); }
  saw(k, n = 1) { this.seen[k] = (this.seen[k] || 0) + n; }
}
const SEED = 0.3141592, dice = (seed = (SEED * 4294967296) >>> 0) => { let s = seed; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };
const as = (random, f) => { const was = Math.random; Math.random = random; try { return f(); } finally { Math.random = was; } };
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
  let W = null; if (c.world) { const { worldAt, nodeWorld } = await import('./node/world.mjs'), lazy = globalThis.SKY_LAYOUT_LAZY; if (c.what !== 'sounds') W = (await worldAt(c.world)).world; else { globalThis.SKY_LAYOUT_LAZY = false; try { W = (await nodeWorld(c.world, 'low')).world; } finally { if (lazy === undefined) delete globalThis.SKY_LAYOUT_LAZY; else globalThis.SKY_LAYOUT_LAZY = lazy; } } } // (the sounds go all over the place: its roads' chunks all made)
  const go = async () => { W?.reset(); const K = new Check(), need = await ({ sounds, motors, callouts, race, landing, pad, sight, lamps })[c.what](K, W, presets, c); return { K, need }; };
  const { K, need } = await go(), missing = Object.entries(need).filter(([k, n]) => !((K.seen[k] || 0) >= n)).map(([k, n]) => `${k} ${K.seen[k] || 0} of ${n}`), out = [];
  out.push({ name: `${c.id}: every number finite, nothing out of place`, ok: !K.bad.length && K.n > 0, why: K.bad.join('; ') || ` (${K.n} numbers)` });
  out.push({ name: `${c.id}: the script comes by what it is for`, ok: !missing.length, why: missing.length ? `not enough: ${missing.join(', ')}; ${JSON.stringify(K.seen)}` : ` (${JSON.stringify(K.seen)})` });
  if (['motors', 'race', 'landing', 'sight'].includes(c.what)) { const { K: Z } = await go(), a = JSON.stringify(K.trace); out.push({ name: `${c.id}: the same twice`, ok: a === JSON.stringify(Z.trace), why: `${K.trace.length} numbers, then ${Z.trace.length}` }); }
  return out;
}

// the living world (kern/heard.h through src/soundK.js Hears) played by the page's (src/worldsound.js). Its single sounds are events over the border (soundk); here: straight from its numbers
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

const ENGINE_CLIPS = ['eng_piston_idle', 'eng_piston_high', 'eng_radial_idle', 'eng_radial_high', 'eng_turboprop_ext', 'eng_jet_idle', 'eng_jet_high', 'eng_fan_idle', 'eng_rocket', 'eng_rotor_idle', 'eng_rotor_high'];
const WORLD_CLIPS = ['amb_airport', 'amb_town', 'amb_city', 'wind_high', 'wind_storm', 'amb_cowbells', 'rain_canopy', 'veh_road', 'amb_waterfall', 'amb_river', 'bird_flock', 'bird_gull', 'bird_crow', 'siren_1', 'siren_2', 'train_horn'];
async function sounds(K, W, presets, c) {
  const T = new Traffic(new Stage(), W, presets), was = { W: W.W, rain: W.rain, night: W.night }, b = new Ears(), pick = ['Cessna', 'Jet', 'Rocket', 'Heli', 'Boat', 'Car', 'Bike'], fly = [];
  for (const n of pick) { const d = presets.find((p) => p.name.toLowerCase().includes(n.toLowerCase())) || presets[fly.length * 3]; const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot); fly.push({ name: n, remote: { ac } }); }
  const B = new WorldSound(b), H = as(() => SEED, () => new Hears(W, T)), cam = V(), at = V(), g = (x, z) => Math.max(W.heightAt(x, z), W.waterLevel);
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
      if (f === 20) b.clips(WORLD_CLIPS.slice(0, 9)); if (f === 100) b.clips([...WORLD_CLIPS, ...ENGINE_CLIPS.slice(1)]); if (f === 400) b.clips(ENGINE_CLIPS); /* (they come in as they load) */
      if (f % 211 === 0) { const k = (f / 211) % 4; W.night = k === 1 || k === 3; W.W = { ...was.W, storm: k >= 2, wind: k === 2 ? 22 : 0, rain: k >= 2 ? 1.2 : 0 }; W.rain = { visible: k >= 2 }; } const cockpit = Math.floor(f / 160) % 2 === 1;
      if (f === 1500) { W.kern.H = {}; K.saw('its module made again'); WorldK.of(W); T.vehicles.K.answer; /* (looked at between the two: where the answers were is kept no longer than the module they are in, though the memory hasn't grown since) */ }
      T.vehicles.update(dt, cam); T.vehicles.K.fly(dt, cam); T.movers.step(dt, cam); T.stream(0, null, cam); fly.forEach((p, k) => { const ac = p.remote.ac, u = f * dt, away = [60, 300, 1200, 3000, 4200][(k + s) % 5]; ac.x.set(cam.x + Math.cos(k * 2 + u * 0.1) * away, cam.y + 30 * k, cam.z + Math.sin(k * 2 + u * 0.1) * away); ac.dead = (s + k) % 9 === 8; ac.root.visible = (s + k) % 11 !== 7;
        for (const e of ac.parts) if (e.engine) { const w = 0.5 + 0.5 * Math.sin(u * 0.7 + k); e.engine.rpm = w < 0.05 ? 0 : 500 + w * 2300; e.engine.spoolT = w; e.engine.burning = w > 0.4; e.alive = !((s + k) % 13 === 5); } });
      const L = fly.slice(s % 3, 3 + (s % 5)); now += dt; b.ctx.currentTime = now; b.shots.length = 0;
      as(() => { throw new Error('the page draws no chance of its own here'); }, () => worldFrame(H, B, b, cam, dt, L, cockpit));
      const at_ = `${f}, spot ${s % spots.length}`; B.voices.forEach((y, i) => { if (!y.on) return; const who = ['car', 'car', 'car', 'plane', 'plane', 'plane', 'fall', 'river'][i]; K.saw(who); K.num(`${who} at ${at_}`, y.pan.positionX.value, y.pan.positionY.value, y.pan.positionZ.value, y.dl.delayTime.value, y.air.frequency.value, y.out.gain.value, ...y.layers.flatMap((l) => [l.g.gain.value, l.src.playbackRate.value])); if (y.out.gain.value > 0.01) K.saw(`${who} heard`); });
      for (let k = 0; k < 7; k++) { const n = WORLD_CLIPS[k], y = B.beds[k]; if (!y) continue; K.num(`${n} at ${at_}`, y.g.gain.value, y.src.playbackRate.value); if (y.g.gain.value > 0.02) K.saw(n); }
      b.shots.forEach((y) => { K.saw(y[0].replace(/^(siren)_.$/, '$1')); K.num(`${y[0]} at ${at_}`, ...y.slice(1, 9)); });
    }
    B.dispose(); H.end();
  } finally { Object.assign(W, was); T.dispose(); }
  const each = { car: 500, 'car heard': 300, plane: 1000, 'plane heard': 500, amb_airport: 60, wind_high: 60, wind_storm: 300, rain_canopy: 200, bird_flock: 2, 'its module made again': 1 };
  return { ...each, ...{ nyc: { amb_city: 300, siren: 1, bird_crow: 2 }, lauterbrunnen: { fall: 300, 'fall heard': 200, amb_cowbells: 60, amb_town: 100, train_horn: 2, bird_crow: 2 }, islands: { bird_gull: 2, amb_town: 60 }, canyon: { bird_crow: 2, river: 100, 'river heard': 50 } }[c.world] };
}

// ---- engine voices: each kind through its gears, a jump, a wheelspin, a chop, a stop, a misfire's pitch
async function motors(K) {
  for (const kind of Object.keys(MOTOR)) {
    const b = new Ears(), w = { out: b.gain(0) }; makeMotor(b, w, kind); let speed = 0, last = 0; const nodes = Object.keys(w).filter((k) => w[k] instanceof Node);
    for (let f = 0; f < 2400; f++) {
      const t = f / 60, T = Math.floor(t / 2.5), dt = f % 97 === 0 ? 0.2 : 1 / 60, thr = [0, 1, 1, 1, 0.4, 0, 1, 0.95, 0.2, 1, 0, 1, 0.6, 1, 1, 0][T % 16], wheeled = !['outboard', 'inboard', 'jetski'].includes(kind); speed = Math.max(0, speed + (thr * 9 - 2 - speed * 0.08) * dt); b.ctx.currentTime += dt;
      const air = T % 16 === 7 || f % 311 < 5, spin = T % 16 === 2 ? 1.5 : 1, e = { rpm: T === 15 ? 0 : 900, spoolT: thr, vmax: T % 5 === 4 ? undefined : 55, bite: wheeled ? undefined : air ? 0.1 : 0.9, count: 1 }, s = { onGround: !air, groundSpeed: speed, wheelV: !wheeled ? null : T % 16 === 12 ? 0 : speed * spin, surface: T % 3 ? 'water' : 'runway' }; w.rateMul = T % 7 === 3 ? 0.9 : undefined; b.shots.length = 0;
      motorFrame(b, w, kind, e, s, 1.3);
      for (const k of nodes) for (const p of ['gain', 'frequency']) if (w[k][p]) K.num(`${kind} ${k}.${p} at ${f}`, w[k][p].value);
      b.shots.forEach((x) => { K.saw('pops'); K.num(`${kind} pop at ${f}`, ...x.filter((q) => typeof q === 'number')); });
      const fire = w.o1.frequency.value; if (f && thr > 0.9 && wheeled && fire < last * 0.93) K.saw('change up'); last = fire; if (w.out.gain.value === 0) K.saw('stopped'); else K.saw('running');
    }
  }
  return { pops: 20, 'change up': 5, running: 5000, stopped: 100 };
}

// ---- callouts: every stock vehicle through a take-off, a climb, dives, an approach with its wheels up, a stall and steep banks
async function callouts(K, W, presets) {
  const g = (x, z) => Math.max(W.heightAt(x, z), W.waterLevel);
  for (const d of presets) {
    const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), b = new Ears(), all = ['pullup', 'stall', 'sinkrate', 'gear', 'bank', 'rotate', 'posrate', 'smooth', 'firm', 100, 50, 40, 30, 20, 10].map((n) => `vo_${n}`); b.clips(all.slice(0, 13));
    ac.onGround = true; ac.x.set(-900, 0, 700); const B = new Voice(b, ac); if (ac.isRocket || d.name.length % 3 === 0) ac.mass = 30000; let y = 3, vy = 0; const low = -Math.min(0, ac.extent(true, true).min.y - ac.com.y);
    // (a leg: seconds, forward speed, sink or climb, then what of it)
    const legs = [[2, 0, 0, { ground: 1 }], [4, 60, 0, { ground: 1, thr: 1 }], [4, 70, 4, {}], [14, 80, 12, {}], [6, 80, -7, {}], [9, 80, -14, { up: 1 }], [3, 80, 30, {}], [6, 50, 5, { stall: 1, bank: 1 }], [20, 40, -5.2, { up: 1 }], [2, 30, 0, { ground: 1 }], [3, 3, 0, { ground: 1 }], [3, 70, 0, { ground: 1, thr: 1 }], [14, 60, 5, { bank: 1 }], [24, 60, -2.4, {}], [2, 60, 0, { dead: 1 }], [3, 60, -9, {}]];
    let f = 0; for (const [i, [secs, V_, climb, o]] of legs.entries()) for (let k = 0; k < secs * 30; k++, f++) {
      const dt = 1 / 30; vy = climb; ac.x.x += V_ * dt * 0.4; const floor = g(ac.x.x, ac.x.z); y = o.ground ? low : Math.max(low + 0.2, y + vy * dt); ac.x.y = floor + y; ac.v.set(V_, vy, 0); ac.airspeed = V_; ac.onGround = !!o.ground; ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: o.thr ?? 0.3, rev: 0, hand: 0 }); ac.stalled = !!o.stall; ac.gearDown = !o.up; ac.dead = !!o.dead; ac.wrecked = false; ac.q.setFromAxisAngle(V(0, 0, -1), o.bank ? 1.1 : 0.1);
      if (f === 900) b.clips(all); b.callouts = !(i === 7 && k < 20); if (f === 1300) W.kern.H = {};
      if (o.ground && k === 0) B.landing([1, 2.5, 4][i % 3]); B.update(W, dt); for (const s of b.said) { K.saw(s); K.say(s); K.ok(`${d.name} says ${s}, which it was not given`, b.buffers[s]); } b.said.length = 0;
    }
  }
  return { vo_pullup: 5, vo_stall: 2, vo_sinkrate: 3, vo_gear: 1, vo_bank: 1, vo_rotate: 2, vo_posrate: 2, vo_smooth: 1, vo_firm: 1, vo_100: 1, vo_50: 1, vo_40: 1, vo_30: 1, vo_20: 1, vo_10: 1 };
}

// ---- the ring race: in every place and at every realism, its rings flown through, missed, flown from behind, and waited at through the countdown
const some = (presets, ...names) => names.map((n) => presets.find((p) => p.name.toLowerCase().includes(n)) || presets[0]);
const at = async (f) => { const was = performance.now; let t = 1000; performance.now = () => t; try { return await f((v) => { t = v; }); } finally { performance.now = was; } }; // (the clock both see)
async function race(K, W, presets) {
  await at((clock) => { for (const [i, d] of some(presets, 'cessna', 'jumbo', 'rocket').entries()) {
    const how = ['arcade', 'pilot', 'sim'][i], ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), B = new RingRace(W, ac, how), b = [], dt = 1 / 30; let f = 0; K.num('radius', B.R);
    B.rings.forEach((r, k) => K.num(`ring ${k}`, r.p.x, r.p.y, r.p.z, r.n.x, r.n.y, r.n.z));
    const go = (p, fast = 40) => {
      f++; clock(1000 + f * 33.3); ac.x.copy(p); ac.airspeed = fast; b.length = 0; B.update(dt, ac, b); if (f === 200) { W.kern.H = {}; K.saw('its module made again'); }
      for (const e of b) { K.saw(e.type); K.say(e.type); } K.num(`at ${f}, the ring and the clock`, B.idx, B.time); K.say(`${B.done} ${B.hud()}`); const t = B.target(); if (t) K.num(`at ${f}, target`, t.x, t.y, t.z);
    };
    const still = V(0, W.loc.rwyH, 0); if (i < 2) for (let k = 0; k < 130; k++) go(still, i ? 0 : k > 40 ? 20 : 0); const u = V(), w = V();
    B.rings.forEach((r, k) => { u.set(r.n.z, 0, -r.n.x); const pass = (off, from = -30, to = 30) => { const s = Math.sign(to - from) * 6; for (let q = from; s > 0 ? q <= to : q >= to; q += s) go(w.copy(r.p).addScaledVector(r.n, q + 0.5).addScaledVector(u, off)); }; if (k % 4 === 1) { pass(B.R + 2.2); K.saw(B.idx === k ? 'missed' : 'hit'); } if (k % 4 === 2) { go(w.copy(r.p).addScaledVector(r.n, 30).addScaledVector(u, 400)); pass(0, 30, -30); K.saw(B.idx === k ? 'backwards' : 'hit'); } pass(k % 3 ? B.R + 1.8 : 0); });
    go(still); B.dispose();
  } }); return { count: 8, ring: 36, raceDone: 3, missed: 9, backwards: 9, 'its module made again': 2 };
}

// ---- the landing challenge: soft and hard, long and short, off the runway, from either end, with bits gone, a crash
async function landing(K, W, presets) {
  const ac = new Aircraft(JSON.parse(JSON.stringify(some(presets, 'cessna')[0])), REALISM.pilot), L = W.runway.len, R = dice(77), rw = W.runways || [W.runway];
  for (let n = 0; n < 160; n++) {
    const side = n % 2 ? -1 : 1, rx = rw[n % rw.length]?.x || 0, B = new LandingChallenge(W, side, rx, '09'), b = [], crash = n % 9 === 4, x = rx + (R() - 0.5) * [10, 40, 120][n % 3], z = side * (L / 2 - 380 + (R() - 0.5) * [100, 1200, L * 2.2][(n >> 1) % 3]), vs = R() * [1, 4, 8][n % 3]; ac.stats.partsLost = n % 5 === 3 ? 2 : 0; ac.wrecked = false;
    for (let f = 0; f < 40; f++) {
      ac.x.set(x + f * 0.1, W.loc.rwyH + (f < 10 ? 10 - f : 0), z - side * f); ac.onGround = f >= 10 && f !== 20; ac.v.set(0, 0, f < 25 ? -30 : n % 7 === 6 ? 2.5 : 1.2); ac.events.length = 0; if (f === 10 || f === 21) ac.events.push({ type: 'bump' }, { type: 'landing', vs: f === 10 ? vs : 9 }); if (crash && f === (n % 2 ? 5 : 15)) ac.wrecked = true; if (f === 12 && n % 40 === 0) W.kern.H = {};
      b.length = 0; B.update(1 / 30, ac, b); const w = `landing ${n} at ${f}`;
      for (const e of b) { for (const k in e) if (typeof e[k] === 'number') K.num(`${w} ${k}`, e[k]); K.say(Object.keys(e).join()); K.saw(e.crashed ? 'crashed' : e.onRwy ? 'on the runway' : 'off it'); if (e.parts) K.saw('in bits'); if (e.score > 700) K.saw('good'); }
      K.say(`${B.done} ${B.score} ${B.hud()}`); const t = B.target(); if (t) K.num(`${w} target`, t.x, t.y, t.z);
    }
    if (!B.done) K.saw('never stopped'); B.dispose();
  }
  ac.wrecked = false; ac.stats.partsLost = 0; return { crashed: 10, 'on the runway': 40, 'off it': 10, 'in bits': 10, good: 5, 'never stopped': 5 };
}

// (the g its people feel, made up here: the old ones read ac._crewG, today's its people's own)
const feels = (ac) => { ac.built = { aboard: { get felt() { return ac._crewG?.f ?? null; } }, end() {} }; };
// the haze as the game has it: what it makes of the g (sightK.js) drawn by the page's two layers (gvision.js)
const through = (host) => { const s = new GSight(), v = new GVision(host), step = s.step.bind(s); s.step = (...a) => { step(...a); v.draw(s.look()); }; s.layers = v.layers; s.dispose = () => { v.dispose(); s.end(); }; return s; };

// ---- what heavy g does to sight: pulls, pushes and spikes, with a suit and without, from every kind of seat, looked at and not
async function sight(K, W, presets) {
  const host = document.createElement('div'), [d] = some(presets, 'cessna'), ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), B = through(host), R = dice(5); feels(ac);
  for (let g = -6; g < 12; g += 0.07) for (const suit of [false, true]) K.num(`${g} g heads for`, gTarget(g, suit));
  const same = (w) => { K.num(`${w} g`, B.g); K.say(B.shown); for (const k of ['grey', 'red']) { K.num(`${w} ${k}`, B[k]); K.ok(`${w}: ${k} ${B[k]}`, B[k] >= 0 && B[k] <= 1); if (B[k] > 0.3) K.saw(k); if (B[k] > 0.75) K.saw(`${k} out`); for (const q of 'ash') K.num(`${w} ${k} ${q}`, +B.layers[k][q]); } };
  for (let f = 0; f < 6000; f++) {
    const q = Math.floor(f / 150), g = [1, 7, 9, -3, 5, 1, 20, -6, 0, 4.2][q % 10] + Math.sin(f * 0.05) * 0.4, dt = f % 97 === 0 ? 0 : 0.01 + R() * 0.03, show = q % 7 !== 3; ac.q.set(R() - 0.5, R() - 0.5, R() - 0.5, R() + 0.2).normalize(); const up = V(R() * 0.3, 1, R() * 0.5), st = q % 4 === 3 ? null : { kind: ['jet', 'prop', 'space', 'heli'][q % 4], up: q % 5 === 4 ? undefined : up };
    ac._crewG = q % 11 === 10 ? null : { f: V(0, g, 0).applyQuaternion(ac.q).add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.2)) }; ac.dead = q % 13 === 12; if (f % 500 === 499) B.grey = B.red = 0; B.update(dt, ac, st, show); same(`at ${f}`); if (!show) K.saw('looked away');
  }
  ac.dead = false; B.dispose(); return { grey: 500, 'grey out': 100, red: 200, 'red out': 50, 'looked away': 500 };
}

// ---- the running lights: every stock vehicle's, by day and night and in fog, its gear up and down, high and low, parts gone, wrecked; a hand-made set
async function lamps(K, W, presets) {
  const was = [NAV_U.night.value, NAV_U.fogK.value], g = (x, z) => W.groundAt(x, z).h, R = dice(9), sky = (night, fog) => { NAV_U.night.value = night; NAV_U.fogK.value = fog; };
  const same = (w, B) => {
    for (let i = 0; i < B.on.length; i++) K.num(`${w} lamp ${i}`, B.on[i]); K.num(`${w} land`, B.land); if (B.land > 0.01 && B.land < 0.99) K.saw('coming up');
    B.beams.forEach((c, i) => { if (c.visible) { K.saw('beam'); K.num(`${w} beam ${i}`, c.k, ...c.m.elements, c.col.r, c.col.g, c.col.b); } }); if (B.spot?.intensity > 0) { K.saw('spot'); K.num(`${w} spot`, B.spot.intensity, B.spot.pos.x, B.spot.pos.y, B.spot.pos.z); }
  }, made = (w, B) => { K.num(`${w} made`, ...B.at, ...B.col, ...B.lam); };
  HEADLESS.on = false; try {
    for (const d of presets) {
      const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), spot = d.name.length % 3 !== 0, B = aircraftLights(ac, { spot, phase: 0.3 }); K.saw(B.kind); made(d.name, B);
      for (let f = 0; f < 420; f++) {
        const q = Math.floor(f / 30), dt = 0.02 + R() * 0.05; ac.x.set(400 + f, 0, -300 - f * 2); ac.x.y = g(ac.x.x, ac.x.z) + [3, 100, 290, 310, 900, 900, 900][q % 7]; ac.gearDown = q % 3 !== 1; sky([0, 0.2, 0.6, 1][q % 4], [0, 2.7e-5, 6e-5, 3e-4][(q >> 1) % 4]); if (q > 9) for (const l of B.lights) if (l.part >= 0 && l.part % 2) { const p = ac.parts.find((p) => p.i === l.part); if (p) { p.alive = false; K.saw('gone'); } } ac.dead = q === 12; if (f === 200 && d === presets[3]) W.kern.H = {};
        updateAircraftLights(B, dt, { world: W, groundAt: (x, z) => W.groundAt(x, z) }); same(`${d.name} at ${f}`, B);
      }
      B.dispose(); ac.built?.end();
    }
  } finally { HEADLESS.on = true; }
  const L = heliLamps({ side: 1.45, top: [0, 1.25, 1.2], belly: [0, -1.45, 0], tail: [0, 0.5, 6], nose: [0, -0.9, -2] }), B = new NavLights(new THREE.Group(), L, { phase: 0.5 }); made('hand-made', B);
  for (let f = 0; f < 300; f++) { const o = { land: f % 100 < 50 ? 1 : 0, dead: f % 170 > 150, night: f % 3 ? 1 : 0.4 }; if (f % 90 > 80) delete o.land; if (f % 7 === 0) delete o.night; B.update(0.05, o); same(`hand-made at ${f}`, B); } B.dispose();
  [NAV_U.night.value, NAV_U.fogK.value] = was; return { plane: 5, heli: 1, car: 1, bike: 1, beam: 500, spot: 300, 'coming up': 500, gone: 5 };
}

// ---- the launch pad: what's solid of it, felt for all over; launches slow and fast, the arm, the steam; its stand made anew for another vehicle, and taken away
async function pad(K, W, presets) {
  const was = W.pad, R = dice(3); W.pad = null; try {
    const B = as(() => SEED, () => new LaunchPad(W)); K.num('the pad', B.x, B.z, B.yaw, B.top, B.floorY); W.pad = B; const p = V();
    const feel = (w, n) => { for (let k = 0; k < n; k++) {
      const s = k % 3 ? null : B.solids[Math.floor(R() * B.solids.length)], T = !(k % 5) && B.tower, [lx, lz] = T ? [T.lx + (R() - 0.5) * 4 * T.hw, T.lz + (R() - 0.5) * 4 * T.hw] : s ? [s.lx + (R() - 0.5) * 3 * s.r, s.lz + (R() - 0.5) * 3 * s.r] : [(R() - 0.5) * 140, (R() - 0.5) * 140]; B.toWorld(lx, lz, p); p.y = B.top - 4 + R() * (T ? T.top - B.top + 6 : s ? s.y1 - B.top + 8 : 60);
      if (W.treeHit(p, false) === 2) K.saw(T ? 'tower' : 'solid'); } };
    feel('bare', 3000); const tall = presets.filter((d) => analyze(d)?.vertical);
    for (const [i, [d, fit]] of [[tall[0], null], [tall.at(-1), STOCK_FIT], [tall[0], null]].entries()) {
      B.setStand(JSON.parse(JSON.stringify(d)), fit); if (!B.stand) continue; K.saw('stand'); feel(d.name, 3000); if (i === 1) W.kern.H = {};
      for (let f = 0; f < 240; f++) { const dt = 0.01 + R() * 0.04, go = f < 40 ? 0 : i === 2 ? 0.3 : Math.min(1, (f - 40) / 60), h = Math.max(0, f - 120) * 0.9, b = [], ear = f % 50 === 49 ? null : { puff: (at, v, o) => b.push([at.x, at.y, at.z, v.x, v.y, v.z, ...o.color, o.s0, o.s1, o.life, o.a, o.drag, o.grav]) };
        if (i) B.update(dt, go, h, ear, f > 20); else B.update(dt, go, h, ear); K.num(`${d.name} arm at ${f}`, B.arm.rotation.y); K.saw(B.armClear ? 'clear' : 'held'); for (const x of b) { K.saw('puff'); K.num(`${d.name} puff at ${f}`, ...x); } }
    }
    B.setStand(null); feel('its stand gone', 1000); W.group.remove(B.group);
  } finally { W.pad = was; } return { tower: 50, solid: 300, stand: 3, puff: 300, clear: 100, held: 60 };
}

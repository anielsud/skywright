// Node suite: what a flight sounds like, as the game now works it out (kern/sound.h, src/soundK.js, over the border, src/audio.js) against the JavaScript it was (tools/test/ref/sound/), into a
// stand-in audio context that writes down every call: the same scripted flights of each kind of vehicle and one on foot, the same chance, every call the same every frame. Then with the border
// late: the same calls that many frames later, none lost or doubled however they come. Then what goes wrong in a page (no audio yet, hidden, a flight ended with its loops on), the engines' catch
// times against their recordings' real lengths, and the lists the two sides name sounds by.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Stage } from '../../src/place.js';
import { Traffic } from '../../src/traffic.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Effects } from '../../src/effects.js';
import { OldHits } from './ref/hits.js';
import { makeLink } from '../../src/link.js';
import { linkWasm } from '../../src/linkWasm.js';
import { late } from '../../src/linkLate.js';
import { OldPlay as PlayK, OldSounds, soundOf, engineKinds, SURFS, GEARS } from './ref/stepParts.js';
import { Sounds } from '../../src/soundK.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { Audio } from '../../src/audio.js';
import { CLIPS, VOICES, SPACES, PLAYS } from '../../src/soundClips.js';
import { Audio as OldAudio, ENG_SEQ as OLD_SEQ } from './ref/sound/audio.js';
import { WorldSound as OldWorld } from './ref/sound/worldsound.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['kern/sound.h', 'kern/engines.h', 'kern/border/sound.h', 'kern/heard.h', 'src/audio.js', 'src/soundK.js', 'src/soundClips.js', 'src/worldsound.js', 'src/motorSound.js', 'src/playK.js', 'tools/test/soundk.js'] };

// ---- the recordings: how long each is (Ogg Opus: the last page's sample count less the pre-skip, at 48 kHz)
const lengths = new Map();
function seconds(name) {
  if (lengths.has(name)) return lengths.get(name); const b = readFileSync(`${REPO}assets/sfx/${name}.ogg`), head = b.indexOf('OpusHead'), last = b.lastIndexOf('OggS');
  const s = (Number(b.readBigUInt64LE(last + 6)) - b.readUInt16LE(head + 10)) / 48000; lengths.set(name, s); return s;
}

// ---- an audio context that plays nothing and writes down every call
const CLOCK = { now: 0 }; let LOG = null; // (this frame's: { calls: Set of params and nodes called, sources: started })
class Param {
  constructor(v = 0) { this.v = v; this.calls = []; this.stamp = null; }
  get value() { return this.v; } set value(v) { this.v = v; this.note('value', v); }
  note(...c) { if (!LOG) return; if (this.stamp !== LOG) { this.stamp = LOG; this.calls = []; LOG.params.push(this); } const was = this.calls.at(-1); if (!(c[0] === 'value' && was?.[0] === 'value' && was[1] === c[1])) this.calls.push(c); }
  setTargetAtTime(v, t, tc) { this.v = v; this.note('to', v, t - CLOCK.now, tc); } setValueAtTime(v, t) { this.v = v; this.note('at', v, t - CLOCK.now); }
  linearRampToValueAtTime(v, t) { this.note('line', v, t - CLOCK.now); } exponentialRampToValueAtTime(v, t) { this.note('exp', v, t - CLOCK.now); } cancelScheduledValues(t) { this.note('cancel', t - CLOCK.now); }
}
const PARAMS = { gain: ['gain'], biquad: ['frequency', 'Q', 'gain', 'detune'], convolver: [], compressor: ['threshold', 'knee', 'ratio', 'attack', 'release'], analyser: [], source: ['playbackRate', 'detune'], osc: ['frequency', 'detune'], shaper: [], delay: ['delayTime'], listener: [], end: [],
  panner: ['positionX', 'positionY', 'positionZ'] };
class Node {
  constructor(kind) { this.kind = kind; this.to = null; for (const p of PARAMS[kind]) this[p] = new Param(p === 'playbackRate' ? 1 : 0); }
  connect(to) { this.to ||= to; return to; } disconnect() { this.off = true; }
  start(t = 0) { if (LOG) { this.t0 = t ? t - CLOCK.now : 0; LOG.sources.push(this); } } stop(t) { if (t === undefined) { if (LOG) LOG.stops.push(this); } else this.t1 = t - CLOCK.now; }
  setPeriodicWave() { this.type = 'periodic'; } getFloatTimeDomainData() {}
}
class Ctx {
  constructor() {
    this.state = 'running'; this.sampleRate = 100; this.destination = new Node('end'); const L = (this.listener = new Node('listener')); for (const a of ['position', 'forward', 'up']) for (const c of 'XYZ') L[a + c] = new Param();
  }
  get currentTime() { return CLOCK.now; } resume() { this.state = 'running'; }
  createGain() { return new Node('gain'); } createBiquadFilter() { return new Node('biquad'); } createConvolver() { return new Node('convolver'); } createDynamicsCompressor() { return new Node('compressor'); }
  createAnalyser() { return new Node('analyser'); } createBufferSource() { return new Node('source'); } createOscillator() { return new Node('osc'); } createWaveShaper() { return new Node('shaper'); }
  createDelay() { return new Node('delay'); } createPanner() { return new Node('panner'); } createPeriodicWave() { return {}; }
  createMediaElementSource() { return new Node('source'); }
  createBuffer(channels, n, sampleRate) { const d = Array.from({ length: channels }, () => new Float32Array(n)); return { duration: n / sampleRate, getChannelData: (c) => d[c] }; }
}
// an audio with every clip `clips` loaded, its nodes made
function started(audio, clips = CLIPS) {
  audio.init(); for (const n of clips) if (n) audio.buffers[n] = { name: n, duration: seconds(n) }; audio.samplesLoading = false;
  audio.trk = Object.fromEntries(['hangar', 'cruise', 'mission'].map((k) => [k, { el: { play: async () => {}, pause() {} }, g: audio.gain(0), on: false, level: 0 }])); return audio;
}

// ---- what a frame's calls were, so that two can be held against each other: every node an audio holds on to by its name there, and what starts and stops
function named(audio, world) {
  const names = new Map(), seen = new Set(), walk = (v, path) => {
    if (!v || typeof v !== 'object' || seen.has(v)) return; seen.add(v);
    if (v instanceof Node) { if (!names.has(v)) { names.set(v, path); for (const p in v) if (v[p] instanceof Param) names.set(v[p], `${path}.${p}`); } return; }
    if (![Object, Array].includes(v.constructor) && !['Audio', 'WorldSound', 'Spot'].includes(v.constructor.name)) return;
    for (const k in v) if (!['ctx', 'buffers', 'link', 'here', 'waiting', 'A', 'traffic', 'S', 'others'].includes(k) && !(v.constructor.name === 'WorldSound' && k === 'world') && !(path === '' && k === 'world' && world)) walk(v[k], path ? `${path}.${k}` : k);
  };
  walk(audio, ''); if (world) walk(world, 'world'); return names;
}
const num = (x) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x);
function frameLog(audio, world, log) {
  const names = named(audio, world), params = {}, loose = [], sources = [];
  const chain = (n) => {
    const out = []; for (let q = n.to; q; q = q.to) {
      if (q instanceof Param) { out.push('into a param'); break; } if (names.has(q)) { out.push(names.get(q)); break; } if (q.kind === 'end') break;
      const d = [q.kind]; if (q.type) d.push(q.type); for (const p of PARAMS[q.kind]) { d.push(q[p].v); if (q[p].stamp === log) d.push(q[p].calls); } if (q.kind === 'panner') d.push(q.refDistance, q.rolloffFactor); out.push(d);
    }
    return out;
  };
  for (const s of log.sources) sources.push([s.kind === 'osc' ? s.type : s.buffer?.name || (s.buffer === audio.brown ? 'brown' : s.buffer === audio.crackle ? 'crackle' : 'white'), !!s.loop, s.kind === 'osc' ? '' : s.playbackRate.v, s.loop ? 0 : s.t0, s.t1 ?? null,
    PARAMS[s.kind].map((p) => (s[p].stamp === log ? s[p].calls.filter((c) => c[0] !== 'value') : null)), chain(s)]);
  const used = new Set(); for (const s of log.sources) for (let q = s; q && !(q instanceof Param) && !names.has(q); q = q.to) for (const p of PARAMS[q.kind]) used.add(q[p]);
  for (const p of log.params) { const n = names.get(p); if (n) params[n] = p.calls; else if (!used.has(p)) { const c = p.calls.filter((x) => x[0] !== 'value'); if (c.length) loose.push(c); } }
  const set = {}; for (const [q, n] of names) if (q instanceof Node && q.kind === 'panner') set[n] = [q.refDistance, q.rolloffFactor]; // (what isn't a param, on the nodes it holds)
  return { params, set, sources: sorted(sources), loose: sorted(loose), stops: sorted(log.stops.map((s) => [s.kind, s.buffer?.name || s.type || ''])) };
}
const key = (x) => JSON.stringify(x, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)), sorted = (L) => L.map((x) => [key(x), x]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[1]);
// -> where they differ (numbers to float32's worth), or ''
function differ(a, b, at) {
  if (typeof a === 'number' && typeof b === 'number') return a === b || (a !== a && b !== b) || Math.abs(a - b) <= 1e-5 + 1e-6 * Math.abs(a) ? '' : `${at}: ${b}, not ${a}`;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b ? '' : `${at}: ${JSON.stringify(b)}, not ${JSON.stringify(a)}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = differ(a[k], b[k], `${at}.${k}`); if (d) return d.slice(0, 400); }
  return '';
}

// ---- the flights: each its vehicle, how it starts, what the pilot does in frame i; must: what has to have been heard (or it tested nothing)
const DT = [1 / 60, 1 / 60, 0.022, 0.07, 0.1, 1 / 120], on = (o) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, gas: 0, rev: 0, hand: 0, brake: 0, ...o }), wave = (i, a, b) => Math.sin(i / a) * b;
// started from the runway, opened up, flown, throttled shut and parked till the engines stop, and started again
const propeller = (i) => on({ throttle: i < 30 ? 0 : i < 700 ? (i % 260 < 200 ? 1 : 0.2) : 0, pitch: i > 260 && i < 420 ? 0.35 : wave(i, 40, 0.1), roll: i > 420 && i < 640 ? wave(i, 50, 0.6) : 0, brake: i >= 700 ? 1 : 0 });
const parked = { at: 800, again: 1150 };
const RUNS = [
  { id: 'a piston plane', car: 'Kestrel', world: 'islands', n: 1300, c: (i) => (i < 800 ? propeller(i) : on({ throttle: i > 1150 ? 1 : 0, brake: 1 })), stopAt: parked, must: ['eng_start_piston', 'eng_stop_piston', 'eng_piston_idle', 'bump', 'wind_ext'] },
  { id: 'a radial plane', car: 'Tempest', world: 'lauterbrunnen', n: 1100, c: propeller, stopAt: parked, must: ['eng_start_piston', 'eng_radial_high'] },
  { id: 'a turboprop with jets', car: 'Centipede', world: 'canyon', n: 900, c: propeller, must: ['eng_spool', 'eng_turboprop_ext'] },
  { id: 'an airliner', car: 'Jumbo', world: 'islands', n: 900, air: true, c: (i) => on({ throttle: i < 450 ? 1 : 0.1, pitch: wave(i, 60, 0.3), roll: wave(i, 90, 0.4) }), must: ['eng_fan_idle', 'eng_jet_high'] },
  { id: 'a fighter', car: 'Viper', world: 'canyon', n: 900, c: (i) => on({ throttle: i < 20 ? 0 : 1, pitch: i > 500 ? wave(i, 25, 0.9) : i > 380 ? 0.3 : 0 }), must: ['eng_start_jet', 'eng_jet_ab'] },
  { id: 'a helicopter', car: 'Dragonfly', world: 'islands', n: 900, c: (i) => on({ throttle: i > 30 ? 0.8 : 0, pitch: i > 400 ? -0.2 : 0, roll: i > 400 ? wave(i, 60, 0.3) : 0, yaw: wave(i, 80, 0.3) }), must: ['eng_rotor_idle', 'periodic'] },
  { id: 'a rocket', car: 'Rocket', world: 'islands', n: 700, pad: true, c: (i) => on({ throttle: i > 60 ? 1 : 0, pitch: i > 500 ? 0.2 : 0 }), must: ['eng_rocket'] },
  { id: 'a car', car: 'Dune Buggy', world: 'nyc', n: 900, c: (i) => on({ gas: i < 30 || i % 300 > 240 ? 0 : 1, rev: i % 300 > 260 ? 1 : 0, roll: wave(i, 50, 0.9), hand: i % 200 > 185 ? 1 : 0 }), must: ['periodic', 'roll_runway'] },
  { id: 'a bike', car: 'Dirt Bike', world: 'canyon', n: 700, c: (i) => on({ gas: i < 20 ? 0 : i % 250 < 200 ? 1 : 0, roll: wave(i, 60, 0.3) }), must: ['periodic', 'roll_'] },
  { id: 'a boat', car: 'Speedboat', world: 'islands', n: 700, water: true, c: (i) => on({ gas: i < 20 ? 0 : i % 300 < 240 ? 1 : 0, roll: wave(i, 70, 0.5) }), must: ['periodic', 'wind_ext'] },
  { id: 'on foot', car: 'Kestrel', world: 'lauterbrunnen', n: 700, foot: true, c: () => on({}), must: ['amb_', 'brown'] },
];
const LATE = ['a piston plane', 'a car', 'a helicopter'];
export const cases = () => [...RUNS.map((r) => ({ id: r.id, run: r.id, world: r.world, cost: 4 })), ...RUNS.filter((r) => LATE.includes(r.id)).map((r) => ({ id: `${r.id}, the border late`, run: r.id, late: true, world: r.world, cost: 6 })),
  { id: 'lists and catch times', what: 'lists', cost: 1 }, { id: 'a page that goes wrong', what: 'traps', world: 'islands', cost: 4 }];

// what happens besides the flying, at these frames (the same told to both): [frame, what, ..]
const SCRIPT = [[60, 'play', 'warn'], [90, 'play', 'gear'], [110, 'play', 'flaps'], [130, 'thunder', 0.8, 1.5], [150, 'strain'], [170, 'hit', { power: 0.9, material: 'metal' }], [180, 'hit', { power: 0.3, material: 'wood', glass: true }], [200, 'hit', { power: 0.7, material: 'glass' }], [210, 'hit', { power: 0.6 }],
  [220, 'hit', { material: 'fuel' }], [230, 'collapse', { size: 20 }], [240, 'collapse', { size: 60 }], [270, 'collapse', { size: 30, phase: 'end' }], [280, 'mission', 'count', 3], [300, 'mission', 'count', 1], [320, 'mission', 'go'], [340, 'mission', 'checkpoint', 3, 12], [360, 'mission', 'checkpoint', 12, 12], [380, 'mission', 'win'],
  [400, 'record'], [430, 'mission', 'ok'], [450, 'mission', 'fail'], [460, 'boom'], [480, 'play', 'explosion', 1, true], [490, 'play', 'step', 0.8, true], [500, 'play', 'chirp', 1.2], [510, 'play', 'splash', 1, true], [520, 'play', 'thunder', 1], [530, 'play', 'bird', 1, true], [540, 'play', 'ring'], [550, 'play', 'rocket', 1, true],
  [560, 'play', 'glass', 1, true], [570, 'play', 'crack', 1.5, true], [580, 'play', 'impact', 2, true], [590, 'play', 'impact', 0.3], [600, 'play', 'click'], [605, 'play', 'place'], [610, 'play', 'rotate']];

const seeded = (seed) => { let s = (seed * 4294967296) >>> 0; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }, SEED = 0.3141592;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---- the flight itself, flown once and taped: what the game has each frame for the mixer (play.h Heard and Voice, what happened) and for the old code; and the traffic left standing about it, so
// that every way of hearing it is given exactly the same
async function fly(r, design, o) {
  const { worldAt } = await import('./node/world.mjs'), { world, env } = await worldAt(r.world), was = Math.random; Math.random = () => 0.5;
  for (const M of [WorldK.of(world), noWorld()]) M.E.rdChance(77); // (C++'s own chance, from the same start whatever ran before: which loops are on at the end hangs on it)
  try {
    world.setWeather('clear'); world.setTime(11); world.night = false; world.reset(); world.t = 0; OldHits.of(world).reset(); /* (as worldAt made it) */ world.gust.set(0, 0, 0); world.gustT.set(0, 0, 0);
    const ac = new Aircraft(structuredClone(design), REALISM.arcade), T = new Traffic(new Stage(), world, o.presets), effects = new Effects({ flash: false, world });
    if (r.water) { const P = world.waterParks.start; ac.spawn(env, P.at(0), P.heading); } else if (r.pad) { world.pad.setStand(ac.design); const P = world.pad.spawnPose(); ac.spawn(env, P.origin, P.heading, { pitch: Math.PI / 2 }); ac.q.copy(P.q); ac.x.copy(ac.com).applyQuaternion(P.q).add(P.origin); ac.rest(env); }
    else if (r.air) ac.spawn(env, V(0, 0, 900), 0, { air: true, alt: 300, speed: 110 }); else { const R = world.runway; ac.spawn(env, V(R.x, 0, R.len / 2 - 60), 0); }
    const K = new PlayK({ world, ac, effects, traffic: T, running: !!r.air }); if (r.pad) { world.pad.N[1] = 1; K.clamp(); }
    const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1e5), frames = [], kinds = engineKinds(ac), start = ac.x.clone().add(V(6, 4, 25)); cam.position.copy(start); cam.lookAt(ac.x);
    for (let i = 0; i < r.n; i++) {
      const dt = o.even ? 1 / 30 : DT[(i * 7 + (i >> 3)) % 6], C = r.c(i), events = [];
      const played = (L) => { for (const { kind, a } of L) if (kind === 'sound') events.push(['play', ...soundOf(a)]); else if (kind === 'engineoff') events.push(['stop', kinds]); else if (kind === 'engineon') events.push(['start', kinds]); };
      if (!r.foot) {
        if (i > 300 && i < 560) for (const p of ac.parts) if (p.engine) p.dmg = Math.max(p.dmg, p.hp * 0.8); // (misfires, smoke, a fire)
        const L = K.fly(dt, C, env, { high: world.towns.tall || world.destruct.tops, arm: world.pad?.armClear, warns: true, sound: true }); ac.happened(L); played(L);
        for (const e of ac.events) { if (e.type === 'gear') events.push(['play', 'gear']); if (e.type === 'rocket') events.push(['play', 'rocket']); } ac.events.length = 0; (world.stunts || world.waterParks)?.K.said(L, ac);
      } else if (i % 24 === 0) events.push(['play', 'step', 0.7, V(ac.x.x + 3, ac.x.y, ac.x.z + 2)]);
      const before = events.length, out_ = i % 200 < 120; cam.position.copy(ac.x).add(out_ ? V(6, 4, 25) : V(0, 1.5, 0.5)); if (r.foot) cam.position.set(ac.x.x + 40 + i * 0.3, ac.x.y + 2, ac.x.z + 15); cam.lookAt(ac.x.x, ac.x.y, ac.x.z - 4);
      K.over(false); const L = K.listen(dt, cam.position, V(), !r.foot && !out_); if (!r.foot) played(L); const M = K.look();
      frames.push({ dt, events, before, hear: M.hear.slice(), voices: M.voices.slice(), S: K.sounds, high: K.high, agl: K.agl, water: K.water, at: ac.x.clone(), fwd: ac.forward.clone(), g: ac.g, airspeed: ac.airspeed || 0, stalled: ac.stalled, dead: ac.dead, pos: cam.position.clone(), q: cam.quaternion.clone(), outside: out_ });
    }
    K.end(); effects.dispose(); ac.end();
    return { r, world, T, design, frames, start };
  } finally { Math.random = was; }
}

// ---- the tape, heard one way. how: 'old', or the frames the border is late; o.noInit, o.at(i, T): a page's troubles -> a log a frame
async function hear(tape, how, o = {}) {
  const { r, world, T, design, frames } = tape, timers = [], real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, random: Math.random, now: performance.now, window: globalThis.window, fetch: globalThis.fetch }, W = world.W;
  CLOCK.now = 10; performance.now = () => CLOCK.now * 1000; Math.random = () => 0.5; globalThis.window = { AudioContext: Ctx }; globalThis.fetch = (u, ...a) => (String(u).startsWith('assets/sfx') ? Promise.reject(new Error('no clips to fetch here')) : real.fetch(u, ...a)); globalThis.dice = seeded(SEED);
  globalThis.motorSeed = (k) => ((((SEED * 4294967296) >>> 0) ^ Math.imul(VOICES.indexOf('dirtbike') + k + 1, 2654435761)) >>> 0); // (as kern/sound.h motorVoice)
  const out = []; let K, effects, ac, sounds, oldWorld, audio; for (const M of [WorldK.of(world), noWorld()]) M.E.rdChance(77);
  try {
    ac = new Aircraft(structuredClone(design), REALISM.arcade); ac.spawn({ ...(await import('./node/world.mjs').then((m) => m.worldAt(r.world))).env }, tape.start, 0); effects = new Effects({ flash: false, world }); K = new PlayK({ world, ac, effects, traffic: T, running: !!r.air });
    const old = how === 'old', cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1e5); audio = old ? new OldAudio() : new Audio(); cam.position.copy(tape.start);
    const link = old ? null : makeLink(); if (!old) { const straight = linkWasm(), way = how ? late(straight, how, o.rnd || (() => 0.99)) : straight; await link.open(way); sounds = new OldSounds(); sounds.open(way, (SEED * 4294967296) >>> 0); audio.attach(link); }
    if (!o.noInit) started(audio);
    const frame = () => { audio.tell(); link.frame(); audio.frame(); }; if (!old) for (let k = 0; k < 12; k++) frame(); // (as main.js has a frame) (the menus: the game hears what's loaded)
    const begin = () => { if (old) { audio.engineReset(!!r.air); oldWorld = new OldWorld(audio, world, T); } else { const flight = audio.newFlight(!!r.air); sounds.begin(flight, !!r.air, world, T); audio.worldVoices(); /* (made now, as the old was: the page's own are made at their first frame) */ } };
    globalThis.setTimeout = (f, ms) => { const t = { at: CLOCK.now + ms / 1000, f }; timers.push(t); return t; }; globalThis.clearTimeout = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
    begin();
    const T_ = { audio, ac, sounds, link, begin, cam };
    for (let i = 0; i < frames.length + (o.tail || 0); i++) {
      const F = frames[i], dt = F ? F.dt : 1 / 30; CLOCK.now += dt; const log = (LOG = { params: [], sources: [], stops: [] });
      for (let k = 0; k < timers.length; k++) if (timers[k].at <= CLOCK.now) timers.splice(k--, 1)[0].f();
      if (!old) sounds.now();
      o.at?.(i, T_);
      if (F) {
        const play = (name, p, pos) => (old ? audio.play(name, p, pos) : sounds.play(name, p, pos));
        const happen = ([what, a, p, pos]) => { if (what === 'play') play(a, p, pos); else if (what === 'stop') { if (old) audio.engineStop(a); else sounds.stop(a); } else if (old) audio.engineStart(a); else sounds.start(a); };
        F.events.slice(0, F.before).forEach(happen);
        // what else happens, told before the camera moves
        const where = V(F.at.x + 120, F.at.y + 10, F.at.z - 60);
        for (const [at, what, a, b, c] of SCRIPT) if (at === i) {
          if (what === 'play') play(a, b ?? 1, c ? where : null);
          else if (what === 'thunder') { if (old) setTimeout(() => audio.play('thunder', a), b * 1000); else sounds.play('thunder', a, null, b); }
          else if (what === 'strain') (old ? audio : sounds).strain(where, false);
          else if (what === 'hit') { if (old) audio.buildingHit({ pos: where, ...a }); else sounds.E.sndHit(sounds.now(), where.x, where.y, where.z, a.power ?? 0.5, a.glass ? 1 : 0, { fuel: 1, wood: 2, metal: 3, glass: 4 }[a.material] || 0); }
          else if (what === 'collapse') { if (old) audio.collapse({ pos: where, ...a }); else sounds.E.sndCollapse(sounds.now(), where.x, where.y, where.z, a.size || 0, a.phase === 'end' ? 1 : 0); }
          else if (what === 'mission') (old ? audio : sounds).mission(a, b, c);
          else if (what === 'record') { if (old) setTimeout(() => audio.mission('record'), 2600); else sounds.mission('record', 1, 12, 2.6); }
          else if (what === 'boom') { if (old) audio.sonicBoom(1.5, where, Math.min(8, cam.position.distanceTo(where) / 343), false); else sounds.boom(1.5, where, false); }
        }
        cam.position.copy(F.pos); cam.quaternion.copy(F.q); F.events.slice(F.before).forEach(happen);
        const M = K.look(); M.hear.set(F.hear); M.voices.set(F.voices);
        const cockpit = !F.outside && !F.dead && !r.foot, rain = i > 420 && i < 640 ? 0.8 : 0, night = i > 640, mission = i > 270 && i < 390, dead = F.dead, stall = F.stalled && !dead, g = i > 380 && i < 440 ? 6.5 : dead ? 0 : F.g, airspeed = dead ? 0 : F.airspeed;
        world.W = { ...W, rain }; const day = !night && rain === 0, scrape = i > 100 && i < 180 ? 5 + (i % 40) : 0; M.hear[4] = scrape; // (which contact is heard is the game's chance: scripted here)
        if (old) {
          const q = cam.quaternion, listener = { pos: cam.position.clone(), fwd: V(0, 0, -1).applyQuaternion(q), up: V(0, 1, 0).applyQuaternion(q) };
          audio.update({ ...F.S, scrape, engines: engines(K, F.fwd), airspeed, stall, cockpit, rain, listener, amb: { loc: SPACES.indexOf(world.loc.id) > 0 ? world.loc.id : 'open', night, day, agl: F.agl, waterNear: F.water }, g, acPos: F.at, music: dead ? null : mission ? 'mission' : F.high ? 'cruise' : null });
          oldWorld.update({}, cam.position, dt, [], cockpit);
        } else sounds.frame(K, cam, { cockpit, dt, airspeed, stall, rain, loc: world.loc.id, night, day, g, at: F.at, fwd: F.fwd, gone: dead, mission, players: [] });
      }
      if (!old) frame();
      LOG = null; out.push(frameLog(audio, old ? oldWorld : null, log));
    }
    if (!old) { sounds.end(); audio.endFlight(); } else oldWorld.dispose();
  } finally { world.W = W; Object.assign(globalThis, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, window: real.window, fetch: real.fetch }); performance.now = real.now; Math.random = real.random; LOG = null; K?.end(); effects?.dispose(); ac?.end(); }
  return out;
}
// the engines as the old code was given them (kern/play.h Voice, a voice a kind: engines.h)
const engines = (K, fwd) => { const R = K.look().voices; return VOICES.flatMap((sound, k) => { const o = k * 16; if (!R[o]) return []; const e = { sound, count: R[o], rpm: R[o + 1], spoolT: R[o + 2], idleRpm: R[o + 3], maxRpm: R[o + 4], vmax: R[o + 6], ab: R[o + 7] !== 0, burning: R[o + 8] !== 0, dmg: R[o + 9], blades: R[o + 10], pos: V(R[o + 13], R[o + 14], R[o + 15]), fwd }; if (R[o + 5] >= 0) e.bite = R[o + 5]; if (sound === 'rotor') { e.load = R[o + 11]; e.tail = R[o + 12] !== 0; } return [e]; }); };

// every name of a thing heard in a flight
const heardIn = (L) => { const s = new Set(); for (const f of L) for (const x of f.sources) s.add(String(x[0])); return [...s]; };
// all that started in a flight, in any order (when it was: aside)
const all = (L) => sorted(L.flatMap((f) => f.sources.filter((s) => !s[1]).map((s) => [s[0], s[2], s[3], s[4]])));

export async function runCase(c, { presets }) {
  const out = [], ok = (name, v, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!v, why: String(why) });
  if (c.what === 'lists') { lists(ok); return out; }
  const r = c.what === 'traps' ? RUNS[0] : RUNS.find((q) => q.id === c.run), design = presets.find((p) => p.name === r.car);
  if (c.what === 'traps') { await traps(r, design, presets, ok); return out; }
  if (c.late) {
    const tape = await fly(r, design, { presets, even: true }); // (even frames: the page's own timers land the same number of frames on)
    try {
      const A = await hear(tape, 0, { tail: 40 }), B = await hear(tape, 3, { tail: 40 }); let bad = '';
      for (let i = 3; i < A.length && !bad; i++) bad = differ(A[i - 3], B[i], `frame ${i}`);
      ok('three frames late: the same calls three frames later', !bad && A.length === B.length, bad || `${B.length} frames`);
      const J = await hear(tape, 3, { tail: 40, rnd: seeded(0.77) }), a = all(A), j = all(J);
      ok('however late each way: the same started, none lost, none twice', !differ(a, j, 'started') && a.length > 30, differ(a, j, 'started') || `${a.length}`);
    } finally { tape.T.dispose(); }
    return out;
  }
  const tape = await fly(r, design, { presets });
  try {
    const A = await hear(tape, 'old'), B = await hear(tape, 0); let bad = '', calls = 0;
    for (let i = 0; i < A.length && !bad; i++) { calls += Object.keys(A[i].params).length + A[i].sources.length; bad = differ(A[i], B[i], `frame ${i}`); }
    ok('every call the same, every frame', !bad && A.length === B.length && calls > 5000, bad || `${A.length} frames, ${calls} calls`);
    const heard = heardIn(B).join(' '), missing = r.must.filter((m) => !heard.includes(m));
    ok('it was heard to do what it is for', !missing.length, missing.length ? `not heard: ${missing.join(', ')}; heard ${heard}` : '');
  } finally { tape.T.dispose(); }
  return out;
}

// ---- the two sides' lists, and the catch times against the recordings
function lists(ok) {
  const h = readFileSync(`${REPO}kern/engines.h`, 'utf8'), clips = [...h.slice(h.indexOf('#define CLIPS_'), h.indexOf('#define CLIP_ENUM_')).matchAll(/X\((\w+)\)/g)].map((m) => m[1]);
  const voices = h.match(/enum \{ (EV_PISTON.*?), EV_KINDS/)[1].split(', ').map((n) => n.slice(3).toLowerCase());
  ok('the clips are the same, in the same order', clips.length === CLIPS.length && clips.every((n, i) => n === CLIPS[i] || (CLIPS[i] === '' && n === 'w_rocket_idle') || n.startsWith('w_')), clips.filter((n, i) => n !== CLIPS[i]).join());
  ok('the living world’s thirty are where heard.h has them', CLIPS.slice(16, 30).every((n, i) => (clips[16 + i].startsWith('w_')) && (n === '' || n.startsWith('eng_'))), CLIPS.slice(16, 30).join());
  ok('the engine voices are the same', voices.join() === VOICES.join(), voices.join());
  for (const n of CLIPS.filter(Boolean)) seconds(n);
  ok('every clip named is there', true);
  const table = h.slice(h.indexOf('ENG_SEQ[EV_KINDS] = {') + 21, h.indexOf('// Each kind')).match(/\{[^{}]*\}/g).map((row) => row.slice(1, -1).split(',').map((s) => s.trim()));
  ok('a row a voice', table.length === VOICES.length, table.length);
  table.forEach((row, k) => {
    const kind = VOICES[k], was = OLD_SEQ[kind]; if (row.length < 2) return ok(`${kind}: no sequence, as before`, !was);
    const [, , clip, stop, rate, gain, catches, from, to, stopGain, fade, stopDur] = row, n = (x) => Number(x), name = (x) => (x === 'SC_NONE' ? null : x.slice(3));
    ok(`${kind}: the times it had`, was && name(clip) === was.clip && name(stop) === was.stop && n(rate) === was.rate && n(catches) === was.catch && n(from) === was.blend[0] && n(to) === was.blend[1] && n(fade) === was.stopFade && n(stopDur) === was.stopDur, row.join());
    if (!name(clip)) return; const start = seconds(name(clip)) / n(rate), end = seconds(name(stop)) / n(rate);
    // the engine fires while its recording still plays; the running voice is at least half up before it ends; and the old voice has wound out before the stop's does
    ok(`${kind}: it catches inside its recording (${start.toFixed(2)} s)`, n(catches) < start && (n(from) + n(to)) / 2 <= start && n(from) < n(to), `catches ${catches}, in ${from}..${to}`);
    ok(`${kind}: it winds out inside its recording (${end.toFixed(2)} s)`, n(fade) <= end && n(fade) < n(stopDur) && gain > 0 && stopGain > 0, `fade ${fade}`);
  });
}

// ---- a page that goes wrong
async function traps(r, design, presets, ok) {
  const tape = await fly({ ...r, n: 320 }, design, { presets }), loopsDown = (audio) => ['piston', 'wind', 'whistle', 'buffet', 'roll', 'stall', 'rain'].filter((k) => audio.voices[k] && audio.voices[k].out.gain.goal);
  // sound asked for before the browser allows it: nothing, then all of it, nothing piled up
  const quiet = await hear(tape, 3, { noInit: true, at: (i, T) => { if (i === 120) { started(T.audio); } } });
  const before = quiet.slice(0, 120).reduce((s, f) => s + f.sources.length, 0), at = quiet[120].sources.filter((s) => !s[1]).length, after = quiet.slice(121, 140).reduce((s, f) => s + Object.keys(f.params).length, 0);
  ok('before the audio is allowed, nothing sounds', before === 0, before);
  ok('once it is, the loops come, and nothing of what was missed goes off', after > 100 && quiet.slice(120, 132).every((f) => f.sources.filter((s) => !s[1] && s[3] === 0).length < 12), `${at} at once, ${after} calls`);
  // the page hidden: one-shots are dropped, not saved up; the engines' gates are still worked
  const hidden = await hear(tape, 0, { at: (i, T) => { if (i === 55) T.audio.ctx.state = 'suspended'; if (i === 200) T.audio.ctx.state = 'running'; } });
  const during = hidden.slice(56, 200).flatMap((f) => f.sources.filter((s) => !s[1]));
  ok('hidden: nothing is started', during.length === 0, `${during.length}: ${during.slice(0, 3).map((s) => s[0]).join()}`);
  ok('shown again: it goes on, with no heap of what was missed', hidden[200].sources.filter((s) => !s[1]).length < 6 && Object.keys(hidden[205].params).length > 20, hidden[200].sources.length);
  // a flight ended with its loops on, the border late: all fall silent and nothing of it is heard again (its last frames shake, said here: the flight's own shaking comes and goes about then)
  const shaking = { ...tape, frames: tape.frames.map((f, i) => (i < 280 ? f : { ...f, hear: f.hear.map((v, k) => (k === 5 ? 0.3 : v)) })) };
  for (const n of [0, 3]) {
    let audio = null, on = 0, end = 0;
    const L = await hear(shaking, n, { tail: 60, at: (i, T) => { if (i === 319) { audio = T.audio; on = loopsDown(T.audio).length; T.audio.endFlight(); T.sounds.end(); end = i; } } });
    ok(`${n} late: a flight ended with its loops on: they're off`, on > 1 && !loopsDown(audio).length, `${on} on, then ${loopsDown(audio).join()}`);
    const later = L.slice(end + 1); ok(`${n} late: and nothing of it is heard after`, later.every((f) => !f.sources.length && !Object.keys(f.params).length), JSON.stringify(later.find((f) => f.sources.length || Object.keys(f.params).length)?.params || '').slice(0, 200));
  }
  // in no flight (the hangar): what the game asks for by name is still heard
  let asked = 0; const off = await hear(tape, 0, { tail: 20, at: (i, T) => { if (i === 319) { T.audio.endFlight(); T.sounds.end(); } if (i === 325) { T.sounds.play('click'); asked = i; } } });
  ok('in no flight, what is asked for by name is heard', off[asked].sources.length > 0, off[asked].sources.length);
  // one flight after another, the first one's sounds still on their way
  const next = await hear(tape, 3, { at: (i, T) => { if (i === 100) { T.sounds.play('explosion', 1, V()); T.sounds.boom(1.5, V(), false); T.sounds.mission('record', 1, 12, 0.5); } if (i === 101) T.begin(); } });
  const stray = next.slice(101, 150).flatMap((f) => f.sources).filter((s) => /explosion|boom|record|sonic|debris_big/.test(s[0]));
  ok('another flight’s sounds are not heard in this one', !stray.length, stray.map((s) => s[0]).join());
  // the engine's numbers late but its stop early: once told to stop, its gate only closes
  const stop = await hear(tape, 3, { rnd: seeded(0.2), at: (i, T) => { if (i === 200) T.sounds.stop(['piston']); } });
  const gate = stop.slice(200).flatMap((f) => f.params['voices.piston.seq.gain'] || []), k = gate.findIndex((c) => c[0] === 'line' && c[1] === 0), up = gate.slice(k + 1).filter((c) => (c[0] === 'to' || c[0] === 'at' || c[0] === 'line') && c[1] > 0.001);
  ok('an engine told to stop is not opened again by numbers on their way', k >= 0 && !up.length, `${k}; ${JSON.stringify(up.slice(0, 2))}`);
  tape.T.dispose();
}

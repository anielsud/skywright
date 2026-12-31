// Node suite: what a flight sounds like. The rules (kern/sound.h, src/soundK.js), over the border, through the page (src/audio.js), to the speaker that makes the samples (kern/speaker.cpp): scripted flights of
// each kind of vehicle and one on foot, each told to do what it is for and made into sound that is whole. With the border late: the same messages that many frames later, none lost or doubled however they come.
// What goes wrong in a page (no audio yet, hidden, a flight ended with its loops on). The speaker alone: what is far or hidden by what is louder isn't made, how loud things are by how far, no clicks.
// The engines' catch times against their recordings' real lengths, and the lists the two sides name sounds by.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Stage } from '../../src/place.js';
import { Traffic } from '../../src/traffic.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Effects } from '../../src/effects.js';
import { makeLink } from '../../src/link.js';
import { linkWasm } from '../../src/linkWasm.js';
import { late } from '../../src/linkLate.js';
import { PlayPart as PlayK, SoundsPart, soundOf, engineKinds } from './pieces.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { Audio, NAMES } from '../../src/audio.js';
import { CLIPS, OWN_CLIPS, VOICES } from '../../src/soundClips.js';
import { WASM } from '../../vendor/kern/speaker.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['kern/speaker.cpp', 'kern/soundRow.h', 'vendor/kern/speaker.js', 'src/speakerWorklet.js', 'kern/sound.h', 'kern/engines.h', 'kern/border/sound.h', 'kern/heard.h', 'src/audio.js', 'src/soundK.js', 'src/soundClips.js', 'src/motorSound.js', 'src/playK.js', 'tools/test/pieces.js', 'tools/test/soundk.js'] };

// ---- the recordings: how long each is (Ogg Opus: the last page's sample count less the pre-skip, at 48 kHz)
const lengths = new Map();
function seconds(name) {
  if (lengths.has(name)) return lengths.get(name); const b = readFileSync(`${REPO}assets/sfx/${name}.ogg`), head = b.indexOf('OpusHead'), last = b.lastIndexOf('OggS');
  const s = (Number(b.readBigUInt64LE(last + 6)) - b.readUInt16LE(head + 10)) / 48000; lengths.set(name, s); return s;
}

// ---- a speaker, with recordings of its own (each a hiss, or for a loop a hum: Node can't open the real ones), and what was said to it written down
const RATE = 48000, TO = { row: 0, shot: 1, burst: 2, tone: 3, sweep: 4, start: 10, stop: 11, boom: 12, far: 13, mix: 20, quiet: 21, flight: 22, over: 23 };
const AT = { lp: 9, air: 12, beds: 44, eng: 88, shore: 816, world: 821, near: 1059 }, ROW = 52, BEDS = ['wind_ext', 'wind_cockpit', 'roll_runway', 'roll_grass', 'roll_dirt', 'roll_snow', 'water_taxi', 'float_slap', 'rain', 'amb_sea', 'amb_lake', 'amb_night', 'amb_day', 'fire_loop', 'rattle_loop', 'skid_tar', 'skid_loose', 'scrape', 'buffet', 'flap', 'water_fast', 'amb_city_high'];
let MODULE = null;
export class Speaker {
  constructor() {
    const E = (this.E = new WebAssembly.Instance((MODULE ||= new WebAssembly.Module(Buffer.from(WASM, 'base64'))), { env: { clock: () => 0 } }).exports); this.p = E.skNew(RATE, 7); this.m = E.halloc(8192); this.o = E.halloc(8 * 4800); this.log = []; let s = 1;
    const n = RATE >> 1, hum = (k) => Int16Array.from({ length: n }, (_, i) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return 3000 * Math.sin((i / n) * 2 * Math.PI * (200 + 10 * k)) + ((s >>> 16) - 32768) * 0.05; }); this.ids = [];
    NAMES.forEach((name, k) => { if (!name) return; const at = E.skRoom(this.p, k, n); new Int16Array(E.memory.buffer, at, n).set(hum(k % 7)); E.skClip(this.p, k, n); this.ids.push(k); });
  }
  tell(...m) { this.log?.push(m); new Float32Array(this.E.memory.buffer, this.m, m.length).set(m); this.E.skTold(this.p, this.m, m.length); }
  row(a) { this.tell(TO.row, ...a); }
  run(s) { const all = []; for (let n = Math.round(s * RATE); n > 0; n -= 4800) { const k = Math.min(n, 4800); this.E.skRender(this.p, this.o, k); all.push(...new Float32Array(this.E.memory.buffer, this.o, k * 2)); } return all; }
  voices() { return this.E.skAsk(this.p, 2); }
}
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length), dB = (x) => 20 * Math.log10(rms(x) + 1e-9);
// what a message is about, by name
function namesOf(m) {
  if (m[0] === TO.shot || m[0] === TO.far) return [NAMES[m[1]]]; if (m[0] !== TO.row) return [Object.keys(TO).find((k) => TO[k] === m[0]) || `kind ${m[0]}`];
  const x = m.slice(1), out = BEDS.filter((_, i) => x[AT.beds + 2 * i] > 0); VOICES.forEach((v, k) => { const r = x.slice(AT.eng + k * ROW, AT.eng + (k + 1) * ROW); if (r[0] && r[27] > 0) out.push(v); }); for (let k = 0; k < 14; k++) if (x[AT.world + k * 15 + 1]) out.push(CLIPS[x[AT.world + k * 15 + 2]]); return out;
}
const Q = (m) => m.map((x) => (Number.isNaN(x) ? 'n' : Math.round(x * 1e5) / 1e5)).join();
// the page's audio with that for its speaker, allowed to play
function started(audio) { const p = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, cancelScheduledValues() {} }), gain = () => ({ gain: p(), connect() {} }); audio.ctx = { state: 'running', currentTime: 0, createGain: gain }; audio.musBus = gain(); audio.musDuck = gain(); audio.out = new Speaker(); audio.setTrack = () => true; audio.applyMix(0); for (const n of NAMES) if (n) audio.buffers[n] = true; if (audio.flight) audio.out.tell(TO.flight, audio.running ? 1 : 0); return audio; }

const CLOCK = { now: 0 };
// ---- the flights: each its vehicle, how it starts, what the pilot does in frame i; must: what has to have been heard (or it tested nothing)
const DT = [1 / 60, 1 / 60, 0.022, 0.07, 0.1, 1 / 120], on = (o) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, gas: 0, rev: 0, hand: 0, brake: 0, ...o }), wave = (i, a, b) => Math.sin(i / a) * b;
// started from the runway, opened up, flown, throttled shut and parked till the engines stop, and started again
const propeller = (i) => on({ throttle: i < 30 ? 0 : i < 700 ? (i % 260 < 200 ? 1 : 0.2) : 0, pitch: i > 260 && i < 420 ? 0.35 : wave(i, 40, 0.1), roll: i > 420 && i < 640 ? wave(i, 50, 0.6) : 0, brake: i >= 700 ? 1 : 0 });
const parked = { at: 800, again: 1150 };
const RUNS = [
  { id: 'a piston plane', car: 'Kestrel', world: 'islands', n: 1300, rough: [900, 1000], c: (i) => (i < 800 ? propeller(i) : on({ throttle: i > 1150 ? 1 : 0, brake: 1 })), stopAt: parked, must: ['eng_start_piston', 'eng_stop_piston', 'piston', 'bump', 'wind_ext'] },
  { id: 'a radial plane', car: 'Tempest', world: 'lauterbrunnen', n: 1100, c: propeller, stopAt: parked, must: ['eng_start_piston', 'radial'] },
  { id: 'a turboprop with jets', car: 'Centipede', world: 'canyon', n: 900, c: propeller, must: ['eng_spool', 'turboprop'] },
  { id: 'an airliner', car: 'Jumbo', world: 'islands', n: 900, air: true, c: (i) => on({ throttle: i < 450 ? 1 : 0.1, pitch: wave(i, 60, 0.3), roll: wave(i, 90, 0.4) }), must: ['fan', 'wind_ext'] },
  { id: 'a fighter', car: 'Viper', world: 'canyon', n: 900, c: (i) => on({ throttle: i < 20 ? 0 : 1, pitch: i > 500 ? wave(i, 25, 0.9) : i > 380 ? 0.3 : 0 }), must: ['eng_start_jet', 'jet'] },
  { id: 'a helicopter', car: 'Dragonfly', world: 'islands', n: 900, c: (i) => on({ throttle: i > 30 ? 0.8 : 0, pitch: i > 400 ? -0.2 : 0, roll: i > 400 ? wave(i, 60, 0.3) : 0, yaw: wave(i, 80, 0.3) }), must: ['rotor'] },
  { id: 'a rocket', car: 'Rocket', world: 'islands', n: 700, pad: true, c: (i) => on({ throttle: i > 60 ? 1 : 0, pitch: i > 500 ? 0.2 : 0 }), must: ['rocket'] },
  { id: 'a car', car: 'Dune Buggy', world: 'nyc', n: 900, c: (i) => on({ gas: i < 30 || i % 300 > 240 ? 0 : 1, rev: i % 300 > 260 ? 1 : 0, roll: wave(i, 50, 0.9), hand: i % 200 > 185 ? 1 : 0 }), must: ['v8', 'roll_runway', 'skid_tar', 'scrape'] },
  { id: 'a bike', car: 'Dirt Bike', world: 'canyon', n: 700, c: (i) => on({ gas: i < 20 ? 0 : i % 250 < 200 ? 1 : 0, roll: wave(i, 60, 0.3) }), must: ['dirtbike', 'roll_'] },
  { id: 'a boat', car: 'Speedboat', world: 'islands', n: 700, water: true, c: (i) => on({ gas: i < 20 ? 0 : i % 300 < 240 ? 1 : 0, roll: wave(i, 70, 0.5) }), must: ['outboard', 'wind_ext', 'water_taxi', 'water_fast'] },
  { id: 'on foot', car: 'Kestrel', world: 'lauterbrunnen', n: 700, foot: true, c: () => on({}), must: ['amb_', 'step_hard', 'crash_', 'splash', 'explosion'] },
];
const LATE = ['a piston plane', 'a car', 'a helicopter'];
export const cases = () => [...RUNS.map((r) => ({ id: r.id, run: r.id, world: r.world, cost: 4 })), ...RUNS.filter((r) => LATE.includes(r.id)).map((r) => ({ id: `${r.id}, the border late`, run: r.id, late: true, world: r.world, cost: 6 })),
  { id: 'lists and catch times', what: 'lists', cost: 1 }, { id: 'the speaker', what: 'speaker', cost: 2 }, { id: 'a page that goes wrong', what: 'traps', world: 'islands', cost: 4 }];

// what happens besides the flying, at these frames (the same told to both): [frame, what, ..]
const SCRIPT = [[60, 'play', 'warn'], [90, 'play', 'gear'], [110, 'play', 'flaps'], [130, 'thunder', 0.8, 1.5], [150, 'strain'], [170, 'hit', { power: 0.9, material: 'metal' }], [180, 'hit', { power: 0.3, material: 'wood', glass: true }], [200, 'hit', { power: 0.7, material: 'glass' }], [210, 'hit', { power: 0.6 }],
  [220, 'hit', { material: 'fuel' }], [230, 'collapse', { size: 20 }], [240, 'collapse', { size: 60 }], [270, 'collapse', { size: 30, phase: 'end' }], [280, 'mission', 'count', 3], [300, 'mission', 'count', 1], [320, 'mission', 'go'], [340, 'mission', 'checkpoint', 3, 12], [360, 'mission', 'checkpoint', 12, 12], [380, 'mission', 'win'],
  [400, 'record'], [430, 'mission', 'ok'], [450, 'mission', 'fail'], [460, 'boom'], [480, 'play', 'explosion', 1, true], [490, 'play', 'step', 0.8, true], [500, 'play', 'chirp', 1.2], [510, 'play', 'splash', 1, true], [520, 'play', 'thunder', 1], [530, 'play', 'bird', 1, true], [540, 'play', 'ring'], [550, 'play', 'rocket', 1, true],
  [560, 'play', 'glass', 1, true], [570, 'play', 'crack', 1.5, true], [580, 'play', 'impact', 2, true], [590, 'play', 'impact', 0.3], [600, 'play', 'click'], [605, 'play', 'place'], [610, 'play', 'rotate']];

const seeded = (seed) => { let s = (seed * 4294967296) >>> 0; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }, SEED = 0.3141592;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---- the flight itself, flown once and taped: what the game has each frame for the mixer (play.h Heard and Voice, what happened); and the traffic left standing about it, so that every way of
// hearing it is given exactly the same
async function fly(r, design, o) {
  const { worldAt } = await import('./node/world.mjs'), { world, env } = await worldAt(r.world), was = Math.random; Math.random = () => 0.5;
  for (const M of [WorldK.of(world), noWorld()]) M.E.rdChance(77); // (C++'s own chance, from the same start whatever ran before: which loops are on at the end hangs on it)
  try {
    world.setWeather('clear'); world.setTime(11); world.night = false; world.reset(); world.t = 0; /* (as worldAt made it) */ world.gust.set(0, 0, 0); world.gustT.set(0, 0, 0);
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
      frames.push({ dt, events, before, hear: M.hear.slice(), voices: M.voices.slice(), agl: K.agl, water: K.water, at: ac.x.clone(), fwd: ac.forward.clone(), g: ac.g, airspeed: ac.airspeed || 0, stalled: ac.stalled, dead: ac.dead, pos: cam.position.clone(), q: cam.quaternion.clone(), outside: out_ });
    }
    K.end(); effects.dispose(); ac.end();
    return { r, world, T, design, frames, start };
  } finally { Math.random = was; }
}

// ---- the tape, heard one way. how: the frames the border is late; o.noInit, o.at(i, T): a page's troubles -> each frame's messages; o.sounds: made into samples too
async function hear(tape, how, o = {}) {
  const { r, world, T, design, frames } = tape, timers = [], real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, random: Math.random, now: performance.now,  }, W = world.W;
  CLOCK.now = 10; performance.now = () => CLOCK.now * 1000; Math.random = () => 0.5;
  const out = []; let K, effects, ac, sounds, audio; for (const M of [WorldK.of(world), noWorld()]) M.E.rdChance(77);
  try {
    ac = new Aircraft(structuredClone(design), REALISM.arcade); ac.spawn({ ...(await import('./node/world.mjs').then((m) => m.worldAt(r.world))).env }, tape.start, 0); effects = new Effects({ flash: false, world }); K = new PlayK({ world, ac, effects, traffic: T, running: !!r.air });
    const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1e5); audio = new Audio(); cam.position.copy(tape.start);
    const link = makeLink(), straight = linkWasm(), way = how ? late(straight, how, o.rnd || (() => 0.99)) : straight; await link.open(way); sounds = new SoundsPart(); sounds.open(way, (SEED * 4294967296) >>> 0); audio.attach(link);
    if (!o.noInit) started(audio);
    const frame = () => { audio.tell(); link.frame(); audio.frame(); }; for (let k = 0; k < 12; k++) frame(); // (as main.js has a frame) (the menus: the game hears what's loaded)
    const begin = () => { const flight = audio.newFlight(!!r.air); sounds.begin(flight, !!r.air, world, T); };
    globalThis.setTimeout = (f, ms) => { const t = { at: CLOCK.now + ms / 1000, f, ref: () => t, unref: () => t }; /* (Node's own code may be given one: it asks for unref) */ timers.push(t); return t; }; globalThis.clearTimeout = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
    begin();
    const T_ = { audio, ac, sounds, link, begin, cam };
    for (let i = 0; i < frames.length + (o.tail || 0); i++) {
      const F = frames[i], dt = F ? F.dt : 1 / 30; CLOCK.now += dt; if (audio.out) audio.out.log = [];
      for (let k = 0; k < timers.length; k++) if (timers[k].at <= CLOCK.now) timers.splice(k--, 1)[0].f();
      sounds.now();
      o.at?.(i, T_);
      if (F) {
        const happen = ([what, a, p, pos]) => { if (what === 'play') sounds.play(a, p, pos); else if (what === 'stop') sounds.stop(a); else sounds.start(a); };
        F.events.slice(0, F.before).forEach(happen);
        // what else happens, told before the camera moves
        const where = V(F.at.x + 120, F.at.y + 10, F.at.z - 60);
        for (const [at, what, a, b, c] of SCRIPT) if (at === i) {
          if (what === 'play') sounds.play(a, b ?? 1, c ? where : null);
          else if (what === 'thunder') sounds.play('thunder', a, null, b);
          else if (what === 'strain') sounds.strain(where, false);
          else if (what === 'hit') sounds.E.sndHit(sounds.now(), where.x, where.y, where.z, a.power ?? 0.5, a.glass ? 1 : 0, { fuel: 1, wood: 2, metal: 3, glass: 4 }[a.material] || 0);
          else if (what === 'collapse') sounds.E.sndCollapse(sounds.now(), where.x, where.y, where.z, a.size || 0, a.phase === 'end' ? 1 : 0);
          else if (what === 'mission') sounds.mission(a, b, c);
          else if (what === 'record') sounds.mission('record', 1, 12, 2.6);
          else if (what === 'boom') sounds.boom(1.5, where, false);
        }
        cam.position.copy(F.pos); cam.quaternion.copy(F.q); F.events.slice(F.before).forEach(happen);
        const M = K.look(); M.hear.set(F.hear); M.voices.set(F.voices);
        const cockpit = !F.outside && !F.dead && !r.foot, rain = i > 420 && i < 640 ? 0.8 : 0, night = i > 640, mission = i > 270 && i < 390, dead = F.dead, stall = F.stalled && !dead, g = i > 380 && i < 440 ? 6.5 : dead ? 0 : F.g, airspeed = dead ? 0 : F.airspeed;
        world.W = { ...W, rain }; const day = !night && rain === 0, scrape = i > 100 && i < 180 ? 5 + (i % 40) : 0; M.hear[4] = scrape; if (r.rough && i >= r.rough[0] && i < r.rough[1]) { M.hear[1] = 20; M.hear[6] = 1; M.hear[16] = 2; } // (which contact is heard is the game's chance: scripted here, and so is rolling at 20 m/s over rock (Heard: speed, rolling, surf), some twelve knocks: on the flight's own grass there may be none)
        sounds.frame(K, cam, { cockpit, dt, airspeed, stall, rain, loc: world.loc.id, night, day, g, at: F.at, fwd: F.fwd, gone: dead, mission, players: [] });
      }
      frame();
      const said = audio.out?.log || []; out.push(said); if (o.sounds && audio.out) { const x = audio.out.run(dt); for (const v of x) if (!(Math.abs(v) <= 1)) o.sounds.bad = `frame ${i}: ${v}`; o.sounds.loud = Math.max(o.sounds.loud || 0, rms(x)); }
    }
    sounds.end(); audio.endFlight();
  } finally { world.W = W; Object.assign(globalThis, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout }); performance.now = real.now; Math.random = real.random; K?.end(); effects?.dispose(); ac?.end(); }
  return out;
}
const bare = (L) => L.map((f) => f.map(Q)); // (a frame's messages, to hold against another's)
const oneShots = (f) => f.filter((m) => m[0] !== TO.row);

export async function runCase(c, { presets }) {
  const out = [], ok = (name, v, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!v, why: String(why) });
  if (c.what === 'lists') { lists(ok); return out; } if (c.what === 'speaker') { speaker(ok); return out; }
  const r = c.what === 'traps' ? RUNS[0] : RUNS.find((q) => q.id === c.run), design = presets.find((p) => p.name === r.car);
  if (c.what === 'traps') { await traps(r, design, presets, ok); return out; }
  if (c.late) {
    const tape = await fly(r, design, { presets, even: true });
    try {
      const A = bare(await hear(tape, 0, { tail: 40 })), B = bare(await hear(tape, 3, { tail: 40 })); let bad = '';
      for (let i = 8; i < A.length - 40 && !bad; i++) if (A[i - 3].join('|') !== B[i].join('|')) bad = `frame ${i}: ${A[i - 3].map((s) => s.slice(0, 60))} | ${B[i].map((s) => s.slice(0, 60))}`;
      ok('three frames late: the same said three frames later', !bad && A.length === B.length, bad || `${B.length} frames`);
      const once = async (how, rnd) => oneShots((await hear(tape, how, { tail: 40, rnd })).flat()).map(Q).sort(), a = await once(0), j = await once(3, seeded(0.77));
      ok('however late each way: the same one-shots, none lost, none twice', a.length > 30 && a.join('|') === j.join('|'), `${a.length}, ${j.length}: ${a.find((x) => !j.includes(x)) || j.find((x) => !a.includes(x)) || ''}`);
    } finally { tape.T.dispose(); }
    return out;
  }
  const tape = await fly(r, design, { presets });
  try {
    const sounds = {}, A = await hear(tape, 0, { sounds }), said = A.flat(); ok('what it is made into is whole, and heard', !sounds.bad && sounds.loud > 0.003, sounds.bad || `the loudest frame ${sounds.loud?.toFixed(4)}, ${said.length} messages`);
    const heard = [...new Set(said.flatMap(namesOf))].join(' '), missing = r.must.filter((m) => !heard.includes(m));
    ok('it was heard to do what it is for', !missing.length, missing.length ? `not heard: ${missing.join(', ')}; heard ${heard}` : '');
    const rows = said.filter((m) => m[0] === TO.row), odd = rows.filter((m) => m.length !== 1064); ok('every frame’s row is as long as the speaker’s (it takes no other)', rows.length > 20 && !odd.length, `${rows.length} rows, ${odd.length} odd, ${odd[0]?.length}`);
    ok('its one-shots are finite', oneShots(said).every((m) => m[0] === TO.boom || m[0] === TO.far || m.every(Number.isFinite)), oneShots(said).find((m) => m[0] !== TO.boom && !m.every(Number.isFinite)));
  } finally { tape.T.dispose(); }
  return out;
}

// ---- the speaker alone
function speaker(ok) {
  const row = () => { const x = Array(1063).fill(0); x[5] = -1; x[7] = 1; x[AT.lp] = 20000; x[AT.air + 5] = 8; x[AT.air + 22] = NaN; for (let i = 0; i < BEDS.length; i++) x[AT.beds + 2 * i + 1] = NaN; x[AT.shore + 3] = 20000; x[AT.shore + 4] = 1; return x; };
  const put = (x, at, v) => { v.forEach((q, i) => { x[at + i] = q; }); return x; }, engine = (x, out = 3.6) => put(x, AT.eng, [1, 2, 1, 1, 0.03, 0, 0, 8, 12, 8 / 343, 20000, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, out, 0.1, 20000]), car = (x, d, side = 0, gen = 1) => put(x, AT.world, [gen, 1, CLIPS.indexOf('veh_road'), -1, side, 0, -d, d / 343, 20000, 1.5, 0.08, 1, 1, 1, 1]);
  const play = (x, s = 1) => { const S = new Speaker(); S.tell(TO.mix, 1, 1, 1, 1); S.tell(TO.flight, 1); S.row(x); S.run(1.5); return { S, x: S.run(s) }; };
  ok('its row is as long as the border’s', new Speaker().E.skRow() === 1063, new Speaker().E.skRow()); ok('its own clips are numbered as the page has them', new Speaker().E.skOwn() === OWN_CLIPS.at, OWN_CLIPS.at);
  ok('with nothing to play it is silent', rms(play(row()).x) < 1e-6);
  const near = dB(play(car(row(), 10)).x), far = dB(play(car(row(), 100)).x); ok('ten times as far: some 20 dB quieter', near - far > 17 && near - far < 23, `${near.toFixed(1)}, ${far.toFixed(1)}`);
  const alone = play(car(row(), 200)).S.voices(), beside = play(engine(car(row(), 200))).S.voices(), close = play(engine(car(row(), 10), 0.5)).S.voices(); ok('a far car is heard when it is quiet, and not made at all beside a running engine', alone === 1 && beside === 0 && close === 1, `${alone}, ${beside}, ${close}`);
  { const { x } = play(car(row(), 1, 10)), l = rms(x.filter((_, i) => i % 2 === 0)), r = rms(x.filter((_, i) => i % 2)); ok('what is on the right is in the right ear', r > 2 * l && l > 0, `${l.toFixed(4)}, ${r.toFixed(4)}`); }
  { const S = new Speaker(); S.tell(TO.mix, 1, 1, 1, 1); S.tell(TO.flight, 1); S.row(engine(row())); S.run(1); const on = rms(S.run(0.3)); S.tell(TO.quiet); S.run(0.6); S.run(3); const off = rms(S.run(0.3)); ok('hushed: it falls silent, its echo too', on > 0.01 && off < on / 1000, `${on.toFixed(4)}, ${off.toExponential(1)}`); }
  { // a recorded engine's pieces keep in step: two of the piston's, 30 and 40 cycles a second, played at what makes them both 35, then swept up and back; each alone, and both: one on top of the other all the time, not in and out
    const HZ = [30, 40], S = new Speaker(), E = S.E; HZ.forEach((hz, k) => { const id = CLIPS.lastIndexOf(`eng_piston_${k + 1}`), n = RATE, at = E.skRoom(S.p, id, n); new Int16Array(E.memory.buffer, at, n).set(Int16Array.from({ length: n }, (_, i) => 8000 * Math.sin(2 * Math.PI * hz * 6 * i / n))); E.skClip(S.p, id, n); });
    const at = (hz, both, off = 1) => { const x = engine(row(), 1); for (let i = 0; i < 8; i++) { x[AT.eng + 11 + i] = i < both ? 1 : 0; x[AT.eng + 19 + i] = i < 2 ? hz / HZ[i] * (i ? off : 1) : 1; } return x; };
    const swept = (off) => { S.row(at(35, 1)); S.run(4); const one = rms(S.run(0.2)); let least = 9; for (let i = 0; i < 80; i++) { S.row(at(35 + 12 * Math.sin(i / 12), 2, off)); const l = rms(S.run(0.1)); if (i > 4) least = Math.min(least, l / one); } return least; };
    S.tell(TO.mix, 1, 1, 1, 1); S.tell(TO.flight, 1); const good = swept(1), bad = swept(1.01); ok('an engine’s pieces stay in step as its revs change', good > 1.6, good.toFixed(2)); ok('(and out of step it would be heard)', bad < 1, bad.toFixed(2)); }
  { // passing by at 60 m/s, and the volumes, the loudness and the place changing: no step from a sample to the next that the sound itself hasn't
    const S = new Speaker(), steps = (x) => { let m = 0; for (let i = 4; i < x.length; i += 2) m = Math.max(m, Math.abs(x[i] - 2 * x[i - 2] + x[i - 4])); return m; }; S.tell(TO.mix, 1, 1, 1, 1); S.tell(TO.flight, 1); S.row(engine(car(row(), 3), 0.3)); S.run(1); const still = steps(S.run(0.5)); let moving = 0;
    for (let i = 0; i < 60; i++) { S.row(engine(car(row(), 3, -60 + i * 2), i % 20 < 10 ? 0.3 : 0.1)); if (i % 15 === 0) S.tell(TO.mix, 1, i % 2 ? 1 : 0.5, 1, 1); moving = Math.max(moving, steps(S.run(1 / 30))); } ok('nothing clicks as it moves and changes', moving < still * 2.5, `${still.toFixed(4)}, ${moving.toFixed(4)}`); }
  { // the ears under water (#968): the car beside you and a bang are both dull (little is left of what is quick in them), and going under doesn't click
    const sharp = (x) => { let d = 0; for (let i = 4; i < x.length; i += 2) d += (x[i] - 2 * x[i - 2] + x[i - 4]) ** 2; return Math.sqrt(d / (x.length / 2)); }, S = new Speaker(), at = (lp) => { const x = car(row(), 5); x[AT.lp] = lp; return x; }; S.tell(TO.mix, 1, 1, 1, 1); S.tell(TO.flight, 1); const bang = () => { S.tell(TO.shot, CLIPS.indexOf('step_hard_1'), 3, 1, 0, 0); return S.run(1); };
    S.row(at(20000)); S.run(1); const dry = S.run(0.5), hit = bang(); let going = 0; const top = (x) => { let m = 0; for (let i = 4; i < x.length; i += 2) m = Math.max(m, Math.abs(x[i] - 2 * x[i - 2] + x[i - 4])); return m; }, still = top(dry); for (let i = 0; i < 30; i++) { S.row(at(650)); going = Math.max(going, top(S.run(1 / 30))); } const wet = S.run(0.5), thud = bang();
    ok('under water a car is dull but still heard', sharp(wet) < sharp(dry) * 0.1 && rms(wet) > 1e-5, `${sharp(dry).toExponential(1)}, ${sharp(wet).toExponential(1)}; ${rms(dry).toFixed(4)}, ${rms(wet).toFixed(4)}`); ok('and so is a bang', sharp(thud) < sharp(hit) * 0.1 && rms(thud) > 1e-5, `${sharp(hit).toExponential(1)}, ${sharp(thud).toExponential(1)}; ${rms(hit).toFixed(4)}, ${rms(thud).toFixed(4)}`); ok('going under does not click', going < still * 1.5, `${still.toFixed(4)}, ${going.toFixed(4)}`); }
  { // the echo of what is close round it: a bang (a crash's recording), and what is left of it later
    const bang = (near) => { const S = new Speaker(), x = put(row(), AT.near, near); S.tell(TO.mix, 1, 1, 1, 1); S.tell(TO.flight, 1); for (let i = 0; i < 40; i++) { S.row(x); S.run(1 / 30); } S.tell(TO.shot, CLIPS.indexOf('step_hard_1'), 3, 1, 0, 0); return S.run(3); };
    const part = (x, a, b, ear) => rms(x.slice(Math.round(a * RATE) * 2, Math.round(b * RATE) * 2).filter((_, i) => ear === undefined || i % 2 === ear)), out = bang([0, 0, 0, 0]), roof = bang([1, 0, 0, 0]), wall = bang([0, 1, 30, 0]), street = bang([0, 1, 12, 12]);
    const late = (x) => part(x, 1, 1.5) / part(x, 0, 0.3); ok('in a tunnel it rings on, out in the open it does not', late(roof) > 0.03 && late(roof) > 8 * late(out), `${late(out).toFixed(4)}, ${late(roof).toFixed(4)}`); ok('a street rings more than the open, less than a tunnel', late(street) > 1.3 * late(out) && late(street) < late(roof) / 2, late(street).toFixed(4));
    const none = bang([0, 1, 0, 0]), d = none.map((v, i) => wall[i] - v), l = part(d, 0.17, 0.3, 0), r = part(d, 0.17, 0.3, 1); ok('a wall 30 m to the left gives it back from there', l > 1.5 * r && l > 2 * part(d, 0, 0.17, 0), `${l.toFixed(4)}, ${r.toFixed(4)}, sooner ${part(d, 0, 0.17, 0).toFixed(4)}`);
    const S = new Speaker(), steps = (x) => { let m = 0; for (let i = 4; i < x.length; i += 2) m = Math.max(m, Math.abs(x[i] - 2 * x[i - 2] + x[i - 4])); return m; }; S.tell(TO.mix, 1, 1, 1, 1); S.tell(TO.flight, 1); S.row(engine(row(), 0.3)); S.run(1); const still = steps(S.run(0.5)); let moving = 0; for (let i = 0; i < 90; i++) { const k = i / 6 | 0; S.row(put(engine(row(), 0.3), AT.near, [k % 4 === 1 ? 1 : 0, k % 3 / 2, k % 2 ? 5 + k * 3 : 0, k % 5 ? 40 - k : 0])); moving = Math.max(moving, steps(S.run(1 / 30))); }
    ok('in and out of tunnels and streets: nothing clicks', moving < still * 2.5, `${still.toFixed(4)}, ${moving.toFixed(4)}`); }
  { const S = new Speaker(); S.tell(TO.mix, 1, 1, 1, 2.5); S.tell(TO.flight, 1); for (let i = 0; i < 90; i++) S.tell(TO.shot, i % 20 + 60, 3, 1, 0.01 * i, 0); const x = S.run(2); ok('ninety crashes at once: it holds', x.every((v) => Math.abs(v) <= 1) && rms(x) > 0.05, rms(x).toFixed(3)); }
}

// ---- a page that goes wrong
async function traps(r, design, presets, ok) {
  const tape = await fly({ ...r, n: 320 }, design, { presets }), shots = (F) => F.flatMap((f) => f.filter((m) => m[0] >= 1 && m[0] < 20));
  // sound asked for before the browser allows it: nothing, then all of it, nothing piled up
  const quiet = await hear(tape, 3, { noInit: true, at: (i, T) => { if (i === 120) started(T.audio); } });
  ok('before the audio is allowed, nothing is said', !quiet.slice(0, 120).flat().length); ok('once it is, the loops come, and nothing of what was missed goes off', quiet.slice(121, 140).flat().some((m) => m[0] === TO.row) && shots(quiet.slice(120, 124)).length < 12, shots(quiet.slice(120, 124)).length);
  // the page hidden: one-shots are dropped, not saved up; the engines' gates are still worked
  const hidden = await hear(tape, 0, { at: (i, T) => { if (i === 55) T.audio.ctx.state = 'suspended'; if (i === 200) T.audio.ctx.state = 'running'; } }), gate = [TO.start, TO.stop];
  ok('hidden: nothing is started', !shots(hidden.slice(56, 200)).filter((m) => !gate.includes(m[0])).length, shots(hidden.slice(56, 200)).slice(0, 3).map((m) => m[0])); ok('shown again: it goes on, with no heap of what was missed', shots([hidden[200]]).length < 6 && hidden[205].some((m) => m[0] === TO.row), hidden[200].length);
  // a flight ended with its loops on, the border late: all fall silent and nothing of it is said again (ended after its last frame: what a frame says after the end is of no flight, and heard)
  for (const n of [0, 3]) {
    const L = await hear(tape, n, { tail: 60, at: (i, T) => { if (i === 320) { T.audio.endFlight(); T.sounds.end(); } } }); ok(`${n} late: a flight ended with its loops on: it is over`, L[320].some((m) => m[0] === TO.over), L[320].map((m) => m[0]));
    ok(`${n} late: and nothing of it is said after`, !L.slice(321).flat().length, L.slice(321).flat().slice(0, 3).map((m) => m[0]));
  }
  // in no flight (the hangar): what the game asks for by name is still heard
  const off = await hear(tape, 0, { tail: 20, at: (i, T) => { if (i === 319) { T.audio.endFlight(); T.sounds.end(); } if (i === 325) T.sounds.play('click'); } }); ok('in no flight, what is asked for by name is heard', off[325].length > 0, off[325].length);
  // one flight after another, the first one's sounds still on their way
  const next = await hear(tape, 3, { at: (i, T) => { if (i === 100) { T.sounds.play('explosion', 1, V()); T.sounds.boom(1.5, V(), false); T.sounds.mission('record', 1, 12, 0.5); } if (i === 101) T.begin(); } }), stray = shots(next.slice(101, 150)).filter((m) => m[0] === TO.boom || /explosion|boom|record|sonic|debris_big/.test(namesOf(m)[0]));
  ok('another flight’s sounds are not heard in this one', !stray.length, stray.map((m) => namesOf(m)[0]).join());
  tape.T.dispose();
}

// ---- the two sides' lists, and the catch times against the recordings
function lists(ok) {
  const h = readFileSync(`${REPO}kern/engines.h`, 'utf8'), clips = [...h.slice(h.indexOf('#define CLIPS_'), h.indexOf('#define CLIP_ENUM_')).matchAll(/X\((\w+)\)/g)].map((m) => m[1]);
  const voices = h.match(/enum \{ (EV_PISTON.*?), EV_KINDS/)[1].split(', ').map((n) => n.slice(3).toLowerCase());
  ok('the clips are the same, in the same order', clips.length === CLIPS.length && clips.every((n, i) => n === CLIPS[i] || (CLIPS[i] === '' && n === 'w_rocket_idle') || n.startsWith('w_')), clips.filter((n, i) => n !== CLIPS[i]).join());
  ok('the living world’s thirty-one are where heard.h has them', CLIPS.slice(17, 31).every((n, i) => (clips[17 + i].startsWith('w_')) && (n === '' || n.startsWith('eng_'))), CLIPS.slice(17, 31).join());
  ok('the engine voices are the same', voices.join() === VOICES.join(), voices.join());
  for (const n of CLIPS.filter(Boolean)) seconds(n);
  ok('every clip named is there', true);
  { // the recorded engines (kern/engines.h): each piece's cycles a second are its recording's, which is whole cycles long
    const src = readFileSync(`${REPO}kern/engines.h`, 'utf8'), index = JSON.parse(readFileSync(`${REPO}assets/sfx/index.json`, 'utf8')), all = [...src.matchAll(/PIECE\(SC_(\w+), ([\d.]+),/g)], wrong = all.filter(([, n, hz]) => index[n]?.hz !== Number(hz)).map((m) => m[1]);
    const cut = all.filter(([, n, hz]) => { const c = index[n].dur * Number(hz); return Math.abs(c - Math.round(c)) > 0.02 || Math.abs(seconds(n) - index[n].dur) > 0.001; }).map((m) => m[1]);
    ok('the engines’ pieces turn as fast as is written', all.length > 30 && !wrong.length, wrong.join() || all.length); ok('and are whole cycles long', !cut.length, cut.join()); }
  const table = h.slice(h.indexOf('ENG_SEQ[EV_KINDS] = {') + 21, h.indexOf('// Each kind')).match(/\{[^{}]*\}/g).map((row) => row.slice(1, -1).split(',').map((s) => s.trim()));
  ok('a row a voice', table.length === VOICES.length, table.length);
  table.forEach((row, k) => {
    const kind = VOICES[k]; if (row.length < 2) return;
    const [, , clip, stop, rate, gain, catches, from, to, stopGain, fade, stopDur] = row, n = (x) => Number(x), name = (x) => (x === 'SC_NONE' ? null : x.slice(3));
    if (!name(clip)) return; const start = seconds(name(clip)) / n(rate), end = seconds(name(stop)) / n(rate);
    // the engine fires while its recording still plays; the running voice is at least half up before it ends; and the old voice has wound out before the stop's does
    ok(`${kind}: it catches inside its recording (${start.toFixed(2)} s)`, n(catches) < start && (n(from) + n(to)) / 2 <= start && n(from) < n(to), `catches ${catches}, in ${from}..${to}`);
    ok(`${kind}: it winds out inside its recording (${end.toFixed(2)} s)`, n(fade) <= end && n(fade) < n(stopDur) && gain > 0 && stopGain > 0, `fade ${fade}`);
  });
}


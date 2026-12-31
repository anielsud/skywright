// Node suite: places entered and left, one after another (kern/here.h, src/worldK.js): islands, the canyon, islands again, the canyon again. Each is lived in for a while: a car driven off
// and a plane in the air over it, its traffic and people about, somebody on foot. What a place's C++ kept lies in a heap of its own, all of it back when the place is left (and written over
// here, so that whatever still read it would come out otherwise); the session's is then what it was after the visit before; and what went on is the same the second time, to the bit.
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { CameraRig } from './rigk.js';
import { Effects } from '../../src/effects.js';
import { Traffic } from '../../src/traffic.js';
import { SonicFX } from '../../src/sonic.js';
import { aircraftLights } from '../../src/navLights.js';
import { Callouts } from '../../src/callouts.js';
import { PlayPart as PlayK } from './pieces.js';
import { RoundK } from './frame.js';
import { KeptK } from '../../src/keptK.js';
import { Stage } from '../../src/place.js';
import { fixedOf } from '../../src/lentK.js';
import { trafficModels } from '../../src/trafficModels.js';
import { nodeWorld } from './node/world.mjs';
import { LOCATIONS } from '../../src/world.js';
import { loadReal } from '../../src/realworld.js';
import { placesReady } from '../../src/placeModels.js';
import { picturesReady } from '../../src/pictures.js';
import { STEP } from '../../src/stepClock.js';
export const nodeSuite = { files: ['kern/here.h', 'kern/mem.h', 'kern/show.h', 'kern/game.cpp', 'src/worldK.js', 'src/lentK.js', 'src/showK.js', 'src/world.js', 'src/squares.js', 'src/keptK.js', 'tools/test/places.js'] };
export const cases = () => [{ id: 'in and out', cost: 25 }, { id: 'two at once', cost: 1 }];

const use = (p = 0) => { const { E } = noWorld(), [pieces, bytes, blocks, held, first] = new Float64Array(E.memory.buffer, E.worldUse(p) >>> 0, 5); return { pieces, bytes, blocks, held, first }; };
// the runs of memory a place's heap is made of
function runs(p) { const { E } = noWorld(), out = [], { first } = use(p), U = new Uint32Array(E.memory.buffer); for (let a = first; a; a = U[a >>> 2]) { let b = a + 16; while (U[b >>> 2]) b += 16 + U[b >>> 2]; out.push([a, b + 16 - a]); } return out; }
// the blocks in use in a run: [where, how many bytes]
function blocks([a]) { const U = new Uint32Array(noWorld().E.memory.buffer), out = []; for (let b = a + 16; U[b >>> 2]; b += 16 + U[b >>> 2]) if (!(U[(b >>> 2) + 1] & 1)) out.push([b + 16, U[b >>> 2]]); return out; }
// what still points at one of those that went (starts): the module's own variables, the session's blocks (but for the scratch arenas', kern/cityNum.h T and K, 256 KB each, and a slab of the module's own, whatever its size: how much it holds is said in its head, kern/mem.h Slab. Nothing there is read again)
// (was: the variables as they were before any place: a word the same as then is no pointer into one, but a table's (160, 646 of a letter's outline, kern/letters.h, can read as any address))
// (still: the session's blocks as they were before the place: a stored file's words, the street cars' models, any table can read as an address too. One left by an earlier place was told of when that went)
const before = () => { const U = new Uint32Array(noWorld().E.memory.buffer); return new Map(runs(0).flatMap(blocks).map(([a, n]) => [a, U.slice(a >>> 2, (a + n) >>> 2)])); };
function pointing(starts, was, still) { const { E } = noWorld(), U = new Uint32Array(E.memory.buffer), [at, n] = fixedOf(E), out = [], look = (what, a, n, was) => { for (let i = a >>> 2; i < (a + n) >>> 2; i++) if (starts.has(U[i]) && !(was && was[i - (a >>> 2)] === U[i])) out.push(`${what} ${a}, ${i * 4 - a} on: ${U[i]}`); }; look('the variables', at, n, was); for (const r of runs(0)) for (const [a, n] of blocks(r)) if (n !== 262160 && U[(a >>> 2) + 1] !== n - 16) look(`the block of ${n}`, a, n, still.get(a)?.length === n >>> 2 ? still.get(a) : null); return out; }
const SPARE = 48; // (a block is up to so much more than was asked for, where what was free there was no bigger: kern/mem.h halloc cuts none smaller than 64 off)
const spoil = (L) => { const B = new Uint8Array(noWorld().E.memory.buffer); for (const [a, n] of L) B.fill(0xdb, a, a + n); };
// (what only goes once nothing holds it, a vehicle, a place's own module: made to go now)
async function swept() { setFlagsFromString('--expose-gc'); const gc = runInNewContext('gc'); for (let k = 0; k < 4; k++) { gc(); await new Promise((r) => setTimeout(r, 5)); } }
const seeded = (s) => () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
// what a place is like, and what goes on there: a line of numbers
const saw = { cars: 0 };
function live(w, env, presets) {
  const said = [], K = () => WorldK.of(w), car = presets.find((p) => /car|truck|buggy/i.test(p.name)) || presets[0], plane = presets.find((p) => /cessna|trainer|sport/i.test(p.name)) || presets[1], R = seeded(7), h = w.half;
  let sum = 0; for (let k = 0; k < 2000; k++) { const x = (R() * 2 - 1) * (k % 8 ? 900 : h * 1.1), z = (R() * 2 - 1) * (k % 8 ? 900 : h * 1.1), g = w.groundAt(x, z); sum += g.h * (k % 7 + 1) + g.n.x + w.maxGround(x, z); } said.push(['ground', sum]);
  const cam = new THREE.PerspectiveCamera(60, 1.6, 0.5, 20000), vel = new THREE.Vector3(); K().E.rdChance(0x9e3779b9); noWorld().E.rdChance(0x9e3779b9);
  // two flights, as the page has them (frame.js, as roundk.js flies them): the cars, the people, the sounds and the camera with them
  const over = []; for (const [what, D, air] of [['driven', car, false], ['flown', plane, true]]) {
    Math.random = seeded(5); w.wx.set({ windBase: [2, 0, -2.5], gust: [0, 0, 0], gustT: [0, 0, 0] }); const ac = new Aircraft(structuredClone(D), REALISM.pilot); ac.engineRunning = true; ac.spawn(env, new THREE.Vector3(80, 0, 0), 0.4, air ? { air: true, alt: w.loc.rwyH + 900, speed: 70 } : undefined);
    cam.position.copy(ac.x).add(vel.set(6, 4, 12)); const rig = new CameraRig(cam); rig.fresh(); const effects = new Effects({ flash: false, world: w }), traffic = new Traffic(new Stage(), w, presets), f = { ac, world: w, effects, traffic, env, sonic: new SonicFX(ac, effects), nav: aircraftLights(ac, { spot: true, phase: 0.3 }), callouts: new Callouts(ac), stallWarn: false, onFoot: false, debris: [], mission: null, rig };
    const play = (f.play = new PlayK({ world: w, ac, effects, traffic, running: true })), S = new KeptK(noWorld(), noWorld().E.gvSize()), round = new RoundK(f, rig, { sight: (q) => S.in(q), draw() {} }); traffic.vehicles.K.ready?.();
    for (let i = 0; i < 240; i++) { const L = round.frame(1 / 60, { pitch: 0, roll: 0, yaw: air ? 0 : 0.2, throttle: 1, rev: 0, hand: 0, brake: 0, flaps: 0 }, { foot: false, high: w.towns.tall, arm: w.pad?.armClear, warns: false }, cam.position, NaN, { rush: true, foot: false, shows: { rate: 1, metric: false, players: new Map() } }); ac.happened(L[0]); ac.after(); ac.events.length = 0; traffic.stream(1 / 60, effects, cam.position); w.t += 1 / 60; if (i % 4 === 0) { cam.updateMatrixWorld(); w.update(4 / 60, cam, ac.v, null); } }
    const at = new THREE.Vector3(), cars = traffic.vehicles.cars; said.push([what, ...ac.x.toArray(), ac.v.length(), ac.parts.filter((p) => p.alive).length, ...cam.position.toArray(), cars.length, cars.reduce((a, q) => { traffic.vehicles.where(q, at); return a + at.x - at.z + at.y; }, 0)]); saw.cars += cars.length;
    over.push(() => { round.end(); play.end(); effects.dispose(); f.sonic.dispose(); f.nav.dispose(); traffic.dispose(); rig.free(); S.end(); ac.end(); }); if (!air) over.pop()(); /* (the last one is still up when its World goes: main.js endFlight) */
  }
  return { went: JSON.stringify(said), over: over[0] };
}
export async function runCase(c, { presets }) {
  const out = [], ok = (name, good, why = '') => out.push({ name, ok: !!good, why: String(why) }), chance = Math.random, spoilt = [], points = [];
  if (c.id === 'two at once') { // the functions of each are each one's own, whatever order they are called in, and one's memory freed by the other's goes back where it is from
    const { E } = noWorld(), mk = () => { const w = { waterLevel: 0, loc: { rwyH: 0 }, ground: null, real: null, net: null, surfs: [], pad: null, layout: null, group: null }; return w; };
    const s0 = use(), A = mk(), B = mk(); let ka, kb; ka = WorldK.of(A); kb = WorldK.of(B); const a = ka.E, b = kb.E; ok('each its own', a.place && b.place && a.place !== b.place && a.answer() !== b.answer() && a.answer() !== E.answer() && a.events() !== b.events());
    a.rdChance(1); b.rdChance(2); E.rdChance(3); const u = use(a.place), v = use(b.place), s = use(), L = []; for (let k = 0; k < 300; k++) L.push([a, b, E][k % 3].halloc(100 + k * 37));
    const u1 = use(a.place), v1 = use(b.place), s1 = use(); ok('what is made in one is in its heap', u1.blocks === u.blocks + 100 && v1.blocks === v.blocks + 100 && s1.blocks === s.blocks + 100, JSON.stringify([u, u1, v, v1, s, s1]));
    L.forEach((p, k) => [b, E, a][k % 3].hfree(p)); const same = (x, y) => x.blocks === y.blocks && x.held === y.held; ok("given back through another's", same(use(a.place), u) && same(use(b.place), v) && same(use(), s), JSON.stringify([use(a.place), u, use(b.place), v, use(), s]));
    const again = []; for (let k = 0; k < 300; k++) again.push([a, b, E][k % 3].halloc(100 + k * 37) >>> 0); const R = [a, b, E].map((q) => runs(q.place)), out1 = again.filter((p, k) => !R[k % 3].some(([x, n]) => p >= x && p < x + n)); ok('...and is asked for there again, never of another', !out1.length, `${out1.length} of ${again.length} elsewhere`); again.forEach((p) => E.hfree(p));
    // (the page, asked something in the middle of one, asks another: it goes on where it was)
    let asked = 0; A.ground = { outside() { asked++; E.answer(); b.at(1, 2, 3); return 5; } }; B.ground = { outside: () => 9 }; const O = (q) => new Float64Array(E.memory.buffer, q.answer() >>> 0, 16); b.at(1, 2, 3); O(b)[0] = O(E)[0] = 77; a.at(1, 2, 3); ok('asked in the middle of one, it goes on there', asked > 0 && O(a)[0] === 5 && O(E)[0] === 77, JSON.stringify([asked, O(a)[0], O(b)[0], O(E)[0]]));
    const kept = E.halloc(4096) >>> 0; new Uint8Array(E.memory.buffer, kept, 4096).fill(7); a.halloc(3e6); const mine = b.halloc(5e6) >>> 0; new Uint8Array(b.memory.buffer, mine, 5e6).fill(9); const L1 = runs(a.place); ka.end(); spoil(L1); ok('one left: the other and the session as they were', new Uint8Array(b.memory.buffer, mine, 5e6).every((q) => q === 9) && new Uint8Array(E.memory.buffer, kept, 4096).every((q) => q === 7)); ok('nothing more is asked of what is left', a.halloc(64) === 0 && a.at(1, 2, 3) === 0);
    E.hfree(kept); kb.end(); ok("the session's heap as it was", same(use(), s0), JSON.stringify([s0, use()])); return out;
  }
  const stepped = STEP.on; STEP.on = true; /* (what a frame has time for, not by this machine's clock: fewer trees stood by the road on a busy one) */
  try {
    const seen = {}, after = [], ids = process.env.PLACES?.split(',') || ['islands', 'canyon', 'islands', 'canyon']; let peak = 0, room = 0; const [v0, vn] = fixedOf(noWorld().E), was = new Uint32Array(noWorld().E.memory.buffer).slice(v0 >>> 2, (v0 + vn) >>> 2);
    for (const id of ids) {
      await loadReal(LOCATIONS[id], 'low'); await placesReady(); await picturesReady(); await trafficModels('low'); /* (kept from the first time on; and one number for chance while it is built: what is only made the first time draws on it too, and the weather's own starts from it) */ Math.random = () => 0.37; const still = before(), { world: w, env } = await nodeWorld(id), { went, over } = live(w, env, presets), k = w.kern, end = k.end.bind(k), p = k.E.place; peak = Math.max(peak, use(p).bytes);
      let mine = null, gone, back = 0; const lentNow = () => fixedOf(noWorld().E)[2] - use().pieces; /* (all but the session's: another suite's World may be there still) */ k.end = () => { mine = [p, ...k.before.map((r) => r.deref()?.place).filter(Boolean)].flatMap(runs); for (const f of [...k.ends]) f(); const starts = new Set(mine.flatMap(blocks).map(([a]) => a)); back = lentNow(); end(); back -= lentNow(); spoil(mine); spoilt.push(mine.length); gone = starts; }; w.dispose(); over(); noWorld().E.areset(); noWorld().E.atrim(); points.push(...pointing(gone, was, still)); ok(`${id}: left`, mine?.length && w.kern === null); ok(`${id}: every piece of its memory back`, back === mine.length, `${back} of ${mine.length} pieces`);
      await swept(); const { E } = noWorld(); E.areset(); E.atrim(); const u = use(); after.push({ id, blocks: u.blocks, held: u.held }); if (seen[id]) ok(`${id}: as it was the first time`, seen[id] === went, seen[id] === went ? went.slice(0, 200) : `${seen[id]}, now ${went}`); else seen[id] = went; const size = E.memory.buffer.byteLength; if (after.length === 2) room = size; if (after.length > 2) ok(`${id}, again: no more memory than the first time round, but for where its gaps are`, size <= room * 1.25, `${size} of ${room}`);
    }
    const [, , a, b] = after; ok("the session's heap no more after the second round than the first", a.blocks <= after[1].blocks && b.blocks === after[1].blocks && Math.abs(b.held - after[1].held) <= SPARE * b.blocks, JSON.stringify(after)); ok('nothing of the session\'s points into what went', !points.length, points.slice(0, 5).join('; ')); ok('there was something to give back', peak > 5e6, `${(peak / 1e6).toFixed(1)} MB at most, ${spoilt} pieces`);
  } finally { Math.random = chance; STEP.on = stepped; }
  return out;
}

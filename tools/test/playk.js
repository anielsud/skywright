// Node suite: a flight's own part of a frame (kern/play.h, src/playK.js): scripted flights at uneven frame times, each to something that must come of it (a crash ends the flight, a building or a
// tree is hit, the engines start and stop, a boost, space), every number of the vehicle finite, what there is to hear sound, and nothing left of it.
import * as THREE from 'three';
import { WorldK, noWorld } from '../../src/worldK.js';
import { stepping } from '../../src/stepClock.js';
import { PlayPart, soundOf } from './pieces.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Effects } from '../../src/effects.js';
import { rng } from './bench.js';
export const nodeSuite = { files: ['kern/play.h', 'kern/parks.h', 'kern/flight.h', 'kern/traffic.h', 'kern/fx.h', 'src/playK.js', 'kern/engines.h', 'src/parksK.js', 'src/flightK.js', 'src/aircraft.js', 'tools/test/pieces.js', 'tools/test/playk.js'] };
const DT = [1 / 60, 1 / 60, 0.022, 0.07, 0.1, 1 / 120], on = (o) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, gas: 0, rev: 0, hand: 0, brake: 0, ...o }), wave = (i, a, b) => Math.sin(i / a) * b;
// each: its vehicle, how it starts, what the pilot does in frame i, how many frames; must: what has to have come of it (or it tested nothing)
const RUNS = [
  { id: 'take-off and aerobatics', car: 'Kestrel', world: 'islands', n: 1500, c: (i) => on({ throttle: i < 40 ? 0 : 1, pitch: i > 500 ? 0.5 + wave(i, 40, 0.5) : i > 380 ? 0.25 : 0, roll: i > 600 ? wave(i, 70, 1) : 0 }), must: ['started', 'flew'] },
  { id: 'parked till the engines stop', car: 'Kestrel', world: 'islands', n: 700, c: (i) => on({ throttle: i > 20 && i < 60 ? 0.05 : 0, brake: 1 }), must: ['started', 'stopped'] },
  { id: 'a dive into the ground', car: 'Kestrel', world: 'islands', n: 700, from: (ac, env) => ac.spawn(env, new THREE.Vector3(900, 0, 600), 0.6, { air: true, alt: 260, speed: 230, pitch: -1.45 }), air: true, c: () => on({ throttle: 1 }), must: ['crack'] },
  { id: 'a wreck slides to a stop', only: 'sim', car: 'Kestrel', world: 'islands', n: 1500, lies: 900, from: (ac, env) => ac.spawn(env, new THREE.Vector3(900, 0, 600), 0.6, { air: true, alt: 150, speed: 150, pitch: -0.7 }), air: true, c: () => on({ throttle: 1 }), must: ['slid', 'still'] }, // (its speed is its biggest piece's: #941)
  { id: 'a jumbo straight down', only: 'sim', car: 'Jumbo', world: 'islands', n: 500, from: (ac, env) => ac.spawn(env, new THREE.Vector3(900, 0, 600), 0.6, { air: true, alt: 500, speed: 260, pitch: -1.5 }), air: true, c: () => on({ throttle: 1 }), must: ['explosion', 'over'] },
  { id: 'a heavy landing', car: 'Jumbo', world: 'islands', n: 900, from: (ac, env) => ac.spawn(env, new THREE.Vector3(0, 0, 900), 0, { air: true, alt: 30, speed: 80, pitch: -0.2 }), air: true, c: (i) => on({ throttle: 0, pitch: -0.1 + wave(i, 25, 0.1) }), must: ['impact'] },
  { id: 'low through the trees', car: 'Kestrel', world: 'islands', n: 500, trees: true, air: true, c: (i) => on({ throttle: 0.7, pitch: wave(i, 30, 0.08) }), must: ['tree'] },
  { id: 'into a tower', car: 'Kestrel', world: 'nyc', n: 260, tower: true, air: true, c: () => on({ throttle: 1 }), must: ['building'] },
  { id: 'a car into walls', car: 'Dune Buggy', world: 'nyc', n: 900, walls: true, c: (i) => on(i % 220 < 150 ? { gas: 1, roll: wave(i, 60, 0.4) } : { rev: 1, roll: 0.5 }), must: ['wall'] },
  { id: 'a car driven about', car: 'Dune Buggy', world: 'islands', n: 1200, c: (i) => on({ gas: i < 30 || i % 300 > 240 ? 0 : 1, rev: i % 300 > 260 ? 1 : 0, roll: wave(i, 50, 0.9), hand: i % 200 > 185 ? 1 : 0 }), must: ['started'] },
  { id: 'a car among trees standing in one another', car: 'Dune Buggy', world: 'islands', n: 200, grown: true, from: (ac, env) => ac.spawn(env, new THREE.Vector3(566, 0, 843), -1.667, { air: true, alt: 6.3, speed: 30 }), c: () => on({ gas: 1 }), must: ['tree'] }, // (a part that meets one already down meets the next: where wood() grows these two)
  { id: 'a bike on the stunt park', car: 'Dirt Bike', world: 'canyon', n: 1100, park: true, c: () => on({ gas: 1 }), must: ['BOOST'] },
  { id: 'a boat on the water park', car: 'Speedboat', world: 'islands', n: 1100, water: true, c: () => on({ gas: 1 }), must: ['MEGA'] },
  { id: 'a rocket off its pad', car: 'Rocket', world: 'islands', n: 900, pad: true, c: (i) => on({ throttle: i > 60 ? 1 : 0, pitch: i > 700 ? 0.2 : 0 }), must: ['started', 'held', 'flew'] },
  { id: 'a helicopter held down till it lifts', car: 'Dragonfly', world: 'islands', n: 500, clamp: true, c: (i) => on({ throttle: Math.min(1, i / 300) }), must: ['held'] }, // (its lift grows slowly past its weight)
  { id: 'up to space', car: 'Rocket', world: 'islands', n: 500, from: (ac, env) => { ac.spawn(env, new THREE.Vector3(0, 0, 0), 0, { air: true, alt: 70000, speed: 100, pitch: Math.PI / 2 }); }, air: true, lift: true, c: () => on({ throttle: 1 }), must: ['SPACE'] },
  { id: 'a helicopter', car: 'Dragonfly', world: 'islands', n: 900, c: (i) => on({ throttle: i > 30 ? 0.8 : 0, pitch: i > 400 ? -0.2 : 0, roll: i > 400 ? wave(i, 60, 0.3) : 0, yaw: wave(i, 80, 0.3) }), must: ['started', 'flew'] },
];
export const cases = () => RUNS.map((r, k) => ({ id: r.id, run: r.id, R: r.only || (k % 2 ? 'sim' : 'arcade'), world: r.world, cost: 2 }));
const ENDS = { pieces: 'Kaboom', crashed: 'Crashed!', landing: 'Crash landing', under: 'Splashdown' };
// what's told of a frame: sounds, writing, shakes
const page = () => { const T = { sounds: [], said: [], shake: 0, over: null, start: 0, stop: 0 }; return T; };
export async function runCase(c, { presets }) {
  const { worldAt } = await import('./node/world.mjs'), w = await worldAt(c.world), { world, env } = w, r = RUNS.find((q) => q.id === c.run), cam = new THREE.Vector3(), design = presets.find((p) => p.name === r.car), woods = {};
  const place = (ac) => {
    world.reset(); world.flora?.reset(); if (r.grown) wood(world); world.gust.set(0, 0, 0); world.gustT.set(0, 0, 0); /* (no trees but those the run grows: none left from a case before) */ if (r.from) r.from(ac, env);
    else if (r.park) { const P = world.stunts.park; ac.spawn(env, P.start.pos, P.start.heading); } else if (r.water) { const P = world.waterParks.start; ac.spawn(env, P.at(0), P.heading); }
    else if (r.pad) { world.pad.setStand(ac.design); const P = world.pad.spawnPose(); ac.spawn(env, P.origin, P.heading, { pitch: Math.PI / 2 }); ac.q.copy(P.q); ac.x.copy(ac.com).applyQuaternion(P.q).add(P.origin); ac.rest(env); world.pad.N[1] = 1; /* (its arm swung clear: armT) */ }
    else if (r.tower || r.walls) { const [B, x, z, y] = tower(world, r.walls ? 6 : 60 /* (it climbs, that fast: from further off it is over a low one) */, !!r.walls); ac.spawn(env, new THREE.Vector3(x, 0, z), Math.atan2(B.ux, B.uz), r.walls ? {} : { air: true, alt: y, speed: 110 }); }
    else if (r.trees) { const t = (woods[r.id] ||= wood(world)); grow(world, t.at); ac.spawn(env, new THREE.Vector3(t[0], 0, t[2] + 180), 0, { air: true, alt: 9, speed: 60 }); } else { const R = world.runway; ac.spawn(env, new THREE.Vector3(R.x, 0, R.len / 2 - 60), 0); }
    if (r.lift) ac.v.set(0, 1700, 0);
  };
  for (const M of [WorldK.of(world), noWorld()]) M.E.rdChance(7);
  const ac = new Aircraft(structuredClone(design), REALISM[c.R]); place(ac); const T = page(), effects = new Effects({ flash: false, world }), traffic = { vehicles: { K: { S: 0 }, contacts: () => ({ bump: 0, knocked: false }) }, birdStrikes: () => [] };
  ac.engineRunning = !!r.air; const K = new PlayPart({ world, ac, effects, traffic, running: !!r.air }); if (r.clamp) world.pad.N[1] = 1; if (r.pad || r.clamp) K.clamp();
  const played = (L) => { T.shake += K.look().out[6]; for (const { kind, a } of L) if (kind === 'sound') T.sounds.push(soundOf(a)[0]); else if (kind === 'engineoff') T.stop++; else if (kind === 'engineon') T.start++; else if (kind === 'struck') T.said.push(a[0] ? 'into a building' : 'into a tree'); else if (kind === 'height') { T.said.push(['stratosphere', '', '', '', '', 'SPACE!'][a[0]]); } };
  let bad = '', flew = false, held = false, heldLast = false, hit = false, after = 0, n = 0, slid = false;
  for (let i = 0; i < r.n && after < (r.lies || 20); i++, n++) {
    const dt = DT[(i * 7 + (i >> 3)) % 6], L = K.fly(dt, r.c(i), env, { high: world.towns.tall || world.destruct.tops, arm: world.pad?.armClear, warns: true, sound: true }), o = K.look().out, [dts, h, parts] = o; ac.happened(L); played(L);
    for (const e of ac.events) { if (e.type === 'msg') T.said.push(e.text); if (e.type === 'wreck') T.said.push('CRASH!'); } ac.events.length = 0; for (const m of (world.stunts || world.waterParks)?.K.said(L, ac) || []) T.said.push(m.center || '', m.toast || '');
    cam.copy(ac.x).add(new THREE.Vector3(12, 5, 30)); effects.update(dts, world.windBase); if (world.destruct.info().buildings) for (let k = 0; k < parts; k++) world.destruct.update(h, effects, cam, null);
    K.over(T.over !== null); played(K.listen(dt, cam, new THREE.Vector3(3, 1, -40), false)); if (K.ended) T.over ??= ENDS[K.ended]; if (T.over !== null) after++;
    const S = K.sounds; if (![...ac.x.toArray(), ...ac.v.toArray(), ...ac.q.toArray(), K.t, K.scale, S.doppler, S.groundSpeed, K.agl, ...K.pieces().flatMap((d) => d.x.toArray())].every(Number.isFinite)) bad ||= `frame ${i}: not a number`;
    if (ac.dead) { const P = K.pieces(), b = P.reduce((q, p) => (!q || p.mass > q.mass ? p : q), null), s = b && b.sleep <= 2 ? b.v.length() : 0; slid ||= s > 5; if (Math.abs(ac.airspeed - (s < 0.5 ? 0 : s)) > 1e-6 || Math.abs(ac.v.length() - ac.airspeed) > 1e-6) bad ||= `frame ${i}: a wreck at ${s.toFixed(1)} m/s said to go ${ac.airspeed.toFixed(1)}`; }
    if (!ac.dead && !(ac.x.y > world.heightAt(ac.x.x, ac.x.z) - 3)) bad ||= `frame ${i}: under the ground`;
    flew ||= !ac.onGround && ac.v.length() > (r.car === 'Dragonfly' ? 3 : 30); held ||= K.held; heldLast = K.held; hit ||= T.shake > 0;
  }
  const said = [...T.said, ...T.sounds].join(' '), did = { started: T.start > 0, stopped: T.stop > 0, flew, over: T.over !== null, held: held && !heldLast, wall: hit, slid, still: ac.dead && ac.airspeed === 0 };
  const p = K.p; K.end(); effects.dispose(); ac.end();
  return [{ name: `${c.id}: finite, over the ground, ended cleanly`, ok: !bad && !!p && !K.p, why: bad || `${n} frames` }, { name: `${c.id}: it did what it was to`, ok: r.must.every((k) => did[k] ?? said.includes(k)), why: r.must.map((k) => `${k} ${!!(did[k] ?? said.includes(k))}`).join(', ') + ` (${[...new Set(T.said)].slice(0, 8).join('; ')})` }];
}
// a tall building with nothing before it for `far` metres: [its wall box, where to start, how high up it to aim]
function tower(w, far, low) {
  const p = new THREE.Vector3(), L = w.wallBoxes(0, 0, 900, []).filter((b) => b.y1 - b.y0 > 25 && Math.min(b.hl, b.hw) > 5 && b.e?.dk).sort((a, b) => a.x ** 2 + a.z ** 2 - b.x ** 2 - b.z ** 2 || a.x - b.x);
  for (const B of L) { const g = w.groundAt(B.x, B.z).h, up = low ? 1.5 : (B.y1 - g) * 0.5, on = (d) => w.treeHit(p.set(B.x + B.ux * d, g + up, B.z + B.uz * d), false); let first = null; for (let d = B.hl + far + 10; d > 0; d -= 1) if (on(d)) { first = d; break; } if (first !== null && first < B.hl + 2) { const x = B.x + B.ux * (B.hl + far), z = B.z + B.uz * (B.hl + far); return [B, x, z, low ? up : g + up - w.groundAt(x, z).h]; } /* (as high over the ground it starts from as that point of the wall is) */ } throw new Error('no tower stands clear');
}
// the trees round a place, grown (the game's own)
function grow(w, at) { stepping(() => { for (let k = 0; k < 60; k++) { w.flora.update(at, 100); if (!w.flora.grove.left(400)) break; } }); }
// a wood for both: the game's own, grown there; [x, foot, z]: a tall tree of it on flat ground, with `run` metres of flat ground before it
function wood(w, run = 180) {
  const R = rng(3), H = WorldK.of(w).hits; for (let i = 0; i < 4e5; i++) { const x = (R() - 0.5) * 6000, z = (R() - 0.5) * 6000, h = [0, 1, 2, 3, 4].map((k) => w.heightAt(x, z + k * 40)); if (Math.min(...h) < w.waterLevel + 3 || Math.max(...h) - Math.min(...h) > 5) continue;
    const at = new THREE.Vector3(x, h[0], z); grow(w, at); const t = H.trunks(x, z, 60).find((q) => q[4] > 11); if (t) return Object.assign(t, { at }); } throw new Error('no wood on flat ground');
}

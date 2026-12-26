// Node suite: a flight's frame (kern/play.h, src/playK.js) against the JavaScript it was (tools/test/ref/play.js): the same scripted flights flown twice from the same start, at even and uneven
// frame times: the vehicle, its damage, the clock and the engines the same in every frame, the same heard, said and shaken, the flight over at the same moment for the same reason.
import * as THREE from 'three';
import { oldPlay } from './ref/play.js';
import { OldHits } from './ref/hits.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { stepping } from '../../src/stepClock.js';
import { OldPlay as PlayK, soundOf } from './ref/stepParts.js';
import { VOICES } from '../../src/soundClips.js';
import { ENG_SEQ } from './ref/sound/audio.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { Aircraft as Was } from './ref/vessel/aircraft.js';
import { Effects } from '../../src/effects.js';
import { rng } from './bench.js';
export const nodeSuite = { files: ['kern/play.h', 'kern/parks.h', 'kern/flight.h', 'kern/traffic.h', 'kern/fx.h', 'src/playK.js', 'kern/engines.h', 'src/parksK.js', 'src/flightK.js', 'src/aircraft.js', 'tools/test/ref/play.js', 'tools/test/playk.js'] };
const DT = [1 / 60, 1 / 60, 0.022, 0.07, 0.1, 1 / 120], on = (o) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, gas: 0, rev: 0, hand: 0, brake: 0, ...o }), wave = (i, a, b) => Math.sin(i / a) * b;
// each: its vehicle, how it starts, what the pilot does in frame i, how many frames; must: what has to have come of it (or it tested nothing)
const RUNS = [
  { id: 'take-off and aerobatics', car: 'Kestrel', world: 'islands', n: 1500, c: (i) => on({ throttle: i < 40 ? 0 : 1, pitch: i > 500 ? 0.5 + wave(i, 40, 0.5) : i > 380 ? 0.25 : 0, roll: i > 600 ? wave(i, 70, 1) : 0 }), must: ['started', 'flew'] },
  { id: 'parked till the engines stop', car: 'Kestrel', world: 'islands', n: 700, c: (i) => on({ throttle: i > 20 && i < 60 ? 0.05 : 0, brake: 1 }), must: ['started', 'stopped'] },
  { id: 'a dive into the ground', car: 'Kestrel', world: 'islands', n: 700, from: (ac, env) => ac.spawn(env, new THREE.Vector3(900, 0, 600), 0.6, { air: true, alt: 260, speed: 230, pitch: -1.45 }), air: true, c: () => on({ throttle: 1 }), must: ['crack'] },
  { id: 'a jumbo straight down', only: 'sim', car: 'Jumbo', world: 'islands', n: 500, from: (ac, env) => ac.spawn(env, new THREE.Vector3(900, 0, 600), 0.6, { air: true, alt: 500, speed: 260, pitch: -1.5 }), air: true, c: () => on({ throttle: 1 }), must: ['explosion', 'over'] },
  { id: 'a heavy landing', car: 'Jumbo', world: 'islands', n: 900, from: (ac, env) => ac.spawn(env, new THREE.Vector3(0, 0, 900), 0, { air: true, alt: 30, speed: 80, pitch: -0.2 }), air: true, c: (i) => on({ throttle: 0, pitch: -0.1 + wave(i, 25, 0.1) }), must: ['impact'] },
  { id: 'low through the trees', car: 'Kestrel', world: 'islands', n: 500, trees: true, air: true, c: (i) => on({ throttle: 0.7, pitch: wave(i, 30, 0.08) }), must: ['tree'] },
  { id: 'into a tower', car: 'Kestrel', world: 'nyc', n: 260, tower: true, air: true, c: () => on({ throttle: 1 }), must: ['building'] },
  { id: 'a car into walls', car: 'Dune Buggy', world: 'nyc', n: 900, walls: true, c: (i) => on(i % 220 < 150 ? { gas: 1, roll: wave(i, 60, 0.4) } : { rev: 1, roll: 0.5 }), must: ['wall'] },
  { id: 'a car driven about', car: 'Dune Buggy', world: 'islands', n: 1200, c: (i) => on({ gas: i < 30 || i % 300 > 240 ? 0 : 1, rev: i % 300 > 260 ? 1 : 0, roll: wave(i, 50, 0.9), hand: i % 200 > 185 ? 1 : 0 }), must: ['started'] },
  { id: 'a car among trees standing in one another', car: 'Dune Buggy', world: 'islands', n: 200, grown: true, from: (ac, env) => ac.spawn(env, new THREE.Vector3(566, 0, 843), -1.667, { air: true, alt: 1.2, speed: 30 }), c: () => on({ gas: 1 }), must: ['tree'] }, // (a part that meets one already down meets the next: where wood() grows these two)
  { id: 'a bike on the stunt park', car: 'Dirt Bike', world: 'canyon', n: 1100, park: true, c: () => on({ gas: 1 }), must: ['BOOST'] },
  { id: 'a boat on the water park', car: 'Speedboat', world: 'islands', n: 1100, water: true, c: () => on({ gas: 1 }), must: ['MEGA'] },
  { id: 'a rocket off its pad', car: 'Rocket', world: 'islands', n: 900, pad: true, c: (i) => on({ throttle: i > 60 ? 1 : 0, pitch: i > 700 ? 0.2 : 0 }), must: ['started', 'held', 'flew'] },
  { id: 'a helicopter held down till it lifts', car: 'Dragonfly', world: 'islands', n: 500, clamp: true, c: (i) => on({ throttle: Math.min(1, i / 300) }), must: ['held'] }, // (its lift grows slowly past its weight)
  { id: 'up to space', car: 'Rocket', world: 'islands', n: 500, from: (ac, env) => { ac.spawn(env, new THREE.Vector3(0, 0, 0), 0, { air: true, alt: 70000, speed: 100, pitch: Math.PI / 2 }); }, air: true, lift: true, c: () => on({ throttle: 1 }), must: ['SPACE'] },
  { id: 'a helicopter', car: 'Dragonfly', world: 'islands', n: 900, c: (i) => on({ throttle: i > 30 ? 0.8 : 0, pitch: i > 400 ? -0.2 : 0, roll: i > 400 ? wave(i, 60, 0.3) : 0, yaw: wave(i, 80, 0.3) }), must: ['started', 'flew'] },
];
export const cases = () => RUNS.flatMap((r) => ['arcade', 'sim'].filter((R) => (r.only || R) === R).map((R) => ({ id: `${r.id}, ${R}`, run: r.id, R, world: r.world, cost: 3 })));
const chance = new Set(['chirp']), near = (a, b, k = 1e-6) => a === b || (a == null && b == null) || (Number.isNaN(a) && Number.isNaN(b)) || Math.abs(a - b) <= k * (1 + Math.abs(a));
// the engines as the mixer has them: a row a voice (kern/play.h Voice, engines.h EV_*), in the same frame's memory
const engines = (K, ac) => { const V = K.look().voices; return VOICES.flatMap((sound, k) => { const o = k * 16; if (!V[o]) return []; const e = { sound, count: V[o], rpm: V[o + 1], spoolT: V[o + 2], idleRpm: V[o + 3], maxRpm: V[o + 4], vmax: V[o + 6], ab: V[o + 7] !== 0, burning: V[o + 8] !== 0, dmg: V[o + 9], blades: V[o + 10], pos: new THREE.Vector3(V[o + 13], V[o + 14], V[o + 15]) }; if (V[o + 5] >= 0) e.bite = V[o + 5]; if (sound === 'rotor') { e.load = V[o + 11]; e.tail = V[o + 12] !== 0; } return [e]; }); };
// what's told of a frame, by either: sounds, writing, shakes
const page = () => { const T = { sounds: [], said: [], shake: 0, shock: 0, over: null, start: 0, stop: 0 }; return { T, audio: { play: (n, p = 1) => T.sounds.push([n, p]), strain() {}, mission() {}, engineStart: (kinds) => (T.start++, Math.max(0, ...kinds.map((k) => (ENG_SEQ[k] ? ENG_SEQ[k].catch + 0.6 : 0)))), engineStop: () => T.stop++ }, hud: { toast: (t) => T.said.push(t), center: (t) => T.said.push(t) }, rig: { mode: 'chase', vel: new THREE.Vector3(3, 1, -40), shake: (p) => { T.shake = Math.min(2, T.shake + p); }, curStation: () => null }, post: { shock: (p) => { T.shock += p; } }, showEnd: (t) => { T.over ??= t; } }; };
const HEARD = ['doppler', 'groundSpeed', 'slip', 'wheelV', 'buffet', 'rattle'], ENDS = { pieces: 'Kaboom', crashed: 'Crashed!', landing: 'Crash landing', under: 'Splashdown' };
export async function runCase(c, { presets }) {
  const { worldAt } = await import('./node/world.mjs'), w = await worldAt(c.world), { world, env } = w, r = RUNS.find((q) => q.id === c.run), cam = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), userData: {} }, design = presets.find((p) => p.name === r.car);
  const place = (ac) => {
    world.reset(); world.flora?.reset(); if (r.grown) wood(world); OldHits.of(world).reset(); world.gust.set(0, 0, 0); world.gustT.set(0, 0, 0); /* (no trees but those the run grows: none left from a case before) */ if (r.from) r.from(ac, env);
    else if (r.park) { const P = world.stunts.park; ac.spawn(env, P.start.pos, P.start.heading); } else if (r.water) { const P = world.waterParks.start; ac.spawn(env, P.at(0), P.heading); }
    else if (r.pad) { world.pad.setStand(ac.design); const P = world.pad.spawnPose(); ac.spawn(env, P.origin, P.heading, { pitch: Math.PI / 2 }); ac.q.copy(P.q); ac.x.copy(ac.com).applyQuaternion(P.q).add(P.origin); ac.rest(env); world.pad.N[1] = 1; /* (its arm swung clear: armT) */ }
    else if (r.tower || r.walls) { const [B, x, z, y] = tower(world, r.walls ? 6 : 200, !!r.walls); ac.spawn(env, new THREE.Vector3(x, 0, z), Math.atan2(B.ux, B.uz), r.walls ? {} : { air: true, alt: y, speed: 110 }); }
    else if (r.trees) { const t = (woods[r.id] ||= wood(world)); grow(world, t.at); OldHits.of(world).again(); ac.spawn(env, new THREE.Vector3(t[0], 0, t[2] + 180), 0, { air: true, alt: 9, speed: 60 }); } else { const R = world.runway; ac.spawn(env, new THREE.Vector3(R.x, 0, R.len / 2 - 60), 0); }
    if (r.lift) ac.v.set(0, 1700, 0);
  };
  const woods = {}, fly = (now) => {
    const ac = new (now ? Aircraft : Was)(structuredClone(design), REALISM[c.R]); place(ac); const q = page(), dents = [], told = ac.happened; ac.happened = function (L) { for (const { kind, part, a } of L) if (now && kind === 'deform' && a[6] >= 0.01) dents.push(`${ac.parts[part].i} ${a[6].toFixed(5)}`); return told.call(this, L); }; if (!now) { const dent = ac.deform; ac.deform = function (p, at, way, k) { if (k >= 0.01) dents.push(`${p.i} ${k.toFixed(5)}`); return dent.call(this, p, at, way, k); }; } const effects = new Effects({ flash: false, world }), out = [], traffic = { vehicles: { K: { S: 0 }, contacts: () => ({ bump: 0, knocked: false }) }, birdStrikes: () => [] };
    const f = { ac, world, effects, traffic, env, debris: [], scene: { add() {} }, timeScale: 1, slowmo: 0, lastSlowmo: -99, endT: null, stallWarn: !ac.isCar && !ac.isBoat && !ac.isHeli && !ac.isRocket, eng: { on: !!r.air, hold: 0, idleT: 0 }, onFoot: false }; ac.engineRunning = !!r.air;
    const K = now ? new PlayK({ world, ac, effects, traffic, running: !!r.air }) : oldPlay({ ...q, flightCam: cam }); if (r.clamp) world.pad.N[1] = 1; /* (its arm swung clear: armT) */ if (r.pad || r.clamp) { if (now) K.clamp(); else f.clamp = { x: ac.x.clone(), q: ac.q.clone() }; }
    const played = (L) => { const o = K.look().out; q.T.shake += o[6]; q.T.shock += o[7]; /* (as main.js played: after each of the frame's three calls) */ for (const { kind, a } of L) if (kind === 'sound') q.audio.play(soundOf(a)[0], a[1]); else if (kind === 'engineoff') q.audio.engineStop(); else if (kind === 'engineon') q.T.start++; else if (kind === 'struck') q.T.said.push(a[0] ? 'into a building' : 'into a tree'); else if (kind === 'height') { if (a[0] === 5) q.rig.shake(0.3); q.T.said.push(['stratosphere', '', '', '', '', 'SPACE!'][a[0]]); } };
    for (let i = 0; i < r.n; i++) {
      const dt = DT[(i * 7 + (i >> 3)) % 6], C = r.c(i); q.T.sounds.length = 0; q.T.said.length = 0; q.T.shake = q.T.shock = 0; let heard, h, parts, dts;
      if (now) {
        const L = K.fly(dt, C, env, { high: world.towns.tall || world.destruct.tops, arm: world.pad?.armClear, warns: f.stallWarn, sound: true }); const o = K.look().out; [dts, h, parts] = o; ac.happened(L); played(L);
        for (const e of ac.events) { if (e.type === 'msg') q.hud.toast(e.text); if (e.type === 'gear') q.audio.play('gear'); if (e.type === 'rocket') q.audio.play('rocket'); if (e.type === 'wreck') q.hud.center('CRASH!'); if (e.type === 'landing') q.hud.toast('landed'); } ac.events.length = 0;
        for (const m of (world.stunts || world.waterParks)?.K.said(L, ac) || []) { if (m.center) q.hud.center(m.center); if (m.toast) q.hud.toast(m.toast); } f.debris = K.pieces();
      } else { [dts, h, parts] = K.step(f, C, dt); }
      cam.position.copy(ac.x).add(new THREE.Vector3(12, 5, 30)); effects.update(dts, world.windBase); if (world.destruct.info().buildings) for (let k = 0; k < parts; k++) world.destruct.update(h, effects, cam.position, null);
      if (now) { K.over(q.T.over !== null); played(K.listen(dt, cam.position, q.rig.vel, false)); if (K.ended) q.showEnd(ENDS[K.ended]); heard = { ...K.sounds, engines: engines(K, ac), high: K.high, agl: K.agl, water: K.water }; }
      else { K.listen(f, dt); f.shownEnd = q.T.over !== null; const H = f.heard; heard = { ...H, high: H.music === 'cruise', agl: H.amb.agl, water: H.amb.waterNear }; }
      const E = f.eng; out.push({ x: ac.x.toArray(), v: ac.v.toArray(), q: ac.q.toArray(), w: ac.w.toArray(), dmg: ac.parts.map((p) => (p.alive ? p.dmg : -1)), t: now ? K.t : f.t, scale: now ? K.scale : f.timeScale, on: now ? K.on : E.on, hold: Math.max(0, now ? K.hold : E.hold), held: now ? K.held : !!f.clamp, tOff: now ? K.tOff : f.tOff ?? null, turn: now ? K.turn : f.turn || 0, thr: ac.ctl.throttle, brake: ac.brake,
        sounds: q.T.sounds.filter(([n]) => !chance.has(n) && n !== 'warn' && n !== 'ring').map(([n, p]) => `${n} ${p.toFixed(3)}`), said: [...q.T.said], shake: q.T.shake, shock: q.T.shock, over: q.T.over, dents: dents.splice(0).join(), start: q.T.start, stop: q.T.stop, debris: f.debris.map((d) => d.x.toArray()), heard, ground: ac.onGround, speed: ac.v.length() });
      if (q.T.over !== null && out.length > 30 && out.at(-20).over !== null) break;
    }
    if (now) K.end(); effects.dispose(); ac.end(); return out;
  };
  /* (a part that breaks off is kicked by chance, and time slows or not by how fast it leaves; sparks and dust draw from the same chance, in another order in each. From nought it is always nought: the same for both) */
  const chanceFrom = (n) => { for (const M of [WorldK.of(world), noWorld()]) M.E.rdChance(n); }; let A, B; chanceFrom(0); try { A = fly(false); B = fly(true); } finally { chanceFrom(0x9e3779b9); } let bad = '', at = 0; const n = Math.min(A.length, B.length), say = (what, a, b) => { if (!bad) bad = `frame ${at}: ${what} ${JSON.stringify(b)}, not ${JSON.stringify(a)}`.slice(0, 300); }, set = (L) => L.filter((s) => !/land|Firm|Nice|Butter|Ouch|Bird|sky|stars|space|Astronaut|weather|strato|SPACE/i.test(s)).sort().join('|');
  for (; at < n && !bad; at++) {
    const a = A[at], b = B[at]; for (const k of ['x', 'v', 'q', 'w', 'dmg']) if (a[k].length !== b[k].length || a[k].some((v, i) => !near(v, b[k][i], 1e-5))) say(k, a[k].slice(0, 6), b[k].slice(0, 6));
    for (const k of ['t', 'scale', 'hold', 'tOff', 'turn', 'thr', 'brake', 'shake', 'shock']) if (!near(+a[k] || 0, +b[k] || 0, 1e-5)) say(k, a[k], b[k]); for (const k of ['on', 'held', 'start', 'stop', 'dents']) if (a[k] !== b[k]) say(k, a[k], b[k]); if ((a.over === null) !== (b.over === null) || (a.over && !a.over.startsWith(b.over))) say('over', a.over, b.over);
    const sa = a.sounds.filter((s) => !/^impact/.test(s) || !a.debris.length).sort().join(), sb = b.sounds.filter((s) => !/^impact/.test(s) || !b.debris.length).sort().join(); if (sa !== sb) say('heard', sa, sb); /* (a piece's knock on the ground is heard by chance) */
    const said = (L) => set(L.filter((s) => !/^into a/.test(s))); if (said(a.said) !== said(b.said)) say('said', said(a.said), said(b.said));
    for (const k of HEARD) if (!near(a.heard[k], b.heard[k], 1e-4)) say(k, a.heard[k], b.heard[k]); for (const k of ['surface', 'gear', 'onGround', 'high']) if (a.heard[k] !== b.heard[k]) say(k, a.heard[k], b.heard[k]); for (const k of ['agl', 'water']) if (!near(a.heard[k], b.heard[k], 1e-3)) say(k, a.heard[k], b.heard[k]);
    const F = [a.heard.fire, b.heard.fire]; if (!F[0] !== !F[1] || (F[0] && (!near(F[0].amt, F[1].amt, 1e-5) || F[0].pos.distanceTo(F[1].pos) > 1e-2))) say('fire', F[0], F[1]);
    const Ea = a.heard.engines, Eb = b.heard.engines; if (Ea.length !== Eb.length) say('engines', Ea.length, Eb.length); else for (const e of Ea) { const g = Eb.find((o) => o.sound === e.sound); if (!g) { say('engine', e.sound, null); break; } for (const k of ['count', 'rpm', 'spoolT', 'idleRpm', 'maxRpm', 'vmax', 'dmg', 'blades', 'bite', 'load']) if (!near(e[k] ?? 0, g[k] ?? 0, 1e-5)) say(`${e.sound} ${k}`, e[k], g[k]); if (!!e.ab !== g.ab || !!e.burning !== g.burning || !!e.tail !== !!g.tail || e.pos.distanceTo(g.pos) > 1e-2) say(`${e.sound}`, e, g); }
  }
  const scrapes = (L) => L.filter((b) => b.heard.scrape > 0).length, sA = scrapes(A), sB = scrapes(B); if (!bad && (Math.min(sA, sB) ? Math.max(sA, sB) > 3 * Math.min(sA, sB) + 30 : Math.max(sA, sB) > 30)) bad = `scraping heard in ${sB} frames, not ${sA}`; /* (each contact is heard by chance) */ if (!bad && A.length !== B.length) bad = `${B.length} frames, not ${A.length}`; const said = B.flatMap((b) => [...b.said, ...b.sounds]).join(' '), last = B.at(-1), did = { started: last.start > 0, stopped: last.stop > 0, flew: B.some((b) => !b.ground && b.speed > (r.car === 'Dragonfly' ? 3 : 30)), over: last.over !== null, held: B.some((b) => b.held) && !last.held, wall: B.some((b) => b.shake > 0) };
  return [{ name: `${c.id}: every frame the same`, ok: !bad, why: bad || `${n} frames` }, { name: `${c.id}: it did what it was to`, ok: r.must.every((k) => did[k] ?? said.includes(k)), why: r.must.map((k) => `${k} ${!!(did[k] ?? said.includes(k))}`).join(', ') + ` (${[...new Set(B.flatMap((b) => b.said))].slice(0, 8).join('; ')})` }];
}
// a tall building with nothing before it for `far` metres: [its wall box, where to start, how high up it to aim]
function tower(w, far, low) {
  const p = new THREE.Vector3(), L = w.wallBoxes(0, 0, 900, []).filter((b) => b.y1 - b.y0 > 25 && Math.min(b.hl, b.hw) > 5 && b.e?.dk).sort((a, b) => a.x ** 2 + a.z ** 2 - b.x ** 2 - b.z ** 2 || a.x - b.x);
  for (const B of L) { const g = w.groundAt(B.x, B.z).h, up = low ? 1.5 : (B.y1 - g) * 0.5, on = (d) => w.treeHit(p.set(B.x + B.ux * d, g + up, B.z + B.uz * d), false); let first = null; for (let d = B.hl + far + 10; d > 0; d -= 1) if (on(d)) { first = d; break; } if (first !== null && first < B.hl + 2) return [B, B.x + B.ux * (B.hl + far), B.z + B.uz * (B.hl + far), up]; } throw new Error('no tower stands clear');
}
// the trees round a place, grown (the game's own)
function grow(w, at) { stepping(() => { for (let k = 0; k < 60; k++) { w.flora.update(at, 100); if (!w.flora.grove.left(400)) break; } }); }
// a wood for both: the game's own, grown there; [x, foot, z]: a tall tree of it on flat ground, with `run` metres of flat ground before it
function wood(w, run = 180) {
  const R = rng(3), H = WorldK.of(w).hits; for (let i = 0; i < 4e5; i++) { const x = (R() - 0.5) * 6000, z = (R() - 0.5) * 6000, h = [0, 1, 2, 3, 4].map((k) => w.heightAt(x, z + k * 40)); if (Math.min(...h) < w.waterLevel + 3 || Math.max(...h) - Math.min(...h) > 5) continue;
    const at = new THREE.Vector3(x, h[0], z); grow(w, at); OldHits.of(w).again(); const t = H.trunks(x, z, 60).find((q) => q[4] > 11); if (t) return Object.assign(t, { at }); } throw new Error('no wood on flat ground');
}

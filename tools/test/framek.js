// Node suite: the flight's step in C++ (kern/step.h, src/runK.js) against the JavaScript it was (tools/test/ref/step.js): the same flights, by the same hand, in the same Worlds, New York's among them, into its towers and
// its low houses, by every kind of vehicle, in a storm, with the switches, the seats, on foot and back. After every frame, number for number: the vehicle and its parts, the camera, the clock, all the page is shown over the
// border (the readouts, the mixer's numbers, the state), every sound that is told and with what, how the buildings stand, the damage table, the particles.
//   FRAMEK_SAVE=folder: what each flight came to written there; FRAMEK_AGAINST=folder: compared with that too. FRAMEK_COUNT=1: how often the page and C++ call each other in a frame
import { calls } from './node/crossings.mjs';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { staged } from './runk.js';
import { WorldK } from '../../src/worldK.js';
import { CLIPS } from '../../src/soundClips.js';
import { DMG } from '../../src/buildings.js';
import { mulberry32 } from '../../src/noise.js';
import { asWas } from './ref/step.js';
import { packState } from './ref/peers.js';
import { PeersK } from '../../src/peersK.js';
import { encodeDesign } from '../../src/design.js';
const V = (...a) => new THREE.Vector3(...a), { FRAMEK_SAVE: SAVE, FRAMEK_AGAINST: AGAINST } = process.env, COUNT = calls.on;
export const nodeSuite = { files: ['kern/step.h', 'kern/run.h', 'kern/round.h', 'kern/play.h', 'kern/wreck.h', 'kern/sound.h', 'kern/heard.h', 'src/runK.js', 'src/destruction.js', 'src/walker.js', 'src/roundK.js', 'src/hitsK.js', 'src/cameras.js', 'src/readoutsK.js', 'tools/test/ref/step.js', 'tools/test/ref/stepParts.js', 'tools/test/ref/roundK.js', 'tools/test/ref/rig.js', 'tools/test/runk.js', 'tools/test/framek.js'], headless: true };

// a building of the World: of those over (tall) or under it, the n-th, far from the edge; and the vehicle put before it, flying at it
const buildings = (w) => { const T = w.towns, L = []; for (const g of [T.city ? null : T.grid, T.city?.grid]) if (g) for (const a of g.values()) for (const e of a) if (e.dk && !e.fixed && !e.through && !e.passage && e[3] > 6) L.push(e); return L.sort((a, b) => (a.dk < b.dk ? -1 : a.dk > b.dk ? 1 : a[1] - b[1])); };
const at = new Map(), pick = (w, tall, n) => { const k = `${w.loc.id} ${tall} ${n}`; if (!at.has(k)) { const L = buildings(w).filter((e) => (tall ? e[3] > 110 && e[4] > 14 : e[3] < 25 && e[4] > 5)); at.set(k, L[(n * 37) % L.length].slice(0, 9)); } return at.get(k); };
const into = (tall, n, speed, up = 0.6, back = 160) => (X) => { const F = X.F, e = pick(F.world, tall, n), a = 0.4 + n; F.ac.spawn(F.env, V(e[0] + Math.sin(a) * (e[4] + back), 0, e[2] + Math.cos(a) * (e[4] + back)), a, { air: true, alt: e[1] + e[3] * up - 0 + (tall ? 0 : 1), speed }); };
const does = (o) => (i, H, X) => o[i]?.(X, H), tap = (k) => (X, H) => H.tap(k), key = (k, down) => (X, H) => H.key(k, down), all = (...f) => (X, H) => f.forEach((g) => g(X, H));
const storm = (X) => { X.F.world.setWeather('storm'); X.F.world.wx.set({ windBase: [4, 0, -3], gust: [0, 0, 0], gustT: [0, 0, 0], nextBolt: 0.4 }); };
// something else flies it, round a circle, and lets go again
const led = (on) => (X) => { const F = X.F, { ac } = F, x0 = ac.x.clone(), t0 = F.t; F.steer = on ? () => { const a = (F.t - t0) * 0.4; ac.x.set(x0.x + Math.sin(a) * 200, x0.y + 40, x0.z - (1 - Math.cos(a)) * 200); ac.q.setFromAxisAngle(V(0, 1, 0), -a); ac.v.set(Math.cos(a) * 80, 0, -Math.sin(a) * 80); ac.w.set(0, 0, 0); ac.onGround = false; } : null; };
const RUNS = [
  { id: 'a jet into a tower, in a storm', car: 'Viper', world: 'nyc', frames: 420, cfg: { start: 'air' }, does: { 5: storm, 30: into(true, 1, 170), 31: key('Shift', true), 90: key('Shift', false), 200: into(true, 2, 120, 0.4), 330: into(false, 3, 90, 0.5) }, need: { blows: 3, falls: 2, thunder: 1, shaken: 20, slowed: 20 } },
  { id: 'a light plane at the low houses', car: 'Kestrel', world: 'nyc', frames: 420, cfg: { start: 'air' }, does: { 20: into(false, 1, 45, 0.5), 60: tap('c'), 130: into(false, 2, 60, 0.5), 220: into(false, 4, 70, 0.4), 260: tap('c'), 300: into(false, 5, 40, 0.9) }, need: { blows: 3 } },
  { id: 'a jumbo brings one down', car: 'Jumbo', world: 'nyc', frames: 500, cfg: { start: 'air' }, does: { 20: into(false, 7, 130, 0.5, 220), 22: tap('g'), 24: tap('v'), 26: tap(' ') }, need: { blows: 1, falls: 1, shaken: 10 } },
  { id: 'a car, its driver out and in again', car: 'Dune Buggy', world: 'nyc', frames: 640, cfg: { start: 'runway' }, does: { 10: key('w', true), 70: key('w', false), 71: key(' ', true), 150: key(' ', false), 200: tap('x'), 260: key('w', true), 330: key('w', false), 331: tap(' '), 370: (X, H) => H.hurt(), 400: tap('r'), 560: tap('x') }, need: { foot: 60 } },
  { id: 'a plane into the village', car: 'Tempest', world: 'lauterbrunnen', frames: 420, cfg: { start: 'air' }, does: { 20: into(false, 1, 80, 0.5), 140: into(false, 2, 130, 0.5), 280: into(false, 3, 60, 0.8) }, need: { blows: 2 } },
  { id: 'a rocket off its pad', car: 'Rocket', world: 'islands', frames: 460, cfg: { start: 'pad' }, does: { 30: key('Shift', true), 120: tap('c'), 180: tap('c'), 240: tap(' ') }, need: {} },
  { id: 'the fastest there is, seat by seat', car: 'SR-71 Blackbird', world: 'islands', frames: 360, cfg: { start: 'air' }, does: { 5: key('Shift', true), 40: tap('c'), 70: tap('c'), 100: tap('c'), 130: tap('c'), 160: tap('g'), 200: tap('v'), 220: tap('b') }, need: {} },
  { id: 'a helicopter among the houses', car: 'Dragonfly', world: 'islands', frames: 360, cfg: { start: 'air' }, does: { 20: into(false, 1, 30, 0.6, 60), 60: key('Shift', true), 90: key('Shift', false), 200: into(false, 2, 40, 0.5, 60) }, need: { blows: 1 } },
  { id: 'a bike ridden hard', car: 'Sport Bike', world: 'islands', frames: 360, cfg: { start: 'runway' }, does: { 5: key('w', true), 100: key('a', true), 130: key('a', false), 200: key(' ', true), 260: key(' ', false), 270: tap('c') }, need: {} },
  { id: 'a fireboat, its cannons on', car: 'Fireboat', world: 'islands', frames: 360, cfg: { start: 'water' }, does: { 5: key('w', true), 40: tap('v'), 41: (X) => { X.F.ac.smokeOn = true; }, 100: key('a', true), 160: key('a', false) }, need: {} },
  { id: 'a stormy glide in, on the voice', car: 'Kestrel', world: 'islands', frames: 700, cfg: { start: 'approach', mode: 'landing' }, voice: true, does: { 3: storm, 200: (X) => { const F = X.F, R = F.world.runway; F.ac.spawn(F.env, V(R.x, 0, R.len / 2 + 300), 0, { air: true, alt: 60, speed: 40 }); F.ac.v.y = -7; }, 600: key('b', true) }, need: { voice: 2, thunder: 1 } },
  { id: 'with another in the session', car: 'Tempest', world: 'islands', frames: 460, cfg: { start: 'air' }, online: true, does: { 10: key('Shift', true), 30: tap(' '), 40: (X) => { X.F.ac.smokeOn = true; }, 60: into(false, 1, 80, 0.5), 90: tap('c'), 160: into(false, 2, 90, 0.5), 200: (X, H) => H.hurt(), 230: key('Shift', false) }, need: { blows: 1, other: 100, ours: 40 } },
  { id: 'led about by something else', car: 'Kestrel', world: 'islands', frames: 300, cfg: { start: 'air' }, does: { 20: tap(' '), 40: led(true), 90: tap('c'), 130: tap('c'), 170: (X) => { X.F.effects.explosion(X.F.ac.x, 1); }, 200: led(false) }, need: {} },
];
// another in the session, flying round ours: heard of over the link as the page tells it (net.js), theirs and what of ours is told them
const other = (X, L, by, presets) => {
  const { net, hud, audio } = X.G, pl = { id: 7, name: 'Bo', color: '#ffd23a', realism: 'pilot', designCode: encodeDesign(presets.find((p) => p.name === 'Tempest')) }, game = (net.game = new PeersK(net, { link: L, hud, audio: X.G.sounds, addDebris: (f, d) => f.play.piece(d) }));
  net.role = 'host'; net.players.set(7, pl); net.attach = (F) => game.attach(F); net.detach = () => game.detach(); net.update = (dt, f, cam) => game.update(dt, f, cam); net.markers = () => game.markers(); L.set.online.on = 1; L.do('online.join', 7); for (const k of ['own', 'broke', 'bldg']) L.on(`online.${k}`, (...v) => { by.said.push([k, ...v]); });
  let t = 0; by.fly = (F) => { t++; if (t % 4) return; const a = t / 60, x = V(Math.sin(a) * 90, 10, -Math.cos(a) * 90).add(F.ac.x), c = { x, q: new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -a), v: V(Math.cos(a) * 90, 0, -Math.sin(a) * 90), ctl: { throttle: 0.8, pitch: 0, roll: 0.1, yaw: 0 }, flaps: 0, gearDown: t < 200, smokeOn: t > 100, parts: [] }; L.do('online.state', performance.now(), 7, ...packState(7, c).slice(2)); if (t === 200) L.do('online.broke', 7, 3); };
};

export const cases = () => RUNS.map((r) => ({ id: r.id, world: r.world, cost: r.world === 'nyc' ? 12 : 6 }));

const hash = (A) => createHash('md5').update(new Uint8Array(A.buffer, A.byteOffset, A.byteLength)).digest('hex').slice(0, 12);
function eyes(r, rows, by) {
  let L; const seen = by.seen = { blows: 0, falls: 0, thunder: 0, shaken: 0, foot: 0, voice: 0, other: 0, ours: 0, slowed: 0 };
  return {
    made(X, link) { L = link; X.G.audio.buffers = new Proxy({}, { get: () => true }); X.G.audio.say = (n) => by.said.push(['say', n]); by.said = []; const T = X.G.audio.tell; X.G.audio.tell = () => { T(); L.set.sound.has.fill(0xffffff); }; /* (every clip is in) */ by.X = X; { const S = X.G.sounds, begin = S.begin; S.begin = function (...a) { const was = Math.random; Math.random = mulberry32(9); try { begin.apply(this, a); } finally { Math.random = was; } }; } /* (what it draws its seed from has been drawn on by the loading, in its own time) */ if (r.online) other(X, L, by, by.presets); by.step?.(X); if (COUNT) { const s = X.step; X.step = function (dt) { const o = calls.out, b = calls.back; calls.by.clear(); s.call(this, dt); by.n = (by.n || 0) + 1; by.out = (by.out || 0) + calls.out - o; by.back = (by.back || 0) + calls.back - b; for (const [k, v] of calls.by) (by.of ||= new Map()).set(k, (by.of.get(k) || 0) + v); }; } },
    seen(X, i, told) {
      const F = X.F; r.does[i + 1]?.(X, by.H); if (!F) { rows.push([i, 'none', told]); return; } const { ac, world: w } = F, { cam, rig } = X.G, D = w.destruct, fx = F.effects, q = (o) => o.toArray();
      const show = Object.keys(L.P).filter((k) => typeof L.P[k] === 'object').map((k) => [k, hash(Float32Array.from(Object.values(L.P[k]).flatMap((v) => (typeof v === 'number' ? [v] : [...v]))))]);
      if (process.env.FRAMEK_PART) { const P = L.P[process.env.FRAMEK_PART]; if (i >= +process.env.FRAMEK_AT && i < +process.env.FRAMEK_AT + 3) console.log(`[part] ${i} ${JSON.stringify(Object.fromEntries(Object.entries(P).map(([k, v]) => [k, typeof v === 'number' ? v : [...v]])))}`); }
      rows.push({ i, t: F.t, scale: F.timeScale, x: q(ac.x), v: q(ac.v), q: q(ac.q), w: q(ac.w), of: [ac.dead, ac.gearDown, ac.flaps, ac.smokeOn, X.n.foot, X.n.over], parts: hash(Float64Array.from(ac.parts.flatMap((p) => [+p.alive, p.dmg]))), cam: [...q(cam.position), ...q(cam.quaternion), cam.fov, rig.mode], told: [...told.map((t) => (t[0] === 'say' ? ['say', CLIPS[t[1]]] : t)), ...by.said.splice(0)].map((t) => JSON.stringify(t)).sort(), /* (in what order the page is told in a frame is not heard) */ show: Object.fromEntries(show),
        high: w.kern.hits.lowered, down: w.kern.hits.felled, table: hash(D.table || DMG.data), info: JSON.stringify(D.info()), fx: [fx.smoke.look().spawns, fx.fire.look().spawns], walker: F.walker && X.n.foot ? q(F.walker.x) : 0 });
      if (r.online) { by.fly(F); if (X.G.net.players.get(7).remote) seen.other++; seen.ours += rows.at(-1).told.filter((t) => t.startsWith('["own')).length; }
      if (rig.p && new Float64Array(WorldK.of(w).E.memory.buffer, WorldK.of(w).E.rigOut(rig.p) >>> 0, 16)[14] > 0.05) seen.shaken++; if (F.timeScale < 0.99) seen.slowed++;
      if (X.n.foot) seen.foot++; seen.voice += rows.at(-1).told.filter((t) => /vo_/.test(t)).length; const o = D.info(); seen.blows = Math.max(seen.blows, o.buildings); seen.falls = Math.max(seen.falls, o.mounds); if (w.wx.heap && rows.at(-1).told.some((t) => t.startsWith('["shot"') && /^thunder/.test(CLIPS[JSON.parse(t)[1]]))) seen.thunder++;
    },
  };
}
// (the launch pad is the World's: its own chance goes on from flight to flight. As the first found it, for the second)
let pad = null;
function padAgain(w, first) { const P = w.pad?.S?.in(w); if (!P) return; const at = () => new Uint8Array(P.E.memory.buffer, P.p, P.E.lpSize()); if (first) pad = at().slice(); else at().set(pad); }
export async function runCase(c, { presets }) {
  const r = { ...RUNS.find((q) => q.id === c.id) }, out = [], add = (name, ok, why) => out.push({ name, ok: !!ok, why: String(why) }), script = r.does, file = (d) => `${d}/${c.id.replace(/\W+/g, '-')}.json`; r.cfg = { location: r.world, ...r.cfg };
  // (the same twice in the same World: as it was, and as it is)
  const fly = async (old) => {
    const by = { presets, ...(old && { step: asWas }) }, rows = [], one = { ...r, need: {}, does: [(i, H) => { by.H = H; script[i]?.(by.X, H); }], eyes: { ...eyes({ does: {}, online: r.online }, rows, by), old } }, chance = Math.random; Math.random = mulberry32(1); /* (a World made here takes its dice from it, the launch pad's: the same whichever flight is first in it) */
    const R = await staged(r.world, one, presets, (side, world) => { padAgain(world, old); return side(false); }).finally(() => { Math.random = chance; }); add(`nothing failed on the way${old ? ' (as it was)' : ''}`, !R.errors.length, R.errors.slice(0, 2).join('; '));
    if (COUNT) console.log(`  [crossings] ${old ? 'was' : 'now'} ${c.id}: ${by.n} steps, ${(by.out / by.n).toFixed(1)} calls into C++ and ${(by.back / by.n).toFixed(1)} back a step: ${[...by.of].sort((a, b) => b[1] - a[1]).slice(0, 70).map(([k, v]) => `${k} ${(v / by.n).toFixed(2)}`).join(', ')}`);
    if (process.env.FRAMEK_LOG) console.log(old ? 'was' : 'now', c.id, JSON.stringify(by.seen), rows.length, R.said.length); const text = JSON.stringify({ rows, said: R.said, sent: R.sent, screens: R.screens }); if (SAVE && !old) writeFileSync(file(SAVE), text); return [JSON.parse(text), by.seen];
  };
  const [was, saw] = await fly(true), [now, seen] = await fly(false); compare(was, now, add); for (const [k, n] of Object.entries(r.need)) add(`${k}: ${n} or more`, seen[k] >= n, `${seen[k]} (as it was ${saw[k]})`);
  if (AGAINST && existsSync(file(AGAINST))) compare(JSON.parse(readFileSync(file(AGAINST), 'utf8')), now, (n, ...a) => add(`${n} (the file's)`, ...a));
  return out;
}
function compare(A, B, add) {
  const n = A.rows.length; for (const k of Object.keys(A.rows.find((a) => a.x) || {})) { const i = A.rows.findIndex((a, j) => JSON.stringify(a[k]) !== JSON.stringify(B.rows[j]?.[k])), m = A.rows.filter((a, j) => JSON.stringify(a[k]) !== JSON.stringify(B.rows[j]?.[k])).length; add(`${k}: the same in ${n} frames`, i < 0 && B.rows.length === n, i < 0 ? '' : `frame ${i} (${m} in all): was ${JSON.stringify(A.rows[i][k])?.slice(0, 400)} | now ${JSON.stringify(B.rows[i]?.[k])?.slice(0, 400)}`); }
  [A, B] = [A, B].map((o) => ({ ...o, shocks: o.said.filter((t) => /^shock/.test(t)), said: o.said.filter((t) => !/^shock/.test(t)) })); /* (the picture's jolt is the page's own at once, a word comes with the frame's crossing: only each in its order) */
  for (const k of ['said', 'shocks', 'sent', 'screens']) { const i = A[k].findIndex((x, j) => x !== B[k][j]); add(`${k}: the same ${A[k].length}, in order`, i < 0 && A[k].length === B[k].length, `${i}: was ${A[k][i]?.slice(0, 200)} | now ${B[k][i]?.slice(0, 200)}`); }
}

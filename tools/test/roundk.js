// Node suite: scripted flights, a frame at a time (kern/round.h, frame.js): the vehicle, its people, the traffic, the air round it, the camera, the eyes, the weather, the lamps, what is heard and said.
// Every number is one, every flight does what it was to (lands, crashes, gets knocked over, wins the race), and some flown twice from the same start come out the same.
import { trafficModels } from '../../src/trafficModels.js';
import * as THREE from 'three';
import { PlayPart as PlayK, BoatPart as BoatFX, soundOf } from './pieces.js';
import { RoundK } from './frame.js';
import { Aircraft, HEADLESS, REALISM } from '../../src/aircraft.js';
import { Effects, Streaks } from '../../src/effects.js';
import { SonicFX } from '../../src/sonic.js';
import { CameraRig } from './rigk.js';
import { Traffic } from '../../src/traffic.js';
import { Stage } from '../../src/place.js';
import { NAV_U, aircraftLights, updateAircraftLights } from '../../src/navLights.js';
import { Voice } from './voice.js';
import { shown } from './displaysk.js';
import { KeptK } from '../../src/keptK.js';
import { RingRace, LandingChallenge } from '../../src/missions.js';
import { noWorld, WorldK } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
import { Crowd } from '../../src/crowd.js';
import { Walker, exitSpot } from '../../src/walker.js';
export const nodeSuite = { files: ['kern/round.h', 'kern/aboard.h', 'kern/displays.h', 'src/displays.js', 'src/aboard.js', 'kern/picture.h', 'kern/play.h', 'kern/cameras.h', 'kern/sonic.h', 'kern/movers.h', 'kern/traffic.h', 'kern/cockpit.h', 'kern/nightlamps.h', 'kern/heard.h', 'kern/weather.h', 'kern/wreck.h', 'src/roundK.js', 'src/playK.js', 'src/cameras.js', 'src/sonic.js', 'src/traffic.js', 'src/vehicles.js', 'src/trafficK.js', 'src/moversK.js', 'src/launchpad.js', 'src/callouts.js', 'src/missions.js', 'kern/missions.h', 'src/navLights.js', 'src/destruction.js', 'kern/afoot.h', 'src/walker.js', 'src/peopleK.js', 'src/crowd.js', 'tools/test/frame.js', 'tools/test/rigk.js', 'tools/test/roundk.js'] };
const on = (o) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, gas: 0, rev: 0, hand: 0, brake: 0, ...o }), wave = (i, a, b) => Math.sin(i / a) * b, DT = [1 / 60, 1 / 60, 0.022, 0.07, 0.1, 1 / 120], V = (...a) => new THREE.Vector3(...a);
// need: what has to have come of it, and in how many frames (or it tested nothing)
const RUNS = [
  { id: 'aerobatics by night', twice: true, car: 'Kestrel', world: 'islands', n: 900, night: 1, from: (ac, env) => ac.spawn(env, V(300, 0, 300), 0.6, { air: true, alt: 300, speed: 90 }), c: (i) => on({ throttle: 1, pitch: 0.4 + wave(i, 40, 0.6), roll: wave(i, 70, 1) }), need: { screens: 40, eyes: 20, lamps: 5, moved: 600, said: 1 } },
  { id: 'a rocket off its pad', car: 'Rocket', world: 'islands', n: 700, pad: true, c: (i) => on({ throttle: i > 60 ? 1 : 0 }), need: { arm: 10, steam: 10, moved: 200, air: 5 } },
  { id: 'a boat out to sea', car: 'Speedboat', world: 'islands', n: 500, water: true, c: (i) => on({ gas: 1, roll: wave(i, 50, 0.3) }), need: { moved: 300, spawns: 300 } },
  { id: 'a car down the street', twice: true, car: 'Dune Buggy', world: 'nyc', n: 500, c: (i) => on({ gas: 1, roll: wave(i, 50, 0.6) }), need: { moved: 200 } },
  { id: 'a bike ridden hard', car: 'Sport Bike', world: 'islands', n: 500, c: (i) => on({ gas: i % 170 < 110 ? 1 : 0, brake: i % 170 < 110 ? 0 : 1, roll: wave(i, 30, 1) }), need: { moved: 200 } },
  // on foot. does: what is done before a frame (f: the flight; D: out, in_, fix, off (a part of it)); then the stick's: walkX, walkY (from the camera's heading), run
  { id: 'out, about, mended and off again', car: 'Dune Buggy', world: 'islands', n: 1000, at: arch,
    does: (i, f, D) => { if (i === 40) D.out(4); if (i === 420) D.off(2); if (i === 720) D.fix(); if (i === 850) D.in_(); if (f.onFoot && [90, 200, 260, 300].includes(i)) f.jump = true; }, c: (i, f) => (i < 420 ? { walkX: wave(i, 25, 0.7), walkY: i % 90 < 70 ? 1 : 0, run: i % 200 > 90 } : i < 850 ? { ...to(f, f.ac.x, 1), run: i < 600 } : on({ gas: 1, roll: 0.3 })), need: { steps: 15, walked: 200, fixed: 1, ratchet: 4, near: 40, mends: 5, spot: 20, moved: 100 } },
  { id: 'over ramps and off them', car: 'Dune Buggy', world: 'islands', n: 1200, at: arch, does: (i, f, D) => { if (i === 10) D.ahead(8); if (f.onFoot && i % 77 === 0) f.jump = true; }, c: (i, f) => ({ ...to(f, f.ac.x.clone().addScaledVector(f.ac.forward, 600), 1), run: true }), need: { steps: 60, walked: 600, rose: 3 } },
  { id: 'driven through a crowd', car: 'Dune Buggy', world: 'nyc', n: 600, crowd: true, at: (w) => street(w), c: (i, f) => on({ gas: f.ac.v.length() < 11 ? 0.8 : 0, roll: at_(f) }), need: { hit: 2, fell: 100, upAgain: 1, moved: 200 } },
  { id: 'on foot into a crowd', car: 'Dune Buggy', world: 'nyc', n: 700, crowd: true, at: (w) => street(w), does: (i, f, D) => { if (i === 5) D.out(7); }, c: (i, f) => ({ ...to(f, someone(f), 1), run: i % 500 < 420 }), need: { hit: 1, fell: 100, upAgain: 1, steps: 30, walked: 200 } },
  { id: 'in front of a car', car: 'Dune Buggy', world: 'nyc', n: 520, at: (w) => street(w), does: (i, f, D) => { if (i === 5) D.out(); if (i === 30) D.car(); }, c: (i) => ({ walkX: 0, walkY: i > 400 ? 1 : 0 }), need: { knocked: 1, fell: 100 } },
  // (the race: put before the next ring a second at a time, to the last one; the challenge: set down and braked to a stop, and flown into the ground)
  { id: 'the ring race, all twelve', twice: true, car: 'Kestrel', world: 'islands', n: 900, mission: 'rings', each: (i, ac, env, m) => { if (i % 60 || m.done) return; const g = m.rings[m.idx]; ac.spawn(env, g.p.clone().addScaledVector(g.n, -90), Math.atan2(-g.n.x, -g.n.z), { air: true, alt: g.p.y, speed: 90 }); }, c: () => on({ throttle: 1 }), need: { count: 4, ring: 12, done: 1 } },
  { id: 'a landing', car: 'Kestrel', world: 'islands', n: 900, mission: 'landing', from: (ac, env, w) => ac.spawn(env, V(w.runway.x, 0, w.runway.len / 2 - 300), 0, { air: true, alt: w.loc.rwyH + 6, speed: 40 }), c: () => on({ brake: 1, rev: 1 }), need: { landed: 1, done: 1 } },
  { id: 'a landing missed', car: 'Kestrel', world: 'islands', n: 420, mission: 'landing', from: (ac, env) => ac.spawn(env, V(900, 0, 600), 0.6, { air: true, alt: 260, speed: 200, pitch: -1.2 }), c: () => on({ throttle: 1 }), need: { done: 1 } },
  { id: 'into the ground', twice: true, car: 'Kestrel', world: 'islands', n: 420, from: (ac, env) => ac.spawn(env, V(900, 0, 600), 0.6, { air: true, alt: 260, speed: 200, pitch: -1.2 }), c: () => on({ throttle: 1 }), need: { shaken: 1, over: 1 } },
];
// the stick towards a place, from the way the camera faces; the nearest of the crowd to who's on foot; the start of a street by Times Square, with the crowd's people there; and along it, at whoever is in front
function arch(w) { const s = w.landStart('park'); return [(s.at ? s.at(0) : s.pos).clone(), s.heading]; }
function to(f, p, k) { const w = f.walker; if (!w || !p) return {}; const a = Math.atan2(-(p.x - w.x.x), -(p.z - w.x.z)) - f.rig.walkYawNow(); return { walkX: -Math.sin(a) * k, walkY: Math.cos(a) * k }; }
const nearest = (f, x, ok = () => true) => f.world.crowd.around(x.x, x.z, 60).filter(ok).sort((a, b) => Math.hypot(a.x - x.x, a.z - x.z) - Math.hypot(b.x - x.x, b.z - x.z))[0];
const someone = (f) => (f.walker ? nearest(f, f.walker.x) : null);
function street(w) { const C = w.crowd, [x, z] = C.ts, o = C.around(x, z, 200).filter((q) => q.sp > 0).sort((a, b) => a.x - b.x || a.z - b.z).find((q) => { for (let s = -14; s < 14; s += 2) if (f_(w, q.x + Math.sin(q.yaw) * s, q.z + Math.cos(q.yaw) * s, q.y)) return false; return true; }); return [V(o.x - Math.sin(o.yaw) * 12, o.y, o.z - Math.cos(o.yaw) * 12), o.yaw + Math.PI]; }
const f_ = (w, x, z, y) => w.wallBoxes(x, z, 2.5, []).length > 0 || Math.abs(w.groundAt(x, z, y + 2).h - y) > 0.6;
function at_(f) { const x = f.ac.x, d = f.ac.forward, o = nearest(f, x, (q) => (q.x - x.x) * d.x + (q.z - x.z) * d.z > 3); if (!o) return 0; return Math.max(-1, Math.min(1, 2 * ((o.z - x.z) * d.x - (o.x - x.x) * d.z) / Math.hypot(o.x - x.x, o.z - x.z))); }
// New York's streets are the new roads' squares now, whose people newroads.js tests: these cases go to a street of the old ones that are left, as busy as Times Square (crowd.js OLD_STREETS)
const OLD = new WeakMap(); async function oldStreets(W) {
  if (!OLD.has(W)) { const { OLD_STREETS } = await import('./crowd.js'), C = new Crowd(W, OLD_STREETS), [x, z] = C.ts; for (let a = -300; a <= 300; a += 100) for (let b = -300; b <= 300; b += 100) W.layout.heightAt(x + a, z + b); OLD.set(W, C); }
  return OLD.get(W);
}
// the people of a crowd round there, all of them worked out
function everyone(W) { const C = W.crowd, [x, z] = C.ts, p = V(x, W.layout.heightAt(x, z) + 2, z); for (const c of W.layout.active?.values?.() || []) { C.go(c.k); C.come(c); } /* (all of them afresh: whoever a flight knocked over walks on from there) */ for (let k = 0; k < 400 && C.work(p, Infinity); k++); C.gather(p); }
export const cases = () => [...RUNS.map((r) => ({ id: r.id, world: r.world, cost: 5 })), { id: 'the picture', world: 'islands', cost: 2 }];
const CALLS = ['pullup', 'stall', 'sinkrate', 'gear', 'bank', 'rotate', 'posrate', 'smooth', 'firm', 100, 50, 40, 30, 20, 10].map((n) => `vo_${n}`);

export async function runCase(c, { presets }) {
  if (c.id === 'the picture') return picture();
  await trafficModels('low'); /* (in before the traffic is made, as making.js has it: the plane's and the helicopter's lamps come with them) */
  const { worldAt } = await import('./node/world.mjs'), { world, env } = await worldAt(c.world), r = RUNS.find((q) => q.id === c.id), design = presets.find((p) => p.name === r.car), real = [performance.now, Math.random, HEADLESS.on, NAV_U.night.value, world.night]; let clock = 0, pad = null;
  const mine = world.crowd; if (r.world === 'nyc') world.crowd = await oldStreets(world);
  performance.now = () => clock; HEADLESS.on = false; NAV_U.night.value = r.night || 0; world.night = !!r.night;
  const fly = () => {
    clock = 1000; Math.random = mulberry32(5); WorldK.of(world).E.rdChance(77); noWorld().E.rdChance(78); world.setWeather('clear'); world.setTime(12); world.night = !!r.night; world.reset(); world.t = 0; if (r.crowd || r.at === undefined ? r.crowd : world.crowd?.on) everyone(world); if (world.crowd) world.crowd.t = 0; world.wx.set({ windBase: [2, 0, -2.5], gust: [0, 0, 0], gustT: [0, 0, 0] }); /* (the same air whatever flew before) */ const ac = new Aircraft(structuredClone(design), REALISM.arcade);
    if (r.from) r.from(ac, env, world, world); else if (r.at) ac.spawn(env, ...r.at(world)); else if (r.water) { const P = world.waterParks.start; ac.spawn(env, P.at(0), P.heading); } else if (r.pad) { const D = world.pad, dice = () => new Uint8Array(D.E.memory.buffer, D.p, D.E.lpSize()); if (pad) dice().set(pad); else pad = dice().slice(); /* (its steam's own dice) */ world.pad.setStand(ac.design); const P = world.pad.spawnPose(); ac.spawn(env, P.origin, P.heading, { pitch: Math.PI / 2 }); ac.q.copy(P.q); ac.x.copy(ac.com).applyQuaternion(P.q).add(P.origin); ac.rest(env); } else ac.spawn(env, V(world.runway.x, 0, world.runway.len / 2 - 60), 0);
    const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1e5); cam.position.copy(ac.x).add(V(0, 6, 25)); const rig = new CameraRig(cam); rig.fresh(); const said = [], audio = { ctx: {}, buffers: Object.fromEntries(CALLS.map((n) => [n, 1])), say: (n) => said.push(n) };
    const effects = new Effects({ flash: false, world }), traffic = new Traffic(new Stage(), world, presets), f = { ac, world, effects, traffic, env, sonic: new SonicFX(ac, effects), nav: aircraftLights(ac, { spot: true, phase: 0.3 }), callouts: new Voice(audio, ac), stallWarn: !!r.from };
    const mission = r.mission === 'rings' ? new RingRace(world, ac, 'arcade') : r.mission ? new LandingChallenge(world) : null; f.mission = mission; /* (as the page has it: its own words for what came of the frame, after the two calls) */
    if (ac.isRocket) f.streaks = new Streaks(effects); if (ac.isBoat) f.boatFx = new BoatFX(ac, effects); const play = (f.play = new PlayK({ world, ac, effects, traffic, running: !!r.from })); if (r.pad) play.clamp();
    const S = new KeptK(noWorld(), noWorld().E.gvSize()), gvis = { sight: (w) => S.in(w), draw() {} }, round = new RoundK(f, rig, gvis), players = new Map([[1, { name: 'Zoë', color: '#5ad1ff', remote: { ac: { x: V(900, 200, -400) } } }]]), out = [], at = V(); let shake = 0, shock = 0, booms = 0; f.sonic.onBoom = () => booms++; Object.assign(f, { rig, onFoot: false, debris: [] }); let heard = [], told_ = null;
    const heardAs = (name, p, at) => `${/rotate|move/.test(name) ? 'ratchet' : name} ${p.toFixed(6)}${at ? ` ${at.toArray().map((v) => v.toFixed(5))}${name === 'step' ? ` ${!!at.soft}` : ''}` : ''}`, mend = () => { f.fixed = (f.fixed || 0) + 1; };
    const D = { out(far = 0) { const p = exitSpot(ac, env), w = (f.walker = new Walker({ outfit: 'light', seed: 0 })); w.vehicle = ac; w.place(env, p.x + Math.sin(p.heading) * far, p.z + Math.cos(p.heading) * far, p.heading, p.y + 1); f.onFoot = true; rig.onFoot(); f.stepPh = w.phase; }, in_() { f.onFoot = false; rig.fresh(); }, off(k) { ac.breakPart(ac.parts[k].i, 'impact'); ac.events.length = 0; }, fix() { f.walker.fix(); },
      ahead(m) { D.out(); const p = ac.x.clone().addScaledVector(ac.forward, m); f.walker.place(env, p.x, p.z, 0, p.y + 1); f.stepPh = f.walker.phase; },
      car() { const T = traffic.vehicles, w = f.walker, off_ = (o) => T.where(o, V()).distanceTo(cam.position), q = T.cars.filter((o) => !o.loose && o.path && !o.path.loop && o.v > 4 && !o.path.transient).sort((a, b) => off_(a) - off_(b))[0]; T.where(q, at); const n = at.clone().add(V(q.hx, 0, q.hz).multiplyScalar(T.model(q.type).L / 2 + 1.4)); w.place(env, n.x, n.z, 0, n.y + 1); f.stepPh = w.phase; rig.onFoot(); } };
    /* (as the page had it: at the biggest piece of a wreck, never out of it) */ const lookAt = () => { if (!(ac.dead || ac.wrecked)) return null; if (rig.mode === 'cockpit') rig.set('orbit'); return ac.dead && !f.onFoot ? play.pieces().reduce((a, q) => (!a || q.mass > a.mass ? q : a), null)?.x ?? null : null; };
    const played = (L, T, sums = true, shakes = true) => { const o = play.look().out; if (sums) { shake += o[6]; shock += o[7]; } if (shakes && o[6] > 0) rig.shake(o[6]); for (const { kind, part, a } of L) { T.push(kind === 'sound' ? heardAs(...soundOf(a)) : `${kind} ${part}`); if (kind === 'fixed') mend(); } };
    for (let i = 0; i < r.n; i++) {
      r.each?.(i, ac, env, mission); const dt = DT[(i * 7 + (i >> 3)) % 6], C = (r.does?.(i, f, D), r.c(i, f)), o = { foot: f.onFoot, high: world.towns.tall, arm: world.pad?.armClear, warns: f.stallWarn }, told = (told_ = []); clock += dt * 1000; if (r.at) { WorldK.of(world).E.rdChance(900 + i); noWorld().E.rdChance(5000 + i); } said.length = 0; shake = shock = 0; rig.mode = i % 200 < 120 ? 'chase' : 'cockpit'; let game; world.told = null;
      const inside = () => rig.mode === 'cockpit' && !ac.dead && !f.onFoot, rush = ac.rocketK > 0.5;
      { const deck = r.pad ? world.pad.deckY : NaN, s = { rush: true, foot: f.onFoot, shows: { rate: i % 400 < 200 ? 1 : 0.5, metric: i % 300 > 150, players } }, one = i % 90 < 70; /* (mostly the one call; and its halves) */ round.look().in[28] = f.callouts.can; /* (kern/run.h's, in the game) */ let [L, M, H] = one ? round.frame(dt, C, o, cam.position, deck, s) : round.fly(dt, C, o, cam.position, deck); ac.happened(L); ac.after(); played([...L, ...M], told, true, !one); game = play.look().out[0]; traffic.vehicles.drove(game, cam.position, traffic.did);
        played(H || round.see(dt, game, { ...s, rush: ac.rocketK > 0.5, focus: lookAt() }), told, !one, !one); f.callouts.said(); if (mission) { const M = []; mission.told(M, ac); told.push(...M.map((e) => JSON.stringify(e))); } world.t += dt; }
      const landed = ac.events.filter((e) => e.type === 'landing').length; ac.events.length = 0;
      if (world.crowd) world.crowd.t = world.t % 4096; const w = f.walker, foot = !w ? [] : [...w.x.toArray(), ...w.v.toArray(), w.heading, w.phase, w.speed, w.air, +w.onGround, w.blocked, w.shoved, w.ground.h, ...w.root.position.toArray(), Math.sin(w.root.rotation.y), Math.cos(w.root.rotation.y), ...w.rig.bones], fell = world.crowd?.fallers || [], how = [f.onFoot && round.near, f.onFoot && !(w.fixing > 0) && round.mends, !f.onFoot && round.spot];
      const N = S.view(9), nv = (n) => (n ? !n.lit ? [...new Float32Array(n.S.E.memory.buffer, n.litAt, 6), ...n.S.view(2)] /* (a rig's: navLights.js RigLamps) */ : [...n.lit(), n.land, n.spot?.intensity || 0, ...n.beams.map((b) => b.k)] : []), T = traffic.movers.at, pools = [effects.smoke, effects.fire].map((p) => p.look().spawns);
      out.push({ landed, mission: mission ? [...mission.N] : [], x: ac.x.toArray(), v: ac.v.toArray(), q: ac.q.toArray(), dmg: ac.parts.map((p) => (p.alive ? p.dmg : -1)), told, said: [...said], shake: [shake, shock, booms], cam: [...cam.position.toArray(), ...cam.quaternion.toArray(), cam.fov, ...rig.vel.toArray(), rig.near || 0], eyes: Array.from(N), crew: [...Object.values(ac.built.aboard.felt || {}), ...ac.built.crew.flatMap((q) => Array.from(q.who.bones))], shows: ac.built.hasLive ? shown(ac.built, false) : null, lamps: nv(f.nav), others: [...nv(traffic.heli?.nav), ...nv(traffic.pattern?.nav)], movers: Array.from(T).flatMap((p) => (p?.toArray ? p.toArray() : [p])), land: traffic.movers.land,
        cars: traffic.vehicles.cars.slice(0, 40).flatMap((q) => { traffic.vehicles.where(q, at); return at.toArray(); }), clock: [traffic.vehicles.t, traffic.vehicles.K.t, play.t, world.t], sonic: Array.from(f.sonic.out), arm: r.pad ? Array.from(world.pad.N.slice(0, 3)) : [], weather: [world.told, ...world.gust.toArray(), ...world.windBase.toArray()], pools, ended: play.ended, foot, downs: [w?.down ? w.down.state : '', ...fell.map((q) => `${q.o.plot} ${q.o.i} ${q.rd.state}`)], fell: fell.flatMap((q) => [...q.w.root.position.toArray(), Math.sin(q.w.root.rotation.y), Math.cos(q.w.root.rotation.y), ...q.w.rig.bones]), how: how.map(Number), fixed: f.fixed || 0, walked: w?.walked || 0, heard: ['doppler', 'groundSpeed', 'wheelV', 'buffet', 'rattle'].map((k) => play.sounds[k] || 0), agl: play.agl });
    }
    f.walker?.dispose(); world.crowd?.standAllUp(); round.end(); play.end(); mission?.dispose(); f.sonic.dispose(); f.nav.dispose(); effects.dispose(); traffic.dispose(); rig.free(); S.end(); ac.end(); return out;
  };
  const alone = r.world === 'nyc'; let A, B; try { B = fly(); if (r.twice) A = fly(); } finally { [performance.now, Math.random, HEADLESS.on, NAV_U.night.value, world.night] = real; world.crowd = mine; }
  const flat = (v) => (Array.isArray(v) ? v : [v]), saw = { screens: 0, eyes: 0, lamps: 0, moved: 0, said: 0, arm: 0, steam: 0, air: 0, spawns: 0, shaken: 0, over: 0, steps: 0, walked: 0, rose: 0, fixed: 0, ratchet: 0, near: 0, mends: 0, spot: 0, hit: 0, fell: 0, upAgain: 0, knocked: 0, landed: 0, count: 0, ring: 0, done: 0 }; let bad = '', odd = '', n = 0;
  for (let i = 0; i < r.n; i++) {
    const b = B[i], p = B[Math.max(0, i - 1)]; for (const k in b) {
      const y = flat(b[k]); n += y.length; const j = y.findIndex((v) => typeof v === 'number' && !Number.isFinite(v) && k !== 'arm' && k !== 'mission'); if (j >= 0) bad ||= `frame ${i}: ${k} ${j}: ${y[j]}`;
      if (A && JSON.stringify(A[i][k]) !== JSON.stringify(b[k])) odd ||= `frame ${i}: ${k}`;
    }
    if (b.shows?.rects) saw.screens++; if (b.eyes[0] > 0.02 || b.eyes[1] > 0.02) saw.eyes++; if (i && b.lamps.join() !== p.lamps.join()) saw.lamps++; if (i && Math.hypot(...b.x.map((v, j) => v - p.x[j])) > 0.05) saw.moved++; saw.said += b.said.length; if (i && b.arm[0] !== p.arm[0]) saw.arm++; if (b.arm[2] > 0) saw.steam++; if (b.sonic[13] > 0.01 || b.sonic[14] > 0.01 || b.sonic[15] > 0) saw.air++; if (b.shake[0] > 0) saw.shaken++; if (b.ended) saw.over++; const had = (s) => b.told.filter((q) => q.startsWith(s)).length; saw.steps += had('step'); saw.ratchet += had('ratchet'); saw.knocked += had('knocked'); if (i && b.walked > p.walked) saw.walked++; if (b.foot[1] - B[0].x[1] > saw.rose) saw.rose = b.foot[1] - B[0].x[1]; saw.fixed = b.fixed; saw.near += b.how[0]; saw.mends += b.how[1]; saw.spot += b.how[2]; const n0 = p.downs.length, n1 = b.downs.length; if (n1 > n0) saw.hit++; if (n1 < n0) saw.upAgain++; if (n1 > 1 || b.downs[0]) saw.fell++; saw.landed += b.landed; for (const t of b.told) if (t[0] === '{') { const e = JSON.parse(t); if (e.type === 'count') saw.count++; else if (e.type === 'ring') saw.ring++; else saw.done++; }
  }
  saw.spawns = B.at(-1).pools[0] - B[0].pools[0]; const missing = Object.entries(r.need).filter(([k, m]) => saw[k] < m);
  const out = [{ name: `${c.id}: every number is one`, ok: !bad, why: bad || `${r.n} frames, ${n} numbers` }, { name: `${c.id}: it did what it was to`, ok: !missing.length, why: `${missing.map(([k, m]) => `${k}: not ${m}; `).join('')}${JSON.stringify(saw)}` }];
  if (A) out.push({ name: `${c.id}: flown again from the same start, the same`, ok: !odd, why: odd });
  return out;
}

// ---- how the picture's taken (kern/picture.h): the sun looked at, past and away from, by every hour and weather, low and high, by the vehicle, in its seat and once it's in pieces
async function picture() {
  const { worldAt } = await import('./node/world.mjs'), { world: w } = await worldAt('islands'), R = mulberry32(3), r = (a, b) => a + R() * (b - a), cam = new THREE.PerspectiveCamera(60, 1.6, 0.2, 60000), F = { t: 0 }, saw = { flare: 0, shafts: 0, off: 0, behind: 0, close: 0, far: 0, seat: 0, wet: 0, night: 0 };
  const reach = 90000, far_ = w.tiles?.far, gvis = { shown: false, grey: 0 }, rig = { cam, mode: 'chase', near: 0 }, ac = { x: V(), radius: 6, parts: [], dead: false, wrecked: false };
  w.reset(); if (far_) far_.viewDist = () => reach; const f = { ac, world: w, t: 0 }, round = new RoundK(f, rig, gvis); let bad = '', n = 0;
  try {
    for (let i = 0; i < 6000; i++) {
      if (i % 100 === 0) { w.setWeather(['clear', 'cloudy', 'storm', 'overcast', 'snow'][(i / 100) % 5]); w.setTime([12, 7, 17.6, 6.2, 9, 22][(i / 100) % 6]); }
      const dt = r(0.005, 0.1), full = i % 7 !== 0; f.t += dt; if (i % 9 === 0) { cam.position.set(r(-9000, 9000), 0, r(-9000, 9000)); cam.position.y = Math.max(w.heightAt(cam.position.x, cam.position.z), w.waterLevel) + [3, 80, 400, 3000, 12000][(i / 9) % 5]; w.wx.frame(0.001, f.t, cam.position, null); }
      const d = w.sunDir, k = i % 27 < 18 ? 0.5 : 4; cam.fov = r(25, 80); cam.updateProjectionMatrix(); cam.lookAt(cam.position.x + d.x + r(-k, k), cam.position.y + d.y + r(-k, k), cam.position.z + d.z + r(-k, k)); cam.updateMatrixWorld(true);
      gvis.shown = i % 3 === 0; gvis.grey = R(); ac.x.copy(cam.position).add(V(r(-60, 60), r(-20, 20), r(-60, 60))); ac.dead = i % 40 === 39; ac.wrecked = i % 40 === 38; rig.mode = i % 5 === 4 ? 'cockpit' : 'chase'; rig.near = i % 10 === 4 ? r(0.02, 0.2) : 0;
      const sp = cam.position.clone().addScaledVector(d, 1000).project(cam), onScreen = sp.z < 1 && Math.abs(sp.x) < 1.4 && Math.abs(sp.y) < 1.4, B = round.picture(dt, full);
      n += B.length; if (![...B].every(Number.isFinite) || !(B[2] >= 0 && B[2] <= 1 && B[3] >= 0 && B[3] <= 1 && B[8] > 0 && B[9] >= 60000 && B[8] < B[9])) bad ||= `frame ${i}: ${Array.from(B, (v) => v.toFixed(3))}`; if (rig.mode === 'cockpit' && !ac.dead && rig.near) saw.seat++;
      if (B[2] > 0.05) saw.flare++; if (B[3] > 0.05) saw.shafts++; if (!onScreen) saw.off++; if (sp.z >= 1) saw.behind++; if (B[8] < 0.3) saw.close++; if (B[8] > 5) saw.far++; if (w.rain.visible || w.snow.visible) saw.wet++; if (w.night) saw.night++;
    }
  } finally { if (far_) delete far_.viewDist; round.end(); w.setWeather('clear'); w.setTime(12); }
  const few = Object.entries(saw).filter(([, k]) => k < 100); return [{ name: 'the picture: the sun, the grade and the near plane are sensible', ok: !bad, why: bad || `${n} numbers` }, { name: 'the picture: every kind of it seen', ok: !few.length, why: JSON.stringify(saw) }];
}

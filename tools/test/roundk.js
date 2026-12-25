// Node suite: a flight's frame in its two calls (kern/round.h, src/roundK.js) against the same frame made of its pieces, one call each, in the order the page had them: the same scripted
// flights flown twice from the same start. The vehicle, the traffic, the air round it, the camera, the eyes, the weather, the lamps, what is heard and said: the same in every frame.
import * as THREE from 'three';
import { PlayK, soundOf } from '../../src/playK.js';
import { RoundK } from '../../src/roundK.js';
import { Aircraft, HEADLESS, REALISM } from '../../src/aircraft.js';
import { Effects, BoatFX, Streaks } from '../../src/effects.js';
import { SonicFX, heatOf } from '../../src/sonic.js';
import { CameraRig } from '../../src/cameras.js';
import { Traffic } from '../../src/traffic.js';
import { Stage } from '../../src/place.js';
import { NAV_U, aircraftLights, updateAircraftLights } from '../../src/navLights.js';
import { Callouts } from '../../src/callouts.js';
import { KeptK } from '../../src/keptK.js';
import { RingRace, LandingChallenge } from '../../src/missions.js';
import { noWorld, WorldK } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/round.h', 'kern/picture.h', 'kern/play.h', 'kern/cameras.h', 'kern/sonic.h', 'kern/movers.h', 'kern/traffic.h', 'kern/cockpit.h', 'kern/nightlamps.h', 'kern/heard.h', 'kern/weather.h', 'kern/wreck.h', 'src/roundK.js', 'src/playK.js', 'src/cameras.js', 'src/sonic.js', 'src/traffic.js', 'src/vehicles.js', 'src/trafficK.js', 'src/moversK.js', 'src/launchpad.js', 'src/callouts.js', 'src/missions.js', 'kern/missions.h', 'src/navLights.js', 'src/destruction.js', 'tools/test/roundk.js'] };
const on = (o) => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, gas: 0, rev: 0, hand: 0, brake: 0, ...o }), wave = (i, a, b) => Math.sin(i / a) * b, DT = [1 / 60, 1 / 60, 0.022, 0.07, 0.1, 1 / 120], V = (...a) => new THREE.Vector3(...a);
// need: what has to have come of it, and in how many frames (or it tested nothing)
const RUNS = [
  { id: 'aerobatics by night', car: 'Kestrel', world: 'islands', n: 900, night: 1, from: (ac, env) => ac.spawn(env, V(300, 0, 300), 0.6, { air: true, alt: 300, speed: 90 }), c: (i) => on({ throttle: 1, pitch: 0.4 + wave(i, 40, 0.6), roll: wave(i, 70, 1) }), need: { eyes: 20, lamps: 5, moved: 600, said: 1 } },
  { id: 'a rocket off its pad', car: 'Rocket', world: 'islands', n: 700, pad: true, c: (i) => on({ throttle: i > 60 ? 1 : 0 }), need: { arm: 10, steam: 10, moved: 200, air: 5 } },
  { id: 'a boat out to sea', car: 'Speedboat', world: 'islands', n: 500, water: true, c: (i) => on({ gas: 1, roll: wave(i, 50, 0.3) }), need: { moved: 300, spawns: 300 } },
  { id: 'a car down the street', car: 'Dune Buggy', world: 'nyc', n: 500, c: (i) => on({ gas: 1, roll: wave(i, 50, 0.6) }), need: { moved: 200 } },
  // (the race: put before the next ring a second at a time, to the last one; the challenge: set down and braked to a stop, and flown into the ground)
  { id: 'the ring race, all twelve', car: 'Kestrel', world: 'islands', n: 900, mission: 'rings', each: (i, ac, env, m) => { if (i % 60 || m.done) return; const g = m.rings[m.idx]; ac.spawn(env, g.p.clone().addScaledVector(g.n, -90), Math.atan2(-g.n.x, -g.n.z), { air: true, alt: g.p.y, speed: 90 }); }, c: () => on({ throttle: 1 }), need: { count: 4, ring: 12, done: 1 } },
  { id: 'a landing', car: 'Kestrel', world: 'islands', n: 900, mission: 'landing', from: (ac, env, w) => ac.spawn(env, V(w.runway.x, 0, w.runway.len / 2 - 300), 0, { air: true, alt: w.loc.rwyH + 6, speed: 40 }), c: () => on({ brake: 1, rev: 1 }), need: { landed: 1, done: 1 } },
  { id: 'a landing missed', car: 'Kestrel', world: 'islands', n: 420, mission: 'landing', from: (ac, env) => ac.spawn(env, V(900, 0, 600), 0.6, { air: true, alt: 260, speed: 200, pitch: -1.2 }), c: () => on({ throttle: 1 }), need: { done: 1 } },
  { id: 'into the ground', car: 'Kestrel', world: 'islands', n: 420, from: (ac, env) => ac.spawn(env, V(900, 0, 600), 0.6, { air: true, alt: 260, speed: 200, pitch: -1.2 }), c: () => on({ throttle: 1 }), need: { shaken: 1, over: 1 } },
];
export const cases = () => [...RUNS.map((r) => ({ id: r.id, world: r.world, cost: 5 })), { id: 'the picture', world: 'islands', cost: 2 }];
const CALLS = ['pullup', 'stall', 'sinkrate', 'gear', 'bank', 'rotate', 'posrate', 'smooth', 'firm', 100, 50, 40, 30, 20, 10].map((n) => `vo_${n}`);

export async function runCase(c, { presets }) {
  if (c.id === 'the picture') return picture();
  const { worldAt } = await import('./node/world.mjs'), { world, env } = await worldAt(c.world), r = RUNS.find((q) => q.id === c.id), design = presets.find((p) => p.name === r.car), real = [performance.now, Math.random, HEADLESS.on, NAV_U.night.value, world.night]; let clock = 0, pad = null;
  performance.now = () => clock; HEADLESS.on = false; NAV_U.night.value = r.night || 0; world.night = !!r.night;
  const fly = (whole) => {
    clock = 1000; Math.random = mulberry32(5); WorldK.of(world).E.rdChance(77); noWorld().E.rdChance(78); world.setWeather('clear'); world.setTime(12); world.night = !!r.night; world.reset(); world.t = 0; world.wx.set({ windBase: [2, 0, -2.5], gust: [0, 0, 0], gustT: [0, 0, 0] }); /* (the same air whatever flew before) */ const ac = new Aircraft(structuredClone(design), REALISM.arcade); ac.heat ||= heatOf(ac);
    if (r.from) r.from(ac, env, world); else if (r.water) { const P = world.waterParks.start; ac.spawn(env, P.at(0), P.heading); } else if (r.pad) { const D = world.pad.S.in(world), dice = () => new Uint8Array(D.E.memory.buffer, D.p, D.n); if (whole) dice().set(pad); else pad = dice().slice(); /* (its steam's own dice) */ world.pad.setStand(ac.design); const P = world.pad.spawnPose(); ac.spawn(env, P.origin, P.heading, { pitch: Math.PI / 2 }); ac.q.copy(P.q); ac.x.copy(ac.com).applyQuaternion(P.q).add(P.origin); ac.rest(env); } else ac.spawn(env, V(world.runway.x, 0, world.runway.len / 2 - 60), 0);
    const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1e5); cam.position.copy(ac.x).add(V(0, 6, 25)); const rig = new CameraRig(cam, { addEventListener() {} }); rig.fresh(); const said = [], audio = { ctx: {}, buffers: Object.fromEntries(CALLS.map((n) => [n, 1])), say: (n) => said.push(n) };
    const effects = new Effects({ flash: false, world }), traffic = new Traffic(new Stage(), world, presets), f = { ac, world, effects, traffic, env, sonic: new SonicFX(ac, effects), nav: aircraftLights(ac, { spot: true, phase: 0.3 }), callouts: new Callouts(audio, ac), stallWarn: !!r.from };
    const mission = r.mission === 'rings' ? new RingRace(new Stage(), world, ac, 'arcade') : r.mission ? new LandingChallenge(world) : null; f.mission = mission; /* (as the page has it: its own words for what came of the frame, after the two calls) */
    if (ac.isRocket) f.streaks = new Streaks(effects); if (ac.isBoat) f.boatFx = new BoatFX(ac, effects); const play = (f.play = new PlayK({ world, ac, effects, traffic, running: !!r.from, started: () => 0.8 })); if (r.pad) play.clamp();
    const S = new KeptK(noWorld(), noWorld().E.gvSize()), gvis = { sight: (w) => S.in(w), draw() {} }, round = whole ? new RoundK(f, rig, gvis) : null, out = [], at = V(); let shake = 0, shock = 0, booms = 0; f.sonic.onBoom = () => booms++;
    const played = (L, T) => { const o = play.look().out; shake += o[6]; shock += o[7]; if (o[6] > 0) rig.shake(o[6]); for (const { kind, part, a } of L) T.push(kind === 'sound' ? `${soundOf(a)[0]} ${a[1].toFixed(4)}` : `${kind} ${part}`); };
    for (let i = 0; i < r.n; i++) {
      r.each?.(i, ac, env, mission); const dt = DT[(i * 7 + (i >> 3)) % 6], C = r.c(i), o = { foot: false, high: world.towns.tall || world.destruct.tops, arm: world.pad?.armClear, warns: f.stallWarn }, told = []; clock += dt * 1000; said.length = 0; shake = shock = 0; rig.mode = ac.dead || i % 200 < 120 ? 'chase' : 'cockpit'; let game; world.told = null;
      const inside = () => rig.mode === 'cockpit' && !ac.dead, rush = ac.rocketK > 0.5;
      if (whole) { const [L, M] = round.fly(dt, C, o, cam.position, r.pad ? world.pad.deckY : NaN); ac.happened(L); played([...L, ...M], told); game = play.look().out[0]; traffic.vehicles.drove(game, cam.position, traffic.did); world.destruct.stepped(effects, []); played(round.see(dt, game, { rush }), told); if (mission) { const M = []; mission.told(M, ac); told.push(...M.map((e) => JSON.stringify(e))); } world.t += dt; }
      else {
        const L = play.fly(dt, C, env, o), [d, h, parts] = play.look().out, on_ = play.on, hold = play.hold; game = d; played(L, told); const t = play.look().out[5]; if (r.pad) world.pad.update(dt, on_ && !ac.dead ? t || 0 : 0, ac.x.y - world.pad.deckY, effects, hold > 0 || on_);
        f.sonic.update(d, { world }); traffic.vehicles.update(d, cam.position); traffic.vehicles.K.fly(d, cam.position); const q = traffic.movers.step(d, cam.position); if (q) for (let k = 0; k < q.length; k += 4) effects.smoke.add(q[k], world.waterLevel + 0.3, q[k + 1], q[k + 2], 0.2, q[k + 3], 6, 1.5, 5, 0.95, 0.97, 1, 0.5, 0.3, 0);
        traffic.heli?.nav.update(d, { land: traffic.movers.land }); traffic.pattern?.nav.update(d, { land: 1 }); played(play.met(), told); f.boatFx?.update(d); effects.update(d, world.windBase.clone().add(world.gust)); for (let k = 0; k < parts; k++) world.destruct.update(h, effects, cam.position, null); ac.happened(L); /* (the page's own part of it: after, as with the two calls) */
        if (mission) { const M = []; mission.update(dt, ac, M); told.push(...M.map((e) => JSON.stringify(e))); }
        rig.update(dt, ac, world, null, d); { const st = ac.dead ? null : rig.curStation(ac), g = ac._crewG?.f, u = st?.up, w = ac.q, E = S.in(world).E; E.gvStep(S.p, ac.dead ? 0 : d, g && !ac.dead ? E.gvAlong(g.x, g.y, g.z, u ? u.x : 0, u ? u.y : 1, u ? u.z : 0, w.x, w.y, w.z, w.w) : 1, st && (st.kind === 'jet' || st.kind === 'space') ? 1 : 0, inside() ? 1 : 0); }
        f.streaks?.update(dt, cam.position, ac, rush); world.t += dt; world.wxBefore(); world.told = world.wx.frame(dt, world.t, cam.position, rig.vel); updateAircraftLights(f.nav, dt, env); for (const e of ac.events) if (e.type === 'landing') f.callouts.landing(e.vs); play.over(mission?.done === true); played(play.listen(dt, cam.position, rig.vel, inside()), told); f.callouts.update(world, dt);
      }
      const landed = ac.events.filter((e) => e.type === 'landing').length; ac.events.length = 0;
      /* (the crew's g, which the page has: here, made up of the vehicle's own turning) */ ac._crewG = { f: V(wave(i, 30, 0.4), 1 + wave(i, 60, 7), 0.2) };
      const N = S.view(9), nv = (n) => (n ? [...n.lit(), n.land, n.spot?.intensity || 0, ...n.beams.map((b) => b.k)] : []), T = traffic.movers.at, pools = [effects.smoke, effects.fire].map((p) => p.look().spawns);
      out.push({ landed, mission: mission ? [...mission.N, ...(mission.rings || []).flatMap((g) => [g.passed ? 1 : 0, g.mesh.scale.x, g.mesh.material.emissiveIntensity, g.mesh.material.color.getHex()])] : [], x: ac.x.toArray(), v: ac.v.toArray(), q: ac.q.toArray(), dmg: ac.parts.map((p) => (p.alive ? p.dmg : -1)), told, said: [...said], shake: [shake, shock, booms], cam: [...cam.position.toArray(), ...cam.quaternion.toArray(), cam.fov, ...rig.vel.toArray(), rig.near || 0], eyes: Array.from(N), lamps: nv(f.nav), others: [...nv(traffic.heli?.nav), ...nv(traffic.pattern?.nav)], movers: Array.from(T).flatMap((p) => (p?.toArray ? p.toArray() : [p])), land: traffic.movers.land,
        cars: traffic.vehicles.cars.slice(0, 40).flatMap((q) => { traffic.vehicles.where(q, at); return at.toArray(); }), clock: [traffic.vehicles.t, traffic.vehicles.K.t, play.t, world.t], sonic: Array.from(f.sonic.out), arm: r.pad ? Array.from(world.pad.N.slice(0, 3)) : [], weather: [world.told, ...world.gust.toArray(), ...world.windBase.toArray()], pools, ended: play.ended, heard: ['doppler', 'groundSpeed', 'wheelV', 'buffet', 'rattle'].map((k) => play.sounds[k] || 0), agl: play.agl });
    }
    round?.end(); play.end(); mission?.dispose(); f.sonic.dispose(); f.nav.dispose(); effects.dispose(); traffic.dispose(); rig.free(); S.end(); ac.end(); return out;
  };
  let A, B; try { A = fly(false); B = fly(true); } finally { [performance.now, Math.random, HEADLESS.on, NAV_U.night.value, world.night] = real; }
  const flat = (v) => (Array.isArray(v) ? v : [v]), saw = { eyes: 0, lamps: 0, moved: 0, said: 0, arm: 0, steam: 0, air: 0, spawns: 0, shaken: 0, over: 0, landed: 0, count: 0, ring: 0, done: 0 }; let bad = '', n = 0;
  for (let i = 0; i < r.n; i++) {
    const a = A[i], b = B[i], p = B[Math.max(0, i - 1)]; for (const k in a) {
      const x = flat(a[k]), y = flat(b[k]); n += x.length;
      if (x.length !== y.length) bad ||= `frame ${i}: ${k}: ${y.length}, not ${x.length} (${y.slice(0, 3)}; ${x.slice(0, 3)})`; else x.forEach((v, j) => { const w = y[j]; if (v === w || (v !== v && w !== w) || (v == null && w == null)) return; if (typeof v !== 'number' || !(Math.abs(v - w) <= 1e-6 * (1 + Math.abs(v)))) bad ||= `frame ${i}: ${k} ${j}: ${w}, not ${v}`; });
    }
    if (b.eyes[0] > 0.02 || b.eyes[1] > 0.02) saw.eyes++; if (i && b.lamps.join() !== p.lamps.join()) saw.lamps++; if (i && Math.hypot(...b.x.map((v, j) => v - p.x[j])) > 0.05) saw.moved++; saw.said += b.said.length; if (i && b.arm[0] !== p.arm[0]) saw.arm++; if (b.arm[2] > 0) saw.steam++; if (b.sonic[13] > 0.01 || b.sonic[14] > 0.01 || b.sonic[15] > 0) saw.air++; if (b.shake[0] > 0) saw.shaken++; if (b.ended) saw.over++; saw.landed += b.landed; for (const t of b.told) if (t[0] === '{') { const e = JSON.parse(t); if (e.type === 'count') saw.count++; else if (e.type === 'ring') saw.ring++; else saw.done++; }
  }
  saw.spawns = B.at(-1).pools[0] - B[0].pools[0]; const missing = Object.entries(r.need).filter(([k, m]) => saw[k] < m);
  return [{ name: `${c.id}: two calls, as its pieces`, ok: !bad, why: bad || `${r.n} frames, ${n} numbers` }, { name: `${c.id}: it did what it was to`, ok: !missing.length, why: `${missing.map(([k, m]) => `${k}: not ${m}; `).join('')}${JSON.stringify(saw)}` }];
}

// ---- how the picture's taken (kern/picture.h), against main.js's own sums as they were: the sun looked at, past and away from, by every hour and weather, low and high, by the vehicle, in its seat and once it's in pieces
async function picture() {
  const { worldAt } = await import('./node/world.mjs'), { world: w } = await worldAt('islands'), R = mulberry32(3), r = (a, b) => a + R() * (b - a), cam = new THREE.PerspectiveCamera(60, 1.6, 0.2, 60000), K = WorldK.of(w), clear = (p) => K.E.pcClear(w.wx.p, p.x, p.y, p.z, w.half), F = { t: 0, sunVis: 0 }, saw = { flare: 0, shafts: 0, off: 0, behind: 0, close: 0, far: 0, seat: 0, wet: 0, night: 0 };
  const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), reach = 90000, far_ = w.tiles?.far, gvis = { shown: false, grey: 0 }, rig = { cam, mode: 'chase', near: 0 }, ac = { x: V(), radius: 6, dead: false, wrecked: false };
  w.reset(); if (far_) far_.viewDist = () => reach; const f = { ac, world: w, t: 0 }, round = new RoundK(f, rig, gvis); let bad = '', n = 0;
  try {
    for (let i = 0; i < 6000; i++) {
      if (i % 100 === 0) { w.setWeather(['clear', 'cloudy', 'storm', 'overcast', 'snow'][(i / 100) % 5]); w.setTime([12, 7, 17.6, 6.2, 9, 22][(i / 100) % 6]); }
      const dt = r(0.005, 0.1), full = i % 7 !== 0; f.t += dt; F.t = f.t; if (i % 9 === 0) { cam.position.set(r(-9000, 9000), 0, r(-9000, 9000)); cam.position.y = Math.max(w.heightAt(cam.position.x, cam.position.z), w.waterLevel) + [3, 80, 400, 3000, 12000][(i / 9) % 5]; w.wx.frame(0.001, f.t, cam.position, null); }
      const d = w.sunDir, k = i % 27 < 18 ? 0.5 : 4; cam.fov = r(25, 80); cam.updateProjectionMatrix(); cam.lookAt(cam.position.x + d.x + r(-k, k), cam.position.y + d.y + r(-k, k), cam.position.z + d.z + r(-k, k)); cam.updateMatrixWorld(true);
      gvis.shown = i % 3 === 0; gvis.grey = R(); ac.x.copy(cam.position).add(V(r(-60, 60), r(-20, 20), r(-60, 60))); ac.dead = i % 40 === 39; ac.wrecked = i % 40 === 38; rig.mode = i % 5 === 4 ? 'cockpit' : 'chase'; rig.near = i % 10 === 4 ? r(0.02, 0.2) : 0;
      const sp = cam.position.clone().addScaledVector(d, 1000).project(cam), onScreen = sp.z < 1 && Math.abs(sp.x) < 1.4 && Math.abs(sp.y) < 1.4; if (onScreen && !(F.sunAt > F.t - 0.1)) { F.sunAt = F.t; F.sunSeen = clear(cam.position); } else if (!onScreen) F.sunSeen = 0; F.sunVis += ((F.sunSeen ?? 0) - F.sunVis) * Math.min(1, dt * 6);
      const golden = Math.max(0, 1 - Math.abs(w.sunElev - 0.08) / 0.3), p = cam.position; let room = 0; if (!ac.dead && !ac.wrecked) room = Math.min(p.distanceTo(ac.x) - ac.radius * 1.3, p.y - Math.max(w.heightAt(p.x, p.z), w.waterLevel) - 60);
      let near = clamp(room * 0.5, 0.2, w.rain?.visible || w.snow?.visible ? 0.5 : 20); if (rig.mode === 'cockpit' && !ac.dead && rig.near) { near = rig.near; saw.seat++; } const far = Math.max(60000, far_ ? reach : 0, p.y > 5000 ? Math.hypot(far_ ? reach : 0, p.y) * 1.1 : 0);
      const A = [sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, onScreen ? F.sunVis * (1 - w.W.dark) : 0, full && sp.z < 1 && d.y > -0.03 ? (1 - w.W.dark) * smoothstep(1.8, 1.0, Math.max(Math.abs(sp.x), Math.abs(sp.y))) : 0, w.night ? 0.65 : 0.5, w.night ? 2.5 : 4.0, golden * 1.5 - w.W.dark * 0.5, (0.97 + golden * 0.12 - w.W.dark * 0.25) * (1 - 0.7 * (gvis.shown ? smoothstep(0, 0.7, gvis.grey) : 0)), near, far], B = round.picture(dt, full);
      A.forEach((v, j) => { n++; if (!(Math.abs(v - B[j]) <= 1e-4 * (1 + Math.abs(v)))) bad ||= `frame ${i}: ${['u', 'v', 'flare', 'shafts', 'bloom', 'threshold', 'warmth', 'saturation', 'near', 'far'][j]} ${B[j]}, not ${v}`; });
      if (B[2] > 0.05) saw.flare++; if (B[3] > 0.05) saw.shafts++; if (!onScreen) saw.off++; if (sp.z >= 1) saw.behind++; if (B[8] < 0.3) saw.close++; if (B[8] > 5) saw.far++; if (w.rain.visible || w.snow.visible) saw.wet++; if (w.night) saw.night++;
    }
  } finally { if (far_) delete far_.viewDist; round.end(); w.setWeather('clear'); w.setTime(12); }
  const few = Object.entries(saw).filter(([, k]) => k < 100); return [{ name: 'the picture: the sun, the grade and the near plane as they were', ok: !bad, why: bad || `${n} numbers` }, { name: 'the picture: every kind of it seen', ok: !few.length, why: JSON.stringify(saw) }];
}

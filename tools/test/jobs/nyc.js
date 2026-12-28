// Job: New York (one World, built once; every vehicle swapped into it once). Run by tools/test/jobs.py; see harness.js
// for T and the rules (build once, step with T.advance, draw fixed frame counts only for drawing claims, wait on
// states). The steps, in order (drawn = frames drawn on the real loop; stepped = game time, no drawing):
//   build + Dragonfly (Pilot)   New York built, the Dragonfly started (it is the one T.start that builds the World)
//   Dragonfly (Pilot): helipad  stepped (helipadcheck.js heliRun + heliChecks): starts on the H, level, facing the
//                               view, skids on the deck, engines off; the building under it has no damage key; the
//                               runway resting baseline (the same Dragonfly teleported to the runway, settled); back on
//                               the pad: rests 5 s as on the runway, rotor stopped, nothing touched; lifts to a 25 m
//                               hover; lands gently on the deck; rests as on the runway
//   Dragonfly: shader sweep     drawn: streaming quiet (T.settle), then the whole scene drawn once (every hidden object
//                               shown, culling off) and every event effect fired, drawn once (the only job that fires them): no
//                               stall, nothing waited for its shader (shadercheck.js sceneDrawn / eventsFired); then
//                               stepped until the effects have died out (not left on screen for the next step)
//   memory                      after the sweep (everything drawn once): every static mesh set to let go of its arrays
//                               on upload (gpuFree.js: road tiles, moored boats, rail beds, the traffic and parked
//                               batches, the stunt park; the land cover's pixels) holds none, some of each drawn; the
//                               traffic lights' arriving lanes in the compact index (signals.js). Counts, not bytes
//   Dragonfly: real loop        drawn: the tour flight (smoke.js tour: full power on the real loop over its 2 cockpit
//                               views, each drawn once; out of the cockpit and back to chase, 3 s stepped)
//   city worker                 the tiles nearest the aircraft built on the page and in the city worker: the same
//                               bytes (cityworker.js; real time); then a tall group's far copies, the same; then a tall
//                               group left till after the start, built in the worker and here: the same
//   road worker                 the road ribbons of the tiles nearest the aircraft, on the page and in the road worker: the
//                               same bytes (roadworker.js; real time)
//   Dragonfly (Arcade): helipad swapped in (realism doesn't rebuild the World); the helipad checks again, stepped
//   Rocket: pad                 swapped in; padcheck.js rocket('nyc'): on the pad, 5 s hold, 10 s burn past the tower,
//                               stepped
//   Rocket: real loop           drawn: the tour flight from where the burn left it
//   Dune Buggy: arch            swapped in (land start 'park'): at the stunt park's arch facing the first kicker
//   stunt park                  stepped (a fresh vehicle on the flight's physics): New York's site dry, flat and clear
//                               (tree canopy from the imagery); the Dune Buggy's kicker jump and loop run from its arch
//   Dune Buggy: road            the rule's road start (land start 'road': predicted with this World's answers), the
//                               flight's buggy put there as buildFlight puts it (teleport, no new start): in its lane,
//                               facing along the road (on the new roads: once they have streamed in there), nothing in a building
//   a traffic car knocked       one of the old roads' at the stunt park, one of the new roads' at the road start: it slides, drawn, and goes
//                               back into the traffic
//   Dune Buggy: buildings       the crash: placecheck's wall runs (walls.js gameRun: the game loop's own runs, stepped)
//                               into two building faces near the park, nothing of it inside (10 m/s at 35 deg, then
//                               30 m/s straight on); streaming quiet before the 30 m/s one (one quiet round), the crash
//                               stepped to its end, then drawn once: no stall, nothing waited for its shader, something
//                               broke off
//   Dirt Bike: arch + road      swapped in at the arch; the road start by teleport, as for the buggy
//   Speedboat, Jet Ski          each swapped in with boat start 'waterpark': at the water park's arch, afloat, upright,
//                               facing down the course
//   start rule wiring           every vehicle above started where the start rule predicts (wiring.js); over every
//                               stock preset, nothing but a rocket on the pad, nothing but a helicopter on the helipad
//   no site warnings            no '[stunts]' / '[waterpark]' warning at any point (from the World's build on)
// Every step also fails on a shader stall or a page error (the harness). Keep BASE's time and weather (T.start's cfg:
// start, mode, realism, landStart, boatStart only), or New York is built again.
// Not here, and why: placecheck's canyon marina fallback (Node startchoice + the wiring check at the canyon job);
// placecheck's "no shaders mid-flight" (every step's stall check); padcheck's/helipadcheck's spawn-everything and --ref
// pose comparisons (the wiring check: the rule over every preset, the real starts against it).
import { carsDrawn, recordsOf } from '../node/drawnrecs.mjs';
import { heliRun, heliChecks } from '../helipadcheck.js';
import { rocket, rocketChecks } from '../padcheck.js';
import { tour, tourChecks } from '../smoke.js';
import { sceneDrawn, eventsFired, phaseChecks } from '../shadercheck.js';
import { siteCheck, loopRun, judge } from '../stunts.js';
import { faces, gameRun } from '../walls.js';
import { wiringChecks, predictStart } from './wiring.js';
import { cityKeep, cityWorkerCheck } from './cityworker.js';
import { roadWorkerCheck } from './roadworker.js';
import { floraWorkerCheck } from './floraworker.js';

const LOC = 'nyc';
const TOL = 0.1; // m: the deepest anything may get inside a building (placecheck.py)

export async function run(T) {
  const S = T.S, started = [];
  // the World's own warnings about its stunt site and water park (from the build on: they're logged while it plans)
  const siteWarns = [], warn0 = console.warn;
  console.warn = (...a) => { const m = a.map(String).join(' '); if (/^\[(stunts|waterpark)\]/.test(m)) siteWarns.push(m); warn0(...a); };
  const begin = async (name, cfg = {}) => {
    const s = await T.start(name, LOC, cfg);
    started.push({ name, location: LOC, cfg, start: s.start });
    return `${s.how} in ${(s.ms / 1000).toFixed(1)} s (${s.frames} frames), started at ${s.start}`;
  };
  const cityDone = cityKeep(); // (the first few of the city's jobs, as sent and answered: cityWorkerCheck)
  try {
    await T.step('build New York + Dragonfly (Pilot)', async () => {
      const d = await begin('Dragonfly');
      T.log(`start cost (info only, no verdict; flight_ready, src/startStats.js): ${JSON.stringify(S.lastStart)}`);
      return d;
    });

    await T.step('city workers: their jobs as the page does them', () => cityWorkerCheck(T).finally(cityDone));

    await T.step('Dragonfly (Pilot): helipad', () => helipad(T));

    await T.step('Dragonfly: shader sweep (scene, events)', async () => {
      const q = await T.settle();
      const scene = await sceneDrawn();
      T.checks(phaseChecks('scene drawn', scene));
      const events = await eventsFired({ settled: false }); // (just settled; the scene phase streams nothing in)
      T.checks(phaseChecks('every event fired', events));
      return `settled in ${q.rounds} rounds (${JSON.stringify(q.held)}); ${scene.objects} hidden/culled objects shown`;
    });

    await T.step('Dragonfly: real loop + cockpit views', async () => { const f = await tour(); T.checks(tourChecks(f)); return `${f.views} view(s): ${f.names.join(', ')}`; });

    await T.step('road worker: ribbons as the page builds them', () => roadWorkerCheck(T));
    await T.step('flora worker: cells as the page makes them', () => floraWorkerCheck(T));

    await T.step('Dragonfly (Arcade): helipad', async () => { await begin('Dragonfly', { realism: 'arcade' }); return helipad(T); });

    await T.step('Rocket: on the pad, hold + launch', async () => {
      const r = await rocket(LOC);
      started.push({ name: 'Rocket', location: LOC, cfg: {}, start: r.start });
      T.checks(rocketChecks(r));
      return `released after ${r.burn.releasedAt?.toFixed(2)} s, ${r.burn.height.toFixed(0)} m up after ${r.burn.seconds.toFixed(1)} s`;
    });

    await T.step('Rocket: real loop + cockpit views', async () => { const f = await tour(); T.checks(tourChecks(f)); return `${f.views} view(s): ${f.names.join(', ')}`; });

    let parkAt = null;
    await T.step('Dune Buggy: at the stunt park arch', async () => {
      const how = await begin('Dune Buggy', { landStart: 'park' });
      parkAt = T.F.ac.x.clone();
      archCheck(T, 'Dune Buggy');
      return how;
    });

    await T.step('stunt park: site, kicker jump + loop run', () => {
      const F = T.F; F.world.gust.set(0, 0, 0); F.world.gustT.set(0, 0, 0);
      const site = siteCheck(S);
      T.check('the site is dry, flat and clear (tree canopy included)', site.ok, site.why);
      const loop = loopRun(S, 'Dune Buggy', 'pilot');
      T.checks(judge({ loop: [loop] }, LOC));
    });

    await T.step('a traffic car in the land round the city knocked off its lane, drawn sliding', async () => {
      const at = T.F.ac.x.clone(), [x, z] = [-11000, -3400], up = [x, T.F.world.heightAt(x, z) + 60, z]; T.teleport({ pos: up }); await T.settle({ quiet: 1 }); // (Fort Lee: few drive by the park)
      // held over the car nearest there each step: left to fall it was wrecked, and a wreck's camera stays with it; left to wait, some runs had none drive by
      const V = T.F.traffic.vehicles, Q = T.F.world.squares, over = () => { let b = null, d = Infinity; for (const o of V.K.driven()) { const c = V.K.list[o.i]; if (!(Q.is[(o.c - Q.c0) * Q.na + o.a - Q.a0] & 16) || !Number.isFinite(c?.px)) continue; const e = Math.hypot(c.px - x, c.pz - z); if (e < d) { d = e; b = c; } } T.teleport({ pos: b ? [b.px, b.py + 25, b.pz] : up }); };
      T.stepUntil(() => { over(); return V.near.length > 5; }, { max: 20, soft: true, what: 'cars in Fort Lee' }); knockedCar(T, 16); T.teleport({ pos: at }); await T.settle({ quiet: 1 }); T.check('the buggy is whole after it', !T.F.ac.dead);
    });

    await T.step('Dune Buggy: road start', () => roadCheck(T, 'Dune Buggy'));

    await T.step('a traffic car of the city knocked off its lane, drawn sliding', () => knockedCar(T, 0));

    await T.step('Dune Buggy: into two buildings (the crash)', () => walls(T, parkAt));

    await T.step('Dirt Bike: at the arch + road start', async () => {
      const how = await begin('Dirt Bike', { landStart: 'park' });
      archCheck(T, 'Dirt Bike');
      await roadCheck(T, 'Dirt Bike');
      return how;
    });

    for (const boat of ['Speedboat', 'Jet Ski']) {
      await T.step(`${boat}: at the water park`, async () => { const how = await begin(boat, { boatStart: 'waterpark' }); waterparkCheck(T, boat); return how; });
    }

    await T.step('start rule wiring', async () => { await wiringChecks(T, started); return `${started.length} starts: ${started.map((s) => `${s.name} ${s.start}`).join(', ')}`; });

    await T.step('no stunt site / water park warnings', () => {
      for (const [k, what] of [['stunts', 'stunt site'], ['waterpark', 'water park']]) {
        const w = siteWarns.filter((m) => m.startsWith(`[${k}]`));
        T.check(`no ${what} warnings`, !w.length, w.join('; ').slice(0, 600));
      }
    });
  } finally {
    console.warn = warn0;
  }
}

// ---------- the helipad ----------
function helipad(T) {
  const r = heliRun(T.F);
  T.checks(heliChecks(r));
  if (!r.hold) return `started at ${r.start}`;
  return `pad ${r.pad.name}: deck ${r.pad.deckY.toFixed(1)} m; hover band ${r.lift.hoverBand.toFixed(2)} m; touchdown ${(-r.land.touch?.vy || 0).toFixed(2)} m/s, ${r.land.off.toFixed(2)} m off the H`;
}

// ---------- cars and bikes (placecheck.py's stunts part) ----------
// where the flight's vehicle stands against World.landStart(where): distance from the spot, facing along its heading,
// any hull point inside a building or tree (after a second stepped with the brake on, as placecheck did)
function carAt(T, where) {
  const S = T.S, F = S.F, ac = F.ac, W = F.world, THREE = S.THREE, s = W.landStart(where);
  if (!s) return null;
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(ac.q), ax = new THREE.Vector3(-Math.sin(s.heading), 0, -Math.cos(s.heading)), g = W.groundAt(ac.x.x, ac.x.z);
  let hit = 0; for (const p of ac.parts) for (const h of p.hull) if (W.treeHit?.(ac.worldPoint(h))) hit++;
  return { d: Math.hypot(ac.x.x - s.pos.x, ac.x.z - s.pos.z), fx: f.dot(ax), car: !!ac.isCar, bike: !!ac.isBike, cfgStart: F.cfgStart, ground: g.type,
    onRoad: W.nearRoad ? W.nearRoad(ac.x.x, ac.x.z, 2) : null, hit, road: s.id === 'road' ? { x: Math.round(s.pos.x), z: Math.round(s.pos.z), dist: s.dist } : null };
}
function archCheck(T, name) {
  T.advance(1);
  const st = carAt(T, 'park');
  T.check(`${name} starts at the start arch, facing the first kicker`, st && st.car && st.d < 3 && st.fx > 0.95 && st.cfgStart === 'park',
    st ? `${st.d.toFixed(1)} m from the arch, heading ${st.fx.toFixed(2)}, started at ${st.cfgStart}${st.bike ? ' (bike)' : ''}` : 'no stunt park start here');
}
// The road start without a new flight: the rule (with this World's answers) must send this vehicle to World.landStart
// ('road') through buildFlight's 'park' spawn; the flight's vehicle is then put there as buildFlight puts it. On the new roads
// (squares.js) that is a place on one of their own lanes, known once those are in, as the game asks again at the hand-over
// (main.js reseat): they stream in round the vehicle first, in real time.
async function roadCheck(T, name) {
  const F = T.F, ac = F.ac, p = predictStart(name, { landStart: 'road' }, F.world);
  T.check(`${name}: the start rule sends a road start to the road`, p.start === 'road' && p.spawn === 'park' && !!p.park, `start ${p.start}, spawn ${p.spawn}`);
  if (!p.park) return;
  T.S.controls.pedal.gas = 0; T.S.controls.keys.clear?.();
  const put = () => ac.spawn(F.env, p.park.at(0), p.park.heading), Q = F.world.squares, { x, z } = p.park.pos; put(); // (buildFlight: ac.spawn(env, park.at(slot), park.heading))
  if (Q?.here(x, z)) {
    await T.until(() => { T.advance(1 / 60); return p.park.found || (p.park.look() && p.park.found) || Q.lost.length > 0; }, { what: 'the new roads round the road start to be in' });
    T.check(`${name}: the road start is on a lane of the new roads`, p.park.found, Q.lost.length ? `squares lost: ${JSON.stringify(Q.lost.slice(0, 3))}` : '');
    await T.until(() => { T.advance(1 / 60); return Q.readyIn(p.park.pos.x - 50, p.park.pos.z - 50, p.park.pos.x + 50, p.park.pos.z + 50); }, { what: 'the ground at the road start to be in' }); put();
  }
  T.advance(1);
  const st = carAt(T, 'road');
  T.check(`${name} starts on the road, in its lane, facing along it`, st && st.d < 3 && st.fx > 0.95 && st.hit === 0,
    st ? `${st.d.toFixed(1)} m from the spot ${JSON.stringify(st.road)}, heading ${st.fx.toFixed(2)}, ground ${st.ground}, on a drawn road ${st.onRoad}, ${st.hit} hull points in a building` : 'no road start');
}

// A traffic car knocked off its lane (#625, vehicles.js loosen: as a shove from the player's vehicle leaves it) is drawn
// where it slides, with the real models in the batch, by the game loop's own frames (the Node suite traffichits has the
// physics, but no batch to draw into). In Fort Lee, in New Jersey, a car
// of the land round the city (land 16: src/squares.js is); at the road start one of the city's (0). It is not put
// back on a lane (kern/driving.h) but goes among the idle ones, to come in again elsewhere, and only once nobody sees it (kern/traffic.h rejoin)
function knockedCar(T, land) {
  const F = T.F, V = F.traffic.vehicles, ac = F.ac; let c = null, best = Infinity;
  const Q = F.world.squares, isLand = (a, c) => Q.is[(c - Q.c0) * Q.na + a - Q.a0] & 16, news = new Set(V.K.driven().filter((d) => isLand(d.a, d.c) === land).map((d) => d.i)), near = V.near; for (const o of near) { if (o.tow || o.loose || !news.has(o.i)) continue; const d = Math.hypot(o.px - ac.x.x, o.pz - ac.x.z); if (d < best) { best = d; c = o; } }
  T.check('a traffic car near the buggy', !!c, c ? `${best.toFixed(0)} m off` : `${near.length} near cars, ${news.size} on ${land ? 'the land\'s' : 'the city\'s'} lanes`); if (!c) return;
  const onNew = () => V.K.driven().some((d) => d.i === c.i), o = V.loosen(c); o.vx += -c.hz * 8; o.vz += c.hx * 8; o.w = 2;
  T.advance(0.5);
  const fine = [c.px, c.py, c.pz].every(Number.isFinite);
  const I = carsDrawn(V.K); let drawn = false; for (let k = 0; k < V.K.nShapes - 1 && fine; k++) { const R = recordsOf(V.K.E, I, k); for (let i = 0; i < R.length; i += 16) if (Math.hypot(R[i + 3] - c.px, R[i + 11] - c.pz) < 0.05) drawn = true; }
  T.check('the knocked car slides, drawn (a record of its shape) where it is', !!c.loose && drawn && fine, `loose ${!!c.loose}, drawn ${drawn}, at ${fine ? `${c.px.toFixed(0)}, ${c.pz.toFixed(0)}` : 'not finite'}`);
  const at = ac.x.clone(); T.teleport({ pos: [at.x + 6000, at.y + 300, at.z] }); if (c.loose) c.loose.t = 1e3; T.advance(0.2); // (a long time loose, and nobody near)
  T.check('and, out of sight, out of the way: among the cars to come in again', !c.loose && !V.loose.includes(c) && !onNew(), c.loose ? 'still loose' : onNew() ? 'on a lane' : 'idle'); T.teleport({ pos: at });
}

// The game loop's own runs into building faces near the park (placecheck.py's walls part), the second one the crash
// that's drawn (shadercheck's crash phase at New York). Stepped; drawn: one round of streaming quiet before the crash
// and one frame after it. gameRun steps the crash through to its end (2.5 game s: the parts are off, the building's
// chunks, shards and dust out), so everything it adds is in the scene before that frame, and one frame proves the claim
// (shadercheck.js sceneDrawn: a missing program compiles in that render, a stall; an added object is checked by
// flushNew before it, a late show). More frames would only redraw the dust (#278: 1-2 s each on CI).
async function walls(T, near) {
  const S = T.S, F = T.F, ac = F.ac, THREE = S.THREE;
  const fs = faces(S, near || ac.x, { max: 2 });
  if (!fs.length) { T.check('in the game loop the Dune Buggy stays out of the buildings', false, 'no building faces found near the park'); return; }
  const runs = [], gentle = fs.length > 1 ? 1 : 0, f0 = fs[0];
  // the gentle run first (10 m/s at 35 deg, into the second face): after the crash it would be driving a wreck
  runs.push({ face: gentle, v: 10, a: 35, ...(await gameRun(S, fs[gentle], 10, 35)) });
  F.paused = false; // (gameRun pauses the flight when it's done)
  // then streaming quiet where the crash happens (the first face, 14 m out, where walls.js sets a straight-on run up),
  // so a late show in the drawn frames is the crash's own
  ac.spawn(F.env, new THREE.Vector3(f0.cx + f0.nx * 14, 0, f0.cz + f0.nz * 14), Math.atan2(f0.nx, f0.nz));
  await T.settle({ quiet: 1 }); // (the buggy has been drawn at the arch next door: one quiet round; streaming steps in game time, so this is the same on every run)
  const c0 = T.counters(), lost0 = ac.stats.partsLost;
  runs.push({ face: 0, v: 30, a: 0, ...(await gameRun(S, f0, 30, 0)) });
  F.paused = false;
  const lost = ac.stats.partsLost - lost0;
  await T.frames(1, { what: 'the crash drawn' });
  T.noStalls('the crash drawn: nothing drawn with no warm-up', c0);
  T.check('the crash happened (something broke off)', lost > 0, `${lost} parts lost at 30 m/s`);
  const worst = runs.reduce((a, x) => (x.maxPen > a.maxPen ? x : a));
  T.check(`in the game loop the Dune Buggy stays out of the buildings (${runs.length} runs)`, worst.maxPen <= TOL,
    `deepest ${worst.maxPen} m (${worst.v} m/s, ${worst.a} deg); closest to the face's middle: ${runs.map((x) => `${x.closest} m`).join(', ')}`);
  return runs.map((x) => `${x.v} m/s ${x.a} deg: ${x.maxPen} m in${x.dead ? ', dead' : ''}`).join('; ');
}

// ---------- boats (placecheck.py's waterpark part) ----------
function waterparkCheck(T, name) {
  T.advance(1);
  const F = T.F, ac = F.ac, P = F.world.waterParks, THREE = T.THREE;
  if (!P) { T.check(`${name} starts at the water park`, false, `New York has no water park (started at ${F.cfgStart})`); return; }
  const s = P.start, f = new THREE.Vector3(0, 0, -1).applyQuaternion(ac.q), ax = new THREE.Vector3(-Math.sin(s.heading), 0, -Math.cos(s.heading));
  const d = Math.hypot(ac.x.x - s.pos.x, ac.x.z - s.pos.z), fx = f.dot(ax), wet = ac.boat ? ac.boat.wet : 0, up = ac.up.y;
  T.check(`${name} starts at the water park, afloat, facing down the course`, d < 3 && fx > 0.95 && wet > 0.05 && up > 0.95 && F.cfgStart === 'waterpark',
    `${d.toFixed(1)} m from the start, heading ${fx.toFixed(2)}, wet ${wet.toFixed(2)}, up ${up.toFixed(2)}, started at ${F.cfgStart}`);
}

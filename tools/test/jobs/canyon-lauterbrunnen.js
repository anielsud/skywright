// Job: the Grand Canyon, then Lauterbrunnen, in one session (two places, each built once; the second must not compile
// in flight what the first showed: the #187 check). Run by tools/test/jobs.py; see harness.js for T and the rules
// (build once, step with T.advance, draw fixed frame counts only for drawing claims, wait on states).
//
//   audio: engine voices    the AudioContext runs, without decoding the 131 clips (cars' and bikes' engines are
//                           synthesized: src/motorSound.js; the clips are the hangar job's)
//   canyon (built by the first flight):
//   - Dirt Bike from the stunt park (builds the canyon), then its tour (smoke.js tour(): full power on the real loop
//     over every cockpit view drawn, at least 2 frames; 3 s stepped) and its engine voice audible
//   - Dune Buggy swapped in at the stunt park: the same tour and engine check (then the AudioContext is suspended)
//   - the shader sweep: streaming quiet, the whole scene drawn (1 frame); the Dune Buggy's ground crash (stepped to the
//     impact, 5 frames drawn; parts must come off)
//   - Rocket swapped in on the pad: padcheck.js rocket() (stepped)
//   lauterbrunnen (built by the Rocket's flight there: the pad check needs no extra swap):
//   - Rocket on the pad (padcheck); streaming quiet and the whole scene
//     drawn; #187: nothing compiled mid-flight from before the build to here
//   - the restart suite (restart.py's checks, driven here; the fresh-start memory comparison local only), ordered so
//     no flight is started twice: damage, restart (also the launch pad start type's restart), whole again; 2 more
//     restarts (damage before the last): memory flat; back to the hangar frees the World, a fresh Rocket start builds
//     a new one with the same spawn, and (local runs only) holds the same GPU memory as that World damaged and restarted
//     (both measured with streaming quiet round the spawn and the flora held still, #291); one start type per kind of spawn (air, stunt park, water park: see STARTS), each
//     swapped into that World, restarted, then 4 s stepped on (runway, street and marina: the startchoice Node suite)
//   - start-rule wiring (wiring.js wiringChecks) over every flight started here
// Keep BASE's time and weather (T.start's cfg: start, mode, realism, landStart, boatStart only), or a place is built
// again.
import { tour, tourChecks, motorVoice, motorChecks } from '../smoke.js';
import { rocket, rocketChecks } from '../padcheck.js';
import { sceneDrawn, crash, phaseChecks } from '../shadercheck.js';
import { snap, damage, damaged, whole, settled, damageChecks, memoryChecks, freshChecks, startTypeCheck, worldHolds, watchMeshes } from '../restart.js';
import { roadWorkerCheck } from './roadworker.js';
import { floraWorkerCheck } from './floraworker.js';

const L = 'lauterbrunnen';
// The start types restarted after the launch pad (that one is the Rocket's, restarted in the damage step), each swapped
// into the fresh World, then restarted. A restart runs the same code for every start type (main.js restartFlight:
// endFlight(true) keeps the World and reset()s it, buildFlight starts the same cfg again); start types differ only in
// where buildFlight puts the vehicle and what the 4 s after it drive through. One per kind of start, each the one
// whose 4 s run over state World.reset() puts back:
//   air          planAirStart and an airborne spawn with speed and throttle (main.js alone: Node can't reach it)
//   stunt park   a car on the ground at the stunt park's arch (its ramps, boosts and state: World.reset)
//   water park   a boat afloat at the water park's arch (its boosts and state: World.reset)
// runway, street and marina put the vehicle down the same way from a different spot (Aircraft.spawn at the World's
// answer): the startchoice Node suite's Lauterbrunnen case checks that a restart gives each of them (and the two above)
// the same start and spawn pose as a fresh start, after damage and World.reset.
const STARTS = [
  ['air', 'Kestrel', { start: 'air' }],
  ['stunt park', 'Dune Buggy', { landStart: 'park' }],
  ['water park', 'Speedboat', { boatStart: 'waterpark' }],
];

export async function run(T) {
  const S = T.S, started = [];
  watchMeshes(S); // (so that a mesh left behind by a restart is named)
  // every flight started here, for the start-rule wiring: the flight's own cfg and where it started
  const rec = (name) => {
    const F = T.F, c = F.cfg;
    started.push({ name, location: c.location, cfg: { start: c.start, mode: c.mode, realism: c.realism, landStart: c.landStart, boatStart: c.boatStart }, start: F.cfgStart });
  };

  await T.step('audio: engine voices (no clips decoded)', async () => {
    const A = S.audio;
    // init() starts the 131 clips decoding (~30 s of CPU on CI): not needed here, the engine voices checked are
    // synthesized (motorSound.js), so the loader is skipped for this init only
    A.loadSamples = async () => {};
    try { A.init(); } finally { delete A.loadSamples; }
    if (A.ctx?.state === 'suspended') A.ctx.resume();
    await T.until(() => A.ctx?.state === 'running', { what: 'the AudioContext to run', timeout: 30 });
    return `AudioContext running at ${A.ctx.sampleRate} Hz`;
  });

  // ---------------- the Grand Canyon ----------------
  await T.step('canyon: build + Dirt Bike (stunt park)', async () => {
    const s = await T.start('Dirt Bike', 'canyon', { landStart: 'park' }); rec('Dirt Bike');
    return `${s.how} in ${(s.ms / 1000).toFixed(1)} s, start ${s.start}`;
  });
  await T.step('canyon: Dirt Bike: tour, cockpit views, engine', () => tourWithEngine(T));

  await T.step('canyon: Dune Buggy swapped in (stunt park)', async () => {
    const s = await T.start('Dune Buggy', 'canyon', { landStart: 'park' }); rec('Dune Buggy');
    return `${s.how} in ${(s.ms / 1000).toFixed(1)} s, start ${s.start}`;
  });
  await T.step('canyon: Dune Buggy: tour, cockpit views, engine', async () => {
    try { return await tourWithEngine(T); } finally { await S.audio.ctx?.suspend(); } // (no more sound checked: spare the CPU)
  });

  await T.step('canyon: on foot (Dune Buggy): out, walk, back in', () => onFoot(T)); // (#620; stalls fail it: the walker's figure compiles nothing in flight)

  await T.step('canyon: sweep: scene drawn', async () => {
    const q = await T.settle(), r = await sceneDrawn();
    T.checks(phaseChecks('canyon scene', r));
    return `streaming quiet in ${q.rounds} rounds; ${r.objects} hidden/culled things shown`;
  });
  await T.step('canyon: sweep: ground crash (Dune Buggy)', async () => {
    const r = await crash('canyon');
    T.checks(phaseChecks('canyon crash', r));
    return `into the ${r.target}: ${r.partsLost} parts lost`;
  });

  let canyonWorld = null;
  await T.step('canyon: Rocket on the pad', async () => {
    const r = await rocket('canyon'); rec('Rocket'); canyonWorld = T.F.world;
    T.checks(rocketChecks(r));
    return `start ${r.start}, ${r.burn.height.toFixed(0)} m up after ${r.burn.seconds.toFixed(1)} s`;
  });

  // the start rule's wiring is checked against the World that is up (wiring.js): canyon's starts now, before it goes
  await T.step('canyon: start-rule wiring', async () => {
    const { wiringChecks } = await import('./wiring.js');
    return wiringChecks(T, started.filter((s) => s.location === 'canyon'));
  });

  await T.step('canyon: road worker: ribbons as the page builds them', () => roadWorkerCheck(T)); // (off a city: skirts and overlaps too, #404; the last place with old roads)

  // ---------------- Lauterbrunnen ----------------
  let c187 = null;
  await T.step(`${L}: build + Rocket on the pad`, async () => {
    c187 = T.counters();
    const r = await rocket(L); rec('Rocket');
    T.check('a new World for the second place', T.F.cfg.location === L && T.F.world !== canyonWorld, `at ${T.F.cfg.location}`);
    T.checks(rocketChecks(r));
    return `start ${r.start}, ${r.burn.height.toFixed(0)} m up after ${r.burn.seconds.toFixed(1)} s; ${T.since(c187).programs} programs added`;
  });
  await T.step(`${L}: flora worker: cells as the page makes them`, () => floraWorkerCheck(T)); // (#404 step 5)

  await T.step(`${L}: sweep: scene drawn + #187`, async () => {
    const q = await T.settle(), r = await sceneDrawn();
    T.checks(phaseChecks(`${L} scene`, r));
    // #187 (shadercheck.py --fly): a second place compiled in flight the programs the first had already shown (the
    // crew's). From before this place was built to here, its first flight (the Rocket, flown at the canyon too) and its
    // whole scene drawn: nothing compiled mid-flight. (Every later step here fails on a stall as well.)
    const d = T.since(c187);
    T.check('#187: the second place compiles nothing in flight (crew, vehicle, world programs)', d.stall === 0,
      d.stall ? `${d.stall} first drawn with no warm-up: ${d.messages.join(', ').slice(0, 800)}` : `${d.programs} programs added behind the loading screen, ${d.drawn} frames drawn`);
    return `streaming quiet in ${q.rounds} rounds; ${r.objects} hidden/culled things shown`;
  });

  // the restart suite (restart.py, at Lauterbrunnen). The Rocket's flight is the one restarted.
  let s0, s1; const snaps = [];
  await T.step(`${L}: restart: damage, restart, whole again`, async () => {
    s0 = snap(S);
    const d = damage(S);
    T.advance(3); // (the game brings them down: debris, dust, fires; stepped, not drawn)
    const dd = damaged(S);
    await T.restart(); s1 = await settled(S, { mem: true }); snaps.push(s1); // (the first of the memory check's restarts)
    T.checks(damageChecks(L, d, dd, s0, s1, whole(S)));
    // the launch pad start type: this restart, as it started (s0), then 4 s on (no throttle: it sits on the pad)
    T.advance(4);
    T.check(...startTypeCheck(L, 'launch pad', s0, s1, snap(S), false, s0.world));
    return `${d.buildings} buildings hit, ${dd.chunks} debris; world ${s0.world} kept`;
  });
  await T.step(`${L}: restart: memory flat over 3 restarts`, async () => {
    for (const k of [1, 2]) {
      if (k === 2) { damage(S); T.advance(1.5); } // (damage before every other restart; the first had it above)
      await T.restart(); snaps.push(await settled(S, { mem: true }));
    }
    T.checks(memoryChecks(L, snaps, s0.world));
    const g = snaps.map((s) => s.geometries).join(' '), t = snaps.map((s) => s.textures).join(' ');
    return `geometries ${g}, textures ${t}`;
  });
  let s2;
  await T.step(`${L}: restart: hangar frees the World; fresh start`, async () => {
    await T.end();
    const kept = !!S.kept, holds = await worldHolds();
    const s = await T.start('Rocket', L); rec('Rocket');
    // the memory comparison, like with like (#291): this World measured, then damaged, restarted and measured the same
    // way. The flora (trees: its cells and impostors, the slowest streamer, ~23 game s to finish at Low) is held still
    // for both, so neither has more of it streamed in than the other, without waiting for it; everything else streams
    // quiet round the spawn (T.settle) before each. Local runs only (compareMemory): its ~11 more drawn frames, 6 game s
    // and a restart are still ~25-50 s under SwiftShader, on a CI job near the critical path; CI skips that work, not
    // just the verdict (its flat-over-restarts checks still catch a leak)
    if (T.ci) {
      s2 = await settled(S);
      T.checks(freshChecks(L, kept, s0, s1, s2, null, holds));
      return `${s.how} in ${(s.ms / 1000).toFixed(1)} s, start ${s.start}; GPU memory comparison skipped (CI)`;
    }
    const fl = T.F.world.flora; if (fl) fl.update = () => {}; // (held: what it has built at the start stays as it is)
    let r;
    try {
      await T.settle(); await memQuiet(T); s2 = await settled(S, { mem: true });
      damage(S); T.advance(3); await T.restart();
      await T.settle(); await memQuiet(T); r = await settled(S, { mem: true });
    } finally { if (fl) delete fl.update; }
    T.checks(freshChecks(L, kept, s0, s1, s2, r, holds));
    return `${s.how} in ${(s.ms / 1000).toFixed(1)} s, start ${s.start}; geometries ${s2.geometries} / ${r.geometries}, textures ${s2.textures} / ${r.textures}`;
  });
  for (const [label, name, cfg] of STARTS) {
    await T.step(`${L}: restart: ${label} (${name})`, async () => {
      await T.start(name, L, cfg); rec(name);
      const f = await settled(S);
      await T.restart();
      const r = await settled(S);
      T.go(true); T.advance(4); const e = snap(S); T.go(false);
      T.check(...startTypeCheck(L, label, f, r, e, true, s2.world));
      return `start ${f.start}`;
    });
  }

  // ---------------- the start rules, over every flight started here ----------------
  await T.step(`${L}: start-rule wiring`, async () => {
    const { wiringChecks } = await import('./wiring.js');
    return wiringChecks(T, started.filter((s) => s.location === L));
  });
}

// The tour flight (smoke.js tour) and, right after it, the engine voice: cars' and bikes' engines are synthesized voices
// (motorSound.js) that audio.update drives every game step; read at once (smoke.js motorVoice: the level the game set,
// not the audio clock's progress, so it is judged on every machine).
async function tourWithEngine(T) {
  const f = await tour(), m = motorVoice();
  T.checks(tourChecks(f));
  T.checks(motorChecks(m));
  const r = f.ride;
  return `${f.ran.toFixed(2)} s over ${f.frames} frames; ${r ? `${r.speed.toFixed(0)} m/s, ` : ''}${f.views} cockpit view(s)${m.kind ? `, engine ${m.goal.toFixed(2)}` : ''}`;
}

// a new World's textures stream in over its first moments: drawn frames until GPU memory holds still for 3 in a row
// (restart.py waited 600 ms of wall clock for the same)
async function memQuiet(T) {
  const m = () => { const s = T.S.gfx.core.stats || {}; return `${s.textureBytes}/${s.meshBytes}/${s.drawables}`; };
  let last = m(), calm = 0;
  await T.untilFrames(() => { const k = m(); calm = k === last ? calm + 1 : 0; last = k; return calm >= 3; }, { max: 600, what: 'GPU memory to hold still after the fresh start' });
}

// How deep a person with feet at f is in the vehicle's parts (alive parts' boxes in its own frame, a wheel's whole tyre),
// the most at any height up the body, sideways, the body of radius r. 0: clear
function bodyOverlap(ac, f, r) {
  const V = ac.x.constructor, q = ac.q.clone().invert(), a = new V(), P = new V(); let o = 0;
  for (const p of ac.parts) {
    if (!p.alive) continue;
    const lo = new V(Infinity, Infinity, Infinity), hi = lo.clone().negate();
    for (const h of p.hull) { lo.min(h); hi.max(h); }
    if (p.gear) for (const w of p.gear.wheels) for (const s of [-1, 1]) { a.copy(w.top).addScaledVector(w.dir, w.len); a.y += s * w.r; a.z += s * w.r; lo.min(a); hi.max(a); lo.min(w.top); hi.max(w.top); }
    if (!Number.isFinite(lo.x)) continue;
    for (let i = 0; i < 9; i++) { P.set(f.x, f.y + 0.3 + i * 0.18, f.z).sub(ac.x).applyQuaternion(q); if (P.y >= lo.y && P.y <= hi.y) o = Math.max(o, Math.min(P.x - (lo.x - r), hi.x + r - P.x, P.z - (lo.z - r), hi.z + r - P.z)); }
  }
  return o;
}

// On foot (#620): stopped, get out (the GET OUT button showing, the pilot's seat emptied, the walker on the ground beside
// the vehicle, the walking controls), walk away on the keys (moving, on the ground, never inside the vehicle), walk
// back (GET IN showing within reach), get in (the pilot back, the car's controls), and drive off.
async function onFoot(T) {
  const S = T.S, F = T.F, ac = F.ac, { reach, groundBelow, WALK } = await import('/src/walker.js');
  const btn = () => document.querySelector('[data-act="exit"]'), shown = () => document.querySelector('.touch').classList.contains('can-exit');
  // (from the stunt park's start arch, on the flat: the tour before leaves the buggy wherever its 3 s ended, which on CI's
  // slower frames was up on a stunt structure, where the walk away stepped off the deck's edge)
  const s0 = F.world.landStart('park'); ac.spawn(F.env, (s0.at ? s0.at(0) : s0.pos).clone(), s0.heading);
  T.stepUntil(() => ac.v.length() < 0.5 && shown(), { max: 20, what: 'stopped, with GET OUT showing' });
  T.check('stopped: GET OUT shows', shown() && btn().textContent === 'GET OUT', btn().textContent);
  S.onAction('exit'); await T.until(() => F.onFoot && !F.blink, { what: 'getting out', timeout: 10 });
  T.advance(1 / 30); // (a frame or two on foot: the button follows in the frame)
  const w = F.walker, g = groundBelow(F.env, w.x.x, w.x.z, w.x.y);
  T.check('out: the walker stands on the ground beside the vehicle', Math.abs(w.x.y - g.h) < 0.05 && reach(ac, w.x) < WALK.reach && bodyOverlap(ac, w.x, WALK.radius) === 0, `${(w.x.y - g.h).toFixed(3)} m off the ground, ${reach(ac, w.x).toFixed(2)} m from the vehicle`);
  T.check('out: the seat is empty, the walker shows, walking controls', F.pilot && !F.pilot.root.visible && w.root.visible && S.controls.vehicle === 'walk' && btn().textContent === 'GET IN', `pilot ${F.pilot?.root.visible}, controls ${S.controls.vehicle}, button ${btn().textContent}`);
  const p0 = w.x.clone(); let inside = 0, air = 0;
  S.rig.walkYaw = w.heading + Math.PI; S.rig.look.yaw = 0; // (facing away from the vehicle: walk off)
  S.controls.keys.add('w');
  try { for (let i = 0; i < 180; i++) { T.advance(1 / 60); if (bodyOverlap(ac, w.x, WALK.radius) > 0.02) inside++; if (w.x.y < groundBelow(F.env, w.x.x, w.x.z, w.x.y).h - 0.02) air++; } } finally { S.controls.keys.delete('w'); }
  const went = Math.hypot(w.x.x - p0.x, w.x.z - p0.z);
  T.check('walking: 3 s on the W key goes somewhere, never under the ground or into the vehicle', went > 3 && !inside && !air, `${went.toFixed(1)} m; ${inside} frames in the vehicle, ${air} under the ground`); // (off a kerb or a berm it drops: fine)
  T.check('walking: GET IN hides away from the vehicle', reach(ac, w.x) > WALK.reach ? !shown() : true, `${reach(ac, w.x).toFixed(1)} m away, button ${shown() ? 'shown' : 'hidden'}`);
  S.rig.walkYaw = Math.atan2(-(ac.x.x - w.x.x), -(ac.x.z - w.x.z)); S.controls.keys.add('w'); // (back towards it)
  let back = true; try { T.stepUntil(() => reach(ac, w.x) < WALK.reach - 0.5, { max: 10, what: 'back at the vehicle' }); } catch (e) { back = false; } finally { S.controls.keys.delete('w'); }
  if (!back) { const t = { x: ac.x.x - w.x.x, z: ac.x.z - w.x.z }, l = Math.hypot(t.x, t.z), prof = [];
    for (let dd = 0; dd <= 1.2; dd += 0.15) { const g = groundBelow(F.env, w.x.x + t.x / l * dd, w.x.z + t.z / l * dd, w.x.y); prof.push(`${(g.h - w.x.y).toFixed(2)}/${g.n.y.toFixed(2)}${g.type[0]}${g.stunt ? 's' : ''}`); }
    T.check('back: walking back reaches the vehicle', false, `stuck at ${[w.x.x, w.x.y, w.x.z].map((v) => v.toFixed(1))}, vehicle ${[ac.x.x, ac.x.y, ac.x.z].map((v) => v.toFixed(1))}, ${l.toFixed(1)} m; heading ${w.heading.toFixed(2)} camYaw ${S.rig.walkYawNow().toFixed(2)} want ${Math.atan2(-t.x, -t.z).toFixed(2)}; speed ${w.speed.toFixed(2)} ground ${w.onGround}; ahead ${prof.join(' ')}; vel ${[w.v.x, w.v.z].map((v) => v.toFixed(2))}`); return 'stuck'; }
  T.advance(0.1);
  T.check('back: GET IN shows next to the vehicle', shown() && btn().textContent === 'GET IN', btn().textContent);
  // repair: a wheel knocked off and the body scorched, the REPAIR button shows (the walker came back facing the
  // vehicle); a press, a moment's work, and the wheel is back on, its debris gone, nothing left to fix
  const fix = () => document.querySelector('.touch').classList.contains('can-repair');
  T.check('repair: no REPAIR button while there\'s nothing to fix', !fix() && !ac.damaged, `button ${fix() ? 'shown' : 'hidden'}`);
  const wheel = ac.parts.find((p) => p.gear && p.i > 0), body = ac.parts[0], nDeb = F.debris.length;
  ac.damage(body, body.hp * 0.6, ac.x.clone()); ac.breakPart(wheel.i, 'impact');
  T.advance(0.1);
  T.check('repair: a wheel off (its debris on the ground), REPAIR shows facing the vehicle', !wheel.alive && F.debris.length === nDeb + 1 && fix(), `wheel ${wheel.alive ? 'on' : 'off'}, ${F.debris.length - nDeb} new debris, button ${fix() ? 'shown' : 'hidden'}`);
  S.onAction('repair'); T.advance(2);
  T.check('repair: fixed, the wheel back on, its debris gone, the button hidden', !ac.damaged && wheel.alive && !ac.vessel.nOff && F.debris.length === nDeb && !fix(), `damaged ${ac.damaged}, wheel ${wheel.alive ? 'on' : 'off'}, debris ${F.debris.length - nDeb}, button ${fix() ? 'shown' : 'hidden'}`);
  S.onAction('exit'); await T.until(() => !F.onFoot && !F.blink, { what: 'getting in', timeout: 10 });
  T.advance(1 / 30);
  T.check('in: the pilot is back in the seat, the walker gone, the car\'s controls', F.pilot.root.visible && !w.root.visible && S.controls.vehicle === 'car', `pilot ${F.pilot.root.visible}, controls ${S.controls.vehicle}`);
  S.controls.pedal.gas = 1; try { T.advance(2); } finally { S.controls.pedal.gas = 0; }
  T.check('in: it drives off', ac.v.length() > 2, `${ac.v.length().toFixed(1)} m/s after 2 s of gas`);
  T.advance(3); // (rolling to a stop before the next step)
  return `walked ${went.toFixed(1)} m and back; ${S.F.walked?.toFixed(0)} m in all`;
}

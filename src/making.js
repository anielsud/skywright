// Making the place a flight is in, and taking it down again: the JavaScript half of the run of the game (kern/run.h), which says when (runK.js). make(): the place's files fetched, its World built, the vehicle and
// everything that flies with it put in, then run.made(); a load that fails: run.failed(). unmake(): all of it freed, but for a restart, which keeps the World. The C++ that will load a place stands here one day.
// What it shows of itself goes to the page as phases of the loading bar (page/flightPage.js), some of which it waits to see painted.
//   G, the game as main.js has it: LS, settings, renderer, hangar, presets, logbook, sounds, net, rig, cam, post, ctl, diag, audio (whether there's sound: callouts.js), facts (what a record of a flight's start carries)
import * as THREE from 'three';
import { cloneDesign, analyze } from './design.js';
import { Stage } from './place.js';
import { World, LOCATIONS, baseTier, RUNWAYS, RWY } from './world.js';
import { Aircraft, REALISM } from './aircraft.js';
import { Traffic, parkedStatic, parkedStaticGen, sliced } from './traffic.js';
import { Effects, BoatFX, Streaks } from './effects.js';
import { SonicFX } from './sonic.js';
import { PlayK } from './playK.js';
import { RoundK } from './roundK.js';
import { Callouts } from './callouts.js';
import { RingRace, LandingChallenge } from './missions.js';
import { vehicleKind, isLand, startMessage } from './vehicleKind.js';
import { chooseStart, guessStart, startKey, planApproach, planAirStart, findWater } from './startChoice.js';
import { aircraftLights } from './navLights.js';
import { STOCK_FIT } from './launchpad.js';
import { prefetchMeshes } from './layout/runtime.js';
import { CLIFF, loadCliff } from './layout/cliffData.js';
import { prewarmAtlas, wallPx } from './buildings.js';
import { prewarmMarina } from './marina.js';
import { placesReady } from './placeModels.js';
import { picturesReady } from './pictures.js';
import { streamPool } from './pool.js';
import { loadReal, realData } from './realworld.js';
import { photosOf } from './photos.js';
import { farBytes, withFar } from './farCity.js';
import { groundMapLoc, loadGroundMap } from './groundMap.js';
import { loadSquares } from './squares.js';
import { withFits } from './cityFits.js';
import { roadHint } from './landStart.js';
import { trafficModels } from './trafficModels.js';
import { newStart, mark, phases } from './startStats.js';
import { designSummary } from './buildStats.js';
import { GLASS } from './materials.js';
import { CABIN } from './cabinLight.js';
import { clamp } from './noise.js';

const PARKED = [2, 0, 4, 7]; // the airport's parked planes (presets)
const MOON_AGE = { full: 14.77, half: 7.38, crescent: 3.5, new: 0 }; // (days; 'real' keeps today's phase)
// Geometries, materials and textures reachable from a scene (including material uniforms such as custom shader maps).
function collectGpu(root) {
  const geo = new Set(), mat = new Set(), tex = new Set();
  const addTex = (v) => { if (v?.isTexture) tex.add(v); else if (Array.isArray(v)) v.forEach(addTex); };
  root.traverse((o) => {
    if (o.geometry) geo.add(o.geometry);
    for (const g of o.userData?.lods || []) geo.add(g); // (roof furniture's far level: realCity.js furnLod)
    for (const m of [].concat(o.material || [])) {
      if (!m) continue; mat.add(m);
      for (const v of Object.values(m)) addTex(v);
      if (m.uniforms) for (const u of Object.values(m.uniforms)) addTex(u?.value);
      if (m.userData?.U) for (const u of Object.values(m.userData.U)) addTex(u?.value);
    }
  });
  if (root.environment?.isTexture) tex.add(root.environment); if (root.background?.isTexture) tex.add(root.background);
  return { geo, mat, tex };
}

export function making(G, run) {
  const { LS, settings, renderer, hangar, presets, logbook, sounds, net, rig, cam: flightCam, post, ctl, diag, pacer, gsight, isTouch, planeLabel, planeKind } = G, qualityTier = () => run.tier, last = { start: null };
  const worldKey = (cfg) => World.key({ location: cfg.location, quality: qualityTier(), time: cfg.time, weather: cfg.weather, moon: cfg.moon }) + '|cliff' + CLIFF.level; // (the cliff detail is made with the World's layout: another level, another World)
  // Hangar idle time after boot: the first flight's share of the world's session caches (moored boats, parked planes,
  // building atlas), a few ms at a time so the hangar never stalls for long. Later flights reuse them anyway.
  // (#409: it used to wait for an idle slot of 40 ms, which never comes while the hangar asks for a frame every vsync:
  // requestIdleCallback's slots are what's left of a frame, at most ~16 ms. So none of it was ever done there, and a
  // start built the parked planes behind the loading screen, World.early: ~1.5 s of the tablet's settle.)
  const WARM_MS = 6;
  function prewarmWorld() {
    // (only while nothing happens: not while the player is doing something, a window is open or the hangar is still coming back)
    let lastInput = performance.now();
    for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, () => (lastInput = performance.now()), { capture: true, passive: true });
    const quiet = () => run.state === 'hangar' && performance.now() - lastInput > 2000 && document.getElementById('modal-root')?.style.display !== 'block';
    const step = () => {
      if (!quiet()) return setTimeout(step, 1000);
      const t = performance.now(); let more = true; while (more && performance.now() - t < WARM_MS) more = warmStep();
      if (more) setTimeout(step, 50);
    };
    setTimeout(step, 1000);
  }
  // one step of that warming, a few ms at most but for the atlas (true: more to do)
  let warmParked = null, warmJob = null, warmCars = false;
  function warmStep() {
    if (prewarmMarina()) return true;
    if (warmJob) { if (warmJob.next().done) warmJob = null; return true; } // (a parked plane, a piece at a time: parkedStaticGen, kept for the session)
    warmParked ??= PARKED.map((i) => presets[i]);
    const d = warmParked.shift(); if (d) { warmJob = parkedStaticGen(d); return true; }
    if (!warmCars) { warmCars = true; trafficModels(baseTier(qualityTier())); return true; } // (the street cars' models, unpacked once a session: ~0.25 s of a start's load at 4x CPU)
    return false;
  }
  // A restart keeps the World (and its scene) when what it is built from hasn't changed (World.key): endFlight(true)
  // reset()s it and leaves it here, the next buildFlight takes it. Building one costs 1.3-2.5 s. Only for a restart:
  // back in the hangar it is freed, so the hangar and a World are never both held (tablets).
  let kept = null; // { key, world, scene, kids: the scene's own children (the World's), the rest is the flight's }
  function freeKept() {
    if (!kept) return;
    const k = kept; kept = null;
    const res = collectGpu(k.scene); k.world.dispose();
    const keep = collectGpu(hangar.scene);
    for (const kind of ['geo', 'tex']) for (const r of res[kind]) if (!keep[kind].has(r)) r.dispose();
  }

  let startRec = null; // (the start being loaded; then F.startRec)
  // the place asked for (cfg: startFlight's words), and all of it built once its files are in
  function make(cfg) {
    const fail = (e) => { console.error(e); startRec = null; freeKept(); run.failed(e.message); }, rec = (startRec = newStart()); // what this start costs: flight_ready (startStats.js)
    // real-world places load their baked geodata first (cached by the service worker after the first visit)
    const loc = LOCATIONS[cfg.location];
    const keptHere = kept?.key === worldKey(cfg); run.loaded(0);
    run.tell('loading', cfg.location, +keptHere);
    // (where the flight starts, about: the baked layout's chunks there fetched with the place and meshed while the World
    // is built (#294): a car's street start near the place's hint, anything else about the airfield)
    const st0 = hangar.stats || analyze(hangar.design), spotKey = startKey(cfg, st0), spot = LS.get('startSpots', {})[spotKey], road = !spot && st0.car && !st0.heli && cfg.landStart === 'road'; /* (spot: where the last start like this one here really was) */
    // (a runway start: where Aircraft.spawn puts it, buildFlight; the layout's first view is the 900 m round it, #409)
    const rwyAt = spot || guessStart(cfg, st0, { x: (RUNWAYS[cfg.rwy || 0] || RUNWAYS[0]).x, len: RWY.len });
    let layoutAt = rwyAt; const startAt = (meta, osm) => (layoutAt = road ? roadHint(loc, meta, osm.places) : rwyAt);
    if (loc?.real) streamPool(); // (the stream pool's workers (the layout's meshing, the city's and the roads' jobs, pool.js) made now, while the data downloads: their scripts load before the World is built, #371)
    diag.loadBegin(); swStats(true); rec.ld = { dl: G.dl?.() ?? null }; // (the load's requests, long frames and the service worker's counts: flight_ready load_*, #469)
    const photos = photosOf(loc, qualityTier(), G.core?.loop?.gfx, loc?.real && realData(loc)); /* (the aerial photos as the chip holds them; null: the JPEGs) */
    groundMapLoc(loc); const gmap = photos ? null : loadGroundMap(loc); // (the layout's ground map, #521: the streets painted into the imagery; its imagery full size)
    const squares = loadSquares(loc).then(withFits), far = keptHere ? null : farBytes(loc, squares); // (the far city's file with the rest)
    const place = Promise.all([loadReal(loc, qualityTier(), (f) => { rec.ld.files = performance.now(); run.loaded(f); }, road ? startAt : null, photos?.pixels), gmap, placesReady(), picturesReady(hangar.design), squares]).then(([D, m, , , sq]) => { if (D && m && !D.mapBmp) D.mapBmp = m; if (D) D.squares = sq; return photos ? photos.into(D) : D; }).then((D) => withFar(D, loc, far));
    place.then(() => { rec.ld.place = performance.now(); }, () => {});
    // (and the street cars' models, so the World is built with them: trafficModelsNow; never rejects)
    const cars = trafficModels(baseTier(qualityTier())); cars.then(() => { rec.ld.cars = performance.now(); });
    // (and the start's chunks' baked fine points with the mesh code's text: in hand when the World is built, so the worker
    // meshes them while the page builds it, layout/runtime.js prefetchMeshes, #409; a road start's spot is known only from the place's data)
    const pts = loc?.real && !road && !keptHere ? prefetchMeshes(`assets/real/${loc.id}/layout/`, rwyAt) : null;
    const ready = Promise.all([place, cars, pts, loc?.real ? loadCliff(loc.id) : null, prewarmAtlas(wallPx(qualityTier()))]); // (and the place's cliff detail, layout/cliff.js: in hand when the World's layout is made)
    // (the World build and the setup after it hold the page: the bar glides across them on the compositor, painted first;
    // the glide and the bar's label can't change till the block ends)
    ready.then(() => { const t = performance.now(); run.phase('world', 'setup').then(() => {
      mark(rec, 'data', t); // (when the data was in: the frame below is the page getting to show the bar)
      Object.assign(rec.ld, diag.loadEnd()); swStats(false).then((v) => { rec.ld.sw = v; });
      try { build(cfg, layoutAt); } catch (e) { fail(e); }
    }); }, (e) => { const net = navigator.onLine === false || /fetch|network|offline|load failed/i.test(e.message); /* (what browsers say when nothing came; a file that came and isn't right says its own name) */ fail(new Error(`couldn’t load ${loc.name}${net ? ' (it needs the internet the first time)' : ''}: ${e.message}`)); });
  }
  function build(cfg, layoutAt = null) {
    GLASS.onePass = qualityTier() === 'low'; // (vehicle glass in one pass at Low: materials.js GLASS; before the World, whose parked planes and boats warm up with it)
    const key = worldKey(cfg);
    let scene, world, kids, reused = false;
    if (kept?.key === key) { ({ scene, world, kids } = kept); kept = null; reused = true; } // (already reset by endFlight)
    else {
      freeKept();
      scene = new Stage(); // (what the flight draws: place.js)
      world = new World(renderer, scene, { location: cfg.location, quality: qualityTier(), time: cfg.time, weather: cfg.weather, layoutAt, heli: !!(hangar.stats || analyze(hangar.design)).heli }); // (heli: it may start on a rooftop helipad: those buildings built at load, realCity.js buildTall)
      const moonSet = MOON_AGE[cfg.moon]; if (moonSet != null) world.setMoonAge(moonSet); // 'real' keeps today's phase
      { const L = (world.early ??= []); L.push(...PARKED.map((i) => sliced(parkedStaticGen(presets[i]), L)), () => world.addParked(PARKED.map((i) => parkedStatic(presets[i])))); } // (kept per design for the session: traffic.js; a plane a frame behind the loading screen: World.early, #469)
      kids = new Set(scene.children);
    }
    const rec = startRec; startRec = null; mark(rec, 'world');
    if (rec) { rec.world = reused ? 'kept' : 'new'; if (!reused) { rec.towns = world.towns?.ms ?? null; rec.city = world.towns?.city?.msTall ?? null; } }
    const realism = REALISM[cfg.realism];
    const design = cloneDesign(hangar.design);
    const ac = new Aircraft(design, realism);
    scene.add(ac.root);
    void ac.stations; // the cockpit views (stations.js, with a capsule's cabin): made while loading, so their shaders warm up with the rest and the camera button never waits
    ac.built.aboard.crewDetail({ pose: true, own: true }); // our crew: posed only when seen and not every frame, #469; whole in its cockpit views
    const spot = world.sunElev < 0.2 || world.W.dark > 0.6;
    const nav = aircraftLights(ac, { spot }); // running lights (the landing light lights the ground after dark)
    const effects = new Effects({ flash: world.qName !== 'low', world }); // (Low: no glow on the ground from an explosion)
    const sonic = new SonicFX(ac, effects);
    const traffic = new Traffic(scene, world, presets);
    world.highHideExtra = [traffic.group, traffic.vehicles?.group]; // (not drawn from high up: World.highHide)
    const st = analyze(design);
    const env = {
      world, // (what the vehicles' physics stands on, straight: flightK.js; the rest of the game asks through these)
      groundAt: (x, z, y) => world.groundAt(x, z, y), maxGround: (x, z) => world.maxGround(x, z), windAt: (p) => world.windAt(p),
      get night() { return world.night || world.W.dark > 0.6; }, groundHeightAtSpawn: world.loc.rwyH,
      // built structures (the canyon's stunt park, rooftop helipads, a marina's docks and piers): wheel rays and hull points hit their collision meshes (collide.js)
      ...(world.surfs.length ? { surfRay: (o, d, len) => world.surfRay(o, d, len), surfPoint: (p) => world.surfPoint(p) } : {}),
      waveAmp: world.loc.marina?.waves ?? 0.06, // the swell boats ride (kern/flight.h)
    };
    // where it starts (startChoice.js): the start picked in the flight setup, as this vehicle gets it at this place
    const gearOK = ac.parts.some((p) => p.gear && (!p.gear.float || p.gear.skid)); // skids can sit on a runway
    // the launch pad's stand is fitted to a rocket that is about to fly (anything else: to the stock Rocket, so it's never bare)
    const padStand = world.pad?.setStand(...(st.vertical ? [design] : [stockRocket(), STOCK_FIT]));
    const pick = chooseStart(st, cfg, { gearOK, hasEngine: ac.hasEngine, water: () => findWater(world), site: (s) => world.startSite(s), siteBusy: (s) => siteBusy(s.pos.x, s.pos.z, s.y, s.r),
      padOK: () => padStand && !padBusy(world.pad), landStart: (s) => world.landStart(s), waterPark: () => world.waterParks?.start ?? null });
    let start = pick.start, F_approach = null; const { site, park, wpark } = pick;
    const slot = cfg.mpSlot || 0, slotX = slot ? (slot % 2 ? 1 : -1) * Math.ceil(slot / 2) * 70 : 0; // multiplayer: side by side, stepped up
    const vApp = clamp(Number.isFinite(st.stall) ? st.stall * 1.45 : 45, 32, 110);
    const rwy = world.runways[net.active ? net.freeRunway(world) : cfg.rwy || 0] || world.runway; // online: a runway nobody is on
    let parkMsg = null; const place = () => { // (again at the hand-over, on the ground: reseat)
    if (pick.spawn === 'waterpark') ac.spawn(env, wpark.at(slot), wpark.heading); // afloat at the arch, facing the boost strip and the MEGA JUMP
    else if (pick.spawn === 'afloat') ac.spawn(env, pick.at.at(slot), pick.at.heading); // a boat floats at its waterline (Aircraft.spawn), side by side online
    else if (pick.spawn === 'stand') { // standing on it (just touching: no first airborne frame to spin a rotor up), engines off
      ac.spawn(env, site.pos, site.heading); ac.x.y += site.y - env.groundAt(site.pos.x, site.pos.z).h - 0.031; ac.syncVisual();
    } else if (pick.spawn === 'park') { // facing the way to go; online, the others line up behind
      ac.spawn(env, park.at(slot), park.heading); if (park.msg) parkMsg = park.msg;
    } else if (pick.spawn === 'runway') { ac.spawn(env, new THREE.Vector3(rwy.x, 0, rwy.len / 2 - 60), 0, st.vertical ? { pitch: Math.PI / 2 } : {}); }
    else if (pick.spawn === 'pad') padSpawn(ac, world.pad, env);
    else if (pick.spawn === 'water') { const w = pick.at; ac.spawn(env, w.pos || w, w.heading || 0); }
    };
    place();
    // On the baked layout (#294) a start on the ground stands on the surface under it: the layout's once its chunk is in,
    // today's terrain till then (the Stunt Park's pad is level at 564 m in Lauterbrunnen's chunk; today's grid there reads
    // 564.4). The chunk round the start is fetched and meshed while the loading screen is up (layout.begin, below), so the
    // hand-over waits for it and seats the vehicle again on what's there then (reseat): the same spawn as a restart in
    // this World, which finds the chunk in, gets, whenever the chunk happened to arrive.
    // (Only the starts seated on the ground: a helipad's deck (stand) and the launch pad stand on their own surfaces, which
    // no chunk changes. And only if the ground under it did change: else the vehicle stays as the warm-up's steps settled
    // it, its gear compressed as it rests. Seated again, it's a fresh seat: the gear unloaded, as Aircraft.spawn leaves a new one.)
    const sx = ac.x.x, sz = ac.x.z, ground0 = env.groundAt(sx, sz).h, reseat = ['park', 'runway'].includes(pick.spawn) && start !== 'air' && start !== 'approach' && world.layout
      ? () => { if (!park?.look?.() && Math.abs(env.groundAt(sx, sz).h - ground0) <= 0.001) return false; place(); for (const p of ac.parts) if (p.gear) for (const w of p.gear.wheels) { w.comp = 0; w.contact = false; } return true; } : null;
    if (start === 'air') { // on the extended centreline of whichever runway end has room, high enough to clear the hills ahead
      const sp = planAirStart(world, rwy, st.heli ? 120 : 450);
      ac.spawn(env, new THREE.Vector3(rwy.x + slotX, 0, sp.s * (rwy.len / 2 + 1200 + slot * 40)), sp.heading, { air: true, alt: sp.alt + slot * 30, speed: st.heli ? 0 : vApp * 1.1 });
      ctl.setThrottle(st.heli ? 0.5 : ac.hasEngine ? 0.65 : 0); } // helicopters start hovering
    else if (start === 'approach') {
      const ap = (F_approach = { ...planApproach(world, rwy), x: rwy.x }); F_approach.name = ap.s > 0 ? rwy.name : rwy.back || rwy.name; // a glide path that clears the terrain (real places have mountains off the runway ends)
      ac.spawn(env, new THREE.Vector3(rwy.x, 0, ap.s * (rwy.len / 2 - 380 + ap.dist)), ap.heading, { air: true, alt: ap.alt, speed: st.heli ? 20 : vApp, pitch: -0.02 });
      ac.gearDown = true; ac.gearT = 1; ac.flaps = 1; ctl.setThrottle(st.heli ? 0.45 : 0.55);
    } else ctl.setThrottle(0);
    if (start === 'air') { ac.flaps = 0; }
    const touchUI = settings.touch === 'on' || (settings.touch === 'auto' && isTouch);
    const ctlKind = [(st.car || st.boat) && !st.heli ? 'car' : st.rocket ? 'rocket' : 'plane', { bike: !!st.bike }]; ctl.setVehicle(ctlKind[0]); ac.viewQ = flightCam.quaternion; // rockets steer relative to the screen
    let mission = null;
    if (cfg.mode === 'rings') mission = new RingRace(scene, world, ac, cfg.realism);
    else if (cfg.mode === 'landing') mission = new LandingChallenge(world, F_approach?.s ?? 1, F_approach?.x ?? 0, F_approach?.name);
    sonic.onBoom = (pos) => {
      const ck = rig.mode === 'cockpit'; // outside, the boom reaches the camera distance/343 s later, from where the shock formed
      sounds.boom(1.5, pos, ck);
      run.say('mach1', +!ac.boomed);
      ac.boomed = true; rig.shake(1.4); post.shock(0.45);
    };
    sonic.onMilestone = (n) => { run.say('mach', n); sounds.play('ring'); };
    const F = run.F = { ctlKind, worldKey: key, worldKids: kids, kind: vehicleKind(st), stallWarn: vehicleKind(st) === 'plane', scene, world, ac, nav, effects, sonic, traffic, env, cfg, mission, events: [], sounds: [], cfgStart: start };
    F.spawn = { x: ac.x.clone(), q: ac.q.clone() }; // (where it started: tools/test/restart.js compares restarts with fresh starts)
    F.reseat = reseat;
    if (ac.isRocket) F.streaks = new Streaks(effects); // rockets: air rushing past (a climbing rocket sees only sky)
    if (ac.isBoat) F.boatFx = new BoatFX(ac, effects); // spray and wake (before the shaders compile)
    run.quality(); // the tier may have changed since the last flight (post effects, shadow cascades)
    F.callouts = new Callouts(G.audio, ac, F.kind);
    world.destruct.onImpact = (m) => net.building(m); // online: the others see the same building come down
    // engines: already running for air starts; on the ground they start with the first throttle-up (see engineSwitch)
    const play = F.play = new PlayK({ world, ac, effects, traffic, running: start === 'air' || start === 'approach' }); if (start === 'pad') play.clamp(); // (held down on the stand until the engines lift it)
    Object.defineProperty(F, 'debris', { get: () => play.pieces() }); // (what has come off anyone's vehicle and lies about: kern/play.h)
    F.round = new RoundK(F, rig, gsight);
    F.eng = { get on() { return play.on; }, set on(v) { play.on = v; }, get hold() { return play.hold; } }; for (const [k, of] of [['t', 't'], ['timeScale', 'scale'], ['tOff', 'tOff'], ['turn', 'turn']]) Object.defineProperty(F, k, { get: () => play[of], set(v) { play[of] = v; }, enumerable: true, configurable: true }); Object.defineProperty(F, 'thr', { get: () => play.look().out[5], enumerable: true }); // (the flight's clock and engines: kern/play.h)
    ac.engineRunning = F.eng.on; run.made(F, { credit: !!world.loc.credit, park: !!parkMsg }); sounds.begin(run.no, F.eng.on, world, traffic);
    F.net = net; /* (#642 readiness: the players, for New's peers layer, layers/peers.js) */
    net.attach(F);
    rig.fresh(); rig.set('chase'); rig.look.dist = 1;
    F.landLamps = isLand(F.kind) || F.kind === 'boat'; F.hudMetric = settings.units === 'metric'; // (no gear or flaps lamps; the HUD's units are those the flight began with)
    const showTouch = settings.touch === 'on' || (settings.touch === 'auto' && isTouch);
    hangar.activate(false);
    F.track = { location: cfg.location, realism: cfg.realism, mode: cfg.mode, start, time_of_day: cfg.time, weather: cfg.weather, online: !!net.active, plane: planeLabel(design), kind: planeKind(st), engine: ac.hasEngine };
    F.spawnPose = { x: F.ac.x.toArray(), q: F.ac.q.toArray(), v: F.ac.v.toArray() }; // (where it started, before any step: tools/test padcheck/helipadcheck)
    const dsum = designSummary(design, st, G.base()); F.track.design_hash = dsum.design_hash; F.track.base = dsum.base; // flight_end carries these too
    logbook.flight(F, `${cfg.location} · ${planeLabel(design)}`, run.perf.level, net.count);
    run.record('flight_start', { ...F.track, isolated: !!globalThis.crossOriginIsolated, design: dsum, build: G.built(), parts: design.parts.length, part_types: [...new Set(design.parts.map((p) => p.id))], quality: settings.quality, touch: showTouch, control_mode: settings.controlMode });
    // The loading screen stays up while the core draws once everything the flight's layers can draw (frameBody's 'paint')
    F.startRec = rec; mark(rec, 'setup');
    if (world.layout) { const all = LS.get('startSpots', {}); all[startKey(cfg, st)] = [Math.round(ac.x.x), Math.round(ac.x.z)]; LS.set('startSpots', all); } /* (the next start like it: startFlight's guess) */
    world.layout?.begin(ac.x.x, ac.x.z); // (the baked layout round the start: fetched and meshed from now)
    // (the first frame makes the layers and sends them the world, holding the page: the bar glides across it, painted first: one frame later)
    F.warm.rec = rec;
    mark(rec, 'compiled'); run.phase('frame', 'effects').then(() => { if (run.F === F) run.shown(); });
    run.resize();
    // what to do first, for this kind of vehicle and this start (start ids: World.landStart's park / road / evel, the marina, ...)
    const msg = startMessage(F.kind, start, { loc: world.loc.name, rwy: rwy.name, site: site?.name, touch: touchUI,
      stall: `${Math.round(st.stall * (settings.units === 'metric' ? 3.6 : 1.944))} ${settings.units === 'metric' ? 'km/h' : 'kt'}` });
    run.put(0, msg, 3500); run.began({ kind: F.kind, vehicle: ctlKind, running: F.eng.on, credit: world.loc.credit || '', park: parkMsg || '' });
    if (!ac.hasEngine) run.say('glider');
  }

  // the service worker's counts of what it did with the page's requests (sw.js ST): reset, or read; null if none answers in 1 s
  function swStats(reset) {
    const c = navigator.serviceWorker?.controller; if (!c) return Promise.resolve(null);
    return new Promise((res) => { const ch = new MessageChannel(), to = setTimeout(() => res(null), 1000); ch.port1.onmessage = (e) => { clearTimeout(to); res(e.data); }; try { c.postMessage({ sky: 'stats', reset }, [ch.port2]); } catch { clearTimeout(to); res(null); } });
  }
  // what a start's settle (the loading screen's last wait, main.js frameBody) waited for: settle_wait, what it still waited
  // for when it gave up (null: all in); settle_by { reason: ms after the shaders compiled that it was last waited for };
  // settle_layout_pct: the layout's first view's progress then (textures, layout, roads, trees, rocks: World.waitingOn;
  // cars: the street cars' models; under: the layout's chunk under a start on the ground)
  // hidden_frames: each frame behind the loading screen as ms of script / ms since the last one ended / of the script the
  // core's frame / the early jobs / programs still to warm, at most 60 of them, so a slow device says what its settle was (#642)
  function hiddenFrame(w, t0, fstat, queued) {
    const L = (w.rec.hid ||= []), now = performance.now(); if (L.length < 60) L.push([now - t0, w.hidT ? t0 - w.hidT : 0, fstat.rd, w.earlyMs || 0, queued].map((x) => Math.round(x ?? 0)).join('/'));
    w.hidT = now; w.earlyMs = 0;
  }
  function settleInfo(r) {
    const c = r.marks.compiled, by = r.wait && c != null ? Object.fromEntries(Object.entries(r.wait).map(([k, t]) => [k, Math.round(t - c)])) : null;
    return { settle_wait: r.ready_ok ? null : r.waitNow || null, settle_by: by, hidden_frames: r.hid?.join(' ') ?? null, settle_layout_pct: r.lp != null ? Math.round(r.lp * 100) : null };
  }
  // a start's load, for flight_ready (startStats.js load_*): its parts' times from Start, the requests, the worker's counts
  function loadInfo(r) {
    const L = r.ld; if (!L) return {}; const ms = (t) => (t == null ? null : Math.round(t - r.t0));
    let sw = null; if (L.sw?.by) { sw = {}; for (const [g, v] of Object.entries(L.sw.by)) sw[g] = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Math.round(x)])); }
    return { load_files_ms: ms(L.files), load_place_ms: ms(L.place), load_cars_ms: ms(L.cars), load_req: L.load_req || null, load_busy_ms: L.load_busy_ms ?? null, load_block_ms: L.load_block_ms ?? null, load_loaf_n: L.load_loaf_n ?? null,
      load_dl: L.dl, load_sw: sw, load_sw_up_s: L.sw?.up_s ?? null };
  }
  // a flight's loading screen has gone (loaded: with all of it in): flight_ready
    function flightReady(f, frames, loaded) {
    try {
      const r = f.startRec; if (!r) return; mark(r, 'ready'); r.ready_ok = loaded;
      const c = renderer.domElement, ms = (v) => (v == null ? null : Math.round(v));
      last.start = {
        location: f.cfg.location, kind: f.kind, start: f.cfgStart, world: r.world, ...phases(r), towns_ms: ms(r.towns), city_ms: ms(r.city),
        ready_via: loaded ? 'loaded' : 'giveup', frames_hidden: frames,
        quality: settings.quality, quality_tier: qualityTier(), perf_level: run.perf.level, res_scale: +run.perf.scale.toFixed(2),
        ...G.facts(), gpu_timer: !!diag.ext, loaf_api: diag.loaf, canvas_w: c.width, canvas_h: c.height,
        ...loadInfo(r), ...settleInfo(r),
      };
      last.start.renderer = G.name; // (#642: always 'new' now; Classic's old numbers stay apart from it)
      run.record('flight_ready', last.start);
      { const ms = { load: last.start.load_ms, world: last.start.world_ms, setup: last.start.setup_ms, compile: last.start.compile_ms, frame: last.start.first_frame_ms, effects: last.start.effects_ms, settle: last.start.settle_ms };
        if (Object.values(ms).every(Number.isFinite)) { const all = LS.get('startMs', {}); all[`${last.start.location}|${r.world}`] = ms; LS.set('startMs', all); } } // (the next start's loading bar, loadBar.js)
      logbook.perfStart(f, last.start, 'start');
      pacer.flightBegin(); diag.flightBegin(() => ({ t: f.tOff == null ? null : f.t - f.tOff, turn: f.turn, alt: f.ac.x.y - f.world.heightAt(f.ac.x.x, f.ac.x.z), x: f.ac.x.x, z: f.ac.x.z, paused: !!f.paused })); // (the whole flight's hitches, for flight_end: diag.js)
    } catch (err) { console.warn('flight_ready', err); } // (analytics never breaks a flight)
  }

  // the flight is over: all it had goes, but for a restart the World and its scene
  function unmake(restarting) {
    const f = run.F; if (!f) return; run.F = null; GLASS.onePass = false; CABIN.uCabinSunBake.value = 0; CABIN.uCabinNight.value = 0; // (the hangar's lamps cast their own shadows; the decks' night lamps off)
    // Collect every GPU resource the flight scene holds BEFORE the subsystems detach their groups (anything detached first
    // used to be skipped, and materials/textures were never freed: ~64 geometries + ~18 textures leaked per flight, #80).
    const res = collectGpu(f.scene);
    freeKept();
    let keepWorld = restarting;
    if (!keepWorld) f.world.dispose();
    f.round.end(); f.play.end(); f.effects.dispose(); f.sonic.dispose(); f.traffic.dispose(); f.mission?.dispose?.();
    sounds.end();
    // free geometry and textures (the GPU memory), except what the hangar also uses. Materials stay: their compiled shader
    // programs are shared by key and reused by the next flight, so keeping them avoids recompiling ~100 shaders per flight.
    const keep = collectGpu(hangar.scene);
    if (keepWorld) { // a restart: the World stays, put back as built (World.reset); everything else the flight added to its scene goes
      try {
        f.world.reset();
        for (const o of [...f.scene.children]) if (!f.worldKids.has(o)) f.scene.remove(o);
        const w = collectGpu(f.scene); for (const kind of ['geo', 'tex']) for (const r of w[kind]) keep[kind].add(r);
        kept = { key: f.worldKey, world: f.world, scene: f.scene, kids: f.worldKids };
      } catch (e) { console.error('keeping the world', e); keepWorld = false; kept = null; f.world.dispose(); }
    }
    for (const kind of ['geo', 'tex']) for (const r of res[kind]) if (!keep[kind].has(r)) r.dispose();
    f.ac.end(); /* (its numbers in the works) */
  }

  // ---------- launch pad ----------
  // Rockets start standing on the launch pad's stand (launchpad.js), placed the way the hangar shows them on it, then
  // lowered onto the deck by the physics hull (the stand was fitted to the drawn mesh).
  let _stockRocket;
  function stockRocket() { return (_stockRocket ??= presets.find((d) => analyze(d).vertical)); }
  function padSpawn(ac, pad, env) {
    const P = pad.spawnPose();
    ac.spawn(env, P.origin, P.heading, { pitch: Math.PI / 2 }); // (gear state etc.; the pose is set below)
    ac.q.copy(P.q); ac.v.set(0, 0, 0); ac.w.set(0, 0, 0); ac.wW.set(0, 0, 0);
    ac.x.copy(ac.com).applyQuaternion(P.q).add(P.origin);
    ac.rest(env); // resting on it (in contact), not dropped onto it
  }
  // online: someone is already on a start site (or just above it): start from the runway instead
  function siteBusy(x, z, y, r) { return net.active && net.game.near(x, z, r + 10, y, 40, false); }
  // online: someone is already on the pad (or just above it): start from the runway instead
  function padBusy(pad) { return !!(net.active && pad) && net.game.near(pad.x, pad.z, 30, pad.deckY, 40, true); }
  return { make, unmake, flightReady, hiddenFrame, prewarmWorld, last, get kept() { return kept; }, set kept(k) { kept = k; } }; // (kept: set by the tests, to a World they have already)
}

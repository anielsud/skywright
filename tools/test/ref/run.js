// The run of the game as the page had it in JavaScript (src/main.js, before kern/run.h): the flight's start, frame and end, its events and words, on foot, the adaptive quality, the pacing. For runk.js, which flies it beside
// the C++: oldRun(D), D: what main.js had round it (D.view: the window's size; D.now: the flight's own clock's start). Its text is main.js's, but for the loading screen's bar and the audio's one crossing, which are given.
import * as THREE from 'three';
import { predownload } from '../../../src/predownload.js';
import { cloneDesign, analyze } from '../../../src/design.js';
import { Hangar } from '../../../src/hangar.js';
import { prewarmAtlas, wallPx } from '../../../src/buildings.js';
import { Aircraft, REALISM } from '../../../src/aircraft.js';
import { World, LOCATIONS, baseTier, RUNWAYS, RWY } from '../../../src/world.js';
import { placesReady } from '../../../src/placeModels.js';
import { picturesReady } from '../../../src/pictures.js';
import { STOCK_FIT } from '../../../src/launchpad.js';
import { prefetchMeshes } from '../../../src/layout/runtime.js';
import { Traffic, parkedStatic, parkedStaticGen, sliced } from '../../../src/traffic.js';
import { streamPool, POOL } from '../../../src/pool.js';
import { FRAME_MAX } from '../../../src/pacer.js';
import { OldPlay as PlayK, OldBoat as BoatFX, OLD, soundOf, engineKinds } from './stepParts.js';
import { RoundK } from './roundK.js';
import { FB, frameBegin, frameEnd, grant, spent, sub } from '../../../src/frameBudget.js';
import { prewarmMarina } from '../../../src/marina.js';
import { Effects, Streaks } from '../../../src/effects.js';
import { SonicFX } from '../../../src/sonic.js';
import { Audio } from '../../../src/audio.js';
import { Callouts } from '../../../src/callouts.js';
import { vehicleKind, isLand, startMessage } from '../../../src/vehicleKind.js';
import { planApproach, chooseStart, guessStart, startKey, planAirStart, findWater } from '../../../src/startChoice.js';
import { HUD } from '../../../src/hud.js';
import { Walker, exitSpot, reach, WALK } from '../../../src/walker.js';
import { setCrewView } from '../../../src/aboard.js';
import { RingRace, LandingChallenge } from '../../../src/missions.js';
import { clamp } from '../../../src/noise.js';
import { CLIFF, loadCliff } from '../../../src/layout/cliff.js';
import { designSummary } from '../../../src/buildStats.js';
import { loadReal } from '../../../src/realworld.js';
import { groundMapLoc, loadGroundMap } from '../../../src/groundMap.js';
import { loadSquares } from '../../../src/squares.js';
import { withFits } from '../../../src/cityFits.js';
import { roadHint } from '../../../src/landStart.js';
import { trafficModels } from '../../../src/trafficModels.js';
import { newStart, mark, phases, gpuFamily } from '../../../src/startStats.js';
import { aircraftLights } from '../../../src/navLights.js';
import { cabinSun, CABIN } from '../../../src/cabinLight.js';
import { GLASS } from '../../../src/materials.js';
import { Stage } from '../../../src/place.js';
import { FAR_ON } from '../../../src/farCity.js';
import { MOONS } from '../../../src/page/flightSetup.js';
import { nextTier, V as AUTO_V, TIERS } from './autoQuality.js';
import { endings } from './endings.js';
const RENDERER = 'new', $ = (s) => document.querySelector(s);
export function oldRun(D) {
  const { ui, link, LS, settings, flightCfg, analytics, logbook, renderer, hangar, presets, diag, pacer, post, audio, sounds, rig, flightCam, ctl, controls, hud, gsight, gvis, net, yard, isTouch, hperf, perf, gfxCore, upd, planeLabel, planeKind, buildStats, flightUI, readouts, startExpected } = D;
  const MSAA = false, aaMode = () => 'off', gpuGL = () => null, batteryInfo = () => ({}), window = { get innerWidth() { return D.view()[0]; }, get innerHeight() { return D.view()[1]; }, get devicePixelRatio() { return D.dpr; } }, canvas = { style: {} }, tunnel = null, paceMode = D.paceMode, { reloadFresh, restartWanted } = upd;
  const sound = () => { audio.tell(); link.frame(); audio.frame(); }, loading = { add: () => D.loading(true), remove: () => D.loading(false) }, qualityTier = () => (settings.quality === 'auto' ? autoTier : settings.quality);
  let state = 'hangar', F = null, autoTier = D.autoTier, hangarDrew = false, prevState = null;
  const { grabShot, report, togglePause, restartFlight, showEnd } = endings({ settings, analytics, audio, bbox: logbook, hud, controls, rig, flightCam, renderer, net, qualityTier, state: () => state, flight: () => F, startFlight, endFlight, settingsModal: D.settingsModal, helpModal: D.settingsModal });
  OLD(sounds); OLD(ctl); OLD(readouts);
  const RES_FIXED = { '0.5': 0.5, '0.75': 0.75, '1': 1 };
  const fixedRes = () => (settings.resolution === 'full' ? window.devicePixelRatio || 1 : RES_FIXED[settings.resolution] ?? null);
  const pixelRatio = () => { const f = fixedRes(); if (f) return f; const t = qualityTier(), dpr = window.devicePixelRatio || 1; return Math.max(0.5, Math.min(dpr, t === 'low' ? 1 : 1.25) * perf.scale); };
  function startFlight(cfgOverride) {
    const cfg = { ...flightCfg, ...cfgOverride };
    state = 'loading'; gfxCore.loading(true); /* (#642 D1: the loading phase: first draws now are behind the loading screen) */
    loading.add('show');
    const fail = (e) => { console.error(e); startRec = null; freeKept(); loadBar.done(); loading.remove('show'); state = 'hangar'; ui.hint('Something went wrong: ' + e.message); };
    const rec = (startRec = newStart()); // what this start costs: flight_ready (startStats.js)
    // real-world places load their baked geodata first (cached by the service worker after the first visit)
    const loc = LOCATIONS[cfg.location];
    // the bar (loadBar.js, #408): shared out by how long this device's last start here took, phase by phase
    const keptHere = kept?.key === worldKey(cfg); let files = 0;
    loadBar.begin(startExpected(LS.get('startMs', {}), cfg.location, keptHere ? 'kept' : 'new'));
    loadBar.phase('load', `Unfolding the map of ${loc?.name ?? 'the world'}…`, () => files * 0.5); // (the files are in well before they're unpacked: half the phase by count, the rest on time)
    // (where the flight starts, about: the baked layout's chunks there fetched with the place and meshed while the World
    // is built (#294): a car's street start near the place's hint, anything else about the airfield)
    const st0 = hangar.stats || analyze(hangar.design), spotKey = startKey(cfg, st0), spot = LS.get('startSpots', {})[spotKey], road = !spot && st0.car && !st0.heli && cfg.landStart === 'road'; /* (spot: where the last start like this one here really was) */
    // (a runway start: where Aircraft.spawn puts it, buildFlight; the layout's first view is the 900 m round it, #409)
    const rwyAt = spot || guessStart(cfg, st0, { x: (RUNWAYS[cfg.rwy || 0] || RUNWAYS[0]).x, len: RWY.len });
    let layoutAt = rwyAt; const startAt = (meta, osm) => (layoutAt = road ? roadHint(loc, meta, osm.places) : rwyAt);
    if (loc?.real) streamPool(); // (the stream pool's workers (the layout's meshing, the city's and the roads' jobs, pool.js) made now, while the data downloads: their scripts load before the World is built, #371)
    diag.loadBegin(); swStats(true); rec.ld = { dl: dlState }; // (the load's requests, long frames and the service worker's counts: flight_ready load_*, #469)
    groundMapLoc(loc); const gmap = loadGroundMap(loc); // (the layout's ground map, #521: the streets painted into the imagery; its imagery full size)
    const place = Promise.all([loadReal(loc, qualityTier(), (f) => { rec.ld.files = performance.now(); files = f; }, road ? startAt : null), gmap, placesReady(), picturesReady(hangar.design), loadSquares(loc).then(withFits)]).then(([D, m, , , sq]) => { if (D && m && !D.mapBmp) D.mapBmp = m; if (D) D.squares = sq; return D; });
    place.then(() => { rec.ld.place = performance.now(); }, () => {});
    // (and the street cars' models, so the World is built with them: trafficModelsNow; never rejects)
    const cars = trafficModels(baseTier(qualityTier())); cars.then(() => { rec.ld.cars = performance.now(); });
    // (and the start's chunks' baked fine points with the mesh code's text: in hand when the World is built, so the worker
    // meshes them while the page builds it, layout/runtime.js prefetchMeshes, #409; a road start's spot is known only from the place's data)
    const pts = loc?.real && !road && !keptHere ? prefetchMeshes(`assets/real/${loc.id}/layout/`, rwyAt) : null;
    const ready = Promise.all([place, cars, pts, loc?.real ? loadCliff(loc.id) : null, prewarmAtlas(wallPx(qualityTier()))]); // (and the place's cliff detail, layout/cliff.js: in hand when the World's layout is made)
    // (the World build and the setup after it hold the page: the bar glides across them on the compositor, painted first;
    // the glide and the bar's label can't change till the block ends)
    ready.then(() => { const t = performance.now(); loadBar.glide('world', 'setup', BUILDING[cfg.location] ?? 'Building the world…'); loadBar.armed().then(() => {
      mark(rec, 'data', t); // (when the data was in: the frame below is the page getting to show the bar)
      Object.assign(rec.ld, diag.loadEnd()); swStats(false).then((v) => { rec.ld.sw = v; });
      try { buildFlight(cfg, layoutAt); } catch (e) { fail(e); }
    }); }, (e) => { fail(new Error(`couldn’t load ${loc.name} (it needs the internet the first time): ${e.message}`)); });
  }
  const loadBar = D.loadBar;
  const BUILDING = { nyc: 'Building the city…', lauterbrunnen: 'Raising the mountains…', canyon: 'Carving the canyon…', islands: 'Growing the islands…' };
  // what the loading screen's last wait is for (World.waitingOn's reasons, the cars, the ground under the start)
  const SETTLING = { early: 'Parking the planes…', layout: 'Laying out the streets…', under: 'Laying out the streets…', roads: 'Paving the roads…', trees: 'Planting the trees…', rocks: 'Placing the rocks…', textures: 'Rolling out the ground…', cars: 'Parking the cars…', paint: 'Getting the paint ready…', world: 'Finishing the world…' };
  const worldKey = (cfg) => World.key({ location: cfg.location, quality: qualityTier(), time: cfg.time, weather: cfg.weather, moon: cfg.moon }) + '|cliff' + CLIFF.level; // (the cliff detail is made with the World's layout: another level, another World)
  const PARKED = [2, 0, 4, 7]; // the airport's parked planes (presets)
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
    const quiet = () => state === 'hangar' && performance.now() - lastInput > 2000 && document.getElementById('modal-root')?.style.display !== 'block';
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
  /* (readiness 3) the flight's own timers (its hints, the attribution toast, the loading screen's 15 s safety net), cleared
     when it ends: each one's callback shares buildFlight's closure scope, which holds the World, so a pending one kept a
     finished World whole (~1.3 GB at New York) for up to 15 s in the hangar, into the next flight's build (a heap
     snapshot's path: a DOMTimer -> its closure -> that scope .world). What they did after the flight was nothing (each
     checks its flight) or a stale hint over the hangar */
  const flightTimers = [];
  const flightLater = (fn, ms) => { const id = setTimeout(() => { const i = flightTimers.indexOf(id); if (i >= 0) flightTimers.splice(i, 1); fn(); }, ms); flightTimers.push(id); return id; };
  function buildFlight(cfg, layoutAt = null) {
    GLASS.onePass = qualityTier() === 'low'; // (vehicle glass in one pass at Low: materials.js GLASS; before the World, whose parked planes and boats warm up with it)
    const key = worldKey(cfg);
    let scene, world, kids, reused = false;
    if (kept?.key === key) { ({ scene, world, kids } = kept); kept = null; reused = true; } // (already reset by endFlight)
    else {
      freeKept();
      scene = new Stage(); // (what the flight draws: place.js)
      world = new World(renderer, scene, { location: cfg.location, quality: qualityTier(), time: cfg.time, weather: cfg.weather, layoutAt, heli: !!(hangar.stats || analyze(hangar.design)).heli }); // (heli: it may start on a rooftop helipad: those buildings built at load, realCity.js buildTall)
      const moonSet = MOONS.find(([k]) => k === cfg.moon)?.[2]; if (moonSet != null) world.setMoonAge(moonSet); // 'real' keeps today's phase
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
    const traffic = OLD(new Traffic(scene, world, presets));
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
    const place = () => { // (again at the hand-over, on the ground: reseat)
    if (pick.spawn === 'waterpark') ac.spawn(env, wpark.at(slot), wpark.heading); // afloat at the arch, facing the boost strip and the MEGA JUMP
    else if (pick.spawn === 'afloat') ac.spawn(env, pick.at.at(slot), pick.at.heading); // a boat floats at its waterline (Aircraft.spawn), side by side online
    else if (pick.spawn === 'stand') { // standing on it (just touching: no first airborne frame to spin a rotor up), engines off
      ac.spawn(env, site.pos, site.heading); ac.x.y += site.y - env.groundAt(site.pos.x, site.pos.z).h - 0.031; ac.syncVisual();
    } else if (pick.spawn === 'park') { // facing the way to go; online, the others line up behind
      ac.spawn(env, park.at(slot), park.heading); if (park.msg) flightLater(() => F?.ac === ac && hud.center(park.msg, 3500), 3800);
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
    const ctlKind = [(st.car || st.boat) && !st.heli ? 'car' : st.rocket ? 'rocket' : 'plane', { bike: !!st.bike }]; controls.setVehicle(...ctlKind); ctl.setVehicle(ctlKind[0]); ac.viewQ = flightCam.quaternion; // rockets steer relative to the screen
    if (st.bike) flightLater(() => ui.hint(touchUI ? 'Bike: GAS to go, BRAKE to stop, stick to lean into turns. Full GAS for a wheelie! Hold SKID and steer to slide the back wheel.' : 'Bike: W go · S brake · A D lean and turn · full W for a wheelie, hard S for a stoppie · Space + steer to skid', 6000), 1500);
    else if (st.boat) flightLater(() => ui.hint(touchUI ? 'Boat: GAS to go, BRAKE to slow down (keep holding it to reverse), stick to steer.' : 'Boat: W go · S slow down, hold to reverse · A D steer', 6000), 1500);
    else if (st.car && !st.heli) flightLater(() => ui.hint((touchUI ? 'Car: GAS to go, BRAKE to stop (keep holding it to reverse), stick to steer' : 'Car: W go · S brake, hold to reverse · A D steer · Space handbrake') + (cfg.realism === 'pilot' ? (touchUI ? ' · HANDBRAKE + steer to drift!' : ' · Space + steer to drift!') : ''), 6000), 1500);
    else if (st.rocket) flightLater(() => ui.hint(touchUI ? 'Rocket: full throttle to launch · the stick points the nose left/right/up/down on screen · the slider rolls' : 'Rocket: full throttle to launch · arrows / WASD point the nose left/right/up/down on screen · Q E roll', 6000), 1500);
    if (st.heli) flightLater(() => ui.hint(cfg.realism === 'sim' ? 'Helicopter: throttle is the collective. Good luck!' : 'Helicopter: throttle to the middle to hover, more to climb'), 1500);
    let mission = null;
    if (cfg.mode === 'rings') mission = new RingRace(scene, world, ac, cfg.realism);
    else if (cfg.mode === 'landing') mission = new LandingChallenge(world, F_approach?.s ?? 1, F_approach?.x ?? 0, F_approach?.name);
    sonic.onBoom = (pos) => {
      const ck = rig.mode === 'cockpit'; // outside, the boom reaches the camera distance/343 s later, from where the shock formed
      sounds.boom(1.5, pos, ck);
      hud.center('MACH 1!', 2200); if (!ac.boomed) hud.toast('You broke the sound barrier!', 'good');
      ac.boomed = true; rig.shake(1.4); post.shock(0.45);
    };
    sonic.onMilestone = (n) => { hud.center(`MACH ${n}!`, 1800); sounds.play('ring'); };
    F = { ctlKind, worldKey: key, worldKids: kids, kind: vehicleKind(st), stallWarn: vehicleKind(st) === 'plane', scene, world, ac, nav, effects, sonic, traffic, env, cfg, mission, paused: false, shownEnd: false, events: [], sounds: [], cfgStart: start };
    F.spawn = { x: ac.x.clone(), q: ac.q.clone() }; // (where it started: tools/test/restart.js compares restarts with fresh starts)
    F.reseat = reseat;
    if (ac.isRocket) F.streaks = new Streaks(effects); // rockets: air rushing past (a climbing rocket sees only sky)
    if (ac.isBoat) F.boatFx = new BoatFX(ac, effects); // spray and wake (before the shaders compile)
    applyQuality(); // the tier may have changed since the last flight (post effects, shadow cascades)
    F.callouts = new Callouts(ac, F.kind);
    world.destruct.onImpact = (m) => net.building(m); // online: the others see the same building come down
    // engines: already running for air starts; on the ground they start with the first throttle-up (see engineSwitch)
    const play = F.play = new PlayK({ world, ac, effects, traffic, running: start === 'air' || start === 'approach' }); if (start === 'pad') play.clamp(); // (held down on the stand until the engines lift it)
    Object.defineProperty(F, 'debris', { get: () => play.pieces() }); // (what has come off anyone's vehicle and lies about: kern/play.h)
    F.round = new RoundK(F, rig, gsight);
    F.eng = { get on() { return play.on; }, set on(v) { play.on = v; }, get hold() { return play.hold; } }; for (const [k, of] of [['t', 't'], ['timeScale', 'scale'], ['tOff', 'tOff'], ['turn', 'turn']]) Object.defineProperty(F, k, { get: () => play[of], set(v) { play[of] = v; }, enumerable: true, configurable: true }); Object.defineProperty(F, 'thr', { get: () => play.look().out[5], enumerable: true }); // (the flight's clock and engines: kern/play.h)
    ac.engineRunning = F.eng.on; sounds.begin(audio.newFlight(F.eng.on), F.eng.on, world, traffic);
    F.net = net; /* (#642 readiness: the players, for New's peers layer, layers/peers.js) */
    net.attach(F);
    rig.fresh(); rig.set('chase'); rig.look.dist = 1;
    F.landLamps = isLand(F.kind) || F.kind === 'boat'; F.hudMetric = settings.units === 'metric'; hud.show(true); // (no gear or flaps lamps; the HUD's units are those the flight began with)
    flightUI.style.display = ''; $('#hangar-ui').style.display = 'none';
    const showTouch = settings.touch === 'on' || (settings.touch === 'auto' && isTouch);
    controls.showTouch(showTouch); controls.enabled = true;
    document.body.classList.toggle('touch-on', showTouch);
    hud.setTouch(showTouch);
    hangar.activate(false);
    audio.music(false);
    state = 'flight';
    F.track = { location: cfg.location, realism: cfg.realism, mode: cfg.mode, start, time_of_day: cfg.time, weather: cfg.weather, online: !!net.active, plane: planeLabel(design), kind: planeKind(st), engine: ac.hasEngine };
    F.t0 = performance.now();
    F.spawnPose = { x: F.ac.x.toArray(), q: F.ac.q.toArray(), v: F.ac.v.toArray() }; // (where it started, before any step: tools/test padcheck/helipadcheck)
    const dsum = designSummary(design, st, buildStats.base); F.track.design_hash = dsum.design_hash; F.track.base = dsum.base; // flight_end carries these too
    logbook.flight(F, `${cfg.location} · ${planeLabel(design)}`, perf.level, net.count);
    analytics.capture('flight_start', { ...F.track, isolated: !!globalThis.crossOriginIsolated, design: dsum, build: buildStats.take(), parts: design.parts.length, part_types: [...new Set(design.parts.map((p) => p.id))], quality: settings.quality, touch: showTouch, control_mode: settings.controlMode });
    // The loading screen stays up while the core draws once everything the flight's layers can draw (frameBody's 'paint')
    F.startRec = rec; mark(rec, 'setup');
    if (world.layout) { const all = LS.get('startSpots', {}); all[startKey(cfg, st)] = [Math.round(ac.x.x), Math.round(ac.x.z)]; LS.set('startSpots', all); } /* (the next start like it: startFlight's guess) */
    world.layout?.begin(ac.x.x, ac.x.z); // (the baked layout round the start: fetched and meshed from now)
    // (the first frame makes the layers and sends them the world, holding the page: the bar glides across it, painted first: one frame later)
    const warm = (F.warm = { t: performance.now(), n: 0, pending: true, rec });
    mark(rec, 'compiled'); loadBar.glide('frame', 'effects', 'Drawing the first picture…'); loadBar.armed().then(() => { warm.pending = false; warm.t = performance.now(); });
    onResize();
    // what to do first, for this kind of vehicle and this start (start ids: World.landStart's park / road / evel, the marina, ...)
    const msg = startMessage(F.kind, start, { loc: world.loc.name, rwy: rwy.name, site: site?.name, touch: touchUI,
      stall: `${Math.round(st.stall * (settings.units === 'metric' ? 3.6 : 1.944))} ${settings.units === 'metric' ? 'km/h' : 'kt'}` });
    hud.center(msg, 3500);
    if (world.loc.credit) flightLater(() => { if (F?.world === world) hud.toast(world.loc.credit); }, 4000); // real places: data attribution
    if (!ac.hasEngine) hud.toast('Glider: look for rising air under clouds and over sunny ridges.');
  }

  // What a flight start cost on this device (src/startStats.js has the fields): flight_ready when the loading screen goes
  // away, then flight_perf with the first 10 s's frame times. startRec: the start being loaded (startFlight -> buildFlight,
  // then F.startRec); lastStart: the last flight_ready's record (window.__sky.lastStart: tests log it).
  let startRec = null, lastStart = null, gpuFam = null, lastPerf = null; // (lastPerf: the last flight_perf's numbers, __sky.lastPerf)
  // the launch's download (predownload.js), as a flight start found it: 'current' (nothing to fetch), 'downloaded', 'failed:N'
  // (files it couldn't get: fetched as the game wants them), 'none' (no manifest: a local server), 'error', null (still running)
  let dlState = null;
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
  function hiddenFrame(w, t0) {
    const L = (w.rec.hid ||= []), now = performance.now(); if (L.length < 60) L.push([now - t0, w.hidT ? t0 - w.hidT : 0, fstat.rd, w.earlyMs || 0, gfxCore.warmQueued].map((x) => Math.round(x ?? 0)).join('/'));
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
  function flightReady(f, frames, loaded) {
    try {
      const r = f.startRec; if (!r) return; mark(r, 'ready'); r.ready_ok = loaded;
      const c = renderer.domElement, ms = (v) => (v == null ? null : Math.round(v));
      lastStart = {
        location: f.cfg.location, kind: f.kind, start: f.cfgStart, world: r.world, ...phases(r), towns_ms: ms(r.towns), city_ms: ms(r.city),
        ready_via: loaded ? 'loaded' : 'giveup', frames_hidden: frames,
        quality: settings.quality, quality_tier: qualityTier(), perf_level: perf.level, res_scale: +perf.scale.toFixed(2),
        touch: isTouch, dpr: +devicePixelRatio.toFixed(2), msaa: MSAA, aa: aaMode(), far_city: FAR_ON.on, rock_relief: String(settings.rockRelief), cliff_detail: String(settings.cliffDetail), threads: POOL, threads_setting: String(settings.threads), res_setting: String(settings.resolution), cpu_cores: navigator.hardwareConcurrency || null, gpu_timer: !!diag.ext, loaf_api: diag.loaf, ...batteryInfo(), canvas_w: c.width, canvas_h: c.height, gpu: (gpuFam ??= gpuFamily(gpuGL())),
        ...loadInfo(r), ...settleInfo(r),
      };
      lastStart.renderer = RENDERER; // (#642: always 'new' now; Classic's old numbers stay apart from it)
      analytics.capture('flight_ready', lastStart);
      { const ms = { load: lastStart.load_ms, world: lastStart.world_ms, setup: lastStart.setup_ms, compile: lastStart.compile_ms, frame: lastStart.first_frame_ms, effects: lastStart.effects_ms, settle: lastStart.settle_ms };
        if (Object.values(ms).every(Number.isFinite)) { const all = LS.get('startMs', {}); all[`${lastStart.location}|${r.world}`] = ms; LS.set('startMs', all); } } // (the next start's loading bar, loadBar.js)
      logbook.perfStart(f, lastStart, 'start');
      pacer.flightBegin(); diag.flightBegin(() => ({ t: f.tOff == null ? null : f.t - f.tOff, turn: f.turn, alt: f.ac.x.y - f.world.heightAt(f.ac.x.x, f.ac.x.z), x: f.ac.x.x, z: f.ac.x.z, paused: !!f.paused })); // (the whole flight's hitches, for flight_end: diag.js)
    } catch (err) { console.warn('flight_ready', err); } // (analytics never breaks a flight)
  }
  const fstat = { js: 0, rd: 0, st: 0, share: 0, calls: 0, tris: 0 }; // (the last drawn frame's: frame() fills it)
  // flight_perf's numbers, as they were sent: the next start's record keeps the start's (and the tests read them)
  function perfKept({ renderer: _, location, kind, world, quality_tier, gpu, cliff_detail, ...stats }) { if (stats.window === 'start' && lastStart) lastStart.perf = stats; lastPerf = stats; }
  // A part came off (kern/logbook.h says it: why, where, and the vehicle's state at that moment)
  function trackPartLost(f, e) {
    try { logbook.partLost(f, e); } catch (err) { console.warn('part_lost', err); } // (analytics never breaks a flight)
  }
  // stunt-site analytics (stuntPark.js loopTrack: loop_attempt), counted for flight_end
  function trackStunt(f, t) {
    try { stuntEvent(f, t); } catch (err) { console.warn('stunt analytics', err); }
  }
  function stuntEvent(f, t) {
    if (t.event === 'loop_attempt' && !logbook.loop(t.props.outcome === 'made')) return;
    analytics.capture(t.event, { ...f.track, ...t.props, fps: Math.round(perf.fps) });
  }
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
  function endFlight(restarting = false) {
    if (!F) return;
    for (const id of flightTimers) clearTimeout(id); flightTimers.length = 0; /* (readiness 3: flightLater) */
    logbook.flightEnd(F, restarting ? 'restart' : 'hangar'); if (!restarting) autoNext(); // (Auto: the next flight's quality)
    net.detach(); if (!restarting) net.leave();
    if (upd.updatePending) { if (upd.isoOnly) location.reload(); else reloadFresh(); return; } // (isoOnly: for cross-origin isolation, the caches kept: isoCheck)
    if (upd.settingsRestart && restartWanted()) { location.reload(); return; } // (Settings > Smooth edges / Background threads: fixed for the session)
    gsight.clear(); gvis.draw(null); readouts?.leave();
    loading.remove('show'); /* (put right since: left while it loaded, its loading screen stayed over the hangar) */ document.body.classList.remove('onfoot'); controls.setExit(null); controls.setRepair(false); $('#blink')?.classList.remove('on');
    const f = F; F = null; GLASS.onePass = false; CABIN.uCabinSunBake.value = 0; CABIN.uCabinNight.value = 0; // (the hangar's lamps cast their own shadows; the decks' night lamps off)
    // Collect every GPU resource the flight scene holds BEFORE the subsystems detach their groups (anything detached first
    // used to be skipped, and materials/textures were never freed: ~64 geometries + ~18 textures leaked per flight, #80).
    const res = collectGpu(f.scene);
    freeKept();
    let keepWorld = restarting;
    if (!keepWorld) f.world.dispose();
    f.round.end(); f.play.end(); f.effects.dispose(); f.sonic.dispose(); f.traffic.dispose(); f.mission?.dispose?.();
    sounds.end(); audio.endFlight();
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
    flightUI.style.display = 'none'; $('#hangar-ui').style.display = '';
    controls.enabled = false; controls.showTouch(false);
    state = 'hangar'; hangar.activate(true); audio.music(true); audio.setSpace('hangar');
    onResize();
  }
  function onAction(a) {
    logbook.log('action', a);
    if (!F) return;
    const ac = F.ac;
    audio.init();
    if (F.onFoot && ['gear', 'flaps', 'smoke', 'camera'].includes(a)) return; // (on foot: the vehicle's switches are out of reach)
    switch (a) {
      case 'exit': if (F.onFoot) getIn(F); else getOut(F); break;
      case 'jump': if (F.onFoot) F.jump = true; break;
      case 'repair': if (F.onFoot) startRepair(F); break;
      case 'gear': ac.toggleGear(); break;
      case 'flaps': ac.cycleFlaps(); sounds.play('flaps'); break;
      case 'camera': { const t = rig.next(ac); if (rig.mode === 'cockpit') hud.station(rig.stationName(ac)); else { hud.station(''); hud.toast(t); } break; } // cockpit: one view per seat, named
      case 'smoke': if (ac.hasSmoke) { ac.smokeOn = !ac.smokeOn; hud.toast(ac.smokeOn ? 'Smoke on!' : 'Smoke off'); } else hud.toast('Add a Smoke Generator in the hangar for airshow smoke'); break;
      case 'pause': togglePause(); break;
      case 'report': if (!F.reporting) { F.reporting = true; F.wasPaused = F.paused; F.paused = true; audio.silence(); F.wantShot = true; } break; // (the picture is taken right after the next frame is drawn: report())
      case 'hud': hud.show(!hud.visible); controls.showTouch(hud.visible && document.body.classList.contains('touch-on')); break;
      case 'debug': F.debug = !F.debug; break;
    }
  }

  // ---------- flight event handling ----------
  // what the frame's step says happened (playK.js), once the vehicle has had its own (Aircraft.happened): what's heard, written and noted of it. Its smoke and sparks are made already (kern/play.h)
  function played(f, L) {
    const { ac } = f;
    for (const { kind, part, a } of L) switch (kind) {
      case 'sound': { const [name, p, at] = soundOf(a); sounds.play(name, p, at); break; }
      case 'engineoff': sounds.stop(engineKinds(ac)); break;
      case 'engineon': sounds.start(engineKinds(ac)); break;
      case 'struck': logbook.log('hit', `${a[0] ? 'building' : 'tree'} at ${a[1].toFixed(1)} m/s`); break;
      case 'bird': hud.toast(a[0] ? `Bird strike! ${ac.parts[part].name} damaged` : 'Bird strike!', 'bad'); break;
      case 'bump': logbook.log('hit', `traffic car at ${a[0].toFixed(1)} m/s`); break;
      case 'pens': logbook.pens(f.world.stunts?.where?.(ac)?.feature || 'other'); break; // (which feature it was pushed out of, for flight_end)
      case 'height': passed(f, a[0]); break;
      case 'fixed': repaired(f, a[0]); break;
      case 'knocked': logbook.log('foot', 'knocked over by a car'); break;
      case 'reentry': hud.toast('Re-entry! The air is squeezed so hard it glows', 'bad'); break;
    }
    for (const m of (f.world.stunts || f.world.waterParks)?.K.said(L, ac) || []) { if (m.track) trackStunt(f, m.track); if (m.center) hud.center(m.center, 1200); if (m.toast) hud.toast(m.toast, m.good ? 'good' : ''); } // (boost pads, big air, loops, the water park's ramps)
  }
  function handleEvents(f) {
    for (const e of f.ac.events) switch (e.type) {
      case 'msg': hud.toast(e.text, e.bad ? 'bad' : ''); if (e.bad) sounds.play('warn'); break;
      case 'strain': sounds.strain(f.ac.x, rig.mode === 'cockpit'); break;
      case 'landing': {
        const vs = e.vs; const ok = vs < 1.0 ? 'Butter! ' : vs < 2 ? 'Nice landing! ' : vs < 3.2 ? 'Firm landing. ' : 'Ouch! ';
        hud.toast(`${ok}${vs.toFixed(1)} m/s`, vs < 2 ? 'good' : ''); break;
      }
      case 'gear': sounds.play('gear'); hud.toast(e.down ? 'Gear down' : 'Gear up'); break;
      case 'rocket': sounds.play('rocket'); break;
      case 'debris': trackPartLost(f, e); break;
      case 'wreck': hud.center('CRASH!', 2500); break;
    }
  }

  // ---------- on foot (#620): getting out of the vehicle, walking about, getting back in (walker.js) ----------
  // stopped (on the ground, or a boat), in one piece enough to have a seat
  function canGetOut(ac) { return !ac.dead && ac.v.length() < 1.5 && (ac.onGround || ac.isBoat); }
  let footHinted = false, repairHinted = false;
  const touchOn = () => document.body.classList.contains('touch-on');
  // A quick fade to black and back: what happens under it (building the walker's figure, the first time) doesn't show
  function blink(f, fn) {
    let el = $('#blink'); if (!el) { el = document.createElement('div'); el.id = 'blink'; document.body.appendChild(el); }
    f.blink = true; el.classList.add('on');
    setTimeout(() => { try { if (F === f) fn(); } finally { f.blink = false; requestAnimationFrame(() => el.classList.remove('on')); } }, 200);
  }
  function getOut(f) {
    const ac = f.ac; if (f.onFoot || f.blink) return;
    if (ac.dead) return;
    if (!canGetOut(ac)) { hud.toast(ac.onGround ? 'Stop first to get out' : 'Land first to get out!'); return; }
    const spot = exitSpot(ac, f.env, f.world); if (!spot) { hud.toast(ac.isBoat ? 'Nowhere to step out here: get next to dry land!' : 'No room to get out here', 'bad'); return; }
    blink(f, () => {
      const pilot = ac.built?.crew[0] || null, R = pilot?.who; // (the walker is the first aboard: the pilot or driver)
      if (!f.walker) { f.walker = new Walker({ outfit: R?.kind || 'light', colors: R ? R.outfit : null, seed: R?.seed || 0 }); f.scene.add(f.walker.root); }
      const w = f.walker; w.vehicle = ac; w.place(f.env, spot.x, spot.z, spot.heading, spot.y + 1); w.root.visible = true;
      f.pilot = pilot; if (pilot) ac.built.aboard.hide(pilot, true);
      f.onFoot = true; f.camWas = rig.mode === 'cockpit' ? 'chase' : rig.mode; rig.onFoot();
      controls.setVehicle('walk'); ctl.setVehicle('walk'); document.body.classList.add('onfoot'); hud.station(''); footHinted = true;
      ui.hint(touchOn() ? 'On foot! Stick to walk, push it all the way to run, JUMP to jump. GET IN next to your vehicle.' : 'On foot! W A S D to walk, Shift to run, Space to jump, X next to your vehicle to get back in.', 6000);
      logbook.log('foot', 'out'); logbook.onFoot('out', f.kind);
    });
  }
  function getIn(f) {
    const ac = f.ac, w = f.walker; if (!f.onFoot || f.blink || !w || w.down || w.fixing > 0 || ac.dead) return;
    if (reach(ac, w.x) > WALK.reach) { hud.toast('Walk up to it to get in'); return; }
    blink(f, () => {
      f.onFoot = false; w.root.visible = false; if (f.pilot) ac.built.aboard.hide(f.pilot, false);
      controls.setVehicle(...f.ctlKind); ctl.setVehicle(f.ctlKind[0]); document.body.classList.remove('onfoot');
      rig.set(f.camWas || 'chase', ac); rig.fresh();
      logbook.log('foot', 'in'); logbook.onFoot('in', f.kind, w.walked);
    });
  }
  // Repair (on foot): walk up to the vehicle while it's damaged and face it; REPAIR (R) and a moment's work with sparks
  // and a ratchet puts it right (kern/play.h repair: the broken-off parts back on, dents and scorch gone)
  const canRepair = (f) => f.onFoot && !f.blink && !f.walker.down && !(f.walker.fixing > 0) && f.round.mends; // (kern/afoot.h offers, as the last frame left it)
  function startRepair(f) {
    if (!canRepair(f)) { if (f.onFoot && f.ac.damaged) hud.toast('Walk up to it and face it to repair'); else if (f.onFoot) hud.toast('Nothing to fix!'); return; }
    f.walker.fix(); sounds.play('rotate'); logbook.log('foot', 'repair');
  }
  function repaired(f, back) { // (back: how many parts came back on)
    sounds.play('place'); if (/REPAIR|press R/.test($('#hint')?.textContent || '')) $('#hint').classList.remove('show'); /* (the repair hint, done with) */ hud.toast(back ? `All fixed! ${back} part${back > 1 ? 's' : ''} back on` : 'All fixed!', 'good');
    logbook.onFoot('repair', f.kind, -1, back);
  }
  let heard = false; // (the flight's step has been over the border this frame)
  function stepFlight(dtReal) {
    const f = F; if (!f || f.paused) { ctl.idle(dtReal); return; }
    const { ac, world, effects, traffic } = f;
    f.dtReal = dtReal;
    // all of it that's worked out (kern/round.h): your vehicle and what it runs into, all else that moves, then the camera and what goes by it: what the g does to the eyes, the air rushing past, the weather there, your lamps, what there is to hear, whether the flight is over
    // (dtReal: at most FRAME_MAX, frame(); steer: something else flies it, and nothing breaks: the diagnostics' route, gfxCompare.js, and the tests': the two halves of it, with that in between; rate: the cockpit's screens are drawn less often when frames are tight)
    const c = ctl.step(dtReal); for (const a of ctl.acts) onAction(a); // (the pad's presses; the keys' come with the link's frame)
    const o = { foot: f.onFoot, high: world.towns.tall || world.destruct.tops, arm: world.pad?.armClear, warns: f.stallWarn, led: !!f.steer, sound: sounds.on() }, deck = f.cfgStart === 'pad' ? world.pad.deckY : NaN;
    const s = { foot: f.onFoot, over: f.shownEnd, rush: !f.onFoot && (rig.mode === 'chase' || rig.mode === 'cockpit'), shows: { rate: qualityTier() === 'low' || perf.level >= 2 ? 0.5 : perf.level >= 1 ? 0.75 : 1, metric: settings.units === 'metric', players: net.players } };
    let [L, M, H] = f.steer ? f.round.fly(dtReal, c, o, flightCam.position, deck) : f.round.frame(dtReal, c, o, flightCam.position, deck, s); f.steer?.();
    ac.happened(L); const [dt] = f.play.look().out; if (f.steer) { ac.seen(dt); f.play.lie(); } ac.after(); // (dt: the game's time, slowed by slow motion)
    played(f, [...L, ...M]); { const [,,,,,, shake, shock] = f.play.look().out; if (f.steer && shake > 0) rig.shake(shake); if (shock > 0) post.shock(shock); } // (M: from meeting the traffic, and on foot)
    logbook.step(f, ac, dtReal);
    handleEvents(f);
    net.update(dtReal, f, flightCam);
    ac.events.length = 0;
    for (const e of f.events.splice(0)) {
      if (e.type === 'thunder') sounds.play('thunder', e.power, null, e.delay);
      // buildings (destruction.js): crumble / splinter / glass on each blow, the collapse and the rubble settling (Audio.buildingHit / collapse)
      const near = e.type === 'building_hit' || e.type === 'collapse' ? Math.max(0, 1 - e.pos.distanceTo(flightCam.position) / 900) : 0; // (shake the camera only close by)
      if (e.type === 'building_hit' && f.t - (f.bldT ?? -1) > 0.2) { f.bldT = f.t; sounds.hit(e); rig.shake((0.4 + e.power) * near); }
      if (e.type === 'collapse') sounds.collapse(e);
      if (e.type === 'collapse' && e.phase === 'start') { rig.shake(Math.min(2, 0.5 + e.size / 50) * near); if (e.size > 20 && near > 0.2) f.play.slow(1.6, 6); }
    }
    if (ac.smokeOn && !ac.dead && f.boatFx) for (const p of ac.parts) if (p.alive && p.smoke && p.d.cannon) f.boatFx.cannon(p); // (a fireboat's monitors squirt water)
    { const t = performance.now(), u = FB.used; traffic.stream(dt, effects, flightCam.position); const d = performance.now() - t; subOut += d; sub('f.traffic', d - (FB.used - u)); } // (a long frame's phases, diag.js: own time, the streamers inside (flora, the towns) not counted)
    if (world.destruct.info().buildings) f.events.push(...world.destruct.heard(true).map((e) => ({ ...e, pos: new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z) }))); // falling buildings, debris, dust, fires: what is to be heard of them
    if (f.steer) H = f.round.see(dtReal, dt, { ...s, rush: s.rush && ac.rocketK > 0.5 });
    if (f.mission) { const M = []; f.mission.told(M, ac); for (const e of M) missionSaid(f, e); } // (the race or the landing, stepped in see())
    if (f.onFoot) ac.setCockpitView(null);
    else {
      ac.setCockpitView(rig.mode === 'cockpit' ? rig.curStation(ac) : null); // (a capsule seat switches its cabin on: stations.js)
    }
    controls.setExit(f.blink ? null : f.onFoot ? (f.round.near ? 'in' : null) : f.round.spot ? 'out' : null);
    if (!f.onFoot && f.round.spot && !footHinted && f.t > 12) { footHinted = true; ui.hint(touchOn() ? 'Tap GET OUT to climb out and walk around!' : 'Press X to climb out and walk around!', 4500); } // (once a session: the first stop with somewhere to step)
    { const can = canRepair(f); controls.setRepair(can); // (REPAIR: on foot, facing the damaged vehicle; the first time, a hint)
      if (can && !repairHinted) { repairHinted = true; ui.hint(touchOn() ? 'Your vehicle is damaged: tap REPAIR to fix it!' : 'Your vehicle is damaged: press R to fix it!', 4500); } }
    { const t = performance.now(), u = FB.used; world.update(dtReal, flightCam, rig.vel, f.events); const d = performance.now() - t; subOut += d; sub('f.world', d - (FB.used - u)); }
    cabinSun(world.lightDir, world.q.shadows && perf.level < 3, world.deckNight ?? 0); // cockpits: the sun or moon through the glass (cabinLight.js: baked when there are no shadow maps)
    // what there is to hear, and whether the flight is over (kern/play.h listen)
    const cockpit = rig.mode === 'cockpit' && !ac.dead && !f.onFoot; played(f, H);
    const S = f.play.sounds, over = f.play.ended; if (over) showEnd(over === 'pieces' ? 'Kaboom! It’s in pieces.' : over === 'crashed' ? 'Crashed!' : over === 'landing' ? 'Crash landing!' : 'Splashdown! Glub glub.');
    sounds.frame(f.play, flightCam, { cockpit, dt: dtReal, airspeed: ac.dead ? 0 : (ac.airspeed || 0), stall: ac.stalled && !ac.dead && f.stallWarn, rain: world.rain.visible ? world.W.rain : 0, loc: world.loc.id, night: world.night, day: !world.night && world.W.rain === 0,
      g: ac.dead ? 0 : ac.g, at: ac.x, fwd: ac.forward, gone: ac.dead || ac.wrecked, mission: f.mission && !f.mission.done, players: net.players?.values() });
    sound(); heard = true; // (the game's numbers and one-shots over the border, into the audio's nodes)
    flightCam.userData.ladder = rig.mode === 'chase' || rig.mode === 'cockpit';
    readouts.frame(f, { camera: flightCam, metric: f.hudMetric, tagsMetric: settings.units === 'metric', land: f.landLamps, others: net.markers(), players: net.players, look: gsight.look() }); const P = link.frame(); hud.draw(); gvis.draw(P.readouts.look);
    if (f.debug) $('#debug').textContent = `α ${(ac.alpha * 57.3).toFixed(1)}° g ${ac.g.toFixed(2)} V ${ac.airspeed?.toFixed(1)} m=${Math.round(ac.mass)} com=${ac.com.toArray().map((v) => v.toFixed(2))} w=${ac.w.toArray().map((v) => v.toFixed(2))}`;
    $('#debug').style.display = f.debug ? '' : 'none';
  }

  // what the race or the landing challenge told of a frame (missions.js told)
  function missionSaid(f, e) {
    if (e.type === 'count') { sounds.mission(e.n ? 'count' : 'go', e.n); hud.center(e.n ? `${e.n}` : 'GO!', 800); }
    if (e.type === 'ring') { sounds.mission('checkpoint', e.n, e.total); hud.center(`${e.n} / ${e.total}`, 900); }
    if (e.type === 'raceDone') { sounds.mission('win'); logbook.mission(e); const best = LS.get('best', {}); const key = `${f.cfg.location}:${hangar.design.name}`; const pb = !best[key] || e.time < best[key]; if (pb) { best[key] = e.time; LS.set('best', best); sounds.mission('record', 1, 12, 2.6); } setTimeout(() => showEnd(`Course complete: ${e.time.toFixed(1)} s`, pb ? '<p class="good">New personal best!</p>' : `<p>Best: ${best[key].toFixed(1)} s</p>`), 1500); }
    if (e.type === 'landingDone') { logbook.mission(e); sounds.mission(e.crashed || e.score < 300 ? 'fail' : e.score > 500 ? 'win' : 'ok'); const stars = '★'.repeat(Math.round(e.score / 200)) + '☆'.repeat(5 - Math.round(e.score / 200)); setTimeout(() => showEnd(e.crashed ? 'Crashed on landing' : `Landing score: ${e.score}`, e.crashed ? '' : `<p class="stars">${stars}</p><p>Sink rate ${e.vs.toFixed(1)} m/s · ${Math.abs(e.cl).toFixed(1)} m off centreline · ${Math.round(Math.abs(e.aim))} m ${e.aim > 0 ? 'short of' : 'past'} the aim point${e.onRwy ? '' : ' · missed the runway!'}</p>`), 800); }
  }

  // Flying high: a toast (or a big moment) the first time each height is passed in a flight (kern/play.h heightsPassed: 15, 20, 30, 50, 80, 100 km)
  const HEIGHTS = ['Above the weather, in the stratosphere!', 'The sky is getting darker…', 'You can see stars in the daytime!', 'Halfway to space!', 'Astronaut wings! (80 km)'];
  function passed(f, k) {
    if (k < HEIGHTS.length) { hud.toast(HEIGHTS[k], k === 4 ? 'good' : ''); if (k >= 3) sounds.play('ring'); return; }
    hud.center('SPACE!', 3500); hud.toast('You flew into space! Above the Kármán line, 100 km up', 'good');
    sounds.mission('checkpoint', 12, 12); rig.shake(0.3); logbook.space(f.ac.v.length());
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

  // ---------- main loop ----------
  let last = 0;
  /* New mode (#642 G1): the frames the core actually drew. Filament skips a frame while the GPU is behind
     (gfx/INTERFACE.md section 7: the tablet skipped 1336 of 2050), so a page frame is not a picture there: the fps
     readout, the resolution governor, flight_perf's frame times and the pacer's steady hold go by drawn frames, a
     drawn frame's interval being the time from the drawn frame before it. Classic draws every frame: unchanged.
     last: whether the frame before drew; at: the rAF time of the last drawn frame */
  const drew = { last: true, at: null };
  function drawnInterval(prev) { if (!drew.last) return null; const ms = drew.at == null ? null : prev - drew.at; drew.at = prev; return ms; }
  let shadowsOn = true;
  function applyQuality() {
    const tier = qualityTier();
    renderer.setPixelRatio(pixelRatio());
    if (F) F.world.detailU.tDetail.value = perf.level < 3 ? 1 : 0; // photo ground detail goes last, with shadows
    if (gfxCore.layers) { const on = settings.quality !== 'auto' || perf.level < 3; if (on !== shadowsOn) { shadowsOn = on; gfxCore.layers.setShadows(on); } } // (the sun's shadow map goes last: the dearest thing High has)
    if (F) F.world.setPerfLevel?.(perf.level); // thinner clouds when struggling
    if (F) F.world.flora.setPerf?.(perf.level); // grass ring, then tree LOD range shrink under load
    hangar.setQuality(tier);
    onResize();
  }
  // Adaptive quality: keep the frame rate up by lowering the render resolution, then
  // switching off the most expensive effects (MSAA -> bloom/post -> shadows) if needed.
  function governPerf(dt, drawnMs) {
    if (drawnMs == null) return; dt = Math.min(0.1, drawnMs / 1000); /* (per drawn frame, G1 above) */
    const ms = dt * 1000, steady = pacer.mode === 'steady' && state === 'flight'; perf.frame(ms);
    if (state === 'flight' && F && !F.paused && !F.warm && F.t > 8 && !fixedRes()) autoNote(F, dt, steady);
    if (state === 'flight' && F?.t0) logbook.frame(F, dt, net.count);
    const fpsEl = document.getElementById('fps-meter');
    if (fpsEl) { fpsEl.style.display = settings.showFps && state === 'flight' ? '' : 'none'; if (settings.showFps) fpsEl.textContent = `${Math.round(perf.fps)} fps · ${Math.round(renderer.getPixelRatio() * 100)}% res${perf.level ? ' · lite ' + perf.level : ''}`; }
    if (state !== 'flight' && state !== 'hangar') return;
    if (fixedRes()) return; // (a fixed resolution: nothing changed for the frame rate, Settings > Resolution)
    if (perf.step(ms, performance.now(), { manual: settings.quality !== 'auto', tier: qualityTier(), steady })) applyQuality(); // (a chosen quality keeps all its content: only the resolution adapts)
  }
  // how a flight on Auto runs (autoQuality.js nextTier), and the quality the next one gets for it, kept on this device
  function autoNote(f, dt, steady) {
    logbook.autoNote(TIERS.indexOf(qualityTier()), dt, perf.struggling(steady), perf.scale >= 1 && perf.level === 0, gfxCore.stats?.gpuMs, steady);
  }
  function autoNext() {
    if (settings.quality !== 'auto') return;
    const t = logbook.autoNext(TIERS, autoTier, nextTier); if (!t) return;
    LS.set('autoQuality', { v: AUTO_V, tier: t }); autoTier = t; perf.scale = 1; perf.level = 0;
  }
  const _sun = new THREE.Vector2();
  // tests (tools/test, __sky.fixedDt): the game time each drawn frame steps, instead of the frame's own time, so what a
  // test's drawn frames do is the same on any machine (null in play: always)
  let testDt = null;
  let subOut = 0; // (this frame's World.update and traffic ms, the step's own time without them: frameBudget.js sub)
  function frame(now) {
    // (Settings > Frame pacing: in a flight, this rAF let go while the GPU is behind; its time carries over to the next frame, pacer.js)
    const flying = state === 'flight' && !!F && !F.warm && !F.paused, t = performance.now();
    if (!pacer.tick(now, t, flying)) return;
    controls.poll(); yard.poll?.(); link.frame(); yard.seen?.(); controls.draw(); // (what the page heard goes over before the game's frame: kern/border.h)
    diag.frameBegin(now); // (the frame timeline, before the frame's JS: diag.js, #469)
    const raw = now - last, dt = Math.min(FRAME_MAX, raw / 1000), drawnMs = drawnInterval(last); last = now;
    if (flying) pacer.begin(now, t, raw); else pacer.reset();
    governPerf(dt, drawnMs);
    if (state !== prevState) { if (state === 'hangar') hperf.arm(); else { hperf.stop(false); hangarRes(false); hangarDrewLast = false; } prevState = state; } // (a hangar visit: its own windows; the canvas back to its size)
    if (state === 'hangar') hperf.frame(raw, hangarDrew && drew.last, fstat); hangarDrew = false; /* (G1: a frame the core skipped drew nothing) */
    if (state === 'flight' && F) { if (F.perfRec) { if (drawnMs != null) logbook.perfFrame(F, drawnMs, fstat); else if (!F.paused && !document.hidden) logbook.undrawn(); } else if (F.steadyAt != null && F.t >= F.steadyAt) { F.steadyAt = null; logbook.perfStart(F, lastStart, 'steady'); } }
    const js0 = performance.now();
    frameBegin(); // (the frame's one streaming budget, #406: frameBudget.js)
    const hid = F?.warm; heard = false; try { frameBody(dt); if (!heard) { sounds.now(); sound(); } /* (the border once a page frame, in a flight or not; what the mixer put off goes on) */ } finally { fstat.js = performance.now() - js0; if (hid?.n > 0 && hid.rec) hiddenFrame(hid, js0); fstat.calls = gfxCore.stats?.draws ?? 0; fstat.tris = gfxCore.stats?.triangles ?? 0; frameEnd(fstat.js); fstat.st = FB.frame.used; fstat.share = FB.frame.share; diag.frameDone(fstat); drew.last = !gfxCore.stats || gfxCore.stats.rendered !== 0; if (!drew.last) pacer.undrawn(); }
    if (ctl.moved) { ctl.moved = false; link.frame(); controls.draw(); } // (held keys or a pad's trigger moved the throttle this frame: drawn in it too)
  }
  // The hangar at Low while its view moves (#530: an orbit, a zoom, a part dragged; the tablet at Resolution Full drew it
  // at 1920x1155 in 67-78 ms a frame, GPU-bound): drawn on a canvas of at most HANGAR_MOVE_PX pixels (Auto's size on the
  // tablet at Low), which the browser scales up to the screen, from the second frame in a row that draws; the frame after
  // it stops, one drawn at full size again. Softer while it moves, sharp when still. Nothing recompiles (the same canvas,
  // only its size changes); every program is the same.
  const HANGAR_MOVE_PX = 1280 * 770;
  let hangarLo = false, hangarDrewLast = false;
  function hangarRes(lo) {
    if (lo === hangarLo) return; hangarLo = lo;
    const pr = pixelRatio(); if (!lo) { renderer.setPixelRatio(pr); return; }
    const s = renderer.getSize(new THREE.Vector2()), n = s.x * s.y * pr * pr; renderer.setPixelRatio(pr * Math.min(1, Math.sqrt(HANGAR_MOVE_PX / n)));
  }
  function hangarFrame(dt) {
    const want = hangar.update(dt), draw = want || gfxCore.picturesBusy() || (state === 'hangar' && gfxCore.warming); // (a picture waiting is drawn in the hangar's frame, #642 H1)
    if (draw || hangarLo) {
      const s = renderer.getSize(new THREE.Vector2()), pr = pixelRatio(), big = s.x * s.y * pr * pr > HANGAR_MOVE_PX * 1.2;
      hangarRes(want && hangarDrewLast && qualityTier() === 'low' && big); /* (a picture's frames are not the hangar moving) */
      post.tick(dt); post.look({ bloom: 0.3, threshold: 3.0, vignette: 0.35, warmth: 0.3 });
      post.ambientOcclusion({ radiusK: 0.03, rMin: 0.12, rMax: 1.2, maxDist: 250, strength: 1.1 }); post.shafts(post.rays.uv, 0); // Ultra: contact shadows under the plane
      setCrewView(renderer.domElement.height, qualityTier()); // (the crew's detail by size on screen: aboard.js)
      const rd0 = performance.now();
      gfxCore.frame(hangar.camera, { scene: hangar.scene, background: hangar.scene.background, fog: hangar.scene.fog, view: 'hangar', hangar, tier: qualityTier(), look: post }); // (#642: the render core)
      fstat.rd = performance.now() - rd0; fstat.lo = hangarLo; diag.afterRender(); hangarDrew = true;
    }
    hangarDrewLast = want;
  }
  function frameBody(dt) {
    if (state === 'hangar') hangarFrame(dt);
    else if (state === 'tunnel') tunnel?.frame(dt);
    else if (state === 'flight' && F && !F.warm?.pending) {
      const tSt = performance.now(); subOut = 0; stepFlight(testDt ?? dt); const tPr = performance.now(); sub('f.step', tPr - tSt - subOut); /* (the step's own: World.update and traffic counted apart) */ // (testDt: tests only, __sky.fixedDt)
      if (F) {
        // sun flare + per-time-of-day grade
        const fx = perf.level < 1, w = F.world, [u, v, flare, shafts, bloom, threshold, warmth, saturation, near, far] = F.round.picture(dt, fx); /* (kern/picture.h; fx: the occlusion, the shafts and the haze behind hot engines: the first things Auto quality sheds) */ post.haze = fx; _sun.set(u, v);
        post.tick(dt); post.flare(_sun, flare, w.sun.color, flightCam.aspect); post.shafts(_sun, shafts, w.sun.color); // (Ultra's shafts: from the open sky round the sun, also when it's just behind a ridge or a cloud)
        post.ambientOcclusion({ on: fx, radiusK: 0.04, rMin: 0.25, rMax: 8, maxDist: 1200, strength: 1.5 }); // (a small floor so close-ups get crisp contact shadows, not metre-wide smudges)
        post.look({ bloom, threshold, warmth, saturation, contrast: 1.12, vignette: 0.3 }); // (photographic rather than candy)
        if (Math.abs(near - flightCam.near) > 0.02 || far !== flightCam.far) { flightCam.near = near; flightCam.far = far; flightCam.updateProjectionMatrix(); }
        setCrewView(renderer.domElement.height, qualityTier()); // (the crews' detail by size on screen: aboard.js)
        const warm = F.warm; if (warm) warm.n++; const broke = warm && (F.world.squares?.broken || F.world.layout?.broken); if (broke) { endFlight(); loadBar.done(); loading.remove('show'); ui.hint('Something went wrong: ' + broke.message); return; }
        diag.poll(); const rd0 = performance.now(); sub('f.prep', rd0 - tPr); diag.gpuBegin(); gfxCore.frame(flightCam, { scene: F.scene, background: F.scene.background, fog: F.scene.fog, view: 'flight', flight: F, look: post }); /* (look: the grade's numbers, which the core's post-processing takes above Low: src/gfx/quality.js POST) */ diag.gpuEnd(); fstat.rd = performance.now() - rd0; diag.afterRender(); pacer.submit();
        if (warm?.n === 1) mark(warm.rec, 'frame');
        if (F.wantShot) { F.wantShot = false; report(grabShot()); } // (🐞: a WebGL canvas can only be read straight after it's drawn)
        if (!F.warm && F.world.later?.length) { FB.later = grant('later', 6); F.world.later.shift()(); spent('later'); FB.later = 6; } // (what the World left till after the start: one job a frame)
        if (warm?.n === 1) { warm.t = performance.now(); mark(warm.rec, 'effects'); }
        // ...the loading screen held until the ground photos have arrived (their upload, and the rock impostors' re-capture, would hitch), and the street cars' models (startFlight loads them first, so this is a safety net)
        else if (warm) { const lp = F.world.layout?.firstView() ?? 1, early = runEarly(F.world, warm); if (!warm.settle) { warm.settle = true; loadBar.phase('settle', null, () => (F?.world.layout?.firstView() ?? 1) * 0.8); /* (the layout's chunks round the start; the textures and cars after it on time) */ } const sp = F.spawn.x, LY = F.world.layout, under = !F.reseat || LY.readyIn(sp.x - 2, sp.z - 2, sp.x + 2, sp.z + 2); /* (a start on the ground: the layout's chunk under it in, reseat) */
          const wait = (F.world.waitingOn ? F.world.waitingOn() : F.world.loaded?.() === false ? 'world' : null) || (!F.traffic.vehicles.ready ? 'cars' : !under ? 'under' : early ? 'early' : gfxCore.warming ? 'paint' : null), ok = !wait; loadBar.text(wait === 'paint' ? `${SETTLING.paint} ${gfxCore.warmLine}` : SETTLING[wait] ?? SETTLING.world); /* (paint: the core's warm-up, #642 D1: every output the flight's layers declare drawn once) */ if (wait && warm.rec) { (warm.rec.wait ||= {})[wait] = performance.now(); warm.rec.waitNow = wait; warm.rec.lp = lp; } const late = performance.now() - warm.t; if (ok || (late > (!under ? 15000 : early ? 12000 : lp < 1 ? 4000 : 3000) && (!gfxCore.warming || late > 60000))) { /* (#642 D1: a give-up on the rest still waits for the core's warm-up, up to 60 s) */ F.warm = null; gfxCore.loading(false); if (F.world.early?.length) F.world.later.unshift(...F.world.early.splice(0)); /* (gave up: the rest after the start) */ if (F.reseat?.()) { F.ac.syncVisual?.(); F.spawn = { x: F.ac.x.clone(), q: F.ac.q.clone() }; F.spawnPose = { x: F.ac.x.toArray(), q: F.ac.q.toArray(), v: F.ac.v.toArray() }; } loadBar.done(); loading.remove('show'); flightReady(F, warm.n, ok); } }
      }
    }
  }
  // World.early (#469): what the World builds once it's up but wants behind the loading screen: the airport's parked planes,
  // the marina's moored boats (their upload was a ~270 ms frame as they came into view). Run in the settle (EARLY_MS a
  // frame); true while that isn't done or its last meshes not yet handed to the core: two frames more.
  const EARLY_MS = 300, EARLY_REST = 1500; // (a frame's slice while something else is waited for too; once only these jobs and the paint are: nearly all that's left)
  function runEarly(world, warm) {
    const slice = !world.waitingOn || world.waitingOn() ? EARLY_MS : EARLY_REST;
    const E = world.early; if (!E?.length) return warm.n < (warm.earlyTo ?? 0);
    // (#409: not 30 ms a frame: the screen is up and each of its frames draws the whole scene, so the fewer the sooner; #642: nor 100)
    const t0 = performance.now(), was = FB.later; FB.later = slice;
    try { while (E.length && performance.now() - t0 < slice) E.shift()(); } finally { FB.later = was; warm.earlyMs = performance.now() - t0; }
    if (!E.length) warm.earlyTo = warm.n + 2;
    return true;
  }
  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    hangar.resize(w, h); flightCam.aspect = w / h; flightCam.updateProjectionMatrix();
  }
  return { frame, startFlight, endFlight, restartFlight, onAction, togglePause, onResize, applyQuality, governPerf, get F() { return F; }, get state() { return state; }, get tier() { return qualityTier(); }, get kept() { return kept; }, set kept(v) { kept = v; }, set fixedDt(v) { testDt = v; }, away: () => { if (state === 'flight' && F && !F.paused) togglePause(true); } };
}

import './threeFast.js'; // (three's per-vertex helpers, fast: before anything builds a geometry)
import { predownload } from './predownload.js';
import * as THREE from 'three';
import { installStaticMatrices } from './staticMatrix.js';
import { PARTS } from './parts.js';
import { makePresets, cloneDesign, analyze } from './design.js';
import { Hangar } from './hangar.js';
import { thumbnailDrawer } from './partPictures.js';
import { HangarPerf } from './hangarPerf.js';
import { prewarmAtlas, wallPx } from './buildings.js';
import { preloadFoliage } from './flora.js';
import { Aircraft, REALISM } from './aircraft.js';
import { World, LOCATIONS, baseTier, RUNWAYS, RWY } from './world.js';
import { placesReady } from './placeModels.js';
import { picturesReady } from './pictures.js';
import { STOCK_FIT } from './launchpad.js';
import { prefetchMeshes } from './layout/runtime.js';
import { Traffic, parkedStatic, parkedStaticGen, sliced } from './traffic.js';
import { streamPool, POOL } from './pool.js';
import { Diag } from './diag.js';
import { Pacer, PACE_MODES, FRAME_MAX } from './pacer.js';
import { PlayK, soundOf, engineKinds } from './playK.js';
import { RoundK } from './roundK.js';
import { Governor, nextTier, remembered, V as AUTO_V } from './autoQuality.js';
import { FB, frameBegin, frameEnd, grant, spent, sub } from './frameBudget.js';
import { prewarmMarina } from './marina.js';
import { Effects, BoatFX, Streaks } from './effects.js';
import { SonicFX } from './sonic.js';
import { Audio, MIX_DEFAULTS, OLD_MIX_DEFAULTS } from './audio.js';
import { WorldSound } from './worldsound.js';
import { Callouts } from './callouts.js';
import { vehicleKind, isLand, startMessage } from './vehicleKind.js';
import { chooseStart, guessStart, startKey, planApproach, planAirStart, findWater } from './startChoice.js';
import { Controls } from './controls.js';
import { ControlsK } from './controlsK.js';
import { link } from './link.js';
import { HUD } from './hud.js';
import { CameraRig } from './cameras.js';
import { Walker, exitSpot, reach, WALK } from './walker.js';
import { setCrewView } from './aboard.js';
import { RingRace, LandingChallenge } from './missions.js';
import { clamp } from './noise.js';
import { ROCK_RELIEF } from './shaders.js';
import { CLIFF, loadCliff } from './layout/cliff.js';
import { Look } from './look.js';
import { VERSION, COMMIT } from './version.js';
import { Net } from './net.js';
import { stepping, stepTick } from './stepClock.js';
import { Analytics } from './analytics.js';
import { Blackbox } from './blackbox.js';
import { designSummary } from './buildStats.js';
import { loadReal } from './realworld.js';
import { groundMapLoc, loadGroundMap } from './groundMap.js';
import { roadHint } from './landStart.js';
import { trafficModels } from './trafficModels.js';
import { newStart, mark, phases, gpuFamily, frameStats, PERF_WINDOW_MS } from './startStats.js';
import { aircraftLights } from './navLights.js';
import { WindTunnel } from './windTunnel.js';
import { cabinSun, CABIN } from './cabinLight.js';
import { GLASS } from './materials.js';
import { Stage } from './place.js';
import { updateLive } from './liveDisplays.js';
import { GVision } from './gvision.js';
import { FAR_ON } from './farCity.js';
import { CANOPY_ON } from './farCanopy.js';
import { LoadBar, expected as startExpected } from './loadBar.js';
import { RENDERER, failsNow, makeRenderer, core as gfxCore, FAIL_LIMIT } from './gfx/mode.js';
import { lent } from './lentK.js';
import { MISSES as gfxMisses } from './gfx/nullRenderer.js';
import { initThumbs } from './thumbs.js';
import { $, ui } from './page/ui.js';
import { hangarPage } from './page/hangarPage.js';
import { flightSetup, MOONS } from './page/flightSetup.js';
import { updates } from './page/updates.js';
import { settingsPage } from './page/settingsPage.js';
import { endings } from './page/endings.js';
import { touchAndScroll } from './page/scroll.js';
await globalThis.__coi; // (index.html: once cross-origin isolation is settled; never, when the page reloads into it)

// ---------- persistence ----------
const LS = {
  get(k, d) { try { const v = localStorage.getItem('skywright.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('skywright.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
// Must be read before anything below writes to storage (the settings migration does, for every new player).
const returningPlayer = LS.get('settings', null) !== null || LS.get('current', null) !== null;
const settings = Object.assign({ callouts: true, quality: 'auto', units: 'imperial', invert: false, controlMode: 'stick', mix: null, touch: 'auto', showFps: false, analytics: true, smoothEdges: true, threads: 'auto', resolution: 'auto', pacing: 'auto', rockRelief: 'auto', cliffDetail: 'auto' }, LS.get('settings', {}));
CLIFF.level = settings.cliffDetail; // (Settings > Cliff detail: layout/cliff.js, #565; read when a World's layout is made)
ROCK_RELIEF.level = settings.rockRelief; // (Settings > Rock relief: shaders.js rockRelief, #565/#566; read when the ground's materials are made)
FAR_ON.on = CANOPY_ON.on = settings.farCity !== false; // (Settings > Whole city to the horizon: farCity.js, #493)
const analytics = new Analytics({ version: VERSION, commit: COMMIT, enabled: settings.analytics !== false });
const bbox = new Blackbox(); // the last two minutes of a flight, for 🐞 reports (blackbox.js)
addEventListener('error', (e) => bbox.log('js_error', `${e.message} @${String(e.filename || '').split('/').pop()}:${e.lineno}`));
addEventListener('unhandledrejection', (e) => bbox.log('js_error', String(e.reason?.message || e.reason)));
for (const k of ['error', 'warn']) { const o = console[k]; console[k] = (...a) => { try { bbox.log('console_' + k, a.map((x) => (x instanceof Error ? x.message : typeof x === 'object' ? '[obj]' : String(x))).join(' ')); } catch { /* never break logging */ } o.apply(console, a); }; }
if ((settings.v || 1) < 2) { settings.quality = 'auto'; settings.v = 2; LS.set('settings', settings); } // move everyone onto adaptive quality once
if ((settings.v || 1) < 3) { if (settings.pacing === 'off') settings.pacing = 'auto'; settings.v = 3; LS.set('settings', settings); } // frame pacing Off was only the default (1.362-1.363): move it to Auto once; an explicit Smooth/Steady stays
// 'auto' = medium features on tablets / high on desktops (Ultra is opt-in for now) (set once the renderer
// exists), plus resolution and effects that adapt to the frame rate
let autoTier = isTouch ? 'medium' : 'high';
const qualityTier = () => (settings.quality === 'auto' ? autoTier : settings.quality);
const perf = new Governor(); // (the render resolution and effects following the frame rate: autoQuality.js)
const flightCfg = Object.assign({ location: 'islands', moon: 'real', time: 10, weather: 'clear', realism: 'pilot', mode: 'free', start: 'runway', online: true }, LS.get('flight', {}));

// ---------- renderer ----------
const canvas = document.getElementById('c');
// Settings > Smooth edges: the canvas's 4x MSAA (what Low draws into; the composer's MSAA is already off). Fixed when the
// context is made, so a change applies after a restart. flight_ready/flight_perf carry msaa (#463: its cost on the tablet)
try { localStorage.removeItem('skywright.aaOff'); localStorage.removeItem('skywright.views'); indexedDB.deleteDatabase('skywright-cabin'); } catch { /* (1.294's ?aa=0 flag, and what cabins' light and views were kept in until 1.452: gone) */ }
const smoothEdges = () => settings.smoothEdges !== false;
// (#642: a stand-in that draws nothing, the render core drawing on this canvas: gfx/mode.js)
const renderer = makeRenderer(canvas, { antialias: smoothEdges(), powerPreference: 'high-performance' });
// the edge smoothing in use (flight_ready, flight_perf): Low and Medium the canvas's MSAA, above them Filament's FXAA
const aaMode = () => (!smoothEdges() ? 'off' : qualityTier() === 'low' || qualityTier() === 'medium' ? (MSAA ? 'msaa' : 'off') : 'fxaa');
// (the context the GPU's name and the canvas's MSAA are read from: the core's, gfx/mode.js)
const gpuGL = () => gfxCore.gl;
const MSAA = (() => { try { return !!gpuGL().getContextAttributes()?.antialias; } catch { return null; } })(); // (what the browser granted)
const diag = new Diag(null); // (flight_perf's GPU time, long animation frames, CPU probe, worker busy time: diag.js, #463)
const pacer = new Pacer(null); const paceMode = () => { const m = PACE_MODES.includes(settings.pacing) ? settings.pacing : isTouch ? 'steady' : 'off'; return m === 'smooth' ? 'off' : m; }; /* (#642 readiness 2: no fences of the game's (the context is the core's) and its own policy keeps at most 2 frames queued, gfx/INTERFACE.md "Frame pacing": Smooth, a setting once, is that) */ // Auto: Steady 30 on touch devices, Off elsewhere
pacer.mode = paceMode(); // (Settings > Frame pacing: pacer.js)
let battery = null; try { navigator.getBattery?.().then((b) => { battery = b; }).catch(() => {}); } catch { /* (no Battery API) */ }
const batteryInfo = () => (battery ? { battery_pct: Math.round(battery.level * 100), charging: battery.charging } : {});
installStaticMatrices(); // (#388: an unmoved object's matrices aren't recomputed every frame)
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
// Auto starts at High on a computer, Medium on a touch device, then follows how the device's flights ran (autoQuality.js nextTier)
const gpuStr = (() => { try { const gl = gpuGL(), ext = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { return ''; } })();
autoTier = remembered(LS.get('autoQuality', null), autoTier); // (what this device's last flight on Auto came to: autoNext)
// Ultra also supersamples a little on 1x screens (1.5x internal resolution) and renders at 2x on high-DPI ones
// Render resolution: richness over pixels. High/Ultra render at most 1.25x (not the full 2x of a Retina screen: 2x
// was ~2.4x slower for little visible gain) and a contrast-adaptive sharpen restores crispness; the frame-rate
// governor then scales resolution (never content) on every setting.
// Settings > Resolution (#469): 'auto' as above, or fixed: a share of the screen's own pixels ('full': all of them, the
// device pixel ratio, whatever the tier), kept as it is: the governor then changes neither it nor the effects
// (governPerf), so a flight at one resolution can be compared with another.
const RES_FIXED = { '0.5': 0.5, '0.75': 0.75, '1': 1 };
const fixedRes = () => (settings.resolution === 'full' ? window.devicePixelRatio || 1 : RES_FIXED[settings.resolution] ?? null);
const pixelRatio = () => { const f = fixedRes(); if (f) return f; const t = qualityTier(), dpr = window.devicePixelRatio || 1; return Math.max(0.5, Math.min(dpr, t === 'low' ? 1 : 1.25) * perf.scale); };
renderer.setPixelRatio(pixelRatio());
const post = new Look(); // (the picture's look, as numbers the core's layers read: look.js)

// mixer: the old single linear 'volume' setting is dropped (its scale meant something else); start from the new defaults
if (!settings.mix || Object.keys(OLD_MIX_DEFAULTS).every((k) => settings.mix[k] === OLD_MIX_DEFAULTS[k])) settings.mix = { ...MIX_DEFAULTS }; delete settings.volume;
const audio = new Audio(); audio.setMix(settings.mix); audio.callouts = settings.callouts;
const presets = makePresets();

// ---------- hangar ----------
// (?viewer, the developer viewer, tools/viewer/README.md: straight into a place, so no hangar built, drawn or shown: a
// stand-in holding only what a flight asks of it (bootViewer))
const VIEWER = typeof location !== 'undefined' && /[?&]viewer(=|&|$)/.test(location.search);
const hangar = VIEWER ? { design: { name: 'My Vehicle', parts: [] }, stats: null, scene: new Stage(), camera: new THREE.PerspectiveCamera(), canUndo: false, canRedo: false, onChange() {},
  load(d) { this.design = cloneDesign(d); this.stats = analyze(this.design); }, activate() {}, update() { return false; }, setQuality() {}, resize() {} } : new Hangar(renderer, ui, audio);
// hangar_perf (hangarPerf.js, #469): the hangar's frame rate as this device draws it, a window per touch (two a visit)
const hperf = new HangarPerf({ diag, capture: (n, p) => analytics.capture(n, p), ctx: () => {
  const c = renderer.domElement;
  return { quality: settings.quality, quality_tier: qualityTier(), res_setting: String(settings.resolution), res_scale: +perf.scale.toFixed(2), perf_level: perf.level, canvas_w: Math.round(c.width * pixelRatio() / renderer.getPixelRatio()), canvas_h: Math.round(c.height * pixelRatio() / renderer.getPixelRatio()), // (full size: hangarFrame)
    dpr: +devicePixelRatio.toFixed(2), msaa: MSAA, aa: aaMode(), touch: isTouch, gpu: (gpuFam ??= gpuFamily(gpuGL())), cpu_cores: navigator.hardwareConcurrency || null,
    parts: hangar.design.parts.length, batched: true, batch_draws: hangar.built?.batch.batches.length ?? null, batch_meshes: hangar.built?.rows.length ?? null, ...batteryInfo() };
} });
hangar.onRebuilt = (ms, kind, info) => hperf.rebuild(ms, kind, info); hperf.editing = () => !!hangar.holding;
for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, (e) => { if (state === 'hangar') hperf.poke(e.type); }, { capture: true, passive: true });
let hangarDrew = false, prevState = null; // (whether the last frame drew the hangar; the state the last frame was in)
initThumbs(gfxCore); // (the pictures are drawn by the render core, #642 H1)
// Part pictures for the palette: drawn by the deploy (tools/bake/boot.py -> assets/boot/parts.json, for this build
// only, as a new build may have changed how parts look). Any it lacks are drawn here after the hangar is up
// (drawPartThumbs) and kept per build in localStorage.
const THUMB_KEY = `parts1:${COMMIT}`;
let thumbs = COMMIT !== 'dev' && LS.get('partThumbs', null)?.key === THUMB_KEY ? LS.get('partThumbs').pics : {};
const showThumbs = () => document.querySelectorAll('#part-list .part-card').forEach((b) => { const img = b.querySelector('img'), u = thumbs[b.dataset.id]; if (u && img.getAttribute('src') !== u) img.src = u; });
const bakedThumbs = (COMMIT === 'dev' ? Promise.resolve(null) : fetch('assets/boot/parts.json').then((r) => (r.ok ? r.json() : null)).catch(() => null))
  .then((b) => { if (b?.key === COMMIT) { baked = b.pics; thumbs = { ...b.pics, ...thumbs }; showThumbs(); } });
let baked = {};
// the hangar screen (page/hangarPage.js); the functions further down it is given are wrapped, as they don't exist yet
const page = hangarPage({ hangar, LS, settings, isTouch, audio, analytics, presets, thumbs: () => thumbs, state: () => state,
  flightModal: () => flightModal(), settingsModal: () => settingsModal(), helpModal: () => helpModal(), openTunnel: () => openTunnel() });
const { buildPalette, renderInspector, buildStats, planeLabel, planeKind } = page;

// ---------- flight ----------
let state = 'hangar';
let F = null; // current flight
const flightUI = $('#flight-ui');
const hud = new HUD($('#hud'));
hud.onMessage = (k, t) => bbox.log(k, t);
const gvis = new GVision($('#flight-ui')); // the grey / red haze of heavy g in the cockpit view (gvision.js)
const controls = new Controls($('#touch-root'), (a) => onAction(a), { wake: () => audio.init() });
const ctl = new ControlsK(); // (the game's side of them)
// the door to the game, and the controls behind it (once the render core's memory is there: its module lives in it)
async function openLink() { await link.open(); ctl.open(); controls.ready(); }
controls.invert = settings.invert; controls.setMode(settings.controlMode);
const flightCam = new THREE.PerspectiveCamera(60, 1, 0.2, 60000);
const rig = new CameraRig(flightCam, canvas);
const net = new Net({ ui, hud, audio, LS, getDesign: () => hangar.design, getCfg: () => flightCfg, addDebris: (f, d) => addDebris(f, d, false) });
$('#hud').addEventListener('click', (e) => { if (e.target.id === 'h-cam') onAction('camera'); if (e.target.id === 'h-pause') onAction('pause'); if (e.target.id === 'h-bug') onAction('report'); });
window.addEventListener('keydown', (e) => { if (e.key === 'F8' && F && state === 'flight') { e.preventDefault(); onAction('report'); } });

// the page's other screens (page/*.js)
const { flightModal } = flightSetup({ hangar, LS, flightCfg, audio, hud, net, startFlight });
const upd = updates({ hangar, LS, settings, audio, net, MSAA, returningPlayer, state: () => state });
const { restartWanted, reloadFresh, autoCheckUpdate, maybeShowWhatsNew } = upd;
const { settingsModal, helpModal } = settingsPage({ hangar, LS, settings, analytics, audio, perf, pacer, paceMode, controls, applyQuality, renderInspector,
  buildInfo: upd.buildInfo, updateNow: upd.updateNow, whatsNewModal: upd.whatsNewModal, restartForSettings: upd.restartForSettings,
  autoTier: () => autoTier, state: () => state, flight: () => F, compareApi: () => compareApi() });
const { grabShot, report, togglePause, restartFlight, showEnd } = endings({ settings, analytics, audio, bbox, hud, controls, rig, flightCam, renderer, net,
  qualityTier, state: () => state, flight: () => F, startFlight, endFlight, settingsModal, helpModal });


function startFlight(cfgOverride) {
  const cfg = { ...flightCfg, ...cfgOverride };
  state = 'loading'; gfxCore.loading(true); /* (#642 D1: the loading phase: first draws now are behind the loading screen) */
  $('#loading').classList.add('show');
  const fail = (e) => { console.error(e); startRec = null; freeKept(); loadBar.done(); $('#loading').classList.remove('show'); state = 'hangar'; ui.hint('Something went wrong: ' + e.message); };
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
  const place = Promise.all([loadReal(loc, qualityTier(), (f) => { rec.ld.files = performance.now(); files = f; }, road ? startAt : null), gmap, placesReady(), picturesReady(hangar.design)]).then(([D, m]) => { if (D && m && !D.mapBmp) D.mapBmp = m; return D; });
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
const loadBar = new LoadBar($('#loading .load-bar i'), $('#loading p'), $('#loading'));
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
    onDebrisHit: (d, p, sp, g) => { if (sp > 10) { if (g.type === 'water') effects.splash(p, sp * 0.5); else effects.dust(p, { x: 0, z: 0 }, g.type, 6); } if (sp > 14 && Math.random() < 0.3) audio.play('impact', sp / 40, p.clone()); },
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
    ? () => { if (Math.abs(env.groundAt(sx, sz).h - ground0) <= 0.001) return false; place(); for (const p of ac.parts) if (p.gear) for (const w of p.gear.wheels) { w.comp = 0; w.contact = false; } return true; } : null;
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
    audio.sonicBoom(1.5, pos, ck ? 0 : Math.min(8, flightCam.position.distanceTo(pos) / 343), ck);
    hud.center('MACH 1!', 2200); if (!ac.boomed) hud.toast('You broke the sound barrier!', 'good');
    ac.boomed = true; rig.shake(1.4); post.shock(0.45);
  };
  sonic.onMilestone = (n) => { hud.center(`MACH ${n}!`, 1800); audio.play('ring'); };
  F = { ctlKind, worldKey: key, worldKids: kids, kind: vehicleKind(st), stallWarn: vehicleKind(st) === 'plane', scene, world, ac, nav, effects, sonic, traffic, env, cfg, mission, debris: [], paused: false, shownEnd: false, events: [], sounds: [], cfgStart: start };
  F.spawn = { x: ac.x.clone(), q: ac.q.clone() }; // (where it started: tools/test/restart.js compares restarts with fresh starts)
  F.reseat = reseat;
  if (ac.isRocket) F.streaks = new Streaks(effects); // rockets: air rushing past (a climbing rocket sees only sky)
  if (ac.isBoat) F.boatFx = new BoatFX(ac, effects); // spray and wake (before the shaders compile)
  applyQuality(); // the tier may have changed since the last flight (post effects, shadow cascades)
  F.callouts = new Callouts(audio, ac, F.kind);
  F.worldSound = new WorldSound(audio, world, traffic);
  world.destruct.onImpact = (m) => net.building(m); // online: the others see the same building come down
  // engines: already running for air starts; on the ground they start with the first throttle-up (see engineSwitch)
  const play = F.play = new PlayK({ world, ac, effects, traffic, running: start === 'air' || start === 'approach', started: (kinds) => audio.engineStart(kinds) }); if (start === 'pad') play.clamp(); // (held down on the stand until the engines lift it)
  F.round = new RoundK(F, rig, gvis);
  F.eng = { get on() { return play.on; }, set on(v) { play.on = v; }, get hold() { return play.hold; } }; for (const [k, of] of [['t', 't'], ['timeScale', 'scale'], ['tOff', 'tOff'], ['turn', 'turn']]) Object.defineProperty(F, k, { get: () => play[of], set(v) { play[of] = v; }, enumerable: true, configurable: true }); Object.defineProperty(F, 'thr', { get: () => play.look().out[5], enumerable: true }); // (the flight's clock and engines: kern/play.h)
  ac.engineRunning = F.eng.on; audio.engineReset(F.eng.on);
  F.net = net; /* (#642 readiness: the players, for New's peers layer, layers/peers.js) */
  net.attach(F);
  rig.fresh(); rig.set('chase'); rig.look.dist = 1;
  hud.setUnits(settings.units, ac.isCar || ac.isBoat); hud.stallLamp = F.stallWarn; hud.land = isLand(F.kind) || F.kind === 'boat'; hud.show(true); // (the stall horn, buffeting and STALL lamp are for planes)
  flightUI.style.display = ''; $('#hangar-ui').style.display = 'none';
  const showTouch = settings.touch === 'on' || (settings.touch === 'auto' && isTouch);
  controls.showTouch(showTouch); controls.enabled = true;
  document.body.classList.toggle('touch-on', showTouch);
  hud.setTouch(showTouch);
  hangar.activate(false);
  audio.music(false);
  state = 'flight';
  F.track = { location: cfg.location, realism: cfg.realism, mode: cfg.mode, start, time_of_day: cfg.time, weather: cfg.weather, online: !!net.active, plane: planeLabel(design), kind: planeKind(st), engine: ac.hasEngine };
  bbox.reset(); bbox.log('start', `${cfg.location} · ${planeLabel(design)}`);
  Object.assign(F, { t0: performance.now(), frames: 0, activeT: 0, fpsLow: Infinity, maxLevel: perf.level, playersMax: net.count });
  F.spawnPose = { x: F.ac.x.toArray(), q: F.ac.q.toArray(), v: F.ac.v.toArray() }; // (where it started, before any step: tools/test padcheck/helipadcheck)
  const dsum = designSummary(design, st, buildStats.base); F.track.design_hash = dsum.design_hash; F.track.base = dsum.base; // flight_end carries these too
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
    f.perfRec = newPerfRec(lastStart, 'start');
    pacer.flightBegin(); diag.flightBegin(() => ({ t: f.tOff == null ? null : f.t - f.tOff, turn: f.turn, alt: f.ac.x.y - f.world.heightAt(f.ac.x.x, f.ac.x.z), x: f.ac.x.x, z: f.ac.x.z, paused: !!f.paused })); // (the whole flight's hitches, for flight_end: diag.js)
  } catch (err) { console.warn('flight_ready', err); } // (analytics never breaks a flight)
}
// a flight_perf window: frame times, and per frame the CPU (JS) time, the part of it spent drawing, draw calls and
// triangles (#388: where a device's frame goes). 'start': the first 10 s; 'steady': 10 s once STEADY_AT s in, past
// the start's one-off building (streaming as you fly stays in)
const STEADY_AT = 60;
const newPerfRec = (rec, window) => { diag.start(); pacer.start(); return { undrawn: 0, ms: [], js: [], gap: [], rd: [], st: [], share: [], calls: [], tris: [], alt: [], agl: [], spd: [], ck: 0, sum: 0, gaps: 0, late: { n: 0, at: 0, city: 0, cityN: 0, cityMax: 0, bare: 0, coarse: 0, flora: 0, floraN: 0, floraMax: 0, thinN: 0, floraQ: 0 }, rec, window }; };
const fstat = { js: 0, rd: 0, st: 0, share: 0, calls: 0, tris: 0 }; // (the last drawn frame's: frame() fills it)
function perfFrame(f, ms) {
  const P = f.perfRec; if (f.paused || document.hidden) return; // (paused or in the background: not the device's frame rate)
  if (ms > 1000) { P.gaps++; return; } // (back from a tab switch)
  const ac = f.ac; if (ac) { P.alt.push(ac.x.y); P.agl.push(ac.x.y - f.world.heightAt(ac.x.x, ac.x.z)); P.spd.push(ac.v.length()); P.x = ac.x.x; P.z = ac.x.z; } if (rig.mode === 'cockpit') P.ck++; // (where the window was flown: #463)
  if (ac && P.sum >= P.late.at) { P.late.at = P.sum + 250; lateSample(f.world, ac.x.x, ac.x.z, P.late); } // (4 times a second of window)
  diag.probe(); P.gap.push(Math.max(0, ms - fstat.js)); // (gap: this frame's interval less the JS of the frame it follows: the wait for anything else, paired frame by frame)
  P.ms.push(ms); P.sum += ms; P.js.push(fstat.js); P.rd.push(fstat.rd); P.st.push(fstat.st); P.share.push(fstat.share); P.calls.push(fstat.calls); P.tris.push(fstat.tris);
  if (P.sum >= PERF_WINDOW_MS) flightPerf(f, true);
}
// streaming's lateness about the aircraft (#475: what should be there by now and isn't), a sample: the city's low tiles
// with buildings within LATE_CITY m not built (city: samples with any, city_late_pct; cityN: their count, summed; within lowR, the
// tiles it wants), the layout's chunks within LATE_BARE m with nothing drawn (bare) or within LATE_FINE m not drawn fine
// and the tree cells within LATE_TREES m with no trees drawn (flora: samples with any, flora_late_pct; floraN their count),
// those inside the trees' dense ring not drawn dense yet (thinN, flora_thin_avg) and Flora's queue (floraQ) (flora.js lateNow)
const LATE_CITY = 300, LATE_BARE = 900, LATE_FINE = 450, LATE_TREES = 900;
function lateSample(w, x, z, L) {
  L.n++; const C = w.towns?.city, LY = w.layout;
  let late = false;
  if (C?.lateLow) { if (C.lateLow(x, z, LATE_CITY)) { L.city++; late = true; } const n = C.lateLow(x, z, C.lowR); L.cityN += n; L.cityMax = Math.max(L.cityMax, n); }
  if (LY?.lateNow) { if (LY.lateNow(x, z, LATE_BARE).bare) { L.bare++; late = true; } if (LY.lateNow(x, z, LATE_FINE).coarse) { L.coarse++; late = true; } }
  const FL = w.flora; if (FL?.lateNow) { const f = FL.lateNow(x, z, LATE_TREES); if (f.late) { L.flora++; late = true; } L.floraN += f.late; L.floraMax = Math.max(L.floraMax, f.late); L.thinN += f.thin; L.floraQ += f.q; }
  diag.poolSample(late); // (the pool idle while something's late: dispatch, not the workers' speed; diag.js idle_late_pct)
}
function flightPerf(f, complete) {
  const P = f.perfRec; if (!P) return; f.perfRec = null; const D = { ...diag.finish(), ...pacer.finish() };
  if (P.window === 'start') f.steadyAt = f.t + STEADY_AT; // (then the steady window, once: stepFlight)
  if (!P.ms.length) return;
  try {
    const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; }, r1 = (v) => Math.round(v * 10) / 10;
    const R = P.rec, stats = { ...frameStats(P.ms), gaps: P.gaps, complete, perf_level: perf.level, res_scale: +perf.scale.toFixed(2), window: P.window,
      js_p50: r1(med(P.js)), render_p50: r1(med(P.rd)), stream_p50: r1(med(P.st)), stream_max: r1(Math.max(0, ...P.st)), share_p50: r1(med(P.share)), calls_p50: med(P.calls), tris_k_p50: Math.round(med(P.tris) / 1000), canvas_w: renderer.domElement.width, canvas_h: renderer.domElement.height, msaa: MSAA, far_city: FAR_ON.on,
      alt_m: P.alt.length ? Math.round(med(P.alt)) : null, agl_m: P.agl.length ? Math.round(med(P.agl)) : null, speed_kmh: P.spd.length ? Math.round(med(P.spd) * 3.6) : null, x: P.x != null ? Math.round(P.x) : null, z: P.z != null ? Math.round(P.z) : null, cockpit_share: r1(P.ck / P.ms.length), gap_p50: P.gap.length ? r1(med(P.gap)) : null,
      late_n: P.late.n, city_late_pct: P.late.n ? Math.round(100 * P.late.city / P.late.n) : null, city_backlog_avg: P.late.n ? r1(P.late.cityN / P.late.n) : null, city_backlog_max: P.late.cityMax, layout_bare_pct: P.late.n ? Math.round(100 * P.late.bare / P.late.n) : null, layout_coarse_pct: P.late.n ? Math.round(100 * P.late.coarse / P.late.n) : null, flora_late_pct: P.late.n ? Math.round(100 * P.late.flora / P.late.n) : null, flora_backlog_avg: P.late.n ? r1(P.late.floraN / P.late.n) : null, flora_backlog_max: P.late.floraMax, flora_thin_avg: P.late.n ? r1(P.late.thinN / P.late.n) : null, flora_q_avg: P.late.n ? r1(P.late.floraQ / P.late.n) : null, ...D, ...batteryInfo() }; // (medians over the window; x/z where it ended)
    stats.drawn_frames = P.ms.length; stats.undrawn_frames = P.undrawn; /* (G1: ms are drawn frames' intervals; undrawn: page frames the core skipped) */
    if (P.window === 'start') R.perf = stats; lastPerf = stats;
    analytics.capture('flight_perf', { renderer: RENDERER, location: R.location, kind: R.kind, world: R.world, quality_tier: R.quality_tier, gpu: R.gpu, cliff_detail: String(settings.cliffDetail), ...stats });
  } catch (err) { console.warn('flight_perf', err); }
}
// One flight_end per flight: outcome is how it ended (crash, mission result) or why it was left (hangar, restart, closed the app)
function trackFlightEnd(f, exit) {
  if (f) flightPerf(f, false); // (the first 10 s's frame times, if the flight ended before they were in)
  if (!f || f.tracked || !f.track) return; f.tracked = true;
  const s = f.ac.stats, secs = (performance.now() - f.t0) / 1000;
  analytics.capture('flight_end', {
    ...f.track, renderer: RENDERER, outcome: f.outcome || exit, exit, seconds: Math.round(secs), air_seconds: Math.round(s.airTime),
    max_speed_kmh: Math.round(s.maxSpeed * 3.6), max_alt_m: Math.round(s.maxAlt), max_mach: +(s.maxMach || 0).toFixed(2), max_g: +s.maxG.toFixed(1),
    distance_km: +(s.distance / 1000).toFixed(1), landings: s.landings, best_landing_ms: s.bestLanding == null ? null : +s.bestLanding.toFixed(2), parts_lost: s.partsLost,
    fps_avg: f.activeT > 1 ? Math.round(f.frames / f.activeT) : null, fps_low: Number.isFinite(f.fpsLow) ? Math.round(f.fpsLow) : null,
    quality_level: f.maxLevel, res_scale: +perf.scale.toFixed(2), players_max: f.playersMax,
    end_title: f.endTitle ? f.endTitle.replace(/[^\w !:.-]/g, '').trim().slice(0, 40) : null, // (outcome 'crashed' covers "Crashed!" and "Crash landing!")
    // physics health: numeric blow-ups reset, spin clamped (substeps), deep pushes out of a ramp/loop (tunnelling), deepest
    // penetration (m), bikes/cars set back on their wheels, gear/wheels collapsed; frames under 20 fps and the worst
    // frame
    diag: { ...f.ac.diag, maxPen: +f.ac.diag.maxPen.toFixed(2), slow_frames: f.slowFrames || 0, worst_frame_ms: Math.round(f.worstMs || 0) },
    deep_pen_at: f.penAt || null, // (frames with a deep push-out, by stunt feature: where the "glitch" jolts happen)
    loops_tried: f.loops?.tried || 0, loops_made: f.loops?.made || 0, parts_lost_events: f.partEvents || 0,
    ...diag.flightTake(), ...pacer.flightTake(), // (flight_pace, flight_fif_*, flight_ip_*, flight_gt_pct: Settings > Frame pacing, pacer.js)
    // (flight_hitch_n, flight_hitches: the flight's worst frames, with when (since take-off), the turn so far and why, #469)
  });
}
// A part came off (aircraft.js detach -> 'debris'): why (the hit, scrape, hard landing, over-G, wall... that broke it), where
// (the stunt park feature or the canyon jump phase, StuntSites.where), and the vehicle's state at that moment. A wreck
// (the core destroyed) sends one event, not one per part; at most 15 a flight.
function trackPartLost(f, e) {
  try { partLost(f, e); } catch (err) { console.warn('part_lost', err); } // (analytics never breaks a flight)
}
function partLost(f, e) {
  if (e.why === 'wreck') { if (f.wreckSent) return; f.wreckSent = true; }
  f.partEvents = (f.partEvents || 0) + 1; if (f.partEvents > 15) return;
  const ac = f.ac, c = e.cause || {}, w = f.world.stunts?.where?.(ac) || null, kmh = (v) => (v == null ? null : Math.round(v * 3.6));
  analytics.capture('part_lost', {
    ...f.track, why: e.why, cause: c.why || 'unknown', part_ids: (e.ids || []).slice(0, 8), part_names: e.names.slice(0, 8),
    impact_kmh: kmh(c.impact), limit_kmh: kmh(c.limit ?? c.thr), surf: c.surf ?? null, on_structure: c.stunt ?? null,
    site: w?.site ?? null, feature: w?.feature ?? null, loop_progress: w?.loop_progress ?? null, site_x: w?.x ?? null, site_z: w?.z ?? null,
    t: +(f.t || 0).toFixed(1), speed_kmh: kmh(ac.v.length()), g: +(ac.g || 0).toFixed(1), up_y: +(ac.up?.y ?? 1).toFixed(2), on_ground: !!ac.onGround,
    on_ramp: !!ac.stuntUp, parts_left: ac.alive().length, fps: Math.round(perf.fps), frame_ms: Math.round((f.dtReal || 0) * 1000), slowmo: (f.timeScale ?? 1) < 1,
  });
}
// stunt-site analytics (stuntPark.js loopTrack: loop_attempt), counted for flight_end
function trackStunt(f, t) {
  try { stuntEvent(f, t); } catch (err) { console.warn('stunt analytics', err); }
}
function stuntEvent(f, t) {
  if (t.event === 'loop_attempt') { const L = (f.loops ||= { tried: 0, made: 0 }); L.tried++; if (t.props.outcome === 'made') L.made++; if (L.tried > 30) return; }
  analytics.capture(t.event, { ...f.track, ...t.props, fps: Math.round(perf.fps) });
}
analytics.onLeave = () => { trackFlightEnd(F, 'closed'); tunnel?.track('closed'); };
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
  trackFlightEnd(F, restarting ? 'restart' : 'hangar'); if (!restarting) autoNext(F); // (Auto: the next flight's quality)
  net.detach(); if (!restarting) net.leave();
  if (upd.updatePending) { if (upd.isoOnly) location.reload(); else reloadFresh(); return; } // (isoOnly: for cross-origin isolation, the caches kept: isoCheck)
  if (upd.settingsRestart && restartWanted()) { location.reload(); return; } // (Settings > Smooth edges / Background threads: fixed for the session)
  gvis.grey = gvis.red = 0; gvis.draw(false);
  document.body.classList.remove('onfoot'); controls.setExit(null); controls.setRepair(false); $('#blink')?.classList.remove('on');
  const f = F; F = null; GLASS.onePass = false; CABIN.uCabinSunBake.value = 0; CABIN.uCabinNight.value = 0; // (the hangar's lamps cast their own shadows; the decks' night lamps off)
  // Collect every GPU resource the flight scene holds BEFORE the subsystems detach their groups (anything detached first
  // used to be skipped, and materials/textures were never freed: ~64 geometries + ~18 textures leaked per flight, #80).
  const res = collectGpu(f.scene);
  freeKept();
  let keepWorld = restarting;
  if (!keepWorld) f.world.dispose();
  f.round.end(); f.play.end(); f.effects.dispose(); f.sonic.dispose(); f.traffic.dispose(); f.mission?.dispose?.();
  f.worldSound?.dispose();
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
  audio.silence();
  flightUI.style.display = 'none'; $('#hangar-ui').style.display = '';
  controls.enabled = false; controls.showTouch(false);
  state = 'hangar'; hangar.activate(true); audio.music(true); audio.setSpace('hangar');
  onResize();
}

// ---------- wind tunnel (windTunnel.js): tests the hangar's design; it borrows the renderer while open ----------
let tunnel = null;
function openTunnel() {
  if (state !== 'hangar' || !hangar.design.parts.length) return;
  audio.init();
  const design = cloneDesign(hangar.design), st = analyze(design);
  state = 'tunnel'; hangar.activate(false); $('#hangar-ui').style.display = 'none'; audio.music(false);
  tunnel = new WindTunnel({ renderer, tier: qualityTier(), audio, settings, analytics, collectGpu, keepGpu: () => collectGpu(hangar.scene), onExit: closeTunnel,
    render: (scene, cam) => gfxCore.frame(cam, { scene, background: scene.background, fog: scene.fog, view: 'tunnel', tunnel }), // (#642: the render core)
    settle: async () => { gfxCore.loading(true); try { await gfxCore.settle(20000, 'tunnel'); } finally { gfxCore.loading(false); } }, /* (#642 D1: the tunnel's outputs warmed behind its opening screen) */
    track: { plane: planeLabel(design), kind: planeKind(st), design_hash: designSummary(design, st, buildStats.base).design_hash } });
  tunnel.open(design).catch((e) => { console.error(e); closeTunnel(); ui.hint('The wind tunnel broke: ' + e.message); });
}
function closeTunnel() {
  if (!tunnel) return;
  const t = tunnel; tunnel = null; t.track('hangar'); t.dispose();
  state = 'hangar'; $('#hangar-ui').style.display = ''; hangar.activate(true); audio.music(true);
  onResize();
}

function onAction(a) {
  bbox.log('action', a);
  if (!F) return;
  const ac = F.ac;
  audio.init();
  if (F.onFoot && ['gear', 'flaps', 'smoke', 'camera'].includes(a)) return; // (on foot: the vehicle's switches are out of reach)
  switch (a) {
    case 'exit': if (F.onFoot) getIn(F); else getOut(F); break;
    case 'jump': if (F.onFoot) F.jump = true; break;
    case 'repair': if (F.onFoot) startRepair(F); break;
    case 'gear': ac.toggleGear(); break;
    case 'flaps': ac.cycleFlaps(); audio.play('flaps'); break;
    case 'camera': { const t = rig.next(ac); if (rig.mode === 'cockpit') hud.station(rig.stationName(ac)); else { hud.station(''); hud.toast(t); } break; } // cockpit: one view per seat, named
    case 'smoke': if (ac.hasSmoke) { ac.smokeOn = !ac.smokeOn; hud.toast(ac.smokeOn ? 'Smoke on!' : 'Smoke off'); } else hud.toast('Add a Smoke Generator in the hangar for airshow smoke'); break;
    case 'pause': togglePause(); break;
    case 'report': if (!F.reporting) { F.reporting = true; F.wasPaused = F.paused; F.paused = true; audio.silence(); F.wantShot = true; } break; // (the picture is taken right after the next frame is drawn: report())
    case 'hud': hud.show(!hud.visible); controls.showTouch(hud.visible && document.body.classList.contains('touch-on')); break;
    case 'debug': F.debug = !F.debug; break;
  }
}

// ---------- flight event handling ----------
const _v = new THREE.Vector3();
// what the frame's step says happened (playK.js), once the vehicle has had its own (Aircraft.happened): what's heard, written and noted of it. Its smoke and sparks are made already (kern/play.h)
function played(f, L) {
  const { ac } = f, o = f.play.look().out; if (o[6] > 0) rig.shake(o[6]); if (o[7] > 0) post.shock(o[7]);
  for (const { kind, part, a } of L) switch (kind) {
    case 'sound': { const [name, p, at] = soundOf(a); audio.play(name, p, at); break; }
    case 'engineoff': audio.engineStop(engineKinds(ac)); break;
    case 'struck': bbox.log('hit', `${a[0] ? 'building' : 'tree'} at ${a[1].toFixed(1)} m/s`); break;
    case 'bird': hud.toast(a[0] ? `Bird strike! ${ac.parts[part].name} damaged` : 'Bird strike!', 'bad'); break;
    case 'bump': bbox.log('hit', `traffic car at ${a[0].toFixed(1)} m/s`); break;
    case 'pens': { const k = f.world.stunts?.where?.(ac)?.feature || 'other', P = (f.penAt ||= {}); if (Object.keys(P).length < 12 || P[k]) P[k] = (P[k] || 0) + 1; break; } // (which feature it was pushed out of, for flight_end)
    case 'height': passed(f, a[0]); break;
    case 'reentry': hud.toast('Re-entry! The air is squeezed so hard it glows', 'bad'); break;
  }
  for (const m of (f.world.stunts || f.world.waterParks)?.K.said(L, ac) || []) { if (m.track) trackStunt(f, m.track); if (m.center) hud.center(m.center, 1200); if (m.toast) hud.toast(m.toast, m.good ? 'good' : ''); } // (boost pads, big air, loops, the water park's ramps)
}
function handleEvents(f) {
  for (const e of f.ac.events) switch (e.type) {
    case 'msg': hud.toast(e.text, e.bad ? 'bad' : ''); if (e.bad) audio.play('warn'); break;
    case 'strain': audio.strain(f.ac.x, rig.mode === 'cockpit'); break;
    case 'landing': {
      const vs = e.vs; F?.callouts?.landing(vs); const ok = vs < 1.0 ? 'Butter! ' : vs < 2 ? 'Nice landing! ' : vs < 3.2 ? 'Firm landing. ' : 'Ouch! ';
      hud.toast(`${ok}${vs.toFixed(1)} m/s`, vs < 2 ? 'good' : ''); break;
    }
    case 'gear': audio.play('gear'); hud.toast(e.down ? 'Gear down' : 'Gear up'); break;
    case 'rocket': audio.play('rocket'); break;
    case 'debris': trackPartLost(f, e); addDebris(f, e.debris); break;
    case 'wreck': hud.center('CRASH!', 2500); break;
  }
}
// a piece of a vehicle, lying about from now on (kern/play.h moves them: in the same order there). mine: it has it already
function addDebris(f, d, mine = true) { f.debris.push(d); f.scene.add(d.group); if (!mine) f.play.piece(d); if (f.debris.length > 40) f.debris.shift().drop(); }

// ---------- on foot (#620): getting out of the vehicle, walking about, getting back in (walker.js) ----------
// stopped (on the ground, or a boat), in one piece enough to have a seat
function canGetOut(ac) { return !ac.dead && ac.v.length() < 1.5 && (ac.onGround || ac.isBoat); }
// where to get out, while stopped: looked for four times a second (exitSpot walks out round the vehicle), so the GET
// OUT button only shows when there's somewhere to step
function outSpot(f, dt) {
  if (!canGetOut(f.ac)) { f.spot = null; f.spotT = 0; return null; }
  if ((f.spotT = (f.spotT || 0) - dt) <= 0) { f.spotT = 0.25; f.spot = exitSpot(f.ac, f.env, f.world); }
  if (f.spot && !footHinted && f.t > 12) { footHinted = true; ui.hint(touchOn() ? 'Tap GET OUT to climb out and walk around!' : 'Press X to climb out and walk around!', 4500); } // (once a session: the first stop with somewhere to step)
  return f.spot;
}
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
    f.pilot = pilot; if (f.pilot) f.pilot.hidden = true; /* (Built.place shows whoever isn't hidden) */
    f.onFoot = true; f.camWas = rig.mode === 'cockpit' ? 'chase' : rig.mode; rig.onFoot(); f.stepPh = w.phase;
    controls.setVehicle('walk'); ctl.setVehicle('walk'); document.body.classList.add('onfoot'); hud.station(''); footHinted = true;
    ui.hint(touchOn() ? 'On foot! Stick to walk, push it all the way to run, JUMP to jump. GET IN next to your vehicle.' : 'On foot! W A S D to walk, Shift to run, Space to jump, X next to your vehicle to get back in.', 6000);
    bbox.log('foot', 'out'); analytics.capture('on_foot', { ...f.track, act: 'out', kind: f.kind });
  });
}
function getIn(f) {
  const ac = f.ac, w = f.walker; if (!f.onFoot || f.blink || !w || w.down || f.repairT > 0 || ac.dead) return;
  if (reach(ac, w.x) > WALK.reach) { hud.toast('Walk up to it to get in'); return; }
  blink(f, () => {
    f.onFoot = false; w.root.visible = false; if (f.pilot) f.pilot.hidden = false;
    controls.setVehicle(...f.ctlKind); ctl.setVehicle(f.ctlKind[0]); document.body.classList.remove('onfoot');
    rig.set(f.camWas || 'chase', ac); rig.fresh();
    bbox.log('foot', 'in'); analytics.capture('on_foot', { ...f.track, act: 'in', kind: f.kind, walked_m: Math.round(f.walked || 0) });
  });
}
// Repair (on foot): walk up to the vehicle while it's damaged and face it; REPAIR (R) and a moment's work with sparks
// and a ratchet puts it right (Aircraft.repair: the broken-off parts back on, dents and scorch gone)
const REPAIR_S = 1.6;
function canRepair(f) {
  const ac = f.ac, w = f.walker; if (!f.onFoot || !w || w.down || f.blink || f.repairT > 0 || !ac.damaged) return false;
  if (reach(ac, w.x) > WALK.reach) return false;
  const dx = ac.x.x - w.x.x, dz = ac.x.z - w.x.z, d = Math.hypot(dx, dz);
  return d < 0.5 || (-Math.sin(w.heading) * dx - Math.cos(w.heading) * dz) / d > 0.3; // (facing it: within ~70 degrees of its middle)
}
function startRepair(f) {
  if (!canRepair(f)) { if (f.onFoot && f.ac.damaged) hud.toast('Walk up to it and face it to repair'); else if (f.onFoot) hud.toast('Nothing to fix!'); return; }
  f.repairT = REPAIR_S; f.repairTick = 0; audio.play('rotate');
  bbox.log('foot', 'repair');
}
function stepRepair(f, dt) {
  const w = f.walker, ac = f.ac;
  if (ac.dead || !f.onFoot) { f.repairT = 0; return; }
  f.repairT -= dt; f.repairTick -= dt;
  const fx = -Math.sin(w.heading), fz = -Math.cos(w.heading);
  if (f.repairTick <= 0) { f.repairTick = 0.28; f.effects.sparks(_v.set(w.x.x + fx * 0.7, w.x.y + 0.9, w.x.z + fz * 0.7), ac.v, 6); audio.play(Math.random() < 0.5 ? 'rotate' : 'move'); }
  if (f.repairT > 0) return;
  f.repairT = 0;
  const back = ac.repair();
  for (let k = f.debris.length; k-- > 0;) if (!f.debris[k].parts.size) { f.debris[k].drop(); f.debris.splice(k, 1); f.play.drop(k); } // (debris whose every part went back on)
  ac.syncVisual?.(); audio.play('place'); if (/REPAIR|press R/.test($('#hint')?.textContent || '')) $('#hint').classList.remove('show'); /* (the repair hint, done with) */ hud.toast(back ? `All fixed! ${back} part${back > 1 ? 's' : ''} back on` : 'All fixed!', 'good');
  analytics.capture('on_foot', { ...f.track, act: 'repair', kind: f.kind, parts_back: back });
}
// a frame on foot: the stick turned from the camera's heading into the world, the walker stepped, footsteps
function stepWalker(f, c, dt) {
  if (f.repairT > 0) { c = {}; f.jump = false; } // (busy repairing: standing still)
  const w = f.walker, yaw = rig.walkYawNow(), fx = -Math.sin(yaw), fz = -Math.cos(yaw); // (the camera looks along -z at heading 0)
  const x0 = w.x.x, z0 = w.x.z, sx = c.walkX || 0, sy = c.walkY || 0; rig.walkSide = Math.hypot(sx, sy) > 0.05 ? Math.abs(sx) / Math.hypot(sx, sy) : 0;
  w.step(dt, { mx: fx * (c.walkY || 0) - fz * (c.walkX || 0), mz: fz * (c.walkY || 0) + fx * (c.walkX || 0), run: !!c.run, jump: !!f.jump }, f.env, f.world);
  f.jump = false; f.walked = (f.walked || 0) + Math.hypot(w.x.x - x0, w.x.z - z0);
  // a footstep each time a foot is planted (the gait's phase passing 0 and 0.5), and on landing
  const ph = w.phase, was = f.stepPh ?? ph; f.stepPh = ph;
  const crossed = w.onGround && w.speed > 0.4 && ((was < 0.5 && ph >= 0.5) || ph < was);
  if (crossed || (w.onGround && f.wasAir)) { const p = w.x.clone(); p.soft = /grass|sand|snow|dirt/.test(w.ground?.type || ''); audio.play('step', f.wasAir ? 1.4 : 0.5 + w.speed / 6, p); }
  f.wasAir = !w.onGround && w.air > 0.3;
}

// on foot, a part of the frame: the walker and who they run into; and whoever the vehicle does
function stepPeople(f, c, dt) {
  const { ac, world } = f; if (f.onFoot) stepWalker(f, c, dt); if (f.repairT > 0) stepRepair(f, dt);
  if (world.crowd?.people(dt, { ac: f.onFoot ? null : ac, walker: f.onFoot ? f.walker : null, env: f.env })) { // (people knocked over by the vehicle or the walker; the knocked ones' ragdolls: crowd.js)
    audio.play('impact', f.onFoot ? 0.15 : 0.3, (f.onFoot ? f.walker.x : ac.x).clone()); if (!f.onFoot) ac.v.multiplyScalar(0.99);
  }
}
// the traffic cars met on foot (#625: you're knocked over by one: vehicles.js; in the vehicle: kern/play.h)
function meetTraffic(f, dt) {
  if (!f.onFoot) return; const T = f.traffic.vehicles.contacts(dt, { ac: f.ac, walker: f.walker, env: f.env });
  if (T.bump > 1) { audio.play('impact', Math.min(0.6, 0.1 + T.bump / 40), f.ac.x.clone()); bbox.log('hit', `traffic car at ${T.bump.toFixed(1)} m/s`); }
  if (T.knocked) { audio.play('impact', 0.3, f.walker.x.clone()); rig.shake(0.3); bbox.log('foot', 'knocked over by a car'); }
}
function stepFlight(dtReal) {
  const f = F; if (!f || f.paused) { ctl.idle(); return; }
  const { ac, world, effects, traffic } = f;
  if (dtReal > 1 / 20) f.slowFrames = (f.slowFrames || 0) + 1; // (flight_end's slow_frames)
  f.worstMs = Math.max(f.worstMs || 0, dtReal * 1000); f.dtReal = dtReal;
  const c = ctl.step(dtReal); for (const a of ctl.acts) onAction(a); // (the pad's presses; the keys' come with the link's frame)
  const [L, M] = f.round.fly(dtReal, c, { foot: f.onFoot, high: world.towns.tall || world.destruct.tops, arm: world.pad?.armClear, warns: f.stallWarn, led: !!f.steer }, flightCam.position, f.cfgStart === 'pad' ? world.pad.deckY : NaN); f.steer?.(); // (dtReal: at most FRAME_MAX, frame(); steer: something else flies it, and nothing breaks: the diagnostics' route, gfxCompare.js, and the tests')
  ac.happened(L); const [dt, h, parts] = f.play.look().out; ac.seen(dt); // (dt: the game's time, slowed by slow motion; moved on in parts of h)
  for (let k = 1; k <= parts; k++) { stepPeople(f, c, h); meetTraffic(f, h); }
  played(f, [...L, ...M]); // (M: from meeting the traffic)
  bbox.step({ t: f.t, x: ac.x.x, y: ac.x.y, z: ac.x.z, speed: ac.v.length(), agl: ac.x.y - world.heightAt(ac.x.x, ac.x.z), ground: !!ac.onGround, parts: ac.alive().length, dead: !!ac.dead, level: perf.level, ms: dtReal * 1000 });
  handleEvents(f);
  net.update(dtReal, f, flightCam, settings.units);
  f.mission?.update(dt, ac, f.events);
  ac.events.length = 0;
  for (const e of f.events.splice(0)) {
    if (e.type === 'count') { audio.mission(e.n ? 'count' : 'go', e.n); hud.center(e.n ? `${e.n}` : 'GO!', 800); }
    if (e.type === 'ring') { audio.mission('checkpoint', e.n, e.total); hud.center(`${e.n} / ${e.total}`, 900); }
    if (e.type === 'raceDone') { audio.mission('win'); analytics.capture('mission_done', { ...f.track, mission: 'rings', seconds: +e.time.toFixed(1) }); const best = LS.get('best', {}); const key = `${f.cfg.location}:${hangar.design.name}`; const pb = !best[key] || e.time < best[key]; if (pb) { best[key] = e.time; LS.set('best', best); setTimeout(() => audio.mission('record'), 2600); } setTimeout(() => showEnd(`Course complete: ${e.time.toFixed(1)} s`, pb ? '<p class="good">New personal best!</p>' : `<p>Best: ${best[key].toFixed(1)} s</p>`), 1500); }
    if (e.type === 'landingDone') { analytics.capture('mission_done', { ...f.track, mission: 'landing', crashed: !!e.crashed, score: e.score, sink_ms: +e.vs.toFixed(2), on_runway: !!e.onRwy }); audio.mission(e.crashed || e.score < 300 ? 'fail' : e.score > 500 ? 'win' : 'ok'); const stars = '★'.repeat(Math.round(e.score / 200)) + '☆'.repeat(5 - Math.round(e.score / 200)); setTimeout(() => showEnd(e.crashed ? 'Crashed on landing' : `Landing score: ${e.score}`, e.crashed ? '' : `<p class="stars">${stars}</p><p>Sink rate ${e.vs.toFixed(1)} m/s · ${Math.abs(e.cl).toFixed(1)} m off centreline · ${Math.round(Math.abs(e.aim))} m ${e.aim > 0 ? 'short of' : 'past'} the aim point${e.onRwy ? '' : ' · missed the runway!'}</p>`), 800); }
    if (e.type === 'thunder') setTimeout(() => audio.play('thunder', e.power), e.delay * 1000);
    // buildings (destruction.js): crumble / splinter / glass on each blow, the collapse and the rubble settling (Audio.buildingHit / collapse)
    const near = e.type === 'building_hit' || e.type === 'collapse' ? Math.max(0, 1 - e.pos.distanceTo(flightCam.position) / 900) : 0; // (shake the camera only close by)
    if (e.type === 'building_hit' && f.t - (f.bldT ?? -1) > 0.2) { f.bldT = f.t; audio.buildingHit(e); rig.shake((0.4 + e.power) * near); }
    if (e.type === 'collapse') audio.collapse(e);
    if (e.type === 'collapse' && e.phase === 'start') { rig.shake(Math.min(2, 0.5 + e.size / 50) * near); if (e.size > 20 && near > 0.2) f.play.slow(1.6, 6); }
  }
  f.play.lay(f.debris); for (const B of new Set(f.debris.map((d) => d.built))) B?.lie(); // (the pieces drawn where they lie now)
  if (ac.smokeOn && !ac.dead && f.boatFx) for (const p of ac.parts) if (p.alive && p.smoke && p.d.cannon) f.boatFx.cannon(p); // (a fireboat's monitors squirt water)
  { const t = performance.now(), u = FB.used; traffic.stream(dt, effects, flightCam.position); const d = performance.now() - t; subOut += d; sub('f.traffic', d - (FB.used - u)); } // (a long frame's phases, diag.js: own time, the streamers inside (flora, the towns) not counted)
  world.destruct.stepped(effects, f.events); // falling buildings, debris, dust, fires
  // camera
  let focus = null;
  if (ac.dead || ac.wrecked) { const biggest = ac.dead ? f.debris.reduce((a, d) => (!a || d.mass > a.mass ? d : a), null) : null; focus = biggest ? biggest.x : null; if (rig.mode === 'cockpit') rig.set('orbit'); }
  if (f.onFoot) { rig.updateWalk(dtReal, f.walker, world, f.env, ac.dead ? null : ac); focus = null; }
  // the camera and all that goes by it: what the g does to the eyes, the air rushing past, the weather there, your lamps, what there is to hear, whether the flight is over (kern/round.h see; dt: the game time the vehicle just moved, which the chase camera follows over)
  const H = f.round.see(dtReal, dt, { focus, foot: f.onFoot, over: f.shownEnd || f.mission?.done === true, rush: !f.onFoot && ac.rocketK > 0.5 && (rig.mode === 'chase' || rig.mode === 'cockpit') });
  if (f.onFoot) ac.setCockpitView(null);
  else {
    ac.setCockpitView(rig.mode === 'cockpit' && !focus ? rig.curStation(ac) : null); // (a capsule seat switches its cabin on: stations.js)
  }
  controls.setExit(f.blink ? null : f.onFoot ? (!ac.dead && !f.walker.down && reach(ac, f.walker.x) < WALK.reach ? 'in' : null) : outSpot(f, dtReal) ? 'out' : null);
  { const can = canRepair(f); controls.setRepair(can); // (REPAIR: on foot, facing the damaged vehicle; the first time, a hint)
    if (can && !repairHinted) { repairHinted = true; ui.hint(touchOn() ? 'Your vehicle is damaged: tap REPAIR to fix it!' : 'Your vehicle is damaged: press R to fix it!', 4500); } }
  { const t = performance.now(), u = FB.used; world.update(dtReal, flightCam, rig.vel, f.events); const d = performance.now() - t; subOut += d; sub('f.world', d - (FB.used - u)); }
  cabinSun(world.lightDir, world.q.shadows && perf.level < 3, world.deckNight ?? 0); // cockpits: the sun or moon through the glass (cabinLight.js: baked when there are no shadow maps)
  // what there is to hear, and whether the flight is over (kern/play.h listen)
  const cockpit = rig.mode === 'cockpit' && !ac.dead && !f.onFoot; played(f, H);
  const S = f.play.sounds, over = f.play.ended; if (over) showEnd(over === 'pieces' ? 'Kaboom! It’s in pieces.' : over === 'crashed' ? 'Crashed!' : over === 'landing' ? 'Crash landing!' : 'Splashdown! Glub glub.');
  const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(flightCam.quaternion), camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(flightCam.quaternion);
  audio.update({ ...S, airspeed: ac.dead ? 0 : (ac.airspeed || 0), stall: ac.stalled && !ac.dead && f.stallWarn, cockpit, rain: world.rain.visible ? world.W.rain : 0, listener: { pos: flightCam.position, fwd: camFwd, up: camUp },
    amb: { loc: world.loc.id, night: world.night, day: !world.night && world.W.rain === 0, agl: f.play.agl, waterNear: f.play.water },
    g: ac.dead ? 0 : ac.g, acPos: ac.x, airDensity: ac.rho ?? 1.225, // (kg/m³: wind and engines could fade in thin air)
    music: ac.dead || ac.wrecked ? null : f.mission && !f.mission.done ? 'mission' : f.play.high ? 'cruise' : null }); // (the heroic one during a mission, a quiet one when cruising high, nothing near the ground or after a crash)
  f.worldSound?.update(f, flightCam.position, dtReal, net.players?.values(), cockpit);
  flightCam.userData.ladder = rig.mode === 'chase' || rig.mode === 'cockpit';
  hud.update(ac, world, f.mission, flightCam, net.markers());
  updateLive(ac, { dt: dtReal, cockpit, world, wheelV: S.wheelV, stallWarn: f.stallWarn, metric: settings.units === 'metric', traffic, net, rate: qualityTier() === 'low' || perf.level >= 2 ? 0.5 : perf.level >= 1 ? 0.75 : 1 }); // (rate: the screens redraw slower when frames are tight) // the cockpit's needles and lamps (liveDisplays.js: only ours, only seen from the cockpit)
  if (f.debug) $('#debug').textContent = `α ${(ac.alpha * 57.3).toFixed(1)}° g ${ac.g.toFixed(2)} V ${ac.airspeed?.toFixed(1)} m=${Math.round(ac.mass)} com=${ac.com.toArray().map((v) => v.toFixed(2))} w=${ac.w.toArray().map((v) => v.toFixed(2))}`;
  $('#debug').style.display = f.debug ? '' : 'none';
}

// Flying high: a toast (or a big moment) the first time each height is passed in a flight (kern/play.h heightsPassed: 15, 20, 30, 50, 80, 100 km)
const HEIGHTS = ['Above the weather, in the stratosphere!', 'The sky is getting darker…', 'You can see stars in the daytime!', 'Halfway to space!', 'Astronaut wings! (80 km)'];
function passed(f, k) {
  if (k < HEIGHTS.length) { hud.toast(HEIGHTS[k], k === 4 ? 'good' : ''); if (k >= 3) audio.play('ring'); return; }
  hud.center('SPACE!', 3500); hud.toast('You flew into space! Above the Kármán line, 100 km up', 'good');
  audio.mission('checkpoint', 12, 12); rig.shake(0.3); analytics.capture('space', { ...f.track, speed_kmh: Math.round(f.ac.v.length() * 3.6) });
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
function siteBusy(x, z, y, r) {
  if (!net.active) return false;
  for (const p of net.players.values()) { const s = p.buf.snaps.at(-1); if (s && Math.hypot(s.x.x - x, s.x.z - z) < r + 10 && Math.abs(s.x.y - y) < 40) return true; }
  return false;
}
// online: someone is already on the pad (or just above it): start from the runway instead
function padBusy(pad) {
  if (!net.active || !pad) return false;
  for (const p of net.players.values()) { const s = p.buf.snaps.at(-1); if (s && pad.axisDist(s.x.x, s.x.z) < 30 && s.x.y < pad.deckY + 40) return true; }
  return false;
}

// ---------- main loop ----------
let last = performance.now();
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
  if (state === 'flight' && F?.t0) { if (ms < 1000) { F.frames++; F.activeT += dt; } if (!F.paused && performance.now() - F.t0 > 8000 && ms < 1000) F.fpsLow = Math.min(F.fpsLow, perf.fps); F.maxLevel = Math.max(F.maxLevel, perf.level); if (net.count > F.playersMax) F.playersMax = net.count; }
  const fpsEl = document.getElementById('fps-meter');
  if (fpsEl) { fpsEl.style.display = settings.showFps && state === 'flight' ? '' : 'none'; if (settings.showFps) fpsEl.textContent = `${Math.round(perf.fps)} fps · ${Math.round(renderer.getPixelRatio() * 100)}% res${perf.level ? ' · lite ' + perf.level : ''}`; }
  if (state !== 'flight' && state !== 'hangar') return;
  if (fixedRes()) return; // (a fixed resolution: nothing changed for the frame rate, Settings > Resolution)
  if (perf.step(ms, performance.now(), { manual: settings.quality !== 'auto', tier: qualityTier(), steady })) applyQuality(); // (a chosen quality keeps all its content: only the resolution adapts)
}
// how a flight on Auto runs (autoQuality.js nextTier), and the quality the next one gets for it, kept on this device
function autoNote(f, dt, steady) {
  const A = (f.auto ??= { tier: qualityTier(), active: 0, bad: 0, full: 0, gpus: [], steady, n: 0 }); A.active += dt;
  if (perf.struggling(steady)) A.bad += dt; if (perf.scale >= 1 && perf.level === 0) A.full += dt;
  if (A.n++ % 15 === 0 && gfxCore.stats?.gpuMs > 0 && A.gpus.length < 4000) A.gpus.push(gfxCore.stats.gpuMs);
}
function autoNext(f) {
  const A = f.auto; if (!A || settings.quality !== 'auto' || A.tier !== autoTier) return;
  const g = A.gpus.sort((a, b) => a - b), t = nextTier({ ...A, gpu: g.length > 20 ? g[g.length >> 1] : null });
  if (t === autoTier) return;
  LS.set('autoQuality', { v: AUTO_V, tier: t }); analytics.capture('auto_quality', { from: autoTier, to: t, active_s: Math.round(A.active), bad_s: Math.round(A.bad), gpu_ms: g.length ? +g[g.length >> 1].toFixed(1) : null });
  autoTier = t; perf.scale = 1; perf.level = 0;
}
const _sun = new THREE.Vector2();
// tests (tools/test, __sky.fixedDt): the game time each drawn frame steps, instead of the frame's own time, so what a
// test's drawn frames do is the same on any machine (null in play: always)
let testDt = null;
let subOut = 0; // (this frame's World.update and traffic ms, the step's own time without them: frameBudget.js sub)
function frame(now) {
  requestAnimationFrame(frame);
  // (Settings > Frame pacing: in a flight, this rAF let go while the GPU is behind; its time carries over to the next frame, pacer.js)
  const flying = state === 'flight' && !!F && !F.warm && !F.paused, t = performance.now();
  if (!pacer.tick(now, t, flying)) return;
  controls.poll(); link.frame(); controls.draw(); // (what the page heard goes over before the game's frame: kern/border.h)
  diag.frameBegin(now); // (the frame timeline, before the frame's JS: diag.js, #469)
  const raw = now - last, dt = Math.min(FRAME_MAX, raw / 1000), drawnMs = drawnInterval(last); last = now;
  if (flying) pacer.begin(now, t, raw); else pacer.reset();
  governPerf(dt, drawnMs);
  if (state !== prevState) { if (state === 'hangar') hperf.arm(); else { hperf.stop(false); hangarRes(false); hangarDrewLast = false; } prevState = state; } // (a hangar visit: its own windows; the canvas back to its size)
  if (state === 'hangar') hperf.frame(raw, hangarDrew && drew.last, fstat); hangarDrew = false; /* (G1: a frame the core skipped drew nothing) */
  if (state === 'flight' && F) { if (F.perfRec) { if (drawnMs != null) perfFrame(F, drawnMs); else if (!F.paused && !document.hidden) F.perfRec.undrawn++; } else if (F.steadyAt != null && F.t >= F.steadyAt) { F.steadyAt = null; F.perfRec = newPerfRec(lastStart, 'steady'); } }
  const js0 = performance.now();
  frameBegin(); // (the frame's one streaming budget, #406: frameBudget.js)
  const hid = F?.warm; try { frameBody(dt); } finally { fstat.js = performance.now() - js0; if (hid?.n > 0 && hid.rec) hiddenFrame(hid, js0); fstat.calls = gfxCore.stats?.draws ?? 0; fstat.tris = gfxCore.stats?.triangles ?? 0; frameEnd(fstat.js); fstat.st = FB.frame.used; fstat.share = FB.frame.share; diag.frameDone(fstat); drew.last = !gfxCore.stats || gfxCore.stats.rendered !== 0; if (!drew.last) pacer.undrawn(); }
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
      const warm = F.warm; if (warm) warm.n++;
      diag.poll(); const rd0 = performance.now(); sub('f.prep', rd0 - tPr); diag.gpuBegin(); gfxCore.frame(flightCam, { scene: F.scene, background: F.scene.background, fog: F.scene.fog, view: 'flight', flight: F, look: post }); /* (look: the grade's numbers, which the core's post-processing takes above Low: src/gfx/quality.js POST) */ diag.gpuEnd(); fstat.rd = performance.now() - rd0; diag.afterRender(); pacer.submit();
      if (warm?.n === 1) mark(warm.rec, 'frame');
      if (F.wantShot) { F.wantShot = false; report(grabShot()); } // (🐞: a WebGL canvas can only be read straight after it's drawn)
      if (!F.warm && F.world.later?.length) { FB.later = grant('later', 6); F.world.later.shift()(); spent('later'); FB.later = 6; } // (what the World left till after the start: one job a frame)
      if (warm?.n === 1) { warm.t = performance.now(); mark(warm.rec, 'effects'); }
      // ...the loading screen held until the ground photos have arrived (their upload, and the rock impostors' re-capture, would hitch), and the street cars' models (startFlight loads them first, so this is a safety net)
      else if (warm) { const lp = F.world.layout?.progress() ?? 1, early = runEarly(F.world, warm); if (!warm.settle) { warm.settle = true; loadBar.phase('settle', null, () => (F?.world.layout?.progress() ?? 1) * 0.8); /* (the layout's chunks round the start; the textures and cars after it on time) */ } const sp = F.spawn.x, LY = F.world.layout, under = !F.reseat || LY.readyIn(sp.x - 2, sp.z - 2, sp.x + 2, sp.z + 2); /* (a start on the ground: the layout's chunk under it in, reseat) */
        const wait = (F.world.waitingOn ? F.world.waitingOn() : F.world.loaded?.() === false ? 'world' : null) || (!F.traffic.vehicles.ready ? 'cars' : !under ? 'under' : early ? 'early' : gfxCore.warming ? 'paint' : null), ok = !wait; loadBar.text(wait === 'paint' ? `${SETTLING.paint} ${gfxCore.warmLine}` : SETTLING[wait] ?? SETTLING.world); /* (paint: the core's warm-up, #642 D1: every output the flight's layers declare drawn once) */ if (wait && warm.rec) { (warm.rec.wait ||= {})[wait] = performance.now(); warm.rec.waitNow = wait; warm.rec.lp = lp; } const late = performance.now() - warm.t; if (ok || (late > (!under ? 15000 : early ? 12000 : lp < 1 ? 4000 : 3000) && (!gfxCore.warming || late > 60000))) { /* (#642 D1: a give-up on the rest still waits for the core's warm-up, up to 60 s) */ F.warm = null; gfxCore.loading(false); if (F.world.early?.length) F.world.later.unshift(...F.world.early.splice(0)); /* (gave up: the rest after the start) */ if (F.reseat?.()) { F.ac.syncVisual?.(); F.spawn = { x: F.ac.x.clone(), q: F.ac.q.clone() }; F.spawnPose = { x: F.ac.x.toArray(), q: F.ac.q.toArray(), v: F.ac.v.toArray() }; } loadBar.done(); $('#loading').classList.remove('show'); flightReady(F, warm.n, ok); } }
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
window.addEventListener('resize', onResize);
touchAndScroll(canvas); // (no long-press menus; the side panels' scroll handles: page/scroll.js)
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'flight' && F && !F.paused) togglePause(true); });
// Android app back button (native/android MainActivity calls this): close a dismissable dialog; in flight, open the
// pause menu or resume from it; in the hangar, act like Escape. Never quits the app. Unused in the browser.
window.skywrightBack = () => {
  const m = $('#modal-root .modal');
  if (m && !m.classList.contains('sticky')) { $('#modal-root .modal-bg').dispatchEvent(new Event('pointerdown')); return; }
  if (state === 'tunnel') { tunnel?.exit('back'); return; }
  if (state === 'flight' && F) { if (!m) togglePause(true); else if (F.paused) togglePause(false); return; }
  if (!m) dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
};

// Draw the palette's missing part pictures a few at a time while the hangar is open (the shown category first), then
// keep them for the next visit. On a tablet each picture is a few tens of ms, so they appear over a few seconds.
async function drawPartThumbs() {
  await bakedThumbs;
  const todo = Object.keys(PARTS).filter((id) => !(id in thumbs));
  if (!todo.length) return;
  const drawer = thumbnailDrawer(96, gfxCore); // (drawn by the render core, an answer a frame or two later, #642 H1)
  const later = (f, ms) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: ms }) : setTimeout(f, 16));
  const step = () => {
    if (state !== 'hangar') { setTimeout(step, 1000); return; } // not during a flight or the wind tunnel
    // not while the sounds are decoding either: with software WebGL (CI) each picture is heavy CPU work, and drawing them
    // alongside the 131 clips' decode made the clips take 27-35 s instead of ~10 (#180). (Deployed builds have them baked.)
    if (audio.samplesLoading) { setTimeout(step, 300); return; }
    const t0 = performance.now();
    do {
      const i = Math.max(0, todo.findIndex((id) => PARTS[id].cat === page.activeCat)), id = todo.splice(i, 1)[0];
      const show = (u) => { thumbs[id] = u || ''; const img = document.querySelector(`#part-list .part-card[data-id="${id}"] img`); if (img && thumbs[id]) img.src = thumbs[id]; };
      let r = null; try { r = drawer.draw(id); } catch (e) { console.warn('part picture failed', id, e); r = ''; }
      if (r?.then) { r.then(show, (e) => { console.warn('part picture failed', id, e); show(''); }).then(() => (todo.length ? later(step, 50) : done())); return; } /* (the core's: one at a time) */
      show(r);
    } while (todo.length && performance.now() - t0 < 10);
    if (todo.length) { later(step, 2000); return; } // (idle time first: a forced step only after 2 s)
    done();
  };
  const done = () => {
    drawer.dispose();
    if (COMMIT !== 'dev') LS.set('partThumbs', { key: THUMB_KEY, pics: Object.fromEntries(Object.entries(thumbs).filter(([id]) => !(id in baked))) });
  };
  later(step, 200);
}

// ---------- boot ----------
function gpuName() { try { const gl = gpuGL(), x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : null; } catch { return null; } }
// The splash's progress bar: index.html fills the first part while the code downloads; each step here sets where the
// bar will be when it's done and lets it glide there (a compositor animation, so it keeps moving while a step blocks
// the page), sized from how long that step took last time on this device.
const bootBar = { el: document.querySelector('#splash .boot-bar i'), msg: document.querySelector('#splash .boot-msg'), times: LS.get('bootTimes', {}), t: 0, step: null };
async function bootStep(name, msg, to, guessMs) {
  const now = performance.now(), b = bootBar;
  if (b.step) b.times[b.step] = Math.round(now - b.t);
  b.step = name; b.t = now;
  if (!b.el) return;
  if (b.msg) b.msg.textContent = msg;
  b.el.dataset.boot = '1'; // (index.html's download progress stops moving it)
  b.el.style.transition = `transform ${b.times[name] || guessMs}ms cubic-bezier(.2,.6,.4,1)`;
  b.el.style.transform = `scaleX(${to})`;
  await new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0))); // paint first
}
// Everything under assets/ and tex/ downloaded before the hangar opens (src/predownload.js: the owner's call, so no flight
// fetches mid-air): the bar from where the code's download left it (0.3) to 0.8 by the bytes in, with the MB on the line
// under it. A local server has no manifest: nothing downloaded up front.
async function downloadStep() {
  const b = bootBar, size = (v, T) => (T < 1e6 ? `${Math.max(1, Math.round(v / 1e3))} kB` : `${(v / 1e6).toFixed(T < 1e7 ? 1 : 0)} MB`); let shown = false, last = 0; // (kB for a small update)
  const r = await predownload((done, total, n, N) => {
    if (!total || !b.el) return; const now = performance.now(); if (shown && now - last < 100 && done < total) return; last = now; // (10 updates a second)
    if (!shown) { shown = true; b.el.dataset.boot = '1'; b.el.style.transition = 'transform 120ms linear'; }
    b.el.style.transform = `scaleX(${0.3 + 0.5 * Math.min(1, done / total)})`;
    if (b.msg) b.msg.textContent = `Downloading the world… ${size(done, total).replace(/ (kB|MB)$/, '')} of ${size(total, total)}`;
  });
  if (r.failed && b.msg) { b.msg.textContent = `${r.failed} file${r.failed > 1 ? 's' : ''} didn't download: they'll load when needed`; await new Promise((res) => setTimeout(res, 1500)); }
  return r;
}
async function boot() {
  onResize();
  if (VIEWER) return bootViewer();
  const saved = LS.get('current', null);
  const dl = await downloadStep().catch((e) => { console.warn('predownload', e); return null; });
  dlState = !dl ? 'error' : dl.none ? 'none' : dl.failed ? 'failed:' + dl.failed : dl.total ? 'downloaded' : 'current'; // (flight_ready load_dl, #469)
  await bootStep('vehicle', 'Building your vehicle…', 0.85, 3000);
  await picturesReady(saved && saved.parts?.length ? saved : presets[0]);
  await Promise.race([lent, gfxCore.ready]); /* (the render core's memory, which the game's module lives in: lentK.js; ready: no core) */
  await openLink();
  hangar.setQuality(qualityTier());
  hangar.load(saved && saved.parts?.length ? saved : presets[0]);
  const ready = hangarReady(); // (lit and compiled while the menus are built)
  await bootStep('hangar', 'Opening the hangar…', 1, 800);
  buildPalette(); renderInspector();
  await ready;
  hangar.activate(true, { rebuild: false });
  requestAnimationFrame(frame);
  await bootStep('paint', 'Getting the paint ready…', 1, 1500); await gfxCore.settle(); gfxCore.loading(false); /* (#642 D1: the hangar's outputs warm-drawn under the splash) */
  bootBar.times[bootBar.step] = Math.round(performance.now() - bootBar.t); LS.set('bootTimes', bootBar.times);
  $('#splash').classList.add('hide');
  prewarmAtlas(wallPx(qualityTier())); preloadFoliage(); // flight textures (5.8 MB on a first visit): once the hangar's own are in, not competing with them
  setTimeout(() => $('#splash').remove(), 900);
  setTimeout(drawPartThumbs, 1200); // after the splash has faded
  setTimeout(prewarmWorld, 2500);
  maybeShowWhatsNew();
  analytics.open({ isolated: !!globalThis.crossOriginIsolated, quality: settings.quality, units: settings.units, control_mode: settings.controlMode, saved_planes: LS.get('designs', []).length, gpu: gpuName() });
  if (dl && !dl.none && dl.total) analytics.capture('app_download', { files: dl.files, mb: +(dl.bytes / 1e6).toFixed(1), total_mb: +(dl.total / 1e6).toFixed(1), seconds: +(dl.ms / 1000).toFixed(1), failed: dl.failed, mbps: dl.ms ? +((dl.bytes * 8) / 1e3 / dl.ms).toFixed(1) : null }); // (what the launch downloaded: src/predownload.js)
  document.addEventListener('pointerdown', () => { audio.init(); if (state === 'hangar') audio.music(true); }, { once: true });
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !location.hostname.match(/^(localhost|127\.)/)) {
    // The service worker is for offline play; updates are driven by autoCheckUpdate (see above).
    navigator.serviceWorker.addEventListener('controllerchange', autoCheckUpdate);
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (location.protocol !== 'file:') {
    setTimeout(autoCheckUpdate, 3000);
    setInterval(autoCheckUpdate, 60 * 1000);
    document.addEventListener('visibilitychange', autoCheckUpdate);
    addEventListener('online', autoCheckUpdate);
    addEventListener('focus', autoCheckUpdate);
  }
  exposeSky();
  // The render core died (gfx/mode.js core.onDead: it did not start, a WebAssembly trap or a failed Filament
  // precondition, #642): the picture would stay frozen. One analytics event with what the core was last sent, then the
  // page restarted; FAIL_LIMIT deaths in a row (gfx/mode.js: a good minute ends the row) or no WebGL 2 at all: no
  // restart by itself, which could go round for ever, but a page that says so with a Try again button.
  gfxCore.onDead = (d) => {
    const n = failsNow().n || 0, stop = n >= FAIL_LIMIT || !gfxCore.gl;
    analytics.capture('render_core_dead', { message: d.message, layer: d.tag || null, frame: d.frame, view: state, fails: n, stopped: stop, quality_tier: qualityTier(), gpu: gpuStr, records: d.records.slice(-12).map((r) => r.op + (r.tag ? '@' + r.tag : '')).join(' ') });
    analytics.flush(true);
    if (stop) { graphicsStopped(!!gfxCore.gl); return; }
    ui.hint('The graphics stopped working: restarting', 8000);
    setTimeout(() => location.reload(), 4000);
  };
  if (gfxCore.dead) gfxCore.onDead(gfxCore.dead); /* (one that died while the game booted) */
  /* (#642 readiness: the WebGL context lost and given back (a GPU reset, the tablet's driver after a long time in the
     background): the core cannot draw on the new context (mode.js), so the picture would stay frozen. The game is
     started again: not a fault of the core) */
  gfxCore.onContextRestored = () => { ui.hint('The graphics were reset: restarting', 6000); setTimeout(() => location.reload(), 1500); };
  if (gfxCore.contextRestored) gfxCore.onContextRestored();
  /* (the launch record, mode.js: a session that is up and has run 60 s, or ends well, ends the row of failed ones) */
  setTimeout(() => gfxCore.alive(), 60000); addEventListener('pagehide', () => gfxCore.alive());
  // the renderer diagnostics (#642 G1, Settings > Developer): its module loaded only while a run is on (its record in
  // localStorage), to run the next pass, put the settings back after a run that stopped, or show the results
  window.__sky.compare = { begin: (o) => import('./gfxCompare.js').then((x) => x.begin(compareApi(), o)), result: () => import('./gfxCompare.js').then((x) => { try { const st = JSON.parse(localStorage.getItem('skywright.gfxCompare') || 'null'); return st && x.result(st); } catch { return null; } }) };
  try { if (localStorage.getItem('skywright.gfxCompare')) import('./gfxCompare.js').then((x) => x.resume(compareApi())).catch((e) => console.error('renderer diagnostics', e)); } catch { /* (no storage) */ }
}
const compareApi = () => ({ state: () => state, hint: (t) => ui.hint(t, 4000), paceMode });
// The graphics can't run here (onDead above): said over everything, the splash and a loading screen too
function graphicsStopped(webgl2) {
  const el = document.createElement('div'); el.id = 'gfx-stopped';
  el.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:#0d1b2a;color:#fff;padding:24px;text-align:center';
  el.innerHTML = `<div style="max-width:460px"><h2>The 3D graphics won’t start</h2><p>${webgl2 ? 'Skywright tried a few times and the graphics kept stopping. Closing other tabs and apps often helps.' : 'Skywright needs WebGL 2, and this browser doesn’t have it or has it turned off. Updating the browser, or using Chrome, usually fixes it.'} Your planes are safe.</p><button class="primary" style="font-size:18px;padding:12px 28px">Try again</button></div>`;
  el.querySelector('button').addEventListener('click', () => location.reload()); document.body.appendChild(el);
}
// The hangar under the splash, as its first frame will draw it: its textures and props in (up to 3 s: a slow first
// download shows it without them, as before) and the lighting baked from them
async function hangarReady() {
  const env = hangar.env, t0 = performance.now();
  while (env.loading && performance.now() - t0 < 3000) await new Promise((r) => setTimeout(r, 30));
  if (env.loading || !env.tier) return;
  hangar.needsRender = true;
}
// ?viewer (src/viewer.js): no hangar, menus or update checks; the place's World starts loading as soon as the code is in
async function bootViewer() {
  $('#hangar-ui').style.display = 'none';
  prewarmAtlas(wallPx(qualityTier())); preloadFoliage();
  exposeSky();
  await Promise.race([lent, gfxCore.ready]); /* (as in boot: the memory the game's module lives in) */
  await openLink();
  const v = await import('./viewer.js'), on = v.start(window.__sky); // (start calls startFlight before it first waits: state is 'loading' before the first frame, so no hangar frame is ever drawn)
  on.catch((e) => console.error('viewer:', e));
  requestAnimationFrame(frame);
  $('#splash').remove();
}
function exposeSky() {
  window.__sky = { applyQuality, THREE, PARTS, Aircraft, REALISM, analyze, audio, post, renderer, gfx: { renderer: RENDERER, misses: gfxMisses, core: gfxCore }, get perf() { return perf; }, hangar, get F() { return F; }, startFlight, endFlight, restartFlight, get kept() { return kept; }, get lastStart() { return lastStart; }, get lastPerf() { return lastPerf; }, hperf, diag, pacer,
    // tests (tools/test): advance(s) steps the flight s seconds at a fixed dt with no rendering (physics, world, effects,
    // traffic, missions: everything stepFlight does), ~50x faster than waiting for frames. Streaming that works to a
    // time budget per frame in play (terrain tiles, far field, flora, roads, city blocks, map tiles, geodata) gets a
    // fixed amount of work per step here instead, and debounces in game time (stepClock.js): what a stepped test
    // streams is the same on any machine. It still streams over time: let it settle first when a check depends on it.
    // swapVehicle(design): fly another vehicle in the same World (a restart with a new design, so the World is kept);
    // wait for F.t > 0 afterwards.
    advance(seconds, dt = 1 / 60) { stepping(() => { for (let n = Math.round(seconds / dt); n > 0 && F && !F.paused && !F.warm?.pending; n--) { stepTick(dt); stepFlight(dt); } }); return F?.t ?? 0; },
    swapVehicle(design) { hangar.load(design); if (F) restartFlight(); },
    // fixedDt: the game seconds each drawn frame steps the flight (tests: deterministic drawn frames); null: the frame's
    // own time, as in play
    get fixedDt() { return testDt; }, set fixedDt(v) { testDt = v > 0 ? v : null; }, get tunnel() { return tunnel; }, gvis, openTunnel, closeTunnel, net, presets, settings, flightCfg, controls: ctl, rig, analytics, hud, onAction };
}
boot();

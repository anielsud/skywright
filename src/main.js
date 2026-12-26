import './threeFast.js'; // (three's per-vertex helpers, fast: before anything builds a geometry)
import { predownload, restLater } from './predownload.js';
import * as THREE from 'three';
import { installStaticMatrices } from './staticMatrix.js';
import { PARTS } from './parts.js';
import { makePresets, cloneDesign, analyze, encodeDesign, decodeDesign } from './design.js';
import { Hangar } from './hangar.js';
import { thumbnailDrawer } from './partPictures.js';
import { HangarPerf } from './hangarPerf.js';
import { prewarmAtlas, wallPx } from './buildings.js';
import { preloadFoliage } from './flora.js';
import { Aircraft, REALISM } from './aircraft.js';
import { LOCATIONS } from './world.js';
import { picturesReady } from './pictures.js';
import { POOL } from './pool.js';
import { Diag } from './diag.js';
import { Pacer, PACE_MODES } from './pacer.js';
import { Sounds } from './soundK.js';
import { link } from './link.js';
import { RunK, TIERS } from './runK.js';
import { collectGpu } from './making.js';
import { Audio, MIX_DEFAULTS, OLD_MIX_DEFAULTS } from './audio.js';
import { Controls, ACTS } from './controls.js';
import { ControlsK } from './controlsK.js';
import { Yard } from './yard.js';
import { HUD } from './hud.js';
import { CameraRig } from './cameras.js';
import { ROCK_RELIEF } from './shaders.js';
import { CLIFF } from './layout/cliff.js';
import { Look } from './look.js';
import { VERSION, COMMIT } from './version.js';
import { Net } from './net.js';
import { PeersK } from './peersK.js';
import { stepping, stepTick } from './stepClock.js';
import { Analytics } from './analytics.js';
import { LogK } from './logK.js';
import { flightLog } from './page/flightLog.js';
import { designSummary } from './buildStats.js';
import { gpuFamily } from './startStats.js';
import { WindTunnel } from './windTunnel.js';
import { tunnelPage } from './page/tunnelPage.js';
import { Stage } from './place.js';
import { GVision } from './gvision.js';
import { GSight } from './sightK.js';
import { ReadoutsK } from './readoutsK.js';
import { FAR_ON } from './farCity.js';
import { CANOPY_ON } from './farCanopy.js';
import { LoadBar, expected } from './loadBar.js';
import { RENDERER, failsNow, makeRenderer, core as gfxCore, FAIL_LIMIT } from './gfx/mode.js';
import { lent } from './lentK.js';
import { MISSES as gfxMisses } from './gfx/nullRenderer.js';
import { initThumbs } from './thumbs.js';
import { $, ui } from './page/ui.js';
import { hangarPage } from './page/hangarPage.js';
import { flightSetup } from './page/flightSetup.js';
import { updates } from './page/updates.js';
import { settingsPage } from './page/settingsPage.js';
import { flightPage, remembered } from './page/flightPage.js';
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
// what the game keeps about a flight, for its statistics and 🐞 reports (kern/logbook.h, logK.js)
const logbook = new LogK({ crossing: () => run.inside, get perf() { return run.perf; }, get diag() { return diag; }, get pacer() { return pacer; }, get settings() { return settings; }, get renderer() { return RENDERER; }, get msaa() { return MSAA; },
  farCity: () => FAR_ON.on, canvas: () => renderer.domElement, cockpit: () => rig.mode === 'cockpit', battery: () => batteryInfo(), hidden: () => document.hidden, now: () => performance.now() });
addEventListener('error', (e) => logbook.log('js_error', `${e.message} @${String(e.filename || '').split('/').pop()}:${e.lineno}`));
addEventListener('unhandledrejection', (e) => logbook.log('js_error', String(e.reason?.message || e.reason)));
for (const k of ['error', 'warn']) { const o = console[k]; console[k] = (...a) => { try { logbook.log('console_' + k, a.map((x) => (x instanceof Error ? x.message : typeof x === 'object' ? '[obj]' : String(x))).join(' ')); } catch { /* never break logging */ } o.apply(console, a); }; }
if ((settings.v || 1) < 2) { settings.quality = 'auto'; settings.v = 2; LS.set('settings', settings); } // move everyone onto adaptive quality once
if ((settings.v || 1) < 3) { if (settings.pacing === 'off') settings.pacing = 'auto'; settings.v = 3; LS.set('settings', settings); } // frame pacing Off was only the default (1.362-1.363): move it to Auto once; an explicit Smooth/Steady stays
// 'auto' = medium features on tablets / high on desktops (Ultra is opt-in for now) (set once the renderer
// exists), plus resolution and effects that adapt to the frame rate
let firstTier = isTouch ? 'medium' : 'high'; // (then as this device's last flight on Auto came to: kern/run.h Sortie::better)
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
// Auto starts at High on a computer, Medium on a touch device, then follows how the device's flights ran (kern/run.h Govern::next)
const gpuStr = (() => { try { const gl = gpuGL(), ext = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { return ''; } })();
firstTier = remembered(LS.get('autoQuality', null), firstTier);
// Ultra also supersamples a little on 1x screens (1.5x internal resolution) and renders at 2x on high-DPI ones
// Render resolution: richness over pixels. High/Ultra render at most 1.25x (not the full 2x of a Retina screen: 2x
// was ~2.4x slower for little visible gain) and a contrast-adaptive sharpen restores crispness; the frame-rate
// governor then scales resolution (never content) on every setting.
// Settings > Resolution (#469): 'auto' as above, or fixed: a share of the screen's own pixels, kept as it is, so a flight at one resolution can be compared with another (all of it: kern/run.h wanted)
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25)); // (till the game has been told the settings)
const post = new Look(); // (the picture's look, as numbers the core's layers read: look.js)

// mixer: the old single linear 'volume' setting is dropped (its scale meant something else); start from the new defaults
if (!settings.mix || Object.keys(OLD_MIX_DEFAULTS).every((k) => settings.mix[k] === OLD_MIX_DEFAULTS[k])) settings.mix = { ...MIX_DEFAULTS }; delete settings.volume;
const audio = new Audio(); audio.setMix(settings.mix); audio.callouts = settings.callouts; const sounds = new Sounds(); // (audio: the page's nodes; sounds: what the game tells the mixer, kern/sound.h)
const presets = makePresets();

// ---------- hangar ----------
// (?viewer, the developer viewer, tools/viewer/README.md: straight into a place, so no hangar built, drawn or shown: a
// stand-in holding only what a flight asks of it (bootViewer))
const VIEWER = typeof location !== 'undefined' && /[?&]viewer(=|&|$)/.test(location.search);
const hangar = VIEWER ? { design: { name: 'My Vehicle', parts: [] }, stats: null, scene: new Stage(), camera: new THREE.PerspectiveCamera(), canUndo: false, canRedo: false, onChange() {},
  load(d) { this.design = cloneDesign(d); this.stats = analyze(this.design); }, activate() {}, update() { return false; }, setQuality() {}, resize() {} } : new Hangar(renderer);
const yard = VIEWER ? hangar : new Yard(renderer.domElement); // (the page's hold on it, over the link: yard.js; hangar: the game's side)
const toHangar = () => { yard.hour(LS.get('flight', {})?.time); link.frame(); }; // (the light it's come back to in: the time of day last flown at)
// hangar_perf (hangarPerf.js, #469): the hangar's frame rate as this device draws it, a window per touch (two a visit)
const hperf = new HangarPerf({ diag, capture: (n, p) => analytics.capture(n, p), ctx: () => {
  const c = renderer.domElement;
  return { quality: settings.quality, quality_tier: run.tier, res_setting: String(settings.resolution), res_scale: +perf.scale.toFixed(2), perf_level: perf.level, canvas_w: Math.round(c.width * run.n.full / renderer.getPixelRatio()), canvas_h: Math.round(c.height * run.n.full / renderer.getPixelRatio()), // (full size: kern/run.h hangar)
    dpr: +devicePixelRatio.toFixed(2), msaa: MSAA, aa: aaMode(), touch: isTouch, gpu: (gpuFam ??= gpuFamily(gpuGL())), cpu_cores: navigator.hardwareConcurrency || null,
    parts: hangar.design.parts.length, batched: true, batch_draws: hangar.built?.batch.batches.length ?? null, batch_meshes: hangar.built?.rows.length ?? null, ...batteryInfo() };
} });
hangar.onRebuilt = (ms, kind, info) => hperf.rebuild(ms, kind, info); hperf.editing = () => !!hangar.holding;
for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, (e) => { if (run.state === 'hangar') hperf.poke(e.type); }, { capture: true, passive: true });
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
const page = hangarPage({ hangar: yard, LS, settings, isTouch, audio, analytics, presets, thumbs: () => thumbs, state: () => run.state,
  flightModal: () => flightModal(), settingsModal: () => settingsModal(), helpModal: () => helpModal(), openTunnel: () => { toHangar(); audio.init(); link.do('run.tunnel', 1); link.frame(); } });
const { buildPalette, renderInspector, buildStats, planeLabel, planeKind } = page;

// ---------- flight ----------
const hud = new HUD($('#hud'));
const gsight = new GSight(), gvis = new GVision($('#flight-ui')); // the grey / red haze of heavy g in the cockpit view (sightK.js; drawn: gvision.js)
let readouts = null; // (kern/readouts.h: made once the link is open)
const onAction = (a) => { audio.init(); fly.act([...ACTS, 'report'].indexOf(a)); }; // (a button's press; a key's the game has already: it's told so sound can start)
const controls = new Controls($('#touch-root'), onAction, { wake: () => audio.init(), pressed: () => audio.init() });
const ctl = new ControlsK(); // (the game's side of them)
controls.invert = settings.invert; controls.setMode(settings.controlMode);
const flightCam = new THREE.PerspectiveCamera(60, 1, 0.2, 60000);
const rig = new CameraRig(flightCam, ctl.look()); controls.view(canvas);
const net = new Net({ hud, audio: sounds, LS, design: () => encodeDesign(yard.design), partsOf: (code) => decodeDesign(code).parts.length, placeName: (l) => LOCATIONS[l]?.name, getCfg: () => flightCfg });
net.game = new PeersK(net, { hud, audio: sounds, addDebris: (f, d) => f.play.piece(d) }); // (the other players' vehicles)
$('#hud').addEventListener('click', (e) => { if (e.target.id === 'h-cam') onAction('camera'); if (e.target.id === 'h-pause') onAction('pause'); if (e.target.id === 'h-bug') onAction('report'); });
window.addEventListener('keydown', (e) => { if (e.key === 'F8' && run.state === 'flight') { e.preventDefault(); onAction('report'); } });

// ---------- the run of the game (kern/run.h): the game's side of it, and the page's ----------
const touchOn = () => settings.touch === 'on' || (settings.touch === 'auto' && isTouch);
let gpuFam = null, tunnel = null;
// what a record of a flight's start says of the device and the settings
const facts = () => ({ touch: isTouch, dpr: +devicePixelRatio.toFixed(2), msaa: MSAA, aa: aaMode(), far_city: FAR_ON.on, rock_relief: String(settings.rockRelief), cliff_detail: String(settings.cliffDetail), threads: POOL, threads_setting: String(settings.threads), res_setting: String(settings.resolution), cpu_cores: navigator.hardwareConcurrency || null, ...batteryInfo(), gpu: (gpuFam ??= gpuFamily(gpuGL())) });
const run = new RunK({ link, LS, settings, renderer, name: RENDERER, core: gfxCore, hangar, hperf, presets, diag, pacer, logbook, sounds, audio, net, rig, cam: flightCam, post, gsight, readouts: () => readouts, ctl, isTouch, planeLabel, planeKind, facts,
  built: () => buildStats.take(), base: () => buildStats.base, dl: () => dlState, firstTier: () => (settings.quality === 'auto' ? firstTier : settings.quality), view: () => [window.innerWidth, window.innerHeight], tellHow: () => tellHow(),
  stepped: () => { controls.draw(); fly.draw(); hud.draw(); gvis.draw(link.P.readouts.look); }, tunnel: (on) => (on ? openTunnel() : closeTunnel()), tunnelFrame: (dt) => tunnel?.frame(dt) });
const { perf } = run, qualityTier = () => run.tier, applyQuality = () => { tellHow(); link.frame(); };
// the door to the game, and the controls behind it (once the render core's memory is there: its module lives in it)
async function openLink() { await link.open(); ctl.open(); logbook.open(); sounds.open(link.way); run.open(link.way); audio.attach(link); controls.ready(); link.do('run.first', TIERS.indexOf(firstTier)); tellHow(); link.frame(); if (!VIEWER) { hangar.open(link.way); yard.open(LS.get('flight', {})?.time); link.frame(); } readouts = new ReadoutsK(); }
// the page's other screens (page/*.js)
const { flightModal } = flightSetup({ hangar: yard, LS, flightCfg, audio, hud, net, startFlight: (cfg) => { if (!VIEWER) toHangar(); fly.start({ ...flightCfg, ...cfg }, yard.design.name); } });
const upd = updates({ hangar: yard, LS, settings, audio, net, MSAA, returningPlayer, state: () => run.state });
const { autoCheckUpdate, maybeShowWhatsNew } = upd;
const { settingsModal, helpModal } = settingsPage({ hangar: yard, LS, settings, analytics, audio, perf, pacer, paceMode, controls, applyQuality, renderInspector,
  buildInfo: upd.buildInfo, updateNow: upd.updateNow, whatsNewModal: upd.whatsNewModal, restartForSettings: upd.restartForSettings,
  autoTier: () => TIERS[run.n?.autoTier] ?? firstTier, state: () => run.state, flight: () => run.F, compareApi: () => compareApi() });
const fly = flightPage({ link, LS, settings, analytics, audio, hud, controls, net, loadBar: new LoadBar($('#loading .load-bar i'), $('#loading p'), $('#loading')), expected, touch: touchOn, placeName: (l) => LOCATIONS[l]?.name, report: () => logbook.report(), upd, settingsModal, helpModal, canvas,
  onOver: () => gvis.draw(null) });
const tellHow = () => fly.tell(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1, PACE_MODES.indexOf(paceMode()));
// the launch's download (predownload.js), as a flight start found it: 'current' (nothing to fetch), 'downloaded', 'failed:N'
// (files it couldn't get: fetched as the game wants them), 'none' (no manifest: a local server), 'error', null (still running)
let dlState = null;
let lastPerf = null; // flight_perf's numbers, as they were sent: the next start's record keeps the start's (and the tests read them)
function perfKept({ renderer: _, location, kind, world, quality_tier, gpu, cliff_detail, ...stats }) { const S = run.make.last.start; if (stats.window === 'start' && S) S.perf = stats; lastPerf = stats; }
flightLog(link, (name, props) => analytics.capture(name, props), perfKept);
analytics.onLeave = () => { logbook.flightEnd(run.F, 'closed'); wind.note('closed'); };

// ---------- wind tunnel (windTunnel.js; its page: page/tunnelPage.js): tests the hangar's design; it borrows the renderer while open ----------
const leaveTunnel = () => { link.do('run.tunnel', 0); link.frame(); };
const wind = tunnelPage({ link, audio, settings, analytics, canvas, leave: leaveTunnel, shown(on) { $('#hangar-ui').style.display = on ? 'none' : ''; audio.music(!on); } });
function openTunnel() {
  const design = cloneDesign(hangar.design), st = analyze(design);
  tunnel = new WindTunnel({ way: link.way, tier: qualityTier(), collectGpu, keepGpu: () => collectGpu(hangar.scene), onExit: leaveTunnel,
    render: (scene, cam) => gfxCore.frame(cam, { scene, background: scene.background, fog: scene.fog, view: 'tunnel', tunnel }), // (#642: the render core)
    settle: async () => { gfxCore.loading(true); try { await gfxCore.settle(20000, 'tunnel'); } finally { gfxCore.loading(false); } }, /* (#642 D1: the tunnel's outputs warmed behind its opening screen) */
    track: { plane: planeLabel(design), kind: planeKind(st), design_hash: designSummary(design, st, buildStats.base).design_hash } });
  const broke = (e) => { console.error(e); run.bid('tunnel', 0); run.put(4, 'The wind tunnel broke: ' + e.message); }; try { tunnel.open(design).catch(broke); } catch (e) { broke(e); }
}
function closeTunnel() { const t = tunnel; tunnel = null; t?.dispose(); }

// ---------- main loop ----------
// one crossing a frame: what the page heard goes over, the game's whole frame happens (runK.js), and what's drawn here is that frame's
function frame(now) {
  requestAnimationFrame(frame); controls.poll(); yard.poll?.(); audio.tell(); tellHow(); wind.tell(); run.due = now; const P = link.frame(); yard.seen?.(); controls.draw(); fly.draw(); wind.draw();
  if (P.run.state === 2 && !P.run.why) { hud.draw(); gvis.draw(P.readouts.look); } audio.frame();
}
function onResize() { const w = window.innerWidth, h = window.innerHeight; canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; if (run.p) { tellHow(); link.frame(); } else run.resize(); }
window.addEventListener('resize', onResize);
touchAndScroll(canvas); // (no long-press menus; the side panels' scroll handles: page/scroll.js)
document.addEventListener('visibilitychange', () => { if (document.hidden) fly.away(); });
// Android app back button (native/android MainActivity calls this): close a dismissable dialog; in flight, open the
// pause menu or resume from it; in the hangar, act like Escape. Never quits the app. Unused in the browser.
window.skywrightBack = () => {
  const m = $('#modal-root .modal');
  if (m && !m.classList.contains('sticky')) { $('#modal-root .modal-bg').dispatchEvent(new Event('pointerdown')); return; }
  if (run.state === 'tunnel') { wind.out('back'); return; }
  if (run.state === 'flight') { fly.pause(!m); return; }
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
    if (run.state !== 'hangar') { setTimeout(step, 1000); return; } // not during a flight or the wind tunnel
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
// under it. A local server has no manifest: nothing downloaded up front. What the manifest calls later comes after boot (restLater).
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
  await openLink(); // (the page's door to the game, kern/border.h: the controls and online play go through it)
  hangar.setQuality(qualityTier());
  yard.load(saved && saved.parts?.length ? saved : presets[0]); link.frame(); while (!yard.settled) { await new Promise((r) => setTimeout(r, 5)); link.frame(); }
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
  setTimeout(run.make.prewarmWorld, 2500);
  restLater(); // (New York's near ground and traffic, on a thread of their own: packs.js)
  maybeShowWhatsNew();
  analytics.open({ isolated: !!globalThis.crossOriginIsolated, quality: settings.quality, units: settings.units, control_mode: settings.controlMode, saved_planes: LS.get('designs', []).length, gpu: gpuName() });
  if (dl && !dl.none && dl.total) analytics.capture('app_download', { files: dl.files, mb: +(dl.bytes / 1e6).toFixed(1), total_mb: +(dl.total / 1e6).toFixed(1), seconds: +(dl.ms / 1000).toFixed(1), failed: dl.failed, mbps: dl.ms ? +((dl.bytes * 8) / 1e3 / dl.ms).toFixed(1) : null, later: dl.later }); // (what the launch downloaded: src/predownload.js)
  document.addEventListener('pointerdown', () => { audio.init(); if (run.state === 'hangar') audio.music(true); }, { once: true });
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
    analytics.capture('render_core_dead', { message: d.message, layer: d.tag || null, frame: d.frame, view: run.state, fails: n, stopped: stop, quality_tier: qualityTier(), gpu: gpuStr, records: d.records.slice(-12).map((r) => r.op + (r.tag ? '@' + r.tag : '')).join(' ') });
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
const compareApi = () => ({ state: () => run.state, hint: (t) => ui.hint(t, 4000), paceMode });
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
  // the tools' and the tests' door: what the page's commands do, at once
  const start = (cfg = {}) => { run.bid('start', LS.get('best', {})[`${cfg.location ?? flightCfg.location}:${yard.design.name}`] ?? 0, JSON.stringify({ ...flightCfg, ...cfg })); }, end = (again) => run.bid(again ? 'endKept' : 'end'), restart = () => { const c = run.F?.cfg; if (c) { end(true); start(c); } }; // (restart: as the flight's words are now: a test may have changed them, swapVehicle)
  window.__sky = { applyQuality: () => { tellHow(); link.frame(); run.bid('quality'); }, THREE, PARTS, Aircraft, REALISM, analyze, audio, post, renderer, gfx: { renderer: RENDERER, misses: gfxMisses, core: gfxCore }, perf, hangar, get F() { return run.F; }, startFlight: start, endFlight: end, restartFlight: restart, get kept() { return run.make.kept; }, get lastStart() { return run.make.last.start; }, get lastPerf() { return lastPerf; }, hperf, diag, pacer, run,
    // tests (tools/test): advance(s) steps the flight s seconds at a fixed dt with no rendering (physics, world, effects,
    // traffic, missions: everything stepFlight does), ~50x faster than waiting for frames. Streaming that works to a
    // time budget per frame in play (terrain tiles, far field, flora, roads, city blocks, map tiles, geodata) gets a
    // fixed amount of work per step here instead, and debounces in game time (stepClock.js): what a stepped test
    // streams is the same on any machine. It still streams over time: let it settle first when a check depends on it.
    // swapVehicle(design): fly another vehicle in the same World (a restart with a new design, so the World is kept);
    // wait for F.t > 0 afterwards.
    advance(seconds, dt = 1 / 60) { stepping(() => { for (let n = Math.round(seconds / dt); n > 0 && run.F && !run.F.paused && !run.F.warm?.pending; n--) { stepTick(dt); run.advance(dt); } }); return run.F?.t ?? 0; },
    swapVehicle(design) { hangar.load(design); if (run.F) restart(); },
    // fixedDt: the game seconds each drawn frame steps the flight (tests: deterministic drawn frames); null: the frame's
    // own time, as in play
    get fixedDt() { return run.fixedDt; }, set fixedDt(v) { run.fixedDt = v > 0 ? v : null; }, get tunnel() { return tunnel; }, gvis, openTunnel: () => run.bid('tunnel', 1), closeTunnel: () => run.bid('tunnel', 0), net, presets, settings, flightCfg, controls: ctl, rig, analytics, hud, onAction };
}
boot();

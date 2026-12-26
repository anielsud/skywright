// The game's side of the page in a browser, where the two are in one: the drawing, the hangar's room, and what of a flight is still JavaScript, round the game's module. main.js, the page, loads this and holds it by the few
// names at the end, the same ones ./linkApp.js has where the game is an app of its own beside the page. All else between them crosses the link (link.js).
//   pg, the page: link, LS, settings, canvas, isTouch, flightCfg, analytics, audio, hud, net, onAction; firstTier(): the quality Auto starts at; view(): the window; tell(): the settings and the window told; pace(): how frames are paced;
//   stepped(): what's drawn over the picture, drawn; dl(): how the launch's download went; label(design), about(design, stats, code): what the statistics say of a vehicle; look(): the g haze; perf(): flight_perf as last sent; leaveTunnel()
import './threeFast.js'; // (three's per-vertex helpers, fast: before anything builds a geometry)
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
import { picturesReady } from './pictures.js';
import { POOL, AUTO_POOL, poolSize } from './pool.js';
import { Diag } from './diag.js';
import { Pacer } from './pacer.js';
import { Sounds } from './soundK.js';
import { RunK } from './runK.js';
import { ControlsK } from './controlsK.js';
import { CameraRig } from './cameras.js';
import { ROCK_RELIEF, setRockRelief, reliefLevel } from './shaders.js';
import { CLIFF } from './layout/cliffData.js';
import { Look } from './look.js';
import { PeersK } from './peersK.js';
import { stepping, stepTick } from './stepClock.js';
import { LogK } from './logK.js';
import { planeKind } from './page/words.js';
import { gpuFamily } from './startStats.js';
import { WindTunnel } from './windTunnel.js';
import { Stage } from './place.js';
import { GSight } from './sightK.js';
import { ReadoutsK } from './readoutsK.js';
import { FAR_ON } from './farCity.js';
import { CANOPY_ON } from './farCanopy.js';
import { RENDERER, failsNow, makeRenderer, core as gfxCore, FAIL_LIMIT } from './gfx/mode.js';
import { lent } from './lentK.js';
import { MISSES as gfxMisses } from './gfx/nullRenderer.js';
import { initThumbs, renderThumb } from './thumbs.js';
import { ui } from './page/ui.js';

const nameless = (design) => encodeDesign({ ...design, name: '' }); // (a design's code for the statistics)

export function gameSide(pg) {
  const { link, LS, settings, canvas, isTouch, flightCfg, analytics, audio, hud, net } = pg;
  // the settings the game reads where it stands; the rest cross the link (page/flightPage.js tell)
  CLIFF.level = settings.cliffDetail; // (Settings > Cliff detail: layout/cliff.js, #565; read when a World's layout is made)
  ROCK_RELIEF.level = settings.rockRelief; // (Settings > Rock relief: shaders.js rockRelief, #565/#566; read when the ground's materials are made)
  FAR_ON.on = CANOPY_ON.on = settings.farCity !== false; // (Settings > Whole city to the horizon: farCity.js, #493)
  // what the game keeps about a flight, for its statistics and 🐞 reports (kern/logbook.h, logK.js)
  const logbook = new LogK({ crossing: () => run.inside, get perf() { return run.perf; }, get diag() { return diag; }, get pacer() { return pacer; }, get settings() { return settings; }, get renderer() { return RENDERER; }, get msaa() { return MSAA; },
    farCity: () => FAR_ON.on, canvas: () => renderer.domElement, cockpit: () => rig.mode === 'cockpit', battery: () => batteryInfo(), hidden: () => document.hidden, now: () => performance.now() });

  // ---------- renderer ----------
  // Settings > Smooth edges: the canvas's 4x MSAA (what Low draws into; the composer's MSAA is already off). Fixed when the
  // context is made, so a change applies after a restart. flight_ready/flight_perf carry msaa (#463: its cost on the tablet)
  const smoothEdges = () => settings.smoothEdges !== false;
  // (#642: a stand-in that draws nothing, the render core drawing on this canvas: gfx/mode.js)
  const renderer = makeRenderer(canvas, { antialias: smoothEdges(), powerPreference: 'high-performance' });
  // the edge smoothing in use (flight_ready, flight_perf): Low and Medium the canvas's MSAA, above them Filament's FXAA
  const aaMode = () => (!smoothEdges() ? 'off' : qualityTier() === 'low' || qualityTier() === 'medium' ? (MSAA ? 'msaa' : 'off') : 'fxaa');
  // (the context the GPU's name and the canvas's MSAA are read from: the core's, gfx/mode.js)
  const gpuGL = () => gfxCore.gl;
  const MSAA = (() => { try { return !!gpuGL().getContextAttributes()?.antialias; } catch { return null; } })(); // (what the browser granted)
  const diag = new Diag(null); // (flight_perf's GPU time, long animation frames, CPU probe, worker busy time: diag.js, #463)
  const pacer = new Pacer(null); /* (#642 readiness 2: no fences of the game's (the context is the core's) and its own policy keeps at most 2 frames queued, gfx/INTERFACE.md "Frame pacing": Smooth, a setting once, is that) */
  pacer.mode = pg.pace(); // (Settings > Frame pacing: pacer.js)
  let battery = null; try { navigator.getBattery?.().then((b) => { battery = b; }).catch(() => {}); } catch { /* (no Battery API) */ }
  const batteryInfo = () => (battery ? { battery_pct: Math.round(battery.level * 100), charging: battery.charging } : {});
  installStaticMatrices(); // (#388: an unmoved object's matrices aren't recomputed every frame)
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const gpuStr = (() => { try { const gl = gpuGL(), ext = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { return ''; } })();
  // Ultra also supersamples a little on 1x screens (1.5x internal resolution) and renders at 2x on high-DPI ones
  // Render resolution: richness over pixels. High/Ultra render at most 1.25x (not the full 2x of a Retina screen: 2x
  // was ~2.4x slower for little visible gain) and a contrast-adaptive sharpen restores crispness; the frame-rate
  // governor then scales resolution (never content) on every setting.
  // Settings > Resolution (#469): 'auto' as above, or fixed: a share of the screen's own pixels, kept as it is, so a flight at one resolution can be compared with another (all of it: kern/run.h wanted)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25)); // (till the game has been told the settings)
  const post = new Look(); // (the picture's look, as numbers the core's layers read: look.js)

  const sounds = new Sounds(); // (what the game tells the mixer, kern/sound.h)
  const presets = makePresets();

  // ---------- hangar ----------
  // (?viewer, the developer viewer, tools/viewer/README.md: straight into a place, so no hangar built, drawn or shown: a
  // stand-in holding only what a flight asks of it (bootViewer))
  const VIEWER = typeof location !== 'undefined' && /[?&]viewer(=|&|$)/.test(location.search);
  const hangar = VIEWER ? { design: { name: 'My Vehicle', parts: [] }, stats: null, scene: new Stage(), camera: new THREE.PerspectiveCamera(), canUndo: false, canRedo: false, onChange() {},
    load(d) { this.design = cloneDesign(d); this.stats = analyze(this.design); }, activate() {}, update() { return false; }, setQuality() {}, resize() {} } : new Hangar(renderer);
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

  // ---------- flight ----------
  const gsight = new GSight(); // the grey / red haze of heavy g in the cockpit view (sightK.js)
  let readouts = null; // (kern/readouts.h: made once the link is open)
  const ctl = new ControlsK(); // (the game's side of the controls)
  const flightCam = new THREE.PerspectiveCamera(60, 1, 0.2, 60000);
  const rig = new CameraRig(flightCam, ctl.look());
  net.game = new PeersK(net, { hud, audio: sounds, addDebris: (f, d) => f.play.piece(d) }); // (the other players' vehicles)

  // ---------- the run of the game (kern/run.h) ----------
  let gpuFam = null, tunnel = null;
  // what a record of a flight's start says of the device and the settings
  const facts = () => ({ touch: isTouch, dpr: +devicePixelRatio.toFixed(2), msaa: MSAA, aa: aaMode(), far_city: FAR_ON.on, rock_relief: String(settings.rockRelief), cliff_detail: String(settings.cliffDetail), threads: POOL, threads_setting: String(settings.threads), res_setting: String(settings.resolution), cpu_cores: navigator.hardwareConcurrency || null, ...batteryInfo(), gpu: (gpuFam ??= gpuFamily(gpuGL())) });
  const run = new RunK({ link, LS, settings, renderer, name: RENDERER, core: gfxCore, hangar, hperf, presets, diag, pacer, logbook, sounds, audio, net, rig, cam: flightCam, post, gsight, readouts: () => readouts, ctl, facts,
    dl: pg.dl, firstTier: () => (settings.quality === 'auto' ? pg.firstTier() : settings.quality), view: pg.view, tellHow: pg.tell, stepped: pg.stepped, tunnel: (on) => (on ? openTunnel() : closeTunnel()), tunnelFrame: (dt) => tunnel?.frame(dt) });
  const { perf } = run, qualityTier = () => run.tier;

  // ---------- wind tunnel (windTunnel.js; its page: page/tunnelPage.js): tests the hangar's design; it borrows the renderer while open ----------
  function openTunnel() {
    const design = cloneDesign(hangar.design), st = analyze(design);
    tunnel = new WindTunnel({ way: link.way, tier: qualityTier(), onExit: pg.leaveTunnel,
      render: (scene, cam) => gfxCore.frame(cam, { scene, background: scene.background, fog: scene.fog, view: 'tunnel', tunnel }), // (#642: the render core)
      settle: async () => { gfxCore.loading(true); try { await gfxCore.settle(20000, 'tunnel'); } finally { gfxCore.loading(false); } }, /* (#642 D1: the tunnel's outputs warmed behind its opening screen) */
      track: { plane: pg.label(design), kind: planeKind(st), design_hash: pg.about(design, st, nameless(design)).design_hash } });
    const broke = (e) => { console.error(e); run.bid('tunnel', 0); run.put(4, 'The wind tunnel broke: ' + e.message); }; try { tunnel.open(design).catch(broke); } catch (e) { broke(e); }
  }
  function closeTunnel() { const t = tunnel; tunnel = null; t?.dispose(); }

  // The hangar under the splash, as its first frame will draw it: its textures and props in (up to 3 s: a slow first
  // download shows it without them, as before) and the lighting baked from them
  async function hangarReady() {
    const env = hangar.env, t0 = performance.now();
    while (env.loading && performance.now() - t0 < 3000) await new Promise((r) => setTimeout(r, 30));
    if (env.loading || !env.tier) return;
    hangar.needsRender = true;
  }
  // The graphics can't run here (onDead above): said over everything, the splash and a loading screen too
  function graphicsStopped(webgl2) {
    const el = document.createElement('div'); el.id = 'gfx-stopped';
    el.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:#0d1b2a;color:#fff;padding:24px;text-align:center';
    el.innerHTML = `<div style="max-width:460px"><h2>The 3D graphics won’t start</h2><p>${webgl2 ? 'Skywright tried a few times and the graphics kept stopping. Closing other tabs and apps often helps.' : 'Skywright needs WebGL 2, and this browser doesn’t have it or has it turned off. Updating the browser, or using Chrome, usually fixes it.'} Your planes are safe.</p><button class="primary" style="font-size:18px;padding:12px 28px">Try again</button></div>`;
    el.querySelector('button').addEventListener('click', () => location.reload()); document.body.appendChild(el);
  }
  // what watches over the drawing, from the end of the boot on
  function watch() {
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
  }
  function exposeSky() {
    // the tools' and the tests' door: what the page's commands do, at once
    const applyQuality = () => { pg.tell(); link.frame(); }, start = (cfg = {}) => { if (run.p && !run.inside) applyQuality(); /* (a quality set just before is this flight's: the run hears of it first) */ run.bid('start', LS.get('best', {})[`${cfg.location ?? flightCfg.location}:${pg.name()}`] ?? 0, JSON.stringify({ ...flightCfg, ...cfg, about: pg.about(hangar.design, analyze(hangar.design), nameless(hangar.design)) })); }, end = (again) => run.bid(again ? 'endKept' : 'end'), restart = () => { const c = run.F?.cfg; if (c) { end(true); start(c); } }; // (restart: as the flight's words are now: a test may have changed them, swapVehicle)
    window.__sky = { applyQuality: () => { applyQuality(); run.bid('quality'); }, THREE, PARTS, Aircraft, REALISM, analyze, audio, post, renderer, gfx: { renderer: RENDERER, misses: gfxMisses, core: gfxCore }, perf, hangar, get F() { return run.F; }, startFlight: start, endFlight: end, restartFlight: restart, get kept() { return run.make.kept; }, get lastStart() { return run.make.last.start; }, get lastPerf() { return pg.perf(); }, hperf, diag, pacer, run,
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
      get fixedDt() { return run.fixedDt; }, set fixedDt(v) { run.fixedDt = v > 0 ? v : null; }, get tunnel() { return tunnel; }, gvis: pg.look(), openTunnel: () => run.bid('tunnel', 1), closeTunnel: () => run.bid('tunnel', 0), net, presets, settings, flightCfg, controls: ctl, rig, analytics, hud, onAction: pg.onAction };
  }

  // ---------- what the page holds it by (./linkApp.js: the same, in the app) ----------
  const viewer = VIEWER && (async () => { // ?viewer (src/viewer.js): no hangar, menus or update checks; the place's World starts loading as soon as the code is in
    const v = await import('./viewer.js'), on = v.start(window.__sky); // (start calls startFlight before it first waits: state is 'loading' before the first frame, so no hangar frame is ever drawn)
    on.catch((e) => console.error('viewer:', e));
  });
  return {
    lacks: [], threads: AUTO_POOL, viewer, stand: VIEWER ? hangar : null, // (lacks: the settings and screens that do nothing here; stand: what is held in place of the hangar's session)
    // before the link opens: the pictures of the vehicle that will stand there, and the render core's memory, which the game's module lives in (lentK.js; ready: no core)
    async before(design) { if (VIEWER) { prewarmAtlas(wallPx(qualityTier())); preloadFoliage(); exposeSky(); } if (design) await picturesReady(design); await Promise.race([lent, gfxCore.ready]); },
    opened(way) { ctl.open(); logbook.open(); sounds.open(way); run.open(way); },
    started() { if (!VIEWER) hangar.open(link.way); readouts = new ReadoutsK(); },
    readyTier() { hangar.setQuality(qualityTier()); },
    ready: hangarReady, // (lit and compiled while the menus are built)
    show() { hangar.activate(true, { rebuild: false }); },
    async painted() { await gfxCore.settle(); gfxCore.loading(false); }, // (#642 D1: the hangar's outputs warm-drawn under the splash)
    // the splash has gone: flight textures (5.8 MB on a first visit): once the hangar's own are in, not competing with them
    idle() { prewarmAtlas(wallPx(qualityTier())); preloadFoliage(); setTimeout(run.make.prewarmWorld, 2500); },
    booted() { exposeSky(); watch(); },
    due(now) { run.due = now; }, resize() { run.resize(); },
    // one of the settings it reads where it stands is another now
    changed(key) {
      if (key === 'quality') { perf.scale = 1; perf.level = 0; } else if (key === 'resolution') perf.scale = 1; else if (key === 'pacing') pacer.mode = pg.pace(); else if (key === 'farCity') FAR_ON.on = CANOPY_ON.on = settings.farCity;
      else if (key === 'cliffDetail') CLIFF.level = settings.cliffDetail; // (a World's layout reads it when it's made: the next flight's, worldKey)
      else if (key === 'rockRelief') { ROCK_RELIEF.level = settings.rockRelief; // (the ground's materials re-made with the new level now: their programs compile once, here in the menu)
        const ms = new Set(); run.F?.scene.traverse((o) => { if (o.material) for (const x of [].concat(o.material)) if (x.userData?.rockRelief) ms.add(x); });
        for (const x of ms) setRockRelief([x], reliefLevel('TERRAIN_LEAN' in x.defines)); }
    },
    restartWanted: () => smoothEdges() !== (MSAA ?? smoothEdges()) || poolSize(settings.threads) !== POOL,
    leaving() { logbook.flightEnd(run.F, 'closed'); }, // (the page is going, a flight in progress: its flight_end)
    // flight_perf's numbers, as they were sent: the next start's record keeps the start's
    perfKept(stats) { const S = run.make.last.start; if (stats.window === 'start' && S) S.perf = stats; },
    picture: renderThumb, partDrawer: (size) => thumbnailDrawer(size, gfxCore), // (drawn by the render core, an answer a frame or two later, #642 H1)
    sound: (what) => sounds.play(what), code: encodeDesign, partsOf: (code) => decodeDesign(code).parts.length, // (for the others in a session)
    gpu: () => gpuStr || null,
  };
}

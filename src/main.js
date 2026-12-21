import { orderOf } from './drawOrder.js';
import { predownload } from './predownload.js';
import { crewLodAll } from './crewLod.js';
import { mergeCrew } from './crewMerge.js';
import * as THREE from 'three';
import { setAnisoCap, LOW_ANISO } from './aniso.js';
import { installStaticMatrices } from './staticMatrix.js';
import { PARTS, CATEGORIES, PAINTS } from './parts.js';
import { makePresets, encodeDesign, decodeDesign, cloneDesign, analyze, sizeSliders, sizeValue, thrustScale, partPower, partBurn, POWER_RANGE, BURN_RANGE } from './design.js';
import { Hangar, thumbnailDrawer } from './hangar.js';
import { HangarPerf } from './hangarPerf.js';
import { preloadTownTextures, prewarmAtlas } from './buildings.js';
import { preloadFoliage } from './flora.js';
import { cabinBakesReady } from './cabinLight.js';
import { Aircraft, REALISM } from './aircraft.js';
import { World, LOCATIONS, WEATHER, baseTier, RUNWAYS, RWY } from './world.js';
import { prefetchMeshes } from './layout/runtime.js';
import { Traffic, parkedStatic, parkedStaticGen, sliced } from './traffic.js';
import { streamPool, POOL, AUTO_POOL, poolSize } from './pool.js';
import { Diag } from './diag.js';
import { Pacer, PACE_MODES } from './pacer.js';
import * as shaderTiming from './shaderTiming.js';
import { FB, frameBegin, frameEnd, grant, spent, sub } from './frameBudget.js';
import { prewarmMarina } from './marina.js';
import { Effects } from './effects.js';
import { SonicFX } from './sonic.js';
import { Audio, MIX_DEFAULTS, OLD_MIX_DEFAULTS } from './audio.js';
import { WorldSound } from './worldsound.js';
import { Callouts } from './callouts.js';
import { vehicleKind, isLand, words, modeChoice, startMessage } from './vehicleKind.js';
import { chooseStart, findWater, BOAT_STARTS, LAND_STARTS, AFLOAT_STARTS } from './startChoice.js';
import { Controls } from './controls.js';
import { HUD } from './hud.js';
import { CameraRig } from './cameras.js';
import { Walker, exitSpot, reach, WALK } from './walker.js';
import { warmStations } from './stations.js';
import { setCrewView } from './planeDetail.js';
import { MODES, RingRace, LandingChallenge } from './missions.js';
import { clamp, smoothstep } from './noise.js';
import { installFog, FOG, ROCK_RELIEF, setRockRelief, reliefLevel } from './shaders.js';
import { CLIFF, loadCliff } from './layout/cliff.js';
import { Post } from './post.js';
import { VERSION, COMMIT, BUILT } from './version.js';
import { CHANGELOG, changesSince, newer } from './changelog.js';
import { Net } from './net.js';
import { stepping, stepTick } from './stepClock.js';
import { Analytics } from './analytics.js';
import { Blackbox } from './blackbox.js';
import { designSummary, trackHangar } from './buildStats.js';
import { loadReal } from './realworld.js';
import { groundMapLoc, loadGroundMap } from './groundMap.js';
import { roadHint } from './landStart.js';
import { retireStandIns, clearStandIns, liveStandIns } from './standIns.js';
import { trafficModels } from './trafficModels.js';
import { newStart, mark, phases, gpuFamily, frameStats, PERF_WINDOW_MS } from './startStats.js';
import { aircraftLights, updateAircraftLights } from './navLights.js';
import { Streaks } from './streaks.js';
import { WindTunnel } from './windTunnel.js';
import { BoatFX } from './boatFX.js';
import { cabinSun, CABIN } from './cabinLight.js';
import { BATCH } from './acBatch.js';
import { GLASS } from './materials.js';
import { updateLive, setLiveRenderer } from './liveDisplays.js';
import { GVision } from './gvision.js';
import { runGpuBench, benchRows, benchEvent, ownerLabels } from './gpuBench.js';
import { lowPrecision } from './precision.js';
import { FAR_ON } from './farCity.js';
import { CANOPY_ON } from './farCanopy.js';
import { LoadBar, expected as startExpected } from './loadBar.js';
import * as programPool from './programPool.js';
import { RENDERER, CLASSIC, CHOICE, chooseRenderer, failsNow, setSkip, makeRenderer, core as gfxCore } from './gfx/mode.js';
import { MISSES as gfxMisses } from './gfx/nullRenderer.js';
import { initThumbs, renderThumb, designKey, presetSlug, savedThumbs, storeThumb, stockThumbs, STOCK_SIZE } from './thumbs.js';
await globalThis.__coi; // (index.html: once cross-origin isolation is settled; never, when the page reloads into it)
installFog();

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
const isHigh = (t) => t === 'high' || t === 'ultra'; // Ultra keeps everything High has
const perf = { scale: 1, level: 0, ema: 16.7, slowT: 0, fastT: 0, lastChange: 0, fps: 60 };
const flightCfg = Object.assign({ location: 'islands', moon: 'real', time: 10, weather: 'clear', realism: 'pilot', mode: 'free', start: 'runway', online: true }, LS.get('flight', {}));
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- renderer ----------
const canvas = document.getElementById('c');
// Settings > Smooth edges: the canvas's 4x MSAA (what Low draws into; the composer's MSAA is already off). Fixed when the
// context is made, so a change applies after a restart. flight_ready/flight_perf carry msaa (#463: its cost on the tablet)
try { localStorage.removeItem('skywright.aaOff'); } catch { /* (1.294's ?aa=0 flag, gone) */ }
const smoothEdges = () => settings.smoothEdges !== false;
// (Settings > Developer > Renderer, #642: three's WebGLRenderer, or in New mode a stand-in that draws nothing, the render
// core drawing on this canvas instead: gfx/mode.js)
const renderer = makeRenderer(canvas, { antialias: smoothEdges(), powerPreference: 'high-performance' });
// Opaque draws grouped by shader program, then by material (three's own order is by material id only, which brought the
// same program back again and again between others). Switching program costs ~60 µs a draw at 4x CPU throttle, against
// ~7-20 µs for a draw that keeps it: ~70 programs drawn in ~95 runs a NYC Low frame before this (#474)
const progOf = (m) => renderer.properties.get(m).currentProgram?.id ?? 0;
// (and the ground after what stands on it: drawOrder.js)
renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || orderOf(a) - orderOf(b) || progOf(a.material) - progOf(b.material) || a.material.id - b.material.id || a.z - b.z || a.id - b.id);
// the edge smoothing in use (flight_ready, flight_perf, gpu_bench): Low the canvas's MSAA, Medium FXAA-lite, High/Ultra SMAA
const aaMode = () => (!smoothEdges() ? 'off' : qualityTier() === 'low' ? (MSAA ? 'msaa' : 'off') : qualityTier() === 'medium' ? 'fxaa' : perf.level < 2 ? 'smaa' : 'off');
// (the context the GPU's name and the canvas's MSAA are read from: three's, or in New mode the core's, gfx/mode.js)
const gpuGL = () => (CLASSIC ? renderer.getContext() : gfxCore.gl);
const MSAA = (() => { try { return !!gpuGL().getContextAttributes()?.antialias; } catch { return null; } })(); // (what the browser granted)
const diag = new Diag(CLASSIC ? renderer.getContext() : null); // (flight_perf's GPU time, long animation frames, CPU probe, worker busy time: diag.js, #463)
const pacer = new Pacer(CLASSIC ? renderer.getContext() : null); const paceMode = () => { const m = PACE_MODES.includes(settings.pacing) ? settings.pacing : isTouch ? 'steady' : 'off'; return !CLASSIC && m === 'smooth' ? 'off' : m; }; /* (#642 readiness 2: New has no fences of the game's (the context is the core's) and its own policy keeps at most 2 frames queued, gfx/INTERFACE.md "Frame pacing": Smooth is that, Steady 30 its interval as in Classic) */ // Auto: Steady 30 on touch devices, Off elsewhere
pacer.mode = paceMode(); // (Settings > Frame pacing: pacer.js)
let battery = null; try { navigator.getBattery?.().then((b) => { battery = b; }).catch(() => {}); } catch { /* (no Battery API) */ }
const batteryInfo = () => (battery ? { battery_pct: Math.round(battery.level * 100), charging: battery.charging } : {});
installStaticMatrices(); // (#388: an unmoved object's matrices aren't recomputed every frame)
renderer.info.autoReset = false; // (frame() resets it once a frame: the draw counts cover every pass, flight_perf)
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
setLiveRenderer(renderer); // (live cockpit screens upload only the rows they redrew)
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true; // retracting gear is clipped at the skin so it tucks into its bay
// A dedicated desktop GPU (or Apple silicon) gets Ultra on Auto; integrated / software / mobile GPUs stay on High.
const gpuStr = (() => { try { const gl = gpuGL(), ext = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { return ''; } })();
if (!isTouch && /nvidia|geforce|rtx|radeon|apple m\d|arc\(tm\)|intel.*arc/i.test(gpuStr) && !/swiftshader|llvmpipe|software|mali|adreno|powervr/i.test(gpuStr)) autoTier = 'high'; // Ultra stays opt-in (Settings > Graphics) until frame pacing is verified on real laptops (#63)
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
const post = new Post(renderer);
post.enabled = qualityTier() !== 'low';
post.setSamples(0); post.setSMAA(isHigh(qualityTier()) && smoothEdges()); post.setFXAA(qualityTier() === 'medium' && smoothEdges());
post.setUltra(qualityTier() === 'ultra');
renderer.shadowMap.type = isHigh(qualityTier()) ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
// mediump fragment maths (precision.js) is OFF for players: on the tablet (Adreno) it turned the ground and the clouds
// black (1.317), and its honest gpu_bench saving there was only ~4% of pixel time (#480). gpu_bench's precision variant
// still measures it.
FOG.fogVtx.value = qualityTier() === 'low' ? 1 : 0; // (Low: the height fog per vertex, shaders.js, #480)
setAnisoCap(renderer, qualityTier() === 'low' ? LOW_ANISO : 0); // (before the hangar loads its textures: three caps each one to this as it uploads it; the hangar's floor drew at 16x on the tablet, #530)

// mixer: the old single linear 'volume' setting is dropped (its scale meant something else); start from the new defaults
if (!settings.mix || Object.keys(OLD_MIX_DEFAULTS).every((k) => settings.mix[k] === OLD_MIX_DEFAULTS[k])) settings.mix = { ...MIX_DEFAULTS }; delete settings.volume;
const audio = new Audio(); audio.setMix(settings.mix); audio.callouts = settings.callouts;
const $ = (s) => document.querySelector(s);
const presets = makePresets();

// ---------- UI helpers ----------
const ui = {
  hint(t, ms = 2200) { const h = $('#hint'); h.textContent = t; h.classList.add('show'); clearTimeout(this._h); this._h = setTimeout(() => h.classList.remove('show'), ms); },
  // onClose: run once when it closes, however (its close button, a tap outside, close())
  modal(html, cls = '', onClose = null) {
    const root = $('#modal-root'); root.innerHTML = `<div class="modal-bg"><div class="modal ${cls}">${html}</div></div>`; root.style.display = 'block';
    const close = () => { root.innerHTML = ''; root.style.display = 'none'; const f = onClose; onClose = null; f?.(); };
    root.querySelector('.modal-bg').addEventListener('pointerdown', (e) => { if (e.target.classList.contains('modal-bg') && !cls.includes('sticky')) close(); });
    root.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    return { el: root.querySelector('.modal'), close };
  },
};

// ---------- hangar ----------
// (?viewer, the developer viewer, tools/viewer/README.md: straight into a place, so no hangar built, drawn or shown: a
// stand-in holding only what a flight asks of it (bootViewer))
const VIEWER = typeof location !== 'undefined' && /[?&]viewer(=|&|$)/.test(location.search);
const hangar = VIEWER ? { design: { name: 'My Vehicle', parts: [] }, stats: null, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), undoStack: [], redoStack: [], onChange() {},
  load(d) { this.design = cloneDesign(d); this.stats = analyze(this.design); }, activate() {}, update() { return false; }, setQuality() {}, resize() {} } : new Hangar(renderer, ui, audio);
// hangar_perf (hangarPerf.js, #469): the hangar's frame rate as this device draws it, a window per touch (two a visit)
const hperf = new HangarPerf({ diag, capture: (n, p) => analytics.capture(n, p), ctx: () => {
  const c = renderer.domElement;
  return { quality: settings.quality, quality_tier: qualityTier(), res_setting: String(settings.resolution), res_scale: +perf.scale.toFixed(2), perf_level: perf.level, canvas_w: Math.round(c.width * pixelRatio() / renderer.getPixelRatio()), canvas_h: Math.round(c.height * pixelRatio() / renderer.getPixelRatio()), // (full size: hangarFrame)
    dpr: +devicePixelRatio.toFixed(2), msaa: MSAA, aa: aaMode(), touch: isTouch, gpu: (gpuFam ??= gpuFamily(gpuGL())), cpu_cores: navigator.hardwareConcurrency || null, programs: renderer.info.programs.length,
    parts: hangar.design.parts.length, batched: !!hangar.batch, batch_draws: hangar.batch?.draws ?? null, batch_meshes: hangar.batch?.meshes ?? null, ...batteryInfo() };
} });
hangar.onRebuilt = (ms, kind, info) => hperf.rebuild(ms, kind, info); hperf.editing = () => !!hangar.holding;
for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, (e) => { if (state === 'hangar') hperf.poke(e.type); }, { capture: true, passive: true });
let hangarDrew = false, prevState = null; // (whether the last frame drew the hangar; the state the last frame was in)
initThumbs(CLASSIC ? renderer : { core: gfxCore }); // (New mode: the pictures are drawn by the render core, #642 H1)
// Part pictures for the palette: drawn by the deploy (tools/bake/boot.py -> assets/boot/parts.json, for this build
// only, as a new build may have changed how parts look). Any it lacks are drawn here after the hangar is up
// (drawPartThumbs) and kept per build in localStorage.
const THUMB_KEY = `parts1:${COMMIT}`;
let thumbs = COMMIT !== 'dev' && LS.get('partThumbs', null)?.key === THUMB_KEY ? LS.get('partThumbs').pics : {};
const showThumbs = () => document.querySelectorAll('#part-list .part-card').forEach((b) => { const img = b.querySelector('img'), u = thumbs[b.dataset.id]; if (u && img.getAttribute('src') !== u) img.src = u; });
const bakedThumbs = (COMMIT === 'dev' ? Promise.resolve(null) : fetch('assets/boot/parts.json').then((r) => (r.ok ? r.json() : null)).catch(() => null))
  .then((b) => { if (b?.key === COMMIT) { baked = b.pics; thumbs = { ...b.pics, ...thumbs }; showThumbs(); } });
let baked = {};
let activeCat = 'fuselage';

function buildPalette() {
  $('#cats').innerHTML = CATEGORIES.map((c) => `<button data-cat="${c.id}" class="${c.id === activeCat ? 'on' : ''}"><span>${c.icon}</span>${c.name}</button>`).join('');
  $('#cats').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { activeCat = b.dataset.cat; audio.play('click'); buildPalette(); }));
  const list = Object.values(PARTS).filter((p) => p.cat === activeCat);
  $('#part-list').innerHTML = list.map((p) => `<button class="part-card ${hangar.placing === p.id ? 'on' : ''}" data-id="${p.id}"><img ${thumbs[p.id] ? `src="${thumbs[p.id]}"` : ''} alt=""><div><b>${p.name}</b><small>${p.desc}</small><em>${p.mass.toLocaleString()} kg${p.engine ? ` · ${Math.round((p.engine.ab || p.engine.thrust) / 1000)} kN` : ''}</em></div></button>`).join('');
  $('#part-list').querySelectorAll('.part-card').forEach((b) => b.addEventListener('click', () => {
    audio.init();
    if (hangar.placing === b.dataset.id) hangar.cancelPlacing(); else { hangar.startPlacing(b.dataset.id); if (hangar.design.parts.length > 1 || hangar.placing) ui.hint(isTouch ? 'Tap on your vehicle to attach' : 'Click on your vehicle to attach (Esc to cancel)'); }
    buildPalette();
  }));
}

function fmt(n, d = 0) { return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }) : '—'; }
let sizeDrag = false; // a slider drag or button hold is in progress: don't rebuild the panel under the finger
// Size sliders: an absolute slider for coarse changes and +/- buttons (tap = one fine step, hold = repeat).
function ctlRows(p) {
  const x = (v) => `${v.toFixed(2)}×`;
  return [
    ['Size', sizeSliders(p.id).map(([a, name, lo, hi]) => ({ k: 's' + a, name, v: sizeValue(p, a), lo, hi, step: 0.01, fine: 0.01, fmt: x }))],
    ['Engine', engineRows(p)],
  ].filter(([, rows]) => rows.length);
}
// Power: % of stock thrust, shown with the resulting kN. Rockets also get a burn time.
function engineRows(p) {
  const e = PARTS[p.id].engine; if (!e) return [];
  const kN = (v) => `${Math.round(v * 100)}% · ${Math.round((e.ab || e.thrust) * thrustScale(p) * v / 1000)} kN`;
  return [
    { k: 'tpower', name: 'Power', v: partPower(p), lo: POWER_RANGE[0], hi: POWER_RANGE[1], step: 0.05, fine: 0.05, fmt: kN, stock: 1 },
    ...(e.type === 'rocket' ? [{ k: 'tburn', name: 'Burn time', v: partBurn(p), lo: BURN_RANGE[0], hi: BURN_RANGE[1], step: 1, fine: 1, fmt: (v) => `${Math.round(v)} s`, stock: e.burn }] : []),
  ];
}
function applyCtl(k, v, undo) {
  if (k[0] === 't') { const p = hangar.design.parts[hangar.sel], e = PARTS[p.id].engine; hangar.setTune(k.slice(1), v, k === 'tburn' ? e.burn : 1, undo); }
  else hangar.resizePart(k.slice(1), v, undo);
}
// Press-and-hold repeat for a button: tick(first, held, ticks) once on press, then every 60 ms after a short pause.
// held = seconds since the repeat started and ticks = 60 ms periods since the last call, both from the clock,
// so a hold moves at the same speed even when a busy tablet fires the timer late.
function holdRepeat(b, tick, done) {
  let timer = 0, t0 = 0, last = 0;
  const stop = () => { if (!timer) return; clearTimeout(timer); clearInterval(timer); timer = 0; done(); };
  b.addEventListener('pointerdown', (ev) => {
    ev.preventDefault(); b.setPointerCapture?.(ev.pointerId);
    tick(true, 0, 1);
    timer = setTimeout(() => {
      t0 = last = performance.now();
      timer = setInterval(() => { const now = performance.now(); tick(false, (now - t0) / 1000, Math.max(1, (now - last) / 60)); last = now; }, 60);
    }, 400);
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, stop);
}
// Move and Rotate pads: big arrow buttons laid out the way the part will go, so "Up" is up and "Left" is left.
// Tap = 1 cm / 1°, hold = repeat and speed up (to 10 cm / 6° per step), so no slider is needed.
const PAD_MOVE = [
  ['m1', 1, '▲', 'Up', 'u'], ['m0', -1, '◀', 'Left', 'l'], ['m0', 1, '▶', 'Right', 'r'], ['m1', -1, '▼', 'Down', 'd'],
  ['m2', -1, '⇑', 'Front', 'f'], ['m2', 1, '⇓', 'Back', 'b'],
];
const PAD_ROT = [
  ['r2', 1, '⟲', 'Roll left', 'tl'], ['r0', 1, '⤴', 'Nose up', 'u'], ['r2', -1, '⟳', 'Roll right', 'tr'],
  ['r1', 1, '↶', 'Turn left', 'l'], ['r1', -1, '↷', 'Turn right', 'r'], ['r0', -1, '⤵', 'Nose down', 'd'],
];
function padHTML(kind, btns, centre = '') {
  return `<div class="pad pad-${kind}">${btns.map(([k, dir, icon, name, at]) =>
    `<button class="at-${at}" data-nudge="${k},${dir}" aria-label="${name}"><i>${icon}</i><small>${name}</small></button>`).join('')}${centre}</div>`;
}
function padReadout(p) {
  const e = hangar.euler(), m = (v) => `${v >= 0 ? '+' : ''}${(Math.abs(v) < 0.005 ? 0 : v).toFixed(2)}`, d = hangar.toDisplay(new THREE.Vector3(...p.pos)); // as shown (a standing rocket's Up is along it)
  return { m: `Side ${m(d.x)} · Up ${m(d.y)} · Back ${m(d.z)} m`, r: `Nose ${Math.round(e[0])}° · Turn ${Math.round(e[1])}° · Roll ${Math.round(e[2])}°` };
}
function wirePads(sp, sel) {
  const L = Math.max(4, Math.ceil(Math.max(...hangar.design.parts.flatMap((q) => q.pos.map(Math.abs)))) + 2);
  let raf = 0, pending = null;
  const show = () => { const r = padReadout(hangar.design.parts[hangar.sel]); sp.querySelector('[data-ro=m]').textContent = r.m; sp.querySelector('[data-ro=r]').textContent = r.r; };
  const apply = (fn, first) => {
    if (first) { fn(true); show(); return; }
    pending = fn;
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; pending(false); show(); }); // at most one rebuild per frame
  };
  sp.querySelectorAll('[data-nudge]').forEach((b) => {
    const [k, d] = b.dataset.nudge.split(','), dir = +d, axis = +k[1];
    let v = 0, base = null, p0 = null, u = null;
    holdRepeat(b, (first, held, ticks) => {
      // 1 step per tick at first, ramping over ~2 s to 10 cm or 6° per tick (about 1.7 m/s or 100°/s)
      const per = Math.min(k[0] === 'm' ? 10 : 6, 1 + (held / 0.06) ** 2 / 40) * ticks;
      // Move works in the display frame (Up is up on screen, along a standing rocket): the pad's axis is turned into the
      // design frame the part's position is stored in
      if (first) { sizeDrag = true; hangar.holding = true; audio.play(k[0] === 'm' ? 'move' : 'rotate'); const p = hangar.design.parts[hangar.sel]; v = 0; p0 = [...p.pos]; u = hangar.toDesign(new THREE.Vector3(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0)).toArray(); base = [...p.quat]; } else audio.tick(k[0] === 'm' ? 'slide' : 'ratchet');
      if (k[0] === 'm') {
        v += dir * 0.01 * per; const t = Math.round(v * 100) / 100, pos = p0.map((x, n) => clamp(Math.abs(u[n]) < 1e-6 ? x : x + u[n] * t, -L, L));
        apply((un) => hangar.setPosVec(pos, un), first);
      }
      else { v += dir * per; const t = Math.round(v); apply((u) => hangar.rotateFrom(base, axis, t, u), first); }
    }, () => { if (raf) { cancelAnimationFrame(raf); raf = 0; pending(false); } pending = null; sizeDrag = false; hangar.holding = false; renderInspector(); });
  });
  sp.querySelector('[data-reset]').addEventListener('click', () => { audio.play('rotate'); hangar.resetRotation(); });
}
function wireCtls(sp, sel) {
  const rows = Object.fromEntries(ctlRows(sel).flatMap(([, r]) => r).map((c) => [c.k, c]));
  let raf = 0, pending = null;
  const show = (k, v) => { sp.querySelector(`[data-cv="${k}"]`).textContent = rows[k].fmt(v); };
  const begin = () => { hangar.holding = true; };
  const step = (k, v, first) => {
    if (first) { applyCtl(k, v, true); return; }
    pending = [k, v];
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; applyCtl(...pending, false); }); // at most one rebuild per frame
  };
  const end = (k, v) => { cancelAnimationFrame(raf); raf = 0; if (sizeDrag) { applyCtl(k, v, false); sizeDrag = false; renderInspector(); } hangar.holding = false; };
  sp.querySelectorAll('[data-ctl]').forEach((r) => {
    const k = r.dataset.ctl;
    r.addEventListener('input', () => { audio.tick('slide', (r.value - r.min) / (r.max - r.min)); const first = !sizeDrag; if (first) begin(); sizeDrag = true; show(k, +r.value); step(k, +r.value, first); });
    r.addEventListener('change', () => end(k, +r.value));
  });
  sp.querySelectorAll('[data-fine]').forEach((b) => {
    const [k, dir] = b.dataset.fine.split(','), c = rows[k], slider = sp.querySelector(`[data-ctl="${k}"]`);
    let timer = 0, v = c.v;
    const tick = (first) => {
      v = Math.min(c.hi, Math.max(c.lo, +(v + dir * c.fine).toFixed(3)));
      slider.value = v; show(k, v); step(k, v, first); audio.tick('slide', (v - c.lo) / (c.hi - c.lo));
    };
    const stop = () => { if (!timer) return; clearTimeout(timer); clearInterval(timer); timer = 0; end(k, v); };
    b.addEventListener('pointerdown', (ev) => {
      ev.preventDefault(); b.setPointerCapture?.(ev.pointerId);
      v = +slider.value; begin(); sizeDrag = true; tick(true);
      timer = setTimeout(() => { timer = setInterval(() => tick(false), 60); }, 400); // hold to repeat
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, stop);
  });
}
function renderInspector() {
  const d = hangar.design, s = hangar.stats || analyze(d);
  $('#plane-name').value = d.name || '';
  const sel = hangar.sel >= 0 ? d.parts[hangar.sel] : null;
  const sp = $('#sel-panel');
  if (sel && sizeDrag) { /* keep the slider being dragged alive: don't rebuild the panel mid-drag */ }
  else if (sel) {
    const def = PARTS[sel.id];
    sp.hidden = false;
    const grp = hangar.symGroup(hangar.sel), mirrored = grp.length === 1 && hangar.partner(hangar.sel) === grp[0].j;
    sp.innerHTML = `<h3>${def.name}${grp.length ? ` <span class="pill">×${grp.length + 1} ${mirrored ? 'mirrored' : 'round'}</span>` : ''}</h3>
      <p class="desc">${def.desc}</p>
      <label class="lbl grp">Move</label>
      ${padHTML('move', PAD_MOVE, '<span class="pad-plane" aria-hidden="true">✈</span>')}
      <p class="pad-ro" data-ro="m">${padReadout(sel).m}</p>
      <label class="lbl grp">Line up</label>
      <div class="align">
        <span>On its part</span><button data-align="0,parent" aria-label="Centre side to side on its part"><i>⇹</i><small>Side</small></button><button data-align="1,parent" aria-label="Centre up and down on its part"><i>⇳</i><small>Up/down</small></button>
        <span>On whole vehicle</span><button data-align="0,all" aria-label="Centre side to side on the whole vehicle"><i>⇹</i><small>Side</small></button><button data-align="1,all" aria-label="Centre up and down on the whole vehicle"><i>⇳</i><small>Up/down</small></button>
      </div>
      <label class="lbl grp">Turn</label>
      ${padHTML('rot', PAD_ROT, '<button class="at-c" data-reset aria-label="Straighten"><i>⊙</i><small>Straight</small></button>')}
      <p class="pad-ro" data-ro="r">${padReadout(sel).r}</p>
      ${ctlRows(sel).map(([group, rows]) => `<label class="lbl grp">${group}</label>` + rows.map((c) => `
        <div class="ctl"><label class="lbl">${c.name} <b data-cv="${c.k}">${c.fmt(c.v)}</b></label>
          <div class="ctl-row"><button data-fine="${c.k},-1" aria-label="${c.name} down">−</button>
          <input type="range" data-ctl="${c.k}" min="${c.lo}" max="${c.hi}" step="${c.step}" value="${c.v}">
          <button data-fine="${c.k},1" aria-label="${c.name} up">+</button></div></div>`).join('')).join('')}
      <button class="wide" data-flip>⇄ Flip</button>
      <label class="lbl">Paint</label>
      <div class="swatches">${PAINTS.map((c) => `<button style="background:#${c.toString(16).padStart(6, '0')}" data-c="${c}" class="${c === sel.color ? 'on' : ''}"></button>`).join('')}</div>
      <button class="danger wide" data-del>🗑 Remove part${hangar.sel === 0 ? ' (and everything)' : ''}</button>`;
    sp.querySelector('[data-flip]').addEventListener('click', () => { hangar.flip(); audio.play('flip'); });
    sp.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => hangar.paint(+b.dataset.c)));
    sp.querySelector('[data-del]').addEventListener('click', () => hangar.deleteSel());
    sp.querySelectorAll('[data-align]').forEach((b) => b.addEventListener('click', () => { const [ax, to] = b.dataset.align.split(','); if (hangar.alignSel(+ax, to)) audio.play('move'); else ui.hint('Already lined up'); }));
    wireCtls(sp, sel); wirePads(sp, sel);
  } else sp.hidden = true;
  const marginPct = clamp(s.margin, -0.5, 1);
  const balPos = clamp(50 + marginPct * 60, 4, 96);
  $('#stats').innerHTML = `
    <h3>${d.parts.length ? words(vehicleKind(s)).check : 'Empty hangar'}</h3>
    <div class="stat-grid">
      <div><label>Mass</label><b>${fmt(s.mass)} kg</b></div>
      <div><label>Parts</label><b>${d.parts.length}</b></div>
      ${s.car && !s.heli && s.wingArea < 0.5 ? `<div><label>Power/Weight</label><b>${fmt(s.grip, 2)}</b></div>
      <div><label>Wheels</label><b>${s.wheels} (${s.driveWheels} driven)</b></div>` : s.heli ? `<div><label>Lift/Weight</label><b>${fmt(s.hover, 2)}</b></div>
      <div><label>Rotors</label><b>${s.rotors} + ${s.tailRotors} tail</b></div>` : `<div><label>Thrust/Weight</label><b>${fmt(s.tw, 2)}</b></div>
      <div><label>Engines</label><b>${s.engines}</b></div>
      <div><label>Wing area</label><b>${fmt(s.wingArea, 1)} m²</b></div>
      <div><label>Stall speed</label><b>${Number.isFinite(s.stall) ? fmt(s.stall * (settings.units === 'metric' ? 3.6 : 1.944)) + (settings.units === 'metric' ? ' km/h' : ' kt') : '—'}</b></div>`}
    </div>
    ${s.heli || (s.car && s.wingArea < 0.5) ? '' : `<label class="lbl">Balance <small>(<span style="color:#ffd400">●</span> mass &nbsp;<span style="color:#3ab0ff">●</span> lift)</small></label>
    <div class="balance"><div class="zone"></div><div class="needle" style="left:${balPos}%"></div><span class="l">tail-heavy</span><span class="r">nose-heavy</span></div>`}
    <ul class="warnings">${s.warnings.map(([k, t]) => `<li class="${k}">${t}</li>`).join('')}</ul>`;
  if (!hangar.symAllowed(hangar.symMode)) hangar.symMode = 2; // 3 / 4 round the body are for rockets only
  for (const b of document.querySelectorAll('#sym-seg [data-sym]')) { b.hidden = !hangar.symAllowed(+b.dataset.sym); const on = +b.dataset.sym === hangar.symMode; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }
  $('#btn-bal').classList.toggle('on', hangar.showBalance); $('#btn-bal').setAttribute('aria-pressed', hangar.showBalance); $('#btn-bal .bal-txt').textContent = hangar.showBalance ? 'Dots on' : 'Dots off';
  $('#btn-fly').disabled = !d.parts.length; $('#btn-tunnel').disabled = !d.parts.length;
  $('#btn-fly').textContent = `${words(vehicleKind(s)).go} ▶`; // FLY, DRIVE (cars and bikes) or SAIL (boats)
  $('#placing-bar').hidden = !hangar.placing;
  if (hangar.placing) $('#placing-bar span').textContent = `Placing: ${PARTS[hangar.placing].name}`;
  LS.set('current', hangar.design);
}
hangar.onChange = () => { renderInspector(); };

$('#plane-name').addEventListener('input', (e) => { hangar.design.name = e.target.value; LS.set('current', hangar.design); });
const undo = () => { if (hangar.undoStack.length) audio.play('undo'); hangar.undo(); }, redo = () => { if (hangar.redoStack.length) audio.play('redo'); hangar.redo(); };
$('#btn-undo').addEventListener('click', undo);
$('#btn-redo').addEventListener('click', redo);
for (const b of document.querySelectorAll('#sym-seg [data-sym]')) b.addEventListener('click', () => { audio.play('select'); hangar.applySymmetry(+b.dataset.sym); renderInspector(); });
hangar.showBalance = LS.get('showBalance', true); // the balance dots: on unless the player switched them off (remembered)
$('#btn-bal').addEventListener('click', () => { hangar.showBalance = !hangar.showBalance; LS.set('showBalance', hangar.showBalance); audio.play('click'); hangar.rebuild(); ui.hint(hangar.showBalance ? 'Balance dots on: yellow = weight, blue = lift' : 'Balance dots off'); });
$('#btn-frame').addEventListener('click', () => hangar.frame());
$('#placing-bar button').addEventListener('click', () => { hangar.cancelPlacing(); buildPalette(); });
$('#btn-save').addEventListener('click', () => { audio.init(); saveCurrent(); });
$('#btn-planes').addEventListener('click', () => { audio.init(); planesModal(); });
$('#btn-settings').addEventListener('click', () => settingsModal());
$('#btn-help').addEventListener('click', () => helpModal());
$('#btn-fly').addEventListener('click', () => { audio.init(); flightModal(); });
$('#btn-tunnel').addEventListener('click', () => openTunnel());
$('#btn-toggle-left').addEventListener('click', () => document.body.classList.toggle('hide-left'));
$('#btn-toggle-right').addEventListener('click', () => document.body.classList.toggle('hide-right'));
window.addEventListener('keydown', (e) => {
  if (state !== 'hangar' || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.key === 'Escape') { hangar.cancelPlacing(); hangar.sel = -1; hangar.updateSelection(); buildPalette(); renderInspector(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && hangar.sel >= 0) hangar.deleteSel();
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.shiftKey ? redo() : undo(); e.preventDefault(); }
});

// For analytics: preset planes by name; anything built or changed by the player is just 'custom' (their names stay on the device)
const planeLabel = (d) => presets.find((p) => p.name === d.name && p.parts.length === d.parts.length)?.name || 'custom';
const buildStats = trackHangar(hangar, planeLabel); // what gets built and how (anonymous; see buildStats.js)
const planeKind = (st) => (st.heli ? 'helicopter' : st.car && st.wingArea < 0.5 ? 'car' : st.floats ? 'seaplane' : 'plane');
// Save the vehicle on the hangar floor into "My vehicles" under its name (same name = overwrite that save).
function saveCurrent() {
  if (!hangar.design.parts.length) { ui.hint('Build something first!'); return; }
  const mine = LS.get('designs', []), name = (hangar.design.name || '').trim() || 'My Vehicle';
  hangar.design.name = name; $('#plane-name').value = name;
  const i = mine.findIndex((d) => d.name === name), c = cloneDesign(hangar.design);
  if (i >= 0) mine[i] = c; else mine.push(c);
  LS.set('designs', mine); audio.play('save');
  const key = designKey(c); // its picture for the Vehicles menu, drawn on the next frame
  if (!savedThumbs()[key]) renderThumb(c).then((url) => url && storeThumb(key, url, LS.get('designs', []).map(designKey)));
  analytics.capture('plane_saved', { parts: c.parts.length, overwrite: i >= 0, saved_planes: mine.length, design: designSummary(hangar.design, analyze(hangar.design), buildStats.base) });
  ui.hint(`Saved “${name}” — find it in Vehicles`);
}
function planesModal() {
  const mine = LS.get('designs', []);
  const card = (d, i, kind) => { const s = analyze(d); return `<div class="plane-card"><button class="pc-pic" data-pic="${kind}:${i}" data-load="${kind}:${i}" aria-label="Load"></button><b>${d.name}</b><small>${d.desc || `${d.parts.length} parts · ${fmt(s.mass)} kg`}</small><div class="row2"><button data-load="${kind}:${i}" class="primary">Load</button>${kind === 'mine' ? `<button data-delp="${i}" class="danger">Delete</button>` : ''}</div></div>`; };
  const m = ui.modal(`
    <h2>Vehicles</h2>
    <div class="tabs"><button class="on" data-tab="presets">Hangar classics</button><button data-tab="mine">My vehicles (${mine.length})</button><button data-tab="share">Share / import</button></div>
    <div data-pane="presets" class="plane-grid">${presets.map((d, i) => card(d, i, 'preset')).join('')}<div class="plane-card"><div class="pc-pic blank">＋</div><b>Blank sheet</b><small>Start from nothing.</small><div class="row2"><button data-new class="primary">New</button></div></div></div>
    <div data-pane="mine" class="plane-grid" hidden>${mine.map((d, i) => card(d, i, 'mine')).join('') || '<p>No saved vehicles yet.</p>'}<div class="plane-card"><div class="pc-pic blank">💾</div><b>Save current</b><small>“${hangar.design.name}”</small><div class="row2"><button data-save class="primary">Save</button></div></div></div>
    <div data-pane="share" hidden>
      <p>Copy this code to share <b>${hangar.design.name}</b>:</p>
      <textarea readonly rows="3" id="share-code">${encodeDesign(hangar.design)}</textarea>
      <div class="row2"><button id="copy-code">Copy code</button></div>
      <p>Paste a code to import a vehicle:</p>
      <textarea rows="3" id="import-code" placeholder="paste code here"></textarea>
      <div id="import-preview" class="import-preview" hidden></div>
      <div class="row2"><button id="import-btn" class="primary">Import</button></div>
    </div>
    <div class="modal-foot"><button data-close>Close</button></div>`, 'wide');
  const el = m.el;
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { el.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b)); el.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== b.dataset.tab)); }));
  el.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => { const [k, i] = b.dataset.load.split(':'); hangar.load(k === 'preset' ? presets[+i] : mine[+i]); buildStats.setBase(k === 'preset' ? presets[+i].name : 'saved'); audio.play('load'); m.close(); analytics.capture('plane_loaded', { source: k, plane: k === 'preset' ? presets[+i].name : 'custom' }); }));
  el.querySelectorAll('[data-delp]').forEach((b) => b.addEventListener('click', () => { mine.splice(+b.dataset.delp, 1); LS.set('designs', mine); storeThumb(null, null, mine.map(designKey)); m.close(); planesModal(); }));
  el.querySelector('[data-new]').addEventListener('click', () => { hangar.load({ name: 'My Vehicle', parts: [] }); analytics.capture('plane_loaded', { source: 'blank' }); activeCat = 'fuselage'; buildPalette(); m.close(); ui.hint('Pick a body to start'); });
  el.querySelector('[data-save]').addEventListener('click', () => { saveCurrent(); m.close(); });
  el.querySelector('#copy-code').addEventListener('click', () => { const t = el.querySelector('#share-code'); t.select(); navigator.clipboard?.writeText(t.value).then(() => ui.hint('Copied!'), () => document.execCommand('copy')); });
  let previewT; // a look at a pasted vehicle before loading it
  el.querySelector('#import-code').addEventListener('input', (e) => {
    clearTimeout(previewT); previewT = setTimeout(() => {
      const box = el.querySelector('#import-preview'); let d = null;
      try { d = e.target.value.trim() ? decodeDesign(e.target.value) : null; } catch { /* not a code (yet) */ }
      box.hidden = !d?.parts.length; if (box.hidden) return;
      box.innerHTML = `<div class="pc-pic"></div><div><b>${esc(d.name)}</b><small>${d.parts.length} parts · ${fmt(analyze(d).mass)} kg</small></div>`;
      const pic = box.firstChild; renderThumb(d, { alive: () => pic.isConnected }).then((url) => url && showPic(pic, url));
    }, 250);
  });
  el.querySelector('#import-btn').addEventListener('click', () => { try { hangar.load(decodeDesign(el.querySelector('#import-code').value)); audio.play('load'); m.close(); ui.hint('Imported!'); buildStats.setBase('import'); analytics.capture('plane_loaded', { source: 'import' }); } catch (e) { ui.hint('That code didn’t work'); } });
  // pictures: stock ones from assets/thumbs/ (drawn live if a vehicle changed since they were made), saved ones from
  // localStorage (drawn now if missing). Placeholders shimmer until then; drawing stops when the menu closes.
  const alive = () => el.isConnected, saved = savedThumbs(), keep = mine.map(designKey);
  stockThumbs().then((ix) => presets.forEach((d, i) => {
    const pic = el.querySelector(`[data-pic="preset:${i}"]`), key = designKey(d), slug = presetSlug(d.name);
    if (ix?.[slug] === key) showPic(pic, `assets/thumbs/${slug}.webp`, () => livePreset(d, key, pic, alive));
    else livePreset(d, key, pic, alive);
  }));
  mine.forEach((d, i) => {
    const pic = el.querySelector(`[data-pic="mine:${i}"]`), key = keep[i];
    if (saved[key]) showPic(pic, saved[key]);
    else renderThumb(d, { alive }).then((url) => { if (!url) return; storeThumb(key, url, LS.get('designs', []).map(designKey)); showPic(pic, url); });
  });
}
const livePictures = new Map(); // stock vehicles whose pre-made picture is out of date: drawn once a session
function livePreset(d, key, pic, alive) {
  if (livePictures.has(key)) { showPic(pic, livePictures.get(key)); return; }
  renderThumb(d, { size: STOCK_SIZE, quality: 0.88, alive }).then((url) => { if (!url) return; livePictures.set(key, url); showPic(pic, url); });
}
function showPic(pic, url, onError) {
  if (!pic?.isConnected) return;
  const img = new Image(); img.alt = ''; img.decoding = 'async';
  img.onload = () => pic.classList.add('ready');
  img.onerror = () => { img.remove(); onError?.(); };
  img.src = url; pic.replaceChildren(img);
}

function timeLabel(t) { const h = Math.floor(t), mm = Math.round((t - h) * 60); const lab = t < 5 || t > 20.5 ? 'Night' : t < 7.5 ? 'Dawn' : t < 11 ? 'Morning' : t < 15 ? 'Midday' : t < 18 ? 'Afternoon' : 'Sunset'; return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${lab}`; }
// Moon phase choices for the flight: [id, label, moon age in days (null = today's real phase)]
const MOONS = [['real', 'Tonight’s real moon', null], ['full', 'Full', 14.77], ['half', 'Half', 7.38], ['crescent', 'Crescent', 3.5], ['new', 'No moon', 0]];
if (LOCATIONS[flightCfg.location]?.hidden || !LOCATIONS[flightCfg.location]) flightCfg.location = 'islands'; // hidden/removed places move to Bora Bora
// the ground start's name in the flight setup: where this vehicle will really start (see buildFlight)
function groundStartLabel(s, loc) { return s.vertical ? 'On the launch pad' : s.heli && LOCATIONS[loc]?.city?.helipads?.some((h) => h.start) ? 'On the rooftop helipad' : 'On the runway'; }
function boatChips() {
  const cur = BOAT_STARTS.includes(flightCfg.boatStart) ? flightCfg.boatStart : 'marina';
  const chip = (id, label, extra = '') => `<button data-bs="${id}" class="${cur === id ? 'on' : ''}"${extra}>${label}</button>`;
  return chip('marina', 'At the marina') + chip('waterpark', 'At the water park', ` data-wpark${LOCATIONS[flightCfg.location]?.waterPark ? '' : ' hidden'}`) + chip('water', 'Out on the water') + chip('runway', 'On the runway');
}
// cars' and bikes' start choices (data-ls: flightCfg.landStart): the stunt park (the default), a street, the runway, and
// the canyon jump where there is one (shown for the picked location)
function landChips(amphib = false) {
  const cur = LAND_STARTS.includes(flightCfg.landStart) || flightCfg.landStart === 'runway' || (amphib && AFLOAT_STARTS.includes(flightCfg.landStart)) ? flightCfg.landStart : 'park';
  const chip = (id, label, extra = '') => `<button data-ls="${id}" class="${cur === id ? 'on' : ''}"${extra}>${label}</button>`;
  return chip('park', 'At the stunt park') + chip('road', 'On the road') + chip('runway', 'On the runway') + chip('evel', 'Daredevil canyon jump', ` data-evel${LOCATIONS[flightCfg.location]?.stunts?.evel ? '' : ' hidden'}`)
    + (amphib ? chip('marina', 'At the marina') + chip('water', 'Out on the water') : '');
}
function flightModal() {
  const s = analyze(hangar.design), kind = vehicleKind(s), W = words(kind);
  const m = ui.modal(`
    <h2>${W.ready}: ${hangar.design.name}</h2>
    <label class="lbl">Location</label>
    <div class="choice-row">${Object.values(LOCATIONS).filter((l) => !l.hidden).map((l) => `<button class="loc-card ${l.id}${flightCfg.location === l.id ? ' on' : ''}" data-loc="${l.id}"><span class="loc-online" data-online="${l.id}"></span><b>${l.name}</b><small>${l.desc}</small></button>`).join('')}</div>
    <div class="mp-online">
      <div class="mp-head"><b>${W.verb[0].toUpperCase() + W.verb.slice(1)} together</b><div class="chips"><button data-on="1" class="${flightCfg.online !== false ? 'on' : ''}">With others</button><button data-on="0" class="${flightCfg.online === false ? 'on' : ''}">Alone</button></div>
        <label class="mp-name">Your name <input id="mp-name" maxlength="16" autocomplete="off" spellcheck="false" value="${esc(net.name)}"></label></div>
      <div id="mp-list"></div>
    </div>
    <label class="lbl">Time of day <span id="tlab">${timeLabel(flightCfg.time)}</span></label>
    <input type="range" min="0" max="24" step="0.25" value="${flightCfg.time}" id="time" class="time-slider">
    <label class="lbl">Moon</label>
    <div class="chips">${MOONS.map(([k, n]) => `<button data-moon="${k}" class="${(flightCfg.moon || 'real') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <label class="lbl">Weather</label>
    <div class="chips">${Object.entries(WEATHER).map(([k, w]) => `<button data-w="${k}" class="${flightCfg.weather === k ? 'on' : ''}">${w.name}</button>`).join('')}</div>
    <label class="lbl">${modeChoice(kind, REALISM.pilot).label}</label>
    <div class="choice-row" id="mode-row">${Object.values(REALISM).map((r) => { const c = modeChoice(kind, r); return `<button class="opt-card${flightCfg.realism === r.id ? ' on' : ''}" data-r="${r.id}"><b>${c.name}</b><small>${c.desc}</small></button>`; }).join('')}</div>
    <label class="lbl">Mode</label>
    <div class="choice-row">${Object.entries(MODES).map(([k, mo]) => `<button class="opt-card${flightCfg.mode === k ? ' on' : ''}" data-m="${k}"><b>${k === 'free' && isLand(kind) ? 'Free Drive' : mo.name}</b><small>${mo.desc}</small></button>`).join('')}</div>
    <label class="lbl">Start</label>
    <div class="start-row"><div class="chips">${s.car && !s.heli ? landChips(!!s.boat) : s.boat ? boatChips() : `<button data-s="runway" class="${flightCfg.start === 'runway' ? 'on' : ''}">${groundStartLabel(s, flightCfg.location)}</button><button data-s="air" class="${flightCfg.start === 'air' ? 'on' : ''}">In the air</button>${s.floats ? `<button data-s="water" class="${flightCfg.start === 'water' ? 'on' : ''}">On the water</button>` : ''}`}</div>
    <div class="start-go"><button data-close>Back</button><button class="primary big" id="go">${W.go} ▶</button></div></div>`, 'wide');
  const el = m.el;
  const pick = (attr, key) => el.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener('click', () => { flightCfg[key] = b.dataset[attr]; el.querySelectorAll(`[data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b)); audio.play('click'); }));
  el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', () => { const e = el.querySelector('[data-evel]'); if (e) e.hidden = !LOCATIONS[b.dataset.loc]?.stunts?.evel; const p = el.querySelector('[data-wpark]'); if (p) p.hidden = !LOCATIONS[b.dataset.loc]?.waterPark; })); // the canyon jump and the water park: only where there is one
  pick('loc', 'location'); pick('w', 'weather'); pick('r', 'realism'); pick('m', 'mode'); pick('s', 'start'); pick('ls', 'landStart'); pick('bs', 'boatStart'); pick('moon', 'moon');
  el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', () => { const r = el.querySelector('[data-s="runway"]'); if (r) r.textContent = groundStartLabel(s, flightCfg.location); })); // (a helicopter in New York: the rooftop helipad)
  el.querySelector('#time').addEventListener('input', (e) => { flightCfg.time = +e.target.value; el.querySelector('#tlab').textContent = timeLabel(flightCfg.time); });
  // ----- online sessions: everyone at a location flies together unless they pick "Alone" -----
  const list = el.querySelector('#mp-list');
  const renderOnline = () => {
    if (!list.isConnected) return;
    const on = flightCfg.online !== false, loc = flightCfg.location;
    el.querySelector('.mp-online').classList.toggle('off', !on);
    for (const b of el.querySelectorAll('[data-online]')) {
      const n = net.sessionsAt(b.dataset.online).reduce((a, r) => a + Math.max(0, r.count), 0);
      b.textContent = on && n ? `👥 ${n} flying` : ''; b.hidden = !(on && n);
    }
    if (!on) { list.innerHTML = `<p class="mp-note">You’ll ${W.verb} on your own. Nobody else will see your vehicle.</p>`; return; }
    const rows = net.sessionsAt(loc).filter((r) => r.count > 0);
    const target = rows.find((r) => r.count < r.max);
    const sess = rows.map((r) => `<div class="mp-row${r === target ? ' target' : ''}"><div><b>Session ${r.n}</b> · ${r.count} pilot${r.count === 1 ? '' : 's'}: ${r.names.slice(0, 4).map(esc).join(', ')}${r.names.length > 4 ? '…' : ''}
        <small>${esc(WEATHER[r.cfg.weather]?.name || '')}${Number.isFinite(r.cfg.time) ? ` · ${timeLabel(r.cfg.time)}` : ''}</small></div>
        <button data-join="${r.n}" ${r.count >= r.max ? 'disabled' : ''}>${r.count >= r.max ? 'Full' : 'Join'}</button></div>`).join('');
    const status = net.scanning && !rows.length ? 'Looking for other pilots…'
      : net.scanError ? `Couldn’t check who’s online. ${W.go} will try again, or ${W.verb} alone if there’s no internet.`
      : target ? `${W.go} joins <b>Session ${target.n}</b> (it keeps its own time of day and weather).`
      : `Nobody’s here at ${esc(LOCATIONS[loc].name)} yet. ${W.go} starts a session, and anyone who comes here joins you.`;
    list.innerHTML = `${sess}<p class="mp-note">${status}</p>${rows.length ? `<button class="mp-new" data-newsess>+ Start a new session with my time and weather</button>` : ''}`;
    list.querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', () => fly({ join: +b.dataset.join })));
    list.querySelector('[data-newsess]')?.addEventListener('click', () => fly({ host: true }));
  };
  const scan = () => { if (flightCfg.online !== false && !net.scanning) net.scan(Object.keys(LOCATIONS), renderOnline); renderOnline(); };
  el.querySelectorAll('[data-loc]').forEach((b) => b.addEventListener('click', renderOnline));
  el.querySelectorAll('[data-on]').forEach((b) => b.addEventListener('click', () => { flightCfg.online = b.dataset.on === '1'; el.querySelectorAll('[data-on]').forEach((x) => x.classList.toggle('on', x === b)); audio.play('click'); scan(); }));
  el.querySelector('#mp-name').addEventListener('input', (e) => net.setName(e.target.value));
  const rescan = setInterval(() => { if (!list.isConnected) { clearInterval(rescan); return; } scan(); }, 15000);
  scan();
  const fly = async (choice) => {
    LS.set('flight', flightCfg); m.close(); clearInterval(rescan);
    if (!choice) { startFlight(); return; }
    const load = $('#loading'), txt = load.querySelector('p'); load.classList.add('show'); txt.textContent = 'Finding other pilots…';
    let o = null, err = null;
    try { o = await net.connect(flightCfg, choice); } catch (e) { console.warn(e); err = e; net.leave(); }
    txt.textContent = 'Generating world…';
    startFlight(o || {});
    if (err) setTimeout(() => hud.toast(choice.auto ? `Couldn’t go online, so you’re ${W.ing} alone.` : `${err.message} ${W.ing[0].toUpperCase() + W.ing.slice(1)} alone.`, 'bad'), 1500);
  };
  el.querySelector('#go').addEventListener('click', () => fly(flightCfg.online !== false ? { auto: true } : null));
}

function buildInfo() {
  const when = BUILT ? new Date(BUILT).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'local dev build';
  return `Skywright ${VERSION} · build ${COMMIT} · ${when}`;
}
// ---------- updates ----------
// The deployed src/version.js is the source of truth: poll it (a ~200-byte no-store fetch) and when its COMMIT differs
// from the one we're running, wipe the offline cache and reload. Relying on the browser's service-worker update alone
// was unreliable: it only checks on load / every 10 min / on refocus, and its all-or-nothing precache can fail on flaky wifi.
let updatePending = false, lastInput = 0, settingsRestart = false; // (settingsRestart: Smooth edges or Background threads changed in flight: reload when it ends)
// Smooth edges (the canvas's MSAA) and Background threads (the stream pool) are fixed for the session: a change reloads,
// at once in the hangar, when the flight ends from the pause menu
const restartWanted = () => (settings.smoothEdges !== false) !== (MSAA ?? settings.smoothEdges !== false) || poolSize(settings.threads) !== POOL || chooseRenderer(settings, failsNow(), VERSION).renderer !== RENDERER; /* (the choice as the settings are now: a quality changed in play does not restart by itself, only a restart wanted for another reason, or the Renderer chips, meet it) */
function restartForSettings(what) {
  settingsRestart = restartWanted(); if (!settingsRestart) return;
  if (state === 'hangar') { ui.hint(`Restarting to change ${what}…`); setTimeout(() => location.reload(), 800); } else ui.hint(`${what[0].toUpperCase() + what.slice(1)} changes when this flight ends`);
}
for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(ev, () => { lastInput = performance.now(); }, { capture: true, passive: true });
async function liveCommit() {
  const txt = await (await fetch(`src/version.js?t=${Date.now()}`, { cache: 'no-store' })).text();
  return (txt.match(/COMMIT = '([^']+)'/) || [])[1] || null;
}
async function reloadFresh() {
  if (window.caches) for (const k of await caches.keys()) await caches.delete(k); // scripts then come from the network
  location.reload();
}
// Called when the hangar is idle: no modal open and no touches for a few seconds, so nobody gets yanked mid-drag.
function applyUpdateWhenIdle() {
  if (state !== 'hangar') { updatePending = true; return; } // flights reload when they end
  const busy = $('#modal-root').style.display === 'block' || performance.now() - lastInput < 4000 || hangar.placing || net.active; // don't drop a multiplayer room either
  if (busy) { setTimeout(applyUpdateWhenIdle, 2000); return; }
  if (isoOnly) { setTimeout(() => location.reload(), 300); return; } // (only for cross-origin isolation: the same version, the caches kept)
  ui.hint('Updating to the latest version…'); setTimeout(reloadFresh, 800);
}
// Not cross-origin isolated, but the service worker now in control would make it so (an update's new sw.js took over
// after this page had loaded, as on the tablet the first time: the update's reload came before it did): reloaded at
// the same moments as an update, keeping the caches (index.html; #404)
let isoOnly = false, isoAsked = false;
async function isoCheck() {
  if (globalThis.crossOriginIsolated || isoAsked || !navigator.serviceWorker?.controller) return;
  const r = await fetch('sw.js?iso', { cache: 'no-store' }).catch(() => null); // (answered by the service worker: its headers say whether it isolates)
  if (!r?.headers.get('cross-origin-embedder-policy') || globalThis.crossOriginIsolated || isoAsked) return;
  isoAsked = true; if (!updatePending) isoOnly = true; applyUpdateWhenIdle();
}
let checking = false;
async function autoCheckUpdate() {
  isoCheck();
  if (checking || COMMIT === 'dev' || document.hidden || !navigator.onLine) return;
  checking = true;
  try {
    const live = await liveCommit();
    if (!live || live === 'dev' || live === COMMIT) return;
    // loop guard: if a reload didn't bring in this build (CDN still propagating), try it at most once a minute
    const tried = JSON.parse(sessionStorage.getItem('skywright.updTried') || 'null');
    if (tried && tried.live === live && Date.now() - tried.t < 60000) return;
    sessionStorage.setItem('skywright.updTried', JSON.stringify({ live, t: Date.now() }));
    isoOnly = false; applyUpdateWhenIdle();
  } catch { /* offline or server hiccup: next poll */ } finally { checking = false; }
}
// Settings button: same check, with feedback, and it reloads even on a dev build.
async function updateNow(status) {
  status.textContent = 'Checking…';
  try {
    const live = await liveCommit();
    if (live && live === COMMIT && COMMIT !== 'dev') { status.textContent = 'You have the latest version ✓'; return; }
    status.textContent = live && live !== 'dev' ? `Updating to build ${live}…` : 'Reloading…';
    setTimeout(reloadFresh, 400);
  } catch (e) { status.textContent = 'Couldn’t reach the server. Are you online?'; }
}
// ---------- what's new ----------
// After an update brings in a higher VERSION, list what changed since the version this player last saw.
function whatsNewModal(entries, title = 'What’s new ✨') {
  const MAX = 10, shown = entries.slice(0, MAX);
  const m = ui.modal(`<h2>${title}</h2>
    <div class="whats-new">${shown.map((e, i) => `<section${i ? '' : ' class="latest"'}>
      <h4>Version ${e.v}</h4><ul>${e.items.map((t) => `<li>${t}</li>`).join('')}</ul></section>`).join('')}
    ${entries.length > MAX ? `<p class="more">…and ${entries.length - MAX} more updates before that.</p>` : ''}</div>
    <div class="modal-foot"><button data-close class="primary">Let’s fly!</button></div>`);
  m.el.querySelector('[data-close]').addEventListener('click', () => audio.play('click'));
}
function maybeShowWhatsNew() {
  // 1.11.0 is the last release before this popup existed, so a player with saved stuff but no record has seen at least that.
  // A brand-new player starts at the current version with no popup.
  const LEGACY_SEEN = '1.11.0';
  let seen = LS.get('seenVersion', null) || (returningPlayer ? LEGACY_SEEN : VERSION);
  // One-time repair: 1.13–1.17 showed pre-popup players only the newest release, so they never heard about
  // helicopters (1.12). Rewind them once so they get the full list.
  if (!LS.get('seenRepair1', false)) { if (newer(seen, LEGACY_SEEN) && !newer(seen, '1.17.0')) seen = LEGACY_SEEN; LS.set('seenRepair1', true); }
  LS.set('seenVersion', VERSION);
  if (!newer(VERSION, seen)) return;
  const entries = changesSince(seen, VERSION);
  if (!entries.length) return;
  // let the splash fade first, and don't cover another modal or a flight
  setTimeout(() => { if (state === 'hangar' && $('#modal-root').style.display !== 'block') whatsNewModal(entries); }, 1200);
}
function settingsModal(onClose = null) {
  const m = ui.modal(`
    <h2>Settings</h2>
    <label class="lbl">Graphics</label><div class="chips">${['auto', 'low', 'medium', 'high', 'ultra'].map((q) => `<button data-q="${q}" class="${settings.quality === q ? 'on' : ''}">${q === 'auto' ? 'Auto (recommended)' : q[0].toUpperCase() + q.slice(1)}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">Auto picks ${autoTier[0].toUpperCase() + autoTier.slice(1)} on this device. Ultra adds far-reaching shadows, ambient occlusion, sun shafts and sharper edges: for desktop graphics cards. A new tier applies fully from the next flight.</p>
    <label class="check"><input type="checkbox" id="fps" ${settings.showFps ? 'checked' : ''}> Show frame rate</label>
    <label class="check"><input type="checkbox" id="aa" ${settings.smoothEdges !== false ? 'checked' : ''}> Smooth edges (turning it off can make a tablet faster; the game restarts to change it)</label>
    <label class="check"><input type="checkbox" id="farcity" ${settings.farCity !== false ? 'checked' : ''}> Whole city and forests to the horizon (simple far buildings and treetops; turning it off can make a tablet faster)</label>
    <label class="lbl">Resolution</label><div class="chips">${[['auto', 'Auto'], ['0.5', '50%'], ['0.75', '75%'], ['1', '100%'], ['full', 'Full']].map(([v, n]) => `<button data-res="${v}" class="${String(settings.resolution) === v ? 'on' : ''}">${n}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">Auto makes the picture sharper or softer to keep the game smooth. The others stay put (Full: every pixel of this screen, ${Math.round(screen.width * (window.devicePixelRatio || 1))}×${Math.round(screen.height * (window.devicePixelRatio || 1))}).</p>
    <label class="lbl">Rock relief</label><div class="chips">${[['auto', 'Auto'], ['0', 'Off'], ['1', 'Simple'], ['2', 'Full']].map(([v, n]) => `<button data-rr="${v}" class="${String(settings.rockRelief) === v ? 'on' : ''}">${n}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">Ledges and cracks on the cliffs that catch the sun (the Grand Canyon, Lauterbrunnen). Simple is cheaper; Off is fastest. Auto: Simple at Low, Full above.</p>
    <label class="lbl">Cliff detail</label><div class="chips">${[['auto', 'Auto'], ['0', 'Off'], ['1', 'Low'], ['2', 'Full']].map(([v, n]) => `<button data-cd="${v}" class="${String(settings.cliffDetail) === v ? 'on' : ''}">${n}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">Real sheer walls and ledges from survey data, near the plane (the Grand Canyon). Low reaches less far and uses fewer triangles; Off is fastest. Auto: Low at Low, Full above. Changes on the next flight.</p>
    <label class="lbl">Frame pacing</label><div class="chips">${[['auto', 'Auto'], ['off', 'Off'], ['smooth', 'Smooth'], ['steady', 'Steady 30']].map(([v, n]) => `<button data-pace="${v}" class="${settings.pacing === v ? 'on' : ''}"${!CLASSIC && v === 'smooth' ? ' disabled' : ''}>${n}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">When the graphics chip is the limit. Off: a new frame as often as possible. Smooth: a new frame only when the chip has nearly finished the last ones (evener frames, quicker response). Steady 30: Smooth, and at most 30 frames a second, evenly spaced. Auto: Steady 30 on phones and tablets, Off elsewhere.${CLASSIC ? '' : ' With the New renderer the chip never has more than 2 frames queued whatever is set, so Off already behaves as Smooth (greyed); Steady 30 is the same as with Classic.'}</p>
    <label class="lbl">Background threads</label><div class="chips">${['auto', '1', '2', '4'].map((t) => `<button data-th="${t}" class="${String(settings.threads) === t ? 'on' : ''}">${t === 'auto' ? `Auto (${AUTO_POOL})` : t}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">Helpers that build the world around you while you fly. Fewer can make a tablet smoother; places fill in a little slower. The game restarts to change it.</p>
    <label class="lbl">Units</label><div class="chips"><button data-u="imperial" class="${settings.units === 'imperial' ? 'on' : ''}">Knots &amp; feet</button><button data-u="metric" class="${settings.units === 'metric' ? 'on' : ''}">km/h &amp; metres</button></div>
    <label class="lbl">Touch steering</label><div class="chips"><button data-cm="stick" class="${settings.controlMode === 'stick' ? 'on' : ''}">On-screen stick</button><button data-cm="tilt" class="${settings.controlMode === 'tilt' ? 'on' : ''}">Tilt the tablet</button></div>
    <label class="lbl">On-screen controls</label><div class="chips">${['auto', 'on', 'off'].map((t) => `<button data-t="${t}" class="${settings.touch === t ? 'on' : ''}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" id="inv" ${settings.invert ? 'checked' : ''}> Invert pitch (push stick forward / up-arrow to climb)</label>
    <label class="lbl">Sound</label>
    <label class="check"><input type="checkbox" id="callouts" ${settings.callouts ? 'checked' : ''}> Voice callouts (altitude on landing, stall, pull up)</label>
    <div class="mixer">${[['master', 'Volume'], ['engines', 'Engines'], ['world', 'Wind & world'], ['fx', 'Effects'], ['music', 'Music']].map(([k, n]) =>
      `<label>${n}</label><input type="range" min="0" max="1" step="0.02" value="${settings.mix[k]}" data-mix="${k}"><b data-mixv="${k}">${Math.round(settings.mix[k] * 100)}</b>`).join('')}</div>
    <label class="lbl">Privacy</label>
    <label class="check"><input type="checkbox" id="stats" ${settings.analytics !== false ? 'checked' : ''}> Share anonymous usage stats (which vehicles and places get used, frame rate, errors). No names or locations.</label>
    ${CLASSIC && (F || state === 'hangar') ? '<div class="update-row"><button id="gbench">Measure graphics speed</button><span class="version" style="text-align:left">Times what each part of this view costs the graphics chip (about a minute; the picture may flicker).</span></div>' : ''}
    <details class="dev"${settings.renderer || RENDERER !== 'classic' ? ' open' : ''}><summary class="lbl">Developer</summary>
      <label class="lbl">Renderer</label><div class="chips">${[['auto', 'Automatic (New at Low)'], ['new', 'New'], ['classic', 'Classic']].map(([v, n]) => `<button data-gfx="${v}" class="${(settings.renderer === 'new' || settings.renderer === 'classic' ? settings.renderer : 'auto') === v ? 'on' : ''}">${n}</button>`).join('')}</div>
      <p class="version" style="margin:6px 0 4px;text-align:left">Running now: <b id="gfxnow">${CHOICE.auto ? 'Automatic: ' : ''}${RENDERER === 'new' ? 'New' : 'Classic'} (${CHOICE.reason === 'chosen' ? 'chosen here' : CHOICE.reason})</b>. Automatic runs New when the saved quality is Low and Classic otherwise; it picks again at each start, so a quality change in play never switches renderer. If New cannot start on this device twice in a row, Automatic keeps Classic until the game is updated. The game restarts to change it.${settings.rendererFellBack ? ' New stopped working last time.' : ''}</p>
      <div class="update-row"><button id="gfxcmp"${state === 'hangar' ? '' : ' disabled'}>Renderer comparison (about ${GFX_COMPARE_MIN} minutes)</button><span class="version" style="text-align:left">For the developers (#642): flies one route over New York three times, Classic, New, Classic, each once the city has loaded, restarting the game in between, then shows the numbers and sends them. Your settings are put back after.${state === 'hangar' ? '' : ' From the hangar only.'}</span></div>
      <div class="update-row"><button id="gfxdiag"${state === 'hangar' ? '' : ' disabled'}>Renderer diagnostics (about ${GFX_DIAG_MIN} minutes)</button><span class="version" style="text-align:left">For the developers (#642): holds a plane over New York in New, then Classic, waits for the city to finish loading, and times short experiments against the plain view between them (a smaller canvas, parts of the world hidden, other frame policies), then shows the numbers and sends them. Your settings are put back after.${state === 'hangar' ? '' : ' From the hangar only.'}</span></div>
    </details>
    <p class="version">${buildInfo()} · device ${analytics.id}</p>
    <div class="update-row"><button id="upd">Check for updates</button><button id="wn">What’s new</button><span id="upd-status"></span></div>
    ${/Android/.test(navigator.userAgent) && !/SkywrightApp\//.test(navigator.userAgent) ? '<p class="version" style="text-align:left"><a href="https://github.com/anielsud/skywright/releases/download/android/Skywright.apk">Get the Skywright app for Android</a> (full screen, works offline, updates itself)</p>' : ''}
    <div class="modal-foot"><button data-close class="primary">Done</button></div>`, '', onClose);
  const el = m.el;
  const pick = (attr, key, after) => el.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener('click', () => { settings[key] = b.dataset[attr]; el.querySelectorAll(`[data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b)); LS.set('settings', settings); analytics.capture('setting_changed', { setting: key, value: settings[key] }); after?.(); }));
  pick('q', 'quality', () => { perf.scale = 1; perf.level = 0; applyQuality(); });
  el.querySelector('#upd').addEventListener('click', () => updateNow(el.querySelector('#upd-status')));
  el.querySelector('#gbench')?.addEventListener('click', () => { if (!F && state !== 'hangar') return; m.close(); if (F) F.paused = true; gpuBenchModal(); });
  el.querySelector('#wn').addEventListener('click', () => whatsNewModal(CHANGELOG, 'What’s new'));
  el.querySelector('#fps').addEventListener('change', (e) => { settings.showFps = e.target.checked; LS.set('settings', settings); analytics.capture('setting_changed', { setting: 'showFps', value: settings.showFps }); });
  el.querySelector('#farcity').addEventListener('change', (e) => { settings.farCity = FAR_ON.on = CANOPY_ON.on = e.target.checked; LS.set('settings', settings); analytics.capture('setting_changed', { setting: 'farCity', value: settings.farCity }); });
  el.querySelector('#aa').addEventListener('change', (e) => { settings.smoothEdges = e.target.checked; LS.set('settings', settings); analytics.capture('setting_changed', { setting: 'smoothEdges', value: settings.smoothEdges });
    applyQuality(); restartForSettings('smooth edges'); });
  pick('th', 'threads', () => restartForSettings('background threads'));
  el.querySelectorAll('[data-gfx]').forEach((b) => b.addEventListener('click', () => { /* (three values: Automatic is nothing saved, so a later change of the default reaches it; a pick forgets this tab's fall back to Classic) */
    if (b.dataset.gfx === 'auto') delete settings.renderer; else settings.renderer = b.dataset.gfx;
    setSkip(false); el.querySelectorAll('[data-gfx]').forEach((x) => x.classList.toggle('on', x === b)); LS.set('settings', settings); audio.play('click');
    analytics.capture('setting_changed', { setting: 'renderer', value: b.dataset.gfx }); restartForSettings('the renderer'); })); // (Settings > Developer, #642: gfx/mode.js reads it at load)
  el.querySelector('#gfxcmp')?.addEventListener('click', () => { if (state !== 'hangar') return; m.close(); import('./gfxCompare.js').then((x) => x.begin(compareApi())).catch((e) => ui.hint('Renderer comparison: ' + e.message)); }); /* (#642 G1: loaded only now, src/gfxCompare.js) */
  el.querySelector('#gfxdiag')?.addEventListener('click', () => { if (state !== 'hangar') return; m.close(); import('./gfxCompare.js').then((x) => x.begin(compareApi(), { kind: 'diag' })).catch((e) => ui.hint('Renderer diagnostics: ' + e.message)); }); /* (#642 G1: src/gfxDiag.js, through gfxCompare.js's run) */
  pick('res', 'resolution', () => { perf.scale = 1; applyQuality(); });
  pick('pace', 'pacing', () => { pacer.mode = paceMode(); });
  pick('rr', 'rockRelief', () => { ROCK_RELIEF.level = settings.rockRelief; // (the ground's materials re-made with the new level now: their programs compile once, here in the menu)
    const ms = new Set(); F?.scene.traverse((o) => { if (o.material) for (const x of [].concat(o.material)) if (x.userData?.rockRelief) ms.add(x); });
    for (const x of ms) setRockRelief([x], reliefLevel('TERRAIN_LEAN' in x.defines)); });
  pick('cd', 'cliffDetail', () => { CLIFF.level = settings.cliffDetail; }); // (a World's layout reads it when it's made: the next flight's, worldKey)
  el.querySelector('#stats').addEventListener('change', (e) => { settings.analytics = e.target.checked; LS.set('settings', settings); analytics.setEnabled(settings.analytics); });
  pick('u', 'units', renderInspector); pick('cm', 'controlMode', () => controls.setMode(settings.controlMode)); pick('t', 'touch');
  el.querySelector('#inv').addEventListener('change', (e) => { settings.invert = e.target.checked; controls.invert = settings.invert; LS.set('settings', settings); analytics.capture('setting_changed', { setting: 'invert', value: settings.invert }); });
  el.querySelector('#callouts').addEventListener('change', (e) => { settings.callouts = audio.callouts = e.target.checked; LS.set('settings', settings); analytics.capture('setting_changed', { setting: 'callouts', value: settings.callouts }); });
  el.querySelectorAll('[data-mix]').forEach((r) => r.addEventListener('input', () => {
    const k = r.dataset.mix; settings.mix[k] = +r.value; el.querySelector(`[data-mixv="${k}"]`).textContent = Math.round(r.value * 100);
    audio.setMix(settings.mix); LS.set('settings', settings);
  }));
}
// Settings > Measure graphics speed (#480): the paused view's GPU cost per part and with each suspect switched off
// (gpuBench.js); sent as 'gpu_bench' for the developers, shown as a table.
// In the hangar (#530): the hangar's view as it draws it at this tier (Low: straight to the canvas, at full size), owners
// the hangar's own groups and the building's (env_floor, env_props, ...), event field scene 'hangar'.
async function gpuBench(onProgress) {
  if (state === 'hangar' && !F) {
    const hp = isHigh(qualityTier()) && perf.level < 2;
    const b = await runGpuBench({ renderer, scene: hangar.scene, camera: hangar.camera, target: hp ? post.composer.readBuffer : null, roots: [hangar.env.root], labels: ownerLabels([[hangar, 'hangar.'], [hangar.env, 'env.']]), onProgress,
      // the sun's shadow (PCF: 17 shadow-map reads a pixel on every lit surface), cast and received: off (recompiles)
      extra: [['no_sun_shadow', () => { hangar.env.sun.castShadow = false; }, () => { hangar.env.sun.castShadow = true; }]] });
    Object.assign(b, { tier: qualityTier(), location: 'hangar', res_setting: String(settings.resolution), msaa: MSAA, aa: aaMode(), far_city: null, gpu: (gpuFam ??= gpuFamily(gpuGL())) });
    analytics.capture('gpu_bench', { ...benchEvent(b), scene: 'hangar', parts: hangar.design.parts.length, tier: b.tier, location: b.location, res_setting: b.res_setting, msaa: MSAA, aa: b.aa, gpu: b.gpu });
    hangar.needsRender = true; return b;
  }
  const target = post.enabled ? post.composer.readBuffer : null;
  const b = await runGpuBench({ renderer, scene: F.scene, camera: flightCam, target, roots: [F.world.group], labels: ownerLabels([[F.world, 'world.'], [F, 'F.']]), onProgress });
  b.tier = qualityTier(); b.location = F.cfg?.location ?? flightCfg.location; b.res_setting = String(settings.resolution); b.msaa = MSAA; b.aa = aaMode(); b.far_city = FAR_ON.on; b.gpu = (gpuFam ??= gpuFamily(gpuGL()));
  // (and the rest of a bug_report's pose, so goto.py can take the same view: #543)
  { const ac = F.ac, r2 = (v) => Math.round(v * 100) / 100; b.where = { pos: [r2(ac.x.x), r2(ac.x.y), r2(ac.x.z)], quat: [ac.q.x, ac.q.y, ac.q.z, ac.q.w].map((v) => Math.round(v * 1e4) / 1e4), vehicle: F.track?.plane, time_of_day: F.world?.time ?? F.cfg?.time, weather: F.cfg?.weather, cam_mode: rig.mode }; }
  analytics.capture('gpu_bench', { ...benchEvent(b), tier: b.tier, location: b.location, res_setting: b.res_setting, msaa: MSAA, aa: b.aa, far_city: FAR_ON.on, rock_relief: String(settings.rockRelief), cliff_detail: String(settings.cliffDetail), gpu: b.gpu });
  return b;
}
function gpuBenchModal() {
  const m = ui.modal(`<h2>Measuring graphics speed…</h2><p class="version" id="gb-at" style="text-align:left">Starting</p>`, 'sticky');
  const done = (html) => { m.el.innerHTML = html + '<div class="modal-foot"><button data-close class="primary">Done</button></div>'; m.el.querySelector('[data-close]').addEventListener('click', () => { m.close(); if (F) F.paused = false; }); };
  setTimeout(async () => {
    try {
      const b = await gpuBench((t) => { const at = m.el.querySelector('#gb-at'); if (at) at.textContent = t; });
      done(`<h2>Graphics speed</h2><p class="version" style="text-align:left">${b.canvas_w}×${b.canvas_h} · ${b.tier} · ms per frame (pixels: the part that grows with the picture size). Sent to the developers.</p>
        <table class="gbench"><tr><th></th><th>ms</th><th>pixels</th><th>calls</th></tr>${benchRows(b).map((r) => `<tr><td>${r.name}</td><td>${r.full}</td><td>${r.px}</td><td>${r.calls ?? ''}</td></tr>`).join('')}</table>`);
    } catch (e) { done(`<h2>Graphics speed</h2><p>That didn’t work: ${String(e?.message || e).replace(/</g, '&lt;')}</p>`); }
  }, 50);
}
function helpModal(onClose = null) {
  ui.modal(`<h2>How to play</h2>
  <div class="help">
  <h4>Build</h4><p>Pick a part on the left, then tap your vehicle where it should attach. With <b>Mirror</b> on, side parts are added in pairs. Tap a part to move, rotate, paint or remove it. The yellow dot is the centre of mass, the blue dot is the centre of lift: for a stable plane keep the yellow dot slightly <b>in front of</b> the blue one. The <b>Dots</b> button at the bottom hides or shows them; <b>Reset view</b> puts the camera back.</p>
${isLand(vehicleKind(analyze(hangar.design))) ? `<h4>Drive — keyboard</h4>
  <table><tr><td>W / ↑</td><td>Gas</td></tr><tr><td>S / ↓</td><td>Brake (keep holding to reverse)</td></tr><tr><td>A D / ← →</td><td>Steer (a bike leans into the turn)</td></tr><tr><td>Space</td><td>Handbrake (in Racer: steer + handbrake to drift!)</td></tr><tr><td>C</td><td>Change camera</td></tr><tr><td>Esc / P</td><td>Pause</td></tr></table>
  <h4>Drive — tablet</h4><p>The GAS and BRAKE pedals, and the stick steers. Or switch on <b>Tilt the tablet</b> in Settings and steer by tilting.</p>
  <h4>Driving modes</h4><p><b>Easy</b>: sharp steering and sticky tyres, it can’t roll over. <b>Racer</b>: race tyres, traction control and ABS, and the handbrake drifts. <b>Pro</b>: no help at all, real tyre grip, and you can roll it! On a bike, Easy and Racer do the balancing and the wheelies for you.</p>` : ''}
  <h4>Fly — keyboard</h4>
  <table><tr><td>↑ ↓ / W S</td><td>Pitch (↓ pulls the nose up)</td></tr><tr><td>← → / A D</td><td>Roll</td></tr><tr><td>Q E</td><td>Rudder / steer on the ground</td></tr>
  <tr><td>Shift / Ctrl, R / F, 1–0</td><td>Throttle</td></tr><tr><td>B</td><td>Brakes</td></tr><tr><td>G</td><td>Gear up/down</td></tr><tr><td>V</td><td>Flaps</td></tr><tr><td>Space</td><td>Airshow smoke</td></tr><tr><td>C</td><td>Change camera</td></tr><tr><td>H</td><td>Hide HUD (photo mode)</td></tr><tr><td>Esc / P</td><td>Pause</td></tr></table>
  <p><b>Cars:</b> W / ↑ gas, S / ↓ brake (keep holding to reverse), A D steer, Space handbrake. On a tablet: the GAS and BRAKE pedals, and the stick steers.<br><b>Rockets:</b> the stick points the nose left, right, up or down on the screen; Q E (or the slider) roll.</p>
  <h4>Fly — tablet</h4><p>Left thumb: throttle lever and rudder slider. Right thumb: the stick (pull down to climb). Or switch on <b>Tilt the tablet</b> in Settings. Drag the sky to look around; pinch to zoom.</p>
  <h4>Gamepad</h4><p>Left stick flies, right stick X is rudder, triggers set throttle, A brakes, B gear, X flaps, Y camera, LB smoke.</p>
  <h4>Tips</h4><p>Take off around the stall speed shown in the hangar. In Simulator mode, land gently (under ~3 m/s sink) or your gear will snap! Sailplanes can ride rising air under cumulus clouds and along sunny ridges.</p>
  <h4>Credits</h4><p>Voice callouts use the open-source Piper voice "joe". Engines, wind, tyres, weather, nature and crash sounds are real recordings from <a href="https://freesound.org" target="_blank" rel="noopener">Freesound</a>: <a href="assets/sfx/CREDITS.md" target="_blank" rel="noopener">sound credits</a>. Music: “Easy Lemon”, “Floating Cities” and “Heroic Age” by Kevin MacLeod (incompetech.com), licensed under <a href="http://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. Walking and running are motion capture from the <a href="http://mocap.cs.cmu.edu" target="_blank" rel="noopener">CMU Graphics Lab Motion Capture Database</a> (created with funding from NSF EIA-0196217).</p>
  <p>Crew helmets: “space helmet” by J4747 and “Fox X Supreme Helmet” by Muhammad Seno Aji (Sketchfab, <a href="http://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>); “Motorcycle helmet - racing helmet” by ramyouny (Sketchfab). Simplified and recoloured.</p>
  <p>Jungfrau Region and Bora Bora: satellite imagery <a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless 2016</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016, CC BY 4.0); elevation from Terrain Tiles on AWS; Bora Bora's lagoon depths are estimated from the imagery; map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL).</p>
  <p>Grand Canyon: aerial imagery from the USDA National Agriculture Imagery Program (NAIP) via the USGS <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">National Map</a> (public domain), and Sentinel-2 cloudless 2016 by EOX (CC BY 4.0) farther out; elevation from Terrain Tiles on AWS (USGS 3DEP); map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL).</p>
  <p>Earth from space: NASA Visible Earth (<a href="https://visibleearth.nasa.gov" target="_blank" rel="noopener">Blue Marble Next Generation and Earth at Night</a>, public domain).</p>
  <p>New York City: aerial imagery from the USGS National Map (NAIP, public domain) and Sentinel-2 cloudless 2016 by EOX (CC BY 4.0); building footprints and heights from <a href="https://opendata.cityofnewyork.us/" target="_blank" rel="noopener">NYC Open Data</a> (NYC OTI Building Footprints); elevation from Terrain Tiles on AWS; map data and building parts © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL). The Statue of Liberty: <a href="https://sketchfab.com/3d-models/statue-of-liberty-a66ff5ea231f42e8839d68116dbfec8c" target="_blank" rel="noopener">photogrammetry scan</a> by TT3D (CC BY 4.0), cropped, recoloured and simplified.</p>
  <p>Road traffic and airport vehicles: <a href="https://sketchfab.com/3d-models/20f9af9b8a404d5cb022ac6fe87f21f5" target="_blank" rel="noopener">Generic passenger car pack</a> and <a href="https://sketchfab.com/3d-models/8ff2a13f30914932a70c7950cfa58465" target="_blank" rel="noopener">Generic civil service vehicles pack</a> by comrade1280, <a href="https://sketchfab.com/3d-models/443da3cd0f4547c980e52168bfbe7b76" target="_blank" rel="noopener">Fuel Truck</a> by abdullahjavedyo90 <a href="https://sketchfab.com/3d-models/7ae8444bb5044376a04ee7bb0664ff39" target="_blank" rel="noopener">Airport baggage cart</a> and <a href="https://sketchfab.com/3d-models/aircraft-tractor-lowpoly-model-2e9a078c365243c888f4c70f85be7b85" target="_blank" rel="noopener">Aircraft tractor</a> by propmaker1 (all CC BY 4.0), repainted and simplified.</p>
  <p>Every real place carries on past its baked data with elevation tiles (Terrain Tiles on AWS) and <a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless 2016</a> imagery by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016, CC BY 4.0), streamed while flying.</p>
  </div><div class="modal-foot"><button data-close class="primary">Got it</button></div>`, 'wide', onClose);
}

// ---------- flight ----------
let state = 'hangar';
let F = null; // current flight
const flightUI = $('#flight-ui');
const hud = new HUD($('#hud'));
hud.onMessage = (k, t) => bbox.log(k, t);
const gvis = new GVision($('#flight-ui')); // the grey / red haze of heavy g in the cockpit view (gvision.js)
const controls = new Controls($('#touch-root'), (a) => onAction(a));
controls.invert = settings.invert; controls.setMode(settings.controlMode);
shaderTiming.watch(renderer); // (each program's first-use wait, for flight_ready: shaderTiming.js)
// (the programs this device's last start at a place used, compiled ahead: in the hangar when nothing happens there, then
// while a start loads, #501; programPool.js)
if (CLASSIC) programPool.install(renderer, () => state === 'hangar' && performance.now() - lastInput > 2000 && !hangar.placing && $('#modal-root').style.display !== 'block');
const poolKey = (location) => `${location}|${qualityTier()}`; // (a place's programs differ by tier)
addEventListener('visibilitychange', () => { if (document.hidden) { if (F && state === 'flight') programPool.note(poolKey(F.cfg.location)); programPool.save(); } });
const flightCam = new THREE.PerspectiveCamera(60, 1, 0.2, 60000);
const rig = new CameraRig(flightCam, canvas);
const net = new Net({ ui, hud, audio, LS, getDesign: () => hangar.design, getCfg: () => flightCfg });
$('#hud').addEventListener('click', (e) => { if (e.target.id === 'h-cam') onAction('camera'); if (e.target.id === 'h-pause') onAction('pause'); if (e.target.id === 'h-bug') onAction('report'); });
window.addEventListener('keydown', (e) => { if (e.key === 'F8' && F && state === 'flight') { e.preventDefault(); onAction('report'); } });


function startFlight(cfgOverride) {
  const cfg = { ...flightCfg, ...cfgOverride };
  state = 'loading'; if (!CLASSIC) gfxCore.loading(true); /* (#642 D1: the loading phase: first draws now are behind the loading screen) */
  $('#loading').classList.add('show');
  const fail = (e) => { console.error(e); startRec = null; freeKept(); loadBar.done(); $('#loading').classList.remove('show'); state = 'hangar'; ui.hint('Something went wrong: ' + e.message); };
  const rec = (startRec = newStart(renderer.info.programs.length)); shaderTiming.reset(); programPool.starting(poolKey(cfg.location)); // what this start costs: flight_ready (startStats.js; its shader programs' first-use waits, shaderTiming.js)
  // real-world places load their baked geodata first (cached by the service worker after the first visit)
  const loc = LOCATIONS[cfg.location];
  // the bar (loadBar.js, #408): shared out by how long this device's last start here took, phase by phase
  const keptHere = kept?.key === worldKey(cfg); let files = 0;
  loadBar.begin(startExpected(LS.get('startMs', {}), cfg.location, keptHere ? 'kept' : 'new'));
  loadBar.phase('load', `Unfolding the map of ${loc?.name ?? 'the world'}…`, () => files * 0.5); // (the files are in well before they're unpacked: half the phase by count, the rest on time)
  // (where the flight starts, about: the baked layout's chunks there fetched with the place and meshed while the World
  // is built (#294): a car's street start near the place's hint, anything else about the airfield)
  const st0 = hangar.stats || analyze(hangar.design), road = st0.car && !st0.heli && cfg.landStart === 'road';
  // (a runway start: where Aircraft.spawn puts it, buildFlight; the layout's first view is the 900 m round it, #409)
  const rwyAt = cfg.start === 'runway' && !road ? [(RUNWAYS[cfg.rwy || 0] || RUNWAYS[0]).x, RWY.len / 2 - 60] : [0, 0];
  let layoutAt = rwyAt; const startAt = (meta, osm) => (layoutAt = road ? roadHint(loc, meta, osm.places) : rwyAt);
  if (loc?.real) streamPool(); // (the stream pool's workers (the layout's meshing, the city's and the roads' jobs, pool.js) made now, while the data downloads: their scripts load before the World is built, #371)
  diag.loadBegin(); swStats(true); rec.ld = { dl: dlState }; // (the load's requests, long frames and the service worker's counts: flight_ready load_*, #469)
  groundMapLoc(loc); const gmap = loadGroundMap(loc); // (the layout's ground map, #521: the streets painted into the imagery; its imagery full size)
  const place = Promise.all([loadReal(loc, qualityTier(), (f) => { rec.ld.files = performance.now(); files = f; }, road ? startAt : null), gmap]).then(([D, m]) => { if (D && m && !D.mapBmp) D.mapBmp = m; return D; });
  place.then(() => { rec.ld.place = performance.now(); }, () => {});
  // (and the street cars' models, so the World is built with them: trafficModelsNow; never rejects)
  const cars = trafficModels(baseTier(qualityTier())); cars.then(() => { rec.ld.cars = performance.now(); });
  // (and the start's chunks' baked fine points with the mesh code's text: in hand when the World is built, so the worker
  // meshes them while the page builds it, layout/runtime.js prefetchMeshes, #409; a road start's spot is known only from the place's data)
  const pts = loc?.real && !road && !keptHere ? prefetchMeshes(`assets/real/${loc.id}/layout/`, rwyAt) : null;
  const ready = Promise.all([place, cars, pts, loc?.real ? loadCliff(loc.id) : null]); // (and the place's cliff detail, layout/cliff.js: in hand when the World's layout is made)
  if (!warmAtlasDone) { warmAtlasDone = true; setTimeout(() => prewarmAtlas({ low: 128, medium: 192, ultra: 384 }[qualityTier()] ?? 256), 0); } // (the building atlas the World needs, painted while the data comes, #371)
  // (the World build and the setup after it hold the page: the bar glides across them on the compositor, painted first;
  // the glide and the bar's label can't change till the block ends)
  ready.then(() => { const t = performance.now(); loadBar.glide('world', PARALLEL() ? 'setup' : 'compile', BUILDING[cfg.location] ?? 'Building the world…'); /* (without KHR_parallel_shader_compile, the tablet's Adreno, renderer.compile links every program in the same block) */ loadBar.armed().then(() => {
    mark(rec, 'data', t); // (when the data was in: the frame below is the page getting to show the bar)
    Object.assign(rec.ld, diag.loadEnd()); swStats(false).then((v) => { rec.ld.sw = v; });
    programPool.flushAll(); // (the rest of the place's programs to the GPU process now: it compiles them while the World is built)
    try { buildFlight(cfg, layoutAt); } catch (e) { fail(e); }
  }); }, (e) => { fail(new Error(`couldn’t load ${loc.name} (it needs the internet the first time): ${e.message}`)); });
}
const loadBar = new LoadBar($('#loading .load-bar i'), $('#loading p'), $('#loading'));
const BUILDING = { nyc: 'Building the city…', lauterbrunnen: 'Raising the mountains…', canyon: 'Carving the canyon…', islands: 'Growing the islands…' };
// what the loading screen's last wait is for (World.waitingOn's reasons, the cars, the ground under the start)
const SETTLING = { early: 'Parking the planes…', layout: 'Laying out the streets…', under: 'Laying out the streets…', roads: 'Paving the roads…', trees: 'Planting the trees…', rocks: 'Placing the rocks…', textures: 'Rolling out the ground…', cars: 'Parking the cars…', shaders: 'Warming up the shaders…', paint: 'Getting the paint ready…', world: 'Finishing the world…' };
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
  const quiet = () => state === 'hangar' && performance.now() - lastInput > 2000 && !hangar.envDirty && !hangar.env?.restoring && document.getElementById('modal-root')?.style.display !== 'block';
  const step = () => {
    if (!quiet()) return setTimeout(step, 1000);
    const t = performance.now(); let more = true; while (more && performance.now() - t < WARM_MS) more = warmStep();
    if (more) setTimeout(step, 50);
  };
  setTimeout(step, 1000);
}
// one step of that warming, a few ms at most but for the atlas (true: more to do)
let warmParked = null, warmJob = null, warmCars = false, warmAtlasDone = false;
function warmStep() {
  if (prewarmMarina()) return true;
  if (warmJob) { if (warmJob.next().done) warmJob = null; return true; } // (a parked plane, a piece at a time: parkedStaticGen, kept for the session)
  warmParked ??= PARKED.map((i) => presets[i]);
  const d = warmParked.shift(); if (d) { warmJob = parkedStaticGen(d); return true; }
  if (!warmCars) { warmCars = true; trafficModels(baseTier(qualityTier())); return true; } // (the street cars' models, unpacked once a session: ~0.25 s of a start's load at 4x CPU)
  if (!warmAtlasDone) { warmAtlasDone = true; prewarmAtlas({ low: 128, medium: 192, ultra: 384 }[qualityTier()] ?? 256); } // (the cell size World's buildings use; one block, ~0.2-0.4 s: once a session)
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
  renderer.renderLists.dispose();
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
    scene = new THREE.Scene(); scene.matrixAutoUpdate = false; // (never moved: its own matrix made each frame marked the whole scene's world matrices to be made again, frozen or not, ~5k objects a frame at New York, #469)
    world = new World(renderer, scene, { location: cfg.location, quality: qualityTier(), time: cfg.time, weather: cfg.weather, layoutAt, heli: !!(hangar.stats || analyze(hangar.design)).heli }); // (heli: it may start on a rooftop helipad: those buildings built at load, realCity.js buildTall)
    BATCH.shadows = !!world.q.shadows; // (acBatch.js: without shadow maps, casters and the rest share batches)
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
  ac.onePass = qualityTier() === 'low'; // (acBatch.js: the canopy's glass one pass, not two)
  mergeCrew(ac.root, ac.root.userData.detail?.lod); // (each person's opaque slots one draw: crewMerge.js, #474)
  ac.root.userData.detail?.lod?.crewDetail({ pose: true, own: true }); // our crew: posed only when seen and not every frame, #469; lighter as they get small on screen (the chase view), full up close (planeDetail DetailLOD); its levels simplified now, under the loading screen. Same materials and vertices, so nothing more to compile
  const spot = world.sunElev < 0.2 || world.W.dark > 0.6;
  const nav = aircraftLights(ac, { spot }); // running lights (a real landing light after dark)
  // By day a landing light part's own SpotLight stays dark the whole flight (Aircraft.update: lit only at night, and
  // time and weather are fixed per World), so it leaves the scene's lights: every vehicle then flies with the same
  // light set (none by day, the one spot after dark), and swapping one in keeps the kept World's compiled shaders
  // (a light more or less recompiles every lit material in the scene: ~120 programs at NYC, ~0.3 s each on a software GPU).
  if (!spot && ac.landingLight) ac.landingLight.visible = false;
  const effects = new Effects(scene, { flash: world.qName !== 'low' }); // (Low: no explosion flash light, effects.js)
  const sonic = new SonicFX(ac, scene);
  const traffic = new Traffic(scene, world, presets);
  world.highHideExtra = [traffic.group, traffic.vehicles?.group]; // (not drawn from high up: World.highHide)
  const st = analyze(design);
  const env = {
    groundAt: (x, z, y) => world.groundAt(x, z, y), maxGround: (x, z) => world.maxGround(x, z), windAt: (p) => world.windAt(p),
    get night() { return world.night || world.W.dark > 0.6; }, groundHeightAtSpawn: world.loc.rwyH,
    // built structures (the canyon's stunt park, rooftop helipads, a marina's docks and piers): wheel rays and hull points hit their collision meshes (collide.js)
    ...(world.surfs.length ? { surfRay: (o, d, len) => world.surfRay(o, d, len), surfPoint: (p) => world.surfPoint(p) } : {}),
    waveAmp: world.loc.marina?.waves ?? 0.06, // the swell boats ride (boat.js)
    // buildings as solid boxes for cars and bikes (aircraft.js wallContacts); a hole knocked in one lets you through
    walls: (x, z, r, out) => world.wallBoxes(x, z, r, out), tunnelWalls: (x, z, r, out) => world.tunnelWalls(x, z, r, out), wallPass: (e, p) => !!e.dk && world.destruct.passes(e, p),
    onDebrisHit: (d, p, sp, g) => { if (sp > 10) { if (g.type === 'water') effects.splash(p, sp * 0.5); else effects.dust(p, { x: 0, z: 0 }, g.type, 6); } if (sp > 14 && Math.random() < 0.3) audio.play('impact', sp / 40, p.clone()); },
  };
  // where it starts (startChoice.js): the start picked in the flight setup, as this vehicle gets it at this place
  const gearOK = ac.parts.some((p) => p.gear && (!p.gear.float || p.gear.skid)); // skids can sit on a runway
  // the launch pad's stand is fitted to a rocket that is about to fly (anything else: to the stock Rocket, so it's never bare)
  const padStand = world.pad?.setStand(st.vertical ? design : stockRocket());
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
    controls.setThrottle(st.heli ? 0.5 : ac.hasEngine ? 0.65 : 0); } // helicopters start hovering
  else if (start === 'approach') {
    const ap = (F_approach = { ...planApproach(world, rwy), x: rwy.x }); F_approach.name = ap.s > 0 ? rwy.name : rwy.back || rwy.name; // a glide path that clears the terrain (real places have mountains off the runway ends)
    ac.spawn(env, new THREE.Vector3(rwy.x, 0, ap.s * (rwy.len / 2 - 380 + ap.dist)), ap.heading, { air: true, alt: ap.alt, speed: st.heli ? 20 : vApp, pitch: -0.02 });
    ac.gearDown = true; ac.gearT = 1; ac.flaps = 1; controls.setThrottle(st.heli ? 0.45 : 0.55);
  } else controls.setThrottle(0);
  if (start === 'air') { ac.flaps = 0; }
  const touchUI = settings.touch === 'on' || (settings.touch === 'auto' && isTouch);
  const ctlKind = [(st.car || st.boat) && !st.heli ? 'car' : st.rocket ? 'rocket' : 'plane', { bike: !!st.bike }]; controls.setVehicle(...ctlKind); ac.viewQ = flightCam.quaternion; // rockets steer relative to the screen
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
  F = { ctlKind, worldKey: key, worldKids: kids, kind: vehicleKind(st), stallWarn: vehicleKind(st) === 'plane', scene, world, ac, nav, effects, sonic, shim: [], traffic, env, cfg, mission, debris: [], timeScale: 1, slowmo: 0, endT: null, paused: false, shownEnd: false, events: [], sounds: [], cfgStart: start, lastSlowmo: -99 };
  F.spawn = { x: ac.x.clone(), q: ac.q.clone() }; // (where it started: tools/test/restart.js compares restarts with fresh starts)
  F.reseat = reseat;
  if (ac.isRocket) F.streaks = new Streaks(scene); // rockets: air rushing past (a climbing rocket sees only sky)
  if (ac.isBoat) F.boatFx = new BoatFX(scene, ac); // spray and wake (before the shaders compile)
  if (start === 'pad') F.clamp = { x: ac.x.clone(), q: ac.q.clone() }; // held down on the stand until the engines lift it
  applyQuality(); // the tier may have changed since the last flight (post effects, shadow cascades)
  F.callouts = new Callouts(audio, ac, F.kind);
  F.worldSound = new WorldSound(audio, world, traffic);
  world.destruct.onImpact = (m) => net.building(m); // online: the others see the same building come down
  // engines: already running for air starts; on the ground they start with the first throttle-up (see engineSwitch)
  F.eng = { on: start === 'air' || start === 'approach', hold: 0, idleT: 0 }; ac.engineRunning = F.eng.on; audio.engineReset(F.eng.on);
  F.net = net; /* (#642 readiness: the players, for New's peers layer, layers/peers.js) */
  net.attach(F);
  rig.init = false; rig.set('chase'); rig.look.dist = 1;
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
  // The loading screen stays up while every shader compiles (the hidden things' too: tree LODs, night lights, far town
  // detail), and over the first frame, which draws the hidden shadow casters for their shadow shaders (see warmShaders)
  // (in a kept World only what this flight added needs that: the World's own hidden casters were drawn in its first flight's warm-up)
  F.startRec = rec; mark(rec, 'setup'); programPool.stop();
  world.layout?.begin(ac.x.x, ac.x.z); // (the baked layout round the start: fetched and meshed from now, while the shaders compile)
  // (compiled: the first frame then draws every hidden shadow caster, holding the page: the bar glides across it and the
  // effects' compile after it, painted first: one frame later)
  const warm = (F.warm = { t: performance.now(), n: 0, pending: true, skip: reused ? kids : null, rec }), compiled = (via) => { if (warm.compiled) return; warm.compiled = true; mark(rec, 'compiled'); if (rec) rec.via.compile ||= via;
    loadBar.glide('frame', 'effects', 'Drawing the first picture…'); loadBar.armed().then(() => { warm.pending = false; warm.t = performance.now(); }); };
  const progs = { n: 0, left: 0 }; loadBar.phase('compile', 'Getting the paint ready…', () => (progs.n ? 1 - progs.left / progs.n : 0)); // (the programs ready of those compiling)
  flightLater(() => compiled('timeout'), 15000); // (never stuck behind the loading screen)
  // (into the post-processing target, as the scene really renders: tone mapping and output encoding are part of a
  // shader; and with the reflection environment in place, which the first world update would otherwise add)
  world.updateEnv();
  renderer.setRenderTarget(post.enabled ? post.composer.readBuffer : null);
  const seats = warmStations(ac.stations); // (the cockpit views' own cabins and linings, hidden until you sit there)
  compileAsync(scene, flightCam, progs).catch(() => {}).then(() => compiled('done'));
  F.live = true; // (from here on, whatever joins the scene compiles on its own and waits hidden until ready: readyFirst)
  seats();
  renderer.setRenderTarget(null);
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
function settleInfo(r) {
  const c = r.marks.compiled, by = r.wait && c != null ? Object.fromEntries(Object.entries(r.wait).map(([k, t]) => [k, Math.round(t - c)])) : null;
  return { settle_wait: r.ready_ok ? null : r.waitNow || null, settle_by: by, settle_layout_pct: r.lp != null ? Math.round(r.lp * 100) : null };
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
      compile_via: r.via.compile || null, effects_via: r.via.effects || null, ready_via: loaded ? 'loaded' : 'giveup',
      programs_new: renderer.info.programs.length - r.p0, programs_total: renderer.info.programs.length, frames_hidden: frames,
      quality: settings.quality, quality_tier: qualityTier(), mediump: lowPrecision(), perf_level: perf.level, res_scale: +perf.scale.toFixed(2),
      touch: isTouch, dpr: +devicePixelRatio.toFixed(2), msaa: MSAA, aa: aaMode(), far_city: FAR_ON.on, rock_relief: String(settings.rockRelief), cliff_detail: String(settings.cliffDetail), threads: POOL, threads_setting: String(settings.threads), res_setting: String(settings.resolution), cpu_cores: navigator.hardwareConcurrency || null, gpu_timer: !!diag.ext, loaf_api: diag.loaf, ...batteryInfo(), canvas_w: c.width, canvas_h: c.height, parallel_compile: PARALLEL(), gpu: (gpuFam ??= gpuFamily(gpuGL())),
      ...shaderTiming.take(), ...programPool.take(), ...loadInfo(r), ...settleInfo(r),
    };
    programPool.note(poolKey(f.cfg.location)); // (what this start used: compiled ahead next session)
    lastStart.renderer = RENDERER; // (#642: Settings > Developer > Renderer)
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
// the far skyline's state (realCity.js skyInfo, #474: whether its blocks form, and when), for flight_perf and flight_end:
// sky_formed of sky_blocks blocks drawn as one mesh, sky_pend still waiting for groups or being made, sky_alone far tall
// groups drawn on their own (not in a block yet), sky_nocopy groups whose far copy isn't made yet, sky_far_q far jobs
// queued, sky_tall_q tall groups not built yet, sky_jobs blocks made (again); sky_first_s / sky_last_s / sky_all_s: s from
// the flight's start to the first block, the latest, and the first time none was pending; sky_max_ms the longest page
// step of the skyline's (copy, upload, mesh, index), sky_far_max_ms the far copies' longest
function skyFields(f) {
  let I = null; try { I = f.world?.towns?.city?.skyInfo?.(); } catch { I = null; } if (!I) return {}; // (analytics never breaks a flight)
  const s = (t) => (t == null || f.t0 == null ? null : Math.round((t - f.t0) / 100) / 10);
  return { sky_formed: I.formed, sky_blocks: I.blocks, sky_pend: I.pend, sky_alone: I.alone, sky_nocopy: I.nocopy, sky_far_q: I.farQ, sky_tall_q: I.tallQ, sky_jobs: I.jobs,
    sky_first_s: s(I.firstT), sky_last_s: s(I.lastT), sky_all_s: s(I.allT), sky_max_ms: Math.round(Math.max(0, ...Object.values(I.max)) * 10) / 10, sky_far_max_ms: Math.round(I.farMax * 10) / 10 };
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
      late_n: P.late.n, city_late_pct: P.late.n ? Math.round(100 * P.late.city / P.late.n) : null, city_backlog_avg: P.late.n ? r1(P.late.cityN / P.late.n) : null, city_backlog_max: P.late.cityMax, layout_bare_pct: P.late.n ? Math.round(100 * P.late.bare / P.late.n) : null, layout_coarse_pct: P.late.n ? Math.round(100 * P.late.coarse / P.late.n) : null, flora_late_pct: P.late.n ? Math.round(100 * P.late.flora / P.late.n) : null, flora_backlog_avg: P.late.n ? r1(P.late.floraN / P.late.n) : null, flora_backlog_max: P.late.floraMax, flora_thin_avg: P.late.n ? r1(P.late.thinN / P.late.n) : null, flora_q_avg: P.late.n ? r1(P.late.floraQ / P.late.n) : null, ...skyFields(f), ...D, ...batteryInfo() }; // (medians over the window; x/z where it ended)
    if (!CLASSIC) { stats.drawn_frames = P.ms.length; stats.undrawn_frames = P.undrawn; } /* (New, G1: ms are drawn frames' intervals; undrawn: page frames the core skipped) */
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
    // penetration (m), bikes/cars set back on their wheels, gear/wheels collapsed; frames under 20 fps (the game runs slow
    // there) and the worst frame
    diag: { ...f.ac.diag, maxPen: +f.ac.diag.maxPen.toFixed(2), slow_frames: f.slowFrames || 0, worst_frame_ms: Math.round(f.worstMs || 0) },
    deep_pen_at: f.penAt || null, // (frames with a deep push-out, by stunt feature: where the "glitch" jolts happen)
    loops_tried: f.loops?.tried || 0, loops_made: f.loops?.made || 0, parts_lost_events: f.partEvents || 0,
    ...diag.flightTake(), ...pacer.flightTake(), ...skyFields(f), // (sky_*: the far skyline at the end, and when it formed) // (flight_pace, flight_fif_*, flight_ip_*, flight_gt_pct: Settings > Frame pacing, pacer.js)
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
    for (const g of crewLodAll(o)) geo.add(g); // (a crew figure's every detail level: crewLod.js)
    if (o.skeleton?.boneTexture) tex.add(o.skeleton.boneTexture); // the crew's bones (crew.js), uploaded as a texture
    if (o.isBatchedMesh) for (const k of ['_matricesTexture', '_indirectTexture', '_colorsTexture']) addTex(o[k]); // a batched plane's per-instance data (acBatch.js)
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
  clearStandIns();
  programPool.note(poolKey(F.cfg.location)); programPool.save(); // (and what the flight made since: programPool.js)
  trackFlightEnd(F, restarting ? 'restart' : 'hangar');
  net.detach(); if (!restarting) net.leave();
  if (updatePending) { if (isoOnly) location.reload(); else reloadFresh(); return; } // (isoOnly: for cross-origin isolation, the caches kept: isoCheck)
  if (settingsRestart && restartWanted()) { location.reload(); return; } // (Settings > Smooth edges / Background threads: fixed for the session)
  gvis.grey = gvis.red = 0; gvis.draw(false);
  fresh.length = 0;
  document.body.classList.remove('onfoot'); controls.setExit(null); controls.setRepair(false); $('#blink')?.classList.remove('on');
  const f = F; F = null; GLASS.onePass = false; CABIN.uCabinSunBake.value = 0; CABIN.uCabinNight.value = 0; // (the hangar's lamps cast their own shadows; the decks' night lamps off)
  // Collect every GPU resource the flight scene holds BEFORE the subsystems detach their groups (anything detached first
  // used to be skipped, and materials/textures were never freed: ~64 geometries + ~18 textures leaked per flight, #80).
  const res = collectGpu(f.scene);
  freeKept();
  let keepWorld = restarting;
  if (!keepWorld) f.world.dispose();
  f.effects.dispose(); f.sonic.dispose(); post.shimmer(null); f.traffic.dispose(); f.mission?.dispose?.();
  f.worldSound?.dispose(); f.boatFx?.dispose();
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
  renderer.renderLists.dispose();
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
  const design = cloneDesign(hangar.design), st = analyze(design), usePost = isHigh(qualityTier()) && perf.level < 2; // drawn like the hangar
  state = 'tunnel'; hangar.activate(false); $('#hangar-ui').style.display = 'none'; audio.music(false);
  tunnel = new WindTunnel({ renderer, tier: qualityTier(), audio, settings, analytics, collectGpu, keepGpu: () => collectGpu(hangar.scene), onExit: closeTunnel,
    render: (scene, cam, dt) => {
      if (!CLASSIC) { gfxCore.frame(cam, { scene, background: scene.background, fog: scene.fog, view: 'tunnel', tunnel }); return; } // (#642: the render core)
      if (!usePost) { renderer.render(scene, cam); return; }
      post.look({ bloom: 0.35, threshold: 2.4, vignette: 0.35, warmth: 0 }); post.ambientOcclusion({ radiusK: 0.03, rMin: 0.12, rMax: 1.2, maxDist: 250, strength: 1.1 }); post.shafts(post.atmos.sunUV, 0);
      post.render(scene, cam, dt);
    },
    target: () => (usePost && post.enabled ? post.composer.readBuffer : null),
    settle: CLASSIC ? null : async () => { gfxCore.loading(true); try { await gfxCore.settle(20000, 'tunnel'); } finally { gfxCore.loading(false); } }, /* (#642 D1: the tunnel's outputs warmed behind its opening screen) */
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
// ---- 🐞 Report a problem: a picture of the screen and exactly where you are, sent (with a note) to the game's
// analytics as a 'bug_report' event. tools/analytics/reports.py fetches them, and puts the camera back where it was to
// look again. (Nothing personal: the game's own picture and the place in the game.)
function grabShot() {
  const src = renderer.domElement, W = 960, H = Math.round((W * src.height) / Math.max(1, src.width)), c = document.createElement('canvas');
  c.width = W; c.height = H; c.getContext('2d').drawImage(src, 0, 0, W, H);
  return c.toDataURL('image/jpeg', 0.72);
}
function report(shot) {
  const ac = F.ac, cam = flightCam, d = new THREE.Vector3(); cam.getWorldDirection(d);
  const r2 = (v) => Math.round(v * 100) / 100, where = {
    ...F.track, vehicle: F.track?.plane,
    pos: [r2(ac.x.x), r2(ac.x.y), r2(ac.x.z)], quat: [ac.q.x, ac.q.y, ac.q.z, ac.q.w].map((v) => Math.round(v * 1e4) / 1e4),
    cam: [r2(cam.position.x), r2(cam.position.y), r2(cam.position.z)], look: [d.x, d.y, d.z].map((v) => Math.round(v * 1e4) / 1e4), fov: cam.fov, cam_mode: rig.mode,
    quality: settings.quality, tier: qualityTier(), time_of_day: F.world?.time ?? F.cfg?.time, weather: F.cfg?.weather, flight_s: Math.round(F.t || 0),
  };
  const done = (sent) => { m.close(); if (sent) hud.toast(analytics.on ? 'Sent, thank you! 🐞' : 'Not sent: analytics is off (Settings)'); };
  const m = ui.modal(`<h2>🐞 Report a problem</h2>
    <img src="${shot}" alt="" style="width:100%;border-radius:8px;margin:4px 0 8px">
    <p style="margin:0 0 6px;opacity:.75">${esc(where.location)} · ${where.pos.map((v) => Math.round(v)).join(', ')}</p>
    <textarea id="bug-note" rows="3" style="width:100%;box-sizing:border-box" placeholder="What's wrong here? (optional)"></textarea>
    <div class="modal-actions"><button id="bug-cancel">Cancel</button><button id="bug-send" class="primary">Send</button></div>`, '', () => { if (!F) return; F.reporting = false; F.paused = F.wasPaused; }); // (however it's closed: a tap outside too)
  m.el.querySelector('#bug-cancel').onclick = () => done(false);
  m.el.querySelector('#bug-send').onclick = () => { analytics.capture('bug_report', { ...where, note: m.el.querySelector('#bug-note').value.slice(0, 1000), ...bbox.dump(), screenshot: shot }); analytics.flush(); done(true); };
  setTimeout(() => m.el.querySelector('#bug-note')?.focus(), 50);
}
function togglePause(force) {
  if (!F) return;
  F.paused = force ?? !F.paused;
  if (F.paused) {
    audio.silence();
    const m = ui.modal(`<h2>Paused</h2>${net.pauseHTML()}
      <div class="pause-stats">${statsHTML(F.ac)}</div>
      <div class="col-buttons"><button class="primary big" data-a="resume">Resume</button><button data-a="restart">${net.active ? 'Respawn' : words(F.kind).restart}</button><button data-a="calib" ${settings.controlMode !== 'tilt' ? 'hidden' : ''}>Re-centre tilt</button><button data-a="settings">Settings</button><button data-a="help">Controls help</button><button data-a="hangar" class="danger">Back to hangar${net.active ? ' (leave game)' : ''}</button></div>`, 'sticky');
    m.el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.a; m.close();
      if (a === 'resume') F.paused = false;
      if (a === 'restart') restartFlight();
      if (a === 'hangar') endFlight();
      if (a === 'calib') { controls.calibrate(); F.paused = false; }
      // (closing Settings or Help flies on: they used to leave the flight paused with no menu up)
      const back = () => { if (F && state === 'flight' && !$('#modal-root').children.length) F.paused = false; };
      if (a === 'settings') { F.paused = true; settingsModal(back); }
      if (a === 'help') { F.paused = true; helpModal(back); }
    }));
  } else { const r = $('#modal-root'); r.innerHTML = ''; r.style.display = 'none'; }
}
function restartFlight() { const c = F.cfg; endFlight(true); startFlight(c); }
function statsHTML(ac, W = words(F?.kind)) {
  const U = settings.units === 'metric' ? { s: 3.6, su: 'km/h', a: 1, au: 'm' } : ac.isCar || ac.isBoat ? { s: 2.237, su: 'mph', a: 3.28, au: 'ft' } : { s: 1.944, su: 'kt', a: 3.28, au: 'ft' };
  const t = ac.stats;
  return `<div class="stat-grid">
    <div><label>${W.time}</label><b>${Math.floor(t.time / 60)}:${String(Math.floor(t.time % 60)).padStart(2, '0')}</b></div>
    <div><label>Top speed</label><b>${Math.round(t.maxSpeed * U.s)} ${U.su}</b></div>
    <div><label>Highest</label><b>${Math.round(t.maxAlt * U.a).toLocaleString()} ${U.au}</b></div>
    <div><label>Max G</label><b>${t.maxG.toFixed(1)}</b></div>
    <div><label>${W.landings}</label><b>${t.landings}</b></div>
    <div><label>Softest landing</label><b>${t.bestLanding === null ? '—' : t.bestLanding.toFixed(1) + ' m/s'}</b></div>
    <div><label>Distance</label><b>${(t.distance / 1000).toFixed(1)} km</b></div>
    <div><label>Parts lost</label><b>${t.partsLost}</b></div>${t.maxMach >= 0.8 ? `
    <div><label>Top Mach</label><b>${t.maxMach.toFixed(2)}</b></div>` : ''}</div>`;
}
function showEnd(title, extra = '') {
  bbox.log('end', title);
  if (!F || F.shownEnd) return;
  F.shownEnd = true; F.endTitle = title;
  F.outcome = /Kaboom/.test(title) ? 'destroyed' : /Splash/.test(title) ? 'splashdown' : /Course/.test(title) ? 'race_done' : /Landing score/.test(title) ? 'landing_done' : 'crashed';
  const m = ui.modal(`<h2>${title}</h2>${extra}<div class="pause-stats">${statsHTML(F.ac)}</div>
    <div class="col-buttons"><button class="primary big" data-a="restart">${words(F.kind).again}</button><button data-a="watch">Keep watching</button><button data-a="hangar">Back to hangar (repair)${net.active ? ' · leaves the game' : ''}</button></div>`, 'sticky');
  m.el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.a; m.close();
    if (a === 'restart') restartFlight();
    if (a === 'hangar') endFlight();
  }));
}

// ---------- flight event handling ----------
const _v = new THREE.Vector3();
function handleEvents(f, dt) {
  const { ac, effects, world } = f;
  for (const e of ac.events) {
    switch (e.type) {
      case 'msg': hud.toast(e.text, e.bad ? 'bad' : ''); if (e.bad) audio.play('warn'); break;
      case 'strain': audio.strain(ac.x, rig.mode === 'cockpit'); break;
      case 'impact': {
        const p = Math.min(2, e.speed / 18);
        if (e.surf === 'water' || e.surf === 'slick') effects.splash(e.pos, e.speed); // (slick: a wet water-park ramp)
        else { effects.sparks(e.pos, ac.v, 12); effects.dust(e.pos, ac.v, e.surf, 4); }
        if (!f.lastImpact || f.t - f.lastImpact > 0.15) { audio.play(e.surf === 'water' ? 'splash' : 'impact', p, e.pos); f.lastImpact = f.t; }
        rig.shake(p); if (p > 0.6) post.shock(p * 0.6);
        break;
      }
      case 'touch': if (e.water || e.float) { effects.splash(e.pos, e.speed * 3); audio.play('splash', 0.4, e.pos); } else { effects.tireSmoke(e.pos, e.speed); audio.play('chirp', Math.min(1.5, e.speed / 2)); } break;
      case 'landing': {
        const vs = e.vs; F?.callouts?.landing(vs); const ok = vs < 1.0 ? 'Butter! ' : vs < 2 ? 'Nice landing! ' : vs < 3.2 ? 'Firm landing. ' : 'Ouch! ';
        hud.toast(`${ok}${vs.toFixed(1)} m/s`, vs < 2 ? 'good' : ''); break;
      }
      case 'scrape': if (e.surf !== 'water') { effects.sparks(e.pos, ac.v, 4); effects.dust(e.pos, ac.v, e.surf, 2); } f.scrapeT = 0.2; f.scrape = e.speed; break;
      case 'wall': { // a car or bike into a building (aircraft.js wallContacts): sparks, a dent, and the blow shared with the building
        const p = Math.min(2, e.speed / 18); effects.sparks(e.pos, ac.v, 6 + Math.round(p * 6)); effects.dust(e.pos, ac.v, 'rock', 3);
        if (!f.lastImpact || f.t - f.lastImpact > 0.15) { audio.play('impact', p, e.pos); f.lastImpact = f.t; }
        rig.shake(p * 0.7);
        let part = null, bd = Infinity; for (const q of ac.parts) { if (!q.alive) continue; const d = ac.worldPoint(q.center, _v).distanceTo(e.pos); if (d < bd) { bd = d; part = q; } }
        const thr = 4.5 * ac.R.crashMult;
        if (part && e.speed > thr * 0.6) {
          const give = e.e.dk ? world.destruct.impact(e.e, e.pos, ac, part) : 1;
          ac.deform(part, e.pos, e.n, Math.min(0.5, (e.speed - thr * 0.4) * 0.025));
          if (e.speed > thr) { ac.cause = { why: 'wall', impact: e.speed, thr }; ac.damage(part, ((e.speed - thr) ** 2 * 22 * give) / (part.i === 0 ? 3 : 1), e.pos); ac.cause = null; }
        }
        break;
      }
      case 'spray': effects.spray(e.pos, e.speed); break;
      case 'dust': effects.dust(e.pos, ac.v, e.surf, 1); break;
      case 'skid': if (e.surf === 'runway' || e.surf === 'road') effects.tireSmoke(e.pos, e.speed); else effects.dust(e.pos, ac.v, e.surf, 2); break;
      case 'gear': audio.play('gear'); hud.toast(e.down ? 'Gear down' : 'Gear up'); break;
      case 'rocket': audio.play('rocket'); break;
      case 'debris': {
        trackPartLost(f, e);
        f.debris.push(e.debris); f.scene.add(e.debris.group);
        audio.play('crack', 1, e.pos); if (e.names.some((n) => /Canopy|Cockpit|Nose/.test(n))) audio.play('glass', 1, e.pos); rig.shake(1.2);
        effects.sparks(e.pos, ac.v, 25);
        effects.puff(e.pos, { x: 0, y: 1, z: 0 }, { color: [0.3, 0.3, 0.3], s0: 2, s1: 10, life: 3 });
        if (e.speed > 12 && f.t - f.lastSlowmo > 8) { f.slowmo = 2.2; f.lastSlowmo = f.t; }
        if (f.debris.length > 40) { const old = f.debris.shift(); f.scene.remove(old.group); }
        break;
      }
      case 'wreck': {
        post.shock(1.2);
        if (e.speed > 25 || ac.parts.some((p) => p.engine)) { effects.explosion(e.pos, Math.min(2, 0.6 + e.speed / 50)); audio.play('explosion', 1, e.pos); }
        else audio.play('impact', 2, e.pos);
        rig.shake(2); f.slowmo = 2.5; f.lastSlowmo = f.t;
        hud.center('CRASH!', 2500);
        break;
      }
    }
  }
}

// Engine start and shutdown. On a ground start the engines are off: the first throttle-up plays the start sequence and the
// throttle waits until the engine catches. Parked with the throttle closed for a few seconds, they shut down. Air starts never
// play a start (the engines are running already), and with ac.engineRunning set, a prop idles at zero throttle instead of stopping.
// which engine voice a part uses: main rotors get the helicopter rotor voice (tail rotors are part of it)
const engSound = (e) => (e.type === 'rotor' ? 'rotor' : e.sound);
// The driven wheels as the engine sound hears them (motorSound.js): their surface speed, faster than the car while they
// spin (aircraft.js w.spinX), 0 while locked; spin: how much faster or slower than the road they turn (the tyre squeal).
// null when no driven wheel touches the ground (in the air, or a wheelie with a front-drive bike): the engine revs freely.
// (spinX is the last substep's, which jumps about as the springs work: smoothed over ~0.15 s here)
function drivenWheels(ac, gs, dt) {
  let n = 0, v = 0;
  for (const p of ac.parts) if (p.alive && p.gear) for (const w of p.gear.wheels) if (w.drive) {
    w.spinA = (w.spinA || 0) + ((w.contact ? w.spinX || 0 : 0) - (w.spinA || 0)) * Math.min(1, dt * 7);
    if (w.contact) { n++; v += w.locked ? 0 : Math.abs(w.vf || 0) + 14 * Math.min(1, w.spinA); }
  }
  if (!n) return null;
  v /= n; return { v, spin: Math.abs(v - gs) };
}
const engineKinds = (ac) => [...new Set(ac.parts.filter((p) => p.alive && p.engine && engSound(p.engine)).map((p) => engSound(p.engine)))];
function engineSwitch(f, ac, thr, dt) {
  const E = f.eng; if (!E || ac.dead || !ac.hasEngine) return thr;
  if (E.hold > 0) { E.hold -= dt; if (E.hold <= 0) E.on = true; else thr = 0; }
  else if (!E.on && thr > 0.02) { E.hold = audio.engineStart(engineKinds(ac)); if (E.hold > 0) thr = 0; else E.on = true; }
  else if (E.on && ac.onGround && thr < 0.02 && ac.v.length() < 0.5) { E.idleT += dt; if (E.idleT > 6) { E.on = false; E.idleT = 0; audio.engineStop(engineKinds(ac)); } }
  else E.idleT = 0;
  ac.engineRunning = E.on || E.hold > 0;
  return thr;
}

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
// the seated figure the walker is (the first crew aboard: the pilot or driver)
function pilotOf(ac) { let p = null; ac.root.traverse((o) => { if (!p && o.userData.crewRig) p = o; }); return p; }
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
    const pilot = pilotOf(ac), R = pilot?.userData.crewRig?.rig;
    if (!f.walker) { f.walker = new Walker({ outfit: R?.kind || 'light', colors: R ? { ...R.o } : null, seed: R?.seed || 0 }); f.scene.add(f.walker.root); }
    const w = f.walker; w.vehicle = ac; w.place(f.env, spot.x, spot.z, spot.heading, spot.y + 1); w.root.visible = true;
    f.pilot = pilot; if (pilot) pilot.visible = false;
    f.onFoot = true; f.camWas = rig.mode === 'cockpit' ? 'chase' : rig.mode; rig.walkInit = false; f.stepPh = w.phase;
    controls.setVehicle('walk'); document.body.classList.add('onfoot'); hud.station(''); footHinted = true;
    ui.hint(touchOn() ? 'On foot! Stick to walk, push it all the way to run, JUMP to jump. GET IN next to your vehicle.' : 'On foot! W A S D to walk, Shift to run, Space to jump, X next to your vehicle to get back in.', 6000);
    bbox.log('foot', 'out'); analytics.capture('on_foot', { ...f.track, act: 'out', kind: f.kind });
  });
}
function getIn(f) {
  const ac = f.ac, w = f.walker; if (!f.onFoot || f.blink || !w || w.down || f.repairT > 0 || ac.dead) return;
  if (reach(ac, w.x) > WALK.reach) { hud.toast('Walk up to it to get in'); return; }
  blink(f, () => {
    f.onFoot = false; w.root.visible = false; if (f.pilot) f.pilot.visible = true;
    controls.setVehicle(...f.ctlKind); document.body.classList.remove('onfoot');
    rig.set(f.camWas || 'chase', ac); rig.init = false;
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
  f.debris = f.debris.filter((d) => { if (d.group.children.length) return true; f.scene.remove(d.group); return false; }); // (debris whose every part went back on)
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

function stepFlight(dtReal) {
  const f = F; if (!f || f.paused) return;
  const { ac, world, effects, traffic } = f;
  f.t = (f.t || 0) + dtReal;
  if (f.slowmo > 0) { f.slowmo -= dtReal; f.timeScale = 0.3; } else f.timeScale = Math.min(1, f.timeScale + dtReal * 2);
  const dt = Math.min(dtReal, 1 / 20) * f.timeScale;
  if (dtReal > 1 / 20) f.slowFrames = (f.slowFrames || 0) + 1; // (under 20 fps the game itself runs slow: physics gets at most 1/20 s a frame)
  f.worstMs = Math.max(f.worstMs || 0, dtReal * 1000); f.dtReal = dtReal;
  bbox.step({ t: f.t, x: ac.x.x, y: ac.x.y, z: ac.x.z, speed: ac.v.length(), agl: ac.x.y - world.heightAt(ac.x.x, ac.x.z), ground: !!ac.onGround, parts: ac.alive().length, dead: !!ac.dead, level: perf.level, ms: dtReal * 1000 });
  { const fx = ac.q.x, fy = ac.q.y, fz = ac.q.z, fw = ac.q.w, h = Math.atan2(2 * (fx * fz + fw * fy), 1 - 2 * (fx * fx + fy * fy)); /* (heading, + left: the nose's -z, flattened) */
    if (f.tOff == null) { if (!ac.onGround && f.t > 1) { f.tOff = f.t; f.turn = 0; f.hdg = h; } } else { let d = h - f.hdg; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; f.turn += d * 57.29578; f.hdg = h; } } // (since take-off: flight_end's hitches, diag.js)
  const c = controls.update(dtReal);
  if (f.onFoot) { // the vehicle parked, the engine let go: brakes on, nothing pressed (a boat drifts as boats do)
    engineSwitch(f, ac, 0, dtReal); f.thr = 0;
    ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 1 }); ac.brake = 1;
  } else if (ac.isCar || ac.isBoat) { // pedals: the engine starts on the first press of either (it drives you backwards too)
    const want = Math.max(c.gas, c.rev), go = want > 0 ? engineSwitch(f, ac, want, dtReal) / want : (engineSwitch(f, ac, 0, dtReal), 1);
    ac.setControls({ pitch: 0, roll: c.roll, yaw: 0, throttle: c.gas * go, rev: c.rev * (go || (ac.groundSpeed > 0.6 ? 1 : 0)), hand: c.hand });
    ac.brake = want < 0.03 && ac.onGround && ac.v.length() < 1.5 ? 1 : 0; // parked: hold still (even on a slope)
  } else {
    const thr = engineSwitch(f, ac, c.throttle, dtReal); f.thr = thr;
    ac.setControls({ pitch: c.pitch, roll: c.roll, yaw: c.yaw, throttle: thr });
    ac.brake = c.brake || (thr < 0.03 && ac.onGround && ac.v.length() < 3 ? 1 : 0); // parking brake
  }
  ac.step(dt, f.env);
  if (f.onFoot) stepWalker(f, c, dt);
  if (f.repairT > 0) stepRepair(f, dt);
  { const hit = world.crowd?.people(dt, { ac: f.onFoot ? null : ac, walker: f.onFoot ? f.walker : null, env: f.env }); // (people knocked over by the vehicle or the walker; the knocked ones' ragdolls: crowd.js)
    if (hit) { const at = f.onFoot ? f.walker.x : ac.x; audio.play('impact', f.onFoot ? 0.15 : 0.3, at.clone()); if (!f.onFoot) ac.v.multiplyScalar(0.99); } }
  if (f.clamp) holdDown(f, ac, world.pad);
  if (f.cfgStart === 'pad') world.pad.update(dtReal, f.eng.on && !ac.dead ? f.thr || 0 : 0, ac.x.y - world.pad.deckY, effects, f.eng.hold > 0 || f.eng.on);
  const s1 = world.stunts?.drive(ac, dt), s2 = world.waterParks?.drive(ac, dt), stunt = s1 && s2 ? s1.concat(s2) : s1 || s2; // boost pads, big air, loops; the water park's ramps
  if (ac.diag.deepPens !== (f.pens ?? 0)) { // pushed out from deep inside a ramp/loop this frame (aircraft.js diag): which feature, for flight_end
    f.pens = ac.diag.deepPens; const w = world.stunts?.where?.(ac), k = w?.feature || 'other', P = (f.penAt ||= {}); if (Object.keys(P).length < 12 || P[k]) P[k] = (P[k] || 0) + 1;
  }
  if (stunt) for (const m of stunt) { if (m.track) trackStunt(f, m.track); if (m.center) hud.center(m.center, 1200); if (m.toast) hud.toast(m.toast, m.good ? 'good' : ''); if (m.slowmo && f.t - f.lastSlowmo > 4) { f.slowmo = m.slowmo; f.lastSlowmo = f.t; } if (m.splash) effects.splash(m.splash, m.power || 6); }
  // trees
  const acAgl = ac.x.y - Math.max(world.heightAt(ac.x.x, ac.x.z), 0);
  if (!ac.dead && (acAgl < 30 || world.towns.tall || world.destruct.proxies.length)) { // (a city's towers reach far higher; a toppling top falls from them)
    const trees = acAgl < 60 + ac.radius; // (the trees only looked through near the ground: none stands 60 m tall, #469)
    for (const p of ac.parts) {
      if (!p.alive) continue;
      const wp = ac.worldPoint(p.center, _v);
      let t = world.treeHit(wp, trees);
      if (t?.dk && world.destruct.passes(t, wp)) t = null; // through a hole knocked in a building
      if (t?.solid && ac.walls) t = null; // cars and bikes meet buildings as solid walls (aircraft.js wallContacts, the 'wall' event)
      if (t && ac.v.length() > 5) {
        const give = t.dk ? world.destruct.impact(t, wp, ac, p) : 1; // a building that gives way takes some of the blow (never more than a wall would)
        if (t.solid) effects.dust(wp, { x: 0, z: 0 }, 'rock', 6); else effects.leaves(wp);
        audio.play('impact', 0.5, wp.clone()); rig.shake(0.5);
        bbox.log('hit', `${t.solid ? 'building' : 'tree'} at ${ac.v.length().toFixed(1)} m/s`); ac.cause = { why: t.solid ? 'building' : 'tree', impact: ac.v.length() }; ac.damage(p, ac.v.length() * 8 / ac.R.crashMult * give, wp); ac.cause = null;
        ac.v.multiplyScalar(give < 1 ? 0.95 : 0.92);
        if (!t.solid) world.flatten(t); // flatten the tree so we don't hit it forever (walls stay; a restart stands it up again)
      }
    }
  }
  // bird strikes
  if (!ac.dead) {
    const hits = traffic.birdStrikes(ac.x, ac.radius * 0.7);
    for (const h of hits) {
      effects.feathers(h); audio.play('bird', 1, h);
      let best = null, bd = 1e9; for (const p of ac.parts) { if (!p.alive) continue; const d = ac.worldPoint(p.center).distanceTo(h); if (d < bd) { bd = d; best = p; } }
      if (best) { ac.cause = { why: 'bird' }; ac.damage(best, best.engine ? best.hp * 0.35 : best.hp * 0.08, h); hud.toast(best.engine ? `Bird strike! ${best.name} damaged` : 'Bird strike!', 'bad'); ac.cause = null; }
    }
  }
  handleEvents(f, dt);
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
    if (e.type === 'collapse' && e.phase === 'start') { rig.shake(Math.min(2, 0.5 + e.size / 50) * near); if (e.size > 20 && f.t - f.lastSlowmo > 6 && near > 0.2) { f.slowmo = 1.6; f.lastSlowmo = f.t; } }
  }
  // debris
  const burnPts = [];
  for (const d of f.debris) {
    d.step(dt, f.env);
    if (d.burning > 0 && d.age < 40) burnPts.push([d.x, d.burning]);
    else if (d.smoking > 0 && d.age < 6 && Math.random() < 0.3) effects.engineSmoke(d.x, d.v, 0.25);
  }
  for (const [p, b] of burnPts) effects.burn(p, b);
  // engine smoke for damaged engines, airshow smoke, exhaust
  if (!ac.dead) for (const p of ac.parts) {
    if (!p.alive) continue;
    if (p.engine && p.dmg > p.hp * 0.3 && Math.random() < 0.6) effects.engineSmoke(ac.worldPoint(p.engine.pos), ac.v, p.dmg > p.hp * 0.6 ? 0.08 : 0.35);
    if (p.engine && p.dmg > p.hp * 0.7 && Math.random() < 0.5) effects.flame(ac.worldPoint(p.engine.pos), ac.v, 0.6);
    if (p.engine?.burning) for (let k = 0; k < 2; k++) effects.engineSmoke(ac.worldPoint(p.center.clone().add(p.engine.dir.clone().multiplyScalar(-3.5))), ac.v, 0.85);
    if (p.smoke && ac.smokeOn) { if (p.d.cannon) f.boatFx?.cannon(p, effects); else effects.trail(ac.worldPoint(p.smoke.pos), p.smoke.color, 1); } // (a fireboat's monitors squirt water)
  }
  // wingtip contrails / vortices when pulling hard in humid air
  if (!ac.dead && Math.abs(ac.g) > 4 && ac.airspeed > 60) for (const p of ac.parts) if (p.alive && p.d.wing && p.d.cat === 'wing') { const tip = p.surfaces.at(-1); if (tip && Math.random() < 0.5) effects.puff(ac.worldPoint(tip.pos), ac.v.clone().multiplyScalar(0.8), { color: [1, 1, 1], s0: 0.3, s1: 1.5, life: 0.5, a: 0.4, drag: 2 }); }
  f.sonic.update(dt, { effects, world });
  { const t = performance.now(), u = FB.used; traffic.update(dt, effects, flightCam.position); const d = performance.now() - t; subOut += d; sub('f.traffic', d - (FB.used - u)); } // (a long frame's phases, diag.js: own time, the streamers inside (flora, the towns) not counted)
  { const T = traffic.vehicles.contacts(dt, { ac, walker: f.onFoot ? f.walker : null, env: f.env }); // (#625: traffic cars shoved aside by your vehicle, the walker knocked over by one: vehicles.js)
    if (T.bump > 1) { audio.play('impact', Math.min(0.6, 0.1 + T.bump / 40), ac.x.clone()); if (!f.onFoot) rig.shake(Math.min(0.4, T.bump / 40)); bbox.log('hit', `traffic car at ${T.bump.toFixed(1)} m/s`); }
    if (T.knocked) { audio.play('impact', 0.3, f.walker.x.clone()); rig.shake(0.3); bbox.log('foot', 'knocked over by a car'); } }
  f.boatFx?.update(dt, effects);
  const wind = world.windBase.clone().add(world.gust);
  effects.update(dt, wind);
  world.destruct.update(dt, effects, flightCam.position, f.events); // falling buildings, debris, dust, fires
  // camera
  let focus = null;
  if (ac.dead || ac.wrecked) { const biggest = ac.dead ? f.debris.reduce((a, d) => (!a || d.mass > a.mass ? d : a), null) : null; focus = biggest ? biggest.x : null; if (rig.mode === 'cockpit') rig.set('orbit'); }
  if (f.onFoot) { rig.updateWalk(dtReal, f.walker, world, f.env, (p) => !ac.dead && reach(ac, p.clone().setY(p.y - 1)) < 0.15); gvis.update(dt, ac, null, false); f.streaks?.update(dtReal, flightCam.position, ac, false); ac.setCockpitView(null); }
  else {
    rig.update(dtReal, ac, world, focus, dt); // (dt: the game time the vehicle just moved, which the chase camera follows over)
    gvis.update(dt, ac, ac.dead ? null : rig.curStation(ac), rig.mode === 'cockpit' && !focus); // (the body feels the g whatever the camera; it shows from the seat)
    f.streaks?.update(dtReal, flightCam.position, ac, ac.rocketK > 0.5 && (rig.mode === 'chase' || rig.mode === 'cockpit'));
    ac.setCockpitView(rig.mode === 'cockpit' && !focus ? rig.curStation(ac) : null); // (a capsule seat switches its cabin on: stations.js)
  }
  controls.setExit(f.blink ? null : f.onFoot ? (!ac.dead && !f.walker.down && reach(ac, f.walker.x) < WALK.reach ? 'in' : null) : outSpot(f, dtReal) ? 'out' : null);
  { const can = canRepair(f); controls.setRepair(can); // (REPAIR: on foot, facing the damaged vehicle; the first time, a hint)
    if (can && !repairHinted) { repairHinted = true; ui.hint(touchOn() ? 'Your vehicle is damaged: tap REPAIR to fix it!' : 'Your vehicle is damaged: press R to fix it!', 4500); } }
  { const t = performance.now(), u = FB.used; world.update(dtReal, flightCam, rig.vel, f.events); const d = performance.now() - t; subOut += d; sub('f.world', d - (FB.used - u)); }
  cabinSun(world.lightDir, world.q.shadows && perf.level < 3, world.deckNight ?? 0); // cockpits: the sun or moon through the glass (cabinLight.js: baked when there are no shadow maps)
  updateAircraftLights(f.nav, dtReal, f.env);
  effects.setLighting(world, flightCam);
  post.shimmer(f.sonic.shimmer(flightCam, f.shim), perf.level < 1 && qualityTier() !== 'low'); // heat haze is the first thing Auto quality sheds
  // end of flight detection
  const stopped = ac.v.length() < 0.6;
  if (!f.shownEnd && f.mission?.done !== true && !f.onFoot) { // (on foot: walked away from it; the pause menu still has restart and the hangar)
    if (ac.dead || (ac.wrecked && stopped)) { f.endT = (f.endT ?? 0) + dtReal; if (f.endT > 4) showEnd(ac.dead ? 'Kaboom! It’s in pieces.' : 'Crashed!'); }
    else if (ac.onGround && stopped && ac.stats.partsLost > 0 && ac.stats.airTime > 3) { f.endT = (f.endT ?? 0) + dtReal; if (f.endT > 4) showEnd('Crash landing!'); }
    else if (ac.x.y < world.waterLevel - 2) { f.endT = (f.endT ?? 0) + dtReal; if (f.endT > 3) showEnd('Splashdown! Glub glub.'); }
    else f.endT = null;
  }
  // audio
  const engines = {};
  if (!ac.dead) for (const p of ac.parts) {
    if (!p.alive || !p.engine || !engSound(p.engine)) continue; const e = p.engine;
    const k = engSound(e); if (!engines[k]) engines[k] = { sound: k, rpm: 0, spoolT: 0, count: 0, blades: { e_turboprop: 4, e_radial: 3, e_electric: 6, r_main4: 4 }[p.p.id] || 2, ab: false, burning: false, pos: new THREE.Vector3(), fwd: ac.forward };
    if (k === 'rotor') { engines[k].load = ac.collective ?? 0.5; engines[k].tail = ac.parts.some((q) => q.alive && q.engine?.type === 'tailrotor'); }
    const a = engines[k]; a.idleRpm = e.idleRpm; a.maxRpm = e.maxRpm; if (e.bite != null) a.bite = Math.max(a.bite ?? 0, e.bite); a.vmax = Math.max(a.vmax || 0, e.vmax || 0); a.count++; a.rpm = Math.max(a.rpm, e.rpm || 0); a.spoolT = Math.max(a.spoolT, e.spoolT || 0); a.ab = a.ab || e.abOn; a.burning = a.burning || e.burning;
    a.pos.add(ac.worldPoint(e.pos)); a.dmg = Math.max(a.dmg || 0, p.dmg / p.hp); // damage: sputter and misfire (audio.engineDamage)
  }
  // damage audio: the worst burning engine (same > 70 % rule as the flames above), and damaged parts still attached (rattle)
  const dmgAudio = { fire: null, rattle: 0 };
  if (!ac.dead) for (const p of ac.parts) {
    if (!p.alive) continue; const fr = p.dmg / p.hp;
    if (p.engine && fr > 0.7 && fr > (dmgAudio.fire?.fr ?? 0)) dmgAudio.fire = { fr, amt: 0.5 + 0.5 * Math.min(1, (fr - 0.7) / 0.3), pos: ac.worldPoint(p.engine.pos) };
    else if (!p.engine && !p.gear) dmgAudio.rattle = Math.max(dmgAudio.rattle, fr);
  }
  for (const k in engines) engines[k].pos.divideScalar(engines[k].count);
  const cockpit = rig.mode === 'cockpit' && !ac.dead && !f.onFoot;
  ac.setInsideView?.(rig.mode === 'cockpit'); // (the interior's shadows: interiorDraws.js)
  let doppler = 1;
  if (!cockpit) {
    const toCam = flightCam.position.clone().sub(ac.x).normalize();
    doppler = clamp((343 - rig.vel.dot(toCam)) / (343 - ac.v.dot(toCam)), 0.5, 2);
  }
  f.scrapeT = (f.scrapeT || 0) - dtReal;
  const gs = ac.v.length();
  const surf = world.groundAt(ac.x.x, ac.x.z).type;
  const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(flightCam.quaternion), camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(flightCam.quaternion);
  const agl = flightCam.position.y - Math.max(world.heightAt(flightCam.position.x, flightCam.position.z), world.waterLevel);
  const drive = ac.isCar && !ac.dead ? drivenWheels(ac, gs, dtReal) : null;
  audio.update({ engines: Object.values(engines), airspeed: ac.dead ? 0 : (ac.airspeed || 0), buffet: ac.dead || ac.onGround || !f.stallWarn ? 0 : Math.max(0, ac.alpha - 0.22) + (ac.stalled ? 0.15 : 0),
    onGround: ac.onGround && ac.parts.some((p) => p.alive && p.gear?.wheels.some((w) => w.contact)), groundSpeed: gs, surface: surf,
    slip: ac.isCar && !ac.dead ? Math.hypot(ac.v.dot(new THREE.Vector3(1, 0, 0).applyQuaternion(ac.q)), drive?.spin ?? 0) : null, wheelV: drive?.v ?? null,
    gear: contactGear(ac), scrape: f.scrapeT > 0 ? f.scrape : 0, stall: ac.stalled && !ac.dead && f.stallWarn, cockpit, doppler, rain: world.rain.visible ? world.W.rain : 0,
    listener: { pos: flightCam.position, fwd: camFwd, up: camUp },
    amb: { loc: world.loc.id, night: world.night, day: !world.night && world.W.rain === 0, agl, waterNear: waterProximity(f, world, flightCam.position) },
    fire: dmgAudio.fire, rattle: dmgAudio.rattle, g: ac.dead ? 0 : ac.g, acPos: ac.x, airDensity: ac.rho ?? 1.225, // (kg/m³: wind and engines could fade in thin air)
    music: flightMusic(f, ac, world) });
  f.worldSound?.update(f, flightCam.position, dtReal, net.players?.values(), cockpit);
  f.callouts?.update(world, dtReal);
  spaceMilestones(f, ac);
  flightCam.userData.ladder = rig.mode === 'chase' || rig.mode === 'cockpit';
  hud.update(ac, world, f.mission, flightCam, net.markers());
  updateLive(ac, { dt: dtReal, cockpit, world, wheelV: drive?.v ?? null, stallWarn: f.stallWarn, metric: settings.units === 'metric', traffic, net, rate: qualityTier() === 'low' || perf.level >= 2 ? 0.5 : perf.level >= 1 ? 0.75 : 1 }); // (rate: the screens redraw slower when frames are tight) // the cockpit's needles and lamps (liveDisplays.js: only ours, only seen from the cockpit)
  if (f.debug) $('#debug').textContent = `α ${(ac.alpha * 57.3).toFixed(1)}° g ${ac.g.toFixed(2)} V ${ac.airspeed?.toFixed(1)} m=${Math.round(ac.mass)} com=${ac.com.toArray().map((v) => v.toFixed(2))} w=${ac.w.toArray().map((v) => v.toFixed(2))}`;
  $('#debug').style.display = f.debug ? '' : 'none';
}

// Flying high: a toast (or a big moment) the first time each height is passed in a flight, and RCS puffs in space.
const HEIGHTS = [
  [15000, 'Above the weather, in the stratosphere!'], [20000, 'The sky is getting darker…'], [30000, 'You can see stars in the daytime!'],
  [50000, 'Halfway to space!'], [80000, 'Astronaut wings! (80 km)'], [100000, 'SPACE'],
];
function spaceMilestones(f, ac) {
  if (ac.dead) return;
  const h = ac.x.y, next = HEIGHTS[f.heightN || 0];
  if (next && h > next[0]) {
    f.heightN = (f.heightN || 0) + 1;
    if (next[1] === 'SPACE') {
      hud.center('SPACE!', 3500); hud.toast('You flew into space! Above the Kármán line, 100 km up', 'good');
      audio.mission('checkpoint', 12, 12); rig.shake(0.3); analytics.capture('space', { ...f.track, speed_kmh: Math.round(ac.v.length() * 3.6) });
    } else { hud.toast(next[1], next[0] >= 80000 ? 'good' : ''); if (next[0] >= 50000) audio.play('ring'); }
  }
  if (h > 25000 && ac.v.y < -300 && (ac.skinC ?? 0) > 400 && !f.reentry) { f.reentry = true; hud.toast('Re-entry! The air is squeezed so hard it glows', 'bad'); }
  // attitude jets: little white puffs from RCS pods while they fire
  if (ac.rcsFire > 0.08 && !ac.onGround) for (const p of ac.parts) {
    if (!p.alive || !p.d.rcs || Math.random() > ac.rcsFire) continue;
    const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    f.effects.puff(ac.worldPoint(p.center), dir.multiplyScalar(6).add(ac.v), { color: [1, 1, 1], s0: 0.15, s1: 0.9, life: 0.35, a: 0.55, drag: 0, grav: 0 });
  }
}

// Which music track suits the moment: the heroic one during a mission, a quiet one when cruising high, nothing near the ground or after a crash.
function flightMusic(f, ac, world) {
  if (ac.dead || ac.wrecked) return null;
  if (f.mission && !f.mission.done) return 'mission';
  const h = ac.x.y - Math.max(world.heightAt(ac.x.x, ac.x.z), world.waterLevel);
  f.musicHigh = h > (f.musicHigh ? 120 : 250); // hysteresis so it doesn't flicker around the threshold
  return f.musicHigh && !ac.onGround ? 'cruise' : null;
}
// what is touching the ground: 'skid' (helicopter skids), 'float' or 'wheel' (picks the ground-roll sound)
function contactGear(ac) {
  for (const p of ac.parts) if (p.alive && p.gear?.wheels.some((w) => w.contact)) return p.gear.skid ? 'skid' : p.gear.float ? 'float' : 'wheel';
  return 'wheel';
}
// 0..1: how close the camera is to open water (sampled in rings, refreshed twice a second)
function waterProximity(f, world, p) {
  if (f.waterT && f.t - f.waterT < 0.5) return f.waterNear;
  f.waterT = f.t;
  let best = 1e9;
  for (const r of [0, 30, 70, 130, 220, 340, 500]) {
    for (let k = 0; k < (r ? 12 : 1); k++) {
      const a = (k / 12) * Math.PI * 2;
      if (world.sampleGrid(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r) < world.waterLevel) { best = r; break; }
    }
    if (best < 1e9) break;
  }
  // height above the water also counts as distance
  const d = Math.hypot(best, Math.max(0, p.y - world.waterLevel));
  f.waterNear = best < 1e9 ? Math.max(0, 1 - d / 450) : 0;
  return f.waterNear;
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
  let lift = -Infinity; const hp = new THREE.Vector3();
  for (const p of ac.parts) {
    for (const h of p.hull) { ac.worldPoint(h, hp); lift = Math.max(lift, env.groundAt(hp.x, hp.z, hp.y).h - hp.y); }
    if (p.gear) for (const w of p.gear.wheels) { ac.worldPoint(w.top.clone().addScaledVector(w.dir, w.len + w.r), hp); lift = Math.max(lift, env.groundAt(hp.x, hp.z, hp.y).h - hp.y); }
  }
  if (Number.isFinite(lift)) ac.x.y += lift - 0.001; // resting on it (in contact), not dropped onto it
  ac.syncVisual();
}
// Hold-down clamps: the vehicle stays exactly where it stands (no jitter, no toppling over on a narrow deck) until its
// engines push up harder than its weight and the swing arm is out of the way, then lets go.
function holdDown(f, ac, pad) {
  let up = 0;
  if (!ac.dead && !ac.wrecked) for (const p of ac.parts) if (p.alive && p.engine) up += (p.engine.thrustNow || 0) * _v.copy(p.engine.dir).applyQuaternion(ac.q).y;
  if (ac.dead || ac.wrecked || (up > ac.mass * 9.81 && pad.armClear)) { f.clamp = null; return; }
  ac.x.copy(f.clamp.x); ac.q.copy(f.clamp.q); ac.v.set(0, 0, 0); ac.w.set(0, 0, 0); ac.wW.set(0, 0, 0); ac.syncVisual();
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

// ---------- spawn planning ----------
// Starts in the air used to be fixed offsets from the runway, which put planes inside hillsides wherever there is high
// ground off a runway end (Jungfrau, Alpine). Sample the terrain and pick a runway end / glide angle / distance that clears it.
const SPAWN_MARGIN = 30;
function groundMax(world, x, z, r = 60) { let m = world.waterLevel; for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) m = Math.max(m, world.heightAt(x + dx, z + dz)); return m; }
// s = +1 approaches over +z flying towards -z (heading 0), s = -1 from -z (heading pi)
function planApproach(world, rwy) {
  const L = rwy.len, h = rwy.h ?? world.loc.rwyH;
  let best = null;
  for (const dist of [2600, 2000, 1500, 1100]) for (const deg of [3, 4, 5, 6.5]) for (const s of [1, -1]) {
    const t = Math.tan(THREE.MathUtils.degToRad(deg)); let worst = Infinity;
    for (let d = 0; d <= dist; d += 40) { const need = h + d * t + 3, g = groundMax(world, rwy.x, s * (L / 2 - 380 + d)); worst = Math.min(worst, need - g - (d > 500 ? SPAWN_MARGIN : 0)); }
    const c = { s, dist, deg, worst, heading: s > 0 ? 0 : Math.PI, alt: h + dist * t + 3 };
    if (worst >= 0) return c;
    if (!best || worst > best.worst) best = c;
  }
  best.alt -= best.worst; // nothing clean: steepen the best one until it clears
  return best;
}
function planAirStart(world, rwy, above) {
  const L = rwy.len, h = rwy.h ?? world.loc.rwyH;
  const plan = (s) => { // the start point and the 3 km run in towards the runway
    let need = h + above;
    for (let d = 0; d <= 3000; d += 100) { const z = s * (L / 2 + 1200 - d); need = Math.max(need, groundMax(world, rwy.x, z, 300) + 250); }
    return { s, heading: s > 0 ? 0 : Math.PI, alt: need };
  };
  const a = plan(1), b = plan(-1);
  return b.alt < a.alt - 50 ? b : a; // prefer the usual side unless the other one is clearly lower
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
function applyQuality() {
  const tier = qualityTier();
  renderer.setPixelRatio(pixelRatio());
  // Never switch the composer off mid-flight: rendering straight to the canvas changes every material's shader key
  // (output colour space / tone mapping) and recompiles them all, right when the frame rate is already struggling (#99).
  // Under load shed the bloom pass instead.
  post.enabled = tier !== 'low'; post.bloom.enabled = perf.level < 2;
  post.setSamples(0); // MSAA cost 7-22 ms/frame at these resolutions; SMAA does the job for ~1 ms
  // Settings > Smooth edges at every tier (#564): Low the canvas's MSAA (above), Medium FXAA-lite in the grade pass (an
  // MSAA scene target would write every sample out on a tiled GPU: three only discards them on Oculus), High/Ultra SMAA
  post.setSMAA(isHigh(tier) && perf.level < 2 && smoothEdges());
  post.setFXAA(tier === 'medium' && smoothEdges());
  post.setUltra(tier === 'ultra' && perf.level < 1); // AO and sun shafts: the first things Auto sheds on Ultra
  post.setSharpen(renderer.getPixelRatio() < (window.devicePixelRatio || 1) - 0.01 ? 0.6 : 0.2);
  renderer.shadowMap.type = isHigh(tier) ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  if (F) { if (F.world.cascades) F.world.cascades.enabled = F.world.q.shadows && perf.level < 3; else { const on = F.world.q.shadows && perf.level < 3; F.world.sun.shadow.intensity = on ? 1 : 0; F.world.sun.shadow.autoUpdate = on; } } // never toggle castShadow mid-flight: it recompiles every lit shader
  if (F) F.world.detailU.tDetail.value = perf.level < 3 ? 1 : 0; // photo ground detail goes last, with shadows
  if (F) F.world.setPerfLevel?.(perf.level); // thinner clouds, no cirrus when struggling
  if (F) F.world.flora.setPerf?.(perf.level); // grass ring, then tree LOD range shrink under load
  hangar.setQuality(tier);
  FOG.fogVtx.value = tier === 'low' ? 1 : 0;
  setAnisoCap(renderer, tier === 'low' ? LOW_ANISO : 0, [F?.scene, hangar.scene]); // (#480: 2x anisotropic filtering at Low, aniso.js; the hangar's too, #530)
  onResize();
}
// Adaptive quality: keep the frame rate up by lowering the render resolution, then
// switching off the most expensive effects (MSAA -> bloom/post -> shadows) if needed.
function governPerf(dt, drawnMs) {
  if (!CLASSIC) { if (drawnMs == null) return; dt = Math.min(0.1, drawnMs / 1000); } /* (New: per drawn frame, G1 above) */
  const ms = dt * 1000; perf.ema += (ms - perf.ema) * 0.05; perf.fps = 1000 / perf.ema;
  if (state === 'flight' && F?.t0) { if (ms < 1000) { F.frames++; F.activeT += dt; } if (!F.paused && performance.now() - F.t0 > 8000 && ms < 1000) F.fpsLow = Math.min(F.fpsLow, perf.fps); F.maxLevel = Math.max(F.maxLevel, perf.level); if (net.count > F.playersMax) F.playersMax = net.count; }
  const fpsEl = document.getElementById('fps-meter');
  if (fpsEl) { fpsEl.style.display = settings.showFps && state === 'flight' ? '' : 'none'; if (settings.showFps) fpsEl.textContent = `${Math.round(perf.fps)} fps · ${Math.round(renderer.getPixelRatio() * 100)}% res${perf.level ? ' · lite ' + perf.level : ''}`; }
  if (state !== 'flight' && state !== 'hangar') return;
  if (fixedRes()) return; // (a fixed resolution: nothing changed for the frame rate, Settings > Resolution)
  const manual = settings.quality !== 'auto'; // a chosen tier keeps all its content; only the resolution adapts
  const now = performance.now();
  if (ms > Math.max(250, perf.ema * 4)) return; // ignore hitches (loading, tab switches): against the recent frame time, not a fixed 100 ms, which threw away the tablet's steady ~100 ms frames over a city (#463)
  if (perf.ema > 22) { perf.slowT += dt; perf.fastT = 0; } else if (perf.ema < 17.5) { perf.fastT += dt; perf.slowT = 0; } else { perf.slowT = perf.fastT = 0; }
  if (now - perf.lastChange < 1500) return;
  if (manual) {
    if (perf.slowT > 1.5 && perf.scale > 0.6) { perf.scale = Math.max(0.6, perf.scale - 0.1); perf.slowT = 0; perf.lastChange = now; applyQuality(); }
    else if (perf.fastT > 5 && perf.scale < 1) { perf.scale = Math.min(1, perf.scale + 0.08); perf.fastT = 0; perf.lastChange = now; applyQuality(); }
    return;
  }
  if (perf.slowT > 1.5) {
    if (qualityTier() === 'ultra' && perf.level === 0 && perf.scale < 0.95) perf.level = 1; // Ultra: shed the post effects after one resolution step
    else if (perf.scale > 0.55) perf.scale = Math.max(0.55, perf.scale - 0.12); else if (perf.level < 3) perf.level++;
    perf.slowT = 0; perf.lastChange = now; applyQuality();
  } else if (perf.fastT > 5 && (perf.scale < 1 || perf.level > 0)) {
    if (perf.level > 0 && perf.scale >= 0.9) perf.level--; else perf.scale = Math.min(1, perf.scale + 0.08);
    perf.fastT = 0; perf.lastChange = now; applyQuality();
  }
}
// Depth precision is set almost entirely by the near plane: at 0.2 m a 24-bit depth buffer resolves only ~250 m steps
// 30 km out, so from high up the far sea, skirt and terrain tiles z-fight in horizontal bands. Push the near plane out
// as far as the closest things allow (our own plane's bounding sphere, the ground below the camera); the cockpit view,
// a close orbit and crashes keep the default.
function fitNearPlane(f) {
  const cam = flightCam, ac = f.ac, w = f.world, p = cam.position;
  let room = 0;
  if (!ac.dead && !ac.wrecked) {
    const dAc = p.distanceTo(ac.x) - ac.radius * 1.3;
    const dGnd = p.y - Math.max(w.heightAt(p.x, p.z), w.waterLevel) - 60; // trees, buildings, hills nearby
    room = Math.min(dAc, dGnd);
  }
  let near = clamp(room * 0.5, 0.2, w.rain?.visible || w.snow?.visible ? 0.5 : 20); // rain/snow streaks right in front of the lens
  if (rig.mode === 'cockpit' && !ac.dead && rig.near) near = rig.near; // from the seat's clearance (stations.js): the panel and canopy frame never clip
  // the far plane reaches the edge of the far terrain (where the haze has swallowed everything); depth precision is
  // set by the near plane, so the long far plane costs next to nothing
  const view = w.tiles?.far.viewDist() ?? 0, far = Math.max(60000, view, p.y > 5000 ? Math.hypot(view, p.y) * 1.1 : 0); // up high: still reach the world's far edge
  if (Math.abs(near - cam.near) > 0.02 || far !== cam.far) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
}
// tests (tools/test, __sky.fixedDt): the game time each drawn frame steps, instead of the frame's own time, so what a
// test's drawn frames do is the same on any machine (null in play: always)
let testDt = null;
let subOut = 0; // (this frame's World.update and traffic ms, the step's own time without them: frameBudget.js sub)
function frame(now) {
  requestAnimationFrame(frame);
  // (Settings > Frame pacing: in a flight, this rAF let go while the GPU is behind; its time carries over to the next frame, pacer.js)
  const flying = state === 'flight' && !!F && !F.warm && !F.paused, t = performance.now();
  if (!pacer.tick(now, t, flying)) return;
  diag.frameBegin(now); // (the frame timeline, before the frame's JS: diag.js, #469)
  const raw = now - last, dt = Math.min(0.1, raw / 1000), drawnMs = CLASSIC ? raw : drawnInterval(last); last = now;
  if (flying) pacer.begin(now, t, raw); else pacer.reset();
  governPerf(dt, drawnMs);
  if (state !== prevState) { if (state === 'hangar') { hperf.arm(); programPool.idle(poolKey(flightCfg.location)); } else { hperf.stop(false); hangarRes(false); hangarDrewLast = false; } prevState = state; } // (a hangar visit: its own windows; the canvas back to its size)
  if (state === 'hangar') hperf.frame(raw, hangarDrew && (CLASSIC || drew.last), fstat); hangarDrew = false; /* (New, G1: a frame the core skipped drew nothing) */
  if (state === 'flight' && F) { if (F.perfRec) { if (drawnMs != null) perfFrame(F, drawnMs); else if (!F.paused && !document.hidden) F.perfRec.undrawn++; } else if (F.steadyAt != null && F.t >= F.steadyAt) { F.steadyAt = null; F.perfRec = newPerfRec(lastStart, 'steady'); } }
  const js0 = performance.now(); renderer.info.reset(); // (autoReset off: the frame's passes all counted, flight_perf)
  frameBegin(); // (the frame's one streaming budget, #406: frameBudget.js)
  try { frameBody(dt); } finally { fstat.js = performance.now() - js0; fstat.calls = CLASSIC ? renderer.info.render.calls : gfxCore.stats?.draws ?? 0; fstat.tris = CLASSIC ? renderer.info.render.triangles : gfxCore.stats?.triangles ?? 0; frameEnd(fstat.js); fstat.st = FB.frame.used; fstat.share = FB.frame.share; diag.frameDone(fstat); if (!CLASSIC) { drew.last = !gfxCore.stats || gfxCore.stats.rendered !== 0; if (!drew.last) pacer.undrawn(); } }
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
  programPool.idle(poolKey(flightCfg.location)); // (the picked place's programs, compiled while nothing happens here)
  const want = hangar.update(dt), draw = want || (!CLASSIC && (gfxCore.picturesBusy() || (state === 'hangar' && gfxCore.warming))), post0 = isHigh(qualityTier()) && perf.level < 2; // (New: a picture waiting is drawn in the hangar's frame, #642 H1)
  if (draw || hangarLo) {
    const s = renderer.getSize(new THREE.Vector2()), pr = pixelRatio(), big = s.x * s.y * pr * pr > HANGAR_MOVE_PX * 1.2;
    hangarRes(want && hangarDrewLast && !post0 && qualityTier() === 'low' && big); /* (a picture's frames are not the hangar moving) */
    post.look({ bloom: 0.3, threshold: 3.0, vignette: 0.35, warmth: 0.3 });
    post.ambientOcclusion({ radiusK: 0.03, rMin: 0.12, rMax: 1.2, maxDist: 250, strength: 1.1 }); post.shafts(post.atmos.sunUV, 0); // Ultra: contact shadows under the plane
    setCrewView(renderer.domElement.height, qualityTier()); // (the crew's detail by size on screen: hangar.crewLod)
    const rd0 = performance.now();
    if (!CLASSIC) gfxCore.frame(hangar.camera, { scene: hangar.scene, background: hangar.scene.background, fog: hangar.scene.fog, view: 'hangar', hangar, tier: qualityTier(), look: post }); // (#642: the render core)
    else if (post0) post.render(hangar.scene, hangar.camera, dt); else renderer.render(hangar.scene, hangar.camera);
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
      const w = F.world, sp = flightCam.position.clone().addScaledVector(w.sunDir, 1000).project(flightCam);
      const onScreen = sp.z < 1 && Math.abs(sp.x) < 1.4 && Math.abs(sp.y) < 1.4;
      // (whether the sun is hidden: a walk towards it over the ground and through the clouds, only while it's on screen
      // (the flare is all it's for) and 10 times a second (smoothed below anyway), #469)
      if (onScreen && !(F.sunAt > F.t - 0.1)) { F.sunAt = F.t; F.sunSeen = w.sunVisibility(flightCam); } else if (!onScreen) F.sunSeen = 0;
      const vis = F.sunSeen ?? 0; F.sunVis = (F.sunVis ?? 0) + (vis - (F.sunVis ?? 0)) * Math.min(1, dt * 6);
      post.flare(new THREE.Vector2(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5), onScreen ? F.sunVis * (1 - w.W.dark) : 0, w.sun.color, flightCam.aspect);
      // Ultra: sun shafts from the open sky around the sun (also when the sun itself is just behind a ridge or a cloud)
      post.ambientOcclusion({ radiusK: 0.04, rMin: 0.25, rMax: 8, maxDist: 1200, strength: 1.5 }); // (a small floor so close-ups get crisp contact shadows, not metre-wide smudges)
      post.shafts(new THREE.Vector2(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5), sp.z < 1 && w.sunDir.y > -0.03 ? (1 - w.W.dark) * smoothstep(1.8, 1.0, Math.max(Math.abs(sp.x), Math.abs(sp.y))) : 0, w.sun.color);
      const golden = Math.max(0, 1 - Math.abs(w.sunElev - 0.08) / 0.3);
      post.look({ bloom: w.night ? 0.65 : 0.5, threshold: w.night ? 2.5 : 4.0, warmth: golden * 1.5 - w.W.dark * 0.5, saturation: (0.97 + golden * 0.12 - w.W.dark * 0.25) * (1 - 0.7 * (gvis.shown ? smoothstep(0, 0.7, gvis.grey) : 0)), contrast: 1.12, vignette: 0.3 }); // near-neutral colour, a little more contrast: photographic rather than candy
      fitNearPlane(F);
      setCrewView(renderer.domElement.height, qualityTier()); // (the crews' detail by size on screen: planeDetail DetailLOD)
      const warm = F.warm, restore = warm && !warm.n++ ? warmShaders(F.scene, warm.skip) : null;
      flushNew();
      if (CLASSIC) F.world.towns?.city?.occlude(flightCam, renderer); // (with the frame's final camera: realCity.js occlude; New mode: the render core's, gfx/core/occlusion.inl, fed by src/gfx/layers/buildings.js)
      const progs = renderer.info.programs, n0 = progs.length;
      const unforce = warm && (warm.n === 1 || warm.joined?.length) ? forceDraw([...(warm.n === 1 ? firstDraws(F.scene) : []), ...(warm.joined?.splice(0) ?? [])]) : null; // (the first frame: every stand-in and far-switched near detail too)
      diag.poll(); const rd0 = performance.now(); sub('f.prep', rd0 - tPr); diag.gpuBegin(); if (CLASSIC) post.render(F.scene, flightCam, dt); else gfxCore.frame(flightCam, { scene: F.scene, background: F.scene.background, fog: F.scene.fog, view: 'flight', flight: F, look: post }); /* (look: Classic's grade numbers, which New's post-processing takes above Low: src/gfx/quality.js POST) */ /* (#642: the render core) */ diag.gpuEnd(); fstat.rd = performance.now() - rd0; diag.afterRender(); pacer.submit();
      unforce?.();
      if (warm?.n === 1) mark(warm.rec, 'frame');
      if (F.wantShot) { F.wantShot = false; report(grabShot()); } // (🐞: a WebGL canvas can only be read straight after it's drawn)
      // A program first made DURING the draw is a stall: the frame waits for it to compile (#273). Ones readyFirst made
      // between frames are not: those objects wait hidden. (Under the loading screen, compiling in the draw is the point.)
      if (!F.warm && progs.length > n0) { const names = progs.slice(n0).map((p) => `${p.name} ${p.cacheKey?.slice(-48)}`).join(' | '); console.warn(`[shaders] ${progs.length - n0} compiled in flight, stalling a frame: ${names}`); window.__inflightCompiles = (window.__inflightCompiles || 0) + progs.length - n0; }
      if (!F.warm) retireStandIns(); // (the shader warm-up stand-ins: drawn no more 60 frames in, standIns.js)
      if (!F.warm && F.world.later?.length) { FB.later = grant('later', 6); F.world.later.shift()(); spent('later'); FB.later = 6; } // (what the World left till after the start: one job a frame, its shaders compiled hidden, readyFirst)
      if (restore) { restore(); compileWith(F.scene, F.effects.boom, warm); } // and every shader as lit by a crash's explosion flash (effects.js)
      // ...and until the ground photos have arrived (their upload, and the rock impostors' re-capture, would hitch), and the street cars' models (startFlight loads them first, so this is a safety net)
      else if (warm) { const lp = F.world.layout?.progress() ?? 1, early = runEarly(F.world, warm); if (!warm.settle) { warm.settle = true; loadBar.phase('settle', null, () => (F?.world.layout?.progress() ?? 1) * 0.8); /* (the layout's chunks round the start; the textures and cars after it on time) */ } const sp = F.spawn.x, LY = F.world.layout, under = !F.reseat || LY.readyIn(sp.x - 2, sp.z - 2, sp.x + 2, sp.z + 2); /* (a start on the ground: the layout's chunk under it in, reseat) */
        const wait = (F.world.waitingOn ? F.world.waitingOn() : F.world.loaded?.() === false ? 'world' : null) || (!F.traffic.vehicles.ready ? 'cars' : !under ? 'under' : early ? 'early' : shaderTiming.linkSome(renderer, [F.ac.root, F.world.flora?.group]) ? 'shaders' : !CLASSIC && gfxCore.warming ? 'paint' : null), ok = !wait; loadBar.text(wait === 'paint' ? `${SETTLING.paint} ${gfxCore.warmLine}` : SETTLING[wait] ?? SETTLING.world); /* (paint: New mode's warm-up, #642 D1: every output the flight's layers declare drawn once) */ if (wait && warm.rec) { (warm.rec.wait ||= {})[wait] = performance.now(); warm.rec.waitNow = wait; warm.rec.lp = lp; } const late = performance.now() - warm.t; if (ok || (late > (!under ? 15000 : early ? 12000 : lp < 1 ? 4000 : 3000) && (CLASSIC || !gfxCore.warming || late > 60000))) { /* (#642 D1: a give-up on the rest still waits for New mode's warm-up, up to 60 s) */ F.warm = null; if (!CLASSIC) gfxCore.loading(false); if (F.world.early?.length) F.world.later.unshift(...F.world.early.splice(0)); /* (gave up: the rest after the start) */ if (F.reseat?.()) { F.ac.syncVisual?.(); F.spawn = { x: F.ac.x.clone(), q: F.ac.q.clone() }; F.spawnPose = { x: F.ac.x.toArray(), q: F.ac.q.toArray(), v: F.ac.v.toArray() }; } loadBar.done(); $('#loading').classList.remove('show'); flightReady(F, warm.n, ok); } }
    }
  }
}
// The first flight frame (still under the loading screen) also draws every shadow caster that is hidden or off screen
// (tree LODs nobody is near yet, far town detail) into the shadow maps: the shadow-depth shaders, which
// renderer.compileAsync doesn't cover, then compile behind the loading screen instead of as a hitch in flight.
// Compile the scene's shaders as they'd be with one more light in it, holding the loading screen (warm.pending) until
// they're done: a compile left running stalls the frames after it. renderer.compile sets up the lights it sees, so a
// last pass without the light puts them back for the next frame's shadow maps.
// renderer.compileAsync, but a material freed while it waits (the flight ended or restarted mid-warm-up: its program is
// gone) counts as done instead of throwing from three's polling timer ('reading isReady' of undefined)
function compileAsync(scene, cam, progs = null) {
  if (!CLASSIC) return Promise.resolve(scene); // (New mode, #642: no programs; the core pre-warms its own materials)
  const mats = renderer.compile(scene, cam);
  if (!renderer.extensions.has('KHR_parallel_shader_compile')) return Promise.resolve(scene);
  // (and while the GPU compiles, the textures uploaded: the main thread waits idle then, and the first frame did all of it, #371)
  const texs = new Set(); for (const m of mats) { for (const v of Object.values(m)) if (v?.isTexture) texs.add(v); for (const u of Object.values(m.uniforms || m.userData?.U || {})) if (u?.value?.isTexture) texs.add(u.value); }
  const up = [...texs].filter((t) => t.image && !t.isRenderTargetTexture && !renderer.properties.get(t).__webglTexture);
  const upload = () => { const t0 = performance.now(); while (up.length && performance.now() - t0 < 25) { try { renderer.initTexture(up.pop()); } catch { /* (a texture three can't init outside a draw: it uploads then) */ } } if (up.length) setTimeout(upload, 0); };
  setTimeout(upload, 0);
  if (progs) progs.n = mats.size; // (how many are left: the loading bar, #408)
  return new Promise((res) => { const poll = () => { mats.forEach((m) => { const p = renderer.properties.get(m)?.currentProgram; if (!p || p.isReady()) mats.delete(m); }); if (progs) progs.left = mats.size; if (mats.size) setTimeout(poll, 10); else res(scene); }; poll(); });
}
// Objects that join the flight scene after the warm-up (streamed tiles, street cars, late models, other players, #273)
// compile their shaders between frames and stay hidden until those are ready, so a new shader is never a stall: at
// worst the object appears a few frames late. Nothing registers for this: Object3D.add is watched, so new content is
// covered automatically. Events that must show at once (crashes, explosions, splashes, booms) don't come through
// here: they are pooled and in the scene at load, so the warm-up compiles them.
// three r170: the per-draw program check reads a BatchedMesh's colorTexture, which r170 keeps as _colorsTexture, so
// every batch draw looked changed and three.js worked out its program's parameters again (~50 a frame at New York: the
// player's plane batches (acBatch), the parked planes, traffic; #469). The alias makes the check see what
// getParameters saw.
if (!('colorTexture' in THREE.BatchedMesh.prototype)) Object.defineProperty(THREE.BatchedMesh.prototype, 'colorTexture', { configurable: true, get() { return this._colorsTexture ?? null; } });
const _add = THREE.Object3D.prototype.add, fresh = [];
THREE.Object3D.prototype.add = function (...objs) {
  const r = _add.apply(this, objs);
  if (F?.live && CLASSIC) { let p = this; while (p.parent) p = p.parent; if (p === F.scene) for (const o of objs) if (o?.parent === this) fresh.push(o); }
  return r;
};
const PARALLEL = () => renderer.extensions.has('KHR_parallel_shader_compile');
// The queued objects, compiled as one batch (renderer.compile walks the whole scene for its lights on every call, so not
// once per add). It walks its first argument with traverse and, as here it isn't the target scene, traverseVisible for
// lights: a stand-in that offers both over the queue.
// (a mesh's materials, each with what makes its program differ by object: instanced, batched, skinned, vertex colours
// with alpha, tangents, morph targets)
const compiledKeys = new Set();
const progKey = (x) => { const g = x.geometry, a = g?.attributes || {}, v = (x.isInstancedMesh ? 'i' + (x.instanceColor ? 'c' : '') : '') + (x.isBatchedMesh ? 'b' + (x._colorsTexture ? 'c' : '') : '') + (x.isSkinnedMesh ? 's' : '') + (x.isPoints ? 'p' : x.isLine ? 'l' : x.isSprite ? 'S' : '') + (a.color ? 'v' + a.color.itemSize : '') + (a.tangent ? 't' : '') + (g?.morphAttributes?.position ? 'm' + g.morphAttributes.position.length : ''); return [].concat(x.material).map((m) => m.uuid + '|' + m.version + '|' + v); };
function flushNew() {
  if (!fresh.length) return;
  if (!CLASSIC) { fresh.length = 0; return; } // (New mode, #642: nothing to compile)
  const objs = fresh.filter((o) => { let p = o; while (p.parent) p = p.parent; return p === F.scene; }); fresh.length = 0;
  if (!objs.length) return;
  // (only meshes with a material drawn a way not compiled yet: streaming adds meshes all the time, nearly all with a
  // material and kind already compiled, and renderer.compile worked out each one's program again, ~0.45 ms a frame at
  // 4x, #469)
  const need = []; for (const o of objs) o.traverse((x) => { if (!x.material) return; const k = progKey(x); if (k.some((q) => !compiledKeys.has(q))) { need.push(x); k.forEach((q) => compiledKeys.add(q)); } });
  if (!need.length) return;
  if (F.warm) (F.warm.joined ||= []).push(...need); // (under the loading screen: drawn once, wherever they are, before it lifts: forceDraw)
  const was = renderer.getRenderTarget(); renderer.setRenderTarget(post.enabled ? post.composer.readBuffer : null); // (as the scene really renders)
  const mats = renderer.compile({ traverse: (fn) => need.forEach(fn), traverseVisible() {} }, flightCam, F.scene);
  renderer.setRenderTarget(was);
  // (no background compile here: it links on first use whatever we do. And under the loading screen nothing is held:
  // the screen hides it anyway, and the first frame must draw it for its shadow shaders, warmShaders)
  if (!PARALLEL() || F.warm) return;
  const ready = (m) => { const p = renderer.properties.get(m)?.currentProgram; return !p || p.isReady(); }; // (freed meanwhile: done)
  const pend = new Set([...mats].filter((m) => !ready(m))); if (!pend.size) return;
  // (counted for the shader sweep: an event, which must show at once, may never end up here; tools/test/shadercheck.js)
  window.__lateShows = (window.__lateShows || 0) + pend.size;
  console.info(`[shaders] ${pend.size} new, shown when compiled: ${[...pend].map((m) => m.name || m.type).join(', ')}`);
  const held = [];
  for (const o of objs) o.traverse((x) => { const ms = Array.isArray(x.material) ? x.material : x.material ? [x.material] : []; if (ms.some((m) => pend.has(m))) held.push(hide(x)); });
  const t0 = performance.now(), poll = () => { for (const m of pend) if (ready(m)) pend.delete(m); if (pend.size && performance.now() - t0 < 5000) setTimeout(poll, 10); else held.forEach((show) => show()); };
  poll();
}
// World.early (#469): what the World builds once it's up but wants behind the loading screen: the airport's parked planes,
// the marina's moored boats. Their programs (a dozen or so each, plain three.js materials no other mesh uses) were
// first drawn mid-flight the moment they came into view (the parked planes on the take-off roll, the boats as you
// banked round towards the harbour): on a device without KHR_parallel_shader_compile (the tablet's Adreno) each one
// a ~100 ms stall, ~2 s in all. Run in the settle (EARLY_MS a frame); true while that isn't done or its last meshes not
// yet drawn: two frames more (the frame after a job, flushNew compiles what it added; the one after, forceDraw draws it).
const EARLY_MS = 100;
function runEarly(world, warm) {
  const E = world.early; if (!E?.length) return warm.n < (warm.earlyTo ?? 0);
  // (#409: 100 ms a frame, not 30: the screen is up and each of its frames draws the whole scene, so the fewer the sooner)
  const t0 = performance.now(), was = FB.later, f0 = fresh.length; FB.later = EARLY_MS;
  try { while (E.length && performance.now() - t0 < EARLY_MS) E.shift()(); } finally { FB.later = was; }
  // (and every mesh they added drawn once too, not only those with a new program: their geometry's upload, ~8 MB for the
  // moored boats, was a 270 ms frame as they came into view)
  for (let i = f0; i < fresh.length; i++) fresh[i].traverse((x) => { if (x.isMesh) (warm.joined ||= []).push(x); });
  if (!E.length) warm.earlyTo = warm.n + 2;
  return true;
}
// What the first frame under the loading screen draws whatever it's switched to (forceDraw): every shader warm-up stand-in
// (standIns.js: today's roads round the start are hidden under the layout, so theirs weren't drawn) and the near detail of
// every FarLOD (farLod.js), on screen or not: the circuit's traffic plane first came within PATTERN_FAR ~100 s into a
// New York flight, its 5 programs a 200 ms stall (#469)
function firstDraws(scene) {
  const out = liveStandIns();
  scene.traverse((o) => { if (o.isLOD && o.near) o.near.traverse((x) => { if (x.isMesh) out.push(x); }); });
  return out;
}
// Meshes drawn this frame whatever their visibility, LOD or frustum says (World.early's, all a program not compiled yet
// joined under the loading screen: flushNew): each mesh and its parents shown, the mesh not culled. The returned
// function puts everything back. (Layers kept: a mesh no camera draws needs no program.)
function forceDraw(meshes) {
  const undo = [], seen = new Set();
  for (const m of meshes) {
    if (!m.parent || !m.layers.mask) continue;
    if (m.frustumCulled) { m.frustumCulled = false; undo.push(() => (m.frustumCulled = true)); }
    for (let p = m; p && !p.isScene && !seen.has(p); p = p.parent) {
      seen.add(p); if (hiding.has(p)) continue; let v = p.visible; const o = p;
      Object.defineProperty(o, 'visible', { configurable: true, get: () => true, set: (x) => { v = x; } }); // (a FarLOD sets its near/far's in the render: held)
      undo.push(() => { delete o.visible; o.visible = v; });
    }
  }
  return () => { for (const u of undo) u(); };
}
// Hidden without touching what the game sets: reads of .visible say false meanwhile, writes are kept and apply after.
const hiding = new WeakSet();
function hide(o) {
  if (hiding.has(o)) return () => {}; // (re-added while still waiting: the first hold shows it)
  hiding.add(o); let v = o.visible;
  Object.defineProperty(o, 'visible', { configurable: true, get: () => false, set: (x) => { v = x; } });
  return () => { delete o.visible; o.visible = v; hiding.delete(o); };
}
function compileWith(scene, light, warm) {
  const target = () => renderer.setRenderTarget(post.enabled ? post.composer.readBuffer : null);
  warm.pending = true;
  const had = !!light.parent || light.userData.flash === false; // the explosion light now lives in the scene permanently: don't take it out again (Low: no flash light at all, effects.js; nothing to compile with it)
  target(); if (!had) scene.add(light); const done = compileAsync(scene, flightCam); if (!had) scene.remove(light); renderer.setRenderTarget(null);
  const finish = (via) => { if (!warm.pending) return; target(); renderer.compile(scene, flightCam); renderer.setRenderTarget(null); warm.pending = false; warm.t = performance.now(); mark(warm.rec, 'effects'); if (warm.rec) warm.rec.via.effects = via; };
  done.catch(() => {}).then(() => finish('done')); flightLater(() => finish('timeout'), 15000); /* (readiness 3: a flight timer, cleared when it ends: its scope holds warm and the scene, so the World, for 15 s) */
}
function warmShaders(scene, skip = null) {
  const undo = [];
  for (const top of scene.children) if (!skip?.has(top)) top.traverse((o) => {
    if (!o.castShadow) return;
    for (let p = o; p; p = p.parent) if (!p.visible) { const q = p; q.visible = true; undo.push(() => (q.visible = false)); }
    if (o.frustumCulled) { o.frustumCulled = false; undo.push(() => (o.frustumCulled = true)); }
  });
  // (three.js draws every plain shadow caster with one shared depth material, its side switched per caster, and only
  // builds it a new shader when something else changes between two casters (instanced or not): so whether a side's
  // shadow shader is built here hung on the order the casters happened to be drawn in, and a two-sided caster (a road
  // bridge's concrete) could build it in flight. Stand-ins with a depth material of each side of their own build all three)
  for (const [mt, dm] of DEPTH_SIDES) { const m = new THREE.Mesh(WARM_TRI, mt); m.castShadow = true; m.frustumCulled = false; m.customDepthMaterial = dm; scene.add(m); undo.push(() => scene.remove(m)); }
  // (and batched ones of each side: a batch's shadow shader is another program, and one made after the start, like the
  // parked planes' (parkedBatch.js), cast with a side the vehicle's own batches (acBatch.js) didn't have built it in flight)
  for (const [mt, dm] of DEPTH_SIDES) { const b = new THREE.BatchedMesh(1, 3, undefined, mt); b.addInstance(b.addGeometry(WARM_TRI)); b.castShadow = true; b.frustumCulled = false; b.perObjectFrustumCulled = false; b.customDepthMaterial = dm; scene.add(b); undo.push(() => { scene.remove(b); b.dispose(); }); }
  return () => { for (const u of undo.reverse()) u(); };
}
// (each side: a material that draws nothing and casts its shadow from that side, WebGLShadowMap setting its depth
// material's side from it; and that depth material, as WebGLShadowMap's own)
const DEPTH_SIDES = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide].map((side) => [new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: side }), new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })]);
const WARM_TRI = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(9, 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); // (a triangle of no size)
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  post.setSize(w, h, renderer.getPixelRatio());
  hangar.resize(w, h); flightCam.aspect = w / h; flightCam.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
// Long-presses on a tablet must never open the browser's context menu or start a text selection:
// both cancel the touch and leave the controls stuck.
// Only real text boxes keep the menu (for paste). Sliders are <input> too, but on Android a long-press on one
// opened the browser's own menu, so they are covered like everything else.
const TEXT_INPUT = 'textarea, input:not([type]), input[type=text], input[type=search], input[type=url], input[type=number]';
const notText = (e) => !(e.target.closest && e.target.closest(TEXT_INPUT));
for (const t of [window, document]) {
  t.addEventListener('contextmenu', (e) => { if (notText(e)) { e.preventDefault(); e.stopPropagation(); } }, { capture: true });
  t.addEventListener('selectstart', (e) => { if (notText(e)) e.preventDefault(); }, { capture: true });
}
window.oncontextmenu = (e) => !notText(e) || false;
// Stop the long-press gesture itself on the 3D view and the flight controls (Chrome/Android shows its menu
// from the touch, not only via the contextmenu event). Pointer events still arrive, so nothing else changes.
const noTouchDefault = (el) => el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
noTouchDefault(canvas); noTouchDefault(document.getElementById('touch-root'));
// Scroll rails: a big grab handle beside each side panel, so a finger can scroll the panel without landing on
// (and nudging) a control. Drag the thumb, or touch anywhere on the rail to jump there.
function scrollRail(scroller, rail) {
  const thumb = rail.firstElementChild;
  const sync = () => {
    const h = scroller.clientHeight, H = scroller.scrollHeight, track = rail.clientHeight;
    const over = H > h + 2; rail.classList.toggle('idle', !over);
    const th = over ? Math.max(56, track * h / H) : track;
    thumb.style.height = th + 'px';
    thumb.style.transform = `translateY(${over ? (track - th) * scroller.scrollTop / (H - h) : 0}px)`;
  };
  let grab = null;
  const to = (y) => {
    const r = rail.getBoundingClientRect(), th = thumb.offsetHeight, H = scroller.scrollHeight - scroller.clientHeight;
    scroller.scrollTop = clamp((y - r.top - grab) / Math.max(1, r.height - th), 0, 1) * H;
  };
  rail.addEventListener('pointerdown', (e) => {
    e.preventDefault(); rail.setPointerCapture?.(e.pointerId);
    const t = thumb.getBoundingClientRect();
    grab = e.clientY >= t.top && e.clientY <= t.bottom ? e.clientY - t.top : t.height / 2; // off the thumb: centre it under the finger
    rail.classList.add('drag'); to(e.clientY);
  });
  rail.addEventListener('pointermove', (e) => { if (grab !== null) to(e.clientY); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) rail.addEventListener(t, () => { grab = null; rail.classList.remove('drag'); });
  rail.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  scroller.addEventListener('scroll', sync, { passive: true });
  new ResizeObserver(sync).observe(scroller);
  new MutationObserver(sync).observe(scroller, { childList: true, subtree: true });
  sync();
}
scrollRail($('#insp-scroll'), $('.inspector .rail'));
scrollRail($('#part-list'), $('.palette .rail'));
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
  const drawer = thumbnailDrawer(96, CLASSIC ? null : gfxCore); // (New mode: drawn by the render core, an answer a frame or two later, #642 H1)
  const later = (f, ms) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: ms }) : setTimeout(f, 16));
  const step = () => {
    if (state !== 'hangar') { setTimeout(step, 1000); return; } // not during a flight or the wind tunnel
    // not while the sounds are decoding either: with software WebGL (CI) each picture is heavy CPU work, and drawing them
    // alongside the 131 clips' decode made the clips take 27-35 s instead of ~10 (#180). (Deployed builds have them baked.)
    if (audio.samplesLoading) { setTimeout(step, 300); return; }
    const t0 = performance.now();
    do {
      const i = Math.max(0, todo.findIndex((id) => PARTS[id].cat === activeCat)), id = todo.splice(i, 1)[0];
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
  await cabinBakesReady; // (this device's saved cabin lighting, so a vehicle built before isn't baked again)
  hangar.setQuality(qualityTier());
  hangar.load(saved && saved.parts?.length ? saved : presets[0]);
  const ready = hangarReady(); // (lit and compiled while the menus are built)
  await bootStep('hangar', 'Opening the hangar…', 1, 800);
  buildPalette(); renderInspector();
  await ready;
  hangar.activate(true, { rebuild: false });
  requestAnimationFrame(frame);
  if (!CLASSIC) { await bootStep('paint', 'Getting the paint ready…', 1, 1500); await gfxCore.settle(); gfxCore.loading(false); } /* (#642 D1: the hangar's outputs warm-drawn under the splash) */
  bootBar.times[bootBar.step] = Math.round(performance.now() - bootBar.t); LS.set('bootTimes', bootBar.times);
  $('#splash').classList.add('hide');
  preloadTownTextures(); preloadFoliage(); // flight textures (5.8 MB on a first visit): once the hangar's own are in, not competing with them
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
  // New mode's render core died (gfx/mode.js core.onDead: a WebAssembly trap or a failed Filament precondition inside
  // it, #642): the picture would stay frozen. Classic from the next start, one analytics event with what the core was
  // last sent, a one-line message, and the page restarted (into Classic) a few seconds later.
  if (!CLASSIC) gfxCore.onDead = (d) => {
    settings.rendererFellBack = { message: d.message, layer: d.tag || null, at: d.at }; LS.set('settings', settings); /* (mode.js: this tab's session is Classic from now, and the failed launch is counted; the saved choice is not touched, so an Automatic player is not made a Classic one for good) */
    analytics.capture('render_core_dead', { message: d.message, layer: d.tag || null, frame: d.frame, view: state, records: d.records.slice(-12).map((r) => r.op + (r.tag ? '@' + r.tag : '')).join(' ') });
    analytics.flush(true);
    ui.hint('The New renderer stopped working: restarting with Classic', 8000);
    setTimeout(() => location.reload(), 4000);
  };
  if (gfxCore.dead) gfxCore.onDead?.(gfxCore.dead); /* (one that died while the game booted) */
  /* (#642 readiness: the WebGL context lost and given back (a GPU reset, the tablet's driver after a long time in the
     background): New's core cannot draw on the new context (mode.js), so the picture would stay frozen. The game is
     started again, in New: not a fault of the core) */
  if (!CLASSIC) gfxCore.onContextRestored = () => { ui.hint('The graphics were reset: restarting', 6000); setTimeout(() => location.reload(), 1500); };
  /* (Classic too: three uploads every geometry again from its arrays on a restored context, but the city, the roads, the
     moored boats and the rails let theirs go once uploaded (gpuFree.js, realCity.js), and the sky's and HUD's targets came
     back black: the game is started again, as in New) */
  if (CLASSIC) renderer.domElement.addEventListener('webglcontextrestored', () => { ui.hint('The graphics were reset: restarting', 6000); setTimeout(() => location.reload(), 1500); }, false);
  if (gfxCore.contextRestored) gfxCore.onContextRestored?.();
  /* (the launch record, mode.js: a New session that is up and has run 60 s, or ends well, ends the failed launches in a row; two in a row
     on this version made Automatic Classic, told once a version through the game's analytics: nothing is sent from a local or driven page) */
  if (!CLASSIC) { setTimeout(() => gfxCore.alive(), 60000); addEventListener('pagehide', () => gfxCore.alive()); }
  if (CHOICE.auto && CHOICE.renderer === 'classic' && /^New did not start/.test(CHOICE.reason) && LS.get('gfxDisabledSent', null) !== VERSION) {
    LS.set('gfxDisabledSent', VERSION); analytics.capture('render_core_disabled', { launches: failsNow().n, quality_tier: qualityTier(), gpu: gpuStr }); analytics.flush(true); }
  if (settings.rendererFellBack) { window.__sky.gfx.fellBack = settings.rendererFellBack; /* (tools: the core died on the last start) */ settings.rendererFellBack = undefined; LS.set('settings', settings); setTimeout(() => ui.hint('Switched back to the Classic renderer: the New one stopped working last time', 6000), 1500); }
  // the renderer comparison (#642 G1, Settings > Developer): its module loaded only while a run is on (its record in
  // localStorage), to run the next pass, put the settings back after a run that stopped, or show the results
  window.__sky.compare = { begin: (o) => import('./gfxCompare.js').then((x) => x.begin(compareApi(), o)), result: () => import('./gfxCompare.js').then((x) => { try { const st = JSON.parse(localStorage.getItem('skywright.gfxCompare') || 'null'); return st && x.result(st); } catch { return null; } }) };
  try { if (localStorage.getItem('skywright.gfxCompare')) import('./gfxCompare.js').then((x) => x.resume(compareApi())).catch((e) => console.error('renderer comparison', e)); } catch { /* (no storage) */ }
}
const GFX_DIAG_MIN = 8; /* (src/gfxCompare.js DIAG_MINUTES) */
const GFX_COMPARE_MIN = 10; // (src/gfxCompare.js MINUTES: the button's label without loading the module)
const compareApi = () => ({ state: () => state, hint: (t) => ui.hint(t, 4000), paceMode });
// The hangar under the splash, as its first frame will draw it: its textures and props in (up to 3 s: a slow first
// download shows it without them, as before), the lighting baked from them, and every shader compiled on the GPU's
// own threads (compileAsync). Drawn straight away it compiled its shaders one by one twice over, bare and then lit
// once its props arrived (51 + 88 programs: a 0.35 s first frame and a 0.6 s freeze after the splash went).
async function hangarReady() {
  const env = hangar.env, t0 = performance.now();
  while (env.loading && performance.now() - t0 < 3000) await new Promise((r) => setTimeout(r, 30));
  if (env.loading || !env.tier) return;
  // compiled for a target (compileAsync's compile is synchronous; it then waits on the GPU, uploading textures meanwhile)
  const compileFor = (target) => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(target); const done = compileAsync(hangar.scene, hangar.camera); renderer.setRenderTarget(was); return Promise.race([done, new Promise((r) => setTimeout(r, 5000))]); };
  try {
    await compileFor(env.prepareBake()); // the lighting bake draws the hangar into a cube map: its shaders first
    hangar.bakeEnv({ compile: false });
    await compileFor(isHigh(qualityTier()) && perf.level < 2 ? post.composer.readBuffer : null); // then as the frame will draw it: through the post chain (the same shaders) or straight to the screen
  } catch (e) { console.warn('hangarReady', e); }
}
// ?viewer (src/viewer.js): no hangar, menus or update checks; the place's World starts loading as soon as the code is in
async function bootViewer() {
  $('#hangar-ui').style.display = 'none';
  preloadTownTextures(); preloadFoliage();
  await cabinBakesReady;
  exposeSky();
  const v = await import('./viewer.js'), on = v.start(window.__sky); // (start calls startFlight before it first waits: state is 'loading' before the first frame, so no hangar frame is ever drawn)
  on.catch((e) => console.error('viewer:', e));
  requestAnimationFrame(frame);
  $('#splash').remove();
}
function exposeSky() {
  window.__sky = { applyQuality, THREE, PARTS, Aircraft, REALISM, analyze, audio, post, renderer, gfx: { renderer: RENDERER, choice: CHOICE, misses: gfxMisses, core: gfxCore }, get perf() { return perf; }, hangar, get F() { return F; }, startFlight, endFlight, restartFlight, get kept() { return kept; }, get lastStart() { return lastStart; }, get lastPerf() { return lastPerf; }, hperf, diag, pacer,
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
    gpuBench: (p) => gpuBench(p), get fixedDt() { return testDt; }, set fixedDt(v) { testDt = v > 0 ? v : null; }, get tunnel() { return tunnel; }, gvis, openTunnel, closeTunnel, net, presets, settings, flightCfg, controls, rig, analytics, hud, onAction };
}
boot();

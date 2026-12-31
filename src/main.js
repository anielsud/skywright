// The page: its screens, the settings, the sounds' nodes, the talk with other players, the statistics, and the start of it all. It shows what the game says and sends it what the player does, over the link (link.js), and is
// the same in the browser and in the app; what holds the game is gameHere.js in the one and linkApp.js in the other (link.loadGame). Nothing of the game is loaded from here.
import { predownload, restLater } from './predownload.js';
import { link, loadGame } from './link.js';
import { Audio, MIX_DEFAULTS, OLD_MIX_DEFAULTS } from './audio.js';
import { Controls, ACTS } from './controls.js';
import { Yard } from './yard.js';
import { HUD } from './hud.js';
import { VERSION, COMMIT } from './version.js';
import { Net } from './net.js';
import { Analytics } from './analytics.js';
import { designSummary } from './buildStats.js';
import { GVision } from './gvision.js';
import { LoadBar, expected } from './loadBar.js';
import { flightLog, flightLeft, blackBox } from './page/flightLog.js';
import { tunnelPage } from './page/tunnelPage.js';
import { PARTS, PRESETS as presets, LOCATIONS, REALISM } from './page/lists.js';
import { planeKind, kindOf } from './page/words.js';
import { $, ui } from './page/ui.js';
import { hangarPage } from './page/hangarPage.js';
import { flightSetup } from './page/flightSetup.js';
import { updates } from './page/updates.js';
import { featsPage, isOwn, modeName, putAway } from './page/feats.js';
import { settingsPage } from './page/settingsPage.js';
import { flightPage, remembered } from './page/flightPage.js';
import { padMenu } from './page/padMenu.js';
import { touchAndScroll } from './page/scroll.js';
const { gameSide } = await loadGame();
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
const analytics = new Analytics({ version: VERSION, commit: COMMIT, enabled: settings.analytics !== false });
// errors and warnings go into the game's black box, for 🐞 reports (kern/logbook.h)
let opened = false; const note = (kind, text) => { if (opened) link.do('log.note', `${kind}\t${String(text).slice(0, 160)}`); }; // (opened: the link is; nothing before the game is there: a flight's start clears it)
addEventListener('error', (e) => note('js_error', `${e.message} @${String(e.filename || '').split('/').pop()}:${e.lineno}`));
addEventListener('unhandledrejection', (e) => note('js_error', String(e.reason?.message || e.reason)));
for (const k of ['error', 'warn']) { const o = console[k]; console[k] = (...a) => { try { note('console_' + k, a.map((x) => (x instanceof Error ? x.message : typeof x === 'object' ? '[obj]' : String(x))).join(' ')); } catch { /* never break logging */ } o.apply(console, a); }; }
if ((settings.v || 1) < 2) { settings.quality = 'auto'; settings.v = 2; LS.set('settings', settings); } // move everyone onto adaptive quality once
if ((settings.v || 1) < 3) { if (settings.pacing === 'off') settings.pacing = 'auto'; settings.v = 3; LS.set('settings', settings); } // frame pacing Off was only the default (1.362-1.363): move it to Auto once; an explicit Smooth/Steady stays
// 'auto' = medium features on tablets / high on desktops (Ultra is opt-in for now) (set once the renderer
// exists), plus resolution and effects that adapt to the frame rate
let firstTier = isTouch ? 'medium' : 'high'; // (then as this device's last flight on Auto came to: kern/run.h Sortie::better)
const flightCfg = Object.assign({ location: 'islands', moon: 'real', time: 10, weather: 'clear', realism: 'pilot', mode: 'free', start: 'runway', online: true }, LS.get('flight', {}));

const canvas = document.getElementById('c');
try { localStorage.removeItem('skywright.aaOff'); localStorage.removeItem('skywright.views'); indexedDB.deleteDatabase('skywright-cabin'); } catch { /* (1.294's ?aa=0 flag, and what cabins' light and views were kept in until 1.452: gone) */ }
// Auto starts at High on a computer, Medium on a touch device, then follows how the device's flights ran (kern/run.h Govern::next)
firstTier = remembered(LS.get('autoQuality', null), firstTier);
const PACES = ['off', 'smooth', 'steady'], paceMode = () => { const p = PACES.includes(settings.pacing) ? settings.pacing : isTouch ? 'steady' : 'off'; return p === 'smooth' ? 'off' : p; }; // (kern/pacer.h; Auto: Steady 30 on touch devices, Off elsewhere)

// mixer: the old single linear 'volume' setting is dropped (its scale meant something else); start from the new defaults
if (!settings.mix || Object.keys(OLD_MIX_DEFAULTS).every((k) => settings.mix[k] === OLD_MIX_DEFAULTS[k])) settings.mix = { ...MIX_DEFAULTS }; delete settings.volume;
const audio = new Audio(); audio.setMix(settings.mix); audio.callouts = settings.callouts;

// what's over the picture in a flight, and the controls
const hud = new HUD($('#hud')), gvis = new GVision($('#flight-ui')); // (gvis: the haze of heavy g in the cockpit view: gvision.js)
const onAction = (a) => { audio.init(); fly.act([...ACTS, 'report'].indexOf(a)); }; // (a button's press; a key's the game has already: it's told so sound can start)
const controls = new Controls($('#touch-root'), onAction, { wake: () => audio.init(), pressed: () => audio.init(), settings });
controls.invert = settings.invert; controls.setMode(settings.controlMode); controls.view(canvas);
const net = new Net({ hud, audio: { play: (what) => game.sound(what) }, LS, design: () => game.code(yard.design), partsOf: (code) => game.partsOf(code), placeName: (l) => LOCATIONS[l]?.name, getCfg: () => flightCfg });

// ---------- the game's side, and the page's hold on it ----------
const STATES = ['hangar', 'loading', 'flight', 'tunnel'], TIERS = ['low', 'medium', 'high', 'ultra'], state = () => STATES[link.P.run?.state ?? 0];
let flown = null, flownOwn = false, lastPerf = null, dlState = null; // (flown: what flies, for flight_start; lastPerf: flight_perf's numbers, as they were sent; dlState: the launch's download (predownload.js), as a flight start found it: 'current' (nothing to fetch), 'downloaded', 'failed:N'
// (files it couldn't get: fetched as the game wants them), 'none' (no manifest: a local server), 'error', null (still running))
// what every record of a flight says of its vehicle. code: its share code, nameless
const about = (design, stats, code) => { flownOwn = isOwn(design); flown = designSummary(design, stats, buildStats.base, code); return { plane: planeLabel(design), kind: planeKind(stats), design_hash: flown.design_hash, base: flown.base }; };
const tellHow = () => fly.tell(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1, PACES.indexOf(paceMode())), applyQuality = () => { tellHow(); link.frame(); };
const leaveTunnel = () => { link.do('run.tunnel', 0); link.frame(); };
const game = gameSide({ yard: () => yard, link, LS, settings, canvas, isTouch, flightCfg, analytics, audio, hud, net, onAction, firstTier: () => firstTier, view: () => [window.innerWidth, window.innerHeight], tell: tellHow, pace: paceMode, dl: () => dlState, leaveTunnel,
  stepped: () => { controls.draw(); fly.draw(); hud.draw(); gvis.draw(link.P.readouts.look); }, label: (d) => planeLabel(d), about, name: () => yard.design.name, look: () => gvis, perf: () => lastPerf });

// ---------- hangar ----------
const yard = game.stand || new Yard(canvas); // (the page's hold on the hangar's session, over the link: yard.js)
const toHangar = () => { yard.hour(LS.get('flight', {})?.time); link.frame(); }; // (the light it's come back to in: the time of day last flown at)
// Part pictures for the palette: drawn by the deploy (tools/bake/boot.py -> assets/boot/parts.json, for this build
// only, as a new build may have changed how parts look). Any it lacks are drawn here after the hangar is up
// (drawPartThumbs) and kept per build in localStorage. The app draws none: it takes another build's, as it is often a release behind the site.
const THUMB_KEY = `parts1:${COMMIT}`;
let thumbs = COMMIT !== 'dev' && LS.get('partThumbs', null)?.key === THUMB_KEY ? LS.get('partThumbs').pics : {};
const showThumbs = () => document.querySelectorAll('#part-list .part-card').forEach((b) => { const img = b.querySelector('img'), u = thumbs[b.dataset.id]; if (u && img.getAttribute('src') !== u) img.src = u; });
const bakedThumbs = (COMMIT === 'dev' ? Promise.resolve(null) : fetch('assets/boot/parts.json').then((r) => (r.ok ? r.json() : null)).catch(() => null))
  .then((b) => { if (b && (b.key === COMMIT || !game.partDrawer)) { baked = b.pics; thumbs = { ...b.pics, ...thumbs }; showThumbs(); } });
let baked = {};
// the hangar screen (page/hangarPage.js); the functions further down it is given are wrapped, as they don't exist yet
const page = hangarPage({ hangar: yard, LS, settings, isTouch, audio, analytics, thumbs: () => thumbs, picture: game.picture, state,
  flightModal: () => flightModal(), settingsModal: () => settingsModal(), helpModal: () => helpModal(), featsModal: () => feats.open(), openTunnel: () => { toHangar(); audio.init(); link.do('run.tunnel', 1); link.frame(); } });
const { buildPalette, renderInspector, buildStats, planeLabel } = page; if (game.lacks.includes('tunnel')) $('#btn-tunnel').hidden = true;

// ---------- flight ----------
$('#hud').addEventListener('click', (e) => { if (e.target.id === 'h-cam') onAction('camera'); if (e.target.id === 'h-pause') onAction('pause'); if (e.target.id === 'h-bug') onAction('report'); });
window.addEventListener('keydown', (e) => { if (e.key === 'F8' && state() === 'flight') { e.preventDefault(); onAction('report'); } });

const touchOn = () => settings.touch === 'on' || (settings.touch === 'auto' && isTouch);
// the door to the game, and the controls behind it (once what the game needs is there: game.before)
async function openLink() {
  await link.open(); opened = true; game.opened(link.way); audio.attach(link); controls.ready(); link.do('run.first', TIERS.indexOf(firstTier)); applyQuality(); game.started(); if (!game.viewer) { yard.open(LS.get('flight', {})?.time); link.frame(); }
}
// the page's other screens (page/*.js)
const { flightModal } = flightSetup({ hangar: yard, LS, flightCfg, audio, hud, net, online: !game.lacks.includes('online'),
  async startFlight(cfg) { toHangar(); const { design, stats } = yard, code = await yard.code({ ...design, name: '' }); fly.start({ ...flightCfg, ...cfg, about: about(design, stats, code) }, design.name); } });
const upd = updates({ hangar: yard, LS, settings, audio, net, restartWanted: game.restartWanted, returningPlayer, state });
const { autoCheckUpdate, maybeShowWhatsNew } = upd;
const { settingsModal, helpModal } = settingsPage({ hangar: yard, LS, settings, analytics, audio, changed: game.changed, game, controls, applyQuality, renderInspector,
  buildInfo: upd.buildInfo, updateNow: upd.updateNow, whatsNewModal: upd.whatsNewModal, restartForSettings: upd.restartForSettings,
  autoTier: () => (opened ? TIERS[link.P.run.autoTier] : firstTier) });
const fly = flightPage({ link, LS, settings, analytics, audio, hud, controls, net, counts: !!game.counts, read: (code) => yard.read(code), loadBar: new LoadBar($('#loading .load-bar i'), $('#loading p'), $('#loading')), expected, touch: touchOn, placeName: (l) => LOCATIONS[l]?.name, report: () => blackBox(link), upd, settingsModal, helpModal, featsModal: (back) => feats.open(back), canvas, shot: game.shot, reported: game.reported,
  onOver: () => gvis.draw(null),
  // a flight has begun: how it's flown is the game's to say (track), what flies and how it was built the page's
  onBegan({ track }, showTouch) { const d = flown; if (d) analytics.capture('flight_start', { ...track, isolated: !!globalThis.crossOriginIsolated, design: d, build: buildStats.take(), parts: d.parts, part_types: Object.keys(d.part_counts), quality: settings.quality, touch: showTouch, control_mode: settings.controlMode }); } });
// the achievements (page/feats.js). A tap on one: something to do it with, if the hangar has nothing that will, then the flight's setup, as it wants it
const feats = featsPage({ link, LS, hud, audio, capture: (n, p) => analytics.capture(n, p), flight() { const F = fly.flight, W = fly.went; return F && { place: F.place, vehicle: W?.name ?? yard.design.name, kind: F.kind, own: flownOwn, mode: modeName(F.kind, REALISM[(W?.cfg ?? flightCfg).realism]) }; },
  begin({ kinds, take, must, cfg, build, kind }) {
    const fits = build ? kindOf(yard.stats) === kind : kinds.includes(kindOf(yard.stats)) && !(must && yard.stats.engines), brought = !fits || !yard.design.parts.length, kept = brought ? putAway(LS, yard.design) : null; if (brought) yard.load(presets.find((p) => p.name === (build ?? take)));
    yard.then(() => {
      const safe = kept ? ` ${kept} is safe in Vehicles.` : ''; buildPalette(); if (build) { ui.hint(`${brought ? `Here’s the ${build}. ` : ''}Change it any way you like, then take it out!${safe}`, 5000); return; }
      Object.assign(flightCfg, cfg); flightModal(); if (brought) ui.hint(`The ${take} will do it.${safe}`, 5000);
    });
  } });
function perfKept({ renderer: _, location, kind, world, quality_tier, gpu, cliff_detail, ...stats }) { game.perfKept(stats); lastPerf = stats; } // (the next start's record keeps the start's, and the tests read them)
flightLog(link, (name, props) => analytics.capture(name, props), perfKept, () => analytics.on);
analytics.onLeave = () => { game.leaving(); wind.note('closed'); };

// ---------- wind tunnel ----------
const wind = tunnelPage({ link, audio, settings, analytics, canvas, leave: leaveTunnel, shown(on) { $('#hangar-ui').style.display = on ? 'none' : ''; audio.music(!on); },
  design: { name: () => yard.design.name, async about() { const { design, stats } = yard, a = about(design, stats, await yard.code({ ...design, name: '' })); return { plane: a.plane, kind: a.kind, design_hash: a.design_hash }; } } });

// ---------- main loop ----------
// one crossing a frame: what the page heard goes over, the game's whole frame happens (runK.js), and what's drawn here is that frame's
let toldPad = false; // (what works the menus: said once)
const padMenus = padMenu({ controls, state, back: () => window.skywrightBack(), changed: (on) => { fly.hands(); if (on && !toldPad && state() !== 'flight') { toldPad = true; ui.hint(`${controls.padName('jump')} chooses, ${controls.padName('gear')} goes back`, 4000); } }, wake: () => audio.init() });
function frame(now) {
  requestAnimationFrame(frame); padMenus.tick(); controls.poll(); yard.poll?.(); audio.tell(); link.set.online.on = net.role ? 1 : 0; tellHow(); wind.tell(); game.due(now); const P = link.frame(); yard.seen?.(); controls.draw(); controls.feel(padMenus.using && P.run.state === 2 && !P.run.why && !P.run.warm, now); fly.draw(); wind.draw();
  if (P.run.state === 2 && !P.run.why) { hud.draw(); gvis.draw(P.readouts.look); } audio.frame();
}
function onResize() { const w = window.innerWidth, h = window.innerHeight; canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; if (opened) applyQuality(); else game.resize(); }
window.addEventListener('resize', onResize);
touchAndScroll(canvas); // (no long-press menus; the side panels' scroll handles: page/scroll.js)
document.addEventListener('visibilitychange', () => { if (document.hidden) fly.away(); });
// Android app back button (native/android MainActivity calls this): close a dismissable dialog; in flight, open the
// pause menu or resume from it; in the hangar, act like Escape. Never quits the app. Unused in the browser.
window.skywrightBack = () => {
  const m = $('#modal-root .modal');
  if (m && !m.classList.contains('sticky')) { $('#modal-root .modal-bg').dispatchEvent(new Event('pointerdown')); return; }
  if (state() === 'tunnel') { wind.out('back'); return; }
  if (state() === 'flight') { fly.pause(!m); return; }
  if (!m) dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
};

// Android app: the graphics were lost and it is about to start again (tools/native/app/Graphics.java, which also says so). why: 1 the window's, 2 the driver's, 3 a test's; n: how many times lately; stopped: it asks first
window.skywrightReset = (why, n, stopped) => { analytics.capture('graphics_reset', { why, n, stopped, view: state() }); analytics.flush(true); };

// Draw the palette's missing part pictures a few at a time while the hangar is open (the shown category first), then
// keep them for the next visit. On a tablet each picture is a few tens of ms, so they appear over a few seconds.
async function drawPartThumbs() {
  await bakedThumbs; if (!game.partDrawer) return;
  const todo = Object.keys(PARTS).filter((id) => !(id in thumbs) && !PARTS[id].street);
  if (!todo.length) return;
  const drawer = game.partDrawer(96); // (drawn by the render core, an answer a frame or two later, #642 H1)
  const later = (f, ms) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: ms }) : setTimeout(f, 16));
  const step = () => {
    if (state() !== 'hangar') { setTimeout(step, 1000); return; } // not during a flight or the wind tunnel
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
const HALL = 47; // (how many drawing programs the app's hangar takes: the bar's guess)
async function boot() {
  onResize();
  if (game.viewer) return bootViewer();
  const saved = LS.get('current', null);
  const dl = await downloadStep().catch((e) => { console.warn('predownload', e); return null; });
  dlState = !dl ? 'error' : dl.none ? 'none' : dl.failed ? 'failed:' + dl.failed : dl.total ? 'downloaded' : 'current'; // (flight_ready load_dl, #469)
  const counts = !!game.counts; // (the app: the hangar's drawing programs are most of its start, and are counted)
  await bootStep('vehicle', 'Building your vehicle…', counts ? 0.4 : 0.85, 3000);
  await game.before(saved && saved.parts?.length ? saved : presets[0]);
  await openLink(); // (the page's door to the game, kern/border.h: the controls and online play go through it)
  game.readyTier();
  yard.load(saved && saved.parts?.length ? saved : presets[0]); link.frame(); while (!yard.settled) { await new Promise((r) => setTimeout(r, 5)); link.frame(); }
  const ready = game.ready(); // (lit and compiled while the menus are built)
  await bootStep('hangar', 'Opening the hangar…', counts ? 0.45 : 0.92, 800);
  buildPalette(); renderInspector();
  await ready;
  game.show();
  requestAnimationFrame(frame);
  if (!counts) { await bootStep('paint', 'Getting the paint ready…', 0.99, 1500); await game.painted(); }
  else { // (100% means it is ready: how many there will be isn't known, so the line says only how many there are)
    await bootStep('paint', 'Preparing the graphics…', 0.46, 200); let was = 0;
    await game.painted((n) => { if (n === was || !bootBar.el) return; was = n; bootBar.el.style.transition = 'transform 160ms linear'; bootBar.el.style.transform = `scaleX(${0.46 + 0.53 * Math.min(1, n / HALL)})`; bootBar.msg.textContent = `Preparing the graphics… ${n} done`; });
  }
  bootBar.times[bootBar.step] = Math.round(performance.now() - bootBar.t); LS.set('bootTimes', bootBar.times);
  $('#splash').classList.add('hide');
  game.idle();
  setTimeout(() => $('#splash').remove(), 900);
  setTimeout(drawPartThumbs, 1200); // after the splash has faded
  restLater(); // (New York's near ground and traffic, on a thread of their own: packs.js)
  maybeShowWhatsNew();
  analytics.open({ isolated: !!globalThis.crossOriginIsolated, quality: settings.quality, units: settings.units, control_mode: settings.controlMode, saved_planes: LS.get('designs', []).length, gpu: game.gpu() });
  flightLeft((name, props, at) => analytics.capture(name, props, at), analytics.on);
  if (dl && !dl.none && dl.total) analytics.capture('app_download', { files: dl.files, mb: +(dl.bytes / 1e6).toFixed(1), total_mb: +(dl.total / 1e6).toFixed(1), seconds: +(dl.ms / 1000).toFixed(1), failed: dl.failed, mbps: dl.ms ? +((dl.bytes * 8) / 1e3 / dl.ms).toFixed(1) : null, later: dl.later }); // (what the launch downloaded: src/predownload.js)
  document.addEventListener('pointerdown', () => { audio.init(); if (state() === 'hangar') audio.music(true); }, { once: true });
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
  game.booted();
}
// ?viewer (src/viewer.js): no hangar, menus or update checks; the place's World starts loading as soon as the code is in
async function bootViewer() {
  $('#hangar-ui').style.display = 'none'; await game.before(null); await openLink(); await game.viewer();
  requestAnimationFrame(frame);
  $('#splash').remove();
}
boot();

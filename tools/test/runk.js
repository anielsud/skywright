// Node suite: the run of the game (kern/run.h, border/run.h; src/runK.js, making.js, page/flightPage.js) as a person has it, in a real World: flights started, crashed, restarted, paused by key, menu
// and a hidden tab, left while they load, left on foot and got back into, their quality changed, a place that won't load. Nothing fails on the way, the numbers stay numbers, each run does what it was
// to, some with the link three frames late (SKY_LINK_LATE), and some done twice come out the same. (Auto quality's sums: autoquality.js.)
import { trafficModels } from '../../src/trafficModels.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { makeLink } from '../../src/link.js';
import { RunK, TIERS } from '../../src/runK.js';
import { ControlsK } from '../../src/controlsK.js';
import { ACTS, KEYS } from '../../src/controls.js';
import { ReadoutsK } from '../../src/readoutsK.js';
import { LogK } from '../../src/logK.js';
import { Sounds } from '../../src/soundK.js';
import { Pacer } from '../../src/pacer.js';
import { CameraRig } from '../../src/cameras.js';
import { GSight } from '../../src/sightK.js';
import { flightPage } from '../../src/page/flightPage.js';
import { ui } from '../../src/page/ui.js';
import { expected } from '../../src/loadBar.js';
import { World } from '../../src/world.js';
import { CLIFF } from '../../src/cliffData.js';
import { Stage } from '../../src/place.js';
import { HEADLESS } from '../../src/aircraft.js';
import { cloneDesign, analyze } from '../../src/design.js';
import { mulberry32 } from '../../src/noise.js';
import { noWorld, WorldK } from '../../src/worldK.js';
import { FAR_ON } from '../../src/farCity.js';
import { POOL } from '../../src/pool.js';
import { flightLog } from '../../src/page/flightLog.js';
import { El, makePage } from './miniDom.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), W = 1100, HT = 700, DT = [16.7, 16.7, 22, 70, 100, 8.3];
export const nodeSuite = { files: ['kern/run.h', 'kern/border/run.h', 'kern/border/input.h', 'kern/pacer.h', 'src/runK.js', 'src/making.js', 'src/page/flightPage.js', 'src/page/words.js', 'src/link.js', 'src/linkWasm.js', 'src/linkLate.js', 'src/logK.js', 'src/controlsK.js', 'src/roundK.js', 'src/main.js', 'tools/test/runk.js'], headless: true };
// frames: how many; does: frame -> what the person does before it (H: their hands). need: what has to have come of it, or it tested nothing
const hold = (from, to, k) => (i, H) => { if (i === from) H.key(k, true); if (i === to) H.key(k, false); };
const RUNS = [
  { id: 'started, flown into the ground, flown again', car: 'Kestrel', cfg: { start: 'air' }, breaks: true, frames: 840, does: [hold(20, 320, 'ArrowUp'), hold(10, 60, 'Shift'), (i, H) => { if (i === 430) H.click('restart'); }], need: { begun: 2, ended: 1, restarts: 1, said: 3, heavy: 0.9 /* (what a controller's motors are given: a crash) */ } },
  { id: 'paused by key, by menu, by a hidden tab', car: 'Kestrel', cfg: { start: 'air' }, frames: 430, does: [hold(5, 200, 'a'), (i, H) => { if (i === 40) H.tap('p'); if (i === 60) H.tap('Escape'); if (i === 90) H.tap('p'); if (i === 110) H.click('resume'); if (i === 140) H.hide(); if (i === 170) H.click('settings'); if (i === 185) H.closed(); if (i === 220) H.tap('p'); if (i === 235) H.click('restart'); if (i === 400) H.tap('p'); if (i === 410) H.click('hangar'); }], need: { paused: 40, restarts: 1, left: 1 } },
  { id: 'left while it loads, and started again', car: 'Dune Buggy', cfg: { start: 'runway' }, warm: 40, frames: 220, does: [(i, H) => { if (i === 12) H.tap('p'); if (i === 20) H.click('hangar'); if (i === 40) H.start(); }], need: { left: 1, starts: 2 } },
  /* (longer than the three seconds after which anything else is given up on, the paint never) */ { id: 'the paint long in coming', car: 'Kestrel', cfg: { start: 'air' }, warm: 420, frames: 500, does: [], need: { starts: 1 } },
  { id: 'out, about, broken, mended and off again', car: 'Dune Buggy', cfg: { start: 'runway', landStart: 'runway' }, frames: 900, does: [hold(20, 90, 'w'), hold(90, 200, ' '), (i, H) => { /* (at 80 it is well under way: at 60, just as it moves off, a frame sooner or later would let them out) */ if (i === 80) H.tap('x'); if (i === 260) H.tap('x'); if (i === 262) H.tap('g'); if (i === 380) H.tap('x'); if (i === 330) H.hurt(); if (i === 420) H.tap('r'); if (i === 700) H.tap('x'); }, hold(500, 640, 'w'), hold(770, 900, 'w')], need: { foot: 60, said: 3, drove: 5 } },
  { id: 'the switches, the cameras, the report', car: 'Kestrel', cfg: { start: 'air' }, frames: 300, does: [(i, H) => { if (i === 20) H.tap('g'); if (i === 40) H.tap('v'); if (i === 60) H.tap('v'); if (i === 80) H.tap(' '); if (i % 25 === 5 && i > 90 && i < 220) H.tap('c'); if (i === 225) H.tap('h'); if (i === 240) H.tap('h'); if (i === 250) H.tap('`'); }], need: { said: 6 } },
  { id: 'the quality changed, frames too slow, Auto', car: 'Kestrel', cfg: { start: 'air' }, frames: 700, slow: (i) => i > 150 && i < 420, does: [(i, H) => { if (i === 30) H.set({ resolution: '0.75' }); if (i === 60) H.set({ resolution: 'auto' }); if (i === 90) H.set({ quality: 'auto' }); if (i === 600) { H.tap('p'); H.click('hangar'); } }], need: { ratios: 5, left: 1 } },
  { id: 'a place that will not load, then one that does', car: 'Kestrel', cfg: { start: 'air', location: 'nyc' }, fails: true, frames: 140, does: [(i, H) => { if (i === 10) H.start({ location: 'islands' }); }], need: { failed: 1, starts: 2 } },
  { id: 'a file of the ground that is not this game\'s, as its loading screen is up', car: 'Kestrel', cfg: { start: 'air' }, warm: 20, frames: 140, does: [(i, H) => { if (i === 10) H.spoil('assets/real/islands/squares/n/1_2.gz: not made for this game'); if (i === 11) H.spoil(null); if (i === 40) H.start(); }], need: { failed: 1, starts: 2 } },
  { id: 'jumped out of a plane, its parachute, and the plane back', car: 'Kestrel', cfg: { start: 'air' }, frames: 1500, does: [(i, H) => { if (i === 30) H.tap('x'); if (i === 34) H.tap('x'); if (i === 210) H.tap(' '); }, hold(60, 90, 'a'), hold(220, 1000, 'w'), (i, H) => { if (i > 900 && H.bring()) H.tap('x'); }], need: { foot: 200, falls: 1, chutes: 1, brings: 1, brought: 1, drove: 20 } },
  { id: 'jumped out low, over the sea, never touching a thing', car: 'Kestrel', cfg: { start: 'air' }, frames: 900, does: [(i, H) => { if (i === 8) H.up(70); if (i === 12) H.tap('x'); if (i > 700 && H.bring()) H.tap('x'); }], need: { falls: 1, chutes: 1, swims: 1, brought: 1 } },
  { id: 'a parked car taken, driven off, left; your own again; another one, and your own brought', car: 'Kestrel', cfg: { start: 'runway' }, frames: 1180, does: [hold(150, 260, 'w'), hold(262, 330, 's'), (i, H) => { if ([10, 60, 380, 480, 560, 620, 760, 880].includes(i)) H.tap('x'); if (i === 40) H.beside(); if (i === 440) H.mine(); if (i === 600) H.beside(); if (i === 850) H.off(); }], need: { foot: 200, rode: 2, own: 2, brings: 1, brought: 1, drove: 8, lots: 2 } },
  { id: 'the ring race', car: 'Kestrel', cfg: { start: 'air', mode: 'rings' }, frames: 900, does: [hold(2, 40, 'Shift'), (i, H) => { if (i > 300 && i % 40 === 0) H.ring(); if (i === 890) H.click('hangar'); }], need: { ended: 1, said: 12 } },
  { id: 'the landing challenge', car: 'Kestrel', cfg: { start: 'approach', mode: 'landing' }, frames: 1100, does: [(i, H) => { if (i === 30) H.down(); }, hold(5, 500, 'Control'), hold(31, 1000, 'b')], need: { ended: 1, said: 1, heavy: 0.1, light: 0.05 /* (a touch-down, tyres braked) */ } },
];
// each run once; three of them with the link late as well, and two done twice over
const LATE = ['started, flown into the ground, flown again', 'paused by key, by menu, by a hidden tab', 'out, about, broken, mended and off again'], TWICE = ['paused by key, by menu, by a hidden tab', 'the switches, the cameras, the report'];
export const cases = () => RUNS.flatMap((r) => [0, ...(LATE.includes(r.id) ? [3] : [])].map((late) => ({ id: `${r.id}${late ? ', three frames late' : ''}`, run: r.id, late, world: 'islands', ...(r.fails ? { alone: true } : {}) /* (its New York must not be in memory from a suite before it) */, cost: TWICE.includes(r.id) && !late ? 20 : 10 })));

const OURS = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'document', 'window', 'fetch', 'SKY_LINK_LATE', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'reportError'], realNow = performance.now, realRandom = Math.random, soon = globalThis.setImmediate;
const rest = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((f) => soon(f)); };

let real = null; // (what the page has of its own, as this case found it: other suites run in this worker too)
// a World as the runs want it, what the page has of its own put aside: sides(side), side(late) one run of r in it
export async function staged(id, r, presets, sides) {
  const held = new Map(OURS.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])); real = Object.fromEntries(OURS.map((k) => [k, globalThis[k]])); await trafficModels('low'); /* (the street cars' models are the session's: in before either side starts, and before a case has no network) */ const { worldAt, afresh, bare } = await import('./node/world.mjs'), { world } = await worldAt(id);
  const Q = world.squares, was = [HEADLESS.on, world.dispose]; HEADLESS.on = false; world.dispose = () => {}; Q.update = () => {};
  /* (no squares come in round the camera: its ground is the one they are seen on from afar; what's in of them, as the loading screen asks, is told by the count) */ const side = (late = 0) => { let n = 0; world.firstView = () => Math.min(1, ++n / 12); bare(world); afresh(); return play(r, late, world, presets); };
  try { return await sides(side, world); }
  finally { world.testScene?.clear(); /* (left for the hangar, a World goes with its scene; this one stays: the vehicles flown would too) */ delete world.firstView; delete Q.update; Q.broken = null; bare(world); [HEADLESS.on, world.dispose] = was; for (const [k, d] of held) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; performance.now = realNow; Math.random = realRandom; }
}
export async function runCase(c, { presets }) {
  const r = RUNS.find((q) => q.id === c.run), out = [], ok = (is, name, why) => out.push({ name: `${c.id}: ${name}`, ok: !!is, why: is ? '' : why ?? name }), twice = TWICE.includes(r.id) && !c.late;
  const [B, A] = await staged('islands', r, presets, async (side) => [await side(c.late), twice ? await side(c.late) : null]);
  ok(!B.errors.length && !A?.errors.length, 'nothing failed on the way', [...B.errors, ...(A?.errors ?? [])].slice(0, 3).join('; '));
  const odd = B.log.findIndex((q) => [...(q.flight ?? []), ...q.camera.slice(1), ...q.quality].some((v) => typeof v === 'number' && !Number.isFinite(v)));
  ok(odd < 0, 'every number of the flight, the camera and the picture is one', odd < 0 ? '' : `frame ${odd}: ${JSON.stringify([B.log[odd].flight, B.log[odd].camera, B.log[odd].quality])}`);
  if (A) for (const k of Object.keys(A.log[0])) { const i = B.log.findIndex((b, n) => JSON.stringify(b[k]) !== JSON.stringify(A.log[n]?.[k])); ok(i < 0, `${k}: the same the second time`, i < 0 ? '' : `frame ${i}: ${cut(B.log[i][k], A.log[i]?.[k])}`); }
  for (const [k, n] of Object.entries(r.need)) ok(B.seen[k] >= n, `${k}: ${n} or more`, `${k}: ${B.seen[k]}, not ${n}`); return out;
}
const cut = (a, b) => { const s = JSON.stringify(a) ?? 'nothing', t = JSON.stringify(b) ?? 'nothing'; let i = 0; while (i < s.length && s[i] === t[i]) i++; return `${s.slice(Math.max(0, i - 40), i + 130)} | then ${t.slice(Math.max(0, i - 40), i + 130)}`; };

// a game with its page, and what's seen and heard of it frame by frame
export async function play(r, late, world, presets) { // (r.eyes: made(X, L) once the game is there, seen(X, i, what the sounds were told) after each frame)
  const LOC = r.cfg?.location && !r.fails ? r.cfg.location : 'islands'; let told = [];
  let clock = 5000, no = 0, timers = [], frames = [], hidden = false; const page = makePage(readFileSync(`${REPO}index.html`, 'utf8')), store = {}, said = [], sent = [], sounds_ = [], screens = [], states = [], errors = [], seen = { heavy: 0, light: 0, begun: 0, ended: 0, restarts: 0, said: 0, paused: 0, left: 0, starts: 0, foot: 0, ratios: 0, failed: 0, drove: 0, falls: 0, chutes: 0, swims: 0, brings: 0, brought: 0, rode: 0, own: 0, lots: 0 };
  performance.now = () => clock; const dice = () => { Math.random = mulberry32(5); WorldK.of(world).E.rdChance(77); noWorld().E.rdChance(78); }; dice(); world.setWeather('clear'); world.setTime(12);
  const after = (every) => (f, ms = 0) => { timers.push({ no: ++no, at: clock + ms, f, every: every ? ms : 0 }); return no; }, stop = (n) => { timers = timers.filter((t) => t.no !== n); }, L = makeLink();
  Object.assign(globalThis, real, { SKY_LINK_LATE: late }); await L.open(); // (its door opened by the real clock)
  Object.assign(globalThis, { setTimeout: after(false), setInterval: after(true), clearTimeout: stop, clearInterval: stop, requestAnimationFrame: (f) => frames.push(f), innerWidth: W, innerHeight: HT, devicePixelRatio: 2, reportError: (e) => errors.push(String(e?.stack || e).slice(0, 400)),
    document: { ...real.document, get hidden() { return hidden; }, body: page.querySelector('body'), querySelector: (s) => page.querySelector(s), querySelectorAll: (s) => page.querySelectorAll(s), getElementById: (s) => page.querySelector(`#${s}`), createElement: (t) => (t === 'canvas' ? real.document.createElement(t) : new El(t)) } });
  const body = globalThis.document.body; body.appendChild = (e) => { e.parent = body; body.kids.push(e); };
  const LS = { get: (k, d) => (k in store ? JSON.parse(store[k]) : d), set: (k, v) => { store[k] = JSON.stringify(v); } }, settings = { quality: 'low', resolution: 'auto', pacing: 'off', units: 'metric', touch: 'off', controlMode: 'stick', showFps: false }, flightCfg = { location: 'islands', moon: 'real', time: 12, weather: 'clear', realism: 'pilot', mode: 'free', start: 'runway', online: false, ...r.cfg };
  const design = cloneDesign(presets.find((p) => p.name === r.car)), hangar = { design, stats: analyze(design), scene: new Stage(), camera: new THREE.PerspectiveCamera(), load(d) { this.design = d; }, activate() {}, update: () => false, setQuality(q) { said.push(`hangar at ${q}`); }, resize() {} };
  const pic = { ratio: 1, size: [0, 0] }, renderer = { domElement: { width: 0, height: 0 }, setPixelRatio(v) { if (v !== pic.ratio) seen.ratios++; pic.ratio = v; }, getPixelRatio: () => pic.ratio, setSize(w, h) { pic.size = [w, h]; }, getSize: (v) => v.set(...pic.size) };
  const core = { stats: { rendered: 1, draws: 5, triangles: 9, gpuMs: 6 }, drawn: 0, left: 0, loading(on) { if (on) this.left = r.warm ?? 6; }, get warming() { return this.left > 0; }, picturesBusy: () => false, warmInfo: null, warmLine: '', warmQueued: 0, layers: { setShadows: (on) => said.push(`shadows ${on}`) }, frame(cam, g) { this.drawn++; if (this.left) this.left--; this.view = g.view; } };
  const audio = { ctx: {}, buffers: {}, flight: 0, n: 0, init() {}, newFlight(on, n = ++this.n) { return (this.flight = n); }, endFlight() { this.flight = 0; }, silence() { this.hush = (this.hush || 0) + 1; }, music() {}, setSpace() {}, say() {}, tell() { if (L.set.sound) L.set.sound.on = L.set.sound.calls = 1; }, frame() {} };
  const note = (kind) => (t, how) => { if (t === undefined) return; hud.onMessage?.(kind, t); said.push(`${kind} ${t}${kind === 'toast' && how ? ` (${how})` : ''}`); seen.said++; if (/went wrong/.test(t)) seen.failed++; if (/Good as new/.test(t)) seen.brought++; };
  const hud = { visible: true, toast: note('toast'), center: note('center'), station: (t) => t && said.push(`station ${t}`), show(on) { this.visible = on; }, setTouch() {}, draw() {} }, hint = ui.hint; ui.hint = note('hint');
  const controls = { enabled: false, vehicle: 'plane', showTouch() {}, setVehicle(k) { this.vehicle = k; }, setExit(v) { if (v !== this.exit && v === 'bring') seen.brings++; this.exit = v; }, setSky(v) { if (v !== (this.sky || 0) && v) seen[['', 'falls', 'chutes', 'swims'][v]]++; this.sky = v; }, setRepair(v) { this.mend = !!v; }, calibrate() {}, poll() {}, draw() {}, sync() {} };
  const ctl = new ControlsK(L); const cam = new THREE.PerspectiveCamera(60, 1, 0.2, 60000), rig = new CameraRig(cam, ctl.look()), gsight = new GSight(), diag = new Proxy({}, { get: (t, k) => (k === 'ext' ? null : k === 'loaf' ? false : () => ({})) }), hperf = { arm() {}, stop() {}, frame() {} }, pacer = new Pacer(null), sounds = new Sounds();
  const net = { count: 1, active: false, players: new Map(), markers: () => null, attach() {}, detach() {}, leave() {}, update() {}, building() {}, pauseHTML: () => '', rides(code) { seen[code ? 'rode' : 'own']++; if (code) { const F = X.F, K = F.traffic.vehicles.K; if (F.left?.kind === 'plane' && F.kind === 'car' && K.nParked === lot - 1) seen.lots++; } } }, upd = { updatePending: false, settingsRestart: false, reloadFresh() {}, restartWanted: () => false }, analytics = { on: true, capture: (n, p) => /* (but fif_0: the frame a pause or the end is pressed in was counted as flown; now the press is heard before) */ sent.push(`${n} ${JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(p))).filter(([k]) => !/fif_0$/.test(k)).sort(([a], [b]) => (a < b ? -1 : 1))))}`), flush() {} }; let lot = 0, settled = null, G = null, X = null, readouts = null;
  const settingsModal = (back) => { settled = ui.modal('<h2>Settings</h2>', '', back); }, bar = { begin: () => {}, phase() {}, text(s) { this.line = s; }, glide() {}, done() {}, armed: () => Promise.resolve() }, post = { rays: { uv: new THREE.Vector2() }, tick() {}, look(o) { this.l = o; }, shafts() {}, flare() {}, ambientOcclusion() {}, shock(v) { said.push(`shock ${v}`); } };
  const logbook = new LogK({ crossing: () => X.inside, get perf() { return X.perf; }, diag, pacer, settings, renderer: 'new', msaa: false, farCity: () => false, canvas: () => renderer.domElement, cockpit: () => rig.mode === 'cockpit', battery: () => ({}), hidden: () => hidden, now: () => clock }, L);
  hud.onMessage = null; ctl.open(); logbook.open(); sounds.open(L.way, 9); for (const k of ['shot', 'place', 'ui', 'say', 'start', 'stop', 'boom', 'duck']) if (soundsOf(L, k)) L.on(`sound.${k}`, (of, ...a) => { sounds_.push(`${k} ${k === 'place' ? '' : a[0]}`); if (r.eyes) told.push([k, ...a]); }); if (r.eyes) for (const k of ['burst', 'tone', 'sweep', 'building', 'far']) L.on(`sound.${k}`, (...a) => told.push([k, ...a])); flightLog(L, (n, p) => analytics.capture(n, p), () => {});
  const common = { ui, link: L, LS, settings, flightCfg, analytics, logbook, renderer, hangar, presets, diag, pacer, post, audio, sounds, rig, ctl, controls, hud, gsight, net, isTouch: false, hperf, upd, planeLabel: (d) => d.name, planeKind: () => 'plane' }, key = () => `${World.key({ location: LOC, quality: 'low', time: 12, weather: 'clear', moon: 'real' })}|cliff${CLIFF.level}`;
  const place = () => ({ key: key(), world, scene: world.testScene ||= new Stage(), kids: world.testKids ||= new Set(world.testScene.children) }), facts = () => ({ touch: false, dpr: 2, msaa: false, aa: 'off', far_city: FAR_ON.on, rock_relief: 'undefined', cliff_detail: 'undefined', threads: POOL, threads_setting: 'undefined', res_setting: String(settings.resolution), cpu_cores: globalThis.navigator?.hardwareConcurrency || null, gpu: 'other' }); let draw = () => {}, act, start, away;
    X = new RunK({ ...common, name: 'new', core, cam, readouts: () => readouts, facts, built: () => ({}), base: () => null, firstTier: () => 'low', view: () => [W, HT], tunnel() {}, tunnelFrame() {} }); X.open(L.way); r.eyes?.made?.(X, L); L.do('run.first', TIERS.indexOf('high'));
    const P = flightPage({ link: L, LS, settings, analytics, audio, hud, controls, net, loadBar: bar, expected, touch: () => false, placeName: (l) => l, report: () => logbook.report(), upd, settingsModal, helpModal: settingsModal, canvas: renderer.domElement, onBegan: (f, touch) => { const t = f.track; if (t?.plane === design.name && t.location === f.place && t.start === f.start && typeof t.engine === 'boolean' && touch === false) seen.begun++; /* (what flight_start is made of: main.js) */ } }), tell = () => P.tell(W, HT, 2, 0); tell(); L.frame(); readouts = new ReadoutsK(L.way);
    draw = () => P.draw(); act = (n) => P.act([...ACTS, 'report'].indexOf(n)); start = (cfg) => P.start({ ...flightCfg, ...cfg, about: { plane: design.name } }, design.name); away = () => P.away(); X.frameOf = (now) => { audio.tell(); tell(); X.due = now; L.frame(); draw(); audio.frame(); };
  X.frameOf(clock); /* (a frame of the hangar) */ X.make.kept = place(); said.length = core.drawn = 0; seen.ratios = 0; let lastScreen = '', lastState = '';
  const H = {
    key: (k, down) => { if (!down || controls.enabled) L.do('input.key', KEYS.indexOf(k), down ? 1 : 0); }, tap(k) { this.key(k, true); this.key(k, false); }, act,
    click(a) { this.want = a; }, /* (as soon as it's there to press) */ press(a) { const b = page.querySelector(`#modal-root [data-a="${a}"]`); if (!b) return false; if (a === 'hangar') { seen.left++; } if (a === 'restart') seen.restarts++; b.fire('click'); return true; },
    hide() { hidden = true; away(); hidden = false; }, closed() { settled?.close(); settled = null; }, set(o) { Object.assign(settings, o); },
    start(cfg = {}) { seen.starts++; if (!X.make.kept) X.make.kept = place(); start({ ...r.cfg, ...cfg }); return this.loading(); },
    // (the place's files come in their own time: no frame meanwhile, or as many as the link is late)
    async loading() { const by = realNow.call(performance) + 60000; for (let i = 0; realNow.call(performance) < by && (X.state === 'loading' || (late && X.state === 'hangar' && i < 40)); i++) { if (late) L.frame(); await rest(1); } await rest(6); for (let i = 0; i < late * 4; i++) { L.frame(); await rest(1); } /* (what is still on its way comes, however long the files took: a key pressed before the page knows its controls are on is nobody's) */ dice(); world.building.again(); world.wx.set({ windBase: [2, 0, -2.5], gust: [0, 0, 0], gustT: [0, 0, 0] }); dice(); }, // (chance from its start again: what drew on it while loading did so in its own time)
    hurt() { X.F.ac.breakPart(X.F.ac.parts[3].i, 'impact'); X.F.ac.events = X.F.ac.events.filter((e) => e.type === 'debris'); } /* (by hand: its words aren't the game's to say) */, ring() { const F = X.F, m = F?.mission; if (!m || m.done) return; const g = m.rings[m.idx]; F.ac.spawn(F.env, g.p.clone().addScaledVector(g.n, -60), Math.atan2(-g.n.x, -g.n.z), { air: true, alt: g.p.y, speed: 90 }); },
    spoil(why) { world.squares.broken = why && new Error(why); },
    bring() { if (controls.exit !== 'bring' || this.had) return false; return (this.had = true); }, /* (once) */ up(h) { const F = X.F; F.ac.spawn(F.env, new THREE.Vector3(9000, 0, 9000), 0, { air: true, alt: h, speed: 60 }); },
    // on foot: beside the nearest parked car that can be got into (the lot: how many there were at first), your own vehicle, or far from everything
    at(p, x, z, dx, dz) { const F = X.F, w = F.walker; w.place(F.env, x + dx, z + dz, Math.atan2(dx, dz), p + 1.5); w.put(); }, beside() { const F = X.F, L = F.traffic.vehicles.parked, x = F.ac.x; lot ||= L.length; const q = L.filter((c) => c.type === 'sedan').sort((a, b) => Math.hypot(a.p.x - x.x, a.p.z - x.z) - Math.hypot(b.p.x - x.x, b.p.z - x.z))[0]; this.at(q.p.y, q.p.x, q.p.z, -q.c * 1.9, q.s * 1.9); },
    mine() { const { x } = X.F.left.ac; this.at(x.y, x.x, x.z, -3.2, 0); }, off() { const { x } = X.F.ac; this.at(x.y, x.x, x.z, 90, 0); },
    down() { const F = X.F; F.ac.spawn(F.env, new THREE.Vector3(world.runway.x, 0, world.runway.len / 2 - 300), 0, { air: true, alt: 6, speed: 33 }); },
  };
  const net_ = globalThis.fetch; if (r.fails) globalThis.fetch = () => Promise.reject(new Error('offline')); await H.start(); globalThis.fetch = net_; const log = [];
  const home = async () => { for (let i = 0; late && i < 16; i++) { L.frame(); await rest(1); } }; /* (what is still on its way) */
  for (let i = 0; i < r.frames + late * 12; i++) {
    clock += r.slow?.(i) ? 60 : DT[(i * 7 + (i >> 3)) % 6]; for (const t of [...timers].sort((a, b) => a.at - b.at)) if (timers.includes(t) && t.at <= clock) { if (t.every) t.at += t.every; else stop(t.no); t.f(); } for (const f of frames.splice(0)) f(clock);
    for (const f of r.does) await f(i, H); if (H.want && H.press(H.want)) H.want = null; if (X.state === 'loading') await H.loading(); try { X.frameOf(clock); } catch (e) { errors.push(String(e.stack || e).slice(0, 400)); } r.eyes?.seen(X, i, told.splice(0)); await rest(1);
    const F = X.F, screen = page.querySelector('#modal-root').innerHTML, v = (a) => a.toArray().map((x) => +x.toFixed(9)); if (F?.paused) seen.paused++; else if (F) { const { heavy, light } = L.P.input; seen.heavy = Math.max(seen.heavy, heavy); seen.light = Math.max(seen.light, light); } if (F?.onFoot) seen.foot++; else if (F) seen.drove = Math.max(seen.drove, F.ac.v.length()); if (screen !== lastScreen) { screens.push(screen); lastScreen = screen; if (/Fly again|Drive again/.test(screen)) seen.ended++; } const st = `${X.state}${F?.paused ? ' paused' : ''}${F?.onFoot ? ' on foot' : ''}`; if (st !== lastState) states.push(lastState = st);
    const g = X.perf; log.push({ state: [st, !!F?.warm, !!F?.blink, !!F?.shownEnd], flight: F ? [F.t, ...v(F.ac.x), ...v(F.ac.v), F.ac.dead, F.play.on, F.ac.gearDown, F.ac.flaps, F.ac.smokeOn, ...(F.onFoot ? v(F.walker.x ?? F.walker.root.position) : [])] : null, camera: [rig.mode, ...v(cam.position), +cam.fov.toFixed(9), cam.near, cam.far], said: said.slice(), screen, quality: [g.scale, g.level, g.ema, X.tier, pic.ratio, ...pic.size], drawn: [core.drawn, core.view, bar.line], page: [body.at.class || '', controls.enabled, controls.vehicle, controls.exit ?? null, !!controls.mend, hud.visible, page.querySelector('#blink')?.at.class || '', page.querySelector('#flight-ui').style.display || '', page.querySelector('#loading').at.class || ''], sent: sent.slice(), heard: sounds_.splice(0).sort(), kept: { ...store } });
    log.at(-1).said = said.slice(log.at(-1).from = said.done || 0); said.done = said.length; delete log.at(-1).from; log.at(-1).sent = sent.slice(sent.done || 0); sent.done = sent.length;
  }
  await home(); if (X.F) X.bid('end'); await home(); for (const to = clock + 6000; clock < to;) { clock += 250; for (const t of [...timers]) if (!t.every && t.at <= clock) { stop(t.no); t.f(); } await rest(1); } /* (and a while in the hangar: what puts off giving its memory back, worksK.js, gets to it before this clock is gone) */ ui.hint = hint; return { log, said, sent, screens, states, errors, seen };
}
const soundsOf = (L, k) => { try { L.on(`sound.${k}`, () => {}); return true; } catch { return false; } };


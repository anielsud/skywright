// Node suite: the flight's effects as C++ draws them (kern/effects.h), through the page's own layer (src/gfx/layers/fx.js), into a renderer made of maps (node/pagecore.mjs, besideFx.mjs). Every
// number told to the renderer is finite, each effect is seen and goes again, nothing is refused, nothing sent when nothing changed, nothing left behind; put by and taken back; a new renderer.
import * as THREE from 'three';
import { FLOATS, now, drawn, set as setUp, unused, gone } from './node/besideFx.mjs';
import { core } from '../../src/gfx/mode.js';
import { Effects, Streaks } from '../../src/effects.js';
import { BoatPart as BoatFX } from './pieces.js';
import { Aircraft, HEADLESS } from '../../src/aircraft.js';
import { field } from '../../src/flightK.js';
import { SonicFX } from '../../src/sonic.js';
import { heatIn } from './knocks.js';
import { collimatedHud, watched } from '../../src/liveHud.js';
import { REST, dialsIn } from '../../src/liveDisplays.js';
import { pictureImage, picturesReady } from '../../src/pictures.js';
import { SOLO } from '../../src/solo.js';
import { Look } from '../../src/look.js';
import { QUALITY, SCREEN } from '../../src/gfx/quality.js';
import { glowTexture } from '../../src/materials.js';
import { picture } from '../../src/pictures.js';
import { mulberry32 } from '../../src/noise.js';
import { idsFrom } from '../../src/penIds.js';
for (const f of ['fx', 'hud', 'screen', 'softShadow']) await import(`../../src/gfx/layers/${f}.js`);
export const nodeSuite = { files: ['kern/effects.h', 'kern/trails.h', 'kern/sonic.h', 'kern/hud.h', 'kern/screen.h', 'kern/softShadow.h', 'kern/world.h', 'kern/fx.h', 'kern/pen.h', 'kern/game.cpp', 'src/effects.js', 'src/gfx/layers/fx.js', 'src/gfx/layers/hud.js', 'src/gfx/layers/screen.js', 'src/gfx/layers/softShadow.js', 'src/liveHud.js', 'src/look.js', 'src/gfx/quality.js', 'src/flightK.js', 'src/sonic.js', 'tools/test/pieces.js', 'tools/test/node/besideFx.mjs', 'tools/test/fxdraw.js'], headless: true };
export const cases = () => [...['low', 'medium'].map((q) => ({ id: `shadow in a tunnel, ${q}`, what: 'under', q, world: 'nyc', cost: 4 })), { id: 'particles', cost: 3 }, { id: 'wake', what: 'wake', boat: 'Speedboat', cost: 3 }, { id: 'wake, monitors', what: 'wake', boat: 'Fireboat', cost: 3 }, { id: 'streaks', cost: 2 }, { id: 'sonic', cost: 4 }, { id: 'hud', cost: 2 }, ...['low', 'medium', 'high', 'ultra', 'ultra, occlusion too'].map((q) => ({ id: `screen, ${q}`, what: 'screen', q: q.split(',')[0], ao: q.includes('too'), cost: 1 })), ...['low', 'medium', 'high', 'ultra'].map((q) => ({ id: `shadow, ${q}`, what: 'shadow', q, world: 'islands', cost: 6 }))];

const PAGE = { width: 960, height: 540 }; let R;
export async function runCase(c, ctx) {
  R = mulberry32(7); const get = document.getElementById, had = core.renderer; document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id)); core.renderer = 'new';
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), add = (name, bad, why = '') => ok(name, !bad, bad || why); /* bad: what is wrong, or '' */
  try { await CASES[c.what || c.id]({ c, ok, add, ...ctx }); } finally { document.getElementById = get; core.renderer = had; idsFrom(null); } return out;
}

// a World as far as the particles' light goes
const sky = () => { const U = { litColor: { value: new THREE.Color(1, 0.9, 0.8) }, shadeColor: { value: new THREE.Color(0.4, 0.5, 0.6) } }; return { clouds: { uniforms: U }, smoke: { lit: U.litColor.value, shade: U.shadeColor.value }, U }; };
// -> which thing drawn has a number that is not one, or ''
const unsound = (L) => L.find((d) => [d.m, d.box, ...Object.values(d.par), d.set?.rec, d.M.bufs[0] && FLOATS(d.M.bufs[0])].some((A) => A && !A.every(Number.isFinite)))?.mat ?? ''; /* (buffer 0: the corners) */

// the effects on the whole picture, for a flight F: { look: the numbers it reads; frame(); told(): what the renderer was told; hot(): places that shimmer }
async function screens(F, how = {}) {
  Object.assign(QUALITY, { post: true, screen: { ao: true, shafts: true, shock: true, shimmer: true } }); // (a case before may have left a lower quality's)
  const look = new Look(), B = await setUp(['post.screen'], F, how); const sent = () => B.N.C.screen || { flags: 0, mats: [], n: [] };
  return { B, look, told: sent, frame(cam) { return B.L.reduce((n, l) => n + l.frame({ camera: cam, globals: { look } }), 0); }, hot: () => sent().n.slice(29).filter((x, i) => i & 1 && x > 0).length,
    async end() { B.end(); const o = await gone(B.N), t = sent(); return o || (t.flags || t.mats.some((m) => m) ? `the effects still on: ${JSON.stringify(t)}` : ''); } };
}

const SHADED = { low: false, medium: false, high: true, ultra: true }; // (which qualities have shadow maps: world.js)
// a head-up display's numbers written, ten times a second
const written = new WeakMap(); function look(g, S, dt) { const q = g.says; q[0] = S.north || 0; q[1] = S.fpmAz; q[2] = S.fpmEl; q[3] = S.gearDown && S.gearMove === 0 && S.hasRetract ? 1 : 0; let t = (written.get(g) ?? 1e9) + dt; if (t >= 1 / 10) { t = 0; const { E, p } = g.numbers; E.areset(); E.figuresStep(p, dialsIn(E, S), E.aalloc(48)); } written.set(g, t); }

const CASES = {
  // every effect, until each ring has gone round more than once; a slow frame in which one is filled over; the light changing; all of it dying away
  async particles({ ok, add }) {
    const W = sky(), X = new Effects(); X.E.fxSeed(12345); const F = { world: W, effects: X }, cam = new THREE.PerspectiveCamera(), wind = new THREE.Vector3(3, 0, -2), p = new THREE.Vector3(), v = new THREE.Vector3(), t = R;
    const B = await setUp(['fx'], F, {});
    const DO = [() => X.trail(p, new THREE.Color(1, 0.2, 0.1), 1.5), () => X.engineSmoke(p, v), () => X.flame(p, v, 2), () => X.burn(p, 1), () => X.sparks(p, v, 12), () => X.dust(p, v, 'sand', 4), () => X.spray(p, 40), () => X.splash(p, 20), () => X.tireSmoke(p), () => X.feathers(p), () => X.leaves(p), () => X.explosion(p, 1), () => X.puff(p, v, { life: 2 })];
    let bad = '', idle = 0, most = 0, seen = 0, dark = 0; const step = (i) => { B.frame(cam); const L = drawn(B.N), w = unsound(L); if (w) bad ||= `frame ${i}: ${w}`; most = Math.max(most, L.length); if (L.length) seen++; else dark++; idle += B.again(cam); };
    for (let i = 0; i < 5; i++) { X.update(1 / 60, wind); step(i); } /* (nothing yet) */
    for (let i = 5; i < 400; i++) {
      const n = i === 200 ? 400 : i % 9 === 0 ? 6 : 1; if (i < 330) for (let k = 0; k < n; k++) { p.set(t() * 200, t() * 50, t() * 200); v.set(t() * 9, t() * 3, t() * 9); DO[Math.floor(t() * DO.length)](); }
      if (i === 120) W.U.litColor.value.setRGB(0.2, 0.2, 0.4); if (i === 150) W.U.shadeColor.value.setRGB(0.1, 0, 0.1); X.update(i < 330 ? 1 / 30 : 0.4, wind); B.on(i % 23 !== 22); step(i);
    }
    const s = X.smoke.look(), f = X.fire.look(); add('every number drawn is finite', bad, `400 frames, ${s.spawns} of smoke and ${f.spawns} of fire`); ok('both rings went round', s.spawns > 3000 * 2 && f.spawns > 1500 * 2, `${s.spawns} ${f.spawns}`); ok('seen, and gone again', most === 2 && seen > 100 && dark > 10, `${most} at most, ${seen} frames, ${dark} without`); ok('nothing changed, nothing sent', idle === 0, idle);
    // put by, more begun meanwhile, taken back; its layer made again
    X.explosion(p, 1); B.on(true); step(401); for (const l of B.L) l.park(true); X.explosion(p, 1); X.update(1 / 30, wind); for (const l of B.L) l.park(false); step(402); add('put by and taken back: drawn again', bad || (drawn(B.N).length !== 2 ? 'not drawn' : ''));
    B.L[0].end(); X.explosion(p, 1); B.L[0] = await B.N.layer(now('fx'), F, {}); step(403); add('its layer made again: drawn', bad || (drawn(B.N).length !== 2 ? 'not drawn' : ''));
    X.dispose(); B.frame(cam); B.end(); add('nothing refused, nothing left', await gone(B.N)); ok('no mesh without a use', unused(B.N.C) === 0, unused(B.N.C));
  },
  // a boat driven as no boat goes: fast and slow, turning, leaping and slamming, in the water and out of it, its columns wet and dry by chance; stopped a while; its wake left to fade; sunk
  async wake({ c, ok, add, presets }) {
    const W = sky(), X = new Effects(), ac = new Aircraft(structuredClone(presets.find((p) => p.name === c.boat))), f = ac._f, b = ac.boat, set = (o, t, k, v) => { f[field(o, t, k)] = v; }, H = (k, v) => set(ac, 'head', k, v), jets = ac.parts.filter((p) => p.d.cannon);
    X.E.fxSeed(12345); const spawned = () => X.smoke.look().spawns + X.fire.look().spawns;
    const boatFx = new BoatFX(ac, X), F = { world: W, effects: X, boatFx }, cam = new THREE.PerspectiveCamera(), t = R, e = new THREE.Euler(); const B = await setUp(['fx'], F, {});
    let bad = '', idle = 0, seen = 0, slam = 0; ac.x.set(100, 0.2, -50);
    for (let i = 0; i < 700; i++) {
      const still = i > 300 && i < 330, gone = i > 420 && i < 600, dt = still ? 0 : i % 50 === 7 ? 0.2 : 1 / 30, spd = gone ? 0.5 : (Math.sin(i / 40) * 0.5 + 0.4) * 24;
      if (!still) { e.set(Math.sin(i / 9) * 0.1, i / 60, Math.sin(i / 13) * 0.2); ac.q.setFromEuler(e); ac.v.set(-Math.sin(i / 60) * spd, i % 37 > 4 && i % 37 < 9 ? -4 : 0.1, -Math.cos(i / 60) * spd); ac.x.addScaledVector(ac.v, dt); ac.x.y = 0.2 + (i % 90 > 80 ? 3 : 0) + t() * 0.1; ac.wW.set(0, Math.sin(i / 20) * 1.2, 0); H('oSpeed', spd); H('oWet', gone ? 0 : t() < 0.1 ? 0.005 : 0.3);
        for (const k of b.cols) { const dry = t() < (gone ? 1 : 0.1); set(k, 'col', 'wl', dry ? NaN : 0.1 * t()); set(k, 'col', 'wet', dry ? 0 : t()); } for (const m of b.motors) { set(m.e, 'engine', 'bite', t() < 0.2 ? 0.2 : 1); set(m.e, 'engine', 'spoolT', t() < 0.1 ? 0 : t()); } }
      if (still) { H('oSpeed', 0); ac.v.set(0, 0, 0); } if (i === 640) H('dead', 1);
      boatFx.update(dt); if (i % 5 === 0 && !still) for (const p of jets) boatFx.cannon(p); X.update(dt, { x: 0, z: 0 }); const on = i % 31 !== 30; B.on(on); const sent = B.frame(cam); if (i > 302 && i < 330 && on && i % 31) idle += sent; /* (stopped: nothing) */ const L = drawn(B.N), w = unsound(L); if (w) bad ||= `frame ${i}: ${w}`; if (L.some((d) => !d.mat.startsWith('fx_'))) seen++; idle += B.again(cam); if (ac.v.y < -2.5) slam++;
    }
    add('every number drawn is finite', bad, `700 frames, seen in ${seen}`); ok('seen, and faded away', seen > 300 && seen < 680 && spawned() > 500 && slam > 5, `${seen} ${spawned()} ${slam}`); ok('nothing changed, nothing sent', idle === 0, idle); ok(jets.length ? 'its monitors squirt' : 'no monitors on it', !!jets.length === (c.boat === 'Fireboat'), jets.length);
    X.dispose(); B.end(); add('nothing refused, nothing left', await gone(B.N));
  },
  // a rocket's: slow, fast, turning; seen, not seen, in thin air; the camera thrown somewhere else
  async streaks({ ok, add }) {
    const W = sky(), X = new Effects(), streaks = new Streaks(X), F = { world: W, effects: X, streaks }, ac = { v: new THREE.Vector3(), airFx: 1, dead: false }, at = new THREE.Vector3(5, 900, -3), cam = new THREE.PerspectiveCamera(); const B = await setUp(['fx'], F, {}); 
    let bad = '', idle = 0, seen = 0; for (let i = 0; i < 600; i++) {
      const dt = i % 60 === 9 ? 0 : 1 / 40, V = i < 40 ? 20 : 300 * Math.abs(Math.sin(i / 90)); ac.v.set(Math.sin(i / 50) * V, Math.cos(i / 50) * V, V * 0.2); at.addScaledVector(ac.v, dt); if (i === 200) at.x += 5000; ac.airFx = i > 300 && i < 380 ? 0.1 : i > 500 ? undefined : 1; ac.dead = i > 560; const on = i < 420 || i > 470;
      streaks.update(dt, at, ac, on); B.on(i % 29 !== 28); B.frame(cam); const L = drawn(B.N), w = unsound(L); if (w) bad ||= `frame ${i}: ${w}`; if (L.length) seen++; idle += B.again(cam);
    }
    add('every number drawn is finite', bad, `600 frames, seen in ${seen}`); ok('seen, and gone again', seen > 200 && seen < 560, seen); ok('nothing changed, nothing sent', idle === 0, idle); X.dispose(); B.end(); add('nothing refused, nothing left', await gone(B.N));
  },
  // two vehicles, ours and another player's, through Mach 1 again and again, high and low, in rain, white-hot, wrecked, out of sight; what each does to the air drawn as it was, how hot it
  // is, the places hot air shimmers seen from a camera, what it tells the flight; another player leaves, another comes
  async sonic({ ok, add, presets }) {
    const W = Object.assign(sky(), { W: { rain: 0, cover: 0 } }), X = new Effects(), craft = (n) => new Aircraft(structuredClone(presets.find((p) => p.name === n))), A = ['SR-71 Blackbird', 'Viper'].map(craft), said = [], pair = (ac) => { const now = new SonicFX(ac, X); now.onBoom = (p, v) => said.push(`boom ${[p.x, v.z].every(Number.isFinite)}`); now.onMilestone = (n) => said.push(`mach ${n}`); return { ac, now }; };
    X.E.fxSeed(12345); const P = A.map(pair), players = new Map([[2, { remote: { sonic: P[1].now } }]]), F = { world: W, effects: X, sonic: P[0].now, net: { players } }, cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000), t = R, e = new THREE.Euler();
    const H = []; for (const k of [0, 1]) H.push(await screens({ world: { qName: 'high' }, effects: X, get sonic() { return P[k].now; } })); /* (where hot air shimmers: seen in what the whole picture's effects are told) */
    const B = await setUp(['fx'], F, {}); /* (the last renderer made: the numbers are its) */
    let bad = '', hot = '', idle = 0, hazes = 0; const most = {}, kinds = {};
    for (let i = 0; i < 900; i++) {
      const dt = i % 70 === 3 ? 0 : i % 50 === 7 ? 0.2 : 1 / 30; W.W.rain = i > 300 ? 1 : 0; W.W.cover = i > 500 ? 0.8 : 0; if (i === 400) W.U.litColor.value.setRGB(0.3, 0.3, 0.6);
      if (i === 600) { P[1].now.dispose(); players.delete(2); const ac = craft('Viper'); ac.com.z = ac.extent().min.z + 0.7; /* (one with hardly a nose) */ P[1] = pair(ac); players.set(3, { remote: { sonic: P[1].now } }); }
      for (const [k, { ac, now }] of P.entries()) {
        const M = i > 780 ? 0.5 : k && i > 194 && i < 240 ? (i < 201 ? 0.9 : 1.1) /* (it comes back into sight supersonic) */ : !k && i > 234 && i < 270 ? (i & 8 ? 0.97 : 1.02) /* (about Mach 1: one boom) */ : k ? 0.7 + 0.5 * Math.abs(Math.sin(i / 25)) : i > 500 ? Math.min(10, (i - 500) / 25) : 0.8 + 0.4 * Math.abs(Math.sin(i / 35)); ac.mach = M; ac.airFx = i > 450 && i < 470 ? 0.02 : 1; ac.skinC = i > 700 ? 1200 : 15 + M * 90; ac.dead = i > 840 && !k; ac.root.visible = !(k && i > 200 && i < 230);
        e.set(Math.sin(i / 30) * 1.4, i / 40, i / 25); ac.q.setFromEuler(e); ac.v.set(0, 0, -1).applyQuaternion(ac.q).multiplyScalar(i % 100 === 0 ? 0.3 : M * 300); ac.x.addScaledVector(ac.v, dt); ac.x.y = i < 250 ? 100 : 9000; for (const p of ac.parts) if (p.engine) { p.engine.spoolT = t(); p.engine.abOn = t() < 0.5; if (k && i === 300 && t() < 0.5) p.alive = false; }
        now.update(dt, { world: W }); if (i === 330) now.boom();
        const own = heatIn(ac); for (const q of ['fwd', 'axis', 'nose']) if (!own[q].value.toArray().every(Number.isFinite)) hot ||= `frame ${i}, ${k}: ${q}`; for (const q of ['len', 'c', 'amb']) if (!Number.isFinite(own[q].value)) hot ||= `frame ${i}, ${k}: ${q} ${own[q].value}`;
        cam.position.set(t() * 60 - 30, t() * 20 - 10, 40 - t() * 60).applyQuaternion(ac.q).add(ac.x); cam.lookAt(ac.x); cam.updateMatrixWorld(); H[k].frame(cam); if (!H[k].told().n.every(Number.isFinite)) hot ||= `frame ${i}, ${k}: what the picture's effects are told`; hazes += H[k].hot();
      }
      X.update(dt, { x: 0, z: 0 }); B.on(i % 31 !== 30); B.frame(cam); const L = drawn(B.N).filter((d) => !d.mat.startsWith('fx_')), w = unsound(L); if (w) bad ||= `frame ${i}: ${w}`; for (const m of new Set(L.map((d) => d.mat))) { kinds[m] = (kinds[m] || 0) + 1; most[m] = Math.max(most[m] || 0, L.filter((d) => d.mat === m).length); } idle += B.again(cam);
    }
    add('every number drawn is finite', bad, `900 frames: ${JSON.stringify(kinds)}, at once ${JSON.stringify(most)}`); ok('all of it seen', kinds.sonic_shell_low > 100 && kinds.sonic_plasma_low > 50 && kinds.sonic_ring_low > 100 && most.sonic_ring_low >= 4 && most.sonic_shell_low === 2, JSON.stringify([kinds, most]));
    add('how hot it is and where the air shimmers are numbers', hot); ok('seen shimmering', hazes > 300, hazes); ok('what it tells the flight', said.length > 12 && said.some((s) => s.startsWith('mach')) && said.includes('boom true') && !said.includes('boom false'), `${said.length}: ${said.slice(0, 4)}`);
    ok('nothing changed, nothing sent', idle === 0, idle);
    { const { now } = P[0]; for (let k = 0; k < 3; k++) { now.boom(); now.update(0.05, { world: W }); } B.on(true); B.frame(cam); const L = drawn(B.N).filter((d) => d.mat === 'sonic_ring_low'), q = now.look(); ok('boom upon boom: the last four rings (two of them yet to come)', q.rings === 4 && L.length === 2 && Math.abs(q.left - 1.69) < 1e-9, JSON.stringify([q, L.length])); }
    for (const h of H) add('its shimmer refused nothing, left nothing', await h.end()); X.dispose(); B.end(); add('nothing refused, nothing left', await gone(B.N)); for (const { now } of P) now.dispose();
  },
  // a jet's head-up display, and a second glass on it: rolling, looping, climbing straight up, its wheels up and down; seen from the cockpit (told what the aircraft does), from outside, its
  // part hidden; the aircraft built again. What changed of its numbers (screenk.js: what they are) is sent, and the renderer has them as they are
  async hud({ ok, add }) {
    const t = R, X = new Effects(), clock = performance.now, make = document.createElement; let ms = 1000; await picturesReady({ parts: [{ id: 'ck_fighter' }] }); for (const n of ['jet-ladder', 'jet-tape']) { const im = pictureImage(n); im.width = 64; im.height = 32; im.px = Uint8ClampedArray.from({ length: im.width * im.height * 4 }, () => t() * 256); }
    performance.now = () => ms; document.createElement = (k) => { const c = make.call(document, k); if (k === 'canvas') { const get = c.getContext; let g = null; c.getContext = (w) => (g ||= get.call(c, w)); } return c; }; /* (one drawing a canvas) */
    try {
      const root = new THREE.Group(), side = (fn, o) => { const lp = { fns: [], hook(f) { this.fns.push(f); } }, m = new THREE.Matrix4().makeRotationX(-0.35).setPosition(o * 0.6, 0.345, -0.62), g = new THREE.PlaneGeometry(0.182, 0.152).applyMatrix4(m), q = fn(lp, root, g, o ? {} : { occluders: [[0, 0.2535, -0.635, 0.068, 0.021, 0.056], [0.12, 0.252, -0.665, 0.027, 0.017, 0.015]] }); if (fn === collimatedHud) lp.fns.push((S, dt) => { look(q, S, dt); watched(q); }); q.matrixAutoUpdate = false; q.matrix.makeTranslation(0, 1.2, -3); return { lp, q }; };
      let glass = [side(collimatedHud, 0), side(collimatedHud, 1)]; const solos = () => [{ what: SOLO.DISC }, ...glass.map(({ q }) => ({ what: SOLO.HUD, mesh: q }))], ac = { root, built: { solos: solos() } }, F = { ac, effects: X }, cam = new THREE.PerspectiveCamera(), e = new THREE.Euler(), S = { ...REST, hasRetract: 1 };
      const B = await setUp(['F.hud'], F, {}), had = { values: () => [...B.N.C.tex.values()].filter((T) => T.w === 512 && T.h === 512).map((T) => ({ d: new Uint8Array(T.data), n: T.writes, part: T.writes - 1 })) };
      const sent_ = () => [...had.values()].reduce((s, h) => s + h.n, 0), as = (q) => new Uint8Array(q.numbers.E.memory.buffer, q.numbers.E.figuresPicture(q.numbers.p) >>> 0, 512 * 512); let bad = '', sent = '', idle = 0, over = 0, seen = 0, sends = 0, part = 0;
      for (let i = 0; i < 700; i++) {
        ms += 33; const inside = i % 120 < 70, gone = i % 90 > 80; if (i === 496) { for (const { q } of glass) root.remove(q); glass = [side(collimatedHud, 0)]; ac.built.solos = solos(); }
        e.set(i < 200 ? i / 20 : i < 300 ? Math.PI / 2 + (t() - 0.5) * 0.08 : Math.sin(i / 30), i / 25, Math.sin(i / 17) * 3); root.position.set(t() * 9000, 800, -t() * 9000); root.rotation.copy(e); root.scale.setScalar(i > 400 ? 1.3 : 1); root.updateMatrixWorld(true); cam.position.set(t() * 0.1, 1.6 + t() * 0.1, -3 + t() * 0.1).applyMatrix4(root.matrixWorld); cam.updateMatrixWorld(true); for (const { q } of glass) q.visible = !gone;
        Object.assign(S, { north: i > 350 ? 29 : 0, fpmAz: (t() - 0.5) * 20, fpmEl: (t() - 0.5) * 24, gearDown: i % 60 < 30 ? 1 : 0, gearMove: i % 60 > 25 && i % 60 < 30 ? 1 : 0, kt: t() * 600, alt: t() * 30000, g: t() * 9, gMax: 5 + (i >> 6) * 0.5, mach: 0.4 + (i >> 5) * 0.1, vs: (t() - 0.5) * 9000, stall: t() < 0.2 ? 1 : 0, ab: t() < 0.5 ? 1 : 0 });
        if (inside) for (const { lp } of glass) for (const f of lp.fns) f(S, 0.033); const on = i % 31 !== 30; B.on(on); const n0 = sent_(), due = glass.some(({ q: { _numbers: N } }) => N && [2, 6, 10].some((k) => new Int32Array(N.E.memory.buffer, N.E.figuresNews(N.p) >>> 0, 12)[k])); /* (some of the numbers written again, the renderer not told yet) */ B.frame(cam);
        const b = drawn(B.N), w = unsound(b); if (w) bad ||= `frame ${i}: ${w}`; if (b.length) seen++; if (b.some((d) => d.order === 63)) over++;
        if (on && !gone) { const n = sent_() - n0; if (n && i && i !== 496) sends += n; if (!due && n && i && i !== 496) sent ||= `frame ${i}: sent, though nothing changed`; const H = [...had.values()]; glass.forEach(({ q }, k) => { if (i % 7 === 0 || i > 690) { const A = as(q); if (!H[k] || H[k].d.some((v, j) => v !== A[j])) sent ||= `frame ${i}: glass ${k}: the renderer's isn't what's written`; } }); part = H.reduce((s, h) => s + h.part, 0); }
        idle += B.again(cam);
      }
      add('every number drawn is finite', bad, `700 frames, seen in ${seen}, ${over} from the cockpit`); add('what changed of its numbers sent, and no more', sent, `${sends} parts`); ok('seen from the cockpit and from outside', over > 300 && seen - over > 100 && sends > 300 && part > 60, `${over} ${seen} ${sends} ${part}`); ok('nothing changed, nothing sent', idle === 0, idle);
      ac.built.solos = []; B.on(true); B.frame(cam); ok('no glass left, nothing left of it', drawn(B.N).length === 0 && B.N.C.mesh.size === 0, B.N.C.mesh.size); X.dispose(); B.end(); add('nothing refused, nothing left', await gone(B.N));
    } finally { performance.now = clock; document.createElement = make; }
  },
  // the effects on the whole picture at a quality: the sun in sight and not, crashes dying away, a jet's hot air, each switched off and on, the machine too slow for the haze and the shafts
  async screen({ c, ok, add, presets }) {
    const t = R, X = new Effects(), W = Object.assign(sky(), { W: { rain: 0, cover: 0 } }), ac = new Aircraft(structuredClone(presets.find((p) => p.name === 'Viper'))), now = new SonicFX(ac, X), F = { world: { qName: c.q }, effects: X, sonic: now }, cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000), occ = SCREEN.ultra.ao; if (c.ao) SCREEN.ultra.ao = true;
    try {
      const S = await screens(F), { look, B } = S, both2 = (f) => f(look), seen = {}; let bad = '', idle = 0, jolt = 0; add('made only where the tier has any', !!S.B.L[0].ctx.C === ['high', 'ultra'].includes(c.q) ? '' : 'or not made');
      for (let i = 0; i < 500; i++) {
        const fast = i % 120 < 100, uv = new THREE.Vector2(t() * 1.4 - 0.2, t()), k = i % 50 < 25 ? (t() < 0.2 ? 0.005 : t()) : 0, tint = new THREE.Color(t(), t(), t()), hit = i % 90 === 20 ? 1.2 : i === 352 ? 0.5 : 0;
        ac.mach = 0.6; ac.skinC = i % 100 > 60 ? 300 : 20; for (const p of ac.parts) if (p.engine) { p.engine.spoolT = i % 200 < 100 ? 1 : 0; p.engine.abOn = i % 40 < 20; } ac.v.set(0, 0, -200); now.update(1 / 30, { world: W });
        cam.position.set(t() * 10 - 5, 3, 25 + t() * 20).add(ac.x); cam.lookAt(ac.x); cam.updateMatrixWorld(); jolt = Math.min(1.5, jolt + hit) * 0.9; both2((q) => { q.look({ shock: jolt, time: i / 30 % 100 }); /* (kern/picture.h counts both in the game) */ q.shafts(uv, fast ? k : 0, tint); q.ambientOcclusion({ on: fast && i % 60 < 50, radiusK: 0.04, rMin: 0.25, rMax: 8, maxDist: i > 250 ? undefined : 1200, strength: i % 80 < 70 ? 1.5 : 0 }); }); look.haze = fast;
        for (const [n, e] of ['ao', 'shafts', 'shock', 'shimmer'].entries()) QUALITY.screen[e] = !(i > 300 && i < 460 && (i >> 4) % 5 === n); QUALITY.post = !(i > 470 && i < 480); B.on(i % 31 !== 30); S.frame(cam); if (!S.told().n.every(Number.isFinite)) bad ||= `frame ${i}`; const f = S.told().flags; seen[f] = (seen[f] || 0) + 1; idle += S.frame(cam);
      }
      const all = Object.keys(seen).reduce((a, f) => a | f, 0), want = { low: 0, medium: 0, high: 12, ultra: c.ao ? 15 : 14 }[c.q]; add('every number told is finite', bad, `500 frames: ${JSON.stringify(seen)}`); ok('each effect of the tier wanted, and none of the others', all === want && (want ? seen[0] > 20 : seen[0] === 500), `${all}, not ${want}: ${JSON.stringify(seen)}`); ok('nothing changed, nothing sent', idle === 0, idle);
      add('nothing refused, nothing left', await S.end()); now.dispose(); X.dispose();
    } finally { SCREEN.ultra.ao = occ; Object.assign(QUALITY, { post: true, screen: { ao: true, shafts: true, shock: true, shimmer: true } }); }
  },
  // a plane's painted shadow over the islands: over grass, a cliff, the sea, the launch pad's edge, a runway; high up and gone, banked, by day, under cloud, at night; parts come off, near the
  // ground and too high for a shadow; out of sight; another vehicle; none at all where there are shadow maps
  async shadow({ c, ok, add, presets }) {
    const { worldAt, settle } = await import('./node/world.mjs'), { world: W } = await worldAt('islands'), { STOCK_FIT } = await import('../../src/launchpad.js'), t = R, craft = (n) => { const h = HEADLESS.on; HEADLESS.on = false; const ac = new Aircraft(structuredClone(presets.find((p) => p.name === n))); HEADLESS.on = h; new THREE.Group().add(ac.root); return ac; }, shade = SHADED[c.q], sun = { color: new THREE.Color(), intensity: 1 }, L = new THREE.Vector3();
    const w = new Proxy(W, { get: (o, k) => (k === 'q' ? { shadows: shade } : k === 'qName' ? c.q : k === 'sun' ? sun : k === 'lightDir' ? L : k === 'groundAt' ? (x, z, y) => o.groundAt(x, z, y) : o[k]), set: (o, k, v) => { o[k] = v; return true; } }), F = { world: w, ac: craft('Kestrel') }, P = W.pad.setStand(presets.find((p) => p.name === 'Rocket'), STOCK_FIT).info, B = await setUp(['F.ac.softShadow'], F), e = new THREE.Euler(); let bad = '', idle = 0, seen = 0, dim = 0, edge = 0, sent = 0;
    ok('made only where there is no shadow map', !!B.L[0].ctx.C === !shade); settle(W, 2000, -2776); const AT = [[300, 60], [W.pad.x + P.rOut, W.pad.z, 3], [W.pad.x, W.pad.z + P.rOut, 6], [-900, 1500], [2000, -2776, 8] /* (a cliff) */, [0, 400]];
    for (let i = 0; i < 420; i++) {
      if (i === 220) { const b = craft('Dune Buggy'), left = (v) => v.parts.filter((p) => p.alive), n = Math.min(left(b).length, left(F.ac).length); for (const v of [b, F.ac]) for (const p of left(v).slice(n)) p.alive = false; B.frame(null); F.ac = b; } /* (another, as many parts left on it) */ const ac = F.ac, [x, z, near1 = 30] = AT[(i >> 3) % AT.length], up = i % 40 < 28 ? 1 + t() * t() * 25 : 60 + t() * 300; ac.x.set(x + (t() - 0.5) * near1, 0, z + (t() - 0.5) * near1); ac.x.y = W.groundAt(ac.x.x, ac.x.z).h + up; if (near1 < 8 && i & 1) ac.x.y = W.pad.top + 0.3; /* (under the edge of the stand it would lie on from above) */ e.set((t() - 0.5) * 1.5, t() * 6, (t() - 0.5) * 2); ac.q.setFromEuler(e); ac.root.position.copy(ac.x); ac.root.quaternion.copy(ac.q); ac.root.visible = i % 37 !== 5;
      if (i === 60 || i === 150 || i === 151) { const p = ac.parts.filter((q) => q.alive).at(-1); p.alive = false; } const day = (i >> 5) % 3; L.set(t() - 0.5, day ? t() : t() * 0.1, t() - 0.5).normalize(); sun.color.setRGB(1, 0.9, 0.7); sun.intensity = day === 1 ? 3 : day ? 0.3 : 0.05;
      B.on(i % 31 !== 30); const n = B.frame(null), b = drawn(B.N), q = unsound(b); if (q) bad ||= `frame ${i}: ${q}`; if (b.length) { seen++; if (b[0].par.k[0] < 0.2) dim++; const K = FLOATS(b[0].M.bufs[1]); let off = 0; for (let k = 0; k < 243; k += 3) if (!K[k]) off++; if (off) edge++; } sent += n; idle += B.again(null);
    }
    add('every number drawn is finite', bad, `420 frames, seen in ${seen}`); if (shade) ok('nothing drawn, nothing sent', !seen && !sent, `${seen} ${sent}`); else ok('seen, not seen, faint, past an edge', seen > 250 && seen < 400 && dim > 20 && edge > 10, `${seen} ${dim} ${edge}`); ok('nothing changed, nothing sent', idle === 0, idle);
    B.end(); add('nothing refused, nothing left', await gone(B.N));
  },
  // in a tunnel (the Holland Tunnel's, a low sun): no sun gets there: the shadow lies right under the plane and on its road, flat, and doesn't climb the wall where the street over it begins (#1026)
  async under({ c, ok, presets }) {
    const { worldAt, settle } = await import('./node/world.mjs'), { world: W } = await worldAt('nyc'), h = HEADLESS.on; HEADLESS.on = false; const ac = new Aircraft(structuredClone(presets.find((p) => p.name === 'Kestrel'))); HEADLESS.on = h; new THREE.Group().add(ac.root);
    const L = new THREE.Vector3(0.7, 0.5, 0.5).normalize(), sun = { color: new THREE.Color(1, 1, 1), intensity: 3 }, w = new Proxy(W, { get: (o, k) => (k === 'q' ? { shadows: SHADED[c.q] } : k === 'qName' ? c.q : k === 'sun' ? sun : k === 'lightDir' ? L : o[k]), set: (o, k, v) => { o[k] = v; return true; } }), B = await setUp(['F.ac.softShadow'], { world: w, ac });
    const X = -7629.57, Z = 11204.11; settle(W, X, Z); const y = W.groundAt(X, Z, -20).h; ac.x.set(X, y + 2, Z); ac.root.position.copy(ac.x); B.on(true); for (let i = 0; i < 3; i++) B.frame(null); const E = W.squares.E, b = drawn(B.N), P = b.length ? [...FLOATS(b[0].M.bufs[0])] : [], off = (e, m) => Math.max(...P.filter((_, k) => k % 3 === e).map((v) => Math.abs(v - m)));
    ok('in the tunnel', !!E.squareTunnel(X, Z, y + 2)); ok('flat on its road', P.length > 0 && off(1, y) < 1, P.length ? off(1, y).toFixed(2) : 'none drawn'); ok('right under it, whichever way the sun is', P.length > 0 && Math.abs(P[120] - X) < 1.5 && Math.abs(P[122] - Z) < 1.5, [P[120] - X, P[122] - Z].map((v) => v.toFixed(2)).join(' ')); B.end();
  },
};

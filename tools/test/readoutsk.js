// Node suite: the readouts (kern/readouts.h, src/readoutsK.js, src/hud.js, src/gvision.js, src/sightK.js) beside the page that worked everything out itself (ref/readouts/hud.js,
// ref/living/gvision.js): a plane, a helicopter, a car, a boat, a rocket and a pilot on foot flown through a script that takes them up to space and past every warning, in both
// units, each frame's every field's text and style and every call on every canvas compared. Straight; three frames late, when it must be the same three frames on; and late at random,
// with repeats and gaps, when the sheet and the last numbers must still arrive whole. Both see the same vehicle, map, mission, others and camera.
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { RingRace, LandingChallenge } from '../../src/missions.js';
import { Stage } from '../../src/place.js';
import { HUD } from '../../src/hud.js';
import { GVision } from '../../src/gvision.js';
import { GSight } from '../../src/sightK.js';
import { OldReadouts as ReadoutsK } from './ref/stepParts.js';
import { makeLink } from '../../src/link.js';
import { linkWasm } from '../../src/linkWasm.js';
import { late } from '../../src/linkLate.js';
import * as was from './ref/readouts/hud.js';
import * as visionRef from './ref/living/gvision.js';

export const nodeSuite = { files: ['kern/readouts.h', 'kern/border.h', 'kern/border/readouts.h', 'kern/cockpit.h', 'kern/game.cpp', 'src/readoutsK.js', 'src/hud.js', 'src/gvision.js', 'src/sightK.js', 'src/maptiles.js', 'src/link.js', 'src/linkWasm.js', 'src/linkLate.js', 'tools/test/ref/readouts/hud.js', 'tools/test/ref/living/gvision.js', 'tools/test/readoutsk.js'], headless: true };
const KINDS = [['plane', 'Viper', 'rings'], ['jumbo', 'Jumbo', 'landing'], ['helicopter', 'Dragonfly', null], ['car', 'Dune Buggy', null], ['boat', 'Fireboat', null], ['rocket', 'Rocket', 'rings'], ['on foot', 'Kestrel', null]];
export const cases = () => KINDS.flatMap(([kind, name, mode]) => [{ id: kind, name, mode, late: 0 }, { id: `${kind}, three frames late`, name, mode, late: 3 }].concat(kind === 'plane' || kind === 'rocket' ? [{ id: `${kind}, late at random`, name, mode, late: 3, random: true }] : [])).map((c) => ({ world: 'islands', key: 'readouts', cost: 3, ...c }));

// ---- a page: elements that keep what is written on them, canvases that keep every call and the pictures put on them
function element(tag, log) {
  const made = new Map(), el = { tag, textContent: '', style: {}, dataset: {}, children: [], classes: new Set(), calls: [], width: 300, height: 150, clientWidth: 800, clientHeight: 600, px: null, set innerHTML(v) {}, addEventListener() {}, removeEventListener() {}, remove() {}, prepend(...a) { el.children.unshift(...a); }, append(...a) { el.children.push(...a); }, insertBefore() {} };
  el.classList = { toggle: (c, on) => (on ? el.classes.add(c) : el.classes.delete(c)), add: (c) => el.classes.add(c), remove: (c) => el.classes.delete(c), contains: (c) => el.classes.has(c) };
  el.querySelector = (s) => { if (!made.has(s)) made.set(s, element(s, log)); return made.get(s); };
  el.querySelectorAll = () => [el.querySelector('kbd 1'), el.querySelector('kbd 2')]; el.all = () => [el, ...[...made.values(), ...el.children].flatMap((c) => c.all())]; el.named = () => made;
  const g = new Proxy({}, {
    get: (t, k) => (k === 'putImageData' ? (img, X, Y, x = 0, y = 0, w = img.width, h = img.height) => { if (el.px?.length !== el.width * el.height * 4) el.px = new Uint8ClampedArray(el.width * el.height * 4); for (let j = y; j < y + h; j++) el.px.set(img.data.subarray((j * img.width + x) * 4, (j * img.width + x + w) * 4), ((Y + j) * el.width + X + x) * 4); }
      : (...a) => el.calls.push([k, ...a.map((v) => (v && typeof v === 'object' ? (Array.isArray(v) ? v.slice() : 'sheet') : v))])),
    set: (t, k, v) => { el.calls.push(['=' + k, v]); return true; },
  });
  el.getContext = () => g; return el;
}
// (the old page's ladder canvas is left out: the ladder is drawn in the picture now, and held to it by ladderk.js)
const LADDER = ' #h-ladder';
// what two writings of the same differ by: the words between the numbers exactly, the numbers as near as a crossing's seven figures leave them
const NUM = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g;
function apart(a, b) {
  if (a === b) return false; if (typeof a === 'number' && typeof b === 'number') return !(Math.abs(a - b) <= 2e-3 + 1e-6 * Math.abs(a));
  if (Array.isArray(a) || Array.isArray(b)) return !Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.some((v, i) => apart(v, b[i]));
  const s = String(a), t = String(b); if (s.replace(NUM, '#') !== t.replace(NUM, '#')) return true; const x = s.match(NUM) || [], y = t.match(NUM) || []; return x.some((v, i) => v !== y[i] && !(Math.abs(v - y[i]) <= 2e-3 + 1e-6 * Math.abs(v)));
}
// everything on a page now, and the calls since it was last looked at
function look(roots, drop = null, not = null) {
  const out = {}; const walk = (el, at) => { if (not && at.endsWith(not)) return; const gone = el.tag === 'div' && el.style.display === 'none'; out[at] = [gone ? '' : String(el.textContent), [...el.classes].sort().join(' '), ...Object.keys(el.style).sort().filter((k) => !(k === 'transform' && el.style.display === 'none')).map((k) => `${k}: ${el.style[k]}`)]; /* (where a hidden thing last stood: no matter) */ if (el.calls.length) { out[`${at} calls`] = el.calls.splice(0).filter((c) => c[0] !== drop); } if (el.tag === 'div' && el.style.display === 'none') return; /* (nor what is in a hidden tag) */ for (const [n, c] of el.named()) walk(c, `${at} ${n}`); el.children.forEach((c, i) => c.named && walk(c, `${at} ${i}`)); };
  roots.forEach((r, i) => walk(r, String(i))); return out;
}

export async function runCase(c, ctx) {
  const { worldAt } = await import('./node/world.mjs'), W = await worldAt('islands'), world = W.world, out = [], ok = (name, bad, note = '') => out.push({ name: `${c.id}: ${name}`, ok: !bad, why: String(bad || note) });
  const real = [performance.now, document.createElement, document.getElementById]; let clock = 5000;
  try {
    performance.now = () => clock; document.createElement = (t) => element(t);
    await fly(c, ctx, W, world, ok, (dt) => { clock += dt * 1000; });
  } finally { [performance.now, document.createElement, document.getElementById] = real; world.reset(); }
  return out;
}

async function fly(c, ctx, W, world, ok, tick) {
  const d = ctx.presets.find((p) => p.name === c.name), ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot), foot = c.id.startsWith('on foot'), env = W.env;
  ac.spawn(env, new THREE.Vector3(0, 0, 500), 0);
  const stage = new Stage(), mission = c.mode === 'rings' ? new RingRace(stage, world, ac, 'pilot') : c.mode === 'landing' ? new LandingChallenge(world, 1, 0, '36R') : null;
  const camera = new THREE.PerspectiveCamera(60, 4 / 3, 0.2, 60000); camera.updateProjectionMatrix();
  // the two pages
  const rootN = element('new'), rootO = element('old'), hostN = element('host'), hostO = element('host'), labelsN = element('labels'), labelsO = element('labels'), F = linkWasm(), link = makeLink();
  document.getElementById = (id) => (id === 'mp-labels' ? labelsN : null);
  await link.open(c.late ? late(F, c.late, c.random ? null : () => 0.9) : F);
  const R = new ReadoutsK(F), N = new HUD(rootN, link), O = new was.HUD(rootO), gsight = new GSight(), gvN = new GVision(hostN), gvO = new visionRef.GVision(hostO);
  const others = [0, 1, 2].map((i) => ({ id: i + 2, color: ['#4fd1ff', '#7dff6a', '#ffffff'][i], remote: { ac: { x: new THREE.Vector3(), radius: 4 + i, dead: false, root: { visible: true } } } })), players = new Map(others.map((p) => [p.id, p]));
  for (const p of others) for (const [root, to] of [[labelsN, 'n'], [labelsO, 'o']]) { const el = element('div'); el.dataset.id = String(p.id); el.querySelector('small'); root.append(el); p[to] = el; }
  const V = (x, y, z) => new THREE.Vector3(x, y, z), stub = { get mapTiles() { return { update: () => { const M = world.mapTiles.V; return { c: 'sheet', x0: M.x0, z0: M.z0, span: M.span }; } }; }, heightAt: (x, z) => world.heightAt(x, z), get waterLevel() { return world.waterLevel; }, loc: world.loc };
  const land = d.name === 'Dune Buggy' || d.name === 'Fireboat', stallWarn = !ac.isCar && !ac.isBoat && !ac.isHeli, engines = ac.parts.filter((p) => p.engine), STEP = 1400, frames = [], metricAt = (i) => i % 700 >= 350, hiddenAt = (i) => !c.late && i % 500 >= 430 && i % 500 < 450;
  const saw = {}, see = (k) => { saw[k] = (saw[k] || 0) + 1; }; let sheetBad = '', drawn = 0, pieces = 0, holes = '', last = null;
  link.on('readouts.sheet', () => pieces++);
  const ALT = [2, 60, 250, 340, 2000, 9999, 10500, 40000, 120000, 200000, 80], wave = (i, p, a) => Math.sin(i / p) * a;
  for (let i = 0; i < STEP; i++) {
    const still = i >= STEP - 60, k = still ? STEP - 60 : i; tick(still ? 1 / 30 : 0.012 + ((i * 7) % 11) / 600);
    const q = Math.floor(k / 127), y = world.heightAt(wave(k, 90, 3000), 500 - (k % 900) * 8) + ALT[q % ALT.length] + wave(k, 17, 3);
    ac.x.set(wave(k, 90, 3000), y, 500 - (k % 900) * 8); if (foot) ac.x.set(40, world.heightAt(40, 300) + 1, 300);
    ac.q.setFromEuler(new THREE.Euler(wave(k, 37, 1.4), k / 45, wave(k, 53, 3.1), 'YXZ')); ac.v.set(wave(k, 41, 120), [0, 3, -4, 99, 101, -340, 800][Math.floor(k / 83) % 7] + wave(k, 7, 0.6), wave(k, 29, 90)); if (k % 190 < 20) ac.v.set(0, 0, 1);
    ac.airspeed = k % 251 < 20 ? 0 : 60 + wave(k, 33, 58); ac.mach = [0, 0.3, 0.6, 0.86, 0.999, 1.2, 3.456][Math.floor(k / 71) % 7]; ac.airFx = k % 400 > 370 ? 0.01 : 1; ac.skinC = [15, 46, 221, 640, 1100, -0.3][Math.floor(k / 97) % 6] + wave(k, 9, 0.4); ac.g = [1, 0.02, -0.04, 7.25, -6.4, 9.3, 2.05][Math.floor(k / 111) % 7] + wave(k, 13, 0.05);
    Object.assign(ac.ctl, { throttle: [0, 0.254, 0.5, 0.999, 1, 1.3, -0.2, 0.625][Math.floor(k / 37) % 8], rev: k % 300 < 40 ? 0.5 : 0, hand: k % 220 < 10 ? 1 : 0, roll: wave(k, 11, 1.4), pitch: wave(k, 19, 1.2), yaw: wave(k, 23, 1.3) });
    ac.reversing = k % 300 < 60; ac.flaps = Math.floor(k / 90) % 4; ac.gearDown = Math.floor(k / 130) % 2 === 0; ac.gearT = [0, 0.03, 0.5, 0.97, 1][Math.floor(k / 61) % 5]; ac.brake = k % 170 < 15 ? 1 : 0; ac.svcBrake = k % 310 < 12 ? 0.8 : 0; ac.smokeOn = k % 200 < 90; ac.stalled = k % 140 < 30; ac.rocketK = c.name === 'Rocket' && k % 600 < 450 ? 1 : 0; ac.dead = k % 640 >= 600;
    for (const [j, p] of engines.entries()) { p.engine.abOn = k % 260 < 40 && j === 0; p.engine.burning = c.name === 'Rocket' && k % 330 < 100 + j * 20; p.engine.burn = 60 - (k % 330) / 3 - j * 0.45; }
    ac.parts[ac.parts.length - 1].alive = k % 500 < 420; for (const p of ac.parts) if (p.gear && c.name === 'Jumbo') p.alive = k % 900 < 800;
    if (mission?.rings) { const N_ = mission.N; N_[0] = Math.min(11, Math.floor(k / 100) % 13); N_[1] = k / 37 + 0.05; N_[2] = k % 1000 > 900 ? 1 : 0; mission.rings.forEach((r, j) => { r.passed = j < N_[0]; }); }
    else if (mission) { const N_ = mission.N; N_[0] = k % 600 > 450 ? 1 : 0; N_[1] = k % 1200 > 600 ? 870 : 45; N_[2] = k % 600 > 300 ? 0.45 + wave(k, 9, 3) : NaN; }
    // the camera: behind, off to a side, in the seat, watching from away (no ladder)
    const view = Math.floor(k / 149) % 4; camera.position.copy(ac.x).add(view === 2 ? V(0, 2, 0) : V(wave(k, 200, 40), 8, view === 3 ? 400 : 30)); camera.lookAt(view === 1 ? camera.position.clone().add(V(1, wave(k, 60, 1), wave(k, 75, 1))) : ac.x.clone().add(V(wave(k, 31, 6), wave(k, 43, 4), wave(k, 59, 5)))); camera.updateMatrixWorld(true);
    camera.userData.ladder = view < 3; camera.userData.cockpit = view === 2;
    others.forEach((p, j) => { const o = p.remote.ac; o.x.copy(ac.x).add(V(wave(k + j * 40, 50, [300, 4000, 30000][j]), wave(k, 66, 120), -[200, 1500, 9000][j] + wave(k, 80, [300, 2500, 9000][j]))); o.dead = j === 1 && k % 450 < 60; o.root.visible = !(j === 2 && k % 610 < 50); });
    const marks = others.filter((p) => !p.remote.ac.dead && p.remote.ac.root.visible).map((p, j) => ({ x: p.remote.ac.x.x, z: p.remote.ac.x.z, hdg: j * 1.1 + k / 200, color: p.color }));
    const metric = metricAt(k), hidden = hiddenAt(k), g = [1, 7, 9, -3, 1][Math.floor(k / 120) % 5], shows = view === 2 && !still;
    if (i && metric !== metricAt(k - 1)) see('units changed');
    // the new: the game writes, a crossing, the page draws
    if (N.visible === hidden) N.show(!hidden); gsight.step(still ? 0 : 0.03, g, false, shows);
    R.frame({ ac, world, mission, stallWarn }, { camera, metric, land, others: marks, players, look: gsight.look() });
    const P = link.frame(); N.draw(); gvN.draw(P.readouts.look);
    // the old: the page works it out
    if (O.visible === hidden) O.show(!hidden); if (O.was !== metric && O.visible && performance.now() - (O.tSlow ?? -1e9) >= 100) { O.was = metric; O.setUnits(metric ? 'metric' : 'imperial', !!(ac.isCar || ac.isBoat)); } /* (a flight's units are set as it begins: here, with the next numbers) */ O.stallLamp = stallWarn; O.land = land;
    O.update(ac, stub, mission, camera, marks); gvO.step(still ? 0 : 0.03, g, false, shows); for (const p of others) was.updateLabel(p.remote.ac, p.o, camera, metric ? 'metric' : 'imperial');
    const drop = c.late ? 'drawImage' : null; frames.push({ old: look([rootO, hostO, labelsO], drop, LADDER), now: look([rootN, hostN, labelsN], drop) });
    if (N.sheet && N.sheet !== last) { last = N.sheet; const a = last.c.px; for (let j = 3; !holes && j < a.length; j += 4) if (a[j] !== 255) holes = `frame ${i}: at ${j}`; }
    // the sheet as the page has it beside the game's own
    const M = world.mapTiles; if (N.sheet && !c.late && !hidden) { const a = N.sheet.c.px, b = M.px.data; if (!sheetBad && (a.length !== b.length || Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer, b.byteOffset, b.length)) && i % 7 === 0 && R.map.news[2] <= R.map.news[0])) sheetBad = `frame ${i}`; drawn++; }
    for (const [n, e] of rootN.named()) { const t = String(e.textContent); if (n === '#h-alt') { if (/AGL/.test(t)) see('agl'); if (/\./.test(t)) see('miles or km'); } if (n === '#h-mission' && t) see(t.replace(/[\d.]+/g, '#')); if (n === '#l-ab' && /ROCKET/.test(t)) see('burning'); if (n === '#h-arrow' && e.style.display === '') see('arrow'); if (n === '#h-mach' && e.style.color) see('mach colour'); if (n === '#c-thr-v' && /REV/.test(t)) see('reverse'); }
    for (const el of labelsN.children) if (el.style.display === '') see('tags'); if (gsight.shown && gsight.grey > 0.2) see('haze');
  }
  // every field and call, the new beside the old as many frames before
  const shift = c.late; let bad = '', n = 0, calls = 0;
  if (!c.random) for (let i = 60 + shift; i < STEP; i++) {
    const a = frames[i - shift].old, b = frames[i].now; for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[key] || [], y = b[key] || []; n++; if (key.endsWith('calls')) calls += x.length; if (!bad && apart(x, y)) { const j = x.findIndex((v, m) => apart(v, y[m])); bad = `frame ${i} [${key}] ${JSON.stringify(x[j] ?? x)} then, ${JSON.stringify(y[j] ?? y)} now (${x.length}, ${y.length})`; }
    }
  } else { // (late at random: nothing lost or stuck: at the end, with all standing still, every field reads the same)
    const a = frames.at(-1).old, b = frames.at(-1).now; for (const key of Object.keys(a)) { if (key.endsWith('calls')) continue; n++; if (!bad && apart(a[key], b[key] || [])) bad = `[${key}] ${JSON.stringify(a[key])}, ${JSON.stringify(b[key])}`; }
  }
  if (!c.random) ok(shift ? 'every field and canvas call as it was, three frames on' : 'every field and canvas call as it was', bad, `${n} fields, ${calls} canvas calls`); else ok('with repeats and gaps, the last of everything arrives', bad, `${n} fields`);
  if (c.late) { const M = world.mapTiles, a = N.sheet?.c.px, b = M.px.data; ok('the sheet, sent in pieces, whole', !a || a.length !== b.length || Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer, b.byteOffset, b.length)) || N.next ? `${a ? 'differs' : 'none'}${N.next ? ', one half put together' : ''}` : '', `${pieces} pieces`); ok('and only what was new of it', pieces > 3000 ? `${pieces} pieces in ${STEP} frames` : ''); }
  else { ok('the sheet in the page is the game\'s', sheetBad || (drawn < 100 ? `looked at ${drawn} times` : '')); ok('and it was not sent', pieces ? `${pieces} pieces` : ''); }
  ok('no sheet is shown before it is whole', holes || (last ? '' : 'none shown'));
  ok('no faults, nothing lost', link.faults || link.P.lost ? `${link.faults} ${link.P.lost}` : '');
  const want = { 'units changed': 2, agl: 50, ...(!foot && { 'miles or km': 50 }), ...(mission && { arrow: 50 }), tags: 100, 'mach colour': 50, haze: 20, ...(c.name === 'Rocket' && { burning: 30 }), ...(ac.isCar && { reverse: 10 }) }, short = Object.entries(want).filter(([k, m]) => !((saw[k] || 0) >= m));
  ok('it came by all it was to', short.length ? short.map(([k, m]) => `${k}: ${saw[k] || 0}, not ${m}`).join('; ') : '', Object.keys(saw).join(', '));
  R.end(); gsight.end(); gvN.dispose(); gvO.dispose(); mission?.dispose(); ac.end();
}

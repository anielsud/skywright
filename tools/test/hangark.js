// Node suite: the hangar (kern/hangar.h, yard.h, border/hangar.h; src/hangar.js, worked as the page works it: src/yard.js, over the link) against the JavaScript it was (tools/test/ref/hangar.js, controlCheck.js, hangarEnv.js): the same person at both, one after the other (there
// is one bench), over stock vehicles of every kind: dragging, pinching, the wheel, tapping parts, putting parts on, Move and Turn buttons held, sliders, symmetry, steps back, the keys, the window
// changing. After every frame: the camera, what's chosen and its box, the design, the marks, the ghost, what was heard and asked for, how the vehicle was built, whether to draw. And the light at every hour.
import * as THREE from 'three';
import { Hangar } from '../../src/hangar.js';
import { Yard } from '../../src/yard.js';
import { makeLink } from '../../src/link.js';
import { linkWasm } from '../../src/linkWasm.js';
import { HangarEnv } from '../../src/hangarEnv.js';
import { floorHour } from '../../src/hangarFloor.js';
import { PARTS } from '../../src/parts.js';
import { sizeSliders, sizeAxes } from '../../src/design.js';
import { mulberry32 } from '../../src/noise.js';
import * as was from './ref/hangar.js';
import { HangarEnv as EnvWas } from './ref/hangarEnv.js';
import { floorHour as floorWas } from './ref/hangarFloor.js';
import { noWorld } from '../../src/worldK.js';

export const nodeSuite = { files: ['kern/hangar.h', 'kern/yard.h', 'kern/border/hangar.h', 'src/yard.js', 'src/benchWords.js', 'tools/test/onBench.js', 'kern/orbit.h', 'kern/bench.h', 'src/hangar.js', 'src/hangarK.js', 'src/hangarEnv.js', 'src/hangarFloor.js', 'src/controlCheck.js', 'src/bench.js', 'src/launchStand.js', 'kern/rooms.h', 'tools/test/hangark.js', 'tools/test/ref/shedlayers/hangarPage.js', 'tools/test/ref/hangar.js', 'tools/test/ref/controlCheck.js', 'tools/test/ref/hangarEnv.js', 'tools/test/ref/hangarFloor.js'] };
const KINDS = ['Kestrel', 'Rocket', 'Speedboat', 'Dirt Bike', 'Dragonfly', 'Jumbo'];
export const cases = () => [...KINDS.map((id, i) => ({ id, key: id, seed: 11 + i, cost: 8 })), { id: 'the light', cost: 1 }, { id: 'the camera alone', seed: 5, cost: 2 }];

const W = 1100, HT = 700, LEFT = 12, UPPER = 8, clampd = (v, a, b) => Math.max(a, Math.min(b, v));
let clock = 0, hear = {};
// the hangar as it's now worked: each thing done by the page's hold on it and carried over at once; what it's asked is the game's side (src/hangar.js), as it stands
const DOES = { undo: 'undo', redo: 'redo', load: 'load', startPlacing: 'startPlacing', cancelPlacing: 'cancelPlacing', applySymmetry: 'applySymmetry', resetRotation: 'resetRotation', flip: 'flip', deleteSel: 'deleteSel', clear: 'clear', frame: 'frame' };
function worked(G, Y, over, told) {
  const go = (r) => { over(); return r; }, own = { ...Object.fromEntries(Object.entries(DOES).map(([k, f]) => [k, (...a) => go(Y[f](...a))])), resizePart: (a, v, first) => { const p = Y.design.parts[Y.sel]; if (p) go(Y.size(sizeAxes(p.id, a), v, first)); }, alignSel: (a, to) => go(Y.align(a, to !== 'parent')), nudge: (...a) => go(Y.nudge(...a)), reading: () => (Y.sel >= 0 ? Y.reading : []), updateSelection() {}, paint: (c) => { go(Y.paint(c)); told.push('sound paint'); } }, page = new Set(['design', 'stats', 'sel', 'symMode', 'canUndo', 'canRedo', 'placing', 'showBalance']);
  return new Proxy(G, { get: (g, k) => (k in own ? own[k] : page.has(k) ? Y[k] : typeof g[k] === 'function' ? (...a) => go(g[k](...a)) : g[k]), set(g, k, v) { if (k === 'sel') go(Y.choose(v)); else if (k === 'holding') go(Y.hold(v)); else if (k === 'showBalance') Y.showBalance = v; else if (k === 'onChange') Y.onChange = v; else g[k] = v; return true; } });
}
// one hangar and what stands round it
async function open(old, design) {
  const el = { on: {}, style: {}, clientWidth: W, clientHeight: HT, width: W, height: HT, addEventListener(k, f) { (this.on[k] ||= []).push(f); }, removeEventListener(k, f) { this.on[k] = (this.on[k] || []).filter((g) => g !== f); }, setPointerCapture() {}, releasePointerCapture() {}, getRootNode: () => document, getBoundingClientRect: () => ({ left: LEFT, top: UPPER, width: W, height: HT }) };
  const told = [], audio = { play: (n) => told.push(`sound ${n}`) }, ui = { hint: (t) => told.push(`hint ${t}`) }, real = [globalThis.addEventListener, document.addEventListener]; hear = {}; const listen = (k, f) => (hear[k] ||= []).push(f); globalThis.addEventListener = document.addEventListener = listen;
  let H, Y, go = () => {}; try { if (old) H = new was.Hangar({ domElement: el }, ui, audio); else { const L = makeLink(), G = new Hangar({ domElement: el }); Y = new Yard(el, L); await L.open(linkWasm({ clock: () => clock / 1000, ms: () => clock })); G.open(L.way); go = () => { Y.poll(); L.frame(); Y.seen(); G.show(); G.camera.updateMatrixWorld(); }; /* (shown at once, for whoever aims by it before the next frame) */ Y.open(10); go(); H = worked(G, Y, go, told); } } finally { [globalThis.addEventListener, document.addEventListener] = real; }
  // (where two faces lie in one place, back to back, the last figure of a ray says which it meets: both are given it rounded alike, and the rays themselves compared)
  const heard = hear, rays = [], alike = (v) => v.set(...v.toArray().map((x) => Math.round(x * 1e9) / 1e9)); let built = H.built;
  Object.defineProperty(H, 'built', { get: () => built, set(b) { built = b; const meets = b?.meets; if (b) b.meets = (r) => { rays.push(...r.origin.toArray(), ...r.direction.toArray()); return meets.call(b, new THREE.Ray(alike(r.origin.clone()), alike(r.direction.clone()))); }; } });
  H.env.loadTextures = H.env.loadProps = H.env.fetch = () => {}; H.onChange = () => { if (old && !H.symAllowed(H.symMode)) H.symMode = 2; /* (the page's, renderInspector) */ told.push(`changed ${H.sel}`); }; if (Y) Y.onDid = (d) => told.push(...({ placed: ['sound place'], chose: ['sound select'], cut: ['sound remove'], missed: ['hint Tap on your vehicle to attach the part'] }[d] || [])); H.onRebuilt = (ms, kind) => told.push(`built ${kind}`); H.resize(W, HT); H.setQuality('low'); H.load(design); H.activate(true, { rebuild: false });
  const fire = (k, e = {}) => { let stopped = false; for (const f of [...(el.on[k] || [])]) f({ pointerId: 1, pointerType: 'mouse', button: 0, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault() { stopped = true; }, ...e, ...(e.x === undefined ? {} : { clientX: e.x + LEFT, clientY: e.y + UPPER, pageX: e.x + LEFT, pageY: e.y + UPPER }) }); go(); return stopped; };
  const key = (k, down, o = {}) => { for (const f of heard[down ? 'keydown' : 'keyup'] || []) f({ key: k, target: { tagName: 'BODY' }, metaKey: false, ctrlKey: false, ...o }); go(); };
  const nudge = (mv, axis, dir, first, held, ticks) => { H.nudge(mv, axis, dir, first, held, ticks); if (old) H.nudged(first); };
  return { H, rays, el, fire, key, told, nudge, reading: () => H.reading(), dots: () => { if (old) { H.showBalance = !H.showBalance; H.rebuild(); } else { Y.dots(!Y.showBalance); go(); } }, tick: (dt) => { clock += dt * 1000; if (old) was.TIMERS.run(); const d = H.update(dt); go(); H.camera.updateMatrixWorld(); return d; }, end() { H.activate(false); for (const o of H.spent || []) o.B.end(); H.built?.end(); } };
}
const flat = (o) => (o?.toArray ? o.toArray() : o);
// what was heard and asked for, in its order; and what was chosen when the page was last told (it's told once for all that was done, where it used to be with each)
const heardOf = (L) => ({ told: L.filter((t) => !t.startsWith('changed')), changed: L.filter((t) => t.startsWith('changed')).slice(-1) });
// the balance marks and the box round what's chosen: the session's numbers, as kern/rooms.h marked draws them (shedk.js), beside three's objects before
function marks(H) {
  if (H.markers) { const a = H.thrustArrow; return { on: H.markers.visible, box: H.selBox.visible ? [...H.selBox.position.toArray(), ...H.selBox.scale.toArray()] : [], at: [...H.comM.position.toArray(), H.colM.visible, ...H.colM.position.toArray(), a.visible, ...a.position.toArray(), ...a.quaternion.toArray(), a.line.scale.y, a.cone.position.y] }; }
  const K = H.K, L = K.one('length'); return { on: K.one('dots') !== 0, box: K.one('box') ? [...K.all('bMid'), ...K.all('bSize')] : [], at: [...K.all('com'), K.one('lifts') !== 0, ...K.all('col'), K.one('pushes') !== 0, ...K.all('com'), ...K.all('push'), Math.max(0.0001, L - 0.6), L] };
}
function seen(S, draw) {
  const { H } = S, c = H.camera, ghost = H.ghost?.visible ? H.ghost : null, P = H.preview, { on, box, at } = marks(H); let mat = null; H.ghost?.traverse((o) => { if (o.isMesh) mat = o.material; });
  return { draw, cam: [...c.position.toArray(), ...c.quaternion.toArray()], lens: [c.near, c.aspect, ...c.projectionMatrix.elements], ball: [...H.sphere.center.toArray(), H.sphere.radius], sel: H.sel, sym: H.symMode, steps: [H.canUndo, H.canRedo], stand: [!!H.stand, ...H.designGroup.position.toArray(), ...H.designGroup.quaternion.toArray()], box,
    parts: H.design.parts.flatMap((p) => [p.id, ...p.pos, ...p.quat, ...(p.scale || [1, 1, 1]), !!p.mirror, p.color, p.parent, p.power ?? -1, p.burn ?? -1]), marks: on ? at : [], ghost: ghost ? [...ghost.position.toArray(), ...ghost.quaternion.toArray(), ...ghost.scale.toArray(), mat.opacity] : [], placing: H.placing,
    foot: H.env.planeFoot || [], stick: P.ac ? [P.ac.ctl.pitch ?? 0, P.ac.ctl.roll ?? 0, P.ac.ctl.yaw ?? 0, P.ac.flaps, P.ac.crewSteer, ...P.surfs.map((s) => s.delta)] : [], where: P.surfs.length ? H.tops.map((_, i) => { const k = H.built.tops[i], m = new THREE.Matrix4(); if (k >= 0) H.built.at(k, m); return m.elements[12] + m.elements[13] * 3 + m.elements[14] * 7; }) : [], reads: S.reading(), sums: Object.entries(H.stats || {}).flatMap(([k, v]) => [k, ...(typeof v === 'object' && v ? ('x' in v ? [v.x, v.y, v.z] : Object.values(v).flat(2)) : [v])]), rays: S.rays.splice(0), ...heardOf(S.told.splice(0)) };
}

// ---- what the person does: a list of moments, each a function of the hangar it's done in and a chance of its own
const IDS = Object.keys(PARTS).filter((id) => PARTS[id].cat !== 'fuselage' && PARTS[id].cat !== 'cockpit');
function* person(S, seed, { edits = true, frames = 260 } = {}) {
  const R = mulberry32(seed), r = (a, b) => a + R() * (b - a), n = (k) => Math.floor(R() * k), any = () => ({ x: W / 2 + r(-170, 170), y: HT / 2 + r(-110, 110) }), at = new THREE.Vector3(),
    mid = () => { const L = S.H.design.parts, a = n(4), b = n(1e6); if (!a || !L.length) return any(); S.H.designGroup.localToWorld(at.fromArray(L[b % L.length].pos)).project(S.H.camera); return { x: clampd((at.x + 1) / 2 * W + r(-8, 8), 0, W), y: clampd((1 - at.y) / 2 * HT + r(-8, 8), 0, HT) }; }, // (at a part, mostly)
    wait = function* (k) { for (let i = 0; i < k; i++) yield; }, { H, fire, key } = S;
  const tap = function* (p, o = {}) { fire('pointermove', { ...p, ...o }); fire('pointerdown', { ...p, ...o }); if (R() < 0.4) yield; fire('pointerup', { x: p.x + r(-3, 3), y: p.y + r(-3, 3), ...o }); yield; };
  const touch = (id) => ({ pointerId: id, pointerType: 'touch' }), swipe = function* (e, from, by, k) { const p = { ...from }; fire('pointerdown', { ...e, ...p }); for (let i = 0; i < k; i++) { p.x += by.x; p.y += by.y; fire('pointermove', { ...e, ...p }); if (R() < 0.3) fire('pointermove', { ...e, x: p.x + 1, y: p.y - 1 }); yield; } fire('pointerup', { ...e, ...p }); };
  const choose = function* () { for (let i = 0; i < 8 && H.sel < 0; i++) yield* tap(mid()); if (H.sel < 0 && H.design.parts.length) { H.sel = n(H.design.parts.length); H.updateSelection(); } };
  const looks = [
    function* () { yield* swipe({ shiftKey: R() < 0.2 }, mid(), { x: r(-25, 25), y: r(-12, 12) }, 4 + n(9)); },
    function* () { yield* swipe(touch(3), mid(), { x: r(-25, 25), y: r(-18, 18) }, 4 + n(9)); },
    function* () { yield* swipe({ button: 1 + n(2) }, mid(), { x: r(-9, 9), y: r(-9, 9) }, 3 + n(8)); },
    function* () { const d = R() < 0.5 ? 1 : -1, o = [{}, { deltaMode: 1 }, { ctrlKey: true }, { deltaMode: 2 }][n(4)], amount = o.deltaMode ? 3 : o.ctrlKey ? 6 : 100; for (let i = 0, k = 2 + n(12); i < k; i++) { const p = mid(); S.told.push(`kept ${fire('wheel', { ...p, deltaY: d * amount * r(0.5, 1.5), deltaMode: 0, ...o })}`); if (R() < 0.6) yield; } },
    function* () { const a = mid(), b = { x: a.x + r(60, 200), y: a.y + r(-80, 80) }, g = r(-9, 9), s = r(-5, 5); fire('pointerdown', { ...touch(5), ...a }); if (R() < 0.5) yield; fire('pointerdown', { ...touch(6), ...b }); for (let i = 0; i < 9; i++) { a.x -= g - s; a.y += s; b.x += g + s; fire('pointermove', { ...touch(5), ...a }); fire('pointermove', { ...touch(6), ...b }); yield; }
      if (R() < 0.3) { fire('pointerdown', { ...touch(7), ...mid() }); fire('pointermove', { ...touch(5), ...a, x: a.x + 9 }); yield; fire('pointerup', { ...touch(7), ...mid() }); } fire('pointerup', { ...touch(6), ...b }); for (let i = 0; i < 4; i++) { a.x += 7; fire('pointermove', { ...touch(5), ...a }); yield; } fire(R() < 0.5 ? 'pointerup' : 'pointercancel', { ...touch(5), ...a }); },
    function* () { yield* wait(5 + n(60)); }, function* () { H.frame(); yield; }, function* () { H.resize(...[[W, HT], [600, 900], [1600, 700]][n(3)]); yield* wait(2); }, function* () { yield* tap(mid()); }, function* () { yield* tap({ x: r(0, W), y: r(0, HT) }, touch(2)); },
    function* () { const p = mid(); fire('pointerdown', p); yield* wait(45); fire('pointerup', p); yield; }, // (too long for a tap)
    function* () { const k = ['ArrowUp', 'ArrowDown', 'a', 'D', 'q', 'e', 'f'][n(7)], o = R() < 0.1 ? { ctrlKey: true } : {}; key(k, true, o); key(k, true, o); yield* wait(3 + n(30)); key(k, false); yield* wait(n(20)); }, function* () { S.dots(); yield; },
    function* () { H.activate(false); yield* wait(3); fire('wheel', { ...mid(), deltaY: 100, deltaMode: 0 }); yield* tap(mid()); H.activate(true); yield* wait(3); }];
  const works = [
    function* () { const id = IDS[n(IDS.length)]; H.startPlacing(id); yield; for (let i = 0; i < 6; i++) { fire('pointermove', mid()); yield; } if (R() < 0.1) H.cancelPlacing(); else for (let i = 0; i < 6 && H.placing; i++) yield* tap(R() < 0.2 ? { x: 3, y: 3 } : mid()); if (H.placing) H.cancelPlacing(); yield; },
    function* () { yield* choose(); const mv = R() < 0.6, axis = n(3), dir = R() < 0.5 ? 1 : -1; H.holding = true; S.nudge(mv, axis, dir, true, 0, 1); yield; for (let i = 0, k = n(25); i < k; i++) { S.nudge(mv, axis, dir, false, i * 0.06, 1 + (n(3) ? 0 : 0.7)); yield; } H.holding = false; yield* wait(n(3) ? 18 : 1); },
    function* () { yield* choose(); const p = H.design.parts[H.sel]; if (!p) return; const L = sizeSliders(p.id), [a, , lo, hi] = L[n(L.length)]; H.holding = true; for (let i = 0; i < 6; i++) { H.resizePart(a, r(lo, Math.min(hi, 2.5)), i === 0); yield; } H.holding = false; yield* wait(16); },
    function* () { yield* choose(); H.applySymmetry([0, 2, 3, 4][n(4)]); yield; }, function* () { H.undo(); yield; if (R() < 0.5) { H.redo(); yield; } }, function* () { yield* choose(); H.alignSel(n(2), R() < 0.5 ? 'parent' : 'all'); yield; }, function* () { yield* choose(); if (R() < 0.5) H.flip(); else H.paint(n(0xffffff)); yield* wait(n(30)); }, function* () { yield* choose(); if (H.sel > 0) H.deleteSel(); yield; }, function* () { H.resetRotation(); yield* wait(22); }];
  yield* wait(20); const all = edits ? [works[0], works[0], ...works, ...looks, ...works] : [...looks, ...looks], order = all.map((f) => [R(), f]).sort((a, b) => a[0] - b[0]).map((q) => q[1]); for (const f of order) yield* f(); while (frames-- > 0) yield;
  // come to rest, then each reason to draw by itself: what's being put on held still, a key, a build that's due, a mark, nothing
  if (edits && H.design.parts.length) { H.startPlacing('e_piston'); yield* wait(3); for (let i = 0; i < 12 && !(H.ghost?.visible); i++) { fire('pointermove', mid()); yield; } yield* wait(8); H.cancelPlacing(); yield* wait(5); key('q', true); yield* wait(12); key('q', false); yield* wait(60); H.sel = 0; H.paint(0x336699); yield* wait(45); fire('pointerdown', any()); yield* wait(3); fire('pointerup', any()); yield* wait(10); }
  if (edits) { H.clear(); yield; H.startPlacing('fus_light'); yield; yield* wait(4); }
}
async function played(old, design, seed, how) {
  const real = [performance.now, Math.random]; clock = 5000; performance.now = () => clock; Math.random = mulberry32(3); was.TIMERS.L = []; const S = await open(old, structuredClone(design)), out = [seen(S, true)], dt = mulberry32(8);
  try { for (const _ of person(S, seed, how)) out.push(seen(S, S.tick([1 / 60, 1 / 60, 0.022, 0.05, 0.008][Math.floor(dt() * 5)]))); } finally { S.end(); [performance.now, Math.random] = real; } return out;
}
const near = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b)));
const turn = (a, b, at) => a.length === b.length && Math.abs(Math.abs(a.slice(at, at + 4).reduce((s, v, i) => s + v * b[at + i], 0)) - 1) < 1e-9; // (a turn and its negative are one)
function apart(a, b) {
  for (const k in a) { if (k === 'draw' || (k === 'changed' && !(a[k].length && b[k].length))) continue; /* (built again, the same as it was: nothing to tell the page, which is compared itself) */ const x = [a[k]].flat(), y = [b[k]].flat(); if (x.length !== y.length) return `${k}: ${y.length} of it, not ${x.length} (${y.slice(0, 6)} / ${x.slice(0, 6)})`; const q = { cam: 3, stand: 4, ghost: 3, marks: 11 }[k]; for (let i = 0; i < x.length; i++) if (!near(x[i], y[i]) && !(q !== undefined && i >= q && i < q + 4 && turn(x, y, q))) return `${k} ${i}: ${y[i]}, not ${x[i]}`; } return '';
}
export async function runCase(c, { presets }) {
  if (c.id === 'the light') return light(); const name = c.id === 'the camera alone' ? 'Kestrel' : c.id, design = presets.find((p) => p.name === name), how = { edits: c.id !== 'the camera alone' }; if (!design) throw new Error(`no ${name}`);
  const A = await played(true, design, c.seed, how), B = await played(false, design, c.seed, how), saw = { frames: A.length, drawn: 0, still: 0, late: 0, chosen: 0, ghosts: 0, told: {} }; let why = A.length === B.length ? '' : `${B.length} frames, not ${A.length}`, lazy = '';
  for (let i = 0; i < Math.min(A.length, B.length) && !why; i++) {
    const a = A[i], b = B[i], w = apart(a, b); if (w) why = `frame ${i}: ${w}`; if (a.draw) saw.drawn++; else saw.still++; if (a.sel >= 0) saw.chosen++; if (a.ghost.length) saw.ghosts++; for (const t of a.told) saw.told[t.replace(/ (-?\d+|true|false)$/, '')] = (saw.told[t.replace(/ (-?\d+|true|false)$/, '')] || 0) + 1;
    if (a.draw && !b.draw) lazy ||= `frame ${i}: not drawn`; if (b.draw && !a.draw) { saw.late++; if (i && !a.cam.some((v, k) => v !== A[i - 1].cam[k]) && !a.lens.some((v, k) => v !== A[i - 1].lens[k])) lazy ||= `frame ${i}: drawn, and nothing had moved`; } // (a turn of the wheel used to be drawn only once something else was)
  }
  const T = saw.told, want = how.edits ? [saw.still > 40, saw.chosen > 50, saw.ghosts > 5, T['built move'] > 3, T['built full'] > 3, T['built sliced'] > 1, T['sound place'] > 0, T['sound select'] > 0] : [saw.chosen > 5, T.kept > 5, saw.drawn > 100];
  return [{ name: `${c.id}: the same after every frame`, ok: !why, why: why || JSON.stringify(saw) }, { name: `${c.id}: drawn when it's to be`, ok: !lazy, why: lazy || `${saw.late} drawn that weren't` }, { name: `${c.id}: enough was done`, ok: want.every(Boolean), why: want.every(Boolean) ? '' : `${want} ${JSON.stringify(saw)}` }];
}

// ---- every hour's light on the room, what the sun draws in the air, and what the floor gets
function light() {
  const make = (K) => { const s = new THREE.Scene(), E = new K(null, s); E.loadTextures = E.loadProps = E.fetch = () => {}; E.composeLight = (l, spill) => { E.pools = [l, ...spill.toArray()]; }; E.setTier('ultra'); return [E, s]; }, [A, sa] = make(EnvWas), [B, sb] = make(HangarEnv); let why = '', n = 0, day = 0, motes = 0;
  /* (what kern/rooms.h draws the room with, hangar.h Daylight, and what the page has of it) */
  const now = (E, s) => { const K = noWorld().E; K.areset(); const p = K.hgHour(E.hour) >>> 0, b = K.memory.buffer, D = [...new Float64Array(b, p, 48)], I = new Uint32Array(b, p + 384, 4), list = (i, n) => [...new Float32Array(b, I[i], n)], shafts = [...list(0, D[46] * 3), ...list(1, D[46]), ...list(2, D[47] * 3), ...list(3, D[47])], at = (k, n = 3) => D.slice(k, k + n), c = (q) => q.toArray(), l = (q) => [...c(q.color), q.intensity, q.visible ?? true];
    return { sun: [...c(E.sunDir), ...c(E.sun.position), ...l(E.sun)], sky: [...at(0), ...at(8), ...at(11), ...at(14), D[17]], hills: at(18), fog: [...c(s.fog.color), s.fog.near, s.fog.far], room: [...at(24), D[35], D[35], D[35], ...l(E.hemi), ...c(E.hemi.groundColor), ...l(E.key)], pools: [...E.pools, 0.8], tints: at(40, 6), air: [E.animating, E.animating], floor: Object.values(floorHour(E)).flat().map(Number), shafts }; };
  const all = (E, s) => { if (E === B) return now(E, s); const U = E.skyU, c = (q) => q.toArray(), F = (K) => Object.values(K(E)).flat().map(Number), l = (q) => [...c(q.color), q.intensity, q.visible]; return { sun: [...c(E.sunDir), ...c(E.sun.position), ...l(E.sun)], sky: [U.sunDir, U.zenith, U.horizon, U.sunCol].flatMap((q) => c(q.value)).concat(U.night.value), hills: c(E.hillsMat.color), fog: [...c(s.fog.color), s.fog.near, s.fog.far], room: [...c(E.M.sky.color), ...c(E.M.lit.color), ...l(E.hemi), ...c(E.hemi.groundColor), ...l(E.key)], pools: [...E.pools, E.floorMat.lightMapIntensity],
    tints: [...c(E.shaftMat.uniforms.tint.value), ...c(E.dustMat.uniforms.tint.value)], air: [E.shafts.visible, E.dust.visible], floor: F(floorWas), shafts: [E.shafts, E.dust].flatMap((o) => Object.values(o.geometry.attributes).flatMap((a) => [...a.array])) }; };
  for (let h = -1; h < 25 && !why; h += 0.31) { const x = A.setHour(h), y = B.setHour(h), a = all(A, sa), b = all(B, sb); for (const k in a) { if (a[k].length !== b[k].length) { why ||= `${h} h: ${k}: ${b[k].length} numbers, not ${a[k].length}`; continue; } a[k].forEach((v, i) => { n++; if (!near(+v, +b[k][i]) && !(k === 'shafts' && Math.abs(v - b[k][i]) < 2e-5 * Math.max(1, Math.abs(v)))) why ||= `${h} h: ${k} ${i}: ${b[k][i]}, not ${v}`; }); } if (x !== y) why ||= `${h} h: changed or not`; if (a.sun[9]) day++; motes = Math.max(motes, a.shafts.length); }
  return [{ name: 'the light at every hour', ok: !why, why: why || `${n} numbers` }, { name: 'by day and by night', ok: day > 20 && day < 80 && motes > 4000, why: `${day} by day, ${motes}` }, { name: 'the same hour again changes nothing', ok: B.setHour(B.hour) === false && B.setHour(B.hour + 24) === false, why: '' }];
}

// Node suite: the wind tunnel as it runs in C++ (kern/tunnelRun.h; src/tunnelK.js, src/windTunnel.js) and its page over the border (kern/border/tunnel.h, src/page/tunnelPage.js) against the JavaScript it was (ref/windTunnel.js, ref/tunnel.js): both opened on the
// same vehicle over a page that records what is written to it, given the same sliders, buttons and drags, a frame at a time, short and long: every gauge, word, tip, label, arrow, the chart's
// drawing, the camera, the sound, the governor, what is logged at the end. A plane, a jet, a glider, a helicopter, a car and a rocket.
import * as THREE from 'three';
import { WindTunnel } from '../../src/windTunnel.js';
import { tunnelPage } from '../../src/page/tunnelPage.js';
import { makeLink } from '../../src/link.js';
import { Y0 } from '../../src/tunnelScene.js';
import { WindTunnel as Was } from './ref/windTunnel.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/tunnelRun.h', 'kern/tunnel.h', 'kern/flow.h', 'kern/flight.h', 'kern/game.cpp', 'src/tunnelK.js', 'src/windTunnel.js', 'src/tunnelScene.js', 'src/page/tunnelPage.js', 'kern/border/tunnel.h', 'src/flightK.js', 'src/worldK.js', 'tools/test/ref/windTunnel.js', 'tools/test/ref/tunnel.js', 'tools/test/tunnelrunk.js'], headless: true };
const WHICH = ['Kestrel', 'Viper', 'Albatross', 'Dragonfly', 'Dune Buggy', 'Rocket'];
export const cases = () => [...WHICH.map((id) => ({ id, cost: 2 })), { id: 'Kestrel, three frames late', plane: 'Kestrel', late: 3, cost: 1 }];

// ---- a page that keeps what is written to it
function element(sel, all) {
  const on = {}, kids = {}, classes = new Set();
  const e = {
    sel, textContent: '', innerHTML: '', className: '', value: 0, disabled: false, style: {}, dataset: {}, clientWidth: 300, clientHeight: 170, width: 0, height: 0, classes, drawn: [],
    classList: { toggle: (c, v) => (v ? classes.add(c) : classes.delete(c)) },
    addEventListener: (t, f) => (on[t] ||= []).push(f), removeEventListener() {}, fire: (t, a = {}) => (on[t] || []).forEach((f) => f(a)), appendChild() {}, remove() {},
    querySelector: (s) => (kids[s] ||= (all[`${sel} ${s}`] = element(`${sel} ${s}`, all))),
    getContext: () => new Proxy({}, { get: (t, k) => (...a) => e.drawn.push([k, ...a]), set: (t, k, v) => (e.drawn.push([`=${k}`, v]), true) }),
  };
  return e;
}
function page() {
  const all = {}, root = element('ui', all), q = root.querySelector;
  const some = (sel, key, list, as = (v) => sel.replace(']', `="${v}"]`)) => list.map((v) => { const e = q(as(v)); e.dataset[key] = String(v); return e; });
  const lists = { 'input[data-k]': some('input[data-k]', 'k', ['V', 'aoa', 'beta', 'elev', 'ail', 'rud']), '[data-zero]': some('[data-zero]', 'zero', ['beta', 'elev', 'ail', 'rud']), '[data-flaps]': some('[data-flaps]', 'flaps', [0, 1, 2, 3]), '[data-air]': some('[data-air]', 'air', ['sim', 'pilot', 'arcade']), '[data-mode]': some('[data-mode]', 'mode', [0, 1, 2]) };
  root.querySelectorAll = (s) => lists[s] || [];
  return { root, all, q };
}
// what the drags are on
function surface() {
  const on = {}, doc = { addEventListener: (t, f) => (on[`doc ${t}`] ||= new Set()).add(f), removeEventListener: (t, f) => on[`doc ${t}`]?.delete(f) };
  return { clientWidth: 1000, clientHeight: 700, style: {}, ownerDocument: doc, getRootNode: () => doc, setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 700 }), focus() {},
    addEventListener: (t, f) => (on[t] ||= new Set()).add(f), removeEventListener: (t, f) => on[t]?.delete(f), fire: (t, e) => [...(on[t] || [])].forEach((f) => f(e)) };
}

// the page and the game with the border between them, late: how many frames. Its frame is main.js's: what the page has, the crossing with the game's frame in it, what's drawn after
async function openNew(design, tier, made, late) {
  const P = page(), S = surface(), said = [], captured = [], create = document.createElement, link = makeLink(), settings = { units: 'metric' }; Object.assign(globalThis, { SKY_LINK_LATE: late }); try { await link.open(); } finally { delete globalThis.SKY_LINK_LATE; }
  const audio = { ctx: {}, airBus: 1, bedGain: (...a) => said.push(a), play() {}, tick() {} }, g = tunnelPage({ link, audio, settings, analytics: { capture: (k, p) => captured.push(p) }, canvas: S, leave() {} }); let t = null, due = null; const cross = () => { document.createElement = (k) => (k === 'div' ? P.root : create(k)); try { g.tell(); link.frame(); g.draw(); } finally { document.createElement = create; } };
  link.way.shelf.frame = () => { if (due != null) t.frame(due); due = null; }; t = new WindTunnel({ way: link.way, tier, render: (scene, cam) => cam.updateMatrixWorld(), track: {}, collectGpu: () => ({ geo: [], tex: [] }) }); const done = t.open(JSON.parse(JSON.stringify(design))); await done; for (let i = 0; i < (late ? 20 : 1); i++) cross(); made.push(t); t.camera.updateMatrixWorld(); said.length = 0;
  return { t: Object.create(t, { frame: { value: (dt) => { due = dt; cross(); } }, exit: { value: (why) => g.note(why) } }), P, S, said, captured, settings };
}
async function open(Class, design, tier, made) {
  const P = page(), S = surface(), said = [], captured = [], create = document.createElement;
  const audio = { ctx: {}, airBus: 1, bedGain: (...a) => said.push(a), play() {}, tick() {} }, settings = { units: 'metric' };
  const t = new Class({ renderer: { domElement: S }, tier, render: (scene, cam) => cam.updateMatrixWorld(), audio, settings, analytics: { capture: (k, p) => captured.push(p) }, track: {}, collectGpu: () => ({ geo: [], tex: [] }) });
  document.createElement = (k) => (k === 'div' ? P.root : create(k));
  try { await t.open(JSON.parse(JSON.stringify(design))); } finally { document.createElement = create; }
  made.push(t); t.camera.updateMatrixWorld(); // (the old one's first frame placed its labels by a camera not yet drawn with: behind the opening screen)
  return { t, P, S, said, captured, settings };
}

// a canvas as it was last drawn (from its last wiping on)
const last = (L) => L.slice(Math.max(0, L.findLastIndex((a) => a[0] === 'clearRect')));
// everything there is to see of one
function seen({ t, P, said }) {
  const o = {};
  for (const [k, e] of Object.entries(P.all)) { o[k] = { text: e.textContent, html: e.innerHTML, cls: e.className, style: { ...e.style }, value: +e.value, off: e.disabled, on: [...e.classes].join(), drawn: last(e.drawn.splice(0)) }; }
  const c = t.camera; o.camera = [...c.position.toArray(), ...c.quaternion.toArray()];
  const n = t.room && t.K.n; if (n) { o.arrows = [0, 1, 2, 3].map((i) => { const a = n.arrow.subarray(i * 12, i * 12 + 12); return a[0] ? [[a[8], Y0, 0], [...a.subarray(1, 5)], [1, a[5], 1], a[6], a[7]] : 'hidden'; }); o.room = [n.fanAt[0], ...n.needle]; } else { o.arrows = Object.values(t.arrows).map((a) => (a.g.visible ? [a.g.position.toArray(), a.g.quaternion.toArray(), a.s.scale.toArray(), a.h.position.y, a.h.scale.x] : 'hidden'));
  o.room = [t.set.fan.rotation.z, ...t.set.dials.map((d) => d.rotation.z)]; }
  o.forces = [t.F.toArray(), t.T.toArray(), t.Fw.toArray(), (t.model || t.ac.root).quaternion.toArray(), t.mach, t.stalled, t.stallAt ?? null];
  o.curve = [...t.curve].sort((a, b) => a[0] - b[0]);
  o.governor = [t.perf.frac, t.perf.ema, t.perf.n || 0, t.perf.msSum, t.perf.worst];
  o.swing = [t.st.aoa, t.st.beta, t.st.V, !!t.sweep, !!t.st.pivot];
  o.said = said.splice(0).map((a) => a.map((v) => (typeof v === 'number' ? Math.fround(v) : v)));
  return o;
}
// the first way b isn't a ('' : it is), numbers in words too
const NUM = /-?\d+(\.\d+)?(e-?\d+)?/g;
function apart(a, b, at, W) {
  if (typeof a === 'number' && typeof b === 'number') { const scale = Math.max(1, Math.abs(a), /forces/.test(at) ? W : 0); return Math.abs(a - b) <= 1e-9 * scale || Object.is(a, b) ? '' : `${at}: ${b}, not ${a}`; }
  if (typeof a === 'string' && typeof b === 'string') { const zero = (s) => s.replace(/[+-]0\.0°/g, '0.0°'); if (zero(a) === zero(b)) return ''; /* (a symmetric vehicle's sideslip of 1e-19, either side of nothing) */ const x = a.match(NUM), y = b.match(NUM); if (x && y && x.length === y.length && a.replace(NUM, '#') === b.replace(NUM, '#') && x.every((v, i) => Math.abs(v - y[i]) <= 1e-7 * Math.max(1, Math.abs(v)))) return ''; return `${at}: "${b}", not "${a}"`; }
  if (a && b && typeof a === 'object' && typeof b === 'object') { const ka = Object.keys(a), kb = Object.keys(b); if (ka.length !== kb.length) return `${at}: ${kb.length} of them, not ${ka.length} (${JSON.stringify(b).slice(0, 200)} / ${JSON.stringify(a).slice(0, 200)})`; for (const k of ka) { const d = apart(a[k], b[k], `${at}.${k}`, W); if (d) return d; } return ''; }
  return a === b ? '' : `${at}: ${b}, not ${a}`;
}

export async function runCase(c, { presets }) {
  const design = presets.find((p) => p.name === (c.plane || c.id)), tier = 'low', R = mulberry32(11), made = [], clock = performance.now.bind(performance), random = Math.random;
  let now = 1000, bad = '', frames = 0, stalls = 0, swung = 0, sweeps = 0, hid = 0, labels = 0, fewer = 0; const tips = new Set();
  performance.now = () => now;
  try {
    const A = await open(Was, design, tier, made), B = await openNew(design, tier, made, c.late || 0), both = [A, B];
    for (const s of both) { s.P.q('[data-pivot]').textContent = '🔓 Free pivot'; s.P.q('[data-nudge]').disabled = true; } /* (as the HTML has them) */
    const rake = (s) => { const m = []; if (s.t.room) { const { attributes: A } = s.t.room.pieces.find((q) => q.metal === 0.9).g; return [A.position.array, A.normal.array]; } s.t.scene.traverse((o) => { if (o.isMesh && o.material.metalness === 0.9 && o.geometry.type === 'BufferGeometry' && o.parent?.parent === s.t.scene) m.push(o.geometry.attributes.position.array, o.geometry.attributes.normal.array); }); return m; };
    { const a = rake(A), b = rake(B); if (!a.length) bad ||= 'no rake'; bad ||= apart(a, b, 'rake', 1); }
    bad ||= apart([A.t.scaleN, A.t.st.V, A.t.st.aoa, A.t.piv.th, A.P.q('input[data-k="V"]').sel, A.P.root.innerHTML.replace(/value="[^"]*"/g, '')], [B.t.scaleN, B.t.st.V, B.t.st.aoa, B.t.piv.th, B.P.q('input[data-k="V"]').sel, B.P.root.innerHTML.replace(/value="[^"]*"/g, '')], 'opening', 1);
    // (the old one's smoke isn't traced here: shedk.js holds that; it only says how many lines are drawn)
    { const N = A.t.flow.active; let share = 1; A.t.flow = { span: A.t.flow.span, setState() {}, update() {}, setMode() {}, dispose() {}, setActive: (s) => { share = s; }, get active() { return Math.min(N, Math.max(8, Math.round(N * share))); } }; }
    const W = A.t.ac.mass * 9.81;
    const frame = (dt) => {
      now += dt * 1000; frames++; for (const s of both) s.t.frame(dt);
      const a = seen(A), b = seen(B);
      const d = apart(a, b, 'page', W); if (d) bad ||= `frame ${frames}, ${A.t.st.V.toFixed(1)} m/s, ${A.t.st.aoa} deg, dt ${dt}: ${d}`;
      if (A.t.stalled) stalls++; if (A.t.st.pivot) swung += Math.abs(A.t.piv.thd); if (A.t.sweep) sweeps++; if (a.arrows.includes('hidden')) hid++; if (a['ui [data-lab="lift"]']?.style.display === '') labels++; if (A.t.perf.frac < 1) fewer++; for (const li of (a['ui .wt-tips']?.html || '').match(/<li.*?<\/li>/g) || []) tips.add(li.replace(NUM, '#'));
      if (!d) Object.assign(B.t.piv, { th: A.t.piv.th, ps: A.t.piv.ps, thd: A.t.piv.thd, psd: A.t.piv.psd }); // (a swing's own growth of a last bit)
    };
    const run = (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) frame(typeof dt === 'function' ? dt(i) : dt); };
    /* three frames late: what the page says once each thing pressed has come and gone, all that isn't of the way there (the chart and the tips' first words) */
    const late = () => {
      const say = (s) => Object.fromEntries(Object.entries(s.P.all).filter(([k]) => /data-(v|g|lab|air|mode|flaps|pivot|sweep|nudge)|wt-(stall|boom|legend)/.test(k)).map(([k, e]) => [k, [e.textContent, e.className, [...e.classes].join(), e.style.display ?? '', e.disabled]])); let n = 0;
      const calm = () => { for (let i = 0; i < 30; i++) { now += 33; for (const s of both) s.t.frame(1 / 30); } n++; const d = apart(say(A), say(B), 'page', 1); if (d) bad ||= `after ${n} things: ${d}`; }; calm();
      for (let i = 0; i < 12; i++) { slide('V', 60 + i * 80); slide('aoa', (i * 5) % 40 - 8); if (i % 3 === 0) slide('beta', i - 5); if (i % 4 === 1) slide('elev', 0.3); click(`[data-flaps="${i % 4}"]`); click(`[data-mode="${i % 3}"]`); if (i === 6) click('[data-air="arcade"]'); if (i === 8) click('[data-zero="beta"]'); calm(); }
      click('[data-pivot]'); click('[data-pivot]'); calm(); click('[data-sweep]'); for (let i = 0; i < 260; i++) { now += 33; for (const s of both) s.t.frame(1 / 30); } calm(); return { name: 'three frames late: the page says the same', ok: !bad && n === 15, why: bad || `${n}` };
    };
    const slide = (k, v) => both.forEach((s) => { const e = s.P.q(`input[data-k="${k}"]`); e.value = v; e.fire('input'); });
    const click = (sel) => { const r = R(), r2 = R(); both.forEach((s) => { let i = 0; Math.random = () => [r, r2][i++ % 2]; s.P.q(sel).fire('click'); Math.random = random; }); };
    const held = (k, on) => both.forEach((s) => s.P.q(`input[data-k="${k}"]`).fire(on ? 'pointerdown' : 'pointerup'));
    const touch = (type, id, x, y, more = {}) => both.forEach((s) => s.S.fire(type, { pointerId: id, pointerType: 'mouse', button: 0, clientX: x, clientY: y, pageX: x, pageY: y, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault() {}, ...more }));
    if (c.late) return [late()]; run(8);
    // ---- fixed angles, speeds, controls, flaps, air and smoke
    for (let i = 0; i < 30; i++) {
      slide('V', [40, 200, 420, 560, 700, 830, 930, 1000, 0, 300][i % 10] + Math.round(R() * 20) % 20 * (i % 10 !== 7)); slide('aoa', Math.round((-10 + R() * 45) * 2) / 2); if (i % 3 === 0) slide('beta', Math.round((-25 + R() * 50) * 2) / 2);
      if (i % 4 === 1) slide('elev', Math.round((R() * 2 - 1) * 20) / 20); if (i % 4 === 2) slide('ail', Math.round((R() * 2 - 1) * 20) / 20); if (i % 4 === 3) slide('rud', Math.round((R() * 2 - 1) * 20) / 20);
      if (i % 5 === 0) click(`[data-flaps="${(i / 5) % 4}"]`); if (i % 7 === 3) click(`[data-air="${['pilot', 'arcade', 'sim'][((i - 3) / 7) % 3]}"]`); if (i % 6 === 2) click(`[data-mode="${(i % 3) % 3}"]`);
      if (i % 9 === 8) click(`[data-zero="${['beta', 'elev', 'ail', 'rud'][(i - 8) / 9 % 4]}"]`);
      run(6, i % 2 ? 1 / 30 : 0.09);
    }
    click('[data-air="sim"]'); slide('V', 520); slide('elev', 0); slide('ail', 0); slide('rud', 0); slide('beta', 0); click('[data-flaps="0"]'); run(8);
    // a slider being dragged: moved every frame, the analysis a few times a second
    for (let i = 0; i < 30; i++) { slide('V', 300 + i * 22); slide('elev', (i % 9) / 10); run(1, [0.06, 0.055, 0.065][i % 3]); } slide('elev', 0); run(6);
    // ---- the sweep, whole
    click('[data-sweep]'); run(230, 1 / 30); if (A.t.sweep) bad ||= 'the sweep never ended'; run(6);
    click('[data-sweep]'); run(20, 0.09); slide('aoa', 6); run(6); click('[data-sweep]'); run(12, 0.09); click('[data-clear]'); run(12, 0.09);
    // ---- free on the pivot: nudged, held, let go, the sting locked
    slide('aoa', 14); click('[data-pivot]'); run(60); click('[data-nudge]'); run(40, (i) => [1 / 60, 1 / 30, 0.09][i % 3]);
    held('aoa', true); slide('aoa', -6); run(6); held('aoa', false); run(30); held('beta', true); slide('beta', 12); run(5); held('beta', false); click('[data-zero="beta"]'); run(20);
    slide('V', 800); click('[data-nudge]'); run(30, 1 / 60); click('[data-air="arcade"]'); run(12); click('[data-air="sim"]'); click('[data-sweep]'); run(20); click('[data-pivot]'); click('[data-pivot]'); run(10); click('[data-pivot]'); run(6);
    // ---- the camera: the mouse's turn, shift and zoom, the wheel, one finger and two
    const drag = (button, more = {}) => { touch('pointerdown', 1, 400, 300, { button, ...more }); for (let i = 1; i <= 5; i++) { touch('pointermove', 1, 400 + i * 31, 300 + i * (i % 2 ? 17 : -40), { button, ...more }); if (i % 2) run(1); } touch('pointerup', 1, 555, 385, { button }); run(4); };
    drag(0); drag(2); drag(1); drag(0, { shiftKey: true }); drag(2, { ctrlKey: true });
    for (const [deltaY, deltaMode, ctrlKey] of [[240, 0, false], [-600, 0, false], [3, 1, false], [-4, 0, true], [30000, 0, false], [-90000, 0, false]]) { touch('wheel', 0, 0, 0, { deltaY, deltaMode, ctrlKey }); run(3); }
    const F = { pointerType: 'touch' }; touch('pointerdown', 5, 300, 300, F); touch('pointermove', 5, 340, 290, F); run(2); touch('pointerdown', 6, 600, 320, F); for (let i = 1; i <= 4; i++) { touch('pointermove', 5, 340 - i * 20, 290 + i * 9, F); touch('pointermove', 6, 600 + i * 33, 320 + i * 4, F); run(1); }
    touch('pointerup', 6, 732, 336, F); touch('pointermove', 5, 200, 380, F); run(3); touch('pointerup', 5, 200, 380, F); run(30);
    for (let i = 0; i < 4; i++) { drag(0); drag(0); } // (turned right over, to the floor and the walls)
    // ---- very short and very long frames, and a machine that struggles and then doesn't
    run(12, (i) => [0.001, 0.2, 0.5, 1.4, 0.0005, 0.099][i % 6]); click('[data-sweep]'); run(8, (i) => [0.5, 0.001][i % 2]); slide('aoa', 4);
    run(110, 0.04); run(400, 1 / 60); slide('V', 0); run(8); slide('aoa', -10); slide('V', 450); run(8);
    for (const s of both) { s.t.exit('back'); }
    for (const s of both) for (const p of s.captured) if (p.stall_deg != null) p.stall_deg = +p.stall_deg.toFixed(2);
    bad ||= apart(A.captured, B.captured, 'logged', 1);
    if (A.captured.length !== 1) bad ||= `logged ${A.captured.length} times`;
  } finally { performance.now = clock; Math.random = random; for (const t of made) t.dispose(); }
  // (only the planes' wings stall in this script)
  const wings = ['Kestrel', 'Viper', 'Albatross'].includes(c.id), why = bad || ((stalls || !wings) && sweeps > 150 && swung > 1 && labels > 100 && fewer > 20 && tips.size >= 4 ? '' : `not all of it was reached: ${stalls} stalled, ${sweeps} sweeping, swung ${swung.toFixed(1)}, ${labels} labels, ${fewer} with fewer lines, ${tips.size} tips`);
  return [{ name: `${c.id}: the tunnel as it was`, ok: !why, why: why || `${frames} frames, ${stalls} stalled, ${tips.size} tips, ${hid} with an arrow gone` }];
}

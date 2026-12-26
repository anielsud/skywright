// Node suite: a building session (kern/yard.h, border/hangar.h; src/yard.js, page/hangarPage.js, hangar.js) against the JavaScript it was (tools/test/ref/hangar.js with ref/hangarPage.js): the hangar's real
// screen (index.html, miniDom.js) worked by the same person at both: parts pressed, dragged, typed, put on, held buttons and sliders, every edit mirrored and not, steps back to the first and forward to the
// last, saved, loaded, shared, left for a flight and come back to. Compared: the whole design as text, what's chosen, the camera, every panel's HTML, what's stored in the browser, letter for letter, what was heard
// and counted. After every frame; and with the link three frames late (SKY_LINK_LATE), once each thing done has come to rest. Then the view every stock vehicle's picture is taken from (kern/thumb.h).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { Hangar } from '../../src/hangar.js';
import { Yard } from '../../src/yard.js';
import { makeLink } from '../../src/link.js';
import { hangarPage } from '../../src/page/hangarPage.js';
import { ui } from '../../src/page/ui.js';
import { Studio, initThumbs } from '../../src/thumbs.js';
import { Built } from '../../src/built.js';
import { Shop } from '../../src/shop.js';
import { encodeDesign } from '../../src/design.js';
import { mulberry32 } from '../../src/noise.js';
import * as was from './ref/hangar.js';
import { hangarPage as pageWas } from './ref/hangarPage.js';
import { Studio as StudioWas } from './ref/thumbs.js';
import { makePage } from './miniDom.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), KINDS = ['Kestrel', 'Dune Buggy', 'Speedboat', 'Rocket', 'Dragonfly'];
export const nodeSuite = { files: ['kern/yard.h', 'kern/border/hangar.h', 'kern/hangar.h', 'kern/orbit.h', 'kern/bench.h', 'kern/thumb.h', 'src/yard.js', 'src/benchWords.js', 'src/link.js', 'src/linkLate.js', 'src/hangar.js', 'src/hangarK.js', 'src/bench.js', 'src/controlCheck.js', 'src/thumbs.js', 'src/page/hangarPage.js', 'src/page/ui.js', 'src/buildStats.js', 'index.html', 'tools/test/yardk.js', 'tools/test/miniDom.js', 'tools/test/onBench.js', 'tools/test/ref/hangar.js', 'tools/test/ref/hangarPage.js', 'tools/test/ref/thumbs.js'] };
export const cases = () => [...KINDS.flatMap((id, i) => [0, 3].map((late) => ({ id: `${id}, ${late} frames late`, key: id, late, seed: 21 + i, cost: late ? 14 : 5 }))), { id: 'pictures', cost: 4 }];

const W = 1100, HT = 700, LEFT = 12, UPPER = 8, PANELS = ['#cats', '#part-list', '#sel-panel', '#stats', '#sym-seg', '#btn-bal', '#btn-fly', '#btn-tunnel', '#placing-bar', '#modal-root'], clampd = (v, a, b) => Math.max(a, Math.min(b, v));
const real = Object.fromEntries(['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'document', 'window', 'localStorage', 'fetch', 'SKY_LINK_LATE'].map((k) => [k, globalThis[k]])), realNow = performance.now, realRandom = Math.random, hint = ui.hint, light = Shop.prototype.light, rest = () => new Promise((r) => setImmediate(r));

// a browser with the hangar's screen open: its clock, its timers, its storage
async function open(old, first, presets, late) {
  let clock = 5000, no = 0, timers = [], frames = []; const page = makePage(readFileSync(`${REPO}index.html`, 'utf8')), win = { on: {} }, store = new Map([['skywright.current', JSON.stringify(first)], ['skywright.flight', '{"time":15}']]), heard = [], listen = (k, f) => (win.on[k] ||= []).push(f);
  performance.now = () => clock; Math.random = mulberry32(3); Shop.prototype.light = () => {}; /* (the light in its cabins, half of a build's work, is nothing asked about here) */ was.TIMERS.L = [];
  const el = { on: {}, style: {}, clientWidth: W, clientHeight: HT, width: W, height: HT, addEventListener(k, f) { (this.on[k] ||= []).push(f); }, removeEventListener(k, f) { this.on[k] = (this.on[k] || []).filter((g) => g !== f); }, setPointerCapture() {}, releasePointerCapture() {}, getBoundingClientRect: () => ({ left: LEFT, top: UPPER, width: W, height: HT }) }; el.getRootNode = () => globalThis.document;
  const set = (o) => { for (const k in o) globalThis[k] = o[k]; }; const L = makeLink(); let H, Y = null;
  const LS = { get(k, d) { const v = store.get(`skywright.${k}`); return v ? JSON.parse(v) : d; }, set(k, v) { store.set(`skywright.${k}`, JSON.stringify(v)); } }, audio = { play: (n) => heard.push(`sound ${n}`), tick: (n, v) => heard.push(`tick ${n} ${v?.toFixed(6) ?? ''}`), init() {}, music() {} };
  set({ SKY_LINK_LATE: late }); if (!old) { H = new Hangar({ domElement: el }); await L.open(); } // (its door opened by the real clock)
  const after = (every) => (f, ms = 0) => { timers.push({ no: ++no, at: clock + ms, f, every: every ? ms : 0 }); return no; }, stop = (n) => { timers = timers.filter((t) => t.no !== n); };
  set({ setTimeout: after(false), setInterval: after(true), clearTimeout: stop, clearInterval: stop, requestAnimationFrame: (f) => frames.push(f), window: { addEventListener: listen }, document: { ...real.document, body: page.querySelector('body'), querySelector: (s) => page.querySelector(s), querySelectorAll: (s) => page.querySelectorAll(s), addEventListener: listen, removeEventListener() {} },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) }, fetch: (u, ...a) => (String(u).startsWith('assets/thumbs/') ? new Promise(() => {}) : real.fetch(u, ...a)) });
  const stands = globalThis.addEventListener; globalThis.addEventListener = listen; if (old) H = new was.Hangar({ domElement: el }, ui, audio); else Y = new Yard(el, L); globalThis.addEventListener = stands; ui.hint = (t) => heard.push(`hint ${t}`); H.env.loadTextures = H.env.loadProps = () => {}; const hold = Y || H, over = () => { if (Y) { Y.poll(); L.frame(); Y.seen(); } };
  const P = (old ? pageWas : hangarPage)({ hangar: hold, LS, settings: { units: 'metric' }, isTouch: false, audio, analytics: { capture: (n, p) => heard.push(`${n} ${JSON.stringify(p)}`) }, presets, thumbs: () => ({}), state: () => 'hangar', flightModal: () => heard.push('flight'), settingsModal() {}, helpModal() {}, openTunnel: () => heard.push('tunnel') });
  const tick = async () => {
    for (const t of [...timers].sort((a, b) => a.at - b.at)) while (timers.includes(t) && t.at <= clock) { if (t.every) t.at += t.every; else stop(t.no); t.f(); if (!t.every) break; }
    was.TIMERS.run(); over(); for (const f of frames.splice(0)) f(clock); H.update(1 / 60); H.camera.updateMatrixWorld(); await rest(); clock += 1000 / 60; // (what's pressed is heard at the time it was: a build due so long after it is due in the same frame at both)
  };
  // (main.js openLink, boot)
  if (Y) { H.open(L.way); Y.open(LS.get('flight', {}).time); over(); } H.resize(W, HT); H.setQuality('low'); hold.load(first); if (Y) { over(); while (!Y.settled) { await rest(); over(); } } P.buildPalette(); P.renderInspector(); H.activate(true, { rebuild: false });
  // (a ray right along an edge meets it or not by its last figure: both are given it rounded alike, as in hangark.js, which compares the rays themselves)
  const round = (v) => v.set(...v.toArray().map((x) => Math.round(x * 1e9) / 1e9)), rounded = (B) => { const m = B?.meets; if (B) B.meets = (r) => m.call(B, new THREE.Ray(round(r.origin.clone()), round(r.direction.clone()))); return B; }; let built = rounded(H.built); Object.defineProperty(H, 'built', { get: () => built, set(B) { built = rounded(B); } });
  const at = (e) => (e.x === undefined ? e : { ...e, clientX: e.x + LEFT, clientY: e.y + UPPER, pageX: e.x + LEFT, pageY: e.y + UPPER });
  return { old, H, hold, page, store, heard, tick, P, el: (s) => { const e = page.querySelector(s); if (!e) throw new Error(`${s} isn't there`); return e; }, press(s) { const e = this.el(s); if (!e.disabled) e.fire('click'); }, has: (s) => !!page.querySelector(s),
    point: (k, e) => { for (const f of [...(el.on[k] || [])]) f({ pointerId: 1, pointerType: 'mouse', button: 0, ctrlKey: false, metaKey: false, shiftKey: false, deltaMode: 0, preventDefault() {}, ...at(e) }); },
    key: (k, down = true, o = {}) => { for (const f of [...(win.on[down ? 'keydown' : 'keyup'] || [])]) f({ key: k, target: { tagName: 'BODY' }, metaKey: false, ctrlKey: false, shiftKey: false, preventDefault() {}, ...o }); },
    async end() { this.hold.onChange = () => {}; H.activate(false); for (const o of H.spent || []) o.B.end(); H.built?.end(); await rest(); set(real); ui.hint = hint; Shop.prototype.light = light; performance.now = realNow; Math.random = realRandom; } };
}
let last = {};
const same = (k, v) => (last[k] === v ? last[k] : (last[k] = v)); // (one string for all the frames that have it)
// rest: long enough after the last thing done for the vehicle to be built whole again: how high it stands, how much of it there is and how near the camera sees, too
function seen(S, rest) {
  const { hold: D, H } = S, c = H.camera; return { design: same('design', JSON.stringify(D.design)), chosen: [D.sel, D.symMode, D.placing, D.canUndo, D.canRedo, D.showBalance].join(), cam: [...c.position.toArray(), ...c.quaternion.toArray()], lens: rest ? [c.near] : [], sums: same('sums', JSON.stringify(D.stats)), ...Object.fromEntries(PANELS.map((s) => { const e = S.page.querySelector(s); return [s, same(s, e.hidden ? 'hidden' : e.outerHTML)]; })), name: S.page.querySelector('#plane-name').value,
    stored: same('stored', JSON.stringify([...S.store].filter(([k]) => k !== 'skywright.postures'))), stands: rest ? [...H.designGroup.position.toArray(), H.built?.parts.length ?? 0] : [], heard: S.heard.splice(0).join('\n') };
}

// ---- a session: things done, each told apart by a name; between two of them, frames
function* session(S, seed) {
  const R = mulberry32(seed), n = (k) => Math.floor(R() * k), at = new THREE.Vector3(), D = S.hold, part = (i) => { S.H.designGroup.localToWorld(at.fromArray(D.design.parts[i % D.design.parts.length].pos)).project(S.H.camera); return { x: clampd((at.x + 1) / 2 * W, 4, W - 4), y: clampd((1 - at.y) / 2 * HT, 4, HT - 4) }; };
  const tap = (p) => { S.point('pointermove', p); S.point('pointerdown', p); S.point('pointerup', p); }, hold = function* (s, frames) { const b = S.el(s); b.fire('pointerdown', { pointerId: 9 }); yield* wait(frames); b.fire('pointerup', { pointerId: 9 }); }, wait = function* (k) { for (let i = 0; i < k; i++) yield 'wait'; };
  const choose = function* () { for (let k = 0; k < 12 && D.sel <= 0; k++) { tap(part(1 + n(D.design.parts.length))); yield 'tap a part'; } if (D.sel < 0) { tap(part(0)); yield 'tap the first'; } };
  const put = function* (id) { let cat = ''; for (const b of S.page.querySelectorAll('[data-cat]').map((b) => b.dataset.cat)) { S.press(`[data-cat="${b}"]`); if (S.has(`.part-card[data-id="${id}"]`)) { cat = b; break; } } if (!cat) throw new Error(`no ${id} in the palette`); S.press(`.part-card[data-id="${id}"]`); yield `take ${id}`; for (let i = 0; i < 4; i++) { S.point('pointermove', part(n(9))); yield 'over it'; } for (let i = 0; i < 9 && D.placing; i++) { tap(part(n(20))); yield 'put it on'; } };
  yield* wait(5);
  for (const sym of [2, 0, ...(D.design.vertical ? [4, 3] : []), 2]) {
    S.press(`[data-sym="${sym}"]`); yield `symmetry ${sym}`; yield* choose(); if (D.sel < 0) throw new Error('nothing to choose');
    for (const b of S.page.querySelectorAll('[data-nudge]').map((q) => q.dataset.nudge)) if (R() < 0.6) { yield* hold(`[data-nudge="${b}"]`, R() < 0.3 ? 30 + n(40) : 3); yield `nudge ${b}`; }
    for (const b of S.page.querySelectorAll('[data-align]').map((q) => q.dataset.align)) { S.press(`[data-align="${b}"]`); yield `line up ${b}`; }
    for (const k of S.page.querySelectorAll('[data-ctl]').map((q) => q.dataset.ctl)) { const s = `[data-ctl="${k}"]`, r = S.el(s), a = +r.min, b = Math.min(+r.max, a > 10 ? 1e9 : 2); for (let i = 0; i < 5; i++) { r.value = (a + (b - a) * R()).toFixed(2); r.fire('input'); if (i !== 2) yield 'wait'; } r.fire('change'); yield `slide ${k}`; for (const d of [-1, 1]) { yield* hold(`[data-fine="${k},${d}"]`, d < 0 ? 2 : 40); yield `fine ${k} ${d}`; } }
    { const r = S.el('[data-ctl]'); for (const v of ['1.10', '1.35', '1.20']) { r.value = v; r.fire('input'); } r.fire('change'); S.press('#btn-undo'); yield 'slide and undo at once'; S.press('#btn-redo'); yield 'redone'; yield* choose(); }
    S.press('[data-reset]'); yield 'straighten'; S.press('[data-flip]'); yield 'flip'; S.press(`[data-c="${S.page.querySelectorAll('[data-c]')[n(8)].dataset.c}"]`); yield 'paint';
    yield* put('e_piston'); tap({ x: 3, y: 3 }); yield 'tap nothing'; yield* choose(); if (D.sel > 0) { if (R() < 0.5) S.press('[data-del]'); else S.key('Delete'); yield 'remove'; }
  }
  for (let i = 0; i < 400 && D.canUndo; i++) { if (i % 5) S.press('#btn-undo'); else S.key('z', true, { metaKey: true }); yield 'undo'; } for (let i = 0; i < 400 && D.canRedo; i++) { if (i % 5) S.press('#btn-redo'); else S.key('z', true, { ctrlKey: true, shiftKey: true }); yield 'redo'; }
  // put down again, or nowhere
  S.press(`.part-card[data-id="${S.page.querySelectorAll('.part-card')[0].dataset.id}"]`); yield 'take'; tap({ x: 3, y: 3 }); yield 'missed'; S.press('#placing-bar button'); yield 'put down'; S.press('.part-card'); yield 'take'; S.key('Escape'); yield 'escape'; S.press('.part-card'); yield 'take'; S.press('.part-card'); yield 'press it again';
  // looked at from all round
  const p = { x: 500, y: 300 }; S.point('pointerdown', p); for (let i = 0; i < 6; i++) { p.x += 30; p.y += 4; S.point('pointermove', p); yield 'wait'; } S.point('pointerup', p); yield 'turn it'; for (const d of [200, -300, 150]) { S.point('wheel', { ...p, deltaY: d }); yield 'wheel'; } S.point('pointerdown', { ...p, button: 2 }); S.point('pointermove', { ...p, x: p.x + 40, button: 2 }); S.point('pointerup', { ...p, x: p.x + 40, button: 2 }); yield 'move across'; S.press('#btn-frame'); yield 'framed';
  S.key('ArrowUp'); S.key('q'); yield* wait(20); S.key('ArrowUp', false); S.key('q', false); S.key('f'); S.key('f', false); yield 'control check'; for (let i = 0; i < 2; i++) { S.press('#btn-bal'); yield 'balance dots'; }
  // kept, and another taken
  const name = S.el('#plane-name'), type = (t) => { name.value = t; name.fire('input'); }; type('Zo'); type('Zoë’s “5” '); yield 'typed'; S.press('#btn-save'); yield 'saved'; const code = encodeDesign(D.design); S.press('#btn-planes'); yield 'vehicles'; if (D.design.vertical) { S.press('[data-sym="4"]'); yield 'four round it'; } S.press('[data-load="preset:2"]'); yield 'a stock one'; /* (a plane: four round it is no more) */ S.press('#btn-save'); yield 'saved'; S.press('#btn-planes'); yield 'vehicles'; S.press('[data-load="mine:0"]'); yield 'its own again'; yield* choose(); S.press('[data-flip]'); type('Zoë’s “5”'); S.press('#btn-save'); yield 'saved over';
  S.press('#btn-planes'); yield 'vehicles'; S.press('[data-delp="1"]'); yield 'one deleted'; S.el('#import-code').value = 'nothing like it'; S.press('#import-btn'); yield 'no code'; S.el('#import-code').value = code; S.press('#import-btn'); yield 'a code';
  S.press('#btn-tunnel'); S.press('#btn-fly'); yield 'flown'; S.H.activate(false); tap(part(0)); yield* wait(12); tap(part(0)); S.key('q'); yield* wait(12); S.H.activate(true); yield 'back';
  S.press('#btn-planes'); yield 'vehicles'; S.press('[data-new]'); yield 'a blank sheet'; S.press('.part-card'); yield 'its first part'; tap(part(0)); yield 'chosen'; S.press('[data-del]'); yield 'all gone'; S.press('#btn-undo'); yield 'back again'; yield* wait(30);
}
const LOOKS = new Set(['turn it', 'wheel', 'move across', 'framed', 'typed']);
async function played(old, first, presets, seed, late) {
  last = {}; const S = await open(old, structuredClone(first), presets, old ? 0 : late), out = []; const now = (what, rest = true) => out.push({ what, ...seen(S, rest) }); let k = 0;
  try { await S.tick(); now('opened'); for (const what of session(S, seed)) { await S.tick(); if (!late) now(what); else if (what !== 'wait') { const rest = LOOKS.has(what) || ++k % 12 === 0; for (let i = LOOKS.has(what) ? 400 : rest ? 36 : 16; i > 0; i--) await S.tick(); now(what, rest); } } } finally { await S.end(); } return out;
}
const near = (a, b, e) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e * Math.max(1, Math.abs(v)));
// the same text, letter for letter; of one that's shown standing, its numbers to the last figure or so (the way it stands was a turn of three's, and is now the hangar's own: they part in the seventeenth)
const NUM = /[-+]?\d+\.\d+(?:e-?\d+)?/g, alike = (a, b, up) => a === b || (up && a.replace(NUM, '#') === b.replace(NUM, '#') && near((a.match(NUM) || []).map(Number), (b.match(NUM) || []).map(Number), 1e-14));
const first = (x, y) => { let i = 0; while (i < x.length && x[i] === y[i]) i++; return `…${y.slice(Math.max(0, i - 60), i + 60)}…, not …${x.slice(Math.max(0, i - 60), i + 60)}…`; };
export async function runCase(c, { presets }) {
  if (c.id === 'pictures') return pictures(presets); initThumbs({ picture: async () => null, renderer: null }); const design = presets.find((p) => p.name === c.key); if (!design) throw new Error(`no ${c.key}`);
  const A = await played(true, design, presets, c.seed, c.late), B = await played(false, design, presets, c.seed, c.late), did = {}; let why = '';
  for (let i = 0; i < Math.min(A.length, B.length) && !why; i++) {
    const a = A[i], b = B[i]; did[a.what] = (did[a.what] || 0) + 1; if (a.what !== b.what) { why = `${i}: ${b.what}, not ${a.what}`; break; }
    for (const k in a) if (typeof a[k] === 'string' ? !alike(a[k], b[k], design.vertical) : !near(a[k], b[k], c.late ? 1e-4 : 1e-7)) { why = `${i}, ${a.what}: ${k}: ${typeof a[k] === 'string' ? first(a[k], b[k]) : `${b[k]}, not ${a[k]}`}`; break; }
  }
  if (!why && A.length !== B.length) why = `${Math.min(A.length, B.length)}: ${B.length} moments, not ${A.length}`;
  const all = A.map((a) => a.heard).join('\n'), n = (s) => all.split('\n').filter((t) => t.startsWith(s)).length, want = { designs: new Set(A.map((a) => a.design)).size > 60, undone: did.undo > 40 && did.undo === did.redo, placed: n('sound place') > 1, removed: n('sound remove') > 2, 'lined up': n('sound move') > 5, kept: n('plane_saved') === 3, loaded: n('plane_loaded') === 4, flown: n('flight') === 1 && n('tunnel') === 1 };
  return [{ name: `${c.id}: the same`, ok: !why, why: why || `${A.length} moments` }, { name: `${c.id}: enough was done`, ok: !!why || Object.values(want).every(Boolean), why: `${JSON.stringify(want)} ${JSON.stringify(did)}` }];
}
// ---- the view each stock vehicle's picture is taken from
function pictures(presets) {
  const A = new StudioWas(), B = new Studio(null); let why = '', n = 0; const box = new THREE.Box3(new THREE.Vector3(-1, 0, -2), new THREE.Vector3(1, 3, 1));
  const both = (name, shape, b) => { for (const wide of [4 / 3, 1, 2.2]) { A.cam.aspect = B.cam.aspect = wide; A.frame(shape, b.clone()); B.frame(shape, b.clone()); const v = (s) => [...s.cam.position.toArray(), ...s.cam.quaternion.toArray(), s.cam.near, s.cam.far, ...s.cam.projectionMatrix.elements]; n++; if (!near(v(A), v(B), 1e-9)) why ||= `${name}: ${v(B)}, not ${v(A)}`; } };
  for (const d of presets) { const b = new Built(d, { full: false, crew: false }); try { b.place(); b.root.updateMatrixWorld(true); both(d.name, b.shape(), b.bounds()); } finally { b.end(); } } both('nothing but a box', { n: 0, p: [] }, box);
  return [{ name: 'the view of every picture', ok: !why && n > 60, why: why || `${n} views` }];
}

// Node suite: a building session (kern/yard.h, border/hangar.h; src/yard.js, page/hangarPage.js, hangar.js): the hangar's real
// screen (index.html, miniDom.js) worked by a made-up person: parts pressed, dragged, typed, put on, held buttons and sliders,
// every edit mirrored and not, steps back to the first and forward to the last, saved, loaded, shared, left for a flight and come
// back to. Also with the link three frames late (SKY_LINK_LATE).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { Hangar } from '../../src/hangar.js';
import { Yard } from '../../src/yard.js';
import { makeLink } from '../../src/link.js';
import { hangarPage } from '../../src/page/hangarPage.js';
import { ui } from '../../src/page/ui.js';
import { initThumbs } from '../../src/thumbs.js';
import { Built } from '../../src/built.js';
import { put } from '../../src/worksK.js';
import { uprightStage } from '../../src/launchStand.js';
import { Shop } from '../../src/shop.js';
import { encodeDesign } from '../../src/design.js';
import { mulberry32 } from '../../src/noise.js';
import { makePage } from './miniDom.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), KINDS = ['Kestrel', 'Dune Buggy', 'Speedboat', 'Rocket', 'Dragonfly'];
export const nodeSuite = { files: ['kern/yard.h', 'kern/border/hangar.h', 'kern/hangar.h', 'kern/orbit.h', 'kern/build/solid.h', 'kern/folk.cpp', 'src/launchStand.js', 'src/bikeParts.js', 'src/boatTrailer.js', 'kern/bench.h', 'kern/thumb.h', 'src/yard.js', 'src/benchWords.js', 'src/link.js', 'src/linkLate.js', 'src/hangar.js', 'src/hangarK.js', 'src/bench.js', 'src/controlCheck.js', 'src/thumbs.js', 'src/page/hangarPage.js', 'src/page/ui.js', 'src/buildStats.js', 'index.html', 'tools/test/yardk.js', 'tools/test/miniDom.js', 'tools/test/onBench.js', ] };
export const cases = () => [...KINDS.map((id, i) => ({ id, key: id, late: 0, seed: 21 + i, cost: 3 })), { id: 'Kestrel, 3 frames late', key: 'Kestrel', late: 3, seed: 21, cost: 9 }, { id: 'met', key: '', cost: 3 }];

const W = 1100, HT = 700, LEFT = 12, UPPER = 8, PANELS = ['#cats', '#part-list', '#sel-panel', '#stats', '#sym-seg', '#btn-bal', '#btn-fly', '#btn-tunnel', '#placing-bar', '#modal-root'], clampd = (v, a, b) => Math.max(a, Math.min(b, v));
const real = Object.fromEntries(['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'document', 'window', 'localStorage', 'fetch', 'SKY_LINK_LATE'].map((k) => [k, globalThis[k]])), realNow = performance.now, realRandom = Math.random, hint = ui.hint, light = Shop.prototype.light, rest = () => new Promise((r) => setImmediate(r));

// a browser with the hangar's screen open: its clock, its timers, its storage
async function open(first, presets, late) {
  let clock = 5000, no = 0, timers = [], frames = []; const page = makePage(readFileSync(`${REPO}index.html`, 'utf8')), win = { on: {} }, store = new Map([['skywright.current', JSON.stringify(first)], ['skywright.flight', '{"time":15}']]), heard = [], listen = (k, f) => (win.on[k] ||= []).push(f);
  performance.now = () => clock; Math.random = mulberry32(3); Shop.prototype.light = () => {}; /* (the light in its cabins, half of a build's work, is nothing asked about here) */
  const el = { on: {}, style: {}, clientWidth: W, clientHeight: HT, width: W, height: HT, addEventListener(k, f) { (this.on[k] ||= []).push(f); }, removeEventListener(k, f) { this.on[k] = (this.on[k] || []).filter((g) => g !== f); }, setPointerCapture() {}, releasePointerCapture() {}, getBoundingClientRect: () => ({ left: LEFT, top: UPPER, width: W, height: HT }) }; el.getRootNode = () => globalThis.document;
  const set = (o) => { for (const k in o) globalThis[k] = o[k]; }; const L = makeLink(); let H = null, Y = null;
  const LS = { get(k, d) { const v = store.get(`skywright.${k}`); return v ? JSON.parse(v) : d; }, set(k, v) { store.set(`skywright.${k}`, JSON.stringify(v)); } }, audio = { play: (n) => heard.push(`sound ${n}`), tick: (n, v) => heard.push(`tick ${n} ${v?.toFixed(6) ?? ''}`), init() {}, music() {} };
  set({ SKY_LINK_LATE: late }); H = new Hangar({ domElement: el }); await L.open(); // (its door opened by the real clock)
  const after = (every) => (f, ms = 0) => { timers.push({ no: ++no, at: clock + ms, f, every: every ? ms : 0 }); return no; }, stop = (n) => { timers = timers.filter((t) => t.no !== n); };
  set({ setTimeout: after(false), setInterval: after(true), clearTimeout: stop, clearInterval: stop, requestAnimationFrame: (f) => frames.push(f), window: { addEventListener: listen }, document: { ...real.document, body: page.querySelector('body'), querySelector: (s) => page.querySelector(s), querySelectorAll: (s) => page.querySelectorAll(s), addEventListener: listen, removeEventListener() {} },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) }, fetch: (u, ...a) => (String(u).startsWith('assets/thumbs/') ? new Promise(() => {}) : real.fetch(u, ...a)) });
  const stands = globalThis.addEventListener; globalThis.addEventListener = listen; Y = new Yard(el, L); globalThis.addEventListener = stands; ui.hint = (t) => heard.push(`hint ${t}`); H.env.loadTextures = H.env.loadProps = () => {}; const hold = Y, over = () => { Y.poll(); L.frame(); Y.seen(); };
  const P = hangarPage({ hangar: hold, LS, settings: { units: 'metric' }, isTouch: false, audio, analytics: { capture: (n, p) => heard.push(`${n} ${JSON.stringify(p)}`) }, presets, thumbs: () => ({}), picture: async () => null, state: () => 'hangar', flightModal: () => heard.push('flight'), settingsModal() {}, helpModal() {}, openTunnel: () => heard.push('tunnel') });
  const tick = async () => {
    for (const t of [...timers].sort((a, b) => a.at - b.at)) while (timers.includes(t) && t.at <= clock) { if (t.every) t.at += t.every; else stop(t.no); t.f(); if (!t.every) break; }
    over(); for (const f of frames.splice(0)) f(clock); H.update(1 / 60); H.camera.updateMatrixWorld(); await rest(); clock += 1000 / 60; // (what's pressed is heard at the time it was: a build due so long after it is due in the same frame at both)
  };
  // (main.js openLink, boot)
  H.open(L.way); Y.open(LS.get('flight', {}).time); over(); H.resize(W, HT); H.setQuality('low'); hold.load(first); over(); while (!Y.settled) { await rest(); over(); } P.buildPalette(); P.renderInspector(); H.activate(true, { rebuild: false });
  const at = (e) => (e.x === undefined ? e : { ...e, clientX: e.x + LEFT, clientY: e.y + UPPER, pageX: e.x + LEFT, pageY: e.y + UPPER });
  return { H, hold, page, store, heard, tick, P, el: (s) => { const e = page.querySelector(s); if (!e) throw new Error(`${s} isn't there`); return e; }, press(s) { const e = this.el(s); if (!e.disabled) e.fire('click'); }, has: (s) => !!page.querySelector(s),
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
async function played(first, presets, seed, late) {
  last = {}; const S = await open(structuredClone(first), presets, late), out = []; const now = (what, rest = true) => out.push({ what, ...seen(S, rest) }); let k = 0;
  try { await S.tick(); now('opened'); for (const what of session(S, seed)) { await S.tick(); if (!late) now(what); else if (what !== 'wait') { const rest = LOOKS.has(what) || ++k % 12 === 0; for (let i = LOOKS.has(what) ? 400 : rest ? 36 : 16; i > 0; i--) await S.tick(); now(what, rest); } } } finally { await S.end(); } return out;
}
// every stock vehicle as the session has it: held as high as what it's drawn standing on has it, else on its lowest point; what a finger meets lies on it and in the box round it; its people are met too, and are their seat's part
async function met(presets) {
  const S = await open(structuredClone(presets[0]), presets, 0), K = S.H.K, E = K.E, ask = (what, a = []) => { const p = put(E, Float64Array.from([...a, 0, 0, 0, 0, 0, 0])), of = E.hgAsk(K.p, what, p); return [of, ...new Float64Array(K.mem.buffer, p >>> 0, 6)]; }, bad = [], n = { rays: 0, hits: 0, people: 0, stood: 0 };
  try {
    for (const d of presets) {
      S.hold.load(structuredClone(d)); for (let i = 0; i < 40; i++) await S.tick(); const H = S.H, B = H.built, say = (t) => bad.push(`${d.name}: ${t}`), [, y, up] = ask(2), [, ...b] = ask(1), G = H.designGroup, was = [G.position.clone(), G.rotation.clone()];
      const st = uprightStage(H.design, G, H.stats, { built: B }), low = new THREE.Box3().setFromArray(Array.from(B.shape().p)).min.y; G.position.copy(was[0]); G.rotation.copy(was[1]); G.updateMatrixWorld(true); if (st) n.stood++; if (Math.abs(st ? st.y - y : 0) > 1e-9 || (!st && Math.abs(low + y - 0.02) > 0.002) || (up !== 0) !== !!H.stats.vertical) say(`stands ${y}, ${st?.y ?? -low}`);
      const box = new THREE.Box3(new THREE.Vector3(...b.slice(0, 3)), new THREE.Vector3(...b.slice(3))).expandByScalar(1e-6), c = new THREE.Vector3(), o = new THREE.Vector3(), P = B.shape(), tri = new THREE.Triangle(), q = new THREE.Vector3(), near = (p) => { let m = Infinity; for (let i = 0; i < P.n * 9; i += 9) { tri.a.fromArray(P.p, i); tri.b.fromArray(P.p, i + 3); tri.c.fromArray(P.p, i + 6); m = Math.min(m, tri.closestPointToPoint(p, q).distanceTo(p)); } return m; }, R = mulberry32(5);
      for (let k = 0; k < 12; k++) { G.localToWorld(c.fromArray(H.design.parts[k % H.design.parts.length].pos)); o.set(R() * 40 - 20, 3 + R() * 20, R() * 40 - 20).add(c); const way = c.clone().sub(o).normalize(), [of, ...h] = ask(0, [...o, ...way]); n.rays++; if (!of) continue; n.hits++; const p = new THREE.Vector3(...h.slice(0, 3)), f = new THREE.Vector3(...h.slice(3)); if (of > H.design.parts.length || !box.containsPoint(p) || Math.abs(f.length() - 1) > 1e-9 || p.clone().sub(o).normalize().dot(way) < 1 - 1e-9) say(`a ray meets ${of} at ${h}`); if (!B.crew.some((w) => w.part === of - 1) && near(p) > 2e-3) say(`${near(p)} m off its skin`); }
      for (const w of B.crew) { const e = w.who.eyeNow(new THREE.Vector3()).applyMatrix4(w.root.matrixWorld), face = new THREE.Vector3(0, 0, -1).transformDirection(w.root.matrixWorld); o.copy(e).addScaledVector(face, 0.2); const [of, ...h] = ask(0, [...o, ...face.clone().negate()]); if (of !== w.part + 1 || new THREE.Vector3(...h.slice(0, 3)).distanceTo(e) > 0.2) say(`its ${w.who.kind} isn't met: ${of} at ${h}`); else n.people++; }
    }
  } finally { await S.end(); }
  return [{ name: `every stock vehicle stands right and is met where it is`, ok: !bad.length && n.hits > n.rays * 0.6 && n.people > 8 && n.stood >= 3, why: `${JSON.stringify(n)} ${bad.slice(0, 6).join('; ')}` }];
}
export async function runCase(c, { presets }) {
  if (c.id === 'met') { initThumbs({ picture: async () => null, renderer: null }); return met(presets); }
  initThumbs({ picture: async () => null, renderer: null }); const design = presets.find((p) => p.name === c.key); if (!design) throw new Error(`no ${c.key}`);
  const A = await played(design, presets, c.seed, c.late), did = {}; for (const a of A) did[a.what] = (did[a.what] || 0) + 1;
  // every step back gives the first design again, every step forward the last
  const u = A.findIndex((a) => a.what === 'undo'), r = A.findIndex((a) => a.what === 'redo'), back = u > 0 && r > u && (A[r - 1].design === A[0].design || did.undo === 80), /* (no more than eighty steps are kept) */ forth = u > 0 && r > u && A[r + did.redo - 1].design === A[u - 1].design;
  const all = A.map((a) => a.heard).join('\n'), n = (s) => all.split('\n').filter((t) => t.startsWith(s)).length, want = { designs: new Set(A.map((a) => a.design)).size > 60, undone: did.undo > 40 && did.undo === did.redo, placed: n('sound place') > 1, removed: n('sound remove') > 2, 'lined up': n('sound move') > 5, kept: n('plane_saved') === 3, loaded: n('plane_loaded') === 4, flown: n('flight') === 1 && n('tunnel') === 1 };
  return [{ name: `${c.id}: undone to the first design, redone to the last`, ok: back && forth, why: `${back} ${forth}, ${did.undo} steps` }, { name: `${c.id}: saved, loaded, shared and flown`, ok: Object.values(want).every(Boolean), why: `${JSON.stringify(want)} ${JSON.stringify(did)}` }];
}

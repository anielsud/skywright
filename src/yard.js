// The page's hold on the hangar (the game's side: kern/yard.h, border/hangar.h): what the player does there goes over the link, and here is the newest there is to show of it: the design, what's chosen,
// what it amounts to. The pointer on the canvas, the wheel and the control check's keys are heard here too. A thing done is done when the game says so: onChange() then, and onDid(what) for a sound or a hint.
import { link as theLink } from './link.js';
import { names, number, partOver, partsAt, lookAt } from './benchWords.js';
import { codeIn, codeOut } from './page/share.js';
import { POWER_RANGE, BURN_RANGE } from './page/sizes.js';

const DOWN = 0, MOVE = 1, UP = 2, LOST = 3, DID = ['', 'placed', 'chose', 'missed', 'cut', 'lined', 'level']; // (kern/hangar.h; kern/yard.h Did)
const KEYS = { ArrowDown: 1, s: 1, ArrowUp: 2, w: 2, ArrowRight: 4, d: 4, ArrowLeft: 8, a: 8, e: 16, q: 32, f: 64 }; // (the control check's: kern/bench.h check; f: the flaps)
const PARTS_AT_ONCE = 400, NULL = 1e300; // (a longer design goes over in several; what isn't a number in a design's code: only numbers cross)

export class Yard {
  constructor(canvas, link = theLink) {
    this.link = link; this.canvas = canvas; this.known = false; // (known: a design has come)
    this.design = { name: 'My Vehicle', parts: [] }; this.stats = null; this.sel = -1; this.symMode = 2; this.rounds = false; this.set = { sym: 0, copies: 0 }; this.canUndo = this.canRedo = false; this.placing = null; this.reading = [0, 0, 0, 0, 0, 0]; this.showBalance = true;
    this.onChange = () => {}; this.onDid = () => {}; this.base = null; this.told = 0; this.last = 0; this.waits = []; this.step = null; this.typed = 0; this.down = new Set();
    link.on('hangar.loaded', (n, words) => { this.base = JSON.parse(words || '{}'); if (this.typed) this.base.name = this.design.name; }); // (typed: names sent that haven't come back: the newest typed is the one that stays)
    link.on('hangar.named', (n, name) => { if (this.typed) this.typed--; if (!this.typed) { if (this.base) this.base.name = name; this.design.name = name; } });
    link.on('hangar.design', (...v) => this.came(v)); link.on('hangar.did', (n) => { if (DID[n] === 'placed') this.place(); this.onDid(DID[n]); });
    this.listen();
  }
  // the link's open: what the game has is asked for, and what's the page's told it. hour: of the light
  open(hour) { this.hour(hour); this.send('dots', this.showBalance ? 1 : 0); this.send('again'); }

  // ---- over
  send(what, ...a) { this.flush(); return (this.last = this.link.do(`hangar.${what}`, ...a)); }
  // a step of a drag: only the newest of a frame goes
  slide(...a) { this.step = a; }
  flush() { const s = this.step; if (s) { this.step = null; this.last = this.link.do(...s); } }
  // before the link's frame, and after it
  poll() { this.flush(); }
  seen() { if (this.waits.length && this.settled) for (const f of this.waits.splice(0)) f(); }
  // whether all that was asked is done, and what came of it here; then: fn once it is
  get settled() { return !this.step && this.link.P.done >= this.last && this.told === this.link.P.hangar.told; }
  then(fn) { if (!this.waits.length && this.settled) fn(); else this.waits.push(fn); }

  // ---- back (kern/yard.h Yard::tells: the numbers; then the parts and what it amounts to)
  came([ver, loads, sel, sym, back, fwd, placing, n, upright, setSym, copies, rounds, x, y, z, nose, turn, roll, , , , told, bytes]) {
    this.told = told; this.known ||= loads > 0; this.sel = sel; this.symMode = sym; this.canUndo = back > 0; this.canRedo = fwd > 0; this.placing = names[placing] ?? null; this.set = { sym: setSym, copies }; this.rounds = rounds !== 0; this.reading = [x, y, z, nose, turn, roll];
    const d = this.base || this.design; d.parts = partsAt(bytes.buffer, 0, n); this.design = d; this.stats = lookAt(bytes.buffer, n * 112); this.onChange();
  }

  // ---- what the player does
  hour(h) { this.send('hour', Number.isFinite(h) ? h : 10); }
  load(design) {
    const L = design.parts.map(partOver), words = JSON.stringify({ ...design, parts: [] }); this.send('load', L.length, design.vertical ? 1 : 0, ...L.slice(0, PARTS_AT_ONCE).flat(), words); for (let i = PARTS_AT_ONCE; i < L.length; i += PARTS_AT_ONCE) this.send('more', ...L.slice(i, i + PARTS_AT_ONCE).flat());
  }
  rename(name) { this.design.name = name; this.typed++; this.send('name', name); }
  startPlacing(id) { this.send('put', number(id)); }
  cancelPlacing() { this.send('put', -1); }
  place() {} // (a part went on: what counts them listens here, buildStats.js)
  choose(i) { this.send('choose', i); }
  undo() { this.send('undo'); }
  redo() { this.send('redo'); }
  // 0 off, 2 mirrored, 3 / 4 round the long axis (those two for a rocket only: symAllowed)
  symAllowed(n) { return n <= 2 || this.rounds; }
  applySymmetry(n) { this.send('sym', n); }
  dots(on) { this.showBalance = on; this.send('dots', on ? 1 : 0); }
  hold(on) { this.send('hold', on ? 1 : 0); }
  // a Move or Turn button: along or about an axis as the vehicle's shown (0: side to side / nose up, 1: up / turn, 2: back / roll); held: seconds since it began to repeat, ticks: 60 ms each since the last
  nudge(move, axis, dir, first, held, ticks) { this.send('nudge', move ? 1 : 0, axis, dir, first ? 1 : 0, held, ticks); }
  resetRotation() { this.send('straight'); }
  // the chosen part's power or burn; its size along some of its axes (0, 1, 2). first: of a drag: a step to go back to
  tune(burn, v, first) { this.drag(first, 'tune', burn ? 1 : 0, v); }
  size(axes, v, first) { this.drag(first, 'size', axes.reduce((m, k) => m | (1 << k), 0), v); }
  drag(first, what, ...a) { if (first) this.send(what, ...a, 1); else this.slide(`hangar.${what}`, ...a, 0); }
  // lined up with the part it's on or the whole vehicle: axis 0 side to side, 1 up and down
  align(axis, whole) { this.send('align', axis, whole ? 1 : 0); }
  flip() { this.send('flip'); }
  paint(colour) { this.send('paint', colour); }
  deleteSel() { this.send('cut'); }
  clear() { this.send('clear'); }
  frame() { this.send('frame'); }

  // ---- asked of the game, about any design (kern/border/hangar.h): what it amounts to; the code it's shared by; the design in a code (it throws: there's none)
  weigh(d) { return this.asked('weigh', [d.vertical ? 1 : 0], d.parts.map(partOver), PARTS_AT_ONCE).then(([b]) => lookAt(b.buffer, 0)); }
  code(d) { const o = codeIn(d).map((v) => (Number.isNaN(v) ? NULL : v)); return this.asked('code', [], o, 6000).then(([t]) => t); }
  read(text) { return this.asked('read', [...POWER_RANGE, ...BURN_RANGE], text.trim(), 40000).then(([b]) => { if (!b) throw new Error('not a design’s code'); return codeOut(new Float64Array(b.buffer)); }); }
  // all: a list of numbers (or of parts' lists of them), or a text: in pieces of n, the last of them the question; across at once
  asked(what, head, all, n) {
    const { link } = this, own = (x) => (typeof x === 'string' ? [x] : x.flat()); let i = 0; for (; i + n < all.length; i += n) link.do(`hangar.${what}`, 1, ...head, ...own(all.slice(i, i + n))); const a = link.ask(`hangar.${what}`, 0, ...head, ...own(all.slice(i))); link.frame(); return a;
  }

  // ---- the pointer, the wheel, the keys
  get on() { return !!this.link.P.hangar?.on; }
  listen() {
    const el = this.canvas, on = (k, what) => el.addEventListener(k, (e) => this.pointer(what, e)); let ctrl = false; // (ctrl: the key itself is down: a pinch on a touchpad comes as a wheel with Ctrl and no key)
    on('pointerdown', DOWN); on('pointermove', MOVE); on('pointerup', UP); on('pointercancel', LOST); el.style.touchAction = 'none';
    el.addEventListener('contextmenu', (e) => { if (this.on) e.preventDefault(); });
    el.addEventListener('wheel', (e) => { if (!this.on) return; e.preventDefault(); this.send('wheel', e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1) * (e.ctrlKey && !ctrl ? 10 : 1)); }, { passive: false });
    for (const k of ['keydown', 'keyup']) { document.addEventListener(k, (e) => { if (e.key === 'Control') ctrl = k === 'keydown'; }, { passive: true, capture: true }); window.addEventListener(k, (e) => this.key(e, k === 'keydown')); }
    window.addEventListener('blur', () => { if (this.on) this.send('loose'); });
  }
  pointer(what, e) {
    const el = this.canvas, id = e.pointerId; if (what === DOWN) { if (!this.on) return; this.down.add(id); el.setPointerCapture(id); } else if (what === MOVE ? !this.on || !(this.down.has(id) || this.placing) : !this.down.delete(id)) return; // (one that only passes by is nothing to it, but over a part being put on)
    const r = el.getBoundingClientRect(); this.send('point', what, id, e.clientX - r.left, e.clientY - r.top, r.width, r.height, e.pointerType === 'touch' ? -1 : e.button, e.ctrlKey || e.metaKey || e.shiftKey ? 1 : 0);
  }
  key(e, down) {
    if (!this.on || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) || e.metaKey || e.ctrlKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (k in KEYS) this.send('key', KEYS[k], down ? 1 : 0);
  }
}

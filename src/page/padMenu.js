// A game controller in the menus and the hangar: a frame round one button, moved by the left stick or the D-pad, pressed and left by the buttons that jump and work the gear (A and B on an Xbox one: ../padMap.js, so as the
// player set them). In the hangar it goes along the bar at the top: choosing a vehicle and setting off, no building. And whether the controller is what the player is using now, which the page's screens go by: body.pad-on.
import { $ } from './ui.js';
import { AXES, DOES, pads } from '../padMap.js';

const FIRST = 380, NEXT = 130, FAR = 0.5, DPAD = [12, 13, 14, 15]; // (ms before a stick held on moves again, and between the moves after that; how much of it counts as pushed; the D-pad's up, down, left, right, where the browser knows the layout)
const SEE = Object.fromEntries(DOES.map(([k], i) => [k, i])), KINDS = ['button', 'input', 'select', 'textarea', 'summary'];
const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };

// The one to go to from r, that way (0 up, 1 down, 2 left, 3 right), of [element, its box]: the nearest there is; sideways only along the same row
export function nextTo(r, way, all) {
  let best = null, least = Infinity; const down = way < 2, sign = way & 1 ? 1 : -1;
  for (const [e, q] of all) {
    const from = down ? (sign > 0 ? r.bottom : r.top) : sign > 0 ? r.right : r.left, to = down ? (sign > 0 ? q.top : q.bottom) : sign > 0 ? q.left : q.right, gap = (to - from) * sign; if (gap < -4) continue;
    const off = down ? Math.max(0, q.left - r.right, r.left - q.right) : Math.max(0, q.top - r.bottom, r.top - q.bottom); if (!down && off > 0) continue;
    const aside = down ? Math.abs((q.left + q.right) / 2 - (r.left + r.right) / 2) : Math.abs((q.top + q.bottom) / 2 - (r.top + r.bottom) / 2), cost = Math.max(0, gap) + off * 0.5 + aside * 0.1; if (cost < least) { least = cost; best = e; }
  }
  return best;
}

// o: controls, state() ('hangar', 'loading', 'flight', 'tunnel'), back() (what Android's back button does), changed(on) (the controller taken up, or put down for a finger, a key or the mouse)
export function padMenu({ controls, state, back, changed = () => {}, wake = () => {}, now = () => performance.now() }) {
  let was = null, using = false, root = null, at = null, box = null, last = null, held = -1, again = 0, pressed = 0, scrolled = 0;
  const use = (on) => { if (on === using) return; using = on; document.body.classList.toggle('pad-on', on); if (!on) mark(null); changed(on); };
  const other = (e) => { if (using && e.isTrusted !== false && !/^(Gamepad|Unidentified)/.test(e.key || '')) use(false); };
  for (const t of ['pointerdown', 'keydown']) window.addEventListener(t, other, true);
  function mark(e) { if (at === e) return; at?.classList.remove('pad-at'); at = e; if (!e) return; e.classList.add('pad-at'); box = seen(e); }
  // the screen the controller works now, and what there is to press on it
  const screen = () => $('#modal-root .modal') || (state() === 'hangar' ? $('#hangar-ui .tb-actions') : state() === 'tunnel' ? $('#tunnel-ui') : null);
  const things = () => KINDS.flatMap((k) => [...root.querySelectorAll(k)]).filter((e) => !e.disabled && !e.classList.contains('pc-pic')).map((e) => [e, seen(e)]).filter(([, r]) => r); // (pc-pic: a vehicle's picture, which does what its Load button does)
  const inside = (r) => { const q = root.getBoundingClientRect(); return r.top >= q.top - 1 && r.bottom <= q.bottom + 1; };
  function begin() { // (where the frame is as a screen opens: its main button if that can be seen, or the way on)
    const all = things(), main = all.find(([e, r]) => e.classList.contains('primary') && inside(r)) || all.find(([e]) => e.getAttribute('id') === 'go') || all.find(([, r]) => inside(r)) || all[0]; mark(main?.[0] ?? null); at?.scrollIntoView?.({ block: 'nearest' });
  }
  const slider = (e) => e.tagName === 'INPUT' && e.getAttribute('type') === 'range';
  const tell = (e, ...k) => k.forEach((t) => e.dispatchEvent(new Event(t, { bubbles: true })));
  const scroll = (by) => { const h = root.scrollTop; root.scrollTop = h + by; return root.scrollTop !== h; };
  function move(way) {
    if (!at) { begin(); return; } const r = seen(at) || box, side = way & 1 ? 1 : -1;
    if (way > 1 && slider(at)) { const lo = +at.min, hi = +at.max, step = +at.getAttribute('step') || 1, by = Math.max(step, Math.round((hi - lo) / 24 / step) * step), v = Math.min(hi, Math.max(lo, +at.value + side * by)); if (v !== +at.value) { at.value = String(+v.toFixed(4)); tell(at, 'input', 'change'); } return; }
    if (way > 1 && at.tagName === 'SELECT') { const n = at.selectedIndex + side; if (n >= 0 && n < at.options.length) { at.selectedIndex = n; tell(at, 'input', 'change'); } return; }
    const e = nextTo(r, way, things().filter(([q]) => q !== at)); if (!e) { if (way < 2 && !scroll(side * 160) && way) { const main = things().filter(([q]) => q !== at && q.classList.contains('primary')).at(-1); if (main) mark(main[0]); } return; } // (down at the bottom: the window's main button, wherever in that row it is)
    // (writing in between that is longer than the window: read on first)
    if (way < 2) { const q = seen(e), h = root.clientHeight || 0, gap = way ? q.top - r.bottom : r.top - q.bottom; if (h && gap > h * 0.7 && !inside(q) && scroll(side * h * 0.6)) return; }
    mark(e); e.scrollIntoView?.({ block: 'nearest' }); box = seen(e);
  }
  function choose() {
    if (!at) { begin(); return; } wake(); if (slider(at)) return; if (at.tagName === 'TEXTAREA' || (at.tagName === 'INPUT' && at.getAttribute('type') !== 'checkbox')) { at.focus?.(); return; } at.click();
  }
  // once a frame, before the controls are read
  function tick() {
    if (!pads.count) { if (using) use(false); was = null; return; }
    root = screen(); const over = $('#modal-root .modal'), closes = !!over && !over.classList.contains('sticky'); controls.menu = root ? 1 + closes : 0; if (controls.choosing) { was = null; pressed = 7; return; }
    const q = root || !controls.enabled ? pads.read() : pads.now; if (!q) return;
    if (was?.at === q.at && q.v.some((x, i) => Math.abs(x - was.v[i]) > 0.3)) use(true); was = { at: q.at, v: q.v };
    const go = controls.does(q), on = (k) => go[SEE[k]] > FAR; let bits = +on('jump') | +on('gear') << 1 | +on('pause') << 2; const fresh = bits & ~pressed; pressed = bits;
    if (!root || !using) { held = -1; mark(null); return; }
    if (at && !root.contains(at)) { const r = box, back = at.isConnected === false && r && last === root; mark(null); if (back) { const e = nearest(r); if (e) mark(e); } } if (!at) begin(); last = root;
    let way = -1; for (let i = 0; i < 4; i++) if (on(['ahead', 'back', 'left', 'right'][i]) || (q.known && q.v[AXES + DPAD[i]] > FAR)) { way = i; break; }
    const t = now(); if (way !== held) { held = way; if (way >= 0) { move(way); again = t + FIRST; } } else if (way >= 0 && t >= again) { move(way); again = t + NEXT; }
    const turn = go[SEE.seeDown] - go[SEE.seeUp]; if (Math.abs(turn) > 0.2) scroll(turn * Math.min(50, t - scrolled) * 1.1); scrolled = t;
    if (fresh & 1) choose(); else if (fresh & 2 || (fresh & 4 && (closes || state() !== 'flight'))) { wake(); if (over || state() !== 'hangar') back(); }
  }
  const nearest = (r) => { let e = null, d = Infinity; for (const [k, q] of things()) { const m = Math.hypot(q.left - r.left, q.top - r.top); if (m < d) { d = m; e = k; } } return e; };
  return { tick, get using() { return using; }, get at() { return at; } };
}

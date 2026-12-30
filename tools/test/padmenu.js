// Node suite: the menus worked by a game controller (#881; src/page/padMenu.js): where the frame goes, what a press does, that a button which closed a menu isn't heard by the flight, and who is playing with what.
import { makePage, El } from './miniDom.js';

export const nodeSuite = { files: ['src/page/padMenu.js', 'src/padMap.js', 'src/controls.js', 'src/page/ui.js', 'tools/test/miniDom.js', 'tools/test/padmenu.js'], headless: true };
export const cases = () => [{ id: 'menus', cost: 1 }];
const box = (x, y, w = 100, h = 40) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });

export async function runCase() {
  const out = [], ok = (name, pass, why = '') => out.push({ name, ok: !!pass, why: String(why) }), was = {}, put = (k, v) => { was[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: v }); };
  const heard = {}, page = makePage('<body><div id="hangar-ui"><header><div class="tb-actions"><button id="btn-planes" data-r="0,0">V</button><button id="btn-off" disabled data-r="110,0">-</button><button id="btn-settings" data-r="220,0">S</button><button id="btn-fly" class="primary" data-r="330,0">F</button></div></header><button id="part" data-r="0,100">P</button></div><div id="modal-root"></div></body>');
  const P = El.prototype, more = {
    getBoundingClientRect() { const r = this.getAttribute('data-r'); if (r) { const v = r.split(',').map(Number), b = box(...v), s = this.scroller?.() ?? 0; b.top -= s; b.bottom -= s; return b; } return this.classList.contains('modal') || this.classList.contains('tb-actions') ? box(0, 0, 600, 300) : box(0, 0, 0, 0); },
    contains(e) { for (let p = e; p; p = p.parent) if (p === this) return true; return false; }, dispatchEvent(e) { this.fire(e.type, e); return true; }, click() { this.fire('click'); }, scrollIntoView() {}, focus() { this.focused = true; } }, had = {};
  for (const [k, f] of Object.entries(more)) { had[k] = Object.getOwnPropertyDescriptor(P, k); Object.defineProperty(P, k, { configurable: true, writable: true, value: f }); }
  const pad = { index: 0, id: 'made up', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }; let t = 1000;
  put('window', { addEventListener: (k, f) => (heard[k] ||= []).push(f) }); put('document', Object.assign(page, { body: page.querySelector('body') })); put('navigator', { userAgent: 'Linux', getGamepads: () => [pad] });
  const { pads } = await import('../../src/padMap.js'), count = pads.count;
  try {
    const { padMenu, nextTo } = await import('../../src/page/padMenu.js'), { Controls } = await import('../../src/controls.js'), { ui } = await import('../../src/page/ui.js');
    // the page's controls without their drawing, sending to a list
    const sent = [], n = Object.assign(Object.create(Controls.prototype), { settings: {}, link: { do: (w, ...a) => sent.push([w, ...a]) }, up: true, enabled: false, padSent: '0', padIs: null, by: [], choosing: false, menu: 0, muted: new Set() });
    let state = 'hangar', backs = 0; const using = [], went = [], M = padMenu({ controls: n, state: () => state, back: () => { backs++; }, changed: (on) => using.push(on), now: () => t });
    const frame = (k = 1, dt = 16) => { for (let i = 0; i < k; i++) { M.tick(); n.poll(); t += dt; } }, press = (b, v = 1) => { pad.buttons[b] = { value: v, pressed: !!v }; }, tap = (b) => { press(b); frame(2); press(b, 0); frame(2); }, id = () => M.at?.getAttribute('id');
    page.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => went.push(b.getAttribute('id')))); const flick = (a, v) => { pad.axes[a] = v; frame(2); pad.axes[a] = 0; frame(2); };
    pads.count = 0; frame(3); ok('without a controller nothing is asked of one', !pads.was.size); pads.count = 1; frame(3); ok('nor is there a frame before it is touched', !M.at && !M.using);
    tap(12); ok('the hangar: it begins at the way out', id() === 'btn-fly' && using.join() === 'true' && page.querySelector('body').classList.contains('pad-on'), id());
    flick(0, -1); ok('left along the bar', id() === 'btn-settings', id()); flick(0, -1); ok('past what can’t be pressed', id() === 'btn-planes', id()); flick(0, -1); ok('and it stays at the end', id() === 'btn-planes'); flick(1, 1); ok('the parts are left alone', id() === 'btn-planes', id()); tap(15); ok('the D-pad does it too', id() === 'btn-settings', id());
    tap(0); ok('A presses it, once', went.join() === 'btn-settings', went); tap(1); ok('B has nothing to go back from in the hangar', backs === 0);
    pad.axes[0] = -1; frame(1); const a = id(); pad.axes[0] = 0; frame(1); flick(0, 1); flick(0, 1); pad.axes[0] = -1; frame(60); ok('held on, it goes on by itself', a === 'btn-planes' && id() === 'btn-planes', `${a} ${id()}`); pad.axes[0] = 0; frame(2);
    for (const f of heard.pointerdown) f({ isTrusted: true }); ok('a finger takes over', !M.using && !M.at && !page.querySelector('body').classList.contains('pad-on')); frame(5); ok('and a controller lying still doesn’t take it back', !M.using);
    // a window: rows, a slider, a picture that is its Load button again
    const said = []; const m = ui.modal('<button class="pc-pic" data-r="0,0">pic</button><button id="a" data-r="0,0">a</button><button id="b" data-r="120,0">b</button><input id="s" type="range" min="0" max="24" step="0.25" value="12" data-r="0,60,300"><input id="c" type="checkbox" data-r="0,120,20,20"><button id="done" class="primary" data-r="0,180">ok</button>', 'sticky');
    m.el.querySelector('#s').addEventListener('input', (e) => said.push(m.el.querySelector('#s').value)); m.el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => went.push(b.getAttribute('id')))); m.el.querySelector('#c').addEventListener('click', () => went.push('c'));
    frame(2); tap(12); went.length = 0; ok('a window: at its main button, then up from it', id() === 'c', id()); tap(0); ok('a box is ticked', went.join() === 'c', went); tap(12); ok('up to the slider', id() === 's', id()); tap(15); tap(15); tap(14); ok('which left and right move', said.join() === '13,14,13', said); tap(12); ok('and off it', id() === 'b', id());
    // in a flight, paused: the button that closes the menu isn't the flight's until it's let go
    state = 'flight'; n.enabled = true; const last = () => sent.filter((q) => q[0] === 'input.pad').at(-1), b = (i) => last()?.[2 + 10 + i]; frame(2); press(0); frame(2); ok('the flight doesn’t hear a menu’s button', b(0) === 0, b(0)); m.close(); frame(3); ok('nor as it closes', b(0) === 0, b(0)); press(0, 0); frame(2); press(0); frame(2); ok('but the next press', b(0) === 1, b(0)); press(0, 0); frame(2);
    backs = 0; ui.modal('<button data-r="0,0">x</button>', 'sticky'); press(9); frame(2); ok('pause works the paused flight itself', b(9) === 1 && backs === 0, `${b(9)} ${backs}`); press(9, 0); frame(2); ui.modal('<button data-r="0,0">x</button>'); press(9); frame(2); ok('and closes a window over it', b(9) === 0 && backs === 1, `${b(9)} ${backs}`); press(9, 0); frame(2); tap(1); ok('as B does', backs === 2, backs);
    n.choosing = true; press(1); frame(3); n.choosing = false; frame(2); press(1, 0); frame(2); ok('a button chosen in Settings isn’t taken for going back', backs === 2, backs); page.querySelector('#modal-root').innerHTML = ''; frame(2);
    ok('flying, there is no frame', !M.at); ok('its buttons by name', n.padName('exit') === 'Y' && n.padName('more') === 'RT', `${n.padName('exit')} ${n.padName('more')}`); n.settings.pads = { 'made up': { by: { exit: 9 } } }; n.layout(); ok('as the player has them', n.padName('exit') === 'View', n.padName('exit'));
    ok('sideways only along the row', nextTo(box(0, 0), 3, [['low', box(200, 100)], ['far', box(400, 0)]]) === 'far'); ok('down: the next row, the one beneath', nextTo(box(200, 0), 1, [['left', box(0, 60)], ['under', box(210, 60)], ['third', box(200, 120)]]) === 'under');
  } finally { pads.count = count; pads.now = null; pads.was.delete(0); pads.moved.delete(0); for (const [k, d] of Object.entries(had)) d ? Object.defineProperty(P, k, d) : delete P[k]; for (const [k, d] of Object.entries(was)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]; }
  return out;
}

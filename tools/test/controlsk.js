// Node suite: the controls (kern/controls.h, kern/border/input.h, src/controls.js, src/controlsK.js): presses shorter than a frame, fingers lost, the window left, pause, restart, two fingers,
// settings changed in flight, the view turned and pinched, the app's way in, and the link three frames late.
import { makeLink } from '../../src/link.js';
import { ControlsPart } from './pieces.js';
export const nodeSuite = { files: ['kern/controls.h', 'kern/border/input.h', 'kern/border.h', 'src/controls.js', 'src/controlsK.js', 'src/padMap.js', 'src/link.js', 'tools/test/pieces.js', 'tools/test/controlsk.js'], headless: true };
export const cases = () => [{ id: 'traps' }, { id: 'looking round' }, { id: 'a controller' }, { id: "the app's way in" }, { id: 'three frames late' }].map((c) => ({ cost: 1, ...c }));

const dice = (q) => () => (q = (q * 16807) % 2147483647) / 2147483647;
// ---- a page of two control sets: a window both hear, and elements of each one's own where the old one looks for them
let Controls, ControlsK, connected = null; // (both modules listen for gamepads once, as they're read: on a window of ours that every case's passes on to)
async function modules() {
  if (Controls) return; const bus = listeners(), had = globalThis.window; globalThis.window = { addEventListener: bus.add }; const { pads } = await import('../../src/padMap.js'); pads.count = 0; pads.listen(globalThis.window);
  try { ({ Controls } = await import('../../src/controls.js?heard')); /* (one of our own: another suite in this worker may have read it already, on a window without a pad) */ ({ ControlsK } = await import('../../src/controlsK.js')); } finally { globalThis.window = had; }
  connected = bus;
}
const listeners = () => { const L = new Map(); return { add: (t, f) => (L.has(t) ? L.get(t).push(f) : L.set(t, [f])), fire: (t, e) => (L.get(t) || []).map((f) => { const ev = { ...e, prevented: false, preventDefault() { this.prevented = true; } }; f(ev); return ev.prevented; }) }; };
const element = (rect = [0, 0, 0, 0]) => { const L = listeners(), C = new Set(), E = {}; return { style: {}, dataset: {}, textContent: '', rect, offsetWidth: 200, shown: true, addEventListener: L.add, fire: L.fire, setPointerCapture() {},
  classList: { add: (c) => C.add(c), remove: (c) => C.delete(c), contains: (c) => C.has(c), toggle: (c, on) => (on ?? !C.has(c) ? C.add(c) : C.delete(c)) }, getBoundingClientRect() { const [left, top, width, height] = this.rect; return { left, top, width, height }; }, appendChild() {}, E }; };
const RECTS = [[700, 480, 300, 300], [22, 260, 96, 250], [22, 560, 260, 68], [160, 420, 112, 200], [30, 450, 112, 168], [310, 690, 104, 66]]; // (as ROLES)
function touchEl() {
  const el = element(), E = {}, at = (sel, rect) => (E[sel] ||= element(rect));
  const stick = at('.t-stick-zone', RECTS[0]), thr = at('.t-throttle', RECTS[1]), rud = at('.t-rudder', RECTS[2]), gas = at('.t-pedal.gas', RECTS[3]), brake = at('.t-pedal.brake', RECTS[4]), hand = at('[data-act="brake"]', RECTS[5]);
  gas.dataset.p = 'gas'; brake.dataset.p = 'brake'; const btns = ['brake', 'gear', 'flaps', 'smoke', 'jump', 'exit', 'repair'].map((a) => Object.assign(at(`[data-act="${a}"]`), {})); btns.forEach((b, i) => (b.dataset.act = ['brake', 'gear', 'flaps', 'smoke', 'jump', 'exit', 'repair'][i]));
  Object.assign(el, { querySelector: (s) => at(s), querySelectorAll: (s) => (s === '.t-pedal' ? [brake, gas] : s === '.t-btn' ? btns : []), areas: [stick, thr, rud, gas, brake, hand], at, btns });
  return el;
}
function page({ iphone = false } = {}) {
  const win = listeners(), fired = win.fire, pads = { list: [] }, screenIs = { orientation: { angle: 0 } }, was = {};
  const put = (k, v) => { was[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: v }); };
  win.fire = (t, e) => { if (t.startsWith('gamepad')) connected.fire(t, e); return fired(t, e); };
  put('window', { addEventListener: win.add }); put('document', { createElement: () => touchEl(), addEventListener() {} }); put('screen', screenIs);
  put('navigator', { userAgent: iphone ? 'iPhone' : 'Linux', getGamepads: () => pads.list }); put('DeviceMotionEvent', undefined);
  return { win, pads, screenIs, restore() { for (const [k, d] of Object.entries(was)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]; } };
}
async function both({ late = 0 } = {}) {
  await modules(); const P = page(), link = makeLink(), na = [], woke = [];
  const n = new Controls(element(), (a) => na.push(a), { link, wake: () => woke.push(1) }), k = new ControlsPart(link);
  const held = globalThis.SKY_LINK_LATE; globalThis.SKY_LINK_LATE = late; try { await link.open(); } finally { globalThis.SKY_LINK_LATE = held; }
  k.open(); n.ready(); n.enabled = true; n.showTouch(true);
  // a frame as main.js has it
  let c = null; const frame = (dt = 1 / 60, paused = false) => { n.poll(); link.frame(); n.draw(); if (paused) { k.idle(); return null; } c = k.step(dt); for (const a of k.acts) na.push(a); link.frame(); n.draw(); return c; };
  return { ...P, link, n, k, na, woke, frame, get c() { return c; } };
}
const FIELDS = ['pitch', 'roll', 'yaw', 'throttle', 'brake', 'gas', 'rev', 'hand', 'walkX', 'walkY', 'run'];
const outputs = (o) => FIELDS.map((f) => (f === 'run' ? !!o[f] : (o[f] ?? 0) + 0));
// what's drawn: the numbers to a thousandth of a pixel (they cross as 32-bit), the words as they are
const look = (el) => { const E = el.areas, q = (s) => el.at(s).style, st = q('.t-stick'); return [q('.t-thr-knob').bottom, q('.t-thr-fill').height, el.at('.t-thr-label').textContent, q('.t-rud-knob').transform, st.left, st.top, st.right, st.bottom, el.at('.t-stick').classList.contains('live') ? 'live' : '', q('.t-stick-knob').transform, ...[3, 4, 5].map((i) => (E[i].classList.contains('on') ? 'on' : ''))].map((v) => v ?? ''); };

async function traps(ok) {
  const S = await both(), { n, k, na, frame } = S, el = n.el.areas, at = (role, type, id, x = RECTS[role][0] + RECTS[role][2] / 2, y = RECTS[role][1] + RECTS[role][3] / 2) => el[role].fire(type, { pointerId: id, clientX: x, clientY: y }), key = (type, key, tag = 'BODY') => S.win.fire(type, { key, target: { tagName: tag } });
  const zero = () => { const c = frame(); return !c.pitch && !c.roll && !c.yaw && !c.brake; }, settle = () => { for (let i = 0; i < 60; i++) frame(); }, stick = (id, dx, dy) => { at(0, 'pointerdown', id, 850, 630); at(0, 'pointermove', id, 850 + dx, 630 + dy); };
  settle(); key('keydown', 'g'); key('keyup', 'g'); key('keydown', 'c'); key('keyup', 'c'); key('keydown', '7'); key('keyup', '7'); let c = frame(); ok('a press shorter than a frame: its presses, once each', na.join() === 'gear,camera' && c.throttle === 0.7, `${na} ${c.throttle}`); ok('and sound may start inside the key', S.woke.length === 2, S.woke.length);
  at(1, 'pointerdown', 1, 60, 280); at(1, 'pointerup', 1, 60, 280); c = frame(); ok('a tap on the throttle sets it', c.throttle === 1, c.throttle);
  stick(2, 60, 40); ok('the stick', frame().roll > 0.3); at(0, 'pointerup', 2, -500, -900); ok('a finger lifted outside the window lets go', zero());
  stick(3, 60, 40); frame(); at(0, 'lostpointercapture', 3); ok('nor does one the browser just loses hold of', zero());
  at(2, 'pointerdown', 3, 280, 590); at(4, 'pointerdown', 4); frame(); at(4, 'pointerleave', 4); at(2, 'pointercancel', 3); frame(); settle(); ok('a mouse slid off a pedal, a cancelled finger', zero());
  key('keydown', 'w'); key('keydown', 'd'); stick(5, -60, 0); settle(); S.win.fire('blur', {}); settle(); ok('keys and fingers held as the window is left: all let go', zero(), JSON.stringify(S.c));
  key('keydown', 'w'); settle(); n.enabled = false; key('keyup', 'w'); n.enabled = true; settle(); ok('a key let go while a flight loads is let go', zero()); key('keydown', 'w'); settle(); key('keyup', 'w', 'INPUT'); settle(); ok('or in a text box', zero()); key('keydown', 'w', 'TEXTAREA'); settle(); ok('but typing in one flies nothing', zero());
  // pause: not stepped, the link still going
  S.pads.list = [{ axes: [0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }]; S.win.fire('gamepadconnected', {}); const B = S.pads.list[0].buttons; frame(); na.length = 0;
  B[1] = { value: 1, pressed: true }; frame(1 / 60, true); B[1] = { value: 0, pressed: false }; frame(1 / 60, true); frame(); ok('a pad button tapped while paused does nothing after', na.length === 0, na);
  B[2] = { value: 1, pressed: true }; frame(1 / 60, true); frame(); ok('one still held as play goes on is a press then', na.join() === 'smoke', na); B[2] = { value: 0, pressed: false }; frame(); na.length = 0;
  stick(6, 0, 70); frame(1 / 60, true); at(0, 'pointerup', 6); frame(1 / 60, true); ok('a finger lifted while paused is up when play goes on', zero());
  stick(6, 0, 70); frame(1 / 60, true); ok('a finger put down while paused flies when it goes on', frame().pitch > 0.8);
  // restart with a finger down: the controls put away and brought out again
  at(3, 'pointerdown', 7); n.showTouch(false); k.setVehicle('plane'); n.setVehicle('plane'); n.showTouch(true); k.setThrottle(0); at(0, 'pointermove', 6, 900, 700); c = frame(); ok('a restart with a finger down: the stick is let go and the old finger is nothing', !c.roll && !c.pitch && !c.throttle, JSON.stringify(c)); n.draw(); ok('and nothing drawn as held', !n.el.at('.t-stick').classList.contains('live') && !el[3].classList.contains('on'));
  at(0, 'pointerup', 6); at(3, 'pointerup', 7); stick(8, 70, 0); ok('a new one flies', frame().roll > 0.5); at(0, 'pointerup', 8);
  // two fingers on one control
  stick(1, 70, 0); frame(); at(0, 'pointerdown', 2, 800, 600); at(0, 'pointermove', 2, 800, 670); at(0, 'pointermove', 1, 990, 630); c = frame(); ok('a second finger takes the stick over', c.roll === 0 && c.pitch > 0.4, `${c.roll} ${c.pitch}`); at(0, 'pointerup', 1); ok("and the first one's lift is nothing", frame().pitch > 0.4); at(0, 'pointerup', 2); ok('its own lets go', zero());
  at(1, 'pointerdown', 1, 60, 500); at(2, 'pointerdown', 2, 270, 590); c = frame(); ok('a finger each on two controls', c.throttle < 0.1 && c.yaw > 0.8, JSON.stringify(c)); at(1, 'pointerup', 1); at(2, 'pointerup', 2);
  // settings changed in flight
  stick(1, 0, 70); c = frame(); const p = c.pitch; n.invert = true; ok('inverted, from the next frame', p > 0 && frame().pitch === -p); n.invert = false; at(0, 'pointerup', 1);
  S.win.fire('devicemotion', { accelerationIncludingGravity: { x: 0, y: 5, z: 8 } }); n.setMode('tilt'); settle(); S.win.fire('devicemotion', { accelerationIncludingGravity: { x: 0, y: 5, z: 8 } }); settle(); S.win.fire('devicemotion', { accelerationIncludingGravity: { x: 3, y: 5, z: 8 } }); c = frame(); ok('tilt', c.roll > 0.5, c.roll); n.calibrate(); ok('re-centred', frame().roll === 0); n.setMode('stick'); S.win.fire('devicemotion', { accelerationIncludingGravity: { x: -3, y: 5, z: 8 } }); ok('and off again', frame().roll === 0);
  // the throttle held by keys: drawn in the same frame
  k.setThrottle(0); frame(); key('keydown', 'Shift'); frame(0.1); ok('the throttle a key moves is drawn that frame', n.el.at('.t-thr-label').textContent === '6%', n.el.at('.t-thr-label').textContent); key('keyup', 'Shift');
  // the tools' door
  k.setVehicle('car'); k.pedal.gas = 1; ok("the tools' pedal", frame().gas === 1); k.pedal.gas = 0; k.keys.add('w'); settle(); ok("the tools' keys", S.c.gas === 1); k.keys.clear(); settle(); ok('cleared', S.c.gas === 0);
  ok('no faults', !S.link.faults && !S.link.P.lost); S.restore();
}

// the view turned by a finger dragged on the picture, pinched and wheeled; held while it is, for a while after, then not
async function looking(ok) {
  const S = await both(), dom = element(), L = S.k.look(), real = performance.now; let t = 5000; performance.now = () => t;
  try {
    S.n.view(dom); const at = (i, x, y) => ({ pointerId: i, clientX: x, clientY: y }), frames = (s) => { for (let i = 0; i < s * 60; i++) { S.frame(1 / 60); t += 1000 / 60; } };
    frames(3); ok('left alone, not held', L.held === 0 && L.yaw === 0 && L.pitch === 0, `${L.held} ${L.yaw} ${L.pitch}`);
    dom.fire('pointerdown', at(1, 400, 300)); dom.fire('pointermove', at(1, 500, 340)); frames(0.1); ok('dragged: turned both ways, and held', L.held === 2 && Math.abs(L.yaw) > 0.05 && Math.abs(L.pitch) > 0.01, `${L.held} ${L.yaw} ${L.pitch}`);
    dom.fire('pointerup', at(1, 500, 340)); frames(1); const soon = L.held; frames(3); ok('let go: held a moment, then not', soon === 1 && L.held === 0, `${soon} then ${L.held}`);
    const d0 = L.dist; dom.fire('pointerdown', at(1, 300, 300)); dom.fire('pointerdown', at(2, 500, 300)); dom.fire('pointermove', at(2, 520, 300)); frames(0.1); dom.fire('pointermove', at(2, 700, 300)); frames(0.1); const near = L.dist; dom.fire('pointermove', at(2, 320, 300)); frames(0.1); const far = L.dist; dom.fire('pointerup', at(1, 300, 300)); dom.fire('pointercancel', at(2, 320, 300)); ok('pinched: nearer and farther', near < d0 && far > near, `${d0} ${near} ${far}`);
    for (let i = 0; i < 60; i++) dom.fire('wheel', { deltaY: 400 }); frames(0.1); const most = L.dist; for (let i = 0; i < 60; i++) dom.fire('wheel', { deltaY: -400 }); frames(0.1); ok('wheeled, between limits', most > 1.5 && most < 20 && L.dist > 0.1 && L.dist < 1, `${L.dist} .. ${most}`);
  } finally { performance.now = real; S.restore(); }
}

// a game controller: what each button does in each kind of vehicle, looked round with, set otherwise, and two of them
async function controller(ok) {
  const S = await both(), { n, k, na, frame } = S, gp = (id, index, extra = {}) => ({ id, index, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })), ...extra });
  const A = gp('one', 0), B = gp('two', 1), set = (g, i, v) => { g.buttons[i] = { value: v, pressed: v > 0.1 }; }, run = (t) => { let c; for (let i = 0; i < t * 60; i++) c = frame(); return c; }, L = k.look(), near = (a, b, d = 0.03) => Math.abs(a - b) < d;
  n.settings = {}; S.pads.list = [A, B]; S.win.fire('gamepadconnected', {}); S.win.fire('gamepadconnected', {}); frame(); k.setVehicle('plane'); k.setThrottle(0.5); na.length = 0;
  A.axes[0] = 0.1; let c = run(0.1); ok('a stick barely off its middle does nothing', c.roll === 0, c.roll); A.axes[0] = 0.2; c = run(0.1); ok('a little more does a little', c.roll > 0.02 && c.roll < 0.15, c.roll); A.axes = [1, -1, 0, 0]; c = run(0.1); ok('all the way is all', c.roll === 1 && c.pitch === -1, `${c.roll} ${c.pitch}`); A.axes = [0, 0, 0, 0];
  set(A, 7, 1); c = run(0.5); ok('the right trigger: more power', near(c.throttle, 0.9), c.throttle); set(A, 7, 0); set(A, 6, 0.5); c = run(0.5); ok('the left one, half squeezed: less, half as fast', near(c.throttle, 0.7), c.throttle); set(A, 6, 0);
  set(A, 5, 1); c = run(0.05); const soon = c.yaw; c = run(0.5); ok('the rudder on a bumper comes on smoothly', soon > 0 && soon < 0.5 && c.yaw === 1, `${soon} ${c.yaw}`); set(A, 5, 0); c = run(0.5); ok('and goes', c.yaw === 0, c.yaw);
  na.length = 0; for (const i of [1, 2, 3, 8, 12, 13, 14, 15]) { set(A, i, 1); frame(); frame(); set(A, i, 0); frame(); } ok('its buttons, once each', na.join() === 'gear,smoke,exit,camera,lights,flaps,map,hud', na); na.length = 0; set(A, 0, 1); c = frame(); ok('A brakes, and no jump is asked for', c.brake === 1 && !na.length, `${c.brake} ${na}`); set(A, 0, 0);
  A.axes[2] = 1; run(0.5); const y = L.yaw; ok('looking right: as a drag of the picture to the right does', y < -1 && L.held === 2, `${y} ${L.held}`); A.axes[2] = 0; run(1); ok('it stays there a while', L.yaw === y && L.held === 1, `${L.yaw} ${L.held}`); run(2); ok('and is then the camera\'s again', L.held === 0, L.held);
  A.axes[3] = -1; run(0.3); const up = L.pitch; A.axes[3] = 0; n.settings.pads = { one: { over: true, by: {} } }; n.layout(); A.axes[3] = -1; run(0.3); ok('up looks up; the other way if asked', up < -0.3 && near(L.pitch, 0), `${up} ${L.pitch}`); A.axes[3] = 0; set(A, 11, 1); frame(); ok('pressed: straight ahead', L.yaw === 0 && L.pitch === 0, `${L.yaw}`); set(A, 11, 0); frame();
  k.setVehicle('car'); A.axes = [0.7, -1, 0, 0]; set(A, 7, 0.6); c = run(0.1); ok('a car: the trigger is the gas, the stick only steers', near(c.gas, 0.6) && c.roll > 0.5 && c.rev === 0, `${c.gas} ${c.roll} ${c.rev}`); A.axes = [0.7, 1, 0, 0]; set(A, 7, 0); set(A, 0, 1); c = run(0.1); ok('pulled back it doesn\'t brake; A is the handbrake', c.rev === 0 && c.gas === 0 && c.hand === 1, `${c.rev} ${c.hand}`); set(A, 0, 0);
  k.setVehicle('walk'); A.axes = [0, -0.6, 0, 0]; c = run(0.1); ok('on foot: a walk', c.walkY > 0.4 && c.walkY < 0.7 && !c.run, `${c.walkY} ${c.run}`); set(A, 10, 1); ok('the stick pressed: a run', frame().run); set(A, 10, 0); A.axes = [0, -1, 0, 0]; ok('or pushed all the way', run(0.1).run); A.axes = [0, 0, 0, 0]; na.length = 0; const was = c.throttle; set(A, 7, 1); for (const i of [0, 2, 3, 12]) { set(A, i, 1); frame(); set(A, i, 0); frame(); } ok('jump, repair, get in; no lights, and the vehicle\'s power is left alone', na.join() === 'jump,smoke,repair,exit' && frame().throttle === was, na); set(A, 7, 0);
  // set otherwise: kept for that controller alone
  k.setVehicle('plane'); frame(); na.length = 0; n.settings.pads = { one: { by: { gear: 6, more: 201 + 8 }, dead: 0.3 } }; A.axes = [0.25, 0, 0, 0, 0]; k.setThrottle(0.5); n.layout(); c = run(0.5); ok('a trigger that is an axis is let go until it is first touched; a wider dead zone', c.throttle === 0.5 && c.roll === 0, `${c.throttle} ${c.roll}`); A.axes[4] = 1; ok('and squeezed then', run(0.25).throttle > 0.65); A.axes[4] = -1; const T = frame().throttle; ok('and let go', run(0.2).throttle === T, T);
  set(A, 5, 1); frame(); set(A, 5, 0); frame(); set(A, 1, 1); frame(); set(A, 1, 0); frame(); ok('gear on another button, and no longer on its first', na.join() === 'gear', na); na.length = 0; A.axes[0] = 0;
  set(B, 1, 1); frame(); frame(); set(B, 1, 0); frame(); ok('the other controller picked up: its own layout', na.join() === 'gear' && n.padIs === 'two', `${na} ${n.padIs}`); na.length = 0; n.choosing = true; frame(); set(B, 2, 1); frame(); set(B, 2, 0); frame(); n.choosing = false; frame(); ok('while Settings asks for a button the game hears none', na.length === 0, na);
  const { chosen, readPad, HALF, WHOLE, DOES, named, table } = await import('../../src/padMap.js'), rest = readPad(gp('x', 0, { axes: [0, 0, -1, 0] })), now = (f) => { const g = gp('x', 0, { axes: [0, 0, -1, 0] }); f(g); return chosen(rest, readPad(g)); };
  ok('what was pressed', now((g) => set(g, 9, 1)) === 10 && now((g) => { g.axes[1] = -0.9; }) === HALF + 3 && now((g) => { g.axes[2] = 0.4; }) === WHOLE + 4 && now((g) => { g.axes[0] = 0.4; }) === null); ok('every one has a name', table({ by: {} }).every((b) => /^[A-Z]/.test(named(b))) && named(HALF + 7) === 'Right stick up', table({ by: {} }).map((b) => named(b)).join());
  ok('as many as the game knows', DOES.length === 26, DOES.length); S.pads.list = []; S.win.fire('gamepaddisconnected', { gamepad: A }); S.win.fire('gamepaddisconnected', { gamepad: B }); c = run(0.2); ok('unplugged: all let go', c.roll === 0 && c.brake === 0, JSON.stringify(c)); S.restore();
}

// a native app: no page between, the same answers
async function app(ok) {
  const S = await both(), { E } = S.link.way, c = E.ctlNew() >>> 0, held = E.halloc(30 * 8) >>> 0, { readPad, table } = await import('../../src/padMap.js'); table({ by: {} }).forEach((by, i) => E.ctlBind(c, i, by)); const out = (dt) => Array.from(new Float64Array(E.memory.buffer, E.ctlStep(c, dt) >>> 0, 19));
  const all = () => { const p = out(1 / 60), q = S.frame(1 / 60); return [outputs({ pitch: p[0], roll: p[1], yaw: p[2], throttle: p[3], brake: p[4], gas: p[5], rev: p[6], hand: p[7], walkX: p[8], walkY: p[9], run: p[10] }).join(), outputs(q).join()]; };
  RECTS.forEach((r, i) => E.ctlArea(c, i, ...r, i ? 0 : 100)); const R = dice(7); let bad = null, moved = new Set();
  for (let i = 0; i < 600 && !bad; i++) {
    const role = Math.floor(R() * 6), what = Math.floor(R() * 3), x = RECTS[role][0] + R() * RECTS[role][2], y = RECTS[role][1] + R() * RECTS[role][3], el = S.n.el.areas[role];
    E.ctlFinger(c, role, what, role, x, y); el.fire(['pointerdown', 'pointermove', 'pointerup'][what], { pointerId: role, clientX: x, clientY: y });
    const a = R() * 2 - 1, pressed = R() < 0.2 ? 2 : 0; if (i % 50 === 0) { S.win.fire('gamepadconnected', {}); } const pad = { axes: [a, 0, 0], buttons: Array.from({ length: 17 }, (_, b) => ({ value: pressed >> b & 1, pressed: !!(pressed >> b & 1) })) }; S.pads.list = [pad]; new Float64Array(E.memory.buffer, held, 30).set(readPad(pad)); E.ctlPad(c, 1, held);
    const [p, q] = all(); moved.add(q); if (p !== q) bad = `${i}: ${p} / ${q}`;
  }
  ok('fingers and pad straight into the C++ give what the page does', !bad && moved.size > 300, bad || moved.size); S.restore();
}

// the same script straight and three frames late: the same presses in the same order, and nothing left held
async function late(ok) {
  const play = async (n) => {
    const S = await both({ late: n }), R = dice(5), pick = (a) => a[Math.floor(R() * a.length)], el = S.n.el.areas, held = new Set(); for (let i = 0; i < 20; i++) S.frame();
    for (let i = 0; i < 600; i++) {
      if (R() < 0.3) { const k = pick(['g', 'v', 'c', 'h', 'w', 'd', '3', '8', ' ']); S.win.fire('keydown', { key: k, target: {} }); if (R() < 0.6) S.win.fire('keyup', { key: k, target: {} }); else held.add(k); }
      if (R() < 0.1) { for (const k of held) S.win.fire('keyup', { key: k, target: {} }); held.clear(); }
      if (R() < 0.2) { const role = pick([0, 2, 3, 4]), p = { pointerId: 1, clientX: RECTS[role][0] + 20, clientY: RECTS[role][1] + 20 }; el[role].fire('pointerdown', p); if (R() < 0.5) el[role].fire('pointerup', p); else { S.frame(); el[role].fire('pointerup', p); } }
      S.frame();
    }
    for (const k of held) S.win.fire('keyup', { key: k, target: {} }); S.win.fire('keydown', { key: '4', target: {} }); for (let i = 0; i < 200; i++) S.frame();
    const r = { acts: S.na.join(), end: outputs(S.c).join(), how: S.link.faults + S.link.P.lost, drawn: look(S.n.el).join('|') }; S.restore(); return r;
  };
  const a = await play(0), b = await play(3); ok('the same presses, in order, none lost or doubled', a.acts === b.acts && a.acts.split(',').length > 40, `${a.acts.length} ${b.acts.length}`); ok('the same at the end, nothing held', a.end === b.end && a.end === '0,0,0,0.4,0,0,0,0,0,0,false', `${a.end} / ${b.end}`); ok('and drawn', a.drawn === b.drawn && b.how === 0, `${a.drawn} / ${b.drawn}`);
}

export async function runCase(c) {
  const out = [], ok = (name, v, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!v, why: String(why) });
  await { traps, 'looking round': looking, 'a controller': controller, "the app's way in": app, 'three frames late': late }[c.id](ok);
  return out;
}

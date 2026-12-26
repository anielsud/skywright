// Node suite: the controls (kern/controls.h, kern/border/input.h, src/controls.js, src/controlsK.js) against the JavaScript they were (ref/controls.js): the same scripted keys, fingers, gamepad and
// tilt into both, for each kind of vehicle: every output, every press and every knob drawn, every frame. Then what the old one never had to be asked: presses shorter than a frame, fingers lost,
// the window left, pause, restart, two fingers, settings changed in flight, the app's way in, and the link three frames late.
import { makeLink } from '../../src/link.js';
import { OLD } from './ref/stepParts.js';
export const nodeSuite = { files: ['kern/controls.h', 'kern/border/input.h', 'kern/border.h', 'src/controls.js', 'src/controlsK.js', 'src/link.js', 'tools/test/ref/controls.js', 'tools/test/controlsk.js'], headless: true };
export const cases = () => [...['plane', 'car', 'rocket', 'walk', 'mixed'].flatMap((kind) => [1, 2].map((seed) => ({ id: `${kind} ${seed}`, kind, seed }))), { id: 'traps' }, { id: 'looking round' }, { id: "the app's way in" }, { id: 'three frames late' }].map((c) => ({ cost: 1, ...c }));

const dice = (q) => () => (q = (q * 16807) % 2147483647) / 2147483647;
// ---- a page of two control sets: a window both hear, and elements of each one's own where the old one looks for them
let Controls, ControlsK, Old, KEYS, ROLES, connected = null; // (both modules listen for gamepads once, as they're read: on a window of ours that every case's passes on to)
async function modules() {
  if (Old) return; const bus = listeners(), had = globalThis.window; globalThis.window = { addEventListener: bus.add };
  try { ({ Controls, KEYS, ROLES } = await import('../../src/controls.js?heard')); /* (one of our own: another suite in this worker may have read it already, on a window without a pad) */ ({ ControlsK } = await import('../../src/controlsK.js')); ({ Controls: Old } = await import('./ref/controls.js')); } finally { globalThis.window = had; }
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
async function both({ old = true, late = 0 } = {}) {
  await modules(); const P = page(), link = makeLink(), oa = [], na = [], o = old ? new Old(element(), (a) => oa.push(a)) : null, woke = [];
  const n = new Controls(element(), (a) => na.push(a), { link, wake: () => woke.push(1) }), k = OLD(new ControlsK(link));
  const held = globalThis.SKY_LINK_LATE; globalThis.SKY_LINK_LATE = late; try { await link.open(); } finally { globalThis.SKY_LINK_LATE = held; }
  k.open(); n.ready(); n.enabled = true; if (o) o.enabled = true; n.showTouch(true); if (o) o.showTouch(true);
  const setVehicle = (kind) => { o?.setVehicle(kind); n.setVehicle(kind); k.setVehicle(kind); }, setThrottle = (t) => { o?.setThrottle(t); k.setThrottle(t); };
  // a frame as main.js has it
  let c = null; const frame = (dt = 1 / 60, paused = false) => { n.poll(); link.frame(); n.draw(); if (paused) { k.idle(); return null; } c = k.step(dt); for (const a of k.acts) na.push(a); link.frame(); n.draw(); return c; };
  return { ...P, link, o, n, k, oa, na, woke, setVehicle, setThrottle, frame, get c() { return c; } };
}
const FIELDS = ['pitch', 'roll', 'yaw', 'throttle', 'brake', 'gas', 'rev', 'hand', 'walkX', 'walkY', 'run'];
const outputs = (o) => FIELDS.map((f) => (f === 'run' ? !!o[f] : (o[f] ?? 0) + 0));
// what's drawn: the numbers to a thousandth of a pixel (they cross as 32-bit), the words as they are
const look = (el) => { const E = el.areas, q = (s) => el.at(s).style, st = q('.t-stick'); return [q('.t-thr-knob').bottom, q('.t-thr-fill').height, el.at('.t-thr-label').textContent, q('.t-rud-knob').transform, st.left, st.top, st.right, st.bottom, el.at('.t-stick').classList.contains('live') ? 'live' : '', q('.t-stick-knob').transform, ...[3, 4, 5].map((i) => (E[i].classList.contains('on') ? 'on' : ''))].map((v) => v ?? ''); };
const sameLook = (a, b) => a.every((x, i) => { const N = /-?\d+(\.\d+)?(e-?\d+)?/g, p = x.match(N) || [], q = b[i].match(N) || []; return x.replace(N, '#') === b[i].replace(N, '#') && p.length === q.length && p.every((v, j) => Math.abs(v - q[j]) < 1e-3); });
const fire = (S, el, role, type, e) => { for (const c of [S.o, S.n]) if (c) c.el.areas[role].fire(type, { pointerId: e.id, clientX: e.x, clientY: e.y }); };
const EXTRA = ['W', 'S', 'A', 'D', 'E', 'Q', 'F', 'R', 'G', 'P', 'Tab', 'z', 'F5', 'Meta'];

async function run(c, ok) {
  const S = await both(), KEYSET = [...KEYS, ...EXTRA], R = dice(c.seed * 977 + c.kind.length), pick = (a) => a[Math.floor(R() * a.length)], near = (r) => ({ x: r[0] + (R() * 1.8 - 0.4) * r[2], y: r[1] + (R() * 1.8 - 0.4) * r[3] });
  const kinds = ['plane', 'car', 'rocket', 'walk']; let kind = c.kind === 'mixed' ? 'plane' : c.kind; S.setVehicle(kind); S.setThrottle(0);
  const down = new Set(), fingers = new Map(), pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }; let bad = null, motion = 0, seen = { acts: 0, moved: 0, tilted: 0, padded: 0 }, was = null;
  const key = (type, k) => { const got = S.win.fire(type, { key: k, target: { tagName: 'BODY' } }); return got; };
  const lift = (id) => { const f = fingers.get(id); fingers.delete(id); fire(S, 0, f.role, pick(['pointerup', 'pointercancel']), { id, ...near(RECTS[f.role]) }); };
  for (let i = 0; i < 2500 && !bad; i++) {
    if (c.kind === 'mixed' && R() < 0.01) { for (const id of [...fingers.keys()]) lift(id); S.frame(); S.o.update(1 / 60); kind = pick(kinds); S.setVehicle(kind); }
    for (let e = Math.floor(R() * 4); e > 0; e--) {
      const w = R();
      if (w < 0.3) { const k = down.size && R() < 0.5 ? pick([...down]) : pick(KEYSET), up = down.has(k) && R() < 0.8; const [a, b] = key(up ? 'keyup' : 'keydown', k); up ? down.delete(k) : down.add(k); const first = !up; if (first && a && !b) bad = `${i}: the browser is left to act on ${k}`; }
      else if (w < 0.55) { const role = pick([0, 0, 1, 2, 3, 4, 5]), id = 1 + Math.floor(R() * 4), p = near(RECTS[role]); if (fingers.has(id)) continue; fingers.set(id, { role }); fire(S, 0, role, 'pointerdown', { id, ...p }); }
      else if (w < 0.72 && fingers.size) { const id = pick([...fingers.keys()]), { role } = fingers.get(id); if (role < 3) fire(S, 0, role, 'pointermove', { id, ...near(RECTS[role]) }); }
      else if (w < 0.8 && fingers.size) lift(pick([...fingers.keys()]));
      else if (w < 0.86) { if (R() < 0.1) { const on = !S.pads.list.length || R() < 0.7; S.pads.list = on ? [null, pad] : []; S.win.fire(on ? 'gamepadconnected' : 'gamepaddisconnected', {}); } pad.axes = [0, 1, 2, 3].map(() => (R() < 0.4 ? (R() - 0.5) * 0.3 : R() < 0.3 ? 0 : R() * 2 - 1)); for (const b of [0, 1, 2, 3, 4, 5, 6, 7, 9]) if (R() < 0.15) { const v = R() < 0.5 ? 0 : R(); pad.buttons[b] = { value: v, pressed: v > 0.5 }; } }
      else if (w < 0.93) { if (R() < 0.1) S.screenIs.orientation.angle = pick([0, 90, 180, 270]); motion++; S.win.fire('devicemotion', { accelerationIncludingGravity: { x: (R() - 0.5) * 14, y: (R() - 0.5) * 14, z: 5 } }); }
      else if (w < 0.945) { const v = R() < 0.5; S.o.invert = v; S.n.invert = v; }
      else if (w < 0.96) { const m = R() < 0.6 ? 'tilt' : 'stick'; S.o.setMode(m); S.n.setMode(m); }
      else if (w < 0.97) { S.o.calibrate(); S.n.calibrate(); }
      else if (w < 0.975 && !fingers.size) { S.win.fire('blur', {}); down.clear(); }
      else if (w < 0.985) { S.link.frame(); S.setThrottle(R() * 1.4 - 0.2); } /* (the game's own setting of it, between two frames: what the page sent has come) */
      else if (R() < 0.3) { down.clear(); for (const k of KEYSET) key('keyup', k); }
    }
    const dt = pick([1 / 60, 1 / 60, 1 / 30, 0.1, 1 / 120]); S.frame(dt); const O = S.o.update(dt), a = outputs(O), b = outputs(S.c);
    if (a.some((v, j) => v !== b[j])) bad = `${i} (${kind}): ${FIELDS.filter((f, j) => a[j] !== b[j]).map((f) => `${f} ${O[f]} / ${S.c[f]}`)}`;
    else if (S.oa.join() !== S.na.join()) bad = `${i} (${kind}): presses ${S.oa.slice(-4)} / ${S.na.slice(-4)}`;
    else if (!sameLook(look(S.o.el), look(S.n.el))) bad = `${i} (${kind}): drawn ${look(S.o.el).join('|')} / ${look(S.n.el).join('|')}`;
    if (was && was !== b.join()) seen.moved++; was = b.join(); if (S.o.mode === 'tilt' && motion) seen.tilted++; if (S.pads.list.length) seen.padded++; seen.acts = S.na.length;
  }
  ok('every output, press and knob, every frame', !bad, bad); ok('and the script did something', seen.moved > 800 && seen.acts > 20 && seen.tilted > 100 && seen.padded > 300, JSON.stringify(seen)); ok('no faults, nothing lost', !S.link.faults && !S.link.P.lost); S.restore();
}

async function traps(ok) {
  const S = await both({ old: false }), { n, k, na, frame } = S, el = n.el.areas, at = (role, type, id, x = RECTS[role][0] + RECTS[role][2] / 2, y = RECTS[role][1] + RECTS[role][3] / 2) => el[role].fire(type, { pointerId: id, clientX: x, clientY: y }), key = (type, key, tag = 'BODY') => S.win.fire(type, { key, target: { tagName: tag } });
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
  B[2] = { value: 1, pressed: true }; frame(1 / 60, true); frame(); ok('one still held as play goes on is a press then', na.join() === 'flaps', na); B[2] = { value: 0, pressed: false }; frame(); na.length = 0;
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

// the view turned by fingers and the mouse, pinched and wheeled: as the old cameras heard them on the picture itself (ref/cameras.js), and whether it's held, was a moment ago, or is left alone
async function looking(ok) {
  const S = await both({ old: false }), { CameraRig } = await import('./ref/cameras.js'), dom = element(), R = dice(23), L = S.k.look(), real = performance.now; let t = 5000, bad = '', n = [0, 0, 0], far = 0; dom.addEventListener = dom.addEventListener.bind(dom);
  performance.now = () => t; try {
    const o = new CameraRig({}, dom), down = new Set(); S.n.view(dom); const id = () => [...down][Math.floor(R() * down.size)], at = (i) => ({ pointerId: i, clientX: R() * 900, clientY: R() * 700 });
    for (let i = 0; i < 6000 && !bad; i++) {
      for (let e = i % 500 > 250 ? 0 : Math.floor(R() * 3); e > 0; e--) { /* (then left alone for four seconds) */
        const w = R(); if (w < 0.12 && down.size < 3) { const k = 1 + Math.floor(R() * 5); down.add(k); dom.fire('pointerdown', at(k)); } else if (w < 0.6) dom.fire('pointermove', at(down.size && R() < 0.9 ? id() : 9)); else if (w < 0.8 && down.size) { const k = id(); down.delete(k); dom.fire(R() < 0.8 ? 'pointerup' : 'pointercancel', at(k)); } else if (w < 0.85) dom.fire('wheel', { deltaY: R() * 400 - 200 });
      }
      if (i % 500 > 250) for (const k of [...down]) { down.delete(k); dom.fire('pointerup', at(k)); } if (i % 97 === 0) { S.link.frame(); o.look.yaw = L.yaw = 0.2; o.look.pitch = L.pitch = -0.1; } /* (the cameras ease it back) */
      const was = o.dragging ? 2 : t - (o.lastDrag || 0) <= 2500 ? 1 : 0; S.frame(1 / 64); t += 1000 / 64; const now = o.dragging ? 2 : t - (o.lastDrag || 0) <= 2500 ? 1 : 0; n[L.held]++; far = Math.max(far, L.dist);
      if (L.held !== now && L.held !== was) bad = `${i}: held ${L.held}, not ${now}`; for (const k of ['yaw', 'pitch', 'dist']) if (Math.abs(o.look[k] - L[k]) > 1e-9) bad = `${i}: ${k} ${L[k]}, not ${o.look[k]}`;
    }
  } finally { performance.now = real; S.restore(); }
  ok('the view turns, nears and rests as it did', !bad && Math.min(...n) > 300 && far > 2, bad || n.join());
}

// a native app: no page between, the same answers
async function app(ok) {
  const S = await both({ old: false }), { E } = S.link.way, c = E.ctlNew() >>> 0, out = (dt) => Array.from(new Float64Array(E.memory.buffer, E.ctlStep(c, dt) >>> 0, 19));
  const all = () => { const p = out(1 / 60), q = S.frame(1 / 60); return [outputs({ pitch: p[0], roll: p[1], yaw: p[2], throttle: p[3], brake: p[4], gas: p[5], rev: p[6], hand: p[7], walkX: p[8], walkY: p[9], run: p[10] }).join(), outputs(q).join()]; };
  RECTS.forEach((r, i) => E.ctlArea(c, i, ...r, i ? 0 : 100)); const R = dice(7); let bad = null, moved = new Set();
  for (let i = 0; i < 600 && !bad; i++) {
    const role = Math.floor(R() * 6), what = Math.floor(R() * 3), x = RECTS[role][0] + R() * RECTS[role][2], y = RECTS[role][1] + R() * RECTS[role][3], el = S.n.el.areas[role];
    E.ctlFinger(c, role, what, role, x, y); el.fire(['pointerdown', 'pointermove', 'pointerup'][what], { pointerId: role, clientX: x, clientY: y });
    const a = R() * 2 - 1, pressed = R() < 0.2 ? 2 : 0; if (i % 50 === 0) { S.win.fire('gamepadconnected', {}); } const pad = { axes: [a, 0, 0], buttons: Array.from({ length: 17 }, (_, b) => ({ value: pressed >> b & 1, pressed: !!(pressed >> b & 1) })) }; S.pads.list = [pad]; E.ctlPad(c, 1, a, 0, 0, 0, 0, 0, pressed);
    const [p, q] = all(); moved.add(q); if (p !== q) bad = `${i}: ${p} / ${q}`;
  }
  ok('fingers and pad straight into the C++ give what the page does', !bad && moved.size > 300, bad || moved.size); S.restore();
}

// the same script straight and three frames late: the same presses in the same order, and nothing left held
async function late(ok) {
  const play = async (n) => {
    const S = await both({ old: false, late: n }), R = dice(5), pick = (a) => a[Math.floor(R() * a.length)], el = S.n.el.areas, held = new Set(); for (let i = 0; i < 20; i++) S.frame();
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
  if (c.kind) await run(c, ok); else await { traps, 'looking round': looking, "the app's way in": app, 'three frames late': late }[c.id](ok);
  return out;
}

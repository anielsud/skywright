// The on-screen controls as they look (stick, throttle, rudder, pedals, buttons), and what only the page can hear: keys, fingers on them, the gamepad, the device's tilt. All of it goes to the game
// (link.js, `input`), where it's made into the flight's controls (kern/controls.h); what comes back is where the knobs are, and the presses a key made.
import { link as theLink } from './link.js';

export const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 's', 'a', 'd', 'q', 'e', 'Shift', 'r', '=', '+', 'Control', 'f', '-', 'b', ' ', 'g', 'v', 'c', 'p', 'Escape', 'h', 'm', 'l', '`', 'x', 'Enter', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']; // (kern/controls.h Key)
export const ACTS = ['gear', 'flaps', 'camera', 'smoke', 'pause', 'hud', 'map', 'lights', 'debug', 'jump', 'exit', 'repair']; // (Act)
export const ROLES = ['stick', 'throttle', 'rudder', 'gas', 'brake', 'handbrake']; // (Role: an element's data-touch)
const DOWN = 0, MOVE = 1, UP = 2, CANCEL = 3, OWN = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'g', 'v', 'c', 'p', 'Escape', 'h', 'm', 'l', '`', 'x', 'Enter']); // (keys the browser mustn't also act on)

// gamepads: the browser reports one only after its first button press (gamepadconnected), so there's nothing to poll before
let PADS = 0;
if (typeof window !== 'undefined') { window.addEventListener('gamepadconnected', () => PADS++); window.addEventListener('gamepaddisconnected', () => { PADS = Math.max(0, PADS - 1); }); }
export class Controls {
  // onAction: a press (a button here, or a key, as the game reads it); wake: called inside a key's own event (sound can only start there); pressed: a key's press, which the game has done already
  constructor(root, onAction, { link = theLink, wake = null, pressed = null } = {}) {
    this.root = root; this.onAction = onAction; this.link = link; this.wake = wake;
    this.vehicle = 'plane'; this.mode = 'stick'; this.inverted = false; // mode: stick | tilt
    this.enabled = false; this.up = false; this.fingers = ROLES.map(() => new Set()); this.looking = new Set(); this.lying = []; this.drawn = ''; this.padSent = '0';
    link.on('input.act', (n) => (pressed || this.onAction)(ACTS[n]));
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.blur());
    window.addEventListener('resize', () => this.measure());
    this.buildTouch();
  }
  // once the link is open: what was set before it
  ready() { this.up = true; this.how(); this.measure(); }
  send(what, ...a) { if (this.up) this.link.do(`input.${what}`, ...a); }
  // (a key let go is always heard: while a flight loads, or in a text box, it would stay held)
  key(e, down) {
    const tag = e.target?.tagName; if (down && (!this.enabled || tag === 'INPUT' || tag === 'TEXTAREA')) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, code = KEYS.indexOf(k); if (code < 0) return;
    const walk = this.vehicle === 'walk';
    if (down && (walk ? k === 'r' || (OWN.has(k) && k !== 'g' && k !== 'v' && k !== 'l') : OWN.has(k))) { e.preventDefault(); this.wake?.(); }
    this.send('key', code, down ? 1 : 0);
  }
  // the picture itself: a finger or the mouse turns the view, two fingers or the wheel bring it nearer
  view(dom) {
    for (const [t, what] of [['pointerdown', DOWN], ['pointermove', MOVE], ['pointerup', UP], ['pointercancel', CANCEL]]) dom.addEventListener(t, (e) => { const on = this.looking; if (what === DOWN) on.add(e.pointerId); else if (!on.has(e.pointerId)) return; if (what > MOVE) on.delete(e.pointerId); this.send('finger', ROLES.length, what, e.pointerId, e.clientX, e.clientY); });
    dom.addEventListener('wheel', (e) => { this.send('wheel', e.deltaY); e.preventDefault(); }, { passive: false });
  }
  blur() { for (const s of this.fingers) s.clear(); this.send('blur'); }
  set invert(v) { this.inverted = !!v; this.how(); } get invert() { return this.inverted; }
  how() { this.send('how', +this.inverted, +(this.mode === 'tilt'), +/iPhone|iPad/.test(navigator.userAgent)); } // (iOS gives gravity the other way round sideways)

  buildTouch() {
    const el = document.createElement('div'); el.className = 'touch'; el.innerHTML = `
      <div class="t-left">
        <div class="t-pedals"><div class="t-pedal brake" data-touch="brake"><b>BRAKE</b><small>hold to reverse</small></div><div class="t-pedal gas" data-touch="gas"><b>GAS</b></div></div>
        <div class="t-throttle" data-touch="throttle"><div class="t-thr-fill"></div><div class="t-thr-knob"><span>THR</span></div><div class="t-thr-label">0%</div></div>
        <div class="t-rudder" data-touch="rudder"><div class="t-rud-knob"></div><span class="t-rud-label">RUDDER</span></div>
      </div>
      <div class="t-stick-zone" data-touch="stick"><div class="t-stick"><div class="t-stick-ring"></div><div class="t-stick-knob"></div></div></div>
      <div class="t-buttons">
        <button data-act="brake" data-touch="handbrake" class="t-btn hold">BRAKE</button>
        <button data-act="gear" data-touch class="t-btn">GEAR</button>
        <button data-act="flaps" data-touch class="t-btn">FLAPS</button>
        <button data-act="smoke" data-touch class="t-btn">SMOKE</button>
        <button data-act="jump" data-touch class="t-btn foot">JUMP</button>
        <button data-act="exit" data-touch class="t-btn exit">GET OUT</button>
        <button data-act="repair" data-touch class="t-btn repair">REPAIR</button>
      </div>`;
    this.root.appendChild(el); this.el = el;
    this.st = el.querySelector('.t-stick'); this.knob = el.querySelector('.t-stick-knob'); this.rudKnob = el.querySelector('.t-rud-knob');
    this.thrKnob = el.querySelector('.t-thr-knob'); this.thrFill = el.querySelector('.t-thr-fill'); this.thrLabel = el.querySelector('.t-thr-label'); this.handBtn = el.querySelector('[data-act="brake"]');
    // Floating stick: touch anywhere in the big right-hand zone and the stick centres under the thumb. Car pedals: hold to press (each its own finger, so gas + steer + brake all work together)
    this.areas = [el.querySelector('.t-stick-zone'), el.querySelector('.t-throttle'), el.querySelector('.t-rudder'), el.querySelector('.t-pedal.gas'), el.querySelector('.t-pedal.brake'), this.handBtn];
    this.pedals = [this.areas[3], this.areas[4]];
    this.areas.forEach((a, role) => this.finger(a, role));
    el.querySelectorAll('.t-btn').forEach((b) => { if (b !== this.handBtn) b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onAction(b.dataset.act); }); });
  }
  // a finger on one of the game's areas: passed on as it is, from where it came down until it lifts (the first three are dragged: they keep it, wherever it goes)
  finger(el, role) {
    const ids = this.fingers[role], dragged = role < 3, say = (what, e) => this.send('finger', role, what, e.pointerId, e.clientX, e.clientY);
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); if (dragged) try { el.setPointerCapture(e.pointerId); } catch { /* synthetic or stale pointer */ }
      this.measure(); ids.add(e.pointerId); say(DOWN, e);
    });
    if (dragged) el.addEventListener('pointermove', (e) => { if (ids.has(e.pointerId)) say(MOVE, e); });
    for (const [ev, what] of dragged ? [['pointerup', UP], ['pointercancel', CANCEL], ['lostpointercapture', CANCEL]] : [['pointerup', UP], ['pointercancel', CANCEL], ['pointerleave', UP]])
      el.addEventListener(ev, (e) => { if (ids.delete(e.pointerId)) say(what, e); });
  }
  // where the areas lie, told again when it has changed
  measure() {
    if (!this.up) return;
    this.areas.forEach((a, role) => {
      const r = a.getBoundingClientRect(), v = [r.left, r.top, r.width, r.height, role ? 0 : this.st.offsetWidth / 2], s = v.join();
      if (s !== this.lying[role]) { this.lying[role] = s; this.send('area', role, ...v); }
    });
  }
  // once a frame of the page's, before the link's: the gamepad, if anything on it has changed
  poll() {
    if (!this.enabled || !(PADS > 0 || this.padSent !== '0')) return; // (polled only once one has connected: the call costs every frame, #469)
    let gp = null; for (const g of (PADS > 0 && navigator.getGamepads ? navigator.getGamepads() : [])) if (g) { gp = g; break; }
    const v = gp ? [1, gp.axes[0] || 0, gp.axes[1] || 0, gp.axes[2] || 0, gp.buttons[0]?.value || 0, gp.buttons[6]?.value || 0, gp.buttons[7]?.value || 0, gp.buttons.reduce((m, b, i) => (b.pressed && i < 32 ? m + 2 ** i : m), 0)] : [0, 0, 0, 0, 0, 0, 0, 0], s = gp ? v.join() : '0';
    if (s !== this.padSent) { this.padSent = s; this.send('pad', ...v); }
  }
  // and after it: the knobs where the game says they are
  draw() {
    const v = this.link.P.input; if (!v) return;
    const { thr: t, pct, rudX, live, sx, sy, kx, ky, held } = v, s = [t, pct, rudX, live, sx, sy, kx, ky, held].join(); if (s === this.drawn) return; this.drawn = s;
    this.thrKnob.style.bottom = `calc(${t * 100}% - ${t * 40}px)`;
    this.thrFill.style.height = `${t * 100}%`;
    this.thrLabel.textContent = pct < 0 ? 'MAX' : `${pct}%`;
    this.rudKnob.style.transform = rudX ? `translateX(${rudX}px)` : '';
    const st = this.st.style; st.left = live ? `${sx}px` : ''; st.top = live ? `${sy}px` : ''; st.right = st.bottom = live ? 'auto' : '';
    this.st.classList.toggle('live', !!live); this.knob.style.transform = live ? `translate(${kx}px, ${ky}px)` : '';
    this.pedals.forEach((b, i) => b.classList.toggle('on', !!(held & (1 << i)))); this.handBtn.classList.toggle('on', !!(held & 4));
  }
  showTouch(on) { this.el.style.display = on ? '' : 'none'; if (on) this.measure(); else { for (const s of this.fingers) s.clear(); this.send('lift'); } }
  // the GET OUT / GET IN button: shown when there's somewhere to go ('out': stopped in the vehicle; 'in': on foot,
  // next to it), hidden otherwise
  setExit(state) {
    if (state === this.exitState) return; this.exitState = state;
    this.el.classList.toggle('can-exit', !!state);
    this.el.querySelector('[data-act="exit"]').textContent = state === 'in' ? 'GET IN' : 'GET OUT';
  }
  // the REPAIR button: on foot, facing the vehicle while it's damaged (main.js canRepair)
  setRepair(on) { if (!!on === !!this.repairOn) return; this.repairOn = !!on; this.el.classList.toggle('can-repair', !!on); }
  // Cars get pedals (GAS / BRAKE-then-reverse) instead of the throttle and rudder sliders, and a handbrake button;
  // rockets keep the plane layout but the rudder slider rolls.
  setVehicle(kind, { bike = false } = {}) {
    this.vehicle = kind;
    this.el.classList.toggle('car', kind === 'car'); this.el.classList.toggle('rocket', kind === 'rocket'); this.el.classList.toggle('walk', kind === 'walk');
    this.el.querySelector('.t-rud-label').textContent = kind === 'rocket' ? 'ROLL' : 'RUDDER';
    this.el.querySelector('[data-act="brake"]').textContent = bike ? 'SKID' : kind === 'car' ? 'HANDBRAKE' : 'BRAKE'; // (on a bike it locks the back wheel)
    this.measure();
  }
  setMode(mode) {
    this.mode = mode;
    this.el.classList.toggle('tilt', mode === 'tilt');
    if (mode === 'tilt') this.enableTilt();
    this.how(); this.measure();
  }
  async enableTilt() {
    try { if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) await DeviceMotionEvent.requestPermission(); } catch (e) { /* ignore */ }
    if (this.tiltBound) return;
    this.tiltBound = true;
    window.addEventListener('devicemotion', (e) => {
      const a = e.accelerationIncludingGravity; if (!a || a.x === null) return;
      this.send('tilt', a.x, a.y, (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0);
    });
  }
  calibrate() { this.send('calibrate'); }
}

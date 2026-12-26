// The game's side of the controls (kern/controls.h), for what of the game is still JavaScript (main.js): a frame of them stepped, the throttle and the vehicle set. The same controls the page's
// keys and fingers move through the link (border/input.h). Also the tools' door to them (window.__sky.controls).
import { link as theLink } from './link.js';
import { ACTS, KEYS } from './controls.js';

const VEHICLES = ['plane', 'car', 'rocket', 'walk']; // (kern/controls.h Vehicle)
export class ControlsK {
  constructor(link = theLink) {
    this.link = link; this.p = 0; this.vehicle = 'plane'; this.acts = []; this.moved = false;
    this.c = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, gas: 0, rev: 0, hand: 0, walkX: 0, walkY: 0, run: false };
    const pedal = (which) => ({ set: (v) => this.E.ctlPedal(this.p, which, v ? 1 : 0), enumerable: true });
    this.pedal = Object.defineProperties({}, { gas: pedal(0), brake: pedal(1) });
    const hold = (k, down) => this.E.ctlKey(this.p, KEYS.indexOf(k), down);
    this.keys = { add: (k) => hold(k, 1), delete: (k) => hold(k, 0), clear: () => KEYS.forEach((k) => hold(k, 0)) };
  }
  open() { this.E = this.link.way.E; this.p = this.E.ctlOf(this.link.way.p) >>> 0; }
  setThrottle(t) { this.E.ctlThrottle(this.p, t); this.moved = true; }
  setVehicle(kind) { this.vehicle = kind; this.E.ctlVehicle(this.p, VEHICLES.indexOf(kind)); }
  // -> the controls to fly with, this frame (acts: the presses the pad made meanwhile; moved: the throttle isn't where the page last heard it was)
  step(dt) { this.E.ctlStep(this.p, dt); return this.take(); }
  // as the last step left them
  take() {
    const c = this.c, at = this.E.ctlOut(this.p) >>> 0, O = new Float64Array(this.E.memory.buffer, at, 19);
    c.pitch = O[0]; c.roll = O[1]; c.yaw = O[2]; c.throttle = O[3]; c.brake = O[4]; c.gas = O[5]; c.rev = O[6]; c.hand = O[7]; c.walkX = O[8]; c.walkY = O[9]; c.run = !!O[10];
    if (O[11]) this.moved = true; this.acts.length = 0; for (let i = 0; i < O[12]; i++) this.acts.push(ACTS[O[13 + i]]); return c;
  }
  idle(dt = 0) { if (this.p) this.E.ctlIdle(this.p, dt); }
  // which way the view has been turned (kern/controls.h Look), for the cameras (cameras.js) to read and set
  look() {
    const K = this, at = (i) => ({ get: () => new Float64Array(K.E.memory.buffer, K.E.ctlLook(K.p) >>> 0, 3)[i], set: (v) => { new Float64Array(K.E.memory.buffer, K.E.ctlLook(K.p) >>> 0, 3)[i] = v; }, enumerable: true });
    return Object.defineProperties({}, { yaw: at(0), pitch: at(1), dist: at(2), held: { get: () => K.E.ctlHeld(K.p) } });
  }
}

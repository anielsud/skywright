// The game's side of the controls (kern/controls.h), for what of the game is still JavaScript (main.js): the throttle and the vehicle set. The same controls the page's
// keys and fingers move through the link (border/input.h). Also the tools' door to them (window.__sky.controls).
import { link as theLink } from './link.js';
import { KEYS } from './controls.js';

const VEHICLES = ['plane', 'car', 'rocket', 'walk']; // (kern/controls.h Vehicle)
export class ControlsK {
  constructor(link = theLink) {
    this.link = link; this.p = 0; this.vehicle = 'plane';
    const pedal = (which) => ({ set: (v) => this.E.ctlPedal(this.p, which, v ? 1 : 0), enumerable: true });
    this.pedal = Object.defineProperties({}, { gas: pedal(0), brake: pedal(1) });
    const hold = (k, down) => this.E.ctlKey(this.p, KEYS.indexOf(k), down);
    this.keys = { add: (k) => hold(k, 1), delete: (k) => hold(k, 0), clear: () => KEYS.forEach((k) => hold(k, 0)) };
  }
  open() { this.E = this.link.way.E; this.p = this.E.ctlOf(this.link.way.p) >>> 0; }
  setThrottle(t) { this.E.ctlThrottle(this.p, t); }
  setVehicle(kind) { this.vehicle = kind; this.E.ctlVehicle(this.p, VEHICLES.indexOf(kind)); }
  idle(dt = 0) { if (this.p) this.E.ctlIdle(this.p, dt); }
  // which way the view has been turned (kern/controls.h Look), for the cameras (cameras.js) to read and set
  look() {
    const K = this, at = (i) => ({ get: () => new Float64Array(K.E.memory.buffer, K.E.ctlLook(K.p) >>> 0, 3)[i], set: (v) => { new Float64Array(K.E.memory.buffer, K.E.ctlLook(K.p) >>> 0, 3)[i] = v; }, enumerable: true });
    return Object.defineProperties({}, { yaw: at(0), pitch: at(1), dist: at(2), held: { get: () => K.E.ctlHeld(K.p) } });
  }
}

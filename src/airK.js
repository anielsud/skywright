// The air of a frame: its light, haze and sky as the materials take them, made in the game's module (kern/air.h) from the World's weather
// (kern/weather.h). Here: the camera and the tier's looks (quality.js) put in, once a frame, by whichever layer comes first, and the frame-wide slots handed on as
// the core's finished records (layers/frameGlobals.js). The layers of the sky, the clouds, the water and the weather read what was made of them where it lies (kern/skies.h, waters.h).
import { noWorld } from './worldK.js';
import { show, DRAWN } from './showK.js';
import { HDR, SHADE, LOOK, GROUND_LOOK } from './gfx/quality.js';

// what the ground photos' white balance (satWB) is multiplied by above Low: the sky's light is toned there (quality.js GROUND_LOOK hemi, env: a strong blue,
// the only light in shade, where a street's is a cool grey: its colour is drawn in at the same luminance), and the photo must be divided by the light as drawn
export const wbK = [1, 1, 1];
const cells = (s) => { const m = new Map(); let k = 0; for (const x of s.trim().split(' ')) { const [n, w] = x.split(':'); m.set(n, [k, +w]); k += +w; } m.size_ = k; return m; };

class AirK {
  constructor() {
    const E = (this.E = noWorld().E); this.p = E.airNew() >>> 0; this.i = E.airIn(this.p) >>> 0; this.w = E.airWb(this.p) >>> 0; this.O = E.answer() >>> 0; this.n = -1; this.flight = null; this.buf = null; const S = show(); S.air = this.p; this.line = S.line(DRAWN.air, E, this.p, null, { id: 'the air', place: -1 }); /* (before all that reads it) */ this.line.done = () => { const w = this.heap.WB; wbK[0] = w[0]; wbK[1] = w[1]; wbK[2] = w[2]; }; this.told = null;
    const b = new Uint8Array(E.memory.buffer), a = E.anames() >>> 0; let e = a; while (b[e]) e++; const [i, o] = new TextDecoder().decode(b.slice(a, e)).split('|'); this.ins = cells(i); this.outs = cells(o);
  }
  get heap() { const b = this.E.memory.buffer; if (b !== this.buf) { this.buf = b; this.I = new Float64Array(b, this.i, this.ins.size_); this.WB = new Float64Array(b, this.w, 3); this.o = new Float64Array(b, this.O, 8); } return this; }
  // this frame's (n: its number), asked for by the first layer that needs it; made at the frame's start (kern/show.h)
  step(flight, scene, camera, n) {
    if (n === this.n && this.flight?.deref() === flight) return; this.n = n; if (this.flight?.deref() !== flight) this.flight = flight ? new WeakRef(flight) : null; /* (weak: this outlives every flight, and one holds its World) */ const W = flight?.world, I = this.heap.I; if (!W?.wx?.p) return;
    let k = this.ins.get('exposure')[0]; for (const v of [W.renderer?.toneMappingExposure ?? 1, HDR.on, HDR.gain, HDR.threshold, LOOK.on, LOOK.env, LOOK.k, LOOK.glass, LOOK.sheen, SHADE.on, SHADE.fill, GROUND_LOOK.hemi, GROUND_LOOK.env, GROUND_LOOK.film]) I[k++] = +v;
    const e = camera.position; k = this.ins.get('eye')[0]; I[k] = e.x; I[k + 1] = e.y; I[k + 2] = e.z; I.set(camera.projectionMatrix.elements, k + 3); I.set(camera.matrixWorldInverse.elements, k + 19); I[k + 35] = W.crowd?.on ? W.crowd.t : 0;
    this.line.v[0] = W.wx.p; this.line.go(true);
  }
  // the frame-wide slots (fresh: the core has none of them yet)
  slots(def, fresh) { const l = (this.told ||= show().line(DRAWN.slots, this.E, this.p, null, def)); l.v[0] = fresh ? 1 : 0; l.go(true); }
  // what was made (tools, tests): a cell's numbers
  cell(name) { const [k, n] = this.outs.get(name), at = this.E.airIn(this.p) + this.ins.size_ * 16; return new Float32Array(this.E.memory.buffer, at + k * 4, n); }
}
let one = null;
export const air = () => (one ||= new AirK()); // (it lives as long as the page, in the module no World is in)

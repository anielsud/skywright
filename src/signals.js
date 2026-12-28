// Traffic lights (#228): a city's crossroads run signals, as their squares have them (kern/ways.h Joint, Post: the junctions, their groups, the posts' places; cars stop by them, kern/driving.h). The lights are
// drawn at the junctions near the camera, their poles put up and their lamps lit by kern/movers.h Lights.
import { noWorld } from './worldK.js';

export class Signals {
  constructor() { const E = (this.E = noWorld().E); this.p = E.sgNew() >>> 0; this.K = this; } /* (p: the module's; K: what draws them reads that, gfx/layers/traffic.js) */
  dispose() { if (this.p) this.E.sgEnd(this.p); this.p = 0; this.K = null; }
}

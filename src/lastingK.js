import { keep, letGo } from './lentK.js';
import { show, DRAWN } from './showK.js';
// What C++ draws and keeps for as long as its World stands (kern/cityDraw.h, kern/homes.h: meshes whose data is let go of once sent, so nothing could make
// them again): had by the World's side and by the layer that draws it, and freed once neither has it, its meshes dropped before.
export class Lasting {
  constructor(kind) { this.kind = kind; this.line = null; this.p = 0; this.held = this.gone = false; this.pen = null; } // (kind: which of the frame's: showK.js; E: its module, not finished with while a layer has it; p: its struct; pen: its last layer's, while the meshes are in)
  get live() { return !!this.p && !this.gone; }
  hold(pen) { if (!this.held) keep(this.E); this.held = true; this.pen = pen; this.line?.end(); this.line = show().line(DRAWN[this.kind], this.E, this.p, pen, pen.ctx.def); }
  // the layer gone, its drawables with it; over: the World too, so the meshes go
  leave(over) { this.line?.end(); this.line = null; this.left(over ? 1 : 0); this.pen.send(); const was = this.held; this.held = false; if (over) this.pen = null; if (this.gone) this.free(); if (was) letGo(this.E); }
  free() { this.gone = true; if (this.held || !this.p) return; if (this.pen) this.leave(true); else { this.end(); this.p = 0; } }
}

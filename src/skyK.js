// The page's side of the water, the streams and the falls, which C++ draws (kern/waters.h; the layers: gfx/layers/water.js, falls.js). Aloft: one layer's struct with its pen; a frame is the
// air's numbers in (airK.js, once for all of them; the light and the weather they read where the World keeps them: weatherK.js), the few of its own in st, one line of the frame's call.
// The sky's, the clouds' and the weather's own are set up in C++ too: gfx/stageK.js.
import { air } from './airK.js';
import { Pen } from './gfx/pen.js';
import { show, DRAWN } from './showK.js';

export class Aloft {
  // kind: which (showK.js DRAWN); make(E, the air): the struct; mats: { name: id }
  constructor(ctx, kind, make, mats) { const A = air(), E = (this.E = A.E); this.p = make(E, A.p) >>> 0; this.at = E.aloftSt(this.p) >>> 0; this.buf = null; this.pen = new Pen(ctx, E, this.p); this.pen.mats(mats); this.line = show().line(DRAWN[kind], E, this.p, this.pen, ctx.def); }
  // what the page tells it, laid out as its struct says
  get st() { const b = this.E.memory.buffer; if (b !== this.buf) { this.buf = b; this.v = new Float64Array(b, this.at, 64); } return this.v; }
  // a frame of it asked for, and of the air it is in
  frame(ctx, frame, on) { Aloft.air(ctx, frame); this.line.go(on); }
  static air(ctx, { camera, n }) { air().step(ctx.flight, ctx.scene || ctx.flight?.scene, camera, n); }
  free() { if (this.p) { this.line.end(); this.E.aloftFree(this.p); } this.p = 0; }
}
// arrays into the arena (room for all of them first: a call can grow the memory, and a view made before it is lost)
export function lay(E, ...arrays) { const at = arrays.map((a) => E.aalloc(a.length * 4) >>> 0); arrays.forEach((a, i) => new (a instanceof Float32Array ? Float32Array : Uint32Array)(E.memory.buffer, at[i], a.length).set(a)); return at; }

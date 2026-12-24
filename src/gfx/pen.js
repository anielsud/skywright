// A layer whose drawing is C++ (kern/pen.h): what is left of it on the page. It has the files fetched and tells the C++ the materials' numbers, then
// a frame is one call and its records are handed on as they lie. p: the layer's struct in the module E (a Kit first). Layers (layers.js) hides it
// between flights, shows it again and drops all it made; the layer's own dispose frees the struct after that.
import { IDS } from '../penIds.js';
import { lentBuffer } from '../lentK.js';
import { matNo } from './matNames.js';

const FRESH = new WeakMap(); // (a module -> the renderer its pen writes for)
export class Pen {
  constructor(ctx, E, p, casts = ctx.casts) { /* (casts: some of it throws a shadow) */
    this.ctx = ctx; this.E = E; this.p = p; this.drawables = this.meshes = 0; ctx.pen = this;
    if (FRESH.get(E) !== IDS.core) { FRESH.set(E, IDS.core); E.penFresh(E.memory.buffer === lentBuffer() ? 1 : 0); } /* (1: the renderer reads this module's memory where it lies) */
    E.penIs(p, ctx.def.order, ctx.def.bits, casts ? 1 : 0);
  }
  // materials by name: { name: id }
  mats(M) { for (const [name, id] of Object.entries(M)) this.E.penMat(this.p, matNo(name), id); }
  // the records written by the last call, to the renderer
  send() {
    const E = this.E, a = E.penTape(this.p) >>> 0; if (!a) return; const T = new Float64Array(E.memory.buffer, a, 14).slice(), g = this.ctx.gfx, n = g.sent; this.drawables = T[12]; this.meshes = T[13];
    if (n) { n.drawables += T[3]; n.meshes += T[4]; n.textures += T[5]; n.sets += T[6]; n.mis += T[7]; n.meshBytes += T[8]; n.texBytes += T[9]; n.instBytes += T[10]; } if (T[11]) g.onInstances?.(0, T[11], 0);
    if (T[2]) g.records(E.memory.buffer, T[0], T[1], T[2]);
  }
  park(on) { this.E.penPark(this.p, on ? 1 : 0); this.send(); }
  drop() { this.E.penDrop(this.p); this.send(); }
}

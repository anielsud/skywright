// A layer whose drawing is C++ (kern/pen.h): what is left of it on the page. It has the files fetched and tells the C++ the materials' numbers; what it makes and
// drops is handed on as it lies (send); its frame is one line of the show's (src/showK.js). p: the layer's struct in the module E (a Kit first). Layers (layers.js) hides it
// between flights, shows it again and drops all it made; the layer's own dispose frees the struct after that.
import { IDS } from '../penIds.js';
import { lentBuffer } from '../lentK.js';
import { matNo } from './matNames.js';

const FRESH = new WeakMap(); // (a module -> the renderer its pen writes for)
// whether this renderer reads a module's memory where it lies (tests: tools/test/node/pagecore.mjs always does, as in a browser)
export const SHARES = { memory: (E) => E.memory.buffer === lentBuffer() };
// a module's first records for this renderer: its numbers start again
export function begun(E) { if (FRESH.get(E) !== IDS.core) { FRESH.set(E, IDS.core); E.penFresh(SHARES.memory(E) ? 1 : 0); } }
export class Pen {
  constructor(ctx, E, p, casts = ctx.casts) { /* (casts: some of it throws a shadow; null: it knows, and its place in the picture: kern/setup.h) */
    this.ctx = ctx; this.E = E; this.p = p; this.drawables = this.meshes = 0; ctx.pen = this;
    begun(E);
    if (casts !== null) E.penIs(p, ctx.def.order, ctx.def.bits, casts ? 1 : 0);
  }
  // materials by name: { name: id }
  mats(M) { for (const [name, id] of Object.entries(M)) this.E.penMat(this.p, matNo(name), id); }
  // the records written by the last call, to the renderer
  send() {
    const E = this.E, a = E.penTape(this.p) >>> 0; if (!a) return; const T = new Float64Array(E.memory.buffer, a, 14).slice(); this.told(T, 3); if (T[2]) this.ctx.gfx.records(E.memory.buffer, T[0], T[1], T[2]);
  }
  // what was made in them (T from k on: kern/pen.h Kit's counts, then its drawables and meshes)
  told(T, k) {
    const g = this.ctx.gfx, n = g.sent; this.drawables = T[k + 9]; this.meshes = T[k + 10];
    if (n) { n.drawables += T[k]; n.meshes += T[k + 1]; n.textures += T[k + 2]; n.sets += T[k + 3]; n.mis += T[k + 4]; n.meshBytes += T[k + 5]; n.texBytes += T[k + 6]; n.instBytes += T[k + 7]; } if (T[k + 8]) g.onInstances?.(0, T[k + 8], 0);
  }
  park(on) { this.E.penPark(this.p, on ? 1 : 0); this.send(); }
  drop() { this.E.penDrop(this.p); this.send(); }
}

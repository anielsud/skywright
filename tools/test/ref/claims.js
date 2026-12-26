// Who got a worker before kern/queue.h did it: src/pool.js's rules as they were (its Lanes and the layout's pick of a worker), without the workers. Kept as queue.js's reference.
const HELD = 4;
export class Claims {
  constructor(n) { this.ws = Array.from({ length: n }, (_, i) => ({ i, held: null, lay: [] })); }
  client() { const P = this; return { dead: false, lanes: this.ws.map((W) => ({ W, tag: null })),
    claim(tag, max = Infinity) { if (this.dead || P.full()) return null; let n = 0; for (const L of this.lanes) if (L.tag === tag) n++; if (n >= max) return null; let best = null; for (const L of this.lanes) if (!P.busy(L) && (!best || L.W.lay.length < best.W.lay.length)) best = L; if (!best) return null; best.tag = tag; best.W.held = best; return best; },
    claimOn(i, tag) { const L = this.lanes[i]; if (this.dead || P.busy(L) || P.full()) return null; L.tag = tag; L.W.held = L; return L; },
    release(L) { L.tag = null; if (L.W.held === L) L.W.held = null; },
    stop() { this.dead = true; for (const L of this.lanes) this.release(L); } }; }
  busy(L) { return !!L.tag || !!L.W.held; }
  full() { let n = 0; for (const W of this.ws) if (W.held) n++; return n >= Math.max(1, this.ws.length - 1); }
  load(W) { return W.lay.length + (W.held ? HELD : 0); }
  chunk(id) { const W = this.ws.reduce((a, b) => (this.load(b) < this.load(a) ? b : a)); W.lay.push(id); return W.i; }
  back(id) { for (const W of this.ws) { const i = W.lay.indexOf(id); if (i >= 0) W.lay.splice(i, 1); } }
  lost(i) { this.ws[i].lay.length = 0; }
}

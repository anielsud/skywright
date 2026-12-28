// The ground (ground.js Ground) in compiled code (kern/ground.cpp): many heights a call, bit for bit Ground's own. It keeps
// its own copy of the grids, put in once.
import { buildOnce } from './buildK.js';
import { putIn, outOf } from './kernMod.js';
import { liesAt } from './lies.js';

export const GRID = 0, TODAY = 1, COARSE = 3; // (Ground.sampleGrid, sampleToday, sampleCoarse)

export class GroundK {
  // G: a Ground; null from of(): no compiled code here
  static of(G) {
    const k = G.kern; /* (the page's: worldK.js's, with the rest of the world in) */ if (k && k.Hh === G.Hh && k.cityD === G.cityD && k.H === G.H) return k;
    k?.free?.(); const E = buildOnce(); return (G.kern = E ? new GroundK(G, E) : null);
  }
  // (stands: the module has all of it already: a World's own, kern/placeStand.h)
  constructor(G, E, stands = false) {
    this.G = G; this.E = E; this.H = G.H; this.Hh = G.Hh; this.cityD = G.cityD;
    this.P = []; if (!G.H || stands) return; const p = (A) => { if (!A) return 0; const l = liesAt(E, A); if (l) return l; /* (made there: no second copy) */ const q = putIn(E, A); this.P.push(q); return q; }, D = G.cityD, F = (...v) => Float64Array.from(v), I = (...v) => Int32Array.from(v);
    const g = [G.H, G.Hh, D?.L, D?.t].map(p); E.areset();
    E.groundSet(putIn(E, F(G.half, G.step, G.hStep || 1, D?.st || 1), E.aalloc), putIn(E, I(G.N, G.hR || 0, D?.R || 0), E.aalloc), ...g);
  }
  // its World gone, or its grids changed: its copy of them (its module) let go of
  free() { if (this.G?.kern === this) this.G.kern = null; this.P = []; }
  // P: x, z pairs -> each one's height (mode: above); past the grids Ground.outside's, NaN without one
  heights(P, mode = GRID) {
    const n = P.length >> 1, E = this.E, G = this.G; if (!n) return new Float64Array(0);
    E.areset(); const p = putIn(E, P instanceof Float64Array ? P : Float64Array.from(P), E.aalloc), o = E.aalloc(n * 8); E.heights(p, n, o, mode); const H = outOf(E, Float64Array, o, n);
    if (G.outside) for (let k = 0; k < n; k++) if (H[k] !== H[k]) H[k] = G.outside(P[k * 2], P[k * 2 + 1]);
    return H;
  }
}

// The baked layout's retaining walls and railways: what the layout tells of them to the module that keeps and draws them (kern/lining.h, kern/things.h lined). A chunk's parts are handed
// over once, as its worker made them (layoutWork.js), and nothing of them is kept here. Drawn by src/gfx/layers/layoutStructures.js.
import { put } from '../worksK.js';
import { noWorld } from '../worldK.js';

const WALL = 0, PARTS = { ballast: 1, deck: 2, tube: 3, sleeper: 4, steel: 5 }; // (lining.h L_WALL..; the rails and sleepers one mesh, these two after each other)
const byte = (x) => Math.max(0, Math.min(255, Math.round(x * 255))), bytes = (m) => [m.color.r, m.color.g, m.color.b, m.metalness].map(byte), u32 = (a) => (a instanceof Uint32Array ? a : Uint32Array.from(a));

export class LiningK {
  // the sleepers' and the rails' materials: their colour and metalness go with each corner
  constructor({ sleeper, steel }) { const E = (this.E = noWorld().E); E.areset(); this.p = E.lnNew(put(E, Uint8Array.from([...bytes(sleeper), ...bytes(steel)]))) >>> 0; }
  part(c, what, pos, nor, idx, uv = null) { const E = this.E; if (!this.p || !pos.length) return; E.areset(); E.lnPart(this.p, c.ix, c.iz, what, pos.length / 3, put(E, pos), put(E, nor), uv ? put(E, uv) : 0, idx.length, put(E, u32(idx))); }
  // a chunk's walls (gpuParts.js wallMesh)
  walls(c, W) { this.part(c, WALL, W.pos, W.nrm, W.idx, W.uv); }
  // a chunk's railways (draw.js railBuffers), and a rail bridge's piers down to the ground (ground(x, z): the World's)
  rails(c, R, ground) {
    for (const k in PARTS) if (R.pos[k]) this.part(c, PARTS[k], R.pos[k], R.nrm[k], R.idx[k]); const P = R.piers, n = P.length / 6; if (!n || !this.p) return;
    const g = new Float64Array(n); for (let i = 0; i < n; i++) g[i] = ground(P[i * 6], P[i * 6 + 1]); const E = this.E; E.areset(); E.lnPiers(this.p, c.ix, c.iz, n, put(E, Float64Array.from(P)), put(E, g));
  }
  level(c, level) { if (this.p) this.E.lnLevel(this.p, c.ix, c.iz, level === 'fine' ? 2 : 1); }
  drop(c) { if (this.p) this.E.lnDrop(this.p, c.ix, c.iz); }
  free() { if (this.p) this.E.lnFree(this.p); this.p = 0; }
}

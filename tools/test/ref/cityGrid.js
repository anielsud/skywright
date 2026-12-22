// The city's collision boxes as the page kept them before kern/solids.h: an entry made for every box as its tile came in, in a Map of
// 50 m squares (realCity.js opsIn, hit, dropLow, entryOf; destruction.js near; world.js wallBoxes). The reference for solidsk.js.
import { list } from '../../../src/numPack.js';
export class Grid {
  constructor() { this.grid = new Map(); }
  take(ops, key) {
    const E = []; for (const O = list(ops); O.left;) {
      const { b, y0, y1, tile, p } = O.next(), e = [b.cx, y0, b.cz, y1 - y0, Math.hypot(b.hl, b.hw), b.ux, b.uz, b.hl, b.hw]; e.solid = true; e.tile = tile;
      const r = e[4], k0 = Math.floor((b.cx - r) / 50), k1 = Math.floor((b.cx + r) / 50), j0 = Math.floor((b.cz - r) / 50), j1 = Math.floor((b.cz + r) / 50);
      for (let i = k0; i <= k1; i++) for (let j = j0; j <= j1; j++) { const k = i + ',' + j; let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(e); }
      if (p.parts) e.parts = p.parts; e.lz = p.lz; if (p.lz) e.lzT = p.lzT || key; for (const k of ['below', 'through', 'passage', 'fixed', 'dk', 'look', 'type']) if (p[k] !== undefined) e[k] = p[k]; if (p.rng) e.rng = p.rng; e.re = p.re; E.push(e); }
    return E;
  }
  drop(key) { for (const [k, a] of [...this.grid]) { const b = a.filter((x) => x.tile !== key); if (b.length) this.grid.set(k, b); else this.grid.delete(k); } }
  hit(p, inside) {
    const arr = this.grid.get(Math.floor(p.x / 50) + ',' + Math.floor(p.z / 50)); if (!arr) return null;
    for (const t of arr) { if (p.y > t[1] + t[3] || p.y < t[1]) continue; const dx = p.x - t[0], dz = p.z - t[2]; if (Math.abs(dx * t[5] + dz * t[6]) < t[7] && Math.abs(-dx * t[6] + dz * t[5]) < t[8] && (!t.parts || inside(t.parts, p.x, p.z))) return t; } return null;
  }
  near(x, z, r) { const out = new Set(); for (let i = Math.floor((x - r) / 50); i <= Math.floor((x + r) / 50); i++) for (let j = Math.floor((z - r) / 50); j <= Math.floor((z + r) / 50); j++) for (const e of this.grid.get(i + ',' + j) || []) out.add(e); return [...out]; }
  walls(x, z, r) { return this.near(x, z, r).filter((e) => e[3] > 0.3 && !((e[0] - x) ** 2 + (e[2] - z) ** 2 > (r + Math.hypot(e[7], e[8])) ** 2)); }
  find(x, z, dk) { return this.grid.get(Math.floor(x / 50) + ',' + Math.floor(z / 50))?.find((e) => e.dk === dk) || null; }
  any(i, j) { return !!this.grid.get(i + ',' + j)?.length; }
}

// What the render core draws of a city, as plain records (#642): realCity.js and farCity.js (what is there and which of it shows)
// fill them, src/gfx/layers/buildings.js hands them to the core. No three objects and no core calls here.
//   CoreGeo   one core mesh: its vertex buffers and index list exactly as the core holds them (the city's kernels write them so,
//             kern/cityOut.h bufsOut), let go once they are in it; what is written into it later (put: a tall group's far
//             copies; flag: a building damaged) goes the same way, as runs of a buffer
//   CoreDraw  one drawable: a part of its geo's list, its world box, its occlusion boxes; what of it shows: kern/town.h. np: how many of its
//             indices are plain walls' and roofs' triangles, which come first (another program than the ground floors' after them)
//   CoreInst  roof furniture: one instanced drawable of a unit shape

import { TownK } from './townK.js';

// the buffers of each kind of geo, in the order the core has them (the vertex layout: buildings.js LAYOUTS)
//   city  position i16 x 4 (PQ a metre), tangents i8 x 4, uv half x 2, colour + shade u8 x 4, atlas u8 x 4, damage + stack rank u8 x 4
//   far   the far city's (kern/horizon.h): position i16 x 4 (Q a metre), wall and roof colour u8 x 4
//   unit  a roof furniture unit shape (realCity.js furnShape)
export const LAYOUT = { city: ['position', 'normal', 'uv', 'color', 'atl', 'dmg'], far: ['position', 'color', 'roof'], unit: ['position', 'normal', 'uv', 'fv', 'fe', 'dmg'] };
const DMG_AT = 5;
export class CoreGeo {
  // a: its buffers (LAYOUT); idx: Uint32Array or Uint16Array; m: world-from-object (column-major 16); box: object-space [x0,y0,z0,x1,y1,z1]
  constructor(n, a, idx, m, box, layout = 'city', cut = false) {
    this.n = n; this.layout = layout; this.a = a; this.index = idx; this.ni = idx.length; this.wide = idx.BYTES_PER_ELEMENT === 4; this.m = m; this.box = box;
    this.id = 0; this.up = null; this.ready = false; this.dead = false; /* (id: the core mesh; up: its upload under way, the layer's) */
    this.cut = cut; this.dmgd = false; this.rank = null; this.R = null; this.users = []; this.puts = []; /* (cut: some of it is cut out by its atlas's alpha, or damaged; dmgd: carved by damage; rank: a tall group's stack ranks, a byte a vertex; users: its drawables) */
  }
  // elements first .. of buffer k (its number in LAYOUT, or 'index') written over
  put(k, first, data) { this.puts.push([k, first, data]); this.R?.touched.add(this); }
  // the damage of vertices s .. s + n - 1 (0 intact, a slot, 255 gone): whether the geo was all solid before
  flag(s, n, v) {
    const first = !!v && !this.cut, d = new Uint8Array(n * 4), K = this.rank; if (v) this.cut = true; if (v > 0 && v < 255) this.dmgd = true;
    for (let i = 0; i < n; i++) { d[i * 4] = v; if (K) d[i * 4 + 1] = K[s + i]; } this.put(DMG_AT, s, d); return first;
  }
}

// a drawable of kind (townK.js KINDS): indices base .. base + count of geo's list. What of it shows, and what the render core was
// last told, is its row i in the city's module (kern/town.h); its id there, and what it is made of, here
export class CoreDraw {
  constructor(geo, kind, base, count, box, { np = -1, rel = false } = {}) {
    this.geo = geo; this.kind = kind; this.base = base; this.cap = count; this.box = box; this.np = np; this.rel = rel; // (box: world [x0,y0,z0,x1,y1,z1]; rel: relief)
    this.R = null; this.i = -1; this.id = 0; this.row = -1; this.placed = false; this.tw = null; this.mi = 0; this.dead = false; this.occs = null; this.parts = null; this.sets = null; this.farList = false; /* (R: its city's records, CoreCity; row, placed: the layer's, while its drawable lives; tw: its plain triangles' drawable; occs: its occluders; parts, sets: its pieces, or a far set's cells'; farList: over far lists: realCity.js farCellCore) */
    this.userData = {}; this.parent = true; this.isCoreDraw = true; // (occlusion.js: userData.occL / occB; parent: drawn while live)
    this.matrixWorld = { elements: geo.m }; // (occlusion.js worldBounds: its boxes through this)
  }
  updateWorldMatrix() {}
  get visible() { return !!this.R?.tw.get(this.i, 0); }
  set visible(v) { this.R?.tw.vis(this.i, v); }
  setDrawRange(start, count) { this.R?.tw.range(this.i, start, count); } /* (within base .. base + cap) */
  get drawRange() { const t = this.R?.tw; return { start: t ? t.get(this.i, 1) : 0, count: t ? t.get(this.i, 2) : this.cap }; }
}
// (#642 P2b) roof furniture: one instanced drawable of a unit shape (geo: shared by every drawable of its kind), a kind per tall
// group or low tile; rec: its n instances as building_low_f's instance table (7 texels a record: 4 matrix columns, fi, (fcA, fl),
// (fcB, dmg)); lods: the unit shape's index ranges, near and far (a tank's: realCity.js FURN_FAR); cut: its cut-out twin (fdd)
export class CoreInst extends CoreDraw {
  constructor(geo, rec, n, box, lods, m, cut, o) {
    super(geo, 'furn', lods[0][0], lods[0][1], box, o); this.rec = rec; this.n = n; this.lods = lods; this.isInst = true; this.cut = cut; this.dmgd = !!o?.dmgd; this.matrixWorld = { elements: m }; this.m = m;
  }
  get far() { return !!this.R?.tw.get(this.i, 3); }
}

// the city's records, as the layer reads them: every geo and drawable made (made: queued till the layer creates them). T: the tier's
// distances (townK.js)
export class CoreCity {
  constructor(T) { this.tw = new TownK(T); this.geos = new Set(); this.draws = new Set(); this.made = []; this.gone = []; this.emissiveK = 0; this.occAgain = []; this.touched = new Set(); } /* (occAgain: drawables whose bounds, pieces or occluders were made since the layer made them, a far set's, a tall group's cells: the layer sends them again; touched: geos written into) */
  geo(n, a, idx, m, box, layout, cut) { const g = new CoreGeo(n, a, idx, m, box, layout, cut); g.R = this; this.geos.add(g); return g; }
  draw(geo, kind, base, count, box, o) { return this.add(new CoreDraw(geo, kind, base, count, box, o)); }
  inst(geo, rec, n, box, lods, m, cut, o) { const d = this.add(new CoreInst(geo, rec, n, box, lods, m, cut, o)), f = lods[1]; if (f[0] !== lods[0][0]) this.tw.furn(d.i, -1, f[0], f[1]); return d; }
  add(d) { d.R = this; d.i = this.tw.row(d.kind, d.base, d.cap, d.box, d.rel); d.geo.users.push(d); this.draws.add(d); this.made.push(d); return d; } /* (geo.users: its drawables: damage changes their program) */
  end(d) { d.dead = true; d.parent = null; this.draws.delete(d); this.tw.out(d.i); d.i = -1; }
  // a drawable gone with its geo staying (a far set's, roof furniture's): destroyed by the layer
  undraw(d) { this.end(d); this.gone.push(d); const U = d.geo.users, k = U.indexOf(d); if (k >= 0) U.splice(k, 1); }
  // a geo and its drawables gone (a low tile dropped): destroyed by the layer, users first
  drop(geo, draws) { for (const d of draws) this.end(d); geo.dead = true; this.geos.delete(geo); this.touched.delete(geo); this.gone.push(geo, ...draws); }
  free() { this.tw.free(); }
}

// box of positions P (n points, xyz) of the index list I[s .. s+c), object space
export function boxOf(P, I, s, c) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let q = s; q < s + c; q++) { const v = I[q] * 3, x = P[v], y = P[v + 1], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0, y0, z0, x1, y1, z1];
}
// box of the first n points of P
export function posBox(P, n) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let v = 0; v < n * 3; v += 3) { const x = P[v], y = P[v + 1], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0, y0, z0, x1, y1, z1];
}
// an object-space box through a scale-and-translate matrix m (the city's: 1/PQ, (cx, 0, cz)) into the world
export const boxToWorld = (b, m) => [b[0] * m[0] + m[12], b[1] * m[5] + m[13], b[2] * m[10] + m[14], b[3] * m[0] + m[12], b[4] * m[5] + m[13], b[5] * m[10] + m[14]];
export const cityMatrix = (cx, cz, s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, cx, 0, cz, 1];

// The near city, the page's side of kern/town.h: the rows of what the city draws (cityDraw.js CoreDraw: one each), the levels by
// distance, the low tiles wanted and the buildings' relief. realCity.js gives it what there is and does what it says; the layer
// (src/gfx/layers/buildings.js) hands the render core what changed (flush).
import { noWorld } from './worldK.js';

export const KINDS = ['group', 'cell', 'low', 'far', 'fa', 'furn', 'farcity']; // (town.h TK_*)
const LIST = { show: 0, ranges: 1, casts: 2, occs: 3, lit: 4, sets: 5, froms: 6, drops: 7, wants: 8, outs: 9, job: 10 }, ZERO = [0, 0, 0, 0, 0, 0], NONE = new Int32Array(0);
export class TownK {
  // levelD: the levels' distances, farthest first; furnD, furnFar: how far furniture is drawn, and near a tank's whole shape; groupR, tileR: a
  // group's and a tile's radius; lowR: low tiles built within it; relD: the relief's levels' reach; casts: relief casts shadows
  constructor({ levelD = [0, 0, 0], furnD = 0, groupR = 0, furnFar = 0, lowR = 0, tileR = 0, relD = null, casts = false } = {}) {
    const E = (this.E = noWorld().E); this.t = E.halloc(88) >>> 0; this.f64(this.t, 11).set([...levelD, furnD, groupR, furnFar, lowR, tileR, ...(relD || []), 0, 0, 0].slice(0, 11)); this.p = E.twNew(this.t, relD?.length || 0, casts ? 1 : 0) >>> 0;
  }
  free() { if (this.p) { this.E.twFree(this.p); this.E.hfree(this.t); this.p = 0; } }
  f64(at, n) { return new Float64Array(this.E.memory.buffer, at, n); }
  list(k) { const q = LIST[k], n = this.p ? this.E.twCount(this.p, q) : 0; if (!n) return NONE; const at = this.E.twList(this.p, q) >>> 0; return new Int32Array(this.E.memory.buffer, at, n).slice(); } // (its own: whoever goes through it asks more of the module as they go, and its memory may grow)
  // ---- rows
  row(kind, base, cap, box, rel) { this.f64(this.t, 6).set(box || ZERO); return this.p ? this.E.twRow(this.p, KINDS.indexOf(kind), base, cap, rel ? 1 : 0, this.t) : -1; }
  out(i) { if (this.p && i >= 0) this.E.twOut(this.p, i); }
  get(i, q) { return this.p && i >= 0 ? this.E.twGet(this.p, i, q) : 0; }
  vis(i, v) { if (this.p && i >= 0) this.E.twVis(this.p, i, v ? 1 : 0); }
  range(i, a, n) { if (this.p && i >= 0) this.E.twRange(this.p, i, a, n); }
  in(i, id, tw, at, cnt, more, many) { if (this.p && i >= 0) this.E.twIn(this.p, i, id, tw, at, cnt, more, many); }
  occ(i, on) { if (this.p && i >= 0) this.E.twOcc(this.p, i, on ? 1 : 0); }
  // on: which kinds are shown at all (KINDS' names); then the lists show, ranges, casts, occs, lit hold what to send
  flush(on, relief) { let m = 0; KINDS.forEach((k, i) => { if (on[k]) m |= 1 << i; }); if (this.p) this.E.twFlush(this.p, m, relief ? 1 : 0); }
  // how many of each kind are shown, and their triangles (before the render core's own tests)
  tally() { const n = KINDS.length, a = this.p ? this.f64(this.E.twTally(this.p) >>> 0, n * 2) : [], of = (o) => Object.fromEntries(KINDS.map((k, i) => [k, a[o + i] || 0])); return { pre: of(0), preTris: of(n) }; }
  // ---- the tall groups: its own drawable's row and three levels, its cells' (near row, far row), its far cells' in one (set), its furniture
  group(x, z, lv, row) { return this.E.twGroup(this.p, x, z, lv[0], lv[1], lv[2], row); }
  cell(g, near, far) { this.E.twCell(this.p, g, near, far); }
  levels(g, lv) { this.E.twLevels(this.p, g, lv[0], lv[1], lv[2]); }
  set(g, row) { this.E.twSet(this.p, g, row); }
  furn(row, g, b, bn) { this.E.twFar(this.p, row, g, b, bn); } // (g: -1 a low tile's; b, bn: its far shape's part, 0 0 none)
  // ---- the low tiles
  tile(x, z) { return this.E.twTile(this.p, x, z); }
  has(i, on) { if (this.p) this.E.twHas(this.p, i, on ? 1 : 0); }
  // a frame: 1: the levels were looked at (lists sets, froms, drops), 2: the low tiles (wants, outs)
  step(cam, farD, one) { return this.p ? this.E.twStep(this.p, cam.x, cam.y, cam.z, farD, one ? 1 : 0) : 0; }
  // ---- relief: a cell's buildings, D their descriptors
  relief(x, z, box, D) { const E = this.E, a = E.halloc(D.length * 8 + 8) >>> 0; this.f64(this.t, 6).set(box); this.f64(a, D.length).set(D); const i = E.twRel(this.p, x, z, this.t, a, D.length); E.hfree(a); return i; }
  forget(i) { if (this.p) this.E.twRelOut(this.p, i); }
  relRows(i, m, f) { if (this.p) this.E.twRelRows(this.p, i, m?.i ?? -1, f?.i ?? -1); }
  // the next cells to make, max buildings or so, dead: the records of those knocked down: [{ i, job, n, fe, rd, lvs }], copies
  take(max, dead) {
    if (!this.p) return []; const E = this.E, a = dead.length ? E.halloc(dead.length * 4) >>> 0 : 0; if (a) new Int32Array(E.memory.buffer, a, dead.length).set(dead); const n = E.twRelTake(this.p, max, a, dead.length); if (a) E.hfree(a); if (!n) return [];
    const L = this.list('job'), W = E.twRelData(this.p, 0) >>> 0, V = E.twRelData(this.p, 1) >>> 0, out = []; let w = 0, v = 0;
    for (let k = 0; k < n; k++) { const [i, job, nb, len, fe] = L.subarray(k * 5, k * 5 + 5); out.push({ i, job, n: nb, fe: !!fe, rd: this.f64(W + w * 8, len).slice(), lvs: new Uint8Array(E.memory.buffer, V + v, nb).slice() }); w += len; v += nb; } return out;
  }
  back(i, job, ok) { return !!this.p && !!this.E.twRelBack(this.p, i, job, ok ? 1 : 0); }
  get left() { return this.p ? this.E.twRelLeft(this.p) : 0; }
}

// The city's drawing, the page's side of kern/cityDraw.h (the near city's choices: kern/town.h): what realCity.js has built is handed over
// here, a mesh (CoreGeo) or a row, a drawable of part of one (CoreDraw), at a time; what of it shows, and everything the renderer is told, is in there.
// Its data goes as the renderer uses it up (feed: the module's memory never shrinks, and a city's meshes at the start are ~150 MB): till its turn
// a mesh's arrays wait here, with what is written into them meanwhile.
import { noWorld } from '../../../src/worldK.js';
import { putIn } from '../../../src/kernMod.js';
import { Lasting } from '../../../src/lastingK.js';
import { CULL2 } from '../../../src/gfx/layers/pieces.js';

// the buffers of each kind of mesh, in the order the renderer has them (kern/cityDraw.h LAY)
//   city  position i16 x 4 (PQ a metre), tangents i8 x 4, uv half x 2, colour + shade u8 x 4, atlas u8 x 4, damage + stack rank u8 x 4
//   far   the far city's (kern/horizon.h, made in there): position i16 x 4 (Q a metre), wall and roof colour u8 x 4
//   unit  a roof furniture unit shape (realCity.js furnShape)
export const LAYOUT = { city: ['position', 'normal', 'uv', 'color', 'atl', 'dmg'], far: ['position', 'color', 'roof'], unit: ['position', 'normal', 'uv', 'fv', 'fe', 'dmg'] };
const LAYS = Object.keys(LAYOUT), INDEX = 0xff, WAITING = 6 << 20; // (WAITING: bytes in there not sent yet, at which no more is handed over: a frame's worth)
export const KINDS = ['group', 'cell', 'low', 'far', 'fa', 'furn', 'farcity']; // (kern/town.h TK_*)
const TIERS = ['low', 'medium', 'high', 'ultra'], LIST = { sets: 0, froms: 1, drops: 2, wants: 3, outs: 4, job: 5 }, NONE = new Int32Array(0), HIDER = 152;
const STATS = ['meshes', 'drawables', 'twins', 'uploads', 'uploadBytes', 'ranges', 'rangeBytes', 'made', 'up'], MEM = ['geos', 'v', 'idx', 'vBytes', 'iBytes'];

export class CoreGeo {
  // a: its buffers (LAYOUT); idx: Uint32Array or Uint16Array; at: [metres a unit, x, z]; box: in its own numbers [x0,y0,z0,x1,y1,z1]; cut: some of it is cut out by its atlas; rank: a tall group's stack ranks, a byte a vertex
  constructor(K, n, a, idx, at, box, layout, cut, rank) {
    this.K = K; this.n = n; this.layout = layout; this.a = a; this.index = idx; this.at = at; this.rank = rank; this.puts = []; this.wide = idx.BYTES_PER_ELEMENT === 4; // (a, index, rank, puts: till they're handed over; puts: [buffer, first, data] or ['flag', first, how many, what], in the order they came)
    this.g = K.E.ctMass(K.p, LAYS.indexOf(layout), n, idx.length, this.wide ? 1 : 0, cut ? 1 : 0, K.tmp([...box, ...at]));
  }
  // elements first .. of buffer k (its number in LAYOUT, or 'index') written over
  put(k, first, data) { if (this.a) this.puts.push([k, first, data]); else this.K.write(this, k, first, data); }
  // the damage of vertices s .. s + n - 1 (0 intact, a slot, 255 gone): whether it was all solid before
  flag(s, n, v) { if (this.g < 0) return false; if (this.a) this.puts.push(['flag', s, n, v]); return !!this.K.E.ctFlag(this.K.p, this.g, s, n, v, this.a ? 0 : 1); }
}
// a drawable of kind (KINDS): indices base .. base + cap of its mesh's list, np of them plain walls' and roofs', first. i: its row
export class CoreDraw {
  constructor(K, geo, kind, i, base, cap, np) { this.K = K; this.geo = geo; this.kind = kind; this.i = i; this.base = base; this.cap = cap; this.np = np; }
  get visible() { return !!this.K.get(this.i, 0); }
  set visible(v) { this.K.vis(this.i, v); }
  get drawRange() { return { start: this.K.get(this.i, 1), count: this.K.get(this.i, 2) }; }
  get parts() { return this.K.partsOf(this.i); } // (tests: what it comes in pieces as)
}

export class CityK extends Lasting {
  // levelD: the levels' distances, farthest first; furnD, furnFar: how far furniture is drawn, and near a tank's whole shape; groupR, tileR: a group's and a tile's
  // radius; lowR: low tiles built within it; relD: the relief's levels' reach; casts: relief casts shadows; tier: its name; grid: the city's tiles [size, x0, z0]
  constructor({ levelD = [0, 0, 0], furnD = 0, groupR = 0, furnFar = 0, lowR = 0, tileR = 0, relD = null, casts = false, tier = 'low', grid = [1000, 0, 0] } = {}) {
    super(); const E = (this.E = noWorld().E); this.t = E.halloc(256) >>> 0; this.queue = []; this.emissiveK = 0;
    this.p = E.ctNew(this.tmp([...levelD, furnD, groupR, furnFar, lowR, tileR, ...[...(relD || []), 0, 0, 0].slice(0, 3), ...grid]), relD?.length || 0, casts ? 1 : 0, Math.max(0, TIERS.indexOf(tier)), CULL2.on ? 1 : 0) >>> 0; this.near = E.ctTown(this.p) >>> 0;
  }
  end() { this.queue.length = 0; this.E.ctFree(this.p); this.E.hfree(this.t); }
  left() { this.E.ctLeave(this.p, 1); }
  leave(over) { if (this.held) { this.E.ctLeave(this.p, 0); this.pen.send(); } super.leave(over); } // (its layer's end: kern/setup.h layerEnd)
  casts(on) { this.E.ctCast(this.p, on ? 1 : 0); } // (its layer casts shadows on this tier)
  tmp(a) { new Float64Array(this.E.memory.buffer, this.t, 32).set(a); return this.t; }
  heap(A, f) { const p = putIn(this.E, A); f(p); this.E.hfree(p); }

  // ---- what is built, handed over
  geo(n, a, idx, at, box, layout = 'city', cut = false, rank = null) { const g = new CoreGeo(this, n, a, idx, at, box, layout, cut, rank); this.queue.push(g); return g; }
  // rel: relief; parts: its pieces { off, box } (kern/cityTall.h); bounds: its boxes, flat, in its mesh's numbers
  draw(geo, kind, base, cap, box, { np = -1, rel = false, parts = null, bounds = null, w = 4, far = false, like = null } = {}) {
    const E = this.E, p = this.p, i = E.ctRow(p, KINDS.indexOf(kind), geo.g, base, cap, np, rel ? 1 : 0, this.tmp(box)); if (far) E.ctFar(p, i); if (like) E.ctLike(p, i, like.i);
    if (parts?.n) this.heap(Uint32Array.from(parts.off), (o) => this.heap(Float32Array.from(parts.box), (b) => E.ctParts(p, i, parts.n, w, o, b))); if (bounds) this.bounds(i, bounds); return new CoreDraw(this, geo, kind, i, base, cap, np);
  }
  bounds(i, B) { this.heap(Float64Array.from(B), (b) => this.E.ctBounds(this.p, i, b, B.length / 6)); }
  // roof furniture: n instances of a unit shape about (x, z): rec: their records, 28 numbers each (7 texels: 4 matrix columns, fi, (fcA, fl), (fcB, dmg)), ex: a box each, bb: all of them's; lods: the shape's
  // index ranges, near and far; g: its tall group, -1 a low tile's
  roof(geo, { n, rec, ex, bb, occL }, x, z, lods, { tank, carved, rel, g = -1 }) {
    const E = this.E, p = this.p, [a, b] = lods, d = this.draw(geo, 'furn', a[0], a[1], [bb[0] + x, bb[1], bb[2] + z, bb[3] + x, bb[4], bb[5] + z], { rel }); E.ctRoof(p, d.i, n, tank ? 1 : 0, carved ? 1 : 0, this.tmp([x, z, ...bb])); this.bounds(d.i, occL);
    if (g >= 0 || b[0] !== a[0]) E.twFar(this.near, d.i, g, ...(b[0] === a[0] ? [0, 0] : b)); d.n = d.count = n; d.rec = rec; d.ex = ex; d.isInst = true; this.queue.push(d); return d;
  }
  // what a drawable's buildings hide (cityBuild.js occluder: boxes inscribed in them); ord: their order
  hides(d, L) {
    const b = new ArrayBuffer(L.length * HIDER), f = new Float64Array(b), u = new Int32Array(b); L.forEach((o, k) => { const at = k * HIDER; f.set([o.x, o.y, o.z, o.ux, o.uz, o.hl, o.hw, o.hh, o.r, o.a, ...o.b], at / 8); u.set([o.ti, o.tj, o.ord, o.dk ? +o.dk.slice(1) : -1], at / 4 + 34); });
    this.heap(new Uint8Array(b), (q) => this.E.ctHides(this.p, d.i, q, L.length));
  }
  // gone: a drawable (its mesh stays), a mesh with all of its
  undraw(d) { if (!this.live || d.i < 0) return; if (d.rec) this.queue = this.queue.filter((q) => q !== d); this.E.ctRowOff(this.p, d.i); d.i = -1; }
  drop(geo) { if (!this.live) return; if (geo.a) this.queue = this.queue.filter((q) => q !== geo); this.E.ctMassOff(this.p, geo.g); geo.g = -1; geo.a = geo.index = null; }
  write(geo, k, first, data) { if (geo.g >= 0 && this.live) { const E = this.E, at = E.ctPut(this.p, geo.g, k === 'index' ? INDEX : k, first, data.byteLength) >>> 0; new Uint8Array(E.memory.buffer, at, data.byteLength).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); } }
  // what waits here, in the order it was built, while there is room for it
  feed() {
    const E = this.E, p = this.p, Q = this.queue; let k = 0; const copy = (at, A) => { new Uint8Array(E.memory.buffer, at, A.byteLength).set(new Uint8Array(A.buffer, A.byteOffset, A.byteLength)); return at + A.byteLength; };
    for (; k < Q.length && E.ctWaiting(p) >>> 0 < WAITING; k++) {
      const q = Q[k]; if (q.isInst) { copy(copy(E.ctRoofs(p, q.i) >>> 0, q.rec), q.ex); q.rec = q.ex = null; continue; }
      if (q.rank) copy(E.ctRank(p, q.g) >>> 0, q.rank); let at = E.ctRoom(p, q.g) >>> 0; for (const b of LAYOUT[q.layout]) at = copy(at, q.a[b]); copy(at, q.index);
      const P = q.puts; q.a = q.index = q.rank = null; q.puts = []; for (const [b, first, d, v] of P) if (b === 'flag') E.ctFlag(p, q.g, first, d, v, 1); else this.write(q, b, first, d);
    }
    if (k) Q.splice(0, k);
  }
  // ---- the layer's: a picture (kern/facade.h), a frame of it asked for (drawn; else only what streams, now)
  pic(k, id) { this.E.ctPic(this.p, k, id); }
  frame(numbers, drawn) { this.feed(); this.E.ctFrame(this.p, this.tmp(numbers), drawn ? 1 : 0); this.pen.send(); }
  // (tools, tests: what there is and was sent; pre, preTris: shown, by kind, before the renderer's own tests; mem: the meshes sent, by layout)
  get stats() {
    if (!this.live) return null; const E = this.E, of = (at, L) => Object.fromEntries(L.map((k, i) => [k, at[i]])), num = (at, n) => new Float64Array(E.memory.buffer, at >>> 0, n), S = of(num(E.ctInfo(this.p, 0, 0), STATS.length), STATS), M = num(E.ctInfo(this.p, 1, 0), 15).slice(), T = num(E.twTally(this.near), KINDS.length * 2);
    return { ...S, made: S.made + this.queue.length, pre: of(T, KINDS), preTris: of(T.subarray(KINDS.length), KINDS), mem: Object.fromEntries(LAYS.map((k, i) => [k, of(M.subarray(i * 5), MEM)])) };
  }
  partsOf(i) { const E = this.E, [, n, w, at] = new Float64Array(E.memory.buffer, E.ctInfo(this.p, 3, i) >>> 0, 5), b = E.memory.buffer; return n ? { n, off: new Uint32Array(b, at, n * w).slice(), box: new Float32Array(b, at + n * w * 4, n * 6).slice() } : null; }

  // ---- what of it is wanted (kern/town.h)
  list(k) { const q = LIST[k], n = this.live ? this.E.twCount(this.near, q) : 0; return n ? new Int32Array(this.E.memory.buffer, this.E.twList(this.near, q) >>> 0, n) : NONE; } // (read before the next call: a view)
  get(i, q) { return this.live && i >= 0 ? this.E.twGet(this.near, i, q) : 0; }
  vis(i, v) { if (this.live && i >= 0) this.E.twVis(this.near, i, v ? 1 : 0); }
  // the tall groups: its own drawable's row and three levels, its cells' far lists' place in its mesh (cb, cn), then its cells (near row, far row); f: its number in the far city, -1 none
  group(x, z, lv, row, cb = 0, cn = 0) { return this.E.ctGroup(this.p, x, z, lv[0], lv[1], lv[2], row, cb, cn); }
  // (key: the cell's, if its near list lacks ground floors that a low tile has: foot(), that tile's drawable, how many of its indices they are, plain and composed)
  cell(g, near, far, key = -1) { this.E.twCell(this.near, g, near, far, key); }
  foot(d, key, pb, cb) { this.E.twFoot(this.near, d.i, key, pb, cb); }
  levels(g, lv) { this.E.twLevels(this.near, g, lv[0], lv[1], lv[2]); }
  far(g, f) { this.E.hzOf(this.p, g, f); }
  // the low tiles
  tile(x, z) { return this.E.twTile(this.near, x, z); }
  has(i, on) { if (this.live) this.E.twHas(this.near, i, on ? 1 : 0); }
  // a frame: 1: the levels were looked at (list drops), 2: the low tiles (wants, outs)
  step(cam, farD, one) { return this.live ? this.E.ctStep(this.p, cam.x, cam.y, cam.z, farD, one ? 1 : 0) : 0; }
  // a building damaged (its key, 'c' and its record in city.bin; another place's: none of this city's), or null: all as they were
  hurt(dk) { if (this.live && (dk == null || dk[0] === 'c')) this.E.ctHurt(this.p, dk == null ? -1 : +dk.slice(1)); }
  // relief: a cell's buildings, D their descriptors
  relief(x, z, box, D) { let i; this.heap(Float64Array.from(D), (a) => { i = this.E.twRel(this.near, x, z, this.tmp(box), a, D.length); }); return i; }
  forget(i) { if (this.live) this.E.twRelOut(this.near, i); }
  relRows(i, m, f) { if (this.live) this.E.twRelRows(this.near, i, m?.i ?? -1, f?.i ?? -1); }
  // the next cells to make, max buildings or so, those damaged left out: [{ i, job, n, fe, rd, lvs }], copies
  take(max) {
    const E = this.E, n = this.live ? E.ctTake(this.p, max) : 0; if (!n) return [];
    const L = this.list('job'), W = E.twRelData(this.near, 0) >>> 0, V = E.twRelData(this.near, 1) >>> 0, out = []; let w = 0, v = 0;
    for (let k = 0; k < n; k++) { const [i, job, nb, len, fe] = L.subarray(k * 5, k * 5 + 5); out.push({ i, job, n: nb, fe: !!fe, rd: new Float64Array(E.memory.buffer, W + w * 8, len).slice(), lvs: new Uint8Array(E.memory.buffer, V + v, nb).slice() }); w += len; v += nb; } return out;
  }
  back(i, job, ok) { return this.live && !!this.E.twRelBack(this.near, i, job, ok ? 1 : 0); }
  get late() { return this.live ? this.E.twRelLeft(this.near) : 0; }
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

// The new ground in a World: the squares (400 m, near and far) of the measured ground, roads, walls and decks, by an index that says which there are.
// Where there is one, nothing of the old terrain, layout or road ribbons is fetched, drawn or stood on (layout/runtime.js, roads.js); round
// them, and at the places without an index, the old goes on.
//   index     assets/real/<id>/squares.json { v, id, water, bed, dir, n, f, m, t, p, lib, names, off, signs } (tools/bake/squares_index.mjs)
//   made      squares that hold only a place's natural ground are not stored: the index says where they are (m: runs of them, [c, first a, last a ...]; r: those of the rim, bare.js), and a worker makes them of the
//             heights the game has (bare.js, kern/bare.h; x: which way the place's baked ground split the grid's cells where that matters). Asked for, opened, put in and let go of like the others; only what they come from is another thing (fetch)
//   points    of those, the ones with finer ground than those heights are stored after all, as their points (g; kern/points.h, dots here)
//   ways      what drives and walks on them (kern/ways.h: lanes, junctions, signals, walks), a third file of a square, where the index names one
//             (t): fetched, opened, held and let go of the same way. Whoever is on them (join) is told before any is given back
//   parts     what stands on them, one by one (kern/parts.h: elevated railways, piers, railings, lamps, signals, trees' places ...), a fourth file of a
//             square, where the index names one (p), and one library of what each part looks like (parts.gz), fetched first, by an id of its own (lib):
//             a better model is a new library. names: what the files number the parts by; off: those that are not there yet (a line may end in *: the
//             ground under them still has them baked in, or something else draws them). Whoever plants the trees (planted) is told which came. signs: how many
//             squares have road signs among them (kern/boards.h): on every square then, the old survey's gantries and one-way arrows (kern/signs.h) are not made
//   what is wanted, fetched, opened, put in, drawn, let go    compiled code (kern/squareRun.h, squareStream.h), in the session's module, which holds every square that is in and
//             draws them (src/gfx/layers/squares.js, kern/sheets.h). Here: a file's bytes when it asks for them (packs.js siteBytes: on the site they are in packs only), and what comes and goes
//             told to whoever on the page listens, and to each worker that has been given the World's ground (pool.js)
//   a file the index names that is missing or broken is an error, said once and kept in lost: it stops the load (broken: main.js); in flight its square stays bare ground, never old roads
import { ASK, noWorld } from './worldK.js';
import { putIn } from './kernMod.js';
import { streamPool } from './pool.js';
import { crewed } from './crewK.js';
import { opened, closed } from './doors.js';
import { landed } from './groundDoor.js';
import { textAt } from './placeK.js';
import { STEP } from './stepClock.js';
import { siteBytes, nearFirst } from './packs.js';
import { recipe, outer, creasesOf, liftsOf } from './bare.js';
import { cliffLevel } from './layout/cliffData.js';

export const SIDE = 400;
// how far cars are (m, level), by tier, and how much farther their lanes are had
export const DRIVEN = { low: 950, medium: 1150, high: 1450, ultra: 1750 }, LANES = 300;
// how far a square is near, fetched near, kept near, drawn at all and kept at all, and its ways had (m; kern/squareStream.h Reach), by tier
const REACH = { low: [700, 950, 1250, 3000, 3300], medium: [800, 1050, 1350, 3400, 3650], high: [1000, 1250, 1550, 3450, 3700], ultra: [1200, 1450, 1750, 3450, 3700] }; /* (kern/placeRest.h REACHES) */ for (const k in REACH) REACH[k].push(DRIVEN[k] + LANES);
const CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living street', 'service', 'motorway ramp', 'trunk ramp', 'primary ramp', 'secondary ramp', 'tertiary ramp', 'busway']; // (a lane's l_class)
const [NEAR, PUT, OUT, LEAVE, LOST] = [0, 1, 2, 3, 4]; // (kern/squareRun.h DS_*)

// a square's file the C++ asks for: its bytes straight into the module, or that there is none (1), or why it didn't come (2)
const LIVE = new Set(); // (those there are: whose folder a file is in says who reads it)
ASK.squares = { ask(id, path) {
  const Q = [...LIVE].reverse().find((q) => path.startsWith(q.dir)), said = (state, b) => { const { E } = noWorld(), u = new Uint8Array(b), p = u.length ? E.fileRoom(u.length) >>> 0 : 0; if (p) new Uint8Array(E.memory.buffer, p, u.length).set(u); E.ldFile(id, state, p, p ? u.length : 0); };
  (Q ? Q.bytes(path) : siteBytes(path)).then((z) => said(0, z), (e) => said(e?.gone ? 1 : 2, new TextEncoder().encode(String(e?.message || e))));
} };
const text = (E, L) => landed(E, new TextEncoder().encode(L.map((k) => k + '\n').join('') + '\0'));

export class Squares {
  // a World's (none: what the session's module holds of the last World's let go)
  static of(w, D) { if (D?.index.n.length || D?.index.m?.length) return new Squares(w, D); noWorld().E.squareForget(); return null; }
  constructor(w, { index, dir, read = siteBytes }) {
    this.w = w; this.index = index; this.dir = dir; this.read = read; this.lost = []; this.subs = []; this.planted = []; this.users = new Set(); this.gone = false; this.broken = null; this.late = []; LIVE.add(this);
    const n = index.n, m = index.m || []; let a0 = Infinity, c0 = Infinity, a1 = -Infinity, c1 = -Infinity; for (let i = 0; i < n.length; i += 2) { a0 = Math.min(a0, n[i]); a1 = Math.max(a1, n[i]); c0 = Math.min(c0, n[i + 1]); c1 = Math.max(c1, n[i + 1]); }
    for (let i = 0; i < m.length; i += 3) { a0 = Math.min(a0, m[i + 1]); a1 = Math.max(a1, m[i + 2]); c0 = Math.min(c0, m[i]); c1 = Math.max(c1, m[i]); }
    Object.assign(this, { a0, c0, na: a1 - a0 + 1, nc: c1 - c0 + 1 }); this.is = new Uint8Array(this.na * this.nc); for (let i = 0; i < n.length; i += 2) this.is[(n[i + 1] - c0) * this.na + n[i] - a0] = 1; for (let i = 0, t = index.t; i < t.length; i += 2) this.is[(t[i + 1] - c0) * this.na + t[i] - a0] = 3; /* (2: ways too, 4: parts) */ for (let i = 0, p = index.p || []; i < p.length; i += 2) this.is[(p[i + 1] - c0) * this.na + p[i] - a0] |= 4;
    for (let i = 0; i < m.length; i += 3) this.is.fill(33, (m[i] - c0) * this.na + m[i + 1] - a0, (m[i] - c0) * this.na + m[i + 2] - a0 + 1); /* (32: made here) */
    this.made = (a, c) => { const i = a - a0, j = c - c0, k = i >= 0 && j >= 0 && i < this.na && j < this.nc ? this.is[j * this.na + i] : 0; return k ? (k & 32) !== 0 : undefined; };
    const R = new Set(), r = index.r || []; for (let i = 0; i < r.length; i += 3) for (let a = r[i + 1]; a <= r[i + 2]; a++) R.add(a + ',' + r[i]); this.rim = (a, c) => R.has(a + ',' + c);
    this.points = new Set(); { const g = index.g || []; for (let i = 0; i < g.length; i += 3) for (let a = g[i + 1]; a <= g[i + 2]; a++) this.points.add(a + ',' + g[i]); }
    if (index.signs) for (let i = 0; i < this.is.length; i++) if (this.is[i]) this.is[i] |= 8; /* (8: road signs of this bake's own) */
    if (index.bed) for (let i = 0; i < this.is.length; i++) if (this.is[i]) this.is[i] |= 16; /* (16: no city's) */
    const E = (this.E = noWorld().E), parts = !!index.p?.length, own = w.real?.p && w.real.squares?.index === index; if (!own) { const at = putIn(E, this.is); E.squareIndex(a0, c0, this.na, this.nc, at); E.hfree(at); E.squareReach(...(REACH[w.qName] || REACH.medium)); } /* (own: the place's: read there, kern/placeRest.h sqPlace; else the tests') */
    const q = crewed(); this.who = opened((...a) => this.door(...a));
    this.p = own ? E.sqPlace(w.real.p, Math.max(0, ['low', 'medium', 'high', 'ultra'].indexOf(w.qName)), this.who, q) >>> 0 : E.sqNew(this.who, q, index.bed ? 2 : index.water ? 0 : 1, /* (kern/squares.h BED, HAS_WATER, LOW_SEA) */ index.names?.length || 0, parts ? text(E, index.names) : 0, parts ? text(E, index.off) : 0, text(E, [dir, index.id, index.lib ?? ''])) >>> 0;
  }
  // is there a square here? is all of a box squares? does it touch one?
  at(a, c) { const i = a - this.a0, j = c - this.c0; return i >= 0 && j >= 0 && i < this.na && j < this.nc && this.is[j * this.na + i] !== 0; }
  here(x, z) { return this.at(Math.floor(x / SIDE), Math.floor(z / SIDE)); }
  // has this bake its own lanes (none: the cars keep the old ones, on its ground)
  get driven() { return this.index.t.length > 0; }
  covers(x0, z0, x1, z1) { for (let c = Math.floor(z0 / SIDE); c * SIDE < z1; c++) for (let a = Math.floor(x0 / SIDE); a * SIDE < x1; a++) if (!this.at(a, c)) return false; return true; }
  touches(x0, z0, x1, z1) { for (let c = Math.floor(z0 / SIDE); c * SIDE < z1; c++) for (let a = Math.floor(x0 / SIDE); a * SIDE < x1; a++) if (this.at(a, c)) return true; return false; }
  // the land there: its height (NaN: none in) and the old layout's name for its kind (-1)
  height(x, z) { return this.E.squareLand(x, z); }
  kind(x, z) { return this.E.squareKind(x, z); }

  // ---- whoever else asks for heights
  // a World's own module: the session's squares themselves
  into(E) { E.squareShare(this.E.squareMap() >>> 0); }
  // those that are in: a name each -> { a, c, far: 0 near, 1 far, 2 its ways, 3 its parts, p: where, bytes }
  get held() { const M = new Map(), n = this.state(2); if (n) { const H = new Int32Array(this.E.memory.buffer, this.E.sqHeld(this.p) >>> 0, n * 5); for (let k = 0; k < n * 5; k += 5) { const [a, c, far, p, bytes] = H.subarray(k, k + 5); M.set(`${far} ${a} ${c}`, { a, c, far, p: p >>> 0, bytes }); } } return M; }
  // what a mind that draws nothing needs of a square that is in (a copy)
  standOf({ p }) { const b = this.E.memory.buffer; return new Uint8Array(b, p, new Uint32Array(b, p, 3)[2]).slice(); }
  // for a worker given the World's ground (pool.js groundJobs)
  message() { const { a0, c0, na, nc, is } = this; return { index: { a0, c0, na, nc, is }, blocks: [...this.held.values()].filter((h) => h.far < 2).map((h) => this.standOf(h)) }; }

  // ---- what the C++ asks for, and says has come of it
  door(what, a, c, far, x) {
    switch (what) {
      case NEAR: nearFirst(a, c); return; /* (what isn't on this device yet: from here outwards) */
      case PUT: { if (far < 2) { const g = this.w.ground, P = streamPool(); if (P && g) P.squareIn(g, this.standOf({ p: this.E.sqLast(this.p) >>> 0 })); } const box = [a * SIDE, c * SIDE, (a + 1) * SIDE, (c + 1) * SIDE]; if (far === 3) for (const f of this.planted) f(...box); else if (far < 2 && (x || !far)) for (const f of this.subs) f({ x0: box[0], z0: box[1], x1: box[2], z1: box[3], k: `s${a},${c}` }); return; }
      case OUT: { const g = this.w.ground, P = streamPool(); if (P && g) P.squareOut(g, a, c, far); return; }
      case LEAVE: for (const f of this.users) f(); return;
      // (a file that can't be used, and why: the load is stopped by it (runK.js), till the first view is in; after that it is only said)
      case LOST: { const said = textAt(this.E, x), at = said.indexOf(': '); this.lost.push({ a, c, far, why: said.slice(at + 2) }); console.error('[squares]', said); if (this.p && !this.broken) { const b = textAt(this.E, this.E.sqBroken(this.p)); if (b) this.broken = new Error(b); } }
    }
  }

  // the bytes of one of its files; where there is a bed, what is known of the ground on a square's borders before them; that alone where the square is made here. One beside the old terrain waits till that is built
  async bytes(path) {
    const [, what, a, c] = /([nftp])\/(-?\d+)_(-?\d+)\.gz/.exec(path.slice(this.dir.length)) || [], [A, C] = [+a, +c], own = what === 'n' || what === 'f'; if (own && this.points.has(A + ',' + C)) return this.dots(path, what); const z = own && this.made(A, C) ? null : await this.read(path); if (!this.index.bed || !own) return z;
    if (outer(A, C, this.made, this.rim) && !this.w?.ground?.Hh) { await null; if (!this.gone && !this.w.ground?.Hh) await new Promise((f) => this.late.push(f)); } if (this.gone) return z ?? new Uint8Array(0); return recipe(this.w, A, C, this.made, this.rim, z, (this.creases ||= creasesOf(this.w, this.index.x)), this.lifts());
  }

  // a square kept as its points (kern/points.h): one file, and for a near one of the finer tiers a second after it. Which tier's it is to be is told in it (File::fine)
  async dots(path, what) {
    const fine = cliffLevel(this.w.qName) === 2, of = async (k) => new Uint8Array(await this.read(path.replace(/[nf]\/(-?\d+_-?\d+)\.gz/, k + '/$1.bin'))), L = await Promise.all([of('g'), ...(fine && what === 'n' ? [of('d')] : [])]), b = new Uint8Array(L.reduce((n, z) => n + z.length, 0));
    b.set(L[0]); if (L[1]) b.set(L[1], L[0].length); if (b.length > 44) new Int32Array(b.buffer, 40, 1)[0] = fine ? 1 : 0; return b;
  }

  // are they in the squares (the painted ledges are then fainter: kern/scene.h soilTo)
  get ledged() { return !!this.index.bed && !!this.w.real?.cliffs && cliffLevel(this.w.qName) > 0; }
  // the place's fine cliffs, as made squares are given them, at the level of the settings
  lifts() { const c = this.w.real?.cliffs; if (!c) return null; const { E } = c; return (this.lift ||= liftsOf(c, () => new Int32Array(E.memory.buffer, c.K, c.n * 2), () => new Int16Array(E.memory.buffer, c.D, c.n * c.sub * c.sub), cliffLevel(this.w.qName))); }

  // ---- streaming
  // the camera (or where it will be, before there is one): a frame's (the layout's own frame has this in it: kern/laying.h)
  update(x, y, z) { if (this.late.length && this.w?.ground?.Hh) for (const f of this.late.splice(0)) f(); if (!this.gone) this.E.sqRun(this.p, x, y, z, STEP.on ? 1 : 0, Squares.here() ? 1 : 0); }
  static here() { return STEP.on || typeof Worker === 'undefined'; } // (its files opened on the page)
  // whoever drives or walks on the ways: f is called when some are about to go: then to be off them. -> how to leave
  join(f) { this.users.add(f); return () => this.users.delete(f); }
  state(k) { return this.gone ? 0 : new Float64Array(this.E.memory.buffer, this.E.sqState(this.p) >>> 0, 10)[k]; }
  get lib() { return this.state(3) === 2; }
  // (tools: how it has gone so far)
  get stats() { const [, , , , opened, bytes, ways, parts, putMs, ready] = Array.from({ length: 10 }, (_, k) => this.state(k)); return { opened, bytes, ways, parts, putMs, readyMs: ready < 0 ? null : ready }; }
  // how much of the first view is in or lost, 0 to 1; whether all that will be over a box is
  progress() { return this.gone ? 1 : this.E.sqProgress(this.p); }
  ready() { return this.gone || !!this.E.sqReady(this.p); }
  readyIn(x0, z0, x1, z1) { return !!this.E.squareInAll(x0, z0, x1, z1); }
  // where a car can start on the new roads near (x, z): { x, y, z, fx, fz, d }, or null: none in there (kern/ways.h start)
  startNear(x, z) { const E = this.E; E.areset(); const p = E.aalloc(48) >>> 0; if (!E.wayStart(x, z, p)) return null; const [X, y, Z, fx, fz, d] = new Float64Array(E.memory.buffer, p, 6); return { x: X, y, z: Z, fx, fz, d }; }
  // the lanes nearest (x, z), of each class the nearest: [{ kind, d }] (the viewer's readout: kern/ways.h near)
  lanesNear(x, z, most = 4) { const E = this.E, N = 64; E.areset(); const p = E.aalloc(N * 24) >>> 0, n = E.wayNear(x, z, p, N), o = new Float64Array(E.memory.buffer, p, n * 3), out = new Map(); for (let i = 0; i < n * 3; i += 3) { const kind = (CLASSES[o[i + 1]] ?? 'other') + (o[i + 2] & 2 ? ' (tunnel)' : o[i + 2] & 1 ? ' (bridge)' : ''); if (!out.has(kind)) out.set(kind, { kind, d: +o[i].toFixed(1) }); } return [...out.values()].slice(0, most); }
  // ---- what stands on them (kern/parts.h). part: is there a square with parts here (its trees are then the only street trees)
  parted(x, z) { const i = Math.floor(x / SIDE) - this.a0, j = Math.floor(z / SIDE) - this.c0; return i >= 0 && j >= 0 && i < this.na && j < this.nc && (this.is[j * this.na + i] & 4) !== 0; }
  ask(n, f) { const E = this.E, p = E.halloc(n * 8) >>> 0, k = f(E, p), o = new Float64Array(E.memory.buffer, p, n).slice(); E.hfree(p); return [k, o]; } /* (not in the arena: whoever asks may be in the middle of something there) */
  // the part a point, or anything within r of it, is in: [x, y, z, height], solid or not (tools and tests: what flies, drives and walks asks kern/hits.h)
  hit(p, r = 0.6) { if (!this.lib) return null; const [k, o] = this.ask(8, (E, q) => E.partHit(p.x, p.y, p.z, r, q)); if (!k) return null; const t = [o[3], o[4], o[5], o[6]]; if (k === 2) t.solid = true; return t; }
  // the trees planted over a box: [x, z, height, age (a letter's number), a number of its own] each, in one list
  trees(x0, z0, x1, z1) { if (!this.lib) return []; let most = 512; for (;;) { const [n, o] = this.ask(most * 5, (E, q) => E.partTrees(x0, z0, x1, z1, q, most)); if (n <= most) return o.slice(0, n * 5); most = n; } }
  get version() { return new Int32Array(this.E.memory.buffer, this.E.squareMap() >>> 0, 7)[5]; }
  // every square wanted from here in (tools and tests; the game streams them in update)
  async prime(x, y, z) { const { E } = this; for (;;) { E.sqAgain(this.p); this.update(x, y, z); E.sqAgain(this.p); if (!this.state(0) && !this.state(1) && this.state(3) !== 1) break; await new Promise((r) => setTimeout(r, 5)); } this.update(x, y, z); return this.state(2); }
  dispose() { if (this.gone) return; this.gone = true; LIVE.delete(this); for (const f of this.late.splice(0)) f(); for (const f of this.users) f(true); /* (all of them, now) */ this.E.sqEnd(this.p); this.p = 0; closed(this.who); if (this.w.squares === this) this.E.squareForget(); this.subs = []; this.planted = []; this.users.clear(); this.w = null; }
}

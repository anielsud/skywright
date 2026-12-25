// The new ground in a World: the squares (400 m, near and far) of the measured ground, roads, walls and decks, by an index that says which there are.
// Where there is one, nothing of the old terrain, layout or road ribbons is fetched, drawn or stood on (layout/runtime.js, roads.js); round
// them, and at the places without an index, the old goes on.
//   index     assets/real/<id>/squares.json { v, id, water, dir, n, f, t, p, lib, names, off, signs } (tools/bake/squares_index.mjs)
//   ways      what drives and walks on them (kern/ways.h: lanes, junctions, signals, walks), a third file of a square, where the index names one
//             (t): fetched, opened, held and let go of the same way. Whoever is on them (join) is told before any is given back
//   parts     what stands on them, one by one (kern/parts.h: elevated railways, piers, railings, lamps, signals, trees' places ...), a fourth file of a
//             square, where the index names one (p), and one library of what each part looks like (parts.gz), fetched first, by an id of its own (lib):
//             a better model is a new library. names: what the files number the parts by; off: those that are not there yet (a line may end in *: the
//             ground under them still has them baked in, or something else draws them). Whoever plants the trees (planted) is told which came. signs: how many
//             squares have road signs among them (kern/boards.h): on every square then, the old survey's gantries and one-way arrows (kern/signs.h) are not made
//   what is wanted, drawn, let go    compiled code (kern/squareStream.h), in the session's module, which holds every square that is in and
//             draws them (src/gfx/layers/squares.js, kern/sheets.h). Here: files fetched (packs.js siteBytes: on the site they are in packs only), posted to a stream worker to be opened (squareWork.js),
//             put in, and passed on to whatever else asks for heights: the World's module (it reads the session's, being in the same memory) and
//             each worker that has been given the World's ground (pool.js)
//   a file the index names that is missing or broken is an error, said once and kept in lost; its square stays bare ground, never old roads
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';
import { gunzipNow } from './gunzip.js';
import { Lanes, streamPool } from './pool.js';
import { squareWorker } from './squareWork.js';
import { STEP } from './stepClock.js';
import { layoutWanted } from './layout/format.js';
import { siteBytes, nearFirst } from './packs.js';

export const SIDE = 400, FORMAT = 2;
// how far cars are (m, level), by tier, and how much farther their lanes are had
export const DRIVEN = { low: 950, medium: 1150, high: 1450, ultra: 1750 }, LANES = 300;
// how far a square is near, fetched near, kept near, drawn at all and kept at all, and its ways had (m; kern/squareStream.h Reach), by tier
const REACH = { low: [700, 950, 1250, 3000, 3300], medium: [800, 1050, 1350, 3400, 3650], high: [1000, 1250, 1550, 3450, 3700], ultra: [1200, 1450, 1750, 3450, 3700] }; for (const k in REACH) REACH[k].push(DRIVEN[k] + LANES);
const CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living street', 'service', 'motorway ramp', 'trunk ramp', 'primary ramp', 'secondary ramp', 'tertiary ramp', 'busway']; // (a lane's l_class)
const TRIES = 3, WAIT = 1500, AT_ONCE = 6, A_FRAME = 2, FIRST = 2000; // (times a fetch is tried, ms between; files on their way at once; put in a frame in flight; m of the first view)


// the index checked: what is wrong with it is an error of the place's loading
export function checkIndex(ix, at = 'squares.json') { /* (p: none where a bake has no parts) */
  const bad = (why) => { throw new Error(`${at}: ${why}`); }; if (!ix || typeof ix !== 'object') bad('not an index'); if (ix.v !== FORMAT) bad(`format ${ix.v}, this game reads ${FORMAT}`); ix.p ??= []; ix.off ??= [];
  for (const k of ['n', 'f', 't', 'p']) if (!Array.isArray(ix[k]) || ix[k].length % 2 || !ix[k].every(Number.isInteger)) bad(`${k} is not a list of squares`);
  const S = (L) => { const s = new Set(); for (let i = 0; i < L.length; i += 2) s.add(L[i] + ',' + L[i + 1]); return s; }, n = S(ix.n), f = S(ix.f); if (n.size !== f.size || [...n].some((k) => !f.has(k))) bad('near and far squares are not the same ones'); for (const k of S(ix.t)) if (!n.has(k)) bad(`ways where there is no ground (${k})`); for (const k of S(ix.p)) if (!n.has(k)) bad(`parts where there is no ground (${k})`);
  if (ix.p.length && !ix.lib) bad('parts without a library'); for (const k of ['names', 'off']) if ((ix.p.length || ix[k]) && !(Array.isArray(ix[k]) && ix[k].every((s) => typeof s === 'string' && /^[\w.~*]+$/.test(s)))) bad(`${k} is not a list of parts`); if (ix.p.length && !ix.names.length) bad('parts without names'); return ix;
}

// a place's index, fetched with it (main.js, before the World is built): { index, dir }; null: a place with none. One that should be there and
// isn't fails the place's loading. (Not in realworld.js: that file is in the network bake's key, netBake.js NET_CODE)
export const PLACES = new Set(['nyc']);
export async function loadSquares(loc) {
  if (!loc?.real || !PLACES.has(loc.id) || !layoutWanted()) return null; const dir = `assets/real/${loc.id}/`, at = dir + 'squares.json', r = await fetch(at); if (!r.ok) throw new Error(`${at}: ${r.status}`);
  let ix; try { ix = await r.json(); } catch (e) { throw new Error(`${at}: ${e.message}`); } checkIndex(ix, at); return { index: ix, dir: dir + (ix.dir || 'squares/') };
}

export class Squares {
  // a World's (none: what the session's module holds of the last World's let go)
  static of(w, D) { if (D?.index.n.length) return new Squares(w, D); noWorld().E.squareForget(); return null; }
  constructor(w, { index, dir, read = siteBytes }) {
    this.w = w; this.index = index; this.dir = dir; this.read = read; this.busy = 0; this.done = []; this.held = new Map(); this.lost = []; this.minds = []; this.subs = []; this.users = new Set(); this.gone = false; this.stats = { opened: 0, bytes: 0, putMs: 0, t0: performance.now(), readyMs: null };
    const n = index.n; let a0 = Infinity, c0 = Infinity, a1 = -Infinity, c1 = -Infinity; for (let i = 0; i < n.length; i += 2) { a0 = Math.min(a0, n[i]); a1 = Math.max(a1, n[i]); c0 = Math.min(c0, n[i + 1]); c1 = Math.max(c1, n[i + 1]); }
    Object.assign(this, { a0, c0, na: a1 - a0 + 1, nc: c1 - c0 + 1 }); this.is = new Uint8Array(this.na * this.nc); for (let i = 0; i < n.length; i += 2) this.is[(n[i + 1] - c0) * this.na + n[i] - a0] = 1; for (let i = 0, t = index.t; i < t.length; i += 2) this.is[(t[i + 1] - c0) * this.na + t[i] - a0] = 3; /* (2: ways too, 4: parts) */ for (let i = 0, p = index.p || []; i < p.length; i += 2) this.is[(p[i + 1] - c0) * this.na + p[i] - a0] |= 4;
    if (index.signs) for (let i = 0; i < this.is.length; i++) if (this.is[i]) this.is[i] |= 8; /* (8: road signs of this bake's own) */
    this.E = noWorld().E; this.indexTo(this.E); this.reach = REACH[w.qName] || REACH.medium; this.E.squareReach(...this.reach); this.planted = []; if (index.p?.length) this.library(1);
  }
  indexTo(E) { const p = putIn(E, this.is); E.squareIndex(this.a0, this.c0, this.na, this.nc, p); E.hfree(p); }
  // the parts' library, before any of their files: fetched, opened and put in, here and in every mind
  library(n) {
    const at = `${this.dir}parts.gz?v=${this.index.lib}`, fail = (e) => { this.libWait = false; this.lost.push({ far: 3, why: String(e?.message || e) }); console.error(`[squares] ${at}: ${e?.message || e}: no placed parts`); }; this.libWait = true;
    this.read(at).then((z) => { if (this.gone) return; try { this.lib = gunzipNow(new Uint8Array(z)); this.libIn(this.E); for (const M of this.minds) this.libIn(M); this.libWait = false; } catch (e) { this.lib = null; fail(e); } }, (e) => { if (this.gone) return; if (e?.gone || n >= TRIES) fail(e); else setTimeout(() => { if (!this.gone) this.library(n + 1); }, WAIT * n); });
  }
  libIn(E) {
    const p = putIn(E, this.lib), text = (L) => { const b = new TextEncoder().encode(L.map((s) => s + '\n').join('') + '\0'); return putIn(E, b, E.aalloc); }; E.areset(); if (E.partLibrary(p, this.lib.length, text(this.index.names), text(this.index.off))) return;
    const e = E.partErr(); E.hfree(p); throw new Error((e & 255) === 4 ? `it has no ${this.index.names[e >> 8]}` : 'not a library this game knows');
  }
  // is there a square here? is all of a box squares? does it touch one?
  at(a, c) { const i = a - this.a0, j = c - this.c0; return i >= 0 && j >= 0 && i < this.na && j < this.nc && this.is[j * this.na + i] !== 0; }
  here(x, z) { return this.at(Math.floor(x / SIDE), Math.floor(z / SIDE)); }
  covers(x0, z0, x1, z1) { for (let c = Math.floor(z0 / SIDE); c * SIDE < z1; c++) for (let a = Math.floor(x0 / SIDE); a * SIDE < x1; a++) if (!this.at(a, c)) return false; return true; }
  touches(x0, z0, x1, z1) { for (let c = Math.floor(z0 / SIDE); c * SIDE < z1; c++) for (let a = Math.floor(x0 / SIDE); a * SIDE < x1; a++) if (this.at(a, c)) return true; return false; }
  // the land there: its height (NaN: none in) and the old layout's name for its kind (-1)
  height(x, z) { return this.E.squareLand(x, z); }
  kind(x, z) { return this.E.squareKind(x, z); }
  // triangles over squares taken out of a mesh of the old roads that reaches into them (made nothing of, where they lie: what counts into the index stays right). True: some are left
  cut(P, I) {
    let left = false; for (let k = 0; k + 2 < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3; if (this.here((P[a] + P[b] + P[c]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3)) I[k + 1] = I[k + 2] = I[k]; else left = true; } return left;
  }

  // ---- whoever else asks for heights
  // a World's own module: the session's squares themselves, or, in a memory of its own (Node), copies
  into(E) { if (E.memory === this.E.memory) { E.squareShare(this.E.squareMap() >>> 0); return; } this.minds = [E]; this.indexTo(E); for (const b of this.blocks()) this.give(E, b); for (const b of this.wayBlocks()) this.give(E, b, 2); if (this.lib) this.libIn(E); for (const h of this.held.values()) if (h.far === 3) this.give(E, h.b, 3); }
  give(E, b, what) { const p = putIn(E, b) >>> 0; if (!this.takes(E, p, what)) { E.hfree(p); throw new Error('a square no index has'); } }
  takes(E, p, what) { return what === 3 ? E.partPut(p) : what === 2 ? E.wayPut(p) : E.squarePut(p); }
  // what a mind that draws nothing needs of each square that is in (copies)
  *blocks() { for (const h of this.held.values()) if (h.far < 2) yield this.standOf(h); }
  *wayBlocks() { for (const h of this.held.values()) if (h.far === 2) yield this.standOf(h); }
  standOf(h) { return new Uint8Array(this.E.memory.buffer, h.p, h.stand).slice(); }
  // for a worker given the World's ground (pool.js groundMessage)
  message() { const { a0, c0, na, nc, is } = this; return { index: { a0, c0, na, nc, is }, blocks: [...this.blocks()] }; }
  tell(m, tr) { const g = this.w.ground, P = streamPool(); if (P && g) for (const W of P.ws) if (W.groundOf === g) { const c = m.b ? { ...m, b: m.b.slice() } : m; W.w.postMessage(c, c.b ? [c.b.buffer] : []); } }

  // ---- streaming
  // the camera (or where it will be, before there is one)
  update(x, y, z) {
    if (this.gone) return; const E = this.E, t = performance.now(); if (!this.told || Math.hypot(x - this.told[0], z - this.told[1]) > 800) { this.told = [x, z]; nearFirst(x, z); } /* (what isn't on this device yet: from here outwards) */ const loading = !this.ready();
    for (let n = 0; this.done.length && (loading || STEP.on || n < A_FRAME); n++) this.put(this.done.shift());
    if (E.squareLook(x, y, z, t)) this.dropped(); this.pump(); this.L?.drain();
  }
  // whoever drives or walks on the ways: f is called when some are about to go: then to be off them. -> how to leave
  join(f) { this.users.add(f); return () => this.users.delete(f); }
  // of those held, which the module has let go of
  dropped() { for (const [k, h] of this.held) if (!(this.E.squareState(h.a, h.c) & [1, 2, 64, 256][h.far])) { this.held.delete(k); for (const E of this.minds) E.squareOut(h.a, h.c, h.far); if (h.far < 2) this.tell({ k: 'ground', type: 'unsquare', a: h.a, c: h.c, far: h.far }); }
    for (const f of this.users) f(); for (const E of [this.E, ...this.minds]) E.squareBury();
  }
  lanes() { const inline = STEP.on || typeof Worker === 'undefined'; if (this.L && this.L.inline !== inline) { this.L.stop(); this.L = null; } return (this.L ||= new Lanes('square', inline, squareWorker, (d) => this.back(d))); }
  pump() { while (!this.gone && this.busy < AT_ONCE && this.E.squareNext()) { const [a, c, far] = new Int32Array(this.E.memory.buffer, this.E.answer() >>> 0, 3); this.busy++; this.fetch(a, c, far, 1); } }
  path(a, c, far) { return `${this.dir}${'nftp'[far]}/${a}_${c}.gz?v=${this.index.id}`; }
  fetch(a, c, far, n) {
    this.read(this.path(a, c, far)).then((z) => { if (this.gone) return; const L = this.lanes().lanes.reduce((p, q) => (!q.W || this.L.pool.load(q.W) < this.L.pool.load(p.W) ? q : p)); L.postMessage({ type: 'square', a, c, far, sea: !this.index.water, names: this.index.names?.length, z }, [z]); if (L.iw) L.iw.drain(); },
      (e) => { if (this.gone) return; if (e?.gone || n >= TRIES) this.fail(a, c, far, `cannot be fetched (${e?.message || e})`); else setTimeout(() => { if (!this.gone) this.fetch(a, c, far, n + 1); }, WAIT * n); });
  }
  back(d) { if (this.gone) return; if (d.dead) { console.error(`[squares] a stream worker failed: ${d.why}`); this.busy = 0; return; } if (d.err) this.fail(d.a, d.c, d.far, d.err); else { this.busy--; this.done.push(d); this.pump(); } }
  fail(a, c, far, why) { this.busy--; const file = this.path(a, c, far); this.lost.push({ a, c, far, why }); this.E.squareCame(a, c, far, 1); console.error(`[squares] ${file}: ${why}`); this.pump(); }
  put(d) {
    const t = performance.now(), E = this.E, { a, c, far, b } = d, p = putIn(E, b) >>> 0, first = (E.squareState(a, c) & 3) === 0, way = far === 2; E.squareCame(a, c, far, 0); if (!this.takes(E, p, far)) { E.hfree(p); return; }
    if (far === 3) { this.held.set(`3 ${a} ${c}`, { a, c, far, p, b: this.minds.length ? b : null }); for (const M of this.minds) this.give(M, b, 3); this.stats.parts = (this.stats.parts || 0) + 1; this.stats.bytes += b.length; for (const f of this.planted) f(a * SIDE, c * SIDE, (a + 1) * SIDE, (c + 1) * SIDE); this.stats.putMs += performance.now() - t; return; }
    const h = { a, c, far, p, stand: way ? b.length : new Uint32Array(E.memory.buffer, p, 3)[2], bytes: b.length }; this.held.set(`${far} ${a} ${c}`, h); if (way) { for (const M of this.minds) this.give(M, b, 2); this.stats.ways = (this.stats.ways || 0) + 1; this.stats.bytes += b.length; return; } const s = b.subarray(0, h.stand); for (const M of this.minds) this.give(M, s); this.tell({ k: 'ground', type: 'square', b: s });
    this.stats.opened++; this.stats.bytes += b.length; if (first || !far) { const box = { x0: a * SIDE, z0: c * SIDE, x1: (a + 1) * SIDE, z1: (c + 1) * SIDE, k: `s${a},${c}` }; for (const f of this.subs) f(box); } this.stats.putMs += performance.now() - t;
  }
  // how much of the first view is in or lost, 0 to 1; whether all that will be over a box is
  progress() { const k = this.E.squareReady(FIRST); return this.libWait ? Math.min(k, 0.95) : k; }
  ready() { if (!this.was && this.progress() >= 1) { this.was = true; this.stats.readyMs ??= performance.now() - this.stats.t0; } return !!this.was; }
  readyIn(x0, z0, x1, z1) { return !!this.E.squareInAll(x0, z0, x1, z1); }
  // where a car can start on the new roads near (x, z): { x, y, z, fx, fz, d }, or null: none in there (kern/ways.h start)
  startNear(x, z) { const E = this.E; E.areset(); const p = E.aalloc(48) >>> 0; if (!E.wayStart(x, z, p)) return null; const [X, y, Z, fx, fz, d] = new Float64Array(E.memory.buffer, p, 6); return { x: X, y, z: Z, fx, fz, d }; }
  // the lanes nearest (x, z), of each class the nearest: [{ kind, d }] (the viewer's readout: kern/ways.h near)
  lanesNear(x, z, most = 4) { const E = this.E, N = 64; E.areset(); const p = E.aalloc(N * 24) >>> 0, n = E.wayNear(x, z, p, N), o = new Float64Array(E.memory.buffer, p, n * 3), out = new Map(); for (let i = 0; i < n * 3; i += 3) { const kind = (CLASSES[o[i + 1]] ?? 'other') + (o[i + 2] & 2 ? ' (tunnel)' : o[i + 2] & 1 ? ' (bridge)' : ''); if (!out.has(kind)) out.set(kind, { kind, d: +o[i].toFixed(1) }); } return [...out.values()].slice(0, most); }
  // ---- what stands on them (kern/parts.h). part: is there a square with parts here (its trees are then the only street trees)
  parted(x, z) { const i = Math.floor(x / SIDE) - this.a0, j = Math.floor(z / SIDE) - this.c0; return i >= 0 && j >= 0 && i < this.na && j < this.nc && (this.is[j * this.na + i] & 4) !== 0; }
  ask(n, f) { const E = this.minds[0] || this.E, p = E.halloc(n * 8) >>> 0, k = f(E, p), o = new Float64Array(E.memory.buffer, p, n).slice(); E.hfree(p); return [k, o]; } /* (not in the arena: whoever asks may be in the middle of something there) */
  // the part a point, or anything within r of it, is in: an entry as the trees' are (World.treeHit): solid, or down for good once struck (strike)
  hit(p, r = 0.6) { if (!this.lib) return null; const [k, o] = this.ask(8, (E, q) => E.partHit(p.x, p.y, p.z, r, q)); if (!k) return null; const t = [o[3], o[4], o[5], o[6]]; if (k === 2) t.solid = true; else t.part = [o[0], o[1], o[2]]; return t; }
  strike(t) { for (const E of [this.E, ...this.minds]) E.partDown(...t.part); }
  stand() { if (this.lib) for (const E of [this.E, ...this.minds]) E.partStand(); }
  // solid ones as walls, posts as trunks, for who drives and walks (World.wallBoxes, peopleK.js)
  walls(x, z, r, out) { if (!this.lib) return; const [n, o] = this.ask(128 * 8, (E, q) => E.partWalls(x, z, r, q, 128)); for (let i = 0; i < n * 8; i += 8) out.push({ x: o[i], z: o[i + 1], ux: o[i + 2], uz: o[i + 3], hl: o[i + 4], hw: o[i + 5], y0: o[i + 6], y1: o[i + 7] }); }
  posts(x, z, r, out) { if (this.lib) { const [n, o] = this.ask(64 * 5, (E, q) => E.partPosts(x, z, r, q, 64)); for (let i = 0; i < n * 5; i += 5) out.push([o[i], o[i + 1], o[i + 2], o[i + 3], o[i + 4]]); } return out; }
  // the trees planted over a box: [x, z, height, age (a letter's number), a number of its own] each, in one list
  trees(x0, z0, x1, z1) { if (!this.lib) return []; let most = 512; for (;;) { const [n, o] = this.ask(most * 5, (E, q) => E.partTrees(x0, z0, x1, z1, q, most)); if (n <= most) return o.slice(0, n * 5); most = n; } }
  get version() { return new Int32Array(this.E.memory.buffer, this.E.squareMap() >>> 0, 7)[5]; }
  // every square wanted from here in (tools and tests; the game streams them in update)
  async prime(x, y, z) { for (this.was = false; ;) { this.update(x, y, z); this.was = false; if (!this.busy && !this.done.length && !this.libWait) break; await new Promise((r) => setTimeout(r, 5)); } this.was = undefined; this.update(x, y, z); return this.held.size; }
  dispose() { if (this.gone) return; this.gone = true; this.L?.stop(); for (const f of this.users) f(true); /* (all of them, now) */ if (this.w.squares === this) this.E.squareForget(); this.held.clear(); this.done = []; this.minds = []; this.subs = []; this.planted = []; this.lib = null; this.users.clear(); this.w = null; }
}

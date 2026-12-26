// A real city (New York): the page's end of kern/cityStream.h. Every OpenStreetMap building and building:part (© OpenStreetMap contributors, ODbL), baked by
// tools/realworld/city.py into a compact file of footprints and heights (city.bin.gz), becomes meshes drawn with the towns' building kit (buildings.js: the facade atlas,
// interior-mapped windows lit at night). Which of it is wanted and when, the jobs that make it, what comes back of them, what is drawn, solid and lettered: C++.
// Here: the files it reads (a piece at a time as it asks), the workers its jobs are carried to and their answers kept till it has read them, the facade programs' numbers, and
// the boxes of an irregular building, worked out when something first touches it (setback.js: the one thing still made in JavaScript).
// The files it stands on must be there and be this game's: the baked setbacks and the far city, or the place doesn't load (withFar: farCity.js)
import { STEP } from './stepClock.js';
import { buildingAtlas, packAtlas, wallPx } from './buildings.js';
import { FACADES, facadeSync, facRow, facOpts } from './facades.js';
import { streamPool } from './pool.js';
import { Runner, CITY, LOW, TALL, FAR, RELIEF, ASKS, CANT, BAD } from './jobsK.js';
import { grant, spent } from './frameBudget.js';
import { FACADE_CUT, FAR_WALLS, cityParts } from './cityShared.js';
import { Signs } from './signs.js';
import { marinaPatch } from './sites.js';
import { FAR_ON, FarCity } from './farCity.js';
import { toLocal } from './realworld.js';
import { SolidsK } from './solidsK.js';
import { indexSegs, LATER, fitBox, footBoxes, inParts, lazyParts, packRing, unpackRing, WORK, workSince, Refiner } from './setback.js';
import { gunzipped } from './gunzip.js';
import { Lasting } from './lastingK.js';
import { CITIES, WorldK, noWorld } from './worldK.js';
import { CULL2 } from './gfx/layers/pieces.js';

const TIERS = ['low', 'medium', 'high', 'ultra'], KIND = { [CITY]: 'init', [LOW]: 'foot', [TALL]: 'tall', [FAR]: 'far', [RELIEF]: 'rel' };
const LAID = 3; // (kern/jobKinds.h ASK_LAID: a height of the layout's surface)
export const DRAWN_KINDS = ['group', 'cell', 'low', 'far', 'fa', 'furn', 'farcity'], MESHES = ['city', 'far', 'unit']; // (kern/town.h TK_*, kern/cityDraw.h LAY: as stats names them)
const STATS = ['meshes', 'drawables', 'twins', 'uploads', 'uploadBytes', 'ranges', 'rangeBytes', 'made', 'up'], MEM = ['geos', 'v', 'idx', 'vBytes', 'iBytes'];

// what is drawn of it (kern/cityDraw.h), had by the city and by the layer that draws it (gfx/layers/buildings.js)
export class CityK extends Lasting {
  constructor(tier, H) { super('city'); const E = (this.E = noWorld().E); this.emissiveK = 0; this.t = E.halloc(256) >>> 0; this.p = E.csCity(tier, H.tile, H.x0, H.z0, CULL2.on ? 1 : 0) >>> 0; }
  end() { this.E.ctFree(this.p); this.E.hfree(this.t); }
  left(over) { this.E.ctLeave(this.p, over); }
  casts(on) { this.E.ctCast(this.p, on ? 1 : 0); } // (its layer casts shadows on this tier)
  pic(k, id) { this.E.ctPic(this.p, k, id); } // (a picture: gfx/layers/wallPics.js)
  // a frame of it asked for (drawn; else only what streams, now)
  frame(numbers, drawn) { if (drawn) { this.line.v.set(numbers); this.line.go(true); return; } const { E } = this; new Float64Array(E.memory.buffer, this.t, 32).set(numbers); E.ctFrame(this.p, this.t, 0); this.pen.send(); }
  // a building damaged (its key, 'c' and its record in city.bin; another place's: none of this city's), or null: all as they were
  hurt(dk) { if (this.live && (dk == null || dk[0] === 'c')) this.E.ctHurt(this.p, dk == null ? -1 : +dk.slice(1)); }
  // (tools, tests: what there is and was sent; pre, preTris: shown, by kind, before the renderer's own tests; mem: the meshes sent, by layout)
  get stats() {
    if (!this.live) return null; const { E } = this, of = (at, L) => Object.fromEntries(L.map((k, i) => [k, at[i]])), num = (at, n) => new Float64Array(E.memory.buffer, at >>> 0, n), S = of(num(E.ctInfo(this.p, 0, 0), STATS.length), STATS), M = num(E.ctInfo(this.p, 1, 0), 15).slice(), T = num(E.twTally(E.ctTown(this.p)), DRAWN_KINDS.length * 2);
    return { ...S, pre: of(T, DRAWN_KINDS), preTris: of(T.subarray(DRAWN_KINDS.length), DRAWN_KINDS), mem: Object.fromEntries(MESHES.map((k, i) => [k, of(M.subarray(i * 5), MEM)])) };
  }
}

// An irregular building's boxes, worked out when something first asks (setback.js lazyParts), from its footprint kept compact till then. exact: the footprint kept as it is
// (a big one, FOOT.eager: a few hundred of them; packRing's floats would move its points a millimetre). fit: kept off the street; tile: the one it stands in, whose building lines say where that is
function lazyBoxes(city, t, P, holes, q, fit, fallback, exact = false, tile = null) {
  const fp = exact ? P : packRing(P), hp = exact ? holes : holes.map(packRing), un = exact ? (a) => a : unpackRing, at = { footStats: city.foot };
  const k = fit && tile ? city.tiles.get(tile) : undefined; let I = null, bare = null; const parts = () => cityParts(at, un(fp), hp.map(un), q, fit, false, I) || fallback;
  lazyParts(t, () => {
    // (the lines about its tile not in yet: its boxes for now hug its walls, not fitted to the street (its footprint is already set back: footBoxes keeps them within FOOT.out of it), and they're
    // asked for again next time. Not the entry's own box: that's the round one, FOOT.out past its whole outline, an invisible wall over the pavement and a courtyard's yard.)
    if (k !== undefined && !(I = city.linesOf(k))) { bare ||= footBoxes(un(fp), hp.map(un), q.ux, q.uz, true, null, false) || null; return LATER; }
    const t0 = performance.now(), w0 = { ...WORK }, B = parts(), FS = city.foot, dt = performance.now() - t0, w = workSince(w0);
    if (B?.refine) city.refiner.add(un(fp), hp.map(un), q.ux, q.uz, (T) => { if (city.w.destruct?.states.has(t.dk)) return; t.parts = fit ? T.map((f) => fitBox(I, f)) : T; t.of?.give(t); FS.boxes += T.length; FS.max = Math.max(FS.max, T.length); }); // (still bare: cut into squares, a piece at a time, setback.js Refiner)
    if (dt > FS.lazy) { FS.lazy = dt; FS.lazyRedo = parts; } // (lazyRedo: the slowest one again, for tools/test/setbacks.js)
    if (w.cells + w.verts > (FS.lazyWork?.cells ?? 0) + (FS.lazyWork?.verts ?? 0)) FS.lazyWork = { ...w, walls: exact ? fp.length : fp.length / 2, boxes: B?.length ?? 0, big: exact }; // (the most work any one took: tools/test/setbacks.js)
    return B;
  });
  if (k !== undefined) { const get = Object.getOwnPropertyDescriptor(t, 'parts').get; Object.defineProperty(t, 'parts', { configurable: true, enumerable: true, get: () => get.call(t) ?? bare }); } // (lazyParts gives none while LATER: the bare ones then)
}

let last = 0;
export class CityScenery {
  constructor(world, D, group) {
    const t0 = performance.now(), w0 = { ...WORK }, W = (this.w = world), LY = W.layout, H = D.city.hdr, cfg = W.loc.city || {}, at = (o) => toLocal(D.meta, o.lat, o.lon), n = H.tiles.length, tier = Math.max(0, TIERS.indexOf(W.qName)), dir = `assets/real/${W.loc.id}/`;
    const O = D.setbacks; if (!LY || O?.n !== H.tiles.reduce((s, t) => s + t[3], 0)) throw new Error(`${dir}${LY ? 'setbacks.bin.gz' : 'layout/index.json'} is missing or was not made for this game (tools/bake/all.mjs ${W.loc.id})`);
    this.D = D; this.city = D.city; this.group = group; this.tiles = new Map(H.tiles.map((t, i) => [t[0] + ',' + t[1], i])); this.masts = (cfg.masts || []).map((m) => { const [x, z] = at(m); return { ...m, x, z }; });
    // (rooftop helipads (helipad.js): the tallest flat roof at each point is found while the skyline is built (h.roof: the check of sites.js HELIPAD_ROOFS))
    this.helipads = (cfg.helipads || []).map((h) => { const [x, z] = at(h), L = h.look && at(h.look); return { ...h, x, z, look: L ? { x: L[0], z: L[1] } : null, roof: null }; });
    this.foot = { n: 0, irr: 0, boxes: 0, max: 0, ms: 0, lazy: 0, load: 0 }; this.refiner = new Refiner(); // (the collision boxes: ms in footBoxes, whenever; lazy: the slowest worked out after load)
    this.grid = new SolidsK({ parts: (e, lz, tile) => lazyBoxes(this, e, ...lz, tile), restore: (e) => W.destruct?.restore(e), damaged: () => W.destruct?.states.values() || [], copies: (e) => [this.copies(+e.dk.slice(1)), 0, 1] });
    this.core = new CityK(tier, H); const E = (this.E = WorldK.of(W).E), I = (A) => { const p = E.halloc(A.byteLength + 8) >>> 0; new Uint8Array(E.memory.buffer, p, A.byteLength).set(new Uint8Array(A.buffer, A.byteOffset, A.byteLength)); return p; };
    this.lowR = E.csTier(tier, 0); this.signs = tier ? new Signs(W, D.meta, W.qName, this.grid) : null; const street = E.csTier(tier, 1); W.awnD2 = street ? (street + 60) ** 2 : 0; // (signs.js: shop signs, billboards, street signs; Medium up. awnD2: the facade program's painted awnings only past the 3D ones' reach, buildings.js updateBuildingLights)
    this.atlas = buildingAtlas(wallPx(W.qName)); if (!this.atlas.packTex) packAtlas(this.atlas);
    // the buildings on the new squares (cityFits.js): each tile's part goes with its records, and nothing of today's streets is asked for a tile that is all in it
    const SQ = D.squares; this.fits = null; if (SQ?.index.n.length) { if (!SQ.fits) throw new Error('new squares without their buildings (cityFits.js)'); this.fits = SQ.fits.of(H); }
    // ---- the page's end: its workers and their answers (pool.js: a client of it), what it is known by
    const pool = (this.pool = streamPool()); this.answers = new Map(); this.runner = null; if (pool?.ws.length) { this.lanes = pool.ws.map((X) => ({ W: X, talk: { in: (o, r) => ({ o, r }) } })); pool.clients.add(this); } CITIES.set((this.id = ++last), this);
    this.chunks = [...LY.index.values()]; const { C, v } = O.tapes, st = W.startAt, hole = cfg.statue ? at(cfg.statue) : [NaN, NaN];
    const ints = [this.id, tier, n, this.masts.length, this.helipads.length, this.chunks.length, O.n, O.nk, (FACADE_CUT.on ? 1 : 0) | (FAR_WALLS.on ? 2 : 0)], nums = [H.x0, H.z0, H.tile, H.q, D.meta.water ?? NaN, ...hole, LY.size, O.S, ...C, ...this.masts.flatMap((m) => [m.x, m.z, m.top, m.done ? 1 : 0]), ...this.helipads.flatMap((h) => [h.x, h.z])];
    const ps = [Int32Array.from(ints), Float64Array.from(nums), Int32Array.from([...H.tiles.flatMap((t, i) => [t[0], t[1], t[2], t[3], t[4], this.fits ? this.fits.hdr.tiles[i * 3 + 1] & 3 : 0, -1]), this.city.n]), Int32Array.from(this.chunks.flatMap((e) => [e.ix, e.iz, e.file ? 1 : 0]))].map(I);
    this.S = E.csNew(...ps, I(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)), this.core.p, this.grid.p, this.signs?.on ? this.signs.p : 0, this.lanes ? pool.q : 0, performance.now()) >>> 0; for (const p of ps) E.hfree(p); this.a = E.halloc(72) >>> 0;
    // the tall groups near any place a flight may start (the guess at the start; every rooftop helipad and the stunt parks, whose starts are chosen after the World is built and need their
    // buildings) now, the rest once it has started, first of World.later. Without a start (Node), all now
    const sites = st ? [st, ...(W.startHeli ? this.helipads : []).map((h) => [h.x, h.z]), ...(W.stuntPlan?.pads || []).map((P) => [P.x, P.z])] : [], q = I(Float64Array.from(sites.flat())), wait = E.csOpen(this.S, q, sites.length, st ? 1 : 0); E.hfree(q); this.roofs();
    if (wait) (W.later ??= []).unshift(() => { if (!this.S) return; E.csLater(this.S); LY.yieldFar = () => (this.held = !!this.S && !!E.csView(this.S, performance.now())); });
    this.far = D.farCity ? new FarCity(this, D.farCity, W.qName, H.tiles) : null; // (every building past the reach of these. In the page only: D.farCity, withFar)
    const w = this.read(5); this.loadWork = { ...workSince(w0), irr: this.footStats.irr, n: this.footStats.n }; ['index', 'tests', 'cells', 'verts'].forEach((k, i) => { this.loadWork[k] += w[i]; }); // (setback.js WORK at load: tools/test/setbacks.js)
    this.msTall = performance.now() - t0;
  }

  // ---- what C++ asks (kern/cityStream.h CITY_PAGE; worldK.js hands each on by the city's number). `to`: an address in the module's memory
  mem(T, at, n) { return new T(this.E.memory.buffer, at >>> 0, n); }
  words(a, b, to) { const F = this.city; if (!b) return F.end(a); F.need(a, b); this.mem(Uint16Array, to, b - a).set(F.u.subarray(a, b)); return b - a; }
  fit(i, to) { if (!this.fits) return 0; const T = this.city.hdr.tiles; let L = this.fitted; if (L?.i !== i) { const a = T[i][2]; this.ends ||= T.map((t) => t[2]).sort((x, y) => x - y).concat(this.city.n); const b = this.ends[this.ends.findIndex((e) => e > a)]; this.city.need(a, b); L = this.fitted = { i, b: this.fits.tile(i, this.city.u.subarray(a, b)) }; } if (to && L.b) this.mem(Uint8Array, to, L.b.length).set(L.b); return L.b?.length || 0; }
  // a job carried to worker i (-1: done here, now): how it ended
  job(key, i, kind, b, n, x, nx) {
    const X = this.mem(Int32Array, x, nx * 4).slice(), ext = Array.from({ length: nx }, (_, k) => { const [from, buf, at, bytes] = X.subarray(k * 4, k * 4 + 4); if (!from) return this.mem(Uint8Array, at, bytes).slice(); const B = this.answers.get(from)[buf]; return B instanceof ArrayBuffer ? new Uint8Array(B.slice(at, at + bytes)) : new Uint8Array(B, at, bytes); });
    const o = { kind, b: this.mem(Uint8Array, b, n).slice(), ext, key }; if (i >= 0) { const { W } = this.lanes[i]; if (key) this.pool.groundTo(W, this.w); this.post(W, o); return 0; }
    const R = (this.runner ||= new Runner()); let r = R.run(kind, o.b, ext); while (r.end === ASKS) r = R.run(kind, o.b, this.heights(o, r)); if (r.end > ASKS) throw new Error(this.refused(r)); if (key) this.answers.set(key, r.bufs); return r.end;
  }
  post(W, o, kd = KIND[o.kind]) { if (o.key) this.pool.sent.set(o.key, { C: this, W, o }); this.pool.post(W, o.key, o, 'city.' + kd); }
  refused(r) { return r.end === CANT ? `assets/real/${this.w.loc.id}/setbacks.bin.gz was not made for this game: ${r.why}` : `[city] ${r.why}`; }
  // the heights a job asked for, with all it has had before
  heights(o, r) { const Q = new Float64Array(r.bufs[0]), h = new Float64Array(Q.length / 3), cat = (a, b) => { const c = new Float64Array((a?.length || 0) + b.length); if (a) c.set(a); c.set(b, a?.length || 0); return c; }, L = this.w.layout; for (let k = 0; k < h.length; k++) h[k] = Q[k * 3 + 2] === LAID ? L.heightAt(Q[k * 3], Q[k * 3 + 1]) : this.w.heightAt(Q[k * 3], Q[k * 3 + 1]); return (o.ext = [cat(o.ext[0], Q), cat(o.ext[1], h)]); }
  // (the pool's: an answer, or a worker gone)
  get g() { return this.S ? this.E.csGen(this.S) : 0; }
  told(d, i) {
    if (!this.S) return; if (d.dead) { console.warn('[city worker]', d.why); this.stop(); return; } const { o, r } = d;
    if (r.end === ASKS) { this.heights(o, r); this.post(this.lanes[i].W, o, 'build'); return; } if (r.end >= CANT) console.error(this.refused(r)); this.answers.set(o.key, r.bufs); this.E.csBack(this.S, o.key, r.end, performance.now()); if (r.end === BAD) this.unsent();
  }
  unsent() { for (const [n, s] of this.pool?.sent || []) if (s.C === this) this.pool.sent.delete(n); }
  stop() { if (this.S) this.E.csStop(this.S); this.unsent(); }
  buf(key, k, at, bytes, to) { const L = this.answers.get(key), B = L?.[k]; if (!L) throw new Error(`[city] an answer read after it was let go of (${key})`); if (!to) return B?.byteLength || 0; this.mem(Uint8Array, to, bytes).set(new Uint8Array(B, at, bytes)); return bytes; }
  drop(key) { this.answers.delete(key); }
  facades(from, to) { if (to) { const L = FACADES.list(from), A = this.mem(Float64Array, to, L.length * 16); L.forEach((o, k) => facRow(o, A, k * 16)); } return FACADES.count; }
  facadesIn(rows, n, ids) { const L = facadeSync(facOpts(this.mem(Float64Array, rows, n * 16).slice())); this.mem(Int32Array, ids, n).set(L); }
  site(to) { const s = this.w.marinaSite, L = this.w.layout; if (s !== this.mSite) { this.mSite = s; this.mPatch = marinaPatch(s, !!this.w.loc.marina?.river); } const p = this.mPatch; if (p) this.mem(Float64Array, to, 8).set([p.x, p.z, p.cs, p.sn, ...p.F]); return (L?.on && L.place ? 1 : 0) | (p ? 2 : 0); } // (World.marinaSite: set once the marina's planned)
  ground(boxes, n, first, to) { const L = this.w.layout, B = this.mem(Float64Array, boxes, n * 4).slice(), box = (k) => B.subarray(k * 4, k * 4 + 4); if (first && L.needIn) L.needIn(Array.from({ length: Math.min(first, n) }, (_, k) => box(k))); const R = Uint8Array.from({ length: n }, (_, k) => (L.readyIn(...box(k)) ? 1 : 0)); this.mem(Uint8Array, to, n).set(R); }
  // a chunk of the layout, for the old streets a building still stands back from (the layout's own copy, if it has it)
  chunk(i) { const L = this.w.layout, e = this.chunks[i], b = L.chunks.get(e.ix + ',' + e.iz)?.buf; if (b) { this.chunkIn(i, b); return; } fetch(L.dir + e.file).then(gunzipped).then((z) => this.chunkIn(i, z)).catch((err) => { console.error(`[setbacks] ${L.dir}${e.file}:`, err); this.chunkIn(i, null); }); }
  chunkIn(i, b) {
    if (!this.S) return; const { E } = this; if (!b) { E.csChunk(this.S, i, 0, 0, 0, 0, 0, 0, 0); return; } const u = new Uint8Array(b), hl = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl)).trim());
    const p = E.halloc(u.length + 8) >>> 0; this.mem(Uint8Array, p, u.length).set(u); E.csChunk(this.S, i, p, 4 + hl, h.runs, h.sp, h.st, h.x0, h.z0);
  }
  // a build's boxes in the solids: their numbers. A building's vertices, and the copies of them, are C++'s: what is done to it is told there
  solids(key, tape, tile, n, masks, tiles, out) {
    const [buf, at, len, nm, nt] = this.mem(Int32Array, n, 5), B = this.answers.get(key)[buf], T = this.city.hdr.tiles, name = (t) => T[t][0] + ',' + T[t][1], flags = new Map();
    const writer = (w) => { let h = flags.get(w); if (!h) { const k = w === 'M' ? -1 : w === 'box' || w[0] === 'b' ? -2 : w === 'tank' || w[0] === 't' ? -3 : w, flag = (s, c, v) => !!this.S && !!this.E.csFlag(this.S, tape, k, s, c, v); flags.set(w, (h = { geo: { flag }, dmgW: { push: ([s, c, v]) => flag(s, c, v) } })); } return h; };
    const K = this.grid.build(new Float64Array(B.slice(at, at + len * 8)), Array.from(this.mem(Int32Array, masks, nm)), Array.from(this.mem(Int32Array, tiles, nt), name), { writer, tile: tile < 0 ? null : name(tile) }); this.mem(Int32Array, out, K.length).set(K);
  }
  copies(dk) { const flag = (s, n, v) => !!this.S && !!this.E.csHurt(this.S, dk, v); return { geo: { flag }, dmgW: { push: ([s, n, v]) => flag(s, n, v) } }; }
  unbox(tile) { const t = this.city.hdr.tiles[tile]; this.grid.drop(t[0] + ',' + t[1]); }
  farWords(spans, n, to) { const L = this.mem(Int32Array, spans, n).slice(); let k = 0; for (let i = 1; i < L.length; i += 2) k += L[i]; this.far.words(L, this.mem(Int16Array, to, k)); }
  idle() { this.runner = null; } // (New York's builder is 128 MB)

  // ---- the page's own questions
  // the building lines of tile k (kern/cityStream.h linesOf) as setback.js asks them; null: not in yet
  linesOf(k) { const L = (this.lined ||= new Map()), I = L.get(k); if (I || !this.S) return I || null; const { E } = this, n = E.csLines(this.S, k); if (n < 0) return null; const A = this.mem(Float64Array, E.csLinesAt(this.S, k), n * 10), J = indexSegs(Array.from({ length: n }, (_, q) => Array.from(A.subarray(q * 10, q * 10 + 10))), this.D.setbacks.S); L.set(k, J); return J; }
  within(k, x, z) { const e = this.grid.entry(k); return !e.parts || inParts(e.parts, x, z); } // (kern/signs.h: is (x, z) in building k itself, where it's no plain box)
  read(q, k = 0) { if (!this.S) return new Float64Array(0); const n = this.E.csRead(this.S, q, k); return this.mem(Float64Array, this.E.csAt(this.S), n).slice(); } // (numbers of it: kern/cityStream.h csRead)
  get waiting() { const [tall = 0, low = 0, far = 0, relief = 0, fed = 0] = this.read(15); return { tall, low, far, relief, fed }; } // (tall groups and low tiles not in yet, far copies, relief, what the drawing hasn't taken yet)
  get footStats() { const s = this.read(1), F = this.foot; return { ...F, n: s[3], irr: F.irr + s[4], boxes: F.boxes + s[5], max: Math.max(F.max, s[6]) }; }
  roofs() { const q = this.read(16); for (let i = 0; i < q.length;) { const [k, y, g, n, cx, cz, ux, uz, hl, hw, ar] = q.subarray(i, i + 11); i += 11; const P = []; for (let e = 0; e < n; e++, i += 2) P.push([q[i], q[i + 1]]); const h = this.helipads[k]; if (!(h.roof && h.roof.y >= y)) h.roof = { y, box: cx === cx ? { cx, cz, ux, uz, hl, hw, ar } : null, P, g }; } } // (the rooftop helipads the roofs just built came under)
  update(dt, cam) {
    if (!cam || !this.S) return; const { E, S, w } = this, q = w.cam?.quaternion, work = E.csBusy(S) || this.refiner.jobs.length, fixed = w.qName === 'low' || w.qName === 'medium' ? 3 : 5, ms = work ? grant('city', fixed + 4) : fixed; // (the frame's share of streaming: frameBudget.js)
    if (this.signs?.on) this.signs.update(); if (this.far) this.far.group.visible = FAR_ON.on; if (this.held && !E.csView(S, performance.now())) { this.held = false; w.layout.pump(); } /* (the groups in view built: the layout's far meshes go on) */
    this.mem(Float64Array, this.a, 9).set([cam.x, cam.y, cam.z, q ? -2 * (q.x * q.z + q.w * q.y) : 0, q ? 2 * (q.x * q.x + q.y * q.y) - 1 : 0, performance.now(), ms, STEP.on ? 1 : 0, FAR_ON.on ? 1 : 0]);
    const r = E.csFrame(S, this.a); if (r & 8) this.roofs(); if (r & 4 && this.refiner.jobs.length) this.refiner.step(STEP.on ? Infinity : 1, STEP.on ? 2 : Infinity); // (the low tiles first; then a huge footprint's boxes, a millisecond a frame)
    if (work) spent('city'); const k = w.lightsK ?? (w.night ? 1 : 0); this.core.emissiveK = 1.6 * Math.min(1, k / 0.12); // (buildings.js updateBuildingLights: which windows, by hour)
  }
  // the low tiles with buildings nearer than D m to (x, z) not built yet (logK.js)
  lateLow(x, z, D) { return this.S ? this.E.csLate(this.S, x, z, D) : 0; }
  get ready() { return !!this.S && !!this.E.csReady(this.S); } // (everything near the camera built)
  // (tools, tests: every tall group asked for made now; every far copy)
  tallFlush() { if (this.S) { this.E.csFlush(this.S); this.roofs(); } }
  farFlush() { if (this.S) this.E.csFarFlush(this.S); }
  // over (World.dispose): its jobs given up; then what it has in the session's memory. The rest goes with its place
  cwStop() { this.stop(); }
  free() { if (!this.S) return; this.E.csEnd(this.S); this.S = 0; this.unsent(); this.pool?.clients.delete(this); CITIES.delete(this.id); this.answers.clear(); this.runner = null; this.signs?.free?.(); this.grid.free(); this.core.free(); }
  info() { const c = this.read(0), S = this.core.stats; return { tall: c[0], tallTris: c[1], msTall: this.msTall, low: S?.pre.low ?? 0, waiting: this.waiting }; }
}

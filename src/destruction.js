// Destructible buildings. Fly into a house, a chalet or a skyscraper and it takes the blow in proportion to it (the
// kinetic energy the plane brings in, by its speed, its mass and the angle it comes in at, against the energy the
// building can soak up, by its volume): a small hit punches a hole (or knocks off a corner, the roof, a chimney), a big
// one brings the whole building down floor by floor in a cloud of dust, and a tall tower hit high up loses its top:
// the floors above come down, or the whole top section topples off and smashes into the street. Cartoon-safe: bricks,
// glass, dust, smoke and small fires, nobody inside.
//
// All of it is compiled code, in the World's module: what a blow does, how a building comes down and the debris (kern/wreck.h), what a building is
// made of and which vertices are its own (kern/touch.h), what is heard and felt of it and what the others in a session are told (kern/run.h knocks, relays).
// Here it is only made, one a World; the rest is for a look from outside: tests, tools.
//
// How it's cheap: every building is one contiguous run of vertices in its chunk's merged mesh (realBuildings.js, realCity.js
// record the run on its collision entry). A one-byte `dmg` vertex attribute (buildings.js) marks a damaged building with a slot
// in a small float texture (the height it has fallen to and the holes through it, which the building shader discards with
// jagged, sooty edges) or 255 for gone (dropped in the vertex shader). Damaging a building uploads a few bytes; no mesh is
// rebuilt. The shadow maps use the same test. Its collision entry follows: the height drops to the rubble and holes are let
// through, so you can fly through the gap afterwards. Damage lasts the whole flight (New York's low tiles stream out and back
// in: their damage is put back, solidsK.js take).
//
// Drawn by src/gfx/layers/destruct.js: debris chunks, glass, rubble mounds, scorch marks, burnt hollows, and a toppling top.
//
import { Place } from './place.js';
import { C, buildingMaterial, wallPx } from './buildings.js';
import { WorldK } from './worldK.js';
import { putIn } from './kernMod.js';

const TIER = {
  low: { chunks: 110, shards: 50, dust: 0.3, fires: 3, mounds: 24 },
  medium: { chunks: 240, shards: 120, dust: 0.5, fires: 5, mounds: 40 },
  high: { chunks: 480, shards: 260, dust: 1, fires: 9, mounds: 64 },
  ultra: { chunks: 720, shards: 380, dust: 1.2, fires: 12, mounds: 64 },
};
const NOTE = 8, STUFF = ['stone', 'fuel', 'wood', 'metal', 'glass']; // (kern/wreck.h Note; what a blow sounds of: kern/sound.h hit)
const COUNTS = ['buildings', 'slots', 'chunks', 'anims', 'proxies', 'fires', 'mounds', 'shards', 'scorch', 'cav', 'free', 'later'], FREE = 254; // (wrCount; how many buildings can be cut or holed at once)
const num = (dk) => +dk.slice(1); // (a building's name is a letter and its number in the place's list)

export class Destruction {
  constructor(world) {
    this.w = world; this.T = TIER[world.qName] || TIER[world.qBase] || TIER.medium;
    this.group = new Place('destruction'); world.group.add(this.group); // (empty: whether it is to be drawn)
    this.K = null; this.p = 0; this.of = []; // (of: the city's stream and the villages' houses it was told of)
    this.bmat = buildingMaterial({ cellPx: wallPx(world.qName), interiors: false, lean: world.qName === 'low' }); // (a falling top's walls)
    this.ready = true;
  }
  // its side in the World's module, made with the first flight in it; the module made again (never in a flight): all whole again
  here() {
    const K = WorldK.of(this.w), E = K.E; if (K !== this.K) {
      if (this.p) { this.reset(); this.K.E.wrEnd(this.p); } const T = this.T; this.K = K; E.areset(); this.p = E.wrNew(putIn(E, Int32Array.of(T.chunks, T.shards, T.mounds, T.fires, C.SLATE, C.CONCRETE, C.GRAVEL, C.COBBLE, C.SEAM, C.ASPHALT), E.aalloc), T.dust) >>> 0; this.O = E.answer() >>> 0; this.nTop = E.wrTops(this.p) >>> 0; this.of = []; this.looksIn = null; K.hits.look();
    }
    const T = this.w.towns, city = T?.city?.S || 0, H = T?.city ? null : T?.grid?.homes, homes = H?.live && H.E.memory === E.memory ? H.p : 0; if (this.of[0] !== city || this.of[1] !== homes) { this.of = [city, homes]; E.wrOf(this.p, city, homes); } return E;
  }
  get o() { return new Float64Array(this.K.E.memory.buffer, this.O, 16); }
  // how many towers' tops are falling
  get tops() { return this.p ? new Int32Array(this.K.E.memory.buffer, this.nTop, 1)[0] : 0; }
  // Everything back as a fresh World had it (main.js keeps the World for a restart): every building whole again, its
  // collision heights and vertex flags restored, the damage slots free, and no debris, mounds, scorch marks, hollows,
  // fires, toppling tops or pending dominoes left
  reset() { this.fx_ = null; if (this.p) this.K.E.wrClear(this.p); this.w.kern?.hits.reset(); /* (their heights: kern/hits.h) */ }
  // whether the building named dk has been knocked about; the ground under some has settled (villageK.js relayout: their numbers, how far, where they lie); the boxes of answer `tape` have come in: what had happened to those buildings, put back
  has(dk) { return !!this.p && !!this.K.E.wrHas(this.p, num(dk)); }
  shift(ks, dy, n) { if (this.p) this.here().wrShift(this.p, ks, dy, n); }
  back(solids, tape) { if (this.p) this.here().wrBack(this.p, solids, tape); }
  // a facade cell's look, 8 numbers each, once they are known (src/gfx/layers/destruct.js cellLooks)
  looks(L) { const E = this.here(); if (L && this.looksIn !== L) { this.looksIn = L; E.wrLooks(this.p, putIn(E, L), L.length / 8); } }

  // ---------------- a look from outside: tests, tools ----------------
  // what its dust, smoke and fire go into, as a step of its own (update) or a blow by hand is made; in a flight that is said there
  get fx() { return this.fx_ || null; }
  set fx(f) { this.fx_ = f; const E = this.here(); E.wrFx(this.p, f?.p && f.E === E ? f.p : 0); }
  // building number id there: { id, k: its number in the grid, dk, flag: its vertices' mark (0 whole, a row of the damage table, 255 gone), look: what it's made of }
  known(id) { const D = this; this.here().wrWhat(this.p, id); const o = this.o.slice(), T = this.w.towns, G = this.K.hits.grid, e = G.E.soOn(G.p, o[0]) && G.dk(o[0]) === o[1] ? G.entry(o[0]) : null; /* (none: its tile isn't in) */ return { id, k: o[0], dk: (T.city ? 'c' : 'r') + o[1], e, ob: e && this.box(e), get flag() { D.here().wrNotes(D.p, 0); D.K.E.wrWhat(D.p, id); return D.o[2]; }, look: { wall: Array.from(o.subarray(3, 6)), roof: Array.from(o.subarray(6, 9)), cell: o[9], glass: !!o[10] }, kind: o[11], stuff: STUFF[o[12]] }; }
  // a collision entry's, known from now on
  get(e) { const id = this.here().wrHouse(this.p, e.k); return id < 0 ? null : this.known(id); }
  // all of them, by name
  get states() { const n = this.info().buildings, M = new Map(); for (let id = 0; id < n; id++) { const B = this.known(id); M.set(B.dk, B); } return M; }
  // a collision entry's box: { x, z, ux, uz, hl, hw } (towns/OSM: e.ob; New York: the box in the entry; else a square).
  // An irregular building's is the box round its own boxes (e.parts, setback.js footBoxes: what's solid, World.wallBoxes)
  box(e) {
    if (e.ob) return e.ob;
    if (e.length >= 9) return { x: e[0], z: e[2], ux: e[5], uz: e[6], hl: e[7], hw: e[8] };
    return { x: e[0], z: e[2], ux: 1, uz: 0, hl: e[4], hw: e[4] };
  }
  // energy E (J) into building B at p, travelling along dir -> the give
  damage(B, E, p, dir) { return this.here().wrBlow(this.p, B.id, E, p.x, p.y, p.z, dir.x, dir.y, dir.z); }
  pieceHit(p) { return !!this.tops && this.here().wrTopHit(this.p, p.x, p.y, p.z) !== 0; } // (a point in a falling top)
  // a step of its own; out: what is to be heard of it: { type: 'building_hit', pos, power 0..1, glass, material, size } on every blow (a toppled top meeting the ground too), { type: 'collapse', pos, size, phase: 'start' | 'end' }
  update(dt, fx, cam, out) {
    this.fx = fx; const E = this.here(); if (this.info().buildings) E.wrStep(this.p, dt, cam.x, cam.z); const L = this.heard(true); if (out) out.push(...L);
  }
  heard(taken = false) {
    this.here().wrNotes(this.p, +taken); const [at, n] = this.o, N = n ? new Float64Array(this.K.E.memory.buffer, at, n * NOTE).slice() : [], L = []; for (let k = 0; k < n * NOTE; k += NOTE) { const pos = { x: N[k + 1], y: N[k + 2], z: N[k + 3] }, size = N[k + 5], B = this.known(N[k + 6]);
      L.push(N[k] ? { type: 'collapse', pos, size, phase: N[k] === 1 ? 'start' : 'end' } : { type: 'building_hit', pos, power: N[k + 4], glass: B.look.glass && !N[k + 7], material: N[k + 7] ? 'fuel' : B.stuff, size }); } return L;
  }
  // the damage table as it is now
  get table() { const E = this.here(); return new Float32Array(E.memory.buffer, E.wrTable(this.p) >>> 0, 256 * 16); }
  // the falling tops: { id, B, boxes ({ x, y, z, cu, cv, hl, hh, hw }, its own frame), met (the buildings it isn't to hit again), m: where it is }
  falling() {
    const L = [], E = this.here(), f = (a, n) => Array.from(new Float64Array(E.memory.buffer, a, n)); E.areset(); const q = E.aalloc(64) >>> 0; for (let k = 0; k < this.tops; k++) { E.wrPiece(this.p, k, q); const o = this.o.slice(), b = f(o[2], o[3] * 8), met = Array.from(new Int32Array(E.memory.buffer, o[4], o[5]));
      L.push({ id: o[0], B: this.known(o[1]), boxes: Array.from({ length: o[3] }, (_, i) => { const [x, y, z, cu, cv, hl, hh, hw] = b.slice(i * 8, i * 8 + 8); return { x, y, z, cu, cv, hl, hh, hw }; }), met: met.map((i) => this.known(i)), m: new Float32Array(E.memory.buffer, q, 16).slice() }); } return L;
  }
  // tests: a building's state; one cut down to y; its top knocked off at p along dir; a piece of debris
  state(B) { const y = this.here().wrTop(this.p, B.id), o = this.o; return { y0: o[0], hp: o[1], cut: o[2], slot: o[3], down: !!o[4], falling: !!o[5], holes: o[6], y1: o[7], top: y }; }
  cut(B, y, jag = 0) { this.here().wrCut(this.p, B.id, y, jag); }
  behead(B, p, dir, over = true) { this.here().wrBehead(this.p, B.id, p.x, p.y, p.z, dir.x, dir.z, over ? 1 : 0); }
  bit(glass, x, y, z, s, cell, r, g, b) { this.here().wrBit(this.p, glass ? 1 : 0, x, y, z, s, cell, r, g, b); }
  info() { if (this.p) this.here().wrCount(this.p); const o = this.p && this.o; return Object.fromEntries(COUNTS.map((k, i) => [k, o ? o[i] : k === 'free' ? FREE : 0])); }
}

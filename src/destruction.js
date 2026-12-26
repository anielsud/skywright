// Destructible buildings. Fly into a house, a chalet or a skyscraper and it takes the blow in proportion to it (the
// kinetic energy the plane brings in, by its speed, its mass and the angle it comes in at, against the energy the
// building can soak up, by its volume): a small hit punches a hole (or knocks off a corner, the roof, a chimney), a big
// one brings the whole building down floor by floor in a cloud of dust, and a tall tower hit high up loses its top:
// the floors above come down, or the whole top section topples off and smashes into the street. Cartoon-safe: bricks,
// glass, dust, smoke and small fires, nobody inside.
//
// What a blow does, how a building comes down and all of the debris are compiled code (kern/wreck.h), in the World's module: this is
// the page's side of it. A building is a state there once something has touched it; here it is { id, dk, ents, ob, parts, look },
// what only the page knows: its collision entries, whose heights follow, and its vertices.
//
// How it's cheap: every building is one contiguous run of vertices in its chunk's merged mesh (realBuildings.js, realCity.js
// record the run on its collision entry). A one-byte `dmg` vertex attribute (buildings.js) marks a damaged building with a slot
// in a small float texture (the height it has fallen to and the holes through it, which the building shader discards with
// jagged, sooty edges) or 255 for gone (dropped in the vertex shader). Damaging a building uploads a few bytes; no mesh is
// rebuilt. The shadow maps use the same test. Its collision entry follows: the height drops to the rubble and holes are let
// through, so you can fly through the gap afterwards. Damage lasts the whole flight (New York's low tiles stream out and back
// in: their damage is re-applied by restore()).
//
// Drawn by src/gfx/layers/destruct.js: debris chunks, glass, rubble mounds, scorch marks, burnt hollows, and a toppling top.
//
// Events for sound (pushed to the flight's events, see main.js): {type: 'building_hit', pos, power 0..1, glass,
// material, size} on every blow, and {type: 'collapse', pos, size, phase: 'start' | 'end'} when a building (or a
// top section) comes down and when it has settled; the toppled top hitting the ground is a 'building_hit' too.
import * as THREE from 'three';
import { Place } from './place.js';
import { DMG, DMG_SLOTS, DMG_HOLES, C, buildingMaterial, tierCells, wallPx } from './buildings.js';
import { WorldK } from './worldK.js';
import { BUILDING } from './hitsK.js';
import { putIn } from './kernMod.js';

const TIER = {
  low: { chunks: 110, shards: 50, dust: 0.3, fires: 3, mounds: 24 },
  medium: { chunks: 240, shards: 120, dust: 0.5, fires: 5, mounds: 40 },
  high: { chunks: 480, shards: 260, dust: 1, fires: 9, mounds: 64 },
  ultra: { chunks: 720, shards: 380, dust: 1.2, fires: 12, mounds: 64 },
};
const ROW = (1 + DMG_HOLES) * 4; // floats per damage slot
const KIND = { waterTower: 1, gasStation: 2, silo: 3 }; // (kern/wreck.h K_*)
const I32 = (a) => Int32Array.from(a);
const _c = new THREE.Color(), lin = (hex) => { _c.setHex(hex); return [_c.r, _c.g, _c.b]; };
const MATERIAL = (cell) => ([C.WOOD, C.WOOD_WIN, C.WTANK, C.WOOD_DOOR, C.BOARDS, C.CLAP, C.CLAP_WIN, C.CLAP_DOOR, C.DARKWOOD, C.THATCH, C.LOG, C.LOG_WIN, C.TIMBER_WIN].includes(cell) ? 'wood'
  : [C.BRICK, C.BRICK_WIN].includes(cell) ? 'brick' : [C.STONE, C.STONE_WIN, C.LIME, C.LIME_WIN, C.BROWN_WIN, C.ADOBE, C.ADOBE_WIN, C.ADOBE_WIN2, C.ADOBE_DOOR, C.CHURCH_WIN, C.MASONRY_WIN].includes(cell) ? 'stone'
    : cell === C.GLASS ? 'glass' : [C.METAL, C.SEAM, C.HANGAR_DOOR].includes(cell) ? 'metal' : 'concrete');


const noDamage = () => { DMG.data.fill(0); for (let s = 0; s < DMG_SLOTS; s++) DMG.data[s * ROW] = 1e9; DMG.tex.needsUpdate = true; };
export class Destruction {
  constructor(world) {
    this.w = world; this.T = TIER[world.qName] || TIER[world.qBase] || TIER.medium;
    this.group = new Place('destruction'); world.group.add(this.group); // (empty: whether it is to be drawn)
    this.states = new Map(); // building key (collision entry .dk) -> what's known of it here
    this.byId = []; this.events = []; this.tops = 0; this.K = null; this.p = 0; this.fxOn = 0;
    this.fx = null; this.onImpact = null; // (main.js: the flight's effects; multiplayer relay of our own blows)
    this.bmat = buildingMaterial({ cellPx: wallPx(world.qName), interiors: false, lean: world.qName === 'low' }); // (a falling top's walls)
    noDamage(); this.ready = true;
  }
  // its side in the World's module, made with the first flight in it; the module made again (never in a flight): all whole again
  here() {
    const K = WorldK.of(this.w), E = K.E; if (K !== this.K) {
      if (this.p) { const f = this.fx, m = this.onImpact; this.reset(); this.K.E.wrEnd(this.p); this.fx = f; this.onImpact = m; } const T = this.T; this.K = K; E.areset(); this.p = E.wrNew(putIn(E, I32([T.chunks, T.shards, T.mounds, T.fires, C.SLATE, C.CONCRETE, C.GRAVEL, C.COBBLE, C.SEAM, C.ASPHALT]), E.aalloc), T.dust) >>> 0; this.O = E.answer() >>> 0; this.fxOn = 0; this.looksIn = null; K.hits.look();
    }
    const f = this.fx?.p && this.fx.E === E ? this.fx.p : 0; if (f !== this.fxOn) E.wrFx(this.p, (this.fxOn = f)); return E;
  }
  get o() { return new Float64Array(this.K.E.memory.buffer, this.O, 16); }
  // building k (its number in the grid) touched for the first time, to be number id: what it's made of, into d (kern/hits.h A_LOOK)
  touched(k, id, d) {
    const e = this.K.hits.grid.entry(k), L = this.look(e), B = { id, dk: e.dk, ents: [e], ob: this.box(e), parts: e.parts || null, flag: 0, look: L }; this.states.set(e.dk, (this.byId[id] = B)); this.w.towns?.city?.core?.hurt(e.dk); // (hurt: what stood behind it is drawn from now on)
    new Float64Array(this.K.E.memory.buffer, d, 9).set([...L.wall, ...L.roof, L.cell, L.glass ? 1 : 0, KIND[e.type] || 0]);
  }
  // what has happened in there since: the damage table, how many tops are falling, the vertices to mark, what is to be heard, what the other pilots are to hear of
  told() {
    this.K.E.wrSay(this.p); const o = this.o, M = this.K.E.memory.buffer, n = o[1]; this.tops = o[4]; if (o[3]) { DMG.data.set(new Float32Array(M, o[2], DMG_SLOTS * ROW)); DMG.tex.needsUpdate = true; }
    const F = o[6] ? new Int32Array(M, o[5], o[6] * 2).slice() : [], S = o[8] ? new Float64Array(M, o[7], o[8] * 8).slice() : [];
    if (n) { const N = new Float64Array(M, o[0], n * 8); for (let k = 0; k < n * 8; k += 8) { const L = this.byId[N[k + 6]].look, pos = new THREE.Vector3(N[k + 1], N[k + 2], N[k + 3]), size = N[k + 5];
      this.events.push(N[k] ? { type: 'collapse', pos, size, phase: N[k] === 1 ? 'start' : 'end' } : { type: 'building_hit', pos, power: N[k + 4], glass: L.glass && !N[k + 7], material: N[k + 7] ? 'fuel' : MATERIAL(L.cell), size }); } }
    for (let k = 0; k < F.length; k += 2) this.setFlag(this.byId[F[k]], F[k + 1]);
    if (this.onImpact) for (let k = 0; k < S.length; k += 8) { const at = (i, q) => [0, 1, 2].map((j) => Math.round(S[k + i + j] * q) / q); this.onImpact({ p: at(0, 10), E: Math.round(S[k + 6]), d: at(3, 100), s: Math.round(S[k + 7]) }); }
  }
  // Everything back as a fresh World had it (main.js keeps the World for a restart): every building whole again, its
  // collision heights and vertex flags restored, the damage slots free, and no debris, mounds, scorch marks, hollows,
  // fires, toppling tops or pending dominoes left
  reset() {
    for (const B of this.states.values()) if (B.flag) this.setFlag(B, 0);
    this.states.clear(); this.byId = []; this.events = []; this.tops = 0; this.fx = null; this.onImpact = null; noDamage(); this.w.towns?.city?.core?.hurt(null);
    if (this.p) { const E = this.K.E; E.wrClear(this.p); E.wrFx(this.p, (this.fxOn = 0)); } this.w.kern?.hits.reset(); /* (their heights: kern/hits.h) */
  }

  // ---------------- buildings: state, look, vertices ----------------
  // a collision entry's box: { x, z, ux, uz, hl, hw } (towns/OSM: e.ob; New York: the box in the entry; else a square).
  // An irregular building's is the box round its own boxes (e.parts, setback.js footBoxes: what's solid, World.wallBoxes)
  box(e) {
    if (e.ob) return e.ob;
    if (e.length >= 9) return { x: e[0], z: e[2], ux: e[5], uz: e[6], hl: e[7], hw: e[8] };
    return { x: e[0], z: e[2], ux: 1, uz: 0, hl: e[4], hw: e[4] };
  }
  // an entry's state (tests; a blow makes it in there)
  get(e) {
    if (!this.states.has(e.dk)) this.here().wrHouse(this.p, e.k); return this.states.get(e.dk); // (-> touched)
  }
  // what it's made of: its walls' cell, their colour and its roof's (linear), glass (from its vertices when the arrays are still around)
  look(e) {
    const l = e.look; if (l?.wall) return l; if (l) return { cell: l.cell, wall: lin(l.col), roof: lin(l.rcol ?? 0x6a6460), glass: !!l.glass };
    const L = { cell: C.PLAIN, wall: lin(0xd8d0c4), roof: lin(0x6a6460), glass: false }, [h, s0, n] = e.rng?.[0] || [];
    const A = h?.geo?.attributes, atl = A?.atl?.array, col = A?.color?.array, nor = A?.normal?.array;
    if (!atl || atl.length < (s0 + n) * 4 || !col || !nor) return L;
    const cnt = new Map(), wall = [0, 0, 0, 0], roof = [0, 0, 0, 0]; let glass = 0;
    for (let i = s0; i < s0 + n; i += 4) {
      const ny = nor[i * 3 + 1], cell = atl[i * 4], S = Math.abs(ny) < 40 ? wall : ny > 40 ? roof : null; if (!S) continue; for (let k = 0; k < 3; k++) S[k] += col[i * 3 + k] / 255; S[3]++;
      if (S === wall) { cnt.set(cell, (cnt.get(cell) || 0) + 1); if (cell === C.GLASS) glass++; }
    }
    let best = -1; for (const [c, k] of cnt) if (k > best) { best = k; L.cell = tierCells(c)[1]; } // (a two-tier wall: its upper floors' cell)
    if (wall[3]) L.wall = wall.slice(0, 3).map((x) => x / wall[3]); if (roof[3]) L.roof = roof.slice(0, 3).map((x) => x / roof[3]); // (a mesh's colours are linear already)
    L.glass = glass > wall[3] * 0.3; return L;
  }
  // write a building's dmg byte (0 intact, slot, 255 gone) into its vertex runs
  setFlag(B, val) {
    B.flag = val;
    for (const e of B.ents) for (const [h, s, n] of e.rng || []) {
      if (!n) continue;
      if (h.geo?.flag) { if (h.geo.flag(s, n, val)) DMG.ver++; continue; } // (a city's: cityDraw.js CoreGeo)
      const a = h.geo?.attributes.dmg;
      if (val && a && !a.cut) { a.cut = true; DMG.ver++; } // (its meshes drawn by the program that cuts holes: buildings.js useSolid)
      if (!a) { (h.dmgW || (h.dmgW = [])).push([s, n, val]); continue; } // (its mesh isn't built yet: when it is)
      // static meshes free their arrays once uploaded (realCity.js): a zeroed stand-in, of which only this run uploads
      if (a.array.length !== a.count) a.array = new Uint8Array(a.count);
      a.array.fill(val, s, s + n); a.addUpdateRange(s, n); a.needsUpdate = true;
    }
  }
  // New York's low tiles stream back in: put back what had happened to this building
  restore(e) {
    const B = this.states.get(e.dk); if (!B) return; const E = this.here(); this.told(); B.ents = [e]; if (e.parts) B.parts = e.parts;
    if (B.flag) for (const [h, s, n] of e.rng || []) (h.dmgW || (h.dmgW = [])).push([s, n, B.flag]); E.wrBack(this.p, e.k);
  }
  shift(B, dy) { this.here().wrShift(this.p, B.id, dy); } // (the ground it stands on settled by dy)
  // ---------------- impacts (your own vehicle's: kern/wreck.h strike) ----------------
  // a blow from another pilot (net.js): the same building, the same energy
  remote(m) {
    const ok = (x) => Number.isFinite(x) && Math.abs(x) < 1e6;
    if (!m || !Array.isArray(m.p) || !Array.isArray(m.d) || !m.p.every(ok) || !m.d.every(ok) || !(m.E > 0 && m.E < 1e11)) return;
    const p = new THREE.Vector3(...m.p), E = this.here(), { hits } = this.K; if (hits.at(p, false) !== BUILDING) return; const id = E.wrHouse(this.p, this.K.o[1]); this.damage(this.byId[id], m.E, p, { x: m.d[0], y: m.d[1], z: m.d[2] });
  }
  // energy E (J) into building B at p, travelling along dir -> the give
  damage(B, E, p, dir) { const g = this.here().wrBlow(this.p, B.id, E, p.x, p.y, p.z, dir.x, dir.y, dir.z); this.told(); return g; }
  pieceHit(p) { return !!this.tops && this.here().wrTopHit(this.p, p.x, p.y, p.z) !== 0; } // (tests: a point in a falling top)

  // ---------------- per frame ----------------
  // dt: the flight's (slow-motion) step; cam: camera position; out: the flight's event list (sounds)
  update(dt, fx, cam, out) {
    this.fx = fx; if (this.byId.length) { this.here().wrStep(this.p, dt, cam.x, cam.z); this.told(); } // (nothing touched yet: nothing to do)
    if (out && this.events.length) out.push(...this.events.splice(0));
  }
  // stepped in the flight's frame (kern/round.h): what of it the page is told
  stepped(fx, out) { this.fx = fx; if (this.byId.length) this.told(); if (this.events.length) out.push(...this.events.splice(0)); }
  // the falling tops: { id, B, boxes ({ x, y, z, cu, cv, hl, hh, hw }, its own frame), met (the buildings it isn't to hit again), m: where it is }
  falling() {
    const L = [], E = this.here(), f = (a, n) => Array.from(new Float64Array(E.memory.buffer, a, n)); E.areset(); const q = E.aalloc(64) >>> 0; for (let k = 0; k < this.tops; k++) { E.wrPiece(this.p, k, q); const o = this.o, b = f(o[2], o[3] * 8);
      L.push({ id: o[0], B: this.byId[o[1]], boxes: Array.from({ length: o[3] }, (_, i) => { const [x, y, z, cu, cv, hl, hh, hw] = b.slice(i * 8, i * 8 + 8); return { x, y, z, cu, cv, hl, hh, hw }; }), met: Array.from(new Int32Array(E.memory.buffer, o[4], o[5]), (i) => this.byId[i]), m: new Float32Array(E.memory.buffer, q, 16).slice() }); } return L;
  }
  // a facade cell's look, 8 numbers each, once they are known (src/gfx/layers/destruct.js cellLooks)
  looks(L) { const E = this.here(); if (L && this.looksIn !== L) { this.looksIn = L; E.wrLooks(this.p, putIn(E, L), L.length / 8); } }
  // tests: a building's state; one cut down to y; its top knocked off at p along dir; a piece of debris
  state(B) { const y = this.here().wrTop(this.p, B.id), o = this.o; return { y0: o[0], hp: o[1], cut: o[2], slot: o[3], down: !!o[4], falling: !!o[5], holes: o[6], y1: o[7], top: y }; }
  cut(B, y, jag = 0) { this.here().wrCut(this.p, B.id, y, jag); this.told(); }
  behead(B, p, dir, over = true) { this.here().wrBehead(this.p, B.id, p.x, p.y, p.z, dir.x, dir.z, over ? 1 : 0); this.told(); }
  bit(glass, x, y, z, s, cell, r, g, b) { this.here().wrBit(this.p, glass ? 1 : 0, x, y, z, s, cell, r, g, b); }
  info() { if (!this.p) return { buildings: 0, slots: 0, chunks: 0, anims: 0, proxies: 0, fires: 0, mounds: 0, shards: 0, scorch: 0, cav: 0, free: DMG_SLOTS - 2, later: 0 }; this.here().wrCount(this.p); const o = this.o; return { buildings: o[0], slots: o[1], chunks: o[2], anims: o[3], proxies: o[4], fires: o[5], mounds: o[6], shards: o[7], scorch: o[8], cav: o[9], free: o[10], later: o[11] }; }
}

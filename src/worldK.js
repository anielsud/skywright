// What the game stands on and runs into, in compiled code (kern/game.cpp, kern/world.h): World.groundAt, maxGround, surfRay and
// surfPoint. The World's ground is put in once (groundK.js) with the water, the paving, the decks, the launch pad and the
// built structures; the baked layout's chunks as something first stands on them, taken out as the layout drops them.
// The vehicles fly in the same module (flightK.js), so what they ask of the ground never leaves it.
import * as THREE from 'three';
import { WASM } from '../vendor/kern/game.js';
import { KMOD, putIn } from './kernMod.js';
import { guest, finish } from './lentK.js';
import { IDS } from './penIds.js';
import { GroundK, GRID, TODAY } from './groundK.js';
import { HitsK } from './hitsK.js';

export const SURF = ['runway', 'sand', 'rock', 'grass', 'slick', 'water', 'snow']; // (kern/world.h T_*; the first five collide.js SURFACES)
const F = (...v) => Float64Array.from(v), I = (...v) => Int32Array.from(v), akey = (i, j) => (i + 32768) * 65536 + (j + 32768), NONE = { H: null };

export class WorldK extends GroundK {
  // w's: made again when its grids or roads are (while it is being built)
  static of(w) {
    const G = w.ground || NONE; let k = w.kern;
    if (!k || k.H !== G.H || k.Hh !== G.Hh || k.rs !== G.rs || k.cityD !== G.cityD || k.real !== w.real || k.areas !== w.net?.areas) k = make(w);
    if (k.pad !== w.pad?.info) k.padIn(w.pad); if (k.nShape !== (w.surfs?.length || 0)) k.shapesIn(w.surfs); k.hits.look(); return k;
  }
  constructor(w, E) {
    super(w.ground || NONE, E); this.w = w; this.hits = new HitsK(this); /* (what stands about in it) */ this.real = w.real; this.areas = w.net?.areas; this.pad = undefined; this.nShape = 0; this.O = E.answer() >>> 0; this.ends = new Set(); /* (what is drawn out of it, to be let go of first: thingsK.js) */
    const loc = w.loc, C = w.real?.cover, R = w.runways || [], p = (A) => putIn(E, A);
    E.worldSet(p(F(w.waterLevel, loc.rwyH, loc.snowline ?? NaN, R[0]?.len || 0, R[0]?.width || 0, ...R.map((r) => r.x), C?.x0 || 0, C?.z0 || 0, C?.size || 1)), p(I(R.length, loc.desert ? 1 : 0, C?.n || 0)), C ? p(C.d) : 0);
    if (this.rs) E.decksSet();
    const H = w.real?.riverHash; if (H?.size) { const at = new Map(), S = [], K = [], L = []; for (const [k, c] of H) { const i = Math.round(k / 65536), j = k - i * 65536; /* (its key: i * 65536 + j, j either sign) */ for (let q = 0; q < c.length; q += 2) { const a = c[q], b = c[q + 1]; let s = at.get(a); if (s === undefined) { at.set(a, (s = S.length / 8)); S.push(a.x, a.z, a.h, a.w, b.x, b.z, b.h, b.w); } K.push(i, j); L.push(s); } } E.riversSet(p(F(...S)), p(I(...K)), p(I(...L)), L.length); }
    const A = this.areas; if (A?.length) { const cells = new Map(), box = [], ring = [], st = [0], K = [], L = [];
      A.forEach((a, q) => { box.push(...a.bb); for (const v of a.ring) ring.push(v); st.push(ring.length / 2); for (let j = Math.floor(a.bb[1] / 64); j <= Math.floor(a.bb[3] / 64); j++) for (let i = Math.floor(a.bb[0] / 64); i <= Math.floor(a.bb[2] / 64); i++) { const k = i + ',' + j; let c = cells.get(k); if (!c) cells.set(k, (c = [i, j, []])); c[2].push(q); } });
      for (const [i, j, c] of cells.values()) for (const q of c) { K.push(i, j); L.push(q); } E.plazasSet(p(F(...box)), p(Float64Array.from(ring)), p(I(...st)), p(Int32Array.from(A, (a) => (a.surf === 2 ? 1 : 0))), p(Int32Array.from(K)), p(Int32Array.from(L)), L.length); }
    const LY = w.layout; if (LY) { LY.kernOf = this; if (!LY.kernTold) { LY.kernTold = true; LY.onChunk?.((c, on) => { const k = LY.kernOf, key = akey(c.ix, c.iz), s = k?.at.get(key); if (!on && s) k.out(key, s); if (c.wallSeg) k?.hits.laid(c, on); }); } }
  }
  // the pad as it stands now (its stand is made for what flies)
  padIn(P) { this.pad = P?.info; const s = P?.info, PAD = P?.dims, d = s ? new THREE.Vector3(0, PAD.RAMP, P.lo - 0.3 - P.top).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), P.yaw) : null; this.E.padSet(s ? this.in(F(P.x, P.z, P.cs, P.sn, s.rIn, s.rOut, P.deckY, P.top, P.floorY, P.lo, P.w, PAD.HALF, PAD.RAMP, PAD.RAMP_W, d.x, d.y, d.z)) : 0, s ? 1 : 0); }
  shapesIn(L = []) { for (; this.nShape < L.length; this.nShape++) { const m = L[this.nShape], q = putIn(this.E, m.raw); this.E.shapeAdd(q, m.n, m.cell); this.E.hfree(q); } }
  in(A) { this.E.areset(); return putIn(this.E, A, this.E.aalloc); }
  // a layout chunk wanted at once: in, if the layout has its surface
  chunk(i, j) {
    const L = this.w.layout, c = L?.on ? L.chunkAt(i, j) : null, m = c?.m.fine; if (!m || !c.phys) return 0; const k = akey(i, j), s = this.at.get(k); if (s) this.out(k, s);
    this.use++; this.room(); this.slot(k, { L: { x0: c.L.x0, z0: c.L.z0 }, m, ix: c.phys }); return 1;
  }
  // the World is gone, or this is made again: nothing of it held
  gone() { const w = this.w; if (!w) return; if (w.ground?.kern === this) w.ground.kern = null; if (w.layout?.kernOf === this) w.layout.kernOf = null; w.kern = null; this.hits = this.link.k = this.link.w = this.link.E = this.w = this.G = this.real = this.areas = this.rs = null; this.at.clear(); this.slots = []; }
  end() { const E = this.E; for (const f of [...this.ends]) f(); this.gone(); finish(E); }
  free() {} // (gone's: the game's module isn't shared)
  begin() { this.use++; } // (its chunks are the layout's: told of what goes)
  heights(P, mode) { return super.heights(P, mode === GRID ? TODAY : mode); } // (Ground.many here: the page's Ground has no chunks)
  get o() { const b = this.E.memory.buffer; return this.buf === b ? this.f : ((this.buf = b), (this.f = new Float64Array(b, this.O, 16))); }
  ground(x, z, y) { this.E.at(x, z, y); const r = this.o; return { h: r[0], n: new THREE.Vector3(r[1], r[2], r[3]), type: SURF[r[4]] }; }
  ray(o, d, len) { if (!this.nShape || !this.E.ray(o.x, o.y, o.z, d.x, d.y, d.z, len)) return null; const r = this.o; return { t: r[0], n: new THREE.Vector3(r[1], r[2], r[3]), type: SURF[r[4]] }; }
  point(p) { if (!this.nShape || !this.E.point(p.x, p.y, p.z)) return null; const r = this.o; return { pen: r[0], n: new THREE.Vector3(r[1], r[2], r[3]), type: SURF[r[4]] }; }
}
// What the module asks of the page (its imports): through one holder, emptied when the World goes, so that nothing the browser
// keeps of a module keeps a World. ASK: the vehicles' env while one is stepped (flightK.js): a stand-in's ground (0), top (1)
// and wind (2). street: the traffic being stepped (trafficK.js asked); play: the flight whose frame it is (playK.js asked)
export const ASK = { env: null, street: null, play: null }; const _p = new THREE.Vector3();
function start(at, beside = null) {
  const answer = () => { const b = at.E.memory.buffer; return at.buf === b ? at.o : ((at.buf = b), (at.o = new Float64Array(b, at.E.answer() >>> 0, 16))); };
  const ask = (what, x, y, z) => {
    if (what === 0) { const g = ASK.env.groundAt(x, z, y === Infinity ? undefined : y), o = answer(); o[0] = g.h; o[1] = g.n.x; o[2] = g.n.y; o[3] = g.n.z; o[4] = Math.max(0, SURF.indexOf(g.type)); }
    else if (what === 1) { const h = ASK.env.maxGround(x, z); answer()[0] = h; } else { const w = ASK.env.windAt(_p.set(x, y, z)), o = answer(); o[0] = w.x; o[1] = w.y; o[2] = w.z; }
  };
  const on = KMOD.on; KMOD.on = true; /* (no JavaScript of its own to fall back on) */
  try {
    const E = guest('game', WASM, { ids: IDS.take, chunk: (i, j) => (at.k ? at.k.chunk(i, j) : 0), outside: (x, z) => (at.w?.ground ? at.w.ground.outside(x, z) : -Infinity), raw: (x, z) => (at.w ? at.w.rawHeight(x, z) : 0), land: (x, z) => at.w?.real?.height(x, z) ?? 0,
      edge: (x, z, reach) => { const L = at.w?.layout?.on ? at.w.layout.edgeAt(x, z, reach) : null; if (!L) return 0; const o = answer(); o[0] = L.px; o[1] = L.pz; o[2] = L.nx; o[3] = L.nz; o[4] = L.d; o[5] = L.hw; return 1; }, /* (where a road's lamps stand: kern/roadTiles.h) */
      within: (k, x, z) => (at.w?.towns?.city?.within(k, x, z) ? 1 : 0),
      ask, play: () => ASK.play.asked() ?? 0, street: (what, a, b, c, d) => ASK.street.asked(what, a, b, c, d) ?? 0,
      hits: (what, a, x, y, z, d) => at.k?.hits?.asked(what, a, x, y, z, d >>> 0) ?? 0 }, beside); // (hits: what the page works out of what stands about: hitsK.js)
    if (!E) throw new Error('no WebAssembly here'); return (at.E = E);
  } finally { KMOD.on = on; }
}
// (a World's lies in the memory of the session's: the trees and a city's buildings are in that one, and read from this: kern/hits.h)
function make(w) { w.kern?.gone(); const at = { k: null, w }, k = (at.k = w.kern = new WorldK(w, start(at, noWorld().E))); k.link = at; if (w.ground) { w.ground.kern?.free(); w.ground.kern = k; } return k; }
let bare = null; // the module with no World in it: a vehicle in a stand-in's env, or in none (the wind tunnel, one being built)
export const noWorld = () => (bare ||= { E: start({ k: null, w: null }) });

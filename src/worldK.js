// What the game stands on and runs into, in compiled code (kern/game.cpp, kern/world.h): World.groundAt, maxGround, surfRay and
// surfPoint. The World's ground is put in once (groundK.js) with the water, the paving, the decks, the launch pad and the
// built structures; the squares lie there already (squares.js).
// The vehicles fly in the same module (flightK.js), so what they ask of the ground never leaves it.
import * as THREE from 'three';
import { WASM } from '../vendor/kern/game.js';
import { KMOD, putIn } from './kernMod.js';
import { guest, finish, share } from './lentK.js';
import { IDS } from './penIds.js';
import { GroundK } from './groundK.js';
import { HitsK } from './hitsK.js';
import { mappedIn, mappedOf } from './mapped.js';
import { hereOf, hereGone } from './fieldK.js';
import { doIn, homeIs } from './worksK.js';
import { asked } from './doors.js';
import { textAt } from './placeK.js';
import { FACADES } from './facades.js';

export const SURF = ['runway', 'sand', 'rock', 'grass', 'slick', 'water', 'snow', 'rail']; // (kern/world.h T_*)
const F = (...v) => Float64Array.from(v), I = (...v) => Int32Array.from(v), NONE = { H: null };

export class WorldK extends GroundK {
  // w's: the place it was built in (kern/place.h), which it keeps. (A test's World, built by the page: made again when its grids are)
  static of(w) {
    const G = w.ground || NONE; let k = w.kern;
    if (!k || k.H !== G.H || k.Hh !== G.Hh || k.cityD !== G.cityD || k.real !== w.real || k.areas !== w.net?.areas) k = make(w);
    k.hits.look(); return k;
  }
  // stands: its build has put all of it in (kern/placeStand.h): else (the tests', made again) from what the page has
  constructor(w, E, stands = false) {
    super(w.ground || NONE, E, stands); this.w = w; this.hits = new HitsK(this); /* (what stands about in it) */ this.real = w.real; this.areas = w.net?.areas; this.O = E.answer() >>> 0; this.before = []; /* (its places before, while it was being built) */ this.ends = new Set(); /* (what is drawn out of it, to be let go of first: thingsK.js) */
    const loc = w.loc, C = w.real?.cover, p = (A) => putIn(E, A);
    this.mapped = true; /* (woodsK.js: not again) */ if (!stands) { E.worldSet(p(F(w.waterLevel, loc.rwyH, loc.snowline ?? NaN, C?.x0 || 0, C?.z0 || 0, C?.size || 1)), p(I(loc.desert ? 1 : 0, C?.n || 0)), C ? w.real.coverAt?.() || p(C.d) : 0); mappedIn(E, mappedOf(w)); }
  }
  in(A) { this.E.areset(); return putIn(this.E, A, this.E.aalloc); }
  // the World is gone, or this is made again: nothing of it held
  gone() { const w = this.w; if (!w) return; if (w.ground?.kern === this) w.ground.kern = null; w.kern = null; this.hits = this.link.k = this.link.w = this.link.E = this.w = this.G = this.real = this.areas = null; }
  end() { const { E, w } = this; for (const f of [...this.ends]) f(); this.gone(); finish(E); for (const r of this.before) { const e = r.deref(); if (e) finish(e); } this.before = []; if (w) hereGone(w); }
  free() {} // (gone's: the game's module isn't shared)
  get o() { const b = this.E.memory.buffer; return this.buf === b ? this.f : ((this.buf = b), (this.f = new Float64Array(b, this.O, 16))); } // (all of it: kern/flight.h O)
  ground(x, z, y) { this.E.at(x, z, y); const r = this.o; return { h: r[0], n: new THREE.Vector3(r[1], r[2], r[3]), type: SURF[r[4]] }; }
  ray(o, d, len) { if (!this.E.ray(o.x, o.y, o.z, d.x, d.y, d.z, len)) return null; const r = this.o; return { t: r[0], n: new THREE.Vector3(r[1], r[2], r[3]), type: SURF[r[4]] }; }
  point(p) { if (!this.E.point(p.x, p.y, p.z)) return null; const r = this.o; return { pen: r[0], n: new THREE.Vector3(r[1], r[2], r[3]), type: SURF[r[4]] }; }
}
// What the module asks of the page (its imports): through one holder, emptied when the World goes, so that nothing the browser
// keeps of a module keeps a World. ASK: the vehicles' env while one is stepped (flightK.js): a stand-in's ground (0), top (1)
// and wind (2). play: the flight whose frame it is (hitsK.js); folk: the people's module, once there is one (crew.js); live: a vehicle's needles moved (displays.js); yard: the hangar's vehicle (hangar.js asked); living: the trees whose frame it is (flora.js: kern/living.h); step: the flight being stepped (roundK.js: kern/step.h); squares: their files (squares.js); crew: the workers (crewK.js)
export const ASK = { env: null, play: null, folk: null, live: null, yard: null, living: null, step: null, files: null, squares: null, crew: null }; const _p = new THREE.Vector3();
async function late(id, path) {
  let b = null; try { const r = await fetch(path); if (r.ok) b = new Uint8Array(await r.arrayBuffer()); else console.warn(`${path}: ${r.status}`); } catch (e) { console.warn(path, e); }
  const { E } = noWorld(), p = b ? E.fileRoom(b.length) >>> 0 : 0; if (p) new Uint8Array(E.memory.buffer, p, b.length).set(b); if (!E.ldLate(id, p ? 0 : 1, p, b?.length || 0)) console.warn(`${path} is broken`);
}
// The module is one, for as long as the page; what it keeps of a World (kern/here.h) is one of its places, with a heap of its own. K.E are the module's functions as that place's: each says which it is
// for first, when the last call was for another. cur: the one the module is in; back there after whatever the page does while it is asked something.
let raw = null, cur = 0; const AT = new Map(), BARE = { p: 0, k: null, w: null, here: null }; // (AT: a place -> what the page has of it, held by its functions)
const go = (p) => { if (cur !== p) { raw.worldIn(p); cur = p; } }, whose = () => (cur && AT.get(cur)?.deref()) || BARE;
const answer = (at) => { const b = at.E.memory.buffer; return at.buf === b ? at.o : ((at.buf = b), (at.o = new Float64Array(b, at.E.answer() >>> 0, 16))); };
const back = (f) => (...a) => { const was = cur; try { return f(whose(), ...a); } finally { go(was); } };
// (as many arguments as it takes: no lists made a call)
const as = (f, p) => { switch (f.length) {
  case 0: return () => { if (cur !== p) go(p); return f(); };
  case 1: return (a) => { if (cur !== p) go(p); return f(a); };
  case 2: return (a, b) => { if (cur !== p) go(p); return f(a, b); };
  case 3: return (a, b, c) => { if (cur !== p) go(p); return f(a, b, c); };
  case 4: return (a, b, c, d) => { if (cur !== p) go(p); return f(a, b, c, d); };
  case 5: return (a, b, c, d, e) => { if (cur !== p) go(p); return f(a, b, c, d, e); };
  case 6: return (a, b, c, d, e, g) => { if (cur !== p) go(p); return f(a, b, c, d, e, g); };
  case 7: return (a, b, c, d, e, g, h) => { if (cur !== p) go(p); return f(a, b, c, d, e, g, h); };
  case 8: return (a, b, c, d, e, g, h, i) => { if (cur !== p) go(p); return f(a, b, c, d, e, g, h, i); };
  default: return (...a) => { if (cur !== p) go(p); return f(...a); }; } };
const functions = (at) => { const E = { memory: raw.memory, place: at.p }; for (const k in raw) if (typeof raw[k] === 'function') E[k] = as(raw[k], at.p); return (at.E = E); };
function start() {
  const ask = (at, what, x, y, z) => {
    if (what === 0) { const g = ASK.env.groundAt(x, z, y === Infinity ? undefined : y), o = answer(at); o[0] = g.h; o[1] = g.n.x; o[2] = g.n.y; o[3] = g.n.z; o[4] = Math.max(0, SURF.indexOf(g.type)); }
    else if (what === 3) answer(at)[0] = ASK.env.bedAt?.(x, z) ?? -30; /* (a stand-in's sea is 30 m deep, unless it says) */
    else if (what === 1) { const h = ASK.env.maxGround(x, z); answer(at)[0] = h; } else { const w = ASK.env.windAt(_p.set(x, y, z)), o = answer(at); o[0] = w.x; o[1] = w.y; o[2] = w.z; }
  };
  const on = KMOD.on; KMOD.on = true; /* (no JavaScript of its own to fall back on) */
  try {
    raw = guest('game', WASM, { ids: IDS.take, now: (p) => { cur = p >>> 0; }, /* (a frame goes from place to place: kern/show.h) */ outside: back((at, h, x, z) => (at.w?.ground ? at.w.ground.outside(x, z) : -Infinity)), raw: back((at, h, x, z) => (at.w ? at.w.rawHeight(x, z) : 0)), land: back((at, h, x, z) => at.w?.real?.height(x, z) ?? 0), /* (these three: a stand-in's; a World's own module is asked straight: make) */
      door: back((at, who, what, a, b, c, d) => asked(who, what, a, b, c, d)), /* (what streams the ground) */
      clock: () => performance.now(), /* (kern/tunnelRun.h) */ m_tan: Math.tan, m_atan2: Math.atan2,
      fileAsk: back((at, id, path) => (id >>> 30 ? ASK.squares : ASK.files).ask(id >>> 0, textAt(raw, path))), /* (from 1 << 30 on, a square's, kern/squareRun.h) */ crewPost: back((at, o) => ASK.crew.post(o >>> 0, at.w)), crewBuf: (n, k, at, bytes, to) => ASK.crew.buf(n, k, at >>> 0, bytes >>> 0, to >>> 0), crewDrop: (n) => ASK.crew.drop(n), crewIdle: (of) => ASK.crew.idle(of), /* (the workers: kern/crew.h, crewK.js) */
      placeDoes: back((at, n, what, k, x) => ASK.files.does(n >>> 0, what, k, x)), /* (a place's files: kern/placeFiles.h, realworld.js) */
      lateAsk: (id, path) => { if (typeof process === 'undefined') late(id >>> 0, textAt(raw, path)); }, /* (a file asked for once a World stands: kern/placeTrees.h; the Node worlds do without) */
      ask: back(ask), works: back((at, k, V, what, part, w, amount, seed) => doIn(k, V >>> 0, what, part, w >>> 0, amount, seed)), folk: (s, n) => ASK.folk.fkSit(s, n), figure: (what, f, d) => ASK.folk.fkFigure(what, f, d), live: back((at, dials, dt) => ASK.live(dials >>> 0, dt)), yard: back((at, what, p) => ASK.yard?.(what, p >>> 0) ?? 0), living: back((at, what, a, b, c, d) => ASK.living.asked(what, a, b, c, d) ?? 0), step: back((at, what) => ASK.step(what)) });
    if (!raw) throw new Error('no WebAssembly here'); FACADES.of(raw); return { E: share(raw, functions(BARE)) };
  } finally { KMOD.on = on; }
}
// a World's place (the trees and a city's buildings are the session's, and read from it: kern/hits.h). The one it had before, if this is it made again, goes with it: what moves over still reads it (keptK.js)
const leaving = (p) => () => { go(0); raw.worldEnd(p); AT.delete(p); };
// a place with no World in it (yet): the module's functions as of it, till nothing holds them or they're finished with (lentK.js finish).
export function ownPlace() { noWorld(); const p = raw.worldNew() >>> 0; if (!p) throw new Error('too many places'); return heldPlace(p); }
export function heldPlace(p) { const at = { p, k: null, w: null, here: null }, E = functions(at); AT.set(p, new WeakRef(at)); HOLD.set(E, at); return share(raw, E, leaving(p)); }
function make(w) {
  const old = w.kern, B = w.building; if (old && B?.E === old.E) throw new Error('a World\'s grids were changed after it was built: what stands in its place would be lost'); const E = B && !B.stood ? B.E : ownPlace(), at = HOLD.get(E); at.w = w; at.here = hereOf(w); if (B) B.stood = true; /* (the place its build was in, once) */
  const stands = E === B?.E && !!B.is.stands; if (at.here && !stands) E.hereIn(at.here.p); old?.gone(); const k = (at.k = w.kern = new WorldK(w, E, stands)); k.link = at; if (old) { k.ends = old.ends; k.before = [...old.before, new WeakRef(old.E)]; }
  if (w.ground) { w.ground.kern?.free(); w.ground.kern = k; if (w.squares) w.ground.sq = w.squares.E; } if (!stands) w.squares?.into(k.E); return k;
}
const HOLD = new WeakMap(); // (a place's functions -> what the page has of it)
let bare = null; // the module with no World in it: a vehicle in a stand-in's env, or in none (the wind tunnel, one being built)
export const noWorld = () => (bare ||= start()); homeIs(() => noWorld().E);
// what the places lie on (kern/field.cpp, placeData.h): the module's functions as in a place of their own, with a heap and an arena apart, kept for the session (kern/here.h LANDS)
let land = null; export const landE = () => { if (!land) { noWorld(); land = functions({ p: raw.landIn() >>> 0, k: null, w: null, here: null }); } return land; };

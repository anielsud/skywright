// A World's build in the game's module (kern/place.h): the steps in their order, the height grids, the roads into them, the ground's surface, the terrain's skin and shadow, the water's picture and shore, the
// place's chance. All of it lies in the World's own place there (worldK.js ownPlace), which the World stands on afterwards. Here: which step is the page's, and what it reads of the rest.
import { WorldK, ownPlace } from './worldK.js';
import { fieldOf } from './fieldK.js';
import { shareable } from './ground.js';
import { finish } from './lentK.js';
import { lies } from './lies.js';
import { WEATHERS, textAt } from './placeK.js';
import { dice } from './weatherK.js';
import { townsHow } from './villageK.js';
import { skyHow } from './realCity.js';
import { strideOf } from './crowd.js';

const TIERS = ['low', 'medium', 'high', 'ultra'], [WAITS, FAILED] = [-1, -2], ALL = 15, [START, STORED, HELI] = [8, 128, 512], KINDS = Object.keys(WEATHERS); // (kern/place.h Making: DONE's others, FILES, OF_*)
// (kern/place.h plSay, in its order: _: where something lies)
const SAYS = ['N', 'step', 'half', 'R', 'st', 'coreK', '_H', '_Hh', '_cityL', '_cityT', 'dR', 'dSt', '_seg', '_segStart', '_ids', '_cs', '_sf', 'segs', 'nC', 'nIds', 'S', 'B', '_cells', '_points', 'i0', 'j0', 'nI', 'nJ', 'points',
  '_walls', 'walls', '_tubes', 'tubes', '_near', '_alb', '_nor', '_shade', 'SR', 'lit', '_waves', '_depth', '_shoreP', 'shoreP', '_shoreI', 'shoreI', '_paving', 'drawn', '_net', 'junctions', '_wx', '_sky', 'nNear', '_here', '_close', 'stands', 'plazas', '_grown'];

export class BuildingK {
  // o: { time, moon (its age), weather: what it starts with; start: where, about ([x, z]; null: nowhere), by helicopter (heli); stored: its roads are their file's }
  constructor(w, o) {
    this.w = w; const F = fieldOf(w.real), E = (this.E = ownPlace()), at = E.halloc(48) >>> 0; F.place(w); new Float64Array(E.memory.buffer, at, 6).set([o.time, o.moon, KINDS.indexOf(o.weather), dice(), ...(o.start || [0, 0])]); E.vlHow(townsHow() | skyHow(w.real)); E.crStride(strideOf());
    E.plOpen(w.real.p, w.layout?.p || 0, at, TIERS.indexOf(w.qName), (o.start ? START : 0) | (o.heli ? HELI : 0) | (o.stored ? STORED : 0), w.squares ? 1 : 0); E.hfree(at); E.plHas(ALL); // (the place's files are all in before a World is made: realworld.js loadReal)
  }
  // the page's next step, by World's method; null: built
  // (once the World is stood on: stood, worldK.js make; what stands about is given to the module before it goes on: what it makes next asks it)
  next() { const { E, w } = this; if (this.stood) WorldK.of(w); const k = E.plStep(); if (k === WAITS) throw new Error('the World asked for a file that is not in'); if (k === FAILED) throw new Error(textAt(E, E.plWhy())); return k ? textAt(E, E.plName(k)) : null; }
  // the baked layout's chunks as a grid (the new squares' ground among them): a copy; whether there is one everywhere in a box
  grid() { const { E } = this, p = E.plGrid() >>> 0, S = new Float64Array(E.memory.buffer, p, 1)[0], [i0, j0, n, m, b] = new Int32Array(E.memory.buffer, p + 8, 5); return { i0, j0, n, m, S, b: new Uint8Array(E.memory.buffer, b >>> 0, n * m).slice() }; }
  within(x0, z0, x1, z1) { return !!this.E.plWithin(x0, z0, x1, z1); }
  // kind of weather id (kern/looks.h WEATHERS); a flight's start again
  weather(id, detail) { this.E.plWeather(KINDS.indexOf(id), detail); }
  again() { this.E.plAgain(dice()); }
  // the plazas it is mapped with (placeStand.h onMap), as RealData.plazaList gives them: good till another list is asked for
  plazas({ tables: T }, n = this.is.plazas) {
    const b = this.E.memory.buffer, d = new Float64Array(b, T[13], n * 8), r = new Float32Array(b, T[14], n ? (d[n * 8 - 2] + d[n * 8 - 1]) * 2 : 0);
    return Array.from({ length: n }, (_, k) => { const [cls, surf, x0, z0, x1, z1, at, m] = d.subarray(k * 8, k * 8 + 8); return { cls, surf, ring: r.slice(at * 2, (at + m) * 2), bb: [x0, z0, x1, z1] }; });
  }
  // its numbers now
  get is() { const D = new Float64Array(this.E.memory.buffer, this.E.plSay() >>> 0, SAYS.length), o = {}; SAYS.forEach((k, i) => { o[k] = D[i]; }); return o; }
  view(T, p, n) { return new T(this.E.memory.buffer, p, n); }
  // the water (kern/waters.h WaterBed), its three colours, whether there is a shore; the runways
  get sea() { return this.view(Float64Array, this.E.plSea() >>> 0, 5).slice(); }
  get strips() { const p = this.E.plStrips() >>> 0, text = new TextDecoder(); return [p, p + 40].map((q) => { const [x, len, width, h] = this.view(Float64Array, q, 4), b = this.view(Uint8Array, q + 32, 8).slice(); return { x, h, len, width, name: text.decode(b.subarray(0, 3)), back: text.decode(b.subarray(4, 7)) }; }); }
  // what lies on the ground out of the map (kern/placeWaters.h): where each is, for what has it drawn; null: none here. streams, falls: the struct, its corners in all and the rivers'; at: ten numbers a fall that was found
  get laid() {
    const { E } = this, [s, f, at, n, l, r, , c, m] = this.view(Float64Array, E.plLaid() >>> 0, 9), of = (p) => { if (!p) return null; const [nAll, nRiver] = this.view(Int32Array, p + 24, 2); return { p, nAll, nRiver }; };
    return { streams: of(s), falls: f ? { p: f, at: this.view(Float64Array, at, n).slice() } : null, lakes: l ? { p: l } : null, river: r ? { p: r } : null, cables: m ? { p: c, n: m } : null };
  }
  // a copy of its own for the page and the stream workers, who share one; the module goes on reading its own
  shared(T, p, n) { const A = shareable(T, n); A.set(this.view(T, p, n)); lies(A, this.E, p); return A; }
  // the World never stood on it: its memory back, and what it made in the session's
  end() { this.E.plGone(); finish(this.E); this.w = {}; }
}

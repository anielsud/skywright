// A World's build in the game's module (kern/place.h): the steps in their order, the height grids, the roads into them, the ground's surface, the terrain's skin and shadow, the water's picture and shore, the
// place's chance. All of it lies in the World's own place there (worldK.js ownPlace), which the World stands on afterwards. Here: which step is the page's, and what it reads of the rest.
import { ownPlace } from './worldK.js';
import { fieldOf } from './fieldK.js';
import { shareable } from './ground.js';
import { finish } from './lentK.js';
import { lies } from './lies.js';

const TIERS = ['low', 'medium', 'high', 'ultra'], [WAITS, ALL] = [-1, 15]; // (kern/place.h Making: WAITS, FILES)
// (kern/place.h plSay, in its order: _: where something lies)
const SAYS = ['N', 'step', 'half', 'R', 'st', 'coreK', '_H', '_Hh', '_cityL', '_cityT', 'dR', 'dSt', '_seg', '_segStart', '_ids', '_cs', '_sf', 'segs', 'nC', 'nIds', 'S', 'B', '_cells', '_points', 'i0', 'j0', 'nI', 'nJ', 'points',
  '_walls', 'walls', '_tubes', 'tubes', '_near', '_alb', '_nor', '_shade', 'SR', 'lit', '_waves', '_depth', '_shoreP', 'shoreP', '_shoreI', 'shoreI', '_paving', 'drawn'];

export class BuildingK {
  // of: what the place and this start have (kern/place.h OF_*)
  constructor(w, of) {
    const F = fieldOf(w.real), E = (this.E = ownPlace()), C = w.real.cover, at = E.halloc(40) >>> 0; F.place(w); new Float64Array(E.memory.buffer, at, 5).set([w.size, w.waterLevel, C?.x0 || 0, C?.z0 || 0, C?.size || 1]);
    E.plOpen(F.p, at, C ? w.real.coverAt() : 0, C?.n || 0, TIERS.indexOf(w.qName), of, (w.loc.seed * 7) | 0); E.hfree(at); E.plHas(ALL); // (the place's files are all in before a World is made: realworld.js loadReal)
  }
  // the page's next step, by World's method; null: built
  next() { const k = this.E.plStep(); if (k === WAITS) throw new Error('the World asked for a file that is not in'); if (!k) return null; const b = new Uint8Array(this.E.memory.buffer), p = this.E.plName(k) >>> 0; return new TextDecoder().decode(b.slice(p, b.indexOf(0, p))); }
  // its numbers now
  get is() { const D = new Float64Array(this.E.memory.buffer, this.E.plSay() >>> 0, SAYS.length), o = {}; SAYS.forEach((k, i) => { o[k] = D[i]; }); return o; }
  view(T, p, n) { return new T(this.E.memory.buffer, p, n); }
  // a copy of its own for the page and the stream workers, who share one; the module goes on reading its own
  shared(T, p, n) { const A = shareable(T, n); A.set(this.view(T, p, n)); lies(A, this.E, p); return A; }
  // the World never stood on it: its memory back
  end() { finish(this.E); }
}

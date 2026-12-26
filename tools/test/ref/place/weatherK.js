/* src/weatherK.js as it was while the page opened a World's weather (now kern/placeSteps.h), for the World in ./world.js */
// The World's weather, the page's side of kern/weather.h: the hour's light, the haze, the clouds, the wind, the lightning, the rain and snow, the view from high up. Its
// numbers stay where the C++ keeps them: what reads one here (World.sun, .windBase, .night, ...) looks there, and so does what sets one. The clouds are in the same module
// (kern/clouds.h), and what draws all of it (src/skyK.js).
import * as THREE from 'three';
import { noWorld } from '../../../../src/worldK.js';

let NAMES = null; // (name -> [where, how many])
const names = (E) => { const b = new Uint8Array(E.memory.buffer), a = E.wxNames() >>> 0; let e = a, k = 0; while (b[e]) e++; return new Map(new TextDecoder().decode(b.slice(a, e)).trim().split(' ').map((x) => { const [n, w] = x.split(':'), r = [n, [k, +w]]; k += +w; return r; })); };
export const BOLT = 1, RELIT = 2; // (kern/weather.h: what a frame tells)
const seed = () => (Math.random() * 2 ** 32) >>> 0;

export class WeatherK {
  constructor() { const E = (this.E = noWorld().E); NAMES ??= names(E); this.p = E.wxNew(seed()) >>> 0; this.n = [...NAMES.values()].reduce((a, [, w]) => a + w, 0); this.buf = null; this.field = 0; this.users = 1; }
  // the numbers (once it's gone: as they last were)
  get heap() { const b = this.p ? this.E.memory.buffer : this.buf; if (b !== this.buf) { this.buf = b; this.f = new Float64Array(b, this.p, this.n); } return this.f; }
  at(name, n) { const q = NAMES.get(name); if (!q || q[1] !== n) throw new Error(`weather: no ${name} of ${n}`); return q[0]; }
  // one of them as a property of o; flag: true or false
  num(o, key, name = key, flag = false) { const k = this.at(name, 1), W = this; Object.defineProperty(o, key, { enumerable: true, configurable: true, get: flag ? () => !!W.heap[k] : () => W.heap[k], set(v) { W.heap[k] = +v; } }); return o; }
  // three of them as a point or a colour that is always as they are
  three(q, name) { const k = this.at(name, 3), W = this; Object.keys(q).filter((a) => 'xyzrgb'.includes(a)).forEach((a, i) => Object.defineProperty(q, a, { enumerable: true, configurable: true, get: () => W.heap[k + i], set(v) { W.heap[k + i] = v; } })); return q; }
  vec(name) { return this.three(new THREE.Vector3(), name); }
  colour(name) { return this.three(new THREE.Color(), name); }
  // several set at once: { name: a number, true or false, or three }; undefined: left as it is
  set(o) { const f = this.heap; for (const [name, v] of Object.entries(o)) { const [k] = NAMES.get(name) || [this.at(name, 1)]; if (v == null) continue; if (typeof v === 'object') f.set(v, k); else f[k] = +v; } return this; }
  // the world's directions to the Earth's own axes (z: the North Pole, x: latitude and longitude 0): where the place is on the globe
  globe(m) { new Float64Array(this.E.memory.buffer, this.E.wxEcef(this.p) >>> 0, 9).set(m.elements); }
  // the clouds of a kind of weather, and the thermals under them (x, z, radius, top, how strong: as kern/flight.h reads them)
  clouds(room, s, detail) { const E = this.E; this.field ||= E.cloudsNew(room) >>> 0; this.nTh = E.wxClouds(this.p, this.field, s, detail); }
  get thermals() { return this.nTh ? new Float64Array(this.E.memory.buffer, this.E.wxThermals(this.p) >>> 0, this.nTh * 5) : NONE; }
  hour(t, age) { this.E.wxHour(this.p, t, age); }
  light() { if (this.p) this.E.wxLight(this.p); }
  frame(dt, t, at, v) { return this.E.wxFrame(this.p, dt, t, at.x, at.y, at.z, v?.x || 0, v?.y || 0, v?.z || 0); }
  wrap() { this.E.wxWrap(this.p); }
  reset() { this.E.wxReset(this.p, seed()); }
  // kept while the World (one user) or a layer drawing from it needs it
  hold() { this.users++; return this; }
  let() { if (--this.users || !this.p) return; const E = this.E; this.f = this.heap.slice(); this.buf = null; if (this.field) E.cloudsFree(this.field); E.wxFree(this.p); this.p = this.field = this.nTh = 0; }
}
const NONE = new Float64Array(0);

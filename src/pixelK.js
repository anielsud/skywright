// Pictures worked out texel by texel, in compiled code (kern/pixel.cpp): the hangar floor's light
// (hangarFloor.js), the aircraft skin's detail (tools/bake/pictures/skin.js), noise at many points.
import { WASM } from '../vendor/kern/pixel.js';
import { always, putIn, outOf } from './kernMod.js';

const start = () => always('pixel', WASM), inJob = (E, A) => putIn(E, A, E.aalloc);
// (one for the small pictures, let go with the job: a start makes each once)
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

// The light on the hangar's floor, w x h texels over it. hall: { HW, HD, EAVE, RIDGE, door: [x0, x1, height], skylights: four [x0, x1] }.
export class FloorLight {
  constructor(hall, w, h) {
    const E = (this.E = start()); this.hall = hall; this.n = w * h; this.S = E.hall(w, h) >>> 0;
    E.tables(putIn(E, Float32Array.from({ length: 256 }, (_, i) => lin(i / 255))), putIn(E, Uint8Array.from({ length: 4096 }, (_, i) => Math.round(255 * enc(i / 4095)))));
  }
  // an hour's light (hangarFloor.js floorHour) and the lamps' light map (rgba, w x h); the shadows are to be cast again
  hour(o, lamps) {
    const { E, hall: H, S } = this, v = [H.HW, H.HD, H.EAVE, H.RIDGE, ...H.door, ...H.skylights, o.floorSun, ...o.sun, o.up ? 1 : 0, ...o.keyAt, ...o.keyDir, o.outer, o.inner, o.keyK, ...o.amb, o.lamps, ...o.sunC, ...o.keyC, o.g];
    if (v.length !== E.hallIn()) throw new Error(`pixelK: ${v.length} numbers`);
    E.areset(); const p = inJob(E, lamps); new Float64Array(E.memory.buffer, S, v.length).set(v); E.hour(S, p);
  }
  // the vehicle's shadow (k: 0 the sun's, 1 the lamp's): begun, its meshes (positions, index, matrix), then softened over 2 r + 1 texels
  begin(k) { this.E.shadow(this.S, k); }
  cast(k, P, I, m) { const E = this.E; E.areset(); const p = inJob(E, P), i = I ? inJob(E, I instanceof Uint32Array ? I : Uint32Array.from(I)) : 0, q = inJob(E, Float64Array.from(m)); E.cast(this.S, k, p, P.length / 3, i, I ? I.length : 0, q); }
  end(k, r, share) { this.E.areset(); return !!this.E.soften(this.S, k, r, share); }
  // its bytes (rgba, sRGB) under ao's dark; a view, good until the next call
  bytes(ao) { const E = this.E; E.areset(); const a = inJob(E, ao), o = E.aalloc(this.n * 4) >>> 0; E.light(this.S, a, o); return new Uint8ClampedArray(E.memory.buffer, o, this.n * 4); }
}
// the hangar floor's paint, w by h, a band of rows at a time: [its first row, its bytes, a view good until the next]
export function* floorBands(w, h, rows = 256) { const E = start(); for (let y = 0; y < h; y += rows) { const n = Math.min(rows, h - y); E.areset(); const at = E.floorPaint(w, h, y, n) >>> 0; /* (the memory may grow: read after) */ yield [y, new Uint8ClampedArray(E.memory.buffer, at, w * n * 4)]; } }
export function grainK(d, r, seed, a, b) { const E = start(), p = inJob(E, d), q = inJob(E, r); E.grain(p, q, d.length / 4, seed, a, b); d.set(new Uint8ClampedArray(E.memory.buffer, p, d.length)); r.set(new Uint8ClampedArray(E.memory.buffer, q, r.length)); }
// the skin's three paintings (height, roughness, wear: rgba, s x s) as one
export function skinK(s, H, R, W) {
  const E = start(), m = s / 4 + 1, c = Float64Array.from({ length: m * 2 }, (_, i) => (i < m ? Math.cos : Math.sin)(((i % m) * 4 / s) * Math.PI * 2)), a = [H, R, W, c].map((x) => inJob(E, x)), o = E.aalloc(s * s * 4) >>> 0;
  E.skin(s, ...a, o); return new Uint8ClampedArray(E.memory.buffer, o, s * s * 4);
}
// noise.js makeNoise(seed).fbm(x, y, oct) at many points
export function noisesK(seed, oct, X, Y) { const E = start(), x = inJob(E, X), y = inJob(E, Y), o = E.aalloc(X.length * 8) >>> 0; E.noises(seed, oct, x, y, X.length, o); return outOf(E, Float64Array, o, X.length); }

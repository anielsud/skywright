// The HUD's minimap: small pictures of the ground, built round the plane as it flies, so the map keeps unrolling wherever you go. Which tiles, in
// what order, their pixels and the sheet they lie on side by side: kern/minimap.h, in the memory of the place's own compiled ground (fieldK.js),
// so a pixel is made from the same heights and photos as the land. Here: the core's heights put in once, and the sheet's pixels where they
// lie, for the HUD (readoutsK.js: what is new of it goes to the page) and a cockpit's screens (liveGlass.js).
import * as THREE from 'three';
import { fieldOf, share } from './fieldK.js';
import { putIn } from './kernMod.js';
import { LEVEL_PARTS } from './airportGround.js';

const MS = 1, STEPS = 1; // build budget per frame (ms); slices a step instead, under the test stepper (stepClock.js)
const PX = [32, 64]; // (kern/minimap.h: pixels a side, coarse and in full)
export class MapTiles {
  constructor(w, runways, rwyLen) { this.w = w; this.runways = runways; this.rwyLen = rwyLen; this.p = 0; }
  // (made at the first frame: it reads the World's finished heights)
  make() {
    const { w } = this, F = (this.F = fieldOf(w.real)), { E } = F, T = w.size / 4, pal = w.waterPal;
    if (!w.infieldTint) w.baseColor(0, 0, 0, 0, new THREE.Color()); /* (airportGround.js works it out when it's first wanted) */
    // the core's heights at the pixels' middles, with the airport, roads and towns flattened in
    const core = PX.map((res) => { const n = (res * 4) ** 2 * 2, p = E.halloc(n * 8) >>> 0; E.mmPoints(T, res, p); const P = new Float64Array(E.memory.buffer, p, n).slice(); E.hfree(p); return putIn(E, Float32Array.from(w.ground.many(P, true))); });
    const t = F.place(w), d = putIn(E, Float64Array.of(T, w.waterLevel, this.rwyLen, ...w.infieldTint.toArray(), ...this.runways.map((r) => r.x), ...LEVEL_PARTS.flat())), hex = putIn(E, Int32Array.of(...[pal.deep, pal.shallow, pal.sand].map((c) => new THREE.Color(c).getHex())));
    this.p = E.mmNew(F.p, d, this.runways.length, LEVEL_PARTS.length, hex, ...core) >>> 0; for (const q of [hex, d, t]) E.hfree(q); F.views(); this.b = null; /* (made again after it was let go: its numbers looked for anew) */
    const span = this.f[2], side = this.i[6], M = this;
    // (one of these, its numbers changed: c which sheet this is; px its pixels as they are now, n a side)
    this.V = { c: {}, x0: 0, z0: 0, span, ver: 0, n: side, get px() { return M.px.data; } };
  }
  // views of the module's memory, made again when it has grown
  get f() { const b = this.F.E.memory.buffer; if (this.b !== b) { this.b = b; this.d = new Float64Array(b, this.p, 3); this.i = new Int32Array(b, this.p, 13); this.img = null; } return this.d; }
  get px() { const f = this.f, n = this.i[6]; return (this.img ||= new ImageData(new Uint8ClampedArray(f.buffer, this.i[12] >>> 0, n * n * 4), n, n)); }

  // As often as the map is drawn (readoutsK.js), plane position and velocity: decide what's wanted, build some of it, return the
  // sheet ({ x0, z0, span, n, px }: the world square it covers and its pixels).
  update(px, pz, vx, vz) {
    if (!this.p) this.make(); const { E } = this.F; if (E.mmLook(this.p, px, pz, vx, vz)) E.mmRun(this.p, ...share(MS, STEPS)); this.F.views();
    return this.view(px, pz);
  }
  // the part of the sheet that's new since it was last taken (x0, y0, x1, y1; x1 <= x0: none), and where the sheet lies in the module's memory
  get news() { this.f; return this.i.subarray(8, 12); }
  get at() { this.f; return this.i[12] >>> 0; }
  taken() { this.F.E.mmTaken(this.p); }
  // the sheet round a point
  view(x, z) { if (!this.p) this.make(); const V = this.V; V.ver = this.F.E.mmView(this.p, x, z); const f = this.f; V.x0 = f[0]; V.z0 = f[1]; return V; }
  // New data for the area x0..x1, z0..z1 (world m), e.g. streamed geodata: the tiles over it are rebuilt
  invalidate(x0, z0, x1, z1) { if (this.p) this.F.E.mmBetter(this.p, x0, z0, x1, z1); }
  dispose() { if (this.p) this.F.E.mmFree(this.p); this.p = 0; }
}

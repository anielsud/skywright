// What a place has mapped on its ground (its rivers, plazas and runways) as plain arrays, for the World's module and the stream
// workers' (kern/mapped.h): worked out once a World, posted to a worker as they are.
import { putIn } from './kernMod.js';
import { realOf } from './airportKit.js';

const OF = new WeakMap(); // (a World's, as long as what it was worked out from is the same: some of it comes while the World is built)
export function mappedOf(w) {
  const was = OF.get(w), areas = w.net?.areas; if (was && was.real === w.real && was.areas === areas && was.runways === w.runways) return was.m;
  const seg = [], box = [], ring = [], start = [0], sand = [], R = w.runways || [];
  for (const P of w.real?.rivers || []) for (let i = 0; i + 1 < P.length; i++) for (const p of [P[i], P[i + 1]]) seg.push(p.x, p.z, p.h, p.w);
  for (const a of areas || []) { box.push(...a.bb); for (const v of a.ring) ring.push(v); start.push(ring.length / 2); sand.push(a.surf === 2 ? 1 : 0); }
  const m = { d: Float64Array.of(R[0]?.len || 0, R[0]?.width || 0, ...R.slice(0, 2).map((r) => r.x)), n: Int32Array.of(Math.min(2, R.length) | realOf(w.loc) << 8, seg.length / 8, sand.length), seg: Float64Array.from(seg), box: Float64Array.from(box), ring: Float64Array.from(ring), start: Int32Array.from(start), sand: Int32Array.from(sand) };
  OF.set(w, { real: w.real, areas, runways: w.runways, m }); return m;
}
export function mappedIn(E, m) { E.areset(); E.mappedSet(...[m.d, m.n, m.seg, m.box, m.ring, m.start, m.sand].map((a) => putIn(E, a, E.aalloc))); }

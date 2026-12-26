// Helpers over a place's waters and cables as C++ keeps them in its module (kern/placeWaters.h): read out as arrays, and made-up ones put in.
import { noWorld } from '../../../src/worldK.js';
import { putIn } from '../../../src/kernMod.js';
const heap = () => noWorld().E.memory.buffer, of = (T, p, n) => new T(heap(), p, n).slice();
// each: what the World has of it ({ p, ... }), or the arrays themselves (drapes.js: the old World's)
export const wetOf = (o) => (typeof o.p === 'object' ? o.p : spilt(o));
export function lakesOf(o) { if (!o) return null; if (typeof o.p === 'object') return o.p; const [n, ni, pos, dep, ix, pond] = of(Float64Array, o.p, 6); return { pos: of(Float32Array, pos, n * 3), dep: of(Float32Array, dep, n), index: of(Uint32Array, ix, ni), pond: !!pond }; }
export function riverOf(o) { if (!o) return null; if (typeof o.p === 'object') return o.p; const [n, ni, wide, pos, nor, uv, , ix, box] = of(Float64Array, o.p, 10); return { pos: of(Float32Array, pos, n * 3), uv: of(Float32Array, uv, n * 2), nor: of(Float32Array, nor, n * 3), index: Uint32Array.from(of(wide ? Uint32Array : Uint16Array, ix, ni)), box: of(Float32Array, box, 6) }; }
export const cablesOf = (o) => (!o ? null : typeof o.p === 'object' ? o.p : of(Float32Array, o.p, o.n * 3));
// a lake, a river (a three.js geometry) of a test's own
const put = (A) => putIn(noWorld().E, A) >>> 0;
export const lakeAt = ({ pos, dep, idx, pond }) => put(Float64Array.of(dep.length, idx.length, put(pos), put(dep), put(idx), pond ? 1 : 0));
export function riverAt(g) { const A = g.attributes, n = A.position.count, wide = n > 65535, ix = (wide ? Uint32Array : Uint16Array).from(g.index.array); g.computeBoundingBox(); const { min, max } = g.boundingBox, f = (a) => put(Float32Array.from(a.array)); return put(Float64Array.of(n, ix.length, wide ? 1 : 0, f(A.position), f(A.normal), f(A.uv), 0, put(ix), put(Float32Array.of(...min, ...max)), 0)); }
const spilt = (o) => { const b = heap(), [pos, st, more, ix] = new Uint32Array(b, o.p, 4), [nv, nMore, ni, nRiver] = new Int32Array(b, o.p + 16, 4), f = (p, n) => new Float32Array(b, p, n).slice(); return { pos: f(pos, nv * 3), st: f(st, nv * 4), more: f(more, nMore), index: new Uint32Array(b, ix, ni).slice(), nRiver, nAll: ni }; };

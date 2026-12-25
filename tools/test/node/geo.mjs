// The streamed ground (src/geostream.js, kern/geo.h) beside the JavaScript it was (tools/test/ref/geostream.js): its tables read, tiles given to both, and
// the old one lent to a place while a reference samples it.
import { GeoStream as Was } from '../ref/geostream.js';
import { carveFlatSea } from '../../../src/realworld.js';
import { geoKey, geoTile } from '../../../src/geostream.js';
import { putIn } from '../../../src/kernMod.js';

const rows = (S, at, slots, size, read) => { const b = S.E.memory.buffer, I = new Int32Array(b, at, (slots * size) / 4), F = new DataView(b, at, slots * size), L = []; for (let k = 0; k < slots; k++) { const r = read(F, k * size); if (r) L.push(r); } return L.sort((a, b) => a.born - b.born); };
const tables = (S) => { const p = S.E.geoTables(S.p) >>> 0; return Array.from(new Int32Array(S.E.memory.buffer, p, 8), (v) => v >>> 0); }, keys = (S, p, n) => [...new Int32Array(S.E.memory.buffer, p, n)];
// its tiles, in the order they came; what it went without (key -> box), in the order it was noted; and its lists of keys
export const tilesOf = (S) => rows(S, tables(S)[0], 1024, 16, (V, o) => V.getInt32(o, true) >= 0 && { key: V.getInt32(o, true), born: V.getInt32(o + 4, true), used: V.getInt32(o + 8, true), p: V.getUint32(o + 12, true) });
export const missOf = (S) => new Map(rows(S, tables(S)[1], 4096, 40, (V, o) => V.getInt32(o + 32, true) >= 0 && { key: V.getInt32(o + 32, true), born: V.getInt32(o + 36, true), b: [0, 8, 16, 24].map((q) => V.getFloat64(o + q, true)) }).map((m) => [m.key, m.b]));
export const wantOf = (S) => { const t = tables(S); return keys(S, t[2], t[3]); };
export const queueOf = (S) => { const t = tables(S); return keys(S, t[4], t[5]); };
export const flyingOf = (S) => { const t = tables(S); return keys(S, t[6], t[7]); };
export const dataOf = (S, t) => (t.key & 1 ? new Uint8Array(S.E.memory.buffer, t.p, 196608) : new Float32Array(S.E.memory.buffer, t.p, 65536));

// the old stream for a place's data, set up as realworld.js sets up the new one
export function wasFor(D) { const F = D.far, B = 5000; return new Was(D.meta, [F.x0 + B, F.z0 + B, F.x0 + F.size - B, F.z0 + F.size - B], D.edgeMeans(), carveFlatSea, D.meta.water ?? D.loc.water); }
// f with the old stream in the place's hands
export function lent(D, R, f) { const S = D.stream; D.stream = R; try { return f(); } finally { D.stream = S; } }
// a tile's numbers to both (R: may be null)
export function give(S, R, k, data) { S.arrive(k, putIn(S.E, data)); if (R) { const { kind, Z, tx, ty } = geoTile(k); R.arrive({ k, kind, Z, tx, ty }, data.slice()); } }
export function dropAll(S) { const L = tilesOf(S).map((t) => [t.key, dataOf(S, t).slice()]); for (const [k] of L) S.E.geoDrop(S.p, k); return L; }
export { geoKey, geoTile };

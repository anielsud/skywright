// An array as the model files keep it (how: src/modelPack.js, which puts it together again): each way that can hold it exactly is tried, and the one that packs smallest is kept.
import { deflateRawSync } from 'node:zlib';
import { GRID, GRID_LOW, GRID_STEP, KIND, ONE, PLAIN, STEPS, TABLE, UNIT, unpacked } from '../../src/modelPack.js';

const step = (d) => (d << 1) ^ (d >> 31), bitsOf = (a) => new Uint32Array(a.buffer, a.byteOffset, a.length), one = new Float32Array(1), bits = new Uint32Array(one.buffer);
// whole numbers w, b bytes of each: all their first bytes, then all their second...
const planes = (w, b) => { const n = w.length, o = Buffer.alloc(n * b); for (let k = 0; k < b; k++) for (let i = 0; i < n; i++) o[k * n + i] = w[i] >>> (k * 8); return o; };
const plain = (a) => { const n = a.length, b = a.BYTES_PER_ELEMENT, u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o = Buffer.alloc(n * b); for (let k = 0; k < b; k++) for (let i = 0; i < n; i++) o[k * n + i] = u[i * b + k]; return o; };
// a column at a time, each as the step from the one a row above; b: 1 to 4 bytes
const steps = (a, z, b) => { const m = a.length / z, o = new Uint32Array(a.length), s = 32 - b * 8; for (let c = 0; c < z; c++) for (let i = 0; i < m; i++) o[c * m + i] = step(((a[i * z + c] - (i ? a[(i - 1) * z + c] : 0)) << s) >> s); return planes(o, b); };
const tabled = (w) => { const t = [...new Set(w)].sort((a, b) => a - b); if (t.length > 65536) return null; const at = new Map(t.map((v, i) => [v, i])), n = Buffer.alloc(4); n.writeUInt32LE(t.length); return { table: Buffer.concat([n, planes(t.map((v, i) => v - (i ? t[i - 1] : 0)), 4)]), which: Uint32Array.from(w, (v) => at.get(v)) }; };
const column = (w, z, c) => { const o = new Uint32Array(w.length / z); for (let i = 0; i < o.length; i++) o[i] = w[i * z + c]; return o; };
const columns = (w, z) => { const L = []; for (let c = 0; c < z; c++) { const t = tabled(column(w, z, c)); if (!t) return null; L.push(t.table, steps(t.which, 1, 2)); } return Buffer.concat(L); };
function unit(a) {
  if (!a.every((v) => Math.abs(v) < 2)) return null; /* (no directions; and the bits of what is no number are not the same on every machine) */
  const w = bitsOf(a), m = a.length / 3, r = new Uint32Array(m), xy = Uint32Array.from({ length: m * 2 }, (_, i) => (i < m ? w[i * 3] : w[(i - m) * 3 + 1])), t = tabled(xy.map((v) => v & 0x7fffffff)); if (!t) return null;
  for (let i = 0; i < m; i++) { const x = a[i * 3], y = a[i * 3 + 1], v = w[i * 3 + 2]; one[0] = Math.sqrt(Math.max(0, 1 - x * x - y * y)); r[i] = step((v & 0x7fffffff) - bits[0]); }
  return Buffer.concat([t.table, planes(t.which, 2), planes(xy.map((v) => v >>> 31), 1), planes(column(w, 3, 2).map((v) => v >>> 31), 1), planes(r, 4)]);
}
const same = (a, b) => Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;
// every way array a can be kept: [the bytes by way, or undefined]; z: numbers a row (a corner's), 1 if it has none
function ways(a, z) {
  const kind = KIND.findIndex((T) => a instanceof T), b = a.BYTES_PER_ELEMENT, L = [], add = (how, rows, body) => { if (body) L[how] = Buffer.concat([Buffer.of(how, rows), body]); }; if (kind < 0) throw new Error(`arrays of ${a.constructor.name} are not kept`); if (a.length % z || !(z > 0 && z < 256)) throw new Error(`${a.length} numbers, ${z} a row`);
  add(PLAIN, 1, plain(a)); if (!a.length) return L;
  if (kind !== 0 && kind !== 3) add(STEPS, z, steps(a, z, b));
  if (kind === 0) {
    const w = bitsOf(a), t = tabled(w); add(TABLE, z, columns(w, z)); if (t) add(ONE, z, Buffer.concat([t.table, ...Array.from({ length: z }, (_, c) => steps(column(t.which, z, c), 1, 2))])); if (z === 3) add(UNIT, 3, unit(a));
    if (a.every((v) => v * GRID_STEP === Math.round(v * GRID_STEP) && Math.abs(v * GRID_STEP) < -GRID_LOW)) add(GRID, z, steps(Int32Array.from(a, (v) => (Object.is(v, -0) ? GRID_LOW : v * GRID_STEP)), z, 3));
  }
  L.forEach((p, how) => { if (!same(unpacked(p, 0, a.length, kind, p.length), a)) throw new Error(`an array of ${a.length} does not come back as it went (way ${how})`); }); return L;
}
const size = (b) => deflateRawSync(b, { level: 9 }).length, least = (L) => L.reduce((a, b) => (size(b) < size(a) ? b : a));
// arrays of one sort that are unpacked together ([{ a, z }]: a part's points, say): the bytes of each. All in one way packs better than each in its own best (one detail repeats much of
// another's), so each way is tried for all that can have it. (every: all the ways of each, for tests)
export function squeezed(L, every = false) {
  const W = L.map(({ a, z }) => ways(a, z)); if (every) return W.map((w) => w.filter(Boolean)); const own = W.map((w) => least(w.filter(Boolean))), tries = [own, ...[PLAIN, STEPS, GRID, TABLE, ONE, UNIT].map((how) => W.map((w, i) => w[how] || own[i]))], S = tries.map((T) => size(Buffer.concat(T))); return tries[S.indexOf(Math.min(...S))];
}

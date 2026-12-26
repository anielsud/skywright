// A stored model's array, put together again (the files: partModels.js; packed by tools/models/squeeze.mjs, put together by compiled code: kern/unpack.h).
// Every way gives back the very numbers that went in, bit for bit. The bytes: how, z (numbers a row), then the numbers a column at a time, their low
// bytes first, then their next...: so they pack better.
//   0 PLAIN  as they come (z: 1)
//   1 STEPS  whole numbers, each as the step from the one a row above
//   2 GRID   f32 that are whole steps of 1 / 2048, 24 bits each (the lowest there is: a nought with a minus): as STEPS
//   3 TABLE  f32: which values there are, a table a column (how many: u32, then each as the step from the one before, their bits as whole numbers), and which of them each is: as STEPS, 16 bits
//   4 ONE    f32: the same, with one table for all the columns
//   5 UNIT   f32, directions (x, y, z): one table of how big every x and y is, which each x is, then each y; a byte each that is 1 below nought, x, y and z;
//            and z as how many steps of an f32 it is from sqrt(1 - x x - y y)
// (a step: twice its size, less one if it is down: small either way)
import { opener } from './gunzip.js';

export const KIND = [Float32Array, Uint16Array, Uint32Array, Float64Array, Int8Array, Uint8Array];
export const PLAIN = 0, STEPS = 1, GRID = 2, TABLE = 3, ONE = 4, UNIT = 5, GRID_STEP = 2048, GRID_LOW = -(1 << 23);


// n numbers of KIND[kind], new, from the `size` bytes of B at o
export function unpacked(B, o, n, kind, size) {
  const T = KIND[kind], b = n * T.BYTES_PER_ELEMENT, E = opener(size + b), p = E.halloc(size + 16) >>> 0, q = E.halloc(b + 16) >>> 0; new Uint8Array(E.memory.buffer, p, size).set(B.subarray(o, o + size));
  const ok = E.unpack(p, size, n, kind, q), out = ok ? new T(E.memory.buffer, q, n).slice() : null; E.hfree(p); E.hfree(q); if (!ok) throw new Error('a packed array that is not whole'); return out;
}

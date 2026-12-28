// Squares of ground of a test's own that come and go, without a World, for the suites of what they take the place of (landk: the terrain; shedk: the railways)
import { gzipSync } from 'node:zlib';
import { noWorld } from '../../../src/worldK.js';
import { putIn } from '../../../src/kernMod.js';
import { openSquare } from '../../../src/jobsK.js';
import { files } from '../squares.js';

// The squares of ground P ([a, c], 400 m each) as they come and go: a level one of each, seen from afar, and the window of where they are drawn (kern/window.h)
export async function squaresOf(P, x = 0, z = 0) {
  const { E } = noWorld(), box = (q) => [Math.min(...P.map((p) => p[q])), Math.max(...P.map((p) => p[q]))], [a0, a1] = box(0), [c0, c1] = box(1), na = a1 - a0 + 1, nc = c1 - c0 + 1;
  const flat = [[0, [0, 500, 0], [0, 500, 40000], [40000, 500, 40000]], [0, [0, 500, 0], [40000, 500, 40000], [40000, 500, 0]]], z1 = new Uint8Array(gzipSync(files({ near: flat }).f)), is = putIn(E, new Uint8Array(na * nc).fill(1)), win = E.halloc(1008) >>> 0; new Uint8Array(E.memory.buffer, win, 1008).fill(0); E.squareForget(); E.squareIndex(a0, c0, na, nc, is); E.hfree(is); E.squareReach(1, 2, 3, 9000, 9500, 0);
  const on = (a, c) => { const s = E.squareState(a, c); return s > 0 && (s & 12) > 0; }; /* (-1: no square there) */ let t = 0; const S = { win, on, mark(a, c, v) { if (!v) E.squareOut(a, c, 1); else if (!(E.squareState(a, c) & 2)) E.squarePut(putIn(E, openSquare(z1, a, c, 1, 0))); },
    look(X = x, Z = z) { E.squareLook(X + (++t & 1) * 20, 900, Z, t * 33); new Float64Array(E.memory.buffer, win, 2).set([X, Z]); },
    /* (the window's bits as they are to be read: 88 x 88 cells of 100 m from its corner; none till a square was ever drawn) */
    bits() { const o = new Uint32Array(242), [fx, fz, , , ver] = new Int32Array(E.memory.buffer, win + 984, 5); if (ver) for (let j = 0, k = 0; j < 88; j++) for (let i = 0; i < 88; i++, k++) if (on(Math.floor((fx + i) / 4), Math.floor((fz + j) / 4))) o[k >> 5] |= 1 << (k & 31); return o; }, free() { E.squareForget(); E.hfree(win); } }; return S;
}

// Node suite: the lean facade atlas in compiled code (kern/atlas.cpp, src/atlasK.js) is what its JavaScript was (tools/test/ref/leanatlas.js), every byte, at each tier's
// cell size (Low: texel for texel; above it box averages, relief light and rooms), over a made-up packed atlas with windows,
// mullions, tinted and glass cells and cut-outs; the packed atlas's own pass too.
import { leanAtlas, LEAN_CELLS } from '../../src/gfx/layers/leanAtlas.js';
import { leanAtlas as refAtlas } from './ref/leanatlas.js';
import { packK } from '../../src/atlasK.js';
export const nodeSuite = { files: ['src/atlasK.js', 'src/gfx/layers/leanAtlas.js', 'kern/atlas.cpp', 'kern/mem.h', 'kern/common.h', 'vendor/kern/atlas.js', 'src/facades.js', 'src/buildings.js', 'tools/test/ref/leanatlas.js', 'tools/test/atlask.js'] };
export function cases() { return [128, 192, 256].map((c) => ({ id: `cells of ${c}`, c, cost: c / 128 })); }
const diff = (A, B) => { if (A.length !== B.length) return 'length'; let n = 0, f = -1; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { n++; if (f < 0) f = i; } return n ? `${n} of ${A.length} differ, first at ${f}: ${A[f]} / ${B[f]}` : ''; };
export function runCase(c) {
  const w = c.c * 8, col = new Uint8Array(w * w * 4), dat = new Uint8Array(w * w * 4), nrm = new Uint8Array(w * w * 4), cut = new Uint8Array(w * w * 4), codes = new Float32Array(LEAN_CELLS * 8); let r = 7; const R = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < LEAN_CELLS; i++) { codes[(LEAN_CELLS + i) * 4 + 2] = i % 5; codes[(LEAN_CELLS + i) * 4 + 3] = (i % 3) / 2; }
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, cell = Math.floor(y / c.c) * 8 + Math.floor(x / c.c), u = (x % c.c) / c.c, v = (y % c.c) / c.c, in_ = cell % 4 !== 3 && u > 0.25 && u < 0.75 && v > 0.2 && v < 0.8 && Math.abs(u - 0.5) > 0.015, g = R();
    for (let j = 0; j < 3; j++) { col[i + j] = 90 + 60 * g + 20 * j; nrm[i + j] = j === 2 ? 235 : 108 + 40 * R(); } dat[i] = in_ ? 255 : 0; dat[i + 1] = in_ ? 0 : 255 * (cell % 3) / 2; cut[i + 3] = (x + y) % 9 < 4 ? 0 : 255; nrm[i + 3] = 255; }
  const P = new Uint8Array(w * w * 4), Q = new Uint8Array(w * w * 4), ok = packK(col, dat, w, w, P); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = i; for (let j = 0; j < 3; j++) Q[o + j] = col[i + j]; Q[o + 3] = Math.max(0, Math.min(255, Math.round(127.5 + 0.5 * dat[i + 1] - 0.5 * dat[i]))); }
  const run = (f) => f(P, w, codes, LEAN_CELLS, cut, c.c === 128 ? null : nrm), t0 = performance.now(), A = run(leanAtlas), t1 = performance.now(), B = run(refAtlas), t2 = performance.now();
  const bad = [['arr', B.arr, A.arr], ['lcodes', B.lc, A.lc], ...B.mips.map((m, i) => [`mip ${i + 1}`, m.data, A.mips[i].data])].map(([k, a, b]) => [k, diff(a, b)]).filter((x) => x[1]), d = ok ? diff(Q, P) : 'not compiled';
  return [{ name: `${c.id}: the packed atlas, every byte`, ok: !d, why: d }, { name: `${c.id}: the lean atlas and its mips, every byte`, ok: !bad.length, why: bad.map((x) => x.join(': ')).slice(0, 3).join('; ') || `${(t1 - t0).toFixed(0)} ms, JavaScript ${(t2 - t1).toFixed(0)}` }];
}

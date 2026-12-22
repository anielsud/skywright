// Node suite: the lean facade atlas in compiled code (kern/atlas.cpp, src/atlasK.js) is leanAtlas.js's, every byte, at each tier's
// cell size (Low: texel for texel; above it box averages, relief light and rooms), over a made-up packed atlas with windows,
// mullions, tinted and glass cells and cut-outs; the packed atlas's own pass too.
import { KMOD } from '../../src/kernMod.js';
import { leanAtlas, LEAN_CELLS } from '../../src/gfx/layers/leanAtlas.js';
import { packK, reliefK } from '../../src/atlasK.js';
export const nodeSuite = { files: ['src/atlasK.js', 'src/gfx/layers/leanAtlas.js', 'kern/atlas.cpp', 'kern/mem.h', 'kern/common.h', 'vendor/kern/atlas.js', 'src/facades.js', 'src/buildings.js', 'tools/test/atlask.js'] };
export function cases() { return [128, 192, 256].map((c) => ({ id: `cells of ${c}`, c, cost: c / 128 })); }
const diff = (A, B) => { if (A.length !== B.length) return 'length'; let n = 0, f = -1; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { n++; if (f < 0) f = i; } return n ? `${n} of ${A.length} differ, first at ${f}: ${A[f]} / ${B[f]}` : ''; };
export function runCase(c) {
  const w = c.c * 8, col = new Uint8Array(w * w * 4), dat = new Uint8Array(w * w * 4), nrm = new Uint8Array(w * w * 4), cut = new Uint8Array(w * w * 4), codes = new Float32Array(LEAN_CELLS * 8); let r = 7; const R = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < LEAN_CELLS; i++) { codes[(LEAN_CELLS + i) * 4 + 2] = i % 5; codes[(LEAN_CELLS + i) * 4 + 3] = (i % 3) / 2; }
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, cell = Math.floor(y / c.c) * 8 + Math.floor(x / c.c), u = (x % c.c) / c.c, v = (y % c.c) / c.c, in_ = cell % 4 !== 3 && u > 0.25 && u < 0.75 && v > 0.2 && v < 0.8 && Math.abs(u - 0.5) > 0.015, g = R();
    for (let j = 0; j < 3; j++) { col[i + j] = 90 + 60 * g + 20 * j; nrm[i + j] = j === 2 ? 235 : 108 + 40 * R(); } dat[i] = in_ ? 255 : 0; dat[i + 1] = in_ ? 0 : 255 * (cell % 3) / 2; cut[i + 3] = (x + y) % 9 < 4 ? 0 : 255; nrm[i + 3] = 255; }
  const P = new Uint8Array(w * w * 4), Q = new Uint8Array(w * w * 4), ok = packK(col, dat, w, w, P); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = ((w - 1 - y) * w + x) * 4; for (let j = 0; j < 3; j++) Q[o + j] = col[i + j]; Q[o + 3] = Math.max(0, Math.min(255, Math.round(127.5 + 0.5 * dat[i + 1] - 0.5 * dat[i]))); }
  const n1 = new Uint8ClampedArray(nrm), n2 = new Uint8ClampedArray(nrm), k = 2.2, hv = (i) => (cut[i * 4 + 3] > 0 ? cut[i * 4] : 128); for (let i = 0; i < cut.length; i += 4) cut[i] = nrm[i]; const up2 = reliefK(new Uint8ClampedArray(cut), n1, w, w, k);
  n2.set(nrm); for (let y = 1; y < w - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!(cut[i * 4 + 3] || cut[i * 4 - 1] || cut[i * 4 + 7] || cut[(i - w) * 4 + 3] || cut[(i + w) * 4 + 3])) continue; const dx = (hv(i + 1) - hv(i - 1)) * k / 255 * 40, dy = (hv(i - w) - hv(i + w)) * k / 255 * 40, l = Math.hypot(dx, dy, 1); n2[i * 4] = Math.round((-dx / l * 0.5 + 0.5) * 255); n2[i * 4 + 1] = Math.round((-dy / l * 0.5 + 0.5) * 255); n2[i * 4 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255); }
  const run = () => leanAtlas(P, w, codes, LEAN_CELLS, cut, c.c === 128 ? null : nrm), t0 = performance.now(), A = run(), t1 = performance.now(); KMOD.on = false; const B = run(), t2 = performance.now(); KMOD.on = true;
  const bad = [['arr', B.arr, A.arr], ['lcodes', B.lc, A.lc], ...B.mips.map((m, i) => [`mip ${i + 1}`, m.data, A.mips[i].data])].map(([k, a, b]) => [k, diff(a, b)]).filter((x) => x[1]), d = ok ? diff(Q, P) : 'not compiled';
  const rd = up2 ? diff(n2, n1) : 'not compiled';
  return [{ name: `${c.id}: the packed atlas, every byte`, ok: !d, why: d }, { name: `${c.id}: the relief's normals, every byte`, ok: !rd, why: rd }, { name: `${c.id}: the lean atlas and its mips, every byte`, ok: !bad.length, why: bad.map((x) => x.join(': ')).slice(0, 3).join('; ') || `${(t1 - t0).toFixed(0)} ms, JavaScript ${(t2 - t1).toFixed(0)}` }];
}

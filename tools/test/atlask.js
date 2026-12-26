// Node suite: the building walls' pictures as compiled code bakes them (kern/atlas.cpp, src/gfx/walls.js) are what their JavaScript made (tools/test/ref/leanatlas.js), every byte, at each
// tier's cell size (Low: texel for texel; above it box averages, relief light and rooms), over made-up pictures with windows, mullions, tinted cells and holes; the packed one too, and the
// cells' table (kern/cells.h) as the game's own numbers have it.
import { bakeWalls } from '../../src/gfx/walls.js';
import { codeTable } from '../../src/buildings.js';
import { leanAtlas as refAtlas } from './ref/leanatlas.js';
const CELLS = 64;
export const nodeSuite = { files: ['src/gfx/walls.js', 'kern/atlas.cpp', 'kern/cells.h', 'kern/mem.h', 'kern/common.h', 'vendor/kern/atlas.js', 'src/facades.js', 'src/buildings.js', 'tools/test/ref/leanatlas.js', 'tools/test/atlask.js'] };
export function cases() { return [128, 192, 256].map((c) => ({ id: `cells of ${c}`, c, cost: c / 128 })); }
const diff = (A, B) => { if (A.length !== B.length) return 'length'; let n = 0, f = -1; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { n++; if (f < 0) f = i; } return n ? `${n} of ${A.length} differ, first at ${f}: ${A[f]} / ${B[f]}` : ''; };
export function runCase(c) {
  const w = c.c * 8, col = new Uint8Array(w * w * 4), dat = new Uint8Array(w * w * 4), nrm = new Uint8Array(w * w * 4), codes = codeTable(); let r = 7; const R = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, cell = (7 - Math.floor(y / c.c)) * 8 + Math.floor(x / c.c), u = (x % c.c) / c.c, v = (y % c.c) / c.c, in_ = codes[(CELLS + cell) * 4 + 2] >= 0 && u > 0.25 && u < 0.75 && v > 0.2 && v < 0.8 && Math.abs(u - 0.5) > 0.015, g = R();
    for (let j = 0; j < 3; j++) { col[i + j] = 90 + 60 * g + 20 * j; nrm[i + j] = j === 2 ? 235 : 108 + 40 * R(); } dat[i] = in_ ? 255 : 0; dat[i + 1] = in_ ? 0 : 255 * (cell % 3) / 2; col[i + 3] = (x + y) % 9 < 4 ? 0 : 255; nrm[i + 3] = 255; }
  const Q = new Uint8Array(w * w * 4); for (let i = 0; i < Q.length; i += 4) { for (let j = 0; j < 3; j++) Q[i + j] = col[i + j]; Q[i + 3] = Math.max(0, Math.min(255, Math.round(127.5 + 0.5 * dat[i + 1] - 0.5 * dat[i]))); }
  const A = bakeWalls({ px: c.c, map: col, data: dat, nrm }), B = refAtlas(Q, w, codes, CELLS, col, c.c === 128 ? null : nrm), d = diff(Q, A.packed), t = diff(codes, A.table);
  const bad = [['layers', B.arr, A.lean], ['codes', B.lc, A.codes], ...B.mips.map((m, i) => [`mip ${i + 1}`, m.data, A.mips[i].data])].map(([k, a, b]) => [k, diff(a, b)]).filter((x) => x[1]); if (B.mips.length !== A.mips.length) bad.push(['mips', `${A.mips.length}`]);
  return [{ name: `${c.id}: the cells' table`, ok: !t, why: t }, { name: `${c.id}: the packed picture, every byte`, ok: !d, why: d }, { name: `${c.id}: the lean walls' layers and their mips, every byte`, ok: !bad.length, why: bad.map((x) => x.join(': ')).slice(0, 3).join('; ') }];
}

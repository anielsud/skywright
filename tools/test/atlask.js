// Node suite: the building walls' pictures as compiled code bakes them (kern/atlas.cpp, src/gfx/walls.js) at each tier's cell size, over made-up pictures with windows, mullions, tinted cells
// and holes: the packed one is the colours with the glass and frame flags in the fourth byte, the cells' table is the game's own numbers, the layers have their smaller levels down to one texel.
import { bakeWalls } from '../../src/gfx/walls.js';
import { codeTable, COLS, ROWS } from '../../src/buildings.js';
import { NCELL as CELLS } from '../../src/facades.js';
export const nodeSuite = { files: ['src/gfx/walls.js', 'kern/atlas.cpp', 'kern/cells.h', 'kern/mem.h', 'kern/common.h', 'vendor/kern/atlas.js', 'src/facades.js', 'src/buildings.js', 'tools/test/atlask.js'] };
export function cases() { return [128, 256].map((c) => ({ id: `cells of ${c}`, c, cost: c / 128 })); }
const diff = (A, B) => { if (A.length !== B.length) return 'length'; let n = 0, f = -1; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { n++; if (f < 0) f = i; } return n ? `${n} of ${A.length} differ, first at ${f}: ${A[f]} / ${B[f]}` : ''; };
export function runCase(c) {
  const w = c.c * COLS, h = c.c * ROWS, col = new Uint8Array(w * h * 4), dat = new Uint8Array(w * h * 4), nrm = new Uint8Array(w * h * 4), codes = codeTable(); let r = 7; const R = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, cell = (ROWS - 1 - Math.floor(y / c.c)) * COLS + Math.floor(x / c.c), u = (x % c.c) / c.c, v = (y % c.c) / c.c, in_ = codes[(CELLS + cell) * 4 + 2] >= 0 && u > 0.25 && u < 0.75 && v > 0.2 && v < 0.8 && Math.abs(u - 0.5) > 0.015, g = R();
    for (let j = 0; j < 3; j++) { col[i + j] = 90 + 60 * g + 20 * j; nrm[i + j] = j === 2 ? 235 : 108 + 40 * R(); } dat[i] = in_ ? 255 : 0; dat[i + 1] = in_ ? 0 : 255 * (cell % 3) / 2; col[i + 3] = (x + y) % 9 < 4 ? 0 : 255; nrm[i + 3] = 255; }
  const Q = new Uint8Array(w * h * 4); for (let i = 0; i < Q.length; i += 4) { for (let j = 0; j < 3; j++) Q[i + j] = col[i + j]; Q[i + 3] = Math.max(0, Math.min(255, Math.round(127.5 + 0.5 * dat[i + 1] - 0.5 * dat[i]))); }
  const bake = () => { const A = bakeWalls({ px: c.c, map: col, data: dat, nrm }); return { packed: A.packed.slice(), table: A.table.slice(), lean: A.lean.slice(), codes: A.codes.slice(), n: A.n, levels: A.levels, mips: A.mips.map((m) => ({ size: m.size, data: m.data.slice() })) }; }, A = bake(), B = bake(), d = diff(Q, A.packed), t = diff(codes, A.table), sum = (X) => X.reduce((a, v) => a + v, 0);
  const sizes = A.mips.map((m) => m.size).join(), want = Array.from({ length: A.levels - 1 }, (_, k) => A.n >> (k + 1)).join(), bad = [!(sum(A.lean) > 0) && 'empty layers', sizes !== want && `sizes ${sizes}`, A.mips.at(-1)?.size !== 1 && 'no last level', A.mips.some((m) => !(sum(m.data) > 0)) && 'an empty level', diff(A.lean, B.lean)].filter(Boolean);
  /* (far off a wall is drawn in its own mean colour, without its windows: the share of it the building's colour tints is the wall's too, or every building pales as you leave it. Not coated glass (kind 4)) */
  const pale = []; let seen = 0; for (let k = 0; k < CELLS; k++) { const kind = codes[(CELLS + k) * 4 + 2], got = A.codes[k * 4 + 2], tint = (k % 3) / 2; if (kind > 3.5 || !(A.codes[k * 4 + 3] > 0.1)) continue; seen++; if (Math.abs(got - tint) > 0.02) pale.push(`${k}: ${got.toFixed(2)}, not ${tint}`); }
  if (seen < 5) pale.push(`${seen} cells with windows`);
  return [{ name: `${c.id}: the cells' table`, ok: !t, why: t }, { name: `${c.id}: the packed picture, every byte`, ok: !d, why: d }, { name: `${c.id}: the lean walls' layers and their levels, the same twice`, ok: !bad.length, why: bad.join('; ') }, { name: `${c.id}: a wall far off keeps its building's colour`, ok: !pale.length, why: pale.slice(0, 5).join('; ') }];
}

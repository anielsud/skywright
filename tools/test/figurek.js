// Node suite: a crew figure's body and clothes in compiled code (kern/figure.cpp, src/figureK.js) are the JavaScript's
// (src/body.js, src/crew.js), every number: each outfit seated at a stick, a rider at bars, one standing.
import { KMOD } from '../../src/kernMod.js';
import { buildCrew, OUTFITS } from '../../src/crew.js';
import { bodyReady } from '../../src/body.js';
export const nodeSuite = { files: ['src/crew.js', 'src/body.js', 'src/figureK.js', 'src/kernMod.js', 'kern/figure.cpp', 'kern/mem.h', 'kern/common.h', 'vendor/kern/figure.js', 'tools/test/figurek.js'] };
export function cases() { return Object.keys(OUTFITS).map((o, i) => ({ id: o, o, how: i % 3, cost: 2 })); }
const build = (c, zz) => buildCrew(c.o, c.how === 1 ? 'bars' : 'stick', { stand: c.how === 2, seed: 1, colors: { zz } }).children.filter((m) => m.isSkinnedMesh).map((m) => m.geometry); // (zz: figures are kept by their colours; this one means nothing)
export async function runCase(c) {
  await bodyReady; KMOD.on = false; let B; try { B = build(c, 1); } finally { KMOD.on = true; }
  const t0 = performance.now(), A = build(c, 2), t = performance.now() - t0, bad = []; let n = 0;
  if (A.length !== B.length) bad.push(`${A.length} meshes / ${B.length}`); else A.forEach((g, i) => { for (const k of [...Object.keys(B[i].attributes), 'index']) { const x = (k === 'index' ? g.index : g.attributes[k])?.array, y = (k === 'index' ? B[i].index : B[i].attributes[k])?.array; if (!x || !y || x.length !== y.length) { if (x || y) bad.push(`mesh ${i} ${k}: ${x?.length} / ${y?.length}`); continue; } let m = 0, f = -1; for (let j = 0; j < y.length; j++) if (x[j] !== y[j]) { m++; if (f < 0) f = j; } n += y.length; if (m) bad.push(`mesh ${i} ${k}: ${m} of ${y.length}, first at ${f}: ${x[f]} / ${y[f]}`); } });
  return [{ name: `${c.id}: the figure is the JavaScript's, every number`, ok: n > 1e4 && !bad.length, why: bad.slice(0, 3).join('; ') || `${n} numbers; ${t.toFixed(0)} ms` }];
}

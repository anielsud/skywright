// The game's own ground under a cliff region (#565, tools/realworld/cliffs.py calls it): the natural ground at the hi
// grid's points (rules.js groundNode, what the layout's chunks are meshed on), the stunt sites' pads (stuntPark.js
// padsHeight: what they level) and the road network's centre lines (World.net: roads, tracks, rails).
//   node --import ./tools/test/node/setup.mjs tools/realworld/cliffbase.mjs <place> <x0> <z0> <x1> <z1> <out.json>
import { writeFileSync } from 'node:fs';
import { worldAt } from '../test/node/world.mjs';
import { groundGrid, groundNode } from '../../src/layout/rules.js';
import { padsHeight } from '../../src/stuntPark.js';

const [id, X0, Z0, X1, Z1, out] = process.argv.slice(2), x0 = +X0, z0 = +Z0, x1 = +X1, z1 = +Z1;
globalThis.SKY_LAYOUT_LAZY = false; // (the natural ground only: no layout chunk meshed)
const { world: w } = await worldAt(id), grid = groundGrid(w);
const i0 = Math.floor((x0 - grid.x0) / grid.sp), j0 = Math.floor((z0 - grid.z0) / grid.sp), ni = Math.ceil((x1 - x0) / grid.sp) + 2, nj = Math.ceil((z1 - z0) / grid.sp) + 2;
const G = new Array(ni * nj), pad = new Array(ni * nj), pads = w.stuntPlan?.pads || [];
for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { const x = grid.x0 + (i0 + i) * grid.sp, z = grid.z0 + (j0 + j) * grid.sp; G[j * ni + i] = +groundNode(w, grid, i0 + i, j0 + j).toFixed(3); pad[j * ni + i] = padsHeight(pads, x, z, 1e4) !== 1e4 ? 1 : 0; }
const near = (P) => P.some((p) => p.x > x0 - 300 && p.x < x1 + 300 && p.z > z0 - 300 && p.z < z1 + 300);
const runs = [...(w.net?.roads || []), ...(Array.isArray(w.net?.rail) ? w.net.rail : [])].filter((r) => r.pts?.length > 1 && near(r.pts)).map((r) => ({ kind: r.kind || null, hw: (r.width ?? 6) / 2, pts: r.pts.flatMap((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]) }));
writeFileSync(out, JSON.stringify({ grid: { x0: grid.x0, z0: grid.z0, sp: grid.sp }, i0, j0, ni, nj, G, pad, runs }));
console.log(`cliffbase ${id}: ${ni}x${nj} points, ${runs.length} runs, ${pad.reduce((a, b) => a + b, 0)} pad points -> ${out}`);
process.exit(0);

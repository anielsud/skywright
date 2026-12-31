// Node suite: a city's street trees (kern/flora.h, tools/realworld/streettrees.py: assets/real/nyc/trees.bin.gz).
// The bake decodes, every tree lies in the 275 m cell it's filed under, a cell's trees come out as Flora's fixed trees
// (x, z, scale, variant), and a cell made with only its fixed trees (woodsK.js cell.only: past the trees' own reach at
// Low, flora.js STREET_R) has exactly those and no other trees.
// A changed bake: python3 tools/realworld/streettrees.py
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { decodeStreetTrees, cellTrees } from './node/streettrees.mjs';
import { CELL, STRIDE } from '../../src/woodsK.js';
import { WoodsK } from './woodskit.js';
import { mappedOf } from '../../src/mapped.js';
import { GroundK } from '../../src/groundK.js';
import { Ground } from '../../src/ground.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['kern/placeTrees.h', 'tools/test/woodskit.js', 'kern/flora.h', 'tools/test/node/streettrees.mjs', 'src/woodsK.js', 'src/flora.js', 'src/jobsK.js', 'kern/jobs.cpp', 'kern/jobGround.h', 'kern/jobKinds.h', 'tools/realworld/streettrees.py', 'tools/bake/yardtrees.py', 'tools/test/streettrees.js'], headless: true };
export function cases() { return [{ id: 'street trees nyc', cost: 1 }]; }

export async function runCase() {
  const S = decodeStreetTrees(new Uint8Array(gunzipSync(readFileSync(REPO + 'assets/real/nyc/trees.bin.gz')))), out = [];
  let outside = 0;
  for (let k = 0; k < S.C; k++) for (let q = S.start[k]; q < S.start[k + 1]; q++) if (S.X[q] > CELL * 100 || S.Z[q] > CELL * 100) outside++;
  out.push({ name: 'nyc: the census decodes (living trees, every borough)', ok: S.N > 600000 && S.C > 5000 && S.start[S.C] === S.N, why: `${S.N} trees in ${S.C} cells` });
  out.push({ name: 'nyc: every tree inside its cell', ok: !outside, why: `${outside} outside` });
  // the yards' and the outer towns' (tools/bake/yardtrees.py): the same form, none on top of a street tree
  const Y = decodeStreetTrees(new Uint8Array(gunzipSync(readFileSync(REPO + 'assets/real/nyc/yards.bin.gz')))), at_ = new Set(), near = (x, z) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (at_.has(`${Math.floor(x) + i},${Math.floor(z) + j}`)) return true; return false; }; let off = 0, twice = 0, west = 0;
  for (let k = 0; k < S.C; k++) for (let q = S.start[k]; q < S.start[k + 1]; q++) at_.add(`${Math.floor(S.ci[k] * CELL + S.X[q] / 100)},${Math.floor(S.cj[k] * CELL + S.Z[q] / 100)}`);
  for (let k = 0; k < Y.C; k++) for (let q = Y.start[k]; q < Y.start[k + 1]; q++) { if (Y.X[q] > CELL * 100 || Y.Z[q] > CELL * 100) off++; if (near(Y.ci[k] * CELL + Y.X[q] / 100, Y.cj[k] * CELL + Y.Z[q] / 100)) twice++; if (Y.ci[k] * CELL < -9000) west++; }
  out.push({ name: 'nyc: the yards\' trees decode, each inside its cell, New Jersey\'s among them', ok: Y.N > 300000 && !off && west > 20000 && Y.start[Y.C] === Y.N, why: `${Y.N} trees, ${off} outside, ${west} in New Jersey` });
  out.push({ name: 'nyc: hardly a yard tree on top of a street tree', ok: twice < Y.N * 0.01, why: `${twice} of ${Y.N}` });
  // the cell with the most trees, as Flora's fixed trees
  let best = 0; for (let k = 1; k < S.C; k++) if (S.start[k + 1] - S.start[k] > S.start[best + 1] - S.start[best]) best = k;
  const key = S.ci[best] + ',' + S.cj[best], vars = [{ idx: 7 }, { idx: 8 }, { idx: 9 }], a = cellTrees(S, key, vars), n = S.start[best + 1] - S.start[best];
  let bad = 0; for (let q = 0; q < a.length; q += 4) { const x = a[q] - S.ci[best] * CELL, z = a[q + 1] - S.cj[best] * CELL; if (!(x >= 0 && x <= CELL && z >= 0 && z <= CELL && a[q + 2] >= 0.4 && a[q + 2] <= 1.25 && a[q + 3] >= 7 && a[q + 3] <= 9)) bad++; }
  out.push({ name: 'nyc: a cell\'s trees as fixed trees (x, z, scale, variant)', ok: a.length === n * 4 && !bad && cellTrees(S, 'none', vars) === null, why: `${key}: ${n} trees, ${bad} bad` });
  // a fixed-only cell: its street trees, nothing else (which of them stand on a road's surface: tools/test/woodsk.js)
  const N = 4, half = 400 * CELL, G = new Ground({ half, N, step: half * 2 / N, H: new Float32Array((N + 1) ** 2).fill(5) }), at = { ci: S.ci[best], cj: S.cj[best] }, half1 = Math.ceil(n / 3), ends = Math.floor((half1 + 3) / 4); // (woods.h ends)
  const K = new WoodsK({ biome: 0, base: 40, cand: 450, seed: 1, wl: -100, snow: 1e9, off: 0, mul: 1, up: 0, keep: [], none: [], parks: 0, mapped: mappedOf({}), towns: [], kinds: [[0, 0, 0, 1]], roads: { C: 40, i0: 0, j0: 0, nI: 0, nJ: 0, start: new Int32Array(1), d: new Float32Array(0) } }), g = GroundK.of(G);
  const r = K.cell(g, { ...at, d: 2000, only: true }, false, a, half1, null), r2 = K.cell(g, { ...at, d: 200, only: true }, true, a, half1, null);
  out.push({ name: 'nyc: a fixed-only cell has its street trees, nothing else: a few far away, all of them near', ok: r.n === ends && r2.n === n && r2.nRest === n - half1 && r2.data[STRIDE] === Math.fround(a[4]) && Math.abs(r2.data[1] - 4.8) < 1e-6, why: `${r.n} and ${r2.n} of ${n}` });
  // each level has the ones seen that far, their shares going up along it (grove.h thin)
  const lv = [1, 2, 3].map((l) => K.cell(g, { ...at, d: 2500, only: true }, l, a, half1, null)), sh = (q) => Array.from({ length: q.n - q.nRest }, (_, k) => q.data[k * STRIDE + 6]);
  out.push({ name: 'nyc: farther off fewer of them, the nearer ones first to go', ok: lv.every((q, l) => q.nBase === ends && sh(q).every((v, k, S) => (k ? v >= S[k - 1] : v === 0) && v <= 40 * 2 ** (l + 1) / 450 + 1e-5)) && ends < lv[0].n - lv[0].nRest && lv[0].n < lv[1].n && sh(r2).at(-1) === 1, why: lv.map((q) => `${q.n} (${q.nBase}, ${q.nRest})`).join(', ') });
  return out;
}

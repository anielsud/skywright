// The far skyline (#474): the tall groups drawn far (realCity.js: past their cells' range, a draw range by height level
// over each group's own vertex buffer, one draw each: ~15-21 draws over Manhattan at Low, most of them a few hundred
// triangles 5-13 km away) drawn as one mesh per SKY_B x SKY_B groups (8 km) instead. A draw is the cost on a tablet.
//  - each group's far level (its group mesh's index once its far copies are made: CityScenery.farFinish) kept as a compact
//    copy of its own (skyCompact: only the vertices that index uses, tallest buildings first, as the group mesh draws);
//  - a block's copies merged into one vertex buffer in the city worker (skyMerge: cityWork.js 'sky'), positions in
//    metres about the block's middle (8 km: past int16's reach at PQ), the indices over it, each group's at its offset;
//  - what the block draws, the page's: each group's first n indices (its height level, as its own mesh would draw)
//    copied end to end into a new index (memcpy runs, no loop per index), when a group's level changes.
// Its dmg bytes (destruction.js) gathered from the groups' own (kept: a byte a vertex) when the city's damage changes.

import { toHalfFloat } from './math3.js';
import { unHalf } from './cityBuild.js';

// (groups a block a side)
export const SKY = { on: true, B: 4 };

// a group's far level as a compact copy: at, its geometry's attributes (arrays still whole), J its index (nL used), lv
// the index counts where its height levels start (the group mesh's). Out: the vertices J uses in the order first used
// (map: each one's vertex in the group), J over them, lv.
// (a generator: a pause every SLICE indices or vertices, the page's work a few ms a frame: CityScenery.skyStep)
export function* skyCompact(at, J, nL, lv, SLICE = 16384) {
  const nv = at.position.count, re = new Int32Array(nv).fill(-1), map = new Uint32Array(Math.min(nv, nL));
  const idx = new Uint32Array(nL); let n = 0;
  for (let k = 0; k < nL; k++) { const v = J[k]; let r = re[v]; if (r < 0) { r = re[v] = n; map[n++] = v; } idx[k] = r; if (k % SLICE === SLICE - 1) yield; }
  const out = { n, map: map.slice(0, n), idx, lv: lv.slice() };
  for (const [k, a] of [['pos', at.position], ['nor', at.normal], ['uv', at.uv], ['col', at.color], ['atl', at.atl]]) {
    const s = a.itemSize, src = a.array, o = (out[k] = new src.constructor(n * s));
    for (let i = 0; i < n; i++) { const w = map[i] * s; for (let c = 0; c < s; c++) o[i * s + c] = src[w + c]; if (i % SLICE === SLICE - 1) yield; }
  }
  /* (New mode's wall cut, cityBuild.js MeshW.cutWall: a piece's corner carries its edge in xs and the edge's bottom v and
     height as its own; the copy has no xs, so it gets the values the edge interpolates there, rounded as the writer rounds
     them: this far off a piece's few 1/255 of tone do not show) */
  const X = at.xs?.array?.length ? at.xs.array : null;
  if (X) for (let i = 0; i < n; i++) {
    const w = map[i] * 4; if (X[w] === X[w + 1]) continue;
    const t = (out.pos[i * 3 + 1] - X[w]) / (X[w + 1] - X[w]), vB = unHalf(out.uv[i * 2 + 1]), vT = unHalf(X[w + 2] & 65535);
    out.uv[i * 2 + 1] = toHalfFloat(vB + t * (vT - vB)); out.atl[i * 4 + 2] = Math.round(out.atl[i * 4 + 2] + t * (X[w + 3] - out.atl[i * 4 + 2]));
  }
  return out;
}

// (the city worker's) a block's groups' copies (parts: { pos, nor, uv, col, atl, dmg, idx, ox, oz }, ox oz: its middle
// from the block's, metres; pq: int16 position units a metre) in one buffer: positions Float32 in metres about the
// block's middle; idx each part's indices over it; at: where each part's indices start; box: its bounds
export function skyMerge(parts, pq) {
  let nv = 0, ni = 0; for (const p of parts) { nv += p.pos.length / 3; ni += p.idx.length; }
  const P0 = parts[0], pos = new Float32Array(nv * 3), nor = new P0.nor.constructor(nv * 3), uv = new P0.uv.constructor(nv * 2), col = new P0.col.constructor(nv * 3), atl = new P0.atl.constructor(nv * 4), dmg = new Uint8Array(nv);
  const idx = new Uint32Array(ni), at = new Int32Array(parts.length + 1);
  let v0 = 0, i0 = 0; const box = new Float32Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]); // (its bounds: x0 y0 z0 x1 y1 z1)
  parts.forEach((p, k) => {
    const n = p.pos.length / 3, q = 1 / pq;
    for (let i = 0; i < n; i++) { const o = i * 3, w = (v0 + i) * 3; pos[w] = p.pos[o] * q + p.ox; pos[w + 1] = p.pos[o + 1] * q; pos[w + 2] = p.pos[o + 2] * q + p.oz; for (let c = 0; c < 3; c++) { if (pos[w + c] < box[c]) box[c] = pos[w + c]; if (pos[w + c] > box[c + 3]) box[c + 3] = pos[w + c]; } }
    nor.set(p.nor, v0 * 3); uv.set(p.uv, v0 * 2); col.set(p.col, v0 * 3); atl.set(p.atl, v0 * 4); if (p.dmg) dmg.set(p.dmg, v0);
    at[k] = i0; for (let i = 0; i < p.idx.length; i++) idx[i0 + i] = p.idx[i] + v0;
    v0 += n; i0 += p.idx.length;
  });
  at[parts.length] = i0;
  return { nv, pos, nor, uv, col, atl, dmg, idx, at, box };
}

// A tall group's meshes worked out from its buildings (New mode, #642): plain arrays and numbers in and out, no page, no
// three.js, so the city worker hands a group back finished (cityWork.js 'tall') and the page only makes its records
// (realCity.js tallMake). Before, the page did all of this for every group that came back: with the unpacking and the
// tangents about a third of a streaming frame's time at 4x throttle over New York. The page runs the same code for the
// groups it builds itself (at load, and what a worker can't take).
import { PQ, FAR_NP, LEVELS } from './cityBuild.js';
import { C } from './facades.js';
import { cityMatrix, posBox, boxOf, boxToWorld } from './cityDraw.js';
import { binBounds } from './occlusion.js';
import { quats } from './gfx/quats.js';

// the cells whose colour carries alpha (cut out by alphaTest: buildings.js paintAtlas's FRAME, RAIL_WOOD, RAIL_IRON)
const CUT_CELLS = new Set([C.FRAME, C.RAIL_WOOD, C.RAIL_IRON]);
export function cutCells(atl, n) { for (let i = 0; i < n * 4; i += 4) if (CUT_CELLS.has(atl[i])) return true; return false; }
// The writer's whole index list: the late indices (roof furniture) after the others (M.main: where they start, so a draw
// range up to it leaves them out), then the relief levels (cityBuild.js MeshW.rel), nearest-drawn last: M.re, where each
// ends, so a draw range up to re[k] draws levels 1..k
export function indexList(M) {
  M.setLate(false);
  M.main = M.ni;
  if (M.lni) { M.growI(M.lni); M.idx.set(M.lidx.subarray(0, M.lni), M.ni); M.ni += M.lni; M.lni = 0; }
  M.lidx = null;
  if (M.rx) M.rel(0);
  M.re = [M.ni];
  for (let k = 0; k < 3; k++) { const n = M.rn?.[k] || 0; if (n) { M.growI(n); M.idx.set(M.rx[k].subarray(0, n), M.ni); M.ni += n; } M.re.push(M.ni); }
  M.rx = null;
  return M.idx.subarray(0, M.ni);
}
/* (New mode, #642 city memory) a tall group's cells in a serpentine order of the TALL_CELL grid (cityBuild.js cellCentre's key:
   column * 65536 + row): neighbouring cells mostly next to each other in the group's list, so the far cells (past FAR.d, on
   the side away from the camera) are a few runs of it (farRuns) */
function cellOrder(cells) {
  const key = (k) => { const i = Math.floor(k / 65536), j = k % 65536; return i * 65536 + (i & 1 ? 65535 - j : j); };
  return [...cells].sort((a, b) => key(a[0]) - key(b[0]));
}
/* (#642 lod-far) a cell's far list from its writer's far stream (M.fidx, M.fr: each building's range by its main and late
   starts), its buildings in the cell's order (cc: tallRecords's runs, piecesOrder's order); map: each writer vertex's in the
   mesh (a chunk's), or none. Returns { J, po } (po as partsOf takes it: per building [start, count, end, 0]) or null */
function farList(M, cc, T, map) {
  if (!M.fr) return null;
  const nb = cc.length / 5, po = new Uint32Array(nb * 4); let n = 0;
  for (let q = 0; q < cc.length; q += 5) { const r = M.fr.get(cc[q] + ',' + cc[q + 2]); if (r) n += r[1] - r[0]; }
  const J = new T(n), F = M.fidx; let o = 0;
  for (let q = 0, b = 0; q < cc.length; q += 5, b++) {
    const r = M.fr.get(cc[q] + ',' + cc[q + 2]); po[b * 4] = o;
    if (r) for (let i = r[0]; i < r[1]; i++) J[o++] = map ? map[F[i]] : F[i];
    po[b * 4 + 1] = o - po[b * 4]; po[b * 4 + 2] = o;
  }
  return { J, po };
}
/* the vertex room for a group's own far copies (New mode: its cells have none, farCellCore): farSlots's estimate of its job
   (the buildings its far level draws) and a tenth more */
function groupRoom(pk, cs = null) {
  let n = 0, nr = 0; for (let r = 0; r < pk.n && pk.prm[r * FAR_NP] >= LEVELS[LEVELS.length - 2]; r++) { if (cs && !cs.has(pk.prm[r * FAR_NP + 1])) continue; const o = r * FAR_NP, r0 = pk.prm[o + 22], h1 = pk.prm[o + 23]; for (let h = 0; h < h1; h++) n += pk.rings[(r0 + h) * 3]; nr++; }
  return Math.ceil(Math.max(0, 1.057 * n - 2.748 * nr) * 1.1) + 64;
}
// New mode (#642): a tall group's buildings stacked on one another, ranked for the depth test. Records that share most
// of a footprint (a tower's building:parts, an outline and its part) can each be built down to the street (base(): a
// part with a gap under it is grounded), so their walls and roofs lie in the same planes, one over another. Classic
// draws them with three's LEQUAL test and its depth values tie there: the later building in the index list (the
// group's order) wins. Filament's reversed Z keeps finer depth at that range, so the same walls don't tie and the
// rounding picks the winner, pixel by pixel (#642 P2b's Midtown tower). Each building gets a rank, 1 + the highest rank
// of the earlier ones whose box overlaps at least half of its own or theirs (0: none; at most 15), on its vertices;
// building_low.mat moves a vertex towards the camera by that many steps of 4e-6 of its distance, so the later one
// wins as in Classic. (cells: tallRecords's runs; I: the group's index list, main its late indices' start; P: positions)
const RANK_G = 32 * PQ; // (the grid of earlier buildings' boxes, 32 m)
function stackRanks(cells, I, main, P, n, M = null) {
  const B = [];
  for (const c of cells.values()) for (let q = 0; q < c.length; q += 5) {
    let v0 = Infinity, v1 = -1;
    for (const [s, e] of [[c[q], c[q + 1]], [main + c[q + 2], main + c[q + 3]]]) for (let i = s; i < e; i++) { const v = I[i]; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const fr = M?.fr?.get(c[q] + ',' + c[q + 2]); if (fr) for (let i = fr[0]; i < fr[1]; i++) { const v = M.fidx[i]; if (v < v0) v0 = v; if (v > v1) v1 = v; } /* (#642 lod-far: its far quads too) */
    if (v1 < 0) continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let v = v0; v <= v1; v++) { const x = P[v * 3], z = P[v * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    B.push({ a: c[q], v0, v1, x0, z0, x1, z1, A: (x1 - x0) * (z1 - z0), r: 0 });
  }
  B.sort((p, q) => p.a - q.a); // (the group's order: tallRecords's, tallest first)
  const R = new Uint8Array(n), grid = new Map(), cellsOf = (b, f) => { for (let i = Math.floor(b.x0 / RANK_G); i <= Math.floor(b.x1 / RANK_G); i++) for (let j = Math.floor(b.z0 / RANK_G); j <= Math.floor(b.z1 / RANK_G); j++) f(i * 4096 + j); };
  let any = false;
  for (const b of B) {
    let r = 0; const seen = new Set();
    cellsOf(b, (k) => { for (const o of grid.get(k) || []) { if (seen.has(o)) continue; seen.add(o);
      const w = Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0), d = Math.min(b.z1, o.z1) - Math.max(b.z0, o.z0);
      if (w > 0 && d > 0 && w * d >= 0.5 * Math.min(b.A, o.A) && o.r + 1 > r) r = o.r + 1; } });
    b.r = Math.min(r, 15); if (b.r) { R.fill(b.r, b.v0, b.v1 + 1); any = true; }
    cellsOf(b, (k) => { let L = grid.get(k); if (!L) grid.set(k, (L = [])); L.push(b); });
  }
  return any ? R : null;
}
// New mode (#642 near split): a near cell's buildings as parts the core can draw on their own, nearest first, while the
// camera is near the cell (src/gfx/layers/buildings.js NEAR_SPLIT, gfx/core/drawbox.inl DRAW_PARTS): per building its main and
// late runs in the cell's list J (po: [main start, count, late start, count] each) and its world box (both runs')
export const NEAR_PIECES = { k: 6 }; /* (the cell cut k x k by its buildings' footprint centres: its buildings in that order, a piece's together, tallest first in each; tools/gfx/nearsplit.py) */
function piecesOrder(c, I, main, P) {
  const K = NEAR_PIECES.k, nb = c.length / 5; if (K <= 1 || nb < 2) return { c, piece: new Uint16Array(nb) };
  const cx = new Float64Array(nb), cz = new Float64Array(nb); let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let b = 0; b < nb; b++) {
    let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity; const q = b * 5;
    for (const [s, e] of [[c[q], c[q + 1]], [main + c[q + 2], main + c[q + 3]]]) for (let i = s; i < e; i++) { const v = I[i] * 3, x = P[v], z = P[v + 2]; if (x < a0) a0 = x; if (x > a1) a1 = x; if (z < b0) b0 = z; if (z > b1) b1 = z; }
    if (a1 < a0) { a0 = a1 = b0 = b1 = 0; }
    cx[b] = (a0 + a1) / 2; cz[b] = (b0 + b1) / 2; x0 = Math.min(x0, cx[b]); x1 = Math.max(x1, cx[b]); z0 = Math.min(z0, cz[b]); z1 = Math.max(z1, cz[b]);
  }
  const pc = (v, a, e) => Math.min(K - 1, Math.max(0, Math.floor(((v - a) / Math.max(1e-6, e - a)) * K)));
  const ord = [...Array(nb).keys()], pk = ord.map((b) => pc(cx[b], x0, x1) * K + pc(cz[b], z0, z1));
  ord.sort((a, b) => pk[a] - pk[b] || a - b);
  const out = new c.constructor(c.length), piece = new Uint16Array(nb); ord.forEach((b, i) => { piece[i] = pk[b]; for (let k = 0; k < 5; k++) out[i * 5 + k] = c[b * 5 + k]; });
  return { c: out, piece };
}
function partsOf(P, J, po, mx, piece) {
  const nb = po.length / 4, box = new Float32Array(nb * 6);
  for (let b = 0; b < nb; b++) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const [s, n] of [[po[b * 4], po[b * 4 + 1]], [po[b * 4 + 2], po[b * 4 + 3]]]) for (let q = s; q < s + n; q++) { const v = J[q] * 3, x = P[v], y = P[v + 1], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const w = x1 < x0 ? [0, 0, 0, 0, 0, 0] : boxToWorld([x0, y0, z0, x1, y1, z1], mx); box.set(w, b * 6);
  }
  return { n: nb, off: po, box, piece };
}

const LAST = LEVELS.length - 2, occL = (P, I, n, k) => { const m = { userData: {} }; binBounds(m, P, I, n, k); return Float64Array.from(m.userData.occL); };
// where each building's level starts in a list of runs [.., top] (n: LEVELS.length - 1 starts)
const fillLv = (lv, o) => { while (lv.length < LEVELS.length - 1) lv.push(o); return lv; };
// a cell's near list: its buildings' main runs, tallest first in each piece (piecesOrder), then their late ones. map: each
// writer vertex's in the mesh (a chunk's), or none. po: each building's main and late runs in the list (partsOf)
function cellList(c0, I, main, P, T, map) {
  let n = 0; for (let q = 0; q < c0.length; q += 5) n += c0[q + 1] - c0[q] + c0[q + 3] - c0[q + 2];
  if (!n) return null;
  const { c, piece } = piecesOrder(c0, I, main, P), J = new T(n), lv = [], nb = c.length / 5, po = new Uint32Array(nb * 4); let o = 0, li = 0;
  const put = (s, e) => { if (map) for (let i = s; i < e; i++) J[o++] = map[I[i]]; else { J.set(I.subarray(s, e), o); o += e - s; } };
  for (let q = 0, b = 0; q < c.length; q += 5, b += 4) {
    while (li < LEVELS.length - 1 && c[q + 4] < LEVELS[li]) { lv.push(o); li++; }
    po[b] = o; po[b + 1] = c[q + 1] - c[q]; put(c[q], c[q + 1]);
  }
  fillLv(lv, o); const m = o;
  for (let q = 0, b = 0; q < c.length; q += 5, b += 4) { po[b + 2] = o; po[b + 3] = c[q + 3] - c[q + 2]; put(main + c[q + 2], main + c[q + 3]); }
  return { J, lv, main: m, n, po, piece, cc: c };
}

// The group: M its writer, lv, cells, ckOf as tallRecords made them, pk its far pack (farDone). -> { all, main, I (its
// whole index list: the far copies are made from it), chunked, parts (chunked: each run of vertices [first in the
// writer's, count, first in the mesh's, mesh]), meshes }, each mesh one core mesh: { n, nN (its buildings' vertices, the far
// copies' room after them), room, a (its arrays), nq (its tangents, encoded: buildings.js CITY), cut, rank, X (its
// index list), lvN, fS, tot (the group's levels, then the cells' lists, then their far lists end there), lv, fLv, box,
// gbox, occL, map, cis (a chunk's cells' numbers), cells }.
// M is taken apart. tr: the buffers to transfer.
export function assembleTall(M, lv, cells, ckOf, pk, tr = null) {
  const nearN = M.n, whole = groupRoom(pk), I0 = indexList(M), chunked = nearN + whole > 65535, IT = (chunked ? nearN : nearN + whole) > 65535 ? Uint32Array : Uint16Array;
  const I = IT === Uint32Array ? I0.slice() : IT.from(I0), main = M.main, P = M.pos, lvN = lv[LAST], mx = cityMatrix(M.cx, M.cz, 1 / PQ), cut = cutCells(M.atl, nearN);
  const out = { all: M.ni, main, I, chunked, parts: null, meshes: [] }, rank = stackRanks(cells, I, main, P, nearN, M), order = cellOrder(cells);
  // a mesh from its arrays (its buildings' vertices in a, first nN), its group's own list (G, its levels lvG) and its cells
  const mesh = (n, nN, room, a, rk, T, G, lvG, fLv, cs, map, cis) => {
    for (let i = nN; i < n; i++) a.position.copyWithin(i * 3, 0, 3); /* (the room: copies of its first vertex till its far copies are written, the bounds as they were; nothing draws them) */
    const p = a.position, g0 = G.length, cl = []; let tot = g0;
    for (const { ck, c0 } of cs) { const c = cellList(c0, I, main, P, T, map); if (!c) continue; c.ck = ck; c.base = tot; tot += c.n; cl.push(c); }
    const fS = tot; for (const c of cl) { c.F = farList(M, c.cc, T, map); if (c.F) { c.fb = tot; tot += c.F.J.length; } } /* (#642 lod-far: the cells' far lists after their near ones) */
    const X = new T(tot); X.set(G, 0); for (const c of cl) { X.set(c.J, c.base); if (c.F) X.set(c.F.J, c.fb); }
    const w = (b) => boxToWorld(b, mx), nq = quats(a.normal, 0, n, new Int8Array(n * 4));
    out.meshes.push({ n, nN, room, a, nq, cut, rank: rk, X, lvN: g0, fS, tot, lv: lvG, fLv, box: posBox(p, n), gbox: w(boxOf(p, X, 0, g0)), occL: occL(p, X, g0, 8), map, cis,
      cells: cl.map((c) => ({ ck: c.ck, ci: ckOf.get(c.ck), base: c.base, n: c.n, main: c.main, lv: c.lv, box: w(boxOf(p, c.J, 0, c.n)), occL: occL(p, c.J, c.n, 4), parts: partsOf(p, c.J, c.po, mx, c.piece),
        ...(c.F ? { fb: c.fb, fn: c.F.J.length, fparts: partsOf(p, c.F.J, c.F.po, mx, c.piece) } : {}) })) });
  };
  if (!chunked) {
    const n = nearN + whole, sl = (A, T, w) => { const b = new T(n * w); b.set(A.subarray(0, nearN * w)); return b; };
    const a = { position: sl(M.pos, Int16Array, 3), normal: sl(M.nor, Int8Array, 3), uv: sl(M.uv, Uint16Array, 2), color: sl(M.col, Uint8Array, 3), atl: sl(M.atl, Uint8Array, 4), dmg: new Uint8Array(n) };
    if (M.sh) { a.sh = new Uint8Array(n).fill(255); a.sh.set(M.sh.subarray(0, nearN)); }
    let rk = null; if (rank) { rk = new Uint8Array(n); rk.set(rank); }
    const fLv = !!(M.flv && M.fidx && M.flv[LAST] <= lvN), G = new IT(lvN); G.set(I.subarray(0, lvN)); if (fLv) G.set(M.fidx.subarray(0, M.flv[LAST])); /* (#642 lod-far: a far group's own levels from the far stream, in the near list's room (the far copies are still written over it, farFinish): its walls as their quads, facade_lean_fu) */
    mesh(n, nearN, whole, a, rk, IT, G, fLv ? M.flv.slice() : lv, fLv, order.map(([ck, c0]) => ({ ck, c0 })), null, null);
  } else {
    /* each building's vertex run (its index runs' lowest to highest vertex) and the cells in order with their vertex counts */
    const info = order.map(([ck, c0]) => {
      const bv = []; let nv = 0;
      for (let q = 0; q < c0.length; q += 5) { let v0 = Infinity, v1 = -1; for (const [s0, e0] of [[c0[q], c0[q + 1]], [main + c0[q + 2], main + c0[q + 3]]]) for (let i = s0; i < e0; i++) { const v = I[i]; if (v < v0) v0 = v; if (v > v1) v1 = v; }
        const fr = M.fr?.get(c0[q] + ',' + c0[q + 2]); if (fr) for (let i = fr[0]; i < fr[1]; i++) { const v = M.fidx[i]; if (v < v0) v0 = v; if (v > v1) v1 = v; } /* (#642 lod-far: its far quads in its run) */
        bv.push(v1 >= 0 ? v0 : 0, v1 + 1); if (v1 >= 0) nv += v1 + 1 - v0; }
      return { ck, c0, bv, nv, ci: ckOf.get(ck) };
    });
    const roomOf = (ci) => groupRoom(pk, ci), chunks = []; let cur = null;
    for (const c of info) { const r = roomOf(new Set([c.ci])); if (!cur || cur.nv + c.nv + cur.room + r > 65535) chunks.push((cur = { cells: [], nv: 0, room: 0 })); cur.cells.push(c); cur.nv += c.nv; cur.room = roomOf(new Set(cur.cells.map((x) => x.ci))); }
    const map = new Int32Array(nearN).fill(-1); out.parts = [];
    for (const ch of chunks) {
      const runs = []; for (const c of ch.cells) for (let b = 0; b < c.bv.length; b += 2) if (c.bv[b + 1] > c.bv[b]) runs.push([c.bv[b], c.bv[b + 1]]);
      runs.sort((x, y) => x[0] - y[0]);
      const nN = runs.reduce((t, r) => t + r[1] - r[0], 0), n = nN + ch.room, a = { position: new Int16Array(n * 3), normal: new Int8Array(n * 3), uv: new Uint16Array(n * 2), color: new Uint8Array(n * 3), atl: new Uint8Array(n * 4), dmg: new Uint8Array(n) };
      if (M.sh) a.sh = new Uint8Array(n).fill(255);
      const rk = rank ? new Uint8Array(n) : null; let o = 0;
      for (const [v0, v1] of runs) {
        for (const [A, B, w] of [[a.position, M.pos, 3], [a.normal, M.nor, 3], [a.uv, M.uv, 2], [a.color, M.col, 3], [a.atl, M.atl, 4]]) A.set(B.subarray(v0 * w, v1 * w), o * w);
        if (a.sh) a.sh.set(M.sh.subarray(v0, v1), o); if (rk) rk.set(rank.subarray(v0, v1), o);
        for (let v = v0; v < v1; v++) map[v] = o + v - v0;
        out.parts.push([v0, v1 - v0, o, out.meshes.length]); o += v1 - v0;
      }
      const T = n > 65535 ? Uint32Array : Uint16Array;
      /* its levels list: its buildings that a far group draws, in the group's order; its levels' starts */
      const gq = []; for (const c of ch.cells) for (let q = 0; q < c.c0.length; q += 5) if (c.c0[q] < lvN) gq.push([c.c0[q], c.c0[q + 1], c.c0[q + 4], c.c0[q + 2]]);
      gq.sort((x, y) => x[0] - y[0]);
      const clv = []; let li = 0, gn = 0; for (const [s0, e0, top] of gq) { while (li < LEVELS.length - 1 && top < LEVELS[li]) { clv.push(gn); li++; } gn += e0 - s0; }
      fillLv(clv, gn);
      const G = new T(clv[LAST]); let lvF = null, w = 0;
      if (M.fr) { /* (#642 lod-far: the chunk's own levels from the far stream, in the near list's room) */
        lvF = []; let l2 = 0; for (const [s0, , top, la] of gq) { while (l2 < LEVELS.length - 1 && top < LEVELS[l2]) { lvF.push(w); l2++; } const r = M.fr.get(s0 + ',' + la); if (r) for (let i = r[0]; i < r[1]; i++) G[w++] = map[M.fidx[i]]; }
        fillLv(lvF, w);
      } else for (const [s0, e0] of gq) for (let i = s0; i < e0; i++) G[w++] = map[I[i]];
      mesh(n, nN, ch.room, a, rk, T, G, lvF || clv, !!lvF, ch.cells, map, ch.cells.map((x) => x.ci));
    }
    out.map = map; for (const m of out.meshes) m.map = null; /* (one for all the chunks) */
  }
  out.farQuads = M.farQuads || 0; out.farVerts = M.farVerts || 0; out.cutN = M.cutN || null;
  if (tr) { const S = new Set([I.buffer, ...(out.map ? [out.map.buffer] : [])]); for (const m of out.meshes) { for (const A of Object.values(m.a)) S.add(A.buffer); S.add(m.nq.buffer); S.add(m.X.buffer); if (m.rank) S.add(m.rank.buffer); } tr.push(...S); }
  return out;
}

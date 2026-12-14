/* Stage 6's structures in a whole-chunk measured surface (NYC road rebuild prototype, area B: tools/proto/structures/,
   tools/proto/stage8/tile_tin.py, pack.mjs). After surfaceWhole.js applyWhole has made the chunk's mesh from the file's
   ground sheet, the file's deck sheet and wall faces are worked in:
     d   the deck sheet: x, z (uint16 cm from the chunk's corner), y (int16 cm), idx (3 a triangle), kind (a triangle: 0
         roadbed, 1 sidewalk, 2 median), edges (3 each: a, b, 1 an edge face and a parapet | 0 a tie to the ground or a
         chunk line), faces (6 each, as g.faces: its kerbs, the walk over the roadbed). Its top is ribbons (the roadbed marked
         as the ground sheet's is, unless the file carries its own markings, p; the walk and kerbs as the ground's pavement);
         its physics m.deckS (Layout.deckAt, World.groundAt: before today's decks, which roads.js hides over it by the index
         mask sh); its underside concrete (the rails' deck material); its edge faces and parapets walls (below).
     g.faces of kind WALL (13): retaining and cut walls; applyWhole drew them as ground: those are made lip (not drawn) here.
   The walls and parapets go to m.walls (walls.js segments): runtime.js wallsFor draws them as the layout's retaining walls
   and the cars and walkers meet them (World.wallBoxes).
   Today's deck ribbons in the chunk (the network's decks: the last block of today's ribbons) are dropped where a deck
   sheet is given; today's tube ribbons stay. Not in MESH_CODE (today's meshing is untouched). */
import { KIND } from './format.js';
import { MARK, MARK_K, latticeOf } from './mesh.js';
import { makeRules, latticeGround } from './rules.js';
import { markCarriageway } from './surfaceWhole.js';

const WALL = 13, WALKK = new Set([1, 2]), DEPTH = 1.6, PARAPET = 1.0, PARAPET_T = 0.3, WALL_T = 0.5, WALL_CAP = -0.05, WALL_SINK = 0.3; /* (WALL_CAP: its top just under the higher ground: no seam in a street or a deck beside it) */
/* (a wall as runtime.js wallsFor draws and the cars feel it (walls.js SEG_N: ax az bx bz nx nz aTop aBot bTop bBot o0 o1 kind):
   a box along a-b between o0 and o1 along n, from its foot to its top) */
const seg = (W, a, b, nx, nz, aTop, aBot, bTop, bBot, o0, o1) => { W.push(a[0], a[2], b[0], b[2], nx, nz, aTop, aBot, bTop, bBot, o0, o1, 1); };

/* m: the mesh applyWhole made; S: the unpacked file; ctx { L, grid, G }; sx: applyWhole's result (null, or { deck, paint })
   -> the rails' extra arrays { deck, paint } (surface.js mergeRails) */
export function applyDeck(m, S, ctx, sx) {
  const d = S.d, F = S.g.faces, X0 = S.ix * 500, Z0 = S.iz * 500, t0 = performance.now();
  let nWall = 0; for (let f = 4; f < F.length; f += 6) if (F[f] === WALL) nWall++;
  if (!d && !nWall) return sx;
  const C = []; /* (concrete triangles: x y z a corner) */
  /* the walls: the ground sheet's faces of kind WALL, as the layout's retaining walls (m.walls: drawn and felt as a building's
     wall, runtime.js wallsFor), WALL_T thick out over the lower ground, its top WALL_CAP from the higher, WALL_SINK into the lower; applyWhole's
     copies (the gf triangles after the sheet's, two a face of a kind not a walk's, in face order) not drawn */
  const W = [];
  if (nWall) {
    const g = S.g, nv = g.x.length, Y = new Float64Array(nv); for (let v = 0; v < nv; v++) Y[v] = g.y[v] / 100; if (S.rim) for (let k = 0; k < S.rim.i.length; k++) Y[S.rim.i[k]] = S.rim.y[k];
    const P = (v) => [X0 + g.x[v] / 100, Y[v], Z0 + g.z[v] / 100], nt = g.kind.length; let q = nt;
    for (let f = 0; f < F.length; f += 6) { const k = F[f + 4]; if (WALKK.has(k)) continue; if (k === WALL) { m.tk[q] = KIND.lip; m.tk[q + 1] = KIND.lip;
        const a = P(F[f]), b = P(F[f + 1]), b2 = P(F[f + 2]), a2 = P(F[f + 3]), o = P(F[f + 5]), ux = b[0] - a[0], uz = b[2] - a[2], l = Math.hypot(ux, uz); if (l < 1e-3) { q += 2; continue; }
        let nx = uz / l, nz = -ux / l; if (nx * (o[0] - a[0]) + nz * (o[2] - a[2]) < 0) { nx = -nx; nz = -nz; } /* (n: towards the lower side) */
        seg(W, a, b, nx, nz, Math.max(a[1], a2[1]) + WALL_CAP, Math.min(a[1], a2[1]) - WALL_SINK, Math.max(b[1], b2[1]) + WALL_CAP, Math.min(b[1], b2[1]) - WALL_SINK, 0, WALL_T); } /* (its body on the lower side: under a deck's tie the deck hides its top, and no coping strip lies along the street above) */
      q += 2; }
  }
  let st = { wallFaces: nWall };
  if (d) {
    const nv = d.x.length, nt = d.kind.length, P = new Float32Array(nv * 3), I = Uint32Array.from(d.idx), N = new Float32Array(nv * 3);
    let dbx0 = Infinity, dbx1 = -Infinity, dbz0 = Infinity, dbz1 = -Infinity;
    for (let v = 0; v < nv; v++) { P[v * 3] = X0 + d.x[v] / 100; P[v * 3 + 1] = d.y[v] / 100; P[v * 3 + 2] = Z0 + d.z[v] / 100; dbx0 = Math.min(dbx0, P[v * 3]); dbx1 = Math.max(dbx1, P[v * 3]); dbz0 = Math.min(dbz0, P[v * 3 + 2]); dbz1 = Math.max(dbz1, P[v * 3 + 2]); }
    for (let t = 0; t < nt; t++) { const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2], ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (ny < 0) { I[t * 3 + 1] = c; I[t * 3 + 2] = b; nx = -nx; ny = -ny; nz = -nz; }
      for (const v of [a, b, c]) { N[v * 3] += nx; N[v * 3 + 1] += ny; N[v * 3 + 2] += nz; } }
    for (let v = 0; v < nv; v++) { const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); if (l > 0) { N[v * 3] /= l; N[v * 3 + 1] /= l; N[v * 3 + 2] /= l; } else N[v * 3 + 1] = 1; }
    const tk = new Uint8Array(nt); for (let t = 0; t < nt; t++) tk[t] = WALKK.has(d.kind[t]) ? KIND.pave : KIND.tarmac;
    { const y = new Float32Array(nv); for (let v = 0; v < nv; v++) y[v] = P[v * 3 + 1]; m.deckS = { pos: P, phys: y, idx: I, tk }; }
    /* the top as ribbons: the roadbed marked as the ground sheet's (applyWhole's carriageway markings), unless the file has its
       own (p); the walk as pavement (uv: the world's x, z) */
    const { L, grid, G } = ctx, R = makeRules(L.net, latticeGround(grid, latticeOf(L, grid), G), !!L.city, grid.wl ?? -Infinity, [L.x0 - 30, L.z0 - 30, L.x0 + L.size + 30, L.z0 + L.size + 30]);
    const Xd = new Float64Array(nv), Yd = new Float64Array(nv), Zd = new Float64Array(nv); for (let v = 0; v < nv; v++) { Xd[v] = P[v * 3]; Yd[v] = P[v * 3 + 1]; Zd[v] = P[v * 3 + 2]; }
    let nTar = 0; for (let t = 0; t < nt; t++) if (tk[t] === KIND.tarmac) nTar++;
    const rib = { pos: [], nrm: [], road: [], lane: [], kind: [], id: [], mark: new Float32Array(nTar * 3 * MARK), mid: new Uint32Array(nTar * 3 * MARK_K).fill(0xffffffff) };
    markCarriageway(L, R, Xd, Yd, Zd, N, I, tk, rib);
    if (S.p) rib.mark.fill(0);
    /* the walk as pavement and its kerbs (d.faces: tools/proto/structures/export6.py, as the ground sheet's g.faces), the
       kerbs' granite along them (uv along: as the nearest kerb line, the deck's or the ground's near its ends) */
    const DF = d.faces || new Uint16Array(0), ksg = [];
    for (let f = 0; f < DF.length; f += 6) { const a = DF[f], b = DF[f + 1]; ksg.push(P[a * 3], P[a * 3 + 2], P[b * 3], P[b * 3 + 2]); }
    { const g = S.g; for (let f = 0; f < F.length; f += 6) { if (!WALKK.has(F[f + 4])) continue; const a = F[f], b = F[f + 1], ax = X0 + g.x[a] / 100, az = Z0 + g.z[a] / 100, bx = X0 + g.x[b] / 100, bz = Z0 + g.z[b] / 100;
        if (Math.min(ax, bx) > dbx1 + 25 || Math.max(ax, bx) < dbx0 - 25 || Math.min(az, bz) > dbz1 + 25 || Math.max(az, bz) < dbz0 - 25) continue; ksg.push(ax, az, bx, bz); } }
    const uvOf = (x, z) => { let bd = 25, tx = 0, tz = 0; for (let k = 0; k < ksg.length; k += 4) { const ax = ksg[k], az = ksg[k + 1], dx = ksg[k + 2] - ax, dz = ksg[k + 3] - az, l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), dd = Math.hypot(x - ax - dx * t, z - az - dz * t); if (dd < bd) { bd = dd; const l = Math.sqrt(l2); tx = dx / l; tz = dz / l; } }
      return bd < 25 ? [bd, x * tx + z * tz] : [10 + (x % 1000), z]; };
    const walk = []; for (let t = 0; t < nt; t++) if (tk[t] === KIND.pave) for (let c = 0; c < 3; c++) { const v = I[t * 3 + c]; walk.push(v); }
    /* today's ribbons: drop the network's road decks' (the last block, as applyWhole counts it: two triangles a segment with its
       middle in the chunk, deck and tube runs not rail, in run order); keep its tubes' */
    const r0 = m.rib, n0 = r0.kind.length, inChunk = (x, z) => x >= L.x0 && x < L.x0 + L.size && z >= L.z0 && z < L.z0 + L.size, blk = [];
    for (const r of L.net.runs) if ((r.off === 'deck' || r.off === 'tube') && r.kind !== 'rail') for (let s = 0; s + 1 < r.h.length; s++) { const l = Math.hypot(r.pts[s * 2 + 2] - r.pts[s * 2], r.pts[s * 2 + 3] - r.pts[s * 2 + 1]); if (l >= 1e-3 && inChunk((r.pts[s * 2] + r.pts[s * 2 + 2]) / 2, (r.pts[s * 2 + 1] + r.pts[s * 2 + 3]) / 2)) blk.push(r.off === 'deck', r.off === 'deck'); }
    const nBlk = blk.length * 3, b0 = Math.max(0, n0 - nBlk), keep = []; for (let v = 0; v < n0; v++) { if (v >= b0 && blk[Math.floor((v - b0) / 3)]) continue; keep.push(v); }
    const kq = []; /* (a kerb face's two triangles: x y z, normal x z, along; six corners a face) */
    for (let f = 0; f < DF.length; f += 6) { const a = DF[f], b = DF[f + 1], b2 = DF[f + 2], a2 = DF[f + 3], oo = DF[f + 5], ux = P[b * 3] - P[a * 3], uz = P[b * 3 + 2] - P[a * 3 + 2], l = Math.hypot(ux, uz) || 1; let nx = uz / l, nz = -ux / l;
      if (nx * (P[oo * 3] - P[a * 3]) + nz * (P[oo * 3 + 2] - P[a * 3 + 2]) < 0) { nx = -nx; nz = -nz; } /* (out towards the roadbed) */
      const Q = (nx * uz - nz * ux) > 0 ? [a, b, b2, a2] : [b, a, a2, b2]; /* (wound to face n) */ for (const T3 of [[0, 1, 2], [0, 2, 3]]) for (const i of T3) { const v = Q[i]; kq.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], nx, nz, uvOf(P[v * 3], P[v * 3 + 2])[1]); } }
    const nK = keep.length, nT = rib.kind.length, nW = walk.length, nQ = kq.length / 6, n = nK + nT + nW + nQ;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), road = new Float32Array(n * 4), lane = new Float32Array(n), kind = new Uint8Array(n), id = new Uint32Array(n), mark = new Float32Array(n * MARK), mid = new Uint32Array(n * MARK_K).fill(0xffffffff);
    let o = 0;
    for (const v of keep) { pos.set(r0.pos.subarray(v * 3, v * 3 + 3), o * 3); nrm.set(r0.nrm.subarray(v * 3, v * 3 + 3), o * 3); road.set(r0.road.subarray(v * 4, v * 4 + 4), o * 4); lane[o] = r0.lane[v]; kind[o] = r0.kind[v]; id[o] = r0.id[v]; mark.set(r0.mark.subarray(v * MARK, v * MARK + MARK), o * MARK); mid.set(r0.mid.subarray(v * MARK_K, v * MARK_K + MARK_K), o * MARK_K); o++; }
    for (let v = 0; v < nT; v++, o++) { for (let e = 0; e < 3; e++) { pos[o * 3 + e] = rib.pos[v * 3 + e]; nrm[o * 3 + e] = rib.nrm[v * 3 + e]; } for (let e = 0; e < 4; e++) road[o * 4 + e] = rib.road[v * 4 + e]; lane[o] = rib.lane[v]; kind[o] = KIND.tarmac; id[o] = rib.id[v]; mark.set(rib.mark.subarray(v * MARK, v * MARK + MARK), o * MARK); mid.set(rib.mid.subarray(v * MARK_K, v * MARK_K + MARK_K), o * MARK_K); }
    for (const v of walk) { pos[o * 3] = P[v * 3]; pos[o * 3 + 1] = P[v * 3 + 1]; pos[o * 3 + 2] = P[v * 3 + 2]; nrm[o * 3] = N[v * 3]; nrm[o * 3 + 1] = N[v * 3 + 1]; nrm[o * 3 + 2] = N[v * 3 + 2]; 
      road[o * 4] = P[v * 3 + 2]; road[o * 4 + 1] = P[v * 3]; road[o * 4 + 2] = 0; road[o * 4 + 3] = 99; kind[o] = KIND.pave; id[o] = 0xffffffff; o++; } /* (the walk's slabs on the world's x, z: laid along the nearest kerb, a deck's few large triangles each spanned two kerbs' coordinates and the slabs warped) */
    for (let k = 0; k < kq.length; k += 6, o++) { pos[o * 3] = kq[k]; pos[o * 3 + 1] = kq[k + 1]; pos[o * 3 + 2] = kq[k + 2]; nrm[o * 3] = kq[k + 3]; nrm[o * 3 + 2] = kq[k + 4]; road[o * 4] = kq[k + 5]; road[o * 4 + 1] = 0; road[o * 4 + 2] = 0; road[o * 4 + 3] = 99; kind[o] = KIND.kerb; id[o] = 0xffffffff; }
    m.rib = { pos, nrm, road, lane, kind, id, mark, mid };
    /* the underside: concrete, DEPTH under the lowest of a corner's copies (a kerb's two heights: no slit along it from below);
       the edge faces and the parapets: walls (m.walls), PARAPET_T thick inside the edge, from DEPTH under the deck to PARAPET over it */
    const low = new Map(); for (let v = 0; v < nv; v++) { const k = d.x[v] * 65536 + d.z[v], y = P[v * 3 + 1]; if (!(low.get(k) <= y)) low.set(k, y); }
    const dv = (v, dy = 0) => [P[v * 3], P[v * 3 + 1] + dy, P[v * 3 + 2]], du = (v) => [P[v * 3], low.get(d.x[v] * 65536 + d.z[v]) - DEPTH, P[v * 3 + 2]];
    for (let t = 0; t < nt; t++) C.push(...du(I[t * 3]), ...du(I[t * 3 + 2]), ...du(I[t * 3 + 1]));
    const E = d.edges, tri = new Map(); for (let t = 0; t < nt; t++) for (let r = 0; r < 3; r++) { const a = I[t * 3 + r], b = I[t * 3 + (r + 1) % 3]; tri.set(Math.min(a, b) * 4294967296 + Math.max(a, b), I[t * 3 + (r + 2) % 3]); }
    let nPar = 0;
    for (let e = 0; e < E.length; e += 3) { if (!E[e + 2]) continue; nPar++; const a = E[e], b = E[e + 1], A = dv(a), B = dv(b), o3 = tri.get(Math.min(a, b) * 4294967296 + Math.max(a, b));
      const dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz) || 1; let ox = dz / l, oz = -dx / l; if (o3 != null && (P[o3 * 3] - A[0]) * ox + (P[o3 * 3 + 2] - A[2]) * oz > 0) { ox = -ox; oz = -oz; }
      seg(W, A, B, ox, oz, A[1] + PARAPET, A[1] - DEPTH, B[1] + PARAPET, B[1] - DEPTH, -PARAPET_T, 0); }
    st = { ...st, deckTris: nt, deckMarked: nT / 3, deckWalk: nW / 3, deckKerbFaces: DF.length / 6, todayDeckRibDropped: (n0 - nK) / 3, parapetEdges: nPar };
  }
  if (W.length) m.walls = m.walls?.length ? Float32Array.from([...m.walls, ...W]) : Float32Array.from(W); st.wallSegs = W.length / 13;
  const cP = new Float32Array(C), cN = new Float32Array(cP.length);
  for (let t = 0; t < cP.length; t += 9) { const ux = cP[t + 3] - cP[t], uy = cP[t + 4] - cP[t + 1], uz = cP[t + 5] - cP[t + 2], vx = cP[t + 6] - cP[t], vy = cP[t + 7] - cP[t + 1], vz = cP[t + 8] - cP[t + 2]; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1; for (let v = 0; v < 9; v += 3) { cN[t + v] = nx / l; cN[t + v + 1] = ny / l; cN[t + v + 2] = nz / l; } }
  const cI = new Uint32Array(cP.length / 3); for (let i = 0; i < cI.length; i++) cI[i] = i;
  if (m.surfStats) m.surfStats.s6 = { ...st, concreteTris: cI.length / 3, ms: +(performance.now() - t0).toFixed(1) };
  const empty = { pos: new Float32Array(0), nrm: new Float32Array(0), idx: new Uint32Array(0) };
  const deck = sx?.deck?.idx?.length ? (() => { const n0 = sx.deck.pos.length / 3, I2 = new Uint32Array(sx.deck.idx.length + cI.length); I2.set(sx.deck.idx); for (let i = 0; i < cI.length; i++) I2[sx.deck.idx.length + i] = cI[i] + n0; const P2 = new Float32Array(sx.deck.pos.length + cP.length); P2.set(sx.deck.pos); P2.set(cP, sx.deck.pos.length); const N2 = new Float32Array(P2.length); N2.set(sx.deck.nrm); N2.set(cN, sx.deck.nrm.length); return { pos: P2, nrm: N2, idx: I2 }; })() : { pos: cP, nrm: cN, idx: cI };
  return { deck, paint: sx?.paint || { ...empty, col: new Float32Array(0) } };
}

/* The ground sheet's compact form (tools/proto/stage8/pack.mjs writes it, g.enc 1): its vertices in Morton order of (x, z),
   triangles from their lowest corner, in order, faces in order of their first corner; then x, z, y (as uint16 bits) and the
   index stream as differences from the one before, modulo 2^16; a face's corners b, b2, a2 and o from its a. About a third
   smaller gzipped. Only for sheets under 65,536 vertices (else kept as it is). */
const morton = (x, z) => { let r = 0; for (let i = 0; i < 16; i++) r += (((x >> i) & 1) + ((z >> i) & 1) * 2) * 4 ** i; return r; };
export function encodeWhole(S) {
  const g = S.g, nv = g.x.length; if (nv >= 65536) return S;
  const code = new Float64Array(nv); for (let v = 0; v < nv; v++) code[v] = morton(g.x[v], g.z[v]);
  const o = Array.from({ length: nv }, (_, v) => v).sort((a, b) => code[a] - code[b] || a - b), inv = new Uint32Array(nv); o.forEach((v, k) => { inv[v] = k; });
  const nt = g.kind.length, T = []; for (let t = 0; t < nt; t++) { const a = inv[g.idx[t * 3]], b = inv[g.idx[t * 3 + 1]], c = inv[g.idx[t * 3 + 2]], r = a <= b && a <= c ? [a, b, c] : b <= a && b <= c ? [b, c, a] : [c, a, b]; T.push([...r, g.kind[t]]); }
  T.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  const nf = g.faces.length / 6, Fa = []; for (let f = 0; f < nf; f++) { const q = g.faces.subarray(f * 6, f * 6 + 6); Fa.push([inv[q[0]], inv[q[1]], inv[q[2]], inv[q[3]], q[4], inv[q[5]]]); }
  Fa.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const d16 = (A) => { const out = new Uint16Array(A.length); let p = 0; for (let i = 0; i < A.length; i++) { out[i] = (A[i] - p + 65536) & 0xffff; p = A[i]; } return out; };
  const X = new Uint16Array(nv), Z = new Uint16Array(nv), Y = new Uint16Array(nv); for (let k = 0; k < nv; k++) { X[k] = g.x[o[k]]; Z[k] = g.z[o[k]]; Y[k] = g.y[o[k]] & 0xffff; }
  const I = new Uint32Array(nt * 3), K = new Uint8Array(nt); T.forEach((t, k) => { I[k * 3] = t[0]; I[k * 3 + 1] = t[1]; I[k * 3 + 2] = t[2]; K[k] = t[3]; });
  const Fe = new Uint16Array(nf * 6), F0 = d16(Fa.map((f) => f[0])); Fa.forEach((f, k) => { Fe[k * 6] = F0[k]; for (const c of [1, 2, 3, 5]) Fe[k * 6 + c] = (f[c] - f[0] + 65536) & 0xffff; Fe[k * 6 + 4] = f[4]; });
  const out = { ...S, g: { enc: 1, x: d16(X), z: d16(Z), y: d16(Y), idx: d16(I), kind: K, faces: Fe } };
  if (S.rim) { const R = Array.from(S.rim.i, (v, k) => [inv[v], S.rim.y[k]]).sort((p, q) => p[0] - q[0]); out.rim = { i: Uint16Array.from(R.map((r) => r[0])), y: Float32Array.from(R.map((r) => r[1])) }; }
  return out;
}
/* the sheet back as applyWhole reads it (S changed in place; returned) */
export function decodeWhole(S) {
  const g = S.g; if (!g || g.enc !== 1) return S;
  const c16 = (A) => { const out = new Uint16Array(A.length); let p = 0; for (let i = 0; i < A.length; i++) { p = (p + A[i]) & 0xffff; out[i] = p; } return out; };
  const y = new Int16Array(c16(g.y).buffer), F = new Uint16Array(g.faces.length), F0 = c16(Uint16Array.from({ length: g.faces.length / 6 }, (_, k) => g.faces[k * 6]));
  for (let k = 0; k < F0.length; k++) { F[k * 6] = F0[k]; for (const c of [1, 2, 3, 5]) F[k * 6 + c] = (F0[k] + g.faces[k * 6 + c]) & 0xffff; F[k * 6 + 4] = g.faces[k * 6 + 4]; }
  S.g = { x: c16(g.x), z: c16(g.z), y, idx: c16(g.idx), kind: g.kind, faces: F };
  return S;
}

// A tall group's meshes from its buildings, as they were written (src/tallAssemble.js: its comments say what each part is). A building's
// boxes and vertex runs are worked out as it's written, so nothing here goes over the group's triangles but to copy them (and the
// occlusion columns).
#pragma once
#include "cityFar.h"
// one building in the group's order: its triangles [a, e), its far ones [f0, f1), its lowest and highest vertex and its box over both lists
struct TB { u32 a, e, f0, f1, v0, v1, w0, w1; double top; int cell; B6 box, fbox; };
struct TCell { double ck; int n; int *b; int ord; double nr, np; u32 nv; }; // (b: its buildings; nr, np: those a far group draws, their corners)
SI double roomFor(double n, double nr) { return cei(hi(0, 1.057 * n - 2.748 * nr) * 1.1) + 64; }

static u8* stackRanks(Arena& A, const W& M, const TB* B, const int* ord, int nb) {
  struct Q { int x0, z0, x1, z1; double A; int r; }; Mark mk_(T); Q* q = mk<Q>(T, nb); u8* R = 0; const int G = 512, N = 128; int* head = mk<int>(T, N * N); fill_(head, 255, N * N * 4); struct Ln { int q, next; }; Vec<Ln> ln(T, nb * 4); int* stamp = mk0<int>(T, nb); int m = 0;
  auto g = [](int x) { return (x >= 0 ? x / 512 : -((511 - x) / 512)) + 64; }; (void)G;
  for (int k = 0; k < nb; k++) { const TB& t = B[ord[k]]; if (t.v0 > t.v1) continue; const B6 b = boxV6(M.pos, t.v0, t.v1 + 1 - t.v0); Q& c = q[m]; c = {b.a[0], b.a[2], b.a[3], b.a[5], (double)(b.a[3] - b.a[0]) * (b.a[5] - b.a[2]), 0}; int r = 0; const int i0 = g(c.x0), i1 = g(c.x1), j0 = g(c.z0), j1 = g(c.z1);
    for (int i = i0; i <= i1; i++) for (int j = j0; j <= j1; j++) for (int l = head[i * N + j]; l >= 0; l = ln[l].next) { const int e = ln[l].q; if (stamp[e] == m + 1) continue; stamp[e] = m + 1; const Q& o = q[e]; if (o.r + 1 <= r) continue; const int w = (c.x1 < o.x1 ? c.x1 : o.x1) - (c.x0 > o.x0 ? c.x0 : o.x0), d = (c.z1 < o.z1 ? c.z1 : o.z1) - (c.z0 > o.z0 ? c.z0 : o.z0); if (w > 0 && d > 0 && (double)w * d >= 0.5 * lo(c.A, o.A)) r = o.r + 1; }
    c.r = r > 15 ? 15 : r; if (c.r) { if (!R) R = mk0<u8>(A, M.n + 1); fill_(R + t.v0, c.r, t.v1 + 1 - t.v0); }
    for (int i = i0; i <= i1; i++) for (int j = j0; j <= j1; j++) { ln.push({m, head[i * N + j]}); head[i * N + j] = ln.n - 1; } m++; }
  return R;
}
template <class X> SI void run(X* o, const u32* I, u32 n, const int* map) { if (map) for (u32 i = 0; i < n; i++) o[i] = map[I[i]]; else if (sizeof(X) == 4) cp_(o, I, n * 4); else { u32 i = 0; for (; i + 8 <= n; i += 8) wasm_v128_store(o + i, wasm_u16x8_narrow_i32x4(wasm_v128_load(I + i), wasm_v128_load(I + i + 4))); for (; i < n; i++) o[i] = I[i]; } }
struct Mesh { u32 n, nN, room; i16* pos; i8* nor; u16* uv; u8 *col, *atl, *sh, *rank; };

// a mesh: its group's own list (g0 long, written by the caller at the list's start), its cells' lists, their far lists; onto O
template <class X> static void meshOut(Arena& A, Out& O, const W& M, const Mesh& m, bool cut, const TB* B, TCell** cs, int nc, X* L, u32 g0, u32 tot, u32 fS, const double* lvG, bool fLv, const int* map, bool chunk, bool far) {
  O.head(OBJ, k_mesh); O.num(m.n); O.num(m.nN); O.num(m.room); bufsOut(A, O, m.pos, m.nor, m.uv, m.col, m.sh, m.atl, m.rank, m.n); O.yes(cut); if (m.rank) O.ta(m.rank, m.n); else O.tag(NULL_); O.ta(sizeof(X) == 2 ? t_u16 : t_u32, L, tot); O.num(g0); O.num(fS); O.num(tot); O.nums(lvG, 3); O.yes(fLv);
  double d[6], w[6]; boxOut(boxV6(m.pos, 0, m.nN), d); O.nums(d, 6); const B6 gb = boxI6(m.pos, L, g0); boxOut(gb, d); toW(d, M.cx, M.cz, w); O.nums(w, 6); double* oc = mk<double>(A, 64 * 6); O.ta(oc, binsK(m.pos, L, g0, 8, gb, oc) * 6); O.tag(NULL_);
  if (chunk) { O.head(NUMS, nc); for (int c = 0; c < nc; c++) O.push(cs[c]->ord); } else O.tag(NULL_);
  u32 at = g0, fa = fS; double* cnt = O.more(2) + 1; cnt[-1] = ARR; u32 cntAt = (u32)(cnt - O.p); int nout = 0;
  for (int c = 0; c < nc; c++) {
    TCell& C = *cs[c]; const int nb = C.n; u32 n = 0; for (int k = 0; k < nb; k++) n += B[C.b[k]].e - B[C.b[k]].a; if (!n) continue; nout++; Mark mk_(T);
    // (piecesOrder: the cell cut 6 x 6 by its buildings' middles)
    int* ord = mk<int>(T, nb); u16* piece = mk0<u16>(A, nb);
    if (nb < 2) ord[0] = C.b[0]; else { double *cx = mk<double>(T, nb), *cz = mk<double>(T, nb), x0 = INF, z0 = INF, x1 = -INF, z1 = -INF; int *pk = mk<int>(T, nb), st[37] = {0};
      for (int k = 0; k < nb; k++) { const int* a = B[C.b[k]].box.a; const bool e = a[3] < a[0]; cx[k] = e ? 0 : (a[0] + a[3]) / 2.0; cz[k] = e ? 0 : (a[2] + a[5]) / 2.0; x0 = lo(x0, cx[k]); x1 = hi(x1, cx[k]); z0 = lo(z0, cz[k]); z1 = hi(z1, cz[k]); }
      auto pc = [](double v, double a, double e) { return ti(lo(5, hi(0, flo(((v - a) / hi(1e-6, e - a)) * 6)))); }; for (int k = 0; k < nb; k++) { pk[k] = pc(cx[k], x0, x1) * 6 + pc(cz[k], z0, z1); st[pk[k] + 1]++; } for (int q = 0; q < 36; q++) st[q + 1] += st[q]; for (int k = 0; k < nb; k++) { const int i = st[pk[k]]++; ord[i] = C.b[k]; piece[i] = pk[k]; } }
    // its list: its plain triangles, then its composed ones (each kind building by building, piece by piece); its far list as it comes
    u32 np = 0, f = 0, q0 = 0, q1; const u8* at4 = M.atl; const u32* L0 = M.L[0].p; u32* kp = mk<u32>(T, nb); for (int k = 0; k < nb; k++) { const TB& b = B[ord[k]]; np += kp[k] = plainN(at4, L0 + b.a, b.e - b.a); } q1 = np;
    int pcs = 0; for (int k = 0; k < nb; k++) if (!k || piece[k] != piece[k - 1]) pcs++; u32 *po = mk<u32>(A, pcs * 4), *pf = far ? mk<u32>(A, pcs * 2) : 0; float *bx = mk<float>(A, pcs * 6), *bf = far ? mk<float>(A, pcs * 6) : 0; X *J = L + at, *F = L + fa; B6 all = NOBOX;
    auto put = [&](const B6& b, float* q) { if (b.a[3] < b.a[0]) { fill_(q, 0, 24); return; } double e[6], z[6]; boxOut(b, e); toW(e, M.cx, M.cz, z); for (int k = 0; k < 6; k++) q[k] = z[k]; };
    for (int k = 0, i = 0; k < nb; i++) { const u32 p0 = q0, c0 = q1, f0 = f; B6 u = NOBOX, v = NOBOX;
      const int pc = piece[k]; for (; k < nb && piece[k] == pc; k++) { const TB& b = B[ord[k]]; const u32 m_ = b.e - b.a; splitTo(at4, L0 + b.a, m_, map, J + q0, J + q1); q0 += kp[k]; q1 += m_ - kp[k]; u = join(u, b.box); if (far) { const u32 r = b.f1 - b.f0; run(F + f, M.F.p + b.f0, r, map); f += r; v = join(v, b.fbox); } }
      all = join(all, u); u32* w_ = po + i * 4; w_[0] = at + p0; w_[1] = q0 - p0; w_[2] = at + c0; w_[3] = q1 - c0; put(u, bx + i * 6); if (far) { pf[i * 2] = fa + f0; pf[i * 2 + 1] = f - f0; put(v, bf + i * 6); } }
    O.head(OBJ, far ? k_tcellF : k_tcell); O.num(C.ck); O.num(C.ord); O.num(at); O.num(n); O.num(np); boxOut(all, d); toW(d, M.cx, M.cz, w); O.nums(w, 6); double* ob = mk<double>(A, 16 * 6); O.ta(ob, binsK(m.pos, J, n, 4, all, ob) * 6);
    O.head(OBJ, k_parts); O.num(pcs); O.ta(po, pcs * 4); O.ta(bx, pcs * 6); if (far) { O.num(fa); O.num(f); O.head(OBJ, k_fparts); O.num(pcs); O.ta(pf, pcs * 2); O.ta(bf, pcs * 6); fa += f; } at += n;
  }
  O.p[cntAt] = nout;
}

// (foot: the cells some of whose ground floors their low tile draws, nf of them)
// the group: M its writer, B its nb buildings, C its nc cells in the order they came, lv / flv where each height level starts
static void assembleTall(Arena& A, Out& O, W& M, TB* B, int nb, TCell* C, int nc, const double* lv, const double* flv, bool far, const double* foot, int nf) {
  const u32 nearN = M.n, ni = M.L[0].n, nx = M.nX; const u32* I = M.L[0].p; Mark mk_(T); /* (nx: the stepped walls' far quads, after the list the far copies are made from) */
  // (a building that wrote nothing shares the next one's place in the far stream: tallAssemble.js finds the ranges by where they start)
  if (far) for (int b = nb - 2; b >= 0; b--) if (B[b].a == B[b + 1].a) { B[b].f0 = B[b + 1].f0; B[b].f1 = B[b + 1].f1; B[b].w0 = B[b + 1].w0; B[b].w1 = B[b + 1].w1; B[b].fbox = B[b + 1].fbox; }
  if (far) for (int b = 0; b < nb; b++) { if (B[b].w0 < B[b].v0) B[b].v0 = B[b].w0; if (B[b].w1 > B[b].v1) B[b].v1 = B[b].w1; }
  int* ord = mk<int>(T, nb + 1); for (int b = 0; b < nb; b++) ord[b] = b; for (int b = 0; b < nb;) { int e = b + 1; while (e < nb && B[e].a == B[b].a) e++; if (e > b + 1) sortS(ord + b, e - b, [&](int p, int q) { return B[p].cell < B[q].cell; }); b = e; }
  double sn = 0, sr = 0; for (int c = 0; c < nc; c++) { sn += C[c].np; sr += C[c].nr; } const u32 whole = roomFor(sn, sr); const bool chunked = nearN + whole > 65535, wide = chunked /* (the far copies' own vertices are counted on from nearN, a chunk's too: 16 bits would wrap round) */, cut = cutCells(M.atl, nearN); const u32 lvN = lv[2];
  TCell** cs = mk<TCell*>(T, nc + 1); for (int c = 0; c < nc; c++) cs[c] = C + c; auto key = [](const TCell* c) { const double i = flo(c->ck / 65536), j = c->ck - i * 65536; return i * 65536 + ((int)i & 1 ? 65535 - j : j); }; sortS(cs, nc, [&](TCell* a, TCell* b) { return key(a) < key(b); });
  u8* rank = stackRanks(A, M, B, ord, nb);
  O.head(OBJ, k_tall); O.num(ni); O.num(ni); if (wide && !nx) O.ta(I, ni); else if (wide) { u32* q = mk<u32>(A, ni + nx + 8); run(q, I, ni, 0); run(q + ni, M.xq, nx, 0); O.ta(q, ni + nx); } else { u16* q = mk<u16>(A, ni + nx + 8); run(q, I, ni, 0); run(q + ni, M.xq, nx, 0); O.ta(q, ni + nx); } O.yes(chunked);
  if (!chunked) {
    const u32 n = nearN + whole; if (M.cap < n) M.grow(n); u8* rk = 0; if (rank) { rk = mk0<u8>(A, n); cp_(rk, rank, nearN); } for (u32 i = nearN; i < n; i++) cp_(M.pos + i * 3, M.pos, 6); fill_(M.nor + nearN * 3, 0, whole * 3); fill_(M.uv + nearN * 2, 0, whole * 4); fill_(M.col + nearN * 3, 0, whole * 3); fill_(M.atl + nearN * 4, 0, whole * 4); if (M.cut) fill_(M.sh + nearN, 255, whole);
    u32 tot = lvN, fn = 0; for (int c = 0; c < nc; c++) { u32 q = 0; for (int k = 0; k < C[c].n; k++) q += B[C[c].b[k]].e - B[C[c].b[k]].a; if (!q) continue; tot += q; if (far) for (int k = 0; k < C[c].n; k++) fn += B[C[c].b[k]].f1 - B[C[c].b[k]].f0; }
    const u32 fS = tot; tot += fn; const bool fLv = far && flv[2] <= lvN && (B[0].top >= LEVELS[0] || nx); /* (as the JavaScript had it: its far stream's levels were counted only from the first building on, so a group with none of 150 m drew its near list; kept, the picture the same) */ const Mesh m = {n, nearN, whole, M.pos, M.nor, M.uv, M.col, M.atl, M.cut ? M.sh : 0, rk}; O.tag(NULL_); O.head(ARR, 1);
    if (wide) { u32* L = mk<u32>(A, tot + 8); run(L, I, lvN, 0); if (fLv) run(L, M.F.p, flv[2], 0); meshOut(A, O, M, m, cut, B, cs, nc, L, lvN, tot, fS, fLv ? flv : lv, fLv, 0, false, far); }
    else { u16* L = mk<u16>(A, tot + 8); run(L, I, lvN, 0); if (fLv) run(L, M.F.p, flv[2], 0); meshOut(A, O, M, m, cut, B, cs, nc, L, lvN, tot, fS, fLv ? flv : lv, fLv, 0, false, far); }
    O.num(M.farQuads); O.num(M.farVerts); if (M.cut) O.objn(k_rd, M.cutN, NCUT); else O.tag(NULL_); O.tag(NULL_); O.nums(foot, nf); return;
  }
  for (int c = 0; c < nc; c++) { u32 q = 0; for (int k = 0; k < C[c].n; k++) { const TB& b = B[C[c].b[k]]; if (b.v0 <= b.v1) q += b.v1 + 1 - b.v0; } C[c].nv = q; }
  struct Ch { int c0, c1; u32 room; }; Vec<Ch> ch(T); { u32 nv = 0; double n = 0, r = 0; for (int c = 0; c < nc; c++) { const u32 own = roomFor(cs[c]->np, cs[c]->nr); if (!ch.n || nv + cs[c]->nv + ch[ch.n - 1].room + own > 65535) { ch.push({c, c, 0}); nv = 0; n = r = 0; } Ch& h = ch[ch.n - 1]; h.c1 = c + 1; nv += cs[c]->nv; n += cs[c]->np; r += cs[c]->nr; h.room = roomFor(n, r); } }
  int* map = mk<int>(A, nearN + 1); fill_(map, 255, nearN * 4); struct Rn { u32 a, b; bool own; u32 k; }; Vec<double> parts(T, nb * 4); Vec<Rn>* runs = (Vec<Rn>*)T.get(ch.n * sizeof(Vec<Rn>));
  for (u32 h = 0; h < ch.n; h++) { Vec<Rn>& R = runs[h]; R = Vec<Rn>(T); for (int c = ch[h].c0; c < ch[h].c1; c++) for (int k = 0; k < cs[c]->n; k++) { const TB& b = B[cs[c]->b[k]]; if (b.v0 <= b.v1) R.push({b.v0, b.v1 + 1, b.e > b.a, (u32)(cs[c]->b[k])}); } sortS(R.p, R.n, [](const Rn& a, const Rn& b) { return a.a != b.a ? a.a < b.a : a.k < b.k; }); u32 o = 0; for (u32 i = 0; i < R.n; i++) { const u32 c = R[i].b - R[i].a; double* q = parts.more(4); q[0] = R[i].a; q[1] = c; q[2] = o; q[3] = h; o += c; } }
  O.head(ARR, parts.n / 4); for (u32 i = 0; i < parts.n; i += 4) O.nums(parts.p + i, 4); O.head(ARR, ch.n);
  for (u32 h = 0; h < ch.n; h++) {
    Vec<Rn>& R = runs[h]; u32 nN = 0; for (u32 i = 0; i < R.n; i++) nN += R[i].b - R[i].a; const u32 room = ch[h].room, n = nN + room; Mesh m = {n, nN, room, mk<i16>(A, n * 3 + 4), mk<i8>(A, n * 3 + 4), mk<u16>(A, n * 2 + 4), mk<u8>(A, n * 3 + 4), mk<u8>(A, n * 4 + 4), M.cut ? mk<u8>(A, n + 4) : 0, rank ? mk0<u8>(A, n + 4) : 0}; u32 o = 0;
    for (u32 i = 0; i < R.n; i++) { const u32 a = R[i].a, c = R[i].b - a; cp_(m.pos + o * 3, M.pos + a * 3, c * 6); cp_(m.nor + o * 3, M.nor + a * 3, c * 3); cp_(m.uv + o * 2, M.uv + a * 2, c * 4); cp_(m.col + o * 3, M.col + a * 3, c * 3); cp_(m.atl + o * 4, M.atl + a * 4, c * 4); if (m.sh) cp_(m.sh + o, M.sh + a, c); if (rank) cp_(m.rank + o, rank + a, c); for (u32 v = 0; v < c; v++) map[a + v] = o + v; o += c; }
    for (u32 i = nN; i < n; i++) cp_(m.pos + i * 3, m.pos, 6); fill_(m.nor + nN * 3, 0, room * 3); fill_(m.uv + nN * 2, 0, room * 4); fill_(m.col + nN * 3, 0, room * 3); fill_(m.atl + nN * 4, 0, room * 4); if (m.sh) fill_(m.sh + nN, 255, room);
    // (its levels list: its buildings that a far group draws, in the group's order)
    Vec<int> gq(T, nb); for (int c = ch[h].c0; c < ch[h].c1; c++) for (int k = 0; k < cs[c]->n; k++) if (B[cs[c]->b[k]].a < lvN) gq.push(cs[c]->b[k]); sortS(gq.p, gq.n, [&](int p, int q) { return B[p].a < B[q].a; });
    double clv[3], lvF[3]; int li = 0; u32 gn = 0, w = 0; for (u32 k = 0; k < gq.n; k++) { const TB& b = B[gq[k]]; while (li < 3 && b.top < LEVELS[li]) clv[li++] = gn; gn += b.e - b.a; } while (li < 3) clv[li++] = gn; const u32 g0 = clv[2]; li = 0;
    u32 tot = g0, fn = 0; for (int c = ch[h].c0; c < ch[h].c1; c++) { u32 q = 0; for (int k = 0; k < cs[c]->n; k++) q += B[cs[c]->b[k]].e - B[cs[c]->b[k]].a; if (!q) continue; tot += q; if (far) for (int k = 0; k < cs[c]->n; k++) fn += B[cs[c]->b[k]].f1 - B[cs[c]->b[k]].f0; } const u32 fS = tot; tot += fn;
    auto go = [&](auto* L) { fill_(L, 0, g0 * sizeof(*L)); for (u32 k = 0; k < gq.n; k++) { const TB& b = B[gq[k]]; const u32 *s = far ? M.F.p + b.f0 : I + b.a, c = far ? b.f1 - b.f0 : b.e - b.a; if (far) while (li < 3 && b.top < LEVELS[li]) lvF[li++] = w; if (w < g0) run(L + w, s, w + c > g0 ? g0 - w : c, map); w += c; } while (li < 3) lvF[li++] = w; meshOut(A, O, M, m, cut, B, cs + ch[h].c0, ch[h].c1 - ch[h].c0, L, g0, tot, fS, far ? lvF : clv, far, map, true, far); };
    if (n > 65535) go(mk<u32>(A, tot + 8)); else go(mk<u16>(A, tot + 8));
  }
  // (the map the page keeps for the far copies: a building that wrote nothing has the next one's vertices too, maybe in another chunk: the building's own chunk counts)
  for (u32 h = 0; h < ch.n; h++) { u32 o = 0; for (u32 i = 0; i < runs[h].n; i++) { const Rn& q = runs[h][i]; if (q.own) for (u32 v = q.a; v < q.b; v++) map[v] = o + v - q.a; o += q.b - q.a; } }
  O.num(M.farQuads); O.num(M.farVerts); if (M.cut) O.objn(k_rd, M.cutN, NCUT); else O.tag(NULL_); O.ta(map, nearN); O.nums(foot, nf);
}

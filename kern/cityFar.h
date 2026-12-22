// A tall building's far copy (src/cityBuild.js farBuilding, farRun, farOut: their comments say what it is), and the far skyline's
// blocks (src/skyline.js skyMerge). A job is one call: its copies' own vertices, its triangles over the group's.
#pragma once
#include "cityOut.h"
static const double LEVELS[4] = {150, 70, 35, 0}; static const double FAR_TOL = 1.2, FAR_TOL_G = 2.4; static const int SECT = 16;

// the indices of the ring's points kept (0: nothing to drop, or it would turn); fr: the street walls (null: no lock)
static int farRing(Ring R, double tol, const u8* fr, int* out) {
  const int n = R.n; const Pt* P = R.p; if (n <= 3) return 0; u8* keep = mk<u8>(T, n); fill_(keep, 1, n); int kept = n; const double t2 = tol;
  auto dev = [&](int a, int c) { const Pt &A = P[a], &B = P[c]; const double ex = B.x - A.x, ez = B.z - A.z, L2 = ex * ex + ez * ez;
    for (int i = a + 1 == n ? 0 : a + 1; i != c; i = i + 1 == n ? 0 : i + 1) { const Pt& p = P[i]; double t = L2 > 1e-9 ? ((p.x - A.x) * ex + (p.z - A.z) * ez) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; if (h2(A.x + ex * t - p.x, A.z + ez * t - p.z) > t2) return false; } return true; };
  for (int pass = 0; pass < 3; pass++) { bool ch = false;
    for (int i = 0; i < n && kept > 3; i++) { if (!keep[i] || (fr && fr[i ? i - 1 : n - 1] != fr[i])) continue; int a = i ? i - 1 : n - 1; while (!keep[a]) a = a ? a - 1 : n - 1; int c = i + 1 == n ? 0 : i + 1; while (!keep[c]) c = c + 1 == n ? 0 : c + 1; if (dev(a, c)) { keep[i] = 0; kept--; ch = true; } }
    if (!ch) break; }
  if (kept == n) return 0; int m = 0; Ring Q = {mk<Pt>(T, kept), kept}; for (int i = 0; i < n; i++) if (keep[i]) { Q.p[m] = P[i]; out[m++] = i; }
  const double a0 = area(R), a1 = area(Q); return a1 * a0 > 0 && ab(a1) > ab(a0) * 0.5 ? m : 0;
}
struct FarJob { Arena* A; W F; Vec<int> L; Vec<i8> S; bool cell; FarJob(Arena& a) : A(&a), L(a, 4096), S(a) {} };
SI u32 at_(const void* I, int w, u32 i) { return w == 2 ? ((const u16*)I)[i] : ((const u32*)I)[i]; }
static void farBuilding(const Pack& K, const void* I, int w, int r, double tol, FarJob& J) {
  Mark mk_(T); W& F = J.F; const float* A = K.prm + r * FNP; const double cx = F.cx, cz = F.cz; const int fl = ti(A[2]); const bool cut = fl & 1, F2 = fl & 4, end = fl & 8, cells = J.cell; const double bay = A[6], yBase = A[12], wTop = A[13], yfV = A[14], flV = A[15], yFloor = A[16];
  auto sec = [&](const i16* p, const i16* q) { const int nx = p[1] - q[1], nz = q[0] - p[0]; if (!cells || !(nx || nz)) return -1; const int s = ti(flo(fmodp(atan2_(nz, nx) + 2 * PI, 2 * PI) / ((2 * PI) / SECT))); return s < SECT - 1 ? s : SECT - 1; };
  auto near = [&](u32 a, u32 b, int sc) { if (b <= a) return; int* q = J.L.more(b - a); if (w == 2) { const u16* p = (const u16*)I; for (u32 j = a; j < b; j++) *q++ = p[j]; } else { const u32* p = (const u32*)I; for (u32 j = a; j < b; j++) *q++ = p[j]; } if (cells) { i8* s = J.S.more((b - a) / 3); fill_(s, sc, (b - a) / 3); } };
  auto own = [&](int sc) { const u32 n = F.L[0].n; int* q = J.L.more(n); for (u32 j = 0; j < n; j++) q[j] = -1 - (int)F.L[0].p[j]; if (cells && n) fill_(J.S.more(n / 3), sc, n / 3); F.L[0].n = 0; };
  F.seed = ti(A[11]); F.yg = yFloor; bool same = true; const int nr = ti(A[23]); Ring Ps = {0, 0}, *Hs = mk<Ring>(T, nr + 1);
  for (int h = 0; h < nr; h++) {
    const int *rg = K.rings + (ti(A[22]) + h) * 3, np = rg[0], *E = K.edges + rg[2]; const i16* P = K.pts + rg[1] * 2; const bool inner = h > 0; const u8* fr = !inner && (fl & 16) ? K.str + rg[1] : 0;
    Ring Q = {mk<Pt>(T, np), np}; for (int k = 0; k < np; k++) Q.p[k] = {cx + P[k * 2] / PQ, cz + P[k * 2 + 1] / PQ};
    int *kp = mk<int>(T, np), m = cut || tol < 0 ? 0 : farRing(Q, tol, fr, kp); const bool K_ = m > 0; if (K_) same = false; else { m = np; for (int i = 0; i < np; i++) kp[i] = i; }
    F.color(ti(A[5])); F.top = A[18];
    for (int q = 0; q < m; q++) { const int ka = kp[q], kb = kp[q + 1 == m ? 0 : q + 1], pi = inner ? ka : kb, ri = inner ? kb : ka, sc = sec(P + pi * 2, P + ri * 2); if (kb == (ka + 1 == np ? 0 : ka + 1)) { near(E[ka], E[ka + 1], sc); continue; }
      const Pt p = Q.p[pi], t = Q.p[ri]; const bool fw = fr && fr[ka]; const double nb = hi(1, jround(h2(t.x - p.x, t.z - p.z) / bay));
      if (F2) F.wall(p.x, p.z, t.x, t.z, yBase, wTop, yfV, ti(fw ? A[3] : A[4]), bay, flV, fw && !end ? -flo(nb / 2) : 0); else F.wall(p.x, p.z, t.x, t.z, yBase, wTop, yFloor, ti(A[7]), bay, A[8], 0); own(sc); }
    F.top = 0; if (K_) { Ring Z = {mk<Pt>(T, m), m}; for (int i = 0; i < m; i++) Z.p[i] = Q.p[kp[i]]; Q = Z; } if (inner) Hs[h - 1] = Q; else Ps = Q;
  }
  if (fl & 2) { if (same) near(A[19], A[20], -1); else { F.color(ti(A[9])); F.roof(Ps, Hs, nr - 1, A[17], ti(A[10])); own(-1); } }
  near(A[20], A[21], -1);
}
template <class X> static u32 farMix(u32 h, const X* A, u32 n) { for (u32 i = 0; i < n; i++) { h = (h ^ (u32)(int)A[i]) * 0x5bd1e995u; h ^= h >> 15; } return h; }
template <class X> static void farPutJ(const Vec<int>& L, X* J, u32 b0) { for (u32 k = 0; k < L.n; k++) { const int v = L.p[k]; J[k] = v >= 0 ? v : b0 - 1 - v; } }
template <class X> static void farSort(const X* J, const i8* S, u32 nt, X* K, const int* off, int oE) {
  int at[SECT + 1]; for (int q = 0; q <= SECT; q++) at[q] = off[q]; for (u32 t = 0; t < nt; t++) { const int q = S[t] < 0 ? SECT : S[t], w = at[q]; K[w] = J[t * 3]; K[w + 1] = J[t * 3 + 1]; K[w + 2] = J[t * 3 + 2]; at[q] += 3; } cp_(K + oE, K, off[SECT - 2] * sizeof(X));
}
// one job: recs its buildings, ci its cell (< 0: the group mesh's coarser copies), size its slot of the room, b0 where its own
// vertices start in the group's. Its answer onto O
static void farJob(Arena& A, Out& O, const Pack& K, const void* I, int w, const int* recs, int nr, int ci, double cx, double cz, u32 size, u32 b0, bool up) {
  FarJob J(A); J.cell = ci >= 0; J.F.init(A, cx, cz, 1024, false); J.F.upOnly = up; Vec<double> runs(A), lv(A); int li = 0, over = 0;
  for (int k = 0; k < nr; k++) { const int r = recs[k]; const u32 n0 = J.F.n, l0 = J.L.n, s0 = J.S.n; if (ci < 0) while (li < 3 && K.prm[r * FNP] < LEVELS[li]) { lv.push(J.L.n); li++; }
    farBuilding(K, I, w, r, ci < 0 ? FAR_TOL_G : FAR_TOL, J); if (J.F.n > size) { J.F.n = n0; J.F.L[0].n = 0; J.L.n = l0; J.S.n = s0; farBuilding(K, I, w, r, -1, J); over++; } if (J.F.n > n0) { runs.push(r); runs.push(n0); runs.push(J.F.n - n0); } }
  const W& F = J.F; const u32 nL = J.L.n, n = F.n, h = farMix(farMix(farMix(0x9747b28cu, J.L.p, nL), F.pos, n * 3), F.atl, n * 4); void* X = A.get(nL * w + 8); if (w == 2) farPutJ(J.L, (u16*)X, b0); else farPutJ(J.L, (u32*)X, b0);
  O.head(OBJ, ci < 0 ? k_farG : k_far); O.num(nL); O.num(b0); O.num(h);
  if (ci < 0) { while (lv.n < 3) lv.push(nL); O.ta(w == 2 ? t_u16 : t_u32, X, nL); O.nums(lv.p, lv.n); }
  else { const u32 nt = J.S.n; int cnt[SECT + 1] = {0}, *off = mk<int>(A, SECT + 2); for (u32 t = 0; t < nt; t++) cnt[J.S[t] < 0 ? SECT : J.S[t]]++; off[0] = 0; for (int q = 0; q <= SECT; q++) off[q + 1] = off[q] + cnt[q] * 3; const int oE = off[SECT + 1], nk = oE + off[SECT - 2]; void* Z = A.get(nk * w + 8);
    if (w == 2) farSort((u16*)X, J.S.p, nt, (u16*)Z, off, oE); else farSort((u32*)X, J.S.p, nt, (u32*)Z, off, oE); O.ta(w == 2 ? t_u16 : t_u32, Z, nk); O.ta(off, SECT + 2); O.num(oE); }
  O.head(OBJ, k_F); O.num(n); O.ta(F.pos, n * 3); O.ta(F.nor, n * 3); O.ta(F.uv, n * 2); O.ta(F.col, n * 3); O.ta(F.atl, n * 4); O.nums(runs.p, runs.n); O.num(over);
}

struct SkyPart { const i16* pos; const i8* nor; const u16* uv; const u8 *col, *atl, *dmg, *sh; const u32* idx; u32 n, ni; double ox, oz; };
static void skyMerge(Arena& A, Out& O, const SkyPart* S, int np, double pq) {
  u32 nv = 0, ni = 0; bool sh = false; for (int k = 0; k < np; k++) { nv += S[k].n; ni += S[k].ni; sh |= S[k].sh != 0; }
  float *pos = mk<float>(A, nv * 3 + 4), *box = mk<float>(A, 6); i8* nor = mk<i8>(A, nv * 3 + 1); u16* uv = mk<u16>(A, nv * 2 + 1); u8 *col = mk<u8>(A, nv * 3 + 1), *atl = mk<u8>(A, nv * 4 + 1), *dmg = mk0<u8>(A, nv + 1), *shd = sh ? mk<u8>(A, nv + 1) : 0; u32* idx = mk<u32>(A, ni + 1); int* at = mk<int>(A, np + 1);
  if (sh) fill_(shd, 255, nv); const double q = 1 / pq; v128_t l = wasm_f32x4_splat(__builtin_inff()), h = wasm_f32x4_splat(-__builtin_inff()); u32 v0 = 0, i0 = 0;
  for (int k = 0; k < np; k++) { const SkyPart& p = S[k]; float* w = pos + v0 * 3; const i16* o = p.pos;
    for (u32 i = 0; i < p.n; i++, w += 3, o += 3) { w[0] = o[0] * q + p.ox; w[1] = o[1] * q; w[2] = o[2] * q + p.oz; const v128_t v = wasm_f32x4_make(w[0], w[1], w[2], 0); l = wasm_f32x4_pmin(l, v); h = wasm_f32x4_pmax(h, v); }
    cp_(nor + v0 * 3, p.nor, p.n * 3); cp_(uv + v0 * 2, p.uv, p.n * 4); cp_(col + v0 * 3, p.col, p.n * 3); cp_(atl + v0 * 4, p.atl, p.n * 4); if (p.dmg) cp_(dmg + v0, p.dmg, p.n); if (sh && p.sh) cp_(shd + v0, p.sh, p.n); at[k] = i0; for (u32 i = 0; i < p.ni; i++) idx[i0 + i] = p.idx[i] + v0; v0 += p.n; i0 += p.ni; }
  at[np] = i0; float b[8]; wasm_v128_store(b, l); wasm_v128_store(b + 4, h); for (int c = 0; c < 3; c++) { box[c] = b[c]; box[c + 3] = b[c + 4]; }
  O.head(OBJ, k_sky); O.num(nv); O.ta(pos, nv * 3); O.ta(nor, nv * 3); O.ta(uv, nv * 2); O.ta(col, nv * 3); O.ta(atl, nv * 4); O.ta(dmg, nv); if (sh) O.ta(shd, nv); else O.tag(NULL_); O.ta(idx, ni); O.ta(at, np + 1); O.ta(box, 6);
}

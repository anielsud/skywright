// in: works.cpp
// A vehicle's geometry on its way to the renderer (src/vehicleK.js, src/gather.js). The lean paint bake (what src/gfx/layers/vehicleLean.js
// explains): the source vertices gathered from the geometry's attributes, every triangle's livery classified, the edge triangles split, the lean
// vertices and index lists written. Today's layout (vehicle.js layout). Its pieces joined, before either. One job a call, everything in the
// arena (mem.h), read there by what draws it. Doubles in the order the JavaScript had them: the same bits (tools/test/vehiclek.js).
#include "simd.h"
#include "mem.h"

struct Attr { const void* p; i32 w, type, norm; }; // (w: numbers a vertex; type: 0 f32, 1 u8, 2 i8, 3 u16, 4 i16; p 0: none)
static inline double rd(const Attr& A, u32 i, int c) {
  u32 k = i * A.w + c;
  switch (A.type) {
    case 0: return ((const float*)A.p)[k];
    case 1: { double v = ((const u8*)A.p)[k]; return A.norm ? v / 255 : v; }
    case 2: { double v = ((const i8*)A.p)[k]; return A.norm ? hi(v / 127, -1) : v; }
    case 3: { double v = ((const u16*)A.p)[k]; return A.norm ? v / 65535 : v; }
    default: { double v = ((const i16*)A.p)[k]; return A.norm ? hi(v / 32767, -1) : v; }
  }
}
// vertices [i0, i0 + n)'s first c numbers as doubles, each vertex's `step` bytes after the last's
template <class T, class F> static void colOf(const Attr& A, u32 i0, int n, int c, double* o, int step, F f) { const T* p = (const T*)A.p + i0 * A.w; for (int i = 0; i < n; i++, p += A.w, o = (double*)((u8*)o + step)) for (int k = 0; k < c; k++) o[k] = f(p[k]); }
static void column(const Attr& A, u32 i0, int n, int c, double* o, int step) {
  const bool N = A.norm;
  switch (A.type) {
    case 0: return colOf<float>(A, i0, n, c, o, step, [](float v) { return (double)v; });
    case 1: return colOf<u8>(A, i0, n, c, o, step, [=](u8 v) { return N ? v / 255.0 : v; });
    case 2: return colOf<i8>(A, i0, n, c, o, step, [=](i8 v) { return N ? hi(v / 127.0, -1) : v; });
    case 3: return colOf<u16>(A, i0, n, c, o, step, [=](u16 v) { return N ? v / 65535.0 : v; });
    default: return colOf<i16>(A, i0, n, c, o, step, [=](i16 v) { return N ? hi(v / 32767.0, -1) : v; });
  }
}
struct Range { i32 part, vs, vc, is, ic; }; // (is, ic: its corners, where there's an index)
struct Texels { const u8* d; i32 W, H, flip, srgb; }; // (a map of a few texels, read nearest; d 0: none)
enum { POS, NOR, UV, UV1, COL, RM, MASK, LIV, CABL, CABS, NA };
struct Layer { double t0[4], t1[4], A[4], B[4], lo[4], hi[4]; i32 type, fl, proj, pad; };
struct Job {
  double dif[3], cc, w, r0, m0, subMin, T[9], T2[9];
  Attr a[NA];
  const Range* rg; const double *su, *liv, *mats, *key, *lin; const Texels* tx; const float* lay; const void* ix; const u32* lod; const i32* cl; const u32* only; // (su: 2 a range, the skin's uv1 scale; liv: 16 a range, its livery frame, or 0; key: the hangar's light, 12 numbers (src/gfx/layers/hangar.js), or 0, and mats: 16 a range, its place there; tx: a palette's colour, roughness and metalness maps, or 0, lin: an sRGB byte's linear value; ix: the geometry's index; lod: the chase view's list, and cl its triangles a range; only: the lists to be laid out in place of all)
  i32 nr, ch1, win, winCh1, livery, mask0, cab, sun, nLay, iw, nl, runs, sub, many, txCh1, n0, n1, compact;
  // found by ready(): a vertex's light, its palette factors (colour 3; roughness, metalness), the ranges' corners one after another, numbered as their vertices are, and their triangles
  const double *light, *cm, *rm; const u32* full; i32* cf; i32 nf;
};
struct V { double P[3], N[3], T[2], T2[2], L[3], C[3], R[2]; i32 part, mask, pid, cab; };
struct Cls { double c[3]; i32 r[3]; u8 nr, plain, fall, many; };
struct Out { i32 n; float *pos; i16* tan; float *uv, *uv2, *cu; i32* L[10]; i32 nL[10]; i32* runF; i32* runL; i32 srcTris, tris, fall, trim, n0, pad; double plainArea, edgeArea, trimArea; void* ix; i32 nix, at[10]; }; // (ix: lists 0 to 3 and 5 to 8 one after another, at: where each starts)

static const double EPS = 1e-6;
static void tf(const double* M, double x, double y, double z, double* o) { o[0] = M[0] * x + M[4] * y + M[8] * z + M[12]; o[1] = M[1] * x + M[5] * y + M[9] * z + M[13]; o[2] = M[2] * x + M[6] * y + M[10] * z + M[14]; }
// three's Vector3.normalize
static void norm3(double* n) { double l = sq(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]); double k = 1 / (l ? l : 1); n[0] *= k; n[1] *= k; n[2] *= k; }

static void ready(Job& J) {
  int n = 0, m = 0; const Attr* A = J.a; for (int k = 0; k < J.nr; k++) { n += J.rg[k].vc; m += J.ix ? J.rg[k].ic : J.rg[k].vc; }
  u32* f = anew<u32>(m + 1); J.full = f; J.nf = m; J.cf = anew<i32>(J.nr + 1); u32 base = 0;
  for (int k = 0; k < J.nr; k++) { const Range& r = J.rg[k]; const int c = J.ix ? r.ic : r.vc; J.cf[k] = c / 3; u32 least = ~0u;
    if (J.ix) { for (int i = 0; i < c; i++) { f[i] = J.iw == 2 ? ((const u16*)J.ix)[r.is + i] : ((const u32*)J.ix)[r.is + i]; if (f[i] < least) least = f[i]; } const u32 off = base - (least >= (u32)r.vs ? r.vs : 0); for (int i = 0; i < c; i++) f[i] += off; } else for (int i = 0; i < c; i++) f[i] = base + i;
    f += c; base += r.vc; }
  if (J.key) { double* L = anew<double>(n + 1); J.light = L; const double* K = J.key; for (int k = 0; k < J.nr; k++) for (int j = 0; j < J.rg[k].vc; j++) { double w[3]; const u32 i = J.rg[k].vs + j; tf(J.mats + k * 16, rd(A[POS], i, 0), rd(A[POS], i, 1), rd(A[POS], i, 2), w);
      const double x = K[0] - w[0], y = K[1] - w[1], z = K[2] - w[2], d = hi(x * x + y * y + z * z, 0.01), id = 1 / sq(d), t = lo(1, hi(0, (-(x * K[3] + y * K[4] + z * K[5]) * id - K[6]) / hi(1e-6, K[7] - K[6]))); *L++ = lo(1.5, (K[8] * t * t * (3 - 2 * t) / d * K[9] + K[10]) / K[11]); } }
  if (J.tx) { double *C = anew<double>(n * 3 + 1), *R = anew<double>(n * 2 + 1); J.cm = C; J.rm = R; const Attr& Q = J.txCh1 && A[UV1].p ? A[UV1] : A[UV];
    for (int k = 0; k < J.nr; k++) for (int j = 0; j < J.rg[k].vc; j++, C += 3, R += 2) { C[0] = C[1] = C[2] = R[0] = R[1] = 1; const u32 i = J.rg[k].vs + j; const double u = Q.p ? rd(Q, i, 0) : 0, v = Q.p ? rd(Q, i, 1) : 0;
      for (int q = 0; q < 3; q++) { const Texels& t = J.tx[q]; if (!t.d) continue; const int x = (int)lo(t.W - 1, hi(0, fl(u * t.W))), y = (int)lo(t.H - 1, hi(0, fl(v * t.H))); const u8* d = t.d + ((t.flip ? t.H - 1 - y : y) * t.W + x) * 4;
        if (!q) for (int c = 0; c < 3; c++) C[c] = t.srgb ? J.lin[d[c]] : d[c] / 255.0; else R[q - 1] = d[q] / 255.0; } } }
}
// index lists one after another, as wide as nv points need, 3 numbers at the least
static void* joined(const u32* const* L, const i32* n, int k, int nv, i32* at, i32& total) {
  total = 0; for (int i = 0; i < k; i++) { at[i] = total; total += n[i]; } const int m = total < 3 ? 3 : total; void* o = azero<u32>(nv > 65535 ? m : (m + 1) / 2 + 1);
  for (int i = 0; i < k; i++) if (nv > 65535) memcpy((u32*)o + at[i], L[i], n[i] * 4); else for (int j = 0; j < n[i]; j++) ((u16*)o)[at[i] + j] = (u16)L[i][j]; total = m; return o;
}
static void source(const Job& J, Vec<V>& S) {
  int n = 0; for (int k = 0; k < J.nr; k++) n += J.rg[k].vc; S.need(n + n / 4 + 16);
  const Attr *A = J.a, &U1 = A[UV1].p ? A[UV1] : A[UV];
  for (int ri = 0, o = 0; ri < J.nr; ri++) { const Range& r = J.rg[ri]; const double *vm = J.liv ? J.liv + ri * 16 : 0; double su = J.su[ri * 2], sv = J.su[ri * 2 + 1];
    const int n = r.vc, SV = sizeof(V); V* S0 = S.add(n); const Attr& UV0 = J.ch1 ? U1 : A[UV]; const Attr& Q = J.winCh1 ? U1 : A[UV]; const int cw = A[COL].p ? (A[COL].w < 3 ? A[COL].w : 3) : 0; memset(S0, 0, n * SV); if (!n) continue;
    column(A[POS], r.vs, n, 3, S0->P, SV); if (A[NOR].p) column(A[NOR], r.vs, n, 3, S0->N, SV); if (UV0.p) column(UV0, r.vs, n, 2, S0->T, SV); if (J.win && Q.p) column(Q, r.vs, n, 2, S0->T2, SV); if (cw) column(A[COL], r.vs, n, cw, S0->C, SV); if (A[RM].p) column(A[RM], r.vs, n, 2, S0->R, SV); if (J.livery && A[LIV].p) column(A[LIV], r.vs, n, 3, S0->L, SV);
    for (int j = 0; j < n; j++, o++) {
      u32 i = r.vs + j; V& v = S0[j]; if (A[NOR].p) norm3(v.N); else v.N[2] = 1;
      double a = v.T[0], b = v.T[1]; if (J.ch1 && UV0.p) { a *= su; b *= sv; }
      v.T[0] = J.T[0] * a + J.T[3] * b + J.T[6]; v.T[1] = J.T[1] * a + J.T[4] * b + J.T[7];
      if (J.win) { a = v.T2[0]; b = v.T2[1]; v.T2[0] = J.T2[0] * a + J.T2[3] * b + J.T2[6]; v.T2[1] = J.T2[1] * a + J.T2[4] * b + J.T2[7]; }
      double k = J.light ? J.light[o] : 1; for (int c = 0; c < 3; c++) v.C[c] = (c < cw ? v.C[c] : 1) * k;
      if (!(A[RM].p && v.R[0] >= 0)) { v.R[0] = J.r0; v.R[1] = J.m0; }
      if (J.cm) { for (int c = 0; c < 3; c++) v.C[c] *= J.cm[o * 3 + c]; v.R[0] *= J.rm[o * 2]; v.R[1] *= J.rm[o * 2 + 1]; }
      v.part = r.part; v.mask = A[MASK].p ? (i32)jround(rd(A[MASK], i, 0)) : J.mask0;
      if (J.cab) { static const double d0[4] = {1, 0, 1, 0}, d1[4] = {1, 0, 0, 0}; for (int c = 0; c < 4; c++) { if (A[CABL].p && rd(A[CABL], i, c) != d0[c]) v.cab = 1; if (J.sun && A[CABS].p && rd(A[CABS], i, c) != d1[c]) v.cab = 1; } }
      if (J.livery && !A[LIV].p && vm) tf(vm, v.P[0], v.P[1], v.P[2], v.L);
    } }
}

// ---- a livery layer over a triangle: 0 paints nothing, 1 one colour (c, k), 2 varies
static double mn3(double a, double b, double c) { return lo(lo(a, b), c); } static double mx3(double a, double b, double c) { return hi(hi(a, b), c); }
static double triN(const V* S, u32 a, u32 b, u32 c, double* n);
// a triangle in the livery's frame as the layers ask of it: its corners and their box, as they are and with x folded
struct Tri { double q[2][3][3], L[2][3], H[2][3], n[3]; bool strad, norm; };
static void triOf(const V* S, u32 a, u32 b, u32 c, Tri& T) {
  const double* P[3] = { S[a].L, S[b].L, S[c].L }; for (int i = 0; i < 3; i++) for (int k = 0; k < 3; k++) { T.q[0][i][k] = P[i][k]; T.q[1][i][k] = k ? P[i][k] : ab(P[i][k]); }
  for (int k = 0; k < 3; k++) { T.L[0][k] = mn3(P[0][k], P[1][k], P[2][k]); T.H[0][k] = mx3(P[0][k], P[1][k], P[2][k]); if (k) { T.L[1][k] = T.L[0][k]; T.H[1][k] = T.H[0][k]; } }
  T.L[1][0] = mn3(T.q[1][0][0], T.q[1][1][0], T.q[1][2][0]); T.H[1][0] = mx3(T.q[1][0][0], T.q[1][1][0], T.q[1][2][0]); T.strad = T.H[0][0] > 0 && T.L[0][0] < 0; T.norm = false;
}
static int overTri(const Layer& l, Tri& T, const V* S, u32 t0, u32 t1, u32 t2, double* oc, double* ok) {
  const int fold = l.fl & 1; const double (*q)[3] = T.q[fold], *L = T.L[fold], *H = T.H[fold];
  for (int k = 0; k < 3; k++) if (H[k] < l.lo[k] || L[k] > l.hi[k]) return 0;
  if (fold && T.strad) return 2;
  for (int k = 0; k < 3; k++) if (L[k] < l.lo[k] || H[k] > l.hi[k]) return 2;
  const double *A = l.A, *B = l.B; int proj = l.proj;
  if (l.type == 1) {
    double g = hyp3(A[0], A[1], A[2]), v[3]; for (int i = 0; i < 3; i++) v[i] = q[i][0] * A[0] + q[i][1] * A[1] + q[i][2] * A[2] + A[3];
    double wave = ab(l.t0[3]), w = B[3] + 1e-4 * g + EPS, a = mn3(v[0], v[1], v[2]) - wave, b = mx3(v[0], v[1], v[2]) + wave;
    if (B[2] > 0) { double p = B[2]; if (b - a >= p * 0.5) return 2; double s = p * fl(a / p); a -= s; b -= s; if (b >= p - w || a <= w) return 2; }
    for (int e = 0; e < 2; e++) if (a <= B[e] + w && b >= B[e] - w) return 2;
    double m = (a + b) / 2; if (!(m >= B[0] && m <= B[1])) return 0;
    for (int k = 0; k < 3; k++) oc[k] = l.t1[k]; *ok = lo(1, hi(0, l.t1[3])); return 1;
  }
  if (l.type == 2) {
    if (proj == 3) return 2; double c[3][2]; int a0 = proj == 0 ? 2 : 0, a1 = proj == 1 ? 2 : 1;
    for (int i = 0; i < 3; i++) { c[i][0] = fl((q[i][a0] - A[1]) / A[0]); c[i][1] = fl((q[i][a1] - A[2]) / A[0]); if (c[i][0] != c[0][0] || c[i][1] != c[0][1]) return 2; }
    double s = c[0][0] + c[0][1], par = s - 2 * fl(s / 2); const double* t = par < 0.5 ? l.t1 : B; for (int k = 0; k < 3; k++) oc[k] = t[k]; *ok = lo(1, hi(0, l.t1[3])); return 1;
  }
  if (l.type == 3) {
    double u0 = (L[2] - A[0]) / A[1], u1 = (H[2] - A[0]) / A[1], w0 = proj == 0 ? (L[1] - A[2]) / A[3] : L[0] / A[3], w1 = proj == 0 ? (H[1] - A[2]) / A[3] : H[0] / A[3];
    return hi(u0, u1) > -0.03 && lo(u0, u1) < 1.01 && hi(w0, w1) > -1.16 && lo(w0, w1) < 1.16 ? 2 : 0;
  }
  if (l.type == 4) {
    if (!T.norm) { T.norm = true; triN(S, t0, t1, t2, T.n); } const double* n = T.n;
    if (ab(proj == 0 ? n[0] : proj == 1 ? n[1] : n[2]) <= 0.15 - 1e-3) return 0;
    int a0 = proj == 0 ? 2 : 0, a1 = proj == 1 ? 2 : 1; double h0 = ab(A[2]) / 2, h1 = ab(A[3]) / 2;
    return H[a0] >= A[0] - h0 - EPS && L[a0] <= A[0] + h0 + EPS && H[a1] >= A[1] - h1 - EPS && L[a1] <= A[1] + h1 + EPS ? 2 : 0;
  }
  return 0;
}
static double triN(const V* S, u32 a, u32 b, u32 c, double* n) {
  const double *A = S[a].L, *B = S[b].L, *C = S[c].L; double ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
  double x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, s = hyp3(x, y, z), d = s ? s : 1; if (n) { n[0] = x / d; n[1] = y / d; n[2] = z / d; } return s / 2;
}
static inline double grey(const V& v) { return ab(v.C[0] - v.C[1]) < 1e-3 && ab(v.C[0] - v.C[2]) < 1e-3 ? v.C[0] : -1; }

static Cls classify(const Job& J, const Layer* Ls, const V* S, u32 a, u32 b, u32 c) {
  Cls p; for (int k = 0; k < 3; k++) { p.c[k] = J.dif[k]; p.r[k] = 0; } p.nr = p.fall = p.many = 0; int rows = 0;
  int m = Ls ? S[a].mask : 0;
  if (m) { Tri T; triOf(S, a, b, c, T);
    for (int i = 0; i < J.nLay; i++) { if (!(m & (1u << (i & 31)))) continue; double q[3], k = 0; int s = overTri(Ls[i], T, S, a, b, c, q, &k); if (!s) continue;
      if (s == 1 && k >= 1 - EPS) { for (int e = 0; e < 3; e++) p.c[e] = q[e]; rows = 0; continue; }
      if (s == 1 && !rows) { for (int e = 0; e < 3; e++) p.c[e] = p.c[e] + (q[e] - p.c[e]) * k; continue; }
      if (rows < 3) p.r[rows] = i; rows++; } }
  p.plain = !rows; p.nr = rows > 3 ? 4 : rows;
  if (rows) { if (grey(S[a]) < 0 || grey(S[b]) < 0 || grey(S[c]) < 0) p.fall = 1; else if (rows > 3) p.fall = p.many = 1; }
  if (J.cab && (S[a].cab || S[b].cab || S[c].cab)) { p.fall = 1; p.many = 0; }
  return p;
}

// ---- subdivision
static i64 ek(const V* S, u32 a, u32 b) { i64 x = S[a].pid, y = S[b].pid; return x < y ? x * 67108864 + y : y * 67108864 + x; }
static int posIds(Vec<V>& S) { // (one id a distinct position: both sides of a seam are one)
  u32 m = 16; while (m < (u32)S.n * 2) m *= 2; i32* t = anew<i32>(m); memset(t, 0xff, m * 4); int n = 0;
  for (int i = 0; i < S.n; i++) { const double* p = S[i].P; float f[3] = { (float)(p[0] + 0.0), (float)(p[1] + 0.0), (float)(p[2] + 0.0) }; u32 b[3]; memcpy(b, f, 12); u32 h = b[0] * 0x9E3779B1u ^ b[1] * 0x85EBCA77u ^ b[2] * 0xC2B2AE3Du; h ^= h >> 15; h &= m - 1;
    while (t[h] >= 0) { const double* q = S[t[h]].P; if (q[0] == p[0] && q[1] == p[1] && q[2] == p[2]) break; h = (h + 1) & (m - 1); }
    if (t[h] < 0) { t[h] = i; S[i].pid = n++; } else S[i].pid = S[t[h]].pid; }
  return n;
}
struct Sub { Vec<u32> t; Vec<i32> par, own; };
static u32 mid(Vec<V>& S, IMap& mids, IMap& pidOf, int& pidN, u32 a, u32 b) {
  i64 k = a < b ? (i64)a * 67108864 + b : (i64)b * 67108864 + a; int m = mids.get(k); if (m >= 0) return m;
  i64 e = ek(S.p, a, b); int q = pidOf.get(e); if (q < 0) { q = pidN++; pidOf.set(e, q); }
  m = S.n; S.need(m + 1); S.n++; const V &A = S[a], &B = S[b]; V& v = S[m]; auto av = [](double* o, const double* x, const double* y, int n) { for (int c = 0; c < n; c++) o[c] = (x[c] + y[c]) * 0.5; };
  av(v.P, A.P, B.P, 3); av(v.L, A.L, B.L, 3); av(v.C, A.C, B.C, 3); av(v.T, A.T, B.T, 2); av(v.R, A.R, B.R, 2); av(v.T2, A.T2, B.T2, 2);
  double x = A.N[0] + B.N[0], y = A.N[1] + B.N[1], z = A.N[2] + B.N[2], h = hyp3(x, y, z), s = 1 / (h ? h : 1); v.N[0] = x * s; v.N[1] = y * s; v.N[2] = z * s;
  v.pid = q; v.part = A.part; v.mask = A.mask; v.cab = A.cab ? A.cab : B.cab; mids.set(k, m); return m;
}
template <class F> static bool subdivide(Vec<V>& S, const u32* t, int nt, F mark, double min, IMap& pidOf, int& pidN, Sub& O) {
  IMap M; M.init(64); int live = 0;
  auto len = [&](u32 a, u32 b) { const double *p = S[a].P, *q = S[b].P; return hyp3(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  for (int i = 0; i < nt; i++) { if (mark(i) != 1) continue; for (int e = 0; e < 3; e++) { u32 a = t[i * 3 + e], b = t[i * 3 + (e + 1) % 3]; if (len(a, b) > min) { i64 k = ek(S.p, a, b); if (M.get(k) != 1) { M.set(k, 1); live++; } } } }
  if (live) for (int i = 0; i < nt; i++) { if (mark(i) != 2) continue; for (int e = 0; e < 3; e++) { i64 k = ek(S.p, t[i * 3 + e], t[i * 3 + (e + 1) % 3]); if (M.get(k) == 1) { M.set(k, 0); live--; } } } // (a fallback triangle keeps its edges whole)
  if (!live) return false;
  IMap mids; mids.init(live); O.t.need(nt * 3 + live * 6); O.par.need(nt + live * 2); O.own.need(nt + live * 2);
  auto tri = [&](u32 a, u32 b, u32 c, int par, int own) { u32* o = O.t.add(3); o[0] = a; o[1] = b; o[2] = c; O.par.push(par); O.own.push(own); };
  for (int i = 0; i < nt; i++) {
    u32 v[3] = { t[i * 3], t[i * 3 + 1], t[i * 3 + 2] }; bool e[3]; int n = 0; for (int k = 0; k < 3; k++) n += e[k] = M.get(ek(S.p, v[k], v[(k + 1) % 3])) == 1;
    if (!n) { tri(v[0], v[1], v[2], i, i); continue; }
    if (n == 3) { u32 m0 = mid(S, mids, pidOf, pidN, v[0], v[1]), m1 = mid(S, mids, pidOf, pidN, v[1], v[2]), m2 = mid(S, mids, pidOf, pidN, v[2], v[0]); tri(v[0], m0, m2, -1, i); tri(m0, v[1], m1, -1, i); tri(m2, m1, v[2], -1, i); tri(m0, m1, m2, -1, i); continue; }
    if (n == 1) { int k = e[0] ? 0 : e[1] ? 1 : 2; u32 a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], m = mid(S, mids, pidOf, pidN, a, b); tri(a, m, c, -1, i); tri(m, b, c, -1, i); continue; }
    int k = !e[0] ? 0 : !e[1] ? 1 : 2; u32 a = v[(k + 1) % 3], b = v[(k + 2) % 3], c = v[k], m1 = mid(S, mids, pidOf, pidN, a, b), m2 = mid(S, mids, pidOf, pidN, b, c); tri(m1, b, m2, -1, i); tri(a, m1, m2, -1, i); tri(a, m2, c, -1, i); // (marked: a-b and b-c)
  }
  return true;
}

// ---- the lean vertices
struct Put { double c[3]; i32 rw, o, next; };
struct Writer {
  const Job& J; const V* S; Vec<Put> P; i32 *plain, *edge; Vec<float> pos, uv, uv2, cu; Vec<double> N; int n = 0; // (N: the normals, turned into tangents at the end)
  Writer(const Job& j, const V* s, int nv) : J(j), S(s) { plain = anew<i32>(nv); edge = anew<i32>(nv); memset(plain, 0xff, nv * 4); memset(edge, 0xff, nv * 4); P.need(nv + 16); pos.need(nv * 3); uv.need(nv * 2); cu.need(nv * 12); N.need(nv * 3); }
  int put(u32 i, const double* c, double packed) {
    const V& v = S[i]; float* p = pos.add(3); for (int k = 0; k < 3; k++) p[k] = (float)v.P[k]; double* m = N.add(3); for (int k = 0; k < 3; k++) m[k] = v.N[k]; float* t = uv.add(2); t[0] = (float)v.T[0]; t[1] = (float)v.T[1]; if (J.win) { t = uv2.add(2); t[0] = (float)v.T2[0]; t[1] = (float)v.T2[1]; }
    float* q = cu.add(12); q[0] = (float)c[0]; q[1] = (float)c[1]; q[2] = (float)c[2]; q[3] = v.part; q[4] = (float)v.R[0]; q[5] = (float)v.R[1]; q[6] = (float)J.cc; q[7] = (float)J.w; for (int k = 0; k < 3; k++) q[8 + k] = (float)v.L[k]; q[11] = (float)packed; return n++;
  }
  int at(i32* head, u32 i, const double* c, int rw) { for (int e = head[i]; e >= 0; e = P[e].next) { const Put& q = P[e]; if (q.rw == rw && q.c[0] == c[0] && q.c[1] == c[1] && q.c[2] == c[2]) return q.o; } return -1; }
  int keep(i32* head, u32 i, const double* c, int rw, int o) { Put q; for (int k = 0; k < 3; k++) q.c[k] = c[k]; q.rw = rw; q.o = o; q.next = head[i]; head[i] = P.n; P.push(q); return o; }
  int plainV(u32 i, const double* c) { int o = at(plain, i, c, 0); if (o >= 0) return o; const double* C = S[i].C; double d[3] = { c[0] * C[0], c[1] * C[1], c[2] * C[2] }; return keep(plain, i, c, 0, put(i, d, 128 * 32768)); }
  int edgeV(u32 i, const Cls& p, int nr) { int a = p.r[0], b = nr > 1 ? p.r[1] : a, d = nr > 2 ? p.r[2] : b, rw = a + 32 * b + 1024 * d, o = at(edge, i, p.c, rw); if (o >= 0) return o; return keep(edge, i, p.c, rw, put(i, p.c, rw + lo(255, jround(grey(S[i]) * 128)) * 32768)); }
};
static void emit(const Job& J, Writer& W, const V* S, const u32* t, int nt, const Cls* cls, const i32* rg, bool area, int n0, Out* O, int at) {
  Vec<i32> R[5]; i32* run = rg ? azero<i32>(5 * J.nr) : 0; double* L = 0; (void)L;
  for (int i = 0; i < nt; i++) {
    u32 a = t[i * 3], b = t[i * 3 + 1], c = t[i * 3 + 2]; const Cls& p = cls[i]; double ar = area ? triN(S, a, b, c, 0) : 0; bool fall = p.fall, trim = false;
    if (fall && p.many && ((int)a >= n0 || (int)b >= n0 || (int)c >= n0)) { fall = false; trim = true; if (area) { O->trim++; O->trimArea += ar; } } // (split already: its first 3 layers)
    int nr = trim ? 3 : p.nr, k = fall ? 4 : p.plain ? 0 : nr; if (run) run[k * J.nr + rg[i]]++;
    i32 o[3];
    if (fall) { o[0] = a; o[1] = b; o[2] = c; if (area) O->fall++; }
    else if (p.plain) { o[0] = W.plainV(a, p.c); o[1] = W.plainV(b, p.c); o[2] = W.plainV(c, p.c); if (area && S[a].mask) O->plainArea += ar; }
    else { o[0] = W.edgeV(a, p, nr); o[1] = W.edgeV(b, p, nr); o[2] = W.edgeV(c, p, nr); if (area) O->edgeArea += ar; }
    i32* q = R[k].add(3); q[0] = o[0]; q[1] = o[1]; q[2] = o[2];
  }
  for (int k = 0; k < 5; k++) { O->L[at + k] = R[k].p; O->nL[at + k] = R[k].n; } if (at) O->runL = run; else O->runF = run;
}
static i32* rangesOf(const i32* counts, int nr, int nt) { if (!counts) return 0; i32* g = anew<i32>(nt); int o = 0; for (int k = 0; k < nr; k++) for (int j = 0; j < counts[k] && o < nt; j++) g[o++] = k; return g; }
static inline i16 q16(double v) { return (i16)jround(v * 32767); }

// two normals' tangents, whole numbers: a quarter turn about x (0, 0, 1 turned onto it); its length as Math.hypot(-ny, nx, 0, 1 + nz) has it
typedef double d2 __attribute__((vector_size(16)));
static inline d2 dmax(d2 a, d2 b) { return __builtin_wasm_pmax_f64x2(a, b); }
static inline void tan2(const double* n, i16* o) {
  if (n[2] < -0.99999 || n[5] < -0.99999) { for (int e = 0; e < 2; e++, n += 3, o += 4) { double x = 1, y = 0, z = 0, w = 0; if (!(n[2] < -0.99999)) { x = -n[1]; y = n[0]; w = 1 + n[2]; double v[4] = { x, y, z, w }, s = 1 / hyp(v, 4); x *= s; y *= s; z *= s; w *= s; } o[0] = q16(x); o[1] = q16(y); o[2] = q16(z); o[3] = q16(w); } return; }
  d2 x = { -n[1], -n[4] }, y = { n[0], n[3] }, w = d2{ n[2], n[5] } + 1.0, ax = __builtin_wasm_abs_f64x2(x), ay = __builtin_wasm_abs_f64x2(y), m = dmax(dmax(ax, ay), w), sum = {}, comp = {};
  auto add = [&](d2 v) { const d2 q = v / m, u = q * q - comp, t = sum + u; comp = (t - sum) - u; sum = t; };
  add(ax); add(ay); { const d2 u = -comp, t = sum + u; comp = (t - sum) - u; sum = t; } add(w);
  const d2 s = 1.0 / (__builtin_wasm_sqrt_f64x2(sum) * m); auto q = [](d2 v) { return __builtin_wasm_floor_f64x2(v * 32767.0 + 0.5); };
  x = q(x * s); y = q(y * s); w = q(w * s); for (int e = 0; e < 2; e++) { o[e * 4] = (i16)(i32)x[e]; o[e * 4 + 1] = (i16)(i32)y[e]; o[e * 4 + 2] = 0; o[e * 4 + 3] = (i16)(i32)w[e]; }
}

EX(paintJob) Job* paintJob() { areset(); return azero<Job>(1); } // (first: the arrays after it go in the arena, then bake)
EX(paint) Out* paint(Job* Jp) {
  ready(*Jp); const Job& J = *Jp; Vec<V> S; source(J, S); int n0 = S.n; Out* O = azero<Out>(1); Layer* Ls = 0;
  if (J.lay) { Ls = anew<Layer>(J.nLay); for (int i = 0; i < J.nLay; i++) { const float* f = J.lay + i * 24; double* d = Ls[i].t0; for (int k = 0; k < 24; k++) d[k] = f[k]; Ls[i].type = (i32)jround(Ls[i].t0[0]); Ls[i].fl = (i32)jround(Ls[i].t0[1]); Ls[i].proj = (i32)jround(Ls[i].t0[2]); } }
  const u32* t = J.full; int nt = J.nf / 3; O->srcTris = nt; Cls* cls = anew<Cls>(nt); for (int i = 0; i < nt; i++) cls[i] = classify(J, Ls, S.p, t[i * 3], t[i * 3 + 1], t[i * 3 + 2]);
  i32* rg = J.runs ? rangesOf(J.cf, J.nr, nt) : 0; bool go = false;
  if (Ls && J.sub + J.many > 0) for (int i = 0; i < nt && !go; i++) go = !cls[i].plain && (!cls[i].fall || (cls[i].many && J.many));
  if (go) { int pidN = posIds(S); IMap pidOf; pidOf.init(64);
    for (int lv = 0; lv < J.sub + J.many; lv++) {
      bool first = lv < J.sub, any = first; for (int i = 0; i < nt && !any; i++) any = cls[i].many; if (!any) break;
      Sub N; if (!subdivide(S, t, nt, [&](int i) { const Cls& p = cls[i]; return first ? (p.fall && (!p.many || !J.many) ? 2 : p.plain ? 0 : 1) : p.many ? 1 : p.fall ? 2 : 0; }, J.subMin, pidOf, pidN, N)) { if (first) continue; break; }
      int m = N.t.n / 3; Cls* c2 = anew<Cls>(m); for (int i = 0; i < m; i++) c2[i] = N.par[i] >= 0 ? cls[N.par[i]] : classify(J, Ls, S.p, N.t[i * 3], N.t[i * 3 + 1], N.t[i * 3 + 2]);
      if (rg) { i32* g = anew<i32>(m); for (int i = 0; i < m; i++) g[i] = rg[N.own[i]]; rg = g; } cls = c2; t = N.t.p; nt = m;
    } }
  O->tris = nt; O->n0 = n0; Writer W(J, S.p, S.n); emit(J, W, S.p, t, nt, cls, rg, true, n0, O, 0);
  if (J.lod) { int m = J.nl / 3; Cls* c = anew<Cls>(m); for (int i = 0; i < m; i++) c[i] = classify(J, Ls, S.p, J.lod[i * 3], J.lod[i * 3 + 1], J.lod[i * 3 + 2]); emit(J, W, S.p, J.lod, m, c, J.runs && J.cl ? rangesOf(J.cl, J.nr, m) : 0, false, n0, O, 5); }
  { const u32* L[8]; i32 n[8], at[8]; for (int k = 0; k < 8; k++) { const int q = k < 4 ? k : k + 1; L[k] = (const u32*)O->L[q]; n[k] = O->nL[q]; } O->ix = joined(L, n, 8, W.n, at, O->nix); for (int k = 0; k < 8; k++) O->at[k < 4 ? k : k + 1] = at[k]; }
  O->n = W.n; O->pos = W.pos.p; O->uv = W.uv.p; O->uv2 = J.win ? W.uv2.p : 0; O->cu = W.cu.p; O->tan = anew<i16>(W.n * 4);
  int i = 0; for (; i + 1 < W.n; i += 2) tan2(W.N.p + i * 3, O->tan + i * 4); if (i < W.n) { double n[6]; i16 o[8]; memcpy(n, W.N.p + i * 3, 24); memcpy(n + 3, n, 24); tan2(n, o); memcpy(O->tan + i * 4, o, 8); }
  return O;
}

// ---- today's layout (vehicle.js layout): a vertex's position, tangent, uvs and five vec4s. partK: the material's; vm: a livery's frames
// (compact: only the vertices its lists use, in the order they do)
struct LOut { i32 n; float* pos; i16* tan; float *uv0, *uv1, *cu; void* ix; i32 nix, at[2]; };
EX(lay) LOut* lay(Job* Jp, double partK, int liv) {
  ready(*Jp); const Job& J = *Jp; const Attr* A = J.a; int n = 0; for (int k = 0; k < J.nr; k++) n += J.rg[k].vc;
  i32 *own = anew<i32>(n + 1), *from = anew<i32>(n + 1), *was = anew<i32>(n + 1); for (int o = 0; o < n; o++) was[o] = o; for (int k = 0, o = 0; k < J.nr; k++) for (int j = 0; j < J.rg[k].vc; j++, o++) { own[o] = k; from[o] = J.rg[k].vs + j; }
  const u32* L[2] = { J.only ? J.only : J.full, J.only ? J.only + J.n0 : J.lod }; i32 nL[2] = { J.only ? J.n0 : J.nf, J.only ? J.n1 : J.nl };
  if (J.compact) { i32 *to = anew<i32>(n + 1), *o2 = anew<i32>(n + 1), *f2 = anew<i32>(n + 1), *w2 = anew<i32>(n + 1); memset(to, 0xff, n * 4); int m = 0;
    for (int q = 0; q < 2; q++) { u32* l = anew<u32>(nL[q] + 1); for (int i = 0; i < nL[q]; i++) { const u32 v = L[q][i]; if (to[v] < 0) { to[v] = m; w2[m] = v; o2[m] = own[v]; f2[m++] = from[v]; } l[i] = to[v]; } L[q] = l; } own = o2; from = f2; was = w2; n = m; }
  LOut* O = anew<LOut>(1); O->n = n; O->ix = joined(L, nL, 2, n, O->at, O->nix); O->pos = anew<float>(n * 3); O->tan = anew<i16>(n * 4); O->uv0 = azero<float>(n * 2); O->uv1 = azero<float>(n * 2); O->cu = azero<float>(n * 20); const Attr& U1 = A[UV1].p ? A[UV1] : A[UV];
  auto g = [&](int a, u32 i, int k, double d) { return A[a].p && k < A[a].w ? rd(A[a], i, k) : d; };
  for (int o = 0; o < n; o++) {
    const int ri = own[o]; const u32 i = from[o]; double P[3], N[3] = { 0, 0, 1 }; for (int c = 0; c < 3; c++) { P[c] = rd(A[POS], i, c); O->pos[o * 3 + c] = (float)P[c]; } if (A[NOR].p) { for (int c = 0; c < 3; c++) N[c] = rd(A[NOR], i, c); norm3(N); }
    double x = 1, y = 0, w = 0; if (!(N[2] < -0.99999)) { x = -N[1]; y = N[0]; w = N[2] + 1; double l = 1 / sq(x * x + y * y + 0 + w * w); x *= l; y *= l; w *= l; }
    i16* t = O->tan + o * 4; t[0] = q16(x); t[1] = q16(y); t[2] = 0; t[3] = q16(w);
    for (int c = 0; c < 2; c++) { if (A[UV].p) O->uv0[o * 2 + c] = (float)rd(A[UV], i, c); if (U1.p) O->uv1[o * 2 + c] = (float)rd(U1, i, c); }
    float* q = O->cu + o * 20; double k = J.light ? J.light[was[o]] : 1; for (int c = 0; c < 3; c++) { q[c] = (float)g(COL, i, c, 1); if (J.light) q[c] = (float)(q[c] * k); } q[3] = J.rg[ri].part;
    q[4] = A[RM].p ? (float)rd(A[RM], i, 0) : -1; q[5] = A[RM].p ? (float)rd(A[RM], i, 1) : 0; q[6] = (float)(A[MASK].p ? rd(A[MASK], i, 0) : partK);
    q[8] = (float)g(CABL, i, 0, 1); q[9] = (float)g(CABL, i, 1, 0); q[10] = (float)g(CABL, i, 2, 1); q[11] = (float)g(CABL, i, 3, 0); q[12] = (float)g(CABS, i, 0, 1); for (int c = 1; c < 4; c++) q[12 + c] = (float)g(CABS, i, c, 0);
    if (!liv) for (int c = 0; c < 3; c++) q[16 + c] = O->pos[o * 3 + c]; else if (A[LIV].p) for (int c = 0; c < 3; c++) q[16 + c] = (float)rd(A[LIV], i, c); else if (J.liv) { double l[3]; tf(J.liv + ri * 16, O->pos[o * 3], O->pos[o * 3 + 1], O->pos[o * 3 + 2], l); for (int c = 0; c < 3; c++) q[16 + c] = (float)l[c]; }
  }
  return O;
}

// ---- pieces gathered (src/gather.js): shapes joined into one set of arrays, each placed, turned, mirrored, doubled or thinned out as it goes, an
// attribute a pass, from where it lies to where it stays. What one lacks, or has the same all over (its colour), comes as four numbers.
enum { TWO = 1, TURN = 2, MIRROR = 4, THIN = 8 }; // (two: once more, facing the other way; turn: the winding reversed; mirror: x negated; thin: only the vertices its corners use)
struct Piece { const void* ix; i32 w, ni, nv, how; const double *M, *N; i32 vs, is, kept; u32 *pick, *to; }; // (M: its place, or none, N: its normals'; the rest is found here)
struct Strand { Attr a; float c[4]; };
struct Gathered { i32 nv, ni; void* ix; };
template <class I, class O> static void corners(const Piece& q, const I* ix, O* o) {
  const bool turn = q.how & TURN; const u32 at = q.vs; const auto v = [&](int k) { const u32 i = ix ? ix[k] : k; return (O)(at + (q.to ? q.to[i] : i)); }; o += q.is; int k = 0;
  for (; k + 2 < q.ni; k += 3) { o[k] = v(k); o[k + 1] = v(k + (turn ? 2 : 1)); o[k + 2] = v(k + (turn ? 1 : 2)); } for (; k < q.ni; k++) o[k] = v(k);
  if (q.how & TWO) { O* d = o + q.ni; for (k = 0; k + 2 < q.ni; k += 3) { d[k] = o[k] + q.kept; d[k + 1] = o[k + 2] + q.kept; d[k + 2] = o[k + 1] + q.kept; } for (; k < q.ni; k++) d[k] = o[k] + q.kept; }
}
EX(gather) Gathered* gather(Piece* P, int np) {
  Gathered* g = anew<Gathered>(1); g->nv = g->ni = 0;
  for (int i = 0; i < np; i++) { Piece& q = P[i]; q.kept = q.nv; q.pick = q.to = 0; const int t = q.how & TWO ? 2 : 1;
    if (q.how & THIN && q.ix) { q.to = azero<u32>(q.nv + 1); for (int k = 0; k < q.ni; k++) q.to[q.w == 2 ? ((const u16*)q.ix)[k] : ((const u32*)q.ix)[k]] = 1;
      q.pick = anew<u32>(q.nv + 1); q.kept = 0; for (int v = 0; v < q.nv; v++) if (q.to[v]) { q.to[v] = q.kept; q.pick[q.kept++] = v; } }
    q.vs = g->nv; q.is = g->ni; g->nv += q.kept * t; g->ni += q.ni * t; }
  const bool big = g->nv > 65535; g->ix = halloc(g->ni * (big ? 4 : 2));
  for (int i = 0; i < np; i++) { const Piece& q = P[i]; const auto go = [&](auto* o) { if (!q.ix || q.w == 2) corners(q, (const u16*)q.ix, o); else corners(q, (const u32*)q.ix, o); }; if (big) go((u32*)g->ix); else go((u16*)g->ix); }
  return g;
}
// one placed: its points, or its normals (one with no length: straight out from its shape's middle)
static void placed(const Piece& q, const Strand& s, const Strand* at, float* o) {
  const double *M = at ? q.N : q.M; const int z = at ? 3 : 4; const d2 X = {M[0], M[1]}, Y = {M[z], M[z + 1]}, Z = {M[z * 2], M[z * 2 + 1]}, T = at ? d2{0, 0} : d2{M[12], M[13]}; const double Xz = M[2], Yz = M[z + 2], Zz = M[z * 2 + 2], Tz = at ? 0 : M[14];
  const float* F = s.a.type || s.a.w != 3 ? 0 : (const float*)s.a.p; double mid[3]; bool got = false;
  for (int k = 0; k < q.kept; k++, o += 3) { const u32 i = q.pick ? q.pick[k] : k; double x, y, w; if (F) { x = F[i * 3]; y = F[i * 3 + 1]; w = F[i * 3 + 2]; } else { x = rd(s.a, i, 0); y = rd(s.a, i, 1); w = rd(s.a, i, 2); }
    if (at) { const double l = x * x + y * y + w * w; if (!(l > 1e-11 && l < __builtin_inf())) {
        if (!got) { got = true; for (int c = 0; c < 3; c++) { double a = __builtin_inf(), b = -__builtin_inf(); for (int v = 0; v < q.nv; v++) { const double e = rd(at->a, v, c); a = lo(a, e); b = hi(b, e); } mid[c] = (a + b) / 2; } }
        x = rd(at->a, i, 0) - mid[0]; y = rd(at->a, i, 1) - mid[1]; w = rd(at->a, i, 2) - mid[2]; if (x * x + y * y + w * w < 1e-12) { x = w = 0; y = 1; } } }
    d2 v = X * x + Y * y + Z * w + T; double r = Xz * x + Yz * y + Zz * w + Tz; if (at) { const double l = sq(v[0] * v[0] + v[1] * v[1] + r * r), h = 1 / (l ? l : 1); v = v * h; r *= h; }
    o[0] = (float)v[0]; o[1] = (float)v[1]; o[2] = (float)r; }
}
// an attribute of them all, z numbers of type T a vertex; kind: 1 points, 2 normals (at: the points), 3 the sun's way in a cabin (its second number, along x), else 0
template <class T> static T* strandOf(const Piece* P, int np, const Strand* S, const Strand* at, int nv, int z, int kind, int type, double top) {
  T* o = (T*)halloc(nv * z * sizeof(T));
  for (int i = 0; i < np; i++) { const Piece& q = P[i]; const Attr& a = S[i].a; T* d = o + q.vs * z; const int n = q.kept * z;
    if (!a.p) for (int k = 0; k < n; k++) d[k] = (T)(S[i].c[k % z] * top);
    else if (q.M && (kind == 1 || kind == 2)) placed(q, S[i], kind == 2 ? at + i : 0, (float*)d);
    else if (a.type == type && a.w == z) { const T* s = (const T*)a.p; if (!q.pick) memcpy(d, s, n * sizeof(T)); else for (int k = 0; k < q.kept; k++) for (int c = 0; c < z; c++) d[k * z + c] = s[q.pick[k] * z + c]; }
    else for (int k = 0; k < q.kept; k++) for (int c = 0; c < z; c++) d[k * z + c] = c < a.w ? (T)rd(a, q.pick ? q.pick[k] : k, c) : 0;
    if (q.how & MIRROR && kind) for (int k = kind == 3; k < n; k += z) d[k] = (T)-d[k];
    if (q.how & TWO) { memcpy(d + n, d, n * sizeof(T)); if (kind == 2) for (int k = n; k < n * 2; k++) d[k] = (T)-d[k]; } }
  return o;
}
EX(strand) void* strand(const Piece* P, int np, const Strand* S, const Strand* at, int nv, int z, int kind, int type, int norm) {
  switch (type) { case 0: return strandOf<float>(P, np, S, at, nv, z, kind, type, 1); case 1: return strandOf<u8>(P, np, S, at, nv, z, kind, type, norm ? 255 : 1); case 2: return strandOf<i8>(P, np, S, at, nv, z, kind, type, norm ? 127 : 1);
    case 3: return strandOf<u16>(P, np, S, at, nv, z, kind, type, norm ? 65535 : 1); default: return strandOf<i16>(P, np, S, at, nv, z, kind, type, norm ? 32767 : 1); }
}
// a palette's colours (maps of a few texels, read nearest, a triangle all on one: src/acBatch.js paletteOf) as the vertices' own: linear colour, roughness and metalness; none where a triangle spans two
struct Dyed { float *col, *rm; };
EX(palette) Dyed* palette(const Attr* uv, int nv, const void* ix, int w, int ni, const Texels* t, const double* lin, const double* m) {
  i32* at[3];
  for (int k = 0; k < 3; k++) { const Texels& p = t[k]; at[k] = 0; if (!p.d) continue; i32* a = at[k] = anew<i32>(nv + 1);
    for (int i = 0; i < nv; i++) { const double u = rd(*uv, i, 0), v = rd(*uv, i, 1); if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return 0; int x = (int)(u * p.W), y = (int)(v * p.H); if (x >= p.W) x = p.W - 1; if (y >= p.H) y = p.H - 1; a[i] = ((p.flip ? p.H - 1 - y : y) * p.W + x) * 4; }
    const auto v = [&](int c) { return a[!ix ? c : w == 2 ? ((const u16*)ix)[c] : ((const u32*)ix)[c]]; }; for (int c = 0; c + 2 < ni; c += 3) { const i32 e = v(c); if (e != v(c + 1) || e != v(c + 2)) return 0; } }
  Dyed* o = anew<Dyed>(1); o->col = (float*)halloc(nv * 12); o->rm = (float*)halloc(nv * 8);
  for (int i = 0; i < nv; i++) { for (int c = 0; c < 3; c++) { const int b = at[0] ? t[0].d[at[0][i] + c] : 0; o->col[i * 3 + c] = (float)(m[c] * (!at[0] ? 1 : t[0].srgb ? lin[b] : b / 255.0)); }
    o->rm[i * 2] = (float)(m[3] * (at[1] ? t[1].d[at[1][i] + 1] / 255.0 : 1)); o->rm[i * 2 + 1] = (float)(m[4] * (at[2] ? t[2].d[at[2][i] + 2] / 255.0 : 1)); } // (roughness from green, metalness from blue)
  return o;
}

// ---- a far stand-in's outline (src/farLod.js hull2): the convex hull, counter-clockwise, of n points (x, y) in a row, by Andrew's
// monotone chain; its corners' numbers in place of the points', how many
// (n triangles' area: floats P, 3 a vertex; ix: their corners, w bytes each, or none)
EX(area) double area(const float* P, const void* ix, int w, int n) {
  double s = 0; const u16* a = (const u16*)ix; const u32* b = (const u32*)ix;
  for (int k = 0; k < n * 3; k += 3) { const u32 h = !ix ? k : w == 2 ? a[k] : b[k], i = !ix ? k + 1 : w == 2 ? a[k + 1] : b[k + 1], l = !ix ? k + 2 : w == 2 ? a[k + 2] : b[k + 2]; const float *A = P + h * 3, *B = P + i * 3, *C = P + l * 3;
    const double jx = B[0], jy = B[1], jz = B[2], ax = A[0] - jx, ay = A[1] - jy, az = A[2] - jz, bx = C[0] - jx, by = C[1] - jy, bz = C[2] - jz, x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax; s += sq(x * x + y * y + z * z) * 0.5; }
  return s;
}
EX(outline) int outline(double* p, int n) {
  if (n < 1) return 0;
  struct Q { double x, y; }; Q *q = (Q*)p, *h = anew<Q>(2 * n + 2);
  if (n > 32) { // points well inside the eight furthest out can be no corner: left out before the sort
    double top[8]; Q e[8]; for (int k = 0; k < 8; k++) top[k] = -INF;
    for (int i = 0; i < n; i++) { const double x = q[i].x, y = q[i].y, s = x + y, d = x - y; const double v[4] = { x, s, y, -d }; for (int k = 0; k < 4; k++) { if (v[k] > top[k]) { top[k] = v[k]; e[k] = q[i]; } if (-v[k] > top[k + 4]) { top[k + 4] = -v[k]; e[k + 4] = q[i]; } } }
    const double far = hi(hi(ab(top[0]), ab(top[2])), hi(ab(top[4]), ab(top[6]))), eps = far * far * 1e-9; double A[8], B[8], C[8]; int ne = 0;
    for (int k = 0; k < 8; k++) { const Q a = e[k], b = e[(k + 1) & 7]; if (a.x == b.x && a.y == b.y) continue; A[ne] = a.y - b.y; B[ne] = b.x - a.x; C[ne] = -(A[ne] * a.x + B[ne] * a.y) - eps; ne++; }
    if (ne > 2) { int m = 0; for (int i = 0; i < n; i++) { bool in = true; for (int k = 0; k < ne && in; k++) in = A[k] * q[i].x + B[k] * q[i].y + C[k] > 0; if (!in) q[m++] = q[i]; } n = m; }
  }
  msort(q, n, [](const Q& a, const Q& b) { return a.x < b.x || (a.x == b.x && a.y < b.y); }); int m = 0;
  auto turn = [&](const Q& o, const Q& a, const Q& b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); };
  for (int i = 0; i < n; i++) { while (m >= 2 && turn(h[m - 2], h[m - 1], q[i]) <= 0) m--; h[m++] = q[i]; } const int lower = m - 1; Q* u = h + lower; int c = 0;
  for (int i = n - 1; i >= 0; i--) { while (c >= 2 && turn(u[c - 2], u[c - 1], q[i]) <= 0) c--; u[c++] = q[i]; } // (the rightmost starts it: over the lower chain's last)
  m = lower + c - 1; memcpy(q, h, m * sizeof(Q)); return m;
}

// ---- three's mergeVertices (src/mergeVerts.js): corners alike in every attribute, each number times mul plus add and cut to a
// whole number, made one vertex. n corners (ix: their vertices, or none), na attributes; out: each corner's new vertex, then
// each new vertex's first source; returns how many new vertices
static inline i32 cut32(double v) { if (v > -2147483648.0 && v < 2147483648.0) return (i32)v; if (!(v - v == 0)) return 0; v = __builtin_trunc(v); v -= __builtin_floor(v / 4294967296.0) * 4294967296.0; return (i32)(u32)v; } // (JavaScript's ~~)
EX(weld) int weld(const Attr* a, int na, const void* ix, int w, int n, int nv, double mul, double add, u32* out) {
  int st = 0; for (int k = 0; k < na; k++) st += a[k].w;
  // (a vertex used by many corners is keyed once: an index's vertices first, in the order the corners meet them)
  int m = 0; u32* seen = azero<u32>(nv + 1), *K = anew<u32>((ix ? (n < nv ? n : nv) : n) * st + 1), *src = anew<u32>(n + 1);
  int cap = 16; while (cap < n * 2) cap *= 2; i32* tab = anew<i32>(cap); memset(tab, 255, cap * 4); u32* keyOf = anew<u32>(n + 1); int nk = 0;
  for (int c = 0; c < n; c++) {
    u32 i = !ix ? c : w == 2 ? ((const u16*)ix)[c] : ((const u32*)ix)[c]; if (seen[i]) { out[c] = out[seen[i] - 1]; continue; } seen[i] = c + 1;
    u32* q = K + nk * st; int o = 0; for (int k = 0; k < na; k++) for (int e = 0; e < a[k].w; e++) q[o++] = (u32)cut32(rd(a[k], i, e) * mul + add);
    u32 h = 0x811c9dc5; for (int e = 0; e < st; e++) h = (h ^ q[e]) * 0x01000193; h ^= h >> 15; h *= 0x9E3779B1; h ^= h >> 13; u32 s = h & (cap - 1); int hit = -1;
    for (;; s = (s + 1) & (cap - 1)) { i32 t = tab[s]; if (t < 0) break; const u32* r = K + keyOf[t] * st; int e = 0; while (e < st && r[e] == q[e]) e++; if (e == st) { hit = t; break; } }
    if (hit < 0) { hit = m; keyOf[m] = nk++; src[m++] = i; tab[s] = hit; }
    out[c] = hit;
  }
  memcpy(out + n, src, m * 4); return m;
}

// ---- a sample of numbers (one in `step`) into two running hashes, each in ten-thousandths (src/cabinLight.js sigOf's add). ty: 0 f32, 1 u16, 2 u32
template <class T> static void sigIn(const T* p, int n, int step, u32* h) {
  u32 a = h[0], b = h[1]; for (int i = 0; i < n; i += step) { const double v = p[i] * 1e4; const u32 x = v == v && ab(v) < 9e18 ? (u32)(i64)jround(v) : 0; a = (a ^ x) * 16777619u; b = ((b ^ x) * 2246822519u) ^ (b >> 13); } h[0] = a; h[1] = b;
}
EX(sig) void sig(const void* p, int ty, int n, int step, u32* h) { if (!ty) sigIn((const float*)p, n, step, h); else if (ty == 1) sigIn((const u16*)p, n, step, h); else sigIn((const u32*)p, n, step, h); }

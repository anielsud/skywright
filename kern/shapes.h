// Boxes, tangents and footprint shapes, shared by the modules that need them (mesh.cpp hands them to JavaScript, city.cpp builds with
// them). Each gives what its JavaScript twin gives, bit for bit (tools/test/kern.js): the same operations in the same order on
// doubles. No -ffast-math.
#pragma once
#include "common.h"

// ---- boxes over a mesh: P int16 xyz, I its indices (w: 2 or 4 bytes each)
template <class T> static void boxI(const i16* P, const T* I, u32 n, double* o) {
  int x0 = 40000, y0 = x0, z0 = x0, x1 = -x0, y1 = -x0, z1 = -x0;
  for (u32 q = 0; q < n; q++) { const i16* p = P + (u32)I[q] * 3; int x = p[0], y = p[1], z = p[2];
    x0 = x < x0 ? x : x0; x1 = x > x1 ? x : x1; y0 = y < y0 ? y : y0; y1 = y > y1 ? y : y1; z0 = z < z0 ? z : z0; z1 = z > z1 ? z : z1; }
  if (!n) { o[0] = o[1] = o[2] = INF; o[3] = o[4] = o[5] = -INF; return; }
  o[0] = x0; o[1] = y0; o[2] = z0; o[3] = x1; o[4] = y1; o[5] = z1;
}
static void box_of(const i16* P, const void* I, int w, u32 s, u32 n, double* o) { if (w == 2) boxI(P, (const u16*)I + s, n, o); else boxI(P, (const u32*)I + s, n, o); }
static void pos_box(const i16* P, u32 n, double* o) {
  int a[6] = {40000, 40000, 40000, -40000, -40000, -40000};
  for (u32 v = 0; v < n; v++, P += 3) for (int k = 0; k < 3; k++) { int x = P[k]; a[k] = x < a[k] ? x : a[k]; a[k + 3] = x > a[k + 3] ? x : a[k + 3]; }
  for (int k = 0; k < 6; k++) o[k] = n ? (double)a[k] : k < 3 ? INF : -INF;
}
// occlusion.js binBounds: the triangles in k x k columns of the box by their first corner, each column's box (the empty
// ones left out); returns how many
template <class T> static int bins(const i16* P, const T* I, u32 n, int k, double* o) {
  double bx[6]; boxI(P, I, n, bx); const double x0 = bx[0], z0 = bx[2], sx = k / hi(1e-9, bx[3] - x0), sz = k / hi(1e-9, bx[5] - z0);
  static int B[16 * 16][6]; for (int b = 0; b < k * k; b++) for (int a = 0; a < 3; a++) { B[b][a] = 40000; B[b][a + 3] = -40000; }
  for (u32 q = 0; q + 2 < n; q += 3) {
    const i16* p = P + (u32)I[q] * 3; int i = (int)((p[0] - x0) * sx), j = (int)((p[2] - z0) * sz); if (i > k - 1) i = k - 1; if (j > k - 1) j = k - 1;
    int* b = B[i * k + j];
    for (int c = 0; c < 3; c++) { const i16* r = P + (u32)I[q + c] * 3; for (int a = 0; a < 3; a++) { int x = r[a]; if (x < b[a]) b[a] = x; if (x > b[a + 3]) b[a + 3] = x; } }
  }
  int m = 0; for (int b = 0; b < k * k; b++) if (B[b][0] <= B[b][3]) { for (int a = 0; a < 6; a++) o[m * 6 + a] = B[b][a]; m++; }
  return m;
}
static int bin_bounds(const i16* P, const void* I, int w, u32 s, u32 n, int k, double* o) { return w == 2 ? bins(P, (const u16*)I + s, n, k, o) : bins(P, (const u32*)I + s, n, k, o); }
// each of nb buildings' box over two runs of the list from s (R: [start, count, start, count] each): o 6 a building
template <class T> static void parts(const i16* P, const T* I, const u32* R, u32 nb, double* o) {
  double b[6]; for (u32 k = 0; k < nb; k++, R += 4, o += 6) { boxI(P, I + R[0], R[1], o); boxI(P, I + R[2], R[3], b); for (int a = 0; a < 3; a++) { o[a] = lo(o[a], b[a]); o[a + 3] = hi(o[a + 3], b[a + 3]); } }
}
static void part_boxes(const i16* P, const void* I, int w, u32 s, const u32* R, u32 nb, double* o) { if (w == 2) parts(P, (const u16*)I + s, R, nb, o); else parts(P, (const u32*)I + s, R, nb, o); }
// each building's lowest and highest vertex over two runs (R as above): o 2 a building (none: 0xffffffff, 0)
template <class T> static void span(const T* I, const u32* R, u32 nb, u32* o) {
  for (u32 k = 0; k < nb; k++, R += 4, o += 2) { u32 a = 0xffffffffu, b = 0; for (int q = 0; q < 4; q += 2) { const T* p = I + R[q]; for (u32 i = 0; i < R[q + 1]; i++) { u32 v = p[i]; a = v < a ? v : a; b = v > b ? v : b; } } o[0] = a; o[1] = b; }
}
static void spans_of(const void* I, int w, const u32* R, u32 nb, u32* o) { if (w == 2) span((const u16*)I, R, nb, o); else span((const u32*)I, R, nb, o); }

// ---- src/gfx/quats.js, int8 to int8: the tangent quaternion of each normal (neighbours mostly share theirs)
static inline i8 rnd(double x) { return (i8)(int)__builtin_floor(x + 0.5); }
static void quats_8(const i8* N, u32 n, i8* o) {
  for (u32 v = 0; v < n; v++, N += 3, o += 4) {
    if (v && N[0] == N[-3] && N[1] == N[-2] && N[2] == N[-1]) { *(u32*)o = *(u32*)(o - 4); continue; }
    double a[3] = {(double)N[0], (double)N[1], (double)N[2]}, l = hyp(a, 3); if (l == 0) l = 1;
    double x = a[0] / l, y = a[1] / l, z = a[2] / l;
    if (z < -0.99999) { o[0] = 127; o[1] = o[2] = o[3] = 0; continue; }
    double s = __builtin_sqrt(2 + 2 * z); o[0] = rnd((-y / s) * 127); o[1] = rnd((x / s) * 127); o[2] = 0; o[3] = rnd(((1 + z) / s) * 127);
  }
}

// ---- cityBuild.js obb: P n points (x, z); o: cx, cz, ux, uz, hl, hw, ar; 0: none
static int obb_of(const double* P, int n, double* o) {
  int step = n / 24; if (step < 1) step = 1; int have = 0; double B[7] = {0};
  for (int k = 0; k < n; k += step) {
    const double *a = P + 2 * k, *c = P + 2 * ((k + 1) % n); double e[2] = {c[0] - a[0], c[1] - a[1]}, L = hyp(e, 2); if (L < 0.5) continue;
    double ux = e[0] / L, uz = e[1] / L, u0 = INF, u1 = -INF, v0 = INF, v1 = -INF;
    for (int i = 0; i < n; i++) { double x = P[2 * i], z = P[2 * i + 1], u = x * ux + z * uz, v = -x * uz + z * ux; u0 = lo(u0, u); u1 = hi(u1, u); v0 = lo(v0, v); v1 = hi(v1, v); }
    double ar = (u1 - u0) * (v1 - v0); if (!have || ar < B[0]) { have = 1; B[0] = ar; B[1] = ux; B[2] = uz; B[3] = u0; B[4] = u1; B[5] = v0; B[6] = v1; }
  }
  if (!have) return 0;
  double ux = B[1], uz = B[2], hl = (B[4] - B[3]) / 2, hw = (B[6] - B[5]) / 2, um = (B[3] + B[4]) / 2, vm = (B[5] + B[6]) / 2;
  o[0] = um * ux - vm * uz; o[1] = um * uz + vm * ux;
  if (hw > hl) { double t = hl; hl = hw; hw = t; t = ux; ux = -uz; uz = t; }
  o[2] = ux; o[3] = uz; o[4] = hl; o[5] = hw; o[6] = B[0]; return 1;
}

// ---- occlusion.js inscribedBox: R the rings' points (x, z), ring r's count C[r] (nr rings); f: cx, cz, ux, uz, hl, hw,
// shrink; X room for as many crossings as points; o: cx, cz, hl, hw; 0: none
static bool inR(const double* R, int n, double x, double z) {
  bool c = false; for (int i = 0, j = n - 1; i < n; j = i++) { const double *a = R + 2 * i, *b = R + 2 * j; if ((a[1] > z) != (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c;
}
static bool rectInside(const double* R, const int* C, int nr, double u0, double u1, double v0, double v1) {
  const double q[4][2] = {{u0, v0}, {u1, v0}, {u1, v1}, {u0, v1}};
  for (int k = 0; k < 4; k++) { const double* p = R; for (int r = 0; r < nr; p += 2 * C[r++]) if (inR(p, C[r], q[k][0], q[k][1]) != (r == 0)) return false; }
  const double* p = R;
  for (int r = 0; r < nr; p += 2 * C[r++]) for (int k = 0, n = C[r]; k < n; k++) {
    const double *a = p + 2 * k, *c = p + 2 * ((k + 1) % n); double dx = c[0] - a[0], dz = c[1] - a[1], t0 = 0, t1 = 1; bool ok = true;
    const double E[4][2] = {{-dx, a[0] - u0}, {dx, u1 - a[0]}, {-dz, a[1] - v0}, {dz, v1 - a[1]}};
    for (int e = 0; e < 4; e++) { double g = E[e][0], h = E[e][1]; if (g == 0) { if (h < 0) { ok = false; break; } continue; }
      double t = h / g; if (g < 0) { if (t > t1) { ok = false; break; } if (t > t0) t0 = t; } else { if (t < t0) { ok = false; break; } if (t < t1) t1 = t; } }
    if (ok && t0 <= t1) return false;
  }
  return true;
}
static int inscribed_in(double* R, const int* C, int nr, const double* f, double* X, double* o) {
  const double cx = f[0], cz = f[1], ux = f[2], uz = f[3], hl = f[4], hw = f[5], shrink = f[6];
  if (hw - shrink < 1.5) return 0;
  { int t = 0; for (int r = 0; r < nr; r++) t += C[r]; for (int i = 0; i < t; i++) { double x = R[2 * i], z = R[2 * i + 1]; R[2 * i] = (x - cx) * ux + (z - cz) * uz; R[2 * i + 1] = -(x - cx) * uz + (z - cz) * ux; } }
  if (nr == 1 && rectInside(R, C, nr, -hl + shrink, hl - shrink, -hw + shrink, hw - shrink)) { o[0] = cx; o[1] = cz; o[2] = hl - shrink; o[3] = hw - shrink; return 1; }
  const double cell = hi(hi(0.5, (2 * hl) / 32), (2 * hw) / 32); int nu = (int)__builtin_ceil((2 * hl) / cell), nv = (int)__builtin_ceil((2 * hw) / cell); if (nu < 1) nu = 1; if (nv < 1) nv = 1;
  int H[40] = {0}, st[41]; double best = 0; int bi0 = 0, bi1 = 0, bj0 = 0, bj1 = 0; const double cut = 2 * (shrink + cell);
  for (int j = 0; j < nv; j++) {
    const double v = -hw + (j + 0.5) * cell; int m = 0; const double* p = R;
    for (int r = 0; r < nr; p += 2 * C[r++]) for (int k = 0, n = C[r]; k < n; k++) {
      const double *a = p + 2 * k, *c = p + 2 * (k + 1 == n ? 0 : k + 1); if ((a[1] > v) == (c[1] > v)) continue;
      double x = a[0] + ((v - a[1]) * (c[0] - a[0])) / (c[1] - a[1]); int i = m++; while (i > 0 && X[i - 1] > x) { X[i] = X[i - 1]; i--; } X[i] = x; /* (kept sorted: a handful of crossings) */
    }
    int s = 0; for (int i = 0; i < nu; i++) { const double u = -hl + (i + 0.5) * cell; while (s < m && X[s] <= u) s++; H[i] = s & 1 ? H[i] + 1 : 0; }
    int sp = 0; for (int i = 0; i <= nu; i++) {
      const int h = i < nu ? H[i] : 0;
      while (sp && H[st[sp - 1]] >= h) {
        const int top = H[st[--sp]], left = sp ? st[sp - 1] + 1 : 0, w = i - left; const double ar = hi(0, top * cell - cut) * hi(0, w * cell - cut);
        if (ar > best) { best = ar; bi0 = left; bi1 = i; bj1 = j + 1; bj0 = j + 1 - top; }
      }
      st[sp++] = i;
    }
  }
  if (best == 0) return 0;
  const double m = shrink + cell, u0 = -hl + bi0 * cell + m, u1 = -hl + bi1 * cell - m, v0 = -hw + bj0 * cell + m, v1 = -hw + bj1 * cell - m;
  if (u1 - u0 < 3 || v1 - v0 < 3 || !rectInside(R, C, nr, u0, u1, v0, v1)) return 0;
  const double um = (u0 + u1) / 2, vm = (v0 + v1) / 2; o[0] = cx + um * ux - vm * uz; o[1] = cz + um * uz + vm * ux; o[2] = (u1 - u0) / 2; o[3] = (v1 - v0) / 2; return 1;
}

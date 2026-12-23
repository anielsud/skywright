// The nearest triangle along a line: a shape's triangles in runs of 16 with a box each, eight runs to a wider box. three's Ray.intersectBox
// and intersectTriangle, operation for operation.
#pragma once
#include "mem.h"
struct Tris { i32 n, nb; float *t, *b, *g; }; // (n triangles, 9 numbers each; nb runs, 6 each; g: the box round each 8 runs)
// positions P, corners ix (iw 2 or 4 bytes each; 0: none, in order), n triangles
static Tris* trisOf(const float* P, const void* ix, int iw, int n) {
  const int nb = (n + 15) / 16, ng = (nb + 7) / 8; Tris* G = anew<Tris>(1); G->n = n; G->nb = nb; G->t = anew<float>(n * 9 + 1); G->b = anew<float>((nb + ng) * 6 + 1); G->g = G->b + nb * 6;
  float* t = G->t; const u16* i2 = (const u16*)ix; const u32* i4 = (const u32*)ix; for (int k = 0; k < n * 3; k++, t += 3) { const float* p = P + (!ix ? k : iw == 2 ? i2[k] : i4[k]) * 3; t[0] = p[0]; t[1] = p[1]; t[2] = p[2]; }
  auto none = [](float* b) { for (int c = 0; c < 3; c++) { b[c] = __builtin_inff(); b[3 + c] = -__builtin_inff(); } };
  for (int r = 0; r < nb; r++) { float* b = G->b + r * 6; none(b); for (int k = r * 48; k < (r + 1) * 48 && k < n * 3; k++) for (int c = 0; c < 3; c++) { const float v = G->t[k * 3 + c]; if (v < b[c]) b[c] = v; if (v > b[3 + c]) b[3 + c] = v; } }
  for (int k = 0; k < ng; k++) { float* g = G->g + k * 6; none(g); for (int r = k * 8; r < k * 8 + 8 && r < nb; r++) for (int c = 0; c < 3; c++) { const float* b = G->b + r * 6; if (b[c] < g[c]) g[c] = b[c]; if (b[3 + c] > g[3 + c]) g[3 + c] = b[3 + c]; } }
  return G;
}
// the nearest hit nearer than best, which it lowers: o, d the ray in the shape's frame; M its frame's axes and middle in the world (12 numbers),
// from the ray's start there. -> the triangle, h the point in the shape's frame, w in the world; -1: none
static int nearest(const Tris* G, const double* o, const double* d, const double* M, const double* from, bool cull, double& best, double* h, double* w) {
  const double iv[3] = {1 / d[0], 1 / d[1], 1 / d[2]}; int got = -1;
  const auto meets = [&](const float* b) { double lo_, hi_, a, e;
    if (iv[0] >= 0) { lo_ = (b[0] - o[0]) * iv[0]; hi_ = (b[3] - o[0]) * iv[0]; } else { lo_ = (b[3] - o[0]) * iv[0]; hi_ = (b[0] - o[0]) * iv[0]; }
    if (iv[1] >= 0) { a = (b[1] - o[1]) * iv[1]; e = (b[4] - o[1]) * iv[1]; } else { a = (b[4] - o[1]) * iv[1]; e = (b[1] - o[1]) * iv[1]; }
    if (lo_ > e || a > hi_) return false; if (a > lo_ || lo_ != lo_) lo_ = a; if (e < hi_ || hi_ != hi_) hi_ = e;
    if (iv[2] >= 0) { a = (b[2] - o[2]) * iv[2]; e = (b[5] - o[2]) * iv[2]; } else { a = (b[5] - o[2]) * iv[2]; e = (b[2] - o[2]) * iv[2]; }
    if (lo_ > e || a > hi_) return false; if (e < hi_ || hi_ != hi_) hi_ = e; return !(hi_ < 0); };
  for (int r = 0; r < G->nb; r++) {
    if (!(r & 7) && G->nb > 8 && !meets(G->g + (r >> 3) * 6)) { r += 7; continue; } if (!meets(G->b + r * 6)) continue;
    for (int t = r * 16; t < (r + 1) * 16 && t < G->n; t++) {
      const float* p = G->t + t * 9; const double ax = p[0], ay = p[1], az = p[2], e1x = p[3] - ax, e1y = p[4] - ay, e1z = p[5] - az, e2x = p[6] - ax, e2y = p[7] - ay, e2z = p[8] - az, nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; double D = d[0] * nx + d[1] * ny + d[2] * nz, s;
      if (D > 0) { if (cull) continue; s = 1; } else if (D < 0) { s = -1; D = -D; } else continue;
      const double x = o[0] - ax, y = o[1] - ay, z = o[2] - az, u = s * (d[0] * (y * e2z - z * e2y) + d[1] * (z * e2x - x * e2z) + d[2] * (x * e2y - y * e2x)); if (u < 0) continue;
      const double v = s * (d[0] * (e1y * z - e1z * y) + d[1] * (e1z * x - e1x * z) + d[2] * (e1x * y - e1y * x)); if (v < 0 || u + v > D) continue;
      double q = -s * (x * nx + y * ny + z * nz); if (q < 0) continue; q /= D; const double a[3] = {o[0] + d[0] * q, o[1] + d[1] * q, o[2] + d[2] * q}; double b[3], L = 0;
      for (int c = 0; c < 3; c++) { b[c] = M[c] * a[0] + M[3 + c] * a[1] + M[6 + c] * a[2] + M[9 + c]; const double e = b[c] - from[c]; L += e * e; } L = sq(L); if (!(L < best)) continue;
      best = L; got = t; for (int c = 0; c < 3; c++) { h[c] = a[c]; w[c] = b[c]; }
    }
  }
  return got;
}

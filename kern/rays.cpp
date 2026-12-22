// Ray casts against a vehicle's meshes (planeDetail.js cast, its JavaScript twin there), a few thousand a plane built: each
// geometry's triangles are kept here once, in runs of 16 with their boxes, eight runs to a wider box. One mesh a call, in its own frame; the
// caller goes through the meshes. three's Ray.intersectBox and intersectTriangle, operation for operation.
#include "mem.h"

struct Geo { i32 n, nb; float *t, *b, *g; }; // (n triangles, 9 numbers each; nb runs, 6 each; g: the box round each 8 runs)
struct Hit { double p[3], w[3], d; i32 tri, pad; }; // (p: the point in the mesh's frame, w: in the world's, d: its distance)
EX(room) double* room() { static double io[64]; return io; } // (hit's arguments and answer)
// a geometry's triangles: positions P (w floats a vertex), its indices (iw 2 or 4 bytes; 0: none), n triangles
EX(add) Geo* add(const float* P, const void* ix, int iw, int n) {
  const int nb = (n + 15) / 16; Geo* G = (Geo*)halloc(32 + n * 36 + (nb + (nb + 7) / 8) * 24); G->n = n; G->nb = nb; G->t = (float*)((u8*)G + 32); G->b = G->t + n * 9;
  float* t = G->t; const u16* i2 = (const u16*)ix; const u32* i4 = (const u32*)ix; for (int k = 0; k < n * 3; k++, t += 3) { const float* p = P + (!ix ? k : iw == 2 ? i2[k] : i4[k]) * 3; t[0] = p[0]; t[1] = p[1]; t[2] = p[2]; }
  for (int r = 0; r < G->nb; r++) { float* b = G->b + r * 6; for (int c = 0; c < 3; c++) { b[c] = __builtin_inff(); b[3 + c] = -__builtin_inff(); }
    for (int k = r * 48; k < (r + 1) * 48 && k < n * 3; k++) for (int c = 0; c < 3; c++) { float v = G->t[k * 3 + c]; if (v < b[c]) b[c] = v; if (v > b[3 + c]) b[3 + c] = v; } }
  const int ng = (G->nb + 7) / 8; G->g = G->b + G->nb * 6;
  for (int k = 0; k < ng; k++) { float* g = G->g + k * 6; for (int c = 0; c < 3; c++) { g[c] = __builtin_inff(); g[3 + c] = -__builtin_inff(); } for (int r = k * 8; r < k * 8 + 8 && r < G->nb; r++) for (int c = 0; c < 3; c++) { const float *b = G->b + r * 6; if (b[c] < g[c]) g[c] = b[c]; if (b[3 + c] > g[3 + c]) g[3 + c] = b[3 + c]; } }
  return G;
}
EX(drop) void drop(Geo* G) { hfree(G); }
// the nearest hit nearer than best: io: the ray's origin and direction in the mesh's frame (0-5), the world matrix (6-21),
// the ray's origin in the world (22-24). -1: none; else the triangle, and at io 32 on the Hit's point, world point, distance
EX(hit) int hit(const Geo* G, int cull, double best) {
  double* io = room(); const double *o = io, *d = io + 3, *M = io + 6, *from = io + 22; double iv[3] = { 1 / d[0], 1 / d[1], 1 / d[2] }; int got = -1;
  // (three's intersectBox)
  const auto meets = [&](const float* b) { double lo_, hi_, a, e;
    if (iv[0] >= 0) { lo_ = (b[0] - o[0]) * iv[0]; hi_ = (b[3] - o[0]) * iv[0]; } else { lo_ = (b[3] - o[0]) * iv[0]; hi_ = (b[0] - o[0]) * iv[0]; }
    if (iv[1] >= 0) { a = (b[1] - o[1]) * iv[1]; e = (b[4] - o[1]) * iv[1]; } else { a = (b[4] - o[1]) * iv[1]; e = (b[1] - o[1]) * iv[1]; }
    if (lo_ > e || a > hi_) return false; if (a > lo_ || lo_ != lo_) lo_ = a; if (e < hi_ || hi_ != hi_) hi_ = e;
    if (iv[2] >= 0) { a = (b[2] - o[2]) * iv[2]; e = (b[5] - o[2]) * iv[2]; } else { a = (b[5] - o[2]) * iv[2]; e = (b[2] - o[2]) * iv[2]; }
    if (lo_ > e || a > hi_) return false; if (e < hi_ || hi_ != hi_) hi_ = e; return !(hi_ < 0); };
  for (int r = 0; r < G->nb; r++) {
    if (!(r & 7) && G->nb > 8 && !meets(G->g + (r >> 3) * 6)) { r += 7; continue; } if (!meets(G->b + r * 6)) continue;
    for (int t = r * 16; t < (r + 1) * 16 && t < G->n; t++) {
      const float* p = G->t + t * 9; double ax = p[0], ay = p[1], az = p[2], e1x = p[3] - ax, e1y = p[4] - ay, e1z = p[5] - az, e2x = p[6] - ax, e2y = p[7] - ay, e2z = p[8] - az;
      double nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, D = d[0] * nx + d[1] * ny + d[2] * nz, s;
      if (D > 0) { if (cull) continue; s = 1; } else if (D < 0) { s = -1; D = -D; } else continue;
      double x = o[0] - ax, y = o[1] - ay, z = o[2] - az, u = s * (d[0] * (y * e2z - z * e2y) + d[1] * (z * e2x - x * e2z) + d[2] * (x * e2y - y * e2x)); if (u < 0) continue;
      double v = s * (d[0] * (e1y * z - e1z * y) + d[1] * (e1z * x - e1x * z) + d[2] * (e1x * y - e1y * x)); if (v < 0 || u + v > D) continue;
      double q = -s * (x * nx + y * ny + z * nz); if (q < 0) continue; q /= D;
      double h[3] = { o[0] + d[0] * q, o[1] + d[1] * q, o[2] + d[2] * q }, k = 1 / (M[3] * h[0] + M[7] * h[1] + M[11] * h[2] + M[15]);
      double wx = (M[0] * h[0] + M[4] * h[1] + M[8] * h[2] + M[12]) * k, wy = (M[1] * h[0] + M[5] * h[1] + M[9] * h[2] + M[13]) * k, wz = (M[2] * h[0] + M[6] * h[1] + M[10] * h[2] + M[14]) * k;
      double X = wx - from[0], Y = wy - from[1], Z = wz - from[2], L = sq(X * X + Y * Y + Z * Z); if (!(L < best)) continue;
      best = L; got = t; io[32] = h[0]; io[33] = h[1]; io[34] = h[2]; io[35] = wx; io[36] = wy; io[37] = wz; io[38] = L;
    }
  }
  return got;
}

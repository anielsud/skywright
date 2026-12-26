// src/noise.js: its random numbers (mulberry32) and simplex noise, bit for bit.
#pragma once
#include "common.h"
static inline u32 mulb(u32 a) { u32 t = (a ^ (a >> 15)) * (1 | a); t = (t + (t ^ (t >> 7)) * (61 | t)) ^ t; return t ^ (t >> 14); }
struct Rnd { u32 a; double operator()() { a += 0x6d2b79f5u; return (double)mulb(a) / 4294967296.0; } };
namespace game { using ::Rnd; }
// the k-th number (0 the first) after state a, without the ones before it
static inline double rndAt(u32 a, u32 k) { return (double)mulb(a + (k + 1) * 0x6d2b79f5u) / 4294967296.0; }
struct Noise {
  u8 perm[512]; double F2, G2;
  Noise(u32 seed) { Rnd r{seed}; u8 p[256]; for (int i = 0; i < 256; i++) p[i] = i; for (int i = 255; i > 0; i--) { int j = (int)(r() * (i + 1)); u8 t = p[i]; p[i] = p[j]; p[j] = t; } for (int i = 0; i < 512; i++) perm[i] = p[i & 255]; const double q = __builtin_sqrt(3.0); F2 = 0.5 * (q - 1); G2 = (3 - q) / 6; }
  double n2(double xin, double yin) const {
    static const i8 GR[8][2] = {{1,1},{-1,1},{1,-1},{-1,-1},{1,0},{-1,0},{0,1},{0,-1}};
    const double s = (xin + yin) * F2, i = __builtin_floor(xin + s), j = __builtin_floor(yin + s), t = (i + j) * G2, x0 = xin - (i - t), y0 = yin - (j - t); const int i1 = x0 > y0, j1 = !i1;
    const double x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2; const int ii = (int)i & 255, jj = (int)j & 255; double n = 0, q;
    q = 0.5 - x0 * x0 - y0 * y0; if (q > 0) { const i8* g = GR[perm[ii + perm[jj]] & 7]; q *= q; n += q * q * (g[0] * x0 + g[1] * y0); }
    q = 0.5 - x1 * x1 - y1 * y1; if (q > 0) { const i8* g = GR[perm[ii + i1 + perm[jj + j1]] & 7]; q *= q; n += q * q * (g[0] * x1 + g[1] * y1); }
    q = 0.5 - x2 * x2 - y2 * y2; if (q > 0) { const i8* g = GR[perm[ii + 1 + perm[jj + 1]] & 7]; q *= q; n += q * q * (g[0] * x2 + g[1] * y2); }
    return 70 * n;
  }
  double fbm(double x, double y, int oct) const { double a = 1, f = 1, s = 0, m = 0; for (int o = 0; o < oct; o++) { s += a * n2(x * f, y * f); m += a; a *= 0.5; f *= 2; } return s / m; }
};

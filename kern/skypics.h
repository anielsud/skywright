// The pictures the sky's layers have painted when they are set up (kern/stage.h), the same each time. The clouds' puffs: 2 x 2 of them, 128 texels each: the way its surface faces
// (red, green), how thick it is (blue), how much of it there is. The sky's noise, which repeats: broad billows (red), fine ones (green), cells (blue): the overcast and the sea of cloud.
// And a river's ripples (the canyon's: tracks.h), a normal map.
// To the byte what the page's JavaScript painted (tools/test/ref/sky/pictures.js; suite stagek).
#pragma once
#include "mem.h"
#include "fmath.h"
#include "noise.h"
namespace skypics {
enum { PUFF = 128, PUFFS = PUFF * 2, NOISE = 256 };
static u8 cut(double x) { return (u8)(int)x; }
static void puffs(u8* out) {
  double bl[4][7][3]; ::Rnd r{5}; for (auto& v : bl) { v[0][0] = 0; v[0][1] = -0.05; v[0][2] = 0.36; for (int i = 1; i < 7; i++) { const double a = r() * 3.141592653589793 * 2, d = 0.1 + r() * 0.17; v[i][0] = fcos(a) * d; v[i][1] = fsin(a) * d * 0.8 + 0.03; v[i][2] = 0.14 + r() * 0.12; } } // (a few overlapping blobs: a cauliflower's outline)
  const int z = PUFF; const ::Noise N(17); float* H = (float*)aalloc(z * z * 4);
  for (int v = 0; v < 4; v++) {
    for (int y = 0; y < z; y++) for (int x = 0; x < z; x++) {
      const double px = (x + 0.5) / z - 0.5, py = (y + 0.5) / z - 0.5, edge = hi(0, lo(1, (0.5 - hyp2(px, py)) * 12)); double h = 0; if (!edge) { H[y * z + x] = 0; continue; }
      for (const auto& b : bl[v]) { const double dx = px - b[0], dy = py - b[1], R = b[2], d = dx * dx + dy * dy; if (d < R * R) h = hi(h, __builtin_sqrt(R * R - d) / 0.36); }
      const double ns = N.fbm(px * 5 + v * 13, py * 5, 3) * 0.6 + N.fbm(px * 13 + v * 7, py * 13, 3) * 0.3, rim = 1 - lo(1, h * 1.6); H[y * z + x] = (float)(hi(0, h * 0.85 + ns * (0.18 + 0.4 * rim)) * edge); // (eroded more at the rim than in the core: wispy edges; never up to the square's edge)
    }
    auto g = [&](int x, int y) -> double { return H[(y < 0 ? 0 : y > z - 1 ? z - 1 : y) * z + (x < 0 ? 0 : x > z - 1 ? z - 1 : x)]; };
    for (int y = 0; y < z; y++) for (int x = 0; x < z; x++) {
      const double h = H[y * z + x]; double nx = (g(x - 4, y) - g(x + 4, y)) * 5, ny = (g(x, y - 4) - g(x, y + 4)) * 5; const double l = hyp3(nx, ny, 1), a = lo(1, hi(0, (h - 0.03) * 1.9)), e = a * a * (3 - 2 * a); nx /= l; ny /= l;
      u8* o = out + (((v >> 1) * z + y) * PUFFS + (v & 1) * z + x) * 4; o[0] = cut((nx * 0.5 + 0.5) * 255); o[1] = cut((ny * 0.5 + 0.5) * 255); o[2] = cut(lo(1, h) * 255); o[3] = e > 0 ? cut(fpow(e, 1.2) * 255) : 0;
    }
  }
}
static void noise(u8* out) {
  const int s = NOISE, C = 8; ::Rnd r{911}; double *n[5], pt[C * C][2]; float* G[5]; struct Col { int a, b; double f, e; }; Col* L = (Col*)aalloc(s * sizeof(Col)); // (five octaves, 4, 8 .. 64 cells across: a slope a cell)
  for (int o = 0, P = 4; o < 5; o++, P *= 2) { float* g = G[o] = (float*)aalloc(P * P * 8); for (int i = 0; i < P * P; i++) { const double a = r() * 3.141592653589793 * 2; g[i * 2] = (float)fcos(a); g[i * 2 + 1] = (float)fsin(a); } } for (auto& p : pt) { p[0] = r(); p[1] = r(); }
  for (int o = 0, P = 4; o < 5; o++, P *= 2) { double* q = n[o] = (double*)aalloc(s * s * 8);
    for (int x = 0; x < s; x++) { const double X = (double)x / s * P; const int i = (int)X; const double f = X - i; L[x] = {i % P, (i + 1) % P, f, f * f * f * (f * (f * 6 - 15) + 10)}; }
    for (int y = 0; y < s; y++) { const float *A = G[o] + L[y].a * P * 2, *B = G[o] + L[y].b * P * 2; const double yf = L[y].f, v = L[y].e;
      for (int x = 0; x < s; x++) { const Col& c = L[x]; const double xf = c.f, u = c.e; const float *g0 = A + c.a * 2, *g1 = A + c.b * 2, *g2 = B + c.a * 2, *g3 = B + c.b * 2;
        const double a = g0[0] * xf + g0[1] * yf, b = g1[0] * (xf - 1) + g1[1] * yf, d = g2[0] * xf + g2[1] * (yf - 1), e = g3[0] * (xf - 1) + g3[1] * (yf - 1); *q++ = a + (b - a) * u + (d - a) * v + (a - b - d + e) * u * v; } } }
  auto byte = [](double x) { return cut(hi(0, lo(255, x))); };
  for (int y = 0, k = 0; y < s; y++) for (int x = 0; x < s; x++, k++, out += 4) {
    auto fbm = [&](int from, int m) { double t = 0, a = 1, w = 0; for (int o = from; o < from + m; o++) { t += a * n[o][k]; w += a; a *= 0.5; } return t / w; };
    const double X = (double)x / s * C, Y = (double)y / s * C; const int xi = (int)X, yi = (int)Y; double best = 81;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { const int cx = xi + i, cy = yi + j; const double *p = pt[((cy + C) % C) * C + (cx + C) % C], dx = cx + p[0] - X, dy = cy + p[1] - Y; best = lo(best, dx * dx + dy * dy); }
    out[0] = byte(128 + fbm(0, 4) * 300); out[1] = byte(128 + fbm(2, 3) * 300); out[2] = byte((1 - __builtin_sqrt(best)) * 255); out[3] = 255;
  }
}
// a river's ripples, which repeat: the slope of 24 plane waves, each a whole number of times across it
static void ripples(u8* out) {
  const int s = 128; ::Rnd r{17}; double *X = (double*)aalloc(s * s * 16), *Y = X + s * s, T[128]; for (int i = 0; i < s * s * 2; i++) X[i] = 0;
  for (int k = 0; k < 24; k++) {
    const double f = 1 + fl(fpow(r(), 1.5) * 12), a = (r() - 0.5) * 2.2, x = jround(fsin(a) * f); const int kx = x ? (int)x : 1, ky = (int)jround(fcos(a) * f * 1.6); const double ph = r() * 6.28; for (int m = 0; m < s; m++) T[m] = fcos(2 * 3.141592653589793 * m / s + ph) / f;
    for (int y = 0, i = 0; y < s; y++) for (int q = 0; q < s; q++, i++) { const double v = T[(kx * q + ky * y) & (s - 1)]; X[i] += v * kx; Y[i] += v * ky; }
  }
  for (int i = 0; i < s * s; i++, out += 4) { const double a = -X[i] * 0.05, b = -Y[i] * 0.05, l = 1 / __builtin_sqrt(a * a + b * b + 1); out[0] = (u8)__builtin_rint((a * l * 0.5 + 0.5) * 255); out[1] = (u8)__builtin_rint((b * l * 0.5 + 0.5) * 255); out[2] = (u8)__builtin_rint((l * 0.5 + 0.5) * 255); out[3] = 255; }
}
// the shadow a car touches the ground with: a soft rounded rectangle, how solid it is, darkest under the middle (its core about the car's footprint: the patch is 1.8 x its width, 1.3 x its length)
static void blob(u8* out, int w, int h) {
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++, out += 4) { const double u = ab((x + 0.5) / w * 2 - 1), v = ab((y + 0.5) / h * 2 - 1), a = hi(0, u - 0.5) / 0.5, b = hi(0, v - 0.72) / 0.28; out[0] = out[1] = out[2] = 255; out[3] = (u8)jround(fpow(hi(0, 1 - __builtin_sqrt(a * a + b * b)), 0.9) * 255); }
}
// a scorch mark: 40 blots over one another, each fading out from its middle, darkest in the middle of it all
static void soot(u8* out, int s) {
  ::Rnd r{40}; double B[40][3], *C = (double*)aalloc(s * s * 32); for (int i = 0; i < s * s * 4; i++) C[i] = 0; for (auto& b : B) { const double a = r() * 6.28, d = r() * 38; b[0] = 64 + fcos(a) * d; b[1] = 64 + fsin(a) * d; b[2] = 14 + r() * 26; }
  for (const auto& b : B) for (int y = 0; y < s; y++) for (int x = 0; x < s; x++) { const double dx = x + 0.5 - b[0], dy = y + 0.5 - b[1], t = __builtin_sqrt(dx * dx + dy * dy) / b[2]; if (t >= 1) continue; const double a = 0.7 * (1 - t), c[3] = {14 + 6 * t, 11 + 5 * t, 8 + 4 * t}; double* q = C + (y * s + x) * 4; for (int k = 0; k < 3; k++) q[k] = c[k] * a + q[k] * (1 - a); q[3] = a + q[3] * (1 - a); }
  for (int i = 0; i < s * s; i++, out += 4) { const double* q = C + i * 4; for (int k = 0; k < 3; k++) out[k] = q[3] > 0 ? (u8)jround(q[k] / q[3]) : 0; out[3] = (u8)jround(q[3] * 255); }
}
}

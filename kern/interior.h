// A cockpit's interior as a depth (src/interior.js interiorOf: regions of shapes, > 0 inside, part space): for the cut that keeps other
// parts out of it (kern/cut.cpp) and the light inside it (kern/cabin.cpp).
#pragma once
#include "mem.h"
#include "simd.h"

// x ** y for x > 0 (a section's exponents: 2.4, 1 / 2.4 - 1 ...), good to a few units in the last place; two at once
typedef double d2 __attribute__((vector_size(16))); typedef i64 l2 __attribute__((vector_size(16)));
static inline d2 powr2(d2 x, d2 y) {
  l2 b = (l2)x, e = (l2)((u64 __attribute__((vector_size(16))))b >> 52) - 1023; b = (b & 0xfffffffffffffll) | 0x3ff0000000000000ll; d2 f = (d2)b; const l2 big = f > 1.4142135623730951; f = (d2)(((l2)(f * 0.5) & big) | (b & ~big)); e -= big;
  const d2 s = (f - 1) / (f + 1), z = s * s, w = z * z; // (2 atanh(s))
  const d2 t = ((((((1.0 / 21 * z + 1.0 / 19) * w + (1.0 / 17 * z + 1.0 / 15)) * w + (1.0 / 13 * z + 1.0 / 11)) * w + (1.0 / 9 * z + 1.0 / 7)) * w + (1.0 / 5 * z + 1.0 / 3)) * z + 1.0);
  const d2 E = { (double)(int)e[0], (double)(int)e[1] }, p = (2 * s * t * 1.4426950408889634 + E) * y, lim = { 1000, 1000 }, q = __builtin_wasm_pmin_f64x2(__builtin_wasm_pmax_f64x2(p, -lim), lim), n = __builtin_wasm_nearest_f64x2(q), r = (q - n) * 0.6931471805599453, r2 = r * r, r4 = r2 * r2; // (within 2 ** +-1000: a section's never past it)
  const d2 lo8 = (1.0 + r) + r2 * (1.0 / 2 + r * (1.0 / 6)) + r4 * ((1.0 / 24 + r * (1.0 / 120)) + r2 * (1.0 / 720 + r * (1.0 / 5040))), hi8 = (1.0 / 40320 + r * (1.0 / 362880)) + r2 * (1.0 / 3628800 + r * (1.0 / 39916800)) + r4 * ((1.0 / 479001600 + r * (1.0 / 6227020800.0)) + r2 * (1.0 / 87178291200.0));
  const l2 k = { (i64)n[0] + 1023, (i64)n[1] + 1023 }; return (lo8 + r4 * r4 * hi8) * (d2)(k << 52);
}
static inline double powr(double x, double y) { return powr2(d2{ x, x }, d2{ y, y })[0]; }

// ---- the interior: regions of shapes (interior.js record() writes them: numbers in a row)
enum { PLANE, BOX, TUBE, WELL };
struct Interior { double bx[6], margin, slack; const double* d; i32 n, pad; }; // (d: region count; a region: its shape count, then each shape: kind, its length, its numbers)
static double *gx, *gz; static int gn = 0; // (a well's section at a height)
static double tube(const double* s, double px, double py, double pz, double best) { // z0 z1 top floor ex ey mirror wBelow oTop nrows, rows [z w h yc n wb]
  const double flat = lo(lo(lo(pz - s[0], s[1] - pz), s[2] - py), py - s[3]); if (flat < best) return flat; // (under what another region gives: its walls don't matter)
  const int n = (int)s[9]; const double* R = s + 10; double c = 1e3;
  if (!(pz < R[0] || pz > R[(n - 1) * 6])) {
    int l = 0, h = n - 1; while (h - l > 1) { int m = (l + h) >> 1; if (R[m * 6] < pz) l = m; else h = m; }
    const double *a = R + l * 6, *b = R + h * 6, dz = b[0] - a[0], t = (pz - a[0]) / (dz == 0 ? 1 : dz); auto f = [&](int k) { double q = b[k] == b[k] ? b[k] : 0; return a[k] + (q - a[k]) * t; };
    double w = f(1), hh = f(2), yy = py - f(3), ex = s[4], ey = s[5]; if (a[4] == a[4]) ex = ey = f(4);
    if (py > s[8]) c = 1e3;
    else {
      if (yy < 0) { if (s[6]) yy = -yy; else { yy = 0; w = a[5] == a[5] ? f(5) : w * s[7]; } }
      if (w < 1e-4 || hh < 1e-4) c = -hyp2(px, yy);
      else { const double ax = ab(px) / w, ay = yy / hh, lim = lo(w, hh);
        if (ex == 2 && ey == 2) { double G = hyp2(ax, ay); c = G < 1e-6 ? lim : lo(lim, (1 - G) / hi(hyp2(ax / w, ay / hh) / G, 1e-6)); }
        else { const d2 P = powr2(d2{ ax ? ax : 1, ay ? ay : 1 }, d2{ ex, ey }); double pa = ax ? P[0] : 0, pb = ay ? P[1] : 0, F = pa + pb, m = (ex + ey) / 2; if (F < 1e-12) c = lim; else { double g = powr(F, 1 / m), k = g / F / m, qx = ax ? k * ex * pa / ax / w : 0, qy = ay ? k * ey * pb / ay / hh : 0; c = lo(lim, (1 - g) / hi(hyp2(qx, qy), 1e-6)); } } }
    }
  }
  return lo(c, flat);
}
static inline d2 pick(d2 a, d2 b, l2 m) { return (d2)wasm_v128_bitselect((v128_t)a, (v128_t)b, (v128_t)m); }
static inline bool any(l2 m) { return wasm_v128_any_true((v128_t)m); }
static inline d2 at2(const double* p) { return (d2)wasm_v128_load(p); }
static double well(const double* s, double slack, double px, double py, double pz) { // x0 x1 z0 z1 y0 nr n, points [x y z] ring by ring
  const double ox = hi(hi(s[0] - px, px - s[1]), 0), oz = hi(hi(s[2] - pz, pz - s[3]), 0), y0 = s[4]; if (ox > 0.02 || oz > 0.02 || py < y0 - 0.02) return -hi(hyp2(ox, oz), y0 - py) + slack;
  const int nr = (int)s[5], n = (int)s[6]; const double* R = s + 7; const d2 Y = { py, py }, X = { px, px }, Z = { pz, pz }; const auto two = [](const double* q) { return d2{ q[0], q[3] }; }; // (two of its points at a time)
  const auto one = [](d2 d) { return pick(d2{ 1, 1 }, d, d == 0.0); }; const auto unit01 = [](d2 t) { return __builtin_wasm_pmin_f64x2(__builtin_wasm_pmax_f64x2(t, d2{ 0, 0 }), d2{ 1, 1 }); };
  double *gx = ::gx + 2, *gz = ::gz + 2;
  for (int k = 0; k < n; k += 2) { const int o = k + 1 < n ? k : k - 1; const double* q = R + o * 3; d2 x = two(q), z = two(q + 2); l2 live = Y < two(q + 1);
    for (int j = 1; j < nr && any(live); j++) { const double *a = R + ((j - 1) * n + o) * 3, *b = R + (j * n + o) * 3; const d2 by = two(b + 1); const l2 here = j == nr - 1 ? live : live & (Y >= by); if (!any(here)) continue;
      const d2 ay = two(a + 1), ax = two(a), az = two(a + 2), t = unit01((ay - Y) / one(ay - by)); x = pick(ax + (two(b) - ax) * t, x, here); z = pick(az + (two(b + 2) - az) * t, z, here); live &= ~here; }
    wasm_v128_store(gx + o, (v128_t)x); wasm_v128_store(gz + o, (v128_t)z); }
  gx[-1] = gx[n - 1]; gz[-1] = gz[n - 1]; d2 far = { INF, INF }; l2 odd = {};
  for (int k = 0; k < n; k += 2) { const d2 ax = at2(gx + k - 1), az = at2(gz + k - 1), bz = at2(gz + k), ex = at2(gx + k) - ax, ez = bz - az, wx = X - ax, wz = Z - az; const l2 last = { 0, k + 1 < n ? 0 : -1 };
    const l2 over = (bz > Z) ^ (az > Z); if (any(over)) odd ^= over & (X < ax + (ex * wz) / pick(d2{ 1e-12, 1e-12 }, ez, ez == 0.0)) & ~last;
    const d2 t = unit01((wx * ex + wz * ez) / one(ex * ex + ez * ez)), dx = wx - ex * t, dz = wz - ez * t; far = __builtin_wasm_pmin_f64x2(far, pick(d2{ INF, INF }, dx * dx + dz * dz, last)); }
  const double dd = lo(far[0], far[1]); const bool in = odd[0] != odd[1];
  return lo((in ? 1 : -1) * sq(dd), py - y0) + slack;
}
static double shape(const Interior& I, const double* s, double x, double y, double z, double best) {
  const double* q = s + 2;
  switch ((int)s[0]) {
    case PLANE: return q[0] * x + q[1] * y + q[2] * z - q[3];
    case BOX: { const double vx = x - q[0], vy = y - q[1], vz = z - q[2]; double out = 0, inn = -INF; for (int i = 0; i < 3; i++) { const double* a = q + 6 + i * 3; double d = ab(vx * a[0] + vy * a[1] + vz * a[2]) - q[3 + i]; if (d > 0) out += d * d; inn = hi(inn, d); } return -(out > 0 ? sq(out) : inn); }
    case TUBE: return tube(q, x, y, z, best);
    default: return well(q, I.slack, x, y, z);
  }
}
static double depthAt(const Interior& I, double x, double y, double z) {
  const double *b = I.bx, box = lo(lo(lo(lo(lo(x - b[0], b[3] - x), y - b[1]), b[4] - y), z - b[2]), b[5] - z);
  double best = -INF; const double* d = I.d; const int nr = (int)*d++;
  for (int r = 0; r < nr && best < box; r++) { const int n = (int)*d++; double v = INF; bool live = true; for (int i = 0; i < n; i++) { if (live) { v = lo(v, shape(I, d, x, y, z, best)); if (v < best) live = false; } d += 2 + (int)d[1]; } if (v > best) best = v; }
  return lo(best, box) - I.margin;
}
// (a well's section: room for its widest, n points)
static void sectionRoom(int n) { if (n > gn) { gx = (double*)halloc(n * 8 + 48); gz = (double*)halloc(n * 8 + 48); gn = n; } }

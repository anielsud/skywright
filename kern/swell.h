// The water's surface: a square of sea SIDE x SIDE that repeats, LAYERS moments of it that go round. A wind sea as they measure it (waves of every length from the longest on, their heights falling with the
// length, most of them within 60 degrees of the wind), each going at the speed its length gives it in deep water, set to come round whole after LOOP seconds. water_low.mat lays the same waves over the
// water at three sizes, each at its own speed: the sums are alike at every size. A texel: the slope across and along (0.5: level, 0 and 1: SLOPE), the height (0.5: the mean, against TOP of the whole square's
// spread) and how sharp the crest is there (where it is near breaking). The moments are made a few a frame (step), so nothing waits for them: until all are there the water has none (ready); then each size's
// picture is the two moments either side of now, one run into the other here, 30 times a second at most (the largest 10), with its smaller sizes (the shader reads one picture a size, not two)
#pragma once
#include "skies.h"
namespace game {
struct Swell {
  enum { SIDE = 128, LG = 7, LAYERS = 48, LONG = 4, SHORT = 44, EACH = 3 }; static constexpr double METRES = 48, LOOP = 6.4, SLOPE = 0.45, SPREAD = 0.1, TOP = 3; // (LONG, SHORT: how many of the longest and the shortest waves fit in the square; SPREAD: the slopes' spread, across and along together)
  struct C { float r, i; }; struct Wave { i16 x, y; float k, a, w, p; };
  enum { WIND, LONGER, RIPPLE, SIZES, ALL = (SIDE * SIDE * 4 - 1) / 3 * 4 }; // (ALL: bytes of a moment with its smaller sizes)
  Wave* W; i32 n, made; u32 tex[SIZES]; u8* store; double last[SIZES]; float high, sharp; C turn[SIDE];
  static void fft(C* a, int st, const C* w) {
    const int N = SIDE; for (int i = 1, j = 0; i < N; i++) { int b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const C t = a[i * st]; a[i * st] = a[j * st]; a[j * st] = t; } }
    for (int L = 2; L <= N; L <<= 1) { const int h = L >> 1, q = N / L; for (int i = 0; i < N; i += L) for (int k = 0; k < h; k++) { C &A = a[(i + k) * st], &B = a[(i + k + h) * st]; const C v = w[k * q]; const float x = B.r * v.r - B.i * v.i, y = B.r * v.i + B.i * v.r; B = {A.r - x, A.i - y}; A = {A.r + x, A.i + y}; } }
  }
  void open(Kit& K) {
    if (!W) W = (Wave*)halloc(sizeof(Wave) * SHORT * SHORT * 2); n = made = 0; u32 seed = 20261231; auto rnd = [&]() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return seed / 4294967296.0; };
    double slope = 0, height = 0, crest = 0; for (int y = 0; y <= SHORT; y++) for (int x = y ? -SHORT : 1; x <= SHORT; x++) {
      const double m = __builtin_sqrt((double)(x * x + y * y)); if (m < 2 || m > SHORT) continue; const double k = 2 * PI * m / METRES, c = x / m, along = c * c; /* (they go along x, either way: a sea that only goes one way looks like a conveyor belt; most go with the wind) */
      const double S = fexp(-1.25 * (LONG / m) * (LONG / m)) / (m * m * m * m) * (0.16 + along * along) * fexp(-(m / SHORT) * (m / SHORT)); double g = 0; for (int q = 0; q < 4; q++) g += rnd() - 0.5; const double a = __builtin_sqrt(S) * (1 + g * 0.8);
      const bool back = rnd() < 0.12; const double w = jround(__builtin_sqrt(9.81 * k) * LOOP / (2 * PI)) * 2 * PI / LOOP; W[n++] = {(i16)x, (i16)y, (float)k, (float)a, (float)((x > 0) != back ? w : -w), (float)(rnd() * 2 * PI)};
      slope += a * a * k * k / 2; height += a * a / 2; crest += a * a * k * k * along / 2;
    }
    const double f = SPREAD / __builtin_sqrt(slope); for (int i = 0; i < n; i++) W[i].a *= (float)f; high = (float)(1 / (TOP * f * __builtin_sqrt(height))); sharp = (float)(1 / (TOP * f * __builtin_sqrt(crest)));
    for (int i = 0; i < SIDE; i++) turn[i] = {(float)fcos(2 * PI * i / SIDE), (float)fsin(2 * PI * i / SIDE)}; if (!store) store = (u8*)halloc(ALL * LAYERS); for (int k = 0; k < SIZES; k++) { tex[k] = K.texture(SIDE, SIDE, RGBA8, Kit::levels(SIDE)); last[k] = -1; u8* o = anew<u8>(ALL); memset(o, 128, ALL); give(K, k, o); }
  }
  bool ready() const { return made == LAYERS; }
  // the moments not made yet, EACH a frame; then what the sizes show at t. size: its square's side, m, and how far on it is at 0, as the shader lays them
  void step(Kit& K, double t) {
    if (!store) return; if (!ready()) { for (int e = 0; e < EACH && made < LAYERS; e++) whole(store + made * ALL, moment(made)), made++; if (ready()) { hfree(W); W = 0; } return; }
    static const double METRES_[SIZES] = {48, 271, 7.3}, ON[SIZES] = {0, 0.37, 0.71}; for (int k = 0; k < SIZES; k++) {
      if (last[k] >= 0 && t >= last[k] && t - last[k] < (k == LONGER ? 1 / 10.0 : 1 / 30.0)) continue; /* (the longest go round slowest) */ last[k] = t; const double r = t / LOOP * __builtin_sqrt(METRES / METRES_[k]) + ON[k], f = (r - __builtin_floor(r)) * LAYERS; const int a = (int)f % LAYERS, w = (int)((f - __builtin_floor(f)) * 256);
      const u8 *A = store + a * ALL, *B = store + (a + 1) % LAYERS * ALL; u8* o = anew<u8>(ALL); for (int i = 0; i < ALL; i++) o[i] = (u8)((A[i] * (256 - w) + B[i] * w + 128) >> 8); give(K, k, o);
    }
  }
  void give(Kit& K, int k, const u8* p) { for (int l = 0, n = SIDE; n; l++, n >>= 1) { K.level(tex[k], l, n, n, p, (u32)(n * n * 4)); p += n * n * 4; } }
  void end() { hfree(W); hfree(store); W = 0; store = 0; }
  // a moment with its smaller sizes
  static void whole(u8* o, const u8* p) { memcpy(o, p, SIDE * SIDE * 4); for (int n = SIDE; n > 1; n >>= 1) { const u8* q0 = o; o += n * n * 4; const int h = n / 2; for (int y = 0; y < h; y++) for (int x = 0; x < h; x++) for (int c = 0; c < 4; c++) { const u8* q = q0 + (y * 2 * n + x * 2) * 4 + c; o[(y * h + x) * 4 + c] = (u8)((q[0] + q[4] + q[n * 4] + q[n * 4 + 4] + 2) >> 2); } } }
  // two real pictures in one sum: the first its real part, the second its imaginary
  u8* moment(int t) {
    C *F = azero<C>(SIDE * SIDE), *G = azero<C>(SIDE * SIDE); const int q = SIDE - 1; const double at = LOOP * t / LAYERS;
    for (int i = 0; i < n; i++) {
      const Wave& w = W[i]; const double ph = w.p - w.w * at; const float c = (float)fcos(ph), s = (float)fsin(ph), kx = (float)(2 * PI / METRES) * w.x, ky = (float)(2 * PI / METRES) * w.y; const int u = (w.y & q) * SIDE + (w.x & q), v = (-w.y & q) * SIDE + (-w.x & q);
      const auto put = [&](C* o, float x, float y, float c, float s) { x *= w.a / 2; y *= w.a / 2; o[u].r += x * c - y * s; o[u].i += x * s + y * c; o[v].r += x * c + y * s; o[v].i += y * c - x * s; };
      put(F, kx, ky, -s, c); put(G, 1, kx * kx / w.k, c, s); // (the slope of a cos: -k a sin)
    }
    C* const both[2] = {F, G}; for (C* o : both) { for (int x = 0; x < SIDE; x++) if (x <= SHORT || x >= SIDE - SHORT) fft(o + x, SIDE, turn); for (int y = 0; y < SIDE; y++) fft(o + y * SIDE, 1, turn); }
    u8* o = anew<u8>(SIDE * SIDE * 4); const auto b = [](float v) { return (u8)(v <= -1 ? 0 : v >= 1 ? 255 : (int)(v * 127.5f + 128)); }; for (int i = 0; i < SIDE * SIDE; i++) { o[i * 4] = b(F[i].r / (float)SLOPE); o[i * 4 + 1] = b(F[i].i / (float)SLOPE); o[i * 4 + 2] = b(G[i].r * high); o[i * 4 + 3] = b(G[i].i * sharp); } return o;
  }
};
// foam as it lies on the water: bubbles of many sizes against each other, the lace of what is between them. SIDE x SIDE, repeating; brighter where it lasts longest
struct Lace {
  static constexpr int SIDE = 256;
  // (worked out once, and kept: the water has it, and a boat's wake)
  static u32 make(Kit& K) { static u8* kept; if (!kept) { kept = (u8*)halloc(SIDE * SIDE); draw(kept); } const u32 t = K.texture(SIDE, SIDE, R8, Kit::levels(SIDE)); K.texels(t, SIDE, SIDE, kept, SIDE * SIDE); Kit::mips(t); return t; }
  static void draw(u8* o) {
    float* s = azero<float>(SIDE * SIDE); u32 seed = 77; auto rnd = [&]() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return (float)(seed / 4294967296.0); };
    static const int CELLS[3] = {9, 21, 47}; static const float PART[3] = {0.5f, 0.32f, 0.18f}; for (int l = 0; l < 3; l++) { const int n = CELLS[l]; float* p = anew<float>(n * n * 2); for (int i = 0; i < n * n * 2; i++) p[i] = rnd();
      for (int y = 0; y < SIDE; y++) for (int x = 0; x < SIDE; x++) { const float fx = (float)x * n / SIDE, fy = (float)y * n / SIDE; const int cx = (int)fx, cy = (int)fy; float a = 9, b = 9; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { const float* q = p + (((cy + j + n) % n) * n + (cx + i + n) % n) * 2; const float dx = (float)(cx + i) + q[0] - fx, dy = (float)(cy + j) + q[1] - fy, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; } const float e = __builtin_sqrtf(b) - __builtin_sqrtf(a); s[y * SIDE + x] += PART[l] * (e > 0.55f ? 0 : 1 - e / 0.55f); } }
    for (int i = 0; i < SIDE * SIDE; i++) o[i] = (u8)(s[i] * 255);
  }
};
}

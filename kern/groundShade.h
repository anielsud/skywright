// The buildings' shade on the ground at Low and Medium, which have no shadow map (on the tablet the cheapest one cost 25-40 ms a frame): one picture that goes round and round over the ground, N x N tiles of
// SIDE m round the camera, a texel STEP m, read once by each pixel of the squares (gfx/materials/squares_low.mat). Red: how much of the sun the buildings take there; green: how closely they stand round it (the
// sky they take: the foot of a wall, a yard, an alley). Made of the buildings' boxes (solids.h), so every place has it, a building that comes down takes its shadow with it, and nothing is stored.
// A tile is drawn again when what it is made of differs: its boxes, or where the sun stands. A few are looked at each frame, the nearest that isn't there first.
// The shadows are laid as on level ground at each building's own foot; nothing falls on walls, roofs, trees or cars.
#pragma once
#include "solids.h"
#include "fmath.h"
namespace game {
struct GroundShade {
  static constexpr int N = 16, T = 64, M = 7, G = T + 2 * M, PX = N * T, FIRST = 4, EACH = 1, LOOKS = 2; static constexpr double STEP = 2, SIDE = T * STEP, LONGEST = 700, NEAR = 640, GONE = 880, LOW = 0.06; // (M: texels round a tile that its blur reads; FIRST, EACH: tiles drawn a frame till all are in, and after; LOOKS: those looked at; LONGEST: m a shadow reaches; NEAR, GONE: m from the camera where it starts to fade, and is gone; LOW: the lowest light that throws one)
  struct Tile { i32 i, j; u32 is; u8 in; };
  Tile t[N * N]; const Solids* of; i32 next, wait, sun[2]; bool full, ready; double lx, lz; struct Ready { i32 k; u8 px[T * T * 2]; } to[FIRST]; i32 nTo; u32 tex; float K[4], was[4]; float sh[G * G], by[G * G], tmp[G * G]; // (wait: the tile looked at next; lx, lz: m along the ground for each m of height; to: those drawn, for the renderer; K: the shader's shadeK)
  static int mod(int a) { return ((a % N) + N) % N; }
  static u32 mix(u32 h, u32 v) { h ^= v; h *= 16777619u; return h ^ h >> 15; }
  // the buildings that shade tile (i, j): f(each). Those far off only as tall as it takes to reach it
  template <class F> void those(Solids& S, int i, int j, F f) const {
    const double r = SIDE / 2 + M * STEP, cx = (i + .5) * SIDE, cz = (j + .5) * SIDE, l = hyp2(lx, lz), ux = l > 0 ? lx / l : 0, uz = l > 0 ? lz / l : 0; S.stamp++;
    const double ex = -ux * LONGEST, ez = -uz * LONGEST; const int i0 = (int)fl((lo(cx, cx + ex) - r) / 50), i1 = (int)fl((hi(cx, cx + ex) + r) / 50), j0 = (int)fl((lo(cz, cz + ez) - r) / 50), j1 = (int)fl((hi(cz, cz + ez) + r) / 50);
    for (int a = i0; a <= i1; a++) for (int b = j0; b <= j1; b++) {
      const double dx = (a + .5) * 50 - cx, dz = (b + .5) * 50 - cz, along = -(dx * ux + dz * uz), off = ab(-dx * uz + dz * ux); if (off > r * 1.42 + 36 || along < -r * 1.42 - 36) continue;
      const Solids::Square* c = S.square(a, b, false); if (!c) continue;
      for (int e = 0; e < c->k.n; e++) { Stand& s = S.s.p[c->k.p[e]]; if (s.seen == S.stamp) continue; s.seen = S.stamp; if (!s.on || s.h < 2) continue; const double away = hi(0, hyp2(s.x - cx, s.z - cz) - r * 1.42 - s.r); if (away > lo(s.h * l, LONGEST)) continue; f(c->k.p[e], s); }
    }
  }
  u32 made(Solids& S, int i, int j) const { u32 h = mix(mix(2166136261u, (u32)sun[0]), (u32)sun[1]); u32 all = 0; those(S, i, j, [&](int, const Stand& s) { all += mix(mix(mix(77, s.no), (u32)(i32)(s.h * 8)), (u32)s.np); }); return mix(h, all) | 1; }
  // a convex outline over the picture g (texels), as far as each texel is covered across
  static void fill(const double (*p)[2], int n, float* g, float v) {
    double top = 1e9, bot = -1e9; for (int k = 0; k < n; k++) { top = lo(top, p[k][1]); bot = hi(bot, p[k][1]); }
    for (int y = (int)hi(0, fl(top)); y <= (int)lo(G - 1, fl(bot)); y++) {
      const double c = lo(bot - 1e-6, hi(top + 1e-6, y + .5)); double a = 1e9, b = -1e9; for (int k = 0, m = n - 1; k < n; m = k++) { const double y0 = p[m][1], y1 = p[k][1]; if ((y0 > c) == (y1 > c)) continue; const double x = p[m][0] + (c - y0) / (y1 - y0) * (p[k][0] - p[m][0]); a = lo(a, x); b = hi(b, x); }
      const double tall = lo(bot, y + 1) - hi(top, y); if (b <= a || tall <= 0) continue; for (int x = (int)hi(0, fl(a)); x <= (int)lo(G - 1, fl(b)); x++) { const float in = (float)((lo(b, x + 1) - hi(a, x)) * tall) * v; float& q = g[y * G + x]; if (in > q) q = in; }
    }
  }
  // the hull of a box and of itself pushed to (sx, sz): six corners at most
  static int swept(const Block& b, double ox, double oz, double sx, double sz, double (*o)[2]) {
    double c[4][2]; static const int A[4] = {1, 1, -1, -1}, B[4] = {1, -1, -1, 1}; for (int k = 0; k < 4; k++) { c[k][0] = (b.x + b.ux * b.hl * A[k] - b.uz * b.hw * B[k] - ox) / STEP + M; c[k][1] = (b.z + b.uz * b.hl * A[k] + b.ux * b.hw * B[k] - oz) / STEP + M; } sx /= STEP; sz /= STEP;
    int n = 0; bool f[4]; double w = 0; for (int k = 0; k < 4; k++) { const int m = (k + 1) & 3; w += c[k][0] * c[m][1] - c[m][0] * c[k][1]; } for (int k = 0; k < 4; k++) { const int m = (k + 1) & 3; f[k] = ((c[m][1] - c[k][1]) * sx - (c[m][0] - c[k][0]) * sz) * w > 0; } // (the sides that face the way it is pushed)
    for (int k = 0; k < 4; k++) { const bool a = f[(k + 3) & 3], z = f[k]; const auto put = [&](bool on) { o[n][0] = c[k][0] + (on ? sx : 0); o[n++][1] = c[k][1] + (on ? sz : 0); }; if (a != z) { put(a); put(z); } else put(z); } return n;
  }
  void blur(float* g, int r) { const float w = 1.f / (2 * r + 1); for (int turn = 0; turn < 2; turn++) { const int dx = turn ? G : 1, dy = turn ? 1 : G; for (int y = 0; y < G; y++) { const float* p = g + y * dy; float s = 0; for (int x = 0; x < r; x++) s += p[x * dx]; for (int x = 0; x < G; x++) { if (x + r < G) s += p[(x + r) * dx]; if (x - r - 1 >= 0) s -= p[(x - r - 1) * dx]; tmp[y * dy + x * dx] = s * w; } } memcpy(g, tmp, sizeof tmp); } }
  void draw(Solids& S, int i, int j, u8* out) {
    memset(sh, 0, sizeof sh); memset(by, 0, sizeof by); const double ox = i * SIDE, oz = j * SIDE; const bool lit = lx != 0 || lz != 0;
    those(S, i, j, [&](int, const Stand& s) {
      const double l = hyp2(lx, lz) * s.h, k = l > LONGEST ? LONGEST / l : 1, sx = lx * s.h * k, sz = lz * s.h * k; const float close = (float)lo(1, s.h / 10); const Block whole = {s.x, s.z, s.ux, s.uz, s.hl, s.hw}; const int n = s.np ? s.np : 1;
      for (int q = 0; q < n; q++) { const Block& b = s.np ? s.part[q] : whole; double o[8][2]; int m = swept(b, ox, oz, 0, 0, o); fill(o, m, by, close); if (lit) { m = swept(b, ox, oz, sx, sz, o); fill(o, m, sh, 1); } }
    });
    blur(sh, 1); blur(by, 3); blur(by, 3); for (int y = 0; y < T; y++) for (int x = 0; x < T; x++) { const int at = (y + M) * G + x + M; *out++ = (u8)(lo(1.f, sh[at]) * 255 + .5f); *out++ = (u8)(lo(1.f, by[at]) * 255 + .5f); }
  }
  // the light's way (to it), as the frame's air has it
  void light(const double* l) { const double y = hi(l[1], LOW), k = l[1] > 0 ? smooth(0, LOW, l[1]) : 0; lx = -l[0] / y; lz = -l[2] / y; K[3] = (float)k; const i32 a = (i32)jround(lx * 60), b = (i32)jround(lz * 60); if (a != sun[0] || b != sun[1]) { sun[0] = a; sun[1] = b; } lx = sun[0] / 60.; lz = sun[1] / 60.; }
  // a frame: which tiles are drawn (to). know(k): a building's own boxes, one a frame at most
  template <class F> void frame(Solids& S, double x, double z, F know) {
    if (of != &S) { of = &S; memset(t, 0, sizeof t); full = ready = false; } nTo = 0; const int i0 = (int)fl(x / SIDE + .5) - N / 2, j0 = (int)fl(z / SIDE + .5) - N / 2; int left = full ? EACH : FIRST;
    K[0] = (float)(1 / (N * SIDE)); K[1] = (float)(GONE / (GONE - NEAR)); K[2] = (float)(1 / (GONE - NEAR)); const auto put = [&](int i, int j, u32 is) { Ready& r = to[nTo++]; r.k = mod(j) * N + mod(i); draw(S, i, j, r.px); t[r.k] = {i, j, is, 1}; left--; };
    while (left > 0) { int bi = 0, bj = 0; double most = 1e300; for (int j = j0; j < j0 + N; j++) for (int i = i0; i < i0 + N; i++) { const Tile& q = t[mod(j) * N + mod(i)]; if (q.in && q.i == i && q.j == j) continue; const double a = (i + .5) * SIDE - x, b = (j + .5) * SIDE - z, d = a * a + b * b; if (d < most) { most = d; bi = i; bj = j; } } if (most > 1e299) { full = true; break; } put(bi, bj, made(S, bi, bj)); }
    if (!full) return; bool asked = false; for (int q = 0; q < LOOKS && left > 0; q++) { wait = (wait + 1) % (N * N); const Tile& w = t[wait]; if (!asked) those(S, w.i, w.j, [&](int k, const Stand& s) { if (!asked && s.odd && !s.known) { asked = true; next = k; } }); if (asked && next >= 0) { know(next); next = -1; } const u32 is = made(S, w.i, w.j); if (is != w.is) put(w.i, w.j, is); }
  }
};
}

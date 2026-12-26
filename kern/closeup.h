// The ground round the camera: two squares of it that move with the camera (src/closeUpK.js opens them, src/gfx/layers/terrain.js draws them).
//   the patch: the baked grid itself (Hh; 21-57 m cells), P cells a side; its outer ring at the coarse core's own height, so the seam closes.
//     The core's pixels under it are left out (skip[0]).
//   the detail (#228): the baked grid's cells can't hold an 8 m road's embankments and cuttings, the shape of a junction, a kerb's worth of slope.
//     Physics stands on them (sampleToday: the road surface and its side slopes), so close to the camera this draws that very ground on a grid of DS
//     metres: the ground seen is the ground driven on. Its outer cells blend to the patch's heights, a skirt hangs from its edge for the cracks
//     between, and the patch's pixels under it are left out (skip[1]). Only while the camera is low enough for it to matter.
// The detail's points lie on one lattice over the whole place (multiples of DS) and a point's height depends only on where it is, and it moves a
// sixth of its side at a time: a point's height is worked out once and kept while the square is over it.
#pragma once
#include "squares.h"
#include "vec.h"

namespace game {
struct CloseUp {
  double skip[2][4], box[2][4]; i32 shown[2], ver[2], worked, P, D, pad; // (the page reads these: src/closeUpK.js)
  double DS, cover, lift;
  i32 at[2][2], placed[2], kept, ki, kj; // (placed: has a place; kept: raw and under are of the square at ki, kj)
  float *pos[2], *nor, *raw, *hs; u8 *under, *on; void* ix[2]; i32 nv[2], nix[2], wide[2]; i32* ring;
  static constexpr i32 BLEND = 4;

  // the index of a square of n points a side, then a skirt's: r points of ring, each below its own from n * n on
  template <class T> static T* square(int C, const i32* ring, int r) {
    const int n = C + 1; T *I = (T*)halloc((C * C + r) * 6 * sizeof(T)), *o = I;
    for (int j = 0; j < C; j++) for (int i = 0; i < C; i++) { const T a = j * n + i, b = a + n, c = b + 1, d = a + 1; *o++ = a; *o++ = b; *o++ = d; *o++ = b; *o++ = c; *o++ = d; }
    for (int k = 0; k < r; k++) { const int m = (k + 1) % r; const T a = ring[k], b = ring[m], a2 = n * n + k, b2 = n * n + m; *o++ = a; *o++ = a2; *o++ = b; *o++ = b; *o++ = a2; *o++ = b2; }
    return I;
  }
  void open(int p, int d, double ds, int city) {
    P = p; D = d; DS = ds; for (auto& s : skip) none(s);
    // how far past a road's footprint its meshes cover the ground: a city street's pavements too (their slabs come down to the ground where it falls away)
    cover = city ? R_SLAB + 1.5 : 1;
    // how far a point beside a road may rise over the lowest road point next to it: a 15% grade over a cell; a city's 5% (beside a pavement the open
    // ground is at the slabs' level, and a triangle rising 15% leant in over the slab's outer edge)
    lift = DS * (city ? 0.05 : 0.15);
    const int n = D + 1, r = 4 * D; ring = (i32*)halloc(r * 4); int k = 0;
    for (int i = 0; i < D; i++) ring[k++] = i; for (int j = 0; j < D; j++) ring[k++] = j * n + D; for (int i = D; i > 0; i--) ring[k++] = D * n + i; for (int j = D; j > 0; j--) ring[k++] = j * n;
    nv[0] = (P + 1) * (P + 1); nv[1] = n * n + r; nix[0] = P * P * 6; nix[1] = (D * D + r) * 6;
    for (int q = 0; q < 2; q++) { wide[q] = nv[q] > 65535; const int C = q ? D : P, m = q ? r : 0; ix[q] = wide[q] ? (void*)square<u32>(C, ring, m) : (void*)square<u16>(C, ring, m); pos[q] = (float*)halloc(nv[q] * 12); memset(pos[q], 0, nv[q] * 12); }
    nor = (float*)halloc(nv[1] * 12); memset(nor, 0, nv[1] * 12); raw = (float*)halloc(n * n * 4); hs = (float*)halloc(n * n * 4); under = (u8*)halloc(n * n); on = (u8*)halloc(n * n);
  }
  void close() { for (int q = 0; q < 2; q++) { hfree(pos[q]); hfree(ix[q]); } hfree(nor); hfree(raw); hfree(hs); hfree(under); hfree(on); hfree(ring); }
  static void none(double* s) { s[0] = s[1] = 1e9; s[2] = s[3] = -1e9; }
  void hide(int q) { shown[q] = 0; none(skip[q]); }
  void forget() { placed[0] = placed[1] = kept = 0; }
  // whether a square of C cells at i, j is still near enough to where it was put
  bool still(int q, int C, int i, int j) const { return shown[q] && placed[q] && ab(i - at[q][0]) < C / 6.0 && ab(j - at[q][1]) < C / 6.0; }
  void put(int q, int i, int j, double x, double z, double e) { at[q][0] = i; at[q][1] = j; placed[q] = shown[q] = 1; ver[q]++; double* b = box[q]; b[0] = x; b[1] = z; b[2] = x + e; b[3] = z + e; }

  static double coarse(double x, double z) { const double h = sampleCoarse(GND, x, z); return h == h ? h : m_outside(x, z); } // (the place's very edge: the land past it)
  void patch(double x, double z) {
    const double st = GND.hStep, half = GND.half, out = half + P * st * 0.3; const int R = GND.hR;
    if (ab(x) > out || ab(z) > out) return hide(0);
    const int i0 = (int)hi(0, lo(R - P, jround((x + half) / st) - P / 2)), j0 = (int)hi(0, lo(R - P, jround((z + half) / st) - P / 2)); // (on the baked grid, inside the core)
    if (still(0, P, i0, j0)) return;
    float* p = pos[0];
    for (int j = 0; j <= P; j++) for (int i = 0; i <= P; i++, p += 3) { const double X = -half + (i0 + i) * st, Z = -half + (j0 + j) * st; p[0] = X; p[2] = Z; p[1] = i == 0 || j == 0 || i == P || j == P ? coarse(X, Z) : GND.Hh[(j0 + j) * (R + 1) + i0 + i]; }
    put(0, i0, j0, -half + i0 * st, -half + j0 * st, P * st); memcpy(skip[0], box[0], 32); skip[0][2] = -half + (i0 + P) * st; skip[0][3] = -half + (j0 + P) * st;
  }

  // the ground physics stands on at (x, z); base: what the patch draws there (the baked grid alone); by: a road's meshes cover it
  double ground(double x, double z, double& base, u8& by) const {
    base = triAt(GND.Hh, GND.hR + 1, (x + GND.half) / GND.hStep, (z + GND.half) / GND.hStep); const double h = cityAt(GND, x, z, base);
    if (GND.rs && rQ(*GND.rs, x, z)) { by = GND.rs->e < cover; return rOver(*GND.rs, h); } by = 0; return h;
  }
  // Under the roads (hidden by their ribbons, which lie on this ground at their own points, 8 m apart) a point is at the lowest of its neighbours also
  // under one, so that a triangle bridging a narrow dip (where two roads' footprints overlap at different heights) can't rise through the ribbon between
  // them. Beside them, no higher than the lowest road next to it and `lift`: where a road runs just below another's embankment (a switchback) the ground
  // steps up between them by metres, and a triangle across that step leant in over the lower road's edge.
  static float low(const float* h, const u8* on, int k, int n, double lift) {
    double m = INF; for (int b = -n; b <= n; b += n) for (int a = -1; a <= 1; a++) { const int q = k + b + a; if (on[q] && h[q] < m) m = h[q]; }
    return m == INF ? h[k] : lo(h[k], on[k] ? m : m + lift);
  }
  void detail(double x, double y, double z) {
    const double ext = D * DS, lim = GND.half - ext / 2 - 10; const int B = BLEND, n = D + 1;
    if (!(ab(x) < lim && ab(z) < lim) || !shown[0] || y - gridAt(x, z) > ext * 0.75) return hide(1);
    const int i0 = (int)jround(x / DS) - D / 2, j0 = (int)jround(z / DS) - D / 2; if (still(1, D, i0, j0)) return;
    const double x0 = i0 * DS, z0 = j0 * DS, *s = skip[0];
    if (x0 < s[0] || z0 < s[1] || x0 + ext > s[2] || z0 + ext > s[3]) return hide(1); // (inside the patch, which moves in bigger steps: wait for it to catch up)
    if (squares::covered(x0, z0, x0 + ext, z0 + ext)) return hide(1); // (all of it the new ground's squares)
    /* what else draws this ground, asked here: hide(1) where all of the square x0, z0 .. x0 + ext, z0 + ext is drawn by something finer */
    // each point's height: those the square was over already as they were; a place in raw is the lattice's own, the square laid over it again and again
    auto wrap = [&](int v) { v %= n; return v < 0 ? v + n : v; };
    worked = 0; double base;
    for (int j = 0; j < n; j++) { const int J = j0 + j, row = wrap(J) * n; const bool had = kept && J >= kj && J < kj + n;
      for (int i = 0; i < n; i++) { const int I = i0 + i; if (had && I >= ki && I < ki + n) continue; const int k = row + wrap(I); raw[k] = ground(I * DS, J * DS, base, under[k]); worked++; } }
    kept = 1; ki = i0; kj = j0;
    for (int j = 0, k = 0; j < n; j++) { const int row = wrap(j0 + j) * n; for (int i = 0, c = wrap(i0); i < n; i++, k++, c = c + 1 == n ? 0 : c + 1) { hs[k] = raw[row + c]; on[k] = under[row + c]; } }
    // its rim, from the patch's own heights in
    for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) {
      const int e = lo(lo(i, j), lo(D - i, D - j)); if (e >= B) { i = D - B; continue; }
      u8 by; const double g = ground(x0 + i * DS, z0 + j * DS, base, by); worked++; hs[j * n + i] = e ? base + (g - base) * smooth(0, B, e) : base;
    }
    float *p = pos[1], *N = nor;
    for (int j = 0, k = 0; j < n; j++) for (int i = 0; i < n; i++, k++, p += 3) { p[0] = x0 + i * DS; p[2] = z0 + j * DS; p[1] = i >= B && j >= B && i <= D - B && j <= D - B ? low(hs, on, k, n, lift) : hs[k]; }
    p = pos[1];
    for (int j = 0, k = 0; j < n; j++) { const int a = j ? n : 0, b = j < D ? n : 0; const double dz = DS * ((a + b) / n);
      for (int i = 0; i < n; i++, k++, N += 3) { const int l = i > 0, r = i < D; const double nx = -((double)p[(k + r) * 3 + 1] - p[(k - l) * 3 + 1]) / (DS * (l + r)), nz = -((double)p[(k + b) * 3 + 1] - p[(k - a) * 3 + 1]) / dz, L = sq(nx * nx + 1 + nz * nz); N[0] = nx / L; N[1] = 1 / L; N[2] = nz / L; } }
    for (int r = 0; r < 4 * D; r++) { const int a = ring[r] * 3, o = (n * n + r) * 3; memcpy(p + o, p + a, 12); p[o + 1] = (double)p[a + 1] - 1; memcpy(nor + o, nor + a, 12); }
    put(1, i0, j0, x0, z0, ext); const double in = B * DS * 0.5; skip[1][0] = x0 + in; skip[1][1] = z0 + in; skip[1][2] = x0 + ext - in; skip[1][3] = z0 + ext - in;
  }
};
EX(cuNew) CloseUp* cuNew(int P, int D, double DS, int city) { CloseUp* c = (CloseUp*)halloc(sizeof(CloseUp)); memset((void*)c, 0, sizeof *c); c->open(P, D, DS, city); return c; }
// how big they are at a quality (0 Low .. 3 Ultra): the patch's cells a side; the detail's, and how far apart its points are
EX(cuSize) const double* cuSize(int tier) { static const double HOW[4][3] = {{80, 96, 4}, {128, 128, 3}, {192, 192, 2.5}, {256, 256, 2}}; return HOW[tier < 0 ? 0 : tier > 3 ? 3 : tier]; }
EX(cuFree) void cuFree(CloseUp* c) { c->close(); hfree(c); }
EX(cuForget) void cuForget(CloseUp* c) { c->forget(); }
// the camera, a frame
EX(cuStep) void cuStep(CloseUp* c, double x, double y, double z) { c->patch(x, z); c->detail(x, y, z); }
// square q's arrays (what: 0 positions, 1 normals, 2 index), and how many: points, indices, whether those are 4 bytes each
EX(cuAt) const void* cuAt(CloseUp* c, int q, int what) { return what == 2 ? c->ix[q] : what ? (q ? c->nor : 0) : c->pos[q]; }
EX(cuMany) int cuMany(CloseUp* c, int q, int what) { return what == 2 ? c->wide[q] : what ? c->nix[q] : c->nv[q]; }
// the lattice's own points I0.., J0.., m a side, before the roads' rule (the checks: tools/test/roadcheck.js)
EX(cuRaw) void cuRaw(CloseUp* c, double DS, int I0, int J0, int m, float* h, u8* on) { double b; for (int j = 0; j < m; j++) for (int i = 0; i < m; i++, h++, on++) *h = c->ground((I0 + i) * DS, (J0 + j) * DS, b, *on); }
}

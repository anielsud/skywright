// A floor for the flat sea in a grid of heights (realworld.js carveFlatSea): big flat runs at the water's level sink under it, deeper further from
// the nearest dry sample; small ones are low ground, left alone. The place's own grids (kern/netGrid.h) and the streamed tiles' (kern/geo.h).
#pragma once
#include "mem.h"
#include "simd.h"
#include "runs.h"
// (a row's distances from the row before it on the way (P: the one above, then below), four at a time; then along the row. Floats all the way: a sum
// of two floats, and the least of several, come out the same rounded before as after, but not a diagonal's, a double's step)
static void rowDist(float* D, const float* P, int n, int dir) {
  if (P) { const v128_t one = wasm_f32x4_splat(1), r2 = wasm_f64x2_splat(1.4142135623730951); auto diag = [&](v128_t v) { return wasm_i64x2_shuffle(wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(wasm_f64x2_promote_low_f32x4(v), r2)), wasm_f32x4_demote_f64x2_zero(wasm_f64x2_add(wasm_f64x2_promote_low_f32x4(wasm_i32x4_shuffle(v, v, 2, 3, 2, 3)), r2)), 0, 2); }; int i = 1;
    auto one_ = [&](int q) { double d = lo(D[q], P[q] + 1.0); if (q > 0) d = lo(d, P[q - 1] + 1.4142135623730951); if (q < n - 1) d = lo(d, P[q + 1] + 1.4142135623730951); D[q] = (float)d; }; one_(0);
    for (; i + 5 <= n; i += 4) { const v128_t d = wasm_v128_load(D + i); if (!wasm_v128_any_true(d)) continue; wasm_v128_store(D + i, wasm_f32x4_pmin(wasm_f32x4_pmin(d, wasm_f32x4_add(wasm_v128_load(P + i), one)), wasm_f32x4_pmin(diag(wasm_v128_load(P + i - 1)), diag(wasm_v128_load(P + i + 1))))); } for (; i < n; i++) one_(i); }
  float v = 1e9f; if (dir > 0) for (int i = 0; i < n; i++) { const float d = D[i], e = v + 1; v = d < e ? d : e; D[i] = v; } else for (int i = n - 1; i >= 0; i--) { const float d = D[i], e = v + 1; v = d < e ? d : e; D[i] = v; }
}
EX(sea) int sea(float* H, int n, double sp, double wl, double k, double dmax, int minRun) {
  areset(); const int NN = n * n; u8* flat = azero<u8>(NN + 8); float* D = anew<float>(NN + 4); bool any = false; auto eight = [](const u8* p) { u64 v; memcpy(&v, p, 8); return v; };
  runs(NN, [&](int a, int b) { const v128_t w = wasm_f64x2_splat(wl), t = wasm_f64x2_splat(0.07), dry = wasm_f64x2_splat(wl + 0.07), far = wasm_f32x4_splat(1e9f); int q = a, f = 0;
    for (; q + 4 <= b; q += 4) { const v128_t v = wasm_v128_load(H + q), l = wasm_f64x2_promote_low_f32x4(v), h = wasm_f64x2_promote_low_f32x4(wasm_i32x4_shuffle(v, v, 2, 3, 2, 3)); wasm_v128_store(D + q, wasm_v128_andnot(far, wasm_i32x4_shuffle(wasm_f64x2_gt(l, dry), wasm_f64x2_gt(h, dry), 0, 2, 4, 6)));
      const v128_t m = wasm_i32x4_shuffle(wasm_f64x2_lt(wasm_f64x2_abs(wasm_f64x2_sub(l, w)), t), wasm_f64x2_lt(wasm_f64x2_abs(wasm_f64x2_sub(h, w)), t), 0, 2, 4, 6); const int g = wasm_i32x4_bitmask(m); if (g) { f = 1; for (int c = 0; c < 4; c++) flat[q + c] = g >> c & 1; } }
    for (; q < b; q++) { D[q] = H[q] > wl + 0.07 ? 0 : 1e9f; if (ab(H[q] - wl) < 0.07) flat[q] = f = 1; } any = any || f; }); if (!any) return 0;
  // (runs found a row's stretch at a time: the same runs, so the same sizes)
  struct Sp { i32 a, b; }; Vec<Sp> st, run;
  auto fill = [&](int s) { int m = 0; st.n = run.n = 0; auto grow = [&](int q) { const int r0 = q - q % n, r1 = r0 + n - 1; int a = q, b = q; while (a > r0 && flat[a - 1] == 1) a--; while (b < r1 && flat[b + 1] == 1) b++; memset(flat + a, 3, b - a + 1); m += b - a + 1; run.push({a, b}); st.push({a, b}); return b; }; grow(s);
    while (st.n) { const Sp e = st[--st.n]; if (e.a >= n) for (int q = e.a - n; q <= e.b - n; q++) if (flat[q] == 1) q = grow(q); if (e.a < NN - n) for (int q = e.a + n; q <= e.b + n; q++) if (flat[q] == 1) q = grow(q); }
    const u8 v = m >= minRun ? 2 : 4; for (int i = 0; i < run.n; i++) memset(flat + run[i].a, v, run[i].b - run[i].a + 1); };
  runs(NN, [&](int a, int b) { for (int s = a; s < b; s++) { if (!(s & 7)) while (s + 8 < b && !eight(flat + s)) s += 8; if (flat[s] == 1) hot(fill, s); } });
  // (the distance, in samples, to the nearest dry one: down the rows, then up)
  auto down = [=](int j) { rowDist(D + j * n, j ? D + (j - 1) * n : 0, n, 1); }; for (int j = 0; j < n; j++) hot(down, j); auto up = [=](int j) { rowDist(D + j * n, j < n - 1 ? D + (j + 1) * n : 0, n, -1); }; for (int j = n - 1; j >= 0; j--) hot(up, j);
  int c = 0; runs(NN, [&](int a, int b) { int m = 0; for (int q = a; q < b; q++) { if (!(q & 7)) while (q + 8 < b && !eight(flat + q)) q += 8; if (flat[q] == 2) { H[q] = (float)(wl - 1.2 - lo(dmax, D[q] * sp * k)); m++; } } c += m; }); return c;
}

// A baked road network's columns in a module's memory (src/netCols.js: the page's cols are views of them), and what is asked
// of all of it at load: which roads the baked layout has whole, the points' cells, the traffic's lanes, the city's signals. The
// same operations in the same order on doubles as the JavaScript named by each part, so the same bits (tools/test/netkern.js).
#pragma once
#include "mem.h"
#include "simd.h"
#include "runs.h"
// (the page's own tan and atan2: their last bit is the engine's, fused multiply-adds in an arm64 build's; near: src/netK.js)
#define PAGE(n) extern "C" __attribute__((import_module("page"), import_name(#n)))
#ifdef __wasm__
PAGE(tan) double m_tan(double x); PAGE(atan2) double m_atan2(double y, double x); PAGE(near) int m_near(double y, double y0);
#else
#include <math.h>
static double m_tan(double x) { return tan(x); } static double m_atan2(double y, double x) { return atan2(y, x); } int m_near(double y, double y0);
#endif

enum { P_MINOR = 1, P_NOBOX = 2, P_HIGHWAY = 4, P_BAKED = 8, P_CLOSED = 16, P_MAIN = 32, P_STREET = 64, P_RAIL = 128, P_TUNNEL = 256 }; // (src/netK.js PF; bits 9 and 10: the surface)
struct Prop { double width, rank, pave, lift, flags, oneway; inline int f() const { return (int)flags; } }; // (a distinct set of a road's plain values; rank: NaN none)
struct Net {
  i32 R, P; const i32 *start, *jStart, *jj, *pi; const double *x, *y, *z; const u8 *pf, *lay, *any; const Prop* pr; const double* bb; // (pf: 1 bridge, 2 span, 4 tube; lay: the baked layout has it whole; bb: x0, x1, z0, z1 a road)
  inline const Prop& prop(int k) const { return pr[pi[k]]; }
};
static Net N; static iptr OUT[32];
EX(netOut) iptr* netOut() { return OUT; }
static inline void give(int q, const void* p) { OUT[q] = (iptr)p; }
EX(netSet) void netSet(int R, int P, const i32* start, const i32* jStart, const i32* jj, const i32* pi, const double* x, const double* y, const double* z, const u8* pf, const u8* any, const Prop* pr, const double* bb, const u8* lay) { N = {R, P, start, jStart, jj, pi, x, y, z, pf, lay, any, pr, bb}; }

// ---- opening the file (netCols.js openNet): a column's four byte planes together, un-zigzagged, each road's second differences
// summed back (its first point as it is, the next one's difference, then differences of differences), in steps of 1 / q m
struct ColAt { int k; i32 v, d; };
template <class T> HOT static void colPart(const u8* b, int P, const i32* start, double q, T* C, int i, int m, ColAt& at) {
  const u8 *b0 = b, *b1 = b + P, *b2 = b1 + P, *b3 = b2 + P; const v128_t vq = wasm_f64x2_splat(q), one = wasm_i32x4_splat(1); static i32 w[2048]; int k = at.k, j = 0; i32 v = at.v, d = at.d; // (each step a loop of its own)
  for (; j + 16 <= m; j += 16) {
    const v128_t A = wasm_v128_load(b0 + i + j), B = wasm_v128_load(b1 + i + j), D = wasm_v128_load(b2 + i + j), E = wasm_v128_load(b3 + i + j);
    const v128_t l0 = wasm_i8x16_shuffle(A, B, 0, 16, 1, 17, 2, 18, 3, 19, 4, 20, 5, 21, 6, 22, 7, 23), l1 = wasm_i8x16_shuffle(A, B, 8, 24, 9, 25, 10, 26, 11, 27, 12, 28, 13, 29, 14, 30, 15, 31), h0 = wasm_i8x16_shuffle(D, E, 0, 16, 1, 17, 2, 18, 3, 19, 4, 20, 5, 21, 6, 22, 7, 23), h1 = wasm_i8x16_shuffle(D, E, 8, 24, 9, 25, 10, 26, 11, 27, 12, 28, 13, 29, 14, 30, 15, 31);
    const v128_t U[4] = {wasm_i16x8_shuffle(l0, h0, 0, 8, 1, 9, 2, 10, 3, 11), wasm_i16x8_shuffle(l0, h0, 4, 12, 5, 13, 6, 14, 7, 15), wasm_i16x8_shuffle(l1, h1, 0, 8, 1, 9, 2, 10, 3, 11), wasm_i16x8_shuffle(l1, h1, 4, 12, 5, 13, 6, 14, 7, 15)};
    for (int g = 0; g < 4; g++) wasm_v128_store(w + j + g * 4, wasm_v128_xor(wasm_u32x4_shr(U[g], 1), wasm_i32x4_neg(wasm_v128_and(U[g], one))));
  }
  for (; j < m; j++) { const u32 u = b0[i + j] | b1[i + j] << 8 | b2[i + j] << 16 | (u32)b3[i + j] << 24; w[j] = (i32)(u >> 1) ^ -(i32)(u & 1); }
  for (j = 0; j < m;) { while (k < N.R && start[k] < i + j) k++; if (k < N.R && start[k] == i + j) { while (k < N.R && start[k] == i + j) k++; v = w[j++]; d = 0; } const int e = k < N.R && start[k] < i + m ? start[k] - i : m; for (; j < e; j++) { d = (i32)((u32)d + (u32)w[j]); v = (i32)((u32)v + (u32)d); w[j] = v; } }
  for (j = 0; j + 4 <= m; j += 4) { const v128_t s = wasm_v128_load(w + j), a = wasm_f64x2_div(wasm_f64x2_convert_low_i32x4(s), vq), c = wasm_f64x2_div(wasm_f64x2_convert_low_i32x4(wasm_i32x4_shuffle(s, s, 2, 3, 2, 3)), vq);
    if (sizeof(T) == 8) { wasm_v128_store(C + i + j, a); wasm_v128_store(C + i + j + 2, c); } else { const v128_t fa = wasm_f32x4_demote_f64x2_zero(a), fc = wasm_f32x4_demote_f64x2_zero(c); wasm_v128_store(C + i + j, wasm_i64x2_shuffle(fa, fc, 0, 2)); } }
  for (; j < m; j++) C[i + j] = (T)(w[j] / q);
  at = {k, v, d};
}
template <class T> static void column(const u8* b, int P, const i32* start, double q, T* C) { ColAt at = {0, 0, 0}; runs(P, [&](int i, int e) { colPart(b, P, start, q, C, i, e - i, at); }); }
EX(columnD) void columnD(const u8* b, double q, double* C) { column(b, N.P, N.start, q, C); }
EX(columnF) void columnF(const u8* b, double q, float* C) { column(b, N.P, N.start, q, C); }
// every road's bits of its points together (any), its bounds (bb)
EX(netScan) void netScan(u8* any, double* bb) {
  runs(N.R, [=](int k0, int k1) { for (int k = k0; k < k1; k++) { const int a = N.start[k], e = N.start[k + 1]; int b = 0; v128_t xl = wasm_f64x2_splat(INF), xh = wasm_f64x2_splat(-INF), zl = xl, zh = xh; int i = a;
    for (; i + 1 < e; i += 2) { b |= N.pf[i] | N.pf[i + 1]; const v128_t x = wasm_v128_load(N.x + i), z = wasm_v128_load(N.z + i); xl = wasm_f64x2_pmin(xl, x); xh = wasm_f64x2_pmax(xh, x); zl = wasm_f64x2_pmin(zl, z); zh = wasm_f64x2_pmax(zh, z); }
    double* o = bb + k * 4; o[0] = lo(wasm_f64x2_extract_lane(xl, 0), wasm_f64x2_extract_lane(xl, 1)); o[1] = hi(wasm_f64x2_extract_lane(xh, 0), wasm_f64x2_extract_lane(xh, 1)); o[2] = lo(wasm_f64x2_extract_lane(zl, 0), wasm_f64x2_extract_lane(zl, 1)); o[3] = hi(wasm_f64x2_extract_lane(zh, 0), wasm_f64x2_extract_lane(zh, 1));
    if (i < e) { b |= N.pf[i]; o[0] = lo(o[0], N.x[i]); o[1] = hi(o[1], N.x[i]); o[2] = lo(o[2], N.z[i]); o[3] = hi(o[3], N.z[i]); } any[k] = (u8)b; } });
  N.any = any; N.bb = bb;
}

// ---- the baked layout's chunks (World.layGrid, layoutBox, layoutAround)
struct Lay { double S; i32 i0, j0, n, m; const u8* b; }; static Lay LG;
EX(laySet) void laySet(double S, int i0, int j0, int n, int m, const u8* b) { LG = {S, i0, j0, n, m, b}; }
static inline bool layIn(double a, double b, double c, double d) { if (!(a >= 0 && c >= 0 && b < LG.n && d < LG.m)) return false; for (int j = (int)c; j <= (int)d; j++) for (int i = (int)a; i <= (int)b; i++) if (!LG.b[j * LG.n + i]) return false; return true; }
static inline bool layBox(double x0, double z0, double x1, double z1) { const double S = LG.S; return layIn(fl(x0 / S) - LG.i0, fl(x1 / S) - LG.i0, fl(z0 / S) - LG.j0, fl(z1 / S) - LG.j0); }
static inline bool around(double x, double z, double m) { return layBox(x - m, z - m, x + m, z + m); }
// roads.js layAll: every road that lies in baked chunks with room m either side at each point (its bounds in them: it does;
// its bounds past the grid: one of its points is too)
EX(layRoads) void layRoads(u8* o) {
  runs(N.R, [=](int k0, int k1) { for (int k = k0; k < k1; k++) { const double m = N.prop(k).width / 2 + 50, *b = N.bb + k * 4, S = LG.S; if (N.start[k + 1] == N.start[k]) { o[k] = 1; continue; }
    const double a0 = fl((b[0] - m) / S) - LG.i0, a1 = fl((b[1] + m) / S) - LG.i0, c0 = fl((b[2] - m) / S) - LG.j0, c1 = fl((b[3] + m) / S) - LG.j0; if (!(a0 >= 0 && c0 >= 0 && a1 < LG.n && c1 < LG.m)) { o[k] = 0; continue; }
    bool in = layIn(a0, a1, c0, c1); if (!in) { in = true; double pa = __builtin_nan(""), pb = 0, pc = 0, pd = 0; for (int i = N.start[k]; i < N.start[k + 1] && in; i++) { const double x = N.x[i], z = N.z[i], a = fl((x - m) / S), e = fl((x + m) / S), c = fl((z - m) / S), d = fl((z + m) / S); if (a == pa && e == pb && c == pc && d == pd) continue; in = around(x, z, m); pa = a; pb = e; pc = c; pd = d; } } o[k] = in; } });
  N.lay = o;
}
// the roads the grids' jobs read, one after another (kern/netGrid.h, its own instance): those not in the layout whole, and those that
// are with a deck or a tube. all: every one. Their count; OUT: 0 numbers, 1 starts, 2 x, 3 y, 4 z, 5 pf, 6 in the layout, 7 props, 8 points
EX(gather) int gather() {
  areset(); int n = 0, p = 0; i32* id = anew<i32>(N.R); for (int k = 0; k < N.R; k++) if (!N.lay || !N.lay[k] || (N.any[k] & 5)) { id[n++] = k; p += N.start[k + 1] - N.start[k]; }
  i32 *s = anew<i32>(n + 1), *pi = anew<i32>(n); double *x = anew<double>(p), *y = anew<double>(p), *z = anew<double>(p); u8 *f = anew<u8>(p), *l = anew<u8>(n); p = 0;
  for (int q = 0; q < n; q++) { const int k = id[q], a = N.start[k], c = N.start[k + 1] - a; s[q] = p; pi[q] = N.pi[k]; l[q] = N.lay ? N.lay[k] : 0; memcpy(x + p, N.x + a, c * 8); memcpy(y + p, N.y + a, c * 8); memcpy(z + p, N.z + a, c * 8); memcpy(f + p, N.pf + a, c); p += c; }
  s[n] = p; give(0, id); give(1, s); give(2, x); give(3, y); give(4, z); give(5, f); give(6, l); give(7, pi); OUT[8] = p; return n;
}

// a list of counts, each made the sum of those up to it (n steps past the first)
HOT static void sumPart(i32* s, int a, int b) { i32 v = s[a]; for (int q = a; q < b; q++) s[q + 1] = v += s[q + 1]; }
static void summed(i32* s, int n) { runs(n, [=](int a, int b) { sumPart(s, a, b); }); }
// ---- the points by 40 m cell (world.js buildTerrain, World.roadHash): the network's, then ne more (ex, ez: the railways'). pos: each point's
// place in the cells' order. OUT: 0 the cells' starts, 1-4 i0, j0, nI, nJ. Returns nI * nJ + 1
EX(cells) int cells(double C, const double* ex, const double* ez, int ne, i32* pos) {
  double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int k = 0; k < N.R; k++) { const double* b = N.bb + k * 4; x0 = lo(x0, b[0]); x1 = hi(x1, b[1]); z0 = lo(z0, b[2]); z1 = hi(z1, b[3]); }
  for (int i = 0; i < ne; i++) { x0 = lo(x0, ex[i]); x1 = hi(x1, ex[i]); z0 = lo(z0, ez[i]); z1 = hi(z1, ez[i]); }
  const int i0 = (int)fl(x0 / C), j0 = (int)fl(z0 / C), nI = (int)fl(x1 / C) - i0 + 1, nJ = (int)fl(z1 / C) - j0 + 1, nc = nI * nJ; i32* s = azero<i32>(nc + 2);
  runs(N.P, [=](int p0, int p1) { const v128_t c = wasm_f64x2_splat(C), vi = wasm_i32x4_splat(i0), vj = wasm_i32x4_splat(j0), vn = wasm_i32x4_splat(nI); int i = p0;
  for (; i + 3 < p1; i += 4) { const v128_t a = wasm_i32x4_trunc_sat_f64x2_zero(wasm_f64x2_floor(wasm_f64x2_div(wasm_v128_load(N.x + i), c))), b = wasm_i32x4_trunc_sat_f64x2_zero(wasm_f64x2_floor(wasm_f64x2_div(wasm_v128_load(N.x + i + 2), c))), d = wasm_i32x4_trunc_sat_f64x2_zero(wasm_f64x2_floor(wasm_f64x2_div(wasm_v128_load(N.z + i), c))), e = wasm_i32x4_trunc_sat_f64x2_zero(wasm_f64x2_floor(wasm_f64x2_div(wasm_v128_load(N.z + i + 2), c)));
    wasm_v128_store(pos + i, wasm_i32x4_add(wasm_i32x4_mul(wasm_i32x4_sub(wasm_i64x2_shuffle(d, e, 0, 2), vj), vn), wasm_i32x4_sub(wasm_i64x2_shuffle(a, b, 0, 2), vi))); }
  for (; i < p1; i++) pos[i] = ((int)fl(N.z[i] / C) - j0) * nI + (int)fl(N.x[i] / C) - i0;
  for (i = p0; i < p1; i++) s[pos[i] + 2]++; });
  for (int q = 0; q < ne; q++) pos[N.P + q] = ((int)fl(ez[q] / C) - j0) * nI + (int)fl(ex[q] / C) - i0; for (int q = N.P; q < N.P + ne; q++) s[pos[q] + 2]++;
  summed(s + 2, nc - 1); runs(N.P + ne, [=](int a, int b) { for (int q = a; q < b; q++) pos[q] = s[pos[q] + 1]++; }); // (counted two on, placed one on: left at each cell's start)
  give(0, s); OUT[1] = i0; OUT[2] = j0; OUT[3] = nI; OUT[4] = nJ; return nc + 1;
}

// ---- the traffic's lanes (src/roadLanes.js RoadLanes): OUT 0-7 road, a, b, piece, from, to, fwd, len, 8 cum; 9, 10 the lanes at each node leaving
// it (starts, lanes), 11, 12 arriving; 13 the pieces at a node; 14-17 the 400 m cells' x0, z0, W, H, 18, 19 their starts and lanes; 20 top, 21 slots
struct Lanes { int n, top, slots; i32 *road, *a, *b, *piece, *from, *to, *os, *ol, *is, *il; u8* fwd; }; static Lanes LN;
static inline int slotOf(int k) { return k >= 0 ? k : LN.top - k; }
static void byNode(const i32* key, int n, i32*& s, i32*& at) { s = azero<i32>(LN.slots + 1); at = anew<i32>(n + 1); i32 *const S = s, *const A = at; runs(n, [=](int a, int b) { for (int i = a; i < b; i++) S[slotOf(key[i]) + 1]++; }); summed(s, LN.slots); i32* w = anew<i32>(LN.slots + 1); memcpy(w, s, LN.slots * 4); runs(n, [=](int a, int b) { for (int i = a; i < b; i++) A[w[slotOf(key[i])]++] = i; }); }
EX(lanes) int lanes() {
  areset(); int cap = 0, top = 0, mj = 0; for (int k = 0; k < N.R; k++) { const int c = N.jStart[k + 1] - N.jStart[k], m = N.start[k + 1] - N.start[k]; const Prop& p = N.prop(k); if (c > mj) mj = c; if (m < 2 || (p.f() & (P_RAIL | P_MINOR))) continue; int in = 1; for (int q = N.jStart[k]; q < N.jStart[k + 1]; q++) in += N.jj[q * 2] > 0 && N.jj[q * 2] < m - 1; cap += in * (p.oneway ? 1 : 2); } for (int q = 0; q < N.jStart[N.R]; q++) if (N.jj[q * 2 + 1] >= top) top = N.jj[q * 2 + 1] + 1;
  Lanes& L = LN; L.top = top; L.slots = top + 2 * N.R + 2; i32 *cut = anew<i32>(mj + 2), *node = anew<i32>(mj + 2);
  L.road = anew<i32>(cap); L.a = anew<i32>(cap); L.b = anew<i32>(cap); L.piece = anew<i32>(cap); L.from = anew<i32>(cap); L.to = anew<i32>(cap); L.fwd = anew<u8>(cap); double *len = anew<double>(cap), *cum = anew<double>(cap), acc = 0; int n = 0, np = 0;
  auto road = [&](int k) {
    const int p0 = N.start[k], m = N.start[k + 1] - p0; const Prop& pr = N.prop(k);
    int c = 1, end = -(2 * k + 2); cut[0] = 0; node[0] = -(2 * k + 1);
    for (int q = N.jStart[k]; q < N.jStart[k + 1]; q++) { const int j = N.jj[q * 2], nd = N.jj[q * 2 + 1]; if (j == 0) node[0] = nd; else if (j == m - 1) end = nd; else if (j > 0 && j < m - 1) { int i = c++; while (i > 1 && cut[i - 1] > j) { cut[i] = cut[i - 1]; node[i] = node[i - 1]; i--; } cut[i] = j; node[i] = nd; } }
    for (int i = c - 1; i > 1; i--) if (cut[i] == cut[i - 1]) node[i - 1] = node[i];
    cut[c] = m - 1; node[c] = end; c++; const double ow = pr.oneway;
    for (int i = 0; i + 1 < c; i++) {
      double l = 0; for (int q = p0 + cut[i], e = p0 + cut[i + 1]; q < e; q++) { const double dx = N.x[q + 1] - N.x[q], dz = N.z[q + 1] - N.z[q]; l += sq(dx * dx + dz * dz); }
      if (cut[i + 1] <= cut[i] || l < 0.5) continue;
      for (int f = 1; f >= 0; f--) { if (f ? ow < 0 : ow > 0) continue; L.road[n] = k; L.a[n] = cut[i]; L.b[n] = cut[i + 1]; L.fwd[n] = f; L.piece[n] = np; L.from[n] = node[f ? i : i + 1]; L.to[n] = node[f ? i + 1 : i]; len[n] = l; cum[n] = acc += l; n++; }
      np++;
    }
  };
  for (int k = 0; k < N.R; k++) if (N.start[k + 1] - N.start[k] >= 2 && !(N.prop(k).f() & (P_RAIL | P_MINOR))) hot(road, k);
  L.n = n; byNode(L.from, n, L.os, L.ol); byNode(L.to, n, L.is, L.il);
  u16* D = azero<u16>(L.slots); runs(n, [=](int a, int b) { for (int i = a; i < b; i++) if (!i || LN.piece[i] != LN.piece[i - 1]) { D[slotOf(LN.from[i])]++; D[slotOf(LN.to[i])]++; } });
  i32 *cx = anew<i32>(n), *cz = anew<i32>(n); int x0 = 0x7fffffff, x1 = -0x7fffffff, z0 = x0, z1 = x1;
  runs(n, [&](int a, int b) { for (int i = a; i < b; i++) { const int p = N.start[L.road[i]] + (L.fwd[i] ? L.a[i] : L.b[i]), u = cx[i] = (int)fl(N.x[p] / 400), v = cz[i] = (int)fl(N.z[p] / 400); if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < z0) z0 = v; if (v > z1) z1 = v; } });
  const int W = n ? x1 - x0 + 1 : 0, H = n ? z1 - z0 + 1 : 0; i32 *cs = azero<i32>(W * H + 1), *ca = anew<i32>(n), *w = anew<i32>(W * H + 1); for (int i = 0; i < n; i++) cs[(cz[i] - z0) * W + cx[i] - x0 + 1]++; for (int c = 0; c < W * H; c++) cs[c + 1] += cs[c]; memcpy(w, cs, W * H * 4); for (int i = 0; i < n; i++) ca[w[(cz[i] - z0) * W + cx[i] - x0]++] = i;
  const void* o[] = {L.road, L.a, L.b, L.piece, L.from, L.to, L.fwd, len, cum, L.os, L.ol, L.is, L.il, D}; for (int q = 0; q < 14; q++) give(q, o[q]); OUT[14] = x0; OUT[15] = z0; OUT[16] = W; OUT[17] = H; give(18, cs); give(19, ca); OUT[20] = top; OUT[21] = L.slots; return n;
}
// ---- a city's signals (src/signals.js Signals), of the lanes just made: the junctions four or more pieces of road meet at, the headings of the
// lanes in, and which of the two streets each is of: that of the first, or the one across it (a heading within a hair of the line between the two: the page says, by its own sin and cos).
// A fork left out (every lane in of one street). OUT 0 a lane's group (-1 none), 1 the nodes' keys, 2 x, y, z, off each, 3 their lanes' starts,
// 4 groups, 5 how many of those, 6 x, z each: where the junction's pole stands (NaN: no corner), 7 the headings of the lanes in. The nodes' count
// The corner: on a corner's pavement, KERB m past the kerbs of the two roads either side of it (two neighbouring legs, 30-170 degrees apart), clear of the carriageway of every road piece near (this
// junction's and its neighbours' within 35 m, e.g. a divided avenue's other half); the nearest such corner, failing that the clearest.
static void signalCorner(const Lanes& L, int key, double cx, double cz, double* out) {
  static constexpr double KERB = 1.2, TAU = 6.283185307179586; out[0] = out[1] = __builtin_nan(""); static Vec<int> near, seen, front, next; near = {}; seen = {}; front = {}; next = {};
  const auto has = [](const Vec<int>& V, int v) { for (int i = 0; i < V.n; i++) if (V.p[i] == v) return true; return false; };
  const auto each = [&](int k, auto f) { const int s = slotOf(k); for (int t = 0; t < 2; t++) { const i32 *S = t ? L.os : L.is, *A = t ? L.ol : L.il; for (int i = S[s]; i < S[s + 1]; i++) f(A[i]); } };
  seen.push(key); front.push(key);
  for (int d = 0; d < 2 && front.n; d++) { next = {};
    for (int q = 0; q < front.n; q++) { const int k = front.p[q]; each(k, [&](int e) { bool in = false; for (int i = 0; i < near.n && !in; i++) in = L.piece[near.p[i]] == L.piece[e]; if (!in) near.push(e);
      const int o = L.to[e] == k ? L.from[e] : L.to[e]; if (has(seen, o)) return; seen.push(o); const int j = N.start[L.road[e]] + ((L.to[e] == k) == (L.fwd[e] != 0) ? L.a[e] : L.b[e]); if (hyp2(N.x[j] - cx, N.z[j] - cz) < 35) next.push(o); }); }
    front = next; }
  struct Leg { double ux, uz, hw, ang; }; static Vec<Leg> legs; static Vec<int> had; legs = {}; had = {};
  each(key, [&](int e) { if (has(had, L.piece[e])) return; had.push(L.piece[e]); const int s = N.start[L.road[e]], a = s + L.a[e], b = s + L.b[e]; const bool atA = (L.to[e] == key) != (L.fwd[e] != 0); const int st = atA ? 1 : -1; /* (the piece's end at this node, and the way along it away from the node) */
    int i = atA ? a : b; while (i + st >= a && i + st <= b && hyp2(N.x[i] - cx, N.z[i] - cz) < 6) i += st; const double dx = N.x[i] - cx, dz = N.z[i] - cz, l = hyp2(dx, dz); if (l < 0.5) return;
    const Leg g = {dx / l, dz / l, N.prop(L.road[e]).width / 2, m_atan2(dz, dx)}; legs.push(g); int j = legs.n - 1; while (j > 0 && legs.p[j - 1].ang > g.ang) { legs.p[j] = legs.p[j - 1]; j--; } legs.p[j] = g; });
  if (legs.n < 2) return;
  const auto room = [&](double x, double z) { double r = INF; // (how far outside every piece's carriageway: negative, on one)
    for (int q = 0; q < near.n; q++) { const int e = near.p[q], s = N.start[L.road[e]]; const double hw = N.prop(L.road[e]).width / 2; for (int i = s + L.a[e]; i < s + L.b[e]; i++) { const double ex = N.x[i + 1] - N.x[i], ez = N.z[i + 1] - N.z[i], l = ex * ex + ez * ez, t = l ? hi(0, lo(1, ((x - N.x[i]) * ex + (z - N.z[i]) * ez) / l)) : 0; r = lo(r, hyp2(N.x[i] + ex * t - x, N.z[i] + ez * t - z) - hw); } }
    return r; };
  double bx0 = 0, bz0 = 0, mx = 0, mz = 0, bd = INF, mr = -INF;
  for (int k = 0; k < legs.n; k++) {
    const Leg &A = legs.p[k], &B = legs.p[(k + 1) % legs.n]; double gap = B.ang - A.ang; if (gap <= 0) gap += TAU; if (gap < 0.52 || gap > 2.97) continue;
    // A's kerb on B's side, B's on A's: c + nA (hwA + KERB) + t uA = c + nB (hwB + KERB) + s uB
    const double ax = -A.uz * (A.hw + KERB), az = A.ux * (A.hw + KERB), bx = B.uz * (B.hw + KERB), bz = -B.ux * (B.hw + KERB), den = A.ux * -B.uz - A.uz * -B.ux; if (ab(den) < 1e-6) continue;
    const double rx = bx - ax, rz = bz - az, t = (rx * -B.uz - rz * -B.ux) / den, x = cx + ax + A.ux * t, z = cz + az + A.uz * t, d = hyp2(x - cx, z - cz); if (t <= 0 || d > 40) continue;
    const double r = room(x, z); if (r > KERB * 0.6 && d < bd) { bx0 = x; bz0 = z; bd = d; } if (r > mr) { mx = x; mz = z; mr = r; }
  }
  if (bd < INF) { out[0] = bx0; out[1] = bz0; } else if (mr > -INF) { out[0] = mx; out[1] = mz; }
}
EX(signals) int signals() {
  const Lanes& L = LN; u8* seen = azero<u8>(L.slots);
  i8* G = anew<i8>(L.n); memset(G, 0xff, L.n); Vec<i32> node, at; Vec<double> p, corner, yaw; Vec<u8> g; at.push(0);
  auto at_ = [&](int key, int s) {
    int n = 0, leg[3] = {}; bool four = false;
    for (int t = 0; t < 2; t++) { const i32 *S = t ? L.os : L.is, *A = t ? L.ol : L.il; for (int i = S[s]; i < S[s + 1] && !four; i++) { const int p = L.piece[A[i]]; int k = 0; while (k < n && leg[k] != p) k++; if (k == n) { if (n == 3) four = true; else leg[n++] = p; } } }
    if (!four) return; double x0 = 0, z0 = 0; const int y1 = g.n; int c[2] = {};
    for (int i = L.is[s]; i < L.is[s + 1]; i++) { const int e = L.il[i], o = N.start[L.road[e]], f = L.fwd[e], a = o + (f ? L.b[e] : L.a[e]), q = o + (f ? (L.a[e] > L.b[e] - 1 ? L.a[e] : L.b[e] - 1) : (L.b[e] < L.a[e] + 1 ? L.b[e] : L.a[e] + 1));
      const double x = N.x[a] - N.x[q], z = N.z[a] - N.z[q]; if (i == L.is[s]) { x0 = x; z0 = z; } const double u = ab(x * x0 + z * z0), v = ab(x * z0 - z * x0); const int k = ab(u - v) <= 1e-9 * (u + v) ? m_near(m_atan2(x, z), m_atan2(x0, z0)) : u > v ? 0 : 1; c[k]++; g.push(k); yaw.push(m_atan2(x, z)); }
    if (!c[0] || !c[1]) { g.n = yaw.n = y1; return; }
    for (int i = y1; i < g.n; i++) G[L.il[L.is[s] + i - y1]] = g[i]; node.push(key); at.push(g.n);
    const int e = L.il[L.is[s]], o = N.start[L.road[e]] + (L.fwd[e] ? L.b[e] : L.a[e]); int dg = 1; for (int v = key; v >= 10; v /= 10) dg++; const double h = (dg + 1) * 7.13 + key * 0.6180339; p.push(N.x[o]); p.push(N.y[o]); p.push(N.z[o]); p.push((h - __builtin_trunc(h)) * 46);
    double c2[2]; signalCorner(L, key, N.x[o], N.z[o], c2); corner.push(c2[0]); corner.push(c2[1]);
  };
  for (int l = 0; l < L.n; l++) { const int key = L.to[l], s = slotOf(key); if (key >= 0 && !seen[s]) { seen[s] = 1; hot(at_, key, s); } }
  give(0, G); give(1, node.p); give(2, p.p); give(3, at.p); give(4, g.p); OUT[5] = g.n; give(6, corner.p); give(7, yaw.p); return node.n;
}

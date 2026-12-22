// The road layout's height rules (src/layout/rules.js), the same heights to the last bit: every sum in the JavaScript's
// order. What differs is how the segments are held: one flat record a segment, the grid's cells each a run of indexes,
// and a segment too far away to matter is passed over by its squared distance before the exact one is worked out.
// One job at a time: everything here is the job's (its arena).
#pragma once
#include "jsmath.h"
#include <wasm_simd128.h>
enum { K_ground, K_bank, K_tarmac, K_kerb, K_pave, K_verge, K_pavers, K_gravel, K_alley, K_lip, K_ballast };
enum { R_highway, R_main, R_street, R_service, R_ped, R_track, R_other, R_rail };
enum { O_none, O_deck, O_tube, O_rails };
static const double KERB = 0.15, KERB_W = 0.1, PAVE_RAMP = 2, SC = 10, PAD = 54, PAD_N = 20, JBLEND = 6, SBLEND = 3, SEP = 0.3, SEAM_COS = 0.87, EDGE_CE = 0.05, PAVE_SLOPE = 0.15, KERB_NEAR = 0.05, HOLD = 10, HOLD_V = 0.35, DECK_SIDE = 1, DECK_DEPTH = 1.4, TUBE_SIDE = 1.2, TUBE_H = 5.6, PORTAL_W = 1, PORTAL_TOP = 11.6, PORTAL_T = 0.7,
  PORTAL_FOOT = 12, SILL = 2, FLUSH = 0.3, TOP_OVER = 0.5, WALL_FULL = 7.5, FILL_OVER = 0.5, FILL_SLOPE = 1.5, SLAB_MAX = 0.3, DECK_CUT = 10, DECK_DRY = 0.3, UNDER = 0.1, OVER = 0.3, PORTAL_CLEAR = 15, PORTAL_BEHIND = 8, FILL = 0.67, CUT = 1, BANK_STEEP = 1.25, BANK_TOP = 3, BANK_MAX = 40, APPROACH_WALL = 60, TWIN_MEDIAN = 14, FILL_NEAR = 8, WING_SLOPE = 1, SHORE_K = 4, CITY_REACH = 36, LOT_PAIR = 40, LOT_AGREE = 0.5, LOT_SLOPE = 0.5, LOT_REACH = 20, LOT_MIN = 2, DECK_END = 6, DECK_END_DY = 1.5, RAIL_KEEP = 8, STACK_D = 1;

struct Run { int kind, surf, off, cutA, cutB, lanes, n, ns, seg; bool minor, oneway, rail; double hw, pave, verge, s0; double *pts, *h, *s, *shape; int skA, skB; double* bend; Vec<struct DEnd>* cut; }; // (n: stations; ns: shape points; seg: its first segment; skA, skB: the headwall's angle, a byte)
struct Junc { double x, z, r, y0, gx, gz; bool lx, plane; };
struct Seg { double ax, az, dx, dz, L2, h0, dh, hw; i32 run, s; };
struct Portal { double x, z, dx, dz, hx, hz, phi, y, hw, hwT, W, top, tA, tB, topG, c, s, tx, tz, tW; bool rail, drop, twin; };
struct DEnd { int r; double x, z, ux, uz, y, W, D; };
struct Cut { int r; double x, z, dx, dz, y, side; };
struct End { double x, z, dx, dz, w; };

// the chunk's network and the natural ground it's read on
static Run* runs; static int nRuns; static Junc* JN; static int nJ; static Seg* segs; static int nSegs; static const double* TRIG; // (TRIG: cos, sin of (k - 128) degrees, k 0..255: the page's own Math's)
static double gX0, gZ0, gSp, WL; static int latI, latJ, latNi, latNj, gF; static const float* latG;
static bool city, warp;
static double g(double x, double z) {
  double fx = (x - gX0) / gSp - latI, fz = (z - gZ0) / gSp - latJ; int i = (int)clampd(fl(fx), 0, latNi - 2), j = (int)clampd(fl(fz), 0, latNj - 2); double u = fx - i, v = fz - j; const float *a = latG + j * latNi + i, *b = a + latNi;
  double h = (a[0] * (1 - u) + a[1] * u) * (1 - v) + (b[0] * (1 - u) + b[1] * u) * v; if (!gF) return h;
  const int nf = (latNi - 1) * gF + 1, mf = (latNj - 1) * gF + 1; double px = fx * gF, pz = fz * gF; const double rx = jround(px), rz = jround(pz); if (ab(px - rx) < 1e-6) px = rx; if (ab(pz - rz) < 1e-6) pz = rz;
  int I = (int)clampd(fl(px), 0, nf - 2), J = (int)clampd(fl(pz), 0, mf - 2); double s = px - I, t = pz - J; const float *p = latG + latNi * latNj + J * nf + I, *r = p + nf;
  return h + (p[0] * (1 - s) + p[1] * s) * (1 - t) + (r[0] * (1 - s) + r[1] * s) * t;
}
static inline double sstep(double t) { return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); }
static inline double smp(double t) { return t * t * (3 - 2 * t); }
static inline double side(const Run& r) { return r.pave != 0 ? r.pave : r.verge; }
static inline double l2of(double dx, double dz) { double v = dx * dx + dz * dz; return v != 0 ? v : 1e-9; }
static inline double segT(double ax, double az, double dx, double dz, double L2, double x, double z) { return clampd(((x - ax) * dx + (z - az) * dz) / L2, 0, 1); }

// ---- the grids: cells of SC m, the segments by each in the runs' order (CSR)
struct Cells { int i0, j0, ni, nj; i32 *at, *v, *df; void box(double x0, double z0, double x1, double z1) { i0 = (int)fl(x0 / SC); j0 = (int)fl(z0 / SC); ni = (int)fl(x1 / SC) - i0 + 1; nj = (int)fl(z1 / SC) - j0 + 1; at = azero<i32>(ni * nj + 2); df = azero<i32>((ni + 1) * (nj + 1)); v = 0; }
  // (a box's cells; false: none of them here)
  bool span(double a, double b, double c, double d, int* o) const { o[0] = (int)fl(a / SC) - i0; o[1] = (int)fl(b / SC) - j0; o[2] = (int)fl(c / SC) - i0; o[3] = (int)fl(d / SC) - j0; if (o[0] < 0) o[0] = 0; if (o[1] < 0) o[1] = 0; if (o[2] >= ni) o[2] = ni - 1; if (o[3] >= nj) o[3] = nj - 1; return o[0] <= o[2] && o[1] <= o[3]; }
  // (how many are over each cell: from each one's corners, summed both ways after)
  void count(double a, double b, double c, double d) { int o[4]; if (!span(a, b, c, d, o)) return; const int w = nj + 1; df[o[0] * w + o[1]]++; df[o[0] * w + o[3] + 1]--; df[(o[2] + 1) * w + o[1]]--; df[(o[2] + 1) * w + o[3] + 1]++; }
  void sums() { const int w = nj + 1; int k = 2, sum = 0; for (int i = 0; i < ni; i++) { i32 *r = df + i * w, run = 0; for (int j = 0; j < nj; j++) { if (i) r[j] += r[j - w]; run += r[j]; at[k++] = sum += run; } } v = anew<i32>(sum + 1); }
  void put(double a, double b, double c, double d, int q) { int o[4]; if (!span(a, b, c, d, o)) return; for (int i = o[0]; i <= o[2]; i++) for (i32 *t = at + i * nj + o[1] + 1, *e = at + i * nj + o[3] + 1; t <= e; t++) v[(*t)++] = q; }
  inline bool of(double x, double z, const i32*& p, const i32*& e) const { double fi = fl(x / SC) - i0, fj = fl(z / SC) - j0; if (!(fi >= 0 && fj >= 0 && fi < ni && fj < nj)) { p = e = 0; return false; } int k = (int)fi * nj + (int)fj; p = v + at[k]; e = v + at[k + 1]; return p < e; } };
static Cells idxC, nearC, offC, jC;
static double NEAR_D, FM; static bool hasRail, lxs, anyLx;
static Portal* PT; static int nPT; static Vec<Cut> cuts, railCuts;
static End *sobE; static int nSobE; static double* sobS; static int nSobS;

static inline void portalUV(const Portal& p, double x, double z, double& u, double& v) { double ex = x - p.x, ez = z - p.z; v = (ez * p.dx - ex * p.dz) / p.c; double a = ex * p.dx + ez * p.dz; u = a - v * p.s; }
static inline double portalTopAt(const Portal& p, double v) { return p.tA + (p.tB - p.tA) * clampd((v + p.W) / (2 * p.W), 0, 1); }

// a point at least lim from a segment, for sure (its squared distance, well past rounding)
static inline bool past(double ex, double ez, double lim) { return lim >= 0 && ex * ex + ez * ez > lim * lim * (1 + 1e-9) + 1e-9; }

enum { F_any, F_street, F_notRail, F_tubeRail, F_track, F_express };
static inline bool passes(const Run& r, int f) { switch (f) { case F_any: return true; case F_street: return !r.minor; case F_notRail: return !r.rail; case F_tubeRail: return r.rail && !r.off && (r.cutA == O_tube || r.cutB == O_tube); case F_track: return r.minor && r.surf == 2; default: return r.kind == R_highway && r.pave == 0 && !r.off && !r.minor; } }
struct Near { int q; double d, t; inline const Seg& s() const { return segs[q]; } int ri() const { return segs[q].run; } const Run& r() const { return runs[segs[q].run]; } double h() const { return segs[q].h0 + segs[q].dh * t; } double px() const { return segs[q].ax + segs[q].dx * t; } double pz() const { return segs[q].az + segs[q].dz * t; }
  double u() const { const Run& r = runs[segs[q].run]; const int s = segs[q].s; return r.s[s] + (r.s[s + 1] - r.s[s]) * t; } double dx() const { return segs[q].dx / sq(segs[q].L2); } double dz() const { return segs[q].dz / sq(segs[q].L2); } };
// A cell's few: of the segments a cell lists, those that could be the answer somewhere in it, found when the cell's first asked about, and held
// four at a time as floats (from the chunk's middle). A distance in floats is good to well within ROUGH, so it says which few are worth working
// out exactly; and nothing in a cell is further than CELL_R from its middle, so one that's 2 CELL_R further from there than the nearest is
// never the nearest. All kept in the lists' order, so what's made of them is the same to the last bit
// (p, n: the nearest street's; c, nc: the carriageways over a point's)
enum { S_minor = (i32)0x80000000, S_bare = 0x40000000 }; // (with a segment's run: not a street; no pavement)
struct FSeg { float ax, az, dx, dz, inv, hw, side; i32 run; };
struct FB { v128_t ax, az, dx, dz, inv, hw; i32 q[4]; }; struct Few { FB* p; i32 n; i32* c; i32 nc; };
static FSeg* fseg; static Few* few; static float* roughD; static i32* roughR; static double midX, midZ; static bool wideRoads, hasF[8]; static const float CELL_R = 7.0711f, ROUGH = 0.02f, FAR = 1e30f;
static inline v128_t rough(v128_t ex, v128_t ez, v128_t dx, v128_t dz, v128_t inv, v128_t hw) { const v128_t t = wasm_f32x4_pmin(wasm_f32x4_pmax(wasm_f32x4_mul(wasm_f32x4_add(wasm_f32x4_mul(ex, dx), wasm_f32x4_mul(ez, dz)), inv), wasm_f32x4_const_splat(0)), wasm_f32x4_const_splat(1)), gx = wasm_f32x4_sub(ex, wasm_f32x4_mul(dx, t)), gz = wasm_f32x4_sub(ez, wasm_f32x4_mul(dz, t)); return wasm_f32x4_sub(wasm_f32x4_sqrt(wasm_f32x4_add(wasm_f32x4_mul(gx, gx), wasm_f32x4_mul(gz, gz))), hw); }
static inline v128_t rough(const FB& b, v128_t X, v128_t Z) { return rough(wasm_f32x4_sub(X, b.ax), wasm_f32x4_sub(Z, b.az), b.dx, b.dz, b.inv, b.hw); }
static inline float least(v128_t v) { v = wasm_f32x4_pmin(v, wasm_i32x4_shuffle(v, v, 2, 3, 0, 1)); v = wasm_f32x4_pmin(v, wasm_i32x4_shuffle(v, v, 1, 0, 3, 2)); return wasm_f32x4_extract_lane(v, 0); }
static void pack(Few& w, const i32* l, int n) { w.n = (n + 3) >> 2; w.p = anew<FB>(w.n); for (int i = 0; i < w.n * 4; i++) { FB& b = w.p[i >> 2]; const int k = i & 3; float* f = (float*)&b + k; if (i >= n) { f[0] = f[4] = f[8] = f[12] = f[16] = 0; f[20] = -FAR; b.q[k] = -1; continue; } const FSeg& s = fseg[l[i]]; f[0] = s.ax; f[4] = s.az; f[8] = s.dx; f[12] = s.dz; f[16] = s.inv; f[20] = s.hw; b.q[k] = l[i]; } }
// n of a list's rough distances from a point, in roughD; the least. OF: streets, the rest FAR; paved streets, from their pavements' edges, their
// runs in roughR, and it's how far the second nearest street is that's given; all, from their pavements' or verges' edges; all
enum { A_streets, A_paved, A_sides, A_all };
template <int OF> static __attribute__((noinline)) float roughAll(const i32* p, int n, double x, double z) { const v128_t X = wasm_f32x4_splat((float)(x - midX)), Z = wasm_f32x4_splat((float)(z - midZ)), far = wasm_f32x4_const_splat(FAR), out = wasm_i32x4_splat(OF == A_paved ? S_minor | S_bare : S_minor); v128_t mn = far; i32 tail[4];
  for (int i = 0; i < n; i += 4) { const i32* q = p + i; if (i + 4 > n) { for (int e = 0; e < 4; e++) tail[e] = i + e < n ? p[i + e] : nSegs; /* (one that's never near) */ q = tail; } const FSeg *a = fseg + q[0], *b = fseg + q[1], *c = fseg + q[2], *d = fseg + q[3];
    const v128_t A = wasm_v128_load(a), B = wasm_v128_load(b), E = wasm_v128_load(c), F = wasm_v128_load(d), ax = wasm_i32x4_shuffle(A, B, 0, 4, 1, 5), dx = wasm_i32x4_shuffle(A, B, 2, 6, 3, 7), ay = wasm_i32x4_shuffle(E, F, 0, 4, 1, 5), dy = wasm_i32x4_shuffle(E, F, 2, 6, 3, 7), G = wasm_v128_load(&a->inv), H = wasm_v128_load(&b->inv), I = wasm_v128_load(&c->inv), J = wasm_v128_load(&d->inv), u = wasm_i32x4_shuffle(G, H, 0, 4, 1, 5), v = wasm_i32x4_shuffle(I, J, 0, 4, 1, 5), w = wasm_i32x4_shuffle(G, H, 2, 6, 3, 7), y = wasm_i32x4_shuffle(I, J, 2, 6, 3, 7), run = wasm_i64x2_shuffle(w, y, 1, 3);
    v128_t r = rough(wasm_f32x4_sub(X, wasm_i64x2_shuffle(ax, ay, 0, 2)), wasm_f32x4_sub(Z, wasm_i64x2_shuffle(ax, ay, 1, 3)), wasm_i64x2_shuffle(dx, dy, 0, 2), wasm_i64x2_shuffle(dx, dy, 1, 3), wasm_i64x2_shuffle(u, v, 0, 2), wasm_i64x2_shuffle(u, v, 1, 3));
    if (OF == A_paved || OF == A_sides) r = wasm_f32x4_sub(r, wasm_i64x2_shuffle(w, y, 0, 2)); if (OF == A_paved || OF == A_streets) r = wasm_v128_bitselect(r, far, wasm_i32x4_eq(wasm_v128_and(run, out), wasm_i32x4_const_splat(0))); if (OF == A_paved) wasm_v128_store(roughR + i, run); mn = wasm_f32x4_pmin(mn, r); wasm_v128_store(roughD + i, r); }
  const float m = least(mn); if (OF != A_paved || m >= FAR / 2) return m; int at = 0; for (;; at += 4) if (const u32 b = wasm_i32x4_bitmask(wasm_f32x4_eq(wasm_v128_load(roughD + at), wasm_f32x4_splat(m)))) { at += __builtin_ctz(b); break; }
  const v128_t first = wasm_i32x4_splat(roughR[at]); mn = far; for (int i = 0; i < n; i += 4) mn = wasm_f32x4_pmin(mn, wasm_v128_bitselect(far, wasm_v128_load(roughD + i), wasm_i32x4_eq(wasm_v128_load(roughR + i), first))); return least(mn); }
static __attribute__((noinline)) void fewOf(int k) { const Cells& C = idxC; const i32 *p = C.v + C.at[k], n = C.at[k + 1] - C.at[k]; Few& w = few[k]; w.n = w.nc = 0; if (!n) return;
  const float m = roughAll<A_streets>(p, n, ((C.i0 + k / C.nj) + 0.5) * SC, ((C.j0 + k % C.nj) + 0.5) * SC); if (m >= FAR / 2) return;
  auto take = [&](i32* l, float lim) { const v128_t L = wasm_f32x4_splat(lim); int m = 0; for (int i = 0; i < n; i += 4) for (u32 b = wasm_i32x4_bitmask(wasm_f32x4_le(wasm_v128_load(roughD + i), L)); b; b &= b - 1) l[m++] = p[i + __builtin_ctz(b)]; return m; };
  pack(w, roughR, take(roughR, m + 2 * CELL_R + ROUGH)); if (wideRoads) { w.c = anew<i32>(n); for (int i = nearC.at[k]; i < nearC.at[k + 1]; i++) if (fseg[nearC.v[i]].run >= 0) w.c[w.nc++] = nearC.v[i]; } else if (m <= CELL_R + ROUGH) { w.c = anew<i32>(n); w.nc = take(w.c, CELL_R + ROUGH); } }
static inline int cellAt(double x, double z) { const Cells& C = idxC; const double fi = fl(x / SC) - C.i0, fj = fl(z / SC) - C.j0; return fi >= 0 && fj >= 0 && fi < C.ni && fj < C.nj ? (int)fi * C.nj + (int)fj : -1; }
// those of a cell's few no further than lim (a point's rough distances in roughD), each in turn
template <class F> static inline void eachFew(const Few& w, float lim, F f) { const v128_t L = wasm_f32x4_splat(lim); for (int i = 0; i < w.n; i++) for (u32 m = wasm_i32x4_bitmask(wasm_f32x4_le(wasm_v128_load(roughD + i * 4), L)); m; m &= m - 1) f(w.p[i].q[__builtin_ctz(m)]); }
static inline float roughly(const Few& w, double x, double z) { const v128_t X = wasm_f32x4_splat((float)(x - midX)), Z = wasm_f32x4_splat((float)(z - midZ)); v128_t mn = wasm_f32x4_const_splat(FAR); for (int i = 0; i < w.n; i++) { const v128_t d = rough(w.p[i], X, Z); mn = wasm_f32x4_pmin(mn, d); wasm_v128_store(roughD + i * 4, d); } return least(mn); }

// (the near grid's nearest, where it's near enough to be sure of, is the wide one's: rules.js asks it first)
static inline void nearer(Near& b, int q, double x, double z) { const Seg& s = segs[q]; const double t = segT(s.ax, s.az, s.dx, s.dz, s.L2, x, z), ex = x - (s.ax + s.dx * t), ez = z - (s.az + s.dz * t), d = hyp2(ex, ez) - s.hw; if (b.q < 0 || d < b.d) { b.q = q; b.d = d; b.t = t; } }
static Near nearest(double x, double z, int f) { Near b = {-1, INF, 0}; if (!hasF[f]) return b;
  if (f != F_street) { const i32 *p, *e; if (!idxC.of(x, z, p, e)) return b; const int n = e - p; roughAll<A_all>(p, n, x, z); float m = FAR / 2; for (int i = 0; i < n; i++) if (roughD[i] < m && passes(runs[segs[p[i]].run], f)) m = roughD[i]; for (int i = 0; i < n; i++) if (roughD[i] <= m + ROUGH && passes(runs[segs[p[i]].run], f)) nearer(b, p[i], x, z); return b; }
  const int k = cellAt(x, z); if (k < 0) return b; if (few[k].n < 0) fewOf(k); const Few* w = few + k; if (!w->n) return b;
  eachFew(*w, roughly(*w, x, z) + ROUGH, [&](int q) { nearer(b, q, x, z); }); return b; }
// (which street, no more: often plain from the rough distances)
static int nearestStreet(double x, double z) { const int k = cellAt(x, z); if (k < 0 || !hasF[F_street]) return -1; if (few[k].n < 0) fewOf(k); const Few& w = few[k]; if (!w.n) return -1; int n = 0, one = -1; eachFew(w, roughly(w, x, z) + ROUGH, [&](int q) { n++; one = q; }); return n == 1 ? one : nearest(x, z, F_street).q; }

static int junction(double x, double z, double& bd) { int b = -1; bd = INF; const i32 *p, *e; if (jC.of(x, z, p, e)) for (; p < e; p++) { const Junc& J = JN[*p]; if (J.lx || past(x - J.x, z - J.z, J.r + JBLEND)) continue; double d = hyp2(x - J.x, z - J.z) - J.r; if (d < JBLEND && d < bd) { bd = d; b = *p; } } return b; }
// (what the junctions make of a point, whatever its road's height, kept for the next asked: a point's two nearest streets ask it one after the other)
static struct { double x, z, sw, ph, dm; bool lx; } jLast;
static double streetH0(double x, double z, double h, bool lx) {
  if (!(jLast.x == x && jLast.z == z && jLast.lx == lx)) { double sw = 0, sp = 0, dm = INF; const i32 *p, *e; if (jC.of(x, z, p, e))
    for (; p < e; p++) { const Junc& J = JN[*p]; if ((lx || (warp && !J.plane)) && !J.lx) continue; if (past(x - J.x, z - J.z, J.r + JBLEND)) continue; double d = hyp2(x - J.x, z - J.z) - J.r; if (d >= JBLEND) continue; double u = (JBLEND - d) / JBLEND, w = u * u, f = d > 0 ? J.r / (d + J.r) : 1; sw += w; sp += w * (J.y0 + (J.gx * (x - J.x) + J.gz * (z - J.z)) * f); if (d < dm) dm = d; }
    jLast = {x, z, sw, sp / sw, dm, lx}; }
  const double ph = jLast.ph, dm = jLast.dm; if (jLast.sw == 0) return h; if (dm <= 0) return ph; return ph + (h - ph) * smp(dm / JBLEND); }
static double streetH(double x, double z, double h, bool lx) {
  double a = streetH0(x, z, h, lx); if (!lx) return a; double f = 0; const i32 *p, *e; if (jC.of(x, z, p, e)) for (; p < e; p++) { const Junc& J = JN[*p]; if (!J.lx) continue; double d = hyp2(x - J.x, z - J.z) - J.r; f = hi(f, d <= 0 ? 1 : 1 - sstep(d / JBLEND)); }
  return f > 0 ? a + (streetH0(x, z, h, false) - a) * f : a; }
static bool lxNear(double x, double z) { if (anyLx) for (int q = 0; q < nJ; q++) if (JN[q].lx && hyp2(JN[q].x - x, JN[q].z - z) < JN[q].r + JBLEND + 2) return true; return false; }
static bool railNear(double x, double z) { if (!hasRail) return false; const i32 *p, *e; if (idxC.of(x, z, p, e)) for (; p < e; p++) { const Seg& s = segs[*p]; if (!runs[s.run].rail) continue; double t = segT(s.ax, s.az, s.dx, s.dz, s.L2, x, z); if (hyp2(x - s.ax - s.dx * t, z - s.az - s.dz * t) < s.hw + RAIL_KEEP) return true; } return false; }
static bool nearMouth(double x, double z) { for (int k = 0; k < nPT; k++) if (hyp2(x - PT[k].x, z - PT[k].z) < PT[k].W + PORTAL_CLEAR) return true; return false; }
static COLD bool behind(const Run& r, bool atB, double x, double z) { double ex = r.pts[atB ? r.n * 2 - 2 : 0], ez = r.pts[atB ? r.n * 2 - 1 : 1]; for (int k = 0; k < nPT; k++) { const Portal& p = PT[k]; if (ab(p.x - ex) < 0.05 && ab(p.z - ez) < 0.05) { double u, v; portalUV(p, x, z, u, v); if (u > 0.05) return true; } } return false; }
static inline bool pastCut(const Run& r, int s, double t, int kind) { return (t < 0 && s == 0 && r.cutA && (!kind || r.cutA == kind)) || (t > 1 && s == r.n - 2 && r.cutB && (!kind || r.cutB == kind)); }

struct Cand { double d, h, side, dx, dz; };
static Vec<Cand> bc;
// (0: no road)
static bool blendedIn(const Cells& C, double x, double z, bool rail, double& out, double& dmin) {
  const i32 *p, *e; dmin = INF; if (!C.of(x, z, p, e)) return false; bc.n = 0; const double ce = warp && !rail && !nearMouth(x, z) ? EDGE_CE : 0;
  /* (streets: roughly first; the nearest's distance known from the start where no tunnel's mouth can put one out of it) */ const float* D = 0; double near = INF; if (!rail) { const float m = roughAll<A_streets>(p, e - p, x, z); D = roughD; if (m >= FAR / 2) return false; if (!nPT) near = m + ROUGH; }
  for (; p < e; p++) { double rd = 0; if (D) { rd = *D++; if (rd > FAR / 2) continue; } const Seg& s = segs[*p]; const Run& r = runs[s.run]; if (rail && !r.rail) continue; if (rd - ROUGH > hi(lo(near, dmin) + SBLEND, (rail ? 0 : side(r)) + ce)) continue; double t0 = ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.L2, t = clampd(t0, 0, 1), ex = x - s.ax - s.dx * t, ez = z - s.az - s.dz * t; const double sd = rail ? 0 : side(r);
    if (past(ex, ez, hi(dmin + SBLEND, sd + ce) + s.hw)) continue; if (!rail && pastCut(r, s.s, t0, O_tube) && behind(r, t0 > 1, x, z)) continue; /* (too far to count in the blend or to cover the point) */
    double d = hyp2(ex, ez) - s.hw, l = sq(s.L2); bc.push({d, s.h0 + s.dh * t, sd, s.dx / l, s.dz / l}); if (d < dmin) dmin = d; }
  bool cov = false; const Cand* c = bc.p; const int n = bc.n; if (!rail) for (int q = 0; q < n; q++) if (c[q].d <= c[q].side + ce) { cov = true; break; }
  double jd; if (cov && junction(x, z, jd) < 0 && !lxNear(x, z) && !railNear(x, z)) {
    int dp = -1; for (int q = 0; q < n; q++) { if (c[q].d > c[q].side + ce) continue; if (dp < 0 || c[q].d - c[q].side < c[dp].d - c[dp].side) dp = q; }
    bool st = false, cr = false; for (int q = 0; q < n; q++) { if (c[q].d > c[q].side + ce || ab(c[q].h - c[dp].h) <= SEP) continue; if (c[q].d + c[dp].d < -0.2) continue; if (ce != 0 && ab(c[q].h - c[dp].h) <= PAVE_SLOPE * (c[q].d + c[dp].d)) continue; st = true; if (ab(c[q].dx * c[dp].dx + c[q].dz * c[dp].dz) < SEAM_COS) cr = true; }
    if (st && !cr) { out = c[dp].h; return true; } }
  double sw = 0, sh = 0; for (int q = 0; q < n; q++) { if (!rail && dmin <= 0 && c[q].d > 0) continue; if (cov && c[q].d > c[q].side + ce) continue; if (ce != 0 && cov && dmin > 0) { double w = powm8(hi(KERB_NEAR, c[q].d)); sw += w; sh += w * c[q].h; continue; } double u = 1 - (c[q].d - dmin) / SBLEND; if (u <= 0) continue; double w = smp(u); sw += w; sh += w * c[q].h; }
  if (sw == 0) return false; out = sh / sw; return true; }
static bool blended(double x, double z, bool rail, double& y) { double dm; if (blendedIn(nearC, x, z, rail, y, dm) && dm + SBLEND < NEAR_D) return true; return blendedIn(idxC, x, z, rail, y, dm); }

static double nearestOn(const Run& r, double x, double z) { double b = INF, y = 0; const Seg* s = segs + r.seg; for (int q = 0; q + 1 < r.n; q++, s++) { double t = segT(s->ax, s->az, s->dx, s->dz, s->L2, x, z), ex = x - s->ax - s->dx * t, ez = z - s->az - s->dz * t; if (past(ex, ez, b)) continue; double d = hyp2(ex, ez); if (d < b) { b = d; y = s->h0 + s->dh * t; } } return y; }
static Vec<double> hc;
static COLD double hold(double x, double z, double y) { double W = 0, vm = INF; hc.n = 0;
  for (int k = 0; k < cuts.n; k++) { const Cut& c = cuts[k]; double u = (c.x - x) * c.dx + (c.z - z) * c.dz; if (u < -0.01 || u > HOLD) continue; double v = ab((z - c.z) * c.dx - (x - c.x) * c.dz); const double hw = runs[c.r].hw; if (v > hw + c.side) continue; double w = (1 - sstep(u / HOLD)) * (1 - sstep((v - hw) / c.side)); if (w <= 0) continue; W = hi(W, w); hc.push(k); hc.push(v); if (v < vm) vm = v; }
  if (!(W > 0)) return y; double sk = 0, sy = 0; for (int q = 0; q < hc.n; q += 2) { double e = (hc[q + 1] - vm) / HOLD_V; e = -(e * e); double k = e < -30 ? 0 : jexp(e); if (k < 1e-9) continue; sk += k; sy += k * nearestOn(runs[cuts[(int)hc[q]].r], x, z); }
  return y + (sy / sk - y) * W; }
static double portalDist(const Run& r, double x, double z) { return lo(r.cutA == O_tube ? hyp2(x - r.pts[0], z - r.pts[1]) : INF, r.cutB == O_tube ? hyp2(x - r.pts[r.n * 2 - 2], z - r.pts[r.n * 2 - 1]) : INF); }
static double base(double x, double z, int k) {
  if (k == K_ballast) {
    if (nPT || hasRail) { Near a = nearest(x, z, F_tubeRail); if (a.q >= 0 && a.d > 0 && a.d <= TUBE_SIDE + PORTAL_W + 0.05 && portalDist(a.r(), x, z) < APPROACH_WALL) return lxs ? streetH(x, z, a.h(), true) : a.h(); }
    int re = -1; { double bv = INF; for (int q = 0; q < railCuts.n; q++) { const Cut& c = railCuts[q]; double u = (c.x - x) * c.dx + (c.z - z) * c.dz; if (u < -0.05 || u > HOLD) continue; double v = ab((z - c.z) * c.dx - (x - c.x) * c.dz); if (v <= runs[c.r].hw + 0.05 && v < bv) { bv = v; re = c.r; } } }
    if (re >= 0) { double y = nearestOn(runs[re], x, z); if (!lxs) return y; double u = HOLD; for (int q = 0; q < railCuts.n; q++) if (railCuts[q].r == re) { const Cut& c = railCuts[q]; double v = (c.x - x) * c.dx + (c.z - z) * c.dz; if (v > -0.05 && v < u) u = v; } bool in = false; for (int q = 0; q < nJ && !in; q++) in = JN[q].lx && hyp2(x - JN[q].x, z - JN[q].z) <= JN[q].r; return y + (streetH(x, z, y, true) - y) * (in ? 1 : sstep(u / HOLD)); }
    double y; if (blended(x, z, true, y)) return lxs ? streetH(x, z, y, true) : y; }
  const bool mk = k == K_alley || k == K_pavers || k == K_gravel; Near n = nearest(x, z, mk ? (hasRail ? F_notRail : F_any) : F_street); if (n.q < 0) n = nearest(x, z, F_any); if (n.q < 0) return g(x, z);
  if (mk && n.d > 0) { double f = lo(1, n.d / 20), h = n.h(), y = h + (g(x, z) - h) * f; return lxs ? streetH(x, z, y, true) : y; }
  if (n.r().minor) return lxs ? streetH(x, z, n.h(), true) : n.h();
  double b = 0; if (!blended(x, z, false, b)) b = 0; double y = streetH(x, z, b, false); return cuts.n ? hold(x, z, y) : y; }
static inline double drawn(double x, double z, int k) { return base(x, z, k) + (k == K_pave || k == K_kerb ? KERB : 0); }

// ---- the ground off the roads
static double shore(double y, double gz) { return gz < WL ? gz : hi(WL, y > gz ? lo(y, gz + SHORE_K * (gz - WL)) : y); }
static double slopeAt(double x, double z) { return hyp2(g(x + 2, z) - g(x - 2, z), g(x, z + 2) - g(x, z - 2)) / 4; }
static COLD const Portal* portalFor(const Run& r, double x, double z) { const Portal* b = 0; double bd = INF; for (int B = 0; B < 2; B++) { if ((B ? r.cutB : r.cutA) != O_tube) continue; double ex = r.pts[B ? r.n * 2 - 2 : 0], ez = r.pts[B ? r.n * 2 - 1 : 1], d = hyp2(x - ex, z - ez); if (d >= bd) continue; for (int k = 0; k < nPT; k++) if (PT[k].rail == r.rail && hyp2(PT[k].x - ex, PT[k].z - ez) < 0.6) { b = PT + k; bd = d; break; } } return b; }
struct Bank { int r; double d, h, px, pz, lo, hi, y; };
static Vec<Bank> per; static i32* perAt; static i32 perN;
static double banks(double x, double z, double gz, bool railOnly, double y0) {
  const i32 *p, *e; if (!idxC.of(x, z, p, e)) return y0; per.n = 0; if (!(roughAll<A_sides>(p, e - p, x, z) <= BANK_MAX + ROUGH)) return y0; const float* D = roughD;
  for (; p < e; p++) { const double rd = *D++ - ROUGH; if (rd > BANK_MAX) continue; const Seg& s = segs[*p]; const Run& r = runs[s.run]; if (railOnly && !r.rail) continue; { const int b = perAt[s.run]; if (b < per.n && b >= 0 && per[b].r == s.run && rd > per[b].d) continue; } double t0 = ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.L2; const double sd = side(r); if (s.s == 0 || s.s == r.n - 2) if (pastCut(r, s.s, t0, O_tube)) continue;
    double t = clampd(t0, 0, 1), px = s.ax + s.dx * t, pz = s.az + s.dz * t; int b = perAt[s.run]; const bool has = b < per.n && b >= 0 && per[b].r == s.run; if (past(x - px, z - pz, (has ? per[b].d : BANK_MAX) + s.hw + sd)) continue;
    double d = hyp2(x - px, z - pz) - s.hw - sd; if (d <= BANK_MAX && (!has || d < per[b].d)) { if (!has) { b = per.n; perAt[s.run] = b; per.add(1); } per[b] = {s.run, hi(0, d), s.h0 + s.dh * t, px, pz, 0, 0, 0}; } }
  if (!per.n || gz < WL) return y0; double L = -INF, H = INF; const Bank* nb = 0; int tw = 0;
  for (int k = 0; k < per.n; k++) { Bank& b = per[k]; const Run& r = runs[b.r]; double y = (r.minor ? (lxs ? streetH(b.px, b.pz, b.h, true) : b.h) : streetH(b.px, b.pz, b.h, false)) + (r.pave != 0 ? KERB : 0), sl = BANK_STEEP * slopeAt(b.px, b.pz), kf = lo(BANK_TOP, hi(FILL, sl)), kc = lo(BANK_TOP, hi(CUT, sl)); const bool np = portalDist(r, b.px, b.pz) < APPROACH_WALL;
    b.lo = y - kf * b.d; if (np) { double dW = b.d - (TUBE_SIDE + PORTAL_W - side(r)); const Portal* P = portalFor(r, b.px, b.pz); b.hi = y + kc * hi(0, dW) + (dW > 0.05 ? WALL_FULL : 0); if (P && dW > 0.05) { double u, v; portalUV(*P, b.px, b.pz, u, v); b.hi = lo(b.hi, P->y + portalTopAt(*P, (v > 0 ? 1 : v < 0 ? -1 : v) * P->W) + kc * dW); } } else b.hi = y + kc * b.d;
    b.y = y; L = hi(L, b.lo); H = lo(H, b.hi); if (!nb || b.d < nb->d) nb = &b; if (np && b.d < TWIN_MEDIAN) tw++; }
  if (tw >= 2) { double s = 0, w = 0; for (int k = 0; k < per.n; k++) { const Bank& b = per[k]; if (!(b.d < TWIN_MEDIAN && portalDist(runs[b.r], b.px, b.pz) < APPROACH_WALL)) continue; double q = 1 / hi(0.5, b.d); s += q * b.y; w += q; } return shore(s / w, gz); }
  if (L > H) { L = nb->lo; H = nb->hi; } return shore(lo(H, hi(L, y0)), gz); }
struct Two { int r; double d, h; };
static Vec<Two> two2;
static bool lot(double x, double z, double& y, double& dd) {
  const i32 *p, *e; if (!idxC.of(x, z, p, e)) return false; two2.n = 0; const int n = e - p; float lim = roughAll<A_paved>(p, n, x, z); lim = lim >= FAR / 2 ? FAR / 2 : lim + ROUGH;
  for (int i = 0; i < n; i += 4) for (u32 m = wasm_i32x4_bitmask(wasm_f32x4_le(wasm_v128_load(roughD + i), wasm_f32x4_splat(lim))); m; m &= m - 1) { const Seg& s = segs[p[i + __builtin_ctz(m)]]; const Run& r = runs[s.run]; const double t = segT(s.ax, s.az, s.dx, s.dz, s.L2, x, z), ex = x - s.ax - s.dx * t, ez = z - s.az - s.dz * t, d = hyp2(ex, ez) - s.hw - r.pave;
    const int k = perAt[s.run]; if (k >= 0 && k < two2.n && two2[k].r == s.run) { if (d < two2[k].d) two2[k] = {s.run, d, s.h0 + s.dh * t}; } else { perAt[s.run] = two2.n; two2.push({s.run, d, s.h0 + s.dh * t}); } }
  if (!two2.n) return false; int a = 0, b = -1; for (int k = 1; k < two2.n; k++) if (two2[k].d < two2[a].d) a = k; for (int k = 0; k < two2.n; k++) if (k != a && (b < 0 || two2[k].d < two2[b].d)) b = k;
  double s = 0, ws = 0; for (int i = 0; i < 2; i++) { const int k = i ? b : a; if (k < 0 || (i && !(two2[k].d <= LOT_PAIR))) continue; double w = 1 / hi(0.5, two2[k].d); s += (streetH(x, z, two2[k].h, false) + KERB) * w; ws += w; }
  y = s / ws; dd = two2[a].d; return true; }
static COLD double hwLot(double x, double z, double y) {
  Near n = nearest(x, z, F_express); if (n.q < 0) return y; const Run& r = n.r(); double e = n.d - r.verge; if (e < 0 || e > LOT_REACH) return y; const double px = n.px(), pz = n.pz(), h = n.h();
  if (r.cutA || r.cutB) { if (portalDist(r, px, pz) < APPROACH_WALL) return y; for (int k = 0; k < cuts.n; k++) if (cuts[k].r == n.ri() && hyp2(cuts[k].x - px, cuts[k].z - pz) < HOLD + DECK_END) return y; }
  double dl = hyp2(x - px, z - pz); if (dl == 0) dl = 1; double ux = (x - px) / dl, uz = (z - pz) / dl, o = r.hw + r.verge + 0.3, ge = g(px + ux * o, pz + uz * o); if (!(ab(ge - h) <= LOT_AGREE && ab(g(x, z) - h) <= LOT_AGREE + LOT_SLOPE * e)) return y;
  double B = lo(LOT_REACH, hi(LOT_MIN, ab(y - h) / LOT_SLOPE)); return e >= B ? y : h + (y - h) * sstep(e / B); }
static double ground0(double x, double z) { double gz = g(x, z), y, d; if (city && lot(x, z, y, d) && d <= CITY_REACH) { if (warp) y = hwLot(x, z, y); return hasRail ? banks(x, z, gz, true, y) : y; } return banks(x, z, gz, false, gz); }
static COLD double offClamp(double x, double z, double y) { const i32 *p, *e; if (!offC.of(x, z, p, e)) return y;
  for (; p < e; p++) { const Seg& s = segs[*p]; const Run& r = runs[s.run]; double t0 = ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.L2; if ((t0 < 0 && s.s == 0) || (t0 > 1 && s.s == r.n - 2)) continue; double t = clampd(t0, 0, 1), d = hyp2(x - s.ax - s.dx * t, z - s.az - s.dz * t), hy = s.h0 + s.dh * t;
    if (r.off == O_deck) { double q = d - r.hw - DECK_SIDE - 0.05; if (q <= 0) y = lo(y, hy - DECK_DEPTH - UNDER); else if (q <= DECK_CUT) y = lo(y, hi(hy - DECK_DEPTH - UNDER + CUT * q, lo(y, WL + DECK_DRY))); }
    else { double q = d - r.hw - TUBE_SIDE - 0.5, gn = g(x, z); if (gn < WL) { if (q <= 0) y = hi(y, lo(hy + TUBE_H + OVER, gn + SLAB_MAX)); } else if (q <= FM * FILL_SLOPE) y = hi(y, lo(hy + TUBE_H + FILL_OVER, gn + FM) - hi(0, q) / FILL_SLOPE); } }
  return y; }
static COLD double portalFill(double x, double z, double y) { for (int k = 0; k < nPT; k++) { const Portal& p = PT[k]; double u, v; portalUV(p, x, z, u, v); double av = ab(v); if (u > FILL_NEAR + FM * FILL_SLOPE + 1 || av > p.W + FM * FILL_SLOPE + 1) continue; double gn = g(x, z); if (gn < WL) continue; double tG = lo(p.topG, portalTopAt(p, v));
    if (u >= PORTAL_T / 2 - (warp ? 0.05 : 0)) { double e = hi(hi(0, av - p.W), u - FILL_NEAR); y = hi(y, lo(p.y + tG, gn + FM) - e / FILL_SLOPE); } else if (u < -PORTAL_T / 2 && av > p.W && u > -tG / WING_SLOPE) y = hi(y, p.y + tG + u * WING_SLOPE - (av - p.W) / FILL_SLOPE); }
  return y; }
static double portalClamp(double x, double z, double y) { for (int k = 0; k < nPT; k++) { const Portal& p = PT[k]; double u, v; portalUV(p, x, z, u, v); if (u >= -0.05 && u <= PORTAL_T / 2 + 0.05 && ab(v) <= p.W + 0.05) { y = lo(y, p.y + (u < PORTAL_T / 4 && ab(v) <= p.hwT + 0.05 ? TUBE_H - 0.1 : portalTopAt(p, v) - 0.3)); if (p.rail) y = hi(y, p.y - (ab(v) <= p.hwT + 0.05 ? SILL : PORTAL_FOOT) + 0.1); } } return y; }
static double ground(double x, double z) { return portalClamp(x, z, portalFill(x, z, offClamp(x, z, ground0(x, z)))); }

// ---- where a carriageway is over a railway's bed (streetOverBed's has)
static bool overBed(double x, double z) {
  if (anyLx) for (int q = 0; q < nJ; q++) if (JN[q].lx && hyp2(x - JN[q].x, z - JN[q].z) < JN[q].r) return true;
  for (int k = 0; k < nSobE; k++) { const End& c = sobE[k]; double u = (c.x - x) * c.dx + (c.z - z) * c.dz; if (u > -0.01 && u < HOLD && ab((z - c.z) * c.dx - (x - c.x) * c.dz) < c.w) return true; }
  for (int k = 0; k < nSobS; k++) { const Seg& s = segs[(int)sobS[k]]; double t = segT(s.ax, s.az, s.dx, s.dz, s.L2, x, z); if (hyp2(x - s.ax - s.dx * t, z - s.az - s.dz * t) < s.hw) return true; } return false; }
static COLD int region(double x, double z) {
  for (int k = 0; k < nPT; k++) { double u, v; portalUV(PT[k], x, z, u, v); if (u >= -0.005 && u <= PORTAL_T / 2 + 0.005 && ab(v) <= PT[k].W + 0.005) return K_lip; }
  const i32 *p, *e; if (!idxC.of(x, z, p, e)) return K_ground; int best = K_ground, rank = 99; bool hasB = false; static const u8 RK[] = {99, 99, 0, 99, 2, 6, 4, 5, 3, 99, 1}; if (!(roughAll<A_sides>(p, e - p, x, z) <= 0.03 + ROUGH)) return K_ground; const float* D = roughD;
  for (; p < e; p++) { if (*D++ > 0.03f + ROUGH) continue; const Seg& s = segs[*p]; const Run& r = runs[s.run]; double t0 = ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.L2; if (pastCut(r, s.s, t0, 0)) continue;
    if (r.cut) { bool in = false; for (int q = 0; q < r.cut->n && !in; q++) { const DEnd& c = (*r.cut)[q]; double a = (x - c.x) * c.ux + (z - c.z) * c.uz, v = (z - c.z) * c.ux - (x - c.x) * c.uz; in = a > 0 && a < c.D && ab(v) < c.W; } if (in) continue; }
    if (r.rail) { bool in = false; for (int q = 0; q < nPT && !in; q++) { double u, v; portalUV(PT[q], x, z, u, v); in = PT[q].rail && u >= 0 && u <= PORTAL_BEHIND && ab(v) <= PT[q].W; } if (in) continue; }
    double t = clampd(t0, 0, 1), d = hyp2(x - s.ax - s.dx * t, z - s.az - s.dz * t) - r.hw; int k;
    if (d <= (r.minor ? 0 : 0.03)) k = !r.minor ? K_tarmac : r.rail ? K_ballast : r.surf == 2 ? K_gravel : r.surf == 1 || r.kind == R_ped ? K_pavers : K_alley; else if (!r.minor && r.pave != 0 && d <= r.pave) k = K_pave; else if (d <= r.verge) k = K_verge; else continue;
    if (k == K_ballast) hasB = true; if (RK[k] < rank) { rank = RK[k]; best = k; } }
  return best == K_tarmac && hasB && !overBed(x, z) ? K_ballast : best; }

// ---- set up: the portals (portalsOf), the grids, the ends
static COLD void bends(Run& r) { if (r.bend) return; const int m = r.n - 1; double *D = anew<double>(m * 2 + 2), *B = r.bend = azero<double>(m * 4 + 4); u8* ok = azero<u8>(m + 1);
  for (int s = 0; s < m; s++) { double dx = r.pts[s * 2 + 2] - r.pts[s * 2], dz = r.pts[s * 2 + 3] - r.pts[s * 2 + 1], l = hyp2(dx, dz); if (l < 1e-3) continue; ok[s] = 1; D[s * 2] = dx / l; D[s * 2 + 1] = dz / l; }
  auto mid = [](const double* a, const double* b, double* o) { double x = a[0] + b[0], z = a[1] + b[1], l = hyp2(x, z); if (l < 1e-3) { o[0] = b[0]; o[1] = b[1]; } else { o[0] = x / l; o[1] = z / l; } };
  for (int s = 0; s < m; s++) { if (!ok[s]) continue; const double* d = D + s * 2; int p = s - 1, q = s + 1; while (p >= 0 && !ok[p]) p--; while (q < m && !ok[q]) q++; if (p >= 0) mid(D + p * 2, d, B + s * 4); else { B[s * 4] = d[0]; B[s * 4 + 1] = d[1]; } if (q < m) mid(d, D + q * 2, B + s * 4 + 2); else { B[s * 4 + 2] = d[0]; B[s * 4 + 3] = d[1]; } } }
static COLD void portals() {
  Vec<Portal> O; int nt = 0; i32* tubes = anew<i32>(nRuns + 1); for (int i = 0; i < nRuns; i++) if (runs[i].off == O_tube) tubes[nt++] = i;
  auto turn = [](Portal& p, double ux, double uz) { p.dx = ux; p.dz = uz; p.hx = -uz * p.c + ux * p.s; p.hz = ux * p.c + uz * p.s; };
  for (int i = 0; i < nRuns; i++) for (int B = 0; B < 2; B++) { const Run& r = runs[i]; if ((B ? r.cutB : r.cutA) != O_tube || r.ns < 2) continue; const double* S = r.shape; const int a = B ? r.ns - 1 : 0, b = B ? r.ns - 2 : 1; const double x = S[a * 2], z = S[a * 2 + 1], px = S[b * 2], pz = S[b * 2 + 1]; double nx = px, nz = pz, th = r.hw;
      for (int k = 0; k < nt; k++) { const Run& t = runs[tubes[k]]; if (t.ns < 2) continue; const double* Q = t.shape; const int e = t.ns - 1; int o; if (hyp2(Q[0] - x, Q[1] - z) < 0.02) o = 1; else if (hyp2(Q[e * 2] - x, Q[e * 2 + 1] - z) < 0.02) o = e - 1; else continue; nx = 2 * x - Q[o * 2]; nz = 2 * z - Q[o * 2 + 1]; th = hi(th, t.hw); break; }
      double dx = (x - px) + (x - nx), dz = (z - pz) + (z - nz); if (hyp2(dx, dz) < 1e-6) { dx = x - px; dz = z - pz; } double l = hyp2(dx, dz); if (l == 0) l = 1; const int sk = B ? r.skB : r.skA;
      Portal p; memset(&p, 0, sizeof p); p.x = x; p.z = z; p.phi = (sk - 128) * 3.141592653589793 / 180; p.c = TRIG[sk * 2]; p.s = TRIG[sk * 2 + 1]; turn(p, dx / l, dz / l); p.y = r.h[B ? r.n - 1 : 0]; p.hw = r.hw; p.hwT = th + TUBE_SIDE; p.W = p.hwT + PORTAL_W; p.rail = r.rail; O.push(p); }
  for (int i = 0; i < O.n; i++) { Portal& p = O[i]; if (p.rail) continue; for (int k = 0; k < nt; k++) { const Run& t = runs[tubes[k]]; if (t.ns < 2) continue; const double* Q = t.shape; const int e = t.ns - 1; const bool a0 = hyp2(Q[0] - p.x, Q[1] - p.z) < 0.05, a1 = !a0 && hyp2(Q[e * 2] - p.x, Q[e * 2 + 1] - p.z) < 0.05; if (!a0 && !a1) continue; const int o = a0 ? 1 : e - 1; double qx = Q[o * 2], qz = Q[o * 2 + 1], l = hyp2(qx - p.x, qz - p.z); if (l == 0) l = 1; turn(p, (qx - p.x) / l, (qz - p.z) / l); break; } }
  i32 *R = anew<i32>(O.n + 1), *kept = anew<i32>(O.n + 1); auto byW = [&](i32 a, i32 b) { const Portal &p = O[a], &q = O[b]; if (p.hwT != q.hwT) return p.hwT > q.hwT; if (p.x != q.x) return p.x < q.x; return p.z < q.z; };
  { int n = 0, m = 0; for (int i = 0; i < O.n; i++) if (!O[i].rail) R[n++] = i; msort(R, n, byW); for (int i = 0; i < n; i++) { Portal& p = O[R[i]]; bool in = false; for (int k = 0; k < m && !in; k++) in = hyp2(O[kept[k]].x - p.x, O[kept[k]].z - p.z) < 0.5; if (in) p.drop = true; else kept[m++] = R[i]; } }
  for (int i = 0; i < O.n; i++) for (int j = 0; j < O.n; j++) { Portal &p = O[i], &q = O[j]; if (p.drop || q.drop || i == j || q.rail != p.rail || p.dx * q.dx + p.dz * q.dz < 0.95) continue; double d = hyp2(q.x - p.x, q.z - p.z); if (d < p.W + q.W + 3) { p.twin = true; p.tx = q.x; p.tz = q.z; p.tW = q.W; } }
  { int n = 0, m = 0; for (int i = 0; i < O.n; i++) if (O[i].rail) R[n++] = i; msort(R, n, byW); for (int i = 0; i < n; i++) { Portal& p = O[R[i]]; bool in = false; for (int k = 0; k < m && !in; k++) { double u, v; portalUV(O[kept[k]], p.x, p.z, u, v); in = u > -1 && u < PORTAL_T + 1 && ab(v) <= O[kept[k]].W; } if (in) p.drop = true; else kept[m++] = R[i]; } }
  nPT = 0; PT = anew<Portal>(O.n + 1); for (int i = 0; i < O.n; i++) if (!O[i].drop) PT[nPT++] = O[i];
  Vec<double> need; for (int i = 0; i < nPT; i++) { Portal& p = PT[i]; need.n = 0;
    auto tEnd = [&](double v) { double u = PORTAL_T / 2 + 1, gs = g(p.x + p.dx * u + p.hx * v, p.z + p.dz * u + p.hz * v); return hi(TUBE_H + TOP_OVER, lo(WALL_FULL, gs == gs ? __builtin_ceil((gs - p.y) * 4) / 4 : 0)); };
    double tA = tEnd(-p.W), tB = tEnd(p.W); p.topG = hi(tA, tB);
    for (int k = 0; k < nRuns; k++) { const Run& r = runs[k]; if (r.off || r.rail) continue; const double reach = r.hw + r.pave + r.verge + 0.5;
      for (int s = 0; s + 1 < r.n; s++) { double ax = r.pts[s * 2], az = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3], ua, va, ub, vb; portalUV(p, ax, az, ua, va); portalUV(p, bx, bz, ub, vb); const double l = hyp2(bx - ax, bz - az); if (hi(ua, ub) < -1 - reach || lo(ua, ub) > PORTAL_T + 1 + reach || lo(ab(va), ab(vb)) > p.W + reach + l) continue;
        const double n = hi(1, __builtin_ceil(l / 0.5)); for (double q = 0; q <= n; q++) { double t = q / n, u = ua + (ub - ua) * t, v = va + (vb - va) * t; if (u < -1 - reach || u > PORTAL_T + 1 + reach || ab(v) > p.W + reach) continue; double w = r.h[s] + (r.h[s + 1] - r.h[s]) * t + (r.pave != 0 ? KERB : 0) - p.y + TOP_OVER; const double dv[] = {-reach, 0, reach}; for (int c = 0; c < 3; c++) { need.push(clampd(v + dv[c], -p.W, p.W)); need.push(w); } } } }
    for (int it = 0; it < 4; it++) for (int q = 0; q < need.n; q += 2) { double f = (need[q] + p.W) / (2 * p.W), at = tA + (tB - tA) * f, d = need[q + 1] - at; if (d <= 1e-3) continue; double k = d / ((1 - f) * (1 - f) + f * f); tA += k * (1 - f); tB += k * f; }
    for (int q = 0; q < need.n; q += 2) { double f = (need[q] + p.W) / (2 * p.W), d = need[q + 1] - (tA + (tB - tA) * f); if (d > 0) { tA += d; tB += d; } }
    p.tA = tA; p.tB = tB; p.top = hi(tA, tB); }
  for (int i = 0; i < nPT; i++) for (int j = 0; j < nPT; j++) { Portal &p = PT[i], &q = PT[j]; if (i == j || q.rail != p.rail || !(p.dx * q.dx + p.dz * q.dz > 0.95) || !(hyp2(q.x - p.x, q.z - p.z) < p.W + q.W + 0.5)) continue; double tp = hi(p.y + p.top, q.y + q.top); p.top = p.tA = p.tB = tp - p.y; q.top = q.tA = q.tB = tp - q.y; }
}
static double runHAt(const Run& r, double x, double z) { double b = INF, h = r.h[0]; for (int q = 0; q + 1 < r.n; q++) { const Seg& s = segs[r.seg + q]; double t = segT(s.ax, s.az, s.dx, s.dz, s.L2, x, z), d = hyp2(x - s.ax - s.dx * t, z - s.az - s.dz * t); if (d < b) { b = d; h = s.h0 + s.dh * t; } } return h; }
static COLD void deckEnds() {
  Vec<DEnd> E; for (int i = 0; i < nRuns; i++) { const Run& r = runs[i]; if (r.off || r.rail || r.n < 2) continue; for (int B = 0; B < 2; B++) { if ((B ? r.cutB : r.cutA) != O_deck) continue; const int a = B ? r.n - 1 : 0, b = B ? r.n - 2 : 1; double x = r.pts[a * 2], z = r.pts[a * 2 + 1], dx = x - r.pts[b * 2], dz = z - r.pts[b * 2 + 1], l = hyp2(dx, dz); if (l == 0) l = 1;
      const Run* dk = 0; for (int k = 0; k < nRuns && !dk; k++) { const Run& t = runs[k]; if (t.off != O_deck || t.n < 2) continue; const int m = t.n * 2; if ((ab(t.pts[0] - x) < 0.02 && ab(t.pts[1] - z) < 0.02) || (ab(t.pts[m - 2] - x) < 0.02 && ab(t.pts[m - 1] - z) < 0.02)) dk = &t; }
      double len = DECK_END; if (dk) { len = 0; for (int q = 1; q < dk->n; q++) len += hyp2(dk->pts[q * 2] - dk->pts[q * 2 - 2], dk->pts[q * 2 + 1] - dk->pts[q * 2 - 1]); } E.push({i, x, z, dx / l, dz / l, r.h[a], (dk ? dk->hw : r.hw) + DECK_SIDE, lo(DECK_END, len)}); } }
  if (!E.n) return;
  for (int i = 0; i < nRuns; i++) { Run& r = runs[i]; if (r.off || r.rail || r.n < 2) continue; double x0 = INF, z0 = INF, x1 = -INF, z1 = -INF; for (int q = 0; q < r.n; q++) { x0 = lo(x0, r.pts[q * 2]); x1 = hi(x1, r.pts[q * 2]); z0 = lo(z0, r.pts[q * 2 + 1]); z1 = hi(z1, r.pts[q * 2 + 1]); } const double reach = r.hw + side(r) + 1;
    for (int k = 0; k < E.n; k++) { const DEnd& e = E[k]; if (e.r == i) continue; const double R = reach + e.D + e.W; if (e.x < x0 - R || e.x > x1 + R || e.z < z0 - R || e.z > z1 + R || ab(runHAt(r, e.x, e.z) - e.y) >= DECK_END_DY) continue;
      bool own = false; for (int q = 0; q < E.n && !own; q++) if (E[q].r == i) { double a = (E[q].x - e.x) * e.ux + (E[q].z - e.z) * e.uz, v = (E[q].z - e.z) * e.ux - (E[q].x - e.x) * e.uz; own = a > -0.5 && a < e.D + 0.5 && ab(v) < e.W + 0.5; } if (own) continue;
      if (!r.cut) { r.cut = anew<Vec<DEnd>>(1); *r.cut = Vec<DEnd>(); } r.cut->push(e); } } }
static COLD void overBeds() {
  Vec<End> E; for (int i = 0; i < nRuns; i++) { const Run& r = runs[i]; if (r.off || r.minor || r.n < 2) continue; for (int B = 0; B < 2; B++) if (B ? r.cutB : r.cutA) { const int a = B ? r.n - 1 : 0, b = B ? r.n - 2 : 1; double dx = r.pts[a * 2] - r.pts[b * 2], dz = r.pts[a * 2 + 1] - r.pts[b * 2 + 1], l = hyp2(dx, dz); if (l == 0) l = 1; E.push({r.pts[a * 2], r.pts[a * 2 + 1], dx / l, dz / l, r.hw + 1}); } } sobE = E.p; nSobE = E.n;
  Vec<double> S; Vec<i32> rl; for (int q = 0; q < nSegs; q++) if (runs[segs[q].run].rail && !runs[segs[q].run].off) rl.push(q);
  struct RB { double x0, x1, z0, z1; int a, e; }; Vec<RB> rb; for (int k = 0; k < rl.n; k++) { const Seg& c = segs[rl[k]]; const double hw = runs[c.run].hw + 0.01, bx = c.ax + c.dx, bz = c.az + c.dz; if (!k || segs[rl[k - 1]].run != c.run) rb.push({INF, -INF, INF, -INF, k, k}); RB& b = rb[rb.n - 1]; b.x0 = lo(b.x0, lo(c.ax, bx) - hw); b.x1 = hi(b.x1, hi(c.ax, bx) + hw); b.z0 = lo(b.z0, lo(c.az, bz) - hw); b.z1 = hi(b.z1, hi(c.az, bz) + hw); b.e = k + 1; } /* (each railway's box, a bit to spare) */
  if (rl.n) for (int q = 0; q < nSegs; q++) { const Seg& a = segs[q]; const Run& r = runs[a.run]; if (r.off || r.rail || r.minor) continue; const double *A = r.pts + a.s * 2, ha = r.h[a.s], hb = r.h[a.s + 1]; bool in = false;
      for (int g = 0; g < rb.n && !in; g++) if (const RB& b = rb[g]; !(hi(A[0], A[2]) + r.hw < b.x0 || lo(A[0], A[2]) - r.hw > b.x1 || hi(A[1], A[3]) + r.hw < b.z0 || lo(A[1], A[3]) - r.hw > b.z1)) for (int k = b.a; k < b.e && !in; k++) { const Seg& c = segs[rl[k]]; const Run& w = runs[c.run]; const double *C = w.pts + c.s * 2, hc = w.h[c.s], hd = w.h[c.s + 1], m = r.hw + w.hw; if (hi(A[0], A[2]) + r.hw + w.hw < lo(C[0], C[2]) || lo(A[0], A[2]) - r.hw - w.hw > hi(C[0], C[2]) || hi(A[1], A[3]) + r.hw + w.hw < lo(C[1], C[3]) || lo(A[1], A[3]) - r.hw - w.hw > hi(C[1], C[3])) continue;
        const double P[4][3] = {{A[0], A[1], ha}, {A[2], A[3], hb}, {C[0], C[1], hc}, {C[2], C[3], hd}}; for (int e = 0; e < 4 && !in; e++) { const Seg& o = e < 2 ? c : a; double t = segT(o.ax, o.az, o.dx, o.dz, o.L2, P[e][0], P[e][1]), d = hyp2(P[e][0] - o.ax - o.dx * t, P[e][1] - o.az - o.dz * t); if (d >= m) continue; in = ab(o.h0 + o.dh * t - P[e][2]) >= STACK_D; } }
      if (in) S.push(q); }
  sobS = S.p; nSobS = S.n; }
// the rules for a chunk's network, asked within [x0, z0, x1, z1] (runs, JN and the natural ground set)
static void makeRules(double x0, double z0, double x1, double z1) {
  jLast.x = __builtin_nan(""); FM = warp ? 8 : 4; hasRail = lxs = anyLx = false; NEAR_D = 0; nSegs = 0; bc = {}; hc = {}; per = {}; two2 = {}; cuts = {}; railCuts = {}; perAt = anew<i32>(nRuns + 1);
  for (int i = 0; i < nRuns; i++) { Run& r = runs[i]; perAt[i] = -1; r.seg = nSegs; nSegs += r.n > 0 ? r.n - 1 : 0; if (r.rail) hasRail = true; if (!r.off) NEAR_D = hi(NEAR_D, r.hw); r.bend = 0; r.cut = 0; r.s = anew<double>(r.n + 1); r.s[0] = r.s0; for (int q = 1; q < r.n; q++) r.s[q] = r.s[q - 1] + hyp2(r.pts[q * 2] - r.pts[q * 2 - 2], r.pts[q * 2 + 1] - r.pts[q * 2 - 1]); }
  NEAR_D = PAD_N - NEAR_D; for (int q = 0; q < nJ; q++) if (JN[q].lx) lxs = anyLx = true;
  segs = anew<Seg>(nSegs + 1); idxC.box(x0, z0, x1, z1); nearC.box(x0, z0, x1, z1); offC.box(x0, z0, x1, z1); jC.box(x0 - 160, z0 - 160, x1 + 160, z1 + 160);
  for (int i = 0, q = 0; i < nRuns; i++) for (int s = 0; s + 1 < runs[i].n; s++, q++) { const Run& r = runs[i]; const double* p = r.pts + s * 2; Seg& S = segs[q]; S.ax = p[0]; S.az = p[1]; S.dx = p[2] - p[0]; S.dz = p[3] - p[1]; S.L2 = l2of(S.dx, S.dz); S.h0 = r.h[s]; S.dh = r.h[s + 1] - r.h[s]; S.hw = r.hw; S.run = i; S.s = s; }
  midX = (x0 + x1) / 2; midZ = (z0 + z1) / 2; wideRoads = false; memset(hasF, 0, sizeof hasF); fseg = anew<FSeg>(nSegs + 1); roughD = anew<float>(nSegs + 4); roughR = anew<i32>(nSegs + 4); few = anew<Few>(idxC.ni * idxC.nj + 1); memset(few, 0xff, idxC.ni * idxC.nj * sizeof(Few));
  for (int i = 0; i < nRuns; i++) { const Run& r = runs[i]; if (r.off) continue; if (r.hw > PAD_N - 0.5) wideRoads = true; for (int f = 0; f < 6; f++) if (passes(r, f)) hasF[f] = true; }
  for (int q = 0; q < nSegs; q++) { const Seg& S = segs[q]; const Run& r = runs[S.run]; fseg[q] = {(float)(S.ax - midX), (float)(S.az - midZ), (float)S.dx, (float)S.dz, (float)(1 / S.L2), (float)S.hw, (float)side(r), S.run | (r.minor ? S_minor : 0) | (r.pave == 0 ? S_bare : 0)}; } fseg[nSegs] = {0, 0, 0, 0, 0, -FAR, 0, S_minor | S_bare};
  for (int pass = 0; pass < 2; pass++) { if (pass) { idxC.sums(); nearC.sums(); offC.sums(); jC.sums(); }
    for (int q = 0; q < nSegs; q++) { const Run& r = runs[segs[q].run]; if (r.off == O_rails) continue; const double* p = r.pts + segs[q].s * 2; const double a = lo(p[0], p[2]), b = lo(p[1], p[3]), c = hi(p[0], p[2]), d = hi(p[1], p[3]);
      if (r.off) { const double w = r.hw + (r.off == O_deck ? DECK_SIDE + DECK_CUT : TUBE_SIDE + 0.5 + FM * FILL_SLOPE); if (pass) offC.put(a - w, b - w, c + w, d + w, q); else offC.count(a - w, b - w, c + w, d + w); }
      else if (pass) { idxC.put(a - PAD, b - PAD, c + PAD, d + PAD, q); nearC.put(a - PAD_N, b - PAD_N, c + PAD_N, d + PAD_N, q); } else { idxC.count(a - PAD, b - PAD, c + PAD, d + PAD); nearC.count(a - PAD_N, b - PAD_N, c + PAD_N, d + PAD_N); } }
    for (int q = 0; q < nJ; q++) { const Junc& J = JN[q]; const double w = J.r, x = J.x, z = J.z; if (pass) jC.put(x - w - JBLEND, z - w - JBLEND, x + w + JBLEND, z + w + JBLEND, q); else jC.count(x - w - JBLEND, z - w - JBLEND, x + w + JBLEND, z + w + JBLEND); } }
  portals(); deckEnds(); overBeds();
  for (int i = 0; i < nRuns; i++) { const Run& r = runs[i]; if (r.off || r.n < 2) continue; for (int B = 0; B < 2; B++) { if (!(B ? r.cutB : r.cutA)) continue; const int a = B ? r.n - 1 : 0, b = B ? r.n - 2 : 1; double dx = r.pts[a * 2] - r.pts[b * 2], dz = r.pts[a * 2 + 1] - r.pts[b * 2 + 1], l = hyp2(dx, dz); if (l == 0) l = 1; double sd = side(r); Cut c = {i, r.pts[a * 2], r.pts[a * 2 + 1], dx / l, dz / l, r.h[a], sd != 0 ? sd : 1}; if (!r.minor) cuts.push(c); if (r.rail) railCuts.push(c); } }
}

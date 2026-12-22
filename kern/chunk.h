// A layout chunk's mesh (src/layout/mesh.js meshChunk, cliff.js): from the bake's stored points, or a coarse chunk's edge
// points, or a chunk of nothing but ground; the same points, heights, triangles and markings to the last bit.
#pragma once
#include "delaunay.h"
#include "rules.h"
#include "simd.h"

// the job (src/layoutK.js fills it: the numbers in this order)
struct Job { double x0, z0, size, city, warp, gx0, gz0, gsp, gf, wl, dwl, latI, latJ, ni, nj, fine, nRuns, nJ, rk, rn, r0, rd, rh, su, jx, jg, jp, G, eg, ne0, ne1, ne2, ne3, nP, PX, PZ, kinds, nE, E, nE0, nKS, ks, nKF, kf, nBis, bis, nW, walls, eW, eE, eS, eN, eLen, hasC, c0, c1, c2, c3, cl, clx, clz, clf, clI, clJ, cln, clR, clMin, clTol, trig, lenSplit, sqFine, sqBlock; };
static Job job;
static iptr OUT[160]; // (what a job made: a pointer and a count a slot, layoutK.js)
static inline void put(int slot, const void* p, int n) { OUT[slot * 2] = (iptr)p; OUT[slot * 2 + 1] = n; }
// (an index for nv corners: 16 bits each where that's enough)
static void putIx(int slot, const u32* I, int n, int nv) { if (nv > 65536) return put(slot, I, n); u16* o = anew<u16>(n + 1); int i = 0; for (; i + 8 <= n; i += 8) wasm_v128_store(o + i, wasm_i8x16_shuffle(wasm_v128_load(I + i), wasm_v128_load(I + i + 4), 0, 1, 4, 5, 8, 9, 12, 13, 16, 17, 20, 21, 24, 25, 28, 29)); for (; i < n; i++) o[i] = I[i]; put(slot, o, n); }
// (the box of a slot's positions, in slot 12)
static double BOX[80][6];
static void putBox(int slot) { const float* p = (float*)OUT[slot * 2]; const int n = (int)OUT[slot * 2 + 1]; v128_t a = wasm_f32x4_const_splat(__builtin_inff()), b = wasm_f32x4_const_splat(-__builtin_inff()); int i = 0; for (; i + 3 < n; i += 3) { const v128_t v = wasm_v128_load(p + i); a = wasm_f32x4_pmin(a, v); b = wasm_f32x4_pmax(b, v); } float A[4], B[4]; wasm_v128_store(A, a); wasm_v128_store(B, b); double* o = BOX[slot]; for (int q = 0; q < 3; q++) { if (i < n) { const float x = p[i + q]; if (x < A[q]) A[q] = x; if (x > B[q]) B[q] = x; } o[q] = A[q]; o[q + 3] = B[q]; } }

static COLD void decode() {
  const Job& j = job; const u8* rk = (u8*)(uptr)j.rk; const u16* rn = (u16*)(uptr)j.rn; i32* r0 = (i32*)(uptr)j.r0; const i16 *rd = (i16*)(uptr)j.rd, *rh = (i16*)(uptr)j.rh; i32* jx = (i32*)(uptr)j.jx; const i16* jg = (i16*)(uptr)j.jg; const double* su = (double*)(uptr)j.su; const u8* jp = (u8*)(uptr)j.jp;
  city = j.city != 0; warp = j.warp != 0; gX0 = j.gx0; gZ0 = j.gz0; gSp = j.gsp; gF = (int)j.gf; WL = j.wl; latI = (int)j.latI; latJ = (int)j.latJ; latNi = (int)j.ni; latNj = (int)j.nj; latG = (float*)(uptr)j.G; TRIG = (double*)(uptr)j.trig;
  nRuns = (int)j.nRuns; runs = azero<Run>(nRuns + 1); for (int i = 3; i < nRuns * 3; i++) r0[i] += r0[i - 3]; int d = 0, e = 0;
  for (int i = 0; i < nRuns; i++) { Run& r = runs[i]; const u8* k = rk + i * 8; const int n = rn[i]; double *xs = anew<double>(n * 2), *zs = xs + n; xs[0] = r0[i * 3]; zs[0] = r0[i * 3 + 1]; for (int s = 1; s < n; s++, d++) { xs[s] = xs[s - 1] + rd[d * 2]; zs[s] = zs[s - 1] + rd[d * 2 + 1]; }
    i32* q = anew<i32>(n + 1); int m = 1; for (int s = 1; s < n; s++) { q[s] = (int)hi(1, __builtin_ceil(hyp2(xs[s] - xs[s - 1], zs[s] - zs[s - 1]) / 100 / 24)); m += q[s]; }
    r.n = m; r.pts = anew<double>(m * 2); r.h = anew<double>(m); double y = r0[i * 3 + 2]; r.pts[0] = j.x0 + xs[0] / 100; r.pts[1] = j.z0 + zs[0] / 100; r.h[0] = y / 100;
    for (int s = 1, o = 1; s < n; s++) for (int t = 1; t <= q[s]; t++, o++) { y += rh[e++]; r.pts[o * 2] = j.x0 + (xs[s - 1] + (xs[s] - xs[s - 1]) * t / q[s]) / 100; r.pts[o * 2 + 1] = j.z0 + (zs[s - 1] + (zs[s] - zs[s - 1]) * t / q[s]) / 100; r.h[o] = y / 100; }
    r.ns = n; r.shape = anew<double>(n * 2); for (int s = 0; s < n; s++) { r.shape[s * 2] = j.x0 + xs[s] / 100; r.shape[s * 2 + 1] = j.z0 + zs[s] / 100; }
    r.kind = k[0]; r.rail = k[0] == R_rail; r.minor = k[1] & 1; r.oneway = k[1] & 2; r.surf = (k[1] >> 2) & 3; r.off = k[1] & 16 ? O_deck : k[1] & 32 ? O_tube : k[1] & 64 ? O_rails : O_none; r.cutA = k[5] & 1 ? O_deck : k[5] & 2 ? O_tube : 0; r.cutB = k[5] & 4 ? O_deck : k[5] & 8 ? O_tube : 0; r.hw = k[2] / 10.0; r.pave = k[3] / 10.0; r.lanes = k[4]; r.skA = k[6]; r.skB = k[7]; r.s0 = su ? su[i] / 100 : 0;
    r.verge = r.minor || r.pave != 0 ? 0 : r.kind == R_highway ? 1.5 : r.kind == R_main ? 1 : 0.6; }
  nJ = (int)j.nJ; JN = anew<Junc>(nJ + 1); for (int i = 4; i < nJ * 4; i++) jx[i] += jx[i - 4];
  for (int i = 0; i < nJ; i++) JN[i] = {j.x0 + jx[i * 4] / 100.0, j.z0 + jx[i * 4 + 1] / 100.0, ab(jx[i * 4 + 2]) / 100, jx[i * 4 + 3] / 1000.0, jg[i * 2] / 1e4, jg[i * 2 + 1] / 1e4, jx[i * 4 + 2] < 0, jp && jp[i]};
}

// ---- the mesh
static Vec<i32> PX, PZ; static Vec<u32> kinds; static int N, nt; static i32 *ids; /* (each kept point's index) */ static double *X, *Z, *Y, *PY; static u32* idx; static u8* tk; static float *pos, *phys, *nrm, *nat; static int X0, Z0, SZ;
static i32 *E3; static int nE, nE0; static u8* kerbSet; static i32* gutter; static Tri T;
static int stFix, stFail, stSoft, stBend, stAdded;
static inline int cel(double v, double c) { return (int)fl(v / c); }
static inline bool inside(double x, double z, double m) { return x > X0 + m && z > Z0 + m && x < X0 + SZ - m && z < Z0 + SZ - m; }

// the outlines' edges by rows of a metre: which paved region a point is in (cm)
// (a row's edges four at a time; a last four filled up with edges no line crosses)
struct Row { i32 az[4], bz[4], ax[4], bx[4]; u32 bit[4]; };
static const int STEP = 128, ROW = 100; static i32* rowAt; static Row* rowV; static int row0, nRow; static const u8 PAVED[] = {K_lip, K_tarmac, K_kerb, K_ballast, K_pave, K_alley, K_pavers, K_gravel, K_verge};
static void rows() { row0 = cel(Z0, ROW) - 1; nRow = cel(Z0 + SZ, ROW) + 2 - row0; rowAt = azero<i32>(nRow + 2); i32* n = azero<i32>(nRow + 1);
  /* (the edges by how far right they reach, furthest first, in steps of STEP cm, so a row's done at the first four all left of a point) */ i32 *by = anew<i32>(nE0 + 1), *hd = 0; const int nb = SZ / STEP + 3; hd = azero<i32>(nb + 1); auto bin = [&](int e) { const int a = PX[E3[e * 3]], b = PX[E3[e * 3 + 1]], v = (X0 + SZ - (a > b ? a : b)) / STEP + 1; return v < 0 ? 0 : v >= nb ? nb - 1 : v; }; for (int e = 0; e < nE0; e++) hd[bin(e) + 1]++; for (int k = 1; k <= nb; k++) hd[k] += hd[k - 1]; for (int e = 0; e < nE0; e++) by[hd[bin(e)]++] = e;
  for (int p = 0; p < 2; p++) { for (int o = 0; o < nE0; o++) { const int e = by[o], a = E3[e * 3], b = E3[e * 3 + 1], az = PZ[a], bz = PZ[b]; if (az == bz) continue; int r = cel(az < bz ? az : bz, ROW) - row0, r1 = cel(az < bz ? bz : az, ROW) - row0; if (r < 0) r = 0; if (r1 >= nRow) r1 = nRow - 1; for (; r <= r1; r++) if (!p) n[r]++; else { const int i = n[r]++; Row& w = rowV[rowAt[r] + (i >> 2)]; const int k = i & 3; w.az[k] = az; w.bz[k] = bz; w.ax[k] = PX[a]; w.bx[k] = PX[b]; w.bit[k] = 1u << E3[e * 3 + 2]; } }
    if (!p) { for (int r = 0; r < nRow; r++) { rowAt[r + 1] = rowAt[r] + ((n[r] + 3) >> 2); n[r] = 0; } rowV = azero<Row>(rowAt[nRow] + 1); } } }
// (whole numbers first: an edge is crossed at z where its ends are either side of it, for sure right of x or for sure not where both
// its ends are, by more than any rounding; the crossing itself worked out only for what's left)
static int classify(double x, double z) { int r = cel(z, ROW) - row0; if (r < 0 || r >= nRow) return K_ground; const v128_t zi = wasm_i32x4_splat((int)fl(z)), xl = wasm_i32x4_splat((int)fl(x) - 2), xh = wasm_i32x4_splat((int)fl(x) + 2), stop = wasm_i32x4_splat((int)fl(x) - 2 - 2 * STEP); v128_t acc = wasm_i32x4_const_splat(0); u32 in = 0;
  for (const Row *p = rowV + rowAt[r], *e = rowV + rowAt[r + 1]; p < e; p++) { const v128_t az = wasm_v128_load(p->az), bz = wasm_v128_load(p->bz), ax = wasm_v128_load(p->ax), bx = wasm_v128_load(p->bx), mx = wasm_i32x4_max(ax, bx), on = wasm_v128_and(wasm_v128_xor(wasm_i32x4_gt(az, zi), wasm_i32x4_gt(bz, zi)), wasm_i32x4_gt(mx, xl)); if (!wasm_v128_any_true(on)) { if (!wasm_v128_any_true(wasm_i32x4_gt(mx, stop))) break; continue; } const v128_t sure = wasm_v128_and(on, wasm_i32x4_gt(wasm_i32x4_min(ax, bx), xh)); acc = wasm_v128_xor(acc, wasm_v128_and(sure, wasm_v128_load(p->bit)));
    for (u32 m = wasm_i32x4_bitmask(wasm_v128_andnot(on, sure)); m; m &= m - 1) { const int k = __builtin_ctz(m); if (x < (double)p->ax[k] + ((double)p->bx[k] - p->ax[k]) * (z - p->az[k]) / ((double)p->bz[k] - p->az[k])) in ^= p->bit[k]; } }
  acc = wasm_v128_xor(acc, wasm_i32x4_shuffle(acc, acc, 2, 3, 0, 1)); in ^= wasm_i32x4_extract_lane(acc, 0) ^ wasm_i32x4_extract_lane(acc, 1); if (in) for (int k = 0; k < 9; k++) if (in & (1u << PAVED[k])) return PAVED[k]; return K_ground; }
// the carriageways' edges by cells of 4 m: how far a point is from the nearest (cm)
static i32 *tarAt, *tarV; static int tar0i, tar0j, nTi, nTj;
static void tarmacs() { tar0i = cel(X0, 400); tar0j = cel(Z0, 400); nTi = cel(X0 + SZ, 400) - tar0i + 1; nTj = cel(Z0 + SZ, 400) - tar0j + 1; tarAt = azero<i32>(nTi * nTj + 2); const u32 t = 1u << K_tarmac;
  for (int p = 0; p < 2; p++) { for (int e = 0; e < nE; e++) { const int a = E3[e * 3], b = E3[e * 3 + 1]; if (!(kinds[a] & kinds[b] & t)) continue; int i0 = cel(lo(PX[a], PX[b]), 400) - tar0i, i1 = cel(hi(PX[a], PX[b]), 400) - tar0i, j0 = cel(lo(PZ[a], PZ[b]), 400) - tar0j, j1 = cel(hi(PZ[a], PZ[b]), 400) - tar0j; if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0; if (i1 >= nTi) i1 = nTi - 1; if (j1 >= nTj) j1 = nTj - 1; for (int i = i0; i <= i1; i++) for (int j = j0; j <= j1; j++) { const int k = i * nTj + j; if (!p) tarAt[k + 2]++; else tarV[tarAt[k + 1]++] = e; } }
    if (!p) { for (int k = 2; k < nTi * nTj + 2; k++) tarAt[k] += tarAt[k - 1]; tarV = anew<i32>(tarAt[nTi * nTj + 1] + 1); } } }
static double cmSeg(double x, double z, int a, int b) { double dx = (double)PX[b] - PX[a], dz = (double)PZ[b] - PZ[a], L2 = dx * dx + dz * dz; if (L2 == 0) L2 = 1; double t = clampd(((x - PX[a]) * dx + (z - PZ[a]) * dz) / L2, 0, 1); return hyp2(x - PX[a] - dx * t, z - PZ[a] - dz * t); }
static double tarmacD(double x, double z, double mx) { double b = mx; int i0 = cel(x - mx, 400) - tar0i, i1 = cel(x + mx, 400) - tar0i, j0 = cel(z - mx, 400) - tar0j, j1 = cel(z + mx, 400) - tar0j; if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0; if (i1 >= nTi) i1 = nTi - 1; if (j1 >= nTj) j1 = nTj - 1; for (int i = i0; i <= i1; i++) for (int j = j0; j <= j1; j++) for (int q = tarAt[i * nTj + j]; q < tarAt[i * nTj + j + 1]; q++) { const i32* e = E3 + tarV[q] * 3; b = lo(b, cmSeg(x, z, e[0], e[1])); } return b; }

// a grid of points (cm), 4 m cells, for how near the next one may stand
struct PGrid { IMap h; Vec<i32> nx, x, z; void init(int n) { h = {}; nx = {}; x = {}; z = {}; h.init(n + 16); } static i64 key(int i, int j) { return ((i64)i << 32) ^ (u32)j; }
  void add(int px, int pz) { i64 k = key(cel(px, 400), cel(pz, 400)); nx.push(h.get(k)); h.set(k, x.n); x.push(px); z.push(pz); }
  bool clear(double px, double pz, double d) const { for (int i = cel(px - d, 400); i <= cel(px + d, 400); i++) for (int j = cel(pz - d, 400); j <= cel(pz + d, 400); j++) for (int q = h.get(key(i, j)); q >= 0; q = nx[q]) if (hyp2(x[q] - px, z[q] - pz) < d) return false; return true; }
  bool box(double px, double pz, double d) const { const int r = (int)__builtin_ceil(d / 400), a = cel(px, 400), b = cel(pz, 400); for (int i = -r; i <= r; i++) for (int j = -r; j <= r; j++) for (int q = h.get(key(a + i, b + j)); q >= 0; q = nx[q]) if (ab(x[q] - px) < d && ab(z[q] - pz) < d) return true; return false; } };
static PGrid pg; static IMap byPt;
static int addPt(int x, int z) { const i64 k = PGrid::key(x, z); int i = byPt.get(k); if (i < 0) { i = PX.n; byPt.set(k, i); PX.push(x); PZ.push(z); kinds.push(0); } return i; }

// ---- the cliff detail (cliff.js): the lift on the ground there, and the points it wants
static bool clOn, clFade; static int clSides; static double clC[8]; static int clNC;
static double lift(double x, double z) { const Job& j = job; const float* R = (float*)(uptr)j.clR; const int n = (int)j.cln; double fi = (x - j.clx) / j.clf - j.clI, fj = (z - j.clz) / j.clf - j.clJ; int a = (int)clampd(fl(fi), 0, n - 2), b = (int)clampd(fl(fj), 0, n - 2); double u = fi - a, v = fj - b; const float *p = R + b * n + a, *q = p + n;
  double h = (p[0] * (1 - u) + p[1] * u) * (1 - v) + (q[0] * (1 - u) + q[1] * u) * v; if (h == 0 || !clFade) return h;
  double d = INF; const double S = j.size; if (clSides & 1) d = lo(d, x - j.x0); if (clSides & 2) d = lo(d, j.x0 + S - x); if (clSides & 4) d = lo(d, z - j.z0); if (clSides & 8) d = lo(d, j.z0 + S - z); for (int k = 0; k < clNC; k++) d = lo(d, hyp2(x - clC[k * 2], z - clC[k * 2 + 1])); return h * (d >= 40 ? 1 : d <= 0 ? 0 : smp(d / 40)); }
static COLD void cliffSet() { const Job& j = job; clOn = j.cl != 0; if (!clOn) return; clSides = (j.eW ? 1 : 0) | (j.eE ? 2 : 0) | (j.eS ? 4 : 0) | (j.eN ? 8 : 0); clNC = 0; if (j.hasC) { const double* c = &j.c0; for (int k = 0; k < 4; k++) if (c[k] == c[k]) { clC[clNC * 2] = j.x0 + (k & 1 ? j.size : 0); clC[clNC * 2 + 1] = j.z0 + (k & 2 ? j.size : 0); clNC++; } } clFade = clSides || clNC; }
// (put on the end of PX, PZ, no regions; edges: clear of the outlines' too)
static COLD int cliffPoints(bool edges) {
  const Job& j = job; const double f = j.clf, tol = j.clTol; const int I0 = (int)j.clI, J0 = (int)j.clJ, n = (int)j.cln, smin = (int)j.clMin; PGrid gr; gr.init(PX.n * 2); for (int i = 0; i < PX.n; i++) gr.add(PX[i], PZ[i]);
  IMap sm; Vec<i32> sn, se; if (edges) { sm.init(nE + 16); for (int e = 0; e < nE; e++) { i64 k = PGrid::key(cel(((double)PX[E3[e * 3]] + PX[E3[e * 3 + 1]]) / 2, 400), cel(((double)PZ[E3[e * 3]] + PZ[E3[e * 3 + 1]]) / 2, 400)); sn.push(sm.get(k)); sm.set(k, se.n); se.push(e); } }
  auto nearEdge = [&](double x, double z) { if (!edges) return false; const int a = cel(x, 400), b = cel(z, 400); for (int i = -3; i <= 3; i++) for (int k = -3; k <= 3; k++) for (int q = sm.get(PGrid::key(a + i, b + k)); q >= 0; q = sn[q]) if (cmSeg(x, z, E3[se[q] * 3], E3[se[q] * 3 + 1]) < 200) return true; return false; };
  auto H = [&](int I, int J) { return lift(j.clx + I * f, j.clz + J * f); }; auto dn = [](int a, int s) { return (int)fl((double)a / s) * s; }; auto up = [](int a, int s) { return (int)__builtin_ceil((double)a / s) * s; }; int added = 0;
  for (int s = 4; s >= smin; s >>= 1) { const int s2 = s * 2; const double d = hi(60, 0.45 * s * f * 100);
    for (int J = up(J0 + 1, s); J < J0 + n - 1; J += s) for (int I = up(I0 + 1, s); I < I0 + n - 1; I += s) { if (I % s2 == 0 && J % s2 == 0) continue;
      const double x = jround((j.clx + I * f) * 100), z = jround((j.clz + J * f) * 100); if (x <= X0 + 100 || z <= Z0 + 100 || x >= X0 + SZ - 100 || z >= Z0 + SZ - 100) continue; const double h = H(I, J); if (h == 0) continue;
      const int Ia = dn(I, s2), Ja = dn(J, s2); const double u = (double)(I - Ia) / s2, v = (double)(J - Ja) / s2, b = (H(Ia, Ja) * (1 - u) + H(Ia + s2, Ja) * u) * (1 - v) + (H(Ia, Ja + s2) * (1 - u) + H(Ia + s2, Ja + s2) * u) * v;
      if (ab(h - b) <= tol || gr.box(x, z, d) || nearEdge(x, z)) continue; PX.push((int)x); PZ.push((int)z); kinds.push(0); gr.add((int)x, (int)z); added++; } }
  return added; }

static void normals(bool lifted) { memset(nrm, 0, N * 12);
  for (int q = 0; q < nt; q++) { const u32 a = idx[q * 3], b = idx[q * 3 + 1], c = idx[q * 3 + 2]; double ux, uy, uz, vx, vy, vz;
    if (lifted) { const float *A = pos + a * 3, *B = pos + b * 3, *C = pos + c * 3; ux = (double)B[0] - A[0]; uy = (double)B[1] - A[1]; uz = (double)B[2] - A[2]; vx = (double)C[0] - A[0]; vy = (double)C[1] - A[1]; vz = (double)C[2] - A[2]; } else { ux = X[b] - X[a]; uy = Y[b] - Y[a]; uz = Z[b] - Z[a]; vx = X[c] - X[a]; vy = Y[c] - Y[a]; vz = Z[c] - Z[a]; }
    const double nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const u32 v[3] = {a, b, c}; for (int e = 0; e < 3; e++) { float* o = nrm + v[e] * 3; o[0] = (float)(o[0] + nx); o[1] = (float)(o[1] + ny); o[2] = (float)(o[2] + nz); } }
  for (int k = 0; k < N; k++) { float* o = nrm + k * 3; double l = hyp3(o[0], o[1], o[2]); if (l == 0) l = 1; o[0] = (float)(o[0] / l); o[1] = (float)(o[1] / l); o[2] = (float)(o[2] / l); } }

// the points (cm) and what they're in; false: this chunk's to be worked out by the JavaScript
static COLD bool points() {
  const Job& j = job; const bool fine = j.fine != 0; PX = {}; PZ = {}; kinds = {}; nE = nE0 = 0; kerbSet = 0; gutter = 0; byPt = {}; stAdded = 0;
  if (j.nP) { const int n = (int)j.nP; PX.need(n + 4096); PZ.need(n + 4096); kinds.need(n + 4096); PX.n = PZ.n = kinds.n = n; memcpy(PX.p, (void*)(uptr)j.PX, n * 4); memcpy(PZ.p, (void*)(uptr)j.PZ, n * 4); memcpy(kinds.p, (void*)(uptr)j.kinds, n * 4); nE = (int)j.nE; nE0 = (int)j.nE0; E3 = (i32*)(uptr)j.E; if (clOn && j.clMin) stAdded = cliffPoints(true); }
  else { if (fine && nRuns) return false; byPt.init(4096); const u16* eg = (u16*)(uptr)j.eg; const double* ne = &j.ne0;
    for (int sd = 0, q = 0; sd < 4; sd++) { int p = 0; for (int i = 0; i < (int)ne[sd]; i++, q++) { p += eg[q * 2]; const int x = sd < 2 ? X0 + p : sd == 2 ? X0 : X0 + SZ, z = sd < 2 ? (sd ? Z0 + SZ : Z0) : Z0 + p; const int k = addPt(x, z); kinds[k] = eg[q * 2 + 1]; } }
    for (int s = 0; s <= SZ; s += 400) { addPt(X0 + s, Z0); addPt(X0 + s, Z0 + SZ); addPt(X0, Z0 + s); addPt(X0 + SZ, Z0 + s); }
    pg.init(PX.n * 4); for (int i = 0; i < PX.n; i++) pg.add(PX[i], PZ[i]); const float* G = latG;
    if (fine) { for (int b = 1; b < latNj - 1; b++) for (int a = 1; a < latNi - 1; a++) { const double x = jround((gX0 + (latI + a) * gSp) * 100), z = jround((gZ0 + (latJ + b) * gSp) * 100); if (inside(x, z, 50) && pg.clear(x, z, 75)) { addPt((int)x, (int)z); pg.add((int)x, (int)z); } }
      if (gF) { const int f = gF, nf = (latNi - 1) * f + 1, mf = (latNj - 1) * f + 1; const double fsp = gSp / f; const float* R = G + latNi * latNj; for (int J = f; J < mf - f; J++) for (int I = f; I < nf - f; I++) { if ((I % f == 0 && J % f == 0) || !(ab(R[J * nf + I]) > 0.25)) continue; const double x = jround((gX0 + (latI * f + I) * fsp) * 100), z = jround((gZ0 + (latJ * f + J) * fsp) * 100); if (inside(x, z, 50) && pg.clear(x, z, 75)) { addPt((int)x, (int)z); pg.add((int)x, (int)z); } } }
      if (clOn && j.clMin) stAdded = cliffPoints(true); }
    else {
      for (int i = 0; i < nRuns; i++) { const Run& r = runs[i]; if (r.off) continue; for (int q = 0; q < r.n; q++) { const double x = jround(r.pts[q * 2] * 100), z = jround(r.pts[q * 2 + 1] * 100); if (inside(x, z, 50)) addPt((int)x, (int)z); } }
      Vec<u8> keep; keep.need(PX.n + latNi * latNj); IMap cells; cells.init(4096);
      for (int i = 0; i < PX.n; i++) { if (PX[i] == X0 || PZ[i] == Z0 || PX[i] == X0 + SZ || PZ[i] == Z0 + SZ) { keep.push(1); continue; } const i64 k = (i64)cel(PX[i] - X0, 800) * 4096 + cel(PZ[i] - Z0, 800); if (cells.get(k) < 0) { cells.set(k, 1); keep.push(1); } else keep.push(0); }
      for (int b = 1; b < latNj - 1; b++) for (int a = 1; a < latNi - 1; a++) { const float* p = G + b * latNi + a; if (((latI + a) % 2 || (latJ + b) % 2) && !(hyp2((double)p[1] - p[-1], (double)p[latNi] - p[-latNi]) > 2 * gSp * 1.19)) continue; const double x = jround((gX0 + (latI + a) * gSp) * 100), z = jround((gZ0 + (latJ + b) * gSp) * 100); if (!inside(x, z, 50) || !pg.clear(x, z, 100)) continue; const int k = addPt((int)x, (int)z); if (k == keep.n) keep.push(1); else keep[k] = 1; }
      int m = 0; for (int i = 0; i < PX.n; i++) if (keep[i]) { PX[m] = PX[i]; PZ[m] = PZ[i]; kinds[m] = kinds[i]; m++; } PX.n = PZ.n = kinds.n = m; } }
  kerbSet = azero<u8>(PX.n + 1); gutter = anew<i32>(PX.n + 1); memset(gutter, 0xff, (PX.n + 1) * 4);
  { const i32 *k = (i32*)(uptr)j.ks, *f = (i32*)(uptr)j.kf; for (int i = 0; i < (int)j.nKS; i++) kerbSet[k[i]] = 1; for (int i = 0; i < (int)j.nKF; i++) gutter[f[i * 2]] = f[i * 2 + 1]; }
  return true; }

static bool rimOut(double x, double z, double y) { for (int k = 0; k < nPT; k++) { const Portal& p = PT[k]; double u, w; portalUV(p, x, z, u, w); if (u < -0.05 || u > PORTAL_T / 2 + 0.05 || ab(w) > p.W + 0.05) continue; const double d = y - p.y, tw = portalTopAt(p, w); const bool m = ab(w) <= p.hwT + 0.01; const double l = !m ? -PORTAL_FOOT : u < PORTAL_T / 4 ? -SILL : TUBE_H; if (m && d >= -SILL - 0.01 && d <= FLUSH + 0.01) continue; if (d < l - 0.005 || d > tw + 0.005) return true; } return false; }
// every point's height, drawn (Y) and felt (PY)
static void heights(int from) {
  const Job& j = job; const bool fine = j.fine != 0, pre = !fine && nRuns, edge = j.eW || j.eE || j.eS || j.eN || j.hasC, rim = warp && fine && nPT; const u32 tar = 1u << K_tarmac, bal = 1u << K_ballast, lp = 1u << K_lip;
  static const u8 ORDER[] = {K_alley, K_pavers, K_gravel, K_verge}; const int x1 = X0 + SZ, z1 = Z0 + SZ;
  for (int k = from; k < N; k++) { const int px = PX[k], pz = PZ[k]; const double x = px / 100.0, z = pz / 100.0; const u32 K = kinds[k]; X[k] = x; Z[k] = z;
    const int gt = gutter[k]; if (gt >= 0 && gt < k) { Y[k] = Y[gt] + KERB; PY[k] = PY[gt] + KERB * lo(1, KERB_W / PAVE_RAMP); continue; }
    int kind = -1; if (K) { if ((K & tar) && !((K & bal) && !overBed(x, z))) kind = K_tarmac; else if (K & bal) kind = K_ballast; else if (K & ((1u << K_kerb) | (1u << K_pave))) kind = K_pave; else { for (int q = 0; q < 4 && kind < 0; q++) if (K & (1u << ORDER[q])) kind = ORDER[q]; if (kind < 0 && (K & lp)) kind = K_lip; } if (kind < 0 && (K & tar)) kind = K_tarmac; }
    const bool ew = px == X0, ee = px == x1, es = pz == Z0, en = pz == z1; if (kind < 0) kind = !(ew || ee || es || en) && !pre ? classify(px, pz) : region(x, z);
    if (kind == K_ground && edge && (ew || ee || es || en)) { if ((ew || ee) && (es || en)) { if (j.hasC) { const double h = (&j.c0)[(ew ? 0 : 1) + (es ? 0 : 2)]; if (h == h) { Y[k] = PY[k] = h; continue; } } }
      else { const float* H = (float*)(uptr)(ew ? j.eW : ee ? j.eE : 0); double u = pz - Z0; if (!H) { H = (float*)(uptr)(es ? j.eS : en ? j.eN : 0); u = px - X0; } if (H) { const double f = u / 400; const int i = (int)lo(j.eLen - 2, fl(f)); Y[k] = PY[k] = H[i] + ((double)H[i + 1] - H[i]) * (f - i); continue; } } }
    if (kind == K_ground || kind == K_lip) { Y[k] = PY[k] = ground(x, z); continue; }
    const double y = drawn(x, z, kind); if (rim && (K & lp) && rimOut(x, z, y)) { Y[k] = PY[k] = ground(x, z); continue; }
    Y[k] = y; PY[k] = kind == K_pave && !(K & tar) ? y - KERB * (1 - lo(1, tarmacD(px, pz, PAVE_RAMP * 100) / (PAVE_RAMP * 100))) : y; } }
static bool triangulate(bool again) { // (again: with a coarse chunk's cliff points, its first heights already floats: cliff.js retri)
  double* q = anew<double>(N * 2 + 2); for (int k = 0; k < N; k++) { q[k * 2] = X[k]; q[k * 2 + 1] = Z[k]; } if (!T.make(q, N)) return false; T.conInit(); nt = T.len / 3; IMap seen; seen.init(nE + 1024); stFix = stFail = stSoft = stBend = 0; const int x1 = X0 + SZ, z1 = Z0 + SZ;
  auto fix = [&](int a, int b, int w) { if (a == b) return; if (!again) { const i64 k = a < b ? ((i64)a << 32) | b : ((i64)b << 32) | a; if (seen.get(k) >= 0) return; seen.set(k, 1); } if (T.fix(a, b)) stFix++; else if (w == 1) stSoft++; else if (w == 2) stBend++; else stFail++; };
  i32* s = anew<i32>(N + 1); for (int sd = 0; sd < 4; sd++) { int n = 0; for (int i = 0; i < N; i++) if (sd == 0 ? PZ[i] == Z0 : sd == 1 ? PZ[i] == z1 : sd == 2 ? PX[i] == X0 : PX[i] == x1) s[n++] = i; msort(s, n, [&](i32 a, i32 b) { return PX[a] != PX[b] ? PX[a] < PX[b] : PZ[a] < PZ[b]; }); for (int i = 0; i + 1 < n; i++) fix(s[i], s[i + 1], 0); }
  if (job.fine != 0) { for (int e = 0; e < nE; e++) { const int a = E3[e * 3], b = E3[e * 3 + 1]; if (E3[e * 3 + 2] == K_kerb || (PX[a] == PX[b] && (PX[a] == X0 || PX[a] == x1)) || (PZ[a] == PZ[b] && (PZ[a] == Z0 || PZ[a] == z1))) continue; fix(a, b, 0); }
    for (int e = 0; e < nE; e++) if (E3[e * 3 + 2] == K_kerb) fix(E3[e * 3], E3[e * 3 + 1], 1); const i32* b = (i32*)(uptr)job.bis; for (int i = 0; i < (int)job.nBis; i++) fix(b[i * 2], b[i * 2 + 1], 2); }
  const i32 *t = T.T, *H = T.H; u8* kd = azero<u8>(nt + 1);
  if (job.fine != 0) { auto cls = [&](int q) { const int a = t[q * 3], b = t[q * 3 + 1], c = t[q * 3 + 2]; return (u8)classify((X[a] + X[b] + X[c]) / 3 * 100, (Z[a] + Z[b] + Z[c]) / 3 * 100); };
    if (!stFail && !stSoft) { u8* done = azero<u8>(nt + 1); i32* st = anew<i32>(nt + 1); for (int f = 0; f < nt; f++) { if (done[f]) continue; const u8 k = cls(f); done[f] = 1; kd[f] = k; int n = 0; st[n++] = f; while (n) { const int q = st[--n]; for (int e = q * 3; e < q * 3 + 3; e++) { const int o = H[e]; if (o < 0 || T.con[e]) continue; const int u = o / 3; if (!done[u]) { done[u] = 1; kd[u] = k; st[n++] = u; } } } } }
    else for (int q = 0; q < nt; q++) kd[q] = cls(q);
    for (int q = 0; q < nt; q++) { const int a = t[q * 3], b = t[q * 3 + 1], c = t[q * 3 + 2]; if (kd[q] == K_pave && kerbSet[a] && kerbSet[b] && kerbSet[c] && tarmacD(jround((X[a] + X[b] + X[c]) / 3 * 100), jround((Z[a] + Z[b] + Z[c]) / 3 * 100), 50) <= (KERB_W + 0.02) * 100) kd[q] = K_kerb; if (kd[q] == K_tarmac && (Y[a] != PY[a] || Y[b] != PY[b] || Y[c] != PY[c])) kd[q] = K_pave; } }
  int at[17] = {0}; for (int q = 0; q < nt; q++) at[kd[q] + 1]++; for (int k = 1; k < 17; k++) at[k] += at[k - 1]; idx = anew<u32>(nt * 3 + 3); tk = anew<u8>(nt + 1);
  for (int q = 0; q < nt; q++) { const int o = at[kd[q]]++, a = t[q * 3]; int b = t[q * 3 + 1], c = t[q * 3 + 2]; const bool fl_ = again ? ((double)PZ[c] - PZ[a]) * ((double)PX[b] - PX[a]) - ((double)PX[c] - PX[a]) * ((double)PZ[b] - PZ[a]) > 0 : (Z[c] - Z[a]) * (X[b] - X[a]) - (X[c] - X[a]) * (Z[b] - Z[a]) > 0; if (fl_) { const int s = b; b = c; c = s; } idx[o * 3] = a; idx[o * 3 + 1] = b; idx[o * 3 + 2] = c; tk[o] = kd[q]; }
  return true; }
// everything up to the lift; ribbons come between (ribs.h), then cliffLift
static bool mesh() {
  X0 = (int)jround(job.x0 * 100); Z0 = (int)jround(job.z0 * 100); SZ = (int)jround(job.size * 100); cliffSet(); makeRules(job.x0 - 30, job.z0 - 30, job.x0 + job.size + 30, job.z0 + job.size + 30); if (!points()) return false; rows(); tarmacs();
  const bool more = job.fine == 0 && clOn && job.clMin; const int n0 = PX.n, cap = n0 + 16; N = n0; X = anew<double>(cap); Z = anew<double>(cap); Y = anew<double>(cap); PY = anew<double>(cap); heights(0); bool again = false;
  if (more) { stAdded = cliffPoints(false); if (stAdded) { again = true; N = PX.n; double *x = anew<double>(N), *z = anew<double>(N), *y = anew<double>(N), *p = anew<double>(N); for (int k = 0; k < N; k++) { x[k] = PX[k] / 100.0; z[k] = PZ[k] / 100.0; p[k] = y[k] = k < n0 ? (double)(float)Y[k] : g(x[k], z[k]); } X = x; Z = z; Y = y; PY = p; } }
  if (!triangulate(again)) return false; pos = anew<float>(N * 3 + 3); phys = anew<float>(N + 1); nrm = anew<float>(N * 3 + 3); nat = anew<float>(N + 1);
  for (int k = 0; k < N; k++) { pos[k * 3] = (float)X[k]; pos[k * 3 + 1] = (float)Y[k]; pos[k * 3 + 2] = (float)Z[k]; phys[k] = (float)PY[k]; nat[k] = (float)g(X[k], Z[k]); } normals(false); return true; }
static COLD void cliffLift() { if (!clOn) return; bool any = false; for (int k = 0; k < N; k++) { const double h = lift(pos[k * 3], pos[k * 3 + 2]); if (h == 0) continue; any = true; pos[k * 3 + 1] = (float)(pos[k * 3 + 1] + h); phys[k] = (float)(phys[k] + h); nat[k] = (float)(nat[k] + h); }
  if (!any && !(job.fine == 0 && stAdded)) return; float* n = anew<float>(N * 3 + 3); nrm = n; normals(true); }

// the physics: a grid of 4 m cells listing the triangles over each (physIndex), and the height on one (physAt)
static int phN; static u32 *phS, *phL;
static void physGrid() { const int nc = phN = (int)__builtin_ceil(job.size / 4), w = nc + 1; phS = azero<u32>(nc * nc + 2); i32 *bx = anew<i32>(nt * 4 + 4), *df = azero<i32>(w * w); const v128_t org = wasm_f64x2_make(job.x0, job.z0), qr = wasm_f64x2_const_splat(0.25), top = wasm_f64x2_splat(nc - 1), zr = wasm_f64x2_const_splat(0);
  auto cell = [&](v128_t v) { return wasm_i32x4_trunc_sat_f64x2_zero(wasm_f64x2_pmin(wasm_f64x2_pmax(wasm_f64x2_floor(wasm_f64x2_mul(wasm_f64x2_sub(wasm_f64x2_promote_low_f32x4(wasm_i32x4_shuffle(v, v, 0, 2, 0, 2)), org), qr)), zr), top)); };
  for (int q = 0; q < nt; q++) { if (tk[q] == K_lip) continue; const v128_t a = wasm_v128_load(pos + idx[q * 3] * 3), b = wasm_v128_load(pos + idx[q * 3 + 1] * 3), d = wasm_v128_load(pos + idx[q * 3 + 2] * 3); i32* o = bx + q * 4; wasm_v128_store(o, wasm_i64x2_shuffle(cell(wasm_f32x4_pmin(wasm_f32x4_pmin(a, b), d)), cell(wasm_f32x4_pmax(wasm_f32x4_pmax(a, b), d)), 0, 2)); df[o[1] * w + o[0]]++; df[o[1] * w + o[2] + 1]--; df[(o[3] + 1) * w + o[0]]--; df[(o[3] + 1) * w + o[2] + 1]++; }
  /* (how many over each cell: from the corners of each one's box, summed both ways) */ u32* f = anew<u32>(nc * nc + 1); u32 sum = 0; for (int k = 0; k < nc; k++) { i32 *r = df + k * w, run = 0; for (int i = 0; i < nc; i++) { if (k) r[i] += r[i - w]; run += r[i]; f[k * nc + i] = sum; sum += run; phS[k * nc + i + 1] = sum; } } phL = anew<u32>(sum + 1);
  for (int q = 0; q < nt; q++) { if (tk[q] == K_lip) continue; const i32* o = bx + q * 4; for (int k = o[1]; k <= o[3]; k++) for (u32 *g = f + k * nc + o[0], *e = f + k * nc + o[2]; g <= e; g++) phL[(*g)++] = q; } }
// (a cell's triangles as what the height on one asks of it, made when the cell's first asked about: s the sign of d, t what's outside past any rounding)
struct OnT { double bcz, cbx, caz, acx, cx, cz, d, s, t; int q; }; struct OnC { OnT* p; int n; struct OnF* f; };
// (and four at a time as floats: how far, from the cell's middle, a point is inside each edge, over its length and a bit: a point a millimetre and more outside one isn't on it)
struct OnF { v128_t a[3], b[3], c[3]; };
static OnC* phC; static const OnT* phQ; static int phK;
static double onTri(const OnT& T, double x, double z) { const double ex = x - T.cx, ez = z - T.cz, n1 = T.bcz * ex + T.cbx * ez; if (n1 * T.s < T.t) return __builtin_nan(""); const double n2 = T.caz * ex + T.acx * ez; if (n2 * T.s < T.t) return __builtin_nan("");
  const double l1 = n1 / T.d, l2 = n2 / T.d, l3 = 1 - l1 - l2, E = -1e-7; if (l1 < E || l2 < E || l3 < E) return __builtin_nan(""); const u32* v = idx + T.q * 3; return l1 * phys[v[0]] + l2 * phys[v[1]] + l3 * phys[v[2]]; }
static inline double onMx(int k) { return job.x0 + (k % phN) * 4 + 2; }
static inline double onMz(int k) { return job.z0 + (k / phN) * 4 + 2; }
static COLD void onCell(int k) { OnC& C = phC[k]; C.n = 0; const int m = phS[k + 1] - phS[k]; C.p = anew<OnT>(m + 1); C.f = anew<OnF>((m + 3) / 4 + 1); const double mx = onMx(k), mz = onMz(k); for (u32 s = phS[k]; s < phS[k + 1]; s++) { const int q = phL[s]; const float *a = pos + idx[q * 3] * 3, *b = pos + idx[q * 3 + 1] * 3, *c = pos + idx[q * 3 + 2] * 3; const double ax = a[0], az = a[2], bx = b[0], bz = b[2], cx = c[0], cz = c[2], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (d == 0) continue; const double sg = d < 0 ? -1 : 1; OnT& T = C.p[C.n++]; T = {bz - cz, cx - bx, cz - az, ax - cx, cx, cz, d, sg, -2e-7 * ab(d), q};
    const double A[3] = {T.bcz, T.caz, -T.bcz - T.caz}, B[3] = {T.cbx, T.acx, -T.cbx - T.acx}, O[3] = {0, 0, d}; float* f = (float*)&C.f[(C.n - 1) >> 2] + ((C.n - 1) & 3); for (int e = 0; e < 3; e++) { const double l = sg / (ab(A[e]) + ab(B[e])); f[e * 4] = (float)(A[e] * l); f[e * 4 + 12] = (float)(B[e] * l); f[e * 4 + 24] = (float)((A[e] * (mx - cx) + B[e] * (mz - cz) + O[e]) * l); } }
  for (int i = C.n; i & 3; i++) { float* f = (float*)&C.f[i >> 2] + (i & 3); for (int e = 0; e < 3; e++) { f[e * 4] = f[e * 4 + 12] = 0; f[e * 4 + 24] = -1; } } }
static double onMesh(double x, double z) { const double fx = (x - job.x0) / 4, fz = (z - job.z0) / 4; if (!(fx >= 0 && fz >= 0 && fx < phN && fz < phN)) return __builtin_nan(""); const int k = (int)fz * phN + (int)fx; if (phK == k) { double h = onTri(*phQ, x, z); if (h == h) return h; } if (phC[k].n < 0) onCell(k); const OnC& C = phC[k]; const v128_t X = wasm_f32x4_splat((float)(x - onMx(k))), Z = wasm_f32x4_splat((float)(z - onMz(k))), E = wasm_f32x4_const_splat(-1e-3f);
  for (int i = 0; i < C.n; i += 4) { const OnF& f = C.f[i >> 2]; auto in = [&](int e) { return wasm_f32x4_ge(wasm_f32x4_add(wasm_f32x4_add(wasm_f32x4_mul(f.a[e], X), wasm_f32x4_mul(f.b[e], Z)), f.c[e]), E); }; for (u32 m = wasm_i32x4_bitmask(wasm_v128_and(wasm_v128_and(in(0), in(1)), in(2))); m; m &= m - 1) { const OnT* t = C.p + i + __builtin_ctz(m); const double h = onTri(*t, x, z); if (h == h) { phQ = t; phK = k; return h; } } } return __builtin_nan(""); }

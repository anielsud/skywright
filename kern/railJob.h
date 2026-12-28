// JOB_RAIL: a 2 km square's railways (cityShown.h Railways): the ballast, the same coarse for far away, the steel rails, ready for the GPU: normals, index, bounds.
// Heights from the ground in this module; a point it has none for is asked for and the job done again with the answer: nothing below hangs on when the answer comes.
// Slots: 0 { the square's x, z, size }, 1 lines { points, on a bridge }, 2 their points. ext: the points answered so far (x, z, 0 each), their heights.
// Out: a block of 32 slots: 8, 16, 24: ballast, coarse, steel: positions, normals, at + 5 the index, + 6 { box, middle, radius }
// in: jobs.cpp
#include "pack.h"

// ---- heights
struct AskP { double x, z, h; };
static Vec<AskP> asks; static Vec<double> askNew; static i32* askT; static u32 askM; static bool hasG;
static u32 askH(double x, double z) { u64 a, b; __builtin_memcpy(&a, &x, 8); __builtin_memcpy(&b, &z, 8); u64 h = (a ^ (b * 0x9E3779B97F4A7C15ull) ^ 1) * 0xff51afd7ed558ccdull; return (u32)(h >> 32); }
static void askTable(u32 m) { askM = m; askT = anew<i32>(m); memset(askT, 0xff, m * 4); for (int q = 0; q < asks.n; q++) { u32 i = askH(asks[q].x, asks[q].z) & (m - 1); while (askT[i] >= 0) i = (i + 1) & (m - 1); askT[i] = q; } }
static __attribute__((noinline)) double ask(double x, double z) {
  u32 i = askH(x, z) & (askM - 1); while (askT[i] >= 0) { const AskP& a = asks[askT[i]]; if (a.x == x && a.z == z) return a.h; i = (i + 1) & (askM - 1); }
  asks.push({x, z, 0}); askNew.push(x); askNew.push(z); askNew.push(0); askT[i] = asks.n - 1; if ((u32)asks.n * 2 > askM) askTable(askM * 2); return 0; }
static void heightsIn(bool g) { hasG = g; asks = {}; askNew = {}; const double *P = ext<double>(0), *H = ext<double>(1); const int n = extN(1) / 8; for (int q = 0; q < n; q++) asks.push({P[q * 3], P[q * 3 + 1], H[q]}); u32 m = 256; while (m < (u32)n * 4) m *= 2; askTable(m); }
static double gH(double x, double z) { if (hasG) { double y = sampleGrid(GND, x, z); if (y == y) return y; y = JG.outside(x, z); if (y == y) return y; } return ask(x, z); }

// ---- a material's mesh being put together
struct Mat { Vec<float> pos, nrm; Vec<u32> idx; };
static Mat MT[3];
// three's computeVertexNormals over the triangles: each sum stored as a float, in its order
static void normals(const float* P, const u32* I, int ni, float* N, int nv) {
  memset(N, 0, nv * 12);
  for (int t = 0; t < ni; t += 3) { const int a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; const double bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c] - bx, cy = P[c + 1] - by, cz = P[c + 2] - bz, ax = P[a] - bx, ay = P[a + 1] - by, az = P[a + 2] - bz, n[3] = {cy * az - cz * ay, cz * ax - cx * az, cx * ay - cy * ax};
    float A[3], B[3], C[3]; for (int q = 0; q < 3; q++) { A[q] = (float)(N[a + q] + n[q]); B[q] = (float)(N[b + q] + n[q]); C[q] = (float)(N[c + q] + n[q]); } for (int q = 0; q < 3; q++) N[a + q] = A[q]; for (int q = 0; q < 3; q++) N[b + q] = B[q]; for (int q = 0; q < 3; q++) N[c + q] = C[q]; }
  for (int k = 0; k < nv * 3; k += 3) { const double x = N[k], y = N[k + 1], z = N[k + 2], l = sq(x * x + y * y + z * z), s = 1 / (l != 0 ? l : 1); N[k] = (float)(x * s); N[k + 1] = (float)(y * s); N[k + 2] = (float)(z * s); } }
static double* boundsOf(const float* P, int nv) { double* b = anew<double>(10); b[0] = b[1] = b[2] = INF; b[3] = b[4] = b[5] = -INF; for (int v = 0; v < nv; v++) for (int q = 0; q < 3; q++) { const double x = P[v * 3 + q]; if (x < b[q]) b[q] = x; if (x > b[q + 3]) b[q + 3] = x; } double r = 0; for (int q = 0; q < 3; q++) b[6 + q] = (b[q] + b[q + 3]) * 0.5; for (int v = 0; v < nv; v++) { const double x = b[6] - P[v * 3], y = b[7] - P[v * 3 + 1], z = b[8] - P[v * 3 + 2], d = x * x + y * y + z * z; if (d > r) r = d; } b[9] = sq(r); return b; }
static void outMat(int s, Mat& M) {
  const int nv = M.pos.n / 3, n = M.idx.n; M.nrm.add(nv * 3); normals(M.pos.p, M.idx.p, n, M.nrm.p, nv); packAdd(s, M.pos.p, nv * 3, 4); packAdd(s + 1, M.nrm.p, nv * 3, 4); packAdd(s + 6, boundsOf(M.pos.p, nv), 10, 8);
  if (nv <= 65535) { u16* d = (u16*)M.idx.p; for (int q = 0; q < n; q++) d[q] = (u16)M.idx.p[q]; } packAdd(s + 5, M.idx.p, n, n / 3 > 65535 ? 4 : 2); }

static void railJob(bool g) {
  heightsIn(g); for (int q = 0; q < 3; q++) MT[q] = Mat(); const double *C = in<double>(0), CELL = C[2], *X = in<double>(2); const i32* I = in<i32>(1); struct P2 { double x, z; }; Vec<P2> P, O; Vec<double> Y;
  for (int l = 0; l < many(1); l += 2) { const int nr = I[l]; const bool br = I[l + 1]; const double* R = X; X += nr * 2; P.n = 0; P.push({R[0], R[1]}); for (int i = 1; i < nr; i++) { const double *a = R + i * 2 - 2, *b = a + 2; const int n = (int)__builtin_ceil(hyp2(b[0] - a[0], b[1] - a[1]) / 6); for (int k = 1; k <= n; k++) P.push({a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n}); }
    const int n = P.n; if (n < 2) continue; Y.n = 0; Y.add(n); u8* have = azero<u8>(n); double ya = 0, yb = 0; bool ends = false; auto ys = [&](int i) { if (br) { if (!ends) { ends = true; ya = gH(P[0].x, P[0].z); yb = gH(P[n - 1].x, P[n - 1].z); } return ya + (yb - ya) * ((double)i / (n - 1)) + 1; } if (!have[i]) { have[i] = 1; Y[i] = gH(P[i].x, P[i].z); } return Y[i]; };
    for (int rail = -1; rail < 2; rail++) { const Vec<P2>* Q = &P; if (rail >= 0) { const double s = rail ? 0.55 : -0.55; O.n = 0; for (int i = 0; i < n; i++) { const P2 &a = P[i > 0 ? i - 1 : 0], &b = P[i < n - 1 ? i + 1 : n - 1]; const double dx = b.x - a.x, dz = b.z - a.z; double L = hyp2(dx, dz); if (L == 0) L = 1; O.push({P[i].x - dz / L * s, P[i].z + dx / L * s}); } Q = &O; }
      const Vec<P2>& p = *Q; const double width = rail < 0 ? 3.6 : 0.14, up = rail < 0 ? 0.25 : 0.45;
      for (int i0 = 0; i0 < n - 1;) { const double k0 = fl(p[i0].x / CELL), m0 = fl(p[i0].z / CELL); int i1 = i0 + 1; while (i1 < n - 1 && fl(p[i1].x / CELL) == k0 && fl(p[i1].z / CELL) == m0) i1++;
        if (k0 == C[0] && m0 == C[1]) for (int c = 0; c < (rail < 0 ? 2 : 1); c++) { Mat& M = MT[rail < 0 ? c : 2]; const int step = c ? 5 : 1, o = M.pos.n / 3; int m = 0; for (int i = i0;; i = i < i1 && i + step > i1 ? i1 : i + step) { const P2 &a = p[i - step > 0 ? i - step : 0], &b = p[i + step < n - 1 ? i + step : n - 1]; const double dx = b.x - a.x, dz = b.z - a.z; double L = hyp2(dx, dz); if (L == 0) L = 1; const double nx = -dz / L * width / 2, nz = dx / L * width / 2, y = ys(i) + up;
              float* v = M.pos.add(6); v[0] = (float)(p[i].x - nx); v[1] = (float)y; v[2] = (float)(p[i].z - nz); v[3] = (float)(p[i].x + nx); v[4] = (float)y; v[5] = (float)(p[i].z + nz); if (m++) { const u32 k = o + (m - 2) * 2; u32* x = M.idx.add(6); x[0] = k; x[1] = k + 1; x[2] = k + 2; x[3] = k + 1; x[4] = k + 3; x[5] = k + 2; } if (i == i1) break; } }
        i0 = i1; } } }
  if (askNew.n) return; packOpen(32); for (int q = 0; q < 3; q++) { Mat& M = MT[q]; if (!M.idx.n) continue; outMat(8 + q * 8, M); } }

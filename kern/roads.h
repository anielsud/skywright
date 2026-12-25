// A road tile's meshes in one call (src/roadWork.js hands in the tile's numbers and reads the finished arrays back): its roads'
// ribbons, kerbs and pavements, junction boxes, plazas, bridges and tubes, each material's merged, with normals, index and
// bounds, ready for the GPU. Heights from the ground in this module; a point it has none for is asked for (roadAsk) and
// the tile made again with the answer: nothing below hangs on when the answer comes, so the last pass is the tile.
// Also the network's junctions and which roads each tile's structures look at (netJob), and a square's railways (railJob).
// The JavaScript these follow is kept as the tests' reference: src/roadBuild.js, tools/test/ref/roads.js; tools/test/roadkern.js.
#pragma once
#include "ground.h"
#include "weld.h"
#include "earcut.h"

static const iptr* AP; static const i32* AL; // (a job's arrays: where, how long)
template <class T> static const T* arr(int k) { return (const T*)AP[k]; }
static iptr RO[256]; // (its answer: where, how long, pairs)
static void out(int s, const void* p, int n) { RO[s * 2] = (iptr)p; RO[s * 2 + 1] = n; }

// ---- heights: 0 the ground's (sampleGrid), 1 the baked grid's own (meshH), 2 whether two roads' footprints overlap there
struct AskP { double x, z, t, h; bool in; };
static Vec<AskP> asks; static Vec<double> askNew, needCh; static i32* askT; static u32 askM; static IMap absentC; static bool hasG; static i64 abK; static bool abIs;
static const Ground* RG;
static inline i64 ckey(double i, double j) { return (i64)(i + 32768) * 65536 + (i64)(j + 32768); }
static u32 askH(double x, double z, double t) { u64 a, b; __builtin_memcpy(&a, &x, 8); __builtin_memcpy(&b, &z, 8); u64 h = (a ^ (b * 0x9E3779B97F4A7C15ull) ^ (u64)(t + 1)) * 0xff51afd7ed558ccdull; return (u32)(h >> 32); }
static void askTable(u32 m) { askM = m; askT = anew<i32>(m); memset(askT, 0xff, m * 4); for (int q = 0; q < asks.n; q++) { u32 i = askH(asks[q].x, asks[q].z, asks[q].t) & (m - 1); while (askT[i] >= 0) i = (i + 1) & (m - 1); askT[i] = q; } }
static __attribute__((noinline)) double ask(double x, double z, double t) {
  u32 i = askH(x, z, t) & (askM - 1); while (askT[i] >= 0) { const AskP& a = asks[askT[i]]; if (a.x == x && a.z == z && a.t == t) return a.h; i = (i + 1) & (askM - 1); }
  asks.push({x, z, t, 0, false}); askNew.push(x); askNew.push(z); askNew.push(t); askT[i] = asks.n - 1; if ((u32)asks.n * 2 > askM) askTable(askM * 2); return 0; }
// kp: x, z, what of the points answered so far, kh their answers; ab: the layout's active chunks not in this module (their keys)
static void heightsIn(const Ground& G, bool g, int kp, int kh, int ab_) {
  RG = &G; hasG = g; asks = {}; askNew = {}; needCh = {}; const double *P = arr<double>(kp), *H = arr<double>(kh), *A = arr<double>(ab_); const int n = AL[kh]; for (int q = 0; q < n; q++) asks.push({P[q * 3], P[q * 3 + 1], P[q * 3 + 2], H[q], true}); u32 m = 256; while (m < (u32)n * 4) m *= 2; askTable(m);
  absentC = {}; if (AL[ab_]) { absentC.init(AL[ab_]); for (int q = 0; q < AL[ab_]; q++) absentC.set((i64)A[q], q); } abK = -1; }
#ifdef IN_GAME
namespace game { static double gridAt(double x, double z); static double outside(double x, double z); }
#endif
static bool atHome; // (run in the page's own module: every height is there, the layout's chunks put in as they're stood on)
static double gH(double x, double z) {
#ifdef IN_GAME
  if (atHome) return game::gridAt(x, z);
#endif
  if (hasG) { if (absentC.n) { const i64 k = ckey(fl(x / RG->lsize), fl(z / RG->lsize)); if (k != abK) { abK = k; abIs = absentC.get(k) >= 0; if (abIs) { bool have = false; for (int q = 0; q < needCh.n; q++) have |= needCh[q] == (double)k; if (!have) needCh.push((double)k); } } if (abIs) return 0; }
    const double y = sampleGrid(*RG, x, z); if (y == y) return y; }
  return ask(x, z, 0); }
static double mH(double x, double z) {
  if (hasG) { const double y = meshH(*RG, x, z); if (y == y) return y; }
#ifdef IN_GAME
  if (atHome) return game::outside(x, z);
#endif
  return ask(x, z, 1); }
static bool twoRoads(double x, double z) { if (hasG) return RG->rs && rQ(*RG->rs, x, z) && RG->rs->nIn > 1; return ask(x, z, 2) > 0; }

// ---- a material's mesh being put together
struct Mat { Vec<float> pos, uv, ri, rj, nrm; Vec<u32> idx; int order, split; };
enum { M_tarmac, M_shoulder, M_walk, M_kerb, M_deck, M_path, M_skirt, M_box, M_pave, NMAT };
static Mat MT[NMAT]; static int matSeq;
// three's computeVertexNormals over the triangles from i0 (their corners from v0): each sum stored as a float, in its order
static void normals(const float* P, const u32* I, int i0, int i1, float* N, int v0, int v1) {
  memset(N + v0 * 3, 0, (v1 - v0) * 12);
  for (int t = i0; t < i1; t += 3) { const int a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; const double bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c] - bx, cy = P[c + 1] - by, cz = P[c + 2] - bz, ax = P[a] - bx, ay = P[a + 1] - by, az = P[a + 2] - bz, n[3] = {cy * az - cz * ay, cz * ax - cx * az, cx * ay - cy * ax};
    float A[3], B[3], C[3]; for (int q = 0; q < 3; q++) { A[q] = (float)(N[a + q] + n[q]); B[q] = (float)(N[b + q] + n[q]); C[q] = (float)(N[c + q] + n[q]); } for (int q = 0; q < 3; q++) N[a + q] = A[q]; for (int q = 0; q < 3; q++) N[b + q] = B[q]; for (int q = 0; q < 3; q++) N[c + q] = C[q]; }
  for (int k = v0 * 3; k < v1 * 3; k += 3) { const double x = N[k], y = N[k + 1], z = N[k + 2], l = sq(x * x + y * y + z * z), s = 1 / (l != 0 ? l : 1); N[k] = (float)(x * s); N[k + 1] = (float)(y * s); N[k + 2] = (float)(z * s); } }
static void normalsFrom(Mat& M, int v0, int i0) { const int nv = M.pos.n / 3; M.nrm.add((nv - v0) * 3); normals(M.pos.p, M.idx.p, i0, M.idx.n, M.nrm.p, v0, nv); if (M.order < 0) M.order = matSeq++; }

// ---- the roads as handed in
struct V3 { double x, y, z; };
static inline V3 lerp(const V3& a, const V3& b, double t) { return {a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t}; }
static inline double dist3(const V3& a, const V3& b) { const double x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return sq(x * x + y * y + z * z); }
struct Jn { double s, ca, cb; };
enum { R_mesh = 1, R_struct = 2, R_minor = 4, R_real = 8, R_closed = 16, R_baked = 32, R_lean = 64, R_rail = 128, R_highway = 256, R_street = 512 };
struct Road { int k, n, fl, surf, nj, nsk; double w, style, pave, lift, seed; const V3* P; const u8* f; const Jn* J; const double* sk; double* S; };
static Vec<Road> RD; static double *tN; static int tFlags, tTier;
enum { T_city = 1, T_walk = 2, T_deck = 4, T_skirts = 8, T_mapped = 16, T_layout = 32, T_measured = 64, T_rs = 128 };
static const double V_ = 1.5, MINOR_LIFT = 0.02, SLAB_OVER = 0.08, RAMP = 2; /* (roadgrade.js VERGE, PAVE_RAMP; roadBuild.js) */
static IMap BKS; static double BSZ; // (the baked layout's chunks)
static bool chunkIn(double i, double j) { return BKS.get(ckey(i, j)) >= 0; }
static bool allBaked(double x0, double z0, double x1, double z1) { for (double i = fl(x0 / BSZ); i <= fl(x1 / BSZ); i++) for (double j = fl(z0 / BSZ); j <= fl(z1 / BSZ); j++) if (!chunkIn(i, j)) return false; return true; }
static bool isBr(const Road& r, int i) { return (r.f[i] & 1) && (r.f[(i + 1) % r.n] & 1); }
// the right vector at point i (frame)
static V3 rightAt(const V3* P, int n, int i, bool closed) { const V3 &a = P[closed ? (i - 1 + n) % n : i > 0 ? i - 1 : 0], &b = P[closed ? (i + 1) % n : i < n - 1 ? i + 1 : n - 1]; double x = b.x - a.x, z = b.z - a.z; const double l = sq(x * x + z * z), s = 1 / (l != 0 ? l : 1); x *= s; z *= s; return {-z, 0, x}; }

// a road's points for its meshes (junctionPoints), or refined (refine): rj four numbers a point
struct Line { Vec<V3> P; Vec<u8> f, fine; Vec<double> rj; bool closed; V3* R; double* D; };
static Line* newLine(bool closed) { Line* l = anew<Line>(1); *l = Line(); l->closed = closed; return l; }
static void measure(Line& L) { const int n = L.P.n; L.R = anew<V3>(n + 1); L.D = anew<double>(n + 2); double d = 0; for (int i = 0; i < n; i++) L.R[i] = rightAt(L.P.p, n, i, L.closed); for (int k = 0; k <= n; k++) { if (k > 0) d += dist3(L.P[k % n], L.P[(k % n - 1 + n) % n]); L.D[k] = d; } }
static Line* junctionPoints(const Road& r) {
  Line* L = newLine(r.fl & R_closed); const V3* P = r.P; const int n = r.n; double* S = r.S; if (!S) { S = anew<double>(n); S[0] = 0; for (int i = 1; i < n; i++) S[i] = S[i - 1] + hyp2(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); }
  Vec<double> ss; const Jn* J = r.J; int k = 0, near = 0; auto put = [&](const V3& p, double s, u8 f) { L->P.push(p); ss.push(s); L->f.push(f & 3); };
  for (int i = 0; i < n; i++) {
    if (i > 0) while (k < r.nj && J[k].s < S[i] - 0.02) { const Jn& j = J[k++]; if (j.s <= S[i - 1] + 0.02) continue; const double D = S[i] - S[i - 1], t = (j.s - S[i - 1]) / D; for (int e = -1; e < 2; e += 2) put(lerp(P[i - 1], P[i], t + e * 0.01 / D), j.s + e * 0.01, r.f[i - 1] & r.f[i]); }
    if (i > 0 && i < n - 1 && !L->closed) { while (near < r.nj && J[near].s < S[i] - 0.03) near++; bool at = false; for (int q = near; q < r.nj && J[q].s < S[i] + 0.03; q++) at |= ab(J[q].s - S[i]) < 0.02;
      if (at) { for (int e = 0; e < 2; e++) { const int a = e ? i : i - 1, b = a + 1; const double D = S[b] - S[a], s = S[i] + (e ? 0.01 : -0.01); put(lerp(P[a], P[b], D > 0.02 ? (s - S[a]) / D : 0.5), s, r.f[i]); } continue; } }
    put(P[i], S[i], r.f[i]); }
  const int m = ss.n; L->rj.need(m * 4); int a = -1; for (int q = 0; q < m; q++) { const double s = ss[q] - (q == m - 1 && !L->closed ? 1e-6 : 0); if (a >= 0 && J[a].s > s) a = -1; while (a + 1 < r.nj && J[a + 1].s <= s) a++; const Jn *p = a >= 0 ? J + a : 0, *x = a + 1 < r.nj ? J + a + 1 : 0; double* o = L->rj.add(4); o[0] = p ? hi(0, s - p->s) : 1e4; o[1] = x ? hi(0, x->s - s) : 1e4; o[2] = p ? p->ca : 0; o[3] = x ? x->cb : 0; }
  return L; }
// a road wholly in the layout's chunks: its centre line thinned (leanRoad)
static Road lean(const Road& r) {
  const int n = r.n; if ((r.fl & R_closed) || n < 3) return r; const V3* P = r.P; u8* keep = azero<u8>(n); keep[0] = keep[n - 1] = 1; for (int i = 0; i < n; i++) if ((r.f[i] & 3) || (i && (r.f[i - 1] & 3)) || (i + 1 < n && (r.f[i + 1] & 3))) keep[i] = 1;
  Vec<i32> st; for (int a = 0, i = 1; i < n; i++) if (keep[i]) { if (i - a > 1) { st.push(a); st.push(i); while (st.n) { const int b0 = st[--st.n], a0 = st[--st.n]; int wi = -1; double wd = 1; const V3 &A = P[a0], &B = P[b0]; const double dx = B.x - A.x, dz = B.z - A.z, dy = B.y - A.y; double L2 = dx * dx + dz * dz; if (L2 == 0) L2 = 1e-9;
        for (int q = a0 + 1; q < b0; q++) { const V3& p = P[q]; const double t = hi(0, lo(1, ((p.x - A.x) * dx + (p.z - A.z) * dz) / L2)), d = hi(hyp2(p.x - A.x - dx * t, p.z - A.z - dz * t), ab(p.y - A.y - dy * t) / 0.3); if (d > wd) { wd = d; wi = q; } }
        if (wi >= 0) { keep[wi] = 2; st.push(a0); st.push(wi); st.push(wi); st.push(b0); } } } a = i; }
  int m = 0; for (int i = 0; i < n; i++) m += keep[i] ? 1 : 0; if (m == n) return r; Road o = r; V3* Q = anew<V3>(m); u8* f = anew<u8>(m); o.S = anew<double>(m); double s = 0; int q = 0; for (int i = 0; i < n; i++) { if (i) s += hyp2(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); if (keep[i]) { Q[q] = P[i]; f[q] = r.f[i]; o.S[q++] = s; } }
  o.P = Q; o.f = f; o.n = m; o.fl &= ~R_lean; return o; }

// ---- a strip across the road at every point: rows of lateral offsets, triangles on the segments seg allows; only the rows a
// triangle uses are made, and their heights looked up (hf(i, x, z, off, c))
struct Cols { int n; const double* o; };
template <class C, class H, class S> static void strip(const Line& L, int mat, const double* info, bool rows01, int gap, C cols, H hf, S seg) {
  const int n = L.P.n, last = L.closed ? n : n - 1; if (last < 1) return; u8* on = anew<u8>(last); bool any = false; for (int i = 0; i < last; i++) { on[i] = seg(i); any |= on[i]; } if (!any) return;
  Mat& M = MT[mat]; const int v0 = M.pos.n / 3, i0 = M.idx.n; int o0 = 0; Cols prev = {0, 0};
  for (int k = 0; k <= last; k++) { const bool a = k > 0 && on[k - 1], b = k < last && on[k]; if (!a && !b) continue; const int i = k % n; const Cols R = cols(i); const V3 &p = L.P[i], &rt = L.R[i]; const int o = M.pos.n / 3, m = R.n; const double d = L.D[k];
    float *P = M.pos.add(m * 3), *U = M.uv.add(m * 2); for (int c = 0; c < m; c++) { const double w = R.o[c], x = p.x + rt.x * w, z = p.z + rt.z * w; P[c * 3] = (float)x; P[c * 3 + 1] = (float)hf(i, x, z, w, c); P[c * 3 + 2] = (float)z; U[c * 2] = (float)(rows01 ? c : w); U[c * 2 + 1] = (float)d; }
    if (info) { float *I = M.ri.add(m * 3), *J = M.rj.add(m * 4); const double* j = L.rj.p + i * 4; for (int c = 0; c < m; c++) { for (int q = 0; q < 3; q++) I[c * 3 + q] = (float)info[q]; for (int q = 0; q < 4; q++) J[c * 4 + q] = (float)j[q]; } }
    if (a) { if (prev.n == m) { for (int c = 0; c < m - 1; c++) if (c != gap) { u32* I = M.idx.add(6); I[0] = o0 + c; I[1] = o0 + c + 1; I[2] = o + c; I[3] = o0 + c + 1; I[4] = o + c + 1; I[5] = o + c; } }
      else for (int e = 0, g = 0; e < prev.n - 1 || g < m - 1;) { u32* I = M.idx.add(3); I[0] = o0 + e; if (g >= m - 1 || (e < prev.n - 1 && prev.o[e + 1] <= R.o[g + 1])) { I[1] = o0 + e + 1; I[2] = o + g; e++; } else { I[1] = o + g + 1; I[2] = o + g; g++; } } }
    o0 = o; prev = R; }
  normalsFrom(M, v0, i0); }

// (segment i, r metres either side, on the ground and wholly in baked chunks: the layout's, not meshed)
static bool gone(const Line& L, int i, double r) { const int j = (i + 1) % L.P.n; if ((L.f[i] | L.f[j]) & 3) return false; const V3 &a = L.P[i], &b = L.P[j]; return allBaked(lo(a.x, b.x) - r, lo(a.z, b.z) - r, hi(a.x, b.x) + r, hi(a.z, b.z) + r); }

// a junction's box as boxMark asks about it
struct MBox { const double *bb, *poly; const i32* ks; int n, nk; };
static Vec<MBox> MB;
static bool nearPoly(const V3& a, const V3& b, double r, const double* P, int n) {
  const double dx = b.x - a.x, dz = b.z - a.z; double L2 = dx * dx + dz * dz; if (L2 == 0) L2 = 1;
  for (int i = 0, j = n - 1; i < n; j = i++) { const double px = P[j * 2], pz = P[j * 2 + 1], qx = P[i * 2], qz = P[i * 2 + 1]; { const double t = clampd(((px - a.x) * dx + (pz - a.z) * dz) / L2, 0, 1); if (hyp2(a.x + dx * t - px, a.z + dz * t - pz) < r) return true; }
    const double ex = qx - px, ez = qz - pz; double E2 = ex * ex + ez * ez; if (E2 == 0) E2 = 1; for (int e = 0; e < 2; e++) { const V3& p = e ? b : a; const double t = clampd(((p.x - px) * ex + (p.z - pz) * ez) / E2, 0, 1); if (hyp2(px + ex * t - p.x, pz + ez * t - p.z) < r) return true; }
    const double den = dx * ez - dz * ex; if (ab(den) > 1e-12) { const double s = ((px - a.x) * ez - (pz - a.z) * ex) / den, u = ((px - a.x) * dz - (pz - a.z) * dx) / den; if (s >= 0 && s <= 1 && u >= 0 && u <= 1) return true; } }
  bool c = false; for (int i = 0, j = n - 1; i < n; j = i++) { const double xi = P[i * 2], zi = P[i * 2 + 1], xj = P[j * 2], zj = P[j * 2 + 1]; if ((zi > a.z) != (zj > a.z) && a.x < (xj - xi) * (a.z - zi) / (zj - zi) + xi) c = !c; } return c; }

static inline double surfH(const Line& L, int i, double x, double z) { return (L.f[i] & 3) ? L.P[i].y : gH(x, z); }
// where another road's footprint reaches into this one's and the ground is over what a ribbon two vertices wide would draw
static bool overlaps(const Line& L, double hw, u8* mark) {
  const int n = L.P.n, last = L.closed ? n : n - 1; u8* ov = azero<u8>(n); bool any = false;
  for (int i = 0; i < n; i++) if (!(L.f[i] & 3)) for (int s = -1; s < 2; s += 2) { const double o = (hw + V_ - 0.3) * s; if (twoRoads(L.P[i].x + L.R[i].x * o, L.P[i].z + L.R[i].z * o)) ov[i] = 1; }
  for (int i = 0; i < last; i++) { const int j = (i + 1) % n; if (!(ov[i] || ov[j]) || ((L.f[i] | L.f[j]) & 3)) continue; const V3 &A = L.P[i], &B = L.P[j], &a = L.R[i], &b = L.R[j];
    auto g = [&](double t, double o) { const double xa = A.x + a.x * o, za = A.z + a.z * o; return gH(xa + (B.x + b.x * o - xa) * t, za + (B.z + b.z * o - za) * t); };
    const double v0 = g(0, -hw), v1 = g(0, hw), v2 = g(1, -hw), v3 = g(1, hw);
    for (int q = 0; q < 20 && !mark[i]; q++) { const double t = (q / 5) * 0.25, f = (q % 5) * 0.25, r = t + f <= 1 ? v0 + (v2 - v0) * t + (v1 - v0) * f : v3 + (v1 - v3) * (1 - t) + (v2 - v3) * (1 - f); if (g(t, -hw + 2 * hw * f) - r > 0.1) { mark[i] = 1; any = true; } } }
  return any; }
static bool boxMark(const Line& L, int k, double hw, u8* mark) {
  const int n = L.P.n, last = L.closed ? n : n - 1; const double r = hw + V_; bool any = false; if (!MB.n) return false;
  for (int i = 0; i < last; i++) { const int j = (i + 1) % n; if (((L.f[i] & 1) && (L.f[j] & 1)) || (L.f[i] & 2)) continue; const V3 &a = L.P[i], &b = L.P[j]; const double x0 = lo(a.x, b.x) - r, x1 = hi(a.x, b.x) + r, z0 = lo(a.z, b.z) - r, z1 = hi(a.z, b.z) + r;
    for (int q = 0; q < MB.n; q++) { const MBox& B = MB[q]; if (!(B.bb[0] < x1 && B.bb[2] > x0 && B.bb[1] < z1 && B.bb[3] > z0)) continue; bool own = false; for (int e = 0; e < B.nk; e++) own |= B.ks[e] == k; if (!own && nearPoly(a, b, r, B.poly, B.n)) { mark[i] = 1; any = true; break; } } }
  return any; }
// rows every 4 m along the marked segments
static Line* refine(const Line& L, const u8* mark) {
  Line* o = newLine(L.closed); const int n = L.P.n, last = L.closed ? n : n - 1; auto rj = [&](double a, double b, double c, double d) { double* q = o->rj.add(4); q[0] = a; q[1] = b; q[2] = c; q[3] = d; };
  for (int i = 0; i < n; i++) { const double* a = L.rj.p + i * 4; o->P.push(L.P[i]); o->f.push(L.f[i]); rj(a[0], a[1], a[2], a[3]); o->fine.push(mark[i] || ((i > 0 || L.closed) && mark[(i - 1 + n) % n])); if (i >= last || !mark[i]) continue;
    const int j = (i + 1) % n, m = (int)__builtin_ceil(hyp2(L.P[j].x - L.P[i].x, L.P[j].z - L.P[i].z) / 4); const double* b = L.rj.p + j * 4; for (int s = 1; s < m; s++) { const double t = (double)s / m; o->P.push(lerp(L.P[i], L.P[j], t)); o->f.push(0); o->fine.push(1); rj(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2], a[3]); } }
  return o; }

static void roadMesh(const Road& r0) {
  const Road r = r0.fl & R_lean ? lean(r0) : r0; const double hw = r.w / 2; Line* L = junctionPoints(r); measure(*L); const bool filter = (tFlags & T_mapped) && !(r.fl & R_lean); const double two[2] = {-hw, hw}; const auto pair = [&](int) { return Cols{2, two}; };
  if (r.fl & R_minor) { const bool path = r.surf == 1 || r.surf == 2; const double info[3] = {hw, path ? (double)r.surf : 32, r.seed}; strip(*L, path ? M_path : M_tarmac, info, false, -1, pair, [&](int i, double x, double z, double, int) { return surfH(*L, i, x, z) + MINOR_LIFT; }, [&](int i) { return !filter || !gone(*L, i, hw + V_); }); return; }
  const double reach = hw + V_ + r.pave, info[3] = {hw, r.style, r.seed}; u8* mark = azero<u8>(L->P.n + 1); bool any = false; if (!(tFlags & T_city) && (tFlags & T_rs)) any = overlaps(*L, hw, mark); any |= boxMark(*L, r.k, hw, mark); if (any) { L = refine(*L, mark); measure(*L); }
  const Line& Q = *L; const int n = Q.P.n, nc = (int)__builtin_ceil(2 * hw / 4); double* fine = anew<double>(nc + 1); for (int c = 0; c <= nc; c++) fine[c] = -hw + 2 * hw * c / nc; const auto cols = [&](int i) { return any && Q.fine[i] ? Cols{nc + 1, fine} : Cols{2, two}; };
  /* (which segments are drawn, once: 1 on a deck or in a tube, 2, 4 inside a junction's box for its +x, -x side, 8 the layout's) */
  const int last = Q.closed ? n : n - 1; u8* S = azero<u8>(n + 1); auto inBox = [&](int q, int s, int side) { const double c = Q.rj[q * 4 + 2 + s]; if (!(c > 0.5)) return false; const i32 v = (i32)c; return (v & 16) && (v & side) && Q.rj[q * 4 + s] <= fl(c / 32) / 16 + 0.61; };
  for (int i = 0; i < last; i++) { const int j = (i + 1) % n; u8 f = ((Q.f[i] & Q.f[j]) & 3) ? 1 : 0; for (int e = 0; e < 2; e++) { const int side = e ? 8 : 4; if ((inBox(i, 1, side) && inBox(j, 1, side)) || (inBox(i, 0, side) && inBox(j, 0, side)) || (inBox(i, 1, side) && inBox(j, 0, side))) f |= 2 << e; }
    /* (either side's: a carriageway's own, roadBuild.js open's side 12) */ if ((inBox(i, 1, 12) && inBox(j, 1, 12)) || (inBox(i, 0, 12) && inBox(j, 0, 12)) || (inBox(i, 1, 12) && inBox(j, 0, 12))) f |= 16; if (filter && gone(Q, i, reach)) f |= 8; S[i] = f; }
  const auto on = [&](int i, double x, double z, double, int) { return surfH(Q, i, x, z); };
  if (!(tFlags & T_city) || (r.fl & R_highway)) { const double o[4] = {-hw - V_, -hw, hw, hw + V_}; strip(Q, M_shoulder, info, false, 1, [&](int) { return Cols{4, o}; }, on, [&](int i) { return !(S[i] & 25); }); }
  if ((tFlags & T_walk) && !(r.fl & (R_highway | R_baked))) {
    /* (a pavement: the kerb at the road's height there, the slabs level from its top to where the ground under them stops
       rising, their outer edge on the ground, never far over it: roadBuild.js) */
    const double W = r.pave, lift = r.lift; const bool wide = W > V_ + RAMP + 0.3; const double A[3] = {hw, wide ? hw + V_ + RAMP : hw + 0.35, hw + W}, B[3] = {-A[2], -A[1], -A[0]}; double* kc = anew<double>(n * 2);
    for (int e = 0; e < 2; e++) { const double* o = e ? B : A; const int skip = e ? 4 : 2; const auto seg = [&](int i) { return !(S[i] & (9 | skip)); };
      strip(Q, M_walk, info, false, -1, [&](int) { return Cols{3, o}; }, [&](int i, double x, double z, double w, int c) { const int s = i * 2 + e; if (!c) { const V3& p = Q.P[i]; const double f = hw / ab(w); kc[s] = surfH(Q, i, p.x + (x - p.x) * f, p.z + (z - p.z) * f); } const double t = kc[s] + lift + 0.15; const int q = e ? 2 - c : c; if ((q == 2 || (wide && q == 1)) && !(Q.f[i] & 3)) { const double g = gH(x, z) + 0.01; return lo(hi(t, g), g + SLAB_OVER); } return t; }, seg); }
    for (int e = 0; e < 2; e++) { const double o[2] = {e ? -hw : hw, e ? -hw : hw}; const int skip = e ? 4 : 2; strip(Q, M_kerb, info, false, -1, [&](int) { return Cols{2, o}; }, [&](int i, double, double, double, int c) { return kc[i * 2 + e] + lift + (c == e ? 0 : 0.15); }, [&](int i) { return !(S[i] & (9 | skip)); }); } }
  const auto top = [&](int i, double x, double z, double, int) { return surfH(Q, i, x, z) + r.lift; };
  if (!(tFlags & T_deck)) strip(Q, M_tarmac, info, false, -1, cols, top, [&](int i) { return !(S[i] & 24); });
  else { strip(Q, M_tarmac, info, false, -1, cols, top, [&](int i) { return !(S[i] & 25); }); strip(Q, M_deck, info, false, -1, cols, top, [&](int i) { return (S[i] & 25) == 1; }); }
  if (!(tFlags & T_skirts) || ((r.fl & R_street) && (r.fl & R_real))) return;
  /* the embankments, where the baked grid is half a metre or more off (a main road's, off a city) */
  static const double RW[] = {0, 1.5, 4, 8, 13, 20, 30, 42, 60}; const double SW = tN[2], h2 = hw + V_; double o[2][10]; int m = 0; for (int q = 0; q < 9; q++) if (RW[q] < SW) o[1][m++] = h2 + RW[q]; o[1][m++] = h2 + SW; for (int q = 0; q < m; q++) o[0][q] = -o[1][m - 1 - q];
  Line* K = newLine(r.fl & R_closed); K->P.p = (V3*)r.P; K->P.n = K->P.c = r.n; measure(*K); u8* need = azero<u8>(r.n); for (int i = 0; i < r.n; i++) { if (r.f[i] & 3) continue; for (int s = -1; s < 2; s += 2) for (int q = 0; q < m; q++) { const double w = o[1][q] * s, x = r.P[i].x + K->R[i].x * w, z = r.P[i].z + K->R[i].z * w; if (ab(gH(x, z) - mH(x, z)) > 0.4) { need[i] = 1; break; } } }
  for (int e = 0; e < 2; e++) strip(*K, M_skirt, 0, true, -1, [&](int) { return Cols{m, o[e]}; }, [&](int, double x, double z, double, int) { return gH(x, z); }, [&](int i) { const int N = r.n; return !isBr(r, i) && (need[i] || need[(i + 1) % N] || need[(i - 1 + N) % N] || need[(i + 2) % N]); }); }

// ---- junction boxes and their corner pavements (junctionMesh), plazas (plazaMeshGen)
static void corner(Mat& M, double x, double y, double z, double u, double v, double a, double b, double c) { float* p = M.pos.add(3); p[0] = (float)x; p[1] = (float)y; p[2] = (float)z; p = M.uv.add(2); p[0] = (float)u; p[1] = (float)v; p = M.ri.add(3); p[0] = (float)a; p[1] = (float)b; p[2] = (float)c; p = M.rj.add(4); p[0] = p[1] = 1e4f; p[2] = p[3] = 0; }
struct PaveSeg { const double *a, *b; double L, ya, yb; Vec<double> ts;
  static double over(double x, double z, double t) { const double g = gH(x, z) + 0.01; return lo(hi(t, g), g + SLAB_OVER); }
  double E(double t) const { return over(a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, ya + (yb - ya) * t); }
  void split(double t0, double t1, double e0, double e1, int depth) { if ((t1 - t0) * L < 3 || depth > 4) return; double worst = 0.06, tw = -1, ew = 0; for (int q = 1; q < 4; q++) { const double u = q * 0.25, t = t0 + (t1 - t0) * u, e = E(t), d = ab(e - (e0 + (e1 - e0) * u)); if (d > worst) { worst = d; tw = t; ew = e; } } if (tw < 0) return; split(t0, tw, e0, ew, depth + 1); ts.push(tw); split(tw, t1, ew, e1, depth + 1); } };
static void junctions() {
  const i32 *I = arr<i32>(10), *T = arr<i32>(12), *end = I + AL[10]; const double* D = arr<double>(11);
  while (I < end) { const int nv = I[0], nt = I[1], np = I[2]; I += 3; const double x = D[0], z = D[1], seed = D[2], *vx = D + 3, *hy = vx + nv * 2, *up = hy + nv; D = up + nv; Mat& M = MT[M_box]; const int o = M.pos.n / 3; for (int q = 0; q < nv; q++) corner(M, vx[q * 2], hy[q] + up[q], vx[q * 2 + 1], vx[q * 2] - x, vx[q * 2 + 1] - z, 1e4, 0, seed); for (int q = 0; q < nt; q++) M.idx.push(o + T[q]); T += nt;
    for (int e = 0; e < np; e++) { const double* R0 = D; const int n0 = I[e]; D += n0; if (!(tFlags & T_walk)) continue; Vec<double> R; const int rows = n0 / 8;
      for (int q = 0; q < rows; q++) { const double* a = R0 + q * 8; double* d = R.add(8); memcpy(d, a, 64); if (q + 1 >= rows) break; PaveSeg s; s.a = a; s.b = a + 8; s.L = hyp2(s.b[2] - a[2], s.b[3] - a[3]); if (s.L < 3) continue; s.ya = a[4] + a[7] + 0.15; s.yb = s.b[4] + s.b[7] + 0.15; s.split(0, 1, s.E(0), s.E(1), 0); for (int t = 0; t < s.ts.n; t++) { double* w = R.add(8); for (int f = 0; f < 8; f++) w[f] = a[f] + (s.b[f] - a[f]) * s.ts[t]; } }
      Mat& P = MT[M_pave]; const int o2 = P.pos.n / 3, nr = R.n / 8; const double MM = V_ + RAMP; bool mid = false; for (int q = 0; q < nr; q++) mid |= hyp2(R[q * 8 + 2] - R[q * 8], R[q * 8 + 3] - R[q * 8 + 1]) > MM + 0.3; const int m = mid ? 4 : 3;
      for (int q = 0; q < nr; q++) { const double *r = R.p + q * 8, dx = r[2] - r[0], dz = r[3] - r[1]; double W = hyp2(dx, dz); if (W == 0) W = 1; const double y = r[4] + r[7], yo = PaveSeg::over(r[2], r[3], y + 0.15), ds[4] = {0, 0, mid ? lo(MM, W * 0.8) : W, W};
        for (int c = 0; c < m; c++) { const double d = ds[c], px = r[0] + dx * d / W, pz = r[1] + dz * d / W, h = c ? 0.15 : 0; corner(P, px, d == W ? yo : d > 0 ? PaveSeg::over(px, pz, y + h) : y + h, pz, r[6] + d, r[5], r[6], 0, seed); }
        if (q) { const u32 a = o2 + (q - 1) * m, b = o2 + q * m; for (int c = 0; c < m - 1; c++) { u32* X = P.idx.add(6); X[0] = a + c; X[1] = b + c; X[2] = a + c + 1; X[3] = a + c + 1; X[4] = b + c; X[5] = b + c + 1; } } } }
    I += np; }
  for (int q = M_box; q <= M_pave; q++) if (MT[q].idx.n) normalsFrom(MT[q], 0, 0); }
static void clip(const Vec<double>& P, Vec<double>& o, double ax, double az, double nx, double nz) { o.n = 0; const int n = P.n / 2; for (int i = 0; i < n; i++) { const double *p = P.p + i * 2, *q = P.p + ((i + 1) % n) * 2, dp = (p[0] - ax) * nx + (p[1] - az) * nz, dq = (q[0] - ax) * nx + (q[1] - az) * nz; if (dp >= 0) { o.push(p[0]); o.push(p[1]); } if ((dp >= 0) != (dq >= 0)) { const double t = dp / (dp - dq); o.push(p[0] + (q[0] - p[0]) * t); o.push(p[1] + (q[1] - p[1]) * t); } } }
static void plazas() {
  const i32* I = arr<i32>(13); const double *D = arr<double>(14), C = 4; static Ear E; E = Ear();
  for (int e = 0; e < AL[13]; e += 3) { const int n = I[e], mat = I[e + 2] ? M_path : M_tarmac; const double st = I[e + 1], *bb = D, seed = D[4], *r = D + 5; D = r + n * 2; Mat& M = MT[mat]; const int v0 = M.pos.n / 3, i0 = M.idx.n; Vec<double> ring, a, b; ring.need(n * 2); for (int q = 0; q < n * 2; q++) ring.push(r[q]);
    /* (each column of cells' piece of the outline once, then its cells' of that; the cells row by row, as the page's were) */
    const double x0 = fl(bb[0] / C) * C, z0 = fl(bb[1] / C) * C; int nx = 0; while (x0 + nx * C < bb[2]) nx++; Vec<double>* col = anew<Vec<double>>(nx + 1); for (int i = 0; i < nx; i++) { col[i] = Vec<double>(); clip(ring, a, x0 + i * C, 0, 1, 0); clip(a, col[i], x0 + i * C + C, 0, -1, 0); }
    for (double cz = z0; cz < bb[3]; cz += C) for (int i = 0; i < nx; i++) { clip(col[i], a, 0, cz, 0, 1); clip(a, b, 0, cz + C, 0, -1); const int m = b.n / 2; if (m < 3) continue; E.run(b.p, m); const int o = M.pos.n / 3; for (int q = 0; q < m; q++) { const double x = b[q * 2], z = b[q * 2 + 1]; corner(M, x, gH(x, z) + MINOR_LIFT, z, x, z, 1e4, st, seed); }
      for (int t = 0; t < E.T.n; t += 3) { const int p = E.T[t], q = E.T[t + 1], s = E.T[t + 2]; const bool up = (b[q * 2] - b[p * 2]) * (b[s * 2 + 1] - b[p * 2 + 1]) - (b[q * 2 + 1] - b[p * 2 + 1]) * (b[s * 2] - b[p * 2]) < 0; u32* X = M.idx.add(3); X[0] = o + p; X[1] = o + (up ? q : s); X[2] = o + (up ? s : q); } }
    if (M.idx.n > i0) normalsFrom(M, v0, i0); else { M.pos.n = v0 * 3; M.uv.n = v0 * 2; M.ri.n = v0 * 3; M.rj.n = v0 * 4; } } }

// ---- bridges and tubes: soups of flat triangles
struct Soup { Vec<float> p;
  void v(const V3& a) { float* q = p.add(3); q[0] = (float)a.x; q[1] = (float)a.y; q[2] = (float)a.z; }
  void quad(const V3& a, const V3& b, const V3& c, const V3& d) { v(a); v(b); v(c); v(a); v(c); v(d); }
  // THREE.BoxGeometry(w, h, d), turned about y (its cosine and sine), moved: the numbers rounded to floats at the same steps
  void box(double w, double h, double d, double c, double s, double tx, double ty, double tz) {
    static const i8 F[6][5] = {{2, 1, 0, -1, -1}, {2, 1, 0, 1, -1}, {0, 2, 1, 1, 1}, {0, 2, 1, 1, -1}, {0, 1, 2, 1, -1}, {0, 1, 2, -1, -1}}; const double S[3] = {w, h, d};
    for (int f = 0; f < 6; f++) { const int u = F[f][0], v_ = F[f][1], t = F[f][2]; V3 q[4]; for (int k = 0; k < 4; k++) { double e[3]; e[u] = ((k & 1) ? S[u] - S[u] / 2 : -S[u] / 2) * F[f][3]; e[v_] = ((k & 2) ? S[v_] - S[v_] / 2 : -S[v_] / 2) * F[f][4]; e[t] = (f & 1 ? -S[t] : S[t]) / 2; const double x = (float)e[0], y = (float)e[1], z = (float)e[2]; q[k] = {(double)(float)(c * x + s * z) + tx, y + ty, (double)(float)(-s * x + c * z) + tz}; }
      v(q[0]); v(q[2]); v(q[1]); v(q[2]); v(q[3]); v(q[1]); } }
  // a pier's column: eight sides, no ends (CylinderGeometry(0.75, 0.95, h, 8, 1, true))
  void column(double h, double tx, double ty, double tz) { static const double S[9] = {0, 0.7071067811865475, 1, 0.7071067811865476, 1.2246467991473532e-16, -0.7071067811865475, -1, -0.7071067811865477, -2.4492935982947064e-16}, C[9] = {1, 0.7071067811865476, 6.123233995736766e-17, -0.7071067811865475, -1, -0.7071067811865477, -1.8369701987210297e-16, 0.7071067811865474, 1};
    auto at = [&](int k, int y) { const double r = y ? 0.95 : 0.75; return V3{(double)(float)(r * S[k]) + tx, (double)(float)(y ? -h + h / 2 : h / 2) + ty, (double)(float)(r * C[k]) + tz}; }; for (int k = 0; k < 8; k++) { const V3 a = at(k, 0), b = at(k, 1), c = at(k + 1, 1), d = at(k + 1, 0); v(a); v(b); v(d); v(b); v(c); v(d); } } };
static inline V3 at(const V3& p, const V3& r, double o, double dy) { return {p.x + r.x * o, p.y + dy, p.z + r.z * o}; }
static inline i64 pkey(double a, double b) { return ((i64)a << 32) ^ ((i64)b & 0xffffffffll); }
static inline i64 near2(const V3& p) { return pkey(jround(p.x * 2), jround(p.z * 2)); } // (a point to half a metre)
// lists by key: put them all, then sort once (stable: the order they were put in)
struct Lists { struct E { i64 k; int r, i; }; Vec<E> L; IMap at; void add(i64 k, int r, int i) { L.push({k, r, i}); } void done() { msort(L.p, L.n, [](const E& a, const E& b) { return a.k < b.k; }); at = {}; at.init(L.n / 2 + 8); for (int q = 0; q < L.n; q++) if (!q || L[q].k != L[q - 1].k) at.set(L[q].k, q); } int first(i64 k) const { return at.get(k); } bool more(int q, i64 k) const { return q >= 0 && q < L.n && L[q].k == k; } };
static Lists brL, joinL, segL, footL, tubeL;
static void around(Lists& T, const V3& a, const V3& b, double pad, double C, int r, int i) { for (double x = fl((lo(a.x, b.x) - pad) / C); x <= fl((hi(a.x, b.x) + pad) / C); x++) for (double z = fl((lo(a.z, b.z) - pad) / C); z <= fl((hi(a.z, b.z) + pad) / C); z++) T.add(pkey(x, z), r, i); }
static void structLists() {
  brL = joinL = segL = footL = tubeL = Lists(); bool any = false; for (int q = 0; q < RD.n; q++) any |= (RD[q].fl & R_struct) != 0; 
  if (any) for (int q = 0; q < RD.n; q++) { const Road& r = RD[q]; const int n = r.n; for (int i = 0; i < n; i++) if ((r.f[i] & 1) && ((i > 0 && (r.f[i - 1] & 1)) || (i + 1 < n && (r.f[i + 1] & 1)))) brL.add(near2(r.P[i]), q, i);
    for (int i = 0; i + 1 < n; i++) { const bool deck = (r.f[i] & 1) && (r.f[i + 1] & 1); if (!deck) around(footL, r.P[i], r.P[i + 1], 0, 20, q, i); else if (!(r.fl & R_rail)) around(segL, r.P[i], r.P[i + 1], r.w / 2 + 2, 20, q, i); }
    if (n >= 2) { if ((r.f[0] & 2) && (r.f[1] & 2)) tubeL.add(near2(r.P[0]), q, 0); if ((r.f[n - 1] & 2) && (r.f[n - 2] & 2)) tubeL.add(near2(r.P[n - 1]), q, n - 1); }
    if ((tFlags & T_measured) && !(r.fl & (R_rail | R_closed)) && n >= 2) { joinL.add(near2(r.P[0]), q, 0); joinL.add(near2(r.P[n - 1]), q, 1); } }
  brL.done(); joinL.done(); segL.done(); footL.done(); tubeL.done(); }
static bool brOn(int me, const V3& p) { const i64 k = near2(p); for (int q = brL.first(k); brL.more(q, k); q++) if (brL.L[q].r != me) return true; return false; }
static double mouthAt(int me, const V3& p, const V3& r, int s) { const i64 k = near2(p); double best = 0; for (int q = joinL.first(k); joinL.more(q, k); q++) { const Lists::E& e = joinL.L[q]; if (e.r == me) continue; const Road& o = RD[e.r]; const V3 &a = o.P[e.i ? o.n - 1 : 0], &b = o.P[e.i ? o.n - 2 : 1]; const double dx = b.x - a.x, dz = b.z - a.z; double l = hyp2(dx, dz); if (l == 0) l = 1; if (((dx * r.x + dz * r.z) / l) * s > 0.4) best = hi(best, o.w / 2 + 2); } return best; }
static V3 deckRight(int me, int i) { // (the line across the deck at its end: where it goes on into one other way's, the bisector of the two)
  const Road& r = RD[me]; const V3* P = r.P; const int n = r.n; const bool closed = r.fl & R_closed;
  if (!closed && (i == 0 || i == n - 1) && n >= 2) { const i64 k = near2(P[i]); int c = 0, o = -1; for (int q = brL.first(k); brL.more(q, k); q++) if (brL.L[q].r != me) { c++; o = brL.L[q].r; }
    if (c == 1) { const V3* Q = RD[o].P; const int m = RD[o].n, e = hyp2(Q[0].x - P[i].x, Q[0].z - P[i].z) < hyp2(Q[m - 1].x - P[i].x, Q[m - 1].z - P[i].z) ? 0 : m - 1; const V3 &q = Q[e ? m - 2 : 1], &h = P[i == 0 ? 1 : n - 2]; const double ox = P[i].x - q.x, oz = P[i].z - q.z, sx = i == 0 ? h.x - P[i].x : P[i].x - h.x, sz = i == 0 ? h.z - P[i].z : P[i].z - h.z; double ol = hyp2(ox, oz), sl = hyp2(sx, sz); if (ol == 0) ol = 1; if (sl == 0) sl = 1;
      const double tx = (i == 0 ? ox / ol : -ox / ol) + sx / sl, tz = (i == 0 ? oz / ol : -oz / ol) + sz / sl, tl = hyp2(tx, tz); if (!(tl < 1e-6)) return {-tz / tl, 0, tx / tl}; } }
  return rightAt(P, n, i, closed); }
static double twinSide(int me, double x, double z, double ux, double uz, double cx, double cz) { const i64 k = pkey(fl(x / 20), fl(z / 20)); for (int q = segL.first(k); segL.more(q, k); q++) { const Lists::E& e = segL.L[q]; if (e.r == me) continue; const Road& r = RD[e.r]; const V3 &a = r.P[e.i], &b = r.P[e.i + 1]; const double dx = b.x - a.x, dz = b.z - a.z; double L = hyp2(dx, dz); if (L == 0) L = 1e-9; if (ab((dx * ux + dz * uz) / L) < 0.87) continue;
    const double t = ((x - a.x) * dx + (z - a.z) * dz) / (L * L); if (t < -0.02 || t > 1.02) continue; if (ab((x - a.x) * dz - (z - a.z) * dx) / L <= r.w / 2 + 1) return ab((cx - a.x) * dz - (cz - a.z) * dx) / L; } return 0; }
// (a deck's end inside another road's carriageway at about its height; a point on or over another way under the deck)
static bool onLevel(int me, const V3& p) { const i64 k = pkey(fl(p.x / 20), fl(p.z / 20)); for (int q = footL.first(k); footL.more(q, k); q++) { const Lists::E& e = footL.L[q]; const Road& r = RD[e.r]; if (e.r == me || (r.fl & R_rail)) continue; const V3 &s = r.P[0], &f = r.P[r.n - 1]; if (hyp2(s.x - p.x, s.z - p.z) < 3 || hyp2(f.x - p.x, f.z - p.z) < 3) continue; const V3 &a = r.P[e.i], &b = r.P[e.i + 1]; const double dx = b.x - a.x, dz = b.z - a.z; double L2 = dx * dx + dz * dz; if (L2 == 0) L2 = 1e-9; const double t = hi(0, lo(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2));
    if (ab(a.y + (b.y - a.y) * t - p.y) < 2 && hyp2(p.x - a.x - dx * t, p.z - a.z - dz * t) < r.w / 2 - 0.5) return true; } return false; }
static bool onOther(int me, double x, double z, double y, double pad) { const i64 k = pkey(fl(x / 20), fl(z / 20)); for (int q = footL.first(k); footL.more(q, k); q++) { const Lists::E& e = footL.L[q]; if (e.r == me) continue; const Road& r = RD[e.r]; const V3 &a = r.P[e.i], &b = r.P[e.i + 1]; const double dx = b.x - a.x, dz = b.z - a.z; double L2 = dx * dx + dz * dz; if (L2 == 0) L2 = 1e-9; const double t = hi(0, lo(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)); const bool tube = r.f[e.i] & r.f[e.i + 1] & 2;
    if (a.y + (b.y - a.y) * t < y - 2 && hyp2(x - a.x - dx * t, z - a.z - dz * t) < r.w / 2 + (tube ? 1.2 : 0) + pad) return true; } return false; }

// a deck with its parapets, girders and rails, piers and abutments (roads.js bridgeMeshGen); its boxes first, then the deck
static void bridge(int me, Soup& O) {
  const Road& r = RD[me]; const V3* P = r.P; const int n = r.n; const bool closed = r.fl & R_closed; bool any = false; for (int i = 0; i < n; i++) any |= r.f[i] & 1; if (!any) return; const double hw = r.w / 2 + 1, DOWN = 0.08, POST = tN[4]; double run = 0; Soup D; D.p = {}; struct Cut { i64 k; int a, e; }; Vec<Cut> cuts; const double chunk = tN[6];
  for (int i = 0; i < (closed ? n : n - 1); i++) { if (!isBr(r, i)) { run = 0; continue; } const int j = (i + 1) % n; const V3 &A = P[i], &B = P[j], ra = deckRight(me, i), rb = deckRight(me, j); cuts.push({chunk > 0 ? pkey(fl(A.x / chunk), fl(A.z / chunk)) : 0, D.p.n, 0});
    const double mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2; double sl = hyp2(B.x - A.x, B.z - A.z); if (sl == 0) sl = 1; const double ux = (B.x - A.x) / sl, uz = (B.z - A.z) / sl; double tw[2]; for (int e = 0; e < 2; e++) { const double s = e ? 1 : -1; tw[e] = twinSide(me, mx - uz * (hw + 0.5) * s, mz + ux * (hw + 0.5) * s, ux, uz, mx, mz); } const double hL = tw[0] != 0 ? lo(hw, tw[0] / 2) : hw, hR = tw[1] != 0 ? lo(hw, tw[1] / 2) : hw;
    D.quad(at(A, ra, -hL, -DOWN), at(A, ra, hR, -DOWN), at(B, rb, hR, -DOWN), at(B, rb, -hL, -DOWN)); bool mouth[2];
    for (int e = 0; e < 2; e++) { const int s = e ? 1 : -1; const double o = hw * s, q = o - 0.3 * s; mouth[e] = false; if (tw[e] != 0) continue; mouth[e] = mouthAt(me, A, ra, s) > 0 || mouthAt(me, B, rb, s) > 0; if (mouth[e]) { D.quad(at(A, ra, o, -1.4), at(B, rb, o, -1.4), at(B, rb, o, -0.01), at(A, ra, o, -0.01)); continue; }
      D.quad(at(A, ra, o, -1.4), at(B, rb, o, -1.4), at(B, rb, o, 1.0), at(A, ra, o, 1.0)); D.quad(at(A, ra, q, 1.0), at(B, rb, q, 1.0), at(B, rb, q, -0.01), at(A, ra, q, -0.01)); D.quad(at(A, ra, o, 1.0), at(B, rb, o, 1.0), at(B, rb, q, 1.0), at(A, ra, q, 1.0)); }
    D.quad(at(A, ra, hR, -1.4), at(A, ra, -hL, -1.4), at(B, rb, -hL, -1.4), at(B, rb, hR, -1.4));
    if (tTier >= 1) for (int e = 0; e < 2; e++) { const double c = e ? 0.62 : -0.62, sg = e ? 1 : -1, d = 1.1, gw = 0.7, o1 = (e ? hR : -hL) * ab(c), oo = o1 + sg * gw / 2, oi = o1 - sg * gw / 2; D.quad(at(A, ra, oo, -1.4), at(B, rb, oo, -1.4), at(B, rb, oo, -1.4 - d), at(A, ra, oo, -1.4 - d)); D.quad(at(A, ra, oi, -1.4 - d), at(B, rb, oi, -1.4 - d), at(B, rb, oo, -1.4 - d), at(A, ra, oo, -1.4 - d)); }
    if (tTier >= 2) for (int e = 0; e < 2; e++) { if (tw[e] != 0 || mouth[e]) continue; const double s = e ? 1 : -1, TOP = 1.45, o = hw * s - 0.15 * s, L = hyp2(B.x - A.x, B.z - A.z); D.quad(at(A, ra, o - 0.04, TOP), at(B, rb, o - 0.04, TOP), at(B, rb, o + 0.04, TOP), at(A, ra, o + 0.04, TOP)); D.quad(at(A, ra, o + 0.04 * s, TOP), at(B, rb, o + 0.04 * s, TOP), at(B, rb, o + 0.04 * s, TOP - 0.08), at(A, ra, o + 0.04 * s, TOP - 0.08));
      for (double u = POST / 2; u < L; u += POST) { const double f = u / L, x = (B.x - A.x) / L * 0.03, z = (B.z - A.z) / L * 0.03; const V3 Q = lerp(A, B, f), rq = {ra.x + (rb.x - ra.x) * f, 0, ra.z + (rb.z - ra.z) * f}, p = at(Q, rq, o, 1.0), t = at(Q, rq, o, TOP); D.quad({p.x - x, p.y, p.z - z}, {p.x + x, p.y, p.z + z}, {t.x + x, t.y, t.z + z}, {t.x - x, t.y, t.z - z}); } }
    cuts[cuts.n - 1].e = D.p.n; run += dist3(A, B); const bool start = !isBr(r, (i - 1 + n) % n) || (!closed && i == 0), end = !isBr(r, j) || (!closed && j == n - 1);
    for (int e = 0; e < 2; e++) { const V3 &p = e ? B : A, &rr = e ? rb : ra; double h = sq(rr.x * rr.x + rr.z * rr.z); if (h == 0) h = 1; const double cy = rr.x / h, sy = -rr.z / h; const bool isEnd = e ? end : start; if (!isEnd && !e) continue;
      const double bed = lo(gH(p.x, p.z), mH(p.x, p.z)) - 1.5, ht = p.y - 1.4 - bed;
      if (isEnd) { const V3& q = e ? A : B; double ql = hyp2(q.x - p.x, q.z - p.z); if (ql == 0) ql = 1; const double ix = (q.x - p.x) / ql * 1.25, iz = (q.z - p.z) / ql * 1.25; const int st = e ? -1 : 1; double yMin = p.y, far = 0;
        for (int k = e ? j : i;; k += st) { const int k2 = k + st; if (k2 < 0 || k2 >= n || !(r.f[k2] & 1)) break; const V3 &a = P[k], &b = P[k2]; const double l = hyp2(b.x - a.x, b.z - a.z); if (far + l >= 2.5) { yMin = lo(yMin, a.y + (b.y - a.y) * (2.5 - far) / (l != 0 ? l : 1)); break; } yMin = lo(yMin, b.y); far += l; }
        const double wL = tw[0] != 0 ? hL : hw + 0.2, wR = tw[1] != 0 ? hR : hw + 0.2, bh = yMin - DOWN - bed, sh = (wR - wL) / 2; if (ht > 0.2 && bh > 0.2 && !brOn(me, p) && !onOther(me, p.x, p.z, p.y, hw) && !((tFlags & T_measured) && onLevel(me, p))) O.box(wL + wR, bh, 2.5, cy, sy, p.x + ix + rr.x * sh, bed + bh / 2, p.z + iz + rr.z * sh); continue; }
      if (run < 32 || ht < 2.5 || (r.f[j] & 4)) continue; bool ok[2]; for (int s = 0; s < 2; s++) { const double g = s ? 1 : -1; ok[s] = !onOther(me, p.x + rr.x * hw * 0.5 * g, p.z + rr.z * hw * 0.5 * g, p.y, 1); } if (!(ok[0] && ok[1]) && run < 56) continue; run = 0; if (!ok[0] && !ok[1]) continue;
      O.box(hw * 2 - 0.5, 1.2, 2.2, cy, sy, p.x, p.y - 2.0, p.z); for (int s = 0; s < 2; s++) { if (!ok[s]) continue; const double g = s ? 1 : -1, cx = p.x + rr.x * hw * 0.5 * g, cz = p.z + rr.z * hw * 0.5 * g, cb = lo(gH(cx, cz), mH(cx, cz)) - 1.5, ch = p.y - 2.6 - cb; if (ch > 0.5) O.column(ch, cx, cb + ch / 2, cz); } } }
  /* (the deck by the square of the ground it starts in, each square's together in the order first met) */
  for (int q = 0; q < cuts.n; q++) { if (cuts[q].a < 0) continue; const i64 k = cuts[q].k; for (int w = q; w < cuts.n; w++) if (cuts[w].a >= 0 && cuts[w].k == k) { const int m = cuts[w].e - cuts[w].a; memcpy(O.p.add(m), D.p.p + cuts[w].a, m * 4); cuts[w].a = -1; } } }

// a tunnel's tube, its walkways, its strip of lights and its portals (roads.js tubeMesh)
static void tube(int me, Soup& O, Soup& LT) {
  const Road& r = RD[me]; const V3* P = r.P; const int n = r.n; bool any = false; for (int i = 0; i < n; i++) any |= (r.f[i] & 2) != 0; if (!any) return; const double hw = r.w / 2 + 1.2, H = 5.6, e = r.w / 2, KH = 0.2; Soup S; S.p = {};
  auto onward = [&](int k) { if (k != 0 && k != n - 1) return false; const i64 q = near2(P[k]); int c = 0; for (int f = tubeL.first(q); tubeL.more(f, q); f++) c++; return c > 1; };
  struct Skew { bool on; double tan, c, s, dx, dz, nx, nz; }; auto skewAt = [&](int k, int o) { Skew w = {}; for (int q = 0; q < r.nsk; q++) if (r.sk[q * 4] == k) { double l = hyp2(P[o].x - P[k].x, P[o].z - P[k].z); if (l == 0) l = 1; w.on = true; w.tan = r.sk[q * 4 + 1]; w.c = r.sk[q * 4 + 2]; w.s = r.sk[q * 4 + 3]; w.dx = (P[o].x - P[k].x) / l; w.dz = (P[o].z - P[k].z) / l; w.nx = -w.dz; w.nz = w.dx; } return w; };
  auto sgn = [](double v) { return v > 0 ? 1.0 : v < 0 ? -1.0 : 1.0; };
  for (int i = 0; i + 1 < n; i++) { if (!(r.f[i] & r.f[i + 1] & 2)) continue; const bool m0 = i == 0 || !(r.f[i - 1] & 2), m1 = i + 2 >= n || !(r.f[i + 2] & 2); Skew sk[2] = {}; if (m0) sk[0] = skewAt(i, i + 1); if (m1) sk[1] = skewAt(i + 1, i); const V3 R[2] = {rightAt(P, n, i, false), rightAt(P, n, i + 1, false)}; const bool open[2] = {m0 && !onward(i), m1 && !onward(i + 1)};
    auto A = [&](int q, double o, double dy) { const V3 &p = P[i + q], &a = R[q]; double mx = 0, mz = 0; const Skew& w = sk[q]; if (w.on) { const double m = sgn(a.x * w.nx + a.z * w.nz) * o * w.tan; mx = w.dx * m; mz = w.dz * m; } return V3{p.x + a.x * o + mx, p.y + dy, p.z + a.z * o + mz}; };
    for (int sd = -1; sd < 2; sd += 2) { S.quad(A(0, e * sd, -0.3), A(1, e * sd, -0.3), A(1, e * sd, KH), A(0, e * sd, KH)); S.quad(A(0, e * sd, KH), A(1, e * sd, KH), A(1, hw * sd, KH), A(0, hw * sd, KH)); for (int q = 0; q < 2; q++) if (open[q]) S.quad(A(q, e * sd, -0.3), A(q, hw * sd, -0.3), A(q, hw * sd, KH), A(q, e * sd, KH)); }
    for (int q = 0; q < 2; q++) if (open[q]) { const double ax = -R[q].z * 0.6, az = R[q].x * 0.6; auto c = [&](double o, double s) { const V3 v = A(q, o, -0.06); return V3{v.x + ax * s, v.y, v.z + az * s}; }; S.quad(c(-hw, -1), c(hw, -1), c(hw, 1), c(-hw, 1)); }
    for (int sd = -1; sd < 2; sd += 2) { S.quad(A(0, hw * sd, -0.3), A(1, hw * sd, -0.3), A(1, hw * sd, H * 0.8), A(0, hw * sd, H * 0.8)); S.quad(A(0, hw * sd, H * 0.8), A(1, hw * sd, H * 0.8), A(1, hw * 0.55 * sd, H), A(0, hw * 0.55 * sd, H)); }
    S.quad(A(0, -hw * 0.55, H), A(1, -hw * 0.55, H), A(1, hw * 0.55, H), A(0, hw * 0.55, H)); LT.quad(A(0, -0.25, H - 0.05), A(0, 0.25, H - 0.05), A(1, 0.25, H - 0.05), A(1, -0.25, H - 0.05));
    for (int q = 0; q < 2; q++) { if (!open[q]) continue; const V3 &p = P[i + q], &a = R[q]; const bool lay = tFlags & T_layout; if (lay && chunkIn(fl(p.x / BSZ), fl(p.z / BSZ))) continue; const Skew& w = sk[q]; const double c = w.on ? w.c : 1, sg = w.on ? sgn(a.x * w.nx + a.z * w.nz) : 1, hx = w.on ? sg * (w.nx * c + w.dx * w.s) : a.x, hz = w.on ? sg * (w.nz * c + w.dz * w.s) : a.z, W = hw + 1, top = H + 0.5, foot = lay ? 12 : 3; double hl = sq(hx * hx + hz * hz); if (hl == 0) hl = 1;
      auto wall = [&](double o0, double o1, double y0, double y1) { O.box((o1 - o0) / c, y1 - y0, 0.7, -hx / hl, hz / hl, p.x + hx * (o0 + o1) / 2 / c, p.y + (y0 + y1) / 2, p.z + hz * (o0 + o1) / 2 / c); }; wall(-W, -hw, -foot, top); wall(hw, W, -foot, top); wall(-hw, hw, H, top); if (lay) wall(-hw, hw, -2, -0.05); } }
  if (S.p.n) memcpy(O.p.add(S.p.n), S.p.p, S.p.n * 4); }

// ---- the answers
static double* boundsOf(const float* P, int nv) { double* b = anew<double>(10); b[0] = b[1] = b[2] = INF; b[3] = b[4] = b[5] = -INF; for (int v = 0; v < nv; v++) for (int q = 0; q < 3; q++) { const double x = P[v * 3 + q]; if (x < b[q]) b[q] = x; if (x > b[q + 3]) b[q + 3] = x; } double r = 0; for (int q = 0; q < 3; q++) b[6 + q] = (b[q] + b[q + 3]) * 0.5; for (int v = 0; v < nv; v++) { const double x = b[6] - P[v * 3], y = b[7] - P[v * 3 + 1], z = b[8] - P[v * 3 + 2], d = x * x + y * y + z * z; if (d > r) r = d; } b[9] = sq(r); return b; }
static void outIndex(int s, u32* I, int n, int nv) { if (nv <= 65535) { u16* d = (u16*)I; for (int q = 0; q < n; q++) d[q] = (u16)I[q]; } out(s, I, n); }
// (a slot: 8 answers: positions, normals, uv, rinfo, rjunc, index, bounds, { its place in the order, the kerbs' first index })
static void outMat(int s, Mat& M) { if (!M.idx.n) return; const int nv = M.pos.n / 3; out(s, M.pos.p, nv * 3); out(s + 1, M.nrm.p, M.nrm.n); out(s + 2, M.uv.p, M.uv.n); out(s + 3, M.ri.p, M.ri.n); out(s + 4, M.rj.p, M.rj.n); out(s + 6, boundsOf(M.pos.p, nv), 10); i32* o = anew<i32>(2); o[0] = M.order; o[1] = M.split; out(s + 7, o, 2); outIndex(s + 5, M.idx.p, M.idx.n, nv); }
static void lay(Mat& A, const Mat& B) { if (!B.idx.n) return; if (A.order < 0) A.order = B.order; const u32 v = A.pos.n / 3; auto cat = [](Vec<float>& a, const Vec<float>& b) { if (b.n) memcpy(a.add(b.n), b.p, b.n * 4); }; cat(A.pos, B.pos); cat(A.nrm, B.nrm); cat(A.uv, B.uv); cat(A.ri, B.ri); cat(A.rj, B.rj); u32* d = A.idx.add(B.idx.n); for (int q = 0; q < B.idx.n; q++) d[q] = B.idx[q] + v; }
// a soup flat shaded and indexed: a corner of the same place and normal (to 1/128) once; its triangles by squares of size m
// (far: its far form's cell, m, 0 none: two answers more, the index and each piece's range of it)
static void outSoup(int s, Soup& S, double size, double far = 0) { const int n = S.p.n / 3; if (!n) return; const float* P = S.p.p; float* V = anew<float>(n * 6); i32* K = anew<i32>(n * 6); 
  for (int t = 0; t < n; t += 3) { const float *a = P + t * 3, *b = a + 3, *c = a + 6; const double cx = (double)c[0] - b[0], cy = (double)c[1] - b[1], cz = (double)c[2] - b[2], ax = (double)a[0] - b[0], ay = (double)a[1] - b[1], az = (double)a[2] - b[2], x = (float)(cy * az - cz * ay), y = (float)(cz * ax - cx * az), z = (float)(cx * ay - cy * ax), l = sq(x * x + y * y + z * z), q = 1 / (l != 0 ? l : 1); const float N[3] = {(float)(x * q), (float)(y * q), (float)(z * q)};
    for (int k = 0; k < 3; k++) { float* v = V + (t + k) * 6; i32* e = K + (t + k) * 6; memcpy(v, a + k * 3, 12); memcpy(v + 3, N, 12); memcpy(e, v, 12); for (int g = 0; g < 3; g++) e[3 + g] = (i32)jround((double)N[g] * 128); } }
  const Weld w = weld((const float*)K, n, 6); float *p = pick(V, w, 6, 0, 3), *m = pick(V, w, 6, 3, 3); Vec<Piece> L; if (size > 0) pieces(w.ix, p, 0, n, size, L); out(s, p, w.nv * 3); out(s + 1, m, w.nv * 3); out(s + 2, L.p, L.n * 11); out(s + 6, boundsOf(p, w.nv), 10); if (far > 0 && L.n) { Vec<u32> A; Vec<i32> R; coarse(w.ix, L, p, m, w.nv, far, A, R); if (A.n * 3 < n * 2) { out(s + 3, A.p, A.n); out(s + 4, R.p, R.n); } } outIndex(s + 5, w.ix, n, w.nv); }

// the arrays (roadTiles.h tileArrays): 0 numbers { flags, tier, skirts' width, chunk's size, posts' step, pieces' size, the decks' squares }, 1-6
// the roads, 7-9 the junction boxes near them, 10-12 those to mesh, 13-14 plazas, 15 the baked chunks, 16-18 heights
static void tileJob(const Ground& G, bool g) {
  tN = (double*)arr<double>(0); tFlags = (int)tN[0]; tTier = (int)tN[1]; heightsIn(G, g, 16, 17, 18); if (g) tFlags = G.rs ? tFlags | T_rs : tFlags & ~T_rs; for (int q = 0; q < NMAT; q++) { MT[q] = Mat(); MT[q].order = -1; } matSeq = 0; RD = {}; MB = {};
  BSZ = tN[3]; BKS = {}; { const i32* K = arr<i32>(15); const int n = AL[15] / 2; if (n) { BKS.init(n); for (int q = 0; q < n; q++) BKS.set(ckey(K[q * 2], K[q * 2 + 1]), q); } }
  { const i32* I = arr<i32>(1); const double *D = arr<double>(2), *S = arr<double>(6); const V3* P = arr<V3>(3); const u8* F = arr<u8>(4); const Jn* J = arr<Jn>(5); for (int q = 0; q < AL[1]; q += 6, I += 6, D += 5) { Road r = {I[0], I[1], I[2], I[3], I[4], I[5], D[0], D[1], D[2], D[3], D[4], P, F, J, S, 0}; P += r.n; F += r.n; J += r.nj; S += r.nsk * 4; RD.push(r); } }
  { const i32 *I = arr<i32>(7), *K = arr<i32>(9); const double* D = arr<double>(8); for (int q = 0; q < AL[7]; q += 2, I += 2) { MB.push({D, D + 4, K, I[0], I[1]}); D += 4 + I[0] * 2; K += I[1]; } }
  for (int q = 0; q < RD.n; q++) if (RD[q].fl & R_mesh) roadMesh(RD[q]); plazas(); junctions(); structLists(); Soup B, T, L; B.p = T.p = L.p = {}; for (int q = 0; q < RD.n; q++) if (RD[q].fl & R_struct) { bridge(q, B); tube(q, T, L); }
  if (askNew.n || needCh.n) return; lay(MT[M_tarmac], MT[M_box]); lay(MT[M_walk], MT[M_pave]); MT[M_walk].split = 0; if (MT[M_kerb].idx.n) { MT[M_walk].split = MT[M_walk].idx.n; lay(MT[M_walk], MT[M_kerb]); }
  for (int q = 0; q <= M_skirt; q++) if (q != M_kerb) outMat(8 + q * 8, MT[q]); outSoup(64, B, tN[5], tTier < 2 ? 3 : 0); outSoup(72, T, tN[5]); outSoup(80, L, tN[5]); }

// ---- the network, once a place: every road's junctions (roads.js junctionsGen), and by tile the roads its bridges and tubes ask about
// 0 numbers { city, us, tiles, see pointsIn }, 1 roads' first points, 2 points x z, 3 bridge 1, tube 4 (a byte a point), 4 { half width, score, width } a road, 5
// flags (1 minor, 2 a town's street), 6 its tile, 7-8 its nodes { first; point, node }, 9 the boxes' nodes { node, box }, 10-11 the boxes' arms
// (the points as whole numbers, 1 / C[3] m: 12 their x, 13 their z, and none in 2)
static const double* pointsIn(double q) { const int n = AL[12]; if (!n) return arr<double>(2); const i32 *x = arr<i32>(12), *z = arr<i32>(13); double* X = anew<double>(n * 2); for (int i = 0; i < n; i++) { X[i * 2] = x[i] / q; X[i * 2 + 1] = z[i] / q; } return X; }
static void netJob() {
  const double *C = arr<double>(0), *X = pointsIn(C[3]), *W = arr<double>(4), *AR = arr<double>(11); const i32 *st = arr<i32>(1), *tl = arr<i32>(6), *js = arr<i32>(7), *jp = arr<i32>(8), *bn = arr<i32>(9), *ba = arr<i32>(10); const u8 *F = arr<u8>(3), *fl_ = arr<u8>(5); const int nr = AL[1] - 1; const bool city = C[0] != 0, us = C[1] != 0;
  double* S = anew<double>(st[nr] + 1); for (int k = 0; k < nr; k++) { double s = 0; for (int i = st[k]; i < st[k + 1]; i++) { if (i > st[k]) s += hyp2(X[i * 2] - X[i * 2 - 2], X[i * 2 + 1] - X[i * 2 - 1]); S[i] = s; } }
  IMap box, arm; box.init(AL[9] / 2 + 8); arm.init(AL[11] + 8); for (int q = 0; q < AL[9]; q += 2) box.set(bn[q], bn[q + 1]); auto akey = [](int b, int k, int j, int s) { return (((((i64)b << 22) | k) << 16) | j) << 1 | s; }; for (int q = 0; q < AL[11]; q++) arm.set(akey(ba[q * 4], ba[q * 4 + 1], ba[q * 4 + 2], ba[q * 4 + 3] > 0), q);
  struct At { int nd, k, j, end; }; Vec<At> A; IMap nodes; nodes.init(js[nr] + 8); Vec<i32> cnt, nd; for (int k = 0; k < nr; k++) if (!(fl_[k] & 1)) for (int q = js[k]; q < js[k + 1]; q++) { int e = nodes.get(jp[q * 2 + 1]); if (e < 0) { e = nd.n; nodes.set(jp[q * 2 + 1], e); nd.push(jp[q * 2 + 1]); cnt.push(0); } cnt[e]++; const int j = jp[q * 2]; A.push({e, k, j, j == 0 || j == st[k + 1] - st[k] - 1}); }
  i32* f0 = anew<i32>(nd.n + 1); f0[0] = 0; for (int e = 0; e < nd.n; e++) f0[e + 1] = f0[e] + cnt[e]; At* L = anew<At>(A.n + 1); { i32* w = anew<i32>(nd.n + 1); memcpy(w, f0, (nd.n + 1) * 4); for (int q = 0; q < A.n; q++) L[w[A[q].nd]++] = A[q]; }
  struct JI { int k, side; double s, r, rA, rB; bool stop, walk, box; }; Vec<JI> O; const double NaN = __builtin_nan("");
  for (int e = 0; e < nd.n; e++) { const At *a = L + f0[e], *z = L + f0[e + 1]; int legs = 0; double best = INF; for (const At* q = a; q < z; q++) { legs += q->end ? 1 : 2; best = lo(best, W[q->k * 3 + 1]); } if (legs < 3) continue; const int B = box.get(nd[e]);
    for (const At* q = a; q < z; q++) { double r = -INF; bool others = false, town = false; for (const At* o = a; o < z; o++) if (o->k != q->k) { others = true; r = hi(r, W[o->k * 3]); town |= (fl_[o->k] & 2) != 0; } if (!others) continue; r += 1; int side = 0; const double* P = X + st[q->k] * 2; const int n = st[q->k + 1] - st[q->k];
      if (!q->end) { const double *u = P + (q->j > 0 ? q->j - 1 : 0) * 2, *v = P + (q->j < n - 1 ? q->j + 1 : n - 1) * 2, dx = v[0] - u[0], dz = v[1] - u[1]; bool sp = false, sn = false; for (const At* o = a; o < z; o++) { if (o->k == q->k) continue; if (!o->end) { sp = sn = true; break; } const int m = st[o->k + 1] - st[o->k]; const double *nb = X + (st[o->k] + (o->j == 0 ? 1 : m - 2)) * 2, c = -dz * (nb[0] - P[q->j * 2]) + dx * (nb[1] - P[q->j * 2 + 1]); if (c > 0) sp = true; else sn = true; } side = sp && sn ? 0 : sp ? 1 : sn ? -1 : 0; }
      const double s = S[st[q->k] + q->j], w = W[q->k * 3 + 2], ph = s * 0.37 + w * 13.1; const bool walk = city ? w >= 6 : !us && (fl_[q->k] & 2) && town && ph - fl(ph) < 0.6; JI j = {q->k, side, s, r, NaN, NaN, city || W[q->k * 3 + 1] > best + 0.01, walk, false};
      if (B >= 0) { const int x = arm.get(akey(B, q->k, q->j, 1)), y = arm.get(akey(B, q->k, q->j, 0)); if (x >= 0) j.rA = AR[x]; if (y >= 0) j.rB = AR[y]; j.r = hi(x >= 0 ? j.rA : 0, y >= 0 ? j.rB : 0); j.box = true; } O.push(j); } }
  for (int k = 0; k < nr; k++) if (fl_[k] & 1) for (int q = js[k]; q < js[k + 1]; q++) { const int e = nodes.get(jp[q * 2 + 1]); if (e < 0) continue; double hw = -INF; for (int o = f0[e]; o < f0[e + 1]; o++) hw = hi(hw, W[L[o].k * 3]); const double r = hw + (box.get(jp[q * 2 + 1]) >= 0 ? 3 : 1); O.push({k, 0, S[st[k] + jp[q * 2]], r, r, r, false, false, true}); }
  msort(O.p, O.n, [](const JI& a, const JI& b) { return a.k != b.k ? a.k < b.k : a.s < b.s; }); i32* o0 = anew<i32>(nr + 1); double* o1 = anew<double>(O.n * 4 + 1); int m = 0, q = 0;
  auto code = [](const JI& j, double r) { return jround((r == r ? r : j.r) * 16) * 32 + (j.stop ? 1 : 0) + (j.walk ? 2 : 0) + (j.side >= 0 ? 4 : 0) + (j.side <= 0 ? 8 : 0) + (j.box ? 16 : 0); };
  for (int k = 0; k < nr; k++) { o0[k] = m; const int a = q; while (q < O.n && O[q].k == k) q++; int n = q - a; JI* J = O.p + a; for (int i = n - 1; i > 0; i--) if (J[i].s - J[i - 1].s < 3) { JI& x = J[i - 1]; const JI& y = J[i]; x.r = hi(x.r, y.r); x.stop |= y.stop; x.walk |= y.walk; if (x.side != y.side) x.side = 0; for (int e = i; e + 1 < n; e++) J[e] = J[e + 1]; n--; } for (int i = 0; i < n; i++, m++) { o1[m * 4] = J[i].s; o1[m * 4 + 1] = J[i].r; o1[m * 4 + 2] = code(J[i], J[i].rA); o1[m * 4 + 3] = code(J[i], J[i].rB); } } o0[nr] = m;
  out(1, o0, nr + 1); out(2, o1, m * 4);
  /* (the roads near a tile's bridges and tubes: every one with a segment through a 40 m cell one of those reaches, its own width and any other's wide) */
  const double CC = 40; double wide = 0; for (int k = 0; k < nr; k++) wide = hi(wide, W[k * 3]); IMap cell; cell.init(4096); struct Mk { int t, next; }; Vec<Mk> K; const int nt = (int)C[2];
  for (int k = 0; k < nr; k++) for (int i = st[k]; i + 1 < st[k + 1]; i++) { if (!((F[i] | F[i + 1]) & 5)) continue; const double pad = W[k * 3] + wide + 5, *a = X + i * 2, *b = a + 2; for (double x = fl((lo(a[0], b[0]) - pad) / CC); x <= fl((hi(a[0], b[0]) + pad) / CC); x++) for (double z = fl((lo(a[1], b[1]) - pad) / CC); z <= fl((hi(a[1], b[1]) + pad) / CC); z++) { const i64 c = pkey(x, z); const int h = cell.get(c); bool have = false; for (int e = h; e >= 0; e = K[e].next) have |= K[e].t == tl[k]; if (!have) { K.push({tl[k], h}); cell.set(c, K.n - 1); } } }
  i32 *seen = anew<i32>(nt + 1), *n0 = azero<i32>(nt + 2); memset(seen, 0xff, nt * 4 + 4); Vec<i32> pr; if (K.n) for (int k = 0; k < nr; k++) for (int i = st[k]; i + 1 < st[k + 1]; i++) { const double *a = X + i * 2, *b = a + 2; for (double x = fl(lo(a[0], b[0]) / CC); x <= fl(hi(a[0], b[0]) / CC); x++) for (double z = fl(lo(a[1], b[1]) / CC); z <= fl(hi(a[1], b[1]) / CC); z++) for (int e = cell.get(pkey(x, z)); e >= 0; e = K[e].next) if (seen[K[e].t] != k) { seen[K[e].t] = k; pr.push(K[e].t); pr.push(k); n0[K[e].t + 1]++; } }
  for (int t = 0; t < nt; t++) n0[t + 1] += n0[t]; i32 *w = anew<i32>(nt + 1), *ids = anew<i32>(pr.n / 2 + 1); memcpy(w, n0, nt * 4 + 4); for (int e = 0; e < pr.n; e += 2) ids[w[pr[e]]++] = pr[e + 1]; out(3, n0, nt + 1); out(4, ids, pr.n / 2); }

// ---- a 2 km square's railways (realBuildings.js buildRails): the ballast, the same coarse for far away, the steel rails
// 0 { the square's x, z, size }, 1 lines { points, on a bridge }, 2 their points
static void railJob(const Ground& G, bool g) {
  heightsIn(G, g, 16, 17, 18); for (int q = 0; q < 3; q++) MT[q] = Mat(); const double *C = arr<double>(0), CELL = C[2], *X = arr<double>(2); const i32* I = arr<i32>(1); struct P2 { double x, z; }; Vec<P2> P, O; Vec<double> Y;
  for (int l = 0; l < AL[1]; l += 2) { const int nr = I[l]; const bool br = I[l + 1]; const double* R = X; X += nr * 2; P.n = 0; P.push({R[0], R[1]}); for (int i = 1; i < nr; i++) { const double *a = R + i * 2 - 2, *b = a + 2; const int n = (int)__builtin_ceil(hyp2(b[0] - a[0], b[1] - a[1]) / 6); for (int k = 1; k <= n; k++) P.push({a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n}); }
    const int n = P.n; if (n < 2) continue; Y.n = 0; Y.add(n); u8* have = azero<u8>(n); double ya = 0, yb = 0; bool ends = false; auto ys = [&](int i) { if (br) { if (!ends) { ends = true; ya = gH(P[0].x, P[0].z); yb = gH(P[n - 1].x, P[n - 1].z); } return ya + (yb - ya) * ((double)i / (n - 1)) + 1; } if (!have[i]) { have[i] = 1; Y[i] = gH(P[i].x, P[i].z); } return Y[i]; };
    for (int rail = -1; rail < 2; rail++) { const Vec<P2>* Q = &P; if (rail >= 0) { const double s = rail ? 0.55 : -0.55; O.n = 0; for (int i = 0; i < n; i++) { const P2 &a = P[i > 0 ? i - 1 : 0], &b = P[i < n - 1 ? i + 1 : n - 1]; const double dx = b.x - a.x, dz = b.z - a.z; double L = hyp2(dx, dz); if (L == 0) L = 1; O.push({P[i].x - dz / L * s, P[i].z + dx / L * s}); } Q = &O; }
      const Vec<P2>& p = *Q; const double width = rail < 0 ? 3.6 : 0.14, up = rail < 0 ? 0.25 : 0.45;
      for (int i0 = 0; i0 < n - 1;) { const double k0 = fl(p[i0].x / CELL), m0 = fl(p[i0].z / CELL); int i1 = i0 + 1; while (i1 < n - 1 && fl(p[i1].x / CELL) == k0 && fl(p[i1].z / CELL) == m0) i1++;
        if (k0 == C[0] && m0 == C[1]) for (int c = 0; c < (rail < 0 ? 2 : 1); c++) { Mat& M = MT[rail < 0 ? c : 2]; const int step = c ? 5 : 1, o = M.pos.n / 3; int m = 0; for (int i = i0;; i = i < i1 && i + step > i1 ? i1 : i + step) { const P2 &a = p[i - step > 0 ? i - step : 0], &b = p[i + step < n - 1 ? i + step : n - 1]; const double dx = b.x - a.x, dz = b.z - a.z; double L = hyp2(dx, dz); if (L == 0) L = 1; const double nx = -dz / L * width / 2, nz = dx / L * width / 2, y = ys(i) + up;
              float* v = M.pos.add(6); v[0] = (float)(p[i].x - nx); v[1] = (float)y; v[2] = (float)(p[i].z - nz); v[3] = (float)(p[i].x + nx); v[4] = (float)y; v[5] = (float)(p[i].z + nz); if (m++) { const u32 k = o + (m - 2) * 2; u32* x = M.idx.add(6); x[0] = k; x[1] = k + 1; x[2] = k + 2; x[3] = k + 1; x[4] = k + 3; x[5] = k + 2; } if (i == i1) break; } }
        i0 = i1; } } }
  if (askNew.n || needCh.n) return; for (int q = 0; q < 3; q++) { Mat& M = MT[q]; if (!M.idx.n) continue; normalsFrom(M, 0, 0); M.order = q; M.split = 0; outMat(8 + q * 8, M); } }

// ---- a job, or its answer, as one block of bytes: what goes between the page and a worker, and what the drawing reads a tile from
// (roadTiles.h). First a pair for each array { where in the block, how many }, then the arrays, each at a multiple of 16
struct Piece1 { i32 at, bytes, to; }; // (one to copy: from where, to where in the block)
static struct { i32 bytes, n; Piece1 a[132]; i32 head[256]; } PK;
static void packOpen(int pairs) { PK.n = 1; PK.bytes = pairs * 8; PK.a[0] = {(i32)(uptr)PK.head, PK.bytes, 0}; memset(PK.head, 0, sizeof PK.head); }
static void packAdd(int s, const void* p, int n, int size) { if (!n) return; const i32 to = (PK.bytes + 15) & ~15; PK.head[s * 2] = to; PK.head[s * 2 + 1] = n; PK.a[PK.n++] = {(i32)(uptr)p, n * size, to}; PK.bytes = to + n * size; }
// a job's (P, N: its arrays: netJob, tileJob)
static void packJob(int kind, const iptr* P, const i32* N) { static const u8 Z[2][16] = {{8, 4, 8, 1, 8, 1, 4, 4, 4, 4, 4, 8, 4, 4, 0, 0}, {8, 4, 8, 8, 1, 8, 8, 4, 8, 4, 4, 8, 4, 4, 8, 4}}; packOpen(16); for (int q = 0; q < 16; q++) packAdd(q, (const void*)P[q], N[q], Z[kind][q]); }
// its answer's (RO)
static void packAnswer(int kind) {
  packOpen(128); auto add = [](int s, int size) { packAdd(s, (const void*)RO[s * 2], (int)RO[s * 2 + 1], size); }; if (kind == 0) { add(1, 4); add(2, 8); add(3, 4); add(4, 4); return; }
  for (int s = 8; s <= 80; s += 8) { const bool soup = s >= 64; for (int k = 0; k < 8; k++) add(s + k, k == 5 ? (RO[s * 2 + 1] / 3 > 65535 ? 4 : 2) : k == 6 || (soup && k == 2) ? 8 : 4); }
}
static void packTo(u8* B) { for (int k = 0; k < PK.n; k++) memcpy(B + PK.a[k].to, (const void*)(uptr)(u32)PK.a[k].at, PK.a[k].bytes); }
template <class T> static const T* inBlock(const u8* B, int s) { const i32* h = (const i32*)B + s * 2; return h[1] ? (const T*)(B + h[0]) : 0; }
static inline int countIn(const u8* B, int s) { return ((const i32*)B)[s * 2 + 1]; }

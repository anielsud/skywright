// in: works.cpp
// A mesh cut away inside a cockpit's interior (src/interior.js says what and why, and is its JavaScript twin): the interior's
// depth, the meshes settled from their corners, the rest split and cut along the boundary, its opened pieces lined.
#include "interior.h"

EX(depths) void depths(const Interior* I, const double* p, int n, double* out) { for (int i = 0; i < n; i++) out[i] = depthAt(*I, p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); }
EX(section) void section(int n) { sectionRoom(n); }

// ---- the cut
static const double HMIN = 0.04, HSTEP = 0.004, SAFE = 1.6, K0 = 1.2;
struct Attr { Vec<double> d; i32 s, nrm, type; }; // (type: worksK.js KIND)
static struct { const Interior* I; Vec<double> pos, dep; Vec<i32> out, edge; Vec<Attr> at; IMap mids; int count, nt, m; const i32* idx; u8* near; i32* map; } C;
static inline double depth(int i) { double& d = C.dep[i]; if (d != d) d = depthAt(*C.I, C.pos[i * 3], C.pos[i * 3 + 1], C.pos[i * 3 + 2]); return d; }
static inline double len(int a, int b) { const double *p = C.pos.p + a * 3, *q = C.pos.p + b * 3; return hyp3(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
static inline double nz1(double x) { return x == 0 ? 1 : x; }
static inline double slope(double da, double db, double dc, double lab, double lbc, double lca) { return hi(K0, SAFE * hi(hi(ab(da - db) / nz1(lab), ab(db - dc) / nz1(lbc)), ab(dc - da) / nz1(lca))); }
static int mix(int a, int b, double t) {
  i64 q = (i64)jround((a < b ? t : 1 - t) * 1e6), key = ((i64)(a < b ? a : b) << 42) | ((i64)(a < b ? b : a) << 20) | q; int hit = C.mids.get(key); if (hit >= 0) return hit; // (t: sixty-fourths)
  const int c = C.count++;
  for (int k = 0; k < C.at.n; k++) { Attr& A = C.at[k]; const int s = A.s; A.d.need(A.d.n + s); double* d = A.d.p; for (int j = 0; j < s; j++) d[c * s + j] = d[a * s + j] + (d[b * s + j] - d[a * s + j]) * t; A.d.n += s; if (A.nrm) { double* v = d + c * 3; double l = nz1(hyp3(v[0], v[1], v[2])); v[0] /= l; v[1] /= l; v[2] /= l; } }
  C.pos.need(C.pos.n + 3); double* p = C.pos.p; for (int j = 0; j < 3; j++) p[c * 3 + j] = p[a * 3 + j] + (p[b * 3 + j] - p[a * 3 + j]) * t; C.pos.n += 3;
  C.dep.push(__builtin_nan("")); C.mids.set(key, c); return c;
}
static double crossing(int p, int q, double dp) {
  double l = 0, h = 1; const bool pin = dp > 0; const double *a = C.pos.p + p * 3, *b = C.pos.p + q * 3;
  for (int it = 0; it < 6; it++) { double t = (l + h) / 2; if ((depthAt(*C.I, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t) > 0) == pin) l = t; else h = t; }
  return pin ? h : l;
}
static inline void put3(int a, int b, int c) { i32* o = C.out.add(3); o[0] = a; o[1] = b; o[2] = c; }
static int tri(int a, int b, int c, double lab, double lbc, double lca, int lvl) {
  const double da = depth(a), db = depth(b), dc = depth(c), K = slope(da, db, dc, lab, lbc, lca), L = hi(hi(lab, lbc), lca) * K;
  if (lo(lo(da, db), dc) < -L) { put3(a, b, c); return 0; }
  if (hi(hi(da, db), dc) > L) return 1;
  if (L / K > (K > 4 * SAFE ? HSTEP : HMIN) && lvl < 24) {
    const int o0 = C.out.n; int r, q;
    if (lab >= lbc && lab >= lca) { const int m = mix(a, b, 0.5); const double l = len(m, c); r = tri(a, m, c, len(a, m), l, lca, lvl + 1); q = tri(m, b, c, len(m, b), lbc, l, lvl + 1); }
    else if (lbc >= lca) { const int m = mix(b, c, 0.5); const double l = len(a, m); r = tri(a, b, m, lab, len(b, m), l, lvl + 1); q = tri(a, m, c, l, len(m, c), lca, lvl + 1); }
    else { const int m = mix(c, a, 0.5); const double l = len(b, m); r = tri(a, b, m, lab, l, len(m, a), lvl + 1); q = tri(m, b, c, l, lbc, len(c, m), lvl + 1); }
    r |= q; if (!r) { C.out.n = o0; put3(a, b, c); } return r;
  }
  const int t3[3] = { a, b, c }; const double d3[3] = { da, db, dc }; const bool in[3] = { da > 0, db > 0, dc > 0 }; const int k = in[0] + in[1] + in[2];
  if (!k) { put3(a, b, c); return 0; } if (k == 3) return 1;
  int poly[6], n = 0; for (int e = 0; e < 3; e++) { int f = (e + 1) % 3, p = t3[e], q = t3[f]; if (!in[e]) poly[n++] = p; if (in[e] != in[f]) { int m = mix(p, q, crossing(p, q, d3[e])); poly[n++] = m; C.edge.push(m); } }
  for (int j = 1; j < n - 1; j++) put3(poly[0], poly[j], poly[j + 1]);
  return 1;
}
// the mesh's corners (P, n) through M into the part's space, its triangles (idx or in order). 0: none of it can be inside
EX(probe) int probe(const Interior* I, const float* P, int n, const double* M, const void* ix, int ib, int nt) { // (ix: ib bytes a corner)
  C.I = I; C.pos = {}; C.dep = {}; C.out = {}; C.edge = {}; C.at = {}; C.mids = {}; C.count = n; C.nt = nt; const double* b = I->bx;
  const i32* idx = (const i32*)ix; if (!ix || ib == 2) { i32* q = anew<i32>(nt * 3); for (int i = 0; i < nt * 3; i++) q[i] = ix ? ((const u16*)ix)[i] : i; idx = q; } C.idx = idx;
  double* p = C.pos.add(n * 3); for (int i = 0; i < n; i++) { double x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], w = 1 / (M[3] * x + M[7] * y + M[11] * z + M[15]); p[i * 3] = (M[0] * x + M[4] * y + M[8] * z + M[12]) * w; p[i * 3 + 1] = (M[1] * x + M[5] * y + M[9] * z + M[13]) * w; p[i * 3 + 2] = (M[2] * x + M[6] * y + M[10] * z + M[14]) * w; }
  C.near = azero<u8>(nt); bool any = false;
  for (int t = 0; t < nt; t++) { const double *q = p + idx[t * 3] * 3, *r = p + idx[t * 3 + 1] * 3, *s = p + idx[t * 3 + 2] * 3; bool ok = true; for (int j = 0; j < 3 && ok; j++) ok = hi(hi(q[j], r[j]), s[j]) >= b[j] && lo(lo(q[j], r[j]), s[j]) <= b[j + 3]; if (ok) { C.near[t] = 1; any = true; } }
  if (!any) return 0;
  double* d = C.dep.add(n); for (int i = 0; i < n; i++) d[i] = __builtin_nan("");
  for (int t = 0; t < nt; t++) { if (!C.near[t]) continue; int a = idx[t * 3], e = idx[t * 3 + 1], c = idx[t * 3 + 2]; double da = depth(a), db = depth(e), dc = depth(c), lab = len(a, e), lbc = len(e, c), lca = len(c, a); if (!(lo(lo(da, db), dc) < -hi(hi(lab, lbc), lca) * slope(da, db, dc, lab, lbc, lca))) return 1; }
  return 0;
}
// an attribute of the mesh being cut: where, its kind, s numbers a corner
template <class T> static void fromRaw(double* o, const void* p, int n) { const T* q = (const T*)p; for (int i = 0; i < n; i++) o[i] = q[i]; }
template <class T> static T* toRaw(const Attr& A) { const int s = A.s; T* o = (T*)halloc(C.m * s * sizeof(T)); for (int i = 0; i < C.count; i++) if (C.map[i] >= 0) for (int j = 0; j < s; j++) o[C.map[i] * s + j] = (T)A.d[i * s + j]; return o; }
EX(attr) void attr(const void* p, int type, int s, int nrm) { Attr A; A.s = s; A.nrm = nrm; A.type = type; const int n = C.count * s; double* d = A.d.add(n); type == 0 ? fromRaw<float>(d, p, n) : type == 1 ? fromRaw<u8>(d, p, n) : type == 2 ? fromRaw<signed char>(d, p, n) : type == 3 ? fromRaw<u16>(d, p, n) : fromRaw<short>(d, p, n); C.at.push(A); }
static i32 *up; static int find(int a) { while (up[a] != a) a = up[a] = up[up[a]]; return a; }
// cuts it: the triangles taken out (0: untouched). Then kept(): its corners; tris(), ntris(): its index; taken(k): attribute k as it was given, to stay
EX(cut) int cut() {
  const i32* ix = C.idx; int removed = 0;
  for (int t = 0; t < C.nt; t++) { int a = ix[t * 3], b = ix[t * 3 + 1], c = ix[t * 3 + 2]; if (!C.near[t]) put3(a, b, c); else removed += tri(a, b, c, len(a, b), len(b, c), len(c, a), 0); }
  if (!removed) return 0;
  if (C.edge.n) {
    const int n0 = C.count, o0 = C.out.n; up = anew<i32>(n0); u32 m = 16; while (m < (u32)n0 * 2) m *= 2; i32* H = anew<i32>(m); memset(H, 0xff, m * 4); i64* q = anew<i64>(n0 * 3); // (welded: uv seams)
    for (int i = 0; i < n0; i++) { i64* v = q + i * 3; for (int j = 0; j < 3; j++) v[j] = (i64)jround(C.pos[i * 3 + j] * 1e5); u32 h = IMap::h(v[0] * 73856093 ^ v[1] * 19349663 ^ v[2] * 83492791) & (m - 1); while (H[h] >= 0 && !(q[H[h] * 3] == v[0] && q[H[h] * 3 + 1] == v[1] && q[H[h] * 3 + 2] == v[2])) h = (h + 1) & (m - 1); if (H[h] < 0) H[h] = i; up[i] = H[h]; }
    for (int k = 0; k < o0; k += 3) { int a = find(C.out[k]); up[find(C.out[k + 1])] = a; up[find(C.out[k + 2])] = a; }
    u8* opened = azero<u8>(n0); for (int i = 0; i < C.edge.n; i++) opened[find(C.edge[i])] = 1; i32* inner = anew<i32>(n0); memset(inner, 0xff, n0 * 4);
    auto flip = [&](int v) { if (inner[v] >= 0) return (int)inner[v]; int c = C.count++; for (int k = 0; k < C.at.n; k++) { Attr& A = C.at[k]; const int s = A.s; A.d.need(A.d.n + s); double* d = A.d.p; for (int j = 0; j < s; j++) d[c * s + j] = A.nrm ? -d[v * s + j] : d[v * s + j]; A.d.n += s; } return (int)(inner[v] = c); };
    for (int k = 0; k < o0; k += 3) if (opened[find(C.out[k])]) { int a = flip(C.out[k]), b = flip(C.out[k + 2]), c = flip(C.out[k + 1]); put3(a, b, c); }
  }
  C.map = anew<i32>(C.count); memset(C.map, 0xff, C.count * 4); C.m = 0; for (int k = 0; k < C.out.n; k++) { int a = C.out[k]; if (C.map[a] < 0) C.map[a] = C.m++; C.out[k] = C.map[a]; }
  return removed;
}
EX(kept) int kept() { return C.m; }
EX(ntris) int ntris() { return C.out.n; }
EX(tris) i32* tris() { return C.out.p; }
EX(taken) void* taken(int k) { const Attr& A = C.at[k]; return A.type == 0 ? (void*)toRaw<float>(A) : A.type == 1 ? (void*)toRaw<u8>(A) : A.type == 2 ? (void*)toRaw<signed char>(A) : A.type == 3 ? (void*)toRaw<u16>(A) : (void*)toRaw<short>(A); }

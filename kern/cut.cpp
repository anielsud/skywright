// A mesh cut away inside a cockpit's interior (src/interior.js says what and why, and is its JavaScript twin): the interior's
// depth, the meshes settled from their corners, the rest split and cut along the boundary, its opened pieces lined.
#include "mem.h"

// x ** y for x > 0 (a section's exponents: 2.4, 1 / 2.4 - 1 ...), good to a few units in the last place
static double powr(double x, double y) {
  u64 b; __builtin_memcpy(&b, &x, 8); int e = (int)(b >> 52) - 1023; b = (b & 0xfffffffffffffull) | 0x3ff0000000000000ull; double f; __builtin_memcpy(&f, &b, 8); if (f > 1.4142135623730951) { f *= 0.5; e++; }
  double s = (f - 1) / (f + 1), z = s * s, t = 0; for (int k = 21; k >= 1; k -= 2) t = t * z + 1.0 / k; // (2 atanh(s))
  double L = 2 * s * t * 1.4426950408889634 + e, p = L * y; if (p < -1000) return 0; if (p > 1000) return INF; double n = jround(p), r = (p - n) * 0.6931471805599453, q = 1; for (int k = 16; k >= 1; k--) q = 1 + q * r / k;
  b = (u64)((i64)n + 1023) << 52; double w; __builtin_memcpy(&w, &b, 8); return q * w;
}

// ---- the interior: regions of shapes (interior.js record() writes them: numbers in a row)
enum { PLANE, BOX, TUBE, WELL };
struct Interior { double bx[6], margin, slack; const double* d; i32 n, pad; }; // (d: region count; a region: its shape count, then each shape: kind, its length, its numbers)
static double *gx, *gz; static int gn = 0; // (a well's section at a height)
static double tube(const double* s, double px, double py, double pz) { // z0 z1 top floor ex ey mirror wBelow oTop nrows, rows [z w h yc n wb]
  const int n = (int)s[9]; const double* R = s + 10; double c = 1e3;
  if (!(pz < R[0] || pz > R[(n - 1) * 6])) {
    int l = 0, h = n - 1; while (h - l > 1) { int m = (l + h) >> 1; if (R[m * 6] < pz) l = m; else h = m; }
    const double *a = R + l * 6, *b = R + h * 6, dz = b[0] - a[0], t = (pz - a[0]) / (dz == 0 ? 1 : dz); auto f = [&](int k) { double q = b[k] == b[k] ? b[k] : 0; return a[k] + (q - a[k]) * t; };
    double w = f(1), hh = f(2), yy = py - f(3), ex = s[4], ey = s[5]; if (a[4] == a[4]) ex = ey = f(4);
    if (py > s[8]) c = 1e3;
    else {
      if (yy < 0) { if (s[6]) yy = -yy; else { yy = 0; w = a[5] == a[5] ? f(5) : w * s[7]; } }
      if (w < 1e-4 || hh < 1e-4) c = -hyp2(px, yy);
      else { const double ax = ab(px) / w, ay = yy / hh, lim = lo(w, hh);
        if (ex == 2 && ey == 2) { double G = hyp2(ax, ay); c = G < 1e-6 ? lim : lo(lim, (1 - G) / hi(hyp2(ax / w, ay / hh) / G, 1e-6)); }
        else { double pa = ax ? powr(ax, ex) : 0, pb = ay ? powr(ay, ey) : 0, F = pa + pb, m = (ex + ey) / 2; if (F < 1e-12) c = lim; else { double g = powr(F, 1 / m), k = g / F / m, qx = ax ? k * ex * pa / ax / w : 0, qy = ay ? k * ey * pb / ay / hh : 0; c = lo(lim, (1 - g) / hi(hyp2(qx, qy), 1e-6)); } } }
    }
  }
  return lo(lo(lo(lo(c, pz - s[0]), s[1] - pz), s[2] - py), py - s[3]);
}
static double well(const double* s, double slack, double px, double py, double pz) { // x0 x1 z0 z1 y0 nr n, points [x y z] ring by ring
  const double ox = hi(hi(s[0] - px, px - s[1]), 0), oz = hi(hi(s[2] - pz, pz - s[3]), 0), y0 = s[4]; if (ox > 0.02 || oz > 0.02 || py < y0 - 0.02) return -hi(hyp2(ox, oz), y0 - py) + slack;
  const int nr = (int)s[5], n = (int)s[6]; const double* R = s + 7;
  for (int k = 0; k < n; k++) { const double* q = R + k * 3; double x = q[0], z = q[2];
    if (py < q[1]) for (int j = 1; j < nr; j++) { const double *a = R + ((j - 1) * n + k) * 3, *b = R + (j * n + k) * 3; if (py >= b[1] || j == nr - 1) { double d = a[1] - b[1], t = lo(1, hi(0, (a[1] - py) / (d == 0 ? 1 : d))); x = a[0] + (b[0] - a[0]) * t; z = a[2] + (b[2] - a[2]) * t; break; } }
    gx[k] = x; gz[k] = z; }
  double d2 = INF; bool in = false;
  for (int k = 0, j = n - 1; k < n; j = k++) { const double ax = gx[j], az = gz[j], ex = gx[k] - ax, ez = gz[k] - az;
    if ((gz[k] > pz) != (az > pz) && px < ax + (ex * (pz - az)) / (ez == 0 ? 1e-12 : ez)) in = !in;
    double L = ex * ex + ez * ez, t = lo(1, hi(0, ((px - ax) * ex + (pz - az) * ez) / (L == 0 ? 1 : L))), dx = px - ax - ex * t, dz = pz - az - ez * t; d2 = lo(d2, dx * dx + dz * dz); }
  return lo((in ? 1 : -1) * sq(d2), py - y0) + slack;
}
static double shape(const Interior& I, const double* s, double x, double y, double z) {
  const double* q = s + 2;
  switch ((int)s[0]) {
    case PLANE: return q[0] * x + q[1] * y + q[2] * z - q[3];
    case BOX: { const double vx = x - q[0], vy = y - q[1], vz = z - q[2]; double out = 0, inn = -INF; for (int i = 0; i < 3; i++) { const double* a = q + 6 + i * 3; double d = ab(vx * a[0] + vy * a[1] + vz * a[2]) - q[3 + i]; if (d > 0) out += d * d; inn = hi(inn, d); } return -(out > 0 ? sq(out) : inn); }
    case TUBE: return tube(q, x, y, z);
    default: return well(q, I.slack, x, y, z);
  }
}
static double depthAt(const Interior& I, double x, double y, double z) {
  double best = -INF; const double* d = I.d; const int nr = (int)*d++;
  for (int r = 0; r < nr; r++) { const int n = (int)*d++; double v = INF; bool live = true; for (int i = 0; i < n; i++) { if (live) { v = lo(v, shape(I, d, x, y, z)); if (v < best) live = false; } d += 2 + (int)d[1]; } if (v > best) best = v; }
  const double* b = I.bx; return lo(lo(lo(lo(lo(lo(best, x - b[0]), b[3] - x), y - b[1]), b[4] - y), z - b[2]), b[5] - z) - I.margin;
}
EX(depths) void depths(const Interior* I, const double* p, int n, double* out) { for (int i = 0; i < n; i++) out[i] = depthAt(*I, p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); }
EX(section) void section(int n) { if (n > gn) { gx = (double*)halloc(n * 8); gz = (double*)halloc(n * 8); gn = n; } }

// ---- the cut
static const double HMIN = 0.04, HSTEP = 0.004, SAFE = 1.6, K0 = 1.2;
struct Attr { Vec<double> d; i32 s, nrm; };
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
static int tri(int a, int b, int c, int lvl) {
  const double da = depth(a), db = depth(b), dc = depth(c), lab = len(a, b), lbc = len(b, c), lca = len(c, a), K = slope(da, db, dc, lab, lbc, lca), L = hi(hi(lab, lbc), lca) * K;
  if (lo(lo(da, db), dc) < -L) { put3(a, b, c); return 0; }
  if (hi(hi(da, db), dc) > L) return 1;
  if (L / K > (K > 4 * SAFE ? HSTEP : HMIN) && lvl < 24) {
    const int o0 = C.out.n; int r, q;
    if (lab >= lbc && lab >= lca) { int m = mix(a, b, 0.5); r = tri(a, m, c, lvl + 1); q = tri(m, b, c, lvl + 1); }
    else if (lbc >= lca) { int m = mix(b, c, 0.5); r = tri(a, b, m, lvl + 1); q = tri(a, m, c, lvl + 1); }
    else { int m = mix(c, a, 0.5); r = tri(a, b, m, lvl + 1); q = tri(m, b, c, lvl + 1); }
    r |= q; if (!r) { C.out.n = o0; put3(a, b, c); } return r;
  }
  const int t3[3] = { a, b, c }; const double d3[3] = { da, db, dc }; const bool in[3] = { da > 0, db > 0, dc > 0 }; const int k = in[0] + in[1] + in[2];
  if (!k) { put3(a, b, c); return 0; } if (k == 3) return 1;
  int poly[6], n = 0; for (int e = 0; e < 3; e++) { int f = (e + 1) % 3, p = t3[e], q = t3[f]; if (!in[e]) poly[n++] = p; if (in[e] != in[f]) { int m = mix(p, q, crossing(p, q, d3[e])); poly[n++] = m; C.edge.push(m); } }
  for (int j = 1; j < n - 1; j++) put3(poly[0], poly[j], poly[j + 1]);
  return 1;
}
// the mesh's corners (P, n) through M into the part's space, its triangles (idx or in order). 0: none of it can be inside
EX(probe) int probe(const Interior* I, const float* P, int n, const double* M, const i32* idx, int nt) {
  C.I = I; C.pos = {}; C.dep = {}; C.out = {}; C.edge = {}; C.at = {}; C.mids = {}; C.count = n; C.nt = nt; const double* b = I->bx;
  if (!idx) { i32* q = anew<i32>(nt * 3); for (int i = 0; i < nt * 3; i++) q[i] = i; idx = q; } C.idx = idx;
  double* p = C.pos.add(n * 3); for (int i = 0; i < n; i++) { double x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], w = 1 / (M[3] * x + M[7] * y + M[11] * z + M[15]); p[i * 3] = (M[0] * x + M[4] * y + M[8] * z + M[12]) * w; p[i * 3 + 1] = (M[1] * x + M[5] * y + M[9] * z + M[13]) * w; p[i * 3 + 2] = (M[2] * x + M[6] * y + M[10] * z + M[14]) * w; }
  C.near = azero<u8>(nt); bool any = false;
  for (int t = 0; t < nt; t++) { const double *q = p + idx[t * 3] * 3, *r = p + idx[t * 3 + 1] * 3, *s = p + idx[t * 3 + 2] * 3; bool ok = true; for (int j = 0; j < 3 && ok; j++) ok = hi(hi(q[j], r[j]), s[j]) >= b[j] && lo(lo(q[j], r[j]), s[j]) <= b[j + 3]; if (ok) { C.near[t] = 1; any = true; } }
  if (!any) return 0;
  double* d = C.dep.add(n); for (int i = 0; i < n; i++) d[i] = __builtin_nan("");
  for (int t = 0; t < nt; t++) { if (!C.near[t]) continue; int a = idx[t * 3], e = idx[t * 3 + 1], c = idx[t * 3 + 2]; double da = depth(a), db = depth(e), dc = depth(c), lab = len(a, e), lbc = len(e, c), lca = len(c, a); if (!(lo(lo(da, db), dc) < -hi(hi(lab, lbc), lca) * slope(da, db, dc, lab, lbc, lca))) return 1; }
  return 0;
}
// an attribute of the mesh being cut (s numbers a corner), as doubles to be filled in
EX(attr) double* attr(int s, int nrm) { Attr A; A.s = s; A.nrm = nrm; double* p = A.d.add(C.count * s); C.at.push(A); return p; }
static i32 *up; static int find(int a) { while (up[a] != a) a = up[a] = up[up[a]]; return a; }
// cuts it: the triangles taken out (0: untouched). Then kept(): its corners; tris(), ntris(): its index; out(k, p): attribute k
EX(cut) int cut() {
  const i32* ix = C.idx; int removed = 0;
  for (int t = 0; t < C.nt; t++) { int a = ix[t * 3], b = ix[t * 3 + 1], c = ix[t * 3 + 2]; if (!C.near[t]) put3(a, b, c); else removed += tri(a, b, c, 0); }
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
EX(taken) double* taken(int k) { Attr& A = C.at[k]; const int s = A.s; double* o = anew<double>(C.m * s); for (int i = 0; i < C.count; i++) if (C.map[i] >= 0) for (int j = 0; j < s; j++) o[C.map[i] * s + j] = A.d[i * s + j]; return o; }

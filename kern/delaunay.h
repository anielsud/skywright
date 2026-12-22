// The Delaunay triangulation the layout's chunks are meshed with, its fixed edges after: vendor/layout/delaunator.js and
// constrainautor.mjs step for step (the same triangles in the same order), the exact signs of their robust predicates.
#pragma once
#include "mem.h"

// ---- exact signs (Shewchuk): a filter, then sums of doubles that don't overlap, zeros left out
static const double EPS = 1.1102230246251565e-16;
static inline void twoSum(double a, double b, double& x, double& y) { x = a + b; double bv = x - a, av = x - bv; y = (a - av) + (b - bv); }
static inline void split(double a, double& h, double& l) { double c = 134217729.0 * a; h = c - (c - a); l = a - h; }
static inline void twoMul(double a, double b, double& x, double& y) { x = a * b; double ah, al, bh, bl; split(a, ah, al); split(b, bh, bl); y = al * bl - (((x - ah * bh) - al * bh) - ah * bl); }
// e + b into h (h may be e); its length
static int grow(const double* e, int n, double b, double* h) { double q = b; int k = 0; for (int i = 0; i < n; i++) { double s, r; twoSum(q, e[i], s, r); q = s; if (r != 0) h[k++] = r; } if (q != 0 || !k) h[k++] = q; return k; }
struct Exp { double* p; int n; };
static Exp eAdd(Exp a, Exp b, double s = 1) { double* h = anew<double>(a.n + b.n + 1); for (int i = 0; i < a.n; i++) h[i] = a.p[i]; int n = a.n; for (int i = 0; i < b.n; i++) n = grow(h, n, s * b.p[i], h); return {h, n}; }
static Exp eMul(Exp a, Exp b) { double* h = anew<double>(2 * a.n * b.n + 1); int n = 0; for (int i = 0; i < a.n; i++) for (int j = 0; j < b.n; j++) { double x, y; twoMul(a.p[i], b.p[j], x, y); if (y != 0) n = grow(h, n, y, h); n = grow(h, n, x, h); } if (!n) h[n++] = 0; return {h, n}; }
static Exp eDiff(double a, double b) { double x, y; twoSum(a, -b, x, y); double* h = anew<double>(2); int n = 0; if (y != 0) h[n++] = y; h[n++] = x; return {h, n}; }
static inline double top(Exp e) { return e.p[e.n - 1]; } // (the largest part: the sum's sign)
struct ArenaMark { Slab* s; u32 at, end; ArenaMark() : s(aCur), at(aAt), end(aEnd) {} ~ArenaMark() { if (s) { aCur = s; aAt = at; aEnd = end; } else if (aFirst) aOpen(aFirst); } }; // (what's taken after it given back)
static __attribute__((noinline)) double orientEx(double ax, double ay, double bx, double by, double cx, double cy) { ArenaMark m; return top(eAdd(eMul(eDiff(ay, cy), eDiff(bx, cx)), eMul(eDiff(ax, cx), eDiff(by, cy)), -1)); }
static inline double orient(double ax, double ay, double bx, double by, double cx, double cy) {
  double l = (ay - cy) * (bx - cx), r = (ax - cx) * (by - cy), d = l - r; if (ab(d) >= (3 + 16 * EPS) * EPS * ab(l + r)) return d; return orientEx(ax, ay, bx, by, cx, cy); }
static __attribute__((noinline)) double inCircleEx(double ax, double ay, double bx, double by, double cx, double cy, double dx, double dy) {
  ArenaMark m; Exp A = eDiff(ax, dx), a = eDiff(ay, dy), B = eDiff(bx, dx), b = eDiff(by, dy), C = eDiff(cx, dx), c = eDiff(cy, dy);
  auto part = [](Exp P, Exp p, Exp Q, Exp q, Exp R, Exp r) { return eMul(eAdd(eMul(Q, r), eMul(R, q), -1), eAdd(eMul(P, P), eMul(p, p))); };
  return top(eAdd(eAdd(part(A, a, B, b, C, c), part(B, b, C, c, A, a)), part(C, c, A, a, B, b)));
}
static inline double inCircle(double ax, double ay, double bx, double by, double cx, double cy, double dx, double dy) {
  double adx = ax - dx, bdx = bx - dx, cdx = cx - dx, ady = ay - dy, bdy = by - dy, cdy = cy - dy, p = bdx * cdy, q = cdx * bdy, al = adx * adx + ady * ady, r = cdx * ady, s = adx * cdy, bl = bdx * bdx + bdy * bdy, t = adx * bdy, u = bdx * ady, cl = cdx * cdx + cdy * cdy;
  double det = al * (p - q) + bl * (r - s) + cl * (t - u), e = (10 + 96 * EPS) * EPS * ((ab(p) + ab(q)) * al + (ab(r) + ab(s)) * bl + (ab(t) + ab(u)) * cl); if (det > e || -det > e) return det; return inCircleEx(ax, ay, bx, by, cx, cy, dx, dy);
}

// ---- the triangulation (delaunator.js), then edges fixed in it (constrainautor.mjs). q: n points, x and y each
struct Tri {
  const double* q; int n; i32 *T, *H; int len = 0; // (T: each triangle's corners; H: the edge across, -1 none)
  i32 *hp, *hn, *ht, *hh; int hs, h0; double cx, cy; i32 st[512];
  u32* vm; u8 *flip, *con, *rim; Vec<i32> list;
  static inline double d2(double ax, double ay, double bx, double by) { double x = ax - bx, y = ay - by; return x * x + y * y; }
  int key(double x, double y) const { double dx = x - cx, dy = y - cy, p = dx / (ab(dx) + ab(dy)); double a = (dy > 0 ? 3 - p : 1 + p) / 4, k = fl(a * hs); return k == k ? (int)k % hs : 0; }
  inline void link(int a, int b) { H[a] = b; if (b != -1) H[b] = a; }
  int add(int a, int b, int c, int x, int y, int z) { int t = len; T[t] = a; T[t + 1] = b; T[t + 2] = c; link(t, x); link(t + 1, y); link(t + 2, z); len += 3; return t; }
  int legal(int a) { int i = 0, ar = 0;
    for (;;) { const int b = H[a], a0 = a - a % 3; ar = a0 + (a + 2) % 3; if (b == -1) { if (!i) break; a = st[--i]; continue; }
      const int b0 = b - b % 3, al = a0 + (a + 1) % 3, bl = b0 + (b + 2) % 3, p0 = T[ar], pr = T[a], pl = T[al], p1 = T[bl];
      const double px = q[2 * p1], py = q[2 * p1 + 1], dx = q[2 * p0] - px, dy = q[2 * p0 + 1] - py, ex = q[2 * pr] - px, ey = q[2 * pr + 1] - py, fx = q[2 * pl] - px, fy = q[2 * pl + 1] - py, ap = dx * dx + dy * dy, bp = ex * ex + ey * ey, cp = fx * fx + fy * fy;
      if (dx * (ey * cp - bp * fy) - dy * (ex * cp - bp * fx) + ap * (ex * fy - ey * fx) < 0) {
        T[a] = p1; T[b] = p0; const int hbl = H[bl]; if (hbl == -1) { int e = h0; do { if (ht[e] == bl) { ht[e] = a; break; } e = hp[e]; } while (e != h0); }
        link(a, hbl); link(b, H[ar]); link(ar, bl); if (i < 512) st[i++] = b0 + (b + 1) % 3;
      } else { if (!i) break; a = st[--i]; } }
    return ar; }
  static void qsort(i32* ids, const double* d, int l, int r) {
    if (r - l <= 20) { for (int i = l + 1; i <= r; i++) { i32 t = ids[i]; double td = d[t]; int j = i - 1; while (j >= l && d[ids[j]] > td) { ids[j + 1] = ids[j]; j--; } ids[j + 1] = t; } return; }
    auto sw = [&](int a, int b) { i32 t = ids[a]; ids[a] = ids[b]; ids[b] = t; }; int m = (l + r) >> 1, i = l + 1, j = r; sw(m, i); if (d[ids[l]] > d[ids[r]]) sw(l, r); if (d[ids[i]] > d[ids[r]]) sw(i, r); if (d[ids[l]] > d[ids[i]]) sw(l, i);
    i32 t = ids[i]; double td = d[t]; for (;;) { do i++; while (d[ids[i]] < td); do j--; while (d[ids[j]] > td); if (j < i) break; sw(i, j); } ids[l + 1] = ids[j]; ids[j] = t;
    if (r - i + 1 >= j - l) { qsort(ids, d, i, r); qsort(ids, d, l, j - 1); } else { qsort(ids, d, l, j - 1); qsort(ids, d, i, r); } }
  // false: no triangle (all on a line)
  bool make(const double* pts, int count) {
    q = pts; n = count; int mt = 2 * n - 5 > 0 ? 2 * n - 5 : 0; T = anew<i32>(mt * 3 + 3); H = anew<i32>(mt * 3 + 3); len = 0; if (n < 3) return false; hs = (int)__builtin_ceil(sq(n)); hp = azero<i32>(n); hn = azero<i32>(n); ht = azero<i32>(n); hh = anew<i32>(hs); i32* ids = anew<i32>(n); double* D = anew<double>(n);
    double x0 = INF, y0 = INF, x1 = -INF, y1 = -INF; for (int i = 0; i < n; i++) { double x = q[2 * i], y = q[2 * i + 1]; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; ids[i] = i; }
    double mx = (x0 + x1) / 2, my = (y0 + y1) / 2, md = INF; int i0 = 0, i1 = 0, i2 = 0; for (int i = 0; i < n; i++) { double d = d2(mx, my, q[2 * i], q[2 * i + 1]); if (d < md) { i0 = i; md = d; } }
    double ax = q[2 * i0], ay = q[2 * i0 + 1]; md = INF; for (int i = 0; i < n; i++) { if (i == i0) continue; double d = d2(ax, ay, q[2 * i], q[2 * i + 1]); if (d < md && d > 0) { i1 = i; md = d; } }
    double bx = q[2 * i1], by = q[2 * i1 + 1], mr = INF;
    for (int i = 0; i < n; i++) { if (i == i0 || i == i1) continue; double dx = bx - ax, dy = by - ay, ex = q[2 * i] - ax, ey = q[2 * i + 1] - ay, bl = dx * dx + dy * dy, cl = ex * ex + ey * ey, d = 0.5 / (dx * ey - dy * ex), x = (ey * bl - dy * cl) * d, y = (dx * cl - ex * bl) * d, r = x * x + y * y; if (r < mr) { i2 = i; mr = r; } }
    if (mr == INF) return false; double ex = q[2 * i2], ey = q[2 * i2 + 1];
    if (orient(ax, ay, bx, by, ex, ey) < 0) { int i = i1; double x = bx, y = by; i1 = i2; bx = ex; by = ey; i2 = i; ex = x; ey = y; }
    { double dx = bx - ax, dy = by - ay, fx = ex - ax, fy = ey - ay, bl = dx * dx + dy * dy, cl = fx * fx + fy * fy, d = 0.5 / (dx * fy - dy * fx); cx = ax + (fy * bl - dy * cl) * d; cy = ay + (dx * cl - fx * bl) * d; }
    for (int i = 0; i < n; i++) D[i] = d2(q[2 * i], q[2 * i + 1], cx, cy); qsort(ids, D, 0, n - 1);
    h0 = i0; hn[i0] = hp[i2] = i1; hn[i1] = hp[i0] = i2; hn[i2] = hp[i1] = i0; ht[i0] = 0; ht[i1] = 1; ht[i2] = 2; for (int i = 0; i < hs; i++) hh[i] = -1; hh[key(ax, ay)] = i0; hh[key(bx, by)] = i1; hh[key(ex, ey)] = i2; add(i0, i1, i2, -1, -1, -1);
    double xp = 0, yp = 0;
    for (int k = 0; k < n; k++) { const int i = ids[k]; const double x = q[2 * i], y = q[2 * i + 1]; if (k > 0 && ab(x - xp) <= 2 * EPS && ab(y - yp) <= 2 * EPS) continue; xp = x; yp = y; if (i == i0 || i == i1 || i == i2) continue;
      int s = 0; for (int j = 0, ky = key(x, y); j < hs; j++) { s = hh[(ky + j) % hs]; if (s != -1 && s != hn[s]) break; }
      s = hp[s]; int e = s, w; while (w = hn[e], orient(x, y, q[2 * e], q[2 * e + 1], q[2 * w], q[2 * w + 1]) >= 0) { e = w; if (e == s) { e = -1; break; } } if (e == -1) continue;
      int t = add(e, i, hn[e], -1, -1, ht[e]); ht[i] = legal(t + 2); ht[e] = t; int m = hn[e];
      while (w = hn[m], orient(x, y, q[2 * m], q[2 * m + 1], q[2 * w], q[2 * w + 1]) < 0) { t = add(m, i, w, ht[i], -1, ht[m]); ht[i] = legal(t + 2); hn[m] = m; m = w; }
      if (e == s) while (w = hp[e], orient(x, y, q[2 * w], q[2 * w + 1], q[2 * e], q[2 * e + 1]) < 0) { t = add(w, i, e, -1, ht[e], ht[w]); legal(t + 2); ht[w] = t; hn[e] = e; e = w; }
      h0 = hp[i] = e; hn[e] = hp[m] = i; hn[i] = m; hh[key(x, y)] = i; hh[key(q[2 * e], q[2 * e + 1])] = e; }
    return true; }

  // ---- fixed edges
  static inline int nx(int e) { return e % 3 == 2 ? e - 2 : e + 1; }
  static inline int pv(int e) { return e % 3 == 0 ? e + 2 : e - 1; }
  void conInit() { vm = anew<u32>(n); memset(vm, 0xff, n * 4); flip = azero<u8>(len + 1); con = azero<u8>(len + 1); list = {}; rim = azero<u8>(n + 1); for (int e = 0; e < len; e++) if (H[e] == -1) rim[T[e]] = rim[T[nx(e)]] = 1; for (int e = 0; e < len; e++) if (vm[T[e]] == 0xffffffffu) vert(e); }
  // (a point's last edge in, going round it from s: all the way round but where it's on the outside (rim, which no swap changes))
  void vert(int s) { if (!rim[T[s]]) { vm[T[s]] = H[s]; return; } int in = pv(s), a = H[in]; while (a != -1 && a != s) { in = pv(a); a = H[in]; } vm[T[s]] = in; }
  bool cross(int p1, int p2, int p3, int p4) const { if (p1 == p3 || p1 == p4 || p2 == p3 || p2 == p4) return false;
    const double ax = q[2 * p1], ay = q[2 * p1 + 1], bx = q[2 * p2], by = q[2 * p2 + 1], cx = q[2 * p3], cy = q[2 * p3 + 1], dx = q[2 * p4], dy = q[2 * p4 + 1];
    double a = orient(ax, ay, cx, cy, dx, dy), b = orient(bx, by, cx, cy, dx, dy); if ((a > 0 && b > 0) || (a < 0 && b < 0)) return false; double c = orient(cx, cy, ax, ay, bx, by), d = orient(dx, dy, ax, ay, bx, by); if ((c > 0 && d > 0) || (c < 0 && d < 0)) return false;
    if (a == 0 && b == 0 && c == 0 && d == 0) return !(hi(cx, dx) < lo(ax, bx) || hi(ax, bx) < lo(cx, dx) || hi(cy, dy) < lo(ay, by) || hi(ay, by) < lo(cy, dy)); return true; }
  bool onLine(int a, int b, int p) const { return orient(q[2 * a], q[2 * a + 1], q[2 * b], q[2 * b + 1], q[2 * p], q[2 * p + 1]) == 0; }
  void fAdd(int e) { if (!flip[e]) { flip[e] = 1; list.push(e); } }
  bool fSet(int e, bool v) { if (v && !flip[e]) list.push(e); flip[e] = v; return v; }
  void mark(int e) { if (con[e]) return; int a = H[e]; if (a != -1) { fAdd(e); fAdd(a); } }
  void protect(int e) { int a = H[e]; flip[e] = 0; con[e] = 1; if (a != -1) { flip[a] = 0; con[a] = 1; } }
  bool swap(int e) { const int a = H[e], bot = pv(e), lf = nx(e), tp = pv(a), rg = nx(a), aB = H[bot], aT = H[tp]; if (con[e]) return false;
    T[e] = T[tp]; H[e] = aT; if (!fSet(e, flip[tp])) con[e] = con[tp]; if (aT != -1) H[aT] = e; H[bot] = tp; T[a] = T[bot]; H[a] = aB; if (!fSet(a, flip[bot])) con[a] = con[bot]; if (aB != -1) H[aB] = a; H[tp] = bot;
    mark(e); mark(lf); mark(a); mark(rg); fAdd(bot); con[bot] = 0; fAdd(tp); con[tp] = 0; vert(e); vert(lf); vert(a); vert(rg); return true; }
  // the edge between two points fixed; false where it can't be (constrainOne's errors: as far as it got, as there)
  bool fix(int s1, int s2) {
    if (vm[s1] == 0xffffffffu) return false; const int start = vm[s1]; int e = start;
    do { const int p4 = T[e], nt = nx(e); if (p4 == s2) { protect(e); return true; } const int op = pv(e), p3 = T[op]; if (p3 == s2) { protect(nt); return true; } if (cross(s1, s2, p3, p4)) { e = op; break; } e = H[nt]; } while (e != -1 && e != start);
    int ce = e, re = -1;
    while (e != -1) { const int a = H[e]; if (a == -1) return false; const int bot = pv(e), tp = pv(a), rg = nx(a); if (con[e] || onLine(s1, s2, T[e]) || onLine(s1, s2, T[a])) return false;
      if (!cross(T[e], T[a], T[bot], T[tp])) { if (re == -1) re = e; if (T[tp] == s2) { if (e == re) return false; e = re; re = -1; continue; }
        if (cross(s1, s2, T[tp], T[a])) e = tp; else if (cross(s1, s2, T[rg], T[tp])) e = rg; else if (re == e) return false; continue; }
      swap(e); if (cross(s1, s2, T[bot], T[tp])) { if (re == -1) re = bot; if (re == bot) return false; }
      if (T[tp] == s2) { ce = tp; e = re; re = -1; } else if (cross(s1, s2, T[rg], T[tp])) e = rg; }
    if (ce == -1) { flip[0] = 0; con[0] = 1; } else protect(ce); // (no edge on: the JavaScript marks edge 0 (a bit at no index); kept, so the same triangles take the same kinds)
    int k; do { k = 0; for (int i = 0; i < list.n; i++) { const int f = list[i]; if (!flip[f]) continue; flip[f] = 0; const int a = H[f]; if (a == -1) continue; flip[a] = 0;
        const int p1 = T[pv(f)], p2 = T[f], p3 = T[nx(f)], p = T[pv(a)]; if (inCircle(q[2 * p1], q[2 * p1 + 1], q[2 * p2], q[2 * p2 + 1], q[2 * p3], q[2 * p3 + 1], q[2 * p], q[2 * p + 1]) < 0) { if (!swap(f)) return false; k++; } } list.n = 0; } while (k > 0);
    return true; }
};

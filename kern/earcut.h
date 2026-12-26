// A polygon without holes cut into triangles: earcut 2.2.4 (src/math3.js triangulateShape), without its z-order hash (only for
// more than 80 points: the same rule, looked for faster).
#pragma once
#include "mem.h"
struct Ear {
  struct Nd { int i, prev, next; double x, y; };
  Vec<Nd> N; Vec<i32> T; void clear() { N = {}; T = {}; }
  Nd& at(int k) { return N.p[k]; }
  double area(int p, int q, int r) { const Nd &P = at(p), &Q = at(q), &R = at(r); return (Q.y - P.y) * (R.x - Q.x) - (Q.x - P.x) * (R.y - Q.y); }
  bool eq(int a, int b) { return at(a).x == at(b).x && at(a).y == at(b).y; }
  int insert(int i, double x, double y, int last) { const int k = N.n; Nd n = {i, k, k, x, y}; N.push(n); if (last >= 0) { at(k).next = at(last).next; at(k).prev = last; at(at(last).next).prev = k; at(last).next = k; } return k; }
  void remove(int p) { at(at(p).next).prev = at(p).prev; at(at(p).prev).next = at(p).next; }
  int filter(int start, int end = -1) { if (start < 0) return start; if (end < 0) end = start; int p = start; bool again;
    do { again = false; if (eq(p, at(p).next) || area(at(p).prev, p, at(p).next) == 0) { remove(p); p = end = at(p).prev; if (p == at(p).next) break; again = true; } else p = at(p).next; } while (again || p != end); return end; }
  static bool inTri(double ax, double ay, double bx, double by, double cx, double cy, double px, double py) { return (cx - px) * (ay - py) >= (ax - px) * (cy - py) && (ax - px) * (by - py) >= (bx - px) * (ay - py) && (bx - px) * (cy - py) >= (cx - px) * (by - py); }
  bool isEar(int e) { const int a = at(e).prev, c = at(e).next; if (area(a, e, c) >= 0) return false; const double ax = at(a).x, ay = at(a).y, bx = at(e).x, by = at(e).y, cx = at(c).x, cy = at(c).y, x0 = lo(ax, lo(bx, cx)), y0 = lo(ay, lo(by, cy)), x1 = hi(ax, hi(bx, cx)), y1 = hi(ay, hi(by, cy));
    for (int p = at(c).next; p != a; p = at(p).next) { const Nd& P = at(p); if (P.x >= x0 && P.x <= x1 && P.y >= y0 && P.y <= y1 && inTri(ax, ay, bx, by, cx, cy, P.x, P.y) && area(P.prev, p, P.next) >= 0) return false; } return true; }
  static int sg(double v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }
  bool on(int p, int q, int r) { const Nd &P = at(p), &Q = at(q), &R = at(r); return Q.x <= hi(P.x, R.x) && Q.x >= lo(P.x, R.x) && Q.y <= hi(P.y, R.y) && Q.y >= lo(P.y, R.y); }
  bool cross(int p1, int q1, int p2, int q2) { const int a = sg(area(p1, q1, p2)), b = sg(area(p1, q1, q2)), c = sg(area(p2, q2, p1)), d = sg(area(p2, q2, q1)); if (a != b && c != d) return true; return (!a && on(p1, p2, q1)) || (!b && on(p1, q2, q1)) || (!c && on(p2, p1, q2)) || (!d && on(p2, q1, q2)); }
  bool inside(int a, int b) { const int p = at(a).prev, n = at(a).next; return area(p, a, n) < 0 ? area(a, b, n) >= 0 && area(a, p, b) >= 0 : area(a, b, p) < 0 || area(a, n, b) < 0; }
  bool crossesAny(int a, int b) { const int ia = at(a).i, ib = at(b).i; int p = a; do { const int n = at(p).next, i = at(p).i, j = at(n).i; if (i != ia && j != ia && i != ib && j != ib && cross(p, n, a, b)) return true; p = n; } while (p != a); return false; }
  bool middle(int a, int b) { int p = a; bool in = false; const double px = (at(a).x + at(b).x) / 2, py = (at(a).y + at(b).y) / 2; do { const Nd &P = at(p), &Q = at(P.next); if ((P.y > py) != (Q.y > py) && Q.y != P.y && px < (Q.x - P.x) * (py - P.y) / (Q.y - P.y) + P.x) in = !in; p = P.next; } while (p != a); return in; }
  bool diagonal(int a, int b) { const int an = at(a).next, ap = at(a).prev, bp = at(b).prev; return at(an).i != at(b).i && at(ap).i != at(b).i && !crossesAny(a, b) && ((inside(a, b) && inside(b, a) && middle(a, b) && (area(ap, a, bp) != 0 || area(a, bp, b) != 0)) || (eq(a, b) && area(ap, a, an) > 0 && area(bp, b, at(b).next) > 0)); }
  int split(int a, int b) { const int a2 = N.n; N.push(at(a)); const int b2 = N.n; N.push(at(b)); const int an = at(a).next, bp = at(b).prev; at(a).next = b; at(b).prev = a; at(a2).next = an; at(an).prev = a2; at(b2).next = a2; at(a2).prev = b2; at(bp).next = b2; at(b2).prev = bp; return b2; }
  void tri(int a, int b, int c) { T.push(at(a).i); T.push(at(b).i); T.push(at(c).i); }
  int cure(int start) { int p = start; do { const int a = at(p).prev, n = at(p).next, b = at(n).next; if (!eq(a, b) && cross(a, p, n, b) && inside(a, b) && inside(b, a)) { tri(a, p, b); remove(p); remove(at(p).next); p = start = b; } p = at(p).next; } while (p != start); return filter(p); }
  void link(int ear, int pass) { if (ear < 0) return; int stop = ear;
    while (at(ear).prev != at(ear).next) { const int prev = at(ear).prev, next = at(ear).next; if (isEar(ear)) { tri(prev, ear, next); remove(ear); ear = stop = at(next).next; continue; } ear = next;
      if (ear == stop) { if (!pass) link(filter(ear), 1); else if (pass == 1) link(cure(filter(ear)), 2); else splitAll(ear); break; } } }
  void splitAll(int start) { int a = start; do { for (int b = at(at(a).next).next; b != at(a).prev; b = at(b).next) if (at(a).i != at(b).i && diagonal(a, b)) { int c = split(a, b); a = filter(a, at(a).next); c = filter(c, at(c).next); link(a, 0); link(c, 0); return; } a = at(a).next; } while (a != start); }
  // n points (x, y pairs) -> T, three of their numbers a triangle
  void run(const double* P, int n) { N.n = T.n = 0; if (n > 2 && P[0] == P[n * 2 - 2] && P[1] == P[n * 2 - 1]) n--; double s = 0; for (int i = 0, j = n - 1; i < n; j = i++) s += (P[j * 2] - P[i * 2]) * (P[i * 2 + 1] + P[j * 2 + 1]); int last = -1;
    if (s > 0) for (int i = 0; i < n; i++) last = insert(i, P[i * 2], P[i * 2 + 1], last); else for (int i = n - 1; i >= 0; i--) last = insert(i, P[i * 2], P[i * 2 + 1], last);
    if (last >= 0 && eq(last, at(last).next)) { remove(last); last = at(last).next; } if (last < 0 || at(last).next == at(last).prev) return; link(last, 0); }
};

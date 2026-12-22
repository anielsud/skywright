// A polygon with holes cut into triangles, for the city's roofs and the lakes (paint.cpp).
#pragma once
#include "cityNum.h"

// ---- earcut 2.2.4 (math3.js triangulateShape): the triangles of rings (the outer one first), flat, into tr
struct Nd { int i; double x, y; Nd *prev, *next, *pz, *nz; int z; bool st; };
static Nd* node(int i, double x, double y) { Nd* p = mk0<Nd>(T, 1); p->i = i; p->x = x; p->y = y; return p; }
static Nd* insNode(int i, Pt q, Nd* last) { Nd* p = node(i, q.x, q.z); if (!last) p->prev = p->next = p; else { p->next = last->next; p->prev = last; last->next->prev = p; last->next = p; } return p; }
static void rmNode(Nd* p) { p->next->prev = p->prev; p->prev->next = p->next; if (p->pz) p->pz->nz = p->nz; if (p->nz) p->nz->pz = p->pz; }
SI double ar3(Nd* p, Nd* q, Nd* r) { return (q->y - p->y) * (r->x - q->x) - (q->x - p->x) * (r->y - q->y); }
SI bool eqN(Nd* a, Nd* b) { return a->x == b->x && a->y == b->y; }
SI bool inTri(double ax, double ay, double bx, double by, double cx, double cy, double px, double py) { return (cx - px) * (ay - py) >= (ax - px) * (cy - py) && (ax - px) * (by - py) >= (bx - px) * (ay - py) && (bx - px) * (cy - py) >= (cx - px) * (by - py); }
static Nd* linked(const Pt* D, int s, int e, bool cw) {
  double sum = 0; for (int i = s, j = e - 1; i < e; j = i++) sum += (D[j].x - D[i].x) * (D[i].z + D[j].z); Nd* last = 0;
  if (cw == (sum > 0)) for (int i = s; i < e; i++) last = insNode(i, D[i], last); else for (int i = e - 1; i >= s; i--) last = insNode(i, D[i], last);
  if (last && eqN(last, last->next)) { rmNode(last); last = last->next; } return last;
}
static Nd* filterPts(Nd* s, Nd* e = 0) { if (!s) return s; if (!e) e = s; Nd* p = s; bool again; do { again = false; if (!p->st && (eqN(p, p->next) || ar3(p->prev, p, p->next) == 0)) { rmNode(p); p = e = p->prev; if (p == p->next) break; again = true; } else p = p->next; } while (again || p != e); return e; }
struct EarB { double x, y, inv; };
static int zOrd(double X, double Y, const EarB& B) { int x = ti((X - B.x) * B.inv), y = ti((Y - B.y) * B.inv); x = (x | (x << 8)) & 0x00FF00FF; x = (x | (x << 4)) & 0x0F0F0F0F; x = (x | (x << 2)) & 0x33333333; x = (x | (x << 1)) & 0x55555555; y = (y | (y << 8)) & 0x00FF00FF; y = (y | (y << 4)) & 0x0F0F0F0F; y = (y | (y << 2)) & 0x33333333; y = (y | (y << 1)) & 0x55555555; return x | (y << 1); }
static void indexCurve(Nd* s, const EarB& B) {
  Nd* p = s; do { if (p->z == 0) p->z = zOrd(p->x, p->y, B); p->pz = p->prev; p->nz = p->next; p = p->next; } while (p != s); p->pz->nz = 0; p->pz = 0;
  Nd* list = p; int merges, in = 1; do { p = list; list = 0; Nd* tail = 0; merges = 0; while (p) { merges++; Nd* q = p; int ps = 0; for (int i = 0; i < in; i++) { ps++; q = q->nz; if (!q) break; } int qs = in; while (ps > 0 || (qs > 0 && q)) { Nd* e; if (ps && (!qs || !q || p->z <= q->z)) { e = p; p = p->nz; ps--; } else { e = q; q = q->nz; qs--; } if (tail) tail->nz = e; else list = e; e->pz = tail; tail = e; } p = q; } tail->nz = 0; in *= 2; } while (merges > 1);
}
SI bool inEar(Nd* p, Nd* a, Nd* b, Nd* c, double x0, double y0, double x1, double y1) { return p->x >= x0 && p->x <= x1 && p->y >= y0 && p->y <= y1 && inTri(a->x, a->y, b->x, b->y, c->x, c->y, p->x, p->y) && ar3(p->prev, p, p->next) >= 0; }
static bool isEar(Nd* ear, const EarB& B) {
  Nd *a = ear->prev, *b = ear, *c = ear->next; if (ar3(a, b, c) >= 0) return false; double x0 = lo(lo(a->x, b->x), c->x), y0 = lo(lo(a->y, b->y), c->y), x1 = hi(hi(a->x, b->x), c->x), y1 = hi(hi(a->y, b->y), c->y);
  if (!B.inv) { for (Nd* p = c->next; p != a; p = p->next) if (inEar(p, a, b, c, x0, y0, x1, y1)) return false; return true; }
  int z0 = zOrd(x0, y0, B), z1 = zOrd(x1, y1, B); // (whichever way round they're looked at, the answer is whether any is inside)
  for (Nd* p = ear->pz; p && p->z >= z0; p = p->pz) if (p != a && p != c && inEar(p, a, b, c, x0, y0, x1, y1)) return false;
  for (Nd* n = ear->nz; n && n->z <= z1; n = n->nz) if (n != a && n != c && inEar(n, a, b, c, x0, y0, x1, y1)) return false;
  return true;
}
SI int sgn(double x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }
SI bool onSeg(Nd* p, Nd* q, Nd* r) { return q->x <= hi(p->x, r->x) && q->x >= lo(p->x, r->x) && q->y <= hi(p->y, r->y) && q->y >= lo(p->y, r->y); }
static bool crossN(Nd* p1, Nd* q1, Nd* p2, Nd* q2) { int a = sgn(ar3(p1, q1, p2)), b = sgn(ar3(p1, q1, q2)), c = sgn(ar3(p2, q2, p1)), d = sgn(ar3(p2, q2, q1)); return (a != b && c != d) || (a == 0 && onSeg(p1, p2, q1)) || (b == 0 && onSeg(p1, q2, q1)) || (c == 0 && onSeg(p2, p1, q2)) || (d == 0 && onSeg(p2, q1, q2)); }
static bool locIn(Nd* a, Nd* b) { return ar3(a->prev, a, a->next) < 0 ? ar3(a, b, a->next) >= 0 && ar3(a, a->prev, b) >= 0 : ar3(a, b, a->prev) < 0 || ar3(a, a->next, b) < 0; }
static bool validDiag(Nd* a, Nd* b) {
  if (a->next->i == b->i || a->prev->i == b->i) return false; Nd* p = a; do { if (p->i != a->i && p->next->i != a->i && p->i != b->i && p->next->i != b->i && crossN(p, p->next, a, b)) return false; p = p->next; } while (p != a);
  bool mid = false; { double px = (a->x + b->x) / 2, py = (a->y + b->y) / 2; p = a; do { if ((p->y > py) != (p->next->y > py) && p->next->y != p->y && px < (p->next->x - p->x) * (py - p->y) / (p->next->y - p->y) + p->x) mid = !mid; p = p->next; } while (p != a); }
  return (locIn(a, b) && locIn(b, a) && mid && (ar3(a->prev, a, b->prev) != 0 || ar3(a, b->prev, b) != 0)) || (eqN(a, b) && ar3(a->prev, a, a->next) > 0 && ar3(b->prev, b, b->next) > 0);
}
static Nd* splitPoly(Nd* a, Nd* b) { Nd *a2 = node(a->i, a->x, a->y), *b2 = node(b->i, b->x, b->y), *an = a->next, *bp = b->prev; a->next = b; b->prev = a; a2->next = an; an->prev = a2; b2->next = a2; a2->prev = b2; bp->next = b2; b2->prev = bp; return b2; }
static void earLinked(Nd* ear, Vec<u32>& tr, const EarB& B, int pass) {
  if (!ear) return; if (!pass && B.inv) indexCurve(ear, B); Nd* stop = ear;
  while (ear->prev != ear->next) { Nd *p = ear->prev, *n = ear->next; if (isEar(ear, B)) { tr.push(p->i); tr.push(ear->i); tr.push(n->i); rmNode(ear); ear = stop = n->next; continue; } ear = n; if (ear != stop) continue;
    if (!pass) earLinked(filterPts(ear), tr, B, 1);
    else if (pass == 1) { Nd *s = filterPts(ear), *q = s; do { Nd *a = q->prev, *b = q->next->next; if (!eqN(a, b) && crossN(a, q, q->next, b) && locIn(a, b) && locIn(b, a)) { tr.push(a->i); tr.push(q->i); tr.push(b->i); rmNode(q); rmNode(q->next); q = s = b; } q = q->next; } while (q != s); earLinked(filterPts(q), tr, B, 2); }
    else { Nd* a = ear; do { for (Nd* b = a->next->next; b != a->prev; b = b->next) if (a->i != b->i && validDiag(a, b)) { Nd* c = splitPoly(a, b); a = filterPts(a, a->next); c = filterPts(c, c->next); earLinked(a, tr, B, 0); earLinked(c, tr, B, 0); return; } a = a->next; } while (a != ear); }
    break; }
}
// The outline with the holes joined into it, as arrays in its order (a list's nodes, looked at a hole at a time all the way round,
// were most of a lake's time): what earcut's findHoleBridge, splitPolygon and filterPoints do to it, in their order. F: 1 a hole of
// one point (kept), 2 to be looked at again (what the last join touched: the rest was found good since it last changed)
struct Joined {
  double *X, *Y; int* I; unsigned char* F; int n = 0, left = 0;
  void room(int c) { c += 8; X = mk<double>(T, c); Y = mk<double>(T, c); I = mk<int>(T, c); F = mk<unsigned char>(T, c); }
  void put(int k, int i, double x, double y, int st) { X[k] = x; Y[k] = y; I[k] = i; F[k] = st | 2; left++; }
  void ends() { X[n] = X[0]; Y[n] = Y[0]; }
  int nx(int k) const { return k + 1 < n ? k + 1 : 0; }
  int pv(int k) const { return k ? k - 1 : n - 1; }
  double ar(int p, int q, int r) const { return (Y[q] - Y[p]) * (X[r] - X[q]) - (X[q] - X[p]) * (Y[r] - Y[q]); }
  double arh(int p, int q, double x, double y) const { return (Y[q] - Y[p]) * (x - X[q]) - (X[q] - X[p]) * (y - Y[q]); } // (p, q, the point)
  double ahr(int p, double x, double y, int r) const { return (y - Y[p]) * (X[r] - x) - (x - X[p]) * (Y[r] - y); } // (p, the point, r)
  bool locIn(int a, double x, double y) const { const int p = pv(a), q = nx(a); return ar(p, a, q) < 0 ? ahr(a, x, y, q) >= 0 && arh(a, p, x, y) >= 0 : ahr(a, x, y, p) < 0 || arh(a, q, x, y) < 0; }
  void shift(int from, int to) { const int c = n - from; mv(X + to, X + from, c * 8); mv(Y + to, Y + from, c * 8); mv(I + to, I + from, c * 4); mv(F + to, F + from, c); }
  static void mv(void* d, const void* s, u32 n) { if (n) __builtin_memmove(d, s, n); }
  void look(int k) { if (!(F[k] & 2)) { F[k] |= 2; left++; } }
  void seen(int k) { if (F[k] & 2) { F[k] &= ~2; left--; } }
  bool bad(int k) const { if (F[k] & 1) return false; const int q = nx(k); return (X[k] == X[q] && Y[k] == Y[q]) || ar(pv(k), k, q) == 0; }
  int cut(int k) { int p = pv(k); seen(k); shift(k + 1, k); n--; if (p > k) p--; ends(); look(p); look(nx(p)); return p; } // (k taken out: the one before it)
  // filterPoints(s, its next): the one it ends at. at: a point followed through it (taken out: the one before it, gone)
  int filter(int s, int& at, bool& gone) {
    if (!bad(s)) { seen(s); return nx(s); }
    for (int k = s;;) {
      const int was = k; k = cut(k); if (was < at) at--; else if (was == at) { at = k; gone = true; } if (n == 1) return k;
      int d = k, more = n; bool hit = false; // (once round from k, what's to be looked at)
      while (left && more > 0) { if (!(F[d] & 2)) { while (more >= 8 && d + 8 <= n && !(*(const unsigned long long*)(F + d) & 0x0202020202020202ull)) { d += 8; more -= 8; } if (d >= n) d = 0; if (more <= 0) break; if (!(F[d] & 2)) { d = nx(d); more--; continue; } }
        if (bad(d)) { hit = true; break; } seen(d); d = nx(d); more--; }
      if (!hit) return k; k = d;
    }
  }
  int bridge(double hx, double hy, int o) const { // findHoleBridge from o: -1 none
    int m = -1; double qx = -INF; const v128_t vy = wasm_f64x2_splat(hy);
    for (int part = 0; part < 2; part++) { const int e = part ? o : n; for (int k = part ? 0 : o; k < e; k++) {
      while (k + 2 <= e) { const v128_t a = wasm_v128_load(Y + k), b = wasm_v128_load(Y + k + 1); if (wasm_v128_any_true(wasm_v128_and(wasm_f64x2_le(vy, a), wasm_f64x2_ge(vy, b)))) break; k += 2; } if (k >= e) break;
      if (hy <= Y[k] && hy >= Y[k + 1] && Y[k + 1] != Y[k]) { const double x = X[k] + (hy - Y[k]) * (X[k + 1] - X[k]) / (Y[k + 1] - Y[k]); if (x <= hx && x > qx) { qx = x; m = X[k] < X[k + 1] ? k : nx(k); if (x == hx) return m; } } } }
    if (m < 0) return m; const int stop = m; const double mx = X[m], my = Y[m]; double tm = INF; const v128_t vh = wasm_f64x2_splat(hx), vm = wasm_f64x2_splat(mx);
    for (int part = 0; part < 2; part++) { const int e = part ? stop : n; for (int k = part ? 0 : stop; k < e; k++) {
      while (k + 2 <= e) { const v128_t a = wasm_v128_load(X + k); if (wasm_v128_any_true(wasm_v128_and(wasm_f64x2_gt(vh, a), wasm_f64x2_ge(a, vm)))) break; k += 2; } if (k >= e) break;
      const double x = X[k], y = Y[k]; if (!(hx > x && x >= mx && inTri(hy < my ? hx : qx, hy, mx, my, hy < my ? qx : hx, hy, x, y))) continue;
      const double t = ab(hy - y) / (hx - x); if (locIn(k, hx, hy) && (t < tm || (t == tm && (x > X[m] || (x == X[m] && ar(pv(m), m, pv(k)) < 0 && ar(nx(k), m, nx(m)) < 0))))) { m = k; tm = t; } } }
    return m;
  }
  // the hole h joined in at the point its bridge ends at: the outline's new start
  int join(Nd* h, int o) {
    int b = bridge(h->x, h->y, o); if (b < 0) return o; int k = 0; Nd* p = h; do { k++; p = p->next; } while (p != h);
    shift(b + 1, b + 3 + k); n += k + 2; int w = b + 1; do { put(w++, p->i, p->x, p->y, p->st); p = p->next; } while (p != h); put(w++, h->i, h->x, h->y, 0); put(w, I[b], X[b], Y[b], 0); ends(); look(b); look(nx(w));
    bool gone = false, no = false; int none = -1; filter(w - 1, b, gone); return gone ? b : filter(b, none, no); // (b taken out: earcut's second pass puts it back and takes it out again)
  }
  Nd* list(int o) { Nd *f = 0, *l = 0, *s = 0; for (int k = 0; k < n; k++) { Nd* p = node(I[k], X[k], Y[k]); p->st = F[k] & 1; if (l) { l->next = p; p->prev = l; } else f = p; l = p; if (k == o) s = p; } l->next = f; f->prev = l; return s; }
};
static void earcut(const Pt* D, const int* at, int nr, Vec<u32>& tr) { // (D: the rings' points one after another; at[r]: where ring r starts, at[nr] the end)
  Nd* outer = linked(D, 0, at[1], true); if (!outer || outer->next == outer->prev) return;
  if (nr > 1) { Nd** q = mk<Nd*>(T, nr); int n = 0; for (int r = 1; r < nr; r++) { Nd* l = linked(D, at[r], at[r + 1], false); if (l == l->next) l->st = true; Nd *p = l, *b = l; do { if (p->x < b->x || (p->x == b->x && p->y < b->y)) b = p; p = p->next; } while (p != l); q[n++] = b; }
    sortS(q, n, [](Nd* a, Nd* b) { return a->x < b->x; });
    Joined O; O.room(at[nr] + 2 * n); { Nd* p = outer; do { O.put(O.n++, p->i, p->x, p->y, p->st); p = p->next; } while (p != outer); O.ends(); } int o = 0; for (int i = 0; i < n; i++) o = O.join(q[i], o); outer = O.list(o); }
  EarB B = {0, 0, 0}; if (at[nr] > 80) { double x0 = D[0].x, x1 = x0, y0 = D[0].z, y1 = y0; for (int i = 1; i < at[1]; i++) { x0 = lo(x0, D[i].x); x1 = hi(x1, D[i].x); y0 = lo(y0, D[i].z); y1 = hi(y1, D[i].z); } double s = hi(x1 - x0, y1 - y0); B = {x0, y0, s != 0 ? 32767 / s : 0}; }
  earLinked(outer, tr, B, 0);
}

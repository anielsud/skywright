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
static Nd* holeBridge(Nd* h, Nd* outer) {
  Nd *p = outer, *m = 0; double qx = -INF, hx = h->x, hy = h->y; do { if (hy <= p->y && hy >= p->next->y && p->next->y != p->y) { double x = p->x + (hy - p->y) * (p->next->x - p->x) / (p->next->y - p->y); if (x <= hx && x > qx) { qx = x; m = p->x < p->next->x ? p : p->next; if (x == hx) return m; } } p = p->next; } while (p != outer);
  if (!m) return 0; Nd* stop = m; double mx = m->x, my = m->y, tm = INF; p = m;
  do { if (hx >= p->x && p->x >= mx && hx != p->x && inTri(hy < my ? hx : qx, hy, mx, my, hy < my ? qx : hx, hy, p->x, p->y)) { double t = ab(hy - p->y) / (hx - p->x); if (locIn(p, h) && (t < tm || (t == tm && (p->x > m->x || (p->x == m->x && ar3(m->prev, m, p->prev) < 0 && ar3(p->next, m, m->next) < 0))))) { m = p; tm = t; } } p = p->next; } while (p != stop);
  return m;
}
static void earcut(const Pt* D, const int* at, int nr, Vec<u32>& tr) { // (D: the rings' points one after another; at[r]: where ring r starts, at[nr] the end)
  Nd* outer = linked(D, 0, at[1], true); if (!outer || outer->next == outer->prev) return;
  if (nr > 1) { Nd** q = mk<Nd*>(T, nr); int n = 0; for (int r = 1; r < nr; r++) { Nd* l = linked(D, at[r], at[r + 1], false); if (l == l->next) l->st = true; Nd *p = l, *b = l; do { if (p->x < b->x || (p->x == b->x && p->y < b->y)) b = p; p = p->next; } while (p != l); q[n++] = b; }
    sortS(q, n, [](Nd* a, Nd* b) { return a->x < b->x; }); for (int i = 0; i < n; i++) { Nd* b = holeBridge(q[i], outer); if (!b) continue; Nd* r = splitPoly(b, q[i]); filterPts(r, r->next); outer = filterPts(b, b->next); } }
  EarB B = {0, 0, 0}; if (at[nr] > 80) { double x0 = D[0].x, x1 = x0, y0 = D[0].z, y1 = y0; for (int i = 1; i < at[1]; i++) { x0 = lo(x0, D[i].x); x1 = hi(x1, D[i].x); y0 = lo(y0, D[i].z); y1 = hi(y1, D[i].z); } double s = hi(x1 - x0, y1 - y0); B = {x0, y0, s != 0 ? 32767 / s : 0}; }
  earLinked(outer, tr, B, 0);
}

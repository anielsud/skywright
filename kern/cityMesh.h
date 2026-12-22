// The city's mesh writers: cityBuild.js MeshW (walls, the New mode's wall cut, planar polygons, flat roofs) and FurnK (roof furniture),
// facades.js's program table, math3.js's earcut. The same bytes, straight into the arrays the page draws from.
#pragma once
#include "cityNum.h"

enum { C_APT = 11, C_GLASS = 13, C_METAL = 16, C_SLATE = 19, C_SEAM = 20, C_SHINGLE = 22, C_BRICK = 23, C_CONCRETE = 25, C_GARAGE = 27, C_BRICK_WIN = 31, C_CLAP = 32, C_CLAP_WIN = 33, C_SHOPFRONT = 34, C_PAVERS = 36, C_WIN_TALL = 39,
  C_FRAME = 40, C_LOUVRE = 41, C_SHOP_DOOR = 43, C_RAIL_WOOD = 46, C_RAIL_IRON = 47, C_TRIM = 49, C_RUST = 50, C_RUST_DOOR = 52, C_CLAP_DOOR = 53, C_ROOF_MEMBRANE = 57, C_SHOP3_N = 58, C_LIME = 59, C_LIME_WIN = 60, C_BROWN_WIN = 61, C_ROOF_TAR = 62, C_ROOF_GRAVEL = 63, NCELL = 64 }; // (facades.js C)
static const double PQ = 16, LY0 = 4, LYS = 4;

// ---- facade programs (facades.js Facades): each its 16 options, defaults filled in, null as NaN: [upper, ground, gH, door, door2,
// every, band, bandCell, bandCol, groundCol, shop, metric, doorUp, top, cornice, flood]. The page's, in its order, then the job's own
enum { F_upper, F_ground, F_gH, F_door, F_door2, F_every, F_band, F_bandCell, F_bandCol, F_groundCol, F_shop, F_metric, F_doorUp, F_top, F_cornice, F_flood, FN };
static double facO[256][FN]; static u8 facW[256][16]; static int facN = 0; static bool facFull = false; // (row: id - NCELL)
static const double NUL = __builtin_nan("");
static void facWords(const double* o, u8* D) {
  int up = ti(o[F_upper]); D[0] = up; D[1] = o[F_gH] > 0 ? ti(o[F_ground]) : up; D[2] = o[F_door] < 0 ? 255 : ti(o[F_door]); D[3] = o[F_door2] < 0 ? 255 : ti(o[F_door2]); D[4] = ti(jround(o[F_gH] * 20)); D[5] = ti(jround(o[F_band] * 80)); D[6] = ti(o[F_every]);
  bool bc = o[F_bandCol] == o[F_bandCol], gc = o[F_groundCol] == o[F_groundCol]; D[7] = (o[F_metric] ? 1 : 0) | (o[F_shop] ? 2 : 0) | (gc ? 4 : 0) | (bc ? 8 : 0) | (o[F_cornice] ? 16 : 0) | (o[F_doorUp] ? 32 : 0) | (o[F_flood] ? 64 : 0);
  int b = bc ? ti(o[F_bandCol]) : 0xffffff, g = gc ? ti(o[F_groundCol]) : 0xffffff; D[8] = b >> 16; D[9] = b >> 8; D[10] = b; D[11] = ti(o[F_bandCell]); D[12] = g >> 16; D[13] = g >> 8; D[14] = g; D[15] = o[F_top] < 0 ? up : ti(o[F_top]);
}
NI static int facade(const double* o) {
  for (int i = 0; i < facN; i++) { bool eq = true; for (int k = 0; k < FN && eq; k++) eq = facO[i][k] == o[k] || (o[k] != o[k] && facO[i][k] != facO[i][k]); if (eq) return NCELL + i; }
  if (facN + NCELL >= 256) { facFull = true; return NCELL; } cp_(facO[facN], o, sizeof facO[0]); facWords(o, facW[facN]); return NCELL + facN++;
}
static void facPlain(double* o, int upper) { static const double D[FN] = {0, 0, 0, -1, -1, 0, 0, C_LIME, NUL, NUL, 0, 0, 0, -1, 0, 0}; cp_(o, D, sizeof D); o[F_upper] = o[F_ground] = upper; }
static int floodlit(int id) { double o[FN]; if (id < NCELL) facPlain(o, id); else cp_(o, facO[id - NCELL], sizeof o); o[F_flood] = 1; return facade(o); }
static int leanVar(int kind, int code) { return kind == 0 ? (code == C_LIME ? NCELL : -1) : code == C_LIME ? NCELL + 1 : code == C_METAL ? NCELL + 2 : code == 0 ? NCELL + 3 : -1; } // (LEAN_VAR: 0 corn, 1 band)

// ---- roof furniture (FurnK): one kind's instances
struct Furn {
  u32 n, cap; float *mx, *fl, *ex; u8 *fi, *ca, *cb; Arena* A;
  void init(Arena& a) { n = cap = 0; A = &a; mx = fl = ex = 0; fi = ca = cb = 0; }
  template <class X> void gr(X*& p, u32 c, u32 k) { X* q = mk<X>(*A, c * k); if (n) cp_(q, p, n * k * sizeof(X)); p = q; }
  NI void grow() { u32 c = cap ? cap * 2 : 64; gr(mx, c, 16); gr(fl, c, 1); gr(ex, c, 6); gr(fi, c, 4); gr(ca, c, 3); gr(cb, c, 3); cap = c; }
  NI u32 add(double x, double y, double z, double ux, double uz, double sx, double sy, double sz, double f, int c0, int c1, int seed, double ly, int a, int b, double r, double h) {
    if (n == cap) grow(); u32 i = n++; float *M = mx + i * 16, *X = ex + i * 6; M[0] = ux * sx; M[1] = 0; M[2] = uz * sx; M[3] = M[4] = 0; M[5] = sy; M[6] = M[7] = 0; M[8] = -uz * sz; M[9] = 0; M[10] = ux * sz; M[11] = 0; M[12] = x; M[13] = y; M[14] = z; M[15] = 1;
    u8 *F = fi + i * 4, *p = ca + i * 3, *q = cb + i * 3; F[0] = c0; F[1] = c1; F[2] = seed; F[3] = ti(ly); p[0] = a >> 16; p[1] = a >> 8; p[2] = a; q[0] = b >> 16; q[1] = b >> 8; q[2] = b; fl[i] = f;
    X[0] = x - r; X[1] = y; X[2] = z - r; X[3] = x + r; X[4] = y + h; X[5] = z + r; return i;
  }
};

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
// a ring without holes, at most 80 points, every ear found in earcut's first pass (cityBuild.js earFast); -1: not that easy
static int earFast(Ring R, u32* out) {
  int n = R.n; const Pt* P = R.p; if (n < 3 || n > 80 || (P[n - 1].x == P[0].x && P[n - 1].z == P[0].z)) return -1; double sum = 0; for (int i = 0, j = n - 1; i < n; j = i++) sum += (P[j].x - P[i].x) * (P[i].z + P[j].z);
  u8 nx[80], pv[80]; bool fw = sum > 0; for (int i = 0; i < n; i++) { int a = i + 1 == n ? 0 : i + 1, b = i ? i - 1 : n - 1; nx[i] = fw ? a : b; pv[i] = fw ? b : a; }
  int ear = fw ? n - 1 : 0, m = 0; auto del = [&](int e) { nx[pv[e]] = nx[e]; pv[nx[e]] = pv[e]; }; if (P[ear].x == P[nx[ear]].x && P[ear].z == P[nx[ear]].z) { del(ear); ear = nx[ear]; } if (nx[ear] == pv[ear]) return 0;
  auto ar = [&](int p, int q, int r) { return (P[q].z - P[p].z) * (P[r].x - P[q].x) - (P[q].x - P[p].x) * (P[r].z - P[q].z); };
  for (int stop = ear; pv[ear] != nx[ear];) { int a = pv[ear], b = ear, c = nx[ear]; bool ok = ar(a, b, c) < 0;
    if (ok) { double ax = P[a].x, ay = P[a].z, bx = P[b].x, by = P[b].z, cx = P[c].x, cy = P[c].z, x0 = lo(lo(ax, bx), cx), y0 = lo(lo(ay, by), cy), x1 = hi(hi(ax, bx), cx), y1 = hi(hi(ay, by), cy); for (int k = nx[c]; k != a; k = nx[k]) { double px = P[k].x, py = P[k].z; if (px >= x0 && px <= x1 && py >= y0 && py <= y1 && inTri(ax, ay, bx, by, cx, cy, px, py) && ar(pv[k], k, nx[k]) >= 0) { ok = false; break; } } }
    if (ok) { out[m++] = a; out[m++] = b; out[m++] = c; del(b); ear = stop = nx[c]; continue; } ear = c; if (ear == stop) return -1; }
  return m;
}

// ---- the writer (MeshW)
enum { N_walls, N_trivial, N_cut, N_ground, N_band, N_upper, N_top, N_topPx, N_corn, N_flood, N_mapped, N_bandMould, N_cornMould, N_cornMiss, N_farOwn, N_farFoot, N_farUp, N_farNoGround, N_farByte, NCUT }; // (cutN)
struct Idx { u32 *p, n, cap; };
struct P3 { double x, y, z; };
struct W {
  Arena* A; double cx, cz, yg, top; u32 n, cap; i16* pos; i8* nor; u16* uv; u8 *col, *atl, *sh; Idx L[4], F; Idx* I; int rcur, cr, cg, cb, seed; bool cut, upOnly, far;
  u32 *cutR, nR, cR, *fq, nQ, cQ, farQuads, farVerts; double cutN[NCUT];
  void init(Arena& a, double x, double z, u32 c, bool cutOn) { fill_(this, 0, sizeof *this); A = &a; cx = x; cz = z; cut = cutOn; I = L; grow(c); growI(I, c * 2); }
  template <class X> void gr(X*& p, u32 c, u32 k) { X* q = mk<X>(*A, c * k + 8); if (n) cp_(q, p, n * k * sizeof(X)); p = q; }
  NI void grow(u32 need) { u32 c = cap * 2; if (c < need) c = need; gr(pos, c, 3); gr(nor, c, 3); gr(uv, c, 2); gr(col, c, 3); gr(atl, c, 4); if (cut) { u8* q = mk<u8>(*A, c); if (n) cp_(q, sh, n); fill_(q + n, 255, c - n); sh = q; } cap = c; }
  NI void growI(Idx* q, u32 k) { u32 c = q->cap * 2; if (c < q->n + k) c = q->n + k; if (c < 256) c = 256; if (q->p && A->longer(q->p, q->cap * 4, c * 4)) { q->cap = c; return; } u32* p = mk<u32>(*A, c); if (q->n) cp_(p, q->p, q->n * 4); q->p = p; q->cap = c; }
  SI void push2(Arena& A, u32*& p, u32& n, u32& c, u32 v) { if (n == c) { c = c ? c * 2 : 64; u32* q = mk<u32>(A, c); if (n) cp_(q, p, n * 4); p = q; } p[n++] = v; }
  inline void room(u32 k, u32 m) { if (n + k > cap) grow(n + k); if (I->n + m > I->cap) growI(I, m); }
  void rel(int k) { rcur = k; I = L + k; }
  void color(int h) { cr = (h >> 16) & 255; cg = (h >> 8) & 255; cb = h & 255; }
  inline int lyB(double y) { return ti(cl255((y - yg + LY0) * LYS)); }
  inline void tri(u32 a, u32 b, u32 c) { u32* q = I->p + I->n; q[0] = a; q[1] = b; q[2] = c; I->n += 3; }
  inline void quad(u32 a, u32 b, u32 c, u32 d) { u32* q = I->p + I->n; q[0] = a; q[1] = b; q[2] = c; q[3] = a; q[4] = c; q[5] = d; I->n += 6; }
  // an uncomposed code for what isn't a cut wall (v()'s: roofs, crowns), its flood bit kept
  int plainCell(int cell, u32 at, u32 k) { if ((cut || upOnly) && cell >= NCELL) { const u8* w = facW[cell - NCELL]; cell = w[0]; if (cut) { cutN[N_mapped] += k; if (w[7] & 64) fill_(sh + at, 127, k); } } return cell; }
  NI void farEnd(u32 a, u32* o) {
    u32 need = I->n - a + nQ; if (F.n + need > F.cap) growI(&F, need); u32 *f = F.p, at = a, w = F.n; o[0] = w;
    for (u32 r = 0; r < nR; r += 2) { if (cutR[r] < a) continue; u32 k = cutR[r] - at; if (k) cp_(f + w, I->p + at, k * 4); w += k; at = cutR[r + 1]; }
    if (I->n > at) { cp_(f + w, I->p + at, (I->n - at) * 4); w += I->n - at; } if (nQ) cp_(f + w, fq, nQ * 4); F.n = o[1] = w + nQ; nR = nQ = 0;
  }
  NI void wall(double ax, double az, double bx, double bz, double y0, double y1, double yf, int cell, double bay, double fl, double u0 = 0, double t0 = 0, double t1 = 1) {
    double L = h2(bx - ax, bz - az); if (L < 0.05 || y1 - y0 < 0.05 || (t1 - t0) * L < 0.05) return; if (upOnly && cell >= NCELL) cell = facW[cell - NCELL][0];
    double ux = (bx - ax) / L, uz = (bz - az) / L, nb = hi(1, jround(L / bay)), v0 = (y0 - yf) / fl, v1 = (y1 - yf) / fl, ys = yg + 255 / LYS - LY0 - 4;
    if (y1 > ys + 1 && y0 < ys - 1 && cell >= NCELL && facO[cell - NCELL][F_gH] > 0) { wall(ax, az, bx, bz, y0, ys, yf, cell, bay, fl, u0, t0, t1); wall(ax, az, bx, bz, ys, y1, yf, cell, bay, fl, u0, t0, t1); return; }
    double x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
    i16 px0 = ti(jround((x0 - cx) * PQ)), pz0 = ti(jround((z0 - cz) * PQ)), px1 = ti(jround((x1 - cx) * PQ)), pz1 = ti(jround((z1 - cz) * PQ)), py0 = ti(jround(y0 * PQ)), py1 = ti(jround(y1 * PQ));
    i8 qx = ti(-uz * 127), qz = ti(ux * 127); u16 ha = half(u0 + nb * t0), hb = half(u0 + nb * t1), h0 = half(v0), h1 = half(v1); int l0 = lyB(y0), l1 = lyB(y1);
    Quad q = {{px0, px1}, {pz0, pz1}, {ha, hb}, py0, py1, qx, qz, h0, h1, l0, l1}; if (cut && cell >= NCELL) { cutWall(q, cell); return; } room(4, 6); put4(q, cell, 255);
  }
  struct Quad { i16 x[2], z[2]; u16 u[2]; i16 y0, y1; i8 nx, nz; u16 v0, v1; int l0, l1; };
  // the quad as it is: (x0, y0) (x1, y0) (x1, y1) (x0, y1)
  void put4(const Quad& q, int cell, int s) {
    u32 o = n; i16* P = pos + o * 3; P[0] = q.x[0]; P[1] = q.y0; P[2] = q.z[0]; P[3] = q.x[1]; P[4] = q.y0; P[5] = q.z[1]; P[6] = q.x[1]; P[7] = q.y1; P[8] = q.z[1]; P[9] = q.x[0]; P[10] = q.y1; P[11] = q.z[0];
    i8* N = nor + o * 3; u8* C = col + o * 3; for (int k = 0; k < 12; k += 3) { N[k] = q.nx; N[k + 1] = 0; N[k + 2] = q.nz; C[k] = cr; C[k + 1] = cg; C[k + 2] = cb; }
    u16* U = uv + o * 2; U[0] = q.u[0]; U[1] = q.v0; U[2] = q.u[1]; U[3] = q.v0; U[4] = q.u[1]; U[5] = q.v1; U[6] = q.u[0]; U[7] = q.v1;
    u32 a = (u32)(cell & 255) | (u32)(seed & 255) << 8 | (u32)(ti(top) & 255) << 24, *B = (u32*)(atl + o * 4); B[0] = B[1] = a | (u32)q.l0 << 16; B[2] = B[3] = a | (u32)q.l1 << 16; if (cut) *(u32*)__builtin_assume_aligned(sh + o, 1) = s * 0x01010101u; n = o + 4; quad(o, o + 1, o + 2, o + 3);
  }
  // cityBuild.js cutWall (its comments say what each piece is): a composed wall in pieces of their own code from the foot up
  NI void cutWall(const Quad& Q, int cell) {
    const u8* w = facW[cell - NCELL]; double* N = cutN; N[N_walls]++; const int fl = w[7], up = w[0]; const bool flood = fl & 64; const double gH = w[4] / 20.0, bH = w[5] / 80.0; const int top = ti(this->top) & 255;
    const bool doorUp = (fl & 32) && w[2] < 255, needG = gH > 0 || bH > 0 || doorUp, needT = top > 0.5 && (w[15] != up || (fl & 24)), corn = top > 0.5 && (fl & 16);
    auto sb = [&](int tc = -1, bool cn = false) { int b = flood ? 0 : 128; if (tc < 0) return b; if (cn) { int l = leanVar(0, tc); if (l < 0) N[N_cornMiss]++; else tc = l; } return b + 1 + tc; };
    if (flood) N[N_flood]++; if (!needG && !needT) { room(4, 6); put4(Q, up, sb()); N[N_trivial]++; return; } const double yB = Q.y0, yT = Q.y1, lB = Q.l0, lT = Q.l1; if (yT <= yB) { room(4, 6); put4(Q, up, sb()); return; }
    const double vB = unHalf(Q.v0), vT = unHalf(Q.v1); auto tL = [&](double L) { return lT > lB ? ((L + LY0) * LYS - lB) / (lT - lB) : lB / LYS - LY0 < L ? 1 : 0; }; auto tV = [&](double V) { return vT > vB ? (V - vB) / (vT - vB) : vB >= V ? 0 : 1; }; auto cl = [](double t) { return lo(1, hi(0, t)); };
    const u8 own3[3] = {(u8)cr, (u8)cg, (u8)cb}, *bandC = fl & 8 ? w + 8 : 0; const bool topPiece = needT && bandC;
    const double gE = cl(gH > 0 ? tL(gH) : doorUp ? tV(1) : 0), bE = bH > 0 ? hi(gE, cl(tL(gH + bH))) : gE, tT = topPiece ? hi(bE, cl(tV(top))) : 1, tS = gH > 0 && bH > 0 ? lo(gE, cl(tL(gH - 0.35))) : -1;
    const int upB = !needT ? sb() : topPiece ? sb(corn ? w[15] : -1, corn) : sb(w[15], corn), gpb = far && (upB == sb() || top > hi(1, gH / 3) + 0.15) ? upB : sb(), bandL = flood ? -1 : leanVar(1, w[11]);
    if (bandL >= 0 && bE > gE) N[N_bandMould]++; if (corn) N[N_cornMould]++; if (needT && !topPiece) N[N_topPx]++; if (corn) N[N_corn]++;
    room(28, 48); const u32 p0 = I->n; const double dy = yT - yB, dl = lT - lB, dv = vT - vB;
    // a row: its left and right vertex at height y (t up the quad); vb: the band's own v
    auto row = [&](double y, double t, int code, const u8* cc, int pb, const double* vb, int only = 3) { u32 i = n; const u16 v = half(vb ? lo(0.995, hi(0, (t - vb[0]) / (vb[1] - vb[0]))) : vB + t * dv); const u32 a = (u32)(code & 255) | (u32)(seed & 255) << 8 | (u32)(ti(jround(lB + t * dl)) & 255) << 16 | (vb ? 0 : (u32)top << 24); if (!cc) cc = own3;
      for (int c = 0; c < 2; c++) if (only >> c & 1) { u32 j = n++; i16* P = pos + j * 3; P[0] = Q.x[c]; P[1] = ti(y); P[2] = Q.z[c]; i8* M = nor + j * 3; M[0] = Q.nx; M[1] = 0; M[2] = Q.nz; u8* C = col + j * 3; C[0] = cc[0]; C[1] = cc[1]; C[2] = cc[2]; uv[j * 2] = Q.u[c]; uv[j * 2 + 1] = v; ((u32*)atl)[j] = a; sh[j] = pb; } return i; };
    // a piece: its rows up from the foot, a quad between each two that differ; -> its first and last row, how many quads
    struct Pc { int first, last; u32 i0, i1; }; auto piece = [&](const double* t, int nt, int code, const u8* cc, int pb, const double* vb) { Pc r = {-1, -1, I->n, 0}; double prev = 0; for (int k = 0; k < nt; k++) { double y = jround(yB + t[k] * dy); if (r.first >= 0 && y == prev) continue; int l = row(y, (y - yB) / dy, code, cc, pb, vb); if (r.first >= 0) quad(r.last, r.last + 1, l + 1, l); else r.first = l; r.last = l; prev = y; } r.i1 = I->n; return r; };
    Pc g = {-1, -1, 0, 0}, u = g, tp = g;
    if (gE > 0) { double t[3] = {0, gE, 0}; int k = 2; if (tS > 0 && tS < gE) { t[1] = tS; t[2] = gE; k = 3; } g = piece(t, k, cell, 0, gpb, 0); N[N_ground]++; }
    if (bE > gE) { double t[2] = {gE, bE}; piece(t, 2, w[11], bandC, bandL < 0 ? sb() : 129 + bandL, bandL < 0 ? 0 : t); N[N_band]++; }
    if (tT > bE) { double t[2] = {bE, tT}; u = piece(t, 2, up, 0, upB, 0); N[N_upper]++; }
    if (tT < 1) { double t[2] = {tT, 1}; tp = piece(t, 2, w[15], bandC, corn ? sb(w[15], true) : sb(), 0); N[N_top]++; }
    N[N_cut]++; if (!far) return;
    const bool own = !(u.i1 > u.i0), foot = !own && g.first >= 0 && sh[g.first] == sh[u.last], up0 = !own && g.first < 0 && bE <= 0; const int pb = own ? (needT ? sb(w[15], corn) : sb()) : sh[u.last];
    const u32 l0 = foot ? g.first : up0 ? u.first : row(yB, 0, up, 0, pb, 0); N[own ? N_farOwn : foot ? N_farFoot : up0 ? N_farUp : g.first < 0 ? N_farNoGround : N_farByte]++; u32 r1, l1; if (own) { r1 = row(yT, 1, up, 0, pb, 0, 2); l1 = row(yT, 1, up, 0, pb, 0, 1); } else { l1 = u.last; r1 = l1 + 1; }
    push2(*A, cutR, nR, cR, p0); push2(*A, cutR, nR, cR, I->n); const u32 f[6] = {l0, l0 + 1, r1, l0, r1, l1}; for (int k = 0; k < 6; k++) push2(*A, fq, nQ, cQ, f[k]); if (!own) for (u32 i = tp.i0; i < tp.i1; i++) push2(*A, fq, nQ, cQ, I->p[i]); farQuads++; farVerts += own ? 4 : foot || up0 ? 0 : 2;
  }
  // any planar polygon (counter-clockwise from its front), uv in metres / s from its first point
  NI void poly(const P3* P, int m, int cell, double s = 3) {
    if (m < 3) return; const P3 &a = P[0], &b = P[1], &c = P[m - 1]; double nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y), ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z), nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x), l = h3(nx, ny, nz); if (!l) l = 1; nx /= l; ny /= l; nz /= l;
    double tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z, tl = h3(tx, ty, tz); if (!tl) tl = 1; tx /= tl; ty /= tl; tz /= tl; const double bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    room(m, (m - 2) * 3); u32 o = n; cell = plainCell(cell, o, m); i8 N[3] = {(i8)ti(nx * 127), (i8)ti(ny * 127), (i8)ti(nz * 127)}; const u32 at = (u32)(cell & 255) | (u32)(seed & 255) << 8 | (u32)(ti(top) & 255) << 24;
    for (int k = 0; k < m; k++) { const P3& p = P[k]; u32 i = o + k; double dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z; i16* q = pos + i * 3; q[0] = ti(jround((p.x - cx) * PQ)); q[1] = ti(jround(p.y * PQ)); q[2] = ti(jround((p.z - cz) * PQ)); i8* M = nor + i * 3; M[0] = N[0]; M[1] = N[1]; M[2] = N[2];
      uv[i * 2] = half((dx * tx + dy * ty + dz * tz) / s); uv[i * 2 + 1] = half((dx * bx + dy * by + dz * bz) / s); u8* C = col + i * 3; C[0] = cr; C[1] = cg; C[2] = cb; ((u32*)atl)[i] = at | (u32)lyB(p.y) << 16; }
    n = o + m; for (int k = 1; k < m - 1; k++) tri(o, o + k, o + k + 1);
  }
  // a flat roof over a footprint with holes, at height y, facing up (down: a ceiling)
  NI void roof(Ring P, const Ring* H, int nh, double y, int cell, bool down = false) {
    Mark mk_(T); int m = P.n; for (int h = 0; h < nh; h++) m += H[h].n; const Pt* all = P.p; Vec<u32> tr(T, m * 3 + 12); int k = nh ? -1 : earFast(P, tr.p);
    if (k >= 0) tr.n = k; else {
      if (nh) { Pt* q = mk<Pt>(T, m); int o = 0; cp_(q, P.p, P.n * sizeof(Pt)); o = P.n; for (int h = 0; h < nh; h++) { cp_(q + o, H[h].p, H[h].n * sizeof(Pt)); o += H[h].n; } all = q; }
      Pt* d = mk<Pt>(T, m); int *at = mk<int>(T, nh + 2), o = 0; for (int h = 0; h <= nh; h++) { Ring r = h ? H[h - 1] : P; at[h] = o; if (r.n > 2 && r.p[r.n - 1].x == r.p[0].x && r.p[r.n - 1].z == r.p[0].z) r.n--; cp_(d + o, r.p, r.n * sizeof(Pt)); o += r.n; } at[nh + 1] = o; earcut(d, at, nh + 1, tr); } // (a ring closed on its first point: that one left out, as three does)
    room(m, tr.n); u32 o = n; const i16 py = ti(jround(y * PQ)); const u32 a = (u32)(cell & 255) | (u32)(seed & 255) << 8 | (u32)lyB(y) << 16 | (u32)(ti(top) & 255) << 24; const double ox = P.p[0].x, oz = P.p[0].z;
    for (int j = 0; j < m; j++) { u32 i = o + j; i16* q = pos + i * 3; q[0] = ti(jround((all[j].x - cx) * PQ)); q[1] = py; q[2] = ti(jround((all[j].z - cz) * PQ)); i8* M = nor + i * 3; M[0] = M[2] = 0; M[1] = down ? -127 : 127; uv[i * 2] = half((all[j].x - ox) / 3); uv[i * 2 + 1] = half((all[j].z - oz) / 3); u8* C = col + i * 3; C[0] = cr; C[1] = cg; C[2] = cb; ((u32*)atl)[i] = a; }
    n = o + m; for (u32 t = 0; t < tr.n; t += 3) { u32 A = tr[t], B = tr[t + 1], C = tr[t + 2]; bool u = ((all[B].z - all[A].z) * (all[C].x - all[A].x) - (all[B].x - all[A].x) * (all[C].z - all[A].z) > 0) != down; tri(o + A, o + (u ? B : C), o + (u ? C : B)); }
  }
};

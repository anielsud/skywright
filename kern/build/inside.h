// (in joins.h's wake) What a seat says is round it, and the space of a cockpit or a cabin out of that (src/interior.js, src/obstacles.js say what the shapes are).
#pragma once
namespace build {
struct Shape6 { const double *box, *size, *rot, *plane, *at, *capsule; double r, top, ey, wBelow; int name, below, rows, nparts; const double *row, *parts; }; // (one obstacle; capsule: two points or 0; row: rows of 6 [z, w, h, middle, power, w below], NaN where not said; parts: words)
struct Seat { int node; const double *p, *fitAt, *dims, *stickBase, *collBase, *thrBase, *colBase, *col, *helm; double s, lean, ground, hz0, hip, knee, floor, helmTilt, stickLen, collLen, pedZ, pedY, thrLen, colLen, tilt, qr, toe; int role, ctl, rider, knees, stance, feet, grips;
  bool legs, helmed, fits, controls, harness, adjusts, bounded; const double *pegs, *saddle, *pedZs, *seatZs, *seatYs; int nPegs, nSaddle, nPedZ, nSeatZ, nSeatY; struct Ring { const double* p; int n; } around[24]; int nAround; Shape6* S; int nS; }; // (saddle: rings of 5; bounded: it says what's round it, even if that's nothing)
static bool said(const double* v) { return v[0] == v[0]; }
static const double* rings5(Told& t, int& n) { n = t.i(); if (n <= 0) return 0; double* o = anew<double>(n * 5); for (int i = 0; i < n; i++) { t.there(); memcpy(o + i * 5, t.run(5), 40); } return o; }
static const double* rowsOf(Told& t, int& n) { n = t.i(); if (n < 0) { n = 0; return 0; } double* o = anew<double>(n * 6 + 1); for (int i = 0; i < n; i++) { const int m = t.i(); for (int c = 0; c < 6; c++) o[i * 6 + c] = __builtin_nan(""); for (int c = 0; c < m; c++) { const double x = t.n(); if (c < 6) o[i * 6 + c] = x; } if (!(o[i * 6 + 3] == o[i * 6 + 3])) o[i * 6 + 3] = 0; } return o; }
static const double* points(Told& t, int& n) { n = t.i(); if (n < 0) { n = 0; return 0; } return t.run(n * 3); }
// the seats of a part, in its frame (none: its nose has gone, and they with it)
static Vec<Seat> seatsOf(const Vehicle& V, int k) {
  Vec<Seat> L; const int o = V.P.p[k].first; if (o < 0 || V.P.p[k].seatless) return L; Told t = told(V, o, T_SEATS); if (!t) return L; const int n = t.i();
  for (int i = 0; i < n; i++) { if (!t.there()) continue; Seat s; memset(&s, 0, sizeof s); s.node = o; s.p = t.run(3); s.s = t.n(); s.role = t.i(); s.ctl = t.i(); s.rider = t.i(); s.knees = t.i(); s.stance = t.i(); s.lean = t.n(); s.ground = t.n(); s.hz0 = t.n(); s.pegs = points(t, s.nPegs); if (t.there()) { s.legs = true; s.hip = t.n(); s.knee = t.n(); }
    s.saddle = rings5(t, s.nSaddle); const int na = t.i(); for (int a = 0; a < na; a++) { int m; const double* q = rings5(t, m); if (a < 24) { s.around[a] = {q, m}; s.nAround = a + 1; } }
    if (t.there()) { s.helmed = true; s.helm = t.run(3); s.helmTilt = t.n(); } if (t.there()) { s.fits = true; s.fitAt = t.run(3); s.dims = t.run(4); s.floor = t.n(); s.feet = t.i(); }
    if (t.there()) { s.controls = true; s.stickBase = t.run(3); s.stickLen = t.n(); s.collBase = t.run(3); s.collLen = t.n(); s.pedZ = t.n(); s.pedY = t.n(); s.thrBase = t.run(3); s.thrLen = t.n(); s.colBase = t.run(3); s.colLen = t.n(); s.col = t.run(3); s.tilt = t.n(); s.qr = t.n(); s.toe = t.n(); s.grips = t.i(); }
    s.harness = t.there(); if (t.there()) { s.adjusts = true; s.pedZs = list(t, s.nPedZ); s.seatZs = list(t, s.nSeatZ); s.seatYs = list(t, s.nSeatY); }
    s.nS = t.i(); s.bounded = s.nS >= 0; if (!s.bounded) s.nS = 0; s.S = anew<Shape6>(s.nS + 1);
    for (int a = 0; a < s.nS; a++) { Shape6& q = s.S[a]; memset(&q, 0, sizeof q); if (!t.there()) continue; q.name = t.i(); q.box = t.run(3); q.size = t.run(3); q.rot = t.run(3); q.plane = t.run(3); q.at = t.run(3); int nc; q.capsule = points(t, nc); if (nc < 2) q.capsule = 0; q.r = t.n(); q.row = rowsOf(t, q.rows); q.below = t.i(); q.top = t.n(); q.ey = t.n(); q.wBelow = t.n(); q.nparts = t.i(); if (q.nparts > 0) q.parts = t.run(q.nparts); if (!said(q.box)) q.box = 0; if (!said(q.plane)) q.plane = 0; }
    L.push(s); }
  return L;
}
static void turnXYZ(const double* e, double* q) { const double a = fcos(e[0] / 2), b = fcos(e[1] / 2), d = fcos(e[2] / 2), f = fsin(e[0] / 2), g = fsin(e[1] / 2), h = fsin(e[2] / 2); q[0] = f * b * d + a * g * h; q[1] = a * g * d - f * b * h; q[2] = a * b * h + f * g * d; q[3] = a * b * d - f * g * h; } // (three's Euler XYZ)
// ---- the space inside: kern/interior.h's numbers
static const double CLEAR = 0.006, SLACK = 0.007; // (what lies on its boundary is left alone; a tub's own walls hide what's behind them)
struct Space { Interior I; int wide; bool there; };
static void shapeIn(Vec<double>& D, const Shape6& q, double bottom, double floor) {
  if (q.plane) { const V3 n = unit(V3{q.plane[0], q.plane[1], q.plane[2]}); const double a[6] = {0, 4, n.x, n.y, n.z, n.x * q.at[0] + n.y * q.at[1] + n.z * q.at[2]}; memcpy(D.add(6), a, 48); return; }
  if (q.box) { double t[4]; const double none[3] = {0, 0, 0}; turnXYZ(said(q.rot) ? q.rot : none, t); const Frame M = fig::frameOf(t, {0, 0, 0}); double a[17] = {1, 15, q.box[0], q.box[1], q.box[2], q.size[0] / 2, q.size[1] / 2, q.size[2] / 2}; memcpy(a + 8, &M, 72); memcpy(D.add(17), a, 17 * 8); return; }
  if (!q.row) return; const double INFTY = __builtin_inf(), top = q.top == q.top ? q.top : INFTY; const bool walls = q.below != W_MIRROR; double* d = D.add(12 + q.rows * 6); const double a[12] = {2, (double)(10 + q.rows * 6), q.row[0], q.row[(q.rows - 1) * 6], top, floor == floor ? floor : walls ? bottom : -INFTY, 2, q.ey == q.ey ? q.ey : 2, walls ? 0.0 : 1.0, q.wBelow == q.wBelow ? q.wBelow : 1, top, (double)q.rows}; memcpy(d, a, 96); memcpy(d + 12, q.row, q.rows * 48);
}
static void wellIn(Vec<double>& D, const Prt& p) { double* d = D.add(9 + p.tubs * 9); double x0 = __builtin_inf(), x1 = -x0, z0 = x0, z1 = -x0, y0 = x0; for (int i = 0; i < p.tubs * 3; i++) { const double* q = p.tub + i * 3; x0 = lo(x0, q[0]); x1 = hi(x1, q[0]); z0 = lo(z0, q[2]); z1 = hi(z1, q[2]); if (i >= p.tubs * 2) y0 = lo(y0, q[1]); } const double a[9] = {3, (double)(7 + p.tubs * 9), x0, x1, z0, z1, y0, 3, (double)p.tubs}; memcpy(d, a, 72); memcpy(d + 9, p.tub, p.tubs * 72); }
// part k's, in its own frame; none if it has no such space
static bool spaceOf(const Vehicle& V, int k, Space& s) {
  memset(&s, 0, sizeof s); const Prt& p = V.P.p[k]; const int o = p.first; if (o < 0) return false; const Frame in = undo(frameOf(V.N.p[o].W)); fig::Box b; each(V, o, [&](int i) { const Nod& a = V.N.p[i]; if (mesh(a)) both(b, boxIn(boxOf(V.S.p[a.shape]), fig::of(in, frameOf(a.W)))); }); if (b.a.x > b.b.x) return false;
  Vec<double> D; D.push(0); int regions = 0; const double NONE = __builtin_nan("");
  const auto region = [&](auto fill) { const int at = D.n; D.push(0); const int n = fill(); if (n) { D[at] = n; regions++; } else D.n = at; };
  Told t = told(V, o, T_INTERIOR); const int nd = t ? t.i() : 0;
  if (nd > 0) for (int i = 0; i < nd; i++) { if (!t.there()) continue; Shape6 q; memset(&q, 0, sizeof q); const double none[3] = {NONE, NONE, NONE}; q.rot = none; q.top = q.ey = q.wBelow = NONE; q.below = t.i(); q.row = rowsOf(t, q.rows); q.box = t.run(3); q.size = t.run(3); if (!said(q.box)) q.box = 0; region([&]() { const int n = D.n; shapeIn(D, q, b.a.y, NONE); return D.n > n ? 1 : 0; }); }
  else { const Vec<Seat> L = seatsOf(V, k); for (int i = 0; i < L.n; i++) { const Seat& e = L.p[i]; const bool tub = p.tubs && e.bounded; bool any = tub; for (int a = 0; a < e.nS; a++) if (e.S[a].row) any = true; if (!any) continue; const double floor = tub || !e.fits ? NONE : e.floor;
      region([&]() { int c = 0; for (int a = 0; a < e.nS; a++) { const Shape6& q = e.S[a]; if (tub && q.name == W_TUB) continue; if (!q.row && !q.plane) continue; const int n = D.n; shapeIn(D, q, b.a.y, q.row && q.below != W_MIRROR ? floor : NONE); if (D.n > n) c++; } if (tub) { wellIn(D, p); s.wide = p.tubs; c++; } return c; }); } }
  if (!regions) return false; D[0] = regions; s.I.bx[0] = b.a.x; s.I.bx[1] = b.a.y; s.I.bx[2] = b.a.z; s.I.bx[3] = b.b.x; s.I.bx[4] = b.b.y; s.I.bx[5] = b.b.z; s.I.margin = CLEAR; s.I.slack = SLACK; s.I.d = D.p; s.I.n = D.n; if (s.wide) sectionRoom(s.wide + 2); return s.there = true;
}
}

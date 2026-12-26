// The junctions' plan and shapes (src/junctions.js junctionPlan, junctionShapes, with netCols.js roadsNear before them), in one call over
// the network's columns: the same operations in the same order on doubles, so the same bits (tools/test/netkern.js). What each step is for is
// told there; the names are the same.
#pragma once
#include "net.h"
#include "earcut.h"
static const double J_PI = 3.141592653589793, J_CMAX = 22, J_SPAN = 30, J_WARP = 1.2, J_MIN = 30 * J_PI / 180, J_STRAIGHT = 155 * J_PI / 180, J_VERGE = 1.5; static const int J_RINGS = 3;
struct P3 { double x, z, y; };
typedef Vec<P3> Path;
static inline P3 lerp3(const P3& a, const P3& b, double t) { return {a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, a.y + (b.y - a.y) * t}; }
static inline double dist2(const P3& a, const P3& b) { return hyp2(a.x - b.x, a.z - b.z); }
static inline const P3& last(const Path& p) { return p.p[p.n - 1]; }
struct Arm {
  int k, j, nd, dir, to; double ox, oz, dx, dz, hw, W, lift, len, a, c;
  // (its edges: the rows from the node up to the mouth's segment, then that segment's two ends: each its point, height and right vector; t: the mouth's place in the segment)
  struct Row { double x, z, y, rx, rz; } *row; int nr; double t, fx, fz; P3 L, R;
  static inline P3 pt(const Row& r, double oo) { return {r.x + r.rx * oo, r.z + r.rz * oo, r.y}; }
  P3 mouth(double o) const { const double oo = o * dir; return lerp3(pt(row[nr], oo), pt(row[nr + 1], oo), t); }
  void edge(double o, Path& E) const { E.n = 0; const double oo = o * dir; const P3 m = mouth(o); for (int q = 0; q < nr; q++) { const P3 e = pt(row[q], oo); if (!q || q < nr - 1 || (e.x - m.x) * fx + (e.z - m.z) * fz < -0.01) E.push(e); } E.push(m); }
  Path edge(double o) const { Path E; E.need(nr + 1); edge(o, E); return E; }
};
static double turn(const Arm& A, const Arm& B) { double t = m_atan2(B.dz, B.dx) - m_atan2(A.dz, A.dx); while (t <= 1e-9) t += J_PI * 2; return t; }
static bool cross(const Arm& A, const Arm& B, double oA, double oB, double* o) {
  const double ax = A.dx, az = A.dz, bx = B.dx, bz = B.dz, rx = B.ox - A.ox - oB * -bz - oA * -az, rz = B.oz - A.oz - oB * bx - oA * ax, det = ax * -bz - az * -bx; if (ab(det) < 1e-9) return false;
  o[0] = (rx * -bz - rz * -bx) / det; o[1] = (ax * rz - az * rx) / det; return true;
}
static bool segX(const P3& p0, const P3& p1, const P3& q0, const P3& q1, double* o) {
  const double dx = p1.x - p0.x, dz = p1.z - p0.z, ex = q1.x - q0.x, ez = q1.z - q0.z, den = dx * ez - dz * ex; if (ab(den) < 1e-12) return false;
  const double t = ((q0.x - p0.x) * ez - (q0.z - p0.z) * ex) / den, u = ((q0.x - p0.x) * dz - (q0.z - p0.z) * dx) / den; o[0] = t; o[1] = u; return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
static bool lineX(const P3& p, double dx, double dz, const P3& q, double ex, double ez, double* o) { const double den = dx * ez - dz * ex; if (ab(den) < 1e-9) return false; o[0] = ((q.x - p.x) * ez - (q.z - p.z) * ex) / den; o[1] = ((q.x - p.x) * dz - (q.z - p.z) * dx) / den; return true; }
static P3 walk(const Path& L, double d) { for (int q = 0; q + 1 < L.n; q++) { const double l = dist2(L[q + 1], L[q]); if (d <= l) return lerp3(L[q], L[q + 1], l ? d / l : 0); d -= l; } return last(L); }
static Path dedupe(const Path& P) { Path o; o.need(P.n); for (int i = 0; i < P.n; i++) if (!o.n || dist2(P[i], last(o)) > 0.02) o.push(P[i]); return o; }
static void app(Path& P, const Path& Q, int a = 0) { for (int i = a; i < Q.n; i++) P.push(Q[i]); }
struct Hit { bool on = false; int a = 0, b = 0; double ta = 0, tb = 0; };
static Path corner(const Path& ea0, const Path& eb0, double phi, double r, const Arm& A, const Arm& B) {
  Path ea, eb; { const double L = A.nd != B.nd ? J_SPAN : hi(A.hw, B.hw) * 2; const P3 p = ea0[0], q = eb0[0]; ea.push({p.x - A.dx * L, p.z - A.dz * L, p.y}); app(ea, ea0); eb.push({q.x - B.dx * L, q.z - B.dz * L, q.y}); app(eb, eb0); }
  Hit X; double h[2]; for (int a = 0; a + 1 < ea.n; a++) for (int b = 0; b + 1 < eb.n; b++) if (segX(ea[a], ea[a + 1], eb[b], eb[b + 1], h) && (!X.on || a + h[0] > X.a + X.ta)) X = {true, a, b, h[0], h[1]};
  if (phi >= J_STRAIGHT || phi < J_MIN) r = 0; Path path;
  if (X.on) {
    const P3 ca = lerp3(ea[X.a], ea[X.a + 1], X.ta), cb = lerp3(eb[X.b], eb[X.b + 1], X.tb), pa = {ca.x, ca.z, (ca.y + cb.y) / 2}; for (int q = ea.n - 1; q > X.a; q--) path.push(ea[q]);
    const double T = r > 0 ? r / m_tan(phi / 2) : 0;
    if (T > 0.05) {
      Path bk, on, o; bk.push(pa); for (int q = path.n - 1; q >= 0; q--) bk.push(path[q]); on.push(pa); app(on, eb, X.b + 1); const P3 back = walk(bk, T), fwd = walk(on, T);
      for (int q = 0; q < path.n; q++) if (dist2(path[q], pa) > T + 0.01) o.push(path[q]);
      const int m = (int)hi(2, __builtin_ceil((J_PI - phi) / (J_PI / 4) - 0.05)); for (int q = 0; q <= m; q++) { const double t = (double)q / m, u = 1 - t; o.push({u * u * back.x + 2 * u * t * pa.x + t * t * fwd.x, u * u * back.z + 2 * u * t * pa.z + t * t * fwd.z, u * u * back.y + 2 * u * t * pa.y + t * t * fwd.y}); }
      for (int q = X.b + 1; q < eb.n; q++) if (dist2(eb[q], pa) > T + 0.01) o.push(eb[q]); return dedupe(o);
    }
    path.push(pa); app(path, eb, X.b + 1); return dedupe(path);
  }
  if (phi < J_STRAIGHT && A.nd == B.nd) { path.push(last(ea0)); path.push(last(eb0)); return dedupe(path); }
  for (int q = ea0.n - 1; q >= 0; q--) path.push(ea0[q]);
  if (A.nd == B.nd) { const P3 a0 = ea0[0], b0 = eb0[0]; const double back = hi(A.hw, B.hw) * 3; if (lineX(a0, -A.dx, -A.dz, b0, -B.dx, -B.dz, h) && h[0] > 0 && h[0] < back && h[1] > 0 && h[1] < back) path.push({a0.x - A.dx * h[0], a0.z - A.dz * h[0], (a0.y + b0.y) / 2}); }
  app(path, eb0); return dedupe(path);
}
static bool corner3(const Path& a0, const Path& m_, const Path& b0, const Arm& A, const Arm& B, Path& out) {
  Path ea, eb, em; ea.push({a0[0].x - A.dx * J_SPAN, a0[0].z - A.dz * J_SPAN, a0[0].y}); app(ea, a0); eb.push({b0[0].x - B.dx * J_SPAN, b0[0].z - B.dz * J_SPAN, b0[0].y}); app(eb, b0);
  const P3 m0 = m_[0], m1 = last(m_); double ml = dist2(m1, m0); if (ml == 0) ml = 1; const double ux = (m1.x - m0.x) / ml, uz = (m1.z - m0.z) / ml; em.push({m0.x - ux * J_SPAN, m0.z - uz * J_SPAN, m0.y}); app(em, m_); em.push({m1.x + ux * J_SPAN, m1.z + uz * J_SPAN, m1.y});
  Hit X1, X2; double h[2];
  for (int a = 0; a + 1 < ea.n; a++) for (int b = 0; b + 1 < em.n; b++) if (segX(ea[a], ea[a + 1], em[b], em[b + 1], h) && (!X1.on || a + h[0] > X1.a + X1.ta)) X1 = {true, a, b, h[0], h[1]};
  for (int b = 0; b + 1 < em.n; b++) for (int c = 0; c + 1 < eb.n; c++) if (segX(em[b], em[b + 1], eb[c], eb[c + 1], h) && (!X2.on || c + h[1] > X2.a + X2.ta)) X2 = {true, c, b, h[1], h[0]}; // (a, ta: along eb)
  if (!X1.on || !X2.on || X2.b + X2.tb < X1.b + X1.tb) return false; Path p;
  for (int q = ea.n - 1; q > X1.a; q--) p.push(ea[q]); p.push(lerp3(ea[X1.a], ea[X1.a + 1], X1.ta)); for (int q = X1.b + 1; q <= X2.b; q++) p.push(em[q]); p.push(lerp3(eb[X2.a], eb[X2.a + 1], X2.ta)); app(p, eb, X2.a + 1);
  out = dedupe(p); return true;
}
// (a merging run's side: out(p) = sg * ((p - J) across the run's heading))
struct Lat { double x, z, dx, dz, sg; double operator()(const P3& p) const { const double v = (p.x - x) * -dz + (p.z - z) * dx; return sg < 0 ? -v : v; } };
static Path envelope(const Path* E, int n, const Lat& out) {
  Path env = E[0];
  for (int i = 1; i < n; i++) {
    const Path& e = E[i]; const bool first = out(e[0]) > out(env[0]) + 1e-3; const Path P = first ? e : env, Q = first ? env : e; Hit X; double h[2];
    for (int a = 0; a + 1 < P.n; a++) for (int b = 0; b + 1 < Q.n; b++) if (segX(P[a], P[a + 1], Q[b], Q[b + 1], h) && h[0] + a > 1e-6 && (!X.on || a + h[0] < X.a + X.ta)) X = {true, a, b, h[0], h[1]};
    if (X.on) { Path o; for (int q = 0; q <= X.a; q++) o.push(P[q]); o.push(lerp3(P[X.a], P[X.a + 1], X.ta)); app(o, Q, X.b + 1); env = dedupe(o); } else env = out(last(Q)) > out(last(P)) ? Q : P;
  }
  return env;
}
struct RV { P3 p; double lift; bool mouth, open; };
typedef Vec<RV> Ring;
static double side(const P3& a, const P3& b, const P3& p) { return (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x); }
static bool selfCrosses(const Ring& W, int& oi, int& oj) {
  const int n = W.n; for (int i = 0; i < n; i++) { const P3 &a = W[i].p, &b = W[(i + 1) % n].p; for (int j = i + 2; j < n; j++) { if (i == 0 && j == n - 1) continue; const P3 &c = W[j].p, &d = W[(j + 1) % n].p; if (side(a, b, c) * side(a, b, d) < -1e-9 && side(c, d, a) * side(c, d, b) < -1e-9) { oi = i; oj = j; return true; } } }
  return false;
}
static double area(const Path& L) { double s = 0; for (int q = 0; q < L.n; q++) { const P3 &a = L[q], &b = L[(q + 1) % L.n]; s += a.x * b.z - b.x * a.z; } return s / 2; }
static bool untangle(Ring& W) {
  for (int it = 0; it < 16; it++) {
    int i, j; if (!selfCrosses(W, i, j)) return true; const int n = W.n; double h[2]; if (!segX(W[i].p, W[(i + 1) % n].p, W[j].p, W[(j + 1) % n].p, h)) return false;
    const P3 P = lerp3(W[i].p, W[(i + 1) % n].p, h[0]), Q = lerp3(W[j].p, W[(j + 1) % n].p, h[1]), p = {P.x, P.z, (P.y + Q.y) / 2}; Ring loop, rest; for (int q = i + 1; q <= j; q++) loop.push(W[q]); for (int q = j + 1; q < n; q++) rest.push(W[q]); for (int q = 0; q <= i; q++) rest.push(W[q]);
    Path a, b; a.push(p); b.push(p); for (int q = 0; q < loop.n; q++) a.push(loop[q].p); for (int q = 0; q < rest.n; q++) b.push(rest[q].p); const bool in = ab(area(a)) > ab(area(b)); const Ring& gone = in ? rest : loop; for (int q = 0; q < gone.n; q++) if (gone[q].mouth) return false;
    Ring o; if (in) { o.push({p, W[i].lift, false, W[i].open}); for (int q = 0; q < loop.n; q++) o.push(loop[q]); } else { for (int q = 0; q <= i; q++) o.push(W[q]); o.push({p, W[i].lift, false, W[j].open}); for (int q = j + 1; q < n; q++) o.push(W[q]); } W = o;
  }
  return false;
}
static double offLine(const P3& a, const P3& b, const P3& p) { const double dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz; if (l2 < 1e-9) return INF; const double t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2; if (t <= 0 || t >= 1) return INF; return hi(ab((p.x - a.x) * dz - (p.z - a.z) * dx) / sq(l2), ab(a.y + (b.y - a.y) * t - p.y) * 1.5); }
static Ring simplify(const Ring& W) {
  const int n = W.n; int s = 0; while (s < n && !(W[s].mouth || W[s].open)) s++; if (s == n) return W; Ring o; int k = s; o.push(W[s]);
  for (int i = 1; i < n; i++) { const int q = (s + i) % n; const RV& nx = W[(q + 1) % n]; bool ok = !(W[q].mouth || W[q].open); for (int r = (k + 1) % n; ok; r = (r + 1) % n) { if (offLine(W[k].p, nx.p, W[r].p) > 0.005) ok = false; if (r == q) break; } if (!ok) { o.push(W[q]); k = q; } }
  return o;
}
struct HV { P3 p; int arm; char end; };
static double hcr(const HV& o, const HV& a, const HV& b) { return (a.p.x - o.p.x) * (b.p.z - o.p.z) - (a.p.z - o.p.z) * (b.p.x - o.p.x); }

// ---- the plan: the nodes, their arms, the clusters
struct NodeI { int nd, n, first, tail; bool has, info, ok; double x, z, hw; Vec<Arm> arms; }; // (its (road, point) pairs: a list; has: three road ends or more)
template <class T> struct Kept { T* p = 0; int n = 0, c = 0; T* add(int k) { if (n + k > c) { c = c * 2 > n + k ? c * 2 : n + k + 1024; T* q = (T*)halloc(c * sizeof(T)); if (n) memcpy(q, p, n * sizeof(T)); hfree(p); p = q; } n += k; return p + n - k; } void push(T v) { *add(1) = v; } T& operator[](int i) { return p[i]; } void drop() { hfree(p); p = 0; n = c = 0; } }; // (in the heap: the arena is taken back after each junction)
struct JOut { Kept<i32> H, I; Kept<double> D; }; static inline JOut& nJunc();
#define JO nJunc()
 // (H: 16 a junction, below)
EX(junctionsFree) void junctionsFree() { JO.H.drop(); JO.I.drop(); JO.D.drop(); }
struct Junc {
  bool city, flat; double x, z, y; int nd; Vec<Arm> arms, inner; Vec<i32> nds; Ear ear;
  struct Unit { const Arm *R, *L; const Arm* run[32]; int n; Lat lat; };
  struct Cor { const Arm *A, *B; Path kerb, outer; bool out; };
  Vec<Unit> units; Vec<Cor> cors; Ring W; int how;
  Path side_(const Unit& U, double w, bool left) { if (U.n == 1) return left ? U.L->edge(U.L->hw + w) : U.R->edge(-(U.R->hw + w)); Path* E = anew<Path>(U.n); for (int i = 0; i < U.n; i++) E[i] = left ? U.run[i]->edge(U.run[i]->hw + w) : U.run[i]->edge(-(U.run[i]->hw + w)); Lat l = U.lat; l.sg = left ? 1 : -1; return envelope(E, U.n, l); }
  // each arm's rows, and whether the box is level
  void rows(double** S);
  bool ring(double rr) {
    Ring V; Vec<Cor> cs; const int m = units.n;
    for (int u = 0; u < m; u++) {
      const Unit &U0 = units[u], &U1 = units[(u + 1) % m]; const Arm &A = *U0.L, &B = *U1.R; const double phi = turn(A, B); const Path ea = side_(U0, 0, true), eb = side_(U1, 0, false);
      V.push({last(side_(U0, 0, false)), U0.R->lift, true, true}); if (U0.n > 1) for (int i = 0; i < U0.n; i++) V.push({lerp3(U0.run[i]->R, U0.run[i]->L, 0.5), U0.run[i]->lift, true, true}); V.push({last(ea), A.lift, true, false});
      const Arm* I = 0; if (A.nd != B.nd) for (int i = 0; i < inner.n && !I; i++) if (inner[i].nd == A.nd && inner[i].to == B.nd) I = &inner[i]; const double WI = I ? (I->W ? I->W : A.W ? A.W : B.W) : 0;
      Cor c; c.A = &A; c.B = &B; if (!(I && corner3(ea, I->edge(-I->hw), eb, A, B, c.kerb))) c.kerb = corner(ea, eb, phi, rr, A, B);
      const double WA = A.W ? A.W : B.W, WB = B.W ? B.W : A.W; c.out = WA != 0; if (c.out) { const Path oa = side_(U0, WA, true), ob = side_(U1, WB, false); if (!(I && corner3(oa, I->edge(-(I->hw + WI)), ob, A, B, c.outer))) c.outer = corner(oa, ob, phi, 0, A, B); }
      cs.push(c); for (int q = 1; q < c.kerb.n - 1; q++) V.push({c.kerb[q], A.lift + (B.lift - A.lift) * q / (c.kerb.n - 1), false, false});
    }
    Ring w; for (int i = 0; i < V.n; i++) { if (w.n && !V[i].mouth && dist2(V[i].p, w[w.n - 1].p) < 0.1) continue; w.push(V[i]); } while (w.n > 3 && !w[w.n - 1].mouth && dist2(w[w.n - 1].p, w[0].p) < 0.1) w.n--;
    cors = cs; if (!untangle(w)) return false; W = w; return true;
  }
  void hullRing() {
    Vec<HV> P; for (int i = 0; i < arms.n + inner.n; i++) { const bool in = i >= arms.n; const Arm& A = in ? inner[i - arms.n] : arms[i]; for (int s = 0; s < 2; s++) { const Path E = A.edge(s ? -A.hw : A.hw); for (int q = 0; q < E.n; q++) P.push({E[q], i, (char)(q == E.n - 1 && !in ? (s ? 'R' : 'L') : 0)}); } }
    msort(P.p, P.n, [](const HV& a, const HV& b) { return a.p.x != b.p.x ? a.p.x < b.p.x : a.p.z < b.p.z; }); Vec<HV> l, u;
    for (int i = 0; i < P.n; i++) { while (l.n >= 2 && hcr(l[l.n - 2], l[l.n - 1], P[i]) <= 0) l.n--; l.push(P[i]); } for (int i = P.n - 1; i >= 0; i--) { while (u.n >= 2 && hcr(u[u.n - 2], u[u.n - 1], P[i]) <= 0) u.n--; u.push(P[i]); }
    l.n--; for (int i = 0; i + 1 < u.n; i++) l.push(u[i]); W.n = 0; for (int i = 0; i < l.n; i++) { const HV &v = l[i], &w = l[(i + 1) % l.n]; W.push({v.p, (v.arm < arms.n ? arms[v.arm] : inner[v.arm - arms.n]).lift, v.end != 0, v.end == 'R' && w.end == 'L' && w.arm == v.arm}); }
  }
  static bool inside(const Ring& W, double x, double z) { bool c = false; const int n = W.n; for (int i = 0, j = n - 1; i < n; j = i++) { const double xi = W[i].p.x, zi = W[i].p.z, xj = W[j].p.x, zj = W[j].p.z; if ((zi > z) != (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }
  double cr(double cx, double cz, int q) const { const P3 &a = W[q].p, &b = W[(q + 1) % W.n].p; return (a.x - cx) * (b.z - cz) - (a.z - cz) * (b.x - cx); }
  bool sees(double cx, double cz) const { for (int q = 0; q < W.n; q++) if (cr(cx, cz, q) < -1e-3) return false; return true; }
  // a corner's pavement: rows of 8 numbers
  bool build(const Cor& C, const Path& K, const Path& O, double Lk, double Lo, const Vec<double>& fs, Vec<double>& R) const {
    R.n = 0; for (int i = 0; i < fs.n; i++) { const double f = fs[i]; const P3 k = f >= 1 ? last(K) : walk(K, Lk * f), o = f >= 1 ? last(O) : walk(O, Lo * f); double h[2];
      if (R.n) { const double* l = R.p + R.n - 8; if (segX({l[0], l[1], 0}, {l[2], l[3], 0}, k, o, h) && lo(h[0], h[1]) > 0.05 && hi(h[0], h[1]) < 0.95) return false; }
      const Arm &A = *C.A, &B = *C.B; double* r = R.add(8); r[0] = k.x; r[1] = k.z; r[2] = o.x; r[3] = o.z; r[4] = flat ? y : k.y; r[5] = Lk * f; r[6] = A.hw + (B.hw - A.hw) * f; r[7] = A.lift + (B.lift - A.lift) * f; }
    return true;
  }
  bool pave(const Cor& C, Vec<double>& R) const {
    if (!C.out) return false; const Arm &A = *C.A, &B = *C.B; const Path &K = C.kerb, &O = C.outer; R = {}; double h[2], g[2];
    if (A.k == B.k && A.nd == B.nd) {
      const double W0 = A.W ? A.W : B.W; const P3 ka = A.edge(A.hw)[0], kb = B.edge(-B.hw)[0], oa = A.edge(A.hw + W0)[0], ob = B.edge(-(B.hw + W0))[0];
      if (!lineX(ka, -A.dx, -A.dz, kb, -B.dx, -B.dz, h) || !lineX(oa, -A.dx, -A.dz, ob, -B.dx, -B.dz, g) || !(h[0] > 0.01) || !(g[0] > 0.01) || g[0] > (A.hw + W0) * 3) return false;
      const P3 k[3] = {ka, {ka.x - A.dx * h[0], ka.z - A.dz * h[0], ka.y}, kb}, o[3] = {oa, {oa.x - A.dx * g[0], oa.z - A.dz * g[0], 0}, ob}; for (int q = 0; q < 3; q++) { double* r = R.add(8); r[0] = k[q].x; r[1] = k[q].z; r[2] = o[q].x; r[3] = o[q].z; r[4] = flat ? y : k[q].y; r[5] = 0; r[6] = A.hw; r[7] = A.lift; } return true;
    }
    double Lk = 0, Lo = 0; for (int q = 1; q < K.n; q++) Lk += dist2(K[q], K[q - 1]); for (int q = 1; q < O.n; q++) Lo += dist2(O[q], O[q - 1]); if (Lk == 0) Lk = 1; if (Lo == 0) Lo = 1;
    Vec<double> ks, os, fs; { double v = 0; for (int q = 0; q < K.n; q++) { if (q) v += dist2(K[q], K[q - 1]); ks.push(lo(1, v / Lk)); } } { double v = 0; for (int q = 1; q < O.n - 1; q++) { v += dist2(O[q], O[q - 1]); os.push(v / Lo); } }
    for (int i = 0; i < ks.n; i++) fs.push(ks[i]); for (int i = 0; i < os.n; i++) { bool far = true; for (int q = 0; q < ks.n && far; q++) far = ab(ks[q] - os[i]) >= 0.01; if (far) fs.push(os[i]); } msort(fs.p, fs.n, [](double a, double b) { return a < b; });
    if (os.n && build(C, K, O, Lk, Lo, fs, R)) return true; if (build(C, K, O, Lk, Lo, ks, R)) return true;
    R.n = 0; const double W0 = A.W ? A.W : B.W, W1 = B.W ? B.W : A.W; const int m = K.n;
    for (int q = 0; q < m; q++) { const P3 &a = K[q ? q - 1 : 0], &b = K[q + 1 < m ? q + 1 : m - 1]; const double dx = b.x - a.x, dz = b.z - a.z; double l = hyp2(dx, dz); if (l == 0) l = 1; const double f = ks[q], w = W0 + (W1 - W0) * f; double* r = R.add(8); r[0] = K[q].x; r[1] = K[q].z; r[2] = K[q].x + dz / l * w; r[3] = K[q].z - dx / l * w; r[4] = flat ? y : K[q].y; r[5] = Lk * f; r[6] = A.hw + (B.hw - A.hw) * f; r[7] = A.lift + (B.lift - A.lift) * f; }
    return true;
  }
  bool shape();
};
static double* alongK(double** S, int k) { if (S[k]) return S[k]; const int a = N.start[k], n = N.start[k + 1] - a; double* s = S[k] = anew<double>(n ? n : 1); s[0] = 0; for (int i = 1; i < n; i++) s[i] = s[i - 1] + hyp2(N.x[a + i] - N.x[a + i - 1], N.z[a + i] - N.z[a + i - 1]); return s; }
void Junc::rows(double** SS) {
  flat = true;
  for (int e = 0; e < arms.n + inner.n; e++) {
    Arm& A = e < arms.n ? arms[e] : inner[e - arms.n]; const int p0 = N.start[A.k], n = N.start[A.k + 1] - p0; const double *S = alongK(SS, A.k), *X = N.x + p0, *Z = N.z + p0, *Y = N.y + p0, s = S[A.j] + A.dir * A.c;
    int l = 1, h = n - 1; while (l < h) { const int m = (l + h) >> 1; if (S[m] < s) l = m + 1; else h = m; } const int i = l; double d = S[i] - S[i - 1]; if (d == 0) d = 1; A.t = lo(1, hi(0, (s - S[i - 1]) / d));
    int nr = 0; for (int q = A.j; A.dir > 0 ? q <= i - 1 : q >= i; q += A.dir) nr++; A.nr = nr; A.row = anew<Arm::Row>(nr + 2); const bool split = A.j > 0 && A.j < n - 1;
    for (int c = 0; c < nr + 2; c++) { const int q = c < nr ? A.j + c * A.dir : c == nr ? i - 1 : i; int a = q ? q - 1 : 0, b = q + 1 < n ? q + 1 : n - 1; if (split && q == A.j) { a = q < q + A.dir ? q : q + A.dir; b = q < q + A.dir ? q + A.dir : q; } const double dx = X[b] - X[a], dz = Z[b] - Z[a]; double u = hyp2(dx, dz); if (u == 0) u = 1; A.row[c] = {X[q], Z[q], Y[q], -dz / u, dx / u}; }
    A.fx = (X[i] - X[i - 1]) * A.dir; A.fz = (Z[i] - Z[i - 1]) * A.dir; A.L = A.mouth(A.hw); A.R = A.mouth(-A.hw);
    bool lv = true; for (int c = 0; c < nr && lv; c++) lv = ab(A.row[c].y - y) < 0.03; if (!(lv && ab(A.L.y - y) < 0.03)) flat = false;
  }
}
bool Junc::shape() {
  const int n = arms.n; bool* mg = anew<bool>(n); bool all = true, any = false;
  for (int i = 0; i < n; i++) { const Arm &A = arms[i], &B = arms[(i + 1) % n]; mg[i] = !(A.nd != B.nd || turn(A, B) >= J_MIN) && ((B.R.x - A.L.x) * -A.dz + (B.R.z - A.L.z) * A.dx < 0.5 || (A.L.x - B.R.x) * B.dz + (A.L.z - B.R.z) * -B.dx < 0.5); all = all && mg[i]; }
  if (all) for (int i = 0; i < n; i++) mg[i] = false; for (int i = 0; i < n; i++) any = any || mg[i]; if (!flat && any) return false;
  units = {}; { int s = 0; while (s < n && mg[(s + n - 1) % n]) s++; if (s == n) s = 0;
    for (int q = 0; q < n;) { Unit U; U.n = 0; U.run[U.n++] = &arms[(s + q) % n]; while (mg[(s + q) % n] && q + 1 < n) { q++; if (U.n < 32) U.run[U.n++] = &arms[(s + q) % n]; } q++; U.R = U.run[0]; U.L = U.run[U.n - 1]; double dx = 0, dz = 0; for (int i = 0; i < U.n; i++) { dx += U.run[i]->dx; dz += U.run[i]->dz; } U.lat = {x, z, dx, dz, 1}; units.push(U); } }
  W = {}; cors = {}; how = 0; if (!ring(city ? 3 : 5)) { how = 1; if (!ring(0)) { how = 2; hullRing(); } } W = simplify(W); const int nb = W.n; if (!inside(W, x, z)) return false;
  bool fan = false; P3 C = {}; if (!flat) { fan = sees(x, z); if (fan) C = {x, z, y}; for (int i = 0; i < n && !fan; i++) if (sees(arms[i].ox, arms[i].oz)) { fan = true; C = {arms[i].ox, arms[i].oz, N.y[N.start[arms[i].k] + arms[i].j]}; } }
  Vec<double> V, Y, L; Vec<i32> T;
  if (!fan) {
    if (!flat) { double l = INF, h = -INF; for (int i = 0; i < nb; i++) { l = lo(l, W[i].p.y); h = hi(h, W[i].p.y); } if (h - l > J_WARP) return false; }
    for (int i = 0; i < nb; i++) { V.push(W[i].p.x); V.push(W[i].p.z); Y.push(flat ? y : W[i].p.y); L.push(W[i].lift); } ear.clear(); ear.run(V.p, nb); T = ear.T; if (T.n < 3 * (nb - 2)) return false;
  } else {
    const int nc = n + inner.n; Path* E = anew<Path>(nc); for (int i = 0; i < nc; i++) E[i] = (i < n ? arms[i] : inner[i - n]).edge(0); double ln = 0; for (int i = 0; i < n; i++) ln += arms[i].lift; ln /= n;
    auto hAt = [&](double px, double pz) { double sw = 0, sy = 0; for (int i = 0; i < nc; i++) { const double hw = (i < n ? arms[i] : inner[i - n]).hw; double bd = INF, by = 0; for (int q = 0; q + 1 < E[i].n; q++) { const P3 &a = E[i][q], &b = E[i][q + 1]; const double dx = b.x - a.x, dz = b.z - a.z; double L2 = dx * dx + dz * dz; if (L2 == 0) L2 = 1; const double t = hi(0, lo(1, ((px - a.x) * dx + (pz - a.z) * dz) / L2)), d = hyp2(a.x + dx * t - px, a.z + dz * t - pz); if (d < bd) { bd = d; by = a.y + (b.y - a.y) * t; } } const double g = hi(0, bd - hw) + 0.05, w = 1 / (g * g); sw += w; sy += w * by; } return sy / sw; };
    for (int q = 0; q < nb; q++) for (int r = 1; r <= J_RINGS; r++) { const double t = (double)r / J_RINGS, vx = C.x + (W[q].p.x - C.x) * t, vz = C.z + (W[q].p.z - C.z) * t; V.push(vx); V.push(vz); Y.push(r == J_RINGS ? W[q].p.y : hAt(vx, vz)); L.push(ln + (W[q].lift - ln) * t); }
    const int c0 = nb * J_RINGS; V.push(C.x); V.push(C.z); Y.push(C.y); L.push(ln); auto at = [&](int q, int r) { return r == 0 ? c0 : (q % nb) * J_RINGS + r - 1; };
    for (int q = 0; q < nb; q++) { if (cr(C.x, C.z, q) <= 1e-3) continue; for (int r = 0; r < J_RINGS; r++) { if (r == 0) { T.push(at(q, 0)); T.push(at(q, 1)); T.push(at(q + 1, 1)); } else { T.push(at(q, r)); T.push(at(q, r + 1)); T.push(at(q + 1, r + 1)); T.push(at(q, r)); T.push(at(q + 1, r + 1)); T.push(at(q + 1, r)); } } }
  }
  for (int q = 0; q < T.n; q += 3) { const double *a = V.p + T[q] * 2, *b = V.p + T[q + 1] * 2, *c = V.p + T[q + 2] * 2; if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) { const int t = T[q + 1]; T[q + 1] = T[q + 2]; T[q + 2] = t; } }
  double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int q = 0; q < nb; q++) { x0 = lo(x0, W[q].p.x); x1 = hi(x1, W[q].p.x); z0 = lo(z0, W[q].p.z); z1 = hi(z1, W[q].p.z); }
  // out: H: how, node, level, the counts of nodes, roads, arms, clearances, outline points, points, triangles' corners, pavements, whether its points are its own (else the
  // outline's), then where its whole numbers and its doubles start. I: nodes, roads, arms (k, j, dir), clearances (k, j, dir), open edges, triangles, pavements' lengths.
  // D: x, z, y, the box; the outline, its heights, the points if its own, their heights, lifts, arms (hw, W, lift, c), clearances, pavements
  Kept<double>& D = JO.D; Kept<i32>& I = JO.I; const int oI = I.n, oD = D.n, nv = Y.n; D.push(x); D.push(z); D.push(y); D.push(x0); D.push(z0); D.push(x1); D.push(z1);
  for (int q = 0; q < nb; q++) { D.push(W[q].p.x); D.push(W[q].p.z); } for (int q = 0; q < nb; q++) D.push(flat ? y : W[q].p.y); if (fan) memcpy(D.add(nv * 2), V.p, nv * 16); memcpy(D.add(nv), Y.p, nv * 8); memcpy(D.add(nv), L.p, nv * 8);
  for (int i = 0; i < nds.n; i++) I.push(nds[i]); int nk = 0; { const int k0 = I.n; for (int i = 0; i < n + inner.n; i++) { const int k = (i < n ? arms[i] : inner[i - n]).k; bool in = false; for (int q = k0; q < I.n; q++) in = in || I[q] == k; if (!in) { I.push(k); nk++; } } }
  for (int i = 0; i < n; i++) { const Arm& A = arms[i]; I.push(A.k); I.push(A.j); I.push(A.dir); D.push(A.hw); D.push(A.W); D.push(A.lift); D.push(A.c); } for (int i = 0; i < n + inner.n; i++) { const Arm& A = i < n ? arms[i] : inner[i - n]; I.push(A.k); I.push(A.j); I.push(A.dir); D.push(A.c - 0.6); }
  for (int q = 0; q < nb; q++) I.push(W[q].open); memcpy(I.add(T.n), T.p, T.n * 4); int np = 0; for (int q = 0; q < cors.n; q++) { Vec<double> R; if (!pave(cors[q], R)) continue; I.push(R.n); memcpy(D.add(R.n), R.p, R.n * 8); np++; }
  const i32 h[16] = {how, nd, flat, nds.n, nk, n, n + inner.n, nb, nv, T.n, np, fan, oI, oD, 0, 0}; memcpy(JO.H.add(16), h, 64); return true;
}

// the junctions with a shape: their count (-1: a node's number below 0, none made). lay: only those the baked layout leaves (World.layoutNet).
// OUT: 0, 1, 2 H, I, D (Junc::shape), 3, 4 I's and D's lengths
EX(junctions) int junctions(int city, int lay) {
  areset(); junctionsFree(); const int R = N.R, nj = N.jStart[R]; int m = -1; for (int q = 0; q < nj; q++) { const int d = N.jj[q * 2 + 1]; if (d < 0) return -1; if (d > m) m = d; }
  u8* use = anew<u8>(R); for (int k = 0; k < R; k++) use[k] = !(N.prop(k).f() & P_MINOR);
  if (lay && nj) { // (netCols.js roadsNear: the roads at a node outside the layout, with room, and at the nodes those lead to)
    u8 *A = azero<u8>(m + 1), *B = azero<u8>(m + 1);
    for (int k = 0; k < R; k++) { if (!use[k]) continue; const double* b = N.bb + k * 4; if (N.jStart[k] == N.jStart[k + 1] || layBox(b[0] - 120, b[2] - 120, b[1] + 120, b[3] + 120)) continue; for (int q = N.jStart[k]; q < N.jStart[k + 1]; q++) { const int d = N.jj[q * 2 + 1], i = N.start[k] + N.jj[q * 2]; if (!A[d] && !around(N.x[i], N.z[i], 120)) A[d] = 1; } }
    for (int k = 0; k < R; k++) { if (!use[k]) continue; bool hit = false; for (int q = N.jStart[k]; q < N.jStart[k + 1]; q++) hit = hit || A[N.jj[q * 2 + 1]]; if (hit) for (int q = N.jStart[k]; q < N.jStart[k + 1]; q++) B[N.jj[q * 2 + 1]] = 1; }
    for (int k = 0; k < R; k++) { if (!use[k]) continue; bool in = false; for (int q = N.jStart[k]; q < N.jStart[k + 1] && !in; q++) in = B[N.jj[q * 2 + 1]]; use[k] = in; }
  }
  // the nodes, in the order the roads come to them
  i32* ix = azero<i32>(m + 2); Vec<NodeI> ND; struct Ref { i32 k, j, next; }; Vec<Ref> rf;
  for (int k = 0; k < R; k++) if (use[k]) for (int q = N.jStart[k], n = N.start[k + 1] - N.start[k]; q < N.jStart[k + 1]; q++) { const int j = N.jj[q * 2], d = N.jj[q * 2 + 1]; if (!ix[d]) { NodeI I = {}; I.nd = d; I.first = I.tail = -1; ND.push(I); ix[d] = ND.n; } NodeI& I = ND[ix[d] - 1]; rf.push({k, j, -1}); if (I.tail < 0) I.first = rf.n - 1; else rf[I.tail].next = rf.n - 1; I.tail = rf.n - 1; I.n += j == 0 || j == n - 1 ? 1 : 2; }
  for (int i = 0; i < ND.n; i++) ND[i].has = ND[i].n >= 3; double** S = azero<double*>(R);
  for (int e = 0; e < ND.n; e++) {
    NodeI& I = ND[e]; if (!I.has) continue; const Ref f = rf[I.first]; const double px = N.x[N.start[f.k] + f.j], pz = N.z[N.start[f.k] + f.j]; if (lay && around(px, pz, 120)) continue; I.info = I.ok = true; I.x = px; I.z = pz;
    for (int r = I.first; r >= 0; r = rf[r].next) {
      const int k = rf[r].k, j = rf[r].j, p0 = N.start[k], n = N.start[k + 1] - p0; const Prop& pr = N.prop(k); const int fl_ = pr.f(); const double *X = N.x + p0, *Z = N.z + p0, *Sk = alongK(S, k); const u8* br = N.pf + p0; if (fl_ & P_NOBOX) I.ok = false; I.hw = hi(I.hw, pr.width / 2);
      for (int dir = 1; dir >= -1; dir -= 2) {
        if ((dir > 0 && j == n - 1) || (dir < 0 && j == 0)) continue; if ((br[j] & 1) && (br[j + dir] & 1)) I.ok = false;
        int q = j + dir; while (q + dir >= 0 && q + dir < n && ab(Sk[q] - Sk[j]) < 0.5) q += dir; const double dx = X[q] - X[j], dz = Z[q] - Z[j]; double l = hyp2(dx, dz); if (l == 0) l = 1;
        int g = dir > 0 ? n - 1 : 0, to = -1; for (int t = N.jStart[k]; t < N.jStart[k + 1]; t++) { const int jj = N.jj[t * 2]; if (dir > 0 ? jj > j && jj < g : jj < j && jj > g) g = jj; } for (int t = N.jStart[k]; t < N.jStart[k + 1]; t++) if (N.jj[t * 2] == g) { const int d = N.jj[t * 2 + 1]; if (ND[ix[d] - 1].has && d != I.nd) to = d; }
        Arm A = {}; A.k = k; A.j = j; A.nd = I.nd; A.dir = dir; A.to = to; A.ox = px; A.oz = pz; A.dx = dx / l; A.dz = dz / l; A.hw = pr.width / 2; A.W = city && !(fl_ & (P_HIGHWAY | P_BAKED)) ? pr.pave : 0; A.lift = pr.lift; A.len = ab(Sk[g] - Sk[j]); I.arms.push(A);
      }
    }
  }
  // the clusters
  i32 *up = anew<i32>(ND.n), *nx = anew<i32>(ND.n), *tl = anew<i32>(ND.n); u8* dead = azero<u8>(ND.n + 1); for (int i = 0; i < ND.n; i++) { up[i] = tl[i] = i; nx[i] = -1; } auto find = [&](int a) { while (up[a] != a) a = up[a]; return a; };
  struct Link { double l; i32 a, b; }; Vec<Link> K; for (int e = 0; e < ND.n; e++) { const NodeI& I = ND[e]; if (!I.info || !I.ok) continue; for (int i = 0; i < I.arms.n; i++) { const Arm& A = I.arms[i]; if (A.to <= I.nd || A.to < 0) continue; const NodeI& T = ND[ix[A.to] - 1]; if (T.info && T.ok && A.len < I.hw + T.hw + 2 + (city ? 4 : 0)) K.push({A.len, e, ix[A.to] - 1}); } }
  msort(K.p, K.n, [](const Link& a, const Link& b) { return a.l < b.l; });
  for (int q = 0; q < K.n; q++) { const int a = find(K[q].a), b = find(K[q].b); if (a == b) continue; double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int s = 0; s < 2; s++) for (int i = s ? b : a; i >= 0; i = nx[i]) { const NodeI& I = ND[i]; x0 = lo(x0, I.x); x1 = hi(x1, I.x); z0 = lo(z0, I.z); z1 = hi(z1, I.z); } if (hyp2(x1 - x0, z1 - z0) > J_SPAN) continue; up[b] = a; dead[b] = 1; nx[tl[a]] = b; tl[a] = tl[b]; }
  int made = 0; const double rk = city ? 3 : 5; aalloc(16); Slab* const s0 = aCur; const uptr at0 = aAt;
  for (int e = 0; e < ND.n; e++) {
    if (!ND[e].info || dead[e]) continue; aOpen(s0); aAt = at0; Junc J = {}; J.city = city; int nn = 0; for (int i = e; i >= 0; i = nx[i]) nn++; bool ok = true; double x = 0, z = 0; J.nd = ND[e].nd;
    for (int i = e; i >= 0; i = nx[i]) { const NodeI& I = ND[i]; ok = ok && I.ok; J.nds.push(I.nd); if (I.nd < J.nd) J.nd = I.nd; x += I.x / nn; z += I.z / nn; for (int q = 0; q < I.arms.n; q++) { const Arm& A = I.arms[q]; const int t = A.to < 0 ? -1 : ix[A.to] - 1; (t >= 0 && ND[t].info && find(t) == e ? J.inner : J.arms).push(A); } }
    if (!ok || J.arms.n < 3) continue; J.x = nn > 1 ? x : ND[e].x; J.z = nn > 1 ? z : ND[e].z; if (lay && around(J.x, J.z, 40)) continue; // (junctionShapes' want: before the mouths, which it doesn't read)
    double span = 0; for (int i = e; i >= 0; i = nx[i]) span = hi(span, hyp2(ND[i].x - x, ND[i].z - z)); const double Rr = hi(10, span * 4); Vec<Arm>& M = J.arms; const int n = M.n; for (int i = 0; i < n; i++) M[i].a = m_atan2(M[i].oz + M[i].dz * Rr - z, M[i].ox + M[i].dx * Rr - x); msort(M.p, n, [](const Arm& a, const Arm& b) { return a.a < b.a; });
    for (int i = 0; i < n; i++) { double c = 0; for (int q = 0; q < n + J.inner.n; q++) { const Arm& B = q < n ? M[q] : J.inner[q - n]; if (B.k != M[i].k && B.nd == M[i].nd) c = hi(c, B.hw); } M[i].c = c + 1; }
    for (int i = 0; i < n; i++) { Arm &A = M[i], &B = M[(i + 1) % n]; const double phi = turn(A, B); if (phi >= J_STRAIGHT) continue; double kc[2], oc[2]; const bool f = cross(A, B, A.hw, B.hw, kc); cross(A, B, A.hw + (A.W ? A.W : J_VERGE), B.hw + (B.W ? B.W : J_VERGE), oc); const double T = phi < J_MIN ? 0 : rk / m_tan(phi / 2); if (f && A.nd == B.nd) { A.c = hi(hi(A.c, kc[0] + T), oc[0]); B.c = hi(hi(B.c, kc[1] + T), oc[1]); } }
    for (int it = 0; it < 2; it++) for (int i = 0; i < n; i++) { Arm &A = M[i], &B = M[(i + 1) % n]; if (A.nd == B.nd && turn(A, B) < J_MIN) A.c = B.c = hi(A.c, B.c); }
    for (int i = 0; i < n; i++) M[i].c = fl((lo(lo(M[i].c, J_CMAX), M[i].len * 0.45) - 0.6) * 16) / 16 + 0.6; for (int i = 0; i < J.inner.n; i++) J.inner[i].c = J.inner[i].len;
    double y = 0; for (int i = 0; i < n; i++) y += N.y[N.start[M[i].k] + M[i].j]; J.y = y / n; J.rows(S); if (J.shape()) made++;
  }
  give(0, JO.H.p); give(1, JO.I.p); give(2, JO.D.p); OUT[3] = JO.I.n; OUT[4] = JO.D.n; return made;
}

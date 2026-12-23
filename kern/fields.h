// How far a point is from what a vehicle's skin is blended with: bodies, engine and store pods, rotor masts, wings, gear sponsons and the
// deck a cockpit sits on, about in metres, worked out from the parts' shapes (so they follow resizing and mirroring). Their smooth
// union, and points pushed out onto it along their normals.
#pragma once
#include "prims.h"
namespace fig {
enum { BODY, POD, MAST, WING, SPONSON, PED, SEAM };
struct Box { V3 a = {INF, INF, INF}, b = {-INF, -INF, -INF}; };
static inline void grow(Box& B, V3 p) { B.a = {lo(B.a.x, p.x), lo(B.a.y, p.y), lo(B.a.z, p.z)}; B.b = {hi(B.b.x, p.x), hi(B.b.y, p.y), hi(B.b.z, p.z)}; }
static inline Box wider(Box B, double k) { const V3 e = {k, k, k}; return {B.a - e, B.b + e}; }
static inline bool in(const Box& B, V3 p) { return p.x >= B.a.x && p.x <= B.b.x && p.y >= B.a.y && p.y <= B.b.y && p.z >= B.a.z && p.z <= B.b.z; }
static inline bool meet(const Box& A, const Box& B) { return A.b.x >= B.a.x && A.a.x <= B.b.x && A.b.y >= B.a.y && A.a.y <= B.b.y && A.b.z >= B.a.z && A.a.z <= B.b.z; }
static inline bool near(const Box& A, const Box& B, double k) { return meet(wider(A, k), B); }
// a field: d its numbers (first its frame's inverse, 16, and its scale); how wide it blends; how far a point may go for it; the ring spacing
// it asks for (0: the body's own); stop: 1 half way to it, 2 at its skin
struct Field { Box box; double k = 0, reach = 0, h = 0; const double* d = 0; int kind = 0, stop = 0; };
static inline V3 into(const double* e, V3 p) { return {e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12], e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13], e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]}; }
static inline double smin(double a, double b, double k) { const double h = hi(k - ab(a - b), 0) / k; return lo(a, b) - h * h * k * 0.25; }
static inline double nz1(double x) { return x == 0 ? 1 : x; }
static double fieldAt(int kind, const double* d, V3 p) {
  if (kind == SEAM) return 1e9;
  if (kind == SPONSON) { const double x = p.x - d[0], y = p.y - d[1], z = p.z - d[2], a = x * d[3] + y * d[4] + z * d[5], u = x + d[3] * -a, v = y + d[4] * -a, w = z + d[5] * -a; return (hyp2(sq(u * u + v * v + w * w) / d[6], a / d[7]) - 1) * d[6]; }
  const V3 l = into(d, p); const double s = d[16]; const double* q = d + 17;
  if (kind == BODY) { // sx sy sxy z0 z1 span, r[257], y[257]
    const double z = l.z, zc = z < q[3] ? q[3] : z > q[4] ? q[4] : z, u = clampd((zc - q[3]) / q[5], 0, 1) * 256; const int i = (int)lo(255, fl(u)); const double *r = q + 6, *y = r + 257, R = r[i] + (r[i + 1] - r[i]) * (u - i), sl = (r[i + 1] - r[i]) / (q[5] / 256), yo = y[i] + (y[i + 1] - y[i]) * (u - i);
    double e = ((hyp2(l.x / q[0], (l.y - yo) / q[1]) - R) * q[2]) / sq(1 + sl * sl); const double dz = hi(q[3] - z, z - q[4]); if (dz > 0) e = e > 0 ? hyp2(e, dz) : dz; return e * s; }
  if (kind == POD) { const double zc = clampd(l.z, q[2], q[3]), r = q[0] + (q[1] - q[0]) * ((zc - q[2]) / nz1(q[3] - q[2])); return (hyp3(l.x, l.y, l.z - zc) - r) * s; }
  if (kind == MAST) { const double t = clampd((l.y - q[0]) / (q[2] - q[0]), 0, 1), r = q[1] + (q[3] - q[1]) * t; double e = hyp2(l.x, l.z) - r; const double dy = hi(q[0] - l.y, l.y - q[2]); if (dy > 0) e = e > 0 ? hyp2(e, dy) : dy; return e * s * 0.9; }
  if (kind == WING) { // fin ellipse tip root sweep span sinDih cam L n, up [x y]
    double x = l.x, y = l.y; if (q[0]) { x = l.y; y = -l.x; } const double tip = q[2], root = q[3], sweep = q[4], cam = q[7], L = q[8], t = clampd(x / L, 0, 1);
    const double c = q[1] ? hi(tip, root * sq(hi(0, 1 - t * t))) : root + (tip - root) * t, le = q[1] ? -root / 2 + (root - c) * 0.25 + sweep * t : -root / 2 + sweep * t, xc = clampd((l.z - le) / c, 0, 1), yc = t * q[5] * q[6] + cam * 4 * xc * (1 - xc) * c;
    double h = 0; const int n = (int)q[9]; const double* U = q + 10; for (int i = 1; i < n; i++) if (U[i * 2] >= xc) { const double *a = U + i * 2 - 2, *b = U + i * 2; h = a[1] + (b[1] - a[1]) * ((xc - a[0]) / nz1(b[0] - a[0])) - cam * 4 * xc * (1 - xc); break; }
    const double dy = ab(y - yc) - h * c, dz = hi(le - l.z, l.z - le - c), ds = hi(-x, x - L), m = hi(hi(dy, dz), ds); return (m > 0 ? hyp3(hi(dy, 0), hi(dz, 0), hi(ds, 0)) : m) * s; }
  // PED: shape hb flare vc rampMax ramp tuck turtle ex ey ez cz n, glass [z r]
  const int shape = (int)q[0]; const double u = l.x, h = shape == 3 ? -l.z : l.y, v = shape == 3 ? l.y : l.z, hb = q[1], dep = hi(0, -h), g = 1 + q[2] * dep, gv = lo(q[4], 1 + q[5] * dep), vc = q[3], vq = v < vc ? vc + (v - vc) / gv : v; double f;
  if (shape == 1) { const double vz = clampd(vq, -1.58, 1.98); const int n = (int)q[12]; const double* G = q + 13; double r = 0; if (!(vz <= G[0] || vz >= G[(n - 1) * 2])) for (int i = 1; i < n; i++) if (G[i * 2] >= vz) { const double *a = G + i * 2 - 2, *b = G + i * 2; r = hi(0, a[1] + (b[1] - a[1]) * ((vz - a[0]) / nz1(b[0] - a[0]))); break; }
    f = ab(u) - r * g; const double dz = hi(-1.6 - vq, vq - 2.0); if (dz > 0) f = hi(f, dz); }
  else if (shape == 3) f = hyp2(u, vq) - 0.7 * g;
  else { const double a = (shape ? 0.4 : 0.45) * g, b = (shape ? 0.56 : 1.0) * g; f = (hyp2(u / a, vq / b) - 1) * lo(a, b); }
  double e = hi(-smin(-f, -(h - q[6]), 0.1), hb - h);
  if (q[7]) { const double ex = q[8], ey = q[9], ez = q[10], dt = hi((hyp3(u / ex, h / ey, (v - q[11]) / ez) - 1) * lo(lo(ex, ey), ez), hb - h); e = smin(e, dt, 0.1); }
  return e * s;
}
// ---- a body and what is mounted on it: fields[0] the body
struct Un { double f; bool stop; };
struct Union {
  const Field* F; int n; const Field* L[64]; int m = 0;
  double pick(V3 p) { m = 0; double reach = 0; for (int j = 1; j < n && m < 64; j++) if (in(F[j].box, p)) { L[m++] = F + j; reach = hi(reach, F[j].reach ? F[j].reach : F[j].k); } return reach; }
  double body(V3 p) const { return fieldAt(BODY, F->d, p); }
  Un eval(V3 p) const { const double fb = body(p); double f = fb; bool stop = false; for (int i = 0; i < m; i++) { const Field& G = *L[i]; const double g = fieldAt(G.kind, G.d, p); if ((G.stop == 1 && g < fb) || (G.stop == 2 && g <= 0)) stop = true; f = smin(f, g, G.k); } return {f, stop}; }
  double at(V3 p) { pick(p); return eval(p).f; }
};
static inline void put3(float* p, V3 v) { p[0] = (float)v.x; p[1] = (float)v.y; p[2] = (float)v.z; }
// Points (in the world, with their normals) out along their normals onto the union's surface, each keeping its own distance from the body
// (letters float a few mm above it). One stops early where it crosses into another body's half of a neck they share (that body's skin
// covers the rest) or comes to a pod's skin. moved: how far each went. rW: the body's radius
static int push(Union& U, float* P, float* N, int n, int steps, double rW, float* moved) {
  memset(moved, 0, n * 4); int any = 0;
  for (int i = 0; i < n; i++) {
    const V3 p0 = at3(P + i * 3), nv = at3(N + i * 3); const double reach = U.pick(p0); if (!U.m) continue;
    const double fb0 = U.body(p0); const Un r0 = U.eval(p0); if (r0.f >= fb0 - 1e-5 || r0.stop) continue; // (nothing near enough to change the skin here)
    auto done = [&](double t) { const Un r = U.eval(p0 + nv * t); return r.f - fb0 >= 0 || r.stop; };
    double l = 0, h = -1, prev = 0; for (int s = 1; s <= steps; s++) { const double t = reach * s / steps; if (done(t)) { l = prev; h = t; break; } prev = t; }
    double t = reach; if (h >= 0) { for (int it = 0; it < 6; it++) { const double m = (l + h) / 2; if (done(m)) h = m; else l = m; } t = h; } // (still inside after all of it: left there, out of sight)
    const V3 p = p0 + nv * t; put3(P + i * 3, p); moved[i] = (float)t; any++;
    if (h >= 0) { // the union's normal where it has really moved, the skin's own where it barely did (no seam in the shading)
      const double e = 0.003; V3 g = unit({U.eval({p.x + e, p.y, p.z}).f - U.eval({p.x - e, p.y, p.z}).f, U.eval({p.x, p.y + e, p.z}).f - U.eval({p.x, p.y - e, p.z}).f, U.eval({p.x, p.y, p.z + e}).f - U.eval({p.x, p.y, p.z - e}).f});
      if (dot(g, nv) > 0.05) { const double w = lo(1, t / (0.03 * hi(0.5, rW))); put3(N + i * 3, unit(lerp(g, nv, 1 - w * w * (3 - 2 * w)))); } }
  }
  return any;
}
}

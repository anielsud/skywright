// A body's skin pushed out onto the union of the body and what's mounted on it (src/skinBlend.js project, its JavaScript twin): the
// distance fields of bodies, pods, masts, wings, sponsons and cockpit pedestals, a march out along each point's normal, the
// union's normal where it has moved. The same bits (tools/test/skink.js).
#include "mem.h"
enum { BODY, POD, MAST, WING, SPONSON, PED, SEAM };
struct Field { double box[6], k, reach; const double* d; i32 kind, stop; i32 pad; }; // (stop: 1 at the bisector with it, 2 at its skin)
struct P3 { double x, y, z; };
static inline P3 into(const double* e, P3 p) { double w = 1 / (e[3] * p.x + e[7] * p.y + e[11] * p.z + e[15]); return { (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]) * w, (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]) * w, (e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]) * w }; }
static inline double smin(double a, double b, double k) { double h = hi(k - ab(a - b), 0) / k; return lo(a, b) - h * h * k * 0.25; }
static inline double nz1(double x) { return x == 0 ? 1 : x; }
static double fieldAt(int kind, const double* d, P3 p) {
  if (kind == SEAM) return 1e9;
  if (kind == SPONSON) { const double x = p.x - d[0], y = p.y - d[1], z = p.z - d[2], a = x * d[3] + y * d[4] + z * d[5], u = x + d[3] * -a, v = y + d[4] * -a, w = z + d[5] * -a; return (hyp2(sq(u * u + v * v + w * w) / d[6], a / d[7]) - 1) * d[6]; }
  const P3 l = into(d, p); const double s = d[16]; const double* q = d + 17;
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
struct Un { double f; bool stop; };
static const Field* B; static const Field* list[64]; static int nl;
static Un eval(P3 p) { const double fb = fieldAt(B->kind, B->d, p); double f = fb; bool stop = false; for (int i = 0; i < nl; i++) { const Field& F = *list[i]; const double g = fieldAt(F.kind, F.d, p); if ((F.stop == 1 && g < fb) || (F.stop == 2 && g <= 0)) stop = true; f = smin(f, g, F.k); } return { f, stop }; }
static inline P3 along(const P3& a, const P3& n, double t) { return { a.x + n.x * t, a.y + n.y * t, a.z + n.z * t }; }
static inline P3 unit(P3 v) { double l = sq(v.x * v.x + v.y * v.y + v.z * v.z), k = 1 / nz1(l); return { v.x * k, v.y * k, v.z * k }; }
EX(room) void* room(int n) { return aalloc(n); }
// F[0] the body, then nf - 1 fields; P, N: n points and their normals, changed where they move; moved: how far
EX(project) void project(const Field* F, int nf, float* P, float* N, int n, int steps, double rW, float* moved) {
  B = F; memset(moved, 0, n * 4);
  for (int i = 0; i < n; i++) {
    const P3 p0 = { P[i * 3], P[i * 3 + 1], P[i * 3 + 2] }, nv = { N[i * 3], N[i * 3 + 1], N[i * 3 + 2] }; nl = 0; double reach = 0;
    for (int j = 1; j < nf; j++) { const double* b = F[j].box; if (p0.x >= b[0] && p0.x <= b[3] && p0.y >= b[1] && p0.y <= b[4] && p0.z >= b[2] && p0.z <= b[5] && nl < 64) { list[nl++] = F + j; reach = hi(reach, F[j].reach); } }
    if (!nl) continue; const double fb0 = fieldAt(B->kind, B->d, p0); const Un r0 = eval(p0); if (r0.f >= fb0 - 1e-5 || r0.stop) continue;
    auto done = [&](double t) { const Un r = eval(along(p0, nv, t)); return r.f - fb0 >= 0 || r.stop; };
    double l = 0, h = -1, prev = 0; for (int s = 1; s <= steps; s++) { const double t = (reach * s) / steps; if (done(t)) { l = prev; h = t; break; } prev = t; }
    double t = reach; if (h >= 0) { for (int it = 0; it < 6; it++) { const double m = (l + h) / 2; if (done(m)) h = m; else l = m; } t = h; }
    const P3 p = along(p0, nv, t); P[i * 3] = (float)p.x; P[i * 3 + 1] = (float)p.y; P[i * 3 + 2] = (float)p.z; moved[i] = (float)t;
    if (h >= 0) { const double e = 0.003; const double gx = eval({ p.x + e, p.y, p.z }).f - eval({ p.x - e, p.y, p.z }).f, gy = eval({ p.x, p.y + e, p.z }).f - eval({ p.x, p.y - e, p.z }).f, gz = eval({ p.x, p.y, p.z + e }).f - eval({ p.x, p.y, p.z - e }).f; P3 g = unit({ gx, gy, gz });
      if (g.x * nv.x + g.y * nv.y + g.z * nv.z > 0.05) { const double w = lo(1, t / (0.03 * hi(0.5, rW))), a = 1 - w * w * (3 - 2 * w); g = unit({ g.x + (nv.x - g.x) * a, g.y + (nv.y - g.y) * a, g.z + (nv.z - g.z) * a }); N[i * 3] = (float)g.x; N[i * 3 + 1] = (float)g.y; N[i * 3 + 2] = (float)g.z; } }
  }
}
// the union's own distance at n points (3 numbers each): skinBlend.js makeUnion's at
EX(at) void at(const Field* F, int nf, const double* P, int n, double* out) {
  B = F;
  for (int i = 0; i < n; i++, P += 3) { nl = 0; for (int j = 1; j < nf; j++) { const double* b = F[j].box; if (P[0] >= b[0] && P[0] <= b[3] && P[1] >= b[1] && P[1] <= b[4] && P[2] >= b[2] && P[2] <= b[5]) list[nl++] = F + j; } out[i] = eval({ P[0], P[1], P[2] }).f; }
}

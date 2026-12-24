// Shapes made of triangles: three's own (sphere, cylinder, torus, lathe, box, tube) and what crew and parts are built from. Each is
// written straight into the material it's for (Pen), so nothing is made to be merged later. The same points, normals and
// triangles as three's (tools/test/figurek.js), but a cap's middle is one point.
#pragma once
#include "mem.h"
#include "fmath.h"
namespace fig {
#define ONCE static __attribute__((noinline)) /* (made a few times a figure: one copy of each, not one at every use) */
static const double PI = 3.141592653589793;
struct V3 { double x, y, z; };
static inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V3 operator*(V3 a, double s) { return {a.x * s, a.y * s, a.z * s}; }
static inline double dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline double len(V3 a) { return sq(dot(a, a)); }
static inline V3 unit(V3 a) { const double l = len(a); return a * (1 / (l == 0 ? 1 : l)); }
static inline V3 lerp(V3 a, V3 b, double t) { return a + (b - a) * t; }
static inline V3 at3(const float* p) { return {p[0], p[1], p[2]}; }
static inline double sgn(double x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }
// a frame: three axes at right angles, one long each, and where its middle is
struct Fr { V3 x, y, z, t; };
static const Fr HERE = {{1, 0, 0}, {0, 1, 0}, {0, 0, 1}, {0, 0, 0}};
static inline V3 turn(const Fr& M, V3 v) { return M.x * v.x + M.y * v.y + M.z * v.z; }
static inline V3 go(const Fr& M, V3 v) { return turn(M, v) + M.t; }
static inline V3 unturn(const Fr& M, V3 v) { return {dot(M.x, v), dot(M.y, v), dot(M.z, v)}; }
static inline V3 back(const Fr& M, V3 v) { return unturn(M, v - M.t); }
static inline Fr of(const Fr& a, const Fr& b) { return {turn(a, b.x), turn(a, b.y), turn(a, b.z), go(a, b.t)}; }
static inline Fr inv(const Fr& M) { return {{M.x.x, M.y.x, M.z.x}, {M.x.y, M.y.y, M.z.y}, {M.x.z, M.y.z, M.z.z}, unturn(M, M.t * -1)}; }
static inline Fr frameOf(const double* q, V3 t) { const double x = q[0], y = q[1], z = q[2], w = q[3], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2; return {{1 - (yy + zz), xy + wz, xz - wy}, {xy - wz, 1 - (xx + zz), yz + wx}, {xz + wy, yz - wx, 1 - (xx + yy)}, t}; }
static inline Fr aboutX(double a) { const double c = fcos(a), s = fsin(a); return {{1, 0, 0}, {0, c, s}, {0, -s, c}, {0, 0, 0}}; }
static inline Fr aboutY(double a) { const double c = fcos(a), s = fsin(a); return {{c, 0, -s}, {0, 1, 0}, {s, 0, c}, {0, 0, 0}}; }
static inline Fr aboutZ(double a) { const double c = fcos(a), s = fsin(a); return {{c, s, 0}, {-s, c, 0}, {0, 0, 1}, {0, 0, 0}}; }
static inline Fr to(V3 t) { Fr M = HERE; M.t = t; return M; }
static inline Fr moved(Fr M, V3 t) { M.t = M.t + t; return M; }
// +Y along dir, -Z as near forward as that allows
ONCE Fr along(V3 dir, V3 t) { const V3 y = unit(dir); V3 h = {0, 0, -1}; if (ab(dot(h, y)) > 0.97) h = ab(y.y) < 0.9 ? V3{0, 1, 0} : V3{1, 0, 0}; const V3 z = unit(h - y * dot(h, y)) * -1; return {unit(cross(y, z)), y, z, t}; }

// ---- one material's triangles, and a piece being added to them (its corners counted from its own first point until it's done)
struct Mat { Vec<float> P, N, C, W; Vec<u16> B; Vec<u32> ix; };
ONCE void facing(const float* p, int nv, const u32* ix, int ni, float* o) { // (three's computeVertexNormals: each corner's sum rounded as it's stored)
  memset(o, 0, nv * 12);
  for (int t = 0; t < ni; t += 3) { const int a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3; const double bx = p[b], by = p[b + 1], bz = p[b + 2], cx = p[c] - bx, cy = p[c + 1] - by, cz = p[c + 2] - bz, ax = p[a] - bx, ay = p[a + 1] - by, az = p[a + 2] - bz, x = cy * az - cz * ay, y = cz * ax - cx * az, z = cx * ay - cy * ax;
    const float a0 = (float)(o[a] + x), a1 = (float)(o[a + 1] + y), a2 = (float)(o[a + 2] + z), b0 = (float)(o[b] + x), b1 = (float)(o[b + 1] + y), b2 = (float)(o[b + 2] + z), c0 = (float)(o[c] + x), c1 = (float)(o[c + 1] + y), c2 = (float)(o[c + 2] + z); o[a] = a0; o[a + 1] = a1; o[a + 2] = a2; o[b] = b0; o[b + 1] = b1; o[b + 2] = b2; o[c] = c0; o[c + 1] = c1; o[c + 2] = c2; }
  for (int i = 0; i < nv * 3; i += 3) { const double x = o[i], y = o[i + 1], z = o[i + 2]; double l = sq(x * x + y * y + z * z); const double k = 1 / (l == 0 ? 1 : l); o[i] = (float)(x * k); o[i + 1] = (float)(y * k); o[i + 2] = (float)(z * k); }
}
struct Pen {
  Mat& m; const int v0, i0; bool own = false; // (own: its normals are given with its points)
  Pen(Mat& M) : m(M), v0(M.P.n / 3), i0(M.ix.n) {}
  int nv() const { return m.P.n / 3 - v0; }
  float* P(int v) { return m.P.p + (v0 + v) * 3; }
  float* N(int v) { return m.N.p + (v0 + v) * 3; }
  __attribute__((noinline)) int v(V3 p) { float* q = m.P.add(3); q[0] = (float)p.x; q[1] = (float)p.y; q[2] = (float)p.z; return m.P.n / 3 - 1 - v0; }
  __attribute__((noinline)) int v(V3 p, V3 n) { own = true; float* q = m.N.add(3); q[0] = (float)n.x; q[1] = (float)n.y; q[2] = (float)n.z; return v(p); }
  __attribute__((noinline)) void tri(int a, int b, int c) { u32* q = m.ix.add(3); q[0] = a; q[1] = b; q[2] = c; }
  void quad(int a, int b, int c, int d) { tri(a, b, c); tri(a, c, d); } // (round its edge)
  __attribute__((noinline)) void face() { m.N.add((v0 + nv()) * 3 - m.N.n); facing(P(0), nv(), m.ix.p + i0, m.ix.n - i0, N(0)); own = true; }
  __attribute__((noinline)) void flip() { for (int i = i0; i < m.ix.n; i += 3) { const u32 t = m.ix[i + 1]; m.ix[i + 1] = m.ix[i + 2]; m.ix[i + 2] = t; } if (own) for (int i = v0 * 3; i < m.N.n; i++) m.N[i] = -m.N[i]; }
  __attribute__((noinline)) void put(const Fr& M) { for (int i = 0, n = nv(); i < n; i++) { const V3 p = go(M, at3(P(i))); float* q = P(i); q[0] = (float)p.x; q[1] = (float)p.y; q[2] = (float)p.z; if (own) { const V3 k = unit(turn(M, at3(N(i)))); q = N(i); q[0] = (float)k.x; q[1] = (float)k.y; q[2] = (float)k.z; } } }
  __attribute__((noinline)) void scale(double x, double y, double z) { for (int i = 0, n = nv(); i < n; i++) { float* q = P(i); q[0] = (float)(q[0] * x); q[1] = (float)(q[1] * y); q[2] = (float)(q[2] * z); if (own) { q = N(i); const V3 k = unit({q[0] / x, q[1] / y, q[2] / z}); q[0] = (float)k.x; q[1] = (float)k.y; q[2] = (float)k.z; } } }
  // done: its corners counted from the material's first point, one colour, all on one bone (rgb, bone: 0, -1: it has its own)
  __attribute__((noinline)) void done(const float* rgb, int bone) {
    if (!own) face(); const int n = nv(); for (int i = i0; i < m.ix.n; i++) m.ix[i] += v0;
    if (rgb) { float* c = m.C.add(n * 3); for (int i = 0; i < n * 3; i += 3) { c[i] = rgb[0]; c[i + 1] = rgb[1]; c[i + 2] = rgb[2]; } }
    if (bone >= 0) { u16* b = m.B.add(n * 4); float* w = m.W.add(n * 4); memset(b, 0, n * 8); memset(w, 0, n * 16); for (int i = 0; i < n * 4; i += 4) { b[i] = bone; w[i] = 1; } }
  }
};

// ---- three's shapes
ONCE void lathe(Pen& G, const double (*p)[2], int n, int seg) {
  double N[32][2], px = 0, py = 0; for (int j = 0; j < n; j++) { if (j == n - 1) { N[j][0] = px; N[j][1] = py; continue; } double x = p[j + 1][1] - p[j][1], y = p[j][0] - p[j + 1][0]; const double cx = x, cy = y; if (j) { x += px; y += py; } double l = sq(x * x + y * y); if (l == 0) l = 1; N[j][0] = x / l; N[j][1] = y / l; px = cx; py = cy; }
  for (int i = 0; i <= seg; i++) { const double a = i * (1.0 / seg) * PI * 2, s = fsin(a), c = fcos(a); for (int j = 0; j < n; j++) G.v({p[j][0] * s, p[j][1], p[j][0] * c}, {N[j][0] * s, N[j][1], N[j][0] * c}); }
  for (int i = 0; i < seg; i++) for (int j = 0; j < n - 1; j++) { const int b = j + i * n; G.tri(b, b + n, b + 1); G.tri(b + n + 1, b + 1, b + n); }
}
ONCE void sphere(Pen& G, int w, int h, double p0 = 0, double pl = PI * 2, double t0 = 0, double tl = PI) {
  const double te = lo(t0 + tl, PI); double *s = anew<double>(w + 1), *c = anew<double>(w + 1); for (int x = 0; x <= w; x++) { const double a = p0 + (double)x / w * pl; s[x] = fsin(a); c[x] = fcos(a); }
  for (int y = 0; y <= h; y++) { const double a = t0 + (double)y / h * tl, st = fsin(a), ct = fcos(a); for (int x = 0; x <= w; x++) { const V3 p = {-c[x] * st, ct, s[x] * st}; G.v(p, unit(p)); } }
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { const int b = y * (w + 1) + x, a = b + 1, k = b + w + 1, d = k + 1; if (y || t0 > 0) G.tri(a, b, d); if (y != h - 1 || te < PI) G.tri(b, k, d); }
}
ONCE void torus(Pen& G, double R, double r, int rad, int tub, double arc) {
  for (int j = 0; j <= rad; j++) { const double v = (double)j / rad * PI * 2, cv = fcos(v), sv = fsin(v); for (int i = 0; i <= tub; i++) { const double u = (double)i / tub * arc, cu = fcos(u), su = fsin(u); const V3 p = {(R + r * cv) * cu, (R + r * cv) * su, r * sv}; G.v(p, unit(p - V3{R * cu, R * su, 0})); } }
  for (int j = 1; j <= rad; j++) for (int i = 1; i <= tub; i++) { const int a = (tub + 1) * j + i - 1, b = (tub + 1) * (j - 1) + i - 1, c = b + 1, d = a + 1; G.tri(a, b, d); G.tri(b, c, d); }
}
ONCE void cyl(Pen& G, double rt, double rb, double h, int seg) {
  const double sl = (rb - rt) / h; for (int y = 0; y < 2; y++) for (int x = 0; x <= seg; x++) { const double a = (double)x / seg * PI * 2, s = fsin(a), c = fcos(a), r = y ? rb : rt; G.v({r * s, y ? -h / 2 : h / 2, r * c}, unit({s, sl, c})); }
  for (int x = 0; x < seg; x++) { const int a = x, b = x + seg + 1; G.tri(a, b, a + 1); G.tri(b, b + 1, a + 1); }
  for (int e = 0; e < 2; e++) { const double sg = e ? -1 : 1, r = e ? rb : rt; const int m = G.v({0, h / 2 * sg, 0}, {0, sg, 0}); for (int x = 0; x <= seg; x++) { const double a = (double)x / seg * PI * 2; G.v({r * fsin(a), h / 2 * sg, r * fcos(a)}, {0, sg, 0}); }
    for (int x = 0; x < seg; x++) { const int i = m + 1 + x; if (e) G.tri(i + 1, i, m); else G.tri(i, i + 1, m); } }
}
ONCE void box(Pen& G, double sx, double sy, double sz, V3 c) {
  struct Side { int u, v, w; double a, b, d; }; const Side F[6] = {{2, 1, 0, -1, -1, 1}, {2, 1, 0, 1, -1, -1}, {0, 2, 1, 1, 1, 1}, {0, 2, 1, 1, -1, -1}, {0, 1, 2, 1, -1, 1}, {0, 1, 2, -1, -1, -1}}; const double S[3] = {sx, sy, sz};
  for (int k = 0; k < 6; k++) { const Side& f = F[k]; int at[4]; for (int i = 0; i < 4; i++) { double p[3], n[3] = {0, 0, 0}; p[f.u] = ((i & 1) - 0.5) * S[f.u] * f.a; p[f.v] = ((i >> 1) - 0.5) * S[f.v] * f.b; p[f.w] = S[f.w] / 2 * f.d; n[f.w] = f.d; at[i] = G.v(V3{p[0], p[1], p[2]} + c, {n[0], n[1], n[2]}); } G.tri(at[0], at[2], at[1]); G.tri(at[2], at[3], at[1]); }
}
// a capsule along +Y from 0 to L, r0 at the bottom, r1 at the top
ONCE void capsule(Pen& G, double L, double r0, double r1, int seg = 16, int ring = 5) {
  double p[16][2]; int n = 0; for (int i = 0; i <= ring; i++, n++) { const double a = -PI / 2 + (double)i / ring * PI / 2; p[n][0] = fcos(a) * r0; p[n][1] = fsin(a) * r0; } for (int i = 0; i <= ring; i++, n++) { const double a = (double)i / ring * PI / 2; p[n][0] = fcos(a) * r1 + 1e-4; p[n][1] = L + fsin(a) * r1; }
  p[0][0] = p[n - 1][0] = 1e-4; lathe(G, p, n, seg);
}
// a smooth line through points (three's centripetal CatmullRomCurve3), and how far along it a place is (src/tubeFast.js)
struct Path {
  static constexpr int DIV = 200; const V3* p; int n; bool cl; V3 (*K)[4]; u8* has; double L[DIV + 1];
  __attribute__((noinline)) Path(const V3* P, int N, bool closed) : p(P), n(N), cl(closed) { K = (V3(*)[4])aalloc((n + 1) * sizeof(V3) * 4); has = azero<u8>(n + 1); V3 q = at(0); double s = 0; L[0] = 0; for (int i = 1; i <= DIV; i++) { const V3 r = at((double)i / DIV); s += len(r - q); L[i] = s; q = r; } }
  __attribute__((noinline)) void stretch(int l) {
    const V3 b = p[l % n], c = p[(l + 1) % n]; const bool own = !cl && l == 0, end = !cl && l + 2 >= n; V3 a = own ? p[0] - p[1] + p[0] : p[(l - 1) % n]; const V3 d = end ? p[n - 1] - p[n - 2] + p[n - 1] : p[(l + 2) % n]; if (own && end) a = d;
    double e = sq(len(b - a)), m = sq(len(c - b)), i = sq(len(d - c)); if (m < 1e-4) m = 1; if (e < 1e-4) e = m; if (i < 1e-4) i = m;
    const V3 t1 = ((b - a) * (1 / e) - (c - a) * (1 / (e + m)) + (c - b) * (1 / m)) * m, t2 = ((c - b) * (1 / m) - (d - b) * (1 / (m + i)) + (d - c) * (1 / i)) * m; V3* k = K[l]; k[0] = b; k[1] = t1; k[2] = b * -3 + c * 3 - t1 * 2 - t2; k[3] = b * 2 - c * 2 + t1 + t2; has[l] = 1;
  }
  __attribute__((noinline)) V3 at(double t) { const double s = (n - (cl ? 0 : 1)) * t; int l = (int)fl(s); double c = s - l; if (cl) { if (!l) l = n; } else if (c == 0 && l == n - 1) { l = n - 2; c = 1; } if (!has[l]) stretch(l); const V3* k = K[l]; return k[0] + k[1] * c + k[2] * (c * c) + k[3] * (c * c * c); }
  __attribute__((noinline)) V3 dir(double t) { return unit(at(lo(1, t + 1e-4)) - at(hi(0, t - 1e-4))); }
  double u(double u) const { const double s = u * L[DIV]; int a = 0, b = DIV; while (a <= b) { const int i = (a + b) / 2; const double d = L[i] - s; if (d < 0) a = i + 1; else if (d > 0) b = i - 1; else { b = i; break; } } const double q = L[b]; return q == s ? (double)b / DIV : (b + (s - q) / (L[b + 1] - q)) / DIV; }
};
ONCE V3 spun(V3 n, V3 a, double th) { const double c = fcos(th), s = fsin(th); return n * c + cross(a, n) * s + a * (dot(a, n) * (1 - c)); }
ONCE void tube(Pen& G, const V3* pts, int n, bool closed, int T, double r, int R) {
  Path C(pts, n, closed); V3 *P = anew<V3>(T + 1), *D = anew<V3>(T + 1), *N = anew<V3>(T + 1);
  for (int i = 0; i <= T; i++) { const double t = C.u((double)i / T); D[i] = C.dir(t); P[i] = C.at(t);
    if (!i) { const V3 d = D[0]; const double x = ab(d.x), y = ab(d.y), z = ab(d.z); double m = x; V3 e = {1, 0, 0}; if (y <= m) { m = y; e = {0, 1, 0}; } if (z <= m) e = {0, 0, 1}; N[0] = cross(d, unit(cross(d, e))); continue; }
    const V3 v = cross(D[i - 1], D[i]); const double l = len(v); N[i] = l > 2.220446049250313e-16 ? spun(N[i - 1], v * (1 / l), facos(clampd(dot(D[i - 1], D[i]), -1, 1))) : N[i - 1]; }
  if (closed) { double th = facos(clampd(dot(N[0], N[T]), -1, 1)) / T; if (dot(D[0], cross(N[0], N[T])) > 0) th = -th; for (int i = 1; i <= T; i++) N[i] = spun(N[i], D[i], th * i); P[T] = P[0]; D[T] = D[0]; N[T] = N[0]; }
  for (int i = 0; i <= T; i++) { const V3 b = cross(D[i], N[i]); for (int j = 0; j <= R; j++) { const double a = (double)j / R * PI * 2; const V3 k = unit(N[i] * -fcos(a) + b * fsin(a)); G.v(P[i] + k * r, k); } }
  for (int t = 1; t <= T; t++) for (int e = 1; e <= R; e++) { const int a = (R + 1) * (t - 1) + e - 1, b = a + R + 1, c = b + 1, d = a + 1; G.tri(a, b, d); G.tri(b, c, d); }
}
// a round tube along a closed run of points (a rolled edge)
ONCE void tubeLoop(Pen& G, const V3* p, int n, double r, int seg = 8) {
  V3 k = {0, 0, 0}; for (int j = 0; j < n; j++) { const V3 t = unit(p[(j + 1) % n] - p[(j + n - 1) % n]); if (!j) k = ab(t.y) < 0.9 ? V3{0, 1, 0} : V3{1, 0, 0}; k = unit(k - t * dot(k, t)); const V3 b = cross(t, k); for (int q = 0; q < seg; q++) { const double a = (double)q / seg * PI * 2; G.v(p[j] + k * (fcos(a) * r) + b * (fsin(a) * r)); } }
  for (int j = 0; j < n; j++) for (int q = 0; q < seg; q++) { const int a = j * seg + q, b = j * seg + (q + 1) % seg, c = ((j + 1) % n) * seg + q, d = ((j + 1) % n) * seg + (q + 1) % seg; G.tri(a, b, c); G.tri(b, d, c); }
}
// a grid nu x nv of points already in the piece, from its point b on; up: which way it faces
ONCE void sheet(Pen& G, int b, int nu, int nv, bool up) { for (int j = 0; j < nv; j++) for (int i = 0; i < nu; i++) { const int a = b + j * (nu + 1) + i, c = a + nu + 1; if (up) { G.tri(a, a + 1, c + 1); G.tri(a, c + 1, c); } else { G.tri(a, c + 1, a + 1); G.tri(a, c, c + 1); } } }
// The open edges of a piece's triangles (its edges with one triangle), as loops of its points
struct Loops { Vec<i32> at, v; int n() const { return at.n - 1; } int size(int k) const { return at[k + 1] - at[k]; } };
ONCE Loops openEdges(const u32* ix, int ni, int nv) {
  IMap E = {}; E.init(ni); Vec<i32> uses; int* e = anew<int>(ni); auto to = [&](int i) { return (int)ix[i % 3 == 2 ? i - 2 : i + 1]; };
  for (int i = 0; i < ni; i++) { i64 a = ix[i], b = to(i); if (a > b) { const i64 t = a; a = b; b = t; } const i64 k = a << 32 | b; int h = E.get(k); if (h < 0) { h = uses.n; E.set(k, h); uses.push(0); } uses[h]++; e[i] = h; }
  i32* next = anew<i32>(nv); memset(next, 0xff, nv * 4); Vec<i32> from; for (int i = 0; i < ni; i++) if (uses[e[i]] == 1) { const int a = ix[i]; if (next[a] < 0) from.push(a); next[a] = to(i); }
  Loops L; L.at.push(0); u8* seen = azero<u8>(nv); for (int k = 0; k < from.n; k++) { int v = from[k]; if (seen[v]) continue; const int n0 = L.v.n; while (v >= 0 && !seen[v]) { seen[v] = 1; L.v.push(v); v = next[v]; } if (L.v.n - n0 > 4) L.at.push(L.v.n); else L.v.n = n0; } return L;
}
}

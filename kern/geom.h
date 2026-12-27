// three's plain shapes, for what is made here of a few of them (a street's signals, a helicopter, debris): their corners, normals, places in a picture and triangles in its order, moved and put
// together as it does, each step rounded where it stores (src/threeFast.js), so that what was made of them in JavaScript is the same to the bit (tools/test/thingsk.js).
//   Shape B; const int k = B.at(); B.box(1, 2, 3); B.moved(k, geom::shift(0, 1, 0)); B.tint(k, 0xff0000);   (all from corner k on)
#pragma once
#include "mem.h"
#include "pen.h"
namespace game {
namespace geom {
struct Mat4 { double e[16]; }; // (three's: by columns)
static Mat4 shift(double x, double y, double z) { return {{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1}}; }
static Mat4 sized(double x, double y, double z) { return {{x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1}}; }
static Mat4 turned(int axis, double a) { const double c = fcos(a), s = fsin(a); if (axis == 0) return {{1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1}}; if (axis == 1) return {{c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1}}; return {{c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}}; }
static Mat4 times(const Mat4& A, const Mat4& B) { Mat4 o; for (int c = 0; c < 4; c++) for (int r = 0; r < 4; r++) o.e[c * 4 + r] = A.e[r] * B.e[c * 4] + A.e[4 + r] * B.e[c * 4 + 1] + A.e[8 + r] * B.e[c * 4 + 2] + A.e[12 + r] * B.e[c * 4 + 3]; return o; }
// the way normals turn with it (Matrix3.getNormalMatrix)
static void normalOf(const Mat4& M, double* o) {
  const double *t = M.e, a = t[0], b = t[1], c = t[2], d = t[4], e = t[5], f = t[6], g = t[8], h = t[9], i = t[10], p = i * e - f * h, q = f * g - i * d, r = h * d - e * g, det = a * p + b * q + c * r, k = det != 0 ? 1 / det : 0;
  const double n[9] = {p * k, (c * h - i * b) * k, (f * b - c * e) * k, q * k, (i * a - c * g) * k, (c * d - f * a) * k, r * k, (b * g - h * a) * k, (e * a - b * d) * k}; for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) o[y * 3 + x] = n[x * 3 + y];
}
static void place(float* p, int n, const Mat4& M) { const double* m = M.e; for (int q = 0; q < n * 3; q += 3) { const double x = p[q], y = p[q + 1], z = p[q + 2], s = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]); for (int k = 0; k < 3; k++) p[q + k] = (float)((m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]) * s); } }
static void turn(float* p, int n, const Mat4& M) { double m[9]; normalOf(M, m); for (int q = 0; q < n * 3; q += 3) { const double x = p[q], y = p[q + 1], z = p[q + 2], X = m[0] * x + m[3] * y + m[6] * z, Y = m[1] * x + m[4] * y + m[7] * z, Z = m[2] * x + m[5] * y + m[8] * z, l = sq(X * X + Y * Y + Z * Z), s = 1 / (l != 0 ? l : 1); p[q] = (float)(X * s); p[q + 1] = (float)(Y * s); p[q + 2] = (float)(Z * s); } }
// how far a shape goes from its own middle point, as three has it (its box's middle, then the farthest corner from there); mid: how far that middle is from its place
static double round(const float* p, int n, double& mid) {
  double b[6] = {INF, INF, INF, -INF, -INF, -INF}, c[3], r = 0; for (int i = 0; i < n * 3; i++) { const int e = i % 3; if (p[i] < b[e]) b[e] = p[i]; if (p[i] > b[e + 3]) b[e + 3] = p[i]; } for (int e = 0; e < 3; e++) c[e] = (b[e] + b[e + 3]) * 0.5;
  for (int i = 0; i < n * 3; i += 3) { const double x = c[0] - p[i], y = c[1] - p[i + 1], z = c[2] - p[i + 2], d = x * x + y * y + z * z; if (d > r) r = d; } mid = sq(c[0] * c[0] + c[1] * c[1] + c[2] * c[2]); return sq(r);
}
// a colour as it is lit by, of one as it is written
static double linear(u32 c) { const double x = (c & 255) / 255.0; return x < 0.04045 ? x * 0.0773993808 : fpow(x * 0.9478672986 + 0.0521327014, 2.4); }

struct Shape {
  Vec<float> P, N, U, C; Vec<u32> I;
  int at() const { return P.n / 3; }
  void corner(double x, double y, double z, double nx, double ny, double nz, double u, double v) { float* p = P.add(3); p[0] = (float)x; p[1] = (float)y; p[2] = (float)z; p = N.add(3); p[0] = (float)nx; p[1] = (float)ny; p[2] = (float)nz; p = U.add(2); p[0] = (float)u; p[1] = (float)v; }
  void tri(int a, int b, int c) { u32* q = I.add(3); q[0] = (u32)a; q[1] = (u32)b; q[2] = (u32)c; }
  void moved(int k, const Mat4& M) { place(P.p + k * 3, at() - k, M); turn(N.p + k * 3, at() - k, M); }
  void tint(int k, u32 c) { while (C.n < k * 3) C.push(1); while (C.n < P.n) { C.push((float)linear(c >> 16)); C.push((float)linear(c >> 8)); C.push((float)linear(c)); } }
  // its triangles' corners, in as few bytes as they go in (wide)
  const void* corners(int& wide) const { wide = 4; if (at() > 65535) return I.p; wide = 2; u16* o = anew<u16>(I.n + 1); for (int i = 0; i < I.n; i++) o[i] = (u16)I.p[i]; return o; }
  double reach(double k = 1) const { double m; const double r = round(P.p, at(), m); return r * k + m; }
  Box box() const { Box B; double b[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int i = 0; i < P.n; i++) { const int e = i % 3; b[e] = lo(b[e], P.p[i]); b[e + 3] = hi(b[e + 3], P.p[i]); } for (int e = 0; e < 3; e++) { B.c[e] = (float)((b[e] + b[e + 3]) / 2); B.h[e] = (float)((b[e + 3] - b[e]) / 2 + 1e-3); } return B; }

  void box(double w, double h, double d) {
    struct Face { i8 u, v, f, su, sv, sf; }; static const Face F[6] = {{2, 1, 0, -1, -1, 1}, {2, 1, 0, 1, -1, -1}, {0, 2, 1, 1, 1, 1}, {0, 2, 1, 1, -1, -1}, {0, 1, 2, 1, -1, 1}, {0, 1, 2, -1, -1, -1}}; const double S[3] = {w, h, d};
    for (const Face& f : F) { const int a = at(); for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { double p[3], q[3] = {0, 0, 0}; p[f.u] = (x * S[f.u] - S[f.u] / 2) * f.su; p[f.v] = (y * S[f.v] - S[f.v] / 2) * f.sv; p[f.f] = S[f.f] / 2 * f.sf; q[f.f] = f.sf; corner(p[0], p[1], p[2], q[0], q[1], q[2], x, 1 - y); } tri(a, a + 2, a + 1); tri(a + 2, a + 3, a + 1); }
  }
  // (rt: at the top; 0: a cone, with no lid there; hs: so many steps up its side; open: no lids)
  void cylinder(double rt, double rb, double h, int seg, int hs = 1, bool open = false, double t0 = 0, double tl = PI * 2) { /* (t0, tl: from where round it, how far: of an open one) */
    const double lean = (rb - rt) / h, half = h / 2; const int a = at(); for (int y = 0; y <= hs; y++) { const double w = (double)y / hs, r = w * (rb - rt) + rt; for (int x = 0; x <= seg; x++) { const double u = (double)x / seg, t = u * tl + t0, s = fsin(t), c = fcos(t), l = 1 / sq(s * s + lean * lean + c * c); corner(r * s, -w * h + half, r * c, s * l, lean * l, c * l, u, 1 - w); } }
    for (int x = 0; x < seg; x++) for (int y = 0; y < hs; y++) { const int p = a + y * (seg + 1) + x, q = p + seg + 1; if (rt > 0 || y) tri(p, q, p + 1); if (rb > 0 || y != hs - 1) tri(q, q + 1, p + 1); }
    if (open) return;
    for (int e = 0; e < 2; e++) { const double r = e ? rb : rt, g = e ? -1 : 1; if (!(r > 0)) continue; const int m = at(); for (int x = 1; x <= seg; x++) corner(0, half * g, 0, 0, g, 0, 0.5, 0.5); const int o = at(); for (int x = 0; x <= seg; x++) { const double t = (double)x / seg * (PI * 2) + 0, c = fcos(t), s = fsin(t); corner(r * s, half * g, r * c, 0, g, 0, c * 0.5 + 0.5, s * 0.5 * g + 0.5); } for (int x = 0; x < seg; x++) if (e) tri(o + x + 1, o + x, m + x); else tri(o + x, o + x + 1, m + x); }
  }
  void sphere(double r, int w, int h, double p0 = 0, double pl = PI * 2, double t0 = 0, double tl = PI) {
    const double te = lo(t0 + tl, PI); const int a0 = at(); for (int y = 0; y <= h; y++) { const double v = (double)y / h, off = !y && t0 == 0 ? 0.5 / w : y == h && te == PI ? -0.5 / w : 0; for (int x = 0; x <= w; x++) { const double u = (double)x / w, s = fsin(t0 + v * tl), X = -r * fcos(p0 + u * pl) * s, Y = r * fcos(t0 + v * tl), Z = r * fsin(p0 + u * pl) * s, l = sq(X * X + Y * Y + Z * Z), k = 1 / (l != 0 ? l : 1); corner(X, Y, Z, X * k, Y * k, Z * k, u + off, 1 - v); } }
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { const int b = a0 + y * (w + 1) + x, a = b + 1, c = b + w + 1, d = c + 1; if (y || t0 > 0) tri(a, b, d); if (y != h - 1 || te < PI) tri(b, c, d); }
  }
  // (its profile, outermost first to last, turned round: each stretch's two ends face half way to the next one's)
  void lathe(const double (*p)[2], int n, int seg) {
    double* N_ = anew<double>(n * 2); double px = 0, py = 0; for (int j = 0; j < n; j++) { if (j == n - 1) { N_[j * 2] = px; N_[j * 2 + 1] = py; continue; } double x = p[j + 1][1] - p[j][1], y = p[j][0] - p[j + 1][0]; const double cx = x, cy = y; if (j) { x += px; y += py; } double l = sq(x * x + y * y); if (l == 0) l = 1; N_[j * 2] = x / l; N_[j * 2 + 1] = y / l; px = cx; py = cy; }
    const int a = at(); for (int i = 0; i <= seg; i++) { const double t = i * (1.0 / seg) * PI * 2, s = fsin(t), c = fcos(t); for (int j = 0; j < n; j++) corner(p[j][0] * s, p[j][1], p[j][0] * c, N_[j * 2] * s, N_[j * 2 + 1], N_[j * 2] * c, (double)i / seg, (double)j / (n - 1)); }
    for (int i = 0; i < seg; i++) for (int j = 0; j < n - 1; j++) { const int b = a + j + i * n; tri(b, b + n, b + 1); tri(b + n + 1, b + 1, b + n); }
  }
  void torus(double r, double tube, int rs, int ts) {
    const int a = at(); for (int j = 0; j <= rs; j++) for (int i = 0; i <= ts; i++) { const double u = (double)i / ts * (PI * 2), v = (double)j / rs * PI * 2, x = (r + tube * fcos(v)) * fcos(u), y = (r + tube * fcos(v)) * fsin(u), z = tube * fsin(v); const V3 n = unit(V3{x, y, z} - V3{r * fcos(u), r * fsin(u), 0}); corner(x, y, z, n.x, n.y, n.z, (double)i / ts, (double)j / rs); }
    for (int j = 1; j <= rs; j++) for (int i = 1; i <= ts; i++) { const int m = a + (ts + 1) * j + i - 1, x = a + (ts + 1) * (j - 1) + i - 1; tri(m, x, m + 1); tri(x, x + 1, m + 1); }
  }
  void circle(double r, int seg) { const int m = at(); corner(0, 0, 0, 0, 0, 1, 0.5, 0.5); for (int s = 0; s <= seg; s++) { const double t = 0 + (double)s / seg * (PI * 2), x = (float)(r * fcos(t)), y = (float)(r * fsin(t)); corner(x, y, 0, 0, 0, 1, (r * fcos(t) / r + 1) / 2, (r * fsin(t) / r + 1) / 2); } for (int i = 1; i <= seg; i++) tri(m + i, m + i + 1, m); }
  // (each three corners in order a triangle of their own, facing its own way: computeVertexNormals of one with no list of them)
  void flat() { for (int t = 0; t + 8 < P.n; t += 9) { const float* p = P.p + t; const double bx = p[3], by = p[4], bz = p[5], cx = p[6] - bx, cy = p[7] - by, cz = p[8] - bz, ax = p[0] - bx, ay = p[1] - by, az = p[2] - bz; const double n[3] = {(float)(cy * az - cz * ay), (float)(cz * ax - cx * az), (float)(cx * ay - cy * ax)}, l = sq(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]), k = 1 / (l != 0 ? l : 1); for (int i = 0; i < 9; i++) N.p[t + i] = (float)(n[i % 3] * k); } }
  // (each corner facing the way of the triangles it is in, the larger ones more: computeVertexNormals of one with a list)
  void smooth() {
    for (int i = 0; i < N.n; i++) N.p[i] = 0; for (int t = 0; t < I.n; t += 3) { const u32 *q = I.p + t, a = q[0] * 3, b = q[1] * 3, c = q[2] * 3; const float* p = P.p; const double bx = p[b], by = p[b + 1], bz = p[b + 2], cx = p[c] - bx, cy = p[c + 1] - by, cz = p[c + 2] - bz, ax = p[a] - bx, ay = p[a + 1] - by, az = p[a + 2] - bz, n[3] = {cy * az - cz * ay, cz * ax - cx * az, cx * ay - cy * ax};
      for (int e = 0; e < 3; e++) { float* o = N.p + e; const double u = o[a] + n[e], v = o[b] + n[e], w = o[c] + n[e]; o[a] = (float)u; o[b] = (float)v; o[c] = (float)w; } } /* (all three read before any is written: a corner used twice gains it once) */
    for (int i = 0; i < N.n; i += 3) { float* o = N.p + i; const double x = o[0], y = o[1], z = o[2], l = sq(x * x + y * y + z * z), k = 1 / (l != 0 ? l : 1); o[0] = (float)(x * k); o[1] = (float)(y * k); o[2] = (float)(z * k); }
  }
  void plane(double w, double h) { const int a = at(); for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) corner(x * w - w / 2, -(y * h - h / 2), 0, 0, 0, 1, x, 1 - y); tri(a, a + 2, a + 1); tri(a + 2, a + 3, a + 1); }
};
}
}

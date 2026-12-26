// Drawing on a picture kept in memory: filled and stroked shapes with smooth edges, clips, a turned photograph, letters. What the cockpit's glass screens and the head-up display's
// numbers are drawn with (screens.h). A shape is laid down as how much of each pixel it covers (its edges' signed areas, summed along each row), so what touches meets without a seam;
// strokes are their pieces, all wound the same way. Lengths are pixels, angles radians clockwise from the right, colours 0xrrggbb as the screen shows them.
#pragma once
#include "mem.h"
#include "letters.h"
namespace game {
static inline float lof(float a, float b) { return a < b ? a : b; }
static inline float hif(float a, float b) { return a > b ? a : b; }
__attribute__((no_builtin("strlen"))) static int span(const char* s) { int n = 0; while (s[n]) n++; return n; }
enum Face { MONO, SANS }; enum Side { LEFT, MIDDLE, RIGHT };
// a few words being put together
struct Say {
  char b[64]; int n = 0;
  Say& ch(char c) { if (n < 63) b[n++] = c; return *this; }
  Say& s(const char* t) { while (*t) ch(*t++); return *this; }
  __attribute__((noinline)) Say& i(double v, int wide = 0) { v = jround(v); if (v < 0) { ch('-'); v = -v; } if (!(v < 1e15)) return s("--"); char d[20]; int k = 0; do { const double q = fl(v / 10); d[k++] = (char)('0' + (int)(v - q * 10)); v = q; } while (v > 0); while (k < wide) d[k++] = '0'; while (k) ch(d[--k]); return *this; }
  __attribute__((noinline)) Say& f(double v, int places) { double z = 1; for (int k = 0; k < places; k++) z *= 10; double t = jround(ab(v) * z); if (!(t < 1e15)) return s("--"); if (v < 0 && t > 0) ch('-'); const double w = fl(t / z); i(w); if (places) { ch('.'); i(t - w * z, places); } return *this; }
};
// (for the tests: each thing drawn, as a row: 0 filled, 1 stroked, 2 written, 3 a clip, 4 a photograph; its colour, how solid; the box round its path, or where it's written, how big and to
// which side; how wide its line; what it says)
struct Told { double what, col, a, x0, y0, x1, y1, wide, n; char s[64]; }; static Told* TOLD = 0; static int nTold = 0;
struct Ink {
  u8* px; int w, h, ch; // (ch: bytes a pixel: 4, or 1: only how bright)
  struct Hold { int x0, y0, x1, y1; const u8* mask; double a, b, e, f; } o; // (what it may touch, the shape it's kept inside, how it's turned and moved: x a - y b + e, x b + y a + f)
  struct Edge { float x0, y0, x1, y1; }; struct Pt { double x, y; };
  Vec<Edge> E; Vec<Pt> P; Vec<int> S; float* sum; double dash = 0, gap = 0; // (P: the path's points; S: where each of its lines begins, * 2, + 1: closed)
  Ink(u8* to, int wide, int high, int bytes) : px(to), w(wide), h(high), ch(bytes) { o = {0, 0, wide, high, 0, 1, 0, 0, 0}; sum = anew<float>((wide + 2) * high); memset(sum, 0, (u32)((wide + 2) * high) * 4); }
  void tell(int what, u32 col, double a, double wide = 0) { if (!TOLD || nTold >= 4000) return; Told& t = TOLD[nTold++]; t = {(double)what, (double)col, a, 1e9, 1e9, -1e9, -1e9, wide, 0, {}}; for (int k = 0; k < P.n; k++) { t.x0 = lo(t.x0, P[k].x); t.y0 = lo(t.y0, P[k].y); t.x1 = hi(t.x1, P[k].x); t.y1 = hi(t.y1, P[k].y); } }
  // ---- where
  void move(double x, double y) { o.e += x * o.a - y * o.b; o.f += x * o.b + y * o.a; }
  void turn(double t) { const double c = fcos(t), s = fsin(t), a = o.a, b = o.b; o.a = a * c - b * s; o.b = b * c + a * s; }
  void within(double x, double y, double wide, double high) { if (TOLD) { path().box(x, y, wide, high); tell(3, 0, 1); } o.x0 = (int)hi(o.x0, jround(x + o.e)); o.y0 = (int)hi(o.y0, jround(y + o.f)); o.x1 = (int)lo(o.x1, jround(x + o.e + wide)); o.y1 = (int)lo(o.y1, jround(y + o.f + high)); } // (before any turn)
  // ---- a path
  Ink& path() { P.n = S.n = 0; return *this; }
  Ink& to(double x, double y) { S.push(P.n * 2); return line(x, y); }
  __attribute__((noinline)) Ink& line(double x, double y) { if (!S.n) S.push(P.n * 2); P.push({x * o.a - y * o.b + o.e, x * o.b + y * o.a + o.f}); return *this; }
  Ink& close() { S[S.n - 1] |= 1; return *this; }
  __attribute__((noinline)) Ink& arc(double x, double y, double r, double a0, double a1) { const int n = (int)lo(200, hi(2, -fl(-ab(a1 - a0) * sq(hi(1, r)) * 1.2))); for (int k = 0; k <= n; k++) { const double t = a0 + (a1 - a0) * k / n; line(x + fcos(t) * r, y + fsin(t) * r); } return *this; }
  Ink& box(double x, double y, double wide, double high) { return to(x, y).line(x + wide, y).line(x + wide, y + high).line(x, y + high).close(); }
  __attribute__((noinline)) Ink& round(double x, double y, double wide, double high, double r) { r = lo(r, lo(wide, high) / 2); const double q = PI / 2; S.push(P.n * 2); return arc(x + r, y + r, r, 2 * q, 3 * q).arc(x + wide - r, y + r, r, 3 * q, 4 * q).arc(x + wide - r, y + high - r, r, 0, q).arc(x + r, y + high - r, r, q, 2 * q).close(); }
  // ---- laid down
  void edge(const Pt& a, const Pt& b) { E.push({(float)a.x, (float)a.y, (float)b.x, (float)b.y}); }
  __attribute__((noinline)) void piece(const Pt* q, int n) { double A = 0; for (int k = 0; k < n; k++) { const Pt &a = q[k], &b = q[(k + 1) % n]; A += a.x * b.y - b.x * a.y; } for (int k = 0; k < n; k++) A < 0 ? edge(q[(k + 1) % n], q[k]) : edge(q[k], q[(k + 1) % n]); }
  // the edges' cover, handed to put(pixel's place, x, y, 0..1), and forgotten
  template <class F> void cover(F put) {
    float lx = 1e9f, ly = 1e9f, hx = -1e9f, hy = -1e9f; for (int k = 0; k < E.n; k++) { const Edge& e = E[k]; lx = lof(lx, lof(e.x0, e.x1)); hx = hif(hx, hif(e.x0, e.x1)); ly = lof(ly, lof(e.y0, e.y1)); hy = hif(hy, hif(e.y0, e.y1)); }
    const int X0 = (int)hi(o.x0, fl(lx)), X1 = (int)lo(o.x1, fl(hx) + 1), Y0 = (int)hi(o.y0, fl(ly)), Y1 = (int)lo(o.y1, fl(hy) + 1), W = X1 - X0; if (!(W > 0 && Y1 > Y0)) { E.n = 0; return; }
    for (int k = 0; k < E.n; k++) {
      Edge e = E[k]; if (e.y0 == e.y1) continue; const float way = e.y0 < e.y1 ? 1.f : -1.f; if (way < 0) e = {e.x1, e.y1, e.x0, e.y0}; const float dx = (e.x1 - e.x0) / (e.y1 - e.y0); float y = e.y0, x = e.x0; if (y < Y0) { x += dx * (Y0 - y); y = (float)Y0; }
      const float end = lof(e.y1, (float)Y1);
      for (int r = (int)y; y < end; r++) { // (a row at a time: what of it lies right of the edge)
        const float to = lof(end, (float)(r + 1)), dy = to - y, nx = x + dx * dy, d = dy * way; float a = lof(x, nx) - X0, b = hif(x, nx) - X0; y = to; x = nx; if (a >= W) continue; a = hif(a, 0); b = lof(hif(b, 0), (float)W);
        float* q = sum + (r * (w + 2)); const int i = (int)a, j = (int)__builtin_ceilf(b); if (j <= i + 1) { const float m = (a + b) * 0.5f - i; q[i] += d * (1 - m); q[i + 1] += d * m; continue; }
        const float s = 1 / (b - a), fa = a - i, a0 = 0.5f * s * (1 - fa) * (1 - fa), fb = b - j + 1, am = 0.5f * s * fb * fb; q[i] += d * a0; if (j == i + 2) q[i + 1] += d * (1 - a0 - am); else { const float a1 = s * (1.5f - fa); q[i + 1] += d * (a1 - a0); for (int c = i + 2; c < j - 1; c++) q[c] += d * s; const float a2 = a1 + (j - i - 3) * s; q[j - 1] += d * (1 - a2 - am); } q[j] += d * am;
      }
    }
    E.n = 0; for (int r = Y0; r < Y1; r++) { float *q = sum + (r * (w + 2)), a = 0; for (int c = 0; c < W; c++) { a += q[c]; q[c] = 0; const float v = lof(__builtin_fabsf(a), 1); if (v > 0.004f) put(r * w + X0 + c, X0 + c, r, v); } q[W] = q[W + 1] = 0; }
  }
  void dab(int at, u32 col, float a) { u8* p = px + (at * ch); if (o.mask) a *= o.mask[at] * (1 / 255.f); if (ch == 1) { p[0] = (u8)(p[0] + ((float)(col >> 16) - p[0]) * a + 0.5f); return; } for (int k = 0; k < 3; k++) { const float c = (float)(col >> (16 - 8 * k) & 255); p[k] = (u8)(p[k] + (c - p[k]) * a + 0.5f); } p[3] = 255; }
  __attribute__((noinline)) void ink(u32 col, double a = 1, float bold = 1) { const float z = (float)a; cover([&](int at, int, int, float v) { dab(at, col, lof(v * bold, 1) * z); }); }
  __attribute__((noinline)) void lines() { for (int k = 0; k < S.n; k++) { const int a = S[k] >> 1, n = (k + 1 < S.n ? S[k + 1] >> 1 : P.n) - a; for (int q = 0; q < n; q++) edge(P[a + q], P[a + (q + 1) % n]); } }
  void fill(u32 col, double a = 1) { if (TOLD) tell(0, col, a); lines(); ink(col, a); }
  // as fill, strongest at x, y and gone at r
  __attribute__((noinline)) void glow(u32 col, double a, double x, double y, double r) { const double gx = x * o.a - y * o.b + o.e, gy = x * o.b + y * o.a + o.f; if (TOLD) tell(0, col, a); lines(); cover([&](int at, int c, int q, float v) { dab(at, col, (float)(v * a * hi(0, 1 - hyp2(c + 0.5 - gx, q + 0.5 - gy) / r))); }); }
  __attribute__((noinline)) void stroke(u32 col, double wide, double a = 1) { if (TOLD) tell(1, col, a, wide); if (dash > 0) dashes(); for (int k = 0; k < S.n; k++) { const int s = S[k] >> 1; band(P.p + s, (k + 1 < S.n ? S[k + 1] >> 1 : P.n) - s, S[k] & 1, wide / 2); } ink(col, a); }
  __attribute__((noinline)) void band(const Pt* q, int n, bool loop, double r) {
    struct Leg { Pt n; Pt d; bool ok; }; auto leg = [&](const Pt& a, const Pt& b) { const double x = b.x - a.x, y = b.y - a.y, l = hyp2(x, y); return l > 1e-6 ? Leg{{-y / l * r, x / l * r}, {x / l, y / l}, true} : Leg{{0, 0}, {0, 0}, false}; };
    const int m = loop ? n : n - 1; Leg was = loop ? leg(q[n - 1], q[0]) : Leg{{0, 0}, {0, 0}, false};
    for (int k = 0; k < m; k++) {
      const Pt &a = q[k], &b = q[(k + 1) % n]; const Leg g = leg(a, b); if (!g.ok) continue; const Pt B[4] = {{a.x + g.n.x, a.y + g.n.y}, {b.x + g.n.x, b.y + g.n.y}, {b.x - g.n.x, b.y - g.n.y}, {a.x - g.n.x, a.y - g.n.y}}; piece(B, 4);
      if (was.ok) { const double c = was.d.x * g.d.x + was.d.y * g.d.y, z = was.d.x * g.d.y - was.d.y * g.d.x, s = z > 0 ? -1 : 1; if (ab(z) > 1e-4) { const Pt u = {a.x + s * was.n.x, a.y + s * was.n.y}, v = {a.x + s * g.n.x, a.y + s * g.n.y}; const bool tip = 1 + c > 0.02; const Pt J[4] = {a, u, tip ? Pt{a.x + s * (was.n.x + g.n.x) / (1 + c), a.y + s * (was.n.y + g.n.y) / (1 + c)} : v, v}; piece(J, tip ? 4 : 3); } } // (a corner, drawn out to its point)
      was = g;
    }
  }
  __attribute__((noinline)) void dashes() { // (the path as its dashes)
    Vec<Pt> Q; Vec<int> R; for (int k = 0; k < S.n; k++) {
      const int a = S[k] >> 1, n = (k + 1 < S.n ? S[k + 1] >> 1 : P.n) - a, m = S[k] & 1 ? n : n - 1; double left = dash; bool on = true; R.push(Q.n * 2); Q.push(P[a]);
      for (int q = 0; q < m; q++) { Pt u = P[a + q]; const Pt v = P[a + (q + 1) % n]; double l = hyp2(v.x - u.x, v.y - u.y); while (l > left) { u = {u.x + (v.x - u.x) * left / l, u.y + (v.y - u.y) * left / l}; l -= left; if (!on) R.push(Q.n * 2); Q.push(u); on = !on; left = on ? dash : gap; } left -= l; if (on) Q.push(v); }
    } P.n = S.n = 0; for (int k = 0; k < Q.n; k++) P.push(Q[k]); for (int k = 0; k < R.n; k++) S.push(R[k]);
  }
  // from here on only inside the path
  __attribute__((noinline)) void clip() { if (TOLD) tell(3, 0, 1); u8* m = anew<u8>(w * h); memset(m, 0, (u32)(w * h)); lines(); const u8* was = o.mask; cover([&](int at, int, int, float v) { m[at] = (u8)(v * (was ? was[at] : 255) + 0.5f); }); o.mask = m; }
  // ---- the usual ones
  void wash(u32 col) { if (TOLD) { path().box(o.x0 - o.e, o.y0 - o.f, o.x1 - o.x0, o.y1 - o.y0); tell(0, col, 1); } for (int y = o.y0; y < o.y1; y++) for (int x = o.x0; x < o.x1; x++) dab(y * w + x, col, 1); }
  __attribute__((noinline)) void rect(double x, double y, double wide, double high, u32 col, double a = 1) { path().box(x, y, wide, high).fill(col, a); }
  __attribute__((noinline)) void frame(double x, double y, double wide, double high, u32 col, double lw) { path().box(x, y, wide, high).stroke(col, lw); }
  __attribute__((noinline)) void seg(double x0, double y0, double x1, double y1, u32 col, double lw) { path().to(x0, y0).line(x1, y1).stroke(col, lw); }
  __attribute__((noinline)) void ring(double x, double y, double r, double a0, double a1, u32 col, double lw) { path().arc(x, y, r, a0, a1).stroke(col, lw); }
  __attribute__((noinline)) void ring(double x, double y, double r, u32 col, double lw) { path().arc(x, y, r, 0, 2 * PI).close().stroke(col, lw); }
  __attribute__((noinline)) void disc(double x, double y, double r, u32 col, double a = 1) { path().arc(x, y, r, 0, 2 * PI).fill(col, a); }
  // what's there, seen through a coloured glass
  void tint(u32 col) { if (TOLD) { path().box(-o.e, -o.f, w, h); tell(0, col, 1); } for (int y = o.y0; y < o.y1; y++) for (int x = o.x0; x < o.x1; x++) { const int at = y * w + x; const float m = o.mask ? o.mask[at] / 255.f : 1; u8* p = px + (at * ch); for (int k = 0; k < 3; k++) p[k] = (u8)(p[k] * (1 + ((col >> (16 - 8 * k) & 255) / 255.f - 1) * m) + 0.5f); } }
  // a square photograph, n a side, `size` across from x, y
  __attribute__((noinline)) void photo(const u8* d, int n, double x, double y, double size, double a) {
    if (TOLD) { path().box(x, y, size, size); tell(4, 0, a); } const double k = n / size; for (int r = o.y0; r < o.y1; r++) for (int c = o.x0; c < o.x1; c++) {
      const double ux = c + 0.5 - o.e, uy = r + 0.5 - o.f, u = (ux * o.a + uy * o.b - x) * k, v = (uy * o.a - ux * o.b - y) * k; if (!(u >= 0 && v >= 0 && u < n && v < n)) continue; const double s = clampd(u - 0.5, 0, n - 1.001), t = clampd(v - 0.5, 0, n - 1.001); const int i = (int)s, j = (int)t; const float fs = (float)(s - i), ft = (float)(t - j);
      const u8 *p = d + ((j * n + i) * 4), *q = p + (n * 4); u32 col = 0; for (int e = 0; e < 3; e++) { const float top = p[e] + (p[e + 4] - p[e]) * fs, low = q[e] + (q[e + 4] - q[e]) * fs; col = col << 8 | (u32)(top + (low - top) * ft + 0.5f); } dab(r * w + c, col, (float)a);
    }
  }
  // ---- letters. s: UTF-8, n bytes; y: their capitals' middle
  static int letter(Face f, const char* s, int n, int& k) { const u8 c = (u8)s[k++]; int u = c; if (c >= 0x80) { int more = c >= 0xf0 ? 3 : c >= 0xe0 ? 2 : c >= 0xc0 ? 1 : 0; u = more ? c & (0x3f >> more) : '?'; while (more-- && k < n && ((u8)s[k] & 0xc0) == 0x80) u = u << 6 | (s[k++] & 0x3f); } if (u >= 32 && u < 127) return u - 32; return f == SANS && u >= 0xa1 && u <= 0xff ? u - 0xa1 + 95 : '?' - 32; } // (one it hasn't got: a question mark)
  static double wide(Face f, const char* s, int n, double size) { const i16* W = f == SANS ? letters::SANS_WIDE : letters::MONO_WIDE; double t = 0; for (int k = 0; k < n;) t += W[letter(f, s, n, k)]; return t * size / (double)letters::EM; }
  __attribute__((noinline)) void write(Face f, const char* s, int n, double x, double y, double size, u32 col, Side side = MIDDLE, double a = 1) {
    if (TOLD && nTold < 4000) { P.n = 0; tell(2, col, a, f); Told& t = TOLD[nTold - 1]; t.x0 = x * o.a - y * o.b + o.e; t.y0 = x * o.b + y * o.a + o.f; t.x1 = size; t.y1 = side; t.n = n; memcpy(t.s, s, (u32)lo(n, 64)); }
    using namespace letters; const u16* AT = f == SANS ? SANS_AT : MONO_AT; const i16 *W = f == SANS ? SANS_WIDE : MONO_WIDE, *D = f == SANS ? SANS_D : MONO_D; const double z = size / (double)EM; if (side != LEFT) x -= wide(f, s, n, size) * (side == MIDDLE ? 0.5 : 1); y += (f == SANS ? SANS_CAP : MONO_CAP) * z / 2; const int bits = 2 + (int)(size / 10);
    path(); for (int k = 0; k < n;) { const int g = letter(f, s, n, k); const i16 *q = D + AT[g], *e = D + AT[g + 1]; while (q < e) { const int m = *q++; loop(q, m, x, y, z, bits); q += m * 2; } x += W[g] * z; } lines(); ink(col, a, (float)hi(1, 1.45 - size * 0.02)); // (small ones a little bolder, or thin strokes go faint)
  }
  void text(Face f, const Say& s, double x, double y, double size, u32 col, Side side = MIDDLE, double a = 1) { write(f, s.b, s.n, x, y, size, col, side, a); }
  void text(Face f, const char* s, double x, double y, double size, u32 col, Side side = MIDDLE, double a = 1) { write(f, s, (int)span(s), x, y, size, col, side, a); }
  // one loop of a letter: between two handles in a row its outline passes halfway
  __attribute__((noinline)) void loop(const i16* q, int m, double x, double y, double z, int bits) {
    auto pt = [&](int k) { k %= m; return Pt{x + (q[k * 2] >> 1) * z, y - q[k * 2 + 1] * z}; }; auto on = [&](int k) { return q[(k % m) * 2] & 1; }; auto mid = [](Pt a, Pt b) { return Pt{(a.x + b.x) / 2, (a.y + b.y) / 2}; };
    int first = 0; while (first < m && !on(first)) first++; const bool none = first == m; Pt at = none ? mid(pt(0), pt(1)) : pt(first); if (none) first = 0; S.push(P.n * 2); line(at.x, at.y);
    for (int k = 1; k <= m; k++) { const int i = first + k; if (on(i)) { at = pt(i); line(at.x, at.y); continue; } const Pt c = pt(i), e = on(i + 1) ? pt(i + 1) : mid(c, pt(i + 1)); for (int b = 1; b <= bits; b++) { const double t = (double)b / bits, u = 1 - t; line(at.x * u * u + c.x * 2 * u * t + e.x * t * t, at.y * u * u + c.y * 2 * u * t + e.y * t * t); } at = e; if (on(i + 1)) k++; } close();
  }
};
EX(inkTold) Told* inkTold(int on) { AtHome s; if (on && !TOLD) TOLD = (Told*)halloc(4000 * sizeof(Told)); if (!on) { hfree(TOLD); TOLD = 0; } nTold = 0; return TOLD; }
EX(inkCount) int inkCount() { return nTold; }
}

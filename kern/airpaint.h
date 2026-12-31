// The airfield's pictures, painted when its layers are made (airside.h): a runway strip with its markings and numbers, the two
// taxiway pictures, the apron with its stand markings and names, the apron floodlights' pools; the asphalt's grain, the blast
// pads' chevrons, the fence's chain-link; the signs' faces and the terminal's name board. Painted as a 2D canvas would paint
// them (x right, y down, edges by how much of a texel they cover), stored bottom row first (v = 0). The lettering is the
// displays' own letters (ink.h, letters.h: as wide as Arial Bold's).
#pragma once
#include "ink.h"
#include "noise.h"
#include "airport.h"
namespace game { namespace airpaint {
static double flo(double x) { return fl(x); }
static double sqr(double x) { return sq(x); }
static double cl255(double v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
struct Rgb { double r, g, b; };
static constexpr Rgb rgb(u32 h) { return {(double)((h >> 16) & 255), (double)((h >> 8) & 255), (double)(h & 255)}; }
struct Pic {
  u8* o; int w, h;
  u8* at(int x, int y) const { return o + ((u32)(h - 1 - y) * w + x) * 4; }
  void put(int x, int y, const Rgb& c, double a) const { if (a <= 0) return; u8* p = at(x, y); if (a > 1) a = 1; p[0] = (u8)(p[0] + (c.r - p[0]) * a + 0.5); p[1] = (u8)(p[1] + (c.g - p[1]) * a + 0.5); p[2] = (u8)(p[2] + (c.b - p[2]) * a + 0.5); }
};
// the texels a span [a, b] touches, within n
struct Span { int a, b; };
static Span span(double a, double b, int n) { return {(int)flo(hi(0, a)), (int)lo(n, flo(b) + 1)}; }
static double over(double a, double b, int i) { return hi(0, lo(b, i + 1) - hi(a, i)); } // (how much of texel i lies in [a, b])
// every texel one colour up to amp / 2 lighter or darker: a 512 x 512 tile of it laid side by side, four texels a random number
static void grit(const Pic& P, u32 seed, u32 hex, double amp) {
  const int G = 512; u32 *px = anew<u32>(G * G), C[256]; const Rgb c = rgb(hex);
  for (int i = 0; i < 256; i++) { const double k = ((i + 0.5) / 256 - 0.5) * amp; C[i] = 0xff000000u | (u32)(int)(cl255(c.b + k + 0.5)) << 16 | (u32)(int)(cl255(c.g + k + 0.5)) << 8 | (u32)(int)(cl255(c.r + k + 0.5)); }
  u32 n = (seed * 0x9E3779B9u) | 1; for (int i = 0; i < G * G; i += 4) { n ^= n << 13; n ^= n >> 17; n ^= n << 5; px[i] = C[n & 255]; px[i + 1] = C[(n >> 8) & 255]; px[i + 2] = C[(n >> 16) & 255]; px[i + 3] = C[n >> 24]; }
  for (int y = 0; y < P.h; y++) for (int x = 0; x < P.w; x += G) memcpy(P.at(x, y), px + (y % G) * G, (P.w - x < G ? P.w - x : G) * 4);
}
// (the wholly covered columns of a row blended four bytes a texel in whole numbers: most of a painting is its big patches)
static void rect(const Pic& P, double x, double y, double w, double h, const Rgb& c, double a = 1) {
  const Span X = span(x, x + w, P.w), Y = span(y, y + h, P.h); if (X.b <= X.a) return;
  int in = (int)__builtin_ceil(hi(0, x)), end = (int)flo(lo(P.w, x + w)); if (end < in) end = in = X.b;
  const u32 cr = (u32)c.r, cg = (u32)c.g, cb = (u32)c.b;
  for (int j = Y.a; j < Y.b; j++) { const double k = over(y, y + h, j) * a; if (k <= 0) continue;
    for (int i = X.a; i < in && i < X.b; i++) P.put(i, j, c, over(x, x + w, i) * k);
    const u32 A = (u32)(k * 65536 + 0.5), B = 65536 - A, r = cr * A + 32768, g = cg * A + 32768, b = cb * A + 32768; u8* p = P.at(0, j);
    for (int i = in; i < end; i++) { u8* q = p + i * 4; q[0] = (q[0] * B + r) >> 16; q[1] = (q[1] * B + g) >> 16; q[2] = (q[2] * B + b) >> 16; }
    for (int i = end > X.a ? end : X.a; i < X.b; i++) P.put(i, j, c, over(x, x + w, i) * k);
  }
}
// a rectangle's outline, lw wide
static void frame(const Pic& P, double x, double y, double w, double h, double lw, const Rgb& c) {
  const double e = lw / 2; const Span X = span(x - e, x + w + e, P.w), Y = span(y - e, y + h + e, P.h);
  for (int j = Y.a; j < Y.b; j++) { const double out = over(y - e, y + h + e, j), in = over(y + e, y + h - e, j); for (int i = X.a; i < X.b; i++) P.put(i, j, c, over(x - e, x + w + e, i) * out - over(x + e, x + w - e, i) * in); }
}
static void oval(const Pic& P, double cx, double cy, double rx, double ry, const Rgb& c, double a) {
  const Span X = span(cx - rx, cx + rx, P.w), Y = span(cy - ry, cy + ry, P.h);
  for (int j = Y.a; j < Y.b; j++) for (int i = X.a; i < X.b; i++) { int n = 0; for (int v = 0; v < 4; v++) for (int u = 0; u < 4; u++) { const double dx = (i + (u + 0.5) / 4 - cx) / rx, dy = (j + (v + 0.5) / 4 - cy) / ry; n += dx * dx + dy * dy <= 1; } P.put(i, j, c, a * n / 16); }
}
// a stroke with round ends: its segments' cover gathered (the most of any, so that joints aren't painted twice), then painted once
struct Pen {
  const Pic& P; u8* m; int x0, y0, x1, y1;
  Pen(const Pic& p) : P(p), m(azero<u8>(p.w * p.h)) { clear(); }
  void clear() { x0 = P.w; y0 = P.h; x1 = y1 = 0; }
  void seg(double ax, double ay, double bx, double by, double lw) {
    const double r = lw / 2, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; const Span X = span(lo(ax, bx) - r - 1, hi(ax, bx) + r + 1, P.w), Y = span(lo(ay, by) - r - 1, hi(ay, by) + r + 1, P.h);
    if (X.a < x0) x0 = X.a; if (X.b > x1) x1 = X.b; if (Y.a < y0) y0 = Y.a; if (Y.b > y1) y1 = Y.b;
    for (int j = Y.a; j < Y.b; j++) for (int i = X.a; i < X.b; i++) { const double px = i + 0.5 - ax, py = j + 0.5 - ay, t = L > 0 ? hi(0, lo(1, (px * dx + py * dy) / L)) : 0, ex = px - dx * t, ey = py - dy * t, q = ex * ex + ey * ey, far = r + 0.5; if (q >= far * far) continue;
      const u8 v = (u8)(lo(1, far - sqr(q)) * 255 + 0.5); u8& o = m[j * P.w + i]; if (v > o) o = v; }
  }
  void paint(const Rgb& c) { for (int j = y0; j < y1; j++) for (int i = x0; i < x1; i++) { u8& v = m[j * P.w + i]; if (v) { P.put(i, j, c, v / 255.0); v = 0; } } clear(); }
};
// a path laid down on it (K: the brush, its picture's size): filled, or as a line `wide` across
struct Brush : Ink { const Pic& P; Brush(const Pic& p) : Ink(0, p.w, p.h, 4), P(p) {}
  void lay(const Rgb& c) { cover([&](int, int x, int y, float v) { P.put(x, y, c, v); }); }
  void full(const Rgb& c) { lines(); lay(c); }
  void drawn(const Rgb& c, double wide) { bands(wide); lay(c); }
  void bands(double wide) { for (int k = 0; k < S.n; k++) { const int s = S[k] >> 1; band(Ink::P.p + s, (k + 1 < S.n ? S[k + 1] >> 1 : Ink::P.n) - s, S[k] & 1, wide / 2); } }
  // the outlines of words, from x on, their foot at y: letters as ink.h has them, and the arrows left and right, a letter's size wide
  static bool arrow(const char* s, int k) { return (u8)s[k] == 0xE2 && (u8)s[k + 1] == 0x86; }
  static double across(const char* s, double size) { const int n = ::game::span(s); double w = 0; for (int k = 0; k < n;) { if (arrow(s, k)) { w += size; k += 3; continue; } int e = k; while (e < n && !arrow(s, e)) e++; w += Ink::wide(SANS, s + k, e - k, size); k = e; } return w; }
  void spell(const char* s, double x, double y, double size) {
    using namespace letters; const int n = ::game::span(s), bits = 2 + (int)(size / 10); const double z = size / (double)EM; path();
    for (int k = 0; k < n;) {
      if (arrow(s, k)) { const double d = (u8)s[k + 2] == 0x90 ? 1 : -1, m = y - SANS_CAP * z / 2, o = d > 0 ? x : x + size; to(o + d * 0.07 * size, m).line(o + d * 0.38 * size, m - 0.25 * size).line(o + d * 0.38 * size, m - 0.065 * size).line(o + d * 0.93 * size, m - 0.065 * size).line(o + d * 0.93 * size, m + 0.065 * size).line(o + d * 0.38 * size, m + 0.065 * size).line(o + d * 0.38 * size, m + 0.25 * size).close(); x += size; k += 3; continue; }
      const int g = letter(SANS, s, n, k); const i16 *q = SANS_D + SANS_AT[g], *e = SANS_D + SANS_AT[g + 1]; while (q < e) { const int m = *q++; loop(q, m, x, y, z, bits); q += m * 2; } x += SANS_WIDE[g] * z; }
  }
};
// a label, centred: text (lx, ly), its foot at ly 0, in a font `size` px high, lands at (tx + a lx + c ly, ty + b lx + d ly)
static void label(Brush& K, const char* s, double size, double tx, double ty, double a, double b, double c, double d, const Rgb& col) {
  if (!s) return; K.spell(s, -Brush::across(s, size) / 2, 0, size); for (int k = 0; k < K.Ink::P.n; k++) { Ink::Pt& p = K.Ink::P[k]; p = {tx + a * p.x + c * p.y, ty + b * p.x + d * p.y}; } K.full(col);
}

static const Rgb WHITE = rgb(0xe9e9e4), YELLOW = rgb(0xe2b52a);
// a runway len x wid metres on a w x h picture; near, far: its two ends' numbers
static void strip(int w, int h, double len, double wid, u32 seed, const char* near, const char* far, u8* o) {
  const Pic P{o, w, h}; grit(P, seed, 0x4a4b4e, 22); Rnd r{seed};
  for (int i = 0; i < 60; i++) { const Rgb c = r() < 0.5 ? rgb(0x1e1e20) : rgb(0x5a5a5c); const double x = r() * w, y = r() * h, pw = 40 + r() * 160, ph = 60 + r() * 300; rect(P, x, y, pw, ph, c, 0.12); } // patches
  const double ppm = h / len, wpm = w / wid;
  rect(P, wpm, 0, wpm * 0.9, h, WHITE); rect(P, w - wpm * 1.9, 0, wpm * 0.9, h, WHITE); // edges
  for (int z = 120; z < len - 120; z += 50) rect(P, w / 2 - wpm * 0.45, z * ppm, wpm * 0.9, 30 * ppm, WHITE); // centreline
  for (int e = 0; e < 2; e++) { const double base = e ? h : 0, dir = e ? -1 : 1;
    auto bar = [&](double x, double bw, double off, double bl) { rect(P, x, base + dir * off * ppm - (e ? bl * ppm : 0), bw, bl * ppm, WHITE); };
    for (int k = 0; k < 8; k++) { const double x = wpm * (3 + k * 2.4); bar(x, wpm * 1.6, 6, 30); bar(w - x - wpm * 1.6, wpm * 1.6, 6, 30); } // threshold
    for (int off = 300; off <= 600; off += 150) for (int s = -1; s <= 1; s += 2) bar(w / 2 + s * wpm * 6 - wpm * 1.5, wpm * 3, off, 22); // touchdown zone
    for (int s = -1; s <= 1; s += 2) bar(w / 2 + s * wpm * 9 - wpm * 2.5, wpm * 5, 380, 45); // aiming points
    for (int k = 0; k < 40; k++) { const double x = w / 2 + (r() - 0.5) * wpm * 12, y = base + dir * (250 + r() * 450) * ppm, sl = 40 * ppm * r(); rect(P, x, y, 3, sl, rgb(0x0f0f0f), 0.25); } // skid marks
  }
  const double size = jround(12 * ppm);
  Brush K(P); label(K, near, size, w / 2, h - 60 * ppm, 1, 0, 0, 1.6, WHITE);
  label(K, far, size, w / 2, 60 * ppm, -1, 0, 0, -1.6, WHITE); // (the far end's, turned about)
}
// the taxiway (128 x 256) or a connector with its hold-short bars (128 x 512)
static void taxiway(int conn, u32 seed, u8* o) {
  const Pic P{o, 128, conn ? 512 : 256}; grit(P, seed, 0x4c4d50, 18);
  if (!conn) { rect(P, 62, 0, 5, 256, YELLOW); rect(P, 4, 0, 3, 256, YELLOW); rect(P, 121, 0, 3, 256, YELLOW); return; } // centreline + edges (36 m wide)
  const double y = (40 - 20) * 512 / 60.0; rect(P, 62, 0, 5, 512, YELLOW); rect(P, 0, y, 128, 4, YELLOW); rect(P, 0, y + 8, 128, 4, YELLOW);
  for (int x = 0; x < 128; x += 16) { rect(P, x, y + 18, 9, 4, YELLOW); rect(P, x, y + 26, 9, 4, YELLOW); }
}
// a real airport's lines, w across 1.6 m, h along 4 m: left the taxi line, yellow on black; right a hold line, the solid pair first, then the dashed one
static void lines(int w, int h, u8* o) {
  const Pic P{o, w, h}; grit(P, 203, 0x3a3b3e, 16); const double m = w / 2 / 1.6; rect(P, 0.6 * m, 0, 0.4 * m, h, YELLOW);
  const double s = w / 2 / 3.8, x = w / 2; for (int k = 0; k < 2; k++) rect(P, x + (0.45 + k * 0.75) * s, 0, 0.4 * s, h, YELLOW); for (int k = 0; k < 2; k++) for (int j = 0; j < 2; j++) rect(P, x + (2.05 + k * 0.75) * s, j * h / 2, 0.4 * s, h / 4, YELLOW);
}
// a taxiway's asphalt, 40 m of it across a picture s x s: patches a shade off, seams where it was laid
static void tar(int s, u8* o) {
  const Pic P{o, s, s}; grit(P, 205, 0x505155, 20); Rnd r{205}; for (int k = 0; k < 26; k++) { const double w = 30 + r() * 110, h = 24 + r() * 90, x = r() * (s - w), y = r() * (s - h); rect(P, x, y, w, h, r() < 0.5 ? rgb(0x2a2a2c) : rgb(0x7a7a7c), 0.07); }
  for (int k = 0; k < 4; k++) rect(P, 0, k * s / 4.0 + r() * 20, s, 1.2, rgb(0x303032), 0.3);
}
// concrete in slabs of 7.5 m, 30 m of it across a picture s x s: some a shade off, the joints dark, stains
static void slabs(int s, u8* o) {
  const Pic P{o, s, s}; grit(P, 204, 0x9c9a94, 14); Rnd r{204}; const double q = s / 4.0; for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) { const double v = r(); rect(P, i * q, j * q, q, q, v < 0.5 ? rgb(0x77756f) : rgb(0xc8c6be), 0.05 + 0.1 * r()); }
  for (int k = 0; k < 14; k++) { const double x = 20 + r() * (s - 40), y = 20 + r() * (s - 40), rx = 3 + r() * 9, ry = 3 + r() * 9; oval(P, x, y, rx, ry, rgb(0x2a2824), 0.1); }
  const Rgb joint = rgb(0x4a4844); for (int k = 0; k < 4; k++) { rect(P, k * q, 0, 1.6, s, joint, 0.55); rect(P, 0, k * q, s, 1.6, joint, 0.55); }
}
// a stand's name: its row's letter, its place in it
static void standName(double z, char* o) { o[0] = (char)('A' + (int)flo((z + 200) / 70)); o[1] = (char)('1' + (int)jround(ab(z) / 40) % 9); o[2] = 0; }
// the apron, 1024 x 2048 over x 98..330, z -200..200 (world metres); st: each stand's x, z; named: with their names
static void apron(u32 seed, const double* st, int ns, bool named, u8* o) {
  const int W = 1024, H = 2048; const Pic P{o, W, H}; const double S = W / 232.0; auto X = [&](double x) { return (x - 98) * W / 232; }; auto Z = [&](double z) { return (z + 200) * H / 400; };
  grit(P, seed, 0x4e4d4b, 14); Rnd r{seed};
  for (double x = 98; x < 330; x += 7.5) for (double z = -200; z < 200; z += 7.5) { const double v = r(); if (v < 0.3) rect(P, X(x), Z(z), 7.5 * S, 7.5 * S, v < 0.15 ? rgb(0x3c3a36) : rgb(0xc8c6be), 0.10); } // concrete slabs, some a shade off
  const Rgb joint = rgb(0x282828); for (double x = 98; x < 330; x += 7.5) rect(P, X(x), 0, 1, H, joint, 0.35); for (double z = -200; z < 200; z += 7.5) rect(P, 0, Z(z), W, 1, joint, 0.35);
  for (int k = 0; k < 40; k++) { const double x = X(140 + r() * 120), z = Z(-180 + r() * 360), rx = 4 + r() * 10, rz = 3 + r() * 8; oval(P, x, z, rx, rz, rgb(0x1e1c19), 0.12); } // oil stains
  Pen pen(P); Brush K(P);
  auto line = [&](double x0, double z0, double x1, double z1, double w, const Rgb& c) { pen.seg(X(x0), Z(z0), X(x1), Z(z1), w * S); pen.paint(c); };
  line(128, -198, 128, 198, 0.35, YELLOW); // the apron's taxi lane
  for (int k = 0; k < ns; k++) { const double x = st[k * 2], z = st[k * 2 + 1];
    double px = X(128), py = Z(z - 32); for (int i = 1; i <= 32; i++) { const double u = i / 32.0, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u, qx = a * X(128) + b * X(128) + c * X(150), qy = a * Z(z - 32) + b * Z(z) + c * Z(z); pen.seg(px, py, qx, qy, 0.35 * S); px = qx; py = qy; } // lead-in
    pen.seg(px, py, X(x + 14), Z(z), 0.35 * S); pen.paint(YELLOW);
    line(x + 14, z - 5, x + 14, z + 5, 0.6, YELLOW); // stop bar
    frame(P, X(x - 14), Z(z - 14), 32 * S, 28 * S, 0.25 * S, rgb(0xd23a2a)); // stand clearance box
    char name[3]; standName(z, name); label(K, named ? name : 0, jround(5 * S), X(x + 20), Z(z), 0, 1, -1, 0, YELLOW);
  }
  // service road (white dashes, 3 S px long and apart) along the buildings
  for (int x = 250; x <= 258; x += 8) { const double a = Z(-198), b = Z(198); for (double y = a; y < b; y += 6 * S) pen.seg(X(x), y, X(x), lo(b, y + 3 * S), 0.25 * S); pen.paint(rgb(0xe8e8e2)); }
  // hatched no-parking zones in front of the hangars
  for (int z0 = -142; z0 <= -62; z0 += 80) { frame(P, X(262), Z(z0), 8 * S, 44 * S, 0.3 * S, YELLOW); for (int z = z0; z < z0 + 44; z += 3) line(262, z, 270, z + 3, 0.3, YELLOW); }
}
// the floodlights' pools on the apron (emissive: 256 x 512, the apron's mapping): an ellipse thrown out from each mast m (x, z)
static void floodlit(const double* m, int n, u8* o) {
  const int W = 256, H = 512; const Pic P{o, W, H}; const double S = W / 232.0, R = 48 * S; float* sum = azero<float>(W * H * 3);
  for (int k = 0; k < n; k++) { const double x = m[k * 2], z = m[k * 2 + 1], cx = (x + (x < 200 ? 34 : -30) - 98) * W / 232, cy = (z + (z < -150 ? 20 : z > 150 ? -20 : 0) + 200) * H / 400;
    const Span X = span(cx - R * 1.25, cx + R * 1.25, W), Y = span(cy - R, cy + R, H);
    for (int j = Y.a; j < Y.b; j++) for (int i = X.a; i < X.b; i++) { const double dx = (i + 0.5 - cx) / 1.25, dy = j + 0.5 - cy, d = sqr(dx * dx + dy * dy) / R; if (d >= 1) continue;
      const double u = d < 0.45 ? d / 0.45 : (d - 0.45) / 0.55, a = d < 0.45 ? 0.17 + (0.07 - 0.17) * u : 0.07 * (1 - u), g = d < 0.45 ? 226 - 6 * u : 220, b = d < 0.45 ? 180 - 10 * u : 170; float* s = sum + (j * W + i) * 3; s[0] += 255 * a; s[1] += g * a; s[2] += b * a; } }
  for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) { const float* s = sum + (j * W + i) * 3; u8* p = P.at(i, j); for (int c = 0; c < 3; c++) p[c] = (int)(cl255(s[c] + 0.5)); p[3] = 255; }
}
// the asphalt's fine grain, s x s: value noise, an octave a size, each texel tinted and a little random (World.tileNoise's: a picture's rows, so the top one last)
static void grain(int s, u8* out) {
  static const double OCT[5][2] = {{8, 0.45}, {16, 0.25}, {32, 0.15}, {64, 0.1}, {128, 0.05}}, TINT[3] = {1, 1.01, 0.96}; Rnd r{99}; double* V = azero<double>(s * s); struct Col { int a, b; double f; }; Col* C = anew<Col>(s);
  for (const auto& e : OCT) { const int P = (int)e[0]; float* L = anew<float>(P * P); for (int i = 0; i < P * P; i++) L[i] = (float)r();
    for (int x = 0; x < s; x++) { const double f = (double)x / s * P, i = flo(f), u = f - i; C[x] = {(int)i % P, ((int)i + 1) % P, u * u * (3 - 2 * u)}; }
    for (int y = 0; y < s; y++) { const float *A = L + C[y].a * P, *B = L + C[y].b * P; const double sv = C[y].f; for (int x = 0; x < s; x++) { const Col& c = C[x]; const double su = c.f; V[y * s + x] += ((A[c.a] * (1 - su) + A[c.b] * su) * (1 - sv) + (B[c.a] * (1 - su) + B[c.b] * su) * sv) * e[1]; } } }
  for (int y = 0; y < s; y++) { u8* p = out + (s - 1 - y) * s * 4; for (int x = 0; x < s; x++, p += 4) { const double k = 150 + V[y * s + x] * 120 + (r() - 0.5) * 24; for (int c = 0; c < 3; c++) p[c] = (u8)__builtin_rint(cl255(k * TINT[c])); p[3] = 255; } }
}
static void flat(const Pic& P, u32 hex) { for (int i = 0; i < P.w * P.h; i++) { u8* p = P.o + i * 4; p[0] = (u8)(hex >> 16); p[1] = (u8)(hex >> 8); p[2] = (u8)hex; p[3] = 255; } }
// a blast pad: yellow chevrons pointing at the runway (towards -v), on dark asphalt (256 x 256)
static void chevrons(u8* o) { const Pic P{o, 256, 256}; flat(P, 0x3e3f42); Brush K(P); for (int y = -64; y < 300; y += 64) { K.path().to(0, y + 60).line(128, y).line(256, y + 60); K.drawn(YELLOW, 9); } }
// chain-link: a diamond mesh, clear between its wires (alpha-tested), its top wire (64 x 64); the posts stand by themselves (airport.h fence)
static void chainLink(u8* o) {
  const Pic P{o, 64, 64}; memset(o, 0, 64 * 64 * 4); Brush K(P); for (int k = -64; k < 128; k += 16) for (int e = 0; e < 2; e++) { K.path().to(k + e * 64, 0).line(k + 64 - e * 64, 64); K.bands(2.2); K.cover([&](int, int x, int y, float v) { u8* p = P.at(x, y); p[0] = 170; p[1] = 174; p[2] = 176; p[3] = (u8)(p[3] + (255 - p[3]) * v + 0.5f); }); }
  for (int y = 0; y < 3; y++) for (int x = 0; x < 64; x++) { static const u8 WIRE[4] = {150, 154, 156, 255}; memcpy(P.at(x, y), WIRE, 4); }
}
// the signs' faces (airport.h Panel), a picture w x h: each panel's ground, its border, its words
static constexpr double LETTERS = 60; // (px: airport.h PX * 0.62)
static void faces(const airport::Panel* L, int n, int w, int h, u8* o) {
  struct Style { u32 ground, words; bool edged; }; static const Style S[5] = {{0xc51f2a, 0xffffff, true}, {0x141414, 0xf2c318, true}, {0xf2c318, 0x141414, false}, {0x141414, 0xffffff, false}, {0x1f4f9a, 0xffffff, false}}; constexpr double PX = airport::PX;
  const Pic P{o, w, h}; memset(o, 0, (u32)(w * h) * 4); Brush K(P); for (int k = 0; k < n; k++) { const airport::Panel& p = L[k]; const Style& s = S[(int)p.kind]; for (int y = (int)flo(p.y); y < p.y + PX && y < h; y++) for (int x = (int)flo(p.x); x < p.x + p.w && x < w; x++) P.at(x, y)[3] = 255; rect(P, p.x, p.y, p.w, PX, rgb(s.ground));
    if (s.edged) frame(P, p.x + PX * 0.09, p.y + PX * 0.09, p.w - PX * 0.18, PX * 0.82, PX * 0.05, rgb(s.words)); K.spell(p.s, p.x + (p.w - Brush::across(p.s, LETTERS)) / 2, p.y + PX * 0.52 + letters::SANS_CAP * LETTERS / (double)letters::EM / 2, LETTERS); K.full(rgb(s.words)); }
}
// the name board (1536 x 64), or (glow) where its letters are, white on black
static void board(const char* s, bool glow, u8* o) { const Pic P{o, 1536, 64}; flat(P, glow ? 0 : 0xf2f1ec); Brush K(P); const double size = flo(lo(50, 50 * 1480 / hi(1, Brush::across(s, 50)))); K.spell(s, 768 - Brush::across(s, size) / 2, 33.5 + letters::SANS_CAP * size / (double)letters::EM / 2, size); K.full(rgb(glow ? 0xffffff : 0x1f4f9a)); }
} }

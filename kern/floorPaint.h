// What is painted on the hangar's concrete, a picture of the whole floor: its saw-cut joints, the tyre marks curving in from the door, oil, hatching under the door's tracks and at the fire points, the build bay's lines and words, the walkways, the drains.
// In metres from the middle (x to the right, z away from the door, which is at -HD). Asked for a band of rows at a time, each painted from the first stroke on with the same dice: the whole of it at once would take four times the picture's own memory.
#pragma once
#include "ink.h"
namespace game { namespace floor_ {
static const double HW = 48, HD = 40, FIRE[2][4] = {{-28.5, 2, 10.5, 22}, {-29, -11, 10.5, 20}}; // (src/hangarEnv.js; the fire points by the left wall, by the right)
enum : u32 { BARE = 0xc4c4c4, YELLOW = 0xf2b01e, BLACK = 0x1b1b1b, WHITE = 0xe8e8e8, RED = 0xc8102e };
struct Dice { u32 s; double operator()() { s = s * 1664525u + 1013904223u; return s / 4294967296.0; } };
struct Brush : Ink {
  double k, kz, oy; Brush(u8* to, int w, int h, int y0, int rows) : Ink(to, w, rows, 4), k(w / (2 * HW)), kz(h / (2 * HD)), oy(y0) {} double X(double x) const { return (x + HW) * k; } double Z(double z) const { return (z + HD) * kz - oy; }
  bool off(double z0, double z1) const { return Z(z1) < 0 || Z(z0) > h; } // (not in this band)
  void block(double x0, double z0, double x1, double z1, u32 c, double a) { if (!off(z0, z1)) rect(X(x0), Z(z0), X(x1) - X(x0), Z(z1) - Z(z0), c, a); }
  void rule(double x0, double z0, double x1, double z1, double t, u32 c, double a) { if (!off(lo(z0, z1) - t, hi(z0, z1) + t)) path().to(X(x0), Z(z0)).line(X(x1), Z(z1)).stroke(c, t * k, a); }
  void round_(double x, double z, double t, double on = 0, double off_ = 0) { dash = on * k; gap = off_ * k; Ink& q = path().to(X(-x), Z(-z)).line(X(x), Z(-z)).line(X(x), Z(z)).line(X(-x), Z(z)); if (on) q.line(X(-x), Z(-z)); else q.close(); stroke(YELLOW, t * k, 0.95); dash = gap = 0; }
  // a blot, a at its middle, `half` of that at 0.7 of the way out, gone at its edge
  void blot(double x, double z, double r, u32 c, double a, double half) { if (off(z - r, z + r)) return; const double cx = X(x), cy = Z(z), R = r * k; path().box(cx - R, cy - R, 2 * R, 2 * R); lines(); cover([&](int at, int i, int j, float v) { const double d = hyp2(i + 0.5 - cx, j + 0.5 - cy) / R; if (d < 1) dab(at, c, (float)(v * (d < 0.7 ? a + (half * a - a) * d / 0.7 : half * a * (1 - d) / 0.3))); }); }
  void hatch(double x0, double z0, double x1, double z1, u32 a, u32 b, double t = 0.3) {
    if (off(z0, z1)) return; block(x0, z0, x1, z1, b, 0.92); const double tall = z1 - z0; // (its stripes lean along with the depth: cut to the box)
    for (double s = x0 - tall; s < x1; s += t * 2) { const Pt in[4] = {{s, z0}, {s + t, z0}, {s + t + tall, z1}, {s + tall, z1}}; Pt P_[16], O[16]; int n = 4; memcpy(P_, in, sizeof in);
      for (int side = 0; side < 2; side++) { const double e = side ? x1 : x0, g = side ? -1 : 1; int m = 0; for (int i = 0; i < n; i++) { const Pt u = P_[i], v = P_[(i + 1) % n]; const double du = (u.x - e) * g, dv = (v.x - e) * g; if (du >= 0) O[m++] = u; if ((du >= 0) != (dv >= 0)) { const double f = du / (du - dv); O[m++] = {e, u.y + (v.y - u.y) * f}; } } n = m; memcpy(P_, O, n * sizeof(Pt)); }
      if (n < 3) continue; path(); for (int i = 0; i < n; i++) line(X(P_[i].x), Z(P_[i].y)); close(); fill(a, 0.92); }
  }
  // letters, their middle there, read from the door
  void words(const char* s, double x, double z, double size) { if (off(z - size, z + size)) return; const Hold was = o; o.e = X(x); o.f = Z(z); o.a = -1; o.b = 0; const int n = span(s); write(SANS, s, n, 0, 0, size * k, YELLOW, MIDDLE, 0.92); o = was; }
};
static void paint(Brush& B) {
  Dice r = {21}; for (int i = 0; i < 260; i++) { const double x = (r() - 0.5) * 2 * HW, z = (r() - 0.5) * 2 * HD, d = 2 + r() * 7; const bool dark = r() < 0.6; B.blot(x, z, d, dark ? 0x464440 : 0xcdcdc8, 0.05 + r() * 0.07, 0.3); } // (large and faint, so that the tiled concrete doesn't repeat visibly)
  for (double x = -HW + 6; x < HW; x += 6) B.rule(x, -HD, x, HD, 0.035, 0x1c1b1a, 0.75); for (double z = -HD + 6; z < HD; z += 6) B.rule(-HW, z, HW, z, 0.035, 0x1c1b1a, 0.75);
  for (int i = 0; i < 9; i++) { // tyre marks, two a vehicle
    const double sx = -14 + r() * 34, ex = -6 + r() * 12, ez = -8 + r() * 14, tw = 1.6 + r() * 2.2;
    for (int s = -1; s <= 1; s += 2) { const double o = s * tw / 2, bend = (r() - 0.5) * 8, P[4][2] = {{sx + o, -HD}, {sx + o, -HD + 14}, {ex + o + bend, ez - 12}, {ex + o, ez}}; B.path(); for (int q = 0; q <= 32; q++) { const double t = q / 32.0, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; B.line(B.X(P[0][0] * a + P[1][0] * b + P[2][0] * c + P[3][0] * d), B.Z(P[0][1] * a + P[1][1] * b + P[2][1] * c + P[3][1] * d)); } B.stroke(0x191818, 0.22 * B.k, 0.10); }
  }
  const auto stain = [&](double x, double z, double s, double a) { for (int i = 0; i < 7; i++) { const double X = x + (r() - 0.5) * s, Z = z + (r() - 0.5) * s; B.blot(X, Z, s * (0.25 + r() * 0.5), 0x19150f, a, 0.5); } };
  static const double OIL[8][4] = {{-34, 1.5, 1.6, 0.6}, {35, -31, 2.2, 0.5}, {44, -8, 1.4, 0.5}, {-3, 2.5, 1.2, 0.18}, {6, -6, 0.9, 0.15}, {-46, -11, 1.2, 0.4}, {-14, -30, 1, 0.3}, {33, 12, 1.4, 0.3}}; for (const auto& q : OIL) stain(q[0], q[1], q[2], q[3]);
  for (int i = 0; i < 30; i++) { const double x = (r() - 0.5) * 2 * HW * 0.9, z = (r() - 0.5) * 2 * HD * 0.9, s = 0.3 + r() * 0.6; stain(x, z, s, 0.12 + r() * 0.15); }
  B.hatch(-HW, -HD, HW, -HD + 1.2, YELLOW, BLACK); B.hatch(9.4, 24.8, 17.5, 26.3, YELLOW, BLACK); B.hatch(-HW + 0.2, -25, -HW + 1.4, -22, YELLOW, BLACK); // (under the door's tracks, the stair's foot, the electrical panel)
  for (const double z : FIRE[0]) B.hatch(-HW, z - 0.6, -HW + 1, z + 0.6, WHITE, RED, 0.15); for (const double z : FIRE[1]) B.hatch(HW - 1, z - 0.6, HW, z + 0.6, WHITE, RED, 0.15);
  B.rule(-42.6, -38.5, -42.6, 24, 0.12, YELLOW, 0.95); B.rule(39.5, -38.5, 39.5, 24.5, 0.12, YELLOW, 0.95); B.rule(-42.6, 24, 8.5, 24, 0.12, YELLOW, 0.95); B.round_(24, 22, 0.15); B.round_(23.4, 21.4, 0.06, 1.2, 0.8); B.rule(0, -38.6, 0, -22, 0.15, YELLOW, 0.95); // (walkways along the walls, the build bay, the line that leads in to it)
  B.path().to(B.X(0), B.Z(-24)).line(B.X(-0.7), B.Z(-26)).line(B.X(0.7), B.Z(-26)).close(); B.fill(YELLOW, 0.95); for (int k = 0; k < 4; k++) { const double x = k & 1 ? 24 : -24, z = k & 2 ? 22 : -22; B.block(x - 0.6, z - 0.6, x + 0.6, z + 0.6, YELLOW, 0.95); }
  B.words("BUILD BAY 1", 0, 23.4, 1.6); B.words("KEEP CLEAR", -32, -37.6, 0.9); B.words("KEEP CLEAR", 34, -37.6, 0.9); B.words("MAX SPAN 46 m", 0, -20.2, 0.8); B.words("NO SMOKING", -30, 27, 0.7);
  B.block(-HW + 1, -HD + 1.6, HW - 1, -HD + 1.9, 0x141416, 0.95); if (!B.off(-HD + 1.6, -HD + 1.9)) for (double x = -HW + 1; x < HW - 1; x += 0.08) B.block(x, -HD + 1.62, x + 0.03, -HD + 1.88, 0x969696, 0.9); // (the trench along the door, its grating)
  static const double DRAIN[5][2] = {{-30, -10}, {30, -10}, {-30, 14}, {12, 14}, {-12, -14}}; for (const auto& q : DRAIN) { if (B.off(q[1] - 0.3, q[1] + 0.3)) continue; B.disc(B.X(q[0]), B.Z(q[1]), 0.28 * B.k, 0x464648, 0.95); for (int i = -2; i <= 2; i++) B.block(q[0] - 0.2, q[1] + i * 0.08 - 0.02, q[0] + 0.2, q[1] + i * 0.08 + 0.015, 0x0f0f0f, 0.95); }
}
}}
// rows y0 to y0 + rows of it, w by h in all: red, green, blue, 255, the row nearest the door first
EX(floorPaint) const u8* floorPaint(int w, int h, int y0, int rows) { using namespace game; u32* px = anew<u32>(w * rows); for (int i = 0; i < w * rows; i++) px[i] = 0xffc4c4c4u; floor_::Brush B((u8*)px, w, h, y0, rows); floor_::paint(B); return (const u8*)px; }

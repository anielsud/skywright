// New York's trains as they are drawn (trains.h has where they are): a record a car (traffic.h Out), a shape a kind of car, near and far, and its windows as they are lit by night. The layer: roam.h trains_,
// things.h TRAINS.
#pragma once
#include "trains.h"
#include "traffic.h"
#include "geom.h"
namespace game {
namespace trains {
// ---- as they are drawn: of each make a near shape and a far one, each with its windows as they shine at night; then the lamps of their ends
enum { NEAR_BODY, FAR_BODY, NEAR_LIT, FAR_LIT, FORMS }; static const int SHAPES = CARS_OF * FORMS + 1;
static const double CLOSE[4] = {110, 160, 240, 340}, SEEN[4] = {1400, 2000, 2800, 4000}; // (m, by tier: how far off the near shape is drawn, and how far off any)
static const u32 PAINT[12] = {0x8c3b2a, 0x7a2f24, 0x5d6b73, 0x2f4d6e, 0x3c5a45, 0x9a7a3a, 0x6b6b6b, 0x8f5a33, 0x444a50, 0xb0622a, 0x31618f, 0x7d8a90};
struct Rolling {
  const Trains* T; i32 tier, night; Out o[SHAPES]; i32 cars; double drawn;
  void end() { for (Out& q : o) hfree(q.R); }
  void draw(double clock, V3 eye, double wide, const double* pl) {
    for (Out& q : o) Street::open(q); cars = 0; const double far = SEEN[tier], close = CLOSE[tier];
    T->near(clock, eye, far, [&](int, int, int, int make, u32 h, V3 p, V3 d, bool head, bool tail, double) {
      const Look& K = LOOK[make]; if (!Street::sees(pl, p, K.len * .5 + 2)) return; cars++; const V3 X = unit(V3{d.z, 0, -d.x} * -1), Z = d * -1, Y = cross(Z, X); const float m[12] = {(float)X.x, (float)Y.x, (float)Z.x, (float)p.x, (float)X.y, (float)Y.y, (float)Z.y, (float)p.y, (float)X.z, (float)Y.z, (float)Z.z, (float)p.z};
      const V3 e = p - eye; const bool by = sq(dot(e, e)) * wide < close; double c[3] = {1, 1, 1}; if (make >= L_DIESEL) { const u32 q = PAINT[make == L_DIESEL ? 3 : h / 4 % 12]; for (int k = 0; k < 3; k++) c[k] = geom::linear(q >> (16 - k * 8)); }
      Street::put(o[make * FORMS + (by ? NEAR_BODY : FAR_BODY)], m, (float)c[0], (float)c[1], (float)c[2]); if (night && K.panes) Street::put(o[make * FORMS + (by ? NEAR_LIT : FAR_LIT)], m, 1.05f, .86f, .6f);
      if (head || tail) { const V3 q = p + d * (K.len * .5 * (head ? 1 : -1)), x = head ? X : X * -1, z = head ? Z : Z * -1; const float n_[12] = {(float)x.x, (float)Y.x, (float)z.x, (float)q.x, (float)x.y, (float)Y.y, (float)z.y, (float)q.y, (float)x.z, (float)Y.z, (float)z.z, (float)q.z}; if (head) Street::put(o[SHAPES - 1], n_, 2.4f, 2.2f, 1.8f); else Street::put(o[SHAPES - 1], n_, 1.6f, .05f, .03f); }
    });
    for (Out& q : o) Street::shut(q);
  }
};

// ---- the shapes. x: to its right, y: up from the rails, z: back
struct Maker {
  geom::Shape& B;
  void quad(V3 a, V3 b, V3 c, V3 d, u32 col) { const V3 n = unit(cross(b - a, c - a)); const int k = B.at(); const V3 p[4] = {a, b, c, d}; for (const V3& q : p) B.corner(q.x, q.y, q.z, n.x, n.y, n.z, 0, 0); B.tri(k, k + 1, k + 2); B.tri(k, k + 2, k + 3); B.tint(k, col); }
  void block(double x0, double x1, double y0, double y1, double z0, double z1, u32 col) { const int k = B.at(); B.box(x1 - x0, y1 - y0, z1 - z0); B.moved(k, geom::shift((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); B.tint(k, col); }
  // on its sides: from z0 to z1, y0 to y1, a little out from a wall at x = w
  void sides(double w, double y0, double y1, double z0, double z1, u32 col) { for (int s = -1; s < 2; s += 2) { const double x = s * w; if (s > 0) quad({x, y0, z1}, {x, y0, z0}, {x, y1, z0}, {x, y1, z1}, col); else quad({x, y0, z0}, {x, y0, z1}, {x, y1, z1}, {x, y1, z0}, col); } }
  // a lit window: bright under the ceiling's lamps, dimmer down among those who sit there
  void panes(double w, double y0, double y1, double z0, double z1) { const int k = B.at(); sides(w, y0, y1, z0, z1, 0xffffff); for (int i = k; i < B.at(); i++) { const bool low = B.P[i * 3 + 1] < (y0 + y1) / 2; const u32 c = low ? 0x8f8578 : 0xffffff; for (int e = 0; e < 3; e++) B.C[i * 3 + e] = (float)geom::linear(c >> (16 - e * 8)); } }
  void ends(double w, double y0, double y1, double z, u32 col, double x0 = 0) { for (int s = -1; s < 2; s += 2) { const double q = s * z; if (s > 0) quad({x0 - w, y0, q}, {x0 + w, y0, q}, {x0 + w, y1, q}, {x0 - w, y1, q}, col); else quad({x0 + w, y0, q}, {x0 - w, y0, q}, {x0 - w, y1, q}, {x0 + w, y1, q}, col); } }
  // a long body of one outline (its right half from the bottom up, n points), its ends closed; col: each stretch's
  void hull(const double (*p)[2], int n, double z0, double z1, const u32* col, u32 end) {
    for (int k = 0; k + 1 < n; k++) { const double *a = p[k], *b = p[k + 1]; quad({a[0], a[1], z1}, {a[0], a[1], z0}, {b[0], b[1], z0}, {b[0], b[1], z1}, col[k]); quad({-a[0], a[1], z0}, {-a[0], a[1], z1}, {-b[0], b[1], z1}, {-b[0], b[1], z0}, col[k]);
      quad({-a[0], a[1], z1}, {a[0], a[1], z1}, {b[0], b[1], z1}, {-b[0], b[1], z1}, end); quad({a[0], a[1], z0}, {-a[0], a[1], z0}, {-b[0], b[1], z0}, {b[0], b[1], z0}, end); }
    quad({-p[0][0], p[0][1], z0}, {p[0][0], p[0][1], z0}, {p[0][0], p[0][1], z1}, {-p[0][0], p[0][1], z1}, 0x202224); }
  void bogies(double at, double wheel) { for (int s = -1; s < 2; s += 2) { block(-1.05, 1.05, .32, .68, s * at - 1.35, s * at + 1.35, 0x26282a); for (int a = -1; a < 2; a += 2) for (int x = -1; x < 2; x += 2) { const int k = B.at(); B.cylinder(wheel, wheel, .13, 10); B.moved(k, geom::turned(2, PI / 2)); B.moved(k, geom::shift(x * .75, wheel, s * at + a * 1.05)); B.tint(k, 0x4a4d50); } } }
};
static const u32 GLASS = 0x14181c, UNDER = 0x2a2c2e;
// where its doors and windows are, z from and to (a door: both its leaves), f(door, z0, z1): along one side, the other alike
template <class F> static void openings(const Look& K, F f) {
  const double L = K.len - .5, w = K.doors > 2 ? 1.3 : 1.25; if (!K.doors) return; const double pitch = L / K.doors, long_ = K.doors > 2;
  if (long_) { for (int k = 0; k < K.doors; k++) { const double c = -L / 2 + pitch * (k + .5); f(true, c - w / 2, c + w / 2); if (k) { const double a = c - pitch + w / 2 + .35, b = c - w / 2 - .35, g = .12, q = (b - a - g * (K.panes - 1)) / K.panes; for (int e = 0; e < K.panes; e++) f(false, a + e * (q + g), a + e * (q + g) + q); } } return; }
  const double c = L * .27; f(true, -c - w / 2, -c + w / 2); f(true, c - w / 2, c + w / 2); const auto run = [&](double a, double b, int n) { const double g = .3, q = (b - a - g * (n - 1)) / n; for (int e = 0; e < n; e++) f(false, a + e * (q + g), a + e * (q + g) + q); }; run(-c + w / 2 + .5, c - w / 2 - .5, K.panes); run(-L / 2 + 1.2, -c - w / 2 - .5, 2); run(c + w / 2 + .5, L / 2 - 1.2, 2);
}
static void coach(Maker M, const Look& K, bool near, bool lit) {
  const double w = K.half, h = K.top - RAIL, z = K.len / 2 - .25, y0 = 1.72, y1 = lo(2.62, h - .85), fl0 = .88; const bool two = K.top > 4.3; // (two: seats on two floors)
  if (lit) { if (near) openings(K, [&](bool door, double a, double b) { if (door) { M.panes(w + .035, y0, y1 + .1, a + .1, (a + b) / 2 - .1); M.panes(w + .035, y0, y1 + .1, (a + b) / 2 + .1, b - .1); } else { M.panes(w + .035, two ? 1.2 : y0, two ? 1.75 : y1, a, b); if (two) M.panes(w + .035, 2.5, 3.1, a, b); } }); else M.sides(w + .04, y0 + .1, y1 - .1, -z + 1, z - 1, 0xb0b0b0); return; }
  const double p[7][2] = {{w - .06, fl0 - .12}, {w, fl0 + .2}, {w, h - .72}, {w - .1, h - .42}, {w - .38, h - .16}, {w - .8, h - .04}, {0, h}}; const u32 c[6] = {K.side, K.side, K.side, K.roof, K.roof, K.roof}; const double f[4][2] = {{w, fl0}, {w, h - .5}, {w - .5, h - .06}, {0, h}}; const u32 g[3] = {K.side, K.roof, K.roof};
  if (near) M.hull(p, 7, -z, z, c, K.side); else M.hull(f, 4, -z, z, g, K.face);
  if (!near) { M.sides(w + .02, y0, y1, -z + .8, z - .8, 0x3c4348); M.block(-1, 1, .15, fl0, -z + 1.5, z - 1.5, UNDER); if (K.band) M.sides(w + .025, K.b0 - RAIL, K.b1 - RAIL, -z, z, K.band); return; }
  if (K.band) M.sides(w + .012, K.b0 - RAIL, K.b1 - RAIL, -z, z, K.band);
  openings(K, [&](bool door, double a, double b) { const double m = (a + b) / 2; if (door) { M.sides(w + .018, fl0 + .08, y1 + .28, a, b, 0x83898d); for (int s = 0; s < 2; s++) { const double u = s ? m + .02 : a + .03, v = s ? b - .03 : m - .02; M.sides(w + .024, fl0 + .1, y1 + .25, u, v, 0xa4aaae); M.sides(w + .03, y0, y1 + .1, u + .08, v - .08, GLASS); } } else { M.sides(w + .02, (two ? 1.2 : y0) - .06, (two ? 1.75 : y1) + .06, a - .06, b + .06, 0x7c8286); M.sides(w + .028, two ? 1.2 : y0, two ? 1.75 : y1, a, b, GLASS); if (two) M.sides(w + .028, 2.5, 3.1, a, b, GLASS); } });
  // its ends: the dark mask with the driver's window, the door between cars, a lit sign's place over them
  M.ends(w - .08, fl0 + .5, h - .5, z + .012, K.face); M.ends(.42, fl0 + .1, h - .75, z + .03, 0x8d9397); M.ends(.28, 1.75, h - .95, z + .036, GLASS); for (int s = -1; s < 2; s += 2) M.ends(.32, 1.75, h - .85, z + .03, GLASS, s * .86); M.block(-.55, .55, .55, .95, -z - .2, z + .2, UNDER);
  // what hangs under it and stands on it
  const double b = K.len / 2 - (K.len > 22 ? 4 : 2.9); M.bogies(b, .43); M.block(-1.12, 1.12, .3, fl0, -b + 2.2, -b * .15, UNDER); M.block(-1.02, 1.02, .38, fl0, b * .05, b - 2.2, 0x35383a); for (int s = -1; s < 2; s += 2) M.block(-.85, .85, h - .06, h + .16, s * z * .5 - 1.5, s * z * .5 + 1.5, 0x7b8083);
}
static void engine(Maker M, const Look& K, bool near, bool diesel) {
  const double w = K.half, h = K.top - RAIL, z = K.len / 2 - .4; const u32 dark = diesel ? 0x9a9a9a : GLASS;
  if (!diesel) { const double p[5][2] = {{w, .55}, {w, h - 1.1}, {w - .3, h - .55}, {w - .7, h - .35}, {0, h - .3}}; const u32 c[4] = {K.side, K.side, K.roof, K.roof}; M.hull(p, 5, -z + .9, z - .9, c, K.face); for (int s = -1; s < 2; s += 2) { const double a = s * (z - .9), b = s * z; const V3 q[4] = {{-w + .15, .6, b}, {w - .15, .6, b}, {w - .15, 1.7, b}, {-w + .15, 1.7, b}}, r[4] = {{-w, .6, a}, {w, .6, a}, {w - .3, h - .55, a}, {-w + .3, h - .55, a}}; const auto face = [&](V3 e, V3 f, V3 g, V3 i, u32 col) { if (s > 0) M.quad(e, f, g, i, col); else M.quad(f, e, i, g, col); };
      face(q[0], q[1], q[2], q[3], K.face); face(q[3], q[2], r[2], r[3], GLASS); face(r[0], q[0], q[3], r[3], K.face); face(q[1], r[1], r[2], q[2], K.face); }
    M.sides(w + .015, K.b0 - RAIL, K.b1 - RAIL, -z + .9, z - .9, K.band); if (near) { for (int s = -1; s < 2; s += 2) M.block(-.5, .5, h - .35, h + .25, s * z * .55 - .7, s * z * .55 + .7, 0x55595c); M.bogies(z - 3.6, .5); M.block(-1.15, 1.15, .3, .6, -2.6, 2.6, UNDER); } else M.block(-1, 1, .1, .6, -z + 1.5, z - 1.5, UNDER); return; }
  // a road diesel: a long narrow hood with a walk along it, the cab near its front, a low nose
  M.block(-w, w, 1.05, 1.3, -z, z, 0xffffff); M.block(-1, 1, 1.3, h - .35, -z + 4.6, z - 1, 0xffffff); M.block(-w + .05, w - .05, 1.3, h - .1, -z + 2.3, -z + 4.6, 0xffffff); M.block(-.85, .85, 1.3, 2.5, -z + .7, -z + 2.3, 0xffffff); M.block(-w + .02, w - .02, h - .75, h - .25, z - 5, z - 1.6, dark); M.block(-1.2, 1.2, .3, 1.05, -2.8, 2.8, 0x3a3a3a);
  if (near) { M.sides(w - .03, 2.65, 3.45, -z + 2.7, -z + 4.2, GLASS); M.quad({w - .3, 2.75, -z + 2.28}, {-w + .3, 2.75, -z + 2.28}, {-w + .3, 3.5, -z + 2.28}, {w - .3, 3.5, -z + 2.28}, GLASS); M.bogies(z - 3.4, .5); for (int k = 0; k < 6; k++) M.sides(1.012, 1.5, h - .9, -z + 5.4 + k * 2, -z + 7 + k * 2, 0xc4c4c4); } else M.block(-1, 1, .1, 1, -z + 1.5, z - 1.5, 0x3a3a3a);
}
static void wagon(Maker M, const Look& K, int make, bool near) {
  const double w = K.half, h = K.top - RAIL, z = K.len / 2 - .55; if (near) M.bogies(z - 1.9, .42); else M.block(-1, 1, .1, .85, -z + .6, z - .6, 0x2a2a2a);
  if (make == F_BOX) { M.block(-w, w, .95, h, -z, z, 0xffffff); M.sides(w + .02, 1.05, h - .25, -1.5, 1.5, 0xc9c9c9); if (near) for (int k = 0; k < 12; k++) { const double q = -z + .5 + k * (2 * z - 1) / 11; if (ab(q) > 1.7) M.block(-w - .05, w + .05, 1, h - .1, q - .05, q + .05, 0xdcdcdc); } }
  else if (make == F_HOPPER) { const double p[4][2] = {{.7, .75}, {w, 1.7}, {w, h - .1}, {w - .12, h}}; const u32 c[3] = {0xc8c8c8, 0xffffff, 0xe0e0e0}; M.hull(p, 4, -z + .5, z - .5, c, 0xd8d8d8); M.quad({-w + .1, h, z - .5}, {w - .1, h, z - .5}, {w - .1, h, -z + .5}, {-w + .1, h, -z + .5}, 0x4a4540); if (near) for (int k = 0; k < 9; k++) { const double q = -z + 1 + k * (2 * z - 2) / 8; M.block(-w - .06, w + .06, 1.7, h, q - .06, q + .06, 0xdcdcdc); } }
  else if (make == F_TANK) { const int k = M.B.at(); M.B.cylinder(w - .02, w - .02, 2 * z - .6, near ? 16 : 8); M.B.moved(k, geom::turned(0, PI / 2)); M.B.moved(k, geom::shift(0, 1.05 + w, 0)); M.B.tint(k, 0xffffff); M.block(-.4, .4, 1.05 + 2 * w - .1, 1.05 + 2 * w + .3, -.5, .5, 0xcccccc); M.block(-1.2, 1.2, .8, 1.05, -z, z, 0x6a6a6a); }
  else { M.block(-w, w, .85, 1.1, -z, z, 0x707070); M.block(-1.22, 1.22, 1.1, h, -z + .5, -.15, 0xffffff); M.block(-1.22, 1.22, 1.1, h - .3, .15, z - .5, 0xd2d2d2); if (near) for (int k = 0; k < 14; k++) { const double q = -z + .9 + k * (2 * z - 1.8) / 13; if (ab(q) > .4) M.block(-1.25, 1.25, 1.2, h - .42, q - .06, q + .06, 0xe4e4e4); } }
}
// shape k of theirs (SHAPES), the lamps last
static void shape(geom::Shape& B, int k) {
  Maker M{B}; if (k == SHAPES - 1) { for (int s = -1; s < 2; s += 2) M.quad({s * .95 + .13, 1.12, -.02}, {s * .95 - .13, 1.12, -.02}, {s * .95 - .13, 1.38, -.02}, {s * .95 + .13, 1.38, -.02}, 0xffffff); return; }
  const int make = k / FORMS, form = k % FORMS; const Look& K = LOOK[make]; const bool near = form == NEAR_BODY || form == NEAR_LIT, lit = form >= NEAR_LIT; if (K.panes) coach(M, K, near, lit); else if (!lit) { if (make == L_ELECTRIC || make == L_DIESEL) engine(M, K, near, make == L_DIESEL); else wagon(M, K, make, near); }
}
}
}
// (tests, and looking at them) the cars within r of a place at a time of the clock, 9 numbers each: leg, train, car, make, x, y, z and the way it faces x, z -> how many; o: room for `most`
EX(trainsNear) int trainsNear(double clock, double x, double y, double z, double r, double* o, int most) { using namespace game; const trains::Trains* T = trains::here(); int n = 0; if (T) T->near(clock, {x, y, z}, r, [&](int l, int k, int j, int make, u32, V3 p, V3 d, bool, bool, double) { if (n == most) return; const double v[9] = {(double)l, (double)k, (double)j, (double)make, p.x, p.y, p.z, d.x, d.z}; memcpy(o + n++ * 9, v, sizeof v); }); return n; }

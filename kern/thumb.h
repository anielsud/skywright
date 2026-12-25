// Where a vehicle's picture for the Vehicles menu is taken from (src/thumbs.js, which draws it): a 3/4 front view, its nose towards us on the left, its outline filling most of the picture.
#pragma once
#include "orbit.h"
namespace game {
struct Shot { V3 at; Qt q; double near, far; };
// P: a few thousand of its corners as it stands (its real outline: a box's corners stick out well past a plane seen at an angle); box: round it (its corners, if there are none of its own); fov: up and down, degrees
EX(thumbShot) const Shot* thumbShot(const double* P, int n, const double* box, double fov, double aspect) {
  static Shot S; const V3 a = get(box), b = get(box + 3), dir = unit(V3{-0.8, 0.42, -0.95}); double own[24]; if (n <= 0) { for (int i = 0; i < 8; i++) { own[i * 3] = i & 1 ? b.x : a.x; own[i * 3 + 1] = i & 2 ? b.y : a.y; own[i * 3 + 2] = i & 4 ? b.z : a.z; } P = own; n = 8; }
  Orbit O; O.begin(dir, fov); O.aspect = aspect; O.mid = (a + b) * 0.5; double off = hi(1, len(b - a) * 1.8); const double tall = O.tall(); const auto stand = [&] { O.at = O.mid + dir * off; O.look(); };
  for (int k = 0; k < 4; k++) { // (its middle put in the picture's, then nearer or further till it fills it)
    stand(); const V3 X = O.axis(0), Y = O.axis(1), Z = O.ahead(); double x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (int i = 0; i < n; i++) { const V3 d = get(P + i * 3) - O.at; const double z = dot(d, Z) * tall, x = dot(d, X) / (z * aspect), y = dot(d, Y) / z; x0 = lo(x0, x); x1 = hi(x1, x); y0 = lo(y0, y); y1 = hi(y1, y); }
    O.mid = O.mid + X * ((x0 + x1) / 2 * off * tall * aspect) + Y * (((y0 + y1) / 2 + 0.04) * off * tall); off *= hi((x1 - x0) / 2 / 0.86, (y1 - y0) / 2 / 0.8);
  }
  stand(); S = {O.at, O.q, off / 50, off * 4}; return &S;
}
}

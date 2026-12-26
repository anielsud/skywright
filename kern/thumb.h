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
// its shadow on the floor (y = 0) from a light in direction kd: its triangles (every so many of a big one's), each put down along it, then into a picture w by h (255: in shadow). P: its corners as it stands, nine numbers a triangle;
// how: 2, seen through; W: the lens times the world as the camera has it, 16. (src/thumbs.js contactShadow, which has the stand's too)
EX(thumbShadow) const u8* thumbShadow(const double* P, const u8* how, int n, const double* W, const double* kd, int w, int h) {
  u8* o = azero<u8>(w * h); const int step = (int)hi(1, -fl(-n / 40000.0));
  for (int t = 0; t < n; t += step) {
    if (how[t] & 2) continue; double X[3], Y[3]; for (int k = 0; k < 3; k++) { const double *p = P + t * 9 + k * 3, d = p[1] / kd[1], x = p[0] - kd[0] * d, z = p[2] - kd[2] * d, q = W[3] * x + W[11] * z + W[15]; X[k] = ((W[0] * x + W[8] * z + W[12]) / q + 1) * w / 2; Y[k] = (1 - (W[1] * x + W[9] * z + W[13]) / q) * h / 2; }
    const double A = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (!(ab(A) > 1e-9)) continue;
    const int x0 = (int)hi(0, fl(lo(X[0], lo(X[1], X[2])))), x1 = (int)lo(w - 1, -fl(-hi(X[0], hi(X[1], X[2])))), y0 = (int)hi(0, fl(lo(Y[0], lo(Y[1], Y[2])))), y1 = (int)lo(h - 1, -fl(-hi(Y[0], hi(Y[1], Y[2]))));
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) { bool in = true; for (int k = 0; k < 3; k++) { const int j = (k + 1) % 3; in &= ((X[j] - X[k]) * (y + 0.5 - Y[k]) - (Y[j] - Y[k]) * (x + 0.5 - X[k])) * A >= 0; } if (in) o[y * w + x] = 255; }
  }
  return o;
}
}

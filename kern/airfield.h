// The airfield's moving things (drawn: things.h; the layers: src/gfx/layers/airport.js, airportArea.js): the radar turning, the
// windsock on the wind, the beacon's two colours, the PAPI by the glide path you are on, the rabbit running in along the approach
// lights, and which form of the terminal area and of its parked planes is drawn by distance. The lamps never change, a run of
// their points is drawn (the PAPI's five states and the rabbit's rows lie end to end in the index list).
// tools/test/ref/airfield.js is the JavaScript this was checked against.
#pragma once
#include "fmath.h"
#include "world.h"
namespace game {
enum { AS_NEAR = 1, AS_PARKED = 2, AS_MID = 4, AS_FAR = 8 }; // (the forms: the shell; the parked planes, one stand-in mesh of them; the far form of it all)
struct Swap { V3 at; double dist; i32 on, far; // (a near and a far form: 5% either way of the line, so that it doesn't flicker there; k: how much nearer the camera's field of view brings things)
  void step(V3 cam, double k) { const double d = len(at - cam) * k; far = far ? d > dist * 0.95 : d > dist * 1.05; } };
struct Field {
  static constexpr double STILL = 6000; static constexpr int ROWS_DARK = 3; // (the radar's 5 m arm and the 4 m sock, this far off: their turning is under a pixel; the rabbit's rest between two runs, in rows' time)
  Swap area, park; V3 at; double wind[3], tans[4]; i32 stood; const double* gone; /* (which of the parked planes are gone, a bit each: standing.h. With one gone they are drawn as they are till the area's far form: the stand-ins are all of them) */ // (at: the one thing's this layer has)
  // the PAPI: how steep each lamp's line is (degrees)
  void papi() { static const double A[4] = {2.5, 2.83, 3.17, 3.5}; for (int k = 0; k < 4; k++) tans[k] = ftan(A[k] * 3.141592653589793 / 180); }
  // which forms are drawn
  int forms(V3 cam, double k) { if (area.on) area.step(cam, k); if (park.on && !area.far) park.step(cam, k); return area.far ? AS_FAR : AS_NEAR | (park.on && park.far && !(gone && *gone != 0) ? AS_MID : AS_PARKED); }
  bool still(V3 cam, double k) { const bool s = stood && len(at - cam) * k >= STILL; stood = 1; return s; }
  static void matrix(float* m, V3 x, V3 y, V3 z, V3 p) { const double v[16] = {x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, p.x, p.y, p.z, 1}; for (int i = 0; i < 16; i++) m[i] = (float)v[i]; }
  // the radar: 15 turns a minute
  void turn(double time, V3 cam, double k, float* m) { if (still(cam, k)) return; const double a = time * 1.57, c = fcos(a), s = fsin(a); matrix(m, {c, 0, -s}, {0, 1, 0}, {s, 0, c}, at); }
  // the windsock: along the wind, drooping as it drops
  void blow(V3 w, V3 cam, double k, float* m) {
    const double l = len(w); if (!(l * l > 0.01) || (stood && w.x == wind[0] && w.y == wind[1] && w.z == wind[2]) || still(cam, k)) return; wind[0] = w.x; wind[1] = w.y; wind[2] = w.z;
    V3 z = w * (1 / l), x = cross({0, 1, 0}, z); if (dot(x, x) == 0) { z.z += 0.0001; z = z * (1 / len(z)); x = cross({0, 1, 0}, z); } x = x * (1 / len(x)); const V3 y = cross(z, x);
    const double a = -0.35 * hi(0, 1 - l / 12), c = fcos(a), s = fsin(a); matrix(m, x, y * c + z * s, z * c - y * s, at);
  }
  // the beacon: 0 white, 1 green
  static int flash(double time) { return (int)fl(time * 1.2) & 1; }
  // the PAPI: how many of its lamps show white (each above its line; red below it)
  int glide(V3 cam) const { const V3 r = cam - at; const double h = hyp2(r.x, r.z); int w = 0; while (w < 4 && r.y > tans[w] * h) w++; return w; }
  // the rabbit: two runs a second towards the threshold, a row at a time: which one; rows or more: dark
  static int run(double time, int rows) { const double x = time * 2; return (int)fl((x - fl(x)) * (rows + ROWS_DARK)); }
};
}

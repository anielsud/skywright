// Where the squares of ground are drawn (squares.h, 400 m each), as what they take the place of asks for it: the terrain and the outer tiles (land.h), the water (waters.h) and the railways (tracks.h)
// are cut away there. A window of cells of 100 m round the camera, a bit each, for the shaders; and whether a box is wholly under them.
#pragma once
#include "world.h"
namespace game {
static const int FINE_N = 88, FINE_U = FINE_N * FINE_N / 32; static const double FINE_M = 100;
struct Window {
  double x, z; u32 fine[FINE_U]; i32 fx, fz, fv, fs, ver; // (x, z: the camera; fx, fz: the window's corner, in cells; ver: how often what is drawn changed; fs, fv: the squares' and its own as the window was last made)
  void look(double X, double Z) { x = X; z = Z; }
  // the window as it is now. True: changed
  bool made() {
    const int a = (int)jround(x / 500) * 5 - FINE_N / 2, b = (int)jround(z / 500) * 5 - FINE_N / 2; if (fs != MAP.ver) { fs = MAP.ver; ver++; } if (a == fx && b == fz && fv == ver) return false; fx = a; fz = b; fv = ver;
    memset(fine, 0, sizeof fine); for (int j = 0; j < FINE_N; j++) for (int i = 0; i < FINE_N; i++) { const double X = (fx + i + .5) * FINE_M, Z = (fz + j + .5) * FINE_M; const int k = j * FINE_N + i; if (squares::shown(X, Z)) fine[k >> 5] |= 1u << (k & 31); } return true;
  }
  bool covered(double x0, double z0, double x1, double z1) const {
    if (!MAP.on) return false; for (double Z = fl(z0 / FINE_M); Z * FINE_M < z1 - 1e-3; Z++) for (double X = fl(x0 / FINE_M); X * FINE_M < x1 - 1e-3; X++) if (!squares::shown((X + .5) * FINE_M, (Z + .5) * FINE_M)) return false; return true;
  }
  // what covered() goes by in a box, as one number: 0 none of it covered; another when it may answer otherwise anywhere in it (whatever covered() comes to read is
  // to be read here too: land.h trims the core terrain again only when this changes)
  u32 print(double x0, double z0, double x1, double z1) const { u32 h = 2166136261u; return MAP.on && squares::print(x0, z0, x1, z1, h) ? h : 0; }
};
}

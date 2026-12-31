// The room a landmark's own model needs in a city (places.h `clear`): what is within r m of a line from (x0, z0) to (x1, z1), five numbers each (r -k: what is on the real airport k, airportPlan.h). No building whose first corner is there is made (cityBuild.h), nor its far copy
// whose middle is (placeExtra.h FarFile).
#pragma once
#include "mem.h"
#include "airportPlan.h"
static inline bool inClear(const double* h, int n, double x, double z) {
  for (; n--; h += 5) { if (h[4] < 0) { if (plan::taken(plan::own((int)-h[4]), x - h[0], z - h[1])) return true; continue; } const double ax = h[2] - h[0], az = h[3] - h[1], l = ax * ax + az * az, px = x - h[0], pz = z - h[1]; double t = l > 0 ? (px * ax + pz * az) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const double dx = px - ax * t, dz = pz - az * t; if (dx * dx + dz * dz < h[4] * h[4]) return true; }
  return false;
}

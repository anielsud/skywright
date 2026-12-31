// The airport's ground plan (#358), the same at every place: levelled over what's the airport's (the runways and their 30 m overruns, the apron, the terminal, hangars and tower, the launch
// pad, the glideslope's antenna at x -278) and a little round it; the fence FENCE_OUT m out from that: a real place's roads, buildings and trees come right up to it, as at a real airfield (the
// old box, 80 m and more out, left a wide empty ring, NYC). The south-east corner left out, x > CORNER_X and z > CORNER_Z (beside the runways' 36 ends, past the apron: nothing of the airport's
// stands there; Lauterbrunnen's Wilderswil bypass and the lanes over its tunnel run there). Each shape is rectangles {x0, x1, z0, z1}: the runways' strip (all of the length, west of the
// corner) and the apron's (all of the width, north of it), then the lights': the approach lights' rows past the 36 ends and the localizers past the 18 ends (airport.h), outside the
// fence, levelled, and kept clear of the real place's roads and buildings.
// A place with its own airport (REAL, by places.h `airport`): that one's outline, runways and pavement as they are, from airfields.h; everything here that takes `real` goes by it (0: the plan above).
// Airport coordinates: runways along z, 1800 m long, thresholds of the 36s at z = +900 (they take off towards -z), the parallel taxiway at x 62..98, the apron east of it.
#pragma once
#include "mem.h"
#include "airfields.h"
namespace plan {
struct Rect { double x0, x1, z0, z1; };
static constexpr double INX0 = -285, INX1 = 450, INZ = 930, CORNER_X = 130, CORNER_Z = 300, FENCE_OUT = 25, KEEP_ROAD = 10, KEEP_BUILDING = 5; // (INX0..INZ: the levelled ground without the lights; KEEP_*: m a real place's roads, its buildings keep outside the fence and the lights)
static constexpr double FX0 = INX0 - FENCE_OUT, FX1 = INX1 + FENCE_OUT, FZ = INZ + FENCE_OUT, GATE_HALF = 12; // the fence, and half the width of the landside road's opening, on its east side
static constexpr double GATE_X = 475, GATE_Z = 120, ROAD_X0 = 331, ROAD_W = 8; // where the landside road leaves (the squares have the rest of the way), and it from the terminal's kerb
static constexpr double ALS_START = 15, ALS_STEP = 30, ALS_HALF = 15, LOC_Z = 200; static constexpr int ALS_ROWS = 10, ALS_WIDE = 9; // the approach lights: rows at the runway's end + start + k * step, clear of the 30 m overrun; the localizer's array this far past the far end
static constexpr double TAXI_X0 = 62, TAXI_X1 = 98, CONNECT[3] = {880, 0, -880}; // the parallel taxiway (A), its connectors (B, C, D)
static constexpr Rect LIGHT_S = {-230, 30, INZ, 1235}, LIGHT_N = {-230, 30, -1120, -INZ};
static constexpr Rect LEVEL[4] = {{INX0, CORNER_X, -INZ, INZ}, {INX0, INX1, -INZ, CORNER_Z}, LIGHT_S, LIGHT_N};
static constexpr Rect KEEP[4] = {{FX0, CORNER_X + FENCE_OUT, -FZ, FZ}, {FX0, FX1, -FZ, CORNER_Z + FENCE_OUT}, LIGHT_S, LIGHT_N}; // (the first two: inside the fence)
static constexpr double BOX = 1235; // (every levelled part within this of the origin, in x and z)
// ---- the real ones. ring: the levelled ground's outline, decimetres; edge: the pavement's edges (x, z, x, z), those of strip k of z (step m each from z0) from at[k] to at[k + 1]; runways: the middle, length, width, how it is turned
// (degrees: 0 along z, taken off from its +z end towards -z, as the plan above; -90: from -x towards +x), and its two names; the first is the one flights start on; tower, sock: where they stand; spot: room for the launch complex; pad: the helicopters'; fire: the crash tenders; loop: what the apron's cars go round; ease: how far out its ground blends; gone: rounds (x, z, m) outside the outline whose buildings are its own too: the tower, the garages
struct Way { double x, z, len, width, turn; const char *name, *back; };
struct Real { const char* id; const i16 (*ring)[2]; int n; const i16 (*edge)[4]; const u16* at; double z0, step, y, ease; Way run[2]; double tower[3], sock[2], spot[2], pad[2], fire[2], loop[4][2]; double x0, x1, z0b, z1; double gone[10][3]; };
static constexpr int BANDS = 64;
static constexpr Real REAL[] = {{"lga", LGA_RING, sizeof LGA_RING / sizeof *LGA_RING, LGA_EDGE, LGA_AT, LGA_Z0, LGA_STEP, 4, 12, {{0, 0, 2134, 45.72, 0, "4", "22"}, {690.5, -417, 2135, 46, -90, "13", "31"}}, {500.5, 72, 205}, {-45, 700}, {-262, 141}, {-179, 280}, {-320, 6}, {{700, -185}, {700, 40}, {975, 40}, {975, -185}}, -652, 1917, -1153, 1112,
  {{500.4, 204.9, 14}, {321, 343, 14}, {440, 225, 14}, {500, 298, 16}, {387, 409, 14}, {412, 318, 45}, {1251, 134, 12}, {1353, 153, 12}, {1342, 210, 12}, {1240, 191, 12}}}};
static inline const Real& own(int real) { return REAL[real - 1]; }
// which is the one a place names (1, 2, ...); 0: none, the plan above
static int realOf(const char* id) { for (int k = 0; k < (int)(sizeof REAL / sizeof *REAL); k++) { const char *a = REAL[k].id, *b = id; while (*a && *a == *b) a++, b++; if (*a == *b) return k + 1; } return 0; }
// how far (x, z) is from a real one's outline, > 0 outside; INF: past `far` of the box round it
static double off(const Real& R, double x, double z, double far) {
  if (x < R.x0 - far || x > R.x1 + far || z < R.z0b - far || z > R.z1 + far) return INF; bool in = false; double d = 1e18; const double px = x * 10, pz = z * 10;
  for (int i = 0, j = R.n - 1; i < R.n; j = i++) { const double ax = R.ring[j][0], az = R.ring[j][1], bx = R.ring[i][0], bz = R.ring[i][1]; if ((az > pz) != (bz > pz) && px < (bx - ax) * (pz - az) / (bz - az) + ax) in = !in;
    const double ux = bx - ax, uz = bz - az, t = clampd(((px - ax) * ux + (pz - az) * uz) / (ux * ux + uz * uz), 0, 1), ex = ax + ux * t - px, ez = az + uz * t - pz; d = lo(d, ex * ex + ez * ez); }
  return (in ? -sq(d) : sq(d)) / 10;
}
// whether it is on a real one's pavement
static bool onPaved(const Real& R, double x, double z) {
  const int k = (int)fl((z - R.z0) / R.step); if (k < 0 || k >= BANDS || x < R.x0 || x > R.x1) return false; bool in = false; const double px = x * 10, pz = z * 10;
  for (const i16 *e = R.edge[R.at[k]], *s = R.edge[R.at[k + 1]]; e < s; e += 4) if ((e[1] > pz) != (e[3] > pz) && px < ((double)e[2] - e[0]) * (pz - e[1]) / ((double)e[3] - e[1]) + e[0]) in = !in; return in;
}

// how far (x, z) is outside the levelled ground (0 inside), how far inside it (0 outside)
static inline double outside(double x, double z, int real = 0, double far = 0) { if (real) { const Real& R = own(real); return hi(0, off(R, x, z, hi(far, R.ease))); } double d = INF; for (const Rect& r : LEVEL) { const double e = hyp2(hi(0, hi(r.x0 - x, x - r.x1)), hi(0, hi(r.z0 - z, z - r.z1))); if (e < d) d = e; } return d; }
static inline double inside(double x, double z, int real = 0) { if (real) return hi(0, -off(own(real), x, z, 0)); double d = 0; for (const Rect& r : LEVEL) { const double e = lo(lo(x - r.x0, r.x1 - x), lo(z - r.z0, r.z1 - z)); if (e > d) d = e; } return d; }
// whether it is within m of the first n of KEEP: 2, inside the fence (m < 0: at least -m inside it); 4, what a real place's roads, buildings and trees keep clear of
static inline bool within(double x, double z, double m, int n = 4, int real = 0) { if (real) return off(own(real), x, z, hi(0, m)) < m; for (int k = 0; k < n; k++) { const Rect& r = KEEP[k]; if (x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m) return true; } return false; }
}

// The airport's ground plan (#358), the same at every place: levelled over what's the airport's (the runways and their 30 m overruns, the apron, the terminal, hangars and tower, the launch
// pad, the glideslope's antenna at x -278) and a little round it; the fence FENCE_OUT m out from that: a real place's roads, buildings and trees come right up to it, as at a real airfield (the
// old box, 80 m and more out, left a wide empty ring, NYC). The south-east corner left out, x > CORNER_X and z > CORNER_Z (beside the runways' 36 ends, past the apron: nothing of the airport's
// stands there; Lauterbrunnen's Wilderswil bypass and the lanes over its tunnel run there). Each shape is rectangles {x0, x1, z0, z1}: the runways' strip (all of the length, west of the
// corner) and the apron's (all of the width, north of it), then the lights': the approach lights' rows past the 36 ends and the localizers past the 18 ends (airport.h), outside the
// fence, levelled, and kept clear of the real place's roads and buildings.
// Airport coordinates: runways along z, 1800 m long, thresholds of the 36s at z = +900 (they take off towards -z), the parallel taxiway at x 62..98, the apron east of it.
#pragma once
#include "mem.h"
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
// how far (x, z) is outside the levelled ground (0 inside), how far inside it (0 outside)
static inline double outside(double x, double z) { double d = INF; for (const Rect& r : LEVEL) { const double e = hyp2(hi(0, hi(r.x0 - x, x - r.x1)), hi(0, hi(r.z0 - z, z - r.z1))); if (e < d) d = e; } return d; }
static inline double inside(double x, double z) { double d = 0; for (const Rect& r : LEVEL) { const double e = lo(lo(x - r.x0, r.x1 - x), lo(z - r.z0, r.z1 - z)); if (e > d) d = e; } return d; }
// whether it is within m of the first n of KEEP: 2, inside the fence (m < 0: at least -m inside it); 4, what a real place's roads, buildings and trees keep clear of
static inline bool within(double x, double z, double m, int n = 4) { for (int k = 0; k < n; k++) { const Rect& r = KEEP[k]; if (x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m) return true; } return false; }
}

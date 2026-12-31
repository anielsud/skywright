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
// A place may have two (next: the second, 1, 2 ...; 0: no more): what takes `real` goes by them all, the first being the place's own origin. ox, oz: what the outline and the pavement are measured from; rings: where each of its outlines starts; own: the outlines of
// the buildings that are built as themselves, starting at owns[k] (none: whatever is inside the outline is its own, and no other building stands there)
struct Real { const char* id; int next; double ox, oz; const i16 (*ring)[2]; const u16* rings; int nRing; const i16 (*own)[2]; const u16* owns; int nOwn; const i16 (*edge)[4]; const u16* at; double z0, step, y, ease; int nRun; Way run[4]; double tower[3], sock[2], spot[2], pad[2], fire[2], loop[4][2]; double x0, x1, z0b, z1; double gone[10][3]; };
static constexpr int BANDS = 64, FIELDS = 2, RUNWAYS = 6; // (FIELDS, RUNWAYS: the most a place has)
#define SKY_FIELD(K) K##_RING, K##_RINGS, sizeof K##_RINGS / 2 - 1, K##_OWN, K##_OWNS, sizeof K##_OWNS / 2 - 1, K##_EDGE, K##_AT, K##_Z0, K##_STEP
static constexpr Real REAL[] = {{"lga", 2, 0, 0, SKY_FIELD(LGA), 4, 12, 2, {{0, 0, 2134, 45.72, 0, "4", "22"}, {690.5, -417, 2135, 46, -90, "13", "31"}}, {500.5, 72, 205}, {-45, 700}, {-262, 141}, {-179, 280}, {-320, 6}, {{700, -185}, {700, 40}, {975, 40}, {975, -185}}, -652, 1917, -1153, 1112,
  {{500.4, 204.9, 14}, {321, 343, 14}, {440, 225, 14}, {500, 298, 16}, {387, 409, 14}, {412, 318, 45}, {1251, 134, 12}, {1353, 153, 12}, {1342, 210, 12}, {1240, 191, 12}}},
  {"jfk", 0, 14000, 8700, SKY_FIELD(JFK), 4, 12, 4, {{14135.1, 9408.1, 4409, 61, 91.094, "31L", "13R"}, {14786.7, 7353.1, 3039.5, 61, -88.912, "13L", "31R"}, {15661, 8705, 3680, 61, 1.378, "4L", "22R"}, {16562, 8264.6, 2559.3, 61, 1.381, "4R", "22L"}}, {14804.4, 98.4, 8422.2}, {16280, 9440}, {0, 0}, {14016.2, 6978.9}, {0, 0}, {}, 10978, 16668, 6676, 10595, {}}};
#undef SKY_FIELD
static inline const Real& own(int real) { return REAL[real - 1]; }
// which is the one a place names (1, 2, ...); 0: none, the plan above
static int realOf(const char* id) { for (int k = 0; k < (int)(sizeof REAL / sizeof *REAL); k++) { const char *a = REAL[k].id, *b = id; while (*a && *a == *b) a++, b++; if (*a == *b) return k + 1; } return 0; }
// f(R) of each of a place's, in their order; how many runways they have together; the k-th of those, and whose it is
template <class F> static inline void each(int real, F f) { for (int k = real; k; k = REAL[k - 1].next) f(REAL[k - 1], k); }
static int runways(int real) { int n = 0; each(real, [&](const Real& R, int) { n += R.nRun; }); return n; }
static const Way& runway(int real, int k, const Real** whose = 0) { for (int q = real; q; q = REAL[q - 1].next) { const Real& R = REAL[q - 1]; if (k < R.nRun || !R.next) { if (whose) *whose = &R; return R.run[k < R.nRun ? k : 0]; } k -= R.nRun; } if (whose) *whose = REAL; return REAL->run[0]; }
// the one whose tower is nearest to (x, z)
static const Real& nearest(int real, double x, double z) { const Real* b = &own(real); double d = INF; each(real, [&](const Real& R, int) { const double e = hyp2(R.tower[0] - x, R.tower[2] - z); if (e < d) { d = e; b = &R; } }); return *b; }
// how far (x, z) is from a real one's outline, > 0 outside; INF: past `far` of the box round it
static double off(const Real& R, double x, double z, double far) {
  if (x < R.x0 - far || x > R.x1 + far || z < R.z0b - far || z > R.z1 + far) return INF; bool in = false; double d = 1e18; const double px = (x - R.ox) * 10, pz = (z - R.oz) * 10;
  for (int q = 0; q < R.nRing; q++) for (int i = R.rings[q], j = R.rings[q + 1] - 1; i < R.rings[q + 1]; j = i++) { const double ax = R.ring[j][0], az = R.ring[j][1], bx = R.ring[i][0], bz = R.ring[i][1]; if ((az > pz) != (bz > pz) && px < (bx - ax) * (pz - az) / (bz - az) + ax) in = !in;
    const double ux = bx - ax, uz = bz - az, t = clampd(((px - ax) * ux + (pz - az) * uz) / (ux * ux + uz * uz), 0, 1), ex = ax + ux * t - px, ez = az + uz * t - pz; d = lo(d, ex * ex + ez * ez); }
  return (in ? -sq(d) : sq(d)) / 10;
}
// whether it is on a real one's pavement
static bool onPaved(const Real& R, double x, double z) {
  if (x < R.x0 || x > R.x1) return false; const int k = (int)fl((z - R.oz - R.z0) / R.step); if (k < 0 || k >= BANDS) return false; bool in = false; const double px = (x - R.ox) * 10, pz = (z - R.oz) * 10;
  for (const i16 *e = R.edge[R.at[k]], *s = R.edge[R.at[k + 1]]; e < s; e += 4) if ((e[1] > pz) != (e[3] > pz) && px < ((double)e[2] - e[0]) * (pz - e[1]) / ((double)e[3] - e[1]) + e[0]) in = !in; return in;
}
static bool paved(double x, double z, int real) { for (int k = real; k; k = REAL[k - 1].next) if (onPaved(REAL[k - 1], x, z)) return true; return false; }
// whether a building of the city's at (x, z) is replaced by a real one's own (or stands in its aeroplanes' way)
static bool taken(const Real& R, double x, double z) {
  if (!R.nOwn) { if (off(R, x, z, 0) < 0) return true; for (const auto& g : R.gone) if (g[2] > 0 && hyp2(x - g[0], z - g[1]) < g[2]) return true; return false; } if (x < R.x0 || x > R.x1 || z < R.z0b || z > R.z1) return false; const double px = (x - R.ox) * 10, pz = (z - R.oz) * 10;
  for (int q = 0; q < R.nOwn; q++) { bool in = false; for (int i = R.owns[q], j = R.owns[q + 1] - 1; i < R.owns[q + 1]; j = i++) { const double ax = R.own[j][0], az = R.own[j][1], bx = R.own[i][0], bz = R.own[i][1]; if ((az > pz) != (bz > pz) && px < (bx - ax) * (pz - az) / (bz - az) + ax) in = !in; } if (in) return true; }
  return onPaved(R, x, z);
}
// how far (x, z) is outside the levelled ground (0 inside), how far inside it (0 outside)
static inline double outside(double x, double z, int real = 0, double far = 0) { if (real) { double d = INF; each(real, [&](const Real& R, int) { d = lo(d, off(R, x, z, hi(far, R.ease))); }); return hi(0, d); } double d = INF; for (const Rect& r : LEVEL) { const double e = hyp2(hi(0, hi(r.x0 - x, x - r.x1)), hi(0, hi(r.z0 - z, z - r.z1))); if (e < d) d = e; } return d; }
static inline double inside(double x, double z, int real = 0) { double d = 0; if (real) { each(real, [&](const Real& R, int) { d = hi(d, -off(R, x, z, 0)); }); return d; } for (const Rect& r : LEVEL) { const double e = lo(lo(x - r.x0, r.x1 - x), lo(z - r.z0, r.z1 - z)); if (e > d) d = e; } return d; }
// whether it is within m of the first n of KEEP: 2, inside the fence (m < 0: at least -m inside it); 4, what a real place's roads, buildings and trees keep clear of
static inline bool within(double x, double z, double m, int n = 4, int real = 0) { if (real) { for (int k = real; k; k = REAL[k - 1].next) if (off(REAL[k - 1], x, z, hi(0, m)) < m) return true; return false; } for (int k = 0; k < n; k++) { const Rect& r = KEEP[k]; if (x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m) return true; } return false; }
}

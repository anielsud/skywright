// The plans of the stunt parks, the canyon jump and the water parks: the numbers their places, their levelled ground, their models and what drives a vehicle through them all go by. The one copy of them: the game's
// steps read them here (placeSites.h, placeBuilt.h), a page and the tools that build the models (tools/models/parks/plan.mjs) through the small module (places.cpp pdParks). What only a model's builder
// needs of a layout (where its kickers, flags and stands go) is the tools'.
//   a park's frame: metres from its middle, x along it, z across it, y up; turned by its yaw. A stunt park: straight 1 (z = RT, heading +x), the banked east turn, straight 2 (z = -RT, heading -x), the bowl
//   the canyon jump's: x along the jump from its launch rim's edge, y up from that rim; the far rim's edge at x = its gap
//   a water park's: the main lane at z = 0
#pragma once
namespace parkPlan {
// The stunt park's course (tools/models/parks/stunt.mjs builds it): four lanes along x, one after the other, joined by turns; TW: half the track's width
//   A (z = LANES[0], heading +x) -> the first berm (at x = XE, RE round) -> B (-x) -> the wall ride (at XW, RW round) -> C (+x) -> the second berm -> D (-x) -> the sweeper (at XS, RS round) -> A
// The start: a tower beside A (START: x, how high, z), its ramp running down to it, in line with the loop's way in. JUMP: where the canyon jump's run-up begins, seen from the pad's middle (x, z): a lane bends out to it between the two berms
static constexpr double TW = 7, LANES[4] = {58, 20, -20, -58}, XE = 104, RE = 19, XW = -66, RW = 20, XS = -76, RS = 58, START[3] = {-94, 10, 69.5}, JUMP[2] = {165, 30}, BOWL_R = 9, BOWL_DEG = 78; // (BOWL: the wall ride's curve, how far round it goes)
// what every park has: the dirt pad's half sizes; the ground levelled for it (LEVEL and FLAT past that, then blended; never raised more than about FILL).
// The levelled ground is in what is stored of a place (its squares: tools/bake/SQUARES.md), so LEVEL, FLAT and BLEND stay as they are: the pad has to lie on it
static constexpr double PAD[2] = {150, 85}, LEVEL[2] = {146, 76}, FLAT = 30, BLEND = 60, FILL = 8;
static_assert(PAD[0] <= LEVEL[0] + FLAT && PAD[1] <= LEVEL[1] + FLAT);
// the canyon jump: its launch ramp (how high, how steep at the lip, where that is), the landing ramp's radius; the rocket strip's length, and the start's distance before it
static constexpr double HK = 16, STEEP = 25, THETA = (25 * 3.141592653589793) / 180, LIP = -8, RL = 260, STRIP = 170, SPAWN = 30;
// the water parks' course: its footprint, where boats start, the main lane
static constexpr double WET[4] = {-175, 120, -72, 72}, WET_START = -122, WET_Z = 0;
static constexpr double SEEN = 9000, WET_SEEN = 7000; // (m: drawn from no farther off)
// a park's look, by the name a place has for it (places.h theme): its pad's ground, its worn track; whose boards it shows (assets/pictures/stunt-<signs>.webp; a water park's: stunt-water-<signs>.webp)
struct Theme { const char *id, *signs; unsigned dirt, worn; };
static constexpr Theme THEMES[4] = {{"canyon", "classic", 0xc49a6a, 0x8f6440}, {"urban", "graffiti", 0x8c8a86, 0x55575a}, {"alpine", "alpine", 0x7d8a4a, 0x6f5a3c}, {"tropical", "tropical", 0xe8d8aa, 0xc8b07c}};
// a kicker h high whose slope grows to THETA at its lip: how long it is
static inline double rampLength() { const double a = (((THETA * 180) / 3.141592653589793) * 3.141592653589793) / 180, r = HK / (1 - fcos(a)); return r * fsin(a); }
// the jump over a gap (its width; its rims' heights), and its flight: the launch speed that brings you down on the landing ramp's curve exactly where its slope is the flight path's
struct Flight {
  double yB, xT, yT, v, v0, add, phi, ramp0, runStart, runEnd, landEnd; // (the run-out's level over the launch rim, the touchdown; the speed at the lip, the strip's (up the ramp you lose some, and a little to drag), its push: from a standstill to past that by its end; the flight's slope there; the ramp's foot, the run-up's start, the run-out's end, the landing ramp's)
  static constexpr double G = 9.81;
  static double tan() { return fsin(THETA) / fcos(THETA); }
  static double y(double v, double x) { const double c = fcos(THETA), c2 = c * c; return HK + (x - LIP) * tan() - (G * (x - LIP) * (x - LIP)) / (2 * v * v * c2); }
  static double slope(double v, double x) { const double c = fcos(THETA), c2 = c * c; return tan() - (G * (x - LIP)) / (v * v * c2); }
  Flight(double gap, double hA, double hB) {
    yB = hB - hA + 0.05; xT = gap + 20; ramp0 = LIP - rampLength(); double a = 20, b = 150; for (int i = 0; i < 60; i++) { const double m = (a + b) / 2, p = jatan2(-slope(m, xT), 1); if (y(m, xT) - (yB + RL * (1 - fcos(p))) > 0) b = m; else a = m; }
    v = (a + b) / 2; phi = jatan2(-slope(v, xT), 1); yT = y(v, xT); v0 = __builtin_sqrt(v * v + 2 * G * HK) + 2; add = (1.15 * v0 * v0) / (2 * STRIP); runStart = ramp0 - STRIP - SPAWN - 15; runEnd = gap + 222; landEnd = xT + RL * fsin(phi);
  }
};
static const Theme* theme(const char* id) { for (const Theme& t : THEMES) { const char *a = t.id, *b = id; while (*a && *a == *b) a++, b++; if (*a == *b) return &t; } return 0; }
}
// the launch complex (launchpad.js stands a rocket on it): half its slab, that over the ground, the spillway past the trench's end, all of it within SITE m of its middle; its ramp
namespace padPlan { static constexpr double HALF = 17, RAISE = 1.2, SPILL = 14, SITE = 56, RAMP = 11, RAMP_W = 8; }

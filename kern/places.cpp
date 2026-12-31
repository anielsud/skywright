// What the page needs of the places before the game's module has a memory to be in (src/placeK.js): the tables of them (places.h, looks.h) and the airport's plan, as it reads its menus and builders; and the far
// tiles' own job, which the worker that fetches them runs (src/geostream.js). The same sources as the game's (kern/field.cpp).
// optimise: -Os
#include "geo.h"
#include "looks.h"
#include "airportPlan.h"
#include "sitePlans.h"
EX(pdTable) const char* pdTable(int k) { return k == 1 ? LOOKS : k == 2 ? SITES : k == 3 ? WEATHERS : PLACES; } // (as text: the places; their looks, their sites, the kinds of weather)
// the airport's plan: LEVEL's four and KEEP's four, then the numbers by themselves
EX(pdPlan) const double* pdPlan() { using namespace plan; static double o[32 + 24]; memcpy(o, LEVEL, sizeof LEVEL); memcpy(o + 16, KEEP, sizeof KEEP); const double v[24] = {INX0, INX1, INZ, CORNER_X, CORNER_Z, FENCE_OUT, KEEP_ROAD, KEEP_BUILDING, FX0, FX1, FZ, GATE_HALF, BOX, ROAD_X0, ROAD_W, GATE_X, GATE_Z, ALS_START, ALS_ROWS, ALS_STEP, ALS_HALF, ALS_WIDE, LOC_Z, TAXI_X0}; memcpy(o + 32, v, sizeof v); return o; }
// the real airports (airportPlan.h REAL), the k-th: its id; its height, its box (x, z, x, z), which is the place's next (0: none), its runways (how many; x, z, length, width, turn each, degrees)
EX(pdOwn) const char* pdOwn(int k) { return k < (int)(sizeof plan::REAL / sizeof *plan::REAL) ? plan::REAL[k].id : 0; }
EX(pdOwnIs) const double* pdOwnIs(int k) { const plan::Real& R = plan::REAL[k]; static double o[27]; const double v[7] = {R.y, R.x0, R.z0b, R.x1, R.z1, (double)R.next, (double)R.nRun}; memcpy(o, v, 56); for (int r = 0; r < 4; r++) memcpy(o + 7 + r * 5, &R.run[r], 40); return o; }
// the parks' plans (sitePlans.h): the numbers by themselves, in the order src/placeK.js PARKS has their names; then a look's (its ground, its worn track; k: which), its name and its boards'
EX(pdParks) const double* pdParks() { using namespace parkPlan; static double o[44]; const double v[44] = {TW, LANES[0], LANES[1], LANES[2], LANES[3], XE, RE, XW, RW, XS, RS, START[0], START[1], START[2], JUMP[0], JUMP[1], BOWL_R, BOWL_DEG, PAD[0], PAD[1], FLAT, BLEND, FILL, HK, STEEP, THETA, LIP, RL, STRIP, SPAWN, WET[0], WET[1], WET[2], WET[3], WET_START, WET_Z, SEEN, WET_SEEN, padPlan::HALF, padPlan::RAISE, padPlan::SPILL, padPlan::SITE, padPlan::RAMP, padPlan::RAMP_W}; memcpy(o, v, sizeof v); return o; }
EX(pdLook) const char* pdLook(int k, int what) { return k < 0 || k > 3 ? 0 : what ? parkPlan::THEMES[k].signs : parkPlan::THEMES[k].id; }
EX(pdPaint) u32 pdPaint(int k, int worn) { return worn ? parkPlan::THEMES[k & 3].worn : parkPlan::THEMES[k & 3].dirt; }
// the canyon jump over a gap (its width, its rims' heights): sitePlans.h Flight's numbers
EX(pdFlight) const double* pdFlight(double gap, double hA, double hB) { static parkPlan::Flight f(1, 0, 0); f = parkPlan::Flight(gap, hA, hB); return &f.yB; }

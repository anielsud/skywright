// What the page needs of the places before the game's module has a memory to be in (src/placeK.js): the tables of them (places.h, looks.h) and the airport's plan, as it reads its menus and builders; and the far
// tiles' own job, which the worker that fetches them runs (src/geostream.js). The same sources as the game's (kern/field.cpp).
// optimise: -Os
#include "geo.h"
#include "looks.h"
#include "airportPlan.h"
EX(pdTable) const char* pdTable(int k) { return k == 1 ? LOOKS : k == 2 ? SITES : k == 3 ? WEATHERS : PLACES; } // (as text: the places; their looks, their sites, the kinds of weather)
// the airport's plan: LEVEL's four and KEEP's four, then the numbers by themselves
EX(pdPlan) const double* pdPlan() { using namespace plan; static double o[32 + 24]; memcpy(o, LEVEL, sizeof LEVEL); memcpy(o + 16, KEEP, sizeof KEEP); const double v[24] = {INX0, INX1, INZ, CORNER_X, CORNER_Z, FENCE_OUT, KEEP_ROAD, KEEP_BUILDING, FX0, FX1, FZ, GATE_HALF, BOX, ROAD_X0, ROAD_W, GATE_X, GATE_Z, ALS_START, ALS_ROWS, ALS_STEP, ALS_HALF, ALS_WIDE, LOC_Z, TAXI_X0}; memcpy(o + 32, v, sizeof v); return o; }

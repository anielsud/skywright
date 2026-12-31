// Where a flight starts and what kind of vehicle starts it (src/startChoice.js, src/vehicleKind.js: the page's side, and the words). The start asked for in the flight setup turned into the start this vehicle really
// gets at this place, open water found to start on, the approach and the start in the air planned over the ground, and the spot guessed before the place is in. Each one call; the ground it looks at is the World's own.
#pragma once
#include "fmath.h"
#include "world.h"
#include "made.h"
namespace game { namespace starts {
enum { RUNWAY, AIR, WATER, APPROACH, PAD, PARK, ROAD, EVEL, MARINA, WATERPARK, TRACK, SITE, OTHER = -1 }; // (start ids: src/startChoice.js IDS. SITE: the site's own kind)
enum { SPAWN_NONE, SPAWN_WATERPARK, SPAWN_AFLOAT, SPAWN_STAND, SPAWN_PARK, SPAWN_RUNWAY, SPAWN_PAD, SPAWN_WATER };
enum { AT_NONE, AT_SITE, AT_WATER };
enum { PLANE, HELI, ROCKET, CAR, BIKE, BOAT }; // (src/vehicleKind.js KINDS)
static double said[8];
static bool isLandStart(int s) { return s == PARK || s == ROAD || s == EVEL || s == TRACK; }

// the player-facing kind (bench.h Sort, in the same order)
static int kind(bool boat, bool car, bool bike, bool heli, bool rocket, bool vertical, double wingArea) { return bench::sortOf(boat, car, bike, heli, rocket, vertical, wingArea); }

struct Veh { bool car, boat, heli, vertical, floats; double wingArea; bool gearOK, hasEngine; };
struct Cfg { int start, landStart, boatStart; bool landing; };
struct Place { bool site, afloat, busy, padOK, park, wpark, water; }; // (site: the place's own start for it, afloat: that's on the water; park: a start for the land choice asked)
struct Choice { int start, spawn; bool site, park, wpark; int at; };
// the start a vehicle gets
static Choice choose(const Veh& v, const Cfg& c, const Place& w) {
  // cars and bikes have their own start choices, the stunt park by default; an amphibian may pick a boat's start instead, and then starts as a boat does
  const bool afloatStart = v.car && v.boat && !v.heli && (c.landStart == MARINA || c.landStart == WATER), land = v.car && !v.heli && !afloatStart;
  int start = land ? (isLandStart(c.landStart) || c.landStart == RUNWAY ? c.landStart : PARK) : afloatStart ? c.landStart : v.boat ? (c.boatStart == MARINA || c.boatStart == WATERPARK || c.boatStart == WATER || c.boatStart == RUNWAY ? c.boatStart : MARINA) : c.start;
  if (c.landing && !v.boat) start = APPROACH;
  else if (start == WATER || (start == RUNWAY && v.floats && !v.gearOK)) start = WATER;
  if (start == RUNWAY && !v.hasEngine && !v.boat) start = AIR;
  if (v.boat && (start == WATER || (start == MARINA && !w.site)) && !w.water) start = RUNWAY; // (no water here at all: it sits on the runway)
  if (v.car && v.wingArea < 0.5 && (start == AIR || start == APPROACH)) start = RUNWAY; // (cars without wings start on the ground)
  if (v.vertical && start != WATER) start = w.padOK ? PAD : RUNWAY; // (rockets launch standing on their tail)
  const bool park = land && isLandStart(start) && !c.landing && w.park; // (the stunt park's arch, a street or the canyon jump)
  if (!park && isLandStart(start)) start = RUNWAY;
  const bool site = !park && !c.landing && ((start == RUNWAY && !v.boat) || start == MARINA) && w.site; // (a place's own start for this kind of vehicle; boats: the marina, when they pick it)
  if (start == MARINA && !site) start = WATER;
  const bool wpark = start == WATERPARK && w.wpark;
  if (start == WATERPARK && !wpark) start = w.site ? MARINA : WATER;
  int spawn = SPAWN_NONE, at = AT_NONE;
  if (wpark) spawn = SPAWN_WATERPARK;
  else if (start == MARINA && !site) { if (w.site) { start = SITE; spawn = SPAWN_AFLOAT; at = AT_SITE; } else start = WATER; } // (no water park here: the marina)
  else if (site && w.afloat) { start = SITE; spawn = SPAWN_AFLOAT; at = AT_SITE; }
  else if (site && !w.busy) { start = SITE; spawn = SPAWN_STAND; }
  else if (park) spawn = SPAWN_PARK;
  else if (start == RUNWAY) spawn = SPAWN_RUNWAY;
  else if (start == PAD) spawn = SPAWN_PAD;
  else if (start == WATER) { if (w.water) { spawn = SPAWN_WATER; at = AT_WATER; } else start = AIR; }
  return {start, spawn, site, park, wpark, at};
}

// open water to start on: a place's own seaplane spot, else a river (the page knows where: `river`), else the nearest open stretch -> 0 none, 1 at (x, z), 2 the river
static int water(bool spot, double wx, double wz, bool river, double& x, double& z) {
  if (spot && gridAt(wx, wz) < WLD.water - 2) { x = wx; z = wz; return 1; }
  if (river) return 2;
  for (int r = 300; r < 6000; r += 150) for (double a = 0; a < PI * 2; a += 0.25) {
    const double px = fcos(a) * r, pz = fsin(a) * r; bool ok = true; for (int k = -6; k <= 6; k++) if (gridAt(px, pz + k * 60) > WLD.water - 2) { ok = false; break; }
    if (ok) { x = px; z = pz + 200; return 1; }
  }
  return 0;
}

// ---- starts in the air: the terrain sampled, and a runway end, glide angle and distance picked that clear it
static const double MARGIN = 30;
static double groundMax(double x, double z, double r) {
  double m = WLD.water; const double d[5][2] = {{0, 0}, {r, 0}, {-r, 0}, {0, r}, {0, -r}}; for (int i = 0; i < 5; i++) m = hi(m, gridAt(x + d[i][0], z + d[i][1])); return m;
}
struct Plan { double s, dist, deg, worst, heading, alt; };
// a runway: its middle, how long, how high, how it is turned (radians; 0: along z). along: a point w m from its middle towards the end it is taken off from, u m to that way's right
struct Way { double x, len, h, z = 0, turn = 0; V3 along(double u, double w) const { if (turn == 0) return {x + u, h, z + w}; const double c = fcos(turn), s = fsin(turn); return {x + u * c + w * s, h, z - u * s + w * c}; } };
static double way(double turn) { return turn * (PI / 180); }
static double at(const Way& R, double w, double r) { const V3 q = R.along(0, w); return groundMax(q.x, q.z, r); }
// s = +1 approaches over +z flying towards -z (heading 0), s = -1 from -z (heading pi)
static Plan approach(const Way& R) { const double L = R.len, h = R.h;
  static const double DEGS[4] = {3, 4, 5, 6.5}, TANS[4] = {0.05240777928304121, 0.06992681194351041, 0.08748866352592401, 0.1139356083016455}; // (their tangents as JS has them)
  Plan best = {}; bool any = false; static const double DISTS[4] = {2600, 2000, 1500, 1100}, SIDES[2] = {1, -1};
  for (const double dist : DISTS) for (int k = 0; k < 4; k++) for (const double s : SIDES) {
    const double t = TANS[k]; double worst = INF;
    for (int d = 0; d <= dist; d += 40) { const double need = h + d * t + 3, g = at(R, s * (L / 2 - 380 + d), 60); worst = lo(worst, need - g - (d > 500 ? MARGIN : 0)); }
    const Plan c = {s, dist, DEGS[k], worst, s > 0 ? 0 : PI, h + dist * t + 3};
    if (worst >= 0) return c;
    if (!any || worst > best.worst) { best = c; any = true; }
  }
  best.alt -= best.worst; return best; // (nothing clean: the best one steepened until it clears)
}
static Plan airStart(const Way& R, double above) { const double L = R.len, h = R.h;
  const auto plan = [&](double s) { double need = h + above; for (int d = 0; d <= 3000; d += 100) need = hi(need, at(R, s * (L / 2 + 1200 - d), 300) + 250); return Plan{s, 0, 0, 0, s > 0 ? 0 : PI, need}; }; // (the start point and the 3 km run in)
  const Plan a = plan(1), b = plan(-1); return b.alt < a.alt - 50 ? b : a; // (the usual side unless the other is clearly lower)
}

// ---- put there: a vehicle at the runway's start (RUNWAY; a rocket standing on its tail), in the air on the runway's line (AIR: a helicopter hovering), or on its way in to land (APPROACH: gear and flaps down);
// slot: its place among those who start together: side by side, stepped up. -> the plan, and the throttle it starts with
struct Seated { Plan plan; double throttle; };
static Seated seat(Vehicle& A, int start, const Way& R, bool heli, bool vertical, double stall, int slot) {
  Head& H = A.h; const double len = R.len, h = R.h; const auto put = [&](double u, double w, double heading, double pitch, bool air, double y, double v) { const V3 q = R.along(u, w); made::spawn(A, q.x, q.z, heading + R.turn, pitch, air, y, v); }; const double fast = clampd(stall - stall == 0 ? stall * 1.45 : 45, 32, 110); /* (none it could stall at: 45 m/s) */
  if (start == AIR) { const Plan p = airStart(R, heli ? 120 : 450); const double aside = slot ? (slot % 2 ? 1 : -1) * (double)((slot + 1) / 2) * 70 : 0; put(aside, p.s * (len / 2 + 1200 + slot * 40), p.heading, 0, true, p.alt + slot * 30, heli ? 0 : fast * 1.1); H.flaps = 0; return {p, heli ? 0.5 : H.hasEngine != 0 ? 0.65 : 0}; }
  if (start == APPROACH) { const Plan p = approach(R); put(0, p.s * (len / 2 - 380 + p.dist), p.heading, -0.02, true, p.alt, heli ? 20 : fast); H.gearDown = H.gearT = H.flaps = 1; return {p, heli ? 0.45 : 0.55}; }
  put(0, len / 2 - 60, 0, vertical ? PI / 2 : 0, false, 0, 0); return {{1, 0, 0, 0, 0, h}, 0};
}

// where a flight will start, about, before the place's data is in. In the air: the side airStart / approach try first; other: the baked places where those planners choose the runway's other end (bit 1 the landing, bit 2 a helicopter)
static void guess(const Veh& v, const Cfg& c, int other, const Way& R, double& x, double& z) {
  const double len = R.len; const auto on = [&](double w) { const V3 q = R.along(0, w); x = q.x; z = q.z; };
  const bool runway = c.start == RUNWAY;
  if (c.landing && !v.boat) { on((other & 1 ? -1 : 1) * (len / 2 - 380 + 2600)); return; }
  if (v.boat || v.car || v.vertical) { if (runway) on(len / 2 - 60); else x = z = 0; return; }
  if (c.start == AIR) { on(((other & 2) && v.heli ? -1 : 1) * (len / 2 + 1200)); return; }
  if (runway) on(len / 2 - 60); else x = z = 0;
}
} }

EX(stKind) int stKind(int boat, int car, int bike, int heli, int rocket, int vertical, double wingArea) { return game::starts::kind(boat, car, bike, heli, rocket, vertical, wingArea); }
// bits: 1 car, 2 boat, 4 heli, 8 vertical, 16 floats, 32 gearOK, 64 hasEngine, 128 landing; place: 1 site, 2 afloat, 4 busy, 8 padOK, 16 park, 32 wpark, 64 water
EX(stChoose) double* stChoose(int bits, double wingArea, int start, int landStart, int boatStart, int place) {
  using namespace game::starts; const Choice c = choose({!!(bits & 1), !!(bits & 2), !!(bits & 4), !!(bits & 8), !!(bits & 16), wingArea, !!(bits & 32), !!(bits & 64)}, {start, landStart, boatStart, !!(bits & 128)}, {!!(place & 1), !!(place & 2), !!(place & 4), !!(place & 8), !!(place & 16), !!(place & 32), !!(place & 64)});
  said[0] = c.start; said[1] = c.spawn; said[2] = c.site; said[3] = c.park; said[4] = c.wpark; said[5] = c.at; return said;
}
EX(stWater) double* stWater(int spot, double wx, double wz, int river) { using namespace game::starts; double x = 0, z = 0; said[0] = water(spot, wx, wz, river, x, z); said[1] = x; said[2] = z; return said; }
// start: RUNWAY, AIR or APPROACH; flags: 1 a helicopter, 2 it stands on its tail -> which end of the runway, the throttle
EX(stSeat) double* stSeat(double* d, const i32* n, int start, double x, double z, double turn, double len, double h, int flags, double stall, int slot) { using namespace game::starts; game::Vehicle A = game::vehicleAt(d, n); const Seated p = seat(A, start, {x, len, h, z, way(turn)}, flags & 1, (flags & 2) != 0, stall, slot); said[0] = p.plan.s; said[1] = p.throttle; return said; }
EX(stApproach) double* stApproach(double x, double z, double turn, double len, double h) { using namespace game::starts; const Plan p = approach({x, len, h, z, way(turn)}); said[0] = p.s; said[1] = p.dist; said[2] = p.deg; said[3] = p.worst; said[4] = p.heading; said[5] = p.alt; return said; }
EX(stAirStart) double* stAirStart(double x, double z, double turn, double len, double h, double above) { using namespace game::starts; const Plan p = airStart({x, len, h, z, way(turn)}, above); said[0] = p.s; said[1] = p.heading; said[2] = p.alt; return said; }
// bits, start as stChoose's
EX(stGuess) double* stGuess(int bits, int start, int other, double x, double z, double turn, double len) { using namespace game::starts; guess({!!(bits & 1), !!(bits & 2), !!(bits & 4), !!(bits & 8), false, 0, false, false}, {start, 0, 0, !!(bits & 128)}, other, {x, len, 0, z, way(turn)}, said[0], said[1]); return said; }

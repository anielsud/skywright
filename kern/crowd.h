// The crowd of a place, as a flight has it (people.h works a chunk's people out, finds and draws them; src/crowd.js is the page's side): how many there are at each quality, where a city is busy,
// what they wear, which squares have people, which is worked out next and for how long a frame, and when who is drawn is chosen again.
#pragma once
#include "people.h"
#include "fmath.h"
namespace game { namespace crowd {
// by the picture's detail. reach: m people are drawn to; near: m (to a 50 m cell) the detailed figure is; dens: times the people a metre; walk: they walk (it costs nothing more: the pose comes from
// the same texture); furn: 1 what stands on the sidewalks, 2 and benches where they are wide; furnR: m it is drawn to; the walk's stride: the file's
static const Looks LEVELS[4] = {
  {120, 32, 0.22, 1, 0, 0, 0}, /* (Low: fewer, closer; owner's call 2026-12-08: Niam plays Low) */ {160, 45, 0.35, 1, 2, 80, 0}, {320, 60, 0.65, 1, 2, 160, 0}, {460, 85, 1, 1, 2, 320, 0}};
static const double GEN_MS = 1.5, MOVED = 8, PAUSE = 0.2; // (ms a frame for an arrived chunk's people; m the camera goes, and s that pass, before who is drawn is chosen again)
// where it is busy: latitude, longitude, radius m, people a metre of pavement in the middle, over 0.03 everywhere; the second list on footways only
static const double HOT[][4] = {
  {40.7580, -73.9855, 320, 0.26}, /* Times Square */ {40.7540, -73.9800, 1300, 0.07}, /* Midtown */ {40.7497, -73.9877, 350, 0.1}, /* Herald Square, 34th St */ {40.7587, -73.9787, 300, 0.08}, /* Rockefeller Center */
  {40.7527, -73.9772, 250, 0.08}, /* Grand Central */ {40.7075, -74.0110, 750, 0.06}, /* the Financial District */ {40.7359, -73.9906, 400, 0.06}, /* Union Square */ {40.7233, -74.0020, 600, 0.045}, /* SoHo */
  {40.7290, -73.9970, 450, 0.04}, /* Greenwich Village, Washington Square */ {40.7150, -73.9970, 400, 0.05}, /* Chinatown */ {40.7800, -73.9760, 1300, 0.02} /* the Upper West Side (Columbus Avenue) */};
static const double PED[][4] = {
  {40.7718, -73.9722, 300, 0.3}, /* the Mall, Central Park */ {40.7740, -73.9708, 150, 0.12}, /* Bethesda Terrace */ {40.7061, -73.9969, 750, 0.14}, /* the Brooklyn Bridge's promenade */
  {40.7308, -73.9973, 160, 0.1}, /* Washington Square Park */ {40.7480, -74.0048, 1400, 0.06} /* the High Line */};
// the Jungfrau's villages (and hardly anyone between them: WILD a metre)
static const double VILLAGES[][4] = {
  {46.5985, 7.9079, 420, 0.05}, /* Lauterbrunnen */ {46.6053, 7.9212, 420, 0.05}, /* Wengen */ {46.5590, 7.8925, 420, 0.04}, /* Mürren */ {46.6863, 7.8632, 800, 0.06}, /* Interlaken */ {46.6242, 8.0360, 700, 0.05} /* Grindelwald */};
static const double WILD = 0.004;
static const int NHOT = sizeof(HOT) / 32, NPED = sizeof(PED) / 32, NVIL = sizeof(VILLAGES) / 32;
// what they wear, 0xRRGGBB: shirts, trousers, skin, hair. No tans or browns: on the plain figures they read as bare skin (people.h dress keeps trousers apart from the shirt)
static const double CLOTH[] = {0x1d2a44, 0x111214, 0xe9e7e2, 0x7d8188, 0xa3262a, 0x2f5c9a, 0x7f9a86, 0x3c5a3a, 0x5a2f4f, 0xd9b23a, 0x3f7f86, 0x9fb4c9, 0x2a2c30, 0xdfe3ea, 0x8a2f52, 0x41657e,
  0x23314d, 0x1a1b1e, 0x3b3e45, 0x6b665a, 0x2e3a5a, 0x3a3f36, 0x5d6268, 0x13151a, 0x3a5070, 0xf1c8a8, 0xe0ac86, 0xc68a62, 0xa36a45, 0x7d4c2e, 0x5a3520, 0x16110e, 0x2c1d14, 0x4a3020, 0x8c6a3e, 0xb89a68, 0x9a9a9a, 0x1b1b1b};
static const i32 NCLOTH[4] = {16, 9, 6, 7};

struct Said { double chunks, people, things, near, far, gathers, genMost, gatherMost, ms; }; // (src/crowd.js stats)
struct Folk : Crowd {
  Said said; V3 eye; double last; i32 looked, ways; // (eye, last: where the camera was and when, as who is drawn was chosen; ways: MAP.wayed as last looked at)
  void look(bool all) { roads(all); ways = MAP.wayed; }
  // the next square in reach begun, if none is being worked out, and gone on with for ms; false: nothing to do
  bool more(V3 c, double ms) {
    HITS.folk = this; const double t0 = p_clock(); if (g.plot < 0) { if (MAP.wayed != ways) look(false); const int k = wanted(c); if (k < 0) return false; beginOn(k); }
    while (g.plot >= 0 && !work()) if (p_clock() - t0 > ms) return true; said.chunks++; return true;
  }
  void choose(V3 c, double t) { const double t0 = p_clock(); gather(c); eye = c; last = t; looked = 1; said.gathers++; said.near = near; said.far = far; said.people = people; said.things = things; said.gatherMost = hi(said.gatherMost, p_clock() - t0); }
  void step(V3 c, double t, bool stepped) {
    HITS.folk = this; tumble(clampd(t - looseT, 0, .1)); looseT = t; const double t0 = p_clock(); if (more(c, stepped ? INF : GEN_MS)) said.genMost = hi(said.genMost, p_clock() - t0);
    if (dirty || ((!looked || len(c - eye) > MOVED) && (stepped || t - last > PAUSE))) choose(c, t); said.ms = p_clock() - t0;
  }
};
// (src/realworld.js toLocal)
static void local(const double* d, Spot& s, const double* at) { const double D = 3.141592653589793 / 180, R = 6371008.8, th = d[0] * D, e = (at[1] - d[2]) * D * R * fcos(d[1] * D), n = (at[0] - d[1]) * D * R; s = {e * fcos(th) - n * fsin(th), -(e * fsin(th) + n * fcos(th)), at[2], at[3]}; }
} }
// d: the place's turn, latitude, longitude; the walk's stride; how many people to one there would be (1); a busy spot more, the first (x, z, radius, people a metre: the tests'), if is & 1; is & 2: the Jungfrau's villages, not New York
EX(crNew) game::crowd::Folk* crNew(const double* d, int level, int is) {
  using namespace game; using namespace game::crowd; Folk* T = (Folk*)halloc(sizeof(Folk)); memset((void*)T, 0, sizeof *T); T->L = LEVELS[level]; T->L.stride = d[3]; T->L.dens *= d[4]; const int busy = is & 1, own = is & 2 ? NVIL : NHOT; T->village = is >> 1 & 1; T->base = T->village ? WILD : .03; if (T->village) T->L.furnR *= 1.6; /* (few of them, on open ground) */ T->nHot = own + busy; T->nPed = T->village ? 0 : NPED; T->hot = (Spot*)halloc((T->nHot + NPED) * sizeof(Spot)); T->ped = T->hot + T->nHot;
  if (busy) T->hot[0] = {d[5], d[6], d[7], d[8]}; for (int k = 0; k < own; k++) local(d, T->hot[busy + k], T->village ? VILLAGES[k] : HOT[k]); for (int k = 0; k < NPED; k++) local(d, T->ped[k], PED[k]);
  const double* c = CLOTH; for (int k = 0; k < 4; k++) { T->cloth[k] = (double*)c; T->nCloth[k] = NCLOTH[k]; c += NCLOTH[k]; } T->g.plot = -1; T->dirty = 1; return T;
}
EX(crHot) game::Spot* crHot(game::crowd::Folk* T) { return T->hot; } // (the busiest first)
// the squares that are in looked at again (all: they are all going)
EX(crRoads) void crRoads(game::crowd::Folk* T, int all) { T->look(all != 0); }
// (tests) a vehicle into what is loose; how many things are; all of it back where it stood
EX(crRam) double crRam(game::crowd::Folk* T, double* d, const i32* n, double id) { using namespace game; HITS.folk = T; Vehicle A = vehicleAt(d, n); V3 at; const double b = clutterMeet(A, id, at); FL.O[0] = V(A.h, v).x; FL.O[1] = V(A.h, v).z; return b; } // (O: how fast it goes then, x and z)
EX(crLoose) int crLoose(game::crowd::Folk* T) { return T->nLoose; }
EX(crTidy) void crTidy(game::crowd::Folk* T) { T->tidy(); }
// a frame of it, the camera there, at the World's time t (stepped: under the test stepper, all of a chunk at once)
EX(crStep) void crStep(game::crowd::Folk* T, double x, double y, double z, double t, int stepped) { T->step({x, y, z}, t, stepped); }
// (outside a frame: tests) one more square in reach, for ms: 0: none left; who is drawn chosen again
EX(crMore) int crMore(game::crowd::Folk* T, double x, double y, double z, double ms) { return T->more({x, y, z}, ms); }
EX(crChoose) void crChoose(game::crowd::Folk* T, double x, double y, double z, double t) { T->choose({x, y, z}, t); }
EX(crSaid) game::crowd::Said* crSaid(game::crowd::Folk* T) { return &T->said; }

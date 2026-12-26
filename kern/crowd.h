// The crowd of a place, as a flight has it (people.h works a chunk's people out, finds and draws them; src/crowd.js is the page's side): how many there are at each quality, where a city is busy,
// what they wear, which chunks of the layout and which of the new roads' squares have people, which is worked out next and for how long a frame, and when who is drawn is chosen again.
#pragma once
#include "living.h"
#include "people.h"
#include "fmath.h"
namespace game { namespace crowd {
// by the picture's detail. reach: m people are drawn to; near: m (to a 50 m cell) the detailed figure is; dens: times the people a metre; walk: they walk (it costs nothing more: the pose comes from
// the same texture); cross: some wait at the crossings; sit: some on the benches; furn: 1 hydrants, bins, park benches, 2 and benches on wide pavements; furnR: m it is drawn to; the walk's stride: the file's
static const Looks LEVELS[4] = {
  {120, 32, 0.22, 1, 0, 0, 0, 0, 0}, /* (Low: fewer, closer; owner's call 2026-12-08: Niam plays Low) */ {160, 45, 0.35, 1, 0, 0, 0, 0, 0}, {320, 60, 0.65, 1, 1, 0, 1, 220, 0}, {460, 85, 1, 1, 1, 1, 2, 320, 0}};
static const double GEN_MS = 1.5, MOVED = 8, PAUSE = 0.2; // (ms a frame for an arrived chunk's people; m the camera goes, and s that pass, before who is drawn is chosen again)
// where it is busy: latitude, longitude, radius m, people a metre of pavement in the middle, over 0.03 everywhere; the second list on footways only
static const double HOT[][4] = {
  {40.7580, -73.9855, 320, 0.26}, /* Times Square */ {40.7540, -73.9800, 1300, 0.07}, /* Midtown */ {40.7497, -73.9877, 350, 0.1}, /* Herald Square, 34th St */ {40.7587, -73.9787, 300, 0.08}, /* Rockefeller Center */
  {40.7527, -73.9772, 250, 0.08}, /* Grand Central */ {40.7075, -74.0110, 750, 0.06}, /* the Financial District */ {40.7359, -73.9906, 400, 0.06}, /* Union Square */ {40.7233, -74.0020, 600, 0.045}, /* SoHo */
  {40.7290, -73.9970, 450, 0.04}, /* Greenwich Village, Washington Square */ {40.7150, -73.9970, 400, 0.05}, /* Chinatown */ {40.7800, -73.9760, 1300, 0.02} /* the Upper West Side (Columbus Avenue) */};
static const double PED[][4] = {
  {40.7718, -73.9722, 300, 0.3}, /* the Mall, Central Park */ {40.7740, -73.9708, 150, 0.12}, /* Bethesda Terrace */ {40.7061, -73.9969, 750, 0.14}, /* the Brooklyn Bridge's promenade */
  {40.7308, -73.9973, 160, 0.1}, /* Washington Square Park */ {40.7480, -74.0048, 1400, 0.06} /* the High Line */};
static const int NHOT = sizeof(HOT) / 32, NPED = sizeof(PED) / 32;
// what they wear, 0xRRGGBB: shirts, trousers, skin, hair. No tans or browns: on the plain figures they read as bare skin (people.h dress keeps trousers apart from the shirt)
static const double CLOTH[] = {0x1d2a44, 0x111214, 0xe9e7e2, 0x7d8188, 0xa3262a, 0x2f5c9a, 0x7f9a86, 0x3c5a3a, 0x5a2f4f, 0xd9b23a, 0x3f7f86, 0x9fb4c9, 0x2a2c30, 0xdfe3ea, 0x8a2f52, 0x41657e,
  0x23314d, 0x1a1b1e, 0x3b3e45, 0x6b665a, 0x2e3a5a, 0x3a3f36, 0x5d6268, 0x13151a, 0x3a5070, 0xf1c8a8, 0xe0ac86, 0xc68a62, 0xa36a45, 0x7d4c2e, 0x5a3520, 0x16110e, 0x2c1d14, 0x4a3020, 0x8c6a3e, 0xb89a68, 0x9a9a9a, 0x1b1b1b};
static const i32 NCLOTH[4] = {16, 9, 6, 7};
static const u32 WALKS = 1 << 4 | 1 << 6, FOOTWAYS = WALKS | 1 << 5 | 1 << 7 | 1 << 8 | 1 << 3 | 1 << 2; // (src/layout/format.js KIND: pavement, pavers; then verges, gravel, alleys, kerbs, tarmac)

struct Chunk { i32 ix, iz, plot; };
struct Said { double chunks, people, things, near, far, gathers, genMost, gatherMost, ms; }; // (src/crowd.js stats)
struct Folk : Crowd {
  Row<Chunk> old; Said said; V3 eye; double last; i32 looked, squares, ways; // (old: the layout's chunks that are in; eye, last: where the camera was and when, as who is drawn was chosen; squares: there are new roads; ways: MAP.wayed as last looked at)
  void look(bool all) { roads(all); squares = 1; ways = MAP.wayed; }
  void come(int ix, int iz, double x0, double z0, double size) { for (int k = 0; k < old.n; k++) if (old.p[k].ix == ix && old.p[k].iz == iz) return; old.push({ix, iz, add(x0, z0, size)}); }
  void went(int ix, int iz) { for (int k = 0; k < old.n; k++) if (old.p[k].ix == ix && old.p[k].iz == iz) { drop(old.p[k].plot); old.cut(k); return; } }
  void start(int k) { if (B[k].H) { beginOn(k); return; } for (int q = 0; q < old.n; q++) if (old.p[q].plot == k) { const Chunk c = old.p[q]; m_living(L_STREETS, c.ix, c.iz, k, (u32)(c.ix * 73856093) ^ (u32)(c.iz * 19349663) ^ 0x5eed); return; } }
  // the next chunk in reach begun, if none is being worked out, and gone on with for ms; false: nothing to do
  bool more(V3 c, double ms) {
    const double t0 = p_clock(); if (g.plot < 0) { if (squares && MAP.wayed != ways) look(false); const int k = wanted(c); if (k < 0) return false; start(k); }
    while (g.plot >= 0 && !work()) if (p_clock() - t0 > ms) return true; said.chunks++; return true;
  }
  void choose(V3 c, double t) { const double t0 = p_clock(); gather(c); eye = c; last = t; looked = 1; said.gathers++; said.near = near; said.far = far; said.people = people; said.things = things; said.gatherMost = hi(said.gatherMost, p_clock() - t0); }
  void step(V3 c, double t, bool stepped) {
    const double t0 = p_clock(); if (more(c, stepped ? INF : GEN_MS)) said.genMost = hi(said.genMost, p_clock() - t0);
    if (dirty || ((!looked || len(c - eye) > MOVED) && (stepped || t - last > PAUSE))) choose(c, t); said.ms = p_clock() - t0;
  }
};
// (src/realworld.js toLocal)
static void local(const double* d, Spot& s, const double* at) { const double D = 3.141592653589793 / 180, R = 6371008.8, th = d[0] * D, e = (at[1] - d[2]) * D * R * fcos(d[1] * D), n = (at[0] - d[1]) * D * R; s = {e * fcos(th) - n * fsin(th), -(e * fsin(th) + n * fcos(th)), at[2], at[3]}; }
} }
// d: the place's turn, latitude, longitude; the walk's stride; how many people to one there would be (1); a busy spot more, the first (x, z, radius, people a metre: the tests'), if busy
EX(crNew) game::crowd::Folk* crNew(const double* d, int level, int busy) {
  using namespace game; using namespace game::crowd; Folk* T = (Folk*)halloc(sizeof(Folk)); memset((void*)T, 0, sizeof *T); T->L = LEVELS[level]; T->L.stride = d[3]; T->L.dens *= d[4]; T->nHot = NHOT + busy; T->nPed = NPED; T->hot = (Spot*)halloc((T->nHot + NPED) * sizeof(Spot)); T->ped = T->hot + T->nHot;
  if (busy) T->hot[0] = {d[5], d[6], d[7], d[8]}; for (int k = 0; k < NHOT; k++) local(d, T->hot[busy + k], HOT[k]); for (int k = 0; k < NPED; k++) local(d, T->ped[k], PED[k]);
  const double* c = CLOTH; for (int k = 0; k < 4; k++) { T->cloth[k] = (double*)c; T->nCloth[k] = NCLOTH[k]; c += NCLOTH[k]; } T->walkable = WALKS; T->footway = FOOTWAYS; T->g.plot = -1; T->dirty = 1; return T;
}
EX(crHot) game::Spot* crHot(game::crowd::Folk* T) { return T->hot; } // (the busiest first)
// a chunk of the layout in, or gone; the new roads' squares that are in looked at again (all: they are all going)
EX(crCome) void crCome(game::crowd::Folk* T, int ix, int iz, double x0, double z0, double size) { T->come(ix, iz, x0, z0, size); }
EX(crWent) void crWent(game::crowd::Folk* T, int ix, int iz) { T->went(ix, iz); }
EX(crRoads) void crRoads(game::crowd::Folk* T, int all) { T->look(all != 0); }
// a chunk's streets to work its people out from: in d (its own block, freed when done), n[0] runs of 5 (half width, pavement, R_* bits, first point, points), n[1] points x, z, their heights,
// n[2] junctions x, z, r, n[3] plazas' n[4] points x, z, and where each starts (n[3] + 1)
EX(crFeed) void crFeed(game::crowd::Folk* C, int plot, u32 seed, double* d, const i32* n) {
  auto& g = C->g; g.mem = d; g.nRun = n[0]; g.nJ = n[2]; g.nA = n[3]; g.run = (game::Run*)d; for (int k = 0; k < n[0]; k++) { double v[5]; memcpy(v, d + k * 5, 40); g.run[k] = {v[0], v[1], (i32)v[2], (i32)v[3], (i32)v[4]}; } g.pt = d + n[0] * 5; g.h = g.pt + n[1] * 2; g.J = g.h + n[1]; g.ring = g.J + n[2] * 3;
  double* at = g.ring + n[4] * 2; g.ringAt = (i32*)at; for (int k = 0; k <= n[3]; k++) { const i32 v = (i32)at[k]; g.ringAt[k] = v; } C->begin(plot, seed);
}
// a frame of it, the camera there, at the World's time t (stepped: under the test stepper, all of a chunk at once)
EX(crStep) void crStep(game::crowd::Folk* T, double x, double y, double z, double t, int stepped) { T->step({x, y, z}, t, stepped); }
// (outside a frame: tests) one more chunk in reach, for ms: 0: none left; who is drawn chosen again; a chunk worked out, all of it
EX(crMore) int crMore(game::crowd::Folk* T, double x, double y, double z, double ms) { return T->more({x, y, z}, ms); }
EX(crChoose) void crChoose(game::crowd::Folk* T, double x, double y, double z, double t) { T->choose({x, y, z}, t); }
EX(crMake) void crMake(game::crowd::Folk* T, int ix, int iz) { for (int k = 0; k < T->old.n; k++) if (T->old.p[k].ix == ix && T->old.p[k].iz == iz) { T->start(T->old.p[k].plot); while (T->g.plot >= 0 && !T->work()) {} return; } }
EX(crSaid) game::crowd::Said* crSaid(game::crowd::Folk* T) { return &T->said; }

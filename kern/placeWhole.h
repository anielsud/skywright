// A whole World by the C++ alone, of a place's data and nothing else: for who has no page to take its part in the steps (place.h TABLE), the app; the page may call it too (tools/test/standk.js).
//   wmNew    a World's own place (here.h) and its making begun. P: the place's data, all of its files in (placeFiles.h); tier: 0 .. 3; seed: this World's own chance; d: the hour, the moon's age (days), the
//            kind of weather (looks.h WEATHERS), where the flight starts, about: x, z; what: AT_START (it starts somewhere: what is near is made first), BY_HELI; lay: its baked layout's streaming, 0: none.
//            WITH_ALL: what is about the camera is brought in too (its streets' squares), with nobody else to do it: wmNear, a frame
//            Its runways' and stunt sites' ground is levelled here (plOpen): nobody has to see to it first. 0: there are too many places
//   wmMore   some of it made, for ms (one step at least; 0: all of it): MORE; READY; WAITS: a file of its own is on its way (nature::fileAsk; call again); FAILED: wmWhy says what is wrong, and wmEnd is still to come
//   wmNear   a frame's streaming: what the workers have done is taken in, what is wanted round the camera asked for (cam: x, y, z, and where it looks: x, z). READY is said only once what is round the start is in
//   wmAgain  as it was made, for another flight: what was knocked down stands again, new weather by the seed
//   wmEnd    gone, whatever it had come to: its place, its roads', what it had in the session's memory
// Once READY it can be flown in (after worldIn): the ground, the water, the roads, the trees, the houses and what knocks them down are all where a flight reads them (ground.h, world.h, hits.h); numbers: plSay
// The models of what stands there (placeModels.h) are to be in before, as the place's files are: the loader sees to it
// Not made here: a city's buildings, whose jobs go to the page's workers (cityStream.h PAGE_ASK), and so its
// signs; the people, without a layout to walk on. An irregular house is solid as its own box: the finer ones are the page's (setback.js)
#pragma once
#include "placeRest.h"
namespace game { namespace whole {
enum { MORE = 1, READY = 0, WAITS = -1, FAILED = -2, AT_START = 1, BY_HELI = 2, WITH_ALL = 4 };
typedef crew::There Here;
// the plants' file, which is the session's: asked for by the first World that wants it. How it stands
static bool asked;
static int plantsIn() { auto& F = plants::file(); if (F.on) { asked = false; return READY; } if (!asked) { asked = true; F.failed = false; lateAsk(LATE_PLANTS, "assets/models/plants.bin.gz"); } if (F.on) return READY; if (F.failed) { asked = false; return FAILED; } return WAITS; }
// what stands about, told to what runs into it (the page: src/hitsK.js look)
static void solid(Making& M) { HITS.alone = 1; hiGive(M.grown ? M.grown->G : 0, M.sky_ ? M.sky_->so : M.towns ? &M.towns->S : 0, M.towns && !M.sky_ ? &M.towns->V : 0, M.wreck); hiTubes(M.walls.p, M.walls.n / 8); }
// the place's own start for a kind of vehicle, instead of the runway: a helicopter's pad on a roof (y: its deck, which it stands on), a boat's at the marina's channel mouth, facing open water (y: the water). false: it has none
struct Site { double x, z, y, heading; bool afloat; };
static bool siteOf(const Making& M, bool heli, bool boat, Site& s) {
  const Built* B = M.built; if (!B) return false; if (heli) for (int k = 0; k < B->decks.n; k++) if (const sites::Deck& q = B->decks.d[k]; q.start) { s = {q.x, q.z, q.y, q.heading, false}; return true; }
  if (boat && B->quay.n > 8) { const double* q = B->quay.p; s = {q[6], q[7], q[2], q[8], true}; return true; } return false;
}
// its streets' squares, and what of the World they are told to: what grows is planted again on them
static void planted(void* self, int a, int c, int far, bool first) { Making& M = *(Making*)self; if (!M.grown || !M.grown->F) return; const double S = squares::SIDE_M, x = a * S, z = c * S; if (far == 3) M.grown->F->plant(x, z, x + S, z + S); else if (far < 2 && (first || !far)) gnRedo(M.grown->F, x, z, x + S, z + S); }
static void near(Making& M, const double* cam) { crew::takeIn(); if (M.streets_) { Here h(&NOWHERE); sqRun(M.streets_, cam[0], cam[1], cam[2], 0, 0); } }
static int more(double ms) {
  Making& M = theMaking(); const double t = p_clock(); if (M.why[0]) return FAILED; if (const int s = plantsIn()) { if (s == FAILED) M.stop(plants::file().why, ""); return s; }
  const i32 how = TOWN_HOW; TOWN_HOW = SKY_BARE; int k; do k = M.next(); while (k > 0 && (ms <= 0 || p_clock() - t < ms)); TOWN_HOW = how; if (M.streets_) { const double cam[5] = {M.startX, M.data->spot.rwyH + 20, M.startZ, 0, 0}; near(M, cam); if (const char* no = sqBroken(M.streets_); *no) { M.stop(no, ""); return FAILED; } } if (k > 0) return MORE; if (k < 0) { if (!M.why[0]) M.stop("a file of the place is not in", ""); return FAILED; } if (M.streets_) { Here h(&NOWHERE); if (!sqReady(M.streets_)) return WAITS; } solid(M); return READY;
}
} }
#define WM game::whole
EX(wmNew) OnePlace* wmNew(nature::PlaceData* P, int tier, u32 seed, const double* d, int what, game::Laying* lay) {
  OnePlace* W = worldNew(); if (!W) return 0; squares::Going* sq = 0; if (what & WM::WITH_ALL) { WM::Here h(&NOWHERE); sq = sqPlace(P, tier, 0, game::crew::theirs()); } WM::Here h(W); const double o[6] = {d[0], d[1], d[2], (double)seed, d[3], d[4]}; plOpen(P, lay, o, tier, Making::OF_STORED | (what & WM::AT_START ? Making::OF_START : 0) | (what & WM::BY_HELI ? Making::OF_HELI : 0), sq != 0); game::Making& M = game::theMaking(); M.streets_ = sq; if (sq) { AtHome s; sq->ears.push({&M, WM::planted, 0}); } plHas(Making::FILES); return W;
}
EX(wmMore) int wmMore(OnePlace* W, double ms) { WM::Here h(W); return WM::more(ms); }
EX(wmNear) void wmNear(OnePlace* W, const double* cam) { WM::Here h(W); WM::near(game::theMaking(), cam); }
EX(wmWhy) const char* wmWhy(OnePlace* W) { WM::Here h(W); return plWhy(); }
EX(wmAgain) void wmAgain(OnePlace* W, u32 seed) { WM::Here h(W); if (game::Wreck* K = game::theMaking().wreck) { K->fx = 0; K->clear(); } plAgain(seed); }
EX(wmEnd) void wmEnd(OnePlace* W) { { WM::Here h(W); game::makingEnd(game::theMaking()); } worldEnd(W); }
#undef WM

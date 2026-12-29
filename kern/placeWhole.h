// A whole World by the C++ alone, of a place's data and nothing else: for who has no page to take its part in the steps (place.h TABLE), the app; the page may call it too (tools/test/standk.js).
//   wmNew    a World's own place (here.h) and its making begun. P: the place's data, all of its files in (placeFiles.h); tier: 0 .. 3; seed: this World's own chance; d: the hour, the moon's age (days), the
//            kind of weather (looks.h WEATHERS), where the flight starts, about: x, z; what: AT_START (it starts somewhere: what is near is made first), BY_HELI.
//            WITH_ALL: what is about the camera is brought in too (its streets' squares, a city's buildings, by the workers), with nobody else to do it: wmNear, a frame. Without it a city has none
//            Its runways' and stunt sites' ground is levelled here (plOpen): nobody has to see to it first. 0: there are too many places
//   wmMore   some of it made, for ms (one step at least; 0: all of it): MORE; READY; WAITS: a file of its own is on its way (nature::fileAsk; call again); FAILED: wmWhy says what is wrong, and wmEnd is still to come
//   wmNear   a frame's streaming: what the workers have done is taken in, what is wanted round the camera asked for (cam: x, y, z, and where it looks: x, z), the towns within reach built a little further. READY is said only once what is round the start is in
//   wmAgain  as it was made, for another flight: what was knocked down stands again, new weather by the seed
//   wmEnd    gone, whatever it had come to: its place, its roads', what it had in the session's memory
// Once READY it can be flown in (after worldIn): the ground, the water, the roads, the trees, the houses and what knocks them down are all where a flight reads them (ground.h, world.h, hits.h); numbers: plSay
// The models of what stands there (placeModels.h) are to be in before, as the place's files are: the loader sees to it
//            WITH_FOLK: the files of what goes about there (abroad.h) are waited for too, and a city has its people
// Not made here: what goes about, which is a flight's (abroad.h Abroad)
#pragma once
#include "placeRest.h"
#include "abroad.h"
namespace game { namespace whole {
enum { MORE = 1, READY = 0, WAITS = -1, FAILED = -2, AT_START = 1, BY_HELI = 2, WITH_ALL = 4, WITH_FOLK = 8, CLIFFS_FULL = 16 };
typedef crew::There Here;
// the plants' file, which is the session's: asked for by the first World that wants it. How it stands
static bool asked;
static int plantsIn() { auto& F = plants::file(); if (F.on) { asked = false; return READY; } if (!asked) { asked = true; F.failed = false; lateAsk(LATE_PLANTS, "assets/models/plants.bin.gz"); } if (F.on) return READY; if (F.failed) { asked = false; return FAILED; } return WAITS; }
// what stands about, told to what runs into it (the page: src/hitsK.js look)
static void solid(Making& M) { hiGive(M.grown ? M.grown->G : 0, M.sky_ ? M.sky_->so : M.towns ? &M.towns->S : 0, M.towns && !M.sky_ ? &M.towns->V : 0, M.wreck); }
// the place's own start for a kind of vehicle, instead of the runway: a helicopter's pad on a roof (y: its deck, which it stands on), a boat's at the marina's channel mouth, facing open water (y: the water). false: it has none
struct Site { double x, z, y, heading; bool afloat; const char* name; double r; /* (those who start together lie side by side: src/world.js) */ V3 beside(int slot) const { const double d = slot ? (slot % 2 ? -14. : 14.) * ((slot + 1) / 2) : 0; return {x + fcos(heading) * d, y, z - fsin(heading) * d}; } };
static bool siteOf(const Making& M, bool heli, bool boat, Site& s) {
  const Built* B = M.built; if (!B) return false; if (heli) for (int k = 0; k < B->decks.n; k++) if (const sites::Deck& q = B->decks.d[k]; q.start) { s = {q.x, q.z, q.y, q.heading, false, q.name}; s.r = q.D; return true; }
  if (boat && B->quay.n > 8) { const double* q = B->quay.p; s = {q[6], q[7], q[2], q[8], true, M.data->spot.river ? "the river landing" : "the marina"}; return true; } return false;
}
// its streets' squares, and what of the World they are told to: what grows is planted again on them
static void planted(void* self, int a, int c, int far, bool first) { Making& M = *(Making*)self; if (!M.grown || !M.grown->F) return; Here h(M.streets_->home); /* (the squares are the session's: into the World's own place) */ const double S = squares::SIDE_M, x = a * S, z = c * S; if (far == 3) M.grown->F->plant(x, z, x + S, z + S); else if (far < 2 && (first || !far)) gnRedo(M.grown->F, x, z, x + S, z + S); if (M.towns && far < 2) if (const int n = vlRelay(M.towns, x, z, x + S, z + S); n && M.wreck) wrShift(M.wreck, M.towns->V.out.p, M.towns->V.dy.p, n); }
// (ms: how long the buildings may take of it, 0: as a frame has it, src/realCity.js update)
static void near(Making& M, const double* cam, double ms = 0) {
  crew::takeIn(); if (M.streets_) { M.windowed(); if (M.window) M.window->look(cam[0], cam[2]); OnePlace* const W = placeNow(); Here h(&NOWHERE); sqHome(M.streets_, W); sqRun(M.streets_, cam[0], cam[1], cam[2], 0, 0); }
  if (M.sky_) { citystream::Stream* S = M.sky_->S; const double fixed = M.tier < 2 ? 3 : 5, a[9] = {cam[0], cam[1], cam[2], cam[3], cam[4], p_clock(), ms > 0 ? ms : csBusy(S) ? fixed + 4 : fixed, 0, 1}; csFrame(S, a); }
  else if (M.towns) { Towns& T = *M.towns; if (T.going || T.near(cam[0], cam[2])) T.more(ms > 0 ? ms : 3); finerStep(1, 0x7fffffff); }
}
static int more(double ms) {
  Making& M = theMaking(); const double t = p_clock(); if (M.why[0]) return FAILED; if (const int s = plantsIn()) { if (s == FAILED) M.stop(plants::file().why, ""); return s; } if (M.of & Making::OF_FOLK) if (const int s = abroad::ready()) { if (s > 0) return WAITS; M.stop(abroad::F_.why, ""); return FAILED; }
  const i32 how = TOWN_HOW; if (!M.streets_) TOWN_HOW = SKY_BARE; int k; do k = M.next(); while (k > 0 && (ms <= 0 || p_clock() - t < ms)); TOWN_HOW = how; if (M.streets_) { const double cam[5] = {M.startX, M.data->spot.rwyH + 20, M.startZ, 0, 0}; near(M, cam, ms > 0 ? ms : 100); if (const char* no = sqBroken(M.streets_); *no) { M.stop(no, ""); return FAILED; } } if (k > 0) return MORE; if (k < 0) { if (!M.why[0]) M.stop("a file of the place is not in", ""); return FAILED; } if (M.streets_) { Here h(&NOWHERE); if (!sqReady(M.streets_)) return WAITS; } if (M.sky_ && M.streets_) { citystream::Stream* S = M.sky_->S; if (S->why[0] || S->broken) { M.stop(S->why[0] ? S->why : M.data->more->why, ""); return FAILED; } if (!csReady(S)) return WAITS; if (M.sky_->waits) { M.sky_->waits = 0; csLater(S); } } solid(M); return READY;
}
} }
#define WM game::whole
EX(wmNew) OnePlace* wmNew(nature::PlaceData* P, int tier, u32 seed, const double* d, int what) {
  OnePlace* W = worldNew(); if (!W) return 0; squares::Going* sq = 0; if (what & WM::WITH_ALL) { WM::Here h(&NOWHERE); sq = sqPlace(P, tier, 0, game::crew::theirs()); if (sq) sqFine(sq, !(what & WM::CLIFFS_FULL) ? 0 : tier > 1 ? 2 : 1); } WM::Here h(W); const double o[6] = {d[0], d[1], d[2], (double)seed, d[3], d[4]}; plOpen(P, o, tier, (what & WM::AT_START ? Making::OF_START : 0) | (what & WM::BY_HELI ? Making::OF_HELI : 0) | (what & WM::WITH_FOLK ? Making::OF_FOLK : 0), sq != 0); game::Making& M = game::theMaking(); M.streets_ = sq; if (sq) { AtHome s; sq->ears.push({&M, WM::planted, 0}); } plHas(Making::FILES); return W;
}
// how far it is made, 0 to 1: its steps, its streets' squares, its buildings
EX(wmFar) double wmFar(OnePlace* W) { WM::Here h(W); const game::Making& M = game::theMaking(); const double a = (double)M.at / game::Making::STEPS; if (!M.streets_) return a; double b; { WM::Here n(&NOWHERE); b = sqProgress(M.streets_); } if (!M.sky_) return .5 * a + .5 * b; return .45 * a + .45 * b + (a >= 1 && csReady(M.sky_->S) ? .1 : 0); }
EX(wmMore) int wmMore(OnePlace* W, double ms) { WM::Here h(W); return WM::more(ms); }
EX(wmNear) void wmNear(OnePlace* W, const double* cam) { WM::Here h(W); WM::near(game::theMaking(), cam); }
EX(wmWhy) const char* wmWhy(OnePlace* W) { WM::Here h(W); return plWhy(); }
EX(wmAgain) void wmAgain(OnePlace* W, u32 seed) { WM::Here h(W); if (game::Wreck* K = game::theMaking().wreck) { K->fx = 0; K->clear(); } if (const game::Built* b = game::theMaking().built) { if (b->stunts) pkReset(b->stunts); if (b->water) pkReset(b->water); } plAgain(seed); }
EX(wmEnd) void wmEnd(OnePlace* W) { { WM::Here h(W); game::makingEnd(game::theMaking()); } worldEnd(W); }
#undef WM

// Every call out of the game's C++ (IMPORT in kern/*.h) as the app answers it. On the website these are JavaScript functions (src/kernMod.js, src/worldK.js ASK). Four kinds:
//   1. another C++ module's: called straight
//   2. the app's own: elsewhere, listed here so that the list is whole
//        p_clock, p_ids     kern/native/host.cpp          p_less   kern/mem.h (nothing to tell: one memory)        p_now   kern/scene.h (nothing: nobody keeps a place of its own)
//        fileAsk            store_app.cpp                 p_place  placeHost.cpp        p_piece (job modules)   kern/jobGround.h        p_yard   yardHost.cpp
//        lateAsk            kern/placeTrees.h (by fileAsk)
//   3. the page's: none. What the page plays and shows goes over the border as messages (kern/border.h: Sound, Readouts, Run)
//   4. NOT PORTED YET: still JavaScript on the website. Each stops the app with its name, for a made-up answer (a flat ground, a wall that isn't there) would only be found much later
// (build.sh compares this file with kern/'s list: one that is missing here would quietly get its weak answer, a nought)
#include "hooks.h"
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#ifdef __ANDROID__
#include <android/log.h>
#endif
typedef uint32_t u32; typedef int32_t i32; typedef uint8_t u8; typedef uint16_t u16; typedef uintptr_t uptr;
struct Folk;
namespace game { struct Sitter; }
void (*hookStops)(const char*) = nullptr;
[[noreturn]] static void stop(const char* why) {
#ifdef __ANDROID__
    __android_log_print(ANDROID_LOG_FATAL, "sky", "%s", why);
#else
    fprintf(stderr, "%s\n", why);
#endif
    if (hookStops) hookStops(why); abort();
}

// ---- 1. another module's (the website: src/aboard.js, walker.js, worksK.js doIn, displays.js)
extern "C" {
void folk_fkSit(game::Sitter* s, int n); double folk_fkFigure(int what, Folk* f, const double* d);
void works_xareset(); int works_vesselDo(build::Vehicle* V, int what, int part, const double* w, double amount, u32 seed); void works_liveStep(build::Vehicle* V, const double* dials, double dt);
}
static build::Vehicle* gFlown = nullptr; static void (*gStep)(int) = nullptr;
void hookFlown(build::Vehicle* V) { gFlown = V; }
void hookStep(void (*does)(int)) { gStep = does; }
extern "C" {
void m_folk(game::Sitter* s, int n) { folk_fkSit(s, n); }
double m_figure(int what, double folk, const double* d) { return folk_fkFigure(what, (Folk*)(uptr)folk, d); }
int p_works(int, void* V, int what, int part, const double* w, double amount, u32 seed) { works_xareset(); return works_vesselDo((build::Vehicle*)V, what, part, w, amount, seed); } // (which: on the website there can be several works, here one)
void m_live(const double* dials, double dt) { if (gFlown) { works_xareset(); works_liveStep(gFlown, dials, dt); } }
void p_step(int what) { if (!gStep) stop("p_step: a flight is stepped with no game (game.cpp)"); gStep(what); }

// ---- 2. the clock of the modules that measure their own work (geo.h); what only the bakes of the roads ask, never a phone (roadTiles.h, net.h)
double pageClock() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return double(t.tv_sec) * 1e3 + double(t.tv_nsec) * 1e-6; }
int m_edge(double, double, double) { stop("m_edge: the roads' tiles are baked, never in the app"); }
}
int m_near(double, double) { stop("m_near: the roads are baked, never in the app"); }

// ---- 4. not ported yet. what: the number it was asked with, which its list in kern/ names
#define NOT_YET(T, name, args, who) extern "C" T name args { char b[200]; snprintf(b, sizeof b, "not in the app yet: " #name "(%d), on the website %s", (int)what, who); stop(b); }
NOT_YET(double, p_door, (int asks, int what, double, double, double, double), "src/squares.js, layout/runtime.js, roadsK.js (kern/door.h: the ground's and the roads' files and jobs)")
NOT_YET(double, p_hits, (int what, double, double, double, double, double*), "src/hitsK.js (kern/hits.h: a village's chunk nobody has come near, an irregular building's walls)")
extern "C" void game_arColours(double* q, int n);
extern "C" double p_living(int what, double a, double b, double, double) { if (what == 1) game_arColours((double*)(uptr)a, (int)b); else if (what == 0) stop("not in the app yet: p_living(0), on the website src/peopleK.js (the crowd's old streets)"); return 0; } // (kern/living.h: the grass's colours, straight; its lanes aren't used: no job is ever sent)
NOT_YET(double, p_street, (int what, double, double, double, double), "src/trafficK.js (kern/traffic.h: the old roads' points and surface, the walker knocked)")
NOT_YET(int, p_within, (int what, double, double), "src/towns.js (kern/signs.h: is it in a building's own boxes)")
NOT_YET(void, p_ask, (int what, double, double, double), "src/flightK.js (kern/flight.h: a world that is not a World's, tests alone)")
NOT_YET(int, p_chunk, (int what, int), "src/layout/runtime.js (kern/world.h: a layout's chunk stood on)")
NOT_YET(double, p_outside, (uptr, double what, double), "src/worldK.js (kern/world.h: the ground past the grids of a place not made here)")
NOT_YET(double, p_raw, (uptr, double what, double), "src/worldK.js (kern/world.h: the natural ground of a place not made here)")
NOT_YET(double, p_land, (uptr, double what, double), "src/worldK.js (kern/world.h: the survey's height of a place not made here)")
// a real city's streaming (kern/cityStream.h, on the website src/realCity.js); what: the city's number
struct Ext;
#define CITY(T, name, args) NOT_YET(T, name, args, "src/realCity.js (kern/cityStream.h)")
CITY(int, p_cityWords, (int what, int, int, u16*))
CITY(int, p_cityJob, (int what, int, int, int, const u8*, u32, const void*, int))
CITY(int, p_cityBuf, (int what, int, int, u32, u32, void*))
CITY(void, p_cityDrop, (int what, int))
CITY(int, p_cityFacades, (int what, int, double*))
CITY(void, p_cityFacadesIn, (int what, const double*, int, i32*))
CITY(int, p_citySite, (int what, double*))
CITY(void, p_cityGround, (int what, const double*, int, int, u8*))
CITY(void, p_cityChunk, (int what, int))
CITY(double, p_cityRaw, (int what, double, double))
CITY(void, p_citySolids, (int what, int, int, int, const i32*, const i32*, const i32*, i32*))
CITY(void, p_cityUnbox, (int what, int))
CITY(void, p_cityIdle, (int what))

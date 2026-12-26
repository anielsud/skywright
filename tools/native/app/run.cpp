#include "run.h"
#include "hooks.h"
#include "placeHost.h"
#include <map>
#include <math.h>
#include <memory>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <time.h>
#include <vector>
struct Sortie; struct Mixer; struct Pace; struct RoState;
extern "C" {
Sortie* game_rnNew(void* B, Mixer*, Pace*); const char* game_rnNames(); char* game_rnText(Sortie*, int which); int game_rnDo(Sortie*); int game_rnTick(Sortie*, double now, double t); int game_rnStep(Sortie*, double dt); int game_rnSettle(Sortie*, double now, int what, double first, int under, int early, int paint);
double game_rnShare(const Sortie*); void game_rnFailed(Sortie*, const char* why); void game_rnBetter(Sortie*); void game_rnTell(Sortie*, int what, double a, double b, double c, const char* text); void game_rnPaint(Sortie*, double load, double left, double all); int game_rnFlight(Sortie*); int game_rnHangar(Sortie*, int want, int other);
Mixer* game_sndNew(void* B, uint32_t seed); void game_sndBegin(Mixer*, double flight, int running); void game_sndNow(Mixer*, double now); Pace* game_pzNew(); RoState* game_roNew(void* B); double p_clock();
OnePlace* game_worldNew(); void game_worldIn(OnePlace*); void game_worldEnd(OnePlace*);
void game_plOpen(PlaceData*, void* lay, const double* d, int tier, int flags, int squared); void game_plHas(uint32_t files); const void* game_pdSites(PlaceData*); int game_plStep(); const char* game_plWhy(); const char* game_plName(int k); const double* game_plSay(); void game_plAgain(uint32_t dice);
const char* game_ogParts(const uint8_t* b, uint32_t n); const char* game_ogWhy(); int game_ogStock(const double* all, int k); const char* game_ogWords(Sortie*, double* o); double game_moonAge(double ms); const char* game_rcBegan(Flying*, int kept); int game_rcBench(); int game_rcParts(Flying*); void game_rcReady(Flying*, const double* ms, double hidden, int all); void game_rcOver(Flying*, int again); void game_ogOpened(); void game_ogStand(); Flying* game_ogNew(Sortie*, RoState*); int game_ogStep(Flying*, double dt, double aspect);
const double* game_ogEye(Flying*); const double* game_ogPicture(Flying*, const double* P, double dt, int full, double reach); const double* game_ogHead(Flying*); void game_ogEnd(Flying*); Fx* game_ogFx(Flying*); double* designs_stockAll();
struct Yard; Yard* game_hgOf(void* B); void game_hgOpen(Yard*, int on); void game_hgAspect(Yard*, double a); int game_hgStep(void* B, double dt);
}
void (*runDraws)(const Ran&, bool) = nullptr;
namespace {
enum { MAKE = 1, UNMAKE = 2, QUALITY = 8, SIZE = 9, RATIO = 10, PAINTED = 11, TUNNEL_ON = 12, TUNNEL_OFF = 13 }; enum { SKIP = 2, FLIES = 16 }; // (kern/run.h Job, tick)
enum { T_LOADING = 1, T_PHASE, T_BEGAN = 5, T_SAY = 11 }; enum { P_LOAD, P_WORLD, P_SETUP, P_COMPILE, P_FRAME, P_EFFECTS, P_SETTLE }; // (border/run.h RUN_TELLS; the page's PHASES)
enum { START = 8, STORED = 128, FILES = 15, WAITS = -1, FAILED = -2, NET = 47, WX = 49 }; const double SLICE = 12; // (place.h; NET, WX: plSay's: the place its roads lie in, its weather; SLICE: ms of a World's making a frame, one step at least)
struct World { std::unique_ptr<Place> files; OnePlace* home = nullptr; std::string key; double t0 = 0; };
struct Run {
    void* B = nullptr; Sortie* S = nullptr; Mixer* M = nullptr; RoState* read = nullptr; std::map<std::string, int> at; Ran out; Flying* F = nullptr; std::unique_ptr<World> W; bool building = false, stood = false, open = false, kept = false; double share = 0, words[4] = {}; std::string place, key, wanted; uint32_t load = 0, frames = 0, steps = 0, flights = 0; double ms = 0, asked = 0, mark[5] = {}; /* (asked: when the place was; mark: ms from then, records.h ready) */ std::string why, last;
    double& n(const char* k) { return ((double*)S)[at.at(k)]; }
    void tell(int what, double a = 0, double b = 0, double c = 0, const char* s = nullptr) { game_rnTell(S, what, a, b, c, s); }
    uint32_t gDice = 0;
    uint32_t dice() { uint32_t& s = gDice; if (!s) s = uint32_t(time(nullptr)) | 1; s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; }
    void fail(const std::string& s) { why = s; building = false; game_worldIn(nullptr); drop(); game_rnFailed(S, s.c_str()); }
    void drop() { if (!W) return; if (W->home) { if (stood && runDraws) { out.home = W->home; runDraws(out, false); } game_worldIn(W->home); OnePlace* roads = (OnePlace*)uintptr_t(game_plSay()[NET]); game_worldIn(nullptr); game_worldEnd(W->home); if (roads) game_worldEnd(roads); } stood = false; W.reset(); out.home = nullptr; out.place = nullptr; out.weather = nullptr; }

    // the place asked for: its files, unless it is here already
    void mark_(int k) { for (; k < 5; k++) mark[k] = p_clock() - asked; }
    void make() {
        asked = p_clock(); mark_(0);
        double o[4]; const char* p = game_ogWords(S, o); if (!p) { fail("the flight's words are not right"); return; } memcpy(words, o, sizeof words); if (words[2] != words[2]) words[2] = game_moonAge(double(time(nullptr)) * 1e3);
        char b[120]; snprintf(b, sizeof b, "%s %g %g %.1f %d", p, words[0], words[1], words[2], int(n("tier"))); place = p; kept = W && W->home && stood && W->key == b; key = b; share = 0; tell(T_LOADING, kept, 0, 0, p); if (kept) { game_worldIn(W->home); game_plAgain(dice()); game_worldIn(nullptr); begin(); return; }
        drop(); const uint32_t mine = ++load; placeLoad(place, int(n("tier")), [=, this](double x) { if (mine == load) share = x; }, [=, this](std::unique_ptr<Place> P) { if (mine != load) return; if (!P->why.empty()) { fail("couldn’t load " + place + ": " + P->why); return; } mark_(0); raise(std::move(P)); });
    }
    void raise(std::unique_ptr<Place> P) {
        tell(P_LOAD == 0 ? T_PHASE : 0, P_WORLD, P_SETUP); W = std::make_unique<World>(); W->files = std::move(P); W->key = key; W->t0 = p_clock(); W->home = game_worldNew(); game_worldIn(W->home);
        const double d[4] = {words[0], words[2], words[1], double(dice())}; game_pdSites(W->files->data); /* (what of its ground is levelled: the airport, the stunt pads. Before its grids) */ game_plOpen(W->files->data, nullptr, d, int(n("tier")), START | STORED, 0); game_ogOpened(); game_plHas(FILES); building = true; game_worldIn(nullptr);
    }
    // more of the World made. The steps whose other half is still the page's (place.h TABLE's names) are gone past: what they would stand there is missing
    void more() {
        game_worldIn(W->home); const double t = p_clock(); for (int k; building;) { k = game_plStep(); if (k == WAITS) { fail("the World asked for a file that is not in"); return; } if (k == FAILED) { fail(game_plWhy()); return; } if (!k) break; if (p_clock() - t > SLICE) { game_worldIn(nullptr); return; } }
        game_ogStand(); building = false; stood = true; ms = p_clock() - W->t0; const double* s = game_plSay(); out.home = W->home; out.place = W->files.get(); out.made_ = s; out.weather = (Weather*)uintptr_t(s[WX]); if (runDraws) runDraws(out, true); game_worldIn(nullptr); begin();
    }
    /* what flies: the design on the hangar's bench, or a stock one by number, where the flight's words say so (the tests) */
    void begin() {
        mark_(1); if (words[3] == words[3] ? !game_ogStock(designs_stockAll(), int(words[3])) : !game_rcBench()) { fail("no such design to fly"); return; } game_worldIn(W->home); F = game_ogNew(S, read); if (!F) { const std::string s = game_ogWhy(); fail(s); return; }
        mark_(2); const char* b = game_rcBegan(F, kept); game_sndBegin(M, game_rnFlight(S), strstr(b, "\"running\":true") != nullptr); tell(T_BEGAN, 0, 0, 0, b); if (game_ogHead(F)[at_("hasEngine")] == 0) tell(T_SAY, 0, 0, 0, "glider"); n("pending") = 0; n("warmT") = p_clock(); out.flight = ++flights; out.eye = game_ogEye(F); out.head = game_ogHead(F); game_worldIn(nullptr);
    }
    static int at_(const char* k); // (a number of the vehicle's head)
    void unmake(bool again) { ++load; if (F) { game_worldIn(W->home); game_rcOver(F, again); game_ogEnd(F); F = nullptr; game_worldIn(nullptr); } out.eye = out.head = nullptr; out.flying = false; game_sndBegin(M, -1, 1); if (!again) { game_rnBetter(S); drop(); } }
    void drain() {
        for (;;) {
            if (W) game_worldIn(W->home); const int d = game_rnDo(S); game_worldIn(nullptr); if (!d) return;
            switch (d >> 8) { case MAKE: make(); break; case UNMAKE: unmake(d & 255); break; case QUALITY: case SIZE: case RATIO: break; /* (looked at each frame) */ case PAINTED: break; case TUNNEL_ON: case TUNNEL_OFF: break; }
        }
    }
    void frame(double now, double aspect, int busy) {
        frames++; drain(); const int o = game_rnTick(S, now, p_clock()); if (o & SKIP) return; drain(); if (building) more(); drain(); const double dt = n("dt"); bool heard = false;
        if (F) {
            game_worldIn(W->home); if (o & FLIES) { heard = game_ogStep(F, dt, aspect) != 0; steps += heard; } out.flying = true; out.t += heard ? dt : 0;
            if (F && n("warm") != 0) { n("warmN")++; if (n("warmN") == 1) { n("warmT") = p_clock(); mark_(3); } else { if (n("settling") == 0) { n("settling") = 1; tell(T_PHASE, P_SETTLE, P_SETTLE); } if (const int how = game_rnSettle(S, p_clock(), busy ? 9 : 0, 1, 1, 0, busy != 0)) { mark_(4); game_rcReady(F, mark, n("warmN"), how == 1); } } }
            game_worldIn(nullptr);
        } else game_rnStep(S, dt); // (its controls rest)
        { const bool on = n("state") == 0; Yard* Y = game_hgOf(B); if (on != open) { open = on; game_hgOpen(Y, on); } if (on) { game_hgAspect(Y, aspect); game_hgStep(B, dt); } } /* (the hangar: kern/yard.h. The vehicle on its bench is built and drawn once yardHost.cpp does) */
        if (!heard) game_sndNow(M, p_clock() / 1000);
        drain(); if (n("warm") != 0 || n("state") == 1) game_rnPaint(S, share, busy, busy); out.state = int(n("state")); out.tier = int(n("tier")); out.level = int(n("level_")); out.ratio = n("ratio"); out.share = game_rnShare(S);
    }
} R;
// flight.h HEAD's names, in their order: the block's own list
extern "C" const char* game_names();
int Run::at_(const char* k) { static std::map<std::string, int> m; if (m.empty()) { int i = 0; std::string s; for (const char* p = game_names(); *p && *p != '|'; p++) if (*p == ' ') { if (!s.empty()) m[s] = i++; s.clear(); } else s += *p; if (!s.empty()) m[s] = i; } return m.at(k); }
}
void runMake(void* border, const char* parts, unsigned bytes) {
    if (const char* bad = game_ogParts((const uint8_t*)parts, bytes); *bad) { R.why = bad; } R.B = border; R.M = game_sndNew(border, R.dice()); R.read = game_roNew(border); R.S = game_rnNew(border, R.M, game_pzNew());
    int i = 0; std::string s; for (const char* p = game_rnNames(); *p; p++) if (*p == ' ') { if (!s.empty()) R.at[s] = i++; s.clear(); } else s += *p; if (!s.empty()) R.at[s] = i;
    hookStep([](int) {}); // (the World's streaming and the others' vehicles, step.h SP_*: nothing here streams yet, nobody else is in the session, and nobody gets out: Going::shut)
}
const Ran& runFrame(double now, double aspect, int busy) { R.frame(now, aspect, busy); return R.out; }
const double* runPicture(const double* P, double reach) { if (!R.F) return nullptr; game_worldIn(R.W->home); const double* o = game_ogPicture(R.F, P, R.n("dt"), R.out.level < 1, reach); game_worldIn(nullptr); return o; }
Fx* runFx() { return R.F ? game_ogFx(R.F) : nullptr; }
void runClear() { R.why.clear(); }
void runDice(uint32_t seed) { R.gDice = seed; }
std::string runSays() {
    char b[700]; const double* h = R.out.head; const auto q = [&](const char* k) { return h ? h[R.at_(k)] : 0.0; }; const double none[3] = {}, *e = R.out.eye ? R.out.eye : none;
    snprintf(b, sizeof b, "{\"state\":%d,\"tier\":%d,\"why\":%g,\"warm\":%g,\"over\":%g,\"place\":\"%s\",\"making\":%d,\"made\":%.0f,\"flights\":%u,\"steps\":%u,\"t\":%.2f,\"at\":[%.1f,%.1f,%.1f],\"speed\":%.1f,\"ground\":%g,\"throttle\":%.2f,\"dead\":%g,\"mass\":%.0f,\"parts\":%d,\"hangar\":%d,\"eye\":[%.1f,%.1f,%.1f],\"failed\":\"%s\"}",
        R.S ? int(R.n("state")) : -1, R.S ? int(R.n("tier")) : -1, R.S ? R.n("why") : 0, R.S ? R.n("warm") : 0, R.S ? R.n("over") : 0, R.place.c_str(), R.building, R.ms, R.flights, R.steps, R.out.t, q("xx"), q("xy"), q("xz"), q("airspeed"), q("onGround"), q("throttle"), q("dead"), q("mass"), R.F ? game_rcParts(R.F) : 0, R.open, e[0], e[1], e[2], R.why.c_str()); return b;
}

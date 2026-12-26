#include "run.h"
#include "figure.h"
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
void game_worldIn(OnePlace*);
const double* game_plSay(); OnePlace* game_wmNew(PlaceData*, int tier, uint32_t seed, const double* d, int what, void* lay); int game_wmMore(OnePlace*, double ms); const char* game_wmWhy(OnePlace*); void game_wmAgain(OnePlace*, uint32_t seed); void game_wmEnd(OnePlace*); // (kern/placeWhole.h)
const char* game_ogParts(const uint8_t* b, uint32_t n); const char* game_ogWhy(); int game_ogStock(const double* all, int k); const char* game_ogWords(Sortie*, double* o); double game_moonAge(double ms); const char* game_ogBegan(Flying*); Flying* game_ogNew(Sortie*, RoState*); int game_ogStep(Flying*, double dt, double aspect);
const double* game_ogEye(Flying*); const double* game_ogPicture(Flying*, const double* P, double dt, int full, double reach); const double* game_ogHead(Flying*); int game_ogLeft(const Flying*); void game_ogEnd(Flying*); Fx* game_ogFx(Flying*); double* designs_stockAll();
}
void (*runDraws)(const Ran&, bool) = nullptr; void (*runUndraws)(Figure*) = nullptr;
namespace {
enum { MAKE = 1, UNMAKE = 2, QUALITY = 8, SIZE = 9, RATIO = 10, PAINTED = 11, TUNNEL_ON = 12, TUNNEL_OFF = 13 }; enum { SKIP = 2, FLIES = 16 }; // (kern/run.h Job, tick)
enum { T_LOADING = 1, T_PHASE, T_BEGAN = 5, T_SAY = 11 }; enum { P_LOAD, P_WORLD, P_SETUP, P_COMPILE, P_FRAME, P_EFFECTS, P_SETTLE }; // (border/run.h RUN_TELLS; the page's PHASES)
enum { AT_START = 1, MORE = 1, WAITS = -1, FAILED = -2, WX = 49 }; const double SLICE = 12; // (placeWhole.h; WX: plSay's: its weather; SLICE: ms of a World's making a frame, one step at least)
struct World { std::unique_ptr<Place> files; OnePlace* home = nullptr; std::string key; double t0 = 0; };
struct Run {
    void* B = nullptr; Sortie* S = nullptr; Mixer* M = nullptr; RoState* read = nullptr; std::map<std::string, int> at; Ran out; Flying* F = nullptr; Figure* fig = nullptr; std::unique_ptr<World> W; bool building = false, stood = false; double share = 0, words[4] = {}; std::string place, key, wanted; uint32_t load = 0, frames = 0, steps = 0, flights = 0; double ms = 0; std::string why, last;
    double& n(const char* k) { return ((double*)S)[at.at(k)]; }
    void tell(int what, double a = 0, double b = 0, double c = 0, const char* s = nullptr) { game_rnTell(S, what, a, b, c, s); }
    uint32_t gDice = 0;
    uint32_t dice() { uint32_t& s = gDice; if (!s) s = uint32_t(time(nullptr)) | 1; s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; }
    void fail(const std::string& s) { why = s; building = false; game_worldIn(nullptr); drop(); game_rnFailed(S, s.c_str()); }
    void drop() { if (!W) return; if (W->home) { if (stood && runDraws) { out.home = W->home; runDraws(out, false); } game_worldIn(nullptr); game_wmEnd(W->home); } stood = false; W.reset(); out.home = nullptr; out.place = nullptr; out.weather = nullptr; }

    // the place asked for: its files, unless it is here already
    void make() {
        double o[4]; const char* p = game_ogWords(S, o); if (!p) { fail("the flight's words are not right"); return; } memcpy(words, o, sizeof words); if (words[2] != words[2]) words[2] = game_moonAge(double(time(nullptr)) * 1e3);
        char b[120]; snprintf(b, sizeof b, "%s %g %g %.1f %d", p, words[0], words[1], words[2], int(n("tier"))); place = p; const bool kept = W && W->home && stood && W->key == b; key = b; share = 0; tell(T_LOADING, kept, 0, 0, p); if (kept) { game_wmAgain(W->home, dice()); begin(); return; }
        drop(); const uint32_t mine = ++load; placeLoad(place, int(n("tier")), [=, this](double x) { if (mine == load) share = x; }, [=, this](std::unique_ptr<Place> P) { if (mine != load) return; if (!P->why.empty()) { fail("couldn’t load " + place + ": " + P->why); return; } raise(std::move(P)); });
    }
    void raise(std::unique_ptr<Place> P) {
        tell(P_LOAD == 0 ? T_PHASE : 0, P_WORLD, P_SETUP); W = std::make_unique<World>(); W->files = std::move(P); W->key = key; W->t0 = p_clock();
        const double d[5] = {words[0], words[2], words[1]}; W->home = game_wmNew(W->files->data, int(n("tier")), dice(), d, AT_START, nullptr); if (!W->home) { fail("no room for another World"); return; } building = true;
    }
    // more of the World made (kern/placeWhole.h, which says what is not made yet)
    void more() {
        const int k = game_wmMore(W->home, SLICE); if (k == FAILED) { fail(game_wmWhy(W->home)); return; } if (k == MORE || k == WAITS) return;
        game_worldIn(W->home); building = false; stood = true; ms = p_clock() - W->t0; const double* s = game_plSay(); out.home = W->home; out.place = W->files.get(); out.made_ = s; out.weather = (Weather*)uintptr_t(s[WX]); if (runDraws) runDraws(out, true); game_worldIn(nullptr); begin();
    }
    void begin() {
        const double* all = designs_stockAll(); if (!game_ogStock(all, int(words[3]))) { fail("no such design to fly"); return; } game_worldIn(W->home); F = game_ogNew(S, read); if (!F) { const std::string s = game_ogWhy(); fail(s); return; }
        { const double* p = all + 2; for (int k = 0; k < int(words[3]); k++) p += 1 + int(*p) * 16; std::string s; fig = figMake(F, p + 1, int(*p), int(words[3]), out.weather, s); if (!fig) { game_worldIn(W->home); game_ogEnd(F); F = nullptr; fail(s); return; } game_worldIn(W->home); } // (what is seen of it: figure.cpp)
        const char* b = game_ogBegan(F); game_sndBegin(M, game_rnFlight(S), strstr(b, "\"running\":true") != nullptr); tell(T_BEGAN, 0, 0, 0, b); if (game_ogHead(F)[at_("hasEngine")] == 0) tell(T_SAY, 0, 0, 0, "glider"); n("pending") = 0; n("warmT") = p_clock(); out.flight = ++flights; out.eye = game_ogEye(F); out.head = game_ogHead(F); game_worldIn(nullptr);
    }
    static int at_(const char* k); // (a number of the vehicle's head)
    void unmake(bool again) { ++load; if (F) { if (runUndraws) runUndraws(fig); figEnd(fig, F); fig = nullptr; game_worldIn(W->home); game_ogEnd(F); F = nullptr; game_worldIn(nullptr); } out.eye = out.head = nullptr; out.flying = false; game_sndBegin(M, -1, 1); if (!again) { game_rnBetter(S); drop(); } }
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
            if (F && n("warm") != 0) { n("warmN")++; if (n("warmN") == 1) n("warmT") = p_clock(); else { if (n("settling") == 0) { n("settling") = 1; tell(T_PHASE, P_SETTLE, P_SETTLE); } game_rnSettle(S, p_clock(), busy ? 9 : 0, 1, 1, 0, busy != 0); } }
            game_worldIn(nullptr);
        } else game_rnStep(S, dt); // (its controls rest)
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
Figure* runFigure() { return R.fig; }
Fx* runFx() { return R.F ? game_ogFx(R.F) : nullptr; }
void runDice(uint32_t seed) { R.gDice = seed; }
std::string runMore() {
    char b[300]; const double* h = R.out.head; const auto q = [&](const char* k) { return h ? h[R.at_(k)] : 0.0; }; snprintf(b, sizeof b, "\"wrecked\":%g,\"parts\":%d,\"vs\":%.1f,\"moves\":%.2f,\"lost\":%g,\"flown\":%.1f,\"figure\":", q("wrecked"), R.F ? game_ogLeft(R.F) : 0, q("vy"), hypot(q("vx"), hypot(q("vy"), q("vz"))), q("sLost"), q("sAir")); return b + figSays(R.fig);
}
std::string runSays(bool all) {
    char b[800]; const double* h = R.out.head; const auto q = [&](const char* k) { return h ? h[R.at_(k)] : 0.0; }; const double none[3] = {}, *e = R.out.eye ? R.out.eye : none;
    snprintf(b, sizeof b, "{\"state\":%d,\"tier\":%d,\"why\":%g,\"warm\":%g,\"over\":%g,\"place\":\"%s\",\"making\":%d,\"made\":%.0f,\"flights\":%u,\"steps\":%u,\"t\":%.2f,\"at\":[%.1f,%.1f,%.1f],\"speed\":%.1f,\"ground\":%g,\"throttle\":%.2f,\"dead\":%g,\"mass\":%.0f,\"eye\":[%.1f,%.1f,%.1f],\"failed\":\"%s\"",
        R.S ? int(R.n("state")) : -1, R.S ? int(R.n("tier")) : -1, R.S ? R.n("why") : 0, R.S ? R.n("warm") : 0, R.S ? R.n("over") : 0, R.place.c_str(), R.building, R.ms, R.flights, R.steps, R.out.t, q("xx"), q("xy"), q("xz"), q("airspeed"), q("onGround"), q("throttle"), q("dead"), q("mass"), e[0], e[1], e[2], R.why.c_str()); return b + (all ? "," + runMore() : std::string()) + "}";
}

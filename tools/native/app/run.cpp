#include "run.h"
#include "figure.h"
#include "hooks.h"
#include "others.h"
#include "yardHost.h"
#include "frame.h"
#include "placeHost.h"
#include "speakerHost.h"
#include <algorithm>
#include <map>
#include <math.h>
#include <memory>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <time.h>
#include <vector>
#include "padHost.h"
struct Sortie; struct Mixer; struct Pace; struct RoState; struct Yard; struct WindAlone;
extern "C" {
Sortie* game_rnNew(void* B, Mixer*, Pace*); const char* game_rnNames(); char* game_rnText(Sortie*, int which); int game_rnDo(Sortie*); int game_rnTick(Sortie*, double now, double t); int game_rnStep(Sortie*, double dt); int game_rnSettle(Sortie*, double now, int what, double first, int under, int early, int paint);
double game_rnShare(const Sortie*); double* game_rnGovern(Sortie*); void game_rnGovernChip(double* scale, double ms); void game_rnFailed(Sortie*, const char* why); void game_rnBetter(Sortie*); void game_rnBid(Sortie*, int what, double a, const char* text); void game_rnTell(Sortie*, int what, double a, double b, double c, const char* text); void game_rnPaint(Sortie*, double load, double left, double all, int what); double game_wmFar(OnePlace*); int game_rnFlight(Sortie*); int game_rnHangar(Sortie*, int want, int other);
Mixer* game_sndNew(void* B, uint32_t seed); void game_sndBegin(Mixer*, double flight, int running); void game_sndNow(Mixer*, double now); void game_sndEars(Mixer*, void (*f)(const float*, int)); Pace* game_pzNew(); void game_pzUndrawn(Pace*); int game_rnSees(const Sortie*); RoState* game_roNew(void* B); double p_clock();
void game_worldIn(OnePlace*);
const double* game_plSay(); OnePlace* game_wmNew(PlaceData*, int tier, uint32_t seed, const double* d, int what); int game_wmMore(OnePlace*, double ms); const char* game_wmWhy(OnePlace*); void game_wmAgain(OnePlace*, uint32_t seed); void game_wmEnd(OnePlace*); void game_wmNear(OnePlace*, const double* cam); void crewStart(int n); // (kern/placeWhole.h, kern/native/crew.cpp)
const char* game_ogParts(const uint8_t* b, uint32_t n); const char* game_ogWhy(); int game_ogStock(const double* all, int k); const char* game_ogWords(Sortie*, double* o); double game_moonAge(double ms); const char* game_rcBegan(Flying*, int kept); const char* game_rcWhere(const Flying*); int game_rcBench(); void game_rcReady(Flying*, const double* ms, double hidden, int all); void game_rcOver(Flying*, int again); void game_rcDraft(Flying*); Flying* game_ogNew(Sortie*, RoState*); int game_ogStep(Flying*, double dt, double aspect); int game_ogSettled(Flying*); int game_ogUnder(const Flying*); void game_ogOut(Flying*, Walker*); const double* game_ogOn(const Flying*);
const double* game_ogEye(Flying*); const double* game_ogPicture(Flying*, const double* P, double dt, int full, double reach); const double* game_ogHead(Flying*); int game_ogLeft(const Flying*); const double* game_ogDesign(int bench); const char* game_hgWords(Yard*); void game_ogEnd(Flying*); const double* game_ogTake(Flying*, int i, const double* all); int game_ogStocked(); void game_ogTook(Flying*, int ok); int game_ogSwap(Flying*); int game_ogKind(const Flying*); void game_rnRide(Sortie*, double now, int ok, double kind, const char* code, int then); double* designs_shareRoom(int n); uint8_t* designs_shareCode(const double* in); void game_maFrame(void* border, Flying*); void game_maEnd(); Fx* game_ogFx(Flying*); Fallers* game_ogFallers(Flying*); const double* game_ogAbout(const Flying*); double* designs_stockAll();
Yard* game_hgOf(void* B); const double* game_hgAt(Yard*, int o); const int32_t* game_hgState(Yard*); int game_hgAsk(Yard*, int what, double* d); void game_hgOpen(Yard*, int on); void game_hgAspect(Yard*, double a); int game_hgStep(void* B, double dt);
WindAlone* game_waOpen(void* B, int tier); void game_waFrame(WindAlone*, double dt, double aspect); void game_waReady(WindAlone*); void* game_waAt(WindAlone*, int what); const double* game_waSays(const WindAlone*); void game_waEnd(WindAlone*); // (kern/windAlone.h)
void game_pfFrame(void* B, Sortie*, const Flying*, int o, const double* d); void game_pfFlight(const Flying*, int on); // (kern/perfAlone.h)
}
void (*runDraws)(const Ran&, bool) = nullptr; void (*runUndraws)(Figure*) = nullptr, (*runTurns)() = nullptr;
namespace {
enum { MAKE = 1, UNMAKE = 2, QUALITY = 8, SIZE = 9, RATIO = 10, OUTS = 5, BACK = 6, SCREENS = 7, PAINTED = 11, TUNNEL_ON = 12, TUNNEL_OFF = 13, TAKE = 18, SWAP = 19, IN_ = 6 }; enum { SKIP = 2, FLIES = 16 }; // (kern/run.h Job, tick)
enum { T_LOADING = 1, T_PHASE, T_BEGAN = 5, T_SHOT = 10, T_SAY = 11, T_PUT = 12 }; enum { P_LOAD, P_WORLD, P_SETUP, P_COMPILE, P_FRAME, P_EFFECTS, P_SETTLE }; // (border/run.h RUN_TELLS; the page's PHASES)
enum { AT_START = 1, WITH_ALL = 4, WITH_FOLK = 8, CLIFFS_FULL = 16, MORE = 1, WAITS = -1, FAILED = -2, WX = 31 }; const double SLICE = 12; // (placeWhole.h; WX: plSay's: its weather; SLICE: ms of a World's making a frame, one step at least)
struct World { std::unique_ptr<Place> files; OnePlace* home = nullptr; std::string key; double t0 = 0; };
struct Run {
    void* B = nullptr; Pace* P = nullptr; Sortie* S = nullptr; Mixer* M = nullptr; RoState* read = nullptr; std::map<std::string, int> at; Ran out; Flying* F = nullptr; Figure *fig = nullptr, *left = nullptr; /* (left: the other vehicle of yours) */ std::string code; /* (the design of the car taken, as the others in a session are told it) */ std::unique_ptr<World> W; bool building = false, made = false, stood = false, open = false, kept = false; int still = 3; double share = 0, draftAt = 0, words[4] = {}; std::string place, key, wanted; uint32_t load = 0, frames = 0, steps = 0, flights = 0; double ms = 0, asked = 0, mark[5] = {}; /* (asked: when the place was; mark: ms from then, records.h ready) */ std::string why, last;
    const double* held = nullptr; // (runEye)
    double& n(const char* k) { return ((double*)S)[at.at(k)]; }
    void tell(int what, double a = 0, double b = 0, double c = 0, const char* s = nullptr) { game_rnTell(S, what, a, b, c, s); }
    uint32_t gDice = 0;
    uint32_t dice() { uint32_t& s = gDice; if (!s) s = uint32_t(time(nullptr)) | 1; s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; }
    void fail(const std::string& s) { why = s; building = false; game_worldIn(nullptr); drop(); game_rnFailed(S, s.c_str()); }
    void drop() { if (!W) return; if (W->home) { if (stood && runDraws) { out.home = W->home; runDraws(out, false); } game_worldIn(nullptr); game_wmEnd(W->home); } stood = false; W.reset(); out.home = nullptr; out.place = nullptr; out.weather = nullptr; }

    // the place asked for: its files, unless it is here already
    void mark_(int k) { for (; k < 5; k++) mark[k] = p_clock() - asked; }
    void make() {
        asked = p_clock(); mark_(0); filesAfresh(); programs = 0;
        double o[4]; const char* p = game_ogWords(S, o); if (!p) { fail("the flight's words are not right"); return; } memcpy(words, o, sizeof words); if (words[2] != words[2]) words[2] = game_moonAge(double(time(nullptr)) * 1e3);
        char b[120]; snprintf(b, sizeof b, "%s %g %g %.1f %d %d", p, words[0], words[1], words[2], int(n("tier")), game_rnSees(S) & 4 ? 1 : 0); place = p; kept = W && W->home && stood && W->key == b; key = b; share = 0; tell(T_LOADING, kept, 0, 0, p); if (kept) { game_wmAgain(W->home, dice()); begin(); return; }
        drop(); const uint32_t mine = ++load; placeLoad(place, int(n("tier")), [=, this](double x) { if (mine == load) share = x; }, [=, this](std::unique_ptr<Place> P) { if (mine != load) return; if (!P->why.empty()) { fail("couldn’t load " + place + ": " + P->why); return; } mark_(0); raise(std::move(P)); });
    }
    void raise(std::unique_ptr<Place> P) {
        tell(P_LOAD == 0 ? T_PHASE : 0, P_WORLD, P_SETUP); W = std::make_unique<World>(); W->files = std::move(P); W->key = key; W->t0 = p_clock();
        const double d[5] = {words[0], words[2], words[1]}; W->home = game_wmNew(W->files->data, int(n("tier")), dice(), d, AT_START | WITH_ALL | WITH_FOLK | (game_rnSees(S) & 4 ? CLIFFS_FULL : 0)); if (!W->home) { fail("no room for another World"); return; } building = true; made = false;
    }
    // the loading screen's bar and its line: only what has been counted (border/run.h load, wait)
    uint32_t programs = 0; /* (how many drawing programs there were when the flight began; + 1) */ static constexpr double NEW_ONES = 62; /* (how many more a flight needs: New York at Low; the bar goes by it, the line says only how many there are) */
    void paint() {
        const bool warm = n("warm") != 0; if (!warm && n("state") != 1) return; double in, all; filesComing(in, all); const bool comes = all - in > 2e5; double load, left = 0, of = 0; int what;
        if (warm) { const uint32_t p = gameShaders(); if (!programs) programs = p + 1; const uint32_t made = p + 1 - programs; load = std::min(1.0, made / NEW_ONES); what = n("waits") == 9 ? 13 : 0; of = made; }
        else if (building) { load = game_wmFar(W->home); what = made ? 13 : 12; } else { load = all > 1e6 ? 0.9 * in / all + 0.1 * share : share; what = 14; }
        if (comes && !warm) { what = 11; of = ceil(all / 1e6); left = of - floor(in / 1e6); } game_rnPaint(S, load, left, of, what);
    }
    // more of the World made (kern/placeWhole.h, which says what is not made yet)
    void more() {
        if (!made) { const int k = game_wmMore(W->home, SLICE); if (k == FAILED) { fail(game_wmWhy(W->home)); return; } made = k != MORE && k != WAITS; return; } /* (what follows holds this thread while the driver takes it all: the page is told a frame before) */
        game_worldIn(W->home); building = false; stood = true; ms = p_clock() - W->t0; const double* s = game_plSay(); out.home = W->home; out.place = W->files.get(); out.made_ = s; out.weather = (Weather*)uintptr_t(s[WX]); if (runDraws) runDraws(out, true); game_worldIn(nullptr); begin();
    }
    /* what flies: the design on the hangar's bench, or a stock one by number, where the flight's words say so (the tests) */
    void begin() {
        mark_(1); if (words[3] == words[3] ? !game_ogStock(designs_stockAll(), int(words[3])) : !game_rcBench()) { fail("no such design to fly"); return; } game_worldIn(W->home); F = game_ogNew(S, read); if (!F) { const std::string s = game_ogWhy(); fail(s); return; }
        { const double* p = game_ogDesign(0); std::string s; fig = figMake(F, p + 1, int(*p), figScheme(words[3] == words[3] ? int(words[3]) : -1, game_hgWords(game_hgOf(B))), out.weather, s); if (!fig) { game_worldIn(W->home); game_ogEnd(F); F = nullptr; fail(s); return; } figStruck(fig, game_ogFallers(F)); game_worldIn(W->home); padUp(F, fig); game_worldIn(W->home); } // (what is seen of it: figure.cpp)
        lent = false; mark_(2); const char* b = game_rcBegan(F, kept); game_sndBegin(M, game_rnFlight(S), strstr(b, "\"running\":true") != nullptr); tell(T_BEGAN, 0, 0, 0, b); if (game_ogHead(F)[at_("hasEngine")] == 0) tell(T_SAY, 0, 0, 0, "glider"); n("pending") = 0; n("warmT") = p_clock(); out.flight = ++flights; out.eye = game_ogEye(F); out.head = game_ogHead(F); game_worldIn(nullptr);
    }
    static int at_(const char* k); // (a number of the vehicle's head)
    void unmake(bool again) { ++load; if (F) { game_worldIn(W->home); game_pfFlight(F, 0); game_rcOver(F, again); padDown(fig); othersEnd(fig, W->home); if (runUndraws) runUndraws(fig); if (left) { figWithout(fig, left); figEnd(left, nullptr); left = nullptr; } figEnd(fig, F); fig = nullptr; game_worldIn(W->home); game_maEnd(); game_ogEnd(F); F = nullptr; game_worldIn(nullptr); } out.eye = out.head = nullptr; out.flying = false; game_sndBegin(M, -1, 1); if (!again) { game_rnBetter(S); drop(); } }
    // the parked car numbered `pick` is the vehicle you are in from now on (src/making.js take), made while the screen is black; or the other one of yours is (then: IN_, or BRING)
    void take() {
        game_worldIn(W->home); const double* p = game_ogTake(F, int(n("pick")), designs_stockAll()); std::string s = p ? "" : game_ogWhy(); Figure* f = nullptr; if (p) { const std::vector<double> P(p, p + 1 + int(*p) * 16); const std::string id = figScheme(game_ogStocked(), ""), c = shared(P, id); f = figMake(F, P.data() + 1, int(P[0]), id, out.weather, s); if (f) code = c; }
        if (p && !f) { game_worldIn(W->home); game_ogTook(F, 0); } if (!f) { why = "car: " + s; game_worldIn(W->home); game_rnRide(S, p_clock(), 0, 0, "", IN_); game_worldIn(nullptr); return; }
        if (runTurns) runTurns(); Figure* old = lent ? fig : left; figTurn(f, fig, F); if (!lent) left = fig; fig = f; if (old) { figWithout(fig, old); figEnd(old, nullptr); } lent = true; game_worldIn(W->home); game_ogTook(F, 1); rode(IN_);
    }
    void swap(int then) {
        game_worldIn(W->home); const int k = left ? game_ogSwap(F) : 0; if (!k) { game_rnRide(S, p_clock(), 0, 0, "", then); game_worldIn(nullptr); return; }
        if (runTurns) runTurns(); Figure* f = left; figTurn(f, fig, F); left = fig; fig = f; lent = k == 2; game_worldIn(W->home); rode(then);
    }
    bool lent = false; void rode(int then) { out.head = game_ogHead(F); game_rnRide(S, p_clock(), 1, game_ogKind(F), lent ? code.c_str() : "", then); game_worldIn(nullptr); }
    static std::string shared(const std::vector<double>& P, const std::string& livery) { // (src/roadCar.js carDesign, src/page/share.js codeIn)
        std::vector<double> v; const auto text = [&](const char* s) { v.push_back(double(strlen(s))); for (; *s; s++) v.push_back(*s); }; text("Car"); text(livery.c_str()); v.push_back(0); v.push_back(P[0]); for (size_t i = 1; i < P.size(); i += 16) { const double* p = &P[i]; text((const char*)uintptr_t(p[0])); v.insert(v.end(), p + 1, p + 9); v.push_back(p[9]); v.push_back(p[10]); v.insert(v.end(), { double(p[11] != 1 || p[12] != 1 || p[13] != 1), p[11], p[12], p[13], double(p[14] == p[14]), p[14], double(p[15] == p[15]), p[15] }); }
        double* to = designs_shareRoom(int(v.size())); memcpy(to, v.data(), v.size() * 8); const uint8_t* q = designs_shareCode(to); int32_t m; memcpy(&m, q, 4); return std::string((const char*)q + 4, size_t(m));
    }
    void drain() {
        for (;;) {
            if (W) game_worldIn(W->home); const int d = game_rnDo(S); game_worldIn(nullptr); if (!d) return;
            switch (d >> 8) { case MAKE: make(); break; case UNMAKE: unmake(d & 255); break; case QUALITY: case SIZE: case RATIO: break; /* (looked at each frame) */ case PAINTED: break; case TAKE: if (F) take(); break; case SWAP: if (F) swap(d & 255); break; case TUNNEL_ON: blow(true); break; case TUNNEL_OFF: blow(false); break; }
        }
    }
    // the wind tunnel (kern/windAlone.h): its opening screen stays up until who draws it has had a few frames
    WindAlone* wind = nullptr; int blown = 0, calm = 0; /* (calm: frames drawn with nothing still to come, since the flight was there: before the first nothing has been asked for yet) */ double drew[5] = {0, 0, 0, 0, 1}; /* (perfAlone.h Drew) */
    void blow(bool on) { if (wind) { game_waEnd(wind); wind = nullptr; } blown = 0; if (!on) return; wind = game_waOpen(B, int(n("tier"))); if (!wind) { game_rnBid(S, 4, 0, nullptr); tell(T_PUT, 0, 0, 0, "The wind tunnel needs a vehicle to blow at."); } }
    void frame(double now, double aspect, int busy) {
        frames++; drain(); const int o = game_rnTick(S, now, p_clock()); if ((out.skips = (o & SKIP) != 0)) return; if (F) game_worldIn(W->home); game_pfFrame(B, S, F, o, drew); game_worldIn(nullptr); drain(); if (building) more(); drain(); const double dt = n("dt"); bool heard = false;
        if (F) {
            { const double *e = held ? held : out.eye, *h = out.head; const double c[5] = {e ? e[0] : h[at_("xx")], e ? e[1] : h[at_("xy")], e ? e[2] : h[at_("xz")], e ? -2 * (e[3] * e[5] + e[6] * e[4]) : 0, e ? 2 * (e[3] * e[3] + e[4] * e[4]) - 1 : 0}; game_wmNear(W->home, c); } // (what is wanted round it: kern/placeWhole.h)
            game_worldIn(W->home); if (o & FLIES) { heard = game_ogStep(F, dt, aspect) != 0; steps += heard; othersFrame(B, F, fig, W->home, out.weather, dt); n("players") = othersMany(B); game_maFrame(B, F); padNow(F); } out.flying = true; out.t += heard ? dt : 0;
            if (F && n("warm") != 0) { n("warmN")++; if (n("warmN") == 1) { calm = 0; n("warmT") = p_clock(); mark_(3); } else { calm = busy ? 0 : calm + (drew[4] != 0); const bool more_ = calm < 3; const int under = game_ogUnder(F), trees = TREES_LEFT; if (n("settling") == 0) { n("settling") = 1; tell(T_PHASE, P_SETTLE, P_SETTLE); } if (const int how = game_rnSettle(S, p_clock(), !under ? 3 : more_ ? 9 : trees ? 5 : 0, 1, under, 0, more_)) { mark_(4); game_ogSettled(F); game_rcReady(F, mark, n("warmN"), how == 1); game_pfFlight(F, 1); draftAt = now + 5000; } } }
            if (F && n("warm") == 0 && n("state") == 2 && now >= draftAt) { draftAt = now + 20000; game_rcDraft(F); } /* (its flight_end so far, for the page to keep: Android may close the app without a word) */
            game_worldIn(nullptr);
        } else game_rnStep(S, dt); // (its controls rest)
        { const bool on = n("state") == 0; Yard* Y = game_hgOf(B); if (on != open) { open = on; game_hgOpen(Y, on); } if (on) { game_hgAspect(Y, aspect); const int did = game_hgStep(B, dt); out.stirs = did & 1; yardFrame(did, dt); } } /* (the hangar: kern/yard.h; the vehicle on its bench: yardHost.cpp. 1: hangar.h DRAW) */
        if (wind) { game_waFrame(wind, dt, aspect); if (drew[4] != 0 && !busy && ++blown == 3) game_waReady(wind); } /* (three that were drawn, with all their paint) */
        if (!heard) game_sndNow(M, p_clock() / 1000);
        if (heard) still = 0; else if (still < 3 && ++still == 3) { const float quiet = 21; soundTell(&quiet, 1); } /* (paused, or over: its loops stop. speaker.cpp QUIET) */
        if (F && n("shot") != 0) { n("shot") = 0; game_worldIn(W->home); const std::string at = game_rcWhere(F); game_worldIn(nullptr); tell(T_SHOT, 0, 0, 0, at.c_str()); } /* (the report's form: the page has the picture taken, Main.java shot) */
        drain(); paint(); out.state = int(n("state")); out.tier = int(n("tier")); out.level = int(n("level_")); out.ratio = n("ratio"); out.share = game_rnShare(S); { const int sees = game_rnSees(S); out.smooth = sees & 1; out.far = sees & 2; out.cliffs = sees & 4; }
    }
} R;
// flight.h HEAD's names, in their order: the block's own list
extern "C" const char* game_names();
int Run::at_(const char* k) { static std::map<std::string, int> m; if (m.empty()) { int i = 0; std::string s; for (const char* p = game_names(); *p && *p != '|'; p++) if (*p == ' ') { if (!s.empty()) m[s] = i++; s.clear(); } else s += *p; if (!s.empty()) m[s] = i; } return m.at(k); }
}
void runMake(void* border, const char* parts, unsigned bytes) {
    crewStart(2); // (the workers' threads: their jobs are kern/'s own)
    if (const char* bad = game_ogParts((const uint8_t*)parts, bytes); *bad) { R.why = bad; } R.B = border; R.M = game_sndNew(border, R.dice()); game_sndEars(R.M, soundTell); R.read = game_roNew(border); R.S = game_rnNew(border, R.M, R.P = game_pzNew()); yardOpen(game_hgOf(border));
    int i = 0; std::string s; for (const char* p = game_rnNames(); *p; p++) if (*p == ' ') { if (!s.empty()) R.at[s] = i++; s.clear(); } else s += *p; if (!s.empty()) R.at[s] = i;
    hookStep([](int what) { // (step.h SP_*: whoever gets out, what the screens show. The World's streaming comes with the frame: wmNear, game.cpp land; the others' vehicles after the step: othersFrame)
        if (what == SCREENS && R.F) { othersScreens(R.F); return; } if ((what != OUTS && what != BACK) || !R.F) return; game_worldIn(nullptr); Walker* w = nullptr; if (what == OUTS) w = figOuts(R.fig); else figBack(R.fig); game_worldIn(R.W->home); if (w) game_ogOut(R.F, w); });
}
int TREES_LEFT = 0; bool runWarm() { return R.F && R.n("warm") != 0; }
const Ran& runFrame(double now, double aspect, int busy) { R.frame(now, aspect, busy); return R.out; }
const double* runPicture(const double* P, double reach) { if (!R.F) return nullptr; game_worldIn(R.W->home); double *e = const_cast<double*>(R.out.eye), was[7]; if (R.held && e) { memcpy(was, e, sizeof was); memcpy(e, R.held, sizeof was); } /* (a test's camera: the sun's flare as it sees it) */ const double* o = game_ogPicture(R.F, P, R.n("dt"), R.out.level < 1, reach); if (R.held && e) memcpy(e, was, sizeof was); game_worldIn(nullptr); return o; }
void runChip(double ms) { if (R.S) game_rnGovernChip(game_rnGovern(R.S), ms); }
void runDrew(const double* d, double gpuMs) { if (R.out.skips) return; /* (no frame of the game's: the last one's still stand) */ memcpy(R.drew, d, sizeof R.drew); if (!R.S) return; R.n("drew") = d[4]; R.n("gpuMs") = gpuMs; if (d[4] == 0) game_pzUndrawn(R.P); }
bool runHangar(bool want, bool other) { return !R.S || game_rnHangar(R.S, want, other) != 0; }
bool runSmooth() { return R.out.smooth; }
Figure* runFigure() { return R.fig; }
Yard* runYard() { return game_hgOf(R.B); }
const Wind* runWind() { static Wind w; if (!R.wind) return nullptr; const auto at = [](int k) { return game_waAt(R.wind, k); }; w = { (const double*)at(0), (const double*)at(1), at(2), at(3), (double*)at(4), (const int32_t*)at(5), (const int32_t*)at(6) }; return &w; }
extern "C" Flying* runFlying() { return R.F; }
Fx* runFx() { return R.F ? game_ogFx(R.F) : nullptr; }
void runEye(const double* eye) { R.held = eye; }
void runClear() { R.why.clear(); }
void runDice(uint32_t seed) { R.gDice = seed; }
std::string runMore() {
    static const double NOBODY[6] = {}; const double* w = R.F ? game_ogOn(R.F) : nullptr; if (!w) w = NOBODY; char b[400]; const double* h = R.out.head; const auto q = [&](const char* k) { return h ? h[R.at_(k)] : 0.0; }; snprintf(b, sizeof b, "\"wrecked\":%g,\"left\":%d,\"vs\":%.1f,\"moves\":%.2f,\"lost\":%g,\"flown\":%.1f,\"foot\":[%.2f,%.2f,%.2f,%.3f,%.2f,%g],\"figure\":", q("wrecked"), R.F ? game_ogLeft(R.F) : 0, q("vy"), hypot(q("vx"), hypot(q("vy"), q("vz"))), q("sLost"), q("sAir"), w[0], w[1], w[2], w[3], w[4], w[5]); std::string o = b + figSays(R.fig) + ",\"others\":" + othersSays(); const YardSays& Y = yardSays(); double mv = 0; for (auto& [k, m] : Y.moved) mv = std::max(mv, sqrt(m[3] * m[3] + m[7] * m[7] + m[11] * m[11])); const double* c = game_hgAt(game_hgOf(R.B), 1); const int32_t* st = game_hgState(game_hgOf(R.B));
    snprintf(b, sizeof b, ",\"bench\":{\"parts\":%d,\"chosen\":%d,\"built\":%d,\"coarse\":%d,\"moves\":%d,\"moved\":%.3f,\"crew\":%d,\"round\":%.2f,\"stood\":%d,\"why\":\"%s\"}", st[1], st[2], Y.built, Y.quick, Y.moves, mv, Y.crew, c[17], Y.stood, Y.why.c_str()); o += b; { const double* a = game_ogAbout(R.F); o += ",\"about\":["; for (int k = 0; k < 19; k++) { snprintf(b, sizeof b, k ? ",%.2f" : "%.2f", a[k]); o += b; } o += "]"; } if (const double* T = R.wind ? game_waSays(R.wind) : nullptr) { snprintf(b, sizeof b, ",\"wind\":[%.2f,%.2f,%.1f,%.1f,%.2f,%d]", T[0], T[1], T[2], T[3], T[4], int(T[5])); o += b; } return o; // (moved: how far, m, from where it was built)
}
std::string runSays(bool all) {
    char b[800]; const double* h = R.out.head; const auto q = [&](const char* k) { return h ? h[R.at_(k)] : 0.0; }; const double none[3] = {}, *e = R.out.eye ? R.out.eye : none;
    snprintf(b, sizeof b, "{\"state\":%d,\"tier\":%d,\"why\":%g,\"warm\":%g,\"over\":%g,\"place\":\"%s\",\"making\":%d,\"made\":%.0f,\"flights\":%u,\"steps\":%u,\"t\":%.2f,\"at\":[%.1f,%.1f,%.1f],\"speed\":%.1f,\"ground\":%g,\"throttle\":%.2f,\"dead\":%g,\"mass\":%.0f,\"parts\":%d,\"hangar\":%d,\"eye\":[%.1f,%.1f,%.1f],\"failed\":\"%s\"",
        R.S ? int(R.n("state")) : -1, R.S ? int(R.n("tier")) : -1, R.S ? R.n("why") : 0, R.S ? R.n("warm") : 0, R.S ? R.n("over") : 0, R.place.c_str(), R.building, R.ms, R.flights, R.steps, R.out.t, q("xx"), q("xy"), q("xz"), q("airspeed"), q("onGround"), q("throttle"), q("dead"), q("mass"), R.F ? game_ogLeft(R.F) : 0, R.open, e[0], e[1], e[2], R.why.c_str()); return b + (all ? "," + runMore() : std::string()) + "}";
}

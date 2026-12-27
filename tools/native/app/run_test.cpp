// The app's run (run.cpp) on a Mac, nothing drawn: the page's part said over the border as src/link.js says it, the places' files read from this checkout. run_test.sh builds and runs it.
//   run_test PARTS.bin check                                   the run's own test: taken off, paused, crashed, again, home; every stock design; Low and Ultra
//   run_test PARTS.bin TIER '{the flight's words}' SECONDS     a flight begun, its state said every second
#include "run.h"
#include "figure.h"
#include "frame.h"
#include "hooks.h"
#include "yardHost.h"
#include <math.h>
#include <unistd.h>
#include "placeHost.h"
#include "skygfx.h"
#include "store.h"
#include <algorithm>
#include <fstream>
#include <iterator>
#include <map>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <thread>
extern "C" { void* game_borderNew(); void* game_borderAt(void*, int); void game_borderIn(void*); void game_borderHear(void*); void game_borderOut(void*, double, double); void game_borderTakes(void*, uint32_t); uint32_t game_borderGives(void*); void* game_fileRoom(uint32_t); void game_ldFile(uint32_t, int, uint8_t*, uint32_t); double p_clock(); }
typedef std::vector<uint8_t> Bytes;
static bool readAll(const std::string& path, Bytes& b) { std::ifstream f(path, std::ios::binary); if (!f) return false; b.assign(std::istreambuf_iterator<char>(f), {}); return true; }
static std::vector<std::function<void()>> next;
static void had(const std::string& p, std::function<void(int, Bytes&&)> done) { next.push_back([=] { Bytes b; if (readAll(p, b)) { done(sky::FILE_CAME, std::move(b)); return; } done(sky::FILE_GONE, {}); }); }
void fileAsk(uint32_t id, const char* path, double) { if (placeHas(id)) return; had(std::string(path, strcspn(path, "?")), [id](int state, Bytes&& b) { uint8_t* to = (uint8_t*)game_fileRoom(uint32_t(b.size())); if (!b.empty()) memcpy(to, b.data(), b.size()); game_ldFile(id, state, to, uint32_t(b.size())); }); }
void fileGet(const char* path, double, std::function<void(int, Bytes&&)> done) { had(path, std::move(done)); }
uint32_t sg_picture_format(uint32_t w, uint32_t h) { return w == 6 && h == 6 ? SG_TEX_SRGB_ASTC_6X6 : w == 8 && h == 8 ? SG_TEX_SRGB_ASTC_8X8 : 0; }

// the page: its numbers and commands in a block, as kern/border.h reads one
struct Page {
    void* B; int no = 0, block = 0, read = 0, tick = 0, flight = 0; Bytes records; std::vector<std::string> heard; int takes = 0; std::vector<float> set;
    void say(int kind, std::vector<double> v, const std::string& s) { const size_t z = (s.size() + 7) & ~size_t(7), at = records.size(); records.resize(at + 32 + v.size() * 8 + z); int32_t h[6] = { ++no, kind, flight, 0, int(v.size()), int(s.size()) }; memcpy(&records[at], h, 24); const double t = 0; memcpy(&records[at + 24], &t, 8); if (!v.empty()) memcpy(&records[at + 32], v.data(), v.size() * 8); memcpy(records.data() + at + 32 + v.size() * 8, s.data(), s.size()); }
    void cross() {
        int32_t h[10] = { 1, 0, 77, block ? 0 : 1, ++block, tick, read, flight, int(set.size()), 0 }; Bytes b(40); const size_t n = (set.size() * 4 + 7) & ~size_t(7); b.resize(40 + n); if (!set.empty()) memcpy(&b[40], set.data(), set.size() * 4); b.insert(b.end(), records.begin(), records.end()); h[1] = int(b.size()); memcpy(b.data(), h, 40); records.clear();
        memcpy(game_borderAt(B, 0), b.data(), b.size()); game_borderTakes(B, uint32_t(b.size())); const uint32_t m = game_borderGives(B); const uint8_t* p = (const uint8_t*)game_borderAt(B, 1); int32_t g[14]; memcpy(g, p, 56); if (m < 56) { puts("the border: no packet"); exit(1); }
        tick = g[3]; flight = g[6]; if (g[9]) names(std::string((const char*)p + 56, size_t(g[9]))); size_t at = 56 + size_t(g[9]); for (int k = 0; k < 16; k++) if (g[8] >> k & 1) at += size_t((shows[k] * 4 + 7) & ~7);
        while (at < m) { int32_t r[6]; memcpy(r, p + at, 24); if (r[0] == read + 1) { read = r[0]; std::string t((const char*)p + at + 32 + r[4] * 8, size_t(r[5])); if ((r[1] & 0xffff) >> 8 == 5) heard.push_back("log" + std::to_string(r[1] & 255) + " " + t); if ((r[1] & 0xffff) >> 8 == 4) { std::string q = "net" + std::to_string(r[1] & 255) + " " + t; for (int k = 0; k < r[4]; k++) { double v; memcpy(&v, p + at + 32 + k * 8, 8); char c[40]; snprintf(c, sizeof c, " %.10g", v); q += c; } heard.push_back(q); } if ((r[1] & 0xffff) >> 8 == 0) heard.push_back(std::to_string(r[1] & 255) + (r[5] ? " " + t : "")); } at += 32 + size_t(r[4]) * 8 + size_t((r[5] + 7) & ~7); }
    }
    int shows[16] = {};
    static int many(const std::string& s) { int n = 0; for (size_t i = 0; i < s.size();) { const size_t e = s.find(' ', i); const std::string w = s.substr(i, e == std::string::npos ? e : e - i); if (!w.empty()) { const size_t c = w.find(':'); n += c == std::string::npos ? 1 : atoi(w.c_str() + c + 1); } if (e == std::string::npos) break; i = e + 1; } return n; }
    void names(const std::string& s) { for (size_t i = 0; i < s.size();) { const size_t e = s.find('\n', i); if (e == std::string::npos) break; const std::string l = s.substr(i, e - i); i = e + 1; std::vector<std::string> c; for (size_t a = 0;;) { const size_t q = l.find('|', a); c.push_back(l.substr(a, q == std::string::npos ? q : q - a)); if (q == std::string::npos) break; a = q + 1; } if (c.size() < 5) continue; const int no_ = atoi(c[0].c_str() + c[0].find(' ')); shows[no_] = many(c[1]); if (no_ == 0) runTakes = takes; if (no_ == 4) onTakes = takes; takes += many(c[3]); } set.assign(size_t(takes), 0); }
    int runTakes = 0, onTakes = 0;
};
enum { START = 1, ACT, PAUSE, RESTART, END, KEY = 1 << 8 | 1, LOAD = 6 << 8 | 1, PUT = 6 << 8 | 6, POINT, HOLD = 6 << 8 | 11, UNDO = 6 << 8 | 15, NUDGE = 6 << 8 | 18, PAINT = 6 << 8 | 21, CUT = 6 << 8 | 26, BUILD = 6 << 8 | 28, POKE = 6 << 8 | 32 }; enum { K_DOWN = 1, K_UP = 0, K_R = 11, K_F = 15, K_C = 21, K_X = 28 }; // (border/run.h, input.h; controls.h Key)
static double ab(double v) { return v < 0 ? -v : v; } static int bad = 0; static void ok(bool v, const std::string& what) { printf("%s%s\n", v ? "ok   " : "FAIL ", what.c_str()); bad += !v; }
struct Game {
    void* B; Page P; double now; const Ran* r = nullptr; std::vector<std::string> told; double* head() const { return (double*)r->head; }
    Game(const Bytes& parts, int tier) : B(game_borderNew()), P{ B }, now(p_clock()) { runMake(B, (const char*)parts.data(), unsigned(parts.size())); for (int k = 0; k < 3; k++) frame(); float* t = &P.set[size_t(P.runTakes)]; t[0] = float(tier + 1); t[5] = 1; t[6] = 1280; t[7] = 720; t[8] = t[9] = 1; frame(); frame(); }
    void frame() { now += 1000 / 60.0; std::vector<std::function<void()>> L; L.swap(next); for (auto& g : L) g(); placeFrame(); P.cross(); game_borderIn(B); game_borderHear(B); r = &runFrame(now, 16 / 9.0, 0); game_borderOut(B, r->t, now); for (auto& s : P.heard) told.push_back(s); P.heard.clear(); }
    void next1() { std::vector<std::function<void()>> L; L.swap(next); for (auto& g : L) g(); placeFrame(); }
    void fly(double s) { for (int k = 0; k < s * 60; k++) frame(); }
    double num(const char* k) const { const std::string s = runSays(), w = std::string("\"") + k + "\":"; const size_t i = s.find(w); if (i == std::string::npos) { printf("no %s\n", k); exit(1); } const char* c = s.c_str() + i + w.size(); return atof(*c == '[' ? c + 1 : c); }
    double high() const { const std::string s = runSays(); double x = 0, y = 0; sscanf(s.c_str() + s.find("\"at\":["), "\"at\":[%lf,%lf", &x, &y); return y; }
    bool up(const char* cfg, bool why = true) { P.say(START, { 0 }, cfg); return comes(why); }
    bool comes(bool why = true) { for (int k = 0; k < 6000; k++) { frame(); if (r->state == 2 && num("warm") == 0) { frame(); frame(); return true; } if (runSays().find("\"failed\":\"\"") == std::string::npos) break; std::this_thread::sleep_for(std::chrono::milliseconds(1)); } frame(); frame(); if (why) puts(runSays().c_str()); return false; }
    void key(int k, bool down) { P.say(KEY, { double(k), double(down) }, ""); }
    bool said(const std::string& s, const std::string& part) const { for (auto& t : told) if (t.rfind(s, 0) == 0 && t.find(part) != std::string::npos) return true; return false; }
    bool heard(const std::string& s) const { for (auto& t : told) if (t.rfind(s, 0) == 0) return true; return false; }
};
extern "C" { const double* game_plSay(); void game_worldIn(OnePlace*); struct CloseUp* game_cuNew(int, int, double, int); void game_cuStep(CloseUp*, double, double, double); const float* game_cuAt(CloseUp*, int, int); int game_cuMany(CloseUp*, int, int); void game_cuFree(CloseUp*); }
// what there is to be drawn of a World, for game.cpp stood() and land(): its airport, what grows, the tiles and the land past the core
extern "C" { const uintptr_t* game_btAir(); const double* game_arOf(); double game_arGrow(double x, double y, double z, double canopy, double ms); const double* game_vgGreens(void*, int); void game_arColours(double*, int); }
static std::string stands(const Ran& r) {
    game_worldIn(r.home); std::string s; const uintptr_t* a = game_btAir(); const double* A = game_arOf(); if (a && a[48]) s += "airport "; if (A[0]) { game_vgGreens((void*)(uintptr_t)A[0], 8192); const double g = game_arGrow(0, 40, 840, INFINITY, NAN); s += g == g ? "trees " : ""; } if (A[1]) s += "tiles "; if (A[9]) s += "houses "; game_worldIn(nullptr); return s;
}
// how many of a World's heights are no number: its two grids', and the ground's round the camera made of them
static int holes(const Ran& r) {
    game_worldIn(r.home); const double* s = game_plSay(); int n = 0; for (int g = 0; g < 2; g++) { const float* H = (const float*)(uintptr_t)s[6 + g]; const int w = int(s[g ? 3 : 0]) + 1; for (int i = 0; i < w * w; i++) n += H[i] != H[i]; }
    CloseUp* c = game_cuNew(80, 96, 4, 0); game_cuStep(c, 0, s[1] > 0 ? 40 : 0, 840); for (int q = 0; q < 2; q++) { const float* p = game_cuAt(c, q, 0); for (int i = 0; i < game_cuMany(c, q, 0) * 3; i++) n += p[i] != p[i]; } game_cuFree(c); game_worldIn(nullptr); return n;
}
// a design of the player's own: stock number k with a smoke generator on its first part, as the page sends one (src/yard.js load)
extern "C" double* designs_stockAll();
static int PARTNO = 0; static std::vector<double> OWN; static int own(Game& G, const Bytes& parts, int k) {
    int32_t h[12]; memcpy(h, parts.data(), 48); size_t t = 48; for (int i = 3; i < 9; i++) t += size_t(h[i]) * 8; std::map<std::string, int> no; const char* s = (const char*)parts.data() + t; for (int i = 0; i < h[2]; i++) { no[s] = i; s += strlen(s) + 1; } PARTNO = no.at("x_smoke");
    const double* q = designs_stockAll() + 2; for (int i = 0; i < k; i++) q += 1 + int(*q) * 16; const int n = int(*q++); std::vector<double> v = { double(n + 1), 0 };
    for (int i = 0; i <= n; i++) { const double* p = q + (i < n ? i : 0) * 16; const char* id = i < n ? (const char*)(uintptr_t)p[0] : "x_smoke"; const bool power = p[14] == p[14], burn = p[15] == p[15]; const auto one = [](double x) { return x == x ? x : 1; }; const double o[16] = { double(no.at(id)), double((p[8] != 0) | (i < n && power ? 2 : 0) | (i < n && burn ? 4 : 0)), p[9], i < n ? p[10] : 0, p[1], p[2] + 0, p[3], p[4], p[5], p[6], p[7], one(p[11]), one(p[12]), one(p[13]), power ? p[14] : 0, burn ? p[15] : 0 }; v.insert(v.end(), o, o + 16); }
    OWN = v; G.P.say(LOAD, v, "{\"name\":\"Test Bird\"}"); G.fly(0.1); return n + 1;
}
// the hangar: a vehicle touched, put onto, moved, cut, whatever it is
extern "C" { struct Yard; Yard* game_hgOf(void*); const double* game_hgAt(Yard*, int); int game_hgAsk(Yard*, int, double*); const int32_t* game_hgState(Yard*); double p_clock(); }
struct Bench_ {
    Game& G; Yard* Y; const double W = 1280, H = 800; explicit Bench_(Game& g) : G(g), Y(game_hgOf(g.B)) {}
    int parts() const { return game_hgState(Y)[1]; } int chosen() const { return game_hgState(Y)[2]; }
    // where a place in the design is on the picture; false: behind it
    bool at(const double* p, double& x, double& y) const {
        double how[6] = {}; game_hgAsk(Y, 2, how); double v[3] = { p[0], p[1], p[2] }; if (how[1] != 0) { v[1] = -p[2]; v[2] = p[1]; } v[1] += how[0]; const double *o = game_hgAt(Y, 1), *q = o + 3; double d[3]; for (int k = 0; k < 3; k++) d[k] = v[k] - o[k];
        const double qx = -q[0], qy = -q[1], qz = -q[2], w = q[3], tx = 2 * (qy * d[2] - qz * d[1]), ty = 2 * (qz * d[0] - qx * d[2]), tz = 2 * (qx * d[1] - qy * d[0]), a = d[0] + w * tx + qy * tz - qz * ty, b = d[1] + w * ty + qz * tx - qx * tz, c = d[2] + w * tz + qx * ty - qy * tx; if (c > -0.1) return false; const double f = 1 / tan(22.5 * M_PI / 180); x = (a / -c * f / (W / H) + 1) / 2 * W; y = (1 - b / -c * f) / 2 * H; return true; }
    void tap(double x, double y) { G.P.say(POINT, { 0, 1, x, y, W, H, -1, 0 }, ""); G.frame(); G.P.say(POINT, { 2, 1, x, y, W, H, -1, 0 }, ""); G.fly(0.05); }
};
static void hangar(Game& G, const Bytes& parts, int& bad_) {
    Bench_ T(G); const YardSays& S = yardSays(); int built = S.built; const int n = own(G, parts, 0); ok(S.built == built + 1 && S.why.empty() && T.parts() == n && S.crew > 0, "the vehicle on the bench is built, " + std::to_string(S.crew) + " aboard " + S.why); const double* o = game_hgAt(T.Y, 1); ok(o[17] > 1 && o[17] < 30, "the camera has it all: a ball " + std::to_string(o[17]) + " m round");
    const double* P = designs_stockAll() + 3; double x, y; int hit = -1; for (int k = 0; k < n - 1 && hit < 1; k++) if (T.at(P + k * 16 + 1, x, y)) { T.tap(x, y); hit = T.chosen(); } ok(hit >= 0 && hit < n && o[37] == 1, "a part touched is chosen, part " + std::to_string(hit) + ", with a box round it"); T.tap(3, 3); ok(T.chosen() < 0, "beside it: none");
    built = S.built; G.P.say(PUT, { double(PARTNO) }, ""); G.fly(0.1); T.tap(3, 3); ok(T.parts() == n, "a new part put beside it: nothing"); T.tap(x, y); ok(T.parts() > n && S.built > built && T.chosen() >= n, "put on where it was touched: " + std::to_string(T.parts() - n) + " more"); const int all = T.parts();
    built = S.built; const int moves = S.moves; G.P.say(HOLD, { 1 }, ""); for (int k = 0; k < 20; k++) { G.P.say(NUDGE, { 1, 1, 1, double(k == 0), k * 0.05, 1 }, ""); G.frame(); } ok(S.moves > moves && !S.moved.empty() && S.moved.begin()->second[7] > 0.05, "held up, it moves as it was built: " + std::to_string(S.moves - moves) + " steps"); G.P.say(HOLD, { 0 }, ""); G.frame(); usleep(350000); G.frame(); /* (it waits by the real clock) */ ok(S.built > built && S.moved.empty() && S.crew > 0, "let go, all of it is built again: " + std::to_string(S.built - built) + ", " + std::to_string(S.moved.size()) + ", " + std::to_string(S.crew) + S.why);
    G.P.say(CUT, {}, ""); G.fly(0.1); ok(T.parts() == n, "and taken off again"); G.P.say(UNDO, {}, ""); G.fly(0.1); ok(T.parts() == all, "a step back: there again"); G.fly(0.6);
    int none = 0, k0 = 0; for (int k = 0; k < 15; k++) { const double* q = designs_stockAll() + 2; for (int i = 0; i < k; i++) q += 1 + int(*q) * 16; const std::vector<double> d(q + 1, q + 1 + int(*q) * 16); own(G, parts, k); G.fly(0.4); int hits = 0; const int m = int(d.size() / 16); for (int i = 0; i < m && hits < 3; i++) if (T.at(&d[size_t(i) * 16 + 1], x, y)) { T.tap(x, y); hits += T.chosen() >= 0; } if (hits < 2 || !S.why.empty()) { none++; printf("  design %d: %d hits of %d, %s\n", k, hits, m, S.why.c_str()); } k0 += hits; }
    ok(!none, "every stock vehicle can be touched"); (void)bad_;
}
// where a car, a boat or a helicopter can start (src/page/flightSetup.js's choices): put there, whole and at rest, and the page told which it is
static void starts(Game& G) {
    struct Way { const char *place, *how, *what, *says; int stock; }; enum { BUGGY = 10, HELI = 9, BOAT = 18 }; const char *PARK = "\"start\":\"park\"", *ROAD = "\"start\":\"road\"", *JUMP = "DAREDEVIL CANYON JUMP!", *HARBOUR = "\"site\":\"the marina\"", *WET = "\"start\":\"waterpark\"", *OPEN = "\"start\":\"water\"";
    static const Way L[] = { { "islands", "\"landStart\":\"park\"", "at the stunt park", PARK, BUGGY }, { "islands", "\"landStart\":\"road\"", "on the road", ROAD, BUGGY }, { "islands", "\"boatStart\":\"marina\"", "at the marina", HARBOUR, BOAT }, { "islands", "\"boatStart\":\"waterpark\"", "at the water park", WET, BOAT }, { "islands", "\"boatStart\":\"water\"", "out on the water", OPEN, BOAT },
        { "canyon", "\"landStart\":\"evel\"", "at the canyon jump", JUMP, BUGGY }, { "canyon", "\"landStart\":\"park\"", "at the stunt park", PARK, BUGGY }, { "canyon", "\"landStart\":\"road\"", "on the road", ROAD, BUGGY }, { "canyon", "\"boatStart\":\"marina\"", "at the landing", "\"site\":\"the river landing\"", BOAT }, { "canyon", "\"boatStart\":\"water\"", "out on the river", OPEN, BOAT },
        { "lauterbrunnen", "\"landStart\":\"park\"", "at the stunt park", PARK, BUGGY }, { "lauterbrunnen", "\"landStart\":\"road\"", "on the road", ROAD, BUGGY }, { "lauterbrunnen", "\"boatStart\":\"marina\"", "at the marina", HARBOUR, BOAT }, { "lauterbrunnen", "\"boatStart\":\"waterpark\"", "at the water park", WET, BOAT },
        { "nyc", "\"landStart\":\"park\"", "at the stunt park", PARK, BUGGY }, { "nyc", "\"landStart\":\"road\"", "on the road", ROAD, BUGGY }, { "nyc", "\"boatStart\":\"marina\"", "at the marina", HARBOUR, BOAT }, { "nyc", "\"boatStart\":\"waterpark\"", "at the water park", WET, BOAT }, { "nyc", "\"start\":\"runway\"", "on the helipad", "\"start\":\"helipad\"", HELI } };
    for (const Way& w : L) {
        G.P.say(END, {}, ""); G.fly(0.1); char c[300]; snprintf(c, sizeof c, "{\"location\":\"%s\",\"mode\":\"free\",%s,\"stock\":%d}", w.place, w.how, w.stock); if (!G.up(c)) continue; std::string began; for (auto& t : G.told) if (t.rfind("5 ", 0) == 0) began = t; const std::string a = runSays(); double p[3], q[3]; sscanf(a.c_str() + a.find("\"at\":["), "\"at\":[%lf,%lf,%lf", p, p + 1, p + 2); G.fly(2); const std::string b = runSays(); sscanf(b.c_str() + b.find("\"at\":["), "\"at\":[%lf,%lf,%lf", q, q + 1, q + 2);
        const double moved = hypot(q[0] - p[0], q[2] - p[2]), fell = p[1] - q[1]; char t[300]; snprintf(t, sizeof t, "%s, %s: at %.1f, %.1f, %.1f; in 2 s %.2f m along, %.2f m down", w.place, w.what, q[0], q[1], q[2], moved, fell); ok(began.find(w.says) != std::string::npos && !G.num("dead") && !G.num("wrecked") && (w.stock == BOAT || G.num("ground") == 1) && moved < (w.stock == BOAT ? 4 : 0.5) && fabs(fell) < 0.5, t); if (began.find(w.says) == std::string::npos) printf("  the page is told: %s\n", began.substr(0, 260).c_str());
    }
}
// out of it, about on foot, and in again: a plane at its runway, a car at the park, a helicopter on its roof; a boat out on the water has nowhere to step to
static void afoot(Game& G) {
    struct Way { const char *cfg, *what; bool any; }; static const Way L[] = { { "{\"location\":\"islands\",\"start\":\"runway\",\"stock\":0}", "a plane at the runway", true }, { "{\"location\":\"islands\",\"landStart\":\"park\",\"stock\":10}", "a car at the stunt park", true }, { "{\"location\":\"nyc\",\"start\":\"runway\",\"stock\":9}", "a helicopter on the roof", true }, { "{\"location\":\"islands\",\"boatStart\":\"water\",\"stock\":18}", "a boat on open water", false } };
    const auto who = [&](double* w) { const std::string m = runMore(); const size_t i = m.find("\"foot\":["); return sscanf(m.c_str() + i, "\"foot\":[%lf,%lf,%lf,%lf,%lf,%lf", w, w + 1, w + 2, w + 3, w + 4, w + 5) == 6 && w[1] != 0; }; const auto press = [&](int k) { G.key(k, true); G.frame(); G.key(k, false); G.frame(); usleep(260000); G.fly(0.2); }; /* (the screen goes black for 200 ms, by the real clock) */
    for (const Way& w : L) {
        G.P.say(END, {}, ""); G.fly(0.1); if (!G.up(w.cfg)) continue; G.fly(2); double a[6] = {}, b[6] = {}; press(K_X); const bool out = who(a); if (!w.any) { ok(!out && G.heard("11"), std::string(w.what) + ": no getting out, and why is said"); continue; } if (!out) { ok(false, std::string(w.what) + ": out of it"); for (auto& t : G.told) puts(t.substr(0, 120).c_str()); continue; }
        const double* e = G.r->eye; const double off = e ? hypot(e[0] - a[0], hypot(e[1] - a[1], e[2] - a[2])) : 0; /* (away from it, wherever that is) */ int way = K_UP; for (const int k : { 0, 1, 2, 3 }) { who(a); way = k; G.key(k, true); G.fly(1); G.key(k, false); G.fly(0.3); who(b); if (hypot(b[0] - a[0], b[2] - a[2]) > 1) break; } const double went = hypot(b[0] - a[0], b[2] - a[2]); ok(b[4] > 0.8 && went > 0.5 && fabs(b[1] - a[1]) < 1 && off > 1 && off < 14, std::string(w.what) + ": out of it, " + std::to_string(went) + " m on foot, the camera " + std::to_string(off) + " m behind");
        way ^= 1; G.key(way, true); G.fly(1); G.key(way, false); G.fly(0.5); press(K_X); ok(!who(b) && !G.num("dead"), "  and in again"); const double m = G.num("mass"); G.key(K_R, false); ok(m > 50, "  the vehicle as it was");
    }
}
// others in a session: two made-up players, who are nobody's page: what each says, as src/net.js passes it on, and what ours has for them
static void online(Game& G, const Bytes& parts) {
    enum { JOIN = 4 << 8 | 1, LEFT, RESET, STATE, BROKE, AGAIN, BLDG, DESIGN }; const int n = own(G, parts, 0); std::vector<double> plane(OWN.begin() + 2, OWN.end()); own(G, parts, 10); std::vector<double> car(OWN.begin() + 2, OWN.end()); own(G, parts, 0);
    float& on = G.P.set[size_t(G.P.onTakes)]; on = 1; const auto rides = [&](double id, const std::vector<double>& p, const char* livery) { std::vector<double> v = { id, 0, 0 }; v.insert(v.end(), p.begin(), p.end()); G.P.say(DESIGN, v, livery); };
    const auto says = [&](double id, double x, double y, double z, double vz, double flags) { const double t = p_clock(); G.P.say(STATE, { t, id, t, x, y, z, 0, 0, 0, 1, 0, 0, vz, 0.7, 0, 0, 0, 0, flags }, ""); };
    const auto of = [&](double id, double* o) { const std::string m = runMore(); size_t i = m.find("\"others\":["); char k[20]; snprintf(k, sizeof k, "[%g,", id); i = m.find(k, i + 9); return i != std::string::npos && sscanf(m.c_str() + i, "[%lf,%lf,%lf,%lf,%lf,%lf,%lf", o, o + 1, o + 2, o + 3, o + 4, o + 5, o + 6) == 7; };
    G.P.say(END, {}, ""); G.fly(0.1); G.told.clear(); G.P.say(JOIN, { 7 }, ""); G.P.say(JOIN, { 9, 1 }, ""); rides(7, plane, "swiss"); rides(9, car, ""); G.fly(0.1); double x0 = 0; { says(7, x0, 20, 0, 0, 1); says(9, 30, 20, 0, 0, 1); }
    ok(G.up("{\"location\":\"islands\",\"start\":\"runway\",\"online\":true}"), "a flight in a session"); G.fly(1); double a[7] = {}, b[7] = {}; for (int k = 0; k < 90; k++) { const double z = -200 - k * 2; says(7, 40, 60, z, -120, 3); says(9, 60, 5, -100, 0, 0); G.frame(); usleep(16000); }
    const bool there = of(7, a) && of(9, b); printf("  7: %g %g %g off %g seen %g; 9: %g %g %g off %g seen %g\n", a[1], a[2], a[3], a[4], a[5], b[1], b[2], b[3], b[4], b[5]);
    ok(there && a[5] == 1 && b[5] == 1 && ab(a[1] - 40) < 1 && a[3] < -300 && a[3] > -379 && ab(b[3] + 100) < 1, "two others, each where they say they are, a little behind"); ok(b[4] >= 1 && a[4] == 0, "one had lost a part before we met: it is off, and nothing said of it"); ok(!G.heard("net4"), "nobody has been said to do anything");
    int mine = 0; for (auto& t : G.told) mine += t.rfind("net1", 0) == 0; ok(mine > 10 && mine < 60, "ours is told to the others: " + std::to_string(mine) + " times in 2.5 s"); G.P.say(BROKE, { 7, 3 }, ""); G.fly(0.2); of(7, a); ok(a[4] >= 1 && G.heard("net4"), "a part of theirs breaks, and it is said: " + std::to_string(int(a[4])) + " off"); ok(!G.heard("log2"), "and it isn't noted as ours");
    G.P.say(AGAIN, { 7 }, ""); G.fly(0.1); of(7, a); ok(a[4] == 0, "whole again"); G.P.say(BROKE, { 7, 0 }, ""); G.fly(0.2); of(7, a); ok(a[6] == 1 || a[4] >= 1, "their body gone: " + std::to_string(int(a[4])) + " parts off"); G.P.say(STATE, { 1, 7, NAN, 0, 0 }, ""); G.P.say(DESIGN, { 8, 0, 0, 1e9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 }, ""); G.P.say(JOIN, { 8 }, ""); G.P.say(DESIGN, { 8, 0, 0, 1e9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 }, "nonsense"); G.fly(0.2); ok(!of(8, b) && G.r->state == 2, "a design of no known part is nobody's vehicle, and the flight goes on");
    G.P.say(LEFT, { 7 }, ""); G.fly(0.1); ok(!of(7, a) && of(9, b), "one leaves"); G.P.say(RESTART, {}, ""); G.fly(0.1); ok(G.comes() && (G.fly(0.3), of(9, b)), "begun again: the other is still there"); G.P.say(END, {}, ""); G.fly(0.1); ok(!of(9, b), "the hangar: nobody"); G.P.say(RESET, {}, ""); on = 0; G.told.clear(); G.fly(0.1); (void)n;
}
// the wind tunnel: the design on the bench blown at, in the numbers the page shows
static void tunnel(Game& G, const Bytes& parts) {
    enum { TUNNEL = 9, OP = 7 << 8 | 1, SLIDE = 2, SWEEP = 7, PIVOT = 9 }; double w[6] = {}; const auto now = [&] { const std::string m = runMore(); const size_t i = m.find("\"wind\":["); return i != std::string::npos && sscanf(m.c_str() + i, "\"wind\":[%lf,%lf,%lf,%lf,%lf,%lf", w, w + 1, w + 2, w + 3, w + 4, w + 5) == 6; };
    G.P.say(END, {}, ""); G.fly(0.1); own(G, parts, 0); G.told.clear(); G.P.say(TUNNEL, { 1 }, ""); G.fly(1); usleep(200000); G.fly(0.5); const bool in = now(); printf("  %g m/s, %g deg: lift %g kg, drag %g kg, stalls at %g, %g lines\n", w[0], w[1], w[2], w[3], w[4], w[5]); ok(in && G.r->state == 3 && w[2] > 0 && w[3] > 0 && w[4] > 5 && w[4] < 35 && w[5] > 5, "in the wind tunnel: lift, drag, where it stalls, and smoke"); const double L = w[2], stalls = w[4], V0 = w[0];
    G.P.say(OP, { SLIDE, 0, 600 }, ""); G.fly(0.5); now(); const double V = w[0], k2 = V * V / V0 / V0; ok(V > V0 * 2 && ab(w[2] / L / k2 - 1) < 0.05, "blown harder, at " + std::to_string(V) + " m/s: " + std::to_string(w[2] / L) + " times the lift"); G.P.say(OP, { SWEEP }, ""); double top = 0; for (int k = 0; k < 80; k++) { G.fly(0.1); now(); top = std::max(top, w[1]); } ok(top > stalls && top <= 35, "swept to " + std::to_string(top) + " degrees, past its stall at " + std::to_string(stalls));
    G.P.say(TUNNEL, { 0 }, ""); G.fly(0.1); ok(!now() && G.r->state == 0, "and out: the hangar"); G.P.say(LOAD, { 0, 0 }, "{}"); G.fly(0.1); G.P.say(TUNNEL, { 1 }, ""); G.fly(0.2); ok(G.r->state == 0 && G.heard("12"), "with nothing on the bench it is refused, and why is said"); own(G, parts, 0); G.told.clear();
}
extern "C" { void game_wmNear(OnePlace*, const double* cam); void game_squareAsk(const double*, int, double*); }
// New York's streets in Midtown, brought in by the World alone: its files asked for and opened as the camera nears, a road under a wheel set down on 7th Avenue at 42nd (a square's own kinds: kern/squares.h)
static void streets(Game& G) {
    const double cam[5] = { -6582, 60, 6643, 0, 0 }; double o[7] = {}; o[1] = -1; int roads = 0, walks = 0, n = 0;
    for (int k = 0; k < 4000; k++) { game_wmNear(G.r->home, cam); G.next1(); game_worldIn(G.r->home); const double p[3] = { cam[0], __builtin_nan(""), cam[2] }; game_squareAsk(p, 1, o); game_worldIn(nullptr); if (o[1] >= 0) break; std::this_thread::sleep_for(std::chrono::milliseconds(1)); }
    game_worldIn(G.r->home); for (double x = -60; x <= 60; x += 4) for (double z = -60; z <= 60; z += 4) { const double p[3] = { cam[0] + x, __builtin_nan(""), cam[2] + z }; o[1] = -1; game_squareAsk(p, 1, o); n += o[1] >= 0; roads += o[1] == 1 || o[1] == 12 || o[1] == 13; walks += o[1] == 2 || o[1] == 3; } game_worldIn(nullptr);
    ok(n == 31 * 31 && roads > 100 && walks > 50, "New York: Midtown's squares are in, all of 120 m of it land (" + std::to_string(n) + "), " + std::to_string(roads) + " of its spots road, " + std::to_string(walks) + " pavement");
}
extern "C" { int game_hiAt(double x, double y, double z, int trees); int game_hiWalls(double x, double z, double r, int f); }
// and its buildings, by the World's own jobs on its own threads: what a point 12 m up over 400 m of Midtown is in, walls by the pavements, a building of several boxes
static void buildings(Game& G) {
    const double cam[5] = { -6582, 60, 6643, 0, 0 }; int in = 0, was = -1, still = 0; double o[7] = {};
    const auto count = [&] { game_worldIn(G.r->home); int n = 0; for (double x = -200; x <= 200; x += 10) for (double z = -200; z <= 200; z += 10) { const double p[3] = { cam[0] + x, __builtin_nan(""), cam[2] + z }; game_squareAsk(p, 1, o); n += game_hiAt(p[0], o[0] + 12, p[2], 0) == 3; } game_worldIn(nullptr); return n; };
    for (int k = 0; k < 20000 && still < 40; k++) { game_wmNear(G.r->home, cam); G.next1(); if (k % 25 == 24) { in = count(); still = in > 100 && in == was ? still + 1 : 0; was = in; } std::this_thread::sleep_for(std::chrono::milliseconds(1)); }
    game_worldIn(G.r->home); int walls = 0, own = 0; for (double x = -200; x <= 200; x += 40) for (double z = -200; z <= 200; z += 40) { const int n = game_hiWalls(cam[0] + x, cam[2] + z, 40, 0); walls += n > 0; own += n; } game_worldIn(nullptr);
    ok(in > 500 && in < 1500 && walls > 110, "New York: Midtown's buildings are in: " + std::to_string(in) + " of 1681 points 12 m up are inside one, " + std::to_string(walls) + " of 121 places with a wall within 40 m (" + std::to_string(own) + " in all)");
}
extern "C" const double* game_cvSay();
// all that is near a camera comes in, over the streets and from 500 m up: nothing is left waiting (kern/cityShown.h cvSay)
static void settles(Game& G) {
    static const double AT[][5] = { { -6582, 17, 6643, 0.48, -0.87 }, { -7800, 520, 8600, 0.5, -0.86 }, { -6530, 70, 15690, -0.95, 0.31 }, { -4225, 95, 12610, -0.19, -0.98 } };
    for (const auto& cam : AT) {
        double o[9]; int k = 0, still = 0; for (; k < 20000 && still < 20; k++) { game_wmNear(G.r->home, cam); G.next1(); game_worldIn(G.r->home); memcpy(o, game_cvSay(), sizeof o); game_worldIn(nullptr); still = k > 200 && o[2] == o[5] ? still + 1 : 0; /* (the meshes made wait for a renderer: there is none here) */ std::this_thread::sleep_for(std::chrono::milliseconds(1)); }
        char t[300]; snprintf(t, sizeof t, "New York from %.0f, %.0f, %.0f: all that is near is in after %d frames; waiting: %g low tiles, %g jobs, %g tall groups, %g squares", cam[0], cam[1], cam[2], k, o[4], o[6], o[7], o[8]); ok(still >= 20, t);
    }
}
extern "C" int game_worldCount(); // (with no World: 1, where the places' own data is, the session's)
// how smoothly it draws, as the statistics are told: a look at the hangar once something is done there, one at a flight's start, one a minute on; and the two settings
static void smooth(Game& G) {
    const double d[5] = { 9, 6, 120, 90000, 1 }; const auto run = [&](double s) { for (int k = 0; k < s * 60; k++) { runDrew(d, 0); G.frame(); } }; const auto had = [&](const char* s, const char* part) { int n = 0; for (auto& t : G.told) n += t.rfind(s, 0) == 0 && t.find(part) != std::string::npos; return n; };
    run(0.5); G.told.clear(); run(11); ok(!had("16 hangar_perf", ""), "the hangar: nothing done, nothing measured"); const char* page = "{\"trigger\":\"pointerdown\",\"quality\":\"low\"}"; G.P.say(POKE, {}, page); run(2); G.P.say(BUILD, { 1 }, ""); run(9);
    std::string t; for (auto& s : G.told) if (s.rfind("16 hangar_perf", 0) == 0) t = s; printf("  %s\n", t.c_str()); ok(had("16 hangar_perf", "\"trigger\":\"pointerdown\"") == 1 && had("16 hangar_perf", "\"complete\":true") == 1 && had("16 hangar_perf", "\"js_p50\":9,\"render_p50\":6") == 1 && had("16 hangar_perf", "\"calls_p50\":120,\"tris_k_p50\":90") == 1 && had("16 hangar_perf", "\"rebuild_full_n\":1,") == 1 && had("16 hangar_perf", "\"edit_frames\":1,") == 1, "10 s of it once it's touched, a build in it: hangar_perf");
    for (int k = 0; k < 3; k++) { G.P.say(POKE, {}, page); run(10.5); } ok(had("16 hangar_perf", "") == 2, "twice a visit, no more: " + std::to_string(had("16 hangar_perf", "")));
    ok(G.up("{\"location\":\"islands\",\"start\":\"air\",\"stock\":0}"), "a flight, measured"); G.told.clear(); run(5); G.P.say(PAUSE, { 1 }, ""); run(8); G.P.say(PAUSE, { 0 }, ""); ok(!had("log7", ""), "paused, its time doesn't count"); run(6); t.clear(); for (auto& s : G.told) if (s.rfind("log7", 0) == 0) t = s; printf("  %s\n", t.c_str());
    ok(had("log7", "\"window\":\"start\"") == 1 && had("log7", "\"complete\":true") == 1 && had("log7", "\"location\":\"islands\"") == 1 && had("log7", "\"calls_p50\":120") == 1 && had("log7", "\"js_p50\":9,\"render_p50\":6") == 1 && had("log7", "\"stream_p50\":null") == 1, "its first 10 s: flight_perf, what isn't measured left empty"); run(4); G.P.say(RESTART, {}, ""); G.fly(0.1); G.comes(); run(2); G.P.say(END, {}, ""); G.fly(0.2); ok(had("log7", "\"complete\":false") == 1, "left after 2 s: what there was of it");
    float* s = &G.P.set[size_t(G.P.runTakes)]; ok(G.r->smooth && G.r->far, "smooth edges and the far land, as the page has it"); s[8] = 0; G.fly(0.05); ok(!runSmooth() && G.r->far, "edges not smoothed"); s[8] = 1; s[9] = 0; G.fly(0.05); ok(runSmooth() && !G.r->far, "nothing far"); s[9] = 1; G.fly(0.05);
}
static int check(const Bytes& parts) {
    Game G(parts, 0); ok(!G.up("{\"location\":\"islands\",\"start\":\"runway\"}", false) && G.heard("4 "), "nothing on the hangar's bench: no flight, and the page is told why"); runClear(); G.told.clear();
    const std::string A = "\"about\":{\"plane\":\"Test \\\"Bird\\\"\",\"kind\":\"plane\"}", W = A + ",\"location\":\"islands\",\"time\":10,\"weather\":\"clear\",\"moon\":\"full\",\"realism\":\"pilot\"";
    G.up(("{" + W + ",\"stock\":0}").c_str()); const double plain = G.num("mass"); G.P.say(END, {}, ""); G.fly(0.1); G.told.clear(); const int np = own(G, parts, 0);
    ok(G.up(("{" + W + ",\"mode\":\"free\",\"start\":\"runway\"}").c_str()), "a flight over the islands is there"); ok(G.num("parts") == np && G.num("mass") > plain + 10, "what flies is the design from the hangar: " + std::to_string(np) + " parts, " + std::to_string(int(G.num("mass"))) + " kg, not the stock one's " + std::to_string(int(plain)));
    const char* const T = "\"track\":{\"location\":\"islands\",\"realism\":\"pilot\",\"mode\":\"free\",\"start\":\"runway\",\"time_of_day\":10,\"weather\":\"clear\",\"online\":false,\"engine\":true,\"plane\":\"Test \\\"Bird\\\"\",\"kind\":\"plane\"}"; ok(G.said("5 ", T) && G.said("5 ", "\"rwy\":\"") && G.said("16 flight_ready", "\"ready_via\":\"loaded\""), "the page is told what it needs for flight_start and the start message; flight_ready comes"); const double y0 = G.high(); G.fly(1); ok(G.num("ground") == 1 && ab(G.high() - y0) < 0.5, "it stands on the runway"); ok(G.heard("1 islands") && G.heard("5 {\"kind\":\"plane\"") && G.heard("3"), "the page is told: loading, begun, ready");
    G.key(K_R, true); double t = 0; for (; t < 40 && G.num("speed") < 32; t += 0.5) G.fly(0.5); ok(G.num("speed") >= 32 && G.num("throttle") == 1, "held throttle: it runs up to 32 m/s"); G.key(K_DOWN, true); G.fly(1.2); G.key(K_DOWN, false); G.fly(6); ok(G.high() > y0 + 10 && G.num("ground") == 0, "pulled up, it climbs: " + std::to_string(G.high() - y0) + " m over the runway after 7 s");
    const std::string e = runSays(); G.key(K_C, true); G.key(K_C, false); G.fly(0.2); ok(G.heard("13") || G.heard("12"), "the camera's button: another view, and its name"); G.P.say(PAUSE, { 1 }, ""); G.fly(0.2); const double s = G.num("steps"); G.fly(1); ok(G.num("steps") == s && G.num("why") == 1 && G.heard("7"), "paused, nothing moves"); G.P.say(PAUSE, { 0 }, ""); G.fly(0.5); ok(G.num("steps") > s, "and on again");
    // (from the air, 100 m up and more: a dive from the 20 m it had climbed to can be a soft hit, which breaks it and leaves it flying)
    G.key(K_R, false); G.P.say(END, {}, ""); G.fly(0.2); ok(G.up(("{" + W + ",\"mode\":\"free\",\"start\":\"air\"}").c_str()) && G.high() > y0 + 100, "begun in the air, " + std::to_string(int(G.high() - y0)) + " m up"); G.told.clear(); /* (with full power: gliding, it mushes down at 24 m/s, which a belly on water can take) */ G.key(K_R, true); G.key(K_UP, true); double fast = 0, low = 1e9; for (t = 0; t < 60 && !G.num("over"); t += 0.1) { G.fly(0.1); if (G.num("ground") == 1) { G.key(K_R, false); G.key(K_F, true); } /* (an engine still on would drive what is left of it about: that is no end) */ fast = std::max(fast, G.num("speed")); low = std::min(low, G.high() - y0); } G.key(K_UP, false); G.key(K_F, false); G.fly(0.5); ok(G.num("over") == 1 && G.heard("9"), "nose down into the ground: it's over, and the page is told"); if (G.num("over") != 1 || !G.heard("9")) printf("  after %.0f s, %.1f m/s at most, %.1f m at the lowest: %s\n", t, fast, low, runSays().c_str());
    const double n = G.num("flights"); G.P.say(RESTART, {}, ""); G.fly(0.1); ok(G.comes() && G.num("flights") == n + 1 && G.num("dead") == 0 && G.num("wrecked") == 0 && G.high() > y0 + 100, "again: whole, in the air"); G.fly(1); ok(G.said("log1 ", "\"exit\":\"restart\",\"end_title\":\"") && G.said("log1 ", "\"plane\":\"Test \\\"Bird\\\"\"") && G.said("log2 ", "\"part_ids\":[") && !G.said("log1 ", "\"exit\":\"hangar\""), "flight_end and part_lost are told, each once");
    G.P.say(END, {}, ""); G.fly(0.2); ok(G.said("log1 ", "\"exit\":\"hangar\""), "flight_end, left for the hangar"); ok(G.r->state == 0 && !G.r->home && game_worldCount() == 1, "back to the hangar: no World is left behind");
    if (getenv("CITY")) { G.P.say(END, {}, ""); G.fly(0.1); if (G.up("{\"location\":\"nyc\",\"start\":\"air\",\"stock\":0}")) { streets(G); buildings(G); settles(G); } printf("%d failed\n", bad); return bad != 0; } hangar(G, parts, bad); tunnel(G, parts); online(G, parts); smooth(G); if (getenv("ONLY")) { starts(G); afoot(G); printf("%d failed\n", bad); return bad != 0; }
    // every start there is a design for, every tier: it is there, and flies on for 3 s
    int bads = 0; for (int k = 0; k < 15; k++) for (const char* how : { "runway", "air" }) { char c[300]; snprintf(c, sizeof c, "{%s,\"mode\":\"%s\",\"start\":\"%s\",\"stock\":%d}", W.c_str(), k % 3 == 1 ? "rings" : k % 3 == 2 && k != 14 ? "landing" : "free", how, k); if (!G.up(c)) { bads++; printf("  design %d, %s\n", k, how); } std::string kind; for (auto& t : G.told) if (t.rfind("5 ", 0) == 0) kind = t.substr(2, 13); /* (a car begins on the ground whatever is asked) */ if (how[0] == 'a' && k % 3 != 2 && kind != "{\"kind\":\"car\"") { G.fly(0.5); if (G.num("ground") || G.num("dead") || G.high() < y0 + 60) { bads++; printf("  design %d begun in the air: %.0f m over the runway\n", k, G.high() - y0); } } G.fly(3); if (!(G.num("mass") > 50) || G.num("speed") != G.num("speed") || G.num("steps") < 60 || !(G.high() > -100)) { bads++; printf("  design %d, %s: %s\n", k, how, runSays().c_str()); } G.P.say(END, {}, ""); G.fly(0.1); } ok(!bads, "all fifteen stock designs, on the runway, in the air, through rings and in to land");
    { Game* g = &G; const float t = 4; g->P.set[size_t(g->P.runTakes)] = t; g->fly(0.1); ok(g->up(("{" + W + ",\"stock\":0,\"start\":\"air\"}").c_str()) && g->num("tier") == 3, "at Ultra too"); g->fly(1); }
    for (const char* place : { "islands", "canyon", "lauterbrunnen", "nyc" }) { G.P.say(END, {}, ""); G.fly(0.1); const bool up = G.up((std::string("{\"location\":\"") + place + "\",\"start\":\"runway\"}").c_str()); const int n = up ? holes(*G.r) : -1; G.fly(1); ok(n == 0 && G.num("ground") == 1 && !G.num("dead"), std::string("over ") + place + ": stood on the runway, all of its ground a height (" + std::to_string(n) + " that are none)"); const std::string t = up ? stands(*G.r) : ""; ok(t.find("airport trees") == 0 && (t.find("tiles") != t.npos || !strcmp(place, "nyc")), std::string("there to be seen over ") + place + ": " + t); }
    streets(G); buildings(G); settles(G);
    starts(G); afoot(G);
    printf("%d failed\n", bad); return bad != 0;
}
int main(int argc, char** argv) {
    runDice(getenv("DICE") ? uint32_t(atoi(getenv("DICE"))) : 1);
    if (argc < 3) return 2; Bytes parts; if (!readAll(argv[1], parts)) return 2; static Bytes made[2]; { const std::string d(argv[1], strlen(argv[1]) - strlen("parts.bin")); if (!readAll((d + "vehicles.bin").c_str(), made[0]) || !readAll((d + "models.bin").c_str(), made[1])) return 2; if (const std::string s = figOpen(made[0].data(), made[0].size(), made[1].data(), made[1].size()); !s.empty()) { puts(s.c_str()); return 2; } } hookStops = [](const char* why) { printf("STOPPED: %s\n", why); fflush(stdout); }; if (!strcmp(argv[2], "check")) return check(parts); if (argc < 5) return 2;
    Game G(parts, atoi(argv[2])); if (!G.up(argv[3])) return 1; for (int k = 0; k < atoi(argv[4]); k++) { puts(runSays().c_str()); G.fly(1); } for (auto& s : G.told) printf("  the page heard %s\n", s.c_str()); return 0;
}

// The app's run (run.cpp) on a Mac, nothing drawn: the page's part said over the border as src/link.js says it, the places' files read from this checkout. run_test.sh builds and runs it.
//   run_test PARTS.bin PLACE[:TIER] '{the flight's words}' SECONDS [THROTTLE]: a flight begun, stepped 60 times a second (as fast as it goes), its state said every second
#include "run.h"
#include "frame.h"
#include "hooks.h"
#include "placeHost.h"
#include "skygfx.h"
#include "store.h"
#include <fstream>
#include <iterator>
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
        while (at < m) { int32_t r[6]; memcpy(r, p + at, 24); if (r[0] == read + 1) { read = r[0]; std::string t((const char*)p + at + 32 + r[4] * 8, size_t(r[5])); if ((r[1] & 0xffff) >> 8 == 0 && (r[1] & 255) != 16) heard.push_back(std::to_string(r[1] & 255) + (r[5] ? " " + t : "")); } at += 32 + size_t(r[4]) * 8 + size_t((r[5] + 7) & ~7); }
    }
    int shows[16] = {};
    static int many(const std::string& s) { int n = 0; for (size_t i = 0; i < s.size();) { const size_t e = s.find(' ', i); const std::string w = s.substr(i, e == std::string::npos ? e : e - i); if (!w.empty()) { const size_t c = w.find(':'); n += c == std::string::npos ? 1 : atoi(w.c_str() + c + 1); } if (e == std::string::npos) break; i = e + 1; } return n; }
    void names(const std::string& s) { for (size_t i = 0; i < s.size();) { const size_t e = s.find('\n', i); if (e == std::string::npos) break; const std::string l = s.substr(i, e - i); i = e + 1; std::vector<std::string> c; for (size_t a = 0;;) { const size_t q = l.find('|', a); c.push_back(l.substr(a, q == std::string::npos ? q : q - a)); if (q == std::string::npos) break; a = q + 1; } if (c.size() < 5) continue; const int no_ = atoi(c[0].c_str() + c[0].find(' ')); shows[no_] = many(c[1]); if (no_ == 0) runTakes = takes; takes += many(c[3]); if (no_ == 1) axes(c[3]); } set.assign(size_t(takes), 0); }
    int runTakes = 0, inputAt = 0; std::string inputNames; void axes(const std::string& s) { inputAt = takes - many(s); inputNames = s; }
    void give(const char* name, float v) { size_t i = 0; int k = inputAt; while (i < inputNames.size()) { size_t e = inputNames.find(' ', i); if (e == std::string::npos) e = inputNames.size(); if (inputNames.substr(i, e - i) == name) { set[size_t(k)] = v; return; } k++; i = e + 1; } printf("no input called %s\n", name); exit(1); }
};
int main(int argc, char** argv) {
    if (argc < 5) return 2; Bytes parts; if (!readAll(argv[1], parts)) return 2; hookStops = [](const char* why) { printf("STOPPED: %s\n", why); fflush(stdout); }; void* B = game_borderNew(); runMake(B, (const char*)parts.data(), unsigned(parts.size())); Page P{ B };
    const double secs = atof(argv[4]), t0 = p_clock(); double now = t0; const int tier = argc > 2 ? atoi(argv[2]) : 0; bool asked = false, up = false; double flown = 0, said = -1;
    for (int f = 0; f < 60 * 600; f++) {
        now += 1000 / 60.0; { std::vector<std::function<void()>> L; L.swap(next); for (auto& g : L) g(); placeFrame(); } P.cross(); game_borderIn(B); game_borderHear(B);
        if (f == 2) { P.set[size_t(P.runTakes)] = float(tier + 1); P.set[size_t(P.runTakes) + 5] = 1; P.set[size_t(P.runTakes) + 6] = 1280; P.set[size_t(P.runTakes) + 7] = 720; } if (f == 5 && !asked) { asked = true; P.say(1, { 0 }, argv[3]); }
        const Ran& r = runFrame(now, 16 / 9.0, 0); game_borderOut(B, r.t, now); for (auto& s : P.heard) printf("  page hears %s\n", s.c_str()); P.heard.clear(); if (r.state != 2 && !up) { std::this_thread::sleep_for(std::chrono::milliseconds(2)); const std::string s = runSays(); if (s.find("\"failed\":\"\"") == std::string::npos) { puts(s.c_str()); return 1; } continue; }
        if (!up) { up = true; printf("up after %.0f ms\n", p_clock() - t0); if (argc > 5) for (int k = 5; k < argc; k++) if (const char* e = strchr(argv[k], '=')) P.give(std::string(argv[k], size_t(e - argv[k])).c_str(), float(atof(e + 1))); }
        flown += 1 / 60.0; if (int(flown) != said) { said = int(flown); puts(runSays().c_str()); } if (flown > secs) return 0;
    }
    puts("never up"); return 1;
}

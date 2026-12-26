// The vehicle on the hangar's bench, in the app: built when the session says so (kern/yard.h Ask; on the website src/hangar.js does it) and told it which it is. What a finger meets of it, how big it is and how it stands, C++ works out there.
// A step of a held button builds it coarse, and the whole of it is built once that's over (yardWhole). yardFigure: what is there to be drawn.
#include "yardHost.h"
#include <string>
struct Yard;
extern "C" { const double* game_ogDesign(int bench); const char* game_hgWords(Yard*); int game_hgIs(Yard*, int works, void* V, const double* crew, int n, const double* stand); void game_xareset(); void game_pfBuilt(int how, double ms); double p_clock(); }
extern void (*hookStops)(const char* why);
enum { BUILD, MOVE }; enum { QUICK = 1 }; // (kern/yard.h Ask, hangar.h)
static struct { Yard* Y = nullptr; Figure* f = nullptr; YardSays says; } H;
static bool build(bool quick) {
    const double t0 = p_clock();    const double* p = game_ogDesign(1); const int n = int(*p++); std::string why; Figure* f = figBench(p, n, figScheme(-1, game_hgWords(H.Y)), quick, why); if (!f) { H.says.why = why; return false; }
    if (H.f) { if (yardGone) yardGone(H.f); figEnd(H.f, nullptr); } H.f = f; H.says.built++; H.says.quick += quick; H.says.moved.clear(); const std::vector<double> C = figCrew(f); H.says.crew = int(C.size() / 18); game_hgIs(H.Y, 0, figBody(f), C.data(), H.says.crew, nullptr); game_pfBuilt(quick, p_clock() - t0); return true;
}
void (*yardGone)(Figure*) = nullptr;
void yardOpen(Yard* Y) { H.Y = Y; }
void yardWhole() { build(false); }
Figure* yardFigure() { return H.f; }
const YardSays& yardSays() { return H.says; }
extern "C" int p_yard(int what, uintptr_t at) {
    if (!H.Y) return 0; if (what == BUILD) return build(at & QUICK); if (what == MOVE) { const double t0 = p_clock(), *L = (const double*)at; for (int i = 0; i < int(L[0]); i++) { const double* m = L + 1 + i * 13; H.says.moved[int(m[0])].assign(m + 1, m + 13); } H.says.moves++; game_pfBuilt(2, p_clock() - t0); return 1; } return 0;
}

// The vehicle on the hangar's bench, in the app: built when the session says so (kern/yard.h Ask; on the website src/hangar.js does it) and told it which it is. What a finger meets of it, how big it is and how it stands, C++ works out there.
// A step of a held button builds it coarse, and the whole of it is built once that's over (yardFrame). yardFigure: what is there to be drawn; yardStand: what it stands on.
#include "yardHost.h"
#include <string>
#include <string.h>
struct Yard; struct Kit;
extern "C" { const double* game_ogDesign(int bench); const char* game_hgWords(Yard*); int game_hgIs(Yard*, int works, void* V, const double* crew, int n, const double* stand); void game_xareset(); void game_pfBuilt(int how, double ms); double p_clock();
const double* game_hgStood(int picture, void* V); int game_hgPlacing(Yard*); const double* game_hgGhost(int id); void game_penBegin(void*); double* game_penTape(void*); void game_roomGhost(Kit*, const float* p, int n); }
enum { BUILD, MOVE }; enum { QUICK = 1 }; enum { WHOLE = 64 }; enum { HOLDS = 5 }; // (kern/yard.h Ask, hangar.h; stands.h standRows: where the box round it is)
static struct { Yard* Y = nullptr; Figure *f = nullptr, *stand = nullptr; std::vector<float> under; YardSays says; } H;
static void solid(const double* r, std::vector<float>& to) { // (what stands under it, as triangles)
    enum { HEAD = 23, PIECE = 11 }; to.clear(); for (int k = 0; r[0] != 0 && k < int(r[HEAD - 1]); k++) { const double* p = r + HEAD + k * PIECE; const float* P = (const float*)uintptr_t(p[7]); const uint32_t* I = (const uint32_t*)uintptr_t(p[10]); for (int i = 0; i < int(p[6]); i++) for (int c = 0; c < 3; c++) to.push_back(P[I[i] * 3 + uint32_t(c)] + float(p[0] != 0 ? r[2 + c] : 0)); }
}
Figure* yardUnder(int picture, void* V, double& y, std::vector<float>& to, double* box) {
    game_xareset(); const double* r = game_hgStood(picture, V); if (r[0] == 0) { to.clear(); return nullptr; } y = r[1]; if (box) memcpy(box, r + HOLDS, 48); solid(r, to); return figStand(r);
}
static bool build(bool quick) {
    const double t0 = p_clock(); const double* p = game_ogDesign(1); const int n = int(*p++); std::string why; Figure* f = figBench(p, n, figScheme(-1, game_hgWords(H.Y)), quick, why); if (!f) { H.says.why = why; return false; }
    if (H.f) { if (yardGone) yardGone(H.f); figEnd(H.f, nullptr); } if (H.stand) { if (yardGone) yardGone(H.stand); figEnd(H.stand, nullptr); } H.f = f; H.says.built++; H.says.quick += quick; H.says.moved.clear(); const std::vector<double> C = figCrew(f); H.says.crew = int(C.size() / 18);
    double y, box[6]; H.stand = yardUnder(0, figBody(f), y, H.under, box); H.says.stood = H.stand != nullptr; game_xareset(); game_hgIs(H.Y, 0, figBody(f), C.data(), H.says.crew, H.stand ? box : nullptr); game_pfBuilt(quick, p_clock() - t0); return true;
}
void (*yardGone)(Figure*) = nullptr;
void yardOpen(Yard* Y) { H.Y = Y; }
void yardWhole() { build(false); }
void yardFrame(int did, double dt) { if (did & WHOLE) yardWhole(); figParked(H.f, H.Y, dt); }
Figure* yardFigure() { return H.f; }
Figure* yardStand() { return H.stand; }
const std::vector<float>& yardSolid() { return H.under; }
const YardSays& yardSays() { return H.says; }
const double* yardGhost(Kit* room, int& was) {
    const int id = game_hgPlacing(H.Y); if (id == was) return nullptr; was = id; Figure* g = nullptr; int n = 0; const float* p = nullptr; std::string why; if (id >= 0) { game_xareset(); std::vector<double> one(16); memcpy(one.data(), game_hgGhost(id), 128); g = figPose(one.data(), 1, "", why); if (g) p = figShape(g, n); else H.says.why = why; }
    game_xareset(); game_penBegin(room); game_roomGhost(room, p, n); if (g) figEnd(g, nullptr); return game_penTape(room);
}
extern "C" int p_yard(int what, uintptr_t at) {
    if (!H.Y) return 0; if (what == BUILD) return build(at & QUICK); if (what == MOVE) { const double t0 = p_clock(), *L = (const double*)at; for (int i = 0; i < int(L[0]); i++) { const double* m = L + 1 + i * 13; H.says.moved[int(m[0])].assign(m + 1, m + 13); } H.says.moves++; game_pfBuilt(2, p_clock() - t0); return 1; } return 0;
}

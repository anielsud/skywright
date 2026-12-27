#include "others.h"
#include "figure.h"
#include "run.h"
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <vector>
struct Other; struct OtherOf { double id, gen, n, up, livery; }; // (kern/others.h)
extern "C" {
const OtherOf* game_otWho(int k); const double* game_otDesign(double id); Other* game_otNew(double id, Flying*); void game_otEnd(Other*); void game_otBreak(Other*, void* border, Flying*, double i, int seen); void game_otFrame(Other**, int n, void* border, Flying*, double dt); int game_otTake(void* border, double* o); int game_otOn(void* border); int game_otOff(void* border, double id, int k); const double* game_otAt(const Other*); int game_otScreens(Flying*, Other* const*, int n); void game_worldIn(OnePlace*);
}
namespace {
struct One { double id, gen; Other* o; Figure* f; bool shown; }; std::vector<One> L; std::vector<std::pair<double, double>> bad; // (bad: designs that can't be built here: once is enough)
void drop(size_t k, Figure* own) { One q = L[k]; L.erase(L.begin() + long(k)); figWithout(own, q.f); figEnd(q.f, nullptr); game_otEnd(q.o); }
}
int othersMany(void* border) { return game_otOn(border) ? 1 + int(L.size()) : 0; }
void othersFrame(void* border, Flying* F, Figure* own, OnePlace* home, const Weather* W, double dt) {
    game_worldIn(home); double e[2]; for (int what; (what = game_otTake(border, e));) for (size_t k = 0; k < L.size(); k++) if (L[k].id == e[0]) { if (what == 1) game_otBreak(L[k].o, border, F, e[1], 1); else { drop(k, own); game_worldIn(home); } break; } // (peers.h PR_BREAK; else whole again: built anew)
    for (size_t k = L.size(); k--;) { bool here = false; const OtherOf* w; for (int i = 0; (w = game_otWho(i)); i++) here |= w->id == L[k].id && w->gen == L[k].gen; if (!here) { drop(k, own); game_worldIn(home); } } // (gone)
    const OtherOf* w; for (int i = 0; (w = game_otWho(i)); i++) { // (one a frame, each takes a while)
        const OtherOf q = *w; bool has = false; for (One& o : L) has |= o.id == q.id; for (auto& b : bad) has |= b.first == q.id && b.second == q.gen; if (has) continue;
        Other* o = game_otNew(q.id, F); std::string why; Figure* f = nullptr; if (o) { const double* p = game_otDesign(q.id); f = figOther(o, p, int(q.n), (const char*)uintptr_t(q.livery), W, why); game_worldIn(home); }
        if (!f) { if (o) game_otEnd(o); bad.push_back({ q.id, q.gen }); break; } for (int k = 0, i_; (i_ = game_otOff(border, q.id, k)) >= 0; k++) game_otBreak(o, border, F, i_, 0); L.push_back({ q.id, q.gen, o, f, false }); break;
    }
    std::vector<Other*> A; for (One& o : L) A.push_back(o.o); game_otFrame(A.data(), int(A.size()), border, F, dt);
    for (One& o : L) { const double* s = game_otAt(o.o); const bool on = s[4] != 0; if (on != o.shown) { o.shown = on; if (on) figWith(own, o.f); else figWithout(own, o.f); } } game_worldIn(home);
}
int othersScreens(Flying* F) { std::vector<Other*> A; for (One& o : L) A.push_back(o.o); return game_otScreens(F, A.data(), int(A.size())); }
void othersEnd(Figure* own, OnePlace* home) { while (!L.empty()) { game_worldIn(home); drop(L.size() - 1, own); } bad.clear(); game_worldIn(home); }
std::string othersSays() { std::string o = "["; for (One& q : L) { const double* s = game_otAt(q.o); char b[160]; snprintf(b, sizeof b, "%s[%g,%.1f,%.1f,%.1f,%g,%d,%g]", o.size() > 1 ? "," : "", s[0], s[1], s[2], s[3], s[6], q.shown, s[5]); o += b; } return o + "]"; }

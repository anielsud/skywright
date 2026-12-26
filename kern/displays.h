// The cockpit's live displays of the vehicle you fly, in the frame's own call (round.h see), only while you look out of it: what its instruments read (cockpit.h Dials), its needles, cards and
// lamps following that (kern/build/live.h's, in the works' module: m_live), its glass screens each at its own pace (screens.h Panes), and its head-up display. What was drawn again of a picture is
// left in `news` for the page to hand the renderer (src/displays.js).
#pragma once
#include "screens.h"
#include "movers.h"
namespace game {
#ifdef __wasm__
IMPORT(live) void m_live(const double* dials, double dt);
#else
extern "C" void m_live(const double*, double);
__attribute__((weak)) void m_live(const double*, double) {}
#endif
struct Displays {
  enum { ROUND = 1, DOWN = 2, AFLOAT = 4, MOST = 16, ROOM = 256 }; static constexpr double HUD_HZ = 10; // (what a screen shows that the page must say first: who else is about, the ground, and how deep the water is)
  Dials D; // (first: src/displays.js reads them here)
  // the page's, each frame: how fast the screens are drawn (1: as they were made to), Dials::STALLWARN | METRIC, the map (Around's), how many other players are in `who`
  struct In { double rate, how, map, n, x0, z0, span, many; } in;
  double says[4]; // (hud.h's glass: what the heading is off north by, where the velocity points: right of the nose, up from it, all degrees; 1: its wheels are down and can fold)
  struct New { i32 of, x, y, w, h; } news[ROOM]; i32 nNew, most; // (of: which glass, or -1 - which head-up display)
  Panes* glass[MOST]; Figures* hud[MOST]; i32 nGlass, nHud, looks, room, roomFor; double north, hudT; i8* kinds; Seen* who; char* names; // (who: the traffic's two, then the players; room, roomFor: for how many, and how many letters)

  static int lookOf(int draw) {
    static const char* const DOWN_[] = {"fighterMap", "airlinerND", "chartBoat", "chartRoad", "boatRadar", "planeMap"}; static const char* const ROUND_[] = {"fighterRadar", "fighterMap", "airlinerND", "boatRadar"}; int o = 0;
    for (const char* s : DOWN_) if (Panes::drawOf(s) == draw) o |= DOWN; for (const char* s : ROUND_) if (Panes::drawOf(s) == draw) o |= ROUND; return Panes::drawOf("chartBoat") == draw ? o | AFLOAT : o;
  }
  // room for so many players, their names so long side by side (never asked for in frame(): that runs in the World's module, and this lies on another's heap)
  Seen* players(int n, int letters) { if (n + 2 > room) { hfree(who); room = n + 10; who = (Seen*)halloc((u32)(room * sizeof(Seen))); } if (letters > roomFor || !names) { hfree(names); roomFor = letters + 200; names = (char*)halloc((u32)roomFor); } return who + 2; }
  void drew(int of, int x, int y, int w, int h) { if (nNew < ROOM) news[nNew++] = {of, x, y, w, h}; }
  // dt on. f: the g its people feel, 0: nobody is there to; wheelV: how fast the driven wheels turn, NaN: none; M: the traffic's own aircraft
  void frame(const Vehicle& A, double dt, const V3* f, double wheelV, const Movers* M) {
    nNew = 0; dt = clampd(dt, 0, 0.1); const V3 g = f ? *f : V3{0, 1, 0}; D.frame(A, kinds, dt, g, wheelV, north, (int)in.how | Dials::WORLD | (f ? Dials::CREW : 0)); m_live(&D.spd, dt);
    Around R = {}; R.map = (const u8*)(uptr)in.map; R.n = (i32)in.n; R.x0 = in.x0; R.z0 = in.z0; R.span = in.span; R.deep = looks & AFLOAT ? W.water - gridAt(D.x, D.z) : __builtin_nan("");
    if (looks & ROUND) { int k = 2; for (int q = HELI; q <= PLANE; q++) if (M && M->R[q].on) { const V3 p = M->R[q].p; who[--k] = {p.x, p.y, p.z, q == HELI ? 1. : 0., 0, 0, 0, 0}; } R.who = who + k; R.many = 2 - k + (i32)in.many; R.names = names; }
    for (int k = 0; k < nGlass; k++) { Panes& P = *glass[k]; i32* out = anew<i32>(P.n + 1); const int m = P.step(D, R, dt, in.rate, out); for (int i = 0; i < m; i++) { const Panes::Pane& q = P.p[out[i]]; drew(k, 0, q.y, P.w, q.h); } }
    if (!nHud) return; says[0] = north; says[1] = D.fpmAz; says[2] = D.fpmEl; says[3] = D.gearDown != 0 && D.gearMove == 0 && D.hasRetract != 0;
    if ((hudT += dt) >= 1 / HUD_HZ) { hudT = 0; for (int k = 0; k < nHud; k++) { i32 r[Figures::GROUPS * 4]; const int m = hud[k]->step(D, r); for (int i = 0; i < m; i++) drew(-1 - k, r[i * 4], r[i * 4 + 1], r[i * 4 + 2], r[i * 4 + 3]); } }
  }
};
// kinds: each engine's voice (Dials::frame), n of them; north: how far the world's is off (degrees). It's at rest till cpBegin has said how that is
EX(dsNew) Displays* dsNew(const i8* kinds, int n, double north) { Displays* S = (Displays*)halloc(sizeof(Displays)); memset((void*)S, 0, sizeof *S); S->kinds = (i8*)halloc((u32)n + 8); memcpy(S->kinds, kinds, (u32)n); S->north = north; S->hudT = 1e9; S->players(0, 0); return S; }
EX(dsEnd) void dsEnd(Displays* S) { hfree(S->kinds); hfree(S->who); hfree(S->names); hfree(S); }
// one more of its panels' screens, or of its head-up displays -> what all its screens show (looks); -1: no room for it
EX(dsGlass) int dsGlass(Displays* S, Panes* P) { if (S->nGlass >= Displays::MOST || S->most + P->n > Displays::ROOM) return -1; S->most += P->n; S->glass[S->nGlass++] = P; for (int k = 0; k < P->n; k++) S->looks |= Displays::lookOf(P->p[k].draw); return S->looks; }
EX(dsHud) int dsHud(Displays* S, Figures* F) { if (S->nHud >= Displays::MOST || S->most + Figures::GROUPS > Displays::ROOM) return -1; S->most += Figures::GROUPS; S->hud[S->nHud++] = F; return S->looks; }
EX(dsAt) uptr dsAt(Displays* S, int what) { return what == 0 ? (uptr)&S->in : what == 1 ? (uptr)S->says : what == 2 ? (uptr)S->news : what == 3 ? (uptr)&S->nNew : (uptr)S->names; }
EX(dsPlayers) Seen* dsPlayers(Displays* S, int n, int letters) { return S->players(n, letters); }
// (tests: a frame of it alone)
EX(dsFrame) void dsFrame(Displays* S, double* d, const i32* n, double dt, int crew, double fx, double fy, double fz, double wheelV, const Movers* M) { const V3 f = {fx, fy, fz}; S->frame(vehicleAt(d, n), dt, crew ? &f : 0, wheelV, M); }
}

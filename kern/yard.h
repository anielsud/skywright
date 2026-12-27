// The hangar's building session: the design on the bench (bench.h), the camera, the pointer and the marks (hangar.h), and all that a player does there, whole: each thing done here is done to its end
// before the next, building included. What is asked of it comes over the border (border/hangar.h). The page has the palette, the inspector, the dialogs, the saved vehicles and every word.
// The vehicle is built elsewhere (the works, kern/works.cpp: src/hangar.js asks it for the steps on the website, tools/native/app/yardHost.cpp in the app): p_yard says when, and whoever built it says which it is (hgIs: Body). What of it a
// finger meets, how big it is and how it stands is asked of the works and of its people straight, and worked out here. Nothing in the arena is kept over a call to p_yard.
//   words   the design as it's saved but for its parts (JSON: its name, its livery, ..): kept as it came, for whoever builds it and for the page; name: a newer one, typed since
#pragma once
#include "hangar.h"
#include "share.h"
#include "made.h"
#include "vessel.h"
#include "afoot.h"
#ifdef __wasm__
IMPORT(yard) int p_yard(int what, uptr at);
#else
extern "C" int p_yard(int, uptr);
__attribute__((weak)) int p_yard(int, uptr) { return 0; } // (till the vehicles are built here)
#endif
namespace game { namespace bench {
// a design that isn't on the bench, as its numbers cross in as many pieces as it takes: a saved one weighed, one turned into the code it's shared by and back (share.h)
struct Desk {
  List<double> in; List<u8> code; List<Part> P;
  static void parts(List<Part>& to, const double* d, int n, int most) { // (16 numbers a part: Yard::parts)
    const auto whole = [](double x) { return (i32)clampd(x, -2147483648.0, 2147483647.0); };
    for (; n >= 16 && to.n < most; n -= 16, d += 16) { const int f = whole(d[1]); Part p = {whole(d[0]), f & 1, whole(d[2]), whole(d[3]), get(d + 4), {d[7], d[8], d[9], d[10]}, get(d + 11), f & 2 ? d[14] : NIL, f & 4 ? d[15] : NIL}; to.add() = p; }
  }
};
// a design whose picture is wanted, for the menu: put together here, taken by whoever draws it (outing.h hgPose)
static struct Pose {
  List<Part> P; List<u8> scheme; double id; i32 up, w, h; bool whole, on;
  void hears(const double* v, int n, const char* text, int bytes, bool more) {
    if (n < 5) return; AtHome x; if (!on || v[0] != id) { P.n = 0; id = v[0]; on = true; } whole = !more; up = v[2] != 0; w = (i32)clampd(v[3], 16, 1024); h = (i32)clampd(v[4], 16, 1024); Desk::parts(P, v + 5, n - 5, 4096);
    scheme.n = 0; for (int i = 0; i < bytes; i++) scheme.add() = (u8)text[i]; scheme.add() = 0;
  }
} POSE;
// the vehicle that was built, as something solid: `works`: which of them it was made in; its people: whose part each is of, and where in the vehicle; stand: the box round what it stands on, where that is known; up: nose up
struct Body {
  struct One { double folk, part, at[16]; }; void* V; i32 works, up; double y; Span own, stand; List<One> crew;
  int ask(int what, int part, const double* w) const { return V ? m_works(works, V, what, part, w, 0, 0) : 0; }
  Span box(int part) const { double b[6]; return ask(build::W_BOX, part, b) ? Span{get(b), get(b + 3)} : Span{{1, 1, 1}, {0, 0, 0}}; }
  Qt turned() const { return up ? turnAbout({1, 0, 0}, PI / 2) : Qt{0, 0, 0, 1}; }
  void place(double* m, const double* at) const { const M34 a = times(linear(turned(), {0, y, 0}, {1, 1, 1}), rowsOf(at)); across(a, m); }
  // how high it is held: a launcher by its stand (what that is sized by: solid.h Stood), a motorbike by one that has its wheels off the floor, a boat by its trailer. NaN: nothing holds it, it stands on its lowest point (what is drawn there: src/launchStand.js, bikeParts.js, boatTrailer.js)
  double held(const Part* P, int n, const Look& L) const {
    if (up) { double m[16]; across(linear(turned(), {0, 0, 0}, {1, 1, 1}), m); if (!ask(build::W_STAND, -1, m)) return NIL; const double Rf = m[3], rest = m[4]; return hi(0.7, rest - m[5] + 0.35) + (0.1 + 0.03 * Rf) - rest; }
    if (!n || L.vertical != 0) return NIL;
    if (L.bike != 0) { int k = 0; double low = INF; for (int i = 0; i < n; i++) { const Fact* f = factOf(P[i].id); double m[16]; if (!f || !f->gear || f->floats || !ask(build::W_TOP, i, m)) continue; const M34 w = rowsOf(m); const double* a = w.m, s = cbrt(ab(a[0] * (a[5] * a[10] - a[6] * a[9]) - a[1] * (a[4] * a[10] - a[6] * a[8]) + a[2] * (a[4] * a[9] - a[5] * a[8]))); const made::Gist& g = made::GISTS[P[i].id]; low = lo(low, a[7] - (g.len + g.r) * s); k++; } return k < 2 ? NIL : 0.04 - low; }
    if (L.boat == 0) return NIL; int k = 0; double low = INF; for (int i = 0; i < n; i++) { const Fact* f = factOf(P[i].id); if (!f || !f->boat) continue; const M34 M = placeOf(P[i]); for (int c = 0; c < (int)f->cols; c++) { const Col& q = COLS[(int)f->col + c]; if (q.bottom) { low = lo(low, on(M, {q.x, q.y0, q.z}).y); k++; } } } return k < 4 ? NIL : 0.62 - low;
  }
  // the first thing a ray meets of it, its people too -> whose part that is, 1 more (0: nothing), where, and which way that faces
  int meets(V3 o, V3 d, V3& p, V3& n) const {
    const Qt q = turned(), back = inv(q); const V3 a = rot(o - V3{0, y, 0}, back), b = rot(d, back); double w[8] = {a.x, a.y, a.z, b.x, b.y, b.z}; int of = ask(build::W_RAY, -1, w); double far = INF; if (of) { p = rot(get(w), q) + V3{0, y, 0}; n = unit(rot(get(w + 3), q)); far = len(p - o); }
    for (int i = 0; i < crew.n; i++) { double m[22]; place(m, crew.p[i].at); memcpy(m + 16, &o, 24); memcpy(m + 19, &d, 24); const double t = m_figure(4, crew.p[i].folk, m); if (!(t > 0) || t >= far) continue; far = t; p = o + d * t; n = get(m); of = (int)crew.p[i].part + 1; } return of;
  }
  // the box round it all as it stands
  Span whole() const {
    Span s = {{1e30, 1e30, 1e30}, {-1e30, -1e30, -1e30}}; const Qt q = turned(); if (!own.none()) for (int c = 0; c < 8; c++) { const V3 v = rot({c & 1 ? own.b.x : own.a.x, c & 2 ? own.b.y : own.a.y, c & 4 ? own.b.z : own.a.z}, q) + V3{0, y, 0}; s.take({v, v}); }
    for (int i = 0; i < crew.n; i++) { double m[16]; place(m, crew.p[i].at); m_figure(5, crew.p[i].folk, m); const V3 r = {0.12, 0.12, 0.12}; s.take({get(m) - r, get(m + 3) + r}); } if (!stand.none()) s.take(stand); return s;
  }
};
struct Yard {
  Desk desk; Body body;
  enum Ask { BUILD, MOVE }; // (built so, at: how (hangar.h), and said which it is; its parts moved, at: benchMoved's list)
  enum Did { NOTHING, PLACED, CHOSE, MISSED, CUT, LINED, LEVEL }; // (LEVEL: it was lined up already)
  static const int MOST = 1 << 14; // (parts)
  Hangar H; Span own; List<u8> words, name, poke; List<Part> coming; i32 whose, want, stood, loads, names, hinge; bool there, changed, worded, named, poked; Did did; double hour; i32 state[12]; // (own: part `whose`'s box; there: a vehicle's been built; changed, worded, named, did: to be told; hinge: the part a held button turns)

  void begin() { memset((void*)this, 0, sizeof *this); H.begin(); H.in.dots = 1; whose = -1; hinge = -1; hour = 10; benchNew(); }
  static Span none() { return {{1, 1, 1}, {0, 0, 0}}; }

  // ---- built, or its parts only moved
  void rebuild(bool full, bool drag, bool tap) { const int how = H.build(full, drag, tap, p_clock()); p_yard(BUILD, how); H.last = p_clock(); changed = true; }
  // the vehicle V of works `which` was built of the design as it is now, with these people (n rows: Body::One): stood here. stand: the box round what it is stood on, or 0
  int is(int which, void* V, const double* crew, int n, const double* stand) {
    body.V = V; body.works = which; people(crew, n); const Look* L = look(B.P.p, B.P.n, B.upright); body.up = L->vertical != 0 && B.P.n > 0; body.y = 0; body.stand = none(); body.own = body.box(-1); const Span all = body.whole(); body.stand = stand ? Span{get(stand), get(stand + 3)} : none();
    const int r = built(body.own, all, body.stand, body.held(B.P.p, B.P.n, *L), body.up != 0); body.y = H.out.y; return r;
  }
  void people(const double* crew, int n) { AtHome x; body.crew.n = 0; for (int i = 0; i < n; i++) memcpy(&body.crew.add(), crew + i * 18, 144); } // (moved with their parts: told again)
  // it was built as the design is now, and stands here (Hangar::built)
  int built(const Span& a, const Span& all, const Span& stand, double y, bool up) { there = true; whose = -1; benchNow(); checkAim(1); const int r = H.built(a, all, stand, y, up); ring(); H.last = p_clock(); return r; }
  // the box round the chosen part
  void ring() { if (there && B.has(B.chosen) && whose != B.chosen) { own = body.box(B.chosen); whose = B.chosen; } H.frame(whose == B.chosen ? own : none()); }
  // a step of a slider or a held button: where only place, turn and size changed since it was built, its parts are moved there as they were built
  bool shift() { const double* L = there ? benchMoved(-1) : 0; if (!L) return false; p_yard(MOVE, (uptr)L); benchNow(); H.shifted(p_clock()); ring(); return changed = true; }
  // first: a step to go back to: not for what follows the first of one drag or hold
  void edited(bool any, bool first) { if (!any) return; const bool drag = !first || H.in.holding != 0; if (!(drag && shift())) rebuild(false, drag, first); }
  void frame() { H.show(there ? body.whole() : none()); }

  // ---- what's done
  void load(int n, bool upright) { coming.n = 0; want = n >= 0 && n <= MOST ? n : 0; stood = upright; }
  // parts as they cross: 16 numbers each: which, 1 mirrored + 2 has a power + 4 has a burn, paint, parent (-1: none), place, turn, size, power, burn
  void parts(const double* d, int n) {
    Desk::parts(coming, d, n, want);
    if (coming.n < want || want < 0) return; want = -1; benchLoad(coming.p, coming.n, stood); loads++; names = 0; worded = true; rebuild(false, false, false); frame(); checkPlay(); H.moving = 1;
  }
  static void text(List<u8>& to_, const char* s, int n) { to_.n = 0; for (int i = 0; i < n; i++) to_.add() = (u8)s[i]; to_.add() = 0; }
  void put(int id) { H.put(id >= 0 && id < nFact ? id : -1); changed = true; if (H.placing >= 0 && !B.P.n) place(false); }
  void place(bool met) { if (!H.place(met)) return; H.put(-1); rebuild(false, false, false); did = PLACED; if (B.P.n == 1) frame(); }
  void point(int what, double id, double x, double y, double w, double h, int button, bool other, double now) {
    if (!(H.point(what, id, x, y, w, h, button, other, now) & Hangar::RAY)) return; V3 p = {}, f = {}; const int of = there ? body.meets(H.out.ray, H.out.along, p, f) : 0; const int r = H.met(of > 0, of - 1, p, f);
    if (r & Hangar::PLACE) place(true); else if (r & Hangar::MISS) did = MISSED; else if (r & Hangar::CHOSE) { choose(B.chosen); if (B.chosen >= 0) did = CHOSE; }
  }
  void choose(int i) { B.chosen = B.has(i) ? i : -1; ring(); changed = true; }
  void back(bool fwd) { if (benchBack(fwd)) rebuild(false, false, false); }
  void symmetry(int n) { if (benchApply(n)) rebuild(false, false, false); changed = true; }
  void nudge(bool move, int axis, double dir, bool first, double held, double ticks) { if (first) hinge = B.chosen; if (!B.has(B.chosen) || hinge != B.chosen) return; H.nudge(move, axis, dir, first, held, ticks); edited(H.nudged(first), first); }
  void straighten() { const Qt q = {0, 0, 0, 1}; edited(benchTurn(&q.x, 1), true); }
  // a value that's the part's own is as if there were none
  void tune(bool burn, double v, bool first) { const Fact* f = B.has(B.chosen) ? factOf(B.P.p[B.chosen].id) : 0; if (f) edited(benchTune(burn, v, burn ? f->burn : 1, first), first); }
  void align(int axis, bool all) { const bool any = benchAlign(axis, all, &H.G.x); edited(any, false); did = any ? LINED : LEVEL; }
  void cut() { if (benchCut()) { rebuild(false, false, false); did = CUT; } }
  void clear() { benchClear(); rebuild(false, false, false); }
  void dots(bool on) { if ((H.in.dots != 0) == on) return; H.in.dots = on; if (there) rebuild(false, false, false); }
  // whatever it was, it's done (three and four round the body are for a rocket)
  void done() { if (changed && !benchAllows(B.sym)) B.sym = 2; }

  // ---- what the page is told of it: the numbers, then its parts, then what it amounts to (bench.h Look)
  enum { SAYS = 22 };
  const u8* tells(double* v, u32& bytes) {
    const Look* L = look(B.P.p, B.P.n, B.upright); const Bench::Set s = B.set(B.chosen); const double* r = hgRead(&H); const double d[SAYS] = {(double)B.ver, (double)loads, (double)B.chosen, (double)B.sym, (double)B.undo.n, (double)B.redo.n, (double)H.placing, (double)B.P.n, (double)B.upright, (double)s.sym, (double)s.n, (double)benchAllows(3), r[0], r[1], r[2], r[3], r[4], r[5], H.in.dots, H.in.holding, 0, 0};
    memcpy(v, d, sizeof d); const u32 a = B.P.n * sizeof(Part), b = (u32)(__builtin_offsetof(Look, say) + (int)L->says * sizeof(Say)); u8* o = (u8*)aalloc(a + b + 8); memcpy(o, B.P.p, a); memcpy(o + a, L, b); bytes = a + b; return o;
  }
};
EX(hgAt) double* hgAt(Yard* Y, int o) { return o ? &Y->H.out.at.x : &Y->H.in.on; }
EX(hgSizes) int hgSizes(int o) { return (o ? sizeof(Hangar::Out) : sizeof(Hangar::In)) / 8; }
EX(hgOpen) void hgOpen(Yard* Y, int on) { Y->H.open(on); }
EX(hgAspect) void hgAspect(Yard* Y, double a) { Y->H.resize(a); }
EX(hgIs) int hgIs(Yard* Y, int works, void* V, const double* crew, int n, const double* stand) { return Y->is(works, V, crew, n, stand); }
// what of it lies along a ray (d: from, which way -> where, which way that faces; whose, 1 more), or the box round it all, or how it stands (d: how high, nose up): for the tools and the tests
EX(hgAsk) int hgAsk(Yard* Y, int what, double* d) { if (what == 0) { V3 p = {}, n = {}; const int of = Y->body.meets(get(d), get(d + 3), p, n); memcpy(d, &p, 24); memcpy(d + 3, &n, 24); return of; } if (what == 1) { const Span s = Y->body.whole(); memcpy(d, &s, 48); return !s.none(); } d[0] = Y->body.y; d[1] = Y->body.up; return 1; }
EX(hgPeople) void hgPeople(Yard* Y, const double* crew, int n) { Y->people(crew, n); }
EX(hgLast) void hgLast(Yard* Y, double now) { Y->H.last = now; }
EX(hgLater) void hgLater(Yard* Y, double at) { Y->H.due = at; }
EX(hgFrom) void hgFrom(Yard* Y, const double* p) { Y->H.from(get(p), get(p + 3)); }
EX(hgWords) const char* hgWords(Yard* Y) { return Y->words.n ? (const char*)Y->words.p : ""; } // (the design's own words, ended by a nought)
EX(hgWhen) double hgWhen(Yard* Y) { return Y->hour; }
// the session as it is, for what of the game is still JavaScript: where its parts are, how many, the chosen one, the symmetry, steps back and forward, its number, how many loads, whether it's been renamed since, what's being put on; the words, the name
EX(hgState) const i32* hgState(Yard* Y) { const i32 s[12] = {(i32)(uptr)B.P.p, B.P.n, B.chosen, B.sym, B.undo.n, B.redo.n, B.ver, Y->loads, Y->names, Y->H.placing, (i32)(uptr)Y->words.p, (i32)(uptr)Y->name.p}; memcpy(Y->state, s, sizeof s); return Y->state; }
}}

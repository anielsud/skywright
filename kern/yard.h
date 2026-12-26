// The hangar's building session: the design on the bench (bench.h), the camera, the pointer and the marks (hangar.h), and all that a player does there, whole: each thing done here is done to its end
// before the next, building included. What is asked of it comes over the border (border/hangar.h). The page has the palette, the inspector, the dialogs, the saved vehicles and every word.
// The vehicle itself is still built, moved and met by a ray in JavaScript (src/hangar.js): p_yard asks it, five things (Ask), and nothing in the arena is kept over a call to it.
//   words   the design as it's saved but for its parts (JSON: its name, its livery, ..): kept as it came, for whoever builds it and for the page; name: a newer one, typed since
#pragma once
#include "hangar.h"
#include "share.h"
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
struct Yard {
  Desk desk;
  enum Ask { BUILD, MOVE, RAY, BOX, BOUNDS }; // (built so, at: how (hangar.h); its parts moved, at: benchMoved's list; what out.ray meets first -> [part, where 3, facing 3]; part at[0]'s box as it was built; the box round it all as it stands)
  enum Did { NOTHING, PLACED, CHOSE, MISSED, CUT, LINED, LEVEL }; // (LEVEL: it was lined up already)
  static const int MOST = 1 << 14; // (parts)
  Hangar H; Span own; List<u8> words, name; List<Part> coming; i32 whose, want, stood, loads, names, hinge; bool there, changed, worded, named; Did did; double hour; i32 state[12]; // (own: part `whose`'s box; there: a vehicle's been built; changed, worded, named, did: to be told; hinge: the part a held button turns)

  void begin() { memset((void*)this, 0, sizeof *this); H.begin(); H.in.dots = 1; whose = -1; hinge = -1; hour = 10; benchNew(); }
  static Span none() { return {{1, 1, 1}, {0, 0, 0}}; }

  // ---- built, or its parts only moved
  void rebuild(bool full, bool drag, bool tap) { const int how = H.build(full, drag, tap, p_clock()); p_yard(BUILD, how); H.last = p_clock(); changed = true; }
  // it was built as the design is now, and stands here (Hangar::built)
  int built(const Span& a, const Span& all, const Span& stand, double y, bool up) { there = true; whose = -1; benchNow(); checkAim(1); const int r = H.built(a, all, stand, y, up); ring(); H.last = p_clock(); return r; }
  // the box round the chosen part
  void ring() { if (there && B.has(B.chosen) && whose != B.chosen) { double b[6] = {(double)B.chosen}; own = p_yard(BOX, (uptr)b) ? spanAt(b) : none(); whose = B.chosen; } H.frame(whose == B.chosen ? own : none()); }
  // a step of a slider or a held button: where only place, turn and size changed since it was built, its parts are moved there as they were built
  bool shift() { const double* L = there ? benchMoved(-1) : 0; if (!L) return false; p_yard(MOVE, (uptr)L); benchNow(); H.shifted(p_clock()); ring(); return changed = true; }
  // first: a step to go back to: not for what follows the first of one drag or hold
  void edited(bool any, bool first) { if (!any) return; const bool drag = !first || H.in.holding != 0; if (!(drag && shift())) rebuild(false, drag, first); }
  void frame() { double b[6]; H.show(there && p_yard(BOUNDS, (uptr)b) ? spanAt(b) : none()); }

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
    if (!(H.point(what, id, x, y, w, h, button, other, now) & Hangar::RAY)) return; double m[7]; const bool any = there && p_yard(RAY, (uptr)m); const int r = H.met(any, any ? (int)m[0] : -1, get(m + 1), get(m + 4));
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
EX(hgBuilt) int hgBuilt(Yard* Y, const double* b, double y, int up) { return Y->built(spanAt(b), spanAt(b + 6), spanAt(b + 12), y, up != 0); }
EX(hgLast) void hgLast(Yard* Y, double now) { Y->H.last = now; }
EX(hgLater) void hgLater(Yard* Y, double at) { Y->H.due = at; }
EX(hgFrom) void hgFrom(Yard* Y, const double* p) { Y->H.from(get(p), get(p + 3)); }
EX(hgWords) const char* hgWords(Yard* Y) { return Y->words.n ? (const char*)Y->words.p : ""; } // (the design's own words, ended by a nought)
EX(hgWhen) double hgWhen(Yard* Y) { return Y->hour; }
// the session as it is, for what of the game is still JavaScript: where its parts are, how many, the chosen one, the symmetry, steps back and forward, its number, how many loads, whether it's been renamed since, what's being put on; the words, the name
EX(hgState) const i32* hgState(Yard* Y) { const i32 s[12] = {(i32)(uptr)B.P.p, B.P.n, B.chosen, B.sym, B.undo.n, B.redo.n, B.ver, Y->loads, Y->names, Y->H.placing, (i32)(uptr)Y->words.p, (i32)(uptr)Y->name.p}; memcpy(Y->state, s, sizeof s); return Y->state; }
}}

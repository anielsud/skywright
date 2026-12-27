// How smoothly the app draws, for the statistics: flight_perf and hangar_perf, where the run of the game is C++ too (tools/native/app/run.cpp; on the website src/logK.js, src/hangarPerf.js, which say what each field is).
//   flight_perf   two windows of a flight, 10 s of drawn frames each: from the loading screen gone, and a minute on. The frames are summed up in logbook.h; of the page's own fields those the app has are given
//   hangar_perf   at most two windows a visit, each opened by the player doing something (the page says so: border/hangar.h poke, with what it knows of the device)
// Not here: what streaming is late with and the timeline of a browser's frame (none of it is measured in the app): those fields are left out, or null.
#pragma once
#include "records.h"
namespace game { namespace outing {
struct Drew { double work, draw, calls, tris, drew; }; // the last frame: ms of ours in it, of them the core's; what it drew; whether it did
// ---- a flight's
static int SAMPLES_ = 4; // (how many the window can have: pfWindow)
static struct { bool on; double next; } PERF_ = {false, INF}; // (a window is open; when the second one does, s of the flight)
static void perfOpen(Sortie& S, bool steady) { S.P->win.open(S.pace()); S.log().perfBegin(steady); PERF_ = {true, INF}; }
static void perfShut(const Flying& F, bool complete) {
  if (!PERF_.on) return; Sortie& S = *F.S; Logbook& L = S.log(); const auto& T = S.set(); PERF_ = {false, L.pf.steady ? INF : S.time + 60};
  ::Json::Str place = {0, 0}; ::Json J(TRACK_, border::Border::len(TRACK_)); J.obj([&](::Json::Str k) { if (k.is("location")) place = J.str(); else J.skip(); });
  Json j; j.start(L.text, Logbook::TEXT); j.open(); j.s("renderer", "native"); rawText(j, "location", place); j.s("kind", KIND_IDS[F.kind]); j.s("world", KEPT_ ? "kept" : "new"); j.s("quality_tier", TIER_IDS[(int)S.tier]); j.f("canvas_w", jround(T.w * S.ratio)); j.f("canvas_h", jround(T.h * S.ratio)); j.b("msaa", T.edges != 0 && SAMPLES_ > 1); j.b("far_city", T.far != 0); j.close();
  const int head = j.n; Json k; k.start(L.text + head, Logbook::TEXT - head); k.open(); S.P->win.take(k, S.pace(), ""); k.close(); L.in[0] = complete; L.in[1] = S.Q.level; L.in[2] = S.Q.scale; if (L.perfEnd(head, k.n)) S.B->tellText(border::Log::Tell::flightPerf, L.out);
}
static void perfFrame(const Flying& F, const Drew& D) {
  Sortie& S = *F.S; if (S.state != Sortie::FLIGHT) return; if (!PERF_.on) { if (S.time >= PERF_.next) perfOpen(S, true); return; } if (S.why != 0) return; Logbook& L = S.log(); if (S.drawnMs != S.drawnMs) { L.pf.undrawn++; return; }
  const Head& h = *(const Head*)F.d; const V3 x = V(h, x); const double nan = __builtin_nan(""), v[14] = {S.drawnMs, D.work, D.draw, nan, nan, D.calls, D.tris, 1, x.y, x.y - gridAt(x.x, x.z), len(V(h, v)), x.x, x.z, (double)(F.round->in.inside != 0)}; memcpy(L.in, v, sizeof v); if (L.perfFrame()) perfShut(F, true);
}
// ---- the hangar's
struct Bench_ {
  enum { MOST = 2400, WINDOWS = 2, PAGE = 600 }; enum { MS, JS, RD, GAP, CALLS, TRIS, EMS, EJS, VMS, FULL, QUICK, MOVED, ALL, LISTS }; // (EMS, EJS: frames with an edit in them; VMS: the others; FULL ..: builds, their ms; ALL: any but a move)
  int left; bool on, edit; double sum, idle, gaps; int n[LISTS]; char page[PAGE]; double v[LISTS][MOST];
  void add(int l, double x) { if (n[l] < MOST) v[l][n[l]++] = x; }
  double at(int l, double p) const { return n[l] ? r1of(v[l][(int)lo(n[l] - 1, fl(p * n[l]))]) : __builtin_nan(""); } double top(int l) const { return n[l] ? r1of(v[l][n[l] - 1]) : __builtin_nan(""); } // (sorted by then)
  double mid(int l) const { return at(l, 0.5); }
  void open(const char* s, int len) { if (on || left <= 0 || len < 2 || len >= PAGE || s[0] != '{' || s[len - 1] != '}') return; left--; on = true; edit = false; sum = idle = gaps = 0; memset(n, 0, sizeof n); memcpy(page, s, (u32)len); page[len] = 0; }
  void built(int how, double ms) { if (!on) return; edit = true; add(how == 2 ? MOVED : how == 1 ? QUICK : FULL, ms); if (how != 2) add(ALL, ms); }
  void frame(Sortie& S, const bench::Yard& Y, const Drew& D) {
    if (!on) return; const double ms = S.raw; if (ms > 1000) { gaps++; return; } sum += ms; const bool e = edit || Y.H.in.holding != 0; edit = false;
    if (D.drew != 0) { add(MS, ms); add(JS, D.work); add(RD, D.draw); add(GAP, hi(0, ms - D.work)); add(CALLS, D.calls); add(TRIS, D.tris); if (e) { add(EMS, ms); add(EJS, D.work); } else add(VMS, ms); } else idle++;
    if (sum >= 10000 || n[MS] == MOST) shut(S, true);
  }
  void shut(Sortie& S, bool complete) {
    if (!on) return; on = false; if (!n[MS] && !n[ALL] && !n[MOVED]) return; const auto& T = S.set(); double total = 0, over = 0, slow = 0; for (int i = 0; i < n[MS]; i++) { total += v[MS][i]; over += v[MS][i] > 50; } for (int i = 0; i < n[EMS]; i++) slow += v[EMS][i] >= 55;
    for (int l = 0; l < LISTS; l++) sortUp(v[l], n[l]); static char s[3000]; Json j; j.start(s, sizeof s); j.raw("hangar_perf\n"); j.open(); j.fields(page, border::Border::len(page));
    j.s("renderer", "native"); j.s("quality_tier", TIER_IDS[(int)S.tier]); j.f("res_scale", decimal::places(S.Q.scale, 2)); j.f("perf_level", S.Q.level); j.f("canvas_w", jround(T.w * S.full)); j.f("canvas_h", jround(T.h * S.full)); j.b("msaa", T.edges != 0 && SAMPLES_ > 1); j.b("complete", complete); j.f("parts", bench::B.P.n); j.b("batched", true);
    j.f("frames", n[MS]); j.f("seconds", jround(total / 100) / 10); j.f("ms_p50", mid(MS)); j.f("ms_p95", at(MS, 0.95)); j.f("ms_max", top(MS)); j.f("over_50", over); j.f("frames_idle", idle); j.f("drawn_pct", jround(100 * n[MS] / hi(1, n[MS] + idle))); j.f("gaps", gaps);
    j.f("js_p50", mid(JS)); j.f("render_p50", mid(RD)); j.f("gap_p50", mid(GAP)); j.f("calls_p50", mid(CALLS)); j.f("tris_k_p50", n[TRIS] ? jround(v[TRIS][n[TRIS] >> 1] / 1000) : __builtin_nan(""));
    j.f("rebuild_n", n[ALL]); j.f("rebuild_quick_n", n[QUICK]); j.f("rebuild_ms_p50", mid(ALL)); j.f("rebuild_ms_max", top(ALL)); j.f("rebuild_full_n", n[FULL]); j.f("rebuild_full_ms_p50", mid(FULL)); j.f("rebuild_full_ms_max", top(FULL)); j.f("rebuild_quick_ms_p50", mid(QUICK)); j.f("rebuild_sliced_n", 0);
    j.f("move_n", n[MOVED]); j.f("move_ms_p50", mid(MOVED)); j.f("move_ms_max", top(MOVED)); j.f("edit_frames", n[EMS]); j.f("edit_ms_p50", mid(EMS)); j.f("edit_ms_p95", at(EMS, 0.95)); j.f("edit_ms_max", top(EMS)); j.f("edit_js_p50", mid(EJS)); j.f("edit_vs5p", slow);
    j.f("view_frames", n[VMS]); j.f("view_ms_p50", mid(VMS)); j.f("view_ms_p95", at(VMS, 0.95)); j.close(); if (!j.full) S.B->tellText(border::Run::Tell::record, s, 0, 0, 0);
  }
};
static Bench_* benchPerf() { static Bench_* P = 0; if (!P) { AtHome x; P = (Bench_*)halloc(sizeof(Bench_)); memset((void*)P, 0, sizeof *P); P->left = Bench_::WINDOWS; } return P; }
} }
// ---- run.cpp's calls. A frame of the page's, as rnTick left it (o: what it said). d: Drew
EX(pfFrame) void pfFrame(border::Border* B, game::Sortie* S, const Flying* F, int o, const double* d) {
  using namespace game; using namespace game::outing; const Drew& D = *(const Drew*)d; Bench_& P = *benchPerf(); if (o & Sortie::CAME) P.left = Bench_::WINDOWS; if (o & Sortie::LEFT) P.shut(*S, false);
  bench::Yard& Y = *border::yardOf(*B); if (Y.poked) { if (S->state == Sortie::HANGAR) P.open((const char*)Y.poke.p, Y.poke.n - 1); Y.poked = false; } if (S->state == Sortie::HANGAR) P.frame(*S, Y, D); if (F) perfFrame(*F, D);
}
EX(pfWindow) void pfWindow(int samples) { game::outing::SAMPLES_ = samples; } // (what its window can have: with one, no edge is smoothed at Low and Medium whatever the setting)
EX(pfFlight) void pfFlight(const Flying* F, int on) { if (on) game::outing::perfOpen(*F->S, false); else { game::outing::perfShut(*F, false); game::outing::PERF_.next = INF; } } // (its loading screen has gone; it is about to end)
EX(pfBuilt) void pfBuilt(int how, double ms) { game::outing::benchPerf()->built(how, ms); } // (the bench's vehicle built: 0 whole, 1 coarse; 2: its parts only moved)

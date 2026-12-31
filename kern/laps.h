// Timed laps of the race circuit (#1003): the start's lights, the lap being driven, and what the big screen shows. It is always there, for any car or bike that drives over the start line, in every mode; stepped with the
// flight's frame (round.h), told by the run (run.h), drawn by trackside.h.
//   There are three laps, which share the start's straight (track.h Way): which of them is being driven shows by itself, by how far round each of them you have come. A lap counts when all of it was driven: you may leave
//   the road and come back, but not gain by it (CUT)
//   The lights: whoever stands still on the grid, facing the right way, gets five red ones, one after another, then they go out. The clock starts at the line, so that a lap from a standstill and one at full speed are timed alike
#pragma once
#include "raceway.h"
namespace game {
struct Laps {
  enum { FULL, SHORT, RALLY, WAYS = ::Track::WAYS }; enum { NONE_, STARTED = 1, DONE = 2, DROPPED = 4, RED = 8, GO = 16, EARLY = 32, BACKWARDS = 64 };
  static constexpr double BESIDE = 3.5, AHEAD = 150, CUT = 25, LOST = 500, NEAR_END = 40, REACH = 11, GRID = 172, BEAT = .9, MOST = 1800; // (m: how far past the road's edge still counts as on it, how far on one may come back to it, how much more of the lap than was driven that may be; driven without getting any further: given up; how near the lap's end the line counts as its end; how far to the side the line and the grid reach, how far back the grid goes; s between the lights; s: a lap longer than that is none)
  struct On { double s, driven; bool in; } on[WAYS]; // (a lap as far as it has come, m; driven since; still possible)
  bool run, was_, stood, spent; double t, last, best[WAYS]; int no, which, news; // (run: the clock runs; no: laps done since you came; which, last: the last one; best: by the vehicle you're in, s, NaN none: the page keeps them (tell); news: counted up when the screen has something new to show)
  V3 at; double along, wait, hold, back, quiet; int reds, told; // (at, along: where it was a frame ago; reds: how many burn, 6: they have just gone out)
  static double two(double v) { return v * v; } static double nan() { return __builtin_nan(""); }
  void leave() { run = was_ = stood = spent = false; t = wait = back = 0; reds = 0; }
  void begin() { const int n = news; double b[WAYS]; memcpy(b, best, sizeof b); memset((void*)this, 0, sizeof *this); memcpy(best, b, sizeof b); last = nan(); news = n + 1; hold = 1; }
  // from the start line on: m along it, m to the right
  static double lengthwise(V3 p) { return (p.x - raceway::X0) * raceway::AX + (p.z - raceway::Z0) * raceway::AZ; } static double sideways(V3 p) { return (p.z - raceway::Z0) * raceway::AX - (p.x - raceway::X0) * raceway::AZ; }
  // the nearest of lap w to p between a and b m round it -> how far round, NaN: not on it. dir: the way it goes there
  static double nearest(const ::Track::Way& w, V3 p, double a, double b, V3* dir = 0) {
    double got = nan(), by = two(w.half + BESIDE); const double step = w.length / (w.n - 1);
    for (int k = (int)hi(0, __builtin_floor(a / step)); k < w.n - 1 && k * step <= b; k++) { const V3 q = {w.p[k].x, w.p[k].y, w.p[k].z}, d = V3{w.p[k + 1].x, w.p[k + 1].y, w.p[k + 1].z} - q; const double l = d.x * d.x + d.z * d.z, u = clampd(((p.x - q.x) * d.x + (p.z - q.z) * d.z) / l, 0, 1), e = two(p.x - q.x - d.x * u) + two(p.z - q.z - d.z * u); if (e < by && ab(p.y - q.y - d.y * u) < 12) { by = e; got = (k + u) * step; if (dir) *dir = d * (1 / __builtin_sqrt(l)); } }
    return got;
  }
  // T: the circuit, 0: none here; drives: it is a car or a bike, whole, and you are in it; chance: 0..1, for how long the reds hold
  void frame(const ::Track* T, bool drives, V3 p, V3 v, V3 ahead, double dt, double chance) {
    told = 0; if (!T || !drives) { if (was_ || run) leave(); return; } if (!(dt > 0)) return;
    const double s = lengthwise(p), side = sideways(p); if (s < -9000 || s > 9000 || ab(side) > 9000) { if (was_ || run) leave(); return; }
    if (was_ && len(p - at) > 30 + len(v) * dt * 3) leave(); /* (put somewhere else) */ const bool fresh = !was_; const V3 from = at; const double before = along; at = p; along = s; was_ = true; if (fresh) return;
    if (run) { t += dt; follow(*T, p, v, len(p - from), dt); }
    if (before < 0 && s >= 0 && ab(side) < REACH && ab(p.y - raceway::LEVEL) < 6) crossed(*T, dt * s / hi(1e-6, s - before)); else if (run && before >= 0 && s < 0 && ab(side) < REACH && t < 20) run = false; /* (back over the line at once: none begun) */
    lights(s, side, v, ahead, dt, chance);
  }
  void follow(const ::Track& T, V3 p, V3 v, double moved, double dt) {
    bool any = false; double way = INF; V3 dir = {}; /* (way: the lap that got on last) */ for (int k = 0; k < WAYS; k++) {
      On& o = on[k]; if (!o.in) continue; o.driven += moved; V3 d; const double s = nearest(T.way[k], p, o.s - 400, o.s + AHEAD, &d);
      if (s > o.s) { if (s - o.s > o.driven + CUT) o.in = false; else o.s = s, o.driven = 0; } else if (o.driven > LOST) o.in = false; if (!o.in) continue; any = true; if (s == s && o.driven < way) way = o.driven, dir = d;
    }
    if (!any || t > MOST) { run = false; told |= DROPPED; news++; return; }
    quiet = hi(0, quiet - dt); const double sp = len(v); back = way < INF && sp > 6 && dot(v, dir) < -.6 * sp ? back + dt : 0; if (back > 1.5 && quiet == 0) { told |= BACKWARDS; quiet = 10; back = 0; }
  }
  // over the line, `ago` s before this frame's end
  void crossed(const ::Track& T, double ago) {
    if (run) { int k = -1; for (int w = 0; w < WAYS; w++) if (on[w].in && on[w].s > T.way[w].length - NEAR_END && (k < 0 || on[w].driven < on[k].driven)) k = w; if (k >= 0) { which = k; last = t - ago; no++; told |= DONE; } else if (t > 8) told |= DROPPED; }
    run = true; t = ago; back = 0; for (On& o : on) o = {0, 0, true}; told |= STARTED; spent = false; reds = 0; news++;
  }
  void lights(double s, double side, V3 v, V3 ahead, double dt, double chance) {
    const bool grid = s > -GRID && s < 0 && ab(side) < 8 && ahead.x * raceway::AX + ahead.z * raceway::AZ > .8, still = len(v) < .4; if (!grid) { if (reds) news++; stood = spent = false; wait = 0; reds = 0; return; } if (spent) { if (reds == 6 && (wait += dt) > 2) reds = 0; return; }
    if (!stood) { if (!still) { wait = 0; return; } if ((wait += dt) < 1.6) return; stood = true; wait = 0; reds = 1; hold = .7 + chance * 1.6; told |= RED; return; }
    if (len(v) > 1) { spent = true; stood = false; wait = 0; reds = 0; told |= EARLY; return; } wait += dt; if (reds < 5) { if (wait >= BEAT) { wait = 0; reds++; told |= RED; } } else if (wait >= hold) { reds = 6; wait = 0; spent = true; stood = false; told |= GO; }
  }
  // ---- the times on the screen: who is on it by how fast a lap was, the quickest first. Each lap has ten teams' times to beat, and your own, by vehicle
  static constexpr int MINE = 10; struct Mine { char name[28]; double s; }; Mine mine[WAYS][MINE]; int nMine[WAYS];
  struct Row { int team; const char* name; double s; int place; }; // (team -1: yours)
  static double teams(int w, int k) { static const double FIRST[WAYS] = {124, 79, 101}, EVERY[10] = {0, .0068, .0213, .0498, .0921, .1534, .2415, .3702, .5689, .8874}; return FIRST[w] * (1 + EVERY[k]); }
  int rows(int w, Row* o) const { int n = 0; for (int k = 0; k < 10; k++) o[n++] = {k, 0, teams(w, k), 0}; for (int k = 0; k < nMine[w]; k++) o[n++] = {-1, mine[w][k].name, mine[w][k].s, 0}; for (int i = 1; i < n; i++) { const Row r = o[i]; int j = i; for (; j > 0 && o[j - 1].s > r.s; j--) o[j] = o[j - 1]; o[j] = r; } for (int i = 0; i < n; i++) o[i].place = i + 1; return n; }
  // what the page keeps: a line a time, "lap<tab>s<tab>vehicle", and "lap<tab>s" for the best of the vehicle you're in
  void tell(const char* c) {
    for (int w = 0; w < WAYS; w++) nMine[w] = 0, best[w] = nan(); while (*c) {
      const int w = *c >= '0' && *c < '0' + WAYS ? *c - '0' : -1; if (w >= 0) c++; if (*c == '\t') c++; double s = 0, f = 0; for (; *c && *c != '\t' && *c != '\n'; c++) if (*c == '.') f = 1; else if (*c >= '0' && *c <= '9') s = s * 10 + (*c - '0'), f *= 10; if (f > 0) s /= f;
      if (*c == '\t') { c++; char q[28]; int n = 0; for (; *c && *c != '\n'; c++) if (n < 27 && (u8)*c >= 32 && (u8)*c < 127) q[n++] = *c >= 'a' && *c <= 'z' ? (char)(*c - 32) : *c; q[n] = 0; if (w >= 0 && s > 0 && nMine[w] < MINE) { Mine& m = mine[w][nMine[w]++]; memcpy(m.name, q, sizeof q); m.s = s; } } else if (w >= 0 && s > 0) best[w] = s;
      while (*c && *c != '\n') c++; if (*c) c++;
    } news++;
  }
};
// (the World's: one circuit, and one who is timed on it)
static Laps TIMED;
}
// the race circuit's grid in this World: its k-th place, x, y, z, and the way to face; 0: no circuit here (k -1: the first, with no World to ask: New York's)
EX(rwGrid) double* rwGrid(int k) { if (k < 0) k = 0; else if (!game::raceway::here()) return 0; const game::V3 p = game::raceway::grid(k); static double o[4]; o[0] = p.x; o[1] = p.y; o[2] = p.z; o[3] = game::raceway::HEADING; return o; }
// (tests: the laps stepped by hand, one who drives there being so: where, how fast, which way it faces, the time, the chance -> told, reds, the clock runs, its time, laps done, which, how long, the grid's first row's times)
EX(rwLap) double* rwLap(double x, double y, double z, double vx, double vz, double ax, double az, double dt, double chance) { game::Laps& L = game::TIMED; L.frame(game::raceway::track(), dt >= 0, {x, y, z}, {vx, 0, vz}, {ax, 0, az}, dt, chance); static double o[8]; const double v[8] = {(double)L.told, (double)L.reds, (double)L.run, L.t, (double)L.no, (double)L.which, L.last, L.back}; memcpy(o, v, sizeof o); return o; }
// (what the page would tell; -> how many times are on the screen for a lap, then team, s, place each)
EX(rwTimes) double* rwTimes(const char* text, int lap) { game::Laps& L = game::TIMED; L.tell(text); game::Laps::Row R[10 + game::Laps::MINE]; const int n = L.rows(lap, R); static double o[2 + 3 * 20]; o[0] = n; o[1] = L.best[lap]; for (int k = 0; k < n; k++) { o[2 + k * 3] = R[k].team; o[3 + k * 3] = R[k].s; o[4 + k * 3] = R[k].place; } return o; }

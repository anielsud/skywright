// Settings > Frame pacing: whether a flight frame is to be started now (src/pacer.js, which has the fences and keeps the telemetry). The page gives the time, the mode and how many
// frames are still on the GPU.
#pragma once
#include "mem.h"
#include "logbook.h"
namespace game {
struct Pace {
  static constexpr int N = 1; static constexpr double STEADY_FPS = 30, GIVE_UP = 500; // (N: unfinished frames allowed when starting one; waited GIVE_UP ms in a row: start anyway, a lost context never wedges the game)
  enum { OFF, SMOOTH, STEADY }; enum { GO, SKIP_QUEUE, SKIP_HOLD };
  double prevTick, minDt, lastDraw, prevDraw, waitT0; // (NaN: none)
  PaceTally win, fl; char text[1024]; // (the counts of flight_perf's window and of flight_end's whole flight: logbook.h; text: one of them taken)
  void begin() { prevTick = lastDraw = prevDraw = waitT0 = __builtin_nan(""); minDt = INF; }
  // now: the rAF's time; t: the clock; active: in a flight; q: frames unfinished
  int tick(double now, double t, int mode, bool active, int q) {
    if (prevTick == prevTick) { const double d = now - prevTick; if (d > 4 && d < minDt) minDt = d; } prevTick = now;
    if (!active || mode == OFF) return GO;
    if (q > N) { if (waitT0 != waitT0) waitT0 = t; if (t - waitT0 < GIVE_UP) return SKIP_QUEUE; }
    waitT0 = __builtin_nan("");
    if (mode == STEADY && lastDraw == lastDraw) { const double vs = minDt < INF ? minDt : 1000.0 / 60, k = hi(1, jround(1000 / STEADY_FPS / vs)); if (now - lastDraw < k * vs - vs / 2) return SKIP_HOLD; }
    return GO;
  }
  void drawn(double now) { prevDraw = lastDraw; lastDraw = now; }
  void undrawn() { lastDraw = prevDraw; }
  void reset() { lastDraw = waitT0 = __builtin_nan(""); }
};
EX(pzNew) Pace* pzNew() { Pace* P = (Pace*)halloc(sizeof(Pace)); memset((void*)P, 0, sizeof *P); P->begin(); return P; }
EX(pzTick) int pzTick(Pace* P, double now, double t, int mode, int active, int q) { return P->tick(now, t, mode, active != 0, q); }
EX(pzBegin) void pzBegin(Pace* P, double now) { P->drawn(now); }
EX(pzUndrawn) void pzUndrawn(Pace* P) { P->undrawn(); }
EX(pzReset) void pzReset(Pace* P) { P->reset(); }
// the counts (which: 0 the window, 1 the flight)
EX(pzOpen) void pzOpen(Pace* P, int which, int mode) { (which ? P->fl : P->win).open(mode); }
EX(pzFrame) void pzFrame(Pace* P, int ahead, double raw, double most) { P->win.frame(ahead, raw, most); P->fl.frame(ahead, raw, most); }
EX(pzSkip) void pzSkip(Pace* P, int queue) { P->win.skip(queue != 0); P->fl.skip(queue != 0); }
EX(pzLat) void pzLat(Pace* P, double ms) { P->win.late(ms); P->fl.late(ms); }
EX(pzTake) char* pzTake(Pace* P, int which, int mode) { PaceTally& T = which ? P->fl : P->win; if (!T.on) return 0; Json j; j.start(P->text, sizeof P->text); j.open(); T.take(j, mode, which ? "flight_" : ""); j.close(); return P->text; }
}

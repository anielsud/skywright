// The wind tunnel (../tunnelRun.h; the page: src/page/tunnelPage.js). Its part of the border (../border.h; how to fill it in: src/link.js)
//   shown  open; ready: its opening screen may go      gain, rate: the wind's sound      lines: of smoke      kg (lift, drag, side push, weight: rounded as they're read), label (there, x, y: each arrow's), labelSays 1 enough to fly, 2 pushing down
//          what is noted when it's left: fps, maxV (km/h), maxMach, aoaMin, aoaMax (99, -99: none), stalled, pivot, sweeps, controls, flaps, studied, pitchSays, yawSays, stallAt
//   told   opened sliderV, angle, scale, flaps there, { name, track }      gone
//          values V, Mach, its word, angle, sideslip, free, elevator, ailerons, rudder, air, smoke, flaps, sweeping: what the controls say      slid k, v: a slider moved by itself
//          read: the gauges, verdicts and tips      chart: its points, for a canvas as big as is given (TunRun::chart)
//   given  the view's size and the chart's
//   heard  op which (TunRun O_*), a, b, c: a slider, a button, a drag      held: a slider of the free pivot's
#define WIND_SHOWS(X, R) X(open) X(ready) X(gain) X(rate) X(lines) R(kg, 4) R(label, 12) X(labelSays) X(fps) X(maxV) X(maxMach) X(aoaMin) X(aoaMax) X(stalled) X(pivot) X(sweeps) X(controls) X(flaps) X(studied) X(pitchSays) X(yawSays) X(stallAt)
#define WIND_TELLS(X, F) X(opened) X(gone) X(values) X(slid) X(read) X(chart)
#define WIND_TAKES(X, R) X(wide) X(high) X(chartW) X(chartH)
#define WIND_HEARS(X, F) X(op) X(held)
SECTION(Wind, WIND, 7, 0)
struct WindTells {
  using R_ = ::game::TunRun; using T = Wind::Tell; Border& B; R_& R;
  void values() { R.said(); const auto& d = R.d; B.tell(T::values, d.V, d.saidM, d.said, d.saidAoa, d.saidBeta, d.pivot, d.elev, d.ail, d.rud, d.air, d.mode, d.flaps, d.sweeping); }
  void slid(int k) { B.tell(T::slid, k, k == 1 ? R.d.aoa : R.d.beta); }
  void read() {
    const auto& d = R.d; B.tell(T::read, d.L, d.D, d.W, d.liftSays, d.liftLooks, d.liftBar, d.dragOver, d.ld, d.ldSays, d.ldLooks, d.stallAt, d.stallSharp, d.liftMax, d.studied ? d.pitchSays : -1, d.studied ? d.yawSays : -1, d.stalled, d.boom, d.ntips, d.tips[0], d.tips[1], d.tips[2]);
  }
  void chart() { const auto& t = B.take<Wind>(); R.chartW = t.chartW; R.chartH = t.chartH; if (!(t.chartW > 0 && t.chartH > 0)) return; const double* c = R.chart(R.mass, t.chartW, t.chartH); B.send((i32)T::chart, 0, B.flight, c, 15 + (int)c[14] * 2, 0, 0, false); }
  // a slider, a button or a drag, and what of the screen it changes at once
  void press(int op, double a, double b, double c) {
    if (op < R_::O_SLIDE || op > R_::O_DOLLY || ((op == R_::O_ROTATE || op == R_::O_PAN) && !(c > 0)) || (op == R_::O_DOLLY && !(a > 0))) return; const bool was = R.d.pivot != 0; if (op == R_::O_PIVOT) { if (a == 2) a = !was; /* (2: the other way, whatever the page has seen of the last press) */ if ((a != 0) == was) return; } R.act(op, a, b, c);
    switch (op) {
      case R_::O_CLEAR: chart(); break;
      case R_::O_SWEEP: if (was) slid(2); slid(1); values(); break;
      case R_::O_PIVOT: if (a == 0) { slid(1); slid(2); } values(); break;
      case R_::O_NUDGE: case R_::O_ROTATE: case R_::O_PAN: case R_::O_DOLLY: break;
      default: values();
    }
  }
  static double kg(double n) { const double a = ab(n), v = a >= 100 ? jround(n / 10) * 10 : __builtin_copysign(fl(a + 0.5), n); return v; } // (as the page reads weights out)
  // before a frame (sizes), and after it (frame; lines: of smoke)
  void sizes() { const auto& t = B.take<Wind>(); if (t.high > 0) { R.d.wpx = t.wide; R.d.hpx = t.high; } }
  void frame(int lines) {
    const auto& d = R.d; const int e = (int)d.events; if (e & R_::E_SLIDE) slid(1); if (e & R_::E_SWEPT) values(); if (e & R_::E_SHOW) { read(); chart(); if (e & R_::E_VALUES) values(); }
    const auto& t = B.take<Wind>(); if (t.chartW != R.chartW || t.chartH != R.chartH) chart();
    auto& S = B.show<Wind>(); S.gain = (float)d.gain; S.rate = (float)d.rate; S.lines = (float)lines; const double w[4] = {d.L, d.D, ab(d.Fw[0] / 9.81), d.W}; for (int k = 0; k < 4; k++) S.kg[k] = (float)kg(w[k]); for (int k = 0; k < 12; k++) S.label[k] = (float)d.label[k]; S.labelSays = (float)d.labelSays;
    S.fps = d.timed > 0 ? (float)jround(1000 / (d.msSum / d.timed)) : 0; S.maxV = (float)jround(d.maxV * 3.6); S.maxMach = (float)(jround(d.maxMach * 100) / 100); S.aoaMin = (float)jround(d.aoaMin); S.aoaMax = (float)jround(d.aoaMax); S.stalled = d.logStalled != 0; S.pivot = d.logPivot != 0; S.sweeps = (float)d.sweeps; S.controls = d.logControls != 0; S.flaps = d.logFlaps != 0;
    S.studied = d.studied != 0; S.pitchSays = (float)d.pitchSays; S.yawSays = (float)d.yawSays; S.stallAt = (float)d.stallAt;
  }
};
static void hear(Border& B, Wind::Hear what, const Rec& r) {
  auto* R = B.its<::game::TunRun>(Wind::NO); if (!R) return; WindTells W{B, *R}; if (what == Wind::Hear::held) R->d.held = r[0] != 0; else if (what == Wind::Hear::op) W.press((int)clampd(r[0], -1, 99), r[1], r[2], r[3]);
}
// it's open (R; text: { name, track }; flaps: whether it has any), it's ready, it's shut
EX(wnOpen) void wnOpen(Border* B, ::game::TunRun* R, const char* text, int flaps, double mass) { B->with[Wind::NO] = R; R->mass = mass; R->chartW = R->chartH = 0; R->said(); auto& S = B->show<Wind>(); S.open = 1; S.ready = 0; B->tellText(Wind::Tell::opened, text, R->d.sliderV, R->d.aoa, R->d.scaleN, flaps); WindTells{*B, *R}.values(); }
EX(wnReady) void wnReady(Border* B) { B->show<Wind>().ready = 1; }
EX(wnShut) void wnShut(Border* B) { B->with[Wind::NO] = nullptr; auto& S = B->show<Wind>(); S.open = S.ready = 0; B->tell(Wind::Tell::gone); }
// a frame of it, with what the screen is before it and what it's told after (../tunnelRun.h tunFrame: the same, for what has no page)
EX(wnFrame) void wnFrame(Border* B, ::game::TunRun* R, double* d, const i32* n, ::game::Flow* flow, double dt, double now, double budget) { WindTells W{*B, *R}; W.sizes(); { ::game::Vehicle A = ::game::fresh(d, n); ::game::Flight f(A); R->frame(f, flow, dt, now, budget); } W.frame(flow ? flow->active : 0); }
// a press by a tool's hand
EX(wnPress) void wnPress(Border* B, ::game::TunRun* R, int op, double a, double b, double c) { WindTells{*B, *R}.press(op, a, b, c); }

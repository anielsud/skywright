// The vehicle on the hangar's bench, as it moves and stands there: the control check shown (its surfaces and its people's hands, by the numbers bench.h check works out), and what it stands on. The website (src/hangar.js, vesselK.js) and the
// app (tools/native/app/figure.cpp, yardHost.cpp) ask the same.
//   parkRows   what the works must know to move it (vehicleAbout's rows), of the design on the bench, n parts of it: where they are, where its strips' are. A strip's deflection is its Surf's delta: they lie in the bench's own list
//   parkStep   a frame of it, dt s on: S: the vehicle built with those rows, A: its people (0: none)
//   hgStood    what it stands on (stands.h hgStand's rows): the bench's design built as V, or (picture) the one whose picture is wanted
//   hgGhost    a part by itself as designRows has one: what's being put on is drawn of it
#pragma once
namespace game { namespace bench {
static constexpr double THROTTLE_ = 1, STEERS = 1.2; // (how the check has the throttle; how far the hands turn the wheel)
EX(parkRows) const uptr* parkRows(int n) {
  build::Flown* F = anew<build::Flown>(n + 1); Vec<double> at = {}; const int one = sizeof(Surf) / 8, delta = __builtin_offsetof(Surf, delta) / 8; int s = 0;
  for (int k = 0; k < n; k++) {
    F[k] = {0, -1, 0, -1, -1, -1, 0, 0, -1}; const Fact* f = B.has(k) ? factOf(B.P.p[k].id) : 0; if (!f) continue; F[k].on = 1; F[k].strips = at.n; F[k].nstrips = f->surfs;
    for (int i = 0; i < (int)f->surfs; i++, s++) { const double q = s * one + delta; if (F[k].aileron < 0 && (int)FACES[(int)f->surf + i].role == R_AILERON) F[k].aileron = q; at.push(q); }
  }
  at.push(0); uptr* o = anew<uptr>(2); o[0] = (uptr)F; o[1] = (uptr)at.p; return o;
}
EX(parkStep) void parkStep(Yard* Y, Vessel* S, Aboard* A, double dt) {
  Hangar& H = Y->H; if (!H.in.flies || !S->C) return; const Hangar::Out& o = H.out; dt = clampd(dt, 0, 0.1); const double steer = -(o.roll + o.yaw) * STEERS, g[6] = {dt, 1, o.flaps, 0, 0, steer}, c[5] = {o.pitch, o.roll, o.yaw, THROTTLE_, steer};
  S->turn((const double*)B.S.p, 0, g, false); if (A && A->pose(rowsOf(S->S.root), c, 0, dt)) H.in.posed = 1; // (its people still move: another frame)
}
EX(hgStood) const double* hgStood(int picture, void* V) { return picture ? hgStand(POSE.P.p, POSE.P.n, POSE.up, 0, V, 0, 0) : hgStand(B.P.p, B.P.n, B.upright, 0, V, 0, 0); }
EX(hgPlacing) int hgPlacing(Yard* Y) { return Y->H.placing; } // (which part that is; -1: none)
EX(hgGhost) const double* hgGhost(int id) { const Part p = {id, 0, 0, -1, {0, 0, 0}, {0, 0, 0, 1}, {1, 1, 1}, NIL, NIL}; double* o = anew<double>(game::outing::PART_IN); ::designRows(&p, 1, o); return o; }
}}

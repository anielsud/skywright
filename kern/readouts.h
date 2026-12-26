// Readouts, the game's side (src/readoutsK.js; the page: src/hud.js, src/gvision.js): the units, which fields show, the warnings, distances and markers, written into the border
// (kern/border/readouts.h) for the page to draw. No words here: the page has them. And the minimap's sheet, for a page that can't see the game's memory: in pieces, only what has changed.
// As often as the page wrote them when it worked them out itself (#469): numbers, lamps and map 10 times a second; attitude ball, stick and target arrow 20; the rocket's ladder, the haze and
// the name tags every frame.
#pragma once
#include "border.h"
#include "fmath.h"
#include "jsmath.h"
namespace game {
// what it is given, all doubles (X: one, R: a row), by name (roNames)
#define RO_IN(X, R) X(metric) X(tagsMetric) X(isCar) X(isBoat) X(isHeli) X(speed) R(at, 3) R(v, 3) R(q, 4) X(ground) X(north) X(airFx) X(mach) X(skin) X(hasRetract) X(gearDown) X(gearT) X(gearParts) X(land) X(flaps) X(brake) X(svcBrake) X(hand) \
  X(hasSmoke) X(smokeOn) X(stalled) X(stallLamp) X(abOn) X(burning) X(burnMin) X(dead) X(g) X(throttle) X(reversing) X(rev) X(roll) X(pitch) X(yaw) X(rocket) R(camAt, 3) R(camQ, 4) R(proj, 16) X(camLadder) X(inside) \
  X(mission) X(mDone) X(mTime) X(mIdx) X(mScore) X(mVs) R(rwy, 8) X(hasTarget) R(target, 3) X(nRings) R(rings, 36) X(nOthers) R(others, 20) X(nTags) R(tags, 30) R(look, 6)
struct RoIn {
#define X_(n) double n;
#define R_(n, k) double n[k];
  RO_IN(X_, R_)
#undef X_
#undef R_
};
struct RoState {
  static constexpr int PART = 32 << 10, SLOW = 1, MID = 2, HIDDEN = 4; // (PART: a piece of the sheet, bytes)
  RoIn in; double tSlow, tMid, x0, z0; i32 map, side, gen, pieces, pend[4]; u8 part[PART]; // (map, x0, z0, side: the sheet being sent; pend: what's left of it: x0, y0, x1, y1)
};
// x to d decimals as toFixed rounds it (exactly, the halves away from 0), as a whole number of tenths or hundredths: the page divides it back. (-0: it was under 0)
static double roFixed(double x, double m) {
  const double a = ab(x), p = a * m, c = 134217729.0 * a, h = c - (c - a), l = a - h, e = (h * m - p) + l * m, f = fl(p), r = (p - f - 0.5) + e >= 0 ? f + 1 : f; return x < 0 ? -r : r;
}
static void roProject(const RoIn& in, V3 p, double* o) { // (three's Vector3.project, the camera's own numbers)
  const V3 d = p - V3{in.camAt[0], in.camAt[1], in.camAt[2]}, v = rot(d, Qt{-in.camQ[0], -in.camQ[1], -in.camQ[2], in.camQ[3]}); const double* e = in.proj; const double w = 1 / (e[3] * v.x + e[7] * v.y + e[11] * v.z + e[15]);
  for (int k = 0; k < 3; k++) o[k] = (e[k] * v.x + e[k + 4] * v.y + e[k + 8] * v.z + e[k + 12]) * w;
}
// which of the page's writes are due
static int roTick(border::Border& B, RoState& S, double ms) {
  if (B.take<border::Readouts>().hidden != 0) return RoState::HIDDEN; const bool slow = ms - S.tSlow >= 100, mid = ms - S.tMid >= 50;
  if (mid) S.tMid = ms; if (slow) S.tSlow = ms; return (slow ? RoState::SLOW : 0) | (mid ? RoState::MID : 0);
}
static void roFrame(border::Border& B, RoState& St, int due) {
  const RoIn& in = St.in; border::Readouts::Shows& S = B.show<border::Readouts>(); const Qt q = {in.q[0], in.q[1], in.q[2], in.q[3]};
  for (int k = 0; k < 6; k++) S.look[k] = in.look[k]; // (what heavy g does to sight: kern/cockpit.h Sight)
  int nt = 0; // name tags: where on the screen (0..1), how far, in what
  for (int i = 0; i < (int)in.nTags && i < 5; i++) { const double* t = in.tags + i * 6; if (t[1] == 0) continue; const V3 p = {t[2], t[3] + t[5] * 0.8 + 2, t[4]}; const double d = len(p - V3{in.camAt[0], in.camAt[1], in.camAt[2]}); double n[3]; roProject(in, p, n);
    if (n[2] > 1 || ab(n[0]) > 1.1 || ab(n[1]) > 1.1 || d > 15000) continue; float* o = S.tags + nt++ * 5; const int unit = in.tagsMetric == 0 ? 2 : d < 1000 ? 0 : 1; o[0] = t[0]; o[1] = (n[0] + 1) / 2; o[2] = (1 - n[1]) / 2; o[3] = unit; o[4] = unit == 0 ? jround(d) : roFixed(d / (unit == 1 ? 1000 : 1852), 10); }
  S.nTags = nt;
  if (due & RoState::HIDDEN) return;
  const V3 v = {in.v[0], in.v[1], in.v[2]}, f = rot({0, 0, -1}, q);
  // the rocket's pitch ladder: only in the views that fly it, and the page draws it from the camera's turn and lens
  const bool ladder = in.rocket > 0.5 && in.dead == 0 && in.camLadder != 0; S.ladder = ladder; S.inside = ladder && in.inside != 0;
  for (int k = 0; k < 4; k++) S.camQ[k] = ladder ? in.camQ[k] : 0; for (int k = 0; k < 16; k++) S.proj[k] = ladder ? in.proj[k] : 0;
  const V3 lf = ladder ? f : V3{0, 0, 0}, lv = ladder ? v : V3{0, 0, 0}; S.fwd[0] = lf.x; S.fwd[1] = lf.y; S.fwd[2] = lf.z; S.vel[0] = lv.x; S.vel[1] = lv.y; S.vel[2] = lv.z;
  if (!(due & (RoState::SLOW | RoState::MID))) return;
  // the attitude ball, the controls as they are, the arrow to what's aimed at
  { const V3 up = rot({0, 1, 0}, q), right = cross(f, up); S.pitch = fasin(clampd(f.y, -1, 1)); S.bank = jatan2(-right.y, up.y); }
  const bool wheels = in.isCar != 0 || in.isBoat != 0; const double t = clampd(in.throttle, 0, 1); S.thr = t; S.thrShows = wheels && in.reversing != 0 && in.rev > 0.02 ? 2 : t > 0.995 ? 1 : 0; S.thrPct = jround(t * 100); S.thrName = in.isHeli != 0 ? 0 : wheels ? 1 : 2; S.drives = in.isCar != 0 ? 1 : in.isBoat != 0 ? 2 : 0;
  S.stickX = clampd(in.roll, -1, 1); S.stickY = clampd(in.pitch, -1, 1); S.rudder = clampd(in.yaw, -1, 1);
  { bool on = false; double angle = 0; if (in.hasTarget != 0) { double n[3]; roProject(in, {in.target[0], in.target[1], in.target[2]}, n); const bool behind = n[2] > 1; on = !(!behind && ab(n[0]) < 0.9 && ab(n[1]) < 0.9); if (on) angle = jatan2(behind ? n[1] : -n[1], behind ? -n[0] : n[0]); } S.arrow = on; if (on) S.angle = angle; }
  if (!(due & RoState::SLOW)) { S.midNo++; return; }
  // units: 0 metric, 1 road (cars, unless metric), 2 imperial
  const int units = in.metric != 0 ? 0 : in.isCar != 0 || in.isBoat != 0 ? 1 : 2; const double uSpd = units == 0 ? 3.6 : units == 1 ? 2.23694 : 1.94384, uAlt = units == 0 ? 1 : 3.28084, uVs = units == 0 ? 1 : 196.85; S.units = units;
  S.spd = jround(in.speed * uSpd);
  const double y = in.at[1], agl = y - in.ground; const bool hi_ = units == 0 ? y >= 10000 : y * uAlt >= 100000; // (up high: km, or miles above 100,000 ft, so the numbers stay readable on the way to space)
  S.high = hi_; S.altDec = !hi_ || (units == 0 && !(y < 100000)) ? 0 : 1; S.alt = !hi_ ? jround(y * uAlt) : roFixed(units == 0 ? y / 1000 : y / 1609.344, S.altDec != 0 ? 10 : 1);
  S.aglOn = !hi_ && agl < 300; S.agl = S.aglOn != 0 ? jround(hi(0, agl - 2) * uAlt) : 0;
  const bool fast = units != 0 && ab(v.y) > 100; S.fast = fast; S.vs = jround(v.y * (fast ? 3.28084 : uVs)); // (a rocket's thousands of feet per minute: feet per second instead)
  { const double h = jround(jatan2(f.x, -f.z) * (180 / 3.141592653589793) + in.north + 720); S.hdg = h - __builtin_trunc(h / 360) * 360; }
  const double M = in.airFx > 0.05 ? in.mach : 0; // (no Mach number in a vacuum)
  S.machOn = M > 0.5; if (M > 0.5) { S.mach = roFixed(M, 100); S.machHue = M >= 1 ? 1 : M > 0.85 ? 2 : 0; }
  S.skinOn = in.skin > 45; if (in.skin > 45) { S.skin = jround(units == 0 ? in.skin : in.skin * 1.8 + 32); S.skinHue = in.skin > 900 ? 1 : in.skin > 500 ? 2 : in.skin > 220 ? 3 : 0; }
  // lamps: a bit each, lit and shown
  const bool brake = in.brake > 0.5 || in.svcBrake > 0.5 || in.hand > 0.5, ab_ = in.abOn != 0 || in.burning != 0, super = M >= 1;
  S.lit = (in.hasRetract != 0 && in.gearDown != 0 ? 1 : 0) | (in.flaps > 0 ? 2 : 0) | (brake ? 4 : 0) | (in.smokeOn != 0 ? 8 : 0) | (ab_ ? 16 : 0) | (super ? 32 : 0);
  S.shown = (in.gearParts != 0 && in.land == 0 ? 1 : 0) | (in.land == 0 ? 2 : 0) | (in.hasSmoke != 0 ? 4 : 0) | (in.stalled != 0 && in.stallLamp != 0 ? 8 : 0) | (ab_ ? 16 : 0) | (super && in.dead == 0 ? 32 : 0);
  S.gear = in.hasRetract == 0 ? 3 : in.gearT > 0.95 ? 0 : in.gearT < 0.05 ? 1 : 2; S.flaps = (int)in.flaps; // (the page has the settings' degrees)
  S.rocketLit = in.burning != 0; S.burn = in.burning != 0 ? roFixed(hi(0, in.burnMin), 1) : 0;
  S.g = roFixed(in.g, 10); S.gUnder = in.g < 0; S.gWarn = ab(in.g) > 6;
  // the mode's line: 1 the ring race, 2 the landing
  S.mission = (int)in.mission; S.mDone = in.mDone != 0; S.mIdx = (int)in.mIdx; S.mTime = in.mission == 1 ? roFixed(in.mTime, 10) : 0; S.mScore = in.mDone != 0 && in.mission == 2 ? in.mScore : 0; S.mDown = in.mVs == in.mVs && in.mission == 2; S.mVs = S.mDown != 0 ? roFixed(in.mVs, 10) : 0; for (int k = 0; k < 8; k++) S.rwy[k] = in.rwy[k];
  // the minimap: where you are and head, the rings, the others
  S.x = in.at[0]; S.z = in.at[2]; S.heading = jatan2(f.x, -f.z);
  S.nRings = in.nRings; S.ringAt = (int)in.mIdx; for (int k = 0; k < 36; k++) S.rings[k] = k < (int)in.nRings * 3 ? in.rings[k] : 0;
  S.nOthers = in.nOthers; for (int k = 0; k < 20; k++) S.others[k] = k < (int)in.nOthers * 4 ? in.others[k] : 0;
  S.slowNo++;
}
// the sheet (map: which map it is, a number; side pixels a side; its corner and span, m; news: what is new of it since it was last taken). A page that reads the game's memory
// is told what's new; one that can't (pieces) is sent it, a piece a frame, the whole after the sheet moves or is another
static void roSheet(border::Border& B, RoState& St, const u8* px, int map, int side, double x0, double z0, double span, const i32* news) {
  border::Readouts::Shows& S = B.show<border::Readouts>(); const bool pieces = B.take<border::Readouts>().pieces != 0, fresh = news[2] > news[0];
  const bool other = map != St.map || side != St.side || x0 != St.x0 || z0 != St.z0, turned = pieces != (St.pieces != 0); St.map = map; St.side = side; St.x0 = x0; St.z0 = z0; St.pieces = pieces; i32* p = St.pend;
  if (!pieces) { p[0] = p[2] = 0; if (!fresh && !other && !turned) return; S.side = side; S.x0 = x0; S.z0 = z0; S.span = span; const bool all = other || turned; S.news[0] = all ? 0 : news[0]; S.news[1] = all ? 0 : news[1]; S.news[2] = all ? side : news[2] - news[0]; S.news[3] = all ? side : news[3] - news[1]; S.sheetNo++; return; }
  if (other || turned) { St.gen++; p[0] = p[1] = 0; p[2] = p[3] = side; }
  else if (fresh) { const bool none = p[2] <= p[0] || p[3] <= p[1]; p[0] = none ? news[0] : (i32)lo(p[0], news[0]); p[1] = none ? news[1] : (i32)lo(p[1], news[1]); p[2] = none ? news[2] : (i32)hi(p[2], news[2]); p[3] = none ? news[3] : (i32)hi(p[3], news[3]); }
  const int w = p[2] - p[0], left = p[3] - p[1]; if (w <= 0 || left <= 0 || B.free() < 3 * RoState::PART) return; /* (a page behind with its reading: the sheet waits, and leaves room for events) */ const int h = (int)lo(left, hi(1, RoState::PART / (w * 4)));
  for (int k = 0; k < h; k++) memcpy(St.part + k * w * 4, px + ((p[1] + k) * side + p[0]) * 4, w * 4);
  if (B.tellBytes(border::Readouts::Tell::sheet, St.part, (u32)(w * h * 4), St.gen, p[0], p[1], w, h, side, x0, z0, span, h == left)) p[1] += h;
}
EX(roNames) const char* roNames() {
#define X_(n) #n " "
#define R_(n, k) #n ":" #k " "
  return RO_IN(X_, R_);
#undef X_
#undef R_
}
EX(roNew) RoState* roNew(border::Border* B) { RoState* S = (RoState*)halloc(sizeof(RoState)); memset((void*)S, 0, sizeof *S); S->tSlow = S->tMid = -1e9; S->map = -1; B->with[border::Readouts::NO] = S; return S; }
EX(roEnd) void roEnd(RoState* S) { hfree(S); }
EX(roPieces) int roPieces(border::Border* B) { return B->take<border::Readouts>().pieces != 0; }
EX(roAt) double* roAt(RoState* S) { return (double*)&S->in; }
EX(roTick) int roTickX(border::Border* B, RoState* S, double ms) { return roTick(*B, *S, ms); }
EX(roFrame) void roFrameX(border::Border* B, RoState* S, int due) { roFrame(*B, *S, due); }
EX(roSheet) void roSheetX(border::Border* B, RoState* S, const u8* px, int map, int side, double x0, double z0, double span, const i32* news) { roSheet(*B, *S, px, map, side, x0, z0, span, news); }
}

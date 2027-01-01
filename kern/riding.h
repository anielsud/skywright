// Riding a train (#232), on foot: into one that stands at a stop, out of it at a stop, and the view while it runs. (Driving one: not yet.)
//   nears    the car someone at f could step into: one of a train that takes people, standing, with a stop still to come. From the ground beside it, its platform, or the street under an elevated line (the stairs up aren't built)
//   step     where the car they are in has got to. It is found by its place, not by its train's number: that starts again with the streets' clock
//   out      where to step out to: a platform beside it, else the ground beside it or under it
// The last stop is as far as anyone rides, unless there's a good way still to go: then to the edge of the map, and from there they are back where they got in.
#pragma once
#include "trainsMeet.h"
#include "trainsDrive.h"
#include "cameras.h"
namespace game { namespace trains {
struct Ride {
  enum { NOTHING, RIDES, LOST }; enum { AHEAD, WINDOW, OUTSIDE, VIEWS };
  double on, view, stands, last, dark, over, open, off, known, mine; V3 from; /* (stands: it is at a stop; last: there's none after this one, and not much track; over: it is about to leave the map; open: it stands where there's somewhere to step out to; known: which train it is has been looked up; mine: they drive it; off: just out of it, the view starts afresh; from: where they got in; dark: it is under the ground, and there is no tunnel drawn there) */ i32 leg, car, make, which_; /* (which_: of its leg's trains, by near()'s count) */ V3 at, way, head, headWay; double v, half, len;
  static bool takes(int kind) { return kind != FREIGHT && kind != GOODS; }
  // is there a stop past s on it
  static bool more(const Leg& l, double s) { for (int k = 0; k < l.stops; k++) if (l.stop[k] / 10.0 > s + 30) return true; return false; }
  static bool goesOn(const Leg& l, double s) { return more(l, s) || l.len - s > 1000; }
  static double front(const Trains& T, int leg, double clock, int which) { const Leg& l = T.L[leg]; if (Drive::drives(T, leg, fl((clock - l.first) / l.every) - which)) return T.mine.s; double t = clock - l.first; t -= fl(t / l.every) * l.every; return l.front(t + which * (double)l.every); }
  // how far from f to the car, over the ground: INF, it isn't to be got into from there
  static double reach(V3 f, int make, V3 p, V3 d) {
    const Look& K = LOOK[make]; const V3 e = f - p; const V3 w = unit(V3{d.x, 0, d.z}); const double al = hi(0, ab(e.x * w.x + e.z * w.z) - K.len / 2), ac = hi(0, ab(e.x * w.z - e.z * w.x) - K.half), q = hyp2(al, ac); return e.y > 3 || e.y < -16 ? INF : e.y > -2.5 ? q : q < 9 ? 1 + q * .15 : INF; /* (from down in the street: the stairs) */
  }
  static bool nears(const Trains& T, double clock, V3 f, double most, Ride& r) {
    double best = most; bool any = false; T.near(clock, f, 40, [&](int leg, int which, int j, int make, u32, V3 p, V3 d, bool, bool, double v) {
      const Leg& l = T.L[leg]; if (!takes(l.kind) || make == W_BLM || (make >= L_ELECTRIC && make <= F_CONTAINER) || make == L_SPB || make == L_BRB || make == L_STEAM || make == L_ELECTRIC_DOWN || ab(v) > .2) return; const double q = reach(f, make, p, d); if (!(q < best) || !goesOn(l, front(T, leg, clock, which))) return;
      best = q; any = true; r.from = f; r.leg = leg; r.car = j; r.make = make; r.at = p; r.way = d; r.v = v; r.half = LOOK[make].half; r.len = LOOK[make].len; });
    return any;
  }
  // false: it isn't there any more
  bool step(const Trains& T, double clock) {
    double best = 1e9; int which = 0; V3 to = at; T.near(clock, at, 160, [&](int l, int k, int j, int, u32, V3 p, V3 d, bool, bool, double v_) { if (l != leg || j != car) return; const V3 e = p - at; if (dot(e, e) < best) { best = dot(e, e); to = p; way = d; v = v_; which = k; } }); if (best > 150 * 150) return false;
    at = to; double far = -1; headWay = way; T.near(clock, at, 420, [&](int l, int k, int, int m, u32, V3 p, V3 d, bool first, bool, double) { if (l == leg && k == which && first) { far = 1; head = p; headWay = d * (T.L[leg].back ? -1 : 1); head = p + headWay * (LOOK[m].len / 2 + .4); } }); if (far < 0) { head = at + way * (len / 2); }
    const Leg& l = T.L[leg]; const double s = front(T, leg, clock, which); which_ = which; last = !goesOn(l, s); over = l.len - s < 120 && !more(l, s); const bool was = stands != 0; stands = ab(v) < .2; if (stands == 0) open = 0; else if (!was) { V3 p; double a; open = out(p, a); } return true;
  }
  // -> 0: nowhere at all
  bool out(V3& p, double& facing) const {
    const V3 w = unit(V3{way.x, 0, way.z}), side = {w.z, 0, -w.x}; double best = INF; for (int s = -1; s < 2; s += 2) for (int i = -2; i <= 2; i++) for (int k = 0; k < 12; k++) {
      const double a = half + .9 + (k < 4 ? k * .7 : 2.1 + (k - 3) * 2.5), x = at.x + side.x * a * s + w.x * i * len * .2, z = at.z + side.z * a * s + w.z * i * len * .2; const At g = envGround(x, z, at.y + 2.6); if (g.type == T_WATER || !(g.h > -1e3)) continue; const double y = g.h - at.y; bool wall = false; const Row<Upright>& W = HITS.walls(x, z, 1); for (int q = 0; q < W.n && !wall; q++) { const Upright& b = W.p[q]; if (g.h > b.y1 || g.h + 1.6 < b.y0) continue; const double dx = x - b.x, dz = z - b.z; wall = ab(dx * b.ux + dz * b.uz) < b.hl + .4 && ab(dz * b.ux - dx * b.uz) < b.hw + .4; } if (wall) continue;
      const double cost = (y > 4 ? INF : y > 2 ? 40 : y > -.6 ? 0 : y > -2.5 ? 2 : 8 - y) + a * .5 + ab(i) * .3; if (cost < best) { best = cost; p = {x, g.h, z}; const V3 f = w * (dot(w, headWay) < 0 ? -1 : 1) + side * (s * .12); facing = jatan2(-f.x, -f.z); /* (along the train, just turned from it: the eye behind them is then beside it) */ } }
    return best < INF;
  }
  // where the eye is and which way it looks, before the head turns
  void eye(V3& e, V3& d) const { const V3 u = {0, 1, 0}, w = unit(V3{way.x, 0, way.z}); if (view == WINDOW) { /* (at the glass: inside, the frames round the panes are seen from behind) */ e = at + u * 2.35 + V3{-w.z, 0, w.x} * (half + .3); d = {-w.z, 0, w.x}; } else { e = head + u * 2.5; d = headWay; } }
  void look(Eye& E) const {
    V3 e, d; if (view == OUTSIDE && !(MAP.on && Eye::covered(at.x, at.z, at.y + 1))) { E.rides(at + V3{0, 2, 0}, headWay, 24); return; } eye(e, d);
    if (view == WINDOW && !(MAP.on && Eye::covered(e.x, e.z, e.y))) { const double g = gridAt(e.x, e.z) + .6; if (g > e.y + 3) { e = head + V3{0, 2.5, 0}; d = headWay; } else e.y = hi(e.y, g); } /* (in a cutting the bank can be nearer than the glass: over it, or, where it is high, the view ahead) */
    E.rides(e, d, 0);
  }
};
} }
// (for the tests) a ride by itself. what: 0 the car to step into from x, y, z (-> 0: none), 1 on to that time (-> 0: gone), 2 out of it -> o: where to, which way
EX(trainsRide) int trainsRide(int what, double clock, double x, double y, double z, double* o) {
  using namespace game; static trains::Ride r; const trains::Trains* T = trains::here(); if (!T) return 0; if (what == 0) { if (!trains::Ride::nears(*T, clock, {x, y, z}, 3.2, r)) return 0; r.view = 0; what = 1; }
  if (what == 1) { if (!r.step(*T, clock)) return 0; put(o, r.at); put(o + 3, r.way); put(o + 6, r.head); put(o + 9, r.headWay); o[12] = r.v; o[13] = r.stands; o[14] = r.last; o[15] = r.leg; o[16] = r.car; o[17] = r.make; o[18] = r.over; o[19] = r.open; return 1; }
  V3 p; double a = 0; FL.EN = {}; FL.EN.shapes = 1; if (!r.out(p, a)) return 0; put(o, p); o[3] = a; return 1;
}

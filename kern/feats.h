// What of a flight counts for the achievements (#895): that a thing was done, said once a flight, by name and with a number. What each is called, which are done already and what is still to do are the page's (src/page/feats.js):
// nothing is kept here past the flight, and nothing here changes it. The names are those the page lists them by (tools/test/feats.js holds the two against each other).
//   mach n (1, 2, 3)      high n: 0 the stratosphere, 1 80 km, 2 space, 100 km      home: down again safely after space      glow: a re-entry
//   butter: touched down softer than 1 m/s      glider: down safely with no engine, after a while in the air      hurt: down safely with parts missing      roof, bridge: down safely on one
//   stars n: the landing challenge      rings, best: the ring race flown, and quicker than ever      loop, air, bowl, evel, stop, mega, hoop, slalom: the parks'
//   under n: flown under a big bridge of New York's, BRIDGES' number      tunnel: driven through one      flown kind: a kilometre and more gone in one of a kind (vehicleKind.js KINDS)      night, storm: in the air in one
//   walk m: so many more metres on foot      mend: something repaired      jump: down by parachute on land      splash: in the water      bird: hit one
//   sight n: come right up to one of New York's landmarks, SIGHTS' number
#pragma once
#include "round.h"
namespace game {
#define FEATS(X) X(mach) X(high) X(home) X(glow) X(butter) X(glider) X(hurt) X(roof) X(bridge) X(stars) X(rings) X(best) X(loop) X(air) X(bowl) X(evel) X(stop) X(mega) X(hoop) X(slalom) X(under) X(tunnel) X(flown) X(night) X(storm) X(walk) X(mend) X(jump) X(splash) X(bird) X(sight)
struct Feats {
#define F_(n) n,
  enum { FEATS(F_) COUNT };
#undef F_
  // the middles of New York's big bridges, in its frame: Brooklyn, Manhattan, Williamsburg, Queensboro, Triborough, Whitestone, Throgs Neck, George Washington, Verrazzano. (The page asks whether it is New York at all)
  static constexpr int BIG = 9; static constexpr double LONG_ = 150, STEP = 100, GONE = 1000, WING = 1000, ROOF = 10; // (LONG_: a tunnel worth the name, m; STEP: of a walk; GONE: far enough to have flown it; WING: how far from its middle a bridge still is that bridge; ROOF: so high over the ground it stands, m)
  static constexpr double BRIDGES[BIG][2] = {{-4338, 12046}, {-3985, 11642}, {-3030, 10246}, {-4285, 5378}, {-3719, 2009}, {2009, -4428}, {4634, -5964}, {-9761, -3656}, {-1888, 23562}};
  // where Coney Island's big wheel is, the Unisphere, the Guggenheim (places.h landmarks); how near is right up to it, m
  static constexpr double SIGHTS[3][2] = {{4711, 23707}, {4129, 1472}, {-6154, 3110}}, NEAR_ = 120;
  u32 said[COUNT]; i32 aloft, gliding, space, bowlIn, seen; double since, touched, long_, missing, stillT, was, in, out, bowlZ, bowlY, walked;
  struct Say { i32 what; double n; } say[16]; i32 n;
  void begin() { *this = {}; touched = -1; }
  // (once a flight for each number, up to 32)
  void done(int what, double k = 0) { const u32 b = 1u << ((int)k & 31); if (said[what] & b) return; said[what] |= b; tell(what, k); }
  void tell(int what, double k) { if (n < 16) say[n++] = {what, k}; }
  static bool flies(int kind) { return kind == 0 || kind == 1 || kind == 2; }

  // what happened (flight.h, play.h, parks.h, sky.h)
  void event(const Ev& e, int kind, bool foot) {
    const double* a = e.a;
    switch ((int)e.kind) {
      case Q_HEIGHT: { const int k = (int)a[0]; if (k == 0) done(high, 0); else if (k == 4) done(high, 1); else if (k == 5) { done(high, 2); space = 1; } break; }
      case Q_REENTRY: done(glow); break;
      case V_LANDING: if (!foot && kind < 2 && a[0] < 1) done(butter); break;
      case P_LOOP: done(loop); break;
      case P_AIR: if (a[1] < 0) done(air); break;
      case P_JUMPED: done(evel); break;
      case P_STOPPED: done(stop); break;
      case P_MEGA: done(mega); break;
      case P_HOOP: done(hoop); break;
      case P_SLALOM: if (a[0] == a[1]) done(slalom); break;
      case Q_FIXED: done(mend); break;
      case Q_BIRD: done(bird); break;
      case Q_SKY: if ((int)a[0] == Sky::LANDED) done(jump); else if ((int)a[0] == Sky::SPLASH) done(splash); break;
    }
  }
  // where the vehicle is after a step. t: the flight's clock, s
  void step(Whole& R, const Vehicle& A, const Play& Pl, double t, int kind, bool foot) {
    const Head& h = A.h; const V3 x = V(h, x); const double dt = clampd(t - was, 0, 0.5); was = t; if (!seen) { seen = 1; gliding = kind == 0 && h.hasEngine == 0; } if (h.dead != 0 || foot) { aloft = 0; long_ = missing = 0; return; }
    for (int k = 1; k <= 3; k++) if (h.sMach >= k) done(mach, k);
    const double floor = gridAt(x.x, x.z); const bool sea = floor < WLD.water - 0.5, wet = floor < WLD.water && x.y < WLD.water + 3; if (h.onGround != 0 || wet) touched = t; const bool down = t - touched < 0.5; /* (rocking on what wheels it has left is down) */ const double v = len(V(h, v));
    if (h.sDist > GONE && t > 15 && (!flies(kind) || h.sAir > 20)) {
      done(flown, kind); if (flies(kind) && !down) if (const Weather* W = R.its<Weather>(Whole::WEATHER)) { if (W->s.night != 0) done(night); if (W->s.storm != 0) done(storm); } }
    // up, and down again: it counts once it has come to rest. What was missing of it, it was missing in the air
    if (!down) { if (!aloft) { aloft = 1; since = t; } long_ = hi(long_, t - since); stillT = 0; if (t - since > 3) { int gone = 0; for (int k = 0; k < A.np; k++) gone += A.P[k].alive == 0; missing = gone; } }
    else { aloft = 0; stillT = v < 1.5 ? stillT + dt : 0; if (stillT > 0.7 && long_ > 0) { if (long_ > 5) rested(x, kind, sea); long_ = missing = 0; } }
    for (int k = 0; k < 3; k++) if (hyp2(x.x - SIGHTS[k][0], x.z - SIGHTS[k][1]) < NEAR_ && x.y - floor < NEAR_) done(sight, k);
    // under one of the big bridges: over water, with a deck of the streets' above
    if (kind < 2 && !down && sea && x.y < WLD.water + 90) for (int k = 0; k < BIG; k++) { const double d = hyp2(x.x - BRIDGES[k][0], x.z - BRIDGES[k][1]); if (d < WING && k == nearest(x) && squares::roof(x.x, x.z, x.y) < INF) done(under, k); }
    if (kind == 3 || kind == 4) { // through a tunnel: so far in it, and out again
      if (squares::tunnel(x.x, x.z, x.y)) { in += v * dt; out = 0; } else if (in > 0 && (out += dt) > 1) { if (in > LONG_) done(tunnel); in = 0; }
      if (const Stunt* S = Pl.stunts ? Pl.stunts->stunt : 0) { const V3 p = S->L(x); if (S->bowlIn) { if (!bowlIn) { bowlZ = p.z; bowlY = 0; } bowlY = hi(bowlY, p.y); } else if (bowlIn && bowlY > 1.5 && p.z * bowlZ < 0) done(bowl); bowlIn = S->bowlIn; } // (round the bowl, up on its wall: in at one side, out at the other)
    }
  }
  static int nearest(V3 x) { int b = 0; double D = INF; for (int k = 0; k < BIG; k++) { const double d = hyp2(x.x - BRIDGES[k][0], x.z - BRIDGES[k][1]); if (d < D) D = d, b = k; } return b; }
  void rested(V3 x, int kind, bool sea) {
    if (space) done(home); if (kind > 1) return; if (gliding && long_ > 20) done(glider); if (missing > 0) done(hurt); squares::Face f;
    if (sea) { if (squares::at(x.x, x.z, x.y, f) && f.y > WLD.water + 6 && ab(x.y - f.y) < 8) done(bridge); return; } if (x.y - envGround(x.x, x.z, x.y).h > ROOF) done(roof); /* (what holds it up is no ground) */
  }
  // on foot: how far since you got out
  void walks(double m) { if (m < walked) walked = 0; while (m >= walked + STEP) { walked += STEP; tell(walk, STEP); } }
};
static const char* const FEAT_NAMES[] = {
#define F_(n) #n,
  FEATS(F_)
#undef F_
};
EX(ftName) const char* ftName(int k) { return k >= 0 && k < Feats::COUNT ? FEAT_NAMES[k] : 0; }
}

// How a flight's picture is taken this frame (src/roundK.js picture; src/main.js frameBody): where the sun is on the screen and how much of it shows, its shafts, the colour grade, and how near
// and far the camera sees. Asked for each drawn frame, a paused one too (the camera may have been moved by hand).
#pragma once
#include "weather.h"
#include "cameras.h"
#include "hits.h"
namespace game {
static bool sunClear(V3 p, V3 d, double half) { for (int i = 1; i <= 36; i++) { const double t = i * i * 9, X = p.x + d.x * t, Z = p.z + d.z * t; if (ab(X) < half && ab(Z) < half && gridAt(X, Z) > p.y + d.y * t) return false; } return true; } // (the ground in the way: out to 11 km, nowhere past the core)
// how far off the nearest thing that stands or is built is from p, about, and no more than it (0 or less: it is among them): the ground with what grows and stands on it (60 m), and what is built here, up to 40 m off: roads up on
// their decks (with their lamps, 15 m), walls, the big bridges with their cables
static double roomAt(V3 p) {
  double r = p.y - hi(gridAt(p.x, p.z), WLD.water) - 60; for (int i = -2; i <= 2 && r > 0; i++) for (int j = -2; j <= 2; j++) r = lo(r, p.y - squares::top(p.x + i * 15, p.z + j * 15) - 15);
  const auto off = [&](const Upright& b) { const double dx = p.x - b.x, dz = p.z - b.z, u = hi(0, ab(dx * b.ux + dz * b.uz) - b.hl), w = hi(0, ab(dz * b.ux - dx * b.uz) - b.hw), y = hi(0, hi(b.y0 - p.y, p.y - b.y1)); r = lo(r, len(V3{u, y, w})); };
  for (int k = 0; k < HITS.strung.n; k++) off(HITS.strung.p[k]); if (r > 0) { const Row<Upright>& L = HITS.walls(p.x, p.z, 40); for (int k = 0; k < L.n; k++) off(L.p[k]); } return r;
}
struct Picture {
  // at, q, wide, tall: the camera and its lens (three's projection, [0] and [5]); t: the flight's clock; full: the costlier parts of the picture are on; grey: how grey the g makes it; half: the core's half side; reach: how far the far ground goes; ac, radius: the vehicle, whole: it's in one piece; seat: how near its cockpit's view may start (0: not in it)
  struct In { V3 at; Qt q; double wide, tall, dt, t, full, grey, half, reach; V3 ac; double radius, whole, seat; } in;
  struct Out { double u, v, flare, shafts, bloom, threshold, warmth, saturation, near_, far_, contrast, vignette, shock, clock; } out; // (shock: how far a crash or a boom pulls the colours apart, dying away; clock: what hot air shimmers by, s; near_, far_: kept from frame to frame while they hardly change; contrast, vignette: photographic rather than candy)
  double looked, seen, vis; i32 has;
  // a drawn frame, dt on; jolt: what shook it since the last
  void shaken(double jolt) { out.clock += in.dt; if (out.clock >= 100) out.clock -= 100; out.shock = lo(1.5, out.shock + jolt) * hi(0, 1 - in.dt * 3); }
  double clear(const Weather& X) const { // (how much of the sun shows from here: the ground, the clouds and the overcast hide it)
    const V3 d = X.s.sunDir; if (d.y < -0.02 || (X.s.cover != 0 && in.at.y < X.s.cloudBase + 500)) return 0; double v = 1; for (int i = 3; i <= 36 && v > 0; i += 3) v = lo(v, 1 - X.inCloud(in.at + d * (i * i * 9)) * 3);
    return v > 0 && sunClear(in.at, d, in.half) ? v * smooth(-0.02, 0.08, d.y) : 0;
  }
  void take(const Weather& X) {
    const V3 d = rot(X.s.sunDir, {-in.q.x, -in.q.y, -in.q.z, in.q.w}); const bool front = d.z < 0; const double z = d.z == 0 ? 1e-9 : -d.z, x = d.x * in.wide / z, y = d.y * in.tall / z; const bool on = front && ab(x) < 1.4 && ab(y) < 1.4;
    if (!on) seen = 0; else if (!has || !(looked > in.t - 0.1)) { looked = in.t; has = 1; seen = clear(X); } // (looked for ten times a second, while it's on the screen)
    vis += (seen - vis) * lo(1, in.dt * 6); out.u = x * 0.5 + 0.5; out.v = y * 0.5 + 0.5; const double day = 1 - X.s.dark; out.flare = on ? vis * day : 0;
    double k = clampd((1.8 - hi(ab(x), ab(y))) / 0.8, 0, 1); k = k * k * (3 - 2 * k); out.shafts = in.full != 0 && front && X.s.sunDir.y > -0.03 ? day * k : 0;
    const double golden = hi(0, 1 - ab(X.s.sunElev - 0.08) / 0.3); const bool night = X.s.night != 0; out.bloom = night ? 0.65 : 0.5; out.threshold = night ? 2.5 : 4; out.warmth = golden * 1.5 - X.s.dark * 0.5; out.saturation = (0.97 + golden * 0.12 - X.s.dark * 0.25) * (1 - 0.7 * smooth(0, 0.7, in.grey)); // (near-neutral)
    /* the near plane sets how finely depth is told apart (at 0.2 m, steps of ~250 m 30 km out: the far sea and ground would flicker): as far out as the nearest thing allows, the vehicle or what stands about (roomAt) */
    const V3 p = in.at; const double room = in.whole != 0 ? lo(len(p - in.ac) - in.radius * 1.3, roomAt(p)) : 0;
    const double near = in.seat > 0 ? in.seat : clampd(room * 0.5, 0.2, X.s.rainOn != 0 || X.s.snowOn != 0 ? 0.5 : 20), far = hi(hi(60000, in.reach), p.y > 5000 ? hyp2(in.reach, p.y) * 1.1 : 0); // (the rain falls right before the lens; up high, still to the world's edge)
    if (ab(near - out.near_) > 0.02 || far != out.far_) { out.near_ = near; out.far_ = far; } out.contrast = 1.12; out.vignette = 0.3;
  }
};
EX(pcNew) Picture* pcNew() { Picture* P = (Picture*)halloc(sizeof(Picture)); memset((void*)P, 0, sizeof *P); return P; }
EX(pcEnd) void pcEnd(Picture* P) { hfree(P); }
EX(pcAt) double* pcAt(Picture* P, int out) { return out ? &P->out.u : &P->in.at.x; }
EX(pcClear) double pcClear(const Weather* X, double x, double y, double z, double half) { Picture P = {}; P.in.at = {x, y, z}; P.in.half = half; return P.clear(*X); } // (tests)
EX(pcRoom) double pcRoom(double x, double y, double z) { return roomAt({x, y, z}); } // (tests)
EX(pcTake) void pcTake(Picture* P, const Weather* X) { P->take(*X); }
}

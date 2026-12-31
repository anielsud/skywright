// The street's parked cars and its moving ones as something to get into (#875): which design each kind of them is, and one taken from where it stands or put back there. The parts are tools/models/parts/roadcars.mjs's,
// made of the parked car's own body and wheels, so that it is the same car in the same place; who is offered it, and the switch from one vehicle to another: afoot.h, run.h (TAKE, SWAP).
#pragma once
#include "cars.h"
#include "step.h"
namespace game { namespace roadcar {
struct Axle { double z, half; }; struct Spec { int type; const char* name; double y; int axles; Axle at[4]; double rest; }; // (its parts' ids are its name's: car_, carwheel_, carwheel_.._steer; y: the wheels' part over the body's middle; at: how far along each axle is, the front one first, which steers, and how far to the side its wheels; rest: how high its middle stands)
static constexpr Spec OF[] = { // (tools/traffic/roadcars.mjs prints these)
  {cars::sedan, "sedan", 0.068, 2, {{-1.321, 0.698}, {1.294, 0.697}}, 0.45},
  {cars::hatch, "hatch", 0.064, 2, {{-1.163, 0.695}, {1.24, 0.695}}, 0.45},
  {cars::compact, "compact", 0.007, 2, {{-0.972, 0.573}, {1.111, 0.573}}, 0.45},
  {cars::suv, "suv", 0.14, 2, {{-1.432, 0.729}, {1.298, 0.73}}, 0.45},
  {cars::wagon, "wagon", 0.068, 2, {{-1.336, 0.7}, {1.298, 0.7}}, 0.45},
  {cars::coupe, "coupe", 0.064, 2, {{-1.19, 0.663}, {1.222, 0.663}}, 0.45},
  {cars::sport, "sport", 0.073, 2, {{-1.103, 0.694}, {1.349, 0.677}}, 0.45},
  {cars::pickup, "pickup", 0.14, 2, {{-1.716, 0.73}, {1.478, 0.73}}, 0.45},
  {cars::minivan, "minivan", 0.082, 2, {{-1.486, 0.708}, {1.354, 0.708}}, 0.45},
  {cars::offroad, "offroad", 0.122, 2, {{-1.222, 0.735}, {1.099, 0.735}}, 0.45},
  {cars::taxi, "taxi", 0.106, 2, {{-1.257, 0.737}, {1.52, 0.738}}, 0.45},
  {cars::police, "police", 0.106, 2, {{-1.482, 0.738}, {1.295, 0.738}}, 0.45},
  {cars::postvan, "postvan", 0.138, 2, {{-1.693, 0.789}, {1.542, 0.789}}, 0.45},
  {cars::utility, "utility", 0.168, 2, {{-1.703, 0.79}, {1.27, 0.663}}, 0.45},
  {cars::towtruck, "towtruck", 0.145, 2, {{-2.354, 0.821}, {1.235, 0.77}}, 0.45},
  {cars::garbage, "garbage", 0.228, 3, {{-2.551, 0.953}, {0.887, 0.794}, {1.952, 0.794}}, 0.45},
  {cars::ambulance, "ambulance", 0.138, 2, {{-2.562, 0.929}, {1.441, 0.905}}, 0.45},
  {cars::firetruck, "firetruck", 0.273, 2, {{-2.208, 0.877}, {1.909, 0.72}}, 0.45},
  {cars::citybus, "citybus", 0.198, 2, {{-3.058, 0.924}, {2.982, 0.744}}, 0.45},
  {cars::schoolbus, "schoolbus", 0.199, 2, {{-3.024, 0.944}, {1.567, 0.782}}, 0.45},
  {cars::tanker, "tanker", 0.302, 4, {{-6.104, 0.942}, {-2.531, 0.976}, {2.986, 0.976}, {4.293, 0.976}}, 0.45},
  {cars::tug, "tug", 0.204, 2, {{-1.354, 0.998}, {0.841, 0.94}}, 0.45},
  {cars::veyron, "veyron", 0.114, 2, {{-1.32, 0.839}, {1.379, 0.839}}, 0.45},
  {cars::aventador, "aventador", 0.115, 2, {{-1.251, 0.845}, {1.468, 0.845}}, 0.45},
  {cars::countach, "countach", 0.08, 2, {{-1.208, 0.816}, {1.346, 0.817}}, 0.45},
  {cars::koenig, "koenig", 0.117, 2, {{-1.378, 0.899}, {1.434, 0.916}}, 0.45},
  {cars::porsche, "porsche", 0.085, 2, {{-1.244, 0.634}, {1.107, 0.634}}, 0.45},
  {cars::goblin, "goblin", 0.121, 2, {{-1.217, 0.8}, {1.415, 0.908}}, 0.45},
  {cars::formula, "formula", 0.114, 2, {{-1.457, 0.709}, {1.855, 0.715}}, 0.45}};
constexpr u32 named() { u32 b = 0; for (const Spec& s : OF) b |= 1u << s.type; return b; }
static_assert(named() == DRIVEN, "DRIVEN (traffic.h) names every one of them, and no other");
static const Spec* spec(int type) { for (const Spec& s : OF) if (s.type == type) return &s; return 0; }
static i32 hexed(const double* c) { for (i32 k : cars::PAINT) { double q[3]; cars::painted(q, k); if (q[0] == c[0] && q[1] == c[1] && q[2] == c[2]) return k; } for (i32 k : cars::BRIGHT) { double q[3]; cars::painted(q, k); if (q[0] == c[0] && q[1] == c[1] && q[2] == c[2]) return k; } return cars::WHITE; }
// its parts: { which (0 the body, 1 a wheel, 2 one that steers), x, y, z, mirrored }, the body first and the rest on it
static Parked LAST; static bool ROLLED = false; // (the last one taken; it was moving)
struct Row { double what, x, y, z, mirror; }; static const int ROWS = 9; static int rows(const Spec& s) { return 1 + s.axles * 2; }
static void design(const Spec& s, Row* o) { *o++ = {0, 0, 0, 0, 0}; for (int k = 0; k < s.axles * 2; k++) { const Axle& a = s.at[k / 2]; *o++ = {k < 2 ? 2. : 1., k & 1 ? a.half : -a.half, s.y, a.z, k & 1 ? 0. : 1.}; } }
} }
// the parked car numbered i, or from ROLLING on the moving one, gone from there -> { its type (cars.h), x, y, z, which way it faces, its colour, how many parts, then those (Row) }; 0: nobody can get into that
EX(rcTake) const double* rcTake(game::Street* S, int i) {
  using namespace game; static double o[7 + roadcar::ROWS * 5]; const int m = i - ROLLING; if (!S || i < 0 || (m < 0 ? i >= S->nP : m >= S->nMove)) return 0; const Parked q = m < 0 ? S->P[i] : Street::asParked(S->C[m]); const int type = S->kinds[(int)q.type]; const roadcar::Spec* s = roadcar::spec(type); if (!s) return 0;
  const double v[7] = {(double)type, q.x, q.y, q.z, jatan2(q.s, q.c), (double)roadcar::hexed(&q.r), (double)roadcar::rows(*s)}; memcpy(o, v, sizeof v); roadcar::design(*s, (roadcar::Row*)(o + 7)); roadcar::LAST = q; roadcar::ROLLED = m >= 0; if (m < 0) S->unpark(i); else S->unroll(m); return o;
}
EX(rcBack) void rcBack(game::Street* S) { using namespace game; if (S && !(roadcar::ROLLED && S->stray(roadcar::LAST))) S->park(roadcar::LAST); } // (the last one taken back as it stood: it couldn't be made)
// for someone on foot at x, y, z, looking along ax, az: the moving car they can get into (-1: none), which waits for them (tests; a flight's: afoot.h offers)
EX(rcRolling) int rcRolling(game::Street* S, double x, double y, double z, double ax, double az, double dt) { double d; const int m = S->rollingBy({x, y, z}, {ax, 0, az}, game::AT_HAND, d); if (m >= 0) S->awaits(m, dt); return m < 0 ? -1 : game::ROLLING + m; }
EX(rcLeft) double* rcLeft(game::Street* S) { return S->left; } // (where your other vehicle stands, and how wide: tests)
// one of a type by itself, at the middle of everything: the same numbers (tests)
EX(rcOne) const double* rcOne(int type) { using namespace game; static double o[7 + roadcar::ROWS * 5]; const roadcar::Spec* s = roadcar::spec(type); if (!s) return 0; const double v[7] = {(double)type, 0, 0, 0, 0, (double)cars::WHITE, (double)roadcar::rows(*s)}; memcpy(o, v, sizeof v); roadcar::design(*s, (roadcar::Row*)(o + 7)); return o; }
EX(rcNames) const char* rcNames(int type) { const game::roadcar::Spec* s = game::roadcar::spec(type); return s ? s->name : ""; }
// that car one of the street's again, where the vehicle d, n stands now: a parked one, or on the road one that has stopped there. Not one in pieces, sunk, on its side or off the ground: that is just gone
EX(rcPut) int rcPut(game::Street* S, int type, int colour, double* d, const i32* n) {
  using namespace game; if (!S) return 0; const Vehicle A = vehicleAt(d, n); const Head& h = A.h; const Qt q = {h.qx, h.qy, h.qz, h.qw}; const V3 up = rot({0, 1, 0}, q), f = rot({0, 0, -1}, q); const roadcar::Spec* s = roadcar::spec(type); int model = -1; for (int k = 0; k < S->nm; k++) if (S->kinds[k] == type) model = k; if (model < 0 || !s || h.dead != 0 || h.drowned != 0 || h.onGround == 0 || up.y < 0.8) return 0;
  Parked p = {h.xx, h.xy, h.xz, 0, 0, (double)model, 0, 0, 0, 0, 0}; const V3 o = V(h, x) - rot(V(h, com), q); p.x = o.x; p.z = o.z; p.y = o.y - s->rest + 0.03; const double l = hyp2(f.x, f.z); p.s = -f.x / l; p.c = -f.z / l; cars::painted(&p.r, colour); if (!(S->onLane(o) && S->stray(p))) S->park(p); return 1;
}

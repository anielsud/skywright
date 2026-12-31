// The street's parked cars as something to get into (#875): which design each kind of them is, and one taken from where it stands or put back there. The parts are tools/models/parts/roadcars.mjs's,
// made of the parked car's own body and wheels, so that it is the same car in the same place; who is offered it, and the switch from one vehicle to another: afoot.h, run.h (TAKE, SWAP).
#pragma once
#include "cars.h"
#include "step.h"
namespace game { namespace roadcar {
struct Spec { int type; const char* name; double y, front, back, half, rest; }; // (its parts' ids are its name's: fus_, c_, c_.._steer; y: the wheels' part over the body's middle; front, back: how far along its axles are; half: how far to the side its wheels; rest: how high its middle stands)
static constexpr Spec OF[] = {
  {cars::sedan, "sedan", 0.068, -1.32, 1.294, 0.7, 0.45},
  {cars::hatch, "hatch", 0.064, -1.163, 1.24, 0.695, 0.45},
  {cars::compact, "compact", 0.007, -0.972, 1.111, 0.573, 0.45},
  {cars::suv, "suv", 0.14, -1.432, 1.298, 0.729, 0.45},
  {cars::wagon, "wagon", 0.068, -1.336, 1.298, 0.7, 0.45},
  {cars::coupe, "coupe", 0.064, -1.19, 1.222, 0.663, 0.45},
  {cars::sport, "sport", 0.073, -1.103, 1.349, 0.685, 0.45},
  {cars::pickup, "pickup", 0.14, -1.716, 1.478, 0.73, 0.45}};
constexpr u32 named() { u32 b = 0; for (const Spec& s : OF) b |= 1u << s.type; return b; }
static_assert(named() == DRIVEN, "DRIVEN (traffic.h) names every one of them, and no other");
static const Spec* spec(int type) { for (const Spec& s : OF) if (s.type == type) return &s; return 0; }
static i32 hexed(const double* c) { for (i32 k : cars::PAINT) { double q[3]; cars::painted(q, k); if (q[0] == c[0] && q[1] == c[1] && q[2] == c[2]) return k; } return cars::WHITE; }
// its parts: { which (0 the body, 1 a wheel, 2 one that steers), x, y, z, mirrored }, the body first and the rest on it
static Parked LAST;
struct Row { double what, x, y, z, mirror; }; static const int ROWS = 5;
static void design(const Spec& s, Row* o) { *o++ = {0, 0, 0, 0, 0}; for (int k = 0; k < 4; k++) *o++ = {k < 2 ? 2. : 1., k & 1 ? s.half : -s.half, s.y, k < 2 ? s.front : s.back, k & 1 ? 0. : 1.}; }
} }
// the i-th parked car, gone from there -> { its type (cars.h), x, y, z, which way it faces, its colour, then its parts (Row) }; 0: nobody can get into that
EX(rcTake) const double* rcTake(game::Street* S, int i) {
  using namespace game; static double o[6 + roadcar::ROWS * 5]; if (!S || i < 0 || i >= S->nP) return 0; const Parked q = S->P[i]; const int type = S->kinds[(int)q.type]; const roadcar::Spec* s = roadcar::spec(type); if (!s) return 0;
  const double v[6] = {(double)type, q.x, q.y, q.z, jatan2(q.s, q.c), (double)roadcar::hexed(&q.r)}; memcpy(o, v, sizeof v); roadcar::design(*s, (roadcar::Row*)(o + 6)); roadcar::LAST = q; S->unpark(i); return o;
}
EX(rcBack) void rcBack(game::Street* S) { if (S) S->park(game::roadcar::LAST); } // (the last one taken back as it stood: it couldn't be made)
EX(rcNames) const char* rcNames(int type) { const game::roadcar::Spec* s = game::roadcar::spec(type); return s ? s->name : ""; }
// that car a parked one again, where the vehicle d, n stands now. Not one in pieces, sunk, on its side or off the ground: that is just gone
EX(rcPut) int rcPut(game::Street* S, int type, int colour, double* d, const i32* n) {
  using namespace game; if (!S) return 0; const Vehicle A = vehicleAt(d, n); const Head& h = A.h; const Qt q = {h.qx, h.qy, h.qz, h.qw}; const V3 up = rot({0, 1, 0}, q), f = rot({0, 0, -1}, q); const roadcar::Spec* s = roadcar::spec(type); int model = -1; for (int k = 0; k < S->nm; k++) if (S->kinds[k] == type) model = k; if (model < 0 || !s || h.dead != 0 || h.drowned != 0 || h.onGround == 0 || up.y < 0.8) return 0;
  Parked p = {h.xx, h.xy, h.xz, 0, 0, (double)model, 0, 0, 0, 0, 0}; const V3 o = V(h, x) - rot(V(h, com), q); p.x = o.x; p.z = o.z; p.y = o.y - s->rest + 0.03; const double l = hyp2(f.x, f.z); p.s = -f.x / l; p.c = -f.z / l; cars::painted(&p.r, colour); S->park(p); return 1;
}

// The trains as they are drawn (trains.h has where they are): a record a car (traffic.h Out), its shape as it is stored, by how far off it is. The layer: roam.h trains_,
// things.h TRAINS.
#pragma once
#include "trains.h"
#include "traffic.h"
#include "geom.h"
#include "placeModels.h"
namespace game {
namespace trains {
// ---- as they are drawn: of each make three shapes, near, middling and far, then its lamps at the front and those at the back (tools/models/trains makes them, places.bin.gz `trains` has them)
enum { NEAR_BODY, MID_BODY, FAR_BODY, HEAD, TAIL, FORMS }; static const int SHAPES = CARS_OF * FORMS;
static const char* const NAME_[CARS_OF] = {"irt", "bmt", "sir", "path", "lirr", "mnr", "njt", "amtrak", "tram", "airtrain", "electric", "diesel", "box", "hopper", "tank", "container",
  "bls", "bls_mid", "zb", "zb_mid", "bob", "bob_mid", "wab", "jb", "blm", "blm_goods", "spb_loco", "spb", "brb_loco", "brb", "funicular", "re", "swap", "steam", "pullman", "electric_down"}; static const char* const FORM_[FORMS] = {"near", "mid", "far", "head", "tail"};
static const double CLOSE[4] = {40, 55, 90, 140}, MIDDLE[4] = {130, 200, 320, 450}, SEEN[4] = {1400, 2000, 2800, 4000}; // (m, by tier: how far off the near shape is drawn, the middling one, and how far off any)
static const u32 PAINT[12] = {0xa6523f, 0x94483a, 0x7d8c95, 0x4f6f92, 0x5f7d67, 0xb8965a, 0x8c8c8a, 0xab7850, 0x6a7076, 0xc87d45, 0x5585ae, 0x9ca8ad};
// the line a train's sign says, by its kind and a number of its own (the order: tools/models/trains/coach.py ROUTES; N Q R F D J M L A G, then 1 2 4 5 6 7)
static int route(int kind, u32 h) { static const u8 WIDE[10] = {1, 0, 1, 3, 5, 4, 6, 1, 0, 2}, NARROW[5] = {15, 12, 11, 14, 13}; return kind == IRT ? NARROW[h % 5] : WIDE[h % 10]; }
struct Rolling {
  const Trains* T; i32 tier, night; Out o[SHAPES]; i32 cars; double drawn;
  void end() { for (Out& q : o) hfree(q.R); }
  // is a car the other way round than its train faces: the last, so that there is a driver's end at both; and every other one where the real ones go in pairs, their driver's ends outward. at: which it is from the end its train faces
  static bool turned(int make, int at, int all) { make = plain(make); return at == all - 1 || ((make == C_LIRR || make == C_MNR || make == C_WAB || make == C_JB) && (at & 1)); }
  void draw(double clock, V3 eye, double wide, const double* pl) {
    for (Out& q : o) Street::open(q); cars = 0; if (T->mine.on && !T->mine.held && len(T->mine.at[0] - eye) > 700) T->mine.on = false; /* (nobody is near the one they drove: it runs by its timetable again) */ const double far = SEEN[tier], close = CLOSE[tier], middle = MIDDLE[tier];
    T->near(clock, eye, far, [&](int leg, int, int k, int make, u32 h, V3 p, V3 d, bool head, bool tail, double) {
      const Look& K = LOOK[make]; if (!Street::sees(pl, p, K.len * .5 + 2)) return; cars++; const Leg& l = T->L[leg]; const int all = MADE[l.kind].leads + MADE[l.kind].cars; const V3 F = turned(make, l.back ? all - 1 - k : k, all) ? d * -1 : d, X = unit(V3{-F.z, 0, F.x}), Z = F * -1, Y = cross(Z, X); const float m[12] = {(float)X.x, (float)Y.x, (float)Z.x, (float)p.x, (float)X.y, (float)Y.y, (float)Z.y, (float)p.y, (float)X.z, (float)Y.z, (float)Z.z, (float)p.z};
      const V3 e = p - eye; const double by = sq(dot(e, e)) * wide; double c[3] = {1, 1, 1}; if ((make >= F_BOX && make <= F_CONTAINER) || make == W_SWAP) { const u32 q = make == W_SWAP && h / 48 % 5 < 3 ? 0xd9d7d0 : PAINT[h / 4 % 12]; /* (most of the swap bodies on the Alps' trains are white) */ for (int i = 0; i < 3; i++) c[i] = geom::linear(q >> (16 - i * 8)); }
      Out* S = o + make * FORMS; Street::put(S[by < close ? NEAR_BODY : by < middle ? MID_BODY : FAR_BODY], m, (float)c[0], (float)c[1], (float)c[2], (float)(1000 + (((u32)leg * 7919u + (u32)k * 7u + (u32)plain(make) * 613u) % 8999u) + 10000 * route(l.kind, (u32)leg * 2654435761u >> 9)));
      if (head) Street::put(S[HEAD], m, 1.5f, 1.45f, 1.25f); else if (tail) Street::put(S[TAIL], m, 1.1f, .04f, .03f);
    });
    for (Out& q : o) Street::shut(q);
  }
};
}
}
// (tests, and looking at them) the cars within r of a place at a time of the clock, 9 numbers each: leg, train, car, make, x, y, z and the way it faces x, z -> how many; o: room for `most`
EX(trainsNear) int trainsNear(double clock, double x, double y, double z, double r, double* o, int most) { using namespace game; const trains::Trains* T = trains::here(); int n = 0; if (T) T->near(clock, {x, y, z}, r, [&](int l, int k, int j, int make, u32, V3 p, V3 d, bool, bool, double) { if (n == most) return; const double v[9] = {(double)l, (double)k, (double)j, (double)make, p.x, p.y, p.z, d.x, d.z}; memcpy(o + n++ * 9, v, sizeof v); }); return n; }

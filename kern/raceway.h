// The race circuit's buildings (#1003): the pits, race control and the main stand beside its start's straight, at Floyd Bennett Field, New York. Which stands where, how each is drawn (tools/models/raceway makes the
// shapes, places.bin.gz `raceway` has them), and what of them is solid. The ground under them is level, tools/bake/racetrack.py PADS.
//   x along the way the cars go, from the start line; z to its right, from the middle of the track; y from LEVEL. A shape's own z runs away from the track, so the stand's is turned about.
#pragma once
#include "traffic.h"
#include "geom.h"
#include "placeModels.h"
#include "track.h"
namespace game { namespace raceway {
static constexpr double X0 = 9373.60, Z0 = 17730.42, AX = .33018, AZ = -.94392, LEVEL = 7.05; // (the start line's middle on New York's map, the way the cars go: racetrack.py's track.json at 420 m)
enum : int { PIT_A, PIT_B, PIT_C, PIT_D, PIT_END, PIT_END2, TOWER, STAND, STAND_END, STAND_END2, WALL_A, WALL_B, PERCH, FENCE_A, FENCE_B, GANTRY, MAST, SCREEN, BLOCK, ARROW_L, ARROW_R, PIECES };
static const char* const NAME[PIECES] = {"pit_a", "pit_b", "pit_c", "pit_d", "pit_end", "pit_end2", "tower", "stand", "stand_end", "stand_end2", "wall_a", "wall_b", "perch", "fence_a", "fence_b", "gantry", "mast", "screen", "block", "arrow_l", "arrow_r"};
enum : int { NEAR_, MID_, FAR_, FORMS }; static const char* const FORM[FORMS] = {"near", "mid", "far"}; static constexpr int SHAPES = PIECES * FORMS;
static constexpr double CLOSE[4] = {45, 70, 110, 170}, MIDDLE[4] = {160, 260, 420, 600}, SEEN[4] = {2500, 4000, 6000, 8000}, GONE[4] = {350, 600, 900, 1200}; // (m, by tier: how far off the near shape is drawn, the middling one, any; the barriers that close a way)
static constexpr int BAYS = 16, STANDS = 16; static constexpr double PIT = 12, BAY = 10, PIT_X = -155, STAND_X = -120, FRONT = 30, BACK = 48, STAND_Z = -15; // (how many bays, how long each; where the first begins; how far from the middle of the track their fronts are)
static constexpr int WALLS = 26, OPEN = 17; /* (the bay of the pit wall that is not there, beside the front of the grid: the way across to the pits, on foot or not) */ static constexpr double WALL_X = -215, WALL_Z = 10.6, SCREEN_X = 74, SCREEN_Z = 34, SCREEN_TURN = -.72; // (the pit wall and, as far on the other side, the fence before the stand: how many bays of 12 m, where the first begins, how far from the middle of the track; the big screen: where, how far it is turned to the cars that come)
static constexpr double GANTRY_X = 2; // (over the start line: shapes.py gantry)
static const u8 GARAGES[BAYS] = {PIT_A, PIT_D, PIT_B, PIT_C, PIT_A, PIT_B, PIT_A, PIT_C, PIT_B, PIT_A, PIT_D, PIT_C, PIT_A, PIT_B, PIT_C, PIT_A}; // (A: both garages open, B: the first, C: the second, D: neither. The first is the one at the lesser x)
static const u32 TEAM[10] = {0xc0241c, 0x2463b8, 0xe07a12, 0x1c8a58, 0x7a35b0, 0x0f8f9c, 0xd9a80f, 0x3c444e, 0xd1457a, 0x5a7d1e}; // (their names: tools/models/raceway/paint.py TEAMS)
static bool here(); static const ::Track* track(); template <class D> static bool of(const D* P) { return P && P->more && P->more->track.on; } // (is the circuit there, and what is stored of it: abroad.h; does a place have it)
static V3 at(double x, double y, double z) { return {X0 + AX * x - AZ * z, LEVEL + y, Z0 + AZ * x + AX * z}; }
static bool about(V3 p) { const double x = p.x - X0, z = p.z - Z0; return here() && ab(x * AX + z * AZ) < 700 && ab(z * AX - x * AZ) < 400; } // (in its floodlights, near enough)
// a place on the grid (racetrack.py: painted every 8 m, one side and the other), its middle: the first is the one in front; and the way to face
static V3 grid(int k) { return at(-6.6 - 8 * k, 0, k & 1 ? 3.1 : -3.1); } static const double HEADING = jatan2(-AX, -AZ);
// what stands before the garages for whoever comes by to get into (#1003): two of each of the exotic cars, by turns, and at each end two motorbikes (standing.h). Nosed towards the track, a little to the left of straight
static constexpr int SHOWN = 14; static constexpr double SHOW_Z = 25, SHOW_TURN = .5; static const double SHOW_YAW = jatan2(-(-AX * fsin(SHOW_TURN) + AZ * fcos(SHOW_TURN)), -(-AZ * fsin(SHOW_TURN) - AX * fcos(SHOW_TURN)));
static double showX(int k) { return -78 + 7.2 * (k < SHOWN ? k + 1 : k == SHOWN ? 0 : SHOWN + 1); }
struct Placed { V3 p; double ax, az; int piece, no; u32 rgb; }; // (its foot on the map; the way its own x goes there)
static Placed placed(double x, double z, int piece, int no, u32 rgb, bool turned, double turn = 0) { const double c = (turned ? -1 : 1) * fcos(turn), s = (turned ? -1 : 1) * fsin(turn); return {at(x, 0, z), AX * c - AZ * s, AZ * c + AX * s, piece, no, rgb}; }
static bool opened(int bay) { return ab(PIT_X + (bay + .5) * PIT - (WALL_X + (OPEN + .5) * PIT)) < PIT / 2; } // (would the desk of a garage's team stand in the opening)
template <class F> static void each(const ::Track* T, F f) {
  for (int k = 0; k < BAYS; k++) f(placed(PIT_X + (k + .5) * PIT, FRONT, GARAGES[k], k + 1, TEAM[k % 10], false)); f(placed(PIT_X, FRONT, PIT_END, 0, 0xffffff, false)); f(placed(PIT_X + BAYS * PIT + 7, FRONT, TOWER, 0, 0xffffff, false));
  for (int k = 0; k < STANDS; k++) f(placed(STAND_X + (k + .5) * BAY, STAND_Z, STAND, 0, k % 4 == 1 ? 0x59626bu : 0xb8261eu, true)); f(placed(STAND_X, STAND_Z, STAND_END2, 0, 0xffffff, true)); f(placed(STAND_X + STANDS * BAY, STAND_Z, STAND_END, 0, 0xffffff, true));
  for (int k = 0; k < WALLS; k++) { const double x = WALL_X + (k + .5) * PIT; if (k != OPEN) f(placed(x, WALL_Z, k & 1 ? WALL_B : WALL_A, 0, 0xffffff, false)); f(placed(x, -WALL_Z, k & 1 ? FENCE_A : FENCE_B, 0, 0xffffff, true)); } for (int k = 0; k < BAYS; k++) if (!opened(k)) f(placed(PIT_X + (k + .5) * PIT, WALL_Z, PERCH, k + 1, TEAM[k % 10], false));
  f(placed(GANTRY_X, 0, GANTRY, 0, 0xffffff, false)); f(placed(SCREEN_X, SCREEN_Z, SCREEN, 0, 0xffffff, false, SCREEN_TURN)); if (T) for (int k = 0; k < T->nLight; k++) { const auto& l = T->light[k]; f(Placed{{l.x, l.y, l.z}, l.ax, l.az, MAST, 0, 0xffffff}); }
}
// ---- the ways a lap doesn't take, closed: a row of plastic barriers across each where it parts from the lap and where it comes back to it, and over those it would be driven into a sign with arrows, the way the lap goes.
// Which lap: whoever starts here chooses it (the flight's setup); none is closed to one who comes by without having chosen (-1). (theirs is found from the laps' middles, track.h Way: nothing of it is stored)
static constexpr double LONG = 2, CLEAR = 1.2; static constexpr int GATES = 96; // (m: a barrier's length; how far beyond the lap's own edge a road has to be for a row across it)
struct Gate { V3 p; double ax, az; int piece; u32 rgb; }; static Gate GATE[GATES]; static int nGate = 0, SHUT = -1;
// the way from p to the nearest of a lap's middle
static V3 toward(const ::Track::Way& w, V3 p) { V3 got = {INF, 0, 0}; double by = INF; for (int k = 0; k < w.n - 1; k++) { const V3 q = {w.p[k].x, 0, w.p[k].z}, d = V3{w.p[k + 1].x, 0, w.p[k + 1].z} - q, f = {p.x - q.x, 0, p.z - q.z}, e = d * clampd(dot(f, d) / dot(d, d), 0, 1) - f; if (dot(e, e) < by) by = dot(e, e), got = e; } return got; }
static void shutting(const ::Track* T, int lap) {
  nGate = 0; SHUT = T && lap >= 0 && lap < ::Track::WAYS ? lap : -1; if (SHUT < 0) return; const ::Track::Way& own = T->way[lap]; V3 rows[24]; int n = 0;
  for (int w = 0; w < ::Track::WAYS; w++) { if (w == lap) continue; const ::Track::Way& o = T->way[w]; const double free = o.half + own.half + CLEAR; bool was = false;
    for (int k = 0; k < o.n; k++) {
      const V3 p = {o.p[k].x, o.p[k].y, o.p[k].z}, e = toward(own, p); const bool off = sq(dot(e, e)) > free; if (off == was || !k) { was = off; continue; } was = off;
      /* k is the first clear of the lap (leaving it) or the first no longer so (coming back to it): the row stands at the clear one */ const int at_ = off ? k : k - 1, a = at_ > 0 ? at_ - 1 : 0, b = at_ < o.n - 1 ? at_ + 1 : at_; const V3 c = {o.p[at_].x, o.p[at_].y, o.p[at_].z}, t = {o.p[b].x - o.p[a].x, 0, o.p[b].z - o.p[a].z};
      bool there = false; for (int i = 0; i < n; i++) there |= dot(rows[i] - c, rows[i] - c) < 100; if (there || n == 24) continue; /* (another of the laps goes the same way) */ rows[n++] = c;
      const V3 d = t * (1 / sq(dot(t, t))), X = {d.z, 0, -d.x}, to = toward(own, c); const int m = (int)jround((2 * o.half + 1) / LONG);
      for (int i = 0; i < m && nGate < GATES; i++) GATE[nGate++] = {c + X * ((i - (m - 1) / 2.) * LONG), X.x, X.z, BLOCK, (i & 1) != 0 ? 0xe8e6e0u : 0xc3271fu};
      if (off) for (int i = -1; i <= 1 && nGate < GATES; i++) GATE[nGate++] = {c + X * (i * 4.) + d * .75, X.x, X.z, dot(to, X) > 0 ? ARROW_L : ARROW_R, 0xffffff}; /* (X: to the left of who comes to it) */
    }
  }
}
struct Buildings {
  const ::Track* track; Out o[SHAPES]; void end() { for (Out& q : o) hfree(q.R); }
  void draw(int tier, V3 eye, double wide, const double* pl) {
    for (Out& q : o) Street::open(q); { const V3 e = at(0, 0, 0) - eye; const double far = SEEN[tier] + 1700; if (dot(e, e) * wide < far * far) each(track, [&](const Placed& P) {
      const V3 p = P.p; if (!Street::sees(pl, p + V3{0, 12, 0}, P.piece >= WALL_A ? 20 : 42)) return; const V3 e = p + V3{0, 6, 0} - eye; const double by = sq(dot(e, e) * wide); if (by > SEEN[tier]) return; const V3 X = {P.ax, 0, P.az}, Z = {-P.az, 0, P.ax};
      const float m[12] = {(float)X.x, 0, (float)Z.x, (float)p.x, 0, 1, 0, (float)p.y, (float)X.z, 0, (float)Z.z, (float)p.z}; double c[3]; for (int i = 0; i < 3; i++) c[i] = geom::linear(P.rgb >> (16 - i * 8));
      Street::put(o[P.piece * FORMS + (by < CLOSE[tier] ? NEAR_ : by < MIDDLE[tier] ? MID_ : FAR_)], m, (float)c[0], (float)c[1], (float)c[2], (float)(P.no + 10000 * (P.no ? (P.no - 1) % 10 : 0)));
    }); } for (int k = 0; k < nGate; k++) { const Gate& G = GATE[k]; const V3 e = G.p - eye; const double by = sq(dot(e, e) * wide); if (by > GONE[tier] || !Street::sees(pl, G.p + V3{0, 1, 0}, 3)) continue; double c[3]; for (int i = 0; i < 3; i++) c[i] = geom::linear(G.rgb >> (16 - i * 8));
      const float m[12] = {(float)G.ax, 0, (float)-G.az, (float)G.p.x, 0, 1, 0, (float)G.p.y, (float)G.az, 0, (float)G.ax, (float)G.p.z}; Street::put(o[G.piece * FORMS + (by < CLOSE[tier] * .6 ? NEAR_ : by < MIDDLE[tier] * .6 ? MID_ : FAR_)], m, (float)c[0], (float)c[1], (float)c[2], 0); } for (Out& q : o) Street::shut(q);
  }
};
// what is solid: put(x, foot, z, height, round it, the way its length goes x and z, half its length, half its width), on the map
template <class F> static void solids(const ::Track& T, F put) {
  const auto box = [&](double x0, double x1, double z0, double z1, double y0, double y1) { const V3 p = at((x0 + x1) / 2, y0, (z0 + z1) / 2); const double a = (x1 - x0) / 2, b = (z1 - z0) / 2; const double q[9] = {p.x, p.y, p.z, y1 - y0, sq(a * a + b * b), AX, AZ, a, b}; put(q); };
  const double e = PIT_X + BAYS * PIT; box(PIT_X, e, FRONT, BACK, 4, 15.3); box(PIT_X, e, FRONT + 10, BACK, 0, 4); box(PIT_X, e, FRONT - 5.2, FRONT, 4.45, 5.9); box(PIT_X, e, FRONT - 3.4, FRONT, 9.4, 10.7); box(PIT_X, e, FRONT - 5.8, FRONT, 14, 15.2); box(e, e + 14, FRONT - 2, FRONT + 13, 0, 20.2); // (over the garages; behind them; the terraces, the roof's edge; race control)
  for (int k = 0; k <= BAYS; k++) box(PIT_X + k * PIT - .3, PIT_X + k * PIT + .3, FRONT, FRONT + 10, 0, 4); for (int k = 0; k < BAYS; k++) { const double x = PIT_X + k * PIT; const int g = GARAGES[k]; if (g == PIT_C || g == PIT_D) box(x + .3, x + 6, FRONT + .2, FRONT + 10, 0, 4); else box(x + 5.65, x + 6.35, FRONT, FRONT + .7, 0, 4); if (g == PIT_B || g == PIT_D) box(x + 6, x + PIT - .3, FRONT + .2, FRONT + 10, 0, 4); }
  const double s0 = STAND_X, s1 = STAND_X + STANDS * BAY; for (int k = 0; k < 4; k++) box(s0, s1, STAND_Z - 2.5 - k * 1.6, STAND_Z - .9 - k * 1.6, 0, 1.8 + k * .72); box(s0, s1, STAND_Z - .9, STAND_Z, 0, 1.5); box(s0, s1, STAND_Z - 26, STAND_Z - 7.3, 0, 4.18); box(s0, s1, STAND_Z - 33, STAND_Z - 25, 0, 20.4); // (the benches, the walk behind them, the back with its boxes)
  for (int k = 0; k < 5; k++) { const double z = STAND_Z - 10.5 - k * 3, y = 7 + k * 1.8; box(s0, s1, z - 3, z, y - 1, y + 1.4); } for (int k = 0; k < 5; k++) { const double z = STAND_Z - 7.5 - k * 4; box(s0, s1, z - 4, z, 24.9 - k * .85, 25.5 - k * .85); } // (the upper tier, the roof)
  const double w1 = WALL_X + WALLS * PIT; for (int e = 0; e < 2; e++) { const double a = e ? WALL_X + (OPEN + 1) * PIT : WALL_X, b = e ? w1 : WALL_X + OPEN * PIT; box(a, b, WALL_Z, WALL_Z + .35, 0, 3.5); box(a, b, WALL_Z + .35, WALL_Z + 1.5, 0, .28); } box(WALL_X, w1, -WALL_Z - .5, -WALL_Z, 0, 3.5); for (int k = 0; k < BAYS; k++) { if (opened(k)) continue; const double x = PIT_X + (k + .5) * PIT; box(x - 2.6, x + 2.6, WALL_Z + .4, WALL_Z + 2.3, 2.75, 3.15); box(x - 2.4, x + 2.4, WALL_Z + .5, WALL_Z + 1.1, 0, 1.97); } // (the pit wall and the walk behind it, the fence, the teams' roofs and desks)
  for (int k = 0; k < 2; k++) { const double z = k ? 12.75 : -12.2; box(GANTRY_X - .6, GANTRY_X + .6, z - .4, z + .4, 0, 8.5); } box(GANTRY_X - .7, GANTRY_X + .7, -12.2, 12.75, 6.7, 8.5); box(GANTRY_X - .7, GANTRY_X - .4, -3.6, 3.6, 5.4, 6.7); // (the gantry)
  const auto post = [&](V3 p, double ax, double az, double a, double b, double y0, double y1) { const double q[9] = {p.x, p.y + y0, p.z, y1 - y0, sq(a * a + b * b), ax, az, a, b}; put(q); }; { const Placed P = placed(SCREEN_X, SCREEN_Z, SCREEN, 0, 0, false, SCREEN_TURN); const V3 X = {P.ax, 0, P.az}, Z = {-P.az, 0, P.ax}; post(P.p + Z * .5, P.ax, P.az, 6.7, .5, 4.3, 13.3); for (int k = 0; k < 2; k++) post(P.p + X * (k ? 4.2 : -4.2) + Z * 1.65, P.ax, P.az, .35, 1.2, 0, 8); }
  for (int k = 0; k < nGate; k++) if (GATE[k].piece == BLOCK) post(GATE[k].p, GATE[k].ax, GATE[k].az, LONG / 2, .3, 0, 1.05);
  for (int k = 0; k < T.nLight; k++) { const auto& l = T.light[k]; const V3 p = {l.x, l.y, l.z}; post(p, l.ax, l.az, .3, .3, 0, 21); post(p, l.ax, l.az, 2.3, .45, 18.4, 21.2); }
}
} }

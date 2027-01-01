// Trains (#232): New York's subway where it is above ground, commuter railroads, freight and light rail; the Jungfrau's main lines, rack and cable railways; the Grand Canyon's. Only to be seen, so far. A train is nowhere kept: where each is follows from the streets'
// clock (ways.h) and its line's timetable (trains.bin.gz, tools/bake/trains.py, which says what is in it; the mountains': mountain_trains.py), so it is the same for everyone, and one nobody is near costs nothing.
//   Trains   the file: legs, each a way along the track and how far along it its trains' fronts are, second by second; no two trains are ever in one place (tools/test/trains.js)
// What is drawn of them: trainsDraw.h
#pragma once
#include "packed.h"
#include "ground.h"
namespace game {
namespace trains {
enum Kind : int { IRT, BMT, SIR, PATH, LIRR, MNR, NJT, AMTRAK, FREIGHT, TRAM, AIRTRAIN, BLS, ZB, BOB, WAB, JB, BLM, SPB, BRB, FUNI, GOODS, CANYON, KINDS }; // (trains.py KINDS)
enum Car_ : int { C_IRT, C_BMT, C_SIR, C_PATH, C_LIRR, C_MNR, C_NJT, C_AMTRAK, C_TRAM, C_AIR, L_ELECTRIC, L_DIESEL, F_BOX, F_HOPPER, F_TANK, F_CONTAINER,
  C_BLS, M_BLS, C_ZB, M_ZB, C_BOB, M_BOB, C_WAB, C_JB, C_BLM, W_BLM, L_SPB, C_SPB, L_BRB, C_BRB, C_FUNI, L_RE, W_SWAP, L_STEAM, C_PULLMAN, L_ELECTRIC_DOWN, CARS_OF }; // (C_ a car, M_ one with no driver's end, L_ a locomotive, F_ W_ a wagon)
// how big each kind of car is: m from its neighbour's middle to its own, half its width, its roof over the ties (what it looks like: tools/models/trains, which keeps to these)
struct Look { double len, half, top; };
static const Look LOOK[CARS_OF] = {{15.6, 1.33, 3.75}, {18.4, 1.42, 3.85}, {18.4, 1.42, 3.85}, {15.5, 1.38, 3.75}, {26, 1.44, 4.05}, {26, 1.44, 4.05}, {25.7, 1.44, 4.4}, {26, 1.44, 3.95}, {29, 1.32, 3.6}, {18, 1.42, 3.7}, {20, 1.44, 4.1}, {22, 1.44, 4.6}, {17.1, 1.44, 4.5}, {17.1, 1.44, 4.2}, {17.1, 1.42, 4.3}, {17.1, 1.35, 4.3},
  {25, 1.41, 4.2}, {25, 1.41, 4.2}, {18, 1.32, 3.95}, {18, 1.32, 3.95}, {18, 1.33, 3.9}, {18, 1.33, 3.9}, {14.5, 1.2, 3.55}, {15, 1.3, 3.7}, {16.5, 1.2, 3.6}, {7.5, 1.15, 2.1}, {6, 1.1, 3.4}, {9.3, 1.1, 3.1}, {6.2, 1.1, 3.4}, {8.9, 1.1, 3.1}, {10, 1.2, 3.4}, {16.5, 1.44, 4.1}, {18, 1.38, 4.2}, {25.5, 1.5, 4.7}, {26, 1.5, 4.3}, {20, 1.44, 4.1}};
// one is another but for its pantograph, folded where there is no wire: which
static int plain(int make) { return make == L_ELECTRIC_DOWN ? L_ELECTRIC : make; }
// what a train of each kind is: the cars at its head, then so many more
struct Made { int lead, leads, car, cars, mid; }; /* (mid: what those between the first and the last are, if they are others: 0 none) */ static const Made MADE[KINDS] = {{0, 0, C_IRT, 10}, {0, 0, C_BMT, 10}, {0, 0, C_SIR, 5}, {0, 0, C_PATH, 8}, {0, 0, C_LIRR, 8}, {0, 0, C_MNR, 8}, {L_ELECTRIC, 1, C_NJT, 7}, {L_ELECTRIC, 1, C_AMTRAK, 7}, {L_DIESEL, 2, F_BOX, 22}, {0, 0, C_TRAM, 2}, {0, 0, C_AIR, 2},
  {0, 0, C_BLS, 4, M_BLS}, {0, 0, C_ZB, 4, M_ZB}, {0, 0, C_BOB, 4, M_BOB}, {0, 0, C_WAB, 4}, {0, 0, C_JB, 4}, {W_BLM, 1, C_BLM, 1}, {L_SPB, 1, C_SPB, 2}, {L_BRB, 1, C_BRB, 2}, {0, 0, C_FUNI, 1}, {L_RE, 2, W_SWAP, 11}, {L_STEAM, 1, C_PULLMAN, 5}};
static double longOf(int kind) { const Made& m = MADE[kind]; return m.leads * LOOK[m.lead].len + m.cars * LOOK[m.car].len; }
static const double RAIL = 0.15, EVERY_ = 5; static const int MARK = 32; // (m: the rails' top over the ties', which is the points' height; between points; a mark every so many)

struct Leg {
  u8 kind, back; u16 stops; u32 n, nT, every, first; double s0, len, wire[2], lo_[3], hi_[3]; i32 at0[3]; const u32* stop; const i16* d[3]; const u16* dt; i32* mark; u32* markT;
  V3 point(u32 k) const { if (k >= n) k = n - 1; const u32 m = k / MARK; i32 q[3]; for (int e = 0; e < 3; e++) { i32 v = mark[m * 3 + (u32)e]; for (u32 i = m * MARK + 1; i <= k; i++) v += d[e][i]; q[e] = v; } return {q[0] / 100.0, q[1] / 100.0, q[2] / 100.0}; }
  // s m along it; before its start and past its end: straight on
  V3 at(double s) const { const double u = s / EVERY_; const double k = clampd(fl(u), 0, (double)n - 2); const V3 a = point((u32)k), b = point((u32)k + 1); return a + (b - a) * (k + 2 >= n ? (s - k * EVERY_) / hi(len - k * EVERY_, .01) : u - k); }
  double told(i32 k) const { if (k < 0) return s0 + (double)k * (told(1) - s0); if ((u32)k >= nT) return told((i32)nT - 1); const u32 m = (u32)k / MARK; u32 v = markT[m]; for (u32 i = m * MARK; i < (u32)k; i++) v += dt[i]; return s0 + v / 10.0; }
  // where a front is, t s after it set out (0 to nT - 1): smooth from second to second
  double front(double t) const { const double k = fl(t + .5), u = t + .5 - k; const double a = told((i32)k - 1), b = told((i32)k), c = told((i32)k + 1); return a * .5 * (1 - u) * (1 - u) + b * (.5 + u - u * u) + c * .5 * u * u; }
  double speed(double t) const { return (front(t + .1) - front(t - .1)) * 5; }
};
// the one train somebody drives, or has driven and left standing (trainsDrive.h): it is where they took it, not where its timetable has it. run: which of its leg's trains; s: how far along its front is; top: as fast as it goes; held: they are in it
struct Mine { bool on, held, horn, red; i32 leg, n; double run, s, v, top, mark; V3 at[32], way[32]; float len[32];
  bool over(V3 p, double half) const { for (int i = 0; i < n; i++) { const V3 e = p - at[i]; if (ab(e.y) < 3 && ab(e.x * way[i].z - e.z * way[i].x) < 1.7 && ab(e.x * way[i].x + e.z * way[i].z) < half + len[i] / 2) return true; } return false; }
};
struct Trains {
  u8* b; Leg* L; i32 n; bool on; mutable Mine mine;
  void free() { for (int i = 0; L && i < n; i++) { hfree(L[i].mark); hfree(L[i].markT); } hfree(L); hfree(b); memset((void*)this, 0, sizeof *this); }
  bool open(u8* f, u32 size) {
    free(); Packed p; if (!p.open(f, size) || !p.all() || p.size < 12) { p.free(); return false; } const u32 z = p.size; b = p.taken(); const u32 m = Packed::word(b + 4); if (Packed::word(b) != 0x314e5254 /* TRN1 */ || m > 4096) { free(); return false; }
    L = (Leg*)halloc(m * sizeof(Leg) + 8); memset((void*)L, 0, m * sizeof(Leg)); n = (i32)m; u64 at = 12;
    for (u32 i = 0; i < m; i++) {
      Leg& l = L[i]; if (at + 36 > z) { free(); return false; } const u8* q = b + at; l.kind = q[0]; l.back = q[1]; l.stops = (u16)(q[2] | q[3] << 8); l.n = Packed::word(q + 4); l.nT = Packed::word(q + 8); l.every = Packed::word(q + 12); l.first = Packed::word(q + 16); l.s0 = Packed::word(q + 20) / 10.0; for (int e = 0; e < 3; e++) l.at0[e] = (i32)Packed::word(q + 24 + e * 4);
      const u64 ends = at + 36 + l.stops * 4ull + l.n * 6ull + (l.nT ? l.nT - 1 : 0) * 2ull; if (l.kind >= KINDS || l.n < 3 || l.nT < 3 || !l.every || ends > z) { free(); return false; }
      l.stop = (const u32*)(q + 36); for (int e = 0; e < 3; e++) l.d[e] = (const i16*)(l.stop + l.stops) + (u32)e * l.n; l.dt = (const u16*)(l.d[2] + l.n); at = (ends + 3) & ~3ull;
      l.mark = (i32*)halloc((l.n / MARK + 1) * 12); l.markT = (u32*)halloc((l.nT / MARK + 1) * 4); i32 v[3] = {l.at0[0], l.at0[1], l.at0[2]}; double x0[3] = {INF, INF, INF}, x1[3] = {-INF, -INF, -INF}; for (u32 k = 0; k < l.n; k++) { for (int e = 0; e < 3; e++) { v[e] += l.d[e][k]; if (k % MARK == 0) l.mark[k / MARK * 3 + (u32)e] = v[e]; x0[e] = lo(x0[e], v[e] / 100.0); x1[e] = hi(x1[e], v[e] / 100.0); } }
      memcpy(l.lo_, x0, 24); memcpy(l.hi_, x1, 24); u32 t = 0; for (u32 k = 0; k < l.nT; k++) { if (k % MARK == 0) l.markT[k / MARK] = t; if (k + 1 < l.nT) t += l.dt[k]; }
      const V3 a = l.point(l.n - 2), c = l.point(l.n - 1); l.len = (l.n - 2) * EVERY_ + hyp2(c.x - a.x, c.z - a.z); l.wire[0] = -INF; l.wire[1] = INF;
    }
    if (at + 4 + m * 8ull <= z && Packed::word(b + at) == 0x45524957 /* WIRE: from where to where each leg has one over it, 10 cm; a file without it: everywhere */) for (u32 i = 0; i < m; i++) for (u32 e = 0; e < 2; e++) L[i].wire[e] = Packed::word(b + at + 4 + i * 8 + e * 4) / 10.0;
    return on = true;
  }
  // every car within r of p at that time of the clock: f(leg, which of its trains, which car, its make, a number of its own, where its middle is, on top of the rails, the way it faces, is it the first, the last, how fast it goes that way); 
  // which of its leg's trains it is, against the one that is driven: 0 the same, more: it comes after it. (The streets' clock starts again, and the count with it)
  double after(const Leg& l, double run) const { const double N = 4140.0 / l.every, d = run - mine.run; return d - fl(d / N + .5) * N; }
  template <class F> void near(double clock, V3 p, double r, F f) const {
    for (int i = 0; i < n; i++) {
      const Leg& l = L[i]; const double m = longOf(l.kind), R = r + m; if (p.x < l.lo_[0] - R || p.x > l.hi_[0] + R || p.z < l.lo_[2] - R || p.z > l.hi_[2] + R) continue; const bool its = mine.on && mine.leg == i; const double now = fl((clock - l.first) / l.every);
      const auto train = [&](int k, double s, double v) {
        const V3 c = l.at(s - m / 2) - p; if (dot(c, c) > (r + m / 2) * (r + m / 2)) return; const Made& M = MADE[l.kind]; double u = 0; const int all = M.leads + M.cars;
        for (int j = 0; j < all; j++) {
          const int q = l.back ? all - 1 - j : j; const u32 h = ((u32)i * 73856093u ^ (u32)(q / 3) * 19349663u ^ (u32)(now - k + 40) * 83492791u) >> 7; int make = q < M.leads ? M.lead : l.kind == FREIGHT ? F_BOX + (int)(h % 4) : M.mid && q > 0 && q < all - 1 ? M.mid : M.car; const double w = LOOK[make].len; if (make == L_ELECTRIC && !(s - u - w * .5 > l.wire[0] && s - u - w * .5 < l.wire[1])) make = L_ELECTRIC_DOWN;
          const V3 a = l.at(s - u - w * .15), b_ = l.at(s - u - w * .85), d = unit(a - b_); const double at_ = s - u - w * .5; u += w; V3 o = (a + b_) * .5; o.y += RAIL; const V3 e = o - p; if (dot(e, e) < r * r) { if ((at_ < 0 || at_ > l.len) && gridAt(o.x, o.z) < o.y + LOOK[make].top) continue; /* (past the track's end: only as long as the ground is over it) */ if (v != v) v = l.speed(clock - l.first - (now - k) * l.every) * (l.back ? -1 : 1);
            if (mine.on && !(its && now - k == mine.run) && !(its && after(l, now - k) == 0) && mine.over(o, w / 2)) continue; /* (another line's that comes by its timetable where this one stands: it isn't there) */ f(i, k, j, make, h, o, (l.back ? d * -1 : d), j == 0, j == all - 1, v); } } };
      double t = clock - l.first - now * l.every; for (int k = 0; t < l.nT - 1; k++, t += l.every) {
        if (!its) { train(k, l.front(t), __builtin_nan("")); continue; } const double d = after(l, now - k); if (d == 0) continue; const double s = l.front(t), most = d > 0 ? mine.s - d * (m + 40) : INF; train(k, lo(s, most), s > most ? mine.v * (l.back ? -1 : 1) : __builtin_nan("")); /* (those behind it wait) */ }
      if (its) train((int)(now - mine.run), mine.s, mine.v * (l.back ? -1 : 1));
    }
  }
};
// whole trains whose nearest place to p is within r: f(a number of its own as long as it runs, its kind, that place, m/s)
template <class F> static void whole(const Trains& T, double clock, V3 p, double r, F f) {
  int leg = -1, which = 0; double best = INF, fast = 0; V3 at = {0, 0, 0}; const auto done = [&] { if (leg < 0 || best >= r * r) return; const Leg& l = T.L[leg]; f(leg * 4096 + (int)fl((clock - l.first) / l.every) - which, (int)l.kind, at, fast); };
  T.near(clock, p, r + 16, [&](int l, int k, int, int make, u32, V3 o, V3 d, bool, bool, double v) { if (l != leg || k != which) { done(); leg = l; which = k; best = INF; } const double h = LOOK[make].len / 2; const V3 q = o + d * clampd(dot(p - o, d), -h, h), e = q - p; if (dot(e, e) < best) { best = dot(e, e); at = q; fast = ab(v); } }); done();
}
// the steam engines' smoke, dt after the last: puffs from the chimney of each near one that isn't under the ground, more of them the harder it goes, called out as f(where, how it moves, how dark, standing)
struct Chimney { int make; V3 at; double dark; };
static const Chimney CHIMNEYS[2] = {{L_STEAM, {0, 4.65, -10.2}, .3}, {L_BRB, {0, 3.25, 2.15}, .45}}; // (in the engine's own space, whose -z is forward: mountain.py)
static constexpr double SMOKE_R = 900;
template <class F> static void smoke(const Trains& T, double clock, double dt, V3 eye, F f) {
  if (!T.n) return; bool any = false; for (int i = 0; i < T.n && !any; i++) any = T.L[i].kind == BRB || T.L[i].kind == CANYON; if (!any) return;
  T.near(clock, eye, SMOKE_R, [&](int leg, int k, int, int make, u32, V3 p, V3 d, bool, bool, double v) {
    for (const Chimney& c : CHIMNEYS) if (c.make == make) {
      const double fast = ab(v), a = 2.6 + lo(7, fast * 1.4), by = clock * a + leg * .37 + k * .61; if (fl(by) == fl(by - dt * a)) return;
      const V3 x = unit(V3{-d.z, 0, d.x}), z = d * -1, y = cross(z, x), q = p + x * c.at.x + y * c.at.y + z * c.at.z; if (gridAt(q.x, q.z) > q.y) return;
      const double n = fl(by), w = fsin(n * 2.4), u = fcos(n * 1.7); f(q, d * (v * .55) + V3{w * .5, fast > .5 ? 6 + u : 2, u * .5}, c.dark, fast <= .5);
    }
  });
}
static const Trains* here(); // (the place's; 0: it has none: abroad.h)
}
}

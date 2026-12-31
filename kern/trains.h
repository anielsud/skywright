// New York's trains (#232): the subway where it is above ground, the commuter railroads, freight, the light rail. Only to be seen, so far. A train is nowhere kept: where each is follows from the streets'
// clock (ways.h) and its line's timetable (trains.bin.gz, tools/bake/trains.py, which says what is in it), so it is the same for everyone, and one nobody is near costs nothing.
//   Trains   the file: legs, each a way along the track and how far along it its trains' fronts are, second by second; no two trains are ever in one place (tools/test/trains.js)
// What is drawn of them: trainsDraw.h
#pragma once
#include "packed.h"
#include "ground.h"
namespace game {
namespace trains {
enum Kind : int { IRT, BMT, SIR, PATH, LIRR, MNR, NJT, AMTRAK, FREIGHT, TRAM, AIRTRAIN, KINDS }; // (trains.py KINDS)
enum Car_ : int { C_IRT, C_BMT, C_SIR, C_PATH, C_LIRR, C_MNR, C_NJT, C_AMTRAK, C_TRAM, C_AIR, L_ELECTRIC, L_DIESEL, F_BOX, F_HOPPER, F_TANK, F_CONTAINER, CARS_OF };
// how each kind of car is made: m from its neighbour's middle to its own, half its width, its roof over the ties; doors a side, windows between them; colours: sides, roof, a band along it (0: none) and how high, its ends
struct Look { double len, half, top; int doors, panes; u32 side, roof, band; double b0, b1; u32 face; };
static const Look LOOK[CARS_OF] = {
  {15.6, 1.33, 3.75, 3, 1, 0xb9bec2, 0x8e9396, 0, 0, 0, 0x23262a}, {18.4, 1.42, 3.85, 4, 1, 0xb4babf, 0x8a8f93, 0, 0, 0, 0x23262a}, {18.4, 1.42, 3.85, 4, 1, 0xb4babf, 0x8a8f93, 0x1d4e9e, 1.3, 1.55, 0x1d3f7a}, {15.5, 1.38, 3.75, 3, 1, 0xc3c8cb, 0x94999c, 0x2a5fa8, 2.95, 3.12, 0x2b2e33},
  {26, 1.44, 4.05, 2, 5, 0xbfc4c8, 0x93989b, 0x1f4fa0, 1.35, 1.6, 0xf0b428}, {26, 1.44, 4.05, 2, 5, 0xbfc4c8, 0x93989b, 0xb5232f, 1.35, 1.6, 0xb5232f}, {25.7, 1.44, 4.4, 2, 6, 0xc6cacd, 0x9a9ea1, 0x274b9c, 1.35, 1.5, 0x1d2a4a}, {26, 1.44, 3.95, 2, 7, 0xc6cacd, 0x9a9ea1, 0x1b3f6e, 1.75, 2.75, 0x1b3f6e},
  {29, 1.32, 3.6, 4, 2, 0xe9ebec, 0xb9bdbf, 0x2a5fa8, 1.1, 1.5, 0x20242a}, {18, 1.42, 3.7, 2, 3, 0xe6e8ea, 0xc3c7ca, 0x3f6fae, 1.1, 1.35, 0x20242a},
  {20, 1.44, 4.1, 0, 0, 0xaeb4b9, 0x6d7276, 0x234a86, 1.4, 2.1, 0x234a86}, {22, 1.44, 4.6, 0, 0, 0xffffff, 0xd9d9d9, 0, 0, 0, 0xffffff}, {17.1, 1.44, 4.5, 0, 0, 0xffffff, 0xe8e8e8, 0, 0, 0, 0xffffff}, {17.1, 1.44, 4.2, 0, 0, 0xffffff, 0xffffff, 0, 0, 0, 0xffffff}, {17.1, 1.42, 4.3, 0, 0, 0xffffff, 0xffffff, 0, 0, 0, 0xffffff}, {17.1, 1.35, 4.3, 0, 0, 0xffffff, 0xffffff, 0, 0, 0, 0xffffff}};
// what a train of each kind is: the cars at its head, then so many more
struct Made { int lead, leads, car, cars; }; static const Made MADE[KINDS] = {{0, 0, C_IRT, 10}, {0, 0, C_BMT, 10}, {0, 0, C_SIR, 5}, {0, 0, C_PATH, 8}, {0, 0, C_LIRR, 8}, {0, 0, C_MNR, 8}, {L_ELECTRIC, 1, C_NJT, 7}, {L_ELECTRIC, 1, C_AMTRAK, 7}, {L_DIESEL, 2, F_BOX, 22}, {0, 0, C_TRAM, 2}, {0, 0, C_AIR, 2}};
static double longOf(int kind) { const Made& m = MADE[kind]; return m.leads * LOOK[m.lead].len + m.cars * LOOK[m.car].len; }
static const double RAIL = 0.15, EVERY_ = 5; static const int MARK = 32; // (m: the rails' top over the ties', which is the points' height; between points; a mark every so many)

struct Leg {
  u8 kind, back; u16 stops; u32 n, nT, every, first; double s0, len, lo_[3], hi_[3]; i32 at0[3]; const u32* stop; const i16* d[3]; const u16* dt; i32* mark; u32* markT;
  V3 point(u32 k) const { if (k >= n) k = n - 1; const u32 m = k / MARK; i32 q[3]; for (int e = 0; e < 3; e++) { i32 v = mark[m * 3 + (u32)e]; for (u32 i = m * MARK + 1; i <= k; i++) v += d[e][i]; q[e] = v; } return {q[0] / 100.0, q[1] / 100.0, q[2] / 100.0}; }
  // s m along it; before its start and past its end: straight on
  V3 at(double s) const { const double u = s / EVERY_; const double k = clampd(fl(u), 0, (double)n - 2); const V3 a = point((u32)k), b = point((u32)k + 1); return a + (b - a) * (k + 2 >= n ? (s - k * EVERY_) / hi(len - k * EVERY_, .01) : u - k); }
  double told(i32 k) const { if (k < 0) return s0 + (double)k * (told(1) - s0); if ((u32)k >= nT) return told((i32)nT - 1); const u32 m = (u32)k / MARK; u32 v = markT[m]; for (u32 i = m * MARK; i < (u32)k; i++) v += dt[i]; return s0 + v / 10.0; }
  // where a front is, t s after it set out (0 to nT - 1): smooth from second to second
  double front(double t) const { const double k = fl(t + .5), u = t + .5 - k; const double a = told((i32)k - 1), b = told((i32)k), c = told((i32)k + 1); return a * .5 * (1 - u) * (1 - u) + b * (.5 + u - u * u) + c * .5 * u * u; }
  double speed(double t) const { return (front(t + .1) - front(t - .1)) * 5; }
};
struct Trains {
  u8* b; Leg* L; i32 n; bool on;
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
      const V3 a = l.point(l.n - 2), c = l.point(l.n - 1); l.len = (l.n - 2) * EVERY_ + hyp2(c.x - a.x, c.z - a.z);
    }
    return on = true;
  }
  // every car within r of p at that time of the clock: f(leg, which of its trains, which car, its make, a number of its own, where its middle is, on top of the rails, the way it faces, is it the first, the last, how fast it goes that way); 
  template <class F> void near(double clock, V3 p, double r, F f) const {
    for (int i = 0; i < n; i++) {
      const Leg& l = L[i]; const double m = longOf(l.kind), R = r + m; if (p.x < l.lo_[0] - R || p.x > l.hi_[0] + R || p.z < l.lo_[2] - R || p.z > l.hi_[2] + R) continue; double t = clock - l.first; t -= fl(t / l.every) * l.every;
      for (int k = 0; t < l.nT - 1; k++, t += l.every) {
        const double s = l.front(t); const V3 c = l.at(s - m / 2) - p; double v = __builtin_nan(""); if (dot(c, c) > (r + m / 2) * (r + m / 2)) continue; const Made& M = MADE[l.kind]; double u = 0; const int all = M.leads + M.cars;
        for (int j = 0; j < all; j++) {
          const int q = l.back ? all - 1 - j : j; const u32 h = ((u32)i * 73856093u ^ (u32)(q / 3) * 19349663u ^ (u32)fl((clock - l.first) / l.every - k + 40) * 83492791u) >> 7; const int make = q < M.leads ? M.lead : l.kind == FREIGHT ? F_BOX + (int)(h % 4) : M.car; const double w = LOOK[make].len;
          const V3 a = l.at(s - u - w * .15), b_ = l.at(s - u - w * .85), d = unit(a - b_); const double at_ = s - u - w * .5; u += w; V3 o = (a + b_) * .5; o.y += RAIL; const V3 e = o - p; if (dot(e, e) < r * r) { if ((at_ < 0 || at_ > l.len) && gridAt(o.x, o.z) < o.y + LOOK[make].top) continue; /* (past the track's end: only as long as the ground is over it) */ if (v != v) v = l.speed(t) * (l.back ? -1 : 1); f(i, k, j, make, h, o, (l.back ? d * -1 : d), j == 0, j == all - 1, v); } } } }
  }
};
// whole trains whose nearest place to p is within r: f(a number of its own as long as it runs, its kind, that place, m/s)
template <class F> static void whole(const Trains& T, double clock, V3 p, double r, F f) {
  int leg = -1, which = 0; double best = INF, fast = 0; V3 at = {0, 0, 0}; const auto done = [&] { if (leg < 0 || best >= r * r) return; const Leg& l = T.L[leg]; f(leg * 4096 + (int)fl((clock - l.first) / l.every) - which, (int)l.kind, at, fast); };
  T.near(clock, p, r + 16, [&](int l, int k, int, int make, u32, V3 o, V3 d, bool, bool, double v) { if (l != leg || k != which) { done(); leg = l; which = k; best = INF; } const double h = LOOK[make].len / 2; const V3 q = o + d * clampd(dot(p - o, d), -h, h), e = q - p; if (dot(e, e) < best) { best = dot(e, e); at = q; fast = ab(v); } }); done();
}
static const Trains* here(); // (the place's; 0: it has none: abroad.h)
}
}

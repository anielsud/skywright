// Which of the new ground's squares (squares.h) are fetched, which are drawn and how, and which are let go, by where the camera is and where it
// is going. squareRun.h has them fetched, opened by a worker and put in: it asks next() what to fetch while it has room.
//   near    within R.near of the camera (to the square's nearest point, so nothing nearer than that is ever drawn far), asked for from R.load
//   far     everything else out to R.far; one is swapped for the other in the same frame, and their edges are the same corners, so neighbours meet
//           whichever each is. A near one is opened over its far one (squares.h): it is asked for only once that is in or on its way (as urgently as itself,
//           then), and never where that is lost. The far one stays in as long as the near one does
//   ways    what drives and walks there (ways.h), where the index says there is any: within R.ways, kept to KEEP past it. Taken out (look), it is given
//           back only once whoever was on it has been told (squareBury)
//   parts   what stands on it, one by one (parts.h), where the index says there is any and its library is in: as far as the far squares
//   the paint and the kerbs, which only a near one has, are drawn over the road until they have faded out: before R.near (sheets.h)
#pragma once
#include "squares.h"
#include "parts.h"
namespace squares {
// (m; ahead: s. The farthest corner of a square kept must be inside the window of covered ground the old ground is cut with: stream.h FINE_N)
struct Reach { double near, load, drop, far, gone, ways, ahead, parts; }; // (parts: how far off what stands on them is had: as far as the ground, or farther: lamps are seen a long way)
static const double KEEP = 350;
struct Eye { double x, y, z, vx, vz, px, pz, t, lx, ly, lz; i32 seen; bool on; };
// whether there was nothing to fetch when next was last asked, and what was in then: until the camera has gone on (look), one has come or something of this is another, there still isn't
struct Idle { bool on; const Slot* s; i32 seen, wayed, parted, lib; bool operator==(const Idle& o) const { return on && s == o.s && seen == o.seen && wayed == o.wayed && parted == o.parted && lib == o.lib; } };
struct Coming { Reach R = {700, 950, 1250, 3300, 3600, 1300, 4, 3300}; Eye EYE; Idle IDLE; i32 LOOKED = 0; }; OF_PLACE(Coming, theComing) // (LOOKED: how many squares next has looked at in all: tests)
#define SQS ::squares::theComing()
// (up: how much of the height over it counts: all of it for what is only worth it close, a third for the ground seen from the air)
static double away(int a, int c, double x, double y, double z, double top, double up = 1) { const double dx = hi(0, hi(a * SIDE_M - x, x - (a + 1) * SIDE_M)), dz = hi(0, hi(c * SIDE_M - z, z - (c + 1) * SIDE_M)), dy = hi(0, y - top) * up; return __builtin_sqrt(dx * dx + dz * dz + dy * dy); }
static double topOf(const Slot& s) { return s.n ? s.n->hi / 100.0 : s.f ? s.f->hi / 100.0 : 20; }
// from where it is now, or where it will be on the way to R.ahead s on, whichever is nearer
static double track(int a, int c, const Slot& s, double up = 1) { double d = INF; const double t = topOf(s); for (int k = 0; k < 3; k++) d = lo(d, away(a, c, SQS.EYE.x + SQS.EYE.vx * SQS.R.ahead * k / 2, SQS.EYE.y, SQS.EYE.z + SQS.EYE.vz * SQS.R.ahead * k / 2, t, up)); return d; }
static Idle idleNow() { return {true, MAP.s, MAP.seen, MAP.wayed, MAP.parted, placed::has()}; }
// the camera now (t, ms). Squares out of reach let go, and which of those in are drawn. True: something changed
static bool look(double x, double y, double z, double t) {
  Eye& e = SQS.EYE; e.x = x; e.y = y; e.z = z; const double dt = (t - e.t) / 1000;
  if (!e.on || dt > 2) { e.t = t; e.px = x; e.pz = z; } else if (dt > .05) { const double a = (x - e.px) / dt, b = (z - e.pz) / dt, k = lo(1, dt / .5); if (hyp2(a, b) > 3000) e.vx = e.vz = 0; else { e.vx += (a - e.vx) * k; e.vz += (b - e.vz) * k; } e.t = t; e.px = x; e.pz = z; }
  if (!MAP.on || (e.on && e.seen == MAP.seen && hyp3(x - e.lx, y - e.ly, z - e.lz) < 10)) return false; e.on = true; SQS.IDLE.on = false; e.lx = x; e.ly = y; e.lz = z; const i32 v = MAP.ver, w = MAP.seen;
  for (int j = 0; j < MAP.nc; j++) for (int i = 0; i < MAP.na; i++) {
    Slot& s = MAP.s[j * MAP.na + i]; if (!s.n && !s.f && !s.w && !s.p) continue; const int a = MAP.a0 + i, c = MAP.c0 + j; if (s.p && track(a, c, s, .33) > SQS.R.parts + SQS.R.gone - SQS.R.far) placed::out(a, c); if (s.w && track(a, c, s, .33) > SQS.R.ways + KEEP) out(a, c, 2); if (!s.n && !s.f) continue; const double d = away(a, c, x, y, z, topOf(s)), q = track(a, c, s);
    if (s.n && q > SQS.R.drop) out(a, c, 0); if (s.f && !s.n && track(a, c, s, .33) > SQS.R.gone) out(a, c, 1);
    show(s, s.n && d < (s.shown == 2 ? SQS.R.near + 60 : SQS.R.near) ? 2 : s.n || s.f ? 1 : 0);
  }
  e.seen = MAP.seen; return MAP.ver != v || MAP.seen != w || MAP.bye;
}
static inline u8 bitOf(int what) { return what == 3 ? 8 : what == 2 ? 4 : what ? 1 : 2; } // (0 near, 1 far, 2 its ways, 3 its parts)
static inline bool wantsParts(const Slot& s) { return s.is & 4 && !s.p && !(s.lost & 8) && placed::has(); }
// what to fetch next, the ground under the camera first, then far squares outwards, then near ones: marked asked for. False: nothing
static bool next(int* o) {
  if (!SQS.EYE.on || SQS.IDLE == idleNow()) return false; Slot* b = 0; double bp = INF; const double far = hi(hi(SQS.R.load, SQS.R.far), hi(SQS.R.ways, SQS.R.parts)), ex = SQS.EYE.x + SQS.EYE.vx * SQS.R.ahead, ez = SQS.EYE.z + SQS.EYE.vz * SQS.R.ahead; // (only those within reach of the way it goes)
  const auto cell = [](double v, i32 at, i32 n) { return (int)clampd(fl(v / SIDE_M) - at, 0, n); }; const int i0 = cell(lo(SQS.EYE.x, ex) - far, MAP.a0, MAP.na), i1 = cell(hi(SQS.EYE.x, ex) + far + SIDE_M, MAP.a0, MAP.na), j0 = cell(lo(SQS.EYE.z, ez) - far, MAP.c0, MAP.nc), j1 = cell(hi(SQS.EYE.z, ez) + far + SIDE_M, MAP.c0, MAP.nc);
  SQS.LOOKED += (i1 - i0) * (j1 - j0); for (int j = j0; j < j1; j++) for (int i = i0; i < i1; i++) {
    Slot& s = MAP.s[j * MAP.na + i]; if (!s.is) continue; const int no = s.asked | s.lost; const bool ws = s.is & 2 && !s.w && !(no & 4); const bool ps = wantsParts(s) && !(no & 8); if ((s.n || no & 2) && (s.f || no & 1) && !ws && !ps) continue; const int a = MAP.a0 + i, c = MAP.c0 + j; const double d = track(a, c, s);
    if (!s.n && !(no & 2) && d < SQS.R.load) { const double p = d < 150 ? d : 800 + d; if (p < bp) { bp = p; b = &s; o[0] = a; o[1] = c; o[2] = s.f || s.asked & 1 ? 0 : 1; } }
    if (const double g = track(a, c, s, .33); !s.f && !(no & 1) && g < SQS.R.far) { const double p = 150 + g; if (p < bp) { bp = p; b = &s; o[0] = a; o[1] = c; o[2] = 1; } }
    if (const double g = track(a, c, s, .33); ws && g < SQS.R.ways) { const double p = 160 + g; if (p < bp) { bp = p; b = &s; o[0] = a; o[1] = c; o[2] = 2; } }
    if (const double g = track(a, c, s, .33); ps && g < SQS.R.parts) { const double p = 170 + g; if (p < bp) { bp = p; b = &s; o[0] = a; o[1] = c; o[2] = 3; } }
  }
  if (b) b->asked |= bitOf(o[2]); else SQS.IDLE = idleNow(); return b != 0;
}
// one asked for has come (it is put in after this), or never will (lost: its file is missing or broken; a far one: then the near one too, which can't be opened without it)
static void came(int a, int c, int far, bool lost) { if (Slot* s = slot(a, c)) { const u8 m = bitOf(far); SQS.IDLE.on = false; s->asked &= ~m; if (lost) { s->lost |= far == 1 ? 3 : m; MAP.seen++; } } }
// the first view: how much of what is wanted within r of the camera is in or lost, 0 to 1
static double ready(double r) {
  if (!MAP.on) return 1; if (!SQS.EYE.on) return 0; int n = 0, k = 0; for (int j = 0; j < MAP.nc; j++) for (int i = 0; i < MAP.na; i++) { const Slot& s = MAP.s[j * MAP.na + i]; if (!s.is) continue; const double d = away(MAP.a0 + i, MAP.c0 + j, SQS.EYE.x, SQS.EYE.y, SQS.EYE.z, topOf(s)), g = away(MAP.a0 + i, MAP.c0 + j, SQS.EYE.x, SQS.EYE.y, SQS.EYE.z, topOf(s), .33); if (d < SQS.R.near) { n++; k += s.n || s.lost & 2; } if (g < r && g < SQS.R.far) { n++; k += s.f || s.n || s.lost & 1; } if (s.is & 2 && g < r && g < SQS.R.ways) { n++; k += s.w || s.lost & 4; } if (s.is & 4 && placed::has() && g < r && g < SQS.R.far) { n++; k += s.p || s.lost & 8; } }
  return n ? (double)k / n : 1;
}
// everything over a box that is going to be in is in (or lost). Once next has found nothing to fetch, what isn't in isn't coming: a camera that has crept on since, less than look counts as going on, would wait for ever
static bool inAll(double x0, double z0, double x1, double z1) {
  if (!MAP.on) return true; const bool none = SQS.EYE.on && SQS.IDLE == idleNow(); for (double c = fl(z0 / SIDE_M); c * SIDE_M <= z1; c++) for (double a = fl(x0 / SIDE_M); a * SIDE_M <= x1; a++) { const Slot* s = slot(a, c); if (!s || !s->is || s->n || s->f || (s->lost & 3) == 3) continue; if (s->asked || !SQS.EYE.on) return false; if (!none && away((int)a, (int)c, SQS.EYE.x, SQS.EYE.y, SQS.EYE.z, 20, .33) < SQS.R.far) return false; } return true;
}
}
EX(squareReach) void squareReach(double near, double load, double drop, double far, double gone, double ways) { SQS.R = {near, load, drop, far, gone, ways, 4, far}; SQS.EYE = {}; SQS.IDLE = {}; }
EX(squareLook) int squareLook(double x, double y, double z, double t) { return squares::look(x, y, z, t); }
// -> its a, c and what (0 near, 1 far, 2 its ways, 3 its parts) at answer(), as whole numbers; 0: nothing to fetch
EX(squareNext) int squareNext() { return squares::next((int*)game::answer()); }
EX(squareLooked) int squareLooked() { return SQS.LOOKED; }
EX(squareCame) void squareCame(int a, int c, int far, int lost) { squares::came(a, c, far, lost); }
EX(squareReady) double squareReady(double r) { return squares::ready(r); }
EX(squareInAll) int squareInAll(double x0, double z0, double x1, double z1) { return squares::inAll(x0, z0, x1, z1); }
// one slot's state: 1 near in, 2 far in, 4 drawn far, 8 drawn near, 16 near lost, 32 far lost, 64 its ways in, 128 lost, 256 its parts in, 512 lost (tools and tests)
EX(squareState) int squareState(int a, int c) { const squares::Slot* s = squares::slot(a, c); return !s || !s->is ? -1 : (s->n ? 1 : 0) | (s->f ? 2 : 0) | (s->shown == 1 ? 4 : s->shown == 2 ? 8 : 0) | (s->lost & 2 ? 16 : 0) | (s->lost & 1 ? 32 : 0) | (s->w ? 64 : 0) | (s->lost & 4 ? 128 : 0) | (s->p ? 256 : 0) | (s->lost & 8 ? 512 : 0); }
// a cell's trees (kern/woods.h: x, y, z, scale, variant, yaw, share), each as big as it has room for (parts.h room), 0: none at all. rh: a variant's crown and height (height 0:
// a stone, which stands anywhere) -> how many were changed
EX(partRoom) int partRoom(float* d, int n, const float* rh) {
  int c = 0; if (!MAP.on && !placed::has()) return 0; for (int k = 0; k < n; k++, d += woods::STRIDE) { const float *v = rh + (int)d[4] * 2; if (!(v[1] > 0)) continue; double s = 1; for (; s > .4 && !placed::room(d[0], d[1], d[2], v[0] * d[3] * s, v[1] * d[3] * s); ) s -= .2; if (s < 1) { d[3] = s > .4 ? (float)(d[3] * s) : 0; c++; } } return c;
}

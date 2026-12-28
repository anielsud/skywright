// The street traffic and the birds (src/vehicles.js, src/traffic.js put them in; tools/test/ref/vehicles.js is the JavaScript
// this was checked against): cars following each other along lanes, giving way at junctions and stopping at lights; what they
// do to you and you to them; and the records the renderer draws them from.
// How the work is kept to what matters:
//  - a car is a row of numbers, a lane a run of points with its cars in order along it; both stay where they are made
//  - a lane of the old roads is made when a car, a turn or a choice first needs it (lanes.h: the road graph), and only lanes with cars on them are looked at
//  - the driving is decided SIM times a second, FAR times out of sight; between, the near cars roll on at their speed
//  - drawing is a pass of its own, once the camera is known: a car out of view costs one test, one in view is written straight
//    into its shape's records (what the renderer takes), which say whether they changed since they were last sent
#pragma once
#include "simd.h"
#include "flight.h"
#include "ways.h"
#include "noise.h"
namespace game {
// what the page is asked: a stretch of an old road's points (POINTS: road, first point, how many, where to: x, y, z and whether it is on a deck or in a tube, 4 each), the baked layout's
// surface at x, z where it is in (SURF: NaN, not there; KIND: what it is, -1), the walker knocked over (KNOCK: 1, he is) or pushed
enum { Q_POINTS, Q_SURF, Q_KIND };
#ifdef __wasm__
IMPORT(street) double p_street(int what, double a, double b, double c, double d);
#else
extern "C" double p_street(int, double, double, double, double);
__attribute__((weak)) double p_street(int, double, double, double, double) { return -1; }
#endif
PAGE_ASK(double, street, (int what, double a, double b, double c, double d), (what, a, b, c, d))

#define CAR(X) X(s) X(v) X(want) X(brake) X(roll) X(px) X(py) X(pz) X(hx) X(hz) X(at) X(stopFor) X(stopAt) X(path) X(next) X(nx1) X(nx2) X(from) X(fr1) X(jw) X(tow) X(cart0) X(type) X(r) X(g) X(b) \
  X(loose) X(vx) X(vz) X(yaw) X(w) X(t) X(still) X(home) X(seg) X(segP) X(gx) X(gy) X(gz) X(fx) X(fy) X(fz) X(lod) X(thin) X(halt)
#define MODEL(X) X(L) X(W) X(tall) X(on) X(only) X(lod0) X(lod1) X(lod2) X(lod3) X(nw) X(h0) X(h1) X(h2) X(h3) X(h4) X(h5) X(t0) X(t1) X(t2) X(t3) X(t4) X(t5) X(w0)
struct Car { CAR(D_) }; // (next: the lane after this one: -2 not chosen, -1 none; nx1, nx2: those after it, fr1: the one before from, on the new roads: driving.h; thin: 0 to 1, how much smaller it is drawn; halt: how long since it stopped at a sign; at: the frame px.. are of; g, f: where it is drawn, and the way it faces)
struct Model { MODEL(D_) double more[39]; }; // (only: the smallest kind of new road it drives on, ways.h l_class; lod0..: its shapes' numbers, lod3 the new roads' cars' alone; h, t: its two head and tail lamps; w0..: x, y, z, radius, shape a wheel, up to 8)
static const char TNAMES[] = CAR(S_) "|" MODEL(S_);

struct Walker; static bool hitBy(Walker* w, double vx, double vz, double y, double sp); static void shovedBy(Walker* w, double x, double z); // (whoever is on foot, by a car: afoot.h)
struct Lane; struct Graph; struct Tip; struct Move { i32 A, B, T, n; double p[10]; Move* more; }; // (the way from A onto B: its turn curve's lane T (-1 none), its line through the junction)
struct Lane {
  double *x, *y, *z, *L; u8* fix; i32 n; double total, speed, cx, cz, r, off, last, kin, outRoll; // (L: the length to each point; fix: a point whose height is final)
  i32 group, from, to, then, lastOut; u8 loop, transient, apron, rail, jEnd, jStart, on, near; Move *mv, *moves; i32 *q, nq, cq, prev, next;
  const ways::P3* pt; double y0, mine; i32 road, whose, fork; float apart, joined, rise; i32 before; u8 raw, leads, edge, posed; Tip* tip; i32 cp; // (before: a lane that runs on into this one, -1; edge: 1 cars leave the map at its end, 2 they come onto it at its start)
  // (tip: what an old road's lane has of its place in the graph, lanes.h, 0 none; cp: the points there is room for; q: its cars; on: in the list of lanes in use, prev, next. The new roads', driving.h: pt its points where they lie, road whose; mine, whose: when a car last had it, and which; fork: another one that starts where it does, round in a ring; apart, joined: how far along those are clear of each other, how far before its end it is in the way of one it runs together with; rise: how far its points are over or under y0; posed: far off, and where its cars are drawn is worked out since the last step (draw); raw: no cars put on it yet; leads: 1 it leads on, 2 nowhere, 0 not asked)
};
struct Bird { V3 p, v; double phase, alive; }; struct Flock { V3 c; double heading, t, gull, i0, i1; };
struct Out { float* R; i32 n, cap, was, dirty, ver, pad; double b[6], r; }; // (records of 16 floats: a matrix's three rows and a colour; b: a box round their places; ver: another number each time they change)
struct Parked { double x, y, z, s, c, type, r, g, b; };
struct Claim { i32 car; Move* m; i32 more; };
struct Bump { void* p; Bump* more; }; struct Road;

static const double SIM = 10, FAR = 4, MASS = 0.1, BOUNCE = 0.25, ROLL_DECEL = 4, SLIDE_DECEL = 8, SPIN_DECEL = 2.5, KNOCK_V = 2.5, PARK_MOVE = 10, BIRD_FAR = 2000;
static inline double commit(double v) { return hi(0.5, v * v / 12); } // (a car this near its stop line can't stop short of it: it goes on)
static inline double modd(double a, double b) { if (a >= 0 && a < b) return a; while (a >= b) a -= b; while (a <= -b) a += b; return a; } // (%: a within a few b)
static inline double sgn0(double x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }

// do two lines (points x, z) come within d of each other?
static bool nearLines(const double* a, int na, const double* b, int nb, double d) {
  const double d2 = d * d; auto ps = [](double px, double pz, double x0, double z0, double x1, double z1) { const double ex = x1 - x0, ez = z1 - z0, l = ex * ex + ez * ez, t = l != 0 ? hi(0, lo(1, ((px - x0) * ex + (pz - z0) * ez) / l)) : 0, dx = x0 + ex * t - px, dz = z0 + ez * t - pz; return dx * dx + dz * dz; };
  for (int i = 0; i + 3 < na; i += 2) for (int j = 0; j + 3 < nb; j += 2) {
    const double ax = a[i], az = a[i + 1], bx = a[i + 2], bz = a[i + 3], cx = b[j], cz = b[j + 1], dx = b[j + 2], dz = b[j + 3], den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
    if (den != 0) { const double t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true; }
    if (ps(ax, az, cx, cz, dx, dz) < d2 || ps(bx, bz, cx, cz, dx, dz) < d2 || ps(cx, cz, ax, az, bx, bz) < d2 || ps(dx, dz, ax, az, bx, bz) < d2) return true;
  }
  return false;
}

// (lanes by number: the old roads' as they came, the new ones' from WAY0 on)
static const int WAY0 = 1 << 20; struct Lanes { Lane **a, **b; Lane*& operator[](int i) const { return i < WAY0 ? a[i] : b[i - WAY0]; } };
struct Street {
  Bump* mem; char *at, *end; // (what lasts as long as the traffic: let go together)
  Car* C; i32 nc, nMove; Model* M; i32 nm, city; double cityR, drawDist, d1, d2; // (cars: the moving ones first, then the towed carts)
  Lanes lanes; i32 nl, cl, nw, cw, first, tail; // (nl: the old roads' lanes; nw: numbers given to the new ones')
  double T, simAcc, camx, camy, camz, stop; double streamAcc; bool fresh; i32 frame, cam, surf, night, recycle, stepped; // (surf: the baked layout's surface is in)
  i32 *nearL, nNear, cNear, *far, nFar, *near_, nNr, *loose, nLoose, *moves, nMv, *close;
  u32 *hKey, *hEp; i32* hAt; u32 hm, ep; Claim* cla; i32 ncl, ccl; bool claimed; // (who is in each junction this step)
  Parked* P; i32 nP, *sel, *sLod, nSel, capSel, pDirty, pAny; double pax, pay, paz;
  Out* out; i32 nOut; float *lp, *lc; i32 nLamp;
  V3 box[8]; double boxId, boxN;
  Bird* B; i32 nB; Flock* F; i32 nF; Out birds;
  // the new roads (driving.h): their squares; even: a place that is no city, as many cars on a small road as on a big one; the rows of cars that drive there, those not in use; how far they are, how many a metre (land: how much of that in the land round a city); the clock (ways.h), the last drawing's planes
  Road* road; i32 nRoad, roadsAt, even, pool0, nPool, *idle, nIdle, *gone, nGone, streamed, recount; u32 die; double reach, perM, land, metres, clock, rx, rz, cutAt, eye[24]; bool eyed;
  const void* motors; i32 nShape; // (what the cars look like, motors.h, 0: not here yet; how many shapes)
  double lods[4]; i32 ticks, decided; // (how far off the new roads' cars go to lod1, lod2, lod3, and lose their contact shadow; steps so far; how many times one of those cars has decided: tests)
  // (kinds: which of the types there are (cars.h) each model is) The old roads (lanes.h): their graph (0: none), the one run of chance, whether there is a baked layout; wants: 1 the lanes' baked heights are to be fetched, 2 they have been asked for
  i32 kinds[24]; Graph* G; Rnd run; i32 laid, wants; double oldAt; bool graph() const; int row(int n); void measured(Lane& L); void circled(Lane& L); void onSurf(Lane& L); void points(int li, int i); int laneOf(int i); int pickLane(); int nearLane(double r0, double r1); int nextLane(int li); int turn(int a, int b, int t); Move* wayTo(int a, int b); void rebaked(); void relevel(double x0, double z0, double x1, double z1); void older(double x, double z);
  double dice(); bool unseen(V3 p, double r) const; int lineId(const Road& r, int sq, int i) const; void ways(bool all); void enter(int k, ways::Head* h); void leave(int k); void retire(int ci); int leadsOn(int li, int deep); int follow(int li); int way(Car& c, int k);
  double limit(const Lane& L, double s, Car* memo, int li) const; int seg(const Lane& L, double s, Car* memo, int li) const; bool yields(int ci, int t, double d, const ways::Joint& j); double gate(int ci, int li, int t, double D, double dt, bool on); void stepWay(int li, double DT); void onto(int ci); void onLine(int li, int ci); void poseOn(int li, Car& c, V3& p, V3& d); void forks(Road& r); double beside(const Lane& L, int li, double front, int ci, double& u); double merging(int ci, int li, double D, double dt, bool on); bool narrow(int ci, int li, bool take); bool rolls(int li, Lane& L); bool stuck(int li, Car& c);
  bool spawn(int li, double s); void stream(double dt, bool fresh); static double weight(int cls); void pack(bool in); void movedOut(); void movedIn(); int where(double* o); bool pooled(int ci) const { return ci >= pool0 && ci < pool0 + nPool; }

  template <class T> T* keep(int n) { const uptr z = ((uptr)n * sizeof(T) + 15) & ~(uptr)15; if (at + z > end) { const u32 s = z > (1u << 16) ? (u32)z : 1u << 16; AtHome h; Bump* b = (Bump*)halloc(s + 16); b->p = 0; b->more = mem; mem = b; at = (char*)b + 16; end = at + s; } T* p = (T*)at; at += z; memset(p, 0, z); return p; }
  template <class T> void grow(T*& p, i32& cap, int n) { if (n <= cap) return; int k = cap ? cap * 2 : 4; if (k < n) k = n; T* q = keep<T>(k); if (cap) memcpy(q, p, cap * sizeof(T)); p = q; cap = k; }
  Model& mod(const Car& c) { return M[(int)c.type]; }
  double half(const Car& c) { return mod(c).L * 0.5; }

  // ---- lanes
  void use(int i) { Lane& L = *lanes[i]; if (L.on) return; L.on = 1; L.next = -1; L.prev = tail; if (tail >= 0) lanes[tail]->next = i; else first = i; tail = i; }
  void unuse(int i) { Lane& L = *lanes[i]; L.on = 0; if (L.prev >= 0) lanes[L.prev]->next = L.next; else first = L.next; if (L.next >= 0) lanes[L.next]->prev = L.prev; else tail = L.prev; }
  void join(int i, int c) { Lane& L = *lanes[i]; grow(L.q, L.cq, L.nq + 1); L.q[L.nq++] = c; C[c].path = i; use(i); }
  void quit(int i, int c) { Lane& L = *lanes[i]; for (int k = 0; k < L.nq; k++) if (L.q[k] == c) { for (; k + 1 < L.nq; k++) L.q[k] = L.q[k + 1]; L.nq--; return; } }
  void sorted(Lane& L) { for (int i = 1; i < L.nq; i++) { const i32 c = L.q[i]; int j = i - 1; while (j >= 0 && C[L.q[j]].s > C[c].s) { L.q[j + 1] = L.q[j]; j--; } L.q[j + 1] = c; } }
  Move* move(int a, int b) { for (Move* m = lanes[a]->moves; m; m = m->more) if (m->B == b) return m; return wayTo(a, b); }
  int after(Car& c) { if (c.next == -2) c.next = nextLane((int)c.path); return (int)c.next; }
  const ways::Head& headOf(const Lane& L) const;
  double rnd() { return run(); }

  // the point s metres along a lane, and the way it goes (unit); rough: the lane's own heights, not the surface's
  void point(int li, double s, V3& o, V3& d, Car* memo, bool rough) {
    Lane& L = *lanes[li]; const double tot = L.total;
    if (L.pt) { const int k = seg(L, s, memo, li); const ways::P3 &p = L.pt[k], &q = L.pt[k + 1]; const ways::Head& h = headOf(L); const double l = q.s - p.s, t = l > 0 ? clampd((s - p.s) / l, 0, 1) : 0; o = {h.px(p) + (q.x - p.x) * t / 100, h.py(p) + (q.y - p.y) * t / 100 + 0.02, h.pz(p) + (q.z - p.z) * t / 100}; const V3 e = {(double)(q.x - p.x), (double)(q.y - p.y), (double)(q.z - p.z)}; d = l > 0 ? unit(e) : V3{0, 0, -1}; return; }
    s = modd(modd(s, tot) + tot, tot); int a = 0, b = L.n - 1;
    const int h = memo && memo->segP == li ? (int)memo->seg : -1;
    if (h >= 0 && L.L[h] <= s && (h + 1 >= L.n || L.L[h + 1] > s)) a = b = h; else if (h >= 0 && h + 1 < L.n && L.L[h + 1] <= s && (h + 2 >= L.n || L.L[h + 2] > s)) a = b = h + 1;
    while (a < b) { const int m = (a + b + 1) >> 1; if (L.L[m] <= s) a = m; else b = m - 1; }
    if (memo) { memo->seg = a; memo->segP = li; }
    const int e = (a + 1) % L.n; const double seg = (a + 1 < L.n ? L.L[a + 1] : tot) - L.L[a], t = seg > 0 ? (s - L.L[a]) / seg : 0;
    o.x = L.x[a] + (L.x[e] - L.x[a]) * t; o.z = L.z[a] + (L.z[e] - L.z[a]) * t; d = unit(V3{L.x[e] - L.x[a], L.y[e] - L.y[a], L.z[e] - L.z[a]});
    if (L.apron) { o.y = todayAt(o.x, o.z) + 0.25; return; } o.y = L.y[a] + (L.y[e] - L.y[a]) * t + 0.02;
    if (rough || !surf || L.rail || L.fix[a] || L.fix[e]) return; double y; int k; if (laidAt(o.x, o.z, y, k)) o.y = y + 0.02;
  }

  // ---- who is in each junction: on a turn, over the stop line or too near it to stop, or not yet clear of the far side
  i32& slot(int node) { u32 k = (u32)node, i = (k * 2654435761u) >> 7 & (hm - 1); while (hEp[i] == ep && hKey[i] != k) i = (i + 1) & (hm - 1); if (hEp[i] != ep) { hEp[i] = ep; hKey[i] = k; hAt[i] = -1; } return hAt[i]; }
  void claim(int node, int c, Move* m) { if (!m || ncl >= ccl) return; i32& h = slot(node); cla[ncl] = {c, m, h}; h = ncl++; }
  void claims() {
    if (claimed) return; claimed = true; ep++; ncl = 0;
    for (int i = first; i >= 0; i = lanes[i]->next) {
      Lane& L = *lanes[i]; if (L.loop || !L.nq) continue; if (L.transient) { if (L.mv && L.jEnd) for (int k = 0; k < L.nq; k++) claim(L.to, L.q[k], L.mv); continue; }
      const double line = hi(L.total * 0.5, L.total - 10);
      for (int k = 0; k < L.nq; k++) { Car& c = C[L.q[k]]; const double h = half(c); if (L.jEnd && c.next >= 0 && line - c.s - h <= commit(c.v)) claim(L.to, L.q[k], move(i, (int)c.next)); if (L.jStart && c.from >= 0 && lanes[(int)c.from]->to == L.from && c.s - h < 6) claim(L.from, L.q[k], move((int)c.from, i)); }
    }
  }
  // does a car in the junction go across m (not one from the same lane, which is following)? merges: only one onto the same lane counts
  bool crossed(int node, int c, Move* m, bool merges) { claims(); if (!m) return false; for (int k = slot(node); k >= 0; k = cla[k].more) { const Claim& o = cla[k]; if (o.car == c || o.m->A == m->A) continue; if (o.m->B == m->B || (!merges && nearLines(m->p, m->n, o.m->p, o.m->n, 1.9))) return true; } return false; }

  // the room ahead of a lane's first car, through the junction and on (lead: the car there)
  double beyond(int ci, int li, double h, int& lead) {
    lead = -1; Car& c = C[ci]; Lane& L = *lanes[li]; const double rest = L.total - c.s; if (rest > 60) return INF; int N = -1, T = -1;
    if (L.transient) N = L.then; else if (!L.loop) { if (c.path == li) N = after(c); else { if (c.next == -2) c.next = nextLane(li); N = (int)c.next; } if (N >= 0) { Move* m = move(li, N); T = m ? m->T : -1; } }
    double gap = INF, base = rest; const int o = L.lastOut; if (o >= 0 && o != ci && (C[o].from == li || (N >= 0 && C[o].from == N))) { gap = rest + (C[o].roll - L.outRoll) - (half(C[o]) + h); lead = o; }
    for (int t = 0; t < 2; t++) { const int pi = t ? N : T; if (pi < 0) continue; Lane& P = *lanes[pi]; int m = -1; for (int k = 0; k < P.nq; k++) if (P.q[k] != ci && (m < 0 || C[P.q[k]].s < C[m].s)) m = P.q[k];
      if (m >= 0) { const double g = base + C[m].s - (half(C[m]) + h); if (g < gap) { gap = g; lead = m; } return gap; } base += P.total; }
    if (N >= 0) { Lane& P = *lanes[N]; const int n = P.lastOut; if (n >= 0 && n != ci && C[n].from == N) { const double g = base + (C[n].roll - P.outRoll) - (half(C[n]) + h); if (g < gap) { gap = g; lead = n; } } }
    return gap;
  }
  // car c onto lane i at s: not on top of a car there, nor just ahead of one coming (false: not moved), no faster than lets it stop
  bool place(int ci, int i, double s) {
    Car& c = C[ci]; Lane& N = *lanes[i]; for (int k = 0; k < N.nq; k++) { const Car& o = C[N.q[k]]; if (N.q[k] != ci && o.s - s > -12 && o.s - s < 12 + (o.v * o.v) / 8) return false; }
    if (c.path >= 0) quit((int)c.path, ci); if (!N.nq) { N.last = T; N.kin = 0; }
    c.s = s; c.next = -2; c.from = -1; c.jw = 0; join(i, ci); const double h = half(c); double g = INF; int lead;
    for (int k = 0; k < N.nq; k++) { const Car& o = C[N.q[k]]; if (N.q[k] != ci && o.s > s) g = lo(g, o.s - s - half(o) - h); } if (g == INF) g = beyond(ci, i, h, lead);
    c.v = lo(N.speed * 0.8, sq(8 * hi(0, g - 6))); return true;
  }
  double held(const Car& c) const { return c.stopAt >= frame - 2 ? (c.stopFor < 2.2 ? 0 : sq(8 * (c.stopFor - 2))) : INF; } // (braking at 4 m/s2 to stop 2 m short of what is in its way: contacts)
  void drive(Car& c, double want, double dt, double adv) { const double dv = clampd(want - c.v, -6 * dt, 2.2 * dt); c.brake = dv < -0.5 * dt ? 1 : hi(0, c.brake - dt * 2); c.v = hi(0, c.v + dv); c.s += c.v * adv; c.roll += c.v * adv; }

  // ---- a lane's step: its cars decide and move on
  void step(int li, double DT) {
    if (lanes[li]->pt) return stepWay(li, DT); Lane& L = *lanes[li]; const double last = L.last == L.last ? L.last : T - DT, dt = lo(T - last, 0.5), adv = lo(0.5, hi(0, T - last - L.kin)), tot = L.total; L.last = T; L.kin = 0; if (L.nq > 1) sorted(L);
    if (L.loop) { for (int i = 0; i < L.nq; i++) { Car& c = C[L.q[i]]; double want = lo(c.want, held(c)); if (L.nq > 1) { const Car& a = C[L.q[(i + 1) % L.nq]]; want = lo(want, hi(0, (modd(a.s - c.s + tot, tot) - half(a) - half(c) - 6) / 1.6)); } drive(c, want, dt, adv); c.s = modd(c.s, tot); } return; }
    // the lights: red, or amber with room to stop, holds the cars at the stop line, ~10 m back from the junction's middle
    const double line = hi(tot * 0.5, tot - 10); int sig = -1; if (!L.transient && L.group >= 0) { const double k = modd(modd(T, 46) + L.off + (L.group ? 23 : 0), 46); sig = k < 18 ? 0 : k < 21 ? 1 : 2; } const double stopAt = sig > 0 ? line : INF; const bool jn = !L.transient && L.jEnd;
    for (int i = 0; i < L.nq; i++) {
      const int ci = L.q[i], ai = i + 1 < L.nq ? L.q[i + 1] : -1; Car& c = C[ci]; const double hc = half(c); int lead = -1; const double gap = ai >= 0 ? C[ai].s - c.s - half(C[ai]) - hc : beyond(ci, li, hc, lead);
      const bool blocked = ai < 0 && gap < tot - c.s + hc + 2 && !(lead >= 0 && C[lead].v > 3); // (no room past the junction, and what is there isn't driving off)
      double toStop = stopAt - c.s - hc; if (toStop < 0.5 || (sig == 1 && toStop < c.v * c.v / 8)) toStop = INF; // (past the line, or too near it to stop for an amber)
      // the junction: waited for while a car whose way crosses is in it, or while there is no room past it. One too near to stop has claimed it
      const double toLine = line - c.s - hc; const bool free = toLine > commit(c.v);
      if (jn && free && toLine < 40) { const int n = after(c); if (n >= 0) { Move* m = move(li, n); if (crossed(L.to, ci, m, c.jw > 15) || blocked) { toStop = lo(toStop, toLine); c.jw += dt; } } }
      drive(c, lo(lo(lo(c.want, L.speed * 1.1), lo(hi(0, (gap - 6) / 1.6), hi(0, (toStop - 1) / 1.6))), held(c)), dt, adv);
      if (jn && free && c.next >= 0 && line - c.s - hc <= commit(c.v)) { claims(); claim(L.to, ci, move(li, (int)c.next)); }
      if (c.s >= tot) moves[nMv++] = ci;
    }
  }
  // past its lane's end: onto the next one (a turn's curve first), or off a dead end to somewhere else
  void onward(int ci) {
    Car& c = C[ci]; const int li = (int)c.path; Lane& L = *lanes[li]; if (L.pt) return onto(ci); const double over = c.s - L.total; int d; quit(li, ci);
    if (L.transient) d = L.then;
    else {
      const int N = after(c); if (N < 0) { c.path = -1; for (int t = 0; t < 4; t++) { const int i = pickLane(); if (place(ci, i, rnd() * lanes[i]->total)) break; } if (c.path < 0) { c.s = L.total; c.v = 0; c.next = -2; join(li, ci); } return; }
      c.from = li; L.lastOut = ci; L.outRoll = c.roll - over; Move* m = move(li, N); d = m && m->T >= 0 ? m->T : N;
    }
    c.next = -2; c.jw = 0; Lane& D = *lanes[d]; if (!D.nq) { D.last = T; D.kin = 0; } if (L.near) nearBy(d); c.s = lo(over, D.total * 0.99); join(d, ci);
  }
  void nearBy(int i) { if (lanes[i]->near) return; lanes[i]->near = 1; grow(nearL, cNear, nNear + 1); nearL[nNear++] = i; }

  // ---- where the cars are drawn: which of them are within the draw distance, and in what detail
  void pose(Car& c, V3 p, V3 f) { c.gx = p.x; c.gy = p.y; c.gz = p.z; c.fx = f.x; c.fy = f.y; c.fz = f.z; }
  bool show(Car& c, V3 p) { double d = 0; if (cam) { d = (p.x - camx) * (p.x - camx) + (p.z - camz) * (p.z - camz); if (d > drawDist * drawDist) return false; d += (p.y - camy) * (p.y - camy); } if (!mod(c).on) return false; if (pooled((int)(&c - C))) c.lod = d < lods[0] * lods[0] ? 0 : d < lods[1] * lods[1] ? 1 : d < lods[2] * lods[2] ? 2 : 3; else c.lod = d < d1 * d1 ? 0 : d < d2 * d2 ? 1 : 2; return true; }
  void lay(int li, bool rough, i32* to, i32& n) {
    Lane& L = *lanes[li];
    for (int k = 0; k < L.nq; k++) {
      Car& c = C[L.q[k]]; V3 p, d; if (L.pt && !rough) poseOn(li, c, p, d); else point(li, c.s, p, d, &c, rough); if (!rough) { double l = hyp2(d.x, d.z); if (l == 0) l = 1; c.px = p.x; c.py = p.y; c.pz = p.z; c.hx = d.x / l; c.hz = d.z / l; c.at = frame; }
      if (!show(c, p)) continue; pose(c, p, d); to[n++] = L.q[k];
      for (int j = 0; j < (int)c.tow; j++) { const int q = (int)c.cart0 + j; Car& t = C[q]; const double cl = mod(t).L; point(li, c.s - mod(c).L / 2 - 0.4 - cl * (j + 0.5) - 0.4 * j, p, d, 0, false); if (show(t, p)) { d.y = 0; pose(t, p, unit(d)); to[n++] = q; } } // (the towed carts, each on the path behind the one ahead)
    }
  }
  // (true: a step was decided, not only rolled on)
  bool update(double dt) {
    T += dt; frame++; nMv = 0; simAcc += dt; const bool tick = simAcc >= 1 / SIM || !stepped; claimed = false; stepped = 1;
    if (tick) {
      simAcc = 0; nGone = 0; ticks++;
      for (int i = first, n; i >= 0; i = n) { Lane& L = *lanes[i]; n = L.next; if (!L.nq) { unuse(i); continue; } if (cam && hyp2(L.cx - camx, L.cz - camz) - L.r > drawDist && T - (L.last == L.last ? L.last : -1e9) < 1 / FAR) continue; if (L.pt && rolls(i, L)) continue; step(i, dt); }
      // traffic where it can be seen: cars far off come back on a lane at the edge of the view (a city's roads run to thousands of km)
      for (int k = 0; k < nGone; k++) if (C[gone[k]].path >= 0) retire(gone[k]);
      if (cam && graph() && !squares::covered(camx - cityR, camz - cityR, camx + cityR, camz + cityR)) for (int k = 0; k < 24; k++) {
        recycle = (recycle + 1) % (nMove - nPool); Car& c = C[recycle]; if (c.loose) continue; Lane& L = *lanes[(int)c.path]; if (L.loop || L.transient) continue;
        if (hyp2(L.x[0] - camx, L.z[0] - camz) < cityR * 1.5) continue; const int N = nearLane(cityR * 0.45, cityR); if (N >= 0) place(recycle, N, rnd() * lanes[N]->total);
      }
    } else for (int k = 0; k < nNear; k++) { Lane& L = *lanes[nearL[k]]; L.kin += dt; for (int j = 0; j < L.nq; j++) { Car& c = C[L.q[j]]; c.s += c.v * dt; c.roll += c.v * dt; if (L.loop) c.s = modd(c.s, L.total); else if (c.s >= L.total) moves[nMv++] = L.q[j]; } }
    for (int k = 0; k < nMv; k++) if (C[moves[k]].path >= 0) onward(moves[k]); if (tick) stream(hi(dt, streamAcc), fresh); streamAcc = tick ? 0 : streamAcc + dt;
    // at a step every lane in sight, the near ones sorted out: those drawn every frame, the rest left as they are till the next
    if (tick) {
      for (int k = 0; k < nNear; k++) lanes[nearL[k]]->near = 0; nNear = nFar = 0; const double R = d2 + 60;
      for (int i = first; i >= 0; i = lanes[i]->next) { Lane& L = *lanes[i]; if (!L.nq) continue; const double dh = cam ? hyp2(L.cx - camx, L.cz - camz) - L.r : 0; if (cam && dh > drawDist) continue; const double dy = cam ? camy - (L.pt ? L.y0 : L.y[0]) : 0, h = hi(0, dh); if (!cam || h * h + dy * dy < R * R) nearBy(i); else if (L.pt) { L.posed = 0; far[nFar++] = ~i; } else lay(i, true, far, nFar); } // (far: a car, or a whole lane of the new roads: ~its number)
    }
    nNr = 0; for (int k = 0; k < nNear; k++) lay(nearL[k], false, near_, nNr);
    for (int k = nLoose - 1; k >= 0; k--) {
      const int ci = loose[k]; Car& c = C[ci]; c.t += dt; slide(c, dt); c.at = frame; c.still = hyp2(c.vx, c.vz) < 0.3 && ab(c.w) < 0.2 ? c.still + dt : 0;
      const double d = cam ? (c.px - camx) * (c.px - camx) + (c.pz - camz) * (c.pz - camz) : 0; if (((c.still > 3 && d > 3600) || c.t > 45) && rejoin(ci)) { for (int j = k; j + 1 < nLoose; j++) loose[j] = loose[j + 1]; nLoose--; continue; }
      const V3 p = {c.px, c.py, c.pz}; if (show(c, p)) { pose(c, p, {c.hx, 0, c.hz}); near_[nNr++] = ci; }
    }
    if (cam && nP && (pDirty || (camx - pax) * (camx - pax) + (camy - pay) * (camy - pay) + (camz - paz) * (camz - paz) > PARK_MOVE * PARK_MOVE)) deal(); return tick;
  }
  // the parked cars within the draw distance, at most capSel, the nearest: again once the camera has moved
  void deal() {
    areset(); struct D { double d; i32 i; }; D* A = anew<D>(nP); int n = 0;
    for (int i = 0; i < nP; i++) { const Parked& p = P[i]; if (!M[(int)p.type].on) continue; const double dx = p.x - camx, dz = p.z - camz, h = dx * dx + dz * dz; if (h > drawDist * drawDist) continue; A[n++] = {h + (p.y - camy) * (p.y - camy), i}; }
    if (n > capSel) { int a = 0, b = n - 1; while (a < b) { const double v = A[(a + b) / 2].d; int i = a, j = b; while (i <= j) { while (A[i].d < v) i++; while (A[j].d > v) j--; if (i <= j) { D t = A[i]; A[i++] = A[j]; A[j--] = t; } } if (capSel - 1 <= j) b = j; else if (capSel - 1 >= i) a = i; else break; } n = capSel; }
    for (int k = 0; k < n; k++) { sel[k] = A[k].i; sLod[k] = A[k].d < d1 * d1 ? 0 : A[k].d < d2 * d2 ? 1 : 2; } nSel = n; pax = camx; pay = camy; paz = camz; pDirty = 0;
  }

  // ---- the renderer's records
  static void put(Out& o, const float* m, float r, float g, float b) {
    if (o.n == o.cap) { const int k = o.cap ? o.cap * 2 : 16; float* q = (float*)halloc(k * 64); memset(q, 0, k * 64); if (o.R) { memcpy(q, o.R, o.cap * 64); hfree(o.R); } o.R = q; o.cap = k; o.dirty = 1; }
    float* R = o.R + o.n++ * 16; const float v[4] = {r, g, b, 1}; v128_t other = wasm_i32x4_splat(0); for (int i = 0; i < 4; i++) { const v128_t w = wasm_v128_load(i < 3 ? m + i * 4 : v); other = wasm_v128_or(other, wasm_v128_xor(w, wasm_v128_load(R + i * 4))); wasm_v128_store(R + i * 4, w); } if (wasm_v128_any_true(other)) o.dirty = 1;
    for (int k = 0; k < 3; k++) { const double x = m[k * 4 + 3]; o.b[k] = lo(o.b[k], x); o.b[3 + k] = hi(o.b[3 + k], x); }
  }
  static void open(Out& o) { o.was = o.n; o.n = 0; o.dirty = 0; for (int k = 0; k < 3; k++) { o.b[k] = INF; o.b[3 + k] = -INF; } }
  // one car: X, Y, Z its axes, p where it stands
  void body(const Model& m, int lod, bool dark, V3 X, V3 Y, V3 Z, V3 p, double roll, float r, float g, float b) {
    const float B[12] = {(float)X.x, (float)Y.x, (float)Z.x, (float)p.x, (float)X.y, (float)Y.y, (float)Z.y, (float)p.y, (float)X.z, (float)Y.z, (float)Z.z, (float)p.z}; put(out[(int)(&m.lod0)[lod]], B, r, g, b);
    if (dark) { const V3 U = X * (m.W * 1.8), V = Z * (m.L * 1.3); const float S[12] = {(float)U.x, B[1], (float)V.x, B[3], (float)U.y, B[5], (float)V.y, B[7], (float)U.z, B[9], (float)V.z, B[11]}; put(out[nOut - 1], S, 1, 1, 1); } // (its contact shadow; far: too small to matter)
    if (lod == 0) for (int j = 0; j < (int)m.nw; j++) { const double* w = &m.w0 + j * 5, a = -roll / w[3], s = roll == 0 ? 0 : fsin(a), k = roll == 0 ? 1 : fcos(a); const V3 y = Y * k + Z * s, z = Y * -s + Z * k, q = p + X * w[0] + Y * w[1] + Z * w[2]; const float R[12] = {B[0], (float)y.x, (float)z.x, (float)q.x, B[4], (float)y.y, (float)z.y, (float)q.y, B[8], (float)y.z, (float)z.z, (float)q.z}; put(out[(int)w[4]], R, r, g, b); }
  }
  // pl: the camera's six planes (inward normal, distance; 0: everything), what is wholly outside one left out
  static bool sees(const double* pl, V3 p, double r) { if (pl) for (int k = 0; k < 6; k++) if (pl[k * 4] * p.x + pl[k * 4 + 1] * p.y + pl[k * 4 + 2] * p.z + pl[k * 4 + 3] < -r) return false; return true; }
  void draw(const double* pl) {
    if ((eyed = pl != 0)) memcpy(eye, pl, sizeof eye);
    for (int k = 0; k < nOut; k++) open(out[k]); nLamp = 0;
    auto car = [&](int ci, bool in) {
      const Car& c = C[ci]; const Model& m = mod(c); const V3 p = {c.gx, c.gy, c.gz}; const int lod = (int)c.lod; if (!in && !sees(pl, p, out[(int)(&m.lod0)[lod]].r + 1)) return;
      const double h = hyp2(c.fx, c.fz), s = h > 1e-9 ? -c.fx / h : 0, k2 = h > 1e-9 ? -c.fz / h : 1; const double g = 1 - c.thin; const V3 X = V3{k2, 0, -s} * g, Y = V3{s * c.fy, h, k2 * c.fy} * g, Z = V3{s * h, -c.fy, k2 * h} * g; const V3 e = p - V3{camx, camy, camz}; body(m, lod, pooled((int)(&c - C)) ? dot(e, e) < lods[3] * lods[3] : lod < 2, X, Y, Z, p, c.roll, (float)c.r, (float)c.g, (float)c.b);
      const float lit = night ? 1 : 0, tl = hi(lit * 0.5, c.brake != 0 && !c.loose ? 1 : 0); if ((lit > 0 || tl > 0) && (int)(&c - C) < nMove && !c.loose && c.thin < .5) for (int j = 0; j < 4; j++) { const double* a = (j < 2 ? &m.h0 : &m.t0) + (j & 1) * 3; const V3 q = p + X * a[0] + Y * a[1] + Z * a[2]; float *P = lp + nLamp * 3, *K = lc + nLamp * 3; P[0] = q.x; P[1] = q.y; P[2] = q.z; const float on = j < 2 ? lit : tl; K[0] = on; K[1] = (j < 2 ? 0.95f : 0.08f) * on; K[2] = (j < 2 ? 0.8f : 0.04f) * on; nLamp++; }
    };
    // a lane far off: out of view, or wholly in it, one test does for all its cars; in view they are placed once a step
    auto lane = [&](int li) {
      Lane& L = *lanes[li]; if (L.near || !L.nq) return; const double R = L.r + L.rise + 8; double in = INF; if (pl) for (int k = 0; k < 6; k++) { const double d = pl[k * 4] * L.cx + pl[k * 4 + 1] * L.y0 + pl[k * 4 + 2] * L.cz + pl[k * 4 + 3]; if (d < -R) return; in = lo(in, d); } if (!L.posed) { L.posed = 1; for (int k = 0; k < L.nq; k++) { Car& c = C[L.q[k]]; V3 p, d; point(li, c.s, p, d, &c, true); if (show(c, p)) pose(c, p, d); else c.lod = -1; } }
      for (int k = 0; k < L.nq; k++) if (C[L.q[k]].lod >= 0) car(L.q[k], in > R);
    };
    for (int k = 0; k < nFar; k++) if (far[k] < 0) lane(~far[k]); else car(far[k], false); for (int k = 0; k < nNr; k++) car(near_[k], false);
    for (int k = 0; k < nSel; k++) { const Parked& c = P[sel[k]]; const Model& m = M[(int)c.type]; const V3 p = {c.x, c.y, c.z}; if (sees(pl, p, out[(int)(&m.lod0)[sLod[k]]].r + 1)) body(m, sLod[k], sLod[k] < 2, {c.c, 0, -c.s}, UP, {c.s, 0, c.c}, p, 0, (float)c.r, (float)c.g, (float)c.b); }
    for (int k = 0; k < nOut; k++) shut(out[k]);
  }
  static void shut(Out& o) { if (o.dirty || o.n != o.was) o.ver++; }

  // ---- knocked cars: off their lane with the speed they had, sliding and spinning to a stop on their tyres
  void loosen(int ci) {
    Car& c = C[ci]; if (c.loose) return; const int li = (int)c.path; Lane& L = *lanes[li]; quit(li, ci); if (L.lastOut == ci) L.lastOut = -1; c.home = li; c.path = -1; c.next = c.nx1 = c.nx2 = -2; c.from = -1; c.thin = c.halt = 0; c.jw = 0; c.brake = 1;
    c.loose = 1; c.vx = c.hx * c.v; c.vz = c.hz * c.v; c.yaw = jatan2(-c.hx, -c.hz); c.w = c.t = c.still = c.v = 0; loose[nLoose++] = ci;
  }
  void slide(Car& c, double dt) {
    const Model& m = mod(c); c.yaw += c.w * dt; c.hx = -fsin(c.yaw); c.hz = -fcos(c.yaw); const double sx = -c.hz, sz = c.hx, fa = c.vx * c.hx + c.vz * c.hz, fs = c.vx * sx + c.vz * sz;
    const double na = fa - sgn0(fa) * lo(ab(fa), ROLL_DECEL * dt), ns = fs - sgn0(fs) * lo(ab(fs), SLIDE_DECEL * dt); c.vx = c.hx * na + sx * ns; c.vz = c.hz * na + sz * ns; c.w -= sgn0(c.w) * lo(ab(c.w), SPIN_DECEL * dt);
    c.px += c.vx * dt; c.pz += c.vz * dt; c.roll += na * dt; const double r = m.W * 0.5, reach = m.L * 0.5 - r; const Row<Upright>& near = HITS.walls(c.px, c.pz, m.L * 0.5 + 1); const int nb = near.n < 64 ? near.n : 64;
    for (int i = 0; i < nb; i++) { const Upright& b = near.p[i]; if (b.y1 < c.py + 0.4 || b.y0 > c.py + 3) continue; // (out of the walls, as three circles down its length)
      for (int t = -1; t <= 1; t++) {
        const double qx = c.px + c.hx * reach * t, qz = c.pz + c.hz * reach * t; double nx, nz, push; if (!outOf(b.x, b.z, b.ux, b.uz, b.hl, b.hw, qx, qz, r, true, nx, nz, push) || (b.open && HITS.open(b.id, {qx, c.py + 1, qz}))) continue;
        const double vn = c.vx * nx + c.vz * nz; c.px += nx * push; c.pz += nz * push; if (vn < 0) { c.vx -= (1 + BOUNCE) * vn * nx; c.vz -= (1 + BOUNCE) * vn * nz; c.w += t * reach * (c.hx * nz - c.hz * nx) * -vn * 0.3; }
      } }
    const At g = groundAt(c.px, c.pz, c.py + 2); if (g.h == g.h) c.py = g.h + 0.02;
  }
  // a circle (qx, qz, r) out of a box standing at x, z along (ux, uz): the way out and how far; false: clear of it
  static bool outOf(double x, double z, double ux, double uz, double hl, double hw, double qx, double qz, double r, bool all, double& nx, double& nz, double& push) {
    const double dx = qx - x, dz = qz - z, u = dx * ux + dz * uz, v = -dx * uz + dz * ux; double nu = u - clampd(u, -hl, hl), nv = v - clampd(v, -hw, hw); const double d = hyp2(nu, nv); if (d >= r) return false;
    if (d > 1e-6) { push = r - d; nu /= d; nv /= d; } else { const double pu = hl - ab(u), pv = hw - ab(v); if (pu < pv) { nu = u < 0 ? -1 : 1; nv = 0; push = pu + r; } else { nu = 0; nv = v < 0 ? -1 : 1; push = pv + r; } }
    nx = nu * ux - nv * uz; nz = nu * uz + nv * ux; return true;
  }
  bool rejoin(int ci) {
    Car& c = C[ci]; if (pooled(ci)) { if (cam && eyed && !unseen({c.px, c.py, c.pz}, 8) && hyp2(c.px - camx, c.pz - camz) < reach) return false; c.loose = 0; retire(ci); return true; } int N = -1; if (c.home >= 0 && lanes[(int)c.home]->loop) N = (int)c.home; else if (graph()) N = cam ? nearLane(cityR * 0.45, cityR) : pickLane();
    if (N < 0 || !place(ci, N, rnd() * lanes[N]->total)) return false; c.loose = 0; c.home = -1; c.brake = 0; return true;
  }

  // ---- the traffic meeting you: your vehicle (A; 0 none) shoving cars aside, cars knocking the walker over or holding him back, and
  // every near car told how far ahead of it something is in its way. w: the walker's x, y, z, then what is to be stopped for (x, z),
  // whether he can be knocked over. O: the hardest shove's closing speed, whether he was knocked over
  // birds within r of a point: struck (their places left in to)
  int strike(V3 p, double r, double* to) { int n = 0; for (int k = 0; k < nF; k++) { Flock& f = F[k]; const V3 e = f.c - p; if (dot(e, e) > (r + 60) * (r + 60)) continue; for (int i = (int)f.i0; i < (int)f.i1; i++) { Bird& b = B[i]; const V3 q = b.p - p; if (b.alive && dot(q, q) < r * r) { b.alive = 0; game::put(to + n++ * 3, b.p); } } } return n; }
  void contacts(Vehicle* A, double id, double* w, Walker* you) {
    FL.O[0] = FL.O[1] = 0; int n = 0; for (int k = 0; k < nNear; k++) { Lane& L = *lanes[nearL[k]]; for (int j = 0; j < L.nq; j++) { const Car& c = C[L.q[j]]; if (c.at == frame && !c.tow) close[n++] = L.q[j]; } } for (int k = 0; k < nLoose; k++) close[n++] = loose[k]; if (!n) return;
    double cx = 0, cz = 0, pr = 0, ay = 0; if (A) {
      Flight F(*A); double alive = 0; for (int i = 0; i < A->np; i++) alive += A->P[i].alive != 0; if (id != boxId || alive != boxN) { F.makeBox(); memcpy(box, F.box, sizeof box); boxId = id; boxN = alive; }
      V3 K[8]; double y0 = INF, y1 = -INF; for (int i = 0; i < 8; i++) { K[i] = F.at(box[i]); y0 = lo(y0, K[i].y); y1 = hi(y1, K[i].y); cx += K[i].x / 8; cz += K[i].z / 8; } for (int i = 0; i < 8; i++) pr = hi(pr, hyp2(K[i].x - cx, K[i].z - cz)); ay = F.x.y;
      V3 f = rot({0, 0, -1}, F.q); f.y = 0; if (dot(f, f) < 1e-4) { f = rot({1, 0, 0}, F.q); f.y = 0; } f = unit(f);
      for (int k = 0; k < n; k++) {
        Car& c = C[close[k]]; const Model& m = mod(c); const double hl = m.L * 0.5, hw = m.W * 0.5; if (c.py > y1 || c.py + m.tall < y0 + 0.1 || hyp2(c.px - cx, c.pz - cz) > pr + hyp2(hl, hw)) continue; // (over it, under it, too far)
        const double ax[4][2] = {{c.hx, c.hz}, {-c.hz, c.hx}, {f.x, f.z}, {-f.z, f.x}}; double best = INF, nx = 0, nz = 0; // (n: from the car towards you)
        for (int a = 0; a < 4; a++) { const double X = ax[a][0], Z = ax[a][1]; double l = INF, u = -INF; for (int i = 0; i < 8; i++) { const double d = K[i].x * X + K[i].z * Z; l = lo(l, d); u = hi(u, d); } const double bc = c.px * X + c.pz * Z, be = hl * ab(X * c.hx + Z * c.hz) + hw * ab(-X * c.hz + Z * c.hx), o = lo(u - (bc - be), bc + be - l); if (o <= 0) { best = -1; break; } if (o < best) { best = o; const double s = cx * X + cz * Z > bc ? 1 : -1; nx = X * s; nz = Z * s; } }
        if (best <= 0) continue; loosen(close[k]); double dm = INF, kx = 0, kz = 0; int q = 0; for (int i = 0; i < 8; i++) dm = lo(dm, K[i].x * nx + K[i].z * nz); for (int i = 0; i < 8; i++) if (K[i].x * nx + K[i].z * nz < dm + 0.15) { kx += K[i].x; kz += K[i].z; q++; }
        // the car out of you (all the way: it is the light one), then the blow: a mass of 1 (you) against MASS, some bounce, a little friction along the faces
        const double rx = kx / q - c.px, rz = kz / q - c.pz; c.px -= nx * best; c.pz -= nz * best; const double rvx = F.v.x - c.vx, rvz = F.v.z - c.vz, vn = rvx * nx + rvz * nz, iv = 1 + 1 / MASS; if (vn >= 0) continue;
        const double jn = (-(1 + BOUNCE) * vn) / iv, tx = rvx - vn * nx, tz = rvz - vn * nz, tl = hyp2(tx, tz), jt = tl > 1e-3 ? lo(tl / iv, 0.4 * jn) / tl : 0, dvx = (-jn * nx + jt * tx) / MASS, dvz = (-jn * nz + jt * tz) / MASS;
        F.v.x += jn * nx - jt * tx; F.v.z += jn * nz - jt * tz; c.vx += dvx; c.vz += dvz; c.w = clampd(c.w + ((rz * dvx - rx * dvz) * 12) / (m.L * m.L + m.W * m.W), -5, 5); FL.O[0] = hi(FL.O[0], -vn);
      }
    }
    double bump = FL.O[0], down = 0; // (O is anyone's)
    if (w && w[5]) for (int k = 0; k < n; k++) {
      Car& c = C[close[k]]; const Model& m = mod(c); if (ab(w[1] - c.py) > 1.5) continue; double nx, nz, push; if (!outOf(c.px, c.pz, c.hx, c.hz, m.L * 0.5, m.W * 0.5, w[0], w[2], 0.3, true, nx, nz, push)) continue;
      const double vx = c.loose ? c.vx : c.hx * c.v, vz = c.loose ? c.vz : c.hz * c.v, sp = hyp2(vx, vz); if (sp > KNOCK_V && hitBy(you, vx, vz, c.py + 0.7, sp)) { down = 1; if (!c.loose) c.v *= 0.6; break; }
      shovedBy(you, nx * push, nz * push); w[0] += nx * push; w[2] += nz * push; w[3] = w[0]; w[4] = w[2];
    }
    // what is in the way: you, your vehicle, the knocked cars
    double ob[8 + 4 * 32]; int no = 0; auto add = [&](double x, double y, double z, double r) { if (no < 34) { double* o = ob + no++ * 4; o[0] = x; o[1] = y; o[2] = z; o[3] = r; } }; if (w) add(w[3], w[1], w[4], 0.5); if (A) add(cx, ay, cz, lo(6, pr * 0.75)); for (int k = 0; k < nLoose; k++) { const Car& c = C[loose[k]]; add(c.px, c.py, c.pz, hi(mod(c).W * 0.5, mod(c).L * 0.35)); }
    if (no) for (int k = 0; k < n; k++) { Car& c = C[close[k]]; if (c.loose) continue; const double hw = mod(c).W * 0.5, hl = mod(c).L * 0.5; double g = INF; for (int i = 0; i < no; i++) { const double* o = ob + i * 4; if (ab(o[1] - c.py) > 4) continue; const double dx = o[0] - c.px, dz = o[2] - c.pz, al = dx * c.hx + dz * c.hz; if (al <= 0 || al > 40) continue; if (ab(dx * c.hz - dz * c.hx) < hw + o[3] + 0.3) g = lo(g, al - hl - o[3]); } if (g < INF) { c.stopFor = g; c.stopAt = frame; } }
    FL.O[0] = bump; FL.O[1] = down;
  }

  // ---- birds: flocks that wander, each bird steering for its flock's middle; past BIRD_FAR a flock drifts along as it is, not drawn
  void fly(double dt) {
    open(birds);
    for (int k = 0; k < nF; k++) {
      Flock& f = F[k]; f.t += dt; f.heading += fsin(f.t * 0.13) * dt * 0.25; const double ch = fcos(f.heading), sh = fsin(f.heading); const V3 d = V3{ch, fsin(f.t * 0.3) * 0.2, sh} * (14 * dt); const bool off = cam && (f.c.x - camx) * (f.c.x - camx) + (f.c.z - camz) * (f.c.z - camz) > BIRD_FAR * BIRD_FAR;
      f.c = f.c + d; if (len(f.c) > 9000) f.heading += PI; if (off) { for (int i = (int)f.i0; i < (int)f.i1; i++) B[i].p = B[i].p + d; continue; }
      const double sx = f.gull ? 1.3 : 0.7, sy = f.gull ? 1.0 : 0.6, sz = f.gull ? 1.2 : 0.7;
      for (int i = (int)f.i0; i < (int)f.i1; i++) {
        Bird& b = B[i]; if (!b.alive) continue; b.v = (b.v + (f.c - b.p) * (dt * 0.6) + V3{ch * dt * 6, 0, sh * dt * 6}) * (1 - dt * 0.6); const double l = len(b.v); if (l > 16) b.v = b.v * (16 / l); b.p = b.p + b.v * dt; b.phase += dt * (b.v.y > 0 ? 14 : 8);
        const V3 u = unit(b.v); double w = 1 - u.z; Qt q = {u.y, -u.x, 0, w}; if (w < 1e-9) q = {0, 1, 0, 0}; const double m = sq(q.x * q.x + q.y * q.y + q.w * q.w); q = {q.x / m, q.y / m, 0, q.w / m};
        const V3 X = rot({1, 0, 0}, q) * sx, Y = rot({0, 1, 0}, q) * (fsin(b.phase) * sy), Z = rot({0, 0, 1}, q) * sz; const float R[12] = {(float)X.x, (float)Y.x, (float)Z.x, (float)b.p.x, (float)X.y, (float)Y.y, (float)Z.y, (float)b.p.y, (float)X.z, (float)Y.z, (float)Z.z, (float)b.p.z}; put(birds, R, 1, 1, 1);
      }
    }
    shut(birds);
  }
};
}

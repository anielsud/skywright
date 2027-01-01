// Whoever is on foot, run: you out of your vehicle, and the people of the crowd who have been knocked over (src/walker.js, src/crowd.js; src/roundK.js for a flight's frame).
//   Walker   your feet (people.h walk), the figure over them and its gait, a body knocked over and up again, footsteps, a repair with its sparks, whether the vehicle is in reach
//            In the air: sky.h's (jumped out of something, stepped off something high, come down in water)
//   Fallers  people hit by your vehicle, or run into: out of the crowd as a figure of their own, tumbling, lying, getting up, and back into the crowd where they stand
// How a body falls, what stands in the way and who is about are people.h's; the figures are the people's own module's (folk.cpp fkFigure), lent by the page.
#pragma once
#include "play.h"
#include "people.h"
#include "sky.h"
#include "riding.h"
#include "cameras.h"
#include "made.h"
namespace game {
#ifdef __wasm__
IMPORT(figure) double m_figure(int what, double folk, const double* d);
#else
extern "C" double m_figure(int, double, const double*);
__attribute__((weak)) double m_figure(int, double, const double*) { return 0; }
#endif
enum { A_WALK, A_STRIDE, A_MOVED, A_WEARS }; // (what's asked of a figure: folk.cpp)
enum { Q_FIXED = Q_ENGINEON + 1, Q_KNOCKED, Q_SKY, Q_TRAIN }; enum { S_ROTATE = S_BOOM + 1, S_MOVE, S_STEP }; // (after play.h's: flightK.js EV, playK.js SOUNDS)
extern "C" { // (game.cpp's, by people.h)
  Met* crHits(Crowd* C, double t, const Body* B, double r, double x, double y, double z); int crHide(Crowd* C, int plot, int i); void crShow(Crowd* C, int plot, int stamp, int i, double h, const double* up);
  void wkStep(Foot* F, double dt, double mx, double mz, int f, const Body* B, Crowd* C, double t); int dlStep(Doll* D, double dt, const Body* B); void dlJoints(const V3* p, const Qt* q, const double* M, double thigh, double shin, V3* J); void dlBones(const Doll* D, const double* M, V3* p, Qt* q);
}
static constexpr double AT_HAND = 2.5, FIXING = 1.6; // (m from the vehicle's parts to get in or mend it: walker.js WALK.reach; how long mending it takes)

// ---- the vehicle as people.h has it: its live parts' boxes, their hulls and whole tyres. Looked at again when another part is off, or on; id: a number of its own (0: not kept)
static const Body* bodyOf(const Vehicle& A, double id) {
  static const int MOST = 256; static double boxes[2][8 + MOST * 6], whoses[2]; static u64 hads[2]; static int last = 0; if (id != whoses[last]) last ^= 1; /* (two are kept: yours and the one left standing) */ double *box = boxes[last], &whose = whoses[last]; u64& had = hads[last]; Body* B = (Body*)box; u64 now = 1469598103934665603ull; for (int k = 0; k < A.np; k++) now = (now ^ (A.P[k].alive != 0)) * 1099511628211ull;
  if (id == 0 || id != whose || now != had) { int n = 0; for (int k = 0; k < A.np && n < MOST; k++) if (A.P[k].alive != 0) { V3 a, b; made::boxOf(A, k, true, a, b); if (!(a.x < INF)) continue; double* o = box + 8 + n++ * 6; put(o, a); put(o + 3, b); } box[7] = n; whose = id; had = now; }
  B->x = V(A.h, x); B->q = {A.h.qx, A.h.qy, A.h.qz, A.h.qw}; return B;
}
// where to get out of it (people.h exitSpot): from beside its cockpit, a car's body, else its fuselage, else its first part. seats: 1, 2, 3 for those, a part each
static bool outOf(const Vehicle& A, double id, const i32* seats) {
  int from = -1, best = 9; for (int k = 0; k < A.np; k++) { const int s = seats[k] ? seats[k] : 8; if (s >= best || A.P[k].alive == 0) continue; V3 a, b; made::boxOf(A, k, true, a, b); if (a.x < INF) { best = s; from = k; } } if (from < 0) return false;
  const Body* B = bodyOf(A, id); double span = 0; for (int k = 0; k < (int)B->n; k++) { const double* b = B->b[0] + k * 6; span = hi(span, hi(len(get(b)), len(get(b + 3)))); } const V3 s = Flight(const_cast<Vehicle&>(A)).at(V(A.P[from], c)); double top = -INF; for (int k = 0; k < A.np; k++) if (A.P[k].alive != 0 && A.P[k].wl > top) top = A.P[k].wl; return exitSpot(*B, s, roundAt(s.x, s.z, span + 3.5, 0), top);
}

// where to get out of a wreck: beside the biggest piece of it (play.h Lies), which is where the picture looks; on land or in the water, and some way off if there's nowhere right there
static bool outOfWreck(const Play::Lies& L) {
  Body B; B.x = L.x; B.q = L.q; B.n = 1; memcpy(B.b[0], L.box, sizeof L.box); const At sea = envGround(L.x.x, L.x.z, INF); const double top = sea.type == T_WATER ? sea.h : -INF, span = hi(len(get(L.box)), len(get(L.box + 3)));
  const V3 s = {L.x.x, hi(L.x.y, top), L.x.z}; if (top == -INF && !(below(s.x, s.z, s.y).h > s.y - span - 3)) return false; /* (it is still in the air) */ if (exitSpot(B, s, roundAt(s.x, s.z, span + 3.5, 0), top)) return true;
  for (double r = span + 4; r < 60; r *= 1.8) for (int k = 0; k < 8; k++) { const double x = s.x + fcos(k * (PI / 4)) * r, z = s.z + fsin(k * (PI / 4)) * r; const At g = envGround(x, z, INF); if (exitSpot(B, {x, g.h, z}, roundAt(x, z, span + 3.5, 0), g.type == T_WATER ? g.h : -INF)) return true; }
  return false;
}

// ---- someone's figure (crew.js Crew): its bones where they lie, how big it is, how high its hips' rest is over its feet; and where its feet are, which way it faces. All as the page's root has them
struct Figure {
  double folk, scale, lift, thigh, shin; V3* bones; V3 at; double turn; Qt* turns() const { return (Qt*)(bones + NBONE); }
  void size(double tall, double floorY, double top) { scale = tall / (top - floorY); lift = -floorY * scale; }
  // out of its own space into the world, and back
  void place(double* m) const { const double s = fsin(turn / 2), c = fcos(turn / 2), u = 1 - s * (s + s), w = c * (s + s), k = scale; const double M[16] = {u * k, 0, -w * k, 0, 0, k, 0, 0, w * k, 0, u * k, 0, at.x, lift + at.y, at.z, 1}; memcpy(m, M, sizeof M); }
  void back(double* m) const { const double s = fsin(turn / 2), c = fcos(turn / 2), k = 1 / scale, u = (1 - s * (s + s)) * k, w = c * (s + s) * k, y = lift + at.y; const double M[16] = {u, 0, w, 0, 0, k, 0, 0, -w, 0, u, 0, w * at.z - u * at.x, -y * k, -(w * at.x + u * at.z), 1}; memcpy(m, M, sizeof M); }
  void walk(double phase, double speed, double air, double sit) const { const double d[4] = {phase, speed, air, sit}; m_figure(A_WALK, folk, d); }
  double stride(double speed) const { return m_figure(A_STRIDE, folk, &speed) * scale; }
  void joints(V3* J) const { double M[16]; place(M); dlJoints(bones, turns(), M, thigh, shin, J); }
  void hit(Doll& D, V3 v, double y, double hop) const { V3 J[NJ]; joints(J); D.begin(J, v, y, hop); }
  void lie(const Doll& D) const { double M[16]; back(M); dlBones(&D, M, bones, turns()); m_figure(A_MOVED, folk, 0); }
  // a frame of a body knocked over: its physics, then lying there, then up from there: from how it lay, through a crouch, to standing. False: it stands
  bool fall(Doll& D, double dt, const Body* B) {
    const int q = dlStep(&D, dt, B); if (q == 2) { D.rise(turn); at = {FL.O[0], FL.O[1], FL.O[2]}; turn = FL.O[3]; walk(0, 0, 0, 1); joints(D.pose[1]); walk(0, 0, 0, 0); joints(D.pose[2]); } if (q) lie(D); return q != 3; // (rise: it still lies as it did, about its new place)
  }
};

// ---- you, on foot. The page reads and writes the numbers up to `down` (walker.js)
struct Walker {
  Foot F; double phase, speed; V3 at; double turn, down, walked, fixing, side; // (at, turn: the figure's; down: -1, or how the body is: Doll's state; fixing: how much longer it takes; side: 0..1, how far the stick is held to the side)
  double tick, was, fell; Figure fig; Doll D; Sky sky; trains::Ride ride; // (ride: the train they are in; was: the phase at the last footstep looked for; fell: in the air long enough to land with a thud)
  void show() { fig.at = at; fig.turn = turn; }
  // the figure over the feet, its gait from how far they've gone
  void sync(double dt) {
    const double sp = speed = hyp2(F.v.x, F.v.z), stride = fig.folk != 0 ? fig.stride(sp) : (0.9 + 0.42 * sp) * lo(1, sp / 0.5); auto turnOnce = [](double p) { return p - __builtin_trunc(p); }; // (metres a whole stride: the gait's own, so the feet don't slide)
    if (F.onGround != 0 && sp > 0.05 && stride > 1e-3) phase = turnOnce(phase + (sp * dt) / stride); else if (sp <= 0.05) { const double to = phase < 0.25 ? 0 : phase < 0.75 ? 0.5 : 1; phase = turnOnce(phase + (to - phase) * lo(1, dt * 6)); } // (coming to a stop: feet together)
    at = F.x; turn = F.head; show(); if (fig.folk != 0) fig.walk(phase, sp, F.air, 0);
  }
  void place(double x, double z, double way, double y) { const At g = below(x, z, y); F.x = {x, g.h, z}; F.v = {0, 0, 0}; F.head = way; F.onGround = 1; F.air = 0; F.gh = g.h; F.gn = g.n; F.gt = g.type; down = -1; speed = fixing = fell = ride.on = 0; sky.begin(Sky::ON_FOOT); sky.fold = sky.wide = 0; sync(0); was = phase; }
  bool aloft() const { return down < 0 && sky.up(); } bool afloat() const { return down < 0 && sky.how == Sky::AFLOAT; }
  // (mx, mz): where to go, its length how fast; f: 1 running, 2 a jump; B: the vehicle, whole: still something to fall on
  void step(double dt, double mx, double mz, int f, const Body* B, bool whole, Crowd* C, double t) {
    if (down < 0) { wkStep(&F, dt, mx, mz, f, B, C, t); sync(dt); return; }
    show(); const bool falls = fig.fall(D, dt, whole ? B : 0); at = fig.at; turn = fig.turn; down = D.state;
    if (D.state == 0 && D.t > 0.25) { const V3 p = D.x[PELVIS], v = (p - D.prev[PELVIS]) * 120; if (v.y < -6 && p.y - Sky::under(p, 60).h > Sky::HIGH) { leap(p - V3{0, 0.9, 0}, v, turn); ev(Q_SKY).a[0] = Sky::NOTHING; return; } } // (tumbling off something high: the same as stepping off it)
    if (!falls) { down = -1; F.x = at; F.head = turn; F.v = {0, 0, 0}; F.onGround = 1; F.air = phase = speed = 0; return; }
    const V3 to = D.state == 2 ? at : D.x[PELVIS] - V3{0, 0.9, 0}; F.x = F.x + (to - F.x) * (1 - fexp(-dt * 8)); // (the feet, which the camera follows, go along with the hips; getting up, to where it stands)
  }
  bool knock(V3 v, double y, double hop) { if (down >= 0 || fig.folk == 0) return false; show(); fig.hit(D, v, y, hop); down = 0; F.v = {0, 0, 0}; speed = 0; return true; }
  // ---- in the air (sky.h), or afloat. Off, at x going at v, facing way
  void leap(V3 x, V3 v, double way) { F.x = x; F.v = v; F.head = way; F.onGround = 0; F.air = 1; F.gh = -INF; F.gt = T_RUNWAY; down = -1; fixing = fell = ride.on = 0; sky.begin(Sky::FALLING); stands(); pose(0); }
  // the body's own lengths, from how it stands
  void stands() { if (fig.folk == 0) return; at = F.x; turn = F.head; show(); fig.walk(0, 0, 0, 0); V3 J[NJ]; fig.joints(J); sky.body(J, turn); for (double& m : sky.mix) m = 0; }
  void pose(double dt) { at = F.x; turn = F.head; speed = 0; show(); if (fig.folk == 0 || sky.had == 0) return; sky.posed(D.P, F.x, F.head, dt); fig.lie(D); }
  // a part of a frame of it -> what came of it (Sky::LANDED...). A rough landing is a tumble
  int flies(double dt, double sx, double sy, bool button, const Body* B, Crowd* C, double t) {
    const V3 v = F.v; const int did = sky.step(F, dt, sx, sy, button, B, C, t); side = ab(sx); if (sky.how != Sky::ON_FOOT) { pose(dt); return did; }
    sync(0); was = phase; if (did == Sky::ROUGH) { const double k = lo(1, 9 / hi(hyp2(v.x, v.z), 1e-6)); knock({v.x * k, 0, v.z * k}, __builtin_nan(""), 1); } return did;
  }
  // shoved out of something, that way
  void push(double x, double z) { F.x.x += x; F.x.z += z; const double l = hyp2(x, z); if (l < 1e-6) return; const double nx = x / l, nz = z / l, d = F.v.x * nx + F.v.z * nz; if (d < 0) { F.v.x -= d * nx; F.v.z -= d * nz; } F.blocked++; }
  V3 ahead() const { return {-fsin(F.head), 0, -fcos(F.head)}; }
  // into the train r, out of it at a stop, and carried by it: standing in the car, off to one end of it from where they look out
  void boards(const trains::Ride& r) { const double v = ride.view; ride = r; ride.on = 1; ride.view = v; ride.head = ride.at; ride.headWay = ride.way; ride.dark = ride.known = ride.mine = 0; carried(); }
  void carried() { const V3 w = unit(V3{ride.way.x, 0, ride.way.z}); F.v = {0, 0, 0}; F.x = ride.at + w * (-.3 * ride.len) + V3{0, 1, 0}; F.head = jatan2(-w.x, -w.z); F.onGround = 1; F.air = 0; F.gt = T_RUNWAY; side = fell = 0; sync(0); was = phase; F.v = ride.way * ride.v; }
  bool leaves() { V3 p; double a = F.head; if (!ride.out(p, a)) return false; place(p.x, p.z, a, p.y + 1); ride.off = 1; return true; }
  // near enough the vehicle, and facing it (within about 70 degrees of its middle)
  bool facing(V3 x) const { const V3 d = x - F.x, a = ahead(); const double l = hyp2(d.x, d.z); return l < 0.5 || (a.x * d.x + a.z * d.z) / l > 0.3; }

  // a part of a flight's frame. sx, sy: the stick, turned by yaw, the camera's heading (it looks along -z at 0)
  void go(double dt, double sx, double sy, double yaw, int f, const Body* B, bool whole, Crowd* C, double t) {
    if (sky.fold > 0 && !aloft()) sky.folds(dt, F.x);
    if (down < 0 && sky.how != Sky::ON_FOOT) { sky.fast = f & 1; const int did = flies(dt, sx, sy, f & 2, sky.how == Sky::AFLOAT && whole ? B : 0, C, t); const auto heard = [&](int what, double loud) { Ev& e = ev(Q_SOUND); e.a[0] = what; e.a[1] = loud; put(e.a + 2, F.x); e.a[5] = 0; }; if (did == Sky::LANDED || did == Sky::STANDS) heard(S_STEP, 1.6); else if (did == Sky::ROUGH) heard(S_IMPACT, 0.4); else if (did == Sky::SPLASH) heard(S_SPLASH, 1); if (did != Sky::NOTHING) ev(Q_SKY).a[0] = did; return; }
    if (fixing > 0) sx = sy = f = 0; const double l = hyp2(sx, sy), ax = -fsin(yaw), az = -fcos(yaw); side = l > 0.05 ? ab(sx) / l : 0; const V3 x0 = F.x; const double vy = F.v.y; step(dt, ax * sy - az * sx, az * sy + ax * sx, f, B, whole, C, t); walked += hyp2(F.x.x - x0.x, F.x.z - x0.z); if (down < 0 && off(vy)) return;
    // a footstep each time a foot is planted (the phase passing 0 and 0.5), and on landing
    const double b = was; was = phase; const bool on = F.onGround != 0; if (on && (fell != 0 || (speed > 0.4 && ((b < 0.5 && phase >= 0.5) || phase < b)))) { const int g = (int)F.gt; Ev& e = ev(Q_SOUND); e.a[0] = S_STEP; e.a[1] = fell != 0 ? 1.4 : 0.5 + speed / 6; put(e.a + 2, F.x); e.a[5] = g == T_GRASS ? 1 : g == T_SAND ? 2 : g == T_SNOW ? 3 : 0; } // (what is underfoot: sound.h footfall)
    fell = !on && F.air > 0.3;
  }
  // off an edge: into the air if it's a long way down, into the water, or down hard (vy: how fast it was falling)
  bool off(double vy) {
    if (F.onGround != 0 && F.gt != T_WATER) { if (vy < -9.5) knock({F.v.x * 0.6, 0, F.v.z * 0.6}, __builtin_nan(""), 0.5); return down >= 0; }
    if (F.gt == T_WATER && F.x.y <= F.gh + 0.01) { const V3 v = F.v; Ev& e = ev(Q_SOUND); e.a[0] = S_SPLASH; e.a[1] = 0.6; put(e.a + 2, F.x); stands(); F.x.y -= Sky::DEEP; F.v = {v.x * 0.3, 0, v.z * 0.3}; sky.begin(Sky::AFLOAT); pose(0); ev(Q_SKY).a[0] = Sky::SPLASH; return true; }
    if (F.v.y > -4 || F.x.y - Sky::under(F.x, 60).h < Sky::HIGH) return false; const V3 v = F.v; leap(F.x, v, F.head); ev(Q_SKY).a[0] = Sky::NOTHING; return true;
  }
  // mending the vehicle, going at v: sparks and a ratchet, then the page puts it right
  void mend(double dt, bool whole, V3 v, Fx& fx) {
    if (!whole) { fixing = 0; return; } fixing -= dt; tick -= dt; if (tick <= 0) { tick = 0.28; const V3 a = ahead(); fx.sparks({F.x.x + a.x * 0.7, F.x.y + 0.9, F.x.z + a.z * 0.7}, v, 6); const double no = __builtin_nan(""); Play::sound(rnd() < 0.5 ? S_ROTATE : S_MOVE, 1, {no, no, no}); }
    if (fixing <= 0) { fixing = 0; ev(Q_FIXED); }
  }
};

// ---- the crowd's, knocked over: six at once, at most
// a car hits whoever is on foot, at sp m/s (thrown at 14 at the most, the faster the higher) -> whether they went down; a slow one shoves them aside
static bool hitBy(Walker* w, double vx, double vz, double y, double sp) { if (!w) return false; const double k = sp > 14 ? 14 / sp : 1; return w->knock({vx * k, 0, vz * k}, y, 1 + lo(2.5, sp * 0.12)); }
static void shovedBy(Walker* w, double x, double z) { if (w) w->push(x, z); }

struct Fallers {
  static const int MOST = 6; double n, order[MOST]; // (order: which of `one` are down, as they fell. The page reads these: crowd.js)
  struct One { V3 at; double turn, state; Met who; i32 stamp, car; Figure fig; Doll D; double floorY, top; } one[MOST];
  bool knock(Crowd* C, const Met& o, V3 v, double y, double hop, bool car) {
    int k = 0; for (; k < MOST; k++) { bool taken = false; for (int i = 0; i < (int)n; i++) taken |= (int)order[i] == k; if (!taken) break; } if (k == MOST || one[k].fig.folk == 0) return false;
    One& a = one[k]; a.who = o; a.car = car; a.fig.size(o.h, a.floorY, a.top); a.at = a.fig.at = {o.x, o.y, o.z}; a.turn = a.fig.turn = o.yaw + PI; a.state = 0; m_figure(A_WEARS, a.fig.folk, &o.shirt); a.fig.walk(o.ph, o.sp, 0, 0);
    a.stamp = crHide(C, (int)o.plot, (int)o.i); a.fig.hit(a.D, v, y, hop); order[(int)n] = k; n++; return true;
  }
  void upAgain(int i) { for (int k = i; k + 1 < (int)n; k++) order[k] = order[k + 1]; n--; }
  // all of them back at once, as they were
  void clear(Crowd* C) { if (C) for (int i = 0; i < (int)n; i++) { const One& a = one[(int)order[i]]; crShow(C, (int)a.who.plot, a.stamp, (int)a.who.i, a.who.h, 0); } n = 0; }
  // a frame of it: the vehicle (0: none; whole: not in pieces) hitting people, w running into them; then each that's down. t: the crowd's time -> how many were hit
  int step(Crowd* C, double t, double dt, const Vehicle* A, double id, const Walker* w) {
    int hits = 0; const bool whole = A && A->h.dead == 0; const Body* B = whole ? bodyOf(*A, id) : 0; // (B: what those it has hit may fall on)
    if (whole && !w) { const V3 v = V(A->h, v); const double sp = len(v); if (sp > 2) { const Met* M = crHits(C, t, B, A->h.radius, 0, 0, 0); const int m = (int)FL.O[0]; for (int k = 0; k < m; k++) hits += knock(C, M[k], sp > 20 ? v * (20 / sp) : v, M[k].y + lo(1.2, 0.5 + hi(0, A->h.xy - M[k].y) * 0.5), 1.5 + lo(3, sp * 0.15), true); } } // (a plane's 100 m/s would throw someone out of sight)
    if (w && w->speed > 3.6) { const Met* M = crHits(C, t, 0, 0, w->F.x.x, w->F.x.y, w->F.x.z); const int m = (int)FL.O[0]; for (int k = 0; k < m; k++) hits += knock(C, M[k], w->F.v * 0.8, M[k].y + 1.1, 1.2, false); } // (running into someone knocks them down; walking, you bump them aside: people.h collide)
    for (int i = (int)n - 1; i >= 0; i--) { One& a = one[(int)order[i]]; const bool falls = a.fig.fall(a.D, dt, a.car ? B : 0); a.at = a.fig.at; a.turn = a.fig.turn; a.state = a.D.state; if (falls) continue; const double up[5] = {a.at.x, a.at.y, a.at.z, a.turn, t}; crShow(C, (int)a.who.plot, a.stamp, (int)a.who.i, a.who.h, up); upAgain(i); } // (back into the crowd where they stood up, walking on the way they face)
    return hits;
  }
};

// ---- all of it, for a flight's frame (round.h). You: 0, not out of the vehicle yet; crowd: 0, none here
struct Afoot {
  Walker* you; Fallers* down; Crowd* crowd; const i32* seats; double spotT; double* ld; const i32* ln; double lid; // (seats: as outOf has them; ld, ln, lid: the other vehicle there is of yours, left standing somewhere, 0: none)
  // the page's: the stick, the camera's heading, whether to run and to jump; dents: the vehicle has some; t: the crowd's time
  struct In { double sx, sy, yaw, run, jump, dents, t; } in;
  // for the page: near enough the vehicle to get in, to mend it; somewhere to get out
  // (near_: 4 a train that stands, 5 in one, at a stop: out of it, 6 in one that runs; 1 this one, 2 the other one, 3 a parked car, one on the road, or a plane or a boat that stands there: `pick`, its number)
  trains::Ride train; // (the one that could be got into: near_ 4)
  struct Out { double near_, mend, spot, how, far, pick; } out; // (how: Sky's; far: too far from it to walk back, or it's in pieces, or you're in the water: it can be brought)
  // the parachute, for whoever draws it (sited.h): whether it's there, where its lines meet, how it is turned, how much of its width and its height is there
  struct Chute { double on; V3 at; Qt q; double wide, tall; } chute;
  void frame(Play& P, Vehicle& A, double id, bool foot) { flown(P, A, id, foot); chute.on = 0; if (foot && you && you->sky.wide > 0) { const Sky& s = you->sky; chute = {1, s.at, s.q, s.wide, s.tall}; } }
  // your car kept out of the other one of yours, which stands where you left it (by eight points round its own body, a hand's breadth over the ground)
  void outOfOther(Play& P, Vehicle& A, double id) {
    Head& h = A.h; if (!ld || h.isCar == 0 || h.dead != 0) return; const Vehicle L = vehicleAt(ld, ln); if (L.h.dead != 0 || !(len(V(L.h, x) - V(h, x)) < h.radius + L.h.radius + 1)) return;
    const Body& B = *bodyOf(A, id); double b[6] = {INF, INF, INF, -INF, -INF, -INF}; for (int k = 0; k < (int)B.n; k++) for (int i = 0; i < 3; i++) { b[i] = lo(b[i], B.b[k][i]); b[i + 3] = hi(b[i + 3], B.b[k][i + 3]); }
    V3 q[8]; int n = 0; for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) if (i != 1 || j != 1) q[n++] = rot({mix(b[0], b[3], i * 0.5), b[1] + 0.1, mix(b[2], b[5], j * 0.5)}, B.q); const Body& O = *bodyOf(L, lid); double hard = 0;
    for (const V3& e : q) { V3 p; if (!outOfVehicle(O, V(h, x) + e, 0.05, p)) continue; const double l = len(p); if (l < 1e-6) continue; const V3 u = p * (1 / l); const double vn = dot(V(h, v), u); V(h, x) = V(h, x) + p; if (vn < 0) { V(h, v) = V(h, v) - u * (1.2 * vn); hard = hi(hard, -vn); } }
    if (hard > 1) { Play::sound(S_IMPACT, lo(0.6, 0.1 + hard / 40), V(h, x)); P.shake(lo(0.4, hard / 40)); ev(Q_BUMP).a[0] = hard; }
  }
  void flown(Play& P, Vehicle& A, double id, bool foot) {
    foot = foot && you; if (!foot) outOfOther(P, A, id); if (P.street) { double* o = P.street->left; o[3] = 0; if (ld) { const Vehicle L = vehicleAt(ld, ln); game::put(o, V(L.h, x)); o[3] = lo(6, L.h.radius * 0.6); } } /* (the traffic stops behind it) */ if (!foot && !crowd) return; areset(); Head& h = A.h; const double dt = P.out.h; const V3 x = V(h, x);
    if (foot && you->ride.on != 0) { rides(P, dt * P.out.parts); return; }
    for (int k = 0; k < (int)P.out.parts; k++) {
      const bool whole = h.dead == 0; if (foot) { you->go(dt, in.sx, in.sy, in.yaw, (in.run != 0 ? 1 : 0) | (in.jump != 0 ? 2 : 0), bodyOf(A, id), whole, crowd, in.t); in.jump = 0; if (you->fixing > 0) you->mend(dt, whole, V(h, v), *P.fx); }
      if (crowd && down->step(crowd, in.t, dt, &A, id, foot ? you : 0)) { Play::sound(S_IMPACT, foot ? 0.15 : 0.3, foot ? you->F.x : x); if (!foot) V(h, v) = V(h, v) * 0.99; }
      if (foot && you->down < 0 && ld) { const Vehicle L = vehicleAt(ld, ln); V3 p; if (L.h.dead == 0 && len(V(L.h, x) - you->F.x) < L.h.radius + 3 && outOfVehicle(*bodyOf(L, lid), you->F.x, WIDE, p)) you->push(p.x, p.z); }
      if (!foot || !P.street) continue; if (you->down < 0) P.street->bars(you->F.x, you);
      if (you->down < 0 && P.street->rails) { V3 p, v; const int m = trains::meets(*P.street->rails, P.street->clock, you->F.x, 1.7, p, v); if (m) { shovedBy(you, p.x, p.z); if (m == 2 && hitBy(you, v.x, v.z, you->F.x.y + 0.9, hyp2(v.x, v.z))) { Play::sound(S_IMPACT, 0.3, you->F.x); P.shake(0.3); ev(Q_KNOCKED).a[0] = 1; } } }
      const Foot& F = you->F; const bool up = you->down < 0; const V3 p = up ? F.x : you->D.x[PELVIS]; double w[6] = {F.x.x, F.x.y, F.x.z, p.x, p.z, up ? 1.0 : 0.0}; P.street->contacts(whole ? &A : 0, id, w, you);
      const double b = FL.O[0]; const bool hit = FL.O[1] != 0; if (b > 1) { Play::sound(S_IMPACT, lo(0.6, 0.1 + b / 40), x); ev(Q_BUMP).a[0] = b; } if (hit) { Play::sound(S_IMPACT, 0.3, F.x); P.shake(0.3); ev(Q_KNOCKED); }
    }
  }
  // carried by a train: at its last stop, or if it is gone, out of it
  void rides(Play& P, double dt) {
    Walker& w = *you; trains::Ride& r = w.ride; const trains::Trains* T = P.street ? P.street->rails : 0; const double clock = P.street ? P.street->clock : 0; if (T) { trains::Mine& M = T->mine; const auto its = [&] { return trains::Drive::drives(*T, r.leg, fl((clock - T->L[r.leg].first) / T->L[r.leg].every) - r.which_); }; if (r.known != 0 && r.view == trains::Ride::AHEAD && in.sy > .3 && !its()) { trains::Drive::take(*T, clock, r.leg, r.which_); ev(Q_TRAIN).a[0] = 2; } r.mine = M.held = r.known != 0 && its(); if (M.held) { const int did = trains::Drive::drive(*T, clock, dt, in.sy); if (did != 0) { Ev& e = ev(Q_TRAIN); e.a[0] = 2 + did; e.a[1] = M.mark; } if (in.jump != 0) M.horn = true; } }
    in.jump = 0; const bool there = T && r.step(*T, clock); r.known = there; if (!there || r.over != 0 || (r.stands != 0 && r.last != 0)) { const bool here = there && r.stands != 0 && w.leaves(); if (!here) { w.place(r.from.x, r.from.z, w.F.head, r.from.y + 1); r.off = 1; } if (T) T->mine.held = false; ev(Q_TRAIN).a[0] = here; return; }
    w.carried(); r.dark = !(MAP.on && Eye::covered(r.at.x, r.at.z, r.at.y + 1)) && gridAt(r.at.x, r.at.z) > r.at.y + 4 && gridAt(r.head.x, r.head.z) > r.head.y + 4;
    if (crowd) down->step(crowd, in.t, dt, 0, 0, 0);
  }
  // the camera over your shoulder
  void look(Eye& E, const Vehicle& A, double id) const {
    if (you->ride.on != 0) { you->ride.look(E); E.whom = you->F.x; E.back = 1; E.lift = 0; return; } if (you->ride.off != 0) { you->ride.off = 0; E.forget(Eye::WALKING); }
    const Walker& w = *you; const bool up = w.aloft(); E.in.side = up ? 1 : w.side; const V3 on = w.F.x - E.whom; if (up && (E.has & Eye::WALKING) && len(on) < 30) E.pos = E.pos + on; E.whom = w.F.x; /* (it falls with you, by as much as you have: a flight paused holds it still) */ /* (under the parachute all of it shows) */ const bool chute_ = up && w.sky.how == Sky::OPEN, fresh = !(E.has & Eye::WALKING); const double want = !up ? 1 : chute_ ? 3.4 : 1.5, high = chute_ ? 2.6 : 0, k = fresh ? 1 : 1 - fexp(-E.in.dt * 2); E.back += (want - E.back) * k; E.lift += (high - E.lift) * k;
    E.walk(w.F.x + V3{0, E.lift, 0}, w.F.head, up ? 1 : w.speed, 4.2 * clampd(E.in.dist, 0.5, 3) * E.back + 2, A.h.dead != 0 ? 0 : bodyOf(A, id));
  }
  // what can be done from here. While it's stopped, somewhere to get out is looked for four times a second, so that it's only offered when there's somewhere to step
  void offers(const Vehicle& A, double id, double dt, bool foot, Street* S, const Play::Lies* lies) { // (lies: the wreck, if it is one that lies still)
    const Head& h = A.h; out.near_ = out.mend = out.how = out.far = 0; out.pick = -1; if (foot) {
      if (you->ride.on != 0) { out.near_ = you->ride.open != 0 ? 5 : 6; return; } out.how = you->down < 0 ? you->sky.how : 0; if (you->aloft()) return; out.far = h.dead != 0 || you->afloat() || !(len(V(h, x) - you->F.x) < 60);
      if (you->down >= 0) return; const V3 f = you->F.x; const double d = h.dead != 0 ? INF : reach(*bodyOf(A, id), f), own = h.drowned != 0 ? INF : d; out.near_ = own < AT_HAND;
      // another one, nearer than this: the one left standing, or a parked car. Not while this one still goes somewhere without you
      if (h.dead != 0 || h.drowned != 0 || (len(V(h, v)) < 1.5 && (h.onGround != 0 || h.isBoat != 0))) {
        double b = lo(own, AT_HAND) + (own < AT_HAND && !you->facing(V(h, x)) ? 1.5 : 0); if (ld) { const Vehicle L = vehicleAt(ld, ln); const double e = L.h.dead != 0 || L.h.drowned != 0 || !(len(V(L.h, x) - f) < L.h.radius + 6) ? INF : reach(*bodyOf(L, lid), f); if (e < AT_HAND && e + (you->facing(V(L.h, x)) ? 0 : 1.5) < b) { b = e; out.near_ = 2; } }
        if (S && (you->F.onGround != 0 || you->afloat())) { double e = INF; const int k = S->standingBy(f, you->ahead(), AT_HAND, you->afloat(), e); if (k >= 0 && e < b) { b = e; out.near_ = 3; out.pick = STANDING + k; S->stands[k].held = 12; } }
        if (S) for (int k = 0; k < S->nStand; k++) if (Waits& q = S->stands[k]; q.what == STAND_HELI && !q.gone && len(V3{q.x, q.y, q.z} - f) < 40) q.held = 5; /* (it waits for whoever comes) */
        if (S && you->F.onGround != 0) { double e = INF; const int k = S->parkedBy(f, you->ahead(), AT_HAND, e); if (k >= 0 && e < b) { b = e; out.near_ = 3; out.pick = k; } e = INF; const int m = S->rollingBy(f, you->ahead(), AT_HAND, e); if (m >= 0 && e < b) { out.near_ = 3; out.pick = ROLLING + m; S->awaits(m, dt); } }
      }
      if (S && S->rails && out.near_ == 0 && you->F.onGround != 0 && you->fixing <= 0 && trains::Ride::nears(*S->rails, S->clock, you->F.x, 3.2, train)) out.near_ = 4;
      if (you->afloat() || d > AT_HAND || you->fixing > 0 || !you->facing(V(h, x))) return;
      bool hurt = in.dents != 0; for (int k = 0; k < A.np && !hurt; k++) hurt = A.P[k].alive == 0 || A.P[k].dmg > 0 || A.P[k].scorched != 0; out.mend = hurt; return;
    }
    if (h.dead != 0 ? !lies : !Flight(const_cast<Vehicle&>(A)).slow() || (h.onGround == 0 && h.isBoat == 0)) { out.spot = spotT = 0; return; } if ((spotT -= dt) <= 0) { spotT = 0.25; out.spot = h.dead != 0 ? outOfWreck(*lies) : outOf(A, id, seats); }
  }
};

// ---- you. folk: the figure (0: none, tests), its bones; its legs' lengths, its soles' and head's height; tall: how tall it's to be
EX(afNew) Walker* afNew(double folk, V3* bones, double thigh, double shin, double floorY, double top, double tall) { Walker* w = (Walker*)halloc(sizeof(Walker)); memset((void*)w, 0, sizeof *w); w->down = -1; w->F.onGround = 1; w->fig.folk = folk; w->fig.bones = bones; w->fig.thigh = thigh; w->fig.shin = shin; w->fig.scale = 1; if (folk != 0) w->fig.size(tall, floorY, top); return w; }
EX(afRoot) void afRoot(const Walker* w, double* m) { w->fig.place(m); } // (where the figure is, 16 numbers)
EX(afEnd) void afEnd(void* p) { hfree(p); }
EX(afPlace) void afPlace(Walker* w, double x, double z, double way, double y) { w->place(x, z, way, y); }
EX(afSync) void afSync(Walker* w, double dt) { w->sync(dt); }
EX(afStep) void afStep(Walker* w, double dt, double mx, double mz, int f, double* d, const i32* n, Crowd* C, double t) { if (!d) { w->step(dt, mx, mz, f, 0, false, C, t); return; } const Vehicle A = vehicleAt(d, n); w->step(dt, mx, mz, f, bodyOf(A, 0), A.h.dead == 0, C, t); }
EX(afKnock) int afKnock(Walker* w, double vx, double vy, double vz, double y, double hop) { return w->knock({vx, vy, vz}, y, hop); }
EX(afPush) void afPush(Walker* w, double x, double z) { w->push(x, z); }
EX(afFix) void afFix(Walker* w) { w->fixing = FIXING; w->tick = 0; }
// in the air: let go of there; a step of it with the stick as it is held (button: the parachute's) -> what came of it; how it is (Sky's numbers, from `how`)
EX(afLeap) void afLeap(Walker* w, double x, double y, double z, double vx, double vy, double vz, double way) { w->leap({x, y, z}, {vx, vy, vz}, way); }
EX(afGo) int afGo(Walker* w, double dt, double sx, double sy, double yaw, int f, Crowd* C, double t) { FL.nEv = 0; w->go(dt, sx, sy, yaw, f, 0, false, C, t); for (int i = 0; i < FL.nEv; i++) if (FL.EV[i].kind == (double)Q_SKY) return 1 + (int)FL.EV[i].a[0]; return 0; }
EX(afChute) double* afChute(Afoot* K) { return &K->chute.on; }
EX(afSky) double* afSky(Walker* w) { return &w->sky.how; }
EX(afDoll) Doll* afDoll(Walker* w) { return &w->D; }
// ---- the vehicle, by someone on foot: how far off it is; where to get out of it (O: x, y, z, heading); the camera behind them
EX(afReach) double afReach(double* d, const i32* n, double x, double y, double z) { return reach(*bodyOf(vehicleAt(d, n), 0), {x, y, z}); }
EX(afExit) int afExit(double* d, const i32* n, const i32* seats) { return outOf(vehicleAt(d, n), 0, seats); }
EX(afLook) void afLook(Eye* E, double x, double y, double z, double way, double speed, double r, double* d, const i32* n) { E->walk({x, y, z}, way, speed, r, d ? bodyOf(vehicleAt(d, n), 0) : 0); }
// ---- those knocked over. Their figures, one each; someone (o) knocked over by hand; the frame, outside a flight's
EX(flNew) Fallers* flNew() { Fallers* L = (Fallers*)halloc(sizeof(Fallers)); memset((void*)L, 0, sizeof *L); return L; }
EX(flFigure) void flFigure(Fallers* L, int k, double folk, V3* bones, double thigh, double shin, double floorY, double top) { auto& a = L->one[k]; a.fig.folk = folk; a.fig.bones = bones; a.fig.thigh = thigh; a.fig.shin = shin; a.floorY = floorY; a.top = top; }
EX(flOne) double* flOne(Fallers* L, int k) { return &L->one[k].at.x; }
EX(flKnock) int flKnock(Fallers* L, Crowd* C, const Met* o, double vx, double vy, double vz, double y, double hop, int car) { return L->knock(C, *o, {vx, vy, vz}, y, hop, car); }
EX(flStep) int flStep(Fallers* L, Crowd* C, double t, double dt, double* d, const i32* n, const Walker* w) { if (!d) return L->step(C, t, dt, 0, 0, w); const Vehicle A = vehicleAt(d, n); return L->step(C, t, dt, &A, 0, w); }
// the i-th of those down: its figure, and where that is (16 numbers); 0: no more
EX(flDown) double flDown(const Fallers* L, int i, double* m) { if (!L || i >= (int)L->n) return 0; const Figure& g = L->one[(int)L->order[i]].fig; g.place(m); return g.folk; }
EX(flClear) void flClear(Fallers* L, Crowd* C) { L->clear(C); }
}

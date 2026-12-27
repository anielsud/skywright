// Whoever is on foot, run: you out of your vehicle, and the people of the crowd who have been knocked over (src/walker.js, src/crowd.js; src/roundK.js for a flight's frame).
//   Walker   your feet (people.h walk), the figure over them and its gait, a body knocked over and up again, footsteps, a repair with its sparks, whether the vehicle is in reach
//   Fallers  people hit by your vehicle, or run into: out of the crowd as a figure of their own, tumbling, lying, getting up, and back into the crowd where they stand
// How a body falls, what stands in the way and who is about are people.h's; the figures are the people's own module's (folk.cpp fkFigure), lent by the page.
#pragma once
#include "play.h"
#include "people.h"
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
enum { Q_FIXED = Q_ENGINEON + 1, Q_KNOCKED }; enum { S_ROTATE = S_BOOM + 1, S_MOVE, S_STEP }; // (after play.h's: flightK.js EV, playK.js SOUNDS)
extern "C" { // (game.cpp's, by people.h)
  Met* crHits(Crowd* C, double t, const Body* B, double r, double x, double y, double z); int crHide(Crowd* C, int plot, int i); void crShow(Crowd* C, int plot, int stamp, int i, double h, const double* up);
  void wkStep(Foot* F, double dt, double mx, double mz, int f, const Body* B, Crowd* C, double t); int dlStep(Doll* D, double dt, const Body* B); void dlJoints(const V3* p, const Qt* q, const double* M, double thigh, double shin, V3* J); void dlBones(const Doll* D, const double* M, V3* p, Qt* q);
}
static constexpr double AT_HAND = 2.5, FIXING = 1.6; // (m from the vehicle's parts to get in or mend it: walker.js WALK.reach; how long mending it takes)

// ---- the vehicle as people.h has it: its live parts' boxes, their hulls and whole tyres. Looked at again when another part is off, or on; id: a number of its own (0: not kept)
static const Body* bodyOf(const Vehicle& A, double id) {
  static const int MOST = 256; static double box[8 + MOST * 6], whose = 0; static u64 had = 0; Body* B = (Body*)box; u64 now = 1469598103934665603ull; for (int k = 0; k < A.np; k++) now = (now ^ (A.P[k].alive != 0)) * 1099511628211ull;
  if (id == 0 || id != whose || now != had) { int n = 0; for (int k = 0; k < A.np && n < MOST; k++) if (A.P[k].alive != 0) { V3 a, b; made::boxOf(A, k, true, a, b); if (!(a.x < INF)) continue; double* o = box + 8 + n++ * 6; put(o, a); put(o + 3, b); } box[7] = n; whose = id; had = now; }
  B->x = V(A.h, x); B->q = {A.h.qx, A.h.qy, A.h.qz, A.h.qw}; return B;
}
// where to get out of it (people.h exitSpot): from beside its cockpit, a car's body, else its fuselage, else its first part. seats: 1, 2, 3 for those, a part each
static bool outOf(const Vehicle& A, double id, const i32* seats) {
  int from = -1, best = 9; for (int k = 0; k < A.np; k++) { const int s = seats[k] ? seats[k] : 8; if (s >= best || A.P[k].alive == 0) continue; V3 a, b; made::boxOf(A, k, true, a, b); if (a.x < INF) { best = s; from = k; } } if (from < 0) return false;
  const Body* B = bodyOf(A, id); double span = 0; for (int k = 0; k < (int)B->n; k++) { const double* b = B->b[0] + k * 6; span = hi(span, hi(len(get(b)), len(get(b + 3)))); } const V3 s = Flight(const_cast<Vehicle&>(A)).at(V(A.P[from], c)); return exitSpot(*B, s, roundAt(s.x, s.z, span + 3.5, 0));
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
  double tick, was, fell; Figure fig; Doll D; // (was: the phase at the last footstep looked for; fell: in the air long enough to land with a thud)
  void show() { fig.at = at; fig.turn = turn; }
  // the figure over the feet, its gait from how far they've gone
  void sync(double dt) {
    const double sp = speed = hyp2(F.v.x, F.v.z), stride = fig.folk != 0 ? fig.stride(sp) : (0.9 + 0.42 * sp) * lo(1, sp / 0.5); auto turnOnce = [](double p) { return p - __builtin_trunc(p); }; // (metres a whole stride: the gait's own, so the feet don't slide)
    if (F.onGround != 0 && sp > 0.05 && stride > 1e-3) phase = turnOnce(phase + (sp * dt) / stride); else if (sp <= 0.05) { const double to = phase < 0.25 ? 0 : phase < 0.75 ? 0.5 : 1; phase = turnOnce(phase + (to - phase) * lo(1, dt * 6)); } // (coming to a stop: feet together)
    at = F.x; turn = F.head; show(); if (fig.folk != 0) fig.walk(phase, sp, F.air, 0);
  }
  void place(double x, double z, double way, double y) { const At g = below(x, z, y); F.x = {x, g.h, z}; F.v = {0, 0, 0}; F.head = way; F.onGround = 1; F.air = 0; F.gh = g.h; F.gn = g.n; F.gt = g.type; down = -1; speed = fixing = fell = 0; sync(0); was = phase; }
  // (mx, mz): where to go, its length how fast; f: 1 running, 2 a jump; B: the vehicle, whole: still something to fall on
  void step(double dt, double mx, double mz, int f, const Body* B, bool whole, Crowd* C, double t) {
    if (down < 0) { wkStep(&F, dt, mx, mz, f, B, C, t); sync(dt); return; }
    show(); const bool falls = fig.fall(D, dt, whole ? B : 0); at = fig.at; turn = fig.turn; down = D.state;
    if (!falls) { down = -1; F.x = at; F.head = turn; F.v = {0, 0, 0}; F.onGround = 1; F.air = phase = speed = 0; return; }
    const V3 to = D.state == 2 ? at : D.x[PELVIS] - V3{0, 0.9, 0}; F.x = F.x + (to - F.x) * (1 - fexp(-dt * 8)); // (the feet, which the camera follows, go along with the hips; getting up, to where it stands)
  }
  bool knock(V3 v, double y, double hop) { if (down >= 0 || fig.folk == 0) return false; show(); fig.hit(D, v, y, hop); down = 0; F.v = {0, 0, 0}; speed = 0; return true; }
  // shoved out of something, that way
  void push(double x, double z) { F.x.x += x; F.x.z += z; const double l = hyp2(x, z); if (l < 1e-6) return; const double nx = x / l, nz = z / l, d = F.v.x * nx + F.v.z * nz; if (d < 0) { F.v.x -= d * nx; F.v.z -= d * nz; } F.blocked++; }
  V3 ahead() const { return {-fsin(F.head), 0, -fcos(F.head)}; }
  // near enough the vehicle, and facing it (within about 70 degrees of its middle)
  bool facing(V3 x) const { const V3 d = x - F.x, a = ahead(); const double l = hyp2(d.x, d.z); return l < 0.5 || (a.x * d.x + a.z * d.z) / l > 0.3; }

  // a part of a flight's frame. sx, sy: the stick, turned by yaw, the camera's heading (it looks along -z at 0)
  void go(double dt, double sx, double sy, double yaw, int f, const Body* B, bool whole, Crowd* C, double t) {
    if (fixing > 0) sx = sy = f = 0; const double l = hyp2(sx, sy), ax = -fsin(yaw), az = -fcos(yaw); side = l > 0.05 ? ab(sx) / l : 0; const V3 x0 = F.x; step(dt, ax * sy - az * sx, az * sy + ax * sx, f, B, whole, C, t); walked += hyp2(F.x.x - x0.x, F.x.z - x0.z);
    // a footstep each time a foot is planted (the phase passing 0 and 0.5), and on landing
    const double b = was; was = phase; const bool on = F.onGround != 0; if (on && (fell != 0 || (speed > 0.4 && ((b < 0.5 && phase >= 0.5) || phase < b)))) { const int g = (int)F.gt; Ev& e = ev(Q_SOUND); e.a[0] = S_STEP; e.a[1] = fell != 0 ? 1.4 : 0.5 + speed / 6; put(e.a + 2, F.x); e.a[5] = g == T_SAND || g == T_GRASS || g == T_SNOW; } // (soft underfoot)
    fell = !on && F.air > 0.3;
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
  Walker* you; Fallers* down; Crowd* crowd; const i32* seats; double spotT; // (seats: as outOf has them)
  // the page's: the stick, the camera's heading, whether to run and to jump; dents: the vehicle has some; t: the crowd's time
  struct In { double sx, sy, yaw, run, jump, dents, t; } in;
  // for the page: near enough the vehicle to get in, to mend it; somewhere to get out
  struct Out { double near_, mend, spot; } out;
  void frame(Play& P, Vehicle& A, double id, bool foot) {
    foot = foot && you; if (!foot && !crowd) return; areset(); Head& h = A.h; const double dt = P.out.h; const V3 x = V(h, x);
    for (int k = 0; k < (int)P.out.parts; k++) {
      const bool whole = h.dead == 0; if (foot) { you->go(dt, in.sx, in.sy, in.yaw, (in.run != 0 ? 1 : 0) | (in.jump != 0 ? 2 : 0), bodyOf(A, id), whole, crowd, in.t); in.jump = 0; if (you->fixing > 0) you->mend(dt, whole, V(h, v), *P.fx); }
      if (crowd && down->step(crowd, in.t, dt, &A, id, foot ? you : 0)) { Play::sound(S_IMPACT, foot ? 0.15 : 0.3, foot ? you->F.x : x); if (!foot) V(h, v) = V(h, v) * 0.99; }
      if (!foot || !P.street) continue; const Foot& F = you->F; const bool up = you->down < 0; const V3 p = up ? F.x : you->D.x[PELVIS]; double w[6] = {F.x.x, F.x.y, F.x.z, p.x, p.z, up ? 1.0 : 0.0}; P.street->contacts(whole ? &A : 0, id, w, you);
      const double b = FL.O[0]; const bool hit = FL.O[1] != 0; if (b > 1) { Play::sound(S_IMPACT, lo(0.6, 0.1 + b / 40), x); ev(Q_BUMP).a[0] = b; } if (hit) { Play::sound(S_IMPACT, 0.3, F.x); P.shake(0.3); ev(Q_KNOCKED); }
    }
  }
  // the camera over your shoulder
  void look(Eye& E, const Vehicle& A, double id) const { E.in.side = you->side; E.walk(you->F.x, you->F.head, you->speed, 4.2 * clampd(E.in.dist, 0.5, 3) + 2, A.h.dead != 0 ? 0 : bodyOf(A, id)); }
  // what can be done from here. While it's stopped, somewhere to get out is looked for four times a second, so that it's only offered when there's somewhere to step
  void offers(const Vehicle& A, double id, double dt, bool foot) {
    const Head& h = A.h; out.near_ = out.mend = 0; if (foot) {
      if (h.dead != 0 || you->down >= 0) return; const double d = reach(*bodyOf(A, id), you->F.x); out.near_ = d < AT_HAND; if (d > AT_HAND || you->fixing > 0 || !you->facing(V(h, x))) return;
      bool hurt = in.dents != 0; for (int k = 0; k < A.np && !hurt; k++) hurt = A.P[k].alive == 0 || A.P[k].dmg > 0 || A.P[k].scorched != 0; out.mend = hurt; return;
    }
    if (h.dead != 0 || !(len(V(h, v)) < 1.5) || (h.onGround == 0 && h.isBoat == 0)) { out.spot = spotT = 0; return; } if ((spotT -= dt) <= 0) { spotT = 0.25; out.spot = outOf(A, id, seats); }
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

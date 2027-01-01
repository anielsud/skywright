// A flight's frame, whole, in one call (src/roundK.js frame; src/main.js stepFlight), in two halves, which something of the page's that flies the vehicle itself calls apart, moving it in between:
//   fly   your vehicle and all it runs into (play.h), then all else that moves: the launch pad's arm and steam, the air round something fast, the traffic, birds, boats and
//         aircraft, what of the traffic it meets in its new places, a boat's wake, the smoke and fire, falling buildings
//         and whoever is on foot: you, out of it, or those of the crowd knocked over
//   see   its people, as the g and the controls move them, then the camera (a seat's eye is its sitter's), what the g does to the eyes, the air rushing past, the weather there, the vehicle's lamps, what there is
//         to hear, the ring race or the landing challenge, whether the flight is over, what the voice in the cockpit says, and, looking out of it, its instruments and screens
// The page says once what flies (rdWith), and each frame what it alone knows (In). What it has to show, play or write comes back as numbers (Out) and as the events of play.h.
#pragma once
#include "play.h"
#include "cameras.h"
#include "nightlamps.h"
#include "heard.h"
#include "missions.h"
#include "laps.h"
#include "cockpit.h"
#include "aboard.h"
#include "displays.h"
#include "afoot.h"
namespace game {
struct Whole {
  enum { PLAY, FX, SONIC, STREET, MOVERS, NAV_HELI, NAV_PLANE, WRECK, PAD, EYE, SIGHT, WEATHER, NAV, CALLER, CREW, LIVE, AFOOT, RACE, APPROACH, HOW_MANY };
  void* with[HOW_MANY]; template <class T> T* its(int k) const { return (T*)with[k]; }
  // built: there are built things to stand on; seen: the vehicle is drawn; damp: how much the wet and the cloud hide of its shock; lamps, fog: as its lamps have them; deck: the pad's height, NaN: not started there; boat: it has a wake; clock: the streets' (traffic.h: signals and all on the new roads go by it); fresh: some of the new roads near it aren't in yet
  struct In { double now, built, dark, seen, damp, lamps, fog, deck, boat, clock, fresh; V3 at; /* (where the camera is, as the last frame left it) */
    /* see: its way (cameras.h; WALK: you are on foot), the game's time moved, its real time, the world's clock; sits: it looks out of the seat its people were told of (aboard.h Seat); up: that seat's; suit, shows: as cockpit.h Sight; rush: the air rushes past; over: it's over already; inside: heard from the cockpit; can: what could be said, a bit each */
    double mode, moved, dt, t, sits; V3 up; double suit, shows, rush, over, inside, can; } in;
  // met: where the events of meeting the traffic start; drove: the traffic decided its driving; heli.., plane..: where they are, land: its searchlight; lampsHeli.., own: which lamps are on has changed; told: the weather's (weather.h); looked: where the events of the second half start
  struct Out { double met, drove; V3 heli; double land; V3 plane; double lampsHeli, lampsPlane, own, told, looked; } out; double lampsOn; /* (how much of the lamps is on the vehicle: see) */

  int fly(double* d, const i32* n, double id) {
    Play& P = *its<Play>(PLAY); Fx& F = *its<Fx>(FX); Weather& X = *its<Weather>(WEATHER); const V3 eye = in.at; FL.EN = {}; FL.EN.shapes = in.built != 0; put(FL.EN.base, X.s.windBase); put(FL.EN.gust, X.s.gust); FL.EN.th = (double*)X.th.p; FL.EN.nTh = X.th.n;
    Vehicle A = fresh(d, n); HITS.carWalls(A, P.in.dt, (int)id); P.id = id; P.anyEngine = A.ne > 0; if (P.bring.on != 0) P.brought(A); if (const Wreck* K = its<Wreck>(WRECK); K && K->nTop) P.in.high = 1; /* (a tower's falling top can be met well over the ground) */ P.fly(A); const double real = P.in.dt, dt = P.out.dt; const Head& h = A.h;
    if (Launch* L = its<Launch>(PAD); L && L->stands && in.deck == in.deck) {
      L->frame(real, P.out.on != 0 && h.dead == 0 ? P.out.thr : 0, h.xy - in.deck, P.out.hold > 0 || P.out.on != 0);
      for (int k = 0; k < L->nPuff; k++) { const Launch::Puff& q = L->puff[k]; F.smoke.add(q.at.x, q.at.y, q.at.z, q.v.x, q.v.y, q.v.z, q.life, q.s0, q.s1, q.col[0], q.col[1], q.col[2], q.a, q.drag, q.grav); }
    }
    if (Sonic* S = its<Sonic>(SONIC)) { const float c[3] = {(float)X.s.cLit.x, (float)X.s.cLit.y, (float)X.s.cLit.z}; S->step(F, A, dt, in.seen != 0, in.damp, c); if (P.own) P.own->aired(A, *S, in.seen != 0); }
    out.drove = 0; if (its<Street>(STREET)) { Street& T = *its<Street>(STREET); T.fresh = in.fresh != 0; T.clock = in.clock; T.ways(false); T.cam = 1; T.night = in.dark != 0; T.camx = eye.x; T.camy = eye.y; T.camz = eye.z; out.drove = T.update(dt); T.fly(dt); } // (none: a place with no traffic in it)
    if (its<Movers>(MOVERS)) {
      Movers& M = *its<Movers>(MOVERS); M.boats(dt, in.now, &eye); M.heli(dt); M.plane(dt); for (int k = 0; k < M.nPuff; k++) { const double* q = M.puff[k]; F.smoke.add(q[0], WLD.water + 0.3, q[1], q[2], 0.2, q[3], 6, 1.5, 5, 0.95, 0.97, 1, 0.5, 0.3, 0); } // (the boats' wakes)
      out.heli = M.R[HELI].p; out.land = M.H.land; out.plane = M.R[PLANE].p;
    }
    if (Street* S = its<Street>(STREET); S && S->rails) trains::smoke(*S->rails, in.clock, dt, eye, [&](V3 q, V3 v, double dark, bool stands) { const double c = stands ? .93 : .88 - dark; F.smoke.add(q.x, q.y, q.z, v.x, v.y, v.z, stands ? 3 : 6, stands ? .5 : .9, stands ? 3 : 8, c, c, c * 1.01, stands ? .6 : .85, .45, -.3); }); // (the steam engines')
    Nav *a = its<Nav>(NAV_HELI), *b = its<Nav>(NAV_PLANE); out.lampsHeli = a ? a->frame(dt, out.land, 0, in.lamps, in.fog, 0) : 0; out.lampsPlane = b ? b->frame(dt, 1, 0, in.lamps, in.fog, 0) : 0;
    nDown = 0; out.met = FL.nEv; P.met(A); if (F.wake && in.boat != 0) F.wake->step(F, A, dt); const V3 wind = X.s.windBase + X.s.gust; fxStep(&F, dt, wind.x, wind.z);
    if (Wreck* K = its<Wreck>(WRECK); K && K->H.n) for (int k = 0; k < P.out.parts; k++) K->frame(P.out.h, eye.x, eye.z); // (nothing touched yet: nothing to do)
    if (Wreck* K = its<Wreck>(WRECK)) K->fx = &F;
    if (Afoot* K = its<Afoot>(AFOOT)) K->frame(P, A, id, P.in.foot != 0);
    if (P.own && P.in.led == 0) { P.own->seen(A, d, n, dt); const int m = FL.nEv; for (int i = 0; i < m; i++) if (FL.EV[i].kind == (double)Q_FIXED) FL.EV[i].a[0] = P.repair(A); P.lie(); } // (led: something of the page's flies it, and says when)
    if (P.in.foot == 0) for (int i = 0; i < FL.nEv && nDown < 4; i++) if (FL.EV[i].kind == (double)V_LANDING) down[nDown++] = FL.EV[i].a[0]; // (touch-downs: the landing challenge and the voice go by them)
    return FL.nEv;
  }
  // the two as one, with what comes between them: the blow shakes the camera (what shakes it later, the next frame's), which looks at the biggest piece of what was a vehicle, from outside, once there's nobody left to see out of it
  int frame(double* d, const i32* n, double id) {
    shook(); fly(d, n, id); Play& P = *its<Play>(PLAY); Eye& E = *its<Eye>(EYE); const Vehicle A = vehicleAt(d, n); const Head& h = A.h; const bool foot = (int)in.mode == Eye::WALK; const double shock = P.out.shock, shake = P.out.shake; E.out.shake = lo(2, E.out.shake + shake); in.moved = E.in.moved = P.out.dt; in.rush = in.rush != 0 && h.rocketK > 0.5;
    if ((h.dead != 0 || h.wrecked != 0) && !foot) {
      if ((int)in.mode == Eye::COCKPIT) { in.mode = Eye::ORBIT; E.has &= ~Eye::FLY; in.sits = in.inside = in.rush = in.shows = 0; } const int b = h.dead != 0 ? P.biggest() : -1; E.in.focus = b >= 0; if (b >= 0) { const Piece& Q = P.bits.p[b].P; E.in.at = {Q.x, Q.y, Q.z}; }
    }
    out.looked = FL.nEv; see(d, n, id, true); E.out.shake = lo(2, E.out.shake + P.out.shake); P.out.shock += shock; P.out.shake += shake; return FL.nEv;
  }
  int see(double* d, const i32* n, double id, bool more = false) {
    Play& P = *its<Play>(PLAY); Fx& F = *its<Fx>(FX); Eye& E = *its<Eye>(EYE); Vehicle A = vehicleAt(d, n); const Head& h = A.h; const bool dead = h.dead != 0; if (!more) shook(); if (!more) FL.nEv = FL.nOff = FL.nBits = 0; P.out.shake = P.out.shock = 0;
    Race* R = its<Race>(RACE); if (R) R->frame(h, in.moved, in.now); Approach* L = its<Approach>(APPROACH); if (L) L->frame(h, nDown ? down[0] : NONE_H);
    TIMED.frame(raceway::track(), h.isCar != 0 && !dead && h.wrecked == 0 && P.in.foot == 0 && P.in.led == 0 && !R && !L, V(h, x), V(h, v), rot({0, 0, -1}, {h.qx, h.qy, h.qz, h.qw}), in.moved, raceway::here() ? rnd() : 0);
    Aboard* B = its<Aboard>(CREW); if (B && !dead) { B->pose(A, 0, in.moved); if (in.sits != 0) { const V3 e = B->eye(); E.in.seat[0] = e.x; E.in.seat[1] = e.y; E.in.seat[2] = e.z; } }
    Afoot* K = its<Afoot>(AFOOT); const bool foot = (int)in.mode == Eye::WALK; FL.EN = {}; FL.EN.shapes = in.built != 0; if (foot) K->look(E, A, id); else E.vehicle((int)in.mode, A); cam = E.out.at; vel = E.out.vel;
    if (Sight* S = its<Sight>(SIGHT)) { const double g = B && B->felt && !dead ? dot(B->f, unit(rot(in.up, {h.qx, h.qy, h.qz, h.qw}))) : 1; S->step(dead ? 0 : in.moved, g, in.suit != 0, in.shows != 0 && !dead); }
    if (F.rush) F.rush->step(in.dt, cam, V(h, v), h.airFx, in.rush != 0 && !dead);
    { const bool in_ = h.sWet > 0.05 && cam.y < h.sTop - 0.1 && len(cam - V(h, x)) < 40; its<Weather>(WEATHER)->under = in_ ? h.sTop - cam.y : 0; }
    { /* the lamps on it: as on the paving under it, less the higher it is; in eighths (a change of them has every instance sent again) */
      const bool walks = (int)in.mode == Eye::WALK; const V3 p = walks ? cam : V(h, x); /* (on foot: on you, and what stands about there) */ double k = 0; if (!dead || walks) { const At g = groundAt(p.x, p.z, p.y + 1); const double up = p.y - g.h; if (up < 16 && (g.type == T_RUNWAY || raceway::about(p))) k = clampd((16 - up) / 12, 0, 1); }
      lampsOn += (k - lampsOn) * (in.moved > 0 ? 1 - fexp(-6 * in.moved) : 1); UNDER_LAMPS = (float)(fl(lampsOn * 8 + 0.5) / 8); }
    { const V3 p = V(h, x); PRESSED[0] = (float)p.x; PRESSED[1] = (float)p.y; PRESSED[2] = (float)p.z; PRESSED[3] = dead ? 0 : h.isCar != 0 ? 2.1f : 2.5f; } /* (the grass lies flat round it, or it would stand up through its floor) */
    out.told = its<Weather>(WEATHER)->frame(in.dt, in.t, cam, vel); out.own = 0; if (Nav* N = its<Nav>(NAV)) out.own = N->fly(A, in.dt, in.lamps, in.fog);
    plOver(&P, in.over != 0 || (R && R->done != 0) || (L && L->done != 0)); P.ear = {cam, vel, in.inside, in.dt}; P.listen(A); if (Caller* C = its<Caller>(CALLER)) { C->nSaid = 0; C->can = (int)in.can; for (int i = 0; i < nDown && !dead; i++) C->landing(down[i]); C->frame(h, in.dt); } nDown = 0;
    if (Displays* L = its<Displays>(LIVE); L && in.inside != 0 && !dead) L->frame(A, in.dt, B && B->felt ? &B->f : 0, P.heard.wheelV, its<Movers>(MOVERS));
    if (K && P.own) K->in.dents = P.own->dented; Play::Lies lies; if (K) K->offers(A, id, in.dt, foot, its<Street>(STREET), dead && !foot && P.lies(h, lies) ? &lies : 0); return FL.nEv;
  }
  V3 cam, vel; double shaken; // (the camera's, this frame; shaken: what has shaken it since its last)
  void shake(double a) { shaken = lo(2, shaken + a); }
  void shook() { Eye& E = *its<Eye>(EYE); if (shaken != 0) E.out.shake = lo(2, E.out.shake + shaken); shaken = 0; }
  double down[4]; int nDown; // (this frame's touch-downs, m/s)
};
EX(rdChance) void rdChance(u32 s) { FL.seed = s; } // (tests: chance from the same start)
EX(rdNew) Whole* rdNew() { Whole* R = (Whole*)halloc(sizeof(Whole)); memset((void*)R, 0, sizeof *R); TIMED.begin(); return R; }
EX(rdEnd) void rdEnd(Whole* R) { hfree(R); }
EX(rdWith) void rdWith(Whole* R, int what, void* p) { R->with[what] = p; }
EX(rdAt) double* rdAt(Whole* R, int out) { return out ? &R->out.met : &R->in.now; }
EX(rdFly) int rdFly(Whole* R, double* d, const i32* n, double id) { return R->fly(d, n, id); }
EX(rdSee) int rdSee(Whole* R, double* d, const i32* n, double id) { return R->see(d, n, id); }
EX(rdFrame) int rdFrame(Whole* R, double* d, const i32* n, double id) { return R->frame(d, n, id); }
// another player's vehicle a frame on: flown as its controls have it, then all that shows of it, its people too
EX(vsOther) void vsOther(Vessel* S, Aboard* B, double* d, const i32* n, double dt, int rocket, double spawn, double steer) { Vehicle A = fresh(d, n); Flight F(A); F.mimic(dt, rocket); F.age(dt, spawn); if (!S) return; S->seen(A, d, n, dt); if (B) B->pose(A, steer, dt); }
EX(rdFoot) double* rdFoot(Afoot* K, int out) { return out ? &K->out.near_ : &K->in.sx; }
EX(rdAfoot) Afoot* rdAfoot() { Afoot* K = (Afoot*)halloc(sizeof(Afoot)); memset((void*)K, 0, sizeof *K); return K; }
EX(rdLeft) void rdLeft(Afoot* K, double* d, const i32* n, double id) { K->ld = d; K->ln = n; K->lid = id; } // (the other vehicle there is of yours, left standing; 0: none)
EX(rdGoes) void rdGoes(Afoot* K, Walker* you, Fallers* down, Crowd* C, const i32* seats) { K->you = you; K->down = down; K->crowd = C; K->seats = seats; }
}

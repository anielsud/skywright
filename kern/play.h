// A frame of a flight: everything that moves your vehicle on, and what comes of it, in one call (src/playK.js; src/main.js stepFlight).
//   fly     the clock (slow motion), the engines' switch, pedals and parking brake; then the frame in parts of at most PART s: the vehicle flown (flight.h), held on the launch pad,
//           driven through the parks (parks.h), into trees, buildings and birds, into the traffic; then what all that did: smoke, sparks, sounds, a shaken camera, slow motion; the pieces that
//           came off; a damaged engine's smoke and flames
//   listen  once the camera has moved: what there is to hear of it all, how high it has got, and whether the flight is over
// What stands about is kern/hits.h's, what a blow does to a building kern/wreck.h's. What only the page can do is asked of it (play) or told it as events after the vehicle's and the parks' own (Q_*): what it hears, sees written, and the parts it takes off.
#pragma once
#include "parks.h"
#include "traffic.h"
#include "trainsMeet.h"
#include "fx.h"
#include "wreck.h"
#include "engines.h"
#include "vessel.h"
namespace game {
enum { Q_SOUND = P_FIRE + 1, Q_ENGINEOFF, Q_STRUCK, Q_BIRD, Q_HEIGHT, Q_REENTRY, Q_BUMP, Q_PENS, Q_ENGINEON };
enum { S_SPLASH, S_IMPACT, S_CHIRP, S_CRACK, S_GLASS, S_BIRD, S_BOOM }; // (the sounds: playK.js SOUNDS)

static Vehicle fresh(double* d, const i32* n) { FL.nEv = FL.nOff = FL.nBits = 0; FL.CAUSE = {}; static const double NOTCH[4] = {0, 0.18, 0.35, 0.6}; Vehicle A = vehicleAt(d, n); A.h.flapDefl = NOTCH[(int)clampd(A.h.flaps, 0, 3)]; return A; } // (flaps: up, 10, 20 degrees, full)
struct Play {
  static constexpr double PART = 1 / 20.0; static constexpr int KINDS = EV_KINDS;
  // from the page, a frame. foot: you're out of it; the stick and pedals; high: something to run into stands far above the ground; pad: on it, and its arm out of the way; warns: it has a stall warning; the camera: its place, how fast it moves
  struct In { double dt, foot, pitch, roll, yaw, throttle, gas, rev, hand, brake, smoke, high, arm, warns, spawn, led, sound; } in; // (sound: there's sound)
  struct Ear { V3 at, v; double inside, dt; } ear;
  // for the page: the frame's own time, slowed; a part's; how many; the clock; how much it's slowed; the throttle as the engines have it; how hard the camera's shaken; the crash's shock; since take-off: when, and how far it has turned
  struct Out { double dt, h, parts, t, scale, thr, shake, shock, tOff, turn, on, hold, held; } out;
  // what there is to hear. scrape, slip, wheelV, buffet: as audio.js update takes them (NaN: none); fire: how bad and where; gear: 0 a wheel, 1 a skid, 2 a float; over: the flight is (1 in pieces, 2 crashed, 3 crash landing)
  struct Heard { double doppler, speed, slip, wheelV, scrape, buffet, rolling, gear, rattle, fire, fireAmt, firex, firey, firez, high, over, surf, agl, water, shx, shy, shz, shd, wide; } heard; // (high: high enough for the cruising music; surf: what's under the vehicle, agl: how high the camera is; water: 0..1, how near it is to open water)
  struct Voice { double n, rpm, spool, idle, top, bite, vmax, ab, burning, dmg, blades, load, tail, x, y, z; } voice[KINDS];
  // what a part is, beside flight.h's: its engine's voice (engines.h EV_*; -1: none) and blades; its smoke (1 a trail, 2 a water cannon), where and what colour; whether it's glass, or a wing with a tip; light: a wing, a tail, a wheel...: it hits with its own weight, not the vehicle's (wreck.h impact)
  struct Fact { double sound, blades, smoke, glass, wing, skid, light, sx, sy, sz, r, g, b; }; Row<Fact> fact; i32 anyEngine;
  struct Bit { Piece P; V3* hull; i32 n; u32 id; double burning, smoking, age, mass; }; static_assert(sizeof(void*) > 4 || (sizeof(Bit) == 192 && __builtin_offsetof(Bit, age) == 176)); /* (src/playK.js pieces reads them; id: which one it is to the vehicle it came off: vessel.h) */ Row<Bit> bits; static constexpr int MOST = 40;
  // ---- the flight's own
  double slow, lastSlow, lastHit, scrapeT, scrape, idleT, pens, endT, hdg, wasG; i32 heights, glowed, musicHigh, clamp, begun, over; double mended; /* (parts lost by the last repair: whole again) */ V3 cx; Qt cq; double spin[64];
  // alone: s since whoever flew it jumped out in the air (0: they didn't, or it has come down); kept: the throttle they left it at; away: 0..1, how far off from you it is, on foot (what happens to it there shakes nothing); bring: it is to be put somewhere, whole (1; 2: let go there): here, if there is room for it (near_: 1 there may be, 2 there was: so it stands), else at x, z; the heading, on its tail
  double alone, kept, away; struct Bring { double on, x, z, way, tail, near_; V3 here; double turn; Qt q; } bring;
  double gurgle, fizz, froth; Fx* fx; Parks *stunts, *water; Street* street; Vessel* own; double id, waterT, waterNear;
  void begin(bool running, double t) { out.t = t; out.scale = 1; out.on = running; lastSlow = lastHit = waterT = -1e9; endT = mended = bring.on = 0; out.tOff = __builtin_nan(""); over = 0; }
  void slowed(double s, double after) { if (away < 0.5 && out.t - lastSlow > after) { slow = s; lastSlow = out.t; } }
  void shake(double p) { out.shake = lo(2, out.shake + p * (1 - away)); }
  static void sound(int s, double p, V3 at) { Ev& e = ev(Q_SOUND); e.a[0] = s; e.a[1] = p; put(e.a + 2, at); }

  // ---- the engines' switch. On a ground start they are off: the first throttle-up starts them, and the throttle waits till they catch. Parked with it closed for a few seconds they shut down. An air start is never one: they're running already
  // How long the throttle waits for the slowest of the engines to catch (engines.h). With no sound there is nothing to wait for
  double catches; void catching(const Vehicle& A) { catches = 0; for (int i = 0; i < A.np; i++) { const Part& P = A.P[i]; if (P.alive == 0 || P.eng < 0) continue; const int k = (int)fact.p[i].sound; if (k >= 0 && ENG_SEQ[k].has) catches = hi(catches, ENG_SEQ[k].catches + 0.6); } }
  double engines(Head& h, double thr, double dt) {
    if (h.dead != 0 || h.hasEngine == 0) return thr;
    if (out.hold > 0) { out.hold -= dt; if (out.hold <= 0) out.on = 1; else thr = 0; }
    else if (out.on == 0 && thr > 0.02) { ev(Q_ENGINEON); out.hold = in.sound != 0 ? catches : 0; if (out.hold > 0) thr = 0; else out.on = 1; }
    else if (out.on != 0 && h.onGround != 0 && thr < 0.02 && len(V(h, v)) < 0.5) { idleT += dt; if (idleT > 6) { out.on = 0; idleT = 0; ev(Q_ENGINEOFF); } } else idleT = 0;
    h.engineRunning = out.on != 0 || out.hold > 0; return thr;
  }
  void hands(Head& h) {
    const double dt = in.dt, v = len(V(h, v)); const bool down = h.onGround != 0;
    if (in.foot != 0 && alone > 0 && (down || h.dead != 0)) alone = 0;
    if (in.foot != 0 && alone > 0) { const double t = kept * (alone < 20 ? 1 : fexp((20 - alone) / 25)); alone += dt; out.thr = engines(h, t, dt); h.pitch = h.roll = h.yaw = h.rev = h.hand = h.brake = 0; h.throttle = h.isCar != 0 || h.isBoat != 0 ? 0 : out.thr; } // (nobody at the controls: on as it was, then its power dies away)
    else if (in.foot != 0) { engines(h, 0, dt); out.thr = 0; h.pitch = h.roll = h.yaw = h.throttle = h.rev = 0; h.hand = h.brake = 1; } // (parked: a boat drifts as boats do)
    else if (h.isCar != 0 || h.isBoat != 0) { // (pedals: the first press of either starts it: it drives you backwards too)
      const double want = hi(in.gas, in.rev), go = want > 0 ? engines(h, want, dt) / want : (engines(h, 0, dt), 1); h.pitch = h.yaw = 0; h.roll = in.roll; h.throttle = in.gas * go; h.rev = in.rev * (go != 0 ? go : h.groundSpeed > 0.6 ? 1 : 0); h.hand = in.hand;
      h.brake = want < 0.03 && down && v < 1.5; // (parked: held still, on a slope too)
    } else { const double t = out.thr = engines(h, in.throttle, dt); h.pitch = in.pitch; h.roll = in.roll; h.yaw = in.yaw; h.throttle = t; h.rev = h.hand = 0; h.brake = in.brake != 0 ? in.brake : t < 0.03 && down && v < 3; }
  }

  // ---- a part of the frame
  // held on the launch pad, not a hair's breadth moved, till its engines push up harder than it weighs and the swing arm is out of the way
  void hold(Vehicle& A) {
    Head& h = A.h; const Qt q = {h.qx, h.qy, h.qz, h.qw}; double up = 0; const bool gone = h.dead != 0 || h.wrecked != 0; if (!gone) for (int k = 0; k < A.ne; k++) if (A.P[(int)A.En[k].part].alive) up += A.En[k].thrustNow * rot(V(A.En[k], d), q).y;
    if (gone || (up > h.mass * 9.81 && in.arm != 0)) { clamp = 0; return; } V(h, x) = cx; h.qx = cq.x; h.qy = cq.y; h.qz = cq.z; h.qw = cq.w; V(h, v) = V(h, w) = V(h, wW) = {0, 0, 0};
  }
  static V3 middle(const Vehicle& A, int i) { return Flight(const_cast<Vehicle&>(A)).at(V(A.P[i], c)); }
  static int nearest(const Vehicle& A, V3 p) { int b = -1; double bd = INF; for (int i = 0; i < A.np; i++) if (A.P[i].alive != 0) { const V3 d = middle(A, i) - p; const double s = dot(d, d); if (s < bd) { bd = s; b = i; } } return b; }
  static void hurt(Vehicle& A, int i, double amount, int why, double impact, double thr) { FL.CAUSE = {(double)why, impact, thr, 0, 0}; Flight(A).damage(i, amount); FL.CAUSE = {}; }
  // trees (only near the ground: none stands 60 m tall), buildings (a car meets those as walls: flight.h), a toppling top
  void things(Vehicle& A) {
    Head& h = A.h; if (h.dead != 0 || in.led != 0) return; const double up = h.xy - hi(gridAt(h.xx, h.xz), 0); if (up >= 30 && in.high == 0) return; if (dot(V(h, v), V(h, v)) <= 25) return;
    static V3 at[256]; static i32 who[256]; static Found hit[256]; const int n = A.np < 256 ? A.np : 256; int m = 0; double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF;
    for (int i = 0; i < n; i++) if (A.P[i].alive != 0) { const V3 p = middle(A, i); who[m] = i; at[m++] = p; x0 = lo(x0, p.x); x1 = hi(x1, p.x); z0 = lo(z0, p.z); z1 = hi(z1, p.z); }
    if (!m) return; HITS.need(x0, z0, x1, z1); const bool trees = up < 60 + h.radius; bool any = false;
    for (int k = 0; k < m; k++) { Found& f = hit[k]; if (HITS.at(at[k], trees, f) == H_BUILDING && HITS.open(f.k, at[k])) f.what = H_NONE; any |= f.what != H_NONE; } if (!any) return; // (all of them looked at before anything gives way)
    for (int k = 0; k < m; k++) {
      Found& f = hit[k]; const int i = who[k]; if (!f.what || A.P[i].alive == 0 || h.dead != 0) continue;
      if (f.what == H_TREE && HITS.down(f.tree) && HITS.at(at[k], trees, f) == H_BUILDING && HITS.open(f.k, at[k])) f.what = H_NONE; /* (another part has just knocked that one down: what else is this one in? down, a tree isn't hit for ever: a restart stands it up again) */
      const int c = f.what; if (!c || (c != H_TREE && A.nWall)) continue; const double v = len(V(h, v)); if (v <= 5) continue; double give = 1;
      if (c == H_TREE) HITS.fell(f.tree); else if (c == H_BUILDING) give = blow(A, f.k, at[k], i); if (c != H_TREE) fx->dust(at[k], {0, 0, 0}, 3, 6); else fx->leaves(at[k]); // (a building that gives way takes some of the blow, never more than a wall would)
      sound(S_IMPACT, 0.5, at[k]); shake(0.5); Ev& e = ev(Q_STRUCK, i); e.a[0] = c != H_TREE; e.a[1] = v; hurt(A, i, v * 8 / h.crashMult * give, c != H_TREE ? C_BUILDING : C_TREE, v, 0); V(h, v) = V(h, v) * (give < 1 ? 0.95 : 0.92);
    }
  }
  // part i of it into wall `id` (kern/hits.h Upright) at p: how much of the blow is left for it
  double blow(const Vehicle& A, int id, V3 p, int i) { return id < H_MARK && HITS.wreck && HITS.town ? HITS.wreck->strike(id, p, A, i, fact.p[i].light != 0, (int)this->id) : 1; }
  void birds(Vehicle& A) {
    Head& h = A.h; if (h.dead != 0 || !street || in.led != 0) return; double* to = anew<double>(street->nB * 3 + 3); const int n = street->strike(V(h, x), h.radius * 0.7, to);
    for (int k = 0; k < n; k++) { const V3 p = get(to + k * 3); fx->feathers(p); sound(S_BIRD, 1, p); const int i = nearest(A, p); if (i < 0) continue; const Part& P = A.P[i]; const bool e = P.eng >= 0; ev(Q_BIRD, i).a[0] = e; hurt(A, i, P.hp * (e ? 0.35 : 0.08), C_BIRD, 0, 0); }
  }
  // the traffic met: shoved aside. (On foot the page meets it with you: walker.js)
  void meet(Vehicle& A) { if (in.foot == 0 && in.led == 0 && A.h.dead == 0) { V3 at; const double b = clutterMeet(A, id, at); if (b > .4) { if (out.t - lastHit > .12) { sound(S_IMPACT, lo(.5, .08 + b / 40), at); lastHit = out.t; } fx->dust(at, {0, 0, 0}, 3, 2); shake(lo(.3, b / 40)); ev(Q_BUMP).a[0] = b; } } if (!street || in.foot != 0 || in.led != 0) return; street->contacts(A.h.dead != 0 ? 0 : &A, id, 0, 0); const double b = FL.O[0]; if (b > 1) { sound(S_IMPACT, lo(0.6, 0.1 + b / 40), V(A.h, x)); shake(lo(0.4, b / 40)); ev(Q_BUMP).a[0] = b; } }

  // New York's trains, dt after it was last looked at, `on` s into the frame (the streets' clock is still the last one's)
  void rails(Vehicle& A, double dt, double on) {
    if (!street || !street->rails || in.led != 0) return; V3 p; const double b = trains::meets(*street->rails, street->clock + on, A, dt, p); if (b < 1) return;
    const double q = lo(2, b / 18); fx->sparks(p, V(A.h, v), 4 + (int)(q * 8)); if (out.t - lastHit > 0.15) { sound(S_IMPACT, hi(0.15, q), p); lastHit = out.t; } shake(q); if (q > 0.6) out.shock += q * 0.6 * (1 - away); { Ev& e = ev(Q_BUMP); e.a[0] = b; e.a[1] = 1; }
  }

  // the air coming out of what is filling, up at the top of the water over it, and its gurgle: a steady fizz while there is any, however little, and some seconds more
  void bubbles(Head& h, double dt) {
    fizz = h.sOut > 0 ? 1 : hi(0, fizz - dt / 4); h.sOut = 0; if (fizz <= 0 || h.sWet <= 0 || h.sTop == -INF) return; gurgle -= dt;
    for (froth += dt * (8 + 22 * fizz); froth >= 1; froth--) { const double a = rnd() * PI * 2, r = h.radius * 0.75 * sq(rnd()), s = 0.2 + 0.35 * rnd(); fx->smoke.add(h.xx + fcos(a) * r, h.sTop + 0.08, h.xz + fsin(a) * r, 0, 0.25, 0, 1.1, s, s * 2.6, 0.95, 0.98, 1, 0.8 * fizz, 0.5, 0); }
    if (gurgle <= 0) { gurgle = 0.35 + rnd() * 0.5; sound(S_SPLASH, (0.12 + rnd() * 0.12) * fizz, {h.xx, h.sTop, h.xz}); }
  }
  // ---- what all that did, in the order it happened; what follows from it (a wall's damage) comes after in the same list
  void heardAndSeen(Vehicle& A) {
    Head& h = A.h; for (int k = 0; k < FL.nEv; k++) {
      const Ev e = FL.EV[k]; const int kind = (int)e.kind; const u32 bit = own && kind == V_DETACH ? ++own->all->ids : 0; if (own) own->did(e, bit); const V3 p = get(e.a), v = V(h, v); const double s = e.a[3]; const int surf = (int)e.a[4];
      switch (kind) {
        case V_TOUCH: if (e.a[4] != 0 || e.a[5] != 0) { fx->splash(p, s * 3); sound(S_SPLASH, 0.4, p); } else { fx->tire(p); sound(S_CHIRP, lo(1.5, s / 2), p); } break;
        case V_SPRAY: fx->spray(p, s); break;
        case V_SKID: if (surf == T_RUNWAY || surf == T_RAIL) fx->tire(p); else fx->dust(p, v, dusty(surf), 2); break;
        case V_DUST: fx->dust(p, v, dusty(surf), 1); break;
        case V_SCRAPE: if (surf != T_WATER) { fx->sparks(p, v, 4); fx->dust(p, v, dusty(surf), 2); } scrapeT = 0.2; scrape = s; break;
        case V_IMPACT: {
          const double q = lo(2, s / 18); if (surf == T_WATER || surf == T_SLICK) fx->splash(p, s); else { fx->sparks(p, v, 12); fx->dust(p, v, dusty(surf), 4); } // (slick: a wet water-park ramp)
          if (out.t - lastHit > 0.15) { sound(surf == T_WATER ? S_SPLASH : S_IMPACT, q, p); lastHit = out.t; } shake(q); if (q > 0.6) out.shock += q * 0.6 * (1 - away); break;
        }
        case V_WALL: { // a car or bike into a building: sparks, a dent, and the blow shared with the building
          const V3 w = get(e.a + 1), n = get(e.a + 5); const double sp = e.a[4], q = lo(2, sp / 18); fx->sparks(w, v, 6 + (int)jround(q * 6)); fx->dust(w, v, 3, 3); if (out.t - lastHit > 0.15) { sound(S_IMPACT, q, w); lastHit = out.t; } shake(q * 0.7);
          const int i = nearest(A, w); const double thr = 4.5 * h.crashMult; if (i < 0 || sp <= thr * 0.6) break; const double give = blow(A, (int)e.a[0], w, i); Ev& b = ev(V_DEFORM, i); const Qt u = inv(Qt{h.qx, h.qy, h.qz, h.qw});
          put(b.a, rot(w - V(h, x), u) + V(h, com)); put(b.a + 3, rot(n, u)); b.a[6] = lo(0.5, (sp - thr * 0.4) * 0.025); if (sp > thr) hurt(A, i, (sp - thr) * (sp - thr) * 22 * give / (A.P[i].core != 0 ? 3 : 1), C_WALL, sp, thr); break;
        }
        case V_DETACH: { // (its middle, how fast it goes: flight.h detach)
          const V3 c = get(e.a + 24), u = get(e.a + 27); bool glass = false; for (int j = 0; j < (int)e.a[2]; j++) glass |= fact.p[FL.OFF[(int)e.a[1] + j]].glass != 0;
          sound(S_CRACK, 1, c); if (glass) sound(S_GLASS, 1, c); shake(1.2); fx->sparks(c, v, 25); fx->smoke.add(c.x, c.y, c.z, 0, 1, 0, 3, 2, 10, 0.3, 0.3, 0.3, 0.6, 0.6, -0.3); if (len(u) > 12) slowed(2.2, 8);
          const double P[18] = {c.x, c.y, c.z, u.x, u.y, u.z, 0, 0, 0, 1, e.a[30], e.a[31], e.a[32], hi(5, e.a[33]), e.a[37], 0, e.a[38], e.a[39]}; piece(P, FL.BITS + (int)e.a[35], (int)e.a[36], e.a[34], bit); break;
        }
        case V_WRECK: out.shock += 1.2 * (1 - away); if (s > 25 || anyEngine) { fx->explode(p, lo(2, 0.6 + s / 50)); sound(S_BOOM, 1, p); } else sound(S_IMPACT, 2, p); shake(2); if (away < 0.5) { slow = 2.5; lastSlow = out.t; } break;
        case P_OVER: slowed(1.8, 4); break; case P_MEGA: slowed(1.3, 4); break;
        case P_DOWN: fx->splash(p, s); break;
        case P_FALLS: fx->splash(p, 9); for (int j = 0; j < 3; j++) fx->splash(get(e.a + 6 + j * 3 - 3), 6); break;
      }
    }
  }
  static int dusty(int surf) { return surf == T_SAND ? 1 : surf == T_SNOW ? 2 : surf == T_ROCK ? 3 : 0; }

  // ---- the pieces that came off: each moved on in the frame's parts; the burning ones burn, the rest smoke a while
  void drop(int k) { const u32 id = bits.p[k].id; hfree(bits.p[k].hull); memmove(bits.p + k, bits.p + k + 1, (bits.n - k - 1) * sizeof(Bit)); bits.n--; if (own) for (Vessel* S = own->all->first; S; S = S->next) S->lost(id); }
  void piece(const double* d, const V3* hull, int n, double burning, u32 id) {
    if (bits.n == MOST) drop(0); Bit b = {}; memcpy(&b.P, d, sizeof(Piece)); b.hull = (V3*)halloc(n * sizeof(V3) + 8); memcpy(b.hull, hull, n * sizeof(V3)); b.n = n; b.id = id; b.burning = burning; b.smoking = 1; bits.push(b);
  }
  void pieces(int parts, double h) {
    for (int k = 0; k < bits.n; k++) {
      Bit& b = bits.p[k];
      for (int j = 0; j < parts && b.P.sleep <= 2; j++) {
        b.age += h; double hits[8 * 5]; const int n = pieceStep(b.P, b.hull, b.n, h, hits, 8);
        for (int i = 0; i < n; i++) { const double *q = hits + i * 5, s = q[3]; const V3 p = get(q); if (s > 10) { if ((int)q[4] == T_WATER) fx->splash(p, s * 0.5); else fx->dust(p, {0, 0, 0}, dusty((int)q[4]), 6); } if (s > 14 && rnd() < 0.3) sound(S_IMPACT, s / 40, p); }
      }
      const V3 x = {b.P.x, b.P.y, b.P.z}, v = {b.P.vx, b.P.vy, b.P.vz}; if (b.burning > 0 && b.age < 40) fx->burn(x, b.burning); else if (b.smoking > 0 && b.age < 6 && rnd() < 0.3) fx->engine(x, v, 0.25);
    }
  }
  // everything that lies about put where its piece lies now, whosever it was
  void lie() {
    if (own) for (Vessel* S = own->all->first; S; S = S->next) { if (!S->nOff) continue; for (int k = 0; k < S->nTop; k++) { Vessel::Off& o = S->off[k]; if (!o.piece) continue; for (int i = 0; i < bits.n; i++) if (const Piece& P = bits.p[i].P; bits.p[i].id == o.piece) { o.x = {P.x, P.y, P.z}; o.q = {P.qx, P.qy, P.qz, P.qw}; break; } } S->lie(); }
  }
  static bool solid(V3 p) { Found f; const int w = HITS.at(p, true, f); if (w == H_BUILDING) return !HITS.open(f.k, p); if (w) return true; Hit t; return FL.EN.shapes && WLD.nsh && surfPoint(p, t) && t.t > .1; }
  // your vehicle as new again: the pieces whose every part went back on, gone -> how many parts came back
  int repair(Vehicle& A) { mended = A.h.sLost;
    const auto down = [&] { made::setDown(A, solid); };
    if (!own) { const int n = made::mend(A); down(); return n; } bool was[MOST]; for (int k = 0; k < bits.n; k++) was[k] = own->holds(bits.p[k].id); const int n = own->repair(A); down(); own->place(); for (int k = bits.n; k-- > 0;) if (was[k] && !own->holds(bits.p[k].id)) drop(k); return n;
  }
  // room for it, whole, by `here`: within 60 m (on its tail it stands level, whatever the slope) -> whether there was
  bool room(Vehicle& A) {
    const V3 at = bring.here; Vec<int> by = {}; if (street) for (int k = 0; k < street->nP; k++) if (hyp2(street->P[k].x - at.x, street->P[k].z - at.z) < 75 + A.h.radius) by.push(k); // (the parked cars, and what else stands about: not onto those either)
    const auto solid = [&](V3 p) {
      if (Play::solid(p)) return true; if (!street) return false; for (int i = 0; i < by.n; i++) if (street->off(street->P[by.p[i]], p) < 1) return true; const double* L = street->left; if (L[3] > 0 && hyp2(p.x - L[0], p.z - L[2]) < L[3] && ab(p.y - L[1]) < L[3]) return true;
      for (int i = 0; i < street->nStand; i++) { const Waits& q = street->stands[i]; if (!q.gone && hyp2(p.x - q.x, p.z - q.z) < hi(q.hx, q.hz) && ab(p.y - q.y) < 4) return true; } return false;
    };
    if (bring.tail == 0) { made::spawn(A, at.x, at.z, bring.turn, 0, false, 0, 0, at.y); return made::setDown(A, solid, 15); }
    for (int k = 0; k <= 120; k++) { const double a = (k - 1) % 8 * (PI / 4), r = k ? 4. * ((k - 1) / 8 + 1) : 0; made::spawn(A, at.x + fcos(a) * r, at.z + fsin(a) * r, bring.turn, bring.tail, false, 0, 0, at.y); const Flight F(A); if (envGround(F.x.x, F.x.z, at.y).type == T_WATER) continue; bool clear = true; for (int i = 0; i < A.nh && clear; i++) clear = !solid(F.at(A.H[i]) + V3{0, .05, 0}); if (clear) return true; }
    return false;
  }
  // brought to you, whatever became of it: whole, on the ground where you stand or at bring's other place, its engines off
  void brought(Vehicle& A) {
    Head& h = A.h; if (bring.on == 1) { h.dead = h.wrecked = 0; repair(A); while (bits.n && !own) drop(bits.n - 1); out.on = out.hold = alone = clamp = 0; slow = 0; out.scale = 1; ev(Q_ENGINEOFF); }
    if (bring.near_ == 1) { bring.near_ = room(A) ? 2 : 0; bring.here = V(h, x); bring.q = {h.qx, h.qy, h.qz, h.qw}; }
    if (bring.near_ != 0) { Flight F(A); F.x = bring.here; F.q = bring.q; F.v = F.w = F.wW = {0, 0, 0}; } else made::spawn(A, bring.x, bring.z, bring.way, bring.tail, false, 0, 0);
    h.throttle = h.rev = h.airTimeNow = 0; for (int k = 0; k < A.nw; k++) A.Wh[k].comp = A.Wh[k].contact = 0; bring.on = bring.on == 2 ? 0 : 3; /* (1: asked for; 3: held there, put down anew each frame, till the ground round it is in; 2: let go: step.h SET_) */
  }
  // the biggest of them, for the camera when nothing else is left (-1: none)
  int biggest() const { int b = -1; for (int k = 0; k < bits.n; k++) if (b < 0 || bits.p[k].P.mass > bits.p[b].P.mass) b = k; return b; }

  struct Lies { V3 x; Qt q; double box[6]; }; // (box: in its own frame)
  // the wreck, once it lies still: its biggest piece, or where it was, if that is gone -> whether it does
  bool lies(const Head& h, Lies& L) const {
    const int k = biggest(); if (len(V(h, v)) > 0) return false; L = {V(h, x), {h.qx, h.qy, h.qz, h.qw}, {-0.5, -0.5, -0.5, 0.5, 0.5, 0.5}}; if (k < 0) return true; const Bit& b = bits.p[k]; L.x = {b.P.x, b.P.y, b.P.z}; L.q = {b.P.qx, b.P.qy, b.P.qz, b.P.qw};
    for (int i = 0; i < b.n; i++) { const double p[3] = {b.hull[i].x, b.hull[i].y, b.hull[i].z}; for (int j = 0; j < 3; j++) { L.box[j] = lo(L.box[j], p[j]); L.box[j + 3] = hi(L.box[j + 3], p[j]); } } return true;
  }

  // how fast what is left of it goes, once nothing flies it: the biggest piece's speed, none once that lies still or only settles
  void wreckage(Head& h) { const int k = biggest(); const Piece* P = k < 0 ? 0 : &bits.p[k].P; V3 v = P && P->sleep <= 2 ? V3{P->vx, P->vy, P->vz} : V3{0, 0, 0}; if (len(v) < 0.5) v = {0, 0, 0}; put(&h.vx, v); h.airspeed = h.groundSpeed = len(v); h.mach = 0; }

  // ---- what it trails: a hurt engine's smoke and flames, the airshow smoke, the wingtips' vapour when pulling hard, its attitude jets
  void trails(Vehicle& A) {
    Head& h = A.h; if (h.dead != 0) return; Flight F(A); const V3 v = V(h, v);
    for (int i = 0; i < A.np; i++) {
      const Part& P = A.P[i]; if (P.alive == 0) continue; const Fact& f = fact.p[i];
      if (P.eng >= 0) {
        const Eng& E = A.En[(int)P.eng]; const V3 p = F.at(V(E, p)); if (P.dmg > P.hp * 0.3 && rnd() < 0.6) fx->engine(p, v, P.dmg > P.hp * 0.6 ? 0.08 : 0.35); if (P.dmg > P.hp * 0.7 && rnd() < 0.5) fx->flame(p, v, 0.6);
        if (E.burning != 0) { const V3 b = F.at(V(P, c) + V(E, d) * -3.5); for (int k = 0; k < 2; k++) fx->engine(b, v, 0.85); }
      }
      if (f.smoke == 1 && in.smoke != 0) fx->trail(F.at({f.sx, f.sy, f.sz}), {f.r, f.g, f.b}, 1); // (a fireboat's monitors squirt water: boatFX.js)
      if (f.wing != 0 && P.s1 > P.s0 && ab(h.g) > 4 && h.airspeed > 60 && rnd() < 0.5) { const V3 p = F.at(V(A.S[(int)P.s1 - 1], p)); fx->smoke.add(p.x, p.y, p.z, v.x * 0.8, v.y * 0.8, v.z * 0.8, 0.5, 0.3, 1.5, 1, 1, 1, 0.4, 2, -0.3); }
      if (P.rcs != 0 && h.rcsFire > 0.08 && h.onGround == 0 && rnd() <= h.rcsFire) { const V3 p = F.at(V(P, c)), d = unit(V3{rnd() - 0.5, rnd() - 0.5, rnd() - 0.5}) * 6 + v; fx->smoke.add(p.x, p.y, p.z, d.x, d.y, d.z, 0.35, 0.15, 0.9, 1, 1, 1, 0.55, 0, 0); }
    }
  }

  void fly(Vehicle& A) {
    Head& h = A.h; const double real = in.dt; out.t += real; if (slow > 0) { slow -= real; out.scale = 0.3; } else out.scale = lo(1, out.scale + real * 2); const double dt = real * out.scale; int parts = (int)__builtin_ceil(dt / PART - 1e-6); if (parts < 1) parts = 1;
    const double s = dt / parts; out.dt = dt; out.h = s; out.parts = parts; out.shake = out.shock = 0; heading(h); catching(A); hands(h);
    for (int k = 1; k <= parts; k++) {
      if (h.dead == 0) { Flight F(A); F.step(s); h.sTime += s; if (h.dead == 0) F.age(s, in.spawn); } if (clamp) hold(A); if (stunts) stunts->drive(A, s, 1, id); if (water) water->drive(A, s, 2, id); if (h.deepPens != pens) { pens = h.deepPens; ev(Q_PENS); } // (pushed out from deep inside a ramp: which, for the page's notes)
      things(A); birds(A); rails(A, s, k * s); if (k < parts) meet(A); // (the last part's: once the traffic has moved: met())
    }
    heardAndSeen(A); bubbles(A.h, s); pieces(parts, s); if (h.dead != 0) wreckage(h); trails(A); out.held = clamp;
  }
  void met(Vehicle& A) { meet(A); } // (in the traffic's new places)
  // how far it has turned since it took off (flight_end's hitches: diag.js)
  void heading(const Head& h) {
    const double y = jatan2(2 * (h.qx * h.qz + h.qw * h.qy), 1 - 2 * (h.qx * h.qx + h.qy * h.qy)); if (out.tOff != out.tOff) { if (h.onGround == 0 && out.t > 1) { out.tOff = out.t; out.turn = 0; hdg = y; } return; } double d = y - hdg; d -= jround(d / (2 * PI)) * 2 * PI; out.turn += d * 57.29578; hdg = y;
  }

  // ---- once the camera is where it is
  void listen(Vehicle& A) {
    Head& h = A.h; Heard& H = heard; const V3 x = V(h, x), v = V(h, v); const double s = len(v), dt = ear.dt; const bool dead = h.dead != 0; Flight F(A); for (Voice& q : voice) q = {}; H = {}; H.wheelV = H.slip = __builtin_nan("");
    double worst = 0; bool tail = false; for (int k = 0; k < A.ne; k++) tail |= A.En[k].type == E_TAIL && A.P[(int)A.En[k].part].alive != 0;
    if (!dead) for (int i = 0; i < A.np; i++) {
      const Part& P = A.P[i]; if (P.alive == 0) continue; const double hurt = P.dmg / P.hp; const int k = (int)fact.p[i].sound;
      if (P.eng >= 0) {
        const Eng& E = A.En[(int)P.eng]; const V3 p = F.at(V(E, p)); if (hurt > 0.7 && hurt > worst) { worst = hurt; H.fire = 1; H.fireAmt = 0.5 + 0.5 * lo(1, (hurt - 0.7) / 0.3); H.firex = p.x; H.firey = p.y; H.firez = p.z; }
        if (k >= 0) { Voice& q = voice[k]; if (q.n == 0) { q.blades = fact.p[i].blades; q.load = h.collective; q.tail = tail; q.bite = -1; } q.n++; q.idle = E.idleRpm; q.top = E.maxRpm; if (E.type == E_MARINE) q.bite = hi(q.bite, E.bite); q.vmax = hi(q.vmax, E.vmax); q.rpm = hi(q.rpm, E.rpm); q.spool = hi(q.spool, E.spoolT); q.ab = q.ab != 0 || E.abOn != 0; q.burning = q.burning != 0 || E.burning != 0; q.dmg = hi(q.dmg, hurt); q.x += p.x; q.y += p.y; q.z += p.z; }
      } else if (P.w1 <= P.w0) H.rattle = hi(H.rattle, hurt);
    }
    for (Voice& q : voice) if (q.n > 0) { q.x /= q.n; q.y /= q.n; q.z /= q.n; }
    H.doppler = 1; if (ear.inside == 0) { const V3 to = unit(ear.at - x); H.doppler = clampd((343 - dot(ear.v, to)) / (343 - dot(v, to)), 0.5, 2); }
    scrapeT -= dt; H.scrape = scrapeT > 0 ? scrape : 0; H.speed = s; H.buffet = dead || h.onGround != 0 || in.warns == 0 ? 0 : hi(0, h.alpha - 0.22) + (h.stalled != 0 ? 0.15 : 0);
    // the driven wheels as the engine hears them: their surface speed, faster than the car while they spin, 0 while locked. (spinX is the last small step's, which jumps about as the springs work: smoothed)
    double nd = 0, sum = 0; bool first = true; for (int i = 0; i < A.np; i++) { const Part& P = A.P[i]; if (P.alive == 0) continue; for (int k = (int)P.w0; k < (int)P.w1; k++) {
      const Wheel& w = A.Wh[k]; if (w.contact != 0 && first) { first = false; H.rolling = h.onGround != 0; H.gear = fact.p[i].skid != 0 ? 1 : w.flt != 0 ? 2 : 0; } if (w.drive == 0 || k >= 64) continue; spin[k] += ((w.contact != 0 ? w.spinX : 0) - spin[k]) * lo(1, dt * 7); if (w.contact != 0) { nd++; sum += w.locked != 0 ? 0 : ab(w.vf) + 14 * lo(1, spin[k]); }
    } }
    if (h.isCar != 0 && !dead) { double sp = 0; if (nd > 0) { H.wheelV = sum / nd; sp = ab(H.wheelV - s); } H.slip = hyp2(dot(v, rot({1, 0, 0}, {h.qx, h.qy, h.qz, h.qw})), sp); }
    const double g = gridAt(x.x, x.z); H.agl = ear.at.y - hi(gridAt(ear.at.x, ear.at.z), WLD.water); H.water = shore(); H.surf = groundAt(x.x, x.z, INF).type; if (!dead && (h.isBoat != 0 ? h.oWet > 0.05 && h.landWheels == 0 : h.sWet > 0.05 && h.drowned == 0) && H.surf == T_WATER) { H.rolling = 1; H.gear = 2; } /* (a hull in the water: it has no wheel or float to say so) */ const double up = x.y - hi(g, WLD.water); musicHigh = up > (musicHigh ? 120 : 250); H.high = musicHigh && h.onGround == 0; // (two heights, so that it doesn't flicker round one)
    if (!dead) heightsPassed(h); H.over = ended(h, s, dt);
  }
  // the water's edge nearest the camera, looked for in rings twice a second: where it is, how loud its waves are there (1 at the edge). A shore is a line of sound: it fades slowly near it and, with the air,
  // quickly from a few hundred metres (at 150 m a sixteenth). Out over open water there is only its chop, gone a few tens of metres up
  V3 edge; double edgeD = 0, chop = 0;
  double shore() {
    const V3 e = ear.at; if (out.t - waterT >= 0.5 || out.t < waterT) {
      waterT = out.t; static const double R[9] = {0, 12, 25, 45, 75, 120, 190, 290, 420}; const auto wet = [&](double x, double z) { return gridAt(x, z) < WLD.water; }; const bool in_ = wet(e.x, e.z); edgeD = -1; chop = in_;
      for (int i = 1; i < 9 && edgeD < 0; i++) for (int k = 0; k < 12; k++) { const double a = k / 12.0 * PI * 2, x = e.x + fcos(a) * R[i], z = e.z + fsin(a) * R[i]; if (wet(x, z) != in_) { const double r = (R[i] + R[i - 1]) / 2; edge = {e.x + fcos(a) * r, WLD.water, e.z + fsin(a) * r}; edgeD = r; break; } }
    }
    Heard& H = heard; const double up = hi(0, e.y - WLD.water), d = edgeD < 0 ? INF : hyp3(edge.x - e.x, up, edge.z - e.z), surf = edgeD < 0 ? 0 : fpow(12 / (12 + d), 0.8) * fexp(-d / 260), open = chop != 0 ? 0.16 * fexp(-up / 22) : 0;
    H.shx = edge.x; H.shy = edge.y; H.shz = edge.z; H.shd = surf > open ? d : up; H.wide = surf > open ? hi(0.2, 1 - d / 120) : 1; return hi(surf, open);
  }
  // flying high: each height told the first time it's passed; and coming down through the air so fast that it glows
  void heightsPassed(const Head& h) {
    static const double UP[6] = {15000, 20000, 30000, 50000, 80000, 100000}; if (heights < 6 && h.xy > UP[heights]) ev(Q_HEIGHT).a[0] = heights++; if (h.xy > 25000 && h.vy < -300 && h.skinC > 400 && !glowed) { glowed = 1; ev(Q_REENTRY); }
  }
  // (on foot you've walked away from it. Afloat or sunk isn't the end: you get out and swim)
  double ended(const Head& h, double s, double dt) {
    if (over || in.foot != 0) return 0; const bool still = s < 0.6; const int how = h.dead != 0 ? 1 : h.wrecked != 0 && still ? 2 : h.onGround != 0 && h.sWet == 0 && still && h.sLost > mended && h.sAir > 3 ? 3 : 0; if (!how) { endT = 0; return 0; } endT += dt; if (endT <= 4) return 0; return how;
  }
};
EX(plNew) Play* plNew(const double* facts, int np, Fx* fx, int running) {
  Play* P = (Play*)halloc(sizeof(Play)); memset((void*)P, 0, sizeof(Play)); for (int k = 0; k < np; k++) { P->fact.push(((const Play::Fact*)facts)[k]); } P->fx = fx; P->begin(running, 0); return P;
}
EX(plEnd) void plEnd(Play* P) { for (int k = 0; k < P->bits.n; k++) hfree(P->bits.p[k].hull); hfree(P->bits.p); hfree(P->fact.p); hfree(P); }
EX(plAt) uptr plAt(Play* P, int what) { return what == 0 ? (uptr)&P->in : what == 1 ? (uptr)&P->ear : what == 2 ? (uptr)&P->out : what == 3 ? (uptr)&P->heard : what == 4 ? (uptr)P->voice : (uptr)P->bits.p; }
EX(plWith) void plWith(Play* P, Parks* stunts, Parks* water, Street* street, Vessel* own) { P->own = own; P->stunts = stunts; P->water = water; P->street = street; }
EX(plClamp) void plClamp(Play* P, double* d) { const Head& h = *(Head*)d; P->clamp = 1; P->cx = V(h, x); P->cq = {h.qx, h.qy, h.qz, h.qw}; }
EX(plFly) int plFly(Play* P, double* d, const i32* n, double id) { Vehicle A = fresh(d, n); HITS.carWalls(A, P->in.dt, (int)id); P->id = id; P->anyEngine = A.ne > 0; P->fly(A); return FL.nEv; }
EX(plMeet) int plMeet(Play* P, double* d, const i32* n) { FL.nEv = FL.nOff = FL.nBits = 0; Vehicle A = vehicleAt(d, n); P->out.shake = P->out.shock = 0; P->met(A); return FL.nEv; }
EX(plListen) int plListen(Play* P, double* d, const i32* n) { FL.nEv = FL.nOff = FL.nBits = 0; Vehicle A = vehicleAt(d, n); P->out.shake = P->out.shock = 0; P->listen(A); return FL.nEv; }
EX(plSlow) int plSlow(Play* P, double s, double after) { const double was = P->slow; P->slowed(s, after); return P->slow != was; }
EX(plOver) void plOver(Play* P, int is) { if (P->over != is) P->endT = 0; P->over = is; }
// another pilot's piece, or one the page broke off
EX(plPiece) void plPiece(Play* P, const double* d, const V3* hull, int n, double burning, u32 id) { P->piece(d, hull, n, burning, id); }
EX(plLie) void plLie(Play* P) { P->lie(); }
EX(plBits) int plBits(const Play* P) { return P->bits.n; }
}

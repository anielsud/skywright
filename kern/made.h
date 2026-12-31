// A vehicle made of its design: the parts' list (kern/bench.h) turned into the block of numbers it flies by (kern/flight.h): what each part weighs and stands,
// where its strips, wheels, engines and hull are, what kind of vehicle all of it is, and how it drives, rides or floats. src/aircraft.js has the page's side.
//  - a bike is a land vehicle on two wheels in line on the middle: its rider balances it (flight.h bikeAssist). A stock one and a kid's own alike
//  - a boat is anything with a boat's hull: it floats by its hull's real shape, columns of it measured when the part was baked (flight.h boatForces)
//  - a car turns about its unsteered wheels, or about the middle of them all if every one steers
#pragma once
#include "bench.h"
namespace game { namespace made {
using bench::on; using bench::linear; using bench::placeOf; using bench::along;
// more of what a part is, all doubles, in src/bench.js GIST's order. axle: half how wide a wheel's axle is (0: not measured); stand: what a bike's frame is shown on (0: it doesn't say, 1 a box, 2 paddock stands: kern/stands.h). drag: which way it meets the air (D_*); hull, points: its hull's points, where in the list and how many
struct Gist {
  double drag, frontal, rider, rcs, camber, delta, ram, electric, idle, most, vmax, push[3], hasRud, rud[3], swivel, turns, rudder, len, r, flen, clen, cr, brake, grip, retract, limit, cp, lat, planing, turn, bank, hull, points, axle, stand, open;
};
enum { D_OTHER, D_GEAR, D_BODY, D_WING };
static const Gist* GISTS; static const V3* POINTS;

// ---- how real it is: Arcade, Pilot, Simulator; for a car Easy, Racer, Pro; and how a bike's rider rides it in each
// spaceRCS: every plane can turn in space; rocketHigh: rockets push up to 1 + rocketHigh times harder in the thin air above ~10 km
struct Real { double aeroTorque, assist, liftMult, minArea, stallSharp, sideslipKill, gearMult, crashMult, gLimit, thrustTorque, propTorque, dragMult, autoLevel, waveMult, spaceRCS, rocketHigh; };
static const Real REAL[3] = {{0, 1, 1.6, 12, 0, 1.6, 2.5, 2.6, INF, 0, 0, 0.6, 0.9, 0.45, 1, 0.5}, {0.55, 0.45, 1.15, 0, 0.5, 0.25, 1.5, 1.6, 16, 0.4, 0, 0.85, 0.15, 0.75, 0, 0}, {1, 0, 1, 0, 1, 0, 1, 1, 10, 1, 1, 1, 0, 1, 0, 0}};
// turnG: how hard, in g, full lock asks a car to corner at speed; latMu: the tyres' side grip; antiRoll: how much of their rolling moment is cancelled (1: it never leans or tips from cornering); level: how firmly it's held level with
// the road; yawHelp: how firmly its turning is pulled to what the steering asks; top: top speed as a share of the engine's; tc, abs: driving and braking use only the grip steering leaves over; drift, driftMax: the handbrake's helper, and the slide it holds
struct Drive { double turnG, latMu, antiRoll, level, yawHelp, top, tc, abs, drift, driftMax; };
static const Drive DRIVE[3] = {{1.3, 1.3, 1, 1, 1, 0.8, 1, 1, 0.6, 0.4}, {1.1, 1.1, 1, 1, 0.45, 1, 1, 1, 1, 0.6}, {1, 0.9, 0, 0, 0, 1, 0, 0, 0, 0}};
// how much the rider's balance helps, how far full stick leans, wheelies and stoppies, holding level in the air, how firmly it's kept pointing along its steering
struct Ride { double bal, lean, tricks, air, yaw; };
static const Ride RIDE[3] = {{1, 1, 1, 1, 40}, {0.75, 1, 1, 0.8, 34}, {0.3, 0.9, 0, 0.3, 26}};
static const double LEAN_MAX = 0.62; // (~35 degrees: 0.7 g of cornering, inside the tyres' 0.9)
static void real(Head& h, int k) {
  memcpy(&h.aeroTorque, REAL + k, sizeof(Real)); h.hasD = h.isCar && !h.isBike; if (h.hasD) memcpy(&h.turnG, DRIVE + k, sizeof(Drive)); if (h.isBike) memcpy(&h.bBal, RIDE + k, sizeof(Ride));
}

struct Made { i32 n[6]; i32 rows, pad; double d[1]; }; // (rows: which part of the design each of its parts is follows the block)
static Made* made(const bench::Part* D, int nD, int mode) {
  using namespace bench; int np = 0, ns = 0, nw = 0, ne = 0, nh = 0; i32* I = anew<i32>(nD + 1);
  for (int i = 0; i < nD; i++) { const Fact* f = factOf(D[i].id); if (!f) continue; const Gist& g = GISTS[D[i].id]; I[np++] = i; ns += (int)f->surfs; nw += f->gear ? (f->floats ? 3 : 1) : 0; ne += f->eng() >= 0; if (!f->gear) nh += (int)g.points; }
  bool rotor = false, motor = false; for (int k = 0; k < np; k++) { const int e = factOf(D[I[k]].id)->eng(); rotor |= e == ENG_ROTOR; motor |= e == ENG_DRIVE; }
  Vec<Hull> C; if (!rotor) C = hulls(D, nD); const int nc = C.n;
  const int all = (int)((sizeof(Head) + np * sizeof(game::Part) + ns * sizeof(game::Surf) + nw * sizeof(game::Wheel) + ne * sizeof(Eng) + nc * sizeof(game::Col)) / 8) + nh * 3;
  Made* M = (Made*)aalloc(sizeof(Made) + all * 8 + np * 4 + 8); memset((void*)M, 0, sizeof(Made) + all * 8 + np * 4 + 8); { const i32 n[6] = {np, ns, nw, ne, nc, nh}; memcpy(M->n, n, 24); } M->rows = all; memcpy(M->d + all, I, np * 4);
  Vehicle A = vehicleAt(M->d, M->n); Head& h = A.h; h.qw = h.vieww = 1; h.gearDown = h.gearT = 1; h.sG = h.g = 1; h.sBest = NIL; i32* row = anew<i32>(nD + 1); for (int i = 0; i < nD; i++) row[i] = -1; for (int k = 0; k < np; k++) row[I[k]] = k;

  int s = 0, w = 0, e = 0, q = 0; bool wings = false, wet = false; double rider = 0;
  for (int k = 0; k < np; k++) {
    const bench::Part& b = D[I[k]]; const Fact& f = *factOf(b.id); const Gist& g = GISTS[b.id]; const M34 T = placeOf(b), R = linear(b.q, {0, 0, 0}, {1, 1, 1}); game::Part& p = A.P[k]; const double grow = grown(f, b.size), ls = cbrt(b.size.x * b.size.y * b.size.z);
    p.alive = 1; p.core = I[k] == 0; p.parent = b.parent >= 0 && b.parent < nD ? row[b.parent] : -1; p.mass = f.mass * grow; p.hp = f.hp * sq(grow); V(p, c) = on(T, get(f.mid)); V(p, s) = {(f.box[3] - f.box[0]) * b.size.x, (f.box[4] - f.box[1]) * b.size.y, (f.box[5] - f.box[2]) * b.size.z};
    for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) (&p.R0)[r * 3 + c] = R.m[r * 4 + c];
    p.gear = f.gear; p.retract = g.retract; p.limit = g.limit; p.wing = f.kind() == CAT_WING; p.flaps = f.flaps; p.rcs = g.rcs; p.liftS = NIL; p.eng = -1; wings |= p.wing != 0; wet |= f.boat != 0; rider = hi(rider, g.rider);
    p.s0 = s; for (int j = 0; j < (int)f.surfs; j++) { const Face a = sized(FACES[(int)f.surf + j], b.size); game::Surf& o = A.S[s++]; const int role = (int)a.role; V(o, p) = on(T, a.at); V(o, n) = along(T, a.n); V(o, f) = along(T, a.f); V(o, s) = along(T, a.s); o.area = a.area; o.ar = a.ar == a.ar ? a.ar : 0; o.cl0 = g.camber * 9; o.delta = g.delta; o.flap = role == R_FLAP; o.fixed = role == R_FIXED; o.ctrl = role == R_CTRL; o.ail = role == R_AILERON; } p.s1 = s;
    p.w0 = w; if (f.gear) for (int j = 0; j < (f.floats ? 3 : 1); j++) { game::Wheel& o = A.Wh[w++]; V(o, d) = along(T, {0, -1, 0}); if (f.floats) { V(o, t) = on(T, {0, 0, g.flen * (j == 0 ? -0.32 : j == 1 ? 0.32 : 0)}); o.len = g.clen * ls; o.r = g.cr * ls; o.flt = 1; } else { V(o, t) = on(T, {0, 0, 0}); o.len = g.len * ls; o.r = g.r * ls; o.steer = f.steer; o.brake = g.brake; o.drive = f.drive; o.grip = g.grip; } } p.w1 = w;
    p.h0 = q; if (!f.gear) for (int j = 0; j < (int)g.points; j++) A.H[q++] = on(T, POINTS[(int)g.hull + j]); p.h1 = q;
    { // what it holds of air, and how long that lasts under water once it lets any in (s; 0: for good). A wing's by its strips, a tyre's by its wheel; a body lets it in round its doors, slower the bigger it is. An engine, a frame, a strut holds none (a body with its engine in it is a body)
      V3 a = {INF, INF, INF}, z = {-INF, -INF, -INF}; const auto to = [&](V3 v) { a = {lo(a.x, v.x), lo(a.y, v.y), lo(a.z, v.z)}; z = {hi(z.x, v.x), hi(z.y, v.y), hi(z.z, v.z)}; };
      const bool eng = f.eng() >= 0 && (int)g.drag != D_BODY; if (f.gear && !f.floats) for (int j = p.w0; j < p.w1; j++) { const game::Wheel& W = A.Wh[j]; const V3 c = V(W, t) + V(W, d) * W.len; const double r = W.r; to(c + V3{-0.4 * r, -r, -r}); to(c + V3{0.4 * r, r, r}); p.air += 0.7 * r * r * r; } else for (int j = 0; j < (int)g.points; j++) to(on(T, POINTS[(int)g.hull + j]));
      if (!(a.x < INF)) a = z = V(p, c); V(p, lo) = a; V(p, hi) = z; const V3 e = z - a; const double box = e.x * e.y * e.z; p.flt = f.floats;
      if (f.boat) p.hold = 12 * cbrt(box); /* (a hull: how long it takes to fill, badly hurt: flight.h takesOn) */
      if (f.floats) p.air = 0.6 * box; else if (f.gear || eng || f.boat) {} else if ((int)g.drag == D_BODY) { p.air = 0.55 * box; p.open = g.open; p.leak = (g.open ? 1.5 : 7.8) * cbrt(p.air); }
      else if (f.surfs) { for (int j = 0; j < (int)f.surfs; j++) { const Face F_ = sized(FACES[(int)f.surf + j], b.size); p.air += 0.07 * F_.area * F_.chord; } p.leak = 60 * cbrt(p.air); } else if (f.round) p.air = 0.5 * box;
    }
    if (f.eng() >= 0) { // (which way it pushes: a rotor up, the rest forwards)
      Eng& o = A.En[e]; const double* x = f.box; const double full = bulk(b.size) * powerOf(b); p.eng = e++; o.type = f.eng(); o.part = k; o.thrust = f.thrust * full; o.ab = f.ab * full; V(o, p) = on(T, {(x[0] + x[3]) * 0.5, (x[1] + x[4]) * 0.5, (x[2] + x[5]) * 0.5}); V(o, d) = along(T, f.eng() == ENG_ROTOR ? V3{0, 1, 0} : V3{0, 0, -1});
      o.ram = g.ram; o.electric = g.electric; o.spinDir = b.mirror ? -1 : 1; o.idleRpm = g.idle; o.maxRpm = g.most; o.vmax = g.vmax; o.burn = b.burn == b.burn ? b.burn : f.burn; if (f.eng() == ENG_MARINE) { o.steerMax = g.turns; o.swivel = g.swivel; o.rudderArea = g.rudder; }
      if (o.ab) h.hasAB = 1; if (f.eng() == ENG_DRIVE) h.motorCount++;
    }
    if (g.retract) h.hasRetract = 1;
    if ((int)g.drag != D_WING) { // (its box from the front, the side and above, as the air meets it)
      static const double CD[3][3] = {{0.5, 0.5, 0.18}, {0.6, 0.6, 0.7}, {0.5, 0.6, 0.06}}; const double* c = CD[(int)g.drag]; const V3 z = V(p, s), a = {z.y * z.z * 0.75 * c[0], z.x * z.z * 0.75 * c[1], z.x * z.y * 0.785 * g.frontal * c[2]}; const double* m = &p.R0;
      p.hasDrag = 1; V(p, a) = {ab(m[0]) * a.x + ab(m[1]) * a.y + ab(m[2]) * a.z, ab(m[3]) * a.x + ab(m[4]) * a.y + ab(m[5]) * a.z, ab(m[6]) * a.x + ab(m[7]) * a.y + ab(m[8]) * a.z};
    }
  }
  // ---- what it is. A rocket's body makes a rocket of all of it; with main wings it flies as either (rocketK: 1 a rocket)
  h.isHeli = rotor; h.isCar = motor || onRoad(D, nD); h.isRocket = rocketish(D, nD) && !h.isHeli && !h.isCar; h.rocketPure = h.rocketK = h.isRocket && !wings; h.rho = airDensity(0); h.airFx = 1;
  { Flight F(A); F.able(); F.balance(true); } h.initialMass = h.mass; const V3 com = V(h, com); const auto foot = [&](const game::Wheel& W) { return W.ty - W.len - W.r; };
  h.wheelbase = 2.5; h.cornerG = 6; h.rollG = 8; i32* G = anew<i32>(nw + 1); int ng = 0; for (int k = 0; k < nw; k++) if (!A.Wh[k].flt) G[ng++] = k; // (its wheels on the ground)
  if (h.isCar && ng) {
    int fixed = 0; for (int k = 0; k < ng; k++) fixed += !A.Wh[G[k]].steer; double zp = 0, xc = 0, L = 0, half = 0, low = 0; for (int k = 0; k < ng; k++) { const game::Wheel& W = A.Wh[G[k]]; xc += W.tx / ng; low += foot(W) / ng; if (!fixed || !W.steer) zp += W.tz / (fixed ? fixed : ng); }
    for (int k = 0; k < ng; k++) { game::Wheel& W = A.Wh[G[k]]; half += ab(W.tx - xc) / ng; if (W.steer) { W.hasL = 1; W.L = zp - W.tz; W.xo = W.tx - xc; L = hi(L, ab(W.L)); } }
    if (L < 0.3) for (int k = 0; k < ng; k++) A.Wh[G[k]].hasL = 0; h.wheelbase = hi(0.6, L); // (one axle only: nothing to turn about, plain steering)
    h.rollG = GR * half / hi(0.3, com.y - low); h.cornerG = clampd(0.75 * h.rollG, 3, 8); // (what tips it over: half the track over how high its middle is. It corners at 3/4 of that)
  }
  if (h.isCar && ng == 2) {
    const int a = A.Wh[G[0]].tz < A.Wh[G[1]].tz ? 0 : 1, f = G[a], r = G[1 - a]; const game::Wheel &F = A.Wh[f], &B = A.Wh[r];
    if (!(ab(F.tx) > 0.2 || ab(B.tx) > 0.2 || ab(F.tx - B.tx) > 0.15 || ab(F.tz - B.tz) < 0.6)) {
      // how far it leans before something other than a tyre touches the road: its hull against the line between the tyres' feet, sat on its springs
      double clear = 1.2; const double gf = foot(F) + 0.09, gr = foot(B) + 0.09, xc = (F.tx + B.tx) / 2; for (int k = 0; k < nh; k++) { const V3 p = A.H[k]; const double t = clampd((p.z - F.tz) / (B.tz - F.tz), 0, 1), up = p.y - (gf + (gr - gf) * t), x = ab(p.x - xc); if (x > 0.02) clear = lo(clear, jatan2(hi(0, up), x)); }
      h.isBike = 1; h.bFront = f; h.bRear = r; h.bL = B.tz - F.tz; h.bCdA = rider ? rider : 0.45; h.bLeanMax = clampd(clear - 0.12, 0.25, LEAN_MAX); // (the rider isn't a part, but meets the air)
    }
  }
  if (nc && wet) {
    double a = INF, z = -INF, wp = 0, pl = 0, tu = 0, ba = 0;
    for (int k = 0; k < nc; k++) { const Hull& c = C[k]; const Gist& g = GISTS[D[(int)c.part].id]; game::Col& o = A.C[k]; V(o, b) = c.b; V(o, a) = c.a; o.h = c.h; o.dA = c.area; o.hasN = c.bottom; if (c.bottom) V(o, n) = c.n; o.side = c.side; o.part = row[(int)c.part]; o.cp = g.cp; o.lat = g.lat; o.wl = NIL; a = lo(a, c.b.z); z = hi(z, c.b.z); if (c.bottom) { wp += c.area; pl += g.planing * c.area; tu += g.turn * c.area; ba += g.bank * c.area; } }
    for (int k = 0; k < ne; k++) { Eng& o = A.En[k]; if ((int)o.type != ENG_MARINE) continue; const bench::Part& b = D[I[(int)o.part]]; const M34 T = placeOf(b); const Gist& g = GISTS[b.id]; V(o, pa) = on(T, get(factOf(b.id)->prop)); V(o, ta) = on(T, get(g.push)); o.hasRud = g.hasRud; if (g.hasRud) V(o, ra) = on(T, get(g.rud)); V(o, fw) = along(T, {0, 0, -1}); }
    h.isBoat = 1; h.oL = hi(1, z - a); h.oAwp = wp; h.oPlaning = wp ? pl / wp : 1; h.oTurn = wp ? tu / wp : 0.6; h.oBank = wp ? ba / wp : 0.3; h.oCH = 2 * 0.45 * sq(RHO_W * GR * h.mass / hi(0.5, wp)); // (cH: how its heaving dies down)
  }
  h.radius = 1; for (int k = 0; k < nh; k++) h.radius = hi(h.radius, len(A.H[k] - com)); for (int k = 0; k < np; k++) if (A.P[k].gear) { const game::Wheel& W = A.Wh[(int)A.P[k].w0]; h.radius = hi(h.radius, len(V(W, t) - com) + W.len + 0.5); }
  real(h, mode); return M;
}
// the box round what's of part k (its hull and, tyres too, its wheels), in the vehicle's own frame
static void boxOf(const Vehicle& A, int k, bool tyres, V3& a, V3& b) {
  a = {INF, INF, INF}; b = {-INF, -INF, -INF}; const Part& p = A.P[k]; const auto add = [&](V3 v) { a = {lo(a.x, v.x), lo(a.y, v.y), lo(a.z, v.z)}; b = {hi(b.x, v.x), hi(b.y, v.y), hi(b.z, v.z)}; };
  for (int i = p.h0; i < p.h1; i++) add(A.H[i]); if (tyres) for (int i = p.w0; i < p.w1; i++) { const Wheel& W = A.Wh[i]; const V3 e = V(W, t) + V(W, d) * W.len; add(e + V3{0, -W.r, -W.r}); add(e + V3{0, W.r, W.r}); add(V(W, t)); }
}
// every point it could rest on: its hull's, and its wheels' feet
template <class F> static void feet(const Vehicle& A, F f) { for (int i = 0; i < A.nh; i++) f(A.H[i]); for (int i = 0; i < A.nw; i++) { const Wheel& W = A.Wh[i]; f(V(W, t) + V(W, d) * (W.len + W.r)); } }
// on: about how high what it is to stand on is (a lane on a deck under others, on a bridge under its towers); else the highest there
// out of the water, and what ran in with it
static void dry(Vehicle& A) { A.h.drowned = A.h.sWet = A.h.sOut = A.h.swamped = 0; for (int i = 0; i < A.np; i++) { A.P[i].soak = 0; A.P[i].wl = __builtin_nan(""); } }
// put in the world: heading (0: -z) and pitch; on the ground at (x, z), or a deck over it, or in the air at y, flying at `speed`. A boat: afloat at its waterline
static void spawn(Vehicle& A, double x, double z, double heading, double pitch, bool air, double y, double speed, double on = INF) {
  Head& h = A.h; Flight F(A); F.q = mul(turnAbout({0, 1, 0}, heading), turnAbout({1, 0, 0}, pitch)); F.w = F.wW = {0, 0, 0}; F.v = rot({0, 0, -1}, F.q) * speed; h.gearDown = h.gearT = 1; dry(A);
  if (air) { F.x = {x, y, z}; if (h.hasRetract) h.gearDown = h.gearT = 0; return; }
  double low = INF; V3 on1 = {}; feet(A, [&](V3 p) { const double y_ = rot(p - F.com, F.q).y; if (y_ < low) { low = y_; on1 = p - F.com; } });
  if (pitch == 0 && !h.isBoat) { // (one that would tip onto its tail, or its nose, stands so from the start: let go level, its tail would come down hard enough to break)
    const double back = on1.z < 0 ? 1 : -1; double tip = INF; feet(A, [&](V3 p) { const V3 r = p - F.com, d = r - on1; if (r.z * back > 0 && d.z * back > .3) tip = lo(tip, jatan2(d.y, d.z * back)); });
    if (tip > .025 && tip < .5) { F.q = mul(F.q, turnAbout({1, 0, 0}, tip * back)); low = INF; feet(A, [&](V3 p) { low = lo(low, rot(p - F.com, F.q).y); }); }
  }
  double g = envGround(x, z, on).h; const double up = on < INF ? 2 : 40; Hit t; if (FL.EN.shapes && WLD.nsh && surfRay({x, g + up, z}, {0, -1, 0}, up, t)) g += up - t.t; F.x = {x, g - low + 0.03, z}; if (h.isBoat) F.settle();
}
// stood just so (its place and turn already given): lifted or let down until its lowest point only touches
static void rest(Vehicle& A) { Flight F(A); double up = -INF; feet(A, [&](V3 p) { const V3 w = F.at(p); up = hi(up, envGround(w.x, w.z, w.y).h - w.y); }); if (up > -INF) F.x.y += up - 0.001; }
// what is under (x, z) for something about y: the ground, a deck, a tunnel's floor, a ramp or a roof (its height, its slope, water or not)
static At under(double x, double z, double y) { At g = envGround(x, z, y); Hit t; if (FL.EN.shapes && WLD.nsh && y > g.h && surfRay({x, y, z}, {0, -1, 0}, y - g.h, t) && t.n.y > .35) { g.h = y - t.t; g.n = t.n; g.type = t.type; g.built = 1; } return g; }
// set down where it lies, whole and still: the right way up, facing as it did, along the slope, its lowest point only touching (a part put back under the ground would throw it into the air); a boat at its waterline.
// solid(p): something stands there. With no room for it, the nearest spot that has, within so many rings of 4 m; with none, where it is -> whether there was room
template <class F_> static bool setDown(Vehicle& A, F_ solid, int rings = 4) {
  Head& h = A.h; Flight F(A); const V3 nose = rot({0, 0, -1}, F.q), top = rot({0, 1, 0}, F.q); V3 f = {nose.x, 0, nose.z}; if (dot(f, f) < .05) { const double s = nose.y > 0 ? -1 : 1; f = {top.x * s, 0, top.z * s}; } // (on its nose or its tail: the way its top says)
  F.v = F.w = F.wW = {0, 0, 0}; f = dot(f, f) > 1e-9 ? unit(f) : V3{0, 0, -1}; const Qt level = turnAbout({0, 1, 0}, jatan2(-f.x, -f.z)), was = F.q; const V3 x0 = F.x; const double y = x0.y + .5; const At g = under(x0.x, x0.z, y);
  if (g.type == T_WATER) { F.q = level; if (h.isBoat != 0 && F.settle()) return true; } // (what doesn't float: at the top of the water, to sink from there)
  h.gearDown = h.gearT = 1; bool set = false, room = false; V3 x1 = x0; Qt q1 = was;
  for (int k = 0; k <= rings * 8; k++) {
    const double a = (k - 1) % 8 * (PI / 4), r = k ? 4. * ((k - 1) / 8 + 1) : 0, x = x0.x + fcos(a) * r, z = x0.z + fsin(a) * r; F.q = level; F.x = {x, y, z}; const At c = under(x, z, y); if (k && (ab(c.h - g.h) > r * .5 + .5 || (c.type == T_WATER) != (g.type == T_WATER))) continue;
    // the slope, over its own length and width: what is under its wheels (its hull's points, with none)
    if (c.type != T_WATER) {
      double fr = 0, si = 0; feet(A, [&](V3 p) { const V3 d = p - F.com; if (A.nw && A.Wh[0].flt) return; fr = hi(fr, ab(d.z)); si = hi(si, ab(d.x)); }); double lz = 0, lx = 0; for (int i = 0; i < A.nw; i++) { const V3 d = V(A.Wh[i], t) - F.com; lz = hi(lz, ab(d.z)); lx = hi(lx, ab(d.x)); } if (A.nw) { fr = lz; si = lx; }
      fr = clampd(fr, .5, 6); si = clampd(si, .5, 4); const V3 s = {-f.z, 0, f.x}; const auto up = [&](V3 d) { return under(x + d.x, z + d.z, y + 1).h; };
      const double pitch = jatan2(up(f * fr) - up(f * -fr), fr * 2), roll = jatan2(up(s * si) - up(s * -si), si * 2); F.q = mul(level, mul(turnAbout({1, 0, 0}, clampd(pitch, -.6, .6)), turnAbout({0, 0, 1}, clampd(roll, -.6, .6))));
    }
    double lift = -INF; feet(A, [&](V3 p) { const V3 w = F.at(p); lift = hi(lift, under(w.x, w.z, hi(w.y, y)).h - w.y); }); if (!(lift > -INF)) break; F.x.y += lift - .001;
    bool clear = true; for (int i = 0; i < A.nh && clear; i++) { const V3 p = F.at(A.H[i]); clear = !solid(p + V3{0, .05, 0}); } if (!set || clear) { x1 = F.x; q1 = F.q; set = true; } if (clear) { room = true; break; }
  }
  F.x = x1; F.q = q1; for (int i = 0; i < A.nw; i++) A.Wh[i].comp = A.Wh[i].contact = 0; return room;
}
// as good as new, every part back -> how many came back
static int mend(Vehicle& A) {
  dry(A); int n = 0; for (int i = 0; i < A.np; i++) { Part& p = A.P[i]; if (!p.alive) { n++; p.alive = 1; for (int k = p.w0; k < p.w1; k++) A.Wh[k].comp = A.Wh[k].contact = 0; } p.dmg = p.scorched = 0; } A.h.wrecked = 0; Flight F(A); F.able(); F.balance(false); return n;
}
} }

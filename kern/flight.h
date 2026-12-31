// The vehicles' physics: planes, helicopters, rockets, cars, bikes and boats, one frame a call (src/flightK.js). Its numbers
// are made of the design by kern/made.h. A vehicle is flat tables of numbers: its head, parts, lifting
// strips, wheels, engines, hull points and hull columns. The page writes what it may have changed before a frame and reads all of it
// after, by the names here (names()): so nothing of a vehicle lives only in here, and any thread's module can step it.
// What happens on the way (a touch-down, a scrape, a part breaking off) is a list of events in order; a part that breaks off is
// gone at once, with the balance worked out again, and the page makes its debris from the event.
#pragma once
#include "world.h"
#include "fmath.h"
namespace game {
#define F1(X, a) X(a)
#define HEAD(X) F3(X, x) F3(X, v) F3(X, q) X(qw) F3(X, w) F3(X, wW) F3(X, com) X(mass) X(initialMass) X(I0) X(I1) X(I2) X(I3) X(I4) X(I5) X(I6) X(I7) X(I8) X(hArea) X(authPitch) X(authRoll) X(authYaw) X(radius) \
  X(pitch) X(roll) X(yaw) X(throttle) X(rev) X(hand) X(cePitch) X(ceRoll) X(ceYaw) X(flapDefl) X(gearT) X(brake) X(trim) X(engineRunning) X(time) X(airTimeNow) \
  X(isHeli) X(isCar) X(isBike) X(isBoat) X(isRocket) X(rocketPure) X(hasRCS) X(motorCount) X(wheelbase) X(cornerG) X(rollG) \
  X(onGround) X(airspeed) X(mach) X(rho) X(alpha) X(stalled) X(liftRatio) X(collective) X(tailOK) X(driveF) X(svcBrake) X(reversing) X(groundSpeed) X(landWheels) X(flipT) X(rcsFire) X(g) X(dead) X(wrecked) \
  X(rocketK) X(liftS) X(rocketMode) X(rocketBurn) X(rocketAuth) X(rocketGain) X(rocketHolding) F3(X, hold) X(holdw) F3(X, view) X(vieww) X(hasStunt) F3(X, stunt) \
  F3(X, acc) X(nanResets) X(spinClamps) X(deepPens) X(maxPen) X(recovers) X(gearCollapses) \
  X(aeroTorque) X(assist) X(liftMult) X(minArea) X(stallSharp) X(sideslipKill) X(gearMult) X(crashMult) X(gLimit) X(thrustTorque) X(propTorque) X(dragMult) X(autoLevel) X(waveMult) X(spaceRCS) X(rocketHigh) \
  X(hasD) X(turnG) X(latMu) X(antiRoll) X(level) X(yawHelp) X(top) X(tc) X(abs) X(drift) X(driftMax) \
  X(bFront) X(bRear) X(bL) X(bCdA) X(bLeanMax) X(bBal) X(bLeanK) X(bTricks) X(bAir) X(bYaw) X(bLean) X(bLeanT) X(bSteer) X(bPitch) X(bTuck) X(bWheelie) X(bStoppie) X(bWheelieT) X(bStoppieT) X(bTrick) X(bSkid) X(bShift) X(bDec) X(bAcc) X(bVg) \
  X(oT) X(oWave) X(oL) X(oAwp) X(oPlaning) X(oTurn) X(oBank) X(oCH) X(oSteer) X(oWet) X(oFlipT) X(oFn) X(oSpeed) X(oTrim) \
  X(flaps) X(gearDown) X(hasEngine) X(hasRetract) X(hasAB) X(skinK) X(skinC) X(airFx) X(sSpeed) X(sAlt) X(sG) X(sMach) X(sTime) X(sAir) X(sLandings) X(sBest) X(sLost) X(sDist) \
  X(sWet) X(drowned) X(sNear) X(sTop) X(sOut) X(swamped)
#define PART(X) X(alive) X(core) X(parent) X(mass) X(hp) X(dmg) X(scorched) F3(X, c) F3(X, s) X(R0) X(R1) X(R2) X(R3) X(R4) X(R5) X(R6) X(R7) X(R8) X(s0) X(s1) X(h0) X(h1) X(w0) X(w1) X(eng) X(hasDrag) F3(X, a) X(gear) X(retract) X(limit) X(wing) X(flaps) X(rcs) X(lift) X(liftS) X(overT) X(strain) X(flt) X(air) X(open) X(leak) X(soak) X(hold) X(wl) X(sub) F3(X, lo) F3(X, hi)
#define SURF(X) F3(X, p) F3(X, n) F3(X, f) F3(X, s) X(area) X(ar) X(cl0) X(delta) X(flap) X(fixed) X(ctrl) X(ail) X(mixPitch) X(mixRoll) X(mixYaw) X(defl) X(load)
#define WHEEL(X) F3(X, t) F3(X, d) X(len) X(r) X(steer) X(brake) X(drive) X(flt) X(grip) X(hasL) X(L) X(xo) X(comp) X(contact) X(was) X(spin) X(vf) X(slip) X(spinX) X(locked)
#define ENGINE(X) X(type) X(part) X(thrust) X(ab) F3(X, p) F3(X, d) X(ram) X(electric) X(spinDir) X(idleRpm) X(maxRpm) X(vmax) F3(X, pa) F3(X, ta) F3(X, ra) X(hasRud) F3(X, fw) X(steerMax) X(swivel) X(rudderArea) X(spoolT) X(rpm) X(thrustNow) X(burn) X(burning) X(abOn) X(flamed) X(health) X(bite) X(steer) X(flame) X(core) X(flare)
// (h.sOut: how much air has come out of it since its bubbles were made, m3)
#define COLUMN(X) F3(X, b) F3(X, a) X(h) X(dA) X(hasN) F3(X, n) X(side) X(part) X(cp) X(lat) X(wl) X(wx) X(wz) X(wet) X(sub)
#define WALL(X) X(x) X(z) X(ux) X(uz) X(hl) X(hw) X(y0) X(y1) X(id) X(parts) X(t)
struct Head { HEAD(D_) }; struct Part { PART(D_) }; struct Surf { SURF(D_) }; struct Wheel { WHEEL(D_) }; struct Eng { ENGINE(D_) }; struct Col { COLUMN(D_) }; struct Wall { WALL(D_) };
static const char NAMES[] = HEAD(S_) "|" PART(S_) "|" SURF(S_) "|" WHEEL(S_) "|" ENGINE(S_) "|" COLUMN(S_) "|" WALL(S_);
static const double E_PROP = 0, E_JET = 1, E_ROCKET = 2, E_DRIVE = 3, E_ROTOR = 4, E_TAIL = 5, E_MARINE = 6;
// a vehicle's block: its head, then n[] parts, strips, wheels, engines, columns and hull points (the hull last: the one table never written here)
struct Vehicle { Head& h; i32 np, ns, nw, ne, nc, nh; Part* P; Surf* S; Wheel* Wh; Eng* En; Col* C; V3* H; Wall* B; i32 nWall; };
static Vehicle vehicleAt(double* d, const i32* n) { Head* h = (Head*)d; Part* P = (Part*)(h + 1); Surf* S = (Surf*)(P + n[0]); Wheel* W = (Wheel*)(S + n[1]); Eng* E = (Eng*)(W + n[2]); Col* C = (Col*)(E + n[3]); return {*h, n[0], n[1], n[2], n[3], n[4], n[5], P, S, W, E, C, (V3*)(C + n[4]), 0, 0}; }

// ---- events: kind, part and up to 40 numbers; a detach's parts in a list of their own, and its hull's points in another
enum { V_TOUCH, V_SPRAY, V_SKID, V_DUST, V_SCRAPE, V_IMPACT, V_LANDING, V_WALL, V_COLLAPSE, V_IGNITION, V_BURNOUT, V_FLAMEOUT, V_STRAIN, V_OVERG, V_DEFORM, V_SCORCH, V_DETACH, V_WRECK, V_UPRIGHT, V_AFLOAT, V_ROCKETSTEER, V_PLANESTEER, V_DROWNED };
enum { C_NONE, C_HARD, C_SCRAPE, C_HIT, C_OVERLOAD }; enum { Y_IMPACT, Y_GEAR, Y_OVERLOAD, Y_WRECK };
struct Ev { double kind, part, a[40]; };
struct Cause { double why, impact, thr, surf, built; }; struct Env { i32 ground, wind, shapes; double base[3], gust[3], *th; i32 nTh; };
// (O: the last answer, for the page; seed: only for which moments make a spark or a splash: never the motion; EN: a world that is not a World's (tests, a flat stand-in): ground, wind: 1 the page's own)
struct Flown { Ev EV[640]; i32 nEv, OFF[4096], nOff; Cause CAUSE; V3* BITS; i32 nBits, roomBits; Ev NOWHERE; u32 seed = 0x9e3779b9; Env EN; double O[16]; }; OF_PLACE(Flown, theFlown)
#define FL ::game::theFlown()
static void bit(V3 p) { if (FL.nBits == FL.roomBits) { FL.roomBits = FL.roomBits ? FL.roomBits * 2 : 512; V3* q = (V3*)halloc(FL.roomBits * sizeof(V3)); if (FL.BITS) { memcpy(q, FL.BITS, FL.nBits * sizeof(V3)); hfree(FL.BITS); } FL.BITS = q; } FL.BITS[FL.nBits++] = p; }
static Ev& ev(int kind, int part = -1) { const bool keep = kind >= V_LANDING; if (FL.nEv >= (keep ? 640 : 480)) return FL.NOWHERE; Ev& e = FL.EV[FL.nEv++]; e.kind = kind; e.part = part; return e; }
static void put(double* a, V3 v) { a[0] = v.x; a[1] = v.y; a[2] = v.z; }
static double rnd() { FL.seed ^= FL.seed << 13; FL.seed ^= FL.seed >> 17; FL.seed ^= FL.seed << 5; return FL.seed / 4294967296.0; }

// ---- a world that is not a World's: asked of the page, which leaves its answer in O
#ifdef __wasm__
IMPORT(ask) void p_ask(int what, double x, double y, double z);
#else
extern "C" void p_ask(int, double, double, double);
__attribute__((weak)) void p_ask(int, double, double, double) {}
#endif
PAGE_ASK(void, ask, (int what, double x, double y, double z), (what, x, y, z))
static At envGround(double x, double z, double y) { if (!FL.EN.ground) return groundAt(x, z, y); m_ask(0, x, y, z); return {FL.O[0], {FL.O[1], FL.O[2], FL.O[3]}, (i32)FL.O[4], 0, 0}; }
// the bottom under water whose top is at wl. (A stream's is hardly under it: at least knee deep)
static At envBed(double x, double z, double wl) {
  if (FL.EN.ground) { m_ask(3, x, 0, z); return {lo(FL.O[0], wl - 0.4), UP, T_SAND, 0, 0}; }
  const double h = todayAt(x, z), a = h - todayAt(x + 1.5, z), b = h - todayAt(x, z + 1.5); return {lo(h, wl - (MAP.on ? 0.8 : 0.4)), /* (the old ground's: its rivers and sea are carved as deep as they are; the squares only say that there is water) */ ab(a) < 1.5 && ab(b) < 1.5 ? unit({a, 1.5, b}) : UP, T_SAND, 0, 0};
}
static double envTop(double x, double z) { if (!FL.EN.ground) return maxGround(x, z); m_ask(1, x, 0, z); return FL.O[0]; }
}
#include "hits.h"
namespace game {
static At envUnder(V3 top, V3 down, double reach) {
  At g = envGround(top.x, top.z, top.y); g.d = (top.y - g.h) / hi(0.35, -dot(down, g.n)); if (!FL.EN.shapes || !WLD.nsh) return g; const double lim = lo(g.d, reach) + LIFT; Hit s;
  if (lim > 0 && surfRay(top + down * -LIFT, down, lim, s) && -dot(down, s.n) > 0.35) { g.d = s.t - LIFT; g.n = s.n; g.type = s.type; g.built = 1; } return g;
}
static At envPoint(V3 p) { At g = envGround(p.x, p.z, p.y); Hit s; if (!FL.EN.shapes || !WLD.nsh || (p.y <= g.h && g.type != T_WATER) || !surfPoint(p, s)) return g; return {p.y + s.t, s.n, s.type, 1, 0}; }
// a point of a hull whose middle is at x: the ground, a structure, or a wall of the new ground's it has gone through
static At envHull(V3 x, V3 p) { At g = envPoint(p); Hit s; if (FL.EN.ground || g.built || !squareHit(x, p, s)) return g; return {p.y + s.t, s.n, s.type, 1, 0}; }
// World.windAt: stronger aloft, lift on the windward side of a ridge, thermals (x, z, radius, top, strength)
static V3 windAt(V3 p) {
  if (FL.EN.wind) { m_ask(2, p.x, p.y, p.z); return {FL.O[0], FL.O[1], FL.O[2]}; }
  const double k = 0.6 + lo(1, hi(0, p.y - WLD.rwyH) / 600) * 0.6; V3 w = {(FL.EN.base[0] + FL.EN.gust[0]) * k, (FL.EN.base[1] + FL.EN.gust[1]) * k, (FL.EN.base[2] + FL.EN.gust[2]) * k};
  const double h = gridAt(p.x, p.z), ag = p.y - h; if (ag < 700 && ag > 0) w.y += ((gridAt(p.x + 40, p.z) - h) / 40 * -FL.EN.base[0] + (gridAt(p.x, p.z + 40) - h) / 40 * -FL.EN.base[2]) * -1 * (1 - ag / 700) * 1.2;
  for (int i = 0; i < FL.EN.nTh; i++) { const double* t = FL.EN.th + i * 5; const double d = hyp2(p.x - t[0], p.z - t[1]), q = d / t[2]; if (d < t[2] * 1.5 && p.y < t[3]) w.y += t[4] * hi(0, 1 - q * q) - (d > t[2] ? 0.6 : 0); }
  return w;
}

// ---- numbers
static const double GR = 9.81, RHO_W = 1000;
struct M3 { double m[9]; }; // (rows)
static inline Qt unit(Qt q) { double l = sq(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w); if (l == 0) return {0, 0, 0, 1}; l = 1 / l; return {q.x * l, q.y * l, q.z * l, q.w * l}; }
static inline V3 ap(const M3& M, V3 v) { const double* m = M.m; return {m[0] * v.x + m[1] * v.y + m[2] * v.z, m[3] * v.x + m[4] * v.y + m[5] * v.z, m[6] * v.x + m[7] * v.y + m[8] * v.z}; }
static M3 inverse(const M3& A) {
  const double *m = A.m, a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8], t0 = i * e - f * h, t1 = f * g - i * d, t2 = h * d - e * g, det = a * t0 + b * t1 + c * t2; if (det == 0) return {};
  const double k = 1 / det; return {{t0 * k, (c * h - i * b) * k, (f * b - c * e) * k, t1 * k, (i * a - c * g) * k, (c * d - f * a) * k, t2 * k, (b * g - h * a) * k, (e * a - b * d) * k}};
}
static M3 worldOf(const M3& A, Qt q) { // R A R^T
  const V3 X = rot({1, 0, 0}, q), Y = rot({0, 1, 0}, q), Z = rot({0, 0, 1}, q); const double R[9] = {X.x, Y.x, Z.x, X.y, Y.y, Z.y, X.z, Y.z, Z.z}; double T[9]; M3 O;
  for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) { T[i * 3 + j] = R[i * 3] * A.m[j] + R[i * 3 + 1] * A.m[3 + j] + R[i * 3 + 2] * A.m[6 + j]; }
  for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) O.m[i * 3 + j] = T[i * 3] * R[j * 3] + T[i * 3 + 1] * R[j * 3 + 1] + T[i * 3 + 2] * R[j * 3 + 2]; return O;
}
#define V(o, n) (*(V3*)&(o).n##x)

// ---- the air
static double airDensity(double h) {
  if (!(h > 11000)) return 1.225 * fexp(-hi(0, h == h ? h : 0) / 9000);
  static const double T[12][2] = {{11000, 0}, {20000, 0.08803}, {32000, 0.01322}, {47000, 0.00143}, {51000, 0.00086}, {71000, 6.42e-5}, {86000, 6.96e-6}, {100000, 5.6e-7}, {120000, 2.22e-8}, {150000, 2.08e-9}, {200000, 2.54e-10}, {300000, 1.92e-11}};
  int i = 1; while (i < 11 && h > T[i][0]) i++; const double l0 = i == 1 ? flog(1.225 * fexp(-11000.0 / 9000)) : flog(T[i - 1][1]), l1 = flog(T[i][1]); return fexp(l0 + (l1 - l0) * (h - T[i - 1][0]) / (T[i][0] - T[i - 1][0]));
}
static double airTemp(double h) {
  static const double T[7][2] = {{11000, 216.65}, {20000, 216.65}, {32000, 228.65}, {47000, 270.65}, {51000, 270.65}, {71000, 214.65}, {86000, 186.95}}; if (!(h > 11000)) return 288.15 - 0.0065 * clampd(h == h ? h : 0, 0, 11000);
  int i = 1; while (i < 7 && h > T[i][0]) i++; if (i >= 7) return T[6][1]; return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * (h - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
}
static double speedOfSound(double h) { return 20.05 * sq(airTemp(h)); }
static double gravityAt(double h, double vh2) { const double R = 6371000, a = R + hi(0, h), k = R / a; return GR * (k * k) - vh2 / a; }
static double waveDrag(double M) { if (!(M > 0.8)) return 0; if (M < 1.02) { const double t = (M - 0.8) / 0.22; return 1.2 * t * t * (3 - 2 * t); } return 1.2 * (0.35 + 0.65 * fexp(-(M - 1.02) * 2.5)); }
static double ramThrust(double M) { return (1 + 0.9 * clampd((M - 0.8) / 1.2, 0, 1) + 3.2 * smooth(1, 3, M)) * (1 - smooth(3.1, 3.65, M)); }

// ---- one vehicle being stepped
struct Flight {
  Vehicle& A; Head& h; V3 &x, &v, &w, &wW, &com; Qt& q; M3 I, Iinv, IW; double invMass; bool boxed = false; V3 box[8];
  Flight(Vehicle& a) : A(a), h(a.h), x(V(a.h, x)), v(V(a.h, v)), w(V(a.h, w)), wW(V(a.h, wW)), com(V(a.h, com)), q(*(Qt*)&a.h.qx), invMass(1 / a.h.mass) { memcpy(I.m, &h.I0, 72); Iinv = inverse(I); IW = worldOf(Iinv, q); }
  V3 at(V3 b) const { return rot(b - com, q) + x; }
  void impulse(V3 r, V3 J) { v = v + J * invMass; wW = wW + ap(IW, cross(r, J)); }
  V3 velAt(V3 r) const { return cross(wW, r) + v; }
  double eff(V3 r, V3 n) const { return invMass + dot(cross(ap(IW, cross(r, n)), r), n); }
  double cmd() const { return h.isCar ? cl1(h.yaw + h.roll) : h.yaw; }

  // ---- mass, balance and what each strip steers
  void balance(bool first) {
    const V3 was = com; double m = 0; V3 c = {0, 0, 0}; for (int i = 0; i < A.np; i++) if (A.P[i].alive) { m += A.P[i].mass; c = c + V(A.P[i], c) * A.P[i].mass; }
    if (m <= 0) { h.mass = 1; com = c; return; } c = c * (1 / m); double J[9] = {};
    for (int i = 0; i < A.np; i++) { const Part& p = A.P[i]; if (!p.alive) continue; const double mm = p.mass, L[3] = {mm / 12 * (p.sy * p.sy + p.sz * p.sz), mm / 12 * (p.sx * p.sx + p.sz * p.sz), mm / 12 * (p.sx * p.sx + p.sy * p.sy)}, *R = &p.R0;
      const V3 d = V(p, c) - c; const double r[3] = {d.x, d.y, d.z}, r2 = dot(d, d);
      for (int a = 0; a < 3; a++) for (int b = 0; b < 3; b++) { double s = 0; for (int k = 0; k < 3; k++) s += R[a * 3 + k] * L[k] * R[b * 3 + k]; J[a * 3 + b] += s; J[a * 3 + b] += mm * ((a == b ? r2 : 0) - r[a] * r[b]); } }
    for (int a = 0; a < 3; a++) J[a * 4] = hi(J[a * 4], m * 0.3); memcpy(I.m, J, 72); memcpy(&h.I0, J, 72); Iinv = inverse(I); h.mass = m; com = c;
    if (!first) { const V3 d = rot(c - was, q); x = x + d; v = v + cross(wW, d); }
    double mx[3] = {1e-6, 1e-6, 1e-6}; h.hArea = 0;
    for (int i = 0; i < A.np; i++) { const Part& p = A.P[i]; if (p.alive) for (int k = p.s0; k < p.s1; k++) { Surf& s = A.S[k]; h.hArea += s.area * ab(s.ny); V3 t = cross(V(s, p) - c, V(s, n)); const double tn = len(t); if (tn < 0.05 || s.fixed || s.flap) { s.mixPitch = s.mixRoll = s.mixYaw = 0; continue; }
      t = t * (1 / tn); s.mixPitch = t.x; s.mixYaw = -t.y; s.mixRoll = -t.z; for (int j = 0; j < 3; j++) mx[j] = hi(mx[j], ab((&s.mixPitch)[j])); } }
    for (int k = 0; k < A.ns; k++) for (int j = 0; j < 3; j++) { double& e = (&A.S[k].mixPitch)[j]; e /= mx[j]; if (ab(e) < 0.12) e = 0; }
    h.authPitch = mx[0] > 0.01; h.authRoll = mx[1] > 0.01; h.authYaw = mx[2] > 0.01;
  }
  // ---- damage and break-up
  // what the parts still on let it do -> how many are on
  int able() { int n = 0; h.hasRCS = h.hasEngine = 0; for (int i = 0; i < A.np; i++) { const Part& p = A.P[i]; if (!p.alive) continue; n++; if (p.eng >= 0) { h.hasEngine = 1; if (A.En[(int)p.eng].type == E_ROCKET) h.hasRCS = 1; } if (p.rcs) h.hasRCS = 1; } return n; }
  // parts L in one piece as they come off: its middle, how it flies and tumbles, its mass, whether it burns, its hull's points about its middle (BITS) and how far they reach
  void piece(Ev& e, const i32* L, int n, bool wreck) {
    double m = 0, burn = 0, air = 0, leak = 0; V3 c = {0, 0, 0}; const int b0 = FL.nBits; const V3 down = {0, -1, 0};
    for (int k = 0; k < n; k++) { const Part& p = A.P[L[k]]; m += p.mass; c = c + at(V(p, c)) * p.mass; for (int i = p.h0; i < p.h1; i++) bit(at(A.H[i])); for (int i = p.w0; i < p.w1; i++) { const Wheel& w = A.Wh[i]; bit(at(V(w, t) + down * (w.len + w.r))); bit(at(V(w, t))); }
      air += p.air * (1 - p.soak); if (p.leak > 0) leak = hi(leak, p.leak); if (p.eng >= 0) { const Eng& g = A.En[(int)p.eng]; if (g.spoolT > 0.2 || wreck) burn = hi(burn, g.type == E_JET || g.type == E_ROCKET ? 1 : 0.6); } }
    c = c * (1 / m); if (FL.nBits == b0) bit(c); for (int i = b0; i < FL.nBits; i++) FL.BITS[i] = FL.BITS[i] - c;
    const double r[6] = {rnd(), rnd(), rnd(), rnd(), rnd(), rnd()}; put(e.a + 24, c); put(e.a + 27, cross(wW, c - x) + v + V3{(r[0] - 0.5) * 3, r[1] * 2, (r[2] - 0.5) * 3}); put(e.a + 30, wW + V3{(r[3] - 0.5) * 4, (r[4] - 0.5) * 4, (r[5] - 0.5) * 4});
    e.a[33] = m; e.a[34] = wreck ? burn : burn * 0.5; e.a[35] = b0; e.a[36] = FL.nBits - b0; double far = 0.5; for (int i = b0; i < FL.nBits; i++) far = hi(far, len(FL.BITS[i])); e.a[37] = far; e.a[38] = air; e.a[39] = leak;
  }
  void detach(const i32* L, int n, int why) {
    Ev& e = ev(V_DETACH, n ? L[0] : -1); e.a[0] = why; e.a[1] = FL.nOff; int m = 0; for (int k = 0; k < n && FL.nOff < 4096; k++) if (A.P[L[k]].alive) { A.P[L[k]].alive = 0; FL.OFF[FL.nOff++] = L[k]; m++; }
    if (!m) { if (&e != &FL.NOWHERE) FL.nEv--; return; } e.a[2] = m; put(e.a + 3, x); e.a[6] = q.x; e.a[7] = q.y; e.a[8] = q.z; e.a[9] = q.w; put(e.a + 10, v); put(e.a + 13, wW); put(e.a + 16, com); memcpy(e.a + 19, &FL.CAUSE, 40); piece(e, FL.OFF + (int)e.a[1], m, why == Y_WRECK); h.sLost += m;
    const int left = able(); boxed = false; if (!left) { h.dead = 1; return; } balance(false); if (h.mass < h.initialMass * 0.35 || !A.P[0].alive) h.wrecked = 1;
  }
  void breakPart(int i, int why) {
    if (!A.P[i].alive) return; i32* L = (i32*)__builtin_alloca(A.np * 4 + 4); int n = 0;
    if (A.P[i].core) { h.wrecked = 1; for (int k = 0; k < A.np; k++) if (A.P[k].alive) { L[0] = k; detach(L, 1, Y_WRECK); } Ev& e = ev(V_WRECK); put(e.a, x); e.a[3] = len(v); h.dead = 1; return; }
    L[n++] = i; for (int k = 0; k < n; k++) for (int j = 0; j < A.np; j++) if (A.P[j].parent == L[k]) { bool in = false; for (int z = 0; z < n; z++) in |= L[z] == j; if (!in) L[n++] = j; } detach(L, n, why);
  }
  void damage(int i, double amount) { Part& p = A.P[i]; if (!p.alive) return; p.dmg += amount; if (!p.scorched && p.dmg > p.hp * 0.55) { p.scorched = 1; ev(V_SCORCH, i); } if (p.dmg >= p.hp) breakPart(i, Y_IMPACT); }

  // ---- steering
  double tyres() const { double g = 0; for (int k = 0; k < A.nw; k++) g = hi(g, A.Wh[k].grip); return g; } // (its best wheel's)
  double steerAngle(int k = -1) const {
    const Wheel* W = k >= 0 ? A.Wh + k : 0; if (!h.isCar) return -(W && W->tz > com.z ? -1 : 1) * h.yaw * 0.55 * clampd(1 - h.airspeed / 45, 0.15, 1); if (h.isBike) return h.bSteer;
    const double s = h.hasStunt ? len(v) : hyp2(v.x, v.z), L = h.wheelbase, tG = h.hasD ? hi(h.turnG, tyres() * 0.85) : 0, turn = h.hasD ? (h.antiRoll >= 1 ? tG * GR : lo(tG * GR, h.rollG / (1 - h.antiRoll) * 0.8)) : h.cornerG;
    /* (on a banked turn or a wall it can turn tighter than its tyres alone would let it: by how far it leans to one side. Over the top of a loop it leans to neither) */
    const double cg = turn + (h.hasStunt ? GR * ftan(lo(1.3, fasin(ab(cl1(rot({1, 0, 0}, q).y))))) : 0), th = -cmd() * lo(0.6, jatan(L * cg / hi(1, s * s))); if (!W || !W->hasL) return th; const double sn = fsin(th); return jatan((W->L * sn) / (L * fcos(th) + W->xo * sn));
  }
  void carAssist(V3& T) {
    if (h.yawHelp == 0) return; int n = 0; for (int i = 0; i < A.np; i++) if (A.P[i].alive) for (int k = A.P[i].w0; k < A.P[i].w1; k++) n += A.Wh[k].contact != 0; if (n < 2) return;
    const double vg = h.groundSpeed; const V3 vB = rot(v, inv(q)); double want = vg * ftan(steerAngle()) / h.wheelbase, k = 6 * h.yawHelp; const double beta = jatan2(vB.x, hi(1, ab(vB.z))) * (vg == 0 ? 1 : sgn(vg));
    if (h.hand > 0 && h.drift > 0 && ab(vg) > 5) { want *= 1.8; k *= 0.35; } double acc = clampd(want - w.y, -3, 3) * k; const double over = ab(beta) - h.driftMax;
    if (over > 0 && h.driftMax > 0 && ab(vg) > 3) acc += -sgn(beta) * lo(1, over * 5) * (12 + 4 * hi(0, sgn(beta) * w.y)); T = T + ap(I, {0, acc, 0});
  }

  // ---- rockets: the stick moves the nose across the screen
  void rocketControls(double dt) {
    const V3 fwd = rot({0, 0, -1}, q); double want = 1;
    if (!h.rocketPure) { if (h.onGround) want = fwd.y > 0.6; else { if (h.liftS != h.liftS) h.liftS = 1; h.liftS += (ab(h.liftRatio) - h.liftS) * lo(1, dt / 0.6); want = hi(smooth(0.5, 0.8, fwd.y), h.rocketBurn ? 1 - smooth(0.55, 0.9, h.liftS) : 0); } }
    h.rocketK += (want - h.rocketK) * lo(1, dt / 0.5); if (!h.rocketPure && ab(want - (h.rocketMode ? 1 : 0)) > 0.7) { h.rocketMode = want > 0.5; ev(h.rocketMode ? V_ROCKETSTEER : V_PLANESTEER); }
    const double k = h.rocketK; if (k < 0.002) return; const Qt vq = {h.viewx, h.viewy, h.viewz, h.vieww}; const V3 cR = rot({1, 0, 0}, vq), cU = rot({0, 1, 0}, vq);
    V3 a = cR + fwd * -dot(fwd, cR) + cross(fwd, cU); if (dot(a, a) < 0.04) a = cR + fwd * -dot(fwd, cR); if (dot(a, a) < 1e-4) a = rot({1, 0, 0}, q); a = unit(a);
    const V3 b = cross(a, fwd), d = a * h.roll + b * h.pitch; V3 t = rot(cross(fwd, d), inv(q)); if (dot(t, t) > 1) t = unit(t); h.cePitch = mix(h.pitch, t.x, k); h.ceYaw = mix(h.yaw, -t.y, k); h.ceRoll = mix(h.roll, h.yaw, k);
    // the attitude held once the stick is let go
    Qt& hq = *(Qt*)&h.holdx; const bool stick = hi(hi(ab(h.cePitch), ab(h.ceYaw)), ab(h.ceRoll)) > 0.04; if (h.assist <= 0 || h.onGround || k < 0.5 || h.rocketAuth < 0.05) { hq = q; h.rocketHolding = 0; return; }
    if (stick || !h.rocketHolding) { const V3 l = w * (1 / (h.rocketGain ? h.rocketGain : 6)); const double n = len(l); hq = q; if (n > 1e-6) hq = mul(hq, turnAbout(l * (1 / n), lo(n, 0.35))); h.rocketHolding = !stick; }
  }
  void rocketAssist(V3& F, V3& T, double Vt, double air, V3 vA, V3 Ta) {
    const double k = h.rocketK, sf = clampd((Vt - 6) / 22, 0, 1) * air;
    if (h.assist > 0) {
      const double auth = hi(sf, h.rocketBurn ? 1 : 0) * k, rate = 0.45 + 0.25 * h.assist, gain = h.rocketGain = 6 * (0.5 + 0.5 * h.assist); h.rocketAuth = auth; V3 d = {h.cePitch * rate, -h.ceYaw * rate, -h.ceRoll * 1.6};
      if (h.rocketHolding) { const Qt e = mul(inv(q), *(Qt*)&h.holdx); const double s = (e.w < 0 ? -2 : 2) * gain * 0.25; d = {e.x * s, e.y * s, e.z * s}; }
      T = T + ap(I, (d - w) * (gain * auth)) + Ta * (-h.aeroTorque * auth); if (h.sideslipKill > 0) { const double kill = h.mass * h.sideslipKill * sf * k * 0.6; F.x -= vA.x * kill; F.y -= vA.y * kill; }
    } else if (h.rocketBurn) { double tv = 0; for (int i = 0; i < A.ne; i++) { const Eng& e = A.En[i]; if (e.type == E_ROCKET && A.P[(int)e.part].alive) tv += e.thrustNow * hi(1, ab(e.pz - com.z)) * 0.09; } T.x += h.cePitch * tv * k; T.y -= h.ceYaw * tv * k; T.z -= h.ceRoll * lo(tv * 0.2, I.m[8] * 1.2) * k; }
  }

  // ---- helicopters
  void rotors(double dt, double rho, V3& F, V3& T) {
    const double run = h.throttle > 0.02 || !h.onGround ? 1 : 0; double maxT = 0; int nM = 0, nT = 0;
    for (int i = 0; i < A.ne; i++) { Eng& e = A.En[i]; const Part& p = A.P[(int)e.part]; if (!p.alive) continue; if (e.type == E_TAIL) nT++; if (e.type != E_ROTOR) continue; nM++; e.spoolT = run; e.health = (1 - clampd(p.dmg / p.hp, 0, 1) * 0.7) * (p.dmg > p.hp * 0.75 ? 0.3 : 1); maxT += e.thrust * e.spoolT * e.health * (rho / 1.225); }
    double total = maxT * h.throttle; if (h.assist > 0) total = h.throttle < 0.02 && h.onGround ? 0 : h.mass * (GR + 1.6 * ((h.throttle - 0.5) * 2 * 7 - v.y)) / hi(0.5, rot(UP, q).y);
    total = clampd(total, 0, maxT); h.collective = maxT > 0 ? total / maxT : 0; double twist = 0, spool = 0, mast = 0;
    for (int i = 0; i < A.ne; i++) { Eng& e = A.En[i]; if (e.type != E_ROTOR || !A.P[(int)e.part].alive) continue; const double th = total * (maxT > 0 ? e.thrust * e.spoolT * e.health * (rho / 1.225) / maxT : 0); e.thrustNow = th; e.rpm = mix(e.idleRpm, e.maxRpm, e.spoolT * (0.75 + 0.25 * h.collective));
      V3 f = V(e, d); f.z += h.cePitch * 0.1; f.x += h.ceRoll * 0.1; f = unit(f) * th; F = F + f; T = T + cross(V(e, p) - com, f) * h.thrustTorque; twist += th * 0.05 * e.spinDir; T = T + V(e, d) * (-th * 0.05 * e.spinDir); spool = hi(spool, e.spoolT); mast += ab(e.dy); }
    for (int i = 0; i < A.ne; i++) { Eng& e = A.En[i]; if (e.type == E_TAIL && A.P[(int)e.part].alive) { e.spoolT = spool; e.rpm = mix(e.idleRpm, e.maxRpm, spool); } } h.tailOK = nT > 0 && spool > 0.3; if (h.tailOK) T.y += twist * mast / hi(1, nM);
  }
  void heliAssist(V3& F, V3& T, double fwdSpeed) {
    const double a = h.assist, pitch = fasin(cl1(rot({0, 0, -1}, q).y)), bank = fasin(cl1(rot({1, 0, 0}, q).y)), kp = 7 * a, kd = 4 * a + 1.2; V3 e = {kp * (h.cePitch * 0.35 - pitch) - kd * w.x, 0, kp * (-h.ceRoll * 0.4 - bank) - kd * w.z};
    if (h.tailOK) e.y = 4 * (-h.ceYaw * 1.2 - (a > 0 ? h.ceRoll * clampd(fwdSpeed / 15, 0, 1) * 0.8 * a : 0) - w.y); T = T + ap(I, e); if (a > 0 && ab(h.cePitch) < 0.1 && ab(h.ceRoll) < 0.1 && !h.onGround) F = F + rot(V3{-v.x, 0, -v.z} * (h.mass * 0.8 * a), inv(q));
  }

  // ---- the air on every strip and body (the wind tunnel's too: probe, 10 numbers a strip: a, aEff, stalled, L, cl, cd, Vs, F)
  double maxAlpha, totalLift;
  void aero(V3 vA, double Vt, double rho, double mach, double pitchCmd, V3& F, V3& T, double* probe) {
    const double wave = 1 + waveDrag(mach) * h.waveMult, maxDefl = 0.38 * lo(1, 60000 / hi(1, 0.5 * rho * Vt * Vt)); double scale = h.liftMult; if (h.minArea && h.hArea < h.minArea) scale *= lo(8, h.minArea / hi(0.6, h.hArea)); maxAlpha = totalLift = 0;
    for (int i = 0; i < A.np; i++) {
      Part& p = A.P[i]; if (!p.alive) continue; double lift = 0;
      for (int k = p.s0; k < p.s1; k++) {
        Surf& s = A.S[k]; const double dF = s.flap && p.flaps > 0 ? h.flapDefl : 0; s.defl = cl1(pitchCmd * s.mixPitch + h.ceRoll * s.mixRoll + h.ceYaw * s.mixYaw) * maxDefl + dF; const V3 r = V(s, p) - com, n = V(s, n); V3 vp = cross(w, r) + vA; vp = vp + V(s, s) * -dot(vp, V(s, s));
        const double V2 = dot(vp, vp); if (V2 < 0.5) { s.load = 0; continue; } const double Vs = sq(V2), a = jatan2(-dot(vp, n), dot(vp, V(s, f))), aa = ab(a), a0 = s.delta ? 0.5 : 0.27, clA = (2 * PI * s.ar) / (s.ar + 2), ae = a + (aa < 1.2 ? 0.55 * s.defl : 0), aeA = ab(ae); double cl;
        if (aeA < a0) cl = clA * ae + s.cl0 * fcos(a);
        else { const double cM = clA * a0 * sgn(ae) + s.cl0 * 0.5, fp = 1.1 * fsin(2 * ae), t = clampd((aeA - a0) / 0.35, 0, 1), post = cM * (1 - 0.4 * h.stallSharp); cl = h.stallSharp > 0 ? mix(mix(cM, post, lo(1, (aeA - a0) * 20)), fp, t * h.stallSharp) : aeA > PI / 2 ? fp : cM; }
        const double sa = fsin(a), cd = 0.012 * wave + (cl * cl) / (PI * 0.8 * s.ar) + 1.2 * (sa * sa) * (aeA > a0 ? 1 : 0.3) + ab(dF) * 0.08, qd = 0.5 * rho * V2 * s.area; const V3 vh = vp * (1 / Vs), ld = unit(n + vh * -dot(n, vh)); const double L = qd * cl * scale; const V3 f = ld * L + vh * (-qd * cd * h.dragMult);
        s.load = L; lift += L; F = F + f; T = T + cross(r, f); if (ab(n.y) > 0.6 && !s.ctrl) maxAlpha = hi(maxAlpha, aa < 1.5 ? aeA : 0); totalLift += L * ab(n.y); if (probe) { double* o = probe + k * 10; o[0] = a; o[1] = ae; o[2] = aeA > a0; o[3] = L; o[4] = cl; o[5] = cd; o[6] = Vs; put(o + 7, f); }
      }
      p.lift = lift;
      if (p.hasDrag) { const V3 r = V(p, c) - com, u = cross(w, r) + vA; const double k = -0.5 * rho * h.dragMult * wave; const V3 f = {k * p.ax * u.x * ab(u.x), k * p.ay * u.y * ab(u.y), k * p.az * u.z * ab(u.z) * (p.gear && p.retract && h.gearT < 0.05 ? 0.05 : 1)}; F = F + f; T = T + cross(r, f); }
    }
  }

  // ---- bikes: the rider
  struct Pivot { double Ieff, grav; };
  Pivot pivot(int k, V3 fwd) const { const Wheel& W = A.Wh[k]; V3 p = at(V(W, t)) + rot({0, -1, 0}, q) * (W.len - W.comp); p.y -= W.r; const V3 a = x - p; return {I.m[0] + h.mass * dot(a, a), h.mass * GR * dot(a, unit(V3{fwd.x, 0, fwd.z}))}; }
  void bikeAssist(V3& F, V3& T, double dt) {
    const double LOCK = 0.55, WHEELIE = 0.42, STOPPIE = -0.28, LOOP = 0.62, m = h.mass; const V3 fwd = rot({0, 0, -1}, q), right = rot({1, 0, 0}, q), su = V(h, stunt); const bool st = h.hasStunt; const Wheel &fw = A.Wh[(int)h.bFront], &rw = A.Wh[(int)h.bRear]; const Qt qi = inv(q);
    const double lean = -fasin(cl1(st ? dot(right, su) : right.y)), tip = -w.z, vg = h.groundSpeed, spd = ab(vg), s = cl1(cmd()); const bool fc = fw.contact, rc = rw.contact, ground = fc || rc;
    const double leanRate = st && ground && ab(lean - h.bLean) < 0.05 ? clampd((lean - h.bLean) / hi(dt, 1e-4), tip - 1.5, tip + 1.5) : tip; h.bLean = lean; // (how fast it leans over, against what it stands on: round a slanted loop it rolls all the time and never leans)
    const double roll = smooth(1.2, 7, spd) * (vg > 0 ? 1 : 0), skid = h.bSkid = ground && rc && h.hand > 0.5 && vg > 2 ? smooth(2, 5, vg) : 0; 
    const double press = st ? clampd(ab(h.g), 0.5, 3) : 1, down = st ? unit(right + su * -dot(right, su)).y : 0; // (on a built surface: how hard it is pressed on it, in weights; how much of gravity pulls it to its right)
    const double trim = jatan(down / press) * hi(0, 1 - 3 * ab(s)); // (hands off, its rider leans against a slope across: it goes straight on)
    h.bLeanT += clampd((s * h.bLeanMax * h.bLeanK * (1 - 0.5 * skid) + trim) * roll - h.bLeanT, -2.6 * dt, 2.6 * dt); const bool fallen = ab(lean) > 1.15; double dg;
    if (!ground || fallen) dg = s * LOCK * 0.3;
    else {
      const double v2 = hi(1, vg * vg), L = h.bL, hold = jatan(L * (GR * ftan(clampd(lean, -1.2, 1.2)) * press - GR * down) / v2) /* (on a wall: pressed harder on it than its weight, its tyres turn it so much harder, and what is left of gravity along it turns it too) */, fix = (L * (14 * (lean - h.bLeanT) + 4 * leanRate)) / v2; dg = clampd(roll * (hold + fix) + (1 - roll) * s * LOCK, -LOCK, LOCK);
      const V3 t = cross(w, V(rw, t) - com) + rot(v, qi); const double slide = sgn(t.x) * hi(0, ab(t.x) - 0.2); if (vg > 3) dg = clampd(dg + 0.8 * (1 - 0.75 * skid) * jatan2(slide, hi(1, -t.z)), -LOCK, LOCK); if (skid) dg += (s * 0.12 - dg) * skid * lo(1, ab(s) * 3);
    }
    h.bSteer += (-jatan(ftan(dg) / hi(0.35, fcos(lean))) - h.bSteer) * lo(1, dt * 30); const double bal = hi(h.bBal, 1 - smooth(1.5, 3, spd)), Ix = I.m[0], Iz = I.m[8]; const At g0 = envGround(x.x, x.z, INF); const double hh = clampd(x.y - g0.h, 0.3, 2);
    if (ground && !fallen) { const double over = hi(0, ab(lean) - h.bLeanMax - 0.08) * sgn(lean); T.z -= ((30 * (h.bLeanT - lean) - 10 * leanRate) * bal - 40 * over - (over ? 6 * leanRate : 0)) * (Iz + m * hh * hh); } else if (!ground) T.z -= (9 * (0 - lean) - 4 * leanRate) * h.bAir * Iz;
    const double pitch = fasin(cl1(fwd.y)); double slope = 0; if (ground) { const V3 n = st ? su : g0.n, t = fwd + n * -dot(fwd, n); if (dot(t, t) > 1e-6) slope = fasin(cl1(unit(t).y)); } const double rel = h.bPitch = pitch - slope; h.bTrick = 0;
    if (ground && !fallen) {
      if (h.bTricks && ab(lean) < 0.35) {
        const bool straight = ab(lean) < 0.2 && ab(s) < 0.4; if (h.throttle < 0.5) h.bWheelieT = 0; const bool wW_ = h.throttle > 0.85 && vg > 1 && vg < 20 && rc && straight && h.bWheelieT < 2.5, wS = h.rev > 0.95 && vg > 4 && fc && !wW_ && straight; if (wW_ || (h.bWheelieT > 0 && h.throttle >= 0.5)) h.bWheelieT += dt;
        if (wW_) { const Pivot P = pivot(h.bRear, fwd); T.x += P.Ieff * (20 * (WHEELIE * clampd((h.throttle - 0.85) / 0.12, 0, 1) - rel) - 6 * w.x) + (fc ? 0 : P.grav * 0.5); h.bTrick = 1; }
        else if (wS) { const double tgt = STOPPIE * clampd((h.rev - 0.95) / 0.04, 0, 1); T.x += pivot(h.bFront, fwd).Ieff * (8 * (tgt - rel) - 4 * w.x); h.bTrick = 2; h.bStoppieT = tgt; }
      }
      if (!h.bTrick && !fc && rc && rel > 0.02) T.x += pivot(h.bRear, fwd).Ieff * 5 * (-lo(1.2, 2.5 * rel) - w.x); else if (!h.bTrick && fc && !rc && rel < -0.02) T.x += pivot(h.bFront, fwd).Ieff * 5 * (lo(1.2, -2.5 * rel) - w.x);
      if (rel > LOOP && w.x > -1) T.x -= pivot(h.bRear, fwd).Ieff * (40 * (rel - LOOP) + 8 * hi(0, w.x)); if (rel < -LOOP * 0.7 && w.x < 1) T.x += pivot(h.bFront, fwd).Ieff * (40 * (-LOOP * 0.7 - rel) + 8 * hi(0, -w.x));
    }
    if (rc && !fc && h.driveF > 0) { const double lim = h.bTrick == 1 ? WHEELIE - 0.04 : 0.05; if (rel > lim) h.driveF *= clampd(1 - (rel - lim) * 12 - hi(0, w.x) * 0.8, 0.05, 1); }
    const double dv = ((h.bVg == h.bVg ? h.bVg : vg) - vg) / hi(dt, 1e-3); h.bVg = vg; h.bDec += (clampd(dv, 0, 12) - h.bDec) * lo(1, dt * 10); h.bAcc += (clampd(-dv, 0, 12) - h.bAcc) * lo(1, dt * 10); const bool up = ground && !fallen, whl = h.bTrick == 1;
    const double brace = up && vg > 1.5 ? clampd(hi(h.svcBrake, h.hand > 0.5 ? 0.5 : 0), 0, 1) : 0, lunge = up && rc && !whl && h.throttle > 0.6 && vg > -0.5 ? clampd((h.bAcc - 1.5) / 3, 0, 1) : 0; h.bShift += ((brace ? brace : whl ? 0.5 : -lunge) - h.bShift) * lo(1, dt * 6);
    if (h.bShift > 0.01 && fc && !whl) T.x += 70 * (GR * 0.12 + h.bDec * 0.05) * h.bShift; else if (h.bShift < -0.01 && rc && !whl) T.x += 70 * GR * 0.08 * h.bShift;
    if (h.svcBrake > 0 && fc) { if (h.bTrick == 2) { if (rel < h.bStoppieT) h.svcBrake *= clampd(1 - (h.bStoppieT - rel) * 8 + lo(0, w.x) * 0.5, 0.25, 1); } else h.svcBrake *= rc ? 1 - 0.5 * clampd((0.03 - rw.comp) / 0.025, 0, 1) : clampd(0.4 + rel * 3, 0.05, 0.4); }
    h.bWheelie = !fc && rc ? rel : 0; h.bStoppie = fc && !rc ? -rel : 0;
    if (up) { double want = -vg * ftan(dg) / h.bL; if (skid) { const V3 p = rot(v, qi); want += (-4 * (s * 0.6 - jatan2(-p.x, hi(0.5, -p.z))) - want) * skid; } const V3 ww = rot(w, q); const double k = (fc && rc ? h.bYaw : 30) * I.m[4] * ((st ? dot(ww, su) : ww.y) - want); T = T + rot(st ? su * -k : V3{0, -k, 0}, qi); }
    if (!ground) { T.x += (6 * (clampd(jatan2(v.y, hi(1, hyp2(v.x, v.z))) * 0.3, -0.15, 0.15) + 0.04 - pitch) - 3 * w.x) * Ix * h.bAir; T.y -= 2 * w.y * I.m[4] * h.bAir; }
    h.bTuck = smooth(16, 30, spd) * (h.throttle > 0.3 ? 1 : 0.6); if (h.reversing && h.driveF < 0) h.driveF *= 0.35 * clampd(1 - hi(0, -vg) / 2.2, 0, 1); const double az = rot(v, qi).z; F.z -= 0.5 * h.rho * h.bCdA * (1 - 0.25 * h.bTuck) * az * ab(az);
  }

  // ---- boats: the water
  double wave(double X, double Z) const { return h.oWave ? h.oWave * (0.62 * fsin(0.19 * X + 0.12 * Z - 1.25 * h.oT) + 0.38 * fsin(-0.09 * X + 0.23 * Z - 1.6 * h.oT + 1.3)) : 0; }
  void boatFrame(double dt) { h.oT += dt; if (h.swamped) return; for (int k = 0; k < A.nc; k++) { Col& c = A.C[k]; if (!A.P[(int)c.part].alive) { c.wl = NONE_H; continue; } const V3 p = at(V(c, b)); c.wx = p.x; c.wz = p.z; const At g = envGround(p.x, p.z, p.y); c.wl = g.type == T_WATER ? g.h : NONE_H; } }
  double waterAt(V3 p) const { double best = NONE_H, bd = INF; for (int k = 0; k < A.nc; k++) { const Col& c = A.C[k]; if (c.wl != c.wl) continue; const double dx = c.wx - p.x, dz = c.wz - p.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = c.wl; } } return best + wave(p.x, p.z); }
  // a hull that has been knocked about lets water in, the faster the worse it is; the water runs to its low end, and it goes down by that end. Once what is left dry can't carry it, it is swamped: from
  // then on it is in the water like anything else (swim)
  double dryOf(const Col& c, V3 at_) const { const double s = A.P[(int)c.part].soak; return s > 0 ? 1 - lo(1, s * clampd(1 + 1.5 * (x.y - at_.y) / hi(1, h.oL), 0.5, 1.5)) : 1; }
  void takesOn(double dt) {
    if (h.swamped) return; bool lost = false; for (int k = 0; k < A.nc; k++) lost |= !A.P[(int)A.C[k].part].alive; double left = 0; bool wet = false;
    for (int i = 0; i < A.np; i++) { Part& p = A.P[i]; if (!p.alive || !p.hold || h.oWet < 0.02) continue; const double hurt_ = p.dmg / p.hp; if (hurt_ > 0.15 || lost) p.soak = lo(1, p.soak + dt / p.hold * (0.4 + 1.6 * lo(1, hurt_))); wet |= p.soak > 0; }
    if (!wet) return; for (int k = 0; k < A.nc; k++) { const Col& c = A.C[k]; const Part& p = A.P[(int)c.part]; if (p.alive) left += c.dA * c.h * (1 - p.soak); } if (left * RHO_W < h.mass * 1.05) { h.swamped = 1; h.oWet = 0; for (int k = 0; k < A.nc; k++) A.C[k].wl = NONE_H; }
  }
  static double bump(double x, double c, double w) { const double t = (x - c) / w; return fexp(-(t * t)); }
  void boatForces(V3& F, V3& T, double dt) {
    const double m = h.mass; const Qt qi = inv(q); V3 Fw = {0, 0, 0}, Tw = {0, 0, 0}, Tt = {0, 0, 0}; const V3 xb = rot({1, 0, 0}, q), zb = rot({0, 0, -1}, q), vb = rot(v, qi); const double u = -vb.z, vh = hyp2(v.x, v.z), Fn = vh / sq(GR * h.oL); double wetA = 0;
    auto add = [&](V3 f, V3 p) { Fw = Fw + f; Tw = Tw + cross(p - x, f); };
    for (int k = 0; k < A.nc; k++) {
      Col& c = A.C[k]; c.wet = c.sub = 0; if (c.wl != c.wl) continue; const V3 pb = at(V(c, b)), ax = rot(V(c, a), q); const double y0 = pb.y, y1 = pb.y + ax.y, wl = c.wl + wave(pb.x, pb.z), low = lo(y0, y1), span = ab(y1 - y0); if (wl <= low) continue;
      const double frac = span > 1e-3 ? clampd((wl - low) / span, 0, 1) : 1, sub = frac * c.h; c.sub = sub; c.wet = lo(1, sub / 0.08); V3 cb = y0 <= y1 ? pb + ax * (frac * 0.5) : pb + ax + ax * (-frac * 0.5); const V3 vp = velAt(cb - x); V3 f = {0, RHO_W * GR * (c.dA * sub) * dryOf(c, pb), 0}; f.y -= h.oCH * c.dA * c.wet * vp.y;
      if (c.hasN) { wetA += c.dA * c.wet; const V3 n = rot(V(c, n), q); const double un = dot(vp, n), area = c.dA / hi(0.3, ab(c.ny)); if (un > 0) f = f + n * (-0.5 * RHO_W * c.cp * un * len(vp) * area * c.wet); const double vz = dot(vp, zb); f = f + zb * (-0.5 * RHO_W * 0.0032 * area * c.wet * vz * ab(vz)); }
      const double vl = dot(vp, xb), As = sub * c.side * c.lat; add(f, cb); cb.y = x.y; add(xb * -(0.5 * RHO_W * As * vl * ab(vl) + RHO_W * As * 1.5 * vl), cb);
    }
    const double wet = h.oWet = h.oAwp ? wetA / h.oAwp : 0; h.oFn = Fn; h.oSpeed = u; h.groundSpeed = u;
    if (wet > 0.01) { const double P = h.oPlaning, fn = Fn / 0.5, hump = P * 0.13 * bump(Fn, 0.5, 0.22) + (1 - P) * 0.3 * smooth(0.22, 0.62, Fn) * (fn * fn); if (vh > 0.05) { const double k = m * GR * hump * lo(1, wet * 3) / vh; Fw.x -= v.x * k; Fw.z -= v.z * k; } Fw.x -= v.x * m * 0.06 * wet; Fw.z -= v.z * m * 0.06 * wet; Tw = Tw + xb * (m * GR * h.oL * 0.12 * P * bump(Fn, 0.6, 0.25) * lo(1, wet * 3) * (u == 0 ? 1 : sgn(u))); }
    const double s = cl1(h.yaw + h.roll), gas = h.throttle, rev = h.rev; h.oSteer += (s - h.oSteer) * lo(1, dt * 6); h.reversing = rev > 0.02 && rev >= gas && u < 0.8; const double c = rev > 0.02 && rev >= gas ? -rev * 0.55 : gas;
    for (int i = 0; i < A.ne; i++) {
      Eng& e = A.En[i]; if (e.type != E_MARINE) continue; const Part& p = A.P[(int)e.part]; if (!p.alive) { e.bite = 0; continue; } e.spoolT += (ab(c) - e.spoolT) * lo(1, dt / 0.35); e.steer = h.oSteer * e.steerMax; const V3 pa = at(V(e, pa)); const double wl = waterAt(pa); e.bite = wl == wl ? smooth(-0.08, 0.3, wl - pa.y) : 0;
      const double dmg = (1 - clampd(p.dmg / p.hp, 0, 1) * 0.7) * (p.dmg > p.hp * 0.75 ? 0.2 : 1), r = c >= 0 ? hi(0, u) / e.vmax : hi(0, -u) / 6, th = e.thrust * e.spoolT * sgn(c) * hi(0, 1 - r * r) * e.bite * dmg; e.thrustNow = ab(th); e.rpm = e.idleRpm + (e.maxRpm - e.idleRpm) * hi(e.spoolT * (e.bite > 0.3 ? 0.85 : 1), clampd(ab(u) / e.vmax, 0, 1) * 0.7);
      V3 f = V(e, fw); if (e.swivel) f = rot(f, turnAbout(UP, e.steer)); f = rot(f, q) * th; Fw = Fw + f; Tt = Tt + cross(at(V(e, ta)) - x, f);
      if (e.hasRud && e.bite > 0) add(xb * (-0.5 * RHO_W * e.rudderArea * (u * ab(u) + ab(th) / (RHO_W * 0.2)) * 1.3 * fsin(e.steer) * e.bite), at(V(e, ra)));
    }
    if (h.isCar && wet > 0.05 && !h.landWheels) { // (an amphibian's wheels paddle it along, and steer it a little)
      const double r = u >= 0 ? u / 3.5 : -u / (3.5 * 0.6), push = clampd(h.driveF * 0.22 * (h.driveF >= 0 ? hi(0, 1 - r * r) : 1), -m * GR * 0.1, m * GR * 0.1) * lo(1, wet * 3); Fw = Fw + zb * push;
      for (int i = 0; i < A.np; i++) { const Part& p = A.P[i]; if (p.alive && p.gear) for (int k = p.w0; k < p.w1; k++) { const Wheel& W = A.Wh[k]; if (!W.steer) continue; const V3 a = at(V(W, t)); const double wl = waterAt(a); if (wl != wl || a.y - W.len > wl) continue; add(xb * (0.5 * RHO_W * 0.25 * (u * ab(u) + ab(push) / (RHO_W * 0.3)) * fsin(0.5 * s)), a); } }
    }
    const double R = h.assist; V3 Tb = rot(Tt, qi); if (R > 0) Tb.x = lo(Tb.x, I.m[0] * (2.5 - 1.5 * R)); F = F + rot(Fw, qi); T = T + rot(Tw, qi) + Tb; const double pitch = fasin(cl1(zb.y)); if (R > 0 && pitch > 0.22 && rot(UP, q).y > 0) T.x -= I.m[0] * (25 * (pitch - 0.22) + 4 * hi(0, w.x)) * R; if (wet < 0.01) return;
    const double wk = lo(1, wet * 3); T.x -= I.m[0] * w.x * 1.2 * wk; T.y -= I.m[4] * w.y * 0.9 * wk; T.z -= I.m[8] * w.z * 1.0 * wk;
    if (R > 0) { T.y += I.m[4] * 3.2 * R * wk * (-s * h.oTurn * smooth(0.4, 4, ab(u)) * (u < -0.3 ? -1 : 1) - w.y); if (pitch < -0.1) T.x += I.m[0] * 12 * (-0.1 - pitch) * R * wk; F.x -= vb.x * m * 1.1 * R * wk; }
    T.z += I.m[8] * (5 * (clampd(jatan(hi(0, u) * w.y / GR) * h.oBank * 2, -0.45, 0.45) - fasin(cl1(xb.y))) - 2.2 * w.z) * (R > 0 ? 0.5 + 0.5 * R : 0.3) * wk; h.oTrim = pitch;
  }
  bool settle() { // (afloat, level at its waterline; false: no water under it)
    struct L { double y0, y1, v; }; L* l = (L*)__builtin_alloca(A.nc * sizeof(L) + 8); int n = 0; double wl = -INF; for (int k = 0; k < A.nc; k++) { const Col& c = A.C[k]; if (!A.P[(int)c.part].alive) continue; const V3 p = at(V(c, b)); const At g = envGround(p.x, p.z, INF); if (g.type != T_WATER) continue; wl = hi(wl, g.h); const double a = rot(V(c, a), q).y; l[n++] = {p.y - x.y, p.y - x.y + a, c.dA * c.h}; }
    if (!n) return false; const double need = h.mass / RHO_W; double a = wl - 30, z = wl + 30; for (int k = 0; k < 50; k++) { const double m = (a + z) / 2; double s = 0; for (int i = 0; i < n; i++) { const double b = lo(l[i].y0, l[i].y1) + m, t = hi(l[i].y0, l[i].y1) + m; s += l[i].v * clampd((wl - b) / hi(1e-4, t - b), 0, 1); } if (s > need) a = m; else z = m; }
    x.y = (a + z) / 2; v = w = wW = {0, 0, 0}; for (int k = 0; k < A.nc; k++) A.C[k].wl = NONE_H; boatFrame(0); return true;
  }

  // ---- in the water: whatever has no boat's hull (made.h: what each part holds of air, and how long it takes to fill)
  //  - each part is pushed up by what of it is under: its air, less what has run in, and its own metal. So it floats by its parts: tyres and tanks last, an open frame goes at once
  //  - it is slowed by its faces, the way each meets the water; that is what lets a flat belly come down on it and a nose dig in
  //  - its engines stop once all of it is under
  // whether it lets water in: badly hurt somewhere, or something has come off it. (Whole, a plane's body and wings are tight, and it floats for good; a car's doors aren't)
  bool holed() const { for (int i = 0; i < A.np; i++) if (!A.P[i].alive || A.P[i].dmg > A.P[i].hp * 0.15) return true; return false; }
  bool slow() const { return len(v) < (h.sWet > 0.05 ? 3 : 1.5); } // (slow enough to get out of)
  static constexpr double SKIM = 0.05; // (a tyre's lift on water, on its radius squared)
  bool hulled() const { if (!h.isBoat || h.swamped) return false; for (int k = 0; k < A.nc; k++) if (A.P[(int)A.C[k].part].alive) return true; return false; }
  // a frame's: how high the water is at each part (once in it, by its top: under it there may be a tunnel), and whether it's all under
  void sound() {
    h.sNear = !hulled() && x.y - h.radius < envTop(x.x, x.z) + 1; double top = -INF, wl = -INF; if (!h.sNear) { for (int i = 0; i < A.np; i++) A.P[i].wl = NONE_H; h.sWet = 0; return; }
    for (int i = 0; i < A.np; i++) {
      Part& p = A.P[i]; if (!p.alive) { p.wl = NONE_H; continue; } const V3 c = at(V(p, c)); const At g = envGround(c.x, c.z, p.wl == p.wl ? hi(c.y, p.wl + 0.3) : c.y); p.wl = g.type == T_WATER ? g.h : NONE_H; if (p.wl == p.wl) wl = hi(wl, p.wl);
      const V3 e = V(p, hi) - V(p, lo), r = {rot({1, 0, 0}, q).y, rot({0, 1, 0}, q).y, rot({0, 0, 1}, q).y}; top = hi(top, at((V(p, lo) + V(p, hi)) * 0.5).y + (ab(r.x) * e.x + ab(r.y) * e.y + ab(r.z) * e.z) * 0.5);
    }
    h.sTop = wl; if (wl > -INF && top < wl && !h.drowned) { h.drowned = 1; ev(V_DROWNED); }
  }
  void swim(double dt) {
    h.sWet = 0; if (!h.sNear) return; double under = 0, all = 0; const bool torn = h.isCar || holed(); const V3 ax[3] = {rot({1, 0, 0}, q), rot({0, 1, 0}, q), rot({0, 0, 1}, q)};
    for (int i = 0; i < A.np; i++) {
      Part& p = A.P[i]; p.sub = 0; if (!p.alive) continue; all += p.mass; if (p.wl != p.wl) continue; if (p.flt) { bool on = false; for (int k = p.w0; k < p.w1; k++) on |= A.Wh[k].contact != 0; if (on) continue; }
      const V3 a = V(p, lo), s = V(p, hi) - a; const int nx = s.x < 0.6 ? 1 : (int)clampd(__builtin_ceil(s.x / 2), 2, 4), nz = s.z < 0.6 ? 1 : (int)clampd(__builtin_ceil(s.z / 2), 2, 6); const V3 c = {s.x / nx, s.y, s.z / nz}; const double share = 1. / (nx * nz), up = (ab(ax[0].y) * c.x + ab(ax[1].y) * c.y + ab(ax[2].y) * c.z) / 2;
      const double room = p.mass / 3000 + p.air * (1 - p.soak), full = lo(1, (p.mass / 3000 + p.air) / hi(1e-6, s.x * s.y * s.z)), face[3] = {c.y * c.z, c.x * c.z, c.x * c.y}, C[3] = {0.6, 1, p.wing ? 0.03 : p.gear ? 0.3 : 0.12};
      for (int u = 0; u < nx; u++) for (int w_ = 0; w_ < nz; w_++) {
        V3 at_ = at(a + V3{(u + 0.5) * c.x, c.y / 2, (w_ + 0.5) * c.z}); const double f = clampd((p.wl - at_.y + up) / (2 * up), 0, 1); if (f <= 0) continue; p.sub += f * share; at_.y -= up * (1 - f); const V3 r = at_ - x; impulse(r, {0, RHO_W * GR * room * share * f * dt, 0});
        for (int k = 0; k < 3; k++) { if (k == 2 && p.gear && p.w1 > p.w0 && A.Wh[(int)p.w0].contact) continue; const double vn = dot(velAt(r), ax[k]), solid = p.wing && k == 1 ? 0.6 : k == 1 ? 0.7 : hi(0.25, full); impulse(r, ax[k] * -(vn * lo(0.5 * RHO_W * C[k] * face[k] * solid * f * (ab(vn) + 0.8) * dt, 0.4 / eff(r, ax[k])))); }
      }
      under += p.sub * p.mass; if (p.leak > 0 && (p.open || torn)) { const double was = p.soak; p.soak = lo(1, p.soak + dt * sq(p.sub) / p.leak * (p.dmg > p.hp * 0.55 ? 3 : 1)); h.sOut += (p.soak - was) * p.air; }
    }
    if (h.isCar && ab(h.driveF) > 1) { // (its driven wheels, off the bottom, paddle it along, no faster than 2.5 m/s, the way they point)
      int nD = 0; for (int i = 0; i < A.np; i++) if (A.P[i].alive && A.P[i].gear) for (int k = A.P[i].w0; k < A.P[i].w1; k++) nD += A.Wh[k].drive != 0;
      for (int i = 0; i < A.np; i++) { const Part& p = A.P[i]; if (p.alive && p.gear && p.sub > 0.1) for (int k = p.w0; k < p.w1; k++) { const Wheel& W = A.Wh[k]; if (W.contact || (!W.drive && !W.steer)) continue; const double a = W.steer ? steerAngle(k) * 1.6 : 0; V3 f = rot({-fsin(a), 0, -fcos(a)}, q); const V3 r = at(V(W, t) + V(W, d) * W.len) - x; const double u = dot(v, f) * sgn(h.driveF), push = clampd(h.driveF / hi(1, nD), -h.mass, h.mass) * 0.35 * hi(0, 1 - u / 2.5) * lo(1, p.sub * 2); if (u < 2.5) impulse(r, f * (push * dt)); } }
    }
    h.sWet = all > 0 ? under / all : 0; if (h.sWet > 0) wW = wW * (1 - 0.8 * h.sWet * dt);
  }
  // what stands under p, its water aside: the bottom, or the shore beside it. (steep: a quay or a bank it has come up against, not onto)
  At floor(At g, V3 p, double wl) const {
    if (g.built || !h.sNear) return g; if (wl != wl && h.sWet > 0.02) wl = h.sTop;
    if (wl == wl) { if (p.y < wl) g = envGround(p.x, p.z, wl + 0.3); if (g.type != T_WATER && g.h - p.y > 1) { V3 n = {x.x - p.x, 0, x.z - p.z}; const double l = len(n); if (l > 0.05) return {p.y + 0.05, n * (1 / l), g.type, 1, 0}; } } return g.type == T_WATER ? envBed(p.x, p.z, g.h) : g;
  }

  // ---- contacts
  struct Touch { bool hit; double pen, vn, vt; };
  Touch contact(V3 p, const At& g, double e, double mu) {
    const double pen = g.h - p.y; if (pen <= 0) return {}; const V3 n = g.n, r = p - x, vp = velAt(r); const double vn = dot(vp, n); Touch t = {true, pen, vn, 0};
    if (vn < 0) { const double j = (-(1 + e) * vn) / eff(r, n); impulse(r, n * j); const V3 v2 = velAt(r); V3 vt = v2 - n * dot(v2, n); t.vt = len(vt); if (t.vt > 1e-4) { vt = vt * (1 / t.vt); impulse(r, vt * -lo(mu * j, t.vt / eff(r, vt))); } } else t.vt = len(vp - n * vn); return t;
  }
  void contacts(double dt) {
    if (x.y - h.radius > envTop(x.x, x.z) + 2) { h.onGround = h.hasStunt = 0; for (int k = 0; k < A.nw; k++) A.Wh[k].contact = A.Wh[k].comp = 0; return; }
    const V3 down = rot({0, -1, 0}, q), v0 = v, w0 = wW; bool anyWheel = false, land = false; double maxPen = 0; int nW = 0, nDrive = 0, nStunt = 0, nHeld = 0; V3 held = {0, 1, 0}; for (int i = 0; i < A.np; i++) { const Part& p = A.P[i]; if (p.alive && p.gear && (h.gearT > 0.95 || !p.retract)) for (int k = p.w0; k < p.w1; k++) { nW++; nDrive += A.Wh[k].drive != 0; } }
    const double kB = (h.mass * GR) / (0.09 * hi(2, nW)), cB = 2 * sq(kB * h.mass / hi(2, nW)) * 0.6; V3 sN = {0, 0, 0}, push = {0, 0, 0}; double sPen = 0, rollM = 0; const V3 fwdC = rot({0, 0, -1}, q); (void)down;
    for (int i = 0; i < A.np; i++) {
      const Part& p = A.P[i]; if (!p.alive || !p.gear) continue; const bool usable = !p.retract || h.gearT > 0.95;
      for (int k = p.w0; k < p.w1; k++) {
        Wheel& W = A.Wh[k]; W.contact = 0; if (!usable) continue; double skim = INF; const V3 top = at(V(W, t)), dn = rot(V(W, d), q); const double L = W.len + W.r; At g = envUnder(top, dn, L); if (!W.flt && h.sNear && !g.built) { g = floor(g, top, p.wl); g.d = (top.y - g.h) / hi(0.35, -dot(dn, g.n)); if (g.n.y < 0.2) continue;
          if (g.d >= L && h.sTop > -INF && rot(UP, q).y > 0.3) { /* (off the bottom: fast enough, a tyre rides on the water, held up by no more than its speed gives) */ const double wl = p.wl == p.wl ? p.wl : h.sWet > 0 ? h.sTop : NONE_H, v2 = v.x * v.x + v.z * v.z; skim = 0.5 * RHO_W * v2 * SKIM * W.r * W.r; if (wl == wl && top.y > wl && skim * nW > 0.5 * h.mass * GR) { g = {wl, UP, T_WATER, 0, (top.y - wl) / hi(0.35, -dn.y)}; } else skim = INF; } }
        const bool water = g.type == T_WATER; if (water && !W.flt && skim == INF) continue;
        /* (what it would stand on is over the strut's own top: it has gone into a wall or a rail from the side, and is stopped by it there) */
        if (g.built && g.d < 0) if (const At s = envHull(x, top); s.built && top.y < s.h && -dot(dn, s.n) < 0.7) { contact(top, s, 0, s.type == T_RAIL ? 0.04 : 0.3); if (s.h - top.y > sPen) { sPen = s.h - top.y; push = s.n; } g = envUnder(top + s.n * (s.h - top.y + 0.02), dn, L); if (g.built && g.d < 0) continue; } // (and it stands on what is beside it)
        const double comp = L - g.d; W.comp = clampd(comp, 0, W.len * 0.6); if (comp <= 0) continue;
        W.contact = 1; anyWheel = true; if (!water) land = true; if (g.built) { sN = sN + g.n; nStunt++; } const V3 pt = top + dn * g.d, rr = pt - x, vp = velAt(rr); const double vn = dot(vp, g.n), limit = p.limit * h.gearMult * 1;
        if (-vn > limit && !W.flt) { h.gearCollapses++; FL.CAUSE = {C_HARD, -vn, limit, (double)g.type, (double)g.built}; ev(V_COLLAPSE, i); Ev& e = ev(V_IMPACT, i); put(e.a, pt); e.a[3] = -vn; e.a[4] = g.type; breakPart(i, Y_GEAR); FL.CAUSE = {}; break; }
        if (-vn > 1.2 && !W.was) { Ev& e = ev(V_TOUCH, i); put(e.a, pt); e.a[3] = -vn; e.a[4] = water; e.a[5] = W.flt; }
        double N = kB * lo(comp, W.len * 0.7) - cB * vn; if (comp > W.len * 0.7) N += hi(0, lo(kB * 20 * (comp - W.len * 0.7), (0.5 - dot(v0 + cross(w0, rr), g.n)) / (eff(rr, g.n) * dt) - N)); N = lo(hi(0, N), skim); /* (its bump stop: it stops the wheel and lets it out at a walking pace, never throws it. By how they all moved before any was seen to: the first no more than the last) */
        V3 f = {0, 0, -1}; if (W.steer) { const double a = steerAngle(k); f = {-fsin(a), 0, -fcos(a)}; } f = rot(f, q); f = unit(f + g.n * -dot(f, g.n)); const V3 l = unit(cross(g.n, f)); const double vf = dot(vp, f), vl = dot(vp, l); double mR = g.type == T_GRASS ? 0.05 : 0.025, mL = 0.9;
        const bool soft = g.type == T_GRASS || g.type == T_SAND; const double good = h.hasD && !soft && !water ? hi(1, W.grip / 0.8) : 1; /* (better tyres than a car's stop and hold it better too, on a road) */
        if (W.brake) mR += hi(h.brake, h.svcBrake) * (h.isBike ? 0.95 : 0.65 * good); const double hand = h.isCar && h.hand > 0 && W.tz > com.z ? h.hand : 0; const bool D = h.hasD; const double drift = D && hand && h.drift > 0 && ab(vf) > 5 ? h.drift : 0; if (D && !W.flt && !water) mL = hi(h.latMu, good > 1 ? W.grip : 0) * (soft ? 0.85 : 1);
        if (drift) { mR += hand * 0.1; mL *= 1 - 0.7 * hand * drift; } else if (hand) { mR += hand * 0.6; mL *= 1 - 0.5 * hand; } const bool lock = D && !h.abs && W.brake && hi(h.brake, h.svcBrake) > 0.75 && ab(vf) > 2; if (lock) mL *= 0.35;
        if (W.flt) { mR = water ? 0.03 + lo(0.12, ab(vf) * 0.004) : 0.35; mL = water ? 0.35 : 0.5; } else if (water) { mR = 0.16; mL = 0.45; }
        const double Ff = -cl1(vf / 0.4) * mR * N, Fl = -cl1(vl / 0.25) * mL * N, grip = W.grip ? W.grip : 0.8, Fd = W.drive && nDrive ? clampd(h.driveF / nDrive, -grip * N, grip * N) * (water ? 0.6 : 1) * (1 - (drift ? 0.3 : 1) * hand) : 0; double Fx = Ff + Fd, Fy = Fl; const double cap = hi(hi(mL, mR), W.grip) * N, tot = hyp2(Fx, Fy);
        if (D && h.tc && tot > cap) { const double room = hi(sq(hi(0, cap * cap - Fy * Fy)), cap * 0.35); Fx = clampd(Fx, -room, room); if (hyp2(Fx, Fy) > cap) Fy *= sq(hi(0, cap * cap - Fx * Fx)) / ab(Fy); } else if ((Fd || hand || (D && Ff)) && tot > cap) { Fx *= cap / tot; Fy *= cap / tot; }
        if (D && h.antiRoll) rollM += dot(cross(rr, f * Fx + l * Fy), fwdC); impulse(rr, (g.n * N + f * Fx + l * Fy) * dt); W.spin += vf / hi(0.1, W.r) * dt; W.vf = vf; W.slip = ab(vl); if (W.brake && !W.flt && !water && hi(h.brake, h.svcBrake) > 0.5) { nHeld++; held = g.n; }
        if (W.drive) { const double want = nDrive ? h.driveF / nDrive : 0, used = ab(Fx - Ff) + 1; W.spinX = want * vf >= -0.5 * ab(want) && ab(want) > used * 1.05 ? lo(3, ab(want) / used - 1) * (D && h.tc ? 0.08 : 1) : 0; W.locked = lock || (hand > 0.5 && !drift); }
        int kd = water ? (ab(vf) > 3 && rnd() < 0.3 ? V_SPRAY : -1) : W.locked && ab(vf) > 2 && rnd() < 0.35 ? V_SKID : g.type != T_RUNWAY && g.type != T_RAIL && ab(vf) > 8 && rnd() < 0.06 ? V_DUST : -1; if (kd >= 0) { Ev& e = ev(kd); put(e.a, pt); e.a[3] = ab(vf); e.a[4] = g.type; }
      }
      for (int k = p.w0; k < p.w1; k++) A.Wh[k].was = A.Wh[k].contact;
    }
    h.landWheels = land; if (rollM) wW = wW + ap(IW, fwdC * (-h.antiRoll * rollM * dt));
    // (standing on its brakes it stands still: a tyre's grip above grows with its slip, so wind alone turned it, some degrees a minute. Held only while what pushes is less than the brakes hold)
    if (nHeld > 1 && !h.isBike && hi(h.isCar ? h.throttle : 0, h.rev) < 0.05) { const V3 along = v - held * dot(v, held); const double turn = dot(wW, held); if (len(along) < hi(h.brake, h.svcBrake) * 0.65 * GR * dt && ab(turn) < 0.02) { v = v - along; wW = wW - held * turn; } }
    struct Pt { double impact, thr, slide; V3 pt, n; i32 surf, built; i32 ord, sord; }; Pt* HT = (Pt*)__builtin_alloca(A.np * sizeof(Pt)); for (int i = 0; i < A.np; i++) { HT[i].ord = HT[i].sord = -1; HT[i].slide = 0; } int nHit = 0, nSl = 0;
    for (int i = 0; i < A.np; i++) {
      const Part& p = A.P[i]; if (p.alive) for (int k = p.h0; k < p.h1; k++) {
        const V3 pt = at(A.H[k]); if (pt.y > x.y + 50) continue; At g = envHull(x, pt); if (h.sNear) {
          if (p.wl == p.wl && pt.y < p.wl) { const double vy = velAt(pt - x).y, thr = 9 * h.crashMult; if (vy < -2 && pt.y - vy * dt >= p.wl) { /* (it has just gone in) */ Pt& o = HT[i]; const double im = -vy; if (im > thr * 0.6 && (o.ord < 0 || o.impact < im)) { if (o.ord < 0) o.ord = nHit++; o.impact = im; o.thr = thr; o.pt = pt; o.n = UP; o.surf = T_WATER; o.built = 0; } } if (rnd() < 0.02 && len(v) > 3) { Ev& e = ev(V_SPRAY); put(e.a, V3{pt.x, p.wl, pt.z}); e.a[3] = len(v); e.a[4] = T_WATER; } }
          g = floor(g, pt, p.wl); } if (pt.y > g.h) continue; const bool water = g.type == T_WATER, slick = g.type == T_SLICK, rail = g.type == T_RAIL; if (water) continue; const Touch t = contact(pt, g, rail ? 0 : 0.12, slick || rail ? 0.04 : g.type == T_RUNWAY ? 0.4 : 0.55); if (!t.hit) continue;
        if (g.built) { if (t.pen > sPen) { sPen = t.pen; push = g.n; } } else maxPen = hi(maxPen, t.pen); const double im = -t.vn, thr = 4.5 * h.crashMult; Pt& o = HT[i];
        if (im > thr * 0.6 && (o.ord < 0 || o.impact < im)) { if (o.ord < 0) o.ord = nHit++; o.impact = im; o.thr = thr; o.pt = pt; o.n = g.n; o.surf = g.type; o.built = g.built; }
        if (t.vt > 4 && !slick) { if (o.sord < 0) o.sord = nSl++; if (!rail) o.slide = hi(o.slide, t.vt); if (rnd() < 0.08) { Ev& e = ev(V_SCRAPE); put(e.a, pt); e.a[3] = t.vt; e.a[4] = g.type; } }
        if (slick && (t.vt > 3 || im > 2) && rnd() < 0.15) { Ev& e = ev(V_SPRAY); put(e.a, pt); e.a[3] = hi(t.vt, im); }
      }
    }
    // (a part's scrape and its hardest hit once a step, parts in the order they are listed)
    if (nSl) for (int i = 0; i < A.np; i++) if (HT[i].sord >= 0) { FL.CAUSE = {C_SCRAPE, HT[i].slide, 0, 0, 0}; damage(i, HT[i].slide * dt * 2.5 / h.crashMult / (A.P[i].core ? 3 : 1)); } FL.CAUSE = {};
    if (nHit) for (int i = 0; i < A.np; i++) if (HT[i].ord >= 0) { const Pt& o = HT[i]; Ev& d = ev(V_DEFORM, i); put(d.a, rot(o.pt - x, inv(q)) + com); put(d.a + 3, rot(o.n, inv(q))); d.a[6] = lo(0.5, (o.impact - o.thr * 0.4) * 0.025); if (o.impact > o.thr) { const double k = o.impact - o.thr; FL.CAUSE = {C_HIT, o.impact, o.thr, (double)o.surf, (double)o.built}; damage(i, k * k * 22 / (A.P[i].core ? 3 : 1)); Ev& e = ev(V_IMPACT, i); put(e.a, o.pt); e.a[3] = o.impact; e.a[4] = o.surf; } } FL.CAUSE = {};
    if (sPen > 0.3) h.deepPens++; h.maxPen = hi(h.maxPen, hi(sPen, maxPen)); if (maxPen > 0) x.y += lo(maxPen, 0.5) * 0.3; if (sPen > 0) x = x + push * (lo(sPen, 0.5) * 0.3); h.hasStunt = nStunt > 0; if (nStunt) V(h, stunt) = unit(sN);
    const bool was = h.onGround; h.onGround = anyWheel || maxPen > 0 || sPen > 0; if (anyWheel && !was && h.airTimeNow > 3) { ev(V_LANDING).a[0] = -v.y; h.sLandings++; if (!(h.sBest <= -v.y)) h.sBest = -v.y; } if (h.onGround) h.airTimeNow = 0;
  }
  // ---- buildings: the whole box against each of theirs nearby (aircraft.js wallContacts)
  void makeBox() {
    V3 a = {INF, INF, INF}, b = {-INF, -INF, -INF}; auto add = [&](V3 p) { a = {lo(a.x, p.x), lo(a.y, p.y), lo(a.z, p.z)}; b = {hi(b.x, p.x), hi(b.y, p.y), hi(b.z, p.z)}; };
    for (int i = 0; i < A.np; i++) { const Part& p = A.P[i]; if (!p.alive) continue; for (int k = p.h0; k < p.h1; k++) add(A.H[k]); for (int k = p.w0; k < p.w1; k++) { const Wheel& W = A.Wh[k]; const V3 e = V(W, t) + V(W, d) * W.len; add(e + V3{0, -W.r, -W.r}); add(e + V3{0, W.r, W.r}); add(V(W, t)); } }
    for (int i = 0; i < 8; i++) box[i] = {i & 1 ? b.x : a.x, i & 2 ? b.y : a.y, i & 4 ? b.z : a.z}; boxed = true;
  }
  bool intoSib(const Wall& B, const V3* C, double nx, double nz, double o) const {
    double dm = INF, px = 0, pz = 0; int k = 0; for (int i = 0; i < 8; i++) dm = lo(dm, C[i].x * nx + C[i].z * nz); for (int i = 0; i < 8; i++) if (C[i].x * nx + C[i].z * nz < dm + 0.15) { px += C[i].x; pz += C[i].z; k++; } px = px / k + nx * (o + 0.05); pz = pz / k + nz * (o + 0.05);
    for (int i = 0; i < A.nWall; i++) { const Wall& w = A.B[i]; if (&w == &B || w.id != B.id) continue; const double dx = px - w.x, dz = pz - w.z; if (ab(dx * w.ux + dz * w.uz) < w.hl - 0.02 && ab(-dx * w.uz + dz * w.ux) < w.hw - 0.02) return true; } return false;
  }
  void wallContacts() {
    if (!boxed) makeBox(); V3 C[8]; double y0 = INF, y1 = -INF, cx = 0, cz = 0; for (int i = 0; i < 8; i++) { C[i] = at(box[i]); y0 = lo(y0, C[i].y); y1 = hi(y1, C[i].y); cx += C[i].x / 8; cz += C[i].z / 8; }
    V3 f = rot({0, 0, -1}, q); f.y = 0; if (dot(f, f) < 1e-4) { f = rot({1, 0, 0}, q); f.y = 0; } f = unit(f);
    for (int b = 0; b < A.nWall; b++) {
      Wall& B = A.B[b]; if (B.y1 < y0 + 0.25 || (B.y0 > y1 && B.y0 > y0 + 3)) continue; const double ax[4][2] = {{B.ux, B.uz}, {-B.uz, B.ux}, {f.x, f.z}, {-f.z, f.x}}; double best = INF, nx = 0, nz = 0;
      for (int a = 0; a < 4; a++) { const double X = ax[a][0], Z = ax[a][1]; double l = INF, u = -INF; for (int i = 0; i < 8; i++) { const double d = C[i].x * X + C[i].z * Z; l = lo(l, d); u = hi(u, d); } const double bc = B.x * X + B.z * Z, be = B.hl * ab(X * B.ux + Z * B.uz) + B.hw * ab(-X * B.uz + Z * B.ux), o = lo(u - (bc - be), bc + be - l); if (o <= 0) { best = -1; break; }
        if (B.parts) { for (int s = 1; s >= -1; s -= 2) { const double os = s > 0 ? bc + be - l : u - (bc - be); if (os < best && !intoSib(B, C, X * s, Z * s, os)) { best = os; nx = X * s; nz = Z * s; } } continue; }
        if (o < best) { best = o; const double s = cx * X + cz * Z > bc ? 1 : -1; nx = X * s; nz = Z * s; } }
      if (best == INF || best <= 0) continue; double dm = INF; for (int i = 0; i < 8; i++) dm = lo(dm, C[i].x * nx + C[i].z * nz); V3 r = {0, 0, 0}; int k = 0; for (int i = 0; i < 8; i++) if (C[i].x * nx + C[i].z * nz < dm + 0.15) { r = r + C[i]; k++; }
      r = r * (1.0 / k); r.y = clampd(x.y, B.y0 + 0.1, B.y1 - 0.1); if (wallOpen(B.id, r)) continue; const V3 n = {nx, 0, nz}; x = x + n * (lo(best, 1.5) + 0.002); r = r - x; const double vn = dot(velAt(r), n); if (vn >= 0) continue;
      const double j = (-1.25 * vn) / eff(r, n); impulse(r, n * j); V3 vt = velAt(r); vt = vt + n * -dot(vt, n); const double l = len(vt); if (l > 1e-3) { vt = vt * (1 / l); impulse(r, vt * -lo(0.35 * j, l / eff(r, vt))); }
      if (-vn > 1.5 && h.time - B.t > 0.3) { for (int i = 0; i < A.nWall; i++) if (A.B[i].id == B.id) A.B[i].t = h.time; HITS.meet((int)B.id, h.time); Ev& e = ev(V_WALL); e.a[0] = B.id; put(e.a + 1, r + x); e.a[4] = -vn; put(e.a + 5, n); e.a[8] = h.time; }
    }
  }

  // ---- one small step
  void substep(double dt) {
    const Qt qi = inv(q); const double m = h.mass, alt = x.y, rho = h.rho = airDensity(alt); const V3 vA = rot(v - windAt(x), qi); const double Vt = h.airspeed = len(vA), mach = h.mach = Vt / speedOfSound(alt), air = hi(smooth(0.015, 0.08, rho), smooth(40, 400, 0.5 * rho * Vt * Vt)); V3 F = {0, 0, 0}, T = {0, 0, 0}, Ta = {0, 0, 0};
    if (h.aeroTorque > 0) { if (h.onGround || Vt < 12) h.trim *= 1 - lo(1, dt * 0.5); else if (ab(h.cePitch) < 0.08) h.trim = clampd(h.trim - w.x * dt * 1.2, -0.7, 0.7); }
    aero(vA, Vt, rho, mach, cl1(h.cePitch + (h.aeroTorque > 0 ? h.trim : 0)), F, Ta, 0); h.alpha = maxAlpha; h.liftRatio = totalLift / (m * GR); h.stalled = h.stallSharp > 0 && maxAlpha > 0.29 && Vt > 8 && !h.onGround && air > 0.5; const double fs = -vA.z;
    if (h.isHeli) rotors(dt, rho, F, T); h.driveF = 0; bool burning = false;
    if (h.isCar) { const double vg = -rot(v, qi).z; h.svcBrake = 0; if (h.rev > 0.02 && h.rev >= h.throttle) { if (vg > 0.6 && !h.reversing) h.svcBrake = h.rev; else h.reversing = 1; } else { h.reversing = 0; if (h.throttle > 0.02 && vg < -0.6) h.svcBrake = h.throttle; } h.groundSpeed = vg; }
    for (int i = 0; i < A.ne; i++) {
      Eng& e = A.En[i]; const int pi = e.part, ty = e.type; const Part& p = A.P[pi]; if (!p.alive || ty == E_ROTOR || ty == E_TAIL || ty == E_MARINE) continue;
      if (ty == E_DRIVE) {
        if (h.drowned) { e.spoolT = 0; continue; }
        const double rev = h.reversing ? h.rev : 0, gas = rev > 0 ? 0 : h.throttle, vg = h.groundSpeed; e.spoolT += (hi(gas, rev) - e.spoolT) * lo(1, dt / 0.25); const double d = (1 - clampd(p.dmg / p.hp, 0, 1) * 0.7) * (p.dmg > p.hp * 0.75 ? 0.2 : 1), a = hi(0, -vg) / 10, b = hi(0, vg) / (e.vmax * (h.hasD ? h.top : 1));
        h.driveF += rev > 0 ? -e.thrust * 0.5 * e.spoolT * hi(0, 1 - a * a) * d : e.thrust * e.spoolT * hi(0, 1 - b * b) * d; if (gas < 0.05 && rev < 0.05) h.driveF -= cl1(vg / 1.5) * m * GR * 0.14 * (1 - hi(gas, rev) * 20) / hi(1, h.motorCount); e.thrustNow = 0; e.rpm = mix(e.idleRpm, e.maxRpm, hi(e.spoolT * 0.6, clampd(ab(fs) / e.vmax, 0, 1))); continue;
      }
      double target = h.throttle; if (ty == E_ROCKET) { if (e.burning) burning = true; if (!e.burning && h.throttle > 0.5 && e.burn > 0) { e.burning = 1; ev(V_IGNITION, pi); } target = e.burning ? 1 : 0; if (e.burning) { e.burn -= dt; if (e.burn <= 0) { e.burning = 0; ev(V_BURNOUT, pi); } } }
      const double spool = ty == E_JET ? 3 : ty == E_ROCKET ? 0.15 : e.electric ? 0.1 : 0.5; e.spoolT += (target - e.spoolT) * lo(1, dt / (spool * 0.5)); double th = 0;
      if (ty == E_PROP) th = e.thrust * e.spoolT * hi(0, 1 - fpow(hi(0, fs) / e.vmax, 1.6)) * smooth(0.03, 0.25, rho);
      else if (ty == E_JET) {
        th = e.thrust * (0.04 + 0.96 * e.spoolT) * (1 + 0.25 * lo(1, fs / 300)); e.abOn = e.ab && h.throttle > 0.95 && e.spoolT > 0.9; if (e.abOn) th += e.ab - e.thrust; if (e.ram) th *= ramThrust(mach); else if (e.ab) th *= 1 + 0.9 * clampd((mach - 0.8) / 1.2, 0, 1);
        const double lit = e.ram ? smooth(0.016, 0.04, rho) : smooth(0.04, 0.11, rho); th *= lit; if (lit < 0.05 && e.spoolT > 0.3 && !e.flamed) { e.flamed = 1; ev(V_FLAMEOUT, pi); } else if (lit > 0.6) e.flamed = 0; if (lit < 0.5) e.abOn = 0;
      } else if (ty == E_ROCKET) th = e.burning ? e.thrust * (1 + h.rocketHigh * smooth(8000, 30000, alt)) : 0;
      th *= (ty == E_ROCKET ? 1 : fpow(rho / 1.225, 0.7)) * (1 - clampd(p.dmg / p.hp, 0, 1) * 0.7); if (p.dmg > p.hp * 0.75 && ty != E_ROCKET) th *= 0.2; e.thrustNow = th;
      e.rpm = ty == E_PROP ? mix(e.idleRpm, e.maxRpm, e.spoolT) * (0.85 + 0.15 * clampd(fs / e.vmax, 0, 1)) : e.spoolT; if (ty == E_PROP && h.throttle <= 0.001 && e.spoolT < 0.01 && !h.engineRunning) e.rpm = 0; const V3 f = V(e, d) * th; F = F + f; T = T + cross(V(e, p) - com, f) * h.thrustTorque; if (ty == E_PROP) T = T + V(e, d) * (-th * 0.035 * e.spinDir * h.propTorque);
    }
    h.rocketBurn = burning; F = F + rot({0, -gravityAt(alt, v.x * v.x + v.z * v.z) * m, 0}, qi); T = T + Ta * h.aeroTorque;
    const bool afloat = h.isBoat && h.oWet > 0.05 && !h.landWheels; if (h.isBoat) boatForces(F, T, dt);
    if (h.isBike) { if (!afloat) bikeAssist(F, T, dt); } else if (h.isBoat && (afloat || !h.isCar)) {} else if (h.isHeli) heliAssist(F, T, fs);
    else if (h.isCar && h.onGround && h.assist > 0) { const V3 r = rot({1, 0, 0}, q); const double bank = fasin(cl1(h.hasStunt ? dot(r, V(h, stunt)) : r.y)), l = h.hasD ? h.level : h.assist; T = T + ap(I, {0, 0, -bank * 6 * l - w.z * 3 * l}); if (h.hasD) carAssist(T); }
    else if (h.assist > 0 && !(h.isCar && h.onGround) && h.rocketK < 0.999) {
      const double sf = clampd((Vt - 6) / 22, 0, 1) * (1 - h.rocketK), bank = fasin(cl1(rot({1, 0, 0}, q).y)); V3 d = {h.cePitch * 1.3, -h.ceYaw * 0.7, -h.ceRoll * 2.4}; d.y += -jatan2(vA.x, hi(1, -vA.z)) * 3 * h.assist; if (ab(h.ceRoll) < 0.1 && !(rot(UP, q).y < 0)) d.z += -bank * 1.5 * h.autoLevel;
      V3 e = (d - w) * (7 * h.assist * sf * air); if (!h.authYaw) e.y *= 0.3; T = T + ap(I, e); if (h.sideslipKill > 0) F.x -= vA.x * m * h.sideslipKill * sf * air;
    }
    if (h.isRocket && h.rocketK > 0.001 && !h.onGround) rocketAssist(F, T, Vt, air, vA, Ta);
    const double rcs = (h.hasRCS || h.spaceRCS) && !h.onGround && !h.isCar ? 1 - air : 0; h.rcsFire = 0; if (rcs > 0.001) { V3 d = {h.cePitch * 0.9, -h.ceYaw * 0.6, -h.ceRoll * 1.4}; if (h.autoLevel > 0 && ab(h.ceRoll) < 0.1 && rot(UP, q).y > 0) d.z += -fasin(cl1(rot({1, 0, 0}, q).y)) * 1.2 * h.autoLevel; d = d - w; h.rcsFire = lo(1, len(d) * rcs); T = T + ap(I, d * (3 * rcs)); }
    { const V3 Fw = rot(F, q); V(h, acc) = Fw * (1 / m); v = v + Fw * (dt / m); } w = w + ap(Iinv, T - cross(w, ap(I, w))) * dt; if (dot(w, w) > 400) { w = unit(w) * 20; h.spinClamps++; }
    wW = rot(w, q); IW = worldOf(Iinv, q); invMass = 1 / m; swim(dt); contacts(dt); if ((h.isBoat && h.oWet > 0.01) || h.sWet > 0.05) h.onGround = 1; if (A.nWall) wallContacts(); w = rot(wW, inv(q));
    x = x + v * dt; const Qt d = mul(q, {w.x * dt * 0.5, w.y * dt * 0.5, w.z * dt * 0.5, 0}); q = unit(Qt{q.x + d.x, q.y + d.y, q.z + d.z, q.w + d.w});
    if (h.gLimit < INF && !h.onGround) for (int i = 0; i < A.np; i++) { // the wings' strength
      Part& p = A.P[i]; if (!p.alive || !p.wing || p.s1 <= p.s0) continue; double a = 0; for (int k = p.s0; k < p.s1; k++) a += A.S[k].area * ab(A.S[k].ny); const double str = h.initialMass * GR * (a / hi(0.5, h.hArea)) * h.gLimit * 1.1 + p.hp * 2; if (p.liftS != p.liftS) p.liftS = p.lift; p.liftS += (p.lift - p.liftS) * lo(1, dt / 0.12);
      const double r = ab(p.liftS) / str; p.overT = r > 1 ? p.overT + dt : hi(0, p.overT - dt * 2); if (p.overT > 0.25 && !p.strain) { p.strain = 1; ev(V_STRAIN, i); } if (p.overT == 0) p.strain = 0; if (p.overT > 0.75 || r > 1.8) { FL.CAUSE = {C_OVERLOAD, h.g, 0, 0, 0}; ev(V_OVERG, i); breakPart(i, Y_OVERLOAD); FL.CAUSE = {}; }
    }
  }
  void upright() { V3 f = rot({0, 0, -1}, q); q = turnAbout(UP, jatan2(-f.x, -f.z)); v = w = wW = {0, 0, 0}; }
  // what the air and the time do to it, a frame at a time (another player's too, whose motion comes from elsewhere). spawn: the ground's height where it set off
  void age(double dt, double spawn) {
    const double y = x.y, warm = airTemp(y); h.mach = h.airspeed / speedOfSound(y); if (!(ab(h.mach) < INF)) h.mach = 0; h.sMach = hi(h.sMach, h.mach);
    // air hitting the skin is squeezed and heats it towards T (1 + 0.2 M^2), with a lag; only where there's air to squeeze: all of it below ~42 km, fading out towards space (a re-entry glows at 40-60 km)
    const double rho = airDensity(y), T = warm * (1 + 0.2 * h.mach * h.mach * lo(1, sq(rho / 0.003))); h.rho = rho; h.airFx = smooth(1e-5, 5e-4, rho);
    if (!(h.skinK > 0)) h.skinK = warm; h.skinK += (T - h.skinK) * (1 - fexp(-dt / (T > h.skinK ? 6 : 12))); h.skinC = h.skinK - 273.15;
    const double s = len(v); h.sSpeed = hi(h.sSpeed, s); h.sAlt = hi(h.sAlt, y - spawn); if (!h.onGround) { h.sAir += dt; h.airTimeNow += dt; } h.sG = hi(h.sG, ab(h.g)); h.sDist += s * dt; h.gearT += clampd((h.gearDown ? 1 : 0) - h.gearT, -dt / 3, dt / 3);
    const double k = lo(1, dt * 10); for (int i = 0; i < A.ne; i++) { Eng& e = A.En[i]; if (e.type != E_ROCKET && !e.ab) continue; const double f = (e.type == E_ROCKET ? e.burning : e.abOn) * (0.85 + rnd() * 0.3); e.flame = mix(e.flame, f * 0.75, k); e.core = mix(e.core, f * 0.9, k); e.flare = f; } // (how bright its flame is, the flame's core, and how it flickers now)
  }
  // another player's: its surfaces and engines as its controls have them, with nothing of the air (its motion comes from them). rocket: its rockets are lit
  void mimic(double dt, bool rocket) {
    for (int i = 0; i < A.np; i++) { const Part& p = A.P[i]; if (p.alive) for (int k = p.s0; k < p.s1; k++) { Surf& s = A.S[k]; s.defl = cl1(h.pitch * s.mixPitch + h.roll * s.mixRoll + h.yaw * s.mixYaw) * 0.38 + (s.flap && p.flaps ? h.flapDefl : 0); } }
    for (int i = 0; i < A.ne; i++) { Eng& e = A.En[i]; if (!A.P[(int)e.part].alive) continue; const bool jet = e.type == E_JET, burns = e.type == E_ROCKET; e.spoolT += ((burns ? rocket : h.throttle) - e.spoolT) * lo(1, dt / ((jet ? 3 : burns ? 0.15 : e.electric ? 0.1 : 0.5) * 0.5));
      e.burning = burns && rocket; e.abOn = jet && e.ab && h.throttle > 0.95 && e.spoolT > 0.9; e.rpm = e.type == E_PROP ? (h.throttle <= 0.001 && e.spoolT < 0.01 ? 0 : mix(e.idleRpm, e.maxRpm, e.spoolT)) : e.spoolT; }
  }
  void step(double dtF) {
    const double qd = 0.5 * airDensity(x.y) * dot(v, v), hz = 240 * clampd(sq(qd / 150000), 1, 4); const int n = hi(1, __builtin_ceil(dtF * hz)); const double dt = dtF / n; const V3 v0 = v, x0 = x; const Qt q0 = q; h.cePitch = h.pitch; h.ceRoll = h.roll; h.ceYaw = h.yaw;
    if (h.isRocket) rocketControls(dtF); if (h.isBoat) { boatFrame(dtF); takesOn(dtF); } sound(); if (h.drowned) h.throttle = h.rev = 0; const double wet0 = h.sWet, v1 = len(v); for (int i = 0; i < n && !h.dead; i++) substep(dt);
    if (h.sWet > 0 && wet0 == 0 && v1 > 1.5) { Ev& e = ev(V_TOUCH); put(e.a, x); e.a[3] = v1; e.a[4] = 1; } if (h.drowned) for (int i = 0; i < A.ne; i++) if (Eng& e = A.En[i]; e.type != E_ROCKET) e.rpm = e.spoolT = e.thrustNow = e.abOn = 0;
    const double s = x.x + x.y + x.z + v.x + v.y + v.z + q.x + q.y + q.z + q.w + w.x + w.y + w.z; if (!(ab(s) < INF)) { h.nanResets++; x = x0; v = v0 * 0.9; q = q0; w = wW = {0, 0, 0}; }
    if (h.isCar) { const bool b = h.isBike, st = h.sWet < 0.05 && (h.assist > 0 || b) && h.onGround && rot(UP, q).y < (b ? 0.5 : 0.3) && len(v) < (b ? 3 : 2) && !h.hasStunt; h.flipT = st ? h.flipT + dtF : 0; if (h.flipT >= (b ? 1.5 : 2)) { upright(); x.y += 1.5; h.flipT = 0; h.recovers++; ev(V_UPRIGHT); } }
    if (h.isBoat) { h.oFlipT = h.assist > 0 && h.oWet > 0.02 && rot(UP, q).y < 0.3 && len(v) < 4 ? h.oFlipT + dtF : 0; if (h.oFlipT >= 2) { upright(); h.oFlipT = 0; settle(); ev(V_AFLOAT); } }
    if (dtF > 0) { const V3 up = rot(UP, q); const double a = (dot((v - v0) * (1 / dtF), up) + GR * up.y) / GR; if (h.g != h.g) h.g = 1; h.g = mix(h.g, a, lo(1, dtF * 8)); } h.time += dtF;
  }
};

// ---- a broken-off piece: a rigid body of its hull's points
// air: what it still holds (m3), leak: how long that lasts under water (s; 0: for good), as the parts it is made of have them (made.h): a wheel or a float bobs, a wing goes down slowly, an engine at once
struct Piece { double x, y, z, vx, vy, vz, qx, qy, qz, qw, wx, wy, wz, mass, radius, sleep, air, leak; };
static int pieceStep(Piece& P, const V3* H, int n, double dt, double* hits, int room_) { // -> the hard hits: point, speed, surface
  Head D = {}; Vehicle A = {D}; A.h.mass = P.mass; V3 &x = V(A.h, x), &v = V(A.h, v), &wW = V(A.h, wW); Qt& q = *(Qt*)&A.h.qx; x = {P.x, P.y, P.z}; v = {P.vx, P.vy, P.vz}; wW = {P.wx, P.wy, P.wz}; q = {P.qx, P.qy, P.qz, P.qw}; int k = 0;
  x = x + v * dt; v.y -= GR * dt; v = v * (1 - 0.02 * dt); wW = wW * (1 - 0.3 * dt); /* (moved first: what lies or floats still ends a step at no speed, not at one step of falling) */ const Qt d = mul({wW.x * dt * 0.5, wW.y * dt * 0.5, wW.z * dt * 0.5, 0}, q); q = unit(Qt{q.x + d.x, q.y + d.y, q.z + d.z, q.w + d.w});
  if (x.y - P.radius < envTop(x.x, x.z) + 1) {
    Flight F(A); const double iv = 1 / (P.mass * P.radius * P.radius * 0.25); F.IW = {{iv, 0, 0, 0, iv, 0, 0, 0, iv}}; double pen = 0; bool touch = false;
    const At w = envGround(x.x, x.z, INF); const bool sea = w.type == T_WATER; const double room = P.mass / 3000 + P.air; double under = 0;
    for (int i = 0; i < n; i++) {
      const V3 p = rot(H[i], q) + x; At g = envHull(x, p); if (sea && !g.built && g.type == T_WATER) { /* (in it, not on it: pushed up at each of its points by its share of what it holds, held back by the water, a light one full of air the more; under that, the bottom) */
        const double f = clampd((w.h - p.y) / 0.4 + 0.5, 0, 1); if (f > 0) { const V3 r = p - x, u = F.velAt(r); under += f / n; if (u.y < -6 && p.y - u.y * dt >= w.h && k < room_) { double* o = hits + k++ * 5; put(o, p); o[3] = -u.y; o[4] = T_WATER; }
          F.impulse(r, V3{0, RHO_W * GR * room * f / n * dt, 0}); F.impulse(r, u * -(P.mass / n * f * lo(0.8 / (1 + dot(r, r) * iv * P.mass), (1.2 + 0.5 * len(u)) * dt * hi(1, 0.3 * RHO_W * room / P.mass)))); } g = envBed(p.x, p.z, w.h); }
      const Flight::Touch t = F.contact(p, g, 0.25, 0.6); if (!t.hit) continue; touch = true; pen = hi(pen, t.pen); if (t.vn < -6 && k < room_) { double* o = hits + k++ * 5; put(o, p); o[3] = -t.vn; o[4] = g.type; }
    }
    if (under > 0) { wW = wW * (1 - lo(1, 1.5 * under * dt)); if (P.leak > 0) P.air *= 1 - lo(1, dt * under * 3 / P.leak); }
    if (pen > 0) x.y += pen * 0.6; P.sleep = (touch || (under > 0 && P.leak == 0)) && dot(v, v) < 0.15 && dot(wW, wW) < 0.1 ? P.sleep + dt : 0;
  }
  P.x = x.x; P.y = x.y; P.z = x.z; P.vx = v.x; P.vy = v.y; P.vz = v.z; P.wx = wW.x; P.wy = wW.y; P.wz = wW.z; P.qx = q.x; P.qy = q.y; P.qz = q.z; P.qw = q.w; return k;
}
}

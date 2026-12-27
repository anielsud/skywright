// The workbench: a design (a list of parts: where each is, how it's turned, its size, what it hangs on), all that's done to it in the hangar, and what it
// amounts to: its weight and balance, what kind of vehicle it is, what's wrong with it. The page (src/bench.js) has the panels, the pointer and the words.
//  - symmetry: a part's copies are parts like any other; they are linked only by where they sit, so a saved design says nothing of them
//  - an edit is made to the part chosen, then its copies are made of it again
#pragma once
#include "craft.h"
#include "people.h"
namespace game { namespace bench {
using craft::linear; using craft::on;
static const double NIL = __builtin_nan("");
struct Part { i32 id, mirror, colour, parent; V3 at; Qt q; V3 size; double power, burn; }; // (power, burn: NaN: as it comes. The same in src/bench.js)
enum { ON_WING = 1, ON_FIN, ON_GEAR }; // (how it's fitted to a surface)
enum { ENG_NONE = -1, ENG_PROP, ENG_JET, ENG_ROCKET, ENG_DRIVE, ENG_ROTOR, ENG_TAIL, ENG_MARINE }; // (src/flightK.js ENGINES)
enum { CAT_WING = 1, CAT_ROAD, CAT_BODY }; enum { R_FLAP = 1, R_FIXED, R_CTRL, R_AILERON };
// what a part is, all doubles, in src/bench.js FACT's order. box: all of it; solid: without flames and propellers; its lifting surfaces and hull columns: where in the lists, how many
struct Fact {
  double cat, fits, round, colour, mass, hp, engine, thrust, ab, burn, prop[3], wing, flaps, gear, drive, steer, floats, skid, smoke, boat, rocket, box[6], mid[3], solid[6], surf, surfs, col, cols, across;
  int kind() const { return (int)cat; } int eng() const { return (int)engine; } int on() const { return (int)fits; } bool fin() const { return on() == ON_FIN; }
};
struct Face { V3 at, n, s, f; double area, chord, ar, role; }; // (a lifting surface: s along its span, f along its chord)
struct Col { double x, z, y0, y1, dx, dz, nx, ny, nz, bottom; }; // (a column of solid hull: src/boat.js)
static const Fact* FACTS; static const Face* FACES; static const Col* COLS; static int nFact;
static const Fact* factOf(int id) { return id >= 0 && id < nFact ? FACTS + id : 0; }

static M34 placeOf(const Part& p) { return linear(p.q, p.at, {p.mirror ? -p.size.x : p.size.x, p.size.y, p.size.z}); }
static M34 after(const M34& a, const M34& b) { M34 o; for (int r = 0; r < 3; r++) for (int c = 0; c < 4; c++) o.m[r * 4 + c] = a.m[r * 4] * b.m[c] + a.m[r * 4 + 1] * b.m[4 + c] + a.m[r * 4 + 2] * b.m[8 + c] + (c == 3 ? a.m[r * 4 + 3] : 0); return o; }
static M34 back(const M34& a) { // (its inverse)
  const double* m = a.m; const double x = m[5] * m[10] - m[6] * m[9], y = m[6] * m[8] - m[4] * m[10], z = m[4] * m[9] - m[5] * m[8], k = 1 / (m[0] * x + m[1] * y + m[2] * z);
  M34 o = {{x * k, (m[2] * m[9] - m[1] * m[10]) * k, (m[1] * m[6] - m[2] * m[5]) * k, 0, y * k, (m[0] * m[10] - m[2] * m[8]) * k, (m[2] * m[4] - m[0] * m[6]) * k, 0, z * k, (m[1] * m[8] - m[0] * m[9]) * k, (m[0] * m[5] - m[1] * m[4]) * k, 0}};
  for (int r = 0; r < 3; r++) o.m[r * 4 + 3] = -(o.m[r * 4] * m[3] + o.m[r * 4 + 1] * m[7] + o.m[r * 4 + 2] * m[11]); return o;
}
static V3 along(const M34& a, V3 v) { const double* m = a.m; return unit(V3{m[0] * v.x + m[1] * v.y + m[2] * v.z, m[4] * v.x + m[5] * v.y + m[6] * v.z, m[8] * v.x + m[9] * v.y + m[10] * v.z}); }
static double& at(V3& v, int k) { return k == 0 ? v.x : k == 1 ? v.y : v.z; }
// a number to so many places (k: ten to that), the nearest to what it is exactly, as a decimal's written: x * k by halves, for what its rounding loses
static double to(double x, double k) {
  if (!(ab(x) < 1e15)) return x; const double a = ab(x), p = a * k, c = 134217729.0 * a, ah = c - (c - a), al = a - ah, lost = (ah * k - p) + al * k; double n = fl(p + 0.5); const double d = (p - n) + lost; if (d >= 0.5) n++; else if (d < -0.5) n--; return x < 0 ? -(n / k) : n / k;
}
static V3 to(V3 v, double k) { return {to(v.x, k), to(v.y, k), to(v.z, k)}; }
static const double DEG = PI / 180;
// how it's turned as degrees about x, y and z: about y, then x, then z
static V3 angles(Qt q) {
  const M34 M = linear(q, {0, 0, 0}, {1, 1, 1}); const double* m = M.m; const bool level = ab(m[6]) < 0.9999999; return V3{fasin(-cl1(m[6])), level ? jatan2(m[2], m[10]) : jatan2(-m[8], m[0]), level ? jatan2(m[4], m[5]) : 0} * (1 / DEG);
}

// ---- symmetry: 0 none, 2 mirrored across the middle, 3 and 4 round the long axis (level with the middle of the root body)
struct Axis { double x, y; };
static Axis axisOf(const Part* P, int n) { const Fact* f = n ? factOf(P[0].id) : 0; if (!f) return {0, 0}; const double* b = f->box; return {0, on(placeOf(P[0]), {(b[0] + b[3]) * 0.5, (b[1] + b[4]) * 0.5, (b[2] + b[5]) * 0.5}).y}; }
// the k'th copy of p (from 0) for symmetry n
static Part copyOf(const Part& p, int n, int k, Axis ax) {
  Part m = p; if (n == 2) { m.at.x = -p.at.x; m.q.y = -p.q.y; m.q.z = -p.q.z; m.mirror = !p.mirror; return m; }
  const double g = ((k + 1) * 2 * PI) / n, c = fcos(g), s = fsin(g), dx = p.at.x - ax.x, dy = p.at.y - ax.y; m.q = mul(turnAbout({0, 0, 1}, g), p.q); m.at.x = to(ax.x + dx * c - dy * s, 1e4); m.at.y = to(ax.y + dx * s + dy * c, 1e4); return m;
}
static double offAxis(const Part& p, int n, Axis ax) { return n == 2 ? ab(p.at.x) : hyp2(p.at.x - ax.x, p.at.y - ax.y); }
// does b sit just where c would: the same part, place, turn and size (a round one may be spun about its own axis: the stock Rocket's boosters are)
static bool same(const Part& c, const Part& b) {
  if (b.id != c.id || b.mirror != c.mirror || len(b.at - c.at) > 0.02 || !(ab(b.size.x - c.size.x) < 0.01 && ab(b.size.y - c.size.y) < 0.01 && ab(b.size.z - c.size.z) < 0.01)) return false;
  if (ab(c.q.x * b.q.x + c.q.y * b.q.y + c.q.z * b.q.z + c.q.w * b.q.w) > 0.9995) return true; const Fact* f = factOf(c.id); if (!f || !f->round || ab(b.size.x - b.size.y) > 0.01) return false; const Qt d = mul(inv(c.q), b.q); return hyp2(d.x, d.y) < 0.012;
}

// ---- what a design amounts to. A warning: how bad, which, of what (the words: src/bench.js SAYS)
enum { BAD, WARN, INFO, GOOD };
enum { S_EMPTY, S_ROTOR_WEAK, S_ROTOR_SLOW, S_NO_TAIL_ROTOR, S_ROTOR_LOW, S_ROTOR_OFF, S_NO_SKIDS, S_HOVER, S_BIKE_PUSHED, S_BIKE_NO_ENGINE, S_BIKE_NO_DRIVE, S_BIKE_NO_STEER, S_BIKE_HEAVY, S_RIDE, S_CAR_PUSHED, S_CAR_NO_ENGINE, S_CAR_NO_DRIVE, S_CAR_FEW, S_CAR_NO_STEER, S_CAR_HEAVY, S_DRIVE,
  S_GLIDER, S_SINKS, S_NO_MOTOR, S_DRY, S_PADDLES, S_AMPHIBIAN, S_BOATING, S_ROCKET_PLANE, S_LAUNCH, S_NO_LAUNCH, S_NO_WINGS, S_TAIL_HEAVY, S_NOSE_HEAVY, S_NO_FIN, S_WEAK, S_CLIMBS, S_NO_GEAR, S_LOPSIDED, S_FLYABLE };
struct Say { i32 how, what, of; };
struct Look { // (all doubles, in src/bench.js LOOK's order; then what's to be said)
  double bike, boat, marine, waterline, car, rocket, vertical, grip, motors, driveWheels, wheels, heli, hover, rotors, tailRotors, mass; V3 com, col; double margin, stall, thrust, tw, wingArea, finArea, engines, props, jets, rockets, gear, floats, smoke; V3 ctrl; double sort, says; /* (sort: Sort, below) */
  Say say[1]; // (as many as there's room for)
};
// how much a part weighs for its size: a body by its volume, a wing by its area, an engine or wheels by its size squared, so that thrust and weight keep step
static double cbrt(double v) { return v == 1 ? 1 : __builtin_copysign(jexp(flog(ab(v)) / 3), v); }
static double bulk(V3 s) { const double c = cbrt(s.x * s.y * s.z); return c * c; } // (thrust grows so too)
static double grown(const Fact& f, V3 s) { return f.wing ? (f.fin() ? s.y : s.x) * s.z : f.eng() >= 0 || f.gear ? bulk(s) : s.x * s.y * s.z; }
static double weight(const Fact& f, V3 s) { return f.mass * grown(f, s); }
static double powerOf(const Part& p) { return p.power == p.power ? p.power : 1; }
// a surface once its part's sized: its normal still square to the stretched skin
static Face sized(const Face& a, V3 k) {
  if (k.x == 1 && k.y == 1 && k.z == 1) return a; Face o = a; const double s = len({a.s.x * k.x, a.s.y * k.y, a.s.z * k.z}), c = len({a.f.x * k.x, a.f.y * k.y, a.f.z * k.z});
  o.n = unit(V3{a.n.x / (k.x * k.x), a.n.y / (k.y * k.y), a.n.z / (k.z * k.z)}); o.area = a.area * s * c; o.chord = a.chord * c; if (a.ar == a.ar && a.ar) o.ar = hi(1, a.ar * s / c); return o;
}
// what kind of thing it is, from its parts alone
static bool rocketish(const Part* P, int n) { for (int i = 0; i < n; i++) if (const Fact* f = factOf(P[i].id)) if (f->rocket) return true; return false; }
static bool winged(const Part* P, int n) { for (int i = 0; i < n; i++) if (const Fact* f = factOf(P[i].id)) if (f->kind() == CAT_WING) return true; return false; }
static bool onRoad(const Part* P, int n) { // (road wheels and no wings: a land vehicle, whatever pushes it)
  bool w = false; for (int i = 0; i < n; i++) if (const Fact* f = factOf(P[i].id)) { if (f->kind() == CAT_WING || f->eng() == ENG_ROTOR) return false; if (f->gear && !f->floats && f->kind() == CAT_ROAD) w = true; } return w && !rocketish(P, n);
}
// the columns of a design's hulls in its own frame: b: the bottom of one, a: from there to its top; h, area: its length and plan area; n: how its bottom faces (none: not a bottom); side: how wide a strip of hull it stands for
struct Hull { V3 b, a, n; double h, area, side, part, bottom; };
static Vec<Hull> hulls(const Part* P, int n) {
  Vec<Hull> o; for (int i = 0; i < n; i++) { const Fact* f = factOf(P[i].id); if (!f || !f->boat) continue; const M34 M = placeOf(P[i]), W = back(M);
    for (int k = 0; k < (int)f->cols; k++) { const Col& c = COLS[(int)f->col + k]; const V3 b = on(M, {c.x, c.y0, c.z}), a = on(M, {c.x, c.y1, c.z}) - b, x = {M.m[0] * c.dx, M.m[4] * c.dx, M.m[8] * c.dx}, z = {M.m[2] * c.dz, M.m[6] * c.dz, M.m[10] * c.dz}; const double A = len(cross(x, z)), h = len(a); if (h < 1e-3 || A < 1e-5) continue;
      Hull H = {b, a, {}, h, A, len(z) / f->across, (double)i, c.bottom}; if (c.bottom) { const double* w = W.m; H.n = unit(V3{w[0] * c.nx + w[4] * c.ny + w[8] * c.nz, w[1] * c.nx + w[5] * c.ny + w[9] * c.nz, w[2] * c.nx + w[6] * c.ny + w[10] * c.nz}); } o.push(H); } }
  return o;
}
struct Afloat { double level; bool sinks; };
static Afloat afloat(const Vec<Hull>& H, double mass) { // (level and at rest: how high the water stands on it)
  double a = 1e30, b = -1e30, all = 0; for (int i = 0; i < H.n; i++) { const Hull& c = H[i]; const double y = c.b.y, t = y + c.a.y; a = lo(a, lo(y, t)); b = hi(b, hi(y, t)); all += c.area * c.h; }
  const double need = mass / 1000; if (need >= all) return {b, true};
  for (int k = 0; k < 40; k++) { const double m = (a + b) / 2; double v = 0; for (int i = 0; i < H.n; i++) { const Hull& c = H[i]; const double y = c.b.y, t = y + c.a.y, l = lo(y, t); v += c.area * c.h * clampd((m - l) / hi(1e-4, hi(y, t) - l), 0, 1); } if (v < need) a = m; else b = m; } return {(a + b) / 2, false};
}
// the player-facing kind of vehicle (src/vehicleKind.js KINDS): a car with real wings is a plane: it flies; a car or bike with a hull is an amphibian, not a boat
enum Sort { S_PLANE, S_HELI, S_ROCKET, S_CAR, S_BIKE, S_BOAT };
static int sortOf(bool boat, bool car, bool bike, bool heli, bool rocket, bool vertical, double wingArea) {
  if (boat && !car) return S_BOAT; if (bike) return S_BIKE; if (heli) return S_HELI; if (car && wingArea < 0.5) return S_CAR; if (rocket && vertical) return S_ROCKET; return S_PLANE;
}
static Look* look(const Part* P, int n, bool upright) {
  Look& L = *(Look*)aalloc(sizeof(Look) + (n + 16) * sizeof(Say)); memset((void*)&L, 0, sizeof(Look)); int ns = 0; const auto say = [&](int how, int what, int of = 0) { L.say[ns++] = {how, what, of}; };
  M34* M = anew<M34>(n + 1); for (int i = 0; i < n; i++) { const Fact* f = factOf(P[i].id); if (!f) continue; M[i] = placeOf(P[i]); const double w = weight(*f, P[i].size); L.mass += w; L.com = L.com + on(M[i], get(f->mid)) * w; }
  if (L.mass > 0) L.com = L.com * (1 / L.mass);
  double lift = 0, twist = 0, power = 0, spread = 0, latLift = 0, latThrust = 0; V3 rotor = {}; bool steers = false, boat = false; struct Wheel { double x, z, steer; } W[2]; memset(W, 0, sizeof W);
  for (int i = 0; i < n; i++) { const Part& p = P[i]; const Fact* f = factOf(p.id); if (!f) continue; const double* b = f->box; const V3 mid = on(M[i], {(b[0] + b[3]) * 0.5, (b[1] + b[4]) * 0.5, (b[2] + b[5]) * 0.5}); const double full = bulk(p.size) * powerOf(p); boat |= f->boat != 0; steers |= f->gear && f->steer;
    if (f->gear && !f->floats) { if (L.wheels < 2) W[(int)L.wheels] = {M[i].m[3], M[i].m[11], f->steer}; L.wheels++; if (f->drive) L.driveWheels++; }
    switch (f->eng()) {
      case ENG_NONE: break; case ENG_DRIVE: L.motors++; L.engines++; power += f->thrust * full; break; case ENG_TAIL: L.tailRotors++; break; case ENG_MARINE: L.engines++; L.marine++; break;
      case ENG_ROTOR: { L.engines++; L.rotors++; const double t = f->thrust * full; lift += t; rotor = rotor + mid * t; twist += p.mirror ? -t : t; break; }
      default: { L.engines++; (f->eng() == ENG_JET ? L.jets : f->eng() == ENG_ROCKET ? L.rockets : L.props)++; const double t = (f->ab ? f->ab : f->thrust) * full; L.thrust += t; latThrust += (mid.x - L.com.x) * t; } }
    if (f->gear) { L.gear++; if (f->floats && !f->skid) L.floats++; } if (f->smoke) L.smoke++;
    for (int k = 0; k < (int)f->surfs; k++) { const Face s = sized(FACES[(int)f->surf + k], p.size); const V3 nn = along(M[i], s.n), at = on(M[i], s.at), r = at - L.com, t = cross(r, nn); const double flat = ab(nn.y), eff = (s.ar < 4 ? 0.7 : 1) * (at.z > L.com.z + 2 ? 0.55 : 1); // (a tail flies in the wing's downwash)
      L.wingArea += s.area * flat; L.finArea += s.area * ab(nn.x); L.col = L.col + at * (s.area * flat * eff); spread += s.area * flat * eff; latLift += (at.x - L.com.x) * s.area * flat; L.ctrl = L.ctrl + V3{ab(t.x), ab(t.y), ab(t.z)} * s.area; } }
  double off = 0; if (lift > 0) { rotor = rotor * (1 / lift); off = hyp2(rotor.x - L.com.x, rotor.z - L.com.z); }
  const double G_ = 9.81, mg = L.mass * G_; L.hover = L.mass > 0 ? lift / mg : 0; L.heli = L.rotors > 0; L.car = (L.motors > 0 || onRoad(P, n)) && !L.heli; L.grip = L.mass > 0 ? power / mg : 0;
  // (two wheels in line down the middle: it rides like a motorbike, kern/made.h)
  L.bike = L.car && L.wheels == 2 && !(ab(W[0].x) > 0.2 || ab(W[1].x) > 0.2 || ab(W[0].x - W[1].x) > 0.15 || ab(W[0].z - W[1].z) < 0.6); const bool leads = W[0].z < W[1].z ? W[0].steer : W[1].steer;
  Afloat F = {0, false}; if (boat && !L.heli) { const Vec<Hull> H = hulls(P, n); if (H.n) { L.boat = 1; F = afloat(H, L.mass); L.waterline = F.level; } }
  L.col = spread > 0 ? L.col * (1 / spread) : L.com; L.margin = (L.col.z - L.com.z) / (L.wingArea > 0 ? sq(L.wingArea / 7) : 1); L.stall = L.wingArea > 0 ? sq((2 * L.mass * G_) / (1.225 * L.wingArea * 1.4)) : __builtin_inf(); L.tw = L.mass > 0 ? L.thrust / mg : 0;
  L.rocket = rocketish(P, n) && !L.heli && !L.car; L.vertical = upright || (L.rocket && !winged(P, n));
  // (what pushes one that no motor drives: 0 engines, 1 rockets, 2 jets)
  const int push = L.rockets && !L.jets && !L.props ? 1 : L.jets && !L.rockets && !L.props ? 2 : 0; const bool heavy = L.motors && L.grip < 0.25 && L.driveWheels;
  if (!n) say(INFO, S_EMPTY);
  else {
    if (L.heli) {
      const bool spins = ab(twist) > lift * 0.2 && !L.tailRotors; if (L.hover < 1.05) say(BAD, S_ROTOR_WEAK); else if (L.hover < 1.3) say(WARN, S_ROTOR_SLOW); if (spins) say(BAD, S_NO_TAIL_ROTOR); if (rotor.y < L.com.y) say(WARN, S_ROTOR_LOW); if (off > 0.4) say(WARN, S_ROTOR_OFF); if (!L.gear) say(INFO, S_NO_SKIDS);
      if (L.hover >= 1.05 && rotor.y >= L.com.y && off <= 0.4 && !spins) say(GOOD, S_HOVER);
    } else if (L.bike) {
      if (!L.motors && L.thrust > 0) say(INFO, S_BIKE_PUSHED, push); else if (!L.motors && !L.marine) say(WARN, S_BIKE_NO_ENGINE); else if (L.motors && !L.driveWheels) say(BAD, S_BIKE_NO_DRIVE);
      if (!leads) say(WARN, S_BIKE_NO_STEER); if (heavy) say(WARN, S_BIKE_HEAVY); if (L.motors && L.driveWheels && leads) say(GOOD, S_RIDE);
    } else if (L.car) {
      if (!L.motors && L.thrust > 0) say(INFO, S_CAR_PUSHED, push); else if (!L.motors && !L.marine) say(WARN, S_CAR_NO_ENGINE); else if (L.motors && !L.driveWheels) say(BAD, S_CAR_NO_DRIVE); else if (L.wheels < 3) say(WARN, S_CAR_FEW);
      if (L.driveWheels && !steers) say(WARN, S_CAR_NO_STEER); if (heavy) say(WARN, S_CAR_HEAVY); if (L.motors && L.driveWheels && L.wheels >= 3) say(GOOD, S_DRIVE);
    } else if (!L.engines && !L.boat) say(INFO, S_GLIDER);
    if (L.boat) { // (a hull floats it, whatever else it is: a car with one drives on land and floats on water)
      const bool paddles = L.car && L.motors > 0; bool wet = false; if (F.sinks) say(BAD, S_SINKS); if (!L.marine && !paddles) say(BAD, S_NO_MOTOR);
      for (int i = 0; i < n; i++) { const Fact* f = factOf(P[i].id); if (!f || f->eng() != ENG_MARINE) continue; if (on(M[i], get(f->prop)).y < F.level - 0.05) wet = true; else say(WARN, S_DRY, P[i].id); }
      if (L.car && !F.sinks) say(GOOD, paddles && !L.marine ? S_PADDLES : S_AMPHIBIAN); else if (L.marine && !F.sinks && wet) say(GOOD, S_BOATING);
    }
    if (L.rocket && !L.vertical) say(INFO, S_ROCKET_PLANE); const bool plane = !L.heli && !(L.car && L.wingArea < 0.5) && !L.vertical && !L.boat; // (a rocket launches standing up)
    if (L.vertical && L.engines) { if (L.tw > 1.1) say(GOOD, S_LAUNCH); else say(BAD, S_NO_LAUNCH); }
    if (plane) {
      if (L.wingArea < 0.5) say(BAD, S_NO_WINGS); if (L.wingArea > 0.5 && L.margin < -0.02) say(BAD, S_TAIL_HEAVY); else if (L.margin > 0.6) say(WARN, S_NOSE_HEAVY); if (L.finArea < 0.4 && L.wingArea > 0.5) say(WARN, S_NO_FIN); if (L.tw > 0 && L.tw < 0.18) say(WARN, S_WEAK); if (L.tw > 1.2) say(GOOD, S_CLIMBS);
      if (!L.gear) say(INFO, S_NO_GEAR); if (ab(latLift) > L.wingArea * 0.4 || ab(latThrust) > L.thrust * 0.3) say(WARN, S_LOPSIDED); if (L.stall < 40 && L.tw > 0.2 && L.margin >= -0.02 && L.margin <= 0.6 && L.finArea >= 0.4) say(GOOD, S_FLYABLE);
    }
  }
  L.sort = sortOf(L.boat != 0, L.car != 0, L.bike != 0, L.heli != 0, L.rocket != 0, L.vertical != 0, L.wingArea); L.says = ns; return &L;
}

// ---- a part put where a tap met the vehicle: at p, the surface facing n. A wing or a fin goes 4 cm in, wheels 5; anything else rests on it by its box, a tenth of it sunk. All to 5 cm, and to the middle within 15
static Part laid(int id, V3 p, V3 n) {
  const Fact& f = FACTS[id]; Part o = {id, 0, (i32)f.colour, -1, {}, {0, 0, 0, 1}, {1, 1, 1}, NIL, NIL};
  if (f.on() == ON_WING) { o.at = p + n * -0.04; o.mirror = n.x < -0.3 || (ab(n.x) <= 0.3 && p.x < -0.1); }
  else if (f.on() == ON_FIN) { o.at = p + n * -0.04; if (hyp2(n.x, n.y) > 0.5) { const double a = jround(jatan2(-n.x, n.y) / DEG / 45) * 45; if (a) o.q = {0, 0, fsin(a * DEG / 2), fcos(a * DEG / 2)}; } } // (square to the skin, in steps of 45 degrees)
  else if (f.on() == ON_GEAR) o.at = p + n * -0.05;
  else { const double* b = f.solid; o.at = p + n * ((ab(n.x) * (b[3] - b[0]) + ab(n.y) * (b[4] - b[1]) + ab(n.z) * (b[5] - b[2])) * 0.5 * 0.9) - V3{(b[0] + b[3]) * 0.5, (b[1] + b[4]) * 0.5, (b[2] + b[5]) * 0.5}; }
  o.at = {ab(o.at.x) < 0.15 ? 0 : jround(o.at.x * 20) / 20, jround(o.at.y * 20) / 20, jround(o.at.z * 20) / 20}; return o;
}

// ---- the design on the bench, and what's done to it
struct Was { Part* p; i32 n; };
struct Surf { V3 want; double flap, delta; };
struct Bench {
  List<Part> P; List<Was> undo, redo; List<Part> built, shown; List<Surf> S; i32 chosen, sym, ver, upright, flaps; double demo; V3 stick, com, col; double lift, thrust, tw; /* (as last looked at) */
  static const int DEEP = 80;
  static void end(List<Was>& L) { for (int i = 0; i < L.n; i++) hfree(L.p[i].p); L.n = 0; }
  static void copy(List<Part>& L, const Part* p, int n) { L.n = 0; for (int i = 0; i < n; i++) L.add() = p[i]; }
  void keep(List<Was>& L) { if (L.n == DEEP) { hfree(L.p[0].p); for (int i = 1; i < L.n; i++) L.p[i - 1] = L.p[i]; L.n--; } Was& w = L.add(); w.n = P.n; w.p = (Part*)halloc(P.n * sizeof(Part) + 8); memcpy(w.p, P.p, P.n * sizeof(Part)); }
  void mark() { keep(undo); end(redo); }
  bool turnBack(List<Was>& a, List<Was>& b) { if (!a.n) return false; keep(b); const Was w = a.p[--a.n]; copy(P, w.p, w.n); hfree(w.p); chosen = -1; ver++; return true; }
  bool has(int i) const { return i >= 0 && i < P.n; }
  // i and all that hangs on it, in order; into a list that may have some already
  void tree(int i, Vec<i32>& o) const { const int a = o.n; const auto in = [&](int k) { for (int q = a; q < o.n; q++) if (o[q] == k) return true; return false; }; o.push(i); for (int k = a; k < o.n; k++) for (int j = 0; j < P.n; j++) if (P.p[j].parent == o[k] && !in(j)) o.push(j); }
  int find(const Part& c, int but = -1) const { for (int j = 0; j < P.n; j++) if (j != but && same(c, P.p[j])) return j; return -1; }
  // the mirror twin of i (one rooted on the middle has its twin there too: they differ in being mirrored)
  int twin(int i) const { if (!has(i)) return -1; const Part& p = P.p[i]; for (int j = 0; j < P.n; j++) { const Part& q = P.p[j]; if (j != i && q.id == p.id && q.mirror != p.mirror && ab(q.at.x + p.at.x) < 0.02 && ab(q.at.y - p.at.y) < 0.02 && ab(q.at.z - p.at.z) < 0.02) return j; } return -1; }
  struct Set { i32 n, sym, j[3], k[3]; Axis ax; }; // (the copies of a part: which, and how each is made of it)
  Set setBy(int i, int s, Axis ax) const { Set o = {0, s, {}, {}, ax}; if (s == 2) { const int j = twin(i); if (j >= 0) { o.j[0] = j; o.n = 1; } } else if (s > 2 && offAxis(P.p[i], s, ax) >= 0.12) for (int k = 0; k < s - 1; k++) { const int j = find(copyOf(P.p[i], s, k, ax), i); if (j >= 0) { o.j[o.n] = j; o.k[o.n++] = k; } } return o; }
  // the set part i belongs to: by the symmetry chosen first, then the others, the first whose copies are all there (so that a pair of wings stays a pair while four fins are being put on); none with symmetry off
  Set set(int i, int s) const { if (!has(i) || !s) return {}; const Axis ax = axisOf(P.p, P.n); const Set a = setBy(i, s, ax); if (a.n == s - 1) return a; for (int o = 4; o >= 2; o--) if (o != s) { const Set b = setBy(i, o, ax); if (b.n == o - 1) return b; } return a; }
  Set set(int i) const { return set(i, sym); }
  template <class F> bool edit(bool first, F f) { if (!has(chosen)) return false; if (first) mark(); const Set s = set(chosen); f(P.p[chosen]); for (int c = 0; c < s.n; c++) { Part m = copyOf(P.p[chosen], s.sym, s.k[c], s.ax); m.parent = P.p[s.j[c]].parent; P.p[s.j[c]] = m; } ver++; return true; }
  // the parts marked gone; one whose parent went hangs on the root
  void drop(const u8* gone) { i32* to_ = anew<i32>(P.n + 1); int n = 0; for (int i = 0; i < P.n; i++) to_[i] = gone[i] ? -1 : n++; for (int i = 0; i < P.n; i++) if (!gone[i]) { Part p = P.p[i]; p.parent = has(p.parent) ? to_[p.parent] : -1; if (p.parent < 0) p.parent = 0; P.p[to_[i]] = p; } chosen = has(chosen) ? to_[chosen] : -1; P.n = n; if (n) P.p[0].parent = -1; ver++; }
  void dropSet(int i, const Set& s, bool too) { u8* g = azero<u8>(P.n + 1); Vec<i32> L; if (too) tree(i, L); for (int c = 0; c < s.n; c++) tree(s.j[c], L); for (int k = 0; k < L.n; k++) if (too || L[k] != i) g[L[k]] = 1; drop(g); }
  // the size of i along the axes in `which` (a bit each); what's on it rides its surface, and what's on that goes along with it
  void resize(int i, int which, double v) {
    const M34 old = placeOf(P.p[i]); V3 s = P.p[i].size; for (int k = 0; k < 3; k++) if (which >> k & 1) at(s, k) = v; if (ab(s.x - 1) < 1e-6 && ab(s.y - 1) < 1e-6 && ab(s.z - 1) < 1e-6) s = {1, 1, 1}; P.p[i].size = s; const M34 T = after(placeOf(P.p[i]), back(old));
    for (int c = 0; c < P.n; c++) if (P.p[c].parent == i && c != i) { const V3 a = P.p[c].at, d = on(T, a) - a; Vec<i32> L; tree(c, L); for (int k = 0; k < L.n; k++) if (L[k] != i) P.p[L[k]].at = to(P.p[L[k]].at + d, 1e4); }
  }
  // part i's copies for symmetry s, with all that's on it. A copy hangs on its parent's own copy where there is one, else on the same parent
  void addCopies(int i, int s) {
    const Part p = P.p[i]; const Axis ax = axisOf(P.p, P.n); int n = 0; const Fact* f = factOf(p.id); if (s == 2) n = ab(p.at.x) > 0.12 || (f && f->on() == ON_WING && twin(i) < 0); else if (s > 2 && offAxis(p, s, ax) > 0.12) n = s - 1; if (!n) return; Vec<i32> L; tree(i, L); i32* now = anew<i32>(P.n + 1);
    for (int k = 0; k < n; k++) { const int pj = has(p.parent) ? find(copyOf(P.p[p.parent], s, k, ax)) : -1; for (int q = 0; q < L.n; q++) { Part m = copyOf(P.p[L[q]], s, k, ax); m.parent = !q ? (pj >= 0 ? pj : p.parent) : now[P.p[L[q]].parent]; now[L[q]] = P.n; P.add() = m; } }
  }
  // part k's own box, stood as the vehicle's shown (R), added to b
  void boxed(int k, const M34& R, double* b) const { const Fact* f = factOf(P.p[k].id); if (!f) return; const M34 M = after(R, placeOf(P.p[k])); for (int c = 0; c < 8; c++) { const V3 v = on(M, {f->box[c & 1 ? 3 : 0], f->box[c & 2 ? 4 : 1], f->box[c & 4 ? 5 : 2]}); b[0] = lo(b[0], v.x); b[1] = lo(b[1], v.y); b[2] = lo(b[2], v.z); b[3] = hi(b[3], v.x); b[4] = hi(b[4], v.y); b[5] = hi(b[5], v.z); } }
  static void none(double* b) { b[0] = b[1] = b[2] = 1e30; b[3] = b[4] = b[5] = -1e30; }
  // the chosen part's middle put level with its parent's (or the whole vehicle's) along one axis as shown (turned by q). A set moved onto the axis it's copied about would sit inside itself: one of it is kept
  bool align(int axis, bool all, Qt q) {
    const int i = chosen; if (!has(i)) return false; const M34 R = linear(q, {0, 0, 0}, {1, 1, 1}); double a[6], b[6]; none(a); none(b); boxed(i, R, a); if (!all && has(P.p[i].parent)) boxed(P.p[i].parent, R, b); else for (int k = 0; k < P.n; k++) boxed(k, R, b); if (a[0] > a[3] || b[0] > b[3]) return false;
    V3 d = {0, 0, 0}; at(d, axis) = (b[axis] + b[3 + axis]) * 0.5 - (a[axis] + a[3 + axis]) * 0.5; if (len(d) < 0.002) return false; const V3 dd = rot(d, inv(q)); const Set s = set(i); mark(); edit(false, [&](Part& p) { p.at = to(p.at + dd, 1e3); }); if (!s.n) return true;
    none(a); boxed(i, R, a); const V3 mid = rot({(a[0] + a[3]) * 0.5, (a[1] + a[4]) * 0.5, (a[2] + a[5]) * 0.5}, inv(q)); const Axis ax = axisOf(P.p, P.n); if ((s.n == 1 ? ab(mid.x) : hyp2(mid.x - ax.x, mid.y - ax.y)) < 0.05) dropSet(i, s, false); return true;
  }
  // ---- the control check: a parked vehicle's surfaces moved by the keys as they would be in flight, or once through all of them
  void aim() {
    S.n = 0; V3 most = {1e-6, 1e-6, 1e-6}; for (int i = 0; i < P.n; i++) { const Part& p = P.p[i]; const Fact* f = factOf(p.id); if (!f) continue; const M34 M = placeOf(p);
      for (int k = 0; k < (int)f->surfs; k++) { const Face s = sized(FACES[(int)f->surf + k], p.size); const V3 t = cross(on(M, s.at) - com, along(M, s.n)); const double l = len(t); Surf& o = S.add(); o.want = {0, 0, 0}; o.flap = (int)s.role == R_FLAP && f->flaps; o.delta = 0;
        if (!(l < 0.05 || (int)s.role == R_FIXED || (int)s.role == R_FLAP)) { o.want = {t.x / l, -t.y / l, -t.z / l}; for (int c = 0; c < 3; c++) at(most, c) = hi(at(most, c), ab(at(o.want, c))); } } }
    for (int i = 0; i < S.n; i++) for (int c = 0; c < 3; c++) { double& w = at(S.p[i].want, c); w /= at(most, c); if (ab(w) < 0.12) w = 0; }
  }
  // keys held: a bit each: nose up, nose down, roll right, roll left, turn right, turn left -> whether anything still moves
  bool check(double dt, int held, int& notch) {
    static const i8 T[9][4] = {{0, 0, 0, 0}, {0, 1, 0, 0}, {0, -1, 0, 0}, {1, 0, 0, 0}, {-1, 0, 0, 0}, {0, 0, 1, 0}, {0, 0, -1, 0}, {0, 0, 0, 3}, {0, 0, 0, 0}}; static const double FLAP[4] = {0, 0.18, 0.35, 0.6}; // (pitch, roll, yaw, flaps)
    V3 to_ = {(double)((held & 1) - (held >> 1 & 1)), (double)((held >> 4 & 1) - (held >> 5 & 1)), (double)((held >> 2 & 1) - (held >> 3 & 1))}; notch = flaps; // (pitch, yaw, roll: as `want` is)
    if (demo > 0) { demo += dt; const int i = (int)(demo / 0.7); if (i > 8) demo = 0; else { to_ = {(double)T[i][0], (double)T[i][2], (double)T[i][1]}; notch = T[i][3]; } }
    const double k = lo(1, dt * 6); bool m = demo > 0 || held; for (int c = 0; c < 3; c++) { double& v = at(stick, c); v = mix(v, at(to_, c), k); if (ab(v - at(to_, c)) > 0.002) m = true; }
    for (int i = 0; i < S.n; i++) { Surf& s = S.p[i]; const double w = cl1(dot(stick, s.want)) * 0.38 + (s.flap ? FLAP[notch] : 0); s.delta = mix(s.delta, w, k); if (ab(s.delta - w) > 0.002) m = true; } return m;
  }
};
static Bench B;
static bool apart(const Part& a, const Part& b) { const auto ne = [](double x, double y) { return !(x == y || (x != x && y != y)); }; return a.id != b.id || a.mirror != b.mirror || a.colour != b.colour || a.parent != b.parent || ne(a.power, b.power) || ne(a.burn, b.burn); } // (more than where it is, how it's turned and its size)
EX(benchFacts) int benchFacts(const double* f, int n, const double* s, int ns, const double* c, int nc) { AtHome home; const auto stay = [](const double* p, int k) { double* q = (double*)halloc(k * 8 + 8); memcpy(q, p, k * 8); return q; }; FACTS = (const Fact*)stay(f, n * sizeof(Fact) / 8); FACES = (const Face*)stay(s, ns * sizeof(Face) / 8); COLS = (const Col*)stay(c, nc * sizeof(Col) / 8); nFact = n; static_assert(sizeof(Part) == 112); return sizeof(Fact) | sizeof(Face) << 12 | sizeof(Col) << 20; }
// any design looked at: its parts at P; and a part's mirror image, one's place, its columns of hull
EX(benchLook) const Look* benchLook(const Part* P, int n, int upright) { return look(P, n, upright); }
EX(benchKind) int benchKind(const Part* P, int n) { return rocketish(P, n) | onRoad(P, n) << 1 | winged(P, n) << 2; }
EX(benchHulls) const double* benchHulls(const Part* P, int n) { const Vec<Hull> H = hulls(P, n); double* o = anew<double>(1 + H.n * sizeof(Hull) / 8); o[0] = H.n; memcpy(o + 1, H.p, H.n * sizeof(Hull)); return o; }
EX(benchLaid) const Part* benchLaid(int id, const double* p, const double* n) { Part* o = anew<Part>(1); *o = laid(id, get(p), get(n)); return o; }
// the one on the bench. Its state: where its parts are, how many, the chosen one, the symmetry, how many steps back and forward there are, and a number that goes up at each change
EX(benchLoad) void benchLoad(const Part* P, int n, int upright) { B.end(B.undo); B.end(B.redo); B.copy(B.P, P, n); B.chosen = -1; B.upright = upright; B.ver++; }
EX(benchNew) void benchNew() { B.sym = 2; B.flaps = 0; B.demo = 0; B.stick = {0, 0, 0}; }
EX(benchState) const i32* benchState() { i32* o = anew<i32>(7); o[0] = (i32)(uptr)B.P.p; o[1] = B.P.n; o[2] = B.chosen; o[3] = B.sym; o[4] = B.undo.n; o[5] = B.redo.n; o[6] = B.ver; return o; }
EX(benchChoose) void benchChoose(int i) { B.chosen = i; }
EX(benchSym) void benchSym(int s) { B.sym = s; }
EX(benchBack) int benchBack(int fwd) { return fwd ? B.turnBack(B.redo, B.undo) : B.turnBack(B.undo, B.redo); }
EX(benchNow) const Look* benchNow() { const Look* L = look(B.P.p, B.P.n, B.upright); B.com = L->com; B.col = L->col; B.lift = L->wingArea; B.thrust = L->thrust; B.tw = L->tw; return L; }
// what set part i is in: [its symmetry, how many copies, each]
EX(benchSet) const i32* benchSet(int i) { const Bench::Set s = B.set(i); i32* o = azero<i32>(5); o[0] = s.sym; o[1] = s.n; for (int k = 0; k < s.n; k++) o[2 + k] = s.j[k]; return o; }
EX(benchTwin) int benchTwin(int i) { return B.twin(i); }
// edits of the chosen part and its copies; first: a step to go back to (not each move of one drag)
EX(benchMove) int benchMove(const double* v, int first) { const V3 p = to(get(v), 1e3); return B.edit(first, [&](Part& a) { a.at = p; }); }
EX(benchTurn) int benchTurn(const double* q, int first) { return B.edit(first, [&](Part& a) { a.q = *(const Qt*)q; }); }
EX(benchAngles) const double* benchAngles() { double* o = azero<double>(3); if (B.has(B.chosen)) { const V3 a = to(angles(B.P.p[B.chosen].q), 10); o[0] = a.x; o[1] = a.y; o[2] = a.z; } return o; }
// turned from q about one of the vehicle's axes as it's shown (as: how it's stood)
EX(benchSpin) int benchSpin(const double* q, int axis, double deg, const double* as, int first) { V3 a = {0, 0, 0}; at(a, axis) = 1; const Qt t = mul(turnAbout(rot(a, inv(*(const Qt*)as)), deg * DEG), *(const Qt*)q); return B.edit(first, [&](Part& p) { p.q = t; }); }
EX(benchTune) int benchTune(int burn, double v, double stock, int first) { return B.edit(first, [&](Part& p) { (burn ? p.burn : p.power) = ab(v - stock) < 1e-6 ? NIL : to(v, 100); }); }
EX(benchSize) int benchSize(int which, double v, int first) { if (!B.has(B.chosen)) return 0; if (first) B.mark(); const Bench::Set s = B.set(B.chosen); B.resize(B.chosen, which, v); for (int k = 0; k < s.n; k++) B.resize(s.j[k], which, v); B.ver++; return 1; }
EX(benchFlip) int benchFlip() { return B.edit(true, [&](Part& p) { p.mirror = !p.mirror; }); }
EX(benchPaint) int benchPaint(int c) { return B.edit(true, [&](Part& p) { p.colour = c; }); }
EX(benchAlign) int benchAlign(int axis, int all, const double* as) { return B.align(axis, all, *(const Qt*)as); }
EX(benchCut) int benchCut() { const int i = B.chosen; if (!B.has(i)) return 0; B.mark(); if (!i) { B.P.n = 0; B.ver++; } else B.dropSet(i, B.set(i), true); B.chosen = -1; return 1; }
EX(benchClear) void benchClear() { B.mark(); B.P.n = 0; B.chosen = -1; B.ver++; }
// a part put on where a tap met part `onto` (p, n: none: the first one, in the middle), its copies too
EX(benchPlace) int benchPlace(int id, const double* p, const double* n, int onto) {
  if (id < 0 || id >= nFact) return 0; B.mark(); Part a = p ? laid(id, get(p), get(n)) : Part{id, 0, (i32)FACTS[id].colour, -1, {}, {0, 0, 0, 1}, {1, 1, 1}, NIL, NIL}; a.parent = B.P.n ? (onto > 0 ? onto : 0) : -1; B.P.add() = a; const int i = B.P.n - 1; B.addCopies(i, B.sym); B.chosen = i; B.ver++; return 1;
}
EX(benchAllows) int benchAllows(int s) { return s <= 2 || rocketish(B.P.p, B.P.n); } // (three and four round the body are for a rocket)
// a symmetry chosen; the chosen part's set made over to it -> whether there was one
EX(benchApply) int benchApply(int s) { if (!(s == 0 || (s >= 2 && s <= 4)) || !benchAllows(s)) return 0; B.sym = s; if (!B.has(B.chosen)) return 0; B.mark(); B.dropSet(B.chosen, B.set(B.chosen, 4), false); if (s) B.addCopies(B.chosen, s); B.ver++; return 1; }
// the vehicle was built as the design is now; since then: [how many parts moved since this was last asked, then each: which, how it has moved since it was built], or null: more than that changed. one: just that part, and nothing's noted
EX(benchBuilt) void benchBuilt() { B.copy(B.built, B.P.p, B.P.n); B.copy(B.shown, B.P.p, B.P.n); }
static bool moved(const Part& a, const Part& b) { const double *p = &a.at.x, *q = &b.at.x; for (int k = 0; k < 10; k++) if (p[k] != q[k]) return true; return false; } // (place, turn, size)
static M34 between(const Part& a, const Part& b) { return after(placeOf(a), back(placeOf(b))); }
// how part i has moved since it was built (more than that changed: not at all)
static M34 since(int i) { const M34 none = {{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0}}; if (B.built.n != B.P.n) return none; for (int k = 0; k < B.P.n; k++) if (apart(B.P.p[k], B.built.p[k])) return none; return between(B.P.p[i], B.built.p[i]); }
struct Moved { double part; double m[12]; };
EX(benchMoved) const double* benchMoved(int one) {
  if (B.built.n != B.P.n) return 0; for (int i = 0; i < B.P.n; i++) if (apart(B.P.p[i], B.built.p[i])) return 0; Vec<Moved> L; for (int i = 0; i < B.P.n; i++) { if (one >= 0 && i != one) continue; const Part &a = B.P.p[i], &b = B.built.p[i]; if (one < 0) { if (!moved(a, B.shown.p[i])) continue; B.shown.p[i] = a; } Moved& m = *L.add(1); m.part = i; const M34 T = between(a, b); memcpy(m.m, T.m, 96); }
  double* o = anew<double>(1 + L.n * 13); o[0] = L.n; memcpy(o + 1, L.p, L.n * sizeof(Moved)); return o;
}
// the control check. aim: which way each surface goes for each control; again: from rest; play: through them all once; step -> [still moving, pitch, yaw, roll, the flaps' notch, how many surfaces, each one's angle]
EX(checkAim) void checkAim(int again) { double* d = anew<double>(B.S.n + 1); const int n = B.S.n; for (int i = 0; i < n; i++) d[i] = B.S.p[i].delta; B.aim(); if (!again && n == B.S.n) for (int i = 0; i < n; i++) B.S.p[i].delta = d[i]; }
EX(checkPlay) void checkPlay() { B.demo = 0.001; }
EX(checkKey) void checkKey(int flaps) { B.demo = 0; if (flaps) B.flaps = (B.flaps + 1) % 4; }
EX(checkStep) const double* checkStep(double dt, int held) { double* o = anew<double>(6 + B.S.n); int notch; o[0] = B.check(dt, held, notch); o[1] = B.stick.x; o[2] = B.stick.y; o[3] = B.stick.z; o[4] = notch; o[5] = B.S.n; for (int i = 0; i < B.S.n; i++) o[6 + i] = B.S.p[i].delta; return o; }
}
}

// The hangar's own work over the bench (bench.h): the camera that goes round the vehicle, what a finger or a mouse does, what's being put on, the marks over it, when it's to be built again
// and when a frame is to be drawn. The page (src/hangar.js) has the menus, the sounds and the built vehicle.
//   point, wheel, key   what the player does goes in as it comes. Where it takes knowing what of the vehicle lies under the pointer they say RAY: whoever has the built vehicle finds what
//                       that ray (out.ray) meets and says so (met), and is told what came of it
//   frame               once a frame: all of it moved on -> whether to draw, and whether the vehicle is due to be built whole again
//   build, built, held  it's to be built (how); it was, and stands here (its boxes in); its parts were only moved
// What there is to show is in Out. And the hangar's light at an hour of the day (hour), with the sun's shafts and the dust in them, and what of it falls on the floor (floorOf).
#pragma once
#include "bench.h"
#include "orbit.h"
#include "shed.h"
#include "weather.h"
namespace game { namespace bench {
static const double HALL_W = 48, HALL_D = 40, EAVES = 16, TOP_ = 21, DOOR0 = -20, DOOR1 = 28, DOOR_H = 15; // (src/hangarEnv.js HW, HD, EAVE, RIDGE, DOOR)
struct Span { V3 a, b; bool none() const { return b.x < a.x || b.y < a.y || b.z < a.z; } V3 mid() const { return (a + b) * 0.5; } bool holds(V3 p) const { return p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y && p.z >= a.z && p.z <= b.z; }
  void take(const Span& o) { a = {lo(a.x, o.a.x), lo(a.y, o.a.y), lo(a.z, o.a.z)}; b = {hi(b.x, o.b.x), hi(b.y, o.b.y), hi(b.z, o.b.z)}; } };
static double part_(V3 v, int k) { return k == 0 ? v.x : k == 1 ? v.y : v.z; }
static_assert(sizeof(Surf) == 40, "src/controlCheck.js reads one so");
struct Hangar {
  enum { DOWN, MOVE, UP, LOST }; // (what a pointer did)
  enum { DRAW = 1, RAY = 2, CATCH = 4, PLACE = 8, MISS = 16, CHOSE = 32, WHOLE = 64, FOOT = 128 }; // (what comes back. CATCH: the pointer's to be followed off the canvas; WHOLE: build it whole; FOOT: it stands on other ground)
  enum { QUICK = 1, LIT = 2, REFIT = 4 }; // (how to build)
  struct In { double on, holding, dots, flies, posed; } in; // (open; a button or a slider held; the balance marks wanted; there's a vehicle to move the controls of; its people moved since the last frame)
  struct Out {
    V3 at; Qt q; double near, aspect; V3 mid; double minD, maxD; V3 core; double R; // (the camera, what it goes round, how near and far it may; the ball the vehicle's in)
    double y, up; V3 ray, along; double chosen; // (how high it stands, nose up or not; the ray asked about; the part chosen)
    double ghost; V3 gAt; Qt gQ; double flip, clear; double box; V3 bMid, bSize; // (what's being put on, how see-through; round the chosen part)
    double dots; V3 com, col; Qt push; double lifts, pushes, length; double foot[6], stands; double pitch, yaw, roll, flaps, turns; // (the balance marks: the thrust's arrow; the ground it darkens; the control check: its stick, and where its surfaces' Surf are, as an address)
  } out;
  Orbit O; Qt G; i32 placing, asked, part, stir, moving, held; double px, py, pt, pressed, due, last; V3 hitP, hitN; // (stir: something to draw; due: when it's to be built whole, -1 not; last: when it was last built)
  double hv, hL; V3 h0, hu; Qt hq; i32 hMove, hAxis; // (a button held: how far by now, how far it may go; from where, which way)

  void begin() { memset((void*)this, 0, sizeof *this); O.begin({14, 7, 16}, 45); O.maxPhi = PI * 0.97; O.minD = 3; O.maxD = 150; /* (it can swing under: the floor is one-sided) */ G = {0, 0, 0, 1}; placing = -1; due = -1; last = -1e9; out.near = 0.1; out.core = {0, 1.5, 0}; out.R = 4; out.chosen = -1; say(); }
  void say() { out.at = O.at; out.q = O.q; out.mid = O.mid; out.aspect = O.aspect; out.minD = O.minD; out.maxD = O.maxD; }
  V3 shown(V3 p) const { return rot(p, G) + V3{0, out.y, 0}; } // (from the design to where it stands)

  // ---- the camera and the vehicle. It can't go in through big planes (a little inside the ball round it, about where the skin is) nor so far that it's a small thing in the middle; what's nearer than
  // `near` isn't drawn: close to it fine detail unclipped, far from it better depth
  double whole() const { const double v = O.fov * PI / 180, h = 2 * jatan(ftan(v / 2) * O.aspect); return out.R / fsin(lo(v, h) / 2) * 1.04; } // (how far off the ball just fills the narrower way)
  void far() { O.maxD = hi(30, whole() * 2.5); }
  bool near(bool now) { const double n = clampd((len(O.at - out.core) - out.R) * 0.35, 0.05, 1.5); if (!now && ab(n - out.near) <= out.near * 0.08) return false; out.near = n; return true; }
  void fit(const Span& b) { if (b.none()) return; out.core = b.mid(); out.R = len(b.b - b.a) * 0.5; O.minD = hi(1.2, out.R * 0.55); far(); near(true); }
  void resize(double aspect) { O.aspect = aspect; far(); stir = 1; say(); }
  // how far the camera can go from the vehicle along d: inside the walls, under the trusses, not in the office block
  double room(V3 d, double want) const {
    const V3 c = out.core; const double lim[3] = {HALL_W - 3, EAVES - 3, HALL_D - 3}; double t = INF; for (int k = 0; k < 3; k++) { const double v = part_(d, k); if (ab(v) >= 1e-6) t = lo(t, ((v > 0 ? lim[k] : k == 1 ? 0.5 : -lim[k]) - part_(c, k)) / v); }
    const V3 q = c + d * lo(t, want); return q.x > 15 && q.z > 24 ? lo(t, 0) : t;
  }
  // the usual view, three quarters from above; one too big for that in here from lower down, so that the walls don't push the camera up into the lamps (the ball is roomy: 85 % of its distance shows it all)
  void show(const Span& b) {
    stir = 1; if (b.none()) { O.mid = {0, 1.5, 0}; say(); return; } fit(b); O.mid = out.core; const double want = hi(8, whole() * 0.85); static const double E[4] = {0.45, 0.32, 0.22, 0.14}; V3 dir = {}; double best = -1;
    for (int k = 0; k < 8; k++) { const V3 d = unit(V3{k < 4 ? 0.75 : -0.75, E[k & 3], 0.85}); const double t = room(d, want); if (t >= want) { dir = d; break; } if (t > best) { best = t; dir = d; } }
    O.at = out.core + dir * lo(want, hi(room(dir, want), 1)); O.turn(); near(true); say();
  }
  // kept inside the shell and out of the office block: pulled in along the line to what it looks at
  bool inside() {
    static const Span ROOM = {{-HALL_W + 0.8, -60, -HALL_D + 0.8}, {HALL_W - 0.8, EAVES + 2, HALL_D - 0.8}}, OFFICE = {{17.2, -1, 26}, {HALL_W, 7.6, HALL_D}}; const V3 o = O.mid, v = O.at - o; const double far_ = len(v); if (far_ < 1e-4) return false; const V3 d = v * (1 / far_); double t = far_;
    if (ROOM.holds(o)) for (int k = 0; k < 3; k++) { const double s = part_(d, k); if (ab(s) >= 1e-6) t = lo(t, (part_(s > 0 ? ROOM.b : ROOM.a, k) - part_(o, k)) / s); }
    if (!OFFICE.holds(o)) { double a = -INF, b = INF; for (int k = 0; k < 3; k++) { const double s = part_(d, k), p = part_(OFFICE.a, k) - part_(o, k), q = part_(OFFICE.b, k) - part_(o, k); if (s == 0) { if (p > 0 || q < 0) a = INF; continue; } a = hi(a, lo(p / s, q / s)); b = lo(b, hi(p / s, q / s)); } if (a <= b && b >= 0) t = lo(t, (a >= 0 ? a : b) - 0.4); }
    if (t >= far_ - 1e-3) return false; O.at = o + d * hi(0.5, t); return true;
  }

  // ---- the player. x, y: on the canvas, w x h; button: Orbit.down's; other: Ctrl, Shift or the Apple key
  int ask(int why, double x, double y, double w, double h) { asked = why; out.ray = O.at; out.along = O.through(x / w * 2 - 1, 1 - y / h * 2); return RAY; }
  int point(int what, double id, double x, double y, double w, double h, int button, bool other, double now) {
    if (what == DOWN) { if (!in.on) return 0; const bool first = O.down(id, x, y, button, other); pressed = 1; px = x; py = y; pt = now; return first ? CATCH : 0; }
    if (what == MOVE) { if (!in.on) return 0; const int r = placing >= 0 ? ask(MOVE, x, y, w, h) : 0; if (O.move(id, x, y, button < 0, h)) stir = 1; say(); return r; }
    int r = 0; if (what == UP && in.on && pressed) { pressed = 0; if (hyp2(x - px, y - py) <= 8 && now - pt <= 600) r = ask(UP, x, y, w, h); } O.up(id); return r; // (a tap: hardly moved, soon over)
  }
  bool wheel(double d) { if (!in.on || O.doing != Orbit::NONE) return false; if (O.wheel(d)) stir = 1; say(); return true; }
  // what lies there: part `of`, met at p, its skin facing n (as it stands), or nothing
  int met(bool any, int of, V3 p, V3 n) {
    if (any) { hitP = rot(p - V3{0, out.y, 0}, inv(G)); hitN = unit(rot(n, inv(G))); part = of; } const int why = asked; asked = -1; stir = 1;
    if (why == MOVE) { out.ghost = any && placing >= 0; if (out.ghost) { const Part a = laid(placing, hitP, hitN); out.gAt = shown(a.at); out.gQ = mul(G, a.q); out.flip = a.mirror ? -1 : 1; } return 0; }
    if (placing >= 0) return any ? PLACE : MISS; B.chosen = any ? of : -1; out.chosen = B.chosen; return CHOSE;
  }
  void put(int id) { placing = id; out.ghost = 0; stir = 1; if (id >= 0) B.chosen = -1; }
  int place(bool at) { return placing < 0 ? 0 : benchPlace(placing, at ? &hitP.x : 0, at ? &hitN.x : 0, at ? part : -1); }
  void key(int bit, bool down) { checkKey(down && bit == 64 && !(held & 64)); held = down ? held | bit : held & ~bit; moving = 1; } // (bench.h check's; 64: the flaps, a notch a press)
  // a Move or Turn button: 1 cm or 1 degree a tick, and once held more and more, to 10 and 6 in two seconds (held: for how long; ticks: since the last). Along the axis as it's shown; no further out than the parts are, and 2 m
  void nudge(bool mv, int axis, double dir, bool first, double long_, double ticks) {
    if (!B.has(B.chosen)) return; if (first) { const Part& p = B.P.p[B.chosen]; double m = 0; for (int i = 0; i < B.P.n; i++) { const V3 a = B.P.p[i].at; m = hi(m, hi(ab(a.x), hi(ab(a.y), ab(a.z)))); } hL = hi(4, __builtin_ceil(m) + 2); hv = 0; h0 = p.at; hq = p.q; V3 a = {0, 0, 0}; at(a, axis) = 1; hu = rot(a, inv(G)); hMove = mv; hAxis = axis; }
    const double g = long_ / 0.06; hv += (hMove ? dir * 0.01 : dir) * (lo(hMove ? 10 : 6, 1 + g * g / 40) * ticks);
  }
  int nudged(bool first) {
    if (!hMove) return benchSpin(&hq.x, hAxis, jround(hv), &G.x, first); const double t = jround(hv * 100) / 100; V3 p = h0; for (int k = 0; k < 3; k++) { const double u = part_(hu, k); double& v = at(p, k); v = clampd(ab(u) < 1e-6 ? v : v + u * t, -hL, hL); } return benchMove(&p.x, first);
  }

  // ---- building it. A step of a held button or a slider, and builds hard on each other: a quick one (coarse skins, no small fittings, no crew), whole a moment after the last. A tap leaves the light in its cabins to that later one
  int build(bool full, bool drag, bool tap, double now) { const bool quick = !full && (drag || now - last < 140); due = quick ? now + 200 : tap ? now + 300 : -1; return (quick ? QUICK : 0) | (!quick && !tap ? LIT : 0) | (full || drag || tap ? REFIT : 0); }
  // it stands here: its own box; the box of it all as it's turned, not yet lifted; its stand's (or none), and how high that has it (NaN: none: it rests on its lowest point)
  int built(const Span& own_, Span all, const Span& stand, double y, bool up) {
    G = up ? turnAbout({1, 0, 0}, PI / 2) : Qt{0, 0, 0, 1}; out.up = up; out.y = y == y ? y : own_.none() ? 2 : -own_.a.y + 0.02; all.a.y += out.y; all.b.y += out.y; if (!stand.none()) all.take(stand); benchBuilt(); marks(); stir = 1; const int r = footing(all); fit(all); say(); return r;
  }
  // the soft dark on the floor under it: its box, shrunk (wings are high, the gear is narrow)
  int footing(const Span& b) {
    if (b.none()) { const bool was = out.stands != 0; out.stands = 0; return was ? FOOT : 0; } const double f[6] = {(b.a.x + b.b.x) / 2, (b.a.z + b.b.z) / 2, (b.b.x - b.a.x) * 0.45, (b.b.z - b.a.z) * 0.6, 0, 0.45};
    bool same = out.stands != 0; for (int k = 0; same && k < 6; k++) same = ab(f[k] - out.foot[k]) < 0.25; if (same) return 0; memcpy(out.foot, f, 48); out.stands = 1; return FOOT;
  }
  // its parts were only moved, turned or sized: shown there as they were built, and built whole a moment after
  void shifted(double now) { due = now + 200; checkAim(0); marks(); stir = 1; }
  // the balance: its weight's middle, its lift's, its thrust
  void marks() {
    out.dots = in.dots && B.P.n > 0; if (!out.dots) return; out.com = shown(B.com); out.col = shown(B.col); out.lifts = B.lift > 0.5; out.pushes = B.thrust > 0; out.length = 1.5 + lo(6, B.tw * 4);
    const V3 d = rot({0, 0, -1}, G); out.push = d.y > 0.99999 ? Qt{0, 0, 0, 1} : d.y < -0.99999 ? Qt{1, 0, 0, 0} : turnAbout(unit(V3{d.z, 0, -d.x}), facos(d.y)); // (an arrow points up)
  }
  // round the chosen part: b: its box as it was built
  void frame(const Span& b) {
    stir = 1; out.chosen = B.chosen; out.box = 0; if (!B.has(B.chosen) || b.none()) return; const M34 T = after(linear(G, {0, out.y, 0}, {1, 1, 1}), since(B.chosen)); Span s = {{INF, INF, INF}, {-INF, -INF, -INF}};
    for (int c = 0; c < 8; c++) { const V3 v = on(T, {c & 1 ? b.b.x : b.a.x, c & 2 ? b.b.y : b.a.y, c & 4 ? b.b.z : b.a.z}); s.take({v, v}); } out.box = 1; out.bMid = s.mid(); out.bSize = s.b - s.a;
  }

  // ---- a frame
  int step(double dt, double now) {
    int r = 0; if (O.turn()) r = DRAW; if (in.flies) { int notch; const bool m = B.check(clampd(dt, 0, 0.1), held, notch); out.pitch = B.stick.x; out.yaw = B.stick.y; out.roll = B.stick.z; out.flaps = notch; out.turns = (double)(uptr)B.S.p; if (m || moving || in.posed) r = DRAW; moving = m; in.posed = 0; } // (one frame more, once all is still)
    if (inside()) r = DRAW; if (near(false)) r = DRAW;
    if (due >= 0 && now >= due) { if (in.holding) due = now + 100; else { due = -1; if (in.on) { last = -1e9; r = DRAW | WHOLE; } } } // (not under a held button: its repeat starts 400 ms after the press; nor once a flight has)
    if (placing >= 0 && out.ghost) { out.clear = 0.35 + fsin(now / 200) * 0.15; r |= DRAW; } if (stir) { stir = 0; r |= DRAW; } say(); return r;
  }
  // the camera put there, looking at that
  void from(V3 at, V3 mid) { O.at = at; O.mid = mid; O.turn(); near(true); stir = 1; say(); }
  void open(bool on) { in.on = on; stir = 1; if (!on) { due = -1; held = 0; } }
};
static Span spanAt(const double* p) { return {get(p), get(p + 3)}; }
EX(hgNew) Hangar* hgNew() { Hangar* H = (Hangar*)halloc(sizeof(Hangar)); H->begin(); return H; }
EX(hgEnd) void hgEnd(Hangar* H) { hfree(H); }
EX(hgAt) double* hgAt(Hangar* H, int o) { return o ? &H->out.at.x : &H->in.on; }
EX(hgSizes) int hgSizes(int o) { return (o ? sizeof(Hangar::Out) : sizeof(Hangar::In)) / 8; }
EX(hgOpen) void hgOpen(Hangar* H, int on) { H->open(on); }
EX(hgAspect) void hgAspect(Hangar* H, double a) { H->resize(a); }
EX(hgPoint) int hgPoint(Hangar* H, int what, double id, double x, double y, double w, double h, int button, int other, double now) { return H->point(what, id, x, y, w, h, button, other != 0, now); }
EX(hgMet) int hgMet(Hangar* H, int any, int part, double px, double py, double pz, double nx, double ny, double nz) { return H->met(any != 0, part, {px, py, pz}, {nx, ny, nz}); }
EX(hgWheel) int hgWheel(Hangar* H, double d) { return H->wheel(d); }
EX(hgKey) void hgKey(Hangar* H, int bit, int down) { H->key(bit, down != 0); }
EX(hgLoose) void hgLoose(Hangar* H) { H->held = 0; }
EX(hgPlay) void hgPlay(Hangar* H) { checkPlay(); H->moving = 1; }
EX(hgPut) void hgPut(Hangar* H, int id) { H->put(id); }
EX(hgPlace) int hgPlace(Hangar* H, int at) { return H->place(at != 0); }
EX(hgNudge) void hgNudge(Hangar* H, int move, int axis, double dir, int first, double held, double ticks) { H->nudge(move != 0, axis, dir, first != 0, held, ticks); }
EX(hgNudged) int hgNudged(Hangar* H, int first) { return H->nudged(first != 0); }
// where the chosen part is and how it's turned (degrees), as it's shown
EX(hgRead) const double* hgRead(Hangar* H) { double* o = azero<double>(6); if (B.has(B.chosen)) { *(V3*)o = rot(B.P.p[B.chosen].at, H->G); *(V3*)(o + 3) = *(const V3*)benchAngles(); } return o; }
EX(hgBuild) int hgBuild(Hangar* H, int full, int drag, int tap, double now) { return H->build(full != 0, drag != 0, tap != 0, now); }
EX(hgLater) void hgLater(Hangar* H, double at) { H->due = at; }
EX(hgBuilt) int hgBuilt(Hangar* H, const double* b, double y, int up) { return H->built(spanAt(b), spanAt(b + 6), spanAt(b + 12), y, up != 0); }
EX(hgLast) void hgLast(Hangar* H, double now) { H->last = now; }
EX(hgShifted) void hgShifted(Hangar* H, double now) { H->shifted(now); }
EX(hgBox) void hgBox(Hangar* H, const double* b) { H->frame(spanAt(b)); }
EX(hgFrom) void hgFrom(Hangar* H, const double* p) { H->from(get(p), get(p + 3)); }
EX(hgShow) void hgShow(Hangar* H, const double* b) { H->show(spanAt(b)); }
EX(hgStep) int hgStep(Hangar* H, double dt, double now) { return H->step(dt, now); }

// ---- the light in there at an hour of the day: 6 h the sun's in the east (+x), noon by the door (-z), 18 h west; the door looks a little towards it all day
struct Daylight { // (all doubles, then lists of floats: src/hangarEnv.js setHour)
  V3 to, sun; double sunK, up; V3 zenith, horizon, disc; double night; V3 hills, fog, glaze, dome, ground; double domeK, keyK, lit, lamps; V3 spill, shaft, dust; double nBeam, nMote; // (to: the sun's way; glaze: the skylights; lit: the signs; lamps: their pools on the floor, spill: the door's; shaft, dust: in the air)
  const float *beam, *fade, *mote, *seed;
};
static_assert(__builtin_offsetof(Daylight, beam) == 48 * 8, "src/hangarEnv.js reads it so");
static double linearOf(double c) { return c < 0.04045 ? c * 0.0773993808 : fpow(c * 0.9478672986 + 0.0521327014, 2.4); }
static V3 paintOf(int c) { return {linearOf((c >> 16 & 255) / 255.0), linearOf((c >> 8 & 255) / 255.0), linearOf((c & 255) / 255.0)}; }
static double roofAt(double x) { return EAVES + (TOP_ - EAVES) * (1 - ab(x) / HALL_W); }
// the light that comes in by the door and the skylights: each an opening's four sides drawn out along the sun to the floor, bright at the opening, and motes of dust in it
static void shafts(Daylight& L) {
  const V3 in = L.to * -1; Vec<float> P, F, D, S; u32 seed_ = 5; const auto r = [&] { seed_ = seed_ * 1664525u + 1013904223u; return seed_ / 4294967296.0; }; const auto put = [](Vec<float>& v, V3 p) { v.push((float)p.x); v.push((float)p.y); v.push((float)p.z); };
  const auto prism = [&](const V3* c, double f) { V3 e[4]; for (int i = 0; i < 4; i++) e[i] = c[i] + in * lo(200, c[i].y / hi(0.05, -in.y)); for (int i = 0; i < 4; i++) { const int j = (i + 1) & 3; const V3 q[6] = {c[i], c[j], e[j], c[i], e[j], e[i]}; for (int k = 0; k < 6; k++) { put(P, q[k]); F.push(k == 0 || k == 1 || k == 3 ? (float)f : 0); } } };
  if (in.z > 0.05 && in.y < -0.05) {
    const V3 C[4] = {{DOOR0, 0.01, -HALL_D}, {DOOR1, 0.01, -HALL_D}, {DOOR1, DOOR_H, -HALL_D}, {DOOR0, DOOR_H, -HALL_D}}; prism(C, 0.5);
    for (int i = 0; i < 900; i++) { const double x = DOOR0 + r() * (DOOR1 - DOOR0), y = r() * DOOR_H, t = r() * y / hi(0.05, -in.y); put(D, V3{x, y, -HALL_D} + in * t); S.push((float)r()); }
  }
  if (in.y < -0.2) for (int g = 0; g < 4; g++) for (double z = -HALL_D + 0.5; z < HALL_D - 1; z += 10) {
    static const double AT[4] = {-34, -14, 10, 30}; const double a = AT[g], b = a + 4; const V3 C[4] = {{a, roofAt(a), z}, {b, roofAt(b), z}, {b, roofAt(b), z + 9}, {a, roofAt(a), z + 9}}; prism(C, 0.22);
    for (int i = 0; i < 25; i++) { V3 p = {a + r() * (b - a), 0, 0}; p.z = z + r() * 9; p.y = roofAt(p.x); const double t = r() * p.y / -in.y; p = p + in * t; if (ab(p.x) < HALL_W && ab(p.z) < HALL_D) { put(D, p); S.push((float)r()); } }
  }
  L.nBeam = F.n; L.nMote = S.n; L.beam = P.p; L.fade = F.p; L.mote = D.p; L.seed = S.p;
}
EX(hgHour) const Daylight* hgHour(double h) {
  Daylight& L = *azero<Daylight>(1); const double a = (h - 6) / 12 * PI, high = fsin(a) * 0.95, day = smooth(-0.08, 0.15, high), dark = 1 - day, low = 1 - smooth(0.02, 0.35, high), az = clampd(a, 0, PI), e = hi(fasin(clampd(high, -1, 1)), 0.03); // (low: the golden hour)
  double x = fcos(az), z = -fsin(az) - 0.6; const double l = sq(x * x + z * z); x /= l; z /= l; L.to = unit(V3{x * fcos(e), fsin(e), z * fcos(e)}); L.sun = mixed({1, 0.97, 0.92}, {1, 0.62, 0.32}, low); L.up = day > 0.01; L.sunK = L.up ? 3.6 * day : 0;
  L.zenith = mixed({0.09, 0.26, 0.72}, {0.012, 0.02, 0.045}, dark) * 1.2; L.horizon = L.fog = mixed(mixed({0.42, 0.6, 0.9}, {0.95, 0.6, 0.38}, low * day), {0.03, 0.04, 0.07}, dark) * 1.15; L.disc = L.sun * (day * 1.5); L.night = dark; L.hills = mixed({1, 1, 1}, {1, 0.85, 0.75}, low * day) * (0.25 + 0.75 * day);
  L.glaze = mixed(V3{0.9, 0.95, 1.05} * (0.4 + 2.6 * day), {0.03, 0.04, 0.07}, dark); L.dome = paintOf(0xdfe8f2) * (0.6 + 0.4 * day); L.ground = paintOf(0xa49d92); L.domeK = 0.55 + 0.45 * day; L.keyK = 650 + 300 * dark; L.lit = 1.4 + 0.6 * dark;
  L.lamps = 0.75 + 0.5 * dark; L.spill = mixed(V3{0.55, 0.62, 0.72} * (day * 0.9), {1, 0.75, 0.5}, low * day * 0.6); L.shaft = L.sun * (0.022 * day); L.dust = L.sun * (0.22 * day); shafts(L); return &L;
}
// what of it the floor gets, for the picture of it (src/hangarFloor.js floorHour, kern/pixel.cpp). up: the sun is; lamps: their pools' strength; then the look's (HANGAR_LOOK)
struct FloorAsk { Beam key, sun; Overhead dome; double up, lamps, fill[3], fillNight, floorFill, tint[3], keyK, gain; };
struct FloorSun { V3 to, keyAt, keyTo; double outer, inner, keyK, amb[3], sun[3], g; };
EX(hgFloor) const FloorSun* hgFloor(const FloorAsk* q) {
  FloorSun& o = *anew<FloorSun>(1); const double day = q->up ? lo(1, q->sun.k / 3.6) : 0, ff = q->floorFill * (1 - (1 - q->fillNight) * (1 - day)); o.to = unit(get(q->sun.at)); o.keyAt = get(q->key.at); o.keyTo = unit(get(q->key.to) - o.keyAt); o.outer = fcos(q->key.angle); o.inner = fcos(q->key.angle * (1 - q->key.soft)); o.keyK = q->keyK * q->key.k;
  for (int k = 0; k < 3; k++) { o.amb[k] = (q->dome.sky[k] * q->dome.k + q->fill[k] * ff) * q->tint[k]; o.sun[k] = q->sun.col[k] * q->sun.k * o.to.y; } o.g = 1 / (PI * q->gain); return &o;
}
}}

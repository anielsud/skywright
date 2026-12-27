// What a vehicle that can't stand by itself is shown on, in the hangar, in its picture for the menu and on the launch pad: a launcher on its launch stand, a motorbike on a bike stand, a boat on its trailer. Each is made to fit the vehicle:
// how high it holds it, and its shape, a few pieces of plain ones (geom.h) a paint, in the world's own space with the vehicle over the middle. Both hosts draw what comes of hgStand: src/launchStand.js, tools/native/app/stand.cpp.
//   launch   standing nose up: a deck ring it rests on by its lowest points outside the ring's hole (fins, a skirt), nozzles and anything narrower hanging down into the hole over a flame deflector; splayed, braced legs; and a lattice service
//            tower beside it with a swing arm, a piece of its own, about the tower's foot, so that it can swing away (kern/missions.h Launch). floor: how far down the deflector's foot goes (the pad's flame trench)
//   bike     a box stand under the lowest point of the bike between its wheels, those just off the floor; or, where a frame asks for them (a road bike's), a paddock stand under each axle's ends
//   boat     a road trailer: carpeted bunks shaped to the hull's bottom either side of the keel, or under each tube of a pontoon, keel rollers, a galvanised frame on one axle with mudguards, a tongue with a hitch, a winch post up to the bow. Made of the hull's own columns (Col)
#pragma once
#include "bench.h"
#include "made.h"
#include "geom.h"
#include "vessel.h"
namespace game { namespace bench { namespace stands {
using geom::Shape; using geom::shift; using geom::turned; using geom::Mat4;
enum { NONE, LAUNCH, BIKE, TRAILER }; enum : i32 { GLOSS, METAL, MATTE, PLAIN }; // (finish: src/materials.js M.paint's three; PLAIN: how much a metal and how rough are given)
struct Paint { u32 colour; i32 finish; double metal, rough; };
static const Paint DECK = {0x5d6168, METAL}, RED = {0xb8321f, GLOSS}, SOOT = {0x2a2622, MATTE}, RIM = {0xf2b705, GLOSS}, STEEL_ = {0x8b9097, PLAIN, 1, 0.25};
static const Paint GALV = {0xa9aeb3, PLAIN, 0.8, 0.45}, CARPET_ = {0x2a3a5a, PLAIN, 0, 0.95}, TYRE_ = {0x1b1b1d, PLAIN, 0, 0.9}, HUB = {0xd8dade, PLAIN, 0.9, 0.25}, ROLLER = {0x1a1a1a, PLAIN, 0, 0.7}, LAMP = {0xc8261e, PLAIN, 0.2, 0.5};
static const Paint RACE = {0xc8102e, GLOSS}, RUB = {0x1b1b1d, PLAIN, 0, 0.92}, ANOD = {0x2b2d31, PLAIN, 0.85, 0.28};
struct Piece { const Paint* paint; bool arm; Shape s; };
struct Fit { V3 c; double Rf, rest, y0, y1, reach; }; // (what a launch stand is sized by: build/solid.h Stood)
struct Info { double H, rIn, rOut, legR, x, z, w, top; }; // (its deck ring; its tower: what the pad's collides with)
struct Stand {
  i32 kind; double y; V3 mid, pivot; Info info; Vec<Piece*> L; // (y: how high it holds the vehicle's own middle; pivot: the arm's)
  Shape& of(const Paint& p, bool arm = false) { for (int i = 0; i < L.n; i++) if (L[i]->paint == &p && L[i]->arm == arm) return L[i]->s; Piece* q = azero<Piece>(1); q->paint = &p; q->arm = arm; L.push(q); return q->s; }
};
// a box or a rod from a to b, w by h across (a rod: w at a's end, h at b's... each its width)
static int bar(Shape& S, V3 a, V3 b, double w, double h, bool rod = false, int segs = 8) {
  const int k = S.at(); const V3 d = b - a; const double L = hi(1e-4, len(d)); if (rod) S.cylinder(w / 2, h / 2, L, segs); else S.box(w, L, h);
  const V3 u = unit(d), m = (a + b) * 0.5; const double r = u.y + 1; const Qt q = r < 2.220446049250313e-16 ? Qt{0, 0, 1, 0} : Qt{u.z, 0, -u.x, r}; const double l = sq(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w); const M34 R = linear(Qt{q.x / l, q.y / l, q.z / l, q.w / l}, m, {1, 1, 1});
  Mat4 M = {{0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1}}; for (int i = 0; i < 3; i++) for (int c = 0; c < 4; c++) M.e[c * 4 + i] = R.m[i * 4 + c]; S.moved(k, M); return k;
}
static void block(Shape& S, double w, double h, double d, V3 at) { const int k = S.at(); S.box(w, h, d); S.moved(k, shift(at.x, at.y, at.z)); }
// a rod lying across, x0 to x1
static void across_(Shape& S, double r, double x0, double x1, double y, double z, int segs) { const int k = S.at(); S.cylinder(r, r, ab(x1 - x0), segs); S.moved(k, turned(2, PI / 2)); S.moved(k, shift((x0 + x1) / 2, y, z)); }
static V3 mix3(V3 a, V3 b, double t) { return a + (b - a) * t; }

// ---- a launcher's
static void launch(Stand& o, const Fit& f, double floor) {
  const double Rf = f.Rf, rIn = Rf * 0.55, t = 0.1 + 0.03 * Rf, H = hi(0.7, f.rest - f.y0 + 0.35) + t, rOut = Rf * 1.12 + 0.15, rl = (rIn + rOut) / 2, lw = 0.08 + Rf * 0.05, R2 = 0.7071067811865476; const V3 c = f.c; const auto at = [&](double x, double y, double z) { return V3{c.x + x, y, c.z + z}; };
  o.kind = LAUNCH; o.y = H - f.rest; o.mid = c; Shape &deck = o.of(DECK), &rim = o.of(RIM), &red = o.of(RED), &steel = o.of(STEEL_);
  { const double P[5][2] = {{rIn, -t}, {rOut, -t}, {rOut, 0}, {rIn, 0}, {rIn, -t}}; const int k = deck.at(); deck.lathe(P, 5, 40); deck.moved(k, shift(c.x, H, c.z)); } { const int k = rim.at(); rim.torus(rIn, 0.03 + Rf * 0.01, 6, 40); rim.moved(k, turned(0, PI / 2)); rim.moved(k, shift(c.x, H, c.z)); }
  for (int k = 0; k < 4; k++) {
    const double a = k / 4.0 * PI * 2 + PI / 4, ca = fcos(a), sa = fsin(a), a2 = a + PI / 2, cb = fcos(a2), sb = fsin(a2), rf = rl + H * 0.25; const V3 top = at(ca * rl, H - t, sa * rl), foot = at(ca * rf, 0, sa * rf), nt = at(cb * rl, H - t, sb * rl), nf = at(cb * rf, 0, sb * rf);
    bar(red, top, foot, lw, lw); block(steel, lw * 2.2, 0.04, lw * 2.2, {foot.x, 0.02, foot.z}); bar(red, mix3(top, foot, 0.15), mix3(nf, nt, 0.85), lw * 0.5, lw * 0.5, true, 6); bar(red, mix3(foot, top, 0.15), mix3(nt, nf, 0.85), lw * 0.5, lw * 0.5, true, 6); // (X braces between neighbouring legs)
    const double q = 0.12 + Rf * 0.04; block(steel, q, 0.1 + Rf * 0.04, q, {c.x + ca * (rIn + 0.1), H + 0.05, c.z + sa * (rIn + 0.1)}); // (hold-down clamps)
  }
  { Shape& s = o.of(SOOT); const double dh = lo(H - t, rIn) * 0.8; const int k = s.at(); s.cylinder(0, rIn * 0.95, dh - floor, 24); s.moved(k, shift(c.x, (dh + floor) / 2, c.z)); }
  // the tower, to one side of both the hangar's view and the picture's: four posts, a cross-braced lattice every 1.5 m or so
  const double tw = 0.6 + Rf * 0.25, tx = (rOut + tw * 0.5 + 0.6) * R2, tz = -tx, pr = 0.035 + Rf * 0.01, top = H + (f.y1 - f.rest) * 0.8; static const int ORDER[4] = {0, 1, 3, 2}; const auto P = [&](int i, double y) { return at(tx + (i & 1 ? tw : -tw) / 2, y, tz + (i & 2 ? tw : -tw) / 2); };
  for (int i = 0; i < 4; i++) bar(red, P(i, 0), P(i, top), pr * 2, pr * 2); const int lv = (int)hi(2, jround(top / 1.5));
  for (int k = 0; k <= lv; k++) for (int s = 0; s < 4; s++) { const double y0 = (double)k / lv * top, y1 = (double)(k + 1) / lv * top; const int i = ORDER[s], j = ORDER[(s + 1) % 4]; bar(red, P(i, y0), P(j, y0), pr * 1.4, pr * 1.4, true, 5); if (k < lv) bar(red, P(i, y0), P(j, y1), pr, pr, true, 5); }
  // its arm, towards the vehicle's axis, stopping at its skin, two thirds of the way up
  const double ya = H + (f.y1 - f.rest) * 0.62; const V3 from = {0, ya, 0}, end = from + unit(V3{-tx, 0, -tz}) * hi(0.2, f.reach), up = {0, tw * 0.25, 0}; o.pivot = at(tx, 0, tz); bar(o.of(RED, true), from, end, tw * 0.35, tw * 0.25); bar(o.of(STEEL_, true), from + up, end + up, pr, pr, true, 5);
  o.info = {H, rIn, rOut, rl + H * 0.25, c.x + tx, c.z + tz, tw, top};
}

// ---- a motorbike's: its wheels, where they are as it's built
struct Wheel { V3 hub; double r, half; i32 part; };
static int ask(int works, void* V, int what, int part, double* w) { return V ? m_works(works, V, what, part, w, 0, 0) : 0; }
static void wheels(int works, void* V, const Part* P, int n, Vec<Wheel>& L) {
  for (int i = 0; i < n; i++) { const Fact* f = factOf(P[i].id); double m[16]; if (!f || !f->gear || f->floats || !ask(works, V, build::W_TOP, i, m)) continue; const M34 w = rowsOf(m); const double* a = w.m; const double s = cbrt(ab(a[0] * (a[5] * a[10] - a[6] * a[9]) - a[1] * (a[4] * a[10] - a[6] * a[8]) + a[2] * (a[4] * a[9] - a[5] * a[8])));
    const made::Gist& g = made::GISTS[P[i].id]; double b[6] = {}; if (!(g.axle > 0)) ask(works, V, build::W_BOX, i, b); L.push({{a[3], a[7] - g.len * s, a[11]}, g.r * s, g.axle > 0 ? g.axle * s : (b[3] - b[0]) / 2, i}); }
  for (int i = 1; i < L.n; i++) for (int k = i; k > 0 && L[k].hub.z < L[k - 1].hub.z; k--) { const Wheel w = L[k]; L[k] = L[k - 1]; L[k - 1] = w; } // (front to back)
}
static double bikeHeight(const Vec<Wheel>& L) { double low = INF; for (int i = 0; i < L.n; i++) low = lo(low, L.p[i].hub.y - L.p[i].r); return L.n < 2 ? NIL : 0.04 - low; }
static void bike(Stand& o, int works, void* V, const Part* P, int n) {
  Vec<Wheel> L; wheels(works, V, P, n, L); if (L.n < 2) return; const double y = bikeHeight(L); o.kind = BIKE; o.y = y; int pad = 0; for (int i = 0; i < n && !pad; i++) if (factOf(P[i].id)) pad = (int)made::GISTS[P[i].id].stand;
  Shape& red = o.of(RACE); if (pad == 2) {
    Shape& rub = o.of(RUB); for (int i = 0; i < L.n; i++) {
      const Wheel& w = L[i]; const double yA = w.hub.y + y - 0.012, z = w.hub.z, back = i ? 1 : -1, zb = z + back * 0.3, x = hi(w.half, w.r * 0.5);
      for (int sx = -1; sx <= 1; sx += 2) { const double X = sx * x; bar(red, {X, 0.04, z}, {X, yA - 0.04, z}, 0.035, 0.035); bar(rub, {X, yA - 0.045, z}, {X, yA + 0.002, z}, 0.045, 0.06, true, 10); bar(red, {X, 0.045, z + back * 0.02}, {X, 0.045, zb}, 0.035, 0.035); across_(rub, 0.045, X - 0.022, X + 0.022, 0.045, zb, 14); bar(red, {X, 0.06, z + back * 0.01}, {X, lo(yA * 0.5, 0.25), zb * 0.5 + z * 0.5}, 0.022, 0.022); } // (an upright under the axle's end, the cup it sits in, a base rail, a roller, a brace)
      across_(red, 0.02, -x, x, 0.045, zb, 16); across_(red, 0.018, -x, x, 0.045, z, 16); bar(red, {0, 0.045, zb}, {0, 0.5, zb + back * 0.45}, 0.03, 0.03, true, 10); bar(rub, {0, 0.5, zb + back * 0.45}, {0, 0.52, zb + back * 0.5}, 0.045, 0.045, true, 10); // (its handle)
    } return;
  }
  double* q = azero<double>(4 + L.n); q[0] = 0.12; q[1] = L[0].hub.z + L[0].r * 0.6; q[2] = L[L.n - 1].hub.z - L[L.n - 1].r * 0.6; q[3] = L.n; for (int i = 0; i < L.n; i++) q[4 + i] = L[i].part; if (!ask(works, V, build::W_LOW, -1, q)) { o.L.n = 0; return; }
  const double H = q[0] + y, z = q[1], w = 0.3, d = 0.26; Shape &dark = o.of(ANOD), &rub = o.of(RUB), &steel = o.of(STEEL_); block(dark, w + 0.04, 0.022, d + 0.04, {0, 0.011, z}); block(red, w, 0.03, d, {0, H - 0.015, z}); block(rub, w * 0.9, 0.012, d * 0.9, {0, H, z});
  for (int sx = -1; sx <= 1; sx += 2) { for (int sz = -1; sz <= 1; sz += 2) bar(red, {sx * w * 0.45, 0.02, z + sz * d * 0.45}, {sx * w * 0.42, H - 0.03, z + sz * d * 0.42}, 0.03, 0.03); bar(steel, {sx * w * 0.45, 0.04, z - d * 0.45}, {sx * w * 0.42, H - 0.04, z + d * 0.42}, 0.018, 0.018, true, 6); }
}

// ---- a boat's. The bottom of every part of its hull, in the design's frame
static void bottoms(const Part* P, int n, Vec<V3>& L) { for (int i = 0; i < n; i++) { const Fact* f = factOf(P[i].id); if (!f || !f->boat) continue; const M34 M = placeOf(P[i]); for (int c = 0; c < (int)f->cols; c++) { const Col& q = COLS[(int)f->col + c]; if (q.bottom) L.push(on(M, {q.x, q.y0, q.z})); } } }
static double boatHeight(const Vec<V3>& L) { double low = INF; for (int i = 0; i < L.n; i++) low = lo(low, L.p[i].y); return L.n < 4 ? NIL : 0.62 - low; } // (its keel 0.62 m above the floor)
static void trailer(Stand& o, const Part* P, int n) {
  Vec<V3> B; bottoms(P, n, B); if (B.n < 4) return; const double y = boatHeight(B); o.kind = TRAILER; o.y = y; double x0 = INF, x1 = -INF, z0 = INF, z1 = -INF; for (int i = 0; i < B.n; i++) { x0 = lo(x0, B[i].x); x1 = hi(x1, B[i].x); z0 = lo(z0, B[i].z); z1 = hi(z1, B[i].z); }
  const double xc = (x0 + x1) / 2, half = hi(0.3, (x1 - x0) / 2), L = z1 - z0, rail = 0.42; double bunk[2]; // (its bunks: under the lowest points each side if they are well off the middle, a pontoon's tubes, else a third of the way out from the keel)
  for (int s = 0; s < 2; s++) { const double g = s ? 1 : -1; const V3* best = 0; for (int i = 0; i < B.n; i++) if ((B[i].x - xc) * g > 0.05 && (!best || B[i].y < best->y)) best = &B[i]; bunk[s] = best && ab(best->x - xc) > half * 0.45 ? best->x : xc + g * half * 0.36; }
  const auto bottom = [&](double x, double z, double reach) { double h = INF; for (int i = 0; i < B.n; i++) if (ab(B[i].x - x) < reach && ab(B[i].z - z) < L / 14 + 0.05) h = lo(h, B[i].y); return h == INF ? NIL : h + y; }; // (as it stands: NaN, none there)
  Shape& galv = o.of(GALV); const double fh = hi(0.35, lo(ab(bunk[0] - xc), ab(bunk[1] - xc)) - 0.05), za = z0 + L * 0.12, zb = z1 - L * 0.04; const V3 hitch = {xc, rail, z0 - hi(1, L * 0.22)}; // (the frame: from near the bow to the transom)
  for (int s = -1; s <= 1; s += 2) bar(galv, {xc + s * fh, rail, za}, {xc + s * fh, rail, zb}, 0.1, 0.14); static const double T[4] = {0, 0.33, 0.66, 1}; for (const double t : T) { const double z = za + (zb - za) * t; bar(galv, {xc - fh - 0.05, rail, z}, {xc + fh + 0.05, rail, z}, 0.1, 0.1); }
  for (int s = -1; s <= 1; s += 2) bar(galv, {xc + s * fh, rail, za}, hitch, 0.09, 0.09); block(galv, 0.14, 0.12, 0.34, {hitch.x, rail, hitch.z - 0.12}); { Shape& h = o.of(HUB); const int k = h.at(); h.sphere(0.06, 10, 8); h.moved(k, shift(hitch.x, rail - 0.06, hitch.z - 0.24)); }
  { const double x = hitch.x + 0.14, z = hitch.z + 0.3; bar(galv, {x, rail + 0.25, z}, {x, 0.12, z}, 0.07, 0.07, true, 10); across_(o.of(TYRE_), 0.1, x - 0.03, x + 0.03, 0.1, z, 14); bar(galv, {hitch.x + 0.06, rail, z}, {x, rail + 0.02, z}, 0.06, 0.06); } // (its jack)
  for (const double x : bunk) { // carpeted boards laid along the bottom, on posts from the cross members
    V3 p[7]; int m = 0; for (int k = 0; k <= 6; k++) { const double z = za + (zb - za) * (0.08 + 0.84 * k / 6), h = bottom(x, z, half * 0.18 + 0.05); if (h == h) p[m++] = {x, h - 0.045, z}; }
    for (int k = 0; k + 1 < m; k++) bar(o.of(CARPET_), p[k], p[k + 1] + V3{0, 0, 0.001}, 0.18, 0.09); for (int k = 0; k < m; k += 3) bar(galv, {x, rail, p[k].z}, {x, p[k].y - 0.04, p[k].z}, 0.07, 0.07);
  }
  static const double AT[3] = {0.15, 0.5, 0.85}; if (ab(bunk[0] - xc) < half * 0.5) for (const double t : AT) { const double z = za + (zb - za) * t, h = bottom(xc, z, 0.25); if (h != h) continue; across_(o.of(ROLLER), 0.07, xc - 0.12, xc + 0.12, h - 0.07, z, 12); bar(galv, {xc, rail, z}, {xc, h - 0.12, z}, 0.06, 0.06); } // (keel rollers, for a V bottom)
  const double az = (z0 + z1) / 2 + L * 0.06, wx = hi(fh + 0.35, half * 0.82), R = 0.32; bar(galv, {xc - wx, R, az}, {xc + wx, R, az}, 0.08, 0.08, true, 10); // (one axle a little behind the middle, its wheels outside the frame)
  for (int s = -1; s <= 1; s += 2) {
    const double x = xc + s * wx; { Shape& w = o.of(TYRE_); const int k = w.at(); w.torus(R - 0.09, 0.09, 10, 24); w.moved(k, turned(1, PI / 2)); w.moved(k, shift(x, R, az)); } across_(o.of(HUB), R - 0.12, x - 0.08, x + 0.08, R, az, 18);
    { const int k = galv.at(); galv.cylinder(R + 0.1, R + 0.1, 0.24, 18, 1, true, -PI / 2, PI); galv.moved(k, turned(2, PI / 2)); galv.moved(k, shift(x, R, az)); } bar(galv, {xc + s * fh, rail, az}, {xc + s * (wx - 0.12), R + 0.05, az}, 0.08, 0.08); block(o.of(LAMP), 0.16, 0.08, 0.05, {xc + s * (fh + 0.05), rail + 0.02, zb + 0.06}); // (its mudguard)
  }
  const double h = bottom(xc, z0 + 0.15, half), top = lo((h == h ? h : 1.02) + 0.15, 1.62), pz = z0 - 0.15; bar(galv, {xc, rail, pz}, {xc, top, pz}, 0.09, 0.09); bar(galv, {xc, rail, pz + 0.6}, {xc, top - 0.1, pz + 0.02}, 0.06, 0.06); across_(galv, 0.07, xc - 0.09, xc + 0.09, top - 0.18, pz - 0.08, 12); // (the winch post, to just under the bow)
  { Shape& r = o.of(ROLLER); const int k = r.at(); r.cylinder(0.06, 0.06, 0.2, 10); r.moved(k, turned(0, PI / 2)); r.moved(k, shift(xc, top, pz + 0.1)); }
}

// what a launcher's is sized by, stood nose up; false: there's nothing to stand
static bool fits(int works, void* V, Fit& f) { double m[16]; across(linear(turnAbout({1, 0, 0}, PI / 2), {0, 0, 0}, {1, 1, 1}), m); if (!ask(works, V, build::W_STAND, -1, m)) return false; memcpy((void*)&f, m, sizeof f); return true; }
static double launchHeight(const Fit& f) { return hi(0.7, f.rest - f.y0 + 0.35) + (0.1 + 0.03 * f.Rf) - f.rest; }
// how high a vehicle is held, by whichever of them it is shown on. NaN: by none, it stands on its lowest point
static double height(int works, void* V, const Part* P, int n, const Look& L, bool up) {
  if (up) { Fit f; return fits(works, V, f) ? launchHeight(f) : NIL; } if (!n || L.vertical != 0) return NIL; if (L.bike != 0) { Vec<Wheel> W; wheels(works, V, P, n, W); return bikeHeight(W); } if (L.boat == 0) return NIL; Vec<V3> B; bottoms(P, n, B); return boatHeight(B);
}
static void made_(Stand& o, int works, void* V, const Part* P, int n, bool up, const Fit* fit, double floor) { memset((void*)&o, 0, sizeof o); const Look& L = *look(P, n, up); if (n && L.vertical != 0) { Fit f; if (fit) f = *fit; else if (!fits(works, V, f)) return; launch(o, f, floor); } else if (L.bike != 0) bike(o, works, V, P, n); else if (L.boat != 0) trailer(o, P, n); }
}
// the stand of a design of n parts, built (V, in that works) or its measurements known (fit: stands::Fit's eight) -> [which: 0 none; how high it holds the vehicle; the arm's place (3); the box round it (6); its middle (3), its deck and tower (stands::Info, 8); how many pieces],
// then each piece's: [the arm's?, its colour, finish, how much a metal, how rough; its points and corners, how many; where they are: points, normals, places in a picture, corners (32 bits each)]
enum { STAND_HEAD = 23, STAND_PIECE = 11 };
static const double* standRows(const stands::Stand& o) {
  double* r = azero<double>(STAND_HEAD + o.L.n * STAND_PIECE); r[0] = o.kind; r[1] = o.y; *(V3*)(r + 2) = o.pivot; double* b = r + 5; for (int k = 0; k < 3; k++) { b[k] = INF; b[3 + k] = -INF; } *(V3*)(r + 11) = o.mid; memcpy(r + 14, &o.info, sizeof o.info); r[22] = o.L.n; double* q = r + STAND_HEAD;
  for (int i = 0; i < o.L.n; i++, q += STAND_PIECE) { const stands::Piece& p = *o.L.p[i]; const V3 at = p.arm ? o.pivot : V3{0, 0, 0}; const double off[3] = {at.x, at.y, at.z}; for (int k = 0; k < p.s.P.n; k++) { const double v = p.s.P.p[k] + off[k % 3]; b[k % 3] = lo(b[k % 3], v); b[3 + k % 3] = hi(b[3 + k % 3], v); }
    const double v[STAND_PIECE] = {(double)p.arm, (double)p.paint->colour, (double)p.paint->finish, p.paint->metal, p.paint->rough, (double)p.s.at(), (double)p.s.I.n, (double)(uptr)p.s.P.p, (double)(uptr)p.s.N.p, (double)(uptr)p.s.U.p, (double)(uptr)p.s.I.p}; memcpy(q, v, sizeof v); }
  return r;
}
EX(hgStand) const double* hgStand(const Part* P, int n, int up, int works, void* V, const double* fit, double floor) { stands::Stand o; stands::made_(o, works, V, P, n, up != 0, (const stands::Fit*)fit, floor); return standRows(o); }
}}

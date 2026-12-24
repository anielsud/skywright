// Landing gear. A leg is made round its wheel's frame: the axle at the origin, +y up, -z forward. In the part that frame is len below the origin,
// turned so that the wheel stands upright and rolls straight ahead whatever angle the part was put on at; the wheel's middle stays where the physics
// has it. Each leg runs from the wheel up to the first solid skin it meets and ends there in a boot. Where a control surface is in the way, or
// nothing at all, it leans, or bends at a knee under the obstacle, to the nearest solid structure; braces go to structure ahead or beside, if any is
// in reach. Floats get N struts and bars across to the other float, skids cross tubes. A leg that folds gets a well and two doors.
#pragma once
#include "fit.h"
namespace fit {
struct Leg { V3 a, top, knee, n; bool bent = false, met = false; }; struct Brace { V3 a, b; };
struct Route { Fr T; int side = -1; bool boot = false; Leg leg[2]; int nl = 0; Brace brace[2]; int nb = 0; V3 fwd = {0, 0, -1}; }; // (T: the wheel's frame in the part)
struct LegSize { double len, r, w, ro, cl, gland; bool bogie, tail, car, oleo, faired, steer; };
static LegSize sizes(const double* g, i32 f) { LegSize d; d.len = g[0]; d.r = g[1]; d.w = g[2] ? g[2] : d.r * 0.6; d.ro = 0.04 + d.r * 0.085; d.cl = d.len - d.r * 1.25 - 0.08; d.bogie = f & BOGIE; d.tail = !d.bogie && (f & TAILWHEEL); d.car = !d.bogie && !d.tail && d.r * 1.1 + 0.04 > d.len * 0.8; d.oleo = !d.bogie && !d.tail && !d.car; d.faired = f & FAIRED; d.steer = f & STEERS; d.gland = d.bogie ? d.len * 0.4 : d.car ? d.len * 0.5 : d.tail ? d.r * 1.25 + 0.06 : d.len - d.cl * 0.62; return d; }
// where its legs start, in the wheel's frame: a spring leg down one side of the wheel (side; 0: a yoke, both), an oleo at the gland on its axis
static int anchors(const LegSize& d, bool tail, int side, V3* o) { if (d.faired) { const double x = d.w * 0.5 + 0.05, y = d.r * 0.05; if (side) { o[0] = {side * x, y, 0}; return 1; } o[0] = {-x, y, 0}; o[1] = {x, y, 0}; return 2; } o[0] = {0, d.gland, tail ? -d.r * 0.5 : 0}; return 1; }

// ---- the leg's shapes. L: the frame the piece was made in, in the part (its group's own frame taken off)
struct Maker { int part; Fr T, U, Q, R; Fr W[4]; bool seen; // (T: wheel's frame to the part; Q the same with no offset, for what rides on the wheel; U, R: leaning with a raked leg)
  void to(Pen& G, int group, int mat, int colour, const Fr* M, bool nr = false) { if (nr && !FULL) return; if (M) place(G, *M); done(G, {part, group, mat, colour, nr ? P_NEAR : P_SHADE}, seen ? &W[group] : 0); } };
static void sheetOf(Pen& G, const V3* P, int R, int C, bool back) { for (int i = 0; i < R * C; i++) G.v(P[i]); for (int k = 0; k < R - 1; k++) for (int i = 0; i < C - 1; i++) { const int a = k * C + i, b = a + 1, c = a + C + 1, d = a + C; if (back) { G.tri(a, c, b); G.tri(a, d, c); } else { G.tri(a, b, c); G.tri(a, c, d); } } G.face(); }
// a wheel: tyre, rims with their bolts, a brake disc
static void wheel(int part, double r, double w, bool brake) {
  auto on = [&](Pen& G, int mat, bool nr = false) { if (!nr || FULL) done(G, {part, G_WHEEL, mat, 0, nr ? P_NEAR : P_SHADE}); }; const Fr q = aboutZ(PI / 2), y = aboutY(PI / 2);
  { Pen G = pen(); torus(G, r * 0.72, r * 0.3, 14, 32, PI * 2); for (int j = 0; j <= 14; j++) for (int i = 0; i <= 32; i++) { float* t = NUV.add(2); t[0] = i / 32.0f; t[1] = j / 14.0f; } G.put(y); G.scale(w / (r * 0.6), 1, 1); on(G, TYRE); }
  for (int s = -1; s <= 1; s += 2) { const Fr z = aboutZ(s * PI / 2); { Pen G = pen(); torus(G, r * 0.47, r * 0.035, 6, 28, PI * 2); G.put(moved(y, {s * w * 0.36, 0, 0})); on(G, ALU); } { Pen G = pen(); cyl(G, r * 0.46, r * 0.4, w * 0.12, 24); G.put(moved(z, {s * w * 0.33, 0, 0})); on(G, ALU); } { Pen G = pen(); cyl(G, r * 0.16, r * 0.2, w * 0.1, 14); G.put(moved(z, {s * w * 0.42, 0, 0})); on(G, ALU); } { Pen G = pen(); cyl(G, r * 0.07, r * 0.07, w * 0.06, 10); G.put(moved(q, {s * w * 0.48, 0, 0})); on(G, STEEL); }
    for (int i = 0; i < 8; i++) { const double a = i / 8.0 * PI * 2; Pen G = pen(); cyl(G, r * 0.025, r * 0.025, w * 0.05, 6); G.put(moved(q, {s * w * 0.42, fcos(a) * r * 0.27, fsin(a) * r * 0.27})); on(G, STEEL, true); } }
  { Pen G = pen(); cyl(G, r * 0.42, r * 0.42, w * 0.55, 20); G.put(q); on(G, DARK); } if (brake) { Pen G = pen(); cyl(G, r * 0.36, r * 0.36, 0.02, 24); G.put(moved(q, {-w * 0.2, 0, 0})); on(G, STEEL, true); }
}
// a spat: a teardrop shell round the top of the wheel, a dark liner, a flat floor with a slot for the tyre and a lip round it, a collar at each leg
static void spat(Maker& K, const LegSize& d, int colour, const V3* a, const V3* dir, int nl) {
  const double r = d.r, R0 = r * 1.02, y0 = r * 0.1, Hs = r * 1.05, W = d.w / 2 + 0.045 + r * 0.09, cut = -r * 0.72; const int N = 30, M = 20; auto fx = [&](Pen& G, int mat, int c, bool near = false) { K.to(G, G_FIXED, mat, c, &K.Q, near); };
  double Z[10][2] = {{-1.5, 0}, {-1.35, 0.55}, {-1.05, 0.88}, {-0.6, 0.99}, {0, 1}, {0.7, 0.96}, {1.3, 0.82}, {1.9, 0.55}, {2.4, 0.25}, {2.75, 0}}, f[31][2], edge[31][2]; for (auto& q : Z) q[0] *= r; spline(Z, 10, N, f); V3 *P = anew<V3>(31 * 21), *L = anew<V3>(31 * 21);
  auto sec = [&](double k, double ph, double z) { const double c = fcos(ph), s = fsin(ph), e = c < 0 ? 2.0 / 3 : 1; return V3{W * k * sgn(s) * pw(ab(s), e), y0 + Hs * k * sgn(c) * pw(ab(c), e), z}; };
  for (int k = 0; k <= N; k++) { const double z = f[k][0], w = hi(0.03, f[k][1]), q = (y0 - cut) / (Hs * w), al = q >= 1 ? PI : facos(-pw(q, 1.5)); for (int i = 0; i <= M; i++) { const V3 p = sec(w, -al + 2 * al * i / M, z); P[k * 21 + i] = p; L[k * 21 + i] = {p.x * 0.975, y0 + (p.y - y0) * 0.975, p.z * 0.99}; } edge[k][0] = al >= PI ? 0 : sec(w, al, 0).x; edge[k][1] = z; }
  { const int c = (N / 2) * 21 + M / 2; const bool back = dot(cross(P[c + 1] - P[c], P[c + 22] - P[c]), {0, 1, 0}) < 0; { Pen G = pen(); sheetOf(G, P, N + 1, M + 1, back); fx(G, SKIN, colour); } Pen G = pen(); sheetOf(G, L, N + 1, M + 1, false); fx(G, INTAKE, 0); }
  // the floor: its outline with the slot joined to it by a cut out to the side
  const double ws = d.w / 2 + 0.015, ls = sq(hi(0.01, R0 * R0 - cut * cut)) + 0.03, rr = lo(ws, ls) * 0.9; double slot[25][2]; for (int i = 0; i <= 24; i++) { const int q = (int)fl(i / 6.0001); const double t = (i - q * 6) / 6.0 * PI / 2 + q * PI / 2, cx = (q == 0 || q == 3 ? 1 : -1) * (ws - rr), cz = (q < 2 ? 1 : -1) * (ls - rr); slot[i][0] = cx + fcos(t) * rr; slot[i][1] = cz + fsin(t) * rr; }
  { double Q[31 * 2 + 25 + 3][2]; int n = 0; const double zc = slot[0][1]; auto put = [&](double x, double z) { Q[n][0] = x; Q[n++][1] = z; }; int j = 0; while (j < N && edge[j + 1][1] < zc) j++; const double xe = edge[j][0] + (edge[j + 1][0] - edge[j][0]) * ((zc - edge[j][1]) / nz1(edge[j + 1][1] - edge[j][1]));
    for (int k = 0; k <= j; k++) put(edge[k][0], edge[k][1]); put(xe, zc); for (int i = 0; i <= 24; i++) put(slot[(24 - i) % 24][0], slot[(24 - i) % 24][1]); put(xe, zc); for (int k = j + 1; k <= N; k++) put(edge[k][0], edge[k][1]); for (int k = N; k >= 0; k--) put(-edge[k][0], edge[k][1]);
    Ear E; E.run(&Q[0][0], n); for (int e = 0; e < 2; e++) { Pen G = pen(); const double y = cut + e * 0.004; for (int i = 0; i < n; i++) G.v({Q[i][0], y, Q[i][1]}, {0, -1, 0}); for (int i = 0; i < E.T.n; i += 3) { const int A = E.T[i], B = E.T[i + 1], C = E.T[i + 2]; const double o = (Q[B][0] - Q[A][0]) * (Q[C][1] - Q[A][1]) - (Q[B][1] - Q[A][1]) * (Q[C][0] - Q[A][0]); if (o > 0) G.tri(A, B, C); else G.tri(A, C, B); } fx(G, e ? INTAKE : SKIN, e ? 0 : colour); } }
  { V3 q[26]; for (int i = 0; i <= 25; i++) q[i] = {slot[i % 25][0], cut - 0.002, slot[i % 25][1]}; Pen G = pen(); line(G, q, 26, 0.009, 5, 48); fx(G, RUBBER, 0); }
  for (int i = 0; i < nl; i++) { const double at = ab(a[i].x) < W ? y0 + Hs * sq(1 - a[i].x / W * (a[i].x / W)) * 0.97 : y0; const V3 h = a[i] + dir[i] * ((at - a[i].y) / nz1(dir[i].y)); Pen G = pen(); faired(G, h - dir[i] * 0.03, h + dir[i] * 0.07, 0.07, 0.17, {0, 0, -1}); fx(G, SKIN, colour); }
}
// a whole leg, for a route (all in the part's frame). seen: rays meet it afterwards
static void leg(int part, const double* g, i32 gf, int colour, const Route& R, const Fr* W) {
  const LegSize d = sizes(g, gf); const double len_ = d.len, r = d.r, ww = d.w, ro = d.ro; const bool bogie = d.bogie; const V3 fwd = R.fwd; Maker K; K.part = part; K.seen = W; K.T = R.T; K.Q = R.T; K.Q.t = {0, 0, 0}; if (W) { K.W[G_LEG] = K.W[0] = *W; K.W[G_FIXED] = K.W[G_WHEELS] = of(*W, fig::to({0, -len_, 0})); }
  const Fr Ti = inv(R.T); const Leg& l0 = R.leg[0]; V3 aL[2], up[2]; for (int i = 0; i < R.nl; i++) { aL[i] = go(Ti, R.leg[i].a); up[i] = unit(go(Ti, R.leg[i].bent ? R.leg[i].knee : R.leg[i].top) - aL[i]); }
  { const V3 C = {0, bogie ? 0 : r * 1.1 + 0.04, 0}; const Fr t = d.oleo || bogie ? upTo(unit(aL[0] - C), C) : HERE; const Fr M = d.oleo || bogie ? of(t, fig::to(C * -1)) : HERE; K.U = of(K.T, M); K.R = of(K.Q, M); } // (a raked leg leans its gland, links and piston with it, about the crown)
  const double w = d.faired ? 0.036 : bogie ? ro * 3 : d.tail ? r * 0.45 : ro * 2, c = d.faired ? 0.12 : d.tail ? r * 0.13 : w * 1.7; // (a tail wheel's leg is a leaf spring: wide across, thin along)
  auto S = [&](Pen& G, int mat, int col = 0) { K.to(G, G_LEG, mat, col, 0); }; auto SN = [&](Pen& G, int mat) { K.to(G, G_LEG, mat, 0, 0, true); }; // (already in the part's frame)
  auto L = [&](Pen& G, int mat, int col = 0) { K.to(G, G_LEG, mat, col, &K.U); }; auto LN = [&](Pen& G, int mat) { K.to(G, G_LEG, mat, 0, &K.U, true); }; const int fg = bogie ? G_WHEELS : G_FIXED; // (in the wheel's, on the leg)
  auto F = [&](Pen& G, int mat) { K.to(G, fg, mat, 0, &K.Q); }; auto FN = [&](Pen& G, int mat) { K.to(G, fg, mat, 0, &K.Q, true); }; auto FU = [&](Pen& G, int mat) { K.to(G, fg, mat, 0, &K.R); }; auto FUN = [&](Pen& G, int mat) { K.to(G, fg, mat, 0, &K.R, true); }; // (... riding on the wheel; ... leaning too)
  for (int i = 0; i < R.nl; i++) { const Leg& l = R.leg[i]; const V3 from = l.bent ? l.knee : l.a, u = unit(l.top - from);
    if (l.bent) { { Pen G = pen(); faired(G, l.a, l.knee + unit(l.knee - l.a) * (w * 0.3), w, c, fwd); S(G, SKIN, colour); } { Pen G = pen(); faired(G, l.knee, l.top, w, c, fwd); S(G, SKIN, colour); } Pen G = pen(); sphere(G, 12, 8); G.scale(w * 0.62, w * 0.62, w * 0.62); G.put(fig::to(l.knee)); S(G, SKIN, colour); } else { Pen G = pen(); faired(G, l.a, l.top, w, c, fwd); S(G, SKIN, colour); }
    Pen G = pen(); if (l.met && R.boot) { flare(G, l.top, u, l.n, w, c, fwd); S(G, SKIN, colour); } else { faired(G, l.top - u * 0.05, l.top + u * 0.02, w * 1.25, c * 1.15, fwd); S(G, ANODISED); } }
  const V3 sb = l0.a, st = l0.bent ? l0.knee : l0.top; auto aft = [&](V3 a, V3 b) { return unit(off(fwd * -1, unit(b - a))); }; auto hose = [&](V3 b, double t0, double t1, double t2, double out, double rad, int seg) { const V3 af = aft(sb, st); const V3 p[3] = {lerp(sb, b, t0) + af * out, lerp(sb, b, t1) + af * out, lerp(sb, b, t2) + af * out}; Pen G = pen(); line(G, p, 3, rad, seg); SN(G, RUBBER); };
  for (int i = 0; i < R.nb; i++) { const double k = ro * (bogie ? 1.1 : 0.9); Pen G = pen(); faired(G, R.brace[i].a, R.brace[i].b, k, k * 1.7, fwd); S(G, SKIN, colour); }
  auto across = [&](double rad, double L_, int seg, V3 at, int mat) { Pen G = pen(); cyl(G, rad, rad, L_, seg); G.put(moved(aboutZ(PI / 2), at)); F(G, mat); };
  if (d.faired) { // (spring steel into a spat; a step on a single leg, the brake line down its back)
    if (R.nl == 1) { const V3 p = lerp(sb, st, 0.5), uy = turn(R.T, {0, 1, 0}), out = turn(R.T, {R.side > 0 ? 1.0 : -1.0, 0, 0}); { Pen G = pen(); box(G, 0.16, 0.012, 0.12, {0.08, 0, 0}); G.put({out, uy, unit(cross(out, uy)), p}); SN(G, ALU); } { Pen G = pen(); bar(G, p, p + out * 0.08, 0.02, 0.02, 5); SN(G, STEEL); } hose(l0.top, 0.95, 0.5, 0.08, 0.03, 0.007, 4); }
    spat(K, d, colour, aL, up, R.nl); across(0.025, ww + 0.12, 8, {0, 0, 0}, STEEL);
  } else if (bogie) {
    { Pen G = pen(); faired(G, {0, d.gland - 0.04, 0}, {0, d.gland + 0.04, 0}, w * 1.1, c * 1.1, {0, 0, -1}); L(G, STEEL); } { Pen G = pen(); bar(G, {0, len_ * 0.42, -ro * 2.5}, {0, len_ * 0.3, -ro * 4}, 0.07, 0.04); LN(G, STEEL); } hose(st, 0.9, 0.5, 0.1, ro * 3.05, 0.018, 5);
    { Pen G = pen(); cyl(G, ro * 1.05, ro * 1.05, len_ * 0.5, 14); G.put(fig::to({0, len_ * 0.25 + 0.05, 0})); FU(G, CHROME); } { Pen G = pen(); bar(G, {0, len_ * 0.3, -ro * 4}, {0, len_ * 0.12, -ro * 1.2}, 0.07, 0.04); FUN(G, STEEL); }
    { Pen G = pen(); cyl(G, 0.06 + r * 0.06, 0.06 + r * 0.06, r * 3.4, 12); G.put(aboutX(PI / 2)); F(G, STEEL); } for (int s = -1; s <= 1; s += 2) across(0.05 + r * 0.04, ww * 2.1, 10, {0, 0, s * r * 1.2}, STEEL);
  } else if (d.car) {
    { Pen G = pen(); cyl(G, ro, ro, len_ * 0.5, 12); G.put(fig::to({0, len_ * 0.75, 0})); L(G, SKIN, colour); } { V3 q[41]; for (int k = 0; k <= 40; k++) { const double a = k * 0.9; q[k] = {fcos(a) * ro * 1.6, len_ - k / 40.0 * len_ * 0.45 - 0.02, fsin(a) * ro * 1.6}; } Pen G = pen(); line(G, q, 41, 0.012, 4, 80); LN(G, TIP); }
    { Pen G = pen(); cyl(G, ro * 0.7, ro * 0.7, len_ * 0.6, 10); G.put(fig::to({0, len_ * 0.3, 0})); F(G, CHROME); } Pen G = pen(); bar(G, {0, 0, 0}, {-(ww * 0.5 + 0.02), 0, 0}, 0.07, 0.07, 8); F(G, STEEL);
  } else if (d.tail) { // (a swivel head; below it a castering fork with its tyre, a steering horn across the crown)
    const V3 h = aL[0]; const double hr = r * 0.2, cr = h.y - 0.05, fx = ww * 0.5 + r * 0.1; { Pen G = pen(); cyl(G, hr, hr * 1.15, 0.07, 14); G.put(fig::to({h.x, h.y - 0.02, h.z})); L(G, STEEL); } { Pen G = pen(); cyl(G, hr * 0.6, hr * 0.6, 0.02, 10); G.put(fig::to({h.x, h.y + 0.025, h.z})); LN(G, CHROME); }
    { Pen G = pen(); box(G, 2 * fx + r * 0.16, r * 0.14, r * 0.36, {0, cr, h.z}); F(G, STEEL); } for (int s = -1; s <= 1; s += 2) { Pen G = pen(); bar(G, {s * fx, cr, h.z}, {s * fx, 0, 0}, r * 0.1, r * 0.22); F(G, STEEL); } across(r * 0.12, 2 * fx + r * 0.2, 8, {0, 0, 0}, STEEL); Pen G = pen(); bar(G, {-r * 0.75, cr + r * 0.1, h.z}, {r * 0.75, cr + r * 0.1, h.z}, r * 0.1, r * 0.08); FN(G, STEEL);
  } else { // (an oleo: gland nut; chrome piston, fork and axle ride with the wheel; a scissor link in front)
    { Pen G = pen(); faired(G, {0, d.gland - 0.018, 0}, {0, d.gland + 0.018, 0}, w * 1.12, c * 1.12, {0, 0, -1}); L(G, STEEL); } const double cr = r * 1.1 + 0.04, pl = len_ - cr - d.cl * 0.35, fx = ww * 0.5 + 0.04; { Pen G = pen(); cyl(G, ro * 0.72, ro * 0.72, pl, 12); G.put(fig::to({0, cr + pl / 2, 0})); FU(G, CHROME); }
    { Pen G = pen(); box(G, ww + 0.12, 0.07, 0.1, {0, cr, 0}); F(G, STEEL); } for (int s = -1; s <= 1; s += 2) { Pen G = pen(); bar(G, {s * fx, cr, 0}, {s * fx, 0, 0}, 0.03, 0.08); F(G, STEEL); } across(0.025, ww + 0.14, 8, {0, 0, 0}, STEEL);
    const double yL = len_ - d.cl * 0.52, zT = -ro * 1.5 - 0.02; const V3 ap = {0, d.gland - 0.04 - (d.gland - cr) * 0.35, zT - hi(0.06, len_ * 0.08)};
    { Pen G = pen(); bar(G, {0, yL, zT}, ap, 0.03, 0.022); LN(G, STEEL); } { Pen G = pen(); bar(G, ap, {0, cr + 0.02, zT}, 0.03, 0.022); FUN(G, STEEL); } { Pen G = pen(); bar(G, {0, yL, -ro * 0.5}, {0, yL, zT - 0.012}, 0.05, 0.035); LN(G, STEEL); } { Pen G = pen(); bar(G, {0, cr + 0.02, -0.03}, {0, cr + 0.02, zT - 0.012}, 0.05, 0.035); FUN(G, STEEL); } { Pen G = pen(); bar(G, {-0.02, ap.y, ap.z}, {0.02, ap.y, ap.z}, 0.03, 0.03, 6); LN(G, STEEL); }
    if (!d.steer) { hose(st, 0.95, 0.5, 0.05, ro * 2 + 0.01, 0.009, 5); const V3 q[3] = {{0, cr + 0.2, ro * 1.2}, {-ww * 0.3, cr * 0.6, ro * 1.4}, {-fx, r * 0.2, 0.06}}; Pen G = pen(); line(G, q, 3, 0.009, 5); FN(G, RUBBER); }
    else { const V3 q = lerp(sb, st, 0.75), u = unit(st - sb); { Pen G = pen(); faired(G, q - u * 0.04, q + u * 0.04, w * 1.3, c * 1.25, fwd); S(G, STEEL); } Pen G = pen(); bar(G, q, q + turn(R.T, {ro * 2.6, 0.1, ro * 0.6}), 0.035, 0.035, 6); SN(G, CHROME); }
    if (d.steer && r < 0.3 && len_ > 0.6) { Pen G = pen(); torus(G, r * 1.05, 0.02, 4, 16, PI * 0.6); G.put(aboutY(PI / 2)); G.put(aboutX(-PI * 0.2)); FN(G, DARK); }
  }
  if (!W) wheel(part, r, ww, bogie || !d.steer); // (routed: it has its wheels, kern/build/fitting.h turns them)
}
// with nothing to stand under: legs to the part's origin (part pictures)
static Route plain(const double* g, i32 gf) {
  Route R; const LegSize d = sizes(g, gf); R.T = fig::to({0, -d.len, 0}); V3 a[2]; R.nl = anchors(d, gf & TAILWHEEL, -1, a); for (int i = 0; i < R.nl; i++) { R.leg[i].a = a[i] + R.T.t; R.leg[i].top = {0, 0, 0}; }
  if (d.oleo && !d.steer && !d.faired && d.len > 1.2) R.brace[R.nb++] = {{0, -d.cl * 0.45, 0}, {0, 0, d.len * 0.38}}; if (d.bogie) { R.brace[R.nb++] = {{0, -d.len * 0.32, 0}, {0, 0, d.len * 0.42}}; R.brace[R.nb++] = {{0, -d.len * 0.25, 0}, {d.ro * 6, 0, 0}}; } return R;
}
// a float's or a skid's posts. (kind: a float's are steel, a skid's in its paint)
struct Strut { V3 a, b; double k = 1; bool foot = false; };
static void struts(int part, const double* st, bool skid, int colour, const Strut* S, int n, const Leg* boots, int nb, V3 fwd, const Fr* W) {
  Maker K; K.part = part; K.seen = W; if (W) K.W[G_LEG] = *W; const int mat = skid ? GLOSS : STEEL, col = skid ? colour : 0; const double w0 = st[3], c0 = st[4];
  for (int i = 0; i < n; i++) { const double w = w0 * S[i].k, c = c0 * S[i].k; { Pen G = pen(); faired(G, S[i].a, S[i].b, w, c, fwd); K.to(G, G_LEG, mat, col, 0); } if (S[i].foot) { const V3 d = unit(S[i].b - S[i].a); Pen G = pen(); faired(G, S[i].a - d * 0.02, S[i].a + d * 0.06, w * 1.5, c * 1.3, fwd); K.to(G, G_LEG, mat, col, 0); } }
  for (int i = 0; i < nb; i++) { Pen G = pen(); flare(G, boots[i].top, boots[i].a, boots[i].n, w0, c0, fwd); K.to(G, G_LEG, mat, col, 0); } // (a: which way up)
}

// ---- routing: rays both ways, the control surfaces known
static const double DEG = PI / 180; static Set GEARSEES;
static Hit meets(V3 from, V3 dir, double far) { Hit h = cast(GEARSEES, from, dir, far, true); if (h && dot(h.n, dir) > 0) h.n = h.n * -1; return h; }
static inline bool moving(const Hit& h) { return OBJ[h.o].f & MOVES; }
// One leg from A aiming at O. The first solid skin straight on; else the whole leg leans (to 40 degrees; to 85 with nothing above) onto the cheapest
// solid point; else a knee below the obstacle and the cheapest point round it. side: which way is outboard (0: it only leans fore and aft, so that it
// stays symmetric). C: what an oleo leans about, so that piston and cylinder stay in line. Near ties keep the first, so mirrored legs pick the same
struct Found { bool on = false; V3 top, n; double cost; };
static Leg routeLeg(V3 A, V3 O, double s, int side, const V3* C, V3 Ot) {
  Leg L; L.a = A; const V3 dir = unit(O - A); const double dO = hi(1e-3, len(O - A)); const Hit h = meets(A, dir, dO + 2.5 * s); if (h && !moving(h)) { L.top = h.p + dir * (0.02 * s); L.n = h.n; L.met = true; return L; }
  const V3 e2 = unit(off(FW, dir)), e1 = unit(off(off(RIGHT * (side ? side : 1), dir), e2));
  auto scan = [&](V3 from, double t0, double t1, double dt, double far) { Found B; auto tryOne = [&](V3 d) { const double t = facos(lo(1, dot(d, dir))); if (t > t1 * DEG + 1e-6) return; const Hit k = meets(from, d, far); if (!k || moving(k) || k.d < 0.03 * s) return; const double cost = k.d * (1 + 0.8 * (1 - fcos(t)) + 0.8 * ab(dot(d, e1))); if (!B.on || cost < B.cost - 1e-3 * s) { B.on = true; B.cost = cost; B.top = k.p + d * (0.02 * s); B.n = k.n; } };
    tryOne(unit(Ot - from)); for (double th = t0; th <= t1; th += dt) for (int ph = side ? 0 : 90; ph < 360; ph += side ? 20 : 180) tryOne(dir * fcos(th * DEG) + e1 * (fsin(th * DEG) * fcos(ph * DEG)) + e2 * (fsin(th * DEG) * fsin(ph * DEG))); return B; };
  const V3 P = C ? *C : A; const double pa = len(A - P); Found K = scan(P, 5, 40, 7, dO + 2.5 * s + pa); if (!K.on && (!h || h.d < 0.2 * s)) K = scan(P, 45, 85, 8, 3.5 * s); if (K.on) { L.a = P + unit(K.top - P) * pa; L.top = K.top; L.n = K.n; L.met = true; return L; }
  const double kd = h ? lo(dO, h.d - 0.08 * s) : 0; for (double f = 1; f >= 0; f -= 0.5) { const bool k = kd * f > 0.03 * s; const V3 q = k ? A + dir * (kd * f) : A; const Found B = scan(q, 12, 85, 8, 3.5 * s); if (B.on) { L.top = B.top; L.n = B.n; L.met = true; L.bent = k; L.knee = q; return L; } if (!k) break; }
  L.top = O; return L; // (nothing solid in reach: it ends at the part's origin)
}
// a brace from F on the leg to the nearest solid structure along either of two ways, climbing
static bool routeBrace(V3 F, V3 h0, V3 h1, double s, double most, double r0, Brace& B) {
  double bd = INF; for (int k = 0; k < 2; k++) for (int e = 25; e <= 65; e += 10) { const V3 d = unit((k ? h1 : h0) * fcos(e * DEG) + UP * fsin(e * DEG)); const Hit h = meets(F + d * r0, d, most); if (!h || moving(h) || h.d < 0.15 * s) continue; if (bd == INF || h.d < bd - 1e-3 * s) { bd = h.d; B = {F, h.p + d * (0.02 * s)}; } } return bd < INF;
}
static void sayLeg(const Leg& l) { say(l.a); say(l.bent); say(l.knee); say(l.top); say(l.met); say(l.n); }
static inline int sideOf(const Part& p) { return ab(p.pos.x) < 0.05 ? 0 : p.pos.x > 0 ? 1 : -1; }
static void oldLegs(int pi) { for (int i = 0; i < OBJ.n; i++) if (OBJ[i].part == pi && (OBJ[i].f & OLDLEG)) OBJ[i].f |= GONE; }
static Route routeGear(int pi, Leg* W) {
  const Part& p = PARTS[pi]; const LegSize d = sizes(p.g, p.gear); const Fr& I = INV[pi]; const double s = sizeOf(p.W); const int side = sideOf(p); const double m = p.is(MIRROR) ? 1 : -1; const double q[4] = {-p.q[0], m * p.q[1], m * p.q[2], p.q[3]};
  Route R; R.T = frameOf(q, {0, -d.len, 0}); const Fr TW = of(p.W, R.T); R.side = side ? -side * (p.is(MIRROR) ? -1 : 1) : 0; const V3 O = p.W.t, up = unit(turn(TW, {0, 1, 0})), C = go(TW, {0, d.bogie ? 0 : d.r * 1.1 + 0.04, 0}); V3 a[2]; R.nl = anchors(d, p.gear & TAILWHEEL, R.side, a);
  for (int i = 0; i < R.nl; i++) { const V3 A = go(TW, a[i]); W[i] = routeLeg(A, d.faired ? O : A + up * hi(0.05, dot(O - A, up)), s, side, d.faired ? 0 : &C, O); }
  Brace B[2]; const V3 top = W[0].bent ? W[0].knee : W[0].top; const double ro = d.ro * s;
  if (len(top - W[0].a) > 0.5 * s && ((d.oleo && !d.steer && !d.faired && d.len > 1.2) || d.bogie)) { const V3 in_ = RIGHT * (side ? -side : 1); const double most = d.len * s * 0.9; if (routeBrace(lerp(W[0].a, top, 0.4), FW * -1, FW, s, most, ro * 1.6, B[R.nb])) R.nb++; if (d.bogie && side && routeBrace(lerp(W[0].a, top, 0.55), in_, in_ * -1, s, most, ro * 1.6, B[R.nb])) R.nb++; }
  R.boot = !(p.gear & RETRACTS); R.fwd = way(I, FW); for (int i = 0; i < R.nl; i++) { const Leg& l = W[i]; Leg& o = R.leg[i]; o = l; o.a = go(I, l.a); o.top = go(I, l.top); if (l.bent) { o.knee = go(I, l.knee); R.boot = true; } if (l.met) o.n = way(I, l.n); } for (int i = 0; i < R.nb; i++) R.brace[i] = {go(I, B[i].a), go(I, B[i].b)};
  { Told t(T_ROUTE); say(pi); say(R.nl); say(R.nb); say(0); for (int i = 0; i < R.nl; i++) sayLeg(W[i]); for (int i = 0; i < R.nb; i++) { say(B[i].a); say(B[i].b); } } oldLegs(pi); leg(pi, p.g, p.gear, p.colour, R, &p.W); return R;
}
static void routeStruts(int pi, bool partner) {
  const Part& p = PARTS[pi]; const Fr& I = INV[pi]; const double s = sizeOf(p.W); const int side = sideOf(p); const bool skid = p.gear & SKID; const V3 up = way(p.W, {0, 1, 0}), in_ = RIGHT * -side; Leg L[2], bo[2]; Strut S[8]; int n = 0, nb = 0, nf = 0; V3 fr[3][2];
  for (int i = 0; i < 2; i++) { const V3 B = go(p.W, {0, p.st[0], p.st[1 + i]}); L[i] = routeLeg(B, B + up * s + in_ * ((skid ? 0.35 : 0.2) * s), s, side, 0, B + up * s + in_ * ((skid ? 0.35 : 0.2) * s)); }
  auto add = [&](V3 a, V3 b, double k, bool foot) { S[n].a = go(I, a); S[n].b = go(I, b); S[n].k = k; S[n++].foot = foot; }; auto free_ = [&](V3 a, V3 b) { if (meets(a, unit(b - a), len(b - a))) return; add(a, b, 0.7, false); fr[nf][0] = a; fr[nf++][1] = b; };
  V3 foot[2]; for (int i = 0; i < 2; i++) foot[i] = go(p.W, {0, p.st[0], p.st[1 + i]});
  for (int i = 0; i < 2; i++) { const Leg& l = L[i]; const V3 q = l.bent ? l.knee : foot[i]; if (l.bent) { add(foot[i], l.knee, 1, true); add(l.knee, l.top, 1, false); } else add(foot[i], l.top, 1, true); if (l.met) { bo[nb].top = go(I, l.top); bo[nb].n = way(I, l.n); bo[nb++].a = way(I, unit(l.top - q)); } }
  if (!skid) { free_(foot[1] + up * (0.08 * s), lerp(foot[0], L[0].bent ? L[0].knee : L[0].top, 0.8)); if (partner) for (int i = 0; i < 2; i++) { const V3 a = lerp(foot[i], L[i].bent ? L[i].knee : L[i].top, 0.25); V3 b = go(ROOTI, a); b.x = 0; free_(a, go(ROOT, b)); } } // (an N; bars to the middle plane, where the other float's meet them)
  { Told t(T_ROUTE); say(pi); say(2); say(0); say(nf); for (int i = 0; i < 2; i++) { L[i].a = foot[i]; sayLeg(L[i]); } for (int i = 0; i < nf; i++) { say(fr[i][0]); say(fr[i][1]); } } oldLegs(pi); struts(pi, p.st, skid, p.colour, S, n, bo, nb, way(I, FW), &p.W);
}

// ---- wells and doors of legs that fold; the boot of a fixed one that isn't routed
static void gearJoint(int gi, const Set& structure, bool partner) {
  const Part& p = PARTS[gi]; const Fr& I = INV[gi]; const V3 down = way(p.W, {0, -1, 0}), up = down * -1; const bool folds = p.gear & RETRACTS; Leg W[2]; if (p.gear & FLOATS) { if (p.gear & STRUTTED) routeStruts(gi, partner); return; }
  const bool routed = p.gear & LEG; V3 sp, sn; Set S = structure; const int skin = PARTS[p.parent].colour; if (routed) { routeGear(gi, W); if (!folds || W[0].bent || !W[0].met) return; S = Set(); for (int i = 0; i < GEARSEES.n; i++) if (!(OBJ[GEARSEES[i]].f & MOVES)) S.push(GEARSEES[i]); sp = W[0].top; sn = W[0].n; }
  else { const Hit h = cast(S, p.W.t + down * 0.1, up, 1.2); if (!h) return; sp = h.p; sn = h.n; }
  const double r = p.g[3], ln = p.g[4];
  if (!folds) { const double rr = (0.035 + r * 0.08) * sizeOf(p.W); Pen G = pen(); sphere(G, 16, 8, 0, PI * 2, 0, PI / 2); G.scale(rr, rr * 0.9, rr * 3); G.put(fig::to({0, 0, rr * 0.9})); Fr f = frameAt(sp - sn * 0.02, sn, FW); G.put(f); joint(G, gi, SKIN, skin); return; }
  const bool fore = ab(p.pos.x) < 0.35 || (p.gear & NOSEFOLD), four = p.gear & FOURWHEEL; const V3 fd = fore ? V3{0, 0, p.gear & NOSEFOLD ? -1.0 : 1.0} : V3{-sgn(p.pos.x) * (p.is(MIRROR) ? -1 : 1), 0, 0}, cd = unit(cross({0, 1, 0}, fd)); const double ww = r * 0.6, Lb = ln + r * (four ? 1.9 : 1.05), Wb = four ? ww * 2.6 + 0.35 : hi(r * 1.1, ww + 0.22);
  // the well follows the skin where it's close to the plane the strut meets it in, flat where it curves away, and ends where it falls off
  const V3 at = go(I, sp), a0 = routed ? V3{at.x, 0, at.z} : V3{0, 0, 0}; const double tol = Wb * 0.14; V3 P[8][5]; int nr = 0;
  for (int i = 0; i <= 7; i++) { bool gone = false; for (int j = 0; j <= 4; j++) { V3 q = fd * (-0.12 * Lb + 1.12 * Lb * (i / 7.0)) + cd * ((j / 4.0 - 0.5) * Wb) + a0; q.y = at.y + 0.5; const Hit h = cast(S, go(p.W, q) + down * 1.6, up, 2.6); const double y = h ? go(I, h.p).y : at.y - 1; if (ab(y - at.y) > tol) gone = true; q.y = clampd(y, at.y - tol, at.y + tol); P[nr][j] = q; } if (gone && i > 2) break; nr++; }
  if (nr < 3) return; for (int k = 0; k < 2; k++) for (int i = 1; i < nr - 1; i++) for (int j = 0; j <= 4; j++) P[i][j].y = (P[i - 1][j].y + P[i][j].y * 2 + P[i + 1][j].y) / 4; for (int i = 0; i < nr; i++) for (int j = 0; j <= 4; j++) P[i][j] = go(p.W, P[i][j]);
  { V3 Q[40]; for (int i = 0; i < nr; i++) for (int j = 0; j < 5; j++) Q[i * 5 + j] = P[i][j] + down * 0.004; Pen G = pen(); grid(G, Q, nr, 5, &down); place(G, I); done(G, {gi, G_WELL, BAY, 0, P_JOINT}, &p.W); }
  Told t(T_DOORS); say(gi); for (int half = 0; half < 2; half++) { V3 R[8 * 6]; for (int i = 0; i < nr; i++) for (int c = 0; c < 3; c++) { const V3 q = P[i][half ? 2 + c : c] + down * 0.012; R[i * 6 + c] = q; R[i * 6 + 5 - c] = q + up * 0.012; }
    const int hg = half ? 2 : 0; const V3 h0 = go(I, R[hg]), ax = unit(go(I, R[(nr - 1) * 6 + hg]) - h0), fr = go(I, R[(nr - 1) / 2 * 6 + (half ? 0 : 2)]) - h0; say(h0); say(ax); say(spun(fr, ax, 1.4).y < fr.y ? 1 : -1); Pen G = pen(); loft(G, R, nr, 6, true, true); place(G, I); Fr W2 = of(p.W, fig::to(h0)); G.put(fig::to(h0 * -1)); done(G, {gi, half ? G_DOOR2 : G_DOOR, SKIN, skin, P_JOINT | P_SHADE}, &W2); }
}
}

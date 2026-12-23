// What carries a part down to whatever is really there: a seat's riser and a panel's support, a rotor's mast, struts for a pod that meets nothing,
// an engine's collar and exhaust, a fender. Then a car: its axles, drivetrain and mud flaps, and the feet of cage tubes and the like, each found on
// the built meshes by rays, so it holds whatever body, size, place or mirroring the parts end up with.
#pragma once
#include "fit.h"
namespace fit {
// ---- cockpit fittings, rotors, pods
// what a fitting may stand on: every solid part but this one, and this part's own tub, skirt and sill
static bool structural(const Part& p) { return !p.is(GEARED) && !p.is(ROTOR); }
static Set footings(int pi) { return those([&](const Obj& o) { return o.part >= 0 && (o.part == pi ? (o.f & JOINT) && (o.f & OPAQUE) : (o.f & SOLID) && structural(PARTS[o.part])); }); }
static void fitCockpit(int pi) {
  const Part& p = PARTS[pi]; const Fr& I = INV[pi]; const double s = sizeOf(p.W); const Set S = footings(pi); const V3 down = way(p.W, {0, -1, 0}), fwd = way(p.W, {0, 0, -1}); Interior In_; const bool has = p.in && !QUICK; if (has) { memcpy(In_.bx, p.in, 48); In_.margin = p.in[6]; In_.slack = p.in[7]; In_.d = p.in + 8; In_.n = p.nIn - 8; In_.pad = 0; sectionRoom(p.wide + 2); }
  // (another part's skin inside this cockpit is no floor: interior.js cuts it away once everything is built. The ray goes on through it)
  auto kept = [&](V3 from, V3 dir, double far) { V3 o = from; double left = far; for (int k = 0; k < 8; k++) { Hit h = cast(S, o, dir, left, true); if (!h) return h; const V3 q = go(I, h.p); if (!has || OBJ[h.o].part == pi || depthAt(In_, q.x, q.y, q.z) <= 0) { h.d += far - left; return h; } o = h.p + dir * 0.002; left -= h.d + 0.002; if (left <= 0) break; } return Hit(); };
  for (int k = 0; k < p.nFits; k++) { const double* f = p.fits + k * 7; const V3 q = {f[2], f[3], f[4]}; const bool chair = f[0]; if (f[1] && p.is(TUBBED)) continue; const int mat = chair ? DARK : BLACK; const Hit h = kept(go(p.W, q + V3{0, 0.05, 0}), down, 2.5 * s);
    if (h) { const double y = go(I, h.p).y; if (y >= q.y - 0.004) continue; const double b = y - 0.01, t = q.y + 0.01; Pen G = pen(); box(G, f[5], t - b, f[6], {q.x, (t + b) / 2, q.z}); G.put(HERE); place(G, p.W); joint(G, pi, mat, 0, false); continue; }
    if (chair) continue; const Hit a = kept(go(p.W, q), fwd, 1.5 * s); if (!a) continue; Pen G = pen(); bar(G, q, {q.x, q.y, go(I, a.p).z - 0.01}, f[5], 0.02); place(G, p.W); joint(G, pi, mat, 0, false); } // (nothing under a panel: a shelf forward to the skin ahead)
}
static void fitRotor(int pi) {
  const Part& p = PARTS[pi]; const Fr& I = INV[pi]; const double s = sizeOf(p.W); const Set S = footings(pi);
  if (p.mast) { const Hit h = cast(S, go(p.W, {0, 0.2, 0}), way(p.W, {0, -1, 0}), 3 * s, true); if (!h) return; const double y = go(I, h.p).y, r = p.mast * 1.35; if (y >= -0.004) return; Pen G = pen(); cyl(G, r, r * 1.25, 0.06 - y, 14); G.put(fig::to({0, y / 2, 0})); place(G, p.W); joint(G, pi, DARK); return; } // (3 cm into the skin, 3 cm up the mast)
  const V3 ax = way(p.W, {1, 0, 0}); Hit b; int sg = 0; for (int k = 1; k >= -1; k -= 2) { const Hit h = cast(S, p.W.t, ax * k, 1.5 * s, true); if (h && (!b || h.d < b.d)) { b = h; sg = k; } } if (!b) return; const double x = go(I, b.p).x; // (a tail rotor: a shaft to the nearer skin, a gearbox where it meets it)
  { Pen G = pen(); bar(G, {0, 0, 0}, {x + sg * 0.02, 0, 0}, 0.07, 0.07, 10); place(G, p.W); joint(G, pi, STEEL); } Pen G = pen(); cyl(G, 0.07, 0.09, 0.12, 12); G.put(moved(aboutZ(PI / 2), {x - sg * 0.03, 0, 0})); place(G, p.W); joint(G, pi, DARK);
}
// A pod no skin comes within a centimetre of gets struts the shortest way to one: two round it (beside a body, or inside one), or four along its axis
// (off ahead of a nose, or behind it)
struct Probe { bool on = false, axial = false; V3 a, d, S, P; double gap = INF; int e = 0; bool side = false; };
static void fitMount(int pi) {
  const Part& p = PARTS[pi]; const Fr& I = INV[pi]; const double s = sizeOf(p.W); const Set own = those([&](const Obj& o) { return o.part == pi && (o.f & OPAQUE); }); if (!own.n) return;
  auto may = [&](int j) { return j >= 0 && j != pi && (j == p.parent || !(PARTS[j].is(VALID) && PARTS[j].is(MOUNTED))); }; const Set S = those([&](const Obj& o) { return may(o.part) && (o.f & HOLDS); }); // (another pod it merely touches doesn't hold it up)
  Box lb; for (int i = 0; i < own.n; i++) { const Obj& o = OBJ[own[i]]; if (!o.nv) continue; const Box c = cornersOf(boundsOf(o.P, o.nv), of(I, o.W)); grow(lb, c.a); grow(lb, c.b); } const V3 c = (lb.a + lb.b) * 0.5, sz = lb.b - lb.a; const double R = hi(sz.x, sz.y) * 0.5 * s + 0.5, Lz = sz.z * s;
  auto probe = [&](V3 a, V3 d) { Probe r; const Hit h = cast(own, a + d * (R + Lz), d * -1, R + Lz, true); if (!h) return r; r.on = true; r.a = a; r.d = d; r.S = h.p; const double rho = len(h.p - a); const Hit t = cast(S, a, d, rho + 4 * s, true); if (t) { r.P = t.p; r.gap = t.d - rho; } return r; };
  V3 to_ = {0, 0, 0}; for (int j = 0; j < NP; j++) if (may(j) && PARTS[j].is(VALID)) { Box b; for (int i = 0; i < OBJ.n; i++) if (OBJ[i].part == j && !(OBJ[i].f & GONE) && OBJ[i].nv) { grow(b, OBJ[i].wb.a); grow(b, OBJ[i].wb.b); } if (b.a.x <= b.b.x) to_ = to_ + go(I, (b.a + b.b) * 0.5) - c; } const double tl = nz1(len(to_));
  struct Job { double w, f, x, y; int e, ox, oy; } J[46]; int n = 0; for (double f : (const double[]){0.5, 0.25, 0.75}) for (int k = 0; k < 12; k++) { const double t = k / 12.0 * PI * 2, x = fcos(t), y = fsin(t); J[n++] = {-(x * to_.x + y * to_.y) / tl + f * 0.01, f, x, y, 0, 0, 0}; }
  static const int O5[5][2] = {{0, 0}, {1, 0}, {-1, 0}, {0, 1}, {0, -1}}; for (int e = -1; e <= 1; e += 2) for (auto& o : O5) J[n++] = {-(e * to_.z) / tl + 0.005, 0, 0, 0, e, o[0], o[1]}; msort(J, n, [](const Job& a, const Job& b) { return a.w < b.w; });
  Probe A[46]; int m = 0; for (int i = 0; i < n; i++) { const Job& j = J[i]; Probe r = j.e ? probe(go(p.W, {c.x + j.ox * sz.x * 0.25, c.y + j.oy * sz.y * 0.25, c.z}), way(p.W, {0, 0, (double)j.e})) : probe(go(p.W, {c.x, c.y, lb.a.z + sz.z * j.f}), way(p.W, {j.x, j.y, 0})); if (!r.on) continue; if (r.gap <= 0.01) return; r.e = j.e; r.side = j.ox || j.oy; A[m++] = r; } // (the ones that face what carries it first: one that reaches settles it)
  int b = -1; for (int pass = 0; pass < 2; pass++) for (int i = 0; i < m; i++) if (!A[i].e == !pass && (b < 0 || A[i].gap < A[b].gap)) b = i; if (b < 0 || !(A[b].gap < INF)) return; Probe T[8]; int k = 0;
  if (!A[b].e) { for (int g = -1; g <= 1; g += 2) { const Probe r = probe(A[b].a + way(p.W, {0, 0, 1}) * (0.2 * g * Lz), A[b].d); if (r.on && r.gap < INF) T[k++] = r; } } else for (int i = 0; i < m; i++) if (A[i].e == A[b].e && A[i].gap < INF && A[i].side) T[k++] = A[i]; if (!k) T[k++] = A[b];
  const double w = lo(0.12, hi(0.03, R * 0.12)); for (int i = 0; i < k; i++) { Pen G = pen(); bar(G, T[i].S - T[i].d * 0.015, T[i].P + T[i].d * 0.015, w, w, 8); joint(G, pi, DARK); }
}

// ---- a car's engine and wheels
// its exhaust: the first way out that runs into neither body nor glass; never one through glass; if each touches something, the one that touches least
static const struct { int n; V3 p[4]; } PIPES[5] = {{3, {{0.42, 0.08, 0.3}, {0.42, 0.09, 0.5}, {0.43, 0.12, 0.85}}}, {4, {{0.42, 0.08, 0.3}, {0.52, 0.13, 0.33}, {0.66, 0.26, 0.36}, {0.82, 0.46, 0.44}}}, {4, {{0.42, 0.08, 0.3}, {0.42, -0.06, 0.48}, {0.4, -0.2, 0.8}, {0.4, -0.22, 1.5}}}, {4, {{0.42, 0.08, 0.3}, {0.5, 0.18, 0.36}, {0.52, 0.6, 0.4}, {0.52, 1.05, 0.42}}}, {3, {{0.42, 0.08, 0.3}, {0.5, 0.1, 0.36}, {0.56, 0.1, 0.4}}}}; // (side pipes, zoomies, a dump under, stacks, stubs)
static void pipes(int part, int route, double r, const Fr* W) { // (in the engine's own frame)
  for (int s = 1; s >= -1; s -= 2) { const int n = PIPES[route].n; V3 q[4]; for (int i = 0; i < n; i++) { q[i] = PIPES[route].p[i]; q[i].x *= s; } const V3 e = q[n - 1], d = unit(e - q[n - 2]); const To t = {part, G_PIPE, CHROME, 0, P_SHADE};
    { Pen G = pen(); const int T = n * 8, R = 12; tube(G, q, n, false, T, r, R); for (int k = 0; k < 2; k++) { const int a = k ? T * (R + 1) : 0; V3 m = {0, 0, 0}; for (int i = 0; i < R; i++) m = m + at3(G.P(a + i)) * (1.0 / R); const V3 out = k ? d : unit(q[0] - q[1]); const int c = G.v(m, out); for (int i = 0; i < R; i++) { if (k) G.tri(a + i + 1, a + i, c); else G.tri(a + i, a + i + 1, c); } } done(G, t, W); }
    { Pen G = pen(); const double h = r * 1.4, sl = (r * 1.02 - r * 1.15) / h; for (int y = 0; y < 2; y++) for (int x = 0; x <= 16; x++) { const double a = x / 16.0 * PI * 2, k = y ? r * 1.02 : r * 1.15; G.v({k * fsin(a), y ? -h / 2 : h / 2, k * fcos(a)}, unit({fsin(a), sl, fcos(a)})); } for (int x = 0; x < 16; x++) { G.tri(x, x + 17, x + 1); G.tri(x + 17, x + 18, x + 1); } G.put(upTo(d, e + d * (r * 0.5))); thicken(G, r * 0.12); done(G, t, W); }
    Pen G = pen(); disc(G, r * 0.95, 14); G.put(outTo(d, e + d * 0.004)); done(G, {part, G_PIPE, EXHAUST, 0, P_SHADE}, W); }
}
static void routeExhaust(int pi) {
  const Part& p = PARTS[pi]; auto other = [&](const Obj& o) { return o.part != pi && o.part >= 0; }; const Set S = those([&](const Obj& o) { return other(o) && (o.f & SOLID); }), Q = those([&](const Obj& o) { return other(o) && (o.f & GLASSY); }); int best = -1, least = 0;
  auto hits = [&](const Set& L, const V3* q, int n, bool skip) { int k = 0; for (int i = 0; i < n - 1; i++) { const V3 e = q[i + 1] - q[i]; const double l = len(e), s0 = !i && skip ? lo(0.06, l * 0.3) : 0; const V3 d = unit(e); if (cast(L, q[i] + d * s0, d, l - s0 + p.ex, true)) k++; } return k; }; // (a pipe may start on the skin it leaves)
  for (int r = 0; r < 5; r++) { int g = 0, b = 0; for (int s = 1; s >= -1; s -= 2) { V3 q[4]; for (int i = 0; i < PIPES[r].n; i++) { V3 v = PIPES[r].p[i]; v.x *= s; q[i] = go(p.W, v); } g += hits(Q, q, PIPES[r].n, false); if (!g) b += hits(S, q, PIPES[r].n, true); } if (g) continue; if (best < 0 || b < least) { best = r; least = b; } if (!b) break; }
  { Told t(T_PIPES); say(pi); say(best); } for (int i = 0; i < OBJ.n; i++) if (OBJ[i].part == pi && (OBJ[i].f & OLDPIPE)) OBJ[i].f |= GONE; if (best >= 0) pipes(pi, best, p.ex, &p.W);
}
// where an engine sits in a deck: a rubber collar on the skin round its sump
static void engineCollar(int pi, int bi) {
  const Part& p = PARTS[pi]; const Set S = solids(bi); const V3 up = way(p.W, {0, 1, 0}); V3 q[28];
  for (int i = 0; i < 28; i++) { const double a = i / 28.0 * PI * 2, c = fcos(a), s = fsin(a); const Hit h = cast(S, go(p.W, {sgn(c) * pw(ab(c), 0.4) * 0.24, 0.45, sgn(s) * pw(ab(s), 0.4) * 0.4}), up * -1, 0.75); if (!h || dot(h.n, up) < 0.5) return; q[i] = h.p + h.n * 0.012; } Pen G = pen(); tube(G, q, 28, true, 84, 0.03, 6); joint(G, bi, RUBBER);
}
// a cycle-wing fender on an open-wheel body: a crowned strip that follows the tyre from behind the axle to ahead of its top, two stays; on the wheel's own frame
static void fender(int pi, int colour) {
  const Part& p = PARTS[pi]; const Fr I = undo(p.H); Box b; for (int i = 0; i < OBJ.n; i++) { const Obj& o = OBJ[i]; if (o.part != pi || !(o.f & WHEELY) || !o.nv) continue; const Box c = cornersOf(boundsOf(o.P, o.nv), of(I, o.W)); grow(b, c.a); grow(b, c.b); } if (!(b.a.x <= b.b.x)) return;
  const double w = b.b.x - b.a.x, xc = (b.b.x + b.a.x) / 2, rr = hi(hi(b.b.y, -b.a.y), hi(b.b.z, -b.a.z)), R = rr * 1.07 + 0.03, hw = w * 0.58; auto P = [&](double th, double x, double d) { return V3{x, (R + d) * fcos(th), -(R + d) * fsin(th)}; }; V3 Q[19 * 9];
  for (int i = 0; i <= 18; i++) for (int j = 0; j <= 8; j++) { const double t = j / 8.0 * 2 - 1, e = ab(t) > 0.92 ? -(ab(t) - 0.92) * 0.9 * rr : 0; Q[i * 9 + j] = P(-1.2 + 1.95 * (i / 18.0), xc + t * hw, rr * 0.06 * (1 - t * t) + e); } const V3 up = {0, 1, 0}; const i32 f = P_JOINT | P_SHADE;
  { Pen G = pen(); grid(G, Q, 19, 9, &up); uvs(G, 19, 9, 1 / 18.0, 1 / 8.0); thicken(G, hi(0.008, rr * 0.018)); done(G, {pi, G_FIXED, CARPAINT, colour, f}, &p.H); }
  for (int k = 0; k < 2; k++) { const double th = k ? -0.75 : 0.45; Pen G = pen(); bar(G, P(th, xc - hw * 0.92, 0), {xc - w * 0.5 - 0.02, rr * 0.3 * fcos(th), -rr * 0.3 * fsin(th)}, rr * 0.05, rr * 0.05, 6); done(G, {pi, G_FIXED, DARK, 0, f}, &p.H); }
}

// ---- a car. Pieces for a body are put to it at the end, as one (Later); links that move are told to the page (src/carRig.js moves them)
struct Foot { int part; V3 p, d; double r, back, reach; int mat, colour, on; bool square; }; // (on: 0 anything, 1 a body, 2 the part's own)
static Vec<Foot> FEET;
struct Later { int part; }; // (world frame)
static void put(Pen& G, int part, int mat, int colour = 0) { joint(G, part, mat, colour); }
// a welded plate where a tube meets a surface, a bead round the tube
static void weldPlate(int part, const Hit& h, V3 d, double r) { V3 n = h.n; if (dot(n, d) > 0) n = n * -1; const double t = hi(0.008, r * 0.25); { Pen G = pen(); cyl(G, r * 1.6, r * 1.8, t, 14); G.put(upTo(n, h.p + n * 0.002)); put(G, part, DARK); } Pen G = pen(); torus(G, r * 1.05, r * 0.2, 5, 14, PI * 2); G.put(aboutX(PI / 2)); G.put(upTo(n, h.p + n * (t * 0.6))); put(G, part, DARK); }
static void bracket(int part, const Hit& h, V3 end, double w, bool round = false) { { Pen G = pen(); bar(G, h.p + h.n * (dot(h.n, end - h.p) > 0 ? -0.01 : 0.01), end, w, w * (round ? 1 : 1.6), round ? 8 : 0); put(G, part, DARK); } weldPlate(part, h, unit(end - h.p), w * 1.1); }
struct Axle { Fr M; int body; }; static Vec<Axle> AXLES; // (M: in the world)
// where pieces go: a part (they're in the world) or an axle (they're in its own frame)
struct Where { int part, axle; Fr M; void operator()(Pen& G, int mat) const { if (axle >= 0) { done(G, {-1, G_AXLE + axle, mat, 0, P_JOINT | P_SHADE}); return; } G.put(M); put(G, part, mat); } };
// a differential, in its axle's frame: the pumpkin, a domed cover with its bolts and ribs away from the pinion, the pinion's snout and its flange
static void differential(const Where& to, double Rd, double rt, double way_, bool small_) {
  const double zc = -way_ * Rd * 0.66; const Fr x = aboutX(PI / 2); auto rod = [&](double a, double b, double h, int n, Fr M, V3 at, int mat) { Pen G = pen(); cyl(G, a, b, h, n); G.put(moved(M, at)); to(G, mat); };
  { Pen G = pen(); sphere(G, 22, 16); G.scale(Rd, Rd * 0.9, Rd * 0.82); to(G, HOUSING); } rod(Rd * 0.78, Rd * 0.84, Rd * 0.2, 24, x, {0, 0, zc}, CHROME);
  { Pen G = pen(); sphere(G, 22, 8, 0, PI * 2, 0, PI * 0.42); const double r = Rd * 0.74; G.scale(r, r * 0.55, r); G.put(moved(aboutX(-way_ * PI / 2), {0, 0, zc - way_ * Rd * 0.08})); to(G, CHROME); }
  for (int i = 0; i < 10; i++) { const double a = i / 10.0 * PI * 2; rod(Rd * 0.04, Rd * 0.04, Rd * 0.08, 6, x, {fcos(a) * Rd * 0.72, fsin(a) * Rd * 0.72, zc - way_ * Rd * 0.12}, STEEL); }
  if (!small_) for (int s = -1; s <= 1; s += 2) { Pen G = pen(); box(G, Rd, Rd * 0.06, Rd * 0.06, {0, s * 0.3 * Rd, zc - way_ * Rd * 0.3}); to(G, CHROME); }
  rod(Rd * 0.08, Rd * 0.08, Rd * 0.1, 8, x, {Rd * 0.3, -Rd * 0.15, zc - way_ * Rd * (small_ ? 0.12 : 0.36)}, STEEL); rod(rt * 1.05, rt * 1.5, Rd * 0.9, 16, aboutX(way_ * PI / 2), {0, 0, way_ * Rd * 1.05}, HOUSING); rod(rt * 1.25, rt * 1.25, rt * 0.6, 16, x, {0, 0, way_ * (Rd * 1.5 + rt * 0.1)}, STEEL);
}
// a place on something that moves: a part, a wheel's hub (still: not turning with the steering), an axle
struct Anchor { int kind, at; V3 p; bool still = false; }; enum { ON_PART, ON_HUB, ON_AXLE };
static void link(const Anchor& a, const Anchor& b, int mat, double r, double l = 0) { Told t(T_LINK); for (int k = 0; k < 2; k++) { const Anchor& q = k ? b : a; say(q.kind); say(q.at); say(q.p); say(q.still); } say(mat); say(r); say(l); }
static const int LINKPAINT = HOUSING + 1;
struct Corner { int i, bi; double s, r, w; V3 hub, hm; double kx() const { return -PARTS[i].c[1] * 0.36; } };
// a corner's own links: the page makes them (src/carRig.js cornerLinks); solid: the axle its shock lands on, at x, y. Its mounts are feet
static void corner(const Corner& k, int axle, V3 at) {
  { Told t(T_CORNER); say(k.i); say(axle); say(at); } const Part& p = PARTS[k.i]; const double r = p.c[0], w = p.c[1], xp = -w / 2 - p.c[3], yL = -p.c[2] - r * 0.14, zp = r * 0.56;
  if (axle < 0) for (int s = -1; s <= 1; s += 2) FEET.push({k.i, go(p.S, {xp, yL, s * zp}), {0, 1, 0}, r * 0.045, 0.3, 1.2, DARK, 0, 0, true}); FEET.push({k.i, go(p.S, {-(w / 2 + r * 0.22), -0.03, 0}), {0, 1, 0}, r * 0.1, 0.3, 1.2, DARK, 0, 0, false});
}
struct Line { double z; Vec<int> pair; }; // (two numbers a group: its corners, -1 none)
static void mudFlap(const Corner& k, const Set& S, V3 up, V3 back, V3 side, int bi);
static void carOn(int bi, Corner* C, int n) {
  const Part& b = PARTS[bi]; const Fr Bm = {unit(b.W.x) * (det(b.W) < 0 ? -1 : 1), unit(b.W.y), unit(b.W.z), b.W.t}; const Fr& BI = INV[bi]; const V3 up = Bm.y, back = Bm.z, side = Bm.x; const Set S = solids(bi); auto W = [&](double x, double y, double z) { return go(Bm, {x, y, z}); }; auto Mt = [&](V3 w) { return fig::back(Bm, w); }; auto on = [&](double x, double y, double z) { return Anchor{ON_PART, bi, go(BI, W(x, y, z))}; };
  for (int i = 0; i < n; i++) C[i].hm = Mt(C[i].hub); Vec<Line> LN; bool* used = azero<bool>(n + 1); // (opposite sides, the same height and station: a pair)
  for (int i = 0; i < n; i++) { if (used[i]) continue; used[i] = true; const V3 a = C[i].hm; int m = -1; for (int j = 0; j < n && m < 0; j++) { const V3 q = C[j].hm; if (!used[j] && sgn(q.x) != sgn(a.x) && ab(q.x + a.x) < 0.25 && ab(q.y - a.y) < 0.15 && ab(q.z - a.z) < 0.15 && ab(a.x) > 0.15) m = j; } if (m >= 0) used[m] = true; const double z = m >= 0 ? (a.z + C[m].hm.z) / 2 : a.z; int l = -1; for (int j = 0; j < LN.n && l < 0; j++) if (ab(LN[j].z - z) < 0.3) l = j; if (l < 0) { Line q; q.z = z; LN.push(q); l = LN.n - 1; } LN[l].pair.push(i); LN[l].pair.push(m); }
  double rAvg = 0, yMin = INF; for (int i = 0; i < n; i++) { rAvg += C[i].r / n; yMin = lo(yMin, C[i].hm.y); } const double sc = lo(1.7, hi(0.6, rAvg / 0.5)); auto above = [&](V3 w, double far = 4) { return cast(S, w, up, far, true); }; const Where toBody = {bi, -1, Bm};
  msort(LN.p, LN.n, [](const Line& a, const Line& b) { return a.z < b.z; }); const double zc = LN.n > 1 ? (LN[0].z + LN[LN.n - 1].z) / 2 : LN[0].z - (sgn(LN[0].z) ? sgn(LN[0].z) : 1) * rAvg * 1.3; bool tc = false; double tcy = 0, tcl = 0;
  if (const Hit h = above(W(0, yMin, zc), 8)) { // (a transfer case under the body, between the axles)
    const double cw = 0.26 * sc, ch = 0.22 * sc, cl = 0.34 * sc, top = Mt(h.p).y, cy = top - ch / 2 - 0.012 * sc; auto slab = [&](double x, double y, double z, V3 at, int mat) { Pen G = pen(); box(G, x, y, z, at); toBody(G, mat); }; slab(cw, ch, cl, {0, cy, zc}, HOUSING); for (int k = -1; k <= 1; k++) slab(cw * 1.06, ch * 0.08, ch * 0.08, {0, cy + k * ch * 0.25, zc}, HOUSING); slab(cw * 1.5, 0.024 * sc, cl * 0.6, {0, top - 0.01 * sc, zc}, DARK);
    for (int s = -1; s <= 1; s += 2) { Pen G = pen(); bar(G, {0, cy, zc + s * (cl / 2 - 0.01)}, {0, cy, zc + s * (cl / 2 + 0.05 * sc)}, 0.09 * sc, 0.09 * sc, 12); toBody(G, STEEL); } tc = true; tcy = cy; tcl = cl / 2 + 0.05 * sc; }
  auto caseOut = [&](double z) { return on(0, tcy, zc + (sgn(z - zc) ? sgn(z - zc) : 1) * tcl); }; auto shaft = [&](const Anchor& a, const Anchor& b, double r) { link(a, b, STEEL, r); link(a, b, DARK, r * 1.7, r * 3.2); link(b, a, DARK, r * 1.7, r * 3.2); };
  for (int l = 0; l < LN.n; l++) for (int g = 0; g < LN[l].pair.n; g += 2) {
    int a = LN[l].pair[g], q = LN[l].pair[g + 1]; const double lz = LN[l].z; const int m = q >= 0 ? 2 : 1; const double rt = 0.085 * (q >= 0 ? (C[a].r + C[q].r) / 2 : C[a].r);
    if (q >= 0 && (b.is(SOLIDAXLE) || (PARTS[C[a].i].is(SOLIDAXLE) && PARTS[C[q].i].is(SOLIDAXLE)))) { // one axle across a mirrored pair
      if (C[q].hm.x < C[a].hm.x) { const int t = a; a = q; q = t; } const Corner &A = C[a], &B = C[q]; const V3 hA = go(ROOTI, A.hub), hB = go(ROOTI, B.hub), ax = unit(hB - hA), uy = unit(off(way(ROOTI, b.W.y), ax)); const int k = AXLES.n; const Fr M = of(ROOT, {ax, uy, cross(ax, uy), (hA + hB) * 0.5}), MI = undo(M); AXLES.push({M, bi}); { Told t(T_AXLE); say(k); say(bi); say(A.i); say(B.i); } const Where to = {-1, k, HERE};
      double kn[2]; for (int e = 0; e < 2; e++) { const Corner& c = e ? B : A; kn[e] = go(MI, go(PARTS[c.i].H, {c.kx(), 0, 0})).x; } const double half = go(MI, B.hub).x, Rd = rt * 2.7, z = go(MI, W(0, A.hm.y, tc ? zc : 0)).z, wy = sgn(z) ? sgn(z) : 1, xl = hi(Rd * 1.3, half * 0.62);
      auto rod = [&](double r, double L, double x) { Pen G = pen(); cyl(G, r, r, L, 16); G.put(moved(aboutZ(PI / 2), {x, 0, 0})); to(G, HOUSING); }; auto slab = [&](double x, double y, double z, V3 at) { Pen G = pen(); box(G, x, y, z, at); to(G, HOUSING); }; rod(rt, kn[1] - kn[0], (kn[0] + kn[1]) / 2); for (double x : kn) rod(rt * 1.7, rt * 0.7, x - sgn(x) * rt * 0.3); differential(to, Rd, rt, wy, false);
      for (int s = -1; s <= 1; s += 2) { { Pen G = pen(); bar(G, {s * Rd * 0.5, Rd * 0.55, 0}, {s * xl, rt * 0.8, 0}, rt * 0.35, rt * 0.9); to(G, HOUSING); } slab(rt * 0.7, rt * 2.4, rt * 1.8, {s * xl, -rt * 1.1, wy * rt * 0.4}); slab(rt * 0.5, rt * 1.4, rt * 1.2, {s * Rd * 0.45, Rd * 0.75, wy * rt * 0.3}); } // (a truss, link brackets, shock tabs)
      for (int e = 0; e < 2; e++) { const Corner& c = e ? B : A; const Part& p = PARTS[c.i]; const double x = hi(kn[0] + rt, lo(kn[1] - rt, go(MI, go(p.W, {-(p.c[1] / 2 + p.c[0] * 0.22), -0.03, 0})).x)); slab(rt * 0.9, rt, rt * 1.4, {x, rt * 0.75, 0}); corner(c, k, {x, rt * 1.2, 0}); }
      if (PARTS[A.i].c[4] && PARTS[B.i].c[4]) { auto arm = [&](const Corner& c) { const double r = PARTS[c.i].c[0]; return Anchor{ON_HUB, c.i, {c.kx() - r * 0.06, -r * 0.1, r * 0.36}}; }; link(arm(A), arm(B), STEEL, rt * 0.38); } // (a tie rod)
      for (int u = 0; u < 2; u++) for (int s = -1; s <= 1; s += 2) { const V3 at = u ? V3{s * Rd * 0.45, Rd * 0.85, 0} : V3{s * xl, -rt * 1.9, 0}, pm = Mt(go(M, at)); const double e = sgn((tc ? zc : 0) - pm.z), dz = e ? e : sgn(pm.z) ? -sgn(pm.z) : 1; const Hit h = above(W(pm.x * (u ? 2.4 : 1), pm.y, pm.z + dz * hi(Rd * 3, half * 0.75) * (u ? 0.8 : 1))); if (!h) continue; const V3 end = h.p - up * (rt * 1.4); bracket(bi, h, end, rt * 0.7); link({ON_AXLE, k, at}, {ON_PART, bi, go(BI, end)}, LINKPAINT, rt * 0.42); } // (four links to the body)
      if (tc) shaft(caseOut(lz), {ON_AXLE, k, {0, 0, wy * (Rd * 1.62 + rt * 0.3)}}, rt * 0.42);
    } else { // each wheel by itself: a differential under the body, a half shaft to each hub
      const double yH = m == 2 ? lo(C[a].hm.y, C[q].hm.y) : C[a].hm.y; const Hit h = above(W(0, yH, lz)); if (!h) { corner(C[a], -1, {0, 0, 0}); if (m == 2) corner(C[q], -1, {0, 0, 0}); continue; }
      const double Rd = rt * 2.2, cy = hi(Mt(h.p).y - Rd * 0.8, yH - Rd * 0.2), e = tc ? sgn(zc - lz) : -sgn(lz), wy = e ? e : 1; const Where to = {bi, -1, of(Bm, fig::to({0, cy, lz}))}; differential(to, Rd, rt, wy, true); for (int s = -1; s <= 1; s += 2) { Pen G = pen(); cyl(G, rt * 1.1, rt * 1.1, Rd * 0.5, 14); G.put(moved(aboutZ(PI / 2), {s * Rd * 0.95, 0, 0})); to(G, HOUSING); } bracket(bi, h, W(0, cy, lz), Rd * 0.7, true);
      for (int j = 0; j < m; j++) { const Corner& c = C[j ? q : a]; corner(c, -1, {0, 0, 0}); shaft(on((c.hm.x < 0 ? -1 : 1) * Rd * 1.2, cy, lz), {ON_HUB, c.i, {c.kx(), 0, 0}}, rt * 0.5); } if (tc) shaft(caseOut(lz), on(0, cy, lz + wy * (Rd * 1.62 + rt * 0.3)), rt * 0.42);
    }
  }
  if (b.is(FLAPS)) for (int i = 0; i < n; i++) mudFlap(C[i], S, up, back, side, bi);
}
static void mudFlap(const Corner& k, const Set& S, V3 up, V3 back, V3 side, int bi) {
  const double r = k.r, w = k.w, ln = PARTS[k.i].c[2] * k.s, clr = 0.05 * k.s + r * 0.04 + (PARTS[k.i].c[4] ? w * 0.5 * fsin(0.62) : 0), z0 = r + clr, fw = w * 1.08, top = r * 0.32, H = r * 1.04, th = hi(0.012, r * 0.025); const V3 out = side * (k.hm.x < 0 ? -1 : 1), hub = k.hub;
  auto at = [&](double x, double t) { const double q = 2 * x / fw; return hub + side * x + up * (top - t * H) + back * (z0 + r * 0.06 * t * t + r * 0.03 * t * t * q * q); }; V3 P[9 * 7]; for (int j = 0; j <= 8; j++) for (int i = 0; i <= 6; i++) P[j * 7 + i] = at((i / 6.0 - 0.5) * fw, j / 8.0);
  { Pen G = pen(); grid(G, P, 9, 7, &back); thicken(G, th); put(G, bi, RUBBER); } const V3 bk = back * (r * 0.012); for (int i = 0; i < 3; i++) { const double t = 0.3 + 0.15 * i; Pen G = pen(); bar(G, at(-fw * 0.42, t) + bk, at(fw * 0.42, t) + bk, r * 0.035, r * 0.02); put(G, bi, RUBBER); }
  const V3 bc = at(0, 0.8) + back * (r * 0.01); const double br = fw * 0.15; { Pen G = pen(); cyl(G, br, br, r * 0.02, 20); G.put(upTo(back, bc)); put(G, bi, CHROME); } // (a chrome badge, a star in the body's colour)
  { double st[10][2]; for (int i = 0; i < 10; i++) { const double a = i / 10.0 * PI * 2, q = i % 2 ? br * 0.38 : br * 0.85; st[i][0] = fsin(a) * q; st[i][1] = fcos(a) * q; } Pen G = pen(); extrude(G, st, 10, r * 0.012); G.put({side, up, back, bc + back * (r * 0.01)}); put(G, bi, GLOSS, PARTS[bi].colour); }
  const V3 L0 = at(-fw * 0.5, 0), L1 = at(fw * 0.5, 0), mid = at(0, 0); { Pen G = pen(); bar(G, L0, L1, r * 0.05, r * 0.05, 8); put(G, bi, STEEL); } for (int i = -1; i <= 1; i++) { Pen G = pen(); cyl(G, r * 0.015, r * 0.015, th * 3, 6); G.put(upTo(back, at(i * 0.35 * fw, 0.04))); put(G, bi, STEEL); }
  // the hanger's bracket: to the nearest of the body that a straight stay reaches clear of the tyre, wherever the wheel can go
  auto clear = [&](V3 a, V3 c) { for (double t = 0; t <= 1; t += 0.05) { const V3 p = lerp(a, c, t) - hub; if (ab(dot(p, side)) > w / 2 + 0.04 * k.s) continue; const double y = dot(p, up); if (hyp2(y - hi(0, lo(y, ln * 0.9)), dot(p, back)) < r + clr * 0.6) return false; } return true; };
  auto search = [&](V3 from) { Hit B; for (int a = 0; a <= 2; a++) for (int f = 0; f <= 1; f++) for (int i = 0; i <= 2; i++) { if (!a && !f && !i) continue; const Hit h = cast(S, from, unit(up * (a * 0.5) - back * f - out * (i * 0.5)), 2.5 * k.s, true); if (h && (!B || h.d < B.d) && clear(from, h.p)) B = h; } return B; };
  Hit B = search(mid); double L = B.d; bool bent = false; V3 K = mid; if (!B || L > r * 0.6) for (int i = 0; i < 2; i++) { const double e = w / 2 + (i ? 0.25 : 0.06) * k.s; const V3 q = mid - out * e; const Hit h = search(q); if (h && (!B || e + h.d < L)) { B = h; bent = true; K = q; break; } } if (!B) return; // (behind a tyre that rises past the body: along the hanger to a knee inboard of it, and up from there)
  const V3 end = B.p + unit(B.p - K) * 0.01; if (bent) { Pen G = pen(); bar(G, len(L0 - K) < len(L1 - K) ? L0 : L1, K, r * 0.05, r * 0.05, 8); put(G, bi, STEEL); } { Pen G = pen(); bar(G, K, end, r * 0.06); put(G, bi, DARK); } weldPlate(bi, B, unit(end - K), r * 0.05);
}
// One foot: a tube that ends at p along d. A ray from back up the tube finds the first surface it meets: a gap is closed with the same tube, a buried
// end gets its plate where it goes in. Straight on first; then bent down; then in towards what it hangs from; then a fan round its own line
static void foot(const Foot& f) {
  const Part& p = PARTS[f.part]; const V3 P = go(p.W, f.p), D = way(p.W, f.d), down = UP * -1; const double s = sizeOf(p.W), r = f.r * s, bk = f.back * s, reach = f.reach * s; auto rest = [&] { return those([&](const Obj& o) { return o.part >= 0 && o.part != f.part && (o.f & SOLID) && structural(PARTS[o.part]); }); };
  const Set S = f.on == 2 ? those([&](const Obj& o) { return o.part == f.part && (o.f & FOOTING); }) : f.on == 1 ? those([&](const Obj& o) { return o.part >= 0 && o.part != f.part && (o.f & SOLID) && PARTS[o.part].is(BODYISH); }) : rest(); Hit B; V3 dir = D;
  auto search = [&](const Set& S) { auto one = [&](V3 d) { const Hit h = cast(S, P - d * bk, d, bk + reach, true); if (h && (!B || h.d < B.d - 0.05 * s)) { B = h; dir = d; } }; one(D); if (B) return; one(unit(D + down)); one(unit(D + down * 3)); if (B) return;
    if (p.parent >= 0 && PARTS[p.parent].is(VALID)) { Box b; for (int i = 0; i < OBJ.n; i++) if (OBJ[i].part == p.parent && !(OBJ[i].f & GONE) && OBJ[i].nv) { grow(b, OBJ[i].wb.a); grow(b, OBJ[i].wb.b); } V3 in_ = off(off((b.a + b.b) * 0.5 - P, D), down); if (dot(in_, in_) > 1e-6) { in_ = unit(in_); for (int i = 0; i < 3; i++) { const double k = i == 0 ? 0.4 : i == 1 ? 1 : 2.5; one(unit(D + in_ * k)); one(unit(down + in_ * k)); } } if (B) return; }
    const V3 u = unit(cross(D, ab(D.y) < 0.9 ? V3{0, 1, 0} : V3{1, 0, 0})), v = cross(D, u); for (int t = 1; t <= 2; t++) for (int i = 0; i < 8; i++) { const double a = i / 8.0 * PI * 2, c = 0.35 * t; one(unit(D * fcos(c) + u * (fsin(c) * fcos(a)) + v * (fsin(c) * fsin(a)))); } };
  search(S); if (!B && f.on == 1) search(rest()); if (!B) return; // (no body in reach, a wheel hung off a pod or a wing: whatever it hangs from)
  if (B.d - bk > 0.003 * s) { Pen G = pen(); bar(G, P - dir * (r * 0.5), B.p + dir * lo(0.012 * s, r), r * 2, r * 2, f.square ? 0 : 10); put(G, f.part, f.mat, f.colour); } weldPlate(f.part, B, dir, r);
}
static void car() {
  Vec<Corner> C; for (int i = 0; i < NP; i++) { const Part& p = PARTS[i]; if (!p.is(VALID)) continue; for (int k = 0; k < p.nFeet; k++) { const double* f = p.feet + k * 12; FEET.push({i, {f[0], f[1], f[2]}, {f[3], f[4], f[5]}, f[6], f[7], f[8], GIVEN + (int)f[9], 0, (int)f[10], f[11] != 0}); } if (!p.is(CORNER)) continue; const double s = sizeOf(p.W); C.push({i, p.parent >= 0 && PARTS[p.parent].is(BODYISH) ? p.parent : -1, s, p.c[0] * s, p.c[1] * s, p.H.t, {0, 0, 0}}); }
  for (int i = 0; i < C.n; i++) { if (C[i].bi < 0) { corner(C[i], -1, {0, 0, 0}); continue; } bool first = true; for (int j = 0; j < i; j++) if (C[j].bi == C[i].bi) first = false; if (!first) continue; Vec<Corner> L; for (int j = i; j < C.n; j++) if (C[j].bi == C[i].bi) L.push(C[j]); carOn(C[i].bi, L.p, L.n); }
  for (int i = 0; i < FEET.n; i++) foot(FEET[i]);
}
}

// What moves on a vehicle that isn't a part's own: gear doors, and a car's suspension: links, each a unit piece (a rod, a square tube, a coil spring) stretched between two
// pins every frame, and axles laid between two hubs. Kept as records (kern/craft.h moves them), each link a mesh on the vehicle itself. Looks only.
#pragma once
namespace build {
static V3 on3(const double* W, V3 p) { return go(frameOf(W), p); }
// a pin: a point on a node (how 1: turning with what the node's on, not with it), or t of the way from pin a to pin b (how 2)
static int pinOn(Vehicle& V, int node, V3 p, bool still = false) { PinR& q = V.K.add(); q.how = still; q.node = node; q.p[0] = p.x; q.p[1] = p.y; q.p[2] = p.z; return V.K.n - 1; }
static int pinAt(Vehicle& V, int a, int b, double t) { PinR& q = V.K.add(); q.how = 2; q.node = -1; q.a = a; q.b = b; q.t = t; return V.K.n - 1; }
static V3 pinned(const Vehicle& V, int i) { const PinR& q = V.K.p[i]; if (q.how == 2) { const V3 a = pinned(V, q.a), b = pinned(V, q.b); return a + (b - a) * q.t; } const Nod& n = V.N.p[q.node]; V3 p = {q.p[0], q.p[1], q.p[2]}; if (q.how == 1) { p = p + V3{n.p[0], n.p[1], n.p[2]}; return n.up >= 0 ? on3(V.N.p[n.up].W, p) : p; } return on3(n.W, p); }
// the turn that takes one direction to another (three's setFromUnitVectors), and one out of three axes
static void turnTo(V3 a, V3 b, double* q) { double r = dot(a, b) + 1; if (r < 2.220446049250313e-16) { r = 0; if (ab(a.x) > ab(a.z)) { q[0] = -a.y; q[1] = a.x; q[2] = 0; } else { q[0] = 0; q[1] = -a.z; q[2] = a.y; } } else { const V3 c = cross(a, b); q[0] = c.x; q[1] = c.y; q[2] = c.z; } q[3] = r; const double l = sq(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + r * r); for (int i = 0; i < 4; i++) q[i] /= l; }
static void turnOf(V3 X, V3 Y, V3 Z, double* q) { const double t = X.x + Y.y + Z.z; if (t > 0) { const double s = 0.5 / sq(t + 1); q[3] = 0.25 / s; q[0] = (Y.z - Z.y) * s; q[1] = (Z.x - X.z) * s; q[2] = (X.y - Y.x) * s; } else if (X.x > Y.y && X.x > Z.z) { const double s = 2 * sq(1 + X.x - Y.y - Z.z); q[3] = (Y.z - Z.y) / s; q[0] = 0.25 * s; q[1] = (Y.x + X.y) / s; q[2] = (Z.x + X.z) / s; } else if (Y.y > Z.z) { const double s = 2 * sq(1 + Y.y - X.x - Z.z); q[3] = (Z.x - X.z) / s; q[0] = (Y.x + X.y) / s; q[1] = 0.25 * s; q[2] = (Z.y + Y.z) / s; } else { const double s = 2 * sq(1 + Z.z - X.x - Y.y); q[3] = (X.y - Y.x) / s; q[0] = (Z.x + X.z) / s; q[1] = (Z.y + Y.z) / s; q[2] = 0.25 * s; } }
static void placed(Nod& a, V3 p, const double* q, V3 s) { a.p[0] = p.x; a.p[1] = p.y; a.p[2] = p.z; memcpy(a.q, q, 32); a.s[0] = s.x; a.s[1] = s.y; a.s[2] = s.z; }
// a node on nothing but the vehicle
static int nodeFree(Vehicle& V, int kind) { Nod& a = V.N.add(); a.q[3] = a.s[0] = a.s[1] = a.s[2] = 1; a.up = a.part = -1; a.kind = kind; a.shape = a.paint = -1; a.how = SEEN; a.from = -1; turnedBy(a.p, a.q, a.s, a.W); return V.N.n - 1; }
// ---- the unit pieces, along +Y from 0 to 1, half as wide as 1 each way
static int unitRod(Vehicle& V) { // (three's cylinder of ten sides)
  if (V.rod) return V.rod - 1; const int S = 10; Vec<float> P, N, T; Vec<u32> X; const auto v = [&](V3 p, V3 n, double u, double w) { put3(P.add(3), p); put3(N.add(3), n); float* t = T.add(2); t[0] = (float)u; t[1] = (float)w; return P.n / 3 - 1; };
  for (int y = 0; y < 2; y++) for (int i = 0; i <= S; i++) { const double a = (double)i / S * TAU, s = fsin(a), c = fcos(a); v({s, 1.0 - y, c}, {s, 0, c}, (double)i / S, 1 - y); } for (int i = 0; i < S; i++) { const u32 a = i, b = S + 1 + i, x[6] = {a, b, a + 1, b, b + 1, a + 1}; memcpy(X.add(6), x, 24); }
  for (int e = 0; e < 2; e++) { const double g = e ? -1 : 1; const int m = v({0, 1.0 - e, 0}, {0, g, 0}, 0.5, 0.5), r = P.n / 3; for (int i = 0; i <= S; i++) { const double a = (double)i / S * TAU, s = fsin(a), c = fcos(a); v({s, 1.0 - e, c}, {0, g, 0}, c * 0.5 + 0.5, s * 0.5 * g + 0.5); } for (int i = 0; i < S; i++) { const u32 x[3] = {(u32)(r + i + e), (u32)(r + i + 1 - e), (u32)m}; memcpy(X.add(3), x, 12); } }
  V.rod = shapeOf(V, P.p, N.p, T.p, 0, X.p, P.n / 3, X.n) + 1; return V.rod - 1;
}
static int unitSquare(Vehicle& V) { if (V.square) return V.square - 1; fig::Mat* M = azero<fig::Mat>(1); fig::Pen G(*M); box(G, 2, 1, 2, {0, 0.5, 0}); if (!G.own) G.face(); float* uv = azero<float>(G.nv() * 2 + 1); V.square = shapeOf(V, M->P.p, M->N.p, uv, 0, M->ix.p, G.nv(), M->ix.n) + 1; return V.square - 1; }
// a coil spring of radius R, l0 long at rest, made to that size (stretched from a unit one its wire would squash), its end turns closed: 17 % of R thick, a turn every 1.2 R or so. l: as long as it came out
static int coil(Vehicle& V, double R, double l0, double& l) {
  for (int i = 0; i < V.J.n; i++) if (V.J.p[i].coil && V.J.p[i].R == R && V.J.p[i].l0 == l0) { l = V.J.p[i].L0; return V.N.p[V.J.p[i].node].shape; }
  const double turns = hi(4.0, fl(l0 / (R * 1.2) + 0.5)) + 1.5, wire = R * 0.17, e = 0.75 / turns, end = wire * 2.1; const int N = (int)fl(turns * 16 + 0.5), r = 5; V3* p = anew<V3>(N + 1);
  for (int k = 0; k <= N; k++) { const double t = (double)k / N, a = t * turns * TAU, y = t < e ? t / e * end : t > 1 - e ? l0 - (1 - t) / e * end : end + (t - e) / (1 - 2 * e) * (l0 - 2 * end); p[k] = {fcos(a) * R, y + wire, fsin(a) * R}; }
  fig::Mat* M = azero<fig::Mat>(1); fig::Pen G(*M); tube(G, p, N + 1, false, N, wire, r); if (!G.own) G.face(); float *uv = azero<float>(G.nv() * 2 + 1), *q = uv; for (int i = 0; i <= N; i++) for (int j = 0; j <= r; j++) { *q++ = (float)i / N; *q++ = (float)j / r; } l = l0 + wire * 2; return shapeOf(V, M->P.p, M->N.p, uv, 0, M->ix.p, G.nv(), M->ix.n);
}
enum { ROD, SQUARE, COIL };
static void lay(Vehicle& V, const LinkR& l) { // (its mesh stretched between its pins)
  Nod& n = V.N.p[l.node]; const V3 a = pinned(V, l.a), d = pinned(V, l.b) - a; const double L = len(d); if (L < 1e-5) { n.how &= ~SEEN; return; } double q[4]; turnTo({0, 1, 0}, d * (1 / L), q); placed(n, a, q, l.coil ? V3{1, L / l.L0, 1} : V3{l.r, l.len > 0 ? lo(l.len, L * 1.02) : L, l.r}); turnedBy(n.p, n.q, n.s, n.W);
}
static void linkOn(Vehicle& V, int a, int b, int kind, int paint, double r, double length = 0) {
  double L0 = 1, l0 = 0; int s; if (kind == COIL) { l0 = fl(hi(r, len(pinned(V, b) - pinned(V, a))) * 200 + 0.5) / 200; s = coil(V, r, l0, L0); } else s = kind == ROD ? unitRod(V) : unitSquare(V);
  const int k = nodeFree(V, K_MESH); Nod& n = V.N.p[k]; n.shape = s; n.paint = paint; n.how = SEEN | SHADOWS | SHADED | JOINT; n.yes = Y_COSMETIC; LinkR& l = V.J.add(); l.a = a; l.b = b; l.node = k; l.coil = kind == COIL; l.r = r; l.len = length; l.L0 = L0; l.R = r; l.l0 = l0; lay(V, l);
}
static int hub(Vehicle& V, int k) { return pinOn(V, nodeTold(V, partTop(V, k), T_WHEELS_FIXED), {0, 0, 0}, true); }
static void axleOn(Vehicle& V, int node, int a, int b, V3 up) { AxleR& x = V.X.add(); x.node = node; x.a = a; x.b = b; x.up[0] = up.x; x.up[1] = up.y; x.up[2] = up.z; const V3 A = pinned(V, a), B = pinned(V, b); V3 d = B - A; const double L = len(d); if (L < 1e-4) return; d = d * (1 / L); const V3 u = unit(up - d * dot(up, d)), z = cross(d, u); double q[4]; turnOf(d, u, z, q); placed(V.N.p[node], (A + B) * 0.5, q, {1, 1, 1}); turnedBy(V.N.p[node].p, V.N.p[node].q, V.N.p[node].s, V.N.p[node].W); }
// a car corner's own suspension. Independent: upper and lower wishbones, each from two inboard pivots to a ball joint on the knuckle (which steers), a coil-over from a top
// mount down to a cross bar between the lower arms; on a solid axle (low: a pin on its tube) the shock's lower eye is there
struct CornerT { double r, w, len, arm; int strut, fixed, part; bool steer; int arms, dark, shock, chrome, spring; };
static bool cornerTold(const Vehicle& V, int o, CornerT& c) { Told t = told(V, o, T_CORNER); if (!t || !t.there()) return false; c.r = t.n(); c.w = t.n(); c.len = t.n(); c.arm = t.n(); c.strut = nodeOf(V, o, t.n()); c.fixed = nodeOf(V, o, t.n()); c.part = nodeOf(V, o, t.n()); c.steer = t.there(); const int colour = V.P.p[V.N.p[o].part].colour; int* m[5] = {&c.arms, &c.dark, &c.shock, &c.chrome, &c.spring}; t.there(); for (int i = 0; i < 5; i++) { const double k = t.n(); *m[i] = k < 0 ? -1 : paintStored((int)k, colour); } return true; }
static void cornerLinks(Vehicle& V, int o, const CornerT& c, int low, double scale) {
  const double kx = -c.w * 0.36, xp = -c.w / 2 - c.arm, xi = -(c.w / 2 + c.r * 0.22), zp = c.r * 0.56, yU = -c.len + c.r * 0.3, yL = -c.len - c.r * 0.14, ra = c.r * 0.034; const int S = c.strut, F = c.fixed, T = pinOn(V, S, {xi, -0.03, 0});
  if (low < 0) { const int U = pinOn(V, F, {kx, c.r * 0.26, 0}), L = pinOn(V, F, {kx, -c.r * 0.2, 0}); int in[2]; for (int s = 0; s < 2; s++) { const double z = s ? zp : -zp; linkOn(V, pinOn(V, S, {xp, yU, z}), U, ROD, c.arms, ra * scale); in[s] = pinOn(V, S, {xp, yL, z}); linkOn(V, in[s], L, ROD, c.arms, ra * 1.15 * scale); }
    const double t = (xi - xp) / (kx - xp); low = pinAt(V, pinOn(V, S, {xp, yL, 0}), L, t); linkOn(V, pinAt(V, in[1], L, t), pinAt(V, in[0], L, t), ROD, c.arms, ra * 1.2 * scale); }
  const double rest = c.len + c.r * 0.14; const int eye = pinAt(V, T, low, 0.9);
  linkOn(V, T, low, ROD, c.shock, c.r * 0.085 * scale, rest * 0.52 * scale); linkOn(V, low, T, ROD, c.chrome, c.r * 0.038 * scale, rest * 0.62 * scale); linkOn(V, pinAt(V, T, low, 0.08), eye, COIL, c.spring, c.r * 0.13 * scale); linkOn(V, eye, low, ROD, c.dark, c.r * 0.05 * scale);
}
// ---- gear doors
static double smooth(double t) { return t * t * (3 - 2 * t); }
static void doorsAt(Vehicle& V, const DoorR& d, double gear) { const double open = smooth(clampd(gear / 0.2, 0, 1)); for (int i = 0; i < 2; i++) { const double a = d.sign[i] * open * 1.55 / 2, s = fsin(a); Nod& n = V.N.p[d.node[i]]; for (int c = 0; c < 3; c++) n.q[c] = d.axis[i][c] * s; n.q[3] = fcos(a); } if (d.well >= 0) { Nod& w = V.N.p[d.well]; w.how = open > 0.02 ? w.how | SEEN : w.how & ~SEEN; } }
}

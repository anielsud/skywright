// What the assembly of a vehicle works on (kern/fit.cpp): the parts placed, their meshes to cast rays at, and the pieces it makes, joined as they
// are made: one run of triangles for each part, group and material. A piece is made in the world, where the parts really are (so it is the right size
// after resizing and mirroring), then taken into the frame of the part it rides on. kern/build/fitting.h puts the parts in and the pieces on.
#pragma once
#include "join.h"
#include "interior.h"
#include "tris.h"
#include "earcut.h"
namespace fit {
using namespace fig;
// ---- what a part is
enum : i32 { VALID = 1, BODYISH = 2, FUSELAGE = 4, WINGED = 8, MAIN = 16, GEARED = 32, ROTOR = 64, MOUNTED = 128, CAR = 256, ALLMOVING = 512, FLAPS = 1024, SOLIDAXLE = 2048, CORNER = 4096, BIKEWHEEL = 8192, SEATED = 1 << 14, FIGHTERBODY = 1 << 15, AIRLINER = 1 << 16, BOOM = 1 << 17, MIRROR = 1 << 18, EXHAUSTED = 1 << 19, TUBBED = 1 << 20, HUBBED = 1 << 21 };
enum : i32 { LEG = 1, BOGIE = 2, TAILWHEEL = 4, STEERS = 8, FAIRED = 16, RETRACTS = 32, FOURWHEEL = 64, NOSEFOLD = 128, FLOATS = 256, STRUTTED = 512, SKID = 1024 }; // (its gear)
enum { NOCANOPY, C_BUBBLE, C_OPEN, C_FIGHTER, C_TANDEM };
struct Part {
  Fr W; V3 pos; double q[4], scale[3], lin, w[11]; // (lin: its size, one number; w: a wing's fin, ellipse, tip, root, sweep, span, dihedral, thickness, camber, hinge, spare)
  double pod[8], g[6], st[5], body[8], c[5], ex, mast; // (pod: radius, z0, z1, its nacelle's share, soot's length, an exhaust's place; g: leg's length, wheel's radius and width, then the wheel as physics has it: radius, length; st: struts' height, two places, width, chord; body: its width and height, a ramp's z0 and z1, a door; c: a car corner's radius, width, length, arm, steers)
  Fr S, H; // (a car corner's strut in its part; its hub in the world)
  const double *prof, *rise, *in, *fits, *feet; i32 nProf, nIn, wide, nFits, nFeet, f, parent, colour, gear, canopy, pad, id;
  bool is(i32 k) const { return f & k; }
};
// ---- a mesh of one: what it counts as
enum : i32 { SOLID = 1, GLASSY = 2, STANDS = 4, MOVES = 8, NEARBY = 16, JOINT = 32, OPAQUE = 128, ONESIDED = 256, FOOTING = 512, HOLDS = 1024, OLDPIPE = 1 << 12, WHEELY = 1 << 13, GONE = 1 << 14, OLDLEG = 1 << 15, CUT = 1 << 16 };
struct In { Fr W; const float *P, *N, *more; const void* ix; i32 iw, nv, ni, size, uv1, part, f, pad; }; // (more: size other numbers a point, a second set of texture places from number uv1 of them on, -1 none)
struct Obj { Fr W, I; Box wb; const float *P, *N, *more; const void* ix; i32 iw, nv, ni, size, uv1, part, f; Tris* T; };
static const Part* PARTS; static int NP; static Fr* INV; static Vec<Obj> OBJ; static bool FULL, QUICK; // (FULL: the small pieces near too)
static Fr ROOT, ROOTI; static V3 FW, RIGHT, UP;
static inline double det(const Fr& M) { return dot(M.x, cross(M.y, M.z)); }
static inline double cbrt_(double x) { return fexp(flog(x) / 3); }
static inline double sizeOf(const Fr& M) { return cbrt_(ab(det(M))); }
static inline V3 off(V3 v, V3 n) { return v - n * dot(v, n); } // (v's part square to n)
static inline V3 way(const Fr& M, V3 d) { return unit(turn(M, d)); }
static inline double smooth1(double t) { return t * t * (3 - 2 * t); }
static inline double pw(double x, double y) { return x <= 0 ? 0 : fpow(x, y); }
static Box boundsOf(const float* P, int n) { Box B; float a[3] = {__builtin_inff(), __builtin_inff(), __builtin_inff()}, b[3] = {-a[0], -a[0], -a[0]}; for (int i = 0; i < n * 3; i += 3) for (int c = 0; c < 3; c++) { const float v = P[i + c]; if (v < a[c]) a[c] = v; if (v > b[c]) b[c] = v; } if (n) { B.a = at3(a); B.b = at3(b); } return B; }
static int addObj(const Fr& W, const In& m) { Obj o = {W, undo(W), Box(), m.P, m.N, m.more, m.ix, m.iw, m.nv, m.ni, m.size, m.uv1, m.part, m.f, 0}; const Box b = boundsOf(m.P, m.nv); if (m.nv) o.wb = cornersOf(b, W); OBJ.push(o); return OBJ.n - 1; }

// ---- rays
typedef Vec<i32> Set;
template <class F> static Set those(F f) { Set S; for (int i = 0; i < OBJ.n; i++) if (!(OBJ[i].f & GONE) && f(OBJ[i])) S.push(i); return S; }
static Set solids(int part) { return those([&](const Obj& o) { return o.part == part && (o.f & SOLID); }); }
struct Hit { V3 p, n; double d = 0; int o = -1; double uv[2]; bool uvs = false; explicit operator bool() const { return o >= 0; } };
static __attribute__((noinline)) Hit cast(const Set& S, V3 from, V3 dir, double far = INF, bool both = false) {
  Hit R; double best = far; const double f[3] = {from.x, from.y, from.z}, d[3] = {dir.x, dir.y, dir.z}; int tri = -1; V3 at = {0, 0, 0};
  for (int k = 0; k < S.n; k++) { Obj& O = OBJ[S[k]]; if (O.f & GONE) continue;
    const double a[3] = {O.wb.a.x, O.wb.a.y, O.wb.a.z}, b[3] = {O.wb.b.x, O.wb.b.y, O.wb.b.z}; double t0 = 0, t1 = best + 1e-4; bool out = false;
    for (int c = 0; c < 3 && !out; c++) { const double lo_ = a[c] - 1e-4 - f[c], hi_ = b[c] + 1e-4 - f[c]; if (ab(d[c]) < 1e-12) { out = lo_ > 0 || hi_ < 0; continue; } const double p = lo_ / d[c], q = hi_ / d[c]; t0 = hi(t0, lo(p, q)); t1 = lo(t1, hi(p, q)); out = t0 > t1; } if (out) continue;
    if (!O.T) O.T = trisOf(O.P, O.ix, O.iw, (O.ix ? O.ni : O.nv) / 3);
    const V3 o = go(O.I, from), e = unit(turn(O.I, dir)); double h[3], w[3]; const int t = nearest(O.T, &o.x, &e.x, &O.W.x.x, f, !both && (O.f & ONESIDED), best, h, w); if (t < 0) continue; R.o = S[k]; tri = t; R.p = {w[0], w[1], w[2]}; at = {h[0], h[1], h[2]}; }
  if (R.o < 0) return R; const Obj& O = OBJ[R.o]; const float* t = O.T->t + tri * 9; const V3 A = at3(t), B = at3(t + 3) - A, C = at3(t + 6) - A; R.d = best; R.n = facingOut(O.I, cross(B, C));
  if (O.more && O.uv1 >= 0) { const V3 p = at - A; const double bb = dot(B, B), bc = dot(B, C), cc = dot(C, C), pb = dot(p, B), pc = dot(p, C), D = bb * cc - bc * bc, v = (cc * pb - bc * pc) / D, w = (bb * pc - bc * pb) / D; auto ix = [&](int k) { k += tri * 3; return !O.ix ? k : O.iw == 2 ? (int)((const u16*)O.ix)[k] : (int)((const u32*)O.ix)[k]; };
    const float *a = O.more + ix(0) * O.size + O.uv1, *b = O.more + ix(1) * O.size + O.uv1, *c = O.more + ix(2) * O.size + O.uv1; for (int q = 0; q < 2; q++) R.uv[q] = a[q] * (1 - v - w) + b[q] * v + c[q] * w; R.uvs = D != 0; }
  return R;
}
// a surface near p along the normal n either way (within reach), its normal the way n faces
static Hit snap(const Set& S, V3 p, V3 n, double reach) { Hit h = cast(S, p + n * reach, n * -1, 2 * reach, true); if (h && dot(h.n, n) < 0) h.n = h.n * -1; return h; }

// ---- pieces. Materials: kern/build/fitting.h says which paint each is, in the same order; from GIVEN on, what a part gave with its feet
enum { SKIN, CARPAINT, GLOSS, MATTE, STEEL, DARK, ALU, CHROME, RUBBER, BLACK, TIP, BRUSHED, ANODISED, TUBSKIN, DUCT, BAY, WEAR, WALKWAY, SOOT, EXHAUST, WINDSCREEN, FORMATION, LAMP, TYRE, INTAKE, HOUSING, GIVEN = 64 };
enum { G_PART, G_LEG, G_FIXED, G_WHEELS, G_WHEEL, G_DOOR, G_DOOR2, G_WELL, G_PIPE, G_AXLE = 16 }; // (what moves it: the part; its leg, its hub's frame, its wheels', one wheel's own; a gear door; its exhaust pipes; an axle, from G_AXLE on, part -1)
enum : i32 { P_NEAR = 1, P_SHADE = 2, P_JOINT = 4 }; // (seen near only; casts a shadow; a joint of the assembly's)
struct Run { i32 part, group, mat, colour, f; Mat m; Vec<float> uv, uv1; };
static Vec<Run*> RUNS; static Mat NOW; static Vec<float> NUV, NUV1; static Vec<double> LOG; // (LOG: what moves and where: kern/build/fitting.h reads it)
static Pen pen() { NOW.P.n = NOW.N.n = NOW.ix.n = NOW.C.n = NUV.n = NUV1.n = 0; return Pen(NOW); }
static void say(double x) { LOG.push(x); } static void say(V3 v) { say(v.x); say(v.y); say(v.z); }
struct Told { int at; Told(int kind) { say(kind); at = LOG.n; say(0); } ~Told() { LOG[at] = LOG.n - at - 1; } };
enum { T_ROUTE = 1, T_DOORS, T_PIPES, T_AXLE, T_CORNER, T_LINK, T_TUB };
// a piece into another frame, stretched or mirrored as it may be
static __attribute__((noinline)) void place(Pen& G, const Fr& M) {
  const Fr I = undo(M); if (!G.own) G.face(); for (int i = 0, n = G.nv(); i < n; i++) { put3(G.P(i), go(M, at3(G.P(i)))); put3(G.N(i), facingOut(I, at3(G.N(i)))); }
  if (det(M) < 0) for (int i = 0; i < NOW.ix.n; i += 3) { const u32 t = NOW.ix[i + 1]; NOW.ix[i + 1] = NOW.ix[i + 2]; NOW.ix[i + 2] = t; }
}
struct To { int part, group, mat, colour; i32 f; };
// the piece done: already in its group's frame. seen: rays meet it from here on
static __attribute__((noinline)) void done(Pen& G, const To& t, const Fr* seen = 0) {
  if (!G.own) G.face(); const int nv = G.nv(), ni = NOW.ix.n; if (!ni) return; noBlanks(NOW.P.p, NOW.N.p, nv);
  Run* R = 0; for (int i = 0; i < RUNS.n && !R; i++) { Run* q = RUNS[i]; if (q->part == t.part && q->group == t.group && q->mat == t.mat && q->colour == t.colour && q->f == t.f) R = q; } if (!R) { R = azero<Run>(1); R->part = t.part; R->group = t.group; R->mat = t.mat; R->colour = t.colour; R->f = t.f; RUNS.push(R); }
  const int v0 = R->m.P.n / 3; memcpy(R->m.P.add(nv * 3), NOW.P.p, nv * 12); memcpy(R->m.N.add(nv * 3), NOW.N.p, nv * 12); u32* x = R->m.ix.add(ni); for (int i = 0; i < ni; i++) x[i] = NOW.ix[i] + v0;
  for (int k = 0; k < 2; k++) { Vec<float>&A = k ? R->uv1 : R->uv, &B = k ? NUV1 : NUV; if (!B.n && !A.n) continue; if (A.n < v0 * 2) { const int m = v0 * 2 - A.n; memset(A.add(m), 0, m * 4); } if (B.n) memcpy(A.add(nv * 2), B.p, nv * 8); }
  if (seen && !(t.f & P_NEAR)) { float* P = anew<float>(nv * 3); memcpy(P, NOW.P.p, nv * 12); u32* I = anew<u32>(ni); memcpy(I, NOW.ix.p, ni * 4); const bool two = t.mat == DUCT || t.mat == INTAKE, thin = t.mat == WEAR || t.mat == WALKWAY || t.mat == SOOT;
    In m = {}; m.P = P; m.ix = I; m.iw = 4; m.nv = nv; m.ni = ni; m.uv1 = -1; m.part = t.part; m.f = HOLDS | (t.f & P_JOINT ? JOINT : 0) | (two ? 0 : ONESIDED) | (thin ? 0 : OPAQUE | STANDS); addObj(*seen, m); }
}
// a joint made in the world, for a part to carry; a small one seen near only; one a hidden gap needs no shadow of
static void joint(Pen& G, int part, int mat, int colour = 0, bool shade = true) { place(G, INV[part]); done(G, {part, G_PART, mat, colour, P_JOINT | (shade ? P_SHADE : 0)}, &PARTS[part].W); }
static void small(Pen& G, int part, int mat, int colour = 0) { if (!FULL) return; place(G, INV[part]); done(G, {part, G_PART, mat, colour, P_JOINT | P_NEAR}); }

// ---- shapes past prims.h's
static Fr turned(double x, double y, double z, double w, V3 t) { const double l = sq(x * x + y * y + z * z + w * w), q[4] = {x / l, y / l, z / l, w / l}; return frameOf(q, t); }
// up onto d, forward onto d: the shortest turn (three's setFromUnitVectors)
static Fr upTo(V3 d, V3 t) { const double r = d.y + 1; return r < 2.220446049250313e-16 ? turned(0, 0, 1, 0, t) : turned(d.z, 0, -d.x, r, t); }
static Fr outTo(V3 d, V3 t) { const double r = d.z + 1; return r < 2.220446049250313e-16 ? turned(0, -1, 0, 0, t) : turned(-d.y, d.x, 0, r, t); }
static void bar(Pen& G, V3 a, V3 b, double w, double h, int round = 0) { const V3 d = b - a; const double L = hi(1e-4, len(d)); if (round) cyl(G, w / 2, h / 2, L, round); else box(G, w, L, h, {0, 0, 0}); G.put(upTo(unit(d), (a + b) * 0.5)); }
static void bar(Pen& G, V3 a, V3 b, double w) { bar(G, a, b, w, w); }
static void line(Pen& G, const V3* p, int n, double r, int seg, int steps = 0) { tube(G, p, n, false, steps ? steps : n * 5, r, seg); }
// a small piece's frame at a point of a skin: up its normal n, forward the way fw runs along it
static Fr frameAt(V3 p, V3 n, V3 fw) { V3 z = fw * -1 + n * dot(fw, n); if (dot(z, z) < 1e-6) z = off({0, 0, 1}, n); z = unit(z); return {unit(cross(n, z)), n, z, p}; }
// rows of points across, cols along; out: which way it faces (0: as it runs)
static void grid(Pen& G, const V3* P, int R, int C, const V3* out, bool closed = false) {
  for (int i = 0; i < R * C; i++) G.v(P[i]); const int n = closed ? C : C - 1; bool back = false;
  if (out) { const int i = (R - 1) / 2, j = (C - 1) / 2; const V3 a = P[i * C + j]; back = dot(cross(P[i * C + (j + 1) % C] - a, P[(i + 1) * C + (j + 1) % C] - a), *out) < 0; }
  for (int i = 0; i < R - 1; i++) for (int j = 0; j < n; j++) { const int a = i * C + j, b = i * C + (j + 1) % C, c = b + C, d = a + C; if (back) { G.tri(a, c, b); G.tri(a, d, c); } else { G.tri(a, b, c); G.tri(a, c, d); } } G.face();
}
static void uvs(Pen& G, int R, int C, double ku, double kv) { for (int i = 0; i < R; i++) for (int j = 0; j < C; j++) { float* q = NUV.add(2); q[0] = (float)(i * ku); q[1] = (float)(j * kv); } }
// closed loops of n points joined into a skin facing out, its ends closed over
static void loft(Pen& G, const V3* R, int nr, int n, bool start, bool end) {
  for (int i = 0; i < nr * n; i++) G.v(R[i]); auto mid = [&](int j) { V3 s = {0, 0, 0}; for (int i = 0; i < n; i++) s = s + R[j * n + i]; return s * (1.0 / n); }; auto side = [](V3 a, V3 b, V3 c, V3 d) { return dot(cross(b - a, c - a), d); };
  const int k = (nr - 1) / 2; const V3 A = R[k * n]; const bool t = side(A, R[k * n + 1], R[(k + 1) * n + 1], A - mid(k)) < 0;
  for (int j = 0; j < nr - 1; j++) for (int i = 0; i < n; i++) { const int a = j * n + i, b = j * n + (i + 1) % n, c = b + n, d = a + n; if (t) { G.tri(a, c, b); G.tri(a, d, c); } else { G.tri(a, b, c); G.tri(a, c, d); } }
  auto lid = [&](int j, int j2) { const V3 c = mid(j); const bool f = side(c, R[j * n + 1], R[j * n], c - mid(j2)) < 0; const int m = G.v(c); for (int i = 0; i < n; i++) { const int a = j * n + i, b = j * n + (i + 1) % n; if (f) G.tri(m, a, b); else G.tri(m, b, a); } };
  if (start) lid(0, 1); if (end) lid(nr - 1, nr - 2); G.face();
}
// a streamlined strut: round nose, tapering tail, w thick and c long, its long side along fwd; st: [how far along, how wide] at each station
static void faired(Pen& G, V3 a, V3 b, double w, double c, V3 fwd, const double (*st)[2] = 0, int ns = 2) {
  static const double ENDS[2][2] = {{0, 1}, {1, 1}}; if (!st) st = ENDS; const V3 d = b - a; V3 y = dot(d, d) < 1e-10 ? V3{0, 1, 0} : unit(d), z = off(fwd, y); if (dot(z, z) < 1e-6) z = off({0, 0, -1}, y); if (dot(z, z) < 1e-6) z = {1, 0, 0}; z = unit(z); const V3 x = unit(cross(y, z));
  V3 R[5 * 14]; for (int k = 0; k < ns; k++) { const V3 p = a + d * st[k][0]; for (int i = 0; i < 14; i++) { const double t = i / 14.0 * PI * 2, q = fcos(t), sx = 0.5 * fsin(t) * (q < 0 ? 1 + q * 0.45 : 1), sz = (q > 0 ? 0.42 : 0.58) * q; R[k * 14 + i] = p + x * (sx * w * st[k][1]) + z * (sz * c * st[k][1]); } } loft(G, R, ns, 14, true, true);
}
// ... where it meets the skin (the skin's normal n, dir up the strut): flared out and run on into it
static void flare(Pen& G, V3 top, V3 dir, V3 n, double w, double c, V3 fwd) { const double L = w * 2.5 + 0.05, e = 0.03 + c * 0.7 * (1 - ab(dot(n, dir))), st[5][2] = {{0, 1}, {0.45, 1.08}, {0.75, 1.35}, {L / (L + e), 1.75}, {1, 2}}; faired(G, top - dir * L, top + dir * e, w, c, fwd, st, 5); }
// an open surface given a wall t thick: its inside, and a rim round each hole (points within a quarter of a millimetre are one)
static void thicken(Pen& G, double t) {
  if (!G.own) G.face(); const int n = G.nv(), m = NOW.ix.n; IMap E; E.init(n); i32* w = anew<i32>(n); int nw = 0; double* s = azero<double>(n * 3);
  for (int i = 0; i < n; i++) { const float* p = G.P(i); i64 k = 0; for (int c = 0; c < 3; c++) k = k * 2097152 + ((i64)jround(p[c] * 4e3) + 1048576); int j = E.get(k); if (j < 0) { j = nw++; E.set(k, j); } w[i] = j; for (int c = 0; c < 3; c++) s[j * 3 + c] += G.N(i)[c]; }
  IMap D; D.init(m); for (int i = 0; i < m; i++) { const int a = w[NOW.ix[i]], b = w[NOW.ix[i % 3 == 2 ? i - 2 : i + 1]]; if (a != b) D.set((i64)a << 32 | b, 1); }
  for (int i = 0; i < n; i++) { const V3 k = unit({s[w[i] * 3], s[w[i] * 3 + 1], s[w[i] * 3 + 2]}); G.v(at3(G.P(i)) - k * t, k * -1); }
  for (int i = 0; i < m; i++) { const int a = NOW.ix[i], b = NOW.ix[i % 3 == 2 ? i - 2 : i + 1]; if (w[a] != w[b] && D.get((i64)w[b] << 32 | w[a]) < 0) { G.tri(b, a, a + n); G.tri(b, a + n, b + n); } }
  for (int i = 0; i < m; i += 3) G.tri(NOW.ix[i] + n, NOW.ix[i + 2] + n, NOW.ix[i + 1] + n);
  if (NUV.n) { const int k = NUV.n; float* q = NUV.add(k); memcpy(q, NUV.p, k * 4); }
}
// a flat shape (n points round it) given a depth along z
static void extrude(Pen& G, const double (*p)[2], int n, double depth) {
  Ear E; E.run(&p[0][0], n); double s = 0; for (int i = 0, j = n - 1; i < n; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; const bool cw = s < 0;
  for (int e = 0; e < 2; e++) { const int v = G.nv(); for (int i = 0; i < n; i++) G.v({p[i][0], p[i][1], e ? depth : 0}, {0, 0, e ? 1.0 : -1.0}); for (int i = 0; i < E.T.n; i += 3) { int a = E.T[i], b = E.T[i + 1], c = E.T[i + 2]; const double o = (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]); if ((o < 0) == (e == 1)) { const int k = b; b = c; c = k; } G.tri(v + a, v + b, v + c); } }
  for (int i = 0; i < n; i++) { const int j = (i + 1) % n, a = cw ? j : i, b = cw ? i : j; const V3 k = unit({p[b][1] - p[a][1], p[a][0] - p[b][0], 0}); if (k.x == 0 && k.y == 0) continue; const int v = G.v({p[a][0], p[a][1], 0}, k); G.v({p[b][0], p[b][1], 0}, k); G.v({p[b][0], p[b][1], depth}, k); G.v({p[a][0], p[a][1], depth}, k); G.quad(v, v + 1, v + 2, v + 3); }
}
static void disc(Pen& G, double r, int seg) { const int m = G.v({0, 0, 0}, {0, 0, 1}); for (int i = 0; i <= seg; i++) { const double a = (double)i / seg * PI * 2; G.v({r * fcos(a), r * fsin(a), 0}, {0, 0, 1}); } for (int i = 1; i <= seg; i++) G.tri(m + i, m + i + 1, m); }
// points of a smooth line through others (three's SplineCurve), n + 1 of them
static void spline(const double (*q)[2], int m, int n, double (*o)[2]) { for (int k = 0; k <= n; k++) { const double p = (m - 1) * ((double)k / n); const int i = (int)fl(p); const double t = p - i; for (int c = 0; c < 2; c++) { const double a = q[i ? i - 1 : 0][c], b = q[i][c], d = q[i > m - 2 ? m - 1 : i + 1][c], e = q[i > m - 3 ? m - 1 : i + 2][c], u = (d - a) * 0.5, v = (e - b) * 0.5; o[k][c] = (2 * b - 2 * d + u + v) * t * t * t + (-3 * b + 3 * d - 2 * u - v) * t * t + u * t + b; } } }
// small fittings: a domed rivet; a riveted maker's plate
static void rivet(int part, V3 p, V3 n, double s) { if (!FULL) return; Pen G = pen(); sphere(G, 5, 2, 0, PI * 2, 0, PI / 2); G.scale(s, s * 0.4, s); G.put(frameAt(p, n, {0, 0, -1})); small(G, part, ALU); }
static void plate(int part, V3 p, V3 n, V3 along, double w) {
  if (!FULL) return; const Fr f = frameAt(p, n, along); { Pen G = pen(); box(G, w, 0.004, w * 0.55, {0, 0, 0}); G.put(f); small(G, part, BRUSHED); } { Pen G = pen(); box(G, w * 0.82, 0.005, w * 0.3, {0, 0, 0}); G.put(f); small(G, part, BLACK); }
  for (int k = 0; k < 4; k++) rivet(part, go(f, {(k & 1 ? 0.42 : -0.42) * w, 0.004, (k & 2 ? 0.21 : -0.21) * w}), n, 0.008);
}
// a wing or a tail as it was built (parts.js), its surface in the world: s along its span, x along its chord, side 1 above, -1 below, 0 between; lift off it
struct Wing {
  const Part& p; const double* w; bool fin, oval; double cam, cd, sd, up[41][2], dn[41][2];
  Wing(const Part& P) : p(P), w(P.w), fin(P.w[0]), oval(P.w[1]), cam(P.w[8]), cd(fcos(P.w[6])), sd(fsin(P.w[6])) { for (int i = 0; i <= 40; i++) { const double x = 0.5 * (1 - fcos(i / 40.0 * PI)), t = 5 * w[7] * (0.2969 * sq(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x), c = cam * 4 * x * (1 - x); up[i][0] = dn[i][0] = x; up[i][1] = c + t; dn[i][1] = c - t; } }
  double chord(double s) const { return oval ? hi(w[2], w[3] * sq(hi(0, 1 - s * s))) : w[3] + (w[2] - w[3]) * s; }
  static double y(const double (*a)[2], double x) { for (int i = 1; i < 41; i++) if (a[i][0] >= x) return a[i - 1][1] + (a[i][1] - a[i - 1][1]) * ((x - a[i - 1][0]) / nz1(a[i][0] - a[i - 1][0])); return a[40][1]; }
  V3 at(double s, double x, int side = 0, double lift = 0) const { const double c = chord(s), le = oval ? -w[3] / 2 + (w[3] - c) * 0.25 + w[4] * s : -w[3] / 2 + w[4] * s, h = side > 0 ? y(up, x) : side < 0 ? y(dn, x) : cam * 4 * x * (1 - x); const V3 v = {s * w[5] * cd, s * w[5] * sd + h * c + lift * (side < 0 ? -1 : 1), le + x * c}; return go(p.W, fin ? V3{-v.y, v.x, v.z} : v); }
};
}

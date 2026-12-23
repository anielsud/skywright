// One skin where a vehicle's parts meet. A body's skin is rebuilt, finer where something touches it, and pushed out onto the smooth union
// of the body with what's mounted on it (fields.h): a deck under each cockpit that the body swells up into; the other bodies it touches,
// both skins one neck, each keeping its half; engines, tanks and boosters; a fairing under a rotor's mast; a blister round the top of a
// gear leg hung off its side. Then the cockpit's opening is cut where the skin is inside the glass, the glass where it's inside the skin,
// and a sill runs along the seam with a tub under it. Tubes that meet end to end get one fair skin across the seam. For looks alone:
// the physics never sees any of it. (src/skinBlend.js puts the parts in and the pieces on the vehicle)
#pragma once
#include "fields.h"
namespace fig {
// ---- placing: a part's frame may be stretched, mirrored or sheared (Fr's sums hold for any), so its inverse and its normals are their own
static Fr undo(const Fr& M) { const V3 a = cross(M.y, M.z), b = cross(M.z, M.x), c = cross(M.x, M.y); const double k = 1 / dot(M.x, a); Fr R = {V3{a.x, b.x, c.x} * k, V3{a.y, b.y, c.y} * k, V3{a.z, b.z, c.z} * k, {0, 0, 0}}; R.t = turn(R, M.t) * -1; return R; }
static inline V3 facingOut(const Fr& I, V3 n) { return unit({dot(I.x, n), dot(I.y, n), dot(I.z, n)}); } // (a normal out of the frame whose inverse is I)
static inline V3 facingIn(const Fr& M, V3 n) { return unit({dot(M.x, n), dot(M.y, n), dot(M.z, n)}); }
static inline double least(const Fr& M) { return lo(lo(len(M.x), len(M.y)), len(M.z)); }
static Box cornersOf(const Box& B, const Fr& M) { Box R; for (int k = 0; k < 8; k++) grow(R, go(M, {k & 1 ? B.b.x : B.a.x, k & 2 ? B.b.y : B.a.y, k & 4 ? B.b.z : B.a.z})); return R; }
static double* frame16(double* d, const Fr& I) { const V3 c[4] = {I.x, I.y, I.z, I.t}; for (int k = 0; k < 4; k++) { *d++ = c[k].x; *d++ = c[k].y; *d++ = c[k].z; *d++ = k == 3; } return d; }

// ---- what src/skinBlend.js hands over
enum { P_NONE, P_BODY, P_POD, P_SEAT, P_WING, P_GEAR, P_MAST };
struct Part {
  Fr W; Box box; double a[8], w[10]; // (box: of a body's skin or a wing. a: a body's width and height; a pod's radius, z0, z1, taper; which cockpit; a wheel's radius; a mast's height. w: a wing's fin, ellipse, tip, root, sweep, span, dihedral, thickness, camber)
  const double *prof, *rise, *tube, *tubeRise; // (a body's outline [z r], how its middle rises along it, YN + 1 numbers; a tube's: its outline too, or its section itself [middle, half width, half height] at TN + 1 places)
  i32 kind, parent, wing, nProf, segs, nTube, joins, pad; double tz[2]; // (joins: 0 no tube, 1 an outline, 2 sections, between tz)
};
struct Mesh { Fr W; i32 part, role, nv, ni; const float* P; const float* N; const u32* ix; const float* more; i32 size, decal; }; // (role: 1 letters on a body, 2 a cockpit's glass; more: size other numbers a point)
static const int YN = 256, TN = 1024;
static const double *GLASS; static int nGLASS; // (the fighter canopy's half width along it: [z r])

// ---- a piece on its way out
struct Geo { const float *P, *N, *more; const u32* ix; i32 nv, ni, size, pad; };
// cut by a value a point (< 0: away), only the points still used kept; false: nothing to cut
static bool trimmed(Geo& G, const float* val) {
  bool any = false; for (int i = 0; i < G.nv && !any; i++) any = val[i] < 0; if (!any) return false;
  IMap E; E.init(256); struct Mix { i32 a, b; double t; }; Vec<Mix> V; V.need(G.nv + 256); i32* own = anew<i32>(G.nv); memset(own, 0xff, G.nv * 4); Vec<u32> ix; ix.need(G.ni + 64);
  auto keep = [&](int a) { if (own[a] < 0) { own[a] = V.n; V.push({a, a, 0}); } return own[a]; };
  auto cross_ = [&](int a, int b) { const i64 k = a < b ? (i64)a << 32 | b : (i64)b << 32 | a; int v = E.get(k); if (v < 0) { v = V.n; E.set(k, v); V.push({a, b, (double)val[a] / ((double)val[a] - val[b])}); } return v; };
  for (int i = 0; i < G.ni; i += 3) { const int t[3] = {(int)G.ix[i], (int)G.ix[i + 1], (int)G.ix[i + 2]}; int p[4], n = 0; for (int e = 0; e < 3; e++) { const int a = t[e], b = t[(e + 1) % 3]; const bool A = val[a] < 0, B = val[b] < 0; if (!A) p[n++] = keep(a); if (A != B) p[n++] = cross_(a, b); } for (int k = 1; k < n - 1; k++) { u32* q = ix.add(3); q[0] = p[0]; q[1] = p[k]; q[2] = p[k + 1]; } }
  const int s = G.size; float *P = anew<float>(V.n * 3 + 1), *N = anew<float>(V.n * 3 + 1), *M = anew<float>(V.n * s + 1);
  for (int i = 0; i < V.n; i++) { const Mix& m = V[i]; put3(P + i * 3, lerp(at3(G.P + m.a * 3), at3(G.P + m.b * 3), m.t)); const V3 n = lerp(at3(G.N + m.a * 3), at3(G.N + m.b * 3), m.t); put3(N + i * 3, m.a == m.b ? n : unit(n)); for (int c = 0; c < s; c++) { const double a = G.more[m.a * s + c]; M[i * s + c] = (float)(a + (G.more[m.b * s + c] - a) * m.t); } }
  G = {P, N, M, ix.p, V.n, ix.n, s, 0}; return true;
}
// a normal of no length (a tip, a ring closed to a point) points away from the middle: it would be a black pixel, and the bloom smears that
static void noBlanks(const float* P, float* N, int n) {
  Box B; for (int i = 0; i < n; i++) { const V3 v = at3(N + i * 3); const double l = dot(v, v); if (l > 1e-12 && l < INF) continue; if (B.a.x == INF) for (int k = 0; k < n; k++) grow(B, at3(P + k * 3)); const V3 d = at3(P + i * 3) - (B.a + B.b) * 0.5; put3(N + i * 3, dot(d, d) < 1e-12 ? V3{0, 1, 0} : unit(d)); }
}
// closed loops of n points joined into a skin that faces out, the last closed over (shapes.js loft)
static Geo lofted(const V3* R, int nr, int n, bool in, float*& N) {
  const int nv = nr * n + 1; float* P = anew<float>(nv * 3); for (int i = 0; i < nr * n; i++) put3(P + i * 3, R[i]); Vec<u32> ix; ix.need((nr * 2 - 1) * n * 3);
  auto mid = [&](int j) { V3 s = {0, 0, 0}; for (int i = 0; i < n; i++) s = s + R[j * n + i]; return s * (1.0 / n); }; auto side = [](V3 a, V3 b, V3 c, V3 d) { return dot(cross(b - a, c - a), d); };
  const int k = (nr - 1) / 2; const V3 A = R[k * n], e = mid(nr - 1), f = mid(nr - 2); const bool t = (side(A, R[k * n + 1], R[(k + 1) * n + 1], A - mid(k)) < 0) != in, u = (side(e, R[(nr - 1) * n + 1], R[(nr - 1) * n], e - f) < 0) != in; put3(P + (nv - 1) * 3, e);
  auto tri = [&](u32 a, u32 b, u32 c, bool back) { u32* q = ix.add(3); q[0] = a; q[1] = back ? c : b; q[2] = back ? b : c; };
  for (int j = 0; j < nr - 1; j++) for (int i = 0; i < n; i++) { const u32 a = j * n + i, b = j * n + (i + 1) % n; tri(a, b, b + n, t); tri(a, b + n, a + n, t); }
  for (int i = 0; i < n; i++) tri(nv - 1, (nr - 1) * n + (i + 1) % n, (nr - 1) * n + i, u);
  N = anew<float>(nv * 3); facing(P, nv, ix.p, ix.n, N); return {P, N, 0, ix.p, nv, ix.n, 0, 0};
}

// ---- a body
struct Body { int part = -1; Field F; Fr W, inv; V3 sc; double rW, rMax, z0, z1, span; const double *r, *yo; double f(V3 p) const { return fieldAt(BODY, F.d, p); } double rise(double z) const { const double u = clampd((z - z0) / span, 0, 1) * YN; const int i = (int)lo(YN - 1, fl(u)); return yo[i] + (yo[i + 1] - yo[i]) * (u - i); } };
// the widest an outline is at each of n + 1 places along it
static void widest(const double (*p)[2], int np, double z0, double span, int n, double* o) {
  memset(o, 0, (n + 1) * 8);
  for (int k = 1; k < np; k++) { const double za = p[k - 1][0], ra = p[k - 1][1], zb = p[k][0], rb = p[k][1]; const bool flat = ab(zb - za) < 1e-9; const int a = (int)hi(0, __builtin_ceil((lo(za, zb) - z0) / span * n - 1e-6)), b = (int)lo(n, fl((hi(za, zb) - z0) / span * n + 1e-6)); for (int i = a; i <= b; i++) { const double z = z0 + span * i / n; o[i] = hi(o[i], flat ? hi(ra, rb) : ra + (rb - ra) * clampd((z - za) / (zb - za), 0, 1)); } }
}
static Body bodyOf(const Part& p, int at) {
  Body B; B.part = at; B.W = p.W; B.inv = undo(p.W); B.sc = {len(p.W.x), len(p.W.y), len(p.W.z)}; const double (*pr)[2] = (const double(*)[2])p.prof; B.z0 = pr[0][0]; B.z1 = pr[p.nProf - 1][0]; B.span = nz1(B.z1 - B.z0); const double sx = p.a[0], sy = p.a[1];
  double* d = anew<double>(23 + 2 * (YN + 1)); double* q = frame16(d, B.inv); const double h[7] = {least(p.W), sx, sy, lo(sx, sy), B.z0, B.z1, B.span}; memcpy(q, h, 56); q += 7; widest(pr, p.nProf, B.z0, B.span, YN, q); memcpy(q + YN + 1, p.rise, (YN + 1) * 8); B.r = q; B.yo = q + YN + 1;
  B.rMax = 0; for (int i = 0; i < p.nProf; i++) B.rMax = hi(B.rMax, pr[i][1]); B.rW = B.rMax * hi(sx, sy) * hi(B.sc.x, B.sc.y); B.F.box = p.box; B.F.kind = BODY; B.F.d = d; return B;
}
static V3 axisBy(const Body& B, V3 p) { const double z = clampd(go(B.inv, p).z, B.z0, B.z1); return go(B.W, {0, B.rise(z), z}); } // (the middle of the body nearest a point)

// ---- what's mounted on one
// an engine's or a store's: a round-ended tube just inside the real cowl, so skin that runs into it is hidden by it
static Field podOf(const Part& p) { const double r = p.a[0], z0 = p.a[1], z1 = p.a[2], s = least(p.W), r0 = r * 0.9, r1 = r0 * p.a[3]; double* d = anew<double>(21); const double q[5] = {s, r0, r1, z0 + r0 * 0.4, z1 - r1 * 0.4}; memcpy(frame16(d, undo(p.W)), q, 40); Field F; F.kind = POD; F.d = d; F.box = cornersOf({{-r, -r, z0}, {r, r, z1}}, p.W); F.k = clampd(0.4 * r * s, 0.05, 0.4); F.reach = F.k; return F; }
static Field mastOf(const Part& p, double yb, double rb, double yt, double rt) { double* d = anew<double>(21); const double q[5] = {least(p.W), yb, rb, yt, rt}; memcpy(frame16(d, undo(p.W)), q, 40); Field F; F.kind = MAST; F.d = d; F.box = cornersOf({{-rb, yb, -rb}, {rb, yt, rb}}, p.W); return F; }
static Field wingOf(const Part& p, double& L) {
  const double *w = p.w, dih = w[6], cam = w[8]; L = w[5] * fcos(dih); double* d = anew<double>(27 + 82); const double q[11] = {least(p.W), w[0], w[1], w[2], w[3], w[4], w[5], fsin(dih), cam, L, 41}; double* u = frame16(d, undo(p.W)); memcpy(u, q, 88); u += 11;
  for (int i = 0; i <= 40; i++) { const double x = 0.5 * (1 - fcos(i / 40.0 * PI)); u[i * 2] = x; u[i * 2 + 1] = cam * 4 * x * (1 - x) + 5 * w[7] * (0.2969 * sq(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x); }
  Field F; F.kind = WING; F.d = d; F.box = p.box; return F;
}
// a blister along the body round the top of a gear leg's strut
static Field sponsonOf(V3 O, V3 ax, double r, double hl) { double* d = anew<double>(8); const double q[8] = {O.x, O.y, O.z, ax.x, ax.y, ax.z, r, hl}; memcpy(d, q, 64); Field F; F.kind = SPONSON; F.d = d; for (int k = -1; k <= 1; k++) { grow(F.box, O + ax * (hl * k) - V3{r, r, r}); grow(F.box, O + ax * (hl * k) + V3{r, r, r}); } return F; }

// ---- cockpits, each in a frame u across, h up out of the mount, v along
static const double TUCK = 0.035, DEEP = 0.5, RAMP_MAX = 1.6; // (a windscreen's fairing goes at most 60% of the glass's half length ahead of it)
enum { BUBBLE, FIGHTER, OPENTOP, GLASSNOSE };
struct Deck { double a, b, c, v0, v1, flare, ramp, tub, sill; bool turtle; double cz, ex, ey, ez; };
static const Deck DECKS[4] = {
  {0.45, 1, 0.425, -1, 1, 0.35, 2.4, 0.76, 0.026, true, 0.6, 0.3, 0.13, 1.5},
  {0.5, 1.8, 0.57, -1.6, 2, 0.25, 2.4, 0.55, 0.03, true, 1.7, 0.3, 0.26, 2.3},
  {0.4, 0.56, 0.1, -0.56, 0.56, 0.3, 2.4, 0.5, 0.06, true, 0.5, 0.16, 0.2, 0.75},
  {0.7, 0.7, 0.98, -0.7, 0.7, 0.45, 0, 0.6, 0.04, false, 0, 1, 1, 1}, // (a dome that looks forward)
};
static double glassR(double z) { const double (*G)[2] = (const double(*)[2])GLASS; if (z <= G[0][0] || z >= G[nGLASS - 1][0]) return 0; for (int i = 1; i < nGLASS; i++) if (G[i][0] >= z) return hi(0, G[i - 1][1] + (G[i][1] - G[i - 1][1]) * ((z - G[i - 1][0]) / nz1(G[i][0] - G[i - 1][0]))); return 0; }
static double oval(double u, double v, double a, double b) { return (hyp2(u / a, v / b) - 1) * lo(a, b); }
struct Seat {
  int part, shape; const Deck* C; Fr W, inv; double s; Box glass; V3 up;
  V3 local(double u, double h, double v) const { return shape == GLASSNOSE ? V3{u, v, -h} : V3{u, h, v}; }
  V3 at(double u, double h, double v) const { return go(W, local(u, h, v)); }
  // inside the glass
  double vol(V3 p) const {
    const V3 l = go(inv, p); const double u = l.x, h = shape == GLASSNOSE ? -l.z : l.y, v = shape == GLASSNOSE ? l.y : l.z; double d;
    if (shape == BUBBLE) d = h >= 0 ? (hyp3(u / 0.45, h / 0.425, v) - 1) * 0.425 : oval(u, v, 0.45, 1); else if (shape == FIGHTER) d = v < -1.6 || v > 2 ? hi(-1.6 - v, v - 2) + 0.01 : hyp2(u, h / 1.15) - glassR(v);
    else if (shape == OPENTOP) d = h > 0.4 ? h - 0.4 : oval(u, v, 0.37, 0.52); else d = h >= 0 ? (hyp3(u / 0.7, v / 0.7, h / 0.98) - 1) * 0.7 : hyp2(u, v) - 0.7;
    return hi(d, -(h + DEEP)) * s;
  }
  // a line up its wall, th of the way round: t 0 at the bottom, 1 the top
  V3 wall(double th, double t) const {
    const double S = fsin(th), c = -fcos(th);
    if (shape == FIGHTER) { const double f = th < PI ? th / PI : (2 * PI - th) / PI, z = -1.52 + 3.45 * f, r = glassR(z), ph = -1.25 + t * 2.75; return at((th < PI ? 1 : -1) * r * fcos(ph), 1.15 * r * fsin(ph), z); }
    if (shape == OPENTOP) return at(0.37 * S, -DEEP + t * (DEEP + 0.3), 0.52 * c);
    const bool nose = shape == GLASSNOSE; const double a = nose ? 0.7 : 0.45, b = nose ? -0.7 : 1, H = nose ? 0.98 : 0.425; if (t < 0.4) return at(a * S, -DEEP * (1 - t / 0.4), b * c);
    const double ph = (t - 0.4) / 0.6 * PI / 2 * 0.96, k = fcos(ph); return at(a * S * k, H * fsin(ph), b * c * k);
  }
};
// one seated on a body: the deck it adds to the body, and its glass. false: the body isn't under it
static bool seatOn(const Part& p, int at, const Body& B, Seat& K, Field& F) {
  K.part = at; K.shape = (int)p.a[0]; const Deck& C = DECKS[K.shape]; K.C = &C; K.W = p.W; K.inv = undo(p.W); K.s = least(p.W); const V3 O = p.W.t, A = go(K.inv, axisBy(B, O)); const double hb = K.shape == GLASSNOSE ? -A.z : A.y; if (!(hb < -0.02)) return false;
  const double gap = B.f(O); if (gap > 2.5) return false;
  const double gMax = 1 + C.flare * -hb, vc = (C.v0 + C.v1) / 2, span = ab(C.v0 - vc); double ext = 0; for (int k = 1; k <= 12; k++) { const double e = span * (RAMP_MAX - 1) * (k / 12.0); if (B.f(K.at(0, hb * 0.6, C.v0 - e)) > 0) break; ext = e; } // (the fairing runs forward over body alone: it stops where that ends)
  const double most = 1 + ext / span, gv = lo(most, 1 + C.ramp * -hb); const Box none; F = Field(); F.box = none; K.glass = none;
  for (int k = 0; k < 8; k++) { grow(F.box, K.at(k & 1 ? C.a * gMax : -C.a * gMax, k & 2 ? hi(TUCK, C.turtle ? C.ey : 0) : hb, k & 4 ? (C.turtle ? hi(C.v1, C.cz + C.ez) : C.v1) : vc + (C.v0 * gMax - vc) * gv)); grow(K.glass, K.at(k & 1 ? C.a : -C.a, k & 2 ? C.c + 0.1 : -DEEP, k & 4 ? C.v1 : C.v0)); }
  F.kind = PED; F.k = clampd(0.42 * C.a * K.s, 0.06, 0.4); F.reach = hi(0.3, gap + C.a * K.s * 1.2 + F.k); F.box = wider(F.box, F.k);
  double* d = anew<double>(30 + nGLASS * 2); const double q[14] = {K.s, (double)K.shape, hb, C.flare, vc, most, C.ramp, TUCK, (double)C.turtle, C.ex, C.ey, C.ez, C.cz, K.shape == FIGHTER ? (double)nGLASS : 0}; memcpy(frame16(d, K.inv), q, 112); if (K.shape == FIGHTER) memcpy(d + 30, GLASS, nGLASS * 16); F.d = d;
  K.up = unit(turn(K.W, K.shape == GLASSNOSE ? V3{0, 0, -1} : V3{0, 1, 0})); return true;
}

// ---- one body's skin, blended
struct Ring { double z, r; };
static const double SKIN_TILE = 2.4; // (skinTexture.js: metres a tile of the panel texture covers)
// a body turned about its axis from an outline (parts.js revolve), its ends closed; more: uv along and round it, uv1 the same in metres
static Geo turned(const Vec<Ring>& p, int seg, const Part& q, const Body& B, float*& P, float*& N) {
  const int nj = p.n, row = seg + 1; const double z0 = p[0].z, z1 = p[nj - 1].z; double rm = 0; for (int j = 0; j < nj; j++) rm = hi(rm, p[j].r); const double sx = q.a[0], sy = q.a[1], half = SKIN_TILE / 2, circ = hi(1, jround(2 * PI * rm * (sx + sy) / 2 / half)) * half;
  const bool e0 = !(p[0].r < 0.01), e1 = !(p[nj - 1].r < 0.01); const int nv = nj * row + e0 + e1; P = anew<float>(nv * 3); N = anew<float>(nv * 3); float* M = anew<float>(nv * 4); u32* ix = anew<u32>((nj - 1) * seg * 6 + (e0 + e1) * seg * 3); int k = 0, m = 0; double *S = anew<double>(row), *C = anew<double>(row); for (int i = 0; i <= seg; i++) { const double a = (double)i / seg * PI * 2; S[i] = fsin(a); C[i] = fcos(a); }
  auto v = [&](double x, double y, double z, double a, double b, double c, double d) { put3(P + k * 3, {x, y, z}); float* o = M + k++ * 4; o[0] = (float)a; o[1] = (float)b; o[2] = (float)c; o[3] = (float)d; };
  for (int j = 0; j < nj; j++) { const double z = p[j].z, r = p[j].r, y = B.rise(z), u = (z - z0) / (z1 - z0); for (int i = 0; i <= seg; i++) v(S[i] * r * sx, C[i] * r * sy + y, z, u, (double)i / seg, z, (double)i / seg * circ); }
  for (int j = 0; j < nj - 1; j++) for (int i = 0; i < seg; i++) { const u32 a = j * row + i, b = a + row; const u32 t[6] = {a, b, b + 1, a, b + 1, a + 1}; memcpy(ix + m, t, 24); m += 6; }
  for (int e = 0; e < 2; e++) { if (e ? !e1 : !e0) continue; const int j = e ? nj - 1 : 0, c = k; const double z = p[j].z; v(0, B.rise(z), z, e, 0.5, z, 0); for (int i = 0; i < seg; i++) { const u32 a = j * row + i; ix[m++] = c; ix[m++] = e ? a + 1 : a; ix[m++] = e ? a : a + 1; } }
  facing(P, nv, ix, m, N); return {P, N, M, ix, nv, m, 4, 0};
}
// F: what's on it (its rings close up there: also at a seam at its end), U: the same as a union, cut: the cockpits
static Geo reshape(const Part& part, const Body& B, const Vec<Field>& F, Union& U, const Vec<Seat>& cut, bool quick, bool& opened) {
  const double hW = clampd(B.rW * 0.1, 0.035, 0.16) * (quick ? 1.8 : 1), sx = part.a[0], sy = part.a[1], round = hi(sx * B.sc.x, sy * B.sc.y); struct Span { double a, b, h; }; Vec<Span> on; for (int i = 0; i < F.n; i++) { const Box b = cornersOf(wider(F[i].box, F[i].k), B.inv); on.push({b.a.z, b.b.z, F[i].h ? F[i].h : hW}); }
  // the outline cut at the ends of each seam's zone, so that only what's in it gets the seam's close rings; then rings where something touches
  const double (*pr)[2] = (const double(*)[2])part.prof; Vec<Ring> src, prof; src.push({pr[0][0], pr[0][1]});
  for (int k = 1; k < part.nProf; k++) { const double za = pr[k - 1][0], ra = pr[k - 1][1], zb = pr[k][0], rb = pr[k][1]; double z = za; for (;;) { double best = zb; for (int i = 0; i < on.n; i++) if (on[i].h < hW) for (int e = 0; e < 2; e++) { const double c = e ? on[i].b : on[i].a; if (zb > za ? c > z && c < best : c < z && c > best) best = c; } if (best == zb) break; z = best; src.push({z, ra + (rb - ra) * (z - za) / (zb - za)}); } src.push({zb, rb}); }
  prof.push(src[0]);
  for (int k = 1; k < src.n; k++) { const Ring a = src[k - 1], b = src[k]; const double z0 = lo(a.z, b.z), z1 = hi(a.z, b.z); double h = hW; bool hit = false; for (int i = 0; i < on.n; i++) { const Span& s = on[i]; if (s.h < hW ? lo(s.b, z1) - hi(s.a, z0) > 1e-6 : z1 >= s.a && z0 <= s.b) { hit = true; h = lo(h, s.h); } }
    const int n = hit ? (int)clampd(__builtin_ceil(hyp2((b.z - a.z) * B.sc.z / h, (b.r - a.r) * round / h)), 1, 60) : 1; for (int s = 1; s <= n; s++) prof.push({a.z + (b.z - a.z) * s / n, a.r + (b.r - a.r) * s / n}); }
  const int seg = (int)hi(part.segs ? part.segs : 32, lo(quick ? 64 : 112, __builtin_ceil(2 * PI * B.rMax * round / hW / 4) * 4));
  float *P, *N; Geo G = turned(prof, seg, part, B, P, N); const int n = G.nv; float *Q = anew<float>(n * 3), *K = anew<float>(n * 3), *moved = anew<float>(n);
  for (int i = 0; i < n; i++) { put3(Q + i * 3, go(B.W, at3(P + i * 3))); put3(K + i * 3, facingOut(B.inv, at3(N + i * 3))); }
  // points in one place (a nose's tip, where the skin closes on itself) go along one normal, theirs added up: along their own they'd open a hole
  { IMap at; at.init(n); i32 *next = anew<i32>(n), *head = anew<i32>(n); int g = 0; auto key = [&](const float* p) { i64 k = 0; const double s[3] = {B.sc.x, B.sc.y, B.sc.z}; for (int c = 0; c < 3; c++) k = k * 2097152 + (i64)jround(p[c] * s[c] * 4e3) + 1048576; return k; };
    for (int i = 0; i < n; i++) { const i64 k = key(P + i * 3); const int h = at.get(k); if (h < 0) { at.set(k, g); head[g++] = i; next[i] = -1; } else { next[i] = head[h]; head[h] = i; } }
    for (int h = 0; h < g; h++) { if (next[head[h]] < 0) continue; V3 s = {0, 0, 0}; for (int i = head[h]; i >= 0; i = next[i]) s = s + at3(K + i * 3); if (dot(s, s) < 1e-12) continue; s = unit(s); for (int i = head[h]; i >= 0; i = next[i]) put3(K + i * 3, s); } }
  push(U, Q, K, n, quick ? 7 : 12, B.rW, moved); for (int i = 0; i < n; i++) if (moved[i]) { put3(P + i * 3, go(B.inv, at3(Q + i * 3))); put3(N + i * 3, facingIn(B.W, at3(K + i * 3))); }
  opened = false; if (cut.n) { float* val = anew<float>(n); for (int i = 0; i < n; i++) { const V3 p = at3(Q + i * 3), k = at3(K + i * 3); double m = 1; for (int c = 0; c < cut.n; c++) if (in(cut[c].glass, p) && dot(k, cut[c].up) >= 0.2) m = lo(m, cut[c].vol(p)); val[i] = (float)m; } opened = trimmed(G, val); } // (only the deck that faces the glass)
  noBlanks(G.P, (float*)G.N, G.nv); return G;
}

// ---- a canopy on its body: a sill round the seam, rivets outside it, a tub under it
struct Fitted { i32 part, tried, seated, nRivet; Geo sill, tub; const V3 *rivet, *tubRings; double scr[2]; i32 tubbed, pad; }; // (rivet: a point and its normal each; scr: where an open cockpit's windscreen stands: how high, how far along)
static void fit(const Seat& K, Union& U, bool rivets, Fitted& O) {
  static const int NS = 64; const Deck& C = *K.C; const double s = K.s; V3 seam[NS]; bool has[NS]; int ok = 0;
  for (int k = 0; k < NS; k++) { const double th = (double)k / NS * PI * 2; double l = -1, h = 1; has[k] = false; if (U.at(K.wall(th, 1)) < 0) continue; for (int i = 1; i <= 30; i++) { const double t = 1 - i / 30.0; if (U.at(K.wall(th, t)) < 0) { l = t; break; } h = t; } if (l < 0) continue; for (int it = 0; it < 8; it++) { const double m = (l + h) / 2; if (U.at(K.wall(th, m)) < 0) l = m; else h = m; } seam[k] = K.wall(th, (l + h) / 2); has[k] = true; ok++; }
  if (ok < NS * 0.7) return; for (int k = 0; k < NS; k++) if (!has[k]) { int a = k, b = k; while (!has[(a + NS) % NS]) a--; while (!has[b % NS]) b++; seam[k] = lerp(seam[(a + NS) % NS], seam[b % NS], (double)(k - a) / (b - a)); has[k] = true; }
  O.seated = 1; V3 mid = {0, 0, 0}, out[NS], line[NS]; for (int k = 0; k < NS; k++) mid = mid + seam[k]; mid = mid * (1.0 / NS); const V3 up = K.up; auto outOf = [&](V3 p) { const V3 d = p - mid; return unit(d - up * dot(d, up)); };
  const double rad = C.sill * s; for (int k = 0; k < NS; k++) { out[k] = outOf(seam[k]); line[k] = seam[k] + out[k] * (rad * 0.45) + up * (rad * 0.15); }
  { Mat* M = azero<Mat>(1); Pen G(*M); const int T = NS * 2, R = K.shape == OPENTOP ? 10 : 6; tube(G, line, NS, true, T, rad, R); float* uv = anew<float>(G.nv() * 2); for (int i = 0, k = 0; i <= T; i++) for (int j = 0; j <= R; j++) { uv[k++] = (float)i / T; uv[k++] = (float)j / R; } O.sill = {M->P.p, M->N.p, uv, M->ix.p, G.nv(), M->ix.n, 2, 0}; }
  { double z = INF; for (int k = 0; k < NS; k++) { const V3 q = go(K.inv, line[k]); if (q.z < z) { z = q.z; O.scr[0] = q.y + C.sill * 0.55; O.scr[1] = q.z + C.sill * 0.9; } } } // (it stands on the front of the padded sill)
  if (rivets && K.shape != OPENTOP) { Path L(seam, NS, true); const int n = (int)hi(12, jround(L.L[Path::DIV] / (0.065 * s))); V3* q = anew<V3>(n * 2); for (int k = 0; k < n; k++) { V3 p = L.at(L.u((double)k / n)); p = p + outOf(p) * (rad * 2.2); const double e = 0.003; const V3 g = unit({U.at({p.x + e, p.y, p.z}) - U.at({p.x - e, p.y, p.z}), U.at({p.x, p.y + e, p.z}) - U.at({p.x, p.y - e, p.z}), U.at({p.x, p.y, p.z + e}) - U.at({p.x, p.y, p.z - e})}); q[k * 2] = p - g * U.at(p); q[k * 2 + 1] = g; } O.rivet = q; O.nRivet = n; }
  // the tub: walls from just inside the seam to a floor, inside the skin. In a narrow body the floor narrows before it comes up: the seat and the pilot's feet need the depth more
  double deep = C.tub * s, shrink = 0.82; auto ring = [&](int k, double d, double sh) { return lerp(mid - up * d, seam[k] - out[k] * (0.012 * s) - up * d, sh); }; auto under = [&](double d, double sh, double m) { for (int k = 0; k < NS; k++) if (!(U.at(ring(k, d, sh)) < m)) return false; return true; };
  for (int it = 0; it < 6; it++) { bool found = false; for (int q = 0; q < 3; q++) { const double sh = q == 0 ? 0.82 : q == 1 ? 0.64 : 0.48; if (under(deep, sh, -0.01) && under(deep * 0.55, 1 - (1 - sh) / 3, 0)) { shrink = sh; found = true; break; } } if (found) break; deep *= 0.75; }
  if (deep < 0.08 * s) return; V3* R = anew<V3>(NS * 3); for (int k = 0; k < NS; k++) { R[k] = ring(k, 0, 1); R[NS + k] = ring(k, deep * 0.55, 1 - (1 - shrink) / 3); R[NS * 2 + k] = ring(k, deep, shrink); }
  float* N; O.tub = lofted(R, 3, NS, true, N); O.tubRings = R; O.tubbed = 1;
}

// ---- tubes that meet end to end: bodies and the noses, tails and bubbles bolted on them, or one plugged into the other's tapering end, up to
// 50 degrees apart, a little apart or into each other. Over a short zone each side of the seam both skins are one fair surface: at each angle
// round the seam's axis a curve from A's radius and slope where its zone starts to B's where its zone ends, never below both. Each part's end
// slides along its own axis onto the seam's plane; a rounded end and all past it folds flat onto the plane as the cap. Every point in the zone
// keeps where it sits in its own tube's section (on the skin, inside it or proud of it), so what rides on the skin rides along; the skin
// takes the fair surface's normals, the same on both sides, so there's no ring in the shading.
struct End { double r, z, s; V3 c, in; }; // (its radius; where along the tube; which way is in, along it and in the world; its middle)
struct Seam { End A, B; V3 n, C; i32 i, j; }; // (n: from A into B)
struct Sect { double y, rx, ry; };
struct Tube {
  Fr W, inv; double z0, z1, span, sz, sw; const double* t; End e[2]; int ne;
  Sect sec(double z) const { const double u = clampd((z - z0) / span, 0, 1) * TN; const int i = (int)lo(TN - 1, fl(u)); const double *a = t + i * 3, *b = a + 3, f = u - i; return {a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f}; }
  bool inside(V3 p) const { const V3 l = go(inv, p); if (l.z < z0 || l.z > z1) return false; const Sect c = sec(l.z); if (!(c.rx > 1e-6 && c.ry > 1e-6)) return false; const double x = l.x / c.rx, y = (l.y - c.y) / c.ry; return x * x + y * y < 1; }
  double rAt(double z) const { const Sect c = sec(z); return (c.rx + c.ry) / 2 * sw; }
  double radAt(V3 p) const { return rAt(go(inv, p).z); }
  // how far along u from Q the skin is last crossed going out (0: never inside; past a tilted end Q may be outside while the skin round it isn't)
  double exit(V3 Q, V3 u, double far) const { double l = -1, h = 0; bool was = inside(Q); for (int k = 1; k <= 16; k++) { const double s = far * k / 16; const bool now = inside(Q + u * s); if (was && !now) { l = far * (k - 1) / 16; h = s; } was = now; } if (was) return far; if (l < 0) return 0; for (int it = 0; it < 14; it++) { const double m = (l + h) / 2; if (inside(Q + u * m)) l = m; else h = m; } return (l + h) / 2; }
  double ecc(V3 p, const double* at) const { const V3 l = go(inv, p); const Sect c = sec(at ? *at : l.z); const double y = l.y - c.y; return c.rx < 1e-4 && c.ry < 1e-4 ? (hyp2(l.x, y) < 1e-4 ? 0 : 99) : hyp2(l.x / hi(c.rx, 1e-5), y / hi(c.ry, 1e-5)); }
  // how far in from an end the tube has 90% of the width it has at depth: ahead of that it's rounded off
  void shoulder(const End& E, double depth, double& d, double& z) const { const double D = depth / sz, full = 0.9 * rAt(E.z + E.s * D); for (int k = 0; k <= 60; k++) { z = E.z + E.s * D * (k / 60.0); if (rAt(z) >= full) { d = D * (k / 60.0) * sz; return; } } d = 0; z = E.z; }
  double length() const { return (z1 - z0) * sz; }
};
static bool tubeOf(const Part& p, Tube& T) {
  if (!p.joins) return false; T.W = p.W; T.inv = undo(p.W); T.z0 = p.tz[0]; T.z1 = p.tz[1]; T.span = nz1(T.z1 - T.z0); T.sz = len(p.W.z); T.sw = (len(p.W.x) + len(p.W.y)) / 2;
  if (p.joins == 2) T.t = p.tube; else { double *r = anew<double>(TN + 1), *t = anew<double>((TN + 1) * 3); widest((const double(*)[2])p.tube, p.nTube, T.z0, T.span, TN, r); for (int i = 0; i <= TN; i++) { const double u = (double)i * YN / TN; const int k = (int)lo(YN - 1, fl(u)); t[i * 3] = p.tubeRise[k] + (p.tubeRise[k + 1] - p.tubeRise[k]) * (u - k); t[i * 3 + 1] = r[i] * p.a[6]; t[i * 3 + 2] = r[i] * p.a[7]; } T.t = t; }
  T.ne = 0; for (int e = 0; e < 2; e++) { const double z = e ? T.z1 : T.z0, s = e ? -1 : 1; double r = 0; for (int k = 0; k <= 6; k++) r = hi(r, T.rAt(z + s * (T.z1 - T.z0) * 0.03 * (k / 6.0))); if (r > 0.02) T.e[T.ne++] = {r, z, s, go(p.W, {0, T.sec(z).y, z}), unit(p.W.z * s)}; } // (its width just inside: a rounded end is a few cm long)
  return T.ne > 0;
}
static const double SEAM_ANG = 0.6427876096865394; // (cos 50 degrees)
static void findSeams(const Part* P, int n, Vec<Seam>& out) {
  Tube* T = anew<Tube>(n); u8 *has = azero<u8>(n), *used = azero<u8>(n * 2); for (int i = 0; i < n; i++) has[i] = tubeOf(P[i], T[i]);
  for (int i = 0; i < n; i++) for (int j = i + 1; j < n; j++) { if (!has[i] || !has[j]) continue; const Tube &A = T[i], &B = T[j]; Seam S; double best = INF; int ua = 0, ub = 0; S.i = i; S.j = j;
    for (int ka = 0; ka < A.ne; ka++) for (int kb = 0; kb < B.ne; kb++) { if (used[i * 2 + ka] || used[j * 2 + kb]) continue; const End &a = A.e[ka], &b = B.e[kb]; const V3 u = a.in * -1; const double rm = hi(a.r, b.r), rn = lo(a.r, b.r); if (dot(u, b.in) < SEAM_ANG || rn < 0.3 * rm) continue;
      const V3 N = unit(u + b.in), d = b.c - a.c; const double ax = dot(d, N), lat = len(d - N * ax); if (lat > 0.45 * rn + 0.02 || ax > 0.3 * rn + 0.03 || (-ax > 0.3 * rn && !A.inside(b.c) && !B.inside(a.c))) continue; // (off to the side, or too far apart)
      const double score = lat + ab(ax); if (score < best) { best = score; S.A = a; S.B = b; S.n = N; S.C = -ax > 0.02 * rm ? (a.r - B.radAt(a.c) >= b.r - A.radAt(b.c) ? a.c : b.c) : lerp(a.c, b.c, 0.5); ua = ka; ub = kb; } } // (the seam half way, or where one runs into the other at the end that stands proud)
    // one plugged into the other's tapering end: the seam is where the outer has narrowed to the inner's width, the rest of its end folds away inside
    for (int f = 0; f < 2 && best == INF; f++) { const Tube &X = f ? B : A, &Y = f ? A : B; const int xi = f ? j : i, yi = f ? i : j; for (int kx = 0; kx < X.ne; kx++) for (int ky = 0; ky < Y.ne; ky++) { if (best < INF || used[xi * 2 + kx] || used[yi * 2 + ky]) continue; const End &x = X.e[kx], &y = Y.e[ky]; if (-dot(x.in, y.in) < SEAM_ANG || !X.inside(y.c)) continue;
      const V3 d = x.c - y.c; const double along = dot(d, y.in), lat = len(d - y.in * along); if (along < 0 || lat > hi(0.6 * y.r, 0.3 * x.r) + 0.02) continue; V3 p = y.c; const double step = hi(0.01, along / 60); int k = 0; for (; k < 80 && X.inside(p) && X.radAt(p) > Y.radAt(p); k++) p = p + y.in * step; if (!X.inside(p) && !k) continue;
      const double z = clampd(go(X.inv, p).z, X.z0, X.z1); const End x2 = {Y.radAt(p), z, x.s, go(X.W, {0, X.sec(z).y, z}), x.in}; const V3 N = unit(y.in - x.in); best = 0; S.C = p; if (f) { S.A = y; S.B = x2; S.n = N * -1; ua = ky; ub = kx; } else { S.A = x2; S.B = y; S.n = N; ua = kx; ub = ky; } } }
    if (best < INF) { used[i * 2 + ua] = used[j * 2 + ub] = 1; out.push(S); } }
}
// a curve from p0, slope m0, to p1, m1, D long
static double curve(double p0, double m0, double p1, double m1, double D, double u) { const double a = u * u, b = a * u; return (2 * b - 3 * a + 1) * p0 + (b - 2 * a + u) * D * m0 + (3 * a - 2 * b) * p1 + (b - a) * D * m1; }
static double slope(double p0, double m0, double p1, double m1, double D, double u) { const double a = u * u; return ((6 * a - 6 * u) * p0 + (3 * a - 4 * u + 1) * D * m0 + (6 * u - 6 * a) * p1 + (3 * a - 2 * u) * D * m1) / D; }
struct Fair {
  static const int M = 64; V3 n, C, e1, e2, dir[M]; double rm, far, D, LA, p0[M], m0[M], p1[M], m1[M];
  struct Side { const Tube* X; const End* e; double sg, L, p[M], m[M], dS, zS; };
  Side S[2];
  void side(int k, double L) { Side& s = S[k]; s.L = L; const double h = 0.04 * L; auto R = [&](double q, int m) { return s.X->exit(C + n * (s.sg * q), dir[m], far); }; for (int m = 0; m < M; m++) { s.p[m] = R(L, m); s.m[m] = (R(L + h, m) - R(L - h, m)) / (2 * h); } s.X->shoulder(*s.e, L, s.dS, s.zS); s.dS = lo(s.dS, 0.6 * L); }
  bool dips(int m, double a, double b) const { const double least = lo(S[0].p[m], S[1].p[m]) - 0.002 * rm; for (int k = 1; k < 16; k++) if (curve(S[0].p[m], a, S[1].p[m], b, S[0].L + S[1].L, k / 16.0) < least) return true; return false; }
  bool anyDip() const { for (int m = 0; m < M; m++) if (dips(m, -S[0].m[m], S[1].m[m])) return true; return false; }
  double steep(int k) const { double s = 0; for (int m = 0; m < M; m++) s += ab(S[k].m[m]); return s; }
  Fair(const Seam& Q, const Tube& A, const Tube& B) {
    n = Q.n; C = Q.C; const V3 u = ab(n.y) < 0.9 ? V3{0, 1, 0} : V3{1, 0, 0}; e1 = unit(u - n * dot(u, n)); e2 = cross(n, e1); rm = hi(Q.A.r, Q.B.r); far = 3 * rm + 0.6; for (int m = 0; m < M; m++) { const double f = (double)m / M * PI * 2; dir[m] = e1 * fcos(f) + e2 * fsin(f); }
    const double L = 0.3 * (Q.A.r + Q.B.r) + 0.6 * ab(Q.A.r - Q.B.r), most[2] = {0.35 * A.length(), 0.35 * B.length()}, L0[2] = {lo(L, most[0]), lo(L, most[1])}; S[0].X = &A; S[0].e = &Q.A; S[0].sg = -1; S[1].X = &B; S[1].e = &Q.B; S[1].sg = 1; side(0, L0[0]); side(1, L0[1]);
    // where the curve would dip below both (one still tapering hard towards the seam: a pointed nose on a wide body) the steep side's zone grows, to a third of the part at most; failing that the slopes are eased
    double g = 1; for (int it = 1; it <= 4 && anyDip(); it++) { g *= 1.5; const double a = lo(L0[0] * g, most[0]), b = lo(L0[1] * g, most[1]); if (steep(0) >= steep(1) && a > S[0].L) side(0, a); else if (b > S[1].L) side(1, b); else if (a > S[0].L) side(0, a); else break; }
    LA = S[0].L; D = LA + S[1].L; for (int m = 0; m < M; m++) { p0[m] = S[0].p[m]; p1[m] = S[1].p[m]; m0[m] = -S[0].m[m]; m1[m] = S[1].m[m]; for (int it = 0; it < 6 && dips(m, m0[m], m1[m]); it++) { const double f = it < 5 ? 0.7 : 0; m0[m] *= f; m1[m] *= f; } }
  }
  // the four numbers of the curve at an angle
  void at(double f, double* o) const { double x = f / (PI * 2); x = (x - fl(x)) * M; const int m = (int)x % M, k = (m + 1) % M; const double w = x - fl(x); o[0] = p0[m] * (1 - w) + p0[k] * w; o[1] = m0[m] * (1 - w) + m0[k] * w; o[2] = p1[m] * (1 - w) + p1[k] * w; o[3] = m1[m] * (1 - w) + m1[k] * w; }
  double r(double t, double f) const { double q[4]; at(f, q); return curve(q[0], q[1], q[2], q[3], D, clampd((t + LA) / D, 0, 1)); }
  V3 normal(double t, double f) const { double q[4]; at(f, q); const double u = clampd((t + LA) / D, 0, 1), R = curve(q[0], q[1], q[2], q[3], D, u), rt = slope(q[0], q[1], q[2], q[3], D, u), rf = (r(t, f + 0.02) - r(t, f - 0.02)) / 0.04, c = fcos(f), s = fsin(f); const V3 o = e1 * c + e2 * s, a = e2 * c - e1 * s; return unit(cross(a * R + o * rf, n + o * rt)); }
  static int bin(double f) { return (((int)jround(f / (PI * 2) * M) % M) + M) % M; }
  // slid along the part's own axis so that, from its shoulder on, it lands on the seam's plane, fading out over the zone; true: ahead of the shoulder, folded flat onto the plane
  bool fold(const Side& s, V3 a, double an, V3& p) const { const double ds = dot(s.e->c - p, a) - s.dS, t = dot(p - C, n); if (ds > 0) { if (ds < s.L - s.dS) p = p + a * (-(t + ds * an) / an * (1 - ds / (s.L - s.dS))); return false; } p = p + a * (-t / an); return true; }
  // the meshes of one side (role 0: A's, 1: B's) onto it. hit: which it reached
  void onto(int k, Mesh* L, int nm, u8* hit) const {
    const Side& s = S[k]; const V3 a = s.e->in * -1; const double an = dot(a, n), sg = s.sg, Lx = s.L; float rim[M]; memset(rim, 0, sizeof rim);
    for (int m = 0; m < nm; m++) { Mesh& G = L[m]; if (G.role != k) continue; for (int i = 0; i < G.nv && !hit[m]; i++) hit[m] = sg * dot(go(G.W, at3(G.P + i * 3)) - C, n) <= Lx; if (!hit[m] || G.decal) continue;
      for (int i = 0; i < G.nv; i++) { V3 p = go(G.W, at3(G.P + i * 3)); if (sg * dot(p - C, n) > Lx) continue; const double e = s.X->ecc(p, &s.zS); if (!(e < 1.5) || !fold(s, a, an, p)) continue; const V3 w = p - C; const int b = bin(jatan2(dot(w, e2), dot(w, e1))); rim[b] = (float)hi(rim[b], e); } } // (the outermost of what folds, an angle: stretched out to the fair surface)
    for (int m = 0; m < nm; m++) { Mesh& G = L[m]; if (!hit[m]) continue; if (G.role != k) continue; const Fr inv = undo(G.W); float *P = (float*)G.P, *N = (float*)G.N;
      for (int i = 0; i < G.nv; i++) { V3 p = go(G.W, at3(P + i * 3)); const double d = dot(s.e->c - p, a); if (sg * dot(p - C, n) > Lx && d > Lx) continue;
        double e = s.X->ecc(p, 0); if (!(e < 3)) continue; const double eS = s.X->ecc(p, &s.zS); const bool folded = fold(s, a, an, p); const double t0 = dot(p - C, n), t = sg * hi(0, sg * t0), f0 = 1e-9; const V3 w = p - C - n * t0; const double r = len(w), f = jatan2(dot(w, e2), dot(w, e1)); if (folded) e = lo(1, eS / hi(1e-3, rim[bin(f)]));
        // the skin and what hugs it flow onto the fair surface at the seam; letters keep their few mm; past the zone only the slide's tail
        V3 q = {0, 0, 0}; double out = 1; if (N) { q = facingOut(inv, at3(N + i * 3)); out = dot(q, w) / hi(r, f0); } const bool skin = ab(e - 1) < (out > 0.3 ? 0.1 : 0.03) && sg * t <= Lx; if (skin && !G.decal) { const double x = clampd(sg * t / Lx, 0, 1); e = 1 + (e - 1) * (x * x * (3 - 2 * x)); }
        p = C + n * t; if (r > 1e-6) p = p + w * (sg * t > Lx ? 1 : e * this->r(t, f) / r);
        if (N && skin && r > 1e-6 && (out > (sg * t < 0.15 * Lx ? -0.5 : 0.3) || (ab(d - s.dS) < 0.06 * Lx && out > -0.2))) put3(N + i * 3, facingIn(G.W, normal(t, f))); // (on the end ring the cap had bent it along the axis)
        put3(P + i * 3, go(inv, p)); } }
  }
};

// ---- a vehicle: what's on each body, its skins and its cockpits
struct Skin { i32 part, opened; Geo g; };
struct Joined { const Skin* skins; const Seam* seams; const Fitted* fits; const Geo* cut; i32 nSkin, nSeam, nFit, pad; }; // (cut: a mesh each, its points none where it's as it was)
static Joined* join(const Part* P, int n, const Mesh* L, int nm, bool quick, bool rivets) {
  Vec<Seam> seams; findSeams(P, n, seams); Vec<Skin> skins; Vec<Fitted> fits; Geo* cut = azero<Geo>(nm + 1); Body* B = anew<Body>(n); for (int i = 0; i < n; i++) if (P[i].kind == P_BODY) B[i] = bodyOf(P[i], i); else B[i].part = -1;
  Vec<Field> wings; for (int i = 0; i < n; i++) if (P[i].wing) { double l; wings.push(wingOf(P[i], l)); }
  auto faired = [&](int i, int j) { for (int k = 0; k < seams.n; k++) if (seams[k].i == (i < j ? i : j) && seams[k].j == (i < j ? j : i)) return true; return false; };
  for (int i = 0; i < n; i++) { const Body& b = B[i]; if (b.part < 0) continue; Vec<Field> F; Vec<Seat> seats; F.push(b.F);
    for (int j = 0; j < n; j++) { if (j == i) continue; const Part& q = P[j]; const V3 O = q.W.t;
      if (q.kind == P_BODY) { if (faired(i, j)) continue; const double k = clampd(0.45 * lo(b.rW, B[j].rW), 0.05, 1); if (!near(b.F.box, B[j].F.box, k)) continue; Field G = B[j].F; G.box = wider(G.box, k); G.k = k; G.reach = k * 0.9; G.stop = 1; F.push(G); }
      else if (q.kind == P_POD) { Field G = podOf(q); if (!near(b.F.box, G.box, G.k)) continue; G.box = wider(G.box, G.k); F.push(G); } // (blended wider than it reaches: skin that runs into it ends up hidden inside)
      else if (q.kind == P_SEAT && q.parent == i) { Seat K; Field G; if (seatOn(q, j, b, K, G)) { F.push(G); seats.push(K); } }
      else if (q.kind == P_WING && (q.parent == i || P[i].parent == j)) { double l; Field G = wingOf(q, l); const V3 c = go(undo(q.W), b.W.t); const double t = (q.w[0] ? c.y : c.x) / l; if (!(t > 0.08 && t < 0.92)) continue; G.k = clampd(0.5 * b.rW, 0.05, 0.5); G.reach = G.k * 1.2; G.stop = 2; G.box = wider(G.box, G.k); if (near(b.F.box, G.box, 0)) F.push(G); } // (a body through a wing away from its root: twin booms, pods)
      else if (q.kind == P_GEAR && q.parent == i) { const double out = b.f(O); if (!(out > -0.08)) continue; bool under = false; for (int k = 0; k < wings.n; k++) under |= fieldAt(WING, wings[k].d, O) < 0.6; if (under) continue; // (a leg whose strut top is at or outside the skin, no wing over it)
        const double sl = fpow(ab(dot(q.W.x, cross(q.W.y, q.W.z))), 1 / 3.0), r = clampd(q.a[0] * 0.85 * sl, 0.15, 0.7) + hi(0, out) * 0.5; Field G = sponsonOf(O + unit(q.W.y) * (0.06 * sl), unit(b.W.z), r, (q.a[0] * 2.4 + 0.4) * sl); G.k = clampd(0.5 * r, 0.08, 0.4); G.reach = r * 2 + hi(0, out) + G.k; G.box = wider(G.box, G.k); F.push(G); }
      else if (q.kind == P_MAST && q.parent == i) { const double y = go(undo(q.W), axisBy(b, O)).y; if (!(y < 0)) continue; Field G = mastOf(q, y, 0.26, q.a[0] * 0.12, 0.15); G.k = 0.2; G.reach = q.a[0] * 0.12 - y + 0.2; G.box = wider(G.box, G.k); F.push(G); } }
    Union U = {F.p, F.n}; Vec<Field> on; for (int k = 1; k < F.n; k++) on.push(F[k]);
    for (int k = 0; k < seams.n; k++) { const Seam& S = seams[k]; if (S.i != i && S.j != i) continue; const double r = 0.6 * (S.A.r + S.B.r) + 1.2 * ab(S.A.r - S.B.r) + 0.1; Field G; G.kind = SEAM; G.k = 0.01; G.h = clampd(0.08 * lo(S.A.r, S.B.r), 0.025, 0.16); G.box = {S.C - V3{r, r, r}, S.C + V3{r, r, r}}; on.push(G); } // (rings close enough there for the fair surface)
    if (!on.n) continue; bool opened; const Geo g = reshape(P[i], b, on, U, seats, quick, opened); skins.push({i, opened, g});
    for (int m = 0; m < nm; m++) { const Mesh& D = L[m]; if (D.role != 1 || D.part != i) continue; const Fr inv = undo(D.W); float *Q = anew<float>(D.nv * 3), *K = anew<float>(D.nv * 3), *mv = anew<float>(D.nv); for (int v = 0; v < D.nv; v++) { put3(Q + v * 3, go(D.W, at3(D.P + v * 3))); put3(K + v * 3, facingOut(inv, at3(D.N + v * 3))); }
      if (!push(U, Q, K, D.nv, 8, b.rW, mv)) continue; float* o = anew<float>(D.nv * 3); for (int v = 0; v < D.nv; v++) if (mv[v]) put3(o + v * 3, go(inv, at3(Q + v * 3))); else put3(o + v * 3, at3(D.P + v * 3)); cut[m] = {o, 0, 0, 0, D.nv, 0, 0, 0}; } // (the letters ride the swollen skin at their own few mm)
    for (int c = 0; c < seats.n; c++) { const Seat& K = seats[c]; Fitted O; memset(&O, 0, sizeof O); O.part = K.part; O.tried = 1;
      for (int m = 0; m < nm; m++) { const Mesh& D = L[m]; if (D.role != 2 || D.part != K.part) continue; float* val = anew<float>(D.nv); for (int v = 0; v < D.nv; v++) val[v] = (float)U.at(go(D.W, at3(D.P + v * 3))); Geo g = {D.P, D.N, D.more, D.ix, D.nv, D.ni, D.size, 0}; if (trimmed(g, val)) { noBlanks(g.P, (float*)g.N, g.nv); cut[m] = g; } }
      fit(K, U, rivets, O); fits.push(O); }
  }
  Joined* J = anew<Joined>(1); *J = {skins.p, seams.p, fits.p, cut, skins.n, seams.n, fits.n, 0}; return J;
}
}

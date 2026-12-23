// What a crew figure is made of, in one go: the posed body coloured by what covers it, its clothes grown from it, what it wears
// over them (harness, life jacket, tie, pressure suit), its shoes, face and headgear, and the controls it holds. The page's side
// is src/figureK.js dress(); which outfit is which: src/crew.js. Everything is measured on this body, so it fits whoever wears it.
// Rig space: the seat point at the origin, forward -Z, up +Y, metres; every piece is made on its bone at rest and put there.
// Needs figure.cpp's body (B0, below: pos, nrm, weights, triangles) and its shell().
#pragma once
#include "prims.h"
namespace fig {
static void facing(const float* p, int nv, const u32* ix, int ni, float* o) { normals(p, nv, ix, ni, o); }
enum { FABRIC, SKIN, PAINT, GLASS, RUBBER, METAL, HAIR, TINT, GOLD, NMAT, AUTO = -1, GLOSS = -2 };
enum { B_HIPS, B_SPINE, B_HEAD, B_UARMR, B_FARMR, B_UARML, B_FARML, B_THIGHR, B_SHINR, B_THIGHL, B_SHINL, B_CTLA, B_CTLB, B_PEDR, B_PEDL, B_CTLC };
enum { S_HIPS = 0, S_SPINE = 2, S_HEAD = 4, S_UARM = 6, S_FARM = 8, S_HAND = 10, S_THIGH = 12, S_SHIN = 14 }; // (a point's part of the body; + 1: the left one)
enum { H_NONE, H_JET, H_ROAD, H_MX, H_SPACE, H_HEADSET, H_BARE, H_CAP, H_LEATHER };
enum { C_NONE, C_STICK, C_CYCLIC, C_YOKE, C_WHEEL };
// what the page says of it: X a number, A several. Colours are 0xrrggbb, -1: none; a number that isn't given is NaN
#define CLOTHSET(X, A) A(p, 54) A(q, 72) X(upper) X(fore) X(thigh) X(shin) X(spine) X(shoulderUp) X(bent) A(shR, 3) A(shL, 3) A(neck, 3) \
  A(jHipR, 3) A(jHipL, 3) A(jNeck, 3) A(jArm, 3) A(jFootR, 3) A(jFootL, 3) A(hc, 3) A(hr, 3) X(seatY) X(back) X(panTop) X(backZ) X(tilt) X(backTop) X(standing) X(floor) \
  X(head) X(skin) X(hair) X(suit) X(suit2) X(trim) X(glove) X(boot) X(helmet) X(helmet2) X(visor) X(cups) X(cap) X(vest) X(epaulettes) \
  X(harness) X(mask) X(mic) X(glasses) X(stripes) X(tee) X(shorts) X(shirt) X(bigBoots) X(hump) X(bulk) X(gloveT) \
  X(ctl) X(stickLen) X(thrLen) X(collLen) X(colLen) X(yokeR) X(wheelR) A(thrBase, 3) X(colTilt) X(colOut) X(f16) X(qr) X(toeBrakes) X(nSpokes) A(spokes, 8)
#define X1(n) double n;
#define XA(n, k) double n[k];
struct Spec { CLOTHSET(X1, XA) };
#undef X1
#undef XA
#define X1(n) #n ":1 "
#define XA(n, k) #n ":" #k " "
static const char SPECNAMES[] = CLOTHSET(X1, XA);
#undef X1
#undef XA
// the helmet models: unit wide, facing -Z about their eye point; parts { role, material, first point, points, first corner, corners }
enum { R_SHELL, R_ACCENT, R_VISOR, R_OWN };
struct Part { i32 role, mat, v0, nv, i0, ni; };
struct Helmets { const float* pos; const u8* col; const u16* ix; const Part* part; i32 at[4]; double eye[2][3], ringC[3], ringN[3], ringR; }; // (at: road's parts, mx's, space's)
static Helmets* HM = 0;

typedef V3 (*Turn)(V3);
static const Spec* Z; static Mat MT[NMAT];
static const u8 *SG, *EY; static const float *AL, *RS, *LIP; static Fr BN[18]; static V3 HC, HR, HS; // (each point's part, eye, how far along it, where it is on the body standing (unscaled), its lips' share; the bones; the head's middle, half-sizes, a helmet's)
static Vec<V3> hp; // (the head's skin, on the head bone)
struct Eye { V3 c; double r; }; static Eye eyes[2]; static int nEyes;
static const double KS = 1.07; // (the source mesh's scale: body.js)
static inline int kind(int i) { return SG[i] & ~1; }
static inline V3 bp(int i) { return at3(D.pos + i * 3); }
static inline V3 bn(int i) { return at3(D.nrm + i * 3); }
static inline V3 rest(int i) { return {RS[i * 3] * KS, RS[i * 3 + 1] * KS, RS[i * 3 + 2] * KS}; }
static inline V3 g3(const double* p) { return {p[0], p[1], p[2]}; }
static inline double p2(double x) { return x * x; }
static inline double p4(double x) { return p2(p2(x)); }
static inline double p6(double x) { return p2(x) * p4(x); }
static inline double sstep(double a, double b, double x) { return smooth(a, b, x); }
static inline double gs(double a, double b, double sa, double sb) { return fexp(-p2(a / sa) - p2(b / sb)); }
ONCE double linOf(int c) { static double T[256]; static bool on = false; if (!on) { on = true; for (int i = 0; i < 256; i++) { const double x = i / 255.0; T[i] = x < 0.04045 ? x * 0.0773993808 : fpow(x * 0.9478672986 + 0.0521327014, 2.4); } } return T[c]; }
ONCE V3 rgbOf(int hex) { return {linOf(hex >> 16 & 255), linOf(hex >> 8 & 255), linOf(hex & 255)}; }
static void put3(float* o, V3 v) { o[0] = (float)v.x; o[1] = (float)v.y; o[2] = (float)v.z; }
// a material from a colour: what's skin, hair, glove or boot coloured is that; the rest cloth
ONCE int route(int hex, int g) { return g >= 0 ? g : g == GLOSS ? (hex == (int)Z->visor ? GLASS : PAINT) : hex == (int)Z->skin ? SKIN : hex == (int)Z->hair ? HAIR : hex == (int)Z->glove || hex == (int)Z->boot || hex == 0x1d1d1f || hex == 0x15161a ? RUBBER : FABRIC; }
struct Piece : Pen { int bone, hex; __attribute__((noinline)) Piece(int b, int h, int g = AUTO) : Pen(MT[route(h, g)]), bone(b), hex(h) {} __attribute__((noinline)) void end() { put(BN[bone]); float c[3]; put3(c, rgbOf(hex)); done(c, bone); } };
ONCE void ball(int b, V3 c, double rx, double ry, double rz, int hex, int g = AUTO, int w = 24, int h = 16, double p0 = 0, double pl = PI * 2) { Piece G(b, hex, g); sphere(G, w, h, p0, pl); G.scale(rx, ry, rz); G.put(to(c)); G.end(); }
ONCE void rod(int b, V3 p, V3 q, double r0, double r1, int hex, int g = AUTO, int seg = 16) { Piece G(b, hex, g); capsule(G, len(q - p), r0, r1, seg); G.put(along(q - p, p)); G.end(); }
ONCE void pill(int b, double L, double r0, double r1, int seg, double y, int hex, int g = AUTO) { Piece G(b, hex, g); capsule(G, L, r0, r1, seg); G.put(to({0, y, 0})); G.end(); }
ONCE void block(int b, double x, double y, double z, V3 c, int hex, int g = AUTO) { Piece G(b, hex, g); box(G, x, y, z, c); G.end(); }
ONCE void drum(int b, double rt, double rb, double h, int seg, const Fr& M, int hex, int g = AUTO) { Piece G(b, hex, g); cyl(G, rt, rb, h, seg); G.put(M); G.end(); }
ONCE void ring(int b, double R, double r, double arc, int tub, int rad, const Fr& M, int hex, int g = AUTO) { Piece G(b, hex, g); torus(G, R, r, rad, tub, arc); G.put(M); G.end(); }
struct Span { double a = INF, b = -INF; void add(double x) { a = lo(a, x); b = hi(b, x); } bool any() const { return a <= b; } double mid() const { return (a + b) / 2; } double half() const { return (b - a) / 2; } };

// ---- garments: cut from the body by fields over its points (>= 0 inside, metres), each measured where the point is on the body standing in
// its rest pose, so a cut line (waist, cuffs, necklines, stripes, a shoe's collar) is a clean curve whatever the posture. Listed
// inside out; each becomes a shell over the one before, and the body under them takes the colour of the outermost one covering it
struct Garment { float* F; int nf, hex, mat; double off, hem; bool skinHem, shoe; };
static Vec<Garment> GL; static i16* tint; static double shoeOff;
template <class T> static void garment(int nf, int hex, int mat, double off, double hem, T f, bool skinHem = false, bool shoe = false) {
  const int n = D.n; float* F = anew<float>(n * nf); double v[8]; for (int i = 0; i < n; i++) { if (EY[i]) { for (int j = 0; j < nf; j++) F[j * n + i] = -1; continue; } f(i, v); for (int j = 0; j < nf; j++) F[j * n + i] = (float)v[j]; } GL.push({F, nf, hex, mat, off, hem, skinHem, shoe});
}
// a shell of the body as built, into its material
ONCE Shell* grow(const float* F, int nf, int hex, int mat, double off, double hem, int smooth, bool base, bool skinHem) {
  Shell* R = shell(F, nf, base, off, hem, smooth, skinHem); if (!R) return 0; Mat& m = MT[mat]; const int v0 = m.P.n / 3, n = R->nv; memcpy(m.P.add(n * 3), R->Q, n * 12); memcpy(m.N.add(n * 3), R->N, n * 12); memcpy(m.B.add(n * 4), R->skI, n * 8); memcpy(m.W.add(n * 4), R->skW, n * 16);
  float c[3], *C = m.C.add(n * 3); put3(c, rgbOf(hex)); for (int i = 0; i < n * 3; i++) C[i] = c[i % 3]; u32* ix = m.ix.add(R->ni); for (int i = 0; i < R->ni; i++) ix[i] = R->ix[i] + v0; return R;
}
// A foot's frame: its points standing, the sole on the ground, and the turn and shift that best take them to where the posed foot is (its
// heel's, toes' and two sides' middles, matched), so a shoe can be shaped standing and then put on the foot
struct Foot { bool made, ok; Vec<V3> src; V3 ank; Fr M; double floor; }; static Foot FT[2];
ONCE Foot& foot(int sd) {
  Foot& F = FT[sd]; if (F.made) return F; F.made = true; F.ok = false; F.ank = g3(sd ? Z->jFootL : Z->jFootR); Vec<V3> now; Span X, Zz;
  for (int i = 0; i < D.n; i++) if (SG[i] == S_SHIN + sd) { const V3 p = rest(i); if (p.y < F.ank.y + 0.02) { F.src.push(p); now.push(bp(i)); if (p.y <= F.ank.y - 0.02) { X.add(p.x); Zz.add(p.z); } } } const int n = F.src.n; if (n < 30) return F;
  V3 a[5] = {}, b[5] = {}; int m[5] = {}; F.floor = INF; auto in = [&](int k, int j) { a[k] = a[k] + F.src[j]; b[k] = b[k] + now[j]; m[k]++; };
  for (int j = 0; j < n; j++) { const V3 p = F.src[j]; F.floor = lo(F.floor, p.y); in(4, j); if (!(p.y < F.ank.y - 0.02)) continue; if (p.z > Zz.b - 0.04) in(0, j); if (p.z < Zz.a + 0.05) in(1, j); if (p.x < X.a + 0.02) in(2, j); if (p.x > X.b - 0.02) in(3, j); }
  for (int k = 0; k < 5; k++) { if (!m[k]) return F; a[k] = a[k] * (1.0 / m[k]); b[k] = b[k] * (1.0 / m[k]); }
  auto fr = [](const V3* q) { const V3 z = unit(q[0] - q[1]), d = q[3] - q[2], x = unit(d - z * dot(d, z)); return Fr{x, cross(z, x), z, {0, 0, 0}}; }; F.M = of(fr(b), inv(fr(a))); F.M.t = b[4] - turn(F.M, a[4]); F.ok = true; return F;
}
static void garments() {
  const Spec& S = *Z; const int n = D.n; const V3 hipC = (g3(S.jHipL) + g3(S.jHipR)) * 0.5, nk = g3(S.jNeck); const double Ls = nk.y - hipC.y; GL = {};
  auto torso = [](int i) { return SG[i] <= S_SPINE; }; auto Y = [](int i) { return RS[i * 3 + 1] * KS; };
  double xArm = INF; for (int i = 0; i < n; i++) if (kind(i) == S_UARM && Y(i) < S.jArm[1] - 0.1) xArm = lo(xArm, ab(RS[i * 3] * KS)); const double xSide = xArm < INF ? xArm - 0.004 : 0.15; // (the torso's side, just inside the arms where they hang beside the chest: bands round the body stop there)
  // round the ankle, by where a point is now: up the shin, and for a shoe's collar in the foot's frame, so it's a level cut whatever the skin round a bent ankle does
  float *lS = azero<float>(n), *lF = azero<float>(n * 2); for (int i = 0; i < n; i++) if (kind(i) == S_SHIN) { const int sd = SG[i] & 1; const V3 p = bp(i); lS[i] = (float)back(BN[sd ? B_SHINL : B_SHINR], p).y; const Foot& F = foot(sd); const V3 q = F.ok ? back(F.M, p) : rest(i); lF[i * 2] = (float)q.y; lF[i * 2 + 1] = (float)q.z; }
  const double shaft = S.bigBoots ? 0.26 : S.tee ? 0 : 0.09, yHem = hipC.y + 0.05, yBand = hipC.y + 0.1; // (the top's hem; the trousers' waistband)
  // Necklines, rising away from the neck so they never reach out onto the shoulders: a suit's collar level round the neck's base; a crew neck 5.5 cm
  // under the neck joint in front, 3 at the sides, 2 behind. (By position wherever the parts they span meet: a jump at a part's edge would leave a sliver of cloth along it)
  auto neckAt = [&](int i, double& c2) { const V3 p = rest(i); const double x = p.x - nk.x, z = p.z - nk.z, h = hyp2(x, z); c2 = h > 0 ? -z / h : -1; return SG[i] == S_HEAD ? 0.0 : 0.8 * hi(0, h - 0.075); };
  auto suitNeck = [&](int i) { double c; return nk.y + 0.015 + neckAt(i, c) - Y(i); };
  auto crewNeck = [&](int i) { double c; const double r = neckAt(i, c); return nk.y - (0.03 + 0.025 * c * (c > 0 ? 1 : 0.4)) + r - Y(i); };
  if (S.tee) { // a T-shirt tucked into the shorts, its ribbed collar, and shorts to above the knee
    garment(2, S.suit, FABRIC, 0.005, 1.6, [&](int i, double* o) { o[0] = torso(i) ? Y(i) - (hipC.y - 0.02) : kind(i) == S_UARM ? (0.42 - AL[i]) * S.upper : -1; o[1] = crewNeck(i); });
    garment(2, S.suit, FABRIC, 0.0075, 1.2, [&](int i, double* o) { const double c = crewNeck(i); o[0] = torso(i) ? c : -1; o[1] = 0.015 - c; });
    if (S.shorts) garment(1, S.suit2, FABRIC, 0.009, 1.5, [&](int i, double* o) { o[0] = torso(i) ? yBand + 0.02 - Y(i) : kind(i) == S_THIGH ? (0.6 - AL[i]) * S.thigh : -1; });
  } else { // trousers up to the waistband and tucked into the boots; the suit (or shirt) over them from the neck to its hem, to the cuffs, a shirt's sleeves short
    garment(1, S.suit2, FABRIC, 0.006, 1.3, [&](int i, double* o) { const int k = kind(i); o[0] = torso(i) ? yBand - Y(i) : k == S_THIGH ? 1 : k == S_SHIN ? S.shin - hi(0.03, shaft - 0.03) - lS[i] : -1; });
    auto top = [&](int i, double* o) { const int k = kind(i); o[0] = k <= S_HEAD ? Y(i) - yHem : k == S_UARM ? (S.shirt ? (0.55 - AL[i]) * S.upper : 1) : k == S_FARM && !S.shirt ? ((S.glove >= 0 ? 0.86 : 0.97) - AL[i]) * S.fore : -1; o[1] = suitNeck(i); };
    garment(2, S.suit, FABRIC, 0.0085, 1.4, top);
    if (S.stripes) for (int s = 0; s < 2; s++) { const double yc = hipC.y + 0.03 + (s ? 0.64 : 0.42) * (Ls - 0.03); garment(5, S.trim, FABRIC, 0.01, 1, [&](int i, double* o) { top(i, o); o[2] = torso(i) || kind(i) == S_UARM ? Y(i) - (yc - 0.0125) : -1; o[3] = yc + 0.0125 - Y(i); o[4] = xSide - ab(RS[i * 3] * KS); }); }
    if (S.mask) garment(3, S.suit2, FABRIC, 0.016, 1.25, [&](int i, double* o) { const V3 p = rest(i); o[0] = torso(i) || kind(i) == S_UARM ? p.y - (hipC.y + 0.09) : -1; o[1] = xSide - 0.012 - ab(p.x); o[2] = nk.y - 0.05 - 0.13 * clampd(1 - ab(p.x - nk.x) / 0.08, 0, 1) * sstep(nk.z - 0.02, nk.z - 0.07, p.z) - p.y; }); // (a fighter pilot's survival vest, a V in front)
  }
  if ((int)S.head == H_LEATHER) garment(3, 0xf2f2ee, FABRIC, 0.012, 1.2, [&](int i, double* o) { const V3 p = rest(i); o[0] = kind(i) <= S_UARM ? p.y - (nk.y - 0.02) : -1; o[1] = nk.y + 0.04 - p.y; o[2] = 0.085 - hyp2(p.x - nk.x, p.z - nk.z); }); // (a silk scarf)
  // shoes and boots: the foot up to a collar round the ankle, or to the boot's top
  shoeOff = shaft ? 0.013 : 0.006; garment(1, S.boot, RUBBER, shoeOff, shaft ? 0.3 : 0.4, [&](int i, double* o) { if (kind(i) != S_SHIN) { o[0] = -1; return; } const V3 a = g3(SG[i] & 1 ? S.jFootL : S.jFootR); o[0] = shaft ? lS[i] - (S.shin - shaft) : a.y - 0.012 - 0.05 * (lF[i * 2 + 1] - a.z) - lF[i * 2]; }, !shaft, true);
  // the tint: the outermost garment covering a point and all its neighbours (so no triangle a hem crosses takes its colour out past it)
  tint = anew<i16>(n); memset(tint, 0xff, n * 2); float *G = anew<float>(n), *m = anew<float>(n);
  for (int g = 0; g < GL.n; g++) { const Garment& q = GL[g]; memcpy(G, q.F, n * 4); for (int j = 1; j < q.nf; j++) for (int i = 0; i < n; i++) if (q.F[j * n + i] < G[i]) G[i] = q.F[j * n + i]; memcpy(m, G, n * 4);
    for (int t = 0; t < D.ni; t += 3) { const u32 *x = D.ix + t; float w = G[x[0]]; if (G[x[1]] < w) w = G[x[1]]; if (G[x[2]] < w) w = G[x[2]]; for (int e = 0; e < 3; e++) if (w < m[x[e]]) m[x[e]] = w; } for (int i = 0; i < n; i++) if (m[i] >= 0) tint[i] = g; }
}
// the body itself, coloured by what covers it, each material with the points it uses
static void skin() {
  const Spec& S = *Z; const int n = D.n; u8* sl = anew<u8>(n); float* C = anew<float>(n * 3); const bool bare = (int)S.head == H_HEADSET || (int)S.head == H_LEATHER || (int)S.head == H_CAP; const V3 sk = rgbOf(S.skin), lipC = rgbOf(0x9a4f4a);
  for (int i = 0; i < n; i++) { int hex = S.skin, m = SKIN; const int k = kind(i); V3 c; bool set = false;
    if (EY[i] == 3) hex = 0x8a5a52; else if (EY[i]) { hex = 0xf1ece4; m = PAINT; } else if (k == S_HEAD) { if (LIP[i] > 0.35) { c = lerp(sk, lipC, lo(1, (LIP[i] - 0.35) / 0.35) * 0.55); set = true; } }
    else if (k == S_HAND) { if (S.glove >= 0) { hex = S.glove; m = RUBBER; } } else if (tint[i] >= 0) { hex = GL[tint[i]].hex; m = GL[tint[i]].mat; } else if (k == S_FARM && S.glove >= 0 && AL[i] > 0.76) { hex = S.glove; m = RUBBER; } else if (k == S_SPINE && !bare) { hex = S.suit; m = FABRIC; }
    if (!set) c = rgbOf(hex); put3(C + i * 3, c); sl[i] = m; }
  i32* re = anew<i32>(n * 4); memset(re, 0xff, n * 16); static const i8 WHERE[NMAT] = {0, 1, 2, -1, 3, -1, -1, -1, -1};
  for (int t = 0; t < D.ni; t += 3) { const u32* x = D.ix + t; const int m = sl[x[0]] == sl[x[1]] ? sl[x[0]] : sl[x[2]]; Mat& M = MT[m]; i32* r = re + WHERE[m] * n;
    for (int e = 0; e < 3; e++) { const int i = x[e]; if (r[i] < 0) { r[i] = M.P.n / 3; memcpy(M.P.add(3), D.pos + i * 3, 12); memcpy(M.N.add(3), D.nrm + i * 3, 12); memcpy(M.C.add(3), C + i * 3, 12); memcpy(M.B.add(4), D.skI + i * 4, 8); memcpy(M.W.add(4), D.skW + i * 4, 16); } M.ix.push(r[i]); } }
}

// ---- the torso's surface on the spine bone, for what's laid on it: onto() the outermost point of it along a ray, plus a stand-off that clears the clothes under it
struct Torso {
  static constexpr double G = 0.02, R = 0.014; Vec<V3> p; double wear; V3 a, b; int nx, ny, nz, x0, y0, z0, mark = 0; i32 *at, *id, *seen; i32 *yat, *yid;
  __attribute__((noinline)) Torso(bool thighs = false) {
    const Fr& S = BN[B_SPINE]; const int n = D.n; V3* q = anew<V3>(n); u8* use = anew<u8>(n); for (int i = 0; i < n; i++) { const int k = kind(i); use[i] = !EY[i] && (k <= S_SPINE || (k == S_UARM && AL[i] < 0.25) || (thighs && k == S_THIGH && AL[i] < 0.12)); if (use[i]) q[i] = back(S, bp(i)); }
    for (int t = 0; t < D.ni; t += 3) { const u32* x = D.ix + t; if (!use[x[0]] || !use[x[1]] || !use[x[2]]) continue; dense(p, q[x[0]], q[x[1]], q[x[2]]); }
    wear = 0; for (int g = 0; g < GL.n; g++) if (GL[g].mat == FABRIC) wear = hi(wear, GL[g].off); wear += 0.006 + 0.002; // (the thickest shell, on the clothes' surface up to 6 mm out)
    a = {INF, INF, INF}; b = {-INF, -INF, -INF}; for (int i = 0; i < p.n; i++) { a = {lo(a.x, p[i].x), lo(a.y, p[i].y), lo(a.z, p[i].z)}; b = {hi(b.x, p[i].x), hi(b.y, p[i].y), hi(b.z, p[i].z)}; } if (!p.n) a = b = {0, 0, 0};
    x0 = fl(a.x / G); y0 = fl(a.y / G); z0 = fl(a.z / G); nx = (int)fl(b.x / G) - x0 + 1; ny = (int)fl(b.y / G) - y0 + 1; nz = (int)fl(b.z / G) - z0 + 1; const int N = nx * ny * nz; at = azero<i32>(N + 2); id = anew<i32>(p.n + 1); seen = azero<i32>(N + 1); yat = azero<i32>(ny + 2); yid = anew<i32>(p.n + 1);
    i32* c = anew<i32>(p.n + 1); for (int i = 0; i < p.n; i++) { const int y = (int)fl(p[i].y / G) - y0; c[i] = ((int)fl(p[i].x / G) - x0) + nx * (y + ny * ((int)fl(p[i].z / G) - z0)); at[c[i] + 2]++; yat[y + 2]++; } for (int i = 0; i < N; i++) at[i + 2] += at[i + 1]; for (int i = 0; i < ny; i++) yat[i + 2] += yat[i + 1];
    for (int i = 0; i < p.n; i++) { id[at[c[i] + 1]++] = i; yid[yat[(c[i] / nx) % ny + 1]++] = i; }
  }
  // a triangle's corners, edge middles and centre: close enough that no ray slips between
  static void dense(Vec<V3>& p, V3 a, V3 b, V3 c) { V3* o = p.add(7); o[0] = a; o[1] = b; o[2] = c; o[3] = lerp(a, b, 0.5); o[4] = lerp(b, c, 0.5); o[5] = lerp(c, a, 0.5); o[6] = (a + b + c) * (1.0 / 3); }
  __attribute__((noinline)) bool onto(V3 P, V3 d, V3& out, double off) { // (only ahead of P, which is inside the body)
    double t1 = 0, best = 0; for (int k = 0; k < 8; k++) t1 = hi(t1, dot(V3{k & 1 ? b.x : a.x, k & 2 ? b.y : a.y, k & 4 ? b.z : a.z} - P, d)); mark++;
    for (double t = 0; t <= t1 + G; t += G / 2) { const V3 q = P + d * t; const int cx = (int)fl(q.x / G) - x0, cy = (int)fl(q.y / G) - y0, cz = (int)fl(q.z / G) - z0;
      for (int z = cz - 1; z <= cz + 1; z++) for (int y = cy - 1; y <= cy + 1; y++) for (int x = cx - 1; x <= cx + 1; x++) { if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue; const int c = x + nx * (y + ny * z); if (seen[c] == mark) continue; seen[c] = mark;
        for (int k = at[c]; k < at[c + 1]; k++) { const V3 u = p[id[k]] - P; const double s = dot(u, d); if (s > best) { const V3 w = u - d * s; if (dot(w, w) < R * R) best = s; } } } }
    if (!(best > 0)) return false; out = P + d * (best + off); return true;
  }
  bool onto(V3 P, V3 d, V3& out) { return onto(P, d, out, wear); }
  double cz(double y) const { const int b0 = (int)fl(y / G) - y0; double s = 0; int m = 0; for (int b = hi(0, b0 - 2); b <= b0 + 2 && b < ny; b++) for (int k = yat[b]; k < yat[b + 1]; k++) { const V3 q = p[yid[k]]; if (ab(q.y - y) < 0.02 && ab(q.x) < 0.1) { s += q.z; m++; } } return m ? s / m : 0; } // (the torso's middle, front to back)
};
struct Run { Vec<V3> P, N; __attribute__((noinline)) void add(Torso& T, V3 p, V3 d) { V3 o; if (T.onto(p, d, o)) { P.push(o); N.push(d); } } };
// a run of surface points relaxed into a smooth line, kept on the surface
ONCE void lay(Torso& T, Run& r, int its = 4) {
  const int n = r.P.n; V3* q = anew<V3>(n); for (int k = 0; k < its; k++) { memcpy(q, r.P.p, n * sizeof(V3)); for (int j = 1; j < n - 1; j++) r.P[j] = q[j] * 0.5 + q[j - 1] * 0.25 + q[j + 1] * 0.25;
    for (int j = 0; j < n; j++) { V3 s; if (T.onto(r.P[j] - r.N[j] * 0.15, r.N[j], s) && dot(s - r.P[j], r.N[j]) > 0) r.P[j] = s; } }
}
// a closed flat section run along points (four corners each: across, then out)
ONCE void bandSides(Pen& G, int n, bool rev, bool caps, bool capRev) {
  for (int k = 0; k < n - 1; k++) for (int q = 0; q < 4; q++) { const int a = k * 4 + q, b = k * 4 + (q + 1) % 4; if (rev) { G.tri(a, a + 4, b + 4); G.tri(a, b + 4, b); } else { G.tri(a, b, b + 4); G.tri(a, b + 4, a + 4); } }
  if (caps) for (int e = 0; e < 2; e++) { const int b = e * (n - 1) * 4; if (e == capRev) G.quad(b, b + 1, b + 2, b + 3); else { G.tri(b, b + 2, b + 1); G.tri(b, b + 3, b + 2); } }
}
// a ribbon lying on a surface: points along it, the way out at each, its width (of how far along) and thickness
template <class W> static void ribbon(Piece& G, const V3* P, const V3* Nn, int n, W wid, double th) {
  for (int k = 0; k < n; k++) { const V3 t = unit(P[k + 1 < n ? k + 1 : n - 1] - P[k ? k - 1 : 0]), o = unit(Nn[k] - t * dot(Nn[k], t)), w = unit(cross(t, o)); const double h = wid((double)k / (n - 1)) / 2; G.v(P[k] - w * h); G.v(P[k] + w * h); G.v(P[k] + w * (h * 0.94) + o * th); G.v(P[k] - w * (h * 0.94) + o * th); }
  bandSides(G, n, false, true, false); G.face(); if (dot(at3(G.N((n >> 1) * 4 + 2)), Nn[n >> 1]) < 0) G.flip(); G.end();
}
// A racing harness: two straps from behind the seat back, up the back, over the shoulders and down the chest to the buckle; a lap belt low round the front of the pelvis
static void harness() {
  Torso T(true); const Spec& S = *Z; const double shY = S.bent ? (S.shR[1] + S.shL[1]) / 2 : S.shoulderUp, yL = 0.06, yBk = yL + 0.03; const V3 F = {0, 0, -1}, Bk = {0, 0, 1};
  for (int e = 0; e < 2; e++) { const double sx = e ? 1 : -1, xs = sx * 0.095; Run r;
    for (double y = yBk + 0.03; y <= shY - 0.08; y += 0.012) { const double t = (y - yBk - 0.03) / (shY - 0.08 - yBk - 0.03); r.add(T, {sx * 0.03 + (xs - sx * 0.03) * lo(1, t * 1.6), y, T.cz(y)}, F); }
    const V3 C = {xs, shY - 0.1, T.cz(shY - 0.1)}; for (int k = 1; k < 16; k++) { const double a = k / 16.0 * PI; r.add(T, C, {0, fsin(a), -fcos(a)}); } for (double y = shY - 0.08; y >= shY - 0.3; y -= 0.012) r.add(T, {xs, y, T.cz(y)}, Bk);
    if (r.P.n < 4) continue; lay(T, r); Piece G(B_SPINE, S.trim); ribbon(G, r.P.p, r.N.p, r.P.n, [](double) { return 0.045; }, 0.003); }
  { Run r; const V3 c = {0, yL, T.cz(yL) + 0.02}; for (double a = -1.4; a <= 1.4001; a += 0.05) r.add(T, c, {fsin(a), 0, -fcos(a)});
    if (r.P.n >= 4) { lay(T, r, 3); const Fr M = of(inv(BN[B_HIPS]), BN[B_SPINE]); for (int k = 0; k < r.P.n; k++) { r.P[k] = go(M, r.P[k]); r.N[k] = unit(turn(M, r.N[k])); } Piece G(B_HIPS, S.trim); ribbon(G, r.P.p, r.N.p, r.P.n, [](double) { return 0.045 * 1.1; }, 0.003); } }
  V3 b; if (T.onto({0, yBk - 0.01, T.cz(yBk)}, F, b, T.wear + 0.003 + 0.003)) { drum(B_SPINE, 0.036, 0.04, 0.012, 32, moved(aboutX(PI / 2), {b.x, b.y, b.z - 0.004}), 0x9aa0a6, METAL); drum(B_SPINE, 0.014, 0.016, 0.008, 6, moved(aboutX(PI / 2), {b.x, b.y, b.z - 0.013}), 0x2a2c30, METAL); }
}
// An airline captain's tie down the shirt front, and epaulettes: stiff boards from near the collar to the shoulder's point, resting on its measured top
static void tieAndEpaulettes() {
  Torso T; const Spec& S = *Z; const V3 F = {0, 0, -1}, Up = {0, 1, 0}; Run r; for (double y = 0.94 * S.spine; y >= 0.36 * S.spine; y -= 0.012) r.add(T, {0, y, T.cz(y)}, F);
  if (r.P.n > 4) { lay(T, r, 3); Piece G(B_SPINE, S.trim); ribbon(G, r.P.p, r.N.p, r.P.n, [](double t) { return (t < 0.08 ? 0.03 : 0.034 + 0.042 * lo(1, (t - 0.08) / 0.85)) * (t > 0.95 ? hi(0.25, 1 - (t - 0.95) / 0.05 * 0.75) : 1); }, 0.005); }
  for (int e = 0; e < 2; e++) { const V3 sh = S.bent ? g3(e ? S.shR : S.shL) : V3{e ? 0.19 : -0.19, S.shoulderUp, 0.02}; V3 top[9]; double tt[9]; int n = 0; for (double t = 0; t <= 1.0001; t += 0.125) if (T.onto({sh.x * (0.45 + 0.5 * t), sh.y - 0.1, sh.z}, Up, top[n])) tt[n++] = t;
    if (n < 4) continue; const V3 a = top[0], b = top[n - 1], d = unit(b - a), up = unit(Up - d * d.y); double lift = 0; for (int k = 0; k < n; k++) lift = hi(lift, top[k].y - (a.y + (b.y - a.y) * tt[k])); V3 P[9], N[9]; for (int k = 0; k <= 8; k++) { P[k] = lerp(a, b, k / 8.0) + V3{0, lift, 0}; N[k] = up; }
    { Piece G(B_SPINE, 0x15161a, FABRIC); ribbon(G, P, N, 9, [](double) { return 0.048; }, 0.006); } for (int k = 0; k <= 8; k++) P[k] = P[k] + up * 0.006; Piece G(B_SPINE, S.epaulettes, GLOSS); ribbon(G, P, N, 9, [](double) { return 0.04; }, 0.0015); }
}
// Leathers' aero hump: grown from the measured back, from just under the collar 30 cm down the spine, tallest (7 cm) behind the helmet, its edges flush with the suit
static void hump() {
  Torso T; const Spec& S = *Z; const double yT = (S.bent ? S.neck[1] : S.shoulderUp + 0.05) - 0.05; const int NS = 24, NX = 16; Piece G(B_SPINE, S.suit, FABRIC);
  for (int j = 0; j <= NS; j++) { const double s = (double)j / NS, y = yT - s * 0.3, w = 0.092 * (1 - 0.55 * s), H = 0.075 * sq(sstep(0, 0.18, s)) * fpow(1 - s, 1.1), z = T.cz(y); for (int i = 0; i <= NX; i++) { const double t = -1 + (2.0 * i) / NX, x = t * w; V3 b; if (!T.onto({x, y, z}, {0, 0, 1}, b, T.wear - 0.002)) b = {x, y, z + 0.1}; b.z += H * fpow(hi(0, 1 - t * t), 0.45); G.v(b); } }
  for (int j = 0; j < NS; j++) for (int i = 0; i < NX; i++) { const int a = j * (NX + 1) + i, c = a + NX + 1; G.tri(a, c, a + 1); G.tri(a + 1, c, c + 1); } G.face(); if (G.N((NS >> 1) * (NX + 1) + (NX >> 1))[2] < 0) G.flip(); G.end();
}
// the middle of a run of cross-sections, eased along it (what's empty: carried on from the one below)
ONCE void eased(float* x, int n) { for (int it = 0; it < 4; it++) for (int i = 1; i < n - 1; i++) x[i] = (float)(((double)x[i - 1] + 2 * (double)x[i] + x[i + 1]) / 4); }
// A life jacket: foam panels round the torso on a grid about the spine's axis (angle, height), so its edges are the curves it's cut to (a V neck, armholes, a
// scooped back neck). The torso's radius is measured in each cell; the foam is 35 mm thick in front, 30 behind, thin under the arms, its edges rounded, stitched
// channels down it. Padded straps over the shoulders, two webbing belts with buckles
struct Jacket {
  static constexpr int NA = 48; static constexpr double YB = 0.005, H = 0.016, ZG = 0.085, GAP = 0.004, TURN = 2 * 3.141592653589793 - 2 * ZG; Vec<V3> p; int nT, NY; double shY, yB; float *cx, *cz, *rad;
  struct Col { double u, s, c, a, y1, tk, th; }; double kx[10], ky[10];
  static double fold(double th) { return ab(th - 2 * PI * __builtin_nearbyint(th / (2 * PI))); }
  static int cell(double th) { return (((int)jround(th / (2 * PI) * NA) % NA) + NA) % NA; }
  double topAt(double th) const { const double a = fold(th); for (int k = 1; k < 10; k++) if (a <= kx[k]) { const double t = (a - kx[k - 1]) / (kx[k] - kx[k - 1]); return ky[k - 1] + (ky[k] - ky[k - 1]) * (0.5 - 0.5 * fcos(PI * t)); } return ky[9]; }
  static double thick(double th) { const double a = fold(th); return a < 1.15 ? 0.035 : a > 1.95 ? 0.03 : 0.012 + 0.02 * p2(ab(a - 1.55) / 0.4); }
  void mid(double y, double& x, double& z) const { const double f = clampd((y - YB) / H, 0, NY - 1.001); const int i = (int)fl(f); const double t = f - i; x = cx[i] + ((double)cx[i + 1] - cx[i]) * t; z = cz[i] + ((double)cz[i + 1] - cz[i]) * t; }
  double rAt(double th, double y) const { double f = th / (2 * PI) * NA; f -= NA * fl(f / NA); const int a0 = (int)fl(f) % NA, a1 = (a0 + 1) % NA; const double ta = f - fl(f), fy = clampd((y - YB) / H, 0, NY - 1.001); const int y0 = (int)fl(fy); const double ty = fy - y0; const float *g = rad + y0 * NA, *h = g + NA; return (g[a0] * (1 - ta) + g[a1] * ta) * (1 - ty) + (h[a0] * (1 - ta) + h[a1] * ta) * ty; }
  Col col(double u) const { const double th = ZG + u * TURN; return {u, fsin(th), fcos(th), fold(th), topAt(th), thick(th), th}; }
  __attribute__((noinline)) V3 surf(const Col& c, double v, bool outer) const { // (v: 0 the hem .. 1 the top)
    const double h = c.y1 - yB, y = yB + h * v, r0 = rAt(c.th, y) + GAP; double r = r0, x, z; mid(y, x, z);
    if (outer) { const double e = lo(lo(c.u, 1 - c.u) * TURN * r0, lo(v * h, (1 - v) * h)), rd = sq(clampd(e / 0.018, 0, 1)), ch = 1 - 0.18 * fexp(-p2((c.a - 0.5) / 0.035)) - 0.18 * fexp(-p2((c.a - 2.65) / 0.035)) - (c.a < 1.1 || c.a > 2.0 ? 0.12 * fexp(-p2((y - (yB + 0.5 * h)) / 0.01)) : 0); r = r0 + hi(0.003, c.tk * rd * ch); }
    return {x + c.s * r, y, z - c.c * r};
  }
  Jacket() {
    const Spec& S = *Z; const Fr& F = BN[B_SPINE]; const int n = D.n; V3* q = anew<V3>(n); for (int i = 0; i < n; i++) if (kind(i) <= S_UARM) q[i] = back(F, bp(i));
    for (int t = 0; t < D.ni; t += 3) { const u32* x = D.ix + t; if (kind(x[0]) > S_SPINE || kind(x[1]) > S_SPINE || kind(x[2]) > S_SPINE || EY[x[0]]) continue; Torso::dense(p, q[x[0]], q[x[1]], q[x[2]]); } nT = p.n;
    shY = S.bent ? (S.shR[1] + S.shL[1]) / 2 : S.shoulderUp; NY = (int)__builtin_ceil((shY + 0.06 - YB) / H) + 1; cx = anew<float>(NY); cz = anew<float>(NY); Span *X = anew<Span>(NY), *Q = anew<Span>(NY); for (int i = 0; i < NY; i++) X[i] = Q[i] = Span();
    for (int k = 0; k < nT; k++) { const double y = p[k].y; for (int i = hi(0, fl((y - YB - 0.025) / H)); i < NY && YB + i * H < y + 0.03; i++) if (ab(y - (YB + i * H)) < 0.025) { X[i].add(p[k].x); Q[i].add(p[k].z); } }
    for (int i = 0; i < NY; i++) { cx[i] = X[i].any() ? (float)X[i].mid() : 0; cz[i] = Q[i].any() ? (float)Q[i].mid() : -0.08f; } eased(cx, NY); eased(cz, NY);
    for (int i = 0; i < n; i++) if (kind(i) == S_UARM && AL[i] < 0.3 && q[i].y > shY - 0.13) { const int y = (int)clampd(jround((q[i].y - YB) / H), 0, NY - 1); const double a = ab(jatan2(q[i].x - cx[y], -(q[i].z - cz[y]))); if (a < 1.05 || a > 2.1) p.push(q[i]); } // (the skin over the shoulder blades and the top of the chest is the upper arms')
    const int N = NA * NY; rad = anew<float>(N); for (int k = 0; k < N; k++) rad[k] = -1; for (int k = 0; k < p.n; k++) { const int y = (int)jround((p[k].y - YB) / H); if (y < 0 || y >= NY) continue; const double x = p[k].x - cx[y], z = p[k].z - cz[y], r = hyp2(x, z); float& o = rad[cell(jatan2(x, -z)) + y * NA]; if (r > o) o = (float)r; }
    for (int pass = 0; pass < 40; pass++) { int left = 0; for (int y = 0; y < NY; y++) for (int a = 0; a < NA; a++) { float& o = rad[a + y * NA]; if (o >= 0) continue; double s = 0; int m = 0; auto in = [&](int a2, int y2) { if (y2 < 0 || y2 >= NY) return; const float v = rad[(a2 + NA) % NA + y2 * NA]; if (v >= 0) { s += v; m++; } }; in(a + 1, y); in(a - 1, y); in(a, y + 1); in(a, y - 1); if (m) o = (float)(s / m); else left++; } if (!left) break; }
    float* T = anew<float>(N); for (int it = 0; it < 3; it++) { memcpy(T, rad, N * 4); for (int y = 0; y < NY; y++) for (int a = 0; a < NA; a++) { const float* t = T + y * NA; const double m = hi(t[a], hi(t[(a + NA - 1) % NA], t[(a + 1) % NA])); rad[a + y * NA] = (float)(0.5 * t[a] + 0.5 * m); } } // (a jacket bridges hollows)
    yB = hi(YB + 0.02, shY - 0.36); static const double K[10][2] = {{0, -0.2}, {0.24, -0.11}, {0.55, -0.02}, {0.8, 0.02}, {1.08, -0.07}, {1.57, -0.14}, {2.02, -0.06}, {2.3, 0.03}, {2.7, 0.03}, {PI, 0.02}}; for (int k = 0; k < 10; k++) { kx[k] = K[k][0]; ky[k] = shY + K[k][1]; } // (the cut's top edge by angle from the front)
  }
  void build(int hex) {
    { const int NU = 120, NV = 22, L = (NU + 1) * (NV + 1); Piece G(B_SPINE, hex, FABRIC); Col* c = anew<Col>(NU + 1); for (int i = 0; i <= NU; i++) c[i] = col((double)i / NU);
      for (int o = 1; o >= 0; o--) for (int j = 0; j <= NV; j++) for (int i = 0; i <= NU; i++) G.v(surf(c[i], (double)j / NV, o)); auto at = [&](int s, int i, int j) { return s * L + j * (NU + 1) + i; }; for (int j = 0; j < NV; j++) for (int i = 0; i < NU; i++) { G.quad(at(0, i, j), at(0, i + 1, j), at(0, i + 1, j + 1), at(0, i, j + 1)); G.tri(at(1, i, j), at(1, i + 1, j + 1), at(1, i + 1, j)); G.tri(at(1, i, j), at(1, i, j + 1), at(1, i + 1, j + 1)); }
      for (int i = 0; i < NU; i++) { G.quad(at(0, i, 0), at(0, i + 1, 0), at(1, i + 1, 0), at(1, i, 0)); G.tri(at(0, i, NV), at(1, i + 1, NV), at(0, i + 1, NV)); G.tri(at(0, i, NV), at(1, i, NV), at(1, i + 1, NV)); }
      for (int j = 0; j < NV; j++) { G.tri(at(0, 0, j), at(1, 0, j + 1), at(0, 0, j + 1)); G.tri(at(0, 0, j), at(1, 0, j), at(1, 0, j + 1)); G.quad(at(0, NU, j), at(0, NU, j + 1), at(1, NU, j + 1), at(1, NU, j)); }
      G.face(); const int k = at(0, NU >> 1, NV >> 1); const V3 pp = at3(G.P(k)); double x, z; mid(pp.y, x, z); if (G.N(k)[0] * (pp.x - x) + G.N(k)[2] * (pp.z - z) < 0) G.flip(); G.end(); } // (the outside faces away from the axis)
    for (int e = 0; e < 2; e++) { const double yb = yB + (e ? 0.16 : 0.06); const int N = 96; { Piece G(B_SPINE, 0x15161a, RUBBER); for (int k = 0; k <= N; k++) { const double th = ZG + (double)k / N * TURN, s = fsin(th), c = fcos(th), tk = thick(th); for (int q = 0; q < 4; q++) { const double y = yb + (q == 1 || q == 2 ? 0.016 : -0.016), r = rAt(th, y) + GAP + tk + 0.0015 + (q > 1 ? 0.003 : 0); double x, z; mid(y, x, z); G.v({x + s * r, y, z - c * r}); } } bandSides(G, N + 1, true, false, false); G.end(); }
      const double rf = rAt(0, yb) + GAP + thick(0) + 0.004; double x, z; mid(yb, x, z); block(B_SPINE, 0.06, 0.036, 0.012, {x, yb, z - rf}, 0x222326, RUBBER); block(B_SPINE, 0.02, 0.028, 0.014, {x, yb, z - rf - 0.002}, 0x3a3c40, RUBBER); }
    // the straps, sewn onto the panels 5 cm down from their top edges, up off them and over the shoulder's measured top; their way out turns from the front panel's, through straight up, to the back panel's
    auto on = [&](double th, double below) { return surf(col(((th > 0 ? th : 2 * PI + th) - ZG) / TURN), clampd(1 - below / (topAt(th) - yB), 0, 1), true); };
    for (int e = 0; e < 2; e++) { const double sx = e ? 1 : -1, tf = sx * 0.8, tb = sx * 2.3; const V3 F = on(tf, 0.05), Bk = on(tb, 0.05), Ft = on(tf, 0), Bt = on(tb, 0), UP = {0, 1, 0}, nF = {fsin(tf), 0, -fcos(tf)}, nB = {fsin(tb), 0, -fcos(tb)};
      V3 q[8] = {F, Ft + V3{0, 0.01, 0}}; const double ts[4] = {0.25, 0.4, 0.55, 0.7}; for (int k = 0; k < 4; k++) { V3 m = lerp(Ft, Bt, ts[k]); double top = -INF; for (int i = 0; i < nT; i++) if (ab(p[i].x - m.x) < 0.02 && ab(p[i].z - m.z) < 0.02 && p[i].y < shY + 0.12) top = hi(top, p[i].y); m.y = (top > -INF ? top : shY + 0.05) + GAP; q[k + 2] = m; } q[6] = Bt + V3{0, 0.01, 0}; q[7] = Bk;
      Path C(q, 8, false); const int N = 32; Piece G(B_SPINE, hex, FABRIC);
      for (int k = 0; k <= N; k++) { const double t = (double)k / N; const V3 c = C.at(t), g = C.dir(t), h = t < 0.5 ? lerp(nF, UP, lo(1, t / 0.35)) : lerp(UP, nB, clampd((t - 0.65) / 0.35, 0, 1)), o = unit(h - g * dot(h, g)), w = unit(cross(g, o)); G.v(c - w * 0.032 - o * 0.004); G.v(c + w * 0.032 - o * 0.004); G.v(c + w * (0.032 * 0.85) + o * 0.012); G.v(c - w * (0.032 * 0.85) + o * 0.012); }
      bandSides(G, N + 1, true, true, true); G.face(); if (G.N((N >> 1) * 4 + 2)[1] < 0) G.flip(); G.end(); }
  }
};

// A shoe's sole and toe cap, made for the foot (the upper is the 'shoe' garment). Standing, the foot is sliced heel to toe and each slice measured: a slab 22 mm thick
// under it, its toe sprung up a little; the cap a rounded box over the toes, sinking into the upper behind the ball of the foot
ONCE void shoe(int sd, double shaft) {
  Foot& F = foot(sd); if (!F.ok) return; const Spec& S = *Z; const int sb = S.standing ? (sd ? B_PEDL : B_PEDR) : sd ? B_SHINL : B_SHINR; const double OFF = shoeOff; Vec<V3> low; Span Zz; for (int i = 0; i < F.src.n; i++) if (F.src[i].y < F.floor + 0.03) { low.push(F.src[i]); Zz.add(F.src[i].z); }
  struct Sl { double z, a, b; } sl[21], raw[21]; int n = 1; const double z0 = Zz.a, z1 = Zz.b; for (int k = 0; k <= 18; k++) { const double z = z1 + (z0 - z1) * (k / 18.0), w = hi(0.006, (z1 - z0) / 18 * 0.9) * (k == 0 || k == 18 ? 2 : 1); Span X; for (int i = 0; i < low.n; i++) if (ab(low[i].z - z) < w) X.add(low[i].x); if (X.any()) sl[n++] = {z, X.a, X.b}; }
  if (n < 4) return; sl[0] = sl[1]; sl[0].z += OFF; sl[n] = sl[n - 1]; sl[n].z -= OFF; n++; memcpy(raw, sl, sizeof raw);
  for (int it = 0; it < 2; it++) for (int k = 1; k < n - 1; k++) { sl[k].a = (sl[k - 1].a + 2 * sl[k].a + sl[k + 1].a) / 4; sl[k].b = (sl[k - 1].b + 2 * sl[k].b + sl[k + 1].b) / 4; } for (int k = 0; k < n; k++) { sl[k].a = lo(sl[k].a, raw[k].a); sl[k].b = hi(sl[k].b, raw[k].b); } // (smoothed, never narrower than the foot)
  const double top = F.floor - OFF * 0.6 + 0.004, TH = 0.022; const Fr Mi = of(inv(BN[sb]), F.M);
  { Piece G(sb, shaft > 0 && !S.bigBoots ? 0x2a2622 : 0xf2f0ea, RUBBER); for (int k = 0; k < n; k++) { const double t = (double)k / (n - 1), c = (sl[k].a + sl[k].b) / 2, r = ((sl[k].b - sl[k].a) / 2 + OFF + 0.002) * (k == 0 || k == n - 1 ? 0.7 : 1), sp = 0.006 * p2(hi(0, t - 0.8) / 0.2); for (int q = 0; q < 4; q++) { const double y = q > 1 ? -TH : 0; G.v(go(Mi, {c + (q == 1 || q == 2 ? r : -r), top + y + sp * (1 + y / TH * 0.3), sl[k].z})); } }
    for (int k = 0; k < n - 1; k++) for (int q = 0; q < 4; q++) { const int a = k * 4 + q, b = k * 4 + (q + 1) % 4; G.tri(a, b + 4, a + 4); G.tri(a, b, b + 4); } { const int b = (n - 1) * 4; G.tri(0, 2, 1); G.tri(0, 3, 2); G.quad(b, b + 1, b + 2, b + 3); }
    G.face(); const int m = (n >> 1) * 4; const V3 c = (at3(G.P(m)) + at3(G.P(m + 1)) + at3(G.P(m + 2)) + at3(G.P(m + 3))) * 0.25; if (dot(at3(G.P(m + 2)) - c, at3(G.N(m + 2))) < 0) G.flip(); G.end(); }
  double cz = INF; for (int i = 0; i < F.src.n; i++) cz = lo(cz, F.src[i].z); cz += 0.055; Vec<V3> T; Span X; double y1 = -INF, zf = INF; for (int i = 0; i < F.src.n; i++) { const V3 p = F.src[i]; if (p.z < cz && p.y < F.floor + 0.04) { T.push(p); X.add(p.x); y1 = hi(y1, p.y); zf = lo(zf, p.z); } } if (T.n <= 10) return;
  const double yb = top - 0.002; const V3 c = {X.mid(), yb, cz}; V3 r = {X.half() + OFF + 0.004, y1 - yb + OFF + 0.004, cz - zf + OFF + 0.004}; double mx = 0; for (int i = 0; i < T.n; i++) { const V3 q = T[i] - c; auto cu = [](double x) { x = ab(x); return x * x * x; }; mx = hi(mx, cu(q.x / (r.x - OFF)) + cu(q.y / (r.y - OFF)) + cu(q.z / (r.z - OFF))); } r = r * clampd(fpow(mx, 1.0 / 3), 1, 1.06); // (holds the toes)
  const int NU = 32, NV = 12; Piece G(sb, S.boot, RUBBER); auto se = [](double x) { return sgn(x) * fpow(ab(x), 2.0 / 3); }; for (int j = 0; j <= NV; j++) { const double v = (double)j / NV * PI / 2, cv = se(fcos(v)), sv = se(fsin(v)); for (int i = 0; i <= NU; i++) { const double u = (double)i / NU * 2 * PI, cu = fcos(u), su = fsin(u); G.v(go(Mi, V3{se(cu) * cv * r.x * (su > 0 ? 1 : 1 + 0.1 * su), sv * r.y, -(se(su) * cv * (su > 0 ? r.z : 0.03))} + c)); } }
  sheet(G, 0, NU, NV, true); G.face(); const int k = (NV >> 1) * (NU + 1) + (NU >> 2) * 3; if (dot(at3(G.N(k)), at3(G.P(k)) - go(Mi, c)) < 0) G.flip(); G.end();
}

// ---- a pressure suit. A garment that stands well off the body: a region of it cut out along a field, pushed out by an amount that varies, relaxed so it bridges the body's
// hollows as a pressurised layer does, its triangles split for fine folds, squashed onto the seat
struct Skn { i32 b[8]; double w[8]; int n = 0; void add(int k, double x) { for (int i = 0; i < n; i++) if (b[i] == k) { w[i] += x; return; } if (n < 8) { b[n] = k; w[n++] = x; return; } int m = 0; for (int i = 1; i < 8; i++) if (w[i] < w[m]) m = i; if (w[m] < x) { b[m] = k; w[m] = x; } } };
ONCE Skn mixed(const Skn& a, const Skn& b, double t) { Skn o; for (int i = 0; i < a.n; i++) o.add(a.b[i], a.w[i] * (1 - t)); for (int i = 0; i < b.n; i++) o.add(b.b[i], b.w[i] * t); return o; }
struct Grown { float* Q; int nv; i32* src; double* al; };
// each point (not on an open edge) towards its neighbours' middle and back a little past where it was: evens out bumps without shrinking the whole (Taubin)
ONCE void relax(float* Q, int nv, const u32* ix, int ni, int its) {
  i32 *at = azero<i32>(nv + 1), *cn = azero<i32>(nv); u32 *nb = anew<u32>(ni * 2 + 1); i32* us = anew<i32>(ni * 2 + 1); auto to = [&](int i) { return ix[i % 3 == 2 ? i - 2 : i + 1]; }; for (int i = 0; i < ni; i++) at[ix[i] + 1] += 2; for (int v = 0; v < nv; v++) at[v + 1] += at[v];
  auto join = [&](u32 a, u32 b) { const int o = at[a], n = cn[a]; for (int q = 0; q < n; q++) if (nb[o + q] == b) { us[o + q]++; return; } nb[o + n] = b; us[o + n] = 1; cn[a]++; }; for (int i = 0; i < ni; i++) { join(ix[i], to(i)); join(to(i), ix[i]); }
  for (int v = 0; v < nv; v++) for (int q = at[v], z = q + cn[v]; q < z; q++) if (us[q] == 1) { cn[v] = 0; break; } // (an open edge: held)
  float* T = anew<float>(nv * 3); for (int it = 0; it < its * 2; it++) { memcpy(T, Q, nv * 12); const double k = it % 2 ? -0.63 : 0.6; for (int v = 0; v < nv; v++) { const int m = cn[v]; if (!m) continue; double x = 0, y = 0, z = 0; for (int q = at[v], e = q + m; q < e; q++) { const float* t = T + nb[q] * 3; x += t[0]; y += t[1]; z += t[2]; } float* q = Q + v * 3; const float* t = T + v * 3; q[0] = (float)(q[0] + (x / m - t[0]) * k); q[1] = (float)(q[1] + (y / m - t[1]) * k); q[2] = (float)(q[2] + (z / m - t[2]) * k); } }
}
struct Detail { double len[4]; }; // (how long the upper arm, forearm, thigh and shin are)
ONCE double folds(const Detail& L, int src, double al, V3 p) {
  const int k = kind(src); const int j = k == S_UARM ? 0 : k == S_FARM ? 1 : k == S_THIGH ? 2 : k == S_SHIN ? 3 : -1; if (j < 0) return 0.0011 * fsin(p.y * 90 + 2.2 * fsin(p.x * 31 + p.z * 17)) * (k == S_HIPS || AL[src] < 0.35 ? 1 : 0.4); // (creases round the waist, fainter up the chest)
  const double s = (j == 0 || j == 2 ? 1 - al : al) * L.len[j]; if (s < 0.075) return 0.008 * (0.5 + 0.5 * fcos(2 * PI * s / 0.024)) * sstep(0.075, 0.045, s); /* (bellows at the elbow and knee) */ return 0.0022 * fsin(2 * PI * s / 0.065 + 1.6 * fsin(p.x * 47 + p.z * 39 + p.y * 11));
}
// An inflated torso hides the body's forms: about its axis each point goes out to the largest radius near it (15 degrees round, 4.5 cm up and down), blurred
ONCE void fillHollows(float* Q, int nv, const i32* src) {
  const Spec& S = *Z; const double shY = S.bent ? (S.shR[1] + S.shL[1]) / 2 : S.shoulderUp, H = 0.015; const Fr& F = BN[B_SPINE]; const int NA = 48; Vec<i32> id; Vec<V3> L; Span Y; for (int v = 0; v < nv; v++) if (kind(src[v]) <= S_SPINE) { id.push(v); L.push(back(F, at3(Q + v * 3))); Y.add(L[L.n - 1].y); } if (!L.n) return;
  const double y0 = Y.a; const int NY = (int)__builtin_ceil((Y.b - y0) / H) + 1, N = NA * NY; float *cx = anew<float>(NY), *cz = anew<float>(NY); Span *X = anew<Span>(NY), *W = anew<Span>(NY); for (int i = 0; i < NY; i++) X[i] = W[i] = Span(); auto row = [&](V3 p) { return (int)jround((p.y - y0) / H); };
  for (int k = 0; k < L.n; k++) { const int y = row(L[k]); X[y].add(L[k].x); W[y].add(L[k].z); } for (int y = 0; y < NY; y++) if (X[y].any()) { cx[y] = (float)X[y].mid(); cz[y] = (float)W[y].mid(); } else { cx[y] = y ? cx[y - 1] : 0; cz[y] = y ? cz[y - 1] : 0; } eased(cx, NY); eased(cz, NY);
  float *g = anew<float>(N), *d = anew<float>(N); for (int i = 0; i < N; i++) g[i] = -1; i32* at = anew<i32>(L.n); double* rr = anew<double>(L.n); for (int k = 0; k < L.n; k++) { const int y = row(L[k]); const double x = L[k].x - cx[y], z = L[k].z - cz[y]; at[k] = Jacket::cell(jatan2(x, -z)) + y * NA; rr[k] = hyp2(x, z); if (rr[k] > g[at[k]]) g[at[k]] = (float)rr[k]; }
  for (int y = 0; y < NY; y++) for (int a = 0; a < NA; a++) { float m = -1; for (int y2 = hi(0, y - 3); y2 <= y + 3 && y2 < NY; y2++) for (int e = -2; e <= 2; e++) { const float v = g[(a + e + NA) % NA + y2 * NA]; if (v > m) m = v; } d[a + y * NA] = m; }
  for (int it = 0; it < 4; it++) { memcpy(g, d, N * 4); for (int y = 0; y < NY; y++) for (int a = 0; a < NA; a++) { double s = 0; int n = 0; for (int y2 = hi(0, y - 1); y2 <= y + 1 && y2 < NY; y2++) for (int e = -1; e <= 1; e++) { const float w = g[(a + e + NA) % NA + y2 * NA]; if (w >= 0) { s += w; n++; } } if (n) d[a + y * NA] = (float)(s / n); } }
  for (int k = 0; k < L.n; k++) { const V3 p = L[k]; const double r = rr[k], gr = d[at[k]], w = sstep(shY + 0.02, shY - 0.06, p.y); if (!(gr > r) || r < 1e-4 || w <= 0) continue; const int y = row(p); const double m = 1 + (gr / r - 1) * w; put3(Q + id[k] * 3, go(F, {cx[y] + (p.x - cx[y]) * m, p.y, cz[y] + (p.z - cz[y]) * m})); } // (up to the shoulders: the yoke and neck keep their shape)
}
template <class T, class O> static bool growShell(Grown& out, T field, O off, int hex, int mat, int smooth, bool suit) {
  const int n = D.n; float* F = anew<float>(n); for (int i = 0; i < n; i++) F[i] = EY[i] ? -1 : (float)field(i);
  Vec<float> Q; Vec<Skn> sk; Vec<i32> src; Vec<double> al; Vec<u32> ix; i32* re = anew<i32>(n); memset(re, 0xff, n * 4); IMap E = {}; auto skinOf = [](int i) { Skn s; for (int q = 0; q < 4; q++) if (D.skW[i * 4 + q] > 0) s.add(D.skI[i * 4 + q], D.skW[i * 4 + q]); return s; };
  auto add = [&](V3 p, const Skn& s, int i, double a) { put3(Q.add(3), p); sk.push(s); src.push(i); al.push(a); return src.n - 1; }; auto orig = [&](int i) { if (re[i] < 0) re[i] = add(bp(i) + bn(i) * off(i), skinOf(i), i, AL[i]); return re[i]; };
  auto cut = [&](int a, int b) { const i64 k = a < b ? (i64)a << 32 | b : (i64)b << 32 | a; int h = E.get(k); if (h >= 0) return h; const double t = F[a] / ((double)F[a] - F[b]); h = add(lerp(bp(a), bp(b), t) + unit(lerp(bn(a), bn(b), t)) * (off(a) * (1 - t) + off(b) * t), mixed(skinOf(a), skinOf(b), t), F[a] >= 0 ? a : b, AL[a] * (1 - t) + AL[b] * t); E.set(k, h); return h; };
  for (int t = 0; t < D.ni; t += 3) { const u32* x = D.ix + t; int P[4], m = 0; for (int e = 0; e < 3; e++) { const int a = x[e], b = x[(e + 1) % 3]; if (F[a] >= 0) P[m++] = orig(a); if ((F[a] >= 0) != (F[b] >= 0)) P[m++] = cut(a, b); } for (int q = 1; q < m - 1; q++) { ix.push(P[0]); ix.push(P[q]); ix.push(P[q + 1]); } }
  if (!ix.n) return false; relax(Q.p, src.n, ix.p, ix.n, smooth); const Spec& S = *Z; // (pushed out and relaxed at the body's own resolution, so the relaxing reaches across its forms, then split)
  if (suit) {
    fillHollows(Q.p, src.n, src.p); relax(Q.p, src.n, ix.p, ix.n, 4);
    for (int k = 0; k < 2; k++) { IMap M = {}; M.init(ix.n); Vec<u32> o; o.need(ix.n * 4); auto mid = [&](int a, int b) { const i64 key = a < b ? (i64)a << 32 | b : (i64)b << 32 | a; int h = M.get(key); if (h >= 0) return h; h = add(lerp(at3(Q.p + a * 3), at3(Q.p + b * 3), 0.5), mixed(sk[a], sk[b], 0.5), src[a], (al[a] + al[b]) / 2); M.set(key, h); return h; };
      for (int t = 0; t < ix.n; t += 3) { const u32 a = ix[t], b = ix[t + 1], c = ix[t + 2], p = mid(a, b), q = mid(b, c), r = mid(c, a); const u32 w[12] = {a, p, r, p, b, q, r, q, c, p, q, r}; memcpy(o.add(12), w, 48); } ix = o; }
    const int nv = src.n; relax(Q.p, nv, ix.p, ix.n, 4); float* N = anew<float>(nv * 3); normals(Q.p, nv, ix.p, ix.n, N); const Detail L = {{S.upper, S.fore, S.thigh, S.shin}};
    for (int v = 0; v < nv; v++) { float* q = Q.p + v * 3; const double d = folds(L, src[v], al[v], at3(q)); for (int c = 0; c < 3; c++) q[c] = (float)(q[c] + N[v * 3 + c] * d); const int k = kind(src[v]);
      if (S.back && k <= S_SPINE && !(q[1] < S.panTop + 0.03) && !(q[1] > S.backTop)) { const double zb = S.backZ + ftan(S.tilt) * (q[1] - S.panTop) - 0.003; if (q[2] > zb) q[2] = (float)(zb + (q[2] - zb) * 0.1); } // (squashed onto the seat's back and cushion)
      if (S.seatY == S.seatY && (k == S_HIPS || k == S_THIGH) && q[1] < S.seatY) q[1] = (float)(S.seatY - (S.seatY - q[1]) * 0.15); }
  }
  const int nv = src.n; Pen G(MT[mat]); memcpy(G.m.P.add(nv * 3), Q.p, nv * 12); memcpy(G.m.ix.add(ix.n), ix.p, ix.n * 4); float c[3]; put3(c, rgbOf(hex)); G.done(c, -1); u16* b = G.m.B.add(nv * 4); float* w = G.m.W.add(nv * 4); memset(b, 0, nv * 8); memset(w, 0, nv * 16);
  for (int v = 0; v < nv; v++, b += 4, w += 4) { Skn& s = sk[v]; for (int i = 1; i < s.n; i++) for (int j = i; j > 0 && s.w[j] > s.w[j - 1]; j--) { const double t = s.w[j]; s.w[j] = s.w[j - 1]; s.w[j - 1] = t; const int k = s.b[j]; s.b[j] = s.b[j - 1]; s.b[j - 1] = k; } const int m = s.n < 4 ? s.n : 4; double t = 0; for (int i = 0; i < m; i++) t += s.w[i]; if (t == 0) t = 1; for (int i = 0; i < m; i++) { b[i] = s.b[i]; w[i] = (float)(s.w[i] / t); } }
  out = {Q.p, nv, src.p, al.p}; return true;
}
// Where the neck ring and the helmet go, from the measured head (on the spine: the helmet is fixed to the suit's ring and the head turns inside it). The ring is centred on the neck
// joint, square to the line from there to the head's middle; the bubble is the smallest sphere on that line clear of the head by 2.2 cm in every turn the rig gives it
struct Bubble { V3 Rc, A; double t, Rb, rr, nr; };
ONCE Bubble bubble() {
  const Spec& S = *Z; const Fr &F = BN[B_SPINE], &H = BN[B_HEAD]; Bubble b; b.Rc = S.bent ? g3(S.neck) : V3{0, S.spine, 0}; Vec<V3> h, p; for (int i = 0; i < D.n; i += 2) if (SG[i] == S_HEAD) { const V3 v = back(H, bp(i)); if (v.y > 0.03) h.push(v); }
  V3 sum = {0, 0, 0}; for (int l = -2; l <= 2; l++) for (int k = -1; k <= 1; k++) { const double look = l * 0.3; Fr M = of(aboutY(look), of(aboutX(-0.08 + k * 0.05), aboutZ(look * 0.15))); M.t = H.t; M = of(inv(F), M); V3* o = p.add(h.n); for (int i = 0; i < h.n; i++) { o[i] = go(M, h[i]) - b.Rc; sum = sum + o[i]; } }
  b.A = unit(sum * (1.0 / p.n)); b.Rb = INF; double *a = anew<double>(p.n), *c = anew<double>(p.n); for (int i = 0; i < p.n; i++) { a[i] = dot(p[i], p[i]); c[i] = 2 * dot(p[i], b.A); }
  for (double t = 0; t <= 0.3; t += 0.004) { double m = 0; for (int i = 0; i < p.n; i++) { const double d = a[i] - t * c[i]; m = d > m ? d : m; } const double R = sq(m + t * t) + 0.022; if (R > t + 0.04 && R < b.Rb) { b.t = t; b.Rb = R; } }
  b.nr = 0; for (int i = 0; i < D.n; i++) if (kind(i) == S_SPINE || SG[i] == S_HEAD) { const V3 v = back(F, bp(i)) - b.Rc; const double d = dot(v, b.A), r = len(v - b.A * d); if (ab(d) < 0.012 && r < 0.1) b.nr = hi(b.nr, r); }
  const double need = b.nr + S.bulk + 0.015; if (b.Rb * b.Rb - b.t * b.t < need * need) b.Rb = sq(need * need + b.t * b.t); b.rr = sq(b.Rb * b.Rb - b.t * b.t); return b;
}
struct Oval { Span x, z; void add(V3 p) { x.add(p.x); z.add(p.z); } };
ONCE void ovalTube(int b, const Oval& o, double grow, double y, double r, int hex, int g) { V3 p[40]; for (int k = 0; k < 40; k++) { const double a = k / 40.0 * PI * 2; p[k] = {o.x.mid() + fcos(a) * (o.x.half() + grow), y, o.z.mid() + fsin(a) * (o.z.half() + grow)}; } Piece G(b, hex, g); tube(G, p, 40, true, 80, r, 10); G.end(); }
static void spaceSuit(const Bubble& bf) {
  const Spec& S = *Z; const double bulk = S.bulk, WR = 0.9, AK = 0.75; const Fr& F = BN[B_SPINE]; Grown g; // (the wrist rings and the boot tops, along the forearm / shin)
  const bool ok = growShell(g, [&](int i) { const int k = kind(i); const double t = AL[i]; if (k == S_SPINE || k == S_HEAD) { const V3 v = back(F, bp(i)) - bf.Rc; const double d = dot(v, bf.A), r = len(v - bf.A * d); return hi(-(d + 0.012), r - (bf.rr + 0.01)); } return k == S_HIPS || k == S_UARM || k == S_THIGH ? 1 : k == S_FARM ? WR - t : k == S_SHIN ? AK - t : -1; },
    [&](int i) { const int k = kind(i); return k <= S_SPINE ? bulk * 1.15 : k == S_FARM ? bulk * 0.85 : k == S_SHIN ? bulk * 0.9 : bulk; }, S.suit, FABRIC, 30, true); Grown u;
  growShell(u, [&](int i) { const int k = kind(i); return k == S_HAND ? 1 : k == S_FARM ? AL[i] - (WR - 0.03) : -1; }, [&](int i) { return kind(i) == S_FARM ? S.gloveT + bulk * 0.75 * sstep(WR + 0.1, WR - 0.01, AL[i]) : S.gloveT; }, S.glove, RUBBER, 1, false); // (gloves, a gauntlet flaring from under the ring)
  for (int sd = 0; sd < 2 && ok; sd++) { const int b = sd ? B_FARML : B_FARMR; Oval o; for (int q = 0; q < g.nv; q++) if (SG[g.src[q]] == S_FARM + sd && !(g.al[q] < WR - 0.03)) o.add(back(BN[b], at3(g.Q + q * 3))); if (!o.x.any()) continue; ovalTube(b, o, 0.003, WR * S.fore, 0.008, S.trim, METAL); ovalTube(b, o, 0.005, WR * S.fore - 0.012, 0.005, S.helmet2, PAINT); }
  // moon boots: the shoe made for the foot, and a bulky shaft grown from the lower leg over the suit's, a rolled top round it
  for (int sd = 0; sd < 2; sd++) { shoe(sd, 0); const int b = sd ? B_SHINL : B_SHINR; const double T0 = 0.58, T1 = 1 - 0.012 / S.shin; if (!growShell(u, [&](int i) { return SG[i] == S_SHIN + sd ? lo(AL[i] - T0, T1 - AL[i]) : -1; }, [&](int i) { return 0.012 + (bulk * 0.9 + 0.007 - 0.012) * sstep(T1, T1 - 0.15, AL[i]); }, S.boot, RUBBER, 10, false)) continue;
    Oval o; for (int q = 0; q < u.nv; q++) if (!(u.al[q] > T0 + 0.03)) o.add(back(BN[b], at3(u.Q + q * 3))); if (o.x.any()) ovalTube(b, o, 0.002, T0 * S.shin, 0.008, S.boot, RUBBER); }
}

// ---- the head. The face is the body mesh's: irises on its eyeballs, brows on its measured forehead, hair grown out of its scalp
ONCE double azOf(V3 p) { return jatan2(p.x - HC.x, -(p.z - HC.z)); }
ONCE double elOf(V3 p) { return fasin(clampd((p.y - HC.y) / HR.y, -1, 1)); }
template <class T> static Shell* scalp(T edge, double off, int hex, int mat, double hem, int smooth) { float* F = anew<float>(D.n); for (int i = 0; i < D.n; i++) { if (EY[i] || SG[i] != S_HEAD) { F[i] = -1; continue; } const V3 p = back(BN[B_HEAD], bp(i)); F[i] = (float)(elOf(p) - edge(azOf(p))); } return grow(F, 1, hex, mat, off, hem, smooth, false, false); }
static void face(bool hair) {
  const Spec& S = *Z; nEyes = 0; for (int e = 1; e <= 2; e++) { V3 c = {0, 0, 0}; int n = 0; for (int i = 0; i < D.n; i++) if (EY[i] == e) { c = c + back(BN[B_HEAD], bp(i)); n++; } if (!n) continue; c = c * (1.0 / n); double r = 0; for (int i = 0; i < D.n; i++) if (EY[i] == e) r = hi(r, len(back(BN[B_HEAD], bp(i)) - c)); eyes[nEyes++] = {c, r};
    ball(B_HEAD, c + V3{0, 0, -r * 0.93}, r * 0.48, r * 0.5, r * 0.12, 0x4a3524, PAINT); ball(B_HEAD, c + V3{0, 0, -r}, r * 0.22, r * 0.23, r * 0.06, 0x050505, PAINT); }
  for (int k = 0; k < nEyes; k++) { const Eye& e = eyes[k]; const double sx = e.c.x < HC.x ? -1 : 1; V3 p[11]; double w[11]; int n = 0;
    for (int j = 0; j <= 10; j++) { const double s = j / 10.0, x = e.c.x + sx * e.r * (-1.05 + 2.2 * s), y = e.c.y + e.r * (1.55 + 0.35 * fsin(PI * lo(1, s * 1.3)) - 0.25 * s); double zs = 0, ws = 0; for (int i = 0; i < hp.n; i++) { const double d = p2(hp[i].x - x) + p2(hp[i].y - y); if (d < 0.009 * 0.009 && hp[i].z < HC.z) { const double g = 1 / (d + 1e-6); zs += hp[i].z * g; ws += g; } } if (ws) { p[n] = {x, y, zs / ws}; w[n++] = e.r * (0.42 - 0.26 * s); } }
    if (n < 4) continue; Piece G(B_HEAD, S.hair, HAIR); for (int j = 0; j < n; j++) { const V3 x = unit(p[j + 1 < n ? j + 1 : n - 1] - p[j ? j - 1 : 0]), u = unit(V3{0, 1, 0} - x * x.y), o = unit(p[j] - HC) * 0.0015; G.v(p[j] - u * (w[j] / 2) + o); G.v(p[j] + u * (w[j] / 2) + o); }
    for (int j = 0; j < n - 1; j++) { const int a = j * 2; G.tri(a, a + 1, a + 3); G.tri(a, a + 3, a + 2); } G.face(); if (G.N(0)[2] > 0) G.flip(); G.end(); }
  if (hair) scalp([](double u) { const double a = ab(u); return (a < 0.8 ? 0.48 - 0.12 * p2(a / 0.8) : a < 1.7 ? 0.36 - 0.34 * ((a - 0.8) / 0.9) : -0.02 - 0.4 * lo(1, (a - 1.7) / 1.2)) + 0.02 * fsin(u * 13); }, 0.008, S.hair, HAIR, 0.2, 2);
}
ONCE double eyeY() { return nEyes ? (nEyes > 1 ? eyes[0].c.y + eyes[1].c.y : eyes[0].c.y) / nEyes : HC.y + fsin(0.15) * HS.y; }
ONCE double eyeZ() { return nEyes ? (nEyes > 1 ? eyes[0].c.z + eyes[1].c.z : eyes[0].c.z) / nEyes : HC.z - HS.z * 0.7; }
ONCE double frontAt(double x, double y, double w = 0.008) { double z = INF; for (int i = 0; i < hp.n; i++) if (ab(hp[i].x - x) < w && ab(hp[i].y - y) < w && hp[i].z < z) z = hp[i].z; return z < INF ? z : HC.z - HR.z * 0.95; }
static V3 chin() { double z = INF; V3 c = {0, HC.y - 0.13, HC.z - 0.08}; bool any = false; for (int i = 0; i < hp.n; i++) if (ab(hp[i].x - HC.x) < 0.012) z = lo(z, hp[i].z); for (int i = 0; i < hp.n; i++) { const V3 p = hp[i]; if (ab(p.x - HC.x) < 0.012 && p.z < z + 0.045 && p.y < HC.y - 0.04 && (!any || p.y < c.y)) { c = p; any = true; } } return c; }

// a surface given by its angle round (-PI..PI) and up, as a grid closed at its seam and its poles, a hole left open where the caller says
template <class P, class Ho> static void globe(Pen& G, P at, Ho hole, int w, int h) {
  i32* id = anew<i32>((w + 1) * (h + 1)); memset(id, 0xff, (w + 1) * (h + 1) * 4); auto U = [&](double i) { return -PI + i / w * PI * 2; }; auto V = [&](double j) { return PI / 2 - j / h * PI; };
  auto v = [&](int i, int j) { if (i == w || j == 0 || j == h) i = 0; i32& k = id[j * (w + 1) + i]; if (k < 0) k = G.v(at(U(i), V(j))); return (int)k; };
  for (int j = 0; j < h; j++) for (int i = 0; i < w; i++) { if (hole(U(i + 0.5), V(j + 0.5))) continue; const int a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1); if (a != b) G.tri(a, b, c); if (c != d) G.tri(b, d, c); }
}
ONCE V3 dirOf(double u, double v) { const double c = fcos(v); return {c * fsin(u), fsin(v), -c * fcos(u)}; }
// An open-faced (jet) helmet: a shell round the measured head (helmet half-sizes HS), a ridge over the crown, cut along a line from the nape to the cheek and open in front of the face; every
// opening hemmed with a rolled rubber edge over a dark liner, a visor on side pivots
struct Jet {
  double ey, zb, yb, zf, yf, PV;
  Jet() { ey = eyeY(); zb = HC.z + HS.z; yb = ey - 0.105; zf = eyeZ() + 0.02; yf = ey - 0.075; double u; uv({0, ey, eyeZ()}, u, PV); }
  __attribute__((noinline)) static void uv(V3 p, double& u, double& v) { const V3 d = unit(p - HC); u = jatan2(d.x, -d.z); v = fasin(clampd(d.y, -1, 1)); }
  __attribute__((noinline)) static V3 P(double u, double v, double off) { const V3 d = dirOf(u, v); const double a = 1 / sq(p2(d.x / HS.x) + p2(d.y / HS.y) + p2(d.z / HS.z)) + 0.004 * gs(u, v - 1.25, 0.25, 0.25) + 0.006 * gs(ab(u) - PI, v + 0.1, 0.8, 0.4); return HC + d * (a + off); }
  static V3 normal(double u, double v) { const double e = 0.01; return unit(cross(P(u, v + e, 0) - P(u, v - e, 0), P(u + e, v, 0) - P(u - e, v, 0))); }
  bool below(V3 p) const { return p.y < yb + (yf - yb) * clampd((p.z - zb) / (zf - zb), 0, 1); }
  // a hole cut from a grid has a staircase edge: each is smoothed along itself, kept on the surface
  __attribute__((noinline)) static Loops hem(Pen& G, double off) { const Loops L = openEdges(G.m.ix.p + G.i0, G.m.ix.n - G.i0, G.nv()); for (int k = 0; k < L.n(); k++) { const int n = L.size(k); const i32* v = L.v.p + L.at[k]; V3 *p = anew<V3>(n), *q = anew<V3>(n); for (int j = 0; j < n; j++) p[j] = at3(G.P(v[j]));
      for (int it = 0; it < 24; it++) { for (int j = 0; j < n; j++) { double u, w; uv((p[(j + n - 1) % n] + p[(j + 1) % n]) * 0.25 + p[j] * 0.5, u, w); q[j] = P(u, w, off); } V3* t = p; p = q; q = t; } for (int j = 0; j < n; j++) put3(G.P(v[j]), p[j]); } return L; }
  template <class H> static void part(double off, H hole, int hex, int mat, double liner, double rim, int rimHex, int w = 128, int h = 96) {
    Vec<V3> edge; Vec<i32> at; at.push(0); { Piece G(B_HEAD, hex, mat); globe(G, [&](double u, double v) { return P(u, v, off); }, hole, w, h); const Loops L = hem(G, off); if (rim) for (int k = 0; k < L.n(); k++) { for (int j = L.at[k]; j < L.at[k + 1]; j++) edge.push(at3(G.P(L.v[j]))); at.push(edge.n); } G.end(); }
    if (liner) { Piece G(B_HEAD, 0x26272a, FABRIC); globe(G, [&](double u, double v) { return P(u, v, off - liner); }, hole, w, h); hem(G, off - liner); G.flip(); G.end(); }
    for (int k = 0; k + 1 < at.n; k++) { const int n = at[k + 1] - at[k]; V3* p = edge.p + at[k]; if (liner) for (int j = 0; j < n; j++) { const V3 d = p[j] - HC; p[j] = HC + d * (1 - liner / 2 / len(d)); } Piece G(B_HEAD, rimHex, RUBBER); tubeLoop(G, p, n, rim); G.end(); }
  }
  void build() const {
    const Spec& S = *Z; const double pv = PV, ua = 1.04, vc = PV - 0.04; part(0, [&](double u, double v) { return (p6(u / 0.98) + p6(hi(0, v - pv) / 0.2) < 1 && v > pv - 1.1) || below(P(u, v, 0)); }, S.helmet, PAINT, 0.012, 0.0075, 0x15161a);
    part(0.0015, [&](double u, double v) { return ab(u) > 0.35 && ab(u) < PI - 0.35 && ab(v) < 1.1 ? true : ab(P(u, v, 0).x - HC.x) > 0.012 || v < (fcos(u) > 0 ? pv + 0.32 : -0.15); }, S.helmet2, PAINT, 0, 0, 0, 192); // (a stripe over the crown and down the back)
    part(0.007, [&](double u, double v) { return p4(u / ua) + p4((v - vc) / 0.27) > 1; }, S.visor, GLASS, 0, 0.0025, 0x15161a);
    for (int e = 0; e < 2; e++) { const double u = (e ? 1 : -1) * (ua + 0.05), v = vc + 0.03; drum(B_HEAD, 0.014, 0.014, 0.007, 20, along(normal(u, v), P(u, v, 0.002)), 0x2a2c30, RUBBER); }
  }
};
// an oxygen mask: a rubber cup from the cheeks out past the nose, its seal, a valve, a hose to the chest, straps to the helmet
static void mask(const Jet& J) {
  const double fk = HR.y / 0.111, ey = eyeY(), ym = ey - 0.06 * fk, zN = frontAt(0, ey - 0.045 * fk), zC = frontAt(0.035 * fk, ym, 0.01), rz = zC - zN + 0.016; ball(B_HEAD, {0, ym, zC}, 0.04 * fk, 0.052 * fk, rz, 0x4c5047, PAINT, 32, 20, PI, PI);
  { V3 p[40]; for (int k = 0; k < 40; k++) { const double t = k / 40.0 * PI * 2; p[k] = {fcos(t) * 0.04 * fk, ym + fsin(t) * 0.052 * fk, zC + 0.002}; } Piece G(B_HEAD, 0x2a2c2e, RUBBER); tubeLoop(G, p, 40, 0.004); G.end(); }
  const V3 v = {0, ym - 0.012 * fk, zC - rz + 0.004}; drum(B_HEAD, 0.014, 0.016, 0.016, 20, moved(aboutX(PI / 2), {v.x, v.y, v.z - 0.004}), 0x2a2c2e, RUBBER); rod(B_HEAD, v + V3{0.004, -0.008, 0}, {0.05, HC.y - 0.2, HC.z - 0.1}, 0.012, 0.013, 0x2a2c2e, RUBBER);
  for (int e = 0; e < 2; e++) { const double sx = e ? 1 : -1; const V3 b = J.P(sx * 1.15, J.PV - 0.32, -0.004); rod(B_HEAD, {sx * 0.038 * fk, ym + 0.01, zC + 0.004}, b, 0.004, 0.004, 0x2a2c2e, RUBBER, 8); ball(B_HEAD, b, 0.011, 0.011, 0.011, 0x9aa0a6, METAL); }
}
static void boomMic(const Jet& J) { const double fk = HR.y / 0.111, ey = eyeY(); V3 m = {0.022 * fk, ey - 0.075 * fk, 0}; m.z = frontAt(m.x, m.y) - 0.012; rod(B_HEAD, J.P(1.25, J.PV - 0.38, -0.012 * 0.6), m, 0.004, 0.004, 0x15161a, RUBBER, 10); ball(B_HEAD, m, 0.008, 0.007, 0.009, 0x15161a, RUBBER); }
// a helmet model's part, its points through f, in the outfit's colour (hex) or its own (-1)
template <class T> static void model(const Part& p, int bone, int hex, int mat, T f) {
  Pen G(MT[mat]); for (int i = 0; i < p.nv; i++) G.v(f(at3(HM->pos + (p.v0 + i) * 3))); u32* o = G.m.ix.add(p.ni); for (int i = 0; i < p.ni; i++) o[i] = HM->ix[p.i0 + i]; G.face(); G.put(BN[bone]); float c[3]; put3(c, rgbOf(hex < 0 ? 0 : hex)); const int c0 = G.m.C.n; G.done(c, bone); if (hex < 0) for (int i = 0; i < p.nv; i++) { const u8* s = HM->col + (p.v0 + i) * 3; put3(G.m.C.p + c0 + i * 3, {linOf(s[0]), linOf(s[1]), linOf(s[2])}); }
}
// A road or motocross helmet model on this head, scaled evenly to the head's width plus the liner and the model's own (1 cm), its eye point on the measured eyes, moved forward if
// its visor or chin bar would touch the nose or chin
static void fullFace(int k) {
  if (!HM) return; const Spec& S = *Z; const V3 E = g3(HM->eye[k]), eye = {0, eyeY(), eyeZ()}, ch = chin(); const double w = 2 * HS.x + 0.01, nY = eye.y - 0.04; const V3 nose = {0, nY, frontAt(0, nY)}; double sh = 0; const Part *a = HM->part + HM->at[k], *b = HM->part + HM->at[k + 1];
  for (const Part* p = a; p < b; p++) if (p->role == R_VISOR || p->role == R_SHELL) { const V3 t = p->role == R_VISOR ? nose : ch; for (int i = 0; i < p->nv; i++) { const V3 q = (at3(HM->pos + (p->v0 + i) * 3) - E) * w + eye; if (!(ab(q.x) > 0.02) && ab(q.y - t.y) < 0.012 && q.z > t.z - 0.05) sh = hi(sh, q.z - (t.z - 0.015)); } } sh = lo(sh, 0.03);
  if (k) { const double y = eye.y - 0.072 * ((eye.y - ch.y) / 0.115); ball(B_HEAD, {0, y, frontAt(0, y) - 0.014}, 0.042, 0.032, 0.012, 0x161618, RUBBER, 24, 12); } // (the mouthpiece's dark foam behind an open-vented chin bar)
  for (const Part* p = a; p < b; p++) model(*p, B_HEAD, p->role == R_SHELL ? S.helmet : p->role == R_ACCENT ? S.helmet2 : p->role == R_VISOR ? S.visor : -1, p->mat, [&](V3 q) { q = (q - E) * w + eye; q.z -= sh; return q; });
}
// The space helmet model, level at the neck whatever the torso's lean, seated by its neck ring on a collar flaring from round the neck; grown until the head looking ahead is 1.5 cm inside it
static void spaceHelmet(const Bubble& bf) {
  if (!HM) return; const Spec& S = *Z; const Fr& F = BN[B_SPINE]; const V3 Y = unturn(F, {0, 1, 0}), zr = unturn(F, {0, 0, 1}), Zz = unit(zr - Y * dot(zr, Y)); const Fr M = {unit(cross(Y, Zz)), Y, Zz, bf.Rc};
  const V3 n = g3(HM->ringN), bot = g3(HM->ringC), c = cross(n, {0, 1, 0}); const double l = sq(dot(c, c) + p2(n.y + 1)), q[4] = {c.x / l, c.y / l, c.z / l, (n.y + 1) / l}; const Fr R = frameOf(q, {0, 0, 0}); Fr L = aboutX(-0.08); L.t = BN[B_HEAD].t; L = of(inv(M), of(inv(F), L)); // (the head as it sits, in the level frame)
  V3* h = anew<V3>(hp.n); Span X, W; for (int i = 0; i < hp.n; i++) { h[i] = go(L, hp[i]); X.add(h[i].x); W.add(h[i].z); } const double ry = -0.03; auto place = [&](double s) { const V3 o = turn(R, bot * -1) * s; return V3{X.mid() - o.x, ry, W.mid() - o.z}; };
  double sc = (bf.rr + 0.01) / HM->ringR; for (int it = 0; it < 30; it++) { const V3 m = turn(R, bot * -1) * sc + place(sc); const double r = 0.43 * sc - 0.015; bool in = true; for (int i = 0; i < hp.n && in; i++) { const V3 d = h[i] - m; in = (h[i].y <= m.y && h[i].y >= ry ? hyp2(d.x, d.z) : len(d)) < r; } if (in) break; sc *= 1.02; }
  const double Rr = HM->ringR * sc; const V3 pl = place(sc); { const double p[4][2] = {{bf.nr + S.bulk * 0.9, -0.075}, {bf.nr + S.bulk + 0.02, -0.055}, {Rr * 0.92, -0.036}, {Rr - 0.003, -0.03}}; Piece G(B_SPINE, S.suit, FABRIC); lathe(G, p, 4, 64); G.put(to({pl.x, 0, pl.z})); G.put(M); G.end(); }
  auto f = [&](V3 v) { return go(M, turn(R, v - bot) * sc + pl); }; for (const Part *p = HM->part + HM->at[2], *e = HM->part + HM->at[3]; p < e; p++) if (p->role == R_VISOR) { model(*p, B_SPINE, 0x6a5220, GOLD, f); model(*p, B_SPINE, 0xd9a83a, TINT, f); } else model(*p, B_SPINE, -1, p->mat, f); // (the gold sun visor: a gold film and gold reflections)
}
// A glasses arm from its hinge along the side of the head, over the top of the ear where it meets the skull and down behind it. The ear: where the side of the head stands out from the temple by more than 8 mm
ONCE void earArm(V3 hinge, double sx, double rad, int hex, int mat) {
  Vec<V3> p; for (int i = 0; i < hp.n; i++) if ((hp[i].x - HC.x) * sx > 0.03) p.push(hp[i]); V3* row = anew<V3>(p.n + 1); int nr = 0; auto level = [&](double y, double w) { nr = 0; for (int i = 0; i < p.n; i++) if (ab(p[i].y - y) < w) row[nr++] = p[i]; }; auto side = [&](double z, double w) { double m = -INF; for (int i = 0; i < nr; i++) if (ab(row[i].z - z) < w) m = hi(m, (row[i].x - HC.x) * sx); return m; };
  double top = -INF, bk = -INF; Vec<V3> ear; for (double y = hinge.y - 0.07; y <= hinge.y + 0.015; y += 0.003) { level(y, 0.007); const double t = side(hinge.z + 0.05, 0.007); if (t == -INF) continue; for (double z = hinge.z + 0.06; z <= hinge.z + 0.16; z += 0.004) { const double l = side(z, 0.007); if (l > -INF && l - t > 0.008) { ear.push({0, y, z}); top = hi(top, y); } } }
  for (int i = 0; i < ear.n; i++) if (ear[i].y > top - 0.012) bk = hi(bk, ear[i].z); if (top == -INF) { top = hinge.y; bk = hinge.z + 0.11; } const double armY = top - 0.003, end = bk + 0.006; Vec<V3> path; path.push(hinge); auto on = [&](double y, double z) { level(y, 0.013); const double l = side(z, 0.013); path.push({HC.x + sx * ((l > -INF ? l : HR.x) + 0.0035), y, z}); };
  for (double z = hinge.z + 0.012; z <= end; z += 0.01) on(hinge.y + (armY - hinge.y) * clampd((z - hinge.z) / (0.5 * (end - hinge.z)), 0, 1), z); for (double d = 0.008; d <= 0.032; d += 0.008) on(armY - d, end + 0.004 * (d / 0.032));
  for (int it = 0; it < 3; it++) for (int k = 1; k < path.n - 1; k++) { const double keep = (path[k].x - HC.x) * sx; path[k] = lerp(path[k], (path[k - 1] + path[k + 1]) * 0.5, 0.6); if ((path[k].x - HC.x) * sx < keep) path[k].x = HC.x + sx * keep; } // (the sampled surface is noisy: smoothed, kept clear of the skin)
  Piece G(B_HEAD, hex, mat); tube(G, path.p, path.n, false, 48, rad, 8); G.end();
}
static void glasses(bool bold) {
  if (nEyes != 2) return; const double k = bold ? 1.2 : 1; const int fr = bold ? 0x15161a : 0xb9a77a, m = bold ? RUBBER : METAL;
  for (int j = 0; j < 2; j++) { const Eye& e = eyes[j]; const double r = e.r, sx = e.c.x < HC.x ? -1 : 1; const V3 l = e.c + V3{0, -r * 0.15, -r * 1.75}; ball(B_HEAD, l, r * 1.6 * k, r * 1.25 * k, r * 0.3, 0x0b0d10, GLASS, 32, 16); { Piece G(B_HEAD, fr, m); torus(G, 1, 0.07, 8, 40, PI * 2); G.scale(r * 1.65 * k, r * 1.3 * k, r); G.put(to({l.x, l.y, l.z - r * 0.05})); G.end(); } earArm(l + V3{sx * r * 1.6 * k, r * 0.3, 0}, sx, 0.0022 * k, fr, m); }
  V3 a[2]; for (int j = 0; j < 2; j++) a[j] = eyes[j].c + V3{0, eyes[j].r * 0.55, -eyes[j].r * 1.8}; rod(B_HEAD, a[0], a[1], 0.0022 * k, 0.0022 * k, fr, m);
}
// A baseball cap: the crown grown from the scalp above the cap line, a button on its top, the brim grown from the crown's own front edge, longest at the front, tipped down more towards the sides
static void cap() {
  const Spec& S = *Z; Shell* R = scalp([](double u) { return ab(u) < 0.9 ? 0.3 : 0.3 - 0.2 * lo(1, (ab(u) - 0.9) / 0.9); }, 0.022, S.cap, FABRIC, 1.1, 0); if (!R || !R->nv) return; const Fr& H = BN[B_HEAD]; const int nv = R->nv; V3* q = anew<V3>(nv); V3 top = {0, -INF, 0}; for (int v = 0; v < nv; v++) { q[v] = back(H, at3(R->Q + v * 3)); if (q[v].y > top.y) top = q[v]; }
  ball(B_HEAD, top + V3{0, 0.002, 0}, 0.01, 0.006, 0.01, S.cap, FABRIC); struct At { double u; V3 p; }; const double UM = 1.15; const int NS = 48, NL = 8; Vec<At> e; u8* seen = azero<u8>(nv); for (int i = 0; i < R->no; i++) { const u32 v = R->open[i]; if (seen[v]) continue; seen[v] = 1; const double u = azOf(q[v]); if (ab(u) < UM + 0.15) e.push({u, q[v]}); } if (e.n <= 8) return; msort(e.p, e.n, [](const At& a, const At& b) { return a.u < b.u; });
  V3 rim[NS + 1], t[NS + 1]; for (int k = 0; k <= NS; k++) { const double u = -UM + (2 * UM * k) / NS; int j = 0; while (j < e.n && e[j].u < u) j++; if (j <= 0) j = 1; if (j >= e.n) j = e.n - 1; const double w = e[j].u - e[j - 1].u; rim[k] = lerp(e[j - 1].p, e[j].p, clampd((u - e[j - 1].u) / (w == 0 ? 1 : w), 0, 1)); }
  for (int it = 0; it < 4; it++) { memcpy(t, rim, sizeof t); for (int k = 1; k < NS; k++) rim[k] = t[k] * 0.5 + t[k - 1] * 0.25 + t[k + 1] * 0.25; } // (the mesh's edge is jagged)
  Piece G(B_HEAD, S.cap, FABRIC); for (int s = 0; s < 2; s++) for (int k = 0; k <= NS; k++) { const double w = (-UM + (2 * UM * k) / NS) / UM, tip = 0.16 + 0.35 * w * w, L = 0.075 * fpow(hi(0, 1 - w * w), 0.55); const V3 d = unit(lerp(unit({rim[k].x - HC.x, 0, rim[k].z - HC.z}), {0, 0, -1}, 0.45)); for (int j = 0; j <= NL; j++) { const double l = L * ((double)j / NL); V3 p = rim[k] + d * (l * fcos(tip)); p.y += -l * fsin(tip) + (s ? 1 : -1) * 0.006 / 2 * (j ? 1 : 0.6); G.v(p); } }
  auto at = [&](int s, int k, int j) { return (s * (NS + 1) + k) * (NL + 1) + j; }; for (int k = 0; k < NS; k++) { for (int j = 0; j < NL; j++) { G.quad(at(1, k, j), at(1, k + 1, j), at(1, k + 1, j + 1), at(1, k, j + 1)); G.tri(at(0, k, j), at(0, k + 1, j + 1), at(0, k + 1, j)); G.tri(at(0, k, j), at(0, k, j + 1), at(0, k + 1, j + 1)); } } for (int k = 0; k < NS; k++) G.quad(at(1, k, NL), at(1, k + 1, NL), at(0, k + 1, NL), at(0, k, NL));
  G.face(); if (G.N(at(1, NS / 2, NL / 2))[1] < 0) G.flip(); G.end();
}
static void headset() {
  const Spec& S = *Z; const double y = HC.y, z = HC.z + 0.012; ring(B_HEAD, 0.1, 0.008, PI, 32, 6, to({0, y + 0.008, z}), S.cups, RUBBER); for (int e = 0; e < 2; e++) { const double sx = e ? 1 : -1; drum(B_HEAD, 0.038, 0.041, 0.034, 28, moved(aboutZ(PI / 2), {sx * 0.1, y, z}), S.cups, RUBBER); ring(B_HEAD, 0.03, 0.01, PI * 2, 24, 8, moved(aboutY(PI / 2), {sx * 0.086, y, z}), 0x15161a, RUBBER); }
  rod(B_HEAD, {-0.1, y - 0.02, HC.z - 0.005}, {-0.035, y - 0.052, HC.z - 0.098}, 0.004, 0.005, 0x15161a, RUBBER); ball(B_HEAD, {-0.032, y - 0.054, HC.z - 0.1}, 0.009, 0.008, 0.01, 0x15161a, RUBBER);
}
static void flyingCap() { // (leather, goggles pushed up on it)
  { Piece G(B_HEAD, 0x5a3a22, RUBBER); globe(G, [](double u, double v) { const V3 d = dirOf(u, v); const double r = 0.002 * fsin(v * 30); return V3{HC.x + d.x * (HR.x + 0.01 + r), HC.y + d.y * (HR.y + 0.008 + r), HC.z + d.z * (HR.z + 0.01 + r)}; }, [](double u, double v) { return (ab(u) < 0.95 && v < 0.36 && v > -0.6) || v < -0.6; }, 48, 32); G.end(); }
  for (int e = 0; e < 2; e++) { const double x = e ? 0.035 : -0.035; ring(B_HEAD, 0.026, 0.007, PI * 2, 24, 6, moved(aboutX(-0.6), {x, HC.y + 0.078, HC.z - 0.078}), 0x9aa0a6, METAL); ball(B_HEAD, {x, HC.y + 0.078, HC.z - 0.082}, 0.022, 0.022, 0.006, 0x6f8fa0, GLASS); } rod(B_HEAD, {-0.06, HC.y + 0.083, HC.z - 0.05}, {0.06, HC.y + 0.083, HC.z - 0.05}, 0.007, 0.007, 0x3a2618, RUBBER);
}

// ---- the controls. The F-16's side-stick and throttle grips are after the real ones' switches: trim hat, weapon release, target and display hats, trigger; antenna wheel, range knob, comms hat, cursor, speed brake, dogfight slide; the slot's detents
static void f16Grips() {
  const Spec& S = *Z; const double L = S.stickLen, T = S.thrLen; const int grey = 0x3a3d42, lt = 0x6b7077, red = 0xc8102e, blk = 0x15161a; auto knob = [](int b, double r, double h, V3 c, bool across, int hex, int g = AUTO) { drum(b, r, r, h, 8, moved(across ? aboutZ(PI / 2) : HERE, c), hex, g); };
  ball(B_CTLA, {0, L + 0.032, -0.014}, 0.024, 0.024, 0.033, blk, AUTO, 16, 10); knob(B_CTLA, 0.007, 0.008, {0, L + 0.058, -0.004}, false, grey); ball(B_CTLA, {0, L + 0.063, -0.004}, 0.004, 0.003, 0.004, lt, GLOSS, 10, 6); ball(B_CTLA, {-0.01, L + 0.05, -0.03}, 0.007, 0.005, 0.007, red, GLOSS, 10, 6);
  knob(B_CTLA, 0.005, 0.008, {-0.024, L + 0.036, -0.008}, true, grey, GLOSS); knob(B_CTLA, 0.005, 0.008, {-0.022, L + 0.018, -0.016}, true, grey, GLOSS); { Piece G(B_CTLA, grey, GLOSS); const V3 a = {0, L + 0.012, -0.036}, b = {0, L - 0.018, -0.03}; capsule(G, len(b - a), 0.0045, 0.004, 6, 2); G.put(along(b - a, a)); G.end(); } knob(B_CTLA, 0.026, 0.008, {0, 0.035, 0}, false, 0x9aa0a6, GLOSS);
  ball(B_CTLB, {0, T + 0.012, -0.034}, 0.022, 0.024, 0.026, blk, AUTO, 16, 10); knob(B_CTLB, 0.009, 0.006, {0, T + 0.03, -0.052}, true, lt, GLOSS); knob(B_CTLB, 0.006, 0.008, {0.006, T + 0.036, -0.03}, false, grey); block(B_CTLB, 0.009, 0.009, 0.009, {0.018, T + 0.028, -0.004}, lt, GLOSS); knob(B_CTLB, 0.007, 0.006, {0.028, T + 0.006, -0.012}, true, grey);
  block(B_CTLB, 0.006, 0.01, 0.016, {0.03, T - 0.014, 0.004}, lt, GLOSS); block(B_CTLB, 0.006, 0.008, 0.014, {-0.029, T + 0.014, -0.02}, lt, GLOSS); const V3 q = g3(S.thrBase) + V3{0, 0.011, -0.02}; block(B_CTLC, 0.024, 0.002, 0.3, q, 0x0b0c0d); const double dz[4] = {-0.12, -0.05, 0.04, 0.12}; for (int k = 0; k < 4; k++) block(B_CTLC, k < 3 ? 0.05 : 0.03, 0.002, 0.004, q + V3{0, 0, dz[k]}, 0xd9dcd6); block(B_CTLC, 0.01, 0.02, 0.05, q + V3{0.042, 0.008, 0.1}, lt, GLOSS);
}
static void controls() {
  const Spec& S = *Z; const int blk = 0x15161a, metal = 0x6b7077, ctl = (int)S.ctl; const V3 O = {0, 0, 0};
  if (ctl == C_STICK || ctl == C_CYCLIC) {
    pill(B_CTLA, 0.06, 0.05, 0.035, 10, -0.02, blk); pill(B_CTLA, S.stickLen - 0.06, 0.013, 0.013, 6, 0, metal, GLOSS); pill(B_CTLA, 0.1, 0.022, 0.026, 8, S.stickLen - 0.06, blk); if (!S.f16) ball(B_CTLA, {0, S.stickLen + 0.04, -0.012}, 0.008, 0.008, 0.008, 0xc8102e, GLOSS);
    if (ctl == C_STICK) { block(B_CTLC, 0.1, 0.06, 0.34, g3(S.thrBase) + V3{0, -0.02, -0.02}, 0x2b2d31); pill(B_CTLB, S.thrLen, 0.01, 0.01, 6, 0, metal, GLOSS); ball(B_CTLB, {0, S.thrLen, 0}, 0.026, 0.03, 0.04, blk); if (S.f16) f16Grips(); }
    else { pill(B_CTLB, S.collLen, 0.016, 0.016, 6, 0, metal, GLOSS); pill(B_CTLB, 0.12, 0.024, 0.024, 8, S.collLen - 0.1, blk); }
  } else if (ctl == C_YOKE) { pill(B_CTLA, S.colLen, 0.035, 0.03, 8, 0, 0x3a3d42); const double r = S.yokeR; rod(B_CTLB, {-r, 0, 0}, {r, 0, 0}, 0.018, 0.018, blk, AUTO, 6); for (int e = 0; e < 2; e++) { const double sx = e ? 1 : -1; rod(B_CTLB, {sx * r, -0.02, 0}, {sx * r * 1.05, 0.08, 0}, 0.022, 0.022, blk, AUTO, 8); } block(B_CTLB, 0.08, 0.05, 0.04, {0, 0, 0.01}, 0x3a3d42); }
  else if (ctl == C_WHEEL) { const double r = S.wheelR; ring(B_CTLA, r, 0.017, PI * 2, 72, 16, HERE, blk); for (int k = 0; k < S.nSpokes; k++) rod(B_CTLA, O, {fcos(S.spokes[k]) * r, fsin(S.spokes[k]) * r, 0}, 0.012, 0.012, 0x8a8f96, GLOSS, 6); drum(B_CTLA, 0.045, 0.05, 0.04, 14, aboutX(PI / 2), 0x2b2d31); ball(B_CTLA, {0, r, 0}, 0.02, 0.012, 0.02, 0xe8601c);
    if (S.qr) { drum(B_CTLA, 0.032, 0.032, 0.05, 14, moved(aboutX(PI / 2), {0, 0, -0.045}), 0x9aa0a6, METAL); ring(B_CTLA, 0.034, 0.007, PI * 2, 18, 6, to({0, 0, -0.035}), 0x1d6fd1, METAL); } // (a race car's quick-release hub)
    rod(B_CTLA, {0, 0, -0.02}, {0, 0, -(0.42 + S.colOut / fcos(S.colTilt))}, 0.025, 0.03, 0x2b2d31, AUTO, 8); } // (the column, as deep into the dash as before the wheel came towards the driver)
  if (S.floor) return; for (int e = 0; e < 2; e++) { const int i = e ? B_PEDL : B_PEDR; block(i, 0.085, 0.16, 0.018, {0, 0.07, 0}, ctl == C_WHEEL && !e ? 0x9aa0a6 : 0x2b2d31); rod(i, {0, 0, 0.02}, {0, 0.14, 0.1}, 0.01, 0.01, 0x2b2d31, AUTO, 5); }
  if (S.toeBrakes) for (int e = 0; e < 2; e++) { const int i = e ? B_PEDL : B_PEDR; rod(i, {0, -0.015, -0.02}, {0, 0.13, -0.02}, 0.011, 0.011, 0x8b9097, GLOSS, 6); rod(i, {-0.055, -0.015, -0.02}, {0.055, -0.015, -0.02}, 0.012, 0.012, 0x2b2d31, AUTO, 6); rod(i, {0, 0.12, -0.035}, {0, 0, -0.17}, 0.014, 0.012, 0x15161a, AUTO, 8); rod(i, {0, 0.125, -0.025}, {0, 0.105, -0.06}, 0.005, 0.005, 0xc9ccd1, GLOSS, 5); for (int k = 0; k < 4; k++) block(i, 0.08, 0.008, 0.006, {0, 0.03 + k * 0.032, 0.011}, 0x15161a); }
}

static void figure() {
  const Spec& S = *Z; for (int k = 0; k < 18; k++) BN[k] = frameOf(S.q + k * 4, g3(S.p + k * 3)); for (int k = 0; k < NMAT; k++) MT[k] = {}; hp = {}; nEyes = 0; for (int k = 0; k < 2; k++) FT[k] = {};
  if (D.n) { // (no body: the people's mesh didn't load; the seat still has its controls)
    HC = g3(S.hc); HR = g3(S.hr); HS = HR + V3{0.022, 0.028, 0.024}; /* (the liner and shell: a helmet longer than wide, its own size for every head) */ normals(D.pos, D.n, D.ix, D.ni, D.nrm); for (int i = 0; i < D.n; i++) if (SG[i] == S_HEAD && !EY[i]) hp.push(back(BN[B_HEAD], bp(i)));
    garments(); skin(); if (S.harness) harness(); if (S.hump) hump(); if (S.vest >= 0) { Jacket J; J.build(S.vest); } Bubble bf; if (S.bulk) { bf = bubble(); spaceSuit(bf); }
    for (int k = 0; k < GL.n; k++) { const Garment& g = GL[k]; if (!S.bulk || g.shoe) grow(g.F, g.nf, g.hex, g.mat, g.off, g.hem, 0, true, g.skinHem); } if (S.shirt) tieAndEpaulettes(); if (!S.bulk) for (int sd = 0; sd < 2; sd++) shoe(sd, S.bigBoots ? 0.26 : S.tee ? 0 : 0.09);
    const int h = (int)S.head; if (h) face(h == H_SPACE || h == H_HEADSET || h == H_BARE || h == H_CAP);
    if (h == H_SPACE) spaceHelmet(bf); else if (h == H_ROAD || h == H_MX) fullFace(h - H_ROAD); else if (h == H_JET) { const Jet J; J.build(); if (S.mask) mask(J); if (S.mic) boomMic(J); } else if (h == H_HEADSET) headset(); else if (h == H_CAP) { cap(); glasses(true); } else if (h == H_LEATHER) flyingCap(); if ((h == H_HEADSET || h == H_BARE) && S.glasses) glasses(false);
  }
  controls();
}
}

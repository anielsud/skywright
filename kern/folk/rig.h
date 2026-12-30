// The people in the seats (and on foot): one figure's posture, worked out from the vehicle's seat, controls and what is round
// them, then its bones each frame as it flies, rides or walks. The page's side is src/crew.js; what the figure looks like is
// body.h, cloth.h and outfit.h. Rig space: the seat point at the origin, forward -Z, up +Y, metres at the figure's own scale.
//   Person   a body as measured from the people's mesh (body.h), and its torso's skin, bent as the spine is
//   Set      what a seat asks: its controls, its surfaces, the clothes' thickness, a ride's grips and pegs
//   Obs      what is round the seat (kern/build/seats.h roundSeat): the body, held as spheres, keeps clear of it
//   Rig      the figure: configure (a posture v), pose (the bones), cost (how good that is to sit in), solve
// A posture is found by coordinate descent from several starts. Each try sits the body in the seat and finds the most
// comfortable way for each arm to hold its grip: how far the hand rolls round the bar and the elbow swings (Arm::score).
#pragma once
namespace game { namespace crew {
enum { C_NONE, C_STICK, C_CYCLIC, C_YOKE, C_WHEEL, C_BARS };
enum { B_CTLA = 11, B_CTLB = 12 };
enum { LEAN_, FLEX, PROT, SLIDE, SHIN_, SPLAY, COLZ, COLY, PEDZ, PEDY, SEATZ, SEATY, HZ, FWD, KOUT, HY, NV };
enum { G_HEAD = 1, G_TORSO = 2, G_ARMS = 4, G_HANDS = 8, G_LEGS = 16, G_FEET = 32, G_ALL = 63 };
static inline bool has(double x) { return x == x; } // (NaN: not given)
static inline double p2(double x) { return x * x; }
static inline double wrapA(double a) { return a - 2 * PI * __builtin_nearbyint(a / (2 * PI)); }
static inline double pw(double x, double y) { return y == 0 ? 1 : fpow(x, y); }
static inline double r3(double x) { return jround(x * 1000) / 1000; }
static inline V3 lerp(V3 a, V3 b, double t) { return {a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t}; }
static inline double span(V3 a, V3 b) { return len(a - b); }
static Qt euler(double x, double y, double z, bool yxz = false) {
  const double c1 = fcos(x / 2), c2 = fcos(y / 2), c3 = fcos(z / 2), s1 = fsin(x / 2), s2 = fsin(y / 2), s3 = fsin(z / 2), k = yxz ? -1 : 1;
  return {s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + k * s1 * s2 * c3, c1 * c2 * c3 - k * s1 * s2 * s3};
}
static const Qt NOTURN = {0, 0, 0, 1};
struct M34 { double m[12]; V3 at(V3 p) const { return {m[0] * p.x + m[1] * p.y + m[2] * p.z + m[3], m[4] * p.x + m[5] * p.y + m[6] * p.z + m[7], m[8] * p.x + m[9] * p.y + m[10] * p.z + m[11]}; } };
static M34 times(const M34& a, const M34& b) { M34 o; for (int i = 0; i < 3; i++) for (int j = 0; j < 4; j++) o.m[i * 4 + j] = a.m[i * 4] * b.m[j] + a.m[i * 4 + 1] * b.m[4 + j] + a.m[i * 4 + 2] * b.m[8 + j] + (j == 3 ? a.m[i * 4 + 3] : 0); return o; }

// ---- a body
struct Dim { double lean, spine, shW, shUp, shZ, upper, fore, hipW, thigh, shin, ankleH, thighTop; };
struct Hand { double gx, gy, palm, thumb; Qt rest; double twist0; }; // (rest: the upper arm in the spine's frame, turned back)
struct Limb { double r, ox, oz; };
struct Measure { double real; Dim D; Hand H[2]; V3 headC, headR; Limb L[4]; double toe, heel, sole, foot; M34 Ls; V3 neck, sh[2]; double neckB, shB[2]; }; // (0 right, 1 left; L: upper arm, forearm, thigh, shin)
struct SBone { double par, kind, x, y, z, side; }; // (kind 1: a vertebra, bends with flex; 2: a collarbone, swings with prot)
struct Bent { double flex = NAN_, prot = 0; V3 neck, sh[2]; V3* pts = 0; static constexpr double NAN_ = __builtin_nan(""); };
struct Person {
  Measure m; int nHip, nSp, nB; V3 *hip, *sp; i32* spB; SBone* B; Bent kept[4]; int turn;
  // the torso bent (flex over four vertebrae, the shoulders forward by prot), the last few kept: a solve asks for the same ones again while it tries the rest
  const Bent& bent(double flex, double prot) {
    for (Bent& k : kept) if (k.flex == flex && k.prot == prot) return k; Bent& k = kept[turn++ & 3]; k.flex = flex; k.prot = prot; if (!k.pts) k.pts = (V3*)halloc((nSp + 1) * sizeof(V3));
    M34 W[256]; for (int i = 0; i < nB; i++) { const SBone& b = B[i]; const M34 up = b.par >= 0 ? W[(int)b.par] : M34{{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0}}; if (!b.kind) { W[i] = up; continue; }
      const double a = b.kind == 1 ? -flex / 4 : prot * b.side, c = fcos(a), s = fsin(a); M34 L; if (b.kind == 1) L = {{1, 0, 0, 0, 0, c, -s, b.y - (c * b.y - s * b.z), 0, s, c, b.z - (s * b.y + c * b.z)}}; else L = {{c, 0, s, b.x - (c * b.x + s * b.z), 0, 1, 0, 0, -s, 0, c, b.z - (c * b.z - s * b.x)}};
      W[i] = times(up, L); }
    for (int i = 0; i < nB; i++) W[i] = times(m.Ls, W[i]);
    for (int i = 0; i < nSp; i++) k.pts[i] = spB[i] < 0 ? m.Ls.at(sp[i]) : W[spB[i]].at(sp[i]);
    k.neck = W[(int)m.neckB].at(m.neck); for (int s = 0; s < 2; s++) k.sh[s] = W[(int)m.shB[s]].at(m.sh[s]); return k;
  }
};

// ---- what a seat asks
#define CREWSET(X) X(ctl) X(stand) X(eye) X(bulk) X(vest) X(light) X(shorts) X(hump) X(bigBoots) X(helm) X(gloveT) F3(X, stick) X(stickLen) X(hasThr) F3(X, thr) X(thrLen) F3(X, coll) X(collLen) F3(X, base) X(colLen) X(yokeR) \
  F3(X, col) X(wheelR) X(tilt) X(nSpoke) X(sp0) X(sp1) X(sp2) X(sp3) X(sp4) X(sp5) X(sp6) X(sp7) X(pedZ) X(pedY) X(a0) X(b0) X(a1) X(b1) X(a2) X(b2) X(a3) X(b3) F3(X, peg0) F3(X, peg1) X(groundY) \
  X(seat) X(panTop) X(backTop) X(backZ) X(seatTilt) X(floor) X(pedals) F3(X, o) X(os) F3(X, oq) X(oqw) X(ride) X(attack) X(grip) X(rideLean) X(hz0) X(hip) X(knee) X(hasGrips) F3(X, gripL) F3(X, gripR)
struct Set { CREWSET(D_) }; static const char SETNAMES[] = CREWSET(S_);
#define V_(n) (V3{s.n##x, s.n##y, s.n##z})
enum { O_PLANE, O_BOX, O_CAP, O_WELL, O_TUBE };
struct Obs { int k, parts; double margin; union { struct { V3 n; double d; } pl; struct { V3 c, h, ax[3]; } bx; struct { V3 a, b; double r; } cap; struct { double nr, np, y0, y1, cx, cz; const double *ring, *bx, *bz; mutable int k; } w; struct { double n, ex, ey, walls, wBelow, top; const double* row; } t; }; Obs() {} };
struct Sect { double z, hw, top, bot, n, cx; }; struct Loft { const Sect* s; int n; };

struct Slice { double w, h, yc, n, wb; };
static bool sliceAt(const Obs& o, double z, Slice& S) { // (a tube's cross-section at z; false outside its rows)
  const double* R = o.t.row; const int n = (int)o.t.n; if (z < R[0] || z > R[(n - 1) * 6]) return false; int l = 0, h = n - 1; while (h - l > 1) { const int m = (l + h) >> 1; if (R[m * 6] < z) l = m; else h = m; }
  const double *a = R + l * 6, *b = R + h * 6, d = b[0] - a[0], t = (z - a[0]) / (d ? d : 1); auto f = [&](int k) { const double x = has(a[k]) ? a[k] : 0; return x + ((has(b[k]) ? b[k] : 0) - x) * t; };
  S = {f(1), f(2), f(3), has(a[4]) ? f(4) : a[4], has(a[5]) ? f(5) : a[5]}; return true;
}
// how far (x, y) is inside a section (negative: outside), to first order
static double inSlice(const Obs& o, const Slice& S, double x, double y) {
  if (y > o.t.top) return INF; double w = S.w, yy = y - S.yc; const double h = S.h, ex = has(S.n) ? S.n : o.t.ex, ey = has(S.n) ? S.n : o.t.ey;
  if (yy < 0) { if (o.t.walls) { yy = 0; w = has(S.wb) ? S.wb : w * o.t.wBelow; } else yy = -yy; } if (w < 1e-4 || h < 1e-4) return -hyp2(x, yy);
  const double ax = ab(x) / w, ay = yy / h, lim = lo(w, h); if (ex == 2 && ey == 2) { const double G = hyp2(ax, ay); return G < 1e-6 ? lim : lo(lim, (1 - G) / hi(hyp2(ax / w, ay / h) / G, 1e-6)); }
  const double F = pw(ax, ex) + pw(ay, ey), m = (ex + ey) / 2; if (F < 1e-12) return lim;
  const double k = fpow(F, 1 / m - 1) / m, gx = k * ex * pw(ax, ex - 1) / w, gy = k * ey * pw(ay, ey - 1) / h, root = fpow(F, 1 / m); return lo(lim, (1 - root) / hi(hyp2(gx, gy), 1e-6));
}
static double inWell(const Obs& o, V3 c, double r) { // (a ring's lines near the point's bearing: the wall it is nearest is among them)
  if (c.y > o.w.y1 || c.y < o.w.y0) return INF; const int n = (int)o.w.np, m = (int)o.w.nr; const double* R = o.w.ring; auto at = [&](int j, int k) { return R + (j * n + k) * 3; };
  const double qx = c.x - o.w.cx, qz = c.z - o.w.cz; auto along = [&](int k) { return o.w.bx[k] * qx + o.w.bz[k] * qz; }; int k0 = o.w.k; double best = along(k0);
  for (int dir = 1; dir >= -1; dir -= 2) for (;;) { const int k = k0 + dir < 0 ? n - 1 : k0 + dir == n ? 0 : k0 + dir; const double d = along(k); if (!(d > best)) break; best = d; k0 = k; } o.w.k = k0; /* (the ring goes round its middle: uphill from where the last sphere was) */
  const int W = n >> 1 < 4 ? n >> 1 : 4; double px = 0, pz = 0, d2 = INF; bool in = true;
  for (int i = -W; i <= W; i++) {
    const int k = (k0 + i + n) % n; double x = at(0, k)[0], z = at(0, k)[2]; if (c.y < at(0, k)[1]) for (int j = 1; j < m; j++) { const double *a = at(j - 1, k), *b = at(j, k); if (c.y >= b[1] || j == m - 1) { const double e = a[1] - b[1], t = clampd((a[1] - c.y) / (e ? e : 1), 0, 1); x = a[0] + (b[0] - a[0]) * t; z = a[2] + (b[2] - a[2]) * t; break; } }
    if (i > -W) { const double ex = x - px, ez = z - pz, l = ex * ex + ez * ez, t = clampd(((c.x - px) * ex + (c.z - pz) * ez) / (l ? l : 1), 0, 1), dx = c.x - px - ex * t, dz = c.z - pz - ez * t, dd = dx * dx + dz * dz;
      if (dd < d2) { d2 = dd; in = (ex * (c.z - pz) - ez * (c.x - px)) * (ex * (o.w.cz - pz) - ez * (o.w.cx - px)) >= 0; } }
    px = x; pz = z;
  }
  return (in ? 1 : -1) * sq(d2) - r;
}
static const double SLICES[5] = {0, -0.5, 0.5, -1, 1}, SLICES3[3] = {0, -1, 1};
// the gap between a sphere (part space) and an obstacle (negative: how deep it is in)
static double gapTo(const Obs& o, V3 c, double r, bool coarse = false) {
  switch (o.k) {
    case O_PLANE: return dot(o.pl.n, c) - o.pl.d - r;
    case O_BOX: { const V3 v = c - o.bx.c; const double h[3] = {o.bx.h.x, o.bx.h.y, o.bx.h.z}; double out = 0, in = -INF; for (int i = 0; i < 3; i++) { const double q = ab(dot(v, o.bx.ax[i])) - h[i]; if (q > 0) out += q * q; in = hi(in, q); } return (out > 0 ? sq(out) : in) - r; }
    case O_CAP: { const V3 d = o.cap.b - o.cap.a, v = c - o.cap.a; const double L = dot(d, d), t = clampd(dot(v, d) / (L ? L : 1), 0, 1); return len(v - d * t) - o.cap.r - r; }
    case O_WELL: return inWell(o, c, r);
    default: { double best = INF; const double* L = coarse ? SLICES3 : SLICES; Slice S; for (int i = 0; i < (coarse ? 3 : 5); i++) if (sliceAt(o, c.z + L[i] * r, S)) best = lo(best, inSlice(o, S, c.x, c.y) - r * sq(1 - L[i] * L[i])); return best; }
  }
}

// ---- a ride's bodywork, as lofts along z
struct Cut { double hw, top, bot, n, cx; };
static bool cutAt(const Loft& L, double z, Cut& c) { const Sect* s = L.s; const int n = L.n; if (!n || z < s[0].z || z > s[n - 1].z) return false; int i = 0; while (i < n - 2 && z > s[i + 1].z) i++; const Sect &a = s[i], &b = n > 1 ? s[i + 1] : a; const double t = b.z > a.z ? (z - a.z) / (b.z - a.z) : 0; c = {mix(a.hw, b.hw, t), mix(a.top, b.top, t), mix(a.bot, b.bot, t), mix(a.n, b.n, t), mix(a.cx, b.cx, t)}; return true; }
static double depthIn(const Loft& L, V3 p, double r) { Cut s; if (!cutAt(L, p.z, s)) return 0; const double hw = s.hw + r, hh = (s.top - s.bot) / 2 + r, mid = (s.top + s.bot) / 2, qx = ab(p.x - s.cx) / hw, qy = ab(p.y - mid) / hh; if (qx >= 1 || qy >= 1) return 0; const double m = fpow(pw(qx, s.n) + pw(qy, s.n), 1 / s.n); return m < 1 ? (1 - m) * lo(hw, hh) : 0; }
static bool gapBeside(const Loft& L, V3 p, double r, double& gap, double& w) { Cut s; if (!cutAt(L, p.z, s)) return false; const double hh = (s.top - s.bot) / 2, dy = ab(p.y - (s.top + s.bot) / 2), dx = ab(p.x - s.cx); if (dy < hh) { w = s.hw * pw(hi(0, 1 - pw(dy / hh, s.n)), 1 / s.n); gap = dx - r - w; } else { w = 0; gap = hyp2(hi(0, dx - s.hw * 0.7), dy - hh) - r; } return true; }
static double saddleTop(const Loft& L, double z) { Cut s; cutAt(L, clampd(z, L.s[0].z, L.s[L.n - 1].z), s); const double hh = (s.top - s.bot) / 2; return (s.top + s.bot) / 2 + hh * pw(hi(0, 1 - pw(lo(1, 0.06 / s.hw), s.n)), 1 / s.n); }

// ---- the gait: a walk's and a run's stride as the body's directions, from motion capture
enum { K_HIPS, K_HIPAX, K_SHAX, K_SPINE, K_HEAD, K_THIGHR, K_SHINR, K_FOOTR, K_UARMR, K_FARMR, K_THIGHL, K_SHINL, K_FOOTL, K_UARML, K_FARML, NK };
struct Gait { int n = 0; double stride[2]; const V3* f[2]; V3 rest[NK]; }; static Gait GT;
static const V3 NIL = {0, 0, 0};
static const V3 TUCK[NK] = {NIL, NIL, NIL, NIL, NIL, {0.05, -0.55, -0.83}, {0.03, -0.95, 0.3}, {0, -0.5, -0.86}, {0.5, -0.5, -0.4}, {0.3, 0.2, -0.9}, {-0.05, -0.75, -0.6}, {-0.03, -0.9, 0.45}, {0, -0.5, -0.86}, {-0.5, -0.5, -0.4}, {-0.3, 0.2, -0.9}};
static const V3 SIT[NK] = {NIL, {1, 0, 0}, {1, 0, 0}, {0, 1, 0.12}, {0, 1, -0.05}, {0.06, -0.05, -1}, {0.02, -1, 0.05}, {0, -0.3, -0.95}, {0.12, -0.95, -0.35}, {0.05, -0.25, -1}, {-0.06, -0.05, -1}, {-0.02, -1, 0.05}, {0, -0.3, -0.95}, {-0.12, -0.95, -0.35}, {-0.05, -0.25, -1}};

struct State { double pitch, roll, yaw, thr, steer, look, lean, tuck, foot, bikeLean, shift; double hasSw; V3 sw, sv; double hasHands, ok[2]; V3 hand[2]; double dt; }; // (hands: 0 left, 1 right, as a fork gives them)
struct ArmAt { double th, ph, c, hard; bool on; };
struct Angles { double sh, hum, tau, flex, dev, cost, inside; };
struct Ell { double y, cx, cz, rx, rz; };
static const int IU[2] = {B_UARMR, B_UARML}, IF[2] = {B_FARMR, B_FARML}, IH[2] = {B_HANDR, B_HANDL}, IT[2] = {B_THIGHR, B_THIGHL}, IS[2] = {B_SHINR, B_SHINL}, IP[2] = {B_PEDR, B_PEDL};
static const double SX[2] = {1, -1}, HALF_PI = PI / 2;

struct Rig {
  V3 p[NBONE]; Qt q[NBONE]; // (first: the page reads them where they are)
  double v[NV], gripA[2], score, fwdTuck, floorY, seatY, rideSeatY, evals, gripR[2]; V3 swingAt; Qt swing; V3 gripC[2], gripX[2]; double held[2]; Angles ang[2]; // (and these)
  Set s; int ctl; Person* P; Dim D; State st, last; bool wasLast;
  Obs* O; int nO; bool obsReady; Loft saddle, around[8]; int nAround;
  Qt spineQ; V3 spineP, base, col, hipAt, neck, sh[2], hip[2]; double legReach; Ell ell[40]; int nEll; bool solving, coarse, hasRestN[2]; V3 restN[2]; ArmAt arm[2], wide[2]; int wideAt[2] = {}; double near_[2], legRest[2]; bool lost[2];
  double hitLegs, hitTorso, hitArms, hitHead;

  double pad() const { return s.vest ? 0.02 : s.light ? 0.004 : 0.01; }
  V3 G(int k, double r) const { const Hand& h = P->m.H[k]; if (!P->m.real) return {0, 0.062, -0.016}; return {h.gx, h.gy, -(h.palm + r + s.gloveT)}; }
  V3 toPart(V3 c) const { return rot(c * s.os, {s.oqx, s.oqy, s.oqz, s.oqw}) + V_(o); }

  // the posed body as spheres, the parts in `want`
  template <class F> void spheres(int want, F f) {
    const Limb* L = P->m.L; const double pd = pad(); const bool floor = has(floorY);
    auto seg = [&](int g, int name, V3 a, V3 b, double r) { const int n = (int)hi(2, __builtin_ceil(span(a, b) / r) + 1); for (int i = 0; i < n; i++) f(g, name, lerp(a, b, i / (double)(n - 1)), r); };
    auto limb = [&](int g, int name, int i, V3 a, V3 b, const Limb& l) { const V3 d = rot({l.ox, 0, l.oz}, q[i]); seg(g, name, a + d, b + d, l.r + pd); };
    if (want & G_HEAD) { const Measure& m = P->m; const double r = s.helm ? (m.real && s.helm != 2 ? (m.headR.y + 0.028 + m.headR.z + 0.024) / 2 : 0.14 * (s.helm == 2 ? 1.18 : 1)) : m.real ? (m.headR.y + m.headR.z) / 2 + 0.01 : 0.115; f(G_HEAD, 0, rot(m.headC, q[B_HEAD]) + p[B_HEAD], r); }
    if (want & G_TORSO) for (int i = 0; i < nEll; i += 2) { const Ell& e = ell[i]; for (int x = -1; x <= 1; x++) f(G_TORSO, 1, rot({e.cx + x * hi(0, e.rx - e.rz), e.y, e.cz}, q[B_SPINE]) + p[B_SPINE], e.rz); }
    for (int k = 0; k < 2; k++) {
      const int u = IU[k], a = IF[k], h = IH[k], t = IT[k], c = IS[k]; if (want & G_ARMS) { limb(G_ARMS, 2 + k * 6, u, p[u], p[a], L[0]); limb(G_ARMS, 3 + k * 6, a, p[a], p[h], L[1]); } if (want & G_HANDS) seg(G_HANDS, 4 + k * 6, p[h], rot({0, 0.09, 0}, q[h]) + p[h], 0.032);
      const V3 ankle = rot({0, D.shin, 0}, q[c]) + p[c]; if (want & G_LEGS) { limb(G_LEGS, 5 + k * 6, t, p[t], p[c], L[2]); limb(G_LEGS, 6 + k * 6, c, p[c], ankle, L[3]); }
      if (want & G_FEET) { const Measure& m = P->m; const double shoe = s.bigBoots ? 0.04 : 0.025, r = m.foot + shoe, y = r - m.sole - shoe; auto at = [&](double z) { return floor ? ankle + V3{0, y, z} : rot({0, D.shin - y, z}, q[c]) + p[c]; }; seg(G_FEET, 7 + k * 6, at(m.heel + shoe - r), at(m.toe - shoe + r), r); }
    }
  }
  int posed() const { return G_HEAD | G_TORSO | G_LEGS | (has(floorY) ? G_FEET : 0); }
  // what is round the seat, and the controls' own levers for the legs. One the body is deep in as first sat is left out: no way of sitting gets clear of it
  bool ready() {
    if (obsReady) return nO; obsReady = true; if (!nO) return false;
    auto lever = [&](V3 a, V3 b, double r) { Obs& o = O[nO++]; o.k = O_CAP; o.parts = G_LEGS; o.margin = __builtin_nan(""); o.cap.a = toPart(a); o.cap.b = toPart(b); o.cap.r = r * s.os; };
    if (ctl == C_STICK || ctl == C_CYCLIC) lever(V_(stick), V_(stick) + V3{0, s.stickLen, 0}, 0.022); if (ctl == C_STICK && s.hasThr) lever(V_(thr), rot({0, s.thrLen, 0}, euler(-0.55 + 0.4 * 1.1, 0, 0)) + V_(thr), 0.02); if (ctl == C_YOKE) lever(V_(base), rot({0, s.colLen, 0}, euler(0.42, 0, 0)) + V_(base), 0.035);
    bool skip[64] = {}; spheres(posed(), [&](int g, int, V3 c, double r) { const V3 a = toPart(c); for (int i = 0; i < nO; i++) if ((O[i].parts & g) && gapTo(O[i], a, r * s.os) / s.os < -0.06) skip[i] = true; });
    int n = 0; for (int i = 0; i < nO; i++) if (!skip[i]) { if (n != i) memcpy(&O[n], &O[i], sizeof(Obs)); n++; } nO = n; return n;
  }
  double obstacles() { if (!ready()) return 0; double c = 0; spheres(posed(), [&](int g, int, V3 at, double r) { const V3 a = toPart(at); for (int i = 0; i < nO; i++) if (O[i].parts & g) { const double m = has(O[i].margin) ? O[i].margin : g == G_HEAD ? 0.02 : 0.01, d = gapTo(O[i], a, r * s.os) / s.os; if (d < m) c += p2((m - d) / 0.01) * 4; } }); return c; }

  // ---- limbs
  static bool ik(V3 S, V3 T, double a, double b, V3 pole, V3& E, V3& B) {
    V3 d = T - S; const double L = clampd(len(d), ab(a - b) + 1e-3, a + b - 1e-3); d = unit(d); const double x = (a * a - b * b + L * L) / (2 * L), y = sq(hi(0, a * a - x * x)); V3 n = pole + d * -dot(pole, d); if (dot(n, n) < 1e-8) n = {0, -1, 0}; B = unit(n); E = S + d * x + B * y; return true;
  }
  static Qt along(V3 dir, V3 N) { const V3 y = unit(dir), z = unit(cross(N, y)); return turnOf(cross(y, z), y, z); }
  // (both bones take their twist from the plane the limb bends in; side -1 arms, 1 legs)
  void limb(V3 S, V3 T, double a, double b, V3 pole, int iu, int il, double side) { V3 E, B; ik(S, T, a, b, pole, E, B); const V3 N = unit(cross(B, unit(T - S)) * side); p[iu] = S; q[iu] = along(E - S, N); p[il] = E; q[il] = along(T - E, N); }
  void joints(Qt Q, V3 at) { V3 n = {0, D.spine, 0}, r = {D.shW, D.shUp, D.shZ}, l = {-D.shW, D.shUp, D.shZ}; if (P->m.real) { const Bent& b = P->bent(v[FLEX], v[PROT]); n = b.neck; r = b.sh[0]; l = b.sh[1]; } neck = rot(n, Q) + at; sh[0] = rot(r, Q) + at; sh[1] = rot(l, Q) + at; }
  void hips(V3 at) { hip[0] = V3{D.hipW, 0, 0} + at; hip[1] = V3{-D.hipW, 0, 0} + at; }

  // ---- a posture: the back bent and leant, the body sat on the cushion and against the back, the feet on the floor
  void configure(const double* w) {
    if (w != v) for (int i = 0; i < NV; i++) v[i] = w[i]; const bool real = P->m.real; spineQ = turnAbout({1, 0, 0}, real && ctl != C_BARS ? v[LEAN_] : D.lean); base = {0, 0, 0}; nEll = 0;
    if (real) {
      const Bent& b = P->bent(v[FLEX], v[PROT]); const double wear = s.bulk ? s.bulk + 0.006 : s.vest ? 0.04 : s.light ? 0.006 : 0.012; double Y[40], box[40][4]; int n = 0; for (double y = 0.05; y <= D.spine + 0.02 && n < 40; y += 0.025) { Y[n] = y; box[n][0] = box[n][2] = INF; box[n][1] = box[n][3] = -INF; n++; }
      for (int i = 0; i < P->nSp; i++) { const V3 a = b.pts[i]; const int j0 = (int)fl((a.y - 0.05) / 0.025 - 0.81), j1 = j0 + 3; for (int j = j0 < 0 ? 0 : j0; j <= j1 && j < n; j++) if (ab(a.y - Y[j]) < 0.02) { double* e = box[j]; if (a.x < e[0]) e[0] = a.x; if (a.x > e[1]) e[1] = a.x; if (a.z < e[2]) e[2] = a.z; if (a.z > e[3]) e[3] = a.z; } }
      for (int j = 0; j < n; j++) if (box[j][0] < INF) ell[nEll++] = {Y[j], (box[j][0] + box[j][1]) / 2, (box[j][2] + box[j][3]) / 2, (box[j][1] - box[j][0]) / 2 + wear, (box[j][3] - box[j][2]) / 2 + wear};
      if (s.seat) {
        const double pan = s.panTop + v[SEATY], top = s.backTop + v[SEATY], back = s.backZ + v[SEATZ], seatT = s.bulk ? s.bulk * 0.6 : s.shorts ? 0.008 : 0.012, backT = s.bulk ? s.bulk * 0.8 : s.vest ? 0.034 : s.light ? 0.006 : 0.012, c = 1 - 2 * spineQ.x * spineQ.x, e = 2 * spineQ.x * spineQ.w, tk = ftan(s.seatTilt);
        double low = INF, dz = INF; for (int i = 0; i < P->nHip; i++) low = lo(low, P->hip[i].y); for (int i = 0; i < P->nSp; i++) { const V3 a = b.pts[i]; low = lo(low, a.y * c - a.z * e + 0.03); } const double dy = pan - 0.012 - (low - seatT);
        auto lean = [&](double y, double z) { y += dy; if (y < pan + 0.06 || y > top) return; dz = lo(dz, back + tk * (y - pan) + 0.008 - (z + backT)); }; for (int i = 0; i < P->nHip; i++) lean(P->hip[i].y, P->hip[i].z); for (int i = 0; i < P->nSp; i++) { const V3 a = b.pts[i]; lean(a.y * c - a.z * e + 0.03, a.y * e + a.z * c); }
        base = {0, dy, (dz < INF ? dz : 0) - v[SLIDE]}; seatY = pan; floorY = has(s.floor) && !s.pedals ? s.floor : __builtin_nan("");
      }
    }
    spineP = V3{0, 0.03, 0} + base; joints(spineQ, spineP); hips(base); col = {s.colx, s.coly + v[COLY], s.colz + v[COLZ]};
  }
  void configureRide(const double* w) {
    if (w != v) for (int i = 0; i < NV; i++) v[i] = w[i]; v[LEAN_] = v[SLIDE] = v[SPLAY] = 0; v[SHIN_] = 0.21; configure(v); double low = -0.08; if (P->m.real) { low = INF; for (int i = 0; i < P->nHip; i++) low = lo(low, P->hip[i].y - 0.012); }
    const double top = saddleTop(saddle, v[HZ]); base = {saddle.s[0].cx, top - 0.012 - low + v[HY], v[HZ]}; rideSeatY = top - 0.012;
  }

  // ---- where the controls put the hands (0 right) and feet
  V3 hand[2], axis[2], foot[2]; double rad[2];
  void rim(int k, double a0, V3& c, V3& x) const { const double a = k ? a0 : -a0; c = rot({fsin(-a) * s.wheelR, fcos(a) * s.wheelR, 0}, q[B_CTLA]) + col; x = rot(V3{fcos(a), fsin(a), 0} * sgn(a), q[B_CTLA]); }
  bool clearOfSpokes(int k, double a0) const { const double* sp = &s.sp0; const double at = k ? HALF_PI + a0 : HALF_PI - a0; for (int i = 0; i < (int)s.nSpoke; i++) if (!(ab(wrapA(at - sp[i])) > 0.32)) return false; return true; } // (a hand and a spoke: about 0.32 rad)
  void controls() {
    const State& t = st; for (int k = 0; k < 2; k++) { rad[k] = 0.03; axis[k] = {k ? 1.0 : -1.0, 0, 0}; }
    if (ctl == C_STICK || ctl == C_CYCLIC) {
      p[B_CTLA] = V_(stick); q[B_CTLA] = euler(t.pitch * 0.32, 0, -t.roll * 0.3); hand[0] = rot({0, s.stickLen - 0.03, 0}, q[B_CTLA]) + V_(stick); axis[0] = rot({0, 1, 0}, q[B_CTLA]); rad[0] = 0.024;
      if (ctl == C_STICK) { p[B_CTLB] = V_(thr); q[B_CTLB] = euler(-0.55 + t.thr * 1.1, 0, 0); hand[1] = rot({0, s.thrLen, 0}, q[B_CTLB]) + V_(thr); rad[1] = 0.028; }
      else { p[B_CTLB] = V_(coll); q[B_CTLB] = euler(-PI / 2 + 0.18 + t.thr * 0.35, 0, 0); hand[1] = rot({0, s.collLen - 0.04, 0}, q[B_CTLB]) + V_(coll); rad[1] = 0.024; }
      axis[1] = rot({0, 1, 0}, q[B_CTLB]);
    } else if (ctl == C_YOKE) {
      p[B_CTLA] = V_(base); q[B_CTLA] = euler(0.42 + t.pitch * 0.14, 0, 0); const V3 top = rot({0, s.colLen, 0}, q[B_CTLA]) + V_(base); p[B_CTLB] = top; q[B_CTLB] = mul(euler(0.12, 0, 0), turnAbout({0, 0, 1}, -t.roll * 0.7));
      for (int k = 0; k < 2; k++) { hand[k] = rot({SX[k] * s.yokeR * 1.025, 0.03, 0}, q[B_CTLB]) + top; axis[k] = rot({SX[k] * 0.075, 1, 0}, q[B_CTLB]); rad[k] = 0.022; }
    } else if (ctl == C_WHEEL) {
      p[B_CTLA] = col; q[B_CTLA] = mul(turnAbout({1, 0, 0}, -s.tilt), turnAbout({0, 0, 1}, t.steer)); for (int k = 0; k < 2; k++) { rim(k, has(gripA[k]) ? gripA[k] : 1.15, hand[k], axis[k]); rad[k] = 0.017; }
    } else if (ctl == C_BARS) {
      const V3 dl = s.hasGrips ? V_(gripL) : V3{-0.2, 0.05, -0.42}, dr = s.hasGrips ? V_(gripR) : V3{0.2, 0.05, -0.42}; hand[1] = t.hasHands && t.ok[0] ? t.hand[0] : dl; hand[0] = t.hasHands && t.ok[1] ? t.hand[1] : dr; axis[1] = {1, 0, 0}; axis[0] = {-1, 0, 0}; rad[0] = rad[1] = 0.016;
      lost[1] = t.hasHands && !t.ok[0]; lost[0] = t.hasHands && !t.ok[1]; /* (a grip that broke off with its fork: that hand lets go for good) */ const V3 a = V_(peg0); foot[1] = lerp(a, {a.x - 0.1, s.groundY + 0.06, a.z - 0.12}, t.foot); foot[0] = V_(peg1); return;
    }
    const double pz = s.pedZ + v[PEDZ], py = s.pedY + v[PEDY];
    if (ctl == C_WHEEL) { p[B_PEDR] = {0.12, py, pz}; q[B_PEDR] = euler(-0.5 - t.thr * 0.35, 0, 0); p[B_PEDL] = {-0.14, py, pz + 0.02}; q[B_PEDL] = euler(-0.5, 0, 0); }
    else { p[B_PEDR] = {0.13, py, pz - t.yaw * 0.06}; p[B_PEDL] = {-0.13, py, pz + t.yaw * 0.06}; q[B_PEDR] = q[B_PEDL] = euler(-0.35, 0, 0); }
    for (int k = 0; k < 2; k++) foot[k] = rot({0, 0.1, 0.05}, q[IP[k]]) + p[IP[k]];
  }

  // ---- an arm holding a bar: th, how far the hand rolls round it, ph, how far the elbow swings. Scored by the turns the body really
  // goes through against its own rest pose (shoulder, forearm, wrist), by how it hangs, and by what the arm would go into
  struct Arm {
    Rig& R; int k; V3 S, c, X, G, Y0, Z0, relaxed; Qt spInv; const Hand& H; const Obs* near[64]; int nNear = 0, from = 1, to = 3; double rU = 0, rF = 0;
    double row = __builtin_nan(""), L0 = 0, L = 0, miss = 0, x = 0, y = 0; bool set = false; V3 Yt, Zt, Wt, d, u0, v0;
    ArmAt best = {0, 0, INF, 0, true};
    Arm(Rig& r, int k_, V3 S_, V3 c_, V3 X_, V3 G_) : R(r), k(k_), S(S_), c(c_), X(X_), G(G_), H(r.P->m.H[k_]) {
      relaxed = unit(V3{SX[k] * 0.18, -1, -0.32}); Y0 = c - S; Y0 = unit(Y0 + X * -dot(Y0, X)); Z0 = cross(X, Y0); spInv = inv(R.q[B_SPINE]);
      if (!R.ready()) return; const Limb* M = R.P->m.L; const double pd = R.pad(), os = R.s.os; rU = M[0].r + hyp2(M[0].ox, M[0].oz) + pd; rF = M[1].r + hyp2(M[1].ox, M[1].oz) + pd;
      const V3 P = R.toPart(S), el = R.p[IF[k]], E = R.toPart(el), F = R.toPart(lerp(el, R.p[IH[k]], 0.5)); const bool was = R.arm[k].on; const double reach = (R.D.upper + R.D.fore + 0.1) * os;
      for (int i = 0; i < R.nO; i++) { const Obs& o = R.O[i]; if ((o.parts & G_ARMS) && (was ? lo(gapTo(o, E, rU * os), gapTo(o, F, rF * os)) < 0.15 * os : o.k == O_TUBE || o.k == O_WELL || gapTo(o, P, 0) < reach)) { near[nNear++] = &o; if (gapTo(o, P, 0) < (R.D.upper * 0.5 + rU + 0.05) * os) from = 0; } }
      rU *= os; rF *= os; // (the middle of the upper arm is only tried where something is near the shoulder)
    }
    double blocked(V3 E, V3 W) const { double t = 0; for (int i = from; i < to && nNear; i++) { const V3 a = R.toPart(i == 0 ? lerp(S, E, 0.5) : i == 1 ? E : lerp(E, W, 0.5)); const double r = i == 2 ? rF : rU; for (int j = 0; j < nNear; j++) { const Obs& o = *near[j]; const double m = has(o.margin) ? o.margin : 0.01, g = gapTo(o, a, r, true) / R.s.os; if (g < m) t += p2((m - g) / 0.01) * 4; } } return t; }
    // (lim: the cost to beat. A placement past it is given up as soon as it is, before the dearer parts)
    double score(double th, double ph, double lim = INF, V3* pole_ = 0, Angles* A = 0) { return scoreAt(th, fsin(ph), fcos(ph), lim, pole_, A); }
    double scoreAt(double th, double sp, double cp, double lim, V3* pole_ = 0, Angles* A = 0) {
      const double top = lim * (1 + 1e-9), L1 = R.D.upper, L2 = R.D.fore; R.evals++;
      if (th != row) { row = th; set = false; Yt = Y0 * fcos(th) + Z0 * fsin(th); Zt = cross(X, Yt); Wt = c + X * -G.x + Yt * -G.y + Zt * -G.z; d = Wt - S; L0 = len(d); L = clampd(L0, ab(L1 - L2) + 0.01, L1 + L2 - 0.002); miss = ab(L0 - L); }
      if (miss * 1e4 > top) return INF;
      if (!set) { set = true; d = d * (1 / L0); x = (L1 * L1 - L2 * L2 + L * L) / (2 * L); y = sq(hi(0, L1 * L1 - x * x)); u0 = V3{0, -1, 0} + d * d.y; if (dot(u0, u0) < 1e-6) u0 = V3{0, 0, -1} + d * -d.z; u0 = unit(u0); v0 = cross(d, u0); }
      const V3 pole = u0 * cp + v0 * sp, E = S + d * x + pole * y, u = (E - S) * (1 / L1), f = unit(Wt - E);
      const double a1 = facos(cl1(dot(u, relaxed))); if (p2(a1 / 0.8) + miss * 1e4 > top) return INF; const double flex = jatan2(dot(f, Zt), dot(f, Yt)), dev = fasin(cl1(dot(f, X))); double cost = p2(a1 / 0.8) + p2(flex / 1.05) + p2(dev / 0.35) + miss * 1e4; const bool over = ab(flex) > 1.4 || ab(dev) > 0.6; if (cost + (over ? 1e3 : 0) > top) return INF;
      const V3 N = unit(cross(pole, d) * -1), uz = unit(cross(N, u)), ux = cross(u, uz), fz = unit(cross(N, f)), fx = cross(f, fz), t2 = unit(X + f * -dot(X, f));
      const double tau = wrapA(jatan2(dot(cross(fx, t2), f), dot(fx, t2)) - H.twist0); double hum = 0; if (R.P->m.real) { const Qt r = mul(H.rest, mul(spInv, turnOf(ux, u, uz))); hum = wrapA(2 * jatan2(r.y, r.w)); }
      cost += p2(tau / 1.2) + p2(hum); if (cost + (over ? 1e3 : 0) > top) return INF;
      double in = 0; static const double AT[6][3] = {{0, 0.45, 0.05}, {0, 0.7, 0.048}, {0, 1, 0.045}, {1, 0.25, 0.042}, {1, 0.5, 0.038}, {1, 0.75, 0.033}}; // (upper arm or forearm, how far along, its radius there)
      if (R.nEll) for (const double* a : AT) { const V3 q = rot((a[0] ? lerp(E, Wt, a[1]) : lerp(S, E, a[1])) - R.p[B_SPINE], spInv); double rx, rz, qx, qz; if (!R.waist(q, a[2] + R.s.bulk, rx, rz, qx, qz)) continue; const double g = hyp2(qx / rx, qz / rz); if (g < 1) in = hi(in, (1 - g) * lo(rx, rz)); }
      cost += p2(in / 0.01) * 4; if (cost > top) return INF; cost += blocked(E, Wt); if (over || ab(tau) > 1.75 || ab(hum) > 1.6) cost += 1e3;
      if (pole_) *pole_ = pole; if (A) *A = {a1, hum, tau, flex, dev, cost, in}; return cost;
    }
    enum { WIDE = 3 }; void rowOf(double t0, double p0, double w, int n, int i) { const double th = t0 + w * (i / (double)(n - 1) - 0.5) * 2; for (int j = 0; j < n; j++) { const double ph = p0 + w * (j / (double)(n - 1) - 0.5) * 2, c_ = score(th, ph, best.c); if (c_ < best.c) best = {th, ph, c_, 0, true}; } }
    void grid(double t0, double p0, double w, int n) {
      double ph[49], S[49], C[49]; for (int j = 0; j < n; j++) { ph[j] = p0 + w * (j / (double)(n - 1) - 0.5) * 2; S[j] = fsin(ph[j]); C[j] = fcos(ph[j]); }
      for (int i = 0; i < n; i++) { const double th = t0 + w * (i / (double)(n - 1) - 0.5) * 2; for (int j = 0; j < n; j++) { const double k = scoreAt(th, S[j], C[j], best.c); if (k < best.c) best = {th, ph[j], k, 0, true}; } }
    }
    void climb(double step, int n) { static const double N8[8][2] = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}, {1, 1}, {1, -1}, {-1, 1}, {-1, -1}}; for (int it = 0; it < n; it++) { ArmAt b = best; for (const double* a : N8) { const double th = best.th + a[0] * step, ph = best.ph + a[1] * step, k = score(th, ph, b.c); if (k < b.c) b = {th, ph, k, 0, true}; } if (!(b.c < best.c)) return; best = b; } }
    // -> its cost; Yt, Wt and the pole: where hand, wrist and elbow go
    double solve(V3& pole) {
      ArmAt& was = R.arm[k]; const ArmAt prev = was; const double pc = prev.on ? score(prev.th, prev.ph) : INF; const bool local = prev.on && !R.solving && (pc < 500 || (prev.hard > 0 && pc < prev.c + 200)); // (a grip only reachable past a joint's range: searched wide again only every 20 frames)
      if (!R.solving && prev.on && !local && !(pc < 500)) { // in flight, and the last answer is no good any more: round it and then everywhere, WIDE rows a frame (all at once stood still 170 ms on the tablet), downhill from the last answer meanwhile
        ArmAt& f = R.wide[k]; int& at = R.wideAt[k]; best = {prev.th, prev.ph, pc, 0, true}; climb(0.03, 3); const ArmAt here = best; if (at) f.c = score(f.th, f.ph); else f = {prev.th, prev.ph, INF, 0, true}; best = f;
        for (int i = 0; i < WIDE && at < 13 + 25; i++, at++) { if (at < 13) rowOf(prev.th, prev.ph, 0.8, 13, at); else rowOf(0, 0, PI, 25, at - 13); }
        const bool found = best.c < 500 && at >= 13, done = found || at >= 13 + 25; if (done) { climb(0.06, 4); climb(0.015, 6); at = 0; } else f = best; if (!(best.c < here.c) || !done) best = here;
        was = {best.th, best.ph, best.c, best.c < 500 || !done ? 0. : 20., true}; return score(best.th, best.ph, INF, &pole, &R.ang[k]);
      }
      R.wideAt[k] = 0;
      if (local) { best = {prev.th, prev.ph, pc, 0, true}; if (!R.coarse) { climb(0.03, 6); if (ab(best.th - prev.th) > 0.05 || ab(best.ph - prev.ph) > 0.05) grid(best.th, best.ph, 0.25, 9); climb(0.0075, 6); } } // (frame to frame it moves a little: downhill from the last answer)
      else if (prev.on && pc < 500) { best = {prev.th, prev.ph, pc, 0, true}; grid(prev.th, prev.ph, 0.25, 9); }
      else { if (prev.on) grid(prev.th, prev.ph, 0.8, 13); if (!(best.c < 500)) { const int f0 = from; if (nNear) { from = 1; to = 2; } if (R.solving || !prev.on) grid(0, 0, PI, 49); else { grid(0, 0, PI, 25); grid(best.th, best.ph, 0.3, 7); } if (nNear) { from = f0; to = 3; best.c = score(best.th, best.ph); } } } // (the widest search tries only the elbow against what is round it)
      if (!local) { grid(best.th, best.ph, 0.12, 7); grid(best.th, best.ph, 0.04, 7); grid(best.th, best.ph, 0.012, 7); }
      was = {best.th, best.ph, best.c, best.c < 500 ? 0 : local ? prev.hard - 1 : 20, true}; return score(best.th, best.ph, INF, &pole, &R.ang[k]);
    }
  };
  // the torso's cross-section at a point's height (spine space), its radii padded: false above and below it
  bool waist(V3 a, double pad, double& rx, double& rz, double& qx, double& qz) const { const double fy = (a.y - ell[0].y) / 0.025; const int i = (int)fl(fy); if (i < 0 || i >= nEll - 1) return false; const Ell &e = ell[i], &g = ell[i + 1]; const double w = fy - i; rx = mix(e.rx, g.rx, w) + pad; rz = mix(e.rz, g.rz, w) + pad; qx = a.x - mix(e.cx, g.cx, w); qz = a.z - mix(e.cz, g.cz, w); return true; }

  // the elbow where the forearm crosses its bar square, on whichever side is nearer the usual way
  static V3 squarePole(V3 S, V3 T, double a, double b, V3 hint, V3 t) {
    V3 d = T - S; const double L = clampd(len(d), ab(a - b) + 1e-3, a + b - 1e-3); d = unit(d); const double x = (a * a - b * b + L * L) / (2 * L), y = sq(hi(1e-6, a * a - x * x)); const V3 n = unit(t); V3 u = n + d * -dot(n, d); const double l = len(u); if (l < 1e-3) return hint; u = u * (1 / l);
    const V3 w = cross(d, u); const double c = cl1((L - x) * dot(n, d) / (y * l)), z = sq(1 - c * c); const V3 p1 = u * c + w * z, p2 = u * c + w * -z, h = unit(hint + d * -dot(hint, d)); return dot(p1, h) >= dot(p2, h) ? p1 : p2;
  }
  void handOn(int k) { p[IH[k]] = rot({0, D.fore, 0}, q[IF[k]]) + p[IF[k]]; }
  void halfTwist(int k, V3 X) { const Qt f = q[IF[k]]; const V3 y = rot({0, 1, 0}, f), xf = rot({1, 0, 0}, f), xh = X + y * -dot(X, y); if (dot(xh, xh) > 1e-6) { const double t = jatan2(dot(cross(xf, xh), y), dot(xf, unit(xh))); q[IF[k]] = mul(turnAbout(y, t / 2), f); } } // (the forearm takes half the turn between elbow and hand)
  void armTo(int k, V3 hint) {
    if (s.eye) return; V3 S = sh[k], c = hand[k]; const bool rest = hasRestN[k]; const double r = rad[k], th = P->m.H[k].thumb; const V3 g = G(k, rest ? 0 : r); V3 X = unit(axis[k]) * th; bool free = false;
    if (!rest && !solving) { // holding on: a grip a little out of reach is reached with the shoulder, one further off or gone is let go until it has been back for a moment
      const double over = span(c, S) - (D.upper + D.fore) * 0.99 - len(g) * 0.9; const bool hold = !lost[k] && over < 0.07 + (held[k] > 0.99 ? 0.03 : -0.03); near_[k] = hold ? near_[k] + st.dt : 0; held[k] = hold ? (held[k] >= 1 || near_[k] > 0.25 ? lo(1, held[k] + st.dt / 0.3) : held[k]) : hi(0, held[k] - st.dt / 0.12);
      const double t = held[k]; if (t < 1) { c = lerp(rot({SX[k] * 0.07, -0.3, -0.3}, q[B_SPINE]) + S, c, t * t * (3 - 2 * t)); free = true; } else if (over > 0) S = S + unit(c - S) * lo(over, 0.07);
    }
    if (!rest && !free) {
      if (ctl == C_WHEEL && (solving || !has(gripA[k]))) { // where round the rim to hold: anywhere from 1 to 4 o'clock the first time, then a little either way while the posture is tried
        ArmAt keep, won; double bc, ba; V3 pole;
        auto begin = [&](bool fresh) { keep = arm[k]; if (fresh) keep.on = false; bc = INF; }; auto end = [&] { if (bc < INF) { gripA[k] = ba; arm[k] = won; } };
        auto attempt = [&](double a0, bool fresh) { if (a0 < 0.55 || a0 > 2.1 || !clearOfSpokes(k, a0)) return; V3 gc, gx; rim(k, a0, gc, gx); if (fresh || keep.on) arm[k] = keep; Arm A(*this, k, S, gc, unit(gx) * th, g); const double cc = A.solve(pole); if (cc < bc) { bc = cc; ba = a0; won = arm[k]; } };
        if (!has(gripA[k])) { begin(true); for (double a0 = 0.55; a0 <= 2.1; a0 += 0.075) attempt(a0, true); end(); }
        if (solving && has(gripA[k])) { const double a0 = gripA[k]; begin(false); attempt(a0 - 0.1, false); attempt(a0, false); attempt(a0 + 0.1, false); end(); }
        if (has(gripA[k])) { rim(k, gripA[k], c, axis[k]); hand[k] = c; X = unit(axis[k]) * th; gripC[k] = c; gripX[k] = axis[k]; }
      }
      V3 pole; Arm A(*this, k, S, c, X, g); A.solve(pole); const V3 Y = A.Yt, Z = cross(X, Y); limb(S, A.Wt, D.upper, D.fore, pole, IU[k], IF[k], -1); handOn(k); q[IH[k]] = turnOf(X, Y, Z); halfTwist(k, X); return;
    }
    V3 Y = c - S, Z, Wr; Y = unit(Y + X * -dot(Y, X)); auto frame = [&] { if (rest) { Z = restN[k]; Y = unit(Y + Z * -dot(Y, Z)); X = unit(cross(Y, Z)); } else Z = cross(X, Y); Wr = c + X * -g.x + Y * -g.y + Z * -g.z; };
    auto go = [&] { limb(S, Wr, D.upper, D.fore, rest ? hint : squarePole(S, Wr, D.upper, D.fore, hint, X), IU[k], IF[k], -1); };
    for (int i = 0; i < 4; i++) { frame(); go(); V3 f = unit(Wr - p[IF[k]]); if (!rest) f = f + X * -dot(f, X); if (dot(f, f) > 1e-6) Y = unit(f); } frame(); go(); handOn(k); q[IH[k]] = turnOf(X, Y, Z); halfTwist(k, X);
  }

  // ---- a rider's knees: they bend out round the bodywork
  double deep(V3 a, double r) const { double d = 0; for (int i = 0; i < nAround; i++) d = hi(d, depthIn(around[i], a, r)); return d; }
  double deepAlong(V3 a, V3 b, const double (*l)[2], int n) const { double d = 0; for (int i = 0; i < n; i++) d = hi(d, deep(lerp(a, b, l[i][0]), l[i][1])); return d; }
  static constexpr double THIGH[3][2] = {{0.45, 0.07}, {0.7, 0.062}, {0.9, 0.055}}, CALF[3][2] = {{0.15, 0.05}, {0.4, 0.045}, {0.7, 0.04}}, UPPER[3][2] = {{0.3, 0.05}, {0.7, 0.047}, {1, 0.045}}, FORE[2][2] = {{0.3, 0.04}, {0.6, 0.036}};
  V3 kneePole(int k) {
    double a = v[KOUT]; auto pole = [&](double a) { return V3{SX[k] * fsin(a), 0.55 * fcos(a), -fcos(a)}; }; if (solving) return pole(a); double d0 = -1;
    for (int n = 0; n < 12; n++) { V3 E, B; ik(hip[k], foot[k], D.thigh, D.shin, pole(a), E, B); double g = INF; for (int i = 0; i < nAround; i++) { double x, w; g = lo(g, gapBeside(around[i], E, 0.055, x, w) ? x : 1); } const double d = hi(deepAlong(hip[k], E, THIGH, 3), deepAlong(E, foot[k], CALF, 3));
      if (d0 < 0) { if (!has(legRest[k])) legRest[k] = d; d0 = hi(legRest[k], 0.004); } if (g > -0.01 && d <= d0) break; a += 0.06; } // (no deeper than it sat at rest)
    return pole(a);
  }

  // ---- the bones, for the state in st
  void pose() {
    controls(); const State& t = st; const bool bars = ctl == C_BARS, ride = bars && s.ride, stand = v[HY] != 0; const double tu = t.tuck;
    if (bars) { const double fwd = ride ? v[FWD] + tu * (fwdTuck - v[FWD]) : (s.hump ? 0.6 : 0.42) + tu * (s.hump ? 0.42 : 0.22); const V3 o = {t.lean * 0.12, -ab(t.lean) * 0.03, tu * 0.04}; hipAt = ride ? base + o : o; spineQ = mul(turnAbout({0, 0, 1}, -t.lean), turnAbout({1, 0, 0}, -fwd)); spineP = V3{0, 0.03, 0} + hipAt; joints(spineQ, spineP); hips(hipAt); }
    auto shiftAll = [&](double y, double z) { V3* const A[4] = {&hipAt, &spineP, &hip[0], &hip[1]}; for (V3* a : A) { a->y += y; a->z += z; } };
    if (bars && t.hasSw && !solving) { const double y = clampd(-t.sw.y * (stand ? 0.04 : 0.008), stand ? -lo(0.13, hi(0, v[HY] - 0.02)) : -0.02, stand ? 0.025 : 0.01); if (y) shiftAll(y, 0); } // (a landing soaked up by the legs, no lower than the saddle)
    const double sf = bars && !solving ? t.shift : 0; if (ab(sf) > 0.005) shiftAll(-ab(sf) * (stand ? 0.04 : 0.01), sf * (sf > 0 ? (stand ? 0.12 : 0.05) : (stand ? 0.06 : 0.02))); // (weight back under braking, forward on the gas)
    p[B_HIPS] = bars ? hipAt : base; q[B_HIPS] = NOTURN; const V3 w = t.sw; const bool sw = t.hasSw && !solving, any = w.x || w.y || w.z; Qt Q = spineQ, turn = NOTURN; V3 at = spineP;
    if (sw && (any || sf)) { // the g throws the torso about the hips: a little when belted in, more on the pegs
      const double lim = bars ? 0.3 : 0.1, gain = bars ? 0.16 : 0.07, lunge = hi(0, -sf), a = clampd(w.z * gain * (w.z > 0 ? 1 - 0.7 * lunge : 1) - hi(0, w.y) * gain * (!bars ? 0.25 : stand ? 0.6 : 0) - lunge * (stand ? 0.2 : 0.06), -lim, lim), b = clampd(-w.x * gain, -lim, lim);
      turn = euler(a, 0, b); Q = mul(turn, Q); at = rot(at - p[B_HIPS], turn) + p[B_HIPS]; }
    if (!solving) { swingAt = p[B_HIPS]; swing = sw && any ? turn : NOTURN; }
    if (t.hasSw || !bars) joints(Q, at); p[B_SPINE] = at; q[B_SPINE] = Q; p[B_HEAD] = neck;
    const double hp = sw ? clampd(-hi(0, w.y) * 0.05 + w.z * 0.04, -0.25, 0.2) : 0, hr = sw ? clampd(-w.x * 0.05, -0.2, 0.2) : 0; q[B_HEAD] = bars ? euler(-0.1 + hp, t.look * 0.5, t.bikeLean * 0.55 + t.lean * 0.5 + hr, true) : euler(-0.08 + t.pitch * 0.05 + hp, t.look, t.look * 0.15 + hr, true); // (the eyes near level)
    const V3 eR = bars ? V3{0.45, -0.45, 0.75} : V3{0.55, -0.8, 0.25}; V3 kR = bars ? (s.hump ? V3{0.5, 0.5, -0.9} : V3{0.35, 0.6, -1}) : V3{0.1, 1, -0.4}; kR.x += v[SPLAY];
    if (has(floorY) && !bars) for (int k = 0; k < 2; k++) { const double a = v[SHIN_], ay = floorY + D.ankleH, dy = hip[k].y - (ay + D.shin * fcos(a)), dz = sq(hi(0, D.thigh * D.thigh - dy * dy)) * 0.995; foot[k] = {hip[k].x * (1.25 + v[SPLAY] * 1.5), ay, hip[k].z - dz - D.shin * fsin(a)}; } // (feet on the floor, the thigh reaching the knee)
    for (int k = 0; k < 2; k++) limb(hip[k], foot[k], D.thigh, D.shin, ride ? kneePole(k) : V3{SX[k] * kR.x, kR.y, kR.z}, IT[k], IS[k], 1);
    if (ctl == C_NONE) for (int k = 0; k < 2; k++) { // hands at rest lie on the thighs, as far along as leaves the elbow bent
      const int i = IT[k]; rad[k] = 0.2; const V3 g = G(k, 0), n = rot({0, 0, -1}, q[i]), al = rot({0, 1, 0}, q[i]); auto surf = [&](double a) { return rot({0, a * D.thigh, -(D.thighTop + s.bulk * 1.5)}, q[i]) + p[i]; };
      double a = 0.05, b = 0.7; for (int m = 0; m < 24; m++) { const double c = (a + b) / 2; if (span(surf(c) + al * -g.y + n * -g.z, sh[k]) < 0.85 * (D.upper + D.fore)) a = c; else b = c; } hand[k] = surf((a + b) / 2); restN[k] = n; hasRestN[k] = true; }
    for (int k = 0; k < 2; k++) { gripR[k] = rad[k]; gripC[k] = hand[k]; gripX[k] = axis[k]; } armTo(0, eR); armTo(1, {-eR.x, eR.y, eR.z});
  }

  // ---- how good a posture is, once posed
  double angle(V3 a, V3 b) const { return facos(cl1(dot(a, b))); }
  double sitCost() {
    pose(); double c = r3(ang[0].cost) + r3(ang[1].cost); if (ctl == C_NONE) c = 0; const V3 up = rot({0, 1, 0}, q[B_SPINE]);
    for (int k = 0; k < 2; k++) { const V3 t = rot({0, 1, 0}, q[IT[k]]), h = rot({0, 1, 0}, q[IS[k]]); c += p2((angle(up, t) - 1.66) / 0.45) + p2((PI - angle(t, h) - 1.85) / 0.5); }
    const double lean = s.seat ? clampd(s.seatTilt + 0.05, 0.15, 0.5) : 0.25; c += p2((v[LEAN_] - lean) / 0.15) + p2((v[FLEX] - 0.2) / 0.3) + p2(v[PROT] / 0.3) + p2(v[SLIDE] / 0.06) + p2(v[SPLAY] / 0.1);
    const double* A = &s.a0; for (int i = 0; i < 4; i++) if (has(A[i * 2])) c += 0.5 * p2(v[PEDZ + i] / 0.15);
    if (ctl == C_WHEEL) { // (a tilt helm costs a little to move; its rim must clear the thighs and the chest)
      c += p2(v[COLZ] / 0.08) + p2(v[COLY] / 0.08); const Qt back = inv(q[B_SPINE]); double hit = 0;
      for (int i = 0; i < 48; i++) { const double a = i / 48.0 * PI * 2; const V3 w = rot({fcos(a) * s.wheelR, fsin(a) * s.wheelR, 0}, q[B_CTLA]) + p[B_CTLA];
        for (int k = 0; k < 2; k++) { const V3 a0 = p[IT[k]], d = p[IS[k]] - a0; hit = hi(hit, D.thighTop + 0.017 + 0.02 - span(w, a0 + d * clampd(dot(w - a0, d) / dot(d, d), 0, 1))); }
        double rx, rz, qx, qz; if (nEll && waist(rot(w - p[B_SPINE], back), 0.017 + 0.03, rx, rz, qx, qz)) { const double g = hyp2(qx / rx, qz / rz); if (g < 1) hit = hi(hit, (1 - g) * lo(rx, rz)); } }
      if (hit > 0) c += p2(hit / 0.01) * 4; }
    return c + obstacles();
  }
  double tryOn(const double* w) { configure(w); return sitCost(); }
  double hits() { // how deep the rider goes into the bodywork
    hitLegs = hitTorso = hitArms = 0; for (int k = 0; k < 2; k++) { const V3 an = rot({0, D.shin, 0}, q[IS[k]]) + p[IS[k]]; hitLegs += deepAlong(p[IT[k]], p[IS[k]], THIGH, 3) + deepAlong(p[IS[k]], an, CALF, 3); hitArms += deepAlong(p[IU[k]], p[IF[k]], UPPER, 3) + deepAlong(p[IF[k]], p[IH[k]], FORE, 2); }
    for (int j = 0; j < nEll; j++) for (int i = 0; i < 8; i++) { const double a = i / 8.0 * PI * 2; hitTorso = hi(hitTorso, deep(rot({ell[j].cx + ell[j].rx * fcos(a), ell[j].y, ell[j].cz + ell[j].rz * fsin(a)}, q[B_SPINE]) + p[B_SPINE], -0.015)); } // (the chest may rest on the tank)
    hitHead = deep(rot({0, 0.12, -0.02}, q[B_HEAD]) + p[B_HEAD], 0.13); return (p2(hitLegs / 0.01) + p2(hitTorso / 0.01) + p2(hitArms / 0.01) + p2(hitHead / 0.01)) * 4;
  }
  double rideCost() {
    pose(); double c = r3(ang[0].cost) + r3(ang[1].cost), legs = 0, knees = 0, elb = 0; const V3 up = rot({0, 1, 0}, q[B_SPINE]);
    for (int k = 0; k < 2; k++) {
      const V3 t = rot({0, 1, 0}, q[IT[k]]), h = rot({0, 1, 0}, q[IS[k]]), K = p[IS[k]]; const double a = angle(up, t), b = PI - angle(t, h), abd = jatan2(ab(t.x), hyp2(t.y, t.z)); legs += p2((a - s.hip) / 0.6) + p2((b - s.knee) / 0.6) + p2(hi(0, abd - 0.12) / 0.25); if (a < 0.7 || b < 0.75) legs += 1e3;
      double gap = 0.3; bool any = false; for (int i = 0; i < nAround; i++) { double g, w; if (gapBeside(around[i], K, 0.055, g, w) && (!any || g < gap)) { any = true; gap = g; } } knees += s.grip ? p2((gap + 0.005) / 0.015) : p2(hi(0, gap - 0.03) / 0.05);
      const V3 x = unit(p[IF[k]] - p[IU[k]]), y = unit(p[IH[k]] - p[IF[k]]); const double e = angle(x, y); elb += p2(hi(0, 0.6 - e) / 0.2) + p2(hi(0, e - 1.6) / 0.3);
    }
    c += legs + knees + elb; const double nk = v[FWD] + v[FLEX] * 0.5; c += p2((v[FWD] - s.rideLean) / 0.2) + p2((v[FLEX] - 0.3) / 0.3) + p2(v[PROT] / 0.3) + p2((v[HZ] - s.hz0) / 0.06) + p2(hi(0, nk - 0.9) / 0.3); return c + hits();
  }
  double tryRide(const double* w) { configureRide(w); return rideCost(); }

  // ---- the search: each number stepped both ways while it helps, the steps halving each pass
  struct Var { int i; double lo, hi, step; }; struct Start { double v[NV], c, g[2]; };
  void letGo() { arm[0].on = arm[1].on = false; wideAt[0] = wideAt[1] = 0; }
  double cost(const double* w, bool r) { return r ? tryRide(w) : tryOn(w); }
  double descend(double* w, double best, const Var* V, int n, bool r) {
    for (int pass = 0; pass < 4; pass++) for (int i = 0; i < n; i++) { const double step = V[i].step / (1 << pass); for (int dir = 1; dir >= -1; dir -= 2) for (int k = 0; k < (r ? 5 : 4); k++) { double t[NV]; memcpy(t, w, sizeof t); t[V[i].i] = clampd(w[V[i].i] + dir * step, V[i].lo, V[i].hi); if (t[V[i].i] == w[V[i].i]) break; const double c = cost(t, r); if (c < best - 1e-4) { best = c; memcpy(w, t, sizeof t); } else break; } }
    return best;
  }
  void search(Start* S, int nS, const Var* V, int n, bool r) { // (every start tried, the best two gone down from, the better kept)
    for (int i = 0; i < nS; i++) { letGo(); S[i].c = cost(S[i].v, r); S[i].g[0] = gripA[0]; S[i].g[1] = gripA[1]; } msort(S, nS, [](const Start& a, const Start& b) { return a.c < b.c; }); Start win; win.c = INF;
    for (int i = 0; i < 2 && i < nS; i++) { Start& a = S[i]; gripA[0] = a.g[0]; gripA[1] = a.g[1]; letGo(); if (!r) cost(a.v, r); a.c = descend(a.v, cost(a.v, r), V, n, r); a.g[0] = gripA[0]; a.g[1] = gripA[1]; if (a.c < win.c) win = a; } gripA[0] = win.g[0]; gripA[1] = win.g[1]; letGo(); score = win.c; memcpy(v, win.v, sizeof v);
  }
  void usual() { for (double& x : v) x = 0; const bool bars = ctl == C_BARS, reach = ctl != C_BARS && ctl != C_NONE; v[LEAN_] = 0.3; v[FLEX] = bars ? 0.15 : 0.5; v[PROT] = bars ? 0.15 : reach ? 0.22 : 0.08; v[SHIN_] = 0.21; }
  void solve() {
    Var V[12] = {{LEAN_, 0.05, 0.5, 0.08}, {FLEX, 0, 0.9, 0.12}, {PROT, 0, 0.35, 0.06}, {SLIDE, 0, 0.14, 0.03}, {SHIN_, 0.05, 1.1, 0.12}, {SPLAY, 0, 0.35, 0.08}}; int n = 6; const bool wheel = ctl == C_WHEEL; if (wheel) { V[n++] = {COLZ, -0.05, 0.05, 0.025}; V[n++] = {COLY, -0.05, 0.05, 0.025}; }
    usual(); const double* A = &s.a0; const int n0 = n; for (int i = 0; i < 4; i++) if (has(A[i * 2])) { const double a = A[i * 2], b = A[i * 2 + 1]; V[n++] = {PEDZ + i, a, b, hi(0.01, (b - a) / 4)}; v[PEDZ + i] = clampd(0, a, b); }
    static Start S[81]; int nS = 1; memcpy(S[0].v, v, sizeof v); auto over = [&](int i, const double* at, int m) { const int was = nS; nS = 0; static Start old[81]; memcpy(old, S, was * sizeof(Start)); for (int j = 0; j < was; j++) for (int k = 0; k < m; k++) { bool dup = false; for (int l = 0; l < k; l++) dup |= at[l] == at[k]; if (dup || nS >= 81) continue; S[nS] = old[j]; S[nS++].v[i] = at[k]; } };
    if (wheel) { const double a[3] = {-0.05, 0, 0.05}; over(COLZ, a, 3); over(COLY, a, 3); } else for (int i = n0; i < n; i++) { const double a[3] = {V[i].lo, clampd(0, V[i].lo, V[i].hi), V[i].hi}; over(V[i].i, a, 3); }
    solving = true; search(S, nS, V, n, false); solving = false;
  }
  void solveRide() {
    const double z0 = saddle.s[0].z, z1 = saddle.s[saddle.n - 1].z; Var V[6] = {{HZ, hi(z0 + 0.08, s.hz0 - 0.2), lo(z1 - 0.12, s.hz0 + 0.2), 0.04}, {FWD, 0, 1.35, 0.12}, {FLEX, 0, 0.9, 0.12}, {PROT, 0, 0.35, 0.06}, {KOUT, -0.3, 1.4, 0.15}, {HY, 0.04, 0.3, 0.04}}; const int n = s.attack ? 6 : 5;
    static Start S[8]; const double F[4] = {0.3, 0.7, 1.05, s.rideLean}, K[2] = {0.15, 0.6}; for (int i = 0; i < 8; i++) { double* w = S[i].v; for (int j = 0; j < NV; j++) w[j] = 0; w[HZ] = clampd(s.hz0, V[0].lo, V[0].hi); w[FWD] = F[i >> 1]; w[FLEX] = 0.3; w[PROT] = 0.1; w[KOUT] = K[i & 1]; w[HY] = s.attack ? 0.14 : 0; }
    solving = true; search(S, 8, V, n, true); double w[NV]; memcpy(w, v, sizeof w); fwdTuck = w[FWD]; const double f0 = w[FWD], end = f0 + (s.hump ? 0.42 : 0.22) + 1e-6; // the tuck: as far as the chest or the head lets it
    for (double f = f0 + 0.03; f <= end; f += 0.03) { double t[NV]; memcpy(t, w, sizeof t); t[FWD] = f; const double keep = fwdTuck; fwdTuck = f; configureRide(t); pose(); hits(); if (hitTorso + hitHead > 0.004) { fwdTuck = keep; break; } }
    letGo(); score = tryRide(w); letGo(); solving = false;
  }

  // ---- a frame of whoever sits in it: the controls eased, the body lagging the vehicle's acceleration on a spring -> 1 still moving, 2 posed
  int step(const double* in, double dt) {
    const double k = lo(1, (dt ? dt : 0.016) * 12); const bool bars = ctl == C_BARS; const double pi = clampd(in[0], -1, 1), ro = clampd(in[1], -1, 1), ya = clampd(in[2], -1, 1), se = clampd(in[4], -1.7, 1.7); bool moving = false; auto ease = [&](double& a, double to, double r) { a += (to - a) * r; if (ab(a - to) > 1e-3) moving = true; };
    ease(st.pitch, pi, k); ease(st.roll, ro, k); ease(st.yaw, ya, k); ease(st.thr, clampd(in[3], 0, 1), k); ease(st.steer, se, k); ease(st.look, clampd(-(ro * 0.35 + ya * 0.25) + se * 0.25, -0.6, 0.6), k * 0.35);
    if (bars) { ease(st.lean, clampd(in[5], -0.6, 0.6), k); ease(st.tuck, clampd(in[6], 0, 1), k); ease(st.foot, clampd(in[7], 0, 1), k); ease(st.bikeLean, clampd(in[8], -1, 1), k); ease(st.shift, clampd(in[9], -1, 1), k); st.hasHands = in[14]; for (int i = 0; i < 2; i++) { st.ok[i] = in[15 + i]; st.hand[i] = get(in + 17 + i * 3); } }
    if (in[10]) { st.hasSw = 1; const double h = lo(dt ? dt : 0.016, 0.05), W2 = 160, Z2 = 2 * 0.45 * sq(W2), u[3] = {clampd(-in[11], -2.5, 2.5), clampd(in[12] - 1, -2, 4), clampd(-in[13], -2.5, 2.5)}; double *a = &st.sw.x, *b = &st.sv.x; for (int i = 0; i < 3; i++) { b[i] += (W2 * (u[i] - a[i]) - Z2 * b[i]) * h; a[i] += b[i] * h; if (ab(b[i]) > 0.01) moving = true; } }
    st.dt = dt ? dt : 0.016; bool same = !moving && wasLast && st.hasHands == last.hasHands && st.hasSw == last.hasSw; for (int i = 0; i < 2 && same; i++) { if (held[i] < 1 && !lost[i]) same = false; if (st.hasHands && (st.ok[i] != last.ok[i] || (st.ok[i] && !(dot(st.hand[i] - last.hand[i], st.hand[i] - last.hand[i]) < 1e-8)))) same = false; }
    if (same && st.hasSw) { const V3 d = st.sw - last.sw; same = ab(d.x) < 1e-4 && ab(d.y) < 1e-4 && ab(d.z) < 1e-4; } last = st; wasLast = true; if (same) return 0; pose(); return moving ? 3 : 2; // (nothing has changed: the pose stands)
  }

  // ---- on foot
  double strideAt(double sp) const { const double go = clampd(sp / 0.9, 0, 1), run = clampd((sp - 2.2) / 1.6, 0, 1); return (D.thigh + D.shin) * mix(GT.stride[0], GT.stride[1], run) * go; }
  void standUp() { for (double& x : v) x = 0; v[FLEX] = 0.08; base = NIL; spineQ = NOTURN; spineP = {0, 0.03, 0}; legReach = (D.thigh + D.shin) * 0.995; floorY = -legReach - D.ankleH; gripR[0] = gripR[1] = 0.06; }
  // a moment of the gait: the walk's and the run's directions at this phase mixed by speed, eased into standing, tucked in the air, or sat on a bench; then rebuilt with this body's own lengths, the lower foot on the floor
  const double* reach_ = 0; // (right upper arm, fore-arm, left upper arm, fore-arm; 0: as the gait swings them)
  static constexpr double TOES = 0.16; // (standing, the toes point out a little, rad: feet dead parallel look turned in, #186)
  void walk(double phase, double speed, double air, double lean, double sit, double look) {
    if (!GT.n) return; const int n = GT.n; const double L = D.thigh + D.shin, sp = hi(0, speed), go = clampd(sp / 0.9, 0, 1), run = clampd((sp - 2.2) / 1.6, 0, 1), f = (phase - fl(phase)) * n; air = clampd(air, 0, 1); sit = clampd(sit, 0, 1); lean = clampd(lean, -0.4, 0.4);
    const int i0 = (int)fl(f) % n, i1 = (i0 + 1) % n; const double u = f - fl(f); const Qt roll = turnAbout({0, 0, -1}, lean * 0.6); V3 d[NK]; const V3 *W = GT.f[0], *R = GT.f[1];
    for (int k = 0; k < NK; k++) { const V3 w = lerp(W[i0 * NK + k], W[i1 * NK + k], u), r = lerp(R[i0 * NK + k], R[i1 * NK + k], u); if (k == K_HIPS) { d[k] = lerp(lerp(w, r, run), GT.rest[k], 1 - go); continue; }
      V3 a = unit(lerp(unit(lerp(unit(w), unit(r), run)), GT.rest[k], 1 - go)); if (air && dot(TUCK[k], TUCK[k]) > 0) a = unit(lerp(a, unit(TUCK[k]), air)); if (sit) a = unit(lerp(a, unit(SIT[k]), sit)); d[k] = rot(a, roll); }
    if (reach_) for (int k = 0; k < 2; k++) for (int e = 0; e < 2; e++) d[(k ? K_UARML : K_UARMR) + e] = unit(V3{reach_[k * 6 + e * 3], reach_[k * 6 + e * 3 + 1], reach_[k * 6 + e * 3 + 2]}); // (where its arms point, given: a spectator's, tools/people/fans.mjs)
    V3 at = {d[K_HIPS].x * L, 0, d[K_HIPS].z * L}, J[2][3]; for (int k = 0; k < 2; k++) { const int o = k * 5; J[k][0] = at + d[K_HIPAX] * (SX[k] * D.hipW); J[k][1] = J[k][0] + d[K_THIGHR + o] * D.thigh; J[k][2] = J[k][1] + d[K_SHINR + o] * D.shin; }
    const double toe = 0.16 * L / 0.9; auto sole = [&](int k) { const double y = J[k][2].y; return lo(y - D.ankleH, y + d[k ? K_FOOTL : K_FOOTR].y * toe - 0.02); }; double y = floorY + d[K_HIPS].y * L * 0.98; const double gap = lo(sole(0), sole(1)) + y - floorY; if (!air && (sit > 0.5 || gap < 0 || gap < 0.05 * (1 - run * 0.6))) y -= gap;
    at.y += y; for (V3(&a)[3] : J) for (V3& b : a) b.y += y; p[B_HIPS] = at; q[B_HIPS] = basis(lerp(V3{0, 1, 0}, d[K_SPINE], 0.3), d[K_HIPAX]); spineQ = basis(d[K_SPINE], d[K_SHAX]); spineP = V3{0, 0.03, 0} + at; joints(spineQ, spineP); hip[0] = J[0][0]; hip[1] = J[1][0];
    p[B_SPINE] = spineP; q[B_SPINE] = spineQ; p[B_HEAD] = neck; q[B_HEAD] = basis(d[K_HEAD], d[K_SHAX]); if (look) q[B_HEAD] = mul(turnAbout({0, 1, 0}, look), q[B_HEAD]);
    auto pole = [](V3 S, V3 M, V3 T, V3 way) { const V3 e = M - lerp(S, T, 0.5); return dot(e, e) > 1e-6 ? e + way * 0.002 : way; }; // (towards the limb's middle joint)
    for (int k = 0; k < 2; k++) {
      const int o = k * 5; limb(J[k][0], J[k][2], D.thigh, D.shin, pole(J[k][0], J[k][1], J[k][2], {0, 0, -1}), IT[k], IS[k], 1); p[IP[k]] = rot({0, D.shin, 0}, q[IS[k]]) + p[IS[k]]; { const V3 Y = rot(unit(d[K_FOOTR + o]), turnAbout({0, 1, 0}, -SX[k] * TOES * (1 - go) * (1 - air) * (1 - sit))), Z = unit(V3{0, 1, 0} + Y * -Y.y); q[IP[k]] = turnOf(cross(Y, Z), Y, Z); }
      const V3 el = sh[k] + d[K_UARMR + o] * D.upper, wr = el + d[K_FARMR + o] * D.fore; limb(sh[k], wr, D.upper, D.fore, pole(sh[k], el, wr, {SX[k] * 0.2, 0, 1}), IU[k], IF[k], -1); const Qt fq = q[IF[k]]; const V3 Y = rot({0, 1, 0}, fq); V3 Z = {SX[k], 0, 0}; Z = unit(Z + Y * -dot(Z, Y)); const V3 X = cross(Y, Z); handOn(k); q[IH[k]] = turnOf(X, Y, Z);
      const V3 xf = rot({1, 0, 0}, fq); q[IF[k]] = mul(turnAbout(Y, jatan2(dot(cross(xf, X), Y), dot(xf, X)) / 2), fq);
    }
  }
};
constexpr double Rig::THIGH[3][2], Rig::CALF[3][2], Rig::UPPER[3][2], Rig::FORE[2][2];

// ---- made and handed over
static Person* person(const double* m, const V3* hip, int nHip, const V3* sp, const i32* spB, int nSp, const SBone* B, int nB) {
  Person* P = (Person*)halloc(sizeof(Person)); memset(P, 0, sizeof *P); memcpy(&P->m, m, sizeof(Measure)); for (Bent& b : P->kept) b.flex = Bent::NAN_; P->nHip = nHip; P->nSp = nSp; P->nB = nB;
  auto keep = [](const void* a, u32 n) { void* o = halloc(n + 16); memcpy(o, a, n); return o; }; P->hip = (V3*)keep(hip, nHip * sizeof(V3)); P->sp = (V3*)keep(sp, nSp * sizeof(V3)); P->spB = (i32*)keep(spB, nSp * 4); P->B = (SBone*)keep(B, nB * sizeof(SBone)); return P;
}
// (o: the obstacles, one after another: kind, body parts, margin, then its own numbers; l: the saddle's sections, then each loft round it: how many, then those)
static Rig* rigOf(Person* P, const double* set, const double* o, int nO, int lenO, const double* l, int lenL) {
  const u32 zO = sizeof(Rig) + 16, zN = zO + (nO + 3) * sizeof(Obs) + 16; Rig* R = (Rig*)halloc(zN + (lenO * 3 + lenL) * 8 + 16); memset(R, 0, zN); memcpy(&R->s, set, sizeof(Set)); R->ctl = (int)R->s.ctl; R->P = P; R->D = P->m.D; R->O = (Obs*)(((uptr)R + zO) & ~(uptr)15); R->nO = nO; double* at = (double*)((uptr)R + zN); memcpy(at, o, lenO * 8); double* more = at + lenO; double* L = at + lenO * 3; memcpy(L, l, lenL * 8);
  for (int i = 0; i < nO; i++) { Obs& b = R->O[i]; b.k = (int)at[0]; b.parts = (int)at[1]; b.margin = at[2]; at += 3;
    switch (b.k) { case O_PLANE: b.pl.n = V3{at[0], at[1], at[2]}; b.pl.d = at[3]; at += 4; break; case O_BOX: memcpy(&b.bx, at, sizeof b.bx); at += 15; break; case O_CAP: memcpy(&b.cap, at, sizeof b.cap); at += 7; break;
      case O_WELL: { memcpy(&b.w, at, 48); const int m = (int)b.w.nr, n = (int)b.w.np; b.w.ring = at + 6; double* bx = more; more += n * 2; for (int k = 0; k < n; k++) { const double x = at[6 + k * 3] - b.w.cx, z = at[8 + k * 3] - b.w.cz, d = hyp2(x, z); bx[k] = d ? x / d : 0; bx[n + k] = d ? z / d : 1; } b.w.bx = bx; b.w.bz = bx + n; at += 6 + m * n * 3; break; }
      default: memcpy(&b.t, at, 48); b.t.row = at + 6; at += 6 + (int)b.t.n * 6; } }
  auto loft = [&] { Loft f = {(Sect*)(L + 1), (int)L[0]}; L += 1 + f.n * 6; return f; }; const double* end = L + lenL; if (lenL) { R->saddle = loft(); while (L < end && R->nAround < 8) R->around[R->nAround++] = loft(); }
  const double none = __builtin_nan(""); R->gripA[0] = R->gripA[1] = R->floorY = R->seatY = R->legRest[0] = R->legRest[1] = none; R->rideSeatY = -0.08; R->held[0] = R->held[1] = 1; R->st.thr = 0.4; R->st.dt = 1 / 60.0; for (Qt& q : R->q) q = NOTURN; R->swing = NOTURN; R->col = V3{R->s.colx, R->s.coly, R->s.colz}; return R;
}
} }

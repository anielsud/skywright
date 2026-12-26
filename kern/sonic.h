// What speed and heat do to the air round a vehicle (ours or another player's), its numbers and its drawing (gfx/materials/sonic_low.mat): only seen, nothing here does damage. Each
// belongs to the flight's effects (Fx: fx.h), which drop it; drawn by effects.h.
//   the vapour cone round it near the speed of sound, thickest low down and in damp air, and what streams off its wings; the plasma round its nose, very fast or white-hot
//   the boom as it goes through Mach 1: two rings left behind (its bow's shock and its tail's), a burst of cloud blown outwards
//   how hot its skin is and which way the air meets it (out: its paint's glow reads them: src/sonic.js), and where hot air shimmers: behind its engines, round a hot nose
#pragma once
#include "craft.h"
#include "trails.h"
namespace game {
struct Shimmer { V3 a, b; double r, s; }; // (from a to b, r wide, how strong)
struct Sonic {
  enum { FWD, AXIS = 3, NOSE = 6, SKIN = 9, AMB, BOOM, MILE, VAPOUR, PLASMA, RINGS, LAST, KNOTS, OUTS }; // (out: which way it goes, which way it points, its nose, in the world; its skin and the coldest it looks, C; it boomed this step; the Mach number it first came to, or 0; how strong each shows, 0: not; how bright the shock diamonds in a flame are, for the speed; its rings, and how long the last has to go: tools)
  struct Ring { V3 p, v; Qt q; double t, r0, grow, a; }; struct Shell { M34 m; double k; V3 col; i32 on; }; static const int RINGS_MOST = 4, HOT = 24; static constexpr double RING_LIFE = 1.6;
  double out[OUTS], minZ, len, span, hgt, t, best, vapourI, plasmaI; i32 armed, nR, nH; Ring R[RINGS_MOST]; Shell vapour, plasma; Shimmer H[HOT];
  void make(double z0, double l, double s, double h, double mach) { memset((void*)this, 0, sizeof *this); minZ = z0; len = l; span = s; hgt = h; best = __builtin_floor(mach); out[FWD + 2] = out[AXIS + 2] = -1; }
  V3 fwd() const { return game::get(out + FWD); }
  void boom(Fx& F, const Head& h) {
    const V3 f = fwd(), x = {h.xx, h.xy, h.xz}, v = {h.vx, h.vy, h.vz}; const Qt q = craft::fromTo({0, 0, 1}, f); const double w = hi(span, 3);
    // (they are dragged along with it and slide back past the chase camera; the tail's a moment after)
    for (int k = 0; k < 2; k++) { if (nR == RINGS_MOST) memmove(R, R + 1, sizeof(Ring) * --nR); const double late = k ? 0.14 : 0; R[nR++] = {x + v * -late, v * 0.86, q, -late, w * 1.2, k ? 110.0 : 140.0, 0}; }
    const V3 a = unit(cross(f, ab(f.y) < 0.9 ? V3{0, 1, 0} : V3{1, 0, 0})), b = cross(f, a);
    for (int i = 0; i < 28; i++) { const double th = i / 28.0 * PI * 2; const V3 d = a * fcos(th) + b * fsin(th), p = x + d * w, u = d * (35 + rnd() * 20) + v * 0.6; F.smoke.add(p.x, p.y, p.z, u.x, u.y, u.z, 1.3, 3, 11, 1, 1, 1, 0.5, 1.4, 0); }
    out[BOOM] = 1; out[RINGS] = nR; out[LAST] = RING_LIFE + 0.14;
  }
  // seen: whether it's there at all; damp: how much the weather adds to the air's; lit: the clouds' colour, or 0
  void step(Fx& F, const Vehicle& A, double dt, bool seen, double damp, const float* lit) {
    const Head& h = A.h; t += dt; out[BOOM] = out[MILE] = 0; const bool dead = h.dead || !seen; const double air = h.airFx, M = dead ? 0 : h.mach, C = h.skinC; out[KNOTS] = 0.45 + 0.55 * smooth(0.6, 1.4, M); const V3 x = {h.xx, h.xy, h.xz}, v = {h.vx, h.vy, h.vz}, axis = rot({0, 0, -1}, {h.qx, h.qy, h.qz, h.qw}), nose = x + axis * -minZ;
    const double V = game::len(v); if (V > 1) { const V3 f = v * (1 / V); memcpy(out + FWD, &f, 24); } out[SKIN] = dead ? -300 : C; out[AMB] = lo(C, 15); memcpy(out + AXIS, &axis, 24); memcpy(out + NOSE, &nose, 24); const V3 f = fwd();
    // ---- the boom. (coming into sight supersonic isn't one; and there's nothing to boom in, nor any milestone, where there's no air)
    if (dead) armed = 0; else if (air < 0.05); else if (M < 0.95) armed = 1; else if (M >= 1 && armed) { armed = 0; boom(F, h); }
    const double whole = __builtin_floor(M); if (whole > best && air >= 0.05) { if (whole >= 2) out[MILE] = whole; best = whole; }
    // ---- the vapour cone, and what condenses off the wings
    const double hum = clampd(0.4 + 0.6 * (1 - x.y / 7000) + damp, 0.35, 1.2), band = smooth(0.86, 0.97, M) * (1 - smooth(1.04, 1.16, M)); vapourI += (band * hum * air - vapourI) * lo(1, dt * 8); const Qt q = craft::fromTo({0, 1, 0}, f * -1);
    vapour.on = vapourI > 0.01 && !dead; if (vapour.on) {
      const double r = hi(span * 0.62, hgt * 1.6); vapour.m = craft::linear(q, x + f * lo(len * 0.15, -minZ * 0.5), {r, len * 0.42, r}); vapour.k = vapourI * 0.95; if (lit) { const auto c = [&](int i) { return (lit[i] + (1 - lit[i]) * 0.6) * 1.15; }; vapour.col = {c(0), c(1), c(2)}; } else if (vapour.col.x == 0) vapour.col = {1, 1, 1};
      if (rnd() < vapourI * 1.5) { int n = 0, k = 0; for (int i = 0; i < A.np; i++) n += A.P[i].alive && A.P[i].s1 > A.P[i].s0; int w = (int)(rnd() * n); for (; k < A.np; k++) if (A.P[k].alive && A.P[k].s1 > A.P[k].s0 && !w--) break;
        if (n) { const Part& p = A.P[k]; const Surf& s = A.S[(int)p.s0 + (int)(rnd() * (p.s1 - p.s0))]; const V3 o = Wake::point(h, {s.px, s.py, s.pz}), u = v * 0.93; F.smoke.add(o.x, o.y, o.z, u.x, u.y, u.z, 0.35, 1.2, 3.5, 1, 1, 1, 0.45 * vapourI, 0.5, 0); } }
    }
    // ---- the plasma
    const double pl = dead ? 0 : hi(smooth(4.2, 6, M), smooth(950, 1500, C) * smooth(3, 4, M)) * air; plasmaI += (pl - plasmaI) * lo(1, dt * 4);
    plasma.on = plasmaI > 0.01; if (plasma.on) { const double r = hi(span * 0.45, hgt * 1.6), g = smooth(5.5, 9, M); plasma.m = craft::linear(q, x + f * (-minZ + 0.6), {r, len * 0.9, r}); plasma.k = plasmaI * (0.4 + 0.08 * fsin(t * 37)); plasma.col = {mix(2.4, 2, g), mix(0.9 + 0.3 * fsin(t * 3), 0.6, g), mix(0.35, 2.4, g)}; }
    // ---- the rings, spreading as they fade
    int n = 0; double last = 0; for (int i = 0; i < nR; i++) { Ring r = R[i]; r.t += dt; if (!(r.t < RING_LIFE)) continue; const double k = hi(0, r.t) / RING_LIFE, u = 1 - k; r.p = r.p + r.v * dt; r.a = r.t < 0 ? 0 : 0.6 * u * sq(u) * lo(1, r.t * 12); last = hi(last, RING_LIFE - r.t); R[n++] = r; } nR = n;
    out[VAPOUR] = vapour.on ? vapourI : 0; out[PLASMA] = plasma.on ? plasmaI : 0; out[RINGS] = nR; out[LAST] = last;
    // ---- the hot air
    nH = 0; if (dead) return; const auto hot = [&](V3 a, V3 b, double r, double s) { if (s >= 0.02 && nH < HOT) H[nH++] = {a, b, r, s}; };
    for (int i = 0; i < A.ne; i++) { const Eng& e = A.En[i]; const Part& p = A.P[(int)e.part]; if (!p.alive || (e.type != E_JET && e.type != E_ROCKET)) continue; const double k = e.type == E_ROCKET ? (e.burning ? 1 : 0) : e.spoolT * 0.55 + (e.abOn ? 0.45 : 0); if (k < 0.05) continue;
      const double r = hi(0.3, hi(p.sx, p.sy) * 0.5); const V3 o = {e.px, e.py, e.pz}, d = {e.dx, e.dy, e.dz}; hot(Wake::point(h, o + d * (-p.sz * 0.5)), Wake::point(h, o + d * (-p.sz * 0.5 - r * (5 + 6 * k))), r * 1.4, k); }
    const double k = smooth(60, 500, C); if (k > 0) { const V3 o = x + f * -minZ; hot(o + f * (-len * 0.1), o + f * (-len * 0.7), hi(span, 2) * 0.7, k * 0.8); }
  }
  // the four most seen of its places of hot air on the screen of a camera at `at` (its matrices, columns): two ends (0 to 1), how wide, how strong -> how many
  int haze(const double* at, const double* view, const double* proj, float* o) const {
    struct Seg { double x[4], r, s; } S[HOT]; int n = 0; const V3 eye = {at[12], at[13], at[14]}, ahead = unit(V3{-at[8], -at[9], -at[10]}); const double tall = 1 / proj[5];
    const auto put = [&](V3 p, double* q) { double e[4], c[4]; for (int i = 0; i < 4; i++) e[i] = view[i] * p.x + view[4 + i] * p.y + view[8 + i] * p.z + view[12 + i]; for (int i = 0; i < 4; i++) c[i] = proj[i] * e[0] + proj[4 + i] * e[1] + proj[8 + i] * e[2] + proj[12 + i] * e[3]; q[0] = c[0] / c[3]; q[1] = c[1] / c[3]; };
    for (int i = 0; i < nH; i++) {
      const Shimmer& h = H[i]; const double d0 = dot(h.a - eye, ahead), d1 = dot(h.b - eye, ahead); if (d0 < h.r * 3 + 2 || d1 < h.r * 3 + 2) continue; /* (both ends well in front of it, or one is thrown right across the screen) */
      Seg s; put(h.a, s.x); put(h.b, s.x + 2); s.r = h.r / (lo(d0, d1) * tall) * 0.5; s.s = lo(1, h.s); if (!(s.r >= 0.003 && s.r <= 0.25 && hyp2(s.x[0] - s.x[2], s.x[1] - s.x[3]) <= 1.2)) continue; int k = n++; for (; k > 0 && S[k - 1].s * S[k - 1].r < s.s * s.r; k--) S[k] = S[k - 1]; S[k] = s;
    }
    if (n > 4) n = 4; for (int i = 0; i < n; i++) { for (int k = 0; k < 4; k++) *o++ = (float)(S[i].x[k] * 0.5 + 0.5); *o++ = (float)S[i].r; *o++ = (float)S[i].s; } return n;
  }
};
// ---- how they are drawn: as many of each kind as show at once, whosever they are
struct SonicDrawn {
  struct One { u32 mi, d; float sh[4], col[3], m[16]; }; struct Kind { Row<One> L; i32 n, mat, rank; }; u32 cone, ring; Kind K_[3]; enum { CONE, SHEATH, RING }; // (n: how many show this frame)
  static u32 shape(Kit& K, const float* p, const float* uv, const float* n, int nv, const u16* ix, int nix) {
    static const Attr A[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {UV0, 1, F32 | 1, 0, 0, 8}, {CUSTOM0, 2, F32 | 2, 0, 0, 12}}; const Buf B[3] = {{p, (u32)nv * 12}, {uv, (u32)nv * 8}, {n, (u32)nv * 12}}; return K.mesh(nv, A, 3, B, 3, ix, nix, {{0, 0.5f, 0}, {1.1f, 0.6f, 1.1f}});
  }
  // a bell round it, y from its front edge (0) to its back (1)
  void bell(Kit& K) {
    static const double P[6][2] = {{0.5, 0}, {0.74, 0.07}, {0.9, 0.22}, {0.98, 0.45}, {1.02, 0.72}, {1.05, 1}}; static const int S = 40, NP = 6, NV = (S + 1) * NP; double N[NP][2], px = 0, py = 0;
    for (int j = 0; j < NP; j++) { if (j == NP - 1) { N[j][0] = px; N[j][1] = py; break; } const double nx = P[j + 1][1] - P[j][1], ny = -(P[j + 1][0] - P[j][0]), x = nx + px, y = ny + py, l = hyp2(x, y); N[j][0] = x / l; N[j][1] = y / l; px = nx; py = ny; }
    float *p = anew<float>(NV * 3), *n = anew<float>(NV * 3), *uv = anew<float>(NV * 2), *a = p, *b = n, *c = uv; u16 *ix = anew<u16>(S * (NP - 1) * 6), *q = ix;
    for (int i = 0; i <= S; i++) { const double f = i * (1.0 / S) * PI * 2, s = fsin(f), k = fcos(f); for (int j = 0; j < NP; j++) { *a++ = (float)(P[j][0] * s); *a++ = (float)P[j][1]; *a++ = (float)(P[j][0] * k); *b++ = (float)(N[j][0] * s); *b++ = (float)N[j][1]; *b++ = (float)(N[j][0] * k); *c++ = (float)i / S; *c++ = (float)j / (NP - 1); } }
    for (int i = 0; i < S; i++) for (int j = 0; j < NP - 1; j++) { const int o = j + i * NP; const int t[6] = {o, o + NP, o + 1, o + NP + 1, o + 1, o + NP}; for (const int k : t) *q++ = (u16)k; } cone = shape(K, p, uv, n, NV, ix, S * (NP - 1) * 6);
  }
  void hoop(Kit& K) {
    static const int S = 72, NV = (S + 1) * 2; float *p = anew<float>(NV * 3), *n = azero<float>(NV * 3), *uv = anew<float>(NV * 2); u16 *ix = anew<u16>(S * 6), *q = ix;
    for (int j = 0; j < 2; j++) for (int i = 0; i <= S; i++) { const int k = j * (S + 1) + i; const double r = j ? 1 : 0.55, f = (double)i / S * PI * 2, x = r * fcos(f), y = r * fsin(f); p[k * 3] = (float)x; p[k * 3 + 1] = (float)y; p[k * 3 + 2] = 0; n[k * 3 + 2] = 1; uv[k * 2] = (float)((x + 1) / 2); uv[k * 2 + 1] = (float)((y + 1) / 2); }
    for (int i = 0; i < S; i++) { const int t[6] = {i, i + S + 1, i + 1, i + S + 1, i + S + 2, i + 1}; for (const int k : t) *q++ = (u16)k; } ring = shape(K, p, uv, n, NV, ix, S * 6);
  }
  void one(Kit& K, int kind, const M34& at, const float* sh, V3 c) {
    Kind& k = K_[kind]; if (k.n == k.L.n) { u32& mesh = kind == RING ? ring : cone; if (!mesh) { if (kind == RING) hoop(K); else bell(K); } One o; memset(&o, 0, sizeof o); o.mi = K.mi(k.mat); Kit::How w; w.cull = false; o.d = K.draw(mesh, o.mi, w); Kit::rank(o.d, OVERLAID, k.rank); o.sh[0] = o.col[0] = -1; k.L.push(o); }
    One& o = k.L.p[k.n++]; float m[16]; columns(at, m); const float col[3] = {(float)c.x, (float)c.y, (float)c.z}; if (differ(m, o.m, 16)) { memcpy(o.m, m, 64); Kit::place(o.d, m); } if (differ(sh, o.sh, 4)) { memcpy(o.sh, sh, 16); Kit::put4(o.mi, par::sonic_low::sh, sh); } if (differ(col, o.col, 3)) { memcpy(o.col, col, 12); Kit::put3(o.mi, par::sonic_low::col, col); } K.show(o.d, true);
  }
  void frame(Kit& K, const Row<Sonic*>& L, bool on) {
    if (!K_[0].mat) { static const int M[3] = {mat::sonic_shell_low, mat::sonic_plasma_low, mat::sonic_ring_low}, R[3] = {4, 6, 4}; for (int i = 0; i < 3; i++) { K_[i].mat = M[i]; K_[i].rank = R[i]; } } for (Kind& k : K_) k.n = 0;
    if (on) for (int i = 0; i < L.n; i++) {
      const Sonic& X = *L.p[i]; if (X.vapour.on) { const float s[4] = {(float)X.vapour.k, (float)X.t, 0, 0}; one(K, CONE, X.vapour.m, s, X.vapour.col); } if (X.plasma.on) { const float s[4] = {(float)X.plasma.k, (float)X.t, 1, 0}; one(K, SHEATH, X.plasma.m, s, X.plasma.col); }
      for (int r = 0; r < X.nR; r++) { const Sonic::Ring& q = X.R[r]; if (q.t < 0) continue; const float s[4] = {0, 0, 0, (float)q.a}; const double k = q.r0 + q.grow * fpow(q.t / Sonic::RING_LIFE, 0.55); one(K, RING, craft::linear(q.q, q.p, {k, k, k}), s, {1, 1, 1}); }
    }
    for (const Kind& k : K_) for (int i = k.n; i < k.L.n; i++) K.show(k.L.p[i].d, false);
  }
  void free() { for (Kind& k : K_) hfree(k.L.p); }
};
// one vehicle's, from now on (minZ: its nose, len, span, hgt: its size, as designed, about its middle), and no more of it; a step (d, n: its block); a boom now
// a vehicle's size as designed, about its middle (d, n: its block; all its parts but the tyres): o: its nose, its length, its width and height either side (one of no parts: a box of its radius)
EX(sonicSize) void sonicSize(double* d, const i32* n, double radius, double* o) {
  Vehicle A = vehicleAt(d, n); V3 a = {INF, INF, INF}, b = {-INF, -INF, -INF}; for (int k = 0; k < A.np; k++) { V3 l, g; made::boxOf(A, k, false, l, g); a = {lo(a.x, l.x), lo(a.y, l.y), lo(a.z, l.z)}; b = {hi(b.x, g.x), hi(b.y, g.y), hi(b.z, g.z)}; }
  const V3 c = {A.h.comx, A.h.comy, A.h.comz}; const bool none = !(a.z <= b.z); const double z0 = none ? -radius : a.z - c.z; o[0] = z0; o[1] = hi(2, (none ? radius : b.z - c.z) - z0); o[2] = none ? 0.5 : hi(0.5, hi(c.x - a.x, b.x - c.x)); o[3] = none ? 0.5 : hi(0.5, hi(c.y - a.y, b.y - c.y)); }
EX(sonicNew) Sonic* sonicNew(Fx* F, double minZ, double len, double span, double hgt, double mach) { Sonic* S = (Sonic*)halloc(sizeof(Sonic)); S->make(minZ, len, span, hgt, mach); F->sonics.push(S); return S; }
EX(sonicEnd) void sonicEnd(Fx* F, Sonic* S) { Row<Sonic*>& L = F->sonics; for (int i = 0; i < L.n; i++) if (L.p[i] == S) { L.p[i] = L.p[--L.n]; hfree(S); return; } }
EX(sonicStep) void sonicStep(Fx* F, Sonic* S, double* d, const i32* n, double dt, int seen, double damp, int cloudy, float r, float g, float b) { const float c[3] = {r, g, b}; S->step(*F, vehicleAt(d, n), dt, seen, damp, cloudy ? c : 0); }
EX(sonicBoom) void sonicBoom(Fx* F, Sonic* S, double* d, const i32* n) { S->boom(*F, vehicleAt(d, n).h); S->out[Sonic::BOOM] = 0; }
}

// A vehicle's running lights: which of them are lit and how strongly (Nav; src/navLights.js says where they are on it), and the landing lights at night, as they are drawn (Beams, gfx/materials/landing_low.mat): the beams in the air in front of the lamps, and the pool of light the main one
// throws on the ground: ONE quad lying on it under the lamp's cone, placed each frame it is lit where the cone's lower edge meets what is drawn there (world.h groundAt),
// over all the ground the cone lights. In the World's module, whose ground it lies on. The page's side: src/gfx/layers/lights.js.
#pragma once
#include "pen.h"
#include "flight.h"
#include "craft.h"
namespace game {
// the light the landing lamps throw on the ground, one between them: how strong now (0: out), its place and what it looks at in the vehicle's frame, how far it reaches, how fast it fades, half its cone's angle, how much of its edge is soft, its colour
struct Lamp { double power, at[3], to[3], reach, decay, angle, soft, col[3]; };
struct Ray { double lit, col[3], k, m[16]; }; // (a beam: its colour and strength, its place in the vehicle's frame)
struct Nav {
  static constexpr int LAMPS = 24, RAYS = 8, LANDING = 3; struct Bulb { i32 kind, part; }; // (kind: 0 steady, 1 a strobe, 2 a beacon, LANDING; part: whose it is, -1 nobody's)
  double land, shines; Lamp spot; Ray ray[RAYS]; float on[LAMPS]; Bulb bulb[LAMPS]; i32 n, nRay, spots, car, of[RAYS]; double full, agl, aglT; // (land: how far the landing lights are up; shines: a beam or the light on the ground shows; spots: it throws one, at full `full`; of: whose beam each is)
  // want: 0..1 the landing lights (NaN: as they are); A: the vehicle (0: a hand-made one, all of it there); night 0..1; fog: how thick. -> whether a lamp's changed
  bool frame(double dt, double want, bool dead, double night, double fog, const Vehicle* A) {
    if (want == want) land += (want - land) * lo(1, dt * 4); bool other = false, lit = false;
    for (int i = 0; i < n; i++) { const Bulb& b = bulb[i]; const double v = dead || (A && b.part >= 0 && A->P[b.part].alive == 0) ? 0 : b.kind == LANDING ? land : 1; if (ab(on[i] - v) > 0.004 || (v != on[i] && (v == 0 || v == 1))) { on[i] = (float)v; other = true; } lit |= b.kind == LANDING && on[i] > 0; }
    shines = 0; const double haze = clampd(fog / 2.7e-5, 1, 4); for (int i = 0; i < nRay; i++) { Ray& r = ray[i]; r.k = on[of[i]] * night * (0.05 + 0.03 * haze); r.lit = r.k > 0.002; if (r.lit != 0) shines = 1; } // (murk shows the beam)
    if (spots) { spot.power = full * (lit ? land : 0) * night; if (spot.power > 0) shines = 1; } return other;
  }
  // a vehicle that flies or drives: the landing lights with the gear down (one that folds) or low (below 300 m or so), a car's headlights after dark; all of it off on a wreck
  bool fly(const Vehicle& A, double dt, double night, double fog) {
    const Head& h = A.h; aglT -= dt; if (aglT <= 0) { aglT = 0.3; agl = h.xy - groundAt(h.xx, h.xz, INF).h; }
    return frame(dt, car ? night > 0.3 : (h.hasRetract != 0 && h.gearDown != 0) || agl < 300, h.dead != 0, night, fog, &A);
  }
};
EX(nvSize) int nvSize() { return sizeof(Nav); }
// lamps: n of them, 12 numbers each: kind, part, place, way (made one long), size, colour. A beam in front of each landing light (brightest along its axis, as long as the lamp is big); spot: it throws
// their light on the ground too, from between them towards where the first looks. nose: how far forward the model reaches (NaN: not known); kind: what they're on (nvKind). Low lamps light the ground close by: a car's headlights and a helicopter's
// searchlight are much weaker than an airliner's
enum { ON_PLANE, ON_HELI, ON_CAR, ON_BIKE }; // (build/lamps.h's)
EX(nvKind) int nvKind(double* d, const i32* n) { const Vehicle A = vehicleAt(d, n); bool wing = false; for (int k = 0; k < A.np; k++) wing |= A.P[k].wing != 0; return A.h.isHeli != 0 ? ON_HELI : A.h.isBike != 0 ? ON_BIKE : A.h.isCar != 0 && !wing ? ON_CAR : ON_PLANE; }
EX(nvNew) void nvNew(Nav* N, const double* l, int n, int spot, double nose, int kind) {
  const bool car = kind == ON_CAR || kind == ON_BIKE; const double full = car ? 900 : kind == ON_HELI ? 1500 : 12000, r = 1, g = 0.8713671191987972, b = 0.6866853124353135; /* (0xfff0d8) */
  N->n = n < Nav::LAMPS ? n : Nav::LAMPS; N->nRay = 0; V3 c = {0, 0, 0}, first = {0, -0.1, -1}; int nl = 0;
  for (int i = 0; i < n; i++, l += 12) {
    if (i < N->n) N->bulb[i] = {(i32)l[0], (i32)l[1]}; if ((int)l[0] != Nav::LANDING) continue; const V3 p = {l[2], l[3], l[4]}, d = {l[5], l[6], l[7]}; c = c + p; if (!nl++) first = d; if (N->nRay >= Nav::RAYS) continue;
    const double len = 70 * sq(l[8]), w = len * 0.2; const M34 m = craft::linear(craft::fromTo({0, 0, 1}, d), p, {w, w, len}); Ray& q = N->ray[N->nRay]; N->of[N->nRay++] = i; q = {0, {l[9], l[10], l[11]}, 0, {}}; for (int k = 0; k < 4; k++) { for (int a = 0; a < 3; a++) q.m[k * 4 + a] = m.m[a * 4 + k]; q.m[k * 4 + 3] = k == 3; }
  }
  if (spot) {
    c = c * (1.0 / (nl > 1 ? nl : 1)); if (nose == nose) c.z = lo(c.z, nose - 0.5); // (out in front of the nose: it must not light up its own plane)
    first.y -= 0.03; const V3 at = c + unit(first) * 50; const double s[14] = {0, c.x, c.y, c.z, at.x, at.y, at.z, 1600, 1.6, 0.3, 0.6, r, g, b}; static_assert(sizeof(Lamp) == sizeof s); memcpy(&N->spot, s, sizeof s); N->spots = 1; }
  N->full = full; N->car = car; for (int i = 0; i < N->n; i++) N->on[i] = N->bulb[i].kind == Nav::LANDING ? 0 : 1; }
EX(nvFrame) int nvFrame(Nav* N, double dt, double want, int dead, double night, double fog) { return N->frame(dt, want, dead, night, fog, 0); }
EX(nvFly) int nvFly(Nav* N, double* d, const i32* n, double dt, double night, double fog) { return N->fly(vehicleAt(d, n), dt, night, fog); }
EX(nvOn) const float* nvOn(const Nav* N) { return N->on; }

// (the beams of one vehicle's lamps, and the light on the ground: made at the first frame)
struct Beams : Kit {
  struct Beam { u32 mi, d; float is[4], at[16]; } b[Nav::RAYS]; i32 nb; Beam pool; float is[15];
  u32 shape(int n, const float* pos, const float* uv, const float* nor, const u16* ix, int ni) {
    static const Attr A[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {UV0, 1, F32 | 1, 0, 0, 8}, {CUSTOM0, 2, F32 | 2, 0, 0, 12}}; const Buf B[3] = {{pos, (u32)n * 12}, {uv, (u32)n * 8}, {nor, (u32)n * 12}}; return mesh(n, A, 3, B, 3, ix, ni, {{0, 0, 0.5f}, {1, 1, 0.5f}});
  }
  // a cone along z, its radius 1 where it begins and 0.02 at 1, open at both ends (uv: round it, along it); a 2 x 2 square lying flat
  void build(const Nav& N) {
    static const int R = 20, M = (R + 1) * 2; float pos[M * 3], nor[M * 3], uv[M * 2]; u16 ix[R * 6], *q = ix; const double l = hyp2(1, 0.98);
    for (int k = 0; k < 2; k++) for (int i = 0; i <= R; i++) { const int v = k * (R + 1) + i; const double a = (double)i / R * PI * 2, s = fsin(a), c = fcos(a), r = k ? 0.02 : 1; float *p = pos + v * 3, *n = nor + v * 3; p[0] = (float)(r * s); p[1] = (float)(r * c); p[2] = (float)k; n[0] = (float)(s / l); n[1] = (float)(c / l); n[2] = (float)(0.98 / l); uv[v * 2] = (float)((double)i / R); uv[v * 2 + 1] = (float)k; }
    for (int i = 0; i < R; i++) { const int a = i, b = i + R + 1, t[6] = {a, b, a + 1, b, b + 1, a + 1}; for (const int c : t) *q++ = (u16)c; }
    static const float NONE[15] = {0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0}, FIRST[15] = {0, 0, 0, 0, 0, -1, 0, 1, 0.9f, 0.95f, 1.6f, 0, 1, 1, 1}, FLAT[12] = {-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1}, UP[12] = {0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0}, FUV[8] = {0, 1, 1, 1, 0, 0, 1, 0}; static const u16 FIX[6] = {0, 2, 1, 2, 3, 1};
    nb = N.nRay; u32 cone = 0; for (int i = 0; i < nb; i++) { if (!cone) cone = shape(M, far(pos, M * 3), far(uv, M * 2), far(nor, M * 3), far(ix, R * 6), R * 6); Beam& w = b[i]; make(w, cone, mat::landing_beam_low, 8); put4(w.mi, par::landing_low::beam, w.is); lampOf(w.mi, NONE, 0); }
    make(pool, shape(4, FLAT, FUV, UP, FIX, 6), mat::landing_pool_low, 0); offset(pool.mi, -2, -8); // (before what else is see-through: it lights the ground, not what is in the air; past the runway's markings, 0.05 m over the ground and pushed forward (-1, -4): at theirs, rounding would decide which is seen)
    memcpy(is, FIRST, 60); lampOf(pool.mi, FIRST, 0);
  }
  template <class T> static const T* far(const T* p, int n) { T* q = anew<T>(n); memcpy(q, p, (u32)n * sizeof(T)); return q; } // (where it lies till the frame's records are read: pen.h data)
  void make(Beam& q, u32 m, int mat, int place) { q = {}; q.mi = mi(mat); How h; h.cull = false; h.cast = true; q.d = draw(m, q.mi, h); rank(q.d, build::THROUGH, place); memcpy(q.at, UNIT, 64); }
  static double over(V3 p) { return p.y - gridAt(p.x, p.z); }
  // how far along d from o the ground is (coarse steps, then halved); -1: not within its reach
  static double reaches(V3 o, V3 d, double reach) {
    double a = 0; if (over(o) <= 0) return -1; for (double s = 8; s <= reach; s *= 1.25) { if (over(o + d * s) <= 0) { double b = s; for (int k = 0; k < 8; k++) { const double m = (a + b) / 2; if (over(o + d * m) > 0) a = m; else b = m; } return b; } a = s; } return -1;
  }
  static V3 aside(V3 d) { const V3 q = V3{0, 1, 0} + d * -d.y; return dot(q, q) < 1e-6 ? V3{1, 0, 0} : unit(q); } // (straight up, square to d)
  // the pool's rectangle on the ground plane at y0: along the lamp's heading, from the nearest to the farthest ground its cone lights (its rim, 12 rays; one that never comes down: at `far`), out to where the light has faded below a 255th after the tone curve (the pool's own falloff, landing_low.mat), so that no edge of the quad cuts the light
  static bool footprint(V3 p, V3 d, const Lamp& L, double y0, double reach, float* M) {
    const double h = p.y - y0; if (h <= 0.05) return false; const double far = lo(reach, fpow(L.power * (0.12 / 3.141592653589793) * h / 4e-4, 1 / (L.decay + 1))); V3 f = {d.x, 0, d.z}; f = dot(f, f) < 1e-8 ? V3{0, 0, -1} : unit(f); const V3 r = {-f.z, 0, f.x}, q = aside(d), e = cross(d, q);
    const double ca = fcos(L.angle), sa = fsin(L.angle); double f0 = INF, f1 = -INF, r0 = INF, r1 = -INF;
    for (int k = 0; k < 12; k++) { const double t = k * 3.141592653589793 / 6; const V3 v = d * ca + q * (fcos(t) * sa) + e * (fsin(t) * sa); const double hl = hyp2(v.x, v.z); double m = v.y < -1e-4 ? h / -v.y : INF; if (m * hl > far) m = hl > 1e-4 ? far / hl : 0; const double a = (v.x * f.x + v.z * f.z) * m, b = (v.x * r.x + v.z * r.z) * m; f0 = lo(f0, a); f1 = hi(f1, a); r0 = lo(r0, b); r1 = hi(r1, b); }
    f0 = hi(0, f0) - 2; f1 += 2; r0 -= 2; r1 += 2; // (a margin: at the cone's rim its light is 0)
    const double cf = (f0 + f1) / 2, cr = (r0 + r1) / 2, hf = (f1 - f0) / 2, hr = (r1 - r0) / 2; const double o[16] = {r.x * hr, 0, r.z * hr, 0, 0, 1, 0, 0, f.x * hf, 0, f.z * hf, 0, p.x + f.x * cf + r.x * cr, y0 + 0.05, p.z + f.z * cf + r.z * cr, 1}; for (int k = 0; k < 16; k++) M[k] = (float)o[k]; return true;
  }
  static V3 through(const double* m, const double* p) { return {m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]}; }
  void put(Beam& q, const float* at) { if (!differ(at, q.at, 16)) return; memcpy(q.at, at, 64); place(q.d, at); }
  // root: the vehicle's matrix
  void frame(const Nav& N, bool on, const double* m) {
    if (!pool.d) build(N); const Lamp& L = N.spot; const Ray* R = N.ray;
    for (int i = 0; i < nb; i++) { Beam& q = b[i]; const Ray& r = R[i]; const bool v = on && r.lit != 0; show(q.d, v); if (!v) continue; const float g[4] = {(float)r.col[0], (float)r.col[1], (float)r.col[2], (float)r.k}; if (differ(g, q.is, 4)) { memcpy(q.is, g, 16); put4(q.mi, par::landing_low::beam, g); }
      float at[16]; for (int c = 0; c < 4; c++) for (int e = 0; e < 4; e++) at[c * 4 + e] = (float)(m[e] * r.m[c * 4] + m[4 + e] * r.m[c * 4 + 1] + m[8 + e] * r.m[c * 4 + 2] + m[12 + e] * r.m[c * 4 + 3]); put(q, at); }
    float at[16]; bool lit = on && L.power > 0; if (lit) {
      const V3 p = through(m, L.at), d = unit(through(m, L.to) - p), low = unit(d * fcos(L.angle) + aside(d) * -fsin(L.angle)); const double reach = L.reach ? L.reach : 1600, sl = reaches(p, low, reach), s = sl >= 0 ? sl : reaches(p, d, reach); // (the cone's lower edge: the brightest, nearest ground; else its middle)
      lit = s >= 0; if (lit) { const V3 g = p + (sl >= 0 ? low : d) * s; lit = footprint(p, d, L, groundAt(g.x, g.z, p.y).h, reach, at); }
      if (lit) { put(pool, at); const float v[15] = {(float)p.x, (float)p.y, (float)p.z, (float)L.power, (float)d.x, (float)d.y, (float)d.z, (float)reach, (float)fcos(L.angle), (float)fcos(L.angle * (1 - L.soft)), (float)L.decay, 0, (float)L.col[0], (float)L.col[1], (float)L.col[2]}; lampOf(pool.mi, v, is); } }
    show(pool.d, lit); end();
  }
  // the pool's lamp: what differs from `was`
  static void lampOf(u32 mi, const float* v, float* was) { static const int P[3] = {par::landing_low::spotP, par::landing_low::spotD, par::landing_low::spotC}; for (int k = 0; k < 3; k++) if (!was || differ(v + k * 4, was + k * 4, 4)) put4(mi, P[k], v + k * 4); if (!was || differ(v + 12, was + 12, 3)) put3(mi, par::landing_low::spotCol, v + 12); if (was) memcpy(was, v, 60); }
};
}

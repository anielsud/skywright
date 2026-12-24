// The landing lights at night, as they are drawn (gfx/materials/landing_low.mat): the beams in the air in front of the lamps, and the pool of light the main one
// throws on the ground: ONE quad lying on it under the lamp's cone, placed each frame it is lit where the cone's lower edge meets what is drawn there (world.h groundAt),
// over all the ground the cone lights. In the World's module, whose ground it lies on. The page's side: src/gfx/layers/lights.js.
#pragma once
#include "pen.h"
#include "world.h"
namespace game {
// a frame, from the page: whether they show; the vehicle's matrix; the lamp: how strong (0: out), its place and what it looks at in the vehicle's frame, how far it reaches, how fast it fades, half its cone's angle, how much of its edge is soft, its colour
struct Lamp { double on, root[16], power, at[3], to[3], reach, decay, angle, soft, col[3]; };
struct Ray { double lit, col[3], k, m[16]; }; // (a beam: its colour and strength, its place in the vehicle's frame)

struct Beams : Kit {
  struct Beam { u32 mi, d; float is[4], at[16]; } *b; i32 nb; Beam pool; float is[15];
  u32 shape(int n, const float* pos, const float* uv, const float* nor, const u16* ix, int ni) {
    static const Attr A[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {UV0, 1, F32 | 1, 0, 0, 8}, {CUSTOM0, 2, F32 | 2, 0, 0, 12}}; const Buf B[3] = {{pos, (u32)n * 12}, {uv, (u32)n * 8}, {nor, (u32)n * 12}}; return mesh(n, A, 3, B, 3, ix, ni, {{0, 0, 0.5f}, {1, 1, 0.5f}});
  }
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
  void frame(const Lamp& L, const Ray* R) {
    const bool on = L.on != 0; const double* m = L.root;
    for (int i = 0; i < nb; i++) { Beam& q = b[i]; const Ray& r = R[i]; const bool v = on && r.lit; show(q.d, v); if (!v) continue; const float g[4] = {(float)r.col[0], (float)r.col[1], (float)r.col[2], (float)r.k}; if (differ(g, q.is, 4)) { memcpy(q.is, g, 16); put4(q.mi, par::landing_low::beam, g); }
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
EX(beamsNew) Beams* beamsNew(int n) { Beams* B = (Beams*)halloc(sizeof(Beams)); memset(B, 0, sizeof *B); B->nb = n; B->b = (Beams::Beam*)halloc(n * sizeof(Beams::Beam) + 8); memset(B->b, 0, n * sizeof(Beams::Beam)); return B; }
// the two shapes, a unit cone along z and a 2 x 2 quad on the ground: the vertices and corners of each; their lists one after the other
EX(beamsMake) void beamsMake(Beams* B, const i32* n, const float* pos, const float* uv, const float* nor, const u16* ix) {
  static const float NONE[15] = {0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0}, FIRST[15] = {0, 0, 0, 0, 0, -1, 0, 1, 0.9f, 0.95f, 1.6f, 0, 1, 1, 1}; u32 cone = 0;
  for (int i = 0; i < B->nb; i++) { if (!cone) cone = B->shape(n[0], pos, uv, nor, ix, n[1]); Beams::Beam& q = B->b[i]; B->make(q, cone, mat::landing_beam_low, 8); Kit::put4(q.mi, par::landing_low::beam, q.is); Beams::lampOf(q.mi, NONE, 0); }
  B->make(B->pool, B->shape(n[2], pos + n[0] * 3, uv + n[0] * 2, nor + n[0] * 3, ix + n[1], n[3]), mat::landing_pool_low, 0); // (before what else is see-through: it lights the ground, not what is in the air)
  Kit::offset(B->pool.mi, -2, -8); // (past the runway's markings, 0.05 m over the ground and pushed forward (-1, -4): at theirs, rounding would decide which is seen)
  memcpy(B->is, FIRST, 60); Beams::lampOf(B->pool.mi, FIRST, 0); B->end();
}
EX(beamsFrame) void beamsFrame(Beams* B, const Lamp* L, const Ray* R) { B->frame(*L, R); }
EX(beamsFree) void beamsFree(Beams* B) { B->free(); hfree(B->b); hfree(B); }
}

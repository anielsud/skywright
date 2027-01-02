// The vehicle's shadow at Low and Medium, which have no shadow map (on the tablet the cheapest one cost 25-40 ms a frame): one small patch draped on the ground where the sun puts
// it, darkened by the vehicle's own outline from above, blurred (kern/build/solid.h vehicleOutline: a picture the page hands over, again when parts come off). N x N cells of the
// outline's plane, placed as the vehicle is turned and slid along the light down to the ground, so it turns and narrows with a bank and lies on slopes, decks and water. A corner of
// it past an edge (a bridge's, a cliff's) isn't drawn: its height is another ground's. Only near the ground, and weaker under cloud and at night, where it falls straight down.
// It lies on the ground only: nothing falls on roofs or walls. In the World's place (here.h), whose ground it asks. Material: gfx/materials/soft_shadow.mat.
#pragma once
#include "pen.h"
#include "world.h"
namespace game {
struct ShadowSeen { double on, x[3], at[16], light[3], sun[3], power, whole, box[4]; }; // (as the page writes it: it may show; where the vehicle is, its place; which way the light comes from, the sun's colour, how strong; which outline it has now, a number that changes as parts come off; the last outline given: its middle and half its sides, 0: there is none)
struct SoftShadow : Kit {
  static const int N = 8, S = N + 1, NV = S * S, SIDE = 96; static constexpr double FULL = 120, GONE = 300, SUN = 0.5, DULL = 0.22, LIFT = 0.06, LOW = 0.3; // (m above the ground: as dark as it gets below, gone at; how dark in sun, and under cloud or at night; m over the ground; the lowest light it is stretched by)
  ShadowSeen in; u32 pic, body, m, d; double has; float P[NV * 3], K[NV * 3], k, uv[NV * 2]; u16 ix[N * N * 6]; // (has: the outline it was given; P: its corners; K: 1 where one is drawn; k: how dark; as the renderer has them)
  u8* outline() { if (!pic) pic = texture(SIDE, SIDE, RGBA8); const int k = SIDE * SIDE; u32* p = PEN.t.rec(R_TEX_DATA, 9 + k); p[0] = pic; p[1] = p[2] = p[3] = p[4] = 0; p[5] = p[6] = SIDE; p[7] = 1; p[8] = (u32)k * 4; n[B_TEX] += k * 4; return (u8*)(p + 9); }
  void make() {
    u16* q = ix; for (int j = 0; j < S; j++) for (int i = 0; i < S; i++) { uv[(j * S + i) * 2] = (float)i / N; uv[(j * S + i) * 2 + 1] = (float)j / N; }
    for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { const int a = j * S + i, t[6] = {a, a + S, a + 1, a + 1, a + S, a + S + 1}; for (const int c : t) *q++ = (u16)c; }
    static const Attr A[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, {UV0, 2, F32 | 1, 0, 0, 8}}; const Buf B[3] = {{P, sizeof P}, {K, sizeof K}, {uv, NV * 8}}; body = mesh(NV, A, 3, B, 3, ix, N * N * 6, {{0, 0, 0}, {1e5f, 1e4f, 1e5f}});
    m = mi(mat::soft_shadow); tex(m, par::soft_shadow::map, pic, LINEAR); { u32* p = only(m, 2 | 4 | 16); p[2] = 1 << 16; const float back[2] = {-2, -4}; memcpy(p + 4, back, 8); } /* (tested by depth, not written to it; nearer than the ground it lies on) */ Kit::How w; w.cull = false; d = draw(body, m, w); rank(d, 40, 0); k = -1; // (first of the see-through things: it is on the ground)
  }
  // -> whether it wants another outline first (then asked again)
  bool frame() {
    const V3 x = get(in.x); const double h = in.on != 0 ? x.y - hi(groundAt(x.x, x.z, x.y).h, -1e3) : 0, near = in.on != 0 && h > -1.5 ? (1 - smooth(FULL, GONE, h)) * lo(1, 1 + h / 1.5) : 0; /* (sinking, it goes with what throws it) */ const bool on = near > 0.01; if (on && in.whole != has) { has = in.whole; return true; }
    const bool lies = on && in.box[2] > 0; if (lies) lie(x, h, near); if (d) show(d, lies); end(); return false;
  }
  void lie(V3 x, double h, double near) {
    if (!d) make();
    const bool under = squares::tunnel(x.x, x.z, x.y); /* (in a tunnel no sun: it falls straight down, and lies on that road only, flat where a corner is past the wall) */
    const double *c = in.sun, *M = in.at, cx = in.box[0], cz = in.box[1], hx = in.box[2], hz = in.box[3], e = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) * in.power * hi(0, in.light[1]), lit = under ? 0 : smooth(0.05, 0.8, e), up = hi(in.light[1], LOW), lx = in.light[0] * lit / up, lz = in.light[2] * lit / up; // (straight down as the sun goes)
    const double tol = under ? 1 : 1.5 + 0.6 * hi(hx, hz); double base = x.y - h; float p[NV * 3], on[NV * 3]; memset(on, 0, sizeof on);
    for (int t = -1; t < NV; t++) { // (-1: its middle, whose ground is the one it lies on)
      const double u = cx + (t < 0 ? 0 : (double)(t % S) / N * 2 - 1) * hx, v = cz + (t < 0 ? 0 : (double)(t / S) / N * 2 - 1) * hz, qx = M[0] * u + M[8] * v + M[12], qy = M[1] * u + M[9] * v + M[13], qz = M[2] * u + M[10] * v + M[14], drop = hi(0, qy - base), X = qx - lx * drop, Z = qz - lz * drop, y = groundAt(X, Z, x.y).h;
      if (t < 0) { base = y; continue; } if (under && ab(y - base) >= tol) { p[t * 3] = (float)X; p[t * 3 + 1] = (float)(base + LIFT); p[t * 3 + 2] = (float)Z; continue; } p[t * 3] = (float)X; p[t * 3 + 1] = (float)(y + LIFT); p[t * 3 + 2] = (float)Z; on[t * 3] = ab(y - base) < tol ? 1 : 0;
    }
    if (differ(p, P, NV * 3)) { memcpy(P, p, sizeof P); again(body, 0, P, sizeof P); } if (differ(on, K, NV * 3)) { memcpy(K, on, sizeof K); again(body, 1, K, sizeof K); } const float dark = (float)(near * (DULL + (SUN - DULL) * lit)); if (dark != k) put(m, par::soft_shadow::k, k = dark);
  }
};
// where the outline goes, SIDE x SIDE of red, green, blue and how solid, before shadeFrame is asked again (0: none of it now: only the records begun)
EX(shadePic) u8* shadePic(SoftShadow* s, int any) { s->begin(); return any ? s->outline() : 0; }
EX(shadeSeen) double* shadeSeen(SoftShadow* s) { return (double*)&s->in; }
EX(shadeFrame) int shadeFrame(SoftShadow* s) { return s->frame(); }
EX(shadeLies) const float* shadeLies(SoftShadow* s) { return s->d && Kit::up(s->d) ? s->P : 0; } // (its corners, while it shows: tests)
}

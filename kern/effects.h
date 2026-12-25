// The flight's effects, drawn whole by one layer (src/gfx/layers/fx.js): one call a frame, one Kit. Whose they are: Fx (fx.h), which goes with the flight; the layer only reads it.
//   Motes   its particles: a sprite each, over the ring of their starts. The vertex stage works out where each is from its start and the clock (gfx/materials/fx_low.mat), so what
//           goes to the renderer is those begun since the last frame, and the clock while any lives
//   a boat's wake, a rocket's rushing air (trails.h); vapour cones, plasma, a boom's rings, whosever they are (sonic.h)
#pragma once
#include "pen.h"
#include "sonic.h"
namespace game {
struct Motes {
  u32 mi[2], d[2], set[2]; i32 had[2], count[2]; float clock[2], light[6]; // (had: how many begun when it last sent; count: how many are drawn)
  // pic: the puff, the glow. The sprite is an octagon round the picture, which is round itself: 17% fewer pixels than a square
  void make(Kit& K, const Fx& F, const u32* pic) {
    float *p = anew<float>(24), *uv = anew<float>(16); u16 *ix = anew<u16>(18), *q = ix; const double R = 0.5 / fcos(PI / 8);
    for (int k = 0; k < 8; k++) { const double t = PI / 8 + k * PI / 4, x = R * fcos(t), y = R * fsin(t); p[k * 3] = (float)x; p[k * 3 + 1] = (float)y; p[k * 3 + 2] = 0; uv[k * 2] = (float)(x + 0.5); uv[k * 2 + 1] = (float)(y + 0.5); } for (int k = 1; k < 7; k++) { *q++ = 0; *q++ = (u16)k; *q++ = (u16)(k + 1); }
    static const Attr A[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {UV0, 1, F32 | 1, 0, 0, 8}}; const Buf B[2] = {{p, 96}, {uv, 64}}; const u32 sprite = K.mesh(8, A, 2, B, 2, ix, 18, {{0, 0, 0}, {0.5f, 0.5f, 0.01f}}); Kit::How w; w.cull = false;
    static const int M[2] = {mat::fx_smoke_low, mat::fx_fire_low}; for (int k = 0; k < 2; k++) { mi[k] = K.mi(M[k]); Kit::tex(mi[k], par::fx_low::map, pic[k], MIPS); d[k] = K.draw(sprite, mi[k], w); Kit::rank(d[k], OVERLAID, 4 + 2 * k); /* (the clouds between them) */ set[k] = K.set(d[k], F.pool(k).cap, FXN / 4, par::fx_low::sgInstances, 0, {{0, 0, 0}, {1, 1, 1}}); had[k] = F.pool(k).spawns - F.pool(k).used; clock[k] = -1; }
    Kit::put3(mi[1], par::fx_low::lit, 1, 1, 1); Kit::put3(mi[1], par::fx_low::shade, 0.5f, 0.5f, 0.5f); light[0] = -1; // (the fire has its own light)
  }
  // l: the smoke's light, on its lit side and its other
  void frame(Kit& K, const Fx& F, bool on, const float* l) {
    for (int k = 0; k < 2; k++) {
      const Puffs& P = F.pool(k); const int n = (int)lo(P.spawns - had[k], P.cap), a = P.head - n; had[k] = P.spawns; const auto run = [&](int from, int m) { K.records(set[k], from, m, FXN / 4, P.R + from * FXN); }; if (a < 0) run(P.cap + a, -a); run(a < 0 ? 0 : a, a < 0 ? P.head : n); // (the ring's end, then its start)
      if (P.used != count[k]) Kit::count(set[k], count[k] = P.used); const bool live = on && P.t < P.end; K.show(d[k], live); if (!live) continue;
      if ((float)P.t != clock[k]) Kit::put(mi[k], par::fx_low::fx, clock[k] = (float)P.t, k ? 0 : 0.6f, 0, 0); if (!k && differ(l, light, 6)) { memcpy(light, l, 24); Kit::put3(mi[0], par::fx_low::lit, l); Kit::put3(mi[0], par::fx_low::shade, l + 3); }
    }
  }
};
struct Effects : Kit {
  Motes motes; WakeDrawn wake; RushDrawn rush; SonicDrawn sonic; i32 made; u32 pic[2];
  void frame(const Fx& F, bool on, const float* l) { if (!made) { motes.make(*this, F, pic); made = 1; } motes.frame(*this, F, on, l); if (F.wake) wake.frame(*this, *F.wake, on); if (F.rush) rush.frame(*this, *F.rush, on); sonic.frame(*this, F.sonics, on); end(); }
};
EX(effectsNew) Effects* effectsNew(u32 puff, u32 glow) { Effects* e = (Effects*)halloc(sizeof(Effects)); memset((void*)e, 0, sizeof(Effects)); e->pic[0] = puff; e->pic[1] = glow; return e; }
EX(effectsFrame) void effectsFrame(Effects* e, const Fx* F, int on, float r, float g, float b, float sr, float sg, float sb) { const float l[6] = {r, g, b, sr, sg, sb}; e->frame(*F, on, l); }
EX(effectsFree) void effectsFree(Effects* e) { e->sonic.free(); e->free(); hfree(e); }
}

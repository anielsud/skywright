// The flash of an explosion on the ground (Medium up; gfx/materials glow_quad_low): a sheet draped on what is under it, glowing and fading as the light does (fx.h boom). The
// layer: src/gfx/layers/flash.js.
#pragma once
#include "pen.h"
#include "fx.h"
#include "world.h"
namespace game {
struct Flash : Kit {
  static constexpr int N = 24, V = N + 1, PX = 64; static constexpr double R = 90, DAY = 0.45, NIGHT = 0.9; // (N: cells a side; R: m from its middle to a side)
  u32 sheet, m, d; V3 at; double up; float was; // (up: how high over the ground it went off)
  static double ground(double x, double z) { return hi(gridAt(x, z), W.water); }
  void make() {
    u8* g = anew<u8>(PX * PX * 4); for (int y = 0; y < PX; y++) for (int x = 0; x < PX; x++) { const double r = lo(1, hyp2((x + 0.5) / PX - 0.5, (y + 0.5) / PX - 0.5) * 2), e = 1 - r * r; u8* o = g + (y * PX + x) * 4; o[0] = o[1] = o[2] = 255; o[3] = (u8)jround(255 * (0.75 * e * e * e * e + 0.25 * e * e)); }
    const u32 t = texture(PX, PX, RGBA8); texels(t, PX, PX, g, PX * PX * 4); float *pos = azero<float>(V * V * 3), *one = anew<float>(V * V * 3), *uv = anew<float>(V * V * 2); u16 *ix = anew<u16>(N * N * 6), *q = ix; for (int i = 0; i < V * V * 3; i++) one[i] = 1;
    for (int j = 0; j < V; j++) for (int i = 0; i < V; i++) { uv[(j * V + i) * 2] = (float)i / N; uv[(j * V + i) * 2 + 1] = (float)j / N; } for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { const int a = j * V + i; const int c[6] = {a, a + V, a + 1, a + 1, a + V, a + V + 1}; for (const int k : c) *q++ = (u16)k; }
    static const Attr A[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 2, 0, 0, 12}, {UV0, 2, F32 | 1, 0, 0, 8}}; const Buf B[3] = {{pos, V * V * 12}, {one, V * V * 12}, {uv, V * V * 8}}; sheet = mesh(V * V, A, 3, B, 3, ix, N * N * 6, {{0, 0, 0}, {1e5f, 1e4f, 1e5f}});
    m = mi(mat::glow_quad_low); tex(m, par::glow_quad_low::map, t, LINEAR); put3(m, par::glow_quad_low::color, 1.6f, 0.62f, 0.16f); { u32* p = only(m, 2 | 4 | 16); p[2] = 1u << 16; const float o[2] = {-2, -4}; memcpy(p + 4, o, 8); }
    How w; w.cull = false; d = draw(sheet, m, w); rank(d, order, 1); at.y = INF; // (before the smoke and the fire)
  }
  void frame(const Fx* F, bool on, bool night) {
    if (!d) make(); const double live = F ? F->glow() : 0; on = on && live > 0; show(d, on); if (!on) { end(); return; } const V3 p = F->boom.p;
    if (p.x != at.x || p.y != at.y || p.z != at.z) { // (another one)
      at = p; up = hi(0, p.y - 3 - ground(p.x, p.z)); float* o = anew<float>(V * V * 3); for (int j = 0; j < V; j++) for (int i = 0; i < V; i++) { const double x = p.x + ((double)i / N * 2 - 1) * R, z = p.z + ((double)j / N * 2 - 1) * R; float* q = o + (j * V + i) * 3; q[0] = (float)x; q[1] = (float)(ground(x, z) + 0.5); q[2] = (float)z; } again(sheet, 0, o, V * V * 12);
    }
    const float k = (float)((night ? NIGHT : DAY) * lo(1, F->boom.k) * live / (1 + (up / 35) * (up / 35))); if (k != was) { was = k; put(m, par::glow_quad_low::pts, 0, 0, k, 0); } end(); // (dimmer the higher it went off, and a small one less than a big one)
  }
};
EX(flashNew) Flash* flashNew() { Flash* f = (Flash*)halloc(sizeof(Flash)); memset((void*)f, 0, sizeof(Flash)); return f; }
EX(flashFrame) void flashFrame(Flash* f, const Fx* F, int on, int night) { f->frame(F, on, night); }
EX(flashFree) void flashFree(Flash* f) { f->free(); hfree(f); }
}

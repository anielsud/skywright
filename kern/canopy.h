// The far forest canopy (#513): a real place's forests drawn past the reach of the trees' own pictures (kern/trees.h), to the edge of its data
// square, from a baked file (tools/realworld/canopy.py: canopy.bin.gz; opened by src/farCanopy.js). Each forest is a skin: a grid of cells over
// the ground, its corners raised by the canopy's height where the forest is (crowns jittered), sloping down to the ground at the forest's edge,
// coloured from the aerial photo. A quadtree of blocks: 62.5 m cells near, 125 m and 250 m farther off, a block split in four nearer than SPLIT,
// so a frame draws about 10 to 25 small meshes whatever the place. Past the hand-off radius the skin rises out of the ground over RISE m, in the
// vertex shader (canopy_low.mat), and the grove makes no cells past it: no tree drawn twice, no ring without trees.
#pragma once
#include "pen.h"
namespace canopy {
using namespace game;
static const double SPLIT[3] = {0, 3500, 6000}, STEEP = 1.2, SIDE = 0.8; static const float RISE = 400; // (SPLIT: 62.5 m cells only for blocks that reach inside 3.5 km, 250 m past 6 km; STEEP: a cell's ground falling more than this x its width is a cliff: no skin; SIDE: the slopes at a forest's edge, crowns in their own shade)
struct Leaf { i32 lv, i, j, off; double x, z, s; u32 d; u8 want, show; i32 tris; }; // (d: its drawable, 0 not made)
static bool cross(const Leaf& a, const Leaf& b) { return a.x < b.x + b.s && b.x < a.x + a.s && a.z < b.z + b.s && b.z < a.z + a.s; }
static float lin(int i, int n) { const double x = i / (double)n; if (x <= 0) return 0; double y = x; for (int k = 0; k < 40; k++) y -= (y * y * y * y * y - x) / (5 * y * y * y * y); return (float)(x * x * y); } // (x to the 2.2: the fifth root by Newton)

struct Canopy : Kit {
  u8* body; Leaf* L; i32 nL, B, nb, top; double x0, z0, res[3], start, sink, ax, az; float gain, tree[4], wb[4], l5[32], l6[64]; i32 looked, dirty; u32 skin; Row<i32> want; // (B: cells a block's side; nb: blocks of the top level a side; ax, az: where want was picked)
  int find(int lv, int i, int j) const { for (int k = 0; k < nL; k++) if (L[k].lv == lv && L[k].i == i && L[k].j == j) return k; return -1; }
  // the blocks to draw from (x, z), each at the coarsest level its nearest point allows; into want, nearest first
  struct Pick { double d; i32 k; };
  void visit(int lv, int i, int j, double x, double z, Vec<Pick>& V) const {
    const double s = B * res[lv], a = x0 + i * s, b = z0 + j * s, near = hyp2(hi(hi(a - x, 0), x - a - s), hi(hi(b - z, 0), z - b - s)), far = hyp2(hi(ab(x - a), ab(x - a - s)), hi(ab(z - b), ab(z - b - s)));
    if (far < start) return; // (all of it inside the trees' ring)
    if (lv > 0 && near < SPLIT[lv]) { for (int q = 0; q < 4; q++) visit(lv - 1, i * 2 + (q & 1), j * 2 + (q >> 1), x, z, V); return; }
    const int k = find(lv, i, j); if (k >= 0) V.push({near, k});
  }
  void pick(double x, double z) { Vec<Pick> V; for (int j = 0; j < nb; j++) for (int i = 0; i < nb; i++) visit(top, i, j, x, z, V); msort(V.p, V.n, [](const Pick& a, const Pick& b) { return a.d < b.d; }); for (int k = 0; k < nL; k++) L[k].want = 0; want.n = 0; for (int k = 0; k < V.n; k++) { want.push(V[k].k); L[V[k].k].want = 1; } }
  // a block's skin: positions from its corner (x along i, z along j), the canopy's height, colours (x gain: the photo's brightness, as the ground's); only its drawn cells
  void made(Leaf& f) {
    const int V = B + 1, nv = V * V; const double r = res[f.lv]; int o = f.off; const u8* mask = body + o; o += B * B; o += o & 1; const i16* gr = (const i16*)(body + o); o += nv * 2; const u8* ch = body + o; o += nv; o += o & 1; const u16* cl = (const u16*)(body + o);
    float *P = anew<float>(nv * 3), *H = anew<float>(nv), *C = anew<float>(nv * 3); u16* I = anew<u16>(B * B * 6); float b0 = 1e30f, b1 = -1e30f; int t = 0;
    for (int j = 0, k = 0; j < V; j++) for (int i = 0; i < V; i++, k++) {
      const float y = gr[k] / 4.f; P[k * 3] = (float)(i * r); P[k * 3 + 1] = y; P[k * 3 + 2] = (float)(j * r); H[k] = ch[k] / 4.f; if (y < b0) b0 = y; if (y > b1) b1 = y;
      const u16 c = cl[k]; const float s = (ch[k] ? 1.f : (float)SIDE) * gain, v[3] = {l5[c >> 11], l6[c >> 5 & 63], l5[c & 31]}; for (int q = 0; q < 3; q++) { float a = v[q] * s; if (ch[k]) a += (tree[q] * s - a) * tree[3]; C[k * 3 + q] = a; } } // (tree: the raised corners' colour taken tree[3] of the way to the trees' own, placeLook.js)
    for (int j = 0; j < B; j++) for (int i = 0; i < B; i++) {
      if (!mask[j * B + i]) continue; const int a = j * V + i, b = a + 1, c = a + V, d = c + 1; const int g[4] = {gr[a], gr[b], gr[c], gr[d]}; int l = g[0], h = g[0]; for (int q : g) { if (q < l) l = q; if (q > h) h = q; } if (h - l > STEEP * r * 4) continue; // (the skin's flat triangle stood out of a sheer wall as a black spike, Lauterbrunnen's, #566, and no forest grows there)
      auto tri = [&](int p, int q, int s) { I[t++] = (u16)p; I[t++] = (u16)q; I[t++] = (u16)s; }; if (ab(H[a] - H[d]) <= ab(H[b] - H[c])) { tri(a, c, d); tri(a, d, b); } else { tri(a, c, b); tri(b, c, d); } } // (split along the diagonal whose ends differ least: the crowns' bumps keep their shape)
    f.tris = t / 3; const Attr A[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 0, 0, 0, 4}, {CUSTOM0 + 1, 2, F32 | 2, 0, 0, 12}}; const Buf Q[3] = {{P, (u32)nv * 12}, {H, (u32)nv * 4}, {C, (u32)nv * 12}};
    const float w = (float)(B * r); const Box bx = {{w / 2, (b0 + b1) / 2 - 10, w / 2}, {w / 2, (b1 - b0) / 2 + 50, w / 2}}; // (up to the canopy's height, added in the shader; down to 60 m under: the skin inside the hand-off)
    How how; float at[16]; memcpy(at, UNIT, 64); put_(at, f); how.at = at; f.d = draw(mesh(nv, A, 3, Q, 3, I, t, bx), skin, how);
  }
  void put_(float* at, const Leaf& f) const { at[12] = (float)f.x; at[13] = (float)-sink; at[14] = (float)f.z; }
  // a frame: the camera; on: drawn at all; low: how far it has sunk into the ground (m: from high up, then gone, World.highHide); most: meshes made in it
  void frame(double x, double z, int on, double low, int most) {
    begin(); if (!skin) { skin = mi(mat::canopy_low); put(skin, par::canopy_low::canR, (float)start, RISE); dirty = 1; } if (dirty) { dirty = 0; put4(skin, par::canopy_low::satWB, wb); }
    if (low != sink) { sink = low; float at[16]; memcpy(at, UNIT, 64); for (int k = 0; k < nL; k++) if (L[k].d) { put_(at, L[k]); place(L[k].d, at); } }
    if (on) {
      if (!looked || hyp2(x - ax, z - az) > 200) { looked = 1; ax = x; az = z; pick(x, z); }
      for (int k = 0; k < want.n && most > 0; k++) if (!L[want.p[k]].d) { made(L[want.p[k]]); most--; }
      for (int k = 0; k < nL; k++) { Leaf& f = L[k]; if (!f.show || f.want) continue; bool keep = false; for (int q = 0; q < want.n && !keep; q++) keep = !L[want.p[q]].d && cross(f, L[want.p[q]]); f.show = keep; } // (one not made yet keeps what it replaces)
      for (int k = 0; k < want.n; k++) L[want.p[k]].show = L[want.p[k]].d != 0;
    }
    for (int k = 0; k < nL; k++) if (L[k].d) show(L[k].d, on && L[k].show); end();
  }
  // a new renderer or flight: none of it made
  void anew_() { for (int k = 0; k < nL; k++) L[k].d = L[k].show = 0; skin = looked = 0; }
};
// d: x0, z0, the levels' cells, the hand-off radius, the photo's gain, the trees' colour and how much of it; n: blocks, cells a side, top blocks a side, levels; list: level, i, j, where in the body, each
EX(cnNew) Canopy* cnNew(const double* d, const i32* n, const i32* list, const u8* body, int bytes) {
  Canopy* c = (Canopy*)halloc(sizeof(Canopy)); memset(c, 0, sizeof(Canopy)); c->x0 = d[0]; c->z0 = d[1]; memcpy(c->res, d + 2, 24); c->start = d[5]; c->gain = (float)d[6]; for (int k = 0; k < 4; k++) { c->tree[k] = (float)d[7 + k]; c->wb[k] = 1; }
  c->nL = n[0]; c->B = n[1]; c->nb = n[2]; c->top = n[3] - 1; for (int k = 0; k < 32; k++) c->l5[k] = lin(k, 31); for (int k = 0; k < 64; k++) c->l6[k] = lin(k, 63); c->body = (u8*)halloc(bytes); memcpy(c->body, body, bytes); c->L = (Leaf*)halloc(c->nL * sizeof(Leaf)); memset(c->L, 0, c->nL * sizeof(Leaf));
  for (int k = 0; k < c->nL; k++) { Leaf& f = c->L[k]; f.lv = list[k * 4]; f.i = list[k * 4 + 1]; f.j = list[k * 4 + 2]; f.off = list[k * 4 + 3]; f.s = c->B * c->res[f.lv]; f.x = c->x0 + f.i * f.s; f.z = c->z0 + f.j * f.s; } return c;
}
EX(cnTint) void cnTint(Canopy* c, double x, double y, double z, double w) { const float v[4] = {(float)x, (float)y, (float)z, (float)w}; memcpy(c->wb, v, 16); c->dirty = 1; } // (the ground's white balance, World.groundWB)
EX(cnFrame) void cnFrame(Canopy* c, double x, double z, int on, double low, int most) { c->frame(x, z, on, low, most); }
EX(cnAgain) void cnAgain(Canopy* c) { c->anew_(); }
EX(cnFree) void cnFree(Canopy* c) { hfree(c->body); hfree(c->L); hfree(c->want.p); c->free(); hfree(c); }
}

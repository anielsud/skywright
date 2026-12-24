// People on the screen: whoever the page says is about (a vehicle's crew, whoever is on foot, anyone knocked over), each a mesh with its bones, made when they come, changed when they do and
// dropped when they go. One Folks a layer (src/gfx/layers/people.js). A pedestrian in the crowd isn't here: kern/throng.h.
//  - A figure's materials are rows of one little table (outfit.h KINDROWS), so its opaque pieces are one draw; a visor's glass, and a space helmet's film and mirror, are one each.
//  - Its lighter levels are ranges of one list of corners. In a cockpit's own view everyone is whole (all).
//  - Bones go to the renderer when it moved, and only of those shown.
#pragma once
#include "pen.h"
#include "folk/folk.h"
namespace fig {
using game::Kit; using game::PEN; namespace low = ::par::crew_low;
struct Here { double folk, on, all, m[16]; }; // (one of those about: who, whether they're shown, whole whatever their size; where)
struct View { double eye[3], px, most, sun[4]; }; // (px: how many pixels a metre is, a metre off; most: how many a level's error may be; sun: towards it, and how much a cabin's own light counts)
struct Body { u32 id, shape, poses, mesh, skin, d[NGROUP]; i32 lv, blind, seen; float m[16]; };
struct Folks : Kit {
  Row<Body> B; Row<Here> in; u32 kinds, coat[2][NGROUP]; float sun[4]; i32 tris, posed;
  void dress() { // (the instances: a figure with a cabin's light on it, and one without, whose sun is up)
    kinds = texture(3, NMAT, game::RGBA32F); texels(kinds, 3, NMAT, KINDROWS, sizeof KINDROWS); static const int M[NGROUP] = {::mat::crew_low, ::mat::crew_low_glass, ::mat::crew_low_gold, ::mat::crew_low_clear};
    for (int c = 0; c < 2; c++) for (int g = 0; g < NGROUP; g++) { const u32 m = coat[c][g] = mi(M[g]); static const float none[3] = {}; tex(m, low::kinds, kinds, game::NEAREST); put(m, low::matA, 1, 1, 1, 1.5f); put3(m, low::emissive, none); if (g == G_GLASS_) put(m, low::irid, 0.85f, 1.6f, 520, 1); else put(m, low::irid, 0, 1.3f, 400, g == G_TINT_ ? 0.25f : 1); put(m, low::cabinSun, 0, 1, 0, 0); put(m, low::heatA, 0, 0, 1, 1); put(m, low::heatB, 0, 0, 1, 0); put(m, low::heatC, 0, 0, 0, 0); } sun[3] = -1;
  }
  const void* light(const Folk& f) { const int n = f.look->nv; if (f.cabin) return f.cabin; u8* o = anew<u8>(n * 8); const u16 one = halfOf(1); for (int i = 0; i < n; i++) { u16 v[2] = {one, 0}; memcpy(o + i * 8, v, 4); const u8 s[4] = {127, 0, 0, 0}; memcpy(o + i * 8 + 4, s, 4); } return o; } // (all of the sky, all of the sun)
  void make(Body& b, const Folk& f) {
    using namespace game; Look& l = *f.look; thinned(l); static const Attr A[7] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F16 | 3, 0, 0, 20}, {BONE_IX, 1, U8 | 3, 0, 8, 20}, {BONE_W, 1, U16 | 3, NORM, 12, 20}, {CUSTOM0 + 1, 2, F16 | 3, 0, 0, 8}, {CUSTOM0 + 2, 3, F16 | 1, 0, 0, 8}, {CUSTOM0 + 3, 3, I8 | 3, NORM, 4, 8}};
    const Buf bufs[4] = {{l.pos, (u32)l.nv * 12}, {l.skin, (u32)l.nv * 20}, {f.col ? f.col : l.col, (u32)l.nv * 8}, {light(f), (u32)l.nv * 8}}; const bool wide = l.nv > 65535; const void* ix = l.ix; if (!wide) { u16* o = anew<u16>(l.nix + 1); for (int i = 0; i < l.nix; i++) o[i] = (u16)l.ix[i]; ix = o; }
    b.mesh = mesh(l.nv, A, 7, bufs, 4, ix, l.nix, {{0, 0, 0}, {4, 4, 4}}, wide ? 4 : 2); b.skin = skin(game::NBONE); b.lv = -1; b.poses = f.poses - 1; b.shape = f.shape; b.id = f.id; b.m[0] = __builtin_nanf("");
    for (int g = 0; g < NGROUP; g++) { b.d[g] = 0; const Span4& s = l.at[0][g]; if (!s.n) continue; How h; h.order = g == G_GOLD_ ? 41 : g == G_TINT_ ? 42 : -1; h.cast = g <= G_GLASS_; h.cull = false; h.from = s.from; h.count = s.n; b.d[g] = draw(b.mesh, coat[!!f.lit][g], h); puts(b.d[g], b.skin); }
  }
  void end_(Body& b) { for (const u32 d : b.d) drop(DRAW_, d); drop(game::SKIN, b.skin); drop(game::MESH, b.mesh); }
  static const int DRAW_ = game::DRAW;
  void frame(int n, const View& v) {
    if (!live()) B.n = kinds = 0; begin(); if (!has[game::TEX].n) { B.n = 0; dress(); } tris = posed = 0; for (int i = 0; i < B.n; i++) B.p[i].seen = 0;
    if (n) { bool same = true; for (int k = 0; k < 4; k++) same &= sun[k] == (float)v.sun[k]; if (!same) { for (int k = 0; k < 4; k++) sun[k] = (float)v.sun[k]; for (const u32 m : coat[1]) put4(m, low::cabinSun, sun); } }
    for (int i = 0; i < n; i++) {
      const Here& h = in.p[i]; if (!(h.folk > 0)) continue; const Folk& f = *(const Folk*)(uptr)h.folk; int k = 0; while (k < B.n && B.p[k].id != f.id) k++; if (k == B.n) { if (h.on == 0) continue; Body b = {}; make(b, f); B.push(b); } // (one never seen isn't made)
      Body& b = B.p[k]; b.seen = 1; const Look& l = *f.look; if (b.shape != f.shape) { b.shape = f.shape; again(b.mesh, 2, f.col ? f.col : l.col, (u32)l.nv * 8); again(b.mesh, 3, light(f), (u32)l.nv * 8); for (int g = 0; g < NGROUP; g++) if (b.d[g]) wear(b.d[g], coat[!!f.lit][g]); }
      if (h.on != 0) {
        float m[16]; bool still = true, fine = true; for (int c = 0; c < 16; c++) { m[c] = (float)h.m[c]; still &= m[c] == b.m[c]; } if (!still) { memcpy(b.m, m, 64); for (const u32 d : b.d) if (d) place(d, m); }
        if (b.poses != f.poses) { b.poses = f.poses; double P[16 * game::NBONE]; f.pose(P); float* o = anew<float>(16 * game::NBONE); for (int c = 0; c < 16 * game::NBONE; c++) { o[c] = (float)P[c]; fine &= o[c] - o[c] == 0; } if (fine) { bones(b.skin, o, game::NBONE); posed++; } } // (a bone gone wrong: the last good pose stays)
        const double* q = h.m; const double far = hyp3(q[12] - v.eye[0], q[13] - v.eye[1], q[14] - v.eye[2]), s = sq(hi(hi(q[0] * q[0] + q[1] * q[1] + q[2] * q[2], q[4] * q[4] + q[5] * q[5] + q[6] * q[6]), q[8] * q[8] + q[9] * q[9] + q[10] * q[10])), px = s * v.px / hi(far, 0.1);
        const int lv = h.all != 0 || !(v.px > 0) ? 0 : levelFor(b.lv < 0 ? 0 : b.lv, px, v.most); if (lv != b.lv) { b.lv = lv; for (int g = 0; g < NGROUP; g++) if (b.d[g]) range(b.d[g], l.at[lv][g].from, l.at[lv][g].n); } tris += l.tris(lv);
      }
      for (int g = 0; g < NGROUP; g++) if (b.d[g]) show(b.d[g], h.on != 0 && l.at[b.lv < 0 ? 0 : b.lv][g].n);
    }
    for (int i = B.n - 1; i >= 0; i--) if (!B.p[i].seen) { end_(B.p[i]); B.cut(i); } end();
  }
};
}

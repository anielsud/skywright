// The fighter's head-up display (src/liveHud.js): symbology that sits at infinity, on the combiner glass of the player's own aircraft. One drawable a glass; its material
// (gfx/materials/hud_low.mat) looks up what is drawn in the direction from the eye through each point of it. Worked out here, from where the glass is and what the aircraft says:
// which way it points (heading, pitch, bank), the eye in its own coordinates, where the flight path marker and the heading scale go. Seen from the cockpit it is drawn last, over
// everything, as light added to the finished picture; from outside like any glowing glass. Angles in degrees but for the heading, the pitch and the bank.
#pragma once
#include "pen.h"
#include "vec.h"
#include "screens.h"
namespace game {
struct GlassSeen { double on, over, north, az, el, wheels, at[16]; }; // (as the page writes it, a glass; over: seen from the cockpit; north: what its heading is off by; az, el: where the velocity points; wheels: down, and they can fold)
struct GlassDrawn { Figures* says; u32 mesh, mi, d, pic; i32 over; double way[2]; float a[4], b[4], eye[3], frame[9], at[16]; }; // (says: its numbers, pic: as the renderer has them; way: the horizontal square to its nose, last it had one; a, b, eye, frame, at: what the renderer has)
struct Hud : Kit {
  Row<GlassDrawn> glass; Row<double> in; u32 pic[2]; // (in: the eye, then what is seen of each glass; pic: the ladder, the heading scale)
  static const int SEEN = sizeof(GlassSeen) / 8;
  static bool news(float* had, const float* v, int n) { if (!differ(v, had, n)) return false; memcpy(had, v, (u32)n * 4); return true; }
  // its corners, what hides its foot from the eye (three boxes: their middles, then half their sizes), its numbers
  void add(const float* P, int nv, const u16* ix, int nix, const float* boxes, Figures* says) {
    static const Attr A[1] = {{POSITION, 0, F32 | 2, 0, 0, 12}}; const Buf B[1] = {{P, (u32)nv * 12}}; GlassDrawn g; memset(&g, 0, sizeof g); g.says = says; g.pic = texture(Figures::PX, Figures::PX, R8, levels(Figures::PX)); texels(g.pic, Figures::PX, Figures::PX, says->px, Figures::PX * Figures::PX); mips(g.pic); memset(says->news, 0, sizeof says->news); g.way[0] = 1; g.over = -1; g.a[1] = -1; g.eye[0] = 1e30f; g.b[0] = 1e30f; Kit::How w; w.cull = false;
    g.mesh = mesh(nv, A, 1, B, 1, ix, nix, {{0, 0, 0}, {1, 1, 1}}); g.mi = mi(mat::hud_low); g.d = draw(g.mesh, g.mi, w); using namespace par::hud_low; for (int k = 0; k < 3; k++) { put3(g.mi, bc0 + k, boxes + k * 3); put3(g.mi, bh0 + k, boxes + 9 + k * 3); }
    tex(g.mi, lad, pic[0], MIPS | aniso(1)); tex(g.mi, tape, pic[1], MIPS | 1 << 4 | aniso(1)); tex(g.mi, dyn, g.pic, MIPS | aniso(1)); glass.push(g); while (in.n < 3 + glass.n * SEEN) in.push(0);
  }
  void clear() { for (int k = 0; k < glass.n; k++) { const GlassDrawn& g = glass.p[k]; drop(DRAW, g.d); drop(MI, g.mi); drop(MESH, g.mesh); drop(TEX, g.pic); } glass.n = 0; }
  void frame() {
    for (int k = 0; k < glass.n; k++) { GlassDrawn& g = glass.p[k]; const GlassSeen& s = *(const GlassSeen*)(in.p + 3 + k * SEEN); show(g.d, s.on != 0); if (s.on != 0) { told(g); see(g, s, get(in.p)); } }
    end();
  }
  // the parts of its numbers drawn since the renderer had them
  void told(GlassDrawn& g) { Figures& F = *g.says; bool any = false; for (auto& r : F.news) if (r[2]) { any = true; const u32 b = (u32)(r[2] * r[3]); u32* p = PEN.with(R_TEX_DATA, 9, F.part(r[0], r[1], r[2], r[3]), b); p[0] = g.pic; p[1] = 0; p[2] = (u32)r[0]; p[3] = (u32)r[1]; p[4] = 0; p[5] = (u32)r[2]; p[6] = (u32)r[3]; p[7] = 1; p[8] = b; n[B_TEX] += b; r[2] = r[3] = 0; } if (any) mips(g.pic); }
  void see(GlassDrawn& g, const GlassSeen& s, V3 from) {
    using namespace par::hud_low; const bool over = s.over != 0; const double* e = s.at; const V3 ax = get(e), ay = get(e + 4), az = get(e + 8), X = unit(ax), Y = unit(ay), Z = unit(az), nose = Z * -1;
    // the heading: from the horizontal square to the nose, held where it was within about 3 degrees of the vertical (it has none there). The bank flips, at the very top of a loop, with the pitch's other side: nothing jumps
    const double l = hyp2(nose.z, nose.x); if (l > 0.05) { g.way[0] = -nose.z / l; g.way[1] = nose.x / l; } const double mx = clampd(s.az, -6.5, 6.5), my = clampd(s.el, -8, 4.5);
    const float a[4] = {(float)(jatan2(g.way[1], g.way[0]) + s.north * PI / 180), over ? 1 : 2.2f, over ? 0.5f : 0.3f, (float)(s.wheels != 0 ? clampd(my - 3, -5.2, -1.5) : -4.6)}; // (how bright, how dark round a stroke, how high the heading scale is: under the marker with the wheels down)
    const float b[4] = {(float)fasin(cl1(nose.y)), (float)jatan2(-X.y, Y.y), (float)mx, (float)my}; if (news(g.a, a, 4)) put4(g.mi, hA, a); if (news(g.b, b, 4)) put4(g.mi, hB, b);
    const V3 d = from - get(e + 12), cx = cross(ay, az), cy = cross(az, ax), cz = cross(ax, ay); const double det = dot(ax, cx), q = det != 0 ? 1 / det : 0; const float p[3] = {(float)(dot(cx, d) * q), (float)(dot(cy, d) * q), (float)(dot(cz, d) * q)}; if (news(g.eye, p, 3)) put3(g.mi, eye, p);
    const float M[9] = {(float)X.x, (float)Y.x, (float)Z.x, (float)X.y, (float)Y.y, (float)Z.y, (float)X.z, (float)Y.z, (float)Z.z}; if (news(g.frame, M, 9)) put9(g.mi, hudM, M); // (the world's directions into its own)
    if (over != g.over) { g.over = over; if (over) put3(g.mi, col, 0.24f, 1, 0.35f); else put3(g.mi, col, 0.0469642f, 1, 0.1004815f); /* (the same green, on the screen and in the scene's light) */ only(g.mi, 4)[2] = over ? 0 : 1 << 16; /* (tested by depth) */ rank(g.d, over ? 63 : 40, 4); } // (layers.js ORDER: overlay, transparent)
    float m[16]; for (int k = 0; k < 16; k++) m[k] = (float)e[k]; if (news(g.at, m, 16)) place(g.d, m);
  }
};
EX(hudGlass) void hudGlass(Hud* h, const float* P, int nv, const u16* ix, int nix, const float* boxes, Figures* says) { h->add(P, nv, ix, nix, boxes, says); }
EX(hudClear) void hudClear(Hud* h) { h->clear(); }
EX(hudSeen) double* hudSeen(Hud* h) { return h->in.p; }
}

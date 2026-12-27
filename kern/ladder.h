// The rocket's pitch ladder (src/gfx/layers/ladder.js): a frame of reference over the view, all of it fixed to the world and seen through the camera (a rocket climbing sees only
// sky, so without it a turn looks like nothing happened once the camera has swung round behind it): a pitch ladder every 10° with the horizon, the straight-up point (UP star), the
// flight-path marker (where it is going) and the nose cross (where it is pointing). First what goes where, in the screen's own pixels (CSS px), as a list; then the list as triangles
// on the screen (gfx/materials/mark_low.mat: smooth edges worked out per pixel), drawn in a view of its own over the finished picture, so no grade or exposure touches its colours.
#pragma once
#include "pen.h"
#include "vec.h"
#include "ink.h"
namespace game {
// what it is drawn from: in the cockpit; the screen's size in CSS px and in its own; the camera's turn and lens; where the nose points; how the rocket is going
struct LadderIn { double inside, w, h, pw, ph, q[4], proj[16], fwd[3], vel[3]; };
// whether it is to be seen, and from what: only in the views that fly the rocket (chase and cockpit), in rocket mode; not on foot, not once it's wrecked, not with the HUD off
struct LadderAsk { double foot, dead, rocket, k, hidden, flown, inside, w, h, pw, ph, q[4], proj[16], turn[4], vel[3]; }; // (k: how much it is in rocket mode; flown: the view flies it; q: the camera's turn, turn: the rocket's)
static bool ladderFrom(LadderIn& o, const LadderAsk& a) {
  if (a.hidden != 0 || a.foot != 0 || a.dead != 0 || a.rocket == 0 || !(a.k > 0.5) || a.flown == 0) return false; memcpy(&o, &a.inside, (5 + 4 + 16) * 8);
  const double p = a.turn[0], r = a.turn[1], s = a.turn[2], t = a.turn[3]; o.fwd[0] = -2 * (p * s + t * r); o.fwd[1] = -2 * (r * s - t * p); o.fwd[2] = 2 * (p * p + r * r) - 1; memcpy(o.vel, a.vel, 24); return true; // (the nose: (0, 0, -1) turned)
}
EX(ladderFor) int ladderFor(LadderIn* o, const LadderAsk* a) { return ladderFrom(*o, *a); }
// ---- the list. A stroke: 0, halo alpha, halo width, colour, width, dashed, how many lines; a line: its points' number, then x, y each (-1: a circle: x, y, radius).
// A label: 1, colour, side (-1: it ends at x, 0: centred, 1: begins at x), x, y, what (degrees; -1: UP)
struct LadderList {
  Vec<double> L; int sub = 0, lines = 0, pts = 0;
  void stroke(double ha, double hw, u32 col, double w, bool dash) { L.push(0); L.push(ha); L.push(hw); L.push(col); L.push(w); L.push(dash); lines = L.n; L.push(0); sub = 0; }
  void open() { L[lines] += 1; sub = L.n; L.push(0); }
  void pt(double x, double y) { L[sub] += 1; L.push(x); L.push(y); }
  void circle(double x, double y, double r) { L[lines] += 1; L.push(-1); L.push(x); L.push(y); L.push(r); }
  void seg(double x0, double y0, double x1, double y1) { open(); pt(x0, y0); pt(x1, y1); }
  void label(u32 col, int side, double x, double y, int what) { L.push(1); L.push(col); L.push(side); L.push(x); L.push(y); L.push(what); }
};
enum : u32 { LAD_GREEN = 0x8dffb0, LAD_GOLD = 0xffd400 };
static void ladderList(const LadderIn& in, LadderList& O) {
  const double W = in.w, H = in.h, D = PI / 180, *e = in.proj; const Qt q = {in.q[0], in.q[1], in.q[2], in.q[3]}; const V3 cf = rot({0, 0, -1}, q);
  // a world direction -> screen px; false when it is behind the camera (from the camera: where it stands drops out)
  struct P2 { bool ok; double x, y; };
  auto P = [&](V3 d) -> P2 { if (dot(d, cf) < 0.05) return {false, 0, 0}; const V3 v = rot({d.x * 1000, d.y * 1000, d.z * 1000}, Qt{-q.x, -q.y, -q.z, q.w}); const double w = 1 / (e[3] * v.x + e[7] * v.y + e[11] * v.z + e[15]);
    return {true, ((e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12]) * w + 1) * W / 2, (1 - (e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13]) * w) * H / 2}; };
  auto dir = [](double el, double az) -> V3 { return {fcos(el) * fsin(az), fsin(el), -fcos(el) * fcos(az)}; };
  const double az = jatan2(cf.x, -cf.z); const bool inside = in.inside != 0;
  // horizon: a long line all the way round (in pieces, so it bends with the lens)
  O.stroke(0.45, 4, LAD_GREEN, 2, false); { bool pen = false; for (int a = -90; a <= 90; a += 6) { const P2 p = P(dir(0, az + a * D)); if (!p.ok) { pen = false; continue; } if (!pen) O.open(); pen = true; O.pt(p.x, p.y); } }
  // rungs every 10° (dashed below the horizon), centred on where the camera looks, with a gap in the middle
  for (int el = -80; el <= 80 && !inside; el += 10) {
    if (!el) continue;
    const double r = el * D, c = hi(0.2, fcos(r)), wide = 9 * D / c, gap = 3 * D / c, sign = el > 0 ? 1 : -1;
    for (int s = -1; s <= 1; s += 2) {
      const P2 a = P(dir(r, az + s * gap)), b = P(dir(r, az + s * wide)); if (!a.ok || !b.ok) continue;
      const P2 tip = P(dir(r - sign * 1.2 * D, az + s * wide)); // little end ticks point at the horizon
      O.stroke(0.45, 4, LAD_GREEN, 2, el < 0); O.open(); O.pt(a.x, a.y); O.pt(b.x, b.y); if (tip.ok) O.pt(tip.x, tip.y);
      O.label(LAD_GREEN, s > 0 ? 1 : -1, s > 0 ? b.x + 8 : b.x - 8, b.y, el < 0 ? -el : el);
    }
  }
  // straight up: a star with UP under it
  const P2 up = P({0, 1, 0});
  if (up.ok) { O.stroke(0.45, 4, LAD_GOLD, 2, false); O.open(); for (int k = 0; k <= 10; k++) { const double r = k % 2 ? 6 : 14, a = (k / 10.0) * PI * 2 - PI / 2; O.pt(up.x + fcos(a) * r, up.y + fsin(a) * r); } O.label(LAD_GOLD, 0, up.x, up.y + 24, -1); }
  // flight-path marker: a circle with wings and a fin, where the rocket is actually going
  const V3 v = {in.vel[0], in.vel[1], in.vel[2]}; const double v2 = v.x * v.x + v.y * v.y + v.z * v.z;
  if (v2 > 25) {
    const double s = 1 / sq(v2); const P2 f = P({v.x * s, v.y * s, v.z * s});
    if (f.ok) { const double x = f.x, y = f.y; O.stroke(0.5, 4, LAD_GREEN, 2, false); O.circle(x, y, 8); O.seg(x - 8, y, x - 20, y); O.seg(x + 8, y, x + 20, y); O.seg(x, y - 8, x, y - 15); }
  }
  // nose cross: where the nose points (steer this onto the UP star to go straight up)
  if (!inside) { const P2 n = P({in.fwd[0], in.fwd[1], in.fwd[2]}); if (n.ok) { const double x = n.x, y = n.y; O.stroke(0.5, 5, LAD_GOLD, 2.5, false); O.seg(x - 12, y, x - 4, y); O.seg(x + 4, y, x + 12, y); O.seg(x, y - 12, x, y - 4); O.seg(x, y + 4, x, y + 12); } }
}
// ---- the list as triangles. A corner: where on the screen (clip), a: across a stroke and along it (px), or where in the labels; b: half the stroke's width and its length (-1: a label); its colour and how solid
struct MarkV { float p[3], a[2], b[2]; u8 col[4]; };
struct MarkMesh {
  Vec<MarkV> V; Vec<u16> I; double w, h, pad; // (pad: px round a stroke for its smooth edge)
  int corner(double x, double y, double a0, double a1, double b0, double b1, u32 col, double alpha) { MarkV v = {{(float)(x / w * 2 - 1), (float)(1 - y / h * 2), 0}, {(float)a0, (float)a1}, {(float)b0, (float)b1}, {(u8)(col >> 16 & 255), (u8)(col >> 8 & 255), (u8)(col & 255), (u8)jround(alpha * 255)}}; V.push(v); return V.n - 1; }
  void quad(int a, int b, int c, int d) { const int q[6] = {a, b, c, b, d, c}; for (int k : q) I.push((u16)k); }
  struct Pt { double x, y; };
  // a line through n points, its corners drawn out to a point, its ends square
  void line(const Pt* q, int n, double half, u32 col, double alpha) {
    Vec<Pt> P; for (int k = 0; k < n; k++) if (!P.n || hyp2(q[k].x - P[P.n - 1].x, q[k].y - P[P.n - 1].y) > 1e-6) P.push(q[k]);
    n = P.n; if (n < 2 || V.n + n * 2 > 65500) return; double len = 0; for (int k = 1; k < n; k++) len += hyp2(P[k].x - P[k - 1].x, P[k].y - P[k - 1].y);
    const double r = half + pad; double s = 0; int was = -1;
    for (int k = 0; k < n; k++) {
      const Pt at = P[k]; double ax = 0, ay = 0, bx = 0, by = 0; if (k) { const double l = hyp2(at.x - P[k - 1].x, at.y - P[k - 1].y); ax = (at.x - P[k - 1].x) / l; ay = (at.y - P[k - 1].y) / l; s += l; } if (k < n - 1) { const double l = hyp2(P[k + 1].x - at.x, P[k + 1].y - at.y); bx = (P[k + 1].x - at.x) / l; by = (P[k + 1].y - at.y) / l; }
      if (!k) { ax = bx; ay = by; } if (k == n - 1) { bx = ax; by = ay; }
      const double c = hi(0.02, 1 + ax * bx + ay * by), mx = (-ay - by) / c, my = (ax + bx) / c, out = !k ? -pad : k == n - 1 ? pad : 0, px = at.x + bx * out, py = at.y + by * out;
      const int a = corner(px + mx * r, py + my * r, r, s + out, half, len, col, alpha); corner(px - mx * r, py - my * r, -r, s + out, half, len, col, alpha); if (was >= 0) quad(was, was + 1, a, a + 1); was = a;
    }
  }
  // .. and its dashes: 7 px drawn, 5 not, on from the line's start
  void dashed(const Pt* q, int n, double half, u32 col, double alpha) {
    Vec<Pt> Q; double left = 7; bool on = true; if (n < 2) return; Q.push(q[0]);
    for (int k = 0; k + 1 < n; k++) { Pt u = q[k]; const Pt v = q[k + 1]; double l = hyp2(v.x - u.x, v.y - u.y); if (l > 1e5) return; while (l > left) { u = {u.x + (v.x - u.x) * left / l, u.y + (v.y - u.y) * left / l}; l -= left; if (on) { Q.push(u); line(Q.p, Q.n, half, col, alpha); } Q.n = 0; on = !on; left = on ? 7 : 5; if (on) Q.push(u); } left -= l; if (on) Q.push(v); }
    if (on) line(Q.p, Q.n, half, col, alpha);
  }
};
static constexpr double LAD_PX = 14; // (the letters' size: Arimo Bold at 14 px stands as the page's 13 px system bold did, which is a wider face)
static constexpr int LAD_LABELS = 9, LAD_CW = 32, LAD_CH = 20; // (10° .. 80°, then UP: a cell each, px of the screen, one under the other)
static void ladderMesh(const LadderList& O, MarkMesh& M, double scale) {
  const double* L = O.L.p; const int N = O.L.n;
  for (int k = 0; k < N;) {
    if (L[k] == 1) { const u32 col = (u32)L[k + 1]; const double side = L[k + 2], x = L[k + 3], y = L[k + 4]; const int what = (int)L[k + 5], cell = what < 0 ? 8 : what / 10 - 1; k += 6;
      Say t; if (what < 0) t.s("UP"); else t.i(what); const double wide = Ink::wide(SANS, t.b, t.n, LAD_PX), mid = x + side * wide / 2;
      // (a cell: a whole number of the screen's own pixels, and put on them, so its edges are as they were made)
      const double cw = __builtin_ceil(LAD_CW * scale), ch = __builtin_ceil(LAD_CH * scale), x0 = jround(mid * scale - cw / 2) / scale, y0 = jround(y * scale - ch / 2) / scale, x1 = x0 + cw / scale, y1 = y0 + ch / scale, v0 = (double)cell / LAD_LABELS, v1 = (double)(cell + 1) / LAD_LABELS; if (M.V.n > 65500 || !(ab(x0) < 1e6 && ab(y0) < 1e6)) continue;
      const int a = M.corner(x0, y0, 0, v0, -1, 0, col, 1); M.corner(x0, y1, 0, v1, -1, 0, col, 1); M.corner(x1, y0, 1, v0, -1, 0, col, 1); M.corner(x1, y1, 1, v1, -1, 0, col, 1); M.quad(a, a + 1, a + 2, a + 3); continue; }
    const double ha = L[k + 1], hw = L[k + 2], w = L[k + 4]; const u32 col = (u32)L[k + 3]; const bool dash = L[k + 5] != 0; const int lines = (int)L[k + 6]; k += 7; const int from = k;
    for (int pass = 0; pass < 2; pass++) { // (all of it dark, then all of it bright, so it reads on cloud and on sky)
      k = from; for (int s = 0; s < lines; s++) {
        Vec<MarkMesh::Pt> P;
        if (L[k] < 0) { const double x = L[k + 1], y = L[k + 2], r = L[k + 3]; k += 4; for (int i = 0; i <= 32; i++) { const double t = PI * 2 * i / 32; P.push({x + fcos(t) * r, y + fsin(t) * r}); } }
        else { const int n = (int)L[k++]; for (int i = 0; i < n; i++, k += 2) P.push({L[k], L[k + 1]}); }
        const double half = (pass ? w : hw) / 2; const u32 c = pass ? col : 0; const double al = pass ? 1 : ha; if (dash) M.dashed(P.p, P.n, half, c, al); else M.line(P.p, P.n, half, c, al);
      }
    }
  }
}
struct Ladder : Kit {
  u32 mi, d, mesh, pic, see; int cap, icap; double scale, size[2]; bool live_;
  // the labels as the screen's pixels have them: red how much of a pixel the letter covers, green its dark edge (3 px wide)
  void labels(double s) {
    const int cw = (int)__builtin_ceil(LAD_CW * s), ch = (int)__builtin_ceil(LAD_CH * s), n = cw * ch * LAD_LABELS; const u32 was = pic; u8 *fill = anew<u8>(n), *edge = anew<u8>(n), *out = anew<u8>(n * 4); memset(fill, 0, (u32)n); memset(edge, 0, (u32)n);
    for (int k = 0; k < LAD_LABELS; k++) { Say t; if (k == 8) t.s("UP"); else t.i((k + 1) * 10); const double x = LAD_CW * s / 2, y = (k + 0.5) * ch, size = LAD_PX * s;
      Ink F(fill, cw, ch * LAD_LABELS, 1); F.write(SANS, t.b, t.n, x, y, size, 0xffffff); Ink E(edge, cw, ch * LAD_LABELS, 1); E.write(SANS, t.b, t.n, x, y, size, 0xffffff); E.stroke(0xffffff, 3 * s); }
    for (int k = 0; k < n; k++) { out[k * 4] = fill[k]; out[k * 4 + 1] = edge[k]; out[k * 4 + 2] = 0; out[k * 4 + 3] = 255; }
    pic = texture(cw, ch * LAD_LABELS, RGBA8); texels(pic, cw, ch * LAD_LABELS, out, (u32)n * 4); tex(mi, par::mark_low::map, pic, LINEAR); drop(TEX, was); /* (once nothing has it: the renderer keeps one that is bound, and its number would go to another) */ scale = s;
  }
  void viewport(int w, int h) { u32* p = PEN.t.rec(0x0204, 5); p[0] = see; p[1] = p[2] = 0; p[3] = (u32)w; p[4] = (u32)h; }
  void run(bool on) { if (on == live_) return; live_ = on; u32* p = PEN.t.rec(R_VIEW_RENDER, 2); p[0] = see; p[1] = on ? 1 : 2; }
  void frame(bool on, const LadderIn& in) {
    begin(); if (!on || !(in.w > 0 && in.h > 0 && in.pw > 0 && in.ph > 0)) { if (d) { show(d, false); run(false); } end(); return; }
    enum { SEEN_BY = 4 }; // (layers.js BITS.hud: view 1 leaves it out, this view draws nothing else)
    if (!mi) { mi = Kit::mi(mat::mark_low); see = own(VIEW); u32* p = PEN.t.rec(R_VIEW, 4); p[0] = see; p[1] = 1; p[2] = p[3] = 0; p = PEN.t.rec(R_VIEW_LAYERS, 2); p[0] = see; p[1] = SEEN_BY; }
    const double s = clampd(in.pw / in.w, 0.25, 4); if (!pic || ab(s - scale) > 0.01) labels(s);
    if (in.pw != size[0] || in.ph != size[1]) { size[0] = in.pw; size[1] = in.ph; viewport((int)in.pw, (int)in.ph); }
    LadderList O; ladderList(in, O); MarkMesh M; M.w = in.w; M.h = in.h; M.pad = hi(1, 1 / s); ladderMesh(O, M, s);
    if (!M.I.n) { if (d) show(d, false); run(false); end(); return; }
    if (M.V.n > cap || M.I.n > icap) { if (d) { drop(DRAW, d); drop(MESH, mesh); } cap = M.V.n * 3 / 2 + 512; icap = M.I.n * 3 / 2 + 1536; static const Attr A[4] = {{POSITION, 0, F32 | 2, 0, 0, sizeof(MarkV)}, {UV0, 0, F32 | 1, 0, 12, sizeof(MarkV)}, {UV1, 0, F32 | 1, 0, 20, sizeof(MarkV)}, {COLOR, 0, U8 | 3, NORM, 28, sizeof(MarkV)}};
      MarkV* v = anew<MarkV>(cap); memset(v, 0, (u32)cap * sizeof(MarkV)); u16* ix = anew<u16>(icap); memset(ix, 0, (u32)icap * 2); const Buf B[1] = {{v, (u32)cap * (u32)sizeof(MarkV)}}; mesh = Kit::mesh(cap, A, 4, B, 1, ix, icap, {{0, 0, 0}, {1, 1, 1}}); How h; h.cull = false; h.bits = SEEN_BY; d = draw(mesh, mi, h); }
    if (M.I.n & 1) M.I.push(M.I[M.I.n - 1]); again(mesh, 0, M.V.p, (u32)M.V.n * (u32)sizeof(MarkV)); again(mesh, INDEX, M.I.p, (u32)M.I.n * 2); range(d, 0, (u32)(M.I.n / 3 * 3)); show(d, true); run(true); end();
  }
};
// ---- for the tests: the list, and its triangles' corners (MarkV each) and indices, of one set of numbers
static double LAD_OUT[6];
EX(ladderTold) double* ladderTold(const double* v, double scale) {
  const LadderIn in = *(const LadderIn*)v; LadderList O; /* (v may lie in the arena: the caller resets it) */ ladderList(in, O); MarkMesh M; M.w = in.w; M.h = in.h; M.pad = hi(1, 1 / scale); ladderMesh(O, M, scale);
  LAD_OUT[0] = (double)(uptr)O.L.p; LAD_OUT[1] = O.L.n; LAD_OUT[2] = (double)(uptr)M.V.p; LAD_OUT[3] = M.V.n; LAD_OUT[4] = (double)(uptr)M.I.p; LAD_OUT[5] = M.I.n; return LAD_OUT;
}
}

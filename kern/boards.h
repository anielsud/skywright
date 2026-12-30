// The new road signs' lettering (parts.h Board, Mark: what is written on each panel; the panels, posts and trusses are placed parts like any other: partsDraw.h). One mesh of
// every face near the camera, one draw at most: made again when the camera has gone STEP on, or a square round it has come, gone or lost a post, so a frame that changes
// nothing sends nothing. What is out of reach is its panel in its plain colour.
//   a face   the panel's ground with its border, over it shields, arrows, bars and letters, over a shield its number: flat pieces, each opaque in two or three of the signs'
//            colours, by one small picture of what is where (src/signText.js; gfx/materials/sign_low.mat), so nothing is blended. They lie one over the other by a number, not
//            by millimetres: the material draws each a little nearer the eye, more the further off, and none ever flickers through another
//   how far  a big sign's as far as the tier says (Feed::read), a small one's as far as its panel is drawn; none whose back is turned
#pragma once
#include "pen.h"
#include "parts.h"
#include "signs.h"
namespace game {
struct Boards {
  enum { FRAME, SOLID, DIAMOND, NO_ENTRY, RIGHT, LEFT, ARROW, IS, US, NY, NJ, CELLS, GLYPHS = 72 }; // (signText.js CELLS, in this order)
  struct Rect { float u0, v0, u1, v1; }; struct Letters { Rect cell[CELLS], glyph[GLYPHS]; float adv[GLYPHS], h, base, cap; };
  struct See { double x, y, z, read, see; float lamps; u32 text; bool on; };
  struct Vtx { float p[3]; u16 uv[2]; i8 n[4]; u8 c[4]; }; // (n: its normal, then which layer; c: its three colours, by the library's kinds, then its panel's own shade)
  static constexpr double STEP = 30; enum { MOST_V = 65532 };
  Letters L; u32 mi, d, m, text; u64 sig; double at[3]; i32 shown, quads, made, wells; float lit; u8 colour[17];

  void none() { mi = d = m = text = 0; sig = 0; shown = quads = 0; }
  void clear(Kit& K) { K.drop(DRAW, d); K.drop(MESH, m); K.drop(MI, mi); }

  // ---- a face's pieces
  struct Face { V3 o, x, n; u8 shade; }; Vec<Vtx> V; Vec<u16> I; Face F; double ox, oy, oz;
  // corners in turn from the top left (cm from the panel's middle, y up)
  void piece(const double (*p)[2], const float (*uv)[2], int layer, int a, int b, int c) {
    if (V.n + 4 > MOST_V) return; const u16 k = (u16)V.n; for (int i = 0; i < 4; i++) { const double x = p[i][0] * .01, y = p[i][1] * .01; V.push({{(float)(F.o.x + F.x.x * x - ox), (float)(F.o.y + y - oy), (float)(F.o.z + F.x.z * x - oz)}, {(u16)(uv[i][0] * 65535 + .5f), (u16)(uv[i][1] * 65535 + .5f)}, {(i8)jround(F.n.x * 127), 0, (i8)jround(F.n.z * 127), (i8)layer}, {colour[a], colour[b], colour[c], F.shade}}); }
    static const u8 C[6] = {0, 3, 2, 0, 2, 1}; for (int i = 0; i < 6; i++) I.push((u16)(k + C[i])); quads++;
  }
  void rect(double x0, double y0, double x1, double y1, const Rect& r, int layer, int a, int b, int c) { const double p[4][2] = {{x0, y1}, {x1, y1}, {x1, y0}, {x0, y0}}; const float t[4][2] = {{r.u0, r.v0}, {r.u1, r.v0}, {r.u1, r.v1}, {r.u0, r.v1}}; piece(p, t, layer, a, b, c); }
  // its ground, with a border: the picture's corner four times, its edges and its middle drawn out between
  void ground(double w, double h, int c, int ink) {
    const Rect& r = L.cell[FRAME]; const double b = lo(3, lo(w, h) * .03) * 8, X[4] = {-w / 2, -w / 2 + b, w / 2 - b, w / 2}, Y[4] = {h / 2, h / 2 - b, -h / 2 + b, -h / 2}; const float U[4] = {r.u0, r.u1, r.u1, r.u0}, W[4] = {r.v0, r.v1, r.v1, r.v0};
    for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) { const double p[4][2] = {{X[i], Y[j]}, {X[i + 1], Y[j]}, {X[i + 1], Y[j + 1]}, {X[i], Y[j + 1]}}; const float t[4][2] = {{U[i], W[j]}, {U[i + 1], W[j]}, {U[i + 1], W[j + 1]}, {U[i], W[j + 1]}}; piece(p, t, 0, c, ink, ink); }
  }
  static int glyph(char c) { static u8 of[128]; if (!of['A']) for (int k = 0; k < 128; k++) of[k] = (u8)Signs::glyph((u32)k); return c < 0 ? 0 : of[(int)c]; }
  void words(const char* s, int n, double x, double y, double cap, double width, int layer, int c, int ink) {
    double all = 0; bool low = false; for (int k = 0; k < n; k++) { all += L.adv[glyph(s[k])]; for (const char* q = "gjpqyQ,()/&"; *q; q++) low |= *q == s[k]; } if (!(all > 0)) return;
    const double up = cap / L.cap, along = lo(up * 1.1, width / all), foot = low ? L.h : L.base + 3, y0 = y - cap / 2 - (foot - L.base) * up, y1 = y0 + foot * up; x -= all * along / 2;
    for (int k = 0; k < n; k++) { const int g = glyph(s[k]); const double w = L.adv[g] * along; if (g) { Rect r = L.glyph[g]; r.v1 = r.v0 + (r.v1 - r.v0) * (float)(foot / L.h); rect(x, y0, x + w, y1, r, layer, c, ink, ink); } x += w; }
  }
  void face(const placed::Head& h, const placed::Board& b) {
    enum { GREEN, WHITE, YELLOW, BLACK, RED, BLUE }; const int c = b.colour == 6 ? YELLOW : b.colour, ink = c == WHITE || c == YELLOW ? BLACK : WHITE; const placed::Mark* M = h.mark_() + b.at; const double w = b.w, t = b.h;
    if (b.n == 1 && (M->kind == 'n' || M->kind == 'o')) { rect(-w / 2, -t / 2, w / 2, t / 2, L.cell[M->kind == 'n' ? NO_ENTRY : M->a < 0 ? LEFT : RIGHT], 0, c, M->kind == 'n' ? RED : WHITE, M->kind == 'n' ? WHITE : BLACK); return; }
    if (b.colour == 6) { const Rect& r = L.cell[DIAMOND]; const float u = (r.u0 + r.u1) / 2, v = (r.v0 + r.v1) / 2; const double p[4][2] = {{0, t / 2}, {w / 2, 0}, {0, -t / 2}, {-w / 2, 0}}; const float q[4][2] = {{u, r.v0}, {r.u1, v}, {u, r.v1}, {r.u0, v}}; piece(p, q, 0, c, ink, ink); }
    else if (b.colour != BLUE) ground(w, t, c, ink); // (blue: a shield by itself, its panel's own shape)
    for (int k = 0; k < b.n; k++) { const placed::Mark& m = M[k]; const double x = m.x, y = m.y, z = m.size, wd = m.width; const char* s = h.text() + m.text;
      if (m.kind == 'c') { const int k = 7 + (m.a < 0 || m.a > 9 ? 9 : m.a), on = m.a == 8 ? BLACK : WHITE; rect(x - z / 2, y - z / 2, x + z / 2, y + z / 2, L.cell[NO_ENTRY], 1, c, k, k); words(s, m.len, x, y, z * .62, z * .62, 2, k, on); } // (a subway line's: a disc is the no entry's, its bar in the same colour)
      else if (m.kind == 't') words(s, m.len, x, y, z, wd, 1, c, ink); else if (m.kind == 'r') rect(x - wd / 2, y - z / 2, x + wd / 2, y + z / 2, L.cell[SOLID], 1, c, ink, ink);
      else if (m.kind == 'a') { const double a = m.a * PI / 180, C = fcos(a), S = fsin(a), hw = z * .36, hh = z * .56; double p[4][2]; static const i8 E[4][2] = {{-1, 1}, {1, 1}, {1, -1}, {-1, -1}}; for (int e = 0; e < 4; e++) { const double u = E[e][0] * hw, v = E[e][1] * hh; p[e][0] = x + u * C + v * S; p[e][1] = y - u * S + v * C; } const Rect& r = L.cell[ARROW]; const float q[4][2] = {{r.u0, r.v0}, {r.u1, r.v0}, {r.u1, r.v1}, {r.u0, r.v1}}; piece(p, q, 1, c, ink, ink); }
      else if (m.kind == 'n') rect(x - wd / 2, y - z / 2, x + wd / 2, y + z / 2, L.cell[NO_ENTRY], 1, c, RED, WHITE); else if (m.kind == 'o') rect(x - wd / 2, y - z / 2, x + wd / 2, y + z / 2, L.cell[m.a < 0 ? LEFT : RIGHT], 1, c, WHITE, BLACK);
      else if (m.kind == 's') { const double hw = wd * .52, hh = z * .52; if (m.a == 'I') { Rect r = L.cell[IS]; const float cut = r.v0 + (r.v1 - r.v0) * .26f; const double yc = y + hh - 2 * hh * .26; rect(x - hw, yc, x + hw, y + hh, {r.u0, r.v0, r.u1, cut}, 1, c, WHITE, RED); rect(x - hw, y - hh, x + hw, yc, {r.u0, cut, r.u1, r.v1}, 1, c, WHITE, BLUE); words(s, m.len, x, y - z * .04, z * .37, wd * .58, 2, BLUE, WHITE); }
        else { rect(x - hw, y - hh, x + hw, y + hh, L.cell[m.a == 'N' ? NY : m.a == 'J' ? NJ : US], 1, c, WHITE, WHITE); words(s, m.len, x, y, z * .46, lo(wd * .72, z * .32 * m.len), 2, WHITE, BLACK); } } }
  }
  // ---- an entrance's stairs, seen through the pavement: one piece over its opening, in which the material finds the steps and walls the eye looks at (sign_low.mat). w, l: the opening's; n: up the stairs
  static constexpr double DOWN = 90; // (m: farther off the part's own dark floor is all there is to see)
  void well(const placed::Pose& P, const float* size) {
    if (V.n + 4 > MOST_V) return; const double w = size[0] * P.sx, l = size[1] * P.sz; const u16 k = (u16)V.n; static const i8 E[4][2] = {{-1, -1}, {1, -1}, {1, 1}, {-1, 1}};
    for (int i = 0; i < 4; i++) { const double p[3] = {E[i][0] * size[0] / 2, size[2], E[i][1] * size[1] / 2}; double q[3]; P.out(p, q); V.push({{(float)(q[0] - ox), (float)(q[1] - oy), (float)(q[2] - oz)}, {(u16)(E[i][0] > 0 ? 65535 : 0), (u16)(E[i][1] > 0 ? 65535 : 0)}, {(i8)jround(P.s * 127), 0, (i8)jround(P.c * 127), 3}, {(u8)clampd(jround(w * 80), 0, 255), (u8)clampd(jround(l * 40), 0, 255), 0, 0}}); }
    static const u8 C[6] = {0, 2, 1, 0, 3, 2}; for (int i = 0; i < 6; i++) I.push((u16)(k + C[i])); wells++;
  }
  // ---- every face in reach
  void build(const See& S, squares::Slot* of, int n) {
    using placed::store, placed::CELL_M, placed::BAND, placed::poseOf; const placed::Lib& B = *store().lib; for (int k = 0; k < n; k++) if (const placed::Head* h = (const placed::Head*)of[k].p; h && h->boards) for (int c = 0; c < placed::CELLS; c++) {
      if (h->at[c] == h->at[c + 1]) continue; int cx = 0, cz = 0; for (int e = 0; e < 3; e++) { cx |= (c >> (e * 2) & 1) << e; cz |= (c >> (e * 2 + 1) & 1) << e; } const double X = h->a * squares::SIDE_M + cx * CELL_M, Z = h->c * squares::SIDE_M + cz * CELL_M; if (hyp2(hi(0, hi(X - S.x, S.x - X - CELL_M)), hi(0, hi(Z - S.z, S.z - Z - CELL_M))) > S.read + STEP) continue;
      for (int i = h->at[c]; i < h->at[c + 1]; i++) { const placed::Place& p = h->pl()[i]; if (placed::gone(p) || p.down) continue; if (B.part()[p.part].age == 'w') { const placed::Pose P = poseOf(*h, p); if (hyp3(S.x - P.x, S.y - P.y, S.z - P.z) < DOWN + STEP) well(P, B.part()[p.part].lamp); continue; } if (!p.tag || !(B.part()[p.part].flags & placed::FACE) || p.tag > (u32)h->boards) continue; const placed::Pose P = poseOf(*h, p); const double dx = S.x - P.x, dy = S.y - P.y, dz = S.z - P.z; if (dx * P.s + dz * P.c < -STEP || hyp3(dx, dy, dz) > lo(S.read, BAND[p.to] * S.see) + STEP) continue;
        const placed::Board& b = h->board()[p.tag - 1]; if (!b.n) continue; const double f = .033 * P.sz; F = {{P.x + P.s * f, P.y, P.z + P.c * f}, {P.c, 0, -P.s}, {P.s, 0, P.c}, (u8)(placed::hashOf(*h, p) >> 8 & 255)}; face(*h, b); shown++; } }
  }
  void frame(Kit& K, squares::Slot* of, int n, u32 kinds, const See& S) {
    if (!S.on || !S.text || !(S.read > 0) || !(L.cap > 0)) { if (d) K.show(d, false); return; }
    u64 g = 7; for (int k = 0; k < n; k++) if (const placed::Head* h = (const placed::Head*)of[k].p; h && h->boards) { const double X = h->a * squares::SIDE_M, Z = h->c * squares::SIDE_M; if (hyp2(hi(0, hi(X - S.x, S.x - X - 400)), hi(0, hi(Z - S.z, S.z - Z - 400))) < S.read + 2 * STEP) g = (g ^ ((u64)h->uid << 20) ^ (u64)(u32)h->stir) * 1099511628211ull; }
    if (g != sig || hyp3(S.x - at[0], S.y - at[1], S.z - at[2]) > STEP) {
      sig = g; at[0] = S.x; at[1] = S.y; at[2] = S.z; ox = fl(S.x); oy = fl(S.y); oz = fl(S.z); V = {}; I = {}; shown = quads = wells = 0;
      if (!mi) { static const char* const NAME[17] = {"sign_green", "sign_white", "sign_yellow", "sign_black", "sign_red", "sign_blue", "sign_yellow", "route_red", "route_green", "route_purple", "route_blue", "route_orange", "route_lime", "route_brown", "route_grey", "route_yellow", "route_dark"}; const placed::Lib& B = *placed::store().lib; for (int c = 0; c < 17; c++) { colour[c] = 0; for (u32 k = 0; k < B.kinds; k++) { int e = 0; while (NAME[c][e] && NAME[c][e] == B.kind()[k].name[e]) e++; if (NAME[c][e] == B.kind()[k].name[e]) colour[c] = (u8)k; } } }
      build(S, of, n); K.drop(DRAW, d); K.drop(MESH, m); d = m = 0; made++;
      if (V.n) {
        if (!mi) { lit = -1; mi = K.mi(mat::sign_low); K.tex(mi, par::sign_low::kinds, kinds, NEAREST); } if (text != S.text) { text = S.text; K.tex(mi, par::sign_low::map, text, MIPS | aniso(2)); }
        float b[6] = {1e9f, 1e9f, 1e9f, -1e9f, -1e9f, -1e9f}; for (int k = 0; k < V.n; k++) for (int e = 0; e < 3; e++) { b[e] = (float)lo(b[e], V.p[k].p[e]); b[3 + e] = (float)hi(b[3 + e], V.p[k].p[e]); }
        static const Attr A[4] = {{POSITION, 0, F32 | 2, 0, 0, 24}, {UV0, 0, U16 | 1, NORM, 12, 24}, {CUSTOM0, 0, I8 | 3, 0, 16, 24}, {CUSTOM0 + 1, 0, U8 | 3, 0, 20, 24}}; const Buf B = {V.p, (u32)V.n * (u32)sizeof(Vtx)}; m = K.mesh(V.n, A, 4, &B, 1, I.p, I.n, boxOf(b));
        float M[16]; memcpy(M, UNIT, 64); M[12] = (float)ox; M[13] = (float)oy; M[14] = (float)oz; Kit::How w; w.at = M; d = K.draw(m, mi, w);
      } }
    if (d) { K.show(d, true); if (lit != (float)S.lamps) K.put(mi, par::sign_low::now, 0, lit = (float)S.lamps, 0, 0); }
  }
};
}

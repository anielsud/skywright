// The water, drawn whole (kern/pen.h, as kern/skies.h's layers): the sea about the camera, the core's shores, the squares' water and the lakes
// (water_low.mat); the streams' ribbons (stream_low.mat); the waterfalls and their mist (fall_low.mat).
#pragma once
#include "swell.h"
#include "window.h"
#include "farWater.h"
#include "mirrored.h"
namespace game {
// a mesh's box, some room round it, and at least so much of it
static Box around(const float* P, int nv, double room, double least) {
  float b[6] = {__builtin_inff(), __builtin_inff(), __builtin_inff(), -__builtin_inff(), -__builtin_inff(), -__builtin_inff()}; for (int i = 0; i < nv; i++) for (int a = 0; a < 3; a++) { const float v = P[i * 3 + a]; if (v < b[a]) b[a] = v; if (v > b[3 + a]) b[3 + a] = v; }
  Box B = boxOf(b); for (float& h : B.h) h = (float)hi(least, h + room); return B;
}
// the corners' numbers in 16 bits where they fit (in place): how wide they are
static int narrow(u32* I, int k, int nv) { if (nv > 65535) return 4; u16* o = (u16*)I; for (int i = 0; i < k; i++) o[i] = (u16)I[i]; return 2; }

// ---- what a World has of its water, made with it (waterBed.h, spill.h) and there as long as it is: half its core's side, a cell of the fine grid (m), how many a side; the water's own colours where it is
// deep, shallow and over sand, how much foam, how much reef; how far the ground is over the water at each point of the fine grid, the shore's mesh
struct WaterBed { double half, step, cells, deep[3], shallow[3], sand[3], foam, reef; float* depth; float* shore; u32* ix; i32 nv, ni; };
// the streams' ribbons (st: 4 numbers a corner, more: 2; the rivers' corners first), or the falls' (st: 4; more: their mist, 4 a puff)
struct Spilt { float *pos, *st, *more; u32* ix; i32 nv, nMore, ni, nRiver; };

// ---- the sea. An instance for each program and set of colours: the plane's (it leaves the core's partly wet cells out), the shore's (the core's, cut along the water
// line), the one whose corners know their depth (the squares' water, the lakes), and that again for a city's ponds. Pieces: the shore and the lakes, there from the start, and the
// squares', each of a group that is shown or not. The light on it, the sky in it, the wind's ripples and where the plane is: the weather's (weather.h). st: the heights' grids, its own
// colours, how much foam and whether there's a reef, a pond's own colours and foam
struct Sea : Aloft {
  Swell swell; u32 lace; SkyTable* T; Reads R; const Stage* S;
  // ---- what stands over the water, seen in it: the city, the bridges and the ground drawn once more from as far under the water as the eye is over it (as the hangar's floor: shed.h), what lies under the water
  // cut away. Smaller than the screen, softer the rougher the water (its smaller sizes); no trees, no traffic. Not at Low; not from high up, where the water mirrors next to nothing but the sky. At Medium only when the camera has gone MOVED m (every EVERY-th frame at most) or turned 3 degrees (TURNS-th), and each LATEST-th: the
  // city twice over is a third of the tablet's frame. In between it stays where it was in the world (row: where the point q from the eye lies in the picture as it was drawn: x, y and w), and it is a little wider than
  // the screen, so that a turn doesn't look past its edge; a jump of the camera draws it at once
  enum { SEEN = 8 | 16 | 32, EVERY = 6, LATEST = 12, MOVED = 5, TURNS = 4 }; u32 glass[2], aim, eye, solid, streaks, drawnOut, drawer, puller, pulled; i32 gw, gh, since, had[2]; float mirror[4], row[3][4]; double then[3], ahead[3], face[3][3];
  // In rain what is paved mirrors it too (mirrored.h), and low over a street it is drawn for that instead: mirrored at the height of what lies under the eye (wl; the road, a bridge's deck), its near plane a little under
  // that, for the streets that go down from there. Whoever reads it goes to where a point stands by that height, so the water has it as well. What stands there is close, so it is drawn every other frame while the eye moves, or it would jump. The ground isn't in it then: from below there is none of it to see, and it can't
  // read the picture it is drawn into. The street lamps' and the cars' lights are (bit 8)
  static constexpr double STREET = 40; int kind; double level; u32 sees;
  void reflect(bool on, double high) {
    static const double SCALE[4] = {0, 0.3, 0.4, 0.5}, REACH[4] = {0, 500, 900, 1500}; const int t = (int)S->in.tier; const double water = A->w->s.water; double wl = water; const double *V = A->in.V, *P = A->in.P, eyeY = -(V[4] * V[12] + V[5] * V[13] + V[6] * V[14]); mirror[0] = 0; Mirrored& M_ = theMirrored(); double up = eyeY - water; int now_ = 0;
    if (M_.n && t) { squares::Face g; if (MAP.on && squares::at(-(V[0] * V[12] + V[1] * V[13] + V[2] * V[14]), -(V[8] * V[12] + V[9] * V[13] + V[10] * V[14]), eyeY, g) && !squares::wet(g) && eyeY - g.y < STREET) { now_ = 1; wl = g.y; up = eyeY - wl; } } /* (the squares' own surface: groundAt goes on to the land past the city, which isn't there yet while a flight is made) */
    const double far_up = now_ ? STREET : REACH[t]; if (now_ != kind) { kind = now_; since = 0; }
    const double wide = high * A->in.P[5] / A->in.P[0]; if (!on || !SCALE[t] || !(high > 8) || up < 0.05 || up > far_up) { since = 0; M_.tell(0); return; } const int w = (int)hi(64, jround(wide * SCALE[t])), h = (int)hi(64, jround(high * SCALE[t]));
    if (w != gw || h != gh) {
      const u32 was[4] = {eye, aim, glass[0], glass[1]}; int lv = levels(w < h ? w : h); if (lv > 6) lv = 6; glass[0] = texture(w, h, RGBA8, lv, ON_TARGET); glass[1] = texture(w, h, DEPTH24, 1, ON_TARGET); aim = target(glass[0], glass[1]); eye = view(aim, SEEN, true); sees = SEEN; gw = w; gh = h;
      if (t > 1 && !solid) { const u32 m = Kit::mi(mat::mirror_solid); u32* p = only(m, 64); p[3] = 3 << 8; How q; q.order = 40; q.bits = 8; q.cull = false; solid = draw(screenful(*this), m, q); show(solid, true); } /* (what is there, where the shadow twins leave none: mirror_solid.mat) */
      for (const u32 i : mi) if (i) tex(i, par::water_low::mirror, glass[0], MIPS); if (puller) tex(puller, par::mirror_streak::from, glass[0], MIPS); static const u8 OF[4] = {VIEW, TARGET, TEX, TEX}; for (int k = 0; k < 4; k++) drop(OF[k], was[k]); if (streaks) { M_.tell(0); drop(VIEW, drawer); drop(TARGET, drawnOut); drop(TEX, streaks); streaks = 0; }
    }
    if (now_ && !streaks) drawOut(w, h);
    const double broad = t == 1 ? 1.12 : 1, p0 = P[0] / broad, p5 = P[5] / broad; double at_[3], far_ = 0, turned = 0; for (int i = 0; i < 3; i++) at_[i] = -(V[i * 4] * V[12] + V[i * 4 + 1] * V[13] + V[i * 4 + 2] * V[14]); /* (V: the world as the camera has it; at_: where that is) */ for (int i = 0; i < 3; i++) { far_ += (at_[i] - then[i]) * (at_[i] - then[i]); turned += V[i * 4 + 2] * ahead[i]; }
    const bool draws = t != 1 || !since || since >= (now_ ? 6 : LATEST) || (now_ ? since >= 2 && (far_ > 0.04 || turned < 0.99995) : (since >= EVERY && far_ > MOVED * MOVED) || (since >= TURNS && turned < 0.9986)) || far_ > 900 || turned < 0.97 || w != had[0] || h != had[1]; since = draws ? 1 : since + 1;
    if (draws) { level = wl; had[0] = w; had[1] = h; for (int i = 0; i < 3; i++) { then[i] = at_[i]; ahead[i] = V[i * 4 + 2]; face[0][i] = p0 * V[i * 4] + P[8] * V[i * 4 + 2]; face[1][i] = p5 * V[i * 4 + 1] + P[9] * V[i * 4 + 2]; face[2][i] = -V[i * 4 + 2]; } }
    for (int k = 0; k < 3; k++) { double off = 0; for (int i = 0; i < 3; i++) { row[k][i] = (float)face[k][i]; off += face[k][i] * (at_[i] - then[i]); } row[k][3] = (float)off; }
    mirror[0] = (float)(1 - smooth(far_up * 0.7, far_up, up)); mirror[1] = (float)h; mirror[2] = 5; mirror[3] = (float)(2 * (level - water)); if (kind) M_.tell(streaks, mirror, row, 2 * level); else M_.tell(0); if (!draws) return;
    const u32 see = kind ? SEEN & ~16 : SEEN; if (sees != see) { sees = see; layers(eye, (int)see); }
    double c[16] = {}, q[16]; for (int i = 0; i < 3; i++) { for (int j = 0; j < 3; j++) c[i * 4 + j] = V[j * 4 + i]; c[12 + i] = -(V[i * 4] * V[12] + V[i * 4 + 1] * V[13] + V[i * 4 + 2] * V[14]); } c[15] = 1; memcpy(q, P, 128); q[0] = p0; q[5] = p5;
    c[13] -= wl; static const int UP[5] = {1, 4, 6, 9, 13}; for (const int k : UP) c[k] = -c[k]; c[13] += wl; q[9] = -q[9]; // (its own up turned back, so faces keep their winding: what is seen in a point of the water lies where the camera sees that, upside down)
    // (its near plane laid on the water, a hand over it: the bed is only a little under it in places. Lengyel's oblique frustum. pl: the plane, as that camera has it)
    const double n[3] = {c[1], c[5], c[9]}; double pl[4] = {n[0], n[1], n[2], c[13] - (kind ? wl - 1.5 : wl + 0.05)}, m = pl[3]; const double k0 = ((pl[0] > 0) - (pl[0] < 0) + q[8]) / q[0], k1 = ((pl[1] > 0) - (pl[1] < 0) + q[9]) / q[5], k3 = (1 + q[10]) / q[14], f = 2 / (pl[0] * k0 + pl[1] * k1 - pl[2] + m * k3);
    const double near = q[14] / (q[10] - 1), far = q[14] / (q[10] + 1); q[2] = pl[0] * f; q[6] = pl[1] * f; q[10] = pl[2] * f + 1; q[14] = m * f; camera(eye, c, q, near, far); once(eye); if (kind) { put(puller, par::mirror_streak::lamp, M_.lamp); once(drawer); }
  }
  // the wet streets' own picture: that drawn out along its height (mirror_streak.mat). Its view has to come after the mirror's in the frame, and they go by number. Its triangle lies far out, for only this view's camera to see it: the bits
  // are the sky's bakes' too, and what they draw is drawn over here
  void drawOut(int w, int h) {
    static const double OUT = 1e6; const int a = (int)hi(32, w / 2), b = (int)hi(32, h / 3); streaks = texture(a, b, RGBA16F, 3, ON_TARGET); drawnOut = target(streaks); u32 no[16]; int k = 0; drawer = view(drawnOut, 64, true); while (drawer < eye && k < 16) { no[k++] = drawer; drawer = view(drawnOut, 64, true); } while (k) drop(VIEW, no[--k]);
    double at[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, OUT, 0, 10, 1}, p[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -101. / 99, -1, 0, 0, -200. / 99, 0}; camera(drawer, at, p, 1, 100);
    if (!puller) { puller = Kit::mi(mat::mirror_streak); float m[16]; memcpy(m, UNIT, 64); m[12] = (float)OUT; How q; q.order = 48; q.bits = 64; q.at = m; pulled = draw(screenful(*this), puller, q); show(pulled, true); } tex(puller, par::mirror_streak::from, glass[0], MIPS);
  }
  enum { PLANE, SHORE, DEEP, POND, KINDS_ }; enum { FINE, OUTER, MASK, PICS };
  enum { S_FINE, S_OUTER = 4, S_FAR = 7, S_DEEP = 11, S_WAT = 20, S_POND = 22 }; enum { O_OUTER = 4, O_FAR = 8, O_WIN = 12, O_COL = 16, O_DEEP = 28, O_WAT = 37, O_NOW = 41, O_MIRROR = 45, O_ROW = 49, OWN = 61 };
  struct Piece { u32 id, mesh, d; i32 group; }; /* (group: farWater.h SeaPart) */
  const WaterBed* bed; i32 seaVer, maskVer; u32 pic[PICS], none, noneF, lay, mi[KINDS_], plane; Look* L[KINDS_]; Row<Piece> has_; struct Pool { u32 id, due; }* pools; u32* wets; const squares::Slot* of; i32 nwet, npool, fresh, seen; u32 ids, cut[FINE_U]; float at[4];
  // the World's numbers of it (st), and what the outer tiles' water is now (null: none yet): their depths and their dry squares, when they have been made again
  void numbers(const FarWater* W) {
    const WaterBed& b = *bed; const double v[S_OUTER] = {-b.half, -b.half, 1 / b.step, b.cells}; memcpy(st, v, sizeof v); memcpy(st + S_DEEP, b.deep, 9 * 8); st[S_WAT] = b.foam; st[S_WAT + 1] = b.reef;
    { const V3 c[3] = {hexOf(0x1b3329), hexOf(0x3a5440), hexOf(0x3b3526)}; for (int k = 0; k < 3; k++) memcpy(st + S_POND + k * 3, &c[k].x, 24); st[S_POND + 9] = 0.12; } /* (a city's ponds: silty olive water over a mud bed, no surf) */
    if (!W) return; if (W->seaVer) { st[S_OUTER] = W->x; st[S_OUTER + 1] = W->z; st[S_OUTER + 2] = W->span; } if (W->maskVer) { st[S_FAR] = W->i; st[S_FAR + 1] = W->j; st[S_FAR + 2] = W->M; } st[S_FAR + 3] = W->T;
    if (W->seaVer && W->seaVer != seaVer) { came(OUTER, W->side, R16F); texels(pic[OUTER], W->side, W->side, W->sea, (u32)(W->side * W->side * 2)); seaVer = W->seaVer; }
    if (W->maskVer && W->maskVer != maskVer) { came(MASK, W->M, R8); texels(pic[MASK], W->M, W->M, W->mask, (u32)(W->M * W->M)); maskVer = W->maskVer; }
  }
  void came(int k, int side, int format) { if (!pic[k]) { pic[k] = texture(side, side, format); fresh |= 1 << k; } }
  static u32 how(int k) { return k == OUTER ? LINEAR : NEAREST; }
  // the plane: 300 km, cells of 200 m out to 1.2 km, then each a third longer than the last: none longer than about a third of its distance from the camera
  // (which stays within 1 km of its middle), so the water's rise with the depth, worked out at the corners, holds between them
  u32 grid() {
    double c[64]; int k = 0; for (double x = 0; x <= 1200; x += 200) c[k++] = x; while (c[k - 1] < 150000) { c[k] = lo(150000, c[k - 1] * 1.35); k++; } const int N = 2 * k - 1;
    float* P = anew<float>(N * N * 3), *w = P; auto at = [&](int i) { return i < k ? -c[k - 1 - i] : c[i - k + 1]; }; for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { *w++ = (float)at(i); *w++ = (float)-at(j); *w++ = 0; }
    u16* I = anew<u16>((N - 1) * (N - 1) * 6); int m = 0; for (int j = 0; j < N - 1; j++) for (int i = 0; i < N - 1; i++) { const u16 a = (u16)(j * N + i), b = (u16)(a + N), c2 = b + 1, e = a + 1; I[m++] = a; I[m++] = b; I[m++] = e; I[m++] = b; I[m++] = c2; I[m++] = e; }
    const Buf B[1] = {{P, (u32)(N * N * 12)}}; return mesh(N * N, AT3, 1, B, 1, I, m, around(P, N * N, 0, 0.5));
  }
  // all of it but the squares'. lake: the lakes end to end (corners, indices, then where: in the World's place, the depths, the indices), whether they are a city's ponds
  void open(const WaterBed* B, const double* lake) {
    bed = B; st[S_FAR + 3] = 1; numbers(0); const int n = (int)B->cells + 1; came(FINE, n, R32F); texels(pic[FINE], n, n, B->depth, (u32)(n * n * 4)); swell.open(*this); lace = Lace::make(*this); R.is = 0; make();
    if (B->ni) give(SHORE, SEA_SHORE, B->shore, 0, B->nv, B->ix, B->ni); if (lake[0]) give(lake[5] ? POND : DEEP, SEA_LAKES, (const float*)(uptr)lake[2], (const float*)(uptr)lake[3], (int)lake[0], (const u32*)(uptr)lake[4], (int)lake[1]);
  }
  void give(int kind, int group, const float* P, const float* deep, int nv, const u32* ix, int ni) { u32* I = anew<u32>(ni); memcpy(I, ix, (u32)ni * 4); const int w = narrow(I, ni, nv); piece(kind, group, P, deep, nv, I, ni, w); }
  void leave() { swell.end(); hfree(has_.p); hfree(wets); hfree(pools); }
  void make() {
    none = texture(1, 1, R8); texels(none, 1, 1, azero<u8>(4), 1); noneF = texture(1, 1, R16F); texels(noneF, 1, 1, azero<u8>(4), 2); lay = texture(FINE_N, FINE_N, R8); texels(lay, FINE_N, FINE_N, azero<u8>(FINE_N * FINE_N), FINE_N * FINE_N);
    made = true; fresh = 0; seen = -1; plane = draw(grid(), wear(PLANE)); at[3] = __builtin_nanf("");
  }
  // an instance of a kind, made for the first piece that needs it
  u32 wear(int k) {
    if (mi[k]) return mi[k]; const bool reef = st[S_WAT + 1] > 0; static const int M[KINDS_][2] = {{mat::water_low, mat::water_low_reef}, {mat::water_low_shore, mat::water_low_shore_reef}, {mat::water_low_vdepth, mat::water_low_vdepth_reef}, {mat::water_low_vdepth, mat::water_low_vdepth_reef}};
    const u32 i = mi[k] = Kit::mi(M[k][reef]); for (int q = 0; q < PICS; q++) bind(i, q); tex(i, par::water_low::layCut, lay, NEAREST); put(i, par::water_low::exposure, 1); tex(i, par::water_low::wind, swell.tex[Swell::WIND], MIPS | REPEAT); tex(i, par::water_low::longer, swell.tex[Swell::LONGER], MIPS | REPEAT); tex(i, par::water_low::ripple, swell.tex[Swell::RIPPLE], MIPS | REPEAT); tex(i, par::water_low::lace, lace, MIPS | REPEAT); tex(i, par::water_low::mirror, gw ? glass[0] : none, gw ? MIPS : NEAREST); tex(i, par::water_low::skyLUT, R.is ? R.is : noneSky(), AROUND);
    static const Ent E[] = {{par::water_low::fineGrid, 4, 4, ~0}, {par::water_low::outer, 4, 4, ~O_OUTER}, {par::water_low::farM, 4, 4, ~O_FAR}, {par::water_low::layWin, 4, 4, ~O_WIN}, {par::water_low::sunDir, 3, 3, ~O_COL}, {par::water_low::sunCol, 3, 3, ~19}, {par::water_low::skyZen, 3, 3, ~22}, {par::water_low::skyHor, 3, 3, ~25}, {par::water_low::deepCol, 3, 3, ~O_DEEP}, {par::water_low::shallowCol, 3, 3, ~31}, {par::water_low::sandCol, 3, 3, ~34}, {par::water_low::wat, 4, 4, ~O_WAT}, {par::water_low::uTime, 1, 1, AIR(sea)}, {par::water_low::now, 4, 4, ~O_NOW}, {par::water_low::mirrorK, 4, 4, ~O_MIRROR}, {par::water_low::mirrorX, 4, 4, ~O_ROW}, {par::water_low::mirrorY, 4, 4, ~(O_ROW + 4)}, {par::water_low::mirrorW, 4, 4, ~(O_ROW + 8)}, {par::water_low::moonSky, 3, 3, AIR(moonSky)}, HAZE_OF(water_low)};
    L[k] = look(i, ENTS(E), OWN); return i;
  }
  u32 blank; u32 noneSky() { if (!blank) { blank = texture(1, 1, RGBA16F); texels(blank, 1, 1, azero<u8>(8), 8); } return blank; }
  void bind(u32 i, int k) { static const int P[PICS] = {par::water_low::fineTex, par::water_low::outerTex, par::water_low::farMask}; const u32 t = pic[k] ? pic[k] : k == OUTER ? noneF : none; if (t) tex(i, P[k], t, how(k)); }
  // a piece of water in world metres: its corners (deep: with the ground's depth under each; two: and how much of the open sea's own is taken instead)
  u32 piece(int kind, int group, const float* P, const float* deep, int nv, const void* I, int ni, int w, bool two = false) {
    const u8 dn = two ? 8 : 4; const Attr V[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, (u8)(F32 | (two ? 1 : 0)), 0, 0, dn}}; const Buf B[2] = {{P, (u32)nv * 12}, {deep, (u32)nv * dn}}; const int k = deep ? 2 : 1;
    const u32 m = mesh(nv, V, k, B, k, I, ni, around(P, nv, 0, 0.5), w), d = draw(m, wear(kind)); has_.push({++ids, m, d, group}); seen = -1; return ids;
  }
  void let(u32 id) { for (int i = 0; i < has_.n; i++) if (has_.p[i].id == id) { drop(DRAW, has_.p[i].d); drop(MESH, has_.p[i].mesh); has_.cut(i); return; } }
  // the water over a square's ground that goes on under it (squares.h BED): what of the ground lies below the water, cut along its line through the very triangles it is drawn with, each
  // corner knowing its depth, and, within SEAM m of a place with no square, or a city's, whose water has no bed, how much the open sea's own depth counts: far out that is read from a coarser
  // picture, and its colour would jump at the border
  static constexpr double SEAM = 150;
  void over(const squares::Head& h, const squares::Tris& L, double wl, Vec<float>& P, Vec<float>& D, Vec<u32>& I) {
    namespace Q_ = squares; const u8* b = (const u8*)&h; const Q_::V* v = (const Q_::V*)(b + h.pos); const int t0 = L.from + L.part[Q_::P_SOFT], t1 = L.from + L.part[Q_::P_SOFT + 1]; const double x0 = h.a * Q_::SIDE_M, z0 = h.c * Q_::SIDE_M;
    i32* to = anew<i32>(h.nv); memset(to, 0xff, h.nv * 4); int no = 0, none[8][2]; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { const Q_::Slot* s = i || j ? Q_::slot(h.a + i, h.c + j) : 0; if ((i || j) && (!s || !s->is || !(s->is & 16))) { none[no][0] = i * Q_::SIDE_CM; none[no++][1] = j * Q_::SIDE_CM; } }
    auto sea = [&](double x, double z) { double d = 1e18; for (int k = 0; k < no; k++) { const double p = hi(0, hi(none[k][0] - x, x - none[k][0] - Q_::SIDE_CM)), q = hi(0, hi(none[k][1] - z, z - none[k][1] - Q_::SIDE_CM)); d = lo(d, p * p + q * q); } return hi(0, 1 - __builtin_sqrt(d) * .01 / SEAM); }; auto y = [&](u32 i) { return h.cm(v[i].y) * .01; }; auto add = [&](double x, double z, double d) { float* p = P.add(3); p[0] = (float)(x0 + x * .01); p[1] = (float)wl; p[2] = (float)(z0 + z * .01); D.push((float)d); D.push((float)sea(x, z)); return (u32)(D.n / 2 - 1); };
    for (int t = t0; t < t1; t++) {
      u32 c[3], poly[4]; int n = 0; for (int e = 0; e < 3; e++) c[e] = h.wide ? ((const u32*)(b + h.ix))[t * 3 + e] : ((const u16*)(b + h.ix))[t * 3 + e]; if (y(c[0]) >= wl && y(c[1]) >= wl && y(c[2]) >= wl) continue;
      for (int e = 0; e < 3; e++) { const u32 i = c[e], j = c[(e + 1) % 3]; const double yi = y(i), yj = y(j); if (yi < wl) { if (to[i] < 0) to[i] = (i32)add(v[i].x, v[i].z, wl - yi); poly[n++] = (u32)to[i]; } if ((yi < wl) != (yj < wl)) { const double f = (yi - wl) / (yi - yj); poly[n++] = add(v[i].x + ((double)v[j].x - v[i].x) * f, v[i].z + ((double)v[j].z - v[i].z) * f, 0); } }
      for (int k = 1; k + 1 < n; k++) { I.push(poly[0]); I.push(poly[k]); I.push(poly[k + 1]); }
    }
  }
  // the water of the new ground's squares that are drawn (squares.h P_SEA): a piece for each JOIN x JOIN of them, laid again in the frame one of them comes, goes, or turns near or far (a square's is a few dozen
  // triangles). Its bed isn't known: as deep as the open sea's (water_low.mat), but 5 m at the least, enough for no surf. wets: which make of which block each square's is from, 0 none
  static constexpr int JOIN = 4;
  void squares_() {
    namespace Q_ = squares; const Q_::Map& Q = MAP; const int m = Q.na * Q.nc, pa = (Q.na + JOIN - 1) / JOIN, pc = (Q.nc + JOIN - 1) / JOIN;
    if (of != Q.s || nwet != m) { for (int k = 0; k < npool; k++) if (pools[k].id) let(pools[k].id); hfree(wets); hfree(pools); npool = pa * pc; wets = (u32*)halloc(m * 4 + 8); memset(wets, 0, m * 4); pools = (Pool*)halloc(npool * sizeof(Pool) + 8); memset((void*)pools, 0, npool * sizeof(Pool)); of = Q.s; nwet = m; }
    bool any = false; for (int k = 0; k < m; k++) { const Q_::Drawn D = Q_::drawn(Q.s[k]); const Q_::Head* h = D.h; const Q_::Tris L = h ? Q_::trisOf(*h, D.far) : Q_::Tris(); const u32 uid = h && (L.part[Q_::P_SEA] < L.part[Q_::P_SEA + 1] || (h->bed && h->lo < A->w->s.water * 100)) ? h->uid * 2 + (D.far && !h->far) : 0; if (wets[k] != uid) { wets[k] = uid; pools[k / Q.na / JOIN * pa + k % Q.na / JOIN].due = 1; any = true; } }
    if (any) for (int p = 0; p < npool; p++) if (pools[p].due) { pools[p].due = 0; if (pools[p].id) let(pools[p].id); pools[p].id = pool(p % pa * JOIN, p / pa * JOIN); }
  }
  // the water of the squares from (i0, j0) of the index's table on, as one piece; 0: there is none
  u32 pool(int i0, int j0) {
    namespace Q_ = squares; const Q_::Map& Q = MAP; bool two = false; for (int j = j0; j < j0 + JOIN && j < Q.nc; j++) for (int i = i0; i < i0 + JOIN && i < Q.na; i++) two |= wets[j * Q.na + i] && Q.s[j * Q.na + i].is & 16; /* (a city's in it: of the open sea's own depth, 0 of the other's) */ Vec<float> P, D; Vec<u32> I; for (int j = j0; j < j0 + JOIN && j < Q.nc; j++) for (int i = i0; i < i0 + JOIN && i < Q.na; i++) {
      if (!wets[j * Q.na + i]) continue; const Q_::Drawn D_ = Q_::drawn(Q.s[j * Q.na + i]); const Q_::Head* h = D_.h; const Q_::Tris L = Q_::trisOf(*h, D_.far); if (h->bed) { over(*h, L, A->w->s.water, P, D, I); continue; }
      const int t0 = (L.from + L.part[Q_::P_SEA]) * 3, ni = (L.from + L.part[Q_::P_SEA + 1]) * 3 - t0; const u8* b = (const u8*)h; const Q_::V* v = (const Q_::V*)(b + h->pos); u32* to = anew<u32>(h->nv); memset(to, 0xff, h->nv * 4);
      for (int q = 0; q < ni; q++) { const u32 c = h->wide ? ((const u32*)(b + h->ix))[t0 + q] : ((const u16*)(b + h->ix))[t0 + q]; if (to[c] == ~0u) { to[c] = (u32)(P.n / 3); float* p = P.add(3); p[0] = (float)(h->a * Q_::SIDE_M + v[c].x * .01); p[1] = (float)(h->cm(v[c].y) * .01); p[2] = (float)(h->c * Q_::SIDE_M + v[c].z * .01); D.push(1005); if (two) D.push(0); } I.push(to[c]); }
    }
    if (!I.n) return 0; const int nv = P.n / 3, w = narrow(I.p, I.n, nv); return piece(DEEP, SEA_SQUARES, P.p, D.p, nv, I.p, I.n, w, two);
  }
  // groups: which are shown, a bit each; K: where the squares are drawn (window.h; null: nowhere); W: the outer tiles' water
  void frame(int groups, const Window* K, const FarWater* W, double high) {
    numbers(W);
    if (fresh) { for (int k = 0; k < PICS; k++) if (fresh >> k & 1) for (const u32 i : mi) if (i) bind(i, k); fresh = 0; }
    squares_(); if (groups != seen) { seen = groups; show(plane, (groups & SEA_PLANE) != 0); for (int i = 0; i < has_.n; i++) show(has_.p[i].d, (groups & has_.p[i].group) != 0); }
    if (K && differ(K->fine, cut, FINE_U)) { memcpy(cut, K->fine, FINE_U * 4); const int n = FINE_N * FINE_N; u8* b = anew<u8>(n); for (int k = 0; k < n; k++) b[k] = cut[k >> 5] >> (k & 31) & 1 ? 255 : 0; texels(lay, FINE_N, FINE_N, b, n); } // (the sea is left out of the squares drawn)
    swell.step(*this, A->o.sea[0]); if (T) { T->due(*this, A); if (R.now(T, noneSky())) for (const u32 i : mi) if (i) tex(i, par::water_low::skyLUT, R.is, AROUND); }
    if (!groups) reflect(theMirrored().n > 0, high); else {
      const WeatherNums& s_ = A->w->s; { float q[4] = {(float)s_.seaX, (float)s_.water, (float)s_.seaZ, (float)s_.seaScale}; if (differ(q, at, 4)) { memcpy(at, q, 16); const float s = q[3], m[16] = {s, 0, 0, 0, 0, 0, -s, 0, 0, 1, 0, 0, q[0], q[1], q[2], 1}; place(plane, m); } } // (it stands in x, y and lies down by this)
      float o[OWN] = {}; put(o, st, 4); put(o + O_OUTER, st + S_OUTER, 3); put(o + O_FAR, st + S_FAR, 4); put(o + O_COL, &s_.lightDir.x, 3); put(o + 19, &s_.seaSun.x, 3); put(o + 22, &s_.seaZen.x, 3); put(o + 25, &s_.seaHor.x, 3); put(o + O_DEEP, st + S_DEEP, 9); o[O_WAT] = (float)s_.seaAmb; o[O_WAT + 1] = (float)s_.seaRough; put(o + O_WAT + 2, st + S_WAT, 2);
      reflect(true, high); memcpy(o + O_MIRROR, mirror, 16); memcpy(o + O_ROW, row, 48);
      { const double wind = hyp2(s_.windBase.x, s_.windBase.z); o[O_NOW] = (float)(swell.ready() ? (st[S_WAT] >= 1 ? 1.15 : 0.85) * (0.7 + lo(wind, 14) * 0.06) : 0); o[O_NOW + 1] = (float)lo(1, (st[S_WAT] >= 1 ? 0.5 : 0.2) + wind * 0.045); o[O_NOW + 2] = T && T->made && s_.domeOn ? 1 : 0; }
      o[O_WIN + 2] = 1; if (K) { o[O_WIN] = (float)(K->fx * FINE_M); o[O_WIN + 1] = (float)(K->fz * FINE_M); o[O_WIN + 2] = (float)FINE_M; o[O_WIN + 3] = (float)FINE_N; }
      for (int k = 0; k < KINDS_; k++) if (mi[k]) { memcpy(L[k]->own, o, sizeof o); if (k == POND) { put(L[k]->own + O_DEEP, st + S_POND, 9); put(L[k]->own + O_WAT + 2, st + S_POND + 9, 1); } send(L[k]); }
    }
  }
};

// ---- the streams: ribbons on the ground, one mesh, the rivers first. st: how many corners of it to draw, the picture's height
struct Ribbons : Aloft {
  u32 mi, d; Look* L; i32 most;
  void make(const Spilt& s, const V3& water, const V3& bank) {
    const float *P = s.pos, *S = s.st, *D = s.more; const int nv = s.nv, ni = s.ni; u32* I = anew<u32>(ni); memcpy(I, s.ix, (u32)ni * 4);
    static const Attr V[3] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 3, 0, 0, 16}, {CUSTOM0 + 1, 2, F32 | 1, 0, 0, 8}}; const Buf B[3] = {{P, (u32)nv * 12}, {S, (u32)nv * 16}, {D, (u32)nv * 8}};
    mi = Kit::mi(mat::stream_low); put(mi, par::stream_low::exposure, 1); { const float w[3] = {(float)water.x, (float)water.y, (float)water.z}, b[3] = {(float)bank.x, (float)bank.y, (float)bank.z}; put3(mi, par::stream_low::uWater, w); put3(mi, par::stream_low::uBank, b); } static const Ent E[] = {{par::stream_low::st, 4, 4, ~0}, HAZE_OF(stream_low)}; L = look(mi, ENTS(E), 4);
    const int wide = narrow(I, ni, nv); How w; w.cull = false; d = draw(mesh(nv, V, 3, B, 3, I, ni, around(P, nv, 100, 1), wide), mi, w); most = -1; made = true;
  }
  void frame(bool on) {
    begin(); const int k = (int)st[0]; on = on && k > 0;
    if (on) { if (k != most) range(d, 0, (u32)(most = k)); float* o = L->own; o[0] = (float)(2 / A->in.P[5] / st[1] * 1.1); o[1] = (float)litBy(A->in); o[2] = A->o.sea[0]; send(L); } // (o[0]: a pixel's size a metre off: the least width)
    show(d, on); end();
  }
};
// ---- the waterfalls: a strip a fall down its wall, and three puffs of mist at its foot
struct Falls : Aloft {
  u32 mi[2], d[2]; Look* L[2];
  void make(const Spilt& f) {
    const float *P = f.pos, *W = f.st, *mist = f.more; const int nv = f.nv, ni = f.ni, nm = f.nMore / 4; u32* I = anew<u32>(ni); memcpy(I, f.ix, (u32)ni * 4);
    static const Attr V[2] = {{POSITION, 0, F32 | 2, 0, 0, 12}, {CUSTOM0, 1, F32 | 3, 0, 0, 16}}; const Buf B[2] = {{P, (u32)nv * 12}, {W, (u32)nv * 16}}; const int wide = narrow(I, ni, nv);
    static const float Q[12] = {-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0}; static const u16 QI[6] = {0, 1, 2, 0, 2, 3}; const Buf QB[1] = {{Q, sizeof Q}}; const u32 m[2] = {mesh(nv, V, 2, B, 2, I, ni, around(P, nv, 100, 1), wide), mesh(4, AT3, 1, QB, 1, QI, 6, {{0, 0, 0}, {1, 1, 1}})};
    static const int M[2] = {mat::fall_low, mat::fall_low_mist}; static const Ent E[] = {{par::fall_low::color, 3, 3, ~0}, {par::fall_low::uTime, 1, 1, AIR(sea)}, HAZE_OF(fall_low)};
    for (int k = 0; k < 2; k++) { mi[k] = Kit::mi(M[k]); put(mi[k], par::fall_low::exposure, 1); L[k] = look(mi[k], ENTS(E), 3); How w; w.cull = false; d[k] = draw(m[k], mi[k], w); rank(d[k], SEE_THROUGH, 4 + k * 2); }
    const u32 dry = texture(1, 1, RGBA32F); texels(dry, 1, 1, azero<float>(4), 16); tex(mi[0], par::fall_low::sgInstances, dry, LINEAR); // (the ribbon's program declares the mist's table)
    const u32 s = set(d[1], nm, 1, par::fall_low::sgInstances, nm, {{0, 0, 0}, {1, 1, 1}}); records(s, 0, nm, 1, mist); made = true;
  }
  void frame(bool on) { begin(); if (on) { const double k = litBy(A->in); for (Look* l : L) { l->own[0] = (float)(0.88 * k); l->own[1] = (float)(0.92 * k); l->own[2] = (float)(0.96 * k); send(l); } } for (const u32 i : d) show(i, on); end(); }
};
}
